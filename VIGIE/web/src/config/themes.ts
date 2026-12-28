/**
 * Les cinq thèmes du site : une page par thème, qui réunit le tableau de bord, les chiffres à retenir,
 * les questions de prédiction et les clusters. Ce fichier est la seule source des adresses :
 * menu, accueil, plan du site, redirections (`next.config.ts`) et liens du copilote s'y réfèrent.
 *
 * Aucun import d'exécution ici : `next.config.ts` charge ce module directement.
 */
import type { NomPicto } from "../components/ui/WarningLight";
import type { DatasetCluster } from "../types/clusters";
import type { IdModele } from "../types/modeles";

export type SlugTheme = "collisions" | "vehicules" | "conducteurs" | "victimes" | "trafic-et-villes";

export interface Theme {
  slug: SlugTheme;
  href: `/${SlugTheme}`;
  titre: string;
  /** Une phrase, affichée sous le titre de la page. */
  intro: string;
  /** Quelques mots, pour le menu et les cartes de l'accueil. */
  description: string;
  picto: NomPicto;
  /** Page du rapport Power BI (`slug` de `powerbi.ts`) ; `null` = visualisations du site à la place. */
  tableau: "collision" | "vehicule" | "conducteur" | "victimes" | null;
  /** Questions de prédiction du thème (identifiants des modèles). */
  questions: IdModele[];
  /** Jeux de données de clustering rattachés au thème. */
  clusters: { dataset: DatasetCluster; label: string }[];
}

export const THEMES: Theme[] = [
  {
    slug: "collisions",
    href: "/collisions",
    titre: "Collisions",
    intro: "Quand et où les collisions arrivent au Royaume-Uni, et ce qui les rend graves.",
    description: "Quand, où, et avec quelle gravité",
    picto: "jonction",
    tableau: "collision",
    questions: ["collision_regression", "collision_classification"],
    clusters: [{ dataset: "collision", label: "Clusters des collisions" }],
  },
  {
    slug: "vehicules",
    href: "/vehicules",
    titre: "Véhicules",
    intro: "Quels véhicules sont impliqués dans les accidents, et dans quelles situations ils quittent la route.",
    description: "Les véhicules impliqués",
    picto: "vehicule",
    tableau: "vehicule",
    questions: ["vehicle_classification", "vehicle_regression"],
    clusters: [{ dataset: "vehicle", label: "Clusters des véhicules" }],
  },
  {
    slug: "conducteurs",
    href: "/conducteurs",
    titre: "Conducteurs",
    intro: "Qui conduit au moment de l’accident : l’âge, le véhicule et le motif du trajet.",
    description: "L’âge et le profil de ceux qui conduisent",
    picto: "conducteur",
    tableau: "conducteur",
    questions: ["driver_classification", "driver_regression"],
    clusters: [{ dataset: "driver", label: "Clusters des conducteurs" }],
  },
  {
    slug: "victimes",
    href: "/victimes",
    titre: "Victimes",
    intro: "Qui est touché dans un accident et avec quelle gravité, au Royaume-Uni et en France.",
    description: "Qui est touché, et avec quelle gravité",
    picto: "victime",
    tableau: "victimes",
    questions: ["france_classification", "casualty_classification", "casualty_regression"],
    clusters: [{ dataset: "casualty", label: "Clusters des victimes" }],
  },
  {
    slug: "trafic-et-villes",
    href: "/trafic-et-villes",
    titre: "Trafic et villes",
    intro: "Les accidents de Chicago, rue par rue, et le trafic de l’autoroute I-94, heure par heure.",
    description: "Chicago et l’autoroute I-94",
    picto: "trafic",
    tableau: null,
    questions: ["metro_regression", "metro_classification", "chicago_classification", "chicago_regression"],
    clusters: [
      { dataset: "chicago", label: "Clusters de Chicago" },
      { dataset: "metro", label: "Clusters du trafic" },
    ],
  },
];

export function themeParSlug(slug: string): Theme | undefined {
  return THEMES.find((t) => t.slug === slug);
}

/** Thème qui porte une question de prédiction. Chaque modèle appartient à un thème et un seul. */
export function themeDeModele(id: IdModele): Theme {
  const t = THEMES.find((x) => x.questions.includes(id));
  if (!t) throw new Error(`Modèle sans thème : ${id}`);
  return t;
}

export function themeDeClusters(dataset: string): Theme | undefined {
  return THEMES.find((t) => t.clusters.some((c) => c.dataset === dataset));
}

/* ------------------------------------------------------------------ adresses */

/** Paramètre d'URL qui désigne la question ouverte sur une page de thème : `/collisions?question=collision_regression`. */
export const PARAM_QUESTION = "question";
/** Ancre de la partie « Prédire » d'une page de thème. */
export const ANCRE_PREDIRE = "predire";
/** Ancres de l'accueil. */
export const ANCRE_THEMES = "themes";
export const ANCRE_VUE_ENSEMBLE = "vue-d-ensemble";
/** Paramètre d'URL de la page « Trafic et villes » : visualisation affichée en premier. */
export const PARAM_VUE = "vue";
export const VUES_TRAFIC = ["chicago", "metro"] as const;
export type VueTrafic = (typeof VUES_TRAFIC)[number];

