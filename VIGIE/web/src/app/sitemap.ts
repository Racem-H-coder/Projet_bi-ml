import type { MetadataRoute } from "next";
import { site, JEUX_DE_DONNEES } from "@/config/site";
import { IDS_MODELES, cheminModele } from "@/config/questions";
import { pagesPowerBi } from "@/config/powerbi";
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "",
    "/equipe",
    "/methodologie",
    "/copilote",
    "/explorer",
    "/predire",
    "/explorer/tableaux-de-bord",
    "/explorer/clusters",
    "/explorer/carte-uk",
    "/explorer/chicago",
    "/explorer/metro",
    ...pagesPowerBi.filter((p) => p.disponible).map((p) => "/explorer/tableaux-de-bord/" + p.slug),
    ...JEUX_DE_DONNEES.map((d) => "/explorer/clusters/" + d),
    ...IDS_MODELES.map(cheminModele),
  ].map((path) => ({ url: site.url + path }));
}
