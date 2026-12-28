import { PageTheme, metadonneesTheme, type ParametresPage } from "@/components/themes/PageTheme";
import { Retenir } from "@/components/themes/Retenir";
import { VisualisationsTrafic } from "@/components/themes/VisualisationsTrafic";
import { constatsTrafic, periodeMetro } from "@/lib/constats-trafic";
import { lireChicagoMeta, lireMetro } from "@/lib/donnees";

export const metadata = metadonneesTheme("trafic-et-villes");

/** Seul thème sans page Power BI : les visualisations de Chicago et de l'I-94 tiennent lieu de tableau de bord. */
export default async function Page({ searchParams }: { searchParams: Promise<ParametresPage> }) {
  const [parametres, chicago, metro] = await Promise.all([searchParams, lireChicagoMeta(), lireMetro()]);
  return (
    <PageTheme
      slug="trafic-et-villes"
      parametres={parametres}
      visuel={<VisualisationsTrafic chicago={chicago} metro={metro} />}
      retenir={
        <Retenir
          repere={
            <>
              Chicago · I-94 <span className="chiffre">{periodeMetro(metro)}</span>
            </>
          }
          constats={constatsTrafic(chicago, metro)}
          sources={[
            { href: "/data/3d/chicago_points.json", label: "Données sources · Chicago" },
            { href: "/data/3d/metro_surface.json", label: "Données sources · I-94" },
          ]}
        />
      }
    />
  );
}
