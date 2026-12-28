/**
 * Bas d'une page de thème : lien vers les clusters du thème (`theme.clusters`), précédé de liens propres à la page.
 *
 *   <LiensTheme theme={theme} liens={[{ href: CHEMIN_CARTE_UK, label: "Carte 3D du Royaume-Uni" }]} />
 *
 * Rien n'est affiché si le thème n'a ni clusters ni lien.
 */
import { RoadSign } from "@/components/signaletique/RoadSign";
import { cheminClusters, type Theme } from "@/config/themes";

export interface LienTheme {
  href: string;
  label: string;
}

export function LiensTheme({ theme, liens = [] }: { theme: Theme; liens?: LienTheme[] }) {
  if (!theme.clusters.length && !liens.length) return null;
  return (
    <section id="clusters" aria-labelledby="titre-clusters" className="exploration bloc-theme conteneur">
      <h2 id="titre-clusters" className="text-titre-2">
        Aller plus loin
      </h2>
      {theme.clusters.length ? (
        <p className="mt-3 max-w-[62ch] text-texte-doux">
          Les clusters découpent les données en groupes qui se ressemblent, sans jamais voir la cible : les taux affichés sont calculés après coup.
        </p>
      ) : null}
      <ul className="mt-6 flex flex-wrap gap-4">
        {[
          ...liens.map((l) => ({ ...l, couleur: "bleu" as const })),
          ...theme.clusters.map((c) => ({ href: cheminClusters(c.dataset), label: c.label, couleur: "vert" as const })),
        ].map((l) => (
          <li key={l.href} className="w-full sm:w-auto">
            <RoadSign href={l.href} couleur={l.couleur} className="min-h-12 w-full sm:min-w-72">
              {l.label}
            </RoadSign>
          </li>
        ))}
      </ul>
    </section>
  );
}
