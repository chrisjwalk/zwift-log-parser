import { describe, it, expect } from 'vitest';
import {
  parseLatencyTestFailures,
  parseNetworkEvents,
  parseWorldClockOffsets,
} from './network-events';

describe('parseNetworkEvents', () => {
  it('counts connection attempts and send failures', () => {
    const events = parseNetworkEvents(
      [
        '[12:00:01] [INFO] connecting to udp server 1',
        '[12:00:02] [INFO] connecting to udp server 2',
        '[12:00:03] [ERROR] failed to send udp cts: timeout',
        '[12:00:04] [ERROR] failed to send udp cts: closed',
        '[12:00:05] [ERROR] failed to send udp cts: reset',
      ].join('\n'),
    );
    expect(events.udpConnectionAttempts).toBe(2);
    expect(events.ctSFailures).toBe(3);
    expect(events.curlErrors).toBe(0);
    expect(events.znetErrors).toBe(0);
    expect(events.connectionManagerDisconnects).toEqual([]);
    expect(events.lastEventTime).toBe('12:00:05');
  });

  it('counts curl and znet errors', () => {
    const events = parseNetworkEvents(
      [
        '[12:00:01] [ERROR] curl error 28',
        '[12:00:02] [ZNET] unsuccessful network call',
        '[12:00:03] [znet] unsuccessful network call again',
      ].join('\n'),
    );
    expect(events.curlErrors).toBe(1);
    expect(events.znetErrors).toBe(2);
  });

  it('parses ConnectionManager disconnect durations', () => {
    const events = parseNetworkEvents(
      [
        '[12:00:01] ConnectionManager: The server connection has been disconnected for 12 seconds',
        '[12:00:02] ConnectionManager: The server connection has been disconnected for 3 seconds',
        '[12:00:03] ConnectionManager: no duration here',
      ].join('\n'),
    );
    expect(events.connectionManagerDisconnects).toEqual([
      { seconds: 12, time: '12:00:01' },
      { seconds: 3, time: '12:00:02' },
    ]);
  });

  it('matches network markers case-insensitively', () => {
    const events = parseNetworkEvents(
      '[12:00:01] [INFO] Connecting To UDP 178.0.0.1',
    );
    expect(events.udpConnectionAttempts).toBe(1);
  });

  it('counts TCP connection timeouts', () => {
    const events = parseNetworkEvents(
      [
        '[12:00:01] [WARN] TCP connection timed out',
        '[12:00:02] [WARN] TCP connection timed out again',
        '[12:00:03] [WARN] UDP connection timeout',
      ].join('\n'),
    );
    expect(events.tcpTimeouts).toBe(2);
    expect(events.lastEventTime).toBe('12:00:02');
  });

  it('returns zeroed stats for empty or unrelated content', () => {
    expect(parseNetworkEvents('')).toEqual({
      udpConnectionAttempts: 0,
      ctSFailures: 0,
      curlErrors: 0,
      znetErrors: 0,
      tcpTimeouts: 0,
      connectionManagerDisconnects: [],
      lastEventTime: undefined,
    });
    expect(parseNetworkEvents('[12:00:00] nothing here')).toMatchObject({
      udpConnectionAttempts: 0,
      lastEventTime: undefined,
    });
  });
});

describe('parseWorldClockOffsets', () => {
  it('parses from, to, and the resulting offset', () => {
    const offsets = parseWorldClockOffsets(
      [
        '[12:00:01] [INFO] world clock offset updated from +5ms to -3ms (3ms)',
        '[12:00:02] [INFO] world clock offset updated from -3ms to +1ms (1ms)',
      ].join('\n'),
    );
    expect(offsets).toEqual([
      { time: '12:00:01', from: '+5ms', to: '-3ms', offsetMs: 3 },
      { time: '12:00:02', from: '-3ms', to: '+1ms', offsetMs: 1 },
    ]);
  });

  it('skips malformed lines and unrelated lines', () => {
    expect(
      parseWorldClockOffsets(
        [
          '[12:00:01] [INFO] world clock offset updated from +5ms to (3ms)',
          '[12:00:02] [INFO] world clock offset updated with no numbers',
          '[12:00:03] [INFO] unrelated line',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('returns nothing for empty content', () => {
    expect(parseWorldClockOffsets('')).toEqual([]);
  });
});

describe('parseLatencyTestFailures', () => {
  it('parses the measured legs from a failed test', () => {
    const failures = parseLatencyTestFailures(
      [
        '[12:00:01] [INFO] failed one leg latency threshold test. [min: 1, avg: 2, max: 3, n: 4]',
        '[12:00:02] [INFO] failed one leg latency threshold test. [min: 10, avg: 20, max: 30, n: 2]',
      ].join('\n'),
    );
    expect(failures).toEqual([
      { time: '12:00:01', min: 1, avg: 2, max: 3, n: 4 },
      { time: '12:00:02', min: 10, avg: 20, max: 30, n: 2 },
    ]);
  });

  it('parses values without the trailing comma', () => {
    const [failure] = parseLatencyTestFailures(
      '[12:00:01] [INFO] failed one leg latency threshold test. [min: 1, avg: 2, max: 3, n: 4]',
    );
    expect(failure).toEqual({ time: '12:00:01', min: 1, avg: 2, max: 3, n: 4 });
  });

  it('skips malformed lines with missing or non-numeric fields', () => {
    expect(
      parseLatencyTestFailures(
        [
          '[12:00:01] [INFO] failed one leg latency threshold test. [min: 1, avg: 2]',
          '[12:00:02] [INFO] failed one leg latency threshold test. [min: x, avg: 2, max: 3, n: 4]',
          '[12:00:03] [INFO] passed the latency test',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('returns nothing for empty content', () => {
    expect(parseLatencyTestFailures('')).toEqual([]);
  });
});
