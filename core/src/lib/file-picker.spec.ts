import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultLogsDir,
  formatFileSize,
  formatMtime,
  listLogFiles,
  pickFile,
  resolveStartDir,
} from './file-picker';
import * as inquirer from '@inquirer/prompts';

// Only the prompt layer is mocked — file listing runs against real temp
// directories so the suite never depends on an fs mock.
vi.mock('@inquirer/prompts', () => ({
  search: vi.fn(),
  input: vi.fn(),
}));

type SearchCall = {
  message: string;
  pageSize?: number;
  source: (term?: string) => Array<{
    name?: string;
    value: string;
    description?: string;
  }>;
};

describe('formatFileSize', () => {
  it('formats bytes, KB, MB, and GB', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(formatFileSize(2 * 1024 * 1024 * 1024)).toBe('2.0 GB');
  });
});

describe('formatMtime', () => {
  it('formats a date as YYYY-MM-DD HH:MM', () => {
    expect(formatMtime(new Date('2026-01-08T21:09:07'))).toBe(
      '2026-01-08 21:09',
    );
  });
});

describe('defaultLogsDir and resolveStartDir', () => {
  let home: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'zlp-home-'));
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  it('builds the Zwift logs dir under Documents', () => {
    expect(defaultLogsDir(home)).toBe(join(home, 'Documents', 'Zwift', 'Logs'));
  });

  it('prefers an explicit startDir', () => {
    expect(resolveStartDir('/explicit', home, '/cwd')).toBe('/explicit');
  });

  it('falls back to the Zwift logs dir when it exists', () => {
    mkdirSync(defaultLogsDir(home), { recursive: true });
    expect(resolveStartDir(undefined, home, '/cwd')).toBe(
      join(home, 'Documents', 'Zwift', 'Logs'),
    );
  });

  it('falls back to cwd when the Zwift logs dir does not exist', () => {
    expect(resolveStartDir(undefined, home, '/cwd')).toBe('/cwd');
  });

  it('uses the defaultLogDir override when provided', () => {
    const custom = join(home, 'custom', 'logs');
    mkdirSync(custom, { recursive: true });
    expect(resolveStartDir(undefined, home, '/cwd', custom)).toBe(custom);
  });
});

describe('listLogFiles', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zlp-logs-'));
    writeFileSync(join(dir, 'old.log'), 'old');
    writeFileSync(join(dir, 'new.log'), 'new');
    writeFileSync(join(dir, 'notes.txt'), 'notes');
    writeFileSync(join(dir, 'report.html'), 'html');
    mkdirSync(join(dir, 'subdir'));
    utimesSync(
      join(dir, 'old.log'),
      new Date('2026-01-08T21:09:07'),
      new Date('2026-01-08T21:09:07'),
    );
    utimesSync(
      join(dir, 'notes.txt'),
      new Date('2026-01-09T12:00:00'),
      new Date('2026-01-09T12:00:00'),
    );
    utimesSync(
      join(dir, 'new.log'),
      new Date('2026-01-10T18:14:38'),
      new Date('2026-01-10T18:14:38'),
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('lists matching files with size and mtime labels, newest first', () => {
    const files = listLogFiles(dir, ['.log', '.txt']);
    expect(files.map((f) => f.name)).toEqual([
      'new.log',
      'notes.txt',
      'old.log',
    ]);
    expect(files[0]).toMatchObject({
      path: join(dir, 'new.log'),
      mtimeLabel: '2026-01-10 18:14',
    });
    expect(files[1].mtimeLabel).toBe('2026-01-09 12:00');
    expect(files[1].sizeLabel).toBe('5 B');
    expect(files[2].mtimeLabel).toBe('2026-01-08 21:09');
  });

  it('breaks mtime ties by name', () => {
    writeFileSync(join(dir, 'a-tie.log'), 'x');
    writeFileSync(join(dir, 'b-tie.log'), 'x');
    const stamp = new Date('2026-01-09T12:00:00');
    utimesSync(join(dir, 'a-tie.log'), stamp, stamp);
    utimesSync(join(dir, 'b-tie.log'), stamp, stamp);
    const files = listLogFiles(dir, ['.log']);
    expect(files.map((f) => f.name)).toEqual([
      'new.log',
      'a-tie.log',
      'b-tie.log',
      'old.log',
    ]);
  });
});

