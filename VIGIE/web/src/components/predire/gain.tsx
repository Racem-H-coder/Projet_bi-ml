import type { MetriquePrincipale } from "@/types/modeles";
import { NOM_FIABILITE, SEUIL_FIABLE, SEUIL_INDICATIF, fiabilite, gainNormalise } from "@/config/questions";
import { Etiquette } from "@/components/ui/primitives";
import { Temoin } from "@/components/ui/WarningLight";
import { metrique, nombre, proportion } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Règle des niveaux de fiabilité, affichée telle quelle sur le site. */
export const REGLE_FIABILITE = `On mesure la part de l’écart entre une réponse naïve (toujours la même) et une réponse parfaite que le modèle comble sur des données qu’il n’a jamais vues : au moins ${proportion(SEUIL_FIABLE, 0)} = fiable, au moins ${proportion(SEUIL_INDICATIF, 0)} = indicatif, en dessous = peu précis.`;

const TEINTES = { fiable: "vert", indicatif: "cyan", limite: "ambre" } as const;

export function EtiquetteFiabilite({ m }: { m: MetriquePrincipale }) {
  const f = fiabilite(m);
  return <Etiquette teinte={TEINTES[f]}>{NOM_FIABILITE[f]}</Etiquette>;
}

/** Métrique : trois décimales, une seule au-delà de 100 (MAE en véh/h). */
export const fmtMetrique = (v: number | null | undefined) => (v !== null && v !== undefined && Math.abs(v) >= 100 ? nombre(v, 1) : metrique(v));

/**
 * Réglette « référence → parfait » : position du modèle sur l'écart à combler, repère du seuil de la règle.
 */
export function Reglette({ m, className }: { m: MetriquePrincipale; className?: string }) {
  const g = gainNormalise(m);
  if (g === null) return <p className={cn("text-xs text-texte-doux", className)}>Référence indisponible dans les fichiers de l’équipe.</p>;
  const vert = g >= SEUIL_INDICATIF;
  const largeur = Math.max(0, Math.min(1, g)) * 100;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex items-center justify-between gap-2 text-[0.72rem] text-texte-doux">
        <span>
          Référence <span className="chiffre text-texte">{fmtMetrique(m.baseline)}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Temoin etat={vert ? "ok" : "attention"} />
          <span className="chiffre font-semibold text-texte">{proportion(g, 0)}</span>
          <span>de l’écart comblé</span>
        </span>
      </div>
      <div className="relative mt-2 h-1.5 rounded-full bg-grille" aria-hidden>
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${largeur}%`,
            background: vert ? "var(--positif)" : "var(--accent)",
            boxShadow: `0 0 10px ${vert ? "var(--positif)" : "var(--accent)"}`,
          }}
        />
        <span className="absolute -top-1 -bottom-1 w-px bg-texte-doux" style={{ left: `${SEUIL_INDICATIF * 100}%` }} />
      </div>
      <div className="relative mt-1 h-4 text-[0.66rem] text-texte-discret" aria-hidden>
        <span className="absolute left-0">référence</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${SEUIL_INDICATIF * 100}%` }}>
          seuil
        </span>
        <span className="absolute right-0">parfait</span>
      </div>
    </div>
  );
}
