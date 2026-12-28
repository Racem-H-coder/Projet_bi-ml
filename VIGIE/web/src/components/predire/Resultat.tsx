"use client";
import type { ReactNode } from "react";
import type { ReponsePrediction } from "@/lib/api";
import type { FicheModele, ValeurEntree } from "@/types/modeles";
import { Gauge } from "@/components/ui/Gauge";
import { KpiOdometer } from "@/components/ui/KpiOdometer";
import { Temoin, WarningLight } from "@/components/ui/WarningLight";
import { HudPanel } from "@/components/ui/HudPanel";
import { avecUnite, nombre, proportion, variation } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MOYENNE_HORAIRE_2024, QUESTIONS } from "@/config/questions";
import { ANCRE_PREDIRE } from "@/config/themes";
import { decimalesCible, nomChamp, pictoChamp, traduction, uniteCible, uniteLisible, variables } from "./libelles";
import { phrasePrecision, scoreCalibre } from "./precision";

const ESPACE_FINE = "\u202f";

/** Texte d'une valeur d'entrée (modalité traduite ou nombre formaté). */
export function texteValeur(nom: string, v: ValeurEntree): string {
  if (v === null || v === undefined) return "Inconnu";
  if (typeof v === "number") {
    const unite = variables[nom]?.unite;
    return avecUnite(v, unite, Number.isInteger(v) ? 0 : 2);
  }
  return traduction(nom, v);
}

/** Couleurs des trois classes de charge de trafic (Metro) : faible, moyenne, forte. */
const COULEURS_CLASSES = ["var(--ia)", "var(--accent)", "var(--danger)"];

type Mode = "binaire" | "multiclasse" | "regression";
const mode = (r: ReponsePrediction): Mode => (r.probabilities ? (r.threshold !== null ? "binaire" : "multiclasse") : "regression");

/** Lecture courte de la prédiction (barre mobile, annonces). */
export function lectureCourte(r: ReponsePrediction, m: FicheModele): string {
  const md = mode(r);
  if (md === "regression") return `Environ ${avecUnite(Number(r.prediction), uniteLisible(m), decimalesCible(m))}`;
  return `${verdict(r, m)} · ${proportion(r.score.valeur, 0)}`;
}

/** Réponse en clair d'un modèle de classification. */
function verdict(r: ReponsePrediction, m: FicheModele): string {
  if (m.dataset === "metro") return `Trafic ${{ "0": "faible", "1": "moyen", "2": "fort" }[String(r.prediction)] ?? r.label}`;
  const q = QUESTIONS[m.id];
  return (String(r.prediction) === "1" ? q.oui : q.non) ?? String(r.label);
}

/** Une phrase sous la réponse : comment lire le chiffre. */
function precisionReponse(r: ReponsePrediction, m: FicheModele): string {
  const md = mode(r);
  if (md === "regression") {
    const v = Number(r.prediction);
    if (m.id === "collision_regression") {
      const x = v / MOYENNE_HORAIRE_2024;
      const sens = x >= 1.15 ? `${nombre(x, 1)} fois la moyenne` : x <= 0.85 ? "moins que la moyenne" : "proche de la moyenne";
      return `En une heure, dans tout le pays : ${sens} (${nombre(MOYENNE_HORAIRE_2024)} collisions).`;
    }
    if (m.id === "metro_regression") return "En une heure, sur la section mesurée.";
    if (m.target.name === "injuries_total" && v > 0 && v < 1) return `En moyenne : environ 1 blessé tous les ${nombre(1 / v)} accidents de ce type.`;
    const sujet = { injuries_total: "le bilan d’un accident", age_of_vehicle: "l’âge d’un véhicule" }[m.target.name] ?? "l’âge d’une personne";
    return `C’est une moyenne pour des situations comparables, pas ${sujet} en particulier.`;
  }
  if (md === "multiclasse") return `Le modèle donne ${proportion(r.score.valeur, 0)} à cette réponse, le reste aux deux autres.`;
  const limite = Math.abs(r.score.valeur - (r.threshold ?? 0.5)) < 0.05 ? "C’est un cas limite : un petit changement peut inverser la réponse. " : "";
  return scoreCalibre(m)
    ? `${limite}Dans des accidents comparables, environ ${nombre(r.score.valeur * 100)} personnes sur 100 sont blessées.`
    : `${limite}Score de ${nombre(r.score.valeur * 100)} sur 100 ; la réponse bascule à ${nombre((r.threshold ?? 0.5) * 100)}. Ce score sert à comparer des situations, ce n’est pas un pourcentage de chances.`;
}

