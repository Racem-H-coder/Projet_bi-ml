import { EnTetePage } from "@/components/layout/EnTetePage";
import { Equipe } from "@/components/accueil/Equipe";
export const metadata = { title: "Équipe" };
export default function Page() {
  return (
    <>
      <EnTetePage
        titre="L’équipe VIGIE"
        miettes={[{ label: "À propos", href: "/methodologie" }, { label: "Équipe" }]}
        chapo="Les jeux de données et les responsabilités des membres du projet Road Safety à ESPRIT."
      />
      <div className="conteneur pb-24">
        <Equipe />
      </div>
    </>
  );
}
