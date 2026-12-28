import { test, expect, type Locator, type Page } from "@playwright/test";
import { comparaisonRapport, constatsPage, type Constat, type SlugTableau } from "@/lib/constats";
import { constatsTrafic } from "@/lib/constats-trafic";
import { nombre } from "@/lib/format";
import { pagesPowerBi } from "@/config/powerbi";
import { ANCRE_VUE_ENSEMBLE, CHEMIN_CARTE_UK, CHEMIN_CLUSTERS, THEMES, cheminClusters, type Theme } from "@/config/themes";
import type { KpisUk } from "@/types/kpis";
import type { ChicagoPoints, MetroSurfaceFichier, UkCells } from "@/types/trois-d";

/** Pages de thème : même structure partout, chiffres recalculés depuis les JSON, visualisations, clusters et navigation. */

const ANCIENNES_ADRESSES = 'a[href^="/explorer"], a[href^="/predire"]';
/** Thèmes qui ont une page dans le rapport Power BI. */
const avecTableau = THEMES.flatMap((t) => (t.tableau ? [{ theme: t, tableau: t.tableau }] : []));
const COLLISIONS = THEMES.find((t) => t.slug === "collisions")!;

// Plusieurs pages par test : marge pour une machine chargée (WebGL logiciel).
test.describe.configure({ timeout: 150_000 });

// Le vrai rapport dépend de Microsoft (connexion, réseau) : les tests utilisent une page de remplacement.
test.beforeEach(async ({ page }) => {
  await page.route("https://app.powerbi.com/**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "text/html",
      body: '<!doctype html><html lang="fr"><title>Rapport de test</title><main><h1>Rapport de test</h1></main></html>',
    }),
  );
});

/** Erreurs d'hydratation : message complet en développement, code numéroté dans le React de production. */
function suivreHydratation(page: Page): string[] {
  const erreurs: string[] = [];
  const garder = (t: string) => /hydrat|Minified React error #(418|419|421|422|423|425)\b/i.test(t) && erreurs.push(t);
  page.on("console", (m) => m.type() === "error" && garder(m.text()));
  page.on("pageerror", (e) => garder(e.message));
  return erreurs;
}

/** Les cinq parties de la page, dans l'ordre du document et à l'écran. */
async function verifierStructure(page: Page, theme: Theme, visuel: string) {
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText(theme.titre);
  await expect(page.locator("main header").getByText(theme.intro, { exact: true })).toBeVisible();
  await expect(page.locator(visuel)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Ce qu’il faut retenir" })).toBeVisible();

  // Prédiction : toutes les questions du thème, et seulement elles ; l'une est ouverte sur la page même.
  const questions = page.locator("#questions").getByRole("navigation", { name: "Questions du thème" }).locator("a[data-question]");
  await expect(questions).toHaveCount(theme.questions.length);
  const ids = await questions.evaluateAll((liens) => liens.map((a) => a.getAttribute("data-question")));
  expect([...ids].sort()).toEqual([...theme.questions].sort());
  const ouverte = page.locator("#questions #predire[data-question-ouverte]");
  expect(theme.questions).toContain(await ouverte.getAttribute("data-question-ouverte"));
  await expect(ouverte.locator("#titre-question")).toBeVisible();

  const ordre = ["h1", visuel, "#titre-retenir", "#questions", "#predire", "#clusters"];
  const mesure = await page.evaluate((selecteurs) => {
    const blocs = selecteurs.map((s) => document.querySelector(s)!);
    return {
      document: blocs.slice(1).map((b, i) => Boolean(blocs[i].compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)),
      hauts: blocs.map((b) => b.getBoundingClientRect().top),
    };
  }, ordre);
  expect(mesure.document, "ordre du document").toEqual(ordre.slice(1).map(() => true));
  expect(mesure.hauts, "ordre à l’écran").toEqual([...mesure.hauts].sort((a, b) => a - b));
  await verifierLargeur(page);
}

/** Pas de débordement horizontal : sur téléphone, il pousse aussi le bouton du menu hors de l'écran. */
async function verifierLargeur(page: Page) {
  const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(debordement, `débordement horizontal de ${new URL(page.url()).pathname}, en px`).toBeLessThanOrEqual(0);
}

/** Le visuel occupe toute la largeur utile du `.conteneur` qui le porte. */
async function verifierPleineLargeur(bloc: Locator) {
  const { visuel, utile } = await bloc.evaluate((el) => {
    const conteneur = el.closest(".conteneur")!;
    const s = getComputedStyle(conteneur);
    return { visuel: el.getBoundingClientRect().width, utile: conteneur.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) };
  });
  expect(utile).toBeGreaterThan(0);
  expect(Math.abs(visuel - utile), `${visuel} px pour ${utile} px utiles`).toBeLessThanOrEqual(1);
}

