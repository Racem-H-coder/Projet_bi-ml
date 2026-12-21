/**
 * Constats rédigés des pages « Tableaux de bord » (panneau « Ce qu'il faut retenir »).
 *
 * Chaque constat est CALCULÉ à partir de `web/public/data/kpis_uk.json` : aucune valeur n'est écrite en dur.
 * Une phrase est une suite de morceaux : du texte fixe (mots de liaison), des chiffres (`{ chiffre }`, affichés
 * en mono tabulaire) et des termes issus des données (`{ terme }` : libellés français de `libelles_fr.json`).
 * Si une valeur manque dans le JSON, le constat correspondant est simplement omis.
 */

import libellesBruts from "@/i18n/libelles_fr.json";
import { heure, nombre, pourcent, variation } from "@/lib/format";
import type { KpiAxeCode, KpiAxeTranche, KpisUk, MesuresRapport } from "@/types/kpis";
import type { LibellesFr } from "@/types/i18n";

const libelles = libellesBruts as LibellesFr;

export type Morceau = string | { chiffre: string } | { terme: string };

export interface Constat {
  cle: string;
  /** Intitulé court, en signalétique. */
  titre: string;
  /** Valeur mise en avant (déjà formatée). */
  valeur: string;
  /** Complément court de la valeur, pour les vignettes (« de collisions graves ou mortelles »). */
  resume: string;
  phrase: Morceau[];
  /** Champ du JSON d'où vient le constat (traçabilité, affichée en petit). */
  source: string;
}

export type SlugTableau = "home" | "collision" | "vehicule" | "victimes" | "conducteur";

/** Libellé français d'un code DfT, à défaut le libellé d'origine. */
export function libelleCode(champ: string, code: number | string | null, repli: string | null = null): string {
  if (code === null) return repli ?? "Inconnu";
  return libelles.variables[champ]?.[String(code)]?.fr ?? repli ?? String(code);
}

/** Modalités « inconnu / manquant » exclues des comparaisons (repérées par leur libellé d'origine). */
const connu = (x: { code: number | string | null; libelle: string | null }) =>
  x.code !== null && x.code !== "inconnu" && !/unknown|not known|missing|inconnu/i.test(x.libelle ?? "");

function extremum<T>(liste: T[], valeur: (x: T) => number | null | undefined, sens: 1 | -1): T | undefined {
  let meilleur: T | undefined;
  let v0 = -Infinity;
  for (const x of liste) {
    const v = valeur(x);
    if (v === null || v === undefined || Number.isNaN(v)) continue;
    if (v * sens > v0) {
      v0 = v * sens;
      meilleur = x;
    }
  }
  return meilleur;
}

const max = <T>(l: T[], f: (x: T) => number | null | undefined) => extremum(l, f, 1);
const min = <T>(l: T[], f: (x: T) => number | null | undefined) => extremum(l, f, -1);

