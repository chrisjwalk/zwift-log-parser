import React, { useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import { ZwiftLogParser } from '@zwift-log-parser/core';
import { Banner } from './components/Banner.js';
import { MetadataPanel } from './components/MetadataPanel.js';
import { DevicesPanel } from './components/DevicesPanel.js';
import { WorldsPanel } from './components/WorldsPanel.js';
import { DiagnosticsPanel } from './components/DiagnosticsPanel.js';
import { FpsPanel } from './components/FpsPanel.js';
import { useLogAnalysis } from './use-log-analysis.js';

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

/**
 * Static renderer: one render, then exit. Byte-stable for scripts and CI —
 * the interactive experience lives in InteractiveApp.
 */
export function App({
  logfile,
  options,
  version,
  parserFactory = () => new ZwiftLogParser(),
}: AppProps) {
  const { exit } = useApp();
  const analysis = useLogAnalysis(logfile, options, parserFactory);

  useEffect(() => {
    exit();
  }, [exit]);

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

  // unreachable here — the static renderer always receives a logfile
  if (!analysis.content) return null;
  const { metadata, fps: entries, routes } = analysis.content;

  return (
    <Box flexDirection="column" paddingBottom={1}>
      <Banner version={version} />
      {options.metadata && (
        <MetadataPanel
          metadata={metadata}
          duration={analysis.sessionDuration}
          networkStats={analysis.networkStats}
        />
      )}
      {analysis.diagnosis && (
        <DiagnosticsPanel diagnosis={analysis.diagnosis} />
      )}
      {analysis.devices.length > 0 && (
        <DevicesPanel devices={analysis.devices} />
      )}
      {options.routes && analysis.worlds.length > 0 && (
        <WorldsPanel worlds={analysis.worlds} />
      )}
      {options.fps && (
        <FpsPanel
          entries={entries}
          worlds={analysis.worlds}
          worldFpsMap={analysis.worldFpsMap}
          parser={analysis.parser}
        />
      )}
      {options.routes &&
        routes.length === 0 &&
        analysis.worlds.length === 0 && (
          <Text color="yellow">No route/world data found in log file.</Text>
        )}
    </Box>
  );
}
