/**
 * Une question en langage courant par modèle : c'est l'entrée de l'espace Prédire.
 * Les textes sont écrits ici ; tous les chiffres viennent des fiches (`modeles/index.json`) ou de l'API.
 */
import type { IdModele, MetriquePrincipale, ResumeModele } from "../types/modeles";
import { cheminQuestion } from "./themes";

export interface QuestionModele {
  /** Question affichée sur les cartes et en titre de la page. */
  question: string;
  /** Pays ou ville, et période des données. */
  lieu: string;
  /** Ce que la réponse permet de faire ou de comprendre, en une phrase. */
  utilite: string;
  /** Les 4 à 6 réglages qui comptent le plus, dans l'ordre d'affichage. Les autres sont sous « Plus de détails ». */
  cles: string[];
  /** Classification binaire : réponse affichée quand le modèle dit oui (classe 1) ou non (classe 0). */
  oui?: string;
  non?: string;
}

export const QUESTIONS: Record<IdModele, QuestionModele> = {
  collision_regression: {
    question: "Combien de collisions à une heure donnée ?",
    lieu: "Royaume-Uni, 2024",
    utilite: "Repérer les heures chargées pour planifier des patrouilles, des secours ou une campagne de prévention.",
    cles: ["day_of_week", "hour", "month", "jour_ferie"],
  },
  france_classification: {
    question: "Dans cet accident, la personne est-elle blessée ?",
    lieu: "France, 2023",
    utilite: "Voir ce que changent la ceinture, le casque ou le type de véhicule.",
    cles: ["catu", "vehicule", "equipement", "vehicule_adverse", "age", "vma"],
    oui: "Probablement blessée",
    non: "Probablement indemne",
  },
  metro_regression: {
    question: "Combien de véhicules sur l’autoroute ?",
    lieu: "Autoroute I-94, Minneapolis",
    utilite: "Choisir une heure de départ, ou prévoir une fermeture de voie au moment le moins gênant.",
    cles: ["weekday", "hour", "month", "weather_main", "temp_c", "is_holiday"],
  },
  metro_classification: {
    question: "L’autoroute sera-t-elle chargée ?",
    lieu: "Autoroute I-94, Minneapolis",
    utilite: "Savoir en un mot si le trafic sera faible, moyen ou fort.",
    cles: ["weekday", "hour", "month", "weather_main", "temp_c", "is_holiday"],
  },
  chicago_classification: {
    question: "Cet accident fera-t-il un blessé ?",
    lieu: "Chicago, 2024",
    utilite: "Voir quels types de choc blessent le plus en ville.",
    cles: ["first_crash_type", "num_units", "posted_speed_limit", "traffic_control_device", "crash_hour", "lighting_condition"],
    oui: "Risque de blessé élevé",
    non: "Risque de blessé faible",
  },
  vehicle_classification: {
    question: "Le véhicule va-t-il quitter la route ?",
    lieu: "Royaume-Uni",
    utilite: "Comprendre dans quelles situations un véhicule sort de la chaussée.",
    cles: ["number_of_vehicles", "speed_limit", "vehicle_manoeuvre", "vehicle_type", "urban_or_rural_area", "hour"],
    oui: "Risque de sortie de route élevé",
    non: "Risque de sortie de route faible",
  },
  vehicle_regression: {
    question: "Quel âge a le véhicule accidenté ?",
    lieu: "Royaume-Uni",
    utilite: "Décrire le parc de véhicules impliqués selon le moteur et l’usage.",
    cles: ["propulsion_code", "engine_capacity_cc", "vehicle_type", "collision_year", "journey_purpose_of_driver", "age_of_driver"],
  },
  driver_classification: {
    question: "Le conducteur a-t-il moins de 25 ans ?",
    lieu: "Royaume-Uni",
    utilite: "Cerner les situations où les jeunes conducteurs sont surreprésentés.",
    cles: ["engine_capacity_cc", "vehicle_type", "journey_purpose_of_driver", "hour", "age_of_vehicle", "number_of_vehicles"],
    oui: "Profil de jeune conducteur",
    non: "Profil de plus de 25 ans",
  },
  casualty_classification: {
    question: "La victime est-elle gravement touchée ?",
    lieu: "Royaume-Uni",
    utilite: "Comparer la vulnérabilité des piétons, des deux-roues et des occupants de voiture.",
    cles: ["casualty_type", "age_of_casualty", "speed_limit", "number_of_vehicles", "road_type", "light_conditions"],
    oui: "Risque de gravité élevé",
    non: "Risque de gravité faible",
  },
  chicago_regression: {
    question: "Combien de blessés dans cet accident ?",
    lieu: "Chicago, 2024",
    utilite: "Obtenir un ordre de grandeur : la plupart des accidents ne font aucun blessé.",
    cles: ["first_crash_type", "num_units", "posted_speed_limit", "traffic_control_device", "crash_hour", "lighting_condition"],
  },
  collision_classification: {
    question: "Cette collision est-elle grave ?",
    lieu: "Royaume-Uni",
    utilite: "Voir l’effet de la vitesse autorisée, de la nuit ou de la campagne sur la gravité.",
    cles: ["number_of_vehicles", "speed_limit", "hour", "light_conditions", "urban_or_rural_area", "road_surface_conditions"],
    oui: "Risque de gravité élevé",
    non: "Risque de gravité faible",
  },
  casualty_regression: {
    question: "Quel âge a la victime ?",
    lieu: "Royaume-Uni",
    utilite: "Décrire les victimes selon leur mode de déplacement et l’heure.",
    cles: ["casualty_type", "casualty_class", "hour", "sex_of_casualty", "speed_limit", "light_conditions"],
  },
  driver_regression: {
    question: "Quel âge a le conducteur ?",
    lieu: "Royaume-Uni",
    utilite: "Décrire les conducteurs selon leur véhicule et le motif du trajet.",
    cles: ["engine_capacity_cc", "vehicle_type", "journey_purpose_of_driver", "hour", "age_of_vehicle", "sex_of_driver"],
  },
};

