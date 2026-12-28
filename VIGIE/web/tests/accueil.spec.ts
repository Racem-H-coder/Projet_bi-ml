import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ANCRE_THEMES, ANCRE_VUE_ENSEMBLE, CHEMIN_ACCUEIL_THEMES, CHEMIN_CARTE_UK, CHEMIN_CLUSTERS, THEMES } from "../src/config/themes";

/** Page d'accueil : structure (titre, 4 bornes PK), thèmes, essai rapide, tableau de bord, liens, chiffres fidèles aux JSON générés. */

const lire = <T>(fichier: string) => JSON.parse(readFileSync(path.join(__dirname, "..", "public", "data", fichier), "utf8")) as T;

type Kpis = { derniere_annee: Record<string, number> & { annee: number } };
type Index = { modeles: { id: string }[] };

const fr = (v: number) => new Intl.NumberFormat("fr-FR").format(v);

/**
 * Ouvre l'accueil sans animation : le défilement fluide (Lenis) anime les ancres, ce qui rendrait les positions aléatoires.
 * `about:blank` force un vrai chargement, même si seule l'ancre change.
 */
async function ouvrir(page: Page, adresse = "/") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto(adresse);
}

// Le vrai rapport dépend de Microsoft (connexion, réseau) : page de remplacement.
test.beforeEach(async ({ page }) => {
  await page.route("https://app.powerbi.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Rapport de test</title>" }));
});

test("accueil : titre, bornes, modèles, KPI et console propre @mobile", async ({ page }) => {
  const erreurs: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") erreurs.push(m.text());
  });
  page.on("pageerror", (e) => erreurs.push(e.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Chaque lumière\s*est une collision\./);

  // Quatre points kilométriques, numérotés de 01 à 04.
  const bornes = page.getByText(/^Point kilométrique 0[1-4] —/);
  await expect(bornes).toHaveCount(4);

  // Une réponse sans quitter l'accueil, puis le chemin vers toutes les questions.
  await expect(page.getByTestId("reponse-rapide")).toContainText(/Environ \d+ collisions/, { timeout: 45_000 });
  const index = lire<Index>("modeles/index.json");
  expect(index.modeles).toHaveLength(13);
  await expect(page.getByRole("link", { name: "Voir les 13 questions" })).toHaveAttribute("href", CHEMIN_ACCUEIL_THEMES);

  // Les compteurs affichent exactement les valeurs de kpis_uk.json (texte lisible par les lecteurs d'écran).
  const an = lire<Kpis>("kpis_uk.json").derniere_annee;
  const bande = page.locator(".kpi-bande article");
  await expect(bande).toHaveCount(4);
  for (const [i, cle] of ["collisions", "ksi", "victimes", "vehicules"].entries()) {
    await expect(bande.nth(i).locator(".sr-only")).toHaveText(fr(an[cle]));
  }
  await expect(page.getByRole("heading", { name: `La route britannique en ${an.annee}` })).toBeVisible();

  // La carte 3D, les profils types et le copilote restent accessibles depuis la page.
  for (const chemin of [CHEMIN_CARTE_UK, CHEMIN_CLUSTERS, "/copilote"]) await expect(page.locator(`main a[href="${chemin}"]`).first(), chemin).toBeVisible();

  // Échange enregistré du copilote, rejouable.
  await expect(page.getByRole("link", { name: /Poser cette question/ })).toHaveAttribute("href", /^\/copilote\?q=/);

  await page.waitForLoadState("networkidle");
  expect(erreurs).toEqual([]);
});

