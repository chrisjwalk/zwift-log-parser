import React from 'react';
import { Text } from 'ink';
import type { AppOptions } from '../App.js';
import type { LogAnalysis, ParseResult } from '../use-log-analysis.js';
import { DevicesPanel } from './DevicesPanel.js';
import { DiagnosticsPanel } from './DiagnosticsPanel.js';
import { FpsPanel } from './FpsPanel.js';
import { MetadataPanel } from './MetadataPanel.js';
import { WorldsPanel } from './WorldsPanel.js';

// ---------------------------------------------------------------------------
// The full vertical detail panels — the static renderer's output, byte for
// byte — reused by the interactive app's detail view so the two can never
// drift apart.
// ---------------------------------------------------------------------------

export type LoadedAnalysis = LogAnalysis & {
  error: null;
  content: ParseResult;
};

interface DetailPanelsProps {
  options: AppOptions;
  analysis: LoadedAnalysis;
}

export function DetailPanels({ options, analysis }: DetailPanelsProps) {
  const { metadata, fps: entries, routes } = analysis.content;

  return (
    <>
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
      <DevicesPanel
        devices={analysis.devices}
        zpDevices={analysis.zpDevices}
        antDevices={analysis.antDevices}
        antRxFails={analysis.antRxFails}
        antFetTransferFails={analysis.antFetTransferFails}
        antDisconnects={analysis.antDisconnects}
        ftmsResends={analysis.ftmsResends}
        ftmsTrainerResets={analysis.ftmsTrainerResets}
        ucsDisconnects={analysis.ucsDisconnects}
        bleUnpairAll={analysis.bleUnpairAll}
        companionApp={analysis.companionApp}
      />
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
    </>
  );
}
