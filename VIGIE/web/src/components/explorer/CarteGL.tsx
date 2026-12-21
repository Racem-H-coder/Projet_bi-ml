"use client";
import DeckGL from "@deck.gl/react";
import { ColumnLayer, ScatterplotLayer } from "@deck.gl/layers";
import { FlyToInterpolator, type MapViewState, type PickingInfo } from "@deck.gl/core";
import Map from "react-map-gl/maplibre";
import { setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";

/*
 * Avec webpack, MapLibre ne peut pas déduire l'adresse de son worker (import.meta.url) :
 * on lui donne la copie servie par `public/maplibre/` (même version que node_modules/maplibre-gl).
 */
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export interface Colonne {
  coord: [number, number];
  /** Hauteur, en mètres. */
  hauteur: number;
  couleur: [number, number, number];
  /** Index de l'objet source (pour l'info-bulle). */
  index: number;
}

export interface Survol {
  x: number;
  y: number;
  index: number;
}

export interface Vue {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

const FOND = "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json";

export default function CarteGL({
  points,
  vue,
  rayon,
  halo = true,
  reinitialisation,
  onSurvol,
  onErreur,
}: {
  points: Colonne[];
  vue: Vue;
  /** Rayon des colonnes, en mètres. */
  rayon: number;
  halo?: boolean;
  /** Change de valeur pour relancer le vol vers la vue initiale. */
  reinitialisation: number;
  onSurvol: (s: Survol | null) => void;
  onErreur: () => void;
}) {
  const courante = useRef<MapViewState>({ ...vue, zoom: vue.zoom - 1.6, pitch: 20 });
  const [vueInitiale, setVueInitiale] = useState<MapViewState>(courante.current);
  const conteneur = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(false);

  // Vol d'introduction (et réinitialisation)
  useEffect(() => {
    const immobile = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setVueInitiale({ ...vue, ...(!immobile && { transitionDuration: 2200, transitionInterpolator: new FlyToInterpolator({ speed: 1.4 }) }) });
  }, [vue, reinitialisation]);

  // Molette : la page défile ; Ctrl/⌘ + molette zoome la carte
  useEffect(() => {
    const el = conteneur.current;
    if (!el) return;
    let minuterie = 0;
    const molette = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const v = courante.current;
        setVueInitiale({ ...v, zoom: Math.min(16, Math.max(3, v.zoom - e.deltaY * 0.0035)) });
      } else {
        setIndice(true);
        clearTimeout(minuterie);
        minuterie = window.setTimeout(() => setIndice(false), 1400);
      }
    };
    el.addEventListener("wheel", molette, { passive: false });
    return () => {
      el.removeEventListener("wheel", molette);
      clearTimeout(minuterie);
    };
  }, []);

  const couches = useMemo(
    () => [
      ...(halo
        ? [
            new ScatterplotLayer<Colonne>({
              id: "halo",
              data: points,
              getPosition: (p) => p.coord,
              getRadius: rayon * 2.6,
              getFillColor: (p) => [...p.couleur, 46],
              radiusUnits: "meters",
              parameters: {
                depthWriteEnabled: false,
                blend: true,
                blendColorOperation: "add",
                blendColorSrcFactor: "src-alpha",
                blendColorDstFactor: "one",
                blendAlphaOperation: "add",
                blendAlphaSrcFactor: "one",
                blendAlphaDstFactor: "one",
              },
              updateTriggers: { getFillColor: points },
            }),
          ]
        : []),
      new ColumnLayer<Colonne>({
        id: "colonnes",
        data: points,
        getPosition: (p) => p.coord,
        getElevation: (p) => p.hauteur,
        getFillColor: (p) => p.couleur,
        radius: rayon,
        diskResolution: 6,
        extruded: true,
        pickable: true,
        autoHighlight: true,
        highlightColor: [243, 241, 234, 220],
        material: { ambient: 0.85, diffuse: 0.55, shininess: 48, specularColor: [255, 220, 170] },
        transitions: { getElevation: { duration: 600 } },
        onHover: (info: PickingInfo<Colonne>) => onSurvol(info.object ? { x: info.x, y: info.y, index: info.object.index } : null),
      }),
    ],
    [points, rayon, halo, onSurvol],
  );

  return (
    <div ref={conteneur} className="absolute inset-0">
      <DeckGL
        initialViewState={vueInitiale}
        onViewStateChange={({ viewState }) => {
          courante.current = viewState as MapViewState;
        }}
        controller={{ scrollZoom: false, dragRotate: true, touchRotate: true, keyboard: true }}
        layers={couches}
        useDevicePixels={typeof window !== "undefined" && window.innerWidth < 700 ? 1.5 : 2}
        onError={onErreur}
        getCursor={({ isHovering, isDragging }) => (isDragging ? "grabbing" : isHovering ? "pointer" : "grab")}
      >
        <Map mapStyle={FOND} reuseMaps attributionControl={false} />
      </DeckGL>
      <p className={"carte-indice" + (indice ? " est-visible" : "")} aria-hidden>
        Ctrl + molette pour zoomer
      </p>
    </div>
  );
}
