import React, { useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import { ZwiftLogParser } from '@zwift-log-parser/core';
import { Banner } from './components/Banner.js';
import { DetailPanels } from './components/DetailPanels.js';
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
 * the interactive experience lives in DashboardApp.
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

  if (analysis.error !== null) {
    return (
      <Box>
        <Text color="red" bold>
          Error:{' '}
        </Text>
        <Text color="red">{analysis.error}</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" paddingBottom={1}>
      <Banner version={version} />
      <DetailPanels options={options} analysis={analysis} />
    </Box>
  );
}
