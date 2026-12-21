"""Ré-exécution fidèle, sur une COPIE, des notebooks de clustering sans export (UK).

Neuf combinaisons n'ont aucun fichier exporté par l'équipe : K-Means « driver », DBSCAN et GMM pour
collision, casualty, driver et vehicle. Pour chacune :

1. le notebook d'origine (``ML_ALL/cluster/<ds>/clustering_<algo>_<ds>.ipynb``, lecture seule) est copié
   dans ``pipelines/_runs/<ds>_<algo>/`` ;
2. la SEULE réécriture est la constante de chemin d'entrée (liste ``candidates`` de chemins relatifs,
   remplacée par le chemin absolu du même fichier ``ml_ready_<ds>.csv`` dans la source en lecture seule) ;
3. une cellule est ajoutée À LA FIN de la copie : elle écrit sur disque les objets déjà calculés par le
   notebook (étiquettes, profils, paramètres, courbes de recherche) sans rien recalculer ;
4. la copie est exécutée avec nbclient, répertoire de travail = dossier de la copie ;
5. les sorties texte de la ré-exécution sont comparées, cellule par cellule, aux sorties enregistrées
   dans le notebook d'origine ; les figures des deux versions sont extraites en PNG.

Aucune méthode, aucun hyperparamètre, aucune graine n'est modifié.

Usage : ``python -m pipelines.run_notebooks_clusters [--forcer] [ds_algo ...]``
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import nbformat
import sklearn
from nbclient import NotebookClient

from pipelines.common import RACINE, ecrire_json, lire_json, sortie, source

DATASETS_UK = ("collision", "casualty", "driver", "vehicle")
COMBINAISONS: list[tuple[str, str]] = [("driver", "kmeans")] + [
    (ds, algo) for ds in DATASETS_UK for algo in ("dbscan", "gmm")
]
BUDGET_CELLULE_S = 900  # ~15 min : au-delà, on bascule sur les sorties enregistrées
MARQUEUR = "# === Cellule ajoutée par VIGIE (pipelines/run_notebooks_clusters.py)"

# Figures reconnues par un motif du code de la cellule : (motif, [clés des images dans l'ordre d'affichage])
FIGURES_PAR_MOTIF: list[tuple[str, list[str]]] = [
    ("kneighbors", ["k_distances"]),
    ("bic_scores.append", ["bic_aic"]),
    ("PCA(n_components=2)", ["projection_acp_2d"]),
    ("sns.boxplot", ["boxplots_variables", "matrice_correlation"]),
    ("KneeLocator(", ["coude"]),
    ("sns.heatmap(cluster_profiles", ["heatmap_profils"]),
    ("pd.crosstab", ["repartition_cible"]),
    ("hac.dendrogram", ["dendrogramme"]),
]

_ENTETE_EXPORT = f"""{MARQUEUR} ===
# Écrit sur disque les objets DÉJÀ calculés par les cellules précédentes. Aucun recalcul, aucun ajustement.
import json as _json
from pathlib import Path as _Path
_out = _Path("export"); _out.mkdir(exist_ok=True)
data.to_csv(_out / "assignations.csv", index=False)
np.save(_out / "Z.npy", Z)
"""

CELLULES_EXPORT: dict[str, str] = {
    "dbscan": _ENTETE_EXPORT
    + """profiles.to_csv(_out / "profils.csv")
counts.to_csv(_out / "effectifs.csv")
if "cross" in globals():
    cross.to_csv(_out / "croisement_cible.csv")
(_out / "resume.json").write_text(_json.dumps({
    "algo": "dbscan",
    "fichier_source": str(file_path),
    "features": list(features),
    "colonne_cluster": "DBSCAN_cluster",
    "parametres": dbscan.get_params(),
    "k_voisins_graphe": int(k),
    "variance_pca2": [float(v) for v in pca.explained_variance_ratio_],
}, indent=2, default=str), encoding="utf-8")
print("Export VIGIE écrit dans", _out.resolve())
""",
    "gmm": _ENTETE_EXPORT
    + """means_df.to_csv(_out / "moyennes_gaussiennes.csv")
pd.DataFrame({"k": list(k_range), "bic": bic_scores, "aic": aic_scores}).to_csv(_out / "gmm_search.csv", index=False)
_k_opt = globals().get("optimal_gmm_k", globals().get("optimal_k"))
(_out / "resume.json").write_text(_json.dumps({
    "algo": "gmm",
    "fichier_source": str(file_path),
    "features": list(features),
    "colonne_cluster": "GMM_cluster",
    "parametres": gmm_model.get_params(),
    "k_optimal_bic": int(_k_opt),
    "poids": [float(v) for v in gmm_model.weights_],
    "converge": bool(gmm_model.converged_),
    "proba_max_moyenne": float(data["GMM_max_prob"].mean()),
    "variance_pca2": [float(v) for v in pca.explained_variance_ratio_],
}, indent=2, default=str), encoding="utf-8")
print("Export VIGIE écrit dans", _out.resolve())
""",
    "kmeans": _ENTETE_EXPORT
    + """cluster_profiles.to_csv(_out / "profils.csv")
