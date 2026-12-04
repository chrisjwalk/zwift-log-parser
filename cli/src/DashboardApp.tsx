import React, { useState } from 'react';
import { Box, Text, useInput, useStdout } from 'ink';
import * as asciichart from 'asciichart';
import {
  ZwiftLogParser,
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
// Keys are actions only: q quit · p open · r report · j JSON.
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

const HELP_LINE = 'q quit · r report · j JSON · p open';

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

  const loaded = analysis.content !== null;
  const metadata = analysis.content?.metadata;
  const entries = analysis.content?.fps ?? [];
  const worlds = options.fps ? [...analysis.worldFpsMap.entries()] : [];
  const layout = dashboardLayout(
    terminalSize ?? {
      width: stdout?.columns ?? 80,
      height: stdout?.rows ?? 24,
    },
    analysis.diagnosis?.tips.length ?? 0,
    worlds.length,
  );

  // Placeholder mode never asks the parser for stats — no log, no chart.
  const sessionFps = analysis.content
    ? analysis.parser.calculateFpsStats(entries.map((entry) => entry.fps))
    : { avg: 0, min: 0, max: 0, p1: 0, p95: 0, count: 0 };
  const hasFps = options.fps && sessionFps.count > 0;

  const scoreColor = analysis.diagnosis
    ? TIP_COLORS[GRADE_SEVERITY[analysis.diagnosis.grade]]
    : 'gray';

  const chart = hasFps
    ? asciichart.plot(
        [
          analysis.parser.downsampleData(
            entries.map((entry) => entry.fps),
            layout.chartWidth,
          ),
        ],
        {
          height: layout.overallChartHeight,
          min: Math.floor(sessionFps.min) - 5,
          max: Math.ceil(sessionFps.max) + 5,
        },
      )
    : '';

  const worldBlocks = worlds.map(([worldName, data]) => {
    const stats = analysis.parser.calculateFpsStats(data.fps);
    const worldChart = asciichart.plot(
      [analysis.parser.downsampleData(data.fps, layout.chartWidth)],
      {
        height: layout.worldChartHeight,
        min: Math.floor(stats.min) - 5,
        max: Math.ceil(stats.max) + 5,
      },
    );
    const duration = analysis.parser.calculateDuration(
      data.startTime,
      data.endTime,
    );
    return (
      <Box key={worldName} flexDirection="column" marginTop={1}>
        <Text color="blue" bold>
          {'  📍 '}
          {worldName}
        </Text>
        <Text color="blue">{worldChart}</Text>
        <Text dimColor>
          {duration} · Min {Math.round(stats.min)} · P1 {Math.round(stats.p1)} ·
          Avg {stats.avg.toFixed(1)} · P95 {Math.round(stats.p95)} · Max{' '}
          {Math.round(stats.max)} · {stats.count} samples
        </Text>
      </Box>
    );
  });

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
      <Text bold color="blue">
        FPS — whole session
      </Text>
      {hasFps ? (
        <>
          <Text color="cyan">{chart}</Text>
          <Text dimColor>
            {entries[0].timestamp} — {entries[entries.length - 1].timestamp} ·{' '}
            {sessionFps.count} samples
          </Text>
          {worldBlocks.length > 0 && (
            <>
              <Text bold color="magenta">
                Per-world FPS
              </Text>
              {worldBlocks}
            </>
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
      {options.routes && !options.fps && (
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
            }}
            onCancel={() => setPickerOpen(false)}
            onQuit={onExit}
          />
        </Box>
      )}
      <Box flexDirection="row" flexWrap="wrap" marginTop={1}>
        <HeroTile
          value={analysis.diagnosis ? String(analysis.diagnosis.score) : '—'}
          label={
            analysis.diagnosis
              ? `${analysis.diagnosis.grade} · ${GRADE_LABELS[analysis.diagnosis.grade]}`
              : 'no score'
          }
          color={scoreColor}
        />
        <HeroTile
          value={hasFps ? sessionFps.avg.toFixed(1) : '—'}
          label="Avg FPS"
          color="cyan"
        />
        <HeroTile
          value={hasFps ? String(Math.round(sessionFps.p1)) : '—'}
          label="P1 FPS"
          color="yellow"
        />
        <HeroTile
          value={hasFps ? String(Math.round(sessionFps.p95)) : '—'}
          label="P95 FPS"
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

      {analysis.diagnosis &&
        analysis.diagnosis.tips.map((tip) => (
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
