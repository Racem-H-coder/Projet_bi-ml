"use client";
import type { ReactNode } from "react";
import { useWebGL } from "./PleinCadre";
import { Component } from "react";

class Protection extends Component<{ children: ReactNode; repli: ReactNode }, { echec: boolean }> {
  state = { echec: false };
  static getDerivedStateFromError() {
    return { echec: true };
  }
  render() {
    return this.state.echec ? this.props.repli : this.props.children;
  }
}

/** Cadre d'une scène 3D : la scène si WebGL est disponible (et souhaité), sinon l'aperçu statique. */
export function SceneCadre({
  children,
  apercu,
  className,
  superposition,
}: {
  children: ReactNode;
  apercu: ReactNode;
  className?: string;
  /** Instruments posés sur la scène (HUD). */
  superposition?: ReactNode;
}) {
  const gl = useWebGL();
  return (
    <div className="fiche">
      <div className="relative">
        {superposition}
        <div className={"cadre " + (className ?? "")} data-lenis-prevent>
          <Protection repli={apercu}>{gl.actif ? children : apercu}</Protection>
        </div>
      </div>
      {gl.possible && (
        <div>
          <button type="button" className="commande" onClick={() => gl.setActif(!gl.actif)}>
            {gl.actif ? "Afficher la vue statique" : "Activer la vue 3D"}
          </button>
        </div>
      )}
    </div>
  );
}
