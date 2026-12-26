import { notFound } from "next/navigation";
import { Suspense } from "react";
import { lireModeles } from "@/lib/donnees";
import { EnTetePage } from "@/components/layout/EnTetePage";
import Atelier from "@/components/predire/Atelier";
import { EtiquetteFiabilite } from "@/components/predire/gain";
import { QUESTIONS } from "@/config/questions";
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
  const q = QUESTIONS[m.id];
  return { title: q.question, description: `${q.lieu}. ${q.utilite}` };
}
export default async function Page(props: Props) {
  const m = await modele(props);
  const q = QUESTIONS[m.id];
  return (
    <>
      <EnTetePage
        espace="predire"
        miettes={[{ label: "Prédire", href: "/predire" }, { label: q.lieu }]}
        titre={q.question}
        chapo={q.utilite}
        actions={<EtiquetteFiabilite m={m.metrique_principale} />}
        compact
      />
      <div className="conteneur pb-24">
        <Suspense fallback={<p>Chargement de la réponse…</p>}>
          <Atelier key={m.id} id={m.id} />
        </Suspense>
      </div>
    </>
  );
}
