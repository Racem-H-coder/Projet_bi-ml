"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp, Check, CircleStop, RefreshCw, RotateCcw, TriangleAlert } from "lucide-react";
import { nombre } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CarteResultat } from "./Cartes";
import { appliquer, converser, ErreurCopilote, lireSuggestions } from "./flux";
import { Markdown } from "./Markdown";
import { NOMS_SERVICE, type Suggestions, type Tour } from "./types";
import styles from "./conversation.module.css";

const CLE = "vigie.copilote.session.v2";
const MAX_TOURS = 12;

/** Même normalisation que l'API (demo.guide_pour) : la saisie d'une question guidée la déclenche. */
const cle = (t: string) =>
  t
    .replace(/’/g, "'")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function Itineraire({ tour }: { tour: Tour }) {
  if (!tour.etapes.length && tour.etat !== "en_cours") return null;
  return (
    <ol className={styles.itineraire} aria-label="Itinéraire des outils consultés">
      {tour.etapes.map((e) => {
        const fini = e.duree_ms !== undefined;
        return (
          <li key={e.id} className={cn(styles.etape, fini ? (e.erreur ? styles.etapeErreur : styles.etapeOk) : styles.etapeEnCours)}>
            <span className={styles.noeud} aria-hidden>
              {fini ? e.erreur ? <TriangleAlert size={12} /> : <Check size={12} strokeWidth={3} /> : null}
            </span>
            <span className={styles.etapeLibelle}>
              {e.libelle}
              {fini ? "" : "…"}
            </span>
            <span className={cn(styles.duree, "chiffre")}>
              {fini ? (
                <>
                  {e.erreur ? "échec · " : ""}
                  {nombre(e.duree_ms)} ms
                </>
              ) : (
                <span className="sr-only">en cours</span>
              )}
            </span>
            {e.erreur && <p className={styles.etapeMessage}>{e.erreur}</p>}
          </li>
        );
      })}
      {tour.etat === "en_cours" && !tour.reponse && tour.etapes.every((e) => e.duree_ms !== undefined) && (
        <li className={cn(styles.etape, styles.etapeEnCours)}>
          <span className={styles.noeud} aria-hidden />
          <span className={styles.etapeLibelle}>{tour.etapes.length ? "Rédige la réponse…" : "Prépare l’itinéraire…"}</span>
          <span className={styles.duree} />
        </li>
      )}
    </ol>
  );
}

