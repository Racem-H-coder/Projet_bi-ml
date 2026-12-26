"""Mode démo (sans clé) : 9 questions guidées qui enchaînent de vrais appels d'outils.

La réponse est une mise en forme déterministe des résultats d'outils (aucun LLM, aucun texte libre inventé) :
chaque nombre écrit provient d'un résultat. La même mise en forme sert de repli au mode Claude
quand une réponse contient un chiffre non vérifiable.
"""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from typing import Any

FINE = "\u202f"
LIMITES = "Rappel : ces données décrivent des accidents déclarés ; une association statistique ne démontre pas une causalité."
LIMITES_TRAFIC = "Rappel : le modèle a appris sur des relevés de trafic passés ; une association statistique ne démontre pas une causalité."


@dataclass(frozen=True)
class Guide:
    id: str
    question: str
    appels: tuple[tuple[str, dict[str, Any]], ...]


def _ouvrir(cible: str, params: dict[str, Any] | None = None) -> tuple[str, dict[str, Any]]:
    return ("open_page", {"target": cible, "params": params or {}})


VENDREDI = {"day_of_week": "6", "hour": "17", "month": "10"}
NEIGE = {"hour": "8", "weekday": "0", "weather_main": "Snow"}
NUIT_PLUIE = {"light_conditions": "4", "weather_conditions": "2", "road_surface_conditions": "2", "speed_limit": 60}

GUIDES: dict[str, Guide] = {
    g.id: g
    for g in (
        Guide(
            "bilan",
            "Quel est le dernier bilan des collisions au Royaume-Uni ?",
            (("get_kpis", {}), _ouvrir("/explorer/tableaux-de-bord/collision")),
        ),
        Guide(
            "horaire",
            "Combien de collisions attendre un vendredi d’octobre à 17 h au Royaume-Uni ?",
            (("predict", {"model_id": "collision_regression", "inputs": VENDREDI}), _ouvrir("/predire/collision/regression", VENDREDI)),
        ),
        Guide(
            "chicago",
            "Quels sont les groupes d’accidents à Chicago ?",
            (("get_cluster_profiles", {"dataset": "chicago"}), _ouvrir("/explorer/clusters/chicago")),
        ),
        Guide(
            "neige",
            "Quel trafic sur l’I-94 lundi à 8 h sous la neige ?",
            (("predict", {"model_id": "metro_regression", "inputs": NEIGE}), _ouvrir("/predire/metro/regression", NEIGE)),
        ),
        Guide(
            "heure",
            "Comment varie le trafic sur l’I-94 entre lundi 8 h et lundi 18 h ?",
            (
                (
                    "compare_scenarios",
                    {
                        "model_id": "metro_regression",
                        "base_inputs": {"hour": "8", "weekday": "0"},
                        "variations": [{"nom": "Lundi 18 h", "inputs": {"hour": "18"}}],
                    },
                ),
                _ouvrir("/predire/metro/regression", {"hour": "8", "weekday": "0"}),
            ),
        ),
        Guide(
            "nuit",
            "De nuit, sous la pluie, sur une route à 60 mph : quel risque qu’une collision soit grave ? Et de jour, par temps sec ?",
            (
                ("predict", {"model_id": "collision_classification", "inputs": NUIT_PLUIE}),
                (
                    "compare_scenarios",
                    {
                        "model_id": "collision_classification",
                        "base_inputs": NUIT_PLUIE,
                        "variations": [
                            {
                                "nom": "De jour, temps sec",
                                "inputs": {"light_conditions": "1", "weather_conditions": "1", "road_surface_conditions": "1"},
                            }
                        ],
                    },
                ),
                _ouvrir("/predire/collision/classification", NUIT_PLUIE),
            ),
        ),
        Guide("catalogue", "Quels modèles puis-je interroger ?", (("list_models", {}), _ouvrir("/predire"))),
        Guide(
            "gravite",
            "Comment est évalué le modèle de gravité des collisions ?",
            (("get_model_card", {"model_id": "collision_classification"}), _ouvrir("/predire/collision/classification")),
        ),
        Guide(
            "victimes",
            "Quels profils de victimes retrouve K-Means ?",
            (
                ("get_cluster_profiles", {"dataset": "casualty", "algorithm": "kmeans"}),
                _ouvrir("/explorer/clusters/casualty", {"algo": "kmeans"}),
            ),
        ),
    )
}


def _cle(texte: str) -> str:
    t = unicodedata.normalize("NFKD", texte.replace("’", "'")).encode("ascii", "ignore").decode().lower()
    return " ".join("".join(c if c.isalnum() else " " for c in t).split())


def guide_pour(question: str) -> Guide | None:
    """Retrouve une question guidée à partir de son texte (lien `?q=` ou saisie identique)."""
    cle = _cle(question)
    return next((g for g in GUIDES.values() if _cle(g.question) == cle), None)


# ---------------------------------------------------------------- formatage français


def nombre(v: float | int | None, decimales: int = 0) -> str:
    if v is None:
        return "—"
    s = f"{abs(v):,.{decimales}f}".replace(",", FINE).replace(".", ",")
    return ("−" if v < 0 and float(s.replace(FINE, "").replace(",", ".")) != 0 else "") + s


def pct(v: float | None, decimales: int = 1) -> str:
    return f"{nombre(v, decimales)}{FINE}%"


def signe(v: float | None, decimales: int = 1, suffixe: str = f"{FINE}%") -> str:
    if v is None:
        return "—"
    return ("+" if v > 0 else "") + nombre(v, decimales) + suffixe


# ---------------------------------------------------------------- rédaction par type de résultat


