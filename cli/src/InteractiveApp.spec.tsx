import React from 'react';
import { render } from 'ink-testing-library';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ZwiftLogParser } from '@zwift-log-parser/core';
import { InteractiveApp, type TuiExitReason } from './InteractiveApp.js';

const defaultMetadata = { gameVersion: '1.0.0', device: 'PC' };
const fpsEntries = [
  { timestamp: '10:00:00', fps: 60, value1: 0, value2: 0, value3: 0 },
  { timestamp: '10:01:00', fps: 61, value1: 0, value2: 0, value3: 0 },
];
const allOptions = { fps: true, routes: false, metadata: true };

describe('InteractiveApp', () => {
  let mockMethods: ZwiftLogParser;
  let parserFactory: () => ZwiftLogParser;
  let onExit: ReturnType<typeof vi.fn<(reason: TuiExitReason) => void>>;
  let onExportReport: ReturnType<typeof vi.fn<(logfile: string) => string>>;
  let onExportJson: ReturnType<typeof vi.fn<(logfile: string) => string>>;

  beforeEach(() => {
    mockMethods = {
      parseFile: vi.fn().mockReturnValue({
        metadata: defaultMetadata,
        fps: fpsEntries,
        routes: [],
      }),
      readFile: vi.fn().mockReturnValue('raw log content'),
      parseWorlds: vi.fn().mockReturnValue([]),
      parseFpsPerWorld: vi.fn().mockReturnValue(
        new Map([
          [
            'Watopia',
            {
              fps: Array.from({ length: 20 }, (_, i) => 60 + (i % 3)),
              startTime: '10:00:00',
              endTime: '10:00:19',
            },
          ],
        ]),
      ),
      parseDevices: vi.fn().mockReturnValue([]),
      parseNetworkStats: vi.fn().mockReturnValue({
        tcpDisconnects: 0,
        udpTimeouts: 0,
      }),
      calculateFpsStats: vi.fn().mockReturnValue({
        avg: 60,
        min: 55,
        max: 65,
        p1: 55,
        p95: 65,
        count: 20,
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
  });

  const renderApp = (options = allOptions) =>
    render(
      <InteractiveApp
        logfile="fake.log"
        options={options}
        version="1.2.3"
        parserFactory={parserFactory}
        onExit={onExit}
        onExportReport={onExportReport}
        onExportJson={onExportJson}
      />,
    );

  const focusedOn = (frame: string | undefined, title: string): boolean =>
    (frame ?? '').includes(`│   ${title}`);

  // Ink flushes re-renders on its own scheduler — give it real time
  const tick = (): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

  it('renders the banner, panels, and help line without exiting', () => {
    const { lastFrame } = renderApp();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Zwift Log Parser v1.2.3');
    expect(frame).toContain('Session Information');
    expect(frame).toContain('arrows: move panels');
    expect(onExit).not.toHaveBeenCalled();
  });

  it('quits on q', async () => {
    const { stdin } = renderApp();
    stdin.write('q');
    await tick();
    expect(onExit).toHaveBeenCalledWith('quit');
  });

  it('quits on escape', async () => {
    const { stdin } = renderApp();
    stdin.write('\x1b');
    await tick();
    expect(onExit).toHaveBeenCalledWith('quit');
  });

  it('requests a re-pick on p', async () => {
    const { stdin } = renderApp();
    stdin.write('p');
    await tick();
    expect(onExit).toHaveBeenCalledWith('repick');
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

  it('jumps to the fps panel with a number key and scrolls its charts', async () => {
    const { stdin, lastFrame } = renderApp();
    // panels: metadata, diagnostics, fps → 3 focuses the fps panel
    expect(lastFrame()).toContain('8 more rows · ↓ to scroll');
    stdin.write('3');
    await tick();
    // the focus border now wraps the FPS panel (its title sits inside it)
    expect(lastFrame()).toContain('│   FPS Analysis');
    // scroll to the bottom — the "more rows" indicator disappears. Extra
    // presses absorb Ink's render lag on the first inputs.
    for (let i = 0; i < 16; i++) {
      stdin.write('\x1b[B');
      await tick();
    }
    expect(lastFrame()).not.toContain('more rows');
  });

  it('arrow down moves panel focus instead of scrolling when fps is not focused', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('\x1b[B');
    await tick();
    // focus moved off metadata; fps not focused → chart still clipped at top
    expect(lastFrame()).toContain('8 more rows · ↓ to scroll');
    expect(focusedOn(lastFrame(), 'Diagnostics')).toBe(true);
  });

  it('left and right arrows move focus between panels', async () => {
    const { stdin, lastFrame } = renderApp();
    expect(focusedOn(lastFrame(), 'Session Information')).toBe(true);
    stdin.write('\x1b[C'); // right → diagnostics
    await tick();
    expect(focusedOn(lastFrame(), 'Diagnostics')).toBe(true);
    stdin.write('\x1b[D'); // left → back to metadata
    await tick();
    expect(focusedOn(lastFrame(), 'Session Information')).toBe(true);
  });

  it('tab moves to the next panel and shift-tab wraps backwards', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('\t');
    await tick();
    expect(focusedOn(lastFrame(), 'Diagnostics')).toBe(true);
    stdin.write('\x1b[Z'); // shift-tab → back
    await tick();
    expect(focusedOn(lastFrame(), 'Session Information')).toBe(true);
    stdin.write('\x1b[Z'); // wraps to the last panel (fps)
    await tick();
    expect(focusedOn(lastFrame(), 'FPS Analysis')).toBe(true);
  });

  it('up arrow wraps focus backwards off the first panel', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('\x1b[A');
    await tick();
    expect(focusedOn(lastFrame(), 'FPS Analysis')).toBe(true);
  });

  it('up arrow scrolls the chart back when the fps panel is focused', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('3');
    await tick();
    stdin.write('\x1b[B');
    await tick();
    stdin.write('\x1b[B');
    await tick();
    expect(lastFrame()).toContain('6 more rows · ↓ to scroll');
    stdin.write('\x1b[A');
    await tick();
    expect(lastFrame()).toContain('7 more rows · ↓ to scroll');
  });

  it('ignores digits beyond the panel count', async () => {
    const { stdin, lastFrame } = renderApp();
    stdin.write('9');
    await tick();
    expect(focusedOn(lastFrame(), 'Session Information')).toBe(true);
  });

  it('renders the devices panel when devices are present', () => {
    (mockMethods.parseDevices as ReturnType<typeof vi.fn>).mockReturnValue([
      { name: 'Wahoo KICKR B087', roles: ['Power'] },
    ]);
    const { lastFrame } = renderApp();
    expect(lastFrame()).toContain('Devices');
    expect(lastFrame()).toContain('Wahoo KICKR B087');
  });

  it('renders the worlds panel when routes are on and worlds exist', () => {
    (mockMethods.parseWorlds as ReturnType<typeof vi.fn>).mockReturnValue([
      { name: 'Watopia', activities: [{ name: 'Figure 8' }] },
    ]);
    const { lastFrame } = renderApp({ ...allOptions, routes: true });
    expect(lastFrame()).toContain('Worlds');
  });

  it('shows the no-data note when routes are on but nothing was found', () => {
    (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockReturnValue({
      metadata: defaultMetadata,
      fps: fpsEntries,
      routes: [],
    });
    const { lastFrame } = renderApp({ ...allOptions, routes: true });
    expect(lastFrame()).toContain('No route/world data found');
  });

  it('omits the diagnostics panel when the log has no FPS entries', () => {
    (mockMethods.parseFile as ReturnType<typeof vi.fn>).mockReturnValue({
      metadata: defaultMetadata,
      fps: [],
      routes: [],
    });
    const { lastFrame } = renderApp();
    expect(lastFrame()).not.toContain('Diagnostics');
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
