import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { BasculeThemeScript } from "@/components/layout/BasculeThemeScript";
import { CopiloteFab } from "@/components/layout/CopiloteFab";
import { Footer } from "@/components/layout/Footer";
import { Nav } from "@/components/layout/Nav";
import { Providers } from "@/components/layout/Providers";
import { Tunnel } from "@/components/layout/Tunnel";
import { site } from "@/config/site";
import { StatutApi } from "@/components/layout/StatutApi";
import "./globals.css";
import "./editorial.css";

// Quatre polices variables auto-hébergées dans public/fonts (voir public/fonts/LICENCES.md) :
// Clash Display et Satoshi (Fontshare), Overpass et JetBrains Mono (Google Fonts, sous-ensemble latin).
const policeTitre = localFont({
  src: "../../public/fonts/ClashDisplay-Variable.woff2",
  variable: "--police-titre",
  weight: "200 700",
  display: "swap",
  preload: true,
  fallback: ["Arial Narrow", "system-ui", "sans-serif"],
});
const policeTexte = localFont({
  src: "../../public/fonts/Satoshi-Variable.woff2",
  variable: "--police-texte",
  weight: "300 900",
  display: "swap",
  preload: true,
  fallback: ["Inter", "system-ui", "sans-serif"],
});
const policeSignal = localFont({
  src: "../../public/fonts/Overpass-Variable-latin.woff2",
  variable: "--police-signal",
  weight: "100 900",
  display: "swap",
  preload: true,
  fallback: ["Arial Narrow", "system-ui", "sans-serif"],
});
const policeMono = localFont({
  src: "../../public/fonts/JetBrainsMono-Variable-latin.woff2",
  variable: "--police-mono",
  weight: "100 800",
  display: "swap",
  preload: false,
  fallback: ["ui-monospace", "Cascadia Mono", "Consolas", "monospace"],
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: site.titre, template: `%s — ${site.nom}` },
  description: site.description,
  applicationName: site.nom,
  authors: [{ name: "Équipe Road Safety — ESPRIT" }],
  keywords: ["sécurité routière", "data warehouse", "machine learning", "Power BI", "clustering", "ESPRIT", "collisions"],
  openGraph: {
    type: "website",
    images: [{ url: "/partage.jpg", width: 1200, height: 630, alt: "VIGIE · Intelligence routière" }],
    locale: "fr_FR",
    siteName: site.titre,
    title: site.titre,
    description: site.description,
  },
  twitter: { card: "summary_large_image", title: site.titre, description: site.description },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0A0C0F" },
    { media: "(prefers-color-scheme: light)", color: "#0A0C0F" },
  ],
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fr" className={`${policeTitre.variable} ${policeTexte.variable} ${policeSignal.variable} ${policeMono.variable}`} suppressHydrationWarning>
      <head>
        <BasculeThemeScript />
      </head>
      <body>
        <Providers>
          <Nav />
          <main id="contenu" tabIndex={-1} className="outline-none">
            {children}
          </main>
          <StatutApi />
          <Footer />
          <CopiloteFab />
          <Tunnel />
        </Providers>
        <div className="vignette" aria-hidden />
        <div className="grain" aria-hidden />
      </body>
    </html>
  );
}
