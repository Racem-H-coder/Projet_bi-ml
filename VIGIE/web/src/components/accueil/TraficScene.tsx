"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import gsap from "gsap";
import { Vector2 } from "three";

/**
 * Traînées de phares en pose longue sur la route de l'image du héros.
 * `densite` (0–1) = collisions de l'heure courante / heure la plus chargée : elle fixe le nombre de traînées
 * allumées (de 5 à 37) ; la transition entre deux heures est lissée.
 */
const fragmentShader = `
uniform float temps, densite, avance;
uniform vec2 phare;
varying vec2 uvRoute;
void main() {
  vec2 p = uvRoute;
  float depth = pow(max(0.,(.525-p.y)*1.62),.8);
  float centre = .673 + .077*sin(depth*5.)*exp(-depth*2.) - .393*depth*depth;
  float lane = (p.x-centre)/max(.002,.655*depth);
  vec3 light = vec3(0.);
  float allumees = 5. + densite*32.;
  for(int i=0;i<38;i++){
    float fi=float(i);
    float side=mod(fi,2.)==0.?1.:-1.;
    float route=side*(.15+.76*fract(sin(fi*45.17)*4582.51));
    float phase=fract(fi*.618+temps*.068+avance*.07);
    float pulse=exp(-abs(depth-phase*phase)*24.);
    float line=exp(-abs(lane-route)*180.);
    vec3 couleur=side>0.?vec3(1.,.14,.025):vec3(.44,.85,1.);
    light+=line*pulse*couleur*clamp(allumees-fi,0.,1.);
  }
  light*=smoothstep(0.,.025,depth);
  float beam=.08*exp(-length((p-phare)*vec2(1.,1.4))*7.);
  gl_FragColor=vec4(light+beam,clamp(max(max(light.r,light.b),beam),0.,.9));
}`;

function Trainees({ densite, fige }: { densite: number; fige: boolean }) {
  const uniforms = useMemo(
    () => ({ temps: { value: 0 }, densite: { value: densite }, avance: { value: 0 }, phare: { value: new Vector2(0.5, 0.5) } }),
    // La densité initiale seulement : la suite est lissée dans useFrame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const cible = useRef(densite);
  cible.current = densite;
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const trigger = ScrollTrigger.create({
      trigger: ".route-hero",
      start: "top top",
      end: "bottom top",
      onUpdate: (s) => {
        uniforms.avance.value = s.progress;
      },
    });
    const pointeur = (e: PointerEvent) => uniforms.phare.value.set(e.clientX / window.innerWidth, 1 - e.clientY / window.innerHeight);
    window.addEventListener("pointermove", pointeur, { passive: true });
    return () => {
      trigger.kill();
      window.removeEventListener("pointermove", pointeur);
    };
  }, [uniforms]);
  useFrame((_, dt) => {
    const pas = Math.min(dt, 0.1);
    if (!fige) uniforms.temps.value += pas;
    uniforms.densite.value += (cible.current - uniforms.densite.value) * Math.min(1, pas * 2.2);
  });
  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader="varying vec2 uvRoute; void main(){uvRoute=uv;gl_Position=vec4(position.xy,0.,1.);}"
        fragmentShader={fragmentShader}
      />
    </mesh>
  );
}

export default function TraficScene({ densite, fige = false }: { densite: number; fige?: boolean }) {
  return (
    <Canvas dpr={[1, 1.5]} gl={{ alpha: true, antialias: false, powerPreference: "low-power" }} frameloop={fige ? "demand" : "always"}>
      <Trainees densite={densite} fige={fige} />
    </Canvas>
  );
}
