import Link from "next/link";
import { EnTetePage } from "@/components/layout/EnTetePage";
import { QuestionRapide } from "@/components/predire/QuestionRapide";
import { EtiquetteFiabilite, REGLE_FIABILITE } from "@/components/predire/gain";
import { phrasePrecision } from "@/components/predire/precision";
import { QUESTIONS, cheminModele, fiabilite, parFiabilite } from "@/config/questions";
import { lireModeles } from "@/lib/donnees";
import type { ResumeModele } from "@/types/modeles";

export const metadata = {
  title: "Prédire",
  description: "Choisissez une question sur les accidents ou le trafic, décrivez la situation et obtenez une estimation expliquée simplement.",
};

function Carte({ m }: { m: ResumeModele }) {
  const q = QUESTIONS[m.id];
  return (
    <Link
      href={cheminModele(m.id)}
      data-question={m.id}
      className="group flex h-full flex-col gap-3 rounded-(--r-3) border border-bordure bg-fond-eleve p-5 transition-[border-color,box-shadow] duration-300 hover:border-ia hover:shadow-lueur-cyan sm:p-6"
    >
      <span className="flex flex-wrap items-center justify-between gap-2 text-[0.85rem] text-texte-doux">
        {q.lieu}
        <EtiquetteFiabilite m={m.metrique_principale} />
      </span>
      <span className="font-titre text-[1.35rem] leading-snug font-semibold text-texte group-hover:text-ia">{q.question}</span>
      <span className="text-[0.92rem] leading-relaxed text-texte-doux">{q.utilite}</span>
      <span className="mt-auto pt-2 text-[0.88rem] leading-relaxed text-texte">{phrasePrecision(m)}</span>
    </Link>
  );
}

function Ligne({ m }: { m: ResumeModele }) {
  const q = QUESTIONS[m.id];
  return (
    <li className="border-t border-bordure last:border-b">
      <Link
        href={cheminModele(m.id)}
        data-question={m.id}
        className="group grid gap-x-8 gap-y-1.5 py-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_auto] sm:items-center"
      >
        <span>
          <span className="block text-[1.05rem] font-semibold text-texte group-hover:text-ia">{q.question}</span>
          <span className="block text-[0.85rem] text-texte-doux">{q.lieu}</span>
        </span>
        <span className="text-[0.88rem] leading-relaxed text-texte-doux">{phrasePrecision(m)}</span>
        <span className="mt-1 sm:mt-0 sm:w-28 sm:text-right">
          <EtiquetteFiabilite m={m.metrique_principale} />
        </span>
      </Link>
    </li>
  );
}

export default async function Catalogue() {
  const modeles = [...(await lireModeles()).modeles].sort(parFiabilite);
  const fiables = modeles.filter((m) => fiabilite(m.metrique_principale) === "fiable" && m.id !== "collision_regression");
  const autres = modeles.filter((m) => fiabilite(m.metrique_principale) !== "fiable");
  return (
    <>
      <EnTetePage
        espace="predire"
        miettes={[{ label: "Prédire" }]}
        titre={
          <>
            Que <span className="whitespace-nowrap">voulez-vous</span> savoir{"\u00a0"}?
          </>
        }
        chapo="Choisissez une question, décrivez la situation, lisez la réponse. Aucune connaissance technique n’est nécessaire."
      />
      <div className="conteneur pb-24">
        <QuestionRapide />

        <section aria-labelledby="titre-fiables" className="mt-14">
          <h2 id="titre-fiables" className="text-titre-3">
            Les réponses les plus fiables
          </h2>
          <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {fiables.map((m) => (
              <li key={m.id}>
                <Carte m={m} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="titre-autres" className="mt-16">
          <h2 id="titre-autres" className="text-titre-3">
            Autres questions
          </h2>
          <p className="mt-2 max-w-[70ch] text-[0.95rem] text-texte-doux">
            Utiles pour comparer deux situations. À ne pas lire comme une prévision pour un cas précis.
          </p>
          <ul className="mt-5">
            {autres.map((m) => (
              <Ligne key={m.id} m={m} />
            ))}
          </ul>
        </section>

        <details className="pli mt-10 max-w-[80ch]">
          <summary>Comment la fiabilité est-elle mesurée ?</summary>
          <p className="pt-2 text-[0.92rem] leading-relaxed text-texte-doux">
            {REGLE_FIABILITE} Les scores détaillés se trouvent en bas de chaque page, dans la fiche technique.
          </p>
        </details>
      </div>
    </>
  );
}
