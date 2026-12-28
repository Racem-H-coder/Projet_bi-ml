import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { IDS_MODELES, MOYENNE_HORAIRE_2024, QUESTIONS, cheminModele } from "../src/config/questions";
import { THEMES, cheminQuestion, themeDeModele } from "../src/config/themes";
import type { FicheModele, IdModele } from "../src/types/modeles";
import { modificationsApplicables, prereglagesDe, valeurConforme } from "../src/components/predire/prereglages";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
// L'API calcule aussi les facteurs locaux (permutation) : sous charge, une prédiction peut prendre plusieurs secondes.
test.describe.configure({ timeout: 90_000 });

async function fiche(request: APIRequestContext, id: string): Promise<FicheModele> {
  const r = await request.get(`${api}/models/${id}`);
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { card: FicheModele }).card;
}

/** Appel direct de l'API avec les valeurs par défaut de la fiche, complétées par `entrees`. */
async function predictionDirecte(request: APIRequestContext, id: IdModele, entrees: Record<string, string | number> = {}) {
  const card = await fiche(request, id);
  const inputs = { ...Object.fromEntries(card.inputs.map((c) => [c.name, c.default])), ...entrees };
  const r = await request.post(`${api}/predict/${id}`, { data: { inputs, avec_facteurs: false } });
  expect(r.ok()).toBeTruthy();
  return { card, attendu: (await r.json()) as { prediction: string | number; score: { valeur: number } } };
}

/** La réponse affichée est celle de l'API. */
async function verifierReponse(page: Page, attendu: { prediction: string | number; score: { valeur: number } }) {
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  const predite = await resultat.getAttribute("data-prediction");
  // Régression : la forêt aléatoire somme ses arbres en parallèle, l'ordre peut varier au 16e chiffre.
  if (typeof attendu.prediction === "number") expect(Number(predite)).toBeCloseTo(attendu.prediction, 9);
  else expect(predite).toBe(String(attendu.prediction));
  expect(Number(await resultat.getAttribute("data-score"))).toBeCloseTo(attendu.score.valeur, 8);
}

const liensQuestions = (page: Page) => page.getByRole("navigation", { name: "Questions du thème" }).locator("a[data-question]");

/** Une seule question est ouverte sur la page du thème : lien marqué, titre et bloc de réponse concordent. */
async function verifierOuverte(page: Page, id: IdModele) {
  await expect(page.locator("#predire")).toHaveAttribute("data-question-ouverte", id);
  await expect(page.locator("#titre-question")).toHaveText(QUESTIONS[id].question);
  const marques = page.locator('a[data-question][aria-current="true"]');
  await expect(marques).toHaveCount(1);
  await expect(marques).toHaveAttribute("data-question", id);
}

/** Attend que la page ne défile plus (ancre, défilement fluide) : position inchangée pendant une demi-seconde. */
async function defilementFini(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((fin) => {
        let y = window.scrollY,
          depuis = performance.now();
        const suivre = () => {
          if (window.scrollY !== y) [y, depuis] = [window.scrollY, performance.now()];
          if (performance.now() - depuis > 500) fin();
          else requestAnimationFrame(suivre);
        };
        suivre();
      }),
  );
}

const parametre = (page: Page, nom: string) => new URL(page.url()).searchParams.get(nom);

// Prédiction automatique à l'ouverture (sans clic), identique à l'appel direct de l'API avec les valeurs par défaut.
for (const id of IDS_MODELES) {
  test(`Prédiction automatique à l’ouverture · ${id}`, async ({ page, request }) => {
    const { card, attendu } = await predictionDirecte(request, id);
    await page.goto(cheminModele(id));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(themeDeModele(id).titre);
    await expect(page.getByRole("heading", { level: 3, name: QUESTIONS[id].question })).toHaveAttribute("id", "titre-question");
    await verifierOuverte(page, id);
    await verifierReponse(page, attendu);
    const resultat = page.getByTestId("resultat");
    // Réponse en clair, facteurs et précision du modèle, sans rien ouvrir.
    const { oui, non } = QUESTIONS[id];
    if (oui && non) await expect(resultat).toContainText(String(attendu.prediction) === "1" ? oui : non);
    else await expect(resultat).toContainText(card.task === "regression" ? "Environ" : "Trafic");
    await expect(page.getByRole("heading", { level: 4, name: "Ce qui pèse le plus ici" })).toBeVisible();
    await expect(page.locator("#instrument")).toContainText(/Peut-on s’y fier \? (Il|Quand il)/);
  });
}

