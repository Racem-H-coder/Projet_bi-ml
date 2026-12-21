"""Audit en LECTURE SEULE des sources du projet -> docs/AUDIT.md.

Usage : python -m pipelines.audit_sources
Aucune écriture hors du projet. Les .joblib sont chargés (joblib.load) puis décrits.
"""

from __future__ import annotations

import datetime as dt
import json
import platform
import sys
import traceback
import warnings
import zipfile
from pathlib import Path
from typing import Any

import joblib

from pipelines.common import RACINE, lire_json, source

DATASETS = ["collision", "casualty", "driver", "vehicle", "chicago", "metro"]
TACHES = ["classification", "regression"]
ALGOS = ["kmeans", "dbscan", "gmm"]
IGNORER = {".ipynb_checkpoints", "__pycache__"}


def _fichiers(racine: Path, motif: str) -> list[Path]:
    return sorted(p for p in racine.rglob(motif) if not (set(p.parts) & IGNORER))


def _mo(p: Path) -> str:
    return f"{p.stat().st_size / 1_048_576:.2f}"


def _court(v: Any, n: int = 12) -> str:
    try:
        items = [str(x) for x in list(v)]
    except TypeError:
        return str(v)
    if len(items) > n:
        return ", ".join(items[:n]) + f", … ({len(items)})"
    return ", ".join(items)


def decrire_objet(o: Any, prof: int = 0) -> list[str]:
    """Description textuelle d'un objet chargé depuis un .joblib."""
    ind = "  " * prof
    t = type(o)
    nom = f"{t.__module__.split('.')[0]}.{t.__name__}"
    lignes: list[str] = []
    if isinstance(o, dict):
        lignes.append(f"{ind}- `dict` ({len(o)} clés)")
        if prof < 3:
            for k, v in list(o.items())[:25]:
                sous = decrire_objet(v, prof + 1)
                lignes.append(f"{ind}  - clé `{k}` → {sous[0].strip().lstrip('- ')}")
                lignes.extend(sous[1:])
        return lignes
    if isinstance(o, (list, tuple)):
        lignes.append(f"{ind}- `{t.__name__}` ({len(o)} éléments) : {_court([type(x).__name__ for x in o], 8)}")
        return lignes
    if hasattr(o, "shape") and not hasattr(o, "fit"):
        lignes.append(f"{ind}- `{nom}` shape={getattr(o, 'shape', '?')}")
        return lignes
    if not hasattr(o, "get_params"):
        r = repr(o)
        lignes.append(f"{ind}- `{nom}` : {r[:140]}{'…' if len(r) > 140 else ''}")
        return lignes
    # Estimateur scikit-learn (ou compatible)
    infos = []
    for attr in ("n_features_in_", "n_clusters", "n_components", "eps", "min_samples"):
        if hasattr(o, attr):
            try:
                infos.append(f"{attr}={getattr(o, attr)}")
            except Exception:  # noqa: BLE001
                pass
    lignes.append(f"{ind}- **`{nom}`** {' · '.join(infos)}")
    if hasattr(o, "feature_names_in_"):
        lignes.append(f"{ind}  - `feature_names_in_` ({len(o.feature_names_in_)}) : {_court(o.feature_names_in_, 40)}")
    if hasattr(o, "classes_"):
        try:
            lignes.append(f"{ind}  - `classes_` : {_court(o.classes_)}")
        except Exception:  # noqa: BLE001
            pass
    if hasattr(o, "steps"):
        for nom_etape, etape in o.steps:
            sous = decrire_objet(etape, prof + 2)
            lignes.append(f"{ind}  - étape `{nom_etape}` → {sous[0].strip().lstrip('- ')}")
            lignes.extend(sous[1:])
    if hasattr(o, "transformers_") or hasattr(o, "transformers"):
        for tr in getattr(o, "transformers_", None) or o.transformers:
            nom_tr, obj_tr, cols = tr[0], tr[1], tr[2]
            ncols = len(cols) if hasattr(cols, "__len__") and not isinstance(cols, str) else cols
            tn = obj_tr if isinstance(obj_tr, str) else type(obj_tr).__name__
            if hasattr(obj_tr, "steps"):
                tn = "Pipeline(" + " → ".join(type(s[1]).__name__ for s in obj_tr.steps) + ")"
            lignes.append(f"{ind}  - transformateur `{nom_tr}` : {tn} sur {ncols} colonne(s)")
    for attr in ("estimators_", "estimators"):
        if hasattr(o, attr) and not hasattr(o, "steps"):
            try:
                ests = getattr(o, attr)
                noms = [type(e[1] if isinstance(e, tuple) else e).__name__ for e in list(ests)[:6]]
                lignes.append(f"{ind}  - `{attr}` ({len(ests)}) : {_court(noms, 6)}")
            except Exception:  # noqa: BLE001
                pass
            break
    if hasattr(o, "final_estimator_"):
        lignes.append(f"{ind}  - `final_estimator_` : {type(o.final_estimator_).__name__}")
    return lignes


