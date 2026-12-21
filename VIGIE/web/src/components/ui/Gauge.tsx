"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useEffect, useId, type ReactNode } from "react";
import { borner, cn } from "@/lib/utils";

const DEBUT = -135; // degrés, 0° = midi
const BALAYAGE = 270;
const CX = 100;
const CY = 100;

function polaire(rayon: number, angleDeg: number): [number, number] {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  // Arrondi : Math.cos/sin peuvent différer au dernier bit entre Node et le navigateur (hydratation)
  return [Math.round((CX + rayon * Math.cos(a)) * 1000) / 1000, Math.round((CY + rayon * Math.sin(a)) * 1000) / 1000];
}

function arc(rayon: number, de: number, a: number): string {
  const [x1, y1] = polaire(rayon, de);
  const [x2, y2] = polaire(rayon, a);
  const grand = Math.abs(a - de) > 180 ? 1 : 0;
  return `M ${x1.toFixed(3)} ${y1.toFixed(3)} A ${rayon} ${rayon} 0 ${grand} 1 ${x2.toFixed(3)} ${y2.toFixed(3)}`;
}

type Teinte = "cyan" | "ambre" | "rouge" | "vert";
const couleurTeinte: Record<Teinte, string> = { cyan: "var(--ia)", ambre: "var(--accent)", rouge: "var(--danger)", vert: "var(--positif)" };

export interface GaugeProps {
  /** Valeur courante, entre `min` et `max`. */
  valeur: number;
  min?: number;
  max?: number;
  /** Seuil de décision marqué sur l'arc (même échelle que la valeur). */
  seuil?: number | null;
  /** Valeur précédente (mode « Et si ? ») : aiguille fantôme. */
  reference?: number | null;
  /** Texte central (déjà formaté) et légende sous le chiffre. */
  affichage: ReactNode;
  legende?: ReactNode;
  teinte?: Teinte;
  /** Au-delà du seuil, l'arc passe au rouge. */
  alerteAuDela?: boolean;
  graduations?: number;
  /** Étiquettes de début et de fin d'échelle. */
  etiquettes?: [string, string];
  taille?: number;
  className?: string;
  /** Description accessible complète (valeur, seuil, interprétation). */
  description: string;
}

/**
 * Compteur circulaire d'instrument de bord : arc gradué sur 270°, aiguille animée,
 * seuil de décision marqué sur l'arc, aiguille fantôme pour la comparaison.
 */
