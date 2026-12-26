"""Relance tous les pipelines dans l'ordre. Usage : python -m pipelines.build_all [--sans-clusters]

Chaque étape lit les sources en lecture seule et écrit uniquement dans le projet.
"""

from __future__ import annotations

import subprocess
import sys
import time

ETAPES = [
    ("Audit des sources", "pipelines.audit_sources"),
    ("Dictionnaire DfT et libellés français", "pipelines.build_codebook"),
    ("Registre des modèles", "pipelines.build_registry"),
    ("Modèles des ateliers (variable ATELIERS)", "pipelines.export_ateliers"),
    ("Indicateurs UK", "pipelines.build_kpis"),
    ("Agrégations 3D", "pipelines.build_3d"),
    ("Exports de clustering", "pipelines.export_clusters"),
]


def main() -> int:
    sans_clusters = "--sans-clusters" in sys.argv
    for titre, module in ETAPES:
        if sans_clusters and module.endswith("export_clusters"):
            continue
        debut = time.perf_counter()
        print(f"\n=== {titre} ({module}) ===", flush=True)
        code = subprocess.call([sys.executable, "-m", module])
        if code != 0:
            print(f"ÉCHEC de l'étape « {titre} » (code {code})", file=sys.stderr)
            return code
        print(f"--- {titre} : {time.perf_counter() - debut:.1f} s", flush=True)
    print("\nTous les pipelines ont réussi.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
