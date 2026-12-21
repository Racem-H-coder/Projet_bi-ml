"use client";

import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Variante = "plein" | "contour" | "ia" | "discret";
type Taille = "md" | "lg";

const variantes: Record<Variante, string> = {
  plein: "bg-accent text-accent-encre hover:shadow-lueur-ambre",
  contour: "border border-bordure-forte text-texte hover:border-accent hover:text-accent hover:shadow-lueur-ambre",
  ia: "border border-ia/50 bg-ia/8 text-ia hover:shadow-lueur-cyan hover:border-ia",
  discret: "text-texte-doux hover:text-texte",
};

const tailles: Record<Taille, string> = {
  md: "h-11 px-5 text-[0.78rem] gap-3",
  lg: "h-14 px-7 text-[0.86rem] gap-4",
};

/** Trois chevrons qui « avancent » l'un après l'autre au survol, comme un balisage de virage. */
export function Chevrons({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex items-center", className)}>
      {[0, 1, 2].map((i) => (
        <svg
          key={i}
          viewBox="0 0 10 16"
          className="-ml-[3px] h-[0.95em] w-[0.6em] opacity-35 group-hover/bouton:animate-[chevron-avance_0.9s_ease-in-out_infinite] group-focus-visible/bouton:animate-[chevron-avance_0.9s_ease-in-out_infinite] first:ml-0"
          style={{ animationDelay: `${i * 140}ms`, opacity: 0.35 + i * 0.3 }}
        >
          <path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" />
        </svg>
      ))}
    </span>
  );
}

export interface ChevronButtonProps {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  variante?: Variante;
  taille?: Taille;
  type?: "button" | "submit";
  disabled?: boolean;
  className?: string;
  /** Désactive l'attraction magnétique (ex. dans une liste dense). */
  fixe?: boolean;
  "aria-label"?: string;
}

/**
 * Bouton magnétique : il est légèrement attiré par le curseur, ses chevrons avancent au survol,
 * et il s'entoure d'une lueur ambrée (ou cyan pour l'IA).
 */
export function ChevronButton({
  children,
  href,
  onClick,
  variante = "plein",
  taille = "md",
  type = "button",
  disabled,
  className,
  fixe,
  ...reste
}: ChevronButtonProps) {
  const immobile = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const xs = useSpring(x, { stiffness: 260, damping: 18, mass: 0.4 });
  const ys = useSpring(y, { stiffness: 260, damping: 18, mass: 0.4 });

  function suivre(e: MouseEvent<HTMLElement>) {
    if (immobile || fixe || disabled) return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - (r.left + r.width / 2)) * 0.22);
    y.set((e.clientY - (r.top + r.height / 2)) * 0.3);
  }
  function relacher() {
    x.set(0);
    y.set(0);
  }

  const classes = cn(
    "group/bouton signal relative inline-flex shrink-0 items-center justify-center rounded-full whitespace-nowrap",
    "transition-[box-shadow,border-color,color,background-color] duration-300 ease-(--sortie-douce)",
    "disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none",
    variantes[variante],
    tailles[taille],
    className,
  );
  const contenu = (
    <>
      <span>{children}</span>
      <Chevrons />
    </>
  );

  return (
    <motion.span className="inline-flex" style={{ x: xs, y: ys }} onMouseMove={suivre} onMouseLeave={relacher}>
      {href && !disabled ? (
        <Link href={href} className={classes} {...reste}>
          {contenu}
        </Link>
      ) : (
        <button type={type} onClick={onClick} disabled={disabled} className={classes} {...reste}>
          {contenu}
        </button>
      )}
    </motion.span>
  );
}
