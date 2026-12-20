import { useMemo, useState } from 'react';
import { useKeyboard } from '@opentui/react';
import * as os from 'os';
import { buildPickerChoices, resolveStartDir } from '@zwift-log-parser/core';
import { describeBindings, useCommandBindings, type Command } from './commands';

// ---------------------------------------------------------------------------
// SPIKE: the Ink dashboard's interactive core (nav strip + world chips +
// picker + one static tab) rebuilt on @opentui/react. The point is what
// disappears: no SGR parsing, no hand-computed column spans, no temporal-
// dead-zone refs, no hardcoded row offsets. Hit-testing is implicit — a
// handler on a span fires when the click lands on that span's cells.
// ---------------------------------------------------------------------------

export type TabId =
  'summary' | 'session' | 'network' | 'devices' | 'diagnostics';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'session', label: 'Session' },
  { id: 'network', label: 'Network' },
  { id: 'devices', label: 'Devices' },
  { id: 'diagnostics', label: 'Diagnostics' },
];

const SEVERITY_COLORS: Record<string, string> = {
  info: 'cyan',
  warning: 'yellow',
  serious: 'red',
};

export interface SpikeAppProps {
  logfile?: string | null;
  /** Test seam — world chips render only when more than one world. */
  worlds?: Array<[string, number[]]>;
  /** Test seam — session-wide FPS stats for the hero tiles. */
  fps?: {
    avg: number;
    min: number;
    max: number;
    p1: number;
    p95: number;
    count: number;
  };
  /** Test seam — diagnostics tips for the Tips scrollbox. */
  tips?: Array<{
    icon: string;
    text: string;
    severity: 'info' | 'warning' | 'serious';
  }>;
  pickerStartDir?: string;
  recentLogs?: string[];
  onExit: () => void;
  onPick?: (path: string) => void;
}

function HeroTile({
  value,
  label,
  color,
}: {
  value: string;
  label: string;
  color: string;
}) {
  return (
    <box
      flexDirection="column"
      borderStyle="rounded"
      borderColor={color}
      paddingX={2}
      marginRight={1}
    >
      <text fg={color}>{value}</text>
      <text fg="gray">{label}</text>
    </box>
  );
}

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <box
      flexDirection="column"
      borderStyle="rounded"
      borderColor="#30363d"
      paddingX={1}
      marginBottom={1}
    >
      <text fg="blue">{title}</text>
      {children}
    </box>
  );
}

function FieldRow({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <text>
      {'  '}
      {label.padEnd(17)}
      <span fg="cyan">{value}</span>
    </text>
  );
}

// ---------------------------------------------------------------------------
// Picker — a modal overlay. Its key handling is a focused local useKeyboard
// (the "modal mode" idea); the parent's command bindings are disabled while
// it is open. Rows are plain texts with onMouseDown — clicks land on the row
// itself, no coordinate math. The list is a real ScrollBox, so the Ink
// picker's hard 15-row cap is gone.
// ---------------------------------------------------------------------------

