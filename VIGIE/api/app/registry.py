"""Registre des 12 modèles : chargement unique au démarrage, tels quels (`joblib.load`).

Aucun réentraînement ni réajustement : l'API ne fait qu'appeler `predict` / `predict_proba`.
"""

from __future__ import annotations

import csv
import json
import logging
import math
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

import joblib
import yaml
from pydantic import BaseModel, ConfigDict, Field, create_model

from .config import Parametres

journal = logging.getLogger("vigie.registre")


@dataclass
class ModeleCharge:
    id: str
    dataset: str
    tache: str  # "classification" | "regression"
    origine: str
    carte: dict[str, Any]
    estimateur: Any
    adaptateur: Any | None
    dossier: Path
    schema_entrees: type[BaseModel] = field(repr=False, default=BaseModel)

    @property
    def entrees(self) -> list[dict[str, Any]]:
        return self.carte["inputs"]

    @property
    def classes(self) -> list[Any]:
        return list(getattr(self.estimateur, "classes_", []))

    @property
    def defauts(self) -> dict[str, Any]:
        return {e["name"]: (str(e["default"]) if e["type"] == "category" else float(e["default"])) for e in self.entrees}

    def lire_csv(self, nom: str | None) -> list[dict[str, str]]:
        if not nom:
            return []
        chemin = self.dossier / nom
        if not chemin.is_file():
            return []
        with chemin.open(encoding="utf-8-sig", newline="") as f:
            return list(csv.DictReader(f))


def _json_strict(o: Any) -> Any:
    """Certaines fiches contiennent un NaN nu (libellé manquant) : remplacé par null pour rester en JSON strict."""
    if isinstance(o, dict):
        return {k: _json_strict(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_json_strict(v) for v in o]
    if isinstance(o, float) and (math.isnan(o) or math.isinf(o)):
        return None
    return o


def construire_schema(carte: dict[str, Any]) -> type[BaseModel]:
    """Modèle Pydantic généré à partir de `model_card.inputs` (catégories = littéraux texte, nombres bornés)."""
    champs: dict[str, Any] = {}
    for e in carte["inputs"]:
        if e["type"] == "category":
            valeurs = tuple(str(v["value"]) for v in e["values"])
            champs[e["name"]] = (Literal[valeurs], Field(description=f"Catégorie (texte). Défaut : {e.get('default')}"))  # type: ignore[valid-type]
        else:
            bornes: dict[str, Any] = {}
            if e.get("abs_min") is not None:
                bornes["ge"] = float(e["abs_min"])
            if e.get("abs_max") is not None:
                bornes["le"] = float(e["abs_max"])
            # `null` = valeur inconnue : les modèles ont été entraînés et testés avec des valeurs manquantes (NaN).
            champs[e["name"]] = (float | None, Field(description=f"Nombre, ou null si inconnu. Défaut : {e.get('default')}", **bornes))
    return create_model(f"Entrees_{carte['id']}", __config__=ConfigDict(extra="forbid"), **champs)


class Registre:
    def __init__(self) -> None:
        self.modeles: dict[str, ModeleCharge] = {}
        self.codebook: dict[str, Any] = {}

    def charger(self, p: Parametres) -> None:
        from .adapters import ADAPTERS

        debut = time.perf_counter()
        with p.registre.open(encoding="utf-8") as f:
            declaration = yaml.safe_load(f)
        for m in declaration["models"]:
            dossier = p.artefacts / m["artifacts"]
            with (dossier / "model_card.json").open(encoding="utf-8") as f:
                carte = _json_strict(json.load(f))
            nom_adaptateur = m.get("adapter")
            self.modeles[m["id"]] = ModeleCharge(
                id=m["id"],
                dataset=m["dataset"],
                tache=m["task"],
                origine=m.get("origin", "nouvelle_generation"),
                carte=carte,
                estimateur=joblib.load(dossier / "model.joblib"),
                adaptateur=ADAPTERS[nom_adaptateur] if nom_adaptateur else None,
                dossier=dossier,
                schema_entrees=construire_schema(carte),
            )
        if p.codebook.is_file():
            with p.codebook.open(encoding="utf-8") as f:
                self.codebook = json.load(f)
        journal.info("%d modèles chargés en %.1f s", len(self.modeles), time.perf_counter() - debut)

    def obtenir(self, modele_id: str) -> ModeleCharge | None:
        return self.modeles.get(modele_id)

    def resume(self) -> list[dict[str, Any]]:
        return [resume_modele(m) for m in self.modeles.values()]


def metrique_principale(carte: dict[str, Any]) -> dict[str, Any]:
    """Métrique affichée en premier : PR-AUC (binaire), Macro-F1 (multiclasse), MAE (régression)."""
    test = carte.get("metrics_test") or {}
    base = carte.get("baseline_test") or {}
    if carte["task"] == "regression":
        nom = "MAE"
    elif "PR-AUC" in test:
        nom = "PR-AUC"
    else:
        nom = "Macro-F1"
    return {"nom": nom, "valeur": test.get(nom), "baseline": base.get(nom), "sens": "bas" if nom == "MAE" else "haut"}


def resume_modele(m: ModeleCharge) -> dict[str, Any]:
    c = m.carte
    return {
        "id": m.id,
        "dataset": m.dataset,
        "task": m.tache,
        "title": c.get("title"),
        "champion": c.get("champion"),
        "target": c.get("target"),
        "selection_metric": c.get("selection_metric"),
        "metrique_principale": metrique_principale(c),
        "decision_threshold": c.get("decision_threshold"),
        "n_inputs": len(c.get("inputs", [])),
        "origin": m.origine,
    }


registre = Registre()
