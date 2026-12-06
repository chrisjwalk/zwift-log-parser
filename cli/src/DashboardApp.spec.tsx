import React from 'react';
import { render } from 'ink-testing-library';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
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
      parseDeviceConnectionStats: vi.fn().mockReturnValue([]),
      parseAntRxFails: vi.fn().mockReturnValue([]),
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
      '4. Network',
      '5. Devices',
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

    it('4 opens the network card', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      expect(lastFrame()).toContain('TCP Disconnects:');
      expect(lastFrame()).toContain('UDP Timeouts:');
    });

    it('4 shows the UDP traffic time series with totals', async () => {
      (mockMethods.parseUdpMetrics as ReturnType<typeof vi.fn>).mockReturnValue(
        [
          { time: '10:00:00', stcRx: 35, rxError: 0, ctsTx: 300, txError: 0 },
          { time: '10:01:00', stcRx: 40, rxError: 0, ctsTx: 300, txError: 0 },
          { time: '10:02:00', stcRx: 30, rxError: 1, ctsTx: 300, txError: 1 },
          { time: '10:03:00', stcRx: 45, rxError: 0, ctsTx: 300, txError: 0 },
        ],
      );
      const { stdin, lastFrame } = renderApp();
      stdin.write('4');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('UDP traffic');
      expect(frame).toContain('4 intervals');
      expect(frame).toContain('150 received');
      expect(frame).toContain('1200 sent');
      expect(frame).toContain('2 errors');
    });

    it('5 shows ANT+ radio failures per channel', async () => {
      (mockMethods.parseAntRxFails as ReturnType<typeof vi.fn>).mockReturnValue(
        [
          { channel: 0, failures: 4194, lastEventTime: '21:55:02' },
          { channel: 1, failures: 12, lastEventTime: '21:54:55' },
        ],
      );
      const { stdin, lastFrame } = renderApp();
      stdin.write('5');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('ANT+ radio');
      expect(frame).toContain('chan 0');
      expect(frame).toContain('⚠⚠ 4194 Rx failures');
      expect(frame).toContain('chan 1');
      expect(frame).toContain('⚠ 12 Rx failures');
    });

    it('5 opens the devices card with roles', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('5');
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
      stdin.write('5');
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

  describe('performance card', () => {
    let actsDir: string;

    beforeEach(() => {
      actsDir = mkdtempSync(join(tmpdir(), 'zlp-acts-'));
    });

    afterEach(() => {
      rmSync(actsDir, { recursive: true, force: true });
    });

    it('shows fit stats in the summary when a matching activity exists', async () => {
      // the fake log's Log Time is 20:54:03 2026-01-07
      copyFileSync(
        join(__dirname, '__fixtures__', 'synthetic.fit'),
        join(actsDir, '2026-01-07-20-54-03.fit'),
      );
      const { lastFrame } = renderApp({ activitiesDir: actsDir });
      // the fit parse is async — poll until the card lands (bounded)
      let frame = '';
      for (let i = 0; i < 20 && !frame.includes('Performance'); i++) {
        await tick();
        frame = lastFrame() ?? '';
      }
      expect(frame).toContain('Performance');
      expect(frame).toContain('Distance:');
      expect(frame).toContain('Power:');
      expect(frame).toContain('Heart Rate:');
    });

    it('3 opens the activities tab with the list and charts', async () => {
      copyFileSync(
        join(__dirname, '__fixtures__', 'synthetic.fit'),
        join(actsDir, '2026-01-07-20-54-03.fit'),
      );
      const { stdin, lastFrame } = renderApp({ activitiesDir: actsDir });
      stdin.write('3');
      let frame = '';
      for (let i = 0; i < 20 && !frame.includes('Activity'); i++) {
        await tick();
        frame = lastFrame() ?? '';
      }
      expect(frame).toContain('Activities');
      expect(frame).toContain('2026-01-07-20-54-03');
      expect(frame).toContain('Power (W)');
      expect(frame).toContain('Heart rate (bpm)');
      expect(frame).toContain('Cadence (rpm)');
      expect(frame).toContain('Speed (m/s)');
      expect(frame).not.toContain('FPS — whole session');
    });

    it('caps the list at ten with a +N more line', async () => {
      for (let i = 0; i < 12; i++) {
        copyFileSync(
          join(__dirname, '__fixtures__', 'synthetic.fit'),
          join(
            actsDir,
            `2026-01-07-20-${String(50 + i).padStart(2, '0')}-00.fit`,
          ),
        );
      }
      const { stdin, lastFrame } = renderApp({ activitiesDir: actsDir });
      stdin.write('3');
      let frame = '';
      for (let i = 0; i < 40 && !frame.includes('+2 older activities'); i++) {
        await tick();
        frame = lastFrame() ?? '';
      }
      expect(frame).toContain('+2 older activities');
      // ten visible rows (the list), each with the synthetic session stats
      expect(frame.split('avg 120 W').length - 1).toBe(10);
    });

    it('shows the merged entry when several files chunk the ride', async () => {
      copyFileSync(
        join(__dirname, '__fixtures__', 'synthetic.fit'),
        join(actsDir, '2026-01-07-20-54-03.fit'),
      );
      copyFileSync(
        join(__dirname, '__fixtures__', 'synthetic.fit'),
        join(actsDir, '2026-01-07-20-59-03.fit'),
      );
      const { stdin, lastFrame } = renderApp({ activitiesDir: actsDir });
      stdin.write('3');
      let frame = '';
      for (let i = 0; i < 20 && !frame.includes('merged'); i++) {
        await tick();
        frame = lastFrame() ?? '';
      }
      expect(frame).toContain('This ride — merged');
      expect(frame).toContain('2 samples from 2 files');
      expect(frame).toContain('FPS — from the log');
    });

    it('omits the card without a matching activity', async () => {
      const { stdin, lastFrame } = renderApp();
      stdin.write('2');
      await tick();
      expect(lastFrame()).not.toContain('Performance — .fit activity');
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
      expect(lastFrame()).toContain('esc back');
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

  describe('world performance strip', () => {
    let actsDir: string;

    // a fit whose records fall inside London's window (10:00-11:05 on
    // 2026-01-07) — FIT-epoch u32 timestamps
    const worldFit = (): Uint8Array => {
      const chunks: Uint8Array[] = [];
      const header = new Uint8Array(14);
      header[0] = 14;
      header[1] = 0x20;
      header[8] = 0x2e;
      header[9] = 0x46;
      header[10] = 0x49;
      header[11] = 0x54;
      chunks.push(header);
      const def = (
        local: number,
        globalNum: number,
        fields: Array<[number, number, number]>,
      ) => {
        const b = new Uint8Array(7 + fields.length * 3);
        b[0] = 0x60 | local;
        b[1] = 0;
        b[2] = 0;
        b[3] = globalNum & 0xff;
        b[4] = (globalNum >> 8) & 0xff;
        b[5] = fields.length;
        fields.forEach(([num, size, baseType], i) => {
          b[6 + i * 3] = num;
          b[7 + i * 3] = size;
          b[8 + i * 3] = baseType;
        });
        b[6 + fields.length * 3] = 0;
        chunks.push(b);
      };
      const data = (local: number, values: Array<[number, number]>) => {
        const b = new Uint8Array(
          1 + values.reduce((s, [, size]) => s + size, 0),
        );
        let i = 0;
        b[i++] = local;
        for (const [v, size] of values) {
          for (let byte = 0; byte < size; byte++)
            b[i++] = (v >> (byte * 8)) & 0xff;
        }
        return b;
      };
      def(0, 0, [
        [0, 1, 0x00],
        [1, 2, 0x84],
        [2, 2, 0x84],
        [3, 4, 0x0c],
      ]);
      chunks.push(
        data(0, [
          [4, 1],
          [255, 2],
          [1, 2],
          [0, 4],
        ]),
      );
      def(1, 20, [
        [253, 4, 0x86],
        [3, 1, 0x02],
        [7, 2, 0x84],
        [6, 2, 0x84],
      ]);
      // local 10:05 and 10:06 on 2026-01-07 — same clock the world window
      // uses, so the spec is timezone-proof
      const fitSeconds = (localMs: number) =>
        Math.round(localMs / 1000) - 631065600;
      chunks.push(
        data(1, [
          [fitSeconds(new Date(2026, 0, 7, 10, 5, 0).getTime()), 4],
          [150, 1],
          [200, 2],
          [9720, 2],
        ]),
      );
      chunks.push(
        data(1, [
          [fitSeconds(new Date(2026, 0, 7, 10, 6, 0).getTime()), 4],
          [152, 1],
          [220, 2],
          [9860, 2],
        ]),
      );
      const body = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
      let off = 0;
      for (const c of chunks) {
        body.set(c, off);
        off += c.length;
      }
      body[4] = (body.length - 14) & 0xff;
      body[5] = ((body.length - 14) >> 8) & 0xff;
      body[6] = ((body.length - 14) >> 16) & 0xff;
      body[7] = ((body.length - 14) >> 24) & 0xff;
      return body;
    };

    beforeEach(() => {
      actsDir = mkdtempSync(join(tmpdir(), 'zlp-acts-'));
      writeFileSync(join(actsDir, '2026-01-07-20-54-03.fit'), worldFit());
      (
        mockMethods.parseFpsPerWorld as ReturnType<typeof vi.fn>
      ).mockReturnValue(twoWorlds);
    });

    afterEach(() => {
      rmSync(actsDir, { recursive: true, force: true });
    });

    it('shows power and heart rate charts for the drilled world', async () => {
      const { stdin, lastFrame } = renderApp({ activitiesDir: actsDir });
      stdin.write('b'); // London
      let frame = '';
      for (let i = 0; i < 40 && !frame.includes('Power (W) — London'); i++) {
        await tick();
        frame = lastFrame() ?? '';
      }
      expect(frame).toContain('📍 London');
      expect(frame).toContain('Power (W) — London');
      expect(frame).toContain('Heart rate (bpm) — London');
    });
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
});
