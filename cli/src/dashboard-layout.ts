// ---------------------------------------------------------------------------
// One-screen dashboard sizing: the layout always fits the terminal, so the
// app never needs scrolling or focus. Wide terminals get two columns
// (chart | info), narrow ones stack. The left column holds the whole-session
// chart plus one compact chart per world — both heights are budgeted
// against the terminal height, tips included.
// ---------------------------------------------------------------------------

export interface TerminalSize {
  width: number;
  height: number;
}

export interface DashboardLayout {
  twoColumns: boolean;
  /** Rows of the whole-session chart. */
  overallChartHeight: number;
  /** Rows of each per-world chart (0 when there are no worlds). */
  worldChartHeight: number;
  chartWidth: number;
  infoColumnWidth: number;
}

export const MIN_TWO_COLUMN_WIDTH = 100;
export const MIN_OVERALL_CHART_HEIGHT = 4;
export const MAX_OVERALL_CHART_HEIGHT = 24;
export const MIN_WORLD_CHART_HEIGHT = 3;
export const MAX_WORLD_CHART_HEIGHT = 10;
const MIN_CHART_WIDTH = 20;
/** Fixed rows around the chart column: banner + file line + hero tiles +
 *  footer + margins. Tips are added by the caller (one row each). */
const TWO_COLUMN_OVERHEAD = 14;
const STACKED_OVERHEAD = 26;
/** Chrome rows inside the left column: overall box title/time/borders (4),
 *  per-world heading (2), each world block title/stats/margin (3). */
const OVERALL_CHROME = 4;
const WORLDS_HEADING = 2;
const WORLD_BLOCK_CHROME = 3;
const DESIRED_OVERALL = 10;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function dashboardLayout(
  size: TerminalSize,
  tipCount = 0,
  worldCount = 0,
): DashboardLayout {
  const twoColumns = size.width >= MIN_TWO_COLUMN_WIDTH;
  const available =
    size.height -
    (twoColumns ? TWO_COLUMN_OVERHEAD : STACKED_OVERHEAD) -
    tipCount;

  // Per-world charts get what's left after reserving a decent overall chart
  const worldChartHeight =
    worldCount > 0
      ? clamp(
          Math.floor(
            (available - WORLDS_HEADING - DESIRED_OVERALL - OVERALL_CHROME) /
              worldCount,
          ) - WORLD_BLOCK_CHROME,
          MIN_WORLD_CHART_HEIGHT,
          MAX_WORLD_CHART_HEIGHT,
        )
      : 0;

  const worldsSection =
    worldCount > 0
      ? WORLDS_HEADING + worldCount * (worldChartHeight + WORLD_BLOCK_CHROME)
      : 0;
  const overallChartHeight = clamp(
    available - worldsSection - OVERALL_CHROME,
    MIN_OVERALL_CHART_HEIGHT,
    MAX_OVERALL_CHART_HEIGHT,
  );

  const leftWidth = Math.floor(size.width / 2);
  // 20 = y-axis label (~14) + box border/padding (4) + asciichart edge slack
  const chartWidth = Math.max(
    MIN_CHART_WIDTH,
    (twoColumns ? leftWidth : size.width) - 20,
  );

  return {
    twoColumns,
    overallChartHeight,
    worldChartHeight,
    chartWidth,
    infoColumnWidth: twoColumns ? size.width - leftWidth - 2 : size.width,
  };
}
