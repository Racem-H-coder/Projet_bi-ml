import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import type { ClustersDataset, ClustersIndex, DatasetCluster } from "@/types/clusters";
import type { KpisUk } from "@/types/kpis";
import type { IndexModeles } from "@/types/modeles";
import type { ChicagoPoints, MetroSurfaceFichier, UkCells } from "@/types/trois-d";

/**
 * Lecture, côté serveur, des fichiers générés par `pipelines/` dans `public/data/`.
 * Tous les chiffres affichés par les pages statiques passent par ces fonctions : aucun n'est écrit en dur.
 */

const RACINE = path.join(process.cwd(), "public", "data");

async function lire<T>(relatif: string): Promise<T> {
  const brut = await readFile(path.join(RACINE, relatif), "utf-8");
  return JSON.parse(brut) as T;
}

export const lireKpis = cache(() => lire<KpisUk>("kpis_uk.json"));
export const lireModeles = cache(() => lire<IndexModeles>("modeles/index.json"));
export const lireIndexClusters = cache(() => lire<ClustersIndex>("clusters/index.json"));
export const lireClusters = cache((dataset: DatasetCluster) => lire<ClustersDataset>(`clusters/${dataset}.json`));
export const lireUkMeta = cache(async () => (await lire<UkCells>("3d/uk_cells.json")).meta);
export const lireChicagoMeta = cache(async () => (await lire<ChicagoPoints>("3d/chicago_points.json")).meta);
export const lireMetro = cache(() => lire<MetroSurfaceFichier>("3d/metro_surface.json"));
