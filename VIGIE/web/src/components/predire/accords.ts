import type { Entrees } from "../../lib/api";
import type { IdModele, ValeurEntree } from "../../types/modeles";

const NUIT_UK = ["4", "5", "6", "7"];
const DEUX_ROUES_CASQUE = ["Moto > 125", "Moto 50-125", "Cyclo / scooter ≤ 50"];
const SANS_CEINTURE = ["Vélo", "Trottinette (EDP)"];
const SEUL = "Aucun (seul)";

/**
 * Réglages qui doivent suivre celui que la personne vient de changer, pour ne pas simuler une situation impossible
 * (plein jour à 23 h, piéton avec une ceinture…). Les valeurs choisies sont les plus fréquentes dans les données.
 * Renvoie seulement ce qui change ; l'interface l'annonce.
 */
export function accorder(id: IdModele, champ: string, valeur: ValeurEntree, avant: Entrees): Entrees {
  const suite: Entrees = {};
  const poser = (k: string, v: ValeurEntree) => {
    if (k in avant && avant[k] !== v) suite[k] = v;
  };
  if (id === "france_classification") {
    if (champ === "catu") {
      if (valeur === "Piéton") {
        poser("equipement", "Aucun");
        poser("vehicule_adverse", SEUL);
        poser("nb_vehicules", 1);
        poser("obsm", "Piéton");
        poser("col", "Autre collision");
      } else if (avant.catu === "Piéton") {
        poser("equipement", "Ceinture");
        poser("vehicule_adverse", "Voiture");
        poser("nb_vehicules", 2);
        poser("obsm", "Véhicule");
        poser("col", "Par le côté");
      }
    }
    if (champ === "vehicule" && avant.catu !== "Piéton") {
      const v = String(valeur);
      if (DEUX_ROUES_CASQUE.includes(v)) poser("equipement", "Casque");
      else if (SANS_CEINTURE.includes(v)) {
        if (avant.equipement === "Ceinture") poser("equipement", "Aucun");
      } else if (avant.equipement === "Casque") poser("equipement", "Ceinture");
    }
    if (champ === "vehicule_adverse" && avant.catu !== "Piéton") {
      if (valeur === SEUL) {
        poser("nb_vehicules", 1);
        if (avant.obsm === "Véhicule") poser("obsm", "Aucun");
        poser("col", "Autre collision");
      } else if (avant.vehicule_adverse === SEUL) {
        poser("nb_vehicules", 2);
        poser("obsm", "Véhicule");
        poser("col", "Par le côté");
      }
    }
    if (champ === "heure") {
      const h = Number(valeur);
      if ((h >= 22 || h <= 4) && avant.lum === "Plein jour") poser("lum", "Nuit éclairée");
      if (h >= 10 && h <= 15 && String(avant.lum).startsWith("Nuit")) poser("lum", "Plein jour");
    }
    return suite;
  }
  // Heure et lumière : seulement quand il n'y a pas de doute (22 h – 4 h : nuit ; 10 h – 15 h : jour, en toute saison).
  if (champ === "hour" || champ === "crash_hour") {
    const h = Number(valeur);
    const nuit = h >= 22 || h <= 4,
      jour = h >= 10 && h <= 15;
    if (nuit && avant.light_conditions === "1") poser("light_conditions", "4");
    if (jour && NUIT_UK.includes(String(avant.light_conditions))) poser("light_conditions", "1");
    if (nuit && avant.lighting_condition === "DAYLIGHT") poser("lighting_condition", "DARKNESS, LIGHTED ROAD");
    if (jour && String(avant.lighting_condition).startsWith("DARKNESS")) poser("lighting_condition", "DAYLIGHT");
  }
  // Pluie ou neige (codes DfT) : la chaussée n'est plus sèche.
  if (champ === "weather_conditions" && avant.road_surface_conditions === "1") {
    if (valeur === "2" || valeur === "5") poser("road_surface_conditions", "2");
    if (valeur === "3" || valeur === "6") poser("road_surface_conditions", "3");
  }
  return suite;
}
