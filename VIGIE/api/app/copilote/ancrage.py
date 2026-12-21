"""Ancrage des chiffres : tout nombre d'une réponse doit provenir d'un résultat d'outil (ou de la question).

Un nombre du texte est « ancré » s'il est l'arrondi, au nombre de décimales écrit, d'une valeur de preuve
(telle quelle ou ×100 pour une proportion exprimée en %). Le signe est ignoré (« baisse de 0,6 % » ↔ −0,59).
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterable
from typing import Any

# « 101 525 », « 101 525,4 » (espaces fines ou insécables), « 0,341 », « 0.341 », « 2025 »
_SEP = "[\u202f\u00a0 ]"
MOTIF_NOMBRE = re.compile(rf"(?<![\d.,])(\d{{1,3}}(?:{_SEP}\d{{3}})+(?:,\d+)?|\d+(?:[.,]\d+)?)")


def _lire(brut: str) -> tuple[float, int]:
    propre = re.sub(_SEP, "", brut).replace(",", ".")
    decimales = len(propre.split(".")[1]) if "." in propre else 0
    return float(propre), decimales


def nombres_du_texte(texte: str) -> list[tuple[str, float, int]]:
    """Nombres écrits dans un texte : (forme écrite, valeur, décimales)."""
    return [(m.group(0), *_lire(m.group(0))) for m in MOTIF_NOMBRE.finditer(texte)]


def preuves(*sources: Any) -> set[float]:
    """Toutes les valeurs numériques d'objets JSON (nombres, et nombres écrits dans les chaînes) et de textes."""
    valeurs: set[float] = set()

    def parcourir(x: Any) -> None:
        if isinstance(x, bool) or x is None:
            return
        if isinstance(x, (int, float)):
            if math.isfinite(x):
                valeurs.add(float(x))
        elif isinstance(x, str):
            for _, v, _ in nombres_du_texte(x):
                valeurs.add(v)
        elif isinstance(x, dict):
            for v in x.values():
                parcourir(v)
        elif isinstance(x, (list, tuple)):
            valeurs.add(float(len(x)))  # « 4 groupes », « 12 modèles »
            for v in x:
                parcourir(v)

    for s in sources:
        parcourir(s)
    return valeurs


def _ancre(valeur: float, decimales: int, preuves_: Iterable[float]) -> bool:
    tolerance = 0.5 * 10**-decimales + 1e-9
    for p in preuves_:
        for facteur in (1.0, 100.0):
            if abs(abs(p * facteur) - valeur) <= tolerance:
                return True
    return False


def non_ancres(texte: str, preuves_: set[float]) -> list[str]:
    """Nombres du texte absents des preuves. Un groupe « 2025 101 » mal découpé est accepté si chaque partie est ancrée."""
    hors: list[str] = []
    for ecrit, valeur, decimales in nombres_du_texte(texte):
        if _ancre(valeur, decimales, preuves_):
            continue
        parties = re.split(_SEP, ecrit)
        if len(parties) > 1 and all(_ancre(*_lire(p), preuves_) for p in parties):
            continue
        hors.append(ecrit)
    return hors
