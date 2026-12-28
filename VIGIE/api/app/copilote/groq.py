"""Fournisseur Groq : API « chat completions » compatible OpenAI, en flux, appelée avec httpx.

La boucle du copilote (agent.py) parle en blocs `text` / `tool_use` / `tool_result` ; ce module les traduit dans
les deux sens. L'offre gratuite de Groq limite surtout les jetons par minute : schémas d'outils et fiches de
modèles sont donc allégés, et une limite atteinte est attendue quand l'attente annoncée est courte.
"""

from __future__ import annotations

import asyncio
import json
import math
from collections.abc import AsyncIterator
from typing import Any

import httpx

from .fournisseur import AppelOutil, Delta, ErreurFournisseur, ReponseModele

URL = "https://api.groq.com/openai/v1/chat/completions"
ATTENTE_MAX_S = 20.0  # attente cumulée acceptée par tour quand Groq annonce une limite atteinte
ESSAIS = 3
CONSIGNES = (
    "\n9. Écris les nombres à la française (101 525 ; 26,2 %). Pas de tableau, pas de titre, pas d'adresse web : "
    "les liens passent par open_page. N'appelle un outil que s'il est utile, un seul à la fois."
)


def _schema(noeud: Any, definitions: dict[str, Any] | None = None) -> Any:
    """Schéma JSON allégé : `$ref` remplacés par leur définition, titres générés par pydantic retirés."""
    if isinstance(noeud, list):
        return [_schema(x, definitions) for x in noeud]
    if not isinstance(noeud, dict):
        return noeud
    definitions = definitions if definitions is not None else noeud.get("$defs", {})
    if "$ref" in noeud:
        return _schema(definitions[noeud["$ref"].rsplit("/", 1)[-1]], definitions)
    return {k: _schema(v, definitions) for k, v in noeud.items() if k != "$defs" and not (k == "title" and isinstance(v, str))}


def _outils(outils: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {"type": "function", "function": {"name": o["name"], "description": o["description"], "parameters": _schema(o["input_schema"])}}
        for o in outils
    ]


def _resultat(contenu: str) -> str:
    """Résultat d'outil compact. Les codes d'une fiche (« valeur », « libellé ») deviennent « code=libellé »."""
    try:
        donnees = json.loads(contenu)
    except ValueError:
        return contenu
    if isinstance(donnees, dict) and donnees.get("type") == "fiche":
        for e in donnees.get("entrees", []):
            if e.get("valeurs"):
                e["valeurs"] = "; ".join(f"{v['valeur']}={v['libelle']}" if v.get("libelle") else str(v["valeur"]) for v in e["valeurs"])
    return json.dumps(donnees, ensure_ascii=False, separators=(",", ":"))


