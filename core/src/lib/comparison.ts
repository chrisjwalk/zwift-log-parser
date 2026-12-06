import { diagnoseSession } from './diagnostics';
import type { FpsStats } from './parser';
import { ZwiftLogParser } from './parser';

// ---------------------------------------------------------------------------
// Multi-log comparison model. Everything here is pure (except summarizeLog,
// which parses raw log content via ZwiftLogParser) so the report renderer and
// the CLI both consume the same analysis.
// ---------------------------------------------------------------------------

export type ComparisonGrade = 'A' | 'B' | 'C' | 'D' | 'F';

/** One log's worth of summary data for a comparison report. */
export type ComparisonSession = {
  logFileName: string;
  /** Raw metadata.logTime — "HH:MM:SS YYYY-MM-DD" */
  date?: string;
  /** Formatted session duration (first → last FPS sample) */
  duration?: string;
  gpu?: string;
  graphicsProfile?: string;
  resolution?: string;
  shadowResolution?: string;
  /** Whole-session FPS stats */
  fps?: FpsStats;
  /** Raw FPS samples (downsampled at render time) */
  samples?: number[];
  startTime?: string;
  endTime?: string;
  score?: number;
  grade?: ComparisonGrade;
  /** Equipped bike ID — numeric; differs when the player changed frames. */
  bikeId?: string;
};

/** Settings tracked for config-change detection between consecutive sessions. */
export const COMPARED_SETTINGS = [
  'gpu',
  'graphicsProfile',
  'resolution',
  'shadowResolution',
] as const;

export type SettingKey = (typeof COMPARED_SETTINGS)[number];

export const SETTING_LABELS: Record<SettingKey, string> = {
  gpu: 'GPU',
  graphicsProfile: 'Profile',
  resolution: 'Resolution',
  shadowResolution: 'Shadow Res',
};

/** A single setting that differs from the previous (chronological) session. */
export type ConfigChange = {
  date?: string;
  logFileName: string;
  setting: SettingKey;
  from?: string;
  to?: string;
  /** Current session avg FPS − previous session avg FPS */
  deltaFps?: number;
  /** Current session score − previous session score */
  deltaScore?: number;
};

/** Sessions sharing one setting value, with their combined performance. */
export type SettingGroup = {
  value: string;
  sessionCount: number;
  /** Mean of session avg FPS (sessions with FPS only) */
  avgFps?: number;
  /** Mean of session P95 FPS (sessions with FPS only) */
  p95Fps?: number;
};

function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

/**
 * Normalizes a Zwift log time ("HH:MM:SS YYYY-MM-DD") into a sortable,
 * display-ready "YYYY-MM-DD HH:MM:SS" string. Returns undefined for anything
 * malformed so an unparseable date never corrupts ordering.
 */
export function parseLogTime(value: string | undefined): string | undefined {
  if (!value) return undefined;
  // Pure string scanning — uncontrolled log content stays out of regexes
  const separator = value.indexOf(' ');
  if (separator !== 8) return undefined;
  const time = value.slice(0, 8);
  const date = value.slice(9);
  if (time.length !== 8 || date.length !== 10) return undefined;
  if (
    time[2] !== ':' ||
    time[5] !== ':' ||
    date[4] !== '-' ||
    date[7] !== '-'
  ) {
    return undefined;
  }
  return `${date} ${time}`;
}

/**
 * Chronological copy of sessions: dated sessions first (by log time, then
 * file name), then undated sessions (by file name). Does not mutate input.
 */
export function sortSessions(
  sessions: ComparisonSession[],
): ComparisonSession[] {
  return [...sessions].sort((a, b) => {
    const aDate = parseLogTime(a.date);
    const bDate = parseLogTime(b.date);
    if (aDate && bDate) {
      if (aDate !== bDate) return aDate < bDate ? -1 : 1;
      return a.logFileName.localeCompare(b.logFileName);
    }
    if (aDate) return -1;
    if (bDate) return 1;
    return a.logFileName.localeCompare(b.logFileName);
  });
}

/**
 * Settings that differ from the immediately previous session, in order.
 * Expects `sessions` to already be in chronological order (see sortSessions).
 * A missing value on either side is treated as unknown data, not a change.
 */