/** 3 ou 4 constats, identiques au calcul sur les JSON : valeur, phrase complète et chaque chiffre en police mono. */
async function verifierConstats(page: Page, constats: Constat[]) {
  expect(constats.length).toBeGreaterThanOrEqual(3);
  expect(constats.length).toBeLessThanOrEqual(4);
  await expect(page.locator("[data-constat]")).toHaveCount(constats.length);
  for (const c of constats) {
    const item = page.locator(`[data-constat="${c.cle}"]`);
    await expect(item, c.cle).toContainText(c.titre);
    await expect(item.locator(".retenir-valeur"), c.cle).toHaveText(c.valeur);
    const texte = c.phrase.map((m) => (typeof m === "string" ? m : "chiffre" in m ? m.chiffre : m.terme)).join("");
    await expect(item.locator("p"), c.cle).toHaveText(texte);
    const chiffres = c.phrase.flatMap((m) => (typeof m === "object" && "chiffre" in m ? [m.chiffre] : []));
    await expect(item.locator("p .chiffre"), c.cle).toHaveText(chiffres);
    for (const x of await item.locator("p .chiffre").all()) await expect(x).toBeVisible();
    await expect(item.locator(".retenir-source"), c.cle).toContainText(c.source);
  }
}

/** Volet replié « Pourquoi les chiffres diffèrent du rapport » : chiffres du site et du rapport côte à côte. */
async function verifierEcart(portee: Locator, tableau: SlugTableau, kpis: KpisUk) {
  const ecart = comparaisonRapport(tableau, kpis);
  expect(ecart, tableau).not.toBeNull();
  const volet = portee.getByTestId("ecart-rapport");
  await expect(volet.getByRole("table")).toBeHidden();
  await volet.getByText("Pourquoi les chiffres diffèrent du rapport", { exact: true }).click();
  const table = volet.getByRole("table", { name: `Comparaison des mesures du site et du rapport Power BI pour ${ecart!.annee}` });
  await expect(table).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveText([String(ecart!.annee), "Site · DfT", "Rapport · DW"]);
  await expect(table.getByRole("rowheader")).toHaveText(ecart!.lignes.map((l) => l.libelle));
  await expect(table.getByRole("cell")).toHaveText(ecart!.lignes.flatMap((l) => [l.site, l.rapport]));
  for (const t of [ecart!.tableFaits, ecart!.lignesFaits, ecart!.periodeRapport]) await expect(volet).toContainText(t);
}

/** Entrée du menu marquée « page actuelle ». Sous 1024 px, le menu s'ouvre d'abord avec son bouton. */
async function verifierThemeActif(page: Page, theme: Theme) {
  const barre = page.getByRole("navigation", { name: "Navigation principale" });
  const bouton = barre.getByRole("button", { name: "Ouvrir le menu" });
  const replie = await bouton.isVisible();
  if (replie) await bouton.click();
  const menu = replie ? page.getByRole("navigation", { name: "Menu", exact: true }) : barre;
  const actif = menu.locator('[aria-current="page"]');
  await expect(actif).toHaveText(theme.titre);
  await expect(menu.getByRole("link").filter({ has: page.locator('[aria-current="page"]') })).toHaveAttribute("href", theme.href);
  if (replie) await page.keyboard.press("Escape");
}

