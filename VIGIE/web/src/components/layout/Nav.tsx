"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/signaletique/Logo";
import { FlecheSignal, RoadSign } from "@/components/signaletique/RoadSign";
import { navigationPrincipale, navigationSecondaire } from "@/config/site";
import { cn } from "@/lib/utils";
import { BasculeTheme } from "./BasculeTheme";

function actif(chemin: string, href: string): boolean {
  return chemin === href || chemin.startsWith(`${href}/`);
}

/**
 * Barre de navigation fine et translucide. Elle se rétracte quand on descend et revient dès qu'on remonte.
 * L'entrée active devient un petit panneau de portique.
 */
export function Nav() {
  const chemin = usePathname();
  const { scrollY } = useScroll();
  const [cachee, setCachee] = useState(false);
  const [detachee, setDetachee] = useState(false);
  const [menu, setMenu] = useState(false);

  useMotionValueEvent(scrollY, "change", (y) => {
    const avant = scrollY.getPrevious() ?? 0;
    setDetachee(y > 24);
    if (menu) return;
    if (y > avant && y > 160) setCachee(true);
    else if (y < avant - 4 || y < 160) setCachee(false);
  });

  useEffect(() => setMenu(false), [chemin]);

  useEffect(() => {
    document.documentElement.style.overflow = menu ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [menu]);

  return (
    <>
      <a
        href="#contenu"
        className="fixed top-3 left-3 z-[100] -translate-y-20 rounded-full bg-accent px-4 py-3 signal text-accent-encre transition-transform focus-visible:translate-y-0"
      >
        Aller au contenu
      </a>
      <motion.header
        className="fixed inset-x-0 top-0 z-50"
        animate={{ y: cachee ? "-110%" : "0%" }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        onFocusCapture={() => setCachee(false)}
      >
        <div
          className={cn(
            "transition-[background-color,border-color,backdrop-filter] duration-500",
            detachee || menu ? "border-x-0 border-t-0 verre" : "border-b border-transparent",
          )}
        >
          <nav aria-label="Navigation principale" className="conteneur flex h-(--hauteur-nav) items-center gap-6">
            <Link href="/" className="-ml-1 rounded-md px-1 py-1 text-texte">
              <Logo avecBaseline />
              <span className="sr-only"> — accueil</span>
            </Link>

            <ul className="ml-auto hidden items-center gap-1 lg:flex">
              {navigationPrincipale.map((e) => {
                const ici = actif(chemin, e.href);
                return (
                  <li key={e.href}>
                    {ici ? (
                      <RoadSign href={e.href} taille="sm" couleur={e.espace === "predire" ? "vert" : "bleu"} direction={null} className="mx-1">
                        <span aria-current="page">{e.label}</span>
                      </RoadSign>
                    ) : (
                      <Link
                        href={e.href}
                        className="group flex items-center gap-2 rounded-full px-3.5 py-2.5 signal text-texte-doux transition-colors duration-300 hover:text-texte"
                      >
                        {e.espace === "copilote" ? <span aria-hidden className="size-1.5 rounded-full bg-ia shadow-[0_0_8px_var(--ia)]" /> : null}
                        {e.label}
                        <FlecheSignal
                          direction="haut-droite"
                          className="size-3 -translate-x-1 text-accent opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100"
                        />
                      </Link>
                    )}
                  </li>
                );
              })}
              <li aria-hidden className="mx-3 h-4 w-px bg-bordure-forte" />
              {navigationSecondaire.map((e) => (
                <li key={e.href}>
                  <Link
                    href={e.href}
                    aria-current={actif(chemin, e.href) ? "page" : undefined}
                    className={cn(
                      "rounded-full px-3 py-2.5 text-[0.86rem] transition-colors duration-300",
                      actif(chemin, e.href) ? "text-accent" : "text-texte-doux hover:text-texte",
                    )}
                  >
                    {e.label}
                  </Link>
                </li>
              ))}
              <li className="ml-2">
                <BasculeTheme />
              </li>
            </ul>

            <button
              type="button"
              className="ml-auto grid size-11 place-items-center rounded-full border border-bordure-forte text-texte lg:hidden"
              aria-expanded={menu}
              aria-controls="menu-mobile"
              aria-label={menu ? "Fermer le menu" : "Ouvrir le menu"}
              onClick={() => setMenu((m) => !m)}
            >
              <span className="relative block h-3 w-5" aria-hidden>
                <span className={cn("absolute inset-x-0 top-0 h-0.5 bg-current transition-transform duration-300", menu && "translate-y-[5px] rotate-45")} />
                <span
                  className={cn("absolute inset-x-0 bottom-0 h-0.5 bg-current transition-transform duration-300", menu && "-translate-y-[5px] -rotate-45")}
                />
              </span>
            </button>
          </nav>
        </div>
      </motion.header>

      <AnimatePresence>
        {menu ? (
          <motion.div
            id="menu-mobile"
            className="fixed inset-0 z-40 overflow-y-auto bg-fond pt-(--hauteur-nav) lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            data-lenis-prevent
          >
            <div className="conteneur flex min-h-full flex-col gap-4 py-8">
              <p className="signal text-texte-discret">Trois directions</p>
              {navigationPrincipale.map((e, i) => (
                <motion.div
                  key={e.href}
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.06 * i + 0.05, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                >
                  <RoadSign
                    href={e.href}
                    taille="lg"
                    couleur={e.espace === "predire" ? "vert" : "bleu"}
                    direction={e.espace === "explorer" ? "haut-droite" : "droite"}
                    detail={e.description}
                    className="flex w-full"
                  >
                    {e.label}
                  </RoadSign>
                </motion.div>
              ))}
              <div className="my-4 pointilles text-texte/30" aria-hidden />
              <ul className="flex flex-col">
                {[{ href: "/", label: "Accueil", description: "" }, ...navigationSecondaire].map((e) => (
                  <li key={e.href}>
                    <Link href={e.href} className="block py-2.5 font-titre text-titre-3 text-texte">
                      {e.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex items-center justify-between pt-6">
                <span className="signal text-texte-discret">Affichage</span>
                <BasculeTheme />
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
