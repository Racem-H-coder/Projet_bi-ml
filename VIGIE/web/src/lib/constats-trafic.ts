/**
 * Constats de la page « Trafic et villes » (panneau « Ce qu'il faut retenir »).
 *
 * Même format que `constats.ts` : chaque valeur est CALCULÉE à partir de `public/data/3d/chicago_points.json` et
 * `public/data/3d/metro_surface.json`, aucune n'est écrite en dur. Un constat dont les données manquent est omis.
 */
import type { Constat, Morceau } from "@/lib/constats";
import { heure, nombre, pourcent, proportion, variation } from "@/lib/format";
import type { ChicagoPointsMeta, MetroSurface, MetroSurfaceFichier } from "@/types/trois-d";

const ch = (chiffre: string): Morceau => ({ chiffre });
const te = (terme: string): Morceau => ({ terme });

/** Indices de `convention_jours` : 0 = lundi … 5 = samedi, 6 = dimanche. */
const SEMAINE = [0, 1, 2, 3, 4];
const WEEK_END = [5, 6];

/** Volume horaire moyen de plusieurs jours, chaque case étant pondérée par son nombre d'observations. */
export function volumeMoyen(s: Pick<MetroSurface, "volume" | "n">, jours: number[]): number | null {
  let somme = 0;
  let total = 0;
  for (const j of jours)
    s.volume[j].forEach((v, h) => {
      if (v === null) return;
      somme += v * s.n[j][h];
      total += s.n[j][h];
    });
  return total ? somme / total : null;
}

/** Années couvertes par les relevés de l'I-94, d'après `meta.periode`. */
export function periodeMetro(d: MetroSurfaceFichier): string {
  return `${d.meta.periode.debut.slice(0, 4)}–${d.meta.periode.fin.slice(0, 4)}`;
}

function constatsChicago(m: ChicagoPointsMeta): Constat[] {
  const { vp, fn, fp } = m.matrice_confusion;
  const r: Constat[] = [];
  const blesses = vp + fn;
  if (m.n_lignes > 0) {
    r.push({
      cle: "chicago_blesses",
      resume: "des accidents de Chicago font au moins un blessé",
      titre: "Chicago · accidents avec blessé",
      valeur: proportion(blesses / m.n_lignes),
      phrase: ["Sur ", ch(nombre(m.n_lignes)), " accidents de test, ", ch(nombre(blesses)), " ont fait au moins un blessé."],
      source: "chicago_points.json · meta.matrice_confusion",
    });
  }
  if (m.metriques.rappel !== null && m.metriques.precision !== null) {
    r.push({
      cle: "chicago_rappel",
      resume: "des accidents avec blessé reconnus par le modèle",
      titre: "Chicago · blessés repérés",
      valeur: proportion(m.metriques.rappel),
      phrase: [
        "Le modèle reconnaît ",
        ch(nombre(vp)),
        " des ",
        ch(nombre(blesses)),
        " accidents avec blessé. Il donne aussi ",
        ch(nombre(fp)),
        " alertes à tort : seules ",
        ch(proportion(m.metriques.precision)),
        " de ses alertes sont justes.",
      ],
      source: "chicago_points.json · meta.metriques",
    });
  }
  return r;
}

function constatsMetro(d: MetroSurfaceFichier): Constat[] {
  const s = d.global;
  const r: Constat[] = [];
  let pointe: { jour: number; heure: number; volume: number } | null = null;
  s.volume.forEach((ligne, j) =>
    ligne.forEach((v, h) => {
      if (v !== null && (!pointe || v > pointe.volume)) pointe = { jour: j, heure: h, volume: v };
    }),
  );
  // Affectation dans une fonction de rappel : TypeScript ne la suit pas.
  const p = pointe as { jour: number; heure: number; volume: number } | null;
  if (p && s.volume_moyen !== null) {
    r.push({
      cle: "metro_pointe",
      resume: "heure la plus chargée sur l’I-94",
      titre: "I-94 · heure la plus chargée",
      valeur: heure(p.heure),
      phrase: [
        "Le ",
        te(d.jours[p.jour].libelle),
        " à ",
        ch(heure(p.heure)),
        ", ",
        ch(nombre(p.volume)),
        " véhicules par heure en moyenne, contre ",
        ch(nombre(s.volume_moyen)),
        " toutes heures confondues (",
        ch(periodeMetro(d)),
        ").",
      ],
      source: "metro_surface.json · global.volume",
    });
  }
  const semaine = volumeMoyen(s, SEMAINE);
  const weekEnd = volumeMoyen(s, WEEK_END);
  if (semaine && weekEnd !== null) {
    const ecart = (100 * (weekEnd - semaine)) / semaine;
    r.push({
      cle: "metro_week_end",
      resume: "de trafic le week-end sur l’I-94",
      titre: "I-94 · trafic du week-end",
      valeur: variation(ecart),
      phrase: [
        "Samedi et dimanche, ",
        ch(nombre(weekEnd)),
        " véhicules par heure en moyenne, contre ",
        ch(nombre(semaine)),
        " du lundi au vendredi : ",
        ch(pourcent(Math.abs(ecart))),
        ecart < 0 ? " de moins." : " de plus.",
      ],
      source: "metro_surface.json · global.volume, global.n",
    });
  }
  return r;
}

/** 3 à 4 constats, au moins un par jeu de données. */
export function constatsTrafic(chicago: ChicagoPointsMeta, metro: MetroSurfaceFichier): Constat[] {
  return [...constatsChicago(chicago), ...constatsMetro(metro)];
}