describe('pickFile', () => {
  let dir: string;
  const mockSearch = inquirer.search as ReturnType<typeof vi.fn>;
  const mockInput = inquirer.input as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    dir = mkdtempSync(join(tmpdir(), 'zlp-pick-'));
    writeFileSync(join(dir, 'Log.txt'), 'content');
    writeFileSync(join(dir, 'Log (old 1).txt'), 'content');
    utimesSync(
      join(dir, 'Log.txt'),
      new Date('2026-01-10T18:14:38'),
      new Date('2026-01-10T18:14:38'),
    );
    utimesSync(
      join(dir, 'Log (old 1).txt'),
      new Date('2026-01-08T21:09:07'),
      new Date('2026-01-08T21:09:07'),
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const searchCall = (): SearchCall =>
    mockSearch.mock.calls[0][0] as SearchCall;

  it('searches the start directory and returns the selected path', async () => {
    mockSearch.mockResolvedValue(join(dir, 'Log.txt'));
    const result = await pickFile({ startDir: dir });
    expect(result).toBe(join(dir, 'Log.txt'));
    expect(searchCall().message).toContain(dir);
  });

  it('shows mtime and size in choice descriptions', async () => {
    mockSearch.mockResolvedValue(join(dir, 'Log.txt'));
    await pickFile({ startDir: dir });
    const choices = searchCall().source();
    const logChoice = choices.find((c) => c.name === 'Log.txt');
    expect(logChoice?.description).toBe('2026-01-10 18:14 · 7 B');
  });

  it('filters choices by the search term', async () => {
    mockSearch.mockResolvedValue(join(dir, 'Log.txt'));
    await pickFile({ startDir: dir });
    const choices = searchCall().source('old');
    expect(choices.map((c) => c.name)).toEqual([
      'Log (old 1).txt',
      'Enter path manually…',
    ]);
  });

  it('pins recent logs from other directories to the top', async () => {
    mockSearch.mockResolvedValue(join(dir, 'Log.txt'));
    await pickFile({
      startDir: dir,
      recentLogs: [join(dir, '..', 'other', 'session.log')],
    });
    const choices = searchCall().source();
    expect(choices[0]).toMatchObject({
      name: 'session.log',
      value: join(dir, '..', 'other', 'session.log'),
    });
    expect(choices[0].description).toContain('recent');
  });

  it('marks in-directory recents without duplicating them', async () => {
    mockSearch.mockResolvedValue(join(dir, 'Log.txt'));
    await pickFile({ startDir: dir, recentLogs: [join(dir, 'Log.txt')] });
    const choices = searchCall().source();
    const named = choices.filter((c) => c.name === 'Log.txt');
    expect(named).toHaveLength(1);
    expect(named[0].description).toContain('recent');
  });

  it('always offers manual path entry', async () => {
    mockSearch.mockResolvedValue(join(dir, 'Log.txt'));
    await pickFile({ startDir: dir });
    const choices = searchCall().source();
    expect(choices.at(-1)?.value).toBe('__manual__');
  });

  it('prompts for a manual path and returns it', async () => {
    mockSearch.mockResolvedValue('__manual__');
    mockInput.mockResolvedValue('/custom/Log.txt');
    const result = await pickFile({ startDir: dir });
    expect(result).toBe('/custom/Log.txt');
    expect(mockInput).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Enter the path to your file:',
        default: './Log.txt',
      }),
    );
  });

  it('skips the search entirely when the directory has no log files', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'zlp-empty-'));
    mockInput.mockResolvedValue('/custom/Log.txt');
    const result = await pickFile({ startDir: empty });
    expect(result).toBe('/custom/Log.txt');
    expect(mockSearch).not.toHaveBeenCalled();
    rmSync(empty, { recursive: true, force: true });
  });

  it('uses a custom defaultPath for manual entry', async () => {
    mockSearch.mockResolvedValue('__manual__');
    mockInput.mockResolvedValue('/x.log');
    await pickFile({ startDir: dir, defaultPath: './custom.log' });
    expect(mockInput).toHaveBeenCalledWith(
      expect.objectContaining({ default: './custom.log' }),
    );
  });

  it('passes custom message and pageSize to the search prompt', async () => {
    mockSearch.mockResolvedValue(join(dir, 'Log.txt'));
    await pickFile({ startDir: dir, message: 'Choose a log', pageSize: 20 });
    const call = searchCall();
    expect(call.message).toContain('Choose a log');
    expect(call.pageSize).toBe(20);
  });

  it('returns null when the user cancels', async () => {
    mockSearch.mockRejectedValue(new Error('User cancelled'));
    const result = await pickFile({ startDir: dir });
    expect(result).toBeNull();
  });

  it('returns null when manual entry is cancelled', async () => {
    mockSearch.mockResolvedValue('__manual__');
    mockInput.mockRejectedValue(new Error('User force closed the prompt'));
    const result = await pickFile({ startDir: dir });
    expect(result).toBeNull();
  });
});
