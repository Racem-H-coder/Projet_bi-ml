"use client";

import Link from "next/link";
import { RoadSign } from "@/components/signaletique/RoadSign";
import { Gauge } from "@/components/ui/Gauge";
import { Temoin } from "@/components/ui/WarningLight";
import { nomChamp, traduction } from "@/components/predire/libelles";
import { adresseActuelle } from "@/config/themes";
import { avecUnite, metrique, nombre, pourcent, proportion, variation } from "@/lib/format";
import { cn } from "@/lib/utils";
import styles from "./conversation.module.css";
import { lienCopilote } from "./liens";
import type {
  ResultatCatalogue,
  ResultatClusters,
  ResultatComparaison,
  ResultatFiche,
  ResultatKpis,
  ResultatLien,
  ResultatOutil,
  ResultatPrediction,
} from "./types";

const valeurTexte = (champ: string, v: unknown) => (typeof v === "number" ? nombre(v, Number.isInteger(v) ? 0 : 1) : traduction(champ, String(v)));

function Source({ r }: { r: ResultatOutil }) {
  return (
    <details className={styles.source}>
      <summary>Source · {r.source}</summary>
      <pre>{JSON.stringify(r, null, 2)}</pre>
    </details>
  );
}

function Lien({ r }: { r: ResultatLien }) {
  const { href, libelle } = lienCopilote(r);
  return (
    <RoadSign href={href} couleur={r.espace === "predire" ? "vert" : "bleu"} taille="sm" direction="haut-droite" className={styles.panneau}>
      {libelle}
    </RoadSign>
  );
}

/** Mini-courbe annotée : années extrêmes et valeurs minimale / maximale écrites sur la courbe. */
function Courbe({ serie, annee }: { serie: { annee: number; collisions: number }[]; annee: number }) {
  if (serie.length < 2) return null;
  const L = 300,
    H = 86,
    m = 14;
  const vals = serie.map((s) => s.collisions);
  const min = Math.min(...vals),
    max = Math.max(...vals);
  const x = (i: number) => m + (i * (L - 2 * m)) / (serie.length - 1);
  const y = (v: number) => 18 + ((max - v) * (H - 36)) / Math.max(max - min, 1);
  const iMax = vals.indexOf(max),
    iMin = vals.indexOf(min),
    iCour = serie.findIndex((s) => s.annee === annee);
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className={styles.courbe} role="img" aria-label={serie.map((s) => `${s.annee} : ${nombre(s.collisions)}`).join(", ")}>
      <polyline points={serie.map((s, i) => `${x(i)},${y(s.collisions)}`).join(" ")} />
      {[iMax, iMin].map((i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(vals[i])} r="2.6" />
          <text x={x(i)} y={y(vals[i]) + (i === iMax ? -6 : 13)} textAnchor={i === 0 ? "start" : i === serie.length - 1 ? "end" : "middle"}>
            {nombre(vals[i])}
          </text>
        </g>
      ))}
      {iCour >= 0 && <circle className={styles.courant} cx={x(iCour)} cy={y(vals[iCour])} r="4" />}
      <text x={m} y={H - 2} className={styles.axe}>
        {serie[0].annee}
      </text>
      <text x={L - m} y={H - 2} textAnchor="end" className={styles.axe}>
        {serie[serie.length - 1].annee}
      </text>
    </svg>
  );
}

