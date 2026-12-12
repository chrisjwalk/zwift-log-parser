import * as fs from 'fs';
import * as path from 'path';
import {
  ZwiftLogParser,
  diagnoseSession,
  generateReportHtml,
} from '@zwift-log-parser/core';
import type { AppOptions } from './App.js';

// ---------------------------------------------------------------------------
// The --json / --report file outputs, shared with the interactive TUI's
// r (report) and j (JSON) keys so the two surfaces can never drift apart.
// ---------------------------------------------------------------------------

export function buildJsonOutput(
  logfile: string,
  options: Pick<AppOptions, 'fps' | 'routes' | 'metadata'>,
  parser: ZwiftLogParser = new ZwiftLogParser(),
): Record<string, unknown> {
  const rawContent = parser.readFile(logfile);
  const { metadata, fps: entries, routes } = parser.parseFile(logfile);
  const worlds = parser.parseWorlds(rawContent, routes);
  const devices = parser.parseDevices(rawContent);
  const zpDevices = parser.parseZpDevices(rawContent);
  const antDevices = parser.parseAntDevices(rawContent);
  const antRxFails = parser.parseAntRxFails(rawContent);
  const antRxFailRuns = parser.parseAntRxFailRuns(rawContent);
  const antFetTransferFails = parser.parseAntFetTransferFails(rawContent);
  const antDisconnects = parser.parseAntDisconnects(rawContent);
  const ftmsResends = parser.parseBleFtmsResends(rawContent);
  const ftmsTrainerResets = parser.parseBleFtmsTrainerResets(rawContent);
  const ucsDisconnects = parser.parseBleUcsDisconnects(rawContent);
  const bleUnpairAll = parser.parseBleUnpairAll(rawContent);
  const companionApp = parser.parseCompanionAppConnects(rawContent);
  const deviceStats = parser.parseDeviceConnectionStats(rawContent);
  const udpMetrics = parser.parseUdpMetrics(rawContent);
  const networkEvents = parser.parseNetworkEvents(rawContent);
  const worldClockOffsets = parser.parseWorldClockOffsets(rawContent);
  const latencyTestFailures = parser.parseLatencyTestFailures(rawContent);
  const networkStats = parser.parseNetworkStats(rawContent);
  const powerSensorPaired =
    devices.some((d) =>
      d.roles.some(
        (r) =>
          r.toLowerCase().includes('power') ||
          r.toLowerCase().includes('controllable'),
      ),
    ) ||
    antDevices.some((a) => (a.profile ?? '').toLowerCase().includes('power'));

  const deviceEvents = {
    fetTransferFails: antFetTransferFails.length,
    antDisconnects: antDisconnects.length,
    ftmsResends: ftmsResends.length,
    ftmsTrainerResets: ftmsTrainerResets.length,
    ucsDisconnects: ucsDisconnects.length,
    unpairAll: bleUnpairAll.length,
    companionAppAttempts: companionApp.attempts,
  };
  const hasDeviceEvents = Object.values(deviceEvents).some((n) => n > 0);

  // Wall-clock span of the session — the ANT+ failure-rate denominator
  // (FPS sample count would under-report it when frame logging pauses).
  const sessionSeconds =
    entries.length > 0
      ? parser.calculateDurationSeconds(
          entries[0].timestamp,
          entries[entries.length - 1].timestamp,
        )
      : 0;

  const processedRoutes = routes.map(
    ({ distanceCm: _dc, elevationCm: _ec, ...rest }) => ({
      ...rest,
      durationSeconds: parser.calculateDurationSeconds(
        rest.startTime,
        rest.endTime,
      ),
      duration: parser.calculateDuration(rest.startTime, rest.endTime),
    }),
  );

  const processedWorlds = worlds.map((world) => ({
    name: world.name,
    activities: world.activities.map(
      ({ distanceCm: _dc, elevationCm: _ec, ...rest }) => ({
        ...rest,
        durationSeconds: parser.calculateDurationSeconds(
          rest.startTime,
          rest.endTime,
        ),
        duration: parser.calculateDuration(rest.startTime, rest.endTime),
      }),
    ),
  }));

  const diagnosis = diagnoseSession({
    fps: parser.calculateFpsStats(entries.map((entry) => entry.fps)),
    metadata,
    networkStats,
    antRxFails,
    antRxFailRuns,
    sessionSeconds,
    antDisconnects: antDisconnects.length,
    antDisconnectTimes: antDisconnects
      .map((event) => event.time)
      .filter((time): time is string => time !== undefined),
    antFetTransferFails: antFetTransferFails.length,
    ftmsResends: ftmsResends.length,
    ftmsTrainerResets: ftmsTrainerResets.length,
    latencyTestFailures: latencyTestFailures.length,
    networkEvents,
    devices,
    deviceStats,
    udpMetrics,
    powerSensorPaired,
  });

  return {
    metadata: options.metadata ? metadata : undefined,
    devices: devices.length > 0 ? devices : undefined,
    zpDevices: zpDevices.length > 0 ? zpDevices : undefined,
    antDevices: antDevices.length > 0 ? antDevices : undefined,
    antRxFails: antRxFails.length > 0 ? antRxFails : undefined,
    deviceEvents: hasDeviceEvents ? deviceEvents : undefined,
    networkStats,
    networkEvents,
    worldClockOffsets:
      worldClockOffsets.length > 0 ? worldClockOffsets : undefined,
    latencyTestFailures:
      latencyTestFailures.length > 0 ? latencyTestFailures : undefined,
    routes: options.routes ? processedRoutes : undefined,
    worlds: options.routes ? processedWorlds : undefined,
    fps: options.fps
      ? { stats: parser.calculateFpsStats(entries.map((entry) => entry.fps)) }
      : undefined,
    diagnosis,
  };
}