export function Gauge({
  valeur,
  min = 0,
  max = 1,
  seuil,
  reference,
  affichage,
  legende,
  teinte = "cyan",
  alerteAuDela = false,
  graduations = 10,
  etiquettes,
  taille = 280,
  className,
  description,
}: GaugeProps) {
  const id = useId();
  const immobile = useReducedMotion();
  const ratio = borner((valeur - min) / (max - min || 1), 0, 1);
  const progression = useMotionValue(immobile ? ratio : 0);

  useEffect(() => {
    if (immobile) {
      progression.set(ratio);
      return;
    }
    const controle = animate(progression, ratio, { type: "spring", stiffness: 55, damping: 13, mass: 1 });
    return () => controle.stop();
  }, [ratio, immobile, progression]);

  const angle = useTransform(progression, (p) => DEBUT + borner(p, -0.02, 1.02) * BALAYAGE);
  const longueur = useTransform(progression, (p) => borner(p, 0, 1));

  const ratioSeuil = seuil === null || seuil === undefined ? null : borner((seuil - min) / (max - min || 1), 0, 1);
  const ratioRef = reference === null || reference === undefined ? null : borner((reference - min) / (max - min || 1), 0, 1);
  const enAlerte = alerteAuDela && ratioSeuil !== null && ratio >= ratioSeuil;
  const couleur = enAlerte ? "var(--danger)" : couleurTeinte[teinte];

  const R = 82;
  const traits = Array.from({ length: graduations * 5 + 1 }, (_, i) => i);

  return (
    <div className={cn("[container-type:inline-size] relative mx-auto aspect-square w-full", className)} style={{ maxWidth: taille }}>
      <svg viewBox="0 0 200 200" className="block size-full overflow-visible" role="img" aria-label={description}>
        <defs>
          <filter id={`${id}-lueur`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id={`${id}-fond`} cx="50%" cy="42%" r="60%">
            <stop offset="0%" stopColor="var(--surface)" />
            <stop offset="100%" stopColor="var(--fond)" />
          </radialGradient>
        </defs>

        {/* Cadran */}
        <circle cx={CX} cy={CY} r="98" fill={`url(#${id}-fond)`} stroke="var(--bordure)" strokeWidth="1" />
        <circle cx={CX} cy={CY} r="93" fill="none" stroke="var(--bordure)" strokeWidth="0.5" opacity="0.6" />

        {/* Graduations */}
        {traits.map((i) => {
          const principal = i % 5 === 0;
          const a = DEBUT + (i / (graduations * 5)) * BALAYAGE;
          const [x1, y1] = polaire(principal ? R - 10 : R - 6, a);
          const [x2, y2] = polaire(R - 2, a);
          const passe = i / (graduations * 5) <= ratio;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={passe ? couleur : "var(--texte-discret)"}
              strokeWidth={principal ? 1.4 : 0.7}
              opacity={passe ? (principal ? 0.95 : 0.6) : principal ? 0.55 : 0.3}
            />
          );
        })}

        {/* Piste et arc de valeur */}
        <path d={arc(R + 5, DEBUT, DEBUT + BALAYAGE)} fill="none" stroke="var(--grille)" strokeWidth="5" strokeLinecap="round" />
        {ratioSeuil !== null && alerteAuDela ? (
          <path
            d={arc(R + 5, DEBUT + ratioSeuil * BALAYAGE, DEBUT + BALAYAGE)}
            fill="none"
            stroke="var(--danger)"
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.22"
          />
        ) : null}
        <motion.path
          d={arc(R + 5, DEBUT, DEBUT + BALAYAGE)}
          fill="none"
          stroke={couleur}
          strokeWidth="5"
          strokeLinecap="round"
          filter={`url(#${id}-lueur)`}
          style={{ pathLength: longueur }}
        />

        {/* Seuil de décision */}
        {ratioSeuil !== null
          ? (() => {
              const a = DEBUT + ratioSeuil * BALAYAGE;
              const [x1, y1] = polaire(R - 3, a);
              const [x2, y2] = polaire(R + 13, a);
              const [tx, ty] = polaire(R + 21, a);
              return (
                <g>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
                  <text
                    x={tx}
                    y={ty}
                    fill="var(--accent-texte)"
                    fontSize="6.5"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="font-signal"
                    fontWeight="700"
                    letterSpacing="0.6"
                  >
                    SEUIL
                  </text>
                </g>
              );
            })()
          : null}

        {/* Aiguille fantôme (valeur avant modification) */}
        {ratioRef !== null ? (
          <g transform={`rotate(${DEBUT + ratioRef * BALAYAGE} ${CX} ${CY})`} opacity="0.4">
            <line x1={CX} y1={CY + 10} x2={CX} y2={CY - R + 8} stroke="var(--texte)" strokeWidth="1.4" strokeDasharray="3 3" strokeLinecap="round" />
          </g>
        ) : null}

        {/* Aiguille */}
        <motion.g style={{ rotate: angle, transformOrigin: `${CX}px ${CY}px`, transformBox: "view-box" }}>
          <path
            d={`M ${CX - 2.4} ${CY + 14} L ${CX - 0.7} ${CY - R + 6} L ${CX + 0.7} ${CY - R + 6} L ${CX + 2.4} ${CY + 14} Z`}
            fill={couleur}
            filter={`url(#${id}-lueur)`}
          />
        </motion.g>
        <circle cx={CX} cy={CY} r="7.5" fill="var(--fond)" stroke={couleur} strokeWidth="1.5" />
        <circle cx={CX} cy={CY} r="2.2" fill={couleur} />

        {/* Bornes d'échelle */}
        {etiquettes ? (
          <>
            <text
              x={polaire(R + 5, DEBUT)[0] - 2}
              y={polaire(R + 5, DEBUT)[1] + 15}
              fill="var(--texte-doux)"
              fontSize="7"
              textAnchor="middle"
              className="chiffre"
            >
              {etiquettes[0]}
            </text>
            <text
              x={polaire(R + 5, DEBUT + BALAYAGE)[0] + 2}
              y={polaire(R + 5, DEBUT + BALAYAGE)[1] + 15}
              fill="var(--texte-doux)"
              fontSize="7"
              textAnchor="middle"
              className="chiffre"
            >
              {etiquettes[1]}
            </text>
          </>
        ) : null}
      </svg>

      {/* Lecture numérique, dans le bas du cadran */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[14%] flex flex-col items-center text-center" aria-hidden>
        <div
          className="chiffre text-[11.5cqw] leading-none font-semibold"
          style={{ color: couleur, textShadow: `0 0 26px color-mix(in srgb, ${couleur} 55%, transparent)` }}
        >
          {affichage}
        </div>
        {legende ? <div className="mt-[2.4cqw] max-w-[46%] signal text-[max(0.56rem,3.1cqw)] leading-[1.3] text-texte-doux">{legende}</div> : null}
      </div>
    </div>
  );
}
