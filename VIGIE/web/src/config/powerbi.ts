/**
 * Pages du rapport Power BI « TP_RappRoadSafety » (canevas 1920 × 1080).
 * Les `pageId` viennent de l'inspection du .pbix (docs/AUDIT.md, section 5) et servent aux liens profonds `&pageName=`.
 *
 * Bonus (membres 4 et 5) : après avoir ajouté les pages Chicago et Metro au rapport et republié,
 * renseignez leur `pageId` ci-dessous et passez `disponible` à `true` : le site les affichera automatiquement.
 */

import type { NomPicto } from "@/components/ui/WarningLight";
import { CHEMIN_CARTE_UK, cheminClusters, cheminVueTrafic } from "./themes";

export type ModePowerBi = "public" | "secure" | "images" | "attente";

/**
 * Rapport de l'équipe, affiché par défaut. Lien de partage privé : chaque visiteur se connecte avec un compte
 * Microsoft autorisé. NEXT_PUBLIC_PBI_REPORT_URL le remplace ; NEXT_PUBLIC_PBI_MODE=attente le masque.
 */
export const RAPPORT_EQUIPE = "https://app.powerbi.com/groups/me/reports/2bb2491f-ffa5-46e5-b32e-ec5c8d689598?ctid=604f1a96-cbe8-43f8-abbf-f8eaf5d85730";

export interface PagePowerBi {
  slug: string;
  titre: string;
  /** Nom de la page dans le rapport (onglet Power BI). */
  nomRapport: string;
  pageId: string | null;
  description: string;
  picto: NomPicto;
  disponible: boolean;
  /** Vue 3D et jeu de données de clustering associés (liens croisés). */
  vue3d?: { href: string; label: string };
  clusters?: { href: string; label: string };
}

export const pagesPowerBi: PagePowerBi[] = [
  {
    slug: "home",
    titre: "Vue d'ensemble",
    nomRapport: "Home",
    pageId: "f32ea7c050e707b44052",
    description: "Collisions, accidents graves ou mortels (KSI), taux KSI, saisonnalité mensuelle, évolution annuelle et synthèse par année.",
    picto: "route",
    disponible: true,
    vue3d: { href: CHEMIN_CARTE_UK, label: "Carte 3D du Royaume-Uni" },
    clusters: { href: cheminClusters("collision"), label: "Clusters des collisions" },
  },
  {
    slug: "collision",
    titre: "Collisions",
    nomRapport: "Collision",
    pageId: "2ff7e98635abdd7d142e",
    description: "Collisions, KSI et taux de gravité ; répartition par gravité et par type de route.",
    picto: "jonction",
    disponible: true,
    vue3d: { href: CHEMIN_CARTE_UK, label: "Carte 3D du Royaume-Uni" },
    clusters: { href: cheminClusters("collision"), label: "Clusters des collisions" },
  },
  {
    slug: "vehicule",
    titre: "Véhicules",
    nomRapport: "Vehicle",
    pageId: "b47530504780d9082d29",
    description: "Véhicules impliqués, moyenne et maximum par collision, répartition par type de véhicule et par nombre de véhicules.",
    picto: "vehicule",
    disponible: true,
    clusters: { href: cheminClusters("vehicle"), label: "Clusters des véhicules" },
  },
  {
    slug: "victimes",
    titre: "Victimes",
    nomRapport: "Casualty",
    pageId: "6e2cdb270d70ae2ab197",
    description: "Victimes, moyenne et maximum par collision, répartition par nombre de victimes, évolution annuelle.",
    picto: "victime",
    disponible: true,
    clusters: { href: cheminClusters("casualty"), label: "Clusters des victimes" },
  },
  {
    slug: "conducteur",
    titre: "Conducteurs",
    nomRapport: "Conducteur",
    pageId: "cd06b9b4746ac3f3d8b5",
    description: "Taux KSI des 16-24 ans face à l'objectif, collisions et taux KSI par tranche d'âge, part des conductrices.",
    picto: "conducteur",
    disponible: true,
    clusters: { href: cheminClusters("driver"), label: "Clusters des conducteurs" },
  },
  {
    slug: "chicago",
    titre: "Chicago",
    nomRapport: "Chicago",
    pageId: null,
    description: "Emplacement réservé : page à ajouter au rapport par l'équipe (accidents de Chicago 2024).",
    picto: "lieu",
    disponible: false,
    vue3d: { href: cheminVueTrafic("chicago"), label: "Carte 3D de Chicago" },
    clusters: { href: cheminClusters("chicago"), label: "Clusters de Chicago" },
  },
  {
    slug: "metro",
    titre: "Metro I-94",
    nomRapport: "Metro",
    pageId: null,
    description: "Emplacement réservé : page à ajouter au rapport par l'équipe (trafic horaire de l'autoroute I-94).",
    picto: "trafic",
    disponible: false,
    vue3d: { href: cheminVueTrafic("metro"), label: "Surface 3D du trafic" },
    clusters: { href: cheminClusters("metro"), label: "Clusters du trafic" },
  },
];

export function pageParSlug(slug: string): PagePowerBi | undefined {
  return pagesPowerBi.find((p) => p.slug === slug);
}

const lienFourni = () => (process.env.NEXT_PUBLIC_PBI_REPORT_URL ?? "").trim();

/** Mode d'intégration, lu dans l'environnement. Vide = « secure » ; inconnu = « en attente ». */
export function modePowerBi(): ModePowerBi {
  const mode = (process.env.NEXT_PUBLIC_PBI_MODE ?? "").trim().toLowerCase() || "secure";
  if (mode === "images") return "images";
  // Le rapport de l'équipe demande toujours une connexion, même si « public » est demandé sans autre lien.
  if (mode === "public" || mode === "secure") return lienFourni() ? mode : "secure";
  return "attente";
}

/**
 * Lien collé depuis Power BI → adresse intégrable. Un lien de partage (`/groups/me/reports/<id>?ctid=…`) refuse
 * l'affichage dans un autre site : on le convertit en `reportEmbed`. Les autres liens sont renvoyés tels quels.
 */
export function adresseIntegrable(lien: string): string {
  try {
    const u = new URL(lien);
    const id = u.hostname === "app.powerbi.com" ? /^\/groups\/[^/]+\/reports\/([0-9a-f-]{36})(?:\/|$)/i.exec(u.pathname)?.[1] : undefined;
    if (!id) return lien;
    const e = new URL("https://app.powerbi.com/reportEmbed");
    e.searchParams.set("reportId", id);
    e.searchParams.set("autoAuth", "true");
    const locataire = u.searchParams.get("ctid");
    if (locataire) e.searchParams.set("ctid", locataire);
    return e.href;
  } catch {
    return lien;
  }
}

export function urlRapport(): string {
  return adresseIntegrable(lienFourni() || RAPPORT_EQUIPE);
}