test("accueil : les cinq thèmes et le tableau de bord « Vue d'ensemble » @mobile", async ({ page }) => {
  await ouvrir(page);

  // Une carte par thème : le bon lien, le nombre de questions, et une cible confortable au doigt.
  const themes = page.locator(`#${ANCRE_THEMES}`);
  await expect(themes.locator("a[data-lien-theme]")).toHaveCount(5);
  for (const t of THEMES) {
    const carte = themes.getByRole("listitem").filter({ has: page.getByRole("link", { name: t.titre, exact: true }) });
    await expect(carte.getByRole("link")).toHaveAttribute("href", t.href);
    await expect(carte).toContainText(t.description);
    await expect(carte).toContainText(`${t.questions.length} questions`);
    // Toute la carte est cliquable, pas seulement le titre.
    await carte.scrollIntoViewIfNeeded();
    const recouvre = await carte.evaluate((li) => {
      const r = li.getBoundingClientRect();
      const cible = document.elementFromPoint(r.left + 24, r.bottom - 12)?.closest("a");
      return { href: cible?.getAttribute("href"), hauteur: r.height };
    });
    expect(recouvre.href, t.titre).toBe(t.href);
    expect(recouvre.hauteur).toBeGreaterThanOrEqual(44);
  }

  // La page « Home » du rapport, avec l'écart entre le site et le rapport.
  const ensemble = page.locator(`#${ANCRE_VUE_ENSEMBLE}`);
  await expect(ensemble.locator('[data-tableau="home"]')).toBeVisible();
  await expect(ensemble.getByRole("region", { name: /^Rapport Power BI/ })).toBeVisible();
  const ecart = ensemble.getByTestId("ecart-rapport");
  await ecart.locator("summary").click();
  await expect(ecart.getByRole("table")).toContainText(fr(lire<Kpis>("kpis_uk.json").derniere_annee.collisions));

  // Aucun lien vers les anciennes adresses, menu et pied de page compris.
  await expect(page.locator('a[href^="/predire"], a[href^="/explorer"]')).toHaveCount(0);
});

test("accueil : les boutons du héros et les ancres mènent à leur section @mobile", async ({ page }) => {
  await ouvrir(page);
  await page.getByRole("link", { name: "Voir les données" }).click();
  await expect(page.locator(`#${ANCRE_THEMES}`).getByRole("heading", { level: 2 })).toBeInViewport();
  await ouvrir(page);
  await page.getByRole("link", { name: "Poser une question" }).click();
  await expect(page.getByRole("group", { name: "Choisir un moment" })).toBeInViewport();
  await ouvrir(page, `/#${ANCRE_VUE_ENSEMBLE}`);
  await expect(page.locator(`#${ANCRE_VUE_ENSEMBLE}`).getByRole("heading", { level: 3 }).first()).toBeInViewport();
});

/* ------------------------------------------------------------------ défilement fluide et premiers clics (animations actives) */

test("accueil : activer le défilement fluide ne recrée pas la page @mobile", async ({ page }) => {
  // Le premier exemplaire de chaque carte est retenu dès qu'il entre dans le document, avant l'hydratation.
  await page.addInitScript(() => {
    const cartes = new Map<string, Element>();
    Object.assign(window, { cartesInitiales: cartes });
    new MutationObserver(() => {
      for (const a of document.querySelectorAll("a[data-lien-theme]")) {
        const cle = a.getAttribute("data-lien-theme")!;
        if (!cartes.has(cle)) cartes.set(cle, a);
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/(^|\s)lenis(\s|$)/);
  await page.waitForLoadState("networkidle");
  const conservees = await page.evaluate(() =>
    [...(window as unknown as { cartesInitiales: Map<string, Element> }).cartesInitiales].filter(([, a]) => a.isConnected).map(([cle]) => cle),
  );
  expect(conservees.sort()).toEqual(THEMES.map((t) => t.slug).sort());
});

test("accueil : pas de défilement fluide si l’utilisateur réduit les animations", async ({ page }) => {
  await ouvrir(page);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("html")).not.toHaveClass(/(^|\s)lenis(\s|$)/);
});

for (const t of THEMES) {
  test(`accueil : un clic donné dès l’apparition de la carte n’est pas perdu · ${t.titre} @mobile`, async ({ page }) => {
    test.setTimeout(120_000);
    // Trois essais ; un seul clic à chaque fois, sans attendre la fin du chargement.
    for (let essai = 1; essai <= 3; essai++) {
      await page.goto("about:blank");
      await page.goto("/", { waitUntil: "commit" });
      await page.locator(`a[data-lien-theme="${t.slug}"]`).click();
      // Seul le changement d'adresse prouve le clic : ne pas attendre la fin de chargement de la page d'arrivée.
      await page.waitForURL((u) => u.pathname === t.href, { waitUntil: "commit" });
      await expect(page.getByRole("heading", { level: 1, name: t.titre })).toBeVisible();
    }
  });
}
