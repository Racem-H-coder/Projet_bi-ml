import { EnTetePage } from "@/components/layout/EnTetePage";
export function Entete({
  titre,
  description,
  section,
  className,
}: {
  titre: string;
  description: string;
  section?: { titre: string; href: string };
  className?: string;
}) {
  return (
    <EnTetePage
      espace="explorer"
      titre={titre}
      chapo={description}
      className={className}
      miettes={[
        { label: "Explorer", href: "/explorer" },
        ...(section ? [{ label: section.titre, href: section.href }] : []),
        ...(titre === "Explorer" ? [] : [{ label: titre }]),
      ]}
    />
  );
}
