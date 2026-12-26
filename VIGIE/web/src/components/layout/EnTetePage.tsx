import Link from "next/link";
import type { ReactNode } from "react";
import { KmMarker } from "@/components/signaletique/KmMarker";
import { FlecheSignal } from "@/components/signaletique/RoadSign";
import type { Espace } from "@/config/site";
import { cn } from "@/lib/utils";

export interface Miette {
  label: string;
  href?: string;
}

const couleurEspace: Record<Espace | "neutre", string> = {
  explorer: "bg-portique-bleu text-white",
  predire: "bg-portique-vert text-white",
  copilote: "bg-[#0d3b3a] text-[#c8fff9]",
  neutre: "bg-surface text-texte border border-bordure",
};

/**
 * En-tête compact des pages internes. Le fil d'Ariane est un panneau directionnel :
 * un cartouche coloré par espace, des flèches entre les étapes.
 */
export function EnTetePage({
  espace = "neutre",
  miettes,
  titre,
  chapo,
  pk,
  actions,
  compact = false,
  className,
}: {
  espace?: Espace | "neutre";
  miettes: Miette[];
  titre: ReactNode;
  chapo?: ReactNode;
  /** Borne kilométrique facultative (numéro de section dans l'espace). */
  pk?: number | string;
  actions?: ReactNode;
  /** Titre et marges réduits : la page mène à un outil, qui doit apparaître vite. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "conteneur",
        compact ? "pt-[calc(var(--hauteur-nav)+1.25rem)] pb-7" : "pt-[calc(var(--hauteur-nav)+clamp(1.5rem,4vw,3.5rem))] pb-[clamp(1.5rem,3vw,2.75rem)]",
        className,
      )}
    >
      <nav aria-label="Fil d'Ariane">
        <ol
          className={cn(
            "inline-flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[6px] px-3 py-2 font-signal text-[0.68rem] font-bold tracking-[0.1em] uppercase",
            couleurEspace[espace],
          )}
        >
          {miettes.map((m, i) => {
            const dernier = i === miettes.length - 1;
            return (
              <li key={`${m.label}-${i}`} className="flex items-center gap-2.5">
                {i > 0 ? <FlecheSignal direction="droite" className="size-3 opacity-70" /> : null}
                {m.href && !dernier ? (
                  <Link href={m.href} className="underline-offset-4 opacity-80 transition-opacity hover:underline hover:opacity-100">
                    {m.label}
                  </Link>
                ) : (
                  <span aria-current={dernier ? "page" : undefined}>{m.label}</span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className={cn("flex flex-col", compact ? "mt-5 gap-4" : "mt-8 gap-8 lg:flex-row lg:items-end lg:justify-between")}>
        <div className="max-w-[60rem]">
          {pk !== undefined ? <KmMarker numero={pk} className="mb-6" /> : null}
          <h1 className={compact ? "text-titre-2" : "text-titre-1"}>{titre}</h1>
          {chapo ? <p className={cn("max-w-[62ch] text-texte-doux", compact ? "mt-3 text-[1rem]" : "mt-6 text-chapo")}>{chapo}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
    </header>
  );
}

/** Section de page avec sa borne kilométrique et son titre. */
export function Section({
  pk,
  libelle,
  titre,
  chapo,
  children,
  className,
  id,
  teinte,
}: {
  pk?: number | string;
  libelle?: string;
  titre?: ReactNode;
  chapo?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  teinte?: "ambre" | "cyan" | "rouge" | "bleu";
}) {
  return (
    <section id={id} className={cn("conteneur py-[clamp(2.25rem,5vw,4.75rem)]", className)}>
      {pk !== undefined || titre ? (
        <div className="mb-[clamp(1.5rem,3vw,2.5rem)] max-w-[56rem]">
          {pk !== undefined ? <KmMarker numero={pk} libelle={libelle} teinte={teinte} className="mb-6" /> : null}
          {titre ? <h2 className="text-titre-2">{titre}</h2> : null}
          {chapo ? <p className="mt-5 max-w-[62ch] text-chapo text-texte-doux">{chapo}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