export const CHEMIN_ACCUEIL_THEMES = `/#${ANCRE_THEMES}`;
export const CHEMIN_VUE_ENSEMBLE = `/#${ANCRE_VUE_ENSEMBLE}`;
export const CHEMIN_CARTE_UK = "/collisions/carte";
export const CHEMIN_CLUSTERS = "/clusters";
export const cheminClusters = (dataset: string) => `${CHEMIN_CLUSTERS}/${dataset}`;
export const cheminVueTrafic = (vue: VueTrafic) => `/trafic-et-villes?${PARAM_VUE}=${vue}`;

/**
 * Adresse d'une question : la page de son thème, ouverte sur la question, à la hauteur du formulaire.
 * `entrees` pré-remplit le formulaire (`?question=…&hour=8`).
 */
export function cheminQuestion(id: IdModele, entrees?: Record<string, string> | URLSearchParams): string {
  const q = new URLSearchParams({ [PARAM_QUESTION]: id });
  for (const [k, v] of new URLSearchParams(entrees)) if (k !== PARAM_QUESTION) q.set(k, v);
  return `${themeDeModele(id).href}?${q}#${ANCRE_PREDIRE}`;
}

/* ------------------------------------------------------------------ anciennes adresses */

const TABLEAUX: Record<string, string> = {
  home: CHEMIN_VUE_ENSEMBLE,
  ...Object.fromEntries(THEMES.filter((t) => t.tableau).map((t) => [t.tableau, t.href])),
};

const FIXES: Record<string, string> = {
  "/explorer": CHEMIN_ACCUEIL_THEMES,
  "/explorer/tableaux-de-bord": CHEMIN_ACCUEIL_THEMES,
  "/explorer/carte-uk": CHEMIN_CARTE_UK,
  "/explorer/chicago": cheminVueTrafic("chicago"),
  "/explorer/metro": cheminVueTrafic("metro"),
  "/explorer/clusters": CHEMIN_CLUSTERS,
  "/predire": CHEMIN_ACCUEIL_THEMES,
};

/** Ajoute des paramètres à une adresse qui peut déjà porter une requête et une ancre. */
function avecParametres(adresse: string, parametres: URLSearchParams): string {
  if (![...parametres].length) return adresse;
  const [sansAncre, ancre] = adresse.split("#");
  return `${sansAncre}${sansAncre.includes("?") ? "&" : "?"}${parametres}${ancre ? `#${ancre}` : ""}`;
}

/**
 * Ancienne adresse du site (`/explorer/…`, `/predire/…`) → adresse actuelle. Une adresse déjà actuelle, externe
 * ou inconnue est renvoyée telle quelle. Sert aux liens renvoyés par le copilote, dont l'API garde l'ancien contrat d'URL.
 */
export function adresseActuelle(lien: string): string {
  if (!lien.startsWith("/") || lien.startsWith("//")) return lien;
  const [sansAncre] = lien.split("#");
  const [brut, requete = ""] = sansAncre.split("?");
  const chemin = brut.length > 1 ? brut.replace(/\/+$/, "") : brut;
  const parametres = new URLSearchParams(requete);
  if (chemin in FIXES) return avecParametres(FIXES[chemin], parametres);
  const s = chemin.split("/").filter(Boolean);
  if (s.length === 3 && s[0] === "explorer" && s[1] === "tableaux-de-bord" && s[2] in TABLEAUX) return avecParametres(TABLEAUX[s[2]], parametres);
  if (s.length === 3 && s[0] === "explorer" && s[1] === "clusters") return avecParametres(cheminClusters(s[2]), parametres);
  if (s.length === 3 && s[0] === "predire") {
    const id = `${s[1]}_${s[2]}` as IdModele;
    if (THEMES.some((t) => t.questions.includes(id))) return cheminQuestion(id, parametres);
  }
  return lien;
}

/** Redirections permanentes des anciennes adresses, au format de `next.config.ts`. Les paramètres d'URL sont conservés par Next. */
export const REDIRECTIONS: { source: string; destination: string; permanent: true }[] = [
  ...Object.entries(FIXES).map(([source, destination]) => ({ source, destination })),
  ...Object.entries(TABLEAUX).map(([slug, destination]) => ({ source: `/explorer/tableaux-de-bord/${slug}`, destination })),
  { source: "/explorer/clusters/:dataset", destination: cheminClusters(":dataset") },
  ...THEMES.flatMap((t) =>
    t.questions.map((id) => ({
      source: `/predire/${id.replace("_", "/")}`,
      destination: `${t.href}?${PARAM_QUESTION}=${id}#${ANCRE_PREDIRE}`,
    })),
  ),
].map((r) => ({ ...r, permanent: true as const }));
