import type { FpsStats, LogMetadata, NetworkStats } from './parser';
import type { NetworkEvents } from './network-events';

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
  /** Active session length in seconds (one FPS sample per second). */
  sessionSeconds?: number;
  /** ANT+ re-pairing events ("goto search." / "tx power id"). */
  antDisconnects?: number;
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
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
  const { avg, p1 } = fps;
  const tips: Tip[] = [];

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

  if ((networkStats?.udpTimeouts ?? 0) > 2) {
    tips.push({
      severity: 'serious',
      icon: '🌐',
      text: `${networkStats?.udpTimeouts} UDP timeouts — heavy Wi-Fi interference; switch to Ethernet if possible.`,
    });
  } else if ((networkStats?.udpTimeouts ?? 0) > 0) {
    tips.push({
      severity: 'warning',
      icon: '🌐',
      text: `${networkStats?.udpTimeouts} UDP timeout${networkStats?.udpTimeouts === 1 ? '' : 's'} — prefer Ethernet over Wi-Fi for Zwift's UDP traffic.`,
    });
  }

  if ((networkStats?.tcpDisconnects ?? 0) >= 3) {
    tips.push({
      severity: 'serious',
      icon: '🔌',
      text: `${networkStats?.tcpDisconnects} TCP disconnects — check router/ISP stability.`,
    });
  } else if ((networkStats?.tcpDisconnects ?? 0) > 0) {
    tips.push({
      severity: 'warning',
      icon: '🔌',
      text: `${networkStats?.tcpDisconnects} TCP disconnect${networkStats?.tcpDisconnects === 1 ? '' : 's'} — the connection is dropping occasionally.`,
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

  // Sensor and trainer connectivity — ANT+ failure rate uses the ~4 Hz
  // message rate against the active session length.
  const sessionSeconds = input.sessionSeconds ?? 0;
  for (const channel of input.antRxFails ?? []) {
    if (sessionSeconds < 60) break;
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
  if ((input.antDisconnects ?? 0) >= 3) {
    tips.push({
      severity: 'serious',
      icon: '🔋',
      text: `${input.antDisconnects} ANT+ re-pairing events — the sensor connection dropped repeatedly; check the battery and the dongle's USB placement.`,
    });
  } else if ((input.antDisconnects ?? 0) > 0) {
    tips.push({
      severity: 'warning',
      icon: '🔋',
      text: `An ANT+ sensor re-paired mid-session — check the dongle and sensor battery.`,
    });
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
