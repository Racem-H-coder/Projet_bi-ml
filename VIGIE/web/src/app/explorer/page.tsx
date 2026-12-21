import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Entete } from "@/components/explorer/Entete";
import { VignetteClusters, VignetteMatrice, VignetteMetro, VignetteTableau } from "@/components/explorer/Vignettes";
import { Portique, RoadSign } from "@/components/signaletique/RoadSign";
import { pagesPowerBi } from "@/config/powerbi";
import { lireChicagoMeta, lireIndexClusters, lireKpis, lireMetro, lireUkMeta } from "@/lib/donnees";
import { abrege, nombre } from "@/lib/format";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Explorer",
  description: "L'échangeur de l'exploration : rapport Power BI, carte 3D du Royaume-Uni, Chicago, Metro I-94 et profils de clustering.",
};

/** Schéma d'échangeur : la chaussée arrive du bas et se sépare en trois bretelles (décoratif). */
function Echangeur() {
  const branches = ["M600 330 C600 230 600 200 600 0", "M600 250 C600 170 360 140 130 0", "M600 250 C600 170 840 140 1070 0"];
  return (
    <svg className="echangeur" viewBox="0 0 1200 330" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="ech-fondu" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0c0f" stopOpacity="1" />
          <stop offset="0.45" stopColor="#0a0c0f" stopOpacity="0" />
        </linearGradient>
      </defs>
      {branches.map((d, i) => (
        <path key={"b" + i} d={d} fill="none" stroke="#262e37" strokeWidth={i === 0 ? 150 : 96} />
      ))}
      {branches.map((d, i) => (
        <path key={"a" + i} d={d} fill="none" stroke="#12161b" strokeWidth={i === 0 ? 142 : 88} />
      ))}
      {branches.map((d, i) => (
        <path key={"m" + i} d={d} className="echangeur-marquage" fill="none" stroke="#f3f1ea" strokeOpacity="0.55" strokeWidth="3" strokeDasharray="22 26" />
      ))}
      {branches.map((d, i) => (
        <g key={"f" + i}>
          <path
            d={d}
            className="echangeur-feu"
            fill="none"
            stroke="#ffb020"
            strokeWidth="2"
            strokeDasharray="70 900"
            style={{ animationDelay: `${i * 0.9}s` }}
            transform="translate(-26 0)"
          />
          <path
            d={d}
            className="echangeur-feu est-inverse"
            fill="none"
            stroke="#ff3b30"
            strokeWidth="2"
            strokeDasharray="50 900"
            style={{ animationDelay: `${i * 1.3 + 0.4}s` }}
            transform="translate(26 0)"
          />
        </g>
      ))}
      <rect width="1200" height="330" fill="url(#ech-fondu)" />
    </svg>
  );
}

