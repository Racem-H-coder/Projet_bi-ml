import { cn } from "@/lib/utils";
import { site } from "@/config/site";

/**
 * Wordmark VIGIE en Clash Display. Le premier « I » est un fût surmonté d'un feu ambre :
 * la vigie, celle qui veille sur la route.
 */
export function Logo({ className, avecBaseline = false }: { className?: string; avecBaseline?: boolean }) {
  return (
    <span className={cn("inline-flex items-baseline gap-3 select-none", className)} aria-label={site.titre} role="img">
      <span aria-hidden className="inline-flex items-baseline font-titre text-[1.35em] leading-none font-semibold tracking-[-0.01em]">
        <span>V</span>
        <span className="relative mx-[0.075em] inline-block h-[0.72em] w-[0.135em] self-baseline">
          <span className="absolute inset-x-0 bottom-0 h-[0.5em] rounded-[1px] bg-current" />
          <span className="absolute top-0 left-1/2 size-[0.17em] -translate-x-1/2 rounded-full bg-ambre shadow-[0_0_0.5em_0.05em_rgb(255_176_32/0.9),0_0_1.4em_0.2em_rgb(255_176_32/0.45)]" />
        </span>
        <span>GIE</span>
      </span>
      {avecBaseline ? (
        <span aria-hidden className="hidden translate-y-[-0.1em] signal text-[0.62rem] text-texte-doux sm:inline">
          {site.baseline}
        </span>
      ) : null}
    </span>
  );
}

/** Pictogramme seul (favicon, bouton flottant) : le fût et son feu. */
export function LogoPicto({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#0A0C0F" />
      <rect x="13.5" y="13" width="5" height="13" rx="1" fill="#F3F1EA" />
      <circle cx="16" cy="7.5" r="6" fill="#FFB020" opacity="0.22" />
      <circle cx="16" cy="7.5" r="3.2" fill="#FFB020" />
    </svg>
  );
}
