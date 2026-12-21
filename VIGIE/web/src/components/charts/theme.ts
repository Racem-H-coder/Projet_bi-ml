/** Thème ECharts « vigie » : fond transparent, grille #1F262E, séries ambre → cyan → bleu → rouge → vert. */

export const COULEURS_SERIES = ["#FFB020", "#35E0D2", "#4C7DFF", "#FF3B30", "#3DDC84"] as const;
export const DEGRADE_GRAVITE = ["#1B2A4A", "#4C7DFF", "#FFB020", "#FF3B30"] as const;

const MONO = 'var(--police-mono), "JetBrains Mono", ui-monospace, Consolas, monospace';
const TEXTE = 'var(--police-texte), "Satoshi", system-ui, sans-serif';

const axe = {
  axisLine: { show: true, lineStyle: { color: "#262E37" } },
  axisTick: { show: false },
  axisLabel: { color: "#8C96A3", fontFamily: MONO, fontSize: 11 },
  splitLine: { show: true, lineStyle: { color: "#1F262E", width: 1 } },
  nameTextStyle: { color: "#8C96A3", fontFamily: TEXTE, fontSize: 11 },
};

export const themeVigie = {
  color: [...COULEURS_SERIES],
  backgroundColor: "transparent",
  textStyle: { fontFamily: TEXTE, color: "#F3F1EA" },
  title: { textStyle: { color: "#F3F1EA", fontFamily: TEXTE, fontWeight: 500 }, subtextStyle: { color: "#8C96A3" } },
  grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
  categoryAxis: { ...axe, splitLine: { show: false } },
  valueAxis: { ...axe, axisLine: { show: false } },
  timeAxis: axe,
  logAxis: axe,
  legend: { textStyle: { color: "#8C96A3", fontFamily: TEXTE }, icon: "roundRect", itemWidth: 10, itemHeight: 3 },
  tooltip: {
    backgroundColor: "rgba(18, 22, 27, 0.86)",
    borderColor: "rgba(243, 241, 234, 0.1)",
    borderWidth: 1,
    padding: [10, 12],
    textStyle: { color: "#F3F1EA", fontFamily: MONO, fontSize: 12 },
    extraCssText:
      "backdrop-filter: blur(16px) saturate(140%); -webkit-backdrop-filter: blur(16px) saturate(140%); border-radius: 10px; box-shadow: 0 18px 40px -16px rgba(0,0,0,.9);",
    axisPointer: { lineStyle: { color: "#36404C", type: "dashed" }, crossStyle: { color: "#36404C" } },
  },
  line: { lineStyle: { width: 2 }, symbol: "circle", symbolSize: 6, showSymbol: false, smooth: false },
  bar: { itemStyle: { borderRadius: [3, 3, 0, 0] }, barMaxWidth: 28 },
  visualMap: { textStyle: { color: "#8C96A3", fontFamily: MONO } },
} as const;
