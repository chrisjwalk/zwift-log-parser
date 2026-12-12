import type { FpsStats, LogMetadata, NetworkStats } from './parser';
import type { NetworkEvents } from './network-events';

// ---------------------------------------------------------------------------
// Diagnostic rule thresholds are adapted from the Zwiftalizer diagnostics
// catalog: docs/DIAGNOSTICS.txt, Copyright © 2015–2026 Mike Hanney,
// licensed CC BY-SA 4.0. Threshold numbers are facts; all tip text here is
// newly written for this project. (The Zwiftalizer code itself is AGPL-3.0
// and was not used — see PR #98.)
// ---------------------------------------------------------------------------

// Status palette (fixed, never themed — dark surface, all clear 3:1):
//   good #0aac23 · warning #fbb315 · serious #f18a59 · critical #dc3c3d
// Status colors always ship with an icon + label, never color alone.

export type TipSeverity = 'good' | 'info' | 'warning' | 'serious' | 'critical';

export type Tip = {
  severity: TipSeverity;
  icon: string;
  text: string;
};

export type Diagnosis = {
  /** 0–100; FPS 50% · stutter 30% · network 20% (renormalized when a component is missing) */
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  tips: Tip[];
};

export type DiagnosisInput = {
  fps?: FpsStats;
  metadata?: LogMetadata;
  networkStats?: NetworkStats;
  /** ANT+ Rx failures per channel. Combined with sessionSeconds to turn
   *  counts into failure rates — ANT+ sensors send at ~4 Hz. */
  antRxFails?: Array<{ channel: number; failures: number }>;
  /** Runs of 8 consecutive Rx fails per channel — the condition that
   *  triggers Zwift's global ANT+ re-pairing. */
  antRxFailRuns?: Array<{ channel: number; runs: number }>;
  /** Active session length in seconds (one FPS sample per second). */
  sessionSeconds?: number;
  /** ANT+ re-pairing events ("goto search." / "tx power id"). */
  antDisconnects?: number;
  /** Timestamps of the re-pairing events — regularity suggests a dying
   *  battery. */
  antDisconnectTimes?: string[];
  /** ANT+ FE-C transfer failures (missed resistance changes). */
  antFetTransferFails?: number;
  /** BLE FTMS resends (trainer command retries). */
  ftmsResends?: number;
  /** BLE FTMS trainer resets mid-session. */
  ftmsTrainerResets?: number;
  /** Failed one-leg latency threshold tests. */
  latencyTestFailures?: number;
  /** Network connection/error events across the session. */
  networkEvents?: NetworkEvents;
  /** Paired BLE devices with their sensor roles (per-role dropout tips). */
  devices?: Array<{ name: string; roles: string[] }>;
  /** Per-device BLE disconnect counts; role tips fire on error
   *  disconnects only — deliberate unpairs are the rider's doing. */
  deviceStats?: Array<{
    name: string;
    disconnects: number;
    errorDisconnects: number;
  }>;
  /** Per-minute UDP traffic metrics (packet errors and rates). */
  udpMetrics?: Array<{ stcRx: number; rxError: number; txError: number }>;
  /** A power sensor (ANT+ or BLE) was paired — ANT+ global re-pairing
   *  events guarantee power dropouts when one is. */
  powerSensorPaired?: boolean;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** "3840x2160" → 2160; anything unparseable → undefined. */
function resolutionHeight(resolution: string | undefined): number | undefined {
  if (!resolution) return undefined;
  const xAt = resolution.toLowerCase().indexOf('x');
  if (xAt === -1) return undefined;
  const height = parseInt(resolution.slice(xAt + 1).trim(), 10);
  return Number.isInteger(height) && height > 0 ? height : undefined;
}

/** "32GB" / "16 GB" → 32 / 16; anything unparseable → undefined. */
function ramGb(ram: string | undefined): number | undefined {
  if (!ram) return undefined;
  const value = parseInt(ram.trim(), 10);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

export function diagnoseSession(input: DiagnosisInput): Diagnosis | undefined {
  if (!input.fps) return undefined;

  const { avg, p1 } = input.fps;
  const network = input.networkStats;

  // FPS: avg against the 60 fps target
  const fpsScore = clamp((avg / 60) * 100, 0, 100);

  // Stutter: P1 relative to avg — P1 >= avg means no dips at all;
  // P1 at 30% of avg or below scores zero
  const p1Ratio = p1 / Math.max(1, avg);
  const stutterScore = clamp(((p1Ratio - 0.3) / 0.7) * 100, 0, 100);

  // Network: 10 points per UDP timeout, 5 per TCP disconnect
  const udpPenalty = (network?.udpTimeouts ?? 0) * 10;
  const tcpPenalty = (network?.tcpDisconnects ?? 0) * 5;
  const networkScore = network
    ? clamp(100 - udpPenalty - tcpPenalty, 0, 100)
    : NaN;

  // Renormalize weights across the components that exist
  let score: number;
  if (Number.isNaN(networkScore)) {
    score = fpsScore * (0.5 / 0.8) + stutterScore * (0.3 / 0.8);
  } else {
    score = fpsScore * 0.5 + stutterScore * 0.3 + networkScore * 0.2;
  }
  score = Math.round(clamp(score, 0, 100));

  const grade =
    score >= 90
      ? 'A'
      : score >= 80
        ? 'B'
        : score >= 65
          ? 'C'
          : score >= 50
            ? 'D'
            : 'F';

  const tips = buildTips(input, score);

  return { score, grade, tips };
}

function buildTips(input: DiagnosisInput, score: number): Tip[] {
  const { fps, metadata, networkStats, networkEvents } = input;
  if (!fps) return [];
  const { avg, p1, min, stdev } = fps;
  const tips: Tip[] = [];
  const height = resolutionHeight(metadata?.resolution);
  const profile = (metadata?.graphicsProfile ?? '').toLowerCase();

  // Frame rate first — critical lows before stutter detail
  if (avg < 30 || min < 15) {
    tips.push({
      severity: 'critical',
      icon: '🆘',
      text: `Frame rate is critically low — average ${avg.toFixed(0)} fps with dips to ${min} fps; check GPU thermals, the driver, and background load.`,
    });
  } else if (avg < 45) {
    tips.push({
      severity: 'warning',
      icon: '🐌',
      text: `Average FPS is ${avg.toFixed(0)} — below Zwift's smooth range; try lowering the graphics profile or resolution.`,
    });
  }

  const ram = ramGb(metadata?.ram);
  if (ram !== undefined && ram < 4) {
    tips.push({
      severity: 'critical',
      icon: '🧠',
      text: `Only ${metadata?.ram} of RAM — below Zwift's minimum; expect stutters and crashes.`,
    });
  } else if (ram !== undefined && ram < 8) {
    tips.push({
      severity: 'warning',
      icon: '🧠',
      text: `${metadata?.ram} of RAM is tight for Zwift — close other apps while riding.`,
    });
  }

  // Stutter is the most visible symptom — most severe first
  if (p1 < 30) {
    tips.push({
      severity: 'serious',
      icon: '⚠️',
      text: `Frequent stutters: P1 is ${p1} fps — check background GPU load, shadow resolution, and network quality.`,
    });
  } else if (p1 / Math.max(1, avg) < 0.6) {
    tips.push({
      severity: 'warning',
      icon: '📉',
      text: `FPS dips to ${p1} (P1) against an average of ${avg.toFixed(0)} — occasional hitches; check for background activity.`,
    });
  }

  if (metadata?.videoCapture) {
    tips.push({
      severity: 'info',
      icon: '📹',
      text: 'Video capture was enabled — frame rate is capped while recording, so FPS samples may not reflect normal play.',
    });
  }

  // A steady 14–31 fps average is a cap, not a struggling GPU
  if (stdev < 3 && avg >= 14 && avg <= 31) {
    tips.push({
      severity: 'warning',
      icon: '🔋',
      text: `FPS holds steady at ${avg.toFixed(0)} with almost no variation — a 30 fps cap may be on (battery saver, power profile, or a display setting).`,
    });
  }

  if (avg > 60 && stdev > 15) {
    tips.push({
      severity: 'info',
      icon: '🌀',
      text: `FPS averages ${avg.toFixed(0)} but swings wildly (σ ${stdev.toFixed(0)}) — an uncapped frame rate can cause screen tearing.`,
    });
  }

  if (height === 2160 && avg >= 30 && avg <= 45 && stdev < 5) {
    tips.push({
      severity: 'warning',
      icon: '🖥️',
      text: `FPS is locked near ${avg.toFixed(0)} on a 4K display — check the display's refresh rate setting.`,
    });
  }

  const udpTimeouts = networkStats?.udpTimeouts ?? 0;
  if (udpTimeouts >= 10) {
    tips.push({
      severity: 'critical',
      icon: '🌐',
      text: `${udpTimeouts} UDP timeouts — the real-time data link kept dropping; switch to Ethernet or move the router.`,
    });
  } else if (udpTimeouts > 2) {
    tips.push({
      severity: 'serious',
      icon: '🌐',
      text: `${udpTimeouts} UDP timeouts — heavy Wi-Fi interference; switch to Ethernet if possible.`,
    });
  } else if (udpTimeouts > 0) {
    tips.push({
      severity: 'warning',
      icon: '🌐',
      text: `${udpTimeouts} UDP timeout${udpTimeouts === 1 ? '' : 's'} — prefer Ethernet over Wi-Fi for Zwift's UDP traffic.`,
    });
  }

  const tcpDisconnects = networkStats?.tcpDisconnects ?? 0;
  if (tcpDisconnects >= 5) {
    tips.push({
      severity: 'critical',
      icon: '🔌',
      text: `${tcpDisconnects} TCP disconnects — the server link is badly unstable; check the router and ISP.`,
    });
  } else if (tcpDisconnects >= 3) {
    tips.push({
      severity: 'serious',
      icon: '🔌',
      text: `${tcpDisconnects} TCP disconnects — check router/ISP stability.`,
    });
  } else if (tcpDisconnects > 0) {
    tips.push({
      severity: 'warning',
      icon: '🔌',
      text: `${tcpDisconnects} TCP disconnect${tcpDisconnects === 1 ? '' : 's'} — the connection is dropping occasionally.`,
    });
  }

  // Network events beyond disconnects and timeouts — latency test failures
  // first (one is enough), then server switching and send errors.
  if ((input.latencyTestFailures ?? 0) >= 1) {
    tips.push({
      severity: 'serious',
      icon: '🐢',
      text: `${input.latencyTestFailures} network latency threshold test${input.latencyTestFailures === 1 ? '' : 's'} failed — Zwift's connection legs were too slow; check the router and ISP.`,
    });
  }
  if ((networkEvents?.udpConnectionAttempts ?? 0) > 60) {
    tips.push({
      severity: 'warning',
      icon: '🔄',
      text: `${networkEvents?.udpConnectionAttempts} UDP connection attempts — Zwift kept switching servers, so the connection was unstable.`,
    });
  }
  if ((networkEvents?.ctSFailures ?? 0) >= 3) {
    tips.push({
      severity: 'warning',
      icon: '📡',
      text: `${networkEvents?.ctSFailures} UDP sends to the server failed — interference or a throttled connection.`,
    });
  }
  if (
    (networkEvents?.curlErrors ?? 0) + (networkEvents?.znetErrors ?? 0) >=
    3
  ) {
    tips.push({
      severity: 'warning',
      icon: '🔌',
      text: `${(networkEvents?.curlErrors ?? 0) + (networkEvents?.znetErrors ?? 0)} TCP-layer errors — requests to Zwift's servers failed; check the router/ISP.`,
    });
  }
  const cmDisconnects = networkEvents?.connectionManagerDisconnects ?? [];
  if (cmDisconnects.length > 0) {
    const worst = Math.max(...cmDisconnects.map((d) => d.seconds));
    if (cmDisconnects.length >= 3 || worst >= 30) {
      tips.push({
        severity: 'serious',
        icon: '🔌',
        text: `The server connection dropped ${cmDisconnects.length} time${cmDisconnects.length === 1 ? '' : 's'} (longest ${worst}s) — check the router and ISP.`,
      });
    } else {
      tips.push({
        severity: 'warning',
        icon: '🔌',
        text: `The server connection dropped for ${worst}s mid-session — a brief link outage.`,
      });
    }
  }
  if ((networkEvents?.tcpTimeouts ?? 0) >= 3) {
    tips.push({
      severity: 'warning',
      icon: '⏱️',
      text: `${networkEvents?.tcpTimeouts} TCP connection timeouts — requests to the server never returned; check the router/ISP.`,
    });
  }

  // Per-minute UDP traffic — corrupted packets and low server feed rate
  const udpMetrics = input.udpMetrics ?? [];
  const rxErrorIntervals = udpMetrics.filter((m) => m.rxError > 0).length;
  if (rxErrorIntervals > 0) {
    tips.push({
      severity: 'warning',
      icon: '📡',
      text: `UDP packets arrived corrupted in ${rxErrorIntervals} minute${rxErrorIntervals === 1 ? '' : 's'} — Wi-Fi interference or a weak signal.`,
    });
  }
  const txErrorIntervals = udpMetrics.filter((m) => m.txError > 0).length;
  if (txErrorIntervals > 0) {
    tips.push({
      severity: 'warning',
      icon: '📤',
      text: `UDP sends failed in ${txErrorIntervals} minute${txErrorIntervals === 1 ? '' : 's'} — check the connection and router.`,
    });
  }
  if (udpMetrics.length > 3) {
    const avgStc =
      udpMetrics.reduce((sum, m) => sum + m.stcRx, 0) / udpMetrics.length;
    if (avgStc < 150) {
      tips.push({
        severity: 'warning',
        icon: '🐢',
        text: `Server-to-client packets averaged ${avgStc.toFixed(0)}/min — below the healthy range; the world may feel laggy.`,
      });
    }
  }

  // Sensor and trainer connectivity — ANT+ failure rate uses the ~4 Hz
  // message rate against the active session length. Channels that actually
  // hit an 8-consecutive-fail run get the sharper run tip instead.
  const sessionSeconds = input.sessionSeconds ?? 0;
  const channelsWithRuns = new Set(
    (input.antRxFailRuns ?? []).filter((r) => r.runs > 0).map((r) => r.channel),
  );
  for (const channel of input.antRxFails ?? []) {
    if (sessionSeconds < 60) break;
    if (channelsWithRuns.has(channel.channel)) continue;
    const rate = channel.failures / (4 * sessionSeconds);
    if (rate >= 0.3) {
      tips.push({
        severity: 'critical',
        icon: '🛜',
        text: `ANT+ channel ${channel.channel} is failing ${Math.round(rate * 100)}% of messages — dropouts and full re-pairing are imminent; move the Wi-Fi router to channels 1–5 or pair this sensor over Bluetooth.`,
      });
    } else if (rate > 0.15) {
      tips.push({
        severity: 'serious',
        icon: '📡',
        text: `ANT+ channel ${channel.channel} is failing ${Math.round(rate * 100)}% of messages — interference is likely; try router channels 1–5 or Bluetooth.`,
      });
    }
  }
  for (const run of input.antRxFailRuns ?? []) {
    if (run.runs <= 0) continue;
    tips.push({
      severity: 'critical',
      icon: '🛜',
      text: `ANT+ channel ${run.channel} hit ${run.runs} run${run.runs === 1 ? '' : 's'} of 8 consecutive message failures — the exact trigger for Zwift's global re-pairing of every sensor; move the Wi-Fi router to channels 1–5 or switch this sensor to Bluetooth.`,
    });
  }

  // Re-pairing at regular intervals suggests a dying wearable battery.
  // Input order is file order — no sort, or a midnight wrap would reorder
  // the day's start ahead of the previous day's end.
  const disconnectTimes = (input.antDisconnectTimes ?? [])
    .map((time) => {
      const parts = time.split(':').map(Number);
      if (parts.length !== 3 || parts.some((p) => !Number.isInteger(p))) {
        return undefined;
      }
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    })
    .filter((t): t is number => t !== undefined);
  if (disconnectTimes.length >= 4) {
    const gaps: number[] = [];
    for (let i = 1; i < disconnectTimes.length; i++) {
      gaps.push((disconnectTimes[i] - disconnectTimes[i - 1] + 86400) % 86400);
    }
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    if (mean > 0) {
      const variance =
        gaps.reduce((sum, g) => sum + (g - mean) ** 2, 0) / gaps.length;
      const cv = Math.sqrt(variance) / mean;
      if (cv < 0.3) {
        tips.push({
          severity: 'info',
          icon: '🔋',
          text: `ANT+ re-paired ${disconnectTimes.length} times at regular intervals — a dying battery in a wearable sensor is likely.`,
        });
      }
    }
  }
  // ANT+ global re-pairing disconnects every paired device at once, so a
  // paired power sensor makes each event a near-certain power dropout.
  const antDisconnectCount = input.antDisconnects ?? 0;
  if ((input.powerSensorPaired ?? false) && antDisconnectCount >= 3) {
    tips.push({
      severity: 'critical',
      icon: '⚡',
      text: `${antDisconnectCount} ANT+ global re-pairing events with a power sensor paired — power dropouts are almost certain during each re-pair; move the Wi-Fi router to channels 1–5 or switch the power sensor to Bluetooth.`,
    });
  } else if ((input.powerSensorPaired ?? false) && antDisconnectCount > 0) {
    tips.push({
      severity: 'serious',
      icon: '⚡',
      text: `An ANT+ global re-pairing event with a power sensor paired — every paired ANT+ device disconnected at once; check interference.`,
    });
  } else if (!(input.powerSensorPaired ?? false) && antDisconnectCount >= 2) {
    tips.push({
      severity: 'warning',
      icon: '🔋',
      text: `${antDisconnectCount} ANT+ re-pairing events — a sensor dropped repeatedly; check the battery and the dongle's USB placement.`,
    });
  } else if (!(input.powerSensorPaired ?? false) && antDisconnectCount > 0) {
    tips.push({
      severity: 'warning',
      icon: '🔋',
      text: `An ANT+ sensor re-paired mid-session — check the dongle and sensor battery.`,
    });
  }

  // Per-device BLE dropouts, escalated by what the sensor does. Only error
  // disconnects count — a disconnect right after an unpair-all event is the
  // rider deliberately unpairing, not a fault.
  for (const stat of input.deviceStats ?? []) {
    const errorDisconnects = stat.errorDisconnects ?? stat.disconnects;
    if (errorDisconnects <= 0) continue;
    const roles = (
      (input.devices ?? []).find((d) => d.name === stat.name)?.roles ?? []
    )
      .map((r) => r.toLowerCase())
      .join(' ');
    const times = errorDisconnects === 1 ? 'once' : `${errorDisconnects} times`;
    if (roles.includes('power') || roles.includes('controllable')) {
      tips.push({
        severity: 'critical',
        icon: '⚡',
        text: `The power device ${stat.name} dropped ${times} — power data has gaps; check Bluetooth reception and its firmware.`,
      });
    } else if (roles.includes('heart') || roles.includes('hr')) {
      tips.push({
        severity: 'warning',
        icon: '❤️',
        text: `The heart rate monitor ${stat.name} dropped ${times} — check the strap contacts and battery.`,
      });
    } else if (roles.includes('cadence')) {
      tips.push({
        severity: 'info',
        icon: '🚴',
        text: `The cadence sensor ${stat.name} dropped ${times} — often redundant with the power meter's cadence.`,
      });
    }
  }
  if ((input.antFetTransferFails ?? 0) >= 30) {
    tips.push({
      severity: 'warning',
      icon: '🚴',
      text: `The trainer missed ${input.antFetTransferFails} resistance changes over ANT+ (FE-C is send-and-forget) — pair it over Bluetooth for automatic retries.`,
    });
  }
  if ((input.ftmsTrainerResets ?? 0) > 0) {
    tips.push({
      severity: 'serious',
      icon: '⚡',
      text: `The trainer reset ${input.ftmsTrainerResets} time${input.ftmsTrainerResets === 1 ? '' : 's'} over Bluetooth mid-session — check its firmware and power.`,
    });
  } else if ((input.ftmsResends ?? 0) > 0) {
    tips.push({
      severity: 'warning',
      icon: '🔄',
      text: `${input.ftmsResends} FTMS resend${input.ftmsResends === 1 ? '' : 's'} — Bluetooth trainer commands were retried; check reception.`,
    });
  }

  // Resolution/profile mismatches — these are about wasted GPU, not FPS
  if (
    height === 2160 &&
    (profile.includes('basic') || profile.includes('medium'))
  ) {
    tips.push({
      severity: 'warning',
      icon: '🖥️',
      text: `4K on the ${metadata?.graphicsProfile} profile wastes the GPU — lower the resolution or raise the profile.`,
    });
  }
  if (profile === 'ultra' && height !== undefined && height <= 1080) {
    tips.push({
      severity: 'info',
      icon: '🖥️',
      text: `Ultra profile at ${metadata?.resolution} — the GPU has headroom a higher resolution would use.`,
    });
  }

  // Config suggestions only when frame rate is actually suffering
  if (avg < 60) {
    if (metadata?.graphicsProfile === 'ultra') {
      tips.push({
        severity: 'warning',
        icon: '💡',
        text: `Average FPS is ${avg.toFixed(0)} on ultra — dropping to high usually recovers most of the gap (shadow quality is the main cost).`,
      });
    }
    if (metadata?.shadowResolution?.includes('4096')) {
      tips.push({
        severity: 'warning',
        icon: '🌑',
        text: `Shadow resolution ${metadata.shadowResolution} is GPU-hungry — 2048 looks nearly identical in motion.`,
      });
    }
    if ((metadata?.resolution ?? '').startsWith('3840')) {
      tips.push({
        severity: 'warning',
        icon: '🖥️',
        text: `At ${metadata?.resolution} your GPU renders 8M+ pixels per frame — 1440p usually reads the same in motion.`,
      });
    }
  }

  if (tips.length === 0 && score >= 80) {
    tips.push({
      severity: 'good',
      icon: '✅',
      text: 'Looking great — no changes recommended.',
    });
  }

  return tips;
}
