"""KPI du Royaume-Uni pour le site, calculés avec les définitions des mesures DAX du rapport Power BI.

Entrées (lecture seule, DuckDB en flux) : CSV DfT collision / vehicle / casualty, `CODES_DFT.csv`,
et le modèle du `.pbix` décodé par `pipelines/extract_dax.py` (définitions DAX, coûts unitaires, cibles).

Sorties :
- `web/public/data/kpis_uk.json` (types : `web/src/types/kpis.ts`) ;
- `docs/KPI_VERIFICATION.md` (expressions DAX, hypothèses, comparaison site / rapport).

Usage : `python -m pipelines.build_kpis`
"""

from __future__ import annotations

import csv
import re
from datetime import UTC, datetime
from itertools import pairwise
from pathlib import Path
from typing import Any

import duckdb

from pipelines import extract_dax
from pipelines.common import CONFIG, RACINE, ecrire_json, sortie, source

SCRIPT = "pipelines/build_kpis.py"
CSV_COLLISION = "dft-road-casualty-statistics-collision-1979-latest-published-year.csv"
CSV_VEHICULE = "dft-road-casualty-statistics-vehicle-1979-latest-published-year.csv"
CSV_VICTIME = "dft-road-casualty-statistics-casualty-1979-latest-published-year.csv"
CSV_CODES = "CODES_DFT.csv"
TAILLE_MAX_KO = 300

MOIS_FR = [
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre",
]  # fmt: skip
# Codes DfT `day_of_week` : 1 = dimanche … 7 = samedi (vérifié contre la colonne `date`)
ORDRE_JOURS = [2, 3, 4, 5, 6, 7, 1]
# Libellés de la colonne calculée `Libelle_Gravite` du rapport
GRAVITE_RAPPORT = {1: "Mortel", 2: "Grave", 3: "Léger"}
# Tranches de la colonne calculée `DIM_CONDUCTEUR[Tranche_Age_Conducteur]` du rapport (code, libellé)
TRANCHES_AGE = [
    ("16-24", "16-24 ans"),
    ("25-34", "25-34 ans"),
    ("35-44", "35-44 ans"),
    ("45-54", "45-54 ans"),
    ("55-64", "55-64 ans"),
    ("65+", "65 ans et plus"),
    ("inconnu", "Inconnu"),
]
SQL_TRANCHE_AGE = """CASE
    WHEN age IS NULL OR age < 16 OR age > 105 THEN 'inconnu'
    WHEN age < 25 THEN '16-24' WHEN age < 35 THEN '25-34' WHEN age < 45 THEN '35-44'
    WHEN age < 55 THEN '45-54' WHEN age < 65 THEN '55-64' ELSE '65+' END"""
# Colonnes calculées `Categorie_Nombre_Vehicules` et `Tranche_Nombre_Victimes` du rapport
TRANCHES_VEHICULES = [("1", "1 véhicule"), ("2", "2 véhicules"), ("3", "3 véhicules"), ("4+", "4 véhicules ou plus")]
SQL_TRANCHE_VEHICULES = """CASE WHEN nb_vehicules IS NULL THEN 'inconnu' WHEN nb_vehicules = 1 THEN '1'
    WHEN nb_vehicules = 2 THEN '2' WHEN nb_vehicules = 3 THEN '3' WHEN nb_vehicules >= 4 THEN '4+' ELSE 'inconnu' END"""
TRANCHES_VICTIMES = [("1", "1 victime"), ("2-3", "2 à 3 victimes"), ("4+", "4 victimes ou plus")]
SQL_TRANCHE_VICTIMES = """CASE WHEN nb_victimes IS NULL THEN 'inconnu' WHEN nb_victimes = 1 THEN '1'
    WHEN nb_victimes BETWEEN 2 AND 3 THEN '2-3' WHEN nb_victimes >= 4 THEN '4+' ELSE 'inconnu' END"""

# Champs comparés à l'année précédente (les champs *_pct varient en points de pourcentage)
CHAMPS_VARIATION = [
    "collisions", "ksi", "taux_ksi_pct", "victimes", "vehicules", "moy_vehicules", "max_vehicules",
    "moy_victimes", "max_victimes", "cout_societal_gbp", "part_conductrices_pct", "taux_ksi_jeunes_pct",
]  # fmt: skip


# --------------------------------------------------------------------------------------- utilitaires
def pct(numerateur: float | None, denominateur: float | None, decimales: int = 2) -> float | None:
    if numerateur is None or not denominateur:
        return None
    return round(100 * numerateur / denominateur, decimales)


def ratio(numerateur: float | None, denominateur: float | None, decimales: int = 4) -> float | None:
    if numerateur is None or not denominateur:
        return None
    return round(numerateur / denominateur, decimales)


def _fr(nombre: float) -> str:
    """Entier formaté à la française (espace fine insécable entre les milliers)."""
    return f"{round(nombre):,}".replace(",", "\u202f")


def _sql_chemin(chemin: Path) -> str:
    return chemin.as_posix().replace("'", "''")


def _lignes(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict[str, Any]]:
    cur = con.execute(sql)
    noms = [d[0] for d in cur.description]
    return [dict(zip(noms, ligne, strict=True)) for ligne in cur.fetchall()]


def charger_codes() -> dict[tuple[str, str], str]:
    """`CODES_DFT.csv` (séparateur `;`, UTF-8 avec BOM) → {(champ, code): libellé}."""
    codes: dict[tuple[str, str], str] = {}
    with (source("data_dw") / CSV_CODES).open(encoding="utf-8-sig", newline="") as f:
        for ligne in csv.DictReader(f, delimiter=";"):
            codes[(ligne["champ"].strip(), ligne["code"].strip())] = ligne["libelle"].strip()
    return codes


