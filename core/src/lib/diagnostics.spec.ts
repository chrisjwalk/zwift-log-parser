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

  it('escalates channels with 8-consecutive-fail runs to critical', () => {
    const result = diagnoseSession({
      fps: stats(),
      antRxFails: [{ channel: 1, failures: 200 }],
      antRxFailRuns: [{ channel: 1, runs: 2 }],
      sessionSeconds: 600,
    });
    const runTip = result?.tips.find((t) => t.text.includes('8 consecutive'));
    expect(runTip?.severity).toBe('critical');
    expect(runTip?.text).toContain('2 runs');
    // The failure-rate tip is suppressed for channels with runs.
    expect(result?.tips.some((t) => t.text.includes('% of messages'))).toBe(
      false,
    );
  });

  it('flags re-pairing at regular intervals as a dying battery', () => {
    const result = diagnoseSession({
      fps: stats(),
      antDisconnects: 4,
      antDisconnectTimes: ['10:00:00', '10:10:00', '10:20:00', '10:30:00'],
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'info' && t.text.includes('regular intervals'),
      ),
    ).toBe(true);
  });

  it('stays quiet on irregular re-pairing intervals and short series', () => {
    const irregular = diagnoseSession({
      fps: stats(),
      antDisconnects: 4,
      antDisconnectTimes: ['10:00:00', '10:01:00', '10:20:00', '10:55:00'],
    });
    expect(
      irregular?.tips.some((t) => t.text.includes('regular intervals')),
    ).toBe(false);

    const short = diagnoseSession({
      fps: stats(),
      antDisconnects: 3,
      antDisconnectTimes: ['10:00:00', '10:10:00', '10:20:00'],
    });
    expect(short?.tips.some((t) => t.text.includes('regular intervals'))).toBe(
      false,
    );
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
        (t) => t.severity === 'warning' && t.text.includes('re-pairing'),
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
        tcpTimeouts: 0,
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
        tcpTimeouts: 0,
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
        tcpTimeouts: 0,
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
        tcpTimeouts: 0,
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
        tcpTimeouts: 0,
        connectionManagerDisconnects: [{ seconds: 5, time: '12:00:00' }],
      },
    });
    expect(
      brief?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('brief'),
      ),
    ).toBe(true);
  });

  it('flags critically low frame rates and moderate lows', () => {
    const critical = diagnoseSession({
      fps: stats({ avg: 25, min: 10, p1: 10 }),
    });
    expect(
      critical?.tips.some(
        (t) => t.severity === 'critical' && t.text.includes('critically low'),
      ),
    ).toBe(true);

    const moderate = diagnoseSession({ fps: stats({ avg: 40, p1: 38 }) });
    expect(
      moderate?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('smooth range'),
      ),
    ).toBe(true);
  });

  it('warns on low RAM and critically on below-minimum RAM', () => {
    const critical = diagnoseSession({
      fps: stats(),
      metadata: { ram: '2GB' },
    });
    expect(
      critical?.tips.some(
        (t) => t.severity === 'critical' && t.text.includes('minimum'),
      ),
    ).toBe(true);

    const warning = diagnoseSession({
      fps: stats(),
      metadata: { ram: '6GB' },
    });
    expect(
      warning?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('tight'),
      ),
    ).toBe(true);
  });

  it('detects a steady low frame rate as a cap, not a struggling GPU', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 30, min: 30, max: 30, p1: 30, p95: 30, stdev: 1 }),
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('cap may be on'),
      ),
    ).toBe(true);
  });

  it('notes erratic uncapped frame rates', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 75, min: 30, max: 120, p1: 40, p95: 115, stdev: 20 }),
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'info' && t.text.includes('screen tearing'),
      ),
    ).toBe(true);
  });

  it('flags a 4K display locked to a low refresh rate', () => {
    const result = diagnoseSession({
      fps: stats({ avg: 40, min: 36, max: 44, p1: 38, p95: 42, stdev: 2 }),
      metadata: { resolution: '3840x2160', graphicsProfile: 'ultra' },
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('refresh rate'),
      ),
    ).toBe(true);
  });

  it('warns on 4K with a basic or medium profile', () => {
    const result = diagnoseSession({
      fps: stats(),
      metadata: { resolution: '3840x2160', graphicsProfile: 'basic' },
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('wastes the GPU'),
      ),
    ).toBe(true);
  });

  it('notes an underutilized ultra profile at 1080p or below', () => {
    const result = diagnoseSession({
      fps: stats(),
      metadata: { resolution: '1920x1080', graphicsProfile: 'ultra' },
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'info' && t.text.includes('headroom'),
      ),
    ).toBe(true);
  });

  it('escalates 10+ UDP timeouts and 5+ TCP disconnects to critical', () => {
    const udp = diagnoseSession({
      fps: stats(),
      networkStats: { tcpDisconnects: 0, udpTimeouts: 10 },
    });
    expect(
      udp?.tips.some(
        (t) => t.severity === 'critical' && t.text.includes('UDP timeouts'),
      ),
    ).toBe(true);

    const tcp = diagnoseSession({
      fps: stats(),
      networkStats: { tcpDisconnects: 5, udpTimeouts: 0 },
    });
    expect(
      tcp?.tips.some(
        (t) => t.severity === 'critical' && t.text.includes('TCP disconnects'),
      ),
    ).toBe(true);
  });

  it('warns on corrupted and failed UDP packets', () => {
    const rx = diagnoseSession({
      fps: stats(),
      udpMetrics: [{ stcRx: 300, rxError: 2, txError: 0 }],
    });
    expect(rx?.tips.some((t) => t.text.includes('arrived corrupted'))).toBe(
      true,
    );

    const tx = diagnoseSession({
      fps: stats(),
      udpMetrics: [{ stcRx: 300, rxError: 0, txError: 1 }],
    });
    expect(tx?.tips.some((t) => t.text.includes('UDP sends failed'))).toBe(
      true,
    );
  });

  it('warns on a low server-to-client packet rate', () => {
    const result = diagnoseSession({
      fps: stats(),
      udpMetrics: [
        { stcRx: 100, rxError: 0, txError: 0 },
        { stcRx: 110, rxError: 0, txError: 0 },
        { stcRx: 90, rxError: 0, txError: 0 },
        { stcRx: 100, rxError: 0, txError: 0 },
      ],
    });
    expect(
      result?.tips.some(
        (t) => t.severity === 'warning' && t.text.includes('averaged 100/min'),
      ),
    ).toBe(true);
  });

  it('warns on repeated TCP connection timeouts', () => {
    const result = diagnoseSession({
      fps: stats(),
      networkEvents: {
        udpConnectionAttempts: 0,
        ctSFailures: 0,
        curlErrors: 0,
        znetErrors: 0,
        tcpTimeouts: 3,
        connectionManagerDisconnects: [],
      },
    });
    expect(
      result?.tips.some(
        (t) =>
          t.severity === 'warning' &&
          t.text.includes('TCP connection timeouts'),
      ),
    ).toBe(true);
  });

  it('escalates ANT+ re-pairing when a power sensor is paired', () => {
    const critical = diagnoseSession({
      fps: stats(),
      antDisconnects: 3,
      powerSensorPaired: true,
    });
    expect(
      critical?.tips.some(
        (t) =>
          t.severity === 'critical' && t.text.includes('global re-pairing'),
      ),
    ).toBe(true);

    const serious = diagnoseSession({
      fps: stats(),
      antDisconnects: 1,
      powerSensorPaired: true,
    });
    expect(
      serious?.tips.some(
        (t) => t.severity === 'serious' && t.text.includes('global re-pairing'),
      ),
    ).toBe(true);
  });

  it('escalates BLE dropouts by device role', () => {
    const power = diagnoseSession({
      fps: stats(),
      devices: [{ name: 'KICKR', roles: ['Power', 'Controllable Trainer'] }],
      deviceStats: [{ name: 'KICKR', disconnects: 2, errorDisconnects: 2 }],
    });
    expect(
      power?.tips.some(
        (t) => t.severity === 'critical' && t.text.includes('power device'),
      ),
    ).toBe(true);

    const hr = diagnoseSession({
      fps: stats(),
      devices: [{ name: 'HRM', roles: ['Heart Rate'] }],
      deviceStats: [{ name: 'HRM', disconnects: 1, errorDisconnects: 1 }],
    });
    expect(
      hr?.tips.some(
        (t) =>
          t.severity === 'warning' && t.text.includes('heart rate monitor'),
      ),
    ).toBe(true);

    const cadence = diagnoseSession({
      fps: stats(),
      devices: [{ name: 'CadencePod', roles: ['Cadence'] }],
      deviceStats: [
        { name: 'CadencePod', disconnects: 4, errorDisconnects: 4 },
      ],
    });
    expect(
      cadence?.tips.some(
        (t) => t.severity === 'info' && t.text.includes('cadence sensor'),
      ),
    ).toBe(true);
  });

  it('ignores BLE devices with no disconnects', () => {
    const result = diagnoseSession({
      fps: stats(),
      devices: [{ name: 'KICKR', roles: ['Power'] }],
      deviceStats: [{ name: 'KICKR', disconnects: 0, errorDisconnects: 0 }],
    });
    expect(result?.tips.some((t) => t.text.includes('power device'))).toBe(
      false,
    );
  });

  it('does not flag deliberate unpairs as device dropouts', () => {
    const result = diagnoseSession({
      fps: stats(),
      devices: [{ name: 'KICKR', roles: ['Power'] }],
      deviceStats: [{ name: 'KICKR', disconnects: 3, errorDisconnects: 0 }],
    });
    expect(result?.tips.some((t) => t.text.includes('power device'))).toBe(
      false,
    );
  });
});
