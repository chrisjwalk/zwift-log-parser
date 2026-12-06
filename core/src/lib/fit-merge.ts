import type { FitFile, FitRecord } from './fit';

// ---------------------------------------------------------------------------
// Zwift chunks a ride across several .fit files (an early file, then a
// later one, plus an inProgress prefix that duplicates the final file's
// opening). Merging rebuilds the full ride: duplicate-prefix files are
// dropped, records are sorted and deduped by timestamp, and stats come
// from the merged stream rather than any single file's summary.
// ---------------------------------------------------------------------------

export interface MergedFit {
  records: FitRecord[];
  /** Sum of each file's cumulative distance — files don't overlap after prefix removal. */
  totalDistance?: number;
  avgPower?: number;
  maxPower?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number;
  maxCadence?: number;
  avgSpeed?: number;
  maxSpeed?: number;
}

/** The records whose timestamps fall inside the window, inclusive. */
export function filterRecordsByWindow(
  records: FitRecord[],
  start: Date,
  end: Date,
): FitRecord[] {
  return records.filter((record) => {
    const time = new Date(record.time).getTime();
    return time >= start.getTime() && time <= end.getTime();
  });
}

function average(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function maxOf(values: number[]): number | undefined {
  return values.length > 0 ? Math.max(...values) : undefined;
}

/** A file is a duplicate prefix when another file fully contains its time range. */
function rangeContains(outer: FitRecord[], inner: FitRecord[]): boolean {
  if (inner.length === 0) return true;
  const outerStart = outer[0]?.time;
  const outerEnd = outer[outer.length - 1]?.time;
  const innerStart = inner[0]?.time;
  const innerEnd = inner[inner.length - 1]?.time;
  if (!outerStart || !outerEnd || !innerStart || !innerEnd) return false;
  return innerStart >= outerStart && innerEnd <= outerEnd;
}

export function mergeFitFiles(files: FitFile[]): MergedFit {
  const withRecords = files.filter((file) => file.records.length > 0);

  // Drop duplicate prefixes (the inProgress file) and identical copies:
  // iterate oldest-first, keeping a file unless an already-kept file's
  // range contains it with at least as many records.
  const ordered = [...withRecords].sort((a, b) => {
    const byStart = (a.records[0]?.time ?? '').localeCompare(
      b.records[0]?.time ?? '',
    );
    return byStart !== 0 ? byStart : b.records.length - a.records.length;
  });
  const kept: FitFile[] = [];
  for (const file of ordered) {
    const contained = kept.some(
      (other) =>
        rangeContains(other.records, file.records) &&
        other.records.length >= file.records.length,
    );
    if (!contained) kept.push(file);
  }

  // sort all records by time; on a duplicate timestamp keep the entry with
  // more defined fields
  const byTime = new Map<string, FitRecord>();
  for (const file of kept) {
    for (const record of file.records) {
      const existing = byTime.get(record.time);
      if (!existing) {
        byTime.set(record.time, { ...record });
        continue;
      }
      for (const key of [
        'power',
        'cadence',
        'heartRate',
        'speed',
        'distance',
        'altitude',
      ] as const) {
        if (existing[key] === undefined && record[key] !== undefined) {
          existing[key] = record[key];
        }
      }
    }
  }
  const records = [...byTime.values()].sort((a, b) =>
    a.time.localeCompare(b.time),
  );

  const distances = kept
    .map((file) => file.records[file.records.length - 1]?.distance)
    .filter((distance): distance is number => distance !== undefined);

  const powers = records
    .map((record) => record.power)
    .filter((power): power is number => power !== undefined && power > 0);
  const heartRates = records
    .map((record) => record.heartRate)
    .filter((hr): hr is number => hr !== undefined && hr > 0);
  const cadences = records
    .map((record) => record.cadence)
    .filter(
      (cadence): cadence is number => cadence !== undefined && cadence > 0,
    );
  const speeds = records
    .map((record) => record.speed)
    .filter((speed): speed is number => speed !== undefined && speed > 0);

  return {
    records,
    totalDistance:
      distances.length > 0
        ? distances.reduce((sum, distance) => sum + distance, 0)
        : undefined,
    avgPower: average(powers),
    maxPower: maxOf(powers),
    avgHeartRate: average(heartRates),
    maxHeartRate: maxOf(heartRates),
    avgCadence: average(cadences),
    maxCadence: maxOf(cadences),
    avgSpeed: average(speeds),
    maxSpeed: maxOf(speeds),
  };
}
