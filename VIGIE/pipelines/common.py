"""Utilitaires communs aux pipelines : configuration, chemins, écriture JSON.

Les sources (DATA_DW, ML_ALL, ML_NEW, PBIX) ne sont jamais ouvertes en écriture.
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
from typing import Any

import yaml

RACINE = Path(__file__).resolve().parent.parent
_CONFIG_PATH = Path(__file__).resolve().parent / "config.yaml"


def charger_config() -> dict[str, Any]:
    with _CONFIG_PATH.open(encoding="utf-8") as f:
        cfg = yaml.safe_load(f)
    for cle in list(cfg["sources"]):
        surcharge = os.environ.get(cle.upper())
        if surcharge:
            cfg["sources"][cle] = surcharge
    return cfg


CONFIG = charger_config()


def source(nom: str) -> Path:
    """Chemin d'une source en lecture seule (data_dw, ml_all, ml_new, pbix)."""
    return Path(CONFIG["sources"][nom])


def sortie(nom: str) -> Path:
    """Dossier de sortie dans le projet, créé si besoin."""
    p = RACINE / CONFIG["outputs"][nom]
    p.mkdir(parents=True, exist_ok=True)
    return p


def _nettoyer(o: Any) -> Any:
    """Rend un objet sérialisable en JSON strict (NaN/inf -> null, types numpy -> natifs)."""
    try:
        import numpy as np
    except ImportError:  # pragma: no cover
        np = None  # type: ignore[assignment]
    if isinstance(o, dict):
        return {str(k): _nettoyer(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, set)):
        return [_nettoyer(v) for v in o]
    if np is not None:
        if isinstance(o, np.generic):
            o = o.item()
        elif isinstance(o, np.ndarray):
            return [_nettoyer(v) for v in o.tolist()]
    if isinstance(o, float) and (math.isnan(o) or math.isinf(o)):
        return None
    if isinstance(o, Path):
        return str(o)
    return o


def ecrire_json(chemin: Path, donnees: Any, *, compact: bool = True) -> float:
    """Écrit un JSON UTF-8 strict et renvoie sa taille en Mo."""
    chemin.parent.mkdir(parents=True, exist_ok=True)
    with chemin.open("w", encoding="utf-8", newline="\n") as f:
        if compact:
            json.dump(_nettoyer(donnees), f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        else:
            json.dump(_nettoyer(donnees), f, ensure_ascii=False, indent=2, allow_nan=False)
    return chemin.stat().st_size / 1_048_576


def lire_json(chemin: Path) -> Any:
    with chemin.open(encoding="utf-8-sig") as f:
        return json.load(f)
