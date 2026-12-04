import type { FpsStats, LogMetadata, NetworkStats } from './parser';

// Status palette (fixed, never themed — dark surface, all clear 3:1):
//   good #0aac23 · warning #fbb315 · serious #f18a59 · critical #dc3c3d
// Status colors always ship with an icon + label, never color alone.

export type TipSeverity = 'good' | 'warning' | 'serious' | 'critical';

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
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function diagnoseSession(input: DiagnosisInput): Diagnosis | undefined {
  if (!input.fps) return undefined;

  const { avg, p1 } = input.fps;
  const network = input.networkStats;
  const metadata = input.metadata;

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
  const { fps, metadata, networkStats } = input;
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
