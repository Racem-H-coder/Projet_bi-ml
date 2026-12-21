"""Export du clustering pour le site : ``web/public/data/clusters/<dataset>.json`` (6 datasets) + ``index.json``.

Trois origines possibles pour les chiffres d'un couple dataset × algorithme (champ ``provenance``) :

* ``export d'origine`` : fichiers écrits par les notebooks de l'équipe (Chicago, Metro : les trois
  algorithmes ; K-Means de collision, casualty, vehicle) ;
* ``ré-exécution sur copie`` : notebook d'origine ré-exécuté à l'identique sur une copie
  (``pipelines/run_notebooks_clusters.py``) pour les neuf couples sans export ;
* ``sorties enregistrées du notebook`` : repli si la ré-exécution échoue (figures et effectifs relus dans
  les sorties enregistrées du notebook d'origine).

Règles : aucun chiffre inventé (une métrique absente vaut ``null``), sources en lecture seule, nuage de
points limité à ``clusters.points_max`` points (3 composantes PCA + étiquette).

Usage : ``python -m pipelines.export_clusters [--forcer-reexecution] [--sans-reexecution]``
"""

from __future__ import annotations

import argparse
import json
import math
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.metrics import calinski_harabasz_score, davies_bouldin_score, silhouette_score
from sklearn.preprocessing import StandardScaler

from pipelines import run_notebooks_clusters as reexec
from pipelines.common import CONFIG, RACINE, ecrire_json, lire_json, sortie, source

SCRIPT = "pipelines/export_clusters.py"
ALGOS = ("kmeans", "dbscan", "gmm")
NOMS_ALGOS = {"kmeans": "K-Means", "dbscan": "DBSCAN", "gmm": "GMM"}
DATASETS = ("collision", "vehicle", "driver", "casualty", "chicago", "metro")
DATASETS_UK = ("collision", "vehicle", "driver", "casualty")
POINTS_MAX = int(CONFIG["clusters"]["points_max"])
GRAINE = int(CONFIG["clusters"]["graine"])
RAPPEL_CIBLE = "Le clustering n'utilise pas la cible ; les taux par cluster sont calculés après coup."

# Pour imposer un algorithme retenu (ex. {"metro": "kmeans"}) ; vide = règle de sélection ci-dessous.
ALGO_IMPOSE: dict[str, str] = {}
SEUIL_PARTITION_TRIVIALE = 0.90

REGLE_SELECTION = (
    "1) Algorithme explicitement recommandé par un notebook ou un summary.json de l'équipe : aucun cas "
    "(les 18 notebooks et les résumés comparent sans désigner de vainqueur). "
    "2) Sinon, parmi les algorithmes dont l'équipe a calculé les métriques de qualité : meilleur score "
    "silhouette × couverture — l'heuristique que l'équipe utilise elle-même pour régler DBSCAN "
    "(clustering_summary.json › dbscan_choice) — en écartant les partitions quasi triviales "
    f"(plus de {SEUIL_PARTITION_TRIVIALE * 100:.0f} % des points classés dans un seul cluster). "
    "3) Si un seul algorithme au plus dispose de métriques calculées par l'équipe : K-Means, seul notebook "
    "à justifier le nombre de clusters et à confronter les groupes à la cible."
)

TITRES = {
    "collision": "Collisions — Royaume-Uni",
    "vehicle": "Véhicules — Royaume-Uni",
    "driver": "Conducteurs — Royaume-Uni",
    "casualty": "Victimes — Royaume-Uni",
    "chicago": "Chicago — accidents 2024",
    "metro": "Metro I-94 — trafic horaire 2012-2018",
}

# Cible de chaque dataset : jamais utilisée pour former les clusters, seulement décrite après coup.
CIBLES: dict[str, dict[str, Any]] = {
    "collision": {
        "nom": "severe_collision",
        "libelle": "Collisions graves",
        "nature": "taux",
        "unite": "%",
        "formule": "de collisions graves",
    },
    "vehicle": {
        "nom": "is_leaving_carriageway",
        "libelle": "Sorties de chaussée",
        "nature": "taux",
        "unite": "%",
        "formule": "de sorties de chaussée",
    },
    "driver": {
        "nom": "is_young_driver",
        "libelle": "Jeunes conducteurs (moins de 25 ans)",
        "nature": "taux",
        "unite": "%",
        "formule": "de jeunes conducteurs (moins de 25 ans)",
    },
    "casualty": {
        "nom": "ksi",
        "libelle": "Tués ou blessés graves (KSI)",
        "nature": "taux",
        "unite": "%",
        "formule": "de tués ou blessés graves",
    },
    "chicago": {
        "nom": "target_classification",
        "libelle": "Accidents avec blessés",
        "nature": "taux",
        "unite": "%",
        "formule": "d'accidents avec blessés",
    },
    "metro": {
        "nom": "target_regression",
        "libelle": "Volume de trafic horaire moyen",
        "nature": "moyenne",
        "unite": "véh./h",
        "formule": "véhicules/h en moyenne",
    },
}
# Modalité « positive » des tableaux croisés (pd.crosstab) des notebooks ré-exécutés
MODALITE_POSITIVE = {"casualty": "KSI (Grave/Tué)", "collision": "Sévère", "driver": "Jeune conducteur (<25)"}

LIBELLES_VARIABLES: dict[str, str] = {
    # Chicago / Metro (profils d'origine)
    "hour": "Heure moyenne",
    "weekday": "Jour de semaine moyen (0 à 6)",
    "month": "Mois moyen",
    "posted_speed_limit": "Limite de vitesse moyenne (mph)",
    "num_units": "Nombre moyen d'unités impliquées",
    "target_regression_mean": "Moyenne de la cible de régression",
    "injury_rate_pct": "Accidents avec blessés (%)",
    "weather_condition_mode": "Météo dominante",
    "lighting_condition_mode": "Éclairage dominant",
    "roadway_surface_cond_mode": "État de chaussée dominant",
    "temp_c": "Température moyenne (°C)",
    "rain_1h": "Pluie moyenne (mm/h)",
    "clouds_all": "Nébulosité moyenne (%)",
    "weather_main_mode": "Météo dominante",
    "holiday_mode": "Jour férié le plus fréquent",
    # K-Means UK (noms de colonnes d'origine des profils exportés)
    "Âge_Victime_Norm": "Âge de la victime (normalisé 0–1)",
    "Type_Usager_Norm": "Type d'usager (code normalisé 0–1)",
    "Localisation_Piéton_Norm": "Localisation du piéton (code normalisé 0–1)",
    "Mouvement_Piéton_Norm": "Mouvement du piéton (code normalisé 0–1)",
    "Taux_Passager": "Part de passagers",
    "Taux_Piéton": "Part de piétons",
    "Taux_KSI": "Part de tués ou blessés graves",
    "Vitesse_Max_Norm": "Limite de vitesse (normalisée 0–1)",
    "Heure_Norm": "Heure de la collision (normalisée 0–1)",
    "Nb_Véhicules_Norm": "Nombre de véhicules (normalisé 0–1)",
    "Nb_Victimes_Norm": "Nombre de victimes (normalisé 0–1)",
    "Conditions_Lumière_Norm": "Conditions de lumière (code normalisé 0–1)",
    "Taux_Collision_Grave": "Part de collisions graves",
    "Âge_Conducteur_Norm": "Âge du conducteur (normalisé 0–1)",
    "Âge_Véhicule_Norm": "Âge du véhicule (normalisé 0–1)",
    "Cylindrée_Norm": "Cylindrée (normalisée 0–1)",
    "Taux_Dérapage": "Dérapage ou retournement (indice 0–1)",
    "Taux_Sortie_Voie": "Part de sorties de chaussée",
    # Variables préparées UK (normalisées 0–1 par MinMaxScaler dans les notebooks de préparation)
    "collision_year": "année de la collision",
    "age_of_driver": "âge du conducteur",
    "age_band_of_driver": "tranche d'âge du conducteur",
    "driver_imd_decile": "décile de défavorisation du conducteur",
    "age_of_casualty": "âge de la victime",
    "age_band_of_casualty": "tranche d'âge de la victime",
    "casualty_imd_decile": "décile de défavorisation de la victime",
    "pedestrian_location": "localisation du piéton (code)",
    "casualty_type": "type d'usager (code)",
    "speed_limit": "limite de vitesse",
    "number_of_vehicles": "nombre de véhicules",
    "number_of_casualties": "nombre de victimes",
    "collision_hour": "heure de la collision",
    "day_of_week": "jour de la semaine",
    "light_conditions": "conditions de lumière (code)",
    "weather_conditions": "conditions météo (code)",
    "road_surface_conditions": "état de la chaussée (code)",
    "vehicle_type": "type de véhicule (code)",
    "towing_and_articulation": "remorquage / articulation (code)",
    "vehicle_manoeuvre": "manœuvre du véhicule (code)",
    "vehicle_direction_from": "direction de provenance (code)",
    "vehicle_direction_to": "direction de destination (code)",
    "vehicle_location_restricted_lane": "position sur voie réservée (code)",
    "junction_location": "position par rapport à l'intersection (code)",
    "skidding_and_overturning": "dérapage ou retournement (code)",
    "hit_object_in_carriageway": "objet heurté sur la chaussée (code)",
    "hit_object_off_carriageway": "objet heurté hors chaussée (code)",
    "first_point_of_impact": "premier point d'impact (code)",
    "vehicle_left_hand_drive": "conduite à gauche (code)",
    "engine_capacity_cc": "cylindrée",
    "age_of_vehicle": "âge du véhicule",
}
# Indicatrices (one-hot) : la moyenne par cluster est une proportion. Libellés traduits de CODES_DFT.csv.
INDICATRICES: dict[str, str] = {
    "sex_of_driver_2.0": "conductrices",
    "sex_of_driver_3.0": "sexe du conducteur non renseigné",
    "journey_purpose_of_driver_2.0": "trajets domicile-travail",
    "journey_purpose_of_driver_6.0": "motif de trajet non renseigné",
    "journey_purpose_of_driver_7.0": "trajets scolaires ou d'accompagnement scolaire",
    "journey_purpose_of_driver_8.0": "véhicules d'urgence en intervention",
    "journey_purpose_of_driver_9.0": "trajets personnels ou de loisirs",
    "sex_of_casualty_2.0": "victimes de sexe féminin",
    "casualty_class_2": "passagers",
    "casualty_class_3": "piétons",
    "propulsion_code_2.0": "motorisation diesel",
    "propulsion_code_3.0": "motorisation électrique",
    "propulsion_code_5.0": "motorisation gaz",
    "propulsion_code_6.0": "motorisation essence/GPL",
    "propulsion_code_7.0": "motorisation gaz bicarburation",
    "propulsion_code_8.0": "motorisation hybride électrique",
    "propulsion_code_9.0": "motorisation gaz-diesel",
    "propulsion_code_12.0": "motorisation électrique-diesel",
}
METEO_CHICAGO = {
    "CLEAR": "Temps clair",
    "RAIN": "Pluie",
    "SNOW": "Neige",
    "CLOUDY/OVERCAST": "Ciel couvert",
    "INCONNU": "Météo non renseignée",
    "AUTRE_RARE": "Météo rare",
}
ECLAIRAGE_CHICAGO = {
    "DAYLIGHT": "de jour",
    "DARKNESS": "de nuit sans éclairage",
    "DARKNESS, LIGHTED ROAD": "de nuit sur voie éclairée",
    "DAWN": "à l'aube",
    "DUSK": "au crépuscule",
    "INCONNU": "éclairage non renseigné",
}
CHAUSSEE_CHICAGO = {
    "DRY": "chaussée sèche",
    "WET": "chaussée mouillée",
    "SNOW OR SLUSH": "chaussée enneigée",
    "INCONNU": "état de chaussée non renseigné",
    "AUTRE_RARE": "état de chaussée rare",
}
METEO_METRO = {
    "Clear": "Ciel dégagé",
    "Clouds": "Nuages",
    "Rain": "Pluie",
    "Snow": "Neige",
    "Mist": "Brume",
    "Haze": "Brume sèche",
    "Drizzle": "Bruine",
    "Thunderstorm": "Orage",
    "Fog": "Brouillard",
    "AUTRE_RARE": "Météo rare",
}
TITRES_FIGURES = {
    "exploration_variables": "Exploration des variables : boîtes à moustaches et corrélations",
    "scatter_matrix": "Matrice de nuages de points sur les premières composantes principales",
    "kmeans_coude_silhouette": "Méthode du coude et score de silhouette selon k",
    "kmeans_clusters_2d": "Projection ACP 2D des clusters K-Means et de leurs centroïdes",
    "dbscan_k_distances": "Graphe des k-distances : choix d'epsilon",
    "dbscan_clusters": "Projection ACP 2D des clusters DBSCAN (bruit compris)",
    "gmm_bic_aic": "Critères BIC et AIC selon le nombre de composantes",
    "gmm_clusters": "Projection ACP 2D des composantes du mélange gaussien",
    "dendrogramme": "Dendrogramme de la classification ascendante hiérarchique (Ward)",
    "k_distances": "Graphe des k-distances : choix d'epsilon",
    "bic_aic": "Critères BIC et AIC selon le nombre de composantes",
    "boxplots_variables": "Boîtes à moustaches des variables standardisées",
    "matrice_correlation": "Matrice de corrélation des variables",
    "coude": "Méthode du coude (inertie intra-cluster)",
    "heatmap_profils": "Carte de chaleur des profils moyens par cluster",
    "repartition_cible": "Répartition de la cible par cluster",
}


