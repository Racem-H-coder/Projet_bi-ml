"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Transition de page « tunnel » : un balayage lumineux horizontal de 400 ms à chaque changement de route.
 * Purement décoratif, il ne retarde pas la navigation ; il est coupé par prefers-reduced-motion (voir globals.css).
 */
export function Tunnel() {
  const chemin = usePathname();
  const premier = useRef(true);
  const [passage, setPassage] = useState(0);

  useEffect(() => {
    if (premier.current) {
      premier.current = false;
      return;
    }
    setPassage((p) => p + 1);
  }, [chemin]);

  if (passage === 0) return null;
  return (
    <div key={passage} aria-hidden className="pointer-events-none fixed inset-0 z-[70] overflow-hidden motion-reduce:hidden">
      <div
        className="absolute inset-y-0 left-0 w-[55%] animate-tunnel"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgb(255 176 32 / 0.05) 30%, rgb(255 176 32 / 0.32) 62%, rgb(243 241 234 / 0.75) 80%, rgb(255 176 32 / 0.2) 88%, transparent 100%)",
          filter: "blur(6px)",
        }}
      />
    </div>
  );
}
