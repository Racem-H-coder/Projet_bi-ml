"""Configuration de l'API : chemins et variables d'environnement (aucun secret en dur)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

API_DIR = Path(__file__).resolve().parent.parent
RACINE = API_DIR.parent


def _charger_env(chemin: Path) -> None:
    """Charge un fichier `.env` simple (CLE=valeur) sans écraser l'environnement existant."""
    if not chemin.is_file():
        return
    for ligne in chemin.read_text(encoding="utf-8").splitlines():
        ligne = ligne.strip()
        if not ligne or ligne.startswith("#") or "=" not in ligne:
            continue
        cle, _, valeur = ligne.partition("=")
        os.environ.setdefault(cle.strip(), valeur.strip().strip('"').strip("'"))


_charger_env(RACINE / ".env")
_charger_env(API_DIR / ".env")


def _dossier_donnees() -> Path:
    """Fichiers statiques générés par pipelines/ (clusters, KPI) : variable VIGIE_DATA_DIR, sinon web/public/data."""
    surcharge = os.environ.get("VIGIE_DATA_DIR")
    if surcharge:
        return Path(surcharge)
    local = API_DIR / "data"
    return local if local.is_dir() else RACINE / "web" / "public" / "data"


@dataclass(frozen=True)
class Parametres:
    registre: Path = API_DIR / "registry" / "models.yaml"
    codebook: Path = API_DIR / "registry" / "codebook.json"
    artefacts: Path = API_DIR
    donnees: Path = field(default_factory=_dossier_donnees)
    cors: list[str] = field(
        default_factory=lambda: [o.strip() for o in os.environ.get("API_CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
    )
    anthropic_api_key: str = field(default_factory=lambda: os.environ.get("ANTHROPIC_API_KEY", "").strip())
    anthropic_model: str = field(default_factory=lambda: os.environ.get("ANTHROPIC_MODEL", "claude-haiku-5-5").strip())
    groq_api_key: str = field(default_factory=lambda: os.environ.get("GROQ_API_KEY", "").strip())
    groq_model: str = field(default_factory=lambda: os.environ.get("GROQ_MODEL", "").strip() or "openai/gpt-oss-120b")
    lot_max_lignes: int = 5000

    @property
    def copilote(self) -> str:
        """Service du copilote : Groq si sa clé est fournie, sinon Claude, sinon le mode démo."""
        return "groq" if self.groq_api_key else "claude" if self.anthropic_api_key else "demo"

    @property
    def modele_copilote(self) -> str | None:
        return {"groq": self.groq_model, "claude": self.anthropic_model}.get(self.copilote)


def parametres() -> Parametres:
    return Parametres()
