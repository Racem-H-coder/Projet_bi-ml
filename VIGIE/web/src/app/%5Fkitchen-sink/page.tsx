import type { Metadata } from "next";
import { EnTetePage, Section } from "@/components/layout/EnTetePage";
import { ChevronButton } from "@/components/signaletique/ChevronButton";
import { KmMarker } from "@/components/signaletique/KmMarker";
import { LaneDivider } from "@/components/signaletique/LaneDivider";
import { Logo } from "@/components/signaletique/Logo";
import { Portique, RoadSign } from "@/components/signaletique/RoadSign";
import { DataTable } from "@/components/ui/DataTable";
import { EtatErreur, EtatVide, Squelette } from "@/components/ui/etats";
import { GlowCard } from "@/components/ui/GlowCard";
import { HudPanel } from "@/components/ui/HudPanel";
import { KpiOdometer } from "@/components/ui/KpiOdometer";
import { GalerieFigures } from "@/components/ui/Lightbox";
import { Etiquette } from "@/components/ui/primitives";
import { Temoin, WarningLight } from "@/components/ui/WarningLight";
import { lireKpis, lireModeles } from "@/lib/donnees";
import { metrique, nombre, pourcent, variation } from "@/lib/format";
import { DemoInteractive } from "./DemoInteractive";

export const metadata: Metadata = { title: "Composants", robots: { index: false, follow: false } };

