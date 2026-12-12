import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import * as os from 'os';
import {
  buildPickerChoices,
  loadConfig,
  resolveStartDir,
} from '@zwift-log-parser/core';
import { parseMousePress } from '../mouse.js';

// ---------------------------------------------------------------------------
// Built-in log picker: lives inside the dashboard, so the app never hands
// the terminal back and forth to a separate prompt library. Type to filter,
// arrows + enter to open, escape to close.
// ---------------------------------------------------------------------------

export const PICKER_VISIBLE_ROWS = 15;

interface LogPickerProps {
  /** Directory to list (test seam — defaults to the Zwift logs dir/cwd). */
  startDir?: string;
  recentLogs?: string[];
  onPick: (logfile: string) => void;
  onCancel: () => void;
  onQuit: () => void;
  /** Save the current directory as the default logs directory. */
  onSetDefaultDir?: (dir: string) => void;
  /**
   * The terminal row the picker's bordered box starts on (everything above
   * it: banner and margins). Used to hit-test mouse clicks on choice rows.
   */
  mouseTopRow?: number;
}

export const SET_DEFAULT_DIR = '__set_default_dir__';

export function LogPicker({
  startDir,
  recentLogs = [],
  onPick,
  onCancel,
  onQuit,
  onSetDefaultDir,
  mouseTopRow,
}: LogPickerProps) {
  const initialDir = useMemo(
    () =>
      resolveStartDir(
        startDir,
        os.homedir(),
        process.cwd(),
        loadConfig().logsDir,
      ),
    [startDir],
  );
  const [currentDir, setCurrentDir] = useState(initialDir);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);

  const choices = useMemo(
    () => buildPickerChoices(currentDir, ['.log', '.txt'], recentLogs, query),
    [currentDir, recentLogs, query],
  );

  // Choices in a ref so the input handler can read them even when input
  // arrives while React is mid-render (temporal-dead-zone safety).
  const choicesRef = useRef(choices);
  choicesRef.current = choices;

  useEffect(() => {
    setSelected(0);
  }, [query]);

  const clamped = Math.min(selected, Math.max(0, choices.length - 1));

  useInput(
    (input, key) => {
      // Mouse clicks on choice rows: open the file, enter the directory.
      // The rows start below the border, the title, the directory, the
      // query, and the conditional hint lines.
      const press = parseMousePress(input);
      if (press && press.button === 0 && mouseTopRow !== undefined) {
        const currentChoices = choicesRef.current;
        const firstChoiceRow =
          mouseTopRow +
          1 + // box border
          3 + // title, directory, query
          (currentChoices.length === 0 ? 1 : 0) +
          (onSetDefaultDir ? 1 : 0);
        const visible = Math.min(currentChoices.length, PICKER_VISIBLE_ROWS);
        if (press.y >= firstChoiceRow && press.y < firstChoiceRow + visible) {
          const choice = currentChoices[press.y - firstChoiceRow];
          if (choice) {
            if (choice.path === SET_DEFAULT_DIR) {
              onSetDefaultDir?.(currentDir);
              return;
            }
            if (choice.directory) {
              setCurrentDir(choice.path);
              setQuery('');
              return;
            }
            onPick(choice.path);
            return;
          }
        }
        return; // clicks inside the picker are picker business
      }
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
        if (!choice) return;
        if (choice.path === SET_DEFAULT_DIR) {
          onSetDefaultDir?.(currentDir);
          return;
        }
        if (choice.directory) {
          setCurrentDir(choice.path);
          setQuery('');
        } else {
          onPick(choice.path);
        }
        return;
      }
      if (key.escape) {
        onCancel();
        return;
      }
      if (input === 's' && onSetDefaultDir) {
        onSetDefaultDir(currentDir);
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
      <Text dimColor>{currentDir}</Text>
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
      {onSetDefaultDir && (
        <Text dimColor>
          s: set this directory as the default logs directory
        </Text>
      )}
      {choices.slice(0, PICKER_VISIBLE_ROWS).map((choice, i) => (
        <Text
          key={choice.path}
          color={i === clamped ? 'cyan' : undefined}
          bold={i === clamped}
        >
          {i === clamped ? '▶' : ' '} {choice.directory ? '📁' : '📄'}{' '}
          {choice.name} <Text dimColor>{choice.description}</Text>
        </Text>
      ))}
      <Text dimColor>
        type to filter · ↑↓ choose · enter open · esc back · q quit
      </Text>
    </Box>
  );
}