cross.to_csv(_out / "croisement_cible.csv")
pd.DataFrame({"k": list(k_range), "inertia": inertias}).to_csv(_out / "kmeans_search.csv", index=False)
np.save(_out / "centres.npy", model.cluster_centers_)
(_out / "resume.json").write_text(_json.dumps({
    "algo": "kmeans",
    "fichier_source": str(file_path),
    "features": list(features),
    "colonne_cluster": "KMeans_cluster",
    "parametres": model.get_params(),
    "k_retenu": int(optimal_k),
    "coude_kneelocator": (int(kl.elbow) if kl.elbow is not None else None),
    "inertie": float(model.inertia_),
    "variance_pca2": [float(v) for v in pca.explained_variance_ratio_],
}, indent=2, default=str), encoding="utf-8")
print("Export VIGIE écrit dans", _out.resolve())
""",
}


def chemin_notebook(ds: str, algo: str) -> Path:
    return source("ml_all") / "cluster" / ds / f"clustering_{algo}_{ds}.ipynb"


def dossier_run(ds: str, algo: str) -> Path:
    d = sortie("runs") / f"{ds}_{algo}"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _substituer_chemins(nb: nbformat.NotebookNode, ds: str) -> list[dict[str, Any]]:
    """Remplace la liste ``candidates`` (chemins relatifs) par le chemin absolu du même fichier source."""
    cible = source("ml_all") / "Data" / f"ml_ready_{ds}.csv"
    if not cible.exists():
        raise FileNotFoundError(cible)
    motif = re.compile(r"candidates = \[.*?\n\]", re.DOTALL)
    substitutions: list[dict[str, Any]] = []
    for i, cellule in enumerate(nb.cells):
        if cellule.cell_type != "code":
            continue
        trouve = motif.search(cellule.source)
        if trouve:
            nouveau = f"candidates = [\n    r\"{cible}\"\n]"
            substitutions.append({"cellule": i, "avant": trouve.group(0), "apres": nouveau})
            cellule.source = cellule.source[: trouve.start()] + nouveau + cellule.source[trouve.end() :]
    if len(substitutions) != 1:
        raise RuntimeError(f"{ds}: {len(substitutions)} liste(s) 'candidates' trouvée(s), 1 attendue")
    return substitutions


def _texte(sortie_cellule: dict[str, Any]) -> str | None:
    """Texte comparable d'une sortie (flux ou représentation texte), None pour les images."""
    genre = sortie_cellule.get("output_type")
    if genre == "stream":
        t = sortie_cellule.get("text", "")
    elif genre in ("execute_result", "display_data"):
        donnees = sortie_cellule.get("data", {})
        if "image/png" in donnees:
            return None
        t = donnees.get("text/plain", "")
    else:
        return None
    t = "".join(t) if isinstance(t, list) else t
    return re.sub(r"[ \t]+", " ", t).strip()


def _signature(cellule: dict[str, Any]) -> str:
    morceaux = [t for t in (_texte(s) for s in cellule.get("outputs", [])) if t]
    return "\n".join(morceaux)


_NOMBRE = re.compile(r"-?\d+\.?\d*(?:e[+-]?\d+)?")


def _ecart_numerique(avant: str, apres: str) -> float | None:
    """Écart absolu maximal entre les nombres de deux textes de même structure (None si la structure diffère)."""
    if _NOMBRE.sub("#", avant) != _NOMBRE.sub("#", apres):
        return None
    paires = zip(_NOMBRE.findall(avant), _NOMBRE.findall(apres), strict=True)
    return max((abs(float(x) - float(y)) for x, y in paires), default=0.0)


def extraire_figures(nb: Any, dossier: Path) -> list[dict[str, Any]]:
    """Décode les PNG (base64) des sorties et les nomme d'après le code de la cellule."""
    dossier.mkdir(parents=True, exist_ok=True)
    figures: list[dict[str, Any]] = []
    for i, cellule in enumerate(nb["cells"]):
        if cellule["cell_type"] != "code":
            continue
        src = "".join(cellule["source"]) if isinstance(cellule["source"], list) else cellule["source"]
        if src.startswith(MARQUEUR):
            continue
        images = [s["data"]["image/png"] for s in cellule.get("outputs", []) if "image/png" in s.get("data", {})]
        if not images:
            continue
        cles = next((c for motif, c in FIGURES_PAR_MOTIF if motif in src), [])
        for j, b64 in enumerate(images):
            cle = cles[j] if j < len(cles) else f"cellule_{i}_{j}"
            b64 = "".join(b64) if isinstance(b64, list) else b64
            chemin = dossier / f"{cle}.png"
            chemin.write_bytes(base64.b64decode(b64))
            figures.append({"cle": cle, "fichier": chemin.name, "cellule": i})
    return figures


