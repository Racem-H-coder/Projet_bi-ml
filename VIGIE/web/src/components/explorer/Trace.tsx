export function Trace({ valeurs }: { valeurs: number[] }) {
  const max = Math.max(...valeurs, 1);
  return (
    <svg className="trace" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden>
      {valeurs.map((v, i) => (
        <rect
          key={i}
          x={(i * 300) / valeurs.length}
          y={67 - (v / max) * 58}
          width={Math.max(1, 300 / valeurs.length - 2)}
          height={(v / max) * 58}
          fill="currentColor"
          opacity={0.3 + (0.7 * v) / max}
        />
      ))}
    </svg>
  );
}
