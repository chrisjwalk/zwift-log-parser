import { describe, expect, it } from 'vitest';
import {
  MAX_CHART_HEIGHT,
  MIN_CHART_HEIGHT,
  MIN_TWO_COLUMN_WIDTH,
  dashboardLayout,
} from './dashboard-layout';

describe('dashboardLayout', () => {
  it('splits into two columns on wide terminals', () => {
    const layout = dashboardLayout({ width: 120, height: 40 });
    expect(layout.twoColumns).toBe(true);
    expect(layout.chartWidth).toBe(40); // floor(120/2) - 20
    expect(layout.infoColumnWidth).toBe(58); // 120 - 60 - 2
    expect(layout.chartHeight).toBe(21); // 40 - 15 - 4
    expect(layout.fullChartWidth).toBe(100); // 120 - 20
  });

  it('stacks on narrow terminals', () => {
    const layout = dashboardLayout({ width: 80, height: 40 });
    expect(layout.twoColumns).toBe(false);
    expect(layout.hideInfo).toBe(false);
    expect(layout.chartWidth).toBe(60); // 80 - 20
    expect(layout.infoColumnWidth).toBe(80);
    expect(layout.chartHeight).toBe(9); // 40 - 27 - 4
  });

  it('hides the info cards below the minimum width', () => {
    const hidden = dashboardLayout({ width: 59, height: 40 });
    expect(hidden.hideInfo).toBe(true);
    expect(hidden.twoColumns).toBe(false);
    expect(hidden.chartWidth).toBe(39); // 59 - 20
    expect(hidden.chartHeight).toBe(21); // 40 - 15 - 4 — full budget, no stacked info
    expect(dashboardLayout({ width: 60, height: 40 }).hideInfo).toBe(false);
  });

  it(`switches columns at ${MIN_TWO_COLUMN_WIDTH} columns`, () => {
    expect(
      dashboardLayout({ width: MIN_TWO_COLUMN_WIDTH - 1, height: 30 })
        .twoColumns,
    ).toBe(false);
    expect(
      dashboardLayout({ width: MIN_TWO_COLUMN_WIDTH, height: 30 }).twoColumns,
    ).toBe(true);
  });

  it('shrinks the chart to make room for diagnostic tips', () => {
    expect(dashboardLayout({ width: 120, height: 30 }, 0).chartHeight).toBe(11);
    expect(dashboardLayout({ width: 120, height: 30 }, 3).chartHeight).toBe(8);
    expect(dashboardLayout({ width: 120, height: 30 }, 6).chartHeight).toBe(5);
  });

  it('collapses the chart to zero on tiny terminals instead of forcing a minimum', () => {
    const layout = dashboardLayout({ width: 40, height: 10 });
    expect(layout.chartHeight).toBe(0);
    expect(layout.chartWidth).toBeGreaterThanOrEqual(20);
    expect(layout.fullChartWidth).toBeGreaterThanOrEqual(20);
  });

  it('keeps at least the minimum usable chart height when there is room', () => {
    expect(dashboardLayout({ width: 120, height: 24 }, 3).chartHeight).toBe(2);
    expect(
      dashboardLayout({ width: 120, height: 24 }, 3).chartHeight <
        MIN_CHART_HEIGHT,
    ).toBe(true);
  });

  it(`never exceeds ${MAX_CHART_HEIGHT} rows on huge terminals`, () => {
    const layout = dashboardLayout({ width: 200, height: 100 });
    expect(layout.chartHeight).toBe(MAX_CHART_HEIGHT);
  });
});
