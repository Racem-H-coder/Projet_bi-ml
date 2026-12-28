import { PageTableauDeBord, metadonneesTheme, type ParametresPage } from "@/components/themes/PageTheme";

export const metadata = metadonneesTheme("vehicules");

export default function Page({ searchParams }: { searchParams: Promise<ParametresPage> }) {
  return <PageTableauDeBord slug="vehicules" searchParams={searchParams} />;
}
