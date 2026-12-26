import FitParser from 'fit-file-parser';
import type { ParsedFit } from 'fit-file-parser';

// ---------------------------------------------------------------------------
// FIT activity files (Zwift writes one per ride) — parsed by the standard
// fit-file-parser package and re-exported in the shapes the dashboard uses:
// per-second records (power/cadence/heart rate/speed/distance/altitude) and
// the session summary (averages, maxima, calories, ascent).
// ---------------------------------------------------------------------------

export interface FitRecord {
  /** ISO timestamp from the FIT file */
  time: string;
  power?: number;
  cadence?: number;
  heartRate?: number;
  /** m/s */
  speed?: number;
  /** meters */
  distance?: number;
  /** meters */
  altitude?: number;
}

export interface FitSession {
  /** ISO timestamp */
  startTime: string;
  totalElapsedTime?: number;
  /** meters */
  totalDistance?: number;
  /** meters */
  totalAscent?: number;
  totalCalories?: number;
  avgPower?: number;
  maxPower?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number;
  maxCadence?: number;
  avgSpeed?: number;
  maxSpeed?: number;
}

export interface FitFile {
  records: FitRecord[];
  sessions: FitSession[];
}

type RawRecord = Record<string, unknown>;
type RawSession = Record<string, unknown>;

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date((value + 631065600) * 1000).toISOString();
  }
  return String(value ?? '');
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

export function mapRecord(raw: RawRecord): FitRecord {
  return {
    time: iso(raw.timestamp),
    power: num(raw.power),
    cadence: num(raw.cadence),
    heartRate: num(raw.heart_rate),
    speed: num(raw.speed),
    distance: num(raw.distance),
    altitude: num(raw.altitude),
  };
}

export function mapSession(raw: RawSession): FitSession {
  return {
    startTime: iso(raw.start_time ?? raw.timestamp),
    totalElapsedTime: num(raw.total_elapsed_time),
    totalDistance: num(raw.total_distance),
    totalAscent: num(raw.total_ascent),
    totalCalories: num(raw.total_calories),
    avgPower: num(raw.avg_power),
    maxPower: num(raw.max_power),
    avgHeartRate: num(raw.avg_heart_rate),
    maxHeartRate: num(raw.max_heart_rate),
    avgCadence: num(raw.avg_cadence),
    maxCadence: num(raw.max_cadence),
    avgSpeed: num(raw.avg_speed),
    maxSpeed: num(raw.max_speed),
  };
}

export function parseFit(buffer: ArrayBuffer): Promise<FitFile> {
  // Zwift sometimes writes a .fit whose header data-size field is 0 while
  // the records are all present (an interrupted finalize). Repair the size
  // from the actual length before parsing.
  const source = new Uint8Array(buffer);
  const view = new DataView(
    source.buffer,
    source.byteOffset,
    source.byteLength,
  );
  if (view.getUint32(4, true) === 0 && source.length > 14) {
    const repaired = Uint8Array.from(source);
    const trueSize = source.length - 14 - 2; // trailing CRC
    repaired[4] = trueSize & 0xff;
    repaired[5] = (trueSize >> 8) & 0xff;
    repaired[6] = (trueSize >> 16) & 0xff;
    repaired[7] = (trueSize >> 24) & 0xff;
    buffer = repaired.buffer;
  }
  return new Promise((resolve, reject) => {
    const parser = new FitParser({ force: true, mode: 'both' });
    parser.parse(
      buffer,
      (error: string | undefined, data: ParsedFit | undefined) => {
        if (error) {
          reject(new Error(error));
          return;
        }
        if (!data) {
          reject(new Error('fit-file-parser returned no data'));
          return;
        }
        const activity =
          (data.activity as Record<string, unknown> | undefined) ?? {};
        const activityRecords = (
          data.activity as Record<string, unknown> | undefined
        )?.records;
        const rawRecords =
          Array.isArray(activityRecords) && activityRecords.length > 0
            ? activityRecords
            : data.records;
        const records = Array.isArray(rawRecords)
          ? (rawRecords as RawRecord[]).map(mapRecord)
          : [];
        const sessions = Array.isArray(activity.sessions)
          ? (activity.sessions as RawSession[]).map(mapSession)
          : [];
        resolve({ records, sessions });
      },
    );
  });
}
