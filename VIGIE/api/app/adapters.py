"""Adaptateurs : entrées humaines → features du notebook.

Les neuf modèles « nouvelle génération » prennent directement les colonnes de `model_card.inputs`.
Les deux modèles d'origine de l'équipe et les deux modèles des ateliers ont été entraînés sur des colonnes dérivées (sin/cos, log1p, Min-Max,
indicatrices) : l'adaptateur refait exactement le chemin du notebook, dans le même ordre d'opérations.

Module pur : numpy et pandas uniquement, aucune lecture de fichier. Les constantes sont recopiées des
notebooks et de `preparation_models.joblib` ; `pipelines/build_registry.py` vérifie à chaque exécution
qu'elles sont toujours identiques aux objets de l'équipe.

Entrée  : DataFrame dont les colonnes sont celles de `model_card.inputs[].name` (nombres ou texte).
Sortie  : DataFrame des features, dans l'ordre exact de `feature_names_in_` du modèle.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
import pandas as pd

Adaptateur = Callable[[pd.DataFrame], pd.DataFrame]


def _nombre(serie: pd.Series) -> pd.Series:
    """Texte ou nombre → float64 (valeur illisible ou absente → NaN), comme `pd.to_numeric(errors="coerce")`."""
    return pd.to_numeric(serie, errors="coerce").astype("float64")


def _exiger_colonnes(entrees: pd.DataFrame, attendues: tuple[str, ...], modele: str) -> None:
    manquantes = [c for c in attendues if c not in entrees.columns]
    if manquantes:
        raise ValueError(f"{modele} : colonnes d'entrée manquantes : {', '.join(manquantes)}")


# ======================================================================================================
# Chicago — classification « accident avec blessé »
# Source : notebook d'origine `classification_chicago.ipynb` du 25/11/2026, celui qui a produit
# `chicago_classification_best_model.joblib` (copie conservée par l'équipe :
# `scratch/classification_chicago_before_labs.json` ; le fichier actuel du dossier `classification/`
# a été remplacé le 03/12 par l'étude sur l'équilibrage des classes et ne produit pas ce modèle).
# ======================================================================================================

CHICAGO_ENTREES: tuple[str, ...] = (
    "posted_speed_limit",  # limite de vitesse affichée (mph)
    "num_units",  # nombre d'unités impliquées (véhicules, piétons, cyclistes)
    "latitude",
    "longitude",
    "crash_hour",  # 0 à 23
    "crash_day_of_week",  # 1 = dimanche … 7 = samedi (convention du portail de données de Chicago)
    "crash_month",  # 1 à 12
    "first_crash_type",
    "trafficway_type",
    "traffic_control_device",
    "weather_condition",
    "lighting_condition",
    "alignment",
    "roadway_surface_cond",
    "road_defect",
    "intersection_related_i",  # "Y", "N" ou "INCONNU" (non renseigné)
)

# Cellule 5 (code) — `num_cols + cat_cols`, ordre des 22 colonnes du pipeline.
CHICAGO_FEATURES: tuple[str, ...] = (
    "posted_speed_limit",
    "num_units",
    "crash_hour",
    "crash_day_of_week",
    "crash_month",
    "crash_hour_sin",
    "crash_hour_cos",
    "crash_day_of_week_sin",
    "crash_day_of_week_cos",
    "crash_month_sin",
    "crash_month_cos",
    "latitude",
    "longitude",
    "first_crash_type",
    "trafficway_type",
    "traffic_control_device",
    "weather_condition",
    "lighting_condition",
    "alignment",
    "roadway_surface_cond",
    "road_defect",
    "intersection_related_i",
)

# Cellule 5 — `for col, period, offset in [("crash_hour", 24, 0), ("crash_day_of_week", 7, 1), ("crash_month", 12, 1)]`
_CHICAGO_CYCLES: tuple[tuple[str, int, int], ...] = (
    ("crash_hour", 24, 0),
    ("crash_day_of_week", 7, 1),
    ("crash_month", 12, 1),
)

# Cellule 5 — `cat_cols`
_CHICAGO_CATEGORIES: tuple[str, ...] = (
    "first_crash_type",
    "trafficway_type",
    "traffic_control_device",
    "weather_condition",
    "lighting_condition",
    "alignment",
    "roadway_surface_cond",
    "road_defect",
    "intersection_related_i",
)

# Cellule 5 — `df[c] = df[c].fillna("INCONNU").astype(str)`
CHICAGO_CATEGORIE_MANQUANTE = "INCONNU"

# Cellule 5 — `posted_speed_limit.where(between(1, 80))` et `num_units.where(num_units >= 1)`
_CHICAGO_VITESSE_MIN, _CHICAGO_VITESSE_MAX = 1, 80
_CHICAGO_UNITES_MIN = 1


def adapter_chicago_classification(entrees: pd.DataFrame) -> pd.DataFrame:
    """Entrées humaines → 22 colonnes du pipeline Chicago (cellule 5 du notebook d'origine).

    Ce que fait le notebook, et rien d'autre :
    - vitesse hors [1, 80] et nombre d'unités < 1 → valeur manquante (imputée ensuite par la médiane
      du train, dans le pipeline) ;
    - heure, jour, mois : valeur brute + sin/cos de `2π (valeur − décalage) / période` ;
    - catégories : valeur manquante → "INCONNU", le tout en texte.
    Le regroupement des catégories rares (< 0,5 % du train) et l'imputation sont faits par le pipeline
    lui-même (`OneHotEncoder(min_frequency=0.005)`, `SimpleImputer(strategy="median")`, cellule 7).
    """
    _exiger_colonnes(entrees, CHICAGO_ENTREES, "chicago_classification")
    x = pd.DataFrame(index=entrees.index)

    vitesse = _nombre(entrees["posted_speed_limit"])
    x["posted_speed_limit"] = vitesse.where(vitesse.between(_CHICAGO_VITESSE_MIN, _CHICAGO_VITESSE_MAX))
    unites = _nombre(entrees["num_units"])
    x["num_units"] = unites.where(unites >= _CHICAGO_UNITES_MIN)

    for colonne, periode, decalage in _CHICAGO_CYCLES:
        valeur = _nombre(entrees[colonne])
        angle = 2 * np.pi * (valeur - decalage) / periode
        x[colonne] = valeur
        x[f"{colonne}_sin"] = np.sin(angle)
        x[f"{colonne}_cos"] = np.cos(angle)

    x["latitude"] = _nombre(entrees["latitude"])
    x["longitude"] = _nombre(entrees["longitude"])

    for colonne in _CHICAGO_CATEGORIES:
        x[colonne] = entrees[colonne].astype(object).fillna(CHICAGO_CATEGORIE_MANQUANTE).astype(str)

    return x[list(CHICAGO_FEATURES)]


# ======================================================================================================
# Metro I-94 — régression du volume de trafic horaire
# Sources : `metro/regression/regression_metro2.ipynb` (cellule 5 : `feature_cols`, cellule 15 : modèle)
# et `metro/notebook preparation/preparation_metro.ipynb` (cellules 7, 8, 11, 13 et 24), dont les objets
# ajustés sont dans `metro/notebook output/preparation/preparation_models.joblib`.
#
# Point clé : le modèle n'a pas été entraîné sur les valeurs physiques mais sur `metro_ml_ready.csv`,
# c'est-à-dire sur les variables normalisées Min-Max [0, 1] (cellule 13) puis écrites avec
# `float_format='%.8g'` (cellule 24). L'adaptateur refait les deux, arrondi compris : sans cet arrondi,
# 210 des 8 115 prédictions de test de l'équipe ne se reproduisent pas (écart jusqu'à 160 véh/h).
# ======================================================================================================

METRO_ENTREES: tuple[str, ...] = (
    "temp_c",  # température en °C (le notebook fait `temp` en kelvins − 273,15)
    "rain_1h",  # pluie de l'heure, mm
    "snow_1h",  # neige de l'heure, mm
    "clouds_all",  # couverture nuageuse, %
    "hour",  # 0 à 23
    "weekday",  # 0 = lundi … 6 = dimanche (`dt.dayofweek`, préparation cellule 8)
    "month",  # 1 à 12
    "weather_main",  # catégorie météo OpenWeather ; modalités rares regroupées en AUTRE_RARE
    "is_holiday",  # 1 si jour férié (étendu à toute la journée, préparation cellule 7), sinon 0
)

# regression_metro2.ipynb, cellule 5 — `feature_cols`, ordre des 23 colonnes du modèle.
METRO_FEATURES: tuple[str, ...] = (
    "hour",
    "weekday",
    "month",
    "is_holiday",
    "hour_sin",
    "hour_cos",
    "weekday_sin",
    "weekday_cos",
    "month_sin",
    "month_cos",
    "temp_c",
    "rain_log1p",
    "snow_log1p",
    "clouds_all",
    "weather_main_AUTRE_RARE",
    "weather_main_Clear",
    "weather_main_Clouds",
    "weather_main_Drizzle",
    "weather_main_Fog",
    "weather_main_Haze",
    "weather_main_Mist",
    "weather_main_Rain",
    "weather_main_Snow",
)

# preparation_metro.ipynb, cellule 8 — `for col, period, offset in [('hour',24,0),('weekday',7,0),('month',12,1)]`
_METRO_CYCLES: tuple[tuple[str, int, int], ...] = (("hour", 24, 0), ("weekday", 7, 0), ("month", 12, 1))

# Cellule 7 — bornes de validité, au-delà desquelles la valeur est traitée comme manquante.
# `temp.between(200, 330)` en kelvins, soit −73,15 °C à 56,85 °C.
_METRO_TEMP_C_MIN, _METRO_TEMP_C_MAX = 200 - 273.15, 330 - 273.15
_METRO_PLUIE_MIN, _METRO_PLUIE_MAX = 0, 100  # `rain_1h.between(0, 100)`
_METRO_NEIGE_MIN = 0  # `snow_1h >= 0`
_METRO_NUAGES_MIN, _METRO_NUAGES_MAX = 0, 100  # `clouds_all.between(0, 100)`

# Cellule 8 — `medians = df_clean.loc[train_mask, numeric_cols].median()` puis `fillna(medians)`
# (clé `medians` de preparation_models.joblib).
_METRO_MEDIANES: dict[str, float] = {
    "temp_c": 7.3700000000000045,
    "rain_log1p": 0.0,
    "snow_log1p": 0.0,
    "clouds_all": 40.0,
    "is_holiday": 0.0,
    "hour_sin": 0.0,
    "hour_cos": 6.123233995736766e-17,
    "weekday_sin": 0.0,
    "weekday_cos": -0.22252093395631434,
    "month_sin": 1.2246467991473532e-16,
    "month_cos": 6.123233995736766e-17,
}

# Cellule 11 — modalités gardées (≥ 0,5 % du train, plus "INCONNU") ; les autres deviennent "AUTRE_RARE"
# (clé `category_maps["weather_main"]`). En pratique : Thunderstorm, Smoke et Squall sont regroupés.
METRO_METEO_CONSERVEES: tuple[str, ...] = (
    "Clear",
    "Clouds",
    "Drizzle",
    "Fog",
    "Haze",
    "INCONNU",
    "Mist",
    "Rain",
    "Snow",
)
METRO_METEO_RARE = "AUTRE_RARE"
METRO_METEO_MANQUANTE = "INCONNU"

# Cellule 11 — catégories de l'encodeur One-Hot ajusté sur le train (clé `encoder`).
# "INCONNU" n'existe pas dans le train : avec `handle_unknown='ignore'`, il donne neuf zéros.
_METRO_METEO_INDICATRICES: tuple[str, ...] = (
    "AUTRE_RARE",
    "Clear",
    "Clouds",
    "Drizzle",
    "Fog",
    "Haze",
    "Mist",
    "Rain",
    "Snow",
)

# Cellule 13 — `MinMaxScaler(feature_range=(0, 1), clip=True)` ajusté sur le train (clé `minmax`).
# Pour chaque colonne : (scale_, min_) ; la transformation est `x * scale_ + min_`, bornée à [0, 1].
# L'ordre est celui de `feature_cols` de la préparation (cellule 17).
_METRO_MINMAX: dict[str, tuple[float, float]] = {
    "temp_c": (0.01542020046260601, 0.4589051657671547),  # train : −29,76 °C à 35,09 °C
    "rain_log1p": (0.2477369919372252, 0.0),  # train : 0 à log1p(55,63 mm)
    "snow_log1p": (2.4265386602659214, 0.0),  # train : 0 à log1p(0,51 mm)
    "clouds_all": (0.01, 0.0),
    "is_holiday": (1.0, 0.0),
    "hour_sin": (0.5, 0.5),
    "hour_cos": (0.5, 0.5),
    "weekday_sin": (0.512858431636277, 0.5),
    "weekday_cos": (0.5260475418008436, 0.47395245819915655),
    "month_sin": (0.5, 0.5),
    "month_cos": (0.5, 0.5),
    "weather_main_AUTRE_RARE": (1.0, 0.0),
    "weather_main_Clear": (1.0, 0.0),
    "weather_main_Clouds": (1.0, 0.0),
    "weather_main_Drizzle": (1.0, 0.0),
    "weather_main_Fog": (1.0, 0.0),
    "weather_main_Haze": (1.0, 0.0),
    "weather_main_Mist": (1.0, 0.0),
    "weather_main_Rain": (1.0, 0.0),
    "weather_main_Snow": (1.0, 0.0),
}
METRO_COLONNES_PREPARATION: tuple[str, ...] = tuple(_METRO_MINMAX)

# Cellule 24 — `df_final.to_csv(OUT/'ml_ready.csv', index=False, float_format='%.8g')`
_METRO_FORMAT_EXPORT = "{:.8g}"


def _arrondir_comme_export(valeurs: np.ndarray) -> np.ndarray:
    """Reproduit l'aller-retour CSV de la préparation : 8 chiffres significatifs."""
    plat = [float(_METRO_FORMAT_EXPORT.format(v)) for v in valeurs.ravel()]
    return np.asarray(plat, dtype="float64").reshape(valeurs.shape)


