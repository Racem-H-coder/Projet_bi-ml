"use client";
import { useRef, useState } from "react";
import { GalerieFigures } from "@/components/ui/Lightbox";
import type { ModePowerBi, PagePowerBi } from "@/config/powerbi";

const NOMS_MODE: Record<ModePowerBi, string> = {
  public: "Publication web",
  secure: "Intégration sécurisée",
  images: "Captures",
  attente: "En veille",
};

/** Adresse de l'iframe : l'URL de l'environnement (jamais celle de la requête), sinon la mire locale. */
function adresse(mode: ModePowerBi, rapport: string, page: PagePowerBi): { lien: string; mire: boolean } {
  if (mode !== "public" && mode !== "secure") return { lien: "", mire: false };
  try {
    const u = new URL(rapport);
    if (u.protocol === "https:") {
      if (page.pageId) u.searchParams.set("pageName", page.pageId);
      u.searchParams.set("filterPaneEnabled", "false");
      if (mode === "secure") u.searchParams.set("navContentPaneEnabled", "false");
      return { lien: u.href, mire: false };
    }
  } catch {}
  return { lien: "/powerbi/_apercu.html?page=" + encodeURIComponent(page.nomRapport) + "&mode=" + mode, mire: true };
}

/** Mire de test (SVG décoratif, aucun chiffre) affichée par l'écran en veille. */
function Mire() {
  const barres = ["#f3f1ea", "#ffb020", "#35e0d2", "#3ddc84", "#4c7dff", "#ff3b30", "#1a2027"];
  return (
    <svg className="mire" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <radialGradient id="mire-fond" cx="50%" cy="50%" r="70%">
          <stop offset="0" stopColor="#2a2115" />
          <stop offset="0.55" stopColor="#11151a" />
          <stop offset="1" stopColor="#07090c" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#mire-fond)" />
      <g stroke="#f3f1ea" strokeOpacity="0.06">
        {Array.from({ length: 15 }, (_, i) => (
          <line key={"v" + i} x1={(i + 1) * 100} x2={(i + 1) * 100} y1="0" y2="900" />
        ))}
        {Array.from({ length: 8 }, (_, i) => (
          <line key={"h" + i} y1={(i + 1) * 100} y2={(i + 1) * 100} x1="0" x2="1600" />
        ))}
      </g>
      <g fill="#f3f1ea" fillOpacity="0.1">
        {Array.from({ length: 16 }, (_, i) => (
          <g key={"c" + i}>
            {i % 2 === 0 && <rect x={i * 100} y="0" width="100" height="18" />}
            {i % 2 === 1 && <rect x={i * 100} y="882" width="100" height="18" />}
          </g>
        ))}
      </g>
      <g fill="none" stroke="#ffb020">
        <circle cx="800" cy="450" r="330" strokeOpacity="0.16" strokeWidth="2" />
        <circle cx="800" cy="450" r="400" strokeOpacity="0.1" strokeDasharray="6 10" />
        <circle cx="800" cy="450" r="12" strokeOpacity="0.6" strokeWidth="2" />
        <line x1="440" x2="1160" y1="450" y2="450" strokeOpacity="0.22" />
        <line x1="800" x2="800" y1="100" y2="800" strokeOpacity="0.22" />
      </g>
      <g opacity="0.4">
        {barres.map((c, i) => (
          <rect key={c} x={590 + i * 60} y="700" width="60" height="44" fill={c} />
        ))}
      </g>
      <g stroke="#f3f1ea" strokeOpacity="0.5" strokeWidth="3" fill="none">
        <path d="M40 90V40h50M1560 90V40h-50M40 810v50h50M1560 810v50h-50" />
      </g>
    </svg>
  );
}

const ETAPES: { titre: string; points: string[] }[] = [
  {
    titre: "Option A · Publier sur le web (recommandé)",
    points: [
      "Dans Power BI Desktop : actualiser le rapport, corriger les titres des segments « Filtrer par année », enregistrer.",
      "Accueil → Publier dans « Mon espace de travail », puis sur app.powerbi.com : Fichier → Incorporer le rapport → Publier sur le web.",
      "Copier le lien (forme https://app.powerbi.com/view?r=…) dans web/.env.local : NEXT_PUBLIC_PBI_REPORT_URL et NEXT_PUBLIC_PBI_MODE=public.",
    ],
  },
  {
    titre: "Option B · Intégration sécurisée",
    points: [
      "Si « Publier sur le web » est grisé : Fichier → Incorporer le rapport → Site web ou portail.",
      "Mettre NEXT_PUBLIC_PBI_MODE=secure ; chaque visiteur se connecte avec un compte Microsoft autorisé (partager le rapport avec l'encadrant).",
    ],
  },
  {
    titre: "Option C · Captures",
    points: [
      "Exporter chaque page du rapport en image pleine définition, la déposer dans web/public/powerbi/<page>.png (home, collision, vehicule, victimes, conducteur).",
      "Mettre NEXT_PUBLIC_PBI_MODE=images : le site affiche une galerie zoomable.",
    ],
  },
];

