/**
 * Types des dictionnaires français générés par `pipelines/build_codebook.py` :
 *   - `web/src/i18n/libelles_fr.json`  → `LibellesFr`  (valeurs des variables catégorielles) ;
 *   - `web/src/i18n/variables_fr.json` → `VariablesFr` (libellés des variables, des cibles et des datasets).
 *
 * Ne pas modifier ces JSON à la main : corriger `pipelines/traductions/*.json` puis relancer le script.
 *
 * Utilisation (TypeScript infère `string` pour les valeurs d'un JSON importé, d'où l'assertion) :
 *
 *   import libellesBruts from "@/i18n/libelles_fr.json";
 *   import variablesBrutes from "@/i18n/variables_fr.json";
 *   import type { LibellesFr, VariablesFr } from "@/types/i18n";
 *
 *   export const libelles = libellesBruts as LibellesFr;
 *   export const variables = variablesBrutes as VariablesFr;
 *
 *   libelles.variables["road_type"]?.["3"]?.fr   // « Route à chaussées séparées »
 *   variables.variables["speed_limit"]?.unite    // « mph »
 */

/** Bloc de traçabilité commun à tous les JSON générés. */
export interface MetaI18n {
  /** Date de génération, ISO 8601 UTC. */
  genere_le: string;
  /** Fichiers sources, sous forme portable (`DATA_DW/…`, `ML_NEW/…`, `pipelines/traductions/…`). */
  source: string[];
  script: string;
  description: string;
}

// ---------------------------------------------------------------------------
// libelles_fr.json
// ---------------------------------------------------------------------------

/** Traduction d'une valeur catégorielle. */
export interface LibelleValeur {
  /** Libellé français à afficher. */
  fr: string;
  /**
   * Libellé d'origine (anglais) pour l'info-bulle. Quand la source n'a pas de libellé
   * (heures, mois, catégories de Chicago et de Metro), reprend la valeur brute.
   */
  en: string;
}

/**
 * Valeurs d'une variable. Clé = valeur en texte, exactement comme dans `model_card.inputs[].values[].value`
 * (`"-1"`, `"9"`, `"99"`, `"REAR END"`, `"Clouds"`…).
 */
export type LibellesVariable = Readonly<Record<string, LibelleValeur>>;

export interface MetaLibelles extends MetaI18n {
  /** Tables de traduction versionnées d'où viennent les libellés français. */
  traductions: string;
  nb_variables: number;
  nb_valeurs: number;
  /** Variables catégorielles réellement utilisées par les formulaires des modèles. */
  variables_formulaires: string[];
  /** Variables catégorielles par identifiant de modèle (`collision_classification`…). */
  variables_par_modele: Record<string, string[]>;
  /** Champs de `CODES_DFT.csv` laissés sans traduction, avec la raison. */
  champs_dft_non_traduits: Record<string, string>;
  /** Incohérences relevées dans les sources lors de la génération. */
  anomalies_sources: string[];
}

export interface LibellesFr {
  meta: MetaLibelles;
  /** Nom de variable → valeurs traduites. */
  variables: Readonly<Record<string, LibellesVariable>>;
}

// ---------------------------------------------------------------------------
// variables_fr.json
// ---------------------------------------------------------------------------

/** Groupes de variables, dans l'ordre conseillé d'affichage du formulaire. */
export const GROUPES_VARIABLES = ["Contexte", "Temps", "Lieu", "Route", "Conditions", "Météo", "Véhicule", "Conducteur", "Victime"] as const;

export type GroupeVariable = (typeof GROUPES_VARIABLES)[number];

/** Unités des variables d'entrée. Les limites de vitesse DfT et Chicago sont en mph. */
export type UniteVariable = "mph" | "km/h" | "ans" | "cm³" | "°C" | "K" | "mm" | "%" | "véh/h" | "h" | "°";

/** Unités des cibles de régression (comptages compris). */
export type UniteCible = UniteVariable | "victimes" | "blessés" | "collisions/h";

export interface VariableFr {
  /** Libellé court du champ de formulaire. */
  label: string;
  /** Une phrase d'explication pour un non-spécialiste. */
  aide: string;
  unite: UniteVariable | null;
  groupe: GroupeVariable;
}

export interface CibleFr {
  label: string;
  aide: string;
  /** `null` pour les cibles de classification (probabilité ou classe). */
  unite: UniteCible | null;
}

export type IdDataset = "collision" | "casualty" | "driver" | "vehicle" | "chicago" | "metro" | "france";

export type NomCible =
  | "severe_collision"
  | "ksi"
  | "is_young_driver"
  | "is_leaving_carriageway"
  | "accident_avec_blesse"
  | "charge_trafic"
  | "collisions_par_heure"
  | "usager_blesse"
  | "age_of_casualty"
  | "age_of_driver"
  | "age_of_vehicle"
  | "injuries_total"
  | "traffic_volume";

export interface MetaVariables extends MetaI18n {
  groupes: GroupeVariable[];
  unites: UniteCible[];
  nb_variables: number;
  /** Variables d'entrée par identifiant de modèle (numériques puis catégorielles). */
  entrees_par_modele: Record<string, string[]>;
}

export interface VariablesFr {
  meta: MetaVariables;
  /** Nom de variable d'entrée → libellé, aide, unité, groupe. */
  variables: Readonly<Record<string, VariableFr>>;
  /** Nom de cible → libellé, aide, unité. */
  cibles: Readonly<Record<NomCible, CibleFr>>;
  /** Identifiant de dataset → nom français. */
  datasets: Readonly<Record<IdDataset, string>>;
}
