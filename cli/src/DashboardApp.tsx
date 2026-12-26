import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Box, Text, useFocusManager, useInput, useStdout } from 'ink';
import * as fs from 'fs';
import * as path from 'path';
import * as asciichart from 'asciichart';
import { enableMouseReporting, parseMousePress } from './mouse.js';
import {
  ZwiftLogParser,
  diagnoseSession,
  listLogFiles,
  loadConfig,
  parseLogTime,
  loadRecentLogs,
  saveConfig,
  saveRecentLog,
  sortSessions,
  summarizeLog,
} from '@zwift-log-parser/core';
import { Banner } from './components/Banner.js';
import {
  GRADE_LABELS,
  GRADE_SEVERITY,
  TIP_COLORS,
} from './components/DiagnosticsPanel.js';
import { LogPicker } from './components/LogPicker.js';
import {
  MIN_CHART_HEIGHT,
  dashboardLayout,
  type TerminalSize,
} from './dashboard-layout.js';
import { describeBindings, findCommand, type Command } from './commands.js';
import {
  isModalOpen,
  popModal,
  pushModal,
  type ModalStack,
} from './modal-stack.js';
import { padEndWidth, textWidth, truncateMiddle } from './text-width.js';
import { useLogAnalysis } from './use-log-analysis.js';
import type { AppOptions } from './App.js';

// ---------------------------------------------------------------------------
// One-screen dashboard — everything visible at once, sized to the terminal.
// Runs with no log loaded (placeholder tiles + built-in picker), so the app
// never hands the terminal back and forth to a separate prompt library.
//
// Navigation mirrors the HTML report's sections: a tab strip on top
// (Summary · Session · Network · Devices · Diagnostics, keys 1-5), each
// section rendered in its own bordered box like the report's cards. w drills
// the chart into one world full-width; Esc steps back up a level.
// ---------------------------------------------------------------------------

type TabId = 'summary' | 'session' | 'network' | 'devices' | 'diagnostics';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'session', label: 'Session' },
  { id: 'network', label: 'Network' },
  { id: 'devices', label: 'Devices' },
  { id: 'diagnostics', label: 'Diagnostics' },
];

interface DashboardAppProps {
  logfile: string | null;
  options: AppOptions;
  version: string;
  parserFactory?: () => ZwiftLogParser;
  /** Returns a status message shown in the footer. */
  onExportReport: (logfile: string) => string;
  /** Returns a status message shown in the footer. */
  onExportJson: (logfile: string) => string;
  onExit: () => void;
  /** Test seam — defaults to the real terminal size. */
  terminalSize?: TerminalSize;
  /** Test seam — picker's starting directory. */
  pickerStartDir?: string;
  /** Test seam — where recently opened logs are remembered. */
  recentLogsPath?: string;
  /** Live mode — poll the log for changes and re-parse. */
  watch?: boolean;
  /** Poll interval for live mode (test seam). @default 2000 */
  watchIntervalMs?: number;
  /** Config file path (test seam). */
  configFile?: string;
  /** Directory the Sessions tab lists (the configured logs dir). */
  logsDir?: string;
}

interface HeroTileProps {
  value: string;
  label: string;
  color: string;
}

function HeroTile({ value, label, color }: HeroTileProps) {
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor={color}
      paddingX={2}
      marginRight={1}
    >
      <Text bold color={color}>
        {value}
      </Text>
      <Text dimColor>{label}</Text>
    </Box>
  );
}

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="#30363d"
      paddingX={1}
    >
      <Text bold color="blue">
        {title}
      </Text>
      {children}
    </Box>
  );
}

function FieldRow({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <Text>
      {'  '}
      {padEndWidth(label, 17)}
      <Text color="cyan">{value}</Text>
    </Text>
  );
}

// World keys skip the letters claimed by commands (q/p/l/r/j) so every
// world has an unambiguous key; worlds 7+ were keyboard-unreachable
// before. 'a' is the whole-session key and occupies index 0.
const WORLD_KEYS = 'abcdefghikmnostuvwxyz' as const;

/** Modal stack ids. */
const PICKER_MODAL = 'log-picker';

