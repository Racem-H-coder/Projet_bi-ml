"""Extraction du modèle du rapport Power BI : mesures DAX, colonnes calculées et agrégats réellement chargés.

Le `.pbix` source n'est jamais ouvert en écriture : il est d'abord copié dans `pipelines/_runs/pbix/`
(dossier ignoré par git), puis décodé avec `pbixray` (lecture du `DataModel` VertiPaq).

Sortie : `pipelines/_runs/pbix/modele_power_bi.json` (cache relu par `build_kpis.py`).

Usage : `python -m pipelines.extract_dax`
"""

from __future__ import annotations

import json
import math
import re
import shutil
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pipelines.common import ecrire_json, lire_json, sortie, source

NOM_CACHE = "modele_power_bi.json"
TABLE_FAITS = "FACT_COLLISION"
JOURS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def dossier_pbix() -> Path:
    d = sortie("runs") / "pbix"
    d.mkdir(parents=True, exist_ok=True)
    return d


def copier_pbix() -> Path:
    """Copie de travail du `.pbix` (la source reste intacte). Recopie seulement si la source a changé."""
    origine = source("pbix")
    copie = dossier_pbix() / "rapport.pbix"
    if not origine.exists():
        if copie.exists():
            return copie
        raise FileNotFoundError(f"Rapport Power BI introuvable : {origine}")
    if (
        not copie.exists()
        or copie.stat().st_size != origine.stat().st_size
        or (copie.stat().st_mtime < origine.stat().st_mtime)
    ):
        shutil.copy2(origine, copie)
    return copie


def _texte(v: Any) -> str | None:
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    s = str(v).strip()
    return s or None


def _mesures_dataframe(df: Any) -> dict[str, Any]:
    """Applique les définitions DAX du rapport à un sous-ensemble de la table de faits du modèle."""
    n = len(df)
    if n == 0:
        return {"collisions": 0}
    ksi = int(df["est_ksi"].astype(bool).sum())
    victimes = int(df["number_of_casualties"].sum())
    vehicules = int(df["number_of_vehicles"].sum())
    jeunes = df[(df["age_of_driver"] >= 16) & (df["age_of_driver"] <= 24)]
    n_jeunes = len(jeunes)
    ksi_jeunes = int(jeunes["est_ksi"].astype(bool).sum())
    femmes = int((df["sex_of_driver"] == "Female").sum())
    return {
        "collisions": n,
        "ksi": ksi,
        "taux_ksi_pct": round(100 * ksi / n, 2),
        "victimes": victimes,
        "vehicules": vehicules,
        "moy_vehicules": round(vehicules / n, 4),
        "max_vehicules": int(df["number_of_vehicles"].max()),
        "moy_victimes": round(victimes / n, 4),
        "max_victimes": int(df["number_of_casualties"].max()),
        "cout_societal_gbp": float(df["cost_societal_gbp"].sum()),
        "collisions_conductrices": femmes,
        "part_conductrices_pct": round(100 * femmes / n, 2),
        "collisions_jeunes_conducteurs": n_jeunes,
        "ksi_jeunes_conducteurs": ksi_jeunes,
        "taux_ksi_jeunes_pct": round(100 * ksi_jeunes / n_jeunes, 2) if n_jeunes else None,
    }


def _repartition(df: Any, colonne: str) -> list[dict[str, Any]]:
    total = len(df)
    g = df.groupby(colonne, dropna=False).agg(collisions=("collision_id", "size"), ksi=("est_ksi", "sum"))
    g = g.sort_values("collisions", ascending=False)
    lignes = []
    for libelle, r in g.iterrows():
        c = int(r["collisions"])
        k = int(r["ksi"])
        lignes.append(
            {
                "libelle": _texte(libelle) or "(vide)",
                "collisions": c,
                "ksi": k,
                "taux_ksi_pct": round(100 * k / c, 2) if c else None,
                "part_pct": round(100 * c / total, 2) if total else None,
            }
        )
    return lignes


