import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  fpsChartSvg,
  generateComparisonReportHtml,
  generateReportHtml,
} from './report';
import type { ComparisonSession, ReportData } from './report';

const baseData: ReportData = {
  logFileName: 'Log.txt',
  version: '0.5.0',
  generatedAt: '2026-12-03T00:00:00.000Z',
};

describe('escapeHtml', () => {
  it('escapes all HTML-significant characters', () => {
    expect(escapeHtml('<script>"&\'</script>')).toBe(
      '&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;',
    );
  });

  it('leaves plain text untouched', () => {
    expect(escapeHtml('Wahoo KICKR B087')).toBe('Wahoo KICKR B087');
  });
});

describe('fpsChartSvg', () => {
  it('returns an empty chart for no samples', () => {
    const svg = fpsChartSvg([]);
    expect(svg).toContain('No FPS samples');
  });

  it('renders a polyline with all sample points', () => {
    const svg = fpsChartSvg([60, 120, 90]);
    expect(svg).toContain('<polyline');
    expect(svg).toContain('stroke="#338ced"');
    expect(svg).toContain('stroke-width="2"');
    expect(svg.match(/</g)!.length).toBeGreaterThan(20);
  });

  it('scales the y-axis above the maximum sample', () => {
    const svg = fpsChartSvg([150]);
    expect(svg).toContain('>150<'); // max gridline at the nice ceiling
  });

  it('escapes axis time labels', () => {
    const svg = fpsChartSvg([60], '<21:00>', '21:01');
    expect(svg).toContain('&lt;21:00&gt;');
  });
});

