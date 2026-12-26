// ---------------------------------------------------------------------------
// Mouse support for the TUI. Ink 7 has no mouse API, but useInput delivers
// SGR mouse sequences as plain input strings ("[<b;x;yM" for a press), so
// clicks can be parsed in the existing input handlers once terminal mouse
// reporting is enabled (CSI ?1000h press-only + ?1006h SGR coordinates).
// ---------------------------------------------------------------------------

export type MousePress = {
  /** 0 left, 1 middle, 2 right. Wheel events (64+) are ignored for now. */
  button: number;
  /** 0-based column. */
  x: number;
  /** 0-based row. */
  y: number;
};

/** Parses an SGR mouse press from a useInput input string. Returns
 * undefined for everything that is not a button press. */
export function parseMousePress(input: string): MousePress | undefined {
  if (!input.startsWith('[<')) return undefined;
  const end = input.indexOf('M');
  if (end === -1) return undefined;
  const parts = input.slice(2, end).split(';').map(Number);
  if (parts.length !== 3 || parts.some((p) => !Number.isInteger(p))) {
    return undefined;
  }
  const [button, x, y] = parts;
  if (button >= 64) return undefined; // wheel/drag — not handled yet
  if (x < 1 || y < 1) return undefined;
  return { button, x: x - 1, y: y - 1 };
}

export const MOUSE_REPORTING_ON = '\x1b[?1000h\x1b[?1006h';
export const MOUSE_REPORTING_OFF = '\x1b[?1000l\x1b[?1006l';

/**
 * Enables terminal mouse reporting and returns a cleanup that disables it.
 * `write` should be Ink's stdout.write; pass isTTY=false in tests or when
 * stdout is not a terminal — escape codes must never land in piped output.
 */
export function enableMouseReporting(
  write: (chunk: string) => void,
  isTTY: boolean,
): () => void {
  if (!isTTY) return () => {};
  write(MOUSE_REPORTING_ON);
  let disabled = false;
  return () => {
    if (disabled) return;
    disabled = true;
    write(MOUSE_REPORTING_OFF);
  };
}
