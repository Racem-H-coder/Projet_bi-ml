/** Identité et navigation du site. Le nom « VIGIE » se change ici. */
import { CHEMIN_CLUSTERS, THEMES } from "./themes";

export const site = {
  nom: "VIGIE",
  baseline: "Intelligence routière",
  titre: "VIGIE · Intelligence routière",
  description:
    "Collisions, véhicules, conducteurs, victimes, trafic : pour chaque thème, le tableau de bord, les chiffres à retenir et les questions de prédiction. La plateforme du projet ESPRIT « Road Safety — Data Warehouse + Machine Learning ».",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  apiUrl: (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, ""),
  ecole: "ESPRIT — École Supérieure Privée d'Ingénierie et de Technologies",
  projet: "Road Safety — Data Warehouse + Machine Learning",
} as const;

/** Teinte du cartouche des en-têtes : bleu (description), vert (prédiction), cyan (copilote). */
export type Espace = "explorer" | "predire" | "copilote";

export interface EntreeNav {
  href: string;
  label: string;
  espace?: Espace;
  description: string;
}

/** Menu principal : une entrée par thème, puis le copilote. */
export const navigationThemes: EntreeNav[] = THEMES.map((t) => ({ href: t.href, label: t.titre, description: t.description }));
export const navigationPrincipale: EntreeNav[] = [
  ...navigationThemes,
  { href: "/copilote", label: "Copilote", espace: "copilote", description: "Poser une question en langage courant" },
];

/** Barre du haut : une seule entrée secondaire. */
export const navigationSecondaire: EntreeNav[] = [{ href: "/methodologie", label: "À propos", description: "Sources, méthode, limites et équipe" }];

/** Pied de page : liens complets. */
export const navigationPied: EntreeNav[] = [
  { href: CHEMIN_CLUSTERS, label: "Profils types (clusters)", description: "Les groupes d’observations qui se ressemblent" },
  { href: "/methodologie", label: "Méthodologie", description: "Entrepôt de données, pipeline ML, limites" },
  { href: "/equipe", label: "Équipe", description: "Les membres du projet" },
];

/** Jeux de données des pages de clustering (les modèles sont listés dans `questions.ts`). */
export const JEUX_DE_DONNEES = ["collision", "casualty", "driver", "vehicle", "chicago", "metro"] as const;
export type JeuDeDonnees = (typeof JEUX_DE_DONNEES)[number];

export const sources = [
  {
    nom: "Department for Transport (Royaume-Uni)",
    jeu: "Road Safety Data — collisions, véhicules, victimes",
    licence: "Open Government Licence v3.0",
    url: "https://www.data.gov.uk/dataset/cb7ae6f0-4be6-4935-9277-47e5ce24a11f/road-safety-data",
  },
  {
    nom: "ONISR (France)",
    jeu: "Bases annuelles des accidents corporels, BAAC 2023",
    licence: "Licence Ouverte 2.0 (Etalab)",
    url: "https://www.data.gouv.fr/datasets/53698f4ca3a729239d2036df/",
  },
  {
    nom: "City of Chicago",
    jeu: "Traffic Crashes — Crashes (2024)",
    licence: "Données ouvertes de la Ville de Chicago",
    url: "https://data.cityofchicago.org/Transportation/Traffic-Crashes-Crashes/85ca-t3if",
  },
  {
    nom: "Hogue, J. (2019) — UCI Machine Learning Repository",
    jeu: "Metro Interstate Traffic Volume",
    licence: "CC BY 4.0 · DOI 10.24432/C5X60B",
    url: "https://doi.org/10.24432/C5X60B",
  },
] as const;
