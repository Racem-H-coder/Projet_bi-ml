import { expect, test, type Page } from "@playwright/test";

/**
 * Parcours du copilote. Sans clé d'API, l'API tourne en mode démo : les questions guidées interrogent les vrais
 * outils (KPI, modèles, clusters) et la réponse est rédigée à partir de leurs seuls résultats.
 * Les cas d'erreur (API injoignable, flux en erreur, annulation) sont simulés par interception réseau.
 */

const BILAN = "Quel est le dernier bilan des collisions au Royaume-Uni ?";
const NUIT = "De nuit, sous la pluie, sur une route à 60 mph : quel risque qu’une collision soit grave ? Et de jour, par temps sec ?";

const question = (page: Page, texte: string) => page.getByRole("navigation", { name: "Questions guidées" }).getByRole("button", { name: texte });

test("question guidée : itinéraire, sources, lien, historique et effacement @mobile", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/copilote");
  await expect(page.getByRole("status").filter({ hasText: "Mode démo" })).toBeVisible();
  await question(page, BILAN).click();

  const itineraire = page.getByRole("list", { name: "Itinéraire des outils consultés" });
  await expect(itineraire.getByText("Lit les indicateurs du Royaume-Uni")).toBeVisible();
  await expect(itineraire.getByText(/\d ms$/).first()).toBeVisible();
  await expect(page.getByText("Source · kpis_uk.json")).toBeVisible();
  await expect(page.getByRole("link", { name: /tableau de bord « Collisions »/ })).toHaveAttribute("href", "/explorer/tableaux-de-bord/collision");
  await expect(page.getByText(/^Mode démo · mise en forme des résultats/)).toBeVisible();
  await expect(page.getByText("Consultation terminée")).toBeAttached();

  // L'historique de session survit au rechargement.
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText("Source · kpis_uk.json")).toBeVisible();
  await page.getByRole("button", { name: "Effacer" }).click();
  await expect(page.getByRole("heading", { name: "À votre écoute" })).toBeVisible();
});

test("question guidée de prédiction : jauge, comparaison et lien pré-rempli", async ({ page }) => {
  // Le calcul des facteurs d’influence est lent au premier appel (modèle froid).
  test.setTimeout(120_000);
  await page.goto("/copilote");
  await question(page, NUIT).click();
  await expect(page.getByText("Interroge le modèle Collision UK — Classification de la gravité")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ouvrir dans Prédire (pré-rempli)" })).toHaveAttribute(
    "href",
    "/predire/collision/classification?light_conditions=4&weather_conditions=2&road_surface_conditions=2&speed_limit=60",
    { timeout: 60_000 },
  );
  await expect(page.getByRole("img", { name: /^Probabilité.{1,3}Grave ou mortelle/ })).toBeVisible();
  await expect(page.getByText("Source · modèle collision_classification").first()).toBeVisible();
});

test("mode démo : une question libre est refusée côté client avec une explication", async ({ page }) => {
  await page.goto("/copilote");
  await expect(page.getByRole("status").filter({ hasText: "Mode démo" })).toBeVisible();
  const champ = page.getByLabel("Votre question");
  await champ.fill("Quelle est la capitale de la France ?");
  await champ.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "seules les questions guidées" })).toBeVisible();
});

test("?q= pré-remplit le champ de saisie", async ({ page }) => {
  await page.goto(`/copilote?q=${encodeURIComponent(BILAN)}`);
  await expect(page.getByLabel("Votre question")).toHaveValue(BILAN);
});

test("API injoignable : état explicite et bouton Réessayer", async ({ page }) => {
  await page.route("**/copilote/suggestions", (r) => r.abort("connectionrefused"));
  await page.goto("/copilote");
  await expect(page.getByRole("status").filter({ hasText: "API injoignable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Réessayer" })).toBeVisible();
});

test("flux en erreur : message et bouton Relancer", async ({ page }) => {
  await page.route("**/copilote/chat", (r) =>
    r.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
      body: 'event: debut\ndata: {"mode": "demo", "modele": null, "question": "x"}\n\nevent: erreur\ndata: {"code": "delai", "message": "Délai dépassé."}\n\n',
    }),
  );
  await page.goto("/copilote");
  await question(page, BILAN).click();
  const alerte = page.getByRole("alert").filter({ hasText: "Délai dépassé." });
  await expect(alerte).toBeVisible();
  await expect(alerte.getByRole("button", { name: "Relancer" })).toBeVisible();
});

test("avec une clé Groq : question libre envoyée, service nommé", async ({ page }) => {
  await page.route("**/copilote/suggestions", async (r) => {
    const reponse = await r.fetch();
    await r.fulfill({ response: reponse, json: { ...(await reponse.json()), mode: "groq", modele: "openai/gpt-oss-120b" } });
  });
  let recu: { question?: string; guide?: string } = {};
  await page.route("**/copilote/chat", (r) => {
    recu = r.request().postDataJSON();
    return r.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
      body: 'event: debut\ndata: {"mode": "groq", "modele": "openai/gpt-oss-120b", "question": "x"}\n\nevent: texte\ndata: {"texte": "Réponse libre."}\n\nevent: fin\ndata: {"duree_ms": 900, "appels": 0}\n\n',
    });
  });
  await page.goto("/copilote");
  await expect(page.getByRole("status").filter({ hasText: "Groq · openai/gpt-oss-120b" })).toBeVisible();
  await page.getByLabel("Votre question").fill("Les motos sont-elles plus exposées ?");
  await page.getByLabel("Votre question").press("Enter");
  await expect(page.getByText("Réponse libre.")).toBeVisible();
  await expect(page.getByText(/^Groq · outils du projet/)).toBeVisible();
  expect(recu.question).toBe("Les motos sont-elles plus exposées ?");
  expect(recu.guide).toBeUndefined();
});

test("annulation d'une consultation en cours", async ({ page }) => {
  await page.route("**/copilote/chat", async (r) => {
    await new Promise((fin) => setTimeout(fin, 8000));
    await r.abort().catch(() => undefined);
  });
  await page.goto("/copilote");
  await question(page, BILAN).click();
  await page.getByRole("button", { name: "Arrêter la consultation" }).click();
  await expect(page.getByText("Consultation interrompue.")).toBeVisible();
});

test("panneau latéral : clavier, Échap et lien plein écran @mobile", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/methodologie");
  const bouton = page.getByRole("button", { name: "Ouvrir le copilote", exact: true });
  const panneau = page.getByRole("dialog");
  // Le bouton est rendu côté serveur : on réessaie le clic tant que l’hydratation n’est pas terminée.
  await expect(async () => {
    await bouton.click();
    await expect(panneau).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(panneau.getByRole("link", { name: "Plein écran" })).toHaveAttribute("href", "/copilote");
  // La conversation du panneau est chargée à la demande, puis lit les suggestions de l’API.
  await expect(panneau.getByRole("status").filter({ hasText: "Mode démo" })).toBeVisible({ timeout: 45_000 });
  await expect(panneau.getByRole("navigation", { name: "Questions guidées" }).getByRole("button").first()).toBeVisible();
  // Piège de focus : la tabulation reste dans le panneau.
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  expect(await panneau.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panneau).toHaveCount(0);
  await expect(bouton).toBeFocused();
});
