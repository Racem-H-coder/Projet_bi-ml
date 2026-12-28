"use client";
/**
 * Choix de la question ouverte : de vrais liens (`?question=<id>#predire`), donc partageables et utilisables au clavier.
 * Changer de question oublie les réglages de la précédente, mais garde les paramètres de la page (`vue`, `apercu`).
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { EtiquetteFiabilite } from "@/components/predire/gain";
import { PARAM_VUE, cheminQuestion } from "@/config/themes";
import { cn } from "@/lib/utils";
import type { IdModele, MetriquePrincipale } from "@/types/modeles";
import { Insecable } from "./Insecable";

/** Paramètres d'URL de la page de thème elle-même, conservés quand on change de question. */
const PARAMETRES_PAGE = [PARAM_VUE, "apercu"];

export interface ChoixQuestion {
  id: IdModele;
  question: string;
  lieu: string;
  precision: string;
  metrique: MetriquePrincipale;
}

const COLONNES: Record<number, string> = { 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-2 xl:grid-cols-4" };

export function SelecteurQuestion({ choix, ouverte }: { choix: ChoixQuestion[]; ouverte: IdModele }) {
  const recherche = useSearchParams();
  const page = Object.fromEntries([...recherche].filter(([k]) => PARAMETRES_PAGE.includes(k)));
  return (
    <nav aria-label="Questions du thème">
      <ul className={cn("grid gap-3", COLONNES[choix.length])}>
        {choix.map((c) => {
          const active = c.id === ouverte;
          return (
            <li key={c.id}>
              <Link
                // La question ouverte garde ses réglages : recliquer dessus ne change rien.
                href={cheminQuestion(c.id, active ? Object.fromEntries(recherche) : page)}
                scroll={false}
                prefetch={active ? false : undefined}
                // Lenis écoute les clics sur `window` et défilerait jusqu'à l'ancre : la page ne doit pas bouger.
                onClick={(e) => e.stopPropagation()}
                aria-current={active ? "true" : undefined}
                data-question={c.id}
                className={cn(
                  // Mode jour : fond clair uni, sinon l'étiquette de fiabilité passe sous 4,5:1.
                  "group flex h-full min-h-11 gap-3 rounded-(--r-2) border p-4 transition-[border-color,background-color] duration-300 jour:bg-surface",
                  active ? "border-ia bg-ia/10 ring-1 ring-ia ring-inset" : "border-bordure-forte bg-fond-eleve hover:border-ia",
                )}
              >
                <span
                  aria-hidden
                  className={cn("mt-1 grid size-4 shrink-0 place-items-center rounded-full border-2", active ? "border-ia" : "border-texte-doux")}
                >
                  {active ? <span className="size-1.5 rounded-full bg-ia" /> : null}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className={cn("leading-snug font-semibold text-texte", !active && "group-hover:text-ia")}>
                    <Insecable texte={c.question} />
                  </span>
                  <span className="hidden text-[0.85rem] leading-relaxed text-texte-doux md:block">{c.precision}</span>
                  <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-[0.85rem] text-texte-doux">
                    {c.lieu}
                    <EtiquetteFiabilite m={c.metrique} />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