# ------------------------------------------------------------------------------------------ chargement
def charger_tables(con: duckdb.DuckDBPyConnection, annee_min: int) -> None:
    """Lit les CSV DfT en flux et ne garde en mémoire que les colonnes utiles des années ≥ `annee_min`."""
    data = source("data_dw")
    con.execute(
        f"""
        CREATE TEMP TABLE collisions AS
        SELECT collision_index,
               TRY_CAST(collision_year AS INTEGER) AS annee,
               TRY_CAST(collision_severity AS INTEGER) AS gravite,
               TRY_CAST(number_of_vehicles AS INTEGER) AS nb_vehicules,
               TRY_CAST(number_of_casualties AS INTEGER) AS nb_victimes,
               CAST(TRY_STRPTIME(date, '%d/%m/%Y') AS DATE) AS jour,
               TRY_CAST(day_of_week AS INTEGER) AS jour_semaine,
               TRY_CAST(substr(time, 1, 2) AS INTEGER) AS heure,
               TRY_CAST(road_type AS INTEGER) AS type_route
        FROM read_csv('{_sql_chemin(data / CSV_COLLISION)}', all_varchar = true, header = true)
        WHERE TRY_CAST(collision_year AS INTEGER) >= {annee_min}
        """
    )
    con.execute(
        f"""
        CREATE TEMP TABLE vehicules AS
        SELECT collision_index,
               TRY_CAST(collision_year AS INTEGER) AS annee,
               TRY_CAST(vehicle_reference AS INTEGER) AS reference,
               TRY_CAST(vehicle_type AS INTEGER) AS type_vehicule,
               TRY_CAST(sex_of_driver AS INTEGER) AS sexe,
               TRY_CAST(age_of_driver AS INTEGER) AS age
        FROM read_csv('{_sql_chemin(data / CSV_VEHICULE)}', all_varchar = true, header = true)
        WHERE TRY_CAST(collision_year AS INTEGER) >= {annee_min}
        """
    )
    con.execute(
        f"""
        CREATE TEMP TABLE victimes_par_annee AS
        SELECT TRY_CAST(collision_year AS INTEGER) AS annee, count(*) AS lignes
        FROM read_csv('{_sql_chemin(data / CSV_VICTIME)}', all_varchar = true, header = true)
        WHERE TRY_CAST(collision_year AS INTEGER) >= {annee_min}
        GROUP BY 1
        """
    )
    # Véhicule / conducteur « de référence » : le véhicule de plus petit `vehicle_reference` de la collision
    con.execute(
        """
        CREATE TEMP TABLE reference AS
        SELECT collision_index,
               arg_min(type_vehicule, reference) AS type_vehicule,
               arg_min(sexe, reference) AS sexe,
               arg_min(age, reference) AS age
        FROM vehicules GROUP BY collision_index
        """
    )
    con.execute(
        """
        CREATE TEMP TABLE faits AS
        SELECT c.*, (c.gravite IN (1, 2)) AS ksi, r.type_vehicule, r.sexe, r.age
        FROM collisions c LEFT JOIN reference r USING (collision_index)
        """
    )


