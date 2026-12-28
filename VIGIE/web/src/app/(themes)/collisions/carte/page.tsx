import type { Metadata } from "next";
import Link from "next/link";
import { Entete } from "@/components/explorer/Entete";
import { CarteUk } from "@/components/explorer/Carte";
import { Section } from "@/components/layout/EnTetePage";
import { DataTable } from "@/components/ui/DataTable";
import { themeParSlug } from "@/config/themes";
import { lireUkMeta } from "@/lib/donnees";
import { nombre, pourcent } from "@/lib/format";
import type { UkTotalAnnee, UkZoneResume } from "@/types/trois-d";

export const metadata: Metadata = {
  title: "Ville-lumière · Royaume-Uni en 3D",
  description:
    "Les collisions du Royaume-Uni en colonnes lumineuses, année par année : hauteur = nombre de collisions, couleur = part de collisions graves ou mortelles.",
};

const COLLISIONS = themeParSlug("collisions")!;

export default async function Page() {
  const m = await lireUkMeta();
  const [debut, fin] = [m.annees[0], m.annees[m.annees.length - 1]];
  const maxZone = Math.max(...m.resume.top_zones.map((z) => z.collisions), 1);
  return (
    <>
      <CarteUk
        entete={
          <Entete
            titre="Ville-lumière"
            theme={COLLISIONS}
            description={`Chaque colonne est une cellule de ${nombre(m.pas_km)} km : sa hauteur suit le nombre de collisions, sa couleur la part des collisions graves ou mortelles.`}
          />
        }
      />
      <Section pk={1} libelle="Lecture" titre="Ce que montre la carte" className="!pb-0">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="grid content-start gap-5 text-chapo text-texte-doux">
            <p>
              De <span className="chiffre text-texte">{debut}</span> à <span className="chiffre text-texte">{fin}</span>,{" "}
              <span className="chiffre text-texte">{nombre(m.n_collisions)}</span> collisions géolocalisées, dont{" "}
              <span className="chiffre text-texte">{nombre(m.n_ksi)}</span> graves ou mortelles (taux KSI{" "}
              <span className="chiffre text-texte">{pourcent(m.taux_ksi_pct)}</span>), réparties dans{" "}
              <span className="chiffre text-texte">{nombre(m.n_cellules)}</span> cellules.
            </p>
            <p className="text-[0.95rem]">
              <span className="chiffre text-texte">{nombre(m.n_sans_coordonnees)}</span> collisions sans coordonnées valides sont exclues de la carte. La
              cellule la plus chargée compte <span className="chiffre text-texte">{nombre(m.max_collisions_cellule_annee)}</span> collisions sur une seule
              année.
            </p>
          </div>
          <DataTable<UkTotalAnnee>
            legende="Collisions géolocalisées par année"
            dense
            lignes={m.totaux_par_annee}
            cleLigne={(l) => String(l.annee)}
            enAvant={(l) => l.annee === fin}
            colonnes={[
              { cle: "annee", titre: "Année", rendu: (l) => <span className="chiffre">{l.annee}</span> },
              { cle: "c", titre: "Collisions", numerique: true, rendu: (l) => nombre(l.collisions) },
              { cle: "k", titre: "KSI", numerique: true, rendu: (l) => nombre(l.ksi) },
              { cle: "t", titre: "Taux KSI", numerique: true, rendu: (l) => pourcent(l.taux_ksi_pct) },
              { cle: "s", titre: "Sans coordonnées", numerique: true, rendu: (l) => nombre(l.sans_coordonnees) },
            ]}
          />
        </div>
      </Section>
      <Section pk={2} libelle="Classement" titre="Les districts les plus touchés" chapo={`District ONS dominant des cellules, cumul ${debut}–${fin}.`}>
        <ol className="grid gap-x-12 gap-y-1 md:grid-cols-2">
          {m.resume.top_zones.map((z: UkZoneResume) => (
            <li
              key={z.zone_code ?? z.rang}
              className="grid grid-cols-[2.2rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-bordure py-3.5"
            >
              <span className="texte-accent chiffre text-[0.8rem]">{String(z.rang).padStart(2, "0")}</span>
              <span className="truncate font-medium">{z.zone_libelle ?? z.zone_code ?? "District non renseigné"}</span>
              <span className="text-right chiffre">{nombre(z.collisions)}</span>
              <span aria-hidden />
              <span aria-hidden className="h-1 rounded-full bg-bordure">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${(100 * z.collisions) / maxZone}%` }} />
              </span>
              <span className="text-right chiffre text-[0.75rem] text-texte-doux">KSI {pourcent(z.taux_ksi_pct)}</span>
            </li>
          ))}
        </ol>
        <p className="note mt-8">
          Source : {m.licence}.{" "}
          <a href="/data/3d/uk_cells.json" className="underline underline-offset-4 hover:text-texte">
            Télécharger les cellules et leur provenance
          </a>{" "}
          ·{" "}
          <Link href={COLLISIONS.href} className="underline underline-offset-4 hover:text-texte">
            Tableau de bord et prédictions sur les collisions →
          </Link>
        </p>
      </Section>
    </>
  );
}
