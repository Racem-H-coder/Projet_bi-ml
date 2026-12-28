"""Tests du dictionnaire des codes DfT et des libellés français (``pipelines/build_codebook.py``).

Les fichiers générés sont comparés aux sources en lecture seule (``CODES_DFT.csv``, fiches ``model_card.json``,
données des deux modèles d'équipe). Sans accès aux sources, ces tests-là sont ignorés ; les tests de cohérence
interne et de la logique de traduction tournent toujours.
"""

from __future__ import annotations

import csv
import math
from pathlib import Path
from typing import Any

import pytest

from pipelines import build_codebook as bc
from pipelines.common import RACINE, lire_json, source

CHEMIN_CSV = source("data_dw") / "CODES_DFT.csv"
CHEMIN_CODEBOOK = RACINE / "api" / "registry" / "codebook.json"
CHEMIN_LIBELLES = RACINE / "web" / "src" / "i18n" / "libelles_fr.json"
CHEMIN_VARIABLES = RACINE / "web" / "src" / "i18n" / "variables_fr.json"

sources_requises = pytest.mark.skipif(
    not CHEMIN_CSV.exists() or not bc.chemins_fiches(),
    reason="sources en lecture seule absentes (CODES_DFT.csv ou fiches modèle)",
)


@pytest.fixture(scope="module")
def codebook() -> dict[str, Any]:
    return lire_json(CHEMIN_CODEBOOK)


@pytest.fixture(scope="module")
def libelles() -> dict[str, Any]:
    return lire_json(CHEMIN_LIBELLES)


@pytest.fixture(scope="module")
def variables() -> dict[str, Any]:
    return lire_json(CHEMIN_VARIABLES)


@pytest.fixture(scope="module")
def fiches() -> dict[str, dict[str, Any]]:
    return bc.lire_fiches()


def _lignes_csv() -> list[dict[str, str]]:
    with CHEMIN_CSV.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


# ---------------------------------------------------------------------------------------------------------
# codebook.json
# ---------------------------------------------------------------------------------------------------------


@sources_requises
def test_codebook_reproduit_le_nombre_de_lignes_du_csv(codebook: dict[str, Any]) -> None:
    lignes = _lignes_csv()
    meta = codebook["meta"]
    assert meta["nb_lignes_source"] == len(lignes)
    nb_codes = sum(len(codes) for codes in codebook["champs"].values())
    lignes_en_double = sum(d["occurrences"] - 1 for d in meta["doublons_source"])
    assert nb_codes == meta["nb_codes"]
    assert nb_codes + lignes_en_double == len(lignes)
    assert len(codebook["champs"]) == meta["nb_champs"] == len({ligne["champ"] for ligne in lignes})


@sources_requises
def test_codebook_est_une_transcription_fidele(codebook: dict[str, Any]) -> None:
    for ligne in _lignes_csv():
        assert codebook["champs"][ligne["champ"]][ligne["code"]] == ligne["libelle"]


# ---------------------------------------------------------------------------------------------------------
# libelles_fr.json
# ---------------------------------------------------------------------------------------------------------


@sources_requises
def test_les_onze_fiches_sont_lues(fiches: dict[str, dict[str, Any]]) -> None:
    assert len(fiches) == 11
    assert "chicago_classification" not in fiches and "metro_regression" not in fiches


@sources_requises
def test_chaque_valeur_categorielle_des_fiches_est_traduite(
    fiches: dict[str, dict[str, Any]], libelles: dict[str, Any]
) -> None:
    manques: list[str] = []
    nb_valeurs = 0
    for identifiant, fiche in fiches.items():
        for entree in fiche["inputs"]:
            if entree["type"] != "category":
                continue
            traduites = libelles["variables"].get(entree["name"], {})
            for v in entree["values"]:
                nb_valeurs += 1
                assert isinstance(v["value"], str), f"{identifiant} / {entree['name']} : valeur non textuelle"
                item = traduites.get(v["value"])
                if not item or not item.get("fr", "").strip() or not item.get("en", "").strip():
                    manques.append(f"{identifiant} / {entree['name']} / {v['value']}")
    assert nb_valeurs > 0
    assert not manques, f"valeurs sans traduction : {manques}"