def audit_joblibs(racines: dict[str, Path]) -> tuple[list[str], dict[str, int]]:
    md: list[str] = []
    stats = {"total": 0, "ok": 0, "echec": 0}
    for nom_racine, racine in racines.items():
        md.append(f"\n### `{nom_racine}` — `{racine}`\n")
        for p in _fichiers(racine, "*.joblib"):
            stats["total"] += 1
            rel = p.relative_to(racine)
            md.append(f"\n#### `{rel}` ({_mo(p)} Mo)\n")
            try:
                with warnings.catch_warnings(record=True) as w:
                    warnings.simplefilter("always")
                    obj = joblib.load(p)
                md.append("Chargement : **OK**" + (f" (avec {len(w)} avertissement(s) : {str(w[0].message)[:160]})" if w else ""))
                md.append("")
                md.extend(decrire_objet(obj))
                stats["ok"] += 1
                del obj
            except Exception as e:  # noqa: BLE001
                stats["echec"] += 1
                md.append(f"Chargement : **ÉCHEC** — `{type(e).__name__}: {e}`")
                md.append("```\n" + traceback.format_exc()[-900:] + "\n```")
    return md, stats


def audit_model_cards(ml_new: Path) -> tuple[list[str], dict[str, dict[str, Any]]]:
    md = ["| id | champion | métrique de sélection | métriques test (extrait) | entrées | seuil | sklearn |", "|---|---|---|---|---|---|---|"]
    cartes: dict[str, dict[str, Any]] = {}
    for p in _fichiers(ml_new, "model_card.json"):
        c = lire_json(p)
        cartes[c["id"]] = c
        mt = c.get("metrics_test", {})
        extrait = " · ".join(f"{k} {v:.3f}" for k, v in list(mt.items())[:8] if isinstance(v, (int, float)))
        md.append(
            f"| `{c['id']}` | {c.get('champion')} | {c.get('selection_metric')} | {extrait} | {len(c.get('inputs', []))} | "
            f"{c.get('decision_threshold', '—')} | {c.get('provenance', {}).get('sklearn', '?')} |"
        )
    return md, cartes


