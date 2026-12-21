"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Markdown } from "@/components/copilote/Markdown";
import { Gauge } from "@/components/ui/Gauge";
import { nombre, pourcent, proportion } from "@/lib/format";

export interface EchangeEnregistre {
  meta: { genere_le: string; mode: string; source: string; script: string };
  question: string;
  etapes: {
    outil: string;
    libelle: string;
    duree_ms: number;
    resume: string;
    donnees?: { type: string; probabilites?: { libelle: string; valeur: number }[]; seuil?: number | null } | null;
  }[];
  reponse: string;
}

/**
 * Relecture animée d'un vrai échange du copilote (`public/data/copilote/echange_enregistre.json`,
 * produit par `api/app/copilote/enregistrer.py`) : les étapes s'allument une à une avec leur durée réelle,
 * puis la réponse s'écrit. Rien n'est rédigé ici. Immobile en `prefers-reduced-motion`.
 */
export function Conversation({ echange }: { echange: EchangeEnregistre }) {
  const [etape, setEtape] = useState(0); // nombre d'étapes terminées
  const [mots, setMots] = useState(0);
  const [lecture, setLecture] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const morceaux = echange.reponse.match(/\S+\s*|\s+/g) ?? [];
  const n = echange.etapes.length;

  useEffect(() => {
    const immobile = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (immobile) {
      setEtape(n);
      setMots(morceaux.length);
      return;
    }
    setEtape(0);
    setMots(0);
    let actif = true;
    const minuteries: number[] = [];
    const jouer = () => {
      let t = 500;
      echange.etapes.forEach((e, i) => {
        t += Math.min(1400, 450 + e.duree_ms / 4);
        minuteries.push(window.setTimeout(() => actif && setEtape(i + 1), t));
      });
      t += 300;
      const pas = Math.max(8, 2600 / Math.max(1, morceaux.length));
      morceaux.forEach((_, i) => minuteries.push(window.setTimeout(() => actif && setMots(i + 1), t + i * pas)));
    };
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          obs.disconnect();
          jouer();
        }
      },
      { threshold: 0.35 },
    );
    if (ref.current) obs.observe(ref.current);
    return () => {
      actif = false;
      obs.disconnect();
      minuteries.forEach(clearTimeout);
    };
    // `lecture` relance l'animation ; les données sont statiques.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lecture]);

  const prediction = echange.etapes.find((e) => e.donnees?.type === "prediction" && e.donnees.probabilites?.length === 2)?.donnees;
  const positive = prediction?.probabilites?.[1];
  const date = new Date(echange.meta.genere_le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div ref={ref} className="echange">
      <p className="echange-meta">
        Échange enregistré · {echange.meta.mode === "demo" ? "mode démo, outils réels" : "Claude, outils réels"} · {date}
      </p>
      <h3 className="echange-question">{echange.question}</h3>
      <div className="echange-corps">
        <div>
          <ol className="echange-etapes" aria-label="Outils consultés">
            {echange.etapes.map((e, i) => {
              const fini = i < etape;
              const courant = i === etape;
              return (
                <li key={i} data-etat={fini ? "fini" : courant ? "courant" : "attente"}>
                  <span className="echange-noeud" aria-hidden>
                    {fini ? <Check size={11} strokeWidth={3} /> : null}
                  </span>
                  <span>
                    {e.libelle}
                    {fini ? "" : "…"}
                  </span>
                  <span className="chiffre">{fini ? `${nombre(e.duree_ms)} ms` : ""}</span>
                </li>
              );
            })}
          </ol>
          <div className="echange-reponse" aria-live="off">
            {mots > 0 && <Markdown texte={morceaux.slice(0, mots).join("")} />}
            {mots > 0 && mots < morceaux.length && <span className="echange-curseur" aria-hidden />}
          </div>
          {/* Texte complet pour les lecteurs d'écran, indépendant de l'animation */}
          <div className="sr-only">
            <Markdown texte={echange.reponse} />
          </div>
        </div>
        {positive && prediction && (
          <div className="echange-instrument" data-visible={etape >= 1}>
            {/* Le cadran n'apparaît qu'une fois l'outil de prédiction « répondu » : avant, un emplacement vide. */}
            {etape < 1 ? (
              <span className="echange-instrument-attente" aria-hidden />
            ) : (
              <Gauge
                valeur={positive.valeur}
                seuil={prediction.seuil}
                taille={200}
                alerteAuDela
                affichage={proportion(positive.valeur)}
                legende={positive.libelle}
                etiquettes={[pourcent(0, 0), pourcent(100, 0)]}
                description={`Probabilité « ${positive.libelle} » estimée par le modèle : ${proportion(positive.valeur)}${prediction.seuil != null ? `, seuil ${proportion(prediction.seuil)}` : ""}.`}
              />
            )}
          </div>
        )}
      </div>
      <button type="button" className="echange-rejouer" onClick={() => setLecture((l) => l + 1)}>
        Rejouer l’échange
      </button>
    </div>
  );
}