def executer(ds: str, algo: str, *, forcer: bool = False) -> dict[str, Any]:
    """Exécute la copie du notebook et renvoie le rapport (écrit aussi ``rapport.json``)."""
    run = dossier_run(ds, algo)
    rapport_path = run / "rapport.json"
    if rapport_path.exists() and not forcer:
        rapport = lire_json(rapport_path)
        if rapport.get("statut") == "ok" and (run / "export" / "resume.json").exists():
            return rapport

    origine = chemin_notebook(ds, algo)
    brut = json.loads(origine.read_text(encoding="utf-8"))  # lecture seule
    figures_origine = extraire_figures(brut, run / "figures_origine")

    nb = nbformat.read(origine, as_version=4)
    nb.metadata.setdefault("kernelspec", {"display_name": "Python 3", "language": "python", "name": "python3"})
    substitutions = _substituer_chemins(nb, ds)
    nb.cells.append(nbformat.v4.new_code_cell(CELLULES_EXPORT[algo]))
    copie = run / origine.name
    nbformat.write(nb, copie)

    rapport: dict[str, Any] = {
        "dataset": ds,
        "algo": algo,
        "notebook_origine": str(origine),
        "copie": str(copie.relative_to(RACINE)).replace("\\", "/"),
        "execute_le": datetime.now(UTC).isoformat(timespec="seconds"),
        "python": sys.version.split()[0],
        "scikit_learn": sklearn.__version__,
        "python_notebook_origine": brut.get("metadata", {}).get("language_info", {}).get("version"),
        "substitutions": substitutions,
        "cellule_ajoutee": "export des objets déjà calculés (dernière cellule de la copie)",
        "figures_origine": figures_origine,
    }
    os.environ.setdefault("PYTHONUTF8", "1")
    debut = time.perf_counter()
    try:
        client = NotebookClient(
            nb, timeout=BUDGET_CELLULE_S, kernel_name="python3", resources={"metadata": {"path": str(run)}}
        )
        client.execute()
        rapport["statut"] = "ok"
    except Exception as exc:  # noqa: BLE001 - tout échec bascule sur les sorties enregistrées
        rapport["statut"] = "echec"
        rapport["erreur"] = f"{type(exc).__name__}: {str(exc)[:1500]}"
    rapport["duree_s"] = round(time.perf_counter() - debut, 1)
    nbformat.write(nb, copie)

    if rapport["statut"] == "ok":
        rapport["figures"] = extraire_figures(nb, run / "figures")
        ecarts: list[dict[str, Any]] = []
        comparees = 0
        for i, cellule in enumerate(brut["cells"]):
            if cellule["cell_type"] != "code":
                continue
            avant, apres = _signature(cellule), _signature(nb.cells[i])
            if i == substitutions[0]["cellule"]:
                # le chemin affiché change par construction (relatif -> absolu)
                avant = re.sub(r"Chargement depuis : .*", "Chargement depuis : <chemin>", avant)
                apres = re.sub(r"Chargement depuis : .*", "Chargement depuis : <chemin>", apres)
            comparees += 1
            if avant != apres:
                ecarts.append(
                    {
                        "cellule": i,
                        "ecart_numerique_max": _ecart_numerique(avant, apres),
                        "enregistre": avant[:3000],
                        "reexecute": apres[:3000],
                    }
                )
        rapport["cellules_comparees"] = comparees
        rapport["ecarts_sorties_texte"] = ecarts
    ecrire_json(rapport_path, rapport, compact=False)
    return rapport


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("cibles", nargs="*", help="ex. driver_kmeans casualty_dbscan (défaut : les 9)")
    parser.add_argument("--forcer", action="store_true", help="ré-exécute même si un rapport OK existe")
    args = parser.parse_args()
    combos = [c for c in COMBINAISONS if not args.cibles or f"{c[0]}_{c[1]}" in args.cibles]
    for ds, algo in combos:
        r = executer(ds, algo, forcer=args.forcer)
        n_ecarts = len(r.get("ecarts_sorties_texte", []))
        print(f"{ds:10s} {algo:7s} {r['statut']:6s} {r['duree_s']:7.1f} s  écarts texte : {n_ecarts}  {r.get('erreur', '')[:200]}")


if __name__ == "__main__":
    main()
