import type { ReactNode } from "react";

/**
 * Zone de défilement horizontal atteignable au clavier (règle axe « scrollable-region-focusable ») :
 * le tableau partagé reçoit `TABLE_DEFILABLE` (`overflow-visible`) et c'est ce conteneur, focalisable, qui défile.
 */
export function Defilable({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={libelle}
      tabIndex={0}
      className="overflow-x-auto rounded-(--r-2) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ia"
      data-lenis-prevent-wheel
    >
      {children}
    </div>
  );
}

export const TABLE_DEFILABLE = "overflow-visible";
