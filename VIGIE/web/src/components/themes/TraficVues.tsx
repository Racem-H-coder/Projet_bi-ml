"use client";
/**
 * Sélecteur des visualisations de « Trafic et villes » : deux onglets, une seule vue montée à la fois
 * (les scènes 3D sont lourdes). L'adresse fait foi : `?vue=chicago|metro`. Sans `vue` valide, la vue d'ouverture suit la
 * question demandée par l'adresse (`?question=metro_regression` → I-94), sinon c'est la première. Ce choix est fait une
 * fois, à l'ouverture : changer de question ensuite ne remplace pas la visualisation sous les yeux du lecteur.
 *
 *   <TraficVues vues={{ chicago: <…/>, metro: <…/> }} />
 */
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ListeOnglets, Onglet, Onglets, PanneauOnglet } from "@/components/ui/primitives";
import { PARAM_QUESTION, PARAM_VUE, VUES_TRAFIC, type VueTrafic } from "@/config/themes";

const LIBELLES: Record<VueTrafic, string> = { chicago: "Chicago", metro: "Autoroute I-94" };

export function TraficVues({ vues }: { vues: Record<VueTrafic, ReactNode> }) {
  const parametres = useSearchParams();
  const demandee = parametres.get(PARAM_VUE);
  // Identifiants des modèles : `<jeu de données>_<tâche>`, et les jeux de ce thème portent le nom des vues.
  const [ouverture] = useState(() => VUES_TRAFIC.find((v) => parametres.get(PARAM_QUESTION)?.startsWith(`${v}_`)) ?? VUES_TRAFIC[0]);
  const vue = VUES_TRAFIC.find((v) => v === demandee) ?? ouverture;

  const choisir = (v: string) => {
    const adresse = new URL(window.location.href);
    adresse.searchParams.set(PARAM_VUE, v);
    // État `null` : Next met `useSearchParams` à jour, sans requête ni défilement.
    window.history.replaceState(null, "", adresse.pathname + adresse.search + adresse.hash);
  };

  return (
    <Onglets value={vue} onValueChange={choisir} activationMode="manual">
      <ListeOnglets aria-label="Visualisation affichée">
        {VUES_TRAFIC.map((v) => (
          <Onglet
            key={v}
            value={v}
            className="mb-0 min-h-12 flex-1 text-[0.8rem] after:bottom-0 after:bg-accent-texte data-[state=active]:text-accent-texte sm:flex-none sm:px-6"
          >
            {LIBELLES[v]}
          </Onglet>
        ))}
      </ListeOnglets>
      {VUES_TRAFIC.map((v) => (
        <PanneauOnglet key={v} value={v} data-vue={v}>
          {vues[v]}
        </PanneauOnglet>
      ))}
    </Onglets>
  );
}
