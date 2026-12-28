"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Colonne, Survol, Vue } from "./CarteGL";
import { PleinCadre, useWebGL } from "./PleinCadre";
import { Projection, type PointProjete } from "./Projection";
import { CompteTours } from "./CompteTours";
import { couleurGravite, DEGRADE_CSS } from "./couleurs";
import { HudPanel } from "@/components/ui/HudPanel";
import { Squelette } from "@/components/ui/etats";
import { nombre, pourcent, proportion } from "@/lib/format";
import type { ChicagoPoints, ChicagoPointsMeta, UkCells } from "@/types/trois-d";

const CarteGL = dynamic(() => import("./CarteGL"), {
  ssr: false,
  loading: () => <Squelette className="absolute inset-0" libelle="Chargement de la carte 3D" />,
});

function useJson<T>(url: string) {
  const [donnees, setDonnees] = useState<T | null>(null);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal })
      .then((r) => {
        if (!r.ok) throw Error(String(r.status));
        return r.json() as Promise<T>;
      })
      .then(setDonnees)
      .catch(() => {
        if (!ctrl.signal.aborted) setErreur(true);
      });
    return () => ctrl.abort();
  }, [url]);
  return { donnees, erreur };
}

function SceneAttente({ erreur }: { erreur: boolean }) {
  return erreur ? (
    <p role="alert" className="absolute inset-0 grid place-items-center text-beton">
      Données cartographiques indisponibles.
    </p>
  ) : (
    <Squelette className="absolute inset-0" libelle="Chargement des observations" />
  );
}

function Attente({ entete, erreur }: { entete: ReactNode; erreur: boolean }) {
  return (
    <section className="plein-cadre" aria-label="Carte">
      <div className="pc-scene">
        <SceneAttente erreur={erreur} />
        <span aria-hidden className="pc-voile" />
      </div>
      <div className="pc-entete">{entete}</div>
    </section>
  );
}

function Pied({ gl, reinitialiser }: { gl: ReturnType<typeof useWebGL>; reinitialiser: () => void }) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {gl.actif && (
          <button type="button" className="commande pc-bouton" onClick={reinitialiser}>
            Réinitialiser la caméra
          </button>
        )}
        {gl.possible && (
          <button type="button" className="commande pc-bouton" onClick={() => gl.setActif(!gl.actif)}>
            {gl.actif ? "Vue statique" : "Activer la vue 3D"}
          </button>
        )}
      </div>
      <p className="pc-attribution">
        Fond de carte ©{" "}
        <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">
          CARTO
        </a>{" "}
        · ©{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          contributeurs OpenStreetMap
        </a>
      </p>
    </>
  );
}

function Bulle({ survol, children }: { survol: Survol | null; children: ReactNode }) {
  if (!survol) return null;
  return (
    <div className="pc-bulle verre" style={{ left: survol.x, top: survol.y }} role="tooltip">
      {children}
    </div>
  );
}

function emprise(coords: Iterable<[number, number]>): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of coords) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

// ---------------------------------------------------------------------------
// Royaume-Uni — Ville-lumière
// ---------------------------------------------------------------------------

const VUE_UK: Vue = { longitude: -4.1, latitude: 54.2, zoom: 5.45, pitch: 48, bearing: -12 };

