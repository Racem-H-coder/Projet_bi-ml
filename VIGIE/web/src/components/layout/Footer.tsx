import Link from "next/link";
import { LaneDivider } from "@/components/signaletique/LaneDivider";
import { Logo } from "@/components/signaletique/Logo";
import { equipe, nomAffiche } from "@/config/team";
import { navigationPied, navigationPrincipale, site, sources } from "@/config/site";

/** Pied de page : sources et licences, équipe, rappel du cadre pédagogique. */
export function Footer() {
  return (
    <footer className="relative mt-16 lg:mt-24">
      <LaneDivider double />
      <div className="conteneur grid grid-cols-2 gap-x-10 gap-y-10 pt-12 pb-10 lg:grid-cols-12">
        <div className="col-span-2 lg:col-span-4">
          <Logo className="text-[1.6rem]" />
          <p className="mt-5 max-w-[34ch] text-[0.95rem] text-texte-doux">
            Chaque lumière est une collision. La plateforme du projet «&nbsp;{site.projet}&nbsp;».
          </p>
          <p className="mt-6 signal leading-relaxed text-texte-discret">{site.ecole}</p>
        </div>

        <nav aria-label="Plan du site" className="lg:col-span-2">
          <h2 className="signal font-signal text-texte-discret">Directions</h2>
          <ul className="mt-5 flex flex-col gap-2.5 text-[0.95rem]">
            {[...navigationPrincipale, ...navigationPied].map((e) => (
              <li key={e.href}>
                <Link href={e.href} className="text-texte-doux transition-colors hover:text-accent">
                  {e.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="order-last col-span-2 lg:order-none lg:col-span-4">
          <h2 className="signal font-signal text-texte-discret">Sources et licences</h2>
          <ul className="mt-5 flex flex-col gap-4">
            {sources.map((s) => (
              <li key={s.nom} className="text-[0.9rem] leading-snug">
                <a href={s.url} target="_blank" rel="noreferrer" className="text-texte transition-colors hover:text-accent">
                  {s.nom}
                </a>
                <span className="block text-texte-doux">{s.jeu}</span>
                <span className="mt-0.5 block chiffre text-[0.72rem] text-texte-discret">{s.licence}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2">
          <h2 className="signal font-signal text-texte-discret">Équipe</h2>
          <ul className="mt-5 flex flex-col gap-2.5 text-[0.95rem]">
            {equipe.map((m) => (
              <li key={m.numero} className="flex items-baseline gap-2.5 text-texte-doux">
                <span className="chiffre text-[0.7rem] text-texte-discret">{String(m.numero).padStart(2, "0")}</span>
                <Link href="/equipe" className="transition-colors hover:text-accent">
                  {nomAffiche(m)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-bordure">
        <div className="conteneur flex flex-col gap-2 py-6 text-[0.8rem] text-texte-discret sm:flex-row sm:items-center sm:justify-between">
          <p>Outil pédagogique : les modèles sont entraînés sur des accidents déclarés et ne constituent pas un outil opérationnel.</p>
          <p className="shrink-0 chiffre text-[0.7rem]">Fond de carte © CARTO · © OpenStreetMap</p>
        </div>
      </div>
    </footer>
  );
}
