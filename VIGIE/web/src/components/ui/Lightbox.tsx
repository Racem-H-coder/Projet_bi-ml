"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface Figure {
  src: string;
  titre: string;
  /** Légende ou source (notebook d'origine…). */
  legende?: string;
}

/**
 * Galerie de figures (sorties des notebooks) avec agrandissement plein écran.
 * Les figures matplotlib ont un fond clair : elles sont présentées comme des tirages posés sur le fond sombre.
 */
export function GalerieFigures({ figures, className, colonnes = 3 }: { figures: Figure[]; className?: string; colonnes?: 2 | 3 | 4 }) {
  const [index, setIndex] = useState<number | null>(null);
  const ouvert = index !== null;
  const courant = index === null ? null : figures[index];

  const aller = useCallback((delta: number) => setIndex((i) => (i === null ? i : (i + delta + figures.length) % figures.length)), [figures.length]);

  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") aller(1);
      if (e.key === "ArrowLeft") aller(-1);
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [ouvert, aller]);

  if (!figures.length) return null;
  const grille = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[colonnes];

  return (
    <Dialog.Root open={ouvert} onOpenChange={(o) => !o && setIndex(null)}>
      <ul className={cn("grid gap-4", grille, className)}>
        {figures.map((f, i) => (
          <li key={f.src}>
            <button
              type="button"
              onClick={() => setIndex(i)}
              className="group block w-full overflow-hidden rounded-(--r-2) border border-bordure bg-surface text-left transition-[border-color,transform] duration-500 ease-(--sortie-douce) hover:-translate-y-0.5 hover:border-accent/60"
              aria-label={`Agrandir la figure : ${f.titre}`}
            >
              <span className="relative block aspect-[4/3] overflow-hidden bg-[#f4f2ec]">
                <Image
                  src={f.src}
                  alt={f.titre}
                  fill
                  sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 92vw"
                  className="object-contain p-2 transition-transform duration-700 ease-(--sortie-douce) group-hover:scale-[1.03]"
                />
              </span>
              <span className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-[0.86rem] leading-snug text-texte">{f.titre}</span>
                <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-texte-discret transition-colors group-hover:text-accent" aria-hidden>
                  <path d="M9.5 2H14v4.5M14 2 8.8 7.2M6.5 14H2V9.5M2 14l5.2-5.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-[rgb(5_6_8/0.9)] backdrop-blur-md" />
        <Dialog.Content data-lenis-prevent className="fixed inset-0 z-[91] flex flex-col p-4 outline-none sm:p-8" aria-describedby={undefined}>
          <div className="flex items-center gap-4 pb-4">
            <Dialog.Title className="font-signal text-[0.8rem] font-bold tracking-[0.12em] text-marquage uppercase">{courant?.titre}</Dialog.Title>
            <span className="ml-auto chiffre text-[0.75rem] text-beton">
              {index !== null ? `${String(index + 1).padStart(2, "0")} / ${String(figures.length).padStart(2, "0")}` : ""}
            </span>
            <Dialog.Close
              className="border-bordure-graphite grid size-10 place-items-center rounded-full border text-marquage transition-colors hover:text-ambre"
              aria-label="Fermer"
            >
              <svg viewBox="0 0 14 14" className="size-3.5" aria-hidden>
                <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
              </svg>
            </Dialog.Close>
          </div>
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-(--r-2) bg-[#f4f2ec]">
            {courant ? <Image src={courant.src} alt={courant.titre} fill sizes="100vw" className="object-contain p-3 sm:p-6" priority /> : null}
          </div>
          <div className="flex items-center justify-between gap-4 pt-4">
            <p className="text-[0.85rem] text-beton">{courant?.legende}</p>
            {figures.length > 1 ? (
              <div className="flex gap-2">
                {([-1, 1] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => aller(d)}
                    className="border-bordure-graphite grid size-10 place-items-center rounded-full border text-marquage transition-colors hover:border-ambre hover:text-ambre"
                    aria-label={d === -1 ? "Figure précédente" : "Figure suivante"}
                  >
                    <svg viewBox="0 0 14 14" className={cn("size-3.5", d === -1 && "rotate-180")} aria-hidden>
                      <path d="M4.5 2 10 7l-5.5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
                    </svg>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
