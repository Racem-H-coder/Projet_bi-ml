/** Formatage des nombres en français. Tous les chiffres affichés passent par ici. */

const ESPACE_FINE = "\u202f";

export function nombre(v: number | null | undefined, decimales = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(v);
}

/** Pourcentage à partir d'une valeur déjà exprimée en % (ex. 23,4). */
export function pourcent(v: number | null | undefined, decimales = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${nombre(v, decimales)}${ESPACE_FINE}%`;
}

/** Pourcentage à partir d'une proportion 0–1. */
export function proportion(v: number | null | undefined, decimales = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return pourcent(v * 100, decimales);
}

/** Variation signée (ex. « +2,4 % », « −1,1 % »). */
export function variation(v: number | null | undefined, decimales = 1, suffixe = `${ESPACE_FINE}%`): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const signe = v > 0 ? "+" : v < 0 ? "−" : "±";
  return `${signe}${nombre(Math.abs(v), decimales)}${suffixe}`;
}

/** Grand nombre abrégé (« 1,2 M », « 345 k »). */
export function abrege(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${nombre(v / 1_000_000, abs >= 10_000_000 ? 0 : 1)}${ESPACE_FINE}M`;
  if (abs >= 10_000) return `${nombre(v / 1_000, 0)}${ESPACE_FINE}k`;
  return nombre(v, 0);
}

/** Métrique de modèle : 3 décimales (0,341), sans zéro superflu au-delà. */
export function metrique(v: number | null | undefined, decimales = 3): string {
  return nombre(v, decimales);
}

export function heure(h: number): string {
  return `${String(h).padStart(2, "0")}${ESPACE_FINE}h`;
}

export function avecUnite(v: number | null | undefined, unite: string | null | undefined, decimales = 0): string {
  const base = nombre(v, decimales);
  return unite && base !== "—" ? `${base}${ESPACE_FINE}${unite}` : base;
}
