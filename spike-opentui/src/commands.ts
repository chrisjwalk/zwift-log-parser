import { useKeyboard } from '@opentui/react';

// ---------------------------------------------------------------------------
// Declarative command registry — the OpenCode keybind pattern: commands are
// data (id/title/keys/run), there is exactly one input matcher, and footer
// hints derive from the same registry so they can never drift from the real
// bindings. The full @opentui/keymap library (layers, modes, remapping) is
// renderer-agnostic and could sit under this same shape — see SPIKE.md.
// ---------------------------------------------------------------------------

export interface Command {
  id: string;
  title: string;
  /** KeyEvent.name values ("q", "1", "escape", "up", "enter", ...). */
  keys: string[];
  run: () => void;
}

export function useCommandBindings(
  commands: Command[],
  enabled: boolean,
): void {
  useKeyboard((event) => {
    if (!enabled || event.eventType === 'release') return;
    commands.find((command) => command.keys.includes(event.name))?.run();
  });
}

/** Footer help line built from the registry — hints can't drift. */
export function describeBindings(commands: Command[]): string {
  return commands
    .filter((command) => command.keys.length > 0)
    .map((command) => `${command.keys[0]} ${command.title}`)
    .join(' · ');
}
