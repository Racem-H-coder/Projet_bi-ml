import type { ReactNode } from "react";
import type { ReponseFiche } from "@/lib/api";
import { DataTable } from "@/components/ui/DataTable";
import { GalerieFigures } from "@/components/ui/Lightbox";
import { Etiquette } from "@/components/ui/primitives";
import { metrique, nombre, proportion } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Defilable, TABLE_DEFILABLE } from "./Defilable";
import { cibleFr, nomChamp } from "./libelles";

type Ligne = Record<string, string>;

/** Métriques : trois décimales, une seule au-delà de 100 (MAE en véh/h), deux pour les durées. */
function fmt(cle: string, v: number): string {
  if (/temps/i.test(cle)) return nombre(v, 2);
  return Math.abs(v) >= 100 ? nombre(v, 1) : metrique(v);
}
const plusBasMeilleur = (nom: string) => /MAE|RMSE|Déviance|Temps/i.test(nom);

function Bloc({ titre, children, className }: { titre: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0", className)}>
      <h3 className="mb-4 signal text-[0.7rem] text-texte">{titre}</h3>
      {children}
    </section>
  );
}

function Comparaison({ fiche }: { fiche: ReponseFiche }) {
  const m = fiche.card;
  const lignes = fiche.comparaison_modeles;
  if (!lignes.length) return <p className="text-texte-doux">Le notebook ne fournit pas de tableau de comparaison.</p>;
  const principale = fiche.metrique_principale.nom;
  const champion = m.provenance.metrics_row ?? m.champion;
  const modeles = [...new Set(lignes.map((l) => l["Modèle"]))];
  const jeux = new Set(lignes.map((l) => l["Jeu"]));
  const autres = Object.keys(lignes[0]).filter((k) => !["Modèle", "Jeu", principale].includes(k));
  const parModele = modeles.map((nom) => ({
    nom,
    test: lignes.find((l) => l["Modèle"] === nom && l["Jeu"] === "test"),
    validation: lignes.find((l) => l["Modèle"] === nom && l["Jeu"] === "validation"),
  }));
  const valeursTest = parModele.map((p) => Number(p.test?.[principale])).filter(Number.isFinite);
  const maxTest = Math.max(...valeursTest, 1e-12);
  type P = (typeof parModele)[number];
  const cellule = (l: Ligne | undefined, k: string) => {
    const v = l?.[k];
    return v === undefined || v === "" || !Number.isFinite(Number(v)) ? "—" : fmt(k, Number(v));
  };
  return (
    <>
      <Defilable libelle="Comparaison des modèles (défilement horizontal)">
        <DataTable<P>
          className={TABLE_DEFILABLE}
          dense
          legende={`Comparaison des modèles du notebook, ${principale} et autres mesures`}
          lignes={parModele}
          cleLigne={(p) => p.nom}
          enAvant={(p) => p.nom === champion}
          colonnes={[
            {
              cle: "modele",
              titre: "Modèle",
              className: "min-w-[10rem] sm:min-w-[14rem]",
              rendu: (p) => (
                <span className="flex flex-wrap items-center gap-2">
                  <span className={p.nom === champion ? "font-semibold text-texte" : "text-texte-doux"}>{p.nom}</span>
                  {p.nom === champion ? (
                    <Etiquette teinte="vert" className="text-texte">
                      Champion
                    </Etiquette>
                  ) : null}
                  {p.nom === m.baseline_name ? <Etiquette>Référence</Etiquette> : null}
                </span>
              ),
            },
            ...(jeux.has("validation")
              ? [{ cle: "val", titre: `${principale} · validation`, numerique: true, rendu: (p: P) => cellule(p.validation, principale) }]
              : []),
            {
              cle: "test",
              titre: `${principale} · test`,
              numerique: true,
              className: "sm:min-w-[11rem]",
              rendu: (p: P) => {
                const v = Number(p.test?.[principale]);
                if (!Number.isFinite(v)) return "—";
                return (
                  <span className="flex items-center justify-end gap-3">
                    <span aria-hidden className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-grille sm:block">
                      <span
                        className={cn("block h-full rounded-full", p.nom === champion ? "bg-positif" : "bg-texte-doux/60")}
                        style={{ width: `${(v / maxTest) * 100}%` }}
                      />
                    </span>
                    <span className={p.nom === champion ? "font-semibold text-texte" : undefined}>{fmt(principale, v)}</span>
                  </span>
                );
              },
            },
            ...autres.map((k) => ({ cle: k, titre: `${k} · test`, numerique: true, rendu: (p: P) => cellule(p.test, k) })),
          ]}
        />
      </Defilable>
      <p className="mt-3 text-[0.78rem] text-texte-doux">
        Ligne surlignée : le champion retenu par le notebook (sélection sur {m.selection_metric}). {principale}
        {plusBasMeilleur(principale) ? " : plus bas = meilleur." : " : plus haut = meilleur."}
        {jeux.has("validation") ? "" : " Ce notebook n’a pas de jeu de validation séparé."}
      </p>
    </>
  );
}

