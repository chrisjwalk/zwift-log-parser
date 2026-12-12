// ---------------------------------------------------------------------------
// Device data beyond the BLE pairings and per-device connection stats in
// parser.ts: Zwift Protocol over IP (ZP_OVER_IP) trainers, ANT+ channel
// pairings (so Rx-fail channels can be attributed to a device), and the
// ANT+/BLE trainer control events. Pure string scanning — uncontrolled log
// content never goes through regexes.
// ---------------------------------------------------------------------------

/** A device paired with Zwift Protocol over the network (Wi-Fi/ethernet). */
export type ZpDevice = {
  /** The sensor profile it paired as, e.g. 'Power', 'Cadence'. */
  profile: string;
  /** Model string from the log, e.g. 'KICKR CORE 1A2B'. */
  model: string;
  /** Device ID parsed from the trailing (0x...) hex. */
  deviceId: number;
  /** Timestamp of the latest pairing of this profile and model. */
  time?: string;
};

/** An ANT+ channel with its paired device, when the log names one. */
export type AntDevice = {
  channel: number;
  deviceId: number;
  /** Sensor profile from the pairing screen, e.g. 'Power'. */
  profile?: string;
  /** Model string from the pairing screen, e.g. 'KICKR CORE 1A2B'. */
  model?: string;
  /** Timestamp of the latest pairing on this channel. */
  time?: string;
};

/** A point-in-time sensor/trainer event (resend, reset, re-pair, ...). */
export type TimedEvent = {
  time?: string;
};

/** Timestamp inside a leading [ts] bracket, if the line has one. */
function timeOf(line: string): string | undefined {
  if (line[0] !== '[') return undefined;
  const end = line.indexOf(']', 1);
  return end > 0 ? line.slice(1, end) : undefined;
}

/**
 * The text after an `[ANT]`, `[BLE]`, or `[ftms]` tag, or null when the line
 * has none. Older logs wrote the tags without brackets ("ANT : ..."), so both
 * forms are accepted. `[ant` also covers `[ANT_IMPORTANT]`.
 */
function tagBody(line: string, tag: 'ant' | 'ble' | 'ftms'): string | null {
  const lower = line.toLowerCase();
  const bracket = lower.indexOf(`[${tag}`);
  if (bracket !== -1) {
    const end = lower.indexOf(']', bracket + tag.length + 1);
    if (end !== -1) return line.slice(end + 1);
  }
  const colonSpace = lower.indexOf(`${tag} :`);
  if (colonSpace !== -1) return line.slice(colonSpace + tag.length + 1);
  const colon = lower.indexOf(`${tag}:`);
  if (colon !== -1) return line.slice(colon + tag.length + 1);
  return null;
}

/** Removes a leading `[timestamp] ` so the "Profile: Model" payload starts
 * the string — otherwise the timestamp's own colons confuse the profile
 * split. */
function stripTimestamp(line: string): string {
  let body = line.trim();
  if (body[0] !== '[') return body;
  const close = body.indexOf('] ');
  if (close !== -1) body = body.slice(close + 2);
  return body.trim();
}

/** Whether the candidate timestamp is later than the current one. Logs write
 * either epoch milliseconds ("[1000]") or clock times ("[12:00:00]"); numeric
 * forms compare numerically, everything else as strings. */
function isLater(
  candidate: string | undefined,
  current: string | undefined,
): boolean {
  if (candidate === undefined) return false;
  if (current === undefined) return true;
  const candidateNum = Number(candidate);
  const currentNum = Number(current);
  if (Number.isFinite(candidateNum) && Number.isFinite(currentNum)) {
    return candidateNum > currentNum;
  }
  return candidate > current;
}

/**
 * ZP_OVER_IP pairings, from lines such as
 *
 *   [timestamp] Power: KICKR CORE 1A2B (0x1A2B3C4D) [ZP_OVER_IP]
 *
 * "Non-Selected:" lines list devices the rider did not pair and are skipped.
 * One entry per profile and model, keeping the latest pairing time, sorted by
 * profile.
 */