describe('generateReportHtml', () => {
  it('produces a complete HTML document with the log name and version', () => {
    const html = generateReportHtml(baseData);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('</html>');
    expect(html).toContain('Log.txt');
    expect(html).toContain('v0.5.0');
  });

  it('includes session metadata values', () => {
    const html = generateReportHtml({
      ...baseData,
      metadata: { gpu: 'NVIDIA GeForce RTX 5060', graphicsProfile: 'ultra' },
    });
    expect(html).toContain('Session Information');
    expect(html).toContain('NVIDIA GeForce RTX 5060');
    expect(html).toContain('ultra');
  });

  it('escapes log-derived values, including device names', () => {
    const html = generateReportHtml({
      ...baseData,
      devices: [{ name: '<script>alert(1)</script>', roles: ['Power'] }],
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('renders the devices table with roles', () => {
    const html = generateReportHtml({
      ...baseData,
      devices: [
        { name: 'Wahoo KICKR B087', roles: ['Power', 'Cadence'] },
        { name: 'HR Strap 62300', roles: ['HR'] },
      ],
    });
    expect(html).toContain('Devices');
    expect(html).toContain('Wahoo KICKR B087');
    expect(html).toContain('Power, Cadence');
    expect(html).toContain('HR Strap 62300');
  });

  it('renders worlds with activities, durations, and formatted distances', () => {
    const html = generateReportHtml({
      ...baseData,
      worlds: [
        {
          name: 'Watopia',
          activities: [
            {
              name: 'Triple Flat Loops',
              duration: '1h 02m 11s',
              distanceCm: 3450000,
              elevationCm: 32000,
            },
          ],
        },
      ],
    });
    expect(html).toContain('Worlds &amp; Routes');
    expect(html).toContain('Watopia');
    expect(html).toContain('Triple Flat Loops');
    expect(html).toContain('1h 02m 11s');
    expect(html).toContain('34.5 km');
    expect(html).toContain('320 m');
  });

  it('renders network stats', () => {
    const html = generateReportHtml({
      ...baseData,
      networkStats: { tcpDisconnects: 2, udpTimeouts: 7 },
    });
    expect(html).toContain('TCP Disconnects');
    expect(html).toContain('>2<');
    expect(html).toContain('>7<');
  });

  it('renders network events, latency failures, and clock offsets', () => {
    const html = generateReportHtml({
      ...baseData,
      networkStats: { tcpDisconnects: 0, udpTimeouts: 0 },
      networkEvents: {
        udpConnectionAttempts: 5,
        ctSFailures: 2,
        curlErrors: 1,
        znetErrors: 1,
        tcpTimeouts: 0,
        connectionManagerDisconnects: [
          { seconds: 12, time: '12:00:00' },
          { seconds: 3, time: '12:05:00' },
        ],
      },
      latencyTestFailures: [{ time: '12:10:00', min: 1, avg: 2, max: 3, n: 4 }],
      worldClockOffsets: [
        { time: '12:00:00', from: '+5ms', to: '-3ms', offsetMs: 3 },
      ],
    });
    expect(html).toContain('UDP Connections');
    expect(html).toContain('>5<');
    expect(html).toContain('UDP Send Failures');
    expect(html).toContain('TCP Errors');
    expect(html).toContain('>2<');
    expect(html).toContain('Server Drops');
    expect(html).toContain('2 · longest 12s');
    expect(html).toContain('Latency Test Failures');
    expect(html).toContain('Clock Offset Updates');
    expect(html).toContain('1 · worst 3ms');
  });

  it('renders ZP, ANT+, and trainer event details', () => {
    const html = generateReportHtml({
      ...baseData,
      zpDevices: [
        { profile: 'Cadence', model: 'KICKR CORE 1A2B', deviceId: 1 },
        { profile: 'Power', model: 'KICKR CORE 1A2B', deviceId: 1 },
      ],
      antDevices: [
        {
          channel: 1,
          deviceId: 12345,
          model: 'KICKR CORE 1A2B',
          profile: 'Power',
        },
      ],
      antRxFails: [{ channel: 1, failures: 42, lastEventTime: '12:00:00' }],
      deviceEvents: {
        fetTransferFails: 1,
        antDisconnects: 2,
        ftmsResends: 1,
        ftmsTrainerResets: 1,
        ucsDisconnects: 1,
        unpairAll: 0,
        companionAppAttempts: 2,
      },
    });
    expect(html).toContain('Device Details');
    expect(html).toContain('Wi-Fi / ethernet (ZP over IP)');
    expect(html).toContain('KICKR CORE 1A2B');
    expect(html).toContain('Cadence, Power');
    expect(html).toContain('ANT+ channels');
    expect(html).toContain('>42<');
    expect(html).toContain('Trainer / controller events');
    expect(html).toContain('FE-C transfer failures');
    expect(html).toContain('Companion app connections');
    expect(html).not.toContain('Unpair-all events');
  });

  it('renders FPS stat tiles and a chart per world', () => {
    const html = generateReportHtml({
      ...baseData,
      fps: [
        {
          world: 'Watopia',
          stats: {
            avg: 100.3,
            min: 18,
            max: 121,
            p1: 64,
            p95: 120,
            stdev: 1,
            count: 843,
          },
          samples: [64, 100, 120],
          startTime: '21:09:07',
          endTime: '23:01:53',
          duration: '1h 52m 46s',
        },
      ],
    });
    expect(html).toContain('FPS Analysis');
    expect(html).toContain('Watopia');
    expect(html).toContain('100.3');
    expect(html).toContain('843');
    expect(html).toContain('1h 52m 46s');
    expect(html).toContain('<polyline');
    expect(html).toContain('data-fps="0,64.0 1,100.0 2,120.0"');
  });

  it('renders the diagnostics section with score, grade, and tips', () => {
    const html = generateReportHtml({
      ...baseData,
      diagnosis: {
        score: 87,
        grade: 'B',
        tips: [
          {
            severity: 'warning',
            icon: '🌐',
            text: '1 UDP timeout — prefer Ethernet over Wi-Fi.',
          },
          { severity: 'good', icon: '✅', text: 'Looking great.' },
        ],
      },
    });
    expect(html).toContain('Diagnostics');
    expect(html).toContain('>87<');
    expect(html).toContain('B · Strong');
    expect(html).toContain('tip warning');
    expect(html).toContain('tip good');
    expect(html).toContain('🌐');
    expect(html).toContain('Performance score');
  });

  it('omits optional sections when the data is absent', () => {
    const html = generateReportHtml(baseData);
    expect(html).not.toContain('Session Information');
    expect(html).not.toContain('Devices');
    expect(html).not.toContain('Worlds &amp; Routes');
    expect(html).not.toContain('FPS Analysis');
    expect(html).not.toContain('Network');
  });

  it('omits the devices section when the list is empty', () => {
    const html = generateReportHtml({ ...baseData, devices: [] });
    expect(html).not.toContain('Devices');
  });
});

describe('generateComparisonReportHtml', () => {
  const comparisonSession = (
    overrides: Partial<ComparisonSession> = {},
  ): ComparisonSession => ({
    logFileName: 'Log.txt',
    ...overrides,
  });

  const fpsOf = (avg: number, p1 = 55, p95 = 59, count = 100) => ({
    avg,
    min: 10,
    max: 61,
    p1,
    p95,
    stdev: 1,
    count,
  });

  const comparisonData = (
    sessions: ComparisonSession[],
  ): Parameters<typeof generateComparisonReportHtml>[0] => ({
    logDirName: 'Logs',
    version: '0.5.0',
    generatedAt: '2026-12-04T00:00:00.000Z',
    sessions,
  });

  it('produces a complete document with the session count and directory', () => {
    const html = generateComparisonReportHtml(
      comparisonData([comparisonSession(), comparisonSession()]),
    );
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('</html>');
    expect(html).toContain('Zwift Comparison Report');
    expect(html).toContain('2 sessions in Logs');
    expect(html).toContain('v0.5.0');
  });

  it('renders the session summary table with normalized dates and stats', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({
          date: '21:09:07 2026-01-08',
          gpu: 'NVIDIA GeForce RTX 5060',
          graphicsProfile: 'ultra',
          resolution: '3840x2160',
          duration: '1h 02m 11s',
          fps: fpsOf(100.3, 64, 120, 843),
          score: 87,
          grade: 'B',
        }),
      ]),
    );
    expect(html).toContain('Session Summary');
    expect(html).toContain('2026-01-08 21:09:07');
    expect(html).toContain('NVIDIA GeForce RTX 5060');
    expect(html).toContain('ultra');
    expect(html).toContain('3840x2160');
    expect(html).toContain('1h 02m 11s');
    expect(html).toContain('100.3');
    expect(html).toContain('843');
    expect(html).toContain('>87<');
    expect(html).toContain('title="Strong"');
  });

  it('escapes log-derived values in the comparison report', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({
          logFileName: '<script>alert(1)</script>.txt',
          gpu: 'RTX < 5000',
        }),
      ]),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;.txt');
    expect(html).toContain('RTX &lt; 5000');
  });

  it('renders config changes with arrowed, sign-carrying deltas', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({
          logFileName: 'a.txt',
          date: '10:00:00 2026-01-08',
          resolution: '3840x2160',
          fps: fpsOf(58),
          score: 85,
        }),
        comparisonSession({
          logFileName: 'b.txt',
          date: '11:00:00 2026-01-08',
          resolution: '2560x1440',
          fps: fpsOf(60.24),
          score: 91,
        }),
      ]),
    );
    expect(html).toContain('Configuration Changes');
    expect(html).toContain('3840x2160');
    expect(html).toContain('2560x1440');
    expect(html).toContain('▲ +2.2');
    expect(html).toContain('delta pos');
    expect(html).toContain('▲ +6');
  });

  it('renders negative and zero deltas distinctly', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({
          logFileName: 'a.txt',
          date: '10:00:00 2026-01-08',
          gpu: 'RTX 3060',
          fps: fpsOf(60),
          score: 98,
        }),
        comparisonSession({
          logFileName: 'b.txt',
          date: '11:00:00 2026-01-08',
          gpu: 'RTX 4060',
          fps: fpsOf(58.2),
          score: 91,
        }),
        comparisonSession({
          logFileName: 'c.txt',
          date: '12:00:00 2026-01-08',
          gpu: 'RTX 3060',
          fps: fpsOf(58.2),
          score: 91,
        }),
      ]),
    );
    expect(html).toContain('▼ -1.8');
    expect(html).toContain('delta neg');
    expect(html).toContain('▼ -7');
    expect(html).toContain('±0');
    expect(html).not.toContain('<td><td');
  });

  it('notes when no configuration changed across sessions', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({ resolution: '3840x2160' }),
        comparisonSession({ resolution: '3840x2160' }),
      ]),
    );
    expect(html).toContain(
      'No configuration changes detected across these sessions.',
    );
  });

  it('renders settings-vs-performance groups per varied dimension only', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({
          logFileName: 'a.txt',
          date: '10:00:00 2026-01-08',
          graphicsProfile: 'ultra',
          fps: fpsOf(44, 42, 46, 5),
        }),
        comparisonSession({
          logFileName: 'b.txt',
          date: '11:00:00 2026-01-08',
          graphicsProfile: 'high',
          fps: fpsOf(58.2, 57, 59, 5),
        }),
        comparisonSession({
          logFileName: 'c.txt',
          date: '12:00:00 2026-01-08',
          graphicsProfile: 'high',
          fps: fpsOf(54.6, 53, 56, 5),
        }),
      ]),
    );
    expect(html).toContain('Settings vs Performance');
    expect(html).toContain('means across the sessions');
    expect(html).toContain('world-name">Profile</h3>');
    expect(html).toContain('56.4');
    expect(html).toContain('57.5');
    expect(html).not.toContain('world-name">Shadow Res</h3>');
    expect(html).not.toContain('world-name">Resolution</h3>');
  });

  it('notes when every session shares the same settings', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({ graphicsProfile: 'ultra' }),
        comparisonSession({ graphicsProfile: 'ultra' }),
      ]),
    );
    expect(html).toContain(
      'Every session shares the same settings — nothing to compare.',
    );
  });

  it('renders per-session FPS charts inside details elements', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({
          logFileName: 'a.txt',
          date: '10:00:00 2026-01-08',
          samples: [60, 61, 62, 63],
          startTime: '10:00:00',
          endTime: '10:03:00',
          fps: fpsOf(61.5, 60, 63, 4),
        }),
        comparisonSession({ logFileName: 'b.txt' }),
      ]),
    );
    expect(html).toContain('Per-Session FPS');
    expect(html).toContain('<details class="session-chart">');
    expect(html).toContain('2026-01-08 10:00:00 · a.txt');
    expect(html).toContain('data-fps="0,60.0 1,61.0 2,62.0 3,63.0"');
    expect(html).toContain('avg 61.5 fps');
    expect(html.match(/<details class="session-chart">/g)).toHaveLength(1);
  });

  it('downsamples chart data to the SVG width', () => {
    const samples = Array.from({ length: 1000 }, (_, i) => i % 60);
    const html = generateComparisonReportHtml(
      comparisonData([comparisonSession({ samples })]),
    );
    const match = html.match(/data-fps="([^"]*)"/);
    expect(match).not.toBeNull();
    expect(match![1].split(' ').length).toBeLessThanOrEqual(720);
  });

  it('notes when no session has FPS samples', () => {
    const html = generateComparisonReportHtml(
      comparisonData([comparisonSession(), comparisonSession()]),
    );
    expect(html).toContain('No FPS samples in any of these sessions.');
  });

  it('sorts sessions chronologically before rendering', () => {
    const html = generateComparisonReportHtml(
      comparisonData([
        comparisonSession({
          logFileName: 'later.txt',
          date: '11:00:00 2026-01-10',
        }),
        comparisonSession({
          logFileName: 'earlier.txt',
          date: '10:00:00 2026-01-08',
        }),
      ]),
    );
    expect(html.indexOf('2026-01-08')).toBeLessThan(html.indexOf('2026-01-10'));
  });
});
