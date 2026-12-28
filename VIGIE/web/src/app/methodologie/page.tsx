import Link from "next/link";
import { EnTetePage, Section } from "@/components/layout/EnTetePage";
import { Bornes, Etoile, Trajet } from "@/components/methodologie/Schemas";
import { sources } from "@/config/site";
import { CHEMIN_ACCUEIL_THEMES, CHEMIN_CLUSTERS } from "@/config/themes";
import { lireIndexClusters, lireKpis, lireModeles } from "@/lib/donnees";

export const metadata = {
  title: "Méthodologie",
  description: "Le trajet des données : sources DfT, Chicago et UCI, entrepôt en étoile, rapport Power BI, préparation ML, clustering et modèles supervisés.",
};

const nf = new Intl.NumberFormat("fr-FR");
const f = (v: number | null | undefined) => (v == null ? "—" : nf.format(v));

export default async function Page() {
  const [k, m, c] = await Promise.all([lireKpis(), lireModeles(), lireIndexClusters()]);
  const rapport = k.rapport_power_bi;
  const periodeRapport = rapport ? `${rapport.periode.debut.slice(0, 4)}–${rapport.periode.fin.slice(0, 4)}` : null;
  const titre = (id: string) =>
    c.datasets
      .find((d) => d.dataset === id)
      ?.titre.split("—")[1]
      ?.trim() ?? id;
  const derniere = k.derniere_annee;
  const rapportDerniere = rapport?.annees.find((a) => a.annee === derniere.annee);

  return (
    <>
      <EnTetePage
        titre="De la route au modèle"
        miettes={[{ label: "Accueil", href: "/" }, { label: "Méthodologie" }]}
        chapo="Le trajet d’une observation, depuis le fichier public jusqu’au tableau de bord, au groupe de clustering ou à la prédiction."
      />

      <Section pk={1} libelle="Le trajet" titre="Trois sources, cinq thèmes">
        <Trajet
          collisionsDft={k.meta.controles.collisions}
          periodeDft={`${k.meta.periode.debut}–${k.meta.periode.fin}`}
          lignesFaits={rapport?.lignes_faits ?? null}
          periodeRapport={periodeRapport}
          nbModeles={m.modeles.length}
          nbDatasetsClusters={c.datasets.length}
          chicago={titre("chicago")}
          metro={titre("metro")}
        />
        <p className="mt-6 max-w-[70ch] text-texte-doux">
          Chaque page de thème garde deux parties distinctes : la <strong className="text-texte">description</strong> (Power BI, cartes, clustering sans cible)
          et la <strong className="text-texte">prédiction</strong> (modèles supervisés). Le <strong className="text-texte">Copilote</strong> appelle les outils
          des deux et ne cite que leurs résultats.
        </p>
      </Section>

      <Section pk={2} libelle="Décisionnel" titre="L’entrepôt en étoile">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <div className="space-y-5 text-texte-doux">
            <p>
              Chaque collision est une ligne de la table de faits. Elle rejoint dix dimensions qui décrivent le moment, la route, les véhicules, les personnes
              et les conditions. Le dictionnaire <span className="font-mono text-texte">CODES_DFT</span> traduit les codes de la source.
            </p>
            <p>
              Le rapport Power BI calcule ses indicateurs par des mesures DAX. Le site applique ces mêmes définitions aux fichiers DfT complets, ce qui permet
              de comparer les deux séries.
            </p>
            {rapportDerniere ? (
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-(--r-2) border border-bordure bg-bordure text-sm">
                <div className="bg-fond-eleve p-4">
                  <dt className="signal text-texte-discret">Rapport · {derniere.annee}</dt>
                  <dd className="mt-2 font-mono text-lg text-texte">{f(rapportDerniere.collisions)}</dd>
                  <dd className="font-mono text-xs">KSI {f(rapportDerniere.taux_ksi_pct)} %</dd>
                </div>
                <div className="bg-fond-eleve p-4">
                  <dt className="signal text-texte-discret">Fichiers DfT · {derniere.annee}</dt>
                  <dd className="mt-2 font-mono text-lg text-texte">{f(derniere.collisions)}</dd>
                  <dd className="font-mono text-xs">KSI {f(derniere.taux_ksi_pct)} %</dd>
                </div>
              </dl>
            ) : null}
            <p className="text-sm">
              Collisions et taux de collisions graves ou mortelles (KSI) de la même année, selon les mêmes définitions : le rapport lit l’entrepôt de l’équipe,
              le site les fichiers publiés par le DfT.
            </p>
          </div>
          <Etoile lignesFaits={rapport?.lignes_faits ?? null} />
        </div>
      </Section>

      <Section pk={3} libelle="Apprentissage" titre="La préparation, borne après borne" teinte="cyan">
        <Bornes />
        <div className="mt-14 grid gap-8 md:grid-cols-2">
          <article className="border-t border-bordure pt-6">
            <h3 className="text-titre-3">Clustering, sans la cible</h3>
            <p className="mt-3 text-texte-doux">
              K-Means, DBSCAN et GMM regroupent les observations sans connaître la cible. Les taux affichés par groupe sont calculés après coup, pour décrire
              les profils.{" "}
              <Link className="underline" href={CHEMIN_CLUSTERS}>
                Voir les groupes
              </Link>
            </p>
          </article>
          <article className="border-t border-bordure pt-6">
            <h3 className="text-titre-3">Modèles servis tels quels</h3>
            <p className="mt-3 text-texte-doux">
              Les {m.modeles.length} modèles sont chargés depuis leurs fichiers d’origine, sans réentraînement. Leurs prédictions sont comparées, ligne à ligne,
              à celles des notebooks lors des tests de l’API.{" "}
              <Link className="underline" href={CHEMIN_ACCUEIL_THEMES}>
                Choisir un thème
              </Link>
            </p>
          </article>
        </div>
      </Section>

      <Section pk={4} libelle="Limites" titre="Ce que l’on peut conclure" teinte="rouge">
        <div className="grid gap-8 md:grid-cols-3">
          <article className="border-t border-bordure pt-6">
            <h3 className="text-titre-3">Accidents déclarés</h3>
            <p className="mt-3 text-texte-doux">
              Les fichiers recensent les collisions déclarées à la police. Ils renseignent sur la gravité, pas sur le risque par kilomètre parcouru, qui
              demanderait une mesure de l’exposition au trafic.
            </p>
          </article>
          <article className="border-t border-bordure pt-6">
            <h3 className="text-titre-3">Corrélation, pas causalité</h3>
            <p className="mt-3 text-texte-doux">
              Les prédictions montrent la sensibilité locale d’un modèle à une variable. Ils ne prouvent pas qu’agir sur cette variable changerait le risque
              réel.
            </p>
          </article>
          <article className="border-t border-bordure pt-6">
            <h3 className="text-titre-3">Écarts signalés</h3>
            <p className="mt-3 text-texte-doux">
              Les volumes du rapport Power BI diffèrent des fichiers DfT ; le modèle Chicago de régression n’a vu que les mois de janvier à septembre ; aucun
              notebook ne désigne l’algorithme de clustering à retenir : une règle écrite le choisit et elle est affichée sur chaque page.
            </p>
          </article>
        </div>
      </Section>

      <Section libelle="Sources" titre="Sources et licences">
        <ul className="grid gap-4 md:grid-cols-2">
          {sources.map((s) => (
            <li key={s.url} className="rounded-(--r-2) border border-bordure bg-fond-eleve p-5">
              <a className="font-titre text-lg underline decoration-bordure-forte underline-offset-4 hover:decoration-accent" href={s.url}>
                {s.nom}
              </a>
              <p className="mt-2 text-texte-doux">{s.jeu}</p>
              <p className="mt-3 font-mono text-xs text-texte-discret">{s.licence}</p>
            </li>
          ))}
        </ul>
        <Link className="mt-8 inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href="/equipe">
          Voir l’équipe du projet
        </Link>
      </Section>
    </>
  );
}
