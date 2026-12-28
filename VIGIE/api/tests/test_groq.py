"""Tests du fournisseur Groq : traduction des messages, flux, limites et erreurs. Aucun appel réseau (httpx.MockTransport)."""

from __future__ import annotations

import json
from dataclasses import replace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.copilote import groq
from app.copilote import routes as routes_copilote
from app.copilote.agent import Limites
from app.copilote.fournisseur import SYSTEME
from app.copilote.outils import definitions
from app.main import app

CLE = "cle-de-test"


class FauxGroq:
    """Rejoue des réponses HTTP et conserve les demandes reçues."""

    def __init__(self, *reponses: httpx.Response | Exception) -> None:
        self.reponses = list(reponses)
        self.recus: list[dict[str, Any]] = []
        self.entetes: list[httpx.Headers] = []

    def __call__(self, requete: httpx.Request) -> httpx.Response:
        assert str(requete.url) == "https://api.groq.com/openai/v1/chat/completions"
        self.recus.append(json.loads(requete.content))
        self.entetes.append(requete.headers)
        r = self.reponses.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


def flux(*deltas: dict[str, Any], fin: str | None = "stop") -> httpx.Response:
    morceaux = [{"choices": [{"index": 0, "delta": d, "finish_reason": None}]} for d in deltas]
    if fin:
        morceaux.append({"choices": [{"index": 0, "delta": {}, "finish_reason": fin}]})
    corps = "".join(f"data: {json.dumps(m)}\n\n" for m in morceaux) + "data: [DONE]\n\n"
    return httpx.Response(200, text=corps, headers={"content-type": "text/event-stream"})


def appel(nom: str, *arguments: str, ident: str = "call_1") -> list[dict[str, Any]]:
    """Appel d'outil dont les arguments arrivent en plusieurs morceaux."""
    debut = {"tool_calls": [{"index": 0, "id": ident, "type": "function", "function": {"name": nom, "arguments": ""}}]}
    return [debut, *({"tool_calls": [{"index": 0, "function": {"arguments": a}}]} for a in arguments)]


def erreur(statut: int, entetes: dict[str, str] | None = None, **details: Any) -> httpx.Response:
    return httpx.Response(statut, json={"error": {"message": "message d'origine", **details}}, headers=entetes)


@pytest.fixture
def poser(monkeypatch):
    """Pose une question à l'API réglée sur Groq, avec des réponses simulées : renvoie (événements, faux service, attentes)."""
    monkeypatch.setattr(routes_copilote, "LIMITES", Limites(cadence_s=0))
    monkeypatch.setattr(routes_copilote, "fabrique_fournisseur", None)
    attentes: list[float] = []

    async def dormir(s: float) -> None:
        attentes.append(s)

    monkeypatch.setattr(groq.asyncio, "sleep", dormir)
    vrai = groq.FournisseurGroq
    with TestClient(app) as client:
        app.state.parametres = replace(app.state.parametres, groq_api_key=CLE, groq_model="openai/gpt-oss-120b", anthropic_api_key="autre")

        def _poser(*reponses: httpx.Response | Exception, **corps: Any):
            routes_copilote.recentes.clear()
            faux = FauxGroq(*reponses)
            monkeypatch.setattr(routes_copilote, "FournisseurGroq", lambda c, m: vrai(c, m, transport=httpx.MockTransport(faux)))
            r = client.post("/copilote/chat", json={"question": "Bilan UK ?", **corps})
            assert r.status_code == 200 and CLE not in r.text and "message d'origine" not in r.text
            ev = [
                (b.split("\n")[0].removeprefix("event: "), json.loads(b.split("\n")[1].removeprefix("data: ")))
                for b in r.text.strip().split("\n\n")
            ]
            return ev, faux, attentes

        _poser.client = client
        yield _poser
    routes_copilote.recentes.clear()


def test_service_annonce(poser):
    s = poser.client.get("/copilote/suggestions").json()
    assert (s["mode"], s["modele"]) == ("groq", "openai/gpt-oss-120b")  # Groq passe avant l'autre clé
    sante = poser.client.get("/health")
    assert sante.json()["copilote"] == "groq" and CLE not in sante.text


