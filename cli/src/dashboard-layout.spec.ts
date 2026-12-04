import { describe, expect, it } from 'vitest';
import {
  MAX_OVERALL_CHART_HEIGHT,
  MIN_OVERALL_CHART_HEIGHT,
  MIN_TWO_COLUMN_WIDTH,
  dashboardLayout,
} from './dashboard-layout';

describe('dashboardLayout', () => {
  it('splits into two columns on wide terminals', () => {
    const layout = dashboardLayout({ width: 120, height: 40 });
    expect(layout.twoColumns).toBe(true);
    expect(layout.chartWidth).toBe(40); // floor(120/2) - 20
    expect(layout.infoColumnWidth).toBe(58); // 120 - 60 - 2
    expect(layout.overallChartHeight).toBe(22); // 40 - 14 - 4
    expect(layout.worldChartHeight).toBe(0);
  });

  it('stacks on narrow terminals', () => {
    const layout = dashboardLayout({ width: 80, height: 40 });
    expect(layout.twoColumns).toBe(false);
    expect(layout.chartWidth).toBe(60); // 80 - 20
    expect(layout.infoColumnWidth).toBe(80);
    expect(layout.overallChartHeight).toBe(10); // 40 - 26 - 4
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

  it('shrinks the overall chart to make room for diagnostic tips', () => {
    expect(
      dashboardLayout({ width: 120, height: 30 }, 0).overallChartHeight,
    ).toBe(12);
    expect(
      dashboardLayout({ width: 120, height: 30 }, 3).overallChartHeight,
    ).toBe(9);
    expect(
      dashboardLayout({ width: 120, height: 30 }, 6).overallChartHeight,
    ).toBe(6);
  });

  it('budgets per-world charts and shrinks the overall chart for them', () => {
    const layout = dashboardLayout({ width: 120, height: 50 }, 0, 2);
    // available 36; 2 worlds share it with a 10-row overall chart reserved
    expect(layout.worldChartHeight).toBe(7);
    expect(layout.overallChartHeight).toBe(10);
  });

  it('caps per-world chart height on tall terminals', () => {
    const layout = dashboardLayout({ width: 160, height: 80 }, 0, 1);
    expect(layout.worldChartHeight).toBe(10);
    expect(layout.overallChartHeight).toBe(24);
  });

  it(`never goes below ${MIN_OVERALL_CHART_HEIGHT} rows on tiny terminals`, () => {
    const layout = dashboardLayout({ width: 40, height: 10 }, 0, 2);
    expect(layout.overallChartHeight).toBe(MIN_OVERALL_CHART_HEIGHT);
    expect(layout.chartWidth).toBeGreaterThanOrEqual(20);
  });

  it(`never exceeds ${MAX_OVERALL_CHART_HEIGHT} rows on huge terminals`, () => {
    const layout = dashboardLayout({ width: 200, height: 100 });
    expect(layout.overallChartHeight).toBe(MAX_OVERALL_CHART_HEIGHT);
  });
});
