/**
 * Types des fichiers `web/public/data/3d/*.json`, générés par `pipelines/build_3d.py`.
 * Ne pas modifier les JSON à la main : relancer `python -m pipelines.build_3d`.
 *
 * `null` = valeur inconnue ou case sans observation (jamais remplacée par une estimation).
 */

export interface Emprise {
  lon_min: number;
  lon_max: number;
  lat_min: number;
  lat_max: number;
}

interface MetaCommune {
  /** Date de génération, ISO 8601 UTC. */
  genere_le: string;
  script: string;
  /** Fichier source, sous forme portable (`DATA_DW/…`, `ML_NEW/…`). */
  source: string;
  licence: string;
}

// ---------------------------------------------------------------------------
// uk_cells.json — collisions du Royaume-Uni par cellule et par année
// ---------------------------------------------------------------------------

export interface UkTotalAnnee {
  annee: number;
  /** Collisions géolocalisées de l'année (= somme de la colonne `c<annee>` des cellules). */
  collisions: number;
  /** Collisions mortelles ou graves géolocalisées (= somme de la colonne `k<annee>`). */
  ksi: number;
  /** Collisions de l'année exclues faute de coordonnées valides. */
  sans_coordonnees: number;
  taux_ksi_pct: number | null;
}

export interface UkCelluleResume {
  rang: number;
  /** Centre de la cellule. */
  lon: number;
  lat: number;
  /** Total sur toutes les années. */
  collisions: number;
  ksi: number;
  taux_ksi_pct: number | null;
  /** District ONS (`local_authority_ons_district`) le plus fréquent dans la cellule. */
  zone_code: string | null;
  zone_libelle: string | null;
}

export interface UkZoneResume {
  rang: number;
  zone_code: string | null;
  zone_libelle: string | null;
  collisions: number;
  ksi: number;
  taux_ksi_pct: number | null;
}

export interface UkCellsMeta extends MetaCommune {
  sources: string[];
  /** Description de la grille (régulière, en degrés WGS84). */
  grille: string;
  /** Pas retenu, en km (peut dépasser `pas_configure_km` si le fichier était trop lourd). */
  pas_km: number;
  pas_lat_deg: number;
  pas_lon_deg: number;
  pas_configure_km: number;
  definition_ksi: string;
  /** Emprise hors de laquelle une coordonnée est considérée invalide. */
  emprise_valide: Emprise;
  annees: number[];
  n_cellules: number;
  n_collisions: number;
  n_ksi: number;
  taux_ksi_pct: number | null;
  n_sans_coordonnees: number;
  /** Maximum d'une cellule sur une seule année (échelle des hauteurs en lecture annuelle). */
  max_collisions_cellule_annee: number;
  /** Maximum d'une cellule toutes années confondues. */
  max_collisions_cellule: number;
  totaux_par_annee: UkTotalAnnee[];
  resume: {
    /** 10 cellules les plus accidentogènes, toutes années confondues. */
    top_cellules: UkCelluleResume[];
    /** 10 districts ONS comptant le plus de collisions. */
    top_zones: UkZoneResume[];
  };
}

/**
 * Ligne d'une cellule, dans l'ordre de `colonnes` :
 * `[lon, lat, zone, c<a1>, k<a1>, c<a2>, k<a2>, …]`
 *   - `lon`, `lat` : centre de la cellule (4 décimales) ;
 *   - `zone` : index dans `zones` du district dominant (−1 si inconnu) ;
 *   - `c<annee>` : collisions de l'année ; `k<annee>` : dont mortelles ou graves.
 */
export type UkCellule = number[];

export interface UkCells {
  meta: UkCellsMeta;
  /** Noms des colonnes de `cellules` : `"lon"`, `"lat"`, `"zone"`, puis `"c2019"`, `"k2019"`… */
  colonnes: string[];
  /** Districts ONS référencés par la colonne `zone` : `[code, libellé | null]`. */
  zones: Array<[string, string | null]>;
  cellules: UkCellule[];
}

// ---------------------------------------------------------------------------
// chicago_points.json — points de test du modèle de classification de l'équipe
// ---------------------------------------------------------------------------

/** Matrice de confusion ; classe positive = accident avec blessé. */
export interface MatriceConfusion {
  /** Vrais positifs. */
  vp: number;
  /** Faux positifs. */
  fp: number;
  /** Vrais négatifs. */
  vn: number;
  /** Faux négatifs. */
  fn: number;
}

