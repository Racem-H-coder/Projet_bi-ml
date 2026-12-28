import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Entete } from "@/components/explorer/Entete";
import { Clusters } from "@/components/explorer/Clusters";
import { ChevronButton } from "@/components/signaletique/ChevronButton";
import { CHEMIN_CLUSTERS, themeDeClusters } from "@/config/themes";
import { lireClusters, lireIndexClusters } from "@/lib/donnees";

type Props = { params: Promise<{ dataset: string }> };

export async function generateStaticParams() {
  return (await lireIndexClusters()).datasets.map((d) => ({ dataset: d.dataset }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { dataset } = await params;
  const entree = (await lireIndexClusters()).datasets.find((v) => v.dataset === dataset);
  if (!entree) return {};
  return {
    title: `Clusters · ${entree.titre}`,
    description: `${entree.titre} : les groupes d’observations qui se ressemblent, leurs profils et l’algorithme retenu.`,
  };
}

export default async function Page({ params }: Props) {
  const id = (await params).dataset;
  const entree = (await lireIndexClusters()).datasets.find((v) => v.dataset === id);
  if (!entree) notFound();
  const d = await lireClusters(entree.dataset);
  const theme = themeDeClusters(entree.dataset);
  return (
    <>
      <Entete titre={d.titre} description={d.rappel_cible} theme={theme} section={{ titre: "Clusters", href: CHEMIN_CLUSTERS }} />
      <div className="conteneur">
        <Clusters d={d} />
        <nav aria-label="Poursuivre" className="mt-12 flex flex-wrap gap-4 border-t border-bordure pt-8">
          {theme ? (
            <ChevronButton href={theme.href} variante="contour">
              Thème {theme.titre}
            </ChevronButton>
          ) : null}
          <ChevronButton href={CHEMIN_CLUSTERS} variante="discret">
            Tous les clusters
          </ChevronButton>
        </nav>
      </div>
    </>
  );
}
