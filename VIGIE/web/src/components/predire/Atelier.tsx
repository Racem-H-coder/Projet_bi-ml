"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { api, ErreurApi, type Entrees, type ReponseFiche, type ReponsePrediction } from "@/lib/api";
import type { FicheModele, IdModele } from "@/types/modeles";
import { GROUPES_VARIABLES } from "@/types/i18n";
import { Picto, Temoin } from "@/components/ui/WarningLight";
import { EtatErreur, Squelette } from "@/components/ui/etats";
import { nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Champ, CarteChicago } from "./Champs";
import Resultat, { BarreMobile } from "./Resultat";
import Fiche from "./Fiche";
import Lot from "./Lot";
import { Reglette, fmtMetrique } from "./gain";
import { groupeChamp, nomChamp, pictoGroupe } from "./libelles";
import { PREREGLAGES, appliquer, defauts } from "./prereglages";

/** Entrées initiales : valeurs par défaut, remplacées par les paramètres d'URL valides (`?hour=8&weather_main=Snow`). */
function depuisUrl(m: FicheModele, query: URLSearchParams): Entrees {
  return Object.fromEntries(
    m.inputs.map((c) => {
      const q = query.get(c.name);
      let v: Entrees[string] = c.default;
      if (q !== null && q.trim() !== "") {
        if (c.type === "category" && c.values.some((o) => o.value === q)) v = q;
        if (c.type === "number" && Number.isFinite(+q) && +q >= c.abs_min && +q <= c.abs_max && (!c.integer || Number.isInteger(+q))) v = +q;
      }
      return [c.name, v];
    }),
  );
}

/** Paramètres d'URL : seulement les variables qui diffèrent de la valeur par défaut. */
function versUrl(m: FicheModele, inputs: Entrees): string {
  const q = new URLSearchParams();
  for (const c of m.inputs) if (inputs[c.name] !== c.default) q.set(c.name, inputs[c.name] === null ? "" : String(inputs[c.name]));
  return q.toString();
}

const memes = (a: Entrees, b: Entrees) => Object.keys(b).every((k) => a[k] === b[k]);

function messageErreur(e: unknown): string {
  if (e instanceof ErreurApi && e.erreurs.length) return e.erreurs.map((x) => `${nomChamp(x.champ)} : ${x.message}`).join(" · ");
  return e instanceof Error ? e.message : String(e);
}

export default function Atelier({ id }: { id: IdModele }) {
  const [fiche, charger] = useState<ReponseFiche | null>(null),
    [erreur, echouer] = useState(""),
    [essai, reessayer] = useState(0);
  useEffect(() => {
    let active = true;
    api
      .fiche(id)
      .then((f) => {
        if (!active) return;
        charger(f);
        echouer("");
      })
      .catch((e: Error) => active && echouer(e.message));
    return () => {
      active = false;
    };
  }, [id, essai]);
  if (!fiche)
    return erreur ? (
      <EtatErreur
        titre="Fiche du modèle indisponible"
        action={
          <button className="h-10 rounded-(--r-1) border border-ia px-4 text-sm font-semibold text-ia hover:bg-ia/10" onClick={() => reessayer((n) => n + 1)}>
            Réessayer
          </button>
        }
      >
        {erreur}
      </EtatErreur>
    ) : (
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
        <Squelette className="h-[32rem]" libelle="Chargement des paramètres du modèle" />
        <Squelette className="h-[32rem]" libelle="Chargement de l’instrument" />
      </div>
    );
  return <Console key={id} fiche={fiche} />;
}

