import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { texteActuel } from "./liens";

/** `[texte](/page)` : liens internes seulement, une adresse externe reste du texte. */
const LIEN_INTERNE = /^\[([^\]]+)\]\((\/(?![/\\])[^\s)]*)\)$/;

/** Mise en forme en ligne : **gras**, `code` et liens internes. Aucun HTML interprété (texte React échappé). */
function enLigne(texte: string, cle: string): ReactNode[] {
  const morceaux = texte.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(\/[^\s)]*\))/g);
  return morceaux.map((m, i) => {
    if (m.startsWith("**") && m.endsWith("**") && m.length > 4) return <strong key={`${cle}-${i}`}>{m.slice(2, -2)}</strong>;
    if (m.startsWith("`") && m.endsWith("`") && m.length > 2) return <code key={`${cle}-${i}`}>{m.slice(1, -1)}</code>;
    const lien = LIEN_INTERNE.exec(m);
    if (lien) {
      return (
        <Link key={`${cle}-${i}`} href={lien[2]} className="text-ia underline underline-offset-4">
          {lien[1]}
        </Link>
      );
    }
    return <Fragment key={`${cle}-${i}`}>{m}</Fragment>;
  });
}

/**
 * Markdown léger pour les réponses du copilote : paragraphes, listes « - », **gras**, `code`, liens internes (anciennes adresses mises à jour).
 * Pendant le flux, un `**` encore ouvert est affiché tel quel (il se referme au fragment suivant).
 */
export function Markdown({ texte, className }: { texte: string; className?: string }) {
  const blocs = texteActuel(texte)
    .replace(/\r/g, "")
    .trim()
    .split(/\n{2,}/);
  return (
    <div className={className}>
      {blocs.map((bloc, b) => {
        const lignes = bloc.split("\n");
        const puces = lignes.filter((l) => /^\s*[-•]\s+/.test(l));
        if (puces.length && puces.length === lignes.filter((l) => l.trim()).length) {
          return (
            <ul key={b}>
              {puces.map((l, i) => (
                <li key={i}>{enLigne(l.replace(/^\s*[-•]\s+/, ""), `${b}-${i}`)}</li>
              ))}
            </ul>
          );
        }
        if (puces.length) {
          // Paragraphe d'introduction suivi d'une liste dans le même bloc.
          const intro = lignes.filter((l) => !/^\s*[-•]\s+/.test(l)).join(" ");
          return (
            <Fragment key={b}>
              <p>{enLigne(intro, `${b}-p`)}</p>
              <ul>
                {puces.map((l, i) => (
                  <li key={i}>{enLigne(l.replace(/^\s*[-•]\s+/, ""), `${b}-${i}`)}</li>
                ))}
              </ul>
            </Fragment>
          );
        }
        return <p key={b}>{enLigne(lignes.join(" "), String(b))}</p>;
      })}
    </div>
  );
}
