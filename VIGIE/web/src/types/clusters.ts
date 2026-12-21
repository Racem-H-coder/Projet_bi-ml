/**
 * Types de `web/public/data/clusters/<dataset>.json` et `web/public/data/clusters/index.json`,
 * générés par `pipelines/export_clusters.py` (ne pas modifier les JSON à la main : relancer le script).
 * Provenance détaillée de chaque chiffre : `pipelines/PROVENANCE.md`.
 *
 * Conventions :
 *   - `null` = valeur non calculée par l'équipe (jamais remplacée par une estimation) ;
 *   - les champs `*_pct` sont des pourcentages (0-100), jamais des fractions ;
 *   - l'étiquette `-1` désigne le bruit de DBSCAN (points hors cluster) ;
 *   - `metriques` ne contient que des chiffres issus des notebooks ou de leurs exports ; `metriques_pipeline`
 *     (indices recalculés après coup par le pipeline) doit être présenté comme un complément, à part.
 */

export type DatasetCluster = "collision" | "vehicle" | "driver" | "casualty" | "chicago" | "metro";

export type AlgoCluster = "kmeans" | "dbscan" | "gmm";

/** Origine des chiffres d'un couple dataset × algorithme. */
export type ProvenanceCluster = "export d'origine" | "ré-exécution sur copie" | "sorties enregistrées du notebook";

/** Valeur d'une cellule de CSV d'origine (clés conservées telles quelles). */
export type ValeurCsv = number | string | boolean | null;

export interface MetaClusters {
  /** Date ISO 8601 (UTC) de génération. */
  genere_le: string;
  script: "pipelines/export_clusters.py";
  /** Chemins relatifs des sources (`ML_ALL/…`, `ML_NEW/…` ou chemin dans le projet). */
  sources: string[];
}

/** Cible du dataset : jamais utilisée pour former les clusters, décrite après coup. */
export interface CibleCluster {
  /** Nom de la colonne cible. */
  nom: string;
  libelle: string;
  /** `taux` : part de lignes positives par cluster ; `moyenne` : moyenne de la cible par cluster. */
  nature: "taux" | "moyenne";
  unite: string;
}

export interface MetriquesCluster {
  silhouette: number | null;
  davies_bouldin: number | null;
  calinski_harabasz: number | null;
  /** Nombre de clusters, bruit exclu. */
  n_clusters: number | null;
  /** Part des lignes classées en bruit (DBSCAN) ; 0 pour K-Means et GMM. */
  bruit_pct: number | null;
  /** 100 − bruit_pct. */
  couverture_pct: number | null;
  n_bruit: number | null;
  /** Part du plus grand cluster parmi les lignes classées. */
  part_plus_grand_cluster_pct: number | null;
  /** Inertie intra-classe (K-Means). */
  inertie: number | null;
  /** Indice de Rand ajusté entre deux initialisations (K-Means exportés). */
  stabilite_ari: number | null;
  /** k du coude détecté par KneeLocator (K-Means UK), `null` si aucun coude net. */
  coude_kneelocator?: number | null;
  /** BIC et AIC au nombre de composantes retenu (GMM ré-exécutés). */
  bic?: number | null;
  aic?: number | null;
  /** Probabilité maximale d'appartenance, en moyenne (GMM ré-exécutés). */
  proba_max_moyenne?: number | null;
}

/** Indices de qualité calculés par le pipeline quand le notebook n'en calcule pas. */
export interface MetriquesPipeline {
  silhouette: number;
  davies_bouldin: number;
  calinski_harabasz: number;
  origine: string;
  note: string;
}

export interface ProfilCluster {
  /** Identifiant du cluster ; -1 = bruit. */
  cluster: number;
  /** Nombre de lignes de l'échantillon clusterisé. */
  taille: number;
  part_pct: number;
  /** Valeurs du profil, clés d'origine ; libellés français dans `AlgorithmeCluster.libelles_variables`. */
  valeurs: Record<string, number | string | null>;
  /** Part de lignes positives pour la cible (si `cible.nature === "taux"`). */
  taux_cible_pct: number | null;
  /** Moyenne de la cible (si `cible.nature === "moyenne"`). */
  moyenne_cible: number | null;
  /** D'où vient le chiffre de la cible : export, tableau croisé du notebook ou calcul du pipeline. */
  cible_origine: string | null;
  /** Phrase métier construite uniquement à partir des valeurs du profil. */
  resume_fr: string;
}

/** Un point du nuage : [pc1, pc2, pc3, cluster]. */
export type PointCluster = [number, number, number, number];

export interface NuagePoints {
  /** Nombre de points exportés (≤ 5 000). */
  n: number;
  /** Nombre de lignes de l'échantillon dont ils sont tirés. */
  n_source: number;
  colonnes: ["pc1", "pc2", "pc3", "cluster"];
  valeurs: PointCluster[];
  /** Variance expliquée par PC1, PC2 et PC3 ; `null` si l'équipe ne l'a pas exportée. */
  variance_expliquee_pct: [number, number, number] | null;
  source: string;
  note: string;
}

