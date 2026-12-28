"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { api, ErreurApi, type Entrees, type ReponseFiche, type ReponsePrediction } from "@/lib/api";
import type { EntreeModele, FicheModele, IdModele } from "@/types/modeles";
import { GROUPES_VARIABLES } from "@/types/i18n";
import { Picto } from "@/components/ui/WarningLight";
import { EtatErreur, Squelette } from "@/components/ui/etats";
import { nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Champ, CarteChicago } from "./Champs";
import Resultat, { BarreMobile, texteValeur } from "./Resultat";
import { ProfilJournee } from "./ProfilJournee";
import Fiche from "./Fiche";
import Lot from "./Lot";
import { Reglette, fmtMetrique } from "./gain";
import { groupeChamp, nomChamp, uniteLisible } from "./libelles";
import { accorder } from "./accords";
import { appliquer, defauts, prereglagesDe } from "./prereglages";
import { QUESTIONS } from "@/config/questions";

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

/** Partie de l'URL qui concerne le modèle : ses seules variables d'entrée. `question`, `vue`… appartiennent à la page. */
function entreesDe(m: FicheModele, query: URLSearchParams): string {
  return new URLSearchParams(m.inputs.flatMap((c) => (query.has(c.name) ? [[c.name, query.get(c.name) ?? ""]] : []))).toString();
}

/** Adresse de la page avec ces entrées ; ses autres paramètres et son ancre sont conservés. */
function adresseAvec(m: FicheModele, entrees: string): string {
  const { pathname, search, hash } = window.location;
  const page = new URLSearchParams(search);
  for (const c of m.inputs) page.delete(c.name);
  const q = [page.toString(), entrees].filter(Boolean).join("&");
  return `${pathname}${q ? `?${q}` : ""}${hash}`;
}

const memes = (a: Entrees, b: Entrees) => Object.keys(b).every((k) => a[k] === b[k]);

function messageErreur(e: unknown): string {
  if (e instanceof ErreurApi && e.erreurs.length) return e.erreurs.map((x) => `${nomChamp(x.champ)} : ${x.message}`).join(" · ");
  return e instanceof Error ? e.message : String(e);
}

/**
 * Formulaire et réponse d'une question. Se place sous un titre h2 (ou h3) : ses propres titres commencent au niveau 3.
 * L'URL suit les réglages ; les paramètres qui ne sont pas des entrées du modèle appartiennent à la page et sont conservés.
 */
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
        titre="Cette question est momentanément indisponible"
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
        <Squelette className="h-[32rem]" libelle="Chargement de la réponse" />
        <Squelette className="h-[32rem]" libelle="Chargement des réglages" />
      </div>
    );
  return <Console key={id} fiche={fiche} />;
}

