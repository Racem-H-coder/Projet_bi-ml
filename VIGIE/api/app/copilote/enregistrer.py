"""Enregistre un vrai échange du copilote pour la page d'accueil (aucune réponse écrite à la main).

Appelle `POST /copilote/chat` (API locale en cours d'exécution, sinon l'application en processus) et écrit
`web/public/data/copilote/echange_enregistre.json`.

    $env:PYTHONUTF8=1 ; .venv\\Scripts\\python.exe -m app.copilote.enregistrer --guide bilan          (depuis api/)
    .venv\\Scripts\\python.exe api\\app\\copilote\\enregistrer.py --url http://localhost:8000          (depuis la racine)
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

RACINE = Path(__file__).resolve().parents[3]
SORTIE = RACINE / "web" / "public" / "data" / "copilote" / "echange_enregistre.json"


def lire_flux(texte: str) -> list[tuple[str, dict[str, Any]]]:
    evenements = []
    for bloc in texte.replace("\r", "").strip().split("\n\n"):
        lignes = dict(ligne.split(": ", 1) for ligne in bloc.split("\n") if ": " in ligne)
        if "event" in lignes:
            evenements.append((lignes["event"], json.loads(lignes.get("data", "{}"))))
    return evenements


def resumer(donnees: dict[str, Any]) -> str:
    """Résumé court de l'étape, repris tel quel des champs du résultat."""
    if donnees.get("type") == "lien":
        return f"{donnees['titre']} · {donnees['lien']}"
    return f"{donnees.get('titre', '')} · source {donnees.get('source', '')}"


def appeler(url: str | None, corps: dict[str, Any]) -> tuple[str, str]:
    if url:
        try:
            r = httpx.post(url.rstrip("/") + "/copilote/chat", json=corps, timeout=90)
            r.raise_for_status()
            return r.text, url
        except httpx.HTTPError as e:
            print(f"API {url} indisponible ({type(e).__name__}) : appel en processus.", file=sys.stderr)
    sys.path.insert(0, str(RACINE / "api"))
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as client:
        r = client.post("/copilote/chat", json=corps)
        r.raise_for_status()
        return r.text, "application en processus (TestClient)"


def enregistrer(guide: str, url: str | None, sortie: Path = SORTIE) -> dict[str, Any]:
    texte, via = appeler(url, {"guide": guide})
    ev = lire_flux(texte)
    debut = next(d for t, d in ev if t == "debut")
    if ev[-1][0] != "fin":
        raise SystemExit(f"Flux incomplet : {ev[-1]}")
    etapes = []
    libelles = {d["id"]: d["libelle"] for t, d in ev if t == "outil"}
    for t, d in ev:
        if t == "resultat":
            etapes.append(
                {
                    "outil": d["outil"],
                    "libelle": libelles.get(d["id"], d["outil"]),
                    "duree_ms": d["duree_ms"],
                    "resume": resumer(d["donnees"]) if "donnees" in d else d.get("erreur", ""),
                    "donnees": d.get("donnees"),
                }
            )
    remplace = next((d["texte"] for t, d in ev if t == "remplacement"), None)
    reponse = remplace or "".join(d["texte"] for t, d in ev if t == "texte")
    question = debut["question"]
    resultat = {
        "meta": {
            "genere_le": datetime.now(UTC).isoformat(timespec="seconds"),
            "mode": debut["mode"],
            "source": f'POST /copilote/chat {{"guide": "{guide}"}} — {via}',
            "script": "api/app/copilote/enregistrer.py",
        },
        "question": question,
        "etapes": etapes,
        "reponse": reponse,
    }
    sortie.parent.mkdir(parents=True, exist_ok=True)
    sortie.write_text(json.dumps(resultat, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return resultat


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--guide", default="nuit", help="Identifiant de la question guidée (défaut : nuit).")
    p.add_argument("--url", default="http://localhost:8000", help="API à appeler ; vide pour l'application en processus.")
    a = p.parse_args()
    r = enregistrer(a.guide, a.url or None)
    print(f"{SORTIE.relative_to(RACINE)} · {len(r['etapes'])} étapes · mode {r['meta']['mode']}")


if __name__ == "__main__":
    main()
