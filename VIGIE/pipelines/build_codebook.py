"""Dictionnaire des codes DfT et libellés français des formulaires de prédiction.

Entrées (lecture seule) :
  - ``DATA_DW/CODES_DFT.csv`` (colonnes ``champ;code;libelle;cle``, séparateur ``;``, UTF-8 avec BOM) ;
  - les fiches ``ML_NEW/<dataset>/notebook output/<tâche>/model_card.json`` (``inputs[].values``) ;
  - pour les deux modèles des ateliers (``MODELES_ATELIERS``), la fiche versionnée ``api/artifacts/<id>/model_card.json``
    écrite par ``export_ateliers.py`` : ``ML_NEW`` ne les contient pas, ou garde l'ancien ``collision_regression`` ;
  - les valeurs distinctes des colonnes catégorielles des deux modèles d'origine de l'équipe
    (Chicago classification, Metro régression), lues dans les fichiers de préparation et de prédictions ;
  - les tables de traduction versionnées de ``pipelines/traductions/`` (c'est là que vit la traduction).

Sorties :
  - ``api/registry/codebook.json`` : transcription fidèle de ``CODES_DFT.csv`` (champ -> code -> libellé anglais) ;
  - ``web/src/i18n/libelles_fr.json`` : variable -> valeur -> ``{fr, en}`` ;
  - ``web/src/i18n/variables_fr.json`` : libellé, aide, unité et groupe de chaque variable, cibles, datasets.

Le script échoue, avec la liste complète des manques, dès qu'une valeur présente dans une fiche ou dans les
données d'un modèle d'équipe n'a pas de traduction, ou qu'une variable d'entrée n'a pas de libellé.

Lancement, depuis la racine : ``PYTHONUTF8=1 .venv\\Scripts\\python.exe -m pipelines.build_codebook``
"""

from __future__ import annotations

import csv
import re
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pipelines.common import RACINE, ecrire_json, lire_json, sortie, source

SCRIPT = "pipelines/build_codebook.py"
DOSSIER_TRADUCTIONS = RACINE / "pipelines" / "traductions"
DOSSIER_I18N = RACINE / "web" / "src" / "i18n"

DATASETS = ("collision", "casualty", "driver", "vehicle", "chicago", "metro", "france")
TACHES = ("classification", "regression")

# Modèles produits par export_ateliers.py : leur fiche fait foi dans le projet, pas dans ML_NEW.
MODELES_ATELIERS = ("collision_regression", "france_classification")

GROUPES = ("Contexte", "Route", "Conditions", "Véhicule", "Conducteur", "Victime", "Temps", "Lieu", "Météo")
UNITES = ("mph", "km/h", "ans", "cm³", "°C", "K", "mm", "%", "véh/h", "h", "°")
UNITES_CIBLES = (*UNITES, "victimes", "blessés", "collisions/h")

CIBLES_ATTENDUES = (
    "severe_collision",
    "ksi",
    "is_young_driver",
    "is_leaving_carriageway",
    "accident_avec_blesse",
    "charge_trafic",
    "collisions_par_heure",
    "usager_blesse",
    "age_of_casualty",
    "age_of_driver",
    "age_of_vehicle",
    "injuries_total",
    "traffic_volume",
)

COLONNES_CHICAGO = (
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

# Les deux modèles d'origine de l'équipe n'ont pas de fiche dans les sources : leurs variables catégorielles
# sont lues dans ces fichiers (chemins relatifs à ML_NEW), valeurs distinctes non vides seulement.
SOURCES_EQUIPE: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("chicago/notebook output/preparation/cleaned_data.csv", COLONNES_CHICAGO),
    ("chicago/notebook output/classification/classification_predictions_test.csv", COLONNES_CHICAGO),
    ("metro/notebook output/preparation/cleaned_data.csv", ("weather_main", "is_holiday", "holiday")),
)

# Entrées humaines des deux modèles d'équipe (et variantes de nommage possibles de l'adaptateur).
ENTREES_EQUIPE: dict[str, tuple[str, ...]] = {
    "chicago_classification": (
        "posted_speed_limit",
        "num_units",
        "crash_hour",
        "crash_day_of_week",
        "crash_month",
        "latitude",
        "longitude",
        *COLONNES_CHICAGO,
    ),
    "metro_regression": (
        "hour",
        "weekday",
        "month",
        "temp_c",
        "rain_mm",
        "snow_mm",
        "clouds_all",
        "weather_main",
        "is_holiday",
        "rain_1h",
        "snow_1h",
        "temp",
        "holiday",
    ),
}

