/**
 * Entrée principale du site : une carte par thème (`THEMES`), puis la carte 3D du Royaume-Uni dans la sixième case.
 *
 * Toute la carte est cliquable, mais seul le titre est un lien : son `::after` couvre la carte,
 * le lecteur d'écran annonce donc « Collisions » et non tout le contenu.
 */
import Image from "next/image";
import Link from "next/link";
import { FlecheSignal } from "@/components/signaletique/RoadSign";
import { GlowCard } from "@/components/ui/GlowCard";
import { Picto } from "@/components/ui/WarningLight";
import { CHEMIN_CARTE_UK, THEMES, type Theme } from "@/config/themes";
import { nombre } from "@/lib/format";

/** Ce que contient la page du thème, dans l'ordre où on le rencontre. */
function contenu(t: Theme): string[] {
  const n = t.questions.length;
  return [t.tableau ? "Tableau de bord" : "Visualisations 3D", `${nombre(n)} question${n > 1 ? "s" : ""}`, ...(t.clusters.length ? ["Profils types"] : [])];
}

export function CartesThemes() {
  return (
    <div className="grid gap-4 sm:auto-rows-fr sm:grid-cols-2 lg:grid-cols-3">
      <ul className="contents">
        {THEMES.map((t) => (
          <GlowCard
            key={t.slug}
            as="li"
            lueur="bleu"
            className="flex flex-col p-5 focus-within:border-accent hover:-translate-y-0.5 hover:border-bordure-forte sm:p-6"
          >
            <div className="flex items-center gap-4">
              <span
                aria-hidden
                className="relative grid size-12 shrink-0 place-items-center rounded-[7px] bg-portique-bleu text-white after:absolute after:inset-[3px] after:rounded-[5px] after:border-[1.5px] after:border-white/90"
              >
                <Picto nom={t.picto} className="size-6" />
              </span>
              <h3 className="min-w-0 text-titre-3">
                <Link
                  href={t.href}
                  data-lien-theme={t.slug}
                  className="outline-none after:absolute after:inset-0 after:rounded-(--r-3) focus-visible:after:outline-2 focus-visible:after:-outline-offset-4 focus-visible:after:outline-accent"
                >
                  {t.titre}
                </Link>
              </h3>
              <FlecheSignal className="ml-auto size-5 text-accent-texte transition-transform duration-300 ease-(--sortie-douce) group-hover/carte:translate-x-1" />
            </div>
            <p className="mt-4 text-texte">{t.description}</p>
            <ul className="mt-auto flex flex-wrap gap-x-2 pt-3 text-[0.86rem] text-texte-doux">
              {contenu(t).map((c, i, tous) => (
                <li key={c} className="flex gap-x-2">
                  {c}
                  {i < tous.length - 1 ? <span aria-hidden>·</span> : null}
                </li>
              ))}
            </ul>
          </GlowCard>
        ))}
      </ul>
      <Link className="atlas-image" href={CHEMIN_CARTE_UK}>
        <Image src="/atlas-uk.webp" alt="" fill sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw" />
        <strong>Carte 3D du Royaume-Uni</strong>
      </Link>
    </div>
  );
}
