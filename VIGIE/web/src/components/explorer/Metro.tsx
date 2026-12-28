"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { MetroSurface, MetroSurfaceFichier } from "@/types/trois-d";
import { SceneCadre } from "./SceneCadre";
import { couleurGravite, rvb, DEGRADE_CSS } from "./couleurs";
import { HudPanel } from "@/components/ui/HudPanel";
import { Squelette } from "@/components/ui/etats";
import { heure, nombre } from "@/lib/format";

const Surface = dynamic(() => import("./SurfaceGL"), {
  ssr: false,
  loading: () => <Squelette className="absolute inset-0" libelle="Chargement de la surface 3D" />,
});

/** Carte de chaleur statique (repli sans WebGL). Textes en une seule chaîne : rendu identique serveur / client. */
function Chaleur({ d, s, echelle }: { d: MetroSurfaceFichier; s: MetroSurface; echelle: number }) {
  return (
    <svg className="size-full" role="img" aria-label="Volume moyen par jour et par heure, du bleu nuit (faible) au rouge (élevé)" viewBox="0 0 560 230">
      {s.volume.map((ligne, j) => (
        <g key={j}>
          <text x="6" y={30 + j * 26} fill="#c9d1d9" fontSize="11">
            {d.jours[j].libelle_court}
          </text>
          {ligne.map((v, h) => (
            <rect
              key={h}
              x={50 + h * 21}
              y={14 + j * 26}
              width={19}
              height={23}
              rx="2"
              fill={v === null ? "#161c22" : rvb(couleurGravite(0.08 + (0.92 * v) / echelle))}
            >
              <title>{`${d.jours[j].libelle} · ${heure(h)} · ${v === null ? "aucune observation" : nombre(v, 1) + " véhicules/h"}`}</title>
            </rect>
          ))}
        </g>
      ))}
      {[0, 6, 12, 18, 23].map((h) => (
        <text key={h} x={52 + h * 21} y="216" fill="#c9d1d9" fontSize="11">
          {heure(h)}
        </text>
      ))}
    </svg>
  );
}