ValeursParVariable = dict[str, dict[str, str | None]]


class ErreurCodebook(RuntimeError):
    """Source incohérente ou table de traduction incomplète : le message liste tout ce qu'il faut corriger."""


# ---------------------------------------------------------------------------------------------------------
# Outils de texte
# ---------------------------------------------------------------------------------------------------------

_INSECABLE = "\u00a0"
_AVANT_UNITE = re.compile(r"(?<=\d) (?=(?:%|cm³|cm|mm|km|m|t|h|ans|mph|K|°C|places)(?![\w³]))")
_AVANT_PONCTUATION = re.compile(r" (?=[:;?!»])")
_APRES_GUILLEMET = re.compile(r"(?<=«) ")


def normaliser(libelle: str) -> str:
    """Clé de glossaire : espaces multiples ou finaux ignorés, casse conservée."""
    return " ".join(libelle.split())


def typographier(texte: str) -> str:
    """Pose les espaces insécables de la typographie française (10 %, 50 cm³, 17 h, « mot », deux-points)."""
    texte = _AVANT_UNITE.sub(_INSECABLE, texte.strip())
    texte = _AVANT_PONCTUATION.sub(_INSECABLE, texte)
    return _APRES_GUILLEMET.sub(_INSECABLE, texte)


def reference_source(nom: str, chemin: Path) -> str:
    """Référence portable d'un fichier source (``ML_NEW/chicago/...``), sans chemin propre à la machine."""
    if chemin.is_relative_to(RACINE / "api"):
        return chemin.relative_to(RACINE).as_posix()
    return f"{nom.upper()}/{chemin.relative_to(source(nom)).as_posix()}"


def _texte_ou_rien(valeur: Any) -> str | None:
    """Libellé exploitable d'une fiche : ``None`` pour null, NaN (pandas a lu « None » comme manquant) ou vide."""
    if isinstance(valeur, str) and valeur.strip():
        return valeur
    return None


# ---------------------------------------------------------------------------------------------------------
# Lecture des sources
# ---------------------------------------------------------------------------------------------------------


def lire_codes_dft(chemin: Path) -> list[dict[str, str]]:
    """Lignes de ``CODES_DFT.csv`` telles quelles (aucun nettoyage des libellés)."""
    with chemin.open(encoding="utf-8-sig", newline="") as f:
        lecteur = csv.DictReader(f, delimiter=";")
        manquantes = {"champ", "code", "libelle"} - set(lecteur.fieldnames or [])
        if manquantes:
            raise ErreurCodebook(f"{chemin} : colonnes absentes {sorted(manquantes)} (trouvé {lecteur.fieldnames}).")
        return [dict(ligne) for ligne in lecteur]


def construire_codebook(lignes: list[dict[str, str]]) -> tuple[dict[str, dict[str, str]], list[dict[str, Any]]]:
    """champ -> code -> libellé d'origine, dans l'ordre du fichier, et liste des lignes en double."""
    champs: dict[str, dict[str, str]] = {}
    occurrences = Counter((ligne["champ"], ligne["code"]) for ligne in lignes)
    conflits: list[str] = []
    for ligne in lignes:
        champ, code, libelle = ligne["champ"], ligne["code"], ligne["libelle"]
        deja = champs.setdefault(champ, {}).get(code)
        if deja is not None and deja != libelle:
            conflits.append(f"  - {champ} / {code} : « {deja} » puis « {libelle} »")
        champs[champ][code] = libelle
    if conflits:
        raise ErreurCodebook("CODES_DFT.csv : un même code a deux libellés différents :\n" + "\n".join(conflits))
    doublons = [{"champ": c, "code": k, "occurrences": n} for (c, k), n in occurrences.items() if n > 1]
    return champs, doublons


def chemin_fiche_atelier(identifiant: str) -> Path:
    return RACINE / "api" / "artifacts" / identifiant / "model_card.json"


def chemins_fiches() -> dict[str, Path]:
    """Fiches des modèles, id -> chemin : dans ``ML_NEW``, sauf celles des ateliers, lues dans le projet.

    Vide si ``ML_NEW`` est absent : les fiches des ateliers ne suffisent pas à régénérer les libellés.
    """
    trouvees: dict[str, Path] = {}
    for dataset in DATASETS:
        for tache in TACHES:
            identifiant = f"{dataset}_{tache}"
            if identifiant in MODELES_ATELIERS:
                chemin = chemin_fiche_atelier(identifiant)
            else:
                chemin = source("ml_new") / dataset / "notebook output" / tache / "model_card.json"
            if chemin.exists():
                trouvees[identifiant] = chemin
    return trouvees if set(trouvees) - set(MODELES_ATELIERS) else {}


