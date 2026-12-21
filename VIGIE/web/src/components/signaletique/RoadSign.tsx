import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Direction = "haut-droite" | "droite" | "tout-droit" | "bas" | "gauche";
type Couleur = "bleu" | "vert" | "deviation";
type Taille = "sm" | "md" | "lg";

/** Flèche de panneau directionnel (fût épais, tête en chevron), orientée par rotation. */
export function FlecheSignal({ direction = "droite", className }: { direction?: Direction; className?: string }) {
  const rotation: Record<Direction, number> = { "tout-droit": -90, "haut-droite": -45, droite: 0, bas: 90, gauche: 180 };
  return (
    <svg viewBox="0 0 24 24" className={cn("size-[1.15em] shrink-0", className)} style={{ transform: `rotate(${rotation[direction]}deg)` }} aria-hidden>
      <path d="M3 12h15M12.5 5.5 19 12l-6.5 6.5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  );
}

const couleurs: Record<Couleur, string> = {
  bleu: "bg-portique-bleu text-white [--filet:rgb(255_255_255/0.92)]",
  vert: "bg-portique-vert text-white [--filet:rgb(255_255_255/0.92)]",
  deviation: "bg-[#F2C200] text-[#111] [--filet:#111]",
};

const tailles: Record<Taille, string> = {
  sm: "text-[0.7rem] px-3 py-2 gap-2 rounded-[5px] [--retrait:2px]",
  md: "text-[0.85rem] px-4 py-3 gap-3 rounded-[7px] [--retrait:3px]",
  lg: "text-[clamp(1rem,1.2vw+0.6rem,1.5rem)] px-6 py-4 gap-4 rounded-[10px] [--retrait:4px]",
};

export interface RoadSignProps {
  children: ReactNode;
  /** Ligne secondaire, en plus petit (ex. distance, destination). */
  detail?: ReactNode;
  /** Numéro de route dans un cartouche (ex. « M1 », « PK 02 »). */
  cartouche?: string;
  direction?: Direction | null;
  couleur?: Couleur;
  taille?: Taille;
  href?: string;
  className?: string;
}

/**
 * Panneau de portique autoroutier : fond bleu (autoroute) ou vert (route principale),
 * filet blanc en retrait, typographie Overpass en capitales, flèche directionnelle.
 */
export function RoadSign({ children, detail, cartouche, direction = "droite", couleur = "bleu", taille = "md", href, className }: RoadSignProps) {
  const contenu = (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-[var(--retrait)] rounded-[inherit] border-[1.5px] border-[var(--filet)]" />
      {cartouche ? (
        <span className="relative rounded-[3px] bg-[#F2C200] px-[0.45em] py-[0.28em] text-[0.82em] leading-none font-bold tracking-[0.04em] text-[#111]">
          {cartouche}
        </span>
      ) : null}
      <span className="relative flex min-w-0 flex-col gap-[0.35em]">
        <span className="leading-[1.05]">{children}</span>
        {detail ? <span className="text-[0.72em] leading-[1.1] font-semibold tracking-[0.08em] opacity-85">{detail}</span> : null}
      </span>
      {direction ? (
        <FlecheSignal
          direction={direction}
          className="relative ml-auto transition-transform duration-300 ease-(--sortie-douce) group-hover/panneau:translate-x-[0.18em] group-hover/panneau:-translate-y-[0.06em]"
        />
      ) : null}
    </>
  );
  const classes = cn(
    "group/panneau font-signal relative inline-flex items-center font-bold tracking-[0.07em] uppercase",
    "shadow-[0_1px_0_rgb(255_255_255/0.12)_inset,0_18px_36px_-18px_rgb(0_0_0/0.8)]",
    couleurs[couleur],
    tailles[taille],
    href && "transition-[filter,transform] duration-300 ease-(--sortie-douce) hover:brightness-110 focus-visible:outline-offset-4",
    className,
  );
  if (href) {
    return (
      <Link href={href} className={classes}>
        {contenu}
      </Link>
    );
  }
  return <span className={classes}>{contenu}</span>;
}

/** Portique : une traverse, deux montants, et les panneaux suspendus dessous. */
export function Portique({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <div aria-hidden className="absolute inset-x-0 top-0 h-[6px] rounded-full bg-linear-to-b from-[#4a5562] to-[#232a32]" />
      <div aria-hidden className="absolute top-0 bottom-0 left-[2%] w-[5px] bg-linear-to-r from-[#3a444f] to-[#1c2229]" />
      <div aria-hidden className="absolute top-0 right-[2%] bottom-0 w-[5px] bg-linear-to-r from-[#3a444f] to-[#1c2229]" />
      <div className="relative flex flex-wrap items-start justify-center gap-3 px-[7%] pt-[14px] pb-6 sm:gap-5">{children}</div>
    </div>
  );
}
