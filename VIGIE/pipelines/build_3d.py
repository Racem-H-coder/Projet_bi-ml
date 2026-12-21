"""Agrégations pour les scènes 3D de l'espace EXPLORER.

- `web/public/data/3d/uk_cells.json` : collisions du Royaume-Uni par cellule (~2 km) et par année (deck.gl) ;
- `web/public/data/3d/chicago_points.json` : points de test du modèle de classification de l'équipe (vrai / prédit) ;
- `web/public/data/3d/metro_surface.json` : volume moyen de trafic par jour de semaine × heure, global et par météo.

Sources en lecture seule, lues en flux par DuckDB. Types TypeScript : `web/src/types/trois-d.ts`.

Usage : `python -m pipelines.build_3d` (ou `python -m pipelines.build_3d uk chicago metro` pour une partie).
"""

from __future__ import annotations

import csv
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import duckdb

from pipelines.common import CONFIG, RACINE, ecrire_json, sortie, source

SCRIPT = "pipelines/build_3d.py"
CSV_COLLISION = "dft-road-casualty-statistics-collision-1979-latest-published-year.csv"
CSV_CODES = "CODES_DFT.csv"
CHICAGO_PREDICTIONS = Path("chicago") / "notebook output" / "classification" / "classification_predictions_test.csv"
METRO_NETTOYE = Path("metro") / "notebook output" / "preparation" / "cleaned_data.csv"
METRO_BRUT = Path("metro") / "data" / "metro_interstate_traffic_volume.csv"

# Grille régulière en degrés : 0,009° de latitude ≈ 1,00 km ; 0,015° de longitude ≈ 1,00 km à 53° N
DEG_LAT_PAR_KM = 0.009
DEG_LON_PAR_KM = 0.015
# Emprise de validité des coordonnées (Grande-Bretagne et îles) ; hors emprise = coordonnée invalide
UK_EMPRISE = {"lon_min": -9.0, "lon_max": 2.5, "lat_min": 49.0, "lat_max": 61.5}
CHICAGO_EMPRISE = {"lon_min": -89.0, "lon_max": -87.0, "lat_min": 41.0, "lat_max": 43.0}
TAILLE_MAX_CHICAGO_MO = 3.0
GRAINE = 42

JOURS_FR = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
JOURS_COURTS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."]
POINTE_MATIN = (5, 11)
POINTE_SOIR = (14, 20)


# --------------------------------------------------------------------------------------- utilitaires
def _sql_chemin(chemin: Path) -> str:
    return chemin.as_posix().replace("'", "''")


def _lignes(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict[str, Any]]:
    cur = con.execute(sql)
    noms = [d[0] for d in cur.description]
    return [dict(zip(noms, ligne, strict=True)) for ligne in cur.fetchall()]


def _pct(numerateur: float, denominateur: float) -> float | None:
    return round(100 * numerateur / denominateur, 2) if denominateur else None


def _horodatage() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _zones() -> dict[str, str]:
    """Libellés des districts ONS (`local_authority_ons_district`) de `CODES_DFT.csv`."""
    zones: dict[str, str] = {}
    with (source("data_dw") / CSV_CODES).open(encoding="utf-8-sig", newline="") as f:
        for ligne in csv.DictReader(f, delimiter=";"):
            if ligne["champ"].strip() == "local_authority_ons_district":
                zones[ligne["code"].strip()] = ligne["libelle"].strip()
    return zones


# ------------------------------------------------------------------------------------------------- UK
def _charger_collisions(con: duckdb.DuckDBPyConnection, annee_min: int) -> None:
    con.execute(
        f"""
        CREATE TEMP TABLE collisions AS
        SELECT TRY_CAST(collision_year AS INTEGER) AS annee,
               TRY_CAST(collision_severity AS INTEGER) AS gravite,
               TRY_CAST(longitude AS DOUBLE) AS lon,
               TRY_CAST(latitude AS DOUBLE) AS lat,
               local_authority_ons_district AS zone
        FROM read_csv('{_sql_chemin(source("data_dw") / CSV_COLLISION)}', all_varchar = true, header = true)
        WHERE TRY_CAST(collision_year AS INTEGER) >= {annee_min}
        """
    )
    # Coordonnée valide = renseignée et dans l'emprise ; une coordonnée manquante donne NULL, donc FALSE ici
    e = UK_EMPRISE
    con.execute(
        f"""
        ALTER TABLE collisions ADD COLUMN geolocalisee BOOLEAN;
        UPDATE collisions SET geolocalisee = coalesce(
            lon BETWEEN {e["lon_min"]} AND {e["lon_max"]} AND lat BETWEEN {e["lat_min"]} AND {e["lat_max"]}, FALSE);
        CREATE TEMP TABLE geo AS SELECT * FROM collisions WHERE geolocalisee;
        """
    )