function Kpis({ r }: { r: ResultatKpis }) {
  const lignes = [
    ["collisions", "Collisions", nombre(r.mesures.collisions)],
    ["ksi", "Graves ou mortelles", nombre(r.mesures.ksi)],
    ["taux_ksi_pct", "Taux KSI", pourcent(r.mesures.taux_ksi_pct, 2)],
    ["victimes", "Victimes", nombre(r.mesures.victimes)],
  ] as const;
  return (
    <>
      <dl className={styles.mesures}>
        {lignes.map(([cle, libelle, valeur]) => {
          const v = r.variations_pct[cle];
          return (
            <div key={cle}>
              <dt>{libelle}</dt>
              <dd className="chiffre">{valeur}</dd>
              {v != null && (
                <dd className={cn(styles.variation, v > 0 ? styles.hausse : styles.baisse)}>
                  {variation(v)} <span className="sr-only">sur un an</span>
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      <figure className={styles.figure}>
        <Courbe serie={r.serie} annee={r.annee} />
        <figcaption>Collisions déclarées par année · point plein = {r.annee}</figcaption>
      </figure>
    </>
  );
}

function Clusters({ r }: { r: ResultatClusters }) {
  const profils = [...r.profils].sort((a, b) => (b.part_pct ?? 0) - (a.part_pct ?? 0));
  const max = Math.max(...profils.map((p) => p.part_pct ?? 0), 1);
  return (
    <>
      <p className={styles.sousTitre}>
        {r.algorithme_libelle}
        {r.algorithme === r.algo_retenu ? " · algorithme retenu" : ""} · {nombre(r.nombre_groupes)} groupes
        {r.metriques.silhouette != null ? ` · silhouette ${metrique(r.metriques.silhouette)}` : ""}
      </p>
      <ol className={styles.barres}>
        {profils.slice(0, 6).map((p) => (
          <li key={p.groupe}>
            <span className={styles.barreTete}>
              <b>Groupe {p.groupe}</b>
              <span className="chiffre">{pourcent(p.part_pct)}</span>
            </span>
            <span className={styles.piste} aria-hidden>
              <i style={{ width: `${(100 * (p.part_pct ?? 0)) / max}%` }} />
            </span>
            <small>{p.resume}</small>
          </li>
        ))}
      </ol>
    </>
  );
}

function Entrees({ entrees, nbDefauts }: { entrees: Record<string, unknown>; nbDefauts: number }) {
  const liste = Object.entries(entrees);
  return (
    <div className={styles.entrees}>
      {liste.map(([k, v]) => (
        <span key={k}>
          {nomChamp(k)} <b>{valeurTexte(k, v)}</b>
        </span>
      ))}
      <span className={styles.defauts}>{nbDefauts > 0 ? `+ ${nombre(nbDefauts)} entrées à leur valeur par défaut` : "Toutes les entrées sont précisées"}</span>
    </div>
  );
}

function Prediction({ r }: { r: ResultatPrediction }) {
  const probas = r.probabilites ?? [];
  const positive = probas.length === 2 ? probas[1] : probas.find((p) => String(p.classe) === String(r.classe_predite));
  return (
    <>
      <div className={styles.instrument}>
        {r.tache === "classification" && positive ? (
          <Gauge
            valeur={positive.valeur}
            seuil={r.seuil}
            taille={168}
            teinte="cyan"
            alerteAuDela={probas.length === 2}
            affichage={proportion(positive.valeur)}
            legende={positive.libelle}
            etiquettes={[pourcent(0, 0), pourcent(100, 0)]}
            description={`Probabilité « ${positive.libelle} » : ${proportion(positive.valeur)}${r.seuil != null ? `, seuil de décision ${proportion(r.seuil)}` : ""}. Classe prédite : ${r.libelle ?? ""}.`}
          />
        ) : (
          <div className={styles.compteur}>
            <span className="chiffre">{nombre(r.valeur)}</span>
            <small>{r.unite ?? "valeur estimée"}</small>
            {r.intervalle && (
              <span className={styles.plage}>
                plage ± MAE : {nombre(r.intervalle.bas)} – {avecUnite(r.intervalle.haut, r.unite)}
              </span>
            )}
          </div>
        )}
        <div className={styles.lecture}>
          {r.tache === "classification" ? (
            <>
              <p className={styles.verdict}>
                Classe prédite <b>{r.libelle}</b>
              </p>
              <ul className={styles.probas}>
                {probas.map((p) => (
                  <li key={p.classe}>
                    <span>{p.libelle}</span>
                    <span className="chiffre">{proportion(p.valeur)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className={styles.verdict}>{r.score.nature}</p>
          )}
          {r.facteurs.length > 0 && (
            <ul className={styles.facteurs} aria-label="Facteurs les plus influents">
              {r.facteurs.slice(0, 3).map((f) => (
                <li key={f.nom}>
                  <Temoin etat={f.sens === "hausse" ? "hausse" : f.sens === "baisse" ? "baisse" : "neutre"} />
                  {nomChamp(f.nom)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <Entrees entrees={r.entrees_fournies} nbDefauts={r.nb_defauts} />
    </>
  );
}

function Comparaison({ r }: { r: ResultatComparaison }) {
  const proba = r.tache === "classification";
  const lignes = [{ nom: r.reference.nom, score: r.reference.score, ecart: null as number | null }, ...r.scenarios];
  const max = proba ? 1 : Math.max(...lignes.map((l) => l.score), 1);
  const fmt = (v: number) => (proba ? proportion(v) : avecUnite(v, r.unite));
  return (
    <>
      <p className={styles.sousTitre}>{r.nature}</p>
      <ol className={cn(styles.barres, styles.scenarios)}>
        {lignes.map((l, i) => (
          <li key={l.nom + i} className={i === 0 ? styles.reference : undefined}>
            <span className={styles.barreTete}>
              <b>{l.nom}</b>
              <span className="chiffre">
                {fmt(l.score)}
                {l.ecart != null && <em>{proba ? variation(l.ecart * 100, 1, " pt") : variation(l.ecart, 0, "")}</em>}
              </span>
            </span>
            <span className={styles.piste} aria-hidden>
              <i style={{ width: `${(100 * l.score) / max}%` }} />
              {proba && r.seuil != null && <s style={{ left: `${100 * r.seuil}%` }} />}
            </span>
          </li>
        ))}
      </ol>
      <Entrees entrees={r.reference.entrees_fournies} nbDefauts={r.nb_defauts} />
    </>
  );
}

function Catalogue({ r }: { r: ResultatCatalogue }) {
  return (
    <ul className={styles.catalogue}>
      {r.modeles.map((m) => {
        const mieux =
          m.metrique.valeur != null &&
          m.metrique.baseline != null &&
          (m.metrique.sens === "bas" ? m.metrique.valeur < m.metrique.baseline : m.metrique.valeur > m.metrique.baseline);
        return (
          <li key={m.id}>
            <Temoin etat={mieux ? "ok" : "attention"} />
            <Link href={adresseActuelle(m.lien)}>{m.titre}</Link>
            <span className="chiffre">
              {m.metrique.nom} {metrique(m.metrique.valeur)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Fiche({ r }: { r: ResultatFiche }) {
  const { valeur, baseline, nom, sens } = r.metrique;
  const max = Math.max(valeur ?? 0, baseline ?? 0, sens === "haut" ? 1 : 0) || 1;
  return (
    <>
      <p className={styles.sousTitre}>
        Champion · {r.champion} · {nombre(r.entrees.length)} entrées
      </p>
      <ol className={styles.barres}>
        {[
          ["Modèle", valeur],
          ["Baseline", baseline],
        ].map(([libelle, v]) => (
          <li key={String(libelle)} className={libelle === "Baseline" ? styles.reference : undefined}>
            <span className={styles.barreTete}>
              <b>
                {libelle} · {nom}
              </b>
              <span className="chiffre">{metrique(v as number | null)}</span>
            </span>
            <span className={styles.piste} aria-hidden>
              <i style={{ width: `${(100 * ((v as number | null) ?? 0)) / max}%` }} />
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.note}>
        {sens === "bas" ? "Plus bas = meilleur." : "Plus haut = meilleur."}
        {r.seuil != null ? ` Seuil de décision : ${metrique(r.seuil, 2)}.` : ""} {r.cible.definition}
      </p>
    </>
  );
}

const TITRES: Record<ResultatOutil["type"], string> = {
  lien: "",
  kpis: "Indicateurs",
  clusters: "Profils",
  prediction: "Prédiction",
  comparaison: "Et si ?",
  catalogue: "Registre",
  fiche: "Fiche du modèle",
};

/** Carte de résultat d'un outil, avec la réponse brute dépliable (« Source »). */
export function CarteResultat({ r }: { r: ResultatOutil }) {
  if (r.type === "lien") return <Lien r={r} />;
  return (
    <section className={styles.carte} aria-label={`${TITRES[r.type]} · ${r.titre}`}>
      <header>
        <span className={styles.repere}>{TITRES[r.type]}</span>
        <h4>{r.titre}</h4>
      </header>
      {r.type === "kpis" && <Kpis r={r} />}
      {r.type === "clusters" && <Clusters r={r} />}
      {r.type === "prediction" && <Prediction r={r} />}
      {r.type === "comparaison" && <Comparaison r={r} />}
      {r.type === "catalogue" && <Catalogue r={r} />}
      {r.type === "fiche" && <Fiche r={r} />}
      <Source r={r} />
    </section>
  );
}
