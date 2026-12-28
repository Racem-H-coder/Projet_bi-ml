/**
 * Gabarit d'une page de thème : la même structure partout, de haut en bas.
 *   1. titre et phrase d'introduction   2. visuel (tableau de bord ou visualisations)
 *   3. « Ce qu'il faut retenir »        4. questions de prédiction      5. clusters du thème
 *
 * Thème avec une page Power BI :
 *   export const metadata = metadonneesTheme("victimes");
 *   export default ({ searchParams }) => <PageTableauDeBord slug="victimes" searchParams={searchParams} />;
 *
 * Thème sans Power BI : utiliser `PageTheme` et fournir le visuel et les chiffres.
 *   <PageTheme slug="trafic-et-villes" parametres={await searchParams} visuel={<…/>} retenir={<Retenir …/>} />
 *
 * - `visuel` et `retenir` occupent toute la largeur de la page : ils portent leur propre `.conteneur`
 *   (déjà le cas de `TableauDeBord` et `Retenir`) et, au besoin, leur propre `.exploration`.
 * - `parametres` : `searchParams` résolu ; seul `question` est lu ici.
 * - `liens` : liens ajoutés avant ceux des clusters.
 */
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { EnTetePage } from "@/components/layout/EnTetePage";
import { PARAM_QUESTION, themeParSlug, type SlugTheme, type Theme } from "@/config/themes";
import { comparaisonRapport, constatsPage } from "@/lib/constats";
import { lireKpis } from "@/lib/donnees";
import { LiensTheme, type LienTheme } from "./LiensTheme";
import { QuestionsTheme } from "./QuestionsTheme";
import { EcartRapport, Retenir } from "./Retenir";
import { TableauDeBord } from "./TableauDeBord";

export type ParametresPage = Record<string, string | string[] | undefined>;

function themeDe(slug: SlugTheme): Theme {
  const t = themeParSlug(slug);
  if (!t) throw new Error(`Thème inconnu : ${slug}`);
  return t;
}

export function metadonneesTheme(slug: SlugTheme): Metadata {
  const t = themeDe(slug);
  return { title: t.titre, description: t.intro };
}

export function PageTheme({
  slug,
  parametres,
  visuel,
  retenir,
  liens,
}: {
  slug: SlugTheme;
  parametres: ParametresPage;
  visuel: ReactNode;
  retenir: ReactNode;
  liens?: LienTheme[];
}) {
  const theme = themeDe(slug);
  return (
    <>
      <EnTetePage miettes={[{ label: "Accueil", href: "/" }, { label: theme.titre }]} titre={theme.titre} chapo={theme.intro} compact />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-[clamp(2.75rem,5vw,4.5rem)] pb-24">
        {visuel}
        {retenir}
        <QuestionsTheme theme={theme} question={parametres[PARAM_QUESTION]} />
        <LiensTheme theme={theme} liens={liens} />
      </div>
    </>
  );
}

/** Page complète d'un thème qui a son tableau de bord Power BI. */
export async function PageTableauDeBord({ slug, searchParams, liens }: { slug: SlugTheme; searchParams: Promise<ParametresPage>; liens?: LienTheme[] }) {
  const parametres = await searchParams;
  const { tableau } = themeDe(slug);
  if (!tableau) throw new Error(`Thème sans tableau de bord : ${slug}`);
  const k = await lireKpis();
  return (
    <PageTheme
      slug={slug}
      parametres={parametres}
      liens={liens}
      visuel={<TableauDeBord slug={tableau} apercu={parametres.apercu} />}
      retenir={
        <Retenir
          repere={
            <>
              DfT · <span className="chiffre">{k.derniere_annee.annee}</span>
            </>
          }
          constats={constatsPage(tableau, k)}
          sources={[{ href: "/data/kpis_uk.json", label: "Données sources" }]}
        >
          <EcartRapport ecart={comparaisonRapport(tableau, k)} />
        </Retenir>
      }
    />
  );
}
