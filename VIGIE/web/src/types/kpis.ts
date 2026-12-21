/**
 * Types de `web/public/data/kpis_uk.json`, généré par `pipelines/build_kpis.py`.
 *
 * Les KPI appliquent les définitions des mesures DAX du rapport Power BI aux fichiers DfT complets
 * (collision, vehicle, casualty). Vérification et écarts avec le rapport : `docs/KPI_VERIFICATION.md`.
 * Ne pas modifier le JSON à la main : relancer `python -m pipelines.build_kpis`.
 *
 * Conventions :
 *   - les champs `*_pct` sont des pourcentages (0-100, 2 décimales), jamais des fractions ;
 *   - `null` = valeur inconnue ou non calculable (jamais remplacée par une estimation) ;
 *   - les libellés `libelle` des axes codés sont ceux de `CODES_DFT.csv` (anglais) ; la traduction française
 *     se lit dans `web/src/i18n/libelles_fr.json` → `variables[champ][String(code)].fr`.
 */

/** Champs d'une année comparés à l'année précédente. */
export type ChampVariation =
  | "collisions"
  | "ksi"
  | "taux_ksi_pct"
  | "victimes"
  | "vehicules"
  | "moy_vehicules"
  | "max_vehicules"
  | "moy_victimes"
  | "max_victimes"
  | "cout_societal_gbp"
  | "part_conductrices_pct"
  | "taux_ksi_jeunes_pct";

/** Écart à l'année précédente. */
export interface Variation {
  /** Valeur de l'année précédente. */
  precedente: number | null;
  /** Différence absolue (en points de pourcentage pour les champs `*_pct`). */
  ecart: number | null;
  /** Variation relative en %. */
  ecart_pct: number | null;
}

/** KPI d'une année (définitions : `meta.definitions`). */
export interface KpiAnnee {
  annee: number;
  /** `Nombre_Collisions`. */
  collisions: number;
  /** `Total_Accidents_Graves_KSI` : collisions mortelles ou graves. */
  ksi: number;
  /** `Taux_Gravite_KSI_Pct`, en %. */
  taux_ksi_pct: number | null;
  mortelles: number;
  graves: number;
  legeres: number;
  /** `Total_Victimes`. */
  victimes: number;
  /** `Total_Vehicules`. */
  vehicules: number;
  /** `Moyenne_Vehicules_Par_Collision`. */
  moy_vehicules: number | null;
  /** `Max_Vehicules_Par_Collision`. */
  max_vehicules: number;
  /** `Moyenne_Victimes_Par_Collision`. */
  moy_victimes: number | null;
  /** `Max_Victimes_Par_Collision`. */
  max_victimes: number;
  /** `Cout_Societal_Total` en livres sterling (coûts unitaires du projet, voir `meta.couts_unitaires_gbp`). */
  cout_societal_gbp: number | null;
  cout_moyen_par_collision_gbp: number | null;
  /** Collisions dont le conducteur de référence est une femme. */
  collisions_conductrices: number;
  /** `Part_Conductrices`, en % de toutes les collisions. */
  part_conductrices_pct: number | null;
  /** Même numérateur, rapporté aux seules collisions dont le sexe du conducteur de référence est connu. */
  part_conductrices_sexe_connu_pct: number | null;
  /** Collisions dont le conducteur de référence a 16 à 24 ans. */
  collisions_jeunes_conducteurs: number;
  ksi_jeunes_conducteurs: number;
  /** `Taux KSI Jeunes Conducteurs`, en %. */
  taux_ksi_jeunes_pct: number | null;
  /** Vrai si l'année est aussi présente dans le modèle du rapport Power BI. */
  dans_rapport_pbi: boolean;
  /** `null` pour la première année de la période. */
  variations: Record<ChampVariation, Variation> | null;
}

