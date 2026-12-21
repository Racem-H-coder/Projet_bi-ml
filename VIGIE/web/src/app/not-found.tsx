import type { Metadata } from "next";
import { RoadSign } from "@/components/signaletique/RoadSign";
import { Barriere } from "@/components/ui/etats";

export const metadata: Metadata = { title: "Route barrée" };

/** Page 404 : la route est barrée, des panneaux de déviation ramènent vers les trois espaces. */
export default function RouteBarree() {
  return (
    <div className="relative conteneur flex min-h-[100dvh] flex-col justify-center pt-(--hauteur-nav) pb-16">
      <p className="signal text-danger-texte">Erreur 404 · itinéraire introuvable</p>
      <h1 className="mt-6 font-titre text-hero leading-[0.9]">
        Route
        <br />
        barrée<span className="text-danger">.</span>
      </h1>

      {/* Barrière de chantier */}
      <div className="relative mt-10 max-w-[44rem]" aria-hidden>
        <Barriere className="h-5" />
        <div className="mt-2 flex justify-between px-[8%]">
          <span className="h-10 w-1.5 bg-bordure-forte" />
          <span className="h-10 w-1.5 bg-bordure-forte" />
        </div>
        <span className="absolute -top-3 left-[10%] size-3 animate-[pouls_1.4s_ease-in-out_infinite] rounded-full bg-danger shadow-[0_0_18px_4px_rgb(255_59_48/0.7)]" />
        <span className="absolute -top-3 right-[10%] size-3 animate-[pouls_1.4s_ease-in-out_0.7s_infinite] rounded-full bg-danger shadow-[0_0_18px_4px_rgb(255_59_48/0.7)]" />
      </div>

      <p className="mt-10 max-w-[48ch] text-chapo text-texte-doux">
        Cette page n&apos;existe pas, ou plus. Suivez la déviation : les trois espaces du site restent ouverts.
      </p>

      <nav aria-label="Déviation" className="mt-8 flex flex-wrap gap-3">
        <RoadSign href="/" couleur="deviation" direction="gauche" cartouche="DÉV.">
          Accueil
        </RoadSign>
        <RoadSign href="/explorer" couleur="deviation" direction="haut-droite">
          Explorer
        </RoadSign>
        <RoadSign href="/predire" couleur="deviation" direction="droite">
          Prédire
        </RoadSign>
        <RoadSign href="/copilote" couleur="deviation" direction="droite">
          Copilote
        </RoadSign>
      </nav>
    </div>
  );
}
