import * as fs from 'fs';
import * as path from 'path';

// ---------------------------------------------------------------------------
// When a default logs directory is configured, a no-argument launch opens
// the current Log.txt there instead of the picker. Zwift writes the active
// session to Log.txt and rotates older sessions to "Log (old N).txt".
// ---------------------------------------------------------------------------

export function resolveDefaultLogfile(
  logsDir: string | undefined,
  configLogsDir: string | undefined,
): string | null {
  const dir = logsDir ?? configLogsDir;
  if (!dir || !fs.existsSync(dir)) return null;
  const candidate = path.join(dir, 'Log.txt');
  return fs.existsSync(candidate) ? candidate : null;
}
