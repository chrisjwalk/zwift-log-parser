// ---------------------------------------------------------------------------
// One-screen dashboard sizing: the layout always fits the terminal, so the
// app never needs scrolling or focus. Wide terminals get two columns
// (chart | info), narrow ones stack; the chart takes the remaining height.
// ---------------------------------------------------------------------------

export interface TerminalSize {
  width: number;
  height: number;
}

export interface DashboardLayout {
  twoColumns: boolean;
  chartHeight: number;
  chartWidth: number;
  infoColumnWidth: number;
}

export const MIN_TWO_COLUMN_WIDTH = 100;
export const MIN_CHART_HEIGHT = 8;
export const MAX_CHART_HEIGHT = 24;
const MIN_CHART_WIDTH = 20;
/** header + hero row + tips + footer ≈ fixed rows around the chart */
const TWO_COLUMN_OVERHEAD = 10;
const STACKED_OVERHEAD = 17;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function dashboardLayout(size: TerminalSize): DashboardLayout {
  const twoColumns = size.width >= MIN_TWO_COLUMN_WIDTH;
  const chartHeight = clamp(
    size.height - (twoColumns ? TWO_COLUMN_OVERHEAD : STACKED_OVERHEAD),
    MIN_CHART_HEIGHT,
    MAX_CHART_HEIGHT,
  );
  const leftWidth = Math.floor(size.width / 2);
  // 20 = y-axis label (~14) + box border/padding (4) + asciichart edge slack
  const chartWidth = Math.max(
    MIN_CHART_WIDTH,
    (twoColumns ? leftWidth : size.width) - 20,
  );
  return {
    twoColumns,
    chartHeight,
    chartWidth,
    infoColumnWidth: twoColumns ? size.width - leftWidth - 2 : size.width,
  };
}
