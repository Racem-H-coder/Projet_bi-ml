import noms from "@/i18n/variables_fr.json";
import modalites from "@/i18n/libelles_fr.json";
import type { VariablesFr, LibellesFr, GroupeVariable } from "@/types/i18n";
import type { NomPicto } from "@/components/ui/WarningLight";
import type { FicheModele } from "@/types/modeles";

const dictionnaire = noms as VariablesFr;
export const variables = dictionnaire.variables;
const valeurs = (modalites as LibellesFr).variables;

export const traduction = (champ: string, valeur: string) => valeurs[champ]?.[valeur]?.fr ?? valeur;
/** Libellé d'origine (anglais, code DfT…) pour l'info-bulle, s'il diffère de la valeur. */
export const origine = (champ: string, valeur: string) => valeurs[champ]?.[valeur]?.en;
export const nomChamp = (champ: string) => variables[champ]?.label ?? champ;
export const groupeChamp = (champ: string): GroupeVariable => variables[champ]?.groupe ?? "Contexte";

/** Libellé, aide et unité de la cible (le nom Chicago/Metro des fiches d'origine diffère du dictionnaire). */
export function cibleFr(m: Pick<FicheModele, "target" | "dataset">) {
  const cibles = dictionnaire.cibles as Record<string, { label: string; aide: string; unite: string | null }>;
  return cibles[m.target.name] ?? cibles[m.dataset === "metro" ? "traffic_volume" : m.dataset === "chicago" ? "accident_avec_blesse" : ""];
}

export function uniteCible(m: Pick<FicheModele, "target" | "dataset">): string | null {
  return m.target.unit ?? cibleFr(m)?.unite ?? null;
}

/** Décimales d'affichage d'une valeur de régression : comptages au centième, âges au dixième, trafic à l'unité. */
export function decimalesCible(m: Pick<FicheModele, "target" | "dataset">): number {
  if (m.target.count) return 2;
  return uniteCible(m) === "véh/h" ? 0 : 1;
}

const PICTO_GROUPE: Record<GroupeVariable, NomPicto> = {
  Contexte: "avertissement",
  Temps: "temps",
  Lieu: "lieu",
  Route: "route",
  Conditions: "route",
  Météo: "meteo",
  Véhicule: "vehicule",
  Conducteur: "conducteur",
  Victime: "victime",
};

/** Pictogramme du voyant d'une variable. */
export function pictoChamp(champ: string): NomPicto {
  if (/speed/.test(champ)) return "vitesse";
  if (/light/.test(champ)) return "lumiere";
  if (/junction|intersection|crossing|control/.test(champ)) return "jonction";
  if (["number_of_vehicles", "num_units"].includes(champ)) return "vehicule";
  return PICTO_GROUPE[groupeChamp(champ)];
}

export const pictoGroupe = (g: GroupeVariable) => PICTO_GROUPE[g];
