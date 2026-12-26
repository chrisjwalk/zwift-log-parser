import React from 'react';
import { render } from 'ink-testing-library';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LogPicker } from './LogPicker.js';

describe('LogPicker', () => {
  let dir: string;
  let onPick: ReturnType<typeof vi.fn<(logfile: string) => void>>;
  let onCancel: ReturnType<typeof vi.fn<() => void>>;
  let onQuit: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zlp-picker-'));
    writeFileSync(join(dir, 'Log.txt'), 'content');
    writeFileSync(join(dir, 'Log (old 1).txt'), 'content');
    utimesSync(
      join(dir, 'Log.txt'),
      new Date('2026-01-10T18:14:38'),
      new Date('2026-01-10T18:14:38'),
    );
    utimesSync(
      join(dir, 'Log (old 1).txt'),
      new Date('2026-01-08T21:09:07'),
      new Date('2026-01-08T21:09:07'),
    );
    onPick = vi.fn();
    onCancel = vi.fn();
    onQuit = vi.fn();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const renderPicker = (
    overrides: Partial<Parameters<typeof LogPicker>[0]> = {},
  ) =>
    render(
      <LogPicker
        startDir={dir}
        onPick={onPick}
        onCancel={onCancel}
        onQuit={onQuit}
        {...overrides}
      />,
    );

  const tick = (): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

  it('lists the directory files newest first with dates and sizes', () => {
    const { lastFrame } = renderPicker();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Open a Zwift log file');
    expect(frame).toContain('📄 Log.txt');
    expect(frame).toContain('📄 Log (old 1).txt');
    expect(frame).toContain('2026-01-10 18:14');
    expect(frame.indexOf('Log.txt')).toBeLessThan(
      frame.indexOf('Log (old 1).txt'),
    );
  });

  it('pins recent logs from other directories', () => {
    const { lastFrame } = renderPicker({
      recentLogs: [join(dir, '..', 'other', 'session.log')],
    });
    expect(lastFrame()).toContain('session.log');
    expect(lastFrame()).toContain('recent');
  });

  it('filters as the user types', async () => {
    const { stdin, lastFrame } = renderPicker();
    stdin.write('o');
    await tick();
    stdin.write('l');
    await tick();
    stdin.write('d');
    await tick();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Log (old 1).txt');
    expect(frame).not.toContain('📄 Log.txt');
  });

  it('opens the highlighted choice on enter', async () => {
    const { stdin } = renderPicker();
    stdin.write('\r');
    await tick();
    expect(onPick).toHaveBeenCalledWith(join(dir, 'Log.txt'));
  });

  it('moves the selection with arrows', async () => {
    const { stdin, lastFrame } = renderPicker();
    stdin.write('\x1b[B'); // down
    await tick();
    expect(lastFrame()).toContain('▶ 📄 Log (old 1).txt');
    stdin.write('\x1b[A'); // up
    await tick();
    expect(lastFrame()).toContain('▶ 📄 Log.txt');
    stdin.write('\r');
    await tick();
    expect(onPick).toHaveBeenCalledWith(join(dir, 'Log.txt'));
  });

  it('navigates into a subdirectory and back up with the parent entry', async () => {
    const sub = join(dir, 'logs');
    mkdirSync(sub);
    writeFileSync(join(sub, 'Other.txt'), 'content');
    const { stdin, lastFrame } = renderPicker();
    expect(lastFrame()).toContain('📁 logs');
    stdin.write('\r'); // first choice is the subdirectory
    await tick();
    const subFrame = lastFrame() ?? '';
    expect(subFrame).toContain(sub);
    expect(subFrame).toContain('Other.txt');
    expect(onPick).not.toHaveBeenCalled();
    // down to the parent entry and enter
    stdin.write('\x1b[B');
    await tick();
    stdin.write('\r');
    await tick();
    const backFrame = lastFrame() ?? '';
    expect(backFrame).toContain('📄 Log.txt');
  });

  it('opens a typed path when nothing matches it', async () => {
    const { stdin } = renderPicker();
    for (const char of '/tmp/custom.log') {
      stdin.write(char);
      await tick();
    }
    stdin.write('\r');
    await tick();
    expect(onPick).toHaveBeenCalledWith('/tmp/custom.log');
  });

  it('sets the default directory on s', async () => {
    const onSetDefaultDir = vi.fn();
    const { stdin } = renderPicker({ onSetDefaultDir });
    stdin.write('s');
    await tick();
    expect(onSetDefaultDir).toHaveBeenCalledWith(dir);
  });

  it('cancels on escape', async () => {
    const { stdin } = renderPicker();
    stdin.write('\x1b');
    await tick();
    expect(onCancel).toHaveBeenCalled();
  });

  it('quits on q', async () => {
    const { stdin } = renderPicker();
    stdin.write('q');
    await tick();
    expect(onQuit).toHaveBeenCalled();
  });

  describe('scrolling', () => {
    const MANY = 30;

    beforeEach(() => {
      for (let i = 0; i < MANY; i += 1) {
        const name = `Log (${String(i).padStart(2, '0')}).txt`;
        writeFileSync(join(dir, name), 'content');
        utimesSync(
          join(dir, name),
          new Date(Date.UTC(2026, 0, 1, 0, i)),
          new Date(Date.UTC(2026, 0, 1, 0, i)),
        );
      }
    });

    const press = async (
      stdin: ReturnType<typeof render>['stdin'],
      seq: string,
    ) => {
      stdin.write(seq);
      await tick();
    };

    it('reaches files beyond the first window by scrolling down', async () => {
      const { stdin, lastFrame } = renderPicker();
      // The oldest log is unreachable without scrolling (33 choices,
      // 15 visible rows): the window starts on the newest files.
      expect(lastFrame()).not.toContain('Log (00).txt');
      expect(lastFrame()).toContain('more — keep scrolling');
      for (let i = 0; i < MANY + 1; i += 1) {
        await press(stdin, '\x1b[B'); // down
      }
      const frame = lastFrame() ?? '';
      expect(frame).toContain('▶ 📄 Log (00).txt');
      // only the parent-directory entry remains below the window
      expect(frame).toContain('+1 more');
    });

    it('jumps a window with PageDown and back with PageUp', async () => {
      const { stdin, lastFrame } = renderPicker();
      await press(stdin, '\x1b[6~'); // PageDown
      const afterPageDown = lastFrame() ?? '';
      expect(afterPageDown).toContain('▶ 📄 Log (16).txt');
      await press(stdin, '\x1b[5~'); // PageUp
      const afterPageUp = lastFrame() ?? '';
      expect(afterPageUp).toContain('▶ 📄 Log.txt');
    });

    it('jumps to the first and last choice with Home and End', async () => {
      const { stdin, lastFrame } = renderPicker();
      await press(stdin, '\x1b[F'); // End
      expect(lastFrame()).toContain('▶ 📁 .. (parent directory)');
      await press(stdin, '\x1b[H'); // Home
      expect(lastFrame()).toContain('▶ 📄 Log.txt');
    });

    it('keeps the selection in view while scrolling', async () => {
      const { stdin, lastFrame } = renderPicker();
      for (let i = 0; i < 20; i += 1) {
        await press(stdin, '\x1b[B');
      }
      const frame = lastFrame() ?? '';
      // The highlighted row is inside the rendered window: its ▶ marker
      // appears exactly once, at the bottom row of the scrolled window.
      expect(frame.split('▶').length - 1).toBe(1);
      expect(frame).toContain('▶ 📄 Log (11).txt');
      expect(frame).toContain('Log (25).txt');
    });

    it('resets the scroll window when the query changes', async () => {
      const { stdin, lastFrame } = renderPicker();
      for (let i = 0; i < 20; i += 1) {
        await press(stdin, '\x1b[B');
      }
      expect(lastFrame()).toContain('Log (11).txt');
      stdin.write('1');
      await tick();
      const frame = lastFrame() ?? '';
      expect(frame).toContain('▶ 📄 Log (old 1).txt');
      expect(frame).not.toContain('Log (00).txt');
    });
  });
});
