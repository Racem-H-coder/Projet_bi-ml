import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Teinte = "cyan" | "ambre" | "neutre";

const teintes: Record<Teinte, string> = {
  cyan: "[--hud:var(--ia)]",
  ambre: "[--hud:var(--accent)]",
  neutre: "[--hud:var(--texte-doux)]",
};

/**
 * Panneau HUD : verre fumé, lignes de balayage, équerres aux quatre coins,
 * en-tête en signalétique. Réservé aux zones « instrument » (prédiction, copilote, légendes de carte).
 */
export function HudPanel({
  titre,
  repere,
  actions,
  children,
  teinte = "cyan",
  className,
  corpsClassName,
  as: Balise = "section",
}: {
  titre?: ReactNode;
  /** Petit repère technique à droite du titre (ex. « CH-01 », « 412 ms »). */
  repere?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  teinte?: Teinte;
  className?: string;
  corpsClassName?: string;
  as?: "section" | "div" | "aside" | "article";
}) {
  return (
    <Balise className={cn("balayage relative rounded-(--r-3) verre", teintes[teinte], className)}>
      {/* Équerres */}
      {(
        [
          "top-0 left-0 border-t border-l rounded-tl-(--r-3)",
          "top-0 right-0 border-t border-r rounded-tr-(--r-3)",
          "bottom-0 left-0 border-b border-l rounded-bl-(--r-3)",
          "bottom-0 right-0 border-b border-r rounded-br-(--r-3)",
        ] as const
      ).map((c) => (
        <span key={c} aria-hidden className={cn("pointer-events-none absolute z-[1] size-4 border-(--hud) opacity-70", c)} />
      ))}
      {titre || actions || repere ? (
        <header className="relative z-[1] flex items-center gap-3 border-b border-(--verre-bord) px-5 py-3.5 sm:px-6">
          <span aria-hidden className="size-1.5 rounded-full bg-(--hud) shadow-[0_0_10px_1px_var(--hud)]" />
          {titre ? <h3 className="signal font-signal text-[0.72rem] font-bold text-texte">{titre}</h3> : null}
          {repere ? <span className="ml-auto chiffre text-[0.7rem] text-texte-discret">{repere}</span> : null}
          {actions ? <div className={cn("flex items-center gap-2", !repere && "ml-auto")}>{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn("relative z-[1] p-5 sm:p-6", corpsClassName)}>{children}</div>
    </Balise>
  );
}
