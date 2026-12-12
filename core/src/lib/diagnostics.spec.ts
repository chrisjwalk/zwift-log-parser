import { describe, expect, it } from 'vitest';
import { diagnoseSession } from './diagnostics';
import type { FpsStats } from './parser';

const stats = (overrides: Partial<FpsStats> = {}): FpsStats => ({
  avg: 100,
  min: 60,
  max: 120,
  p1: 90,
  p95: 115,
  stdev: 1,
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

  it('notes video capture as informational', () => {
    const result = diagnoseSession({
      fps: stats(),
      metadata: { videoCapture: true },
    });
    const tip = result?.tips.find((t) => t.text.includes('Video capture'));
    expect(tip?.severity).toBe('info');
  });

  it('flags ANT+ channels at critical and serious failure rates', () => {
    const result = diagnoseSession({
      fps: stats(),
      antRxFails: [
        { channel: 1, failures: 800 }, // 33% → critical
        { channel: 2, failures: 400 }, // 17% → serious
        { channel: 3, failures: 10 }, // 0.4% → no tip
      ],
      sessionSeconds: 600, // 4 Hz × 600s = 2400 expected messages
    });
    const antTips = result?.tips.filter((t) => t.text.includes('ANT+ channel'));
    expect(antTips).toHaveLength(2);
    expect(antTips?.[0].severity).toBe('critical');
    expect(antTips?.[0].text).toContain('channel 1');
    expect(antTips?.[1].severity).toBe('serious');
    expect(antTips?.[1].text).toContain('channel 2');
  });

  it('ignores ANT+ failure rates for very short sessions', () => {
    const result = diagnoseSession({
      fps: stats(),
      antRxFails: [{ channel: 1, failures: 500 }],
      sessionSeconds: 30,
    });
    expect(result?.tips.some((t) => t.text.includes('ANT+ channel'))).toBe(
      false,
    );
  });

  it('escalates repeated ANT+ re-pairing events', () => {
    const serious = diagnoseSession({
      fps: stats(),
      antDisconnects: 3,
    });
    expect(
      serious?.tips.some(
        (t) => t.severity === 'serious' && t.text.includes('re-pairing'),
      ),
    ).toBe(true);

    const warning = diagnoseSession({ fps: stats(), antDisconnects: 1 });
    expect(
      warning?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('re-paired'),
      ),
    ).toBe(true);
  });

  it('warns on many missed trainer resistance changes', () => {
    const result = diagnoseSession({
      fps: stats(),
      antFetTransferFails: 30,
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('resistance'),
      ),
    ).toBe(true);
  });

  it('warns on FTMS resends and escalates trainer resets', () => {
    const reset = diagnoseSession({ fps: stats(), ftmsTrainerResets: 2 });
    expect(
      reset?.tips.some(
        (t) => t.severity === 'serious' && t.text.includes('reset'),
      ),
    ).toBe(true);

    const resends = diagnoseSession({ fps: stats(), ftmsResends: 5 });
    expect(
      resends?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('FTMS'),
      ),
    ).toBe(true);
  });

  it('flags latency threshold test failures as serious', () => {
    const result = diagnoseSession({ fps: stats(), latencyTestFailures: 1 });
    expect(
      result?.tips.some(
        (t) => t.severity === 'serious' && t.text.includes('latency'),
      ),
    ).toBe(true);
  });

  it('warns on UDP server switching, send errors, and TCP-layer errors', () => {
    const switching = diagnoseSession({
      fps: stats(),
      networkEvents: {
        udpConnectionAttempts: 61,
        ctSFailures: 0,
        curlErrors: 0,
        znetErrors: 0,
        connectionManagerDisconnects: [],
      },
    });
    expect(
      switching?.tips.some((t) => t.text.includes('switching servers')),
    ).toBe(true);

    const sends = diagnoseSession({
      fps: stats(),
      networkEvents: {
        udpConnectionAttempts: 0,
        ctSFailures: 3,
        curlErrors: 0,
        znetErrors: 0,
        connectionManagerDisconnects: [],
      },
    });
    expect(sends?.tips.some((t) => t.text.includes('UDP sends'))).toBe(true);

    const tcp = diagnoseSession({
      fps: stats(),
      networkEvents: {
        udpConnectionAttempts: 0,
        ctSFailures: 0,
        curlErrors: 2,
        znetErrors: 1,
        connectionManagerDisconnects: [],
      },
    });
    expect(tcp?.tips.some((t) => t.text.includes('TCP-layer errors'))).toBe(
      true,
    );
  });

  it('escalates server connection drops by count or duration', () => {
    const long = diagnoseSession({
      fps: stats(),
      networkEvents: {
        udpConnectionAttempts: 0,
        ctSFailures: 0,
        curlErrors: 0,
        znetErrors: 0,
        connectionManagerDisconnects: [{ seconds: 45, time: '12:00:00' }],
      },
    });
    expect(
      long?.tips.some(
        (t) => t.severity === 'serious' && t.text.includes('server connection'),
      ),
    ).toBe(true);

    const brief = diagnoseSession({
      fps: stats(),
      networkEvents: {
        udpConnectionAttempts: 0,
        ctSFailures: 0,
        curlErrors: 0,
        znetErrors: 0,
        connectionManagerDisconnects: [{ seconds: 5, time: '12:00:00' }],
      },
    });
    expect(
      brief?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('brief'),
      ),
    ).toBe(true);
  });
});
