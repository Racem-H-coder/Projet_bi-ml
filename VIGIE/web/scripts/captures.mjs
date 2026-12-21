// Captures d'écran pour la relecture visuelle.
// Usage : node scripts/captures.mjs <dossier_sortie> <chemin[,chemin…]> [largeurs=1440,390] [--jour] [--viewport] [--attente=ms]
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const [, , sortie = ".captures", chemins = "/", largeursArg = "1440,390", ...options] = process.argv;
const base = process.env.BASE_URL ?? "http://localhost:3000";
const jour = options.includes("--jour");
const viewportSeul = options.includes("--viewport");
const attente = Number((options.find((o) => o.startsWith("--attente=")) ?? "--attente=1200").split("=")[1]);
const largeurs = largeursArg.split(",").map(Number);

await mkdir(sortie, { recursive: true });
const navigateur = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const largeur of largeurs) {
  const contexte = await navigateur.newContext({
    viewport: { width: largeur, height: largeur < 600 ? 844 : 900 },
    // Pleine page mobile en densité 1 : au-delà de 16 384 px de haut, la capture se répète (limite de texture)
    deviceScaleFactor: largeur < 600 && viewportSeul ? 2 : 1,
    isMobile: largeur < 600,
    hasTouch: largeur < 600,
    locale: "fr-FR",
    reducedMotion: options.includes("--immobile") ? "reduce" : "no-preference",
  });
  if (jour) await contexte.addInitScript(() => localStorage.setItem("vigie-theme", "jour"));
  const page = await contexte.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(`pageerror: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && erreurs.push(`console: ${m.text().slice(0, 300)}`));
  for (const chemin of chemins.split(",")) {
    await page.goto(base + chemin, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => erreurs.push(`goto ${chemin}: ${e.message}`));
    await page.waitForTimeout(attente);
    if (!viewportSeul) {
      // Fait défiler toute la page pour déclencher les animations d'entrée, puis revient en haut
      await page.evaluate(async () => {
        const pas = window.innerHeight * 0.8;
        for (let y = 0; y < document.documentElement.scrollHeight; y += pas) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 120));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(900);
    }
    const nom = (chemin.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "accueil") + `_${largeur}${jour ? "_jour" : ""}.png`;
    await page.screenshot({ path: path.join(sortie, nom), fullPage: !viewportSeul, timeout: 120000 });
    console.log(`${nom}${erreurs.length ? "  ⚠ " + erreurs.join(" | ") : ""}`);
    erreurs.length = 0;
  }
  await contexte.close();
}
await navigateur.close();