export function PowerBIScreen({
  mode,
  rapport,
  page,
  image,
  apercu = false,
}: {
  mode: ModePowerBi;
  rapport: string;
  page: PagePowerBi;
  image: boolean;
  /** Vrai si le mode est forcé par `?apercu=` (prévisualisation). */
  apercu?: boolean;
}) {
  const ecran = useRef<HTMLDivElement>(null);
  const [charge, setCharge] = useState(false);
  const [message, setMessage] = useState("");
  const { lien, mire } = adresse(mode, rapport, page);
  const galerie = mode === "images" && image;
  const veille = !lien && !galerie;

  const etat = (
    <p className="ecran-etat">
      <span aria-hidden className={"ecran-voyant " + (veille ? "est-veille" : "est-actif")} />
      <span className="signal">{NOMS_MODE[mode]}</span>
      {apercu && <span className="ecran-apercu signal">Aperçu</span>}
      <span className="ecran-id chiffre">Page · {page.nomRapport}</span>
    </p>
  );

  if (galerie)
    return (
      <section className="ecran-bloc" aria-label={"Rapport Power BI · " + page.titre}>
        {etat}
        <GalerieFigures
          colonnes={2}
          figures={[
            {
              src: "/powerbi/" + page.slug + ".png",
              titre: page.titre,
              legende: "Export de la page « " + page.nomRapport + " » du rapport Power BI de l’équipe",
            },
          ]}
        />
      </section>
    );

  return (
    <section className="ecran-bloc" aria-label={"Rapport Power BI · " + page.titre}>
      {etat}
      <div className="ecran-scene">
        <div ref={ecran} className={"ecran" + (lien ? " ecran-direct" : "")}>
          {lien ? (
            <>
              {!charge && (
                <div className="ecran-chargement" role="status">
                  <span className="signal">Connexion au rapport…</span>
                </div>
              )}
              <iframe
                loading="lazy"
                title={"Rapport Power BI · " + page.titre + (mire ? " (mire d’aperçu)" : "")}
                src={lien}
                allowFullScreen
                onLoad={() => setCharge(true)}
              />
            </>
          ) : (
            <div className="ecran-veille">
              <Mire />
              <span aria-hidden className="ecran-balai" />
              <div className="ecran-veille-haut">
                <span className="signal">Power BI · {page.nomRapport}</span>
                {page.pageId && <span className="chiffre">ID {page.pageId}</span>}
              </div>
              <div className="ecran-veille-centre">
                <span className="ecran-canal signal">Canal · {page.titre}</span>
                <h2>{mode === "images" ? "Capture en attente" : "Signal en cours d’acquisition"}</h2>
                <p>
                  {mode === "images"
                    ? "Déposez l’export de la page « " + page.nomRapport + " » pour l’afficher ici."
                    : "La page « " + page.nomRapport + " » s’affichera ici dès la publication du rapport."}
                </p>
              </div>
              <div className="ecran-veille-bas">
                <span className="signal">Mode · {NOMS_MODE[mode]}</span>
                <span className="signal">Rapport · Road Safety</span>
              </div>
            </div>
          )}
        </div>
      </div>
      {lien ? (
        <div className="ecran-pied">
          <button
            type="button"
            className="commande"
            onClick={() => ecran.current?.requestFullscreen?.().catch(() => setMessage("Le plein écran est indisponible dans ce navigateur."))}
          >
            Plein écran
          </button>
          <a className="commande" href={lien} target="_blank" rel="noreferrer">
            Ouvrir dans un nouvel onglet ↗
          </a>
          <p role="status" className="note">
            {message}
          </p>
          {mire && <p className="note">Aperçu sans rapport publié : l’écran affiche une mire de test.</p>}
          {mode === "secure" && <p className="note">Connectez-vous au compte Microsoft autorisé à consulter ce rapport.</p>}
          {mode === "public" && !mire && (
            <p className="note">Si le rapport s’ouvre sur l’accueil, sélectionnez l’onglet « {page.nomRapport} » dans le rapport.</p>
          )}
        </div>
      ) : (
        <details className="ecran-etapes">
          <summary>
            <span className="signal">Mise en service</span>
            <span>Comment brancher le rapport sur cet écran</span>
          </summary>
          <ol>
            {ETAPES.map((e) => (
              <li key={e.titre}>
                <h3 className="signal">{e.titre}</h3>
                <ul>
                  {e.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
