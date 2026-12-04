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
  /** Rows of the active chart (whole-session or drilled-down world). */
  chartHeight: number;
  chartWidth: number;
  infoColumnWidth: number;
}

export const MIN_TWO_COLUMN_WIDTH = 100;
export const MIN_CHART_HEIGHT = 4;
export const MAX_CHART_HEIGHT = 24;
const MIN_CHART_WIDTH = 20;
/** Fixed rows around the chart column: banner + file line + hero tiles +
 *  world nav strip + footer + margins. Tips are added by the caller. */
const TWO_COLUMN_OVERHEAD = 15;
const STACKED_OVERHEAD = 27;
/** Chart box chrome: title, stats/time line, borders. */
const CHART_CHROME = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function dashboardLayout(
  size: TerminalSize,
  tipCount = 0,
): DashboardLayout {
  const twoColumns = size.width >= MIN_TWO_COLUMN_WIDTH;
  const available =
    size.height -
    (twoColumns ? TWO_COLUMN_OVERHEAD : STACKED_OVERHEAD) -
    tipCount;
  const chartHeight = clamp(
    available - CHART_CHROME,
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

/**
 * Rough row count of the full detail view (the static panels) for scroll
 * clamping. Estimates run long on purpose — scrolling into a little empty
 * space beats a clipped bottom.
 */
export function estimateDetailRows(
  options: { metadata: boolean; routes: boolean; fps: boolean },
  counts: {
    tips: number;
    devices: number;
    worlds: number;
    activities: number;
    fpsEntries: number;
  },
): number {
  let rows = 0;
  if (options.metadata) rows += 20; // session + system + network sections
  rows += counts.tips + 1; // diagnostics section
  if (counts.devices > 0) rows += counts.devices + 2;
  if (options.routes && counts.worlds > 0) {
    rows += counts.worlds + counts.activities + 2;
  }
  if (options.fps && counts.fpsEntries > 0) {
    rows += 4; // FPS section chrome
    if (counts.worlds > 1) rows += 23; // overall chart block
    rows += counts.worlds * 19; // per-world chart blocks
  }
  return Math.ceil(rows * 1.2) + 5;
}
