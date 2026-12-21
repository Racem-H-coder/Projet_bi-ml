import type { CSSProperties, ReactNode } from "react";
import { borner, cn } from "@/lib/utils";

type Etat = "hausse" | "baisse" | "neutre" | "ok" | "attention" | "alerte" | "ia";

const palette: Record<Etat, { rvb: string; texte: string }> = {
  hausse: { rvb: "255 59 48", texte: "text-danger-texte" },
  alerte: { rvb: "255 59 48", texte: "text-danger-texte" },
  baisse: { rvb: "53 224 210", texte: "text-ia" },
  ia: { rvb: "53 224 210", texte: "text-ia" },
  ok: { rvb: "61 220 132", texte: "text-positif" },
  attention: { rvb: "255 176 32", texte: "text-accent-texte" },
  neutre: { rvb: "140 150 163", texte: "text-texte-doux" },
};

/** Pictogrammes de tableau de bord, dessinés pour le sujet (pas d'icônes génériques). */
export const pictos = {
  /** Voyant générique : triangle d'avertissement. */
  avertissement: <path d="M12 3.5 21.5 20h-19L12 3.5Zm0 6v5m0 2.6v.2" />,
  vitesse: <path d="M4.5 17a8.5 8.5 0 1 1 15 0M12 13.5l4-5.5M12 15.2a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8Z" />,
  route: <path d="M7 21 9.5 3h5L17 21M12 5v2.5m0 3V13m0 3v3" />,
  meteo: <path d="M7 15.5a4 4 0 0 1 .6-7.95A5.5 5.5 0 0 1 18 9a3.4 3.4 0 0 1-.5 6.5H7Zm2 3-1 2.5m5-2.5-1 2.5m5-2.5-1 2.5" />,
  lumiere: <path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" />,
  temps: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3.2 2" />,
  vehicule: (
    <path d="M3.5 16.5v-3.3l2-5.2h13l2 5.2v3.3M3.5 13.5h17M6.5 19a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Zm11 0a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z" />
  ),
  conducteur: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-6.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm-8.6-3h6.1m5 0h6.1M12 14.5V21" />,
  victime: <path d="M12 7.2a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2ZM8 21l1.2-6L7.5 12l1.8-3.5h5.4L16.5 12l-1.7 3L16 21M12 11v4" />,
  jonction: <path d="M12 21V11m0 0L5 4m7 7 7-7M5 4v4m0-4h4m10 0v4m0-4h-4" />,
  lieu: <path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 1 0-13 0c0 5 6.5 11 6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />,
  trafic: (
    <path d="M8 3h8v18H8V3Zm4 5.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Zm0 5.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Zm0 5.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z" />
  ),
} as const;

export type NomPicto = keyof typeof pictos;

export function Picto({ nom, className }: { nom: NomPicto; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("size-5", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {pictos[nom]}
    </svg>
  );
}

export interface WarningLightProps {
  libelle: ReactNode;
  /** Valeur de la variable pour cette prédiction (ex. « Nuit, sans éclairage »). */
  valeur?: ReactNode;
  /** Mesure affichée à droite, déjà formatée (ex. « +4,2 pts »). */
  mesure?: ReactNode;
  /** Intensité lumineuse, 0 à 1. */
  intensite?: number;
  etat?: Etat;
  picto?: NomPicto;
  className?: string;
}

/**
 * Voyant de tableau de bord : un témoin dont l'éclat suit le poids du facteur,
 * rouge quand il pousse la prédiction à la hausse, cyan à la baisse.
 */
export function WarningLight({ libelle, valeur, mesure, intensite = 1, etat = "attention", picto = "avertissement", className }: WarningLightProps) {
  const i = borner(intensite, 0, 1);
  const { rvb, texte } = palette[etat];
  const style = {
    "--rvb": rvb,
    "--i": i.toFixed(3),
  } as CSSProperties;
  return (
    <div className={cn("flex items-center gap-4", className)} style={style}>
      <span
        className={cn("relative grid size-11 shrink-0 place-items-center rounded-(--r-2) border", texte)}
        style={{
          borderColor: `rgb(var(--rvb) / ${0.18 + i * 0.5})`,
          background: `radial-gradient(circle at 50% 40%, rgb(var(--rvb) / ${0.06 + i * 0.26}), rgb(var(--rvb) / 0.03) 70%)`,
          boxShadow: `0 0 ${6 + i * 22}px -4px rgb(var(--rvb) / ${i * 0.7}), inset 0 0 ${4 + i * 10}px rgb(var(--rvb) / ${i * 0.25})`,
        }}
      >
        <Picto nom={picto} className="size-[1.35rem]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-[0.95rem] leading-tight font-medium text-texte">{libelle}</span>
          {mesure ? <span className={cn("shrink-0 chiffre text-[0.85rem] font-semibold", texte)}>{mesure}</span> : null}
        </span>
        {valeur ? <span className="mt-0.5 block truncate text-[0.82rem] leading-tight text-texte-doux">{valeur}</span> : null}
        <span className="mt-2 block h-[3px] overflow-hidden rounded-full bg-grille" aria-hidden>
          <span
            className="block h-full rounded-full transition-[width] duration-700 ease-(--sortie-douce)"
            style={{ width: `${Math.max(4, i * 100)}%`, background: `rgb(var(--rvb))`, boxShadow: `0 0 10px rgb(var(--rvb) / 0.8)` }}
          />
        </span>
      </span>
    </div>
  );
}

/** Petit témoin rond (statut d'un modèle, d'une connexion…). */
export function Temoin({ etat = "ok", pulse = false, className }: { etat?: Etat; pulse?: boolean; className?: string }) {
  const { rvb } = palette[etat];
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-full", pulse && "animate-pouls", className)}
      style={{ background: `rgb(${rvb})`, boxShadow: `0 0 0 3px rgb(${rvb} / 0.16), 0 0 12px 1px rgb(${rvb} / 0.8)` }}
    />
  );
}
