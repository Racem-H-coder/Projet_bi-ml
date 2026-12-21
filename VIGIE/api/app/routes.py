"""Routes HTTP : santé, modèles, prédiction, données générées par les pipelines."""

from __future__ import annotations

import io
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import pandas as pd
import sklearn
from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from . import service
from .registry import ModeleCharge, registre, resume_modele

routeur = APIRouter()

DATASETS = ("collision", "casualty", "driver", "vehicle", "chicago", "metro")


class CorpsPrediction(BaseModel):
    inputs: dict[str, Any] = Field(description="Variables du modèle : {nom: valeur}. Catégories en texte (code DfT), nombres en numérique.")
    completer_defauts: bool = Field(default=False, description="Si vrai, les variables absentes prennent la valeur par défaut de la fiche.")
    avec_facteurs: bool = Field(default=True, description="Calculer les facteurs les plus influents de cette prédiction.")


class Variation(BaseModel):
    nom: str = Field(description="Nom lisible du scénario.")
    inputs: dict[str, Any] = Field(description="Variables modifiées par rapport au scénario de base.")


class CorpsComparaison(BaseModel):
    base_inputs: dict[str, Any] = Field(default_factory=dict, description="Scénario de base (complété par les valeurs par défaut).")
    variations: list[Variation] = Field(min_length=1, max_length=12)


def _modele(modele_id: str) -> ModeleCharge:
    m = registre.obtenir(modele_id)
    if m is None:
        raise HTTPException(status_code=404, detail=f"Modèle « {modele_id} » inconnu. Modèles disponibles : {', '.join(registre.modeles)}")
    return m


@lru_cache(maxsize=32)
def _lire_json(chemin: str, _mtime: float) -> Any:
    with open(chemin, encoding="utf-8") as f:
        return json.load(f)


def lire_donnee(racine: Path, relatif: str) -> Any:
    chemin = racine / relatif
    if not chemin.is_file():
        raise HTTPException(status_code=404, detail=f"Fichier de données « {relatif} » absent : lancer les pipelines (python -m pipelines.build_all).")
    return _lire_json(str(chemin), chemin.stat().st_mtime)


@routeur.get("/health", tags=["Santé"], summary="État du service")
def sante(request: Request) -> dict[str, Any]:
    p = request.app.state.parametres
    return {
        "statut": "ok",
        "modeles_charges": len(registre.modeles),
        "scikit_learn": sklearn.__version__,
        "copilote": "claude" if p.anthropic_api_key else "demo",
        "modele_copilote": p.anthropic_model if p.anthropic_api_key else None,
    }


@routeur.get("/models", tags=["Modèles"], summary="Liste des 12 modèles")
def lister_modeles() -> dict[str, Any]:
    return {"modeles": registre.resume()}


@routeur.get("/models/{modele_id}", tags=["Modèles"], summary="Fiche complète d'un modèle")
def fiche_modele(modele_id: str) -> dict[str, Any]:
    m = _modele(modele_id)
    fichiers = m.carte.get("files") or {}
    return {
        **resume_modele(m),
        "card": m.carte,
        "comparaison_modeles": m.lire_csv(fichiers.get("metrics") or "metrics.csv"),
        "importance_globale": m.lire_csv(fichiers.get("importance")),
        "figures": [f"/figures/modeles/{m.id}/{f}" for f in fichiers.get("figures") or []],
    }


@routeur.post("/predict/{modele_id}", tags=["Prédiction"], summary="Prédiction pour une observation")
def predire(modele_id: str, corps: CorpsPrediction) -> dict[str, Any]:
    m = _modele(modele_id)
    return service.predire(m, corps.inputs, completer_defauts=corps.completer_defauts, avec_facteurs=corps.avec_facteurs)


@routeur.post("/predict/{modele_id}/compare", tags=["Prédiction"], summary="Comparer des scénarios (« Et si ? »)")
def comparer(modele_id: str, corps: CorpsComparaison) -> dict[str, Any]:
    m = _modele(modele_id)
    return service.comparer_scenarios(m, corps.base_inputs, [v.model_dump() for v in corps.variations])


