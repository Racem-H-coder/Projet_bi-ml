"""API VIGIE — FastAPI. Lancement : `uvicorn app.main:app --app-dir api --port 8000`."""

from __future__ import annotations

import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import parametres
from .registry import registre
from .routes import routeur
from .service import EntreesInvalides

logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(levelname)-7s %(name)s — %(message)s", datefmt="%H:%M:%S")
journal = logging.getLogger("vigie.api")

DESCRIPTION = """
API de la plateforme **VIGIE · Intelligence routière** (projet ESPRIT « Road Safety — Data Warehouse + Machine Learning »).

- **Modèles** : 12 modèles supervisés (6 jeux de données × classification / régression), chargés tels quels depuis les notebooks de l'équipe.
- **Prédiction** : une observation (`/predict/{id}`) ou un fichier CSV (`/predict/{id}/batch`).
- **Données** : profils de clustering et indicateurs UK générés par `pipelines/`.
- **Copilote** : agent conversationnel en flux SSE, qui n'utilise que ces outils.

Outil pédagogique : les modèles sont entraînés sur des accidents déclarés et ne constituent pas un outil opérationnel.
"""


@asynccontextmanager
async def cycle_de_vie(app: FastAPI) -> AsyncIterator[None]:
    p = parametres()
    if not registre.modeles:
        registre.charger(p)
    app.state.parametres = p
    journal.info("Copilote : %s", f"modèle {p.anthropic_model}" if p.anthropic_api_key else "mode démo (aucune clé ANTHROPIC_API_KEY)")
    yield


app = FastAPI(
    title="VIGIE — API",
    description=DESCRIPTION,
    version="1.0.0",
    lifespan=cycle_de_vie,
    openapi_tags=[
        {"name": "Santé", "description": "État du service."},
        {"name": "Modèles", "description": "Catalogue et fiches des 12 modèles."},
        {"name": "Prédiction", "description": "Prédiction unitaire, par lot et comparaison de scénarios."},
        {"name": "Données", "description": "Clusters et indicateurs générés par les pipelines."},
        {"name": "Copilote", "description": "Agent conversationnel (SSE)."},
    ],
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=parametres().cors,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.middleware("http")
async def journaliser(request: Request, call_next):  # type: ignore[no-untyped-def]
    debut = time.perf_counter()
    reponse = await call_next(request)
    if request.url.path not in ("/health",):
        journal.info("%s %s → %d (%.0f ms)", request.method, request.url.path, reponse.status_code, (time.perf_counter() - debut) * 1000)
    return reponse


@app.exception_handler(EntreesInvalides)
async def entrees_invalides(_: Request, exc: EntreesInvalides) -> JSONResponse:
    resume = " ; ".join(f"{e['champ']} : {e['message']}" for e in exc.erreurs[:6])
    return JSONResponse(status_code=422, content={"detail": f"Entrées invalides — {resume}", "erreurs": exc.erreurs})


@app.exception_handler(RequestValidationError)
async def requete_invalide(_: Request, exc: RequestValidationError) -> JSONResponse:
    erreurs = [{"champ": ".".join(str(x) for x in e["loc"][1:]) or "corps", "message": e["msg"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": "Requête invalide : le corps attendu est {\"inputs\": {…}}", "erreurs": erreurs})


app.include_router(routeur)

try:  # Le copilote est ajouté en P08 ; l'API reste utilisable sans lui.
    from .copilote.routes import routeur as routeur_copilote

    app.include_router(routeur_copilote)
except ImportError:  # pragma: no cover
    journal.warning("Module copilote absent : route /copilote/chat non montée")
