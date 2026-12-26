"use client";
import dynamic from "next/dynamic";
import { useId, useRef, type KeyboardEvent } from "react";
import type { EntreeCategorie, EntreeModele, ValeurEntree } from "@/types/modeles";
import { Curseur, Infobulle, Liste } from "@/components/ui/primitives";
import { heure, nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import { groupeChamp, nomChamp, traduction, variables } from "./libelles";

const HEURES = ["hour", "crash_hour", "heure"];

function egal(a: ValeurEntree, b: ValeurEntree) {
  return a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-9);
}

/** Navigation clavier d'un groupe de boutons radio (flèches, Début, Fin). */
function clavierRadio(e: KeyboardEvent<HTMLElement>, valeurs: string[], courante: string, changer: (v: string) => void, conteneur: HTMLElement | null) {
  const i = valeurs.indexOf(courante);
  let j = -1;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % valeurs.length;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + valeurs.length) % valeurs.length;
  else if (e.key === "Home") j = 0;
  else if (e.key === "End") j = valeurs.length - 1;
  if (j < 0) return;
  e.preventDefault();
  changer(valeurs[j]);
  requestAnimationFrame(() => conteneur?.querySelector<HTMLElement>(`[data-valeur-option="${CSS.escape(valeurs[j])}"]`)?.focus());
}

export function Champ({
  champ,
  valeur,
  changer,
  className,
}: {
  champ: EntreeModele;
  valeur: ValeurEntree;
  changer: (v: ValeurEntree) => void;
  className?: string;
}) {
  const id = "champ-" + champ.name;
  const idLibelle = id + "-libelle";
  const titre = nomChamp(champ.name);
  const unite = (champ.type === "number" ? champ.unit : undefined) ?? variables[champ.name]?.unite;
  const aide = variables[champ.name]?.aide;
  const modifie = !egal(valeur, champ.default);
  const cadran = champ.type === "category" && HEURES.includes(champ.name);
  const segments = champ.type === "category" && !cadran && champ.values.length <= 3 && champ.values.every((v) => traduction(champ.name, v.value).length <= 24);

  return (
    <div className={cn("min-w-0", className)} data-champ={champ.name} data-valeur={valeur === null ? "" : String(valeur)}>
      <div className="mb-2.5 flex items-center gap-2">
        <label id={idLibelle} htmlFor={segments || cadran ? undefined : id} className="min-w-0 truncate text-[0.88rem] font-medium text-texte">
          {titre}
          {unite ? <span className="text-texte-doux"> ({unite})</span> : null}
        </label>
        {modifie ? (
          <span className="size-1.5 shrink-0 rounded-full bg-ia shadow-[0_0_8px_var(--ia)]" title="Modifié par rapport à la valeur par défaut" />
        ) : null}
        {aide || champ.note ? (
          <Infobulle
            contenu={
              <>
                {aide}
                {champ.note ? <span className="mt-1 block text-texte-doux">{champ.note}</span> : null}
              </>
            }
          >
            <button
              type="button"
              className="ml-auto grid size-5 shrink-0 place-items-center rounded-full border border-bordure-forte text-[0.66rem] font-bold text-texte-doux hover:border-ia hover:text-ia"
              aria-label={`Aide : ${titre}`}
            >
              ?
            </button>
          </Infobulle>
        ) : null}
      </div>
      {champ.type === "number" ? (
        <ChampNombre champ={champ} id={id} titre={titre} valeur={valeur} changer={changer} />
      ) : cadran ? (
        <CadranHeure champ={champ} id={id} idLibelle={idLibelle} valeur={String(valeur)} changer={changer} />
      ) : segments ? (
        <Segments champ={champ} id={id} idLibelle={idLibelle} valeur={String(valeur)} changer={changer} />
      ) : (
        <Liste
          id={id}
          valeur={String(valeur)}
          onChange={changer}
          options={ordonner(champ).map((v) => ({
            valeur: v.value,
            libelle: traduction(champ.name, v.value),
            detail: v.label && traduction(champ.name, v.value) !== v.value ? `code ${v.value}` : undefined,
          }))}
        />
      )}
    </div>
  );
}

