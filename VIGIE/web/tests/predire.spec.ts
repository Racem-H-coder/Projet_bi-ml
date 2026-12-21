import { test, expect, type APIRequestContext } from "@playwright/test";
import { JEUX_DE_DONNEES, TACHES } from "../src/config/site";
import type { FicheModele } from "../src/types/modeles";
import { PREREGLAGES, valeurConforme } from "../src/components/predire/prereglages";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
// L'API calcule aussi les facteurs locaux (permutation) : sous charge, une prédiction peut prendre plusieurs secondes.
test.describe.configure({ timeout: 90_000 });

async function fiche(request: APIRequestContext, id: string): Promise<FicheModele> {
  const r = await request.get(`${api}/models/${id}`);
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { card: FicheModele }).card;
}

// Prédiction automatique à l'ouverture (sans clic), identique à l'appel direct de l'API avec les valeurs par défaut.
for (const dataset of JEUX_DE_DONNEES) {
  for (const tache of TACHES) {
    const id = `${dataset}_${tache}`;
    test(`Prédiction automatique à l’ouverture · ${id}`, async ({ page, request }) => {
      const card = await fiche(request, id);
      const inputs = Object.fromEntries(card.inputs.map((c) => [c.name, c.default]));
      const direct = await request.post(`${api}/predict/${id}`, { data: { inputs, avec_facteurs: false } });
      expect(direct.ok()).toBeTruthy();
      const attendu = await direct.json();
      await page.goto(`/predire/${dataset}/${tache}`);
      const resultat = page.getByTestId("resultat");
      await expect(resultat).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
      const predite = await resultat.getAttribute("data-prediction");
      // Régression : la forêt aléatoire somme ses arbres en parallèle, l'ordre peut varier au 16e chiffre.
      if (typeof attendu.prediction === "number") expect(Number(predite)).toBeCloseTo(attendu.prediction, 9);
      else expect(predite).toBe(String(attendu.prediction));
      expect(Number(await resultat.getAttribute("data-score"))).toBeCloseTo(attendu.score.valeur, 8);
      await expect(resultat).toContainText(attendu.label ?? "Plage indicative");
      // Voyants : facteurs locaux affichés avec leur méthode.
      await expect(page.getByRole("heading", { name: /Voyants/ })).toBeVisible();
    });
  }
}

test("Les préréglages n’utilisent que des modalités et des bornes de la fiche", async ({ request }) => {
  for (const dataset of JEUX_DE_DONNEES) {
    const cards = await Promise.all(TACHES.map((t) => fiche(request, `${dataset}_${t}`)));
    for (const p of PREREGLAGES[dataset]) {
      for (const [nom, valeur] of Object.entries(p.valeurs)) {
        const porteurs = cards.filter((c) => c.inputs.some((e) => e.name === nom));
        expect(porteurs.length, `${dataset}/${p.id} : « ${nom} » n’est une entrée d’aucun modèle`).toBeGreaterThan(0);
        for (const c of porteurs) expect(valeurConforme(c, nom, valeur), `${c.id}/${p.id} : ${nom} = ${valeur}`).toBe(true);
      }
      for (const c of cards) {
        const appliquees = Object.keys(p.valeurs).filter((k) => c.inputs.some((e) => e.name === k));
        expect(appliquees.length, `${c.id}/${p.id} : trop peu de variables applicables`).toBeGreaterThanOrEqual(3);
      }
    }
  }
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
  await page.getByRole("button", { name: "Et si ? Figer la référence" }).click();
  await page.getByRole("radio", { name: "2 heures", exact: true }).click();
  await expect(page.locator('[data-champ="hour"]')).toHaveAttribute("data-valeur", "2");
  await expect(resultat).toContainText("Écart avec la référence");
  await expect(resultat).toContainText("Heure");
  await expect(page).toHaveURL(/hour=2(&|$)/);
  await page.getByRole("button", { name: "Revenir à la référence" }).click();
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