function TourVue({ tour, rejouer, occupe }: { tour: Tour; rejouer: (q: string) => void; occupe: boolean }) {
  const cartes = tour.etapes.filter((e) => e.donnees && e.donnees.type !== "lien");
  const liens = tour.etapes.filter((e) => e.donnees?.type === "lien");
  return (
    <article id={`tour-${tour.id}`} className={styles.tour} aria-busy={tour.etat === "en_cours"}>
      <h3 className={styles.question}>{tour.question}</h3>
      <div className={cn(styles.tourGrille, cartes.length > 0 && styles.avecCartes)}>
        <div className={styles.colonneReponse}>
          <Itineraire tour={tour} />
          {tour.reponse && (
            <div className={styles.reponse}>
              <Markdown texte={tour.reponse} />
              {tour.etat === "en_cours" && <span className={styles.curseur} aria-hidden />}
            </div>
          )}
          {tour.remplacement && <p className={styles.avis}>{tour.remplacement}</p>}
          {liens.length > 0 && (
            <div className={styles.liens}>
              {liens.map((e) => (
                <CarteResultat key={e.id} r={e.donnees!} />
              ))}
            </div>
          )}
          {tour.etat === "erreur" && (
            <div role="alert" className={styles.alerte}>
              <TriangleAlert size={16} aria-hidden />
              <span>{tour.erreur}</span>
              <button type="button" disabled={occupe} onClick={() => rejouer(tour.question)}>
                <RotateCcw size={14} aria-hidden /> Relancer
              </button>
            </div>
          )}
          {tour.etat === "annule" && (
            <p className={styles.annule}>
              Consultation interrompue.{" "}
              <button type="button" disabled={occupe} onClick={() => rejouer(tour.question)}>
                Relancer
              </button>
            </p>
          )}
          {tour.etat === "termine" && tour.duree_ms !== undefined && (
            <p className={cn(styles.pied, "chiffre")}>
              {!tour.mode || tour.mode === "demo"
                ? "Mode démo · mise en forme des résultats, sans modèle de langage"
                : `${NOMS_SERVICE[tour.mode]} · outils du projet`}{" "}
              · {nombre(tour.duree_ms)} ms
            </p>
          )}
        </div>
        {cartes.length > 0 && (
          <div className={styles.colonneCartes}>
            {cartes.map((e) => (
              <CarteResultat key={e.id} r={e.donnees!} />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

export default function Conversation({ compact = false }: { compact?: boolean }) {
  const [tours, setTours] = useState<Tour[]>([]);
  const [infos, setInfos] = useState<Suggestions>();
  const [injoignable, setInjoignable] = useState("");
  const [essai, setEssai] = useState(0);
  const [saisie, setSaisie] = useState("");
  const [indice, setIndice] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [annonce, setAnnonce] = useState("");
  const controle = useRef<AbortController | null>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const toursRef = useRef<Tour[]>([]);
  toursRef.current = tours;

  // Historique de session (onglet courant) et pré-remplissage `?q=`.
  useEffect(() => {
    try {
      const sauve = JSON.parse(sessionStorage.getItem(CLE) ?? "[]") as Tour[];
      if (Array.isArray(sauve)) setTours(sauve.map((t) => (t.etat === "en_cours" ? { ...t, etat: "annule" } : t)));
    } catch {
      /* stockage indisponible : session vide */
    }
    if (!compact) {
      const q = new URLSearchParams(window.location.search).get("q");
      if (q) setSaisie(q.slice(0, 800));
    }
    return () => controle.current?.abort();
  }, [compact]);

  useEffect(() => {
    const c = new AbortController();
    setInjoignable("");
    lireSuggestions(c.signal)
      .then(setInfos)
      .catch((e: unknown) => {
        if (!c.signal.aborted) setInjoignable(e instanceof Error ? e.message : "L’API du copilote est injoignable.");
      });
    return () => c.abort();
  }, [essai]);

  const sauver = useCallback((liste: Tour[]) => {
    try {
      sessionStorage.setItem(CLE, JSON.stringify(liste.slice(-MAX_TOURS)));
    } catch {
      /* quota ou mode privé : l'historique reste en mémoire */
    }
  }, []);

  const envoyer = useCallback(
    async (question: string, guide?: string) => {
      const texte = question.trim();
      if (controle.current || !texte) return;
      setIndice("");
      let idGuide = guide;
      if (!idGuide && (!infos || infos.mode === "demo")) {
        idGuide = infos?.questions.find((q) => cle(q.texte) === cle(texte))?.id;
        if (!idGuide) {
          setIndice(
            infos
              ? "Mode démo : sans clé d’API, seules les questions guidées sont disponibles. Choisissez-en une ci-dessus."
              : "L’API du copilote est injoignable : impossible d’envoyer la question.",
          );
          return;
        }
      }
      const c = new AbortController();
      controle.current = c;
      const precedents = toursRef.current.slice(-(MAX_TOURS - 1));
      let tour: Tour = { id: crypto.randomUUID(), question: texte, etapes: [], reponse: "", etat: "en_cours" };
      const publier = () => setTours([...precedents, tour]);
      publier();
      setOccupe(true);
      setSaisie("");
      setAnnonce("Consultation en cours");
      requestAnimationFrame(() =>
        document
          .getElementById(`tour-${tour.id}`)
          ?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }),
      );
      const historique = precedents
        .filter((t) => t.etat === "termine" && t.reponse)
        .slice(-6)
        .map((t) => ({ question: t.question.slice(0, 800), reponse: t.reponse.slice(0, 4000) }));
      try {
        for await (const ev of converser({ question: texte, guide: idGuide, historique }, c.signal)) {
          tour = appliquer(tour, ev);
          publier();
        }
        if (tour.etat === "en_cours") tour = { ...tour, etat: "erreur", erreur: "Le flux s’est arrêté avant la fin de la réponse." };
      } catch (e) {
        tour = c.signal.aborted
          ? { ...tour, etat: "annule" }
          : { ...tour, etat: "erreur", erreur: e instanceof ErreurCopilote ? e.message : "La connexion à l’API a été interrompue." };
      }
      publier();
      sauver([...precedents, tour]);
      setAnnonce(tour.etat === "termine" ? "Consultation terminée" : tour.etat === "annule" ? "Consultation interrompue" : "Consultation en erreur");
      setOccupe(false);
      controle.current = null;
      champ.current?.focus({ preventScroll: true });
    },
    [infos, sauver],
  );

  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    void envoyer(saisie);
  };
  const clavier = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void envoyer(saisie);
    }
  };
  const effacer = () => {
    setTours([]);
    try {
      sessionStorage.removeItem(CLE);
    } catch {
      /* rien à effacer */
    }
  };

  const demo = infos?.mode === "demo";
  const questions = infos?.questions ?? [];

  const indicateur = (
    <p className={cn(styles.mode, injoignable ? styles.modeHors : demo ? styles.modeDemo : infos ? styles.modeClaude : undefined)} role="status">
      <span className={styles.voyant} aria-hidden />
      {injoignable
        ? "API injoignable"
        : !infos
          ? "Connexion à l’API…"
          : infos.mode === "demo"
            ? `Mode démo · ${nombre(questions.length)} questions guidées · outils réels`
            : `${NOMS_SERVICE[infos.mode]} · ${infos.modele ?? "modèle configuré"} · outils réels`}
    </p>
  );

  const propositions = (
    <nav className={styles.propositions} aria-label="Questions guidées">
      {questions.map((q, i) => (
        <button key={q.id} type="button" disabled={occupe} onClick={() => void envoyer(q.texte, q.id)}>
          <span className={cn(styles.numero, "chiffre")} aria-hidden>
            {String(i + 1).padStart(2, "0")}
          </span>
          <span>{q.texte}</span>
        </button>
      ))}
    </nav>
  );

  return (
    <div className={compact ? styles.compact : styles.station}>
      {!compact && (
        <header className={styles.entete}>
          <div>
            <p className={styles.kicker}>VIGIE · Copilote de sécurité routière</p>
            <h1>
              Copilote<span>.</span>
            </h1>
            <p className={styles.chapo}>
              Posez une question : chaque outil consulté s’affiche comme une étape d’itinéraire, et chaque chiffre de la réponse vient de l’un d’eux.
            </p>
          </div>
          {indicateur}
        </header>
      )}

      <div className={styles.grille}>
        {!compact && (
          <aside className={cn(styles.bord, styles.seulementLarge)}>
            <h2 className={styles.kicker}>Questions guidées</h2>
            {propositions}
            {tours.length > 0 && (
              <>
                <h2 className={cn(styles.kicker, styles.kickerHistorique)}>Historique de la session</h2>
                <ol className={styles.historique}>
                  {tours.map((t) => (
                    <li key={t.id}>
                      <a href={`#tour-${t.id}`} className={styles[`hist_${t.etat}`]}>
                        {t.question}
                      </a>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </aside>
        )}

        <section className={cn(styles.ecran, "balayage")} aria-label="Conversation avec le copilote">
          <div className={styles.barre}>
            {compact ? indicateur : <span className={styles.kicker}>Journal de bord</span>}
            {tours.length > 0 && (
              <button type="button" disabled={occupe} onClick={effacer} className={styles.effacer}>
                Effacer
              </button>
            )}
          </div>

          {injoignable && (
            <div role="alert" className={styles.alerte}>
              <TriangleAlert size={16} aria-hidden />
              <span>{injoignable} Les questions sont indisponibles tant que l’API ne répond pas.</span>
              <button type="button" onClick={() => setEssai((n) => n + 1)}>
                <RefreshCw size={14} aria-hidden /> Réessayer
              </button>
            </div>
          )}

          <div className={styles.journal}>
            {tours.length === 0 && (
              <div className={styles.attente}>
                <div className={styles.radar} aria-hidden>
                  <span />
                </div>
                <h2>À votre écoute</h2>
                <p>
                  {demo
                    ? "Choisissez une question guidée : le copilote interroge les vrais outils du projet."
                    : "Posez une question sur les collisions, les modèles ou les groupes d’accidents."}
                </p>
                <div className={cn(styles.seulementMobile, compact && styles.toujours)}>{propositions}</div>
              </div>
            )}
            {tours.map((t) => (
              <TourVue key={t.id} tour={t} occupe={occupe} rejouer={(q) => void envoyer(q)} />
            ))}
            {tours.length > 0 && !occupe && (
              <details className={cn(styles.autres, styles.seulementMobile, compact && styles.toujours)}>
                <summary>Autres questions guidées</summary>
                {propositions}
              </details>
            )}
          </div>

          <form className={cn(styles.saisie, "verre")} onSubmit={soumettre}>
            <label htmlFor={compact ? "question-copilote-panneau" : "question-copilote"} className="sr-only">
              Votre question
            </label>
            <textarea
              id={compact ? "question-copilote-panneau" : "question-copilote"}
              ref={champ}
              rows={1}
              maxLength={800}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              onKeyDown={clavier}
              placeholder={demo ? "Mode démo : choisissez une question guidée" : "Interroger un modèle, un jeu de données…"}
              aria-describedby={indice ? "indice-copilote" : undefined}
            />
            {occupe ? (
              <button type="button" className={styles.arreter} onClick={() => controle.current?.abort()} aria-label="Arrêter la consultation">
                <CircleStop size={18} aria-hidden />
              </button>
            ) : (
              <button type="submit" className={styles.envoyer} disabled={!saisie.trim()} aria-label="Envoyer la question">
                <ArrowUp size={18} aria-hidden />
              </button>
            )}
          </form>
          {indice && (
            <p id="indice-copilote" className={styles.indice} role="alert">
              {indice}
            </p>
          )}
          <p className="sr-only" aria-live="polite">
            {annonce}
          </p>
        </section>
      </div>

      <p className={styles.note}>
        Les modèles portent sur des accidents déclarés : une association statistique ne démontre pas une causalité, et une probabilité conditionnelle n’est pas
        un risque individuel.
      </p>
    </div>
  );
}
