import React, { useEffect, useMemo, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import * as os from 'os';
import { buildPickerChoices, resolveStartDir } from '@zwift-log-parser/core';

// ---------------------------------------------------------------------------
// Built-in log picker: lives inside the dashboard, so the app never hands
// the terminal back and forth to a separate prompt library. Type to filter,
// arrows + enter to open, escape to close.
// ---------------------------------------------------------------------------

export const PICKER_VISIBLE_ROWS = 10;

interface LogPickerProps {
  /** Directory to list (test seam — defaults to the Zwift logs dir/cwd). */
  startDir?: string;
  recentLogs?: string[];
  onPick: (logfile: string) => void;
  onCancel: () => void;
  onQuit: () => void;
}

export function LogPicker({
  startDir,
  recentLogs = [],
  onPick,
  onCancel,
  onQuit,
}: LogPickerProps) {
  const dir = useMemo(
    () => resolveStartDir(startDir, os.homedir(), process.cwd()),
    [startDir],
  );
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);

  const choices = useMemo(
    () => buildPickerChoices(dir, ['.log', '.txt'], recentLogs, query),
    [dir, recentLogs, query],
  );

  useEffect(() => {
    setSelected(0);
  }, [query]);

  const clamped = Math.min(selected, Math.max(0, choices.length - 1));

  useInput(
    (input, key) => {
      if (key.upArrow) {
        setSelected((i) => Math.max(0, i - 1));
        return;
      }
      if (key.downArrow) {
        setSelected((i) => Math.min(choices.length - 1, i + 1));
        return;
      }
      if (key.return) {
        const choice = choices[clamped];
        if (choice) onPick(choice.path);
        return;
      }
      if (key.escape) {
        onCancel();
        return;
      }
      if (input === 'q') {
        onQuit();
        return;
      }
      if (key.backspace) {
        setQuery((q) => q.slice(0, -1));
        return;
      }
      if (
        input &&
        input.length === 1 &&
        input.charCodeAt(0) >= 32 &&
        !key.meta &&
        !key.ctrl
      ) {
        setQuery((q) => q + input);
      }
    },
    { isActive: true },
  );

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="cyan"
      paddingX={1}
      marginBottom={1}
    >
      <Text bold color="cyan">
        Open a Zwift log file
      </Text>
      <Text dimColor>{dir}</Text>
      <Text>
        {'❯ '}
        {query}
        <Text dimColor>█</Text>
      </Text>
      {choices.length === 0 && (
        <Text color="yellow">
          No matching logs — type a path like /logs/Log.txt to open it.
        </Text>
      )}
      {choices.slice(0, PICKER_VISIBLE_ROWS).map((choice, i) => (
        <Text
          key={choice.path}
          color={i === clamped ? 'cyan' : undefined}
          bold={i === clamped}
        >
          {i === clamped ? '▶' : ' '} {choice.name}{' '}
          <Text dimColor>{choice.description}</Text>
        </Text>
      ))}
      <Text dimColor>
        type to filter · ↑↓ choose · enter open · esc back · q quit
      </Text>
    </Box>
  );
}