test("Chaque question montre au plus 6 réglages, tous présents dans la fiche", async ({ page, request }) => {
  for (const id of IDS_MODELES) {
    const noms = (await fiche(request, id)).inputs.map((e) => e.name);
    const { cles } = QUESTIONS[id];
    expect(cles.length, id).toBeGreaterThanOrEqual(4);
    expect(cles.length, id).toBeLessThanOrEqual(6);
    expect(
      cles.filter((c) => !noms.includes(c)),
      `${id} : réglages absents de la fiche`,
    ).toEqual([]);
  }
  await page.goto(cheminModele("collision_classification"));
  await expect(page.locator("[data-champ]:visible")).toHaveCount(QUESTIONS.collision_classification.cles.length, { timeout: 45_000 });
  await page.getByText(/^Plus de détails/).click();
  await expect(page.locator("[data-champ]:visible")).toHaveCount(18);
});

test("Les préréglages n’utilisent que des modalités et des bornes de la fiche", async ({ request }) => {
  for (const id of IDS_MODELES) {
    const c = await fiche(request, id);
    for (const p of prereglagesDe(c)) {
      for (const [nom, valeur] of Object.entries(p.valeurs)) {
        if (c.inputs.some((e) => e.name === nom)) expect(valeurConforme(c, nom, valeur), `${id}/${p.id} : ${nom} = ${valeur}`).toBe(true);
      }
      expect(Object.keys(modificationsApplicables(c, p)).length, `${id}/${p.id} : trop peu de variables applicables`).toBeGreaterThanOrEqual(3);
    }
  }
});

test("L’essai rapide de l’accueil répond tout de suite et mène à la question pré-remplie @mobile", async ({ page, request }) => {
  await page.goto("/");
  const essai = page.locator("#essai");
  const reponse = essai.getByTestId("reponse-rapide");
  await expect(reponse).toContainText(/Environ \d+ collisions/, { timeout: 45_000 });
  const avant = Number(await reponse.getAttribute("data-valeur"));
  expect(avant).toBeGreaterThan(MOYENNE_HORAIRE_2024);
  await essai.getByRole("combobox", { name: "Heure" }).click();
  await page.getByRole("option", { name: "3 h", exact: true }).click();
  await expect(reponse).toContainText("moins que la moyenne");
  const direct = await request.post(`${api}/predict/collision_regression`, {
    data: { inputs: { day_of_week: "6", hour: "3", month: "10", jour_ferie: "0" }, avec_facteurs: false },
  });
  const { prediction } = await direct.json();
  expect(Number(await reponse.getAttribute("data-valeur"))).toBeCloseTo(prediction, 6);
  await essai.getByRole("link", { name: "Voir toute la journée" }).click();
  await expect(page).toHaveURL(/\/collisions\?.*hour=3(&.*)?#predire$/);
  expect(parametre(page, "question")).toBe("collision_regression");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Collisions");
  await verifierOuverte(page, "collision_regression");
  // Même situation, même réponse que l'essai rapide.
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  expect(Number(await resultat.getAttribute("data-prediction"))).toBeCloseTo(prediction, 6);
  await expect(page.locator('[data-champ="day_of_week"]')).toHaveAttribute("data-valeur", "6");
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "3");
  await expect(page.locator('[data-champ="month"]')).toHaveAttribute("data-valeur", "10");
});

test("Les 5 pages de thème listent les 13 questions, chacune une seule fois @mobile", async ({ page }) => {
  await page.goto("/");
  const themes = await page.locator("#themes a[data-lien-theme]").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(themes).toEqual(THEMES.map((t) => t.href));
  const vus: (string | null)[] = [];
  for (const theme of THEMES) {
    await page.goto(theme.href);
    // Toutes les questions de la page sont dans la nav « Questions du thème ».
    await expect(page.locator("a[data-question]"), theme.slug).toHaveCount(theme.questions.length);
    await expect(liensQuestions(page), theme.slug).toHaveCount(theme.questions.length);
    const liens = await liensQuestions(page).evaluateAll((as) => as.map((a) => ({ id: a.getAttribute("data-question"), href: a.getAttribute("href") })));
    expect(new Set(liens.map((l) => l.id)), theme.slug).toEqual(new Set(theme.questions));
    for (const { id, href } of liens) expect(href, `${theme.slug} : ${id}`).toBe(cheminModele(id as IdModele));
    // Sans paramètre, la première question est ouverte.
    await verifierOuverte(page, liens[0].id as IdModele);
    vus.push(...liens.map((l) => l.id));
  }
  expect([...vus].sort()).toEqual([...IDS_MODELES].sort());
});

