"""Contrôle des JSON de clustering générés par `pipelines/export_clusters.py`.

Schéma, tailles, cohérence étiquettes / profils, et — si les sources `ML_NEW` / `ML_ALL` sont accessibles —
égalité des métriques avec les fichiers d'origine de l'équipe (`metrics.csv`). Le test relit les CSV
directement, sans passer par le script d'export, pour ne pas vérifier ce script avec lui-même.
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path
from typing import Any

import pytest
import yaml

RACINE = Path(__file__).resolve().parents[2]
DOSSIER = RACINE / "web" / "public" / "data" / "clusters"
PUBLIC = RACINE / "web" / "public"
DATASETS = ("collision", "vehicle", "driver", "casualty", "chicago", "metro")
ALGOS = ("kmeans", "dbscan", "gmm")
PROVENANCES = {"export d'origine", "ré-exécution sur copie", "sorties enregistrées du notebook"}
TAILLE_MAX = 1_048_576  # 1 Mo
POINTS_MAX = 5000
CLES_DATASET = {
    "meta", "dataset", "titre", "n_lignes", "variables", "rappel_cible", "algo_retenu", "justification",
    "algorithmes", "cible", "justification_detail", "nuage_commun",
}
CLES_ALGO = {
    "disponible", "provenance", "parametres", "metriques", "recherche", "profils", "points", "figures",
    "metriques_pipeline", "variables", "sources", "notes",
}
CLES_METRIQUES = {"silhouette", "davies_bouldin", "calinski_harabasz", "n_clusters", "bruit_pct", "couverture_pct"}
CLES_PROFIL = {"cluster", "taille", "part_pct", "valeurs", "taux_cible_pct", "resume_fr"}
# K-Means exportés par l'équipe dans ML_ALL (driver n'en a pas)
KMEANS_UK_EXPORTES = ("collision", "casualty", "vehicle")


def _charger(nom: str) -> dict[str, Any]:
    chemin = DOSSIER / f"{nom}.json"
    assert chemin.exists(), f"{chemin} absent : lancer `python -m pipelines.export_clusters`"
    return json.loads(chemin.read_text(encoding="utf-8"), parse_constant=_refuser_constante)


def _refuser_constante(valeur: str) -> None:
    raise AssertionError(f"JSON non strict : {valeur}")


def _source(nom: str) -> Path:
    cfg = yaml.safe_load((RACINE / "pipelines" / "config.yaml").read_text(encoding="utf-8"))
    return Path(cfg["sources"][nom])


def _premiere_ligne(chemin: Path) -> dict[str, str]:
    with chemin.open(encoding="utf-8-sig", newline="") as f:
        return next(csv.DictReader(f))


@pytest.fixture(scope="module", params=DATASETS)
def doc(request: pytest.FixtureRequest) -> dict[str, Any]:
    return _charger(request.param)


def test_fichiers_presents_et_legers() -> None:
    for nom in (*DATASETS, "index"):
        chemin = DOSSIER / f"{nom}.json"
        assert chemin.exists(), chemin
        assert chemin.stat().st_size < TAILLE_MAX, f"{nom}.json dépasse 1 Mo"


def test_schema_dataset(doc: dict[str, Any]) -> None:
    assert CLES_DATASET <= set(doc), CLES_DATASET - set(doc)
    assert doc["dataset"] in DATASETS
    assert doc["meta"]["script"] == "pipelines/export_clusters.py"
    assert doc["meta"]["sources"] and all(not Path(s).is_absolute() for s in doc["meta"]["sources"])
    assert isinstance(doc["n_lignes"], int) and doc["n_lignes"] > 0
    assert doc["variables"] and all(isinstance(v, str) for v in doc["variables"])
    assert "n'utilise pas la cible" in doc["rappel_cible"]
    assert set(doc["algorithmes"]) == set(ALGOS)
    assert doc["algo_retenu"] in ALGOS
    assert doc["algorithmes"][doc["algo_retenu"]]["disponible"]
    assert len(doc["justification"]) > 80
    assert doc["cible"]["nature"] in ("taux", "moyenne")


def test_schema_algorithmes(doc: dict[str, Any]) -> None:
    for algo, e in doc["algorithmes"].items():
        ou = f"{doc['dataset']}/{algo}"
        assert CLES_ALGO <= set(e), (ou, CLES_ALGO - set(e))
        assert e["provenance"] in PROVENANCES, ou
        if not e["disponible"]:
            continue
        assert CLES_METRIQUES <= set(e["metriques"]), ou
        m = e["metriques"]
        for cle in ("silhouette", "davies_bouldin", "calinski_harabasz"):
            assert m[cle] is None or (isinstance(m[cle], (int, float)) and math.isfinite(m[cle])), (ou, cle)
        if m["silhouette"] is not None:
            assert -1.0 <= m["silhouette"] <= 1.0, ou
        assert isinstance(m["n_clusters"], int) and m["n_clusters"] >= 1, ou
        assert m["bruit_pct"] + m["couverture_pct"] == pytest.approx(100.0, abs=1e-6), ou
        if algo != "dbscan":
            assert m["bruit_pct"] == 0.0, ou
        assert isinstance(e["recherche"], list), ou
        assert isinstance(e["parametres"], dict), ou
        # une métrique recalculée par le pipeline ne se glisse jamais dans les métriques des notebooks
        if e["provenance"] != "export d'origine":
            assert m["silhouette"] is None and m["davies_bouldin"] is None and m["calinski_harabasz"] is None, ou
        if e["metriques_pipeline"] is not None:
            assert e["provenance"] == "ré-exécution sur copie", ou
            assert "pipeline" in e["metriques_pipeline"]["origine"], ou


def test_profils_et_points_coherents(doc: dict[str, Any]) -> None:
    for algo, e in doc["algorithmes"].items():
        if not e["disponible"]:
            continue
        ou = f"{doc['dataset']}/{algo}"
        profils = e["profils"]
        assert profils, ou
        ids = [p["cluster"] for p in profils]
        assert len(ids) == len(set(ids)), ou
        assert len([c for c in ids if c != -1]) == e["metriques"]["n_clusters"], ou
        assert sum(p["taille"] for p in profils) == e["n_echantillon"], ou
        assert sum(p["part_pct"] for p in profils) == pytest.approx(100.0, abs=0.2), ou
        for p in profils:
            assert CLES_PROFIL <= set(p), ou
            assert isinstance(p["cluster"], int) and p["cluster"] >= -1, ou
            assert p["taille"] > 0 and 0 < p["part_pct"] <= 100, ou
            assert isinstance(p["resume_fr"], str) and len(p["resume_fr"]) > 15, ou
            assert "nan" not in p["resume_fr"].lower() and "None" not in p["resume_fr"], (ou, p["resume_fr"])
            if doc["cible"]["nature"] == "taux":
                assert p["taux_cible_pct"] is None or 0 <= p["taux_cible_pct"] <= 100, ou
            else:
                assert p["taux_cible_pct"] is None and p["moyenne_cible"] is not None, ou
        if algo != "dbscan":
            assert -1 not in ids, ou
        bruit = next((p for p in profils if p["cluster"] == -1), None)
        if bruit is not None:
            assert bruit["taille"] == e["metriques"]["n_bruit"], ou

        points = e["points"]
        if e["provenance"] == "sorties enregistrées du notebook":
            assert points is None, ou
            continue
        assert points["colonnes"] == ["pc1", "pc2", "pc3", "cluster"], ou
        assert points["n"] == len(points["valeurs"]) <= POINTS_MAX, ou
        assert points["n"] <= points["n_source"] == e["n_echantillon"], ou
        assert all(len(v) == 4 for v in points["valeurs"]), ou
        assert all(isinstance(v[3], int) for v in points["valeurs"]), ou
        assert all(math.isfinite(x) for v in points["valeurs"] for x in v[:3]), ou
        etiquettes = {v[3] for v in points["valeurs"]}
        assert etiquettes <= set(ids), (ou, etiquettes - set(ids))
        # tout cluster d'au moins 0,1 % de l'échantillon est visible dans le nuage
        assert {p["cluster"] for p in profils if p["part_pct"] >= 0.1} <= etiquettes, ou
        if points["n"] == points["n_source"]:
            for p in profils:
                assert sum(1 for v in points["valeurs"] if v[3] == p["cluster"]) == p["taille"], ou
        var = points["variance_expliquee_pct"]
        assert var is None or (len(var) == 3 and all(0 < x < 100 for x in var) and var[0] >= var[1] >= var[2]), ou


def test_nuage_commun(doc: dict[str, Any]) -> None:
    nuages = [e["points"]["valeurs"] for e in doc["algorithmes"].values() if e["points"]]
    identiques = len(nuages) == 3 and all(
        len(n) == len(nuages[0]) and all(a[:3] == b[:3] for a, b in zip(n, nuages[0], strict=True)) for n in nuages[1:]
    )
    assert doc["nuage_commun"] == identiques


def test_figures_copiees(doc: dict[str, Any]) -> None:
    for algo, e in doc["algorithmes"].items():
        if not e["disponible"]:
            continue
        assert e["figures"], f"{doc['dataset']}/{algo} sans figure"
        for fig in e["figures"]:
            assert fig["fichier"].startswith(f"/figures/{doc['dataset']}/{algo}/"), fig
            assert len(fig["titre"]) > 10, fig
            chemin = PUBLIC / fig["fichier"].lstrip("/")
            assert chemin.exists(), chemin
            assert chemin.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n", chemin


def test_index() -> None:
    index = _charger("index")
    assert [e["dataset"] for e in index["datasets"]] == list(DATASETS)
    for e in index["datasets"]:
        doc = _charger(e["dataset"])
        retenu = doc["algorithmes"][doc["algo_retenu"]]
        assert e["titre"] == doc["titre"] and e["n_lignes"] == doc["n_lignes"]
        assert e["algo_retenu"] == doc["algo_retenu"]
        assert e["n_clusters"] == retenu["metriques"]["n_clusters"]
        assert e["metriques"] == retenu["metriques"]
        assert e["algos_disponibles"] == [a for a in ALGOS if doc["algorithmes"][a]["disponible"]]
        assert e["taille_octets"] == (DOSSIER / f"{e['dataset']}.json").stat().st_size
        marquant = e["profil_marquant"]
        assert marquant is not None and marquant["cluster"] != -1
        assert marquant["resume_fr"] in {p["resume_fr"] for p in retenu["profils"]}


@pytest.mark.parametrize("dataset", ["chicago", "metro"])
@pytest.mark.parametrize("algo", ALGOS)
def test_metriques_identiques_aux_exports_ml_new(dataset: str, algo: str) -> None:
    origine = _source("ml_new") / dataset / "notebook output" / "clustering" / algo / "metrics.csv"
    if not origine.exists():
        pytest.skip(f"source absente : {origine}")
    attendu = _premiere_ligne(origine)
    e = _charger(dataset)["algorithmes"][algo]
    m = e["metriques"]
    assert e["provenance"] == "export d'origine"
    assert m["silhouette"] == pytest.approx(float(attendu["silhouette"]), abs=1e-12)
    assert m["davies_bouldin"] == pytest.approx(float(attendu["davies_bouldin"]), abs=1e-12)
    assert m["calinski_harabasz"] == pytest.approx(float(attendu["calinski_harabasz"]), abs=1e-9)
    assert m["n_clusters"] == int(attendu["n_clusters"])
    assert m["couverture_pct"] == pytest.approx(float(attendu["coverage"]) * 100, abs=1e-4)
    assert m["n_bruit"] == int(attendu["noise_count"])
    assert m["bruit_pct"] == pytest.approx(int(attendu["noise_count"]) / e["n_echantillon"] * 100, abs=1e-4)


@pytest.mark.parametrize("dataset", KMEANS_UK_EXPORTES)
def test_kmeans_uk_identique_aux_exports_ml_all(dataset: str) -> None:
    dossier = _source("ml_all") / "notebook_outputs" / dataset / "clustering" / "kmeans"
    if not (dossier / "metrics.csv").exists():
        pytest.skip(f"source absente : {dossier}")
    attendu = _premiere_ligne(dossier / "metrics.csv")
    e = _charger(dataset)["algorithmes"]["kmeans"]
    m = e["metriques"]
    assert e["provenance"] == "export d'origine"
    assert m["silhouette"] == pytest.approx(float(attendu["silhouette"]), abs=1e-12)
    assert m["davies_bouldin"] == pytest.approx(float(attendu["davies_bouldin"]), abs=1e-12)
    assert m["calinski_harabasz"] == pytest.approx(float(attendu["calinski_harabasz"]), abs=1e-9)
    assert m["n_clusters"] == int(attendu["k"])
    with (dossier / "kmeans_cluster_profiles.csv").open(encoding="utf-8-sig", newline="") as f:
        tailles = {int(ligne["cluster"]): int(ligne["Effectif"]) for ligne in csv.DictReader(f)}
    assert {p["cluster"]: p["taille"] for p in e["profils"]} == tailles


def test_driver_kmeans_vient_d_une_reexecution() -> None:
    e = _charger("driver")["algorithmes"]["kmeans"]
    assert e["provenance"] in ("ré-exécution sur copie", "sorties enregistrées du notebook")
    # effectifs affichés par le notebook d'origine (cellule 13, sortie enregistrée)
    assert {p["cluster"]: p["taille"] for p in e["profils"]} == {0: 3026, 1: 1491, 2: 483}
