"""Tests des sorties de ``pipelines/build_kpis.py`` et ``pipelines/build_3d.py``.

Les fichiers générés sont contrôlés sans relire les gros CSV DfT : présence, tailles, cohérence interne
(sommes, taux, formes) et cohérence entre fichiers. Seul le petit fichier de prédictions de Chicago est relu
quand la source est accessible.
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path
from typing import Any

import pytest

from pipelines.common import CONFIG, RACINE, source

DONNEES = RACINE / "web" / "public" / "data"
CHEMIN_KPIS = DONNEES / "kpis_uk.json"
CHEMIN_UK = DONNEES / "3d" / "uk_cells.json"
CHEMIN_CHICAGO = DONNEES / "3d" / "chicago_points.json"
CHEMIN_METRO = DONNEES / "3d" / "metro_surface.json"
CHEMIN_VERIFICATION = RACINE / "docs" / "KPI_VERIFICATION.md"
PREDICTIONS_CHICAGO = (
    source("ml_new") / "chicago" / "notebook output" / "classification" / "classification_predictions_test.csv"
)

LIMITES_MO = {CHEMIN_KPIS: 300 / 1024, CHEMIN_UK: 8.0, CHEMIN_CHICAGO: 3.0, CHEMIN_METRO: 1.0}


def _constante_interdite(nom: str) -> float:
    raise ValueError(f"JSON non strict : {nom}")


def _charger(chemin: Path) -> Any:
    """Lecture stricte : NaN et Infinity sont refusés."""
    with chemin.open(encoding="utf-8") as f:
        return json.load(f, parse_constant=_constante_interdite)


def _pct(numerateur: float, denominateur: float) -> float | None:
    return round(100 * numerateur / denominateur, 2) if denominateur else None


@pytest.fixture(scope="module")
def kpis() -> dict[str, Any]:
    return _charger(CHEMIN_KPIS)


@pytest.fixture(scope="module")
def uk() -> dict[str, Any]:
    return _charger(CHEMIN_UK)


@pytest.fixture(scope="module")
def chicago() -> dict[str, Any]:
    return _charger(CHEMIN_CHICAGO)


@pytest.fixture(scope="module")
def metro() -> dict[str, Any]:
    return _charger(CHEMIN_METRO)


# ------------------------------------------------------------------------------------------ fichiers
@pytest.mark.parametrize("chemin", list(LIMITES_MO), ids=lambda c: c.name)
def test_fichier_present_et_sous_la_limite(chemin: Path) -> None:
    assert chemin.exists(), f"{chemin} manquant : lancer le pipeline correspondant"
    taille_mo = chemin.stat().st_size / 1_048_576
    assert 0 < taille_mo <= LIMITES_MO[chemin], f"{chemin.name} : {taille_mo:.2f} Mo"


@pytest.mark.parametrize("chemin", list(LIMITES_MO), ids=lambda c: c.name)
def test_meta_de_tracabilite(chemin: Path) -> None:
    meta = _charger(chemin)["meta"]
    for cle in ("genere_le", "source", "script"):
        assert meta.get(cle), f"meta.{cle} absent de {chemin.name}"
    assert (RACINE / meta["script"]).exists()
    # aucun chemin local absolu (ni nom d'utilisateur) dans un fichier servi publiquement
    assert ":\\" not in json.dumps(meta) and "Users" not in json.dumps(meta)


# ---------------------------------------------------------------------------------------------- KPI
def test_kpis_periode_et_annees(kpis: dict[str, Any]) -> None:
    periode = kpis["meta"]["periode"]
    annees = [a["annee"] for a in kpis["annees"]]
    assert annees == list(range(periode["debut"], periode["fin"] + 1))
    assert periode["debut"] <= int(CONFIG["uk"]["annee_min"])
    assert set(kpis["meta"]["annees_rapport_pbi"]) <= set(annees)
    assert kpis["derniere_annee"] == kpis["annees"][-1]
    assert [a["dans_rapport_pbi"] for a in kpis["annees"]] == [a in kpis["meta"]["annees_rapport_pbi"] for a in annees]


def test_kpis_definitions_annuelles(kpis: dict[str, Any]) -> None:
    for a in kpis["annees"]:
        assert a["collisions"] > 0
        assert a["mortelles"] + a["graves"] == a["ksi"]
        assert a["ksi"] + a["legeres"] == a["collisions"]
        assert a["taux_ksi_pct"] == _pct(a["ksi"], a["collisions"])
        assert a["moy_vehicules"] == round(a["vehicules"] / a["collisions"], 4)
        assert a["moy_victimes"] == round(a["victimes"] / a["collisions"], 4)
        assert a["max_vehicules"] >= a["moy_vehicules"] and a["max_victimes"] >= a["moy_victimes"]
        assert a["part_conductrices_pct"] == _pct(a["collisions_conductrices"], a["collisions"])
        assert a["part_conductrices_sexe_connu_pct"] >= a["part_conductrices_pct"]
        assert a["taux_ksi_jeunes_pct"] == _pct(a["ksi_jeunes_conducteurs"], a["collisions_jeunes_conducteurs"])
        assert a["ksi_jeunes_conducteurs"] <= a["collisions_jeunes_conducteurs"] <= a["collisions"]


def test_kpis_cout_societal_trace_ou_null(kpis: dict[str, Any]) -> None:
    """Le coût sociétal est soit null, soit exactement gravité × coûts unitaires lus dans le rapport."""
    couts = kpis["meta"]["couts_unitaires_gbp"]
    for a in kpis["annees"]:
        if couts is None:
            assert a["cout_societal_gbp"] is None and a["cout_moyen_par_collision_gbp"] is None
        else:
            attendu = a["mortelles"] * couts["mortel"] + a["graves"] * couts["grave"] + a["legeres"] * couts["leger"]
            assert a["cout_societal_gbp"] == pytest.approx(attendu)
            assert a["cout_moyen_par_collision_gbp"] == pytest.approx(attendu / a["collisions"], abs=0.01)
    assert set(kpis["meta"]["definitions"]) >= {
        "Nombre_Collisions",
        "Total_Accidents_Graves_KSI",
        "Taux_Gravite_KSI_Pct",
        "Total_Victimes",
        "Total_Vehicules",
        "Cout_Societal_Total",
        "Part_Conductrices",
        "Taux KSI Jeunes Conducteurs",
    }


def test_kpis_variations(kpis: dict[str, Any]) -> None:
    annees = kpis["annees"]
    assert annees[0]["variations"] is None
    for precedente, courante in zip(annees, annees[1:], strict=False):
        for champ, v in courante["variations"].items():
            assert v["precedente"] == precedente[champ]
            if courante[champ] is None or precedente[champ] is None:
                assert v["ecart"] is None and v["ecart_pct"] is None
                continue
            assert v["ecart"] == pytest.approx(courante[champ] - precedente[champ], abs=1e-4)
            assert v["ecart_pct"] == _pct(courante[champ] - precedente[champ], precedente[champ])


def test_kpis_heures(kpis: dict[str, Any]) -> None:
    total = sum(a["collisions"] for a in kpis["annees"])
    total_ksi = sum(a["ksi"] for a in kpis["annees"])
    invalides = kpis["meta"]["controles"]["heure_invalide"]
    for cle, attendu, attendu_derniere in (
        ("collisions_par_heure", total, kpis["derniere_annee"]["collisions"]),
        ("ksi_par_heure", total_ksi, kpis["derniere_annee"]["ksi"]),
    ):
        serie = kpis[cle]
        assert len(serie["periode"]) == 24 and len(serie["derniere_annee"]) == 24
        assert all(isinstance(v, int) and v >= 0 for v in serie["periode"] + serie["derniere_annee"])
        assert all(d <= p for d, p in zip(serie["derniere_annee"], serie["periode"], strict=True))
        assert attendu - invalides <= sum(serie["periode"]) <= attendu
        assert attendu_derniere - invalides <= sum(serie["derniere_annee"]) <= attendu_derniere
    assert all(
        k <= c for k, c in zip(kpis["ksi_par_heure"]["periode"], kpis["collisions_par_heure"]["periode"], strict=True)
    )


AXES = [
    "par_mois",
    "par_jour_semaine",
    "par_gravite",
    "par_type_route",
    "par_tranche_age_conducteur",
    "par_sexe_conducteur",
    "par_nb_vehicules",
    "par_nb_victimes",
]


@pytest.mark.parametrize("axe", AXES)
def test_kpis_axes_somment_au_total(kpis: dict[str, Any], axe: str) -> None:
    elements = kpis[axe]
    derniere = kpis["derniere_annee"]
    assert sum(e["collisions"] for e in elements) == sum(a["collisions"] for a in kpis["annees"])
    assert sum(e["ksi"] for e in elements) == sum(a["ksi"] for a in kpis["annees"])
    assert sum(e["derniere_annee"]["collisions"] for e in elements) == derniere["collisions"]
    assert sum(e["derniere_annee"]["ksi"] for e in elements) == derniere["ksi"]
    assert sum(e["part_pct"] for e in elements) == pytest.approx(100, abs=0.06)
    for e in elements:
        assert e["taux_ksi_pct"] == _pct(e["ksi"], e["collisions"])
        assert e["derniere_annee"]["taux_ksi_pct"] == _pct(
            e["derniere_annee"]["ksi"], e["derniere_annee"]["collisions"]
        )


def test_kpis_formes_des_axes(kpis: dict[str, Any]) -> None:
    assert [e["mois"] for e in kpis["par_mois"]] == list(range(1, 13))
    assert [e["code"] for e in kpis["par_jour_semaine"]] == [2, 3, 4, 5, 6, 7, 1]  # lundi → dimanche (codes DfT)
    assert sum(e["jours"] for e in kpis["par_mois"]) == sum(e["jours"] for e in kpis["par_jour_semaine"])
    assert {e["code"] for e in kpis["par_gravite"]} == {1, 2, 3}
    assert {e["libelle_rapport"] for e in kpis["par_gravite"]} == {"Mortel", "Grave", "Léger"}
    for axe in ("par_gravite", "par_type_route", "par_sexe_conducteur", "par_jour_semaine", "par_type_vehicule"):
        for e in kpis[axe]:
            assert e["cle"] == f"{e['champ']}|{e['code']}"
            assert e["libelle"], f"libellé CODES_DFT manquant pour {e['cle']}"
    assert [e["code"] for e in kpis["par_tranche_age_conducteur"]] == [
        "16-24",
        "25-34",
        "35-44",
        "45-54",
        "55-64",
        "65+",
        "inconnu",
    ]


def test_kpis_axes_conducteur_coherents_avec_les_annees(kpis: dict[str, Any]) -> None:
    jeunes = next(e for e in kpis["par_tranche_age_conducteur"] if e["code"] == "16-24")
    assert jeunes["collisions"] == sum(a["collisions_jeunes_conducteurs"] for a in kpis["annees"])
    assert jeunes["ksi"] == sum(a["ksi_jeunes_conducteurs"] for a in kpis["annees"])
    assert jeunes["derniere_annee"]["taux_ksi_pct"] == kpis["derniere_annee"]["taux_ksi_jeunes_pct"]
    femmes = next(e for e in kpis["par_sexe_conducteur"] if e["code"] == 2)
    assert femmes["collisions"] == sum(a["collisions_conductrices"] for a in kpis["annees"])
    assert femmes["derniere_annee"]["part_pct"] == kpis["derniere_annee"]["part_conductrices_pct"]


def test_kpis_types_de_vehicule(kpis: dict[str, Any]) -> None:
    tete, autres = kpis["par_type_vehicule"], kpis["autres_types_vehicule"]
    assert len(tete) == 10
    assert [e["collisions"] for e in tete] == sorted((e["collisions"] for e in tete), reverse=True)
    assert sum(e["collisions"] for e in tete) + autres["collisions"] == sum(a["collisions"] for a in kpis["annees"])
    assert sum(e["vehicules"] for e in tete) + autres["vehicules"] == sum(a["vehicules"] for a in kpis["annees"])
    assert (
        sum(e["derniere_annee"]["vehicules"] for e in tete) + autres["derniere_annee"]["vehicules"]
        == kpis["derniere_annee"]["vehicules"]
    )


def test_kpis_controles_des_sources(kpis: dict[str, Any]) -> None:
    c = kpis["meta"]["controles"]
    assert c["collision_index_uniques"] and c["cle_vehicule_unique"]
    assert c["collisions"] == sum(a["collisions"] for a in kpis["annees"])
    assert c["somme_number_of_casualties"] == sum(a["victimes"] for a in kpis["annees"])
    assert c["somme_number_of_vehicles"] == sum(a["vehicules"] for a in kpis["annees"])
    assert c["gravite_invalide"] == 0 and c["date_invalide"] == 0


def test_kpis_bloc_rapport_power_bi(kpis: dict[str, Any]) -> None:
    rapport = kpis["rapport_power_bi"]
    assert (rapport is not None) == kpis["meta"]["dax_extrait"]
    if rapport is None:
        assert all(v is None for v in kpis["cibles"].values())
        return
    assert [a["annee"] for a in rapport["annees"]] == kpis["meta"]["annees_rapport_pbi"]
    assert sum(a["collisions"] for a in rapport["annees"]) == rapport["lignes_faits"]
    for a in rapport["annees"]:
        assert a["taux_ksi_pct"] == _pct(a["ksi"], a["collisions"])
    assert rapport["avertissement"]


@pytest.mark.skipif(
    not CHEMIN_VERIFICATION.exists(), reason="docs/KPI_VERIFICATION.md absent (documentation non versionnée dans ce dépôt)"
)
def test_document_de_verification(kpis: dict[str, Any]) -> None:
    texte = CHEMIN_VERIFICATION.read_text(encoding="utf-8")
    assert "Définitions retenues pour le site" in texte
    if kpis["meta"]["dax_extrait"]:
        assert "COUNTROWS('FACT_COLLISION')" in texte
        assert "Comparaison site (DfT) / rapport" in texte


# ------------------------------------------------------------------------------------------- UK (3D)
def test_uk_structure(uk: dict[str, Any]) -> None:
    meta, colonnes, cellules = uk["meta"], uk["colonnes"], uk["cellules"]
    attendues = ["lon", "lat", "zone"]
    for annee in meta["annees"]:
        attendues += [f"c{annee}", f"k{annee}"]
    assert colonnes == attendues
    assert meta["n_cellules"] == len(cellules) > 0
    assert all(len(c) == len(colonnes) for c in cellules)
    assert meta["annees"][0] == int(CONFIG["uk"]["annee_min"])
    assert meta["pas_km"] >= meta["pas_configure_km"] == float(CONFIG["uk"]["taille_cellule_km"])
    assert len({(c[0], c[1]) for c in cellules}) == len(cellules), "cellules en double"


def test_uk_sommes_par_annee(uk: dict[str, Any]) -> None:
    """Somme des cellules par année = totaux_par_annee ; KSI ≤ collisions dans chaque case."""
    colonnes, cellules = uk["colonnes"], uk["cellules"]
    totaux = {t["annee"]: t for t in uk["meta"]["totaux_par_annee"]}
    assert list(totaux) == uk["meta"]["annees"]
    for annee in uk["meta"]["annees"]:
        ic, ik = colonnes.index(f"c{annee}"), colonnes.index(f"k{annee}")
        assert sum(c[ic] for c in cellules) == totaux[annee]["collisions"]
        assert sum(c[ik] for c in cellules) == totaux[annee]["ksi"]
        assert all(0 <= c[ik] <= c[ic] for c in cellules)
        assert totaux[annee]["taux_ksi_pct"] == _pct(totaux[annee]["ksi"], totaux[annee]["collisions"])
    assert uk["meta"]["n_collisions"] == sum(t["collisions"] for t in totaux.values())
    assert uk["meta"]["n_ksi"] == sum(t["ksi"] for t in totaux.values())
    assert uk["meta"]["n_sans_coordonnees"] == sum(t["sans_coordonnees"] for t in totaux.values())


def test_uk_grille_et_zones(uk: dict[str, Any]) -> None:
    meta = uk["meta"]
    e = meta["emprise_valide"]
    for lon, lat, zone, *_ in uk["cellules"]:
        assert e["lon_min"] - meta["pas_lon_deg"] <= lon <= e["lon_max"] + meta["pas_lon_deg"]
        assert e["lat_min"] - meta["pas_lat_deg"] <= lat <= e["lat_max"] + meta["pas_lat_deg"]
        assert round(lon, 4) == lon and round(lat, 4) == lat
        # centre de cellule : (indice + 0,5) × pas
        assert abs((lon / meta["pas_lon_deg"] - 0.5) - round(lon / meta["pas_lon_deg"] - 0.5)) < 1e-2
        assert abs((lat / meta["pas_lat_deg"] - 0.5) - round(lat / meta["pas_lat_deg"] - 0.5)) < 1e-2
        assert -1 <= zone < len(uk["zones"])
    assert all(len(z) == 2 and z[0] for z in uk["zones"])


def test_uk_resume(uk: dict[str, Any]) -> None:
    colonnes = uk["colonnes"]
    indices_c = [i for i, c in enumerate(colonnes) if c.startswith("c")]
    indices_k = [i for i, c in enumerate(colonnes) if c.startswith("k")]
    totaux = sorted(((sum(c[i] for i in indices_c), c) for c in uk["cellules"]), key=lambda t: -t[0])
    top = uk["meta"]["resume"]["top_cellules"]
    assert len(top) == 10
    assert [t["collisions"] for t in top] == [t[0] for t in totaux[:10]]
    assert top[0]["collisions"] == uk["meta"]["max_collisions_cellule"]
    assert uk["meta"]["max_collisions_cellule_annee"] == max(c[i] for c in uk["cellules"] for i in indices_c)
    par_centre = {(c[0], c[1]): c for c in uk["cellules"]}
    for t in top:
        cellule = par_centre[(t["lon"], t["lat"])]
        assert t["ksi"] == sum(cellule[i] for i in indices_k)
        assert t["taux_ksi_pct"] == _pct(t["ksi"], t["collisions"])
        assert uk["zones"][cellule[2]][0] == t["zone_code"]


def test_uk_coherent_avec_les_kpis(uk: dict[str, Any], kpis: dict[str, Any]) -> None:
    """Collisions géolocalisées + collisions sans coordonnées = Nombre_Collisions des KPI, année par année."""
    par_annee = {a["annee"]: a for a in kpis["annees"]}
    for t in uk["meta"]["totaux_par_annee"]:
        if t["annee"] in par_annee:
            assert t["collisions"] + t["sans_coordonnees"] == par_annee[t["annee"]]["collisions"]


# ------------------------------------------------------------------------------------------- Chicago
def _matrice(couples: list[tuple[int, int]]) -> dict[str, int]:
    return {
        "vp": sum(1 for v, p in couples if v == 1 and p == 1),
        "fp": sum(1 for v, p in couples if v == 0 and p == 1),
        "vn": sum(1 for v, p in couples if v == 0 and p == 0),
        "fn": sum(1 for v, p in couples if v == 1 and p == 0),
    }


def test_chicago_points_et_matrices(chicago: dict[str, Any]) -> None:
    meta, points = chicago["meta"], chicago["points"]
    assert chicago["colonnes"] == ["lon", "lat", "vrai", "predit", "proba"]
    assert meta["n_points"] == len(points) > 0
    assert sum(meta["matrice_confusion"].values()) == meta["n_lignes"]
    assert sum(meta["matrice_confusion_points"].values()) == meta["n_points"]
    assert meta["matrice_confusion_points"] == _matrice([(p[2], p[3]) for p in points])
    if not meta["echantillon"]:
        assert meta["n_lignes"] == meta["n_points"] + meta["n_sans_coordonnees"] + meta["n_coordonnees_hors_emprise"]
    e = meta["emprise_valide"]
    for lon, lat, vrai, predit, proba in points:
        assert e["lon_min"] <= lon <= e["lon_max"] and e["lat_min"] <= lat <= e["lat_max"]
        assert vrai in (0, 1) and predit in (0, 1)
        assert 0 <= proba <= 1 and round(proba, 3) == proba
        assert round(lon, 5) == lon and round(lat, 5) == lat


def test_chicago_seuil_et_metriques(chicago: dict[str, Any]) -> None:
    meta = chicago["meta"]
    v = meta["verification_seuil"]
    assert v["regle_verifiee"] is (v["lignes_conformes"] == meta["n_lignes"])
    if meta["seuil"] is not None:
        assert v["proba_max_predit_0"] < meta["seuil"] <= v["proba_min_predit_1"]
        # hors arrondi au voisinage immédiat du seuil, predit == (proba >= seuil)
        ecarts = [p for p in chicago["points"] if p[3] != int(p[4] >= meta["seuil"])]
        assert all(abs(p[4] - meta["seuil"]) <= 0.0005 for p in ecarts)
    m = meta["matrice_confusion"]
    assert meta["metriques"]["exactitude"] == round((m["vp"] + m["vn"]) / meta["n_lignes"], 4)
    assert meta["metriques"]["rappel"] == round(m["vp"] / (m["vp"] + m["fn"]), 4)
    assert meta["metriques"]["precision"] == round(m["vp"] / (m["vp"] + m["fp"]), 4)


@pytest.mark.skipif(not PREDICTIONS_CHICAGO.exists(), reason="prédictions de test de Chicago inaccessibles")
def test_chicago_fidele_au_fichier_de_l_equipe(chicago: dict[str, Any]) -> None:
    with PREDICTIONS_CHICAGO.open(encoding="utf-8", newline="") as f:
        lignes = list(csv.DictReader(f))
    meta = chicago["meta"]
    assert len(lignes) == meta["n_lignes"]
    couples = [(int(r["y_true_blesse"]), int(r["y_pred_champion"])) for r in lignes]
    assert _matrice(couples) == meta["matrice_confusion"]
    assert all(int(r["y_pred_champion"]) == int(float(r["y_prob_champion"]) >= meta["seuil"]) for r in lignes)
    if not meta["echantillon"]:
        geolocalisees = [r for r in lignes if r["latitude"] and r["longitude"]]
        assert len(lignes) - len(geolocalisees) == meta["n_sans_coordonnees"]
        premier = next(
            r
            for r in geolocalisees
            if meta["emprise_valide"]["lat_min"] <= float(r["latitude"]) <= meta["emprise_valide"]["lat_max"]
        )
        assert chicago["points"][0] == [
            round(float(premier["longitude"]), 5),
            round(float(premier["latitude"]), 5),
            int(premier["y_true_blesse"]),
            int(premier["y_pred_champion"]),
            round(float(premier["y_prob_champion"]), 3),
        ]


# --------------------------------------------------------------------------------------------- Metro
def _surfaces(metro: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    return [("global", metro["global"]), *metro["par_meteo"].items()]


def test_metro_formes(metro: dict[str, Any]) -> None:
    assert metro["heures"] == list(range(24))
    assert [j["index"] for j in metro["jours"]] == list(range(7))
    assert metro["jours"][0]["libelle"] == "lundi" and metro["jours"][6]["libelle"] == "dimanche"
    assert {m["code"] for m in metro["meteos"]} == set(metro["par_meteo"])
    for nom, s in _surfaces(metro):
        assert len(s["volume"]) == 7 and len(s["n"]) == 7, nom
        assert all(len(ligne) == 24 for ligne in s["volume"] + s["n"]), nom
        for jour in range(7):
            for heure in range(24):
                v, n = s["volume"][jour][heure], s["n"][jour][heure]
                assert (v is None) == (n == 0), f"{nom} [{jour}][{heure}]"
                assert v is None or (v >= 0 and math.isfinite(v))
        assert s["n_observations"] == sum(sum(ligne) for ligne in s["n"])
        assert s["cases_sans_observation"] == sum(1 for ligne in s["volume"] for v in ligne if v is None)


def test_metro_observations(metro: dict[str, Any]) -> None:
    assert metro["global"]["n_observations"] == metro["meta"]["n_observations"]
    assert metro["global"]["cases_sans_observation"] == 0
    assert sum(m["n"] for m in metro["meteos"]) == metro["meta"]["n_observations"]
    assert [m["n"] for m in metro["meteos"]] == sorted((m["n"] for m in metro["meteos"]), reverse=True)
    for m in metro["meteos"]:
        assert metro["par_meteo"][m["code"]]["n_observations"] == m["n"]
    assert metro["meta"]["jours_incoherents_avec_la_date"] == 0


def test_metro_global_egale_la_moyenne_ponderee_des_meteos(metro: dict[str, Any]) -> None:
    for jour in range(7):
        for heure in range(24):
            n_total = sum(s["n"][jour][heure] for s in metro["par_meteo"].values())
            assert n_total == metro["global"]["n"][jour][heure]
            somme = sum(
                s["volume"][jour][heure] * s["n"][jour][heure]
                for s in metro["par_meteo"].values()
                if s["n"][jour][heure]
            )
            assert somme / n_total == pytest.approx(metro["global"]["volume"][jour][heure], abs=0.11)


def test_metro_heures_de_pointe(metro: dict[str, Any]) -> None:
    plages = metro["meta"]["plages_pointe"]
    for nom, s in _surfaces(metro):
        assert [p["jour"] for p in s["pointes"]] == list(range(7))
        for p in s["pointes"]:
            for cle in ("matin", "soir"):
                debut, fin = plages[cle]
                valeurs = [v for v in s["volume"][p["jour"]][debut : fin + 1] if v is not None]
                if not valeurs:
                    assert p[cle] is None, nom
                    continue
                assert debut <= p[cle]["heure"] <= fin
                assert p[cle]["volume"] == max(valeurs) == s["volume"][p["jour"]][p[cle]["heure"]]
