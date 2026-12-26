import type { Key } from 'ink';

// ---------------------------------------------------------------------------
// Declarative command registry — adopted from the opentui spike (#109/#110).
// Commands are data (id/title/keys/run), matching is one pure function, and
// the footer help line derives from the same registry so hints cannot drift
// from the real bindings.
//
// Layering (#114 evaluation): @opentui/keymap itself was NOT adopted — its
// hard dependency on @opentui/core drags the native-Rust renderer into
// every install (~9-18MB of platform binaries) for a feature the Ink app
// doesn't otherwise need. Its layer/mode design IS adopted here: commands
// declare a mode ('base' | 'modal') and the matcher only runs commands
// whose mode matches the active one; the modal stack (#117) decides which
// layer is live.
// ---------------------------------------------------------------------------

export type CommandMode = 'base' | 'modal';

export interface Command {
  id: string;
  /** Human-readable label; the derived footer hint is `${key} ${title}`. */
  title: string;
  /** Input strings that trigger the command ("q", "1"). Grouped commands
   * list many keys (tabs, worlds) and receive the matched input. */
  keys: string[];
  /** For keys Ink reports as flags rather than input text (arrows, escape,
   * return) — match on the key object instead of `keys`. */
  match?: (input: string, key: Key) => boolean;
  /** Footer hint; `false` hides the command from the footer. Override with
   * a compact string for grouped commands ("1-5 view"). */
  hint?: string | false;
  /** Disabled commands are skipped by the matcher and the footer. */
  enabled?: boolean | (() => boolean);
  /** Layer the command belongs to — the matcher only runs commands whose
   * mode matches the active one. Defaults to 'base'. */
  mode?: CommandMode;
  /** Runs with the matched input string when triggered via `keys`. */
  run: (input?: string) => void;
}

function isEnabled(command: Command): boolean {
  return typeof command.enabled === 'function'
    ? command.enabled()
    : command.enabled !== false;
}

/**
 * First command whose key or match accepts the input wins — order the
 * registry with claimed keys ahead of grouped ones.
 *
 * key.meta inputs are ignored: Alt+char arrives as ESC+char, and real
 * terminals can inject stray ESC bytes during the raw-mode handshake,
 * which must not fire actions.
 */
export function findCommand(
  commands: Command[],
  input: string,
  key: Key,
  mode: CommandMode = 'base',
): Command | undefined {
  if (key.meta) return undefined;
  for (const command of commands) {
    if (!isEnabled(command)) continue;
    // Unmarked commands belong to the base layer — modal commands can
    // never leak into base, nor base commands into a modal.
    if ((command.mode ?? 'base') !== mode) continue;
    if (command.match?.(input, key) === true) return command;
    if (command.keys.includes(input)) return command;
  }
  return undefined;
}

/** Footer help line derived from the registry — hints can't drift. */
export function describeBindings(commands: Command[]): string {
  return commands
    .filter((command) => command.hint !== false && isEnabled(command))
    .map((command) => command.hint ?? `${command.keys[0]} ${command.title}`)
    .join(' · ');
}
