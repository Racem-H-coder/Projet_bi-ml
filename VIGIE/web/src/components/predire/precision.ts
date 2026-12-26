import { avecUnite, nombre } from "@/lib/format";
import { QUESTIONS } from "@/config/questions";
import type { FicheModele } from "@/types/modeles";
import { uniteLisible } from "./libelles";

const sur100 = (v: number) => nombre(Math.round(v * 100));

/** Précision du modèle en une phrase sans jargon, calculée sur les données de test. */
export function phrasePrecision(m: Pick<FicheModele, "id" | "task" | "target" | "dataset" | "metrics_test" | "baseline_test">): string {
  const t = m.metrics_test;
  if (m.task === "regression") {
    const mae = t.MAE;
    return `Il se trompe en moyenne de ${avecUnite(mae, uniteLisible(m), mae >= 2 ? 0 : 1)}.`;
  }
  const oui = QUESTIONS[m.id].oui;
  const precision = t["Precision (classe 1)"],
    rappel = t["Recall (classe 1)"];
  if (!oui || precision === undefined || rappel === undefined) return `Il a raison environ ${sur100(t.Accuracy)} fois sur 100.`;
  const base = m.baseline_test?.["PR-AUC"];
  return `Quand il répond «\u00a0${oui.toLowerCase()}\u00a0», c’est vrai environ ${sur100(precision)} fois sur 100${base === undefined ? "" : `, contre ${sur100(base)} en répondant au hasard`}.`;
}

/**
 * Les modèles « équilibrés » ont appris sur des classes rééquilibrées : leur score classe bien les situations
 * entre elles, mais 60 % ne veut pas dire 60 cas sur 100.
 */
export const scoreCalibre = (m: Pick<FicheModele, "champion">) => !/équilibr/i.test(m.champion);
