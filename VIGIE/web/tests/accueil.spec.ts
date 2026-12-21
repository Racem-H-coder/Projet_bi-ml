import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

/** Page d'accueil : structure (titre, 6 bornes PK), liens vers les 12 modèles, chiffres fidèles aux JSON générés. */

const lire = <T>(fichier: string) => JSON.parse(readFileSync(path.join(__dirname, "..", "public", "data", fichier), "utf8")) as T;

type Kpis = { derniere_annee: Record<string, number> & { annee: number } };
type Index = { modeles: { id: string; dataset: string; task: string; title: string }[] };

const fr = (v: number) => new Intl.NumberFormat("fr-FR").format(v);

test("accueil : titre, bornes, modèles, KPI et console propre @mobile", async ({ page }) => {
  const erreurs: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") erreurs.push(m.text());
  });
  page.on("pageerror", (e) => erreurs.push(e.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Chaque lumière\s*est une collision\./);

  // Six points kilométriques, numérotés de 01 à 06.
  const bornes = page.getByText(/^Point kilométrique 0[1-6] —/);
  await expect(bornes).toHaveCount(6);

  // Les 12 instruments du tableau de bord pointent vers une page Prédire valide.
  const index = lire<Index>("modeles/index.json");
  expect(index.modeles).toHaveLength(12);
  const instruments = page.locator("a.instrument-modele");
  await expect(instruments).toHaveCount(12);
  const liens = await instruments.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(new Set(liens)).toEqual(new Set(index.modeles.map((m) => `/predire/${m.dataset}/${m.task}`)));
  for (const m of index.modeles) {
    await expect(page.locator(`a.instrument-modele[href="/predire/${m.dataset}/${m.task}"]`)).toContainText(m.title);
  }

  // Les compteurs affichent exactement les valeurs de kpis_uk.json (texte lisible par les lecteurs d'écran).
  const an = lire<Kpis>("kpis_uk.json").derniere_annee;
  const bande = page.locator(".kpi-bande article");
  await expect(bande).toHaveCount(4);
  for (const [i, cle] of ["collisions", "ksi", "victimes", "vehicules"].entries()) {
    await expect(bande.nth(i).locator(".sr-only")).toHaveText(fr(an[cle]));
  }
  await expect(page.getByRole("heading", { name: `La route britannique en ${an.annee}` })).toBeVisible();

  // Portiques : les trois panneaux mènent aux trois espaces (sur mobile, seul le panneau actif est affiché).
  const portiques = page.getByRole("navigation", { name: "Changer d’espace" });
  await expect(portiques).toHaveCount(3);
  const sorties = await portiques.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(new Set(sorties)).toEqual(new Set(["/explorer", "/predire", "/copilote"]));
  for (const [i, nom] of [/Explorer/, /Prédire/, /Copilote/].entries()) {
    await expect(portiques.nth(i).getByRole("link", { name: nom })).toBeVisible();
  }

  // Échange enregistré du copilote, rejouable.
  await expect(page.getByRole("link", { name: /Poser cette question/ })).toHaveAttribute("href", /^\/copilote\?q=/);

  await page.waitForLoadState("networkidle");
  expect(erreurs).toEqual([]);
});
