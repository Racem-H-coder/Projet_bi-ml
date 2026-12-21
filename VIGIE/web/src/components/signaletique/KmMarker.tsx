import { cn } from "@/lib/utils";

type Teinte = "ambre" | "cyan" | "rouge" | "bleu";

const teintes: Record<Teinte, string> = {
  ambre: "bg-accent text-accent-encre",
  cyan: "bg-ia text-ia-encre",
  rouge: "bg-danger text-danger-encre",
  bleu: "bg-donnee text-donnee-encre",
};

/**
 * Borne kilométrique : calotte colorée (« PK ») sur un fût clair portant le numéro.
 * Remplace le numéro de section classique.
 */
export function KmMarker({
  numero,
  libelle,
  teinte = "ambre",
  className,
}: {
  numero: number | string;
  /** Titre court affiché à côté de la borne, en signalétique. */
  libelle?: string;
  teinte?: Teinte;
  className?: string;
}) {
  const n = typeof numero === "number" ? String(numero).padStart(2, "0") : numero;
  return (
    <span className={cn("inline-flex items-center gap-4", className)}>
      <span
        className="relative inline-flex w-[2.6rem] shrink-0 flex-col overflow-hidden rounded-t-[1.3rem] rounded-b-[3px] shadow-[0_10px_24px_-10px_rgb(0_0_0/0.9)]"
        aria-hidden={libelle ? true : undefined}
        role={libelle ? undefined : "img"}
        aria-label={libelle ? undefined : `Point kilométrique ${n}`}
      >
        <span
          className={cn(
            "flex h-[1.35rem] items-end justify-center pb-[3px] font-signal text-[0.6rem] leading-none font-bold tracking-[0.12em]",
            teintes[teinte],
          )}
        >
          PK
        </span>
        <span className="flex h-[1.55rem] items-center justify-center bg-marquage chiffre text-[0.95rem] leading-none font-bold text-[#0A0C0F]">{n}</span>
      </span>
      {libelle ? (
        <span className="signal text-texte-doux">
          <span className="sr-only">Point kilométrique {n} — </span>
          {libelle}
        </span>
      ) : null}
    </span>
  );
}
