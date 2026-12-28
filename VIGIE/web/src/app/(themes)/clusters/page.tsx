import type { Metadata } from "next";
import Link from "next/link";
import { Entete } from "@/components/explorer/Entete";
import { nomsAlgo } from "@/components/explorer/Metriques";
import { cheminClusters } from "@/config/themes";
import { lireIndexClusters } from "@/lib/donnees";
import { nombre, pourcent } from "@/lib/format";

export const metadata: Metadata = {
  title: "Profils de circulation · clustering",
  description: "Six jeux de données segmentés par K-Means, DBSCAN ou GMM : l'algorithme retenu, ses métriques et le profil le plus marquant.",
};

const PALETTE = ["#ffb020", "#35e0d2", "#789aff", "#ff746b", "#6ce59d", "#cd92f0", "#f3f1ea"];

function Jauge({ libelle, valeur, texte }: { libelle: string; valeur: number | null; texte: string }) {
  return (
    <div className="grid gap-1.5">
      <span className="flex justify-between text-[0.72rem] text-texte-doux">
        <span>{libelle}</span>
        <span className="chiffre text-texte">{valeur === null ? "Non calculé" : texte}</span>
      </span>
      <span aria-hidden className="h-1 rounded-full bg-bordure">
        {valeur !== null && <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(0, Math.min(1, valeur)) * 100}%` }} />}
      </span>
    </div>
  );
}

export default async function Page() {
  const index = await lireIndexClusters();
  return (
    <>
      <Entete
        titre="Profils de circulation"
        miette="Clusters"
        description="Six jeux de données, découpés en groupes qui se ressemblent. Les algorithmes ne voient jamais la cible : les taux affichés sont calculés après coup."
      />
      <div className="conteneur grid gap-8">
        <p className="flex flex-wrap items-center gap-3 text-[0.9rem] text-texte-doux">
          <span className="rounded-[3px] bg-ia px-2 py-1 signal text-[0.6rem] text-ia-encre">Rappel</span>
          {index.rappel_cible}
        </p>
        <ol className="couloirs">
          {index.datasets.map((d, i) => {
            const k = d.n_clusters ?? d.metriques.n_clusters ?? 0;
            return (
              <li key={d.dataset}>
                <Link className="couloir" href={cheminClusters(d.dataset)}>
                  <span className="couloir-rang chiffre">{String(i + 1).padStart(2, "0")}</span>
                  <span className="grid content-start gap-2">
                    <span className="repere">Cible · {d.cible.libelle}</span>
                    <span className="couloir-titre">{d.titre} →</span>
                    <span className="note">
                      <span className="chiffre text-texte">{nombre(d.n_echantillon ?? d.n_lignes)}</span> observations ·{" "}
                      {d.algos_disponibles.map((a) => nomsAlgo[a]).join(", ")}
                    </span>
                  </span>
                  <span className="grid content-start gap-3">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="couloir-algo signal">{nomsAlgo[d.algo_retenu]}</span>
                      <span className="text-[0.8rem] text-texte-doux">
                        <span className="chiffre text-texte">{nombre(k)}</span> groupes
                      </span>
                      <span aria-hidden className="flex gap-1">
                        {Array.from({ length: k }, (_, j) => (
                          <span
                            key={j}
                            className="size-2 rounded-full"
                            style={{ background: PALETTE[j % PALETTE.length], boxShadow: `0 0 8px ${PALETTE[j % PALETTE.length]}` }}
                          />
                        ))}
                      </span>
                    </span>
                    <Jauge libelle="Silhouette" valeur={d.metriques.silhouette} texte={nombre(d.metriques.silhouette, 3)} />
                    <Jauge
                      libelle="Couverture"
                      valeur={d.metriques.couverture_pct === null ? null : d.metriques.couverture_pct / 100}
                      texte={pourcent(d.metriques.couverture_pct)}
                    />
                  </span>
                  {d.profil_marquant && (
                    <span className="couloir-profil">
                      <span className="signal text-[0.6rem] text-texte-doux">
                        Profil marquant · groupe {d.profil_marquant.cluster} · <span className="chiffre">{pourcent(d.profil_marquant.part_pct)}</span>
                      </span>
                      <span>{d.profil_marquant.resume_fr}</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ol>
        <p className="note max-w-[70ch]">{index.regle_selection}</p>
      </div>
    </>
  );
}
