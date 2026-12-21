import Link from "next/link";
import { EnTetePage } from "@/components/layout/EnTetePage";
import { Temoin } from "@/components/ui/WarningLight";
import { lireModeles } from "@/lib/donnees";
import { nombre, proportion } from "@/lib/format";
import { cn } from "@/lib/utils";
import variables from "@/i18n/variables_fr.json";
import { JEUX_DE_DONNEES, TACHES } from "@/config/site";
import type { ResumeModele } from "@/types/modeles";
import { REGLE_VOYANT, Reglette, convaincant, fmtMetrique, gainNormalise } from "@/components/predire/gain";
import { cibleFr } from "@/components/predire/libelles";

export const metadata = {
  title: "Prédire",
  description: "Tableau de bord des 12 modèles supervisés : choisir un modèle de classification ou de régression pour simuler une situation routière.",
};

const NOM_TACHE = { classification: "Classification", regression: "Régression" } as const;

/** Mesure complémentaire du jeu de test : capacité à classer (ROC-AUC) ou part de variance expliquée (R²). */
function secondaire(m: ResumeModele): [string, number] | null {
  for (const k of ["ROC-AUC", "ROC-AUC (OvR)", "R²"]) if (m.metrics_test[k] !== undefined) return [k, m.metrics_test[k]];
  return null;
}

function Lecture({ m }: { m: ResumeModele }) {
  const { nom, valeur, baseline } = m.metrique_principale;
  const s = secondaire(m);
  const g = gainNormalise(m.metrique_principale);
  return (
    <>
      <Link href={`/predire/${m.dataset}/${m.task}`} className="font-semibold text-texte underline-offset-4 hover:text-ia hover:underline">
        {cibleFr(m)?.label ?? m.title}
      </Link>
      <span className="text-texte-doux"> · {variables.datasets[m.dataset]}</span>
      <span className="mt-0.5 block">
        {nom} <span className="chiffre text-texte">{fmtMetrique(valeur)}</span> contre <span className="chiffre">{fmtMetrique(baseline)}</span> pour la
        référence
        {g === null ? "" : `, ${proportion(g, 0)} de l’écart comblé`}
        {s ? ` ; ${s[0]} ${fmtMetrique(s[1])}` : ""}.
      </span>
    </>
  );
}

function Case({ m }: { m: ResumeModele }) {
  const { nom, valeur } = m.metrique_principale;
  const vert = convaincant(m.metrique_principale);
  const s = secondaire(m);
  return (
    <Link
      href={`/predire/${m.dataset}/${m.task}`}
      className={cn(
        "group relative flex h-full flex-col gap-4 overflow-hidden rounded-(--r-3) border bg-fond-eleve p-5 transition-[border-color,box-shadow,transform] duration-500 ease-(--sortie-douce) hover:-translate-y-0.5 sm:p-6",
        "border-bordure hover:border-ia hover:shadow-lueur-cyan",
      )}
    >
      <span aria-hidden className="balayage pointer-events-none absolute inset-0 opacity-40" />
      <span className="relative flex items-center justify-between gap-3">
        <span className="signal text-[0.62rem] text-texte-doux">
          {NOM_TACHE[m.task]} · {nom}
        </span>
        <span className="flex items-center gap-2 text-[0.7rem] text-texte-doux">
          <Temoin etat={vert ? "ok" : "attention"} pulse={vert} />
          {vert ? "Convaincant" : "Modeste"}
        </span>
      </span>
      <span className="relative min-w-0">
        <span className="block text-[1.02rem] leading-snug font-semibold text-texte">{cibleFr(m)?.label ?? m.title}</span>
        <span className="mt-0.5 block truncate text-[0.78rem] text-texte-doux">{m.champion}</span>
      </span>
      <span className="relative flex items-end justify-between gap-3">
        <span className="chiffre text-[2.3rem] leading-none font-semibold text-texte transition-colors group-hover:text-ia">{fmtMetrique(valeur)}</span>
        {s ? (
          <span className="text-right text-[0.72rem] text-texte-doux">
            {s[0]}
            <span className="block chiffre text-[0.95rem] text-texte">{fmtMetrique(s[1])}</span>
          </span>
        ) : null}
      </span>
      <Reglette m={m.metrique_principale} className="relative mt-auto" />
    </Link>
  );
}

