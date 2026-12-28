import { PageTableauDeBord, metadonneesTheme, type ParametresPage } from "@/components/themes/PageTheme";

export const metadata = metadonneesTheme("victimes");

export default function Page({ searchParams }: { searchParams: Promise<ParametresPage> }) {
  return <PageTableauDeBord slug="victimes" searchParams={searchParams} />;
}
