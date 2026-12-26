/**
 * Préréglages de scénarios (« modes de conduite ») par dataset.
 *
 * Un préréglage part des valeurs par défaut de la fiche (modalité la plus fréquente, médiane) et ne modifie
 * que quelques variables. Les valeurs sont des modalités présentes dans `model_card.inputs[].values` et des
 * nombres compris entre `min` et `max` : `tests/predire.spec.ts` le vérifie pour les 12 fiches servies par l'API.
 * Une variable absente d'un modèle (ex. `month` pour la régression Chicago) est simplement ignorée.
 *
 * Pas d'import d'alias ici : le fichier est aussi lu par les tests Playwright.
 */
import type { FicheModele, JeuDeDonnees, ValeurEntree } from "../../types/modeles";

export interface Prereglage {
  id: string;
  nom: string;
  description: string;
  picto: "lumiere" | "meteo" | "temps" | "vitesse" | "route" | "vehicule" | "conducteur" | "victime" | "lieu" | "jonction" | "trafic";
  valeurs: Record<string, ValeurEntree>;
}

export const PREREGLAGES: Record<JeuDeDonnees | "collision_regression", Prereglage[]> = {
  collision_regression: [
    {
      id: "vendredi-soir",
      nom: "Vendredi, sortie du travail",
      description: "17 h, en octobre",
      picto: "temps",
      valeurs: { day_of_week: "6", hour: "17", month: "10" },
    },
    { id: "mardi-matin", nom: "Mardi, trajet du matin", description: "8 h, en janvier", picto: "trafic", valeurs: { day_of_week: "3", hour: "8", month: "1" } },
    { id: "nuit-samedi", nom: "Nuit du samedi", description: "2 h, en juillet", picto: "lumiere", valeurs: { day_of_week: "7", hour: "2", month: "7" } },
    {
      id: "noel",
      nom: "Après-midi de Noël",
      description: "Mercredi férié, 15 h",
      picto: "meteo",
      valeurs: { day_of_week: "4", hour: "15", month: "12", jour_ferie: "1" },
    },
  ],
  france: [
    {
      id: "pieton",
      nom: "Piéton renversé en ville",
      description: "70 ans, heurté par une voiture",
      picto: "victime",
      valeurs: { catu: "Piéton", age: 70, equipement: "Aucun", vehicule_adverse: "Aucun (seul)", nb_vehicules: 1, obsm: "Piéton", col: "Autre collision" },
    },
    {
      id: "conducteur-ceinture",
      nom: "Conducteur ceinturé",
      description: "Choc latéral avec une voiture, 50 km/h",
      picto: "conducteur",
      valeurs: { catu: "Conducteur", vehicule: "Voiture", equipement: "Ceinture", vehicule_adverse: "Voiture", vma: 50 },
    },
    {
      id: "moto",
      nom: "Motard contre voiture",
      description: "Casqué, départementale à 80 km/h",
      picto: "vitesse",
      valeurs: { vehicule: "Moto > 125", equipement: "Casque", vma: 80, agg: "Hors agglomération", catr: "Départementale" },
    },
    {
      id: "poids-lourd",
      nom: "Voiture contre poids lourd",
      description: "Choc frontal, 80 km/h, hors agglomération",
      picto: "vehicule",
      valeurs: { vehicule_adverse: "Poids lourd", vma: 80, agg: "Hors agglomération", catr: "Départementale", col: "Frontale" },
    },
  ],
  collision: [
    {
      id: "nuit-pluie",
      nom: "Nuit, pluie, route rapide",
      description: "23 h, chaussée mouillée, sans éclairage, 60 mph en zone rurale",
      picto: "lumiere",
      valeurs: {
        hour: "23",
        month: "11",
        light_conditions: "6",
        weather_conditions: "2",
        road_surface_conditions: "2",
        speed_limit: 60,
        urban_or_rural_area: "2",
      },
    },
    {
      id: "pointe-ville",
      nom: "Heure de pointe en ville",
      description: "Mardi 8 h, carrefour à feux, 30 mph",
      picto: "jonction",
      valeurs: { hour: "8", day_of_week: "3", junction_detail: "16", junction_control: "2", second_road_class: "4", speed_limit: 30, urban_or_rural_area: "1" },
    },
    {
      id: "verglas",
      nom: "Matin d’hiver verglacé",
      description: "Janvier 7 h, neige et verglas, route de campagne",
      picto: "meteo",
      valeurs: {
        hour: "7",
        month: "1",
        light_conditions: "6",
        weather_conditions: "3",
        road_surface_conditions: "4",
        speed_limit: 60,
        urban_or_rural_area: "2",
      },
    },
    {
      id: "samedi-soir",
      nom: "Nuit du samedi, véhicule seul",
      description: "Dimanche 1 h, rue éclairée, un seul véhicule",
      picto: "vehicule",
      valeurs: { hour: "1", day_of_week: "1", light_conditions: "4", number_of_vehicles: 1, speed_limit: 30, urban_or_rural_area: "1" },
    },
  ],
  casualty: [
    {
      id: "pieton-nuit",
      nom: "Piéton de nuit en ville",
      description: "Traverse hors passage, 19 h, pluie, rue éclairée",
      picto: "victime",
      valeurs: {
        casualty_class: "3",
        casualty_type: "0",
        pedestrian_location: "5",
        pedestrian_movement: "1",
        hour: "19",
        light_conditions: "4",
        weather_conditions: "2",
        road_surface_conditions: "2",
        number_of_vehicles: 1,
        speed_limit: 30,
        urban_or_rural_area: "1",
      },
    },
    {
      id: "motard",
      nom: "Motard, dimanche à la campagne",
      description: "Moto de plus de 500 cm³, 60 mph, 15 h",
      picto: "vitesse",
      valeurs: { casualty_class: "1", casualty_type: "5", day_of_week: "1", hour: "15", speed_limit: 60, urban_or_rural_area: "2" },
    },
    {
      id: "cycliste",
      nom: "Cycliste à l’heure de pointe",
      description: "Mardi 8 h, pluie, 30 mph en ville",
      picto: "temps",
      valeurs: { casualty_class: "1", casualty_type: "1", day_of_week: "3", hour: "8", weather_conditions: "2", road_surface_conditions: "2", speed_limit: 30 },
    },
    {
      id: "passager",
      nom: "Jeune passager arrière, voie rapide",
      description: "20 ans, nuit sans éclairage, route à chaussées séparées",
      picto: "lumiere",
      valeurs: {
        casualty_class: "2",
        casualty_type: "9",
        car_passenger: "2",
        age_of_casualty: 20,
        hour: "23",
        light_conditions: "6",
        road_type: "3",
        speed_limit: 70,
        urban_or_rural_area: "2",
      },
    },
  ],
  driver: [
    {
      id: "samedi-soir",
      nom: "Samedi soir, petite citadine",
      description: "23 h, loisirs, voiture de 12 ans, rue éclairée",
      picto: "conducteur",
      valeurs: {
        day_of_week: "7",
        hour: "23",
        journey_purpose_of_driver: "9",
        vehicle_type: "9",
        engine_capacity_cc: 1200,
        age_of_vehicle: 12,
        light_conditions: "4",
      },
    },
    {
      id: "domicile-travail",
      nom: "Trajet domicile-travail",
      description: "Mardi 8 h, voiture récente, en ville",
      picto: "temps",
      valeurs: { day_of_week: "3", hour: "8", journey_purpose_of_driver: "2", vehicle_type: "9", age_of_vehicle: 3, speed_limit: 30, urban_or_rural_area: "1" },
    },
    {
      id: "livraison",
      nom: "Tournée de livraison",
      description: "Utilitaire diesel, 11 h, trajet professionnel",
      picto: "vehicule",
      valeurs: { journey_purpose_of_driver: "1", vehicle_type: "19", propulsion_code: "2", engine_capacity_cc: 2200, hour: "11", day_of_week: "4" },
    },
    {
      id: "moto",
      nom: "Moto, route de campagne",
      description: "Plus de 500 cm³, dimanche 15 h, 60 mph",
      picto: "vitesse",
      valeurs: {
        vehicle_type: "5",
        engine_capacity_cc: 1000,
        day_of_week: "1",
        hour: "15",
        speed_limit: 60,
        urban_or_rural_area: "2",
        journey_purpose_of_driver: "9",
      },
    },
  ],
  vehicle: [
    {
      id: "nuit-pluie",
      nom: "Nuit, pluie, route rapide",
      description: "Conducteur de 22 ans, seul, 60 mph sans éclairage",
      picto: "lumiere",
      valeurs: {
        hour: "23",
        light_conditions: "6",
        weather_conditions: "2",
        road_surface_conditions: "2",
        speed_limit: 60,
        urban_or_rural_area: "2",
        age_of_driver: 22,
        number_of_vehicles: 1,
      },
    },
    {
      id: "verglas",
      nom: "Verglas en rase campagne",
      description: "7 h, chaussée gelée, 60 mph",
      picto: "meteo",
      valeurs: { hour: "7", light_conditions: "6", weather_conditions: "3", road_surface_conditions: "4", speed_limit: 60, urban_or_rural_area: "2" },
    },
    {
      id: "poids-lourd",
      nom: "Poids lourd articulé sur autoroute",
      description: "Diesel, 70 mph, chaussées séparées, trajet professionnel",
      picto: "vehicule",
      valeurs: {
        vehicle_type: "21",
        propulsion_code: "2",
        engine_capacity_cc: 11000,
        towing_and_articulation: "1",
        speed_limit: 70,
        road_type: "3",
        journey_purpose_of_driver: "1",
        age_of_driver: 50,
        urban_or_rural_area: "2",
      },
    },
    {
      id: "utilitaire",
      nom: "Utilitaire en ville",
      description: "Camionnette diesel, 10 h, 30 mph",
      picto: "route",
      valeurs: {
        vehicle_type: "19",
        propulsion_code: "2",
        engine_capacity_cc: 2200,
        journey_purpose_of_driver: "1",
        hour: "10",
        speed_limit: 30,
        urban_or_rural_area: "1",
      },
    },
  ],
  chicago: [
    {
      id: "soiree-pluie",
      nom: "Soirée pluvieuse au carrefour",
      description: "20 h, feux tricolores, tourne-à-gauche dans le Loop",
      picto: "jonction",
      valeurs: {
        crash_hour: "20",
        lighting_condition: "DARKNESS, LIGHTED ROAD",
        weather_condition: "RAIN",
        roadway_surface_cond: "WET",
        trafficway_type: "FOUR WAY",
        traffic_control_device: "TRAFFIC SIGNAL",
        first_crash_type: "TURNING",
        intersection_related_i: "Y",
        latitude: 41.8818,
        longitude: -87.6278,
      },
    },
    {
      id: "pieton",
      nom: "Piéton heurté la nuit",
      description: "Samedi 22 h, rue éclairée, 30 mph",
      picto: "victime",
      valeurs: {
        first_crash_type: "PEDESTRIAN",
        crash_hour: "22",
        crash_day_of_week: "7",
        lighting_condition: "DARKNESS, LIGHTED ROAD",
        posted_speed_limit: 30,
      },
    },
    {
      id: "neige",
      nom: "Neige un matin de février",
      description: "7 h à l’aube, chaussée enneigée, choc arrière",
      picto: "meteo",
      valeurs: {
        crash_month: "2",
        crash_hour: "7",
        lighting_condition: "DAWN",
        weather_condition: "SNOW",
        roadway_surface_cond: "SNOW OR SLUSH",
        first_crash_type: "REAR END",
      },
    },
    {
      id: "frontal",
      nom: "Choc frontal en pleine nuit",
      description: "Dimanche 2 h, obscurité, 40 mph",
      picto: "vitesse",
      valeurs: { first_crash_type: "HEAD ON", crash_hour: "2", crash_day_of_week: "1", lighting_condition: "DARKNESS", posted_speed_limit: 40 },
    },
  ],
  metro: [
    {
      id: "pointe-lundi",
      nom: "Heure de pointe du lundi",
      description: "Lundi 8 h, octobre, ciel dégagé",
      picto: "trafic",
      valeurs: { hour: "8", weekday: "0", month: "10", weather_main: "Clear", temp_c: 10, clouds_all: 20 },
    },
    {
      id: "neige",
      nom: "Neige un matin d’hiver",
      description: "Mercredi 8 h, janvier, −8 °C",
      picto: "meteo",
      valeurs: { hour: "8", weekday: "2", month: "1", weather_main: "Snow", temp_c: -8, clouds_all: 90 },
    },
    {
      id: "nuit-dimanche",
      nom: "Nuit de dimanche",
      description: "Dimanche 3 h, juillet, ciel dégagé",
      picto: "lumiere",
      valeurs: { hour: "3", weekday: "6", month: "7", weather_main: "Clear", temp_c: 18, clouds_all: 0 },
    },
    {
      id: "orage",
      nom: "Fin d’après-midi orageuse",
      description: "Vendredi 17 h, juillet, orage et pluie",
      picto: "temps",
      valeurs: { hour: "17", weekday: "4", month: "7", weather_main: "Thunderstorm", temp_c: 27, rain_1h: 1.5, clouds_all: 90 },
    },
  ],
};

