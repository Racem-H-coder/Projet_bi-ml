import { access } from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { pagesPowerBi, modePowerBi } from "@/config/powerbi";
import { lireKpis } from "@/lib/donnees";
import { constatsPage } from "@/lib/constats";
import { Entete } from "@/components/explorer/Entete";
import { VignetteTableau } from "@/components/explorer/Vignettes";
import { Barriere } from "@/components/ui/etats";

export const metadata: Metadata = {
  title: "Tableaux de bord",
  description: "Le rapport Power BI de sécurité routière du Royaume-Uni, page par page, avec les constats calculés sur les données DfT.",
};

const NOMS_MODE = { public: "Publication web", secure: "Intégration sécurisée", images: "Captures", attente: "En veille" } as const;

export default async function Page() {
  const k = await lireKpis();
  const mode = modePowerBi();
  const pages = await Promise.all(
    pagesPowerBi.map(async (p) => ({
      ...p,
      image: await access(path.join(process.cwd(), "public", "powerbi", p.slug + ".png")).then(
        () => true,
        () => false,
      ),
      cle: p.disponible ? constatsPage(p.slug, k)[0] : undefined,
    })),
  );
  const disponibles = pages.filter((p) => p.disponible);
  const prevues = pages.filter((p) => !p.disponible);
  return (
    <>
      <Entete
        titre="Tableaux de bord"
        description="Le rapport Power BI de l’équipe, page par page. Chaque écran est accompagné des constats calculés sur les fichiers DfT."
      />
      <div className="conteneur grid gap-12">
        <p className="ecran-etat">
          <span aria-hidden className={"ecran-voyant " + (mode === "attente" ? "est-veille" : "est-actif")} />
          <span className="signal">Intégration · {NOMS_MODE[mode]}</span>
          <span className="ecran-id chiffre">
            {disponibles.length} pages · DfT {k.meta.periode.debut}–{k.meta.periode.fin}
          </span>
        </p>
        <ol className="mur-ecrans">
          {disponibles.map((p, i) => (
            <li key={p.slug} className={i === 0 ? "mur-principal" : undefined}>
              <Link href={"/explorer/tableaux-de-bord/" + p.slug} className="tuile">
                <span className="tuile-ecran">
                  {p.image ? (
                    <Image src={"/powerbi/" + p.slug + ".png"} width={960} height={540} alt="" className="size-full object-cover" />
                  ) : (
                    <VignetteTableau slug={p.slug} k={k} />
                  )}
                  <span aria-hidden className="tuile-reflet" />
                </span>
                <span className="tuile-legende">
                  <span className="tuile-canal signal">
                    <span className="chiffre">{String(i + 1).padStart(2, "0")}</span> · {p.nomRapport}
                  </span>
                  <span className="tuile-titre">{p.titre} →</span>
                  {p.cle && (
                    <span className="tuile-cle">
                      <span className="chiffre">{p.cle.valeur}</span> {p.cle.resume}
                    </span>
                  )}
                  {i === 0 && <span className="note">{p.description}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
        <section aria-labelledby="titre-prevues" className="grid gap-5">
          <h2 id="titre-prevues" className="signal text-texte-doux">
            Pages en chantier
          </h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {prevues.map((p) => (
              <li key={p.slug} className="chantier">
                <Barriere />
                <div className="grid gap-2 p-5">
                  <span className="signal text-texte-doux">Page prévue · {p.nomRapport}</span>
                  <span className="font-titre text-titre-3">{p.titre}</span>
                  <p className="note">{p.description}</p>
                  {p.vue3d && (
                    <Link href={p.vue3d.href} className="note underline underline-offset-4 hover:text-texte">
                      En attendant : {p.vue3d.label} →
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
