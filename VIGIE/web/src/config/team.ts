/**
 * Les cinq membres de l'équipe. À REMPLIR : remplacez `nom` (et, si vous le souhaitez, `lien`).
 * Tant que `nom` est vide, le site affiche « Membre 1 », « Membre 2 »… sans rien inventer.
 * La répartition (jeu de données, périmètre) vient de docs/brief/02_ARCHITECTURE_ET_PLAN.md, section 8.
 */

import type { JeuDeDonnees } from "./site";

export interface Membre {
  numero: number;
  /** Prénom Nom — à renseigner. */
  nom: string;
  /** Lien facultatif (LinkedIn, GitHub…). */
  lien?: string;
  jeuDeDonnees: string;
  datasets: JeuDeDonnees[];
  perimetre: string[];
}

export const equipe: Membre[] = [
  {
    numero: 1,
    nom: "",
    jeuDeDonnees: "Collisions — Royaume-Uni",
    datasets: ["collision"],
    perimetre: ["Carte 3D du Royaume-Uni", "Pages Power BI Home et Collision", "Modèles Collision"],
  },
  {
    numero: 2,
    nom: "",
    jeuDeDonnees: "Véhicules et conducteurs — Royaume-Uni",
    datasets: ["vehicle", "driver"],
    perimetre: ["Pages Power BI Véhicule et Conducteur", "Modèles Véhicule et Conducteur"],
  },
  {
    numero: 3,
    nom: "",
    jeuDeDonnees: "Victimes — Royaume-Uni",
    datasets: ["casualty"],
    perimetre: ["Page Power BI Victimes", "Modèles Victimes", "Méthodologie de l'entrepôt de données"],
  },
  {
    numero: 4,
    nom: "",
    jeuDeDonnees: "Chicago 2024",
    datasets: ["chicago"],
    perimetre: ["Carte 3D de Chicago", "Modèles Chicago", "Page Power BI Chicago (bonus)"],
  },
  {
    numero: 5,
    nom: "",
    jeuDeDonnees: "Metro I-94",
    datasets: ["metro"],
    perimetre: ["Surface 3D du trafic I-94", "Modèles Metro", "Page Power BI Metro (bonus)"],
  },
];

export function nomAffiche(m: Membre): string {
  return m.nom.trim() || `Membre ${m.numero}`;
}