def lire_fiches() -> dict[str, dict[str, Any]]:
    # json.load accepte le NaN nu que contiennent certaines fiches (libellé « None » lu comme manquant).
    return {identifiant: lire_json(chemin) for identifiant, chemin in chemins_fiches().items()}


def valeurs_des_fiches(fiches: dict[str, dict[str, Any]]) -> ValeursParVariable:
    """Union, sur toutes les fiches, des valeurs de chaque variable catégorielle : valeur -> libellé d'origine."""
    valeurs: ValeursParVariable = {}
    for fiche in fiches.values():
        for entree in fiche["inputs"]:
            if entree["type"] != "category":
                continue
            connues = valeurs.setdefault(entree["name"], {})
            for v in entree["values"]:
                cle = str(v["value"])
                connues[cle] = connues.get(cle) or _texte_ou_rien(v.get("label"))
    return valeurs


def valeurs_distinctes(chemin: Path, colonnes: tuple[str, ...]) -> dict[str, set[str]]:
    """Valeurs distinctes non vides de quelques colonnes d'un CSV, lu en flux."""
    with chemin.open(encoding="utf-8-sig", newline="") as f:
        lecteur = csv.reader(f)
        entete = next(lecteur)
        absentes = [c for c in colonnes if c not in entete]
        if absentes:
            raise ErreurCodebook(f"{chemin} : colonnes absentes {absentes}.")
        indices = [(c, entete.index(c)) for c in colonnes]
        vues: dict[str, set[str]] = {c: set() for c in colonnes}
        for ligne in lecteur:
            for colonne, i in indices:
                if i < len(ligne) and ligne[i] != "":
                    vues[colonne].add(ligne[i])
    return vues


def valeurs_des_modeles_equipe() -> ValeursParVariable:
    """Valeurs catégorielles vues dans les données des deux modèles d'origine de l'équipe (sans libellé)."""
    valeurs: ValeursParVariable = {}
    for relatif, colonnes in SOURCES_EQUIPE:
        chemin = source("ml_new") / relatif
        if not chemin.exists():
            raise ErreurCodebook(f"Source introuvable : {chemin}")
        for colonne, vues in valeurs_distinctes(chemin, colonnes).items():
            valeurs.setdefault(colonne, {}).update(dict.fromkeys(sorted(vues)))
    return valeurs


def lire_traductions(dossier: Path = DOSSIER_TRADUCTIONS) -> dict[str, Any]:
    """Tables de traduction versionnées, regroupées dans un seul dictionnaire."""
    glossaire = lire_json(dossier / "dft_glossaire.json")
    exceptions = lire_json(dossier / "dft_exceptions.json")
    hors_dft = lire_json(dossier / "valeurs_hors_dft.json")
    variables = lire_json(dossier / "variables.json")
    return {
        "glossaire": {normaliser(en): fr for en, fr in glossaire["libelles"].items()},
        "exceptions": exceptions["champs"],
        "champs_exclus": exceptions["champs_exclus"],
        "hors_dft": hors_dft["variables"],
        "alias": hors_dft.get("alias", {}),
        "variables": variables["variables"],
        "cibles": variables["cibles"],
        "datasets": variables["datasets"],
    }


# ---------------------------------------------------------------------------------------------------------
# Construction des libellés français
# ---------------------------------------------------------------------------------------------------------


