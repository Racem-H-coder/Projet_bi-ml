"""Exporte les deux modèles des ateliers vers l'API et le site.

    collision_regression    collisions par heure, Royaume-Uni 2024   (Lab_regression_collisions.ipynb)
    france_classification   usager blessé ou indemne, France 2023    (Lab1_blesse_indemne.ipynb)

Usage : python -m pipelines.export_ateliers --sources <dossier des ateliers>
(ou variable d'environnement ATELIERS). Les sources ne sont que lues.

Le script réentraîne chaque champion avec les réglages et le découpage du notebook, s'arrête si les scores
s'écartent de ceux du notebook, puis écrit les artefacts et met à jour models.yaml, index.json et les
libellés français. `collision_regression` remplace l'ancien modèle « nombre de victimes par collision »
(R² 0,09) : à relancer après `build_registry`, qui le réécrirait.
"""

from __future__ import annotations

import argparse
import base64
import contextlib
import importlib.util
import io
import json
import os
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import sklearn
import yaml
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    balanced_accuracy_score,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    root_mean_squared_error,
)
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import MinMaxScaler
from xgboost import XGBClassifier, XGBRegressor

from pipelines.build_codebook import DOSSIER_I18N, DOSSIER_TRADUCTIONS, typographier
from pipelines.common import RACINE, ecrire_json, lire_json, sortie

SCRIPT = "pipelines/export_ateliers.py"
GRAINE = 42
N_LIGNES = 20
FERIES_2024 = ("01-01", "03-29", "04-01", "05-06", "05-27", "08-26", "12-25", "12-26")
JOURS_EN = ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")


