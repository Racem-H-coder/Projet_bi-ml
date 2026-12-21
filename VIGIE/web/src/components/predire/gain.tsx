import type { MetriquePrincipale } from "@/types/modeles";
import { Temoin } from "@/components/ui/WarningLight";
import { metrique, nombre, proportion } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Règle du voyant des modèles, affichée telle quelle sur le site.
 * Gain normalisé = part de l'écart entre la référence (baseline) et le score parfait que le modèle comble :
 *   (modèle − référence) / (parfait − référence), avec parfait = 1 pour PR-AUC et Macro-F1, 0 pour la MAE.
 */
export const SEUIL_VOYANT = 0.3;

export const REGLE_VOYANT = `Voyant vert si le modèle comble au moins ${proportion(SEUIL_VOYANT, 0)} de l’écart entre la référence et le score parfait sur sa métrique principale (PR-AUC ou Macro-F1 : parfait = 1 ; MAE : parfait = 0). Voyant ambre en dessous : le modèle bat la référence, mais modestement.`;

/** Métrique : trois décimales, une seule au-delà de 100 (MAE en véh/h). */
export const fmtMetrique = (v: number | null | undefined) => (v !== null && v !== undefined && Math.abs(v) >= 100 ? nombre(v, 1) : metrique(v));

export function gainNormalise(m: MetriquePrincipale): number | null {
  if (m.baseline === null) return null;
  const parfait = m.nom === "MAE" ? 0 : 1;
  if (parfait === m.baseline) return null;
  return (m.valeur - m.baseline) / (parfait - m.baseline);
}

export const convaincant = (m: MetriquePrincipale) => (gainNormalise(m) ?? -1) >= SEUIL_VOYANT;

/**
 * Réglette « référence → parfait » : position du modèle sur l'écart à combler, repère du seuil de la règle.
 */
export function Reglette({ m, className }: { m: MetriquePrincipale; className?: string }) {
  const g = gainNormalise(m);
  if (g === null) return <p className={cn("text-xs text-texte-doux", className)}>Référence indisponible dans les fichiers de l’équipe.</p>;
  const vert = g >= SEUIL_VOYANT;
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
        <span className="absolute -top-1 -bottom-1 w-px bg-texte-doux" style={{ left: `${SEUIL_VOYANT * 100}%` }} />
      </div>
      <div className="relative mt-1 h-4 text-[0.66rem] text-texte-discret" aria-hidden>
        <span className="absolute left-0">référence</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${SEUIL_VOYANT * 100}%` }}>
          seuil
        </span>
        <span className="absolute right-0">parfait</span>
      </div>
    </div>
  );
}
