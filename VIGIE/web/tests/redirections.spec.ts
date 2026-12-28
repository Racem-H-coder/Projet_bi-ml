import { expect, test } from "@playwright/test";
import { cheminModele, IDS_MODELES } from "../src/config/questions";
import { adresseActuelle, cheminQuestion, REDIRECTIONS, themeDeModele, THEMES } from "../src/config/themes";

/**
 * Anciennes adresses (`/explorer/…`, `/predire/…`) : traduites par `adresseActuelle` (liens du copilote, dont l'API garde
 * l'ancien contrat d'URL) et redirigées en 308 par `next.config.ts`. Les deux doivent mener au même endroit.
 */

const BASE = "http://localhost";
/** Chemin, paramètres triés et ancre : deux adresses équivalentes ont la même forme. */
function forme(adresse: string) {
  const u = new URL(adresse, BASE);
  return { chemin: u.pathname, parametres: [...u.searchParams].map(([k, v]) => `${k}=${v}`).sort(), ancre: u.hash };
}

/* ------------------------------------------------------------------ (a) adresseActuelle */

/** Toutes les formes de liens produites par `api/app/copilote/outils.py` et `demo.py`, écrites en toutes lettres. */
const CAS: [ancienne: string, actuelle: string][] = [
  // PAGES_FIXES
  ["/explorer", "/#themes"],
  ["/explorer/tableaux-de-bord", "/#themes"],
  ["/explorer/carte-uk", "/collisions/carte"],
  ["/explorer/chicago", "/trafic-et-villes?vue=chicago"],
  ["/explorer/metro", "/trafic-et-villes?vue=metro"],
  ["/explorer/clusters", "/clusters"],
  ["/predire", "/#themes"],
  // PAGES_POWER_BI (« home » est aussi le lien de la carte des indicateurs)
  ["/explorer/tableaux-de-bord/home", "/#vue-d-ensemble"],
  ["/explorer/tableaux-de-bord/collision", "/collisions"],
  ["/explorer/tableaux-de-bord/vehicule", "/vehicules"],
  ["/explorer/tableaux-de-bord/victimes", "/victimes"],
  ["/explorer/tableaux-de-bord/conducteur", "/conducteurs"],
  // Clusters, avec et sans algorithme
  ...["collision", "casualty", "driver", "vehicle", "chicago", "metro"].flatMap((d): [string, string][] => [
    [`/explorer/clusters/${d}`, `/clusters/${d}`],
    ...["kmeans", "dbscan", "gmm"].map((a): [string, string] => [`/explorer/clusters/${d}?algo=${a}`, `/clusters/${d}?algo=${a}`]),
  ]),
  // Catalogue et fiches des modèles (sans entrées)
  ["/predire/collision/regression", "/collisions?question=collision_regression#predire"],
  ["/predire/collision/classification", "/collisions?question=collision_classification#predire"],
  ["/predire/vehicle/classification", "/vehicules?question=vehicle_classification#predire"],
  ["/predire/vehicle/regression", "/vehicules?question=vehicle_regression#predire"],
  ["/predire/driver/classification", "/conducteurs?question=driver_classification#predire"],
  ["/predire/driver/regression", "/conducteurs?question=driver_regression#predire"],
  ["/predire/casualty/classification", "/victimes?question=casualty_classification#predire"],
  ["/predire/casualty/regression", "/victimes?question=casualty_regression#predire"],
  ["/predire/france/classification", "/victimes?question=france_classification#predire"],
  ["/predire/metro/regression", "/trafic-et-villes?question=metro_regression#predire"],
  ["/predire/metro/classification", "/trafic-et-villes?question=metro_classification#predire"],
  ["/predire/chicago/classification", "/trafic-et-villes?question=chicago_classification#predire"],
  ["/predire/chicago/regression", "/trafic-et-villes?question=chicago_regression#predire"],
  // Prédictions et comparaisons (entrées encodées par `urlencode`)
  ["/predire/collision/regression?day_of_week=6&hour=17&month=10", "/collisions?question=collision_regression&day_of_week=6&hour=17&month=10#predire"],
  ["/predire/metro/regression?hour=8&weekday=0&weather_main=Snow", "/trafic-et-villes?question=metro_regression&hour=8&weekday=0&weather_main=Snow#predire"],
  ["/predire/metro/regression?hour=8&weekday=0", "/trafic-et-villes?question=metro_regression&hour=8&weekday=0#predire"],
  [
    "/predire/collision/classification?light_conditions=4&weather_conditions=2&road_surface_conditions=2&speed_limit=60",
    "/collisions?question=collision_classification&light_conditions=4&weather_conditions=2&road_surface_conditions=2&speed_limit=60#predire",
  ],
  ["/predire/chicago/classification?first_crash_type=REAR+END", "/trafic-et-villes?question=chicago_classification&first_crash_type=REAR+END#predire"],
  ["/predire/france/classification?vehicule=V%C3%A9lo+%26+EDP", "/victimes?question=france_classification&vehicule=V%C3%A9lo+%26+EDP#predire"],
  // Barre oblique finale
  ["/explorer/metro/", "/trafic-et-villes?vue=metro"],
];