export default async function Catalogue() {
  const { modeles, meta } = await lireModeles();
  const convaincants = modeles.filter((m) => convaincant(m.metrique_principale));
  const modestes = modeles.filter((m) => !convaincant(m.metrique_principale));
  const tri = (a: ResumeModele, b: ResumeModele) => (gainNormalise(b.metrique_principale) ?? -1) - (gainNormalise(a.metrique_principale) ?? -1);
  return (
    <>
      <EnTetePage
        espace="predire"
        miettes={[{ label: "Prédire" }]}
        titre={
          <>
            Le tableau de <em className="text-ia not-italic">bord.</em>
          </>
        }
        chapo={`${nombre(modeles.length)} modèles supervisés, un par dataset et par tâche. Chaque instrument compare le champion du notebook à sa référence sur le jeu de test ; ouvrez-en un pour simuler un scénario.`}
      />
      <div className="conteneur pb-24">
        {/* Planche de bord : 6 datasets × 2 tâches */}
        <div className="hidden grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,1fr)] gap-5 pb-3 md:grid" aria-hidden>
          <span />
          {TACHES.map((t) => (
            <span key={t} className="signal text-[0.66rem] text-texte-doux">
              {NOM_TACHE[t]} · {t === "classification" ? "PR-AUC ou Macro-F1, plus haut = meilleur" : "MAE, plus bas = meilleur"}
            </span>
          ))}
        </div>
        <div className="grid gap-y-3">
          {JEUX_DE_DONNEES.map((dataset) => (
            <section
              key={dataset}
              aria-labelledby={`jeu-${dataset}`}
              className="grid gap-4 border-t border-bordure pt-5 pb-4 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,1fr)] md:gap-5"
            >
              <h2 id={`jeu-${dataset}`} className="self-center font-titre text-[1.3rem] leading-tight text-texte">
                {variables.datasets[dataset]}
              </h2>
              {TACHES.map((t) => {
                const m = modeles.find((x) => x.dataset === dataset && x.task === t);
                return m ? <Case key={m.id} m={m} /> : null;
              })}
            </section>
          ))}
        </div>

        {/* Lecture honnête */}
        <section aria-labelledby="titre-lecture" className="mt-20 grid gap-10 border-t border-bordure pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div>
            <p className="signal text-[0.66rem] text-texte-doux">Lecture honnête</p>
            <h2 id="titre-lecture" className="mt-2 text-titre-2">
              Ce que valent ces modèles
            </h2>
            <p className="mt-5 text-[0.92rem] leading-relaxed text-texte-doux">{REGLE_VOYANT}</p>
            <p className="mt-4 text-[0.78rem] text-texte-doux">
              Chiffres lus dans {meta.source}, générés par {meta.script}.
            </p>
          </div>
          <div className="grid gap-8 md:grid-cols-2">
            <div>
              <h3 className="flex items-center gap-2.5 text-[1.05rem] font-semibold text-texte">
                <Temoin etat="ok" /> {nombre(convaincants.length)} modèles convaincants
              </h3>
              <ul className="mt-4 space-y-3 text-[0.88rem] leading-relaxed text-texte-doux">
                {[...convaincants].sort(tri).map((m) => (
                  <li key={m.id} className="border-l-2 border-positif/50 pl-3">
                    <Lecture m={m} />
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[0.84rem] text-texte">
                Ce sont les plus utiles pour la démonstration : leurs estimations s’écartent nettement de la référence.
              </p>
            </div>
            <div>
              <h3 className="flex items-center gap-2.5 text-[1.05rem] font-semibold text-texte">
                <Temoin etat="attention" /> {nombre(modestes.length)} modèles modestes
              </h3>
              <ul className="mt-4 space-y-3 text-[0.88rem] leading-relaxed text-texte-doux">
                {[...modestes].sort(tri).map((m) => (
                  <li key={m.id} className="border-l-2 border-accent/50 pl-3">
                    <Lecture m={m} />
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[0.84rem] text-texte">
                Ils battent la référence, mais de peu : à lire comme des tendances sur des situations comparables, pas comme des prédictions individuelles
                fiables.
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