def construire_libelles(
    champs_dft: dict[str, dict[str, str]],
    valeurs_fiches: ValeursParVariable,
    valeurs_equipe: ValeursParVariable,
    traductions: dict[str, Any],
) -> tuple[dict[str, dict[str, dict[str, str]]], list[str]]:
    """variable -> valeur -> ``{fr, en}`` pour tous les champs DfT traduits et toutes les variables des modèles.

    ``en`` est le libellé d'origine (dictionnaire DfT, sinon fiche) ; à défaut de libellé, la valeur brute.
    Renvoie aussi les anomalies constatées dans les sources. Lève ``ErreurCodebook`` s'il manque une traduction.
    """
    glossaire: dict[str, str] = traductions["glossaire"]
    exceptions: dict[str, dict[str, str]] = traductions["exceptions"]
    exclus: dict[str, str] = traductions["champs_exclus"]
    hors_dft: dict[str, dict[str, str]] = dict(traductions["hors_dft"])
    manques: dict[tuple[str, str], str] = {}  # (variable, valeur) -> message, un seul par valeur
    anomalies: list[str] = []

    for variable, reference in traductions["alias"].items():
        if reference not in hors_dft:
            raise ErreurCodebook(f"valeurs_hors_dft.json : l'alias {variable} renvoie à {reference}, absent.")
        hors_dft[variable] = hors_dft[reference]

    libelles: dict[str, dict[str, dict[str, str]]] = {}

    # 1. Champs du dictionnaire DfT (tous les codes du champ, pas seulement ceux vus par les modèles).
    for champ, codes in champs_dft.items():
        if champ in exclus:
            continue
        if champ in hors_dft:
            raise ErreurCodebook(f"{champ} est à la fois dans CODES_DFT.csv et dans valeurs_hors_dft.json.")
        traduits: dict[str, dict[str, str]] = {}
        for code, libelle in codes.items():
            fr = exceptions.get(champ, {}).get(code) or glossaire.get(normaliser(libelle))
            if not fr or not fr.strip():
                manques[champ, code] = f"« {normaliser(libelle)} » : à ajouter dans dft_glossaire.json"
                continue
            traduits[code] = {"fr": typographier(fr), "en": libelle}
        libelles[champ] = traduits

    # 2. Variables hors dictionnaire DfT (temps, Chicago, Metro).
    for variable, table in hors_dft.items():
        traduits = {}
        for valeur, fr in table.items():
            if not fr or not fr.strip():
                manques[variable, valeur] = "traduction vide dans valeurs_hors_dft.json"
                continue
            traduits[valeur] = {"fr": typographier(fr), "en": valeur}
        libelles[variable] = traduits

    # 3. Chaque valeur des fiches et des données des modèles d'équipe doit être traduite.
    for origine, valeurs in (("fiche modèle", valeurs_fiches), ("données d'un modèle d'équipe", valeurs_equipe)):
        for variable, connues in valeurs.items():
            if variable in exclus:
                raise ErreurCodebook(
                    f"{variable} est catégorielle dans une fiche mais exclue dans dft_exceptions.json."
                )
            cible = libelles.setdefault(variable, {})
            for valeur, libelle in connues.items():
                if (variable, valeur) in manques:
                    continue  # déjà signalée à l'étape 1 ou 2
                if valeur not in cible:
                    fr = exceptions.get(variable, {}).get(valeur)
                    if variable in champs_dft:
                        anomalies.append(f"{variable} / {valeur} : valeur d'une {origine} absente de CODES_DFT.csv")
                    if not fr or not fr.strip():
                        fichier = "dft_exceptions.json" if variable in champs_dft else "valeurs_hors_dft.json"
                        manques[variable, valeur] = f"valeur d'une {origine} : à ajouter dans {fichier}"
                        continue
                    cible[valeur] = {"fr": typographier(fr), "en": libelle or valeur}
                elif variable in champs_dft:
                    if origine != "fiche modèle":
                        continue
                    if libelle is None:
                        anomalies.append(
                            f"{variable} / {valeur} : libellé absent de la fiche (NaN), "
                            f"repris de CODES_DFT.csv (« {champs_dft[variable][valeur]} »)"
                        )
                    elif libelle != champs_dft[variable][valeur]:
                        anomalies.append(
                            f"{variable} / {valeur} : libellé de la fiche « {libelle} » "
                            f"différent de CODES_DFT.csv « {champs_dft[variable][valeur]} »"
                        )
                elif libelle:
                    cible[valeur]["en"] = libelle

    if manques:
        raise ErreurCodebook(
            f"{len(manques)} traduction(s) manquante(s) dans {DOSSIER_TRADUCTIONS.relative_to(RACINE).as_posix()} :\n"
            + "\n".join(f"  - {variable} / {valeur} : {message}" for (variable, valeur), message in manques.items())
        )
    return libelles, sorted(set(anomalies))


def entrees_des_fiches(fiches: dict[str, dict[str, Any]]) -> dict[str, dict[str, list[str]]]:
    """Par modèle : noms des entrées catégorielles et numériques, dans l'ordre de la fiche."""
    return {
        identifiant: {
            "categorielles": [e["name"] for e in fiche["inputs"] if e["type"] == "category"],
            "numeriques": [e["name"] for e in fiche["inputs"] if e["type"] != "category"],
        }
        for identifiant, fiche in fiches.items()
    }


