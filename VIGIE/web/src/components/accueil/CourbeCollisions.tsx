import { nombre } from "@/lib/format";

/**
 * Mini-courbe des collisions par année, annotée directement (pas de légende) : chaque année sous l'axe,
 * valeurs maximale, minimale et la plus récente écrites sur la courbe.
 */
export function CourbeCollisions({ serie }: { serie: { annee: number; collisions: number }[] }) {
  const L = 640,
    H = 196,
    g = 34,
    d = 34,
    haut = 30,
    bas = 62;
  const axe = H - 30;
  const valeurs = serie.map((s) => s.collisions);
  const min = Math.min(...valeurs),
    max = Math.max(...valeurs);
  const x = (i: number) => g + (i * (L - g - d)) / Math.max(serie.length - 1, 1);
  const y = (v: number) => haut + ((max - v) * (H - haut - bas)) / Math.max(max - min, 1);
  const iMax = valeurs.indexOf(max),
    iMin = valeurs.indexOf(min),
    iDer = serie.length - 1;
  const annotes = [...new Set([iMax, iMin, iDer])];
  const chemin = serie.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s.collisions).toFixed(1)}`).join(" ");
  const aire = `${chemin} L${x(iDer).toFixed(1)},${axe} L${x(0).toFixed(1)},${axe} Z`;
  return (
    <figure className="tendance">
      <svg viewBox={`0 0 ${L} ${H}`} role="img" aria-labelledby="tendance-titre">
        <title id="tendance-titre">{`Collisions déclarées par année : ${serie.map((s) => `${s.annee} : ${nombre(s.collisions)}`).join(", ")}`}</title>
        <defs>
          <linearGradient id="tendance-aire" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={aire} fill="url(#tendance-aire)" />
        <path d={chemin} className="tendance-ligne" />
        <line x1={g} x2={L - d} y1={axe} y2={axe} className="tendance-axe" />
        {serie.map((s, i) => (
          <g key={s.annee}>
            <line x1={x(i)} x2={x(i)} y1={axe} y2={axe + 5} className="tendance-axe" />
            <text x={x(i)} y={axe + 22} textAnchor="middle" className="tendance-annee">
              {s.annee}
            </text>
            <circle cx={x(i)} cy={y(s.collisions)} r={annotes.includes(i) ? 4.5 : 2.5} className={i === iDer ? "tendance-courant" : "tendance-point"} />
          </g>
        ))}
        {annotes.map((i) => (
          <text
            key={i}
            x={x(i)}
            y={y(valeurs[i]) + (i === iMin ? 22 : -12)}
            textAnchor={i === 0 ? "start" : i === iDer ? "end" : "middle"}
            className="tendance-valeur"
          >
            {i === iMax ? "max " : i === iMin ? "min " : ""}
            {nombre(valeurs[i])}
          </text>
        ))}
      </svg>
      <figcaption>
        Collisions déclarées au Royaume-Uni, {serie[0].annee}–{serie[iDer].annee} · source DfT (STATS19), <code>kpis_uk.json</code>
      </figcaption>
    </figure>
  );
}
