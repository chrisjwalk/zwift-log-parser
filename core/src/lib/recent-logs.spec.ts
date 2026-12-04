import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  RECENT_LOGS_LIMIT,
  loadRecentLogs,
  recentLogsPath,
  saveRecentLog,
} from './recent-logs';

describe('recentLogsPath', () => {
  it('points at the XDG-style config location', () => {
    expect(recentLogsPath('/home/test')).toBe(
      '/home/test/.config/zwift-log-parser/recent.json',
    );
  });
});

describe('recent logs persistence', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zlp-recent-'));
    file = join(dir, 'recent.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads an empty list when the file does not exist', () => {
    expect(loadRecentLogs(file)).toEqual([]);
  });

  it('round-trips saved logs', () => {
    saveRecentLog('/logs/a.txt', file);
    expect(loadRecentLogs(file)).toEqual(['/logs/a.txt']);
  });

  it('moves a re-picked log to the front without duplicating', () => {
    saveRecentLog('/logs/a.txt', file);
    saveRecentLog('/logs/b.txt', file);
    saveRecentLog('/logs/a.txt', file);
    expect(loadRecentLogs(file)).toEqual(['/logs/a.txt', '/logs/b.txt']);
  });

  it(`caps the list at ${RECENT_LOGS_LIMIT}`, () => {
    for (let i = 0; i < RECENT_LOGS_LIMIT + 3; i++) {
      saveRecentLog(`/logs/${i}.txt`, file);
    }
    const list = loadRecentLogs(file);
    expect(list).toHaveLength(RECENT_LOGS_LIMIT);
    expect(list[0]).toBe(`/logs/${RECENT_LOGS_LIMIT + 2}.txt`);
  });

  it('creates missing parent directories', () => {
    const nested = join(dir, 'deep', 'nested', 'recent.json');
    saveRecentLog('/logs/a.txt', nested);
    expect(loadRecentLogs(nested)).toEqual(['/logs/a.txt']);
  });

  it('returns an empty list for corrupted JSON', () => {
    writeFileSync(file, 'not json {');
    expect(loadRecentLogs(file)).toEqual([]);
  });

  it('ignores non-string entries', () => {
    writeFileSync(file, JSON.stringify(['/logs/a.txt', 42, { path: 'x' }]));
    expect(loadRecentLogs(file)).toEqual(['/logs/a.txt']);
  });

  it('does not throw when the file cannot be written', () => {
    // a regular file where the parent directory should be
    const blocker = join(dir, 'blocker');
    writeFileSync(blocker, 'file');
    const list = saveRecentLog('/logs/a.txt', join(blocker, 'recent.json'));
    expect(list).toEqual(['/logs/a.txt']);
  });

  it('does not throw when the directory cannot be created', () => {
    const blocker = join(dir, 'blocker.txt');
    writeFileSync(blocker, 'file');
    // parent is a file, mkdirSync fails
    expect(() =>
      saveRecentLog('/logs/a.txt', join(blocker, 'recent.json')),
    ).not.toThrow();
  });
});
