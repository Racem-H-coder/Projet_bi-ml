"use client";

import * as Dialog from "@radix-ui/react-dialog";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Maximize2, X } from "lucide-react";
import { Squelette } from "@/components/ui/etats";

const Conversation = dynamic(() => import("@/components/copilote/Conversation"), {
  loading: () => <Squelette className="m-4 h-64" />,
});

/** Pictogramme du copilote : antenne émettrice (ondes), tracé maison. */
function Antenne() {
  return (
    <svg viewBox="0 0 24 24" className="size-[1.15rem]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <path d="M8.5 15.5a5 5 0 0 1 0-7m7 0a5 5 0 0 1 0 7M5.6 18.4a9 9 0 0 1 0-12.8m12.8 0a9 9 0 0 1 0 12.8" />
    </svg>
  );
}

/**
 * Bouton flottant du copilote : pastille ronde compacte qui s'étire au survol ou au focus pour révéler son libellé,
 * puis panneau latéral (Radix Dialog : focus piégé, Échap, retour du focus au bouton).
 */
export function CopiloteFab() {
  const chemin = usePathname();
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => setOuvert(false), [chemin]);
  if (chemin.startsWith("/copilote")) return null;
  return (
    <Dialog.Root open={ouvert} onOpenChange={setOuvert}>
      <Dialog.Trigger
        aria-label="Ouvrir le copilote"
        className="group/fab fixed right-4 bottom-4 z-30 flex h-12 max-w-12 items-center gap-2.5 overflow-hidden rounded-full border border-ia/45 bg-fond-eleve/90 pr-4 pl-[0.9rem] text-ia shadow-[0_10px_30px_-12px_rgb(0_0_0/0.8)] backdrop-blur-md transition-[max-width,box-shadow] duration-500 ease-(--sortie-douce) hover:max-w-48 hover:shadow-lueur-cyan focus-visible:max-w-48 data-[state=open]:max-w-12 sm:right-6 sm:bottom-6"
      >
        <span className="relative grid shrink-0 place-items-center">
          <Antenne />
          <span aria-hidden className="absolute -top-0.5 -right-0.5 size-1.5 animate-pouls rounded-full bg-ia" />
        </span>
        <span className="font-signal text-[0.72rem] font-bold tracking-[0.12em] whitespace-nowrap text-texte uppercase opacity-0 transition-opacity duration-300 group-hover/fab:opacity-100 group-focus-visible/fab:opacity-100">
          Copilote
        </span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[34rem] flex-col overflow-y-auto overscroll-contain border-l border-bordure-forte bg-fond shadow-[-30px_0_60px_-30px_rgb(0_0_0/0.8)] focus:outline-none"
          data-lenis-prevent
          // Un lien du copilote peut mener à la page déjà affichée (autre question du même thème) : le chemin ne change
          // pas, le panneau doit quand même se fermer pour laisser voir la réponse.
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a[href^="/"]')) setOuvert(false);
          }}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-bordure bg-fond-eleve px-4 py-3">
            <div className="flex items-center gap-2.5 text-ia">
              <Antenne />
              <Dialog.Title className="font-signal text-[0.78rem] font-bold tracking-[0.12em] text-texte uppercase">Copilote VIGIE</Dialog.Title>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href="/copilote"
                className="flex items-center gap-2 rounded-(--r-1) px-2.5 py-2 font-mono text-[0.72rem] text-texte-doux hover:bg-surface hover:text-texte"
              >
                <Maximize2 size={15} aria-hidden />
                Plein écran
              </Link>
              <Dialog.Close aria-label="Fermer le copilote" className="rounded-(--r-1) p-2 text-texte-doux hover:bg-surface hover:text-texte">
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>
          </div>
          <Dialog.Description className="sr-only">
            Conversation avec le copilote : les outils consultés s’affichent comme des étapes, avec leurs sources. Échap pour fermer.
          </Dialog.Description>
          <Conversation compact />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
