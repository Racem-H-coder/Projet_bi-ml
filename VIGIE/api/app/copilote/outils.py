"""Outils du copilote. Chacun appelle les vrais services de l'API (registre, prédiction, fichiers des pipelines).

Le même catalogue sert au mode démo et au fournisseur Claude. Chaque résultat est un dictionnaire JSON
avec un `type` (pour la carte affichée côté web), une `source` (fichier ou modèle) et les valeurs brutes.
"""

from __future__ import annotations

from typing import Any, Literal
from urllib.parse import parse_qsl, urlencode, urlsplit

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .. import routes, service
from ..registry import ModeleCharge, metrique_principale, registre

Valeur = str | float

PAGES_POWER_BI = {
    "home": "Vue d'ensemble",
    "collision": "Collisions",
    "vehicule": "Véhicules",
    "victimes": "Victimes",
    "conducteur": "Conducteurs",
}
PAGES_FIXES = {
    "/explorer": "Ouvrir l'espace Explorer",
    "/explorer/tableaux-de-bord": "Ouvrir le rapport Power BI",
    "/explorer/carte-uk": "Ouvrir la carte 3D du Royaume-Uni",
    "/explorer/chicago": "Ouvrir la carte de Chicago",
    "/explorer/metro": "Ouvrir la surface 3D Metro I-94",
    "/explorer/clusters": "Ouvrir les profils de clustering",
    "/predire": "Ouvrir le catalogue Prédire",
    "/methodologie": "Ouvrir la méthodologie",
}
ALGOS = {"kmeans": "K-Means", "dbscan": "DBSCAN", "gmm": "GMM"}
TACHES = {"classification": "classification", "regression": "régression"}


class ErreurOutil(Exception):
    """Erreur lisible renvoyée au modèle (tool_result en erreur) et affichée dans l'étape."""


# ---------------------------------------------------------------- schémas d'arguments


