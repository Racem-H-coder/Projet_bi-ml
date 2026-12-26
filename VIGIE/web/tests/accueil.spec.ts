import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

/** Page d'accueil : structure (titre, 4 bornes PK), essai rapide, liens, chiffres fidèles aux JSON générés. */

const lire = <T>(fichier: string) => JSON.parse(readFileSync(path.join(__dirname, "..", "public", "data", fichier), "utf8")) as T;

type Kpis = { derniere_annee: Record<string, number> & { annee: number } };
type Index = { modeles: { id: string }[] };

const fr = (v: number) => new Intl.NumberFormat("fr-FR").format(v);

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
  await expect(page.getByRole("link", { name: "Voir les 13 questions" })).toHaveAttribute("href", "/predire");

  // Les compteurs affichent exactement les valeurs de kpis_uk.json (texte lisible par les lecteurs d'écran).
  const an = lire<Kpis>("kpis_uk.json").derniere_annee;
  const bande = page.locator(".kpi-bande article");
  await expect(bande).toHaveCount(4);
  for (const [i, cle] of ["collisions", "ksi", "victimes", "vehicules"].entries()) {
    await expect(bande.nth(i).locator(".sr-only")).toHaveText(fr(an[cle]));
  }
  await expect(page.getByRole("heading", { name: `La route britannique en ${an.annee}` })).toBeVisible();

  // Les trois espaces restent accessibles depuis la page.
  for (const chemin of ["/predire", "/explorer", "/explorer/tableaux-de-bord", "/explorer/clusters", "/copilote"])
    await expect(page.locator(`main a[href="${chemin}"]`).first(), chemin).toBeVisible();

  // Échange enregistré du copilote, rejouable.
  await expect(page.getByRole("link", { name: /Poser cette question/ })).toHaveAttribute("href", /^\/copilote\?q=/);

  await page.waitForLoadState("networkidle");
  expect(erreurs).toEqual([]);
});
