"use client";

import { BarChart, HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
import { GridComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";
import ReactEChartsCore from "echarts-for-react/lib/core";
import { useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { themeVigie } from "./theme";

echarts.use([
  LineChart,
  BarChart,
  ScatterChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
  VisualMapComponent,
  SVGRenderer,
]);
echarts.registerTheme("vigie", themeVigie);

/**
 * Cadre de graphique : titre, graphique ECharts au thème « vigie », et résumé chiffré en texte
 * (alternative accessible obligatoire). Pas de légende : les courbes sont annotées directement.
 */
export function ChartFrame({
  titre,
  repere,
  option,
  resume,
  hauteur = 280,
  className,
  source,
}: {
  titre?: ReactNode;
  repere?: ReactNode;
  option: EChartsOption;
  /** Résumé textuel chiffré du graphique (lu par les lecteurs d'écran, visible sous le graphique). */
  resume: ReactNode;
  hauteur?: number;
  className?: string;
  /** Fichier ou appel d'où viennent les chiffres. */
  source?: string;
}) {
  const immobile = useReducedMotion();
  return (
    <figure className={cn("flex flex-col", className)}>
      {titre || repere ? (
        <div className="mb-3 flex items-baseline justify-between gap-4">
          {titre ? <span className="signal text-texte-doux">{titre}</span> : null}
          {repere ? <span className="chiffre text-[0.72rem] text-texte-discret">{repere}</span> : null}
        </div>
      ) : null}
      <div aria-hidden style={{ height: hauteur }}>
        <ReactEChartsCore
          echarts={echarts}
          theme="vigie"
          option={{ animation: !immobile, animationDuration: 900, animationEasing: "cubicOut", ...option }}
          style={{ height: "100%", width: "100%" }}
          opts={{ renderer: "svg" }}
          notMerge
          lazyUpdate
        />
      </div>
      <figcaption className="mt-3 text-[0.84rem] leading-relaxed text-texte-doux">
        {resume}
        {source ? <span className="mt-1 block chiffre text-[0.68rem] text-texte-discret">Source : {source}</span> : null}
      </figcaption>
    </figure>
  );
}
