/**
 * Client de l'API VIGIE (FastAPI). Utilisé par PRÉDIRE et COPILOTE ; les pages EXPLORER n'en dépendent pas.
 * Les types reflètent exactement les réponses de `api/app/service.py` et `api/app/routes.py`.
 */

import { site } from "@/config/site";
import type { FicheModele, IdModele, ResumeModele, ValeurEntree } from "@/types/modeles";

export const API_URL = site.apiUrl;

export type Entrees = Record<string, ValeurEntree>;

export interface FacteurLocal {
  name: string;
  valeur: ValeurEntree;
  /** Prédiction actuelle − moyenne des prédictions quand la variable prend ses autres valeurs (même unité que le score). */
  contribution: number;
  sens: "hausse" | "baisse" | "neutre";
  /** Score le plus bas et le plus haut atteints en faisant varier cette seule variable. */
  score_min: number;
  score_max: number;
}

export interface Intervalle {
  bas: number;
  haut: number;
  demi_largeur: number;
  methode: string;
}

export interface ReponsePrediction {
  model_id: IdModele;
  task: "classification" | "regression";
  inputs: Entrees;
  defauts_utilises: string[];
  /** Classe prédite (classification) ou valeur prédite (régression). */
  prediction: number | string;
  label: string | null;
  /** Probabilité par classe (clé = classe en texte) ; `null` en régression. */
  probabilities: Record<string, number> | null;
  class_labels: Record<string, string> | null;
  /** Seuil de décision (classification binaire) ; `null` sinon. */
  threshold: number | null;
  /** ± MAE du jeu de test (régression) ; `null` en classification. */
  interval: Intervalle | null;
  /** Grandeur suivie par les facteurs : probabilité de la classe positive / prédite, ou valeur prédite. */
  score: { valeur: number; nature: string };
  unit: string | null;
  top_factors: { methode: string; facteurs: FacteurLocal[]; n_variables?: number } | null;
  duree_ms: number;
}

export interface Scenario {
  nom: string;
  modifications: Entrees;
  prediction: number | string;
  label: string | null;
  score: number;
  ecart_vs_reference: number;
  probabilities: Record<string, number> | null;
  interval: Intervalle | null;
}

export interface ReponseComparaison {
  model_id: IdModele;
  reference: ReponsePrediction;
  scenarios: Scenario[];
  nature_score: string;
}

export interface ReponseFiche extends Omit<ResumeModele, "metrics_test" | "baseline_test" | "sizes" | "figures"> {
  card: FicheModele;
  /** Lignes de `metrics.csv` (comparaison des modèles du notebook), valeurs en texte. */
  comparaison_modeles: Record<string, string>[];
  /** Lignes de `feature_importance.csv` ; vide si le notebook n'en fournit pas. */
  importance_globale: Record<string, string>[];
  /** Chemins publics des figures (`/figures/modeles/<id>/…`). */
  figures: string[];
}

export interface Sante {
  statut: "ok";
  modeles_charges: number;
  scikit_learn: string;
  /** Service du copilote selon la clé configurée, sinon "demo". */
  copilote: "groq" | "claude" | "demo";
  modele_copilote: string | null;
}

export interface ErreurChamp {
  champ: string;
  message: string;
}

/** Erreur renvoyée par l'API (message en français) ou erreur réseau (`statut = 0` : API injoignable). */
export class ErreurApi extends Error {
  constructor(
    message: string,
    public readonly statut: number,
    public readonly erreurs: ErreurChamp[] = [],
  ) {
    super(message);
    this.name = "ErreurApi";
  }
  get injoignable(): boolean {
    return this.statut === 0;
  }
}

async function requete<T>(chemin: string, init?: RequestInit): Promise<T> {
  let reponse: Response;
  try {
    reponse = await fetch(`${API_URL}${chemin}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ErreurApi("L'API ne répond pas. Vérifiez qu'elle est démarrée, puis réessayez.", 0);
  }
  if (!reponse.ok) {
    let detail = `Erreur ${reponse.status}`;
    let erreurs: ErreurChamp[] = [];
    try {
      const corps = (await reponse.json()) as { detail?: string; erreurs?: ErreurChamp[] };
      if (typeof corps.detail === "string") detail = corps.detail;
      if (Array.isArray(corps.erreurs)) erreurs = corps.erreurs;
    } catch {
      /* corps non JSON : on garde le statut */
    }
    throw new ErreurApi(detail, reponse.status, erreurs);
  }
  return (await reponse.json()) as T;
}

export const api = {
  sante: (signal?: AbortSignal) => requete<Sante>("/health", { signal }),
  modeles: () => requete<{ modeles: Omit<ResumeModele, "metrics_test" | "baseline_test" | "sizes" | "figures">[] }>("/models"),
  fiche: (id: string) => requete<ReponseFiche>(`/models/${id}`),
  predire: (id: string, inputs: Entrees, options: { completerDefauts?: boolean; avecFacteurs?: boolean; signal?: AbortSignal } = {}) =>
    requete<ReponsePrediction>(`/predict/${id}`, {
      method: "POST",
      signal: options.signal,
      body: JSON.stringify({ inputs, completer_defauts: options.completerDefauts ?? false, avec_facteurs: options.avecFacteurs ?? true }),
    }),
  comparer: (id: string, base: Entrees, variations: { nom: string; inputs: Entrees }[]) =>
    requete<ReponseComparaison>(`/predict/${id}/compare`, { method: "POST", body: JSON.stringify({ base_inputs: base, variations }) }),
  /** Lot CSV → CSV (texte). Le fichier doit avoir les colonnes de la fiche. */
  async lot(id: string, fichier: File): Promise<string> {
    const corps = new FormData();
    corps.append("fichier", fichier);
    let reponse: Response;
    try {
      reponse = await fetch(`${API_URL}/predict/${id}/batch`, { method: "POST", body: corps });
    } catch {
      throw new ErreurApi("L'API ne répond pas. Vérifiez qu'elle est démarrée, puis réessayez.", 0);
    }
    if (!reponse.ok) {
      const json = (await reponse.json().catch(() => ({}))) as { detail?: string; erreurs?: ErreurChamp[] };
      throw new ErreurApi(json.detail ?? `Erreur ${reponse.status}`, reponse.status, json.erreurs ?? []);
    }
    return reponse.text();
  },
  urlModeleCsv: (id: string) => `${API_URL}/predict/${id}/batch/modele.csv`,
};
