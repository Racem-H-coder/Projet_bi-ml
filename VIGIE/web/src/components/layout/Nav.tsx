"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/signaletique/Logo";
import { FlecheSignal, RoadSign } from "@/components/signaletique/RoadSign";
import { navigationPrincipale, navigationSecondaire, navigationThemes } from "@/config/site";
import { CHEMIN_CLUSTERS, themeDeClusters } from "@/config/themes";
import { cn } from "@/lib/utils";
import { BasculeTheme } from "./BasculeTheme";

/** Entrée active : la page, ses sous-pages, et les clusters d'un jeu de données pour le thème qui les porte. */
function actif(chemin: string, href: string): boolean {
  if (chemin.startsWith(`${CHEMIN_CLUSTERS}/`)) return themeDeClusters(chemin.split("/")[2])?.href === href;
  return chemin === href || chemin.startsWith(`${href}/`);
}

/**
 * Barre de navigation fine et translucide. Elle se rétracte quand on descend et revient dès qu'on remonte.
 * L'entrée active devient un petit panneau de portique. Sous 1024 px, les entrées passent dans le menu plein écran.
 */
export function Nav() {
  const chemin = usePathname();
  const { scrollY } = useScroll();
  const [cachee, setCachee] = useState(false);
  const [detachee, setDetachee] = useState(false);
  const [menu, setMenu] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  const panneau = useRef<HTMLDivElement>(null);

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

  // Menu ouvert : Échap le ferme et rend le focus au bouton ; Tab reste entre la barre et le menu ; il se ferme si la barre complète apparaît.
  useEffect(() => {
    if (!menu) return;
    const large = window.matchMedia("(min-width: 64rem)");
    const fermer = () => setMenu(false);
    function clavier(e: KeyboardEvent) {
      if (e.key === "Escape") {
        fermer();
        bouton.current?.focus();
      } else if (e.key === "Tab" && !e.shiftKey) {
        const derniers = panneau.current?.querySelectorAll<HTMLElement>("a, button");
        if (derniers?.length && document.activeElement === derniers[derniers.length - 1]) {
          e.preventDefault();
          bouton.current?.focus();
        }
      }
    }
    large.addEventListener("change", fermer);
    document.addEventListener("keydown", clavier);
    return () => {
      large.removeEventListener("change", fermer);
      document.removeEventListener("keydown", clavier);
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
            <Link href="/" className="-ml-1 rounded-md px-1 py-1 text-texte lg:max-xl:[&_.signal]:hidden">
              <Logo avecBaseline />
              <span className="sr-only"> — accueil</span>
            </Link>

            <ul className="ml-auto hidden items-center whitespace-nowrap lg:flex">
              {navigationPrincipale.map((e) => {
                const ici = actif(chemin, e.href);
                return (
                  <li key={e.href}>
                    {ici ? (
                      <RoadSign href={e.href} taille="sm" direction={null} className="mx-1">
                        <span aria-current="page">{e.label}</span>
                      </RoadSign>
                    ) : (
                      <Link
                        href={e.href}
                        className="group relative flex items-center gap-2 rounded-full px-2 py-2.5 signal tracking-[0.08em] text-texte-doux transition-colors duration-300 hover:text-texte xl:px-2.5 min-[90rem]:px-3.5 min-[90rem]:tracking-[0.12em]"
                      >
                        {e.espace === "copilote" ? <span aria-hidden className="size-1.5 rounded-full bg-ia shadow-[0_0_8px_var(--ia)]" /> : null}
                        {e.label}
                        <FlecheSignal
                          direction="haut-droite"
                          className="absolute top-0.5 right-0 size-2.5 -translate-x-1 text-accent opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100"
                        />
                      </Link>
                    )}
                  </li>
                );
              })}
              <li aria-hidden className="mx-2 h-4 w-px bg-bordure-forte min-[90rem]:mx-3" />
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
              ref={bouton}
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
            ref={panneau}
            id="menu-mobile"
            className="fixed inset-0 z-40 overflow-y-auto bg-fond pt-(--hauteur-nav) lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            onClick={(e) => {
              // Le lien de la page courante ne change pas d'adresse : on ferme quand même.
              if ((e.target as HTMLElement).closest("a")) setMenu(false);
            }}
            data-lenis-prevent
          >
            <nav aria-label="Menu" className="conteneur flex min-h-full flex-col py-6">
              <p id="menu-themes" className="signal text-texte-discret">
                Cinq thèmes
              </p>
              <ul aria-labelledby="menu-themes" className="mt-4 grid gap-3 md:grid-cols-2">
                {navigationThemes.map((e, i) => (
                  <motion.li
                    key={e.href}
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 * i + 0.05, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <RoadSign
                      href={e.href}
                      detail={e.description}
                      cartouche={actif(chemin, e.href) ? "Ici" : undefined}
                      className="flex h-full w-full text-[1rem]"
                    >
                      <span aria-current={actif(chemin, e.href) ? "page" : undefined}>{e.label}</span>
                    </RoadSign>
                  </motion.li>
                ))}
              </ul>
              <div className="mt-6 pointilles text-texte/30" aria-hidden />
              <ul className="mt-3 flex flex-col">
                {[...navigationPrincipale.filter((e) => e.espace === "copilote"), { href: "/", label: "Accueil" }, ...navigationSecondaire].map((e) => (
                  <li key={e.href}>
                    <Link
                      href={e.href}
                      aria-current={(e.href === "/" ? chemin === "/" : actif(chemin, e.href)) ? "page" : undefined}
                      className="block py-2.5 font-titre text-titre-3 text-texte aria-[current=page]:text-accent-texte"
                    >
                      {e.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex items-center justify-between pt-6">
                <span className="signal text-texte-discret">Affichage</span>
                <BasculeTheme className="h-11" />
              </div>
            </nav>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