export function CarteUk({ entete }: { entete: ReactNode }) {
  const { donnees, erreur } = useJson<UkCells>("/data/3d/uk_cells.json");
  const gl = useWebGL();
  const [annee, setAnnee] = useState<number | null>(null);
  const [lecture, setLecture] = useState(false);
  const [reinit, setReinit] = useState(0);
  const [survol, setSurvol] = useState<Survol | null>(null);
  const onSurvol = useCallback((s: Survol | null) => setSurvol(s), []);
  const n = donnees?.meta.annees.length ?? 0;
  const i = annee ?? n - 1;

  useEffect(() => {
    if (!lecture || !n) return;
    const t = setInterval(() => setAnnee((x) => ((x ?? n - 1) + 1) % n), 1800);
    return () => clearInterval(t);
  }, [lecture, n]);

  const calcul = useMemo(() => {
    if (!donnees) return null;
    const m = donnees.meta;
    const jc = donnees.colonnes.indexOf("c" + m.annees[i]);
    const jk = donnees.colonnes.indexOf("k" + m.annees[i]);
    const moyenne = (m.taux_ksi_pct ?? 0) / 100 || 0.2;
    const hauteur = 42000 / Math.max(1, m.max_collisions_cellule_annee);
    const colonnes: Colonne[] = [];
    const projetes: PointProjete[] = [];
    donnees.cellules.forEach((c, index) => {
      const v = c[jc];
      if (!(v > 0)) return;
      const couleur = couleurGravite(c[jk] / v / (2 * moyenne));
      colonnes.push({ coord: [c[0], c[1]], hauteur: v * hauteur, couleur, index });
      projetes.push({ coord: [c[0], c[1]], couleur, poids: Math.sqrt(v / m.max_collisions_cellule_annee) });
    });
    return { colonnes, projetes, moyenne };
  }, [donnees, i]);

  const bornes = useMemo(() => (donnees ? emprise(donnees.cellules.map((c) => [c[0], c[1]] as [number, number])) : null), [donnees]);

  if (!donnees || !calcul || !bornes) return <Attente entete={entete} erreur={erreur} />;
  const m = donnees.meta;
  const cellule = survol ? donnees.cellules[survol.index] : null;
  const jc = donnees.colonnes.indexOf("c" + m.annees[i]);
  const repli = <Projection points={calcul.projetes} emprise={bornes} libelle={`Collisions géolocalisées en ${m.annees[i]}, vue statique du Royaume-Uni`} />;

  return (
    <PleinCadre
      entete={entete}
      onEchec={() => gl.setActif(false)}
      repli={repli}
      scene={
        gl.actif ? (
          <CarteGL
            points={calcul.colonnes}
            vue={VUE_UK}
            rayon={m.pas_km * 380}
            reinitialisation={reinit}
            onSurvol={onSurvol}
            onErreur={() => gl.setActif(false)}
          />
        ) : (
          repli
        )
      }
      bulle={
        gl.actif && cellule ? (
          <Bulle survol={survol}>
            <span className="texte-accent signal text-[0.62rem]">Cellule · {m.annees[i]}</span>
            <strong className="block font-medium">{donnees.zones[cellule[2]]?.[1] ?? donnees.zones[cellule[2]]?.[0] ?? "District non renseigné"}</strong>
            <span className="chiffre">{nombre(cellule[jc])}</span> collisions · <span className="chiffre">{nombre(cellule[jc + 1])}</span> KSI
            <br />
            Taux KSI <span className="chiffre">{pourcent((100 * cellule[jc + 1]) / cellule[jc])}</span>
          </Bulle>
        ) : null
      }
      instruments={
        <HudPanel titre="Compte-tours · années" repere={`${m.annees[0]}–${m.annees[n - 1]}`} teinte="ambre" corpsClassName="!p-4 sm:!p-5">
          <CompteTours totaux={m.totaux_par_annee} index={i} onChange={setAnnee} lecture={lecture} onLecture={setLecture} />
        </HudPanel>
      }
      lateral={
        <HudPanel titre="Légende" teinte="neutre" corpsClassName="!p-4 sm:!p-5 grid gap-3 text-[0.82rem]">
          <span className="text-texte-doux">Couleur · part de collisions graves ou mortelles (KSI)</span>
          <span aria-hidden className="pc-degrade" style={{ background: DEGRADE_CSS }} />
          <span className="flex justify-between chiffre text-[0.72rem] text-texte-doux">
            <span>{pourcent(0, 0)}</span>
            <span>moy. {pourcent(calcul.moyenne * 100)}</span>
            <span>≥ {pourcent(calcul.moyenne * 200)}</span>
          </span>
          <span className="text-texte-doux">
            Hauteur · collisions de la cellule de <span className="chiffre text-texte">{nombre(m.pas_km)}</span> km
          </span>
          <span className="chiffre text-[0.72rem] text-texte-discret">
            {nombre(calcul.colonnes.length)} cellules allumées en {m.annees[i]}
          </span>
        </HudPanel>
      }
      pied={<Pied gl={gl} reinitialiser={() => setReinit((x) => x + 1)} />}
    />
  );
}

