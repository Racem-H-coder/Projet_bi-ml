import { notFound } from "next/navigation";
import { Suspense } from "react";
import { lireModeles } from "@/lib/donnees";
import { EnTetePage } from "@/components/layout/EnTetePage";
import Atelier from "@/components/predire/Atelier";
import dictionnaire from "@/i18n/variables_fr.json";
type Props = { params: Promise<{ dataset: string; tache: string }> };
async function modele(props: Props) {
  const p = await props.params;
  return (await lireModeles()).modeles.find((m) => m.dataset === p.dataset && m.task === p.tache) ?? notFound();
}
export async function generateStaticParams() {
  return (await lireModeles()).modeles.map((m) => ({ dataset: m.dataset, tache: m.task }));
}
export async function generateMetadata(props: Props) {
  const m = await modele(props);
  return { title: m.title, description: m.target.definition };
}
export default async function Page(props: Props) {
  const m = await modele(props);
  const labels = dictionnaire.cibles as Record<string, { label: string; aide: string }>;
  const cible = labels[m.target.name] ?? labels[m.dataset === "metro" ? "traffic_volume" : m.dataset === "chicago" ? "accident_avec_blesse" : ""];
  return (
    <>
      <EnTetePage
        espace="predire"
        miettes={[
          { label: "Prédire", href: "/predire" },
          { label: dictionnaire.datasets[m.dataset] },
          { label: m.task === "classification" ? "Classification" : "Régression" },
        ]}
        titre={cible?.label ?? m.title}
        chapo={cible?.aide ?? m.target.definition}
      />
      <div className="conteneur pb-24">
        <Suspense fallback={<p>Chargement de l’instrument…</p>}>
          <Atelier key={m.id} id={m.id} />
        </Suspense>
      </div>
    </>
  );
}
