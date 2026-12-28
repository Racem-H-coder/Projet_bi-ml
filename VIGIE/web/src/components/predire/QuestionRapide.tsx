"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Liste } from "@/components/ui/primitives";
import { api, type Entrees } from "@/lib/api";
import { nombre } from "@/lib/format";
import { MOYENNE_HORAIRE_2024 } from "@/config/questions";
import { cheminQuestion } from "@/config/themes";
import { traduction } from "./libelles";

const suite = (debut: number, n: number) => Array.from({ length: n }, (_, i) => String(debut + i));
const JOURS = ["2", "3", "4", "5", "6", "7", "1"]; // codes DfT, du lundi au dimanche

/** « Combien de collisions le vendredi à 17 h en octobre ? » : trois listes, une réponse immédiate. */
export function QuestionRapide() {
  const [choix, choisir] = useState({ day_of_week: "6", hour: "17", month: "10" });
  const [valeur, afficher] = useState<number | null>(null);
  const [erreur, echouer] = useState(false);
  const [essai, reessayer] = useState(0);

  useEffect(() => {
    const c = new AbortController();
    api
      .predire("collision_regression", { ...choix, jour_ferie: "0" } satisfies Entrees, { signal: c.signal, avecFacteurs: false })
      .then((r) => {
        afficher(Number(r.prediction));
        echouer(false);
      })
      .catch(() => {
        if (!c.signal.aborted) echouer(true);
      });
    return () => c.abort();
  }, [choix, essai]);

  const options = (champ: string, valeurs: string[]) => valeurs.map((v) => ({ valeur: v, libelle: traduction(champ, v).toLowerCase() }));
  const rapport = valeur === null ? 1 : valeur / MOYENNE_HORAIRE_2024;
  const comparaison =
    rapport >= 1.15
      ? `C’est ${nombre(rapport, 1)} fois la moyenne d’une heure de 2024.`
      : rapport <= 0.85
        ? "C’est moins que la moyenne d’une heure de 2024."
        : "C’est proche de la moyenne d’une heure de 2024.";

  return (
    <div className="grid gap-8 rounded-(--r-3) border border-bordure bg-fond-eleve p-5 sm:p-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-center lg:gap-12">
      <div role="group" aria-label="Choisir un moment">
        <p className="text-[1.15rem] font-semibold text-texte sm:text-[1.3rem]">Combien de collisions attendre au Royaume-Uni…</p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(
            [
              ["day_of_week", "Jour", options("day_of_week", JOURS)],
              ["hour", "Heure", options("hour", suite(0, 24))],
              ["month", "Mois", options("month", suite(1, 12))],
            ] as const
          ).map(([champ, titre, liste]) => (
            <div key={champ} className="min-w-0 first:col-span-2 sm:first:col-span-1">
              <span id={`rapide-${champ}`} className="mb-1.5 block text-[0.82rem] text-texte-doux">
                {titre}
              </span>
              <Liste aria-labelledby={`rapide-${champ}`} valeur={choix[champ]} onChange={(v) => choisir((c) => ({ ...c, [champ]: v }))} options={[...liste]} />
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-bordure pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-12">
        {erreur ? (
          <div role="alert">
            <p className="text-texte">Le service de prédiction ne répond pas.</p>
            <button
              type="button"
              className="mt-3 h-11 rounded-(--r-1) border border-ia px-4 text-sm font-semibold text-ia"
              onClick={() => reessayer((n) => n + 1)}
            >
              Réessayer
            </button>
          </div>
        ) : (
          <div aria-live="polite" data-testid="reponse-rapide" data-valeur={valeur ?? undefined}>
            <p className="font-titre text-[clamp(1.9rem,4vw,2.8rem)] leading-tight font-semibold text-texte">
              {valeur === null ? "Calcul…" : `Environ ${nombre(valeur)} collision${Math.round(valeur) > 1 ? "s" : ""}`}
            </p>
            <p className="mt-2 text-[0.95rem] text-texte-doux">en une heure, dans tout le pays. {valeur === null ? "" : comparaison}</p>
          </div>
        )}
        <Link
          href={cheminQuestion("collision_regression", choix)}
          className="mt-4 inline-flex min-h-11 items-center font-semibold text-ia underline underline-offset-4"
        >
          Voir toute la journée
        </Link>
      </div>
    </div>
  );
}