def _grille_uk(con: duckdb.DuckDBPyConnection, pas_km: float, zones: dict[str, str]) -> dict[str, Any]:
    """Agrège les collisions géolocalisées sur une grille régulière en degrés, par année."""
    pas_lat = round(DEG_LAT_PAR_KM * pas_km, 6)
    pas_lon = round(DEG_LON_PAR_KM * pas_km, 6)
    annees = [r["annee"] for r in _lignes(con, "SELECT DISTINCT annee FROM collisions ORDER BY annee")]

    par_annee = ", ".join(
        f"count(*) FILTER (WHERE annee = {a}) AS c{a}, count(*) FILTER (WHERE annee = {a} AND gravite IN (1, 2)) AS k{a}"
        for a in annees
    )
    lignes = _lignes(
        con,
        f"""
        SELECT CAST(floor(lon / {pas_lon}) AS INTEGER) AS ix,
               CAST(floor(lat / {pas_lat}) AS INTEGER) AS iy,
               mode(zone) AS zone,
               count(*) AS total,
               count(*) FILTER (WHERE gravite IN (1, 2)) AS total_ksi,
               {par_annee}
        FROM geo GROUP BY 1, 2 ORDER BY iy, ix
        """,
    )

    codes_zone = sorted({r["zone"] for r in lignes if r["zone"] is not None})
    index_zone = {code: i for i, code in enumerate(codes_zone)}
    colonnes = ["lon", "lat", "zone"]
    for a in annees:
        colonnes += [f"c{a}", f"k{a}"]

    def centre(r: dict[str, Any]) -> tuple[float, float]:
        return round((r["ix"] + 0.5) * pas_lon, 4), round((r["iy"] + 0.5) * pas_lat, 4)

    cellules = []
    for r in lignes:
        lon, lat = centre(r)
        ligne: list[Any] = [lon, lat, index_zone.get(r["zone"], -1)]
        for a in annees:
            ligne += [r[f"c{a}"], r[f"k{a}"]]
        cellules.append(ligne)

    totaux = _lignes(
        con,
        """
        SELECT annee,
               count(*) FILTER (WHERE geolocalisee) AS collisions,
               count(*) FILTER (WHERE geolocalisee AND gravite IN (1, 2)) AS ksi,
               count(*) FILTER (WHERE NOT geolocalisee) AS sans_coordonnees
        FROM collisions GROUP BY 1 ORDER BY 1
        """,
    )
    for t in totaux:
        t["taux_ksi_pct"] = _pct(t["ksi"], t["collisions"])

    def resume_cellule(rang: int, r: dict[str, Any]) -> dict[str, Any]:
        lon, lat = centre(r)
        return {
            "rang": rang,
            "lon": lon,
            "lat": lat,
            "collisions": r["total"],
            "ksi": r["total_ksi"],
            "taux_ksi_pct": _pct(r["total_ksi"], r["total"]),
            "zone_code": r["zone"],
            "zone_libelle": zones.get(r["zone"]) if r["zone"] else None,
        }

    top_cellules = [
        resume_cellule(i + 1, r)
        for i, r in enumerate(sorted(lignes, key=lambda r: (-r["total"], r["iy"], r["ix"]))[:10])
    ]
    top_zones = [
        {
            "rang": i + 1,
            "zone_code": r["zone"],
            "zone_libelle": zones.get(r["zone"]) if r["zone"] else None,
            "collisions": r["collisions"],
            "ksi": r["ksi"],
            "taux_ksi_pct": _pct(r["ksi"], r["collisions"]),
        }
        for i, r in enumerate(
            _lignes(
                con,
                """SELECT zone, count(*) AS collisions, count(*) FILTER (WHERE gravite IN (1, 2)) AS ksi
                   FROM geo GROUP BY 1 ORDER BY collisions DESC, zone LIMIT 10""",
            )
        )
    ]
    total = sum(t["collisions"] for t in totaux)
    total_ksi = sum(t["ksi"] for t in totaux)
    return {
        "meta": {
            "genere_le": _horodatage(),
            "script": SCRIPT,
            "source": f"DATA_DW/{CSV_COLLISION}",
            "sources": [f"DATA_DW/{CSV_COLLISION}", f"DATA_DW/{CSV_CODES}"],
            "licence": "Department for Transport — Open Government Licence v3.0",
            "grille": (
                "Grille régulière en degrés WGS84 : cellule = (floor(longitude / pas_lon_deg), "
                "floor(latitude / pas_lat_deg)) ; lon/lat exportés = centre de la cellule."
            ),
            "pas_km": pas_km,
            "pas_lat_deg": pas_lat,
            "pas_lon_deg": pas_lon,
            "pas_configure_km": float(CONFIG["uk"]["taille_cellule_km"]),
            "definition_ksi": "collision_severity ∈ {1 (mortel), 2 (grave)}",
            "emprise_valide": UK_EMPRISE,
            "annees": annees,
            "n_cellules": len(cellules),
            "n_collisions": total,
            "n_ksi": total_ksi,
            "taux_ksi_pct": _pct(total_ksi, total),
            "n_sans_coordonnees": sum(t["sans_coordonnees"] for t in totaux),
            "max_collisions_cellule_annee": max(r[f"c{a}"] for r in lignes for a in annees),
            "max_collisions_cellule": max(r["total"] for r in lignes),
            "totaux_par_annee": totaux,
            "resume": {"top_cellules": top_cellules, "top_zones": top_zones},
        },
        "colonnes": colonnes,
        "zones": [[code, zones.get(code)] for code in codes_zone],
        "cellules": cellules,
    }


