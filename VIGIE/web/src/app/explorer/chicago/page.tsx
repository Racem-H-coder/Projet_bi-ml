import type { Metadata } from "next";
import Link from "next/link";
import { Entete } from "@/components/explorer/Entete";
import { CarteChicago } from "@/components/explorer/Carte";
import { Section } from "@/components/layout/EnTetePage";
import { lireChicagoMeta } from "@/lib/donnees";
import { nombre, proportion } from "@/lib/format";

export const metadata: Metadata = {
  title: "Chicago · réalité, prédiction et erreurs",
  description: "Les accidents de test de Chicago en 3D : ce qui s'est passé, ce que le modèle de l'équipe a prédit, et où il se trompe.",
};

export default async function Page() {
  const m = await lireChicagoMeta();
  const mc = m.matrice_confusion;
  return (
    <>
      <CarteChicago
        entete={
          <Entete
            titre="Chicago"
            description="Les accidents de test, posés sur la ville : basculez entre la réalité, la prédiction du modèle de l’équipe et ses erreurs."
          />
        }
      />
      <Section pk={1} libelle="Lecture" titre="Comment lire les erreurs" teinte="cyan">
        <div className="grid gap-8 text-texte-doux md:grid-cols-3">
          <p>
            Sur <span className="chiffre text-texte">{nombre(m.n_lignes)}</span> observations de test,{" "}
            <span className="chiffre text-texte">{nombre(m.n_points)}</span> ont des coordonnées valides et apparaissent sur la carte (
            <span className="chiffre text-texte">{nombre(m.n_sans_coordonnees)}</span> sans coordonnées). La matrice porte sur toutes les observations.
          </p>
          <p>
            <strong className="font-medium text-danger-texte">Faux négatifs</strong> : <span className="chiffre text-texte">{nombre(mc.fn)}</span> accidents
            avec blessé que le modèle n’a pas vus. Le rappel atteint <span className="chiffre text-texte">{proportion(m.metriques.rappel)}</span>.
          </p>
          <p>
            <strong className="font-medium text-ia">Faux positifs</strong> : <span className="chiffre text-texte">{nombre(mc.fp)}</span> alertes à tort, d’où
            une précision de <span className="chiffre text-texte">{proportion(m.metriques.precision)}</span>. Seuil de décision :{" "}
            <span className="chiffre text-texte">{nombre(m.seuil, 2)}</span>.
          </p>
        </div>
        <p className="note mt-10">
          Modèle : {m.modele}. Source : {m.licence}.{" "}
          <a href="/data/3d/chicago_points.json" className="underline underline-offset-4 hover:text-texte">
            Télécharger les points et leur provenance
          </a>{" "}
          ·{" "}
          <Link href="/predire/chicago/classification" className="underline underline-offset-4 hover:text-texte">
            Interroger ce modèle dans Prédire →
          </Link>
        </p>
      </Section>
    </>
  );
}
