import React, { useState } from 'react';
import { Box, Text, useInput, useStdout } from 'ink';
import * as asciichart from 'asciichart';
import {
  ZwiftLogParser,
  diagnoseSession,
  loadRecentLogs,
  saveRecentLog,
} from '@zwift-log-parser/core';
import { Banner } from './components/Banner.js';
import { DetailPanels } from './components/DetailPanels.js';
import {
  GRADE_LABELS,
  GRADE_SEVERITY,
  TIP_COLORS,
} from './components/DiagnosticsPanel.js';
import { LogPicker } from './components/LogPicker.js';
import {
  dashboardLayout,
  estimateDetailRows,
  type TerminalSize,
} from './dashboard-layout.js';
import { useLogAnalysis } from './use-log-analysis.js';
import type { AppOptions } from './App.js';

// ---------------------------------------------------------------------------
// One-screen dashboard — everything visible at once, sized to the terminal.
// Runs with no log loaded (placeholder tiles + built-in picker), so the app
// never hands the terminal back and forth to a separate prompt library.
// Views: dashboard (default), world drill-down (w / 1-9, esc back), and the
// full detail panels (d, ↑↓ scroll, esc back). Keys are actions only.
// ---------------------------------------------------------------------------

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
      marginBottom={1}
    >
      <Text bold color={color}>
        {value}
      </Text>
      <Text dimColor>{label}</Text>
    </Box>
  );
}

interface InfoSectionProps {
  title: string;
  lines: string[];
}

function InfoSection({ title, lines }: InfoSectionProps) {
  const visible = lines.filter((line) => line.length > 0);
  if (visible.length === 0) return null;
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text bold dimColor>
        {title}
      </Text>
      {visible.map((line) => (
        <Text key={line}>
          {'  '}
          {line}
        </Text>
      ))}
    </Box>
  );
}

