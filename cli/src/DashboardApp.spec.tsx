import React from 'react';
import { render } from 'ink-testing-library';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ZwiftLogParser } from '@zwift-log-parser/core';
import { DashboardApp } from './DashboardApp.js';

const defaultMetadata = {
  gameVersion: '1.126.0(169052) rc/1.126.0',
  device: 'PC',
  logTime: '20:54:03 2026-01-07',
  gpu: 'NVIDIA GeForce RTX 5060',
  gpuDriver: '4.6.0 NVIDIA 621.40',
  cpu: 'Core i5-12600KF',
  ram: '32GB',
  config: 'Shipping',
  launcherVersion: '1.1.18',
  resolution: '3840x2160',
  shadowResolution: '2048x2048',
  graphicsProfile: 'ultra',
};
const fpsEntries = [
  { timestamp: '10:00:00', fps: 60, value1: 0, value2: 0, value3: 0 },
  { timestamp: '10:01:00', fps: 61, value1: 0, value2: 0, value3: 0 },
];
const allOptions = { fps: true, routes: true, metadata: true };

const twoWorlds = new Map([
  [
    'London',
    { fps: [120, 118, 119], startTime: '10:00:00', endTime: '11:04:55' },
  ],
  ['Video', { fps: [62, 63, 62], startTime: '11:05:00', endTime: '11:21:44' }],
]);

