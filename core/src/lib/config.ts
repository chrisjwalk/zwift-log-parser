import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// ---------------------------------------------------------------------------
// User configuration (~/.config/zwift-log-parser/config.json), best-effort
// like recent-logs: storage failures never throw, and the file is written
// only when the user explicitly changes a setting.
// ---------------------------------------------------------------------------

export interface ZlpConfig {
  /** Default directory the file picker opens in. */
  logsDir?: string;
  /** Start the dashboard in live mode. */
  watch?: boolean;
  /** Directory holding the .fit activity files. */
  activitiesDir?: string;
}

export function configPath(homeDir: string = os.homedir()): string {
  return path.join(homeDir, '.config', 'zwift-log-parser', 'config.json');
}

export function loadConfig(filePath: string = configPath()): ZlpConfig {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (typeof parsed !== 'object' || parsed === null) return {};
    const record = parsed as Record<string, unknown>;
    const config: ZlpConfig = {};
    if (typeof record.logsDir === 'string' && record.logsDir.length > 0) {
      config.logsDir = record.logsDir;
    }
    if (typeof record.watch === 'boolean') {
      config.watch = record.watch;
    }
    if (
      typeof record.activitiesDir === 'string' &&
      record.activitiesDir.length > 0
    ) {
      config.activitiesDir = record.activitiesDir;
    }
    return config;
  } catch {
    return {};
  }
}

export function saveConfig(
  update: ZlpConfig,
  filePath: string = configPath(),
): ZlpConfig {
  const next: ZlpConfig = { ...loadConfig(filePath), ...update };
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2));
  } catch {
    // best effort — the in-memory value still counts for this session
  }
  return next;
}
