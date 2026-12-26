"""Service de prédiction partagé par les routes HTTP et par les outils du copilote.

Contrat des modèles (docs/brief/05_CATALOGUE_MODELES.md) :
- catégories passées en TEXTE, nombres en flottants, colonnes dans l'ordre de `model_card.inputs` ;
- classification binaire : `predict_proba[:, 1] >= decision_threshold` ; multiclasse : argmax ;
- régression : `predict` ; intervalle indicatif = ± MAE du jeu de test.
"""

from __future__ import annotations

import math
import time
from typing import Any

import numpy as np
import pandas as pd
from pydantic import ValidationError

from .registry import ModeleCharge

METHODE_FACTEURS = (
    "Permutation locale : pour chaque variable, on recalcule la prédiction en lui donnant ses autres valeurs possibles "
    "(catégories pondérées par leur fréquence d'entraînement ; nombres sur une grille entre les percentiles 1 et 99), "
    "les autres variables restant fixées. Contribution = prédiction actuelle − moyenne de ces prédictions. "
    "C'est une sensibilité locale du modèle, pas un effet causal."
)
POINTS_GRILLE = 9


class EntreesInvalides(Exception):
    """Entrées refusées : `erreurs` = liste de {champ, message} en français."""

    def __init__(self, erreurs: list[dict[str, str]]) -> None:
        super().__init__("Entrées invalides")
        self.erreurs = erreurs


def _normaliser_categorie(v: Any) -> Any:
    """Les codes DfT arrivent parfois en nombres (9, 9.0) : le modèle les attend en texte ("9")."""
    if isinstance(v, bool):
        return str(int(v))
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    if isinstance(v, str):
        return v.strip()
    return v


def _message(err: dict[str, Any], m: ModeleCharge) -> str:
    type_err = err["type"]
    champ = str(err["loc"][0]) if err["loc"] else ""
    entree = next((e for e in m.entrees if e["name"] == champ), None)
    if type_err == "missing":
        return "champ obligatoire manquant"
    if type_err == "extra_forbidden":
        return "champ inconnu pour ce modèle"
    if type_err == "literal_error" and entree:
        valeurs = [str(v["value"]) for v in entree["values"]]
        apercu = ", ".join(valeurs[:12]) + (f", … ({len(valeurs)} valeurs)" if len(valeurs) > 12 else "")
        return f"valeur « {err.get('input')} » non reconnue ; valeurs possibles : {apercu}"
    if type_err in ("greater_than_equal", "less_than_equal") and entree:
        return f"valeur {err.get('input')} hors limites ; attendu entre {entree.get('abs_min')} et {entree.get('abs_max')}"
    if type_err in ("float_parsing", "float_type"):
        return f"« {err.get('input')} » n'est pas un nombre"
    return str(err.get("msg", "valeur invalide"))


def valider(m: ModeleCharge, entrees: dict[str, Any], *, completer_defauts: bool = False) -> tuple[dict[str, Any], list[str]]:
    """Valide les entrées avec le schéma Pydantic du modèle. Renvoie (entrées propres, défauts utilisés)."""
    if not isinstance(entrees, dict):
        raise EntreesInvalides([{"champ": "inputs", "message": "un objet {variable: valeur} est attendu"}])
    categories = {e["name"] for e in m.entrees if e["type"] == "category"}
    propres: dict[str, Any] = {k: (_normaliser_categorie(v) if k in categories else v) for k, v in entrees.items()}
    defauts_utilises: list[str] = []
    if completer_defauts:
        for nom, defaut in m.defauts.items():
            if nom not in propres or propres[nom] == "" or (propres[nom] is None and nom in categories):
                propres[nom] = defaut
                defauts_utilises.append(nom)
    try:
        valide = m.schema_entrees.model_validate(propres)
    except ValidationError as e:
        erreurs = [{"champ": ".".join(str(x) for x in err["loc"]) or "inputs", "message": _message(err, m)} for err in e.errors()]
        raise EntreesInvalides(erreurs) from e
    donnees = valide.model_dump()
    for nom, v in donnees.items():
        if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
            raise EntreesInvalides([{"champ": nom, "message": "valeur numérique non finie"}])
    return {e["name"]: donnees[e["name"]] for e in m.entrees}, defauts_utilises


def construire_tableau(m: ModeleCharge, lignes: list[dict[str, Any]]) -> pd.DataFrame:
    """DataFrame au format du contrat : colonnes de `inputs` dans l'ordre, catégories en texte, nombres en float."""
    df = pd.DataFrame(lignes, columns=[e["name"] for e in m.entrees])
    for e in m.entrees:
        if e["type"] == "category":
            df[e["name"]] = df[e["name"]].astype(str)
        else:
            df[e["name"]] = df[e["name"]].astype(float)
    return df