/** Profil horaire de chaque jour, pointes du matin et du soir annotées. */
function Pointes({ d, s, echelle }: { d: MetroSurfaceFichier; s: MetroSurface; echelle: number }) {
  const L = 1100;
  const x = (h: number) => 130 + (h * (L - 170)) / 23;
  const RANG = 52;
  const HAUT = 22;
  const plages = d.meta.plages_pointe;
  return (
    <svg
      viewBox={`0 0 ${L} ${HAUT + 7 * RANG + 36}`}
      className="w-full"
      role="img"
      aria-label="Profils horaires par jour avec les pointes du matin et du soir (détail dans le tableau ci-dessous)"
    >
      {(["matin", "soir"] as const).map((p) => (
        <rect
          key={p}
          x={x(plages[p][0]) - 6}
          y={HAUT - 14}
          width={x(plages[p][1]) - x(plages[p][0]) + 12}
          height={7 * RANG + 18}
          fill={p === "matin" ? "#ffb020" : "#ff3b30"}
          fillOpacity="0.05"
        />
      ))}
      {s.volume.map((ligne, j) => {
        const base = HAUT + 8 + (j + 1) * RANG;
        const y = (v: number) => base - (v / echelle) * (RANG + 8);
        const pts = ligne.map((v, h) => (v === null ? null : `${x(h).toFixed(1)},${y(v).toFixed(1)}`)).filter((p): p is string => p !== null);
        const pointe = s.pointes[j];
        return (
          <g key={j}>
            <text x="0" y={base - 6} fill="currentColor" fontSize="13">
              {d.jours[j].libelle}
            </text>
            <line x1={x(0)} x2={x(23)} y1={base} y2={base} stroke="currentColor" strokeOpacity="0.15" />
            {pts.length > 1 && (
              <>
                <polygon points={`${x(0)},${base} ${pts.join(" ")} ${x(23)},${base}`} fill="#4c7dff" fillOpacity="0.14" />
                <polyline points={pts.join(" ")} fill="none" stroke="#7fa2ff" strokeWidth="1.5" />
              </>
            )}
            {(["matin", "soir"] as const).map((p) => {
              const v = pointe[p];
              if (!v) return null;
              return (
                <g key={p}>
                  <circle cx={x(v.heure)} cy={y(v.volume)} r="4.5" fill={p === "matin" ? "#ffb020" : "#ff3b30"} />
                  <text x={x(v.heure) + 8} y={y(v.volume) - 4} fill="currentColor" fontSize="11" className="chiffre">
                    {`${heure(v.heure)} · ${nombre(v.volume)}`}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
      {[0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => (
        <text key={h} x={x(h)} y={HAUT + 7 * RANG + 32} fill="currentColor" fillOpacity="0.7" fontSize="11" textAnchor="middle">
          {heure(h)}
        </text>
      ))}
    </svg>
  );
}

/** Se place sous un titre h2 : ses propres titres sont de niveau 3. */
export function Metro({ d, libelles }: { d: MetroSurfaceFichier; libelles: Record<string, { fr: string }> }) {
  const [meteo, choisir] = useState("");
  const s = meteo ? d.par_meteo[meteo] : d.global;
  const nomMeteo = (code: string) => libelles[code]?.fr ?? code;
  // Échelle commune à toutes les météos, pour que les reliefs se comparent
  const echelle = useMemo(() => Math.max(d.global.volume_max ?? 1, ...Object.values(d.par_meteo).map((x) => x.volume_max ?? 0)), [d]);
  const annotations = useMemo(() => {
    const r: { jour: number; heure: number; volume: number; libelle: string }[] = [];
    for (const p of ["matin", "soir"] as const) {
      const meilleur = s.pointes.reduce<{ jour: number; heure: number; volume: number } | null>((m, x) => {
        const v = x[p];
        return v && (!m || v.volume > m.volume) ? { jour: x.jour, heure: v.heure, volume: v.volume } : m;
      }, null);
      if (meilleur) r.push({ ...meilleur, libelle: (p === "matin" ? "Pointe du matin" : "Pointe du soir") + " · " + d.jours[meilleur.jour].libelle });
    }
    return r;
  }, [s, d.jours]);

  return (
    <div className="grid gap-12">
      <SceneCadre
        className="cadre-metro"
        apercu={
          <div className="absolute inset-0 grid place-items-center p-4 md:p-16 md:pl-[22rem]">
            <Chaleur d={d} s={s} echelle={echelle} />
          </div>
        }
        superposition={
          <div className="metro-hud">
            <HudPanel titre="Conditions météo" teinte="ambre" corpsClassName="!p-4 grid gap-3">
              <label className="grid gap-1.5 text-[0.82rem] text-texte-doux">
                <span className="sr-only">Conditions météo</span>
                <select value={meteo} onChange={(e) => choisir(e.target.value)} aria-label="Conditions météo">
                  <option value="">Toutes les conditions</option>
                  {d.meteos.map((v) => (
                    <option key={v.code} value={v.code}>
                      {`${nomMeteo(v.code)} (${nombre(v.n)} obs.)`}
                    </option>
                  ))}
                </select>
              </label>
              <dl className="grid grid-cols-2 gap-2 text-[0.78rem]">
                <div>
                  <dt>Observations</dt>
                  <dd className="text-[1rem]">{nombre(s.n_observations)}</dd>
                </div>
                <div>
                  <dt>Moyenne</dt>
                  <dd className="text-[1rem]">{nombre(s.volume_moyen)} véh./h</dd>
                </div>
              </dl>
              <span aria-hidden className="pc-degrade" style={{ background: DEGRADE_CSS }} />
              <span className="flex justify-between chiffre text-[0.7rem] text-texte-doux">
                <span>{nombre(0)}</span>
                <span>{nombre(echelle)} véh./h</span>
              </span>
            </HudPanel>
          </div>
        }
      >
        <Surface s={s} echelle={echelle} jours={d.jours} annotations={annotations} />
      </SceneCadre>

      <p className="max-w-[70ch] text-chapo text-texte-doux">
        Hauteur et couleur : volume horaire moyen, selon l’heure et le jour{meteo ? ` (${nomMeteo(meteo).toLowerCase()})` : ""}.{" "}
        <span className="chiffre text-texte">{nombre(s.n_observations)}</span> observations,{" "}
        <span className="chiffre text-texte">{nombre(s.volume_moyen, 1)}</span> véhicules par heure en moyenne, de{" "}
        <span className="chiffre text-texte">{nombre(s.volume_min, 1)}</span> à <span className="chiffre text-texte">{nombre(s.volume_max, 1)}</span> selon la
        case.
        {s.cases_sans_observation > 0 && (
          <>
            {" "}
            <span className="chiffre text-texte">{nombre(s.cases_sans_observation)}</span> cases sur{" "}
            <span className="chiffre text-texte">{nombre(7 * 24)}</span> n’ont aucune observation.
          </>
        )}
      </p>

      <section aria-labelledby="titre-pointes" className="grid gap-6">
        <div className="grid gap-3">
          <span className="repere">Plages · matin et soir</span>
          <h3 id="titre-pointes" className="text-titre-3">
            Heures de pointe
          </h3>
          <p className="note max-w-[64ch]">Pointe : {d.meta.plages_pointe.regle}.</p>
        </div>
        <div className="overflow-x-auto text-texte" tabIndex={0} role="region" aria-label="Profils horaires (défilement horizontal sur petit écran)">
          <div className="min-w-[46rem]">
            <Pointes d={d} s={s} echelle={echelle} />
          </div>
        </div>
      </section>

      <section aria-labelledby="titre-tableau" className="grid gap-4">
        <h3 id="titre-tableau" className="text-titre-3">
          Le relief en chiffres
        </h3>
        <div className="tableau-chaleur" tabIndex={0} role="region" aria-label="Tableau du volume moyen par jour et par heure (défilement horizontal)">
          <table>
            <caption className="sr-only">Volume horaire moyen, en véhicules par heure, par jour (lignes) et par heure (colonnes)</caption>
            <thead>
              <tr>
                <th scope="col">Jour</th>
                {d.heures.map((h) => (
                  <th key={h} scope="col" className="chiffre">
                    {heure(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.volume.map((ligne, j) => (
                <tr key={j}>
                  <th scope="row">{d.jours[j].libelle}</th>
                  {ligne.map((v, h) => (
                    <td
                      key={h}
                      className="chiffre"
                      style={v === null ? undefined : { boxShadow: `inset 0 -3px 0 ${rvb(couleurGravite(0.08 + (0.92 * v) / echelle))}` }}
                    >
                      {v === null ? "—" : nombre(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          Source : {d.meta.licence}.{" "}
          <a href="/data/3d/metro_surface.json" className="underline underline-offset-4 hover:text-texte">
            Télécharger la surface et sa provenance
          </a>
        </p>
      </section>
    </div>
  );
}
