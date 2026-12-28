import Image from "next/image";
import Link from "next/link";
import { CartesThemes } from "@/components/accueil/CartesThemes";
import { Conversation, type EchangeEnregistre } from "@/components/accueil/Conversation";
import { CourbeCollisions } from "@/components/accueil/CourbeCollisions";
import { Trafic } from "@/components/accueil/Trafic";
import { Section } from "@/components/layout/EnTetePage";
import { ChevronButton } from "@/components/signaletique/ChevronButton";
import { QuestionRapide } from "@/components/predire/QuestionRapide";
import { EcartRapport, Retenir } from "@/components/themes/Retenir";
import { TableauDeBord } from "@/components/themes/TableauDeBord";
import { KpiOdometer } from "@/components/ui/KpiOdometer";
import { pageParSlug } from "@/config/powerbi";
import { QUESTIONS, cheminModele } from "@/config/questions";
import { ANCRE_THEMES, ANCRE_VUE_ENSEMBLE, CHEMIN_ACCUEIL_THEMES, CHEMIN_CLUSTERS } from "@/config/themes";
import { comparaisonRapport, constatsPage } from "@/lib/constats";
import { lireKpis, lireModeles } from "@/lib/donnees";
import { nombre, variation } from "@/lib/format";
import echangeBrut from "../../public/data/copilote/echange_enregistre.json";

/** Ancre de l’essai rapide, visée par le bouton principal du héros. */
const ANCRE_ESSAI = "essai";
/** Trois autres questions fiables, sous l’essai rapide. */
const vitrine = ["france_classification", "metro_regression", "chicago_classification"] as const;

export default async function Accueil() {
  const [k, m] = await Promise.all([lireKpis(), lireModeles()]);
  const an = k.derniere_annee;
  const ensemble = pageParSlug("home");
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
            <ChevronButton href={`#${ANCRE_ESSAI}`}>Poser une question</ChevronButton>
            <ChevronButton className="route-secondaire" href={`#${ANCRE_THEMES}`} variante="contour">
              Voir les données
            </ChevronButton>
          </div>
        </div>
      </section>

      <Section
        id={ANCRE_THEMES}
        pk={1}
        teinte="bleu"
        libelle="Cinq thèmes"
        titre="Choisissez un thème"
        chapo="Sur chaque page : les données en images, les chiffres à retenir et des questions de prédiction."
      >
        <CartesThemes />
        <Link className="mt-6 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href={CHEMIN_CLUSTERS}>
          Voir tous les profils types d’accidents
        </Link>
      </Section>

      <Section id={ANCRE_ESSAI} pk={2} teinte="cyan" libelle="Essayez" titre="Une question, une réponse">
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
        <Link className="mt-6 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href={CHEMIN_ACCUEIL_THEMES}>
          Voir les {nombre(m.modeles.length)} questions
        </Link>
      </Section>

      <Section pk={3} className="pb-0" libelle="Le constat" titre={`La route britannique en ${an.annee}`}>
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

      {/* Suite du constat : le tableau de bord porte son propre `.conteneur`, il reste donc hors de `Section`. */}
      <section id={ANCRE_VUE_ENSEMBLE} aria-labelledby="titre-vue-ensemble" className="pt-[clamp(2.5rem,5vw,4rem)] pb-[clamp(2.25rem,5vw,4.75rem)]">
        <div className="conteneur mb-6">
          <h3 id="titre-vue-ensemble" className="text-titre-3">
            {ensemble?.titre}
          </h3>
          <p className="mt-2 max-w-[62ch] text-texte-doux">{ensemble?.description}</p>
        </div>
        <TableauDeBord slug="home" />
        <Retenir
          niveau={4}
          repere={
            <>
              DfT · <span className="chiffre">{an.annee}</span>
            </>
          }
          constats={constatsPage("home", k)}
          sources={[{ href: "/data/kpis_uk.json", label: "Données sources" }]}
        >
          <EcartRapport ecart={comparaisonRapport("home", k)} />
        </Retenir>
      </section>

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