def construire_uk() -> tuple[Path, float, dict[str, Any]]:
    """Écrit `uk_cells.json` ; agrandit le pas d'un km tant que le fichier dépasse la taille maximale."""
    annee_min = int(CONFIG["uk"]["annee_min"])
    taille_max = float(CONFIG["uk"]["taille_max_mo"])
    pas_km = float(CONFIG["uk"]["taille_cellule_km"])
    chemin = sortie("web_data") / "3d" / "uk_cells.json"
    zones = _zones()
    con = duckdb.connect()
    _charger_collisions(con, annee_min)
    while True:
        donnees = _grille_uk(con, pas_km, zones)
        taille = ecrire_json(chemin, donnees)
        if taille <= taille_max:
            break
        pas_km += 1.0
    con.close()
    return chemin, taille, donnees


# -------------------------------------------------------------------------------------------- Chicago
def _matrice(lignes: list[tuple[int, int]]) -> dict[str, int]:
    """Matrice de confusion (positif = accident avec blessé) à partir de couples (vrai, prédit)."""
    return {
        "vp": sum(1 for v, p in lignes if v == 1 and p == 1),
        "fp": sum(1 for v, p in lignes if v == 0 and p == 1),
        "vn": sum(1 for v, p in lignes if v == 0 and p == 0),
        "fn": sum(1 for v, p in lignes if v == 1 and p == 0),
    }


def _metriques(m: dict[str, int]) -> dict[str, float | None]:
    total = m["vp"] + m["fp"] + m["vn"] + m["fn"]
    precision = m["vp"] / (m["vp"] + m["fp"]) if (m["vp"] + m["fp"]) else None
    rappel = m["vp"] / (m["vp"] + m["fn"]) if (m["vp"] + m["fn"]) else None
    f1 = 2 * precision * rappel / (precision + rappel) if precision and rappel else None
    return {
        "exactitude": round((m["vp"] + m["vn"]) / total, 4) if total else None,
        "precision": None if precision is None else round(precision, 4),
        "rappel": None if rappel is None else round(rappel, 4),
        "f1": None if f1 is None else round(f1, 4),
    }