def test_outil_puis_reponse(poser):
    annee = json.loads((app.state.parametres.donnees / "kpis_uk.json").read_text(encoding="utf-8"))["derniere_annee"]
    collisions = f"{annee['collisions']:,}".replace(",", "\u202f")
    texte = f"En {annee['annee']}, {collisions} collisions."
    ev, faux, _ = poser(
        flux(*appel("get_kpis", '{"ye', 'ar": null}'), fin="tool_calls"),
        flux({"content": texte[:8]}, {"content": texte[8:]}),
        historique=[{"question": "Bonjour", "reponse": "Bonjour !"}],
    )
    assert [t for t, _ in ev] == ["debut", "outil", "resultat", "texte", "texte", "fin"]
    assert ev[0][1]["mode"] == "groq" and ev[0][1]["modele"] == "openai/gpt-oss-120b"
    assert "".join(d["texte"] for t, d in ev if t == "texte") == texte
    assert faux.entetes[0]["authorization"] == f"Bearer {CLE}"
    premiere, seconde = faux.recus
    assert [m["role"] for m in premiere["messages"]] == ["system", "user", "assistant", "user"]
    assert premiere["tool_choice"] == "auto" and premiere["stream"] is True and premiere["include_reasoning"] is False
    assistant, outil = seconde["messages"][-2:]
    assert assistant["tool_calls"][0]["id"] == outil["tool_call_id"] == "call_1" and outil["role"] == "tool"
    assert json.loads(outil["content"])["mesures"]["collisions"] == annee["collisions"]


def test_chiffre_invente_remplace(poser):
    ev, _, _ = poser(flux(*appel("get_kpis", "{}"), fin="tool_calls"), flux({"content": "Il y a 42 collisions par jour."}))
    assert "remplacement" in [t for t, _ in ev]


def test_demandes_courtes():
    """L'offre gratuite accepte 8 000 jetons par minute : consignes et outils restent sous 2 500 (environ 3 caractères par jeton)."""
    outils = groq._outils(definitions())
    brut = json.dumps(outils)
    assert "$ref" not in brut and "$defs" not in brut
    variation = next(o for o in outils if o["function"]["name"] == "compare_scenarios")["function"]["parameters"]["properties"]["variations"]
    assert set(variation["items"]["properties"]) == {"nom", "inputs"}
    systeme = groq._messages(SYSTEME, [])[0]["content"]
    assert len(json.dumps(outils, ensure_ascii=False)) + len(systeme) < 7500


def test_fiche_allegee():
    fiche = {"type": "fiche", "entrees": [{"nom": "sexe", "valeurs": [{"valeur": "1", "libelle": "Homme"}, {"valeur": "2", "libelle": None}]}]}
    assert json.loads(groq._resultat(json.dumps(fiche)))["entrees"][0]["valeurs"] == "1=Homme; 2"
    assert groq._resultat("Budget atteint") == "Budget atteint"


def test_limite_courte_attendue(poser):
    ev, faux, attentes = poser(erreur(429, {"retry-after": "7"}), flux({"content": "Bonjour."}))
    assert ev[-1][0] == "fin" and attentes == [7.0] and len(faux.recus) == 2


def test_limite_longue_annoncee(poser):
    ev, faux, attentes = poser(erreur(429, {"retry-after": "600"}))
    assert ev[-1][0] == "erreur" and ev[-1][1]["code"] == "fournisseur_sature" and "10 min" in ev[-1][1]["message"]
    assert not attentes and len(faux.recus) == 1


def test_appel_illisible_relance(poser):
    ev, faux, _ = poser(erreur(400, code="tool_use_failed", failed_generation="{"), flux({"content": "Bonjour."}))
    assert ev[-1][0] == "fin" and len(faux.recus) == 2
    ev, _, _ = poser(*(erreur(400, code="tool_use_failed") for _ in range(3)))
    assert ev[-1][1]["code"] == "entree_illisible"


def test_budget_epuise_puis_appel_refuse(poser):
    """Au dernier tour les outils sont coupés ; si le modèle insiste, l'API rédige avec les résultats obtenus."""
    tours = [flux(*appel("get_kpis", "{}", ident=f"c{i}"), fin="tool_calls") for i in range(3)]
    ev, faux, _ = poser(*tours, erreur(400, code="tool_use_failed"))
    assert ev[-1][0] == "fin" and any(t == "texte" for t, _ in ev)
    assert [r["tool_choice"] for r in faux.recus] == ["auto", "auto", "auto", "none"]


@pytest.mark.parametrize(
    ("reponse", "code"),
    [
        (erreur(401), "cle_refusee"),
        (erreur(404), "modele_inconnu"),
        (erreur(413), "demande_trop_longue"),
        (erreur(400), "fournisseur_erreur"),
        (httpx.ConnectError("x"), "fournisseur_injoignable"),
        (httpx.ReadTimeout("x"), "fournisseur_lent"),
        (flux({"content": "Bon"}, fin=None), "reponse_tronquee"),
        (httpx.Response(200, text='data: {"error": {"message": "x", "status_code": 401}}\n\n'), "cle_refusee"),
    ],
)
def test_erreurs_lisibles(poser, reponse, code):
    ev, _, _ = poser(reponse)
    assert ev[-1][0] == "erreur" and ev[-1][1]["code"] == code