/** Moyenne d’une heure de 2024 : 100 927 collisions déclarées sur 8 784 heures. */
export const MOYENNE_HORAIRE_2024 = 100_927 / 8_784;

export const IDS_MODELES = Object.keys(QUESTIONS) as IdModele[];

/** `collision_regression` → `/collisions?question=collision_regression#predire` (page du thème, ouverte sur la question). */
export const cheminModele = (id: IdModele) => cheminQuestion(id);

/* ------------------------------------------------------------------ fiabilité */

/**
 * Part de l'écart entre la référence (baseline) et le score parfait que le modèle comble :
 *   (modèle − référence) / (parfait − référence), avec parfait = 1 pour PR-AUC et Macro-F1, 0 pour la MAE.
 */
export function gainNormalise(m: MetriquePrincipale): number | null {
  if (m.baseline === null) return null;
  const parfait = m.nom === "MAE" ? 0 : 1;
  if (parfait === m.baseline) return null;
  return (m.valeur - m.baseline) / (parfait - m.baseline);
}

export type Fiabilite = "fiable" | "indicatif" | "limite";
export const SEUIL_FIABLE = 0.5;
export const SEUIL_INDICATIF = 0.3;

export function fiabilite(m: MetriquePrincipale): Fiabilite {
  const g = gainNormalise(m) ?? -1;
  return g >= SEUIL_FIABLE ? "fiable" : g >= SEUIL_INDICATIF ? "indicatif" : "limite";
}

export const NOM_FIABILITE: Record<Fiabilite, string> = { fiable: "Fiable", indicatif: "Indicatif", limite: "Peu précis" };

/** Du plus fiable au moins fiable. */
export const parFiabilite = (a: ResumeModele, b: ResumeModele) => (gainNormalise(b.metrique_principale) ?? -1) - (gainNormalise(a.metrique_principale) ?? -1);
