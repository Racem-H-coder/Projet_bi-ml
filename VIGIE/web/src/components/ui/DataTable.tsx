import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Colonne<T> {
  cle: string;
  titre: ReactNode;
  rendu: (ligne: T, index: number) => ReactNode;
  /** Colonne numérique : alignée à droite, en mono tabulaire. */
  numerique?: boolean;
  className?: string;
}

/**
 * Tableau sombre : en-têtes en signalétique, chiffres en mono alignés à droite,
 * ligne mise en avant (ex. le modèle champion) marquée d'un filet ambre.
 */
export function DataTable<T>({
  colonnes,
  lignes,
  cleLigne,
  legende,
  enAvant,
  className,
  dense = false,
}: {
  colonnes: Colonne<T>[];
  lignes: T[];
  cleLigne: (ligne: T, index: number) => string;
  /** Légende accessible du tableau (toujours renseignée). */
  legende: string;
  enAvant?: (ligne: T) => boolean;
  className?: string;
  dense?: boolean;
}) {
  return (
    // Focalisable : le tableau défile en largeur sur téléphone, le clavier doit pouvoir le faire aussi.
    <div
      role="group"
      aria-label={legende}
      tabIndex={0}
      className={cn("overflow-x-auto rounded-(--r-2) border border-bordure", className)}
      data-lenis-prevent-wheel
    >
      <table className="w-full border-collapse text-left text-[0.9rem]">
        <caption className="sr-only">{legende}</caption>
        <thead>
          <tr className="bg-fond-eleve">
            {colonnes.map((c) => (
              <th
                key={c.cle}
                scope="col"
                className={cn(
                  "border-b border-bordure px-4 py-3 signal text-[0.64rem] whitespace-nowrap text-texte-doux",
                  c.numerique && "text-right",
                  c.className,
                )}
              >
                {c.titre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => {
            const avant = enAvant?.(l) ?? false;
            return (
              <tr
                key={cleLigne(l, i)}
                className={cn("border-b border-bordure transition-colors last:border-b-0 hover:bg-fond-eleve/70", avant && "bg-accent/[0.06]")}
              >
                {colonnes.map((c, j) => (
                  <td
                    key={c.cle}
                    className={cn(
                      "px-4 align-baseline",
                      dense ? "py-2" : "py-3",
                      c.numerique && "text-right chiffre whitespace-nowrap",
                      avant && j === 0 && "shadow-[inset_2px_0_0_var(--accent)]",
                      c.className,
                    )}
                  >
                    {c.rendu(l, i)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