function Console({ fiche }: { fiche: ReponseFiche }) {
  const m = fiche.card;
  const recherche = useSearchParams().toString();
  const ecrite = useRef(entreesDe(m, new URLSearchParams(recherche)));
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
  const formulaire = useRef<HTMLFormElement>(null);
  const premier = useRef(true);
  const [ajustes, annoncer] = useState<string[]>([]);
  const [deplie, ouvrir] = useState(false);
  const metric = fiche.metrique_principale;
  const enCours = calcule !== inputs;

  // Navigation externe vers la même question avec d'autres réglages (lien du copilote) : on recharge le scénario.
  // Un changement qui ne touche pas les entrées du modèle (`vue`, `question`…) ne relance rien.
  useEffect(() => {
    const query = new URLSearchParams(recherche);
    const entrees = entreesDe(m, query);
    if (entrees === ecrite.current) return;
    ecrite.current = entrees;
    regler(depuisUrl(m, query));
  }, [recherche, m]);

  // L'URL suit le scénario (partageable), sans nouvelle entrée d'historique.
  useEffect(() => {
    const q = versUrl(m, inputs);
    if (q === ecrite.current) return;
    ecrite.current = q;
    // État `null` : Next complète l'état et met `useSearchParams` à jour, l'adresse affichée et celle du routeur restent les mêmes.
    window.history.replaceState(null, "", adresseAvec(m, q));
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

  // Barre mobile : visible quand l'instrument est passé au-dessus de l'écran et que les réglages occupent encore le bas
  // de l'écran. Elle disparaît donc avant la suite de la page (fiche technique, clusters, pied de page).
  useEffect(() => {
    const el = instrument.current,
      form = formulaire.current;
    if (!el || !form) return;
    let passe = false,
      reglages = false;
    const maj = () => montrerBarre(passe && reglages);
    const obsReponse = new IntersectionObserver(
      ([e]) => {
        passe = !e.isIntersecting && e.boundingClientRect.top < 0;
        maj();
      },
      { rootMargin: "-64px 0px 0px 0px" },
    );
    const obsReglages = new IntersectionObserver(
      ([e]) => {
        reglages = e.isIntersecting;
        maj();
      },
      { rootMargin: "-50% 0px 0px 0px" },
    );
    obsReponse.observe(el);
    obsReglages.observe(form);
    return () => {
      obsReponse.disconnect();
      obsReglages.disconnect();
    };
  }, []);

  const changer = (k: string, v: Entrees[string]) => {
    const suite = accorder(m.id, k, v, inputs);
    annoncer(Object.keys(suite));
    regler((s) => ({ ...s, [k]: v, ...suite }));
  };
  const remplacer = (e: Entrees) => {
    annoncer([]);
    regler(e);
  };
  const valeursDefaut = defauts(m);
  const q = QUESTIONS[m.id];
  const cles = q.cles.flatMap((n) => m.inputs.find((c) => c.name === n) ?? []);
  const autres = m.inputs.filter((c) => !q.cles.includes(c.name));
  const autresModifies = autres.filter((c) => inputs[c.name] !== c.default).length;
  const heureUnique = m.task === "regression" && ["collision", "metro"].includes(m.dataset);

  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    forcer((n) => n + 1);
  };
  const champ = (c: EntreeModele, className?: string) => (
    <Champ key={c.name} champ={c} valeur={inputs[c.name]} changer={(v) => changer(c.name, v)} className={className} />
  );

  return (
    <>
      <BarreMobile resultat={resultat} fiche={m} visible={barre} enCours={enCours} />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,32rem)_minmax(0,1fr)] lg:gap-x-12 xl:gap-x-16">
        {/* La réponse d'abord, à l'écran comme pour les lecteurs d'écran */}
        <aside
          id="instrument"
          ref={instrument}
          aria-label="Réponse"
          className="@container/instrument min-w-0 scroll-mt-24 self-start lg:sticky"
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
            revenir={() => reference && remplacer({ ...reference.inputs })}
            effacer={() => figer(null)}
            enfants={heureUnique ? <ProfilJournee id={m.id} inputs={inputs} unite={uniteLisible(m)} choisir={(h) => changer("hour", h)} /> : null}
          />
        </aside>

        <form ref={formulaire} onSubmit={soumettre} className="@container/form min-w-0" aria-label="Situation à simuler">
          <h3 className="text-titre-3">Décrivez la situation</h3>
          <p className="mt-2 text-[0.92rem] text-texte-doux">La réponse se met à jour à chaque changement.</p>

          <div role="group" aria-label="Exemples" className="mt-5 flex flex-wrap gap-2">
            {prereglagesDe(m).map((p) => {
              const valeurs = appliquer(m, p);
              const actif = memes(inputs, valeurs);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={actif}
                  data-prereglage={p.id}
                  title={p.description}
                  onClick={() => remplacer(valeurs)}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-full border px-4 py-1.5 text-left text-[0.85rem] leading-tight transition-colors",
                    actif ? "border-ia bg-ia/10 text-texte" : "border-bordure-forte text-texte hover:border-ia",
                  )}
                >
                  <Picto nom={p.picto} className="size-4 shrink-0 text-texte-doux" />
                  {p.nom}
                </button>
              );
            })}
            {memes(inputs, valeursDefaut) ? null : (
              <button
                type="button"
                onClick={() => remplacer(valeursDefaut)}
                className="min-h-11 px-3 text-[0.85rem] font-semibold text-ia underline underline-offset-4"
              >
                Réinitialiser
              </button>
            )}
          </div>

          <div className="mt-8 grid grid-flow-row-dense gap-x-8 gap-y-7 @lg/form:grid-cols-2">
            {cles.map((c) => champ(c, ["hour", "crash_hour"].includes(c.name) ? "@lg/form:row-span-2" : undefined))}
          </div>

          <p role="status" className={cn("text-[0.88rem] text-texte-doux", ajustes.length && "mt-6 border-l-2 border-ia pl-3")}>
            {ajustes.length
              ? `Pour rester cohérent, nous avons aussi réglé : ${ajustes.map((k) => `${nomChamp(k).toLowerCase()} (${texteValeur(k, inputs[k]).toLowerCase()})`).join(", ")}.`
              : ""}
          </p>

          {autres.length ? (
            <details className="pli mt-8 border-t border-bordure pt-5" onToggle={(e) => ouvrir(e.currentTarget.open)}>
              <summary>
                <span>
                  Plus de détails{" "}
                  <span className="font-normal text-texte-doux">
                    ({nombre(autres.length)} réglage{autres.length > 1 ? "s" : ""} facultatif{autres.length > 1 ? "s" : ""}
                    {autresModifies ? `, ${nombre(autresModifies)} modifié${autresModifies > 1 ? "s" : ""}` : ""})
                  </span>
                </span>
              </summary>
              <p className="pt-3 text-[0.88rem] text-texte-doux">Sans changement, chaque réglage garde la valeur la plus fréquente dans les données.</p>
              <div className="grid grid-flow-row-dense content-start gap-x-10 pt-6 @xl/form:grid-cols-2">
                {GROUPES_VARIABLES.map((g) => {
                  const champs = autres.filter((c) => groupeChamp(c.name) === g);
                  if (!champs.length) return null;
                  const carte = m.dataset === "chicago" && g === "Lieu";
                  const large = champs.length > 2 || carte;
                  return (
                    <fieldset key={g} className={cn("@container/groupe min-w-0 border-t border-bordure pt-5 pb-8", large && "@xl/form:col-span-2")}>
                      <legend className="contents">
                        <span className="mb-5 block text-[0.95rem] font-semibold text-texte">{g}</span>
                      </legend>
                      <div className="grid grid-flow-row-dense gap-x-8 gap-y-7 @lg/groupe:grid-cols-2">
                        {carte && deplie ? (
                          <div className="@lg/groupe:row-span-2">
                            <CarteChicago
                              latitude={Number(inputs.latitude ?? NaN)}
                              longitude={Number(inputs.longitude ?? NaN)}
                              changer={(latitude, longitude) => regler((s) => ({ ...s, latitude, longitude }))}
                            />
                          </div>
                        ) : null}
                        {champs.map((c) =>
                          champ(c, ["hour", "crash_hour", "heure"].includes(c.name) && champs.length > 2 ? "@lg/groupe:row-span-2" : undefined),
                        )}
                      </div>
                    </fieldset>
                  );
                })}
              </div>
            </details>
          ) : null}
          {erreur ? (
            <button type="submit" className="mt-6 h-11 rounded-(--r-1) bg-ia px-5 text-[0.88rem] font-bold text-ia-encre">
              Relancer le calcul
            </button>
          ) : null}
        </form>
      </div>

      <p className="mt-14 max-w-[80ch] border-l-2 border-accent pl-4 text-[0.92rem] text-texte-doux">
        Outil pédagogique, à ne pas utiliser pour une décision réelle.{" "}
        {m.dataset === "metro"
          ? "Le modèle a appris sur des relevés de trafic passés."
          : m.dataset === "france"
            ? "Le fichier français ne contient que des accidents ayant fait au moins un blessé : la réponse ne vaut que pour ces accidents."
            : "Le modèle a appris sur des accidents déclarés : il ne mesure pas le risque d’un trajet."}{" "}
        Il repère des ressemblances, pas des causes.
      </p>

      <section aria-labelledby="titre-technique" className="mt-14">
        <h3 id="titre-technique" className="text-titre-3">
          Pour les spécialistes
        </h3>
        <div className="mt-5 border-b border-bordure">
          <details id="fiche" className="pli scroll-mt-24 border-t border-bordure py-4">
            <summary>Fiche technique : scores, données et comparaison des modèles</summary>
            <div className="mt-6 max-w-[34rem]">
              <p className="mb-3 text-[0.92rem] text-texte-doux">
                Modèle retenu : <span className="font-semibold text-texte">{m.champion}</span> · {metric.nom} de {fmtMetrique(metric.valeur)} sur{" "}
                {nombre(m.sizes.test)} lignes de test.
              </p>
              <Reglette m={metric} />
            </div>
            <Fiche fiche={fiche} />
          </details>
          <details className="pli border-t border-bordure py-4">
            <summary>Prédire en série à partir d’un fichier CSV</summary>
            <Lot fiche={m} />
          </details>
        </div>
      </section>
    </>
  );
}