def construire_variables(
    fiches: dict[str, dict[str, Any]],
    libelles: dict[str, dict[str, dict[str, str]]],
    traductions: dict[str, Any],
) -> dict[str, Any]:
    """Valide et met en forme les libellés de variables, de cibles et de datasets."""
    variables: dict[str, dict[str, Any]] = traductions["variables"]
    cibles: dict[str, dict[str, Any]] = traductions["cibles"]
    datasets: dict[str, str] = traductions["datasets"]
    erreurs: list[str] = []

    attendues: dict[str, str] = {}
    for identifiant, fiche in fiches.items():
        for entree in fiche["inputs"]:
            attendues.setdefault(entree["name"], identifiant)
    for identifiant, noms in ENTREES_EQUIPE.items():
        for nom in noms:
            attendues.setdefault(nom, identifiant)
    for nom in libelles:
        attendues.setdefault(nom, "libelles_fr.json")
    for nom, origine in attendues.items():
        if nom not in variables:
            erreurs.append(f"  - variable « {nom} » ({origine}) : absente de variables.json")

    for nom, v in variables.items():
        if not str(v.get("label") or "").strip() or not str(v.get("aide") or "").strip():
            erreurs.append(f"  - variable « {nom} » : label ou aide vide")
        if v.get("unite") is not None and v["unite"] not in UNITES:
            erreurs.append(f"  - variable « {nom} » : unité « {v['unite']} » hors de {UNITES}")
        if v.get("groupe") not in GROUPES:
            erreurs.append(f"  - variable « {nom} » : groupe « {v.get('groupe')} » hors de {GROUPES}")

    cibles_attendues = dict.fromkeys(CIBLES_ATTENDUES, "liste des cibles")
    for identifiant, fiche in fiches.items():
        cibles_attendues.setdefault(fiche["target"]["name"], identifiant)
    for nom, origine in cibles_attendues.items():
        if nom not in cibles:
            erreurs.append(f"  - cible « {nom} » ({origine}) : absente de variables.json")
    for nom, c in cibles.items():
        if not str(c.get("label") or "").strip() or not str(c.get("aide") or "").strip():
            erreurs.append(f"  - cible « {nom} » : label ou aide vide")
        if c.get("unite") is not None and c["unite"] not in UNITES_CIBLES:
            erreurs.append(f"  - cible « {nom} » : unité « {c['unite']} » hors de {UNITES_CIBLES}")

    for dataset in DATASETS:
        if not str(datasets.get(dataset) or "").strip():
            erreurs.append(f"  - dataset « {dataset} » : nom français absent de variables.json")

    if erreurs:
        raise ErreurCodebook(f"{len(erreurs)} libellé(s) à corriger dans variables.json :\n" + "\n".join(erreurs))

    return {
        "variables": {
            nom: {
                "label": typographier(v["label"]),
                "aide": typographier(v["aide"]),
                "unite": v.get("unite"),
                "groupe": v["groupe"],
            }
            for nom, v in variables.items()
        },
        "cibles": {
            nom: {"label": typographier(c["label"]), "aide": typographier(c["aide"]), "unite": c.get("unite")}
            for nom, c in cibles.items()
        },
        "datasets": {dataset: datasets[dataset] for dataset in DATASETS},
    }


# ---------------------------------------------------------------------------------------------------------
# Assemblage
# ---------------------------------------------------------------------------------------------------------