def _seuil(lignes: list[tuple[float | None, float | None, int, int, float]]) -> dict[str, Any]:
    """Déduit le seuil de décision des colonnes : il sépare les probabilités des classes prédites 0 et 1."""
    max_negatif = max((p for *_, pred, p in lignes if pred == 0), default=None)
    min_positif = min((p for *_, pred, p in lignes if pred == 1), default=None)
    seuil = 0.5
    separable = (max_negatif is None or max_negatif < seuil) and (min_positif is None or min_positif >= seuil)
    coherentes = sum(1 for *_, pred, p in lignes if pred == int(p >= seuil))
    return {
        "seuil": seuil if separable else None,
        "proba_max_predit_0": max_negatif,
        "proba_min_predit_1": min_positif,
        "regle": "predit == (proba >= seuil)",
        "lignes_conformes": coherentes,
        "regle_verifiee": coherentes == len(lignes),
    }


def construire_chicago() -> tuple[Path, float, dict[str, Any]]:
    fichier = source("ml_new") / CHICAGO_PREDICTIONS
    con = duckdb.connect()
    lignes: list[tuple[float | None, float | None, int, int, float]] = con.execute(
        f"""SELECT longitude, latitude, CAST(y_true_blesse AS INTEGER), CAST(y_pred_champion AS INTEGER),
                   CAST(y_prob_champion AS DOUBLE)
            FROM read_csv('{_sql_chemin(fichier)}', header = true)"""
    ).fetchall()
    con.close()

    e = CHICAGO_EMPRISE
    valides = [
        r
        for r in lignes
        if r[0] is not None
        and r[1] is not None
        and e["lon_min"] <= r[0] <= e["lon_max"]
        and e["lat_min"] <= r[1] <= e["lat_max"]
    ]
    sans_coord = sum(1 for r in lignes if r[0] is None or r[1] is None)
    seuil = _seuil(lignes)

    def assembler(
        selection: list[tuple[float | None, float | None, int, int, float]], echantillon: bool
    ) -> dict[str, Any]:
        points = [
            [round(lon, 5), round(lat, 5), vrai, predit, round(proba, 3)] for lon, lat, vrai, predit, proba in selection
        ]
        matrice = _matrice([(r[2], r[3]) for r in lignes])
        matrice_points = _matrice([(r[2], r[3]) for r in selection])
        ambigus = sum(1 for p in points if p[3] != int(p[4] >= 0.5))
        return {
            "meta": {
                "genere_le": _horodatage(),
                "script": SCRIPT,
                "source": f"ML_NEW/{CHICAGO_PREDICTIONS.as_posix()}",
                "licence": "City of Chicago — Traffic Crashes (données ouvertes)",
                "modele": "chicago_classification (champion de l'équipe, colonnes y_pred_champion / y_prob_champion)",
                "cible": "y_true_blesse : 1 = accident avec blessé, 0 = sans blessé",
                "n_lignes": len(lignes),
                "n_points": len(points),
                "n_sans_coordonnees": sans_coord,
                "n_coordonnees_hors_emprise": len(lignes) - sans_coord - len(valides),
                "emprise_valide": CHICAGO_EMPRISE,
                "echantillon": echantillon,
                "graine": GRAINE if echantillon else None,
                "seuil": seuil["seuil"],
                "verification_seuil": seuil,
                "note_proba": (
                    "proba est arrondie à 3 décimales : utiliser la colonne predit (et non proba >= seuil) "
                    f"pour la classe prédite ; {ambigus} point(s) ont une proba arrondie qui franchit le seuil."
                ),
                "positif": "accident avec blessé",
                "matrice_confusion": matrice,
                "metriques": _metriques(matrice),
                "matrice_confusion_points": matrice_points,
                "emprise_points": {
                    "lon_min": min(p[0] for p in points),
                    "lon_max": max(p[0] for p in points),
                    "lat_min": min(p[1] for p in points),
                    "lat_max": max(p[1] for p in points),
                },
            },
            "colonnes": ["lon", "lat", "vrai", "predit", "proba"],
            "points": points,
        }

    chemin = sortie("web_data") / "3d" / "chicago_points.json"
    donnees = assembler(valides, echantillon=False)
    taille = ecrire_json(chemin, donnees)
    if taille > TAILLE_MAX_CHICAGO_MO:
        import random

        cible = int(len(valides) * TAILLE_MAX_CHICAGO_MO / taille * 0.95)
        indices = sorted(random.Random(GRAINE).sample(range(len(valides)), cible))
        donnees = assembler([valides[i] for i in indices], echantillon=True)
        taille = ecrire_json(chemin, donnees)
    return chemin, taille, donnees