/** Un écart se lit plus finement que la valeur : une décimale, sauf pour le trafic. */
const decimalesEcart = (m: FicheModele) => (uniteCible(m) === "véh/h" ? 0 : Math.max(1, decimalesCible(m)));

function ecartTexte(r: ReponsePrediction, ref: ReponsePrediction, m: FicheModele): string {
  if (mode(r) === "regression")
    return variation(Number(r.prediction) - Number(ref.prediction), decimalesEcart(m), uniteLisible(m) ? `${ESPACE_FINE}${uniteLisible(m)}` : "");
  if (mode(r) === "binaire") return variation((r.score.valeur - ref.score.valeur) * 100, 1, `${ESPACE_FINE}pts`);
  const k = String(r.prediction);
  return `${variation(((r.probabilities?.[k] ?? 0) - (ref.probabilities?.[k] ?? 0)) * 100, 1, `${ESPACE_FINE}pts`)} sur « ${r.label} »`;
}

/** Phrase d'interprétation prudente, construite uniquement à partir de la réponse de l'API. */
function interpretation(r: ReponsePrediction, m: FicheModele): string {
  const md = mode(r);
  const facteurs = r.top_factors?.facteurs ?? [];
  const hausse = facteurs.filter((f) => f.sens === "hausse").slice(0, 2);
  const baisse = facteurs.filter((f) => f.sens === "baisse").slice(0, 2);
  const liste = (fs: typeof facteurs) => fs.map((f) => `${nomChamp(f.name).toLowerCase()} (${texteValeur(f.name, f.valeur)})`).join(" et ");
  let phrase: string;
  if (md === "binaire") {
    const positive = r.class_labels?.["1"] ?? "";
    const dessus = r.score.valeur >= (r.threshold ?? 0);
    phrase = `Pour ce scénario, le modèle donne un score de ${proportion(r.score.valeur)} à « ${positive} », ${dessus ? "au-dessus" : "en dessous"} de son seuil de décision (${proportion(r.threshold)}) : il range la situation dans la classe « ${r.label} ».`;
  } else if (md === "multiclasse") {
    phrase = `Pour ce scénario, le modèle range l’heure dans la classe « ${r.label} », avec un score de ${proportion(r.score.valeur)}.`;
  } else {
    const u = uniteCible(m);
    phrase = `Pour ce scénario, le modèle estime ${avecUnite(Number(r.prediction), u, decimalesCible(m))}.`;
    if (r.interval)
      phrase += ` Sur le jeu de test, il s’écarte en moyenne de ${avecUnite(r.interval.demi_largeur, u, decimalesCible(m))} de la valeur réelle (MAE) : la plage affichée est indicative, ce n’est pas un intervalle de confiance.`;
  }
  const parts =
    md === "multiclasse"
      ? [hausse.length ? `${liste(hausse)} renforcent cette classe` : "", baisse.length ? `${liste(baisse)} l’affaiblissent` : ""]
      : [
          hausse.length ? `${liste(hausse)} poussent l’estimation ${md === "regression" ? "à la hausse" : "vers le haut"}` : "",
          baisse.length ? `${liste(baisse)} la tirent ${md === "regression" ? "à la baisse" : "vers le bas"}` : "",
        ];
  const effets = parts.filter(Boolean);
  if (effets.length) phrase += ` Ici, ${effets.join(" ; ")}.`;
  const source = m.dataset === "metro" ? "des relevés horaires de trafic" : "des accidents déclarés";
  return phrase + ` Ce sont des associations apprises sur ${source}, pas des causes.`;
}

