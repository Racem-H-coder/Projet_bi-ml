import { EnTetePage } from "@/components/layout/EnTetePage";
import type { Theme } from "@/config/themes";

/** En-tête des sous-pages (carte, clusters) : fil d'Ariane « Accueil › thème › section › page ». */
export function Entete({
  titre,
  description,
  theme,
  section,
  miette = titre,
  className,
}: {
  titre: string;
  description: string;
  /** Thème dont dépend la page. */
  theme?: Pick<Theme, "titre" | "href">;
  section?: { titre: string; href: string };
  /** Dernière étape du fil d'Ariane, si elle diffère du titre. */
  miette?: string;
  className?: string;
}) {
  return (
    <EnTetePage
      espace="explorer"
      titre={titre}
      chapo={description}
      className={className}
      miettes={[
        { label: "Accueil", href: "/" },
        ...(theme ? [{ label: theme.titre, href: theme.href }] : []),
        ...(section ? [{ label: section.titre, href: section.href }] : []),
        { label: miette },
      ]}
    />
  );
}
