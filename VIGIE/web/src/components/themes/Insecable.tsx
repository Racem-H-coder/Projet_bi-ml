import { Fragment } from "react";

/** Texte dont les mots à trait d'union (« a-t-il ») ne sont jamais coupés en fin de ligne. */
export function Insecable({ texte }: { texte: string }) {
  return texte.split(" ").map((mot, i) => (
    <Fragment key={i}>
      {i ? " " : null}
      {mot.includes("-") ? <span className="whitespace-nowrap">{mot}</span> : mot}
    </Fragment>
  ));
}
