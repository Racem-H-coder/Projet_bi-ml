"use client";
import { useEffect, useMemo, useState } from "react";
import { api, type Entrees } from "@/lib/api";
import { nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { IdModele } from "@/types/modeles";

const HEURES = Array.from({ length: 24 }, (_, h) => h);

/** La même situation, heure par heure : 24 barres, l'heure choisie en évidence. Un clic choisit l'heure. */
export function ProfilJournee({ id, inputs, unite, choisir }: { id: IdModele; inputs: Entrees; unite: string; choisir: (heure: string) => void }) {
  const [valeurs, afficher] = useState<number[] | null>(null);
  const [survol, survoler] = useState<number | null>(null);
  // Tout sauf l'heure : changer d'heure ne recalcule pas la journée.
  const contexte = useMemo(() => JSON.stringify({ ...inputs, hour: "0" }), [inputs]);

  useEffect(() => {
    let actif = true;
    const t = window.setTimeout(() => {
      const base = JSON.parse(contexte) as Entrees;
      const lot = (debut: number) =>
        api.comparer(
          id,
          base,
          HEURES.slice(debut, debut + 12).map((h) => ({ nom: `${h} h`, inputs: { hour: String(h) } })),
        );
      Promise.all([lot(0), lot(12)])
        .then((r) => actif && afficher(r.flatMap((x) => x.scenarios.map((s) => Math.max(0, s.score)))))
        .catch(() => actif && afficher(null));
    }, 300);
    return () => {
      actif = false;
      clearTimeout(t);
    };
  }, [id, contexte]);

  if (!valeurs) return <div className="h-44" aria-hidden />;
  const max = Math.max(...valeurs, 1);
  const pic = valeurs.indexOf(Math.max(...valeurs)),
    creux = valeurs.indexOf(Math.min(...valeurs));
  const heure = Number(inputs.hour);
  const lue = survol ?? heure;
  return (
    <figure data-testid="profil-journee">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-[0.95rem] font-semibold text-texte">La même journée, heure par heure</span>
        <span className="chiffre text-[0.82rem] text-texte-doux">
          {lue} h : <span className="font-semibold text-texte">{nombre(valeurs[lue])}</span> {unite}
        </span>
      </figcaption>
      <div
        role="img"
        aria-label={`Estimation pour chaque heure de la journée. Maximum à ${pic} h : ${nombre(valeurs[pic])} ${unite}. Minimum à ${creux} h : ${nombre(valeurs[creux])} ${unite}.`}
        className="mt-4 flex h-28 items-end border-b border-bordure-forte"
        onPointerLeave={() => survoler(null)}
      >
        {valeurs.map((v, h) => (
          <span key={h} className="flex h-full flex-1 cursor-pointer items-end px-px" onPointerEnter={() => survoler(h)} onClick={() => choisir(String(h))}>
            <span
              className={cn(
                "block w-full rounded-t-[4px] transition-[height,background-color] duration-300",
                h === heure ? "bg-ia" : h === survol ? "bg-texte-doux" : "bg-donnee/55",
              )}
              style={{ height: `${Math.max(2, (v / max) * 100)}%` }}
            />
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between chiffre text-[0.72rem] text-texte-doux" aria-hidden>
        <span>0 h</span>
        <span>6 h</span>
        <span>12 h</span>
        <span>18 h</span>
        <span>23 h</span>
      </div>
      <p className="mt-2 text-[0.82rem] text-texte-doux">
        Le plus chargé : {pic} h. Le plus calme : {creux} h.
      </p>
    </figure>
  );
}