def _messages(systeme: str, messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    sortie: list[dict[str, Any]] = [{"role": "system", "content": systeme + CONSIGNES}]
    for m in messages:
        if isinstance(m["content"], str):
            sortie.append({"role": m["role"], "content": m["content"]})
        elif m["role"] == "assistant":
            appels = [
                {
                    "id": b["id"],
                    "type": "function",
                    "function": {"name": b["name"], "arguments": json.dumps(b["input"], ensure_ascii=False)},
                }
                for b in m["content"]
                if b["type"] == "tool_use"
            ]
            texte = "".join(b["text"] for b in m["content"] if b["type"] == "text")
            sortie.append({"role": "assistant", "content": texte or None, **({"tool_calls": appels} if appels else {})})
        else:
            sortie += [{"role": "tool", "tool_call_id": b["tool_use_id"], "content": _resultat(b["content"])} for b in m["content"]]
    return sortie


def _duree(secondes: float) -> str:
    return f"{math.ceil(secondes)} s" if secondes < 90 else f"{math.ceil(secondes / 60)} min"


class _OutilIllisible(Exception):
    """Groq a rejeté l'appel d'outil écrit par le modèle (`tool_use_failed`) : on relance."""


class _Occupe(Exception):
    """Limite atteinte ou panne passagère : on relance après `attente` secondes si elle est courte."""

    def __init__(self, attente: float, erreur: ErreurFournisseur) -> None:
        super().__init__(str(erreur))
        self.attente = attente
        self.erreur = erreur


def _lever(statut: int, erreur: Any, entetes: httpx.Headers, modele: str) -> None:
    """Traduit une erreur Groq. Le message d'origine n'est jamais recopié (il peut contenir la demande)."""
    erreur = erreur if isinstance(erreur, dict) else {}
    if statut == 400 and (erreur.get("code") == "tool_use_failed" or "failed_generation" in erreur):
        raise _OutilIllisible
    if statut in (401, 403):
        raise ErreurFournisseur("cle_refusee", "Groq refuse la clé : vérifiez GROQ_API_KEY dans le fichier .env, puis relancez l'API.")
    if statut == 404:
        raise ErreurFournisseur("modele_inconnu", f"Groq ne propose pas le modèle « {modele} » : vérifiez GROQ_MODEL.")
    if statut == 413:
        raise ErreurFournisseur("demande_trop_longue", "La demande dépasse la limite de votre offre Groq. Effacez la conversation et réessayez.")
    if statut == 429:
        try:
            attente = max(0.0, float(entetes.get("retry-after", "")))
        except ValueError:
            attente = 5.0
        raise _Occupe(attente, ErreurFournisseur("fournisseur_sature", f"Limite de votre offre Groq atteinte. Réessayez dans {_duree(attente)}."))
    if statut >= 498:
        raise _Occupe(1.0, ErreurFournisseur("fournisseur_erreur", f"Groq est momentanément indisponible ({statut}). Réessayez."))
    raise ErreurFournisseur("fournisseur_erreur", f"Groq a renvoyé une erreur ({statut}).")


class FournisseurGroq:
    nom = "groq"

    def __init__(
        self, cle: str, modele: str, *, delai_s: float = 30.0, max_tokens: int = 1024, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self.client = httpx.AsyncClient(headers={"Authorization": f"Bearer {cle}"}, timeout=delai_s, transport=transport)
        self.modele = modele
        self.max_tokens = max_tokens

    async def repondre(
        self, *, systeme: str, messages: list[dict[str, Any]], outils: list[dict[str, Any]], outils_actifs: bool
    ) -> AsyncIterator[Delta | ReponseModele]:
        corps: dict[str, Any] = {
            "model": self.modele,
            "messages": _messages(systeme, messages),
            "tools": _outils(outils),
            "tool_choice": "auto" if outils_actifs else "none",
            "max_completion_tokens": self.max_tokens,
            "temperature": 0.2,
            "stream": True,
        }
        if self.modele.startswith("openai/gpt-oss"):
            corps |= {"reasoning_effort": "low", "include_reasoning": False}
        elif self.modele.startswith("qwen/"):
            corps["reasoning_format"] = "hidden"
        attendu = 0.0
        for essai in range(ESSAIS):
            dernier = essai == ESSAIS - 1
            diffuse = False
            try:
                async for ev in self._tour(corps):
                    diffuse = diffuse or isinstance(ev, Delta)
                    yield ev
                return
            except _OutilIllisible as e:
                if not outils_actifs:
                    # Le modèle insiste pour appeler un outil alors que le budget est épuisé : la boucle rédige elle-même.
                    yield ReponseModele(contenu=[], arret="stop")
                    return
                if dernier or diffuse:
                    raise ErreurFournisseur("entree_illisible", "Le modèle a produit une demande d'outil illisible. Reformulez la question.") from e
            except _Occupe as e:
                attendu += e.attente
                if dernier or diffuse or attendu > ATTENTE_MAX_S:
                    raise e.erreur from e
                await asyncio.sleep(e.attente)
            except httpx.TimeoutException as e:
                raise ErreurFournisseur("fournisseur_lent", "Groq n'a pas répondu à temps.") from e
            except httpx.TransportError as e:
                raise ErreurFournisseur("fournisseur_injoignable", "Groq est injoignable : vérifiez la connexion Internet.") from e

    async def _tour(self, corps: dict[str, Any]) -> AsyncIterator[Delta | ReponseModele]:
        texte = ""
        arret: str | None = None
        partiels: dict[int, dict[str, str]] = {}
        async with self.client.stream("POST", URL, json=corps) as r:
            if r.status_code != 200:
                await r.aread()
                try:
                    erreur = r.json().get("error")
                except (ValueError, AttributeError):
                    erreur = None
                _lever(r.status_code, erreur, r.headers, self.modele)
            async for ligne in r.aiter_lines():
                if not ligne.startswith("data:"):
                    continue
                brut = ligne[5:].strip()
                if brut == "[DONE]":
                    break
                morceau = json.loads(brut)
                if erreur := morceau.get("error"):
                    statut = erreur.get("status_code") if isinstance(erreur, dict) else None
                    _lever(statut if isinstance(statut, int) else 400, erreur, r.headers, self.modele)
                for choix in morceau.get("choices") or []:
                    delta = choix.get("delta") or {}
                    if delta.get("content"):
                        texte += delta["content"]
                        yield Delta(delta["content"])
                    for t in delta.get("tool_calls") or []:
                        p = partiels.setdefault(t.get("index", 0), {"id": "", "nom": "", "arguments": ""})
                        fonction = t.get("function") or {}
                        p["id"] = t.get("id") or p["id"]
                        p["nom"] = fonction.get("name") or p["nom"]
                        p["arguments"] += fonction.get("arguments") or ""
                    arret = choix.get("finish_reason") or arret
        if arret is None:
            raise ErreurFournisseur("reponse_tronquee", "La réponse de Groq a été interrompue. Réessayez.")
        if arret == "length" and partiels:
            raise ErreurFournisseur("reponse_tronquee", "La réponse du modèle a été tronquée.")
        contenu: list[dict[str, Any]] = [{"type": "text", "text": texte}] if texte else []
        appels = []
        for i, p in sorted(partiels.items()):
            try:
                arguments = json.loads(p["arguments"] or "{}")
            except ValueError as e:
                raise _OutilIllisible from e
            appel = AppelOutil(p["id"] or f"appel_{i}", p["nom"], {} if arguments is None else arguments)
            appels.append(appel)
            contenu.append({"type": "tool_use", "id": appel.id, "name": appel.nom, "input": appel.arguments})
        yield ReponseModele(contenu=contenu, appels=appels, arret=arret)

    async def fermer(self) -> None:
        await self.client.aclose()
