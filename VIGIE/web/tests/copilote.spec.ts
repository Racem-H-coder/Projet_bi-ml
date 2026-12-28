import { expect, test, type Page } from "@playwright/test";
import { lienCopilote, texteActuel } from "../src/components/copilote/liens";

/**
 * Parcours du copilote. Sans clé d'API, l'API tourne en mode démo : les questions guidées interrogent les vrais
 * outils (KPI, modèles, clusters) et la réponse est rédigée à partir de leurs seuls résultats.
 * Les cas d'erreur (API injoignable, flux en erreur, annulation) sont simulés par interception réseau.
 */

const BILAN = "Quel est le dernier bilan des collisions au Royaume-Uni ?";
const NUIT = "De nuit, sous la pluie, sur une route à 60 mph : quel risque qu’une collision soit grave ? Et de jour, par temps sec ?";

const HORAIRE = "Combien de collisions attendre un vendredi d’octobre à 17 h au Royaume-Uni ?";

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
  await expect(page.getByRole("link", { name: /tableau de bord « Collisions »/ })).toHaveAttribute("href", "/collisions");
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
  const lien = page.getByRole("link", { name: "Ouvrir la question (pré-remplie)" });
  await expect(lien).toBeVisible({ timeout: 60_000 });
  const adresse = new URL((await lien.getAttribute("href"))!, "http://localhost");
  expect(adresse.pathname + adresse.hash).toBe("/collisions#predire");
  expect(Object.fromEntries(adresse.searchParams)).toEqual({
    question: "collision_classification",
    light_conditions: "4",
    weather_conditions: "2",
    road_surface_conditions: "2",
    speed_limit: "60",
  });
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

// Le lien mène à la page déjà affichée, que le panneau recouvrait : il doit se fermer, et la question s'ouvrir avec ses réglages.
// L'adresse ne garde que les réglages différents des valeurs par défaut du modèle : ceux de « vendredi, octobre, 17 h » SONT ces
// valeurs, ils quittent donc l'adresse une fois le formulaire rempli (et remplacent bien ceux de départ).
for (const { cas, depart, demande, modele, reglages, dansAdresse, reponse } of [
  {
    cas: "autre question du thème",
    depart: "/collisions",
    demande: NUIT,
    modele: "collision_classification",
    reglages: { light_conditions: "4", weather_conditions: "2", road_surface_conditions: "2", speed_limit: "60" },
    dansAdresse: true,
    reponse: /Risque de gravité (élevé|faible)/,
  },
  {
    cas: "même question, autres réglages",
    depart: "/collisions?question=collision_regression&day_of_week=2&hour=3&month=1",
    demande: HORAIRE,
    modele: "collision_regression",
    reglages: { day_of_week: "6", hour: "17", month: "10" },
    dansAdresse: false,
    // Le nombre est un compteur animé : son texte suit « Environ » sans espace.
    reponse: /Environ\s*\d+/,
  },
]) {
  test(`panneau latéral : un lien vers la page affichée ferme le panneau et montre la réponse · ${cas} @mobile`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.route("https://app.powerbi.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Rapport de test</title>" }));
    await page.goto(depart);
    const ouverte = page.locator("[data-question-ouverte]");
    const resultat = page.getByTestId("resultat");
    await expect(ouverte).toHaveAttribute("data-question-ouverte", "collision_regression");
    await expect(resultat).toHaveAttribute("data-prediction", /./, { timeout: 45_000 });
    const avant = await resultat.getAttribute("data-prediction");

    await page.getByRole("button", { name: "Ouvrir le copilote", exact: true }).click();
    const panneau = page.getByRole("dialog");
    await panneau.getByRole("navigation", { name: "Questions guidées" }).getByRole("button", { name: demande }).click({ timeout: 45_000 });
    const lien = panneau.getByRole("link", { name: "Ouvrir la question (pré-remplie)" });
    await expect(lien).toBeVisible({ timeout: 60_000 });
    const adresse = new URL((await lien.getAttribute("href"))!, "http://localhost");
    expect(adresse.pathname + adresse.hash).toBe("/collisions#predire");
    expect(Object.fromEntries(adresse.searchParams)).toEqual({ question: modele, ...reglages });
    await expect(panneau.getByText("Consultation terminée")).toBeAttached({ timeout: 45_000 });
    await lien.click();

    await expect(panneau).toHaveCount(0);
    await expect(ouverte).toHaveAttribute("data-question-ouverte", modele);
    for (const [nom, valeur] of Object.entries(reglages)) {
      await expect(page.locator(`[data-champ="${nom}"]`), nom).toHaveAttribute("data-valeur", valeur, { timeout: 45_000 });
    }
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).hash).toBe("/collisions#predire");
    await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ question: modele, ...(dansAdresse ? reglages : {}) });
    await expect(resultat).toContainText(reponse, { timeout: 45_000 });
    await expect(resultat).not.toHaveAttribute("data-prediction", avant!);
    await expect(resultat).toBeInViewport({ ratio: 0.5 });
  });
}

