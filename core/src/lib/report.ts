import {
  COMPARED_SETTINGS,
  SETTING_LABELS,
  detectConfigChanges,
  downsampleSamples,
  groupBySetting,
  parseLogTime,
  sortSessions,
} from './comparison';
import type { ComparisonSession, ConfigChange } from './comparison';
export type { ComparisonSession };
import type { Diagnosis, TipSeverity } from './diagnostics';
import type { AntDevice, ZpDevice } from './device-pairings';
import type {
  LatencyTestFailure,
  NetworkEvents,
  WorldClockOffset,
} from './network-events';
import type {
  FpsStats,
  LogMetadata,
  NetworkStats,
  PairedDevice,
  RouteSession,
  WorldSession,
} from './parser';

// ---------------------------------------------------------------------------
// Report palette (dark, validated against the #0d1117 surface):
//   series line #338ced (reference categorical slot-1 dark)  contrast 5.5:1
//   text-primary #e6edf3 16.0:1 · text-secondary #8b949e 6.2:1
//   gridlines #30363d — one step off the surface, recessive by design
// ---------------------------------------------------------------------------

export type ReportRoute = RouteSession & { duration?: string };

export type ReportWorld = Omit<WorldSession, 'activities'> & {
  activities: ReportRoute[];
};

export type ReportFpsWorld = {
  world: string;
  stats: FpsStats;
  samples: number[];
  startTime?: string;
  endTime?: string;
  duration?: string;
};

export type ReportDeviceEvents = {
  fetTransferFails: number;
  antDisconnects: number;
  ftmsResends: number;
  ftmsTrainerResets: number;
  ucsDisconnects: number;
  unpairAll: number;
  companionAppAttempts: number;
};