export function parseZpDevices(content: string): ZpDevice[] {
  const marker = '[ZP_OVER_IP]';
  const devices = new Map<string, ZpDevice>();

  for (const line of content.split('\n')) {
    const tagAt = line.toUpperCase().indexOf(marker);
    if (tagAt === -1) continue;
    const time = timeOf(line);

    const body = stripTimestamp(line.slice(0, tagAt));
    const colonAt = body.indexOf(':');
    if (colonAt <= 0) continue;
    const profile = body.slice(0, colonAt).trim();
    if (!profile || profile.toLowerCase() === 'non-selected') continue;

    const rest = body.slice(colonAt + 1).trim();
    if (!rest) continue;
    const parenAt = rest.lastIndexOf('(');
    const model = (parenAt === -1 ? rest : rest.slice(0, parenAt)).trim();
    if (!model) continue;

    let deviceId = 0;
    if (parenAt !== -1) {
      const idText = rest
        .slice(parenAt + 1)
        .trim()
        .replace(/\)+$/, '');
      const parsed = parseInt(idText, 16);
      if (Number.isInteger(parsed)) deviceId = parsed;
    }

    // Keep the latest pairing of each profile and model.
    const key = `${profile}\u0000${model}`;
    const existing = devices.get(key);
    if (!existing || isLater(time, existing.time)) {
      devices.set(key, { profile, model, deviceId, time });
    }
  }

  return [...devices.values()].sort((a, b) =>
    a.profile < b.profile ? -1 : a.profile > b.profile ? 1 : 0,
  );
}

/**
 * ANT+ channel pairings, from lines such as
 *
 *   [timestamp] [ANT] pairing deviceid 12345 to channel 2
 *
 * named via the pairing-screen lines that end in [ANT]:
 *
 *   [timestamp] Power: KICKR CORE 12345 (0x1A2B3C4D) [ANT]
 *
 * Returns one entry per channel that has a pairing line, sorted by channel.
 * The same physical device pairs to several channels (one per sensor role),
 * so a device ID can appear more than once.
 */
export function parseAntDevices(content: string): AntDevice[] {
  // channel -> latest pairing (deviceId + time)
  const channels = new Map<number, { deviceId: number; time?: string }>();
  // deviceId -> pairing-screen name (profile + model)
  const names = new Map<
    number,
    { profile: string; model: string; time?: string }
  >();

  for (const line of content.split('\n')) {
    const time = timeOf(line);
    const lower = line.toLowerCase();
    const pairingAt = lower.indexOf('pairing deviceid');
    if (pairingAt !== -1) {
      const body = line.slice(pairingAt + 'pairing deviceid'.length);
      const toChannelAt = body.toLowerCase().indexOf(' to channel ');
      if (toChannelAt === -1) continue;
      const deviceId = parseInt(body.slice(0, toChannelAt).trim(), 10);
      const channel = parseInt(
        body.slice(toChannelAt + ' to channel '.length).trim(),
        10,
      );
      if (!Number.isInteger(deviceId) || !Number.isInteger(channel)) continue;
      const existing = channels.get(channel);
      if (!existing || isLater(time, existing.time)) {
        channels.set(channel, { deviceId, time });
      }
      continue;
    }

    // Pairing-screen name lines end in [ANT] and carry the decimal device ID
    // right before the (0x...) hex, e.g. "Power: KICKR CORE 12345 (0x...)".
    const antTagAt = lower.lastIndexOf('[ant]');
    if (antTagAt === -1) continue;
    const body = stripTimestamp(line.slice(0, antTagAt));
    if (!body || body.toLowerCase().includes('non-selected')) {
      continue;
    }
    const colonAt = body.indexOf(':');
    if (colonAt <= 0) continue;
    const profile = body.slice(0, colonAt).trim();
    const rest = body.slice(colonAt + 1).trim();
    const hexAt = rest.toLowerCase().lastIndexOf(' (0x');
    if (hexAt === -1) continue;
    const modelAndId = rest.slice(0, hexAt).trim();
    const idSpaceAt = modelAndId.lastIndexOf(' ');
    if (idSpaceAt === -1) continue;
    const deviceId = parseInt(modelAndId.slice(idSpaceAt + 1).trim(), 10);
    const model = modelAndId.slice(0, idSpaceAt).trim();
    if (!profile || !model || !Number.isInteger(deviceId)) continue;
    const existing = names.get(deviceId);
    if (!existing || isLater(time, existing.time)) {
      names.set(deviceId, { profile, model, time });
    }
  }

  return [...channels.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([channel, pairing]) => {
      const name = names.get(pairing.deviceId);
      return {
        channel,
        deviceId: pairing.deviceId,
        profile: name?.profile,
        model: name?.model,
        time: pairing.time,
      };
    });
}

