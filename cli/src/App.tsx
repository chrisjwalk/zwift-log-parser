import React, { useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import { ZwiftLogParser, diagnoseSession } from '@zwift-log-parser/core';
import { Banner } from './components/Banner.js';
import { MetadataPanel } from './components/MetadataPanel.js';
import { DevicesPanel } from './components/DevicesPanel.js';
import { WorldsPanel } from './components/WorldsPanel.js';
import { DiagnosticsPanel } from './components/DiagnosticsPanel.js';
import { FpsPanel, type WorldFpsData } from './components/FpsPanel.js';

export interface AppOptions {
  fps: boolean;
  routes: boolean;
  metadata: boolean;
}

interface AppProps {
  logfile: string;
  options: AppOptions;
  version: string;
  parserFactory?: () => ZwiftLogParser;
}

export function App({
  logfile,
  options,
  version,
  parserFactory = () => new ZwiftLogParser(),
}: AppProps) {
  const { exit } = useApp();

  let error: string | null = null;
  let content: ReturnType<ZwiftLogParser['parseFile']> | null = null;
  let worlds: ReturnType<ZwiftLogParser['parseWorlds']> = [];
  let worldFpsMap = new Map<string, WorldFpsData>();
  let devices: ReturnType<ZwiftLogParser['parseDevices']> = [];
  let networkStats: ReturnType<ZwiftLogParser['parseNetworkStats']> | undefined;
  const parser = parserFactory();

  try {
    content = parser.parseFile(logfile);
    const rawContent = parser.readFile(logfile);
    worlds = parser.parseWorlds(rawContent, content.routes);
    devices = parser.parseDevices(rawContent);
    networkStats = parser.parseNetworkStats(rawContent);
    if (options.fps) worldFpsMap = parser.parseFpsPerWorld(rawContent);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  useEffect(() => {
    exit();
  }, [exit]);

  if (error) {
    return (
      <Box>
        <Text color="red" bold>
          Error:{' '}
        </Text>
        <Text color="red">{error}</Text>
      </Box>
    );
  }

  if (!content) return null;
  const { metadata, fps: entries, routes } = content;

  const sessionDuration =
    entries.length > 0
      ? parser.calculateDuration(
          entries[0].timestamp,
          entries[entries.length - 1].timestamp,
        )
      : undefined;

  const diagnosis =
    entries.length > 0
      ? diagnoseSession({
          fps: parser.calculateFpsStats(entries.map((entry) => entry.fps)),
          metadata,
          networkStats,
        })
      : undefined;

  return (
    <Box flexDirection="column" paddingBottom={1}>
      <Banner version={version} />
      {options.metadata && (
        <MetadataPanel
          metadata={metadata}
          duration={sessionDuration}
          networkStats={networkStats}
        />
      )}
      {diagnosis && <DiagnosticsPanel diagnosis={diagnosis} />}
      {devices.length > 0 && <DevicesPanel devices={devices} />}
      {options.routes && worlds.length > 0 && <WorldsPanel worlds={worlds} />}
      {options.fps && (
        <FpsPanel
          entries={entries}
          worlds={worlds}
          worldFpsMap={worldFpsMap}
          parser={parser}
        />
      )}
      {options.routes && routes.length === 0 && worlds.length === 0 && (
        <Text color="yellow">No route/world data found in log file.</Text>
      )}
    </Box>
  );
}
