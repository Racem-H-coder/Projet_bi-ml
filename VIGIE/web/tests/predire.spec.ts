import { test, expect, type APIRequestContext } from "@playwright/test";
import { IDS_MODELES, MOYENNE_HORAIRE_2024, QUESTIONS, cheminModele } from "../src/config/questions";
import type { FicheModele } from "../src/types/modeles";
import { modificationsApplicables, prereglagesDe, valeurConforme } from "../src/components/predire/prereglages";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
// L'API calcule aussi les facteurs locaux (permutation) : sous charge, une prédiction peut prendre plusieurs secondes.
test.describe.configure({ timeout: 90_000 });

async function fiche(request: APIRequestContext, id: string): Promise<FicheModele> {
  const r = await request.get(`${api}/models/${id}`);
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { card: FicheModele }).card;
}

// Prédiction automatique à l'ouverture (sans clic), identique à l'appel direct de l'API avec les valeurs par défaut.
for (const id of IDS_MODELES) {
  test(`Prédiction automatique à l’ouverture · ${id}`, async ({ page, request }) => {
    const card = await fiche(request, id);
    const inputs = Object.fromEntries(card.inputs.map((c) => [c.name, c.default]));
    const direct = await request.post(`${api}/predict/${id}`, { data: { inputs, avec_facteurs: false } });
    expect(direct.ok()).toBeTruthy();
    const attendu = await direct.json();
    await page.goto(cheminModele(id));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(QUESTIONS[id].question);
    const resultat = page.getByTestId("resultat");
    await expect(resultat).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
    const predite = await resultat.getAttribute("data-prediction");
    // Régression : la forêt aléatoire somme ses arbres en parallèle, l'ordre peut varier au 16e chiffre.
    if (typeof attendu.prediction === "number") expect(Number(predite)).toBeCloseTo(attendu.prediction, 9);
    else expect(predite).toBe(String(attendu.prediction));
    expect(Number(await resultat.getAttribute("data-score"))).toBeCloseTo(attendu.score.valeur, 8);
    // Réponse en clair, facteurs et précision du modèle, sans rien ouvrir.
    const { oui, non } = QUESTIONS[id];
    if (oui && non) await expect(resultat).toContainText(String(attendu.prediction) === "1" ? oui : non);
    else await expect(resultat).toContainText(card.task === "regression" ? "Environ" : "Trafic");
    await expect(page.getByRole("heading", { name: "Ce qui pèse le plus ici" })).toBeVisible();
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
  await page.goto("/predire/collision/classification");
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

test("La page Prédire répond tout de suite et liste les 13 questions @mobile", async ({ page, request }) => {
  await page.goto("/predire");
  const reponse = page.getByTestId("reponse-rapide");
  await expect(reponse).toContainText(/Environ \d+ collisions/, { timeout: 45_000 });
  const avant = Number(await reponse.getAttribute("data-valeur"));
  expect(avant).toBeGreaterThan(MOYENNE_HORAIRE_2024);
  await page.getByRole("combobox", { name: "Heure" }).click();
  await page.getByRole("option", { name: "3 h", exact: true }).click();
  await expect(reponse).toContainText("moins que la moyenne");
  const direct = await request.post(`${api}/predict/collision_regression`, {
    data: { inputs: { day_of_week: "6", hour: "3", month: "10", jour_ferie: "0" }, avec_facteurs: false },
  });
  expect(Number(await reponse.getAttribute("data-valeur"))).toBeCloseTo((await direct.json()).prediction, 6);
  const liens = await page.locator("a[data-question]").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  // La treizième question est celle de l'essai rapide.
  expect(new Set(liens)).toEqual(new Set(IDS_MODELES.filter((id) => id !== "collision_regression").map(cheminModele)));
  await page.getByRole("link", { name: "Voir toute la journée" }).click();
  await expect(page).toHaveURL(/collision\/regression\?.*hour=3/);
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "3");
});

test("Profil de la journée : 24 heures, un clic choisit l’heure", async ({ page }) => {
  await page.goto("/predire/collision/regression");
  const barres = page.getByTestId("profil-journee").getByRole("img");
  await expect(barres).toHaveAttribute("aria-label", /Maximum à \d+ h/, { timeout: 45_000 });
  await expect(barres.locator("> span")).toHaveCount(24);
  await barres.locator("> span").nth(8).click();
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "8");
});

test("Situation cohérente : choisir un piéton règle aussi l’équipement, et le dit", async ({ page }) => {
  await page.goto("/predire/france/classification");
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-score", /./, { timeout: 45_000 });
  await page.getByRole("radio", { name: "Piéton" }).click();
  await expect(page.locator('[data-champ="equipement"]')).toHaveAttribute("data-valeur", "Aucun");
  await expect(page.getByText(/nous avons aussi réglé/)).toBeVisible();
  await expect.poll(async () => Number(await resultat.getAttribute("data-score"))).toBeGreaterThan(0.9);
  await expect(resultat).toContainText("Probablement blessée");
});

test("Sur mobile, la réponse arrive dès le premier écran @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/predire/collision/classification");
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-score", /./, { timeout: 45_000 });
  expect((await resultat.boundingBox())?.y ?? 9999).toBeLessThan(812 * 0.7);
});

test("Un préréglage change la prédiction et l’URL @mobile", async ({ page }) => {
  await page.goto("/predire/collision/classification");
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-score", /./, { timeout: 45_000 });
  const avant = await resultat.getAttribute("data-score");
  const mode = page.locator('[data-prereglage="nuit-pluie"]');
  await mode.click();
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await expect(resultat).not.toHaveAttribute("data-score", avant ?? "");
  await expect(page).toHaveURL(/hour=23/);
  await expect(page.locator('[data-champ="light_conditions"]')).toHaveAttribute("data-valeur", "6");
});

test("Scénario du copilote (URL) et mode « Et si ? » @mobile", async ({ page }) => {
  await page.goto("/predire/metro/regression?hour=8&weather_main=Snow");
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "8");
  await expect(page.locator('[data-champ="weather_main"]')).toHaveAttribute("data-valeur", "Snow");
  await expect(page.locator("#champ-weather_main")).toContainText("Neige");
  const resultat = page.getByTestId("resultat");
  await expect(resultat).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  await page.getByRole("button", { name: "Et si ? Comparer" }).click();
  await page.getByRole("radio", { name: "2 heures", exact: true }).click();
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "2");
  await expect(resultat).toContainText("Écart avec le repère");
  await expect(resultat).toContainText("Heure");
  await expect(page).toHaveURL(/hour=2(&|$)/);
  await page.getByRole("button", { name: "Revenir au repère" }).click();
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "8");
});

test("Navigation clavier du cadran horaire", async ({ page }) => {
  await page.goto("/predire/collision/classification");
  await expect(page.getByTestId("resultat")).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  const actif = page.locator("#champ-hour").getByRole("radio", { checked: true });
  await actif.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "18");
  await expect(page.getByRole("radio", { name: "18 heures", exact: true })).toBeFocused();
});
