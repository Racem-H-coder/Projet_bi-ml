/**
 * « Ce qu'il faut retenir » : 3 ou 4 chiffres clés, en pleine largeur du `.conteneur`.
 *
 *   <Retenir repere={<>DfT · <span className="chiffre">2024</span></>} constats={constats} sources={[{ href, label }]}>
 *     …complément facultatif, affiché sous les chiffres (ex. <EcartRapport />)
 *   </Retenir>
 *
 * - `constats` : tableau `Constat[]` (`lib/constats.ts`), déjà calculé à partir de `public/data/`.
 * - `repere`   : petit libellé au-dessus du titre (origine et période des données).
 * - `sources`  : fichiers de données d'où viennent les chiffres.
 * - `niveau`   : niveau du titre (2 par défaut ; 4 sur l'accueil, où le bloc est sous un h3).
 */
import { Fragment, type ReactNode } from "react";
import type { Comparaison, Constat, Morceau } from "@/lib/constats";

export function Phrase({ morceaux }: { morceaux: Morceau[] }) {
  return (
    <>
      {morceaux.map((m, i) =>
        typeof m === "string" ? (
          <span key={i}>{m}</span>
        ) : "chiffre" in m ? (
          <span key={i} className="chiffre text-texte">
            {m.chiffre}
          </span>
        ) : (
          <strong key={i} className="font-medium text-texte">
            {m.terme}
          </strong>
        ),
      )}
    </>
  );
}

/** Nom de champ du JSON, coupé si besoin après un point plutôt qu'au milieu d'un mot. */
function Source({ chemin }: { chemin: string }) {
  return chemin.split(/(?<=\.)/).map((morceau, i) => (
    <Fragment key={i}>
      {i ? <wbr /> : null}
      {morceau}
    </Fragment>
  ));
}

export function Retenir({
  repere,
  constats,
  sources,
  niveau = 2,
  children,
}: {
  repere: ReactNode;
  constats: Constat[];
  sources: { href: string; label: string }[];
  niveau?: 2 | 3 | 4;
  children?: ReactNode;
}) {
  const Titre = `h${niveau}` as const;
  return (
    <div className="exploration bloc-theme conteneur">
      <section className="retenir retenir-large" aria-labelledby="titre-retenir">
        <header>
          <span className="repere">{repere}</span>
          <Titre id="titre-retenir">Ce qu’il faut retenir</Titre>
        </header>
        <ol>
          {constats.map((c, i) => (
            <li key={c.cle} data-constat={c.cle}>
              <span className="retenir-titre signal">
                <span className="chiffre">{String(i + 1).padStart(2, "0")}</span> {c.titre}
              </span>
              <span className="retenir-valeur chiffre">{c.valeur}</span>
              <p>
                <Phrase morceaux={c.phrase} />
              </p>
              <span className="retenir-source chiffre">
                ↳ <Source chemin={c.source} />
              </span>
            </li>
          ))}
        </ol>
        <footer>
          {sources.map((s) => (
            <a key={s.href} href={s.href} className="note underline underline-offset-4 hover:text-texte">
              {s.label}
            </a>
          ))}
        </footer>
      </section>
      {children}
    </div>
  );
}

/** Écart entre les chiffres du site et ceux du rapport Power BI, replié. À placer dans `Retenir`. */
export function EcartRapport({ ecart }: { ecart: Comparaison | null }) {
  if (!ecart) return null;
  return (
    <details className="pli mt-4 border-b border-bordure pb-2" data-testid="ecart-rapport">
      <summary>Pourquoi les chiffres diffèrent du rapport</summary>
      <div className="ecart">
        <div>
          <span className="repere">Deux sources, deux mesures</span>
          <p className="note mt-3 max-w-[60ch]">
            Le rapport Power BI lit la table <span className="chiffre text-texte">{ecart.tableFaits}</span> du Data Warehouse de l’équipe (
            <span className="chiffre text-texte">{ecart.lignesFaits}</span> lignes, <span className="chiffre text-texte">{ecart.periodeRapport}</span>
            ). Le site applique les mêmes définitions DAX aux fichiers complets du Department for Transport : les volumes ne sont donc pas égaux, seules les
            tendances se comparent.
          </p>
        </div>
        <table>
          <caption className="sr-only">Comparaison des mesures du site et du rapport Power BI pour {ecart.annee}</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="chiffre">{ecart.annee}</span>
              </th>
              <th scope="col">Site · DfT</th>
              <th scope="col">Rapport · DW</th>
            </tr>
          </thead>
          <tbody>
            {ecart.lignes.map((l) => (
              <tr key={l.libelle}>
                <th scope="row">{l.libelle}</th>
                <td className="chiffre">{l.site}</td>
                <td className="chiffre">{l.rapport}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