function Sortie({
  numero,
  href,
  titre,
  texte,
  chiffre,
  unite,
  visuel,
  couleur = "bleu",
}: {
  numero: number;
  href: string;
  titre: string;
  texte: string;
  chiffre: string;
  unite: string;
  visuel: ReactNode;
  couleur?: "bleu" | "vert";
}) {
  return (
    <li>
      <Link href={href} className="bretelle">
        <span className="bretelle-visuel">{visuel}</span>
        <span className="bretelle-texte">
          <span className={"bretelle-numero signal " + (couleur === "vert" ? "est-vert" : "")}>Sortie {numero}</span>
          <span className="bretelle-titre">{titre} →</span>
          <span className="note">{texte}</span>
          <span className="bretelle-chiffre">
            <span className="chiffre">{chiffre}</span> {unite}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default async function Page() {
  const [uk, clusters, k, chicago, metro] = await Promise.all([lireUkMeta(), lireIndexClusters(), lireKpis(), lireChicagoMeta(), lireMetro()]);
  const pages = pagesPowerBi.filter((p) => p.disponible);
  return (
    <>
      <Entete
        titre="Explorer"
        description="Un échangeur, cinq directions. Du bilan national du Royaume-Uni aux rues de Chicago, chaque vue repart des observations."
      />
      <section className="conteneur" aria-label="Directions">
        <div className="echangeur-cadre">
          <Portique className="echangeur-portique">
            <RoadSign href="/explorer/tableaux-de-bord" taille="lg" direction="gauche" detail={`${pages.length} pages · Power BI`}>
              Tableaux de bord
            </RoadSign>
            <RoadSign href="/explorer/carte-uk" taille="lg" direction="tout-droit" cartouche="UK" detail={`${abrege(uk.n_collisions)} collisions`}>
              Ville-lumière
            </RoadSign>
            <RoadSign href="/explorer/clusters" taille="lg" direction="droite" detail={`${clusters.datasets.length} jeux de données`}>
              Profils
            </RoadSign>
          </Portique>
          <Echangeur />
          <div className="echangeur-locales">
            <RoadSign href="/explorer/chicago" couleur="vert" direction="haut-droite" detail="Réalité · prédiction">
              Chicago
            </RoadSign>
            <RoadSign href="/explorer/metro" couleur="vert" direction="haut-droite" detail="Relief du trafic">
              Metro I-94
            </RoadSign>
          </div>
        </div>
      </section>

      <section className="conteneur mt-[clamp(3rem,7vw,6rem)]" aria-labelledby="titre-bretelles">
        <h2 id="titre-bretelles" className="mb-8 signal text-texte-doux">
          Les sorties
        </h2>
        <ol className="bretelles">
          <Sortie
            numero={1}
            href="/explorer/carte-uk"
            titre="Ville-lumière"
            texte="Le Royaume-Uni de nuit : chaque cellule s’allume selon ses collisions et rougit avec leur gravité. Un compte-tours fait défiler les années."
            chiffre={nombre(uk.n_collisions)}
            unite={`collisions géolocalisées, ${uk.annees[0]}–${uk.annees[uk.annees.length - 1]}`}
            visuel={<Image src="/atlas-uk.webp" fill sizes="(min-width: 900px) 40vw, 90vw" alt="" className="object-cover" />}
          />
          <Sortie
            numero={2}
            href="/explorer/tableaux-de-bord"
            titre="Tableaux de bord"
            texte="Le rapport Power BI de l’équipe, page par page, avec les constats calculés sur les fichiers DfT."
            chiffre={nombre(k.derniere_annee.collisions)}
            unite={`collisions en ${k.derniere_annee.annee}`}
            visuel={<VignetteTableau slug="home" k={k} />}
          />
          <Sortie
            numero={3}
            href="/explorer/clusters"
            titre="Profils de circulation"
            texte="Les groupes formés par K-Means, DBSCAN et GMM, sans jamais regarder la cible, puis décrits en langage métier."
            chiffre={nombre(clusters.datasets.length)}
            unite="jeux de données segmentés"
            visuel={<VignetteClusters groupes={clusters.datasets.map((d) => d.n_clusters ?? d.metriques.n_clusters ?? 0)} />}
          />
          <Sortie
            numero={4}
            href="/explorer/chicago"
            couleur="vert"
            titre="Chicago"
            texte="Les accidents de test posés sur la ville, et les erreurs du modèle de l’équipe rendues visibles."
            chiffre={nombre(chicago.n_points)}
            unite="accidents géolocalisés"
            visuel={<VignetteMatrice {...chicago.matrice_confusion} />}
          />
          <Sortie
            numero={5}
            href="/explorer/metro"
            couleur="vert"
            titre="Metro I-94"
            texte="Le trafic d’une autoroute du Minnesota en relief, heure par heure, selon la météo."
            chiffre={nombre(metro.meta.n_observations)}
            unite="relevés horaires"
            visuel={<VignetteMetro volume={metro.global.volume} max={metro.global.volume_max ?? 1} />}
          />
        </ol>
      </section>
    </>
  );
}
