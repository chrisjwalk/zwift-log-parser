import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { ZwiftLogParser } from './parser';
import { worldNameById } from './worlds';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURE_LOG = join(__dirname, '__fixtures__/Log.txt');

describe('ZwiftLogParser', () => {
  const parser = new ZwiftLogParser();

  describe('parseMetadata', () => {
    it('should extract log time from content', () => {
      const content = '[12:34:56] Log Time: 14:30:45 2026-01-14';
      const metadata = parser.parseMetadata(content);
      expect(metadata.logTime).toBe('14:30:45 2026-01-14');
    });

    it('should extract game version', () => {
      const content = '[12:34:56] Game Version: 1.104.4(157262) rc/1.104.4';
      const metadata = parser.parseMetadata(content);
      expect(metadata.gameVersion).toBe('1.104.4(157262) rc/1.104.4');
    });

    it('should extract device', () => {
      const content = '[12:34:56] Device: PC';
      const metadata = parser.parseMetadata(content);
      expect(metadata.device).toBe('PC');
    });

    it('should extract GPU info', () => {
      const content = 'Graphics Renderer: NVIDIA GeForce RTX 3080';
      const metadata = parser.parseMetadata(content);
      expect(metadata.gpu).toBe('NVIDIA GeForce RTX 3080');
    });

    it('strips API descriptor suffix from GPU', () => {
      const content = 'Graphics Renderer: NVIDIA GeForce RTX 5060/PCIe/SSE2';
      const metadata = parser.parseMetadata(content);
      expect(metadata.gpu).toBe('NVIDIA GeForce RTX 5060');
    });

    it('strips generation prefix and annotations from Intel CPU', () => {
      const content = 'CPU: 12th Gen Intel(R) Core(TM) i5-12600KF';
      const metadata = parser.parseMetadata(content);
      expect(metadata.cpu).toBe('Core i5-12600KF');
    });

    it('leaves plain CPU names unchanged', () => {
      const content = 'CPU: Ryzen 9 5900X';
      const metadata = parser.parseMetadata(content);
      expect(metadata.cpu).toBe('Ryzen 9 5900X');
    });

    it('flags video capture when it is enabled', () => {
      const content = [
        '[12:34:56] [INFO] VIDEO_CAPTURE : (enabled)',
        '[12:34:57] other line',
      ].join('\n');
      expect(parser.parseMetadata(content).videoCapture).toBe(true);
    });

    it('does not flag video capture when absent or disabled', () => {
      expect(
        parser.parseMetadata('[12:34:56] no video line').videoCapture,
      ).toBe(undefined);
      expect(
        parser.parseMetadata('[12:34:56] VIDEO_CAPTURE : (disabled)')
          .videoCapture,
      ).toBe(undefined);
      // The routine feature-flag line every log carries is not recording.
      expect(
        parser.parseMetadata(
          '[12:34:56] [VIDEO_CAPTURE] Video Capture Feature Flag: ENABLED',
        ).videoCapture,
      ).toBe(undefined);
    });
  });

  describe('parseFPSLines', () => {
    it('should parse FPS entries', () => {
      const content = `[12:34:56] FPS 60.5, 100, 200, 300
[12:34:57] FPS 58.2, 150, 250, 350`;
      const entries = parser.parseFPSLines(content);
      expect(entries).toHaveLength(2);
      expect(entries[0]).toEqual({
        timestamp: '12:34:56',
        fps: 60.5,
        value1: 100,
        value2: 200,
        value3: 300,
      });
    });

    it('should return empty array when no FPS entries', () => {
      const content = 'No FPS data here';
      const entries = parser.parseFPSLines(content);
      expect(entries).toHaveLength(0);
    });
  });

  describe('downsampleData', () => {
    it('should return original data if length is less than target', () => {
      const data = [1, 2, 3];
      const result = parser.downsampleData(data, 10);
      expect(result).toEqual(data);
    });

    it('should downsample data to target width', () => {
      const data = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      const result = parser.downsampleData(data, 5);
      expect(result.length).toBeLessThanOrEqual(5);
    });
  });

  describe('calculateFpsStats', () => {
    it('should calculate average, min, max, p1, p95, and count', () => {
      const fpsValues = [50, 60, 70];
      const stats = parser.calculateFpsStats(fpsValues);
      expect(stats.avg).toBe(60);
      expect(stats.min).toBe(50);
      expect(stats.max).toBe(70);
      expect(stats.p1).toBe(50);
      expect(stats.p95).toBe(70);
      expect(stats.count).toBe(3);
    });

    it('should return zeros for empty array', () => {
      const stats = parser.calculateFpsStats([]);
      expect(stats.avg).toBe(0);
      expect(stats.min).toBe(0);
      expect(stats.max).toBe(0);
      expect(stats.p1).toBe(0);
      expect(stats.p95).toBe(0);
      expect(stats.count).toBe(0);
    });

    it('should return correct stats for a single element', () => {
      const stats = parser.calculateFpsStats([75]);
      expect(stats.min).toBe(75);
      expect(stats.max).toBe(75);
      expect(stats.p1).toBe(75);
      expect(stats.p95).toBe(75);
      expect(stats.count).toBe(1);
    });

    it('should reflect count correctly', () => {
      const values = Array.from({ length: 100 }, (_, i) => i + 1);
      const stats = parser.calculateFpsStats(values);
      expect(stats.count).toBe(100);
      expect(stats.p1).toBe(1);
      expect(stats.p95).toBe(95);
    });

    it('computes the population standard deviation', () => {
      // [50, 60, 70] — variance (100 + 0 + 100) / 3, so stdev ≈ 8.165
      const stats = parser.calculateFpsStats([50, 60, 70]);
      expect(stats.stdev).toBeCloseTo(8.165, 2);
    });

    it('reports zero stdev for empty and single-value inputs', () => {
      expect(parser.calculateFpsStats([]).stdev).toBe(0);
      expect(parser.calculateFpsStats([75]).stdev).toBe(0);
    });
  });

  describe('formatDistance', () => {
    it('should format distance in kilometers when >= 1km', () => {
      const result = parser.formatDistance(100000); // 1000m = 1km
      expect(result).toBe('1.00 km');
    });

    it('should format distance in meters when < 1km', () => {
      const result = parser.formatDistance(50000); // 500m
      expect(result).toBe('500 m');
    });
  });

  describe('formatElevation', () => {
    it('should format elevation in meters', () => {
      const result = parser.formatElevation(15000); // 150m
      expect(result).toBe('150 m');
    });
  });

  describe('timeToSeconds', () => {
    it('should convert time string to seconds', () => {
      const result = parser.timeToSeconds('01:30:45');
      expect(result).toBe(5445); // 1*3600 + 30*60 + 45
    });
  });

  describe('parseFpsPerWorld', () => {
    // Minimal log fragment helpers
    const worldLoad = (worldId: number) =>
      `[10:00:00] INFO LEVEL: [SaveActivityService] GameLoadLevel: Creating New Activity {worldId: ${worldId}}`;
    const saveActivity = (name: string) =>
      `[10:00:01] INFO LEVEL: [SaveActivityService] ZNet::SaveActivity calling zwift_network::save_activity with {name: Zwift - ${name}, uploadTo3P: True}`;
    const fpsLine = (time: string, fps: number) =>
      `[${time}] FPS ${fps.toFixed(2)}, 0, 0, 0`;

    it('groups FPS entries under the correct world name', () => {
      const content = [
        worldLoad(1),
        saveActivity('Triple Flat Loops in Watopia'),
        fpsLine('10:01:00', 90),
        fpsLine('10:02:00', 100),
        fpsLine('10:03:00', 110),
      ].join('\n');

      const result = parser.parseFpsPerWorld(content);
      expect(result.has('Watopia')).toBe(true);
      expect(result.get('Watopia')?.fps).toEqual([90, 100, 110]);
    });

    it('extracts world name from plain "WorldName" (no route prefix)', () => {
      const content = [
        worldLoad(2),
        saveActivity('Makuri Islands'),
        fpsLine('10:01:00', 60),
      ].join('\n');

      const result = parser.parseFpsPerWorld(content);
      // No "in " in activity name — world name falls back to the raw value
      expect(result.has('Makuri Islands')).toBe(true);
    });

    it('tracks multiple worlds separately', () => {
      const content = [
        worldLoad(1),
        saveActivity('Triple Flat Loops in Watopia'),
        fpsLine('10:01:00', 100),
        worldLoad(6),
        saveActivity('Chasing the Sun in Makuri Islands'),
        fpsLine('11:01:00', 80),
        fpsLine('11:02:00', 90),
      ].join('\n');

      const result = parser.parseFpsPerWorld(content);
      expect(result.get('Watopia')?.fps).toEqual([100]);
      expect(result.get('Makuri Islands')?.fps).toEqual([80, 90]);
    });

    it('records startTime and endTime correctly', () => {
      const content = [
        worldLoad(1),
        saveActivity('The Big Ring in Watopia'),
        fpsLine('10:00:00', 100),
        fpsLine('10:30:00', 110),
        fpsLine('11:00:00', 90),
      ].join('\n');

      const result = parser.parseFpsPerWorld(content);
      const data = result.get('Watopia');
      expect(data).toBeDefined();
      expect(data?.startTime).toBe('10:00:00');
      expect(data?.endTime).toBe('11:00:00');
    });

    it('falls back pre-world-load FPS entries to the first known world', () => {
      const content = [
        fpsLine('09:59:00', 60), // before any world load
        fpsLine('09:59:30', 70),
        worldLoad(1),
        saveActivity('Triple Flat Loops in Watopia'),
        fpsLine('10:01:00', 100),
      ].join('\n');

      const result = parser.parseFpsPerWorld(content);
      // All entries (including pre-load) should appear under Watopia
      expect(result.get('Watopia')?.fps).toEqual([60, 70, 100]);
    });

    it('returns empty map when no world loads are present', () => {
      const content = [fpsLine('10:00:00', 60), fpsLine('10:01:00', 70)].join(
        '\n',
      );

      const result = parser.parseFpsPerWorld(content);
      expect(result.size).toBe(0);
    });

    it('returns empty map when no FPS entries are present', () => {
      const content = [
        worldLoad(1),
        saveActivity('Triple Flat Loops in Watopia'),
      ].join('\n');

      const result = parser.parseFpsPerWorld(content);
      expect(result.size).toBe(0);
    });
  });

  describe('calculateDuration', () => {
    it('should calculate duration between two times', () => {
      const result = parser.calculateDuration('12:00:00', '12:30:45');
      expect(result).toBe('30m 45s');
    });

    it('should handle hour duration', () => {
      const result = parser.calculateDuration('12:00:00', '13:15:30');
      expect(result).toBe('1h 15m 30s');
    });

    it('should handle day boundary', () => {
      const result = parser.calculateDuration('23:50:00', '00:10:00');
      expect(result).toBe('20m 0s');
    });
  });

  describe('integration — real log file', () => {
    const content = readFileSync(FIXTURE_LOG, 'utf-8');

    it('parses session metadata correctly', () => {
      const metadata = parser.parseMetadata(content);
      expect(metadata.logTime).toBe('21:09:07 2026-01-08');
      expect(metadata.gameVersion).toBe('1.104.4(157262) rc/1.104.4');
      expect(metadata.device).toBe('PC');
      expect(metadata.gpu).toBe('NVIDIA GeForce RTX 5060');
      expect(metadata.cpu).toBe('Core i5-12600KF');
      expect(metadata.graphicsProfile).toBe('ultra');
    });

    it('parses worlds and routes correctly', () => {
      const routes = parser.parseRouteSessions(content);
      const worlds = parser.parseWorlds(content, routes);
      expect(worlds).toHaveLength(1);
      expect(worlds[0].name).toBe('Watopia');
      const routeNames = worlds[0].activities.map((a) => a.name);
      expect(routeNames).toContain('Triple Flat Loops');
      expect(routeNames).toContain('The Big Ring');
    });

    it('groups all FPS entries under Watopia', () => {
      const result = parser.parseFpsPerWorld(content);
      expect(result.size).toBe(1);
      expect(result.has('Watopia')).toBe(true);
    });

    it('produces correct FPS statistics for Watopia', () => {
      const result = parser.parseFpsPerWorld(content);
      const data = result.get('Watopia');
      expect(data).toBeDefined();
      const stats = parser.calculateFpsStats(data?.fps ?? []);
      expect(stats.avg).toBeGreaterThan(95);
      expect(stats.avg).toBeLessThan(110);
      expect(stats.max).toBeCloseTo(120.97, 1);
      expect(stats.min).toBeLessThan(30);
    });

    it('records correct session start and end times for Watopia FPS', () => {
      const result = parser.parseFpsPerWorld(content);
      const data = result.get('Watopia');
      expect(data).toBeDefined();
      expect(data?.startTime).toBe('21:09:55');
      expect(data?.endTime).toBe('23:02:41');
    });
  });

  describe('parseDevices', () => {
    const deviceLine = (name: string, role: string) =>
      `[10:00:00] INFO LEVEL: [BLE] Device selected for role (device: ${name}, role: ${role})`;

    it('returns empty array when no device lines are present', () => {
      const result = parser.parseDevices('no devices here');
      expect(result).toHaveLength(0);
    });

    it('parses a single device with a single role', () => {
      const content = deviceLine('Wahoo KICKR B087', 'Power');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Wahoo KICKR B087');
      expect(result[0].roles).toEqual(['Power']);
    });

    it('groups multiple roles for the same device', () => {
      const content = [
        deviceLine('Wahoo KICKR B087', 'Power'),
        deviceLine('Wahoo KICKR B087', 'Cadence'),
        deviceLine('Wahoo KICKR B087', 'Controllable Trainer'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].roles).toEqual([
        'Power',
        'Cadence',
        'Controllable Trainer',
      ]);
    });

    it('deduplicates repeated role selections for the same device', () => {
      const content = [
        deviceLine('Zwift Ride 3A16', 'ZP User Input'),
        deviceLine('Zwift Ride 3A16', 'ZP User Input'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].roles).toEqual(['ZP User Input']);
    });

    it('skips numeric placeholder device names', () => {
      const content = [
        deviceLine('[0] ', 'HR'),
        deviceLine('HR Strap 62300', 'HR'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('HR Strap 62300');
    });

    it('skips malformed entries missing the role delimiter and keeps scanning', () => {
      const content = [
        '[10:00:00] INFO LEVEL: [BLE] Device selected for role (device: Broken without delimiter',
        deviceLine('Wahoo KICKR B087', 'Power'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Wahoo KICKR B087');
    });

    it('skips malformed entries missing the closing paren and keeps scanning', () => {
      const content = [
        '[10:00:00] INFO LEVEL: [BLE] Device selected for role (device: Broken, role: Power',
        deviceLine('Wahoo KICKR B087', 'Power'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Wahoo KICKR B087');
    });

    it('does not let a malformed entry swallow the following line', () => {
      // No closing paren on line one — the entry on line two must still parse
      const content = [
        '[10:00:00] INFO LEVEL: [BLE] Device selected for role (device: Broken, role: Power',
        deviceLine('Wahoo KICKR B087', 'Power'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Wahoo KICKR B087');
      expect(result[0].roles).toEqual(['Power']);
    });

    it('skips entries with an empty device name', () => {
      const content = [
        deviceLine('', 'Power'),
        deviceLine('Wahoo KICKR B087', 'Power'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Wahoo KICKR B087');
    });

    it('skips entries with an empty role', () => {
      const content = [
        '[10:00:00] INFO LEVEL: [BLE] Device selected for role (device: Wahoo KICKR B087, role: )',
        deviceLine('HR Strap 62300', 'HR'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('HR Strap 62300');
    });

    it('parses multiple distinct devices', () => {
      const content = [
        deviceLine('Wahoo KICKR B087', 'Power'),
        deviceLine('Zwift Ride 3A16', 'ZP User Input'),
        deviceLine('Zwift Click C865', 'Virtual Shifter Input'),
      ].join('\n');
      const result = parser.parseDevices(content);
      expect(result).toHaveLength(3);
      expect(result.map((d) => d.name)).toEqual([
        'Wahoo KICKR B087',
        'Zwift Ride 3A16',
        'Zwift Click C865',
      ]);
    });

    it('parses devices correctly from fixture log', () => {
      const rawContent = readFileSync(FIXTURE_LOG, 'utf-8');
      const result = parser.parseDevices(rawContent);
      expect(result.length).toBeGreaterThan(0);
      const kickr = result.find((d) => d.name.includes('Wahoo KICKR'));
      expect(kickr).toBeDefined();
      expect(kickr?.roles).toContain('Power');
      expect(kickr?.roles).toContain('Controllable Trainer');
    });
  });

  describe('parseNetworkStats', () => {
    it('returns zeros when no network lines are present', () => {
      const result = parser.parseNetworkStats('no network data');
      expect(result).toEqual({ tcpDisconnects: 0, udpTimeouts: 0 });
    });

    it('counts TCP disconnects', () => {
      const content = [
        '[10:00:00] [INFO] TCP disconnected',
        '[10:05:00] [INFO] TCP disconnected',
      ].join('\n');
      const result = parser.parseNetworkStats(content);
      expect(result.tcpDisconnects).toBe(2);
    });

    it('counts UDP connection timeouts', () => {
      const content = [
        '[10:00:00] [WARN] UDP connection timeout (1 so far), reconnection attempt 1',
        '[10:01:00] [WARN] UDP connection timeout (2 so far), reconnection attempt 2',
        '[10:02:00] [WARN] UDP connection timeout (3 so far), reconnection attempt 3',
      ].join('\n');
      const result = parser.parseNetworkStats(content);
      expect(result.udpTimeouts).toBe(3);
    });

    it('parses network stats correctly from fixture log', () => {
      const rawContent = readFileSync(FIXTURE_LOG, 'utf-8');
      const result = parser.parseNetworkStats(rawContent);
      expect(result.tcpDisconnects).toBe(3);
      expect(result.udpTimeouts).toBe(3);
    });
  });

  describe('parseDeviceConnectionStats', () => {
    it('returns an empty list when no BLE events are present', () => {
      expect(parser.parseDeviceConnectionStats('no ble data')).toEqual([]);
    });

    it('counts disconnects and reconnects per device with the last event time', () => {
      const content = [
        '[21:27:56] [BLE] Device: "Zwift Click C865" has new connection status: disconnected',
        '[21:27:56] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 261201180543077 ] Zwift Click C865',
        '[21:28:03] [BLE] Sending DEVICE - BLE RECONNECT [ UUID: 261201180543077 ] Zwift Click C865',
        '[21:28:03] [BLE] Reconnected and selected "Zwift Click C865".',
        '[21:54:55] [BLE] Device: "Zwift Click C865" has new connection status: disconnected',
        '[21:54:55] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 261201180543077 ] Zwift Click C865',
        '[21:55:02] [BLE] Sending DEVICE - BLE RECONNECT [ UUID: 261201180543077 ] Zwift Click C865',
        '[21:55:02] [BLE] Reconnected and selected "Zwift Click C865".',
      ].join('\n');
      const result = parser.parseDeviceConnectionStats(content);
      expect(result).toEqual([
        {
          name: 'Zwift Click C865',
          disconnects: 2,
          reconnects: 2,
          errorDisconnects: 2,
          deliberateDisconnects: 0,
          lastEventTime: '21:55:02',
        },
      ]);
    });

    it('classifies disconnects after an unpair-all event as deliberate', () => {
      const content = [
        '[10:00:00] [BLE] UnpairAllPairedDevices',
        '[10:01:00] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 1 ] KICKR',
        '[10:10:00] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 1 ] KICKR',
      ].join('\n');
      const result = parser.parseDeviceConnectionStats(content);
      expect(result).toEqual([
        {
          name: 'KICKR',
          disconnects: 2,
          reconnects: 0,
          errorDisconnects: 1,
          deliberateDisconnects: 1,
          lastEventTime: '10:10:00',
        },
      ]);
    });

    it('treats the deliberate window across midnight', () => {
      const content = [
        '[23:59:00] [BLE] UnpairAllPairedDevices',
        '[00:01:00] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 1 ] KICKR',
      ].join('\n');
      const result = parser.parseDeviceConnectionStats(content);
      expect(result[0].deliberateDisconnects).toBe(1);
      expect(result[0].errorDisconnects).toBe(0);
    });

    it('counts disconnects outside the window as errors', () => {
      const content = [
        '[10:00:00] [BLE] UnpairAllPairedDevices',
        '[10:06:00] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 1 ] KICKR',
      ].join('\n');
      const result = parser.parseDeviceConnectionStats(content);
      expect(result[0].deliberateDisconnects).toBe(0);
      expect(result[0].errorDisconnects).toBe(1);
    });

    it('pairs the duplicate status lines into a single count', () => {
      const content = [
        '[10:00:00] [BLE] Device: "HR Strap" has new connection status: disconnected',
        '[10:00:00] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 1 ] HR Strap',
      ].join('\n');
      const result = parser.parseDeviceConnectionStats(content);
      expect(result).toHaveLength(1);
      expect(result[0].disconnects).toBe(1);
    });

    it('tracks multiple devices independently', () => {
      const content = [
        '[10:00:00] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 1 ] KICKR',
        '[10:01:00] [BLE] Sending DEVICE - BLE DISCONNECT ERROR [ UUID: 2 ] HR Strap',
      ].join('\n');
      const result = parser.parseDeviceConnectionStats(content);
      expect(result).toHaveLength(2);
      expect(result.find((d) => d.name === 'KICKR')?.disconnects).toBe(1);
      expect(result.find((d) => d.name === 'HR Strap')?.disconnects).toBe(1);
    });
  });

  describe('parseAntRxFailRuns', () => {
    const fails = (time: string, channel = 1) =>
      `[${time}] [ANT] Rx Fail on channel ${channel}`;

    it('counts a run of 8 consecutive fails across two seconds', () => {
      const content = [
        fails('10:00:00'),
        fails('10:00:00'),
        fails('10:00:00'),
        fails('10:00:00'),
        fails('10:00:01'),
        fails('10:00:01'),
        fails('10:00:01'),
        fails('10:00:01'),
      ].join('\n');
      expect(parser.parseAntRxFailRuns(content)).toEqual([
        {
          channel: 1,
          runs: 1,
          maxRun: 8,
          failures: 8,
          lastEventTime: '10:00:01',
        },
      ]);
    });

    it('does not count a run shorter than 8 consecutive fails', () => {
      const content = [
        fails('10:00:00'),
        fails('10:00:00'),
        fails('10:00:01'),
        fails('10:00:01'),
        fails('10:00:02'),
        fails('10:00:02'),
        fails('10:00:03'),
      ].join('\n');
      const result = parser.parseAntRxFailRuns(content);
      expect(result[0].runs).toBe(0);
      expect(result[0].maxRun).toBe(7);
    });

    it('breaks runs at gaps longer than a second', () => {
      const content = [
        fails('10:00:00'),
        fails('10:00:00'),
        fails('10:00:00'),
        fails('10:00:00'),
        fails('10:00:01'),
        fails('10:00:01'),
        fails('10:00:01'),
        fails('10:00:01'),
        fails('10:00:05'),
        fails('10:00:05'),
        fails('10:00:05'),
        fails('10:00:05'),
        fails('10:00:06'),
        fails('10:00:06'),
        fails('10:00:06'),
        fails('10:00:06'),
      ].join('\n');
      const result = parser.parseAntRxFailRuns(content);
      expect(result[0].runs).toBe(2);
      expect(result[0].maxRun).toBe(8);
    });

    it('tracks each channel separately and survives midnight', () => {
      const content = [
        fails('23:59:59', 1),
        fails('23:59:59', 1),
        fails('23:59:59', 1),
        fails('23:59:59', 1),
        fails('00:00:00', 1),
        fails('00:00:00', 1),
        fails('00:00:00', 1),
        fails('00:00:00', 1),
        fails('10:00:00', 2),
      ].join('\n');
      const result = parser.parseAntRxFailRuns(content);
      expect(result).toHaveLength(2);
      expect(result[0].runs).toBe(1); // midnight gap is still <= 1s
      expect(result[1].runs).toBe(0);
    });

    it('skips malformed lines and returns nothing for empty content', () => {
      expect(parser.parseAntRxFailRuns('')).toEqual([]);
      expect(
        parser.parseAntRxFailRuns('[10:00:00] [ANT] Rx Fail on channel abc'),
      ).toEqual([]);
    });
  });

  describe('parseLauncherLog', () => {
    it('detects a launcher log and extracts its stats', () => {
      const content = [
        '[21:17:19 2026-11-26] Launcher: Launcher Version Number 1.1.18 (164972)',
        '[21:17:21 2026-11-26] Launcher: Starting Update Check.',
        '[11:44:02 2026-12-04] Launcher: Checking for Game Update.',
        '[11:44:43 2026-12-04] Launcher: Open Logs Folder was selected by the user.',
      ].join('\n');
      const result = parser.parseLauncherLog(content);
      expect(result).toEqual({
        isLauncherLog: true,
        launcherVersion: '1.1.18',
        updateChecks: 1,
        lastEventTime: '11:44:43 2026-12-04',
      });
    });

    it('returns a non-launcher marker for a game log', () => {
      const result = parser.parseLauncherLog(
        '[10:00:00] Log Time: 10:00:00 2026-01-08',
      );
      expect(result.isLauncherLog).toBe(false);
      expect(result.updateChecks).toBe(0);
    });
  });

  describe('parseAntRxFails', () => {
    it('returns an empty list when no ANT failures are present', () => {
      expect(parser.parseAntRxFails('no ant data')).toEqual([]);
    });

    it('counts failures per channel with the last event time, sorted by channel', () => {
      const content = [
        '[10:00:00] [ANT] Rx Fail on channel 1',
        '[10:00:01] [ANT] Rx Fail on channel 1',
        '[10:00:02] [ANT] Rx Fail on channel 0',
        '[10:00:03] [ANT] Rx Fail on channel 1',
      ].join('\n');
      const result = parser.parseAntRxFails(content);
      expect(result).toEqual([
        { channel: 0, failures: 1, lastEventTime: '10:00:02' },
        { channel: 1, failures: 3, lastEventTime: '10:00:03' },
      ]);
    });

    it('ignores non-integer channel numbers', () => {
      const result = parser.parseAntRxFails(
        '[10:00:00] [ANT] Rx Fail on channel nope',
      );
      expect(result).toEqual([]);
    });
  });

  describe('parseUdpMetrics', () => {
    it('returns an empty list when no UDP metric lines are present', () => {
      expect(parser.parseUdpMetrics('no udp data')).toEqual([]);
    });

    it('parses the four counters with their timestamps', () => {
      const content = [
        '[10:00:00] [INFO] UDP metrics {StC Rx: 35, Rx error: 0, CtS Tx: 300, Tx error: 0}',
        '[10:01:00] [INFO] UDP metrics {StC Rx: 998, Rx error: 2, CtS Tx: 300, Tx error: 1}',
      ].join('\n');
      expect(parser.parseUdpMetrics(content)).toEqual([
        { time: '10:00:00', stcRx: 35, rxError: 0, ctsTx: 300, txError: 0 },
        { time: '10:01:00', stcRx: 998, rxError: 2, ctsTx: 300, txError: 1 },
      ]);
    });

    it('skips malformed metric lines', () => {
      const content = [
        '[10:00:00] [INFO] UDP metrics {StC Rx: abc, Rx error: 0, CtS Tx: 300, Tx error: 0}',
        '[10:01:00] [INFO] UDP metrics {StC Rx: 5, Rx error: 0, CtS Tx: 300, Tx error: 0}',
      ].join('\n');
      const result = parser.parseUdpMetrics(content);
      expect(result).toHaveLength(1);
      expect(result[0].stcRx).toBe(5);
    });
  });

  // The device/network extras are implemented in device-pairings.ts and
  describe('parseRouteSessions route selection', () => {
    const activity = (time: string, kind = 'Free Ride') =>
      `[${time}] Starting ${kind}.\n`;

    it('drops a route set in the last seconds before the next activity', () => {
      const content = [
        '[10:00:00] GameLoadLevel: Creating New Activity {worldId: 1}',
        activity('10:00:00'),
        '[10:00:05] Setting Route: Figure 8',
        '[10:29:55] Setting Route: Tempus Fugit', // next ride's route
        activity('10:30:00'),
        '[10:30:10] Setting Route: Tempus Fugit',
      ].join('\n');
      const sessions = parser.parseRouteSessions(content);
      expect(sessions[0].name).toBe('Figure 8');
      expect(sessions[1].name).toBe('Tempus Fugit');
    });

    it('dedupes consecutive repeats of the same route', () => {
      const content = [
        '[10:00:00] GameLoadLevel: Creating New Activity {worldId: 1}',
        activity('10:00:00'),
        '[10:00:05] Setting Route: Figure 8',
        '[10:00:06] Setting Route: Figure 8',
      ].join('\n');
      const sessions = parser.parseRouteSessions(content);
      expect(sessions[0].name).toBe('Figure 8');
    });

    it('falls back to the previous activity route when none is set', () => {
      const content = [
        '[10:00:00] GameLoadLevel: Creating New Activity {worldId: 1}',
        activity('10:00:00'),
        '[10:00:05] Setting Route: Figure 8',
        '[10:30:00] GameLoadLevel: Creating New Activity {worldId: 1}',
        activity('10:30:00'),
      ].join('\n');
      const sessions = parser.parseRouteSessions(content);
      expect(sessions[0].name).toBe('Figure 8');
      expect(sessions[1].name).toBe('Figure 8');
    });

    it('names worlds from the static table when the correlation misses', () => {
      const content = [
        '[10:00:00] GameLoadLevel: Creating New Activity {worldId: 3}',
        activity('10:00:00'),
        '[10:00:05] Setting Route: Greatest London Loop',
      ].join('\n');
      const sessions = parser.parseRouteSessions(content);
      expect(sessions[0].world).toBe('London');
    });

    it('dedupes the Ride/Free Ride start pair into one session', () => {
      const content = [
        '[10:00:00] GameLoadLevel: Creating New Activity {worldId: 1}',
        '[10:00:00] INFO LEVEL: [GameState] Starting Ride.',
        '[10:00:00] INFO LEVEL: [GameState] Starting Free Ride.',
        '[10:00:05] Setting Route: Figure 8',
      ].join('\n');
      const sessions = parser.parseRouteSessions(content);
      expect(sessions).toHaveLength(1);
      expect(sessions[0].name).toBe('Figure 8');
    });

    it('names the first activity from its world load a second later', () => {
      const content = [
        '[10:00:00] INFO LEVEL: [GameState] Starting Free Ride.',
        '[10:00:01] GameLoadLevel: Creating New Activity {worldId: 1}',
        '[10:00:05] Setting Route: Figure 8',
      ].join('\n');
      const sessions = parser.parseRouteSessions(content);
      expect(sessions[0].world).toBe('Watopia');
    });
  });

  describe('worldNameById', () => {
    it('maps known world IDs and returns undefined for unknown ones', () => {
      expect(worldNameById(1)).toBe('Watopia');
      expect(worldNameById(13)).toBe('Scotland');
      expect(worldNameById(999)).toBeUndefined();
    });
  });

  // network-events.ts (covered by their own specs); these smoke tests keep
  // the ZwiftLogParser delegates covered.
  describe('device and network delegates', () => {
    const deviceContent = [
      '[12:00:00] Power: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]',
      '[12:00:00] [ANT] pairing deviceid 12345 to channel 1',
      '[12:00:00] Power: KICKR CORE 1A2B 12345 (0x1A2B3C4D) [ANT]',
      '[12:00:00] [ANT] transfer failed',
      '[12:00:00] [ANT] goto search.',
      '[12:00:00] [ftms] resending last request',
      '[12:00:00] [ftms] resetting trainer',
      '[12:00:00] [BLE] ucs: disconnected',
      '[12:00:00] [BLE] UnpairAllPairedDevices',
      '[12:00:00] [INFO] auxiliary controller attempting to connect to phone',
    ].join('\n');

    it('parses ZP devices through the parser', () => {
      const result = parser.parseZpDevices(deviceContent);
      expect(result).toHaveLength(1);
      expect(result[0].profile).toBe('Power');
    });

    it('parses ANT devices through the parser', () => {
      const result = parser.parseAntDevices(deviceContent);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        channel: 1,
        deviceId: 12345,
        profile: 'Power',
      });
    });

    it('parses ANT trainer events through the parser', () => {
      expect(parser.parseAntFetTransferFails(deviceContent)).toHaveLength(1);
      expect(parser.parseAntDisconnects(deviceContent)).toHaveLength(1);
    });

    it('parses BLE trainer events through the parser', () => {
      expect(parser.parseBleFtmsResends(deviceContent)).toHaveLength(1);
      expect(parser.parseBleFtmsTrainerResets(deviceContent)).toHaveLength(1);
      expect(parser.parseBleUcsDisconnects(deviceContent)).toHaveLength(1);
      expect(parser.parseBleUnpairAll(deviceContent)).toHaveLength(1);
    });

    it('parses companion app connects through the parser', () => {
      expect(parser.parseCompanionAppConnects(deviceContent).attempts).toBe(1);
    });

    it('parses network events through the parser', () => {
      const result = parser.parseNetworkEvents(
        [
          '[12:00:00] [INFO] connecting to udp',
          '[12:00:00] ConnectionManager: The server connection has been disconnected for 5 seconds',
        ].join('\n'),
      );
      expect(result.udpConnectionAttempts).toBe(1);
      expect(result.connectionManagerDisconnects).toEqual([
        { seconds: 5, time: '12:00:00' },
      ]);
    });

    it('parses world clock offsets through the parser', () => {
      const result = parser.parseWorldClockOffsets(
        '[12:00:00] [INFO] world clock offset updated from +5ms to -3ms (3ms)',
      );
      expect(result).toEqual([
        { time: '12:00:00', from: '+5ms', to: '-3ms', offsetMs: 3 },
      ]);
    });

    it('parses latency test failures through the parser', () => {
      const result = parser.parseLatencyTestFailures(
        '[12:00:00] [INFO] failed one leg latency threshold test. [min: 1, avg: 2, max: 3, n: 4]',
      );
      expect(result).toEqual([
        { time: '12:00:00', min: 1, avg: 2, max: 3, n: 4 },
      ]);
    });
  });
});
