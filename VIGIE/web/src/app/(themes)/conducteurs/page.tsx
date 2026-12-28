import { PageTableauDeBord, metadonneesTheme, type ParametresPage } from "@/components/themes/PageTheme";

export const metadata = metadonneesTheme("conducteurs");

export default function Page({ searchParams }: { searchParams: Promise<ParametresPage> }) {
  return <PageTableauDeBord slug="conducteurs" searchParams={searchParams} />;
}
