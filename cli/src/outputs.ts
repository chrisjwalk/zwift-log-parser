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
  const networkStats = parser.parseNetworkStats(rawContent);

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
  });

  return {
    metadata: options.metadata ? metadata : undefined,
    devices: devices.length > 0 ? devices : undefined,
    networkStats,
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
  const networkStats = parser.parseNetworkStats(rawContent);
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
  });

  return generateReportHtml({
    logFileName: path.basename(logfile),
    version,
    generatedAt: new Date().toISOString(),
    metadata,
    devices,
    networkStats,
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