/** Exemples du modèle : les siens s’il en a, sinon ceux de son jeu de données. */
export const prereglagesDe = (m: Pick<FicheModele, "id" | "dataset">): Prereglage[] =>
  m.id === "collision_regression" ? PREREGLAGES.collision_regression : PREREGLAGES[m.dataset];

/** Valeurs par défaut de la fiche (modalité la plus fréquente, médiane). */
export function defauts(m: Pick<FicheModele, "inputs">): Record<string, ValeurEntree> {
  return Object.fromEntries(m.inputs.map((c) => [c.name, c.default]));
}

/** Vrai si la valeur est acceptable pour l'entrée (modalité connue ; nombre entre `min` et `max`). */
export function valeurConforme(m: Pick<FicheModele, "inputs">, nom: string, v: ValeurEntree): boolean {
  const c = m.inputs.find((e) => e.name === nom);
  if (!c) return false;
  if (c.type === "category") return typeof v === "string" && c.values.some((o) => o.value === v);
  return typeof v === "number" && v >= c.min && v <= c.max && (!c.integer || Number.isInteger(v));
}

/** Modifications d'un préréglage applicables à ce modèle (variables présentes et valeurs conformes). */
export function modificationsApplicables(m: Pick<FicheModele, "inputs">, p: Prereglage): Record<string, ValeurEntree> {
  return Object.fromEntries(Object.entries(p.valeurs).filter(([k, v]) => valeurConforme(m, k, v)));
}

export function appliquer(m: Pick<FicheModele, "inputs">, p: Prereglage): Record<string, ValeurEntree> {
  return { ...defauts(m), ...modificationsApplicables(m, p) };
}
