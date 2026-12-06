import React, { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Box, Text, useInput } from 'ink';
import * as fs from 'fs';
import * as path from 'path';
import * as asciichart from 'asciichart';
import {
  ZwiftLogParser,
  diagnoseSession,
  listLogFiles,
  loadConfig,
  matchFitFile,
  parseFit,
  parseLogTime,
  parseLogTimeToDate,
  loadRecentLogs,
  saveConfig,
  saveRecentLog,
  sortSessions,
  summarizeLog,
  type FitFile,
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

type TabId =
  | 'summary'
  | 'session'
  | 'performance'
  | 'network'
  | 'devices'
  | 'diagnostics';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'session', label: 'Session' },
  { id: 'performance', label: 'Performance' },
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
  activitiesDir?: string;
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
      {label.padEnd(17)}
      <Text color="cyan">{value}</Text>
    </Text>
  );
}

const HELP_LINE =
  'q quit · 1-5 view · a-z world · l live · p open · r report · j JSON';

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
  activitiesDir,
}: DashboardAppProps) {
  const [file, setFile] = useState<string | null>(logfile);
  const [pickerOpen, setPickerOpen] = useState(logfile === null);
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

  useInput(
    (input, key) => {
      // key.meta guard: Alt+q arrives as ESC+q — without it, alt-combos would
      // fire actions. Escape alone is deliberately NOT quit: real terminals
      // can inject stray ESC bytes during the raw-mode handshake, which must
      // not kill the dashboard.
      if (key.meta) return;
      if (input === 'q') {
        onExit();
        return;
      }
      if (tab === 'summary' && newestSessions.length > 0) {
        if (key.upArrow) {
          setSessionIndex((i) => Math.max(0, i - 1));
          return;
        }
        if (key.downArrow) {
          setSessionIndex((i) => Math.min(newestSessions.length - 1, i + 1));
          return;
        }
        if (key.return) {
          const session = newestSessions[Math.max(0, sessionIndex)];
          if (session && session.path) {
            setFile(session.path);
            setWorldIndex(-1);
            setStatus(`Opened ${session.logFileName}`);
          }
          return;
        }
      }
      if (input === 'l') {
        if (!file) {
          setStatus('Open a log file first (p)');
          return;
        }
        setWatching((value) => {
          const next = !value;
          saveConfig({ watch: next }, configFile);
          return next;
        });
        return;
      }
      if (input === 'p') {
        setPickerOpen(true);
        return;
      }
      if (input === 'r') {
        if (file) setStatus(onExportReport(file));
        else setStatus('Open a log file first (p)');
        return;
      }
      if (input === 'j') {
        if (file) setStatus(onExportJson(file));
        else setStatus('Open a log file first (p)');
        return;
      }
      if (/^[1-5]$/.test(input)) {
        const next = TABS[Number(input) - 1];
        if (next) {
          setTab(next.id);
          setWorldIndex(-1);
        }
        return;
      }
      // World letters work from any tab: a = whole session, b-z = worlds.
      // They always land on the Summary with the selection applied.
      if (/^[a-z]$/.test(input)) {
        const letter = input.toLowerCase();
        if (letter === 'a') {
          setTab('summary');
          setWorldIndex(-1);
          return;
        }
        const index = letter.charCodeAt(0) - 'b'.charCodeAt(0);
        if (index >= 0 && index < worlds.length) {
          setTab('summary');
          setWorldIndex(index);
        }
        return;
      }
      if (key.escape) {
        if (worldIndex >= 0) setWorldIndex(-1);
        else setTab('summary');
      }
    },
    { isActive: !pickerOpen },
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

  const [fitData, setFitData] = useState<FitFile | null>(null);

  // Match the open log to its .fit activity file and parse the telemetry.
  useEffect(() => {
    let cancelled = false;
    setFitData(null);
    const logTime = analysis.content?.metadata?.logTime;
    if (file && activitiesDir && logTime) {
      const logDate = parseLogTimeToDate(logTime);
      const match = logDate ? matchFitFile(activitiesDir, logDate) : null;
      if (match) {
        // an exact-size copy: Buffer.buffer can expose the whole pool
        parseFit(Uint8Array.from(fs.readFileSync(match)).buffer)
          .then((fit) => {
            if (!cancelled) setFitData(fit);
          })
          .catch(() => {});
      }
    }
    return () => {
      cancelled = true;
    };
  }, [file, activitiesDir, analysis.content?.metadata?.logTime]);

  const fitSession = fitData?.sessions[0];
  const powerSeries = (fitData?.records ?? [])
    .filter((record) => record.power !== undefined)
    .map((record) => record.power as number);
  const heartRateSeries = (fitData?.records ?? [])
    .filter((record) => record.heartRate !== undefined)
    .map((record) => record.heartRate as number);
  const cadenceSeries = (fitData?.records ?? [])
    .filter((record) => record.cadence !== undefined)
    .map((record) => record.cadence as number);
  const speedSeries = (fitData?.records ?? [])
    .filter((record) => record.speed !== undefined)
    .map((record) => record.speed as number);
  const hasPowerData = powerSeries.some((value) => value > 0);
  const hasHeartRateData = heartRateSeries.some((value) => value > 0);
  const hasCadenceData = cadenceSeries.some((value) => value > 0);
  const hasSpeedData = speedSeries.some((value) => value > 0);

  const performanceSummaryCard = fitSession ? (
    <SectionCard title="Performance">
      <FieldRow
        label="Distance:"
        value={
          fitSession.totalDistance !== undefined
            ? `${fitSession.totalDistance.toFixed(1)} m`
            : undefined
        }
      />
      {hasPowerData && (
        <FieldRow
          label="Power:"
          value={
            fitSession.avgPower !== undefined
              ? `${fitSession.avgPower} / ${fitSession.maxPower} W`
              : undefined
          }
        />
      )}
      {hasHeartRateData && (
        <FieldRow
          label="Heart Rate:"
          value={
            fitSession.avgHeartRate !== undefined
              ? `${fitSession.avgHeartRate} / ${fitSession.maxHeartRate} bpm`
              : undefined
          }
        />
      )}
      <FieldRow
        label="Calories:"
        value={
          fitSession.totalCalories !== undefined
            ? String(fitSession.totalCalories)
            : undefined
        }
      />
    </SectionCard>
  ) : null;

  const termHeight = terminalSize?.height ?? liveSize.rows ?? 24;
  const termWidth = terminalSize?.width ?? liveSize.columns ?? 80;
  const loaded = analysis.content !== null;
  const metadata = analysis.content?.metadata;
  const entries = analysis.content?.fps ?? [];
  const worlds = options.fps ? [...analysis.worldFpsMap.entries()] : [];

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
  const activeDiagnosis = worldDiagnosis ?? analysis.diagnosis;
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
      id: 'performance',
      rows: fitSession ? 3 + 2 : 0,
    },
    {
      id: 'diagnostics',
      rows: activeDiagnosis
        ? 3 + tipRows + (analysis.videoExcludedSamples > 0 ? 1 : 0)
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
            recentLogs={loadRecentLogs(recentLogsPath)}
            onPick={(picked) => {
              setFile(picked);
              saveRecentLog(picked, recentLogsPath);
              setPickerOpen(false);
              setStatus(null);
              setWorldIndex(-1);
            }}
            onCancel={() => setPickerOpen(false)}
            onQuit={onExit}
            onSetDefaultDir={(dir) => {
              saveConfig({ logsDir: dir });
              setPickerOpen(false);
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
                {String.fromCharCode(97 + i + 1)} {worldName}
              </Text>
            </Text>
          ))}
        </Text>
      )}
    </Box>
  );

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
      {shownInfoCards.has('performance') && performanceSummaryCard}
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
          {analysis.videoExcludedSamples > 0 && (
            <Text dimColor>
              {analysis.videoExcludedSamples} video cooldown samples excluded
              from the score
            </Text>
          )}
        </SectionCard>
      )}
      {shownInfoCards.has('session') && (
        <SectionCard title="Session">
          <FieldRow label="Log Date/Time:" value={metadata?.logTime} />
          <FieldRow label="Duration:" value={analysis.sessionDuration} />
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
      <FieldRow label="Duration:" value={analysis.sessionDuration} />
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
        <Text marginTop={1}>
          {'  '}
          <Text color={TIP_COLORS.serious}>
            ⚠ {analysis.latencyTestFailures.length} latency threshold test
            {analysis.latencyTestFailures.length === 1 ? '' : 's'} failed
          </Text>
        </Text>
      )}
      {analysis.worldClockOffsets.length > 0 && (
        <Text dimColor marginTop={1}>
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
        <Text dimColor marginTop={1}>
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

<<<<<<< HEAD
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
          {analysis.videoExcludedSamples > 0 && (
            <Text dimColor>
              {'  '}
              {analysis.videoExcludedSamples} video cooldown samples excluded
              from the score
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

  const fitSession = fitData?.sessions[0];

  const renderFitChart = (label: string, values: number[], color: string) => (
    <Box flexDirection="column">
      <Text color={color} bold>
        {label}
      </Text>
      <Text color={color}>
        {asciichart.plot(analysis.parser.downsampleData(values, 50), {
          height: 6,
        })}
      </Text>
    </Box>
  );

  const performanceCard = fitData && (
    <SectionCard title="Performance — .fit activity">
      {fitSession ? (
        <>
          <FieldRow
            label="Distance:"
            value={
              fitSession.totalDistance !== undefined
                ? `${fitSession.totalDistance.toFixed(1)} m`
                : undefined
            }
          />
          <FieldRow
            label="Elapsed:"
            value={
              fitSession.totalElapsedTime !== undefined
                ? `${Math.round(fitSession.totalElapsedTime)} s`
                : undefined
            }
          />
          {hasPowerData && (
            <FieldRow
              label="Avg / Max Power:"
              value={
                fitSession.avgPower !== undefined
                  ? `${fitSession.avgPower} / ${fitSession.maxPower} W`
                  : undefined
              }
            />
          )}
          {hasHeartRateData && (
            <FieldRow
              label="Avg / Max HR:"
              value={
                fitSession.avgHeartRate !== undefined
                  ? `${fitSession.avgHeartRate} / ${fitSession.maxHeartRate} bpm`
                  : undefined
              }
            />
          )}
          {hasCadenceData && (
            <FieldRow
              label="Avg Cadence:"
              value={
                fitSession.avgCadence !== undefined
                  ? `${fitSession.avgCadence} rpm`
                  : undefined
              }
            />
          )}
          <FieldRow
            label="Ascent:"
            value={
              fitSession.totalAscent !== undefined
                ? `${fitSession.totalAscent} m`
                : undefined
            }
          />
          <FieldRow
            label="Calories:"
            value={
              fitSession.totalCalories !== undefined
                ? String(fitSession.totalCalories)
                : undefined
            }
          />
          {hasPowerData && renderFitChart('Power (W)', powerSeries, 'yellow')}
          {hasHeartRateData &&
            renderFitChart('Heart rate (bpm)', heartRateSeries, 'red')}
          {hasCadenceData &&
            renderFitChart('Cadence (rpm)', cadenceSeries, 'green')}
          {hasSpeedData && renderFitChart('Speed (m/s)', speedSeries, 'blue')}
        </>
      ) : (
        <Text dimColor>No session summary in this activity file.</Text>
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
          {performanceCard}
        </Box>
      )
    ) : tab === 'performance' ? (
      (performanceCard ?? (
        <SectionCard title="Performance">
          <Text dimColor>
            No matching .fit activity for this log - ride files live in the
            activities directory (see --activities-dir).
          </Text>
        </SectionCard>
      ))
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
            {file} · {metadata?.logTime ?? ''}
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
        <Text dimColor>{HELP_LINE}</Text>
      </Box>
      {status && (
        <Box>
          <Text color="green">✓ {status}</Text>
        </Box>
      )}
    </Box>
  );
}
