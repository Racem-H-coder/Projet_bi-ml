"""Tests de l'API : chaque modèle répond, reproduit les prédictions des notebooks et refuse les entrées invalides."""

from __future__ import annotations

import io
import json
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app

ARTEFACTS = Path(__file__).resolve().parent.parent / "artifacts"
IDS = sorted(p.name for p in ARTEFACTS.iterdir() if (p / "model_card.json").is_file())
TOLERANCE = 1e-6


@pytest.fixture(scope="session")
def client() -> TestClient:
    with TestClient(app) as c:
        yield c


def _echantillon(modele_id: str) -> list[dict]:
    with (ARTEFACTS / modele_id / "echantillon_test.json").open(encoding="utf-8") as f:
        lignes = json.load(f)["lignes"]
    # Lignes dont toutes les valeurs figurent dans la fiche (les autres sont couvertes par pipelines/tests/test_registry.py)
    return [ligne for ligne in lignes if not ligne.get("hors_fiche")][:5]


def test_sante(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    corps = r.json()
    assert corps["statut"] == "ok"
    assert corps["modeles_charges"] == 13
    assert corps["scikit_learn"] == "1.9.1"


def test_treize_modeles(client: TestClient) -> None:
    modeles = client.get("/models").json()["modeles"]
    assert len(modeles) == 13
    assert {(m["dataset"], m["task"]) for m in modeles} == {
        (d, t) for d in ("collision", "casualty", "driver", "vehicle", "chicago", "metro") for t in ("classification", "regression")
    } | {("france", "classification")}
    for m in modeles:
        assert m["metrique_principale"]["valeur"] is not None, m["id"]


def test_modele_inconnu(client: TestClient) -> None:
    assert client.get("/models/inexistant").status_code == 404
    assert client.post("/predict/inexistant", json={"inputs": {}}).status_code == 404


@pytest.mark.parametrize("modele_id", IDS)
def test_fiche(client: TestClient, modele_id: str) -> None:
    fiche = client.get(f"/models/{modele_id}").json()
    assert fiche["card"]["id"] == modele_id
    assert fiche["comparaison_modeles"], "tableau de comparaison des modèles absent"
    assert len(fiche["card"]["inputs"]) == fiche["n_inputs"]


@pytest.mark.parametrize("modele_id", IDS)
def test_prediction_par_defaut(client: TestClient, modele_id: str) -> None:
    """Chaque modèle répond avec les valeurs par défaut de sa fiche."""
    r = client.post(f"/predict/{modele_id}", json={"inputs": {}, "completer_defauts": True})
    assert r.status_code == 200, r.text
    corps = r.json()
    carte = client.get(f"/models/{modele_id}").json()["card"]
    assert len(corps["defauts_utilises"]) == len(carte["inputs"])
    if carte["task"] == "classification":
        assert abs(sum(corps["probabilities"].values()) - 1) < 1e-9
        assert corps["label"]
    else:
        assert isinstance(corps["prediction"], float)
        assert corps["interval"]["bas"] <= corps["prediction"] <= corps["interval"]["haut"]
    facteurs = corps["top_factors"]["facteurs"]
    assert facteurs and "Permutation locale" in corps["top_factors"]["methode"]
    assert all(f["score_min"] - 1e-9 <= f["score_max"] for f in facteurs)


@pytest.mark.parametrize("modele_id", IDS)
def test_reproduit_les_notebooks(client: TestClient, modele_id: str) -> None:
    """5 lignes de test : la réponse de l'API est identique à la prédiction enregistrée par le notebook."""
    lignes = _echantillon(modele_id)
    if len(lignes) < 5:
        pytest.skip("lignes de test hors fiche : voir test_reproduit_les_notebooks_hors_fiche")
    for ligne in lignes:
        r = client.post(f"/predict/{modele_id}", json={"inputs": ligne["inputs"], "avec_facteurs": False})
        assert r.status_code == 200, r.text
        corps, attendu = r.json(), ligne["attendu"]
        if corps["task"] == "regression":
            assert abs(corps["prediction"] - attendu["y_pred"]) < TOLERANCE
        else:
            for cle, valeur in attendu.items():
                if cle.startswith("proba_"):
                    assert abs(corps["probabilities"][cle.removeprefix("proba_")] - valeur) < TOLERANCE, cle
            assert corps["prediction"] == attendu["y_pred"]


@pytest.mark.parametrize("modele_id", IDS)
def test_reproduit_les_notebooks_hors_fiche(client: TestClient, modele_id: str) -> None:
    """Les 20 lignes de test, y compris celles dont une valeur n'existe pas dans la fiche (ex. Chicago régression :
    le test couvre octobre-décembre, absents du train). L'API refuse ces valeurs (422) ; on vérifie donc la chaîne
    interne de prédiction (mêmes fonctions que la route, sans la validation du formulaire)."""
    from app import service
    from app.registry import registre

    m = registre.obtenir(modele_id)
    assert m is not None
    with (ARTEFACTS / modele_id / "echantillon_test.json").open(encoding="utf-8") as f:
        lignes = json.load(f)["lignes"]
    sorties = service.scores_bruts(m, service.construire_tableau(m, [ligne["inputs"] for ligne in lignes]))
    for sortie, ligne in zip(sorties, lignes, strict=True):
        attendu = ligne["attendu"]
        if m.tache == "regression":
            assert abs(float(sortie) - attendu["y_pred"]) < TOLERANCE
        else:
            for j, classe in enumerate(m.classes):
                if f"proba_{classe}" in attendu:
                    assert abs(float(sortie[j]) - attendu[f"proba_{classe}"]) < TOLERANCE
    # Par la route HTTP : un nombre inconnu (null) est accepté ; une catégorie absente de la fiche est refusée (422).
    categories = {e["name"] for e in m.entrees if e["type"] == "category"}
    for ligne in [x for x in lignes if x.get("hors_fiche")][:3]:
        r = client.post(f"/predict/{modele_id}", json={"inputs": ligne["inputs"], "avec_facteurs": False})
        if set(ligne["hors_fiche"]) & categories:
            assert r.status_code == 422
        else:
            assert r.status_code == 200, r.text
            assert abs(r.json()["score"]["valeur"] - (ligne["attendu"].get("proba_1", ligne["attendu"]["y_pred"]))) < TOLERANCE


def _score(client: TestClient, modele_id: str, **entrees: object) -> float:
    r = client.post(f"/predict/{modele_id}", json={"inputs": entrees, "completer_defauts": True, "avec_facteurs": False})
    assert r.status_code == 200, r.text
    return r.json()["score"]["valeur"]


def test_collisions_par_heure_coherentes(client: TestClient) -> None:
    """Pointe du vendredi > nuit ; un jour férié donne la même prévision qu'un dimanche."""
    pointe = _score(client, "collision_regression", hour="17", day_of_week="6")
    nuit = _score(client, "collision_regression", hour="3", day_of_week="6")
    assert pointe > 15 > 5 > nuit >= 0
    ferie = _score(client, "collision_regression", day_of_week="3", jour_ferie="1")
    assert ferie == _score(client, "collision_regression", day_of_week="1", jour_ferie="0")


def test_blesse_ou_indemne_coherent(client: TestClient) -> None:
    """Un piéton heurté est presque toujours blessé ; un automobiliste ceinturé l'est moins que sans ceinture."""
    heurte = {"vehicule_adverse": "Aucun (seul)", "nb_vehicules": 1, "obsm": "Piéton", "col": "Autre collision"}
    pieton = _score(client, "france_classification", catu="Piéton", equipement="Aucun", **heurte)
    ceinture = _score(client, "france_classification", equipement="Ceinture")
    sans = _score(client, "france_classification", equipement="Aucun")
    assert pieton > 0.9
    assert ceinture < sans


def test_entrees_invalides(client: TestClient) -> None:
    carte = client.get("/models/collision_classification").json()["card"]
    defauts = {e["name"]: e["default"] for e in carte["inputs"]}
    categorie = next(e["name"] for e in carte["inputs"] if e["type"] == "category")
    nombre = next(e for e in carte["inputs"] if e["type"] == "number")

    # Champ manquant
    r = client.post("/predict/collision_classification", json={"inputs": {k: v for k, v in defauts.items() if k != categorie}})
    assert r.status_code == 422
    assert any(e["champ"] == categorie and "manquant" in e["message"] for e in r.json()["erreurs"])

    # Catégorie inconnue
    r = client.post("/predict/collision_classification", json={"inputs": {**defauts, categorie: "valeur_impossible"}})
    assert r.status_code == 422
    assert "non reconnue" in r.json()["erreurs"][0]["message"]

    # Nombre hors limites
    r = client.post("/predict/collision_classification", json={"inputs": {**defauts, nombre["name"]: nombre["abs_max"] + 1000}})
    assert r.status_code == 422
    assert "hors limites" in r.json()["erreurs"][0]["message"]

    # Nombre non numérique et champ inconnu
    r = client.post("/predict/collision_classification", json={"inputs": {**defauts, nombre["name"]: "vite", "champ_fantome": 1}})
    assert r.status_code == 422
    messages = " ".join(e["message"] for e in r.json()["erreurs"])
    assert "pas un nombre" in messages and "inconnu" in messages

    # Corps mal formé
    assert client.post("/predict/collision_classification", json={"mauvais": 1}).status_code == 422


def test_codes_numeriques_acceptes(client: TestClient) -> None:
    """Un code DfT envoyé en nombre (6) est équivalent au texte ("6")."""
    carte = client.get("/models/collision_classification").json()["card"]
    defauts = {e["name"]: e["default"] for e in carte["inputs"]}
    categorie = next(e for e in carte["inputs"] if e["type"] == "category" and str(e["default"]).lstrip("-").isdigit())
    texte = client.post("/predict/collision_classification", json={"inputs": defauts, "avec_facteurs": False}).json()
    nombre = client.post(
        "/predict/collision_classification",
        json={"inputs": {**defauts, categorie["name"]: int(categorie["default"])}, "avec_facteurs": False},
    ).json()
    assert texte["probabilities"] == nombre["probabilities"]


def test_comparaison_scenarios(client: TestClient) -> None:
    carte = client.get("/models/metro_regression").json()["card"]
    heure = next(e for e in carte["inputs"] if e["name"] == "hour")
    autres = [str(v["value"]) for v in heure["values"] if str(v["value"]) != str(heure["default"])][:2]
    r = client.post(
        "/predict/metro_regression/compare",
        json={"base_inputs": {}, "variations": [{"nom": f"heure {h}", "inputs": {"hour": h}} for h in autres]},
    )
    assert r.status_code == 200, r.text
    corps = r.json()
    assert len(corps["scenarios"]) == 2
    for s in corps["scenarios"]:
        assert abs(s["ecart_vs_reference"] - (s["score"] - corps["reference"]["score"]["valeur"])) < 1e-9


@pytest.mark.parametrize("modele_id", ["vehicle_classification", "collision_regression", "metro_classification"])
def test_lot_csv(client: TestClient, modele_id: str) -> None:
    modele = client.get(f"/predict/{modele_id}/batch/modele.csv")
    assert modele.status_code == 200
    entete = pd.read_csv(io.StringIO(modele.text), dtype=str)
    echantillon = _echantillon(modele_id)
    if len(echantillon) < 5:
        pytest.skip("lignes de test hors fiche pour ce modèle")
    lignes = pd.DataFrame([ligne["inputs"] for ligne in echantillon])[list(entete.columns)]
    r = client.post(f"/predict/{modele_id}/batch", files={"fichier": ("lot.csv", lignes.to_csv(index=False), "text/csv")})
    assert r.status_code == 200, r.text
    resultat = pd.read_csv(io.StringIO(r.text))
    assert len(resultat) == 5 and "prediction" in resultat.columns
    for (_, ligne), attendu in zip(resultat.iterrows(), [x["attendu"] for x in _echantillon(modele_id)], strict=True):
        assert abs(float(ligne["prediction"]) - float(attendu["y_pred"])) < TOLERANCE

    # Colonne manquante → 422 explicite
    r = client.post(
        f"/predict/{modele_id}/batch",
        files={"fichier": ("lot.csv", lignes.drop(columns=[entete.columns[0]]).to_csv(index=False), "text/csv")},
    )
    assert r.status_code == 422 and "colonne manquante" in r.text


def test_donnees(client: TestClient) -> None:
    assert client.get("/clusters/inconnu").status_code == 404
    r = client.get("/kpis")
    assert r.status_code == 200 and r.json()["annees"]
    derniere = r.json()["annees"][-1]["annee"]
    assert client.get(f"/kpis?annee={derniere}").json()["annee"]["annee"] == derniere
    assert client.get("/kpis?annee=1066").status_code == 404
