"""API VIGIE.

Une prédiction porte sur une ligne (ou quelques dizaines pour les facteurs locaux) : le parallélisme OpenMP
de scikit-learn n'y gagne rien et, quand plusieurs requêtes arrivent en même temps, chaque appel ouvrait
un pool sur tous les cœurs (sur-souscription mesurée : latence maximale 1,0 s → 0,7 s pour 8 requêtes
simultanées). Un seul fil OpenMP par appel, sauf si l'environnement en décide autrement. Doit être fixé
avant le premier import de scikit-learn : les prédictions ne changent pas (même calcul, ligne à ligne).
"""

import os

os.environ.setdefault("OMP_NUM_THREADS", "1")
