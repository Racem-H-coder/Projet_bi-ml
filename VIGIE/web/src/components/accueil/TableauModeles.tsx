import Link from "next/link";
import { Temoin } from "@/components/ui/WarningLight";
import { metrique, nombre } from "@/lib/format";
import variablesFr from "@/i18n/variables_fr.json";
import type { IndexModeles, ResumeModele } from "@/types/modeles";

const NOMS = (variablesFr as { datasets: Record<string, string> }).datasets;
const TACHES = { classification: "Classification", regression: "Régression" } as const;

/** MAE / RMSE : plus bas = meilleur ; sinon plus haut = meilleur. */
const versLeBas = (nom: string) => /MAE|RMSE|erreur/i.test(nom);

function Instrument({ m }: { m: ResumeModele }) {
  const { nom, valeur, baseline } = m.metrique_principale;
  const bas = versLeBas(nom);
  const mieux = baseline == null ? null : bas ? valeur < baseline : valeur > baseline;
  // Jauge relative : la plus grande des deux valeurs occupe toute la piste.
  const echelle = Math.max(valeur, baseline ?? 0) || 1;
  const decimales = Math.abs(valeur) >= 100 ? 0 : Math.abs(valeur) >= 10 ? 1 : 3;
  return (
    <Link href={`/predire/${m.dataset}/${m.task}`} className="instrument-modele">
      <span className="sr-only">{m.title} — </span>
      <span className="instrument-tete">
        <Temoin etat={mieux === null ? "neutre" : mieux ? "ok" : "attention"} pulse={mieux === true} />
        <span className="signal">{TACHES[m.task]}</span>
      </span>
      <span className="instrument-valeur chiffre">
        {metrique(valeur, decimales)}
        <small>{nom}</small>
      </span>
      <span className="instrument-pistes" aria-hidden>
        <span>
          <i style={{ width: `${(100 * valeur) / echelle}%` }} />
        </span>
        {baseline != null && (
          <span className="instrument-baseline">
            <i style={{ width: `${(100 * baseline) / echelle}%` }} />
          </span>
        )}
      </span>
      <span className="instrument-pied chiffre">
        {baseline != null ? `baseline ${metrique(baseline, decimales)} · ${bas ? "plus bas = mieux" : "plus haut = mieux"}` : "sans baseline"}
      </span>
    </Link>
  );
}

/**
 * Grille des 12 modèles en tableau de bord : une rangée par jeu de données, deux instruments (classification,
 * régression). Le voyant s'allume en vert quand le modèle bat sa baseline sur le jeu de test.
 */
export function TableauModeles({ index }: { index: IndexModeles }) {
  const datasets = [...new Set(index.modeles.map((m) => m.dataset))];
  const battus = index.modeles.filter((m) => {
    const { valeur, baseline, nom } = m.metrique_principale;
    return baseline != null && (versLeBas(nom) ? valeur < baseline : valeur > baseline);
  }).length;
  return (
    <div className="tableau-bord">
      <p className="tableau-legende">
        <Temoin etat="ok" /> {nombre(battus)} modèles sur {nombre(index.modeles.length)} battent leur baseline sur le jeu de test · barre pleine = modèle, barre
        grise = baseline
      </p>
      <div className="tableau-rangees">
        {datasets.map((d) => (
          <div key={d} className="tableau-rangee">
            <h3>{NOMS[d] ?? d}</h3>
            {index.modeles
              .filter((m) => m.dataset === d)
              .map((m) => (
                <Instrument key={m.id} m={m} />
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
