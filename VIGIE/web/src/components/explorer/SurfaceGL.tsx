"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei/core/OrbitControls";
import { BufferAttribute, BufferGeometry, Color, DoubleSide, SRGBColorSpace, Vector3 } from "three";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import type { MetroJour, MetroSurface } from "@/types/trois-d";
import { couleurGravite } from "./couleurs";
import { heure, nombre } from "@/lib/format";

const PAS_H = 0.42;
const PAS_J = 0.95;
const HAUT = 3.2;
const px = (h: number) => (h - 11.5) * PAS_H;
const pz = (j: number) => (j - 3) * PAS_J;

function cibles(s: MetroSurface, echelle: number) {
  const pos = new Float32Array(7 * 24 * 3);
  const col = new Float32Array(7 * 24 * 3);
  for (let j = 0; j < 7; j++)
    for (let h = 0; h < 24; h++) {
      const i = j * 24 + h;
      const t = (s.volume[j][h] ?? 0) / echelle;
      pos.set([px(h), t * HAUT, pz(j)], 3 * i);
      const c = couleurGravite(0.08 + 0.92 * t);
      const lin = new Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, SRGBColorSpace);
      col.set([lin.r, lin.g, lin.b], 3 * i);
    }
  const indices: number[] = [];
  for (let j = 0; j < 6; j++)
    for (let h = 0; h < 23; h++) {
      const i = j * 24 + h;
      const v = s.volume[j][h],
        d = s.volume[j][h + 1],
        b = s.volume[j + 1][h],
        db = s.volume[j + 1][h + 1];
      if (v !== null && d !== null && b !== null) indices.push(i, i + 1, i + 24);
      if (d !== null && b !== null && db !== null) indices.push(i + 1, i + 25, i + 24);
    }
  return { pos, col, indices };
}

function Relief({ s, echelle, immobile }: { s: MetroSurface; echelle: number; immobile: boolean }) {
  const cible = useMemo(() => cibles(s, echelle), [s, echelle]);
  const geometrie = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(7 * 24 * 3), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(7 * 24 * 3), 3));
    return g;
  }, []);
  useEffect(() => {
    geometrie.setIndex(cible.indices);
    if (immobile) {
      (geometrie.attributes.position as BufferAttribute).set(cible.pos);
      (geometrie.attributes.color as BufferAttribute).set(cible.col);
      geometrie.attributes.position.needsUpdate = true;
      geometrie.attributes.color.needsUpdate = true;
      geometrie.computeBoundingSphere();
    }
  }, [cible, geometrie, immobile]);
  useEffect(() => () => geometrie.dispose(), [geometrie]);
  // Transition douce entre deux météos
  useFrame((_, dt) => {
    if (immobile) return;
    const p = geometrie.attributes.position as BufferAttribute;
    const c = geometrie.attributes.color as BufferAttribute;
    const a = 1 - Math.pow(0.002, dt);
    let bouge = false;
    for (let i = 0; i < p.array.length; i++) {
      const d = cible.pos[i] - p.array[i];
      if (Math.abs(d) > 1e-4) {
        (p.array as Float32Array)[i] += d * a;
        bouge = true;
      }
      (c.array as Float32Array)[i] += (cible.col[i] - c.array[i]) * a;
    }
    if (bouge) {
      p.needsUpdate = true;
      c.needsUpdate = true;
      geometrie.computeBoundingSphere();
    }
  });
  return (
    <group>
      <mesh geometry={geometrie}>
        <meshBasicMaterial side={DoubleSide} vertexColors transparent opacity={0.94} />
      </mesh>
      <mesh geometry={geometrie} position={[0, 0.004, 0]}>
        <meshBasicMaterial wireframe color="#f3f1ea" transparent opacity={0.1} />
      </mesh>
    </group>
  );
}

function Intro({ immobile }: { immobile: boolean }) {
  const fin = useMemo(() => new Vector3(7.6, 5.6, 8.4), []);
  const t = useRef(0);
  useFrame(({ camera }, dt) => {
    if (immobile || t.current > 2.6) return;
    t.current += dt;
    camera.position.lerp(fin, 1 - Math.pow(0.02, dt));
  });
  return null;
}

interface Etiquette {
  cle: string;
  position: [number, number, number];
  texte: string;
  note?: boolean;
}

/** Positionne des étiquettes DOM (hors du canevas) sur des points 3D, à chaque image. */
function Projecteur({ etiquettes, noeuds }: { etiquettes: Etiquette[]; noeuds: RefObject<(HTMLSpanElement | null)[]> }) {
  const v = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    etiquettes.forEach((e, i) => {
      const el = noeuds.current?.[i];
      if (!el) return;
      v.set(...e.position).project(camera);
      const visible = v.z < 1;
      el.style.opacity = visible ? "1" : "0";
      el.style.transform = `translate(${(((v.x + 1) / 2) * size.width).toFixed(1)}px, ${(((1 - v.y) / 2) * size.height).toFixed(1)}px)`;
    });
  });
  return null;
}

export default function SurfaceGL({
  s,
  echelle,
  jours,
  annotations,
}: {
  s: MetroSurface;
  /** Volume correspondant à la hauteur maximale (commun à toutes les météos, pour comparer). */
  echelle: number;
  jours: MetroJour[];
  annotations: { jour: number; heure: number; volume: number; libelle: string }[];
}) {
  const immobile = typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const noeuds = useRef<(HTMLSpanElement | null)[]>([]);
  const etiquettes = useMemo<Etiquette[]>(
    () => [
      ...jours.map((j) => ({ cle: "j" + j.index, position: [px(0) - 0.6, 0, pz(j.index)] as [number, number, number], texte: j.libelle_court })),
      ...[0, 6, 12, 18, 23].map((h) => ({ cle: "h" + h, position: [px(h), 0, pz(6) + 0.8] as [number, number, number], texte: heure(h) })),
      ...annotations.map((a) => ({
        cle: a.libelle,
        position: [px(a.heure), (a.volume / echelle) * HAUT + 0.1, pz(a.jour)] as [number, number, number],
        texte: `${a.libelle} · ${heure(a.heure)} · ${nombre(a.volume)} véh./h`,
        note: true,
      })),
    ],
    [jours, annotations, echelle],
  );
  return (
    <div className="absolute inset-0">
      <Canvas
        dpr={[1, typeof window !== "undefined" && window.innerWidth < 700 ? 1.5 : 2]}
        camera={{ position: immobile ? [7.6, 5.6, 8.4] : [15, 11, 16], fov: 40 }}
      >
        <Intro immobile={immobile} />
        <Relief s={s} echelle={echelle} immobile={immobile} />
        <gridHelper args={[12, 24, "#3b4a57", "#1c252e"]} position={[0, -0.01, 0]} />
        <Projecteur etiquettes={etiquettes} noeuds={noeuds} />
        <OrbitControls
          makeDefault
          autoRotate={!immobile}
          autoRotateSpeed={0.35}
          enablePan={false}
          minDistance={6}
          maxDistance={20}
          maxPolarAngle={Math.PI / 2.15}
        />
      </Canvas>
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {etiquettes.map((e, i) => (
          <span
            key={e.cle}
            ref={(el) => {
              noeuds.current[i] = el;
            }}
            className="surface-ancre"
          >
            <span className={e.note ? "surface-note" : "surface-axe"}>{e.texte}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
