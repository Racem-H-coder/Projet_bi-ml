import type { MetadataRoute } from "next";
import { JEUX_DE_DONNEES, site } from "@/config/site";
import { CHEMIN_CARTE_UK, CHEMIN_CLUSTERS, THEMES, cheminClusters } from "@/config/themes";

/** Plan du site : pages actuelles seulement, sans paramètre d'URL (les questions sont des états des pages de thème). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "",
    ...THEMES.map((t) => t.href),
    CHEMIN_CARTE_UK,
    CHEMIN_CLUSTERS,
    ...JEUX_DE_DONNEES.map(cheminClusters),
    "/copilote",
    "/methodologie",
    "/equipe",
  ].map((chemin) => ({ url: site.url + chemin }));
}
