/**
 * Types des fichiers du registre des modèles supervisés, générés par `pipelines/build_registry.py`
 * et `pipelines/export_ateliers.py` :
 *
 *   - `api/artifacts/<id>/model_card.json`        → `FicheModele` (servie par l'API) ;
 *   - `api/artifacts/<id>/echantillon_test.json`  → `EchantillonTest` (20 lignes du jeu de test, graine 42) ;
 *   - `web/public/data/modeles/index.json`        → `IndexModeles` (résumé des fiches pour le site).
 *
 * Provenance, conventions des deux adaptateurs et écarts de reproduction : `pipelines/PROVENANCE_MODELES.md`.
 * Ne pas modifier les JSON à la main : relancer `python -m pipelines.build_registry`.
 *
 * Conventions :
 *   - tous les chiffres viennent des fichiers exportés par les notebooks ; `null` = absent des fichiers de
 *     l'équipe (jamais remplacé par une estimation) ;
 *   - les métriques sont indexées par leur libellé d'origine (`"PR-AUC"`, `"Macro-F1"`, `"MAE"`, `"R²"`…) ;
 *     les taux sont des fractions (0-1), pas des pourcentages ;
 *   - une entrée `category` se transmet en TEXTE (`"3"`, pas `3`), y compris l'heure, le jour et le mois ;
 *   - une entrée `number` accepte `null` (valeur inconnue : le modèle l'impute comme dans le notebook).
 */

/** Identifiant d'un modèle : `<dataset>_<task>`. */
export type IdModele = `${Exclude<JeuDeDonnees, "france">}_${TacheModele}` | "france_classification";

export type JeuDeDonnees = "collision" | "casualty" | "driver" | "vehicle" | "chicago" | "metro" | "france";

export type TacheModele = "classification" | "regression";

/** `equipe` = modèle d'origine de l'équipe (avec adaptateur) ; `nouvelle_generation` = notebooks régénérés ; `atelier` = ateliers de cours. */
export type OrigineModele = "equipe" | "nouvelle_generation" | "atelier";

/** Nom d'un adaptateur de `api/app/adapters.py` (clé de `ADAPTERS`). */
export type NomAdaptateur = "chicago_classification" | "metro_regression" | "collision_regression" | "france_classification";

/** Métriques indexées par leur libellé d'origine. */
export type Metriques = Record<string, number>;

/** Cible prédite par le modèle. */
export interface CibleModele {
  /** Nom de la colonne cible dans le notebook. */
  name: string;
  /** Définition en français, telle qu'appliquée dans le notebook. */
  definition: string;
  /** Classe (texte : `"0"`, `"1"`…) → libellé ; `null` en régression. */
  classes: Record<string, string> | null;
  /** Vrai si la cible de régression est un comptage (entier ≥ 0). */
  count: boolean;
  /** Unité de la cible, quand elle est connue (ex. `"véh/h"`). */
  unit?: string;
}

/** Effectifs des jeux ; `validation` vaut `null` quand le notebook n'a pas de jeu de validation. */
export interface TaillesJeux {
  train: number;
  validation: number | null;
  test: number;
}

/** Entrée numérique. Bornes calculées sur le jeu d'entraînement réel du modèle. */
export interface EntreeNombre {
  name: string;
  type: "number";
  /** 1er centile : borne basse conseillée pour un curseur. */
  min: number;
  /** 99e centile : borne haute conseillée pour un curseur. */
  max: number;
  /** Minimum observé. */
  abs_min: number;
  /** Maximum observé. */
  abs_max: number;
  /** Médiane. */
  default: number;
  /** Vrai si toutes les valeurs observées sont entières. */
  integer: boolean;
  /** Unité (ex. `"mph"`, `"°C"`, `"mm"`, `"%"`). */
  unit?: string;
  /** Précision sur le traitement appliqué par le notebook (écrêtage, valeurs invalides…). */
  note?: string;
}

/** Modalité d'une entrée catégorielle. */
export interface ModaliteEntree {
  /** Valeur à transmettre au modèle, toujours en texte. */
  value: string;
  /** Libellé d'origine (anglais pour les codes DfT) ; `null` si aucun libellé connu. */
  label: string | null;
  /** Effectif dans le jeu d'entraînement. */
  count: number;
  /** Fréquence dans le jeu d'entraînement (0-1). */
  freq: number;
  /** Vrai si le notebook regroupe cette modalité avec les modalités rares. */
  rare?: boolean;
}

/** Entrée catégorielle. Une valeur absente de `values` est traitée comme une modalité rare ou inconnue. */
export interface EntreeCategorie {
  name: string;
  type: "category";
  /** Modalité la plus fréquente. */
  default: string;
  values: ModaliteEntree[];
  /** Convention de codage (ex. jour 1 = dimanche) ou regroupement appliqué. */
  note?: string;
}

export type EntreeModele = EntreeNombre | EntreeCategorie;

/** Fichiers du modèle. `model`, `metrics`, `importance` et `sample` sont relatifs à `api/artifacts/<id>/`. */
export interface FichiersModele {
  model: string;
  metrics: string;
  /** Nom du fichier de prédictions du notebook (resté dans les sources, non copié). */
  predictions: string;
  /** `null` : l'équipe n'a pas exporté d'importance des variables pour ce modèle. */
  importance: string | null;
  /** Noms des figures, servies sous `/figures/modeles/<id>/`. */
  figures: string[];
  sample: string;
}

