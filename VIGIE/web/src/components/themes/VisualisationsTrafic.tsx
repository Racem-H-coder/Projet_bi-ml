/**
 * Visuel de la page « Trafic et villes », à la place du tableau de bord Power BI : la carte 3D de Chicago
 * et le relief du trafic de l'I-94, chacun avec ses éléments de lecture.
 */
import Link from "next/link";
import { CarteChicago } from "@/components/explorer/Carte";
import { Metro } from "@/components/explorer/Metro";
import { cheminQuestion } from "@/config/themes";
import libelles from "@/i18n/libelles_fr.json";
import { nombre, proportion } from "@/lib/format";
import type { ChicagoPointsMeta, MetroSurfaceFichier } from "@/types/trois-d";
import { TraficVues } from "./TraficVues";

function Introduction({ children }: { children: string }) {
  return <p className="mb-6 max-w-[75ch] text-texte-doux">{children}</p>;
}

function LectureChicago({ m }: { m: ChicagoPointsMeta }) {
  const mc = m.matrice_confusion;
  return (
    <section aria-labelledby="titre-erreurs" className="mt-10">
      <h3 id="titre-erreurs" className="text-titre-3">
        Comment lire les erreurs
      </h3>
      <div className="mt-5 grid gap-x-8 gap-y-5 text-[0.95rem] text-texte-doux md:grid-cols-3">
        <p>
          Sur <span className="chiffre text-texte">{nombre(m.n_lignes)}</span> observations de test,{" "}
          <span className="chiffre text-texte">{nombre(m.n_points)}</span> ont des coordonnées valides et apparaissent sur la carte (
          <span className="chiffre text-texte">{nombre(m.n_sans_coordonnees)}</span> sans coordonnées). La matrice porte sur toutes les observations.
        </p>
        <p>
          <strong className="font-medium text-danger-texte">Faux négatifs</strong> : <span className="chiffre text-texte">{nombre(mc.fn)}</span> accidents avec
          blessé que le modèle n’a pas vus. Le rappel atteint <span className="chiffre text-texte">{proportion(m.metriques.rappel)}</span>.
        </p>
        <p>
          <strong className="font-medium text-ia">Faux positifs</strong> : <span className="chiffre text-texte">{nombre(mc.fp)}</span> alertes à tort, d’où une
          précision de <span className="chiffre text-texte">{proportion(m.metriques.precision)}</span>. Seuil de décision :{" "}
          <span className="chiffre text-texte">{nombre(m.seuil, 2)}</span>.
        </p>
      </div>
      <p className="note mt-6">
        Modèle : {m.modele}. Source : {m.licence}.{" "}
        <a href="/data/3d/chicago_points.json" className="underline underline-offset-4 hover:text-texte">
          Télécharger les points et leur provenance
        </a>{" "}
        ·{" "}
        <Link href={cheminQuestion("chicago_classification")} className="underline underline-offset-4 hover:text-texte">
          Interroger ce modèle →
        </Link>
      </p>
    </section>
  );
}

export function VisualisationsTrafic({ chicago, metro }: { chicago: ChicagoPointsMeta; metro: MetroSurfaceFichier }) {
  return (
    <section className="exploration bloc-theme bloc-trafic conteneur" aria-labelledby="titre-visualisations">
      <h2 id="titre-visualisations" className="sr-only">
        Visualisations
      </h2>
      <TraficVues
        vues={{
          chicago: (
            <>
              <Introduction>
                Les accidents de test, posés sur la ville : basculez entre la réalité, la prédiction du modèle de l’équipe et ses erreurs.
              </Introduction>
              <CarteChicago meta={chicago} />
              <LectureChicago m={chicago} />
            </>
          ),
          metro: (
            <>
              <Introduction>
                Le relief du trafic sur l’autoroute I-94 : chaque sommet est une heure de pointe. Changez la météo et regardez le paysage bouger.
              </Introduction>
              <Metro d={metro} libelles={libelles.variables.weather_main} />
            </>
          ),
        }}
      />
    </section>
  );
}
