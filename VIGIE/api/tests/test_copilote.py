"""Tests du copilote : outils réels, contrat d'URL, 9 questions démo ancrées, boucle avec faux fournisseur, garde-fous."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from dataclasses import replace
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import service
from app.copilote import routes as routes_copilote
from app.copilote.agent import Limites
from app.copilote.ancrage import non_ancres, preuves
from app.copilote.demo import GUIDES, guide_pour, rediger
from app.copilote.fournisseur import ErreurFournisseur, FournisseurScripte, ReponseModele
from app.copilote.outils import OUTILS, ErreurOutil, definitions, executer
from app.main import app
from app.registry import registre


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        app.state.parametres = replace(app.state.parametres, anthropic_api_key="", groq_api_key="")
        yield c


@pytest.fixture(autouse=True)
def propre(monkeypatch):
    routes_copilote.recentes.clear()
    monkeypatch.setattr(routes_copilote, "LIMITES", Limites(cadence_s=0))
    monkeypatch.setattr(routes_copilote, "fabrique_fournisseur", None)
    yield
    routes_copilote.recentes.clear()


@pytest.fixture
def req(client):
    return SimpleNamespace(app=app)


def evenements(response) -> list[tuple[str, dict[str, Any]]]:
    sortie = []
    for bloc in response.text.replace("\r", "").strip().split("\n\n"):
        lignes = bloc.split("\n")
        sortie.append((lignes[0].removeprefix("event: "), json.loads(lignes[1].removeprefix("data: "))))
    return sortie


def kpis_fichier() -> dict[str, Any]:
    p = app.state.parametres.donnees / "kpis_uk.json"
    return json.loads(p.read_text(encoding="utf-8"))


# ---------------------------------------------------------------- outils


def test_definitions_completes():
    noms = [d["name"] for d in definitions()]
    assert noms == ["list_models", "get_model_card", "predict", "compare_scenarios", "get_cluster_profiles", "get_kpis", "open_page"]
    for d in definitions():
        assert d["input_schema"]["type"] == "object" and d["eager_input_streaming"] is True and d["description"]


def test_list_models(req):
    r = executer("list_models", {}, req)
    assert r["type"] == "catalogue" and r["nombre"] == 13 == len(registre.modeles)
    assert {m["id"] for m in r["modeles"]} == set(registre.modeles)
    assert all(m["lien"] == f"/predire/{m['dataset']}/{m['tache']}" for m in r["modeles"])


def test_get_model_card(req):
    r = executer("get_model_card", {"model_id": "collision_classification"}, req)
    carte = registre.obtenir("collision_classification").carte
    assert r["champion"] == carte["champion"] and r["metrique"]["nom"] == "PR-AUC"
    assert r["metrique"]["valeur"] == carte["metrics_test"]["PR-AUC"]
    assert [e["nom"] for e in r["entrees"]] == [e["name"] for e in carte["inputs"]]


def test_predict_regression_defauts(req):
    r = executer("predict", {"model_id": "metro_regression", "inputs": {"hour": "8", "weekday": "0"}}, req)
    m = registre.obtenir("metro_regression")
    assert r["type"] == "prediction" and r["tache"] == "regression"
    assert r["nb_entrees_fournies"] == 2 and r["nb_defauts"] == len(m.entrees) - 2
    assert set(r["defauts_utilises"]) == {e["name"] for e in m.entrees} - {"hour", "weekday"}
    assert r["lien"].startswith("/predire/metro/regression?") and "hour=8" in r["lien"]
    # La valeur est exactement celle du service de prédiction de l'API.
    assert r["valeur"] == pytest.approx(service.predire(m, {"hour": "8", "weekday": "0"}, completer_defauts=True)["prediction"])


def test_predict_classification(req):
    r = executer("predict", {"model_id": "collision_classification", "inputs": {"light_conditions": "4"}}, req)
    assert sum(p["valeur"] for p in r["probabilites"]) == pytest.approx(1)
    assert r["seuil"] is not None and r["libelle"]


def test_compare_scenarios(req):
    args = {"model_id": "metro_regression", "base_inputs": {"hour": "8"}, "variations": [{"nom": "Soir", "inputs": {"hour": "18"}}]}
    r = executer("compare_scenarios", args, req)
    seul = executer("predict", {"model_id": "metro_regression", "inputs": {"hour": "8"}}, req)
    assert r["reference"]["score"] == pytest.approx(seul["valeur"])
    assert len(r["scenarios"]) == 1 and r["scenarios"][0]["ecart"] == pytest.approx(r["scenarios"][0]["score"] - r["reference"]["score"])


def test_get_cluster_profiles(req):
    r = executer("get_cluster_profiles", {"dataset": "chicago"}, req)
    fichier = json.loads((app.state.parametres.donnees / "clusters" / "chicago.json").read_text(encoding="utf-8"))
    assert r["algorithme"] == fichier["algo_retenu"]
    attendus = fichier["algorithmes"][r["algorithme"]]["profils"]
    assert [p["part_pct"] for p in r["profils"]] == [p["part_pct"] for p in attendus]
    assert executer("get_cluster_profiles", {"dataset": "casualty", "algorithm": "kmeans"}, req)["algorithme"] == "kmeans"


def test_get_kpis(req):
    k = kpis_fichier()
    r = executer("get_kpis", {}, req)
    assert r["annee"] == k["derniere_annee"]["annee"] and r["mesures"]["collisions"] == k["derniere_annee"]["collisions"]
    premiere = k["annees"][0]
    assert executer("get_kpis", {"year": premiere["annee"]}, req)["mesures"]["ksi"] == premiere["ksi"]
    with pytest.raises(ErreurOutil, match="absente"):
        executer("get_kpis", {"year": 1990}, req)


@pytest.mark.parametrize(
    ("cible", "params", "attendu"),
    [
        ("/explorer/tableaux-de-bord/collision", {}, "/explorer/tableaux-de-bord/collision"),
        ("/explorer/carte-uk", {}, "/explorer/carte-uk"),
        ("/explorer/metro/", {}, "/explorer/metro"),
        ("/explorer/clusters/chicago", {"algo": "gmm"}, "/explorer/clusters/chicago?algo=gmm"),
        ("/predire", {}, "/predire"),
        ("/predire/metro/regression", {"hour": 8, "weather_main": "Snow"}, "/predire/metro/regression?hour=8&weather_main=Snow"),
        ("/predire/collision/classification?speed_limit=60", {}, "/predire/collision/classification?speed_limit=60"),
    ],
)
def test_open_page_valide(req, cible, params, attendu):
    r = executer("open_page", {"target": cible, "params": params}, req)
    assert r["type"] == "lien" and r["lien"] == attendu


@pytest.mark.parametrize(
    ("cible", "params"),
    [
        ("https://exemple.org/predire", {}),
        ("//exemple.org", {}),
        ("/admin", {}),
        ("/explorer/tableaux-de-bord/inconnue", {}),
        ("/explorer/clusters/paris", {}),
        ("/explorer/clusters/chicago", {"algo": "hdbscan"}),
        ("/explorer/carte-uk", {"x": 1}),
        ("/predire/metro/regression", {"inconnue": 1}),
        ("/predire/metro/regression", {"weather_main": "Grêle"}),
        ("/predire/lune/regression", {}),
    ],
)
def test_open_page_refuse(req, cible, params):
    with pytest.raises(ErreurOutil):
        executer("open_page", {"target": cible, "params": params}, req)


def test_executer_erreurs(req):
    with pytest.raises(ErreurOutil, match="inconnu"):
        executer("supprimer_tout", {}, req)
    with pytest.raises(ErreurOutil, match="Arguments invalides"):
        executer("get_kpis", {"year": "deux mille"}, req)
    with pytest.raises(ErreurOutil, match="Arguments invalides"):
        executer("list_models", {"en_trop": 1}, req)
    with pytest.raises(ErreurOutil, match="inconnu"):
        executer("predict", {"model_id": "absent"}, req)
    assert set(OUTILS) == {d["name"] for d in definitions()}


# ---------------------------------------------------------------- ancrage


def test_ancrage_unitaire():
    p = preuves({"collisions": 101525, "taux": 26.24, "proba": 0.3405, "ecart": -0.59, "texte": "limite 28,1 mph"})
    assert non_ancres("101 525 collisions, taux 26,2 % ou 26 %, proba 34,1 %, baisse de 0,6 %, 28,1 mph", p) == []
    assert non_ancres("101\u202f525 et 0,34", p) == []
    assert non_ancres("environ 42 000 collisions", p) == ["42 000"]
    assert non_ancres("score 0,7", p) == ["0,7"]


# ---------------------------------------------------------------- mode démo : 9 questions guidées


def test_huit_questions(client):
    s = client.get("/copilote/suggestions").json()
    assert s["mode"] == "demo" and [q["id"] for q in s["questions"]] == list(GUIDES) and len(GUIDES) == 9


@pytest.mark.parametrize("guide", list(GUIDES))
def test_question_guidee_ancree(client, guide):
    ev = evenements(client.post("/copilote/chat", json={"guide": guide}))
    types = [t for t, _ in ev]
    assert types[0] == "debut" and ev[0][1]["mode"] == "demo" and types[-1] == "fin", ev[-1]
    assert "erreur" not in types and "remplacement" not in types
    assert [d["outil"] for t, d in ev if t == "outil"] == [nom for nom, _ in GUIDES[guide].appels]
    resultats = [d for t, d in ev if t == "resultat"]
    assert all("donnees" in d and d["duree_ms"] >= 0 for d in resultats), resultats
    donnees = [d["donnees"] for d in resultats]
    assert donnees[-1]["type"] == "lien" and donnees[-1]["lien"].startswith("/")
    texte = "".join(d["texte"] for t, d in ev if t == "texte")
    assert texte == rediger(donnees) and texte.strip()
    # Test d'ancrage : chaque nombre du texte final figure dans un résultat d'outil.
    assert non_ancres(texte, preuves(donnees)) == []


def test_question_par_texte(client):
    q = GUIDES["neige"].question.replace("’", "'").upper()
    assert guide_pour(q) is GUIDES["neige"]
    ev = evenements(client.post("/copilote/chat", json={"question": q}))
    assert ev[-1][0] == "fin"


def test_demo_refuse_question_libre(client):
    r = client.post("/copilote/chat", json={"question": "Quel temps fera-t-il demain ?"})
    assert r.status_code == 422 and "guidées" in r.json()["detail"]
    assert client.post("/copilote/chat", json={"guide": "absent"}).status_code == 422


# ---------------------------------------------------------------- boucle d'outils avec faux fournisseur


def brancher(monkeypatch, fournisseur) -> None:
    monkeypatch.setattr(routes_copilote, "fabrique_fournisseur", lambda: fournisseur)


def test_boucle_sse(client, monkeypatch):
    k = kpis_fichier()["derniere_annee"]
    f = FournisseurScripte(
        [
            [{"type": "text", "text": "Je consulte les indicateurs."}, {"type": "tool_use", "name": "get_kpis", "input": {}}],
            [{"type": "text", "text": f"En {k['annee']}, {k['collisions']:,} collisions (kpis_uk.json).".replace(",", "\u202f")}],
        ]
    )
    brancher(monkeypatch, f)
    assert client.get("/copilote/suggestions").json()["mode"] == "claude"
    ev = evenements(client.post("/copilote/chat", json={"question": "Bilan UK ?"}))
    types = [t for t, _ in ev]
    assert types[0] == "debut" and types[-1] == "fin"
    assert types.index("outil") < types.index("resultat") < len(types) - 1
    assert types.count("outil") == 1 and "remplacement" not in types
    assert ev[types.index("outil")][1]["libelle"] == "Lit les indicateurs du Royaume-Uni"
    # Le résultat d'outil est renvoyé au modèle au tour suivant, apparié à l'appel.
    retour = f.recus[1][-1]["content"][0]
    assert retour["type"] == "tool_result" and json.loads(retour["content"])["mesures"]["collisions"] == k["collisions"]
    assert ev[-1][1]["appels"] == 1


def test_remplacement_si_chiffre_invente(client, monkeypatch):
    f = FournisseurScripte(
        [[{"type": "tool_use", "name": "get_kpis", "input": {}}], [{"type": "text", "text": "Il y a eu 42 collisions mortelles par jour."}]]
    )
    brancher(monkeypatch, f)
    ev = evenements(client.post("/copilote/chat", json={"question": "Bilan ?"}))
    remplacement = next(d for t, d in ev if t == "remplacement")
    donnees = [d["donnees"] for t, d in ev if t == "resultat"]
    assert remplacement["texte"] == rediger(donnees) and ev[-1][0] == "fin"


def test_erreur_outil_renvoyee_au_modele(client, monkeypatch):
    f = FournisseurScripte(
        [[{"type": "tool_use", "name": "predict", "input": {"model_id": "absent"}}], [{"type": "text", "text": "Ce modèle n'existe pas."}]]
    )
    brancher(monkeypatch, f)
    ev = evenements(client.post("/copilote/chat", json={"question": "Prédis."}))
    resultat = next(d for t, d in ev if t == "resultat")
    assert "erreur" in resultat and "inconnu" in resultat["erreur"]
    assert f.recus[1][-1]["content"][0]["is_error"] is True and ev[-1][0] == "fin"


def test_budget_appels(client, monkeypatch):
    sept = [{"type": "tool_use", "name": "get_kpis", "input": {}} for _ in range(7)]
    f = FournisseurScripte([sept, [{"type": "text", "text": "Voilà."}]])
    brancher(monkeypatch, f)
    ev = evenements(client.post("/copilote/chat", json={"question": "Tout ?"}))
    assert [t for t, _ in ev].count("outil") == Limites().max_appels
    retours = f.recus[1][-1]["content"]
    assert len(retours) == 7 and retours[-1]["is_error"] is True and "Budget" in retours[-1]["content"]
    assert f.outils_actifs == [True, False]  # budget épuisé : le tour suivant n'a plus droit aux outils


def test_nombre_de_tours(client, monkeypatch):
    appel = [{"type": "tool_use", "name": "list_models", "input": {}}]
    f = FournisseurScripte([appel, appel, appel, appel, appel])
    brancher(monkeypatch, f)
    ev = evenements(client.post("/copilote/chat", json={"question": "Boucle ?"}))
    assert f.outils_actifs == [True, True, True, False] and ev[-1][0] == "fin"


class FournisseurLent(FournisseurScripte):
    async def repondre(self, **_: Any) -> AsyncIterator[Any]:
        await asyncio.sleep(5)
        yield ReponseModele(contenu=[])


class FournisseurEnPanne(FournisseurScripte):
    async def repondre(self, **_: Any) -> AsyncIterator[Any]:
        raise ErreurFournisseur("fournisseur_injoignable", "Le fournisseur est injoignable.")
        yield  # pragma: no cover


def test_delai(client, monkeypatch):
    monkeypatch.setattr(routes_copilote, "LIMITES", Limites(delai_s=0.2, cadence_s=0))
    brancher(monkeypatch, FournisseurLent([]))
    ev = evenements(client.post("/copilote/chat", json={"question": "Lent ?"}))
    assert ev[-1] == ("erreur", {"code": "delai", "message": ev[-1][1]["message"]}) and "délai" in ev[-1][1]["message"]


def test_panne_fournisseur(client, monkeypatch):
    brancher(monkeypatch, FournisseurEnPanne([]))
    ev = evenements(client.post("/copilote/chat", json={"question": "Panne ?"}))
    assert ev[-1][0] == "erreur" and ev[-1][1]["code"] == "fournisseur_injoignable"


# ---------------------------------------------------------------- garde-fous HTTP


def test_limite_de_debit(client):
    for _ in range(routes_copilote.MAX_PAR_IP):
        assert client.post("/copilote/chat", json={"guide": "catalogue"}).status_code == 200
    r = client.post("/copilote/chat", json={"guide": "catalogue"})
    assert r.status_code == 429 and int(r.headers["Retry-After"]) >= 1


def test_longueurs(client):
    assert client.post("/copilote/chat", json={"question": "x" * 801}).status_code == 422
    historique = [{"question": "q", "reponse": "r"}] * 7
    assert client.post("/copilote/chat", json={"guide": "bilan", "historique": historique}).status_code == 422


def test_journal_sans_contenu(client, monkeypatch, caplog):
    secret = "Question confidentielle Dupont"
    brancher(monkeypatch, FournisseurScripte([[{"type": "text", "text": "Je ne traite que la sécurité routière."}]]))
    with caplog.at_level(logging.INFO, logger="vigie.copilote"):
        ev = evenements(client.post("/copilote/chat", json={"question": secret}))
    assert ev[-1][0] == "fin"
    journal = " ".join(r.getMessage() for r in caplog.records if r.name == "vigie.copilote")
    assert "req=" in journal and "Dupont" not in journal and "testclient" not in journal


@pytest.mark.parametrize(("guide", "attendu"), [("neige", "relevés de trafic"), ("heure", "relevés de trafic"), ("horaire", "accidents déclarés")])
def test_rappel_adapte_au_sujet(client, guide, attendu):
    """Une réponse sur le trafic ne se termine pas par un rappel sur les accidents."""
    ev = evenements(client.post("/copilote/chat", json={"guide": guide}))
    texte = "".join(d["texte"] for t, d in ev if t == "texte")
    assert "Rappel" in texte and attendu in texte.split("Rappel")[-1]