def controles(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    """Contrôles de cohérence interne des fichiers sources (consignés dans meta et dans la vérification)."""
    c = _lignes(
        con,
        """
        SELECT count(*) AS collisions,
               count(DISTINCT collision_index) AS collisions_distinctes,
               count(*) FILTER (WHERE gravite IS NULL OR gravite NOT IN (1, 2, 3)) AS gravite_invalide,
               count(*) FILTER (WHERE jour IS NULL) AS date_invalide,
               count(*) FILTER (WHERE year(jour) <> annee) AS date_hors_annee,
               count(*) FILTER (WHERE dayofweek(jour) + 1 <> jour_semaine) AS jour_semaine_incoherent,
               count(*) FILTER (WHERE heure IS NULL OR heure NOT BETWEEN 0 AND 23) AS heure_invalide,
               count(*) FILTER (WHERE age IS NULL AND sexe IS NULL AND type_vehicule IS NULL) AS sans_vehicule,
               sum(nb_victimes) AS somme_number_of_casualties,
               sum(nb_vehicules) AS somme_number_of_vehicles,
               CAST(min(jour) AS VARCHAR) AS date_min, CAST(max(jour) AS VARCHAR) AS date_max
        FROM faits
        """,
    )[0]
    v = _lignes(
        con,
        """SELECT count(*) AS lignes, count(DISTINCT collision_index || '|' || reference) AS cles_distinctes,
                  (SELECT count(*) FROM reference r JOIN
                      (SELECT collision_index, min(reference) AS m FROM vehicules GROUP BY 1) x USING (collision_index)
                   WHERE x.m <> 1) AS collisions_sans_vehicule_1
           FROM vehicules""",
    )[0]
    lignes_victimes = _lignes(con, "SELECT coalesce(sum(lignes), 0) AS n FROM victimes_par_annee")[0]["n"]
    return {
        "collisions": c["collisions"],
        "collision_index_uniques": c["collisions"] == c["collisions_distinctes"],
        "gravite_invalide": c["gravite_invalide"],
        "date_invalide": c["date_invalide"],
        "date_hors_annee": c["date_hors_annee"],
        "jour_semaine_incoherent_avec_date": c["jour_semaine_incoherent"],
        "heure_invalide": c["heure_invalide"],
        "collisions_sans_vehicule": c["sans_vehicule"],
        "collisions_sans_vehicule_reference_1": v["collisions_sans_vehicule_1"],
        "date_min": c["date_min"],
        "date_max": c["date_max"],
        "somme_number_of_casualties": int(c["somme_number_of_casualties"]),
        "lignes_csv_casualty": int(lignes_victimes),
        "somme_number_of_vehicles": int(c["somme_number_of_vehicles"]),
        "lignes_csv_vehicle": v["lignes"],
        "cle_vehicule_unique": v["lignes"] == v["cles_distinctes"],
    }


# ---------------------------------------------------------------------------------------- KPI annuels
def _sql_cout(couts: dict[str, float] | None) -> str:
    """Somme des coûts unitaires par gravité (valeurs lues dans le modèle du rapport), ou NULL si inconnus."""
    if not couts or any(str(g) not in couts for g in (1, 2, 3)):
        return "NULL"
    cas = " ".join(f"WHEN {g} THEN {float(couts[str(g)])!r}" for g in (1, 2, 3))
    return f"sum(CASE gravite {cas} END)"


def kpis_par_annee(
    con: duckdb.DuckDBPyConnection, couts: dict[str, float] | None, annees_rapport: list[int]
) -> list[dict[str, Any]]:
    lignes = _lignes(
        con,
        f"""
        SELECT annee,
               count(*) AS collisions,
               count(*) FILTER (WHERE ksi) AS ksi,
               count(*) FILTER (WHERE gravite = 1) AS mortelles,
               count(*) FILTER (WHERE gravite = 2) AS graves,
               count(*) FILTER (WHERE gravite = 3) AS legeres,
               sum(nb_victimes) AS victimes, sum(nb_vehicules) AS vehicules,
               max(nb_vehicules) AS max_vehicules, max(nb_victimes) AS max_victimes,
               {_sql_cout(couts)} AS cout,
               count(*) FILTER (WHERE sexe = 2) AS conductrices,
               count(*) FILTER (WHERE sexe IN (1, 2)) AS sexe_connu,
               count(*) FILTER (WHERE age BETWEEN 16 AND 24) AS jeunes,
               count(*) FILTER (WHERE ksi AND age BETWEEN 16 AND 24) AS ksi_jeunes
        FROM faits GROUP BY annee ORDER BY annee
        """,
    )
    annees: list[dict[str, Any]] = []
    for r in lignes:
        n = r["collisions"]
        cout = None if r["cout"] is None else float(r["cout"])
        annees.append(
            {
                "annee": r["annee"],
                "collisions": n,
                "ksi": r["ksi"],
                "taux_ksi_pct": pct(r["ksi"], n),
                "mortelles": r["mortelles"],
                "graves": r["graves"],
                "legeres": r["legeres"],
                "victimes": int(r["victimes"]),
                "vehicules": int(r["vehicules"]),
                "moy_vehicules": ratio(r["vehicules"], n),
                "max_vehicules": r["max_vehicules"],
                "moy_victimes": ratio(r["victimes"], n),
                "max_victimes": r["max_victimes"],
                "cout_societal_gbp": cout,
                "cout_moyen_par_collision_gbp": None if cout is None else round(cout / n, 2),
                "collisions_conductrices": r["conductrices"],
                "part_conductrices_pct": pct(r["conductrices"], n),
                "part_conductrices_sexe_connu_pct": pct(r["conductrices"], r["sexe_connu"]),
                "collisions_jeunes_conducteurs": r["jeunes"],
                "ksi_jeunes_conducteurs": r["ksi_jeunes"],
                "taux_ksi_jeunes_pct": pct(r["ksi_jeunes"], r["jeunes"]),
                "dans_rapport_pbi": r["annee"] in annees_rapport,
                "variations": None,
            }
        )
    for precedente, courante in pairwise(annees):
        if courante["annee"] == precedente["annee"] + 1:
            courante["variations"] = {c: variation(courante[c], precedente[c]) for c in CHAMPS_VARIATION}
    return annees


def variation(valeur: float | None, precedente: float | None) -> dict[str, float | None]:
    """Écart à l'année précédente. `ecart` : différence absolue (points de % pour les champs *_pct)."""
    if valeur is None or precedente is None:
        return {"precedente": precedente, "ecart": None, "ecart_pct": None}
    return {
        "precedente": precedente,
        "ecart": round(valeur - precedente, 4),
        "ecart_pct": pct(valeur - precedente, precedente),
    }


# ----------------------------------------------------------------------------------------------- axes
def _mesures_axe(r: dict[str, Any], total: int, total_d: int) -> dict[str, Any]:
    return {
        "collisions": r["collisions"],
        "ksi": r["ksi"],
        "taux_ksi_pct": pct(r["ksi"], r["collisions"]),
        "part_pct": pct(r["collisions"], total),
        "derniere_annee": {
            "collisions": r["collisions_d"],
            "ksi": r["ksi_d"],
            "taux_ksi_pct": pct(r["ksi_d"], r["collisions_d"]),
            "part_pct": pct(r["collisions_d"], total_d),
        },
    }


def axe(
    con: duckdb.DuckDBPyConnection, expression: str, derniere: int, *, supplement: str = "", filtre: str = "TRUE"
) -> tuple[list[dict[str, Any]], int, int]:
    """Collisions et KSI par modalité de `expression`, sur la période et sur la dernière année."""
    lignes = _lignes(
        con,
        f"""
        SELECT {expression} AS code,
               count(*) AS collisions,
               count(*) FILTER (WHERE ksi) AS ksi,
               count(*) FILTER (WHERE annee = {derniere}) AS collisions_d,
               count(*) FILTER (WHERE ksi AND annee = {derniere}) AS ksi_d
               {supplement}
        FROM faits WHERE {filtre} GROUP BY 1 ORDER BY collisions DESC, code
        """,
    )
    total = sum(r["collisions"] for r in lignes)
    total_d = sum(r["collisions_d"] for r in lignes)
    return lignes, total, total_d


def axe_code(
    con: duckdb.DuckDBPyConnection, colonne: str, champ: str, codes: dict[tuple[str, str], str], derniere: int,
    libelles_rapport: dict[int, str] | None = None,
) -> list[dict[str, Any]]:  # fmt: skip
    """Axe porté par un code DfT : garde le code, la clé `champ|code` et le libellé de `CODES_DFT.csv`."""
    lignes, total, total_d = axe(con, colonne, derniere)
    resultat = []
    for r in lignes:
        code = r["code"]
        resultat.append(
            {
                "champ": champ,
                "code": code,
                "cle": None if code is None else f"{champ}|{code}",
                "libelle": None if code is None else codes.get((champ, str(code))),
                "libelle_rapport": None if (code is None or not libelles_rapport) else libelles_rapport.get(code),
                **_mesures_axe(r, total, total_d),
            }
        )
    return resultat


def axe_tranche(
    con: duckdb.DuckDBPyConnection, expression: str, tranches: list[tuple[str, str]], derniere: int
) -> list[dict[str, Any]]:
    """Axe porté par une colonne calculée du rapport (tranches) : ordre et libellés du rapport."""
    lignes, total, total_d = axe(con, expression, derniere)
    par_code = {r["code"]: r for r in lignes}
    inconnues = set(par_code) - {c for c, _ in tranches}
    if inconnues:
        raise ValueError(f"Tranches inattendues pour {expression[:40]}… : {sorted(inconnues)}")
    vide = {"collisions": 0, "ksi": 0, "collisions_d": 0, "ksi_d": 0}
    return [
        {"code": code, "libelle": libelle, **_mesures_axe(par_code.get(code, vide), total, total_d)}
        for code, libelle in tranches
    ]


def par_mois(con: duckdb.DuckDBPyConnection, derniere: int) -> list[dict[str, Any]]:
    lignes, total, total_d = axe(
        con, "month(jour)", derniere,
        supplement=f", count(DISTINCT jour) AS jours, count(DISTINCT jour) FILTER (WHERE annee = {derniere}) AS jours_d",
    )  # fmt: skip
    par_code = {r["code"]: r for r in lignes}
    resultat = []
    for m in range(1, 13):
        r = par_code[m]
        e = {"mois": m, "libelle": MOIS_FR[m - 1], **_mesures_axe(r, total, total_d)}
        e["jours"] = r["jours"]
        e["collisions_par_jour"] = ratio(r["collisions"], r["jours"], 1)
        e["derniere_annee"]["jours"] = r["jours_d"]
        e["derniere_annee"]["collisions_par_jour"] = ratio(r["collisions_d"], r["jours_d"], 1)
        resultat.append(e)
    return resultat


def par_jour_semaine(
    con: duckdb.DuckDBPyConnection, codes: dict[tuple[str, str], str], derniere: int
) -> list[dict[str, Any]]:
    lignes, total, total_d = axe(
        con, "jour_semaine", derniere,
        supplement=f", count(DISTINCT jour) AS jours, count(DISTINCT jour) FILTER (WHERE annee = {derniere}) AS jours_d",
    )  # fmt: skip
    par_code = {r["code"]: r for r in lignes}
    resultat = []
    for code in ORDRE_JOURS:
        r = par_code[code]
        e = {
            "champ": "day_of_week",
            "code": code,
            "cle": f"day_of_week|{code}",
            "libelle": codes.get(("day_of_week", str(code))),
            "libelle_rapport": None,
            **_mesures_axe(r, total, total_d),
        }
        e["jours"] = r["jours"]
        e["collisions_par_jour"] = ratio(r["collisions"], r["jours"], 1)
        e["derniere_annee"]["jours"] = r["jours_d"]
        e["derniere_annee"]["collisions_par_jour"] = ratio(r["collisions_d"], r["jours_d"], 1)
        resultat.append(e)
    return resultat


def par_type_vehicule(
    con: duckdb.DuckDBPyConnection, codes: dict[tuple[str, str], str], derniere: int, top: int = 10
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Top des types de véhicule : collisions (véhicule de référence, comme le rapport) et véhicules impliqués."""
    lignes, total, total_d = axe(con, "type_vehicule", derniere)
    impliques = {
        r["code"]: r
        for r in _lignes(
            con,
            f"""SELECT type_vehicule AS code, count(*) AS vehicules,
                       count(*) FILTER (WHERE annee = {derniere}) AS vehicules_d
                FROM vehicules GROUP BY 1""",
        )
    }
    total_v = sum(r["vehicules"] for r in impliques.values())
    total_v_d = sum(r["vehicules_d"] for r in impliques.values())

    def element(r: dict[str, Any]) -> dict[str, Any]:
        v = impliques.get(r["code"], {"vehicules": 0, "vehicules_d": 0})
        e = _mesures_axe(r, total, total_d)
        e["vehicules"] = v["vehicules"]
        e["part_vehicules_pct"] = pct(v["vehicules"], total_v)
        e["derniere_annee"]["vehicules"] = v["vehicules_d"]
        e["derniere_annee"]["part_vehicules_pct"] = pct(v["vehicules_d"], total_v_d)
        return e

    tete = [
        {
            "champ": "vehicle_type",
            "code": r["code"],
            "cle": None if r["code"] is None else f"vehicle_type|{r['code']}",
            "libelle": None if r["code"] is None else codes.get(("vehicle_type", str(r["code"]))),
            "libelle_rapport": None,
            **element(r),
        }
        for r in lignes[:top]
    ]
    reste = lignes[top:]
    cumul = {
        "code": "_autres",
        "collisions": sum(r["collisions"] for r in reste),
        "ksi": sum(r["ksi"] for r in reste),
        "collisions_d": sum(r["collisions_d"] for r in reste),
        "ksi_d": sum(r["ksi_d"] for r in reste),
    }
    # Véhicules impliqués hors du top : tout ce qui n'appartient pas aux types du top
    codes_tete = {r["code"] for r in lignes[:top]}
    impliques["_autres"] = {
        "vehicules": sum(v["vehicules"] for c, v in impliques.items() if c not in codes_tete),
        "vehicules_d": sum(v["vehicules_d"] for c, v in impliques.items() if c not in codes_tete),
    }
    autres = {"n_types": len(reste), **element(cumul)}
    return tete, autres


def par_heure(con: duckdb.DuckDBPyConnection, derniere: int) -> tuple[dict[str, list[int]], dict[str, list[int]]]:
    lignes = _lignes(
        con,
        f"""SELECT heure, count(*) AS c, count(*) FILTER (WHERE annee = {derniere}) AS c_d,
                   count(*) FILTER (WHERE ksi) AS k, count(*) FILTER (WHERE ksi AND annee = {derniere}) AS k_d
            FROM faits WHERE heure BETWEEN 0 AND 23 GROUP BY 1""",
    )
    par_h = {r["heure"]: r for r in lignes}
    vide = {"c": 0, "c_d": 0, "k": 0, "k_d": 0}

    def serie(cle: str) -> list[int]:
        return [par_h.get(h, vide)[cle] for h in range(24)]

    return (
        {"periode": serie("c"), "derniere_annee": serie("c_d")},
        {"periode": serie("k"), "derniere_annee": serie("k_d")},
    )


# ------------------------------------------------------------------------------ définitions et cibles
def definitions(couts: dict[str, float] | None) -> dict[str, str]:
    if couts:
        cout = (
            "SUM(cost_societal_gbp) du rapport ; coûts unitaires par gravité lus dans le modèle Power BI "
            f"(mortel {_fr(couts['1'])} £, grave {_fr(couts['2'])} £, léger {_fr(couts['3'])} £), "
            "appliqués à collision_severity des fichiers DfT. Ce ne sont pas des valeurs officielles DfT."
        )
    else:
        cout = "null : la colonne cost_societal_gbp du Data Warehouse n'a pas pu être lue dans le modèle."
    return {
        "Nombre_Collisions": "COUNTROWS(FACT_COLLISION) → nombre de lignes du fichier collision (une ligne par "
        "collision_index).",
        "Total_Accidents_Graves_KSI": "Collisions avec est_ksi = TRUE, soit collision_severity ∈ {1 (mortel), "
        "2 (grave)} (équivalence vérifiée sur toutes les lignes du modèle).",
        "Taux_Gravite_KSI_Pct": "Total_Accidents_Graves_KSI / Nombre_Collisions ; exprimé ici en % (×100, 2 décimales).",
        "Total_Victimes": "SUM(number_of_casualties) du fichier collision (égal au nombre de lignes du fichier "
        "casualty).",
        "Total_Vehicules": "SUM(number_of_vehicles) du fichier collision (égal au nombre de lignes du fichier vehicle).",
        "Moyenne_Vehicules_Par_Collision": "Total_Vehicules / Nombre_Collisions (4 décimales).",
        "Max_Vehicules_Par_Collision": "MAX(number_of_vehicles).",
        "Moyenne_Victimes_Par_Collision": "Total_Victimes / Nombre_Collisions (4 décimales).",
        "Max_Victimes_Par_Collision": "MAX(number_of_casualties).",
        "Cout_Societal_Total": cout,
        "Part_Conductrices": "Collisions dont le conducteur de référence est une femme (sex_of_driver = 2) / toutes "
        "les collisions, en %. Hypothèse : conducteur de référence = conducteur du véhicule de plus petit "
        "vehicle_reference. part_conductrices_sexe_connu_pct restreint le dénominateur aux sexes connus (1 ou 2).",
        "Taux KSI Jeunes Conducteurs": "Taux_Gravite_KSI_Pct restreint aux collisions dont le conducteur de référence "
        "a entre 16 et 24 ans (age_of_driver), en %.",
        "Tranche_Age_Conducteur": "Colonne calculée du rapport : Inconnu si âge manquant, < 16 ou > 105 ; puis "
        "16-24, 25-34, 35-44, 45-54, 55-64, 65 ans et plus (conducteur de référence).",
        "Categorie_Nombre_Vehicules": "Colonne calculée du rapport : 1, 2, 3, 4 véhicules ou plus.",
        "Tranche_Nombre_Victimes": "Colonne calculée du rapport : 1, 2 à 3, 4 victimes ou plus.",
        "par_type_vehicule": "collisions = collisions dont le véhicule de référence est de ce type (grain du "
        "rapport : un véhicule par collision) ; vehicules = tous les véhicules impliqués de ce type.",
        "variations": "Écart à l'année précédente : ecart = différence absolue (points de % pour les champs *_pct), "
        "ecart_pct = variation relative en %.",
        "Nb_Profils_Conducteurs": "Non repris : DISTINCTCOUNT(driver_key), clé technique propre au Data Warehouse.",
        "Score_Point_Noir_Total": "Non repris : SUM(score_point_noir), colonne du Data Warehouse dont la formule "
        "n'est pas dans le rapport.",
    }


def cibles(modele: dict[str, Any] | None) -> dict[str, float | None]:
    """Cibles du rapport : constantes DAX lues dans le modèle (None si la mesure n'a pas pu être lue)."""

    def c(nom: str, facteur: float = 1.0) -> float | None:
        v = extract_dax.constante(modele, nom)
        return None if v is None else round(v * facteur, 6)

    cout_annuel = None
    expr = extract_dax.mesure(modele, "Cible_Cout_Societal")
    if expr:
        m = re.search(r"NbMois\s*\*\s*\(\s*(\d+)\s*/\s*12\s*\)", expr)
        cout_annuel = float(m.group(1)) if m else None
    return {
        "collisions": c("Cible_Collisions"),
        "ksi": c("Cible_Accidents_KSI"),
        "taux_ksi_pct": c("Cible_Taux_KSI", 100),
        "vehicules": c("Cible_Vehicules"),
        "moy_vehicules": c("Cible_Moyenne_Vehicules"),
        "max_vehicules": c("Cible_Max_Vehicules"),
        "taux_ksi_jeunes_pct": c("Objectif KSI Conducteurs", 100),
        "cout_societal_annuel_gbp": cout_annuel,
    }


CHAMPS_RAPPORT = [
    "collisions", "ksi", "taux_ksi_pct", "victimes", "vehicules", "moy_vehicules", "max_vehicules",
    "moy_victimes", "max_victimes", "cout_societal_gbp", "part_conductrices_pct", "taux_ksi_jeunes_pct",
]  # fmt: skip


def bloc_rapport(modele: dict[str, Any] | None) -> dict[str, Any] | None:
    """Valeurs que les visuels du rapport affichent (lues dans le modèle), pour comparaison côté site."""
    if not modele:
        return None
    mod = modele["modele"]
    return {
        "source": "DataModel du rapport Power BI, décodé par pipelines/extract_dax.py",
        "table_faits": mod["table_faits"],
        "lignes_faits": mod["lignes_faits"],
        "periode": {"debut": mod["dim_temps"]["date_min"], "fin": mod["dim_temps"]["date_max"]},
        "avertissement": (
            "Le rapport Power BI lit la table de faits du Data Warehouse de l'équipe "
            f"({_fr(mod['lignes_faits'])} lignes), dont les volumes diffèrent des fichiers DfT publiés. "
            "Les KPI du site appliquent les mêmes définitions DAX aux fichiers DfT complets : "
            "les deux séries ne sont pas égales (voir docs/KPI_VERIFICATION.md)."
        ),
        "annees": [{"annee": a["annee"], **{c: a.get(c) for c in CHAMPS_RAPPORT}} for a in mod["par_annee"]],
        "toutes_annees": {c: mod["toutes_annees"].get(c) for c in CHAMPS_RAPPORT},
    }


# ----------------------------------------------------------------------------------------- assemblage
def construire() -> tuple[dict[str, Any], dict[str, Any] | None, dict[str, Any]]:
    annee_min = int(CONFIG["uk"]["annee_min"])
    modele = extract_dax.charger_modele()
    annees_rapport: list[int] = modele["modele"]["annees"] if modele else []
    if annees_rapport and min(annees_rapport) < annee_min:
        annee_min = min(annees_rapport)
    couts = modele["modele"]["couts_unitaires_gbp"] if modele else None

    codes = charger_codes()
    con = duckdb.connect()
    charger_tables(con, annee_min)
    ctrl = controles(con)

    annees = kpis_par_annee(con, couts, annees_rapport)
    derniere = annees[-1]["annee"]
    mois_derniere = _lignes(con, f"SELECT count(DISTINCT month(jour)) AS n FROM faits WHERE annee = {derniere}")[0]["n"]
    heures, heures_ksi = par_heure(con, derniere)
    types_vehicule, autres_types = par_type_vehicule(con, codes, derniere)

    donnees = {
        "meta": {
            "genere_le": datetime.now(UTC).isoformat(timespec="seconds"),
            "script": SCRIPT,
            "source": "Fichiers DfT Road Safety Data (collision, vehicle, casualty) ; définitions du rapport Power BI",
            "sources": [
                f"DATA_DW/{CSV_COLLISION}",
                f"DATA_DW/{CSV_VEHICULE}",
                f"DATA_DW/{CSV_VICTIME}",
                f"DATA_DW/{CSV_CODES}",
                f"PBIX/{source('pbix').name}",
            ],
            "licence": "Department for Transport — Open Government Licence v3.0",
            "periode": {"debut": annees[0]["annee"], "fin": derniere},
            "derniere_annee_complete": mois_derniere == 12 and ctrl["date_max"] == f"{derniere}-12-31",
            "annees_rapport_pbi": annees_rapport,
            "dax_extrait": modele is not None,
            "couts_unitaires_gbp": (
                None if not couts else {"mortel": couts["1"], "grave": couts["2"], "leger": couts["3"]}
            ),
            "libelles": (
                "libelle = libellé d'origine de CODES_DFT.csv ; traduction française : "
                "web/src/i18n/libelles_fr.json → variables[champ][code].fr ; libelle_rapport = libellé affiché "
                "par le rapport Power BI quand il est défini par une colonne calculée."
            ),
            "definitions": definitions(couts),
            "controles": ctrl,
            "verification": "docs/KPI_VERIFICATION.md",
        },
        "annees": annees,
        "derniere_annee": annees[-1],
        "cibles": cibles(modele),
        "collisions_par_heure": heures,
        "ksi_par_heure": heures_ksi,
        "par_mois": par_mois(con, derniere),
        "par_jour_semaine": par_jour_semaine(con, codes, derniere),
        "par_gravite": axe_code(con, "gravite", "collision_severity", codes, derniere, GRAVITE_RAPPORT),
        "par_type_route": axe_code(con, "type_route", "road_type", codes, derniere),
        "par_type_vehicule": types_vehicule,
        "autres_types_vehicule": autres_types,
        "par_tranche_age_conducteur": axe_tranche(con, SQL_TRANCHE_AGE, TRANCHES_AGE, derniere),
        "par_sexe_conducteur": axe_code(con, "sexe", "sex_of_driver", codes, derniere),
        "par_nb_vehicules": axe_tranche(con, SQL_TRANCHE_VEHICULES, TRANCHES_VEHICULES, derniere),
        "par_nb_victimes": axe_tranche(con, SQL_TRANCHE_VICTIMES, TRANCHES_VICTIMES, derniere),
        "rapport_power_bi": bloc_rapport(modele),
    }
    comparaison = structure_periode_rapport(con, annees_rapport) if annees_rapport else {}
    con.close()
    return donnees, modele, comparaison


def structure_periode_rapport(con: duckdb.DuckDBPyConnection, annees_rapport: list[int]) -> dict[str, Any]:
    """Répartitions DfT restreintes aux années du rapport, pour la comparaison de structure."""
    filtre = f"annee IN ({', '.join(str(a) for a in annees_rapport)})"

    def parts(expression: str) -> dict[Any, dict[str, Any]]:
        lignes, total, _ = axe(con, expression, annees_rapport[-1], filtre=filtre)
        return {
            r["code"]: {
                "collisions": r["collisions"],
                "part_pct": pct(r["collisions"], total),
                "taux_ksi_pct": pct(r["ksi"], r["collisions"]),
            }
            for r in lignes
        }

    return {
        "par_gravite": parts("gravite"),
        "par_nb_vehicules": parts(SQL_TRANCHE_VEHICULES),
        "par_tranche_age_conducteur": parts(SQL_TRANCHE_AGE),
        "par_sexe_conducteur": parts("CASE sexe WHEN 1 THEN 'Male' WHEN 2 THEN 'Female' ELSE 'Unknown' END"),
        "par_type_route": parts("type_route"),
    }


# ---------------------------------------------------------------------------- document de vérification
def _n(v: Any, decimales: int | None = None) -> str:
    """Nombre formaté à la française pour le Markdown."""
    if v is None:
        return "—"
    if isinstance(v, bool):
        return "oui" if v else "non"
    if isinstance(v, int) or (isinstance(v, float) and v.is_integer() and decimales is None):
        return f"{int(v):,}".replace(",", " ")
    d = 2 if decimales is None else decimales
    return f"{v:,.{d}f}".replace(",", " ").replace(".", ",")


def _liste(d: dict[str, Any]) -> str:
    """Dictionnaire à plat pour le Markdown : `clé` = valeur, …"""
    return ", ".join(f"`{k}` = {_n(v)}" for k, v in d.items())


def _ecart(site: float | None, rapport: float | None, decimales: int | None = None) -> tuple[str, str]:
    if site is None or rapport is None:
        return "—", "—"
    diff = site - rapport
    signe = "+" if diff > 0 else ""
    rel = "—" if not rapport else f"{signe}{_n(100 * diff / rapport, 1)} %"
    absolu = _n(round(diff)) if decimales is None else _n(float(diff), decimales)
    return f"{signe}{absolu}", rel


LIBELLES_COMPARAISON = [
    ("collisions", "Nombre_Collisions", None),
    ("ksi", "Total_Accidents_Graves_KSI", None),
    ("taux_ksi_pct", "Taux_Gravite_KSI_Pct (%)", 2),
    ("victimes", "Total_Victimes", None),
    ("vehicules", "Total_Vehicules", None),
    ("moy_vehicules", "Moyenne_Vehicules_Par_Collision", 4),
    ("max_vehicules", "Max_Vehicules_Par_Collision", None),
    ("moy_victimes", "Moyenne_Victimes_Par_Collision", 4),
    ("max_victimes", "Max_Victimes_Par_Collision", None),
    ("cout_societal_gbp", "Cout_Societal_Total (£)", None),
    ("part_conductrices_pct", "Part_Conductrices (%)", 2),
    ("taux_ksi_jeunes_pct", "Taux KSI Jeunes Conducteurs (%)", 2),
]


def rediger_verification(donnees: dict[str, Any], modele: dict[str, Any] | None, comparaison: dict[str, Any]) -> str:
    meta = donnees["meta"]
    ctrl = meta["controles"]
    periode = meta["periode"]
    L: list[str] = []
    a = L.append
    a("# Vérification des KPI — site VIGIE et rapport Power BI")
    a("")
    a(f"> Document généré par `{SCRIPT}` le {meta['genere_le']} — ne pas modifier à la main, relancer le script.")
    a("> Tous les nombres ci-dessous sont calculés ; aucun n'est saisi.")
    a("")
    a("## 1. Méthode")
    a("")
    if modele:
        a(f"- Le `.pbix` (`{source('pbix').name}`) est copié dans `pipelines/_runs/pbix/` (la source n'est jamais "
          f"ouverte en écriture), puis son `DataModel` est décodé par `pipelines/extract_dax.py` "
          f"({modele['meta']['outil']}).")  # fmt: skip
        a(f"- **Extraction DAX réussie** : {len(modele['mesures'])} mesures et "
          f"{len(modele['colonnes_calculees'])} colonnes calculées lues telles quelles (section 2).")  # fmt: skip
        a("- Les tables du modèle ont aussi été lues ligne à ligne pour connaître la période et les valeurs "
          "réellement chargées (section 3).")  # fmt: skip
    else:
        a("- **Extraction DAX impossible** lors de cette exécution : les définitions de la section 4 sont alors des "
          "hypothèses déduites des noms de mesures ; `Cout_Societal_Total` et les cibles valent `null`.")  # fmt: skip
    a(f"- Les KPI du site sont calculés par DuckDB, en flux, sur les fichiers DfT complets "
      f"(`{CSV_COLLISION}`, `…vehicle…`, `…casualty…`), années {periode['debut']} à {periode['fin']}, "
      "en appliquant les définitions DAX (section 4).")  # fmt: skip
    a("")

    if modele:
        mod = modele["modele"]
        a("## 2. Expressions DAX extraites du rapport")
        a("")
        a("### 2.1 Mesures")
        a("")
        for m in modele["mesures"]:
            dossier = f" — dossier « {m['dossier']} »" if m["dossier"] else ""
            a(f"**`{m['table']}[{m['nom']}]`**{dossier}")
            a("")
            a("```dax")
            a(m["expression"].strip())
            a("```")
            a("")
        a("### 2.2 Colonnes calculées")
        a("")
        for c in modele["colonnes_calculees"]:
            a(f"**`{c['table']}[{c['nom']}]`**")
            a("")
            a("```dax")
            a(c["expression"].strip())
            a("```")
            a("")
        a("### 2.3 Source des tables")
        a("")
        a("| Table | Source Power Query |")
        a("|---|---|")
        for r in modele["requetes"]:
            origine = re.search(r'(Sql\.Database\([^)]*\)|File\.Contents\("[^"]*"\))', r["expression"])
            a(f"| `{r['table']}` | `{origine.group(1) if origine else 'non identifiée'}` |")
        a("")
        a("Les tables `DIM_*` et `FACT_COLLISION` viennent donc de la base SQL Server `DW_RoadSafety` "
          "(Data Warehouse de l'équipe), pas directement des CSV DfT. Les scripts d'alimentation de cette base "
          "ne sont pas dans le `.pbix`.")  # fmt: skip
        a("")
        rapport = modele.get("rapport")
        if rapport:
            a("### 2.4 Filtres et segments enregistrés dans le rapport")
            a("")
            a(f"Pages : {', '.join(str(p) for p in rapport['pages'])}.")
            a("")
            a("| Niveau | Page | Champ | Type | Origine | Condition enregistrée | Top N |")
            a("|---|---|---|---|---|---|---:|")
            for f in rapport["filtres"]:
                a(f"| {f['niveau']} | {f['page'] or '—'} | `{f['champ']}` | {f['type']} | {f['origine'] or '—'} | "
                  f"{_n(f['condition_enregistree'])} | {_n(f['top'])} |")  # fmt: skip
            a("")
            a("| Segment (page) | Champ | Sélection enregistrée |")
            a("|---|---|---|")
            for sg in rapport["segments"]:
                a(f"| {sg['page'] or '—'} | `{sg['champ']}` | {_n(sg['selection_enregistree'])} |")
            a("")
            a("Un filtre sans condition enregistrée ne restreint pas les données ; sans sélection de segment, "
              "le rapport s'ouvre sur toutes les années du modèle.")  # fmt: skip
            a("")

        a("## 3. Ce que contient réellement le modèle Power BI")
        a("")
        dt, dl = mod["dim_temps"], mod["dim_lieu"]
        a(f"- `FACT_COLLISION` : **{_n(mod['lignes_faits'])} lignes** "
          f"({_n(mod['collisions_distinctes'])} `collision_id` distincts).")  # fmt: skip
        a(f"- `DIM_TEMPS` : {_n(dt['lignes'])} jours, du {dt['date_min']} au {dt['date_max']} "
          f"→ **années {dt['annees'][0]} à {dt['annees'][-1]}**. Heures distinctes : {dt['heures_distinctes']} "
          f"(le modèle ne porte pas l'heure). Noms de jour exacts par rapport au calendrier : "
          f"{_n(dt['part_noms_de_jour_exacts_pct'], 1)} % des lignes.")  # fmt: skip
        a(f"- `DIM_LIEU` : {_n(dl['lignes'])} lieux, {dl['autorites_locales_distinctes']} autorités locales "
          f"distinctes (préfixes des codes : {_liste(dl['prefixes_autorite_locale'])}), `accident_index` "
          f"commençant par : {_liste(dl['prefixes_annee_accident_index'])} ; "
          f"{_n(dl['coordonnees_renseignees'])} ligne(s) avec latitude renseignée.")  # fmt: skip
        a(f"- Clés distinctes réellement utilisées par les faits : {_liste(mod['cles_distinctes_dans_les_faits'])}.")
        a(f"- `est_ksi` ⇔ `collision_severity` ∈ {{1, 2}} sur toutes les lignes : "
          f"**{_n(mod['est_ksi_equivaut_gravite_1_ou_2'])}**.")  # fmt: skip
        a("- `cost_societal_gbp` par gravité (valeurs distinctes observées) :")
        a("")
        a("| collision_severity | est_ksi | cost_societal_gbp | lignes |")
        a("|---|---|---:|---:|")
        for r in mod["regles_gravite"]:
            a(f"| {r['collision_severity']} | {_n(r['est_ksi'])} | {_n(r['cost_societal_gbp'])} | {_n(r['lignes'])} |")
        a("")
        a("Valeurs des mesures dans le modèle, par année (ce que les visuels du rapport affichent) :")
        a("")
        a("| Année | Collisions | KSI | Taux KSI % | Victimes | Véhicules | Moy. véh. | Moy. vict. | Coût sociétal £ | "
          "Part conductrices % | Taux KSI 16-24 % |")  # fmt: skip
        a("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
        for r in mod["par_annee"]:
            a(f"| {r['annee']} | {_n(r['collisions'])} | {_n(r['ksi'])} | {_n(r['taux_ksi_pct'], 2)} | "
              f"{_n(r['victimes'])} | {_n(r['vehicules'])} | {_n(r['moy_vehicules'], 4)} | "
              f"{_n(r['moy_victimes'], 4)} | {_n(r['cout_societal_gbp'])} | {_n(r['part_conductrices_pct'], 2)} | "
              f"{_n(r['taux_ksi_jeunes_pct'], 2)} |")  # fmt: skip
        a("")
        taux = {r["taux_ksi_pct"] for r in mod["par_annee"]}
        moy = {r["moy_vehicules"] for r in mod["par_annee"]}
        ronds = all(r["collisions"] % 10_000 == 0 for r in mod["par_annee"])
        a("**Constat.** "
          f"Le modèle contient {_n(mod['lignes_faits'])} lignes réparties en volumes annuels "
          f"{'qui sont tous des multiples de 10 000 ' if ronds else ''}"
          f"({', '.join(_n(r['collisions']) for r in mod['par_annee'])}), avec "
          f"{'un taux KSI identique chaque année' if len(taux) == 1 else 'des taux KSI variables'} "
          f"({', '.join(_n(t, 2) for t in sorted(taux))} %) et "
          f"{'une moyenne de véhicules identique chaque année' if len(moy) == 1 else 'des moyennes variables'}. "
          f"Les fichiers DfT publiés comptent, eux, {_n(ctrl['collisions'])} collisions de {periode['debut']} à "
          f"{periode['fin']}, avec des volumes et des taux qui varient d'une année à l'autre (section 5). "
          "La table de faits du Data Warehouse chargée dans le rapport n'est donc **pas** l'intégralité des "
          "collisions DfT : ses volumes ne peuvent pas être retrouvés à partir des CSV. L'origine exacte de ces "
          "lignes (échantillon, génération, duplication) n'est pas documentée dans le `.pbix` ; ce point est à "
          "confirmer par l'équipe.")  # fmt: skip
        a("")

    a("## 4. Définitions retenues pour le site")
    a("")
    a("| Mesure | Définition appliquée aux fichiers DfT |")
    a("|---|---|")
    for nom, texte in meta["definitions"].items():
        a(f"| `{nom}` | {texte} |")
    a("")
    a("Hypothèses explicites :")
    a("")
    a("1. **Conducteur / véhicule de référence.** Dans le modèle, chaque ligne de `FACT_COLLISION` porte un seul "
      "`driver_key` et un seul `vehicle_type_key` (titre du visuel : « Collisions selon le sexe du conducteur de "
      "référence »). La règle de choix appartient à l'alimentation du Data Warehouse et n'est pas dans le `.pbix`. "
      "Le site retient le véhicule de plus petit `vehicle_reference` de chaque collision "
      f"({_n(ctrl['collisions_sans_vehicule_reference_1'])} collisions n'ont pas de véhicule n° 1 ; "
      f"{_n(ctrl['collisions_sans_vehicule'])} collision(s) sans aucun véhicule).")  # fmt: skip
    a("2. **Coût sociétal.** `cost_societal_gbp` est une colonne du Data Warehouse ; dans le modèle elle ne prend "
      "qu'une valeur par gravité (tableau de la section 3). Le site applique ces mêmes coûts unitaires à "
      "`collision_severity`. Ce sont les paramètres du projet, pas un barème officiel DfT.")  # fmt: skip
    a("3. **Cibles.** Les mesures `Cible_*` et `Objectif KSI Conducteurs` sont des constantes DAX ; elles sont "
      "recopiées telles quelles dans `kpis_uk.json → cibles` (les taux, exprimés en fraction dans le DAX, sont "
      f"convertis en %) : {_liste(donnees['cibles'])}. Elles ne dépendent pas du filtre d'année du rapport.")  # fmt: skip
    a("")
    a("Contrôles de cohérence interne des fichiers DfT "
      f"({periode['debut']}-{periode['fin']}) :")  # fmt: skip
    a("")
    a(f"- `collision_index` unique : {_n(ctrl['collision_index_uniques'])} ({_n(ctrl['collisions'])} collisions) ;")
    a(f"- `SUM(number_of_casualties)` = {_n(ctrl['somme_number_of_casualties'])} ; lignes du fichier casualty = "
      f"{_n(ctrl['lignes_csv_casualty'])} ;")  # fmt: skip
    a(f"- `SUM(number_of_vehicles)` = {_n(ctrl['somme_number_of_vehicles'])} ; lignes du fichier vehicle = "
      f"{_n(ctrl['lignes_csv_vehicle'])} ;")  # fmt: skip
    a(f"- dates invalides : {_n(ctrl['date_invalide'])} ; dates hors de `collision_year` : "
      f"{_n(ctrl['date_hors_annee'])} ; `day_of_week` incohérent avec la date : "
      f"{_n(ctrl['jour_semaine_incoherent_avec_date'])} ; heures invalides : {_n(ctrl['heure_invalide'])} ; "
      f"gravités invalides : {_n(ctrl['gravite_invalide'])} ;")  # fmt: skip
    a(f"- période couverte : du {ctrl['date_min']} au {ctrl['date_max']} "
      f"(dernière année complète : {_n(meta['derniere_annee_complete'])}).")  # fmt: skip
    a("")

    a("## 5. KPI du site (fichiers DfT)")
    a("")
    a("| Année | Collisions | KSI | Taux KSI % | Victimes | Véhicules | Moy. véh. | Max véh. | Moy. vict. | Max vict. | "
      "Coût sociétal £ | Part conductrices % | Taux KSI 16-24 % |")  # fmt: skip
    a("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for r in donnees["annees"]:
        a(f"| {r['annee']} | {_n(r['collisions'])} | {_n(r['ksi'])} | {_n(r['taux_ksi_pct'], 2)} | "
          f"{_n(r['victimes'])} | {_n(r['vehicules'])} | {_n(r['moy_vehicules'], 4)} | {_n(r['max_vehicules'])} | "
          f"{_n(r['moy_victimes'], 4)} | {_n(r['max_victimes'])} | {_n(r['cout_societal_gbp'])} | "
          f"{_n(r['part_conductrices_pct'], 2)} | {_n(r['taux_ksi_jeunes_pct'], 2)} |")  # fmt: skip
    a("")

    if modele:
        mod = modele["modele"]
        site = {r["annee"]: r for r in donnees["annees"]}
        a("## 6. Comparaison site (DfT) / rapport (modèle Power BI)")
        a("")
        a("Écart = site − rapport ; écart % = écart / rapport.")
        a("")
        a("| Mesure | Année | Site (DfT) | Rapport | Écart | Écart % |")
        a("|---|---|---:|---:|---:|---:|")
        for champ, libelle, dec in LIBELLES_COMPARAISON:
            for r in mod["par_annee"]:
                s = site.get(r["annee"], {}).get(champ)
                e_abs, e_rel = _ecart(s, r.get(champ), dec)
                a(f"| `{libelle}` | {r['annee']} | {_n(s, dec)} | {_n(r.get(champ), dec)} | {e_abs} | {e_rel} |")
        a("")
        a(f"### Structure sur les années du rapport ({mod['annees'][0]}-{mod['annees'][-1]})")
        a("")
        a("Parts en % des collisions et taux KSI en %, site (DfT) contre rapport.")
        a("")
        correspondances = [
            ("par_gravite", "Gravité (`Libelle_Gravite`)", {1: "Mortel", 2: "Grave", 3: "Léger"}),
            ("par_nb_vehicules", "Nombre de véhicules (`Categorie_Nombre_Vehicules`)",
             {c: lib for c, lib in TRANCHES_VEHICULES}),
            ("par_tranche_age_conducteur", "Âge du conducteur de référence (`Tranche_Age_Conducteur`)",
             {c: lib for c, lib in TRANCHES_AGE}),
            ("par_sexe_conducteur", "Sexe du conducteur de référence (`sex_of_driver`)",
             {"Male": "Male", "Female": "Female", "Unknown": "Unknown"}),
        ]  # fmt: skip
        for cle, titre, table in correspondances:
            rapport = {r["libelle"]: r for r in mod[cle]}
            a(f"**{titre}**")
            a("")
            a("| Modalité | Part site % | Part rapport % | Taux KSI site % | Taux KSI rapport % |")
            a("|---|---:|---:|---:|---:|")
            for code, libelle in table.items():
                s = comparaison.get(cle, {}).get(code, {})
                r = rapport.get(libelle, {})
                a(f"| {libelle} | {_n(s.get('part_pct'), 2)} | {_n(r.get('part_pct'), 2)} | "
                  f"{_n(s.get('taux_ksi_pct'), 2)} | {_n(r.get('taux_ksi_pct'), 2)} |")  # fmt: skip
            a("")
        a("## 7. Conclusion")
        a("")
        communes = [r for r in mod["par_annee"] if r["annee"] in site]
        ecarts = [abs(100 * (site[r["annee"]]["collisions"] - r["collisions"]) / r["collisions"]) for r in communes]
        ecarts_taux = [site[r["annee"]]["taux_ksi_pct"] - r["taux_ksi_pct"] for r in communes]
        a("- **Définitions** : identiques (mesures DAX lues dans le `.pbix` et réappliquées en SQL) ; années "
          f"communes : {', '.join(str(r['annee']) for r in communes) or 'aucune'}.")  # fmt: skip
        if communes:
            a("- **Valeurs** : elles ne coïncident pas. Sur le nombre de collisions, l'écart en valeur absolue va de "
              f"{_n(min(ecarts), 1)} % à {_n(max(ecarts), 1)} % selon l'année ; sur le taux KSI, l'écart "
              f"(site − rapport) va de {_n(float(min(ecarts_taux)), 2)} à {_n(float(max(ecarts_taux)), 2)} "
              "points de pourcentage.")  # fmt: skip
        a("- **Cause** : le rapport lit la table de faits du Data Warehouse (section 3), le site lit les fichiers "
          "DfT complets. Le site n'affiche donc pas les mêmes chiffres que les visuels Power BI ; "
          "`kpis_uk.json → rapport_power_bi` expose les valeurs du rapport pour que l'interface puisse le dire "
          "clairement plutôt que de laisser deux chiffres différents côte à côte sans explication.")  # fmt: skip
        a("- **Mesures non reprises** : `Nb_Profils_Conducteurs`, `Score_Point_Noir_Total` (colonnes techniques du "
          "Data Warehouse, non reproductibles depuis les CSV) ; `K_Securite`, `Couleur_KPI_Collisions`, "
          "`Ecart_Collisions*` (mise en forme des visuels, dérivables des cibles).")  # fmt: skip
        a("")
    return "\n".join(L)


def main() -> None:
    donnees, modele, comparaison = construire()
    chemin = sortie("web_data") / "kpis_uk.json"
    taille = ecrire_json(chemin, donnees)
    if taille * 1024 > TAILLE_MAX_KO:
        raise RuntimeError(f"{chemin.name} : {taille * 1024:.0f} Ko > {TAILLE_MAX_KO} Ko")
    doc = sortie("docs") / "KPI_VERIFICATION.md"
    doc.write_text(rediger_verification(donnees, modele, comparaison) + "\n", encoding="utf-8", newline="\n")

    d = donnees["derniere_annee"]
    print(f"{chemin.relative_to(RACINE)} : {taille * 1024:.1f} Ko")
    print(f"Période {donnees['meta']['periode']} ; DAX extrait : {donnees['meta']['dax_extrait']}")
    for a in donnees["annees"]:
        print(
            f"  {a['annee']} : {a['collisions']} collisions, {a['ksi']} KSI ({a['taux_ksi_pct']} %), "
            f"{a['victimes']} victimes, {a['vehicules']} véhicules, conductrices {a['part_conductrices_pct']} %, "
            f"KSI 16-24 {a['taux_ksi_jeunes_pct']} %"
        )
    print(f"Dernière année {d['annee']} : variations {d['variations']['collisions']}")
    print(f"{doc.relative_to(RACINE)} écrit")


if __name__ == "__main__":
    main()