describe('DashboardApp', () => {
  let mockMethods: ZwiftLogParser;
  let parserFactory: () => ZwiftLogParser;
  let onExit: ReturnType<typeof vi.fn>;
  let onExportReport: ReturnType<typeof vi.fn<(logfile: string) => string>>;
  let onExportJson: ReturnType<typeof vi.fn<(logfile: string) => string>>;
  let recentFile: string;
  let pickDir: string;

  beforeEach(() => {
    mockMethods = {
      parseFile: vi.fn().mockReturnValue({
        metadata: defaultMetadata,
        fps: fpsEntries,
        routes: [],
      }),
      readFile: vi.fn().mockReturnValue('raw log content'),
      parseWorlds: vi.fn().mockReturnValue([
        {
          name: 'Watopia',
          activities: [
            { name: 'Figure 8', startTime: '10:00:00', endTime: '10:30:00' },
          ],
        },
      ]),
      parseFpsPerWorld: vi.fn().mockReturnValue(new Map()),
      parseDevices: vi.fn().mockReturnValue([
        {
          name: 'Wahoo KICKR B087',
          roles: ['Power', 'Cadence', 'Controllable Trainer'],
        },
      ]),
      parseNetworkStats: vi
        .fn()
        .mockReturnValue({ tcpDisconnects: 0, udpTimeouts: 0 }),
      calculateFpsStats: vi.fn().mockReturnValue({
        avg: 62.8,
        min: 55,
        max: 65,
        p1: 43,
        p95: 65,
        count: 610,
      }),
      downsampleData: vi.fn().mockImplementation((data: number[]) => data),
      calculateDuration: vi.fn().mockReturnValue('30m 0s'),
    } as unknown as ZwiftLogParser;
    parserFactory = () => mockMethods;

    onExit = vi.fn();
    onExportReport = vi
      .fn()
      .mockReturnValue('Report written to /logs/Log-report.html');
    onExportJson = vi.fn().mockReturnValue('JSON written to /logs/Log.json');

    const tmp = mkdtempSync(join(tmpdir(), 'zlp-dash-'));
    recentFile = join(tmp, 'recent.json');
    pickDir = mkdtempSync(join(tmpdir(), 'zlp-pickdir-'));
    writeFileSync(join(pickDir, 'Log.txt'), 'content');
  });

  afterEach(() => {
    rmSync(join(recentFile, '..'), { recursive: true, force: true });
    rmSync(pickDir, { recursive: true, force: true });
  });

  const renderApp = (
    overrides: Partial<Parameters<typeof DashboardApp>[0]> = {},
  ) =>
    render(
      <DashboardApp
        logfile="fake.log"
        options={allOptions}
        version="1.2.3"
        parserFactory={parserFactory}
        onExit={onExit}
        onExportReport={onExportReport}
        onExportJson={onExportJson}
        terminalSize={{ width: 120, height: 40 }}
        pickerStartDir={pickDir}
        recentLogsPath={recentFile}
        {...overrides}
      />,
    );

  const tick = (): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

  it('renders the hero tiles with score, avg, P1, and P95', () => {
    const { lastFrame } = renderApp();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Zwift Log Parser v1.2.3');
    // real diagnoseSession on avg 62.8 / p1 43 / clean network → 86, B
    expect(frame).toContain('86');
    expect(frame).toContain('B · Strong');
    expect(frame).toContain('62.8');
    expect(frame).toContain('Avg FPS');
    expect(frame).toContain('43');
    expect(frame).toContain('P1 FPS');
    expect(frame).toContain('P95 FPS');
  });

  it('renders the section nav strip above the tiles', () => {
    const { lastFrame } = renderApp();
    const frame = lastFrame() ?? '';
    for (const label of [
      '1. Summary',
      '2. Session',
      '3. Network',
      '4. Devices',
      '5. Worlds',
    ]) {
      expect(frame).toContain(label);
    }
    expect(frame.indexOf('1. Summary')).toBeLessThan(frame.indexOf('Avg FPS'));
  });

  it('renders the session FPS chart and its time range', () => {
    const { lastFrame } = renderApp();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('FPS — whole session');
    expect(frame).toContain('┤'); // asciichart output
    expect(frame).toContain('10:00:00 — 10:01:00 · 610 samples');
  });

  it('renders the compact info column with report-style cards', () => {
    const { lastFrame } = renderApp();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('20:54:03 2026-01-07');
    expect(frame).toContain('NVIDIA GeForce RTX 5060');
    expect(frame).toContain('3840x2160');
    expect(frame).toContain('TCP Disconnects:');
    expect(frame).toContain('Wahoo KICKR B087');
  });

  it('shows route-based worlds text when FPS is off', () => {
    const { lastFrame } = renderApp({ options: { ...allOptions, fps: false } });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Worlds');
    expect(frame).toContain('Watopia');
  });

  it('shows diagnostic tips in the footer area', () => {
    (mockMethods.parseNetworkStats as ReturnType<typeof vi.fn>).mockReturnValue(
      {
        tcpDisconnects: 3,
        udpTimeouts: 0,
      },
    );
    const { lastFrame } = renderApp();
    expect(lastFrame()).toContain('3 TCP disconnects');
  });

  it('renders the help line', () => {
    const { lastFrame } = renderApp();
    expect(lastFrame()).toContain(
      'q quit · 1-5 view · w world · p open · r report · j JSON',
    );
  });

  describe('section tabs', () => {
    it('2 opens the session card with the full metadata', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('2');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Game Version:');
      expect(frame).toContain('1.126.0(169052) rc/1.126.0');
      expect(frame).toContain('Driver:');
      expect(frame).toContain('4.6.0 NVIDIA 621.40');
      expect(frame).toContain('Core i5-12600KF');
      expect(frame).not.toContain('FPS — whole session');
    });

    it('3 opens the network card', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('3');
      await tick();
      expect(lastFrame()).toContain('TCP Disconnects:');
      expect(lastFrame()).toContain('UDP Timeouts:');
    });

    it('4 opens the devices card with roles', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      expect(lastFrame()).toContain('Wahoo KICKR B087');
      expect(lastFrame()).toContain('Power, Cadence, Controllable Trainer');
    });

    it('5 opens the worlds card with per-world stats', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write('5');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('London');
      expect(frame).toContain('Video');
      expect(frame).toContain('↑↓ chart');
      expect(frame).toContain('610 samples');
    });

    it('arrows select a world in the worlds tab and show its chart', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write('5');
      await tick();
      expect(lastFrame()).not.toContain('📍 London');
      stdin.write('\x1b[B'); // down → select London
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write('\x1b[B'); // down → Video
      await tick();
      expect(lastFrame()).toContain('📍 Video');
      expect(lastFrame()).not.toContain('📍 London');
      stdin.write('\x1b[A'); // up → back to London
      await tick();
      expect(lastFrame()).toContain('📍 London');
    });

    it('w cycles worlds inside the worlds tab', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write('5');
      await tick();
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('📍 Video');
    });

    it('esc deselects the world in the worlds tab', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write('5');
      await tick();
      stdin.write('\x1b[B');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write('\x1b');
      await tick();
      expect(lastFrame()).not.toContain('📍 London');
      expect(lastFrame()).toContain('Worlds');
    });

    it('esc returns to the summary from any section', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('2');
      await tick();
      expect(lastFrame()).toContain('Game Version:');
      stdin.write('\x1b');
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });
  });

  describe('world drill-down', () => {
    beforeEach(() => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
    });

    it('w cycles from the whole session through each world and back', async () => {
      const { stdin, lastFrame } = renderApp();
      expect(lastFrame()).toContain('FPS — whole session');
      expect(lastFrame()).not.toContain('London Avg FPS');
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      expect(lastFrame()).toContain('w next · esc back');
      // the hero tiles follow the drill-down, score and grade included
      expect(lastFrame()).toContain('London Avg FPS');
      expect(lastFrame()).toContain('London P1 FPS');
      expect(lastFrame()).toContain('London · B · Strong');
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('📍 Video');
      expect(lastFrame()).toContain('Video Avg FPS');
      expect(lastFrame()).toContain('Video · B · Strong');
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
      expect(lastFrame()).not.toContain('London Avg FPS');
    });

    it('hides the info column when drilled down (full-width chart)', async () => {
      const { stdin, lastFrame } = renderApp();
      expect(lastFrame()).toContain('Log Date/Time:');
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      expect(lastFrame()).not.toContain('Log Date/Time:');
    });

    it('escape returns to the whole-session chart', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write('\x1b');
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });

    it('w is ignored outside the summary view', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('2');
      await tick();
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('Game Version:');
      expect(lastFrame()).not.toContain('📍 London');
    });

    it('ignores world numbers when there are no worlds', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(new Map());
      const { stdin, lastFrame } = renderApp();
      stdin.write('w');
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });
  });

  it('opens without a log: the built-in picker and a placeholder box', () => {
    const { lastFrame } = renderApp({ logfile: null });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Open a Zwift log file');
    expect(frame).toContain('Log.txt');
    expect(frame).toContain('No log open — press p to open one.');
    expect(frame).toContain('1. Summary');
  });

  it('loads the picked file and remembers it as recent', async () => {
    const { stdin, lastFrame } = renderApp({ logfile: null });
    stdin.write('\r'); // enter on the first (only) choice
    await tick();
    expect(lastFrame()).toContain('20:54:03 2026-01-07');
    expect(mockMethods.parseFile).toHaveBeenCalledWith(
      join(pickDir, 'Log.txt'),
    );
    const recents = JSON.parse(readFileSync(recentFile, 'utf-8'));
    expect(recents).toEqual([join(pickDir, 'Log.txt')]);
  });

  it('p opens the picker over a loaded dashboard', async () => {
    const { stdin, lastFrame } = renderApp();
    expect(lastFrame()).not.toContain('Open a Zwift log file');
    stdin.write('p');
    await tick();
    expect(lastFrame()).toContain('Open a Zwift log file');
  });

  it('escape closes the picker when a log is loaded', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('p');
    await tick();
    expect(lastFrame()).toContain('Open a Zwift log file');
    stdin.write('\x1b');
    await tick();
    expect(lastFrame()).not.toContain('Open a Zwift log file');
  });

  it('escape dismisses the picker to the empty dashboard when no log is loaded', async () => {
    const { stdin, lastFrame } = renderApp({ logfile: null });
    stdin.write('\x1b');
    await tick();
    expect(lastFrame()).not.toContain('Open a Zwift log file');
    expect(lastFrame()).toContain('No log open — press p to open one.');
  });

  it('quits on q', async () => {
    const { stdin } = renderApp();
    stdin.write('q');
    await tick();
    expect(onExit).toHaveBeenCalled();
  });

  it('quits on q while the picker is open', async () => {
    const { stdin } = renderApp({ logfile: null });
    stdin.write('q');
    await tick();
    expect(onExit).toHaveBeenCalled();
  });

  it('does not quit on a stray escape byte', async () => {
    // real terminals can inject ESC during the raw-mode handshake
    const { stdin } = renderApp();
    stdin.write('\x1b');
    await tick();
    expect(onExit).not.toHaveBeenCalled();
    stdin.write('q');
    await tick();
    expect(onExit).toHaveBeenCalled();
  });

  it('does not fire actions for alt-combos (ESC-prefixed keys)', async () => {
    const { stdin } = renderApp();
    stdin.write('\x1bq'); // Alt+q
    await tick();
    expect(onExit).not.toHaveBeenCalled();
  });

  it('exports the report on r and shows the status', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('r');
    await tick();
    expect(onExportReport).toHaveBeenCalledWith('fake.log');
    expect(lastFrame()).toContain('✓ Report written to /logs/Log-report.html');
  });

  it('exports JSON on j and shows the status', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('j');
    await tick();
    expect(onExportJson).toHaveBeenCalledWith('fake.log');
    expect(lastFrame()).toContain('✓ JSON written to /logs/Log.json');
  });

  it('asks to open a log before exporting when none is loaded', async () => {
    const { stdin, lastFrame } = renderApp({ logfile: null });
    stdin.write('\x1b'); // dismiss the picker to the empty dashboard
    await tick();
    stdin.write('r');
    await tick();
    expect(onExportReport).not.toHaveBeenCalled();
    expect(lastFrame()).toContain('Open a log file first (p)');
  });

  it('renders placeholders when the log has no FPS entries', () => {
    (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockReturnValue({
      metadata: defaultMetadata,
      fps: [],
      routes: [],
    });
    (mockMethods.calculateFpsStats as ReturnType<typeof vi.fn>).mockReturnValue(
      {
        avg: 0,
        min: 0,
        max: 0,
        p1: 0,
        p95: 0,
        count: 0,
      },
    );
    const { lastFrame } = renderApp();
    expect(lastFrame()).toContain('No FPS entries found');
    expect(lastFrame()).toContain('no score');
  });

  it('renders the stacked layout on narrow terminals', () => {
    const { lastFrame } = renderApp({
      terminalSize: { width: 60, height: 30 },
    });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('FPS — whole session');
    expect(frame).toContain('Session');
  });

  it('renders the error state when parsing fails', () => {
    (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockImplementation(
      () => {
        throw new Error('File not found');
      },
    );
    const { lastFrame } = renderApp();
    expect(lastFrame()).toContain('Error:');
    expect(lastFrame()).toContain('File not found');
  });
});
