import { describe, expect, it } from 'vitest';
import { escapeHtml, fpsChartSvg, generateReportHtml } from './report';
import type { ReportData } from './report';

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