/** Trois arcs concentriques : probabilité de chaque classe (Metro), repère fantôme de la référence. */
function ArcsClasses({ r, reference }: { r: ReponsePrediction; reference: ReponsePrediction | null }) {
  const classes = Object.keys(r.probabilities ?? {});
  const DEBUT = -135,
    BALAYAGE = 270;
  const point = (rayon: number, deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [Math.round((100 + rayon * Math.cos(a)) * 1000) / 1000, Math.round((100 + rayon * Math.sin(a)) * 1000) / 1000];
  };
  const arc = (rayon: number) => {
    const [x1, y1] = point(rayon, DEBUT),
      [x2, y2] = point(rayon, DEBUT + BALAYAGE);
    return `M ${x1} ${y1} A ${rayon} ${rayon} 0 1 1 ${x2} ${y2}`;
  };
  const description = classes.map((k) => `${r.class_labels?.[k] ?? k} : ${proportion(r.probabilities?.[k])}`).join(" ; ");
  return (
    <div className="[container-type:inline-size] relative mx-auto aspect-square w-full max-w-[17rem]">
      <svg viewBox="0 0 200 200" className="block size-full overflow-visible" role="img" aria-label={`Probabilité de chaque classe de charge — ${description}`}>
        <circle cx="100" cy="100" r="98" fill="var(--fond)" stroke="var(--bordure)" />
        {classes.map((k, i) => {
          const rayon = 84 - i * 15;
          const p = r.probabilities?.[k] ?? 0;
          const choisie = String(r.prediction) === k;
          const ref = reference?.probabilities?.[k];
          const couleur = COULEURS_CLASSES[i % COULEURS_CLASSES.length];
          return (
            <g key={k}>
              <path d={arc(rayon)} fill="none" stroke="var(--grille)" strokeWidth="9" strokeLinecap="round" />
              <path
                d={arc(rayon)}
                fill="none"
                stroke={couleur}
                strokeWidth="9"
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray={`${Math.max(p, 0.001)} 1`}
                opacity={choisie ? 1 : 0.5}
                style={{ filter: choisie ? `drop-shadow(0 0 6px ${couleur})` : undefined }}
                className="transition-[stroke-dasharray] duration-700 ease-(--sortie-douce) motion-reduce:transition-none"
              />
              {ref !== undefined
                ? (() => {
                    const [x1, y1] = point(rayon - 7, DEBUT + ref * BALAYAGE),
                      [x2, y2] = point(rayon + 7, DEBUT + ref * BALAYAGE);
                    return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--texte)" strokeWidth="1.6" strokeDasharray="2 1.5" opacity="0.75" />;
                  })()
                : null}
            </g>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-x-0 top-[38%] flex flex-col items-center text-center" aria-hidden>
        <span className="signal text-[max(0.6rem,4cqw)] text-texte-doux">Charge</span>
        <span className="mt-1 font-titre text-[11cqw] leading-none text-texte">{r.label}</span>
        <span className="mt-1.5 chiffre text-[6.5cqw] text-texte-doux">{proportion(r.score.valeur)}</span>
      </div>
    </div>
  );
}

/** Lecture de régression : compteur à rouleaux et ruban ± MAE (et ruban fantôme de la référence). */
function CompteurRegression({ r, reference, m }: { r: ReponsePrediction; reference: ReponsePrediction | null; m: FicheModele }) {
  const u = uniteCible(m),
    dec = decimalesCible(m);
  const v = Number(r.prediction);
  const bandes = [r.interval, reference?.interval].filter((b): b is NonNullable<typeof b> => !!b);
  const lo = Math.min(...bandes.map((b) => b.bas), v),
    hi = Math.max(...bandes.map((b) => b.haut), v);
  const pos = (x: number) => `${((x - lo) / (hi - lo || 1)) * 100}%`;
  return (
    <div>
      <p className="text-[1.05rem] text-texte-doux">Environ</p>
      <div className="mt-1 flex items-end gap-2 text-ia [text-shadow:0_0_26px_color-mix(in_srgb,var(--ia)_50%,transparent)]">
        <KpiOdometer valeur={v} decimales={dec} className="text-[clamp(2.8rem,6vw,4.2rem)] font-semibold" />
        {u ? <span className="mb-1.5 text-xl font-semibold text-texte">{uniteLisible(m)}</span> : null}
      </div>
      {r.interval ? (
        <div className="mt-5">
          <div className="relative h-8" aria-hidden>
            {reference?.interval ? (
              <span
                className="absolute top-2 h-4 rounded-[3px] border border-dashed border-texte-doux/70"
                style={{ left: pos(reference.interval.bas), width: `calc(${pos(reference.interval.haut)} - ${pos(reference.interval.bas)})` }}
              />
            ) : null}
            <span
              className="absolute top-2 h-4 rounded-[3px] bg-ia/20 shadow-[inset_0_0_0_1px_var(--ia)] transition-[left,width] duration-500"
              style={{ left: pos(r.interval.bas), width: `calc(${pos(r.interval.haut)} - ${pos(r.interval.bas)})` }}
            />
            <span
              className="absolute top-0 h-8 w-[3px] -translate-x-1/2 rounded-full bg-ia shadow-[0_0_10px_var(--ia)] transition-[left] duration-500"
              style={{ left: pos(v) }}
            />
            {reference ? (
              <span
                className="absolute top-0 h-8 w-px -translate-x-1/2 border-l border-dashed border-texte"
                style={{ left: pos(Number(reference.prediction)) }}
              />
            ) : null}
          </div>
          <div className="mt-1 flex justify-between chiffre text-[0.78rem] text-texte-doux">
            <span>{avecUnite(r.interval.bas, uniteLisible(m), dec)}</span>
            <span>{avecUnite(r.interval.haut, uniteLisible(m), dec)}</span>
          </div>
          <p className="mt-2 text-[0.78rem] text-texte-doux">
            Marge d’erreur moyenne : ± {avecUnite(r.interval.demi_largeur, uniteLisible(m), dec)}. La réalité peut sortir de cette plage.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function EtSi({
  r,
  reference,
  m,
  figer,
  revenir,
  effacer,
}: {
  r: ReponsePrediction;
  reference: ReponsePrediction | null;
  m: FicheModele;
  figer: () => void;
  revenir: () => void;
  effacer: () => void;
}) {
  const differences = reference ? m.inputs.filter((c) => r.inputs[c.name] !== reference.inputs[c.name]) : [];
  const bouton = "min-h-11 rounded-(--r-1) border border-ia/60 px-3.5 text-[0.8rem] font-semibold text-ia hover:bg-ia/10";
  if (!reference)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={figer} className={bouton}>
          Et si ? Comparer
        </button>
        <span className="text-[0.82rem] text-texte-doux">Gardez cette réponse en repère, puis changez un réglage.</span>
      </div>
    );
  return (
    <div className="rounded-(--r-2) border border-ia/40 bg-ia/5 p-3.5">
      <p className="text-[0.76rem] text-texte-doux">Écart avec le repère</p>
      <p className="mt-0.5 chiffre text-[1.15rem] font-semibold text-texte">{ecartTexte(r, reference, m)}</p>
      <p className="mt-1 text-[0.74rem] text-texte-doux">Repère en pointillés : {lectureCourte(reference, m)}</p>
      {differences.length ? (
        <ul className="mt-2 space-y-0.5 text-[0.74rem] text-texte-doux">
          {differences.slice(0, 3).map((c) => (
            <li key={c.name}>
              {nomChamp(c.name)} : {texteValeur(c.name, reference.inputs[c.name])} → <span className="text-texte">{texteValeur(c.name, r.inputs[c.name])}</span>
            </li>
          ))}
          {differences.length > 3 ? <li>et {nombre(differences.length - 3)} autre(s) variable(s)</li> : null}
        </ul>
      ) : (
        <p className="mt-2 text-[0.74rem] text-texte-doux">Changez un réglage pour voir l’écart.</p>
      )}
      <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1">
        <button type="button" onClick={revenir} className={bouton}>
          Revenir au repère
        </button>
        <button type="button" onClick={effacer} className="h-9 px-2 text-[0.78rem] text-texte-doux underline-offset-4 hover:text-texte hover:underline">
          Retirer
        </button>
      </div>
    </div>
  );
}

export interface ProprietesInstrument {
  fiche: FicheModele;
  resultat: ReponsePrediction | null;
  reference: ReponsePrediction | null;
  enCours: boolean;
  /** Le calcul dure depuis plusieurs secondes. */
  lent?: boolean;
  erreur: string;
  figer: () => void;
  revenir: () => void;
  effacer: () => void;
  /** Complément affiché sous la réponse (profil de la journée). */
  enfants?: ReactNode;
}

export default function Resultat({ fiche: m, resultat: r, reference, enCours, lent = false, erreur, figer, revenir, effacer, enfants }: ProprietesInstrument) {
  const facteurs = (r?.top_factors?.facteurs ?? []).filter((f) => f.sens !== "neutre").slice(0, 6);
  const max = Math.max(...facteurs.map((f) => Math.abs(f.contribution)), 1e-12);
  const md = r ? mode(r) : m.task === "regression" ? "regression" : m.decision_threshold !== null ? "binaire" : "multiclasse";
  const alerte = m.dataset !== "driver";
  const voyant = (f: (typeof facteurs)[number]) => (
    <li key={f.name} className="min-w-0">
      <WarningLight
        etat={f.sens}
        picto={pictoChamp(f.name)}
        intensite={Math.abs(f.contribution) / max}
        libelle={nomChamp(f.name)}
        valeur={texteValeur(f.name, f.valeur)}
        mesure={
          md === "regression"
            ? variation(f.contribution, decimalesEcart(m), uniteLisible(m) ? `${ESPACE_FINE}${uniteLisible(m)}` : "")
            : variation(f.contribution * 100, 0, `${ESPACE_FINE}pts`)
        }
      />
    </li>
  );

  return (
    <HudPanel
      as="div"
      titre="Réponse"
      repere={
        <span className="flex items-center gap-2">
          <Temoin etat={erreur ? "alerte" : enCours ? "attention" : "ia"} pulse={enCours} />
          {erreur ? "Erreur" : enCours ? "Calcul…" : "À jour"}
        </span>
      }
      corpsClassName="space-y-6"
    >
      {!r ? (
        erreur ? (
          <p role="alert" className="text-danger-texte">
            {erreur}
          </p>
        ) : (
          <div className="grid place-items-center gap-4 py-10 text-center" role="status">
            <span className="squelette size-48 rounded-full" />
            <p className="text-sm text-texte-doux">{lent ? "Le service est très sollicité : le calcul continue…" : "Calcul de la réponse…"}</p>
          </div>
        )
      ) : (
        <>
          <div
            data-testid="resultat"
            data-prediction={r.prediction}
            data-score={r.score.valeur}
            className={cn(
              "grid items-center gap-x-6 gap-y-5 transition-opacity duration-300",
              md !== "regression" && "@md/instrument:grid-cols-[minmax(0,15.5rem)_minmax(0,1fr)]",
              enCours && "opacity-75",
            )}
          >
            {md === "regression" ? null : (
              <p className="font-titre text-[clamp(1.7rem,3.4vw,2.3rem)] leading-tight font-semibold text-texte @md/instrument:col-span-2">{verdict(r, m)}</p>
            )}
            {md === "binaire" ? (
              <>
                <Gauge
                  className="mt-3"
                  taille={210}
                  valeur={r.score.valeur}
                  seuil={r.threshold}
                  reference={reference?.score.valeur}
                  alerteAuDela={alerte}
                  teinte="cyan"
                  affichage={proportion(r.score.valeur, 0)}
                  legende={scoreCalibre(m) ? "probabilité" : "score"}
                  etiquettes={[proportion(0, 0), proportion(1, 0)]}
                  description={`${verdict(r, m)} : ${proportion(r.score.valeur)} ; la réponse bascule à ${proportion(r.threshold)}${reference ? ` ; repère ${proportion(reference.score.valeur)}` : ""}.`}
                />
                <div className="min-w-0 space-y-4">
                  <p className="text-[0.95rem] leading-relaxed text-texte-doux">{precisionReponse(r, m)}</p>
                  <EtSi r={r} reference={reference} m={m} figer={figer} revenir={revenir} effacer={effacer} />
                </div>
              </>
            ) : md === "multiclasse" ? (
              <>
                <ArcsClasses r={r} reference={reference} />
                <div className="min-w-0 space-y-4">
                  <ul className="space-y-1.5">
                    {Object.entries(r.probabilities ?? {}).map(([k, p], i) => (
                      <li key={k} className="flex items-center gap-2.5 text-[0.86rem]">
                        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: COULEURS_CLASSES[i % COULEURS_CLASSES.length] }} />
                        <span className={cn("flex-1", String(r.prediction) === k ? "font-semibold text-texte" : "text-texte-doux")}>
                          {r.class_labels?.[k] ?? k}
                        </span>
                        <span className="chiffre text-texte">{proportion(p)}</span>
                        {reference?.probabilities ? (
                          <span className="w-16 text-right chiffre text-[0.74rem] text-texte-doux">
                            {variation((p - (reference.probabilities[k] ?? 0)) * 100, 1, `${ESPACE_FINE}pts`)}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <p className="text-[0.95rem] leading-relaxed text-texte-doux">{precisionReponse(r, m)}</p>
                  <EtSi r={r} reference={reference} m={m} figer={figer} revenir={revenir} effacer={effacer} />
                </div>
              </>
            ) : (
              <>
                <CompteurRegression r={r} reference={reference} m={m} />
                <p className="text-[0.95rem] leading-relaxed text-texte-doux">{precisionReponse(r, m)}</p>
                <EtSi r={r} reference={reference} m={m} figer={figer} revenir={revenir} effacer={effacer} />
              </>
            )}
          </div>

          {/* Annonce pour les lecteurs d'écran : la réponse seule, sans le détail. */}
          <p aria-live="polite" className="sr-only">
            {lectureCourte(r, m)}
          </p>

          {enfants}

          {facteurs.length ? (
            <section aria-labelledby="titre-facteurs">
              <h4 id="titre-facteurs" className="text-[0.95rem] font-semibold text-texte">
                Ce qui pèse le plus ici
              </h4>
              <ul className="mt-4 grid min-w-0 grid-cols-1 gap-4">{facteurs.slice(0, 3).map(voyant)}</ul>
              <details className="pli mt-4">
                <summary>Comprendre ce calcul</summary>
                <div className="space-y-4 pt-3">
                  {facteurs.length > 3 ? <ul className="grid min-w-0 grid-cols-1 gap-4">{facteurs.slice(3).map(voyant)}</ul> : null}
                  <p className="text-[0.88rem] leading-relaxed text-texte-doux">{interpretation(r, m)}</p>
                  <p className="text-[0.82rem] leading-relaxed text-texte-doux">{r.top_factors?.methode}</p>
                </div>
              </details>
            </section>
          ) : null}
          <p className="border-t border-bordure pt-4 text-[0.88rem] leading-relaxed text-texte-doux">
            <span className="font-semibold text-texte">Peut-on s’y fier ? </span>
            {phrasePrecision(m)}
          </p>
          {erreur ? (
            <p role="alert" className="text-[0.85rem] text-danger-texte">
              {erreur}
            </p>
          ) : null}
        </>
      )}
    </HudPanel>
  );
}

/** Barre compacte flottante (mobile, au-dessus du bouton Copilote) : la valeur reste visible pendant le réglage du scénario. */
export function BarreMobile({
  resultat: r,
  fiche: m,
  visible,
  enCours,
}: {
  resultat: ReponsePrediction | null;
  fiche: FicheModele;
  visible: boolean;
  enCours: boolean;
}) {
  if (!r) return null;
  const md = mode(r);
  const p = md === "regression" ? null : r.score.valeur;
  return (
    <a
      href={`#${ANCRE_PREDIRE}`}
      inert={!visible}
      aria-label={`Prédiction : ${lectureCourte(r, m)}. Revenir à la réponse.`}
      className={cn(
        "fixed inset-x-3 bottom-[4.6rem] z-30 flex items-center gap-3 rounded-full border border-ia/40 px-4 py-2.5 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.8)] verre transition-[transform,opacity] duration-300 lg:hidden",
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
      )}
    >
      <Temoin etat={enCours ? "attention" : "ia"} pulse={enCours} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3 text-[0.95rem] font-semibold text-texte">
          {/* Le chiffre ne se coupe jamais : seul le texte se réduit. */}
          <span className="truncate">{p === null ? lectureCourte(r, m) : verdict(r, m)}</span>
          {p === null ? null : <span className="shrink-0 chiffre">{proportion(p, 0)}</span>}
        </span>
        {p !== null ? (
          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-grille">
            <span className="block h-full rounded-full bg-ia transition-[width] duration-500" style={{ width: `${p * 100}%` }} />
          </span>
        ) : null}
      </span>
      <span aria-hidden className="shrink-0 text-ia">
        ↑
      </span>
    </a>
  );
}
