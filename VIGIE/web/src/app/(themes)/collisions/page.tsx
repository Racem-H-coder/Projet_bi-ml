import { PageTableauDeBord, metadonneesTheme, type ParametresPage } from "@/components/themes/PageTheme";
import { CHEMIN_CARTE_UK } from "@/config/themes";

export const metadata = metadonneesTheme("collisions");

export default function Page({ searchParams }: { searchParams: Promise<ParametresPage> }) {
  return <PageTableauDeBord slug="collisions" searchParams={searchParams} liens={[{ href: CHEMIN_CARTE_UK, label: "Carte 3D du Royaume-Uni" }]} />;
}
