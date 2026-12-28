import s from "./methodologie.module.css";

const nf = new Intl.NumberFormat("fr-FR");

type Noeud = { x: number; y: number; titre: string; detail?: string; largeur?: number };

function Etape({ x, y, titre, detail, largeur = 168 }: Noeud) {
  return (
    <g>
      <rect className={s.etape} x={x - largeur / 2} y={y - 27} width={largeur} height={54} rx={10} />
      <text className={s.texte} x={x} y={detail ? y - 3 : y + 5} textAnchor="middle" fontSize={14.5}>
        {titre}
      </text>
      {detail ? (
        <text className={s.mono} x={x} y={y + 15} textAnchor="middle" fontSize={11.5}>
          {detail}
        </text>
      ) : null}
    </g>
  );
}

function Source({ y, titre, detail }: { y: number; titre: string; detail: string }) {
  return (
    <g>
      <rect className={s.panneau} x={14} y={y - 31} width={250} height={62} rx={8} />
      <text className={s.texteBlanc} x={30} y={y - 6} fontSize={13.5}>
        {titre.toUpperCase()}
      </text>
      <text className={s.texteBlanc} x={30} y={y + 15} fontSize={11} fontWeight={500} style={{ fontFamily: "var(--font-mono)", letterSpacing: 0 }}>
        {detail}
      </text>
    </g>
  );
}

function Route({ d, flux }: { d: string; flux: string }) {
  return (
    <>
      <path className={s.route} d={d} />
      <path className={s.marquage} d={d} />
      <path className={flux} d={d} />
    </>
  );
}

export interface DonneesTrajet {
  collisionsDft: number;
  periodeDft: string;
  lignesFaits: number | null;
  periodeRapport: string | null;
  nbModeles: number;
  nbDatasetsClusters: number;
  chicago: string;
  metro: string;
}

/** Le trajet des données, des trois sources aux pages de thème : ce qui décrit, ce qui prédit. */
export function Trajet(d: DonneesTrajet) {
  const hautY = 86;
  const basY = 318;
  const etiquette =
    `De trois sources aux pages de thème. Royaume-Uni : ${nf.format(d.collisionsDft)} collisions ${d.periodeDft}, ` +
    `chargées dans l'entrepôt en étoile puis le rapport Power BI (partie description). ` +
    `Les trois sources passent par la préparation ML : clustering (description) et ${d.nbModeles} modèles supervisés servis par l'API (prédiction et copilote).`;
  return (
    <div className={s.schema}>
      <svg className={`${s.svg} ${s.bureau}`} viewBox="0 0 1200 410" role="img" aria-label={etiquette}>
        {/* Branche décisionnelle (DfT uniquement) */}
        <Route d={`M264 ${hautY} L1016 ${hautY}`} flux={s.fluxAmbre} />
        {/* DfT rejoint aussi la préparation ML */}
        <Route d={`M268 ${hautY} C 330 ${hautY}, 310 ${basY}, 385 ${basY}`} flux={s.fluxBleu} />
        {/* Chicago et Metro */}
        <Route d={`M264 272 C 320 272, 320 ${basY}, 385 ${basY}`} flux={s.fluxBleu} />
        <Route d={`M264 366 C 320 366, 320 ${basY}, 385 ${basY}`} flux={s.fluxBleu} />
        {/* Branche apprentissage */}
        <Route d={`M385 ${basY} L1016 ${basY}`} flux={s.fluxCyan} />
        {/* Clustering : remonte vers la description */}
        <Route d={`M555 ${basY} C 600 ${basY}, 560 200, 600 200 L 800 200 C 900 200, 920 ${hautY}, 1016 ${hautY}`} flux={s.fluxAmbre} />

        <Source y={hautY} titre="DfT · Royaume-Uni" detail={`${nf.format(d.collisionsDft)} collisions · ${d.periodeDft}`} />
        <Source y={272} titre="City of Chicago" detail={d.chicago} />
        <Source y={366} titre="UCI · Metro I-94" detail={d.metro} />

        <Etape x={365} y={hautY} largeur={170} titre="ETL" detail="extraction, codes DfT" />
        <Etape
          x={560}
          y={hautY}
          largeur={184}
          titre="Entrepôt en étoile"
          detail={d.lignesFaits ? `${nf.format(d.lignesFaits)} lignes de faits` : "FACT_COLLISION"}
        />
        <Etape x={740} y={hautY} largeur={140} titre="Mesures DAX" detail={d.periodeRapport ?? undefined} />
        <Etape x={905} y={hautY} largeur={160} titre="Rapport Power BI" />

        <Etape x={470} y={basY} largeur={170} titre="Préparation ML" detail="7 étapes, voir PK 03" />
        <Etape x={700} y={200} largeur={230} titre="Clustering" detail={`${d.nbDatasetsClusters} jeux · K-Means, DBSCAN, GMM`} />
        <Etape x={690} y={basY} largeur={180} titre="Modèles supervisés" detail={`${d.nbModeles} modèles · joblib`} />
        <Etape x={895} y={basY} largeur={170} titre="API FastAPI" detail="validation, prédiction" />

        <rect className={s.destination} x={1022} y={hautY - 24} width={170} height={48} rx={24} />
        <text className={s.encre} x={1107} y={hautY + 5} textAnchor="middle" fontSize={14}>
          DÉCRIRE
        </text>
        <rect className={s.destinationIa} x={1022} y={basY - 24} width={170} height={48} rx={24} />
        <text className={s.encreIa} x={1107} y={basY + 5} textAnchor="middle" fontSize={12.5}>
          PRÉDIRE · COPILOTE
        </text>
      </svg>

      <div className={s.mobile}>
        <ol className={s.itineraire} aria-label="Trajet des données">
          <li>
            <strong>Trois sources</strong>
            <span>
              DfT : {nf.format(d.collisionsDft)} collisions · {d.periodeDft} — {d.chicago} — {d.metro}
            </span>
          </li>
          <li>
            <strong>ETL et entrepôt en étoile</strong>
            <span>{d.lignesFaits ? `FACT_COLLISION · ${nf.format(d.lignesFaits)} lignes` : "FACT_COLLISION"} (Royaume-Uni)</span>
          </li>
          <li>
            <strong>Mesures DAX et rapport Power BI</strong>
            <span>→ DÉCRIRE</span>
          </li>
          <li className={s.cyan}>
            <strong>Préparation ML</strong>
            <span>7 étapes, les trois sources</span>
          </li>
          <li>
            <strong>Clustering</strong>
            <span>{d.nbDatasetsClusters} jeux · K-Means, DBSCAN, GMM → DÉCRIRE</span>
          </li>
          <li className={s.cyan}>
            <strong>Modèles supervisés et API</strong>
            <span>{d.nbModeles} modèles → PRÉDIRE et COPILOTE</span>
          </li>
        </ol>
      </div>
    </div>
  );
}

