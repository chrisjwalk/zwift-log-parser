import { describe, expect, it } from 'vitest';
import { diagnoseSession } from './diagnostics';
import type { FpsStats } from './parser';

const stats = (overrides: Partial<FpsStats> = {}): FpsStats => ({
  avg: 100,
  min: 60,
  max: 120,
  p1: 90,
  p95: 115,
  count: 800,
  ...overrides,
});

describe('diagnoseSession scoring', () => {
  it('returns undefined without FPS data', () => {
    expect(diagnoseSession({ metadata: {} })).toBeUndefined();
  });

  it('scores a perfect session at 100 with grade A', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 120, p1: 120 }),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 0 },
    });
    expect(result?.score).toBe(100);
    expect(result?.grade).toBe('A');
  });

  it('penalizes low average FPS', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 30, p1: 28 }),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 0 },
    });
    expect(result?.score).toBeLessThan(80);
    expect(result?.grade).toBe('C');
  });

  it('penalizes stutter (P1 far below avg)', () => {
    const smooth = diagnoseSession({
      fps: stats({ avg: 100, p1: 95 }),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 0 },
    });
    const stuttery = diagnoseSession({
      fps: stats({ avg: 100, p1: 20 }),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 0 },
    });
    expect(stuttery!.score).toBeLessThan(smooth!.score);
  });

  it('penalizes network problems', () => {
    const clean = diagnoseSession({
      fps: stats(),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 0 },
    });
    const flaky = diagnoseSession({
      fps: stats(),
      networkStats: { tcpDisconnects: 4, udpTimeouts: 5 },
    });
    expect(flaky!.score).toBeLessThan(clean!.score);
    expect(flaky!.score).toBeGreaterThanOrEqual(0);
  });

  it('renormalizes weights when network stats are missing', () => {
    const result = diagnoseSession({ fps: stats() });
    expect(result?.score).toBeGreaterThanOrEqual(0);
    expect(result?.score).toBeLessThanOrEqual(100);
  });

  it('maps grades to score bands', () => {
    const a = diagnoseSession({ fps: stats({ avg: 200, p1: 190 }) });
    const b = diagnoseSession({ fps: stats({ avg: 75, p1: 55 }) });
    expect(a?.grade).toBe('A');
    expect(b?.grade).toBe('B');
  });
});

describe('diagnoseSession tips', () => {
  it('flags frequent stutters as serious', () => {
    const result = diagnoseSession({ fps: stats({ avg: 80, p1: 15 }) });
    expect(
      result?.tips.some(
        (tip) => tip.severity === 'serious' && tip.text.includes('stutters'),
      ),
    ).toBe(true);
  });

  it('suggests dropping from ultra when avg FPS is low', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 45 }),
      metadata: { graphicsProfile: 'ultra' },
    });
    expect(result?.tips.some((tip) => tip.text.includes('ultra'))).toBe(true);
  });

  it('does not suggest config changes when FPS is healthy', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 100 }),
      metadata: {
        graphicsProfile: 'ultra',
        shadowResolution: '4096x4096',
        resolution: '3840x2160',
      },
    });
    expect(result?.tips.some((tip) => tip.text.includes('shadow'))).toBe(false);
  });

  it('suggests lower shadow resolution when FPS is low', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 45 }),
      metadata: { shadowResolution: '4096x4096' },
    });
    expect(result?.tips.some((tip) => tip.text.includes('2048'))).toBe(true);
  });

  it('suggests 1440p for 4K sessions with low FPS', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 45 }),
      metadata: { resolution: '3840x2160' },
    });
    expect(result?.tips.some((tip) => tip.text.includes('1440p'))).toBe(true);
  });

  it('escalates many UDP timeouts to serious', () => {
    const result = diagnoseSession({
      fps: stats(),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 3 },
    });
    expect(
      result?.tips.some(
        (tip) => tip.severity === 'serious' && tip.text.includes('UDP'),
      ),
    ).toBe(true);
  });

  it('warns on a single UDP timeout', () => {
    const result = diagnoseSession({
      fps: stats(),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 1 },
    });
    expect(
      result?.tips.some(
        (tip) => tip.severity === 'warning' && tip.text.includes('timeout'),
      ),
    ).toBe(true);
  });

  it('escalates repeated TCP disconnects to serious', () => {
    const result = diagnoseSession({
      fps: stats(),
      networkStats: { tcpDisconnects: 3, udpTimeouts: 0 },
    });
    expect(
      result?.tips.some(
        (tip) => tip.severity === 'serious' && tip.text.includes('TCP'),
      ),
    ).toBe(true);
  });

  it('reports a clean session with a good tip', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 120, p1: 120 }),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 0 },
      metadata: { graphicsProfile: 'high' },
    });
    expect(result?.tips).toHaveLength(1);
    expect(result?.tips[0].severity).toBe('good');
    expect(result?.tips[0].text).toContain('no changes recommended');
  });
});
