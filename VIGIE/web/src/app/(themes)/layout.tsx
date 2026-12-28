import type { ReactNode } from "react";
import "./exploration.css";
import "./themes.css";

/** Pages de thème et leurs sous-pages (carte, clusters) : ce niveau ne fait que charger les styles. */
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
