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
  let onExit: ReturnType<typeof vi.fn<() => void>>;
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
      parseDeviceConnectionStats: vi.fn().mockReturnValue([]),
      parseAntRxFails: vi.fn().mockReturnValue([]),
      parseAntRxFailRuns: vi.fn().mockReturnValue([]),
      parseZpDevices: vi.fn().mockReturnValue([]),
      parseAntDevices: vi.fn().mockReturnValue([]),
      parseAntFetTransferFails: vi.fn().mockReturnValue([]),
      parseAntDisconnects: vi.fn().mockReturnValue([]),
      parseBleFtmsResends: vi.fn().mockReturnValue([]),
      parseBleFtmsTrainerResets: vi.fn().mockReturnValue([]),
      parseBleUcsDisconnects: vi.fn().mockReturnValue([]),
      parseBleUnpairAll: vi.fn().mockReturnValue([]),
      parseCompanionAppConnects: vi.fn().mockReturnValue({ attempts: 0 }),
      parseUdpMetrics: vi.fn().mockReturnValue([]),
      parseNetworkEvents: vi.fn().mockReturnValue({
        udpConnectionAttempts: 0,
        ctSFailures: 0,
        curlErrors: 0,
        znetErrors: 0,
        tcpTimeouts: 0,
        connectionManagerDisconnects: [],
      }),
      parseWorldClockOffsets: vi.fn().mockReturnValue([]),
      parseLatencyTestFailures: vi.fn().mockReturnValue([]),
      parseLauncherLog: vi
        .fn()
        .mockReturnValue({ isLauncherLog: false, updateChecks: 0 }),
      parseGameData: vi.fn().mockReturnValue({ rideOnCount: 0 }),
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
        stdev: 3,
      }),
      downsampleData: vi.fn().mockImplementation((data: number[]) => data),
      calculateDurationSeconds: vi.fn().mockReturnValue(1800),
      calculateDuration: vi.fn().mockReturnValue('30m 0s'),
      timeToSeconds: vi.fn().mockImplementation((t: string) => {
        const [h, m, s] = t.split(':').map(Number);
        return h * 3600 + m * 60 + s;
      }),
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
        configFile={recentFile}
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
    ]) {
      expect(frame).toContain(label);
    }
    expect(frame).not.toContain('5. Worlds');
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

  it('caps the tips at three with a +N more line', () => {
    (mockMethods.calculateFpsStats as ReturnType<typeof vi.fn>).mockReturnValue(
      {
        avg: 55,
        min: 40,
        max: 60,
        p1: 30,
        p95: 59,
        count: 610,
        stdev: 3,
      },
    );
    (mockMethods.parseNetworkStats as ReturnType<typeof vi.fn>).mockReturnValue(
      {
        tcpDisconnects: 3,
        udpTimeouts: 3,
      },
    );
    const { lastFrame } = renderApp();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('+2 more tips');
    // the footer still fits below the capped tips
    expect(frame).toContain('q quit · 1-5 view');
  });

  it('drops the lowest-priority info cards on short terminals', () => {
    const { lastFrame } = renderApp({
      terminalSize: { width: 120, height: 20 },
    });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Tips');
    expect(frame).toContain('Session');
    expect(frame).not.toContain('Wahoo KICKR B087');
  });

  it('hides the chart with a note when the terminal leaves no room', () => {
    const { lastFrame } = renderApp({
      terminalSize: { width: 120, height: 16 },
    });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Not enough room for the chart');
    expect(frame).not.toContain('┤');
  });

  it('l persists the live preference to the config', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('l');
    await tick();
    expect(lastFrame()).toContain('● live');
    const saved = JSON.parse(readFileSync(recentFile, 'utf-8'));
    expect(saved.watch).toBe(true);
    stdin.write('l');
    await tick();
    const saved2 = JSON.parse(readFileSync(recentFile, 'utf-8'));
    expect(saved2.watch).toBe(false);
  });

  it('l toggles live mode from the dashboard', async () => {
    const { stdin, lastFrame } = renderApp();
    expect(lastFrame()).not.toContain('● live');
    stdin.write('l');
    await tick();
    expect(lastFrame()).toContain('● live');
    stdin.write('l');
    await tick();
    expect(lastFrame()).not.toContain('● live');
  });

  it('asks to open a log before enabling live mode', async () => {
    const { stdin, lastFrame } = renderApp({ logfile: null });
    stdin.write('\x1b'); // dismiss the picker
    await tick();
    stdin.write('l');
    await tick();
    expect(lastFrame()).toContain('Open a log file first (p)');
  });

  it('shows the launcher card when a launcher log is opened', async () => {
    (mockMethods.parseLauncherLog as ReturnType<typeof vi.fn>).mockReturnValue({
      isLauncherLog: true,
      launcherVersion: '1.1.18',
      updateChecks: 18,
      lastEventTime: '11:44:43',
    });
    const { stdin, lastFrame } = renderApp();
    stdin.write('2');
    await tick();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Launcher');
    expect(frame).toContain('1.1.18');
    expect(frame).toContain('18');
    expect(frame).not.toContain('Game Version:');
  });

  it('watches the log and re-parses when it changes', async () => {
    const logPath = join(pickDir, 'Live.txt');
    writeFileSync(logPath, 'content');
    const { lastFrame } = renderApp({
      logfile: logPath,
      watch: true,
      watchIntervalMs: 20,
    });
    expect(lastFrame()).toContain('● live');
    expect(mockMethods.parseFile).toHaveBeenCalledTimes(1);

    // let the first poll capture the baseline, then append
    await tick();
    await tick();
    writeFileSync(logPath, 'content with more data');
    for (let i = 0; i < 5; i++) {
      await tick();
    }

    expect(mockMethods.parseFile).toHaveBeenCalledTimes(2);
    expect(lastFrame()).toContain('updated');
  });

  it('renders the help line', () => {
    const { lastFrame } = renderApp();
    expect(lastFrame()).toContain(
      'q quit · 1-5 view · a-z world · l live · p open · r report · j JSON',
    );
  });

  describe('game card', () => {
    it('shows equipment, events, plans and ride-ons on the session tab', async () => {
      (mockMethods.parseGameData as ReturnType<typeof vi.fn>).mockReturnValue({
        bikeId: '2346116422',
        jerseyId: '3773958879',
        trainingPlan: 'FTP Builder',
        groupEvent: 'WTRL Team Time Trial - Zone35',
        groupSubgroup: 'WTRL Team Time Trial - Zone35 (FRAPPE)',
        rideOnCount: 3,
        activityName: 'Free ride on: Shisa Shakedown',
      });
      const { stdin, lastFrame } = renderApp();
      stdin.write('2');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Game');
      expect(frame).toContain('Free ride on: Shisa Shakedown');
      expect(frame).toContain(
        'WTRL Team Time Trial - Zone35 — WTRL Team Time Trial - Zone35 (FRAPPE)',
      );
      expect(frame).toContain('FTP Builder');
      expect(frame).toContain('3');
      expect(frame).toContain('Bike ID:');
      expect(frame).toContain('2346116422');
      expect(frame).toContain('Jersey ID:');
    });

    it('omits the card when the log has no game data', async () => {
      (mockMethods.parseGameData as ReturnType<typeof vi.fn>).mockReturnValue({
        rideOnCount: 0,
      });
      const { stdin, lastFrame } = renderApp();
      stdin.write('2');
      await tick();
      expect(lastFrame()).not.toContain('Bike ID:');
      expect(lastFrame()).not.toContain('Ride-ons:');
    });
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

    it('3 shows the UDP traffic time series with totals', async () => {
      (mockMethods.parseUdpMetrics as ReturnType<typeof vi.fn>).mockReturnValue(
        [
          { time: '10:00:00', stcRx: 35, rxError: 0, ctsTx: 300, txError: 0 },
          { time: '10:01:00', stcRx: 40, rxError: 0, ctsTx: 300, txError: 0 },
          { time: '10:02:00', stcRx: 30, rxError: 1, ctsTx: 300, txError: 1 },
          { time: '10:03:00', stcRx: 45, rxError: 0, ctsTx: 300, txError: 0 },
        ],
      );
      const { stdin, lastFrame } = renderApp();
      stdin.write('3');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('UDP traffic');
      expect(frame).toContain('4 intervals');
      expect(frame).toContain('150 received');
      expect(frame).toContain('1200 sent');
      expect(frame).toContain('2 errors');
    });

    it('4 shows ANT+ radio failures per channel', async () => {
      (mockMethods.parseAntRxFails as ReturnType<typeof vi.fn>).mockReturnValue(
        [
          { channel: 0, failures: 4194, lastEventTime: '21:55:02' },
          { channel: 1, failures: 12, lastEventTime: '21:54:55' },
        ],
      );
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('ANT+ radio');
      expect(frame).toContain('chan 0');
      expect(frame).toContain('⚠⚠ 4194 Rx failures');
      expect(frame).toContain('chan 1');
      expect(frame).toContain('⚠ 12 Rx failures');
    });

    it('4 opens the devices card with roles', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      expect(lastFrame()).toContain('Wahoo KICKR B087');
      expect(lastFrame()).toContain('Power, Cadence, Controllable Trainer');
    });

    it('flags flaky sensors with disconnect counts in the devices card', async () => {
      (
        mockMethods.parseDeviceConnectionStats as ReturnType<typeof vi.fn>
      ).mockReturnValue([
        {
          name: 'Wahoo KICKR B087',
          disconnects: 2,
          reconnects: 2,
          lastEventTime: '21:55:02',
        },
      ]);
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      expect(lastFrame()).toContain('⚠ 2 disconnects · 2 reconnects');
      expect(lastFrame()).toContain('last 21:55:02');
    });

    it('shows the flaky marker on the summary devices card', () => {
      (
        mockMethods.parseDeviceConnectionStats as ReturnType<typeof vi.fn>
      ).mockReturnValue([
        {
          name: 'Wahoo KICKR B087',
          disconnects: 1,
          reconnects: 1,
          lastEventTime: '21:55:02',
        },
      ]);
      const { lastFrame } = renderApp();
      expect(lastFrame()).toContain('⚠');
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

    it('lists the world chips with letters and All selected by default', () => {
      const { lastFrame } = renderApp();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('a All');
      expect(frame).toContain('b London');
      expect(frame).toContain('c Video');
    });

    it('hides the world chips when there is only one world', () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(
        new Map([
          ['London', { fps: [60], startTime: '10:00:00', endTime: '10:00:01' }],
        ]),
      );
      const { lastFrame } = renderApp();
      expect(lastFrame()).not.toContain('a All');
    });

    it('letters select a world and show its full-width chart', async () => {
      const { stdin, lastFrame } = renderApp();
      expect(lastFrame()).toContain('FPS — whole session');
      expect(lastFrame()).not.toContain('London Avg FPS');
      stdin.write('b'); // London
      await tick();
      expect(lastFrame()).toContain('📍 London');
      expect(lastFrame()).toContain('(click to return)');
      // the hero tiles follow the drill-down, score and grade included
      expect(lastFrame()).toContain('London Avg FPS');
      expect(lastFrame()).toContain('London P1 FPS');
      expect(lastFrame()).toContain('score 86 B');
      stdin.write('c'); // Video
      await tick();
      expect(lastFrame()).toContain('📍 Video');
      expect(lastFrame()).toContain('Video Avg FPS');
      expect(lastFrame()).toContain('score 86 B');
    });

    it('skips the letters claimed by commands so later worlds stay reachable', async () => {
      const eightWorlds = new Map(
        Array.from({ length: 8 }, (_, i) => [
          `World${i}`,
          {
            fps: [60],
            startTime: '10:00:00',
            endTime: '10:00:01',
          },
        ]),
      );
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(eightWorlds);
      const { stdin, lastFrame } = renderApp();
      // World 7 used to be letter 'j' (JSON export) — now it gets 'i'.
      expect(lastFrame()).toContain('i World7');
      expect(lastFrame()).not.toContain('j World7');
      stdin.write('i'); // World7
      await tick();
      expect(lastFrame()).toContain('📍 World7');
      stdin.write('j'); // still the JSON export, not a world
      await tick();
      expect(lastFrame()).toContain('📍 World7');
    });

    it('world letters work from any tab and land on the summary', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('2'); // Session tab
      await tick();
      expect(lastFrame()).toContain('Game Version:');
      stdin.write('c'); // Video — jumps to summary + drills
      await tick();
      expect(lastFrame()).toContain('📍 Video');
      expect(lastFrame()).not.toContain('Game Version:');
    });

    it('a returns to the whole session from a drill', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('b');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write('a');
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });

    it('hides the info column when drilled down (full-width chart)', async () => {
      const { stdin, lastFrame } = renderApp();
      expect(lastFrame()).toContain('Log Date/Time:');
      stdin.write('b');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      expect(lastFrame()).not.toContain('Log Date/Time:');
    });

    it('escape returns to the whole-session chart', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('b');
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write('\x1b');
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });

    it('letters do nothing when there are no worlds', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(new Map());
      const { stdin, lastFrame } = renderApp();
      stdin.write('b');
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });
  });

  it('opens without a log: the picker is a modal — nothing else renders', () => {
    const { lastFrame } = renderApp({ logfile: null });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Open a Zwift log file');
    expect(frame).toContain('Log.txt');
    expect(frame).not.toContain('1. Summary');
    expect(frame).not.toContain('No log open — press p to open one.');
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

  it('p opens the picker as a modal over a loaded dashboard', async () => {
    const { stdin, lastFrame } = renderApp();
    expect(lastFrame()).not.toContain('Open a Zwift log file');
    stdin.write('p');
    await tick();
    expect(lastFrame()).toContain('Open a Zwift log file');
    expect(lastFrame()).not.toContain('1. Summary');
  });

  it('escape closes the picker when a log is loaded', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('p');
    await tick();
    expect(lastFrame()).toContain('Open a Zwift log file');
    stdin.write('\x1b');
    await tick();
    expect(lastFrame()).not.toContain('Open a Zwift log file');
    expect(lastFrame()).toContain('1. Summary');
  });

  it('escape dismisses the picker to the empty dashboard when no log is loaded', async () => {
    const { stdin, lastFrame } = renderApp({ logfile: null });
    stdin.write('\x1b');
    await tick();
    expect(lastFrame()).not.toContain('Open a Zwift log file');
    expect(lastFrame()).toContain('No log open — press p to open one.');
    expect(lastFrame()).toContain('1. Summary');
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
        stdev: 0,
      },
    );
    const { lastFrame } = renderApp();
    expect(lastFrame()).toContain('No FPS entries found');
  });

  it('renders the stacked layout on narrow terminals', () => {
    const { lastFrame } = renderApp({
      terminalSize: { width: 60, height: 30 },
    });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('FPS — whole session');
    expect(frame).toContain('Session');
  });

  it('excludes video-world samples from the score and shows a note', () => {
    const videoFps = Array.from({ length: 10 }, () => 62);
    (mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>).mockReturnValue(
      new Map([
        [
          'London',
          { fps: [120, 120, 120], startTime: '10:00:00', endTime: '10:00:02' },
        ],
        [
          'Video',
          {
            fps: videoFps,
            startTime: '10:00:03',
            endTime: '10:00:12',
          },
        ],
      ]),
    );
    // the session entries include video-range samples with a low P1
    (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockReturnValue({
      metadata: defaultMetadata,
      fps: [
        ...fpsEntries.slice(0, 1),
        ...videoFps.map((fps) => ({
          timestamp: '10:00:04',
          fps,
          value1: 0,
          value2: 0,
          value3: 0,
        })),
      ],
      routes: [],
    });
    const { lastFrame } = renderApp();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('video cooldown samples');
  });

  describe('sessions card', () => {
    it('lists the configured directory sessions in the summary', () => {
      const sessionsDir = mkdtempSync(join(tmpdir(), 'zlp-sessions-'));
      writeFileSync(
        join(sessionsDir, 'Log (old 1).txt'),
        '[10:00:00] Log Time: 10:00:00 2026-01-07',
      );
      writeFileSync(
        join(sessionsDir, 'Log.txt'),
        '[11:00:00] Log Time: 11:00:00 2026-01-08',
      );
      writeFileSync(join(sessionsDir, 'Launcher_log.txt'), 'Launcher: x');
      const { lastFrame } = renderApp({ logsDir: sessionsDir });
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Sessions');
      expect(frame).toContain('2026-01-08 11:00:00');
      expect(frame).toContain('2026-01-07 10:00:00');
      expect(frame).not.toContain('Launcher_log');
      rmSync(sessionsDir, { recursive: true, force: true });
    });

    it('loads the highlighted session on enter from the summary', async () => {
      const sessionsDir = mkdtempSync(join(tmpdir(), 'zlp-sessions-'));
      writeFileSync(
        join(sessionsDir, 'Log (old 1).txt'),
        '[10:00:00] Log Time: 10:00:00 2026-01-07',
      );
      writeFileSync(
        join(sessionsDir, 'Log.txt'),
        '[11:00:00] Log Time: 11:00:00 2026-01-08',
      );
      const { stdin, lastFrame } = renderApp({ logsDir: sessionsDir });
      stdin.write('\x1b[A'); // up → newest first list: highlight stays top
      await tick();
      stdin.write('\r');
      await tick();
      expect(mockMethods.parseFile).toHaveBeenCalledWith(
        join(sessionsDir, 'Log.txt'),
      );
      expect(lastFrame()).toContain('FPS — whole session');
      rmSync(sessionsDir, { recursive: true, force: true });
    });

    it('marks sessions where the bike changed from the previous ride', () => {
      const sessionsDir = mkdtempSync(join(tmpdir(), 'zlp-sessions-'));
      writeFileSync(
        join(sessionsDir, 'Log (old 1).txt'),
        '[10:00:00] Log Time: 10:00:00 2026-01-07\n[10:00:00] [Garage Last Selected] Player Profile Update set Jersey: 1, set Bike: 222\n',
      );
      writeFileSync(
        join(sessionsDir, 'Log.txt'),
        '[11:00:00] Log Time: 11:00:00 2026-01-08\n[11:00:00] [Garage Last Selected] Player Profile Update set Jersey: 1, set Bike: 444\n',
      );
      const { lastFrame } = renderApp({ logsDir: sessionsDir });
      const frame = lastFrame() ?? '';
      expect(frame).toContain('new bike');
      rmSync(sessionsDir, { recursive: true, force: true });
    });

    it('omits the card when no directory is configured', () => {
      const { lastFrame } = renderApp();
      expect(lastFrame()).not.toContain('Sessions');
    });
  });

  it('hides the right cards on very narrow terminals', () => {
    const { lastFrame } = renderApp({
      terminalSize: { width: 50, height: 30 },
    });
    const frame = lastFrame() ?? '';
    expect(frame).toContain('FPS — whole session');
    expect(frame).not.toContain('Log Date/Time:');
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

  describe('ZP, ANT+ and trainer extras', () => {
    it('4 shows ZP_OVER_IP devices grouped by model', async () => {
      (mockMethods.parseZpDevices as ReturnType<typeof vi.fn>).mockReturnValue([
        { profile: 'Cadence', model: 'KICKR CORE 1A2B', deviceId: 1 },
        { profile: 'Power', model: 'KICKR CORE 1A2B', deviceId: 1 },
      ]);
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Wi-Fi / ethernet devices');
      expect(frame).toContain('KICKR CORE 1A2B');
      expect(frame).toContain('Cadence, Power');
    });

    it('4 names ANT+ rx-fail channels from the pairing data', async () => {
      (mockMethods.parseAntRxFails as ReturnType<typeof vi.fn>).mockReturnValue(
        [
          { channel: 1, failures: 42, lastEventTime: '21:55:02' },
          { channel: 2, failures: 7, lastEventTime: '21:54:55' },
        ],
      );
      (mockMethods.parseAntDevices as ReturnType<typeof vi.fn>).mockReturnValue(
        [
          {
            channel: 1,
            deviceId: 12345,
            model: 'KICKR CORE 1A2B',
            profile: 'Power',
          },
        ],
      );
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('KICKR CORE 1A2B (Power)');
      expect(frame).toContain('42 Rx failures');
      expect(frame).toContain('chan 2');
    });

    it('4 lists paired ANT+ channels when there are no rx failures', async () => {
      (mockMethods.parseAntDevices as ReturnType<typeof vi.fn>).mockReturnValue(
        [
          {
            channel: 1,
            deviceId: 12345,
            model: 'KICKR CORE 1A2B',
            profile: 'Power',
          },
        ],
      );
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('ANT+ channels');
      expect(frame).toContain('KICKR CORE 1A2B');
      expect(frame).toContain('chan 1');
    });

    it('4 shows trainer and controller events', async () => {
      (
        mockMethods.parseBleFtmsTrainerResets as ReturnType<typeof vi.fn>
      ).mockReturnValue([{ time: '12:00:00' }]);
      (
        mockMethods.parseBleFtmsResends as ReturnType<typeof vi.fn>
      ).mockReturnValue([{ time: '12:01:00' }, { time: '12:02:00' }]);
      (
        mockMethods.parseAntFetTransferFails as ReturnType<typeof vi.fn>
      ).mockReturnValue([{ time: '12:03:00' }]);
      (
        mockMethods.parseAntDisconnects as ReturnType<typeof vi.fn>
      ).mockReturnValue([{ time: '12:04:00' }, { time: '12:05:00' }]);
      (
        mockMethods.parseBleUcsDisconnects as ReturnType<typeof vi.fn>
      ).mockReturnValue([{ time: '12:06:00' }]);
      (
        mockMethods.parseBleUnpairAll as ReturnType<typeof vi.fn>
      ).mockReturnValue([{ time: '12:07:00' }]);
      (
        mockMethods.parseCompanionAppConnects as ReturnType<typeof vi.fn>
      ).mockReturnValue({ attempts: 2, lastEventTime: '12:08:00' });
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Trainer / controller events');
      expect(frame).toContain('1 FTMS trainer reset');
      expect(frame).toContain('2 FTMS resends');
      expect(frame).toContain('1 missed resistance change (ANT+ FE-C)');
      expect(frame).toContain('2 ANT+ re-pair events');
      expect(frame).toContain('1 UCS disconnect');
      expect(frame).toContain('1 unpair-all event');
      expect(frame).toContain('Companion app connected 2 times');
    });
  });

  describe('network extras', () => {
    it('3 shows connection, error, and latency events', async () => {
      (
        mockMethods.parseNetworkEvents as ReturnType<typeof vi.fn>
      ).mockReturnValue({
        udpConnectionAttempts: 5,
        ctSFailures: 2,
        curlErrors: 1,
        znetErrors: 2,
        connectionManagerDisconnects: [
          { seconds: 12, time: '12:00:00' },
          { seconds: 3, time: '12:05:00' },
        ],
      });
      (
        mockMethods.parseLatencyTestFailures as ReturnType<typeof vi.fn>
      ).mockReturnValue([{ time: '12:10:00', min: 1, avg: 2, max: 3, n: 4 }]);
      (
        mockMethods.parseWorldClockOffsets as ReturnType<typeof vi.fn>
      ).mockReturnValue([
        { time: '12:00:00', from: '+5ms', to: '-3ms', offsetMs: 3 },
        { time: '12:01:00', from: '-3ms', to: '+1ms', offsetMs: 1 },
      ]);
      const { stdin, lastFrame } = renderApp();
      stdin.write('3');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('UDP Connections:');
      expect(frame).toContain('5');
      expect(frame).toContain('UDP Send Failures:');
      expect(frame).toContain('2');
      expect(frame).toContain('TCP Errors:');
      expect(frame).toContain('3');
      expect(frame).toContain('Server Drops:');
      expect(frame).toContain('2 · longest 12s');
      expect(frame).toContain('1 latency threshold test failed');
      expect(frame).toContain('2 clock offset updates · worst 3ms');
    });

    it('3 hides the extras when there are none', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('3');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('TCP Disconnects:');
      expect(frame).not.toContain('UDP Connections:');
      expect(frame).not.toContain('latency threshold test');
      expect(frame).not.toContain('clock offset');
    });
  });

  it('2 shows the video capture row when recording was enabled', async () => {
    (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockReturnValue({
      metadata: { ...defaultMetadata, videoCapture: true },
      fps: fpsEntries,
      routes: [],
    });
    const { stdin, lastFrame } = renderApp();
    stdin.write('2');
    await tick();
    expect(lastFrame()).toContain('Video Capture:');
    expect(lastFrame()).toContain('enabled');
  });
  describe('diagnostics tab', () => {
    it('shows the tab in the nav strip', () => {
      const { lastFrame } = renderApp();
      expect(lastFrame()).toContain('5. Diagnostics');
    });

    it('5 opens the full tip list, uncapped', async () => {
      // Six tips: stutter + UDP + TCP + three config suggestions — the
      // summary column caps at three, so the tab must show the rest.
      (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockReturnValue({
        metadata: { ...defaultMetadata, shadowResolution: '4096x4096' },
        fps: fpsEntries,
        routes: [],
      });
      (
        mockMethods.calculateFpsStats as ReturnType<typeof vi.fn>
      ).mockReturnValue({
        avg: 45,
        min: 20,
        max: 60,
        p1: 20,
        p95: 59,
        count: 610,
      });
      (
        mockMethods.parseNetworkStats as ReturnType<typeof vi.fn>
      ).mockReturnValue({ tcpDisconnects: 3, udpTimeouts: 3 });
      const { stdin, lastFrame } = renderApp();
      // The summary column caps the list at three.
      expect(lastFrame()).toContain('+3 more tips');
      stdin.write('5');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Performance Score:');
      // Tips past the summary's three-tip cap are all visible here.
      expect(frame).toContain('dropping to high');
      expect(frame).toContain('4096');
      expect(frame).toContain('1440p');
      expect(frame).toContain('Frequent stutters');
      expect(frame).toContain('UDP timeouts');
      expect(frame).toContain('TCP disconnects');
      // No cap line, and no summary chart on a tab view.
      expect(frame).not.toContain('more tips in the full report');
      expect(frame).not.toContain('FPS — whole session');
    });

    it('5 shows a placeholder when there is no diagnosis', async () => {
      (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockReturnValue({
        metadata: defaultMetadata,
        fps: [],
        routes: [],
      });
      (
        mockMethods.calculateFpsStats as ReturnType<typeof vi.fn>
      ).mockReturnValue({
        avg: 0,
        min: 0,
        max: 0,
        p1: 0,
        p95: 0,
        count: 0,
      });
      const { stdin, lastFrame } = renderApp();
      stdin.write('5');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Diagnostics');
      expect(frame).toContain('No diagnosis');
      expect(frame).not.toContain('Performance Score:');
    });
  });

  describe('mouse interaction', () => {
    // SGR mouse press, 1-based: ESC[<button;x;yM
    const click = (x: number, y: number) => `\x1b[<0;${x};${y}M`;

    it('clicks a tab label on the nav strip to switch tabs', async () => {
      const { stdin, lastFrame } = renderApp();
      // Nav row is 1; "2. Session" spans columns 12-21 (1-based 13-22).
      stdin.write(click(16, 2));
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Game Version:');
      expect(frame).not.toContain('FPS — whole session');
    });

    it('clicks a world chip to drill into that world', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      // "b London" spans columns 81-89 on the nav row (1-based 82-90).
      stdin.write(click(86, 2));
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('📍 London');
      expect(frame).toContain('(click to return)');
    });

    it('clicks the All chip to return to the whole session', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write(click(86, 2)); // b London
      await tick();
      expect(lastFrame()).toContain('📍 London');
      // "a All" spans columns 74-79 (1-based 75-80).
      stdin.write(click(77, 2));
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });

    it('ignores clicks that land on empty nav space', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write(click(100, 2));
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });

    it('opens a log by clicking its row in the picker', async () => {
      const { stdin, lastFrame } = renderApp({ logfile: null });
      const frame = lastFrame() ?? '';
      expect(frame).toContain('Open a Zwift log file');
      // Picker box starts at row 3; border + title + dir + query + s-hint
      // put the first choice row at 8 (1-based y=9).
      stdin.write(click(2, 9));
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });

    it('toggles out of a drill by clicking the same world chip again', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write(click(86, 2)); // b London
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write(click(86, 2)); // b London again — toggle out
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
      expect(lastFrame()).not.toContain('📍 London');
    });

    it('returns to the whole session by clicking the drilled chart title', async () => {
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write(click(86, 2)); // b London
      await tick();
      expect(lastFrame()).toContain('📍 London');
      // Title row: nav (1) + hero tiles (4 rows) + chart border (1) = 7
      // (1-based 8).
      stdin.write(click(3, 8));
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
      expect(lastFrame()).not.toContain('📍 London');
    });

    it('lands clicks on the last character of a tab label', async () => {
      const { stdin, lastFrame } = renderApp();
      // "5. Diagnostics" spans 0-based 49-62 after the padding offset —
      // the final "s" sits at column 62 (1-based 63).
      stdin.write(click(63, 2));
      await tick();
      expect(lastFrame()).toContain('Performance Score:');
    });

    it('drills, switches worlds, and returns with ESC split delivery', async () => {
      // Real ptys can deliver the ESC byte of an SGR sequence separately
      // from the rest — the click must still land, and the stray escape
      // event must not wedge the drill state.
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
      const { stdin, lastFrame } = renderApp();
      stdin.write('\x1b');
      await tick();
      stdin.write('[<0;86;2M'); // b London, press arriving separately
      await tick();
      expect(lastFrame()).toContain('📍 London');
      stdin.write('\x1b');
      await tick();
      stdin.write('[<0;96;2M'); // c Video
      await tick();
      expect(lastFrame()).toContain('📍 Video');
      stdin.write('\x1b');
      await tick();
      stdin.write('[<0;77;2M'); // a All
      await tick();
      expect(lastFrame()).toContain('FPS — whole session');
    });
  });
});
