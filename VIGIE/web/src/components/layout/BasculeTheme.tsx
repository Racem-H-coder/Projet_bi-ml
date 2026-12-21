"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Theme = "nuit" | "jour";
const CLE = "vigie-theme";

/** Bascule Nuit / Jour, à la manière d'une commande de phares. La nuit est le mode par défaut. */
export function BasculeTheme({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>("nuit");

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "jour" ? "jour" : "nuit");
  }, []);

  function basculer() {
    const suivant: Theme = theme === "nuit" ? "jour" : "nuit";
    setTheme(suivant);
    if (suivant === "jour") document.documentElement.dataset.theme = "jour";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem(CLE, suivant);
    } catch {
      /* stockage indisponible : le choix vaut pour la page courante */
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === "jour"}
      aria-label="Mode jour"
      onClick={basculer}
      className={cn(
        "relative flex h-9 w-[4.25rem] items-center rounded-full border border-bordure-forte px-1 text-texte-doux transition-colors hover:text-texte",
        className,
      )}
    >
      <span
        className={cn(
          "absolute top-1/2 size-7 -translate-y-1/2 rounded-full bg-accent shadow-lueur-ambre transition-[left] duration-500 ease-(--sortie-douce)",
          theme === "jour" ? "left-[calc(100%-1.75rem-3px)]" : "left-[3px]",
        )}
        aria-hidden
      />
      {/* Lune (feux de position) et soleil */}
      <svg viewBox="0 0 16 16" className={cn("relative z-[1] ml-[5px] size-4", theme === "nuit" && "text-accent-encre")} aria-hidden>
        <path d="M11.5 10.5A5.5 5.5 0 0 1 6 3a5.5 5.5 0 1 0 6.9 6.9c-.4.3-.9.5-1.4.6Z" fill="currentColor" />
      </svg>
      <svg viewBox="0 0 16 16" className={cn("relative z-[1] mr-[5px] ml-auto size-4", theme === "jour" && "text-accent-encre")} aria-hidden>
        <circle cx="8" cy="8" r="3" fill="currentColor" />
        <path
          d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
