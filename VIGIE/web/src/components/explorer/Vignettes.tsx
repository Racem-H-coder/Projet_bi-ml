import type { KpisUk } from "@/types/kpis";
import { couleurGravite, rvb } from "./couleurs";

/**
 * Mini-compositions SVG des pages du rapport, tirées des vraies séries de `kpis_uk.json`.
 * Décoratives (aria-hidden) : la carte qui les porte donne le titre et un chiffre clé en texte.
 */

const L = 320;
const H = 180;

function Cadre({ children }: { children: React.ReactNode }) {
  return (
    <svg className="tuile-svg" viewBox={`0 0 ${L} ${H}`} preserveAspectRatio="none" aria-hidden>
      <rect width={L} height={H} fill="#0b0f14" />
      <g stroke="#f3f1ea" strokeOpacity="0.05">
        {[45, 90, 135].map((y) => (
          <line key={y} x1="0" x2={L} y1={y} y2={y} />
        ))}
      </g>
      {children}
    </svg>
  );
}

function Home({ k }: { k: KpisUk }) {
  const ans = k.annees.map((a) => a.collisions);
  const [mi, ma] = [Math.min(...ans) * 0.9, Math.max(...ans)];
  const x = (i: number) => 18 + (i * (L - 36)) / (ans.length - 1);
  const y = (v: number) => 112 - ((v - mi) / (ma - mi)) * 86;
  const ligne = ans.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const mois = k.par_mois.map((m) => m.collisions_par_jour ?? 0);
  const mm = Math.max(...mois);
  return (
    <Cadre>
      <polygon points={`${x(0)},126 ${ligne} ${x(ans.length - 1)},126`} fill="#ffb020" fillOpacity="0.1" />
      <polyline points={ligne} fill="none" stroke="#ffb020" strokeWidth="2.2" />
      {ans.map((v, i) => (
        <circle
          key={i}
          cx={x(i)}
          cy={y(v)}
          r={i === ans.length - 1 ? 4 : 2.4}
          fill={i === ans.length - 1 ? "#ffb020" : "#0b0f14"}
          stroke="#ffb020"
          strokeWidth="1.5"
        />
      ))}
      {mois.map((v, i) => (
        <rect key={i} x={18 + i * 24} y={172 - (v / mm) * 36} width="16" height={(v / mm) * 36} fill="#35e0d2" fillOpacity={0.25 + 0.6 * (v / mm)} />
      ))}
    </Cadre>
  );
}

function Collision({ k }: { k: KpisUk }) {
  const grav = [...k.par_gravite].sort((a, b) => Number(a.code) - Number(b.code));
  let cumul = 0;
  const routes = [...k.par_type_route].sort((a, b) => (b.part_pct ?? 0) - (a.part_pct ?? 0)).slice(0, 5);
  const maxPart = routes[0]?.part_pct ?? 1;
  const tauxMax = Math.max(...routes.map((r) => r.taux_ksi_pct ?? 0), 1);
  return (
    <Cadre>
      {grav.map((g) => {
        const w = ((g.part_pct ?? 0) / 100) * (L - 36);
        const r = (
          <rect
            key={g.code}
            x={18 + cumul}
            y="18"
            width={Math.max(0, w - 2)}
            height="22"
            fill={["#ff3b30", "#ffb020", "#4c7dff"][Number(g.code) - 1] ?? "#4c7dff"}
          />
        );
        cumul += w;
        return r;
      })}
      {routes.map((r, i) => (
        <rect
          key={String(r.code)}
          x="18"
          y={58 + i * 23}
          width={((r.part_pct ?? 0) / maxPart) * (L - 36)}
          height="14"
          fill={rvb(couleurGravite(0.35 + 0.65 * ((r.taux_ksi_pct ?? 0) / tauxMax)))}
        />
      ))}
    </Cadre>
  );
}

function Vehicule({ k }: { k: KpisUk }) {
  const types = k.par_type_vehicule.slice(0, 7);
  const m = types[0]?.part_vehicules_pct ?? 1;
  return (
    <Cadre>
      {types.map((t, i) => {
        const h = Math.sqrt((t.part_vehicules_pct ?? 0) / m) * 140;
        return <rect key={String(t.code)} x={22 + i * 42} y={164 - h} width="30" height={h} rx="2" fill="#ffb020" fillOpacity={1 - i * 0.11} />;
      })}
      <line x1="14" x2={L - 14} y1="165" y2="165" stroke="#f3f1ea" strokeOpacity="0.3" />
    </Cadre>
  );
}

function Victimes({ k }: { k: KpisUk }) {
  const t = k.par_nb_victimes;
  const m = Math.max(...t.map((x) => x.collisions), 1);
  const tm = Math.max(...t.map((x) => x.taux_ksi_pct ?? 0), 1);
  return (
    <Cadre>
      {t.map((x, i) => {
        const r = 6 + Math.sqrt(x.collisions / m) * 62;
        const c = couleurGravite(0.4 + 0.6 * ((x.taux_ksi_pct ?? 0) / tm));
        return (
          <g key={x.code}>
            <circle cx={70 + i * 100} cy="92" r={r} fill={rvb(c, 0.18)} stroke={rvb(c)} strokeWidth="1.6" />
            <circle cx={70 + i * 100} cy="92" r="3" fill={rvb(c)} />
          </g>
        );
      })}
    </Cadre>
  );
}

