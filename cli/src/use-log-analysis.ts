import { useMemo } from 'react';
import { ZwiftLogParser, diagnoseSession } from '@zwift-log-parser/core';
import type {
  Diagnosis,
  NetworkStats,
  PairedDevice,
  WorldSession,
} from '@zwift-log-parser/core';
import type { AppOptions } from './App.js';
import type { WorldFpsData } from './components/FpsPanel.js';

// ---------------------------------------------------------------------------
// One parse pass, shared by the static and interactive renderers. Memoized on
// logfile + options so a re-picked file re-parses in one hook call. The
// discriminated union guarantees error ⇔ no content, so callers never need
// a defensive null-content branch.
// ---------------------------------------------------------------------------

export type ParseResult = ReturnType<ZwiftLogParser['parseFile']>;

interface LogAnalysisBase {
  parser: ZwiftLogParser;
  worlds: WorldSession[];
  worldFpsMap: Map<string, WorldFpsData>;
  devices: PairedDevice[];
  /** Per-device BLE disconnect/reconnect counts (sensor flakiness). */
  deviceStats: ReturnType<ZwiftLogParser['parseDeviceConnectionStats']>;
  antRxFails: ReturnType<ZwiftLogParser['parseAntRxFails']>;
  /** ZP_OVER_IP (Wi-Fi/ethernet) device pairings. */
  zpDevices: ReturnType<ZwiftLogParser['parseZpDevices']>;
  /** ANT+ channels with their paired device names where known. */
  antDevices: ReturnType<ZwiftLogParser['parseAntDevices']>;
  antFetTransferFails: ReturnType<ZwiftLogParser['parseAntFetTransferFails']>;
  antDisconnects: ReturnType<ZwiftLogParser['parseAntDisconnects']>;
  ftmsResends: ReturnType<ZwiftLogParser['parseBleFtmsResends']>;
  ftmsTrainerResets: ReturnType<ZwiftLogParser['parseBleFtmsTrainerResets']>;
  ucsDisconnects: ReturnType<ZwiftLogParser['parseBleUcsDisconnects']>;
  bleUnpairAll: ReturnType<ZwiftLogParser['parseBleUnpairAll']>;
  companionApp: ReturnType<ZwiftLogParser['parseCompanionAppConnects']>;
  udpMetrics: ReturnType<ZwiftLogParser['parseUdpMetrics']>;
  networkEvents: ReturnType<ZwiftLogParser['parseNetworkEvents']>;
  worldClockOffsets: ReturnType<ZwiftLogParser['parseWorldClockOffsets']>;
  latencyTestFailures: ReturnType<ZwiftLogParser['parseLatencyTestFailures']>;
  launcherStats: ReturnType<ZwiftLogParser['parseLauncherLog']>;
  gameData: ReturnType<ZwiftLogParser['parseGameData']>;
  networkStats: NetworkStats | undefined;
}

export type LogAnalysis =
  | (LogAnalysisBase & {
      error: null;
      content: ParseResult;
      sessionDuration?: string;
      diagnosis?: Diagnosis;
      /** Samples dropped from scoring because they fall in frame-capped
       *  video worlds. */
      videoExcludedSamples: number;
      performanceFps: ReturnType<ZwiftLogParser['calculateFpsStats']>;
      performanceEntries: ReturnType<ZwiftLogParser['parseFPSLines']>;
    })
  | (LogAnalysisBase & {
      error: string;
      content: null;
    })
  | (LogAnalysisBase & {
      /** No log file selected yet — the dashboard shows placeholders. */
      error: null;
      content: null;
    });

// With a real logfile the content is always present when there is no error —
// the no-log variant only exists for the dashboard's placeholder mode.
export type LoadedOrErrorAnalysis =
  | (LogAnalysisBase & {
      error: null;
      content: ParseResult;
      sessionDuration?: string;
      diagnosis?: Diagnosis;
      /** Samples dropped from scoring because they fall in frame-capped
       *  video worlds. */
      videoExcludedSamples: number;
      performanceFps: ReturnType<ZwiftLogParser['calculateFpsStats']>;
      performanceEntries: ReturnType<ZwiftLogParser['parseFPSLines']>;
    })
  | (LogAnalysisBase & {
      error: string;
      content: null;
    });

