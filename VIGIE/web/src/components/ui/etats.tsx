import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Chargement : bloc traversé par un marquage au sol qui défile. */
export function Squelette({ className, libelle = "Chargement en cours" }: { className?: string; libelle?: string }) {
  return (
    <div className={cn("squelette min-h-24", className)} role="status" aria-live="polite">
      <span className="sr-only">{libelle}</span>
    </div>
  );
}

/** Bandes de chantier rouge et blanc (barrière de route barrée). */
export function Barriere({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block h-3 rounded-[2px]", className)}
      style={{ background: "repeating-linear-gradient(-55deg, #ff3b30 0 14px, #f3f1ea 14px 28px)" }}
    />
  );
}

/** État vide : rien à afficher, avec la raison et la marche à suivre. */
export function EtatVide({ titre, children, action, className }: { titre: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-start gap-3 rounded-(--r-3) border border-dashed border-bordure-forte p-6 sm:p-8", className)}>
      <span className="signal text-texte-discret">Voie libre</span>
      <p className="font-titre text-titre-3">{titre}</p>
      {children ? <div className="max-w-[52ch] text-[0.95rem] text-texte-doux">{children}</div> : null}
      {action}
    </div>
  );
}

/** État d'erreur : « route barrée » locale, avec le message réel de l'erreur. */
export function EtatErreur({
  titre = "Route barrée",
  children,
  action,
  className,
}: {
  titre?: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-(--r-3) border border-danger/40 bg-surface", className)} role="alert">
      <Barriere className="rounded-none" />
      <div className="flex flex-col items-start gap-3 p-6 sm:p-8">
        <span className="signal text-danger-texte">Incident</span>
        <p className="font-titre text-titre-3">{titre}</p>
        {children ? <div className="max-w-[56ch] text-[0.95rem] text-texte-doux">{children}</div> : null}
        {action}
      </div>
    </div>
  );
}