# --------------------------------------------------------------------------------------------------
# Utilitaires
# --------------------------------------------------------------------------------------------------
def _rel(chemin: Path) -> str:
    """Chemin lisible et relatif : ``ML_ALL/…``, ``ML_NEW/…`` ou relatif à la racine du projet."""
    chemin = Path(chemin)
    for nom in ("ml_all", "ml_new", "data_dw"):
        try:
            return f"{nom.upper()}/" + chemin.relative_to(source(nom)).as_posix()
        except ValueError:
            continue
    try:
        return chemin.relative_to(RACINE).as_posix()
    except ValueError:
        return chemin.name


def _fr(x: float, dec: int = 1) -> str:
    """Nombre au format français (virgule décimale, espace fine insécable, vrai signe moins)."""
    s = f"{abs(x):,.{dec}f}".replace(",", "\u202f").replace(".", ",")
    return ("\u2212" if x < 0 and float(f"{x:.{dec}f}") != 0 else "") + s


def _num(x: Any, dec: int | None = None) -> Any:
    """Convertit en type natif ; NaN -> None ; arrondi facultatif ; -0.0 -> 0.0."""
    if x is None:
        return None
    if isinstance(x, (np.generic,)):
        x = x.item()
    if isinstance(x, float):
        if math.isnan(x) or math.isinf(x):
            return None
        if dec is not None:
            x = round(x, dec)
        return x + 0.0
    return x


def _lignes(chemin: Path) -> list[dict[str, Any]]:
    """Lignes d'un CSV, clés d'origine conservées, NaN -> None."""
    df = pd.read_csv(chemin)
    return [{k: _num(v) for k, v in ligne.items()} for ligne in df.to_dict(orient="records")]


def _majuscule(s: str) -> str:
    return s[:1].upper() + s[1:]


def _echantillon_stratifie(strates: np.ndarray, n_max: int, graine: int) -> np.ndarray:
    """Indices (triés) d'un échantillon de n_max lignes, à allocation proportionnelle par strate."""
    n = len(strates)
    if n <= n_max:
        return np.arange(n)
    rng = np.random.default_rng(graine)
    valeurs, inverse, effectifs = np.unique(strates, return_inverse=True, return_counts=True)
    quotas = effectifs * n_max / n
    alloues = np.floor(quotas).astype(int)
    reste = n_max - int(alloues.sum())
    for i in np.argsort(-(quotas - alloues), kind="stable")[:reste]:
        alloues[i] += 1
    choisis: list[np.ndarray] = []
    for i in range(len(valeurs)):
        membres = np.flatnonzero(inverse == i)
        choisis.append(rng.choice(membres, size=int(alloues[i]), replace=False))
    return np.sort(np.concatenate(choisis))


def _points(
    coords: np.ndarray, etiquettes: np.ndarray, variance: list[float] | None, note: str, src: str, n_source: int
) -> dict[str, Any]:
    valeurs = [
        [round(float(x), 3) + 0.0, round(float(y), 3) + 0.0, round(float(z), 3) + 0.0, int(c)]
        for (x, y, z), c in zip(coords, etiquettes, strict=True)
    ]
    return {
        "n": len(valeurs),
        "n_source": int(n_source),
        "colonnes": ["pc1", "pc2", "pc3", "cluster"],
        "valeurs": valeurs,
        "variance_expliquee_pct": None if variance is None else [round(float(v), 2) for v in variance],
        "source": src,
        "note": note,
    }