export function useLogAnalysis(
  logfile: string,
  options: AppOptions,
  parserFactory?: () => ZwiftLogParser,
  revision?: number,
): LoadedOrErrorAnalysis;
export function useLogAnalysis(
  logfile: string | undefined,
  options: AppOptions,
  parserFactory?: () => ZwiftLogParser,
  revision?: number,
): LogAnalysis;
export function useLogAnalysis(
  logfile: string | undefined,
  options: AppOptions,
  parserFactory: () => ZwiftLogParser = () => new ZwiftLogParser(),
  revision = 0,
): LogAnalysis {
  return useMemo(() => {
    const parser = parserFactory();

    if (!logfile) {
      return {
        parser,
        error: null,
        content: null,
        worlds: [],
        worldFpsMap: new Map<string, WorldFpsData>(),
        devices: [],
        deviceStats: [],
        antRxFails: [],
        zpDevices: [],
        antDevices: [],
        antFetTransferFails: [],
        antDisconnects: [],
        ftmsResends: [],
        ftmsTrainerResets: [],
        ucsDisconnects: [],
        bleUnpairAll: [],
        companionApp: { attempts: 0 },
        udpMetrics: [],
        networkEvents: {
          udpConnectionAttempts: 0,
          ctSFailures: 0,
          curlErrors: 0,
          znetErrors: 0,
          tcpTimeouts: 0,
          connectionManagerDisconnects: [],
        },
        worldClockOffsets: [],
        latencyTestFailures: [],
        launcherStats: {
          isLauncherLog: false,
          updateChecks: 0,
        },
        gameData: { rideOnCount: 0 },
        networkStats: undefined,
      };
    }

    try {
      const content = parser.parseFile(logfile);
      const rawContent = parser.readFile(logfile);
      const worlds = parser.parseWorlds(rawContent, content.routes);
      const devices = parser.parseDevices(rawContent);
      const deviceStats = parser.parseDeviceConnectionStats(rawContent);
      const antRxFails = parser.parseAntRxFails(rawContent);
      const antRxFailRuns = parser.parseAntRxFailRuns(rawContent);
      const zpDevices = parser.parseZpDevices(rawContent);
      const antDevices = parser.parseAntDevices(rawContent);
      const antFetTransferFails = parser.parseAntFetTransferFails(rawContent);
      const antDisconnects = parser.parseAntDisconnects(rawContent);
      const ftmsResends = parser.parseBleFtmsResends(rawContent);
      const ftmsTrainerResets = parser.parseBleFtmsTrainerResets(rawContent);
      const ucsDisconnects = parser.parseBleUcsDisconnects(rawContent);
      const bleUnpairAll = parser.parseBleUnpairAll(rawContent);
      const companionApp = parser.parseCompanionAppConnects(rawContent);
      const udpMetrics = parser.parseUdpMetrics(rawContent);
      const networkEvents = parser.parseNetworkEvents(rawContent);
      const worldClockOffsets = parser.parseWorldClockOffsets(rawContent);
      const latencyTestFailures = parser.parseLatencyTestFailures(rawContent);
      const launcherStats = parser.parseLauncherLog(rawContent);
      const gameData = parser.parseGameData(rawContent);
      const networkStats = parser.parseNetworkStats(rawContent);
      const worldFpsMap = options.fps
        ? parser.parseFpsPerWorld(rawContent)
        : new Map<string, WorldFpsData>();

      const { fps: entries } = content;
      const sessionDuration =
        entries.length > 0
          ? parser.calculateDuration(
              entries[0].timestamp,
              entries[entries.length - 1].timestamp,
            )
          : undefined;
      // Wall-clock span of the session — the ANT+ failure-rate denominator.
      // The FPS sample count would under-report it whenever frame logging
      // pauses (menus, loading screens).
      const sessionSeconds =
        entries.length > 0
          ? parser.calculateDurationSeconds(
              entries[0].timestamp,
              entries[entries.length - 1].timestamp,
            )
          : 0;

      // Video worlds are Zwift's frame-capped cooldown segments (~62 fps on
      // purpose) — their samples would poison the overall score and stutter
      // warnings, so performance stats exclude them.
      const videoWorlds = [...worldFpsMap.entries()]
        .filter(([worldName]) => worldName.toLowerCase().includes('video'))
        .map(([worldName, data]) => ({ worldName, ...data }));
      const inVideoRange = (timestamp: string): boolean =>
        videoWorlds.some((world) => {
          const t = parser.timeToSeconds(timestamp);
          return (
            t >= parser.timeToSeconds(world.startTime ?? timestamp) &&
            t <= parser.timeToSeconds(world.endTime ?? timestamp)
          );
        });
      const performanceEntries =
        videoWorlds.length > 0
          ? entries.filter((entry) => !inVideoRange(entry.timestamp))
          : entries;
      const videoExcludedSamples = entries.length - performanceEntries.length;

      const diagnosis =
        performanceEntries.length > 0
          ? diagnoseSession({
              fps: parser.calculateFpsStats(
                performanceEntries.map((entry) => entry.fps),
              ),
              metadata: content.metadata,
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
              devices,
              deviceStats,
              udpMetrics,
              powerSensorPaired:
                devices.some((d) =>
                  d.roles.some(
                    (r) =>
                      r.toLowerCase().includes('power') ||
                      r.toLowerCase().includes('controllable'),
                  ),
                ) ||
                antDevices.some((a) =>
                  (a.profile ?? '').toLowerCase().includes('power'),
                ),
              ftmsTrainerResets: ftmsTrainerResets.length,
              latencyTestFailures: latencyTestFailures.length,
              networkEvents,
            })
          : undefined;

      return {
        parser,
        error: null,
        content,
        worlds,
        worldFpsMap,
        devices,
        deviceStats,
        antRxFails,
        zpDevices,
        antDevices,
        antFetTransferFails,
        antDisconnects,
        ftmsResends,
        ftmsTrainerResets,
        ucsDisconnects,
        bleUnpairAll,
        companionApp,
        udpMetrics,
        networkEvents,
        worldClockOffsets,
        latencyTestFailures,
        launcherStats,
        gameData,
        networkStats,
        sessionDuration,
        diagnosis,
        videoExcludedSamples,
        performanceFps: parser.calculateFpsStats(
          performanceEntries.map((entry) => entry.fps),
        ),
        performanceEntries,
      };
    } catch (error) {
      return {
        parser,
        error: error instanceof Error ? error.message : String(error),
        content: null,
        worlds: [],
        worldFpsMap: new Map<string, WorldFpsData>(),
        devices: [],
        deviceStats: [],
        antRxFails: [],
        zpDevices: [],
        antDevices: [],
        antFetTransferFails: [],
        antDisconnects: [],
        ftmsResends: [],
        ftmsTrainerResets: [],
        ucsDisconnects: [],
        bleUnpairAll: [],
        companionApp: { attempts: 0 },
        udpMetrics: [],
        networkEvents: {
          udpConnectionAttempts: 0,
          ctSFailures: 0,
          curlErrors: 0,
          znetErrors: 0,
          tcpTimeouts: 0,
          connectionManagerDisconnects: [],
        },
        worldClockOffsets: [],
        latencyTestFailures: [],
        launcherStats: {
          isLauncherLog: false,
          updateChecks: 0,
        },
        gameData: { rideOnCount: 0 },
        networkStats: undefined,
      };
    }
  }, [logfile, options, parserFactory, revision]);
}