class Arguments(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SansArguments(Arguments):
    pass


class ArgsModele(Arguments):
    model_id: str = Field(max_length=60, description="Identifiant du modèle, par ex. collision_classification (voir list_models).")


class ArgsPrediction(ArgsModele):
    inputs: dict[str, Valeur] = Field(
        default_factory=dict,
        max_length=40,
        description="Variables connues {nom: valeur}. Noms et codes autorisés dans get_model_card ; les absentes prennent la valeur par défaut.",
    )


class ArgsVariation(Arguments):
    nom: str = Field(max_length=60, description="Nom court du scénario, en français (ex. « De jour, temps sec »).")
    inputs: dict[str, Valeur] = Field(min_length=1, max_length=20, description="Variables modifiées par rapport à la référence.")


class ArgsComparaison(ArgsModele):
    base_inputs: dict[str, Valeur] = Field(
        default_factory=dict, max_length=40, description="Scénario de référence (complété par les défauts)."
    )
    variations: list[ArgsVariation] = Field(min_length=1, max_length=4)


class ArgsGroupes(Arguments):
    dataset: Literal["collision", "casualty", "driver", "vehicle", "chicago", "metro"]
    algorithm: Literal["kmeans", "dbscan", "gmm"] | None = Field(default=None, description="Par défaut : l'algorithme retenu.")


class ArgsKpis(Arguments):
    year: int | None = Field(default=None, ge=1900, le=2100, description="Année ; par défaut la dernière disponible.")


class ArgsPage(Arguments):
    target: str = Field(
        max_length=160,
        description=(
            "Chemin interne : /explorer/tableaux-de-bord/<home|collision|vehicule|victimes|conducteur>, /explorer/carte-uk, "
            "/explorer/chicago, /explorer/metro, /explorer/clusters/<dataset>, /predire/<dataset>/<classification|regression>, /predire."
        ),
    )
    params: dict[str, Valeur] = Field(
        default_factory=dict,
        max_length=40,
        description="Paramètres d'URL : entrées du modèle pour pré-remplir Prédire, ou {algo: kmeans|dbscan|gmm} pour les clusters.",
    )


# ---------------------------------------------------------------- utilitaires


def _modele(model_id: str) -> ModeleCharge:
    m = registre.obtenir(model_id)
    if m is None:
        raise ErreurOutil(f"Modèle « {model_id} » inconnu. Identifiants valides : {', '.join(registre.modeles)}.")
    return m


def _titre(m: ModeleCharge) -> str:
    return str(m.carte.get("title") or m.id)


def _lien_predire(m: ModeleCharge, entrees: dict[str, Any]) -> str:
    chemin = f"/predire/{m.dataset}/{m.tache}"
    propres = {k: (int(v) if isinstance(v, float) and v.is_integer() else v) for k, v in entrees.items() if v is not None}
    return chemin + ("?" + urlencode(propres) if propres else "")


def _entrees_normalisees(m: ModeleCharge, brutes: dict[str, Any]) -> dict[str, Any]:
    """Valide les entrées fournies (sans compléter) et renvoie leur forme normalisée par le service."""
    propres, _ = service.valider(m, brutes, completer_defauts=True)
    return {k: propres[k] for k in brutes}


def _cible(m: ModeleCharge) -> dict[str, Any]:
    c = m.carte.get("target") or {}
    return {"nom": c.get("name"), "definition": c.get("definition"), "classes": c.get("classes"), "unite": c.get("unit")}


# ---------------------------------------------------------------- outils


def lister_modeles(_: SansArguments, _request: Request) -> dict[str, Any]:
    modeles = []
    for m in registre.modeles.values():
        mp = metrique_principale(m.carte)
        modeles.append(
            {
                "id": m.id,
                "titre": _titre(m),
                "dataset": m.dataset,
                "tache": m.tache,
                "cible": _cible(m)["nom"],
                "metrique": {"nom": mp["nom"], "valeur": mp["valeur"], "baseline": mp["baseline"], "sens": mp["sens"]},
                "lien": f"/predire/{m.dataset}/{m.tache}",
            }
        )
    return {
        "type": "catalogue",
        "source": "api/registry/models.yaml",
        "titre": "Modèles disponibles",
        "nombre": len(modeles),
        "modeles": modeles,
    }


def lire_fiche(a: ArgsModele, _request: Request) -> dict[str, Any]:
    m = _modele(a.model_id)
    c = m.carte
    entrees = []
    for e in m.entrees:
        if e["type"] == "category":
            valeurs = [{"valeur": v["value"], "libelle": v.get("label")} for v in e.get("values", [])[:40]]
            entrees.append({"nom": e["name"], "type": "category", "defaut": e.get("default"), "valeurs": valeurs})
        else:
            entrees.append({"nom": e["name"], "type": "number", "defaut": e.get("default"), "min": e.get("min"), "max": e.get("max")})
    return {
        "type": "fiche",
        "source": f"api/artifacts/{m.id}/model_card.json",
        "model_id": m.id,
        "titre": _titre(m),
        "dataset": m.dataset,
        "tache": m.tache,
        "champion": c.get("champion"),
        "cible": _cible(m),
        "metrique": metrique_principale(c),
        "metriques_test": c.get("metrics_test") or {},
        "seuil": c.get("decision_threshold"),
        "tailles": c.get("sizes"),
        "entrees": entrees,
        "lien": f"/predire/{m.dataset}/{m.tache}",
    }


def predire(a: ArgsPrediction, _request: Request) -> dict[str, Any]:
    m = _modele(a.model_id)
    p = service.predire(m, dict(a.inputs), completer_defauts=True, avec_facteurs=True)
    fournies = {k: p["inputs"][k] for k in a.inputs}
    resultat: dict[str, Any] = {
        "type": "prediction",
        "source": f"modèle {m.id}",
        "model_id": m.id,
        "titre": _titre(m),
        "tache": m.tache,
        "cible": _cible(m),
        "entrees_fournies": fournies,
        "defauts_utilises": p["defauts_utilises"],
        "nb_entrees_fournies": len(fournies),
        "nb_defauts": len(p["defauts_utilises"]),
        "score": p["score"],
        "seuil": p["threshold"],
        "lien": _lien_predire(m, fournies),
    }
    if m.tache == "classification":
        resultat["classe_predite"] = p["prediction"]
        resultat["libelle"] = p["label"]
        resultat["probabilites"] = [
            {"classe": k, "libelle": (p["class_labels"] or {}).get(k, k), "valeur": v} for k, v in (p["probabilities"] or {}).items()
        ]
    else:
        resultat["valeur"] = p["prediction"]
        resultat["unite"] = p["unit"]
        resultat["intervalle"] = p["interval"]
    facteurs = (p.get("top_factors") or {}).get("facteurs") or []
    resultat["facteurs"] = [
        {"nom": f["name"], "valeur": f["valeur"], "contribution": f["contribution"], "sens": f["sens"]} for f in facteurs[:4]
    ]
    return resultat


def comparer(a: ArgsComparaison, _request: Request) -> dict[str, Any]:
    m = _modele(a.model_id)
    c = service.comparer_scenarios(m, dict(a.base_inputs), [v.model_dump() for v in a.variations])
    ref = c["reference"]
    base = {k: ref["inputs"][k] for k in a.base_inputs}
    return {
        "type": "comparaison",
        "source": f"modèle {m.id}",
        "model_id": m.id,
        "titre": _titre(m),
        "tache": m.tache,
        "nature": c["nature_score"],
        "unite": ref.get("unit"),
        "seuil": ref.get("threshold"),
        "reference": {"nom": "Référence", "score": ref["score"]["valeur"], "libelle": ref.get("label"), "entrees_fournies": base},
        "scenarios": [
            {
                "nom": s["nom"],
                "modifications": s["modifications"],
                "score": s["score"],
                "ecart": s["ecart_vs_reference"],
                "libelle": s["label"],
            }
            for s in c["scenarios"]
        ],
        "defauts_utilises": ref["defauts_utilises"],
        "nb_defauts": len(ref["defauts_utilises"]),
        "lien": _lien_predire(m, base),
    }


def lire_groupes(a: ArgsGroupes, request: Request) -> dict[str, Any]:
    c = routes.clusters(a.dataset, request, points=False)
    algo = a.algorithm or c["algo_retenu"]
    d = (c.get("algorithmes") or {}).get(algo)
    if not d or d.get("disponible") is False or not d.get("profils"):
        raise ErreurOutil(f"Aucun profil {ALGOS.get(algo, algo)} pour « {a.dataset} ».")
    metriques = d.get("metriques") or {}
    profils = [
        {
            "groupe": p["cluster"],
            "taille": p.get("taille"),
            "part_pct": p.get("part_pct"),
            "taux_cible_pct": p.get("taux_cible_pct"),
            "moyenne_cible": p.get("moyenne_cible"),
            "resume": p.get("resume_fr"),
        }
        for p in d["profils"]
    ]
    return {
        "type": "clusters",
        "source": f"clusters/{a.dataset}.json",
        "dataset": a.dataset,
        "titre": c.get("titre") or a.dataset,
        "algorithme": algo,
        "algorithme_libelle": ALGOS.get(algo, algo),
        "algo_retenu": c["algo_retenu"],
        "cible": c.get("cible"),
        "metriques": {k: metriques.get(k) for k in ("silhouette", "davies_bouldin", "n_clusters", "bruit_pct") if k in metriques},
        "nombre_groupes": len(profils),
        "profils": profils,
        "lien": f"/explorer/clusters/{a.dataset}?algo={algo}",
    }


MESURES_KPI = ("collisions", "ksi", "taux_ksi_pct", "mortelles", "graves", "legeres", "victimes", "vehicules")


def lire_kpis(a: ArgsKpis, request: Request) -> dict[str, Any]:
    d = routes.kpis(request, annee=None)
    annees = d.get("annees") or []
    disponibles = [x["annee"] for x in annees]
    annee = a.year or d["derniere_annee"]["annee"]
    ligne = next((x for x in annees if x["annee"] == annee), None)
    if ligne is None:
        raise ErreurOutil(f"Année {annee} absente de kpis_uk.json. Années disponibles : {', '.join(map(str, disponibles))}.")
    variations = {k: v.get("ecart_pct") for k, v in (ligne.get("variations") or {}).items() if k in MESURES_KPI}
    return {
        "type": "kpis",
        "source": "kpis_uk.json",
        "titre": f"Collisions déclarées au Royaume-Uni · {annee}",
        "annee": annee,
        "annees_disponibles": disponibles,
        "mesures": {k: ligne.get(k) for k in MESURES_KPI},
        "variations_pct": variations,
        "serie": [{"annee": x["annee"], "collisions": x["collisions"], "ksi": x["ksi"]} for x in annees],
        "lien": "/explorer/tableaux-de-bord/home",
    }


def ouvrir_page(a: ArgsPage, _request: Request) -> dict[str, Any]:
    morceaux = urlsplit(a.target.strip())
    if morceaux.scheme or morceaux.netloc:
        raise ErreurOutil("Seuls les chemins internes du site sont autorisés.")
    chemin = morceaux.path.rstrip("/") or "/"
    params: dict[str, Any] = {**dict(parse_qsl(morceaux.query)), **a.params}
    segments = chemin.strip("/").split("/")
    if chemin in PAGES_FIXES:
        if params:
            raise ErreurOutil(f"La page {chemin} n'accepte aucun paramètre.")
        return _lien(chemin, PAGES_FIXES[chemin], "predire" if chemin.startswith("/predire") else "explorer")
    if segments[:2] == ["explorer", "tableaux-de-bord"] and len(segments) == 3 and segments[2] in PAGES_POWER_BI:
        if params:
            raise ErreurOutil("Les pages Power BI n'acceptent aucun paramètre.")
        return _lien(chemin, f"Ouvrir le tableau de bord « {PAGES_POWER_BI[segments[2]]} »", "explorer")
    if segments[:2] == ["explorer", "clusters"] and len(segments) == 3 and segments[2] in routes.DATASETS:
        inconnus = set(params) - {"algo"}
        if inconnus or params.get("algo", "kmeans") not in ALGOS:
            raise ErreurOutil("Les pages de clusters n'acceptent que algo = kmeans, dbscan ou gmm.")
        return _lien(chemin + (f"?algo={params['algo']}" if params else ""), "Ouvrir les profils de clustering", "explorer")
    if segments[0] == "predire" and len(segments) == 3 and segments[2] in TACHES:
        m = registre.obtenir(f"{segments[1]}_{segments[2]}")
        if m is None:
            raise ErreurOutil(f"Aucun modèle pour {chemin}.")
        connus = {e["name"] for e in m.entrees}
        inconnus = sorted(set(params) - connus)
        if inconnus:
            raise ErreurOutil(f"Variables inconnues pour {m.id} : {', '.join(inconnus)}.")
        entrees = _entrees_normalisees(m, params) if params else {}
        return _lien(_lien_predire(m, entrees), "Ouvrir dans Prédire (pré-rempli)" if entrees else "Ouvrir dans Prédire", "predire")
    raise ErreurOutil(f"La page « {chemin} » ne figure pas dans le contrat d'URL du site.")


def _lien(lien: str, libelle: str, espace: str) -> dict[str, Any]:
    return {"type": "lien", "source": "contrat d'URL du site", "titre": libelle, "lien": lien, "espace": espace}


# ---------------------------------------------------------------- catalogue

OUTILS: dict[str, tuple[type[Arguments], Any, str]] = {
    "list_models": (
        SansArguments,
        lister_modeles,
        "Liste les 12 modèles supervisés servis par l'API : identifiant, jeu de données, tâche, cible et métrique principale (avec la baseline).",
    ),
    "get_model_card": (
        ArgsModele,
        lire_fiche,
        "Lit la fiche d'un modèle : cible et sa définition, champion, métriques de test, seuil, et les entrées autorisées "
        "(noms, codes des catégories, bornes, valeurs par défaut). À appeler avant predict si les noms de variables sont incertains.",
    ),
    "predict": (
        ArgsPrediction,
        predire,
        "Calcule une prédiction avec un modèle. Les entrées absentes prennent la valeur par défaut de la fiche : le résultat "
        "liste ces défauts, qu'il faut signaler. Renvoie probabilités (classification) ou valeur et intervalle ± MAE (régression).",
    ),
    "compare_scenarios": (
        ArgsComparaison,
        comparer,
        "Compare un scénario de référence à 1 à 4 variations (« Et si ? ») avec le même modèle ; renvoie le score de chacun et l'écart.",
    ),
    "get_cluster_profiles": (
        ArgsGroupes,
        lire_groupes,
        "Lit les profils de clustering d'un jeu de données (part de chaque groupe, taux de la cible, description) "
        "pour l'algorithme demandé ou, par défaut, l'algorithme retenu.",
    ),
    "get_kpis": (
        ArgsKpis,
        lire_kpis,
        "Lit les indicateurs annuels du Royaume-Uni (collisions, KSI, taux KSI, victimes, véhicules, évolution sur un an, série annuelle). "
        "Par défaut : la dernière année disponible.",
    ),
    "open_page": (
        ArgsPage,
        ouvrir_page,
        "Prépare un lien vers une page du site (tableau de bord Power BI, vue 3D, clusters, ou Prédire pré-rempli avec des entrées). "
        "Le chemin est vérifié contre le contrat d'URL.",
    ),
}


def libelle_etape(nom: str, arguments: dict[str, Any]) -> str:
    """Libellé d'étape d'itinéraire affiché pendant l'appel (« Interroge le modèle … »)."""
    m = registre.obtenir(str(arguments.get("model_id", "")))
    titre = _titre(m) if m else str(arguments.get("model_id", ""))
    match nom:
        case "list_models":
            return "Consulte le registre des modèles"
        case "get_model_card":
            return f"Lit la fiche du modèle {titre}"
        case "predict":
            return f"Interroge le modèle {titre}"
        case "compare_scenarios":
            return f"Compare des scénarios · {titre}"
        case "get_cluster_profiles":
            return f"Lit les profils de clustering · {arguments.get('dataset', '')}"
        case "get_kpis":
            return "Lit les indicateurs du Royaume-Uni"
        case "open_page":
            return "Prépare le lien vers la page"
    return nom


def executer(nom: str, arguments: Any, request: Request) -> dict[str, Any]:
    """Valide les arguments (schéma pydantic) puis exécute l'outil. Toute erreur devient une `ErreurOutil` lisible."""
    if nom not in OUTILS:
        raise ErreurOutil(f"Outil « {nom} » inconnu.")
    schema, fonction, _ = OUTILS[nom]
    try:
        args = schema.model_validate(arguments if isinstance(arguments, dict) else {})
    except ValidationError as e:
        details = " ; ".join(f"{'.'.join(map(str, x['loc'])) or 'arguments'} : {x['msg']}" for x in e.errors()[:4])
        raise ErreurOutil(f"Arguments invalides — {details}") from e
    try:
        return fonction(args, request)
    except HTTPException as e:
        raise ErreurOutil(str(e.detail)) from e
    except service.EntreesInvalides as e:
        raise ErreurOutil("Entrées invalides — " + " ; ".join(f"{x['champ']} : {x['message']}" for x in e.erreurs[:5])) from e


def definitions() -> list[dict[str, Any]]:
    """Définitions des outils pour l'API Messages (flux : entrées d'outil diffusées au fil de l'eau, validées par pydantic)."""
    return [
        {"name": n, "description": description, "input_schema": schema.model_json_schema(), "eager_input_streaming": True}
        for n, (schema, _, description) in OUTILS.items()
    ]