def _features(m: ModeleCharge, df: pd.DataFrame) -> pd.DataFrame:
    return m.adaptateur(df) if m.adaptateur is not None else df


def scores_bruts(m: ModeleCharge, df: pd.DataFrame) -> np.ndarray:
    """Sortie brute du modèle : matrice de probabilités (classification) ou vecteur de valeurs (régression)."""
    x = _features(m, df)
    if m.tache == "classification":
        p = np.asarray(m.estimateur.predict_proba(x), dtype=float)
        return p / p.sum(axis=1, keepdims=True)  # XGBoost calcule en float32 : la somme s'écarte de 1 vers 1e-8
    return np.asarray(m.estimateur.predict(x), dtype=float)


def _libelle_classe(m: ModeleCharge, classe: Any) -> str:
    classes = (m.carte.get("target") or {}).get("classes") or {}
    return str(classes.get(str(classe), classe))


def _decision(m: ModeleCharge, probas: np.ndarray) -> tuple[Any, float | None]:
    """(classe prédite, seuil) pour une ligne de probabilités."""
    classes = m.classes
    seuil = m.carte.get("decision_threshold")
    if len(classes) == 2 and seuil is not None:
        return (classes[1] if probas[1] >= float(seuil) else classes[0]), float(seuil)
    return classes[int(np.argmax(probas))], None


def _natif(v: Any) -> Any:
    if isinstance(v, np.generic):
        return v.item()
    return v


def facteurs_locaux(m: ModeleCharge, entrees: dict[str, Any], indice_score: int | None, score_actuel: float, limite: int = 8) -> dict[str, Any]:
    """Contribution locale de chaque variable par permutation locale (voir METHODE_FACTEURS)."""
    variantes: list[dict[str, Any]] = []
    plan: list[tuple[str, int, int, np.ndarray]] = []  # (variable, début, fin, poids)
    for e in m.entrees:
        nom = e["name"]
        if e["type"] == "category":
            valeurs = [str(v["value"]) for v in e["values"]]
            poids = np.array([float(v.get("freq") or v.get("count") or 0.0) for v in e["values"]], dtype=float)
            if poids.sum() <= 0:
                poids = np.ones(len(valeurs))
        else:
            bas, haut = float(e["min"]), float(e["max"])
            if haut <= bas:
                continue
            grille = np.linspace(bas, haut, POINTS_GRILLE)
            if e.get("integer"):
                grille = np.unique(np.round(grille))
            valeurs = [float(g) for g in grille]
            poids = np.ones(len(valeurs))
        if len(valeurs) < 2:
            continue
        debut = len(variantes)
        variantes.extend({**entrees, nom: v} for v in valeurs)
        plan.append((nom, debut, len(variantes), poids / poids.sum()))
    if not variantes:
        return {"methode": METHODE_FACTEURS, "facteurs": []}
    sorties = scores_bruts(m, construire_tableau(m, variantes))
    scores = sorties[:, indice_score] if indice_score is not None else sorties
    facteurs = []
    for nom, debut, fin, poids in plan:
        bloc = scores[debut:fin]
        moyenne = float(np.dot(bloc, poids))
        contribution = score_actuel - moyenne
        facteurs.append(
            {
                "name": nom,
                "valeur": _natif(entrees[nom]),
                "contribution": contribution,
                "sens": "hausse" if contribution > 0 else ("baisse" if contribution < 0 else "neutre"),
                "score_min": float(bloc.min()),
                "score_max": float(bloc.max()),
            }
        )
    facteurs.sort(key=lambda f: abs(f["contribution"]), reverse=True)
    return {"methode": METHODE_FACTEURS, "facteurs": facteurs[:limite], "n_variables": len(plan)}


