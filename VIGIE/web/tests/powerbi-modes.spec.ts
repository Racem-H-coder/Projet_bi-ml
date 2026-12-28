import { test, expect } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PowerBIScreen } from "@/components/explorer/PowerBIScreen";
import { adresseIntegrable, pagesPowerBi, type ModePowerBi } from "@/config/powerbi";

const rapport = pagesPowerBi[0];

for (const mode of ["attente", "public", "secure", "images"] as ModePowerBi[]) {
  test("Écran Power BI en mode " + mode, async ({ page }) => {
    await page.route("https://app.powerbi.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Rapport de test</title>" }));
    await page.setContent(
      renderToStaticMarkup(
        createElement(PowerBIScreen, {
          mode,
          rapport: mode === "attente" ? "" : "https://app.powerbi.com/view?r=rapport-test",
          page: rapport,
          image: mode === "images",
        }),
      ),
    );
    if (mode === "attente") {
      await expect(page.getByRole("heading", { name: "Signal en cours d’acquisition" })).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(page.getByText("Mise en service")).toBeVisible();
    } else if (mode === "images") {
      await expect(page.getByRole("button", { name: /Agrandir la figure/ })).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
    } else {
      const url = new URL((await page.locator("iframe").getAttribute("src"))!);
      expect(url.searchParams.get("pageName")).toBe(rapport.pageId);
      expect(url.searchParams.get("r")).toBe("rapport-test");
      await expect(page.getByRole("link", { name: /Ouvrir dans un nouvel onglet/ })).toHaveAttribute("href", url.href);
      if (mode === "secure") await expect(page.getByText(/compte Microsoft/)).toBeVisible();
    }
  });
}

test("Écran Power BI : sans URL valide, la mire locale remplace le rapport", async ({ page }) => {
  for (const url of ["", "javascript:alert(1)", "http://app.powerbi.com/view?r=x"]) {
    await page.setContent(renderToStaticMarkup(createElement(PowerBIScreen, { mode: "public", rapport: url, page: rapport, image: false, apercu: true })));
    const src = (await page.locator("iframe").getAttribute("src")) ?? "";
    expect(src.startsWith("/powerbi/_apercu.html"), url).toBe(true);
    await expect(page.getByText("Aperçu", { exact: true })).toBeVisible();
  }
});

test("Écran Power BI : mode images sans capture = écran de veille", async ({ page }) => {
  await page.setContent(renderToStaticMarkup(createElement(PowerBIScreen, { mode: "images", rapport: "", page: rapport, image: false })));
  await expect(page.getByRole("heading", { name: "Capture en attente" })).toBeVisible();
});

test("Écran Power BI : un lien de partage devient une adresse intégrable", () => {
  const id = "00000000-1111-2222-3333-444444444444",
    locataire = "55555555-6666-7777-8888-999999999999";
  const integre = new URL(adresseIntegrable(`https://app.powerbi.com/groups/me/reports/${id}/abc123?ctid=${locataire}&pbi_source=linkShare&bookmarkGuid=x`));
  expect(integre.origin + integre.pathname).toBe("https://app.powerbi.com/reportEmbed");
  expect(Object.fromEntries(integre.searchParams)).toEqual({ reportId: id, autoAuth: "true", ctid: locataire });
  // Lien public, lien déjà intégrable, autre site, texte vide : inchangés.
  for (const lien of ["https://app.powerbi.com/view?r=x", integre.href, `https://exemple.fr/groups/me/reports/${id}`, ""])
    expect(adresseIntegrable(lien)).toBe(lien);
});