/* ------------------------------------------------------------------ pages à tableau de bord */

test("Chaque page disponible du rapport Power BI a sa place : l'accueil ou un thème", () => {
  const places = ["home", ...avecTableau.map((t) => t.tableau)];
  expect(
    pagesPowerBi
      .filter((p) => p.disponible)
      .map((p) => p.slug)
      .sort(),
  ).toEqual(places.sort());
  expect(avecTableau).toHaveLength(4);
});

for (const { theme, tableau } of avecTableau) {
  test(`${theme.titre} : structure, constats calculés et sourcés @mobile`, async ({ page, request }) => {
    const kpis = (await (await request.get("/data/kpis_uk.json")).json()) as KpisUk;
    await page.emulateMedia({ reducedMotion: "reduce" });
    const reponse = await page.goto(theme.href);
    expect(reponse?.status()).toBe(200);
    const visuel = `[data-tableau="${tableau}"]`;
    await verifierStructure(page, theme, visuel);
    await expect(page.locator("[data-tableau]")).toHaveCount(1);
    const rapport = page.locator(visuel).getByRole("region", { name: "Rapport Power BI · " + pagesPowerBi.find((p) => p.slug === tableau)!.titre });
    await expect(rapport).toBeVisible();
    await verifierPleineLargeur(rapport);

    await verifierConstats(page, constatsPage(tableau, kpis));
    await expect(page.getByRole("link", { name: "Données sources" })).toHaveAttribute("href", "/data/kpis_uk.json");
    await verifierEcart(page.locator("main"), tableau, kpis);
    // Aucun chemin de document interne
    await expect(page.locator("main")).not.toContainText("docs/");
  });
}

test("Accueil : le tableau de bord « Vue d'ensemble », ses chiffres à retenir et son écart avec le rapport @mobile", async ({ page, request }) => {
  const kpis = (await (await request.get("/data/kpis_uk.json")).json()) as KpisUk;
  const home = pagesPowerBi.find((p) => p.slug === "home")!;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const bloc = page.locator(`#${ANCRE_VUE_ENSEMBLE}`);
  await expect(bloc.getByRole("heading", { name: home.titre, exact: true })).toBeVisible();
  await expect(bloc.getByText(home.description, { exact: true })).toBeVisible();
  await expect(page.locator("[data-tableau]")).toHaveCount(1);
  const rapport = bloc.locator('[data-tableau="home"]').getByRole("region", { name: "Rapport Power BI · " + home.titre });
  await expect(rapport).toBeVisible();
  await verifierPleineLargeur(rapport);
  // Comme sur les pages de thème : 3 ou 4 chiffres calculés et sourcés sous le tableau de bord.
  await verifierConstats(page, constatsPage("home", kpis));
  await expect(bloc.getByRole("heading", { name: "Ce qu’il faut retenir" })).toBeVisible();
  await expect(bloc.getByRole("link", { name: "Données sources" })).toHaveAttribute("href", "/data/kpis_uk.json");
  await verifierEcart(bloc, "home", kpis);
  await expect(page.locator("main")).not.toContainText("docs/");
});