def adapter_metro_regression(entrees: pd.DataFrame) -> pd.DataFrame:
    """Entrées humaines → 23 colonnes du modèle Metro, comme dans `metro_ml_ready.csv`.

    1. Nettoyage (préparation, cellule 7) : valeurs hors bornes → manquantes ; `log1p` sur pluie et neige.
    2. Cycles (cellule 8) : sin/cos de `2π (valeur − décalage) / période` ; médianes du train si manquant.
    3. Météo (cellule 11) : modalité absente de la liste gardée → "AUTRE_RARE" ; neuf indicatrices.
    4. Min-Max [0, 1] ajusté sur le train, borné (cellule 13), puis arrondi à 8 chiffres significatifs
       comme l'export CSV (cellule 24).
    5. `hour`, `weekday`, `month` sont aussi passés bruts (regression_metro2.ipynb, cellule 5).
    """
    _exiger_colonnes(entrees, METRO_ENTREES, "metro_regression")
    brut = pd.DataFrame(index=entrees.index)

    temperature = _nombre(entrees["temp_c"])
    brut["temp_c"] = temperature.where(temperature.between(_METRO_TEMP_C_MIN, _METRO_TEMP_C_MAX))
    pluie = _nombre(entrees["rain_1h"])
    brut["rain_log1p"] = np.log1p(pluie.where(pluie.between(_METRO_PLUIE_MIN, _METRO_PLUIE_MAX)))
    neige = _nombre(entrees["snow_1h"])
    brut["snow_log1p"] = np.log1p(neige.where(neige >= _METRO_NEIGE_MIN))
    nuages = _nombre(entrees["clouds_all"])
    brut["clouds_all"] = nuages.where(nuages.between(_METRO_NUAGES_MIN, _METRO_NUAGES_MAX))
    brut["is_holiday"] = _nombre(entrees["is_holiday"])

    calendrier: dict[str, pd.Series] = {}
    for colonne, periode, decalage in _METRO_CYCLES:
        valeur = _nombre(entrees[colonne])
        if valeur.isna().any():
            # Dans le notebook ces trois valeurs viennent de la date : elles ne sont jamais manquantes.
            raise ValueError(f"metro_regression : `{colonne}` est obligatoire et doit être un nombre")
        angle = 2 * np.pi * (valeur - decalage) / periode
        brut[f"{colonne}_sin"] = np.sin(angle)
        brut[f"{colonne}_cos"] = np.cos(angle)
        calendrier[colonne] = valeur

    brut = brut.fillna(_METRO_MEDIANES)

    meteo = entrees["weather_main"].astype("string").fillna(METRO_METEO_MANQUANTE)
    meteo = meteo.where(meteo.isin(METRO_METEO_CONSERVEES), METRO_METEO_RARE)
    for modalite in _METRO_METEO_INDICATRICES:
        brut[f"weather_main_{modalite}"] = (meteo == modalite).astype("float64")

    colonnes = list(METRO_COLONNES_PREPARATION)
    echelle = np.array([_METRO_MINMAX[c][0] for c in colonnes], dtype="float64")
    decalage_min = np.array([_METRO_MINMAX[c][1] for c in colonnes], dtype="float64")
    normalise = brut[colonnes].to_numpy(dtype="float64") * echelle + decalage_min
    normalise = np.clip(normalise, 0.0, 1.0)

    x = pd.DataFrame(_arrondir_comme_export(normalise), columns=colonnes, index=entrees.index)
    for colonne, valeur in calendrier.items():
        x[colonne] = valeur
    return x[list(METRO_FEATURES)]