def _kpis(r: dict[str, Any]) -> str:
    m, v = r["mesures"], r.get("variations_pct") or {}
    lignes = [
        f"En **{r['annee']}**, le Royaume-Uni compte **{nombre(m['collisions'])} collisions déclarées**, "
        f"dont {nombre(m['ksi'])} graves ou mortelles (KSI), soit un taux KSI de {pct(m['taux_ksi_pct'], 2)}."
    ]
    if v.get("collisions") is not None:
        lignes.append(f"Sur un an : collisions {signe(v['collisions'])}, KSI {signe(v.get('ksi'))}, victimes {signe(v.get('victimes'))}.")
    lignes.append(f"Source : `{r['source']}`.")
    return "\n\n".join(lignes)


def _clusters(r: dict[str, Any]) -> str:
    profils = sorted(r["profils"], key=lambda p: -(p.get("part_pct") or 0))
    lignes = [f"**{r['titre']}** · {r['algorithme_libelle']} distingue {nombre(r['nombre_groupes'])} groupes :"]
    for p in profils[:5]:
        lignes.append(f"- **Groupe {p['groupe']}** ({pct(p['part_pct'])}) — {p['resume']}")
    lignes.append(f"Source : `{r['source']}`.")
    return "\n".join(lignes[:-1]) + "\n\n" + lignes[-1]


def _defauts(r: dict[str, Any]) -> str:
    n = r.get("nb_defauts") or 0
    if not n:
        return "Toutes les entrées ont été précisées."
    return f"Les {nombre(n)} autres entrées prennent la valeur par défaut de la fiche (détail dans la carte)."


def _prediction(r: dict[str, Any]) -> str:
    if r["tache"] == "classification":
        probas = r["probabilites"]
        binaire = len(probas) == 2
        positive = probas[-1] if binaire else next(p for p in probas if str(p["classe"]) == str(r["classe_predite"]))
        tete = (
            f"Le modèle **{r['titre']}** estime la probabilité « {positive['libelle']} » à **{pct(positive['valeur'] * 100)}**"
            + (f" (seuil de décision {pct(r['seuil'] * 100)})" if r.get("seuil") is not None else "")
            + f" : classe prédite « {r['libelle']} »."
        )
    else:
        unite = f" {r['unite']}" if r.get("unite") else ""
        tete = f"Le modèle **{r['titre']}** estime **{nombre(r['valeur'])}{unite}**."
        if r.get("intervalle"):
            i = r["intervalle"]
            tete += f" Plage indicative ± MAE du test : {nombre(i['bas'])} à {nombre(i['haut'])}{unite}."
    return f"{tete}\n\n{_defauts(r)} Source : modèle `{r['model_id']}`."


def _comparaison(r: dict[str, Any]) -> str:
    proba = r["tache"] == "classification"

    def score(v: float) -> str:
        return pct(v * 100) if proba else nombre(v) + (f" {r['unite']}" if r.get("unite") else "")

    def ecart(v: float) -> str:
        return signe(v * 100, 1, " point" + ("s" if abs(v * 100) >= 2 else "")) if proba else signe(v, 0, "")

    lignes = [f"Comparaison avec **{r['titre']}** ({r['nature']}) :", f"- Référence : **{score(r['reference']['score'])}**"]
    for s in r["scenarios"]:
        lignes.append(f"- {s['nom']} : **{score(s['score'])}** ({ecart(s['ecart'])})")
    return "\n".join(lignes) + f"\n\n{_defauts(r)} Source : modèle `{r['model_id']}`."


def _catalogue(r: dict[str, Any]) -> str:
    lignes = [f"Le registre compte **{nombre(r['nombre'])} modèles** :"]
    for m in r["modeles"]:
        mt = m["metrique"]
        lignes.append(f"- {m['titre']} — {mt['nom']} {nombre(mt['valeur'], 3)} (baseline {nombre(mt['baseline'], 3)})")
    return "\n".join(lignes) + f"\n\nSource : `{r['source']}`."


def _fiche(r: dict[str, Any]) -> str:
    mt = r["metrique"]
    sens = "plus bas" if mt.get("sens") == "bas" else "plus haut"
    lignes = [
        f"**{r['titre']}** · champion : {r['champion']}.",
        f"Cible : {r['cible']['definition']}",
        f"Métrique principale sur le jeu de test : **{mt['nom']} = {nombre(mt['valeur'], 3)}**, "
        f"contre {nombre(mt['baseline'], 3)} pour la baseline ({sens} = meilleur).",
    ]
    if r.get("seuil") is not None:
        lignes.append(f"Seuil de décision retenu : {nombre(r['seuil'], 2)}.")
    lignes.append(f"Source : `{r['source']}`.")
    return "\n\n".join(lignes)


REDACTEURS = {
    "kpis": _kpis,
    "clusters": _clusters,
    "prediction": _prediction,
    "comparaison": _comparaison,
    "catalogue": _catalogue,
    "fiche": _fiche,
}


def rediger(resultats: list[dict[str, Any]]) -> str:
    """Met en forme les résultats d'outils (hors liens) ; ajoute le rappel des limites quand un modèle ou des données sont cités."""
    blocs = [REDACTEURS[r["type"]](r) for r in resultats if r.get("type") in REDACTEURS]
    if not blocs:
        return ""
    trafic = all("metro" in str(r.get("source", "")) for r in resultats if r.get("type") in REDACTEURS)
    paragraphes: list[str] = []
    for p in "\n\n".join(blocs + [LIMITES_TRAFIC if trafic else LIMITES]).split("\n\n"):
        if p not in paragraphes:  # prédiction puis comparaison du même modèle : pas de redite des défauts
            paragraphes.append(p)
    return "\n\n".join(paragraphes)