def charger_adaptateurs() -> Any:
    spec = importlib.util.spec_from_file_location("vigie_adapters", RACINE / "api" / "app" / "adapters.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ADAPTATEURS = charger_adaptateurs()


def verifier(nom: str, obtenu: float, notebook: float, tolerance: float) -> None:
    if abs(obtenu - notebook) > tolerance:
        raise SystemExit(f"ÉCHEC {nom} : {obtenu:.4f} obtenu, {notebook:.4f} dans le notebook (tolérance {tolerance}).")
    print(f"  {nom} : {obtenu:.4f} (notebook {notebook:.4f})")


# ---------------------------------------------------------------------------------------------------------
# Fiche, échantillon, importance : même format que les autres modèles
# ---------------------------------------------------------------------------------------------------------


def entree_nombre(nom: str, s: pd.Series, **extra: Any) -> dict[str, Any]:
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


def entree_categorie(nom: str, s: pd.Series, libelles: dict[str, str] | None = None, defaut: str | None = None, **extra: Any) -> dict[str, Any]:
    comptes = s.astype(str).value_counts()
    valeurs = [
        {"value": str(v), "label": (libelles or {}).get(str(v)), "count": int(n), "freq": int(n) / len(s)}
        for v, n in comptes.items()
    ]
    return {"name": nom, "type": "category", "default": defaut or str(comptes.index[0]), "values": valeurs, **extra}


def figures_du_notebook(notebook: Path, identifiant: str, cellules: dict[int, str]) -> list[str]:
    """Copie les figures enregistrées dans les sorties du notebook."""
    nb = json.loads(notebook.read_text(encoding="utf-8"))
    dossier = sortie("web_figures") / "modeles" / identifiant
    dossier.mkdir(parents=True, exist_ok=True)
    for ancienne in dossier.glob("*.png"):
        ancienne.unlink()
    for i, nom in cellules.items():
        png = next(o["data"]["image/png"] for o in nb["cells"][i]["outputs"] if "image/png" in o.get("data", {}))
        (dossier / nom).write_bytes(base64.b64decode("".join(png)))
    return list(cellules.values())


def importance_permutation(entrees: pd.DataFrame, score: Any, repetitions: int = 5) -> pd.DataFrame:
    """Perte de score quand les valeurs d'une entrée sont mélangées (calculée sur les entrées, avant l'adaptateur)."""
    alea = np.random.default_rng(GRAINE)
    reference = score(entrees)
    lignes = []
    for nom in entrees.columns:
        pertes = []
        for _ in range(repetitions):
            melange = entrees.copy()
            melange[nom] = alea.permutation(melange[nom].to_numpy())
            pertes.append(reference - score(melange))
        lignes.append({"variable": nom, "importance": float(np.mean(pertes)), "ecart_type": float(np.std(pertes))})
    return pd.DataFrame(lignes).sort_values("importance", ascending=False)


def ecrire_modele(
    carte: dict[str, Any], modele: Any, metriques: pd.DataFrame, importance: pd.DataFrame, test: pd.DataFrame, reel: pd.Series
) -> None:
    identifiant = carte["id"]
    dossier = sortie("api_artifacts") / identifiant
    dossier.mkdir(parents=True, exist_ok=True)
    joblib.dump(modele, dossier / "model.joblib", compress=3)
    metriques.to_csv(dossier / "metrics.csv", index=False, encoding="utf-8", lineterminator="\n")
    importance.to_csv(dossier / "feature_importance.csv", index=False, encoding="utf-8", lineterminator="\n")
    ecrire_json(dossier / "model_card.json", carte, compact=False)

    tirage = test.sample(n=N_LIGNES, random_state=GRAINE)
    x = ADAPTATEURS.ADAPTERS[carte["adapter"]](tirage)
    if carte["task"] == "regression":
        attendu = pd.DataFrame({"y_pred": np.asarray(modele.predict(x), dtype=float)})
    else:
        p = np.asarray(modele.predict_proba(x), dtype=float)
        attendu = pd.DataFrame({"proba_0": p[:, 0], "proba_1": p[:, 1], "y_pred": (p[:, 1] >= carte["decision_threshold"]).astype(int)})
    nombres = {e["name"] for e in carte["inputs"] if e["type"] == "number"}
    lignes = []
    for k, (i, ligne) in enumerate(tirage.iterrows()):
        lignes.append(
            {
                "ligne": int(i),
                "inputs": {n: (int(v) if n in nombres else str(v)) for n, v in ligne.items()},
                "attendu": {c: (int(v) if c == "y_pred" and carte["task"] == "classification" else float(v)) for c, v in attendu.iloc[k].items()},
                "reel": int(reel.loc[i]),
                "hors_fiche": [],
            }
        )
    ecrire_json(
        dossier / "echantillon_test.json",
        {
            "meta": {"genere_le": datetime.now(UTC).isoformat(timespec="seconds"), "source": carte["provenance"]["notebook"], "script": SCRIPT},
            "id": identifiant,
            "graine": GRAINE,
            "colonnes_entree": [e["name"] for e in carte["inputs"]],
            "colonnes_prediction": list(attendu.columns),
            "lignes": lignes,
        },
        compact=False,
    )


def provenance(notebook: str, decoupage: str) -> dict[str, Any]:
    return {
        "notebook": notebook,
        "generated_by": SCRIPT,
        "sklearn": sklearn.__version__,
        "created_utc": datetime.now(UTC).isoformat(timespec="seconds"),
        "seed": GRAINE,
        "metrics_row": "XGBoost",
        "split": decoupage,
    }


def fichiers(figures: list[str]) -> dict[str, Any]:
    return {
        "model": "model.joblib",
        "metrics": "metrics.csv",
        "predictions": "calculées par le script d'export",
        "importance": "feature_importance.csv",
        "figures": figures,
        "sample": "echantillon_test.json",
    }


# ---------------------------------------------------------------------------------------------------------
# 1. Collisions par heure, Royaume-Uni 2024
# ---------------------------------------------------------------------------------------------------------


def exporter_collisions_par_heure(sources: Path) -> dict[str, Any]:
    print("collision_regression : collisions par heure")
    notebook = sources / "regression" / "Lab_regression_collisions.ipynb"
    brut = pd.read_csv(sources / "dft-road-casualty-statistics-collision-2024.csv", usecols=["date", "time"])
    brut["date"] = pd.to_datetime(brut["date"], dayfirst=True)
    brut["hour"] = brut["time"].str[:2].astype(int)
    grille = pd.MultiIndex.from_product([pd.date_range("2024-01-01", "2024-12-31"), range(24)], names=["date", "hour"])
    df = brut.groupby(["date", "hour"]).size().reindex(grille, fill_value=0).rename("collisions").reset_index()

    entrees = pd.DataFrame(
        {
            "hour": df["hour"].astype(str),
            "day_of_week": ((df["date"].dt.day_of_week + 1) % 7 + 1).astype(str),  # code DfT : 1 = dimanche
            "month": df["date"].dt.month.astype(str),
            "jour_ferie": df["date"].dt.strftime("%m-%d").isin(FERIES_2024).astype(int).astype(str),
        }
    )
    x, y = ADAPTATEURS.ADAPTERS["collision_regression"](entrees), df["collisions"]
    jours_train, _ = train_test_split(df["date"].unique(), test_size=0.2, random_state=GRAINE)
    train = df["date"].isin(jours_train)

    modele = XGBRegressor(max_depth=6, learning_rate=0.03, n_estimators=200, n_jobs=4).fit(x[train], y[train])
    foret = RandomForestRegressor(n_estimators=300, min_samples_leaf=20, n_jobs=4, random_state=0).fit(x[train], y[train])
    cle = ["hour", "dow_eff"]
    table = y[train].groupby([x.loc[train, c] for c in cle]).mean().rename("m").reset_index()
    predictions = {
        "Moyenne générale": np.full((~train).sum(), y[train].mean()),
        "Moyenne par heure et jour": x.loc[~train, cle].merge(table, on=cle, how="left")["m"].to_numpy(),
        "Random Forest": foret.predict(x[~train]),
        "XGBoost": np.asarray(modele.predict(x[~train]), dtype=float),
    }
    vrai = y[~train]
    scores = {
        nom: {"MAE": mean_absolute_error(vrai, p), "RMSE": root_mean_squared_error(vrai, p), "R²": r2_score(vrai, p)}
        for nom, p in predictions.items()
    }
    verifier("R² de test", scores["XGBoost"]["R²"], 0.764, 0.002)
    verifier("MAE de test", scores["XGBoost"]["MAE"], 2.962, 0.01)
    metriques = pd.DataFrame([{"Modèle": nom, "Jeu": "test", **s} for nom, s in scores.items()])

    def perte(e: pd.DataFrame) -> float:
        return -mean_absolute_error(vrai, modele.predict(ADAPTATEURS.ADAPTERS["collision_regression"](e)))

    carte = {
        "id": "collision_regression",
        "dataset": "collision",
        "task": "regression",
        "title": "Collisions attendues par heure · Royaume-Uni 2024",
        "target": {
            "name": "collisions_par_heure",
            "definition": "Nombre de collisions corporelles déclarées en une heure dans toute la Grande-Bretagne, d'après l'année 2024.",
            "classes": None,
            "count": True,
            "unit": "collisions/h",
        },
        "champion": "XGBoost",
        "selection_metric": "R²",
        "decision_threshold": None,
        "metrics_test": scores["XGBoost"],
        "baseline_test": scores["Moyenne générale"],
        "sizes": {"train": int(train.sum()), "validation": None, "test": int((~train).sum())},
        "inputs": [
            entree_categorie("hour", entrees.loc[train, "hour"], defaut="17"),
            entree_categorie(
                "day_of_week", entrees.loc[train, "day_of_week"], {str(i + 1): j for i, j in enumerate(JOURS_EN)}, defaut="6"
            ),
            entree_categorie("month", entrees.loc[train, "month"], defaut="10"),
            entree_categorie("jour_ferie", entrees.loc[train, "jour_ferie"], note="Un jour férié est traité comme un dimanche."),
        ],
        "excluded_features": {
            "weather_conditions": "la météo n'est connue que pour les heures où une collision a eu lieu",
            "collision_severity": "conséquence, connue après la collision",
        },
        "files": fichiers(
            figures_du_notebook(
                notebook,
                "collision_regression",
                {140: "1_comparaison_modeles.png", 137: "2_trois_jours_de_test.png", 12: "3_moyenne_par_heure_et_jour.png"},
            )
        ),
        "provenance": provenance(notebook.name, "par jour : 292 jours d'apprentissage, 74 jours de test"),
        "adapter": "collision_regression",
        "baseline_name": "Moyenne générale",
    }
    ecrire_modele(carte, modele, metriques, importance_permutation(entrees[~train], perte), entrees[~train], vrai)
    return carte


# ---------------------------------------------------------------------------------------------------------
# 2. Blessé ou indemne, France 2023 (BAAC)
# ---------------------------------------------------------------------------------------------------------


def exporter_blesse_indemne(sources: Path) -> dict[str, Any]:
    print("france_classification : blessé ou indemne")
    notebook = sources / "classification" / "Lab1_blesse_indemne.ipynb"
    preparation = "".join(json.loads(notebook.read_text(encoding="utf-8"))["cells"][5]["source"])
    espace: dict[str, Any] = {"os": os, "np": np, "pd": pd}
    with contextlib.chdir(notebook.parent), contextlib.redirect_stdout(io.StringIO()):
        exec(preparation, espace)  # cellule de préparation du notebook, exécutée telle quelle
    data, accident, heure = espace["data"], espace["accident"], espace["heure"]
    y = (espace["gravite"] != "Indemne").astype(int)

    # Le formulaire demande une heure entière : le modèle est entraîné sur l'heure entière, sans les minutes.
    entrees = data.drop(columns=["heure_sin", "heure_cos"]).copy()
    entrees.insert(3, "heure", np.floor(heure).astype(int).astype(str))
    x = ADAPTATEURS.ADAPTERS["france_classification"](entrees[list(ADAPTATEURS.FRANCE_ENTREES)])
    attendues = pd.get_dummies(data, dtype=int).columns
    if list(x.columns) != list(attendues):
        raise SystemExit("ÉCHEC : FRANCE_MODALITES (adapters.py) ne correspond plus aux colonnes du notebook.")

    a, b = next(GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=GRAINE).split(x, y, groups=accident))
    ytr, yte = y.iloc[a], y.iloc[b]
    modeles = {
        "Régression logistique": make_pipeline(MinMaxScaler(), LogisticRegression(max_iter=2000)),
        "Random Forest": RandomForestClassifier(n_estimators=300, max_depth=20, n_jobs=4, random_state=0),
        "XGBoost": XGBClassifier(objective="binary:logistic", max_depth=4, learning_rate=0.1, n_estimators=400, reg_alpha=10, n_jobs=4),
    }
    probabilites = {"Toujours « blessé »": np.ones(len(b))}
    for nom, m in modeles.items():
        probabilites[nom] = np.asarray(m.fit(x.iloc[a], ytr).predict_proba(x.iloc[b])[:, 1], dtype=float)
    scores = {}
    for nom, p in probabilites.items():
        q = (p >= 0.5).astype(int)
        scores[nom] = {
            "PR-AUC": average_precision_score(yte, p),
            "ROC-AUC": roc_auc_score(yte, p),
            "Accuracy": accuracy_score(yte, q),
            "Balanced accuracy": balanced_accuracy_score(yte, q),
            "Precision (classe 1)": precision_score(yte, q),
            "Recall (classe 1)": recall_score(yte, q),
            "F1 (classe 1)": f1_score(yte, q),
        }
    verifier("AUC de test", scores["XGBoost"]["ROC-AUC"], 0.915, 0.003)
    verifier("Accuracy de test", scores["XGBoost"]["Accuracy"], 0.832, 0.004)
    verifier("Rappel de test", scores["XGBoost"]["Recall (classe 1)"], 0.887, 0.006)
    metriques = pd.DataFrame([{"Modèle": nom, "Jeu": "test", **s} for nom, s in scores.items()])
    modele = modeles["XGBoost"]
    test = entrees.iloc[b][list(ADAPTATEURS.FRANCE_ENTREES)]

    def precision_moyenne(e: pd.DataFrame) -> float:
        return average_precision_score(yte, modele.predict_proba(ADAPTATEURS.ADAPTERS["france_classification"](e))[:, 1])

    train = entrees.iloc[a]
    inputs = [
        entree_nombre("age", train["age"], unit="ans", note="Âge plafonné à 90 ans."),
        entree_nombre("vma", train["vma"], unit="km/h"),
        entree_nombre("nb_vehicules", train["nb_vehicules"], note="4 = quatre véhicules ou plus."),
        entree_categorie("heure", train["heure"]),
        *(entree_categorie(v, train[v]) for v in ADAPTATEURS.FRANCE_MODALITES),
    ]
    carte = {
        "id": "france_classification",
        "dataset": "france",
        "task": "classification",
        "title": "Usager blessé ou indemne · France 2023",
        "target": {
            "name": "usager_blesse",
            "definition": (
                "La personne impliquée est-elle blessée (blessé léger, hospitalisé ou tué) ou indemne ? Le fichier BAAC ne contient que "
                "des accidents ayant fait au moins un blessé : la probabilité vaut pour ces accidents, pas pour tout accrochage."
            ),
            "classes": {"0": "Indemne", "1": "Blessé"},
            "count": False,
        },
        "champion": "XGBoost",
        "selection_metric": "ROC-AUC",
        "decision_threshold": 0.5,
        "metrics_test": scores["XGBoost"],
        "baseline_test": scores["Toujours « blessé »"],
        "sizes": {"train": len(a), "validation": None, "test": len(b)},
        "inputs": inputs,
        "excluded_features": {
            "département": "la qualification « blessé hospitalisé » dépend des pratiques de saisie locales (notice ONISR)",
            "position du piéton": "le code saisi reflète la façon de remplir la fiche, pas l'accident",
        },
        "files": fichiers(
            figures_du_notebook(
                notebook,
                "france_classification",
                {82: "1_comparaison_modeles.png", 78: "2_importance_variables.png", 32: "3_coefficients_regression_logistique.png"},
            )
        ),
        "provenance": provenance(notebook.name, "par accident : aucun accident commun aux deux jeux (80 % / 20 %)"),
        "adapter": "france_classification",
        "baseline_name": "Toujours « blessé »",
    }
    ecrire_modele(carte, modele, metriques, importance_permutation(test, precision_moyenne, 3), test, yte)
    return carte


