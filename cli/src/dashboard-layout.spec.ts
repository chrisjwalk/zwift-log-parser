import { describe, expect, it } from 'vitest';
import {
  MAX_CHART_HEIGHT,
  MIN_CHART_HEIGHT,
  MIN_TWO_COLUMN_WIDTH,
  dashboardLayout,
  estimateDetailRows,
} from './dashboard-layout';

describe('dashboardLayout', () => {
  it('splits into two columns on wide terminals', () => {
    const layout = dashboardLayout({ width: 120, height: 40 });
    expect(layout.twoColumns).toBe(true);
    expect(layout.chartWidth).toBe(40); // floor(120/2) - 20
    expect(layout.infoColumnWidth).toBe(58); // 120 - 60 - 2
    expect(layout.chartHeight).toBe(22); // 40 - 14 - 4
  });

  it('stacks on narrow terminals', () => {
    const layout = dashboardLayout({ width: 80, height: 40 });
    expect(layout.twoColumns).toBe(false);
    expect(layout.chartWidth).toBe(60); // 80 - 20
    expect(layout.infoColumnWidth).toBe(80);
    expect(layout.chartHeight).toBe(10); // 40 - 26 - 4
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
    expect(dashboardLayout({ width: 120, height: 30 }, 0).chartHeight).toBe(12);
    expect(dashboardLayout({ width: 120, height: 30 }, 3).chartHeight).toBe(9);
    expect(dashboardLayout({ width: 120, height: 30 }, 6).chartHeight).toBe(6);
  });

  it(`never goes below ${MIN_CHART_HEIGHT} rows on tiny terminals`, () => {
    const layout = dashboardLayout({ width: 40, height: 10 });
    expect(layout.chartHeight).toBe(MIN_CHART_HEIGHT);
    expect(layout.chartWidth).toBeGreaterThanOrEqual(20);
  });

  it(`never exceeds ${MAX_CHART_HEIGHT} rows on huge terminals`, () => {
    const layout = dashboardLayout({ width: 200, height: 100 });
    expect(layout.chartHeight).toBe(MAX_CHART_HEIGHT);
  });
});

describe('estimateDetailRows', () => {
  const options = { metadata: true, routes: true, fps: true };
  const counts = {
    tips: 3,
    devices: 4,
    worlds: 2,
    activities: 3,
    fpsEntries: 500,
  };

  it('returns a positive estimate for a populated session', () => {
    expect(estimateDetailRows(options, counts)).toBeGreaterThan(50);
  });

  it('grows with worlds and activities', () => {
    const bigger = estimateDetailRows(options, {
      ...counts,
      worlds: 4,
      activities: 8,
    });
    expect(bigger).toBeGreaterThan(estimateDetailRows(options, counts));
  });

  it('shrinks without fps analysis', () => {
    expect(estimateDetailRows({ ...options, fps: false }, counts)).toBeLessThan(
      estimateDetailRows(options, counts),
    );
  });
});
