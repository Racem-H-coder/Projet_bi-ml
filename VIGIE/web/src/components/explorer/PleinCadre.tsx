"use client";
import { Component, useEffect, useState, type ReactNode } from "react";

class Protection extends Component<{ children: ReactNode; repli: ReactNode; onEchec: () => void }, { echec: boolean }> {
  state = { echec: false };
  static getDerivedStateFromError() {
    return { echec: true };
  }
  componentDidCatch() {
    this.props.onEchec();
  }
  render() {
    return this.state.echec ? this.props.repli : this.props.children;
  }
}

/** WebGL disponible ? Actif par défaut sauf sur mobile et en mouvement réduit. */
export function useWebGL() {
  const [possible, setPossible] = useState(false);
  const [actif, setActif] = useState(false);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (gl) {
      setPossible(true);
      setActif(!matchMedia("(max-width: 700px), (prefers-reduced-motion: reduce)").matches);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }, []);
  return { possible, actif, setActif };
}

/**
 * Cadre plein écran des cartes : la scène occupe toute la largeur et la hauteur de la fenêtre,
 * l'en-tête et les instruments flottent par-dessus (sur mobile, ils passent sous la scène).
 * Sans `entete`, la carte est insérée dans une page qui a déjà le sien : elle prend la largeur de son conteneur.
 */
export function PleinCadre({
  entete,
  scene,
  repli,
  instruments,
  lateral,
  pied,
  bulle,
  onEchec,
}: {
  entete?: ReactNode;
  scene: ReactNode;
  repli: ReactNode;
  instruments: ReactNode;
  lateral: ReactNode;
  pied: ReactNode;
  bulle?: ReactNode;
  onEchec: () => void;
}) {
  return (
    <section className={"plein-cadre" + (entete ? "" : " pc-insere")} aria-label="Carte">
      <div className="pc-scene" data-lenis-prevent>
        <Protection repli={repli} onEchec={onEchec}>
          {scene}
        </Protection>
        <span aria-hidden className="pc-voile" />
        {bulle}
      </div>
      {entete ? <div className="pc-entete">{entete}</div> : null}
      <div className="pc-instruments">{instruments}</div>
      <div className="pc-lateral">{lateral}</div>
      <div className="pc-pied">{pied}</div>
    </section>
  );
}
