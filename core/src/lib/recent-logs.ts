import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// ---------------------------------------------------------------------------
// Best-effort persistence of recently picked logs. Storage failures never
// throw — remembering is a convenience, not a parse dependency.
// ---------------------------------------------------------------------------

export const RECENT_LOGS_LIMIT = 5;

export function recentLogsPath(homeDir: string = os.homedir()): string {
  return path.join(homeDir, '.config', 'zwift-log-parser', 'recent.json');
}

export function loadRecentLogs(filePath: string = recentLogsPath()): string[] {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === 'string');
  } catch {
    return [];
  }
}

export function saveRecentLog(
  logfile: string,
  filePath: string = recentLogsPath(),
): string[] {
  const next = [
    logfile,
    ...loadRecentLogs(filePath).filter((entry) => entry !== logfile),
  ].slice(0, RECENT_LOGS_LIMIT);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2));
  } catch {
    // best effort — keep the in-memory list even if the file can't be written
  }
  return next;
}
