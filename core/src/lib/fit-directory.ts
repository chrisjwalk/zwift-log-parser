import { existsSync, readdirSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

// ---------------------------------------------------------------------------
// Where Zwift puts .fit activity files, and how to match one to a log
// session. Zwift names them YYYY-MM-DD-HH-MM-SS.fit in local time — the same
// clock the log's "Log Time" line uses, so local-to-local comparison works.
// ---------------------------------------------------------------------------

/**
 * Resolution order: the config value wins; otherwise derive the Zwift
 * Documents folder from a logs dir inside AppData/Local/Zwift; otherwise the
 * default ~/Documents/Zwift/Activities if it exists.
 */
export function resolveActivitiesDir(
  logsDir?: string,
  configDir?: string,
): string | null {
  if (configDir && existsSync(configDir)) return configDir;
  if (logsDir) {
    // Zwift puts Activities next to logs: <root>/logs and <root>/Activities
    const sibling = join(logsDir, '..', 'Activities');
    if (existsSync(sibling)) return sibling;
    // older installs kept activities under Documents while logs stayed in
    // AppData — derive across the profile (pure scanning, no regex)
    const marker = 'AppData/Local/Zwift';
    const markerAt = logsDir.indexOf(marker);
    if (markerAt >= 0) {
      const derived = `${logsDir.slice(0, markerAt)}Documents/Zwift/Activities`;
      if (existsSync(derived)) return derived;
    }
  }
  const standard = join(homedir(), 'Documents', 'Zwift', 'Activities');
  if (existsSync(standard)) return standard;
  return null;
}

/** The log's "Log Time" value ('HH:MM:SS YYYY-MM-DD') as a local Date. */
export function parseLogTimeToDate(value: string | undefined): Date | null {
  if (!value || value.length !== 19) return null;
  if (
    value[2] !== ':' ||
    value[5] !== ':' ||
    value[8] !== ' ' ||
    value[13] !== '-' ||
    value[16] !== '-'
  ) {
    return null;
  }
  const timeParts = [value.slice(0, 2), value.slice(3, 5), value.slice(6, 8)];
  const dateParts = [
    value.slice(9, 13),
    value.slice(14, 16),
    value.slice(17, 19),
  ];
  const [hour, minute, second] = timeParts.map((part) => Number(part));
  const [year, month, day] = dateParts.map((part) => Number(part));
  if (
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const date = new Date(year, month - 1, day, hour, minute, second);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The fit filename is the activity's local start time. */
export function fitFileTimestamp(name: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})\.fit$/.exec(
    name,
  );
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  const date = new Date(year, month - 1, day, hour, minute, second);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Find the .fit whose filename timestamp is closest to the log's time,
 * within ±6 hours. Returns null when nothing matches — a wrong ride is
 * worse than no ride.
 */
export function matchFitFiles(activitiesDir: string, logTime: Date): string[] {
  if (!existsSync(activitiesDir)) return [];
  const windowMs = 6 * 60 * 60 * 1000;
  const within: Array<{ path: string; delta: number }> = [];
  for (const name of readdirSync(activitiesDir)) {
    if (!name.endsWith('.fit') || name.startsWith('inProgress')) continue;
    const timestamp = fitFileTimestamp(name);
    if (!timestamp) continue;
    const delta = Math.abs(timestamp.getTime() - logTime.getTime());
    if (delta <= windowMs)
      within.push({ path: join(activitiesDir, name), delta });
  }
  within.sort((a, b) => a.delta - b.delta);
  return within.map((entry) => entry.path);
}

export function matchFitFile(
  activitiesDir: string,
  logTime: Date,
): string | null {
  if (!existsSync(activitiesDir)) return null;
  const windowMs = 6 * 60 * 60 * 1000;
  let best: { path: string; delta: number } | null = null;
  for (const name of readdirSync(activitiesDir)) {
    if (!name.endsWith('.fit') || name.startsWith('inProgress')) continue;
    const timestamp = fitFileTimestamp(name);
    if (!timestamp) continue;
    const delta = Math.abs(timestamp.getTime() - logTime.getTime());
    if (delta <= windowMs && (!best || delta < best.delta)) {
      best = { path: join(activitiesDir, name), delta };
    }
  }
  return best?.path ?? null;
}
