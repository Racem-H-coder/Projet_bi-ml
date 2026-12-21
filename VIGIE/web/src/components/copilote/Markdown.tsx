import { Fragment, type ReactNode } from "react";

/** Mise en forme en ligne : **gras** et `code`. Aucun HTML interprété (texte React échappé). */
function enLigne(texte: string, cle: string): ReactNode[] {
  const morceaux = texte.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return morceaux.map((m, i) => {
    if (m.startsWith("**") && m.endsWith("**") && m.length > 4) return <strong key={`${cle}-${i}`}>{m.slice(2, -2)}</strong>;
    if (m.startsWith("`") && m.endsWith("`") && m.length > 2) return <code key={`${cle}-${i}`}>{m.slice(1, -1)}</code>;
    return <Fragment key={`${cle}-${i}`}>{m}</Fragment>;
  });
}

/**
 * Markdown léger pour les réponses du copilote : paragraphes, listes « - », **gras**, `code`.
 * Pendant le flux, un `**` encore ouvert est affiché tel quel (il se referme au fragment suivant).
 */
export function Markdown({ texte, className }: { texte: string; className?: string }) {
  const blocs = texte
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
