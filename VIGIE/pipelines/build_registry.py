"""Registre des 12 modèles supervisés : copie des artefacts, fiches, échantillons de test, index.

Sorties (toutes dans le projet ; les sources `ML_NEW` ne sont jamais ouvertes en écriture) :
- `api/artifacts/<id>/` : `model.joblib`, `model_card.json`, `metrics.csv`, `feature_importance.csv`
  (s'il existe), `echantillon_test.json` ;
- `web/public/figures/modeles/<id>/*.png` ;
- `api/registry/models.yaml`, `web/public/data/modeles/index.json`, `pipelines/PROVENANCE_MODELES.md`.

Dix modèles « nouvelle génération » sont copiés tels quels (fiche réécrite en JSON strict). Les deux
modèles d'origine de l'équipe (`chicago_classification`, `metro_regression`) reçoivent une fiche au même
format, calculée à partir des fichiers de l'équipe, et un adaptateur (`api/app/adapters.py`).

Chaque modèle est vérifié deux fois : sur tout son fichier de prédictions de test, puis sur les 20 lignes
de `echantillon_test.json` relues depuis le disque. Aucun modèle n'est réentraîné.

Usage (depuis la racine) : `python -m pipelines.build_registry`
"""

from __future__ import annotations

import importlib.util
import json
import shutil
import sys
from datetime import UTC, datetime
from pathlib import Path
from types import ModuleType
from typing import Any

import joblib
import numpy as np
import pandas as pd
import yaml
from sklearn import metrics as skm
from sklearn.model_selection import train_test_split

from pipelines.common import RACINE, ecrire_json, sortie, source

SCRIPT = "pipelines/build_registry.py"
GRAINE = 42
N_LIGNES = 20
TOLERANCE = 1e-6
SEUIL_GROS_FICHIER_MO = 50

DATASETS = ("collision", "casualty", "driver", "vehicle", "chicago", "metro")
TACHES = ("classification", "regression")
MODELES_EQUIPE = ("chicago_classification", "metro_regression")
JOURS_EN = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


# ------------------------------------------------------------------------------------------------------
# Outils
# ------------------------------------------------------------------------------------------------------