def _agregats_modele(m: Any) -> dict[str, Any]:
    """Valeurs réellement chargées dans le modèle (ce que les visuels du rapport affichent)."""
    import pandas as pd

    fact = m.get_table(TABLE_FAITS)
    temps = m.get_table("DIM_TEMPS")
    cond = m.get_table("DIM_CONDUCTEUR")
    lieu = m.get_table("DIM_LIEU")
    road = m.get_table("DIM_ROAD")

    df = fact.merge(temps[["temps_key", "year", "month"]], on="temps_key", how="left")
    df = df.merge(
        cond[["driver_key", "age_of_driver", "sex_of_driver", "Tranche_Age_Conducteur"]], on="driver_key", how="left"
    )
    df = df.merge(road[["road_key", "Type de route"]], on="road_key", how="left")

    # Règle est_ksi et coûts unitaires : lus dans les données du modèle, jamais supposés
    croise = df.groupby(["collision_severity", "est_ksi", "cost_societal_gbp"]).size().reset_index(name="lignes")
    regles = [
        {
            "collision_severity": int(r["collision_severity"]),
            "est_ksi": bool(r["est_ksi"]),
            "cost_societal_gbp": float(r["cost_societal_gbp"]),
            "lignes": int(r["lignes"]),
        }
        for _, r in croise.iterrows()
    ]
    par_gravite: dict[int, list[dict[str, Any]]] = {}
    for r in regles:
        par_gravite.setdefault(r["collision_severity"], []).append(r)
    cout_unique = all(len(v) == 1 for v in par_gravite.values())
    couts_unitaires = (
        {str(g): v[0]["cost_societal_gbp"] for g, v in sorted(par_gravite.items())} if cout_unique else None
    )
    ksi_regle = all(r["est_ksi"] == (r["collision_severity"] in (1, 2)) for r in regles)

    annees = sorted(int(a) for a in df["year"].dropna().unique())
    par_annee = [{"annee": a, **_mesures_dataframe(df[df["year"] == a])} for a in annees]

    dates = pd.to_datetime(temps["date"])
    noms_reels = dates.dt.day_of_week.map(lambda i: JOURS_EN[int(i)])
    jours_coherents = float((noms_reels.to_numpy() == temps["day_name"].astype(str).to_numpy()).mean())

    par_mois = df.groupby("month").size()
    return {
        "table_faits": TABLE_FAITS,
        "lignes_faits": len(fact),
        "collisions_distinctes": int(fact["collision_id"].nunique()),
        "dim_temps": {
            "lignes": len(temps),
            "date_min": str(dates.min().date()),
            "date_max": str(dates.max().date()),
            "annees": sorted(int(a) for a in temps["year"].dropna().unique()),
            "heures_distinctes": sorted(int(h) for h in temps["hour"].dropna().unique()),
            "part_noms_de_jour_exacts_pct": round(100 * jours_coherents, 2),
        },
        "dim_lieu": {
            "lignes": len(lieu),
            "lieux_references_par_les_faits": int(fact["location_key"].nunique()),
            "autorites_locales_distinctes": int(lieu["local_authority_name"].nunique()),
            "prefixes_autorite_locale": {
                str(k): int(v) for k, v in lieu["local_authority_name"].astype(str).str[:3].value_counts().items()
            },
            "prefixes_annee_accident_index": {
                str(k): int(v) for k, v in lieu["accident_index"].astype(str).str[:4].value_counts().items()
            },
            "coordonnees_renseignees": int(lieu["latitude"].notna().sum()),
        },
        "cles_distinctes_dans_les_faits": {c: int(fact[c].nunique()) for c in fact.columns if c.endswith("_key")},
        "regles_gravite": regles,
        "est_ksi_equivaut_gravite_1_ou_2": bool(ksi_regle),
        "couts_unitaires_gbp": couts_unitaires,
        "annees": annees,
        "par_annee": par_annee,
        "toutes_annees": _mesures_dataframe(df),
        "par_mois": [{"mois": int(k), "collisions": int(v)} for k, v in par_mois.items()],
        "par_gravite": _repartition(df, "Libelle_Gravite"),
        "par_type_route": _repartition(df, "Type de route"),
        "par_nb_vehicules": _repartition(df, "Categorie_Nombre_Vehicules"),
        "par_nb_victimes": _repartition(df, "Categorie_Nombre_Victimes"),
        "par_sexe_conducteur": _repartition(df, "sex_of_driver"),
        "par_tranche_age_conducteur": _repartition(df, "Tranche_Age_Conducteur"),
    }


def _champ(champ: dict[str, Any] | None) -> str | None:
    """`Table[colonne ou mesure]` d'un champ PBIR."""
    for genre in ("Column", "Measure"):
        if champ and genre in champ:
            entite = champ[genre].get("Expression", {}).get("SourceRef", {}).get("Entity")
            return f"{entite}[{champ[genre].get('Property')}]"
    return None


def _filtres_rapport(copie: Path) -> dict[str, Any]:
    """Filtres et segments enregistrés dans la définition du rapport (`Report/definition`, format PBIR)."""
    definitions: dict[str, Any] = {}
    with zipfile.ZipFile(copie) as z:
        for nom in z.namelist():
            if nom.startswith("Report/definition/") and nom.endswith(".json"):
                try:
                    definitions[nom] = json.loads(z.read(nom).decode("utf-8-sig"))
                except (UnicodeDecodeError, json.JSONDecodeError):
                    continue
    pages = {nom.split("/")[3]: d.get("displayName") for nom, d in definitions.items() if nom.endswith("/page.json")}
    filtres: list[dict[str, Any]] = []
    segments: list[dict[str, Any]] = []
    for nom, d in sorted(definitions.items()):
        if not isinstance(d, dict):
            continue
        morceaux = nom.split("/")
        page = pages.get(morceaux[3]) if len(morceaux) > 3 and morceaux[2] == "pages" else None
        niveau = "visuel" if nom.endswith("/visual.json") else "page" if nom.endswith("/page.json") else "rapport"
        for f in d.get("filterConfig", {}).get("filters", []):
            top = re.search(r'"Top":\s*(\d+)', json.dumps(f))
            filtres.append(
                {
                    "niveau": niveau,
                    "page": page,
                    "champ": _champ(f.get("field")),
                    "type": f.get("type"),
                    "origine": f.get("howCreated"),
                    "condition_enregistree": "filter" in f,
                    "top": int(top.group(1)) if top else None,
                }
            )
        visuel = d.get("visual", {}) if niveau == "visuel" else {}
        if visuel.get("visualType") == "slicer":
            projections = visuel.get("query", {}).get("queryState", {}).get("Values", {}).get("projections", [])
            generaux = visuel.get("objects", {}).get("general", [])
            segments.append(
                {
                    "page": page,
                    "champ": _champ(projections[0].get("field")) if projections else None,
                    "selection_enregistree": any("filter" in g.get("properties", {}) for g in generaux),
                }
            )
    return {"pages": list(pages.values()), "filtres": filtres, "segments": segments}


