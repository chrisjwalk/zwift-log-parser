import { describe, expect, it } from 'vitest';
import { filterRecordsByWindow, mergeFitFiles } from './fit-merge';
import type { FitFile } from './fit';

function record(
  time: string,
  values: Partial<Omit<FitFile['records'][number], 'time'>>,
): FitFile['records'][number] {
  return { time, ...values };
}

describe('mergeFitFiles', () => {
  it('drops duplicate prefixes and merges records by time', () => {
    const files: FitFile[] = [
      {
        records: [
          record('2026-12-05T18:49:00.000Z', { power: 100, distance: 10 }),
          record('2026-12-05T18:49:05.000Z', { power: 120, distance: 20 }),
        ],
        sessions: [],
      },
      {
        // the inProgress prefix — fully contained in the third file
        records: [
          record('2026-12-05T19:08:00.000Z', { speed: 9, distance: 1 }),
        ],
        sessions: [],
      },
      {
        records: [
          record('2026-12-05T19:08:00.000Z', { power: 150, distance: 1 }),
          record('2026-12-05T19:08:05.000Z', { power: 160, distance: 2 }),
        ],
        sessions: [],
      },
    ];
    const merged = mergeFitFiles(files);
    expect(merged.records.map((entry) => entry.time)).toEqual([
      '2026-12-05T18:49:00.000Z',
      '2026-12-05T18:49:05.000Z',
      '2026-12-05T19:08:00.000Z',
      '2026-12-05T19:08:05.000Z',
    ]);
    expect(merged.totalDistance).toBe(22);
    expect(merged.avgPower).toBeCloseTo(132.5);
    expect(merged.maxPower).toBe(160);
  });

  it('computes stats from nonzero values only', () => {
    const files: FitFile[] = [
      {
        records: [
          record('2026-12-05T18:49:00.000Z', { power: 0, heartRate: 0 }),
          record('2026-12-05T18:49:05.000Z', {
            power: 200,
            heartRate: 150,
            cadence: 90,
          }),
        ],
        sessions: [],
      },
    ];
    const merged = mergeFitFiles(files);
    expect(merged.avgPower).toBe(200);
    expect(merged.avgHeartRate).toBe(150);
    expect(merged.avgCadence).toBe(90);
  });

  it('filters records by a time window', () => {
    const files: FitFile[] = [
      {
        records: [
          record('2026-01-07T10:05:00.000Z', { power: 100 }),
          record('2026-01-07T10:35:00.000Z', { power: 200 }),
        ],
        sessions: [],
      },
    ];
    const { records } = mergeFitFiles(files);
    const window = filterRecordsByWindow(
      records,
      new Date('2026-01-07T10:00:00.000Z'),
      new Date('2026-01-07T10:30:00.000Z'),
    );
    expect(window).toHaveLength(1);
    expect(window[0].power).toBe(100);
  });

  it('handles an empty set', () => {
    expect(mergeFitFiles([])).toEqual({
      records: [],
      totalDistance: undefined,
      avgPower: undefined,
      maxPower: undefined,
      avgHeartRate: undefined,
      maxHeartRate: undefined,
      avgCadence: undefined,
      maxCadence: undefined,
      avgSpeed: undefined,
      maxSpeed: undefined,
    });
  });
});
