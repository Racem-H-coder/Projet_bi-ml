"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { ClustersDataset, AlgoCluster } from "@/types/clusters";
import { GalerieFigures } from "@/components/ui/Lightbox";
import { SceneCadre } from "./SceneCadre";
import { Metriques, nomsAlgo } from "./Metriques";
import { nombre, pourcent } from "@/lib/format";
const Nuage = dynamic(() => import("./NuageGL"), { ssr: false });
const couleurs = ["#ffb020", "#35e0d2", "#789aff", "#ff746b", "#6ce59d", "#cd92f0", "#f3f1ea"];
export function Clusters({ d }: { d: ClustersDataset }) {
  const [algo, choisir] = useState(d.algo_retenu),
    [g, isoler] = useState<number | null>(null),
    [survol, pointer] = useState<number | null>(null);
  const a = d.algorithmes[algo];
  const points = useMemo(() => (a.points?.valeurs ?? []).filter((p) => g === null || g === p[3]), [a.points, g]);
  const max = useMemo(() => {
    const abs = points.flatMap((p) => [Math.abs(p[0]), Math.abs(p[1])]).sort((x, y) => x - y);
    return abs[Math.floor(abs.length * 0.98)] || 1;
  }, [points]);
  const info = a.profils.find((p) => p.cluster === survol);
  const nom = (x: number) => (x === -1 ? "Bruit" : "Groupe " + x);
  return (
    <div className="fiche">
      <div className="barre">
        {(Object.keys(d.algorithmes) as AlgoCluster[])
          .filter((s) => d.algorithmes[s].disponible)
          .map((s) => (
            <button
              className="choix"
              key={s}
              aria-pressed={s === algo}
              onClick={() => {
                choisir(s);
                isoler(null);
                pointer(null);
              }}
            >
              {nomsAlgo[s]}
            </button>
          ))}
        <label className="ml-auto">
          Isoler un groupe{" "}
          <select value={g ?? ""} onChange={(e) => isoler(e.target.value === "" ? null : +e.target.value)}>
            <option value="">Tous les groupes</option>
            {a.profils.map((p) => (
              <option key={p.cluster} value={p.cluster}>
                {nom(p.cluster)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {a.points && (
        <>
          <SceneCadre
            apercu={
              <svg className="size-full" viewBox="-5 -3 10 6" role="img" aria-label="Projection statique des deux premières composantes principales">
                {points
                  .filter((_, i) => i % 4 === 0)
                  .map((p, i) => (
                    <circle key={i} cx={(3 * p[0]) / max} cy={(-2.7 * p[1]) / max} r=".024" fill={p[3] < 0 ? "#8c96a3" : couleurs[p[3] % couleurs.length]} />
                  ))}
              </svg>
            }
          >
            <Nuage points={points} survol={pointer} isoler={isoler} />
          </SceneCadre>
          <p className="note">
            {info ? info.resume_fr : "Projection en composantes principales. Faites pivoter le nuage ou choisissez un groupe dans le sélecteur."} ·{" "}
            {nombre(points.length)} points
          </p>
        </>
      )}
      <Metriques m={a.metriques} />
      <h2 className="mt-6 text-titre-2">Profils observés</h2>
      <ul className="grille">
        {a.profils
          .filter((p) => g === null || p.cluster === g)
          .map((p) => (
            <li key={p.cluster}>
              <button
                type="button"
                className="profil"
                aria-pressed={g === p.cluster}
                onClick={() => isoler(g === p.cluster ? null : p.cluster)}
                style={{ "--teinte": p.cluster < 0 ? "#8c96a3" : couleurs[p.cluster % couleurs.length] } as React.CSSProperties}
              >
                <span className="profil-tete">
                  <span aria-hidden className="profil-point" />
                  <span className="signal">{nom(p.cluster)}</span>
                  <span className="ml-auto chiffre">{pourcent(p.part_pct)}</span>
                </span>
                <span aria-hidden className="profil-barre">
                  <span style={{ width: `${Math.min(100, p.part_pct)}%` }} />
                </span>
                <span className="profil-texte">{p.resume_fr}</span>
                <span className="profil-action">{g === p.cluster ? "Afficher tous les groupes" : "Isoler ce groupe"}</span>
              </button>
            </li>
          ))}
      </ul>
      <h2 className="mt-6 text-titre-2">Choix de l’algorithme</h2>
      <p>{d.justification}</p>
      {a.avertissement && <p>{a.avertissement}</p>}
      <details className="panneau">
        <summary>Consulter la règle de sélection et les extraits des notebooks</summary>
        <p className="my-4">{d.justification_detail.regle}</p>
        {d.justification_detail.citations.map((c, i) => (
          <blockquote key={i} className="my-4">
            <p>{c.texte}</p>
            <cite className="note break-all">{c.source}</cite>
          </blockquote>
        ))}
      </details>
      <GalerieFigures figures={a.figures.map((f) => ({ src: f.fichier, titre: f.titre, legende: f.source }))} />
      <a className="underline" href={"/data/clusters/" + d.dataset + ".json"}>
        Télécharger les données et leur provenance
      </a>
    </div>
  );
}
