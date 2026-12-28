import { test, expect } from "@playwright/test";
import { constatsPage } from "@/lib/constats";
import { nombre } from "@/lib/format";
import { pagesPowerBi } from "@/config/powerbi";
import type { KpisUk } from "@/types/kpis";
import type { UkCells, ChicagoPoints } from "@/types/trois-d";

const pages = pagesPowerBi.filter((p) => p.disponible);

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

test("Power BI : hub, constats calculés et sourcés @mobile", async ({ page, request }) => {
  test.setTimeout(150_000);
  const kpis = (await (await request.get("/data/kpis_uk.json")).json()) as KpisUk;
  await page.goto("/explorer/tableaux-de-bord");
  await page.getByRole("link", { name: /Vue d'ensemble/ }).click();
  await expect(page.getByRole("heading", { name: "Ce qu’il faut retenir" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Données sources" })).toHaveAttribute("href", "/data/kpis_uk.json");
  for (const p of pages) {
    if (p.slug !== "home") await page.goto("/explorer/tableaux-de-bord/" + p.slug);
    const constats = constatsPage(p.slug, kpis);
    expect(constats.length, p.slug).toBeGreaterThanOrEqual(3);
    for (const c of constats) {
      const item = page.locator(`[data-constat="${c.cle}"]`);
      await expect(item).toContainText(c.valeur);
      // Chaque chiffre de la phrase est affiché en mono et vient du calcul sur le JSON
      for (const m of c.phrase)
        if (typeof m === "object" && "chiffre" in m) await expect(item.locator(".chiffre", { hasText: m.chiffre }).first()).toBeVisible();
    }
    // Encart d'écart avec le rapport : chiffres du rapport, aucun chemin de document interne
    await expect(page.getByRole("heading", { name: /Pourquoi les chiffres diffèrent/ })).toBeVisible();
    await expect(page.locator("main")).not.toContainText("docs/");
  }
});

test("Power BI : 404 sur une page inconnue ou non disponible", async ({ page }) => {
  for (const slug of ["inconnue", "chicago"]) {
    const r = await page.goto("/explorer/tableaux-de-bord/" + slug);
    expect(r?.status(), slug).toBe(404);
  }
});

test("Power BI : prévisualisation des modes par ?apercu=", async ({ page }) => {
  await page.goto("/explorer/tableaux-de-bord/collision?apercu=attente");
  await expect(page.getByRole("heading", { name: "Signal en cours d’acquisition" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);

  for (const mode of ["public", "secure"]) {
    await page.goto("/explorer/tableaux-de-bord/collision?apercu=" + mode);
    const src = (await page.locator("iframe").getAttribute("src")) ?? "";
    expect(src.startsWith("/powerbi/_apercu.html") || src.startsWith("https://app.powerbi.com/"), src).toBe(true);
    await expect(page.getByRole("button", { name: "Plein écran" })).toBeVisible();
    await expect(page.getByRole("link", { name: /nouvel onglet/ })).toHaveAttribute("href", src);
  }

  await page.goto("/explorer/tableaux-de-bord/collision?apercu=images");
  await expect(page.getByRole("heading", { name: "Capture en attente" }).or(page.getByRole("button", { name: /Agrandir la figure/ }))).toBeVisible();

  // Une valeur inconnue (ou une URL) n'est jamais chargée : retour au mode de l'environnement
  await page.goto("/explorer/tableaux-de-bord/collision?apercu=" + encodeURIComponent("https://exemple.invalid/rapport"));
  for (const f of await page.locator("iframe").all()) expect(await f.getAttribute("src")).not.toContain("exemple.invalid");
  await expect(page.getByText("Aperçu", { exact: true })).toHaveCount(0);
});

test("Carte UK : le compte-tours change l'année et ses chiffres", async ({ page, request }) => {
  const uk = (await (await request.get("/data/3d/uk_cells.json")).json()) as UkCells;
  const totaux = uk.meta.totaux_par_annee;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/explorer/carte-uk");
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
});

test("Chicago : bascule Réalité / Prédiction / Erreurs et matrice", async ({ page, request }) => {
  const c = (await (await request.get("/data/3d/chicago_points.json")).json()) as ChicagoPoints;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/explorer/chicago");
  const matrice = page.getByRole("table", { name: /Matrice de confusion/ });
  for (const v of Object.values(c.meta.matrice_confusion)) await expect(matrice).toContainText(nombre(v));
  await page.getByRole("button", { name: "Erreurs du modèle" }).click();
  await expect(page.getByRole("button", { name: "Erreurs du modèle" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Faux positifs \(alerte/).locator("..")).toContainText(nombre(c.meta.matrice_confusion_points.fp));
});

test("Clustering et sélection de groupe @mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/explorer/clusters/collision");
  await page.getByRole("button", { name: "DBSCAN", exact: true }).click();
  const select = page.getByLabel("Isoler un groupe");
  await select.selectOption({ index: 1 });
  await expect(select).not.toHaveValue("");
  await expect(page.getByRole("button", { name: "DBSCAN", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Metro : météo, heures de pointe et rendu sans erreur d'hydratation", async ({ page }) => {
  const erreurs: string[] = [];
  page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/explorer/metro");
  await page.getByLabel("Conditions météo").selectOption("Rain");
  await expect(page.getByRole("heading", { name: "Heures de pointe" })).toBeVisible();
  await expect(page.getByRole("region", { name: /Tableau du volume moyen/ })).toBeVisible();
  // Le correctif visé : les <title> du repli SVG (jours, heures, volumes) sont identiques serveur / client
  expect(erreurs.filter((e) => /hydrat/i.test(e) && /<title>|Chaleur|Metro/.test(e))).toEqual([]);
});