function PickerOverlay({
  startDir,
  recentLogs,
  onPick,
  onCancel,
  onQuit,
}: {
  startDir?: string;
  recentLogs: string[];
  onPick: (path: string) => void;
  onCancel: () => void;
  onQuit: () => void;
}) {
  const [currentDir, setCurrentDir] = useState(() =>
    resolveStartDir(startDir, os.homedir(), process.cwd(), ''),
  );
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);

  const choices = useMemo(
    () => buildPickerChoices(currentDir, ['.log', '.txt'], recentLogs, query),
    [currentDir, recentLogs, query],
  );

  // Key names follow kitty keyboard protocol (the app enables it): escape,
  // return, up/down, backspace — lowercase names. Without kitty, ESC is
  // swallowed by the terminal layer entirely.
  useKeyboard((event) => {
    if (event.eventType === 'release') return;
    if (event.name === 'escape') {
      onCancel();
    } else if (event.name === 'q') {
      onQuit();
    } else if (event.name === 'up') {
      setSelected((i) => Math.max(0, i - 1));
    } else if (event.name === 'down') {
      setSelected((i) => Math.min(choices.length - 1, i + 1));
    } else if (event.name === 'return') {
      const choice =
        choices[Math.min(selected, Math.max(0, choices.length - 1))];
      if (choice?.directory) setCurrentDir(choice.path);
      else if (choice) onPick(choice.path);
    } else if (event.name === 'backspace') {
      setQuery((q) => q.slice(0, -1));
    } else if (event.name.length === 1 && event.name.charCodeAt(0) >= 32) {
      setQuery((q) => q + event.name);
    }
  });

  const clamped = Math.min(selected, Math.max(0, choices.length - 1));

  return (
    <box
      position="absolute"
      top={2}
      left={2}
      right={2}
      zIndex={100}
      flexDirection="column"
      borderStyle="rounded"
      borderColor="cyan"
      backgroundColor="#101010"
      paddingX={1}
      marginBottom={1}
    >
      <text fg="cyan">Open a Zwift log file</text>
      <text fg="gray">{currentDir}</text>
      <text>
        {'❯ '}
        {query}
        <span fg="gray">█</span>
      </text>
      {choices.length === 0 && (
        <text fg="yellow">
          No matching logs — type a path like /logs/Log.txt to open it.
        </text>
      )}
      <scrollbox maxHeight={8} stickyScroll>
        {choices.map((choice, i) => (
          <text
            key={choice.path}
            fg={i === clamped ? 'cyan' : undefined}
            onMouseDown={() => {
              if (choice.directory) setCurrentDir(choice.path);
              else onPick(choice.path);
            }}
          >
            {`${i === clamped ? '▶' : ' '} ${choice.directory ? '📁' : '📄'} ${choice.name}`}
          </text>
        ))}
      </scrollbox>
      <text fg="gray">
        type to filter · ↑↓ choose · enter open · esc back · q quit
      </text>
    </box>
  );
}