test("Changer de question : formulaire, réponse et URL suivent, sans saut de page ; retour arrière @mobile", async ({ page, request }) => {
  const [depart, arrivee]: IdModele[] = ["collision_classification", "collision_regression"];
  const { attendu: attenduDepart } = await predictionDirecte(request, depart, { hour: "3" });
  const { attendu: attenduArrivee } = await predictionDirecte(request, arrivee);
  const champs = (id: IdModele) => expect(page.locator("[data-champ]:visible")).toHaveCount(QUESTIONS[id].cles.length);

  await page.goto(cheminQuestion(depart, { hour: "3" }));
  await verifierReponse(page, attenduDepart);
  await champs(depart);

  const lien = page.locator(`a[data-question="${arrivee}"]`);
  await lien.scrollIntoViewIfNeeded();
  await defilementFini(page);
  // Plus grand écart de défilement observé, image par image, du clic jusqu'à la nouvelle réponse.
  await page.evaluate(() => {
    const w = window as unknown as { ecartMax: number };
    const depart = window.scrollY;
    w.ecartMax = 0;
    const suivre = () => {
      w.ecartMax = Math.max(w.ecartMax, Math.abs(window.scrollY - depart));
      requestAnimationFrame(suivre);
    };
    suivre();
  });
  const avant = (await lien.boundingBox())?.y ?? NaN;
  await lien.click();
  await expect.poll(() => parametre(page, "question")).toBe(arrivee);
  await verifierOuverte(page, arrivee);
  // Les réglages de la question précédente sont oubliés : c'est la réponse par défaut du nouveau modèle.
  expect(parametre(page, "hour")).toBeNull();
  await verifierReponse(page, attenduArrivee);
  await champs(arrivee);
  for (const c of QUESTIONS[arrivee].cles) await expect(page.locator(`[data-champ="${c}"]`)).toBeVisible();
  await defilementFini(page);
  expect(await page.evaluate(() => (window as unknown as { ecartMax: number }).ecartMax), "la page a défilé").toBeLessThanOrEqual(2);
  expect(Math.abs(((await lien.boundingBox())?.y ?? NaN) - avant), "le lien cliqué a bougé").toBeLessThanOrEqual(2);

  await page.goBack();
  await expect.poll(() => parametre(page, "question")).toBe(depart);
  await verifierOuverte(page, depart);
  expect(parametre(page, "hour")).toBe("3");
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "3");
  await verifierReponse(page, attenduDepart);
  await champs(depart);
});

test("La vue choisie reste dans l’URL quand un réglage ou la question change", async ({ page }) => {
  await page.goto("/trafic-et-villes?vue=metro&question=metro_regression#predire");
  await expect(page.getByTestId("resultat")).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  await page.getByRole("radio", { name: "2 heures", exact: true }).click();
  await expect.poll(() => parametre(page, "hour")).toBe("2");
  expect(parametre(page, "vue")).toBe("metro");
  expect(parametre(page, "question")).toBe("metro_regression");
  expect(new URL(page.url()).hash).toBe("#predire");
  await page.locator('a[data-question="chicago_classification"]').click();
  await expect.poll(() => parametre(page, "question")).toBe("chicago_classification");
  await verifierOuverte(page, "chicago_classification");
  expect(parametre(page, "vue")).toBe("metro");
  expect(parametre(page, "hour")).toBeNull();
});

for (const [cas, adresse] of [
  ["inconnue", "/collisions?question=inconnue#predire"],
  ["d’un autre thème", "/victimes?question=metro_regression#predire"],
]) {
  test(`Une question ${cas} dans l’URL ouvre la première du thème, sans erreur`, async ({ page, request }) => {
    const erreurs: string[] = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const reponse = await page.goto(adresse);
    expect(reponse?.status()).toBe(200);
    const premiere = (await liensQuestions(page).first().getAttribute("data-question")) as IdModele;
    await verifierOuverte(page, premiere);
    await verifierReponse(page, (await predictionDirecte(request, premiere)).attendu);
    expect(erreurs).toEqual([]);
  });
}

