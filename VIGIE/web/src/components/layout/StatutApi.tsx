"use client";
import { useEffect, useState } from "react";
import { site } from "@/config/site";
export function StatutApi() {
  const [horsLigne, setHorsLigne] = useState(false);
  useEffect(() => {
    let actif = true;
    async function verifier() {
      try {
        const r = await fetch(site.apiUrl + "/health", { signal: AbortSignal.timeout(6500), cache: "no-store" });
        if (actif) setHorsLigne(!r.ok);
      } catch {
        if (actif) setHorsLigne(true);
      }
    }
    void verifier();
    const id = setInterval(verifier, 45000);
    return () => {
      actif = false;
      clearInterval(id);
    };
  }, []);
  return horsLigne ? (
    <aside role="status" className="conteneur bg-surface py-2 text-sm">
      L’API est hors ligne. Les cartes, les profils et les indicateurs restent consultables dans Explorer.
    </aside>
  ) : null;
}