def extraire() -> dict[str, Any]:
    """Décode le modèle du `.pbix` et écrit le cache JSON."""
    from importlib.metadata import version

    from pbixray import PBIXRay

    copie = copier_pbix()
    m = PBIXRay(str(copie))

    mesures = [
        {
            "table": _texte(r.get("TableName")),
            "nom": _texte(r.get("Name")),
            "dossier": _texte(r.get("DisplayFolder")),
            "expression": (_texte(r.get("Expression")) or ""),
        }
        for _, r in m.dax_measures.iterrows()
    ]
    colonnes = [
        {
            "table": _texte(r.get("TableName")),
            "nom": _texte(r.get("ColumnName")),
            "expression": (_texte(r.get("Expression")) or ""),
        }
        for _, r in m.dax_columns.iterrows()
        if not str(r.get("TableName", "")).startswith(("DateTableTemplate", "LocalDateTable"))
    ]
    requetes = [
        {"table": _texte(r.get("TableName")), "expression": (_texte(r.get("Expression")) or "")}
        for _, r in m.power_query.iterrows()
    ]
    relations = [
        {
            "de": f"{r.get('FromTableName')}[{r.get('FromColumnName')}]",
            "vers": f"{r.get('ToTableName')}[{r.get('ToColumnName')}]",
            "cardinalite": _texte(r.get("Cardinality")),
            "active": bool(r.get("IsActive")),
        }
        for _, r in m.relationships.iterrows()
    ]
    resultat = {
        "meta": {
            "genere_le": datetime.now(UTC).isoformat(timespec="seconds"),
            "script": "pipelines/extract_dax.py",
            "source": str(source("pbix")),
            "outil": f"pbixray {version('pbixray')}",
            "taille_pbix_octets": copie.stat().st_size,
        },
        "tables": [t for t in m.tables if not str(t).startswith(("DateTableTemplate", "LocalDateTable"))],
        "mesures": mesures,
        "colonnes_calculees": colonnes,
        "requetes": requetes,
        "relations": relations,
        "rapport": _filtres_rapport(copie),
        "modele": _agregats_modele(m),
    }
    ecrire_json(dossier_pbix() / NOM_CACHE, resultat, compact=False)
    return resultat


def charger_modele(*, forcer: bool = False) -> dict[str, Any] | None:
    """Modèle Power BI décodé (cache si à jour), ou `None` si l'extraction est impossible."""
    cache = dossier_pbix() / NOM_CACHE
    origine = source("pbix")
    cache_a_jour = cache.exists() and (not origine.exists() or cache.stat().st_mtime >= origine.stat().st_mtime)
    if cache_a_jour and not forcer:
        return lire_json(cache)
    try:
        return extraire()
    except Exception as exc:  # noqa: BLE001 - toute panne d'extraction doit laisser build_kpis continuer
        print(f"[extract_dax] extraction impossible : {exc!r}")
        return lire_json(cache) if cache.exists() else None


def mesure(modele: dict[str, Any] | None, nom: str) -> str | None:
    """Expression DAX d'une mesure du rapport (texte exact), ou `None`."""
    if not modele:
        return None
    for m in modele["mesures"]:
        if m["nom"] == nom:
            return m["expression"].strip()
    return None


def constante(modele: dict[str, Any] | None, nom: str) -> float | None:
    """Valeur d'une mesure dont l'expression DAX est une simple constante numérique (cibles), sinon `None`."""
    expr = mesure(modele, nom)
    if expr is None or not re.fullmatch(r"-?\d+(\.\d+)?", expr):
        return None
    return float(expr)


def main() -> None:
    r = extraire()
    mod = r["modele"]
    print(f"{len(r['mesures'])} mesures DAX, {len(r['colonnes_calculees'])} colonnes calculées")
    print(f"{mod['table_faits']} : {mod['lignes_faits']} lignes, années {mod['annees']}")
    for a in mod["par_annee"]:
        print(f"  {a['annee']} : {a['collisions']} collisions, {a['ksi']} KSI ({a['taux_ksi_pct']} %)")
    print(f"Coûts unitaires (GBP) par gravité : {mod['couts_unitaires_gbp']}")
    print(f"Cache : {dossier_pbix() / NOM_CACHE}")


if __name__ == "__main__":
    main()