export interface FigureCluster {
  /** Chemin public, ex. `/figures/chicago/kmeans/kmeans_coude_silhouette.png`. */
  fichier: string;
  titre: string;
  source: string;
  note?: string;
}

export interface ReexecutionCluster {
  duree_s: number;
  scikit_learn: string;
  cellules_comparees: number | null;
  /** Cellules dont la sortie texte diffère de la sortie enregistrée (bruit numérique mesuré). */
  ecarts_sorties_texte: { cellule: number; ecart_numerique_max: number | null }[];
}

export interface AlgorithmeCluster {
  disponible: boolean;
  provenance: ProvenanceCluster;
  sources: string[];
  /** Variables fournies à l'algorithme. */
  variables: string[];
  /** Espace dans lequel le clustering est ajusté (pré-traitement, taille d'échantillon). */
  espace: string | null;
  /** Nombre de lignes clusterisées. */
  n_echantillon: number | null;
  portee_etiquettes: string | null;
  /** Hyperparamètres (`get_params()`), avec l'alias `k` pour K-Means et GMM. */
  parametres: Record<string, number | string | boolean | null>;
  metriques: MetriquesCluster;
  metriques_pipeline: MetriquesPipeline | null;
  /** Lignes du fichier de recherche (`*_search.csv`), clés d'origine conservées ; vide s'il n'y en a pas. */
  recherche: Record<string, ValeurCsv>[];
  /** Libellé français de chaque clé de `profils[].valeurs`. */
  libelles_variables: Record<string, string>;
  profils: ProfilCluster[];
  /** `null` seulement en repli « sorties enregistrées du notebook » (pas d'étiquettes par ligne). */
  points: NuagePoints | null;
  figures: FigureCluster[];
  notes: string[];
  reexecution?: ReexecutionCluster;
  /** Écart entre l'export et la version actuelle du notebook (K-Means vehicle). */
  avertissement?: string;
  notebook_actuel?: {
    source: string;
    cellule: number | null;
    k: number | null;
    tailles: number[];
    n_variables: number;
  };
}

export interface CitationCluster {
  source: string;
  /** Indice de la cellule du notebook ; `null` si la source est un fichier JSON. */
  cellule: number | null;
  texte: string;
}

export interface JustificationDetail {
  origine: string;
  /** Règle de sélection appliquée par le pipeline (les notebooks ne désignent pas de vainqueur). */
  regle: string;
  scores_silhouette_x_couverture: Partial<Record<AlgoCluster, number>> | null;
  /** Algorithmes écartés et raison. */
  ecartes: Partial<Record<AlgoCluster, string>> | null;
  citations: CitationCluster[];
}

/** `web/public/data/clusters/<dataset>.json` */
export interface ClustersDataset {
  meta: MetaClusters;
  dataset: DatasetCluster;
  titre: string;
  /** Nombre de lignes du jeu de données préparé. */
  n_lignes: number;
  /** Variables de l'algorithme retenu. */
  variables: string[];
  /** Variables d'origine avant encodage (Chicago, Metro) ; `null` sinon. */
  variables_brutes: string[] | null;
  cible: CibleCluster;
  rappel_cible: string;
  algo_retenu: AlgoCluster;
  justification: string;
  justification_detail: JustificationDetail;
  /** `true` si les trois algorithmes partagent exactement les mêmes points, dans le même ordre. */
  nuage_commun: boolean;
  algorithmes: Record<AlgoCluster, AlgorithmeCluster>;
}

export interface ProfilMarquant {
  cluster: number;
  taille: number;
  part_pct: number;
  resume_fr: string;
}

export interface ComparaisonAlgo {
  provenance: ProvenanceCluster;
  n_clusters: number | null;
  silhouette: number | null;
  couverture_pct: number | null;
  bruit_pct: number | null;
}

export interface ClustersIndexEntree {
  dataset: DatasetCluster;
  titre: string;
  n_lignes: number;
  n_echantillon: number | null;
  cible: CibleCluster;
  algo_retenu: AlgoCluster;
  provenance: ProvenanceCluster;
  n_clusters: number | null;
  /** Métriques de l'algorithme retenu. */
  metriques: MetriquesCluster;
  metriques_pipeline: MetriquesPipeline | null;
  algos_disponibles: AlgoCluster[];
  comparaison: Partial<Record<AlgoCluster, ComparaisonAlgo>>;
  /** Cluster (hors bruit, ≥ 1 % des lignes) dont la cible s'écarte le plus de la moyenne. */
  profil_marquant: ProfilMarquant | null;
  /** Chemin public du JSON détaillé. */
  fichier: string;
  taille_octets: number;
}

/** `web/public/data/clusters/index.json` */
export interface ClustersIndex {
  meta: MetaClusters;
  rappel_cible: string;
  regle_selection: string;
  datasets: ClustersIndexEntree[];
}