/* ------------------------------------------------------------------ liens à l'ancien contrat d'URL de l'API */

test("liens : libellé d’après la destination, celui de l’API quand il reste juste", () => {
  const cas: [lien: string, titre: string, libelle: string][] = [
    ["/predire/metro/regression?hour=8", "Ouvrir dans Prédire (pré-rempli)", "Ouvrir la question (pré-remplie)"],
    ["/predire/collision/classification", "Ouvrir dans Prédire", "Ouvrir la question"],
    ["/predire", "Ouvrir le catalogue Prédire", "Voir les thèmes"],
    ["/explorer", "Ouvrir l'espace Explorer", "Voir les thèmes"],
    ["/explorer/tableaux-de-bord", "Ouvrir le rapport Power BI", "Voir les thèmes"],
    ...[
      ["/explorer/tableaux-de-bord/home", "Ouvrir le tableau de bord « Vue d'ensemble »"],
      ["/explorer/tableaux-de-bord/collision", "Ouvrir le tableau de bord « Collisions »"],
      ["/explorer/carte-uk", "Ouvrir la carte 3D du Royaume-Uni"],
      ["/explorer/chicago", "Ouvrir la carte de Chicago"],
      ["/explorer/metro", "Ouvrir la surface 3D Metro I-94"],
      ["/explorer/clusters", "Ouvrir les profils de clustering"],
      ["/explorer/clusters/chicago?algo=gmm", "Ouvrir les profils de clustering"],
      ["/methodologie", "Ouvrir la méthodologie"],
    ].map(([lien, titre]): [string, string, string] => [lien, titre, titre]),
  ];
  for (const [lien, titre, libelle] of cas) {
    const r = lienCopilote({ lien, titre });
    expect(r.libelle, lien).toBe(libelle);
    expect(r.href, lien).not.toMatch(/^\/(explorer|predire)/);
  }
});

test("texte : les anciennes adresses internes sont mises à jour, le reste est intact", () => {
  expect(texteActuel("Voir `/explorer/clusters/chicago?algo=gmm`.")).toBe("Voir `/clusters/chicago?algo=gmm`.");
  expect(texteActuel("[ici](/predire/metro/regression?hour=8), ou /explorer/carte-uk.")).toBe(
    "[ici](/trafic-et-villes?question=metro_regression&hour=8#predire), ou /collisions/carte.",
  );
  for (const t of ["https://exemple.org/predire/metro/regression", "/predire-tout", "à prédire/explorer", "/explorer/inconnu", "5 524 véh/h"]) {
    expect(texteActuel(t)).toBe(t);
  }
});

test("historique de session à l’ancien format : liens de carte, de catalogue et de texte mis à jour", async ({ page }) => {
  const metrique = { nom: "MAE", valeur: 1, baseline: 2, sens: "bas" };
  const tour = {
    id: "ancien",
    question: "Question d’une session précédente",
    etat: "termine",
    mode: "claude",
    duree_ms: 1,
    reponse: "Voir [les groupes](/explorer/clusters/chicago) et [ailleurs](https://exemple.org/predire).",
    etapes: [
      {
        id: "a",
        outil: "list_models",
        libelle: "Consulte le registre des modèles",
        duree_ms: 1,
        donnees: {
          type: "catalogue",
          source: "api/registry/models.yaml",
          titre: "Modèles disponibles",
          nombre: 1,
          modeles: [
            { id: "metro_regression", titre: "Trafic", dataset: "metro", tache: "regression", cible: "x", metrique, lien: "/predire/metro/regression" },
          ],
        },
      },
      {
        id: "b",
        outil: "open_page",
        libelle: "Prépare le lien vers la page",
        duree_ms: 1,
        donnees: { type: "lien", source: "contrat d'URL du site", titre: "Ouvrir le catalogue Prédire", lien: "/predire", espace: "predire" },
      },
    ],
  };
  await page.addInitScript((t) => sessionStorage.setItem("vigie.copilote.session.v2", JSON.stringify([t])), tour);
  await page.goto("/copilote");
  const article = page.locator("#tour-ancien");
  await expect(article.getByRole("link", { name: "Trafic" })).toHaveAttribute("href", "/trafic-et-villes?question=metro_regression#predire");
  await expect(article.getByRole("link", { name: "Voir les thèmes" })).toHaveAttribute("href", "/#themes");
  await expect(article.getByRole("link", { name: "les groupes" })).toHaveAttribute("href", "/clusters/chicago");
  // Une adresse externe n'est jamais rendue comme un lien.
  await expect(article.getByRole("link")).toHaveCount(3);
});
