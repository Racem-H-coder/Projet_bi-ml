import { DEGRADE_GRAVITE } from "@/components/charts/theme";

type Rvb = [number, number, number];

const ARRETS: Rvb[] = DEGRADE_GRAVITE.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);

/** Couleur du dégradé de gravité (bleu nuit → bleu → ambre → rouge) pour t ∈ [0, 1]. */
export function couleurGravite(t: number): Rvb {
  const x = Math.min(1, Math.max(0, t)) * (ARRETS.length - 1);
  const i = Math.min(ARRETS.length - 2, Math.floor(x));
  const f = x - i;
  const [a, b] = [ARRETS[i], ARRETS[i + 1]];
  return [0, 1, 2].map((c) => Math.round(a[c] + (b[c] - a[c]) * f)) as Rvb;
}

export function rvb(c: Rvb, alpha = 1): string {
  return alpha === 1 ? `rgb(${c.join(",")})` : `rgb(${c.join(",")} / ${alpha})`;
}

/** Dégradé CSS de la légende. */
export const DEGRADE_CSS = `linear-gradient(90deg, ${DEGRADE_GRAVITE.join(", ")})`;
