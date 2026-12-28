"""Boucle du copilote, indépendante de HTTP : produit la suite d'événements diffusés en SSE.

Événements (type, données) :
- `debut`        {mode, modele, question}
- `outil`        {id, outil, libelle, arguments}            — une étape d'itinéraire commence
- `resultat`     {id, outil, duree_ms, donnees | erreur}    — l'étape se termine
- `texte`        {texte}                                    — fragment de réponse (flux)
- `remplacement` {texte, motif}                             — la réponse contenait un chiffre non ancré : texte remplacé
- `fin`          {duree_ms, appels}
- `erreur`       {code, message}
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from . import ancrage
from .demo import Guide, rediger
from .fournisseur import SYSTEME, Delta, ErreurFournisseur, Fournisseur, ReponseModele
from .outils import ErreurOutil, definitions, libelle_etape

journal = logging.getLogger("vigie.copilote")

Evenement = tuple[str, dict[str, Any]]
Executeur = Callable[[str, Any], Awaitable[dict[str, Any]]]
Deconnecte = Callable[[], Awaitable[bool]]


@dataclass(frozen=True)
class Limites:
    max_appels: int = 6  # appels d'outils par question
    max_tours: int = 4  # allers-retours avec le modèle par question
    delai_s: float = 45.0  # durée totale maximale d'une réponse
    delai_outil_s: float = 15.0  # durée maximale d'un appel d'outil
    cadence_s: float = 0.012  # pause entre deux mots en mode démo (effet de flux)


class DelaiDepasse(Exception):
    pass


async def _avec_echeance(it: AsyncIterator[Any], echeance: float) -> AsyncIterator[Any]:
    """Itère en imposant une échéance absolue à chaque élément (le délai ne couvre jamais le consommateur)."""
    while True:
        try:
            async with asyncio.timeout_at(echeance):
                element = await anext(it)
        except StopAsyncIteration:
            return
        except TimeoutError as e:
            raise DelaiDepasse from e
        yield element


async def _appeler(
    ident: str, nom: str, arguments: Any, executer: Executeur, echeance: float, limites: Limites, req: str
) -> AsyncIterator[Evenement | dict[str, Any]]:
    """Émet `outil` puis `resultat` ; termine en produisant le dict {resultat|erreur} (dernier élément, non diffusé)."""
    args_aff = arguments if isinstance(arguments, dict) else {}
    yield ("outil", {"id": ident, "outil": nom, "libelle": libelle_etape(nom, args_aff), "arguments": args_aff})
    debut = time.monotonic()
    loop = asyncio.get_running_loop()
    try:
        async with asyncio.timeout_at(min(echeance, loop.time() + limites.delai_outil_s)):
            donnees = await executer(nom, arguments)
        statut, sortie = "ok", {"donnees": donnees}
    except ErreurOutil as e:
        statut, sortie = "erreur", {"erreur": str(e)}
    except TimeoutError:
        statut, sortie = "delai", {"erreur": "L'outil n'a pas répondu à temps."}
    duree = round(1000 * (time.monotonic() - debut))
    journal.info("copilote req=%s outil=%s statut=%s duree_ms=%d", req, nom, statut, duree)
    yield ("resultat", {"id": ident, "outil": nom, "duree_ms": duree, **sortie})
    yield sortie


async def _diffuser(texte: str, cadence: float) -> AsyncIterator[Evenement]:
    for mot in re.findall(r"\S+\s*|\s+", texte):
        yield ("texte", {"texte": mot})
        if cadence:
            await asyncio.sleep(cadence)


async def demo(guide: Guide, executer: Executeur, limites: Limites, req: str, deconnecte: Deconnecte) -> AsyncIterator[Evenement]:
    """Mode démo : enchaînement prédéfini de vrais appels d'outils, puis mise en forme sans LLM."""
    debut = time.monotonic()
    echeance = asyncio.get_running_loop().time() + limites.delai_s
    yield ("debut", {"mode": "demo", "modele": None, "question": guide.question})
    resultats: list[dict[str, Any]] = []
    for i, (nom, args) in enumerate(guide.appels):
        if await deconnecte():
            journal.info("copilote req=%s annule=1", req)
            return
        async for ev in _appeler(f"demo_{i}", nom, args, executer, echeance, limites, req):
            if isinstance(ev, tuple):
                yield ev
            elif "donnees" in ev:
                resultats.append(ev["donnees"])
    async for ev in _diffuser(rediger(resultats) or "Aucun résultat exploitable.", limites.cadence_s):
        yield ev
    yield ("fin", {"duree_ms": round(1000 * (time.monotonic() - debut)), "appels": len(guide.appels)})