# ======================================================================================================
# Ateliers — collisions par heure (Royaume-Uni 2024) et blessé / indemne (France, BAAC 2023)
# Sources : `Lab_regression_collisions.ipynb` et `Lab1_blesse_indemne.ipynb`. Les deux modèles sont exportés
# par `pipelines/export_ateliers.py`, qui vérifie que les colonnes ci-dessous sont celles de l'entraînement.
# ======================================================================================================

HORAIRE_ENTREES: tuple[str, ...] = ("hour", "day_of_week", "month", "jour_ferie")
HORAIRE_FEATURES: tuple[str, ...] = ("hour", "dow_eff", "month")


def adapter_collision_regression(entrees: pd.DataFrame) -> pd.DataFrame:
    """Jour DfT (1 = dimanche … 7 = samedi) → 0 = lundi … 6 = dimanche ; un jour férié compte comme un dimanche."""
    _exiger_colonnes(entrees, HORAIRE_ENTREES, "collision_regression")
    jour = (_nombre(entrees["day_of_week"]) - 2) % 7
    x = pd.DataFrame(index=entrees.index)
    x["hour"] = _nombre(entrees["hour"])
    x["dow_eff"] = jour.mask(_nombre(entrees["jour_ferie"]) == 1, 6.0)
    x["month"] = _nombre(entrees["month"])
    return x[list(HORAIRE_FEATURES)]