export function detectConfigChanges(
  sessions: ComparisonSession[],
): ConfigChange[] {
  const changes: ConfigChange[] = [];
  for (let i = 1; i < sessions.length; i++) {
    const prev = sessions[i - 1];
    const curr = sessions[i];
    for (const setting of COMPARED_SETTINGS) {
      const from = prev[setting];
      const to = curr[setting];
      if (!from || !to || from === to) continue;

      const change: ConfigChange = {
        date: curr.date,
        logFileName: curr.logFileName,
        setting,
        from,
        to,
      };
      if (prev.fps && curr.fps) {
        change.deltaFps = round1(curr.fps.avg - prev.fps.avg);
      }
      if (prev.score !== undefined && curr.score !== undefined) {
        change.deltaScore = curr.score - prev.score;
      }
      changes.push(change);
    }
  }
  return changes;
}

/**
 * Groups sessions by one setting's value, ranked by mean avg FPS (best
 * first). Sessions without the setting or without FPS still count toward
 * sessionCount, but groups with no FPS at all carry no performance numbers
 * and sort last.
 */
export function groupBySetting(
  sessions: ComparisonSession[],
  setting: SettingKey,
): SettingGroup[] {
  const byValue = new Map<string, ComparisonSession[]>();
  for (const session of sessions) {
    const value = session[setting];
    if (!value) continue;
    const list = byValue.get(value);
    if (list) {
      list.push(session);
    } else {
      byValue.set(value, [session]);
    }
  }

  return [...byValue.entries()]
    .map(([value, list]) => {
      const withFps = list.filter(
        (session): session is ComparisonSession & { fps: FpsStats } =>
          session.fps !== undefined,
      );
      const group: SettingGroup = { value, sessionCount: list.length };
      if (withFps.length > 0) {
        group.avgFps = round1(
          withFps.reduce((sum, session) => sum + session.fps.avg, 0) /
            withFps.length,
        );
        group.p95Fps = round1(
          withFps.reduce((sum, session) => sum + session.fps.p95, 0) /
            withFps.length,
        );
      }
      return group;
    })
    .sort((a, b) => {
      const aAvg = a.avgFps ?? -Infinity;
      const bAvg = b.avgFps ?? -Infinity;
      if (aAvg !== bAvg) return bAvg - aAvg;
      return a.value.localeCompare(b.value);
    });
}

/**
 * Bucket-average downsampling for charts (mirrors ZwiftLogParser#downsampleData
 * as a standalone function so comparison code stays free of parser instances).
 */
export function downsampleSamples(samples: number[], target: number): number[] {
  if (samples.length <= target) return samples;

  const bucketSize = Math.ceil(samples.length / target);
  const result: number[] = [];
  for (let i = 0; i < samples.length; i += bucketSize) {
    const bucket = samples.slice(i, i + bucketSize);
    result.push(bucket.reduce((a, b) => a + b, 0) / bucket.length);
  }
  return result;
}

/**
 * Parses raw log content into a ComparisonSession: metadata, whole-session
 * FPS stats, sample timestamps, and the diagnostics score/grade.
 */
export function summarizeLog(
  content: string,
  logFileName: string,
): ComparisonSession {
  const parser = new ZwiftLogParser();
  const metadata = parser.parseMetadata(content);
  const entries = parser.parseFPSLines(content);
  const fps = parser.calculateFpsStats(entries.map((entry) => entry.fps));
  const diagnosis = diagnoseSession({
    fps,
    metadata,
    networkStats: parser.parseNetworkStats(content),
  });

  const startTime = entries[0]?.timestamp;
  const endTime = entries[entries.length - 1]?.timestamp;

  const gameData = parser.parseGameData(content);

  return {
    logFileName,
    date: metadata.logTime,
    bikeId: gameData.bikeId,
    duration:
      startTime && endTime
        ? parser.calculateDuration(startTime, endTime)
        : undefined,
    gpu: metadata.gpu,
    graphicsProfile: metadata.graphicsProfile,
    resolution: metadata.resolution,
    shadowResolution: metadata.shadowResolution,
    fps,
    samples: entries.map((entry) => entry.fps),
    startTime,
    endTime,
    score: diagnosis?.score,
    grade: diagnosis?.grade,
  };
}