@sources_requises
def test_le_libelle_d_origine_est_celui_de_la_fiche(
    fiches: dict[str, dict[str, Any]], libelles: dict[str, Any]
) -> None:
    for identifiant, fiche in fiches.items():
        for entree in fiche["inputs"]:
            if entree["type"] != "category":
                continue
            for v in entree["values"]:
                label = v.get("label")
                if isinstance(label, str) and label.strip():
                    en = libelles["variables"][entree["name"]][v["value"]]["en"]
                    assert en == label, f"{identifiant} / {entree['name']} / {v['value']}"
                else:  # null, ou NaN quand pandas a lu le libellé « None » comme manquant
                    assert label is None or (isinstance(label, float) and math.isnan(label))


@sources_requises
def test_chaque_valeur_des_modeles_d_equipe_est_traduite(libelles: dict[str, Any]) -> None:
    valeurs = bc.valeurs_des_modeles_equipe()
    assert set(bc.COLONNES_CHICAGO) <= set(valeurs) and "weather_main" in valeurs
    manques = [
        f"{variable} / {valeur}"
        for variable, connues in valeurs.items()
        for valeur in connues
        if not libelles["variables"].get(variable, {}).get(valeur, {}).get("fr", "").strip()
    ]
    assert not manques, f"valeurs sans traduction : {manques}"


def test_aucune_traduction_vide(libelles: dict[str, Any]) -> None:
    assert libelles["meta"]["nb_variables"] == len(libelles["variables"])
    assert libelles["meta"]["nb_valeurs"] == sum(len(v) for v in libelles["variables"].values())
    for variable, valeurs in libelles["variables"].items():
        assert valeurs, f"{variable} : aucune valeur"
        for valeur, item in valeurs.items():
            assert set(item) == {"fr", "en"}, f"{variable} / {valeur}"
            assert item["fr"].strip() and item["en"].strip(), f"{variable} / {valeur}"
            assert item["fr"] == item["fr"].strip()


def test_conventions_de_traduction(libelles: dict[str, Any]) -> None:
    v = libelles["variables"]
    assert v["road_type"]["3"] == {"fr": "Route à chaussées séparées", "en": "Dual carriageway"}
    assert v["road_type"]["7"]["fr"] == "Bretelle"
    assert v["road_type"]["1"]["fr"] == "Rond-point / giratoire"
    assert v["light_conditions"]["4"]["fr"] == "Nuit, éclairage allumé"
    assert v["junction_control"]["4"]["fr"] == "Cédez-le-passage ou sans signalisation"
    assert v["junction_detail"]["-1"]["fr"] == "Donnée manquante ou hors plage"
    assert v["intersection_related_i"]["-1"]["fr"] == "Inconnu"
    assert v["weather_condition"]["RAIN"]["fr"] == "Pluie"
    assert v["lighting_condition"]["DAYLIGHT"]["fr"] == "Plein jour"
    assert v["first_crash_type"]["REAR END"]["fr"] == "Collision arrière"
    # Libellé « None » du dictionnaire, lu comme NaN dans les fiches : repris de CODES_DFT.csv.
    assert v["special_conditions_at_site"]["0"] == {"fr": "Aucune", "en": "None"}
    assert v["carriageway_hazards"]["0"] == {"fr": "Aucun", "en": "None"}
    # Conventions de jours vérifiées dans les données : DfT et Chicago 1 = dimanche, Metro 0 = lundi.
    assert v["day_of_week"]["1"]["fr"] == v["crash_day_of_week"]["1"]["fr"] == "Dimanche"
    assert v["weekday"]["0"]["fr"] == "Lundi" and v["weekday"]["6"]["fr"] == "Dimanche"
    assert v["month"] == v["crash_month"] and len(v["month"]) == 12
    assert v["hour"] == v["crash_hour"] and len(v["hour"]) == 24