// ---------------------------------------------------------------------------
// Chicago — réalité, prédiction, erreurs du modèle
// ---------------------------------------------------------------------------

const VUE_CHICAGO: Vue = { longitude: -87.69, latitude: 41.84, zoom: 10.4, pitch: 50, bearing: -18 };
const MODES = ["Réalité", "Prédiction", "Erreurs du modèle"] as const;
type ModeChicago = (typeof MODES)[number];

const AMBRE: [number, number, number] = [255, 176, 32];
const CYAN: [number, number, number] = [53, 224, 210];
const ROUGE: [number, number, number] = [255, 59, 48];
const BLEU: [number, number, number] = [76, 125, 255];

/** `meta` (lue par la page) : chiffres et légende affichés dès le rendu du serveur, sans attendre les points. */
export function CarteChicago({ meta }: { meta: ChicagoPointsMeta }) {
  const { donnees, erreur } = useJson<ChicagoPoints>("/data/3d/chicago_points.json");
  const gl = useWebGL();
  const [mode, setMode] = useState<ModeChicago>("Réalité");
  const [reinit, setReinit] = useState(0);
  const [survol, setSurvol] = useState<Survol | null>(null);
  const onSurvol = useCallback((s: Survol | null) => setSurvol(s), []);

  const colonnes = useMemo(() => {
    if (!donnees) return null;
    const c = donnees.colonnes;
    return { lon: c.indexOf("lon"), lat: c.indexOf("lat"), vrai: c.indexOf("vrai"), predit: c.indexOf("predit"), proba: c.indexOf("proba") };
  }, [donnees]);

  const calcul = useMemo(() => {
    if (!donnees || !colonnes) return null;
    const pts: Colonne[] = [];
    const projetes: PointProjete[] = [];
    donnees.points.forEach((p, index) => {
      const vrai = p[colonnes.vrai];
      const predit = p[colonnes.predit];
      let couleur: [number, number, number];
      let haut: boolean;
      if (mode === "Erreurs du modèle") {
        if (vrai === predit) return;
        couleur = predit ? CYAN : ROUGE;
        haut = true;
      } else if (mode === "Prédiction") {
        couleur = predit ? CYAN : BLEU;
        haut = predit === 1;
      } else {
        couleur = vrai ? AMBRE : BLEU;
        haut = vrai === 1;
      }
      const coord: [number, number] = [p[colonnes.lon], p[colonnes.lat]];
      pts.push({ coord, couleur, hauteur: haut ? 900 : 260, index });
      projetes.push({ coord, couleur, poids: haut ? 0.55 : 0.12 });
    });
    return { pts, projetes };
  }, [donnees, colonnes, mode]);

  const m = donnees?.meta ?? meta;
  const mc = m.matrice_confusion;
  const mp = m.matrice_confusion_points;
  const e = m.emprise_points;
  const point = survol && donnees ? donnees.points[survol.index] : null;
  const repli = !calcul ? (
    <SceneAttente erreur={erreur} />
  ) : (
    <Projection
      points={calcul.projetes}
      emprise={[e.lon_min, e.lat_min, e.lon_max, e.lat_max]}
      libelle={`Accidents de test à Chicago, mode ${mode}, vue statique`}
    />
  );
  const libelleClasse = (x: number) => (x ? "avec blessé" : "sans blessé");
  const cellules: { cle: keyof typeof mc; libelle: string; actif: boolean; teinte: string }[] = [
    { cle: "vp", libelle: "Vrais positifs", actif: mode !== "Erreurs du modèle", teinte: "ambre" },
    { cle: "fn", libelle: "Faux négatifs", actif: mode !== "Prédiction", teinte: "rouge" },
    { cle: "fp", libelle: "Faux positifs", actif: mode !== "Réalité", teinte: "cyan" },
    { cle: "vn", libelle: "Vrais négatifs", actif: mode !== "Erreurs du modèle", teinte: "bleu" },
  ];
  const legende: Record<ModeChicago, [string, string, number][]> = {
    Réalité: [
      ["#ffb020", "Accident avec blessé", mp.vp + mp.fn],
      ["#4c7dff", "Sans blessé", mp.vn + mp.fp],
    ],
    Prédiction: [
      ["#35e0d2", "Prédit avec blessé", mp.vp + mp.fp],
      ["#4c7dff", "Prédit sans blessé", mp.vn + mp.fn],
    ],
    "Erreurs du modèle": [
      ["#35e0d2", "Faux positifs (alerte à tort)", mp.fp],
      ["#ff3b30", "Faux négatifs (blessé manqué)", mp.fn],
    ],
  };

  return (
    <PleinCadre
      onEchec={() => gl.setActif(false)}
      repli={repli}
      scene={
        gl.actif && calcul ? (
          <CarteGL
            points={calcul.pts}
            vue={VUE_CHICAGO}
            rayon={34}
            halo={false}
            reinitialisation={reinit}
            onSurvol={onSurvol}
            onErreur={() => gl.setActif(false)}
          />
        ) : (
          repli
        )
      }
      bulle={
        gl.actif && point && colonnes ? (
          <Bulle survol={survol}>
            <span className="signal text-[0.62rem] text-ia">Observation de test</span>
            Réalité · <strong className="font-medium">{libelleClasse(point[colonnes.vrai])}</strong>
            <br />
            Prédiction · <strong className="font-medium">{libelleClasse(point[colonnes.predit])}</strong>
            <br />
            Probabilité de blessé · <span className="chiffre">{proportion(point[colonnes.proba])}</span>
          </Bulle>
        ) : null
      }
      instruments={
        <HudPanel
          titre="Lecture du modèle"
          repere={`${nombre(legende[mode].reduce((s, [, , v]) => s + v, 0))} points`}
          teinte="cyan"
          corpsClassName="!p-4 sm:!p-5 grid gap-4"
        >
          <div className="pc-segments" role="group" aria-label="Couche affichée">
            {MODES.map((x) => (
              <button type="button" key={x} className="choix" aria-pressed={mode === x} onClick={() => setMode(x)}>
                {x}
              </button>
            ))}
          </div>
          <ul className="grid gap-1.5 text-[0.84rem]">
            {legende[mode].map(([c, l, v]) => (
              <li key={l} className="flex items-center gap-2.5">
                <span aria-hidden className="size-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 10px ${c}` }} />
                <span className="text-texte-doux">{l}</span>
                <span className="ml-auto chiffre">{nombre(v)}</span>
              </li>
            ))}
          </ul>
        </HudPanel>
      }
      lateral={
        <HudPanel titre="Matrice de confusion" repere={`${nombre(m.n_lignes)} obs.`} teinte="neutre" corpsClassName="!p-4 sm:!p-5 grid gap-4">
          <div className="matrice" role="table" aria-label="Matrice de confusion sur toutes les observations de test">
            <span role="row" className="contents">
              <span role="columnheader" aria-hidden />
              <span role="columnheader" className="matrice-tete">
                Prédit blessé
              </span>
              <span role="columnheader" className="matrice-tete">
                Prédit sans
              </span>
            </span>
            {[cellules.slice(0, 2), cellules.slice(2)].map((ligne, r) => (
              <span role="row" className="contents" key={r}>
                <span role="rowheader" className="matrice-tete matrice-ligne">
                  {r === 0 ? "Réel blessé" : "Réel sans"}
                </span>
                {ligne.map((c) => (
                  <span role="cell" key={c.cle} className={"matrice-case matrice-" + c.teinte + (c.actif ? " est-actif" : "")}>
                    <span className="matrice-valeur chiffre">{nombre(mc[c.cle])}</span>
                    <span className="matrice-libelle">{c.libelle}</span>
                  </span>
                ))}
              </span>
            ))}
          </div>
          <dl className="grid grid-cols-4 gap-2 text-center">
            {(
              [
                ["Exactitude", m.metriques.exactitude],
                ["Précision", m.metriques.precision],
                ["Rappel", m.metriques.rappel],
                ["F1", m.metriques.f1],
              ] as const
            ).map(([l, v]) => (
              <div key={l} className="grid gap-1">
                <dt className="text-[0.66rem] text-texte-doux">{l}</dt>
                <dd className="chiffre text-[0.92rem]">{proportion(v)}</dd>
              </div>
            ))}
          </dl>
        </HudPanel>
      }
      pied={<Pied gl={gl} reinitialiser={() => setReinit((x) => x + 1)} />}
    />
  );
}