function Console({ fiche }: { fiche: ReponseFiche }) {
  const m = fiche.card;
  const recherche = useSearchParams().toString();
  const ecrite = useRef(recherche);
  const [inputs, regler] = useState<Entrees>(() => depuisUrl(m, new URLSearchParams(recherche)));
  const [resultat, afficher] = useState<ReponsePrediction | null>(null),
    [erreur, echouer] = useState(""),
    [calcule, marquer] = useState<Entrees | null>(null),
    [force, forcer] = useState(0),
    [reference, figer] = useState<ReponsePrediction | null>(null),
    [barre, montrerBarre] = useState(false),
    [haut, ajusterHaut] = useState(80),
    [lent, ralentir] = useState(false);
  const instrument = useRef<HTMLElement>(null);
  const premier = useRef(true);
  const enCours = calcule !== inputs;

  // Navigation externe vers la même page avec d'autres paramètres (lien du copilote) : on recharge le scénario.
  useEffect(() => {
    if (recherche === ecrite.current) return;
    ecrite.current = recherche;
    regler(depuisUrl(m, new URLSearchParams(recherche)));
  }, [recherche, m]);

  // L'URL suit le scénario (partageable), sans nouvelle entrée d'historique.
  useEffect(() => {
    const q = versUrl(m, inputs);
    if (q === ecrite.current) return;
    ecrite.current = q;
    window.history.replaceState(window.history.state, "", q ? `?${q}` : window.location.pathname);
  }, [inputs, m]);

  // Prédiction automatique : immédiate à l'ouverture, puis anti-rebond de 250 ms ; la requête précédente est annulée.
  // API injoignable (redémarrage du serveur) : deux nouvelles tentatives espacées. Une API simplement lente n'est pas
  // relancée : le calcul continue côté serveur et une relance ne ferait qu'allonger la file d'attente.
  useEffect(() => {
    const controle = new AbortController();
    const delai = premier.current ? 0 : 250;
    premier.current = false;
    let minuterie = 0;
    const tenter = (essai: number) => {
      api
        .predire(m.id, inputs, { signal: controle.signal })
        .then((r) => {
          afficher(r);
          echouer("");
          marquer(inputs);
        })
        .catch((e: unknown) => {
          if (controle.signal.aborted) return;
          if (essai < 2 && (!(e instanceof ErreurApi) || e.injoignable)) {
            minuterie = window.setTimeout(() => tenter(essai + 1), 1500);
            return;
          }
          echouer(messageErreur(e));
          marquer(inputs);
        });
    };
    minuterie = window.setTimeout(() => tenter(0), delai);
    return () => {
      clearTimeout(minuterie);
      controle.abort();
    };
  }, [inputs, m.id, force]);

  // Calcul anormalement long (API chargée ou en redémarrage) : on le dit.
  useEffect(() => {
    if (!enCours) return;
    const t = window.setTimeout(() => ralentir(true), 4000);
    return () => {
      window.clearTimeout(t);
      ralentir(false);
    };
  }, [enCours]);

  // Instrument collant : si plus haut que l'écran, il défile avec la page puis se cale sur son bas.
  useEffect(() => {
    const el = instrument.current;
    if (!el) return;
    const maj = () => ajusterHaut(Math.min(80, window.innerHeight - el.offsetHeight - 16));
    const obs = new ResizeObserver(maj);
    obs.observe(el);
    window.addEventListener("resize", maj);
    return () => {
      obs.disconnect();
      window.removeEventListener("resize", maj);
    };
  }, []);

  // Barre mobile : visible quand l'instrument est passé au-dessus de l'écran.
  useEffect(() => {
    const el = instrument.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => montrerBarre(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: "-64px 0px 0px 0px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const changer = (k: string, v: Entrees[string]) => regler((s) => ({ ...s, [k]: v }));
  const prereglages = PREREGLAGES[m.dataset];
  const valeursDefaut = defauts(m);
  const metric = fiche.metrique_principale;

  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    forcer((n) => n + 1);
  };

  return (
    <>
      <BarreMobile resultat={resultat} fiche={m} visible={barre} enCours={enCours} />

      {/* Bandeau du modèle */}
      <div className="mb-10 grid gap-5 rounded-(--r-3) border border-bordure bg-fond-eleve/60 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-10">
        <div className="min-w-0">
          <p className="signal text-[0.62rem] text-texte-doux">Modèle champion</p>
          <p className="mt-1.5 font-titre text-[1.25rem] leading-tight text-texte">{m.champion}</p>
          <p className="mt-1 text-[0.8rem] text-texte-doux">
            Sélectionné sur {m.selection_metric} · {nombre(m.inputs.length)} variables d’entrée · test sur {nombre(m.sizes.test)} lignes
          </p>
        </div>
        <div className="min-w-0">
          <p className="flex items-baseline gap-2">
            <span className="signal text-[0.62rem] text-texte-doux">{metric.nom} (test)</span>
            <span className="chiffre text-[1.6rem] leading-none font-semibold text-texte">{fmtMetrique(metric.valeur)}</span>
          </p>
          <Reglette m={metric} className="mt-3" />
        </div>
        <a href="#fiche" className="signal text-[0.66rem] text-texte underline-offset-4 hover:text-ia hover:underline">
          Fiche du modèle ↓
        </a>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:grid-rows-[auto_1fr] lg:gap-x-10 xl:gap-x-14">
        {/* Modes de conduite */}
        <section aria-labelledby="titre-modes" className="@container/modes min-w-0 lg:col-start-1 lg:row-start-1">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="titre-modes" className="signal text-[0.7rem] text-texte">
                Modes de conduite
              </h2>
              <p className="mt-1 text-[0.82rem] text-texte-doux">
                Des scénarios types, construits avec les modalités du modèle. Chaque variable reste réglable.
              </p>
            </div>
            <button
              type="button"
              aria-pressed={memes(inputs, valeursDefaut)}
              onClick={() => regler(valeursDefaut)}
              className={cn(
                "h-9 rounded-full border px-4 text-[0.78rem] transition-colors",
                memes(inputs, valeursDefaut) ? "border-ia/60 text-ia" : "border-bordure-forte text-texte-doux hover:border-ia hover:text-texte",
              )}
            >
              Situation la plus fréquente
            </button>
          </div>
          <ul className="-mx-[var(--marge)] flex snap-x gap-3 overflow-x-auto px-[var(--marge)] pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 sm:pb-0 @3xl/modes:grid-cols-4">
            {prereglages.map((p) => {
              const valeurs = appliquer(m, p);
              const actif = memes(inputs, valeurs);
              return (
                <li key={p.id} className="w-[13.5rem] shrink-0 snap-start sm:w-auto">
                  <button
                    type="button"
                    aria-pressed={actif}
                    data-prereglage={p.id}
                    onClick={() => regler(valeurs)}
                    className={cn(
                      "group flex h-full w-full flex-col items-start gap-2 rounded-(--r-2) border p-4 text-left transition-[border-color,background-color,box-shadow] duration-300",
                      actif ? "border-ia bg-ia/8 shadow-lueur-cyan" : "border-bordure bg-fond-eleve hover:border-bordure-forte hover:bg-surface",
                    )}
                  >
                    <span className="flex w-full items-center justify-between">
                      <span
                        className={cn(
                          "grid size-9 place-items-center rounded-(--r-1) border transition-colors",
                          actif ? "border-ia/60 text-ia" : "border-bordure-forte text-texte-doux group-hover:text-texte",
                        )}
                      >
                        <Picto nom={p.picto} className="size-[1.1rem]" />
                      </span>
                      {actif ? <Temoin etat="ia" /> : null}
                    </span>
                    <span className="text-[0.9rem] leading-snug font-semibold text-texte">{p.nom}</span>
                    <span className="text-[0.76rem] leading-snug text-texte-doux">{p.description}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Instrument */}
        <aside
          id="instrument"
          ref={instrument}
          aria-label="Résultat de la prédiction"
          className="@container/instrument min-w-0 scroll-mt-24 self-start lg:sticky lg:col-start-2 lg:row-span-2 lg:row-start-1"
          style={{ top: haut }}
        >
          <Resultat
            fiche={m}
            resultat={resultat}
            reference={reference}
            enCours={enCours}
            lent={lent}
            erreur={erreur}
            figer={() => figer(resultat)}
            revenir={() => reference && regler({ ...reference.inputs })}
            effacer={() => figer(null)}
          />
        </aside>

        {/* Scénario */}
        <form onSubmit={soumettre} className="@container/form min-w-0 lg:col-start-1 lg:row-start-2" aria-label="Scénario à simuler">
          <div className="grid grid-flow-row-dense content-start gap-x-10 @xl/form:grid-cols-2">
            {GROUPES_VARIABLES.map((g) => {
              const champs = m.inputs.filter((c) => groupeChamp(c.name) === g);
              if (!champs.length) return null;
              const modifies = champs.filter((c) => inputs[c.name] !== c.default).length;
              const carte = m.dataset === "chicago" && g === "Lieu";
              const large = champs.length > 2 || carte;
              return (
                <fieldset key={g} className={cn("@container/groupe min-w-0 border-t border-bordure pt-6 pb-9", large && "@xl/form:col-span-2")}>
                  <legend className="contents">
                    <span className="mb-6 flex items-center gap-3">
                      <span className="grid size-8 place-items-center rounded-(--r-1) border border-bordure-forte text-texte-doux">
                        <Picto nom={pictoGroupe(g)} className="size-4" />
                      </span>
                      <span className="signal text-[0.72rem] text-texte">{g}</span>
                      <span className="chiffre text-[0.72rem] text-texte-doux">
                        {nombre(champs.length)} variable{champs.length > 1 ? "s" : ""}
                        {modifies ? ` · ${nombre(modifies)} modifiée${modifies > 1 ? "s" : ""}` : ""}
                      </span>
                    </span>
                  </legend>
                  <div className="grid grid-flow-row-dense gap-x-8 gap-y-7 @lg/groupe:grid-cols-2">
                    {carte ? (
                      <div className="@lg/groupe:row-span-2">
                        <CarteChicago
                          latitude={Number(inputs.latitude ?? NaN)}
                          longitude={Number(inputs.longitude ?? NaN)}
                          changer={(latitude, longitude) => regler((s) => ({ ...s, latitude, longitude }))}
                        />
                      </div>
                    ) : null}
                    {champs.map((c) => (
                      <Champ
                        key={c.name}
                        champ={c}
                        valeur={inputs[c.name]}
                        changer={(v) => changer(c.name, v)}
                        className={["hour", "crash_hour"].includes(c.name) && champs.length > 2 ? "@lg/groupe:row-span-2" : undefined}
                      />
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t border-bordure pt-6">
            <button type="submit" className="h-11 rounded-(--r-1) bg-ia px-5 text-[0.85rem] font-bold text-ia-encre transition-shadow hover:shadow-lueur-cyan">
              Calculer la prédiction
            </button>
            <p className="max-w-[48ch] text-[0.78rem] text-texte-doux">
              La prédiction se recalcule seule à chaque réglage ; ce bouton relance le calcul si l’API a été indisponible.
            </p>
          </div>
        </form>
      </div>

      <p className="mt-14 border-l-2 border-accent pl-4 text-[0.88rem] text-texte-doux">
        Outil pédagogique, pas un outil opérationnel. Les modèles d’accidentologie sont entraînés sur des accidents déclarés : ils décrivent des situations
        comparables à celles des données, pas le risque d’un trajet réel, et n’établissent aucun lien de cause à effet.
      </p>
      <Fiche fiche={fiche} />
      <Lot fiche={m} />
    </>
  );
}