async def converser(
    fournisseur: Fournisseur,
    question: str,
    historique: list[tuple[str, str]],
    executer: Executeur,
    limites: Limites,
    req: str,
    deconnecte: Deconnecte,
    modele: str | None = None,
    mode: str = "claude",
) -> AsyncIterator[Evenement]:
    """Avec un modèle de langage : boucle d'outils en flux, avec budget d'appels, nombre de tours et échéance."""
    debut = time.monotonic()
    echeance = asyncio.get_running_loop().time() + limites.delai_s
    yield ("debut", {"mode": mode, "fournisseur": fournisseur.nom, "modele": modele, "question": question})
    messages: list[dict[str, Any]] = []
    for q, r in historique:
        messages += [{"role": "user", "content": q}, {"role": "assistant", "content": r}]
    messages.append({"role": "user", "content": question})
    outils = definitions()
    resultats: list[dict[str, Any]] = []
    arguments_vus: list[Any] = []
    texte = ""
    appels = 0
    for tour in range(limites.max_tours):
        if await deconnecte():
            journal.info("copilote req=%s annule=1", req)
            return
        actifs = tour < limites.max_tours - 1 and appels < limites.max_appels
        reponse: ReponseModele | None = None
        async for ev in _avec_echeance(
            fournisseur.repondre(systeme=SYSTEME, messages=messages, outils=outils, outils_actifs=actifs), echeance
        ):
            if isinstance(ev, Delta):
                texte += ev.texte
                yield ("texte", {"texte": ev.texte})
            else:
                reponse = ev
        if reponse is None:
            raise ErreurFournisseur("reponse_vide", "Le fournisseur n'a rien renvoyé.")
        if reponse.arret == "refusal":
            yield (
                "erreur",
                {"code": "refus", "message": "Le modèle a décliné cette demande. Reformulez votre question sur la sécurité routière."},
            )
            return
        if not reponse.appels:
            break
        if reponse.arret == "max_tokens":
            raise ErreurFournisseur("reponse_tronquee", "La réponse du modèle a été tronquée.")
        messages.append({"role": "assistant", "content": reponse.contenu})
        retours = []
        for appel in reponse.appels:
            if appels >= limites.max_appels:
                retours.append(
                    {
                        "type": "tool_result",
                        "tool_use_id": appel.id,
                        "is_error": True,
                        "content": "Budget d'appels atteint : réponds avec les résultats déjà obtenus.",
                    }
                )
                continue
            appels += 1
            arguments_vus.append(appel.arguments)
            sortie: dict[str, Any] = {}
            async for ev in _appeler(appel.id, appel.nom, appel.arguments, executer, echeance, limites, req):
                if isinstance(ev, tuple):
                    yield ev
                else:
                    sortie = ev
            if "donnees" in sortie:
                resultats.append(sortie["donnees"])
                retours.append(
                    {"type": "tool_result", "tool_use_id": appel.id, "content": json.dumps(sortie["donnees"], ensure_ascii=False)}
                )
            else:
                retours.append({"type": "tool_result", "tool_use_id": appel.id, "is_error": True, "content": sortie["erreur"]})
        messages.append({"role": "user", "content": retours})

    # Ancrage : chaque nombre doit venir d'un outil, de la question ou de l'historique déjà vérifié.
    preuves = ancrage.preuves(resultats, arguments_vus, question, [r for _, r in historique], [q for q, _ in historique])
    hors = ancrage.non_ancres(texte, preuves)
    if hors:
        journal.warning("copilote req=%s chiffres_non_ancres=%d", req, len(hors))
        repli = (
            rediger(resultats)
            or "Je ne peux pas répondre avec des chiffres vérifiés. Précisez le jeu de données ou le modèle à interroger."
        )
        yield (
            "remplacement",
            {
                "texte": repli,
                "motif": "La réponse citait des chiffres absents des résultats d'outils ; elle est remplacée par les résultats eux-mêmes.",
            },
        )
    elif not texte.strip():
        async for ev in _diffuser(rediger(resultats) or "Je n'ai pas de réponse à proposer.", 0):
            yield ev
    yield ("fin", {"duree_ms": round(1000 * (time.monotonic() - debut)), "appels": appels})
