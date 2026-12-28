import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { cheminModele } from "../src/config/questions";
import { CHEMIN_CARTE_UK, CHEMIN_CLUSTERS, THEMES, cheminClusters, cheminVueTrafic } from "../src/config/themes";

/**
 * Contrôle WCAG 2.1 AA (axe-core) des pages du site, en mode sombre puis en mode Jour, et des états que le premier
 * affichage ne montre pas : menu mobile ouvert, volets dépliés. Plus la hiérarchie des titres des pages de thème.
 */
const PAGES = [
  "/",
  ...THEMES.map((t) => t.href),
  cheminVueTrafic("metro"),
  // Une question par famille, ouverte par son adresse profonde.
  cheminModele("collision_classification"),
  cheminModele("collision_regression"),
  cheminModele("france_classification"),
  cheminModele("metro_regression"),
  cheminModele("chicago_classification"),
  CHEMIN_CARTE_UK,
  CHEMIN_CLUSTERS,
  cheminClusters("collision"),
  "/copilote",
  "/methodologie",
  "/equipe",
];
/** Pages contrôlées aussi sur téléphone : l'accueil, un thème à tableau de bord, le thème à visualisations. */
const PAGES_MOBILE = ["/", "/collisions", "/trafic-et-villes"];
const MODES = ["nuit", "jour"] as const;

const aDesQuestions = (chemin: string) => THEMES.some((t) => t.href === chemin.split(/[?#]/)[0]);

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

/** Attend la fin des transitions : un texte à moitié apparu fausserait le contrôle des contrastes. */
async function attendreAnimations(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity));
}

/** Ouvre la page sans animation et attend son contenu complet, réponse de la question comprise. */
async function ouvrir(page: Page, chemin: string, mode: (typeof MODES)[number] = "nuit") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (mode === "jour") await page.addInitScript(() => localStorage.setItem("vigie-theme", "jour"));
  await page.goto(chemin);
  await page.waitForLoadState("networkidle");
  if (aDesQuestions(chemin)) await expect(page.getByTestId("resultat")).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
  await attendreAnimations(page);
}

async function sansViolation(page: Page) {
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
}

for (const mode of MODES) {
  for (const chemin of PAGES) {
    test(`axe AA · ${mode} · ${chemin}${PAGES_MOBILE.includes(chemin) ? " @mobile" : ""}`, async ({ page }) => {
      test.setTimeout(90_000);
      await ouvrir(page, chemin, mode);
      await sansViolation(page);
    });
  }

  test(`axe AA · ${mode} · menu mobile ouvert, puis Échap @mobile`, async ({ page }) => {
    // Le menu n'existe que sous 1024 px : même largeur de téléphone dans les deux projets.
    await page.setViewportSize({ width: 390, height: 844 });
    await ouvrir(page, "/methodologie", mode);
    await page.getByRole("button", { name: "Ouvrir le menu" }).click();
    const menu = page.locator("#menu-mobile");
    for (const t of THEMES) await expect(menu.getByRole("link", { name: t.titre })).toBeVisible();
    // Les entrées apparaissent en fondu, l'une après l'autre.
    await expect.poll(() => menu.evaluate((m) => [m, ...m.querySelectorAll("li")].every((e) => getComputedStyle(e).opacity === "1"))).toBe(true);
    await expect(page.getByRole("button", { name: "Fermer le menu" })).toHaveAttribute("aria-expanded", "true");
    await sansViolation(page);

    // Échap depuis l'intérieur du menu : il se ferme et le focus revient au bouton.
    await menu.getByRole("link", { name: THEMES[1].titre }).focus();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    const bouton = page.getByRole("button", { name: "Ouvrir le menu" });
    await expect(bouton).toBeFocused();
    await expect(bouton).toHaveAttribute("aria-expanded", "false");
  });

  // Une question britannique, et une de Chicago (sa carte de lieu n'est montée qu'une fois « Plus de détails » ouvert).
  for (const id of ["collision_classification", "chicago_classification"] as const) {
    test(`axe AA · ${mode} · tous les volets ouverts · ${id}`, async ({ page }) => {
      test.setTimeout(120_000);
      await ouvrir(page, cheminModele(id), mode);
      // Un volet peut en contenir d'autres : on ouvre le premier volet fermé tant qu'il en reste.
      const fermes = page.locator("main details:not([open]) > summary:visible");
      for (let i = 0; i < 40 && (await fermes.count()); i++) await fermes.first().click();
      await expect(fermes).toHaveCount(0);
      const ouverts = page.locator("main details[open] > summary");
      await expect(ouverts.filter({ hasText: "Plus de détails" })).toBeVisible();
      if (id === "collision_classification") await expect(page.getByTestId("ecart-rapport").getByRole("table")).toBeVisible();
      await page.waitForLoadState("networkidle");
      await attendreAnimations(page);
      await sansViolation(page);
    });
  }
}

/* ------------------------------------------------------------------ hiérarchie des titres */

/** Titres exposés aux lecteurs d'écran, dans l'ordre de la page (volets fermés et éléments masqués exclus). */
const titres = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6, [role=heading]")]
      .filter((h) => h.checkVisibility({ visibilityProperty: true }) && !h.closest('[aria-hidden="true"]'))
      .map((h) => ({ niveau: Number(h.getAttribute("aria-level") ?? h.tagName.slice(1)), texte: (h.textContent ?? "").trim() })),
  );

for (const t of THEMES) {
  test(`titres sans saut de niveau, un seul h1 · ${t.href} @mobile`, async ({ page }) => {
    test.setTimeout(90_000);
    await ouvrir(page, t.href);
    const liste = await titres(page);
    const plan = liste.map((h) => `${"  ".repeat(h.niveau - 1)}h${h.niveau} ${h.texte}`).join("\n");
    expect(
      liste.filter((h) => h.niveau === 1).map((h) => h.texte),
      plan,
    ).toEqual([t.titre]);
    expect(liste[0].niveau, plan).toBe(1);
    const sauts = liste.filter((h, i) => i > 0 && h.niveau > liste[i - 1].niveau + 1).map((h) => `h${h.niveau} ${h.texte}`);
    expect(sauts, plan).toEqual([]);
  });
}