# ---------------------------------------------------------------------------------------------- Metro
def _pointe(volumes: list[float | None], plage: tuple[int, int]) -> dict[str, Any] | None:
    """Heure du volume moyen maximal dans la plage [début, fin] incluse ; None si aucune observation."""
    candidats = [(v, h) for h, v in enumerate(volumes) if plage[0] <= h <= plage[1] and v is not None]
    if not candidats:
        return None
    volume, heure = max(candidats, key=lambda c: (c[0], -c[1]))
    return {"heure": heure, "volume": volume}


def _surface(lignes: list[dict[str, Any]]) -> dict[str, Any]:
    """Surface jour (0-6) × heure (0-23) : volume moyen et nombre d'observations par case."""
    volume: list[list[float | None]] = [[None] * 24 for _ in range(7)]
    n = [[0] * 24 for _ in range(7)]
    somme = 0.0
    for r in lignes:
        volume[r["jour"]][r["heure"]] = round(r["volume"], 1)
        n[r["jour"]][r["heure"]] = r["n"]
        somme += r["volume"] * r["n"]
    total = sum(sum(ligne) for ligne in n)
    connus = [v for ligne in volume for v in ligne if v is not None]
    return {
        "n_observations": total,
        "cases_sans_observation": 7 * 24 - len(connus),
        "volume_moyen": round(somme / total, 1) if total else None,
        "volume_min": min(connus) if connus else None,
        "volume_max": max(connus) if connus else None,
        "volume": volume,
        "n": n,
        "pointes": [
            {"jour": j, "matin": _pointe(volume[j], POINTE_MATIN), "soir": _pointe(volume[j], POINTE_SOIR)}
            for j in range(7)
        ],
    }