const DIMENSIONS = [
  "DIM_TEMPS",
  "DIM_ROAD",
  "DIM_VEHICULE",
  "DIM_CONDUCTEUR",
  "DIM_VICTIME",
  "DIM_CONDITIONS",
  "DIM_JONCTION",
  "DIM_LIEU",
  "DIM_MANOEUVRE",
  "DIM_POLICE",
];

/** Schéma en étoile de l'entrepôt : la table de faits au centre, les dix dimensions autour. */
export function Etoile({ lignesFaits }: { lignesFaits: number | null }) {
  const cx = 330;
  const cy = 250;
  const positions = DIMENSIONS.map((nom, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / DIMENSIONS.length;
    return { nom, x: Math.round(cx + 248 * Math.cos(a)), y: Math.round(cy + 196 * Math.sin(a)) };
  });
  return (
    <div className={s.schema}>
      <svg
        className={`${s.svg} ${s.tablette}`}
        viewBox="0 0 660 500"
        role="img"
        aria-label={`Schéma en étoile : la table de faits FACT_COLLISION${lignesFaits ? ` (${nf.format(lignesFaits)} lignes)` : ""} reliée à dix dimensions : ${DIMENSIONS.join(", ")}.`}
      >
        {positions.map((p, i) => (
          <g key={p.nom}>
            <line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="var(--bordure-forte)" strokeWidth={1.5} />
            <line x1={cx} y1={cy} x2={p.x} y2={p.y} className={i % 2 ? s.fluxCyan : s.fluxAmbre} strokeWidth={2} />
          </g>
        ))}
        {positions.map((p) => (
          <g key={p.nom + "-t"}>
            <rect className={s.etape} x={p.x - 74} y={p.y - 17} width={148} height={34} rx={17} />
            <text className={s.mono} x={p.x} y={p.y + 4.5} textAnchor="middle" fontSize={12.5} style={{ fill: "var(--texte)" }}>
              {p.nom}
            </text>
          </g>
        ))}
        <rect className={s.panneauBleu} x={cx - 110} y={cy - 44} width={220} height={88} rx={10} />
        <text className={s.texteBlanc} x={cx} y={cy - 6} textAnchor="middle" fontSize={17}>
          FACT_COLLISION
        </text>
        {lignesFaits ? (
          <text
            className={s.texteBlanc}
            x={cx}
            y={cy + 20}
            textAnchor="middle"
            fontSize={12.5}
            fontWeight={500}
            style={{ fontFamily: "var(--font-mono)", letterSpacing: 0 }}
          >
            {nf.format(lignesFaits)} lignes
          </text>
        ) : null}
      </svg>
      <div className={s.petit}>
        <p className="relative z-10 mb-3 font-mono text-sm text-texte">FACT_COLLISION{lignesFaits ? ` · ${nf.format(lignesFaits)} lignes` : ""}</p>
        <ul className="relative z-10 flex flex-wrap gap-2">
          {DIMENSIONS.map((d) => (
            <li key={d} className="rounded-full border border-bordure-forte px-3 py-1 font-mono text-xs">
              {d}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const ETAPES_ML: [string, string][] = [
  ["Extraire", "Agrégations et échantillons tirés des CSV bruts avec DuckDB, sans copier les fichiers de plusieurs Go."],
  ["Nettoyer et décoder", "Types, valeurs manquantes et codes DfT traduits grâce à CODES_DFT."],
  ["Définir la cible", "Une cible binaire et une cible numérique par jeu de données (voir les fiches des modèles)."],
  ["Écarter les fuites", "Les variables qui révèlent la cible sont exclues des entrées."],
  ["Découper", "Train et test séparés : par collision au Royaume-Uni, chronologique pour Metro et la régression Chicago."],
  ["Prétraiter", "Encodage et normalisation ajustés sur le train seul, puis sauvegardés avec le modèle."],
  ["Comparer et exporter", "Champion choisi sur une métrique écrite d'avance, comparé à une baseline, exporté en joblib."],
];

/** Les sept étapes de la préparation ML, comme des bornes le long d'une route. */
export function Bornes() {
  return (
    <ol className={s.bornes}>
      {ETAPES_ML.map(([titre, texte], i) => (
        <li key={titre} className={s.borne}>
          <span className={s.borneNumero} aria-hidden>
            {String(i + 1).padStart(2, "0")}
          </span>
          <div>
            <h3>
              <span className="sr-only">Étape {i + 1} : </span>
              {titre}
            </h3>
            <p>{texte}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