FRANCE_NOMBRES: tuple[str, ...] = ("age", "vma", "nb_vehicules")
FRANCE_MODALITES: dict[str, tuple[str, ...]] = {
    "equipement": ("Aucun", "Autre / non renseigné", "Casque", "Ceinture", "Dispositif enfant", "Non déterminable"),
    "vehicule": (
        "Autre",
        "Bus / car / tram / train",
        "Cyclo / scooter ≤ 50",
        "Moto 50-125",
        "Moto > 125",
        "Poids lourd",
        "Tracteur / engin",
        "Trottinette (EDP)",
        "Utilitaire",
        "Voiture",
        "Vélo",
    ),
    "vehicule_adverse": (
        "Aucun (seul)",
        "Autre",
        "Bus / car / tram / train",
        "Cyclo / scooter ≤ 50",
        "Moto 50-125",
        "Moto > 125",
        "Poids lourd",
        "Tracteur / engin",
        "Trottinette (EDP)",
        "Utilitaire",
        "Voiture",
        "Vélo",
    ),
    "catu": ("Conducteur", "Passager", "Piéton"),
    "sexe": ("Femme", "Homme"),
    "trajet": ("Autre", "Autre / non renseigné", "Courses", "Domicile-travail", "Domicile-école", "Loisirs", "Professionnel"),
    "obs": (
        "Arbre",
        "Aucun",
        "Autre / non renseigné",
        "Autre obstacle",
        "Fossé / talus",
        "Glissière",
        "Mur / pile de pont",
        "Poteau / support",
        "Sortie de route sans obstacle",
        "Véhicule en stationnement",
        "Îlot / bordure",
    ),
    "obsm": ("Animal", "Aucun", "Autre", "Autre / non renseigné", "Piéton", "Train / tram", "Véhicule"),
    "choc": ("Arrière", "Aucun", "Autre / non renseigné", "Avant", "Chocs multiples (tonneaux)", "Côté"),
    "catr": ("Autoroute", "Autre / non renseigné", "Communale", "Départementale", "Métropole urbaine", "Nationale"),
    "agg": ("En agglomération", "Hors agglomération"),
    "int": ("Autre / non renseigné", "Autre intersection", "Giratoire", "Hors intersection", "Intersection", "Passage à niveau", "Place"),
    "lum": ("Autre / non renseigné", "Crépuscule / aube", "Nuit sans éclairage", "Nuit éclairée", "Nuit, éclairage éteint", "Plein jour"),
    "atm": ("Autre / non renseigné", "Brouillard", "Couvert", "Neige / grêle", "Normale", "Pluie", "Vent fort", "Éblouissant"),
    "col": (
        "Autre / non renseigné",
        "Autre collision",
        "En chaîne (3+)",
        "Frontale",
        "Multiple (3+)",
        "Par l'arrière",
        "Par le côté",
        "Sans collision",
    ),
    "surf": ("Autre / non renseigné", "Mouillée", "Neige / verglas", "Normale"),
    "plan": ("Autre / non renseigné", "Rectiligne", "Virage", "Virage en S"),
    "circ": ("Autre / non renseigné", "Chaussées séparées", "Double sens", "Sens unique", "Voies à affectation variable"),
    "situ": (
        "Accotement",
        "Autre / non renseigné",
        "Autre voie spéciale",
        "Bande d'arrêt d'urgence",
        "Chaussée",
        "Piste cyclable",
        "Trottoir",
    ),
}
FRANCE_ENTREES: tuple[str, ...] = (*FRANCE_NOMBRES, "heure", *FRANCE_MODALITES)
FRANCE_FEATURES: tuple[str, ...] = (
    *FRANCE_NOMBRES,
    "heure_sin",
    "heure_cos",
    *(f"{variable}_{modalite}" for variable, modalites in FRANCE_MODALITES.items() for modalite in modalites),
)