export function DashboardApp({
  logfile,
  options,
  version,
  parserFactory = () => new ZwiftLogParser(),
  onExportReport,
  onExportJson,
  onExit,
  terminalSize,
  pickerStartDir,
  recentLogsPath,
  watch = false,
  watchIntervalMs = 2000,
  configFile,
  logsDir,
}: DashboardAppProps) {
  const [file, setFile] = useState<string | null>(logfile);
  const [modalStack, setModalStack] = useState<ModalStack>(
    logfile === null ? [PICKER_MODAL] : [],
  );
  const pickerOpen = isModalOpen(modalStack, PICKER_MODAL);

  // Modal focus save/restore (OpenCode's dialog pattern): remember the
  // focused component before a modal opens and hand focus back when the
  // stack empties. Dormant today — the dashboard has no focusable
  // components yet — and ready the moment it grows some.
  const { focus, activeId } = useFocusManager();
  const restoreFocusId = useRef<string | undefined>(undefined);
  const openModal = (id: string) => {
    restoreFocusId.current = activeId;
    setModalStack((stack) => pushModal(stack, id));
  };
  const closeModal = () => {
    setModalStack((stack) => popModal(stack));
    const restore = restoreFocusId.current;
    if (restore) focus(restore);
  };
  const [tab, setTab] = useState<TabId>('summary');
  const [worldIndex, setWorldIndex] = useState(-1); // -1 = whole session
  const [status, setStatus] = useState<string | null>(null);
  const [sessionIndex, setSessionIndex] = useState(-1);
  const [watching, setWatching] = useState(
    () => watch || loadConfig(configFile).watch === true,
  );

  const [revision, setRevision] = useState(0);

  const [liveInfo, setLiveInfo] = useState<string | null>(null);

  // Live mode: poll the log for size/mtime changes and re-parse in place.
  // Polling beats fs.watch here — reliable across WSL/Windows mounts, and
  // parsing a full log costs milliseconds.
  useEffect(() => {
    if (!watching || !file) return;
    let lastSize = -1;
    let lastMtimeMs = -1;
    const check = () => {
      try {
        const stats = fs.statSync(file);
        if (lastSize === -1) {
          lastSize = stats.size;
          lastMtimeMs = stats.mtimeMs;
          return;
        }
        if (stats.size !== lastSize || stats.mtimeMs !== lastMtimeMs) {
          lastSize = stats.size;
          lastMtimeMs = stats.mtimeMs;
          setLiveInfo(`updated ${new Date().toTimeString().slice(0, 8)}`);
          setRevision((r) => r + 1);
        }
      } catch {
        // the file may vanish mid-ride — keep polling
      }
    };
    const timer = setInterval(check, watchIntervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [watching, file]);

  const analysis = useLogAnalysis(
    file ?? undefined,
    options,
    parserFactory,
    revision,
  );
  // Hoisted above the command registry: its key list is sized by the world
  // count, and `worlds` is also referenced by the input handler's closures.
  const worlds = options.fps ? [...analysis.worldFpsMap.entries()] : [];
  // Live terminal size — subscribe to the real stdout's resize events so
  // the layout follows window resizes immediately.
  const [liveSize, setLiveSize] = useState(() => ({
    columns: process.stdout.columns,
    rows: process.stdout.rows,
  }));

  useEffect(() => {
    const onResize = () => {
      setLiveSize({
        columns: process.stdout.columns ?? 80,
        rows: process.stdout.rows ?? 24,
      });
    };
    process.stdout.on('resize', onResize);
    return () => {
      process.stdout.off('resize', onResize);
    };
  }, []);

  // Nav hit-test targets, held in a ref so the input handler can read them
  // even when input arrives while React is mid-render (a click during a
  // live-mode re-parse) — render-scoped consts would still be in the
  // temporal dead zone then. Starts empty; the render body fills it in.
  const navTargetsRef = useRef<{
    row: number;
    tabs: Array<{ id: TabId; start: number; end: number }>;
    worlds: Array<{ worldIndex: number; start: number; end: number }>;
  }>({ row: -1, tabs: [], worlds: [] });

  // Terminal mouse reporting — clicks arrive as SGR sequences in useInput.
  // Guarded on isTTY so piped output never carries escape codes.
  const { stdout } = useStdout();
  useEffect(
    () =>
      enableMouseReporting(
        (chunk) => stdout.write(chunk),
        stdout.isTTY === true,
      ),
    [stdout],
  );

  // Command registry — keys, behavior, and the footer hint live in one
  // place. Built fresh every render, deliberately NOT memoized: a memo
  // would pin the run closures to stale render state (the opentui spike,
  // #109/#110, hit exactly this). Ink's useInput wraps its handler in
  // useEffectEvent, so the latest registry is always the one matching.
  const commands: Command[] = [
    {
      id: 'app.exit',
      title: 'quit',
      keys: ['q'],
      run: onExit,
    },
    {
      id: 'tab.view',
      title: 'view',
      keys: TABS.map((_, i) => String(i + 1)),
      hint: '1-5 view',
      run: (input) => {
        const next = TABS[Number(input) - 1];
        if (next) {
          setTab(next.id);
          setWorldIndex(-1);
        }
      },
    },
    {
      id: 'world.view',
      title: 'world',
      keys: [...WORLD_KEYS.slice(0, 1 + worlds.length)],
      hint: 'a-z world',
      run: (input) => {
        if (!input) return;
        const letter = input.toLowerCase();
        if (letter === 'a') {
          setTab('summary');
          setWorldIndex(-1);
          return;
        }
        // World letters work from any tab and always land on the Summary
        // with the selection applied.
        const index = WORLD_KEYS.indexOf(letter) - 1;
        if (index >= 0) {
          setTab('summary');
          setWorldIndex(index);
        }
      },
    },
    {
      id: 'watch.toggle',
      title: 'live',
      keys: ['l'],
      run: () => {
        if (!file) {
          setStatus('Open a log file first (p)');
          return;
        }
        setWatching((value) => {
          const next = !value;
          saveConfig({ watch: next }, configFile);
          return next;
        });
      },
    },
    {
      id: 'picker.open',
      title: 'open',
      keys: ['p'],
      run: () => openModal(PICKER_MODAL),
    },
    {
      id: 'report.export',
      title: 'report',
      keys: ['r'],
      run: () => {
        if (file) setStatus(onExportReport(file));
        else setStatus('Open a log file first (p)');
      },
    },
    {
      id: 'json.export',
      title: 'JSON',
      keys: ['j'],
      run: () => {
        if (file) setStatus(onExportJson(file));
        else setStatus('Open a log file first (p)');
      },
    },
    {
      id: 'session.prev',
      title: 'previous session',
      keys: [],
      match: (_, key) => key.upArrow === true,
      enabled: () => tab === 'summary' && newestSessions.length > 0,
      hint: false,
      run: () => setSessionIndex((i) => Math.max(0, i - 1)),
    },
    {
      id: 'session.next',
      title: 'next session',
      keys: [],
      match: (_, key) => key.downArrow === true,
      enabled: () => tab === 'summary' && newestSessions.length > 0,
      hint: false,
      run: () =>
        setSessionIndex((i) => Math.min(newestSessions.length - 1, i + 1)),
    },
    {
      id: 'session.open',
      title: 'open session',
      keys: [],
      match: (_, key) => key.return === true,
      enabled: () => tab === 'summary' && newestSessions.length > 0,
      hint: false,
      run: () => {
        const session = newestSessions[Math.max(0, sessionIndex)];
        if (session && session.path) {
          setFile(session.path);
          setWorldIndex(-1);
          setStatus(`Opened ${session.logFileName}`);
        }
      },
    },
    {
      id: 'nav.back',
      title: 'back',
      keys: [],
      match: (_, key) => key.escape === true,
      hint: false,
      run: () => {
        if (worldIndex >= 0) setWorldIndex(-1);
        else setTab('summary');
      },
    },
  ];
  const helpLine = describeBindings(commands);

  useInput(
    (input, key) => {
      // Mouse clicks on the nav strip and the drilled chart title. Targets
      // live in a ref (see navTargetsRef) — input can arrive mid-render,
      // when render-scoped consts are still in the temporal dead zone.
      const mousePress = parseMousePress(input);
      const navTargets = navTargetsRef.current;
      if (mousePress && mousePress.button === 0) {
        // The drilled chart title row: below the nav strip sit the hero
        // tiles (4 rows: two borders + values + labels) and the chart box
        // border — the title lands six rows down. Clicking it returns to
        // the whole session.
        if (
          worldIndex >= 0 &&
          mousePress.y === navTargets.row + 6 &&
          mousePress.x >= 2
        ) {
          setWorldIndex(-1);
          return;
        }
        if (mousePress.y === navTargets.row) {
          for (const span of navTargets.tabs) {
            if (mousePress.x >= span.start && mousePress.x < span.end) {
              setTab(span.id);
              setWorldIndex(-1);
              return;
            }
          }
          for (const chip of navTargets.worlds) {
            if (mousePress.x >= chip.start && mousePress.x < chip.end) {
              setTab('summary');
              // Clicking the drilled world's chip again toggles back out.
              setWorldIndex(
                chip.worldIndex === worldIndex ? -1 : chip.worldIndex,
              );
              return;
            }
          }
          return;
        }
      }
      findCommand(commands, input, key)?.run(input);
    },
    { isActive: modalStack.length === 0 },
  );

  if (analysis.error) {
    return (
      <Box>
        <Text color="red" bold>
          Error:{' '}
        </Text>
        <Text color="red">{analysis.error}</Text>
      </Box>
    );
  }

  // Sessions from the configured logs directory — launcher logs excluded.
  const sessions = useMemo(() => {
    if (!logsDir || !fs.existsSync(logsDir)) return [];
    const files = listLogFiles(logsDir, ['.log', '.txt']).filter(
      (file) => !file.name.startsWith('Launcher_log'),
    );
    return sortSessions(
      files.map((file) => ({
        ...summarizeLog(fs.readFileSync(file.path, 'utf-8'), file.name),
        path: file.path,
      })),
    );
  }, [logsDir]);

  const newestSessions = useMemo(
    () => [...sessions].reverse().slice(0, 5),
    [sessions],
  );

  const sessionsCard = (
    <SectionCard title="Sessions">
      {newestSessions.map((session, i) => {
        const highlighted = i === Math.max(0, sessionIndex);
        const active = file && session.logFileName === path.basename(file);
        const prevSession = sessions[sessions.indexOf(session) - 1];
        const prevScore = prevSession?.score;
        const deltaScore =
          session.score !== undefined && prevScore !== undefined
            ? session.score - prevScore
            : undefined;
        return (
          <Text key={session.logFileName}>
            {highlighted ? '▶ ' : '  '}
            <Text color={highlighted ? 'cyan' : undefined} bold={highlighted}>
              {parseLogTime(session.date) ?? session.logFileName}
            </Text>
            <Text dimColor>
              {' — '}
              {session.duration ?? '?'}
              {session.fps
                ? ` · avg ${session.fps.avg.toFixed(1)} · P1 ${Math.round(session.fps.p1)}`
                : ''}
              {session.score !== undefined
                ? ` · score ${session.score} ${session.grade ?? ''}`
                : ''}
              {deltaScore !== undefined && deltaScore !== 0
                ? ` · ${deltaScore > 0 ? '▲ +' : '▼ '}${deltaScore}`
                : ''}
              {session.bikeId !== undefined &&
              prevSession &&
              prevSession.bikeId !== session.bikeId
                ? ' · new bike'
                : ''}
              {active ? ' · (open)' : ''}
            </Text>
          </Text>
        );
      })}
      {sessions.length > 5 && (
        <Text dimColor>
          +{sessions.length - 5} older sessions in the picker
        </Text>
      )}
    </SectionCard>
  );

  const termHeight = terminalSize?.height ?? liveSize.rows ?? 24;
  const termWidth = terminalSize?.width ?? liveSize.columns ?? 80;
  // Long log paths wrap the header; keep the path to the width budget so
  // the header always fits on one line (width-aware, CJK/emoji-safe).
  const headerFilePath = file
    ? truncateMiddle(
        file,
        Math.max(
          24,
          termWidth - textWidth(`🚴 Zwift Log Parser v${version}`) - 8,
        ),
      )
    : null;
  const loaded = analysis.content !== null;
  // The loaded analysis or undefined — hoisted consts below can't rely on
  // control-flow narrowing, so they read through this alias.
  const loadedAnalysis = loaded ? analysis : undefined;
  const metadata = analysis.content?.metadata;
  const entries = analysis.content?.fps ?? [];

  // Placeholder mode never asks the parser for stats — no log, no chart.
  const sessionFps = analysis.content
    ? analysis.performanceFps
    : { avg: 0, min: 0, max: 0, p1: 0, p95: 0, count: 0, stdev: 0 };
  const hasFps = options.fps && sessionFps.count > 0;

  const activeWorld =
    worldIndex >= 0 && worldIndex < worlds.length ? worlds[worldIndex] : null;
  const chartStats = activeWorld
    ? analysis.parser.calculateFpsStats(activeWorld[1].fps)
    : sessionFps;
  // The overall chart draws the same video-filtered samples the tiles and
  // score use — a world's own chart (b/c keys) still shows everything.
  const chartData = activeWorld
    ? activeWorld[1].fps
    : (analysis.content ? analysis.performanceEntries : []).map(
        (entry) => entry.fps,
      );
  const tileStats = activeWorld ? chartStats : sessionFps;
  const tileLabel = (label: string): string =>
    activeWorld ? `${activeWorld[0]} ${label}` : label;
  // A drilled-down world gets its own score: world FPS/stutter plus the
  // session's network, through the same diagnostic model.
  const worldDiagnosis =
    activeWorld && analysis.content
      ? diagnoseSession({
          fps: chartStats,
          metadata: analysis.content.metadata,
          networkStats: analysis.networkStats,
        })
      : undefined;
  const activeDiagnosis = worldDiagnosis ?? loadedAnalysis?.diagnosis;
  // Cap the tip list so the footer always fits — the rest collapse into
  // one "+N more" line.
  const MAX_TIPS = 3;
  const allTips = activeDiagnosis?.tips ?? [];
  const visibleTips = allTips.slice(0, MAX_TIPS);
  const hiddenTipCount = allTips.length - visibleTips.length;
  const tipRows = visibleTips.length + (hiddenTipCount > 0 ? 1 : 0);

  // ZP_OVER_IP devices grouped by model (one row per trainer, all profiles).
  const zpByModel = new Map<string, string[]>();
  for (const device of analysis.zpDevices) {
    const profiles = zpByModel.get(device.model) ?? [];
    profiles.push(device.profile);
    zpByModel.set(device.model, profiles);
  }

  // The info column gets its own height budget so the dashboard never
  // scrolls: cards render top-down by priority and the rest are omitted
  // when the terminal runs out of room.
  const fixedChromeRows = 8; // header + nav + tiles + footer
  const infoBudget = Math.max(0, termHeight - fixedChromeRows);
  // Each card's true height: title + content rows + top/bottom borders (3).
  const infoCards = [
    {
      id: 'sessions',
      rows:
        sessions.length > 0
          ? 3 + Math.min(sessions.length, 5) + (sessions.length > 5 ? 1 : 0)
          : 0,
    },
    {
      id: 'diagnostics',
      rows: activeDiagnosis
        ? 3 +
          tipRows +
          ((loadedAnalysis?.videoExcludedSamples ?? 0) > 0 ? 1 : 0)
        : 0,
    },
    { id: 'session', rows: 9 },
    { id: 'network', rows: analysis.networkStats ? 5 : 0 },
    {
      id: 'devices',
      rows:
        analysis.devices.length > 0 || zpByModel.size > 0
          ? analysis.devices.length + zpByModel.size + 3
          : 0,
    },
    {
      id: 'worlds',
      rows:
        worlds.length === 0 && options.routes && analysis.worlds.length > 0
          ? analysis.worlds.length + 3
          : 0,
    },
  ];
  const shownInfoCards = new Set<string>();
  let usedInfoRows = 0;
  for (const card of infoCards) {
    if (usedInfoRows + card.rows <= infoBudget) {
      usedInfoRows += card.rows;
      shownInfoCards.add(card.id);
    } else {
      break;
    }
  }

  const layout = dashboardLayout(
    terminalSize ?? { width: termWidth, height: termHeight },
    tipRows,
    Math.max(0, usedInfoRows - 4),
  );

  // The picker is a modal — nothing else renders while it is open
  if (pickerOpen) {
    return (
      <Box flexDirection="column" paddingX={1} paddingBottom={1}>
        <Banner version={version} />
        <Box marginTop={1}>
          <LogPicker
            startDir={pickerStartDir}
            mouseTopRow={3}
            recentLogs={loadRecentLogs(recentLogsPath)}
            onPick={(picked) => {
              setFile(picked);
              saveRecentLog(picked, recentLogsPath);
              closeModal();
              setStatus(null);
              setWorldIndex(-1);
            }}
            onCancel={closeModal}
            onQuit={onExit}
            onSetDefaultDir={(dir) => {
              saveConfig({ logsDir: dir });
              closeModal();
              setStatus(`Default logs directory set to ${dir}`);
            }}
          />
        </Box>
        {status && (
          <Box marginTop={1}>
            <Text color="green">✓ {status}</Text>
          </Box>
        )}
      </Box>
    );
  }

  const navStrip = (
    <Box>
      {TABS.map((entry, i) => (
        <Text key={entry.id}>
          {i > 0 && '  '}
          <Text
            color={tab === entry.id ? 'magenta' : undefined}
            bold={tab === entry.id}
          >
            {i + 1}. {entry.label}
          </Text>
        </Text>
      ))}
      {worlds.length > 1 && (
        <Text>
          {'   Worlds  '}
          <Text
            color={worldIndex === -1 ? 'magenta' : undefined}
            bold={worldIndex === -1}
          >
            a All
          </Text>
          {worlds.map(([worldName], i) => (
            <Text key={worldName}>
              {'  '}
              <Text
                color={i === worldIndex ? 'magenta' : undefined}
                bold={i === worldIndex}
              >
                {WORLD_KEYS[i + 1] ?? ''} {worldName}
              </Text>
            </Text>
          ))}
        </Text>
      )}
    </Box>
  );

  // Mouse hit-testing for the nav strip. The header text sits above the nav
  // strip and wraps at the terminal width, so the nav row is the header's
  // wrapped line count (word-wrap estimate; on odd widths a click may miss
  // the row and fall through harmlessly).
  const headerText =
    `🚴 Zwift Log Parser v${version}` +
    (file ? ` · ${file} · ${metadata?.logTime ?? ''}` : '') +
    (watching ? ' ● live' : '') +
    (watching && liveInfo ? ` · ${liveInfo}` : '');
  const headerLines = (() => {
    let lines = 0;
    let used = 0;
    for (const word of headerText.split(' ')) {
      const needed = used === 0 ? word.length : used + 1 + word.length;
      if (needed > termWidth) {
        lines += 1;
        used = word.length;
      } else {
        used = needed;
      }
    }
    return Math.max(1, lines + (used > 0 ? 1 : 0));
  })();
  const navRow = headerLines;

  const navTabSpans: Array<{ id: TabId; start: number; end: number }> = [];
  {
    // The root Box has paddingX 1, so the nav strip starts one column in.
    let offset = 1;
    TABS.forEach((entry, i) => {
      const label = `${i + 1}. ${entry.label}`;
      if (i > 0) offset += 2;
      navTabSpans.push({
        id: entry.id,
        start: offset,
        end: offset + label.length,
      });
      offset += label.length;
    });
  }
  const tabsWidth = navTabSpans[navTabSpans.length - 1].end;
  const navWorldSpans: Array<{
    worldIndex: number;
    start: number;
    end: number;
  }> = [];
  if (worlds.length > 1) {
    let offset = tabsWidth + 3 + 'Worlds  '.length;
    navWorldSpans.push({
      worldIndex: -1,
      start: offset,
      end: offset + 'a All'.length,
    });
    offset += 'a All'.length;
    worlds.forEach(([worldName], i) => {
      offset += 2;
      const chip = `${WORLD_KEYS[i + 1] ?? ''} ${worldName}`;
      navWorldSpans.push({
        worldIndex: i,
        start: offset,
        end: offset + chip.length,
      });
      offset += chip.length;
    });
  }
  navTargetsRef.current = {
    row: navRow,
    tabs: navTabSpans,
    worlds: navWorldSpans,
  };

  const renderChartSection = (chartHeight: number) => (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="#30363d"
      paddingX={1}
      flexGrow={1}
      marginRight={layout.twoColumns && !activeWorld ? 1 : 0}
    >
      <Text bold color={activeWorld ? 'magenta' : 'blue'}>
        {activeWorld ? `📍 ${activeWorld[0]}` : 'FPS — whole session'}
        {activeWorld && <Text dimColor> (click to return)</Text>}
      </Text>
      {hasFps ? (
        <>
          {chartHeight < MIN_CHART_HEIGHT ? (
            <Text color="yellow">
              Not enough room for the chart — make the terminal taller.
            </Text>
          ) : (
            <Text color={activeWorld ? 'magenta' : 'cyan'}>
              {asciichart.plot(
                [
                  analysis.parser.downsampleData(
                    chartData,
                    activeWorld ? layout.fullChartWidth : layout.chartWidth,
                  ),
                ],
                {
                  height: chartHeight,
                  min: Math.floor(chartStats.min) - 5,
                  max: Math.ceil(chartStats.max) + 5,
                },
              )}
            </Text>
          )}
          {activeWorld ? (
            <Text dimColor>
              {analysis.parser.calculateDuration(
                activeWorld[1].startTime,
                activeWorld[1].endTime,
              )}{' '}
              · Min {Math.round(chartStats.min)} · P1{' '}
              {Math.round(chartStats.p1)} · Avg {chartStats.avg.toFixed(1)} ·
              P95 {Math.round(chartStats.p95)} · Max{' '}
              {Math.round(chartStats.max)} · {chartStats.count} samples
              {activeDiagnosis &&
                ` · score ${activeDiagnosis.score} ${activeDiagnosis.grade}`}{' '}
              · esc back
            </Text>
          ) : (
            <Text dimColor>
              {entries[0].timestamp} — {entries[entries.length - 1].timestamp} ·{' '}
              {sessionFps.count} samples
            </Text>
          )}
        </>
      ) : (
        <Text color="yellow">
          {loaded
            ? options.fps
              ? 'No FPS entries found in log file.'
              : 'FPS analysis disabled (--no-fps).'
            : 'No log open — press p to open one.'}
        </Text>
      )}
    </Box>
  );

  const infoSection = (
    <Box
      flexDirection="column"
      width={layout.twoColumns ? layout.infoColumnWidth : undefined}
    >
      {shownInfoCards.has('sessions') && sessions.length > 0 && sessionsCard}
      {shownInfoCards.has('diagnostics') && activeDiagnosis && (
        <SectionCard title="Tips">
          {visibleTips.map((tip) => (
            <Text key={tip.text}>
              {tip.icon}{' '}
              <Text color={TIP_COLORS[tip.severity]}>{tip.text}</Text>
            </Text>
          ))}
          {hiddenTipCount > 0 && (
            <Text dimColor>+{hiddenTipCount} more tips in the full report</Text>
          )}
          {(loadedAnalysis?.videoExcludedSamples ?? 0) > 0 && (
            <Text dimColor>
              {loadedAnalysis?.videoExcludedSamples} video cooldown samples
              excluded from the score
            </Text>
          )}
        </SectionCard>
      )}
      {shownInfoCards.has('session') && (
        <SectionCard title="Session">
          <FieldRow label="Log Date/Time:" value={metadata?.logTime} />
          <FieldRow label="Duration:" value={loadedAnalysis?.sessionDuration} />
          <FieldRow label="GPU:" value={metadata?.gpu} />
          <FieldRow label="Resolution:" value={metadata?.resolution} />
          <FieldRow label="Shadow Res:" value={metadata?.shadowResolution} />
          <FieldRow label="Graphics:" value={metadata?.graphicsProfile} />
        </SectionCard>
      )}
      {shownInfoCards.has('network') && analysis.networkStats && (
        <SectionCard title="Network">
          <FieldRow
            label="TCP Disconnects:"
            value={String(analysis.networkStats.tcpDisconnects)}
          />
          <FieldRow
            label="UDP Timeouts:"
            value={String(analysis.networkStats.udpTimeouts)}
          />
        </SectionCard>
      )}
      {shownInfoCards.has('devices') && (
        <SectionCard title="Devices">
          {analysis.devices.map((device) => {
            const flaky = analysis.deviceStats.some(
              (entry) => entry.name === device.name && entry.disconnects > 0,
            );
            return (
              <Text key={device.name}>
                {'  '}
                {device.name} <Text dimColor>{device.roles.join(', ')}</Text>
                {flaky && <Text color={TIP_COLORS.warning}> ⚠</Text>}
              </Text>
            );
          })}
          {zpByModel.size > 0 &&
            [...zpByModel.entries()].map(([model, profiles]) => (
              <Text key={model}>
                {'  '}
                {model} <Text dimColor>{profiles.join(', ')}</Text>
              </Text>
            ))}
        </SectionCard>
      )}
      {shownInfoCards.has('worlds') &&
        worlds.length === 0 &&
        options.routes &&
        analysis.worlds.length > 0 && (
          <SectionCard title="Worlds">
            {analysis.worlds.map((world) => (
              <Text key={world.name}>
                {'  '}
                {world.name} — {world.activities.map((a) => a.name).join(' · ')}
              </Text>
            ))}
          </SectionCard>
        )}
      {!loaded && <Text dimColor>Open a log file to see its details.</Text>}
    </Box>
  );

  const launcherCard = (
    <SectionCard title="Launcher">
      <FieldRow
        label="Launcher Version:"
        value={analysis.launcherStats.launcherVersion}
      />
      <FieldRow
        label="Update Checks:"
        value={String(analysis.launcherStats.updateChecks)}
      />
      <FieldRow
        label="Last Activity:"
        value={analysis.launcherStats.lastEventTime}
      />
      <Text dimColor>
        {'  '}
        This is the launcher's own log (updates and patching) — not a ride
        session.
      </Text>
    </SectionCard>
  );

  const sessionCard = (
    <SectionCard title="Session">
      <FieldRow label="Log Date/Time:" value={metadata?.logTime} />
      <FieldRow label="Duration:" value={loadedAnalysis?.sessionDuration} />
      <FieldRow label="Game Version:" value={metadata?.gameVersion} />
      <FieldRow label="Device:" value={metadata?.device} />
      <FieldRow label="Config:" value={metadata?.config} />
      <FieldRow label="Launcher:" value={metadata?.launcherVersion} />
      <FieldRow label="GPU:" value={metadata?.gpu} />
      <FieldRow label="Driver:" value={metadata?.gpuDriver} />
      <FieldRow label="CPU:" value={metadata?.cpu} />
      <FieldRow label="RAM:" value={metadata?.ram} />
      <FieldRow label="Resolution:" value={metadata?.resolution} />
      <FieldRow label="Shadow Res:" value={metadata?.shadowResolution} />
      <FieldRow label="Graphics:" value={metadata?.graphicsProfile} />
      {metadata?.videoCapture && (
        <FieldRow label="Video Capture:" value="enabled" />
      )}
    </SectionCard>
  );

  const udpSeries = analysis.udpMetrics.map((entry) => entry.stcRx);
  const udpTotalRx = udpSeries.reduce((sum, value) => sum + value, 0);
  const udpTotalTx = analysis.udpMetrics.reduce(
    (sum, entry) => sum + entry.ctsTx,
    0,
  );
  const udpErrors = analysis.udpMetrics.reduce(
    (sum, entry) => sum + entry.rxError + entry.txError,
    0,
  );

  const worstClockOffset =
    analysis.worldClockOffsets.length > 0
      ? Math.max(...analysis.worldClockOffsets.map((o) => Math.abs(o.offsetMs)))
      : 0;
  const worstServerDrop =
    analysis.networkEvents.connectionManagerDisconnects.length > 0
      ? Math.max(
          ...analysis.networkEvents.connectionManagerDisconnects.map(
            (d) => d.seconds,
          ),
        )
      : 0;
  const tcpLayerErrors =
    analysis.networkEvents.curlErrors + analysis.networkEvents.znetErrors;

  const networkCard = (
    <SectionCard title="Network">
      {analysis.networkStats ? (
        <>
          <FieldRow
            label="TCP Disconnects:"
            value={String(analysis.networkStats.tcpDisconnects)}
          />
          <FieldRow
            label="UDP Timeouts:"
            value={String(analysis.networkStats.udpTimeouts)}
          />
        </>
      ) : (
        <Text dimColor>No network data.</Text>
      )}
      {analysis.networkEvents.udpConnectionAttempts > 0 && (
        <FieldRow
          label="UDP Connections:"
          value={String(analysis.networkEvents.udpConnectionAttempts)}
        />
      )}
      {analysis.networkEvents.ctSFailures > 0 && (
        <FieldRow
          label="UDP Send Failures:"
          value={String(analysis.networkEvents.ctSFailures)}
        />
      )}
      {tcpLayerErrors > 0 && (
        <FieldRow label="TCP Errors:" value={String(tcpLayerErrors)} />
      )}
      {analysis.networkEvents.connectionManagerDisconnects.length > 0 && (
        <FieldRow
          label="Server Drops:"
          value={`${analysis.networkEvents.connectionManagerDisconnects.length} · longest ${worstServerDrop}s`}
        />
      )}
      {analysis.latencyTestFailures.length > 0 && (
        <Text>
          {'  '}
          <Text color={TIP_COLORS.serious}>
            ⚠ {analysis.latencyTestFailures.length} latency threshold test
            {analysis.latencyTestFailures.length === 1 ? '' : 's'} failed
          </Text>
        </Text>
      )}
      {analysis.worldClockOffsets.length > 0 && (
        <Text dimColor>
          {'  '}
          {analysis.worldClockOffsets.length} clock offset update
          {analysis.worldClockOffsets.length === 1 ? '' : 's'} · worst{' '}
          {worstClockOffset}ms
        </Text>
      )}
      {udpSeries.length > 3 && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold dimColor>
            UDP traffic — packets received per minute
          </Text>
          <Text color="cyan">
            {asciichart.plot(
              [
                analysis.parser.downsampleData(
                  udpSeries,
                  layout.fullChartWidth,
                ),
              ],
              { height: 6 },
            )}
          </Text>
          <Text dimColor>
            {udpSeries.length} intervals · {udpTotalRx} received · {udpTotalTx}{' '}
            sent · {udpErrors} errors
          </Text>
        </Box>
      )}
    </SectionCard>
  );

  const flakinessOf = (
    name: string,
  ): { label: string; color: string } | null => {
    const stats = analysis.deviceStats.find((entry) => entry.name === name);
    if (!stats || stats.disconnects === 0) return null;
    if (stats.disconnects >= 3) {
      return {
        label: `⚠⚠ ${stats.disconnects} disconnects · ${stats.reconnects} reconnects · last ${stats.lastEventTime ?? '?'}`,
        color: TIP_COLORS.serious,
      };
    }
    return {
      label: `⚠ ${stats.disconnects} disconnect${stats.disconnects === 1 ? '' : 's'} · ${stats.reconnects} reconnect${stats.reconnects === 1 ? '' : 's'} · last ${stats.lastEventTime ?? '?'}`,
      color: TIP_COLORS.warning,
    };
  };

  const antNameOf = (channel: number): string | undefined => {
    const device = analysis.antDevices.find((d) => d.channel === channel);
    if (!device) return undefined;
    const name = device.model ?? String(device.deviceId);
    return device.profile ? `${name} (${device.profile})` : name;
  };

  const trainerEvents =
    analysis.ftmsResends.length +
    analysis.ftmsTrainerResets.length +
    analysis.ucsDisconnects.length +
    analysis.bleUnpairAll.length +
    analysis.antDisconnects.length +
    analysis.antFetTransferFails.length;

  const devicesCard = (
    <SectionCard title="Devices">
      {analysis.devices.length > 0 ? (
        analysis.devices.map((device) => {
          const flakiness = flakinessOf(device.name);
          return (
            <Text key={device.name}>
              {'  '}
              {device.name} <Text dimColor>{device.roles.join(', ')}</Text>
              {flakiness && (
                <Text color={flakiness.color}> · {flakiness.label}</Text>
              )}
            </Text>
          );
        })
      ) : (
        <Text dimColor>No devices paired in this session.</Text>
      )}
      {zpByModel.size > 0 && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold dimColor>
            Wi-Fi / ethernet devices
          </Text>
          {[...zpByModel.entries()].map(([model, profiles]) => (
            <Text key={model}>
              {'  '}
              {model} <Text dimColor>{profiles.join(', ')}</Text>
            </Text>
          ))}
        </Box>
      )}
      {analysis.antRxFails.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold dimColor>
            ANT+ radio
          </Text>
          {analysis.antRxFails.map((entry) => {
            const serious = entry.failures >= 100;
            const name = antNameOf(entry.channel);
            return (
              <Text key={entry.channel}>
                {'  '}
                {name ?? `chan ${entry.channel}`}{' '}
                <Text color={serious ? TIP_COLORS.serious : TIP_COLORS.warning}>
                  {serious ? '⚠⚠' : '⚠'} {entry.failures} Rx failures · last{' '}
                  {entry.lastEventTime ?? '?'}
                </Text>
              </Text>
            );
          })}
        </Box>
      )}
      {analysis.antDevices.length > 0 && analysis.antRxFails.length === 0 && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold dimColor>
            ANT+ channels
          </Text>
          {analysis.antDevices.map((device) => (
            <Text key={device.channel}>
              {'  '}
              {device.model ?? device.deviceId}{' '}
              <Text dimColor>chan {device.channel}</Text>
            </Text>
          ))}
        </Box>
      )}
      {trainerEvents > 0 && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold dimColor>
            Trainer / controller events
          </Text>
          {analysis.ftmsTrainerResets.length > 0 && (
            <Text>
              {'  '}
              <Text color={TIP_COLORS.serious}>
                ⚠⚠ {analysis.ftmsTrainerResets.length} FTMS trainer reset
                {analysis.ftmsTrainerResets.length === 1 ? '' : 's'}
              </Text>
            </Text>
          )}
          {analysis.ftmsResends.length > 0 && (
            <Text>
              {'  '}
              <Text color={TIP_COLORS.warning}>
                ⚠ {analysis.ftmsResends.length} FTMS resend
                {analysis.ftmsResends.length === 1 ? '' : 's'}
              </Text>
            </Text>
          )}
          {analysis.antFetTransferFails.length > 0 && (
            <Text>
              {'  '}
              <Text color={TIP_COLORS.warning}>
                ⚠ {analysis.antFetTransferFails.length} missed resistance change
                {analysis.antFetTransferFails.length === 1 ? '' : 's'} (ANT+
                FE-C)
              </Text>
            </Text>
          )}
          {analysis.antDisconnects.length > 0 && (
            <Text>
              {'  '}
              <Text color={TIP_COLORS.warning}>
                ⚠ {analysis.antDisconnects.length} ANT+ re-pair event
                {analysis.antDisconnects.length === 1 ? '' : 's'}
              </Text>
            </Text>
          )}
          {analysis.ucsDisconnects.length > 0 && (
            <Text>
              {'  '}
              {analysis.ucsDisconnects.length} UCS disconnect
              {analysis.ucsDisconnects.length === 1 ? '' : 's'}
            </Text>
          )}
          {analysis.bleUnpairAll.length > 0 && (
            <Text>
              {'  '}
              {analysis.bleUnpairAll.length} unpair-all event
              {analysis.bleUnpairAll.length === 1 ? '' : 's'}
            </Text>
          )}
        </Box>
      )}
      {analysis.companionApp.attempts > 0 && (
        <Text dimColor>
          {'  '}
          Companion app connected {analysis.companionApp.attempts} time
          {analysis.companionApp.attempts === 1 ? '' : 's'} · last{' '}
          {analysis.companionApp.lastEventTime ?? '?'}
        </Text>
      )}
    </SectionCard>
  );

  const gameData = analysis.gameData;
  const hasGameRows =
    Boolean(gameData.activityName) ||
    Boolean(gameData.groupEvent) ||
    Boolean(gameData.trainingPlan) ||
    Boolean(gameData.bikeId) ||
    gameData.rideOnCount > 0;

  const gameCard = hasGameRows ? (
    <SectionCard title="Game">
      {gameData.activityName !== undefined && (
        <FieldRow label="Activity:" value={gameData.activityName} />
      )}
      {gameData.groupEvent !== undefined && (
        <FieldRow
          label="Group Event:"
          value={
            gameData.groupSubgroup
              ? `${gameData.groupEvent} — ${gameData.groupSubgroup}`
              : gameData.groupEvent
          }
        />
      )}
      {gameData.trainingPlan !== undefined && (
        <FieldRow label="Training Plan:" value={gameData.trainingPlan} />
      )}
      <FieldRow label="Ride-ons:" value={String(gameData.rideOnCount)} />
      {gameData.bikeId !== undefined && (
        <FieldRow label="Bike ID:" value={gameData.bikeId} />
      )}
      {gameData.jerseyId !== undefined && (
        <FieldRow label="Jersey ID:" value={gameData.jerseyId} />
      )}
    </SectionCard>
  ) : null;

  // The Diagnostics tab shows the whole tip list — the Summary column caps
  // it at three so the footer always fits.
  const diagnosticsCard = (
    <SectionCard title="Diagnostics">
      {activeDiagnosis ? (
        <>
          <Text>
            {'  Performance Score: '}
            <Text
              bold
              color={TIP_COLORS[GRADE_SEVERITY[activeDiagnosis.grade]]}
            >
              {activeDiagnosis.score}/100 ({activeDiagnosis.grade} ·{' '}
              {GRADE_LABELS[activeDiagnosis.grade]})
            </Text>
          </Text>
          {activeDiagnosis.tips.map((tip) => (
            <Text key={tip.text}>
              {'  '}
              {tip.icon}{' '}
              <Text color={TIP_COLORS[tip.severity]}>{tip.text}</Text>
            </Text>
          ))}
          {(loadedAnalysis?.videoExcludedSamples ?? 0) > 0 && (
            <Text dimColor>
              {'  '}
              {loadedAnalysis?.videoExcludedSamples} video cooldown samples
              excluded from the score
            </Text>
          )}
        </>
      ) : (
        <Text dimColor>
          {'  '}No diagnosis — the log has no FPS data to score.
        </Text>
      )}
    </SectionCard>
  );

  const sectionView =
    tab === 'session' ? (
      analysis.launcherStats.isLauncherLog ? (
        launcherCard
      ) : (
        <Box flexDirection="column">
          {sessionCard}
          {gameCard}
        </Box>
      )
    ) : tab === 'network' ? (
      networkCard
    ) : tab === 'devices' ? (
      devicesCard
    ) : (
      diagnosticsCard
    );

  return (
    <Box flexDirection="column" paddingX={1} paddingBottom={1}>
      <Text>
        <Text color="cyan" bold>
          🚴 Zwift Log Parser v{version}
        </Text>
        {file && (
          <Text dimColor>
            {' · '}
            {headerFilePath} · {metadata?.logTime ?? ''}
          </Text>
        )}
        {watching && <Text color="green"> ● live</Text>}
        {watching && liveInfo && <Text dimColor> · {liveInfo}</Text>}
      </Text>
      {navStrip}

      {!loaded ? (
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor="#30363d"
          paddingX={1}
          marginTop={1}
          marginBottom={1}
        >
          <Text color="yellow">No log open — press p to open one.</Text>
        </Box>
      ) : tab !== 'summary' ? (
        sectionView
      ) : (
        <>
          <Box flexDirection="row" flexWrap="wrap">
            <HeroTile
              value={activeDiagnosis ? String(activeDiagnosis.score) : '—'}
              label={
                activeDiagnosis
                  ? `${activeWorld ? `${activeWorld[0]} · ` : ''}${activeDiagnosis.grade} · ${GRADE_LABELS[activeDiagnosis.grade]}`
                  : 'no score'
              }
              color={
                activeDiagnosis
                  ? TIP_COLORS[GRADE_SEVERITY[activeDiagnosis.grade]]
                  : 'gray'
              }
            />
            <HeroTile
              value={hasFps ? tileStats.avg.toFixed(1) : '—'}
              label={tileLabel('Avg FPS')}
              color="cyan"
            />
            <HeroTile
              value={hasFps ? String(Math.round(tileStats.p1)) : '—'}
              label={tileLabel('P1 FPS')}
              color="yellow"
            />
            <HeroTile
              value={hasFps ? String(Math.round(tileStats.p95)) : '—'}
              label={tileLabel('P95 FPS')}
              color="cyan"
            />
          </Box>

          {activeWorld ? (
            renderChartSection(layout.chartHeight)
          ) : layout.twoColumns ? (
            <Box flexDirection="row">
              {renderChartSection(layout.chartHeight)}
              {infoSection}
            </Box>
          ) : (
            <>
              {renderChartSection(layout.chartHeight)}
              {!layout.hideInfo && infoSection}
            </>
          )}

          {activeWorld &&
            visibleTips.map((tip) => (
              <Text key={tip.text}>
                {tip.icon}{' '}
                <Text color={TIP_COLORS[tip.severity]}>{tip.text}</Text>
              </Text>
            ))}
          {activeWorld && hiddenTipCount > 0 && (
            <Text dimColor>+{hiddenTipCount} more tips in the full report</Text>
          )}
        </>
      )}

      <Box>
        <Text dimColor>{helpLine}</Text>
      </Box>
      {status && (
        <Box>
          <Text color="green">✓ {status}</Text>
        </Box>
      )}
    </Box>
  );
}