/** Ordre d'affichage : chronologique pour le temps, sinon par fréquence (ordre de la fiche). */
function ordonner(champ: EntreeCategorie) {
  const numeriques = champ.values.every((v) => /^-?\d+$/.test(v.value));
  if (groupeChamp(champ.name) === "Temps" && numeriques) return [...champ.values].sort((a, b) => +a.value - +b.value);
  return champ.values;
}

function ChampNombre({
  champ,
  id,
  titre,
  valeur,
  changer,
}: {
  champ: Extract<EntreeModele, { type: "number" }>;
  id: string;
  titre: string;
  valeur: ValeurEntree;
  changer: (v: ValeurEntree) => void;
}) {
  const dec = champ.integer ? 0 : 2;
  const curseur = champ.max > champ.min;
  const v = typeof valeur === "number" ? valeur : null;
  return (
    <div className="flex items-center gap-4">
      {curseur ? (
        <div className="min-w-0 flex-1">
          <Curseur
            valeur={Math.min(champ.max, Math.max(champ.min, v ?? champ.default))}
            min={champ.min}
            max={champ.max}
            pas={champ.integer ? 1 : Number(((champ.max - champ.min) / 100).toPrecision(2))}
            onChange={(n) => changer(champ.integer ? Math.round(n) : Number(n.toFixed(dec)))}
            aria-label={`Régler ${titre}`}
            aria-valuetext={v === null ? "Inconnu" : nombre(v, dec)}
          />
          <div className="mt-1 flex justify-between chiffre text-[0.7rem] text-texte-doux" aria-hidden>
            <span>{nombre(champ.min, dec)}</span>
            <span>{nombre(champ.max, dec)}</span>
          </div>
        </div>
      ) : (
        <p className="min-w-0 flex-1 text-[0.78rem] text-texte-doux">Valeur quasi constante dans les données d’entraînement.</p>
      )}
      <input
        className="h-10 w-24 shrink-0 rounded-(--r-1) border border-bordure-forte bg-fond-eleve px-2.5 text-right chiffre text-[0.9rem] text-texte focus:border-ia"
        type="number"
        id={id}
        value={v === null ? "" : champ.integer ? v : Number(v.toPrecision(6))}
        min={champ.abs_min}
        max={champ.abs_max}
        step={champ.integer ? 1 : "any"}
        placeholder="Inconnu"
        title={`Valeurs observées de ${nombre(champ.abs_min, dec)} à ${nombre(champ.abs_max, dec)}. Laisser vide si inconnu.`}
        onChange={(e) => changer(e.target.value === "" ? null : e.target.valueAsNumber)}
      />
    </div>
  );
}

