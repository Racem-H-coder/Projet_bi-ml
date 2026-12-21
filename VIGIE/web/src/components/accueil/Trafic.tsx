"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { heure as formatHeure, nombre } from "@/lib/format";

const Scene = dynamic(() => import("./TraficScene"), { ssr: false });

/**
 * Trafic du héros : un cycle de 24 h accéléré dont la densité de traînées suit `collisions_par_heure`
 * (dernière année). L'heure défile en mono dans le coin, avec l'histogramme des 24 heures.
 * Sans WebGL, sous 768 px ou en `prefers-reduced-motion`, la scène n'est pas montée : l'image fixe du héros reste seule,
 * et la légende affiche l'heure la plus chargée.
 */
export function Trafic({ heures, annee }: { heures: number[]; annee: number }) {
  const max = Math.max(...heures);
  const pointe = heures.indexOf(max);
  const [heure, setHeure] = useState(pointe);
  const [anime, setAnime] = useState(false);
  const [pause, setPause] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true,
      pret = false;
    const maj = () => setAnime(visible && pret && !m.matches);
    const obs = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      maj();
    });
    if (ref.current) obs.observe(ref.current);
    // La scène se charge après le titre (LCP) : on teste WebGL2 puis on monte le canvas.
    // Sous 768 px (téléphones), l'image fixe suffit : on évite de charger three.js (≈ 165 Ko) sur un petit processeur.
    const grand = matchMedia("(min-width: 768px)").matches;
    const minuterie = setTimeout(() => {
      const canvas = document.createElement("canvas");
      const gl = grand && !m.matches && canvas.getContext("webgl2");
      if (gl) {
        pret = true;
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      maj();
    }, 1200);
    m.addEventListener("change", maj);
    return () => {
      clearTimeout(minuterie);
      obs.disconnect();
      m.removeEventListener("change", maj);
    };
  }, []);

  useEffect(() => {
    if (!anime || pause) return;
    const id = setInterval(() => setHeure((h) => (h + 1) % 24), 1800);
    return () => clearInterval(id);
  }, [anime, pause]);

  return (
    <>
      <div ref={ref} className="pointer-events-none absolute inset-0" aria-hidden>
        {anime && <Scene densite={heures[heure] / max} fige={pause} />}
      </div>
      <div className="trafic-legende" aria-live="off">
        <span className="trafic-source">DfT · {annee}</span>
        <b className="trafic-heure">{formatHeure(heure)}</b>
        <svg className="trafic-histo" viewBox="0 0 96 22" aria-hidden preserveAspectRatio="none">
          {heures.map((v, h) => (
            <rect key={h} x={h * 4} width="3" y={22 - (22 * v) / max} height={(22 * v) / max} className={h === heure ? "actif" : undefined} />
          ))}
        </svg>
        <span className="trafic-valeur">
          <b>{nombre(heures[heure])}</b> collisions à cette heure
        </span>
        {anime && (
          <button
            type="button"
            onClick={() => setPause(!pause)}
            aria-label={pause ? "Reprendre le défilement des heures" : "Suspendre le défilement des heures"}
          >
            {pause ? "▷" : "Ⅱ"}
          </button>
        )}
      </div>
    </>
  );
}
