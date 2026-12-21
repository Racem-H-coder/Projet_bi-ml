"use client";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei/core/OrbitControls";
import { useMemo } from "react";
import type { PointCluster } from "@/types/clusters";
import { AdditiveBlending, Color } from "three";
export const palette = ["#ffb020", "#35e0d2", "#789aff", "#ff746b", "#6ce59d", "#cd92f0", "#f3f1ea"];
export default function NuageGL({ points, survol, isoler }: { points: PointCluster[]; survol: (g: number | null) => void; isoler: (g: number) => void }) {
  const [pos, col] = useMemo(() => {
    const pos = new Float32Array(points.length * 3),
      col = new Float32Array(points.length * 3);
    // Échelle robuste (98e centile) : quelques points extrêmes n'écrasent pas le nuage
    const abs = points.flatMap((p) => [Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])]).sort((a, b) => a - b);
    const max = abs[Math.floor(abs.length * 0.98)] || 1;
    points.forEach((p, i) => {
      pos.set(
        p.slice(0, 3).map((v) => (v * 3.2) / max),
        3 * i,
      );
      new Color(p[3] < 0 ? "#74808f" : palette[p[3] % palette.length]).toArray(col, 3 * i);
    });
    return [pos, col];
  }, [points]);
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [5, 3.6, 7], fov: 42 }}
      raycaster={{ params: { Mesh: {}, Line: { threshold: 1 }, LOD: {}, Sprite: {}, Points: { threshold: 0.11 } } }}
    >
      <points
        onPointerMove={(e) => {
          if (e.index !== undefined) survol(points[e.index][3]);
        }}
        onPointerOut={() => survol(null)}
        onClick={(e) => {
          if (e.index !== undefined) isoler(points[e.index][3]);
        }}
      >
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[pos, 3]} />
          <bufferAttribute attach="attributes-color" args={[col, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.06} vertexColors sizeAttenuation transparent opacity={0.9} blending={AdditiveBlending} depthWrite={false} />
      </points>
      <OrbitControls autoRotate={!matchMedia("(prefers-reduced-motion: reduce)").matches} autoRotateSpeed={0.65} enablePan={false} />
    </Canvas>
  );
}
