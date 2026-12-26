"""Non-régression des modèles servis par l'API.

Pour chaque modèle : charger `api/artifacts/<id>/model.joblib`, appliquer l'adaptateur s'il y en a un, et
retrouver à 1e-6 près les prédictions enregistrées par le notebook (`echantillon_test.json`, 20 lignes de test).

Le test ne lit que le projet (`api/`, `web/public/`) : il passe sans accès aux sources `ML_NEW`.
Il est volontairement indépendant de `pipelines/build_registry.py`, pour ne pas vérifier ce script avec lui-même.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from types import ModuleType
from typing import Any

import joblib
import numpy as np
import pandas as pd
import pytest
import yaml

RACINE = Path(__file__).resolve().parents[2]
API = RACINE / "api"
TOLERANCE = 1e-6
N_LIGNES = 20
IDS_ATTENDUS = sorted(
    [
        "france_classification",
        *(
            f"{dataset}_{tache}"
            for dataset in ("collision", "casualty", "driver", "vehicle", "chicago", "metro")
            for tache in ("classification", "regression")
        ),
    ]
)
CLES_FICHE = {
    "id",
    "dataset",
    "task",
    "title",
    "target",
    "champion",
    "selection_metric",
    "decision_threshold",
    "metrics_test",
    "baseline_test",
    "sizes",
    "inputs",
    "excluded_features",
    "files",
    "provenance",
    "adapter",
}


def _lire_json_strict(chemin: Path) -> Any:
    """JSON strict : `NaN` et `Infinity` sont refusés, comme dans un navigateur."""

    def refuser(constante: str) -> None:
        raise ValueError(f"{chemin} : constante JSON non standard {constante!r}")

    return json.loads(chemin.read_text(encoding="utf-8"), parse_constant=refuser)


@pytest.fixture(scope="module")
def adaptateurs() -> ModuleType:
    chemin = API / "app" / "adapters.py"
    spec = importlib.util.spec_from_file_location("vigie_adapters_test", chemin)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def registre() -> list[dict[str, Any]]:
    with (API / "registry" / "models.yaml").open(encoding="utf-8") as f:
        return yaml.safe_load(f)["models"]


def _charger(identifiant: str) -> tuple[dict[str, Any], dict[str, Any], Any]:
    dossier = API / "artifacts" / identifiant
    carte = _lire_json_strict(dossier / "model_card.json")
    echantillon = _lire_json_strict(dossier / "echantillon_test.json")
    return carte, echantillon, joblib.load(dossier / "model.joblib")


def _entrees(carte: dict[str, Any], echantillon: dict[str, Any]) -> pd.DataFrame:
    """Lignes JSON → DataFrame : nombres en float (null → NaN), catégories en texte."""
    df = pd.DataFrame([ligne["inputs"] for ligne in echantillon["lignes"]])
    for entree in carte["inputs"]:
        if entree["type"] == "number":
            df[entree["name"]] = pd.to_numeric(df[entree["name"]], errors="coerce").astype("float64")
        else:
            assert all(isinstance(v, str) for v in df[entree["name"]]), f"{entree['name']} doit être du texte"
            df[entree["name"]] = df[entree["name"]].astype(object)
    return df


def test_registre_liste_tous_les_modeles(registre: list[dict[str, Any]], adaptateurs: ModuleType) -> None:
    assert sorted(m["id"] for m in registre) == IDS_ATTENDUS
    for modele in registre:
        assert modele["id"] == f"{modele['dataset']}_{modele['task']}"
        assert (API / modele["artifacts"] / "model.joblib").is_file()
        assert modele["origin"] in ("equipe", "nouvelle_generation", "atelier")
        assert modele["adapter"] is None or modele["adapter"] in adaptateurs.ADAPTERS
    assert {m["id"] for m in registre if m["origin"] == "equipe"} == {"chicago_classification", "metro_regression"}
    assert {m["id"] for m in registre if m["origin"] == "atelier"} == {"collision_regression", "france_classification"}
    assert {m["id"] for m in registre if m["adapter"]} == set(adaptateurs.ADAPTERS)


@pytest.mark.parametrize("identifiant", IDS_ATTENDUS)
def test_fiche_au_format_commun(identifiant: str, registre: list[dict[str, Any]]) -> None:
    carte, echantillon, modele = _charger(identifiant)
    assert CLES_FICHE <= set(carte), f"clés manquantes : {CLES_FICHE - set(carte)}"
    assert carte["id"] == identifiant
    assert carte["adapter"] == next(m["adapter"] for m in registre if m["id"] == identifiant)

    for entree in carte["inputs"]:
        if entree["type"] == "category":
            valeurs = [v["value"] for v in entree["values"]]
            assert entree["default"] in valeurs
            assert all(isinstance(v, str) for v in valeurs)
            assert all({"value", "label", "count", "freq"} <= set(v) for v in entree["values"])
            assert all(0 <= v["freq"] <= 1 for v in entree["values"])
        else:
            assert entree["type"] == "number"
            assert entree["abs_min"] <= entree["min"] <= entree["default"] <= entree["max"] <= entree["abs_max"]
            assert isinstance(entree["integer"], bool)

    noms = [e["name"] for e in carte["inputs"]]
    assert echantillon["colonnes_entree"] == noms
    if carte["adapter"] is None:
        assert set(noms) == set(modele.feature_names_in_)

    dossier = API / "artifacts" / identifiant
    for cle in ("model", "metrics", "importance", "sample"):
        if carte["files"][cle] is not None:
            assert (dossier / carte["files"][cle]).is_file(), f"{cle} : fichier absent"
    figures = RACINE / "web" / "public" / "figures" / "modeles" / identifiant
    assert carte["files"]["figures"], "aucune figure"
    for nom in carte["files"]["figures"]:
        assert (figures / nom).is_file(), f"figure absente : {nom}"


@pytest.mark.parametrize("identifiant", IDS_ATTENDUS)
def test_predictions_du_notebook_reproduites(identifiant: str, adaptateurs: ModuleType) -> None:
    carte, echantillon, modele = _charger(identifiant)
    assert len(echantillon["lignes"]) == N_LIGNES
    entrees = _entrees(carte, echantillon)
    attendu = pd.DataFrame([ligne["attendu"] for ligne in echantillon["lignes"]])
    assert list(attendu.columns) == echantillon["colonnes_prediction"]

    if carte["adapter"]:
        x = adaptateurs.ADAPTERS[carte["adapter"]](entrees)
        assert list(x.columns) == list(modele.feature_names_in_), "l'adaptateur ne rend pas les colonnes du modèle"
    else:
        x = entrees[list(modele.feature_names_in_)]

    if carte["task"] == "regression":
        ecart = np.abs(modele.predict(x) - attendu["y_pred"].to_numpy(dtype="float64"))
        assert ecart.max() <= TOLERANCE, f"valeur prédite : écart max {ecart.max():.3e}"
        return

    proba = modele.predict_proba(x)
    colonnes_proba = [c for c in attendu.columns if c.startswith("proba_")]
    assert colonnes_proba, "aucune probabilité enregistrée"
    for colonne in colonnes_proba:
        indice = list(modele.classes_).index(int(colonne.removeprefix("proba_")))
        ecart = np.abs(proba[:, indice] - attendu[colonne].to_numpy(dtype="float64"))
        assert ecart.max() <= TOLERANCE, f"{colonne} : écart max {ecart.max():.3e}"

    seuil = carte["decision_threshold"]
    if seuil is not None:
        classe = (proba[:, list(modele.classes_).index(1)] >= seuil).astype(int)
    else:
        classe = np.asarray(modele.classes_)[proba.argmax(axis=1)].astype(int)
    assert (classe == attendu["y_pred"].to_numpy(dtype=int)).all(), "classe prédite différente"


def test_adaptateur_chicago_conventions(adaptateurs: ModuleType) -> None:
    ligne = {
        "posted_speed_limit": 0,  # hors [1, 80] → manquant, imputé ensuite par le pipeline
        "num_units": "2",
        "latitude": None,
        "longitude": -87.6,
        "crash_hour": "0",
        "crash_day_of_week": "1",  # dimanche
        "crash_month": "1",
        "first_crash_type": None,
        "trafficway_type": "NOT DIVIDED",
        "traffic_control_device": "NO CONTROLS",
        "weather_condition": "CLEAR",
        "lighting_condition": "DAYLIGHT",
        "alignment": "STRAIGHT AND LEVEL",
        "roadway_surface_cond": "DRY",
        "road_defect": "NO DEFECTS",
        "intersection_related_i": None,
    }
    x = adaptateurs.ADAPTERS["chicago_classification"](pd.DataFrame([ligne])).iloc[0]
    assert list(x.index) == list(adaptateurs.CHICAGO_FEATURES)
    assert np.isnan(x["posted_speed_limit"]) and np.isnan(x["latitude"])
    assert x["num_units"] == 2.0
    # Origine des cycles : minuit, dimanche (code 1) et janvier donnent sin = 0, cos = 1.
    for colonne in ("crash_hour", "crash_day_of_week", "crash_month"):
        assert x[f"{colonne}_sin"] == 0.0 and x[f"{colonne}_cos"] == 1.0
    assert x["first_crash_type"] == "INCONNU" and x["intersection_related_i"] == "INCONNU"

    en_nombres = {**ligne, "num_units": 2, "crash_hour": 0, "crash_day_of_week": 1, "crash_month": 1}
    y = adaptateurs.ADAPTERS["chicago_classification"](pd.DataFrame([en_nombres])).iloc[0]
    assert x.drop(["posted_speed_limit", "latitude"]).equals(y.drop(["posted_speed_limit", "latitude"]))


def test_adaptateur_metro_conventions(adaptateurs: ModuleType) -> None:
    base = {
        "temp_c": 20,
        "rain_1h": 0,
        "snow_1h": 0,
        "clouds_all": 50,
        "hour": 8,
        "weekday": 0,
        "month": 1,
        "weather_main": "Clear",
        "is_holiday": 0,
    }
    lignes = [
        # Lundi 8 h en janvier, saisi en texte ; orage (modalité rare) ; pluie au-delà du maximum du train.
        {**base, "rain_1h": 80, "hour": "8", "weekday": "0", "month": "1", "weather_main": "Thunderstorm"},
        # Valeurs absentes ou hors bornes de validité → médianes du train ; météo absente → aucune indicatrice.
        {
            **base,
            "temp_c": None,
            "rain_1h": 500,
            "snow_1h": None,
            "clouds_all": 150,
            "weather_main": None,
            "is_holiday": 1,
        },
        {
            **base,
            "temp_c": -3.3,
            "rain_1h": 0.25,
            "clouds_all": 75,
            "hour": 17,
            "weekday": 6,
            "month": 12,
            "weather_main": "Rain",
        },
    ]
    x = adaptateurs.ADAPTERS["metro_regression"](pd.DataFrame(lignes))
    assert list(x.columns) == list(adaptateurs.METRO_FEATURES)
    normalisees = x[list(adaptateurs.METRO_COLONNES_PREPARATION)]
    assert ((normalisees >= 0) & (normalisees <= 1)).all().all()
    # Le modèle a appris sur un CSV écrit avec 8 chiffres significatifs : l'adaptateur doit rendre ces valeurs-là.
    assert normalisees.map(lambda v: float(f"{v:.8g}") == v).all().all()
    assert not normalisees.iloc[2].map(lambda v: v in (0.0, 0.5, 1.0)).all(), "ligne témoin trop simple"

    assert x.loc[0, ["hour", "weekday", "month"]].tolist() == [8.0, 0.0, 1.0]
    assert x.loc[0, "weekday_sin"] == 0.5 and x.loc[0, "weekday_cos"] == 1.0  # lundi = origine du cycle
    assert x.loc[0, "month_sin"] == 0.5 and x.loc[0, "month_cos"] == 1.0  # janvier = origine du cycle
    assert x.loc[0, "rain_log1p"] == 1.0  # borné au maximum du train
    assert x.loc[0, "weather_main_AUTRE_RARE"] == 1.0
    indicatrices = [c for c in x.columns if c.startswith("weather_main_")]
    assert x.loc[0, indicatrices].sum() == 1.0 and x.loc[1, indicatrices].sum() == 0.0
    assert x.loc[1, "rain_log1p"] == 0.0 and x.loc[1, "clouds_all"] == 0.4 and x.loc[1, "is_holiday"] == 1.0
    assert x.loc[2, "weather_main_Rain"] == 1.0

    with pytest.raises(ValueError, match="hour"):
        adaptateurs.ADAPTERS["metro_regression"](pd.DataFrame([{**lignes[2], "hour": None}]))
    with pytest.raises(ValueError, match="manquantes"):
        adaptateurs.ADAPTERS["metro_regression"](pd.DataFrame(lignes).drop(columns=["weather_main"]))


def test_index_web_coherent_avec_les_fiches() -> None:
    index = _lire_json_strict(RACINE / "web" / "public" / "data" / "modeles" / "index.json")
    assert {"genere_le", "source", "script"} <= set(index["meta"])
    assert sorted(m["id"] for m in index["modeles"]) == IDS_ATTENDUS
    for resume in index["modeles"]:
        carte = _lire_json_strict(API / "artifacts" / resume["id"] / "model_card.json")
        assert resume["metrics_test"] == carte["metrics_test"]
        assert resume["baseline_test"] == carte["baseline_test"]
        assert resume["n_inputs"] == len(carte["inputs"])
        principale = resume["metrique_principale"]
        assert principale["valeur"] == carte["metrics_test"][principale["nom"]]
        if carte["task"] == "regression":
            assert principale["nom"] == "MAE"
        elif resume["id"] == "metro_classification":
            assert principale["nom"] == "Macro-F1"
        else:
            assert principale["nom"] == "PR-AUC"


def test_adaptateur_collisions_par_heure_conventions(adaptateurs: ModuleType) -> None:
    base = {"hour": "17", "day_of_week": "2", "month": "10", "jour_ferie": "0"}
    lignes = [base, {**base, "day_of_week": "1"}, {**base, "day_of_week": "7"}, {**base, "jour_ferie": "1"}]
    x = adaptateurs.ADAPTERS["collision_regression"](pd.DataFrame(lignes))
    assert list(x.columns) == list(adaptateurs.HORAIRE_FEATURES)
    # Codes DfT 2 (lundi), 1 (dimanche), 7 (samedi) → 0, 6, 5 ; un lundi férié compte comme un dimanche.
    assert x["dow_eff"].tolist() == [0.0, 6.0, 5.0, 6.0]
    assert x["hour"].tolist() == [17.0] * 4 and x["month"].tolist() == [10.0] * 4


def test_adaptateur_france_une_seule_modalite_par_variable(adaptateurs: ModuleType) -> None:
    carte, echantillon, _ = _charger("france_classification")
    x = adaptateurs.ADAPTERS["france_classification"](_entrees(carte, echantillon))
    assert list(x.columns) == list(adaptateurs.FRANCE_FEATURES) and len(x.columns) == 127
    for variable, modalites in adaptateurs.FRANCE_MODALITES.items():
        assert (x[[f"{variable}_{m}" for m in modalites]].sum(axis=1) == 1).all(), variable
