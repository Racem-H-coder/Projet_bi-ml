"use client";

/**
 * Primitives d'interface (Radix, à la manière de shadcn/ui) entièrement rethémées « route de nuit » :
 * aucun gris par défaut, focus ambre, verre fumé pour tout ce qui flotte.
 */

import * as SelectPrimitive from "@radix-ui/react-select";
import * as SliderPrimitive from "@radix-ui/react-slider";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/* ----------------------------------------------------------------------- Infobulle */

export function FournisseurInfobulles({ children }: { children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={180} skipDelayDuration={300}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

export function Infobulle({ contenu, children, cote = "top" }: { contenu: ReactNode; children: ReactNode; cote?: "top" | "right" | "bottom" | "left" }) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={cote}
          sideOffset={8}
          collisionPadding={12}
          className="z-[80] max-w-[18rem] rounded-(--r-2) px-3 py-2 text-[0.8rem] leading-snug text-texte shadow-[0_18px_40px_-16px_rgb(0_0_0/0.9)] verre data-[state=delayed-open]:animate-[apparition_180ms_var(--sortie-douce)]"
        >
          {contenu}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/* ----------------------------------------------------------------------- Liste déroulante */

export interface OptionListe {
  valeur: string;
  libelle: string;
  /** Texte secondaire à droite (code d'origine, fréquence…). */
  detail?: string;
}

export function Liste({
  valeur,
  onChange,
  options,
  id,
  placeholder = "Choisir…",
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
}: {
  valeur: string;
  onChange: (v: string) => void;
  options: OptionListe[];
  id?: string;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  return (
    <SelectPrimitive.Root value={valeur} onValueChange={onChange}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        className={cn(
          "group flex h-11 w-full items-center justify-between gap-3 rounded-(--r-2) border bg-fond-eleve px-3.5 text-left text-[0.92rem] text-texte",
          "transition-colors duration-300 hover:border-bordure-forte data-[placeholder]:text-texte-discret data-[state=open]:border-ia",
          className,
        )}
      >
        <span className="min-w-0 truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <svg viewBox="0 0 12 12" className="size-3 shrink-0 text-texte-doux transition-transform duration-300 group-data-[state=open]:rotate-180" aria-hidden>
            <path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
          </svg>
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          data-lenis-prevent
          className="z-[80] max-h-[min(22rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] min-w-[14rem] overflow-hidden rounded-(--r-2) shadow-[0_24px_60px_-20px_rgb(0_0_0/0.95)] verre"
        >
          <SelectPrimitive.Viewport className="p-1.5">
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.valeur}
                value={o.valeur}
                className="relative flex cursor-pointer items-baseline justify-between gap-4 rounded-[7px] py-2 pr-3 pl-7 text-[0.9rem] leading-snug text-texte outline-none select-none data-[highlighted]:bg-ia/12 data-[highlighted]:text-texte data-[state=checked]:text-ia"
              >
                <SelectPrimitive.ItemIndicator className="absolute top-1/2 left-2.5 -translate-y-1/2">
                  <span className="block size-1.5 rounded-full bg-ia shadow-[0_0_8px_var(--ia)]" />
                </SelectPrimitive.ItemIndicator>
                <SelectPrimitive.ItemText>{o.libelle}</SelectPrimitive.ItemText>
                {o.detail ? <span className="shrink-0 chiffre text-[0.72rem] text-texte-discret">{o.detail}</span> : null}
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/* ----------------------------------------------------------------------- Curseur */

export function Curseur({
  valeur,
  onChange,
  min,
  max,
  pas = 1,
  teinte = "cyan",
  className,
  ...aria
}: {
  valeur: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  pas?: number;
  teinte?: "cyan" | "ambre";
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-valuetext"?: string;
}) {
  const couleur = teinte === "cyan" ? "var(--ia)" : "var(--accent)";
  return (
    <SliderPrimitive.Root
      value={[valeur]}
      min={min}
      max={max}
      step={pas}
      onValueChange={([v]) => onChange(v)}
      className={cn("relative flex h-6 w-full touch-none items-center select-none", className)}
    >
      <SliderPrimitive.Track className="relative h-[3px] grow overflow-hidden rounded-full bg-grille">
        <SliderPrimitive.Range className="absolute h-full rounded-full" style={{ background: couleur, boxShadow: `0 0 10px ${couleur}` }} />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        {...aria}
        className="block size-[18px] rounded-full border-2 bg-fond transition-[box-shadow,transform] duration-200 hover:scale-110 focus-visible:outline-offset-4"
        style={{
          borderColor: couleur,
          boxShadow: `0 0 0 4px color-mix(in srgb, ${couleur} 16%, transparent), 0 0 14px color-mix(in srgb, ${couleur} 70%, transparent)`,
        }}
      />
    </SliderPrimitive.Root>
  );
}

/* ----------------------------------------------------------------------- Onglets */

export const Onglets = TabsPrimitive.Root;

export function ListeOnglets({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={cn("flex items-end gap-1 overflow-x-auto border-b border-bordure", className)} {...props} />;
}

export function Onglet({ className, children, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "relative -mb-px shrink-0 px-4 py-3.5 signal text-[0.72rem] text-texte-doux transition-colors duration-300 hover:text-texte",
        "after:absolute after:inset-x-3 after:-bottom-px after:h-[2px] after:origin-left after:scale-x-0 after:bg-accent after:shadow-[0_0_12px_var(--accent)] after:transition-transform after:duration-500 after:ease-(--sortie-douce) data-[state=active]:text-accent data-[state=active]:after:scale-x-100",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
      {...props}
    >
      {children}
    </TabsPrimitive.Trigger>
  );
}

export function PanneauOnglet({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("pt-6 focus-visible:outline-offset-8", className)} {...props} />;
}

/* ----------------------------------------------------------------------- Étiquette */

type TeinteEtiquette = "neutre" | "ambre" | "cyan" | "rouge" | "vert" | "bleu";
const etiquettes: Record<TeinteEtiquette, string> = {
  neutre: "border-bordure-forte text-texte-doux",
  ambre: "border-accent/45 text-accent-texte bg-accent/8",
  cyan: "border-ia/45 text-ia bg-ia/8",
  rouge: "border-danger/50 text-danger-texte bg-danger/8",
  vert: "border-positif/45 text-positif bg-positif/8",
  bleu: "border-donnee/50 text-donnee-texte bg-donnee/10",
};

export function Etiquette({ children, teinte = "neutre", className }: { children: ReactNode; teinte?: TeinteEtiquette; className?: string }) {
  return (
    <span
      className={cn("inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 signal text-[0.62rem] whitespace-nowrap", etiquettes[teinte], className)}
    >
      {children}
    </span>
  );
}
