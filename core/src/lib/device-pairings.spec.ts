import { describe, it, expect } from 'vitest';
import {
  parseAntDevices,
  parseAntDisconnects,
  parseAntFetTransferFails,
  parseBleFtmsResends,
  parseBleFtmsTrainerResets,
  parseBleUcsDisconnects,
  parseBleUnpairAll,
  parseCompanionAppConnects,
  parseZpDevices,
} from './device-pairings';

describe('parseZpDevices', () => {
  const power = '[12:00:01] Power: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]';
  const cadence =
    '[12:00:02] Cadence: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]';
  const trainer =
    '[12:00:03] Controllable Trainer: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]';

  it('lists each profile the trainer paired as, sorted by profile', () => {
    const devices = parseZpDevices([trainer, cadence, power].join('\n'));
    expect(devices.map((d) => [d.profile, d.model])).toEqual([
      ['Cadence', 'KICKR CORE 1A2B'],
      ['Controllable Trainer', 'KICKR CORE 1A2B'],
      ['Power', 'KICKR CORE 1A2B'],
    ]);
  });

  it('parses the device ID from the hex and keeps the timestamp', () => {
    const [device] = parseZpDevices(power);
    expect(device.deviceId).toBe(0x1a2b3c4d);
    expect(device.time).toBe('12:00:01');
  });

  it('leaves out devices the rider did not pair', () => {
    const devices = parseZpDevices(
      [
        '[12:00:00] Non-Selected: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]',
        power,
      ].join('\n'),
    );
    expect(devices.map((d) => d.profile)).toEqual(['Power']);
  });

  it('keeps one entry per profile and model, with the latest pairing', () => {
    const devices = parseZpDevices(
      [
        power,
        '[12:05:00] Power: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]',
        '[12:03:00] Power: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]',
      ].join('\n'),
    );
    expect(devices).toHaveLength(1);
    expect(devices[0].time).toBe('12:05:00');
  });

  it('ignores devices paired another way and unrelated lines', () => {
    expect(
      parseZpDevices(
        [
          '[12:00:00] Power: KICKR CORE 1A2B (0x1A2B3C4D) [BLE]',
          '[12:00:00] ZP Input: Zwift Ride 1A2B (0x1A2B3C4D) [BLE]',
          '[12:00:00] Heart Rate: HRM (0x1A2B3C4D) [ANT]',
          'not a log line',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('returns nothing for empty content and skips malformed lines', () => {
    expect(parseZpDevices('')).toEqual([]);
    expect(parseZpDevices('[12:00:00] Power: [ZP_OVER_IP]')).toEqual([]);
    expect(parseZpDevices('[12:00:00] NoColonHere [ZP_OVER_IP]')).toEqual([]);
  });
});

describe('parseAntDevices', () => {
  const pairing = (channel: number, deviceId: number, time = '12:00:00') =>
    `[${time}] [ANT] pairing deviceid ${deviceId} to channel ${channel}`;
  const name = (profile: string, model: string, deviceId: number) =>
    `[12:00:00] ${profile}: ${model} ${deviceId} (0x1A2B3C4D) [ANT]`;

  it('attributes pairing-screen names to channels', () => {
    const content = [
      pairing(1, 12345),
      pairing(2, 54321),
      name('Power', 'KICKR CORE 1A2B', 12345),
      name('Cadence', 'KICKR CORE 1A2B', 54321),
    ].join('\n');
    const devices = parseAntDevices(content);
    expect(devices).toEqual([
      {
        channel: 1,
        deviceId: 12345,
        profile: 'Power',
        model: 'KICKR CORE 1A2B',
        time: '12:00:00',
      },
      {
        channel: 2,
        deviceId: 54321,
        profile: 'Cadence',
        model: 'KICKR CORE 1A2B',
        time: '12:00:00',
      },
    ]);
  });

  it('keeps the latest pairing time per channel', () => {
    const content = [
      pairing(1, 12345, '12:00:00'),
      pairing(1, 99999, '12:05:00'),
    ].join('\n');
    const devices = parseAntDevices(content);
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      channel: 1,
      deviceId: 99999,
      time: '12:05:00',
    });
  });

  it('leaves profile/model unset when the log does not name the device', () => {
    const devices = parseAntDevices(pairing(2, 54321));
    expect(devices).toEqual([
      {
        channel: 2,
        deviceId: 54321,
        profile: undefined,
        model: undefined,
        time: '12:00:00',
      },
    ]);
  });

  it('accepts the older "ANT :" prefix on pairing lines', () => {
    const devices = parseAntDevices(
      '[12:00:00] ANT : pairing deviceid 12345 to channel 3',
    );
    expect(devices).toEqual([
      {
        channel: 3,
        deviceId: 12345,
        profile: undefined,
        model: undefined,
        time: '12:00:00',
      },
    ]);
  });

  it('skips Non-Selected name lines and malformed lines', () => {
    const content = [
      pairing(1, 12345),
      '[12:00:00] Non-Selected: KICKR CORE 1A2B 12345 (0x1A2B3C4D) [ANT]',
      '[12:00:00] Power: no hex here 12345 [ANT]',
      '[12:00:00] pairing deviceid abc to channel 2',
    ].join('\n');
    const devices = parseAntDevices(content);
    expect(devices).toEqual([
      {
        channel: 1,
        deviceId: 12345,
        profile: undefined,
        model: undefined,
        time: '12:00:00',
      },
    ]);
  });

  it('returns nothing for empty content', () => {
    expect(parseAntDevices('')).toEqual([]);
  });
});

describe('ANT and BLE trainer events', () => {
  it('counts ANT FE-C transfer failures with timestamps', () => {
    const events = parseAntFetTransferFails(
      [
        '[12:00:01] [ANT] transfer failed to trainer',
        '[12:00:02] ANT : transfer failed again',
        '[12:00:03] [BLE] transfer failed over bluetooth',
        '[12:00:04] [ANT] unrelated line',
      ].join('\n'),
    );
    expect(events.map((e) => e.time)).toEqual(['12:00:01', '12:00:02']);
  });

  it('detects both ANT re-pairing event forms', () => {
    const events = parseAntDisconnects(
      [
        '[12:00:01] [ANT] goto search.',
        '[12:00:02] ANT : tx power id 12345',
        '[12:00:03] [ANT] rx fail on channel 1',
      ].join('\n'),
    );
    expect(events.map((e) => e.time)).toEqual(['12:00:01', '12:00:02']);
  });

  it('counts FTMS resends and trainer resets', () => {
    const content = [
      '[12:00:01] [ftms] resending last request',
      '[12:00:02] [ftms] trainer is resetting trainer state',
      '[12:00:03] [ftms] resending last request again',
      '[12:00:04] [ble] resending last request',
    ].join('\n');
    expect(parseBleFtmsResends(content).map((e) => e.time)).toEqual([
      '12:00:01',
      '12:00:03',
    ]);
    expect(parseBleFtmsTrainerResets(content).map((e) => e.time)).toEqual([
      '12:00:02',
    ]);
  });

  it('counts UCS disconnects and global unpairs', () => {
    const content = [
      '[12:00:01] [BLE] ucs: disconnected',
      '[12:00:02] [BLE] UnpairAllPairedDevices',
      '[12:00:03] BLE : ucs: disconnected',
      '[12:00:04] [BLE] device connected',
    ].join('\n');
    expect(parseBleUcsDisconnects(content).map((e) => e.time)).toEqual([
      '12:00:01',
      '12:00:03',
    ]);
    expect(parseBleUnpairAll(content).map((e) => e.time)).toEqual(['12:00:02']);
  });

  it('returns empty arrays for empty or unrelated content', () => {
    const empty = '';
    expect(parseAntFetTransferFails(empty)).toEqual([]);
    expect(parseAntDisconnects(empty)).toEqual([]);
    expect(parseBleFtmsResends(empty)).toEqual([]);
    expect(parseBleFtmsTrainerResets(empty)).toEqual([]);
    expect(parseBleUcsDisconnects(empty)).toEqual([]);
    expect(parseBleUnpairAll(empty)).toEqual([]);
  });

  it('ignores lines without timestamps', () => {
    const events = parseBleFtmsResends(
      'no timestamp [ftms] resending last request',
    );
    expect(events).toEqual([{ time: undefined }]);
  });
});

describe('parseCompanionAppConnects', () => {
  it('counts attempts and keeps the last event time', () => {
    const stats = parseCompanionAppConnects(
      [
        '[12:00:01] [INFO] auxiliary controller attempting to connect to phone',
        '[12:00:02] [INFO] auxiliary controller attempting to connect to phone',
        '[12:00:03] [INFO] something else',
      ].join('\n'),
    );
    expect(stats).toEqual({ attempts: 2, lastEventTime: '12:00:02' });
  });

  it('returns zero attempts for empty or unrelated content', () => {
    expect(parseCompanionAppConnects('')).toEqual({ attempts: 0 });
    expect(parseCompanionAppConnects('[12:00:00] unrelated')).toEqual({
      attempts: 0,
    });
  });
});
