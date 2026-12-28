/**
 * Partie « prédiction » d'une page de thème : choix de la question, formulaire et réponse.
 *
 *   <QuestionsTheme theme={theme} question={(await searchParams).question} />
 *
 * - `question` : valeur brute de `?question=` ; absente ou étrangère au thème → la plus fiable du thème.
 *
 * La page doit être rendue à la demande (lire `searchParams`). L'ancre `#predire` est dans le HTML du serveur,
 * hors de toute frontière Suspense : un lien profond arrive directement sur la réponse.
 * À laisser hors de `.exploration`, dont les règles changeraient l'aspect du formulaire.
 */
import { Suspense } from "react";
import Atelier from "@/components/predire/Atelier";
import { REGLE_FIABILITE } from "@/components/predire/gain";
import { phrasePrecision } from "@/components/predire/precision";
import { QUESTIONS, fiabilite, parFiabilite } from "@/config/questions";
import { ANCRE_PREDIRE, type Theme } from "@/config/themes";
import { lireModeles } from "@/lib/donnees";
import { Insecable } from "./Insecable";
import { SelecteurQuestion } from "./SelecteurQuestion";

export async function QuestionsTheme({ theme, question }: { theme: Theme; question?: string | string[] }) {
  const modeles = (await lireModeles()).modeles.filter((m) => theme.questions.includes(m.id)).sort(parFiabilite);
  const m = modeles.find((x) => x.id === question) ?? modeles[0];
  const q = QUESTIONS[m.id];
  return (
    <section id="questions" aria-labelledby="titre-questions" className="conteneur">
      <h2 id="titre-questions" className="text-titre-2">
        Que <span className="whitespace-nowrap">voulez-vous</span> savoir{"\u00a0"}?
      </h2>
      <p className="mt-3 mb-6 max-w-[62ch] text-texte-doux">
        Choisissez une question, décrivez la situation, lisez la réponse. Aucune connaissance technique n’est nécessaire.
      </p>
      <SelecteurQuestion
        ouverte={m.id}
        choix={modeles.map((x) => ({
          id: x.id,
          question: QUESTIONS[x.id].question,
          lieu: QUESTIONS[x.id].lieu,
          precision: phrasePrecision(x),
          metrique: x.metrique_principale,
        }))}
      />

      <section id={ANCRE_PREDIRE} aria-labelledby="titre-question" data-question-ouverte={m.id} className="scroll-mt-1 pt-10">
        <h3 id="titre-question" className="text-[clamp(1.5rem,1.4vw+1.05rem,2.3rem)] leading-tight">
          <Insecable texte={q.question} />
        </h3>
        <p className="mt-2 mb-7 max-w-[75ch] text-texte-doux">
          {q.utilite}
          {fiabilite(m.metrique_principale) === "fiable" ? null : " Utile pour comparer deux situations, à ne pas lire comme une prévision pour un cas précis."}
        </p>
        <Suspense fallback={<p>Chargement de la réponse…</p>}>
          <Atelier key={m.id} id={m.id} />
        </Suspense>
      </section>

      <details className="pli mt-4 max-w-[80ch]">
        <summary>Comment la fiabilité est-elle mesurée ?</summary>
        <p className="pt-2 text-[0.92rem] leading-relaxed text-texte-doux">
          {REGLE_FIABILITE} Les scores détaillés se trouvent dans la fiche technique de chaque question.
        </p>
      </details>
    </section>
  );
}