/** Scans tagged lines and returns one event per line whose body contains
 * `needle` (matched case-insensitively). */
function scanEvents(
  content: string,
  tag: 'ant' | 'ble' | 'ftms',
  needle: string,
): TimedEvent[] {
  const events: TimedEvent[] = [];
  const lowerNeedle = needle.toLowerCase();
  for (const line of content.split('\n')) {
    const body = tagBody(line, tag);
    if (body === null) continue;
    if (!body.toLowerCase().includes(lowerNeedle)) continue;
    events.push({ time: timeOf(line) });
  }
  return events;
}

/**
 * ANT+ FE-C transfer failures — resistance change messages the trainer never
 * acknowledged (FE-C is send-and-forget). From lines such as
 *
 *   [timestamp] [ANT] transfer failed ...
 */
export function parseAntFetTransferFails(content: string): TimedEvent[] {
  return scanEvents(content, 'ant', 'transfer failed');
}

/**
 * ANT+ re-pairing events ("goto search." / "tx power id") — each one means
 * the connection was lost and the channel went back to searching, and enough
 * of them trigger Zwift's global re-pair of every ANT+ device.
 */
export function parseAntDisconnects(content: string): TimedEvent[] {
  const events: TimedEvent[] = [];
  for (const line of content.split('\n')) {
    const body = tagBody(line, 'ant');
    if (body === null) continue;
    const lower = body.toLowerCase();
    if (!lower.includes('goto search') && !lower.includes('tx power id')) {
      continue;
    }
    events.push({ time: timeOf(line) });
  }
  return events;
}

/**
 * BLE FTMS resends — the trainer control channel resending its last request,
 * a sign of Bluetooth command retries. From lines such as
 *
 *   [timestamp] [ftms] resending last request ...
 */
export function parseBleFtmsResends(content: string): TimedEvent[] {
  return scanEvents(content, 'ftms', 'resending last request');
}

/**
 * BLE FTMS trainer resets — the trainer dropped and was reset mid-session.
 * From lines such as
 *
 *   [timestamp] [ftms] ... resetting trainer ...
 */
export function parseBleFtmsTrainerResets(content: string): TimedEvent[] {
  return scanEvents(content, 'ftms', 'resetting trainer');
}

/**
 * BLE UCS disconnects — the UCS (User Control Service) channel dropped,
 * which takes the paired controllers (steering, buttons) with it.
 */
export function parseBleUcsDisconnects(content: string): TimedEvent[] {
  return scanEvents(content, 'ble', 'ucs: disconnected');
}

/**
 * Global unpair events — every paired BLE device was disconnected at once
 * (rider or Zwift initiated). From lines such as
 *
 *   [timestamp] [BLE] UnpairAllPairedDevices
 */
export function parseBleUnpairAll(content: string): TimedEvent[] {
  return scanEvents(content, 'ble', 'unpairallpaireddevices');
}

/**
 * Companion app connection attempts — the game reaching out to the Zwift
 * Companion app on the rider's phone. From lines such as
 *
 *   [timestamp] [INFO] auxiliary controller attempting to connect to phone ...
 */
export function parseCompanionAppConnects(content: string): {
  attempts: number;
  lastEventTime?: string;
} {
  const needle = 'auxiliary controller attempting to connect to phone';
  let attempts = 0;
  let lastEventTime: string | undefined;
  for (const line of content.split('\n')) {
    if (!line.toLowerCase().includes(needle)) continue;
    attempts += 1;
    const time = timeOf(line);
    if (time !== undefined) lastEventTime = time;
  }
  return { attempts, lastEventTime };
}
