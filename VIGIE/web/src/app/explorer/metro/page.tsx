import type { Metadata } from "next";
import { Entete } from "@/components/explorer/Entete";
import { Metro } from "@/components/explorer/Metro";
import { lireMetro } from "@/lib/donnees";
import libelles from "@/i18n/libelles_fr.json";

export const metadata: Metadata = {
  title: "Metro I-94 · relief du trafic",
  description: "Le volume horaire moyen de l’autoroute I-94 en relief 3D, heure par heure et jour par jour, selon la météo.",
};

export default async function Page() {
  return (
    <>
      <Entete
        titre="Metro I-94"
        description="Le relief du trafic sur l’autoroute I-94 : chaque sommet est une heure de pointe. Changez la météo et regardez le paysage bouger."
      />
      <div className="conteneur">
        <Metro d={await lireMetro()} libelles={libelles.variables.weather_main} />
      </div>
    </>
  );
}
