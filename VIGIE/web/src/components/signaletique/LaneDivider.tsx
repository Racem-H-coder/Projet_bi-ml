"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Séparateur « marquage au sol » : une ligne discontinue dont les tirets avancent
 * avec le défilement de la page (stroke-dashoffset lié au scroll).
 */
export function LaneDivider({
  className,
  teinte = "marquage",
  double = false,
}: {
  className?: string;
  teinte?: "marquage" | "ambre";
  /** Ajoute une ligne continue de rive au-dessus. */
  double?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const immobile = useReducedMotion();
  // Toujours une valeur animée (même rendu serveur et client) ; le mouvement réduit fige le décalage à 0.
  const fige = useRef(false);
  useEffect(() => {
    fige.current = immobile === true;
  }, [immobile]);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const decalage = useTransform(scrollYProgress, (v) => (fige.current ? 0 : v * -360));

  return (
    <div ref={ref} aria-hidden className={cn("w-full", teinte === "ambre" ? "text-accent" : "text-texte", className)}>
      <svg className="block h-[10px] w-full overflow-visible" preserveAspectRatio="none">
        {double ? <line x1="0" x2="100%" y1="1" y2="1" stroke="currentColor" strokeWidth="1" opacity="0.18" /> : null}
        <motion.line
          x1="0"
          x2="100%"
          y1="8"
          y2="8"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="36 28"
          opacity="0.42"
          style={{ strokeDashoffset: decalage }}
        />
      </svg>
    </div>
  );
}