@routeur.get("/predict/{modele_id}/batch/modele.csv", tags=["Prédiction"], summary="Modèle de fichier CSV pour le lot")
def modele_csv(modele_id: str) -> Response:
    m = _modele(modele_id)
    df = service.construire_tableau(m, [m.defauts])
    return Response(
        content=df.to_csv(index=False),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="modele_{m.id}.csv"'},
    )


@routeur.post("/predict/{modele_id}/batch", tags=["Prédiction"], summary="Prédictions par lot (CSV → CSV)")
async def predire_lot(
    modele_id: str,
    request: Request,
    fichier: UploadFile = File(description="CSV avec les colonnes de la fiche du modèle (séparateur , ou ;)."),
) -> Response:
    m = _modele(modele_id)
    limite = request.app.state.parametres.lot_max_lignes
    brut = await fichier.read()
    if len(brut) > 5_000_000:
        raise HTTPException(status_code=413, detail="Fichier trop volumineux (5 Mo maximum).")
    try:
        texte = brut.decode("utf-8-sig")
        separateur = ";" if texte.split("\n", 1)[0].count(";") > texte.split("\n", 1)[0].count(",") else ","
        df = pd.read_csv(io.StringIO(texte), sep=separateur, dtype=str, keep_default_na=False)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=422, detail=f"CSV illisible : {e}") from e
    if df.empty:
        raise HTTPException(status_code=422, detail="Le fichier CSV ne contient aucune ligne.")
    if len(df) > limite:
        raise HTTPException(status_code=413, detail=f"Trop de lignes ({len(df)}) : {limite} maximum par lot.")
    nombres = [e["name"] for e in m.entrees if e["type"] == "number" and e["name"] in df.columns]
    for c in nombres:
        texte_colonne = df[c].str.strip()
        df[c] = pd.to_numeric(texte_colonne.str.replace(",", ".", regex=False), errors="coerce")
        illisibles = df[c].isna() & (texte_colonne != "")  # cellule vide = valeur inconnue (acceptée)
        if illisibles.any():
            ligne = int(illisibles.idxmax()) + 2
            raise service.EntreesInvalides([{"champ": f"ligne {ligne}, {c}", "message": "valeur non numérique"}])
    resultat = service.predire_lot(m, df)
    return Response(
        content=resultat.to_csv(index=False),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="predictions_{m.id}.csv"'},
    )


@routeur.get("/clusters", tags=["Données"], summary="Vue d'ensemble du clustering des 6 jeux de données")
def index_clusters(request: Request) -> Any:
    return lire_donnee(request.app.state.parametres.donnees, "clusters/index.json")


@routeur.get("/clusters/{dataset}", tags=["Données"], summary="Clustering d'un jeu de données")
def clusters(dataset: str, request: Request, points: bool = Query(default=False, description="Inclure le nuage de points PCA (volumineux).")) -> Any:
    if dataset not in DATASETS:
        raise HTTPException(status_code=404, detail=f"Jeu de données « {dataset} » inconnu. Valeurs : {', '.join(DATASETS)}")
    donnees = lire_donnee(request.app.state.parametres.donnees, f"clusters/{dataset}.json")
    if points:
        return donnees
    allege = {**donnees, "algorithmes": {a: {k: v for k, v in d.items() if k != "points"} for a, d in donnees.get("algorithmes", {}).items()}}
    return allege


@routeur.get("/kpis", tags=["Données"], summary="Indicateurs UK (définitions du rapport Power BI)")
def kpis(request: Request, annee: int | None = Query(default=None, description="Filtrer sur une année.")) -> Any:
    donnees = lire_donnee(request.app.state.parametres.donnees, "kpis_uk.json")
    if annee is None:
        return donnees
    ligne = next((a for a in donnees.get("annees", []) if a.get("annee") == annee), None)
    if ligne is None:
        disponibles = [a.get("annee") for a in donnees.get("annees", [])]
        raise HTTPException(status_code=404, detail=f"Année {annee} absente. Années disponibles : {disponibles}")
    return {"meta": donnees.get("meta"), "annee": ligne}