export function SpikeApp({
  logfile = null,
  worlds = [],
  fps,
  tips = [],
  pickerStartDir,
  recentLogs = [],
  onExit,
  onPick,
}: SpikeAppProps) {
  const [tab, setTab] = useState<TabId>('summary');
  const [worldIndex, setWorldIndex] = useState(-1);
  const [pickerOpen, setPickerOpen] = useState(false);

  const selectTab = (next: TabId) => {
    setTab(next);
    setWorldIndex(-1);
  };

  // The command registry. World letters follow the Ink app's rule: a = all,
  // b-z = worlds, minus the letters already claimed by commands (q/p/l/r/j).
  //
  // NOTE: built on every render, deliberately NOT memoized. A memo here
  // captures render-scope state (worldIndex/tab) in run closures that then
  // go stale — the escape command would read the value from the render that
  // created the memo. Solid's fine-grained memos don't have this bug; React
  // does, and the fix is either fresh closures per render or ref indirection.
  // useKeyboard's handler is wrapped in useEffectEvent, so it always sees
  // this latest registry.
  const commands: Command[] = (() => {
    const worldLetters = 'bcdefghijkmnostuvwxyz';
    return [
      { id: 'app.exit', title: 'quit', keys: ['q'], run: onExit },
      {
        id: 'app.open',
        title: 'open',
        keys: ['p'],
        run: () => setPickerOpen(true),
      },
      ...TABS.map((entry, i) => ({
        id: `tab.${entry.id}`,
        title: entry.label.toLowerCase(),
        keys: [String(i + 1)],
        run: () => selectTab(entry.id),
      })),
      {
        id: 'nav.back',
        title: 'back',
        keys: ['escape'],
        run: () => {
          if (worldIndex >= 0) setWorldIndex(-1);
          else setTab('summary');
        },
      },
      ...(worlds.length > 1
        ? [
            {
              id: 'world.all',
              title: 'all worlds',
              keys: ['a'],
              run: () => {
                setTab('summary');
                setWorldIndex(-1);
              },
            },
            ...worlds.slice(0, worldLetters.length).map(([name], i) => ({
              id: `world.${name}`,
              title: name,
              keys: [worldLetters[i]!],
              run: () => {
                setTab('summary');
                setWorldIndex(i);
              },
            })),
          ]
        : []),
    ];
  })();

  // Modal scoping in miniature: while the picker is open, the app's commands
  // are disabled and the picker's own handler owns the keys.
  useCommandBindings(commands, !pickerOpen);

  const activeWorld =
    worldIndex >= 0 && worldIndex < worlds.length ? worlds[worldIndex] : null;
  const heroFps = fps;
  const hasFps = Boolean(heroFps && heroFps.count > 0);

  return (
    <box flexDirection="column" paddingX={1} paddingBottom={1}>
      <text>
        <span fg="cyan">🚴 Zwift Log Parser — opentui spike</span>
        {logfile && (
          <span fg="gray">
            {' · '}
            {logfile}
          </span>
        )}
      </text>

      {/* Nav strip — implicit hit-testing: each label is its own text
          renderable, and its handler fires when a click lands on its cells.
          No span math, no row offsets. */}
      <box flexDirection="row">
        {TABS.map((entry, i) => (
          <text
            key={entry.id}
            marginLeft={i > 0 ? 2 : 0}
            fg={tab === entry.id ? 'magenta' : undefined}
            onMouseDown={() => selectTab(entry.id)}
          >
            {`${i + 1}. ${entry.label}`}
          </text>
        ))}
        {worlds.length > 1 && (
          <>
            <text marginLeft={3} fg="gray">
              Worlds
            </text>
            <text
              marginLeft={2}
              fg={worldIndex === -1 ? 'magenta' : undefined}
              onMouseDown={() => {
                setTab('summary');
                setWorldIndex(-1);
              }}
            >
              a All
            </text>
            {worlds.slice(0, 22).map(([name], i) => (
              <text
                key={name}
                marginLeft={2}
                fg={i === worldIndex ? 'magenta' : undefined}
                onMouseDown={() => {
                  setTab('summary');
                  setWorldIndex(worldIndex === i ? -1 : i);
                }}
              >
                {`${String.fromCharCode(98 + i)} ${name}`}
              </text>
            ))}
          </>
        )}
      </box>

      {pickerOpen && (
        <PickerOverlay
          startDir={pickerStartDir}
          recentLogs={recentLogs}
          onPick={(path) => {
            onPick?.(path);
            setPickerOpen(false);
          }}
          onCancel={() => setPickerOpen(false)}
          onQuit={onExit}
        />
      )}

      <box flexDirection="row" marginTop={1}>
        <HeroTile
          value={hasFps ? heroFps!.avg.toFixed(1) : '—'}
          label="Avg FPS"
          color="cyan"
        />
        <HeroTile
          value={hasFps ? String(Math.round(heroFps!.p1)) : '—'}
          label="P1 FPS"
          color="yellow"
        />
        <HeroTile
          value={hasFps ? String(Math.round(heroFps!.p95)) : '—'}
          label="P95 FPS"
          color="cyan"
        />
        <HeroTile
          value={hasFps ? String(heroFps!.count) : '—'}
          label="Samples"
          color="gray"
        />
      </box>

      {/* The drilled-in chart title doubles as a click-to-return target —
          its whole row is clickable, no "+6 rows" geometry needed. */}
      {activeWorld ? (
        <text fg="magenta" onMouseDown={() => setWorldIndex(-1)}>
          {`📍 ${activeWorld[0]} (click to return)`}
        </text>
      ) : (
        <text fg="blue">FPS — whole session</text>
      )}

      {tab === 'session' && (
        <SectionCard title="Session">
          <FieldRow
            label="Log Date/Time:"
            value={logfile ? '2026-12-19 18:45:00' : undefined}
          />
          <FieldRow label="Duration:" value="1:02:14" />
          <FieldRow label="Game Version:" value="1.86.0" />
          <FieldRow label="GPU:" value="NVIDIA RTX 4070" />
        </SectionCard>
      )}

      <SectionCard title="Tips">
        <scrollbox maxHeight={5}>
          {tips.map((tip) => (
            <text key={tip.text} wrapMode="none">
              {tip.icon}{' '}
              <span fg={SEVERITY_COLORS[tip.severity]}>{tip.text}</span>
            </text>
          ))}
        </scrollbox>
      </SectionCard>

      <text fg="gray">{describeBindings(commands)}</text>
    </box>
  );
}
