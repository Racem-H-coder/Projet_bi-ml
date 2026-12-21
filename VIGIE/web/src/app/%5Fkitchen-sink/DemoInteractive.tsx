"use client";

import { useState } from "react";
import { Gauge } from "@/components/ui/Gauge";
import { HudPanel } from "@/components/ui/HudPanel";
import { Curseur, Infobulle, Liste, ListeOnglets, Onglet, Onglets, PanneauOnglet } from "@/components/ui/primitives";
import { proportion } from "@/lib/format";

/** Démonstration des contrôles : le curseur pilote l'aiguille (aucune prédiction réelle ici, c'est un banc d'essai). */
export function DemoInteractive({ seuil }: { seuil: number }) {
  const [p, setP] = useState(0.35);
  const [ref, setRef] = useState<number | null>(null);
  const [choix, setChoix] = useState("4");

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-12">
      <HudPanel titre="Compteur" repere="banc d'essai" className="lg:col-span-5">
        <Gauge
          valeur={p}
          seuil={seuil}
          reference={ref}
          alerteAuDela
          affichage={proportion(p, 1)}
          legende="position du curseur"
          etiquettes={["0", "100"]}
          description={`Compteur de démonstration réglé sur ${proportion(p, 1)}, seuil à ${proportion(seuil, 0)}.`}
        />
      </HudPanel>
      <HudPanel titre="Contrôles" teinte="neutre" className="lg:col-span-7">
        <Onglets defaultValue="curseur">
          <ListeOnglets>
            <Onglet value="curseur">Curseur</Onglet>
            <Onglet value="liste">Liste</Onglet>
            <Onglet value="desactive" disabled>
              Indisponible
            </Onglet>
          </ListeOnglets>
          <PanneauOnglet value="curseur">
            <label id="demo-curseur" className="flex items-baseline justify-between text-[0.9rem] text-texte-doux">
              Position de l&apos;aiguille <span className="chiffre text-ia">{proportion(p, 1)}</span>
            </label>
            <Curseur
              className="mt-3"
              valeur={p}
              min={0}
              max={1}
              pas={0.005}
              onChange={(v) => {
                if (ref === null) setRef(p);
                setP(v);
              }}
              aria-labelledby="demo-curseur"
            />
            <p className="mt-4 text-[0.82rem] text-texte-discret">
              L&apos;aiguille en pointillés garde la position de départ{" "}
              <Infobulle contenu="En mode « Et si ? », elle marque la prédiction avant modification.">
                <button type="button" className="text-ia underline decoration-dotted underline-offset-4">
                  (pourquoi ?)
                </button>
              </Infobulle>
              .
            </p>
          </PanneauOnglet>
          <PanneauOnglet value="liste">
            <label id="demo-liste" className="text-[0.9rem] text-texte-doux">
              Conditions d&apos;éclairage
            </label>
            <Liste
              className="mt-2"
              valeur={choix}
              onChange={setChoix}
              aria-labelledby="demo-liste"
              options={[
                { valeur: "1", libelle: "Plein jour", detail: "1" },
                { valeur: "4", libelle: "Nuit, éclairage allumé", detail: "4" },
                { valeur: "5", libelle: "Nuit, éclairage éteint", detail: "5" },
                { valeur: "6", libelle: "Nuit, sans éclairage", detail: "6" },
              ]}
            />
          </PanneauOnglet>
        </Onglets>
      </HudPanel>
    </div>
  );
}