/** Cibles du rapport (constantes DAX `Cible_*` et `Objectif KSI Conducteurs`), indépendantes du filtre d'année. */
export interface KpiCibles {
  collisions: number | null;
  ksi: number | null;
  taux_ksi_pct: number | null;
  vehicules: number | null;
  moy_vehicules: number | null;
  max_vehicules: number | null;
  taux_ksi_jeunes_pct: number | null;
  /** Cible annuelle de coût sociétal (`Cible_Cout_Societal` = nombre de mois × cette valeur / 12). */
  cout_societal_annuel_gbp: number | null;
}

/** Série de 24 valeurs, index = heure (0-23). */
export interface SerieHoraire {
  /** Toute la période (`meta.periode`). */
  periode: number[];
  /** Dernière année de la période. */
  derniere_annee: number[];
}

/** Mesures d'une modalité sur une fenêtre de temps. */
export interface MesuresAxeBase {
  collisions: number;
  ksi: number;
  /** KSI / collisions de la modalité, en %. */
  taux_ksi_pct: number | null;
  /** Part de la modalité dans les collisions de la fenêtre, en %. */
  part_pct: number | null;
}

/** Mesures d'une modalité : toute la période, plus la dernière année. */
export interface MesuresAxe extends MesuresAxeBase {
  derniere_annee: MesuresAxeBase;
}

/** Modalité portée par un code DfT. */
export interface ElementCode {
  /** Champ DfT (`road_type`, `collision_severity`…) : clé de `libelles_fr.json → variables`. */
  champ: string;
  code: number | null;
  /** Clé `champ|code`, identique à la colonne `cle` de `CODES_DFT.csv`. */
  cle: string | null;
  /** Libellé d'origine de `CODES_DFT.csv`. */
  libelle: string | null;
  /** Libellé affiché par le rapport Power BI quand il vient d'une colonne calculée (gravité), sinon `null`. */
  libelle_rapport: string | null;
}

export type KpiAxeCode = ElementCode & MesuresAxe;

/** Modalité définie par une colonne calculée du rapport (tranches) ; libellé français du rapport. */
export interface KpiAxeTranche extends MesuresAxe {
  code: string;
  libelle: string;
}

interface Journalier {
  /** Nombre de jours calendaires observés. */
  jours: number;
  collisions_par_jour: number | null;
}

/** Saisonnalité : un élément par mois (1-12). */
export interface KpiMois extends MesuresAxeBase, Journalier {
  mois: number;
  /** Nom du mois en français. */
  libelle: string;
  derniere_annee: MesuresAxeBase & Journalier;
}

/** Jour de la semaine (code DfT : 1 = dimanche … 7 = samedi), ordonné du lundi au dimanche. */
export interface KpiJourSemaine extends ElementCode, MesuresAxeBase, Journalier {
  derniere_annee: MesuresAxeBase & Journalier;
}

interface MesuresVehicules {
  /** Véhicules impliqués de ce type (tous véhicules, pas seulement celui de référence). */
  vehicules: number;
  part_vehicules_pct: number | null;
}

/** Type de véhicule : `collisions` = collisions dont le véhicule de référence est de ce type. */
export interface KpiTypeVehicule extends ElementCode, MesuresAxeBase, MesuresVehicules {
  derniere_annee: MesuresAxeBase & MesuresVehicules;
}

/** Cumul des types de véhicule hors du top 10. */
export interface KpiAutresTypesVehicule extends MesuresAxeBase, MesuresVehicules {
  n_types: number;
  derniere_annee: MesuresAxeBase & MesuresVehicules;
}

/** Contrôles de cohérence interne des fichiers DfT sur la période. */
export interface KpiControles {
  collisions: number;
  collision_index_uniques: boolean;
  gravite_invalide: number;
  date_invalide: number;
  date_hors_annee: number;
  jour_semaine_incoherent_avec_date: number;
  heure_invalide: number;
  collisions_sans_vehicule: number;
  collisions_sans_vehicule_reference_1: number;
  /** AAAA-MM-JJ. */
  date_min: string;
  date_max: string;
  somme_number_of_casualties: number;
  lignes_csv_casualty: number;
  somme_number_of_vehicles: number;
  lignes_csv_vehicle: number;
  cle_vehicule_unique: boolean;
}

