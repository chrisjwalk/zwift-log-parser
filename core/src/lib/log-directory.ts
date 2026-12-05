import * as fs from 'fs';
import * as path from 'path';

// ---------------------------------------------------------------------------
// Log directory discovery + picker choice building. Pure and fs-backed so
// the dashboard's built-in picker and the tests share one source of truth
// (the inquirer-based picker was removed — see the dashboard's LogPicker).
// ---------------------------------------------------------------------------

export interface LogFileChoice {
  name: string;
  path: string;
  sizeLabel: string;
  mtimeLabel: string;
}

export interface PickerChoice {
  name: string;
  path: string;
  description: string;
  recent: boolean;
  /** A raw typed path with no matching log file — "open this path anyway". */
  manual: boolean;
  /** Navigate into this entry instead of opening it. */
  directory: boolean;
}

export function defaultLogsDir(homeDir: string): string {
  return path.join(homeDir, 'Documents', 'Zwift', 'Logs');
}

export function resolveStartDir(
  startDir: string | undefined,
  homeDir: string,
  cwd: string,
  configuredDir?: string,
): string {
  if (startDir) return startDir;
  // a user-configured logs directory wins over the Zwift default
  if (configuredDir && fs.existsSync(configuredDir)) return configuredDir;
  const zwiftLogs = defaultLogsDir(homeDir);
  return fs.existsSync(zwiftLogs) ? zwiftLogs : cwd;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function formatMtime(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** Files in `dir` matching the extensions, newest first. */
export function listLogFiles(
  dir: string,
  fileExtensions: string[],
): LogFileChoice[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries
    .filter(
      (entry) =>
        entry.isFile() &&
        fileExtensions.some((ext) => entry.name.endsWith(ext)),
    )
    .map((entry) => {
      const fullPath = path.join(dir, entry.name);
      const stats = fs.statSync(fullPath);
      return {
        name: entry.name,
        path: fullPath,
        sizeLabel: formatFileSize(stats.size),
        mtimeLabel: formatMtime(stats.mtime),
      };
    })
    .sort((a, b) => {
      if (a.mtimeLabel !== b.mtimeLabel) {
        return a.mtimeLabel < b.mtimeLabel ? 1 : -1;
      }
      return a.name.localeCompare(b.name);
    });
}

const PATH_LIKE = /^(~|\/|\.{1,2}\/)/;

/**
 * Subdirectories of `dir`, alphabetical. Hidden (dot) directories are
 * excluded — .git/.github/.husky/etc. are noise when hunting for logs.
 */
export function listDirectories(dir: string): { name: string; path: string }[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => ({ name: entry.name, path: path.join(dir, entry.name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Filtered picker list: a manually typed path (when path-like and nothing
 * matches it), then recently picked logs from other directories, then
 * subdirectories to browse into, then the directory's log files, and finally
 * a parent-directory entry. Recents never appear twice.
 */
export function buildPickerChoices(
  dir: string,
  fileExtensions: string[],
  recentLogs: string[],
  query: string,
): PickerChoice[] {
  const q = query.toLowerCase();
  const matches = (name: string): boolean =>
    !q || name.toLowerCase().includes(q);

  const files = listLogFiles(dir, fileExtensions);
  const filePaths = new Set(files.map((file) => path.resolve(file.path)));
  const recentSet = new Set(recentLogs.map((entry) => path.resolve(entry)));

  const choices: PickerChoice[] = [];

  const trimmed = query.trim();
  if (
    trimmed &&
    PATH_LIKE.test(trimmed) &&
    !choices.some((choice) => choice.path === trimmed)
  ) {
    choices.push({
      name: trimmed,
      path: trimmed,
      description: 'open this path',
      recent: false,
      manual: true,
      directory: false,
    });
  }

  for (const entry of recentLogs) {
    if (matches(path.basename(entry)) && !filePaths.has(path.resolve(entry))) {
      choices.push({
        name: path.basename(entry),
        path: entry,
        description: `recent · ${path.dirname(entry)}`,
        recent: true,
        manual: false,
        directory: false,
      });
    }
  }

  for (const entry of listDirectories(dir)) {
    if (matches(entry.name)) {
      choices.push({
        name: entry.name,
        path: entry.path,
        description: 'directory',
        recent: false,
        manual: false,
        directory: true,
      });
    }
  }

  for (const file of files) {
    if (matches(file.name)) {
      choices.push({
        name: file.name,
        path: file.path,
        description: recentSet.has(path.resolve(file.path))
          ? `recent · ${file.mtimeLabel} · ${file.sizeLabel}`
          : `${file.mtimeLabel} · ${file.sizeLabel}`,
        recent: recentSet.has(path.resolve(file.path)),
        manual: false,
        directory: false,
      });
    }
  }

  const parent = path.dirname(dir);
  if (parent !== dir) {
    choices.push({
      name: '.. (parent directory)',
      path: parent,
      description: '',
      recent: false,
      manual: false,
      directory: true,
    });
  }

  // A typed path can collide with an existing choice (e.g. querying the
  // parent directory) — keep the first entry for each path.
  const seen = new Set<string>();
  return choices.filter((choice) => {
    if (seen.has(choice.path)) return false;
    seen.add(choice.path);
    return true;
  });
}
