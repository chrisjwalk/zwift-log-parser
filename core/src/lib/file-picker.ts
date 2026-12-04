import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { search, input } from '@inquirer/prompts';

// ---------------------------------------------------------------------------
// fzf-style log picker: a search prompt over one directory (the Zwift logs
// dir by default), with file dates/sizes shown, recently picked logs pinned
// to the top, and manual path entry as the fallback.
// ---------------------------------------------------------------------------

export interface FilePickerOptions {
  /**
   * Directory to search. Defaults to ~/Documents/Zwift/Logs when it exists,
   * otherwise the current working directory.
   */
  startDir?: string;
  /** File extensions to list. @default ['.log', '.txt'] */
  fileExtensions?: string[];
  /** Prompt message. @default 'Select a Zwift log file' */
  message?: string;
  /** Items per page in the search prompt. @default 12 */
  pageSize?: number;
  /** Default path for manual entry. @default './Log.txt' */
  defaultPath?: string;
  /** Previously picked log paths, shown first. @default [] */
  recentLogs?: string[];
  /** Override for the default logs directory (test seam). */
  defaultLogDir?: string;
  /** Home directory (test seam). @default os.homedir() */
  homeDir?: string;
  /** Working directory fallback (test seam). @default process.cwd() */
  cwd?: string;
}

export interface LogFileChoice {
  name: string;
  path: string;
  sizeLabel: string;
  mtimeLabel: string;
}

export function defaultLogsDir(homeDir: string): string {
  return path.join(homeDir, 'Documents', 'Zwift', 'Logs');
}

export function resolveStartDir(
  startDir: string | undefined,
  homeDir: string,
  cwd: string,
  defaultLogDirOverride?: string,
): string {
  if (startDir) return startDir;
  const zwiftLogs = defaultLogDirOverride ?? defaultLogsDir(homeDir);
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

const MANUAL_ENTRY = '__manual__';

/**
 * Interactive file picker with fuzzy search over a directory.
 * @returns Selected file path or null if cancelled
 */
export async function pickFile(
  options: FilePickerOptions = {},
): Promise<string | null> {
  const {
    startDir,
    fileExtensions = ['.log', '.txt'],
    message = 'Select a Zwift log file',
    pageSize = 12,
    defaultPath = './Log.txt',
    recentLogs = [],
    defaultLogDir,
    homeDir = os.homedir(),
    cwd = process.cwd(),
  } = options;

  const dir = resolveStartDir(startDir, homeDir, cwd, defaultLogDir);

  try {
    const files = listLogFiles(dir, fileExtensions);
    const recentSet = new Set(recentLogs.map((entry) => path.resolve(entry)));
    const filePaths = new Set(files.map((file) => path.resolve(file.path)));

    let selected: string;
    if (files.length === 0 && recentLogs.length === 0) {
      selected = MANUAL_ENTRY;
    } else {
      selected = await search({
        message: `${message} (${dir})`,
        pageSize,
        source: (term) => {
          const query = (term ?? '').toLowerCase();
          const matches = (name: string): boolean =>
            !query || name.toLowerCase().includes(query);

          const recentChoices = recentLogs
            .filter(
              (entry) =>
                matches(path.basename(entry)) &&
                !filePaths.has(path.resolve(entry)),
            )
            .map((entry) => ({
              name: path.basename(entry),
              value: entry,
              description: `recent · ${path.dirname(entry)}`,
            }));

          const fileChoices = files
            .filter((file) => matches(file.name))
            .map((file) => ({
              name: file.name,
              value: file.path,
              description: recentSet.has(path.resolve(file.path))
                ? `recent · ${file.mtimeLabel} · ${file.sizeLabel}`
                : `${file.mtimeLabel} · ${file.sizeLabel}`,
            }));

          return [
            ...recentChoices,
            ...fileChoices,
            {
              name: 'Enter path manually…',
              value: MANUAL_ENTRY,
              description: 'type a full path',
            },
          ];
        },
      });
    }

    if (selected === MANUAL_ENTRY) {
      return await input({
        message: 'Enter the path to your file:',
        default: defaultPath,
        validate: (value: string) => {
          if (!value.trim()) return 'Please provide a file path';
          return true;
        },
      });
    }
    return selected;
  } catch {
    // User cancelled (Ctrl+C) or other error
    return null;
  }
}