function Segments({
  champ,
  id,
  idLibelle,
  valeur,
  changer,
}: {
  champ: EntreeCategorie;
  id: string;
  idLibelle: string;
  valeur: string;
  changer: (v: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const valeurs = champ.values.map((v) => v.value);
  return (
    <div
      ref={ref}
      id={id}
      role="radiogroup"
      aria-labelledby={idLibelle}
      className="flex rounded-(--r-2) border border-bordure-forte bg-fond-eleve p-1"
      onKeyDown={(e) => clavierRadio(e, valeurs, valeur, changer, ref.current)}
    >
      {champ.values.map((v) => {
        const actif = v.value === valeur;
        return (
          <button
            key={v.value}
            type="button"
            role="radio"
            aria-checked={actif}
            tabIndex={actif ? 0 : -1}
            data-valeur-option={v.value}
            onClick={() => changer(v.value)}
            className={cn(
              "min-h-9 flex-1 rounded-[7px] px-2 text-[0.82rem] leading-tight transition-colors duration-300",
              actif ? "bg-surface font-semibold text-ia shadow-[inset_0_0_0_1px_var(--ia)]" : "text-texte-doux hover:text-texte",
            )}
          >
            {traduction(champ.name, v.value)}
          </button>
        );
      })}
    </div>
  );
}

/** Sélecteur d'heure circulaire : 24 positions, accessible comme un groupe de boutons radio. */
function CadranHeure({
  champ,
  id,
  idLibelle,
  valeur,
  changer,
}: {
  champ: EntreeCategorie;
  id: string;
  idLibelle: string;
  valeur: string;
  changer: (v: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const uid = useId();
  const valeurs = [...champ.values].sort((a, b) => +a.value - +b.value).map((v) => v.value);
  const h = Number(valeur);
  const nuit = h < 6 || h >= 21;
  return (
    <div className="flex items-center gap-5">
      <div
        ref={ref}
        id={id}
        role="radiogroup"
        aria-labelledby={idLibelle}
        aria-describedby={uid}
        onKeyDown={(e) => clavierRadio(e, valeurs, valeur, changer, ref.current)}
        className="relative size-[13rem] shrink-0 rounded-full border border-bordure-forte"
        style={{ background: "radial-gradient(circle at 50% 45%, var(--surface), var(--fond) 72%)" }}
      >
        <span aria-hidden className="absolute inset-[16%] rounded-full border border-dashed border-bordure" />
        <span
          aria-hidden
          className="absolute top-1/2 left-1/2 h-[30%] w-[2px] origin-top rounded-full bg-ia shadow-[0_0_10px_var(--ia)] transition-transform duration-500 ease-(--sortie-douce)"
          style={{ transform: `translateX(-50%) rotate(${h * 15 + 180}deg)` }}
        />
        <span aria-hidden className="absolute top-1/2 left-1/2 size-2.5 -translate-1/2 rounded-full border-2 border-ia bg-fond" />
        {valeurs.map((v) => {
          const actif = v === valeur;
          const a = (+v * Math.PI) / 12;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={actif}
              aria-label={`${v} heures`}
              tabIndex={actif ? 0 : -1}
              data-valeur-option={v}
              onClick={() => changer(v)}
              style={{ left: `${50 + 41 * Math.sin(a)}%`, top: `${50 - 41 * Math.cos(a)}%` }}
              className={cn(
                "absolute grid size-[1.45rem] -translate-1/2 place-items-center rounded-full chiffre text-[0.66rem] transition-colors duration-300",
                actif ? "bg-ia font-bold text-ia-encre shadow-[0_0_14px_var(--ia)]" : "text-texte-doux hover:bg-surface hover:text-texte",
              )}
            >
              {v}
            </button>
          );
        })}
      </div>
      <div id={uid} className="min-w-0">
        <p className="chiffre text-[2rem] leading-none font-semibold text-texte">{heure(h)}</p>
        <p className="mt-2 signal text-[0.64rem] text-texte-doux">{nuit ? "Nuit" : h < 12 ? "Matin" : h < 18 ? "Après-midi" : "Soirée"}</p>
        <p className="mt-3 text-[0.74rem] leading-snug text-texte-doux">Cliquez sur le cadran ou utilisez les flèches du clavier.</p>
      </div>
    </div>
  );
}

const CarteChicagoGL = dynamic(() => import("./CarteChicagoGL"), {
  ssr: false,
  loading: () => <div className="squelette size-full" />,
});

export function CarteChicago({ latitude, longitude, changer }: { latitude: number; longitude: number; changer: (lat: number, lon: number) => void }) {
  return (
    <figure className="min-w-0">
      <div className="relative mx-auto aspect-[4/5] max-w-[22rem] overflow-hidden rounded-(--r-2) border border-bordure-forte bg-surface" data-lenis-prevent>
        <CarteChicagoGL latitude={latitude} longitude={longitude} changer={changer} />
      </div>
      <figcaption className="mx-auto mt-2 max-w-[22rem] text-[0.74rem] text-texte-doux">
        Cliquez sur la carte pour placer l’accident, ou saisissez latitude et longitude. Fond ©{" "}
        <a className="underline" href="https://carto.com/attributions">
          CARTO
        </a>
        , données ©{" "}
        <a className="underline" href="https://www.openstreetmap.org/copyright">
          contributeurs OpenStreetMap
        </a>
      </figcaption>
    </figure>
  );
}