const HELP_LINE = 'q quit · w world · d details · p open · r report · j JSON';
const DETAIL_HELP_LINE =
  '↑↓ scroll · esc dashboard · r report · j JSON · p open · q quit';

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
}: DashboardAppProps) {
  const [file, setFile] = useState<string | null>(logfile);
  const [pickerOpen, setPickerOpen] = useState(logfile === null);
  const [view, setView] = useState<'dashboard' | 'detail'>('dashboard');
  const [worldIndex, setWorldIndex] = useState(-1); // -1 = whole session
  const [detailScroll, setDetailScroll] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  const analysis = useLogAnalysis(file ?? undefined, options, parserFactory);
  const { stdout } = useStdout();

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
      if (input === 'd') {
        if (!file) {
          setStatus('Open a log file first (p)');
          return;
        }
        setView((v) => (v === 'dashboard' ? 'detail' : 'dashboard'));
        setDetailScroll(0);
        return;
      }
      if (view === 'detail') {
        if (key.upArrow) {
          setDetailScroll((s) => Math.max(0, s - 3));
          return;
        }
        if (key.downArrow) {
          setDetailScroll((s) => s + 3);
          return;
        }
        if (key.escape) {
          setView('dashboard');
          return;
        }
      }
      if (input === 'w') {
        // cycle: whole session → world 1 → world 2 → … → whole session
        setWorldIndex((i) => {
          if (worlds.length === 0) return i;
          const next = i + 1;
          return next >= worlds.length ? -1 : next;
        });
        return;
      }
      if (/^[1-9]$/.test(input)) {
        const index = Number(input) - 1;
        if (index < worlds.length) setWorldIndex(index);
        return;
      }
      if (key.escape && worldIndex >= 0) {
        setWorldIndex(-1);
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

  const termHeight = terminalSize?.height ?? stdout?.rows ?? 24;
  const loaded = analysis.content !== null;
  const metadata = analysis.content?.metadata;
  const entries = analysis.content?.fps ?? [];
  const worlds = options.fps ? [...analysis.worldFpsMap.entries()] : [];

  // Placeholder mode never asks the parser for stats — no log, no chart.
  const sessionFps = analysis.content
    ? analysis.parser.calculateFpsStats(entries.map((entry) => entry.fps))
    : { avg: 0, min: 0, max: 0, p1: 0, p95: 0, count: 0 };
  const hasFps = options.fps && sessionFps.count > 0;

  const activeWorld =
    worldIndex >= 0 && worldIndex < worlds.length ? worlds[worldIndex] : null;
  const chartStats = activeWorld
    ? analysis.parser.calculateFpsStats(activeWorld[1].fps)
    : sessionFps;
  const chartData = activeWorld
    ? activeWorld[1].fps
    : entries.map((e) => e.fps);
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

  const layout = dashboardLayout(
    terminalSize ?? {
      width: stdout?.columns ?? 80,
      height: termHeight,
    },
    activeDiagnosis?.tips.length ?? 0,
  );

  // Full detail view — the static panels, scrolled to fit
  if (view === 'detail' && analysis.content) {
    const detailHeight = Math.max(4, termHeight - 4);
    const estimate = estimateDetailRows(options, {
      tips: analysis.diagnosis?.tips.length ?? 0,
      devices: analysis.devices.length,
      worlds: analysis.worlds.length,
      activities: analysis.worlds.reduce(
        (sum, world) => sum + world.activities.length,
        0,
      ),
      fpsEntries: entries.length,
    });
    const maxScroll = Math.max(0, estimate - detailHeight);
    const scroll = Math.min(detailScroll, maxScroll);
    return (
      <Box flexDirection="column" paddingX={1} paddingBottom={1}>
        <Banner version={version} />
        {file && <Text dimColor>{file}</Text>}
        <Box
          height={detailHeight}
          overflowY="hidden"
          overflowX="hidden"
          flexDirection="column"
        >
          <Box marginTop={-scroll} flexDirection="column">
            <DetailPanels options={options} analysis={analysis} />
          </Box>
        </Box>
        <Box marginTop={1}>
          <Text dimColor>{DETAIL_HELP_LINE}</Text>
        </Box>
        {status && (
          <Box marginTop={1}>
            <Text color="green">✓ {status}</Text>
          </Box>
        )}
      </Box>
    );
  }

  const chartTitle = activeWorld
    ? `📍 ${activeWorld[0]}`
    : 'FPS — whole session';

  const chart = hasFps
    ? asciichart.plot(
        [analysis.parser.downsampleData(chartData, layout.chartWidth)],
        {
          height: layout.chartHeight,
          min: Math.floor(chartStats.min) - 5,
          max: Math.ceil(chartStats.max) + 5,
        },
      )
    : '';

  const chartSection = (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="#30363d"
      paddingX={1}
      flexGrow={1}
      marginRight={layout.twoColumns ? 1 : 0}
      marginBottom={1}
    >
      <Text bold color={activeWorld ? 'magenta' : 'blue'}>
        {chartTitle}
      </Text>
      {hasFps ? (
        <>
          <Text color={activeWorld ? 'magenta' : 'cyan'}>{chart}</Text>
          {activeWorld ? (
            <Text dimColor>
              {analysis.parser.calculateDuration(
                activeWorld[1].startTime,
                activeWorld[1].endTime,
              )}{' '}
              · Min {Math.round(chartStats.min)} · P1{' '}
              {Math.round(chartStats.p1)} · Avg {chartStats.avg.toFixed(1)} ·
              P95 {Math.round(chartStats.p95)} · Max{' '}
              {Math.round(chartStats.max)} · {chartStats.count} samples · w next
              · esc back
            </Text>
          ) : (
            <Text dimColor>
              {entries[0].timestamp} — {entries[entries.length - 1].timestamp} ·{' '}
              {sessionFps.count} samples
              {worlds.length > 1 ? ' · w drills into worlds' : ''}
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
      borderStyle="round"
      borderColor="#30363d"
      paddingX={1}
      marginBottom={1}
      width={layout.twoColumns ? layout.infoColumnWidth : undefined}
    >
      <InfoSection
        title="Session"
        lines={[
          metadata?.logTime ?? '',
          analysis.sessionDuration ?? '',
          [metadata?.gpu, metadata?.graphicsProfile]
            .filter(Boolean)
            .join(' · '),
          [metadata?.resolution, metadata?.shadowResolution]
            .filter(Boolean)
            .join(' · '),
        ]}
      />
      {analysis.networkStats && (
        <InfoSection
          title="Network"
          lines={[
            `TCP ${analysis.networkStats.tcpDisconnects} · UDP ${analysis.networkStats.udpTimeouts}`,
          ]}
        />
      )}
      <InfoSection
        title="Devices"
        lines={[analysis.devices.map((device) => device.name).join(', ')]}
      />
      {worlds.length === 0 && options.routes && analysis.worlds.length > 0 && (
        <InfoSection
          title="Worlds"
          lines={analysis.worlds.map(
            (world) =>
              `${world.name} — ${world.activities
                .map((activity) => {
                  const duration = analysis.parser.calculateDuration(
                    activity.startTime,
                    activity.endTime,
                  );
                  return duration === 'unknown'
                    ? activity.name
                    : `${activity.name} ${duration}`;
                })
                .join(' · ')}`,
          )}
        />
      )}
      {!loaded && <Text dimColor>Open a log file to see its details.</Text>}
    </Box>
  );

  return (
    <Box flexDirection="column" paddingX={1} paddingBottom={1}>
      <Banner version={version} />
      {file && (
        <Text dimColor>
          {file} · {metadata?.logTime ?? ''}
        </Text>
      )}
      {pickerOpen && (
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
          />
        </Box>
      )}
      {worlds.length > 0 && (
        <Box marginTop={1}>
          <Text bold dimColor>
            Worlds
          </Text>
          {worlds.map(([worldName], i) => (
            <Text key={worldName}>
              {'  '}
              <Text
                color={i === worldIndex ? 'magenta' : undefined}
                bold={i === worldIndex}
              >
                {i + 1}. {worldName}
              </Text>
            </Text>
          ))}
        </Box>
      )}

      <Box flexDirection="row" flexWrap="wrap" marginTop={1}>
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

      {layout.twoColumns ? (
        <Box flexDirection="row">
          {chartSection}
          {infoSection}
        </Box>
      ) : (
        <>
          {chartSection}
          {infoSection}
        </>
      )}

      {activeDiagnosis &&
        activeDiagnosis.tips.map((tip) => (
          <Text key={tip.text}>
            {tip.icon} <Text color={TIP_COLORS[tip.severity]}>{tip.text}</Text>
          </Text>
        ))}

      <Box marginTop={1}>
        <Text dimColor>{HELP_LINE}</Text>
      </Box>
      {status && (
        <Box marginTop={1}>
          <Text color="green">✓ {status}</Text>
        </Box>
      )}
    </Box>
  );
}
