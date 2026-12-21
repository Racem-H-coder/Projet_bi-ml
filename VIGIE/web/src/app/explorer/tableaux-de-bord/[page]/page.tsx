import { access } from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pagesPowerBi, pageParSlug, modePowerBi, urlRapport, type ModePowerBi } from "@/config/powerbi";
import { lireKpis } from "@/lib/donnees";
import { comparaisonRapport, constatsPage, type Morceau } from "@/lib/constats";
import { Entete } from "@/components/explorer/Entete";
import { PowerBIScreen } from "@/components/explorer/PowerBIScreen";
import { RoadSign } from "@/components/signaletique/RoadSign";

const MODES: ModePowerBi[] = ["public", "secure", "images", "attente"];

export function generateStaticParams() {
  return pagesPowerBi.filter((p) => p.disponible).map((p) => ({ page: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const p = pageParSlug((await params).page);
  return p?.disponible ? { title: p.titre + " · Tableaux de bord", description: p.description } : { title: "Page introuvable" };
}

function Phrase({ morceaux }: { morceaux: Morceau[] }) {
  return (
    <>
      {morceaux.map((m, i) =>
        typeof m === "string" ? (
          <span key={i}>{m}</span>
        ) : "chiffre" in m ? (
          <span key={i} className="chiffre text-texte">
            {m.chiffre}
          </span>
        ) : (
          <strong key={i} className="font-medium text-texte">
            {m.terme}
          </strong>
        ),
      )}
    </>
  );
}

export default async function Page({ params, searchParams }: { params: Promise<{ page: string }>; searchParams: Promise<{ apercu?: string | string[] }> }) {
  const p = pageParSlug((await params).page);
  if (!p?.disponible) notFound();
  const demande = (await searchParams).apercu;
  const apercu = MODES.find((m) => m === demande);
  const k = await lireKpis();
  const constats = constatsPage(p.slug, k);
  const ecart = comparaisonRapport(p.slug, k);
  const image = await access(path.join(process.cwd(), "public", "powerbi", p.slug + ".png")).then(
    () => true,
    () => false,
  );
  const suffixe = apercu ? "?apercu=" + apercu : "";
  const liens = [p.vue3d ?? { href: "/explorer/carte-uk", label: "Carte 3D du Royaume-Uni" }, p.clusters].filter((l) => l !== undefined);

  return (
    <>
      <Entete titre={p.titre} description={p.description} section={{ titre: "Tableaux de bord", href: "/explorer/tableaux-de-bord" }} />
      <div className="conteneur">
        <div className="marge-copilote grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="contents min-w-0 gap-8 lg:grid lg:content-start">
            <nav aria-label="Pages du rapport" className="canaux">
              {pagesPowerBi
                .filter((x) => x.disponible)
                .map((x, i) => (
                  <Link key={x.slug} href={"/explorer/tableaux-de-bord/" + x.slug + suffixe} aria-current={x.slug === p.slug ? "page" : undefined}>
                    <span className="chiffre">{String(i + 1).padStart(2, "0")}</span>
                    {x.titre}
                  </Link>
                ))}
            </nav>
            <PowerBIScreen mode={apercu ?? modePowerBi()} rapport={urlRapport()} page={p} image={image} apercu={apercu !== undefined} />
            {ecart && (
              <section className="ecart order-3 lg:order-none" aria-labelledby="titre-ecart">
                <div>
                  <span className="repere">Deux sources, deux mesures</span>
                  <h2 id="titre-ecart" className="mt-3 font-titre text-titre-3">
                    Pourquoi les chiffres diffèrent du rapport
                  </h2>
                  <p className="note mt-3 max-w-[60ch]">
                    Le rapport Power BI lit la table <span className="chiffre text-texte">{ecart.tableFaits}</span> du Data Warehouse de l’équipe (
                    <span className="chiffre text-texte">{ecart.lignesFaits}</span> lignes, <span className="chiffre text-texte">{ecart.periodeRapport}</span>
                    ). Le site applique les mêmes définitions DAX aux fichiers complets du Department for Transport : les volumes ne sont donc pas égaux, seules
                    les tendances se comparent.
                  </p>
                </div>
                <table>
                  <caption className="sr-only">Comparaison des mesures du site et du rapport Power BI pour {ecart.annee}</caption>
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="chiffre">{ecart.annee}</span>
                      </th>
                      <th scope="col">Site · DfT</th>
                      <th scope="col">Rapport · DW</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ecart.lignes.map((l) => (
                      <tr key={l.libelle}>
                        <th scope="row">{l.libelle}</th>
                        <td className="chiffre">{l.site}</td>
                        <td className="chiffre">{l.rapport}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>

          <aside className="retenir order-2 lg:sticky lg:top-[calc(var(--hauteur-nav)+1.5rem)] lg:order-none lg:row-span-2" aria-labelledby="titre-retenir">
            <header>
              <span className="repere">
                DfT · <span className="chiffre">{k.derniere_annee.annee}</span>
              </span>
              <h2 id="titre-retenir">Ce qu’il faut retenir</h2>
            </header>
            <ol>
              {constats.map((c, i) => (
                <li key={c.cle} data-constat={c.cle}>
                  <span className="retenir-titre signal">
                    <span className="chiffre">{String(i + 1).padStart(2, "0")}</span> {c.titre}
                  </span>
                  <span className="retenir-valeur chiffre">{c.valeur}</span>
                  <p>
                    <Phrase morceaux={c.phrase} />
                  </p>
                  <span className="retenir-source chiffre">↳ {c.source}</span>
                </li>
              ))}
            </ol>
            <footer>
              {liens.map((l, i) => (
                <RoadSign key={l.href} href={l.href} taille="sm" couleur={i === 0 ? "bleu" : "vert"} className="w-full">
                  {l.label}
                </RoadSign>
              ))}
              <a href="/data/kpis_uk.json" className="note underline underline-offset-4 hover:text-texte">
                Données sources
              </a>
            </footer>
          </aside>
        </div>
      </div>
    </>
  );
}
