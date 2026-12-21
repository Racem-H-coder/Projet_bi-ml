"use client";
import { useState } from "react";
import { api, ErreurApi } from "@/lib/api";
import type { FicheModele } from "@/types/modeles";
import { DataTable } from "@/components/ui/DataTable";
import { Etiquette } from "@/components/ui/primitives";
import { metrique, nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Defilable, TABLE_DEFILABLE } from "./Defilable";
import { nomChamp } from "./libelles";

/** Lecture CSV minimale (guillemets doublés, virgules dans les valeurs entre guillemets). */
function lireCsv(texte: string): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [],
    champ = "",
    guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"' && texte[i + 1] === '"') {
        champ += '"';
        i++;
      } else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === ",") {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ);
      if (ligne.some((x) => x !== "")) lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  if (champ !== "" || ligne.length) {
    ligne.push(champ);
    lignes.push(ligne);
  }
  return lignes;
}

const SORTIES = /^(prediction|libelle|proba_.+|seuil|intervalle_bas|intervalle_haut)$/;

export default function Lot({ fiche: m }: { fiche: FicheModele }) {
  const [fichier, choisir] = useState<File | null>(null),
    [message, informer] = useState<{ texte: string; erreur: boolean } | null>(null),
    [apercu, montrer] = useState<{ colonnes: string[]; lignes: string[][]; total: number } | null>(null),
    [attente, patienter] = useState(false);

  async function calculer() {
    if (!fichier) return;
    patienter(true);
    informer(null);
    montrer(null);
    try {
      const csv = await api.lot(m.id, fichier);
      const [entete, ...corps] = lireCsv(csv);
      const indices = entete.map((c, i) => [c, i] as const).filter(([c]) => SORTIES.test(c));
      montrer({ colonnes: indices.map(([c]) => c), lignes: corps.slice(0, 5).map((l) => indices.map(([, i]) => l[i] ?? "")), total: corps.length });
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `predictions_${m.id}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      informer({
        texte: `${nombre(corps.length)} ligne${corps.length > 1 ? "s" : ""} prédite${corps.length > 1 ? "s" : ""} : le CSV est téléchargé.`,
        erreur: false,
      });
    } catch (e) {
      const detail = e instanceof ErreurApi && e.erreurs.length ? ` (${e.erreurs.map((x) => `${x.champ} : ${x.message}`).join(" · ")})` : "";
      informer({ texte: (e as Error).message + detail, erreur: true });
    } finally {
      patienter(false);
    }
  }

  const etape = "grid size-7 shrink-0 place-items-center rounded-full border border-bordure-forte chiffre text-[0.78rem] text-texte";
  return (
    <section aria-labelledby="titre-lot" className="mt-20 border-t border-bordure pt-12">
      <p className="signal text-[0.66rem] text-texte-doux">Plusieurs scénarios d’un coup</p>
      <h2 id="titre-lot" className="mt-2 text-titre-2">
        Prédire sur un lot CSV
      </h2>
      <ol className="mt-10 grid items-start gap-6 lg:grid-cols-3">
        <li className="rounded-(--r-3) border border-bordure bg-fond-eleve p-5">
          <p className="flex items-center gap-3 font-semibold text-texte">
            <span className={etape}>1</span> Récupérer le gabarit
          </p>
          <p className="mt-3 text-[0.85rem] text-texte-doux">
            Une ligne d’exemple aux valeurs par défaut, avec les {nombre(m.inputs.length)} colonnes attendues :
          </p>
          <p className="mt-3 flex flex-wrap gap-1.5">
            {m.inputs.map((c) => (
              <span key={c.name} title={nomChamp(c.name)} className="rounded-[5px] border border-bordure px-1.5 py-0.5 chiffre text-[0.7rem] text-texte-doux">
                {c.name}
              </span>
            ))}
          </p>
          <a
            className="mt-4 inline-flex h-10 items-center rounded-(--r-1) border border-ia/60 px-4 text-[0.82rem] font-semibold text-ia hover:bg-ia/10"
            href={api.urlModeleCsv(m.id)}
          >
            Télécharger le gabarit CSV
          </a>
        </li>
        <li className="rounded-(--r-3) border border-bordure bg-fond-eleve p-5">
          <p className="flex items-center gap-3 font-semibold text-texte">
            <span className={etape}>2</span> Déposer votre fichier
          </p>
          <label
            className={cn(
              "mt-4 flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-(--r-2) border border-dashed p-4 text-center text-[0.85rem] transition-colors focus-within:border-ia hover:border-ia",
              fichier ? "border-ia/60 text-texte" : "border-bordure-forte text-texte-doux",
            )}
          >
            <span>{fichier ? fichier.name : "Choisir un fichier .csv"}</span>
            <span className="text-[0.74rem] text-texte-doux">Catégories en texte, nombres vides si inconnus</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                choisir(e.target.files?.[0] ?? null);
                informer(null);
                montrer(null);
              }}
            />
          </label>
        </li>
        <li className="rounded-(--r-3) border border-bordure bg-fond-eleve p-5">
          <p className="flex items-center gap-3 font-semibold text-texte">
            <span className={etape}>3</span> Calculer et exporter
          </p>
          <p className="mt-3 text-[0.85rem] text-texte-doux">
            Chaque ligne est validée comme dans le formulaire ; la première erreur arrête le lot et indique la ligne fautive.
          </p>
          <button
            type="button"
            className="mt-4 h-10 rounded-(--r-1) bg-ia px-4 text-[0.82rem] font-bold text-ia-encre disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!fichier || attente}
            onClick={calculer}
          >
            {attente ? "Traitement…" : "Calculer et exporter le CSV"}
          </button>
          <p role="status" className={cn("mt-3 text-[0.85rem]", message?.erreur ? "text-danger-texte" : "text-texte")}>
            {message?.texte}
          </p>
        </li>
      </ol>
      {apercu && apercu.lignes.length ? (
        <div className="mt-8">
          <p className="mb-3 flex items-center gap-3 text-[0.85rem] text-texte-doux">
            <Etiquette teinte="cyan">Aperçu</Etiquette> {nombre(apercu.lignes.length)} première{apercu.lignes.length > 1 ? "s" : ""} ligne
            {apercu.lignes.length > 1 ? "s" : ""} sur {nombre(apercu.total)}
          </p>
          <Defilable libelle="Aperçu des prédictions du lot (défilement horizontal)">
            <DataTable<string[]>
              className={TABLE_DEFILABLE}
              dense
              legende="Aperçu des prédictions du lot"
              lignes={apercu.lignes}
              cleLigne={(_, i) => String(i)}
              colonnes={apercu.colonnes.map((c, j) => ({
                cle: c,
                titre: c,
                numerique: c !== "libelle",
                rendu: (l: string[]) =>
                  l[j] !== "" && Number.isFinite(Number(l[j])) && !(c === "prediction" && m.task === "classification") ? metrique(Number(l[j])) : l[j] || "—",
              }))}
            />
          </Defilable>
        </div>
      ) : null}
    </section>
  );
}
