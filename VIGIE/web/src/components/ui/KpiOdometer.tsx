"use client";

import { useInView, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const CHIFFRES = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * Compteur à rouleaux (odomètre) : chaque chiffre est une colonne 0–9 qui tourne jusqu'à sa valeur
 * quand le compteur entre dans l'écran. La valeur exacte reste lisible par les lecteurs d'écran.
 */
export function KpiOdometer({
  valeur,
  decimales = 0,
  suffixe,
  prefixe,
  className,
  delai = 0,
}: {
  valeur: number | null | undefined;
  decimales?: number;
  suffixe?: string;
  prefixe?: string;
  className?: string;
  /** Retard de départ en ms (pour décaler plusieurs compteurs). */
  delai?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref, { once: true, margin: "0px 0px -12% 0px" });
  const reduit = useReducedMotion();
  // Le serveur ne connaît pas la préférence de mouvement : on ne l'applique qu'après le montage,
  // pour que le premier rendu client soit identique au HTML du serveur (pas d'écart d'hydratation).
  const [monte, setMonte] = useState(false);
  useEffect(() => setMonte(true), []);
  const immobile = monte && reduit === true;

  if (valeur === null || valeur === undefined || Number.isNaN(valeur)) {
    return <span className={cn("chiffre", className)}>—</span>;
  }

  const texte = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(valeur);
  const caracteres = Array.from(texte);
  const actif = visible || immobile;

  return (
    <span ref={ref} className={cn("inline-flex items-end chiffre leading-none", className)}>
      <span className="sr-only">
        {prefixe}
        {texte}
        {suffixe ? ` ${suffixe}` : ""}
      </span>
      <span aria-hidden className="inline-flex items-end">
        {prefixe ? <span className="mr-[0.08em]">{prefixe}</span> : null}
        {caracteres.map((c, i) => {
          const chiffre = CHIFFRES.indexOf(c);
          if (chiffre === -1) {
            // Séparateur de milliers (espace fine), virgule décimale, signe
            return (
              <span key={i} className={cn("inline-block h-[1em] leading-none", /\s/.test(c) ? "w-[0.2em]" : "-mx-[0.12em] w-[0.5em] text-center")}>
                {/\s/.test(c) ? "" : c}
              </span>
            );
          }
          const rang = caracteres.length - i;
          return (
            <span key={i} className="relative inline-block h-[1em] w-[0.62em] overflow-hidden text-center">
              <span
                className="absolute inset-x-0 top-0 flex flex-col will-change-transform"
                style={{
                  transform: `translateY(${actif ? -chiffre : 0}em)`,
                  transition: immobile ? "none" : `transform ${1100 + rang * 90}ms cubic-bezier(0.22, 1, 0.36, 1) ${delai + i * 45}ms`,
                }}
              >
                {CHIFFRES.map((d) => (
                  <span key={d} className="block h-[1em] leading-none">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        })}
        {suffixe ? <span className="mb-[0.22em] ml-[0.3em] text-[0.42em] leading-none font-medium tracking-normal text-texte-doux">{suffixe}</span> : null}
      </span>
    </span>
  );
}
