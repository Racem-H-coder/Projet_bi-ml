"use client";
import { useEffect, useRef } from "react";

export interface PointProjete {
  coord: [number, number];
  couleur: [number, number, number];
  /** 0-1 : rayon et intensité du point lumineux. */
  poids: number;
}

/**
 * Vue statique (2D, sans WebGL) : chaque point est une petite source lumineuse,
 * additionnée aux voisines (mode « lighter ») pour l'effet « lumières vues de l'espace ».
 */
export function Projection({ points, emprise, libelle }: { points: PointProjete[]; emprise: [number, number, number, number]; libelle: string }) {
  const toile = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = toile.current;
    if (!c) return;
    const dessiner = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { width: l, height: h } = c.getBoundingClientRect();
      if (!l || !h) return;
      c.width = Math.round(l * dpr);
      c.height = Math.round(h * dpr);
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, l, h);
      const [x0, y0, x1, y1] = emprise;
      const kx = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
      const largeur = (x1 - x0) * kx;
      const hauteur = y1 - y0;
      const marge = 0.08;
      const echelle = Math.min((l * (1 - 2 * marge)) / largeur, (h * (1 - 2 * marge)) / hauteur);
      const ox = (l - largeur * echelle) / 2;
      const oy = (h - hauteur * echelle) / 2;
      const base = Math.max(0.6, Math.min(l, h) / 520);
      ctx.globalCompositeOperation = "lighter";
      for (const p of points) {
        const x = ox + (p.coord[0] - x0) * kx * echelle;
        const y = oy + (y1 - p.coord[1]) * echelle;
        const r = base * (0.7 + 2.2 * p.poids);
        ctx.fillStyle = `rgb(${p.couleur[0]} ${p.couleur[1]} ${p.couleur[2]} / ${0.25 + 0.6 * p.poids})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    dessiner();
    const ro = new ResizeObserver(dessiner);
    ro.observe(c);
    return () => ro.disconnect();
  }, [points, emprise]);
  return <canvas ref={toile} role="img" aria-label={libelle} className="absolute inset-0 size-full" />;
}
