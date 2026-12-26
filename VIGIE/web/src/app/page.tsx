import Image from "next/image";
import Link from "next/link";
import { Conversation, type EchangeEnregistre } from "@/components/accueil/Conversation";
import { CourbeCollisions } from "@/components/accueil/CourbeCollisions";
import { Trafic } from "@/components/accueil/Trafic";
import { Section } from "@/components/layout/EnTetePage";
import { ChevronButton } from "@/components/signaletique/ChevronButton";
import { QuestionRapide } from "@/components/predire/QuestionRapide";
import { KpiOdometer } from "@/components/ui/KpiOdometer";
import { QUESTIONS, cheminModele } from "@/config/questions";
import { lireKpis, lireModeles } from "@/lib/donnees";
import { nombre, variation } from "@/lib/format";
import echangeBrut from "../../public/data/copilote/echange_enregistre.json";

/** Trois autres questions fiables, sous l’essai rapide. */
const vitrine = ["france_classification", "metro_regression", "chicago_classification"] as const;

export default async function Accueil() {
  const [k, m] = await Promise.all([lireKpis(), lireModeles()]);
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
            Quand et où les accidents arrivent, qui ils touchent, et combien en attendre à une heure donnée : posez la question, VIGIE répond à partir de
            données publiques.
          </p>
          <div className="route-actions">
            <ChevronButton href="/predire">Poser une question</ChevronButton>
            <ChevronButton className="route-secondaire" href="/explorer" variante="contour">
              Voir les données
            </ChevronButton>
          </div>
        </div>
      </section>

      <Section pk={1} teinte="cyan" libelle="Essayez" titre="Une question, une réponse">
        <QuestionRapide />
        <ul className="mt-6 grid gap-x-10 md:grid-cols-3">
          {vitrine.map((id) => (
            <li key={id}>
              <Link className="sortie" href={cheminModele(id)}>
                {QUESTIONS[id].question}
                <span aria-hidden>↗</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link className="mt-6 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="/predire">
          Voir les {nombre(m.modeles.length)} questions
        </Link>
      </Section>

      <Section pk={2} libelle="Le constat" titre={`La route britannique en ${an.annee}`}>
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

      <Section pk={3} libelle="Explorer" titre="Voir où et quand" teinte="bleu">
        <div className="atlas-apercu revele">
          <Link className="atlas-image" href="/explorer/carte-uk">
            <Image src="/atlas-uk.webp" alt="Collisions géolocalisées en Grande-Bretagne, agrégées par cellule" fill sizes="(max-width: 700px) 100vw, 50vw" />
            <strong>Carte du Royaume-Uni</strong>
          </Link>
          <div>
            {(
              [
                ["/explorer/tableaux-de-bord", "Tableaux de bord Power BI"],
                ["/explorer/chicago", "Carte de Chicago"],
                ["/explorer/metro", "Trafic de l’autoroute I-94"],
                ["/explorer/clusters", "Profils types d’accidents"],
              ] as const
            ).map(([href, libelle]) => (
              <Link className="sortie" key={href} href={href}>
                {libelle}
                <span aria-hidden>↗</span>
              </Link>
            ))}
          </div>
        </div>
      </Section>

      <Section pk={4} teinte="cyan" libelle="Copilote" titre="Ou posez votre question">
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
    </>
  );
}
