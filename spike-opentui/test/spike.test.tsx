// Patch the OutputBusy frame-read race before anything renders (also wired
// via --preload in the spike's test script; the import keeps plain `bun
// test` from the repo root race-free too).
import './preload';
import { describe, expect, it } from 'bun:test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { testRender } from '@opentui/react/test-utils';
import type { TestRendererSetup } from '@opentui/core/testing';
import { SpikeApp, type SpikeAppProps } from '../src/app';

// The Ink dashboard's mouse tests hardcode column positions ("click(86, 2)")
// because the app computes hit spans by hand. Here the renderer does the
// hit-testing, so tests locate a label in the actual frame and click its
// first cell — coordinates are a consequence of layout, not a mirror of
// duplicated span math.

const WORLDS: Array<[string, number[]]> = [
  ['London', [30, 31, 29]],
  ['Video', [58, 60, 59]],
];

const FPS = { avg: 42.5, min: 10, max: 90, p1: 38, p95: 72, count: 100 };

const TIPS: SpikeAppProps['tips'] = [
  {
    icon: '⚠',
    text: 'UDP timeouts above 5% — check your Wi-Fi channel',
    severity: 'warning',
  },
  {
    icon: 'ℹ',
    text: 'FPS p1 above 45 — no stutter detected',
    severity: 'info',
  },
];

function makeLogsDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'opentui-spike-'));
  fs.writeFileSync(path.join(dir, 'ride_a.log'), 'log');
  fs.writeFileSync(path.join(dir, 'ride_b.log'), 'log');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'log');
  return dir;
}

async function mount(props: Partial<SpikeAppProps> = {}) {
  const events: { picked?: string; exited: boolean } = { exited: false };
  const setup = await testRender(
    <SpikeApp
      worlds={WORLDS}
      fps={FPS}
      tips={TIPS}
      onExit={() => {
        events.exited = true;
      }}
      onPick={(picked) => {
        events.picked = picked;
      }}
      {...props}
    />,
    { width: 100, height: 30, useMouse: true, kittyKeyboard: true },
  );
  return { setup, events };
}

/** Finds `label` in the rendered frame and clicks its first cell.
 * mockMouse coordinates are 0-based (it converts to ANSI 1-based itself). */
async function clickLabel(setup: TestRendererSetup, label: string) {
  const frame = await setup.waitForFrame((f) => f.includes(label));
  const rows = frame.split('\n');
  const rowIndex = rows.findIndex((row) => row.includes(label));
  expect(rowIndex).toBeGreaterThanOrEqual(0);
  const colIndex = rows[rowIndex]!.indexOf(label);
  await setup.mockMouse.click(colIndex, rowIndex);
}

describe('opentui spike', () => {
  it('renders the dashboard with registry-derived footer hints', async () => {
    const { setup } = await mount();
    await setup.waitForFrame(
      (f) =>
        f.includes('1. Summary') &&
        f.includes('q quit') &&
        f.includes('p open'),
    );
    await setup.dispose();
  });

  it('switches tabs when the tab label is clicked', async () => {
    const { setup } = await mount();
    await clickLabel(setup, '2. Session');
    await setup.waitForFrame((f) => f.includes('Game Version:'));
    await setup.dispose();
  });

  it('drills into a world when its chip is clicked, and toggles back out', async () => {
    const { setup } = await mount();
    await clickLabel(setup, 'b London');
    await setup.waitForFrame((f) => f.includes('📍 London'));
    await clickLabel(setup, 'b London');
    await setup.waitForFrame((f) => f.includes('FPS — whole session'));
    await setup.dispose();
  });

  it('returns to the whole session by clicking the drilled chart title', async () => {
    const { setup } = await mount();
    await clickLabel(setup, 'b London');
    await setup.waitForFrame((f) => f.includes('📍 London'));
    await clickLabel(setup, '📍 London');
    await setup.waitForFrame((f) => f.includes('FPS — whole session'));
    await setup.dispose();
  });

  it('opens a log from the picker: type to filter, then click the row', async () => {
    const dir = makeLogsDir();
    const { setup, events } = await mount({ pickerStartDir: dir });
    await setup.mockInput.pressKey('p');
    await setup.waitForFrame((f) => f.includes('Open a Zwift log file'));
    // React flushes passive effects after the frame that first shows the
    // modal — the picker's useKeyboard subscription lands a beat later.
    // (Harness race, not an app bug; see SPIKE.md.)
    await new Promise((resolve) => setTimeout(resolve, 50));
    await setup.mockInput.typeText('ride_a');
    await clickLabel(setup, 'ride_a.log');
    await setup.waitFor(() => events.picked === path.join(dir, 'ride_a.log'));
    await setup.waitForFrame((f) => f.includes('FPS — whole session'));
    await setup.dispose();
  });

  it('quits via the q command from the registry', async () => {
    const { setup, events } = await mount();
    await setup.waitForFrame((f) => f.includes('1. Summary'));
    await setup.mockInput.pressKey('q');
    await setup.waitFor(() => events.exited === true);
    await setup.dispose();
  });

  it('steps back from a world drill with escape', async () => {
    const { setup } = await mount();
    await clickLabel(setup, 'b London');
    await setup.waitForFrame((f) => f.includes('📍 London'));
    await setup.mockInput.pressEscape();
    await setup.waitForFrame((f) => f.includes('FPS — whole session'));
    await setup.dispose();
  });
});
