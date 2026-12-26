import { useEffect, useMemo, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import * as os from 'os';
import {
  buildPickerChoices,
  loadConfig,
  resolveStartDir,
} from '@zwift-log-parser/core';
import { findCommand, type Command } from '../commands.js';
import { parseMousePress } from '../mouse.js';

// ---------------------------------------------------------------------------
// Built-in log picker: lives inside the dashboard, so the app never hands
// the terminal back and forth to a separate prompt library. Type to filter,
// arrows + enter to open, escape to close. The list is a scrolling window:
// every choice is reachable no matter how many logs exist.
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
  const [scrollTop, setScrollTop] = useState(0);

  const choices = useMemo(
    () => buildPickerChoices(currentDir, ['.log', '.txt'], recentLogs, query),
    [currentDir, recentLogs, query],
  );

  // Choices in a ref so the input handler can read them even when input
  // arrives while React is mid-render (temporal-dead-zone safety).

  useEffect(() => {
    setSelected(0);
    setScrollTop(0);
  }, [query]);

  const clamped = Math.min(selected, Math.max(0, choices.length - 1));

  // Moves the selection and keeps it inside the visible window — the
  // window follows the selection rather than the other way around.
  const select = (next: number) => {
    const clampedNext = Math.max(0, Math.min(choices.length - 1, next));
    setSelected(clampedNext);
    if (clampedNext < scrollTop) {
      setScrollTop(clampedNext);
    } else if (clampedNext >= scrollTop + PICKER_VISIBLE_ROWS) {
      setScrollTop(clampedNext - PICKER_VISIBLE_ROWS + 1);
    }
  };

  const openChoice = () => {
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
  };

  // The picker is the modal layer (#114): its keys are a command registry
  // just like the dashboard's, all mode 'modal'. Built fresh per render so
  // the run closures always see the latest choices/selection. The dashboard
  // registry is inactive while this modal is open — the stack owns the keys.
  const pickerCommands: Command[] = [
    {
      id: 'picker.prev',
      title: 'previous',
      keys: [],
      match: (_, key) => key.upArrow === true,
      mode: 'modal',
      hint: false,
      run: () => select(clamped - 1),
    },
    {
      id: 'picker.next',
      title: 'next',
      keys: [],
      match: (_, key) => key.downArrow === true,
      mode: 'modal',
      hint: false,
      run: () => select(clamped + 1),
    },
    {
      id: 'picker.page-up',
      title: 'page up',
      keys: [],
      match: (_, key) => key.pageUp === true,
      mode: 'modal',
      hint: false,
      run: () => select(clamped - PICKER_VISIBLE_ROWS),
    },
    {
      id: 'picker.page-down',
      title: 'page down',
      keys: [],
      match: (_, key) => key.pageDown === true,
      mode: 'modal',
      hint: false,
      run: () => select(clamped + PICKER_VISIBLE_ROWS),
    },
    {
      id: 'picker.home',
      title: 'first choice',
      keys: [],
      match: (_, key) => key.home === true,
      mode: 'modal',
      hint: false,
      run: () => select(0),
    },
    {
      id: 'picker.end',
      title: 'last choice',
      keys: [],
      match: (_, key) => key.end === true,
      mode: 'modal',
      hint: false,
      run: () => select(choices.length - 1),
    },
    {
      id: 'picker.open-choice',
      title: 'open choice',
      keys: [],
      match: (_, key) => key.return === true,
      mode: 'modal',
      hint: false,
      run: openChoice,
    },
    {
      id: 'picker.cancel',
      title: 'cancel',
      keys: [],
      match: (_, key) => key.escape === true,
      mode: 'modal',
      hint: false,
      run: onCancel,
    },
    {
      id: 'picker.set-default',
      title: 'set default dir',
      keys: ['s'],
      enabled: Boolean(onSetDefaultDir),
      mode: 'modal',
      hint: false,
      run: () => onSetDefaultDir?.(currentDir),
    },
    {
      id: 'picker.quit',
      title: 'quit',
      keys: ['q'],
      mode: 'modal',
      hint: false,
      run: onQuit,
    },
    {
      id: 'picker.backspace',
      title: 'backspace',
      keys: [],
      match: (_, key) => key.backspace === true,
      mode: 'modal',
      hint: false,
      run: () => setQuery((q) => q.slice(0, -1)),
    },
    {
      id: 'picker.type',
      title: 'type to filter',
      keys: [],
      match: (input, key) =>
        !key.ctrl && input.length === 1 && input.charCodeAt(0) >= 32,
      mode: 'modal',
      hint: false,
      run: (input) => setQuery((q) => q + (input ?? '')),
    },
  ];

  useInput(
    (input, key) => {
      // Mouse clicks on choice rows: open the file, enter the directory.
      // The rows start below the border, the title, the directory, the
      // query, and the conditional hint lines; clicks land on the visible
      // scroll window, so the row maps through scrollTop.
      const press = parseMousePress(input);
      if (press && press.button === 0 && mouseTopRow !== undefined) {
        const firstChoiceRow =
          mouseTopRow +
          1 + // box border
          3 + // title, directory, query
          (choices.length === 0 ? 1 : 0) +
          (onSetDefaultDir ? 1 : 0);
        const visible = Math.min(choices.length, PICKER_VISIBLE_ROWS);
        if (press.y >= firstChoiceRow && press.y < firstChoiceRow + visible) {
          const choice = choices[scrollTop + (press.y - firstChoiceRow)];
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
      findCommand(pickerCommands, input, key, 'modal')?.run(input);

    },
    { isActive: true },
  );

  const visibleChoices = choices.slice(
    scrollTop,
    scrollTop + PICKER_VISIBLE_ROWS,
  );
  const hiddenBelow = choices.length - scrollTop - visibleChoices.length;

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
      <Text dimColor wrap="truncate-middle">
        {currentDir}
      </Text>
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
      {visibleChoices.map((choice, i) => {
        const choiceIndex = scrollTop + i;
        const highlighted = choiceIndex === clamped;
        return (
          <Text
            key={choice.path}
            color={highlighted ? 'cyan' : undefined}
            bold={highlighted}
            wrap="truncate"
          >
            {highlighted ? '▶' : ' '} {choice.directory ? '📁' : '📄'}{' '}
            {choice.name} <Text dimColor>{choice.description}</Text>
          </Text>
        );
      })}
      {hiddenBelow > 0 && (
        <Text dimColor>+{hiddenBelow} more — keep scrolling ↓</Text>
      )}
      <Text dimColor>
        type to filter · ↑↓ choose · PgUp/PgDn page · enter open · esc back · q
        quit
      </Text>
    </Box>
  );
}
