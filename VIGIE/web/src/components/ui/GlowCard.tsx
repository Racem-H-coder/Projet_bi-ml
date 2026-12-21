"use client";

import Link from "next/link";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Lueur = "ambre" | "cyan" | "rouge" | "bleu";

const rvb: Record<Lueur, string> = {
  ambre: "255 176 32",
  cyan: "53 224 210",
  rouge: "255 59 48",
  bleu: "76 125 255",
};

/**
 * Carte graphite dont le liseré s'allume là où passe le curseur
 * (dégradé radial masqué sur la bordure + halo intérieur très léger).
 */
export function GlowCard({
  children,
  className,
  lueur = "ambre",
  href,
  as: Balise = "div",
  padding = true,
}: {
  children: ReactNode;
  className?: string;
  lueur?: Lueur;
  href?: string;
  as?: "div" | "article" | "section" | "li";
  padding?: boolean;
}) {
  function suivre(e: MouseEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  }

  const classes = cn(
    "group/carte bg-surface shadow-carte relative isolate block overflow-hidden rounded-(--r-3) border",
    "transition-[transform,border-color] duration-500 ease-(--sortie-douce)",
    href && "hover:-translate-y-0.5 focus-visible:outline-offset-4",
    padding && "p-6 sm:p-7",
    className,
  );
  const style = { "--rvb": rvb[lueur], "--mx": "50%", "--my": "-40%" } as CSSProperties;

  const calques = (
    <>
      {/* Liseré lumineux : visible seulement sur l'épaisseur de la bordure */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[-1] rounded-[inherit] opacity-0 transition-opacity duration-500 group-focus-within/carte:opacity-100 group-hover/carte:opacity-100"
        style={{
          padding: 1,
          background: "radial-gradient(260px circle at var(--mx) var(--my), rgb(var(--rvb) / 0.95), transparent 70%)",
          mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
        }}
      />
      {/* Halo intérieur */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[-1] opacity-0 transition-opacity duration-500 group-hover/carte:opacity-100"
        style={{ background: "radial-gradient(420px circle at var(--mx) var(--my), rgb(var(--rvb) / 0.07), transparent 65%)" }}
      />
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes} style={style} onMouseMove={suivre}>
        {calques}
        {children}
      </Link>
    );
  }
  return (
    <Balise className={classes} style={style} onMouseMove={suivre}>
      {calques}
      {children}
    </Balise>
  );
}