function Importance({ fiche }: { fiche: ReponseFiche }) {
  const lignes = fiche.importance_globale
    .map((l) => ({ variable: l.variable, importance: Number(l.importance), ecart: Number(l.ecart_type) }))
    .filter((l) => Number.isFinite(l.importance))
    .sort((a, b) => b.importance - a.importance);
  if (!lignes.length)
    return (
      <p className="text-[0.9rem] text-texte-doux">
        Le notebook de l’équipe n’exporte pas de tableau d’importance des variables
        {fiche.figures.some((f) => /importance/i.test(f)) ? " : voir la figure correspondante ci-dessous." : "."}
      </p>
    );
  const top = lignes.slice(0, 12);
  const max = Math.max(...top.map((l) => l.importance), 1e-12);
  const principale = fiche.metrique_principale.nom;
  return (
    <figure>
      <ul className="space-y-2.5">
        {top.map((l, i) => (
          <li key={l.variable} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] items-center gap-3 text-[0.84rem]">
            <span className={cn("truncate", i < 3 ? "text-texte" : "text-texte-doux")} title={nomChamp(l.variable)}>
              {nomChamp(l.variable)}
            </span>
            <span className="relative h-2 rounded-full bg-grille" aria-hidden>
              <span
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${(Math.max(0, l.importance) / max) * 100}%`,
                  background: i < 3 ? "var(--donnee)" : "color-mix(in srgb, var(--donnee) 55%, transparent)",
                }}
              />
            </span>
            <span className="text-right chiffre text-texte">{metrique(l.importance)}</span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-4 text-[0.78rem] leading-relaxed text-texte-doux">
        Importance par permutation calculée par le notebook sur le jeu de test : baisse moyenne de la {principale} quand les valeurs d’une variable sont
        mélangées. Les trois premières :{" "}
        {top
          .slice(0, 3)
          .map((l) => `${nomChamp(l.variable)} (${metrique(l.importance)} ± ${metrique(l.ecart)})`)
          .join(", ")}
        . {lignes.length > top.length ? `${nombre(lignes.length - top.length)} autres variables ont une importance plus faible.` : ""} Une importance globale ne
        dit pas dans quel sens joue la variable, ni pourquoi.
      </figcaption>
    </figure>
  );
}

export default function Fiche({ fiche }: { fiche: ReponseFiche }) {
  const m = fiche.card;
  const cible = cibleFr(m);
  const p = m.provenance;
  const metriques = Object.entries(m.metrics_test);
  return (
    <section id="fiche" aria-labelledby="titre-fiche" className="mt-20 scroll-mt-24 border-t border-bordure pt-12">
      <p className="signal text-[0.66rem] text-texte-doux">Transparence</p>
      <h2 id="titre-fiche" className="mt-2 text-titre-2">
        Fiche du modèle
      </h2>
      <p className="mt-4 max-w-[68ch] text-chapo text-texte-doux">{m.target.definition}</p>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Bloc titre="Cible et jeux de données">
          <dl className="grid gap-4 text-[0.9rem]">
            <div>
              <dt className="text-texte-doux">Ce que le modèle estime</dt>
              <dd className="mt-1 text-texte">
                {cible?.label ?? m.title}
                {m.target.classes ? (
                  <span className="mt-2 flex flex-wrap gap-2">
                    {Object.entries(m.target.classes).map(([k, v]) => (
                      <Etiquette key={k} teinte="neutre">
                        {k} · {v}
                      </Etiquette>
                    ))}
                  </span>
                ) : null}
              </dd>
            </div>
            {m.decision_threshold !== null ? (
              <div>
                <dt className="text-texte-doux">Seuil de décision (optimisé par le notebook)</dt>
                <dd className="mt-1 chiffre text-texte">{proportion(m.decision_threshold)}</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-texte-doux">Tailles des jeux</dt>
              <dd className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    ["Entraînement", m.sizes.train],
                    ["Validation", m.sizes.validation],
                    ["Test", m.sizes.test],
                  ] as const
                ).map(([nom, n]) => (
                  <span key={nom} className="rounded-(--r-2) border border-bordure bg-fond-eleve px-3 py-2.5">
                    <span className="block text-[0.72rem] text-texte-doux">{nom}</span>
                    <span className="mt-1 block chiffre text-[1.05rem] text-texte">{n === null ? "—" : nombre(n)}</span>
                  </span>
                ))}
              </dd>
              {m.sizes.validation === null ? <dd className="mt-2 text-[0.76rem] text-texte-doux">Pas de jeu de validation séparé dans ce notebook.</dd> : null}
            </div>
          </dl>
        </Bloc>

        <Bloc titre="Champion contre référence · jeu de test">
          <Defilable libelle="Métriques du champion et de la référence (défilement horizontal)">
            <DataTable<[string, number]>
              className={TABLE_DEFILABLE}
              dense
              legende="Métriques du champion et de la référence sur le jeu de test"
              lignes={metriques}
              cleLigne={([k]) => k}
              enAvant={([k]) => k === fiche.metrique_principale.nom}
              colonnes={[
                { cle: "m", titre: "Mesure", rendu: ([k]) => k },
                { cle: "c", titre: m.champion, numerique: true, rendu: ([k, v]) => <span className="text-texte">{fmt(k, v)}</span> },
                {
                  cle: "b",
                  titre: m.baseline_name ? "Référence" : "Référence (absente)",
                  numerique: true,
                  rendu: ([k]) => (m.baseline_test?.[k] === undefined ? "—" : fmt(k, m.baseline_test[k])),
                },
              ]}
            />
          </Defilable>
          {m.baseline_name ? <p className="mt-3 text-[0.78rem] text-texte-doux">Référence : {m.baseline_name}.</p> : null}
        </Bloc>
      </div>

      <Bloc titre="Comparaison des modèles du notebook" className="mt-14">
        <Comparaison fiche={fiche} />
      </Bloc>

      <div className="mt-14 grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Bloc titre="Importance globale des variables">
          <Importance fiche={fiche} />
        </Bloc>
        <Bloc titre="Variables écartées et pourquoi">
          <dl className="divide-y divide-bordure border-y border-bordure">
            {Object.entries(m.excluded_features).map(([k, v]) => (
              <div key={k} className="py-3">
                <dt className="text-[0.88rem] font-medium text-texte">{k.split(", ").map(nomChamp).join(", ")}</dt>
                <dd className="mt-1 text-[0.84rem] text-texte-doux">{v}</dd>
              </div>
            ))}
          </dl>
        </Bloc>
      </div>

      {fiche.figures.length ? (
        <Bloc titre="Figures du notebook" className="mt-14">
          <GalerieFigures
            figures={fiche.figures.map((src) => ({
              src,
              titre: decodeURIComponent(src.split("/").pop() ?? "Figure")
                .replace(/\.[^.]*$/, "")
                .replace(/^\d+[a-z]?_/, "")
                .replaceAll("_", " ")
                .replace(/^./, (c) => c.toUpperCase()),
              legende: p.notebook,
            }))}
          />
        </Bloc>
      ) : null}

      <Bloc titre="Provenance" className="mt-14">
        <dl className="grid gap-x-8 gap-y-4 text-[0.86rem] sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ["Notebook", p.notebook],
              ["Produit par", p.generated_by],
              ["scikit-learn", p.sklearn],
              ["Créé le", new Date(p.created_utc).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })],
              ["Graine aléatoire", nombre(p.seed)],
              ["Fichier du modèle d’origine", p.source_model],
              ["Découpage des données", p.split],
              ["Adaptateur des entrées", m.adapter],
            ] as const
          )
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-texte-doux">{k}</dt>
                <dd className="mt-1 break-words text-texte">{v}</dd>
              </div>
            ))}
        </dl>
      </Bloc>
    </section>
  );
}