# ---------------------------------------------------------------------------------------------------------
# Registre, index du site, libellés
# ---------------------------------------------------------------------------------------------------------


def inserer(liste: list[dict[str, Any]], element: dict[str, Any]) -> list[dict[str, Any]]:
    """Remplace l'élément de même id, sinon l'ajoute à la fin."""
    if any(m["id"] == element["id"] for m in liste):
        return [element if m["id"] == element["id"] else m for m in liste]
    return [*liste, element]


def mettre_a_jour_registre(cartes: list[dict[str, Any]]) -> None:
    chemin = sortie("api_registry") / "models.yaml"
    entete = "".join(ligne for ligne in chemin.read_text(encoding="utf-8").splitlines(keepends=True) if ligne.startswith("#"))
    modeles = yaml.safe_load(chemin.read_text(encoding="utf-8"))["models"]
    index = lire_json(sortie("web_data") / "modeles" / "index.json")
    for c in cartes:
        i = c["id"]
        modeles = inserer(
            modeles,
            {"id": i, "dataset": c["dataset"], "task": c["task"], "artifacts": f"artifacts/{i}", "adapter": c["adapter"], "origin": "atelier"},
        )
        nom = "MAE" if c["task"] == "regression" else "PR-AUC"
        index["modeles"] = inserer(
            index["modeles"],
            {
                **{k: c[k] for k in ("id", "dataset", "task", "title", "champion", "selection_metric")},
                "metrique_principale": {
                    "nom": nom,
                    "valeur": c["metrics_test"][nom],
                    "baseline": c["baseline_test"][nom],
                    "baseline_source": c["baseline_name"],
                },
                **{k: c[k] for k in ("metrics_test", "baseline_test")},
                "n_inputs": len(c["inputs"]),
                "decision_threshold": c["decision_threshold"],
                "origin": "atelier",
                "target": c["target"],
                "sizes": c["sizes"],
                "figures": c["files"]["figures"],
            },
        )
    entete = entete.replace("Registre des 12 modèles supervisés — généré par pipelines/build_registry.py,", "Registre des modèles supervisés — généré par pipelines/build_registry.py puis pipelines/export_ateliers.py,")
    with chemin.open("w", encoding="utf-8", newline="\n") as f:
        f.write(entete)
        yaml.safe_dump({"models": modeles}, f, allow_unicode=True, sort_keys=False)
    index["meta"]["genere_le"] = datetime.now(UTC).isoformat(timespec="seconds")
    if SCRIPT not in index["meta"]["script"]:
        index["meta"]["script"] += f" puis {SCRIPT}"
    ecrire_json(sortie("web_data") / "modeles" / "index.json", index, compact=False)


