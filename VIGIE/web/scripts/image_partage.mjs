// Génère public/partage.jpg (image Open Graph 1200 × 630) avec les polices et l'image du site.
// Usage : serveur Next lancé sur http://localhost:3000, puis `node scripts/image_partage.mjs`.
import { chromium } from "@playwright/test";
import path from "node:path";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const sortie = path.resolve("public/partage.jpg");

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
@font-face{font-family:Clash;src:url(${base}/fonts/ClashDisplay-Variable.woff2) format("woff2");font-weight:200 700}
@font-face{font-family:Satoshi;src:url(${base}/fonts/Satoshi-Variable.woff2) format("woff2");font-weight:300 900}
@font-face{font-family:Overpass;src:url(${base}/fonts/Overpass-Variable-latin.woff2) format("woff2");font-weight:100 900}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#0a0c0f;color:#f3f1ea;font-family:Satoshi;overflow:hidden;position:relative}
.fond{position:absolute;inset:0;background:url(${base}/route-nuit.webp) center 62%/cover}
.voile{position:absolute;inset:0;background:linear-gradient(90deg,#0a0c0f 0%,rgba(10,12,15,.88) 38%,rgba(10,12,15,.1) 75%)}
.texte{position:absolute;left:72px;top:84px;width:660px}
.sur{font-family:Overpass;font-weight:700;letter-spacing:.18em;font-size:20px;color:#ffb020;text-transform:uppercase}
h1{font-family:Clash;font-weight:600;font-size:78px;line-height:1;letter-spacing:-.02em;margin-top:26px;word-spacing:.07em}
h1 em{font-style:normal;color:#ffb020}
p{margin-top:28px;font-size:25px;line-height:1.4;color:#c5ccd3;max-width:30ch}
.portique{position:absolute;left:72px;bottom:64px;display:flex;gap:12px}
.portique span{font-family:Overpass;font-weight:800;letter-spacing:.14em;font-size:17px;padding:11px 18px;border:2px solid #f3f1ea;border-radius:6px}
.b{background:#1d4e9e}.v{background:#00703c}.c{background:#35e0d2;color:#04201d;border-color:#35e0d2!important}
.logo{position:absolute;right:64px;top:56px;font-family:Clash;font-weight:600;font-size:34px;letter-spacing:.02em}
.logo i{font-style:normal;color:#ffb020}
</style></head><body>
<div class="fond"></div><div class="voile"></div>
<div class="logo">V<i>i</i>GIE</div>
<div class="texte"><div class="sur">VIGIE · Intelligence routière</div>
<h1>Chaque lumière est une <em>collision.</em></h1>
<p>Data warehouse, Power BI et apprentissage automatique sur la sécurité routière.</p></div>
<div class="portique"><span class="b">EXPLORER</span><span class="v">PRÉDIRE</span><span class="c">COPILOTE</span></div>
</body></html>`;

const navigateur = await chromium.launch();
const page = await navigateur.newPage({ viewport: { width: 1200, height: 630 } });
// Même origine que le site, sinon les polices sont refusées (CORS).
await page.goto(base + "/robots.txt");
await page.setContent(html, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: sortie, type: "jpeg", quality: 88 });
await navigateur.close();
console.log("Image de partage écrite :", sortie);
