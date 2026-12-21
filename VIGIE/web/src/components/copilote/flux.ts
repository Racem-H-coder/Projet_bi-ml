import { API_URL } from "@/lib/api";
import type { EvenementSse, Suggestions, Tour } from "./types";

/** Erreur lisible par l'utilisateur, avec un code pour choisir l'état affiché. */
export class ErreurCopilote extends Error {
  constructor(
    message: string,
    public code: "injoignable" | "debit" | "refus" | "flux" | "serveur",
  ) {
    super(message);
  }
}

export async function lireSuggestions(signal: AbortSignal): Promise<Suggestions> {
  let r: Response;
  try {
    r = await fetch(`${API_URL}/copilote/suggestions`, { signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ErreurCopilote("L’API du copilote est injoignable.", "injoignable");
  }
  if (!r.ok) throw new ErreurCopilote(`L’API du copilote répond en erreur (${r.status}).`, "serveur");
  return (await r.json()) as Suggestions;
}

/** Découpe un flux `text/event-stream` en événements typés. */
function lireBloc(bloc: string): EvenementSse | null {
  let type = "";
  let data = "";
  for (const ligne of bloc.split("\n")) {
    if (ligne.startsWith("event: ")) type = ligne.slice(7);
    else if (ligne.startsWith("data: ")) data += ligne.slice(6);
  }
  if (!type) return null;
  return { type, donnees: JSON.parse(data || "{}") } as EvenementSse;
}

export async function* converser(
  corps: { question: string; guide?: string; historique: { question: string; reponse: string }[] },
  signal: AbortSignal,
): AsyncGenerator<EvenementSse> {
  let r: Response;
  try {
    r = await fetch(`${API_URL}/copilote/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(corps),
      signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ErreurCopilote("L’API du copilote est injoignable. Vérifiez qu’elle tourne sur le port configuré.", "injoignable");
  }
  if (r.status === 429) {
    const attente = r.headers.get("Retry-After");
    throw new ErreurCopilote(`Trop de questions en une minute.${attente ? ` Réessayez dans ${attente} s.` : ""}`, "debit");
  }
  if (!r.ok) {
    const detail = await r
      .json()
      .then((d: { detail?: unknown }) => (typeof d.detail === "string" ? d.detail : null))
      .catch(() => null);
    throw new ErreurCopilote(detail ?? `La requête a échoué (${r.status}).`, r.status === 422 ? "refus" : "serveur");
  }
  if (!r.body) throw new ErreurCopilote("Le flux de réponse est indisponible.", "flux");
  const lecteur = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let tampon = "";
  try {
    while (true) {
      const { value, done } = await lecteur.read();
      if (done) break;
      tampon += value.replace(/\r/g, "");
      const blocs = tampon.split("\n\n");
      tampon = blocs.pop() ?? "";
      for (const bloc of blocs) {
        const ev = lireBloc(bloc);
        if (ev) yield ev;
      }
    }
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ErreurCopilote("Le flux a été interrompu en cours de réponse.", "flux");
  } finally {
    lecteur.releaseLock();
  }
}

/** Applique un événement au tour en cours (fonction pure). */
export function appliquer(tour: Tour, ev: EvenementSse): Tour {
  switch (ev.type) {
    case "debut":
      return { ...tour, mode: ev.donnees.mode };
    case "outil":
      return {
        ...tour,
        etapes: [...tour.etapes, { id: ev.donnees.id, outil: ev.donnees.outil, libelle: ev.donnees.libelle, arguments: ev.donnees.arguments }],
      };
    case "resultat":
      return {
        ...tour,
        etapes: tour.etapes.map((e) =>
          e.id === ev.donnees.id ? { ...e, duree_ms: ev.donnees.duree_ms, donnees: ev.donnees.donnees, erreur: ev.donnees.erreur } : e,
        ),
      };
    case "texte":
      return { ...tour, reponse: tour.reponse + ev.donnees.texte };
    case "remplacement":
      return { ...tour, reponse: ev.donnees.texte, remplacement: ev.donnees.motif };
    case "fin":
      return { ...tour, etat: "termine", duree_ms: ev.donnees.duree_ms };
    case "erreur":
      return { ...tour, etat: "erreur", erreur: ev.donnees.message };
  }
}