test("Tableau de bord : prévisualisation des modes par ?apercu=", async ({ page }) => {
  await page.goto("/collisions?apercu=attente");
  await expect(page.getByRole("heading", { name: "Signal en cours d’acquisition" })).toBeVisible();
  await expect(page.getByText("Aperçu", { exact: true })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);

  for (const mode of ["public", "secure"]) {
    await page.goto("/collisions?apercu=" + mode);
    const src = (await page.locator("iframe").getAttribute("src")) ?? "";
    expect(src.startsWith("/powerbi/_apercu.html") || src.startsWith("https://app.powerbi.com/"), src).toBe(true);
    await expect(page.getByRole("button", { name: "Plein écran" })).toBeVisible();
    await expect(page.getByRole("link", { name: /nouvel onglet/ })).toHaveAttribute("href", src);
  }

  await page.goto("/collisions?apercu=images");
  await expect(page.getByRole("heading", { name: "Capture en attente" }).or(page.getByRole("button", { name: /Agrandir la figure/ }))).toBeVisible();

  // Une valeur inconnue (ou une URL) n'est jamais chargée : retour au mode de l'environnement
  await page.goto("/collisions?apercu=" + encodeURIComponent("https://exemple.invalid/rapport"));
  await expect(page.locator('[data-tableau="collision"]')).toBeVisible();
  for (const f of await page.locator("iframe").all()) expect(await f.getAttribute("src")).not.toContain("exemple.invalid");
  await expect(page.getByText("Aperçu", { exact: true })).toHaveCount(0);
});

test("404 sur un thème, un cluster ou une page du rapport inconnus", async ({ page }) => {
  // Les deux dernières n'ont jamais existé : elles ne doivent pas être redirigées comme les vraies anciennes adresses.
  for (const chemin of ["/inconnu", "/clusters/inconnu", "/explorer/tableaux-de-bord/inconnue", "/explorer/tableaux-de-bord/chicago"]) {
    const r = await page.goto(chemin);
    expect(r?.status(), chemin).toBe(404);
  }
});

/* ------------------------------------------------------------------ trafic et villes */

const TRAFIC = THEMES.find((t) => t.slug === "trafic-et-villes")!;

test("Trafic et villes : structure, constats calculés et sourcés @mobile", async ({ page, request }) => {
  const chicago = (await (await request.get("/data/3d/chicago_points.json")).json()) as ChicagoPoints;
  const metro = (await (await request.get("/data/3d/metro_surface.json")).json()) as MetroSurfaceFichier;
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reponse = await page.goto(TRAFIC.href);
  expect(reponse?.status()).toBe(200);
  await verifierStructure(page, TRAFIC, '[data-vue="chicago"]');
  // Pas de page Power BI pour ce thème
  await expect(page.locator("[data-tableau]")).toHaveCount(0);
  await verifierPleineLargeur(page.locator('[data-vue="chicago"]').getByRole("region", { name: "Carte", exact: true }));

  await verifierConstats(page, constatsTrafic(chicago.meta, metro));
  await expect(page.getByRole("link", { name: "Données sources · Chicago" })).toHaveAttribute("href", "/data/3d/chicago_points.json");
  await expect(page.getByRole("link", { name: "Données sources · I-94" })).toHaveAttribute("href", "/data/3d/metro_surface.json");
  await expect(page.locator("main")).not.toContainText("docs/");
});

