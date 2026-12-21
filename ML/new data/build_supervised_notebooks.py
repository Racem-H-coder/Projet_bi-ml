"""
Génère et exécute les notebooks supervisés manquants du projet Road Safety.

  UK collision : classification severe_collision      | régression number_of_casualties
  UK casualty  : classification ksi                   | régression age_of_casualty
  UK driver    : classification is_young_driver       | régression age_of_driver
  UK vehicle   : classification is_leaving_carriageway| régression age_of_vehicle
  Chicago      : régression injuries_total (la classification existe déjà)
  Metro I-94   : classification charge_trafic (la régression existe déjà)

Cibles UK : mêmes définitions que les notebooks de préparation de l'équipe
(gravité <= 2 ; âge < 25 ; vehicle_leaving_carriageway > 0).
Chicago et Metro : découpage chronologique train/validation/test de l'équipe (colonne `split`).

Chaque modèle exporté est un Pipeline scikit-learn qui prend les colonnes BRUTES
(codes DfT / catégories texte) : le site web peut l'appeler directement.

Usage (depuis le dossier `new data`) :  python build_supervised_notebooks.py [--only collision_classification ...]
"""
import json, sys, textwrap
from pathlib import Path
import nbformat as nbf
from nbclient import NotebookClient

ROOT = Path(__file__).resolve().parent

# ----------------------------------------------------------------------------------------------
# Préparation spécifique à chaque tâche (code inséré tel quel dans le notebook)
# ----------------------------------------------------------------------------------------------
UK_COLLISION_LOAD = '''
col = pd.read_csv(DATA_DIR / "collision/data/uk_collision_2019plus_sample.csv", dtype=str)
col["hour"] = pd.to_numeric(col["time"].str.slice(0, 2), errors="coerce")
col["month"] = pd.to_datetime(col["date"], format="%d/%m/%Y", errors="coerce").dt.month
for c in ["collision_year", "collision_severity", "number_of_vehicles", "number_of_casualties", "speed_limit", "latitude", "longitude"]:
    col[c] = pd.to_numeric(col[c], errors="coerce")
col.loc[col["speed_limit"].isin([-1, 99]), "speed_limit"] = np.nan
'''

UK_CONTEXT_COLS = '["collision_index", "collision_year", "hour", "month", "day_of_week", "speed_limit", "road_type", "junction_detail", "light_conditions", "weather_conditions", "road_surface_conditions", "urban_or_rural_area", "number_of_vehicles", "latitude", "longitude"]'

