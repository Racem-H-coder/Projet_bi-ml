import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Contrôle WCAG 2.1 AA (axe-core) des pages principales, en mode sombre puis en mode Jour. */
const PAGES = [
  "/",
  "/explorer",
  "/explorer/tableaux-de-bord",
  "/explorer/tableaux-de-bord/collision",
  "/explorer/carte-uk",
  "/explorer/chicago",
  "/explorer/metro",
  "/explorer/clusters",
  "/explorer/clusters/collision",
  "/predire",
  "/predire/collision/classification",
  "/predire/metro/regression",
  "/predire/france/classification",
  "/predire/collision/regression",
  "/copilote",
  "/methodologie",
  "/equipe",
];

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

for (const theme of ["nuit", "jour"] as const) {
  for (const chemin of PAGES) {
    test(`axe AA · ${theme} · ${chemin}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      if (theme === "jour") await page.addInitScript(() => localStorage.setItem("vigie-theme", "jour"));
      await page.goto(chemin);
      await page.waitForLoadState("networkidle");
      const resultat = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        // Les canevas WebGL et les tuiles de carte n'ont pas de texte à contrôler.
        .exclude("canvas")
        .exclude(".maplibregl-canvas-container")
        .analyze();
      const violations = resultat.violations.map((v) => ({
        regle: v.id,
        impact: v.impact,
        noeuds: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
      }));
      expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
    });
  }
}