def construire_metro() -> tuple[Path, float, dict[str, Any]]:
    nettoye = source("ml_new") / METRO_NETTOYE
    con = duckdb.connect()
    if nettoye.exists():
        relatif = METRO_NETTOYE
        con.execute(
            f"""CREATE TEMP TABLE trafic AS
                SELECT CAST(observation_date AS TIMESTAMP) AS instant, CAST(hour AS INTEGER) AS heure,
                       CAST(weekday AS INTEGER) AS jour, weather_main AS meteo,
                       CAST(target_regression AS DOUBLE) AS volume
                FROM read_csv('{_sql_chemin(nettoye)}', header = true)"""
        )
        colonne = "target_regression (volume horaire, véhicules/heure) de cleaned_data.csv (préparation de l'équipe)"
    else:
        relatif = METRO_BRUT
        con.execute(
            f"""CREATE TEMP TABLE trafic AS
                SELECT CAST(date_time AS TIMESTAMP) AS instant, hour(CAST(date_time AS TIMESTAMP)) AS heure,
                       (dayofweek(CAST(date_time AS TIMESTAMP)) + 6) % 7 AS jour, weather_main AS meteo,
                       CAST(traffic_volume AS DOUBLE) AS volume
                FROM read_csv('{_sql_chemin(source("ml_new") / METRO_BRUT)}', header = true)"""
        )
        colonne = "traffic_volume du fichier brut (doublons horaires non retirés)"

    controle = _lignes(
        con,
        """SELECT count(*) AS n, count(DISTINCT instant) AS heures_distinctes,
                  CAST(min(instant) AS VARCHAR) AS debut, CAST(max(instant) AS VARCHAR) AS fin,
                  count(*) FILTER (WHERE jour <> (dayofweek(instant) + 6) % 7) AS jours_incoherents,
                  count(*) FILTER (WHERE heure <> hour(instant)) AS heures_incoherentes
           FROM trafic""",
    )[0]
    requete = """SELECT jour, heure, avg(volume) AS volume, count(*) AS n FROM trafic {filtre} GROUP BY 1, 2"""
    surface_globale = _surface(_lignes(con, requete.format(filtre="")))
    meteos = _lignes(con, "SELECT meteo AS code, count(*) AS n FROM trafic GROUP BY 1 ORDER BY n DESC, code")
    par_meteo = {}
    for m in meteos:
        code = m["code"].replace("'", "''")
        par_meteo[m["code"]] = _surface(_lignes(con, requete.format(filtre=f"WHERE meteo = '{code}'")))
    con.close()

    donnees = {
        "meta": {
            "genere_le": _horodatage(),
            "script": SCRIPT,
            "source": f"ML_NEW/{relatif.as_posix()}",
            "licence": "Metro Interstate Traffic Volume — UCI Machine Learning Repository, CC BY 4.0 (Hogue, 2019)",
            "mesure": colonne,
            "unite": "véhicules par heure",
            "orientation": "volume[jour][heure] et n[jour][heure] ; null = aucune observation dans la case",
            "convention_jours": (
                "jour 0 = lundi … 6 = dimanche (colonne weekday du notebook de préparation, convention "
                "pandas dayofweek ; vérifiée contre la date de chaque observation)"
            ),
            "n_observations": controle["n"],
            "heures_distinctes": controle["heures_distinctes"],
            "periode": {"debut": controle["debut"], "fin": controle["fin"]},
            "jours_incoherents_avec_la_date": controle["jours_incoherents"],
            "heures_incoherentes_avec_la_date": controle["heures_incoherentes"],
            "libelles_meteo": "web/src/i18n/libelles_fr.json → variables.weather_main[code].fr",
            "plages_pointe": {
                "matin": list(POINTE_MATIN),
                "soir": list(POINTE_SOIR),
                "regle": "heure du volume moyen maximal dans la plage, bornes incluses",
            },
        },
        "heures": list(range(24)),
        "jours": [{"index": i, "libelle": JOURS_FR[i], "libelle_court": JOURS_COURTS[i]} for i in range(7)],
        "meteos": [{"champ": "weather_main", "code": m["code"], "n": m["n"]} for m in meteos],
        "global": surface_globale,
        "par_meteo": par_meteo,
    }
    chemin = sortie("web_data") / "3d" / "metro_surface.json"
    taille = ecrire_json(chemin, donnees)
    return chemin, taille, donnees


# ----------------------------------------------------------------------------------------------- main
def main(arguments: list[str] | None = None) -> None:
    demandes = set(arguments if arguments is not None else sys.argv[1:]) or {"uk", "chicago", "metro"}
    inconnus = demandes - {"uk", "chicago", "metro"}
    if inconnus:
        raise SystemExit(f"Scène(s) inconnue(s) : {sorted(inconnus)} (attendu : uk, chicago, metro)")
    if "uk" in demandes:
        chemin, taille, d = construire_uk()
        m = d["meta"]
        print(
            f"{chemin.relative_to(RACINE)} : {taille:.2f} Mo, pas {m['pas_km']} km, {m['n_cellules']} cellules, "
            f"{m['n_collisions']} collisions ({m['n_sans_coordonnees']} sans coordonnées), années {m['annees']}"
        )
    if "chicago" in demandes:
        chemin, taille, d = construire_chicago()
        m = d["meta"]
        print(
            f"{chemin.relative_to(RACINE)} : {taille:.2f} Mo, {m['n_points']} points sur {m['n_lignes']} lignes, "
            f"seuil {m['seuil']} (règle vérifiée : {m['verification_seuil']['regle_verifiee']}), "
            f"matrice {m['matrice_confusion']}"
        )
    if "metro" in demandes:
        chemin, taille, d = construire_metro()
        m = d["meta"]
        print(
            f"{chemin.relative_to(RACINE)} : {taille * 1024:.1f} Ko, {m['n_observations']} observations, "
            f"{len(d['meteos'])} météos, pointes lundi : {d['global']['pointes'][0]}"
        )


if __name__ == "__main__":
    main()