def audit_clustering(ml_all: Path, ml_new: Path) -> list[str]:
    md = [
        "| dataset | algo | dossier | modèle | profils | assignations | métriques | recherche | figures | notebook |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]

    def oui(b: Any) -> str:
        return "✔" if b else "✘"

    for ds in DATASETS:
        for algo in ALGOS:
            if ds in ("chicago", "metro"):
                d = ml_new / ds / "notebook output" / "clustering" / algo
                nb = ml_new / ds / "cluster" / f"clustering_{algo}_{ds}.ipynb"
            else:
                d = ml_all / "notebook_outputs" / ds / "clustering" / algo
                nb = ml_all / "cluster" / ds / f"clustering_{algo}_{ds}.ipynb"
            existe = d.is_dir()
            f = (lambda motif, d=d: sorted(d.glob(motif))) if existe else (lambda motif: [])
            figs = sorted((d / "figures").glob("*.png")) if existe and (d / "figures").is_dir() else []
            md.append(
                f"| {ds} | {algo} | {oui(existe)} | {oui(f('*model*.joblib'))} | {oui(f('*profiles*.csv'))} | "
                f"{oui(f('cluster_assignments*.csv'))} | {oui(f('metrics.csv'))} | {oui(f('*search*.csv'))} | "
                f"{len(figs)} | {oui(nb.is_file())} |"
            )
    return md


def _mesures(o: Any, acc: set[str], cols: set[str]) -> None:
    if isinstance(o, dict):
        if "Measure" in o and isinstance(o["Measure"], dict):
            m = o["Measure"]
            ent = m.get("Expression", {}).get("SourceRef", {}).get("Entity", "?")
            acc.add(f"{ent}[{m.get('Property')}]")
        if "Column" in o and isinstance(o["Column"], dict):
            m = o["Column"]
            ent = m.get("Expression", {}).get("SourceRef", {}).get("Entity", "?")
            cols.add(f"{ent}[{m.get('Property')}]")
        for v in o.values():
            _mesures(v, acc, cols)
    elif isinstance(o, list):
        for v in o:
            _mesures(v, acc, cols)


def _titre_visuel(v: dict[str, Any]) -> str:
    try:
        t = v["visual"]["visualContainerObjects"]["title"][0]["properties"]["text"]["expr"]["Literal"]["Value"]
        return str(t).strip("'")
    except Exception:  # noqa: BLE001
        return ""


def audit_pbix(pbix: Path) -> tuple[list[str], dict[str, Any]]:
    md: list[str] = []
    resume: dict[str, Any] = {"pages": []}
    with zipfile.ZipFile(pbix) as z:
        noms = z.namelist()
        md.append(f"- Fichier : `{pbix}` ({pbix.stat().st_size / 1_048_576:.1f} Mo, {len(noms)} entrées, lecture seule)")
        fmt = "PBIR (Report/definition/…)" if any(n.startswith("Report/definition/") for n in noms) else "ancien format (Report/Layout)"
        md.append(f"- Format : {fmt}")
        visuels_perso = sorted({n.split("/")[2] for n in noms if n.startswith("Report/CustomVisuals/")})
        md.append(f"- Visuels personnalisés : {', '.join(f'`{v}`' for v in visuels_perso) or 'aucun'}")
        md.append(f"- Modèle de données : `DataModel` ({z.getinfo('DataModel').file_size / 1_048_576:.1f} Mo, binaire compressé VertiPaq — les expressions DAX n'y sont pas lisibles directement)")
        ordre = json.loads(z.read("Report/definition/pages/pages.json").decode("utf-8-sig"))
        toutes_mesures: set[str] = set()
        for pid in ordre.get("pageOrder", []):
            page = json.loads(z.read(f"Report/definition/pages/{pid}/page.json").decode("utf-8-sig"))
            vis = [n for n in noms if n.startswith(f"Report/definition/pages/{pid}/visuals/") and n.endswith("visual.json")]
            types: dict[str, int] = {}
            mes: set[str] = set()
            cols: set[str] = set()
            titres: list[str] = []
            for n in vis:
                v = json.loads(z.read(n).decode("utf-8-sig"))
                vt = v.get("visual", {}).get("visualType") or ("groupe" if "visualGroup" in v else "?")
                types[vt] = types.get(vt, 0) + 1
                _mesures(v, mes, cols)
                t = _titre_visuel(v)
                if t:
                    titres.append(t)
            toutes_mesures |= mes
            resume["pages"].append({"id": pid, "nom": page.get("displayName"), "visuels": len(vis)})
            md.append(f"\n#### Page « {page.get('displayName')} » — ID `{pid}` ({page.get('width')}×{page.get('height')})\n")
            md.append(f"- {len(vis)} visuels : " + ", ".join(f"{k} × {v}" for k, v in sorted(types.items())))
            if titres:
                md.append("- Titres : " + " · ".join(f"« {t} »" for t in titres))
            md.append("- Mesures : " + (", ".join(f"`{m}`" for m in sorted(mes)) or "—"))
            md.append("- Colonnes : " + (", ".join(f"`{m}`" for m in sorted(cols)) or "—"))
        md.append(f"\n**Mesures DAX référencées dans les visuels ({len(toutes_mesures)})** : " + ", ".join(f"`{m}`" for m in sorted(toutes_mesures)))
        resume["mesures"] = sorted(toutes_mesures)
    return md, resume


def grille(cartes: dict[str, dict[str, Any]], ml_new: Path) -> list[str]:
    md = ["| dataset | classification | régression |", "|---|---|---|"]
    equipe = {
        "chicago_classification": ml_new / "chicago" / "notebook output" / "classification" / "chicago_classification_best_model.joblib",
        "metro_regression": ml_new / "metro" / "notebook output" / "regression" / "traffic_regression_best_model.joblib",
    }
    for ds in DATASETS:
        cellules = []
        for t in TACHES:
            mid = f"{ds}_{t}"
            if mid in cartes:
                c = cartes[mid]
                cellules.append(f"✔ `{mid}` — {c['champion']} (nouvelle génération, model_card)")
            elif mid in equipe and equipe[mid].is_file():
                cellules.append(f"✔ `{mid}` — modèle d'origine de l'équipe (`{equipe[mid].name}`), adaptateur P02")
            else:
                cellules.append(f"✘ `{mid}` — introuvable")
        md.append(f"| {ds} | {cellules[0]} | {cellules[1]} |")
    return md


def main() -> None:
    import numpy
    import pandas
    import scipy
    import sklearn

    ml_all, ml_new, pbix = source("ml_all"), source("ml_new"), source("pbix")
    md: list[str] = [
        "# Audit des sources — VIGIE",
        "",
        f"Généré par `pipelines/audit_sources.py` le {dt.datetime.now():%d/%m/%Y à %H:%M} (lecture seule).",
        "",
        "## 1. Environnement",
        "",
        f"- Python {platform.python_version()} ({sys.platform})",
        f"- scikit-learn {sklearn.__version__} · numpy {numpy.__version__} · pandas {pandas.__version__} · scipy {scipy.__version__} · joblib {joblib.__version__}",
        "",
        "## 2. Grille 6 × 2 des modèles supervisés",
        "",
    ]
    cartes_md, cartes = audit_model_cards(ml_new)
    md += grille(cartes, ml_new)
    md += ["", "## 3. Fiches `model_card.json`", ""] + cartes_md
    md += ["", "## 4. Sorties de clustering disponibles", ""] + audit_clustering(ml_all, ml_new)
    md += ["", "## 5. Rapport Power BI", ""]
    try:
        pbix_md, _ = audit_pbix(pbix)
        md += pbix_md
    except Exception as e:  # noqa: BLE001
        md.append(f"Inspection impossible : `{type(e).__name__}: {e}`")
    md += ["", "## 6. Fichiers `.joblib` (chargement et contenu)", ""]
    jl_md, stats = audit_joblibs({"ML_ALL": ml_all, "ML_NEW": ml_new})
    md.append(f"**{stats['total']} fichiers · {stats['ok']} chargés · {stats['echec']} en échec.**")
    md += jl_md
    md += [
        "",
        "## 7. Vérifications complémentaires (phase P02)",
        "",
        "- **Cohérence des KPI avec le rapport Power BI** : expressions DAX extraites du `.pbix`, définitions réappliquées aux CSV DfT et comparaison chiffrée dans [`KPI_VERIFICATION.md`](KPI_VERIFICATION.md).",
        "- **Non-régression des 12 modèles et reconstruction des deux adaptateurs** : [`../pipelines/PROVENANCE_MODELES.md`](../pipelines/PROVENANCE_MODELES.md).",
        "- **Provenance des exports de clustering** : [`../pipelines/PROVENANCE.md`](../pipelines/PROVENANCE.md).",
    ]
    sortie = RACINE / "docs" / "AUDIT.md"
    sortie.write_text("\n".join(md) + "\n", encoding="utf-8", newline="\n")
    print(f"docs/AUDIT.md écrit ({len(md)} lignes) — joblib : {stats}")


if __name__ == "__main__":
    main()