def mettre_a_jour_libelles(cartes: list[dict[str, Any]]) -> None:
    """Reporte les libellés de `pipelines/traductions/` dans les deux JSON du site (sans les sources DfT)."""
    tv = lire_json(DOSSIER_TRADUCTIONS / "variables.json")
    hors_dft = lire_json(DOSSIER_TRADUCTIONS / "valeurs_hors_dft.json")["variables"]
    variables = lire_json(DOSSIER_I18N / "variables_fr.json")
    libelles = lire_json(DOSSIER_I18N / "libelles_fr.json")
    for c in cartes:
        noms = [e["name"] for e in c["inputs"]]
        categories = [e["name"] for e in c["inputs"] if e["type"] == "category"]
        for nom in noms:
            if nom not in variables["variables"]:
                v = tv["variables"][nom]
                variables["variables"][nom] = {**v, "label": typographier(v["label"]), "aide": typographier(v["aide"])}
        for entree in c["inputs"]:
            if entree["type"] != "category":
                continue
            nom = entree["name"]
            if nom in hors_dft:
                libelles["variables"][nom] = {k: {"fr": typographier(fr), "en": k} for k, fr in hors_dft[nom].items()}
            manquantes = {v["value"] for v in entree["values"]} - set(libelles["variables"].get(nom, {}))
            if manquantes:
                raise SystemExit(f"ÉCHEC : {nom}, valeurs sans traduction : {sorted(manquantes)}")
        cible = tv["cibles"][c["target"]["name"]]
        variables["cibles"][c["target"]["name"]] = {**cible, "label": typographier(cible["label"]), "aide": typographier(cible["aide"])}
        variables["meta"]["entrees_par_modele"][c["id"]] = noms
        libelles["meta"]["variables_par_modele"][c["id"]] = categories
        libelles["meta"]["variables_formulaires"] = sorted({*libelles["meta"]["variables_formulaires"], *categories})
    variables["cibles"] = {k: v for k, v in variables["cibles"].items() if k in tv["cibles"]}
    variables["datasets"] = tv["datasets"]
    variables["meta"]["nb_variables"] = len(variables["variables"])
    unites = variables["meta"]["unites"]
    variables["meta"]["unites"] = [*unites, *(u for u in ("collisions/h",) if u not in unites)]
    libelles["meta"]["nb_variables"] = len(libelles["variables"])
    libelles["meta"]["nb_valeurs"] = sum(len(v) for v in libelles["variables"].values())
    ecrire_json(DOSSIER_I18N / "variables_fr.json", variables, compact=False)
    ecrire_json(DOSSIER_I18N / "libelles_fr.json", libelles, compact=False)


def main() -> int:
    analyseur = argparse.ArgumentParser(description="Exporte les deux modèles des ateliers.")
    analyseur.add_argument("--sources", default=os.environ.get("ATELIERS"), help="dossier qui contient regression/ et classification/")
    sources = analyseur.parse_args().sources
    if not sources or not Path(sources).is_dir():
        print("ÉCHEC : indiquer le dossier des ateliers avec --sources ou la variable ATELIERS.", file=sys.stderr)
        return 1
    dossier = Path(sources).resolve()
    cartes = [exporter_collisions_par_heure(dossier), exporter_blesse_indemne(dossier)]
    mettre_a_jour_registre(cartes)
    mettre_a_jour_libelles(cartes)
    print("Artefacts, registre, index et libellés à jour.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