export interface ChicagoPointsMeta extends MetaCommune {
  modele: string;
  cible: string;
  /** Lignes du fichier de prédictions de test. */
  n_lignes: number;
  /** Lignes exportées dans `points` (coordonnées valides). */
  n_points: number;
  n_sans_coordonnees: number;
  n_coordonnees_hors_emprise: number;
  emprise_valide: Emprise;
  /** Vrai si `points` est un échantillon aléatoire (les matrices restent calculées sur toutes les lignes). */
  echantillon: boolean;
  graine: number | null;
  /** Seuil de décision déduit des colonnes ; `null` s'il ne sépare pas les classes prédites. */
  seuil: number | null;
  verification_seuil: {
    seuil: number | null;
    proba_max_predit_0: number | null;
    proba_min_predit_1: number | null;
    regle: string;
    lignes_conformes: number;
    /** Vrai si `predit == (proba >= seuil)` sur toutes les lignes du fichier (probabilités non arrondies). */
    regle_verifiee: boolean;
  };
  note_proba: string;
  positif: string;
  /** Sur TOUTES les lignes du fichier (`n_lignes`). */
  matrice_confusion: MatriceConfusion;
  /** Dérivées de `matrice_confusion` (fractions 0-1, 4 décimales). */
  metriques: {
    exactitude: number | null;
    precision: number | null;
    rappel: number | null;
    f1: number | null;
  };
  /** Sur les seuls points exportés (`n_points`). */
  matrice_confusion_points: MatriceConfusion;
  emprise_points: Emprise;
}

/**
 * Point, dans l'ordre de `colonnes` : `[lon, lat, vrai, predit, proba]`
 *   - `lon`, `lat` : 5 décimales ;
 *   - `vrai`, `predit` : 0 ou 1 (1 = accident avec blessé) ;
 *   - `proba` : probabilité prédite de la classe 1, arrondie à 3 décimales (utiliser `predit`, pas `proba >= seuil`).
 */
export type ChicagoPoint = [lon: number, lat: number, vrai: 0 | 1, predit: 0 | 1, proba: number];

export interface ChicagoPoints {
  meta: ChicagoPointsMeta;
  colonnes: ["lon", "lat", "vrai", "predit", "proba"];
  points: ChicagoPoint[];
}

// ---------------------------------------------------------------------------
// metro_surface.json — volume moyen de trafic par jour de semaine × heure
// ---------------------------------------------------------------------------

export interface MetroPointe {
  /** Heure (0-23) du volume moyen maximal dans la plage. */
  heure: number;
  /** Volume moyen à cette heure, en véhicules par heure. */
  volume: number;
}

export interface MetroPointesJour {
  /** 0 = lundi … 6 = dimanche. */
  jour: number;
  /** `null` si aucune observation dans la plage. */
  matin: MetroPointe | null;
  soir: MetroPointe | null;
}

export interface MetroSurface {
  n_observations: number;
  /** Nombre de cases (sur 168) sans observation. */
  cases_sans_observation: number;
  /** Moyenne de toutes les observations de la surface. */
  volume_moyen: number | null;
  /** Plus petite et plus grande moyenne de case. */
  volume_min: number | null;
  volume_max: number | null;
  /** `volume[jour][heure]` : volume moyen (véhicules/heure, 1 décimale) ; `null` = aucune observation. */
  volume: Array<Array<number | null>>;
  /** `n[jour][heure]` : nombre d'observations de la case. */
  n: number[][];
  /** Une entrée par jour (0-6). */
  pointes: MetroPointesJour[];
}

export interface MetroSurfaceMeta extends MetaCommune {
  mesure: string;
  unite: string;
  orientation: string;
  convention_jours: string;
  n_observations: number;
  heures_distinctes: number;
  /** Horodatages `AAAA-MM-JJ HH:MM:SS`. */
  periode: { debut: string; fin: string };
  jours_incoherents_avec_la_date: number;
  heures_incoherentes_avec_la_date: number;
  libelles_meteo: string;
  plages_pointe: {
    /** `[heure de début, heure de fin]`, bornes incluses. */
    matin: [number, number];
    soir: [number, number];
    regle: string;
  };
}

export interface MetroJour {
  /** 0 = lundi … 6 = dimanche. */
  index: number;
  libelle: string;
  libelle_court: string;
}

export interface MetroMeteo {
  /** Toujours `"weather_main"` : clé de `libelles_fr.json → variables`. */
  champ: "weather_main";
  /** Valeur d'origine (`"Clouds"`, `"Clear"`…) ; libellé français dans `libelles_fr.json`. */
  code: string;
  /** Nombre d'observations avec cette météo. */
  n: number;
}

export interface MetroSurfaceFichier {
  meta: MetroSurfaceMeta;
  /** 0 → 23. */
  heures: number[];
  jours: MetroJour[];
  /** Triées par nombre d'observations décroissant. */
  meteos: MetroMeteo[];
  global: MetroSurface;
  /** Clé = `MetroMeteo.code`. */
  par_meteo: Record<string, MetroSurface>;
}
