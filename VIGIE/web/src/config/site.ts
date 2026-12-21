/** Identité et navigation du site. Le nom « VIGIE » se change ici. */

export const site = {
  nom: "VIGIE",
  baseline: "Intelligence routière",
  titre: "VIGIE · Intelligence routière",
  description:
    "Explorer les collisions routières, comprendre leurs profils et interroger douze modèles de machine learning : la plateforme du projet ESPRIT « Road Safety — Data Warehouse + Machine Learning ».",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  apiUrl: (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, ""),
  ecole: "ESPRIT — École Supérieure Privée d'Ingénierie et de Technologies",
  projet: "Road Safety — Data Warehouse + Machine Learning",
} as const;

export type Espace = "explorer" | "predire" | "copilote";

export interface EntreeNav {
  href: string;
  label: string;
  espace?: Espace;
  description: string;
}

/** Les trois espaces, strictement séparés. */
export const navigationPrincipale: EntreeNav[] = [
  { href: "/explorer", label: "Explorer", espace: "explorer", description: "Tableaux de bord, cartes 3D, clustering" },
  { href: "/predire", label: "Prédire", espace: "predire", description: "12 modèles de classification et de régression" },
  { href: "/copilote", label: "Copilote", espace: "copilote", description: "L'agent IA qui interroge les outils" },
];

export const navigationSecondaire: EntreeNav[] = [
  { href: "/methodologie", label: "Méthodologie", description: "Entrepôt de données, pipeline ML, limites" },
  { href: "/equipe", label: "Équipe", description: "Les cinq membres du projet" },
];

export const JEUX_DE_DONNEES = ["collision", "casualty", "driver", "vehicle", "chicago", "metro"] as const;
export type JeuDeDonnees = (typeof JEUX_DE_DONNEES)[number];
export const TACHES = ["classification", "regression"] as const;
export type Tache = (typeof TACHES)[number];

export const sources = [
  {
    nom: "Department for Transport (Royaume-Uni)",
    jeu: "Road Safety Data — collisions, véhicules, victimes",
    licence: "Open Government Licence v3.0",
    url: "https://www.data.gov.uk/dataset/cb7ae6f0-4be6-4935-9277-47e5ce24a11f/road-safety-data",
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
