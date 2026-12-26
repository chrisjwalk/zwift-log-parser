import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  detectConfigChanges,
  downsampleSamples,
  groupBySetting,
  parseLogTime,
  sortSessions,
  summarizeLog,
} from './comparison';
import type { ComparisonSession } from './comparison';

const FIXTURE_DIR = join(__dirname, '__fixtures__/comparison');

function session(
  overrides: Partial<ComparisonSession> = {},
): ComparisonSession {
  return {
    logFileName: 'Log.txt',
    ...overrides,
  };
}

describe('parseLogTime', () => {
  it('normalizes a Zwift log time into a sortable date-first string', () => {
    expect(parseLogTime('21:09:07 2026-01-08')).toBe('2026-01-08 21:09:07');
  });

  it('returns undefined for undefined or empty input', () => {
    expect(parseLogTime(undefined)).toBeUndefined();
    expect(parseLogTime('')).toBeUndefined();
  });

  it('returns undefined for malformed input', () => {
    expect(parseLogTime('2026-01-08 21:09:07')).toBeUndefined(); // date first
    expect(parseLogTime('21:09:07')).toBeUndefined(); // no date
    expect(parseLogTime('21:09:07 2026/01/08')).toBeUndefined(); // wrong separator
    expect(parseLogTime('2109:07 2026-01-08')).toBeUndefined(); // bad time shape
    expect(parseLogTime('21:09:07 2026-1-08')).toBeUndefined(); // short date
  });
});

describe('sortSessions', () => {
  it('sorts chronologically by log time', () => {
    const unsorted = [
      session({ logFileName: 'c.txt', date: '21:09:07 2026-01-08' }),
      session({ logFileName: 'a.txt', date: '10:00:00 2026-01-07' }),
      session({ logFileName: 'b.txt', date: '09:00:00 2026-01-08' }),
    ];
    const sorted = sortSessions(unsorted);
    expect(sorted.map((s) => s.logFileName)).toEqual([
      'a.txt',
      'b.txt',
      'c.txt',
    ]);
    // input is not mutated
    expect(unsorted.map((s) => s.logFileName)).toEqual([
      'c.txt',
      'a.txt',
      'b.txt',
    ]);
  });

  it('breaks date ties by file name', () => {
    const sorted = sortSessions([
      session({ logFileName: 'b.txt', date: '10:00:00 2026-01-08' }),
      session({ logFileName: 'a.txt', date: '10:00:00 2026-01-08' }),
    ]);
    expect(sorted.map((s) => s.logFileName)).toEqual(['a.txt', 'b.txt']);
  });

  it('places undated sessions after dated ones, sorted by file name', () => {
    const sorted = sortSessions([
      session({ logFileName: 'z.txt' }),
      session({ logFileName: 'dated.txt', date: '10:00:00 2026-01-08' }),
      session({ logFileName: 'a.txt' }),
    ]);
    expect(sorted.map((s) => s.logFileName)).toEqual([
      'dated.txt',
      'a.txt',
      'z.txt',
    ]);
  });

  it('sorts undated sessions by file name', () => {
    const sorted = sortSessions([
      session({ logFileName: 'b.txt' }),
      session({ logFileName: 'a.txt' }),
    ]);
    expect(sorted.map((s) => s.logFileName)).toEqual(['a.txt', 'b.txt']);
  });
});

describe('detectConfigChanges', () => {
  const fps = (avg: number) => ({
    avg,
    min: 0,
    max: 60,
    p1: 55,
    p95: 60,
    stdev: 1,
    count: 100,
  });

  it('returns no changes when settings are identical', () => {
    const sessions = [
      session({ graphicsProfile: 'ultra', resolution: '3840x2160' }),
      session({ graphicsProfile: 'ultra', resolution: '3840x2160' }),
    ];
    expect(detectConfigChanges(sessions)).toEqual([]);
  });

  it('detects a changed setting between consecutive sessions', () => {
    const changes = detectConfigChanges([
      session({ logFileName: 'old.txt', resolution: '3840x2160' }),
      session({ logFileName: 'new.txt', resolution: '2560x1440' }),
    ]);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toEqual({
      setting: 'resolution',
      from: '3840x2160',
      to: '2560x1440',
      logFileName: 'new.txt',
      date: undefined,
    });
  });

  it('reports every setting that changed in a single step', () => {
    const changes = detectConfigChanges([
      session({ graphicsProfile: 'high', resolution: '3840x2160' }),
      session({ graphicsProfile: 'ultra', resolution: '2560x1440' }),
    ]);
    expect(changes).toHaveLength(2);
    expect(changes.map((c) => c.setting)).toEqual([
      'graphicsProfile',
      'resolution',
    ]);
  });

  it('treats a missing value on either side as unknown, not a change', () => {
    const changes = detectConfigChanges([
      session({ resolution: '3840x2160' }),
      session({ resolution: undefined }),
      session({ graphicsProfile: undefined }),
      session({ graphicsProfile: 'ultra' }),
    ]);
    expect(changes).toEqual([]);
  });

  it('computes deltaFps and deltaScore against the previous session', () => {
    const changes = detectConfigChanges([
      session({ score: 75, fps: fps(58) }),
      session({ score: 81, fps: fps(60.24) }),
    ]);
    expect(changes).toHaveLength(0); // no setting changed

    const withSetting = detectConfigChanges([
      session({ score: 75, fps: fps(58), shadowResolution: '2048 x 2048' }),
      session({ score: 81, fps: fps(60.24), shadowResolution: '4096 x 4096' }),
    ]);
    expect(withSetting[0].deltaFps).toBe(2.2);
    expect(withSetting[0].deltaScore).toBe(6);
  });

  it('omits deltas when either session lacks FPS or score', () => {
    const changes = detectConfigChanges([
      session({ score: 75, resolution: '3840x2160' }),
      session({ score: 81, resolution: '2560x1440' }),
    ]);
    expect(changes[0].deltaFps).toBeUndefined();
    expect(changes[0].deltaScore).toBe(6);

    const noScore = detectConfigChanges([
      session({ fps: fps(58), resolution: '3840x2160' }),
      session({ fps: fps(60), resolution: '2560x1440' }),
    ]);
    expect(noScore[0].deltaFps).toBe(2);
    expect(noScore[0].deltaScore).toBeUndefined();
  });
});

