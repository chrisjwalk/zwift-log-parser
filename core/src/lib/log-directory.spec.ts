import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildPickerChoices,
  defaultLogsDir,
  formatFileSize,
  formatMtime,
  listLogFiles,
  resolveStartDir,
} from './log-directory';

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

describe('buildPickerChoices', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zlp-choices-'));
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

  it('lists directory files newest first with dates and sizes', () => {
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [], '');
    const files = choices.filter((c) => !c.directory);
    expect(files.map((c) => c.name)).toEqual(['Log.txt', 'Log (old 1).txt']);
    expect(files[0]).toMatchObject({
      path: join(dir, 'Log.txt'),
      description: '2026-01-10 18:14 · 7 B',
      manual: false,
      directory: false,
    });
  });

  it('filters by a case-insensitive query', () => {
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [], 'old');
    const files = choices.filter((c) => !c.directory);
    expect(files.map((c) => c.name)).toEqual(['Log (old 1).txt']);
  });

  it('lists subdirectories before files with the directory flag', () => {
    mkdirSync(join(dir, 'subdir'));
    mkdirSync(join(dir, 'archive'));
    mkdirSync(join(dir, '.hidden'));
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [], '');
    const directories = choices.filter((c) => c.directory);
    expect(directories.map((c) => c.name)).toEqual([
      'archive',
      'subdir',
      '.. (parent directory)',
    ]);
    expect(directories[0]).toMatchObject({
      path: join(dir, 'archive'),
      directory: true,
    });
    expect(choices.findIndex((c) => c.directory)).toBeLessThan(
      choices.findIndex((c) => c.name === 'Log.txt'),
    );
  });

  it('includes a parent entry that is absent at the filesystem root', () => {
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [], '');
    const parent = choices.find((c) => c.name === '.. (parent directory)');
    expect(parent).toMatchObject({ path: join(dir, '..'), directory: true });

    const rootChoices = buildPickerChoices('/', ['.log', '.txt'], [], '');
    expect(rootChoices.some((c) => c.name === '.. (parent directory)')).toBe(
      false,
    );
  });

  it('pins recent logs from other directories with a recent marker', () => {
    const other = join(dir, '..', 'other', 'session.log');
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [other], '');
    expect(choices[0]).toMatchObject({
      name: 'session.log',
      path: other,
      recent: true,
    });
    expect(choices[0].description).toContain('recent');
  });

  it('marks in-directory recents without duplicating them', () => {
    const choices = buildPickerChoices(
      dir,
      ['.log', '.txt'],
      [join(dir, 'Log.txt')],
      '',
    );
    const named = choices.filter((c) => c.name === 'Log.txt');
    expect(named).toHaveLength(1);
    expect(named[0].recent).toBe(true);
  });

  it('offers a path-like query as a manual open choice', () => {
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [], '/tmp/x.log');
    expect(choices[0]).toMatchObject({
      name: '/tmp/x.log',
      path: '/tmp/x.log',
      manual: true,
    });
  });

  it('does not offer plain filter text as a manual choice', () => {
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [], 'log');
    expect(choices.some((c) => c.manual)).toBe(false);
  });

  it('never lists the same path twice when the query equals the parent', () => {
    const parent = join(dir, '..');
    const choices = buildPickerChoices(dir, ['.log', '.txt'], [], parent);
    expect(choices.filter((c) => c.path === parent)).toHaveLength(1);
  });

  it('lists only the parent entry for an empty directory and no recents', () => {
    const empty = mkdtempSync(join(tmpdir(), 'zlp-empty-'));
    const choices = buildPickerChoices(empty, ['.log', '.txt'], [], '');
    expect(choices.map((c) => c.name)).toEqual(['.. (parent directory)']);
    rmSync(empty, { recursive: true, force: true });
  });
});