test("Trafic et villes : une seule vue à la fois, l'adresse suit @mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const onglets = page.getByRole("tablist", { name: "Visualisation affichée" });
  const ongletChicago = onglets.getByRole("tab", { name: "Chicago", exact: true });
  const ongletMetro = onglets.getByRole("tab", { name: "Autoroute I-94", exact: true });
  const matrice = page.getByRole("table", { name: /Matrice de confusion/ });
  const pointes = page.getByRole("heading", { name: "Heures de pointe" });
  const vueChicago = async () => {
    await expect(ongletChicago).toHaveAttribute("aria-selected", "true");
    await expect(ongletMetro).toHaveAttribute("aria-selected", "false");
    await expect(matrice).toBeVisible();
    await expect(page.locator('[data-vue="chicago"]')).toBeVisible();
    await expect(page.locator('[data-vue="metro"]')).toBeHidden();
    await expect(page.locator('[data-vue="metro"]')).toBeEmpty();
  };
  const vueMetro = async () => {
    await expect(ongletMetro).toHaveAttribute("aria-selected", "true");
    await expect(ongletChicago).toHaveAttribute("aria-selected", "false");
    await expect(pointes).toBeVisible();
    await expect(page.locator('[data-vue="metro"]')).toBeVisible();
    await expect(page.locator('[data-vue="chicago"]')).toBeHidden();
    await expect(page.locator('[data-vue="chicago"]')).toBeEmpty();
  };
  const vue = () => new URL(page.url()).searchParams.get("vue");

  await page.goto(TRAFIC.href);
  await expect(onglets.getByRole("tab")).toHaveCount(2);
  await vueChicago();
  await ongletMetro.click();
  await vueMetro();
  expect(vue()).toBe("metro");
  await ongletChicago.click();
  await vueChicago();
  expect(vue()).toBe("chicago");

  // Au clavier : la flèche déplace le focus, Entrée ouvre la vue (les scènes sont lourdes)
  await page.keyboard.press("ArrowRight");
  await expect(ongletMetro).toBeFocused();
  await vueChicago();
  await page.keyboard.press("Enter");
  await vueMetro();

  // Lien direct, conservé au rechargement ; la vue choisie reste ouverte quand on change de question, et inversement
  await page.goto(TRAFIC.href + "?vue=metro&question=chicago_regression");
  await vueMetro();
  for (const a of await page.locator("a[data-question]").all()) expect(await a.getAttribute("href")).toContain("vue=metro");
  await ongletChicago.click();
  await vueChicago();
  expect(new URL(page.url()).searchParams.get("question")).toBe("chicago_regression");
  await expect(page.locator("#predire")).toHaveAttribute("data-question-ouverte", "chicago_regression");

  // Valeur inconnue : la première vue
  await page.goto(TRAFIC.href + "?vue=inconnue");
  await vueChicago();
});