describe('groupBySetting', () => {
  const fps = (avg: number, p95: number) => ({
    avg,
    min: 0,
    max: 60,
    p1: 55,
    p95,
    stdev: 1,
    count: 100,
  });

  it('returns no groups for empty input', () => {
    expect(groupBySetting([], 'gpu')).toEqual([]);
  });

  it('groups sessions by value and counts them', () => {
    const groups = groupBySetting(
      [
        session({ graphicsProfile: 'ultra' }),
        session({ graphicsProfile: 'high' }),
        session({ graphicsProfile: 'high' }),
      ],
      'graphicsProfile',
    );
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.value).sort()).toEqual(['high', 'ultra']);
    expect(groups.find((g) => g.value === 'high')?.sessionCount).toBe(2);
    expect(groups.find((g) => g.value === 'ultra')?.sessionCount).toBe(1);
  });

  it('averages FPS over sessions that have it, ignoring the rest', () => {
    const groups = groupBySetting(
      [
        session({ gpu: 'RTX 5060', fps: fps(60, 58) }),
        session({ gpu: 'RTX 5060', fps: fps(50, 40) }),
        session({ gpu: 'RTX 5060' }), // no fps — counts, no stats
      ],
      'gpu',
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].sessionCount).toBe(3);
    expect(groups[0].avgFps).toBe(55);
    expect(groups[0].p95Fps).toBe(49);
  });

  it('excludes sessions without the setting', () => {
    const groups = groupBySetting(
      [session({ resolution: '3840x2160' }), session({})],
      'resolution',
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].sessionCount).toBe(1);
  });

  it('ranks groups by mean avg FPS, best first', () => {
    const groups = groupBySetting(
      [
        session({ resolution: '1920x1080', fps: fps(58, 55) }),
        session({ resolution: '3840x2160', fps: fps(42, 30) }),
      ],
      'resolution',
    );
    expect(groups.map((g) => g.value)).toEqual(['1920x1080', '3840x2160']);
    expect(groups[0].avgFps).toBe(58);
    expect(groups[1].p95Fps).toBe(30);
  });

  it('sorts groups without FPS last and breaks ties by value', () => {
    const groups = groupBySetting(
      [
        session({ gpu: 'RTX 4060', fps: fps(50, 45) }),
        session({ gpu: 'GTX 1660', fps: fps(50, 45) }),
        session({ gpu: 'IGP' }),
      ],
      'gpu',
    );
    expect(groups.map((g) => g.value)).toEqual(['GTX 1660', 'RTX 4060', 'IGP']);
    expect(groups[2].avgFps).toBeUndefined();
  });
});

describe('downsampleSamples', () => {
  it('returns the input unchanged when at or under the target', () => {
    expect(downsampleSamples([1, 2, 3], 3)).toEqual([1, 2, 3]);
    expect(downsampleSamples([1, 2, 3], 10)).toEqual([1, 2, 3]);
  });

  it('bucket-averages down to at most the target size', () => {
    const samples = [10, 20, 30, 40, 50, 60];
    expect(downsampleSamples(samples, 3)).toEqual([15, 35, 55]);
  });

  it('handles uneven buckets with a smaller final bucket', () => {
    const samples = [10, 20, 30, 40, 50];
    expect(downsampleSamples(samples, 2)).toEqual([20, 45]);
  });

  it('never exceeds the target length', () => {
    const samples = Array.from({ length: 1000 }, (_, i) => i % 60);
    const result = downsampleSamples(samples, 720);
    expect(result.length).toBeLessThanOrEqual(720);
  });
});

