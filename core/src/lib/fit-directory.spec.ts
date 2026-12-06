import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  fitFileTimestamp,
  matchFitFiles,
  parseLogTimeToDate,
  matchFitFile,
  resolveActivitiesDir,
} from './fit-directory';

describe('parseLogTimeToDate', () => {
  it('parses the log time into a local date', () => {
    const date = parseLogTimeToDate('20:54:03 2026-01-07');
    expect(date).not.toBeNull();
    expect(date!.getHours()).toBe(20);
    expect(date!.getFullYear()).toBe(2026);
    expect(date!.getDate()).toBe(7);
  });

  it('rejects malformed values', () => {
    expect(parseLogTimeToDate(undefined)).toBeNull();
    expect(parseLogTimeToDate('not a time')).toBeNull();
    expect(parseLogTimeToDate('25:99:03 2026-13-07')).toBeNull();
  });
});

describe('fitFileTimestamp', () => {
  it('parses a Zwift-named fit file into a local time', () => {
    const ts = fitFileTimestamp('2026-01-20-18-19-16.fit');
    expect(ts).not.toBeNull();
    expect(ts!.getFullYear()).toBe(2026);
    expect(ts!.getMonth()).toBe(0);
    expect(ts!.getDate()).toBe(20);
    expect(ts!.getHours()).toBe(18);
    expect(ts!.getMinutes()).toBe(19);
  });

  it('rejects non-conforming names', () => {
    expect(fitFileTimestamp('inProgressActivity.fit')).toBeNull();
    expect(fitFileTimestamp('Log.txt')).toBeNull();
    expect(fitFileTimestamp('2026-13-40-99-99-99.fit')).toBeNull();
  });
});

describe('matchFitFile', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zlp-fit-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('matches the closest fit within six hours', () => {
    writeFileSync(join(dir, '2026-01-20-18-19-16.fit'), 'x');
    writeFileSync(join(dir, '2026-01-20-20-01-00.fit'), 'x');
    writeFileSync(join(dir, 'inProgressActivity.fit'), 'x');
    const logTime = new Date(2026, 0, 20, 19, 50, 0);
    expect(matchFitFile(dir, logTime)).toBe(
      join(dir, '2026-01-20-20-01-00.fit'),
    );
  });

  it('lists every fit within the window, closest first', () => {
    writeFileSync(join(dir, '2026-01-20-18-19-16.fit'), 'x');
    writeFileSync(join(dir, '2026-01-20-20-01-00.fit'), 'x');
    writeFileSync(join(dir, '2026-01-25-12-00-00.fit'), 'x');
    const logTime = new Date(2026, 0, 20, 19, 50, 0);
    expect(matchFitFiles(dir, logTime)).toEqual([
      join(dir, '2026-01-20-20-01-00.fit'),
      join(dir, '2026-01-20-18-19-16.fit'),
    ]);
  });

  it('returns null when nothing is within six hours', () => {
    writeFileSync(join(dir, '2026-01-20-18-19-16.fit'), 'x');
    expect(matchFitFile(dir, new Date(2026, 0, 25, 12, 0, 0))).toBeNull();
  });

  it('returns null for a missing directory', () => {
    expect(matchFitFile(join(dir, 'nope'), new Date())).toBeNull();
  });
});

describe('resolveActivitiesDir', () => {
  let base: string;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'zlp-acts-'));
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  it('prefers the config directory when it exists', () => {
    const configured = join(base, 'configured');
    mkdirSync(configured);
    expect(resolveActivitiesDir(undefined, configured)).toBe(configured);
  });

  it('derives the sibling Activities dir next to the logs', () => {
    const root = join(base, 'User', 'AppData', 'Local', 'Zwift');
    const logs = join(root, 'logs');
    const acts = join(root, 'Activities');
    mkdirSync(logs, { recursive: true });
    mkdirSync(acts, { recursive: true });
    expect(resolveActivitiesDir(logs)).toBe(acts);
  });

  it('falls back to the Documents derivation for older installs', () => {
    const logs = join(base, 'User', 'AppData', 'Local', 'Zwift', 'logs');
    const acts = join(base, 'User', 'Documents', 'Zwift', 'Activities');
    mkdirSync(logs, { recursive: true });
    mkdirSync(acts, { recursive: true });
    expect(resolveActivitiesDir(logs)).toBe(acts);
  });

  it('returns null when nothing exists', () => {
    expect(resolveActivitiesDir(undefined, undefined)).toBeNull();
    expect(resolveActivitiesDir(join(base, 'nope'))).toBeNull();
  });
});