def adapter_france_classification(entrees: pd.DataFrame) -> pd.DataFrame:
    """Entrées humaines → 127 colonnes : nombres, heure entière sur un cercle, indicatrices 0/1 par modalité."""
    _exiger_colonnes(entrees, FRANCE_ENTREES, "france_classification")
    colonnes: dict[str, pd.Series] = {nom: _nombre(entrees[nom]) for nom in FRANCE_NOMBRES}
    angle = 2 * np.pi * _nombre(entrees["heure"]) / 24
    colonnes["heure_sin"] = np.sin(angle)
    colonnes["heure_cos"] = np.cos(angle)
    for variable, modalites in FRANCE_MODALITES.items():
        texte = entrees[variable].astype(str)
        for modalite in modalites:
            colonnes[f"{variable}_{modalite}"] = (texte == modalite).astype("int64")
    return pd.DataFrame(colonnes, index=entrees.index)[list(FRANCE_FEATURES)]


# ======================================================================================================
# Table des adaptateurs (clé = champ `adapter` de model_card.json et de api/registry/models.yaml)
# ======================================================================================================

ADAPTERS: dict[str, Adaptateur] = {
    "chicago_classification": adapter_chicago_classification,
    "collision_regression": adapter_collision_regression,
    "france_classification": adapter_france_classification,
    "metro_regression": adapter_metro_regression,
}

# Colonnes attendues en entrée et produites en sortie, pour les contrôles de l'API et des tests.
ENTREES: dict[str, tuple[str, ...]] = {
    "chicago_classification": CHICAGO_ENTREES,
    "collision_regression": HORAIRE_ENTREES,
    "france_classification": FRANCE_ENTREES,
    "metro_regression": METRO_ENTREES,
}
FEATURES: dict[str, tuple[str, ...]] = {
    "chicago_classification": CHICAGO_FEATURES,
    "collision_regression": HORAIRE_FEATURES,
    "france_classification": FRANCE_FEATURES,
    "metro_regression": METRO_FEATURES,
}
