// ---------------------------------------------------------------------------
// Network events beyond the disconnect/timeout counts and per-minute UDP
// traffic in parser.ts: connection attempts, send failures, transport errors,
// server disconnects with durations, world clock offset updates, and latency
// threshold test failures. Pure string scanning — uncontrolled log content
// never goes through regexes.
// ---------------------------------------------------------------------------

export type NetworkEvents = {
  /** "connecting to UDP" lines — each one is a (re)connection to a server. */
  udpConnectionAttempts: number;
  /** "failed to send udp cts" lines — client-to-server sends that failed. */
  ctSFailures: number;
  /** "curl error" lines — TCP-layer request failures. */
  curlErrors: number;
  /** "[znet] unsuccessful network call" lines — Zwift service call errors. */
  znetErrors: number;
  /** "TCP connection timed out" lines — server requests that never returned. */
  tcpTimeouts: number;
  /** ConnectionManager drops, with how long the server link was down. */
  connectionManagerDisconnects: Array<{ seconds: number; time?: string }>;
  /** Timestamp of the latest network event of any kind. */
  lastEventTime?: string;
};

export type WorldClockOffset = {
  time?: string;
  /** The offset text before the update, e.g. "+5ms". */
  from: string;
  /** The offset text after the update, e.g. "-3ms". */
  to: string;
  /** The resulting offset in milliseconds. */
  offsetMs: number;
};

export type LatencyTestFailure = {
  time?: string;
  min: number;
  avg: number;
  max: number;
  n: number;
};

function timeOf(line: string): string | undefined {
  if (line[0] !== '[') return undefined;
  const end = line.indexOf(']', 1);
  return end > 0 ? line.slice(1, end) : undefined;
}

/**
 * Connection and error events across the session. Counts are totals; the
 * ConnectionManager entries keep their disconnect durations, which is how
 * long Zwift sat without its server link.
 */
export function parseNetworkEvents(content: string): NetworkEvents {
  const events: NetworkEvents = {
    udpConnectionAttempts: 0,
    ctSFailures: 0,
    curlErrors: 0,
    znetErrors: 0,
    tcpTimeouts: 0,
    connectionManagerDisconnects: [],
    lastEventTime: undefined,
  };

  for (const line of content.split('\n')) {
    const lower = line.toLowerCase();
    const time = timeOf(line);
    let matched = false;

    if (lower.includes('connecting to udp')) {
      events.udpConnectionAttempts += 1;
      matched = true;
    }
    if (lower.includes('failed to send udp cts')) {
      events.ctSFailures += 1;
      matched = true;
    }
    if (lower.includes('curl error')) {
      events.curlErrors += 1;
      matched = true;
    }
    if (
      lower.includes('znet]') &&
      lower.includes('unsuccessful network call')
    ) {
      events.znetErrors += 1;
      matched = true;
    }
    if (lower.includes('tcp connection timed out')) {
      events.tcpTimeouts += 1;
      matched = true;
    }

    // [ts] ConnectionManager: The server connection has been disconnected for N seconds
    const cmAt = lower.indexOf('connectionmanager:');
    if (cmAt !== -1) {
      const forAt = lower.indexOf('disconnected for ', cmAt);
      if (forAt !== -1) {
        const start = forAt + 'disconnected for '.length;
        const end = lower.indexOf(' seconds', start);
        if (end !== -1) {
          const seconds = parseInt(lower.slice(start, end).trim(), 10);
          if (Number.isInteger(seconds)) {
            events.connectionManagerDisconnects.push({ seconds, time });
            matched = true;
          }
        }
      }
    }

    if (matched && time !== undefined) events.lastEventTime = time;
  }

  return events;
}

/**
 * World clock offset updates, from lines such as
 *
 *   [timestamp] [INFO] world clock offset updated from +5ms to -3ms (3ms)
 *
 * The clock offset is the difference between Zwift's simulation clock and the
 * server's; large or frequent updates mean the link is struggling.
 */
export function parseWorldClockOffsets(content: string): WorldClockOffset[] {
  const offsets: WorldClockOffset[] = [];
  const marker = 'world clock offset updated';

  for (const line of content.split('\n')) {
    const markerAt = line.toLowerCase().indexOf(marker);
    if (markerAt === -1) continue;
    const body = line.slice(markerAt + marker.length);
    const fromAt = body.indexOf('from ');
    const toAt = body.indexOf(' to ', fromAt + 1);
    const parenAt = body.indexOf('(', toAt + 1);
    const msEnd = body.indexOf('ms)', parenAt + 1);
    if (fromAt === -1 || toAt === -1 || parenAt === -1 || msEnd === -1) {
      continue;
    }
    const offsetMs = parseInt(body.slice(parenAt + 1, msEnd).trim(), 10);
    const from = body.slice(fromAt + 'from '.length, toAt).trim();
    const to = body.slice(toAt + ' to '.length, parenAt).trim();
    if (!Number.isInteger(offsetMs) || !from || !to) continue;
    offsets.push({ time: timeOf(line), from, to, offsetMs });
  }

  return offsets;
}

/**
 * Failed one-leg latency threshold tests, from lines such as
 *
 *   [timestamp] [INFO] failed one leg latency threshold test. [min: 1, avg: 2, max: 3, n: 4]
 *
 * One failure is enough to flag the network; the metrics describe the legs
 * that were measured before the test gave up.
 */
export function parseLatencyTestFailures(
  content: string,
): LatencyTestFailure[] {
  const failures: LatencyTestFailure[] = [];
  const marker = 'failed one leg latency threshold test';

  for (const line of content.split('\n')) {
    const markerAt = line.toLowerCase().indexOf(marker);
    if (markerAt === -1) continue;
    const body = line.slice(markerAt + marker.length);

    const readField = (label: string, from = 0): number | null => {
      const at = body.indexOf(label, from);
      if (at === -1) return null;
      const start = at + label.length;
      const commaEnd = body.indexOf(',', start);
      const bracketEnd = body.indexOf(']', start);
      const end =
        commaEnd === -1 || (bracketEnd !== -1 && bracketEnd < commaEnd)
          ? bracketEnd
          : commaEnd;
      const raw = (
        end === -1 ? body.slice(start) : body.slice(start, end)
      ).trim();
      const value = parseInt(raw, 10);
      return Number.isInteger(value) ? value : null;
    };

    const min = readField('min:');
    const avg = readField('avg:');
    const max = readField('max:');
    // "n:" must be searched after "max:" — a bare "n:" search would match
    // the one inside "min:".
    const maxAt = body.indexOf('max:');
    const n = maxAt === -1 ? null : readField('n:', maxAt + 'max:'.length);
    if (min === null || avg === null || max === null || n === null) continue;
    failures.push({ time: timeOf(line), min, avg, max, n });
  }

  return failures;
}
