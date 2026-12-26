import { describe, expect, it } from 'vitest';
import { mapRecord, mapSession, parseFit } from './fit';

// ---------------------------------------------------------------------------
// A tiny FIT file built byte by byte: header, file_id, record definition,
// two record messages, session definition, one session message. Mirrors the
// real binary layout so the parser is exercised against the format, not a
// mock.
// ---------------------------------------------------------------------------

function fitBytes(): Uint8Array<ArrayBuffer> {
  const chunks: Uint8Array[] = [];

  const header = new Uint8Array(14);
  header[0] = 14; // header size
  header[1] = 0x20; // protocol 2.0
  header[8] = 0x2e; // '.'
  header[9] = 0x46; // 'F'
  header[10] = 0x49; // 'I'
  header[11] = 0x54; // 'T'
  chunks.push(header);

  const def = (
    local: number,
    globalNum: number,
    fields: Array<[number, number, number]>,
  ) => {
    const b = new Uint8Array(7 + fields.length * 3);
    b[0] = 0x60 | local; // bit 5: developer data follows
    b[1] = 0; // reserved
    b[2] = 0; // little endian
    b[3] = globalNum & 0xff;
    b[4] = (globalNum >> 8) & 0xff;
    b[5] = fields.length;
    fields.forEach(([num, size, baseType], i) => {
      b[6 + i * 3] = num;
      b[7 + i * 3] = size;
      b[8 + i * 3] = baseType;
    });
    b[6 + fields.length * 3] = 0; // developer field count
    chunks.push(b);
  };

  const data = (local: number, values: Array<[number, number]>): Uint8Array => {
    const b = new Uint8Array(1 + values.reduce((s, [, size]) => s + size, 0));
    let i = 0;
    b[i++] = local;
    for (const [v, size] of values) {
      for (let byte = 0; byte < size; byte++) {
        b[i++] = (v >> (byte * 8)) & 0xff;
      }
    }
    return b;
  };

  def(0, 0, [
    [0, 1, 0x00], // type (enum)
    [1, 2, 0x84], // manufacturer
    [2, 2, 0x84], // product
    [3, 4, 0x0c], // serial_number
  ]);
  chunks.push(
    data(0, [
      [4, 1],
      [255, 2],
      [1, 2],
      [0, 4],
    ]),
  ); // file_id data
  def(1, 20, [
    [253, 4, 0x86], // timestamp
    [3, 1, 0x02], // heart_rate
    [4, 1, 0x02], // cadence
    [7, 2, 0x84], // power
    [6, 2, 0x84], // speed (mm/s * 1000)
    [5, 4, 0x86], // distance (cm * 100)
    [2, 2, 0x84], // altitude (m * 5 + 500)
  ]);
  def(2, 18, [
    [253, 4, 0x86], // timestamp
    [7, 4, 0x86], // total_elapsed_time (ms)
    [13, 4, 0x86], // total_distance (cm * 100)
    [14, 2, 0x84], // total_ascent (m)
    [11, 2, 0x84], // total_calories
    [25, 2, 0x84], // avg_power
    [26, 2, 0x84], // max_power
    [23, 1, 0x02], // avg_heart_rate
    [24, 1, 0x02], // max_heart_rate
    [21, 1, 0x02], // avg_cadence
    [16, 2, 0x84], // avg_speed
  ]);

  // two record messages: t0, t0+5
  chunks.push(
    data(1, [
      [0, 4], // timestamp
      [142, 1], // heart_rate
      [87, 1], // cadence
      [220, 2], // power
      [9723, 2], // speed
      [125400, 4], // distance
      [4000, 2], // altitude
    ]),
  );
  chunks.push(
    data(1, [
      [5, 4],
      [145, 1],
      [90, 1],
      [240, 2],
      [9867, 2],
      [130400, 4],
      [4200, 2],
    ]),
  );

  // session: timestamp 5, elapsed 3_600_000 ms, distance 2_400_000 cm,
  // ascent 120 m, calories 310, avg power 230, max 400, avg hr 144, max 151,
  // avg cadence 88, avg speed 9720 mm/s
  chunks.push(
    data(2, [
      [5, 4], // timestamp
      [5, 4], // start_time
      [3600000, 4], // total_elapsed_time
      [2400000, 4], // total_distance
      [120, 2], // total_ascent
      [310, 2], // total_calories
      [230, 2], // avg_power
      [400, 2], // max_power
      [144, 1], // avg_heart_rate
      [151, 1], // max_heart_rate
      [88, 1], // avg_cadence
      [9720, 2], // avg_speed
    ]),
  );

  // stitch + set the data size in the header
  const body = new Uint8Array(
    chunks.reduce((sum, chunk) => sum + chunk.length, 0),
  );
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  body[4] = (body.length - 14) & 0xff;
  body[5] = ((body.length - 14) >> 8) & 0xff;
  body[6] = ((body.length - 14) >> 16) & 0xff;
  body[7] = ((body.length - 14) >> 24) & 0xff;
  return body;
}