function majuscule(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function periode(k: KpisUk): string {
  return `${k.meta.periode.debut}–${k.meta.periode.fin}`;
}

/** Taux KSI de toute la période (somme des KSI / somme des collisions). */
function tauxKsiPeriode(k: KpisUk): number | null {
  const c = k.annees.reduce((s, a) => s + a.collisions, 0);
  const ksi = k.annees.reduce((s, a) => s + a.ksi, 0);
  return c ? (100 * ksi) / c : null;
}

const ch = (chiffre: string): Morceau => ({ chiffre });
const te = (terme: string): Morceau => ({ terme });

function constatsHome(k: KpisUk): Constat[] {
  const a = k.derniere_annee;
  const v = a.variations;
  const r: Constat[] = [];
  if (v?.collisions.ecart_pct != null && v.collisions.precedente != null) {
    r.push({
      cle: "evolution",
      resume: "collisions sur un an",
      titre: "Évolution sur un an",
      valeur: variation(v.collisions.ecart_pct),
      phrase: [
        ch(nombre(a.collisions)),
        " collisions en ",
        ch(String(a.annee)),
        ", contre ",
        ch(nombre(v.collisions.precedente)),
        " en ",
        ch(String(a.annee - 1)),
        " : ",
        ch(variation(v.collisions.ecart_pct)),
        " sur un an.",
      ],
      source: "derniere_annee.variations",
    });
  }
  if (a.taux_ksi_pct != null) {
    const ecart = v?.taux_ksi_pct.ecart;
    r.push({
      cle: "ksi",
      resume: "taux de collisions graves ou mortelles",
      titre: "Gravité",
      valeur: pourcent(a.taux_ksi_pct),
      phrase: [
        ch(nombre(a.ksi)),
        " collisions graves ou mortelles (KSI) en ",
        ch(String(a.annee)),
        ", soit un taux KSI de ",
        ch(pourcent(a.taux_ksi_pct)),
        ...(ecart != null ? [" (", ch(variation(ecart, 1, "\u202fpt")), " sur un an)."] : ["."]),
      ],
      source: "derniere_annee.taux_ksi_pct",
    });
  }
  const pire = max(k.par_mois, (m) => m.collisions_par_jour);
  const calme = min(k.par_mois, (m) => m.collisions_par_jour);
  if (pire && calme) {
    r.push({
      cle: "mois",
      resume: "mois le plus accidentogène",
      titre: "Mois le plus accidentogène",
      valeur: majuscule(pire.libelle),
      phrase: [
        "Sur ",
        ch(periode(k)),
        ", ",
        te(pire.libelle),
        " compte en moyenne ",
        ch(nombre(pire.collisions_par_jour, 1)),
        " collisions par jour, contre ",
        ch(nombre(calme.collisions_par_jour, 1)),
        " en ",
        te(calme.libelle),
        ", le mois le plus calme.",
      ],
      source: "par_mois.collisions_par_jour",
    });
  }
  const serie = k.collisions_par_heure.periode;
  const total = serie.reduce((s, x) => s + x, 0);
  const h = serie.indexOf(Math.max(...serie));
  if (total > 0 && h >= 0) {
    r.push({
      cle: "heure",
      resume: "heure la plus chargée",
      titre: "Heure de pointe",
      valeur: heure(h),
      phrase: [
        "La tranche ",
        ch(heure(h)),
        "–",
        ch(heure((h + 1) % 24)),
        " concentre ",
        ch(pourcent((100 * serie[h]) / total)),
        " des collisions de la période, soit ",
        ch(nombre(serie[h])),
        " : plus que toute autre heure.",
      ],
      source: "collisions_par_heure.periode",
    });
  }
  return r;
}

function constatsCollision(k: KpisUk): Constat[] {
  const a = k.derniere_annee;
  const r: Constat[] = [];
  const grav = [...k.par_gravite].sort((x, y) => Number(y.code) - Number(x.code));
  if (grav.length && grav.every((g) => g.derniere_annee.part_pct != null)) {
    const ksi = grav.filter((g) => g.code !== 3).reduce((s, g) => s + (g.derniere_annee.part_pct ?? 0), 0);
    r.push({
      cle: "gravite",
      resume: "de collisions graves ou mortelles",
      titre: "Répartition par gravité",
      valeur: pourcent(ksi),
      phrase: [
        "Collisions de ",
        ch(String(a.annee)),
        " : ",
        ...grav.flatMap((g, i): Morceau[] => [
          i === 0 ? "" : i === grav.length - 1 ? " et " : ", ",
          ch(pourcent(g.derniere_annee.part_pct)),
          " « ",
          te(libelleCode(g.champ, g.code, g.libelle_rapport).toLowerCase()),
          " »",
        ]),
        ". Les graves et mortelles (KSI) en forment ",
        ch(pourcent(ksi)),
        ".",
      ],
      source: "par_gravite.derniere_annee",
    });
  }
  const routes = k.par_type_route.filter(connu);
  const dangereuse = max(routes, (x) => x.taux_ksi_pct);
  const global = tauxKsiPeriode(k);
  if (dangereuse) {
    r.push({
      cle: "route_ksi",
      resume: "taux KSI du type de route le plus grave",
      titre: "Type de route le plus grave",
      valeur: pourcent(dangereuse.taux_ksi_pct),
      phrase: [
        te(libelleCode(dangereuse.champ, dangereuse.code, dangereuse.libelle)),
        " : taux KSI le plus élevé, ",
        ch(pourcent(dangereuse.taux_ksi_pct)),
        ...(global != null ? [", contre ", ch(pourcent(global)), " toutes routes confondues"] : []),
        " (",
        ch(periode(k)),
        "). Ce type porte ",
        ch(pourcent(dangereuse.part_pct)),
        " des collisions.",
      ],
      source: "par_type_route.taux_ksi_pct",
    });
  }
  const sure = min(routes, (x) => x.taux_ksi_pct);
  if (sure && sure !== dangereuse) {
    r.push({
      cle: "route_sure",
      resume: "taux KSI du type de route le moins grave",
      titre: "Type de route le moins grave",
      valeur: pourcent(sure.taux_ksi_pct),
      phrase: [
        te(libelleCode(sure.champ, sure.code, sure.libelle)),
        " : taux KSI le plus bas, ",
        ch(pourcent(sure.taux_ksi_pct)),
        ", pour ",
        ch(nombre(sure.collisions)),
        " collisions sur la période.",
      ],
      source: "par_type_route.taux_ksi_pct",
    });
  }
  const prec = k.annees.find((x) => x.annee === a.annee - 1);
  if (prec) {
    r.push({
      cle: "mortelles",
      resume: "collisions mortelles",
      titre: "Collisions mortelles",
      valeur: nombre(a.mortelles),
      phrase: [
        ch(nombre(a.mortelles)),
        " collisions mortelles en ",
        ch(String(a.annee)),
        ", contre ",
        ch(nombre(prec.mortelles)),
        " en ",
        ch(String(prec.annee)),
        " (",
        ch(variation(prec.mortelles ? (100 * (a.mortelles - prec.mortelles)) / prec.mortelles : null)),
        ").",
      ],
      source: "annees[].mortelles",
    });
  }
  return r;
}

function constatsVehicule(k: KpisUk): Constat[] {
  const a = k.derniere_annee;
  const r: Constat[] = [];
  const types = k.par_type_vehicule.filter(connu);
  const principal = max(types, (x) => x.derniere_annee.part_pct);
  if (principal) {
    r.push({
      cle: "type_principal",
      resume: "des collisions : " + libelleCode(principal.champ, principal.code, principal.libelle).toLowerCase(),
      titre: "Véhicule le plus impliqué",
      valeur: pourcent(principal.derniere_annee.part_pct),
      phrase: [
        te(libelleCode(principal.champ, principal.code, principal.libelle)),
        " : véhicule de référence de ",
        ch(pourcent(principal.derniere_annee.part_pct)),
        " des collisions de ",
        ch(String(a.annee)),
        ", et ",
        ch(pourcent(principal.derniere_annee.part_vehicules_pct)),
        " de tous les véhicules impliqués.",
      ],
      source: "par_type_vehicule.derniere_annee",
    });
  }
  const grave = max(types, (x) => x.taux_ksi_pct);
  if (grave) {
    r.push({
      cle: "type_ksi",
      resume: "taux KSI du type de véhicule le plus exposé",
      titre: "Type le plus exposé",
      valeur: pourcent(grave.taux_ksi_pct),
      phrase: [
        te(libelleCode(grave.champ, grave.code, grave.libelle)),
        " : taux KSI le plus élevé, ",
        ch(pourcent(grave.taux_ksi_pct)),
        " des ",
        ch(nombre(grave.collisions)),
        " collisions où ce type est le véhicule de référence (",
        ch(periode(k)),
        ").",
      ],
      source: "par_type_vehicule.taux_ksi_pct",
    });
  }
  if (a.moy_vehicules != null) {
    r.push({
      cle: "moyenne",
      resume: "véhicules par collision",
      titre: "Véhicules par collision",
      valeur: nombre(a.moy_vehicules, 2),
      phrase: [
        ch(nombre(a.moy_vehicules, 2)),
        " véhicules impliqués par collision en moyenne en ",
        ch(String(a.annee)),
        " (",
        ch(nombre(a.vehicules)),
        " au total), jusqu'à ",
        ch(nombre(a.max_vehicules)),
        " dans la plus importante.",
      ],
      source: "derniere_annee.moy_vehicules",
    });
  }
  const tranches = [...k.par_nb_vehicules].sort((x, y) => (y.derniere_annee.part_pct ?? 0) - (x.derniere_annee.part_pct ?? 0));
  if (tranches.length >= 2) {
    r.push({
      cle: "nb_vehicules",
      resume: "des collisions impliquent " + tranches[0].libelle,
      titre: "Collisions à plusieurs",
      valeur: pourcent(tranches[0].derniere_annee.part_pct),
      phrase: [
        ch(pourcent(tranches[0].derniere_annee.part_pct)),
        " des collisions de ",
        ch(String(a.annee)),
        " impliquent ",
        te(tranches[0].libelle),
        ", ",
        ch(pourcent(tranches[1].derniere_annee.part_pct)),
        " ",
        te(tranches[1].libelle),
        ".",
      ],
      source: "par_nb_vehicules.derniere_annee",
    });
  }
  return r;
}

function constatsVictimes(k: KpisUk): Constat[] {
  const a = k.derniere_annee;
  const v = a.variations;
  const r: Constat[] = [];
  r.push({
    cle: "victimes",
    resume: "victimes",
    titre: "Victimes",
    valeur: nombre(a.victimes),
    phrase: [
      ch(nombre(a.victimes)),
      " victimes en ",
      ch(String(a.annee)),
      ...(v?.victimes.ecart_pct != null ? [" (", ch(variation(v.victimes.ecart_pct)), " sur un an)"] : []),
      ...(a.moy_victimes != null ? [", soit ", ch(nombre(a.moy_victimes, 2)), " par collision en moyenne."] : ["."]),
    ],
    source: "derniere_annee.victimes",
  });
  const tranches: KpiAxeTranche[] = k.par_nb_victimes;
  const majoritaire = max(tranches, (x) => x.derniere_annee.part_pct);
  if (majoritaire) {
    r.push({
      cle: "une_victime",
      resume: "des collisions font " + majoritaire.libelle,
      titre: "Collisions à une victime",
      valeur: pourcent(majoritaire.derniere_annee.part_pct),
      phrase: [ch(pourcent(majoritaire.derniere_annee.part_pct)), " des collisions de ", ch(String(a.annee)), " font ", te(majoritaire.libelle), "."],
      source: "par_nb_victimes.derniere_annee",
    });
  }
  const lourde = max(tranches, (x) => x.derniere_annee.taux_ksi_pct);
  const legere = min(tranches, (x) => x.derniere_annee.taux_ksi_pct);
  if (lourde && legere && lourde !== legere) {
    r.push({
      cle: "gravite_victimes",
      resume: "taux KSI des collisions les plus lourdes",
      titre: "Gravité et nombre de victimes",
      valeur: pourcent(lourde.derniere_annee.taux_ksi_pct),
      phrase: [
        "Taux KSI de ",
        ch(pourcent(lourde.derniere_annee.taux_ksi_pct)),
        " quand la collision fait ",
        te(lourde.libelle),
        ", contre ",
        ch(pourcent(legere.derniere_annee.taux_ksi_pct)),
        " pour ",
        te(legere.libelle),
        ".",
      ],
      source: "par_nb_victimes.derniere_annee.taux_ksi_pct",
    });
  }
  r.push({
    cle: "max",
    resume: "victimes dans la collision la plus lourde",
    titre: "Collision la plus lourde",
    valeur: nombre(a.max_victimes),
    phrase: ["La collision la plus lourde de ", ch(String(a.annee)), " compte ", ch(nombre(a.max_victimes)), " victimes."],
    source: "derniere_annee.max_victimes",
  });
  return r;
}

function constatsConducteur(k: KpisUk): Constat[] {
  const a = k.derniere_annee;
  const r: Constat[] = [];
  const tranches = k.par_tranche_age_conducteur.filter(connu);
  const nombreuse = max(tranches, (x) => x.derniere_annee.part_pct);
  if (nombreuse) {
    r.push({
      cle: "age_part",
      resume: "des collisions pour la tranche d’âge la plus présente",
      titre: "Tranche d'âge la plus présente",
      valeur: pourcent(nombreuse.derniere_annee.part_pct),
      phrase: [
        te(nombreuse.libelle),
        " : tranche la plus représentée, ",
        ch(pourcent(nombreuse.derniere_annee.part_pct)),
        " des collisions de ",
        ch(String(a.annee)),
        " (conducteur de référence).",
      ],
      source: "par_tranche_age_conducteur.derniere_annee",
    });
  }
  const exposee = max(tranches, (x) => x.derniere_annee.taux_ksi_pct);
  const moins = min(tranches, (x) => x.derniere_annee.taux_ksi_pct);
  if (exposee && moins && exposee !== moins) {
    r.push({
      cle: "age_ksi",
      resume: "taux KSI de la tranche d’âge la plus exposée",
      titre: "Tranche d'âge la plus grave",
      valeur: pourcent(exposee.derniere_annee.taux_ksi_pct),
      phrase: [
        te(exposee.libelle),
        " : taux KSI le plus élevé, ",
        ch(pourcent(exposee.derniere_annee.taux_ksi_pct)),
        ", contre ",
        ch(pourcent(moins.derniere_annee.taux_ksi_pct)),
        " pour les ",
        te(moins.libelle),
        ".",
      ],
      source: "par_tranche_age_conducteur.derniere_annee.taux_ksi_pct",
    });
  }
  const jeunes = k.par_tranche_age_conducteur.find((x) => x.code === "16-24");
  if (a.taux_ksi_jeunes_pct != null && jeunes) {
    const cible = k.cibles.taux_ksi_jeunes_pct;
    r.push({
      cle: "jeunes",
      resume: "taux KSI des jeunes conducteurs",
      titre: "Jeunes conducteurs",
      valeur: pourcent(a.taux_ksi_jeunes_pct),
      phrase: [
        "Taux KSI des ",
        te(jeunes.libelle),
        " : ",
        ch(pourcent(a.taux_ksi_jeunes_pct)),
        " en ",
        ch(String(a.annee)),
        " sur ",
        ch(nombre(a.collisions_jeunes_conducteurs)),
        " collisions",
        ...(cible != null ? [", pour un objectif de ", ch(pourcent(cible)), " fixé par le rapport."] : ["."]),
      ],
      source: "derniere_annee.taux_ksi_jeunes_pct · cibles",
    });
  }
  const sexes: KpiAxeCode[] = k.par_sexe_conducteur.filter(connu);
  if (sexes.length >= 2) {
    const [s1, s2] = [...sexes].sort((x, y) => (y.derniere_annee.part_pct ?? 0) - (x.derniere_annee.part_pct ?? 0));
    r.push({
      cle: "sexe",
      resume: "des collisions : " + libelleCode(s2.champ, s2.code, s2.libelle).toLowerCase(),
      titre: "Sexe du conducteur",
      valeur: pourcent(s2.derniere_annee.part_pct),
      phrase: [
        te(libelleCode(s1.champ, s1.code, s1.libelle)),
        " : ",
        ch(pourcent(s1.derniere_annee.part_pct)),
        " des collisions, taux KSI ",
        ch(pourcent(s1.derniere_annee.taux_ksi_pct)),
        " ; ",
        te(libelleCode(s2.champ, s2.code, s2.libelle)),
        " : ",
        ch(pourcent(s2.derniere_annee.part_pct)),
        ", taux KSI ",
        ch(pourcent(s2.derniere_annee.taux_ksi_pct)),
        " (",
        ch(String(a.annee)),
        ").",
      ],
      source: "par_sexe_conducteur.derniere_annee",
    });
  }
  return r;
}

/** 3 à 4 constats calculés pour une page du rapport. */
export function constatsPage(slug: string, k: KpisUk): Constat[] {
  const fabriques: Record<SlugTableau, (k: KpisUk) => Constat[]> = {
    home: constatsHome,
    collision: constatsCollision,
    vehicule: constatsVehicule,
    victimes: constatsVictimes,
    conducteur: constatsConducteur,
  };
  return (fabriques[slug as SlugTableau]?.(k) ?? []).slice(0, 4);
}

// ---------------------------------------------------------------------------
// Écart avec le rapport Power BI
// ---------------------------------------------------------------------------

export interface LigneComparaison {
  libelle: string;
  site: string;
  rapport: string;
}

export interface Comparaison {
  /** Année comparée (dernière année, présente dans les deux sources). */
  annee: number;
  tableFaits: string;
  lignesFaits: string;
  periodeRapport: string;
  lignes: LigneComparaison[];
}

type Champ = keyof MesuresRapport;

const MESURES: Record<SlugTableau, [Champ, string, (v: number | null) => string][]> = {
  home: [
    ["collisions", "Collisions", (v) => nombre(v)],
    ["ksi", "Collisions KSI", (v) => nombre(v)],
    ["taux_ksi_pct", "Taux KSI", (v) => pourcent(v)],
  ],
  collision: [
    ["collisions", "Collisions", (v) => nombre(v)],
    ["ksi", "Collisions KSI", (v) => nombre(v)],
    ["taux_ksi_pct", "Taux KSI", (v) => pourcent(v)],
  ],
  vehicule: [
    ["vehicules", "Véhicules", (v) => nombre(v)],
    ["moy_vehicules", "Moyenne par collision", (v) => nombre(v, 2)],
    ["max_vehicules", "Maximum par collision", (v) => nombre(v)],
  ],
  victimes: [
    ["victimes", "Victimes", (v) => nombre(v)],
    ["moy_victimes", "Moyenne par collision", (v) => nombre(v, 2)],
    ["max_victimes", "Maximum par collision", (v) => nombre(v)],
  ],
  conducteur: [
    ["part_conductrices_pct", "Part des conductrices", (v) => pourcent(v)],
    ["taux_ksi_jeunes_pct", "Taux KSI des jeunes", (v) => pourcent(v)],
    ["collisions", "Collisions", (v) => nombre(v)],
  ],
};

/** Chiffres du site et du rapport Power BI côte à côte, pour la dernière année commune. */
export function comparaisonRapport(slug: string, k: KpisUk): Comparaison | null {
  const r = k.rapport_power_bi;
  const mesures = MESURES[slug as SlugTableau];
  if (!r || !mesures) return null;
  const annee = k.derniere_annee.annee;
  const cote = r.annees.find((x) => x.annee === annee);
  if (!cote) return null;
  return {
    annee,
    tableFaits: r.table_faits,
    lignesFaits: nombre(r.lignes_faits),
    periodeRapport: `${r.periode.debut.slice(0, 4)}–${r.periode.fin.slice(0, 4)}`,
    lignes: mesures.map(([champ, libelle, f]) => ({
      libelle,
      site: f(k.derniere_annee[champ]),
      rapport: f(cote[champ]),
    })),
  };
}
