"use client";
import Map, { Marker } from "react-map-gl/maplibre";
import { setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// Même fond que la carte du Royaume-Uni : style vectoriel CARTO Dark Matter, utilisable sans clé.
// (Les tuiles raster « dark_all » de CARTO, elles, sont servies avec un filigrane « API KEY REQUIRED ».)
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
const FOND = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

/** Emprise de la ville de Chicago (ouest, sud, est, nord). */
/** Limites de déplacement (ouest, sud, est, nord). */
const LIMITES: [number, number, number, number] = [-88.3, 41.45, -87.2, 42.2];

const EMPRISE: [[number, number], [number, number]] = [
  [-87.98, 41.6],
  [-87.48, 42.07],
];

export default function CarteChicagoGL({ latitude, longitude, changer }: { latitude: number; longitude: number; changer: (lat: number, lon: number) => void }) {
  const connu = Number.isFinite(latitude) && Number.isFinite(longitude);
  return (
    <Map
      initialViewState={{ bounds: EMPRISE, fitBoundsOptions: { padding: 8 } }}
      maxBounds={LIMITES}
      mapStyle={FOND}
      attributionControl={false}
      dragRotate={false}
      pitchWithRotate={false}
      cursor="crosshair"
      style={{ width: "100%", height: "100%" }}
      onClick={(e) => changer(+e.lngLat.lat.toFixed(6), +e.lngLat.lng.toFixed(6))}
    >
      {connu ? (
        <Marker longitude={longitude} latitude={latitude} anchor="center">
          <span
            aria-hidden
            className="block size-3.5 rounded-full border-2 border-white bg-cyan shadow-[0_0_0_6px_rgb(53_224_210/0.25),0_0_18px_var(--cyan)]"
          />
        </Marker>
      ) : null}
    </Map>
  );
}
