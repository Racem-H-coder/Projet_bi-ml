import { Portique, RoadSign } from "@/components/signaletique/RoadSign";
import { cn } from "@/lib/utils";

type Espace = "explorer" | "predire" | "copilote";

/**
 * Transition « portique » entre deux chapitres de l'accueil : un portique autoroutier passe au-dessus de la route
 * au défilement (animation liée au scroll, CSS `animation-timeline: view()`, immobile en reduced-motion).
 * Le panneau de l'espace qui commence est allumé ; les trois sont cliquables.
 */
export function PortiqueChapitre({ actif, details }: { actif: Espace; details: Record<Espace, string> }) {
  const panneaux: { espace: Espace; libelle: string; href: string; direction: "haut-droite" | "droite"; couleur: "bleu" | "vert" }[] = [
    { espace: "explorer", libelle: "Explorer", href: "/explorer", direction: "haut-droite", couleur: "bleu" },
    { espace: "predire", libelle: "Prédire", href: "/predire", direction: "droite", couleur: "vert" },
    { espace: "copilote", libelle: "Copilote IA", href: "/copilote", direction: "droite", couleur: "bleu" },
  ];
  return (
    <nav className="portique-passage" aria-label="Changer d’espace">
      <div className="portique-scene">
        <Portique className="portique-cadre">
          {panneaux.map((p) => (
            <RoadSign
              key={p.espace}
              href={p.href}
              couleur={p.couleur}
              direction={p.direction}
              detail={details[p.espace]}
              className={cn("portique-panneau", p.espace === actif ? "portique-actif" : "portique-eteint")}
            >
              {p.libelle}
            </RoadSign>
          ))}
        </Portique>
      </div>
      <div className="portique-route" aria-hidden />
    </nav>
  );
}