TASKS = {
    # ------------------------------------------------------------------ COLLISION
    "collision_classification": dict(
        dataset="collision", task="classification", title="Collision UK — Classification de la gravité",
        target="severe_collision",
        target_def="1 si la collision est grave ou mortelle (`collision_severity` ≤ 2, définition du notebook de préparation), 0 sinon.",
        classes={"0": "Légère", "1": "Grave ou mortelle (KSI)"},
        load=UK_COLLISION_LOAD + '''
df = col.copy()
df[TARGET] = (df["collision_severity"] <= 2).astype(int)
''',
        num=["speed_limit", "number_of_vehicles"],
        cat=["hour", "month", "day_of_week", "first_road_class", "road_type", "junction_detail", "junction_control",
             "second_road_class", "pedestrian_crossing", "light_conditions", "weather_conditions",
             "road_surface_conditions", "special_conditions_at_site", "carriageway_hazards", "urban_or_rural_area", "trunk_road_flag"],
        excluded={"collision_severity": "définit la cible", "number_of_casualties": "conséquence de la collision (connue après)",
                  "police_force, latitude, longitude": "identifiants géographiques, gardés seulement pour la carte des prédictions"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    "collision_regression": dict(
        dataset="collision", task="regression", title="Collision UK — Régression du nombre de victimes",
        target="number_of_casualties", count_target=True,
        target_def="Nombre de victimes de la collision (variable de comptage, souvent 1).",
        load=UK_COLLISION_LOAD + '''
df = col[col["number_of_casualties"].notna() & (col["number_of_casualties"] >= 1)].copy()
df[TARGET] = df["number_of_casualties"]
''',
        num=["speed_limit", "number_of_vehicles"],
        cat=["hour", "month", "day_of_week", "first_road_class", "road_type", "junction_detail", "junction_control",
             "second_road_class", "pedestrian_crossing", "light_conditions", "weather_conditions",
             "road_surface_conditions", "special_conditions_at_site", "carriageway_hazards", "urban_or_rural_area", "trunk_road_flag"],
        excluded={"collision_severity": "conséquence (gravité), connue après la collision"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    # ------------------------------------------------------------------ CASUALTY
    "casualty_classification": dict(
        dataset="casualty", task="classification", title="Casualty UK — Classification KSI des victimes",
        target="ksi",
        target_def="1 si la victime est tuée ou grièvement blessée (`casualty_severity` ≤ 2, définition du notebook de préparation), 0 sinon.",
        classes={"0": "Blessure légère", "1": "Tuée ou grièvement blessée (KSI)"},
        load=UK_COLLISION_LOAD + f'''
cas = pd.read_csv(DATA_DIR / "casualty/data/uk_casualty_2019plus_sample.csv", dtype=str)
df = cas.merge(col[{UK_CONTEXT_COLS}].drop(columns=["collision_year"]), on="collision_index", how="inner")
df["casualty_severity"] = pd.to_numeric(df["casualty_severity"], errors="coerce")
df["age_of_casualty"] = pd.to_numeric(df["age_of_casualty"], errors="coerce").where(lambda s: s >= 0)
df[TARGET] = (df["casualty_severity"] <= 2).astype(int)
''',
        num=["age_of_casualty", "speed_limit", "number_of_vehicles"],
        cat=["casualty_class", "sex_of_casualty", "pedestrian_location", "pedestrian_movement", "car_passenger",
             "bus_or_coach_passenger", "casualty_type", "casualty_imd_decile", "hour", "day_of_week", "road_type",
             "junction_detail", "light_conditions", "weather_conditions", "road_surface_conditions", "urban_or_rural_area"],
        excluded={"casualty_severity, enhanced_casualty_severity, casualty_injury_based, casualty_adjusted_severity_*": "définissent ou recopient la cible",
                  "age_band_of_casualty": "redondant avec l'âge", "number_of_casualties, collision_severity": "conséquences de la collision"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    "casualty_regression": dict(
        dataset="casualty", task="regression", title="Casualty UK — Régression de l'âge des victimes",
        target="age_of_casualty",
        target_def="Âge de la victime (années), estimé à partir du contexte de la collision et du rôle de la victime.",
        load=UK_COLLISION_LOAD + f'''
cas = pd.read_csv(DATA_DIR / "casualty/data/uk_casualty_2019plus_sample.csv", dtype=str)
df = cas.merge(col[{UK_CONTEXT_COLS}].drop(columns=["collision_year"]), on="collision_index", how="inner")
df[TARGET] = pd.to_numeric(df["age_of_casualty"], errors="coerce")
df = df[df[TARGET].between(0, 100)].copy()
''',
        num=["speed_limit", "number_of_vehicles"],
        cat=["casualty_class", "sex_of_casualty", "pedestrian_location", "pedestrian_movement", "car_passenger",
             "bus_or_coach_passenger", "casualty_type", "casualty_imd_decile", "hour", "day_of_week", "road_type",
             "light_conditions", "weather_conditions", "road_surface_conditions", "urban_or_rural_area"],
        excluded={"age_band_of_casualty": "tranche d'âge = la cible", "casualty_severity": "conséquence"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    # ------------------------------------------------------------------ DRIVER
    "driver_classification": dict(
        dataset="driver", task="classification", title="Driver UK — Classification jeune conducteur",
        target="is_young_driver",
        target_def="1 si le conducteur a moins de 25 ans (`age_of_driver` < 25, définition du notebook de préparation), 0 sinon. Âges inconnus exclus.",
        classes={"0": "25 ans et plus", "1": "Moins de 25 ans"},
        load=UK_COLLISION_LOAD + f'''
veh = pd.read_csv(DATA_DIR / "vehicle/data/uk_vehicle_driver_2019plus_sample.csv", dtype=str)
df = veh.merge(col[{UK_CONTEXT_COLS}].drop(columns=["collision_year"]), on="collision_index", how="inner")
df["age_of_driver"] = pd.to_numeric(df["age_of_driver"], errors="coerce")
df = df[df["age_of_driver"].between(10, 100)].copy()
for c in ["engine_capacity_cc", "age_of_vehicle"]:
    df[c] = pd.to_numeric(df[c], errors="coerce").where(lambda s: s >= 0)
df[TARGET] = (df["age_of_driver"] < 25).astype(int)
''',
        num=["engine_capacity_cc", "age_of_vehicle", "speed_limit", "number_of_vehicles"],
        cat=["sex_of_driver", "journey_purpose_of_driver", "driver_imd_decile", "vehicle_type", "propulsion_code",
             "vehicle_manoeuvre", "hour", "day_of_week", "road_type", "light_conditions", "weather_conditions",
             "road_surface_conditions", "urban_or_rural_area"],
        excluded={"age_of_driver, age_band_of_driver": "définissent la cible (présentes par erreur dans ml_ready_driver.csv : à ne pas utiliser pour cette cible)",
                  "generic_make_model, lsoa_of_driver": "texte libre / identifiant à forte cardinalité"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    "driver_regression": dict(
        dataset="driver", task="regression", title="Driver UK — Régression de l'âge du conducteur",
        target="age_of_driver",
        target_def="Âge du conducteur impliqué (années).",
        load=UK_COLLISION_LOAD + f'''
veh = pd.read_csv(DATA_DIR / "vehicle/data/uk_vehicle_driver_2019plus_sample.csv", dtype=str)
df = veh.merge(col[{UK_CONTEXT_COLS}].drop(columns=["collision_year"]), on="collision_index", how="inner")
df[TARGET] = pd.to_numeric(df["age_of_driver"], errors="coerce")
df = df[df[TARGET].between(10, 100)].copy()
for c in ["engine_capacity_cc", "age_of_vehicle"]:
    df[c] = pd.to_numeric(df[c], errors="coerce").where(lambda s: s >= 0)
''',
        num=["engine_capacity_cc", "age_of_vehicle", "speed_limit", "number_of_vehicles"],
        cat=["sex_of_driver", "journey_purpose_of_driver", "driver_imd_decile", "vehicle_type", "propulsion_code",
             "vehicle_manoeuvre", "hour", "day_of_week", "road_type", "light_conditions", "weather_conditions",
             "road_surface_conditions", "urban_or_rural_area"],
        excluded={"age_band_of_driver": "tranche d'âge = la cible"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    # ------------------------------------------------------------------ VEHICLE
    "vehicle_classification": dict(
        dataset="vehicle", task="classification", title="Vehicle UK — Classification sortie de chaussée",
        target="is_leaving_carriageway",
        target_def="1 si le véhicule a quitté la chaussée (`vehicle_leaving_carriageway` > 0, définition du notebook de préparation), 0 sinon. Codes inconnus (-1, 9) exclus.",
        classes={"0": "Reste sur la chaussée", "1": "Sort de la chaussée"},
        load=UK_COLLISION_LOAD + f'''
veh = pd.read_csv(DATA_DIR / "vehicle/data/uk_vehicle_driver_2019plus_sample.csv", dtype=str)
df = veh.merge(col[{UK_CONTEXT_COLS}].drop(columns=["collision_year"]), on="collision_index", how="inner")
df["vehicle_leaving_carriageway"] = pd.to_numeric(df["vehicle_leaving_carriageway"], errors="coerce")
df = df[df["vehicle_leaving_carriageway"].between(0, 8)].copy()
df["age_of_driver"] = pd.to_numeric(df["age_of_driver"], errors="coerce").where(lambda s: s >= 0)
for c in ["engine_capacity_cc", "age_of_vehicle"]:
    df[c] = pd.to_numeric(df[c], errors="coerce").where(lambda s: s >= 0)
df[TARGET] = (df["vehicle_leaving_carriageway"] > 0).astype(int)
''',
        num=["age_of_driver", "engine_capacity_cc", "age_of_vehicle", "speed_limit", "number_of_vehicles"],
        cat=["vehicle_type", "towing_and_articulation", "vehicle_manoeuvre", "vehicle_location_restricted_lane",
             "junction_location", "vehicle_left_hand_drive", "propulsion_code", "sex_of_driver", "journey_purpose_of_driver",
             "hour", "day_of_week", "road_type", "light_conditions", "weather_conditions", "road_surface_conditions", "urban_or_rural_area"],
        excluded={"vehicle_leaving_carriageway": "définit la cible",
                  "skidding_and_overturning, hit_object_in_carriageway, hit_object_off_carriageway, first_point_of_impact": "conséquences de l'accident (fuite de cible)"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    "vehicle_regression": dict(
        dataset="vehicle", task="regression", title="Vehicle UK — Régression de l'âge du véhicule",
        target="age_of_vehicle",
        target_def="Âge du véhicule impliqué (années) : profil du parc automobile accidenté.",
        load=UK_COLLISION_LOAD + f'''
veh = pd.read_csv(DATA_DIR / "vehicle/data/uk_vehicle_driver_2019plus_sample.csv", dtype=str)
df = veh.merge(col[{UK_CONTEXT_COLS}].drop(columns=["collision_year"]), on="collision_index", how="inner")
df[TARGET] = pd.to_numeric(df["age_of_vehicle"], errors="coerce")
df = df[df[TARGET].between(0, 60)].copy()
df["age_of_driver"] = pd.to_numeric(df["age_of_driver"], errors="coerce").where(lambda s: s >= 0)
df["engine_capacity_cc"] = pd.to_numeric(df["engine_capacity_cc"], errors="coerce").where(lambda s: s >= 0)
''',
        num=["collision_year", "age_of_driver", "engine_capacity_cc", "speed_limit"],
        cat=["vehicle_type", "propulsion_code", "towing_and_articulation", "vehicle_left_hand_drive", "sex_of_driver",
             "journey_purpose_of_driver", "driver_imd_decile", "urban_or_rural_area", "road_type", "hour", "day_of_week"],
        excluded={"generic_make_model": "texte libre (fuite indirecte via le modèle exact)"},
        group="collision_index", meta=["collision_index", "collision_year", "latitude", "longitude"],
    ),
    # ------------------------------------------------------------------ CHICAGO
    "chicago_regression": dict(
        dataset="chicago", task="regression", title="Chicago 2024 — Régression du nombre de blessés",
        target="injuries_total", count_target=True,
        target_def="Nombre total de blessés de l'accident (`injuries_total`, = `target_regression` de la préparation). Comptage avec beaucoup de zéros.",
        load='''
df = pd.read_csv(DATA_DIR / "chicago/notebook output/preparation/cleaned_data.csv", low_memory=False)
df[TARGET] = pd.to_numeric(df["target_regression"], errors="coerce")
df = df[df[TARGET].notna()].copy()
''',
        num=["posted_speed_limit", "num_units", "latitude", "longitude"],
        cat=["crash_hour", "crash_day_of_week", "crash_month", "first_crash_type", "trafficway_type", "traffic_control_device",
             "weather_condition", "lighting_condition", "alignment", "roadway_surface_cond", "road_defect", "intersection_related_i"],
        excluded={"injuries_*, most_severe_injury, crash_type, damage": "conséquences (fuite de cible)",
                  "prim/sec_contributory_cause, date_police_notified, report_type": "connues après enquête"},
        split_col="split", meta=["crash_record_id", "crash_date", "latitude", "longitude"],
    ),
    # ------------------------------------------------------------------ METRO
    "metro_classification": dict(
        dataset="metro", task="classification", title="Metro I-94 — Classification de la charge de trafic",
        target="charge_trafic", multiclass=True,
        target_def="Charge de trafic horaire : 0 = faible (< 2 213 véh/h), 1 = moyenne, 2 = forte (≥ 4 571 véh/h). Seuils = terciles calculés sur le train par la préparation de l'équipe, figés.",
        classes={"0": "Faible", "1": "Moyenne", "2": "Forte"},
        load='''
df = pd.read_csv(DATA_DIR / "metro/notebook output/preparation/cleaned_data.csv", keep_default_na=False, na_values=[""])
df[TARGET] = df["target_classification"].astype(int)
# rain_1h / snow_1h : valeurs déjà nettoyées par la préparation (pluie aberrante de 9 831 mm traitée)
''',
        num=["temp_c", "rain_1h", "snow_1h", "clouds_all"],
        cat=["hour", "weekday", "month", "weather_main", "is_holiday"],
        excluded={"target_regression (traffic_volume)": "c'est la réponse : la donner au modèle serait une fuite"},
        split_col="split", meta=["observation_date", "target_regression"],
    ),
}

# ----------------------------------------------------------------------------------------------
# Code commun des notebooks
# ----------------------------------------------------------------------------------------------
IMPORTS = '''
import json, time, warnings
from datetime import datetime, timezone
from pathlib import Path
import numpy as np, pandas as pd
import matplotlib.pyplot as plt, seaborn as sns
import joblib, sklearn
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.model_selection import GroupShuffleSplit
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.linear_model import LogisticRegression, Ridge, PoissonRegressor
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor, HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.inspection import permutation_importance
from sklearn import metrics as M
warnings.filterwarnings("ignore")
sns.set_theme(style="whitegrid")
SEED = 42
np.random.seed(SEED)

# Dossier `new data` : ce notebook est dans new data/<dataset>/<tâche>/
DATA_DIR = Path.cwd().resolve().parents[1]
print("sklearn", sklearn.__version__, "| dossier données :", DATA_DIR)
'''

SPLIT_GROUP = '''
# Découpage 70 / 15 / 15 en gardant chaque collision dans une seule partition (pas de fuite entre victimes/véhicules d'un même accident)
gss = GroupShuffleSplit(n_splits=1, test_size=0.30, random_state=SEED)
tr_idx, rest_idx = next(gss.split(df, groups=df[GROUP]))
rest = df.iloc[rest_idx]
gss2 = GroupShuffleSplit(n_splits=1, test_size=0.50, random_state=SEED)
va_i, te_i = next(gss2.split(rest, groups=rest[GROUP]))
df["split"] = "train"
df.loc[rest.index[va_i], "split"] = "validation"
df.loc[rest.index[te_i], "split"] = "test"
'''

SPLIT_TEAM = '''
# Découpage chronologique déjà défini par la préparation de l'équipe (colonne `split`) : on le réutilise tel quel
df["split"] = df["split"].str.strip()
'''

PREP = '''
X_COLS = NUM_COLS + CAT_COLS
for c in CAT_COLS:   # codes traités comme des catégories texte ; -1 = donnée manquante DfT
    df[c] = df[c].astype("string").str.replace(r"\\.0$", "", regex=True).fillna("-1")
    df[c] = df[c].astype(object)
for c in NUM_COLS:
    df[c] = pd.to_numeric(df[c], errors="coerce")

train, val, test = (df[df["split"] == s] for s in ["train", "validation", "test"])
X_tr, y_tr = train[X_COLS], train[TARGET]
X_va, y_va = val[X_COLS], val[TARGET]
X_te, y_te = test[X_COLS], test[TARGET]
print(f"train {len(train):,} | validation {len(val):,} | test {len(test):,}")
display(df[TARGET].describe() if TASK == "regression" else df[TARGET].value_counts(normalize=True).rename("part").round(3))

def make_preprocessor():
    num = Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())])
    cat = Pipeline([("imputer", SimpleImputer(strategy="most_frequent")),
                    ("onehot", OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=30, sparse_output=False))])
    return ColumnTransformer([("num", num, NUM_COLS), ("cat", cat, CAT_COLS)])
'''

CLASSIF = '''
multiclass = len(CLASSES) > 2
candidates = {
    "Baseline (classe majoritaire)": DummyClassifier(strategy="prior"),
    "Régression logistique (équilibrée)": LogisticRegression(max_iter=3000, C=1.0, class_weight="balanced"),
    "Random Forest (équilibrée)": RandomForestClassifier(n_estimators=150, min_samples_leaf=20, max_features="sqrt",
                                                       class_weight="balanced_subsample", n_jobs=-1, random_state=SEED),
    "HistGradientBoosting (équilibré)": HistGradientBoostingClassifier(max_iter=300, learning_rate=0.08, max_leaf_nodes=31,
                                                                       class_weight="balanced", random_state=SEED),
}

def scores(y, proba, pred):
    s = {"Accuracy": M.accuracy_score(y, pred), "Balanced accuracy": M.balanced_accuracy_score(y, pred),
         "Macro-F1": M.f1_score(y, pred, average="macro")}
    if multiclass:
        s["ROC-AUC (OvR)"] = M.roc_auc_score(y, proba, multi_class="ovr")
    else:
        s.update({"Precision (classe 1)": M.precision_score(y, pred, zero_division=0), "Recall (classe 1)": M.recall_score(y, pred),
                  "F1 (classe 1)": M.f1_score(y, pred), "ROC-AUC": M.roc_auc_score(y, proba[:, 1]),
                  "PR-AUC": M.average_precision_score(y, proba[:, 1])})
    return s

rows, fitted = [], {}
for name, est in candidates.items():
    t0 = time.time()
    pipe = Pipeline([("prep", make_preprocessor()), ("model", est)]).fit(X_tr, y_tr)
    fitted[name] = pipe
    for part, X, y in [("validation", X_va, y_va), ("test", X_te, y_te)]:
        proba = pipe.predict_proba(X); pred = pipe.predict(X)
        rows.append({"Modèle": name, "Jeu": part, **scores(y, proba, pred), "Temps (s)": round(time.time() - t0, 2)})
res = pd.DataFrame(rows)
SELECT = "Macro-F1" if multiclass else "PR-AUC"
display(res.round(4))
'''

CLASSIF_CHAMP = '''
val_rank = res[(res["Jeu"] == "validation") & (~res["Modèle"].str.startswith("Baseline"))].sort_values(SELECT, ascending=False)
champion = val_rank.iloc[0]["Modèle"]
model = fitted[champion]
print("Champion (choisi sur la validation, critère", SELECT, ") :", champion)

threshold = None
if not multiclass:   # seuil de décision optimisé pour le F1 de la classe 1 sur la VALIDATION uniquement
    p_va = model.predict_proba(X_va)[:, 1]
    grid = np.linspace(0.05, 0.95, 91)
    f1s = [M.f1_score(y_va, (p_va >= t).astype(int)) for t in grid]
    threshold = float(grid[int(np.argmax(f1s))])
    print(f"Seuil retenu (validation) : {threshold:.2f}")
    proba_te = model.predict_proba(X_te); pred_te = (proba_te[:, 1] >= threshold).astype(int)
else:
    proba_te = model.predict_proba(X_te); pred_te = proba_te.argmax(1)
test_scores = scores(y_te, proba_te, pred_te)
print(json.dumps({k: round(float(v), 4) for k, v in test_scores.items()}, indent=1, ensure_ascii=False))
print(M.classification_report(y_te, pred_te, target_names=list(CLASSES.values())))
'''

CLASSIF_FIGS = '''
FIG = OUT / "figures"; FIG.mkdir(parents=True, exist_ok=True)
# 1. Comparaison des modèles
plt.figure(figsize=(9, 4))
sns.barplot(data=res[res["Jeu"] == "test"], y="Modèle", x=SELECT, color="#2E6FBD")
plt.title(f"Comparaison des modèles sur le test ({SELECT})"); plt.tight_layout(); plt.savefig(FIG / "1_comparaison_modeles.png", dpi=140); plt.show()
# 2. Matrice de confusion du champion
cm = M.confusion_matrix(y_te, pred_te, normalize="true")
plt.figure(figsize=(5.5, 4.5))
sns.heatmap(cm, annot=True, fmt=".2f", cmap="Blues", xticklabels=list(CLASSES.values()), yticklabels=list(CLASSES.values()))
plt.xlabel("Prédit"); plt.ylabel("Réel"); plt.title(f"Matrice de confusion normalisée — {champion}")
plt.tight_layout(); plt.savefig(FIG / "2_matrice_confusion.png", dpi=140); plt.show()
# 3. Courbes ROC et Précision-Rappel (binaire)
if not multiclass:
    fig, ax = plt.subplots(1, 2, figsize=(12, 4.5))
    for name, pipe in fitted.items():
        p = pipe.predict_proba(X_te)[:, 1]
        fpr, tpr, _ = M.roc_curve(y_te, p); ax[0].plot(fpr, tpr, label=f"{name} ({M.auc(fpr, tpr):.3f})")
        pr, rc, _ = M.precision_recall_curve(y_te, p); ax[1].plot(rc, pr, label=f"{name} ({M.average_precision_score(y_te, p):.3f})")
    ax[0].plot([0, 1], [0, 1], "k--", lw=.8); ax[0].set(title="Courbes ROC (test)", xlabel="Taux de faux positifs", ylabel="Taux de vrais positifs")
    ax[1].set(title="Courbes Précision-Rappel (test)", xlabel="Rappel", ylabel="Précision")
    for a in ax: a.legend(fontsize=7)
    plt.tight_layout(); plt.savefig(FIG / "3_roc_precision_rappel.png", dpi=140); plt.show()
'''

REGR = '''
COUNT = TARGET_IS_COUNT
candidates = {"Baseline (moyenne)": DummyRegressor(strategy="mean"),
              "Ridge (alpha=1)": Ridge(alpha=1.0)}
if COUNT:
    candidates["Régression de Poisson"] = PoissonRegressor(alpha=1e-4, max_iter=1000)
candidates["Random Forest"] = RandomForestRegressor(n_estimators=120, min_samples_leaf=20, max_features=0.5, n_jobs=-1, random_state=SEED)
candidates["HistGradientBoosting" + (" (Poisson)" if COUNT else "")] = HistGradientBoostingRegressor(
    loss="poisson" if COUNT else "squared_error", max_iter=400, learning_rate=0.06, max_leaf_nodes=31, random_state=SEED)

def scores(y, pred):
    s = {"MAE": M.mean_absolute_error(y, pred), "RMSE": float(np.sqrt(M.mean_squared_error(y, pred))), "R²": M.r2_score(y, pred)}
    if COUNT:
        s["Déviance de Poisson"] = M.mean_poisson_deviance(y, np.clip(pred, 1e-6, None))
    return s

rows, fitted = [], {}
for name, est in candidates.items():
    t0 = time.time()
    pipe = Pipeline([("prep", make_preprocessor()), ("model", est)]).fit(X_tr, y_tr)
    fitted[name] = pipe
    for part, X, y in [("validation", X_va, y_va), ("test", X_te, y_te)]:
        rows.append({"Modèle": name, "Jeu": part, **scores(y, pipe.predict(X)), "Temps (s)": round(time.time() - t0, 2)})
res = pd.DataFrame(rows)
SELECT = "Déviance de Poisson" if COUNT else "MAE"
display(res.round(4))
'''

REGR_CHAMP = '''
val_rank = res[(res["Jeu"] == "validation") & (~res["Modèle"].str.startswith("Baseline"))].sort_values(SELECT)
champion = val_rank.iloc[0]["Modèle"]
model = fitted[champion]
threshold = None
pred_te = model.predict(X_te)
test_scores = scores(y_te, pred_te)
print("Champion (choisi sur la validation, critère", SELECT, ") :", champion)
print(json.dumps({k: round(float(v), 4) for k, v in test_scores.items()}, indent=1, ensure_ascii=False))
base = res[(res["Jeu"] == "test") & res["Modèle"].str.startswith("Baseline")].iloc[0]
print(f"Gain de MAE vs baseline : {100 * (1 - test_scores['MAE'] / base['MAE']):.1f} %")
'''

REGR_FIGS = '''
FIG = OUT / "figures"; FIG.mkdir(parents=True, exist_ok=True)
plt.figure(figsize=(9, 4))
sns.barplot(data=res[res["Jeu"] == "test"], y="Modèle", x="MAE", color="#2E6FBD")
plt.title("Comparaison des modèles sur le test (MAE, plus bas = mieux)"); plt.tight_layout(); plt.savefig(FIG / "1_comparaison_modeles.png", dpi=140); plt.show()
fig, ax = plt.subplots(1, 2, figsize=(12, 4.5))
idx = np.random.RandomState(SEED).choice(len(y_te), min(4000, len(y_te)), replace=False)
ax[0].scatter(np.asarray(y_te)[idx], pred_te[idx], s=6, alpha=.35, color="#2E6FBD")
lim = [float(min(y_te.min(), pred_te.min())), float(max(y_te.max(), pred_te.max()))]
ax[0].plot(lim, lim, "--", color="#E4572E"); ax[0].set(title=f"Réel vs prédit — {champion}", xlabel="Réel", ylabel="Prédit")
sns.histplot(np.asarray(y_te) - pred_te, bins=60, ax=ax[1], color="#2A9D8F"); ax[1].set(title="Distribution des résidus (réel − prédit)")
plt.tight_layout(); plt.savefig(FIG / "2_reel_vs_predit_residus.png", dpi=140); plt.show()
'''

IMPORTANCE = '''
# Importance par permutation sur les variables BRUTES (une barre = une variable du formulaire)
sub = X_te.sample(min(4000, len(X_te)), random_state=SEED)
scoring = ("average_precision" if (TASK == "classification" and len(CLASSES) == 2)
           else "f1_macro" if TASK == "classification" else "neg_mean_absolute_error")
pi = permutation_importance(model, sub, y_te.loc[sub.index], n_repeats=5, random_state=SEED, scoring=scoring, n_jobs=-1)
imp = pd.DataFrame({"variable": X_COLS, "importance": pi.importances_mean, "ecart_type": pi.importances_std}).sort_values("importance", ascending=False)
display(imp.head(15).round(4))
plt.figure(figsize=(8, 5))
sns.barplot(data=imp.head(15), y="variable", x="importance", color="#E4572E")
plt.title(f"Importance par permutation (top 15) — {champion}"); plt.tight_layout(); plt.savefig(FIG / "4_importance_variables.png", dpi=140); plt.show()
'''

EXPORT = '''
# ------------------------------------------------------------------ Exports pour le site web
codes = pd.read_csv(DATA_DIR.parent.parent / "Projet Data werehouse" / "Data" / "CODES_DFT.csv", sep=";", encoding="utf-8-sig", dtype=str) \\
        if (DATA_DIR.parent.parent / "Projet Data werehouse" / "Data" / "CODES_DFT.csv").exists() else None
def label_of(field, code):
    if codes is None: return None
    m = codes[(codes["champ"] == field) & (codes["code"] == str(code))]
    return None if m.empty else m["libelle"].iloc[0]

schema = []
for c in NUM_COLS:
    s = train[c].dropna()
    schema.append({"name": c, "type": "number", "min": float(s.quantile(.01)), "max": float(s.quantile(.99)),
                   "abs_min": float(s.min()), "abs_max": float(s.max()), "default": float(s.median()), "integer": bool((s.round() == s).all())})
for c in CAT_COLS:
    vc = train[c].value_counts()
    vals = [{"value": str(v), "label": label_of(c, v), "count": int(n)} for v, n in vc.items() if n >= 30]
    schema.append({"name": c, "type": "category", "default": str(vc.index[0]), "values": vals})

joblib.dump(model, OUT / "model.joblib", compress=3)
res.to_csv(OUT / "metrics.csv", index=False)
imp.to_csv(OUT / "feature_importance.csv", index=False)
keep = [c for c in dict.fromkeys(META + X_COLS) if c in test.columns]
pred = test[keep].copy()
pred["y_true"] = y_te.values
if TASK == "classification":
    pred["y_pred"] = pred_te
    for i, k in enumerate(CLASSES): pred[f"proba_{k}"] = proba_te[:, i]
else:
    pred["y_pred"] = pred_te
pred.to_csv(OUT / "predictions_test.csv", index=False)

card = {
    "id": f"{DATASET}_{TASK}", "dataset": DATASET, "task": TASK, "title": TITLE,
    "target": {"name": TARGET, "definition": TARGET_DEF, "classes": CLASSES if TASK == "classification" else None, "count": bool(TARGET_IS_COUNT)},
    "champion": champion, "selection_metric": SELECT, "decision_threshold": threshold,
    "metrics_test": {k: float(v) for k, v in test_scores.items()},
    "baseline_test": {k: float(v) for k, v in res[(res["Jeu"] == "test") & res["Modèle"].str.startswith("Baseline")].iloc[0].items() if k not in ("Modèle", "Jeu")},
    "sizes": {"train": len(train), "validation": len(val), "test": len(test)},
    "inputs": schema, "excluded_features": EXCLUDED,
    "files": {"model": "model.joblib", "metrics": "metrics.csv", "predictions": "predictions_test.csv",
              "importance": "feature_importance.csv", "figures": sorted(p.name for p in FIG.glob("*.png"))},
    "provenance": {"notebook": NOTEBOOK_NAME, "generated_by": "build_supervised_notebooks.py (Claude, à la demande de l'équipe)",
                   "sklearn": sklearn.__version__, "created_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"), "seed": SEED},
}
(OUT / "model_card.json").write_text(json.dumps(card, indent=2, ensure_ascii=False), encoding="utf-8")
print("Exports :", sorted(p.name for p in OUT.iterdir()))

# Vérification : le modèle rechargé redonne les mêmes prédictions sur 5 lignes brutes
reloaded = joblib.load(OUT / "model.joblib")
chk = X_te.head(5)
a = reloaded.predict_proba(chk) if TASK == "classification" else reloaded.predict(chk)
b = model.predict_proba(chk) if TASK == "classification" else model.predict(chk)
assert np.allclose(a, b), "Le modèle rechargé ne reproduit pas les prédictions"
print("Rechargement vérifié ✔")
'''


def md(t): return nbf.v4.new_markdown_cell(textwrap.dedent(t).strip())
def code(t): return nbf.v4.new_code_cell(textwrap.dedent(t).strip())


def build(key, cfg):
    ds, task = cfg["dataset"], cfg["task"]
    nb_dir = ROOT / ds / task
    nb_dir.mkdir(parents=True, exist_ok=True)
    nb_name = f"{task}_{ds}.ipynb"
    out_rel = f"{ds}/notebook output/{task}"
    is_clf = task == "classification"
    nb = nbf.v4.new_notebook()
    nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    excl = "\n".join(f"- `{k}` : {v}" for k, v in cfg["excluded"].items())
    cells = [
        md(f"""
        # {cfg['title']}
        **Projet Road Safety — Data Warehouse & Machine Learning (ESPRIT)**

        **Cible** `{cfg['target']}` : {cfg['target_def']}

        **Démarche** : chargement → construction de la cible → exclusion des variables qui fuient la réponse → découpage train / validation / test
        → pipeline de préparation (imputation, standardisation, one-hot) **ajusté sur le train seulement** → comparaison à une baseline
        → choix du champion **sur la validation** → évaluation finale **sur le test** → importance des variables → export pour le site web.

        **Variables exclues** :
        {excl}
        """),
        code(IMPORTS),
        md("## 1. Configuration"),
        code(f"""
        DATASET, TASK = {ds!r}, {task!r}
        TITLE = {cfg['title']!r}
        TARGET = {cfg['target']!r}
        TARGET_DEF = {cfg['target_def']!r}
        TARGET_IS_COUNT = {bool(cfg.get('count_target'))!r}
        CLASSES = {cfg.get('classes')!r}
        NUM_COLS = {cfg['num']!r}
        CAT_COLS = {cfg['cat']!r}
        EXCLUDED = {cfg['excluded']!r}
        GROUP = {cfg.get('group')!r}
        META = {cfg['meta']!r}
        NOTEBOOK_NAME = {nb_name!r}
        OUT = DATA_DIR / {out_rel!r}
        OUT.mkdir(parents=True, exist_ok=True)
        """),
        md("## 2. Chargement et construction de la cible"),
        code(cfg["load"] + '\nprint(df.shape)\ndf.head(3)'),
        md("## 3. Découpage train / validation / test"),
        code(SPLIT_TEAM if cfg.get("split_col") else SPLIT_GROUP),
        md("## 4. Préparation (pipeline scikit-learn ajusté sur le train uniquement)"),
        code(PREP),
        md("## 5. Entraînement et comparaison des modèles"),
        code(CLASSIF if is_clf else REGR),
        md("## 6. Choix du champion (validation) et évaluation finale (test)"),
        code(CLASSIF_CHAMP if is_clf else REGR_CHAMP),
        md("## 7. Visualisations"),
        code(CLASSIF_FIGS if is_clf else REGR_FIGS),
        md("## 8. Importance des variables"),
        code(IMPORTANCE),
        md("## 9. Export du modèle et de sa fiche (consommés par l'API du site)"),
        code(EXPORT),
        md("""
        ## 10. Limites
        - Données d'accidents **déclarés** : le modèle décrit la situation *conditionnellement à un accident*, pas un risque par trajet.
        - Corrélation ≠ causalité : l'importance d'une variable n'est pas un effet causal.
        - Échantillon UK : 160 000 collisions tirées au hasard parmi les collisions 2019+ (graine 42), victimes et véhicules associés.
        """),
    ]
    nb.cells = cells
    path = nb_dir / nb_name
    print(f"▶ {key} : exécution de {path.relative_to(ROOT)}", flush=True)
    NotebookClient(nb, timeout=1800, kernel_name="python3", resources={"metadata": {"path": str(nb_dir)}}).execute()
    nbf.write(nb, path)
    print(f"✔ {key}", flush=True)


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--only") + 1:] if "--only" in sys.argv else list(TASKS)
    for k in only:
        build(k, TASKS[k])