def charger_adaptateurs() -> ModuleType:
    """Charge `api/app/adapters.py` par son chemin (indépendant de la façon dont l'API est empaquetée)."""
    chemin = RACINE / "api" / "app" / "adapters.py"
    spec = importlib.util.spec_from_file_location("vigie_adapters", chemin)
    if spec is None or spec.loader is None:
        raise ImportError(f"Impossible de charger {chemin}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _maintenant() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _date_fichier(chemin: Path) -> str:
    return datetime.fromtimestamp(chemin.stat().st_mtime, UTC).isoformat(timespec="seconds")


def _relatif(chemin: Path, base: Path) -> str:
    return chemin.relative_to(base).as_posix()


def _copier(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)


def _copier_figures(dossier: Path, identifiant: str) -> list[str]:
    cible = sortie("web_figures") / "modeles" / identifiant
    noms = []
    for png in sorted(dossier.glob("*.png")):
        _copier(png, cible / png.name)
        noms.append(png.name)
    return noms


def _valeur_json(valeur: Any, *, entier: bool = False) -> Any:
    """Nombre pandas/numpy → nombre JSON ; NaN → null ; entier si la fiche le dit et que la valeur est ronde."""
    if valeur is None or (isinstance(valeur, float) and np.isnan(valeur)) or valeur is pd.NA:
        return None
    if isinstance(valeur, (np.floating, float)):
        v = float(valeur)
        return int(v) if entier and v.is_integer() else v
    if isinstance(valeur, (np.integer, int)):
        return int(valeur)
    return valeur


def _entree_nombre(nom: str, serie: pd.Series, **extra: Any) -> dict[str, Any]:
    """Même calcul que la cellule d'export des notebooks « nouvelle génération » (percentiles 1/99, médiane)."""
    s = pd.to_numeric(serie, errors="coerce").dropna()
    return {
        "name": nom,
        "type": "number",
        "min": float(s.quantile(0.01)),
        "max": float(s.quantile(0.99)),
        "abs_min": float(s.min()),
        "abs_max": float(s.max()),
        "default": float(s.median()),
        "integer": bool((s.round() == s).all()),
        **extra,
    }


def _entree_categorie(
    nom: str,
    serie: pd.Series,
    *,
    libelles: dict[str, str] | None = None,
    rares: set[str] | None = None,
    **extra: Any,
) -> dict[str, Any]:
    """Modalités du train, de la plus fréquente à la moins fréquente ; `default` = mode."""
    comptes = serie.astype(str).value_counts()
    total = len(serie)
    valeurs = []
    for valeur, n in comptes.items():
        v: dict[str, Any] = {
            "value": str(valeur),
            "label": (libelles or {}).get(str(valeur)),
            "count": int(n),
            "freq": int(n) / total,
        }
        if rares and str(valeur) in rares:
            v["rare"] = True
        valeurs.append(v)
    return {"name": nom, "type": "category", "default": str(comptes.index[0]), "values": valeurs, **extra}


def _fr(valeur: float, decimales: int = 2) -> str:
    """Nombre au format français (virgule décimale)."""
    return f"{valeur:.{decimales}f}".replace(".", ",")


def _texte_entier(serie: pd.Series) -> pd.Series:
    """13.0 ou 13 → "13" (les entrées de type catégorie sont toujours du texte)."""
    return pd.to_numeric(serie, errors="raise").astype("int64").astype(str)


def entrees_vers_dataframe(carte: dict[str, Any], lignes: list[dict[str, Any]]) -> pd.DataFrame:
    """Lignes `inputs` d'un échantillon JSON → DataFrame prêt pour le pipeline ou l'adaptateur."""
    df = pd.DataFrame(lignes, columns=[e["name"] for e in carte["inputs"]])
    for entree in carte["inputs"]:
        nom = entree["name"]
        if entree["type"] == "number":
            df[nom] = pd.to_numeric(df[nom], errors="coerce").astype("float64")
        else:
            df[nom] = df[nom].astype(object)
    return df


def predire(
    modele: Any, carte: dict[str, Any], entrees: pd.DataFrame, adaptateurs: ModuleType
) -> dict[str, np.ndarray]:
    """Prédictions au format des colonnes d'échantillon : `y_pred` et, en classification, `proba_<classe>`."""
    adaptateur = carte.get("adapter")
    x = adaptateurs.ADAPTERS[adaptateur](entrees) if adaptateur else entrees[list(modele.feature_names_in_)]
    if carte["task"] == "regression":
        return {"y_pred": np.asarray(modele.predict(x), dtype="float64")}
    proba = modele.predict_proba(x)
    sortie_pred = {f"proba_{int(c)}": proba[:, i] for i, c in enumerate(modele.classes_)}
    seuil = carte.get("decision_threshold")
    if seuil is not None:
        sortie_pred["y_pred"] = (proba[:, list(modele.classes_).index(1)] >= seuil).astype(int)
    else:
        sortie_pred["y_pred"] = np.asarray(modele.classes_)[proba.argmax(axis=1)].astype(int)
    return sortie_pred


def _ecart_max(obtenu: dict[str, np.ndarray], attendu: pd.DataFrame, colonnes: list[str]) -> float:
    ecart = 0.0
    for colonne in colonnes:
        ecart = max(ecart, float(np.max(np.abs(obtenu[colonne] - attendu[colonne].to_numpy(dtype="float64")))))
    return ecart


def _hors_fiche(carte: dict[str, Any], entrees: pd.DataFrame) -> pd.DataFrame:
    """Pour chaque ligne et chaque entrée : la valeur sort-elle de ce que décrit la fiche ?

    Nombre : valeur manquante ou hors [abs_min, abs_max]. Catégorie : modalité absente de `values`.
    Ces lignes existent dans les vrais jeux de test ; les pipelines les acceptent (imputation par la médiane,
    modalité inconnue ignorée ou regroupée) et les prédictions enregistrées en tiennent compte.
    """
    drapeaux = pd.DataFrame(index=entrees.index)
    for entree in carte["inputs"]:
        nom = entree["name"]
        if entree["type"] == "number":
            drapeaux[nom] = ~entrees[nom].between(entree["abs_min"], entree["abs_max"])
        else:
            drapeaux[nom] = ~entrees[nom].astype(str).isin({v["value"] for v in entree["values"]})
    return drapeaux


def _ecrire_echantillon(
    identifiant: str,
    carte: dict[str, Any],
    entrees: pd.DataFrame,
    attendu: pd.DataFrame,
    reel: pd.Series,
    origine: str,
) -> dict[str, Any]:
    """Tire 20 lignes (graine 42), écrit `echantillon_test.json` et renvoie le bilan des valeurs hors fiche."""
    tirage = entrees.sample(n=N_LIGNES, random_state=GRAINE).index
    drapeaux = _hors_fiche(carte, entrees)
    nombres = [e["name"] for e in carte["inputs"] if e["type"] == "number"]
    categories_fiche = [e["name"] for e in carte["inputs"] if e["type"] == "category"]
    entiers = {e["name"]: bool(e.get("integer")) for e in carte["inputs"] if e["type"] == "number"}
    colonnes_prediction = list(attendu.columns)
    lignes = []
    for i in tirage:
        inputs = {}
        for entree in carte["inputs"]:
            nom = entree["name"]
            valeur = entrees.at[i, nom]
            inputs[nom] = _valeur_json(valeur, entier=entiers.get(nom, False)) if nom in entiers else str(valeur)
        lignes.append(
            {
                "ligne": int(i),
                "inputs": inputs,
                "attendu": {c: _valeur_json(attendu.at[i, c]) for c in colonnes_prediction},
                "reel": _valeur_json(reel.at[i]),
                "hors_fiche": [nom for nom in drapeaux.columns if drapeaux.at[i, nom]],
            }
        )
    chemin = sortie("api_artifacts") / identifiant / "echantillon_test.json"
    ecrire_json(
        chemin,
        {
            "meta": {"genere_le": _maintenant(), "source": origine, "script": SCRIPT},
            "id": identifiant,
            "graine": GRAINE,
            "colonnes_entree": [e["name"] for e in carte["inputs"]],
            "colonnes_prediction": colonnes_prediction,
            "lignes": lignes,
        },
        compact=False,
    )
    absentes = drapeaux[categories_fiche].sum()
    return {
        "echantillon_lignes_hors_fiche": int(drapeaux.loc[tirage].any(axis=1).sum()),
        "fichier_part_nombre_hors_fiche": float(drapeaux[nombres].any(axis=1).mean()),
        "fichier_part_categorie_hors_fiche": float(drapeaux[categories_fiche].any(axis=1).mean()),
        "categories_hors_fiche": {nom: int(n) for nom, n in absentes.items() if n},
    }


def _verifier_echantillon(identifiant: str, carte: dict[str, Any], modele: Any, adaptateurs: ModuleType) -> float:
    """Relit l'échantillon depuis le disque et renvoie l'écart maximal avec les prédictions attendues."""
    chemin = sortie("api_artifacts") / identifiant / "echantillon_test.json"
    echantillon = json.loads(chemin.read_text(encoding="utf-8"))
    entrees = entrees_vers_dataframe(carte, [ligne["inputs"] for ligne in echantillon["lignes"]])
    attendu = pd.DataFrame([ligne["attendu"] for ligne in echantillon["lignes"]])
    return _ecart_max(predire(modele, carte, entrees, adaptateurs), attendu, echantillon["colonnes_prediction"])


def _ajouter_frequences(carte: dict[str, Any]) -> None:
    """Ajoute `freq` (part du train) à côté de `count` dans les modalités des fiches d'origine."""
    total = carte["sizes"]["train"]
    for entree in carte["inputs"]:
        if entree["type"] == "category":
            for valeur in entree["values"]:
                valeur["freq"] = valeur["count"] / total


# ------------------------------------------------------------------------------------------------------
# A. Dix modèles « nouvelle génération »
# ------------------------------------------------------------------------------------------------------


def construire_nouvelle_generation(dataset: str, tache: str, adaptateurs: ModuleType) -> dict[str, Any]:
    ml_new = source("ml_new")
    dossier = ml_new / dataset / "notebook output" / tache
    identifiant = f"{dataset}_{tache}"
    cible = sortie("api_artifacts") / identifiant

    # `json.loads` accepte les `NaN` que contiennent deux fiches ; `ecrire_json` les réécrit en `null`.
    carte = json.loads((dossier / "model_card.json").read_text(encoding="utf-8"))
    if carte["id"] != identifiant:
        raise ValueError(f"{dossier} : identifiant inattendu {carte['id']!r}")

    for nom in ("model.joblib", "metrics.csv", "feature_importance.csv"):
        _copier(dossier / nom, cible / nom)
    figures = _copier_figures(dossier / "figures", identifiant)
    if figures != carte["files"]["figures"]:
        raise ValueError(f"{identifiant} : figures sur disque {figures} ≠ fiche {carte['files']['figures']}")

    comparaison = pd.read_csv(dossier / "metrics.csv")
    reference = comparaison[(comparaison["Jeu"] == "test") & comparaison["Modèle"].str.startswith("Baseline")]
    _ajouter_frequences(carte)
    carte["files"]["sample"] = "echantillon_test.json"
    carte["adapter"] = None
    carte["baseline_name"] = str(reference["Modèle"].iloc[0]) if len(reference) else None
    ecrire_json(cible / "model_card.json", carte, compact=False)

    modele = joblib.load(cible / "model.joblib")
    noms = [e["name"] for e in carte["inputs"]]
    if set(noms) != set(modele.feature_names_in_):
        raise ValueError(f"{identifiant} : `inputs` de la fiche ≠ colonnes du pipeline")
    categories = [e["name"] for e in carte["inputs"] if e["type"] == "category"]
    predictions = pd.read_csv(
        dossier / "predictions_test.csv",
        dtype=dict.fromkeys(categories, str),
        keep_default_na=False,
        na_values=[""],
    )
    manquants = [n for n in noms if n not in predictions.columns]
    if manquants:
        raise ValueError(f"{identifiant} : predictions_test.csv ne contient pas les entrées brutes {manquants}")
    if predictions[categories].isna().any().any():
        raise ValueError(f"{identifiant} : catégorie vide dans predictions_test.csv")

    entrees = predictions[noms].copy()
    for entree in carte["inputs"]:
        if entree["type"] == "number":
            entrees[entree["name"]] = pd.to_numeric(entrees[entree["name"]], errors="coerce").astype("float64")
        else:
            entrees[entree["name"]] = entrees[entree["name"]].astype(object)
    colonnes_prediction = [c for c in predictions.columns if c == "y_pred" or c.startswith("proba_")]
    attendu = predictions[colonnes_prediction]

    ecart_fichier = _ecart_max(predire(modele, carte, entrees, adaptateurs), attendu, colonnes_prediction)
    hors_fiche = _ecrire_echantillon(
        identifiant,
        carte,
        entrees,
        attendu,
        predictions["y_true"],
        f"ML_NEW/{dataset}/notebook output/{tache}/predictions_test.csv",
    )
    ecart_echantillon = _verifier_echantillon(identifiant, carte, modele, adaptateurs)

    return {
        "carte": carte,
        "origin": "nouvelle_generation",
        "ecart_fichier": ecart_fichier,
        "n_fichier": len(predictions),
        "ecart_echantillon": ecart_echantillon,
        "colonnes_prediction": colonnes_prediction,
        "source": _relatif(dossier, ml_new),
        "hors_fiche": hors_fiche,
    }


# ------------------------------------------------------------------------------------------------------
# B.1 Chicago — classification (modèle d'origine de l'équipe)
# ------------------------------------------------------------------------------------------------------


def construire_chicago(adaptateurs: ModuleType) -> dict[str, Any]:
    ml_new = source("ml_new")
    identifiant = "chicago_classification"
    dossier = ml_new / "chicago" / "notebook output" / "classification"
    cible = sortie("api_artifacts") / identifiant
    chemin_modele = dossier / "chicago_classification_best_model.joblib"
    _copier(chemin_modele, cible / "model.joblib")
    modele = joblib.load(cible / "model.joblib")
    features = list(adaptateurs.CHICAGO_FEATURES)
    entrees_humaines = list(adaptateurs.CHICAGO_ENTREES)
    if list(modele.feature_names_in_) != features:
        raise ValueError("chicago : l'ordre des features de l'adaptateur ≠ feature_names_in_ du modèle")

    # --- Fichier de prédictions de l'équipe : 22 features + vérité + prédiction du champion ---
    categories = [c for c in entrees_humaines if c in modele.named_steps["preprocessor"].transformers_[1][2]]
    equipe = pd.read_csv(
        dossier / "classification_predictions_test.csv",
        dtype=dict.fromkeys(categories, str),
        keep_default_na=False,
        na_values=[""],
    )
    humain_test = equipe[entrees_humaines].copy()
    for colonne in ("crash_hour", "crash_day_of_week", "crash_month"):
        humain_test[colonne] = _texte_entier(humain_test[colonne])

    # 1) L'adaptateur redonne-t-il, à partir des seules entrées humaines, les 22 colonnes du fichier ?
    reconstruit = adaptateurs.ADAPTERS[identifiant](humain_test)
    cellules_differentes = 0
    for colonne in features:
        if colonne in categories:
            cellules_differentes += int((reconstruit[colonne].to_numpy() != equipe[colonne].to_numpy()).sum())
        else:
            a, b = reconstruit[colonne].to_numpy(dtype="float64"), equipe[colonne].to_numpy(dtype="float64")
            cellules_differentes += int((~((a == b) | (np.isnan(a) & np.isnan(b)))).sum())

    # 2) Le découpage du notebook (cellules 3, 5 et 7) est-il reproduit à partir du CSV brut ?
    brut = pd.read_csv(ml_new / "chicago" / "data" / "chicago_traffic_crashes_2024.csv", low_memory=False)
    brut = brut.drop_duplicates(subset=["crash_record_id"])
    brut = brut[brut["injuries_total"].notna()]
    cible_y = (brut["injuries_total"] > 0).astype(int)
    brut_train, brut_test, _y_train, y_test = train_test_split(
        brut, cible_y, test_size=0.20, random_state=42, stratify=cible_y
    )
    test_reproduit = adaptateurs.ADAPTERS[identifiant](brut_test[entrees_humaines])
    decoupage_ok = len(brut_test) == len(equipe) and bool(
        (y_test.to_numpy() == equipe["y_true_blesse"].to_numpy()).all()
    )
    for colonne in features:
        if not decoupage_ok:
            break
        if colonne in categories:
            decoupage_ok = bool((test_reproduit[colonne].to_numpy() == equipe[colonne].to_numpy()).all())
        else:
            a, b = test_reproduit[colonne].to_numpy(dtype="float64"), equipe[colonne].to_numpy(dtype="float64")
            decoupage_ok = bool(((a == b) | (np.isnan(a) & np.isnan(b))).all())
    if not decoupage_ok:
        raise ValueError("chicago : le jeu de test du notebook n'est pas reproduit à partir du CSV brut")

    # Convention du jour de semaine, vérifiée sur la date de l'accident (1 = dimanche … 7 = samedi).
    jour_pandas = pd.to_datetime(brut["crash_date"]).dt.day_of_week  # 0 = lundi
    if not ((jour_pandas + 1) % 7 + 1 == brut["crash_day_of_week"]).all():
        raise ValueError("chicago : la convention de crash_day_of_week n'est pas 1 = dimanche … 7 = samedi")
    libelles_jour = {str(code): JOURS_EN[(code - 2) % 7] for code in range(1, 8)}

    # --- Entrées de la fiche : calculées sur le train réel du modèle (80 % stratifié, graine 42) ---
    train = adaptateurs.ADAPTERS[identifiant](brut_train[entrees_humaines])
    encodeur = modele.named_steps["preprocessor"].named_transformers_["cat"]
    colonnes_encodeur = list(modele.named_steps["preprocessor"].transformers_[1][2])
    rares = {
        colonne: set() if peu is None else {str(v) for v in peu}
        for colonne, peu in zip(colonnes_encodeur, encodeur.infrequent_categories_, strict=True)
    }
    for colonne, connues in zip(colonnes_encodeur, encodeur.categories_, strict=True):
        if set(train[colonne].unique()) != {str(v) for v in connues}:
            raise ValueError(f"chicago : modalités du train reproduit ≠ modalités de l'encodeur ({colonne})")

    regroupement = "Modalités sous 0,5 % du train regroupées par le modèle (`rare`)."
    inputs = [
        _entree_nombre(
            "posted_speed_limit",
            train["posted_speed_limit"],
            unit="mph",
            note="Hors de 1 à 80, la valeur est traitée comme manquante (médiane du train).",
        ),
        _entree_nombre("num_units", train["num_units"], note="Véhicules, piétons et cyclistes impliqués."),
        _entree_nombre("latitude", train["latitude"], unit="°"),
        _entree_nombre("longitude", train["longitude"], unit="°"),
        _entree_categorie("crash_hour", _texte_entier(train["crash_hour"]), note="Heure de 0 à 23."),
        _entree_categorie(
            "crash_day_of_week",
            _texte_entier(train["crash_day_of_week"]),
            libelles=libelles_jour,
            note="1 = dimanche … 7 = samedi.",
        ),
        _entree_categorie("crash_month", _texte_entier(train["crash_month"]), note="Mois de 1 à 12."),
    ]
    for colonne in colonnes_encodeur:
        extra = {"note": regroupement} if rares[colonne] else {}
        if colonne == "intersection_related_i":
            extra = {"note": "Y = lié à une intersection, N = non, INCONNU = non renseigné."}
        inputs.append(_entree_categorie(colonne, train[colonne], rares=rares[colonne], **extra))
    if [e["name"] for e in inputs] != entrees_humaines:
        raise ValueError("chicago : l'ordre des entrées de la fiche ≠ CHICAGO_ENTREES")

    # --- Métriques : lues dans classification_metrics.csv, recoupées avec le fichier de prédictions ---
    tableau = pd.read_csv(dossier / "classification_metrics.csv")
    ligne = tableau.iloc[0]
    if "HistGradientBoosting" not in ligne["Modèle"]:
        raise ValueError(f"chicago : le premier modèle du tableau n'est pas le champion attendu ({ligne['Modèle']})")
    renommage = {
        "Precision (Blessé)": "Precision (classe 1)",
        "Recall (Blessé)": "Recall (classe 1)",
        "F1 (Blessé)": "F1 (classe 1)",
    }
    ordre = ["Accuracy", "Macro-F1", "Precision (classe 1)", "Recall (classe 1)", "F1 (classe 1)", "ROC-AUC", "PR-AUC"]
    metriques = {renommage.get(k, k): float(v) for k, v in ligne.items() if k not in ("Modèle", "Temps (s)")}
    metriques = {k: metriques[k] for k in ordre}
    vrai, predit, score = equipe["y_true_blesse"], equipe["y_pred_champion"], equipe["y_prob_champion"]
    recalcul = {
        "Accuracy": skm.accuracy_score(vrai, predit),
        "Macro-F1": skm.f1_score(vrai, predit, average="macro"),
        "Precision (classe 1)": skm.precision_score(vrai, predit),
        "Recall (classe 1)": skm.recall_score(vrai, predit),
        "F1 (classe 1)": skm.f1_score(vrai, predit),
        "ROC-AUC": skm.roc_auc_score(vrai, score),
        "PR-AUC": skm.average_precision_score(vrai, score),
    }
    ecart_metriques = max(abs(round(recalcul[k], 4) - metriques[k]) for k in metriques)
    if ecart_metriques > 1e-9:
        raise ValueError(
            f"chicago : métriques du CSV ≠ métriques recalculées sur le fichier de prédictions ({recalcul})"
        )
    seuil = 0.5  # `clf.predict` du notebook (cellule 18) : classe 1 si la probabilité dépasse 0,5
    if not ((score >= seuil).astype(int) == predit).all():
        raise ValueError("chicago : y_pred_champion ≠ (y_prob_champion ≥ 0,5)")
    prevalence = float(vrai.mean())

    comparaison = tableau.rename(columns=renommage)
    comparaison.insert(1, "Jeu", "test")
    comparaison.to_csv(cible / "metrics.csv", index=False)
    figures = _copier_figures(dossier / "figures", identifiant)

    carte: dict[str, Any] = {
        "id": identifiant,
        "dataset": "chicago",
        "task": "classification",
        "title": "Chicago 2024 — Classification des accidents avec blessé",
        "target": {
            "name": "target_classification",
            "definition": "1 si l'accident a fait au moins un blessé (`injuries_total` > 0), 0 sinon. "
            "Les entrées décrivent le contexte et le choc initial : le modèle ne prédit pas la survenue d'un accident.",
            "classes": {"0": "Sans blessé", "1": "Avec blessé"},
            "count": False,
        },
        "champion": "HistGradientBoosting (équilibré)",
        "selection_metric": "ROC-AUC",
        "decision_threshold": seuil,
        "metrics_test": metriques,
        "baseline_test": {"PR-AUC": prevalence},
        "sizes": {"train": len(brut_train), "validation": None, "test": len(equipe)},
        "inputs": inputs,
        "excluded_features": {
            "injuries_*, most_severe_injury, crash_type": "définissent ou recopient la cible (fuite)",
            "damage, report_type, date_police_notified, prim_contributory_cause, sec_contributory_cause, "
            "hit_and_run_i, photos_taken_i, statements_taken_i": "connues après l'accident",
            "crash_record_id, crash_date": "identifiants",
        },
        "files": {
            "model": "model.joblib",
            "metrics": "metrics.csv",
            "predictions": "classification_predictions_test.csv",
            "importance": None,
            "figures": figures,
            "sample": "echantillon_test.json",
        },
        "provenance": {
            "notebook": "classification_chicago.ipynb (version du 25/11/2026, conservée dans "
            "scratch/classification_chicago_before_labs.json)",
            "generated_by": f"équipe (modèle, métriques, figures) ; fiche écrite par {SCRIPT}",
            "sklearn": modele.__getstate__().get("_sklearn_version"),
            "created_utc": _date_fichier(chemin_modele),
            "seed": 42,
            "source_model": "chicago/notebook output/classification/chicago_classification_best_model.joblib",
            "metrics_row": str(ligne["Modèle"]),
            "split": "train_test_split(test_size=0.20, random_state=42, stratify=y) sur le CSV brut — "
            "pas de jeu de validation séparé (validation croisée dans le notebook)",
        },
        "adapter": identifiant,
        "baseline_name": f"Prévalence de la classe « avec blessé » dans le test ({int(vrai.sum())} / {len(vrai)}) : "
        "« baseline aléatoire » de la courbe précision-rappel du notebook (cellule 22), calculée ici sur "
        "classification_predictions_test.csv",
    }
    ecrire_json(cible / "model_card.json", carte, compact=False)

    attendu = equipe[["y_pred_champion", "y_prob_champion"]].rename(
        columns={"y_pred_champion": "y_pred", "y_prob_champion": "proba_1"}
    )
    colonnes_prediction = list(attendu.columns)
    ecart_fichier = _ecart_max(predire(modele, carte, humain_test, adaptateurs), attendu, colonnes_prediction)
    hors_fiche = _ecrire_echantillon(
        identifiant,
        carte,
        humain_test,
        attendu,
        equipe["y_true_blesse"],
        "ML_NEW/chicago/notebook output/classification/classification_predictions_test.csv "
        "(y_pred = y_pred_champion, proba_1 = y_prob_champion)",
    )
    ecart_echantillon = _verifier_echantillon(identifiant, carte, modele, adaptateurs)

    return {
        "carte": carte,
        "origin": "equipe",
        "ecart_fichier": ecart_fichier,
        "n_fichier": len(equipe),
        "ecart_echantillon": ecart_echantillon,
        "colonnes_prediction": colonnes_prediction,
        "source": _relatif(dossier, ml_new),
        "hors_fiche": hors_fiche,
        "controles": {
            "cellules_differentes": cellules_differentes,
            "cellules_total": len(equipe) * len(features),
            "ecart_metriques": ecart_metriques,
            "prevalence_test": prevalence,
            "lignes_avec_valeur_manquante": int(humain_test.isna().any(axis=1).sum()),
        },
    }


# ------------------------------------------------------------------------------------------------------
# B.2 Metro — régression (modèle d'origine de l'équipe)
# ------------------------------------------------------------------------------------------------------


def _verifier_constantes_metro(adaptateurs: ModuleType, preparation: dict[str, Any]) -> None:
    """Les constantes recopiées dans l'adaptateur sont-elles celles de preparation_models.joblib ?"""
    colonnes = list(adaptateurs.METRO_COLONNES_PREPARATION)
    minmax = preparation["minmax"]
    controles = {
        "feature_cols": colonnes == list(preparation["feature_cols"]),
        "minmax.scale_": np.array_equal([adaptateurs._METRO_MINMAX[c][0] for c in colonnes], minmax.scale_),
        "minmax.min_": np.array_equal([adaptateurs._METRO_MINMAX[c][1] for c in colonnes], minmax.min_),
        "minmax.clip": bool(minmax.clip) and tuple(minmax.feature_range) == (0, 1),
        "medians": {k: float(v) for k, v in preparation["medians"].items()} == adaptateurs._METRO_MEDIANES,
        "category_maps": list(preparation["category_maps"]["weather_main"]) == list(adaptateurs.METRO_METEO_CONSERVEES),
        "encoder.categories_": [str(c) for c in preparation["encoder"].categories_[0]]
        == list(adaptateurs._METRO_METEO_INDICATRICES),
    }
    echecs = [nom for nom, ok in controles.items() if not ok]
    if echecs:
        raise ValueError(f"metro : constantes de l'adaptateur ≠ preparation_models.joblib ({', '.join(echecs)})")


def construire_metro(adaptateurs: ModuleType) -> dict[str, Any]:
    ml_new = source("ml_new")
    identifiant = "metro_regression"
    dossier = ml_new / "metro" / "notebook output" / "regression"
    preparation_dir = ml_new / "metro" / "notebook output" / "preparation"
    cible = sortie("api_artifacts") / identifiant
    chemin_modele = dossier / "traffic_regression_best_model.joblib"
    _copier(chemin_modele, cible / "model.joblib")
    modele = joblib.load(cible / "model.joblib")
    features = list(adaptateurs.METRO_FEATURES)
    entrees_humaines = list(adaptateurs.METRO_ENTREES)
    if list(modele.feature_names_in_) != features:
        raise ValueError("metro : l'ordre des features de l'adaptateur ≠ feature_names_in_ du modèle")
    _verifier_constantes_metro(adaptateurs, joblib.load(preparation_dir / "preparation_models.joblib"))

    # Données nettoyées de l'équipe (valeurs physiques) et matrice d'entraînement réelle (normalisée).
    nettoye = pd.read_csv(preparation_dir / "cleaned_data.csv", keep_default_na=False, na_values=[""])
    matrice = pd.read_csv(ml_new / "metro" / "data_after_preparation" / "metro_ml_ready.csv")
    if not (nettoye["observation_date"] == matrice["observation_date"]).all():
        raise ValueError("metro : cleaned_data.csv et metro_ml_ready.csv ne sont pas alignés")
    if not (pd.to_datetime(nettoye["observation_date"]).dt.day_of_week == nettoye["weekday"]).all():
        raise ValueError("metro : la convention de weekday n'est pas 0 = lundi … 6 = dimanche")

    humain = nettoye[entrees_humaines].copy()
    for colonne in ("hour", "weekday", "month", "is_holiday"):
        humain[colonne] = _texte_entier(humain[colonne])
    humain["weather_main"] = humain["weather_main"].astype(object)

    # 1) L'adaptateur redonne-t-il la matrice d'entraînement de l'équipe, cellule par cellule ?
    reconstruit = adaptateurs.ADAPTERS[identifiant](humain)
    cellules_differentes = int(
        (reconstruit.to_numpy(dtype="float64") != matrice[features].to_numpy(dtype="float64")).sum()
    )

    # 2) Découpage du notebook (regression_metro2.ipynb, cellule 5) : 80 % / 20 % sans mélange.
    indices_train, indices_test = train_test_split(np.arange(len(nettoye)), test_size=0.20, shuffle=False)
    equipe = pd.read_csv(dossier / "regression_predictions_test.csv")
    test = nettoye.iloc[indices_test]
    if not (
        len(equipe) == len(test)
        and (equipe["date_heure"].to_numpy() == test["observation_date"].to_numpy()).all()
        and (equipe["volume_reel"].to_numpy() == test["target_regression"].to_numpy()).all()
    ):
        raise ValueError("metro : regression_predictions_test.csv ne correspond pas aux 20 % finaux des données")
    humain_test = humain.iloc[indices_test].reset_index(drop=True)
    if humain_test[["temp_c", "rain_1h", "snow_1h", "clouds_all"]].isna().any().any():
        raise ValueError("metro : valeur météo manquante dans le jeu de test")

    # --- Entrées de la fiche : calculées sur le train réel du modèle (les 80 % premiers, chronologiques) ---
    train = nettoye.iloc[indices_train]
    pluie_max = float(np.expm1(1 / adaptateurs._METRO_MINMAX["rain_log1p"][0]))
    neige_max = float(np.expm1(1 / adaptateurs._METRO_MINMAX["snow_log1p"][0]))
    rares_meteo = set(train["weather_main"].unique()) - set(adaptateurs.METRO_METEO_CONSERVEES)
    inputs = [
        _entree_nombre(
            "temp_c",
            train["temp_c"],
            unit="°C",
            note="Température de l'air ; le fichier brut est en kelvins (°C = K − 273,15).",
        ),
        _entree_nombre(
            "rain_1h",
            train["rain_1h"],
            unit="mm",
            note=f"Pluie tombée dans l'heure ; au-delà de {_fr(pluie_max)} mm, la préparation borne la valeur.",
        ),
        _entree_nombre(
            "snow_1h",
            train["snow_1h"],
            unit="mm",
            note=f"Neige tombée dans l'heure ; au-delà de {_fr(neige_max)} mm, la préparation borne la valeur.",
        ),
        _entree_nombre("clouds_all", train["clouds_all"], unit="%", note="Couverture nuageuse."),
        _entree_categorie("hour", _texte_entier(train["hour"]), note="Heure de 0 à 23."),
        _entree_categorie(
            "weekday",
            _texte_entier(train["weekday"]),
            libelles={str(i): jour for i, jour in enumerate(JOURS_EN)},
            note="0 = lundi … 6 = dimanche.",
        ),
        _entree_categorie("month", _texte_entier(train["month"]), note="Mois de 1 à 12."),
        _entree_categorie(
            "weather_main",
            train["weather_main"],
            rares=rares_meteo,
            note="Modalités sous 0,5 % du train de la préparation regroupées en AUTRE_RARE (`rare`).",
        ),
        _entree_categorie(
            "is_holiday",
            _texte_entier(train["is_holiday"]),
            note="1 = jour férié (toute la journée), 0 = jour ordinaire.",
        ),
    ]
    if [e["name"] for e in inputs] != entrees_humaines:
        raise ValueError("metro : l'ordre des entrées de la fiche ≠ METRO_ENTREES")

    # --- Métriques : lues dans regression_metrics.csv ---
    tableau = pd.read_csv(dossier / "regression_metrics.csv")

    def pourcentage(texte: str) -> float:
        return round(float(str(texte).replace("%", "").strip()) / 100, 6)

    comparaison = pd.DataFrame(
        {
            "Modèle": tableau["Modèle"],
            "Jeu": "test",
            "MAE": tableau["MAE (véh/h)"].astype(float),
            "RMSE": tableau["RMSE (véh/h)"].astype(float),
            "R²": tableau["R² Test (%)"].map(pourcentage),
            "R² (train)": tableau["R² Train (%)"].map(pourcentage),
        }
    )
    champion = comparaison[comparaison["Modèle"].str.contains("Champion")]
    reference = comparaison[comparaison["Modèle"].str.contains("Baseline")]
    if len(champion) != 1 or len(reference) != 1:
        raise ValueError("metro : champion ou baseline introuvable dans regression_metrics.csv")
    champion, reference = champion.iloc[0], reference.iloc[0]
    metriques = {k: float(champion[k]) for k in ("MAE", "RMSE", "R²")}
    comparaison.to_csv(cible / "metrics.csv", index=False)
    figures = _copier_figures(dossier / "figures_lab", identifiant)

    carte: dict[str, Any] = {
        "id": identifiant,
        "dataset": "metro",
        "task": "regression",
        "title": "Metro I-94 — Régression du volume de trafic",
        "target": {
            "name": "target_regression",
            "definition": "Volume de trafic horaire sur l'autoroute I-94 (`traffic_volume`), en véhicules par heure.",
            "classes": None,
            "count": False,
            "unit": "véh/h",
        },
        "champion": "HistGradientBoosting",
        "selection_metric": "R²",
        "decision_threshold": None,
        "metrics_test": metriques,
        "baseline_test": {k: float(reference[k]) for k in ("MAE", "RMSE", "R²")},
        "sizes": {"train": len(indices_train), "validation": None, "test": len(indices_test)},
        "inputs": inputs,
        "excluded_features": {
            "target_classification": "classe de charge dérivée du volume (terciles) : ce serait donner la réponse",
            "weather_description": "retirée par la préparation : redondante avec weather_main",
            "observation_date": "date exacte ; seuls l'heure, le jour de semaine et le mois sont utilisés",
        },
        "files": {
            "model": "model.joblib",
            "metrics": "metrics.csv",
            "predictions": "regression_predictions_test.csv",
            "importance": None,
            "figures": figures,
            "sample": "echantillon_test.json",
        },
        "provenance": {
            "notebook": "regression_metro2.ipynb (préparation : preparation_metro.ipynb)",
            "generated_by": f"équipe (modèle, métriques, figures) ; fiche écrite par {SCRIPT}",
            "sklearn": modele.__getstate__().get("_sklearn_version"),
            "created_utc": _date_fichier(chemin_modele),
            "seed": 42,
            "source_model": "metro/notebook output/regression/traffic_regression_best_model.joblib",
            "metrics_row": str(champion["Modèle"]),
            "split": "train_test_split(test_size=0.20, shuffle=False) : 80 % chronologiques pour l'entraînement, "
            "20 % finaux pour le test — pas de jeu de validation séparé",
        },
        "adapter": identifiant,
        "baseline_name": str(reference["Modèle"]),
    }
    ecrire_json(cible / "model_card.json", carte, compact=False)

    attendu = equipe[["volume_predit"]].rename(columns={"volume_predit": "y_pred"})
    colonnes_prediction = list(attendu.columns)
    ecart_fichier = _ecart_max(predire(modele, carte, humain_test, adaptateurs), attendu, colonnes_prediction)

    # Mesure témoin : même calcul sans l'arrondi à 8 chiffres de l'export CSV de la préparation.
    arrondi = adaptateurs._arrondir_comme_export
    adaptateurs._arrondir_comme_export = lambda valeurs: valeurs
    try:
        sans_arrondi = predire(modele, carte, humain_test, adaptateurs)["y_pred"]
    finally:
        adaptateurs._arrondir_comme_export = arrondi
    ecarts_sans_arrondi = np.abs(sans_arrondi - attendu["y_pred"].to_numpy())

    hors_fiche = _ecrire_echantillon(
        identifiant,
        carte,
        humain_test,
        attendu,
        equipe["volume_reel"],
        "ML_NEW/metro/notebook output/regression/regression_predictions_test.csv (y_pred = volume_predit), "
        "entrées jointes par date à metro/notebook output/preparation/cleaned_data.csv",
    )
    ecart_echantillon = _verifier_echantillon(identifiant, carte, modele, adaptateurs)

    return {
        "carte": carte,
        "origin": "equipe",
        "ecart_fichier": ecart_fichier,
        "n_fichier": len(equipe),
        "ecart_echantillon": ecart_echantillon,
        "colonnes_prediction": colonnes_prediction,
        "source": _relatif(dossier, ml_new),
        "hors_fiche": hors_fiche,
        "controles": {
            "cellules_differentes": cellules_differentes,
            "cellules_total": int(matrice[features].size),
            "sans_arrondi_lignes_hors_tolerance": int((ecarts_sans_arrondi > TOLERANCE).sum()),
            "sans_arrondi_ecart_max": float(ecarts_sans_arrondi.max()),
            "pluie_max_mm": pluie_max,
            "neige_max_mm": neige_max,
        },
    }


# ------------------------------------------------------------------------------------------------------
# C. Registre, index, provenance
# ------------------------------------------------------------------------------------------------------


def _metrique_principale(carte: dict[str, Any]) -> dict[str, Any]:
    if carte["task"] == "regression":
        nom = "MAE"
    elif carte["decision_threshold"] is None:
        nom = "Macro-F1"  # classification à trois classes (metro_classification)
    else:
        nom = "PR-AUC"
    reference = carte["baseline_test"] or {}
    return {
        "nom": nom,
        "valeur": carte["metrics_test"][nom],
        "baseline": reference.get(nom),
        "baseline_source": carte.get("baseline_name"),
    }


def ecrire_registre(resultats: list[dict[str, Any]]) -> Path:
    modeles = [
        {
            "id": r["carte"]["id"],
            "dataset": r["carte"]["dataset"],
            "task": r["carte"]["task"],
            "artifacts": f"artifacts/{r['carte']['id']}",
            "adapter": r["carte"]["adapter"],
            "origin": r["origin"],
        }
        for r in resultats
    ]
    chemin = sortie("api_registry") / "models.yaml"
    entete = (
        f"# Registre des 12 modèles supervisés — généré par {SCRIPT}, ne pas modifier à la main.\n"
        "# `artifacts` est relatif au dossier api/ ; `adapter` renvoie à ADAPTERS dans api/app/adapters.py.\n"
    )
    with chemin.open("w", encoding="utf-8", newline="\n") as f:
        f.write(entete)
        yaml.safe_dump({"models": modeles}, f, allow_unicode=True, sort_keys=False)
    return chemin


def ecrire_index(resultats: list[dict[str, Any]]) -> Path:
    modeles = []
    for r in resultats:
        carte = r["carte"]
        modeles.append(
            {
                "id": carte["id"],
                "dataset": carte["dataset"],
                "task": carte["task"],
                "title": carte["title"],
                "champion": carte["champion"],
                "selection_metric": carte["selection_metric"],
                "metrique_principale": _metrique_principale(carte),
                "metrics_test": carte["metrics_test"],
                "baseline_test": carte["baseline_test"],
                "n_inputs": len(carte["inputs"]),
                "decision_threshold": carte["decision_threshold"],
                "origin": r["origin"],
                "target": carte["target"],
                "sizes": carte["sizes"],
                "figures": carte["files"]["figures"],
            }
        )
    chemin = sortie("web_data") / "modeles" / "index.json"
    meta = {
        "genere_le": _maintenant(),
        "source": "ML_NEW/<dataset>/notebook output/<tâche>/ (model_card.json, classification_metrics.csv, "
        "regression_metrics.csv)",
        "script": SCRIPT,
    }
    ecrire_json(chemin, {"meta": meta, "modeles": modeles}, compact=False)
    return chemin


def _nombre_md(valeur: float) -> str:
    return "0" if valeur == 0 else f"{valeur:.2e}"


_GABARIT_PROVENANCE = """\
# Provenance des 12 modèles supervisés

Généré par `{script}` le {genere_le} — ne pas modifier à la main (relancer le script).
Les sources (`ML_NEW`) sont lues, jamais modifiées. Aucun modèle n'est réentraîné.

## 1. D'où vient chaque artefact

{table_artefacts}

Pour chaque modèle, `api/artifacts/<id>/` contient `model.joblib` (copie octet pour octet), `model_card.json`,
`metrics.csv`, `feature_importance.csv` (dix modèles « nouvelle génération » seulement) et `echantillon_test.json`.
Les figures sont dans `web/public/figures/modeles/<id>/`.

### Ce qui change par rapport aux fichiers d'origine

- `model_card.json` des dix modèles « nouvelle génération » : même contenu, réécrit en JSON strict (deux fiches
  contenaient `NaN` comme libellé, remplacé par `null`), avec quatre ajouts : `freq` à côté de `count` dans chaque
  modalité (part du train), `files.sample`, `adapter: null` et `baseline_name` (nom de la baseline lu dans
  `metrics.csv`).
- `metrics.csv` des deux modèles de l'équipe : mêmes chiffres que `classification_metrics.csv` et
  `regression_metrics.csv`, mis à la forme des dix autres (colonne `Jeu`, noms de métriques alignés ; pour Metro,
  R² exprimé en fraction et non en pourcentage).
- `predictions_test.csv` n'est pas copié (plusieurs Mo par modèle) : `files.predictions` donne le nom du fichier
  source ; l'API et les tests utilisent `echantillon_test.json`.

## 2. Adaptateur `chicago_classification`

**Notebook de référence.** Le modèle `chicago_classification_best_model.joblib` (25/11/2026) n'est pas produit par
le fichier actuel `chicago/classification/classification_chicago.ipynb` : celui-ci a été remplacé le 03/12 par
l'étude sur l'équilibrage des classes (16 variables, sans sin/cos). Le notebook qui a produit le modèle est conservé
par l'équipe dans `Projet Data werehouse- ML/scratch/classification_chicago_before_labs.json` ; les cellules citées
ci-dessous sont les siennes.

- Cellule 3 : lecture de `chicago/data/chicago_traffic_crashes_2024.csv` (et non de `cleaned_data.csv`),
  dédoublonnage sur `crash_record_id`, retrait des lignes sans `injuries_total` ; cible = `injuries_total > 0`.
- Cellule 5 : `posted_speed_limit` hors [1, 80] → manquant ; `num_units` < 1 → manquant ; sin/cos de
  `2π (valeur − décalage) / période` avec (heure, 24, 0), (jour, 7, 1), (mois, 12, 1) ; catégories manquantes →
  `"INCONNU"`, en texte.
- Cellule 7 : `train_test_split(test_size=0.20, random_state=42, stratify=y)` ; `SimpleImputer(median)` sur les
  13 numériques, `OneHotEncoder(handle_unknown="ignore", min_frequency=0.005)` sur les 9 catégorielles.
  L'imputation et le regroupement des modalités rares sont donc **dans le pipeline** : l'adaptateur ne les refait pas.
- Cellule 18 : `HistGradientBoostingClassifier(class_weight="balanced", …)` ; prédiction par `clf.predict`, soit un
  seuil de 0,5 sur la probabilité (vérifié sur tout le fichier de prédictions).
- Cellule 20 : champion = premier du tableau trié par ROC-AUC puis F1.

**Conventions.** `crash_day_of_week` : 1 = dimanche … 7 = samedi (vérifié sur `crash_date` pour toutes les lignes) ;
`crash_hour` 0–23 ; `crash_month` 1–12 ; `intersection_related_i` : `Y`, `N` ou `INCONNU`.

**Contrôles faits par le script.**

- Entrées humaines du fichier de test → adaptateur → 22 colonnes : {chicago_cellules_differentes} cellule différente
  sur {chicago_cellules_total}.
- Le jeu de test du notebook est reproduit à l'identique à partir du CSV brut (mêmes lignes, même ordre) ; le train
  utilisé pour `inputs` est donc bien celui du modèle ({chicago_train} lignes), et ses modalités sont exactement
  celles de l'encodeur.
- Les sept métriques de `classification_metrics.csv` sont retrouvées en les recalculant sur
  `classification_predictions_test.csv` (écart après arrondi à 4 décimales : {chicago_ecart_metriques}).
- {chicago_lignes_manquantes} lignes du test ont une vitesse ou une position manquante : le pipeline les impute par
  la médiane du train.

**Écarts avec le brief.** `inputs` est calculé sur le train réel du modèle (80 % stratifié du CSV brut), pas sur la
colonne `split` de `cleaned_data.csv`, que ce modèle n'utilise pas. Pas de `feature_importance.csv` : le notebook ne
calcule l'importance que pour la forêt aléatoire (figure 7), pas pour le champion. `baseline_test` ne contient que
la PR-AUC d'un classement au hasard (prévalence du test : {chicago_prevalence}), seule référence présente dans le
notebook.

## 3. Adaptateur `metro_regression`

**Notebooks de référence.** `metro/regression/regression_metro2.ipynb` (modèle) et
`metro/notebook preparation/preparation_metro.ipynb` (variables), avec
`metro/notebook output/preparation/preparation_models.joblib`.

- Préparation, cellule 7 : température hors [200, 330] K, pluie hors [0, 100] mm, neige < 0, nuages hors [0, 100] →
  manquant ; `temp_c = temp − 273,15` ; `rain_log1p`, `snow_log1p` = `log1p` ; jour férié étendu à toute la journée.
- Cellule 8 : `weekday = dt.dayofweek` (0 = lundi) ; sin/cos avec (heure, 24, 0), (jour, 7, 0), (mois, 12, 1) ;
  valeurs manquantes remplacées par les médianes du train de la préparation.
- Cellule 11 : modalités de `weather_main` sous 0,5 % du train → `AUTRE_RARE` (Thunderstorm, Smoke, Squall) ; neuf
  indicatrices.
- Cellule 13 : `MinMaxScaler(feature_range=(0, 1), clip=True)` ajusté sur le train de la préparation.
- Cellule 24 : export `ml_ready.csv` avec `float_format='%.8g'`.
- Régression, cellule 5 : 23 colonnes = `hour`, `weekday`, `month` bruts + les 20 colonnes normalisées ;
  `train_test_split(test_size=0.20, shuffle=False)`. Cellule 15 : `HistGradientBoostingRegressor` ajusté directement
  sur ces colonnes.

**Le modèle a donc appris sur des valeurs normalisées et arrondies à 8 chiffres**, pas sur des degrés ou des
millimètres. L'adaptateur refait la normalisation et l'arrondi. Mesure témoin sans l'arrondi :
{metro_sans_arrondi_lignes} des {metro_test} prédictions de test s'écartent de plus de 1e-6 (jusqu'à
{metro_sans_arrondi_ecart} véh/h).

**Conventions.** `weekday` : 0 = lundi … 6 = dimanche (vérifié sur les dates) ; température en °C ; pluie et neige en
mm sur l'heure, bornées par la normalisation à {metro_pluie_max} mm et {metro_neige_max} mm (maximums du train de la
préparation) ; `is_holiday` 0/1.

**Contrôles faits par le script.**

- Les constantes recopiées dans `api/app/adapters.py` (médianes, Min-Max, modalités) sont comparées à
  `preparation_models.joblib` à chaque exécution.
- `cleaned_data.csv` → adaptateur → 23 colonnes, comparé à `metro_ml_ready.csv` : {metro_cellules_differentes}
  cellule différente sur {metro_cellules_total}.
- `regression_predictions_test.csv` ne contient pas les entrées : elles sont retrouvées dans `cleaned_data.csv` par
  la date (mêmes dates, même ordre, mêmes volumes réels).

**Écarts avec le brief.** `inputs` est calculé sur le train réel du modèle ({metro_train} premières heures), pas sur
`split == "train"` (28 402 lignes), que ce notebook n'utilise pas. Les figures copiées sont celles de `figures_lab/`
(même exécution que le modèle, 13/11) ; le dossier `figures/` vient de la version précédente `regression_metro.ipynb`
(découpage 70/15/15, autre ajustement) et n'est pas copié, importance par permutation comprise : pas de
`feature_importance.csv`. La baseline est la régression linéaire multiple du notebook, plus exigeante que les
baselines « moyenne » des autres fiches.

## 4. Test de non-régression

Tolérance : {tolerance} en valeur absolue, sur la probabilité (classification) ou la valeur prédite (régression).
« Fichier » = toutes les lignes du fichier de prédictions de test ; « échantillon » = les {n_lignes} lignes de
`echantillon_test.json` (graine {graine}), relues depuis le disque. Le même contrôle est rejoué par
`pipelines/tests/test_registry.py`.

{table_reproduction}

## 5. Lignes de test qui sortent de la fiche

Les vrais jeux de test contiennent des nombres manquants et des modalités absentes de `inputs[].values` (les fiches
« nouvelle génération » ne listent que les modalités vues au moins 30 fois dans le train). Les pipelines les
acceptent : nombre manquant → médiane du train, modalité inconnue → ignorée ou regroupée. Dans
`echantillon_test.json`, chaque ligne porte `hors_fiche` : la liste des entrées concernées (vide si la ligne respecte
la fiche). Une validation stricte côté API rejetterait ces lignes.

{table_hors_fiche}

Cas à connaître : `chicago_regression` (nouvelle génération) est entraîné sur le découpage chronologique de
l'équipe. Son train ne couvre que les mois 1 à 9 et son test les mois 11 et 12 : la fiche ne propose donc pas
octobre, novembre ni décembre, et toutes les lignes de son test ont un mois que le modèle n'a jamais vu.

## 6. Taille des artefacts

{taille_artefacts}
"""


def ecrire_provenance(resultats: list[dict[str, Any]], tailles: dict[str, Any]) -> Path:
    par_id = {r["carte"]["id"]: r for r in resultats}
    chicago, metro = par_id["chicago_classification"], par_id["metro_regression"]

    artefacts = [
        "| id | origine | dossier source (sous `ML_NEW`) | modèle | figures |",
        "|---|---|---|---|---|",
    ]
    reproduction = [
        "| id | adaptateur | lignes du fichier | écart max fichier | écart max échantillon | statut |",
        "|---|---|---|---|---|---|",
    ]
    hors_fiche = [
        "| id | échantillon : lignes concernées | test : nombre manquant ou hors bornes | test : modalité absente |"
        + " entrées concernées (lignes du test) |",
        "|---|---|---|---|---|",
    ]
    for r in resultats:
        carte, h = r["carte"], r["hors_fiche"]
        modele = carte["provenance"].get("source_model", "model.joblib").split("/")[-1]
        artefacts.append(
            f"| `{carte['id']}` | {r['origin']} | `{r['source']}` | `{modele}` | {len(carte['files']['figures'])} |"
        )
        ok = max(r["ecart_fichier"], r["ecart_echantillon"]) <= TOLERANCE
        reproduction.append(
            f"| `{carte['id']}` | {carte['adapter'] or '—'} | {r['n_fichier']} | {_nombre_md(r['ecart_fichier'])} | "
            f"{_nombre_md(r['ecart_echantillon'])} | {'reproduit' if ok else 'ÉCHEC'} |"
        )
        detail = ", ".join(f"`{nom}` {n}" for nom, n in h["categories_hors_fiche"].items()) or "—"
        hors_fiche.append(
            f"| `{carte['id']}` | {h['echantillon_lignes_hors_fiche']} / {N_LIGNES} | "
            f"{_fr(100 * h['fichier_part_nombre_hors_fiche'], 1)} % | "
            f"{_fr(100 * h['fichier_part_categorie_hors_fiche'], 2)} % | {detail} |"
        )

    if tailles["gros"]:
        gros = ", ".join(f"`{nom}` ({_fr(taille, 1)} Mo)" for nom, taille in tailles["gros"])
        detail_taille = f"Fichiers de plus de {SEUIL_GROS_FICHIER_MO} Mo : {gros}."
    else:
        detail_taille = (
            f"Aucun fichier de plus de {SEUIL_GROS_FICHIER_MO} Mo ; le plus gros est "
            f"`{tailles['plus_gros'][0]}` ({_fr(tailles['plus_gros'][1], 1)} Mo)."
        )

    texte = _GABARIT_PROVENANCE.format(
        script=SCRIPT,
        genere_le=_maintenant(),
        table_artefacts="\n".join(artefacts),
        table_reproduction="\n".join(reproduction),
        table_hors_fiche="\n".join(hors_fiche),
        chicago_cellules_differentes=chicago["controles"]["cellules_differentes"],
        chicago_cellules_total=chicago["controles"]["cellules_total"],
        chicago_train=chicago["carte"]["sizes"]["train"],
        chicago_ecart_metriques=_nombre_md(chicago["controles"]["ecart_metriques"]),
        chicago_lignes_manquantes=chicago["controles"]["lignes_avec_valeur_manquante"],
        chicago_prevalence=_fr(chicago["controles"]["prevalence_test"], 4),
        metro_sans_arrondi_lignes=metro["controles"]["sans_arrondi_lignes_hors_tolerance"],
        metro_test=metro["n_fichier"],
        metro_sans_arrondi_ecart=_fr(metro["controles"]["sans_arrondi_ecart_max"], 1),
        metro_pluie_max=_fr(metro["controles"]["pluie_max_mm"]),
        metro_neige_max=_fr(metro["controles"]["neige_max_mm"]),
        metro_cellules_differentes=metro["controles"]["cellules_differentes"],
        metro_cellules_total=metro["controles"]["cellules_total"],
        metro_train=metro["carte"]["sizes"]["train"],
        tolerance=f"{TOLERANCE:g}",
        n_lignes=N_LIGNES,
        graine=GRAINE,
        taille_artefacts=f"`api/artifacts` : {_fr(tailles['total_mo'], 1)} Mo au total. {detail_taille}",
    )
    chemin = RACINE / "pipelines" / "PROVENANCE_MODELES.md"
    chemin.write_text(texte, encoding="utf-8", newline="\n")
    return chemin


def mesurer_artefacts() -> dict[str, Any]:
    racine = sortie("api_artifacts")
    fichiers = [(p, p.stat().st_size / 1_048_576) for p in racine.rglob("*") if p.is_file()]
    plus_gros = max(fichiers, key=lambda f: f[1])
    return {
        "total_mo": sum(t for _, t in fichiers),
        "gros": [(_relatif(p, racine), t) for p, t in fichiers if t > SEUIL_GROS_FICHIER_MO],
        "plus_gros": (_relatif(plus_gros[0], racine), plus_gros[1]),
    }


def main() -> int:
    adaptateurs = charger_adaptateurs()
    resultats = []
    for dataset in DATASETS:
        for tache in TACHES:
            identifiant = f"{dataset}_{tache}"
            if identifiant == "chicago_classification":
                resultat = construire_chicago(adaptateurs)
            elif identifiant == "metro_regression":
                resultat = construire_metro(adaptateurs)
            else:
                resultat = construire_nouvelle_generation(dataset, tache, adaptateurs)
            resultats.append(resultat)
            statut = "OK" if max(resultat["ecart_fichier"], resultat["ecart_echantillon"]) <= TOLERANCE else "ÉCHEC"
            print(
                f"{statut:5} {identifiant:26} fichier {resultat['n_fichier']:>6} lignes, écart max "
                f"{resultat['ecart_fichier']:.2e} | échantillon {resultat['ecart_echantillon']:.2e}"
            )
            for cle, valeur in resultat.get("controles", {}).items():
                print(f"        {cle} = {valeur}")

    tailles = mesurer_artefacts()
    print(f"Registre   : {_relatif(ecrire_registre(resultats), RACINE)}")
    print(f"Index      : {_relatif(ecrire_index(resultats), RACINE)}")
    print(f"Provenance : {_relatif(ecrire_provenance(resultats, tailles), RACINE)}")
    print(
        f"api/artifacts : {tailles['total_mo']:.1f} Mo ; plus gros fichier {tailles['plus_gros'][0]} "
        f"({tailles['plus_gros'][1]:.1f} Mo) ; fichiers > {SEUIL_GROS_FICHIER_MO} Mo : {tailles['gros'] or 'aucun'}"
    )

    echecs = [r["carte"]["id"] for r in resultats if max(r["ecart_fichier"], r["ecart_echantillon"]) > TOLERANCE]
    if echecs:
        print(f"ÉCHEC de reproduction pour : {', '.join(echecs)}")
        return 1
    print("Les 12 modèles reproduisent leurs prédictions de test.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
