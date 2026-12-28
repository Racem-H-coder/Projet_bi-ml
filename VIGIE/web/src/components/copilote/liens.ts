/**
 * Liens du copilote. L'API garde l'ancien contrat d'URL (`/explorer/…`, `/predire/…`) et ses libellés : adresses et
 * libellés sont mis à jour ici, au moment de l'affichage. L'historique de session, qui garde les réponses brutes, reste donc juste.
 */
import { ANCRE_PREDIRE, CHEMIN_ACCUEIL_THEMES, PARAM_QUESTION, adresseActuelle } from "@/config/themes";

export interface LienCopilote {
  href: string;
  libelle: string;
}

/** Libellé d'après la destination quand celui de l'API nomme un espace disparu ; sinon, celui de l'API. */
function libelleActuel(href: string, titre: string): string {
  if (href === CHEMIN_ACCUEIL_THEMES) return "Voir les thèmes";
  const [sansAncre, ancre] = href.split("#");
  const parametres = new URLSearchParams(sansAncre.split("?")[1]);
  if (ancre === ANCRE_PREDIRE && parametres.has(PARAM_QUESTION)) {
    return [...parametres.keys()].some((k) => k !== PARAM_QUESTION) ? "Ouvrir la question (pré-remplie)" : "Ouvrir la question";
  }
  return titre;
}

/** Résultat de l'outil `open_page` → adresse et libellé à afficher. */
export function lienCopilote(r: { lien: string; titre: string }): LienCopilote {
  const href = adresseActuelle(r.lien);
  return { href, libelle: libelleActuel(href, r.titre) };
}

/** Ancienne adresse du site écrite dans un texte : jamais à l'intérieur d'une adresse externe ni d'un mot plus long. */
const ANCIENNE_ADRESSE = /(^|[^\w./:\\-])(\/(?:explorer|predire)(?:\/[\w-]+)*\/?(?:\?[\w%=&.+~-]*[\w%=+~-])?(?:#[\w-]+)?)(?![\w/-])/g;

/** Remplace, dans une réponse en Markdown, les anciennes adresses internes par les adresses actuelles. */
export function texteActuel(texte: string): string {
  return texte.replace(ANCIENNE_ADRESSE, (_, avant: string, lien: string) => avant + adresseActuelle(lien));
}