export interface KpisMeta {
  /** Date de génération, ISO 8601 UTC. */
  genere_le: string;
  script: string;
  source: string;
  /** Fichiers sources, sous forme portable (`DATA_DW/…`, `PBIX/…`). */
  sources: string[];
  licence: string;
  periode: { debut: number; fin: number };
  derniere_annee_complete: boolean;
  /** Années présentes dans le modèle du rapport Power BI. */
  annees_rapport_pbi: number[];
  /** Vrai si les expressions DAX ont été lues dans le `.pbix`. */
  dax_extrait: boolean;
  /** Coûts unitaires par gravité lus dans le modèle Power BI (paramètres du projet, pas un barème DfT). */
  couts_unitaires_gbp: { mortel: number; grave: number; leger: number } | null;
  libelles: string;
  /** Mesure ou champ → définition appliquée. */
  definitions: Record<string, string>;
  controles: KpiControles;
  /** Chemin du document de vérification. */
  verification: string;
}

/** Mesures du rapport Power BI telles que son modèle les calcule (pour comparaison). */
export interface MesuresRapport {
  collisions: number | null;
  ksi: number | null;
  taux_ksi_pct: number | null;
  victimes: number | null;
  vehicules: number | null;
  moy_vehicules: number | null;
  max_vehicules: number | null;
  moy_victimes: number | null;
  max_victimes: number | null;
  cout_societal_gbp: number | null;
  part_conductrices_pct: number | null;
  taux_ksi_jeunes_pct: number | null;
}

/**
 * Valeurs affichées par les visuels du rapport Power BI. Elles viennent de la table de faits du Data Warehouse
 * et ne sont PAS égales aux KPI du site (fichiers DfT complets) : voir `avertissement`.
 */
export interface RapportPowerBi {
  source: string;
  table_faits: string;
  lignes_faits: number;
  /** Dates AAAA-MM-JJ de la dimension temps du modèle. */
  periode: { debut: string; fin: string };
  avertissement: string;
  annees: Array<{ annee: number } & MesuresRapport>;
  toutes_annees: MesuresRapport;
}

export interface KpisUk {
  meta: KpisMeta;
  /** Une entrée par année, ordre croissant. */
  annees: KpiAnnee[];
  /** Copie de la dernière entrée de `annees` (avec ses variations N-1). */
  derniere_annee: KpiAnnee;
  cibles: KpiCibles;
  collisions_par_heure: SerieHoraire;
  ksi_par_heure: SerieHoraire;
  /** 12 éléments, janvier → décembre. */
  par_mois: KpiMois[];
  /** 7 éléments, lundi → dimanche. */
  par_jour_semaine: KpiJourSemaine[];
  par_gravite: KpiAxeCode[];
  par_type_route: KpiAxeCode[];
  /** Top 10 par nombre de collisions (véhicule de référence). */
  par_type_vehicule: KpiTypeVehicule[];
  autres_types_vehicule: KpiAutresTypesVehicule;
  /** Tranches `Tranche_Age_Conducteur` du rapport (conducteur de référence). */
  par_tranche_age_conducteur: KpiAxeTranche[];
  par_sexe_conducteur: KpiAxeCode[];
  /** Tranches `Categorie_Nombre_Vehicules` du rapport. */
  par_nb_vehicules: KpiAxeTranche[];
  /** Tranches `Tranche_Nombre_Victimes` du rapport. */
  par_nb_victimes: KpiAxeTranche[];
  /** `null` si le modèle du rapport n'a pas pu être lu. */
  rapport_power_bi: RapportPowerBi | null;
}