export interface ProvenanceModele {
  /** Notebook qui a produit le modèle. */
  notebook: string;
  generated_by: string;
  /** Version de scikit-learn utilisée à l'entraînement. */
  sklearn: string;
  /** Date de création du modèle, ISO 8601 UTC. */
  created_utc: string;
  seed: number;
  /** Modèles de l'équipe : fichier du modèle d'origine. */
  source_model?: string;
  /** Modèles de l'équipe : ligne du tableau de métriques retenue pour le champion. */
  metrics_row?: string;
  /** Modèles de l'équipe : découpage train/test appliqué par le notebook. */
  split?: string;
}

/** `model_card.json` : contrat d'un modèle (cible, entrées, métriques, fichiers). */
export interface FicheModele {
  id: IdModele;
  dataset: JeuDeDonnees;
  task: TacheModele;
  title: string;
  target: CibleModele;
  /** Nom du modèle retenu par le notebook. */
  champion: string;
  /** Métrique utilisée par le notebook pour choisir le champion. */
  selection_metric: string;
  /** Seuil de décision sur `proba_1` (classification binaire) ; `null` en multiclasse et en régression. */
  decision_threshold: number | null;
  /** Métriques du champion sur le jeu de test. */
  metrics_test: Metriques;
  /** Métriques de la référence sur le jeu de test ; `null` si aucune référence dans les fichiers de l'équipe. */
  baseline_test: Metriques | null;
  sizes: TaillesJeux;
  /** Entrées attendues, dans l'ordre d'affichage. */
  inputs: EntreeModele[];
  /** Variable écartée → raison (fuite d'information, redondance…). */
  excluded_features: Record<string, string>;
  files: FichiersModele;
  provenance: ProvenanceModele;
  /** Adaptateur à appliquer aux entrées avant le modèle ; `null` si le modèle les reçoit telles quelles. */
  adapter: NomAdaptateur | null;
  /** Nom de la référence de `baseline_test` ; `null` si `baseline_test` est `null`. */
  baseline_name: string | null;
}

/** Métadonnées communes aux fichiers générés. */
export interface MetaModeles {
  /** Date de génération, ISO 8601 UTC. */
  genere_le: string;
  source: string;
  script: string;
}

/** Métrique mise en avant : PR-AUC (classification binaire), Macro-F1 (3 classes), MAE (régression). */
export interface MetriquePrincipale {
  nom: string;
  valeur: number;
  /** Valeur de la référence pour la même métrique ; `null` si aucune référence. */
  baseline: number | null;
  /** Nom ou origine de la référence ; `null` si aucune référence. */
  baseline_source: string | null;
}

/** Résumé d'un modèle dans `modeles/index.json`. */
export interface ResumeModele {
  id: IdModele;
  dataset: JeuDeDonnees;
  task: TacheModele;
  title: string;
  champion: string;
  selection_metric: string;
  metrique_principale: MetriquePrincipale;
  metrics_test: Metriques;
  baseline_test: Metriques | null;
  /** Nombre d'entrées de la fiche. */
  n_inputs: number;
  decision_threshold: number | null;
  origin: OrigineModele;
  target: CibleModele;
  sizes: TaillesJeux;
  /** Noms des figures, servies sous `/figures/modeles/<id>/`. */
  figures: string[];
}

/** `web/public/data/modeles/index.json`. */
export interface IndexModeles {
  meta: MetaModeles;
  /** Ordre : collision, casualty, driver, vehicle, chicago, metro (classification puis régression), puis france. */
  modeles: ResumeModele[];
}

/** Valeur d'une entrée : texte pour une catégorie, nombre ou `null` (inconnu) pour un nombre. */
export type ValeurEntree = string | number | null;

/** Prédiction attendue en classification : `proba_<classe>` pour chaque classe exportée par le notebook. */
export interface AttenduClassification {
  /** Classe prédite (binaire : `proba_1 >= decision_threshold` ; 3 classes : probabilité maximale). */
  y_pred: number;
  /** Absente pour `chicago_classification`, dont le notebook n'exporte que `proba_1`. */
  proba_0?: number;
  proba_1: number;
  /** Présente pour `metro_classification` (3 classes). */
  proba_2?: number;
}

/** Prédiction attendue en régression, dans l'unité de la cible. */
export interface AttenduRegression {
  y_pred: number;
}

/** Ligne du jeu de test avec la prédiction enregistrée par le notebook. */
export interface LigneEchantillon<A = AttenduClassification | AttenduRegression> {
  /** Position de la ligne dans le fichier de prédictions du notebook. */
  ligne: number;
  /** Entrée → valeur, pour toutes les entrées de `colonnes_entree`. */
  inputs: Record<string, ValeurEntree>;
  attendu: A;
  /** Valeur réelle de la cible. */
  reel: number;
  /** Entrées de la ligne hors de la fiche : nombre `null` ou hors bornes, catégorie absente de `values`. */
  hors_fiche: string[];
}

/** `echantillon_test.json` : lignes reproduites à 1e-6 par `pipelines/tests/test_registry.py`. */
export interface EchantillonTest<A = AttenduClassification | AttenduRegression> {
  meta: MetaModeles;
  id: IdModele;
  /** Graine du tirage des lignes. */
  graine: number;
  colonnes_entree: string[];
  /** Clés de `attendu`, dans l'ordre. */
  colonnes_prediction: string[];
  lignes: LigneEchantillon<A>[];
}
