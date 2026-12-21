import type { MetriquesCluster } from "@/types/clusters";
import { nombre, pourcent } from "@/lib/format";
export function Metriques({ m }: { m: MetriquesCluster }) {
  return (
    <dl className="mesures">
      {[
        ["Groupes", nombre(m.n_clusters)],
        ["Silhouette", nombre(m.silhouette, 3)],
        ["Davies-Bouldin", nombre(m.davies_bouldin, 2)],
        ["Calinski-Harabasz", nombre(m.calinski_harabasz, 1)],
        ["Couverture", pourcent(m.couverture_pct)],
        ["Bruit", pourcent(m.bruit_pct)],
      ].map(([l, v]) => (
        <div key={l}>
          <dt>{l}</dt>
          <dd>{v === "—" ? "Non calculé" : v}</dd>
        </div>
      ))}
    </dl>
  );
}
export const nomsAlgo = { kmeans: "K-Means", gmm: "GMM", dbscan: "DBSCAN" } as const;