def generer() -> dict[str, Any]:
    """Construit en mémoire les trois documents (sans rien écrire) : ``codebook``, ``libelles``, ``variables``."""
    chemin_csv = source("data_dw") / "CODES_DFT.csv"
    if not chemin_csv.exists():
        raise ErreurCodebook(f"Source introuvable : {chemin_csv}")
    lignes = lire_codes_dft(chemin_csv)
    champs_dft, doublons = construire_codebook(lignes)

    fiches = lire_fiches()
    if not fiches:
        raise ErreurCodebook(f"Aucune fiche model_card.json trouvée sous {source('ml_new')}.")
    traductions = lire_traductions()
    valeurs_fiches = valeurs_des_fiches(fiches)
    valeurs_equipe = valeurs_des_modeles_equipe()
    libelles, anomalies = construire_libelles(champs_dft, valeurs_fiches, valeurs_equipe, traductions)
    variables = construire_variables(fiches, libelles, traductions)

    entrees = entrees_des_fiches(fiches)
    variables_formulaires = sorted(
        {nom for e in entrees.values() for nom in e["categorielles"]}
        | {nom for noms in ENTREES_EQUIPE.values() for nom in noms if nom in libelles}
    )
    genere_le = datetime.now(UTC).isoformat(timespec="seconds")
    ref_csv = reference_source("data_dw", chemin_csv)
    refs_fiches = [reference_source("ml_new", chemin) for chemin in chemins_fiches().values()]
    refs_equipe = [f"ML_NEW/{relatif}" for relatif, _ in SOURCES_EQUIPE]

    codebook = {
        "meta": {
            "genere_le": genere_le,
            "source": ref_csv,
            "script": SCRIPT,
            "description": "Transcription fidèle de CODES_DFT.csv : champ -> code -> libellé anglais d'origine.",
            "nb_lignes_source": len(lignes),
            "nb_champs": len(champs_dft),
            "nb_codes": sum(len(codes) for codes in champs_dft.values()),
            "doublons_source": doublons,
        },
        "champs": champs_dft,
    }
    doc_libelles = {
        "meta": {
            "genere_le": genere_le,
            "source": [ref_csv, *refs_fiches, *refs_equipe],
            "script": SCRIPT,
            "traductions": "pipelines/traductions/ (dft_glossaire.json, dft_exceptions.json, valeurs_hors_dft.json)",
            "description": (
                "variable -> valeur -> {fr, en}. « en » = libellé d'origine (dictionnaire DfT ou fiche modèle) ; "
                "quand la source n'a pas de libellé (heures, mois, catégories de Chicago et de Metro), "
                "« en » reprend la valeur brute."
            ),
            "nb_variables": len(libelles),
            "nb_valeurs": sum(len(v) for v in libelles.values()),
            "variables_formulaires": variables_formulaires,
            "variables_par_modele": {
                **{identifiant: e["categorielles"] for identifiant, e in entrees.items()},
                **{i: [n for n in noms if n in libelles] for i, noms in ENTREES_EQUIPE.items()},
            },
            "champs_dft_non_traduits": traductions["champs_exclus"],
            "anomalies_sources": anomalies,
        },
        "variables": libelles,
    }
    doc_variables = {
        "meta": {
            "genere_le": genere_le,
            "source": ["pipelines/traductions/variables.json", *refs_fiches],
            "script": SCRIPT,
            "description": (
                "variables : libellé, aide, unité (ou null) et groupe de chaque variable d'entrée ; "
                "cibles : libellés des cibles ; datasets : noms français des jeux de données."
            ),
            "groupes": list(GROUPES),
            "unites": list(UNITES_CIBLES),
            "nb_variables": len(variables["variables"]),
            "entrees_par_modele": {
                **{identifiant: [*e["numeriques"], *e["categorielles"]] for identifiant, e in entrees.items()},
                **{identifiant: list(noms) for identifiant, noms in ENTREES_EQUIPE.items()},
            },
        },
        **variables,
    }
    return {"codebook": codebook, "libelles": doc_libelles, "variables": doc_variables}


def main() -> int:
    try:
        documents = generer()
    except ErreurCodebook as erreur:
        print(f"ÉCHEC build_codebook : {erreur}", file=sys.stderr)
        return 1

    chemin_codebook = sortie("api_registry") / "codebook.json"
    chemin_libelles = DOSSIER_I18N / "libelles_fr.json"
    chemin_variables = DOSSIER_I18N / "variables_fr.json"
    ecrire_json(chemin_codebook, documents["codebook"])
    ecrire_json(chemin_libelles, documents["libelles"], compact=False)
    ecrire_json(chemin_variables, documents["variables"], compact=False)

    meta_c, meta_l = documents["codebook"]["meta"], documents["libelles"]["meta"]
    print(
        f"codebook.json : {meta_c['nb_lignes_source']} lignes lues, {meta_c['nb_champs']} champs, "
        f"{meta_c['nb_codes']} codes distincts, {len(meta_c['doublons_source'])} ligne(s) en double"
    )
    print(
        f"libelles_fr.json : {meta_l['nb_variables']} variables, {meta_l['nb_valeurs']} valeurs traduites "
        f"({len(meta_l['variables_formulaires'])} variables de formulaire)"
    )
    print(
        f"variables_fr.json : {len(documents['variables']['variables'])} variables, "
        f"{len(documents['variables']['cibles'])} cibles, {len(documents['variables']['datasets'])} datasets"
    )
    for anomalie in meta_l["anomalies_sources"]:
        print(f"  anomalie source : {anomalie}")
    for chemin in (chemin_codebook, chemin_libelles, chemin_variables):
        print(f"  écrit : {chemin.relative_to(RACINE)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
