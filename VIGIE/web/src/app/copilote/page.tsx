import type { Metadata } from "next";
import Conversation from "@/components/copilote/Conversation";

export const metadata: Metadata = {
  title: "Copilote",
  description: "Interrogez les modèles et les données de sécurité routière du projet VIGIE : chaque chiffre provient d’un outil visible.",
};

export default function Page() {
  return <Conversation />;
}