export function defaultReportPath(logfile: string): string {
  return path.join(
    path.dirname(logfile),
    `${path.basename(logfile, path.extname(logfile))}-report.html`,
  );
}

export function defaultJsonPath(logfile: string): string {
  return path.join(
    path.dirname(logfile),
    `${path.basename(logfile, path.extname(logfile))}.json`,
  );
}

export function buildSingleReportHtml(
  logfile: string,
  version: string,
  parser: ZwiftLogParser = new ZwiftLogParser(),
): string {
  const rawContent = parser.readFile(logfile);
  const { metadata, fps: fpsEntries, routes } = parser.parseFile(logfile);
  const worlds = parser.parseWorlds(rawContent, routes);
  const devices = parser.parseDevices(rawContent);
  const zpDevices = parser.parseZpDevices(rawContent);
  const antDevices = parser.parseAntDevices(rawContent);
  const antRxFails = parser.parseAntRxFails(rawContent);
  const antRxFailRuns = parser.parseAntRxFailRuns(rawContent);
  const antFetTransferFails = parser.parseAntFetTransferFails(rawContent);
  const antDisconnects = parser.parseAntDisconnects(rawContent);
  const ftmsResends = parser.parseBleFtmsResends(rawContent);
  const ftmsTrainerResets = parser.parseBleFtmsTrainerResets(rawContent);
  const ucsDisconnects = parser.parseBleUcsDisconnects(rawContent);
  const bleUnpairAll = parser.parseBleUnpairAll(rawContent);
  const companionApp = parser.parseCompanionAppConnects(rawContent);
  const deviceStats = parser.parseDeviceConnectionStats(rawContent);
  const udpMetrics = parser.parseUdpMetrics(rawContent);
  const networkEvents = parser.parseNetworkEvents(rawContent);
  const worldClockOffsets = parser.parseWorldClockOffsets(rawContent);
  const latencyTestFailures = parser.parseLatencyTestFailures(rawContent);
  const networkStats = parser.parseNetworkStats(rawContent);
  const powerSensorPaired =
    devices.some((d) =>
      d.roles.some(
        (r) =>
          r.toLowerCase().includes('power') ||
          r.toLowerCase().includes('controllable'),
      ),
    ) ||
    antDevices.some((a) => (a.profile ?? '').toLowerCase().includes('power'));
  const fpsByWorld = parser.parseFpsPerWorld(rawContent);

  const reportWorlds = worlds.map((world) => ({
    name: world.name,
    activities: world.activities.map(
      ({ distanceCm: _dc, elevationCm: _ec, ...rest }) => ({
        ...rest,
        duration: parser.calculateDuration(rest.startTime, rest.endTime),
      }),
    ),
  }));

  const fps = [...fpsByWorld.entries()].map(([world, data]) => ({
    world,
    stats: parser.calculateFpsStats(data.fps),
    samples: data.fps,
    startTime: data.startTime,
    endTime: data.endTime,
    duration: parser.calculateDuration(data.startTime, data.endTime),
  }));

  const diagnosis = diagnoseSession({
    fps: parser.calculateFpsStats(fpsEntries.map((entry) => entry.fps)),
    metadata,
    networkStats,
    antRxFails,
    antRxFailRuns,
    sessionSeconds:
      fpsEntries.length > 0
        ? parser.calculateDurationSeconds(
            fpsEntries[0].timestamp,
            fpsEntries[fpsEntries.length - 1].timestamp,
          )
        : 0,
    antDisconnects: antDisconnects.length,
    antDisconnectTimes: antDisconnects
      .map((event) => event.time)
      .filter((time): time is string => time !== undefined),
    antFetTransferFails: antFetTransferFails.length,
    ftmsResends: ftmsResends.length,
    ftmsTrainerResets: ftmsTrainerResets.length,
    latencyTestFailures: latencyTestFailures.length,
    networkEvents,
    devices,
    deviceStats,
    udpMetrics,
    powerSensorPaired,
  });

  return generateReportHtml({
    logFileName: path.basename(logfile),
    version,
    generatedAt: new Date().toISOString(),
    metadata,
    devices,
    zpDevices: zpDevices.length > 0 ? zpDevices : undefined,
    antDevices: antDevices.length > 0 ? antDevices : undefined,
    antRxFails: antRxFails.length > 0 ? antRxFails : undefined,
    deviceEvents: {
      fetTransferFails: antFetTransferFails.length,
      antDisconnects: antDisconnects.length,
      ftmsResends: ftmsResends.length,
      ftmsTrainerResets: ftmsTrainerResets.length,
      ucsDisconnects: ucsDisconnects.length,
      unpairAll: bleUnpairAll.length,
      companionAppAttempts: companionApp.attempts,
    },
    networkStats,
    networkEvents,
    worldClockOffsets:
      worldClockOffsets.length > 0 ? worldClockOffsets : undefined,
    latencyTestFailures:
      latencyTestFailures.length > 0 ? latencyTestFailures : undefined,
    worlds: reportWorlds,
    fps,
    diagnosis,
  });
}

/** Writes the single-log HTML report; returns the path it was written to. */
export function writeSingleReport(
  logfile: string,
  reportPath: string | undefined,
  version: string,
  parser: ZwiftLogParser = new ZwiftLogParser(),
): string {
  const target = reportPath ?? defaultReportPath(logfile);
  fs.writeFileSync(target, buildSingleReportHtml(logfile, version, parser));
  return target;
}

export function writeJsonFile(json: unknown, outputPath: string): void {
  fs.writeFileSync(outputPath, JSON.stringify(json, null, 2));
}

/** OSC-8 hyperlink — clickable paths in modern terminals, Nx's pattern. */
export function terminalLink(text: string, url: string): string {
  return `\x1b]8;;${url}\x1b\\${text}\x1b]8;;\x1b\\`;
}

export function pathToFileUrl(filePath: string): string {
  return `file://${encodeURI(path.resolve(filePath))}`;
}
