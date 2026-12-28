/**
 * Tableau de bord Power BI d'un thème, en pleine largeur du `.conteneur`.
 *
 *   <TableauDeBord slug="home" apercu={(await searchParams).apercu} />
 *
 * - `slug`   : page du rapport (`pagesPowerBi` de `config/powerbi.ts`) : home, collision, vehicule, victimes, conducteur.
 * - `apercu` : valeur brute de `?apercu=` (public | secure | images | attente) ; une valeur inconnue est ignorée.
 *              À omettre si la page n'a pas à lire `searchParams` (elle reste alors statique).
 *
 * Le bloc apporte ses styles et son propre conteneur : il se pose tel quel dans n'importe quelle page.
 * L'écran en veille contient un titre h2 : placer le bloc sous le h1 de la page.
 */
import { access } from "node:fs/promises";
import path from "node:path";
import "@/app/(themes)/exploration.css";
import "@/app/(themes)/themes.css";
import { PowerBIScreen } from "@/components/explorer/PowerBIScreen";
import { modePowerBi, pageParSlug, urlRapport, type ModePowerBi } from "@/config/powerbi";
import type { SlugTableau } from "@/lib/constats";

const MODES: ModePowerBi[] = ["public", "secure", "images", "attente"];

export async function TableauDeBord({ slug, apercu }: { slug: SlugTableau; apercu?: string | string[] }) {
  const page = pageParSlug(slug);
  if (!page?.disponible) return null;
  const force = MODES.find((m) => m === apercu);
  const image = await access(path.join(process.cwd(), "public", "powerbi", `${page.slug}.png`)).then(
    () => true,
    () => false,
  );
  return (
    <div className="exploration bloc-theme conteneur" data-tableau={page.slug}>
      <PowerBIScreen mode={force ?? modePowerBi()} rapport={urlRapport()} page={page} image={image} apercu={force !== undefined} />
    </div>
  );
}
