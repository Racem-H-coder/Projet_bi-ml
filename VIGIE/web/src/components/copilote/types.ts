/**
 * Protocole SSE de `POST /copilote/chat` et résultats des outils (miroir de `api/app/copilote/`).
 * Événements : debut → (outil → resultat)* → texte* → [remplacement] → fin, ou erreur à tout moment.
 */

export type ModeCopilote = "groq" | "claude" | "demo";

export const NOMS_SERVICE: Record<Exclude<ModeCopilote, "demo">, string> = { groq: "Groq", claude: "Claude" };

export interface Suggestions {
  mode: ModeCopilote;
  modele: string | null;
  questions: { id: string; texte: string }[];
  limites: { appels_par_question: number; delai_s: number; questions_par_minute: number };
}

type Valeur = string | number;

export interface ResultatLien {
  type: "lien";
  source: string;
  /** Libellé et adresse à l'ancien contrat d'URL de l'API : à afficher avec `lienCopilote` (liens.ts). */
  titre: string;
  lien: string;
  espace: "explorer" | "predire";
}

export interface ResultatKpis {
  type: "kpis";
  source: string;
  titre: string;
  annee: number;
  annees_disponibles: number[];
  mesures: Record<"collisions" | "ksi" | "taux_ksi_pct" | "mortelles" | "graves" | "legeres" | "victimes" | "vehicules", number>;
  variations_pct: Partial<Record<string, number | null>>;
  serie: { annee: number; collisions: number; ksi: number }[];
  lien: string;
}

export interface ResultatClusters {
  type: "clusters";
  source: string;
  titre: string;
  dataset: string;
  algorithme: string;
  algorithme_libelle: string;
  algo_retenu: string;
  cible: { nom?: string; libelle?: string; nature?: string; unite?: string | null } | null;
  metriques: Partial<Record<"silhouette" | "davies_bouldin" | "n_clusters" | "bruit_pct", number | null>>;
  nombre_groupes: number;
  profils: { groupe: number; taille: number | null; part_pct: number | null; taux_cible_pct: number | null; moyenne_cible: number | null; resume: string }[];
  lien: string;
}

export interface Facteur {
  nom: string;
  valeur: Valeur | null;
  contribution: number;
  sens: "hausse" | "baisse" | "neutre";
}

export interface ResultatPrediction {
  type: "prediction";
  source: string;
  model_id: string;
  titre: string;
  tache: "classification" | "regression";
  cible: { nom: string; definition: string | null; classes: Record<string, string> | null; unite: string | null };
  entrees_fournies: Record<string, Valeur | null>;
  defauts_utilises: string[];
  nb_entrees_fournies: number;
  nb_defauts: number;
  score: { valeur: number; nature: string };
  seuil: number | null;
  lien: string;
  classe_predite?: Valeur;
  libelle?: string | null;
  probabilites?: { classe: string; libelle: string; valeur: number }[];
  valeur?: number;
  unite?: string | null;
  intervalle?: { bas: number; haut: number; demi_largeur: number } | null;
  facteurs: Facteur[];
}

export interface ResultatComparaison {
  type: "comparaison";
  source: string;
  model_id: string;
  titre: string;
  tache: "classification" | "regression";
  nature: string;
  unite: string | null;
  seuil: number | null;
  reference: { nom: string; score: number; libelle: string | null; entrees_fournies: Record<string, Valeur | null> };
  scenarios: { nom: string; modifications: Record<string, Valeur>; score: number; ecart: number; libelle: string | null }[];
  defauts_utilises: string[];
  nb_defauts: number;
  lien: string;
}

export interface ResultatCatalogue {
  type: "catalogue";
  source: string;
  titre: string;
  nombre: number;
  modeles: {
    id: string;
    titre: string;
    dataset: string;
    tache: string;
    cible: string;
    metrique: { nom: string; valeur: number | null; baseline: number | null; sens: "haut" | "bas" };
    lien: string;
  }[];
}

export interface ResultatFiche {
  type: "fiche";
  source: string;
  model_id: string;
  titre: string;
  dataset: string;
  tache: string;
  champion: string;
  cible: { nom: string; definition: string | null; classes: Record<string, string> | null; unite: string | null };
  metrique: { nom: string; valeur: number | null; baseline: number | null; sens: "haut" | "bas" };
  metriques_test: Record<string, number>;
  seuil: number | null;
  entrees: { nom: string; type: string; defaut: Valeur | null }[];
  lien: string;
}

export type ResultatOutil = ResultatLien | ResultatKpis | ResultatClusters | ResultatPrediction | ResultatComparaison | ResultatCatalogue | ResultatFiche;

export interface Etape {
  id: string;
  outil: string;
  libelle: string;
  arguments?: Record<string, unknown>;
  duree_ms?: number;
  donnees?: ResultatOutil;
  erreur?: string;
}

export type EtatTour = "en_cours" | "termine" | "erreur" | "annule";

export interface Tour {
  id: string;
  question: string;
  etapes: Etape[];
  reponse: string;
  etat: EtatTour;
  mode?: ModeCopilote;
  remplacement?: string;
  erreur?: string;
  duree_ms?: number;
}

export type EvenementSse =
  | { type: "debut"; donnees: { mode: ModeCopilote; modele: string | null; question: string } }
  | { type: "outil"; donnees: { id: string; outil: string; libelle: string; arguments: Record<string, unknown> } }
  | { type: "resultat"; donnees: { id: string; outil: string; duree_ms: number; donnees?: ResultatOutil; erreur?: string } }
  | { type: "texte"; donnees: { texte: string } }
  | { type: "remplacement"; donnees: { texte: string; motif: string } }
  | { type: "fin"; donnees: { duree_ms: number; appels: number } }
  | { type: "erreur"; donnees: { code: string; message: string } };
