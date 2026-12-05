// ---------------------------------------------------------------------------
// One-screen dashboard sizing: the layout always fits the terminal, so the
// app never needs scrolling or focus. Wide terminals get two columns
// (chart | info), narrow ones stack. The chart column shows one chart at a
// time — the whole session, or one world when drilled down (w key) — and
// its height is budgeted against the terminal, tips included.
// ---------------------------------------------------------------------------

export interface TerminalSize {
  width: number;
  height: number;
}

export interface DashboardLayout {
  twoColumns: boolean;
  /** True below the minimum info width — the right cards are omitted. */
  hideInfo: boolean;
  /** Rows of the active chart (whole-session or drilled-down world). */
  chartHeight: number;
  chartWidth: number;
  /** Chart width when the info column is hidden (world drill-down). */
  fullChartWidth: number;
  infoColumnWidth: number;
}

export const MIN_TWO_COLUMN_WIDTH = 100;
export const MIN_INFO_WIDTH = 60;
export const MIN_CHART_HEIGHT = 4;
// Generous ceiling — the chart scales with the terminal; the cap only
// guards pathological sizes.
export const MAX_CHART_HEIGHT = 60;
const MIN_CHART_WIDTH = 20;
/** Fixed rows around the chart column: banner + file line + hero tiles +
 *  world nav strip + footer + margins. Tips are added by the caller. */
const TWO_COLUMN_OVERHEAD = 10;
const STACKED_OVERHEAD = 23;
/** Chart box chrome: title, stats/time line, borders. */
const CHART_CHROME = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function dashboardLayout(
  size: TerminalSize,
  tipCount = 0,
  minChartHeight = 0,
): DashboardLayout {
  const hideInfo = size.width < MIN_INFO_WIDTH;
  const twoColumns = !hideInfo && size.width >= MIN_TWO_COLUMN_WIDTH;
  const available =
    size.height -
    (hideInfo || twoColumns ? TWO_COLUMN_OVERHEAD : STACKED_OVERHEAD) -
    tipCount;
  // No forced minimum — when the terminal leaves no room, the caller hides
  // the chart instead of pushing the footer off screen. But when the info
  // column is taller than the terminal budget, the chart grows to match it
  // so the chart box never carries dead space.
  const chartHeight = clamp(
    Math.max(available - CHART_CHROME, minChartHeight),
    0,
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
    hideInfo,
    chartHeight,
    chartWidth,
    fullChartWidth: Math.max(MIN_CHART_WIDTH, size.width - 20),
    infoColumnWidth: twoColumns ? size.width - leftWidth - 2 : size.width,
  };
}
