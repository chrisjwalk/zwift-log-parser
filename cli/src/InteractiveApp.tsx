import React, { useEffect, useReducer, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { ZwiftLogParser } from '@zwift-log-parser/core';
import { Banner } from './components/Banner.js';
import { MetadataPanel } from './components/MetadataPanel.js';
import { DevicesPanel } from './components/DevicesPanel.js';
import { WorldsPanel } from './components/WorldsPanel.js';
import { DiagnosticsPanel } from './components/DiagnosticsPanel.js';
import { FpsPanel, FPS_SCROLL_WINDOW } from './components/FpsPanel.js';
import { PanelFrame } from './components/PanelFrame.js';
import { useLogAnalysis } from './use-log-analysis.js';
import {
  INITIAL_TUI_STATE,
  tuiReducer,
  visiblePanels,
  type PanelId,
} from './tui-state.js';
import type { AppOptions } from './App.js';

// ---------------------------------------------------------------------------
// Live TUI: the same panels as the static renderer, plus keyboard navigation.
// Exiting hands a reason back to main.tsx, which either quits or runs the
// file picker again (re-parse on selection).
// ---------------------------------------------------------------------------

export type TuiExitReason = 'quit' | 'repick';

interface InteractiveAppProps {
  logfile: string;
  options: AppOptions;
  version: string;
  parserFactory?: () => ZwiftLogParser;
  /** Returns a status message shown in the footer. */
  onExportReport: (logfile: string) => string;
  /** Returns a status message shown in the footer. */
  onExportJson: (logfile: string) => string;
  onExit: (reason: TuiExitReason) => void;
}

const HELP_LINE =
  'arrows: move panels (FPS panel: ↑↓ scroll) · 1-9: jump · tab: next · r: report · j: JSON · p: pick · q: quit';

export function InteractiveApp({
  logfile,
  options,
  version,
  parserFactory = () => new ZwiftLogParser(),
  onExportReport,
  onExportJson,
  onExit,
}: InteractiveAppProps) {
  const analysis = useLogAnalysis(logfile, options, parserFactory);
  // Panels are derived from the first analysis pass via the lazy initializer
  // so they exist on the very first paint — the effect below only re-syncs
  // them when the log file changes (re-pick).
  const [state, dispatch] = useReducer(tuiReducer, undefined, () => ({
    ...INITIAL_TUI_STATE,
    panels: visiblePanels({
      metadata: options.metadata,
      routes: options.routes,
      fps: options.fps,
      hasDiagnosis: Boolean(analysis.diagnosis),
      hasDevices: analysis.devices.length > 0,
      hasWorlds: analysis.worlds.length > 0,
    }),
  }));
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    dispatch({
      type: 'set-panels',
      panels: visiblePanels({
        metadata: options.metadata,
        routes: options.routes,
        fps: options.fps,
        hasDiagnosis: Boolean(analysis.diagnosis),
        hasDevices: analysis.devices.length > 0,
        hasWorlds: analysis.worlds.length > 0,
      }),
    });
  }, [options, analysis]);

  const focusedPanel: PanelId | undefined = state.panels[state.focused];
  const fpsFocused = focusedPanel === 'fps';

  useInput((input, key) => {
    if (key.escape) {
      onExit('quit');
      return;
    }
    if (key.upArrow) {
      if (fpsFocused) dispatch({ type: 'scroll-up' });
      else dispatch({ type: 'focus-prev' });
      return;
    }
    if (key.downArrow) {
      if (fpsFocused) dispatch({ type: 'scroll-down' });
      else dispatch({ type: 'focus-next' });
      return;
    }
    if (key.leftArrow) {
      dispatch({ type: 'focus-prev' });
      return;
    }
    if (key.rightArrow || key.tab) {
      dispatch(key.shift ? { type: 'focus-prev' } : { type: 'focus-next' });
      return;
    }
    if (input === 'q') {
      onExit('quit');
      return;
    }
    if (input === 'p') {
      onExit('repick');
      return;
    }
    if (input === 'r') {
      setStatus(onExportReport(logfile));
      return;
    }
    if (input === 'j') {
      setStatus(onExportJson(logfile));
      return;
    }
    if (/^[1-9]$/.test(input)) {
      const index = Number(input) - 1;
      if (index < state.panels.length) {
        dispatch({ type: 'focus-index', index });
      }
    }
  });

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

  const { metadata, fps: entries, routes } = analysis.content;

  return (
    <Box flexDirection="column" paddingBottom={1}>
      <Banner version={version} />
      {options.metadata && (
        <PanelFrame focused={focusedPanel === 'metadata'}>
          <MetadataPanel
            metadata={metadata}
            duration={analysis.sessionDuration}
            networkStats={analysis.networkStats}
          />
        </PanelFrame>
      )}
      {analysis.diagnosis && (
        <PanelFrame focused={focusedPanel === 'diagnostics'}>
          <DiagnosticsPanel diagnosis={analysis.diagnosis} />
        </PanelFrame>
      )}
      {analysis.devices.length > 0 && (
        <PanelFrame focused={focusedPanel === 'devices'}>
          <DevicesPanel devices={analysis.devices} />
        </PanelFrame>
      )}
      {options.routes && analysis.worlds.length > 0 && (
        <PanelFrame focused={focusedPanel === 'worlds'}>
          <WorldsPanel worlds={analysis.worlds} />
        </PanelFrame>
      )}
      {options.fps && (
        <PanelFrame focused={fpsFocused}>
          <FpsPanel
            entries={entries}
            worlds={analysis.worlds}
            worldFpsMap={analysis.worldFpsMap}
            parser={analysis.parser}
            scrollOffset={fpsFocused ? state.fpsScroll : 0}
            scrollWindow={FPS_SCROLL_WINDOW}
          />
        </PanelFrame>
      )}
      {options.routes &&
        routes.length === 0 &&
        analysis.worlds.length === 0 && (
          <Text color="yellow">No route/world data found in log file.</Text>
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