/** Page de vérification du design system (hors navigation). Tous les chiffres viennent des fichiers générés. */
export default async function KitchenSink() {
  const [kpis, modeles] = await Promise.all([lireKpis(), lireModeles()]);
  const d = kpis.derniere_annee;
  const vehicule = modeles.modeles.find((m) => m.id === "vehicle_classification")!;
  const couleurs = [
    ["Asphalte", "#0A0C0F", "bg-asphalte"],
    ["Bitume", "#12161B", "bg-bitume"],
    ["Graphite", "#1A2027", "bg-graphite"],
    ["Blanc marquage", "#F3F1EA", "bg-marquage"],
    ["Gris béton", "#8C96A3", "bg-beton"],
    ["Ambre sodium", "#FFB020", "bg-ambre"],
    ["Feu arrière", "#FF3B30", "bg-feu"],
    ["Cyan tableau de bord", "#35E0D2", "bg-cyan"],
    ["Bleu nuit", "#4C7DFF", "bg-nuit"],
    ["Vert feu", "#3DDC84", "bg-vert"],
    ["Portique bleu", "#1D4E9E", "bg-portique-bleu"],
    ["Portique vert", "#00703C", "bg-portique-vert"],
  ] as const;

  return (
    <>
      <EnTetePage
        miettes={[{ label: "VIGIE", href: "/" }, { label: "Design system" }]}
        titre="Composants « route de nuit »"
        chapo="Page de contrôle du design system : signalétique, instruments de bord, surfaces, graphiques et états. Les chiffres affichés sont lus dans les fichiers générés par les pipelines."
      />

      <Section pk={1} libelle="Identité" titre="Logo, palette, typographie">
        <div className="grid gap-6 lg:grid-cols-12">
          <GlowCard className="flex min-h-56 items-center justify-center lg:col-span-5">
            <Logo className="text-[clamp(2.5rem,6vw,4.5rem)]" />
          </GlowCard>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:col-span-7">
            {couleurs.map(([nom, hex, classe]) => (
              <div key={hex}>
                <div className={`${classe} h-16 rounded-(--r-2) border border-bordure`} />
                <p className="mt-2 text-[0.8rem] leading-tight">{nom}</p>
                <p className="chiffre text-[0.7rem] text-texte-discret">{hex}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-12 grid gap-10 lg:grid-cols-2">
          <div>
            <p className="signal text-texte-discret">Clash Display — titres</p>
            <p className="mt-3 font-titre text-titre-1 font-semibold">Chaque lumière est une collision.</p>
            <p className="mt-8 signal text-texte-discret">Satoshi — texte</p>
            <p className="mt-3 max-w-[52ch] text-chapo text-texte-doux">
              La donnée émet de la lumière : sur fond sombre, les chiffres, les points et les colonnes brillent. Plus c&apos;est grave, plus c&apos;est rouge et
              chaud.
            </p>
          </div>
          <div>
            <p className="signal text-texte-discret">Overpass — signalétique</p>
            <p className="mt-3 font-signal text-2xl font-bold tracking-[0.1em] uppercase">Collisions · Véhicules · Copilote</p>
            <p className="mt-8 signal text-texte-discret">JetBrains Mono — chiffres</p>
            <p className="mt-3 chiffre text-4xl font-semibold">
              {nombre(d.collisions)} <span className="text-xl text-texte-doux">collisions en {d.annee}</span>
            </p>
          </div>
        </div>
      </Section>

      <LaneDivider className="conteneur" />

      <Section pk={2} libelle="Signalétique" titre="Panneaux, bornes, marquages, boutons">
        <Portique className="mb-12">
          <RoadSign href="/collisions" taille="lg" direction="haut-droite" detail="Tableau de bord · carte · clusters">
            Collisions
          </RoadSign>
          <RoadSign href="/victimes" taille="lg" couleur="vert" direction="droite" detail="Questions de prédiction">
            Victimes
          </RoadSign>
          <RoadSign href="/copilote" taille="lg" direction="droite" cartouche="IA" detail="Agent">
            Copilote
          </RoadSign>
        </Portique>
        <div className="flex flex-wrap items-center gap-4">
          <RoadSign taille="sm">Petit panneau</RoadSign>
          <RoadSign couleur="vert" direction="tout-droit">
            Route principale
          </RoadSign>
          <RoadSign couleur="deviation" direction="gauche" cartouche="DÉV.">
            Déviation
          </RoadSign>
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-10">
          <KmMarker numero={1} libelle="Le constat" />
          <KmMarker numero={4} libelle="Prédire" teinte="cyan" />
          <KmMarker numero={6} teinte="rouge" />
          <KmMarker numero={12} teinte="bleu" libelle="Méthode" />
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-5">
          <ChevronButton href="/collisions" taille="lg">
            Collisions
          </ChevronButton>
          <ChevronButton href="/victimes" variante="contour" taille="lg">
            Victimes
          </ChevronButton>
          <ChevronButton href="/copilote" variante="ia">
            Demander au copilote
          </ChevronButton>
          <ChevronButton variante="discret">Lien discret</ChevronButton>
          <ChevronButton disabled>Indisponible</ChevronButton>
        </div>
        <div className="mt-10 space-y-6">
          <LaneDivider />
          <LaneDivider teinte="ambre" double />
        </div>
      </Section>

      <Section pk={3} libelle="Instruments" titre="Compteurs, voyants, panneaux HUD" teinte="cyan">
        <div className="grid gap-6 lg:grid-cols-4">
          {[
            { titre: "Collisions", v: d.collisions, var: d.variations?.collisions.ecart_pct, dec: 0, suf: undefined },
            { titre: "Tués ou blessés graves", v: d.ksi, var: d.variations?.ksi.ecart_pct, dec: 0, suf: undefined },
            { titre: "Taux KSI", v: d.taux_ksi_pct, var: d.variations?.taux_ksi_pct.ecart, dec: 2, suf: "%" },
            { titre: "Victimes", v: d.victimes, var: d.variations?.victimes.ecart_pct, dec: 0, suf: undefined },
          ].map((k, i) => (
            <GlowCard key={k.titre} lueur={i === 1 || i === 2 ? "rouge" : "ambre"}>
              <p className="signal text-texte-doux">{k.titre}</p>
              <KpiOdometer valeur={k.v} decimales={k.dec} suffixe={k.suf} delai={i * 120} className="mt-5 text-[clamp(2rem,3.2vw,3rem)] font-semibold" />
              <p className="mt-4 chiffre text-[0.78rem] text-texte-doux">
                {variation(k.var, i === 2 ? 2 : 1, i === 2 ? " pt" : undefined)} <span className="text-texte-discret">vs {d.annee - 1}</span>
              </p>
            </GlowCard>
          ))}
        </div>

        <DemoInteractive seuil={vehicule.decision_threshold ?? 0.5} />

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <HudPanel titre="Facteurs influents" repere="exemple de mise en forme">
            <div className="space-y-5">
              <WarningLight libelle="Conditions d'éclairage" valeur="Nuit, sans éclairage" mesure="hausse" intensite={0.95} etat="hausse" picto="lumiere" />
              <WarningLight libelle="Limite de vitesse" valeur="60 mph" mesure="hausse" intensite={0.62} etat="hausse" picto="vitesse" />
              <WarningLight libelle="Type de route" valeur="Chaussée unique" mesure="baisse" intensite={0.34} etat="baisse" picto="route" />
              <WarningLight libelle="Météo" valeur="Temps sec" mesure="neutre" intensite={0.08} etat="neutre" picto="meteo" />
            </div>
          </HudPanel>
          <HudPanel titre="États des modèles" teinte="ambre" repere={`${modeles.modeles.length} modèles`}>
            <ul className="space-y-3">
              {modeles.modeles.slice(0, 5).map((m) => (
                <li key={m.id} className="flex items-center gap-3 text-[0.9rem]">
                  <Temoin etat="ok" pulse />
                  <span className="min-w-0 flex-1 truncate">{m.title}</span>
                  <span className="chiffre text-[0.78rem] text-texte-doux">
                    {m.metrique_principale.nom} {metrique(m.metrique_principale.valeur)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap gap-2">
              <Etiquette>Neutre</Etiquette>
              <Etiquette teinte="ambre">Ambre</Etiquette>
              <Etiquette teinte="cyan">IA</Etiquette>
              <Etiquette teinte="rouge">KSI</Etiquette>
              <Etiquette teinte="vert">Sûr</Etiquette>
              <Etiquette teinte="bleu">Donnée</Etiquette>
            </div>
          </HudPanel>
        </div>
      </Section>

      <Section pk={4} libelle="Données" titre="Tableau, figures, états" teinte="bleu">
        <DataTable
          legende="Indicateurs UK par année"
          lignes={kpis.annees}
          cleLigne={(l) => String(l.annee)}
          enAvant={(l) => l.annee === d.annee}
          colonnes={[
            { cle: "annee", titre: "Année", rendu: (l) => <span className="chiffre">{l.annee}</span> },
            { cle: "collisions", titre: "Collisions", numerique: true, rendu: (l) => nombre(l.collisions) },
            { cle: "ksi", titre: "KSI", numerique: true, rendu: (l) => nombre(l.ksi) },
            { cle: "taux", titre: "Taux KSI", numerique: true, rendu: (l) => pourcent(l.taux_ksi_pct, 2) },
            { cle: "victimes", titre: "Victimes", numerique: true, rendu: (l) => nombre(l.victimes) },
            { cle: "vehicules", titre: "Véhicules", numerique: true, rendu: (l) => nombre(l.vehicules) },
          ]}
        />
        <div className="mt-8">
          <GalerieFigures
            figures={vehicule.figures.slice(0, 3).map((f) => ({
              src: `/figures/modeles/${vehicule.id}/${f}`,
              titre: f
                .replace(/^\d+_/, "")
                .replace(/\.png$/, "")
                .replaceAll("_", " "),
              legende: `Notebook ${vehicule.id}`,
            }))}
          />
        </div>
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <Squelette className="h-48" />
          <EtatVide titre="Aucun scénario comparé">Modifiez une variable pour comparer deux prédictions.</EtatVide>
          <EtatErreur>L&apos;API ne répond pas. Les tableaux de bord restent disponibles.</EtatErreur>
        </div>
      </Section>
    </>
  );
}