test("Chicago : bascule Réalité / Prédiction / Erreurs et matrice", async ({ page, request }) => {
  const c = (await (await request.get("/data/3d/chicago_points.json")).json()) as ChicagoPoints;
  const mp = c.meta.matrice_confusion_points;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(TRAFIC.href + "?vue=chicago");
  const matrice = page.getByRole("table", { name: /Matrice de confusion/ });
  for (const v of Object.values(c.meta.matrice_confusion)) await expect(matrice).toContainText(nombre(v));
  const couches = page.getByRole("group", { name: "Couche affichée" });
  await expect(couches.getByRole("button", { name: "Réalité" })).toHaveAttribute("aria-pressed", "true");
  await couches.getByRole("button", { name: "Prédiction" }).click();
  await expect(couches.getByRole("button", { name: "Prédiction" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Prédit avec blessé", { exact: true }).locator("..")).toContainText(nombre(mp.vp + mp.fp));
  await page.getByRole("button", { name: "Erreurs du modèle" }).click();
  await expect(page.getByRole("button", { name: "Erreurs du modèle" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Faux positifs \(alerte/).locator("..")).toContainText(nombre(mp.fp));
});

test("Metro : météo, heures de pointe et rendu sans erreur d'hydratation", async ({ page, request }) => {
  const metro = (await (await request.get("/data/3d/metro_surface.json")).json()) as MetroSurfaceFichier;
  const erreurs = suivreHydratation(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(TRAFIC.href + "?vue=metro");
  await page.getByLabel("Conditions météo").selectOption("Rain");
  await expect(page.locator('[data-vue="metro"] dl')).toContainText(nombre(metro.par_meteo.Rain.n_observations));
  await expect(page.getByRole("heading", { name: "Heures de pointe" })).toBeVisible();
  await expect(page.getByRole("region", { name: /Tableau du volume moyen/ })).toBeVisible();
  // Les <title> du repli SVG (jours, heures, volumes) et toute la page sont identiques serveur / client
  expect(erreurs).toEqual([]);
});

/* ------------------------------------------------------------------ carte et clusters */

test("Carte UK : le compte-tours change l'année et ses chiffres", async ({ page, request }) => {
  const uk = (await (await request.get("/data/3d/uk_cells.json")).json()) as UkCells;
  const totaux = uk.meta.totaux_par_annee;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(CHEMIN_CARTE_UK);
  const curseur = page.getByRole("slider", { name: "Année affichée" });
  const lecture = page.locator(".compte-tours-lecture");
  await expect(lecture).toContainText(String(totaux.at(-1)!.annee));
  await expect(lecture).toContainText(nombre(totaux.at(-1)!.collisions));
  await curseur.focus();
  await page.keyboard.press("Home");
  await expect(curseur).toHaveValue("0");
  await expect(lecture).toContainText(String(totaux[0].annee));
  await expect(lecture).toContainText(nombre(totaux[0].collisions));
  await expect(lecture).toContainText(nombre(totaux[0].ksi));
  await expect(page.getByRole("link", { name: "CARTO" })).toBeVisible();
  // Sous-page du thème Collisions : retour par le fil d'Ariane
  await expect(page.getByRole("navigation", { name: "Fil d'Ariane" }).getByRole("link", { name: COLLISIONS.titre })).toHaveAttribute("href", COLLISIONS.href);
});

test("Clustering et sélection de groupe @mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(cheminClusters("collision"));
  await page.getByRole("button", { name: "DBSCAN", exact: true }).click();
  const select = page.getByLabel("Isoler un groupe");
  await select.selectOption({ index: 1 });
  await expect(select).not.toHaveValue("");
  await expect(page.getByRole("button", { name: "DBSCAN", exact: true })).toHaveAttribute("aria-pressed", "true");
});

for (const t of THEMES) {
  const clusters = t.clusters.map((c) => cheminClusters(c.dataset));
  const sousPages = t.slug === "collisions" ? [CHEMIN_CARTE_UK, ...clusters] : clusters;

  test(`${t.titre} : la page mène à ses clusters, et chaque cluster y ramène @mobile`, async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(t.href);
    const bloc = page.locator("#clusters");
    await expect(bloc.getByRole("link")).toHaveCount(sousPages.length);
    expect(await bloc.getByRole("link").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(sousPages);
    for (const c of t.clusters) await expect(bloc.getByRole("link", { name: c.label })).toHaveAttribute("href", cheminClusters(c.dataset));
    for (const chemin of sousPages) expect((await request.get(chemin, { maxRedirects: 0 })).status(), chemin).toBe(200);

    for (const chemin of clusters) {
      await page.goto(chemin);
      const suite = page.getByRole("navigation", { name: "Poursuivre" });
      await expect(suite.getByRole("link", { name: `Thème ${t.titre}` }), chemin).toHaveAttribute("href", t.href);
      await expect(suite.getByRole("link", { name: "Tous les clusters" })).toHaveAttribute("href", CHEMIN_CLUSTERS);
      await expect(page.getByRole("navigation", { name: "Fil d'Ariane" }).getByRole("link", { name: t.titre })).toHaveAttribute("href", t.href);
    }
  });

  test(`${t.titre} : thème actif dans le menu, aucune ancienne adresse ni débordement, sous-pages comprises @mobile`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const chemin of [t.href, ...sousPages]) {
      await page.goto(chemin);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(ANCIENNES_ADRESSES), chemin).toHaveCount(0);
      await verifierLargeur(page);
      await verifierThemeActif(page, t);
    }
  });
}

test("Liste des clusters : tous les jeux de données des thèmes @mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(CHEMIN_CLUSTERS);
  for (const t of THEMES) for (const c of t.clusters) await expect(page.locator(`main a[href="${cheminClusters(c.dataset)}"]`)).toBeVisible();
  await expect(page.locator(ANCIENNES_ADRESSES)).toHaveCount(0);
  await verifierLargeur(page);
});