test("Profil de la journée : 24 heures, un clic choisit l’heure", async ({ page }) => {
  await page.goto(cheminModele("collision_regression"));
  const barres = page.getByTestId("profil-journee").getByRole("img");
  await expect(barres).toHaveAttribute("aria-label", /Maximum à \d+ h/, { timeout: 45_000 });
  await expect(barres.locator("> span")).toHaveCount(24);
  await barres.locator("> span").nth(8).click();
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "8");
});

test("Situation cohérente : choisir un piéton règle aussi l’équipement, et le dit", async ({ page }) => {
  await page.goto(cheminModele("france_classification"));
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-score", /./, { timeout: 45_000 });
  await page.getByRole("radio", { name: "Piéton" }).click();
  await expect(page.locator('[data-champ="equipement"]')).toHaveAttribute("data-valeur", "Aucun");
  await expect(page.getByText(/nous avons aussi réglé/)).toBeVisible();
  await expect.poll(async () => Number(await resultat.getAttribute("data-score"))).toBeGreaterThan(0.9);
  await expect(resultat).toContainText("Probablement blessée");
});

// Une question par thème : la hauteur de ce qui précède (tableau de bord, scène 3D) ne doit pas décaler l'arrivée.
for (const id of ["collision_classification", "vehicle_classification", "driver_classification", "france_classification", "metro_regression"] as IdModele[]) {
  test(`Sur mobile, la réponse arrive dès le premier écran · ${id} @mobile`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(cheminModele(id));
    const resultat = page.getByTestId("resultat");
    await expect(resultat).toHaveAttribute("data-score", /./, { timeout: 45_000 });
    await defilementFini(page);
    const y = (await resultat.boundingBox())?.y ?? 9999;
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(812 * 0.7);
  });
}

test("Un préréglage change la prédiction et l’URL @mobile", async ({ page }) => {
  await page.goto(cheminModele("collision_classification"));
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-score", /./, { timeout: 45_000 });
  const avant = await resultat.getAttribute("data-score");
  const mode = page.locator('[data-prereglage="nuit-pluie"]');
  await mode.click();
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await expect(resultat).not.toHaveAttribute("data-score", avant ?? "");
  await expect(page).toHaveURL(/hour=23/);
  expect(parametre(page, "question")).toBe("collision_classification");
  expect(new URL(page.url()).hash).toBe("#predire");
  await expect(page.locator('[data-champ="light_conditions"]')).toHaveAttribute("data-valeur", "6");
});

test("Scénario du copilote (URL) et mode « Et si ? » @mobile", async ({ page }) => {
  await page.goto(cheminQuestion("metro_regression", { hour: "8", weather_main: "Snow" }));
  // Première attente longue : sous charge, le formulaire lui-même peut tarder à s'afficher.
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "8");
  await expect(page.locator('[data-champ="weather_main"]')).toHaveAttribute("data-valeur", "Snow");
  await expect(page.locator("#champ-weather_main")).toContainText("Neige");
  await page.getByRole("button", { name: "Et si ? Comparer" }).click();
  await page.getByRole("radio", { name: "2 heures", exact: true }).click();
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "2");
  await expect(resultat).toContainText("Écart avec le repère");
  await expect(resultat).toContainText("Heure");
  await expect(page).toHaveURL(/hour=2(&|#|$)/);
  expect(parametre(page, "question")).toBe("metro_regression");
  await page.getByRole("button", { name: "Revenir au repère" }).click();
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "8");
});

test("Ancien lien du copilote : redirigé vers la bonne question, pré-remplie @mobile", async ({ page, request }) => {
  const { attendu } = await predictionDirecte(request, "metro_regression", { hour: "8", weather_main: "Snow" });
  await page.goto("/predire/metro/regression?hour=8&weather_main=Snow");
  const url = new URL(page.url());
  expect(url.pathname).toBe("/trafic-et-villes");
  expect(url.hash).toBe("#predire");
  expect(Object.fromEntries(url.searchParams)).toEqual({ question: "metro_regression", hour: "8", weather_main: "Snow" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Trafic et villes");
  await verifierOuverte(page, "metro_regression");
  await verifierReponse(page, attendu);
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "8");
  await expect(page.locator('[data-champ="weather_main"]')).toHaveAttribute("data-valeur", "Snow");
});

test("Navigation clavier du cadran horaire", async ({ page }) => {
  await page.goto(cheminModele("collision_classification"));
  await expect(page.getByTestId("resultat")).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  const actif = page.locator("#champ-hour").getByRole("radio", { checked: true });
  await actif.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "18");
  await expect(page.getByRole("radio", { name: "18 heures", exact: true })).toBeFocused();
});