def test_valeurs_de_chicago_et_metro_en_casse_normale(libelles: dict[str, Any]) -> None:
    for variable in (*bc.COLONNES_CHICAGO, "weather_main"):
        for valeur, item in libelles["variables"][variable].items():
            fr = item["fr"]
            assert fr[0].isupper() and fr != fr.upper(), f"{variable} / {valeur} : « {fr} »"


# ---------------------------------------------------------------------------------------------------------
# variables_fr.json
# ---------------------------------------------------------------------------------------------------------


def _verifier_variable(nom: str, variables: dict[str, Any]) -> None:
    v = variables["variables"].get(nom)
    assert v is not None, f"variable sans libellé : {nom}"
    assert v["label"].strip() and v["aide"].strip(), nom
    assert v["unite"] is None or v["unite"] in bc.UNITES, nom
    assert v["groupe"] in bc.GROUPES, nom


@sources_requises
def test_chaque_variable_d_entree_des_fiches_a_un_label(
    fiches: dict[str, dict[str, Any]], variables: dict[str, Any]
) -> None:
    for fiche in fiches.values():
        for entree in fiche["inputs"]:
            _verifier_variable(entree["name"], variables)
        assert fiche["target"]["name"] in variables["cibles"]


def test_fiches_des_ateliers_lues_dans_le_projet(
    variables: dict[str, Any], libelles: dict[str, Any], monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Une ancienne fiche `collision_regression` restée dans ML_NEW est ignorée. Tourne sans les sources."""
    for dataset, tache in (("collision", "regression"), ("collision", "classification")):
        dossier = tmp_path / dataset / "notebook output" / tache
        dossier.mkdir(parents=True)
        (dossier / "model_card.json").write_text('{"target": {"name": "number_of_casualties"}, "inputs": []}', encoding="utf-8")
    monkeypatch.setattr(bc, "source", lambda _nom: tmp_path)
    lues = bc.lire_fiches()
    assert set(lues) == {"collision_classification", *bc.MODELES_ATELIERS}
    assert lues["collision_regression"]["target"]["name"] == "collisions_par_heure"
    for identifiant in bc.MODELES_ATELIERS:
        fiche = lues[identifiant]
        assert fiche["target"]["name"] in variables["cibles"]
        assert variables["meta"]["entrees_par_modele"][identifiant] == [e["name"] for e in fiche["inputs"]]
        for entree in fiche["inputs"]:
            _verifier_variable(entree["name"], variables)
            if entree["type"] == "category":
                assert {v["value"] for v in entree["values"]} <= set(libelles["variables"][entree["name"]])


def test_variables_des_modeles_d_equipe_cibles_et_datasets(variables: dict[str, Any], libelles: dict[str, Any]) -> None:
    for noms in bc.ENTREES_EQUIPE.values():
        for nom in noms:
            _verifier_variable(nom, variables)
    for nom in libelles["variables"]:
        _verifier_variable(nom, variables)
    assert set(variables["cibles"]) == set(bc.CIBLES_ATTENDUES)
    for nom, cible in variables["cibles"].items():
        assert cible["label"].strip() and cible["aide"].strip(), nom
        assert cible["unite"] is None or cible["unite"] in bc.UNITES_CIBLES, nom
    assert list(variables["datasets"]) == list(bc.DATASETS)
    assert variables["datasets"]["collision"] == "Collisions (Royaume-Uni)"
    assert variables["datasets"]["metro"] == "Metro I-94 (Minneapolis–Saint Paul)"


def test_unites_reelles(variables: dict[str, Any]) -> None:
    v, c = variables["variables"], variables["cibles"]
    assert v["speed_limit"]["unite"] == v["posted_speed_limit"]["unite"] == "mph"
    assert v["engine_capacity_cc"]["unite"] == "cm³"
    assert v["temp_c"]["unite"] == "°C" and v["temp"]["unite"] == "K"
    assert v["rain_1h"]["unite"] == v["snow_1h"]["unite"] == v["rain_mm"]["unite"] == "mm"
    assert v["clouds_all"]["unite"] == "%"
    assert c["traffic_volume"]["unite"] == "véh/h"
    assert c["age_of_driver"]["unite"] == c["age_of_vehicle"]["unite"] == c["age_of_casualty"]["unite"] == "ans"


# ---------------------------------------------------------------------------------------------------------
# Logique du script
# ---------------------------------------------------------------------------------------------------------


def _traductions_minimales() -> dict[str, Any]:
    return {
        "glossaire": {"Dry": "Sèche", "Data missing or out of range": "Donnée manquante ou hors plage"},
        "exceptions": {},
        "champs_exclus": {"police_force": "noms propres"},
        "hors_dft": {"weather_main": {"Rain": "Pluie"}},
        "alias": {},
    }


def test_construction_des_libelles() -> None:
    champs = {
        "road_surface_conditions": {"1": "Dry", "-1": "Data missing  or out of range "},
        "police_force": {"1": "X"},
    }
    libelles, anomalies = bc.construire_libelles(
        champs,
        {"road_surface_conditions": {"1": "Dry", "-1": None}, "weather_main": {"Rain": None}},
        {},
        _traductions_minimales(),
    )
    assert libelles == {
        "road_surface_conditions": {
            "1": {"fr": "Sèche", "en": "Dry"},
            "-1": {"fr": "Donnée manquante ou hors plage", "en": "Data missing  or out of range "},
        },
        "weather_main": {"Rain": {"fr": "Pluie", "en": "Rain"}},
    }
    assert len(anomalies) == 1 and "road_surface_conditions / -1" in anomalies[0]


@pytest.mark.parametrize(
    ("champs", "fiches", "equipe", "attendu"),
    [
        ({"road_surface_conditions": {"1": "Dry", "2": "Wet or damp"}}, {}, {}, "Wet or damp"),
        ({"road_surface_conditions": {"1": "Dry"}}, {"road_surface_conditions": {"42": "Lava"}}, {}, "42"),
        ({}, {"weather_main": {"Rain": None, "Tornado": None}}, {}, "weather_main / Tornado"),
        ({}, {}, {"first_crash_type": {"TRAIN": None}}, "first_crash_type / TRAIN"),
    ],
)
def test_echec_si_une_traduction_manque(
    champs: dict[str, dict[str, str]],
    fiches: dict[str, dict[str, str | None]],
    equipe: dict[str, dict[str, str | None]],
    attendu: str,
) -> None:
    with pytest.raises(bc.ErreurCodebook, match="traduction") as erreur:
        bc.construire_libelles(champs, fiches, equipe, _traductions_minimales())
    assert attendu in str(erreur.value)


def test_typographie_francaise() -> None:
    assert bc.typographier("Plus défavorisés, 10–20 %") == "Plus défavorisés, 10–20\u00a0%"
    assert bc.typographier("Moto de 50 cm³ ou moins") == "Moto de 50\u00a0cm³ ou moins"
    assert bc.typographier("Hors intersection (à plus de 20 m)") == "Hors intersection (à plus de 20\u00a0m)"
    assert bc.typographier("Moto : scooter « test » ") == "Moto\u00a0: scooter «\u00a0test\u00a0»"
    assert bc.typographier("1 correspond au dimanche et 4 branches") == "1 correspond au dimanche et 4 branches"
    assert bc.normaliser(" masked by  parked vehicle ") == "masked by parked vehicle"


@sources_requises
def test_les_fichiers_generes_sont_a_jour(
    codebook: dict[str, Any], libelles: dict[str, Any], variables: dict[str, Any]
) -> None:
    """Les JSON versionnés correspondent aux sources et aux tables de traduction actuelles."""

    def sans_date(document: dict[str, Any]) -> dict[str, Any]:
        return {**document, "meta": {k: v for k, v in document["meta"].items() if k != "genere_le"}}

    frais = bc.generer()
    for nom, sur_disque in (("codebook", codebook), ("libelles", libelles), ("variables", variables)):
        assert sans_date(frais[nom]) == sans_date(sur_disque), (
            f"{nom} n'est plus à jour : relancer `python -m pipelines.build_codebook`"
        )
