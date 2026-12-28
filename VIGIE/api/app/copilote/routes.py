"""Routes du copilote : suggestions et conversation en flux SSE (text/event-stream).

Garde-fous : limite de débit par adresse IP et globale, longueur de la question et de l'historique,
budget d'appels d'outils, nombre de tours et délai (voir `agent.Limites`), journalisation sans contenu.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from collections import deque
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from ..config import Parametres
from .agent import DelaiDepasse, Evenement, Limites, converser, demo
from .demo import GUIDES, guide_pour
from .fournisseur import ErreurFournisseur, Fournisseur, FournisseurClaude
from .groq import FournisseurGroq
from .outils import executer

routeur = APIRouter(prefix="/copilote", tags=["Copilote"])
journal = logging.getLogger("vigie.copilote")

LIMITES = Limites()
FENETRE_S = 60
MAX_PAR_IP = 12  # questions par minute et par adresse
MAX_GLOBAL = 120  # questions par minute, toutes adresses
recentes: deque[tuple[float, str]] = deque()

# Point d'injection pour les tests : fabrique de fournisseur (sinon Groq ou Claude selon la clé configurée).
fabrique_fournisseur: Any = None


class Echange(BaseModel):
    question: str = Field(max_length=800)
    reponse: str = Field(max_length=4000)


class Question(BaseModel):
    question: str = Field(default="", max_length=800)
    guide: str | None = Field(default=None, max_length=40)
    historique: list[Echange] = Field(default_factory=list, max_length=6)


def _mode(request: Request) -> str:
    return "claude" if fabrique_fournisseur else request.app.state.parametres.copilote


def _fournisseur(p: Parametres) -> Fournisseur:
    if fabrique_fournisseur:
        return fabrique_fournisseur()
    if p.copilote == "groq":
        return FournisseurGroq(p.groq_api_key, p.groq_model)
    return FournisseurClaude(p.anthropic_api_key, p.anthropic_model, delai_s=30)


@routeur.get("/suggestions", summary="Mode du copilote et questions guidées")
def suggestions(request: Request) -> dict[str, Any]:
    p = request.app.state.parametres
    return {
        "mode": _mode(request),
        "modele": p.modele_copilote,
        "questions": [{"id": g.id, "texte": g.question} for g in GUIDES.values()],
        "limites": {"appels_par_question": LIMITES.max_appels, "delai_s": LIMITES.delai_s, "questions_par_minute": MAX_PAR_IP},
    }


def sse(type_evenement: str, donnees: dict[str, Any]) -> str:
    return f"event: {type_evenement}\ndata: {json.dumps(donnees, ensure_ascii=False, allow_nan=False, default=str)}\n\n"


def _limiter(request: Request) -> None:
    maintenant = time.monotonic()
    while recentes and recentes[0][0] < maintenant - FENETRE_S:
        recentes.popleft()
    adresse = request.client.host if request.client else "inconnue"
    if len(recentes) >= MAX_GLOBAL or sum(ip == adresse for _, ip in recentes) >= MAX_PAR_IP:
        attente = max(1, round(FENETRE_S - (maintenant - recentes[0][0]))) if recentes else FENETRE_S
        raise HTTPException(429, "Trop de questions en une minute. Réessayez dans un instant.", headers={"Retry-After": str(attente)})
    recentes.append((maintenant, adresse))


@routeur.post("/chat", summary="Conversation (flux SSE)")
async def chat(corps: Question, request: Request) -> StreamingResponse:
    mode = _mode(request)
    guide = GUIDES.get(corps.guide) if corps.guide else None
    if corps.guide and guide is None:
        raise HTTPException(422, "Question guidée inconnue.")
    if guide is None and mode == "demo":
        guide = guide_pour(corps.question)
        if guide is None:
            raise HTTPException(422, "Mode démo : sans clé d'API, seules les questions guidées sont disponibles.")
    question = guide.question if guide else corps.question.strip()
    if not question:
        raise HTTPException(422, "La question est vide.")
    _limiter(request)
    req = uuid.uuid4().hex[:8]
    journal.info(
        "copilote req=%s mode=%s guide=%s longueur=%d historique=%d",
        req,
        mode,
        guide.id if guide else "-",
        len(question),
        len(corps.historique),
    )

    async def executeur(nom: str, arguments: Any) -> dict[str, Any]:
        return await asyncio.to_thread(executer, nom, arguments, request)

    async def deconnecte() -> bool:
        return await request.is_disconnected()

    async def flux() -> AsyncIterator[str]:
        debut = time.monotonic()
        fournisseur: Fournisseur | None = None
        statut = "ok"
        try:
            evenements: AsyncIterator[Evenement]
            if mode == "demo" and guide is not None:
                evenements = demo(guide, executeur, LIMITES, req, deconnecte)
            else:
                p = request.app.state.parametres
                fournisseur = _fournisseur(p)
                historique = [(e.question, e.reponse) for e in corps.historique]
                evenements = converser(fournisseur, question, historique, executeur, LIMITES, req, deconnecte, p.modele_copilote, mode)
            async for type_evenement, donnees in evenements:
                yield sse(type_evenement, donnees)
        except DelaiDepasse:
            statut = "delai"
            yield sse(
                "erreur", {"code": "delai", "message": f"Le délai de {LIMITES.delai_s:.0f} s est dépassé. Posez une question plus précise."}
            )
        except ErreurFournisseur as e:
            statut = e.code
            yield sse("erreur", {"code": e.code, "message": e.message})
        except Exception as exc:  # noqa: BLE001 — ne jamais exposer une trace, des arguments ou une clé au client.
            statut = "exception"
            journal.warning("copilote req=%s exception=%s", req, type(exc).__name__)
            yield sse("erreur", {"code": "interne", "message": "La consultation a échoué. Réessayez."})
        finally:
            if fournisseur is not None:
                await fournisseur.fermer()
            journal.info("copilote req=%s fin statut=%s duree_ms=%d", req, statut, round(1000 * (time.monotonic() - debut)))

    return StreamingResponse(flux(), media_type="text/event-stream", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