describe('parseFit', () => {
  it('rejects non-FIT input', async () => {
    await expect(parseFit(new Uint8Array(20).buffer)).rejects.toThrow();
  });

  it('parses record telemetry with scaled values', async () => {
    const { records } = await parseFit(fitBytes().buffer);
    expect(records).toHaveLength(2);
    expect(records[0]).toEqual({
      time: '1989-12-31T00:00:00.000Z',
      heartRate: 142,
      cadence: 87,
      power: 220,
      speed: 9.723,
      distance: 1254,
      altitude: 300, // 4000 / 5 - 500
    });
    expect(records[1].power).toBe(240);
    expect(records[1].distance).toBe(1304);
  });

  it('repairs a zeroed data-size header the way Zwift writes it', async () => {
    const bytes = fitBytes();
    bytes[4] = 0;
    bytes[5] = 0;
    bytes[6] = 0;
    bytes[7] = 0;
    const { records } = await parseFit(bytes.buffer);
    expect(records).toHaveLength(2);
  });

  it('maps a package-shaped session into the dashboard shape', () => {
    expect(
      mapSession({
        start_time: '2026-01-20T23:19:46.000Z',
        total_elapsed_time: 250,
        total_distance: 678.21,
        total_ascent: 12,
        total_calories: 210,
        avg_power: 183,
        max_power: 420,
        avg_heart_rate: 141,
        max_heart_rate: 158,
        avg_cadence: 86,
        max_cadence: 103,
        avg_speed: 8.4,
        max_speed: 11.2,
      }),
    ).toEqual({
      startTime: '2026-01-20T23:19:46.000Z',
      totalElapsedTime: 250,
      totalDistance: 678.21,
      totalAscent: 12,
      totalCalories: 210,
      avgPower: 183,
      maxPower: 420,
      avgHeartRate: 141,
      maxHeartRate: 158,
      avgCadence: 86,
      maxCadence: 103,
      avgSpeed: 8.4,
      maxSpeed: 11.2,
    });
  });

  it('handles undefined and null values gracefully', () => {
    expect(mapSession({})).toEqual({ startTime: '' });
    expect(
      mapRecord({ timestamp: null, power: null, cadence: 'fast' }),
    ).toEqual({ time: '' });
  });

  it('maps a package-shaped record and drops non-numeric values', () => {
    expect(
      mapRecord({
        timestamp: '2026-01-20T23:19:46.000Z',
        power: 220,
        cadence: 87,
        heart_rate: 142,
        speed: 9.723,
        distance: 1254,
        altitude: 8,
        compressed_speed_distance: [null, null, null],
      }),
    ).toEqual({
      time: '2026-01-20T23:19:46.000Z',
      power: 220,
      cadence: 87,
      heartRate: 142,
      speed: 9.723,
      distance: 1254,
      altitude: 8,
    });
  });
});