function Conducteur({ k }: { k: KpisUk }) {
  const t = k.par_tranche_age_conducteur.filter((x) => x.code !== "inconnu");
  const m = Math.max(...t.map((x) => x.collisions), 1);
  const taux = t.map((x) => x.taux_ksi_pct ?? 0);
  const [tmi, tma] = [Math.min(...taux), Math.max(...taux)];
  const pas = (L - 40) / t.length;
  const pts = t.map((x, i) => `${20 + pas * (i + 0.5)},${70 - ((taux[i] - tmi) / (tma - tmi || 1)) * 50}`).join(" ");
  return (
    <Cadre>
      {t.map((x, i) => {
        const h = (x.collisions / m) * 80;
        return <rect key={x.code} x={20 + pas * i + 6} y={168 - h} width={pas - 12} height={h} fill="#4c7dff" fillOpacity="0.55" />;
      })}
      <polyline points={pts} fill="none" stroke="#ff3b30" strokeWidth="2" />
      {t.map((x, i) => (
        <circle key={x.code} cx={20 + pas * (i + 0.5)} cy={70 - ((taux[i] - tmi) / (tma - tmi || 1)) * 50} r="3" fill="#ff3b30" />
      ))}
    </Cadre>
  );
}

export function VignetteTableau({ slug, k }: { slug: string; k: KpisUk }) {
  switch (slug) {
    case "home":
      return <Home k={k} />;
    case "collision":
      return <Collision k={k} />;
    case "vehicule":
      return <Vehicule k={k} />;
    case "victimes":
      return <Victimes k={k} />;
    case "conducteur":
      return <Conducteur k={k} />;
    default:
      return (
        <Cadre>
          <g stroke="#f3f1ea" strokeOpacity="0.18" strokeDasharray="4 6" fill="none">
            <rect x="18" y="18" width={L - 36} height={H - 36} />
          </g>
        </Cadre>
      );
  }
}

/** Profils horaires des 7 jours (Metro I-94), empilés en lignes de crête. */
export function VignetteMetro({ volume, max }: { volume: Array<Array<number | null>>; max: number }) {
  return (
    <Cadre>
      {volume.map((ligne, j) => {
        const base = 40 + j * 20;
        const pts = ligne.map((v, h) => `${(18 + (h * (L - 36)) / 23).toFixed(1)},${(base - ((v ?? 0) / max) * 46).toFixed(1)}`).join(" ");
        return (
          <g key={j}>
            <polygon points={`18,${base} ${pts} ${L - 18},${base}`} fill="#0b0f14" />
            <polyline points={pts} fill="none" stroke={j < 5 ? "#ffb020" : "#35e0d2"} strokeOpacity={0.45 + j * 0.08} strokeWidth="1.6" />
          </g>
        );
      })}
    </Cadre>
  );
}

/** Matrice de confusion en carrés d'aire proportionnelle (Chicago). */
export function VignetteMatrice({ vp, fp, vn, fn }: { vp: number; fp: number; vn: number; fn: number }) {
  const m = Math.max(vp, fp, vn, fn, 1);
  const cote = (v: number) => Math.sqrt(v / m) * 66;
  const cases: [number, number, number, string][] = [
    [vp, 118, 52, "#ffb020"],
    [fn, 202, 52, "#ff3b30"],
    [fp, 118, 130, "#35e0d2"],
    [vn, 202, 130, "#4c7dff"],
  ];
  return (
    <Cadre>
      {cases.map(([v, cx, cy, c]) => (
        <rect key={c} x={cx - cote(v) / 2} y={cy - cote(v) / 2} width={cote(v)} height={cote(v)} fill={c} fillOpacity="0.22" stroke={c} strokeWidth="1.5" />
      ))}
    </Cadre>
  );
}

/** Un rang par jeu de données, un point par groupe trouvé par le clustering retenu. */
export function VignetteClusters({ groupes }: { groupes: number[] }) {
  const couleurs = ["#ffb020", "#35e0d2", "#4c7dff", "#ff3b30", "#3ddc84", "#cd92f0"];
  return (
    <Cadre>
      {groupes.map((n, r) => (
        <g key={r}>
          <line x1="24" x2={L - 24} y1={28 + r * 25} y2={28 + r * 25} stroke="#f3f1ea" strokeOpacity="0.08" />
          {Array.from({ length: n }, (_, i) => (
            <circle key={i} cx={40 + i * 26} cy={28 + r * 25} r="7" fill={couleurs[i % couleurs.length]} fillOpacity="0.85" />
          ))}
        </g>
      ))}
    </Cadre>
  );
}
