"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { ReactLenis } from "lenis/react";
import { useEffect, useState, type ReactNode } from "react";
import { FournisseurInfobulles } from "@/components/ui/primitives";

/** Fournisseurs globaux : requêtes API, défilement fluide (Lenis), infobulles, respect de prefers-reduced-motion. */
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  const [fluide, setFluide] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const maj = () => setFluide(!mq.matches);
    maj();
    mq.addEventListener("change", maj);
    return () => mq.removeEventListener("change", maj);
  }, []);

  // Lenis est monté À CÔTÉ du contenu, pas autour : l'activer ne recrée pas l'arbre de la page
  // (sinon chaque composant est remonté juste après le chargement : clic perdu, requêtes envoyées deux fois).
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <FournisseurInfobulles>
          {fluide ? <ReactLenis root options={{ lerp: 0.11, wheelMultiplier: 1, smoothWheel: true, anchors: true }} /> : null}
          {children}
        </FournisseurInfobulles>
      </MotionConfig>
    </QueryClientProvider>
  );
}
