import { notFound } from "next/navigation";
import { Entete } from "@/components/explorer/Entete";
import { Clusters } from "@/components/explorer/Clusters";
import { lireClusters, lireIndexClusters } from "@/lib/donnees";
export async function generateStaticParams() {
  return (await lireIndexClusters()).datasets.map((d) => ({ dataset: d.dataset }));
}
export default async function Page({ params }: { params: Promise<{ dataset: string }> }) {
  const id = (await params).dataset;
  const entree = (await lireIndexClusters()).datasets.find((v) => v.dataset === id);
  if (!entree) notFound();
  const d = await lireClusters(entree.dataset);
  return (
    <>
      <Entete titre={d.titre} description={d.rappel_cible} section={{ titre: "Clusters", href: "/explorer/clusters" }} />
      <div className="conteneur">
        <Clusters d={d} />
      </div>
    </>
  );
}