const INCHANGEES = [
  "/",
  "/#themes",
  "/methodologie",
  "/copilote?q=bilan",
  "/collisions",
  "/collisions/carte",
  "/clusters/chicago?algo=gmm",
  "/collisions?question=collision_regression&hour=8#predire",
  "https://exemple.org/predire",
  "//exemple.org/explorer",
  "#tour-1",
  "/explorer/tableaux-de-bord/inconnue",
  "/predire/lune/regression",
  "/predire/collision",
  "/admin",
];

test("adresseActuelle : chaque lien de l’API mène à son adresse actuelle", () => {
  for (const [ancienne, actuelle] of CAS) {
    expect(forme(adresseActuelle(ancienne)), ancienne).toEqual(forme(actuelle));
    // Traduire deux fois ne change rien : l'adresse obtenue est bien une adresse actuelle.
    expect(adresseActuelle(adresseActuelle(ancienne)), ancienne).toBe(adresseActuelle(ancienne));
  }
});

test("adresseActuelle : une adresse actuelle, externe ou inconnue est rendue telle quelle", () => {
  for (const lien of INCHANGEES) expect(adresseActuelle(lien)).toBe(lien);
});

/* ------------------------------------------------------------------ (b) redirections du serveur */

const DATASETS = THEMES.flatMap((t) => t.clusters.map((c) => c.dataset));
const ANCIENNES = REDIRECTIONS.flatMap(({ source }) => (source.includes(":dataset") ? DATASETS.map((d) => source.replace(":dataset", d)) : [source]));

test("chaque ancienne adresse est redirigée en 308 vers son adresse actuelle, paramètres conservés", async ({ request }) => {
  test.setTimeout(120_000);
  // Toute adresse de la table (a) sans paramètres a sa redirection, et réciproquement.
  const sansParametres = CAS.map(([a]) => a).filter((a) => !a.includes("?") && !a.endsWith("/"));
  expect([...ANCIENNES].sort()).toEqual([...sansParametres].sort());

  for (const ancienne of ANCIENNES) {
    for (const lien of [ancienne, `${ancienne}?hour=8&essai=a+b%26c`]) {
      const r = await request.get(lien, { maxRedirects: 0 });
      expect(r.status(), lien).toBe(308);
      expect(forme(r.headers()["location"]), lien).toEqual(forme(adresseActuelle(lien)));
    }
  }
});

test("les liens pré-remplis du copilote sont redirigés avec toutes leurs entrées", async ({ request }) => {
  for (const [ancienne, actuelle] of CAS.filter(([a]) => a.includes("?"))) {
    const r = await request.get(ancienne, { maxRedirects: 0 });
    expect(r.status(), ancienne).toBe(308);
    expect(forme(r.headers()["location"]), ancienne).toEqual(forme(actuelle));
  }
});

/* ------------------------------------------------------------------ (c) adresses inconnues */

test("une ancienne adresse inconnue répond 404", async ({ request }) => {
  const r = await request.get("/explorer/tableaux-de-bord/inconnue", { maxRedirects: 0 });
  expect(r.status()).toBe(404);
});

/* ------------------------------------------------------------------ (d) cohérence thèmes / modèles */

test("chaque modèle appartient à un thème et un seul, et s’ouvre sur la page de ce thème", () => {
  expect(THEMES.flatMap((t) => t.questions).sort()).toEqual([...IDS_MODELES].sort());
  for (const id of IDS_MODELES) {
    const themes = THEMES.filter((t) => t.questions.includes(id));
    expect(themes, id).toHaveLength(1);
    expect(themeDeModele(id)).toBe(themes[0]);
    expect(cheminModele(id).startsWith(`${themes[0].href}?`), id).toBe(true);
    expect(forme(cheminQuestion(id, { hour: "8" })), id).toEqual({ chemin: themes[0].href, parametres: ["hour=8", `question=${id}`], ancre: "#predire" });
  }
});
