"use client";
import type { UkTotalAnnee } from "@/types/trois-d";
import { nombre, pourcent } from "@/lib/format";

const CX = 150;
const CY = 148;
const R = 112;
const OUVERTURE = 104;

function angle(i: number, n: number) {
  return n > 1 ? -OUVERTURE + (i * 2 * OUVERTURE) / (n - 1) : 0;
}
function point(a: number, r: number): [number, number] {
  const t = (a * Math.PI) / 180;
  return [CX + r * Math.sin(t), CY - r * Math.cos(t)];
}
function arc(a0: number, a1: number, r: number) {
  const [x0, y0] = point(a0, r);
  const [x1, y1] = point(a1, r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/**
 * Curseur des années façon compte-tours : une graduation par année, une barre extérieure proportionnelle
 * aux collisions de l'année (`meta.totaux_par_annee`), une aiguille, et un vrai curseur clavier dessous.
 */
export function CompteTours({
  totaux,
  index,
  onChange,
  lecture,
  onLecture,
}: {
  totaux: UkTotalAnnee[];
  index: number;
  onChange: (i: number) => void;
  lecture: boolean;
  onLecture: (v: boolean) => void;
}) {
  const n = totaux.length;
  const max = Math.max(...totaux.map((t) => t.collisions), 1);
  const t = totaux[index];
  const a = angle(index, n);
  return (
    <div className="compte-tours">
      <svg viewBox="0 0 300 186" aria-hidden className="compte-tours-cadran">
        <path d={arc(-OUVERTURE - 6, OUVERTURE + 6, R)} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2" />
        <path d={arc(-OUVERTURE, a, R)} fill="none" stroke="#ffb020" strokeWidth="3" strokeLinecap="round" className="compte-tours-arc" />
        {Array.from({ length: (n - 1) * 4 + 1 }, (_, k) => {
          const ak = n > 1 ? -OUVERTURE + (k * 2 * OUVERTURE) / ((n - 1) * 4) : 0;
          const [x0, y0] = point(ak, R - 4);
          const [x1, y1] = point(ak, R - (k % 4 === 0 ? 14 : 8));
          return (
            <line key={k} x1={x0} y1={y0} x2={x1} y2={y1} stroke="currentColor" strokeOpacity={k % 4 === 0 ? 0.7 : 0.25} strokeWidth={k % 4 === 0 ? 2 : 1} />
          );
        })}
        {totaux.map((x, i) => {
          const ai = angle(i, n);
          const [x0, y0] = point(ai, R + 6);
          const [x1, y1] = point(ai, R + 6 + (x.collisions / max) * 22);
          const [tx, ty] = point(ai, R - 28);
          const actif = i === index;
          return (
            <g key={x.annee} className="compte-tours-annee" onClick={() => onChange(i)}>
              <line
                x1={x0}
                y1={y0}
                x2={x1}
                y2={y1}
                stroke={actif ? "#ffb020" : "currentColor"}
                strokeOpacity={actif ? 1 : 0.35}
                strokeWidth="7"
                strokeLinecap="butt"
              />
              <text x={tx} y={ty + 3} textAnchor="middle" fontSize="10" fill="currentColor" fillOpacity={actif ? 1 : 0.6} className="chiffre">
                {String(x.annee).slice(2)}
              </text>
            </g>
          );
        })}
        <g className="compte-tours-aiguille" style={{ transform: `rotate(${a}deg)`, transformOrigin: `${CX}px ${CY}px` }}>
          <line x1={CX} y1={CY + 10} x2={CX} y2={CY - R + 16} stroke="#ff3b30" strokeWidth="2.5" strokeLinecap="round" />
        </g>
        <circle cx={CX} cy={CY} r="7" fill="#0a0c0f" stroke="#ff3b30" strokeWidth="2" />
      </svg>
      <div className="compte-tours-lecture" aria-live="polite">
        <span className="compte-tours-an chiffre">{t.annee}</span>
        <span className="grid gap-0.5">
          <span>
            <span className="compte-tours-total chiffre">{nombre(t.collisions)}</span> <span className="compte-tours-unite">collisions</span>
          </span>
          <span className="compte-tours-ksi">
            dont <span className="chiffre">{nombre(t.ksi)}</span> KSI · <span className="chiffre">{pourcent(t.taux_ksi_pct)}</span>
          </span>
        </span>
      </div>
      <div className="compte-tours-commandes">
        <button type="button" className="commande" onClick={() => onLecture(!lecture)} aria-pressed={lecture}>
          {lecture ? "❚❚ Pause" : "▶ Lecture"}
        </button>
        <input
          type="range"
          min={0}
          max={n - 1}
          step={1}
          value={index}
          aria-label="Année affichée"
          aria-valuetext={`${t.annee} : ${nombre(t.collisions)} collisions`}
          onChange={(e) => {
            onChange(+e.target.value);
            onLecture(false);
          }}
        />
      </div>
    </div>
  );
}
