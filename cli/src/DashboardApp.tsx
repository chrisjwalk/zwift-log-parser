import React, { useState, type ReactNode } from 'react';
import { Box, Text, useInput, useStdout } from 'ink';
import * as asciichart from 'asciichart';
import {
  ZwiftLogParser,
  diagnoseSession,
  loadRecentLogs,
  saveRecentLog,
} from '@zwift-log-parser/core';
import { Banner } from './components/Banner.js';
import {
  GRADE_LABELS,
  GRADE_SEVERITY,
  TIP_COLORS,
} from './components/DiagnosticsPanel.js';
import { LogPicker } from './components/LogPicker.js';
import { dashboardLayout, type TerminalSize } from './dashboard-layout.js';
import { useLogAnalysis } from './use-log-analysis.js';
import type { AppOptions } from './App.js';

// ---------------------------------------------------------------------------
// One-screen dashboard — everything visible at once, sized to the terminal.
// Runs with no log loaded (placeholder tiles + built-in picker), so the app
// never hands the terminal back and forth to a separate prompt library.
//
// Navigation mirrors the HTML report's sections: a tab strip on top
// (Summary · Session · Network · Devices · Worlds, keys 1-5), each section
// rendered in its own bordered box like the report's cards. w drills the
// chart into one world full-width; Esc steps back up a level.
// ---------------------------------------------------------------------------

type TabId = 'summary' | 'session' | 'network' | 'devices' | 'worlds';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'session', label: 'Session' },
  { id: 'network', label: 'Network' },
  { id: 'devices', label: 'Devices' },
  { id: 'worlds', label: 'Worlds' },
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
      marginTop={1}
      marginBottom={1}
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
      {label.padEnd(16)}
      <Text color="cyan">{value}</Text>
    </Text>
  );
}

const HELP_LINE = 'q quit · 1-5 view · w world · p open · r report · j JSON';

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
  const [tab, setTab] = useState<TabId>('summary');
  const [worldIndex, setWorldIndex] = useState(-1); // -1 = whole session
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
      if (tab === 'worlds') {
        if (key.upArrow) {
          setWorldIndex((i) => Math.max(-1, i - 1));
          return;
        }
        if (key.downArrow) {
          setWorldIndex((i) => Math.min(worlds.length - 1, i + 1));
          return;
        }
        if (input === 'w') {
          // cycle among the worlds; arrows pick, w advances
          setWorldIndex((i) => (i + 1) % worlds.length);
          return;
        }
      }
      if (input === 'w' && tab === 'summary' && worlds.length > 0) {
        // cycle: whole session → world 1 → world 2 → … → whole session
        setWorldIndex((i) => {
          const next = i + 1;
          return next >= worlds.length ? -1 : next;
        });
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

  const termHeight = terminalSize?.height ?? stdout?.rows ?? 24;
  const termWidth = terminalSize?.width ?? stdout?.columns ?? 80;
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
    terminalSize ?? { width: termWidth, height: termHeight },
    activeDiagnosis?.tips.length ?? 0,
  );

  const navStrip = (
    <Box marginTop={1}>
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
      marginBottom={1}
    >
      <Text bold color={activeWorld ? 'magenta' : 'blue'}>
        {activeWorld ? `📍 ${activeWorld[0]}` : 'FPS — whole session'}
      </Text>
      {hasFps ? (
        <>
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
      marginBottom={1}
      width={layout.twoColumns ? layout.infoColumnWidth : undefined}
    >
      <SectionCard title="Session">
        <FieldRow label="Log Date/Time:" value={metadata?.logTime} />
        <FieldRow label="Duration:" value={analysis.sessionDuration} />
        <FieldRow label="GPU:" value={metadata?.gpu} />
        <FieldRow label="Resolution:" value={metadata?.resolution} />
        <FieldRow label="Shadow Res:" value={metadata?.shadowResolution} />
        <FieldRow label="Graphics:" value={metadata?.graphicsProfile} />
      </SectionCard>
      <SectionCard title="Network">
        {analysis.networkStats && (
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
        )}
      </SectionCard>
      <SectionCard title="Devices">
        {analysis.devices.map((device) => (
          <Text key={device.name}>
            {'  '}
            {device.name} <Text dimColor>{device.roles.join(', ')}</Text>
          </Text>
        ))}
      </SectionCard>
      {worlds.length === 0 && options.routes && analysis.worlds.length > 0 && (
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

  // --- Section tabs: one report-style card per section, full width ---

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
    </SectionCard>
  );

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
    </SectionCard>
  );

  const devicesCard = (
    <SectionCard title="Devices">
      {analysis.devices.length > 0 ? (
        analysis.devices.map((device) => (
          <Text key={device.name}>
            {'  '}
            {device.name} <Text dimColor>{device.roles.join(', ')}</Text>
          </Text>
        ))
      ) : (
        <Text dimColor>No devices paired in this session.</Text>
      )}
    </SectionCard>
  );

  const worldsCard = (
    <SectionCard title="Worlds">
      {worlds.length > 0 ? (
        worlds.map(([worldName, data], i) => {
          const stats = analysis.parser.calculateFpsStats(data.fps);
          const selected = i === worldIndex;
          return (
            <Text key={worldName}>
              {selected ? '▶ ' : '  '}
              <Text color={selected ? 'cyan' : undefined} bold={selected}>
                {worldName}
              </Text>
              <Text dimColor>
                {' — '}
                {analysis.parser.calculateDuration(
                  data.startTime,
                  data.endTime,
                )}{' '}
                · Min {Math.round(stats.min)} · P1 {Math.round(stats.p1)} · Avg{' '}
                {stats.avg.toFixed(1)} · P95 {Math.round(stats.p95)} · Max{' '}
                {Math.round(stats.max)} · {stats.count} samples · ↑↓ chart
              </Text>
            </Text>
          );
        })
      ) : (
        <Text dimColor>No world FPS data.</Text>
      )}
    </SectionCard>
  );

  const worldsTabChartHeight = Math.max(
    4,
    layout.chartHeight - 2 - worlds.length,
  );

  const sectionView =
    tab === 'session' ? (
      sessionCard
    ) : tab === 'network' ? (
      networkCard
    ) : tab === 'devices' ? (
      devicesCard
    ) : (
      <>
        {worldsCard}
        {activeWorld && renderChartSection(worldsTabChartHeight)}
      </>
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
              {infoSection}
            </>
          )}

          {activeDiagnosis &&
            activeDiagnosis.tips.map((tip) => (
              <Text key={tip.text}>
                {tip.icon}{' '}
                <Text color={TIP_COLORS[tip.severity]}>{tip.text}</Text>
              </Text>
            ))}
        </>
      )}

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