def _copier_figures(ds: str, algo: str, figures: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Copie les PNG dans web/public/figures/<ds>/<algo>/ et renvoie les entrées du JSON."""
    dossier = sortie("web_figures") / ds / algo
    if dossier.exists():
        shutil.rmtree(dossier)
    dossier.mkdir(parents=True, exist_ok=True)
    entrees = []
    for fig in figures:
        origine: Path = fig["chemin"]
        nom = fig.get("nom", origine.name)
        shutil.copyfile(origine, dossier / nom)
        entree = {"fichier": f"/figures/{ds}/{algo}/{nom}", "titre": fig["titre"], "source": _rel(origine)}
        if fig.get("note"):
            entree["note"] = fig["note"]
        entrees.append(entree)
    return entrees


def _lire_notebook(chemin: Path) -> dict[str, Any]:
    return json.loads(chemin.read_text(encoding="utf-8"))


def _sorties_texte(cellule: dict[str, Any]) -> str:
    morceaux = []
    for s in cellule.get("outputs", []):
        if s.get("output_type") == "stream":
            t = s.get("text", "")
            morceaux.append("".join(t) if isinstance(t, list) else t)
    return "".join(morceaux)


def _citations(chemin: Path, motifs: list[str], *, markdown: bool = False) -> list[dict[str, Any]]:
    """Lignes d'un notebook (sorties enregistrées ou markdown) contenant un des motifs, avec leur cellule."""
    nb = _lire_notebook(chemin)
    trouvees = []
    for i, cellule in enumerate(nb["cells"]):
        if markdown != (cellule["cell_type"] == "markdown"):
            continue
        src = cellule["source"]
        texte = ("".join(src) if isinstance(src, list) else src) if markdown else _sorties_texte(cellule)
        for ligne in texte.splitlines():
            if any(re.search(m, ligne) for m in motifs):
                propre = re.sub(r"[*$`]", "", ligne)
                propre = re.sub(r"^[^\w«(]+", "", propre).strip()
                trouvees.append({"source": _rel(chemin), "cellule": i, "texte": propre})
    return trouvees


# --------------------------------------------------------------------------------------------------
# Phrases « métier » : construites uniquement à partir des valeurs du profil
# --------------------------------------------------------------------------------------------------
def _fin_cible(ds: str, taux: float | None, moyenne: float | None) -> str:
    cible = CIBLES[ds]
    if cible["nature"] == "moyenne":
        return "" if moyenne is None else f" : {_fr(moyenne, 0)} {cible['formule']}"
    return "" if taux is None else f" : {_fr(taux, 1)} % {cible['formule']}"


def _resume_chicago(v: dict[str, Any], taux: float | None) -> str:
    meteo = METEO_CHICAGO.get(v["weather_condition_mode"], str(v["weather_condition_mode"]).capitalize())
    chaussee = CHAUSSEE_CHICAGO.get(v["roadway_surface_cond_mode"], str(v["roadway_surface_cond_mode"]).lower())
    lumiere = ECLAIRAGE_CHICAGO.get(v["lighting_condition_mode"], str(v["lighting_condition_mode"]).lower())
    modes = {v["weather_condition_mode"], v["roadway_surface_cond_mode"], v["lighting_condition_mode"]}
    tete = "Conditions non renseignées (météo, chaussée, éclairage)" if modes == {"INCONNU"} else (
        f"{meteo}, {chaussee}, {lumiere}"
    )
    contexte = f"heure moyenne {_fr(v['hour'], 1)} h, limite moyenne {_fr(v['posted_speed_limit'], 1)} mph"
    return f"{tete} — {contexte}{_fin_cible('chicago', taux, None)}"


def _resume_metro(v: dict[str, Any], moyenne: float | None) -> str:
    meteo = METEO_METRO.get(v["weather_main_mode"], str(v["weather_main_mode"]))
    morceaux = [f"{_fr(v['temp_c'], 1)} °C", f"nébulosité {_fr(v['clouds_all'], 0)} %"]
    if v.get("rain_1h") is not None and v["rain_1h"] >= 0.05:
        morceaux.append(f"pluie {_fr(v['rain_1h'], 2)} mm/h")
    morceaux.append(f"heure moyenne {_fr(v['hour'], 1)} h")
    return f"{meteo}, {', '.join(morceaux)}{_fin_cible('metro', None, moyenne)}"


def _resume_casualty_kmeans(v: dict[str, Any], taux: float | None) -> str:
    passagers, pietons = float(v["Taux_Passager"]), float(v["Taux_Piéton"])
    conducteurs = max(0.0, 1.0 - passagers - pietons)  # casualty_class 1 (Driver or rider) = modalité de référence
    classes = sorted(
        [("conducteurs ou pilotes", conducteurs), ("passagers", passagers), ("piétons", pietons)],
        key=lambda c: -c[1],
    )
    tete = ", ".join(f"{nom} {_fr(part * 100, 1)} %" for nom, part in classes if part >= 0.05)
    age = f"âge normalisé {_fr(v['Âge_Victime_Norm'], 2)} (échelle 0–1)"
    return f"{_majuscule(tete)} ; {age}{_fin_cible('casualty', taux, None)}"


def _resume_collision_kmeans(v: dict[str, Any], taux: float | None, decodage: dict[str, Any]) -> str:
    if decodage.get("speed_limit") and decodage.get("collision_hour"):
        a, b = decodage["speed_limit"]
        vitesse = f"limite de vitesse moyenne ≈ {_fr(a + b * v['Vitesse_Max_Norm'], 0)} mph"
        a, b = decodage["collision_hour"]
        heure = f"heure moyenne ≈ {_fr(a + b * v['Heure_Norm'], 1)} h"
    else:
        vitesse = f"limite de vitesse normalisée {_fr(v['Vitesse_Max_Norm'], 2)} (échelle 0–1)"
        heure = f"heure normalisée {_fr(v['Heure_Norm'], 2)}"
    return f"{_majuscule(vitesse)}, {heure}{_fin_cible('collision', taux, None)}"


def _resume_vehicle_kmeans(v: dict[str, Any], taux: float | None) -> str:
    tete = (
        f"Indice de dérapage ou retournement {_fr(v['Taux_Dérapage'], 2)} (échelle 0–1), "
        f"âge du véhicule normalisé {_fr(v['Âge_Véhicule_Norm'], 2)}"
    )
    return f"{tete}{_fin_cible('vehicle', taux, None)}"


def _resume_generique(
    ds: str,
    cluster: int,
    v: dict[str, Any],
    taux: float | None,
    moyennes: dict[str, float],
    decodage: dict[str, Any],
) -> str:
    """Profils des notebooks ré-exécutés : indicatrices dominantes + variable la plus distinctive."""
    morceaux: list[str] = []
    dominantes = sorted(
        ((float(v[c]), lib) for c, lib in INDICATRICES.items() if c in v and v[c] is not None and float(v[c]) >= 0.5),
        key=lambda t: -t[0],
    )
    morceaux += [f"{lib} ({_fr(min(max(part, 0.0), 1.0) * 100, 1)} %)" for part, lib in dominantes[:3]]
    for col, (a, b) in decodage.items():
        if col in v and v[col] is not None:
            if col == "speed_limit":
                morceaux.append(f"limite de vitesse moyenne ≈ {_fr(a + b * float(v[col]), 0)} mph")
            elif col == "collision_hour":
                morceaux.append(f"heure moyenne ≈ {_fr(a + b * float(v[col]), 1)} h")
    candidates = [c for c in v if c not in INDICATRICES and c not in decodage and c in moyennes and v[c] is not None]
    if candidates:
        col = max(candidates, key=lambda c: abs(float(v[c]) - moyennes[c]))
        if abs(float(v[col]) - moyennes[col]) >= 0.02:
            lib = LIBELLES_VARIABLES.get(col, col)
            morceaux.append(
                f"{lib} {_fr(float(v[col]), 2)} contre {_fr(moyennes[col], 2)} en moyenne (échelle 0–1)"
            )
    tete = " ; ".join(morceaux) if morceaux else "Profil proche de la moyenne des groupes"
    if cluster == -1:
        tete = "Bruit (points hors cluster) — " + tete
    else:
        tete = _majuscule(tete)
    return f"{tete}{_fin_cible(ds, taux, None)}"


def _moyennes_ponderees(profils: list[dict[str, Any]]) -> dict[str, float]:
    """Moyenne des valeurs numériques des profils, pondérée par la taille des clusters."""
    total = sum(p["taille"] for p in profils)
    cles = [k for k, x in profils[0]["valeurs"].items() if isinstance(x, (int, float)) and not isinstance(x, bool)]
    return {
        k: sum(p["taille"] * float(p["valeurs"][k]) for p in profils if p["valeurs"].get(k) is not None) / total
        for k in cles
    }


# --------------------------------------------------------------------------------------------------
# Chicago et Metro : exports d'origine complets
# --------------------------------------------------------------------------------------------------
def _figures_nouveau(ds: str, algo: str, clu: Path) -> list[dict[str, Any]]:
    figures = []
    for png in sorted((clu / algo / "figures").glob("*.png")):
        if png.stem == "kmeans_clusters":
            continue  # doublon de kmeans_clusters_2d.png (même projection, sans la légende des centroïdes)
        figures.append({"chemin": png, "titre": TITRES_FIGURES.get(png.stem, png.stem.replace("_", " "))})
    if algo == "kmeans":
        note = (
            f"Figure du notebook K-Means de type « Lab 1 » (cluster/clustering_kmeans_{ds}.ipynb), dont les "
            "variables et l'échantillon diffèrent de l'export K-Means retenu ici."
        )
        dendro = clu / "dendrogram_cell26.png"
        if dendro.exists():
            figures.append({"chemin": dendro, "nom": "dendrogramme.png", "titre": TITRES_FIGURES["dendrogramme"],
                            "note": note})
        else:
            # repli : dendrogramme lu dans les sorties enregistrées du notebook « Lab 1 »
            nb_path = source("ml_new") / ds / "cluster" / f"clustering_kmeans_{ds}.ipynb"
            if nb_path.exists():
                dossier = sortie("runs") / f"{ds}_kmeans_sorties_enregistrees"
                extraites = reexec.extraire_figures(_lire_notebook(nb_path), dossier)
                for fig in extraites:
                    if fig["cle"] == "dendrogramme":
                        figures.append({"chemin": dossier / fig["fichier"], "titre": TITRES_FIGURES["dendrogramme"],
                                        "note": note + f" Sortie enregistrée de la cellule {fig['cellule']}."})
    return figures


def construire_nouveau(ds: str) -> dict[str, Any]:
    base = source("ml_new") / ds / "notebook output"
    clu, prep = base / "clustering", base / "preparation"
    global_ = lire_json(clu / "clustering_summary.json")
    prep_resume = lire_json(prep / "preparation_summary.json")
    n_ech = int(global_["cluster_sample_rows"])

    ech = pd.read_csv(clu / "cluster_assignments_sample.csv")
    lignes_source = ech["source_row"].to_numpy()
    ids_prep = pd.read_csv(prep / "metadata.csv", usecols=["record_id"])["record_id"].astype(str).to_numpy()
    if not (ids_prep[lignes_source] == ech["record_id"].astype(str).to_numpy()).all():
        raise RuntimeError(f"{ds}: source_row ne s'aligne pas sur preparation/metadata.csv")
    composantes = pd.read_csv(prep / "pca_components.csv", usecols=["PC1", "PC2", "PC3"]).to_numpy()
    if len(composantes) != len(ids_prep):
        raise RuntimeError(f"{ds}: pca_components.csv et metadata.csv n'ont pas le même nombre de lignes")
    pca_prep = joblib.load(prep / "preparation_models.joblib")["pca"]
    variance = [float(x) * 100 for x in pca_prep.explained_variance_ratio_[:3]]

    # Un seul sous-échantillon commun aux trois algorithmes, stratifié sur le triplet d'étiquettes
    triplets = ech[[f"cluster_{a}" for a in ALGOS]].astype(str).agg("|".join, axis=1).to_numpy()
    choix = _echantillon_stratifie(triplets, POINTS_MAX, GRAINE)
    coords = composantes[lignes_source[choix]]
    note_points = (
        f"Composantes PC1 à PC3 de l'ACP de préparation de l'équipe (preparation/pca_components.csv), alignées "
        f"par source_row sur l'échantillon de clustering de {n_ech} lignes. {len(choix)} points tirés avec la "
        f"graine {GRAINE}, à allocation proportionnelle sur le triplet d'étiquettes (K-Means, DBSCAN, GMM) : les "
        "trois algorithmes partagent les mêmes points, dans le même ordre. Le clustering lui-même a été ajusté "
        f"dans l'espace StandardScaler + ACP à {global_['pca_dimensions']} composantes."
    )

    algorithmes: dict[str, Any] = {}
    sources = [clu / "clustering_summary.json", clu / "cluster_assignments_sample.csv", prep / "pca_components.csv",
               prep / "preparation_models.joblib", prep / "preparation_summary.json"]
    for algo in ALGOS:
        dossier = clu / algo
        resume = lire_json(dossier / "summary.json")
        m = pd.read_csv(dossier / "metrics.csv").iloc[0]
        if algo != "kmeans":
            propre = pd.read_csv(dossier / "cluster_assignments_sample.csv")["cluster"].to_numpy()
            if not (propre == ech[f"cluster_{algo}"].to_numpy()).all():
                raise RuntimeError(f"{ds}/{algo}: étiquettes du dossier ≠ cluster_assignments_sample.csv")
        params = dict(resume["parameters"])
        if algo == "kmeans":
            params = {"k": params["n_clusters"], **params}
        elif algo == "gmm":
            params = {"k": params["n_components"], **params}
        metriques = {
            "silhouette": _num(float(m["silhouette"])),
            "davies_bouldin": _num(float(m["davies_bouldin"])),
            "calinski_harabasz": _num(float(m["calinski_harabasz"])),
            "n_clusters": int(m["n_clusters"]),
            "bruit_pct": round(int(m["noise_count"]) / n_ech * 100, 4),
            "couverture_pct": round(float(m["coverage"]) * 100, 4),
            "n_bruit": int(m["noise_count"]),
            "part_plus_grand_cluster_pct": round(float(m["largest_cluster_share"]) * 100, 4),
            "inertie": None,
            "stabilite_ari": _num(resume.get("stability_ari")),
        }
        recherche = _lignes(dossier / f"{algo}_search.csv")
        if algo == "kmeans":
            metriques["inertie"] = next((r["inertia"] for r in recherche if r["k"] == params["k"]), None)

        profils_csv = clu / f"{algo}_cluster_profiles.csv"  # format commun aux trois algorithmes
        profils = []
        for ligne in _lignes(profils_csv):
            valeurs = {k: x for k, x in ligne.items() if k not in ("cluster", "n")}
            taux = _num(valeurs.get("injury_rate_pct"), 2) if ds == "chicago" else None
            moyenne = _num(valeurs.get("target_regression_mean"), 2) if ds == "metro" else None
            texte = _resume_chicago(valeurs, taux) if ds == "chicago" else _resume_metro(valeurs, moyenne)
            if int(ligne["cluster"]) == -1:
                texte = "Bruit (points hors cluster) — " + texte
            profils.append({
                "cluster": int(ligne["cluster"]),
                "taille": int(ligne["n"]),
                "part_pct": round(int(ligne["n"]) / n_ech * 100, 2),
                "valeurs": valeurs,
                "taux_cible_pct": taux,
                "moyenne_cible": moyenne,
                "cible_origine": "export d'origine",
                "resume_fr": texte,
            })
        etiquettes = ech[f"cluster_{algo}"].to_numpy()[choix]
        fichiers = [dossier / "summary.json", dossier / "metrics.csv", dossier / f"{algo}_search.csv", profils_csv]
        algorithmes[algo] = {
            "disponible": True,
            "provenance": "export d'origine",
            "sources": [_rel(f) for f in fichiers],
            "variables": list(prep_resume["features"]),
            "espace": (
                f"StandardScaler puis ACP à {resume['pca_dimensions']} composantes "
                f"({resume['pca_variance_retained'] * 100:.1f} % de variance) ; ajustement sur un échantillon de "
                f"{resume['sample_rows']} lignes (graine {resume['seed']})"
            ),
            "n_echantillon": int(resume["sample_rows"]),
            "portee_etiquettes": resume.get("labels_scope"),
            "parametres": params,
            "metriques": metriques,
            "metriques_pipeline": None,
            "recherche": recherche,
            "libelles_variables": {k: LIBELLES_VARIABLES.get(k, k) for k in profils[0]["valeurs"]},
            "profils": profils,
            "points": _points(coords, etiquettes, variance, note_points, _rel(prep / "pca_components.csv"), n_ech),
            "figures": _copier_figures(ds, algo, _figures_nouveau(ds, algo, clu)),
            "notes": [],
        }
        sources += fichiers
    algorithmes["dbscan"]["notes"].append(
        f"Choix d'epsilon et de min_samples par l'équipe : {global_['dbscan_choice']} "
        f"Portée : {global_['dbscan_scope']}"
    )
    return {
        "dataset": ds,
        "titre": TITRES[ds],
        "n_lignes": int(global_["total_rows"]),
        "variables_brutes": list(prep_resume["numeric_columns"]) + list(prep_resume["categorical_columns"]),
        "algorithmes": algorithmes,
        "_sources": sources,
        "_resume_global": global_,
    }


# --------------------------------------------------------------------------------------------------
# Datasets UK : K-Means exporté (collision, casualty, vehicle) + ré-exécutions sur copie
# --------------------------------------------------------------------------------------------------
def _variance_pcs_equipe(ds: str, df: pd.DataFrame) -> tuple[list[float] | None, str]:
    """Variance expliquée (%) des colonnes PC1..PC3 du fichier ml_ready_<ds>.csv de l'équipe."""
    pcs = [c for c in df.columns if re.fullmatch(r"PC\d+", c)]
    variables = [c for c in df.columns if c not in pcs and c != CIBLES[ds]["nom"]]
    pca = PCA().fit(StandardScaler().fit_transform(df[variables]))
    proj = pca.transform(StandardScaler().fit_transform(df[variables]))[:, : len(pcs)]
    ref = df[pcs].to_numpy()
    ecart = max(min(np.abs(proj[:, i] - ref[:, i]).max(), np.abs(proj[:, i] + ref[:, i]).max()) for i in range(3))
    if ecart < 1e-6:
        return (
            [float(x) * 100 for x in pca.explained_variance_ratio_[:3]],
            "variance vérifiée en reproduisant l'ACP de préparation (StandardScaler + PCA) sur le fichier complet : "
            f"écart maximal {ecart:.1e} avec les colonnes PC de l'équipe",
        )
    # Le fichier ne contient qu'un extrait des lignes ayant servi à l'ACP : on relit la sortie du notebook
    nb_path = source("ml_all") / f"preparation_road_safety_{ds}.ipynb"
    trouve: dict[int, float] = {}
    cellule_source = None
    if nb_path.exists():
        for i, cellule in enumerate(_lire_notebook(nb_path)["cells"]):
            for num, val in re.findall(r"PC(\d)\s*:\s*([\d.]+)\s*%", _sorties_texte(cellule)):
                trouve.setdefault(int(num), float(val))
                cellule_source = i
    if all(k in trouve for k in (1, 2, 3)):
        return (
            [trouve[1], trouve[2], trouve[3]],
            f"variance lue dans les sorties enregistrées de {_rel(nb_path)} (cellule {cellule_source}), "
            "arrondie à 0,01 point",
        )
    return None, "variance expliquée non exportée par l'équipe"


def _decodage_collision(df: pd.DataFrame) -> dict[str, tuple[float, float]]:
    """Décodage des variables normalisées, seulement s'il est vérifiable sans ambiguïté sur les données."""
    decodage: dict[str, tuple[float, float]] = {}
    vitesses = sorted({round(float(x), 6) for x in df["speed_limit"].unique()})
    if vitesses == [0.0, 0.2, 0.4, 0.6, 0.8, 1.0]:
        decodage["speed_limit"] = (20.0, 50.0)  # six valeurs régulières = limites légales 20 à 70 mph
    heures = sorted({round(float(x) * 23, 6) for x in df["collision_hour"].unique()})
    if heures == [float(h) for h in range(24)]:
        decodage["collision_hour"] = (0.0, 23.0)  # 24 valeurs régulières = heures 0 à 23
    return decodage


def _kmeans_exporte(ds: str, df_ml: pd.DataFrame, variance_ml: tuple[list[float] | None, str],
                    decodage: dict[str, Any]) -> tuple[dict[str, Any], list[Path]]:
    d = source("ml_all") / "notebook_outputs" / ds / "clustering" / "kmeans"
    resume = lire_json(d / "kmeans_summary.json")
    m = pd.read_csv(d / "metrics.csv").iloc[0]
    affect = pd.read_csv(d / "cluster_assignments_all_rows.csv")
    modele = joblib.load(d / "kmeans_model.joblib")
    n = len(affect)
    pcs = ["PC1", "PC2", "PC3"]
    meme_fichier = (
        len(affect) == len(df_ml)
        and all(c in df_ml.columns for c in pcs)
        and np.allclose(affect[pcs].to_numpy(), df_ml[pcs].to_numpy())
    )
    variance, note_var = variance_ml if meme_fichier else (None, "variance expliquée non exportée par l'équipe")
    notes = [
        "Silhouette calculée par le notebook sur un sous-échantillon de 1 500 lignes (graine 42) ; "
        "Davies-Bouldin et Calinski-Harabasz sur toutes les lignes.",
    ]
    extra: dict[str, Any] = {}
    nb_actuel = reexec.chemin_notebook(ds, "kmeans")
    if not meme_fichier:
        # L'export provient d'une version antérieure du notebook et du fichier préparé
        tailles: list[int] = []
        cellule_tailles = None
        for i, cellule in enumerate(_lire_notebook(nb_actuel)["cells"]):
            texte = _sorties_texte(cellule)
            if "KMeans_cluster" in texte and "Répartition" in texte:
                tailles = [int(x) for x in re.findall(r"^\d+\s+(\d+)\s*$", texte, flags=re.MULTILINE)]
                cellule_tailles = i
        extra["notebook_actuel"] = {
            "source": _rel(nb_actuel),
            "cellule": cellule_tailles,
            "k": len(tailles) or None,
            "tailles": tailles,
            "n_variables": int(len([c for c in df_ml.columns if not c.startswith("PC")]) - 1),
        }
        extra["avertissement"] = (
            f"Cet export K-Means (k = {int(resume['selected_k'])}, {len(modele['feature_names'])} variables, "
            f"{n} lignes) a été produit par une version antérieure du notebook et du fichier préparé. Le notebook "
            f"actuel ({nb_actuel.name}) travaille sur {extra['notebook_actuel']['n_variables']} variables et retient "
            f"k = {extra['notebook_actuel']['k']} (tailles {tailles}), sans exporter de fichiers ni calculer de "
            "métriques de qualité. DBSCAN et GMM, ré-exécutés, portent sur le fichier préparé actuel."
        )
        notes.append(extra["avertissement"])
    params = {"k": int(resume["selected_k"]), **modele["model"].get_params()}
    metriques = {
        "silhouette": _num(float(m["silhouette"])),
        "davies_bouldin": _num(float(m["davies_bouldin"])),
        "calinski_harabasz": _num(float(m["calinski_harabasz"])),
        "n_clusters": int(m["k"]),
        "bruit_pct": 0.0,
        "couverture_pct": 100.0,
        "n_bruit": 0,
        "part_plus_grand_cluster_pct": None,
        "inertie": _num(float(m["inertia"])),
        "stabilite_ari": _num(resume.get("stability_ari")),
        "coude_kneelocator": resume.get("elbow_k"),
    }
    colonne_taux = {"casualty": "Taux_KSI", "collision": "Taux_Collision_Grave", "vehicle": "Taux_Sortie_Voie"}[ds]
    profils = []
    for ligne in _lignes(d / "kmeans_cluster_profiles.csv"):
        valeurs = {k: x for k, x in ligne.items() if k not in ("cluster", "Effectif", "Part_Pct")}
        taux = round(float(ligne[colonne_taux]) * 100, 2)
        if ds == "casualty":
            texte = _resume_casualty_kmeans(valeurs, taux)
        elif ds == "collision":
            texte = _resume_collision_kmeans(valeurs, taux, decodage)
        else:
            texte = _resume_vehicle_kmeans(valeurs, taux)
        profils.append({
            "cluster": int(ligne["cluster"]),
            "taille": int(ligne["Effectif"]),
            "part_pct": _num(float(ligne["Part_Pct"])),
            "valeurs": valeurs,
            "taux_cible_pct": taux,
            "moyenne_cible": None,
            "cible_origine": "export d'origine",
            "resume_fr": texte,
        })
    metriques["part_plus_grand_cluster_pct"] = round(max(p["taille"] for p in profils) / n * 100, 4)
    note_points = (
        "Composantes PC1 à PC3 de l'ACP de préparation de l'équipe (colonnes du fichier d'assignations exporté) ; "
        f"toutes les lignes clusterisées, dans l'ordre du fichier ; {note_var}. Le K-Means a été ajusté dans "
        f"l'espace StandardScaler + ACP à {int(modele['pca'].n_components_)} composantes du notebook."
    )
    figures = [
        {"chemin": png, "titre": TITRES_FIGURES.get(png.stem, png.stem.replace("_", " "))}
        for png in sorted((d / "figures").glob("*.png"))
    ]
    fichiers = [d / "kmeans_summary.json", d / "metrics.csv", d / "kmeans_search.csv",
                d / "kmeans_cluster_profiles.csv", d / "cluster_assignments_all_rows.csv", d / "kmeans_model.joblib"]
    entree = {
        "disponible": True,
        "provenance": "export d'origine",
        "sources": [_rel(f) for f in fichiers],
        "variables": list(modele["feature_names"]),
        "espace": (
            f"StandardScaler puis ACP à {int(modele['pca'].n_components_)} composantes "
            f"({float(resume['pca_variance_ratio']) * 100:.1f} % de variance) ; {n} lignes"
        ),
        "n_echantillon": n,
        "portee_etiquettes": "Toutes les lignes du fichier préparé.",
        "parametres": params,
        "metriques": metriques,
        "metriques_pipeline": None,
        "recherche": _lignes(d / "kmeans_search.csv"),
        "libelles_variables": {k: LIBELLES_VARIABLES.get(k, k) for k in profils[0]["valeurs"]},
        "profils": profils,
        "points": _points(affect[pcs].to_numpy(), affect["cluster"].to_numpy(), variance, note_points,
                          _rel(d / "cluster_assignments_all_rows.csv"), n),
        "figures": _copier_figures(ds, "kmeans", figures),
        "notes": notes,
        **extra,
    }
    return entree, fichiers


def _metriques_pipeline(z: np.ndarray, etiquettes: np.ndarray) -> dict[str, Any] | None:
    """Indices de qualité calculés par le pipeline (jamais mélangés aux métriques des notebooks)."""
    garde = etiquettes != -1
    if len(np.unique(etiquettes[garde])) < 2:
        return None
    return {
        "silhouette": round(float(silhouette_score(z[garde], etiquettes[garde])), 4),
        "davies_bouldin": round(float(davies_bouldin_score(z[garde], etiquettes[garde])), 4),
        "calinski_harabasz": round(float(calinski_harabasz_score(z[garde], etiquettes[garde])), 1),
        "origine": "calcul pipelines/export_clusters.py",
        "note": (
            "Le notebook d'origine ne calcule pas ces indices. Ils sont calculés ici, après coup, sur les "
            "étiquettes et la matrice standardisée Z exportées par la ré-exécution (points de bruit exclus, "
            "silhouette exacte sur toutes les lignes). À afficher comme complément, pas comme chiffre de l'équipe."
        ),
    }


def _depuis_reexecution(ds: str, algo: str, df_ml: pd.DataFrame, variance_ml: tuple[list[float] | None, str],
                        decodage: dict[str, Any], rapport: dict[str, Any]) -> tuple[dict[str, Any], list[Path]]:
    run = reexec.dossier_run(ds, algo)
    exp = run / "export"
    resume = lire_json(exp / "resume.json")
    data = pd.read_csv(exp / "assignations.csv")
    z = np.load(exp / "Z.npy")
    variables = list(resume["features"])
    colonne = resume["colonne_cluster"]
    etiquettes = data[colonne].to_numpy()
    n = len(data)
    cible = CIBLES[ds]["nom"]

    # Alignement sur le fichier source : même tirage que le notebook (df.sample(n=min(5000, len(df)), random_state=42))
    tirage = df_ml.sample(n=min(5000, len(df_ml)), random_state=42).index.to_numpy()
    if not np.allclose(df_ml.loc[tirage, variables].to_numpy(), data[variables].to_numpy()):
        raise RuntimeError(f"{ds}/{algo}: l'échantillon ré-exécuté ne s'aligne pas sur ml_ready_{ds}.csv")
    ordre = np.argsort(tirage, kind="stable") if n == len(df_ml) else np.arange(n)
    variance, note_var = variance_ml

    nb_path = reexec.chemin_notebook(ds, algo)
    sources = [nb_path, source("ml_all") / "Data" / f"ml_ready_{ds}.csv"]
    params = dict(resume["parametres"])
    recherche: list[dict[str, Any]] = []
    notes = [
        f"Notebook d'origine ré-exécuté sur une copie ({rapport['copie']}) en {rapport['duree_s']} s ; "
        f"{len(rapport.get('ecarts_sorties_texte', []))} écart(s) de sortie texte sur "
        f"{rapport.get('cellules_comparees')} cellules comparées aux sorties enregistrées."
    ]
    tailles = {int(k): int(x) for k, x in pd.Series(etiquettes).value_counts().sort_index().items()}
    n_bruit = tailles.get(-1, 0)
    metriques: dict[str, Any] = {
        "silhouette": None,
        "davies_bouldin": None,
        "calinski_harabasz": None,
        "n_clusters": len([c for c in tailles if c != -1]),
        "bruit_pct": round(n_bruit / n * 100, 4),
        "couverture_pct": round((n - n_bruit) / n * 100, 4),
        "n_bruit": n_bruit,
        "part_plus_grand_cluster_pct": round(max(x for c, x in tailles.items() if c != -1) / (n - n_bruit) * 100, 4),
        "inertie": None,
        "stabilite_ari": None,
    }
    if algo == "kmeans":
        params = {"k": int(resume["k_retenu"]), **params}
        recherche = _lignes(exp / "kmeans_search.csv")
        metriques["inertie"] = _num(float(resume["inertie"]))
        metriques["coude_kneelocator"] = resume.get("coude_kneelocator")
        table = pd.read_csv(exp / "profils.csv", index_col=0)
    elif algo == "dbscan":
        params = {"eps": params["eps"], "min_samples": params["min_samples"], **params}
        table = pd.read_csv(exp / "profils.csv", index_col=0)
        notes.append(
            f"Epsilon lu par l'équipe sur le graphe des {resume['k_voisins_graphe']}-distances ; pas de recherche "
            "sur grille dans le notebook."
        )
    else:
        params = {"k": int(resume["k_optimal_bic"]), **params}
        recherche = _lignes(exp / "gmm_search.csv")
        retenu = next(r for r in recherche if r["k"] == params["k"])
        metriques.update({"bic": retenu["bic"], "aic": retenu["aic"],
                          "proba_max_moyenne": _num(float(resume["proba_max_moyenne"]), 6)})
        table = pd.read_csv(exp / "moyennes_gaussiennes.csv", index_col=0)
        table.index = [int(str(i).split()[-1]) for i in table.index]
        notes.append(
            "Profils = moyennes des lois normales estimées par le mélange, dénormalisées par le notebook "
            "(sc.inverse_transform(gmm_model.means_)) ; les tailles sont les effectifs d'assignation."
        )

    # Taux de la cible par cluster : tableau croisé du notebook s'il existe, sinon calcul après coup
    croisement = exp / "croisement_cible.csv"
    taux_par_cluster: dict[int, float] = {}
    if croisement.exists() and ds in MODALITE_POSITIVE:
        croise = pd.read_csv(croisement, index_col=0)
        taux_par_cluster = {int(c): float(x) for c, x in croise.loc[MODALITE_POSITIVE[ds]].items()}
        origine_cible = "notebook (pd.crosstab de la ré-exécution)"
    else:
        taux_par_cluster = {int(c): float(x) * 100 for c, x in data.groupby(colonne)[cible].mean().items()}
        origine_cible = "calcul pipeline (moyenne de la cible par cluster sur les assignations ré-exécutées)"

    profils = []
    for cluster, taille in tailles.items():
        valeurs = {k: _num(float(x), 4) for k, x in table.loc[cluster].items()}
        profils.append({
            "cluster": cluster,
            "taille": taille,
            "part_pct": round(taille / n * 100, 2),
            "valeurs": valeurs,
            "taux_cible_pct": round(taux_par_cluster[cluster], 2),
            "moyenne_cible": None,
            "cible_origine": origine_cible,
            "resume_fr": "",
        })
    moyennes = _moyennes_ponderees(profils)
    for p in profils:
        p["resume_fr"] = _resume_generique(ds, p["cluster"], p["valeurs"], p["taux_cible_pct"], moyennes, decodage)

    note_points = (
        "Composantes PC1 à PC3 de l'ACP de préparation de l'équipe (colonnes PC du fichier "
        f"ml_ready_{ds}.csv) pour les {n} lignes de l'échantillon du notebook ; {note_var}. "
        f"Le clustering porte sur {len(variables)} variables standardisées (StandardScaler)."
    )
    figures = []
    for fig in rapport.get("figures", []):
        titre = TITRES_FIGURES.get(fig["cle"], fig["cle"].replace("_", " "))
        if fig["cle"] == "projection_acp_2d":
            titre = f"Projection ACP 2D des clusters {NOMS_ALGOS[algo]}"
        if fig["cle"] == "repartition_cible":
            titre = f"{CIBLES[ds]['libelle']} : répartition par cluster"
        figures.append({"chemin": run / "figures" / fig["fichier"], "titre": titre,
                        "note": f"Figure régénérée par la ré-exécution (cellule {fig['cellule']} du notebook)."})
    entree = {
        "disponible": True,
        "provenance": "ré-exécution sur copie",
        "sources": [_rel(s) for s in sources] + [rapport["copie"]],
        "variables": variables,
        "espace": f"{len(variables)} variables standardisées (StandardScaler) ; échantillon de {n} lignes (graine 42)",
        "n_echantillon": n,
        "portee_etiquettes": f"Échantillon de {n} lignes du notebook.",
        "parametres": params,
        "metriques": metriques,
        "metriques_pipeline": _metriques_pipeline(z, etiquettes),
        "recherche": recherche,
        "libelles_variables": {
            k: INDICATRICES.get(k) or LIBELLES_VARIABLES.get(k, k) for k in profils[0]["valeurs"]
        },
        "profils": profils,
        "points": _points(data[["PC1", "PC2", "PC3"]].to_numpy()[ordre], etiquettes[ordre], variance, note_points,
                          _rel(source("ml_all") / "Data" / f"ml_ready_{ds}.csv"), n),
        "figures": _copier_figures(ds, algo, figures),
        "notes": notes,
        "reexecution": {
            "duree_s": rapport["duree_s"],
            "scikit_learn": rapport["scikit_learn"],
            "cellules_comparees": rapport.get("cellules_comparees"),
            "ecarts_sorties_texte": [
                {"cellule": e["cellule"], "ecart_numerique_max": e.get("ecart_numerique_max")}
                for e in rapport.get("ecarts_sorties_texte", [])
            ],
        },
    }
    return entree, sources


def _depuis_sorties_enregistrees(ds: str, algo: str, rapport: dict[str, Any]) -> tuple[dict[str, Any], list[Path]]:
    """Repli : effectifs et figures relus dans les sorties enregistrées du notebook d'origine."""
    nb_path = reexec.chemin_notebook(ds, algo)
    run = reexec.dossier_run(ds, algo)
    tailles: dict[int, int] = {}
    for cellule in _lire_notebook(nb_path)["cells"]:
        texte = _sorties_texte(cellule)
        if re.search(r"(KMeans|DBSCAN|GMM)_cluster", texte):
            tailles = {int(c): int(x) for c, x in re.findall(r"^\s*(-?\d+)\s+(\d+)\s*$", texte, flags=re.MULTILINE)}
    n = sum(tailles.values())
    n_bruit = tailles.get(-1, 0)
    figures = []
    for fig in rapport.get("figures_origine", []):
        titre = TITRES_FIGURES.get(fig["cle"], fig["cle"].replace("_", " "))
        if fig["cle"] == "projection_acp_2d":
            titre = f"Projection ACP 2D des clusters {NOMS_ALGOS[algo]}"
        figures.append({"chemin": run / "figures_origine" / fig["fichier"], "titre": titre,
                        "note": f"Sortie enregistrée de la cellule {fig['cellule']} du notebook."})
    profils = [{
        "cluster": c,
        "taille": x,
        "part_pct": round(x / n * 100, 2),
        "valeurs": {},
        "taux_cible_pct": None,
        "moyenne_cible": None,
        "cible_origine": None,
        "resume_fr": ("Bruit (points hors cluster)" if c == -1 else f"Cluster {c}") + f" : {x} lignes",
    } for c, x in sorted(tailles.items())]
    entree = {
        "disponible": bool(tailles),
        "provenance": "sorties enregistrées du notebook",
        "sources": [_rel(nb_path)],
        "variables": [],
        "espace": None,
        "n_echantillon": n or None,
        "portee_etiquettes": None,
        "parametres": {},
        "metriques": {
            "silhouette": None, "davies_bouldin": None, "calinski_harabasz": None,
            "n_clusters": len([c for c in tailles if c != -1]) or None,
            "bruit_pct": round(n_bruit / n * 100, 4) if n else None,
            "couverture_pct": round((n - n_bruit) / n * 100, 4) if n else None,
            "n_bruit": n_bruit if n else None, "part_plus_grand_cluster_pct": None, "inertie": None,
            "stabilite_ari": None,
        },
        "metriques_pipeline": None,
        "recherche": [],
        "libelles_variables": {},
        "profils": profils,
        "points": None,
        "figures": _copier_figures(ds, algo, figures),
        "notes": [
            "Ré-exécution impossible (" + str(rapport.get("erreur", "non tentée"))[:300] + ") : effectifs et "
            "figures relus dans les sorties enregistrées ; pas d'étiquettes par ligne, donc pas de nuage de points."
        ],
    }
    return entree, [nb_path]


def construire_uk(ds: str, *, forcer: bool, sans_reexecution: bool) -> dict[str, Any]:
    fichier_ml = source("ml_all") / "Data" / f"ml_ready_{ds}.csv"
    df_ml = pd.read_csv(fichier_ml)
    variance_ml = _variance_pcs_equipe(ds, df_ml)
    decodage = _decodage_collision(df_ml) if ds == "collision" else {}
    algorithmes: dict[str, Any] = {}
    sources: list[Path] = [fichier_ml]
    note_decodage = None
    if decodage:
        note_decodage = (
            "Variables décodées pour les phrases de profil, après vérification sur ml_ready_collision.csv : "
            "speed_limit normalisé ne prend que les six valeurs 0 ; 0,2 ; … ; 1, soit les limites de 20 à 70 mph "
            "(mph = 20 + 50 × valeur) ; collision_hour × 23 parcourt les heures 0 à 23. Les autres variables "
            "restent normalisées (bornes MinMax non exportées par l'équipe)."
        )
    for algo in ALGOS:
        if algo == "kmeans" and ds != "driver":
            entree, fichiers = _kmeans_exporte(ds, df_ml, variance_ml, decodage)
        else:
            run = reexec.dossier_run(ds, algo)
            if sans_reexecution and not (run / "rapport.json").exists():
                brut = _lire_notebook(reexec.chemin_notebook(ds, algo))
                figs = reexec.extraire_figures(brut, run / "figures_origine")
                rapport = {"statut": "non tentee", "figures_origine": figs}
            elif sans_reexecution:
                rapport = lire_json(run / "rapport.json")
            else:
                rapport = reexec.executer(ds, algo, forcer=forcer)
            if rapport.get("statut") == "ok":
                entree, fichiers = _depuis_reexecution(ds, algo, df_ml, variance_ml, decodage, rapport)
            else:
                entree, fichiers = _depuis_sorties_enregistrees(ds, algo, rapport)
        if note_decodage and entree["disponible"]:
            entree["notes"].append(note_decodage)
        algorithmes[algo] = entree
        sources += fichiers
    return {
        "dataset": ds,
        "titre": TITRES[ds],
        "n_lignes": int(len(df_ml)),
        "variables_brutes": None,
        "algorithmes": algorithmes,
        "_sources": sources,
        "_resume_global": None,
    }


# --------------------------------------------------------------------------------------------------
# Algorithme retenu et justification
# --------------------------------------------------------------------------------------------------
def _choisir(ds: str, brut: dict[str, Any]) -> dict[str, Any]:
    algos = {a: e for a, e in brut["algorithmes"].items() if e["disponible"]}
    avec_metriques = {a: e for a, e in algos.items() if e["metriques"]["silhouette"] is not None}
    scores: dict[str, float | None] = {}
    ecartes: dict[str, str] = {}
    citations: list[dict[str, Any]] = []
    if ds in ALGO_IMPOSE:
        retenu, origine = ALGO_IMPOSE[ds], "imposé (ALGO_IMPOSE dans pipelines/export_clusters.py)"
        texte = f"{NOMS_ALGOS[retenu]} est imposé par la configuration du pipeline."
    elif len(avec_metriques) >= 2:
        origine = "règle du pipeline (étape 2) : silhouette × couverture, partitions quasi triviales écartées"
        for a, e in avec_metriques.items():
            m = e["metriques"]
            scores[a] = round(m["silhouette"] * m["couverture_pct"] / 100, 4)
            if m["part_plus_grand_cluster_pct"] / 100 > SEUIL_PARTITION_TRIVIALE:
                ecartes[a] = (
                    f"{_fr(m['part_plus_grand_cluster_pct'], 1)} % des points classés dans un seul cluster"
                )
        eligibles = {a: s for a, s in scores.items() if a not in ecartes}
        retenu = max(eligibles, key=lambda a: eligibles[a])
        m = algos[retenu]["metriques"]
        phrases = [
            "Les notebooks et résumés de l'équipe comparent les trois algorithmes sans désigner de vainqueur ; "
            "le choix applique la règle du pipeline (silhouette × couverture, l'heuristique de l'équipe pour "
            "régler DBSCAN).",
            f"{NOMS_ALGOS[retenu]} est retenu : {m['n_clusters']} clusters, silhouette {_fr(m['silhouette'], 3)}, "
            f"couverture {_fr(m['couverture_pct'], 1)} %, score {_fr(scores[retenu], 3)}.",
        ]
        for a, e in avec_metriques.items():
            if a == retenu:
                continue
            ma = e["metriques"]
            detail = (
                f"{NOMS_ALGOS[a]} : silhouette {_fr(ma['silhouette'], 3)}, couverture "
                f"{_fr(ma['couverture_pct'], 1)} %, score {_fr(scores[a], 3)}"
            )
            if a in ecartes:
                detail += f" — écarté car {ecartes[a]}"
            phrases.append(detail + ".")
        portee = algos[retenu].get("portee_etiquettes")
        if portee:
            phrases.append(f"Portée des étiquettes ({retenu}/summary.json › labels_scope) : « {portee} »")
            citations.append({"source": algos[retenu]["sources"][0], "cellule": None, "texte": portee})
        glob = brut.get("_resume_global") or {}
        if glob.get("dbscan_choice"):
            citations.append({
                "source": _rel(source("ml_new") / ds / "notebook output" / "clustering" / "clustering_summary.json"),
                "cellule": None,
                "texte": f"dbscan_choice : {glob['dbscan_choice']}",
            })
        texte = " ".join(phrases)
    else:
        retenu = "kmeans"
        origine = "règle du pipeline (étape 3) : seul K-Means est évalué ou justifié par son notebook"
        e = algos[retenu]
        m = e["metriques"]
        nb_path = reexec.chemin_notebook(ds, "kmeans")
        if e["provenance"] == "export d'origine" and "avertissement" not in e:
            citations = _citations(nb_path, [r"Nombre optimal selon", r"Coude géométrique", r"Aucun coude",
                                             r"Indice de Rand Ajusté", r"Stabilité \w+ :"])
            phrases = [
                f"K-Means (k = {m['n_clusters']}) est le seul algorithme dont le notebook calcule et exporte des "
                f"métriques de qualité : silhouette {_fr(m['silhouette'], 4)}, Davies-Bouldin "
                f"{_fr(m['davies_bouldin'], 4)}, Calinski-Harabasz {_fr(m['calinski_harabasz'], 1)}, stabilité ARI "
                f"{_fr(m['stabilite_ari'], 4)}.",
            ]
            phrases += [f"Cellule {c['cellule']} de {nb_path.name} : « {c['texte']} »" for c in citations]
        elif e["provenance"] == "export d'origine":
            src = e["sources"][0]
            phrases = [
                f"K-Means (k = {m['n_clusters']}) est le seul algorithme pour lequel l'équipe a exporté des métriques "
                f"de qualité ({src}) : silhouette {_fr(m['silhouette'], 4)}, Davies-Bouldin "
                f"{_fr(m['davies_bouldin'], 4)}, Calinski-Harabasz {_fr(m['calinski_harabasz'], 1)}, stabilité ARI "
                f"{_fr(m['stabilite_ari'], 4)}.",
                e["avertissement"],
            ]
            citations = [{"source": src, "cellule": None,
                          "texte": f"selected_k = {m['n_clusters']}, stability_ari = {m['stabilite_ari']}"}]
        else:
            citations = _citations(nb_path, [r"est retenu selon"], markdown=True)
            citations += _citations(nb_path, [r"Nombre de clusters retenu"])
            phrases = [
                "Aucun des trois notebooks ne calcule de métrique de qualité ; K-Means est le seul dont le notebook "
                f"justifie le nombre de groupes (k = {m['n_clusters']})."
            ]
            phrases += [f"Cellule {c['cellule']} de {nb_path.name} : « {c['texte']} »" for c in citations]
        phrases.append(
            "Les notebooks DBSCAN et GMM n'évaluent pas la qualité de leur partition (ni silhouette, ni "
            "Davies-Bouldin, ni Calinski-Harabasz)."
        )
        texte = " ".join(phrases)
    return {
        "algo_retenu": retenu,
        "justification": texte,
        "justification_detail": {
            "origine": origine,
            "regle": REGLE_SELECTION,
            "scores_silhouette_x_couverture": scores or None,
            "ecartes": ecartes or None,
            "citations": citations,
        },
    }


def _profil_marquant(ds: str, entree: dict[str, Any]) -> dict[str, Any] | None:
    """Cluster (hors bruit, au moins 1 % des lignes) dont la cible s'écarte le plus de la moyenne pondérée."""
    cle = "moyenne_cible" if CIBLES[ds]["nature"] == "moyenne" else "taux_cible_pct"
    total = sum(p["taille"] for p in entree["profils"])
    candidats = [
        p for p in entree["profils"] if p["cluster"] != -1 and p[cle] is not None and p["taille"] >= 0.01 * total
    ]
    if not candidats:
        return None
    reference = sum(p["taille"] * p[cle] for p in candidats) / sum(p["taille"] for p in candidats)
    p = max(candidats, key=lambda q: abs(q[cle] - reference))
    return {"cluster": p["cluster"], "taille": p["taille"], "part_pct": p["part_pct"], "resume_fr": p["resume_fr"]}


# --------------------------------------------------------------------------------------------------
# Assemblage, index, provenance
# --------------------------------------------------------------------------------------------------
def construire(ds: str, *, forcer: bool = False, sans_reexecution: bool = False) -> dict[str, Any]:
    brut = construire_nouveau(ds) if ds in ("chicago", "metro") else construire_uk(
        ds, forcer=forcer, sans_reexecution=sans_reexecution
    )
    choix = _choisir(ds, brut)
    retenu = brut["algorithmes"][choix["algo_retenu"]]
    coords = [e["points"]["valeurs"] for e in brut["algorithmes"].values() if e.get("points")]
    commun = len(coords) == len(ALGOS) and all(
        len(c) == len(coords[0]) and all(a[:3] == b[:3] for a, b in zip(c, coords[0], strict=True)) for c in coords[1:]
    )
    sources = sorted({_rel(s) for s in brut["_sources"]})
    return {
        "meta": {
            "genere_le": datetime.now(UTC).isoformat(timespec="seconds"),
            "script": SCRIPT,
            "sources": sources,
        },
        "dataset": ds,
        "titre": brut["titre"],
        "n_lignes": brut["n_lignes"],
        "variables": retenu["variables"],
        "variables_brutes": brut["variables_brutes"],
        "cible": {k: x for k, x in CIBLES[ds].items() if k != "formule"},
        "rappel_cible": RAPPEL_CIBLE,
        **choix,
        "nuage_commun": commun,
        "algorithmes": brut["algorithmes"],
    }


def _entree_index(doc: dict[str, Any], taille_octets: int) -> dict[str, Any]:
    retenu = doc["algorithmes"][doc["algo_retenu"]]
    return {
        "dataset": doc["dataset"],
        "titre": doc["titre"],
        "n_lignes": doc["n_lignes"],
        "n_echantillon": retenu["n_echantillon"],
        "cible": doc["cible"],
        "algo_retenu": doc["algo_retenu"],
        "provenance": retenu["provenance"],
        "n_clusters": retenu["metriques"]["n_clusters"],
        "metriques": retenu["metriques"],
        "metriques_pipeline": retenu["metriques_pipeline"],
        "algos_disponibles": [a for a in ALGOS if doc["algorithmes"][a]["disponible"]],
        "comparaison": {
            a: {
                "provenance": e["provenance"],
                "n_clusters": e["metriques"]["n_clusters"],
                "silhouette": e["metriques"]["silhouette"],
                "couverture_pct": e["metriques"]["couverture_pct"],
                "bruit_pct": e["metriques"]["bruit_pct"],
            }
            for a, e in doc["algorithmes"].items() if e["disponible"]
        },
        "profil_marquant": _profil_marquant(doc["dataset"], retenu),
        "fichier": f"/data/clusters/{doc['dataset']}.json",
        "taille_octets": taille_octets,
    }


def _ecrire_provenance(docs: dict[str, dict[str, Any]]) -> None:
    lignes = [
        "# Provenance des données de clustering",
        "",
        "Fichier généré par `pipelines/export_clusters.py` (ne pas modifier à la main : relancer le script).",
        f"Dernière génération : {datetime.now(UTC).isoformat(timespec='seconds')}.",
        "",
        "## 1. Tableau dataset × algorithme",
        "",
        "| dataset | algo | source des chiffres | n clusters | silhouette (notebook) | durée ré-exécution | écarts "
        "ré-exécution / sorties enregistrées |",
        "|---|---|---|---|---|---|---|",
    ]
    for ds, doc in docs.items():
        for algo in ALGOS:
            e = doc["algorithmes"][algo]
            m = e["metriques"]
            r = e.get("reexecution")
            duree = f"{r['duree_s']} s" if r else "—"
            if r:
                ec = r["ecarts_sorties_texte"]
                ecarts = "aucun" if not ec else "; ".join(
                    f"cellule {x['cellule']} : bruit numérique ≤ {x['ecart_numerique_max']:.1e}"
                    if x["ecart_numerique_max"] is not None else f"cellule {x['cellule']} : texte différent"
                    for x in ec
                )
                ecarts += f" ({r['cellules_comparees']} cellules comparées)"
            else:
                ecarts = "—"
            sil = "null" if m["silhouette"] is None else f"{m['silhouette']:.4f}"
            marque = " **(retenu)**" if doc["algo_retenu"] == algo else ""
            lignes.append(
                f"| {ds} | {algo}{marque} | {e['provenance']} | {m['n_clusters']} | {sil} | {duree} | {ecarts} |"
            )
    lignes += [
        "",
        "Sources détaillées : champ `algorithmes.<algo>.sources` de chaque `web/public/data/clusters/<dataset>.json`.",
        "",
        "## 2. Ré-exécutions sur copie (9 couples sans export)",
        "",
        "Script : `pipelines/run_notebooks_clusters.py`. Pour chaque couple, le notebook d'origine "
        "`ML_ALL/cluster/<ds>/clustering_<algo>_<ds>.ipynb` est lu (lecture seule), copié dans "
        "`pipelines/_runs/<ds>_<algo>/` (ignoré par git) puis exécuté avec nbclient (noyau `python3` du `.venv`, "
        "répertoire de travail = dossier de la copie). Rapport complet : `pipelines/_runs/<ds>_<algo>/rapport.json`.",
        "",
        "### Substitutions de chemins (seule réécriture du code d'origine)",
        "",
        "| dataset | algo | cellule | avant (liste `candidates` de chemins relatifs) | après |",
        "|---|---|---|---|---|",
    ]
    for ds, algo in reexec.COMBINAISONS:
        chemin = reexec.dossier_run(ds, algo) / "rapport.json"
        if not chemin.exists():
            continue
        for s in lire_json(chemin).get("substitutions", []):
            avant = " ; ".join(
                "/".join(re.findall(r'"([^"]*)"', morceau)) for morceau in re.findall(r"os\.path\.join\((.*?)\)", s["avant"])
            )
            lignes.append(
                f"| {ds} | {algo} | {s['cellule']} | `{avant}` | `ML_ALL/Data/ml_ready_{ds}.csv` (chemin absolu de la "
                "source en lecture seule, lu dans `pipelines/config.yaml`) |"
            )
    ecart_vehicle = [
        f"- **{ds} / K-Means** : {doc['algorithmes']['kmeans']['avertissement']} Le JSON garde l'export d'origine et "
        "signale l'écart (`algorithmes.kmeans.avertissement`, `notebook_actuel`)."
        for ds, doc in docs.items()
        if doc["algorithmes"]["kmeans"].get("avertissement")
    ]
    bic_negatifs = [
        ds for ds, doc in docs.items() if (doc["algorithmes"]["gmm"]["metriques"].get("bic") or 0) < 0
    ]
    ecart_bic = [
        f"- **GMM ({', '.join(bic_negatifs)})** : BIC et AIC négatifs au nombre de composantes retenu (covariances "
        "« full » quasi singulières sur des variables discrètes) ; valeurs du notebook conservées telles quelles."
    ] if bic_negatifs else []
    rapports = [
        lire_json(reexec.dossier_run(ds, algo) / "rapport.json")
        for ds, algo in reexec.COMBINAISONS
        if (reexec.dossier_run(ds, algo) / "rapport.json").exists()
    ]
    tous_ecarts = [e for r in rapports for e in r.get("ecarts_sorties_texte", [])]
    numeriques = [e["ecart_numerique_max"] for e in tous_ecarts if e.get("ecart_numerique_max") is not None]
    if not tous_ecarts:
        bilan_ecarts = "Aucun écart : toutes les sorties texte sont identiques."
    elif len(numeriques) == len(tous_ecarts):
        bilan_ecarts = (
            f"Seuls écarts : {len(tous_ecarts)} cellule(s) où des nombres diffèrent d'au plus {max(numeriques):.1e} "
            "(bruit numérique sur des moyennes gaussiennes théoriquement nulles) ; tout le reste est identique."
        )
    else:
        bilan_ecarts = (
            f"{len(tous_ecarts)} cellule(s) diffèrent, dont {len(tous_ecarts) - len(numeriques)} par leur texte : "
            "voir les rapports JSON."
        )
    versions_origine = ", ".join(sorted({str(r.get("python_notebook_origine")) for r in rapports})) or "inconnue"
    versions_python = ", ".join(sorted({str(r.get("python")) for r in rapports})) or "inconnue"
    versions_sklearn = ", ".join(sorted({str(r.get("scikit_learn")) for r in rapports})) or "inconnue"
    lignes += [
        "",
        "Aucune autre ligne des notebooks n'est modifiée : mêmes variables, mêmes hyperparamètres, mêmes graines "
        "(`random_state=42`), même tirage `df.sample(n=min(5000, len(df)), random_state=42)`.",
        "",
        "### Cellule ajoutée à la fin de chaque copie",
        "",
        "Les notebooks concernés n'écrivent aucun fichier. Une cellule est ajoutée en dernière position ; elle "
        "écrit dans `pipelines/_runs/<ds>_<algo>/export/` des objets déjà calculés par les cellules précédentes "
        "et ne recalcule rien :",
        "",
        "- tous : `data` (assignations.csv : variables, colonnes PC de l'équipe, cible, étiquette), `Z` (Z.npy), "
        "paramètres du modèle (`get_params()`), variance des deux axes de l'ACP 2D du notebook ;",
        "- K-Means driver : `cluster_profiles`, `cross` (tableau croisé), `inertias` par k, centres, `kl.elbow` ;",
        "- DBSCAN : `profiles`, `counts`, `cross` s'il existe (casualty, collision) ;",
        "- GMM : `means_df` (moyennes des lois normales), `bic_scores` / `aic_scores` par k, poids, "
        "`data['GMM_max_prob'].mean()`.",
        "",
        "### Comparaison avec les sorties enregistrées",
        "",
        "Les sorties texte (flux et tableaux) de chaque cellule ré-exécutée sont comparées à celles enregistrées "
        "dans le notebook d'origine (effectifs par cluster, nombre de composantes retenu par le BIC, profils, "
        "tableaux croisés). Résultat par couple dans le tableau de la section 1. " + bilan_ecarts,
        "",
        f"Versions : notebooks d'origine enregistrés avec Python {versions_origine} ; ré-exécution avec Python "
        f"{versions_python} et scikit-learn {versions_sklearn}.",
        "",
        "Les figures de ces 9 couples sont celles régénérées par la ré-exécution (même code de tracé) ; les "
        "PNG des sorties enregistrées sont aussi extraits dans `pipelines/_runs/<ds>_<algo>/figures_origine/`.",
        "",
        "## 3. Ce que les notebooks ne calculent pas",
        "",
        "- **Silhouette, Davies-Bouldin, Calinski-Harabasz** : absents des notebooks DBSCAN et GMM UK et du K-Means "
        "driver → `metriques.* = null`. Le champ séparé `metriques_pipeline` donne ces indices calculés après coup "
        "par `export_clusters.py` sur les étiquettes et la matrice `Z` de la ré-exécution ; ce ne sont pas des "
        "chiffres de l'équipe et ils ne sont jamais recopiés dans `metriques`.",
        "- **Taux de la cible par cluster** : tableau croisé du notebook quand il existe (K-Means driver, DBSCAN "
        "casualty et collision) ; sinon moyenne de la cible par cluster calculée après coup sur les assignations "
        "(`profils[].cible_origine` le précise).",
        "- **Algorithme recommandé** : aucun notebook ni résumé ne désigne de vainqueur. Règle appliquée : "
        + REGLE_SELECTION,
        "",
        "## 4. Nuage de points (3 composantes)",
        "",
        "- Chicago, Metro : PC1 à PC3 de `preparation/pca_components.csv` (ACP de préparation de l'équipe), alignées "
        "par `source_row` sur `clustering/cluster_assignments_sample.csv` (8 000 lignes) ; variance expliquée lue "
        f"dans `preparation/preparation_models.joblib`. Sous-échantillon de {POINTS_MAX} points (graine {GRAINE}), "
        "allocation proportionnelle sur le triplet d'étiquettes, commun aux trois algorithmes.",
        "- UK : colonnes PC1 à PC3 des fichiers `ml_ready_<ds>.csv` (ACP de préparation de l'équipe), 5 000 lignes "
        "= tout l'échantillon du notebook. Variance expliquée : reproduite et vérifiée (écart < 1e-6) pour driver "
        "et vehicle ; lue dans les sorties enregistrées du notebook de préparation pour casualty et collision "
        "(le fichier n'est qu'un extrait des lignes de l'ACP) ; `null` pour le K-Means vehicle exporté.",
        "- Aucune ACP de visualisation n'a dû être recalculée.",
        "",
        "## 5. Écarts constatés entre le disque et le brief",
        "",
        *ecart_vehicle,
        "- **Chicago, Metro** : les exports (`notebook output/clustering/`) ont été produits par les notebooks "
        "générés `clustering_{kmeans,gmm,dbscan}.ipynb` (voir `validation_reports/`), absents du dossier. Les "
        "notebooks présents dans `cluster/` sont des variantes « Lab » (5 à 6 variables, 5 000 lignes, autres "
        "valeurs de k) dont les sorties ne correspondent pas aux exports. Le site utilise les exports, comme le "
        "brief ; seul le dendrogramme (K-Means) provient de la variante « Lab ».",
        "- **driver / K-Means** : la cellule markdown 10 décrit trois profils (« Conducteurs masculins actifs & "
        "jeunes », etc.) qui ne correspondent pas aux profils calculés ; seule la phrase justifiant k = 3 est citée.",
        *ecart_bic,
        "- Figure `kmeans_clusters.png` (Chicago, Metro) non copiée : doublon de `kmeans_clusters_2d.png`.",
        "",
    ]
    (RACINE / "pipelines" / "PROVENANCE.md").write_text("\n".join(lignes), encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--forcer-reexecution", action="store_true", help="ré-exécute les 9 notebooks sans export")
    parser.add_argument("--sans-reexecution", action="store_true", help="n'exécute aucun notebook (repli si absent)")
    args = parser.parse_args()
    dossier = sortie("web_data") / "clusters"
    dossier.mkdir(parents=True, exist_ok=True)
    docs: dict[str, dict[str, Any]] = {}
    index = []
    for ds in DATASETS:
        doc = construire(ds, forcer=args.forcer_reexecution, sans_reexecution=args.sans_reexecution)
        chemin = dossier / f"{ds}.json"
        taille_mo = ecrire_json(chemin, doc)
        docs[ds] = doc
        index.append(_entree_index(doc, chemin.stat().st_size))
        resume = ", ".join(
            f"{a}={e['metriques']['n_clusters']} ({e['provenance']})" for a, e in doc["algorithmes"].items()
        )
        print(f"{ds:10s} {taille_mo * 1024:7.0f} Ko  retenu={doc['algo_retenu']:7s} {resume}")
    ecrire_json(
        dossier / "index.json",
        {
            "meta": {
                "genere_le": datetime.now(UTC).isoformat(timespec="seconds"),
                "script": SCRIPT,
                "sources": [f"web/public/data/clusters/{ds}.json" for ds in DATASETS],
            },
            "rappel_cible": RAPPEL_CIBLE,
            "regle_selection": REGLE_SELECTION,
            "datasets": index,
        },
        compact=False,
    )
    _ecrire_provenance(docs)
    print(f"index.json et pipelines/PROVENANCE.md écrits ({len(index)} datasets)")


if __name__ == "__main__":
    main()