describe('summarizeLog', () => {
  it('extracts metadata, FPS stats, samples, duration, and diagnosis', () => {
    const content = [
      '[21:09:07] Log Time: 21:09:07 2026-01-08',
      '[21:09:07] Graphics Renderer: NVIDIA GeForce RTX 5060/PCIe/SSE2',
      '[21:09:07] Using ultra graphics profile',
      '[21:09:07] Changed resolution to 3840 x 2160',
      '[21:09:07] Changed shadow resolution to 4096 x 4096',
      '[21:09:55] FPS 18.45, 12481, 13518, -4897',
      '[21:10:03] FPS 120.48, 12481, 13518, -4897',
      '[21:10:11] FPS 120.00, 12481, 13518, -4897',
    ].join('\n');

    const summary = summarizeLog(content, 'Log.txt');
    expect(summary.logFileName).toBe('Log.txt');
    expect(summary.date).toBe('21:09:07 2026-01-08');
    expect(summary.gpu).toBe('NVIDIA GeForce RTX 5060');
    expect(summary.graphicsProfile).toBe('ultra');
    expect(summary.resolution).toBe('3840x2160');
    expect(summary.shadowResolution).toBe('4096x4096');
    expect(summary.fps?.count).toBe(3);
    expect(summary.fps?.avg).toBeCloseTo(86.31, 2);
    expect(summary.samples).toEqual([18.45, 120.48, 120]);
    expect(summary.startTime).toBe('21:09:55');
    expect(summary.endTime).toBe('21:10:11');
    expect(summary.duration).toBe('16s');
    expect(summary.score).toBeDefined();
    expect(summary.grade).toBeDefined();
  });

  it('handles a log with no FPS entries', () => {
    const summary = summarizeLog(
      '[21:09:07] Log Time: 21:09:07 2026-01-08',
      'Log.txt',
    );
    expect(summary.fps?.count).toBe(0);
    expect(summary.samples).toEqual([]);
    expect(summary.duration).toBeUndefined();
    expect(summary.startTime).toBeUndefined();
    expect(summary.endTime).toBeUndefined();
  });

  it('handles completely empty content', () => {
    const summary = summarizeLog('', 'empty.txt');
    expect(summary.fps?.count).toBe(0);
    expect(summary.date).toBeUndefined();
    expect(summary.duration).toBeUndefined();
  });
});

describe('comparison fixture pipeline', () => {
  // Three synthetic sessions in real Zwift log format with deliberate
  // config differences — see __fixtures__/comparison/README.md
  const load = (name: string): string =>
    readFileSync(join(FIXTURE_DIR, name), 'utf-8');

  const sessions = ['session-01.txt', 'session-02.txt', 'session-03.txt'].map(
    (name) => summarizeLog(load(name), name),
  );

  it('summarizes all three fixtures with their settings and scores', () => {
    const sorted = sortSessions(sessions);
    expect(sorted.map((s) => s.logFileName)).toEqual([
      'session-01.txt',
      'session-02.txt',
      'session-03.txt',
    ]);
    expect(sorted[0]).toMatchObject({
      graphicsProfile: 'ultra',
      resolution: '3840x2160',
      shadowResolution: '2048x2048',
      gpu: 'NVIDIA GeForce RTX 3060',
      score: 85,
      grade: 'B',
    });
    expect(sorted[0].fps?.avg).toBeCloseTo(44, 5);
    expect(sorted[1]).toMatchObject({
      graphicsProfile: 'high',
      resolution: '2560x1440',
      score: 98,
      grade: 'A',
    });
    expect(sorted[1].fps?.avg).toBeCloseTo(58.2, 5);
    expect(sorted[2]).toMatchObject({
      shadowResolution: '4096x4096',
      score: 91,
      grade: 'A',
    });
    expect(sorted[2].fps?.avg).toBeCloseTo(54.6, 5);
  });

  it('detects the config changes between consecutive sessions', () => {
    const changes = detectConfigChanges(sortSessions(sessions));
    expect(changes).toHaveLength(3);
    expect(changes[0]).toMatchObject({
      setting: 'graphicsProfile',
      from: 'ultra',
      to: 'high',
      logFileName: 'session-02.txt',
      deltaFps: 14.2,
      deltaScore: 13,
    });
    expect(changes[1]).toMatchObject({
      setting: 'resolution',
      from: '3840x2160',
      to: '2560x1440',
      logFileName: 'session-02.txt',
      deltaFps: 14.2,
      deltaScore: 13,
    });
    expect(changes[2]).toMatchObject({
      setting: 'shadowResolution',
      from: '2048x2048',
      to: '4096x4096',
      logFileName: 'session-03.txt',
      deltaFps: -3.6,
      deltaScore: -7,
    });
  });

  it('groups settings by value with combined performance', () => {
    const sorted = sortSessions(sessions);
    const profiles = groupBySetting(sorted, 'graphicsProfile');
    expect(profiles).toHaveLength(2);
    expect(profiles[0]).toMatchObject({
      value: 'high',
      sessionCount: 2,
      avgFps: 56.4,
      p95Fps: 57.5,
    });
    expect(profiles[1]).toMatchObject({
      value: 'ultra',
      sessionCount: 1,
      avgFps: 44,
      p95Fps: 46,
    });
  });
});