def predire(
    m: ModeleCharge,
    entrees: dict[str, Any],
    *,
    completer_defauts: bool = False,
    avec_facteurs: bool = True,
) -> dict[str, Any]:
    """Prédiction complète pour une observation."""
    debut = time.perf_counter()
    propres, defauts_utilises = valider(m, entrees, completer_defauts=completer_defauts)
    sortie = scores_bruts(m, construire_tableau(m, [propres]))[0]
    resultat: dict[str, Any] = {
        "model_id": m.id,
        "task": m.tache,
        "inputs": propres,
        "defauts_utilises": defauts_utilises,
    }
    if m.tache == "classification":
        classe, seuil = _decision(m, sortie)
        classes = m.classes
        binaire = len(classes) == 2
        indice = 1 if binaire else int(np.argmax(sortie))
        score = float(sortie[indice])
        resultat.update(
            prediction=_natif(classe),
            label=_libelle_classe(m, classe),
            probabilities={str(_natif(c)): float(p) for c, p in zip(classes, sortie, strict=True)},
            class_labels={str(_natif(c)): _libelle_classe(m, c) for c in classes},
            threshold=seuil,
            interval=None,
            score={"valeur": score, "nature": f"probabilité de la classe « {_libelle_classe(m, classes[indice])} »"},
        )
    else:
        valeur = float(sortie)
        mae = (m.carte.get("metrics_test") or {}).get("MAE")
        indice = None
        score = valeur
        intervalle = None
        if mae is not None:
            intervalle = {
                "bas": max(0.0, valeur - float(mae)),
                "haut": valeur + float(mae),
                "demi_largeur": float(mae),
                "methode": "± MAE du jeu de test (indicatif, borné à 0) ; ce n'est pas un intervalle de confiance",
            }
        resultat.update(
            prediction=valeur,
            label=None,
            probabilities=None,
            class_labels=None,
            threshold=None,
            interval=intervalle,
            score={"valeur": valeur, "nature": f"valeur prédite de « {(m.carte.get('target') or {}).get('name')} »"},
        )
    resultat["unit"] = (m.carte.get("target") or {}).get("unit")
    resultat["top_factors"] = facteurs_locaux(m, propres, indice, score) if avec_facteurs else None
    resultat["duree_ms"] = round((time.perf_counter() - debut) * 1000, 1)
    return resultat


def predire_lot(m: ModeleCharge, df_brut: pd.DataFrame) -> pd.DataFrame:
    """Prédictions pour un tableau (CSV). Chaque ligne est validée ; la première erreur arrête le lot."""
    attendues = [e["name"] for e in m.entrees]
    manquantes = [c for c in attendues if c not in df_brut.columns]
    if manquantes:
        raise EntreesInvalides([{"champ": c, "message": "colonne manquante dans le fichier CSV"} for c in manquantes])
    lignes: list[dict[str, Any]] = []
    for i, ligne in enumerate(df_brut[attendues].to_dict(orient="records")):
        ligne = {k: (None if isinstance(v, float) and math.isnan(v) else v) for k, v in ligne.items()}
        try:
            propres, _ = valider(m, ligne)
        except EntreesInvalides as e:
            raise EntreesInvalides([{"champ": f"ligne {i + 2}, {x['champ']}", "message": x["message"]} for x in e.erreurs[:5]]) from e
        lignes.append(propres)
    sorties = scores_bruts(m, construire_tableau(m, lignes))
    resultat = df_brut.copy()
    if m.tache == "classification":
        classes = m.classes
        decisions = [_decision(m, p)[0] for p in sorties]
        resultat["prediction"] = [_natif(d) for d in decisions]
        resultat["libelle"] = [_libelle_classe(m, d) for d in decisions]
        for j, c in enumerate(classes):
            resultat[f"proba_{_natif(c)}"] = sorties[:, j]
        seuil = m.carte.get("decision_threshold")
        if len(classes) == 2 and seuil is not None:
            resultat["seuil"] = float(seuil)
    else:
        mae = (m.carte.get("metrics_test") or {}).get("MAE")
        resultat["prediction"] = sorties
        if mae is not None:
            resultat["intervalle_bas"] = np.maximum(0.0, sorties - float(mae))
            resultat["intervalle_haut"] = sorties + float(mae)
    return resultat


def comparer_scenarios(m: ModeleCharge, base: dict[str, Any], variations: list[dict[str, Any]]) -> dict[str, Any]:
    """Prédiction de référence + une prédiction par variation (chaque variation = sous-ensemble de variables modifiées)."""
    reference = predire(m, base, completer_defauts=True, avec_facteurs=False)
    scenarios = []
    for v in variations:
        nom = str(v.get("nom") or v.get("name") or ", ".join(f"{k}={val}" for k, val in (v.get("inputs") or v).items()))
        modifs = v.get("inputs") if isinstance(v.get("inputs"), dict) else {k: val for k, val in v.items() if k not in ("nom", "name")}
        r = predire(m, {**reference["inputs"], **modifs}, completer_defauts=True, avec_facteurs=False)
        scenarios.append(
            {
                "nom": nom,
                "modifications": modifs,
                "prediction": r["prediction"],
                "label": r["label"],
                "score": r["score"]["valeur"],
                "ecart_vs_reference": r["score"]["valeur"] - reference["score"]["valeur"],
                "probabilities": r["probabilities"],
                "interval": r["interval"],
            }
        )
    return {"model_id": m.id, "reference": reference, "scenarios": scenarios, "nature_score": reference["score"]["nature"]}
