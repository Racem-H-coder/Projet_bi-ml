import Image from "next/image";
import Link from "next/link";
import { Conversation, type EchangeEnregistre } from "@/components/accueil/Conversation";
import { CourbeCollisions } from "@/components/accueil/CourbeCollisions";
import { Equipe } from "@/components/accueil/Equipe";
import { PortiqueChapitre } from "@/components/accueil/PortiqueChapitre";
import { TableauModeles } from "@/components/accueil/TableauModeles";
import { Trafic } from "@/components/accueil/Trafic";
import { Section } from "@/components/layout/EnTetePage";
import { ChevronButton } from "@/components/signaletique/ChevronButton";
import { KpiOdometer } from "@/components/ui/KpiOdometer";
import { pagesPowerBi } from "@/config/powerbi";
import { lireIndexClusters, lireKpis, lireModeles } from "@/lib/donnees";
import { nombre, variation } from "@/lib/format";
import echangeBrut from "../../public/data/copilote/echange_enregistre.json";

const ALGOS = { kmeans: "K-Means", dbscan: "DBSCAN", gmm: "GMM" } as const;

export default async function Accueil() {
  const [k, m, c] = await Promise.all([lireKpis(), lireModeles(), lireIndexClusters()]);
  const an = k.derniere_annee;
  const precedente = k.annees[k.annees.findIndex((a) => a.annee === an.annee) - 1]?.annee;
  const mesures = [
    ["collisions", "Collisions déclarées"],
    ["ksi", "Graves ou mortelles (KSI)"],
    ["victimes", "Victimes"],
    ["vehicules", "Véhicules impliqués"],
  ] as const;
  // Seules les données utiles à la relecture sont envoyées au client.
  const brut = echangeBrut as EchangeEnregistre;
  const echange: EchangeEnregistre = {
    ...brut,
    etapes: brut.etapes.map((e) => ({
      ...e,
      donnees: e.donnees?.type === "prediction" ? { type: "prediction", probabilites: e.donnees.probabilites, seuil: e.donnees.seuil } : null,
    })),
  };
  const details = { explorer: "Power BI · 3D · clusters", predire: `${nombre(m.modeles.length)} modèles`, copilote: "Agent · outils réels" };

  return (
    <>
      <section className="route-hero">
        <Image src="/route-nuit.webp" priority fill sizes="100vw" alt="" className="route-poster" />
        <Trafic heures={k.collisions_par_heure.derniere_annee} annee={an.annee} />
        <div className="route-voile" />
        <div className="route-titre conteneur">
          <p className="route-surtitre signal">Observatoire de la sécurité routière</p>
          <h1>
            <span className="ligne">
              <span>Chaque lumière</span>
            </span>
            <span className="ligne">
              <span>
                est une <em>collision.</em>
              </span>
            </span>
          </h1>
          <p className="route-chapo">
            Explorez les collisions déclarées au Royaume-Uni, à Chicago et sur l’I-94, puis mesurez comment leur contexte change les prédictions des modèles.
          </p>
          <div className="route-actions">
            <ChevronButton href="/explorer">Explorer</ChevronButton>
            <ChevronButton className="route-secondaire" href="/predire" variante="contour">
              Prédire
            </ChevronButton>
          </div>
        </div>
      </section>

      <Section pk={1} libelle="Le constat" titre={`La route britannique en ${an.annee}`}>
        <div className="revele">
          <div className="kpi-bande">
            {mesures.map(([cle, libelle]) => {
              const v = an.variations?.[cle]?.ecart_pct;
              return (
                <article key={cle}>
                  <p>{libelle}</p>
                  <KpiOdometer valeur={an[cle]} />
                  <small className={v == null ? undefined : v > 0 ? "kpi-hausse" : "kpi-baisse"}>
                    {v == null ? "—" : variation(v)} {precedente ? `par rapport à ${precedente}` : ""}
                  </small>
                </article>
              );
            })}
          </div>
          <CourbeCollisions serie={k.annees.map((a) => ({ annee: a.annee, collisions: a.collisions }))} />
        </div>
      </Section>

      <PortiqueChapitre actif="explorer" details={details} />

      <Section pk={2} libelle="Explorer" titre="Un territoire, plusieurs lectures" teinte="bleu">
        <div className="atlas-apercu revele">
          <Link className="atlas-image" href="/explorer/carte-uk">
            <Image src="/atlas-uk.webp" alt="Collisions géolocalisées en Grande-Bretagne, agrégées par cellule" fill sizes="(max-width: 700px) 100vw, 50vw" />
            <strong>Carte du Royaume-Uni ↗</strong>
          </Link>
          <div>
            <h3>Le rapport Power BI</h3>
            {pagesPowerBi
              .filter((p) => p.disponible)
              .map((p) => (
                <Link className="sortie" key={p.slug} href={"/explorer/tableaux-de-bord/" + p.slug}>
                  {p.titre}
                  <span aria-hidden>↗</span>
                </Link>
              ))}
            <div className="mt-5 flex gap-6">
              <Link className="underline underline-offset-4" href="/explorer/chicago">
                Chicago ↗
              </Link>
              <Link className="underline underline-offset-4" href="/explorer/metro">
                Metro I-94 ↗
              </Link>
            </div>
          </div>
        </div>
      </Section>

      <Section pk={3} libelle="Comprendre" titre="Les profils qui se dessinent" teinte="bleu">
        <div className="editorial-grid revele">
          {c.datasets.map((d) => (
            <Link key={d.dataset} href={`/explorer/clusters/${d.dataset}?algo=${d.algo_retenu}`}>
              <small>
                {ALGOS[d.algo_retenu]} · {nombre(d.n_clusters)} groupes
              </small>
              <h3>{d.titre} ↗</h3>
              <p>{d.profil_marquant?.resume_fr}</p>
            </Link>
          ))}
        </div>
      </Section>

      <PortiqueChapitre actif="predire" details={details} />

      <Section pk={4} teinte="cyan" libelle="Prédire" titre="Le tableau de bord des modèles">
        <div className="revele">
          <TableauModeles index={m} />
        </div>
      </Section>

      <PortiqueChapitre actif="copilote" details={details} />

      <Section pk={5} teinte="cyan" libelle="Copilote" titre="Interrogez les données">
        <div className="conversation-apercu revele">
          <Conversation echange={echange} />
          <div className="conversation-actions">
            <ChevronButton variante="ia" href={`/copilote?q=${encodeURIComponent(echange.question)}`}>
              Poser cette question
            </ChevronButton>
            <ChevronButton variante="discret" href="/copilote">
              Ouvrir le copilote
            </ChevronButton>
          </div>
        </div>
      </Section>

      <Section pk={6} libelle="L’équipe" titre="Derrière les données">
        <div className="revele">
          <Equipe />
          <Link className="sortie" href="/methodologie">
            Méthodologie, sources et licences <span aria-hidden>↗</span>
          </Link>
        </div>
      </Section>
    </>
  );
}