export type ReportData = {
  logFileName: string;
  version: string;
  generatedAt: string;
  metadata?: LogMetadata;
  devices?: PairedDevice[];
  zpDevices?: ZpDevice[];
  antDevices?: AntDevice[];
  antRxFails?: Array<{
    channel: number;
    failures: number;
    lastEventTime?: string;
  }>;
  deviceEvents?: ReportDeviceEvents;
  networkStats?: NetworkStats;
  networkEvents?: NetworkEvents;
  worldClockOffsets?: WorldClockOffset[];
  latencyTestFailures?: LatencyTestFailure[];
  worlds?: ReportWorld[];
  fps?: ReportFpsWorld[];
  diagnosis?: Diagnosis;
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatKm(distanceCm: number | undefined): string | undefined {
  if (distanceCm === undefined) return undefined;
  return `${(distanceCm / 100000).toFixed(1)} km`;
}

function formatMeters(elevationCm: number | undefined): string | undefined {
  if (elevationCm === undefined) return undefined;
  return `${Math.round(elevationCm / 100)} m`;
}

function statTile(label: string, value: string): string {
  return `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value">${value}</div></div>`;
}

function niceYMax(maxValue: number): number {
  const steps = [20, 30, 60, 100, 120, 150, 200, 300, 400];
  for (const step of steps) {
    if (maxValue <= step) return step;
  }
  return Math.ceil(maxValue / 100) * 100;
}

/**
 * FPS-over-samples line chart as a self-contained SVG.
 * Mark specs: 2px line, round join/cap; 8px end marker with a 2px surface
 * ring; 10%-opacity area wash; hairline gridlines one step off the surface.
 * The data points are mirrored into a data attribute so the shared tooltip
 * script can add a crosshair + hover tooltip.
 */
export function fpsChartSvg(
  fps: number[],
  startTime?: string,
  endTime?: string,
): string {
  const width = 760;
  const height = 260;
  const pad = { top: 18, right: 18, bottom: 30, left: 44 };

  if (fps.length === 0) {
    return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="No FPS samples"></svg>`;
  }

  const yMax = niceYMax(Math.max(...fps));
  const x = (i: number): number =>
    pad.left +
    (i / Math.max(1, fps.length - 1)) * (width - pad.left - pad.right);
  const y = (value: number): number =>
    pad.top + (1 - value / yMax) * (height - pad.top - pad.bottom);

  const points = fps
    .map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`)
    .join(' ');
  const area =
    `${pad.left},${height - pad.bottom} ` +
    points +
    ` ${x(fps.length - 1).toFixed(1)},${height - pad.bottom}`;

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((fraction) => {
      const gy = (
        pad.top +
        (1 - fraction) * (height - pad.top - pad.bottom)
      ).toFixed(1);
      const label = Math.round(yMax * fraction);
      return `<line x1="${pad.left}" y1="${gy}" x2="${width - pad.right}" y2="${gy}" stroke="#30363d" stroke-width="1"/>
<text x="${pad.left - 8}" y="${gy}" text-anchor="end" class="axis-label">${label}</text>`;
    })
    .join('\n');

  const last = fps.length - 1;

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="FPS over the session">
  <polygon points="${area}" fill="#338ced" opacity="0.1"/>
${grid}
  <line x1="${pad.left}" y1="${height - pad.bottom}" x2="${width - pad.right}" y2="${height - pad.bottom}" stroke="#30363d" stroke-width="1"/>
  <polyline points="${points}" fill="none" stroke="#338ced" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="${x(last).toFixed(1)}" cy="${y(fps[last]).toFixed(1)}" r="6" fill="#0d1117"/>
  <circle cx="${x(last).toFixed(1)}" cy="${y(fps[last]).toFixed(1)}" r="4" fill="#338ced"/>
  <text x="${pad.left}" y="${height - 8}" class="axis-label">${escapeHtml(startTime ?? 'start')}</text>
  <text x="${width - pad.right}" y="${height - 8}" text-anchor="end" class="axis-label">${escapeHtml(endTime ?? 'end')}</text>
</svg>`;
}

function kvRow(label: string, value: string): string {
  return `<div class="kv"><span class="kv-label">${label}</span><span class="kv-value">${escapeHtml(value)}</span></div>`;
}

function devicesTable(devices: PairedDevice[]): string {
  const rows = devices
    .map(
      (device) =>
        `<tr><td>${escapeHtml(device.name)}</td><td>${escapeHtml(device.roles.join(', '))}</td></tr>`,
    )
    .join('\n');
  return `<table><thead><tr><th>Device</th><th>Roles</th></tr></thead><tbody>\n${rows}\n</tbody></table>`;
}

/** ZP_OVER_IP devices grouped by model, one row per trainer. */
function zpDevicesTable(devices: ZpDevice[]): string {
  const byModel = new Map<string, string[]>();
  for (const device of devices) {
    const profiles = byModel.get(device.model) ?? [];
    profiles.push(device.profile);
    byModel.set(device.model, profiles);
  }
  const rows = [...byModel.entries()]
    .map(
      ([model, profiles]) =>
        `<tr><td>${escapeHtml(model)}</td><td>${escapeHtml(profiles.join(', '))}</td></tr>`,
    )
    .join('\n');
  return `<table><thead><tr><th>Device</th><th>Profiles</th></tr></thead><tbody>\n${rows}\n</tbody></table>`;
}

/** ANT+ channels with their paired device names and rx-failure counts. */
function antDevicesTable(
  devices: AntDevice[],
  antRxFails?: Array<{ channel: number; failures: number }>,
): string {
  const rows = devices
    .map((device) => {
      const failures =
        antRxFails?.find((f) => f.channel === device.channel)?.failures ?? 0;
      const name = device.model ?? String(device.deviceId);
      return `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(device.profile ?? '—')}</td><td>${device.channel}</td><td>${failures}</td></tr>`;
    })
    .join('\n');
  return `<table><thead><tr><th>Device</th><th>Profile</th><th>Channel</th><th>Rx Failures</th></tr></thead><tbody>\n${rows}\n</tbody></table>`;
}

function worldsSection(worlds: ReportWorld[]): string {
  const blocks = worlds
    .map((world) => {
      const rows = world.activities
        .map((activity) => {
          const cells = [
            escapeHtml(activity.name),
            activity.duration ?? '—',
            formatKm(activity.distanceCm) ?? '—',
            formatMeters(activity.elevationCm) ?? '—',
          ];
          return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
        })
        .join('\n');
      return `<h3 class="world-name">${escapeHtml(world.name)}</h3>
<table><thead><tr><th>Activity</th><th>Duration</th><th>Distance</th><th>Elevation</th></tr></thead><tbody>\n${rows}\n</tbody></table>`;
    })
    .join('\n');
  return blocks;
}

const GRADE_META: Record<
  Diagnosis['grade'],
  { label: string; severity: TipSeverity }
> = {
  A: { label: 'Excellent', severity: 'good' },
  B: { label: 'Strong', severity: 'good' },
  C: { label: 'Fair', severity: 'warning' },
  D: { label: 'Needs attention', severity: 'serious' },
  F: { label: 'Critical', severity: 'critical' },
};

function diagnosticsSection(diagnosis: Diagnosis): string {
  const { label, severity } = GRADE_META[diagnosis.grade];
  const tips = diagnosis.tips
    .map(
      (tip) =>
        `<li class="tip ${tip.severity}"><span class="tip-icon">${tip.icon}</span><span class="tip-text">${escapeHtml(tip.text)}</span></li>`,
    )
    .join('\n');
  return `<div class="score-row">
<div class="score-hero">
<div class="score-value">${diagnosis.score}</div>
<div class="score-grade ${severity}">${diagnosis.grade} · ${label}</div>
</div>
<div class="score-meta">Performance score — FPS 50% · stutter 30% · network 20%</div>
</div>
<ul class="tips">\n${tips}\n</ul>`;
}

function fpsSections(fpsWorlds: ReportFpsWorld[]): string {
  return fpsWorlds
    .map(({ world, stats, samples, startTime, endTime, duration }) => {
      const tiles = [
        statTile('Avg', stats.avg.toFixed(1)),
        statTile('Min', stats.min.toFixed(0)),
        statTile('P1', stats.p1.toFixed(0)),
        statTile('P95', stats.p95.toFixed(0)),
        statTile('Max', stats.max.toFixed(0)),
        statTile('Samples', String(stats.count)),
      ].join('\n');
      const tooltipData = samples
        .map((value, index) => `${index},${value.toFixed(1)}`)
        .join(' ');
      return `<h3 class="world-name">${escapeHtml(world)}${duration ? ` <span class="muted">· ${escapeHtml(duration)}</span>` : ''}</h3>
<div class="stat-row">${tiles}</div>
<div class="chart-wrap" data-fps="${tooltipData}" data-world="${escapeHtml(world)}">
${fpsChartSvg(samples, startTime, endTime)}
<div class="tooltip" hidden></div>
</div>`;
    })
    .join('\n');
}

// Shared stylesheet for both report kinds — one dark theme, one palette
// (#0d1117 surface, #338ced series, status colors fixed per diagnostics).
const REPORT_CSS = `:root{color-scheme:dark}
body{margin:0;background:#0d1117;color:#e6edf3;font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:32px 24px 64px}
header{margin-bottom:28px}
h1{font-size:26px;margin:0 0 4px}
.muted,.sub{color:#8b949e}
.sub{font-size:13px}
.card{background:#161b22;border:1px solid #30363d;border-radius:10px;padding:20px 24px;margin-bottom:20px}
h2{font-size:15px;text-transform:uppercase;letter-spacing:.6px;color:#8b949e;margin:0 0 14px}
h3.world-name{font-size:16px;margin:20px 0 10px}
.kv-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:6px 24px}
.kv{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #21262d;padding:5px 0}
.kv-label{color:#8b949e}
.kv-value{text-align:right}
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;color:#8b949e;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.5px;border-bottom:1px solid #30363d;padding:8px 10px}
td{border-bottom:1px solid #21262d;padding:8px 10px}
.stat-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-bottom:16px}
.stat{background:#0d1117;border:1px solid #30363d;border-radius:8px;padding:10px 14px}
.stat-label{font-size:12px;color:#8b949e;text-transform:uppercase;letter-spacing:.5px}
.stat-value{font-size:20px;font-weight:700}
.chart-wrap{position:relative}
svg.chart{width:100%;height:auto;display:block}
.axis-label{font:11px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;fill:#8b949e}
.tooltip{position:absolute;pointer-events:none;background:#161b22;border:1px solid #30363d;border-radius:6px;padding:6px 10px;font-size:12px;white-space:nowrap}
.score-row{display:flex;align-items:center;gap:20px;margin-bottom:16px;flex-wrap:wrap}
.score-hero{display:flex;align-items:center;gap:14px}
.score-value{font-size:44px;font-weight:800;line-height:1}
.score-grade{font-weight:700;font-size:14px;padding:4px 12px;border-radius:999px;border:1px solid}
.score-grade.good{color:#0aac23;border-color:#0aac23}
.score-grade.warning{color:#fbb315;border-color:#fbb315}
.score-grade.serious{color:#f18a59;border-color:#f18a59}
.score-grade.critical{color:#dc3c3d;border-color:#dc3c3d}
.score-meta{color:#8b949e;font-size:13px;margin-left:auto}
ul.tips{list-style:none;margin:0;padding:0}
.tip{display:flex;gap:10px;align-items:flex-start;padding:9px 12px;border:1px solid #30363d;border-left-width:4px;border-radius:8px;margin-bottom:8px;font-size:14px}
.tip.good{border-left-color:#0aac23}
.tip.warning{border-left-color:#fbb315}
.tip.serious{border-left-color:#f18a59}
.tip.critical{border-left-color:#dc3c3d}
.tip-icon{flex-shrink:0}
footer{margin-top:32px;font-size:13px;color:#8b949e}
footer a{color:#338ced}`;

// Shared hover tooltip for every .chart-wrap — the single-session report and
// each per-session comparison chart run the same script.
const REPORT_SCRIPT = `document.querySelectorAll('.chart-wrap').forEach(function (wrap) {
  var svg = wrap.querySelector('svg.chart');
  var tooltip = wrap.querySelector('.tooltip');
  if (!svg) return;
  var raw = wrap.dataset.fps.split(' ').map(function (p) { return p.split(','); });
  var box = svg.viewBox.baseVal;
  var padLeft = 44, padTop = 18, padRight = 18, padBottom = 30;
  svg.addEventListener('mousemove', function (event) {
    var rect = svg.getBoundingClientRect();
    var sx = ((event.clientX - rect.left) / rect.width) * box.width;
    if (sx < padLeft || sx > box.width - padRight) { tooltip.hidden = true; return; }
    var ratio = (sx - padLeft) / (box.width - padLeft - padRight);
    var index = Math.round(ratio * (raw.length - 1));
    var point = raw[index];
    tooltip.hidden = false;
    tooltip.textContent = 'sample ' + point[0] + ' · ' + point[1] + ' FPS';
    tooltip.style.left = (event.clientX - rect.left + 12) + 'px';
    tooltip.style.top = (event.clientY - rect.top - 10) + 'px';
  });
  svg.addEventListener('mouseleave', function () { tooltip.hidden = true; });
});`;

function assembleReportDocument(
  title: string,
  heading: string,
  sub: string,
  sections: string[],
  version: string,
  extraCss = '',
): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(title)}</title>
<style>
${REPORT_CSS}${extraCss ? `\n${extraCss}` : ''}
</style>
</head>
<body>
<div class="wrap">
<header>
<h1>${escapeHtml(heading)}</h1>
<div class="sub">${sub}</div>
</header>
${sections.join('\n')}
<footer>Generated by Zwift Log Parser v${escapeHtml(version)} · <a href="https://github.com/chrisjwalk/zwift-log-parser">github.com/chrisjwalk/zwift-log-parser</a></footer>
</div>
<script>
${REPORT_SCRIPT}
</script>
</body>
</html>
`;
}

export function generateReportHtml(data: ReportData): string {
  const sections: string[] = [];

  if (data.metadata) {
    const { metadata } = data;
    const rows: string[] = [];
    const push = (label: string, value: string | undefined): void => {
      if (value) rows.push(kvRow(label, value));
    };
    push('Log Date/Time', metadata.logTime);
    push('Game Version', metadata.gameVersion);
    push('Device', metadata.device);
    push('Config', metadata.config);
    push('Launcher', metadata.launcherVersion);
    push('GPU', metadata.gpu);
    push('Driver', metadata.gpuDriver);
    push('CPU', metadata.cpu);
    push('RAM', metadata.ram);
    push('Resolution', metadata.resolution);
    push('Shadow Res', metadata.shadowResolution);
    push('Graphics', metadata.graphicsProfile);
    sections.push(
      `<section class="card"><h2>Session Information</h2><div class="kv-grid">${rows.join('\n')}</div></section>`,
    );
  }

  const networkRows: string[] = [];
  if (data.networkStats) {
    networkRows.push(
      kvRow('TCP Disconnects', String(data.networkStats.tcpDisconnects)),
      kvRow('UDP Timeouts', String(data.networkStats.udpTimeouts)),
    );
  }
  if (data.networkEvents) {
    const push = (label: string, value: number): void => {
      if (value > 0) networkRows.push(kvRow(label, String(value)));
    };
    push('UDP Connections', data.networkEvents.udpConnectionAttempts);
    push('UDP Send Failures', data.networkEvents.ctSFailures);
    push(
      'TCP Errors',
      data.networkEvents.curlErrors + data.networkEvents.znetErrors,
    );
    if (data.networkEvents.connectionManagerDisconnects.length > 0) {
      const worst = Math.max(
        ...data.networkEvents.connectionManagerDisconnects.map(
          (d) => d.seconds,
        ),
      );
      networkRows.push(
        kvRow(
          'Server Drops',
          `${data.networkEvents.connectionManagerDisconnects.length} · longest ${worst}s`,
        ),
      );
    }
  }
  if (data.latencyTestFailures && data.latencyTestFailures.length > 0) {
    networkRows.push(
      kvRow('Latency Test Failures', String(data.latencyTestFailures.length)),
    );
  }
  if (data.worldClockOffsets && data.worldClockOffsets.length > 0) {
    const worst = Math.max(
      ...data.worldClockOffsets.map((o) => Math.abs(o.offsetMs)),
    );
    networkRows.push(
      kvRow(
        'Clock Offset Updates',
        `${data.worldClockOffsets.length} · worst ${worst}ms`,
      ),
    );
  }
  if (networkRows.length > 0) {
    sections.push(
      `<section class="card"><h2>Network</h2><div class="kv-grid">${networkRows.join('\n')}</div></section>`,
    );
  }

  if (data.devices && data.devices.length > 0) {
    sections.push(
      `<section class="card"><h2>Devices</h2>${devicesTable(data.devices)}</section>`,
    );
  }

  const deviceExtraBlocks: string[] = [];
  if (data.zpDevices && data.zpDevices.length > 0) {
    deviceExtraBlocks.push(
      `<h3>Wi-Fi / ethernet (ZP over IP)</h3>${zpDevicesTable(data.zpDevices)}`,
    );
  }
  if (data.antDevices && data.antDevices.length > 0) {
    deviceExtraBlocks.push(
      `<h3>ANT+ channels</h3>${antDevicesTable(data.antDevices, data.antRxFails)}`,
    );
  }
  if (data.deviceEvents) {
    const eventRows: string[] = [];
    const push = (label: string, value: number): void => {
      if (value > 0) eventRows.push(kvRow(label, String(value)));
    };
    push('FE-C transfer failures', data.deviceEvents.fetTransferFails);
    push('ANT+ re-pair events', data.deviceEvents.antDisconnects);
    push('FTMS resends', data.deviceEvents.ftmsResends);
    push('FTMS trainer resets', data.deviceEvents.ftmsTrainerResets);
    push('UCS disconnects', data.deviceEvents.ucsDisconnects);
    push('Unpair-all events', data.deviceEvents.unpairAll);
    push('Companion app connections', data.deviceEvents.companionAppAttempts);
    if (eventRows.length > 0) {
      deviceExtraBlocks.push(
        `<h3>Trainer / controller events</h3><div class="kv-grid">${eventRows.join('\n')}</div>`,
      );
    }
  }
  if (deviceExtraBlocks.length > 0) {
    sections.push(
      `<section class="card"><h2>Device Details</h2>${deviceExtraBlocks.join('\n')}</section>`,
    );
  }

  if (data.worlds && data.worlds.length > 0) {
    sections.push(
      `<section class="card"><h2>Worlds &amp; Routes</h2>${worldsSection(data.worlds)}</section>`,
    );
  }

  if (data.fps && data.fps.length > 0) {
    sections.push(
      `<section class="card"><h2>FPS Analysis</h2>${fpsSections(data.fps)}</section>`,
    );
  }

  if (data.diagnosis) {
    sections.push(
      `<section class="card"><h2>Diagnostics</h2>${diagnosticsSection(data.diagnosis)}</section>`,
    );
  }

  return assembleReportDocument(
    `Zwift Session Report — ${data.logFileName}`,
    '🚴 Zwift Session Report',
    `${escapeHtml(data.logFileName)} · generated ${escapeHtml(data.generatedAt)}`,
    sections,
    data.version,
  );
}

// ---------------------------------------------------------------------------
// Multi-log comparison report
// ---------------------------------------------------------------------------

export type ComparisonReportData = {
  logDirName: string;
  version: string;
  generatedAt: string;
  sessions: ComparisonSession[];
};

// Comparison-only styles, layered on top of REPORT_CSS.
const COMPARISON_CSS = `.card table{display:block;overflow-x:auto}
.delta{font-variant-numeric:tabular-nums}
.delta.pos{color:#0aac23}
.delta.neg{color:#dc3c3d}
.score-cell{display:flex;align-items:center;gap:8px}
.score-num{font-weight:700}
details.session-chart{background:#0d1117;border:1px solid #30363d;border-radius:8px;padding:10px 14px;margin-bottom:10px}
details.session-chart summary{cursor:pointer;font-size:14px}
details.session-chart[open] .chart-wrap{margin-top:14px}`;

function muted(value: string): string {
  return `<span class="muted">${escapeHtml(value)}</span>`;
}

/**
 * Delta cell content for config changes: ▲/▼ arrow + sign so direction never
 * rides on color alone (status colors are reserved for state, never identity).
 */
function deltaContent(value: number | undefined, decimals: number): string {
  if (value === undefined) return '<span class="muted">—</span>';
  if (value === 0) return '<span class="delta">±0</span>';
  const positive = value > 0;
  const arrow = positive ? '▲' : '▼';
  const sign = positive ? '+' : '-';
  const digits = Math.abs(value).toFixed(decimals);
  return `<span class="delta ${positive ? 'pos' : 'neg'}">${arrow} ${sign}${digits}</span>`;
}

function scoreCell(session: ComparisonSession): string {
  if (session.score === undefined || session.grade === undefined) {
    return muted('—');
  }
  const { label, severity } = GRADE_META[session.grade];
  return `<span class="score-cell"><span class="score-num">${session.score}</span><span class="score-grade ${severity}" title="${label}">${session.grade}</span></span>`;
}

function sessionSummaryTable(sessions: ComparisonSession[]): string {
  const rows = sessions
    .map((session) => {
      const date = parseLogTime(session.date) ?? session.date;
      const cells = [
        date ? escapeHtml(date) : '—',
        escapeHtml(session.logFileName),
        session.duration ? escapeHtml(session.duration) : '—',
        session.gpu ? escapeHtml(session.gpu) : '—',
        session.graphicsProfile ? escapeHtml(session.graphicsProfile) : '—',
        session.resolution ? escapeHtml(session.resolution) : '—',
        session.fps ? session.fps.avg.toFixed(1) : '—',
        session.fps ? session.fps.p1.toFixed(0) : '—',
        session.fps ? session.fps.p95.toFixed(0) : '—',
        session.fps ? String(session.fps.count) : '—',
        scoreCell(session),
      ];
      return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
    })
    .join('\n');
  return `<table><thead><tr><th>Date</th><th>Log</th><th>Duration</th><th>GPU</th><th>Profile</th><th>Resolution</th><th>Avg</th><th>P1</th><th>P95</th><th>Samples</th><th>Score</th></tr></thead><tbody>\n${rows}\n</tbody></table>`;
}

function configChangesTable(changes: ConfigChange[]): string {
  if (changes.length === 0) {
    return muted('No configuration changes detected across these sessions.');
  }
  const rows = changes
    .map((change) => {
      const date = parseLogTime(change.date) ?? change.date;
      const cells = [
        date ? escapeHtml(date) : '—',
        escapeHtml(change.logFileName),
        SETTING_LABELS[change.setting],
        change.from ? escapeHtml(change.from) : '—',
        change.to ? escapeHtml(change.to) : '—',
        deltaContent(change.deltaFps, 1),
        deltaContent(change.deltaScore, 0),
      ];
      return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
    })
    .join('\n');
  return `<table><thead><tr><th>Date</th><th>Log</th><th>Setting</th><th>From</th><th>To</th><th>Δ FPS</th><th>Δ Score</th></tr></thead><tbody>\n${rows}\n</tbody></table>`;
}

function settingsBreakdown(sessions: ComparisonSession[]): string {
  const blocks: string[] = [];
  for (const setting of COMPARED_SETTINGS) {
    const groups = groupBySetting(sessions, setting);
    if (groups.length < 2) continue;
    const rows = groups
      .map((group) => {
        const cells = [
          escapeHtml(group.value),
          String(group.sessionCount),
          group.avgFps !== undefined ? group.avgFps.toFixed(1) : '—',
          group.p95Fps !== undefined ? group.p95Fps.toFixed(1) : '—',
        ];
        return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
      })
      .join('\n');
    blocks.push(`<h3 class="world-name">${SETTING_LABELS[setting]}</h3>
<table><thead><tr><th>Value</th><th>Sessions</th><th>Avg FPS</th><th>P95 FPS</th></tr></thead><tbody>\n${rows}\n</tbody></table>`);
  }
  if (blocks.length === 0) {
    return muted(
      'Every session shares the same settings — nothing to compare.',
    );
  }
  return `<p class="sub">FPS columns are means across the sessions in each group.</p>\n${blocks.join('\n')}`;
}

function sessionCharts(sessions: ComparisonSession[]): string {
  const blocks: string[] = [];
  for (const session of sessions) {
    const samples = session.samples ?? [];
    if (samples.length === 0) continue;

    const chartSamples = downsampleSamples(samples, 720);
    const tooltipData = chartSamples
      .map((value, index) => `${index},${value.toFixed(1)}`)
      .join(' ');
    const date = parseLogTime(session.date) ?? session.date;
    const meta = session.fps
      ? ` — avg ${session.fps.avg.toFixed(1)} fps · ${session.fps.count} samples`
      : '';
    blocks.push(`<details class="session-chart">
<summary>${date ? `${escapeHtml(date)} · ` : ''}${escapeHtml(session.logFileName)}<span class="muted">${escapeHtml(meta)}</span></summary>
<div class="chart-wrap" data-fps="${tooltipData}" data-world="${escapeHtml(session.logFileName)}">
${fpsChartSvg(chartSamples, session.startTime, session.endTime)}
<div class="tooltip" hidden></div>
</div>
</details>`);
  }
  if (blocks.length === 0) {
    return muted('No FPS samples in any of these sessions.');
  }
  return blocks.join('\n');
}

export function generateComparisonReportHtml(
  data: ComparisonReportData,
): string {
  const sessions = sortSessions(data.sessions);
  const changes = detectConfigChanges(sessions);

  const sections = [
    `<section class="card"><h2>Session Summary</h2>${sessionSummaryTable(sessions)}</section>`,
    `<section class="card"><h2>Configuration Changes</h2>${configChangesTable(changes)}</section>`,
    `<section class="card"><h2>Settings vs Performance</h2>${settingsBreakdown(sessions)}</section>`,
    `<section class="card"><h2>Per-Session FPS</h2>${sessionCharts(sessions)}</section>`,
  ];

  const sessionCount = sessions.length;
  return assembleReportDocument(
    `Zwift Comparison Report — ${data.logDirName}`,
    '🚴 Zwift Comparison Report',
    `${sessionCount} session${sessionCount === 1 ? '' : 's'} in ${escapeHtml(data.logDirName)} · generated ${escapeHtml(data.generatedAt)}`,
    sections,
    data.version,
    COMPARISON_CSS,
  );
}
