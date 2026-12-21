import { equipe, nomAffiche } from "@/config/team";
export function Equipe() {
  return (
    <ol className="registre">
      {equipe.map((m) => (
        <li key={m.numero}>
          <span className="chiffre text-texte-doux">{String(m.numero).padStart(2, "0")}</span>
          <div>
            <h3>{nomAffiche(m)}</h3>
            <p>{m.jeuDeDonnees}</p>
          </div>
          <p>{m.perimetre.join(" · ")}</p>
        </li>
      ))}
    </ol>
  );
}
