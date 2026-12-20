import * as fs from 'fs';
import { parseGameData } from './game-data';
import {
  parseAntDevices,
  parseAntDisconnects,
  parseAntFetTransferFails,
  parseBleFtmsResends,
  parseBleFtmsTrainerResets,
  parseBleUcsDisconnects,
  parseBleUnpairAll,
  parseCompanionAppConnects,
  parseZpDevices,
} from './device-pairings';
import {
  parseLatencyTestFailures,
  parseNetworkEvents,
  parseWorldClockOffsets,
} from './network-events';
import { worldNameById } from './worlds';

// A "Setting Route:" change that lasted less than this was not ridden —
// Zwift logs the next ride's route in the last second before a world loads,
// and can set the route more than once in the first seconds of a ride.
const MIN_ROUTE_SECONDS = 10;

// A BLE disconnect within this many seconds after an UnpairAllPairedDevices
// event is the rider unpairing their devices, not a fault.
const DELIBERATE_UNPAIR_WINDOW_SECONDS = 5 * 60;

export type FPSEntry = {
  timestamp: string;
  fps: number;
  value1: number;
  value2: number;
  value3: number;
};

export type FpsStats = {
  avg: number;
  min: number;
  max: number;
  p1: number;
  p95: number;
  count: number;
  /** Population standard deviation — how much the frame rate varies. */
  stdev: number;
};

export type PairedDevice = {
  name: string;
  roles: string[];
};

export type NetworkStats = {
  tcpDisconnects: number;
  udpTimeouts: number;
};

export type LogMetadata = {
  logTime?: string;
  gameVersion?: string;
  device?: string;
  launcherVersion?: string;
  config?: string;
  gpu?: string;
  gpuDriver?: string;
  cpu?: string;
  ram?: string;
  resolution?: string;
  shadowResolution?: string;
  graphicsProfile?: string;
  /** In-game video capture was enabled — frame rate is capped while
   *  recording, so FPS samples are not representative of normal play. */
  videoCapture?: boolean;
};

export type RouteSession = {
  name: string;
  world?: string;
  startTime?: string;
  endTime?: string;
  distanceCm?: number;
  elevationCm?: number;
};

export type WorldSession = {
  name: string;
  activities: RouteSession[];
};

export class ZwiftLogParser {
  parseMetadata(content: string): LogMetadata {
    const metadata: LogMetadata = {};

    // Extract Log Time
    const logTimeMatch = content.match(/\[[\d:]+\] Log Time: ([\d:]+ [\d-]+)/);
    if (logTimeMatch) {
      metadata.logTime = logTimeMatch[1];
    }

    // Extract Game Version
    const gameVersionMatch = content.match(/\[[\d:]+\] Game Version: ([^\n]+)/);
    if (gameVersionMatch) {
      metadata.gameVersion = gameVersionMatch[1].trim();
    }

    // Extract Config
    const configMatch = content.match(/\[[\d:]+\] Config:\s+([^\n]+)/);
    if (configMatch) {
      metadata.config = configMatch[1].trim();
    }

    // Extract Device
    const deviceMatch = content.match(/\[[\d:]+\] Device:\s+([^\n]+)/);
    if (deviceMatch) {
      metadata.device = deviceMatch[1].trim();
    }

    // Extract Launcher Version
    const launcherMatch = content.match(
      /\[[\d:]+\] Launcher Version\s*:\s*([^\n]+)/,
    );
    if (launcherMatch) {
      metadata.launcherVersion = launcherMatch[1].trim();
    }

    // Extract GPU info — strip API descriptor suffix (e.g. "/PCIe/SSE2")
    const gpuMatch = content.match(/Graphics Renderer: ([^\n]+)/);
    if (gpuMatch) {
      metadata.gpu = gpuMatch[1].trim().split('/')[0].trim();
    }

    // Extract GPU Driver version
    const driverMatch = content.match(/GL_version = ([^\n]+)/);
    if (driverMatch) {
      metadata.gpuDriver = driverMatch[1].trim();
    }

    // Extract CPU — strip marketing prefix (e.g. "12th Gen Intel(R) Core(TM) " → "Core i5-12600KF")
    const cpuMatch = content.match(/CPU: ([^\n]+)/);
    if (cpuMatch) {
      let cpu = cpuMatch[1].trim();
      cpu = cpu.replace(/\((?:R|TM)\)/gi, ''); // remove (R) and (TM)
      cpu = cpu.replace(/\s+/g, ' ').trim(); // normalize whitespace
      cpu = cpu.replace(/^\d+\w+\s+Gen\s+/i, ''); // remove "12th Gen "
      cpu = cpu.replace(/^(Intel|AMD)\s+/i, ''); // remove vendor name
      metadata.cpu = cpu.trim();
    }

    // Extract RAM
    const ramMatch = content.match(/RAM: ([^\n]+)/);
    if (ramMatch) {
      metadata.ram = ramMatch[1].trim();
    }

    // Extract Resolution
    const resolutionMatch = content.match(
      /Changed resolution to (\d+) x (\d+)/,
    );
    if (resolutionMatch) {
      metadata.resolution = `${resolutionMatch[1]}x${resolutionMatch[2]}`;
    }

    // Extract Shadow Resolution
    const shadowResMatch = content.match(
      /Changed shadow resolution to (\d+) x (\d+)/,
    );
    if (shadowResMatch) {
      metadata.shadowResolution = `${shadowResMatch[1]}x${shadowResMatch[2]}`;
    }

    // Extract Graphics Profile
    const profileMatch = content.match(/Using (\w+) graphics profile/);
    if (profileMatch) {
      metadata.graphicsProfile = profileMatch[1].trim();
    }

    // Video capture — the "VIDEO_CAPTURE : (enabled)" session line. Pure
    // string scanning; the parenthesized value is required, so the routine
    // "Video Capture Feature Flag:" lines that every log carries do not
    // count as recording.
    const videoLine = content
      .split('\n')
      .find((line) => line.toLowerCase().includes('(enabled)'));
    if (videoLine && videoLine.toLowerCase().includes('video_capture')) {
      metadata.videoCapture = true;
    }

    return metadata;
  }

  parseFPSLines(content: string): FPSEntry[] {
    const entries: FPSEntry[] = [];
    const fpsRegex =
      /^\[(\d{2}:\d{2}:\d{2})\] FPS ([\d.]+), (-?\d+), (-?\d+), (-?\d+)/gm;

    let match;
    while ((match = fpsRegex.exec(content)) !== null) {
      entries.push({
        timestamp: match[1],
        fps: parseFloat(match[2]),
        value1: parseInt(match[3], 10),
        value2: parseInt(match[4], 10),
        value3: parseInt(match[5], 10),
      });
    }

    return entries;
  }

  parseFile(filePath: string): {
    metadata: LogMetadata;
    fps: FPSEntry[];
    routes: RouteSession[];
  } {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      return {
        metadata: this.parseMetadata(content),
        fps: this.parseFPSLines(content),
        routes: this.parseRouteSessions(content),
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to read file: ${error.message}`);
      }
      throw error;
    }
  }

  readFile(filePath: string): string {
    return fs.readFileSync(filePath, 'utf-8');
  }

  downsampleData(data: number[], targetWidth: number): number[] {
    if (data.length <= targetWidth) {
      return data;
    }

    const bucketSize = Math.ceil(data.length / targetWidth);
    const downsampled: number[] = [];

    for (let i = 0; i < data.length; i += bucketSize) {
      const bucket = data.slice(i, i + bucketSize);
      const avg = bucket.reduce((a, b) => a + b, 0) / bucket.length;
      downsampled.push(avg);
    }

    return downsampled;
  }

  // ... keep remaining methods (parseRouteSessions, calculateDurationSeconds, formatDistance, formatElevation, calculateDuration, timeToSeconds, isTimeInRange, calculateFpsStats, parseWorlds)

  parseRouteSessions(content: string): RouteSession[] {
    // First, build a map of world IDs to world names
    const worldIdMap = new Map<number, string>();

    // Find all world load events and corresponding SaveActivity world names
    const worldLoadRegex =
      /GameLoadLevel: Creating New Activity \{worldId: (\d+)\}/g;
    const saveActivityWorldRegex =
      /SaveActivity calling [^ {\n]+ with \{name: Zwift - ([^,\n]+)/g;

    const worldLoads: Array<{ index: number; worldId: number }> = [];
    let match;
    while ((match = worldLoadRegex.exec(content)) !== null) {
      worldLoads.push({ index: match.index, worldId: parseInt(match[1], 10) });
    }

    // For each world load, find the next SaveActivity to get the world name
    const saveActivities: Array<{ index: number; worldName: string }> = [];
    while ((match = saveActivityWorldRegex.exec(content)) !== null) {
      saveActivities.push({ index: match.index, worldName: match[1].trim() });
    }

    // Map world IDs to names by finding the closest SaveActivity after each
    // world load; world IDs the correlation misses fall back to the static
    // world table.
    for (const worldLoad of worldLoads) {
      const nextSaveActivity = saveActivities.find(
        (sa) => sa.index > worldLoad.index,
      );
      if (nextSaveActivity) {
        // Extract just the world name (last part after " in ")
        const inIdx = nextSaveActivity.worldName.lastIndexOf(' in ');
        const worldName =
          inIdx >= 0
            ? nextSaveActivity.worldName.slice(inIdx + 4).trim()
            : nextSaveActivity.worldName;
        worldIdMap.set(worldLoad.worldId, worldName);
      }
      if (!worldIdMap.has(worldLoad.worldId)) {
        const staticName = worldNameById(worldLoad.worldId);
        if (staticName) worldIdMap.set(worldLoad.worldId, staticName);
      }
    }

    // Track which world is active at each point by parsing world loads in order
    let currentWorldId = 0;
    const worldIdChanges: Array<{ index: number; worldId: number }> = [];
    worldLoadRegex.lastIndex = 0;
    while ((match = worldLoadRegex.exec(content)) !== null) {
      currentWorldId = parseInt(match[1], 10);
      worldIdChanges.push({ index: match.index, worldId: currentWorldId });
    }

    // Helper to find which world is active at a given index. Before the
    // first world load (the activity start line can precede it by a second),
    // fall back to the first loaded world.
    const getWorldAtIndex = (index: number): string => {
      for (let i = worldIdChanges.length - 1; i >= 0; i--) {
        if (worldIdChanges[i].index <= index) {
          return worldIdMap.get(worldIdChanges[i].worldId) || 'Unknown';
        }
      }
      if (worldIdChanges.length > 0) {
        return worldIdMap.get(worldIdChanges[0].worldId) || 'Unknown';
      }
      return 'Unknown';
    };

    // Find activity sessions using event starts and event finishes. Zwift
    // writes both "Starting Ride." and "Starting Free Ride." for the same
    // ride start — dedupe same-second pairs so one ride is one session.
    const activityRegex =
      /^\[([\d:]+)\][^\n]*Starting (?:Group Event|Free Ride|Ride)\.[^\n]*/gm;
    const activities: Array<{ time: string; index: number; endTime?: string }> =
      [];

    while ((match = activityRegex.exec(content)) !== null) {
      const previous = activities[activities.length - 1];
      if (previous && previous.time === match[1]) continue;
      activities.push({ time: match[1], index: match.index });
    }

    // Find event finish times for group events
    const eventFinishRegex = /^\[([\d:]+)\][^\n]*EVENT FINISHED/gm;
    const eventFinishes: Array<{ time: string; index: number }> = [];
    while ((match = eventFinishRegex.exec(content)) !== null) {
      eventFinishes.push({ time: match[1], index: match.index });
    }

    // Extract route names for each activity session
    const sessions: RouteSession[] = [];
    let previousSectionLastRoute: string | undefined;

    for (let i = 0; i < activities.length; i++) {
      const actStart = activities[i].index;
      const actEnd =
        i + 1 < activities.length ? activities[i + 1].index : content.length;
      const activitySection = content.substring(actStart, actEnd);

      // Check if this is a group event
      const isGroupEvent = activitySection.includes('Starting Group Event');

      // Find the end time
      let endTime: string | undefined;
      if (isGroupEvent) {
        // For group events, use the event finish time if available
        const eventFinish = eventFinishes.find((ef, idx) => {
          // Check if this finish comes after the activity start
          return (
            ef.index > actStart &&
            (idx === eventFinishes.length - 1 ||
              eventFinishes[idx + 1].index > actEnd)
          );
        });
        if (eventFinish) {
          endTime = eventFinish.time;
        } else if (i + 1 < activities.length) {
          // Use the timestamp from the next activity
          endTime = activities[i + 1].time;
        }
      } else {
        // For free rides, use next activity start or last FPS entry
        if (i + 1 < activities.length) {
          // Use the timestamp from the next activity
          endTime = activities[i + 1].time;
        } else {
          // Use last FPS entry for the last activity
          const lastFpsMatch = content.match(/\[([\d:]+)\] FPS [\d.]+/gm);
          if (lastFpsMatch) {
            const lastTime =
              lastFpsMatch[lastFpsMatch.length - 1].match(/\[([\d:]+)\]/);
            if (lastTime) {
              endTime = lastTime[1];
            }
          }
        }
      }

      // Route changes in this section, without consecutive repeats of the
      // same route. Zwift logs the NEXT ride's route in the last second
      // before a world loads, so a change that never lasts is not a ridden
      // route.
      const routeChanges: Array<{ time: string; name: string }> = [];
      for (const line of activitySection.split('\n')) {
        const markerAt = line.indexOf('Setting Route:');
        if (markerAt === -1) continue;
        const name = line.slice(markerAt + 'Setting Route:'.length).trim();
        if (!name) continue;
        let time = '';
        if (line[0] === '[') {
          const timeEnd = line.indexOf(']', 1);
          if (timeEnd > 0) time = line.slice(1, timeEnd);
        }
        const prev = routeChanges[routeChanges.length - 1];
        if (prev && prev.name === name) continue;
        routeChanges.push({ time, name });
      }

      // Keep the routes that actually lasted — a route set for less than
      // MIN_ROUTE_SECONDS is the next ride's route or a first-second re-set,
      // not this activity's.
      const keptRoutes: string[] = [];
      for (let r = 0; r < routeChanges.length; r++) {
        const change = routeChanges[r];
        const until = routeChanges[r + 1]?.time ?? endTime;
        if (!change.time || !until) {
          // No timestamps to measure against — assume it lasted.
          keptRoutes.push(change.name);
          continue;
        }
        const duration = this.calculateDurationSeconds(change.time, until);
        if (duration >= MIN_ROUTE_SECONDS) keptRoutes.push(change.name);
      }

      // The activity's route is the last one that lasted. Older logs set the
      // route once, before the world loads, so an activity that sets none
      // falls back to the previous activity's last route.
      let routeName: string;
      if (keptRoutes.length > 0) {
        routeName = keptRoutes[keptRoutes.length - 1];
      } else if (previousSectionLastRoute) {
        routeName = previousSectionLastRoute;
      } else {
        const eventNameMatch = activitySection.match(
          /Player received a paddock slot.*?"([^"]+)" group event/,
        );
        routeName = eventNameMatch ? eventNameMatch[1].trim() : 'Unknown';
      }
      const lastChange = routeChanges[routeChanges.length - 1];
      if (lastChange) previousSectionLastRoute = lastChange.name;

      // Find the LAST route stats in this activity section
      const allStatsMatches = Array.from(
        activitySection.matchAll(
          /Route stats: ([\d.]+)cm long with [\d.]+cm leadin and ([\d.]+)cm ascent/g,
        ),
      );

      const session: RouteSession = {
        name: routeName,
        world: getWorldAtIndex(actStart),
        startTime: activities[i].time,
        endTime,
      };

      if (allStatsMatches.length > 0) {
        // Use the last stats found in this activity
        const lastStatsMatch = allStatsMatches[allStatsMatches.length - 1];
        session.distanceCm = parseFloat(lastStatsMatch[1]);
        session.elevationCm = parseFloat(lastStatsMatch[2]);
      }

      sessions.push(session);
    }

    // Filter out sessions with zero duration or very short durations (less than 1 minute)
    // But keep all sessions for now - we'll filter based on data availability later
    const filteredSessions = sessions;

    return filteredSessions;
  }

  calculateDurationSeconds(
    startTime: string | undefined,
    endTime: string | undefined,
  ): number {
    if (!startTime || !endTime) return 0;

    const [startHour, startMin, startSec] = startTime.split(':').map(Number);
    const [endHour, endMin, endSec] = endTime.split(':').map(Number);

    const startTotalSecs = startHour * 3600 + startMin * 60 + startSec;
    const endTotalSecs = endHour * 3600 + endMin * 60 + endSec;

    let durationSecs = endTotalSecs - startTotalSecs;
    if (durationSecs < 0) {
      durationSecs += 24 * 3600; // Handle day boundary
    }
    return durationSecs;
  }

  formatDistance(cm: number): string {
    const meters = cm / 100;
    const km = meters / 1000;
    if (km >= 1) {
      return `${km.toFixed(2)} km`;
    }
    return `${meters.toFixed(0)} m`;
  }

  formatElevation(cm: number): string {
    const meters = cm / 100;
    return `${meters.toFixed(0)} m`;
  }

  calculateDuration(
    startTime: string | undefined,
    endTime: string | undefined,
  ): string {
    if (!startTime || !endTime) return 'unknown';

    const [startHour, startMin, startSec] = startTime.split(':').map(Number);
    const [endHour, endMin, endSec] = endTime.split(':').map(Number);

    const startTotalSecs = startHour * 3600 + startMin * 60 + startSec;
    const endTotalSecs = endHour * 3600 + endMin * 60 + endSec;

    let diffSecs = endTotalSecs - startTotalSecs;
    if (diffSecs < 0) {
      // Handle day boundary
      diffSecs += 24 * 3600;
    }

    const hours = Math.floor(diffSecs / 3600);
    const minutes = Math.floor((diffSecs % 3600) / 60);
    const seconds = diffSecs % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m ${seconds}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }
    return `${seconds}s`;
  }

  timeToSeconds(timeStr: string): number {
    const [hour, min, sec] = timeStr.split(':').map(Number);
    return hour * 3600 + min * 60 + sec;
  }

  isTimeInRange(
    timestamp: string,
    startTime: string | undefined,
    endTime: string | undefined,
  ): boolean {
    if (!startTime || !endTime) return false;

    const tsSeconds = this.timeToSeconds(timestamp);
    const startSeconds = this.timeToSeconds(startTime);
    const endSeconds = this.timeToSeconds(endTime);

    // Handle day boundary - if start > end, activity spans midnight
    if (startSeconds > endSeconds) {
      return tsSeconds >= startSeconds || tsSeconds <= endSeconds;
    }
    return tsSeconds >= startSeconds && tsSeconds <= endSeconds;
  }

  calculateFpsStats(fpsValues: number[]): FpsStats {
    if (fpsValues.length === 0) {
      return {
        avg: 0,
        min: 0,
        max: 0,
        p1: 0,
        p95: 0,
        count: 0,
        stdev: 0,
      };
    }
    const sorted = [...fpsValues].sort((a, b) => a - b);
    const percentile = (p: number) => {
      const idx = Math.max(0, Math.ceil((sorted.length * p) / 100) - 1);
      return sorted[idx];
    };
    const avg = fpsValues.reduce((a, b) => a + b, 0) / fpsValues.length;
    const variance =
      fpsValues.reduce((sum, value) => sum + (value - avg) ** 2, 0) /
      fpsValues.length;
    return {
      avg,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      p1: percentile(1),
      p95: percentile(95),
      count: fpsValues.length,
      stdev: Math.sqrt(variance),
    };
  }

  /**
   * Groups FPS entries by world name. Returns a map of world name → FPS data.
   * Uses the same world-name extraction as parseWorlds so the keys are consistent.
   */
  parseFpsPerWorld(
    content: string,
  ): Map<string, { fps: number[]; startTime: string; endTime: string }> {
    // Build worldId → world name map (same logic as parseRouteSessions)
    const worldIdMap = new Map<number, string>();
    const worldLoadRegex =
      /GameLoadLevel: Creating New Activity \{worldId: (\d+)\}/g;
    const saveActivityRegex =
      /SaveActivity calling [^ {\n]+ with \{name: Zwift - ([^,\n]+)/g;

    const worldLoads: Array<{ index: number; worldId: number }> = [];
    let match;
    while ((match = worldLoadRegex.exec(content)) !== null) {
      worldLoads.push({ index: match.index, worldId: parseInt(match[1], 10) });
    }

    const saveActivities: Array<{ index: number; worldName: string }> = [];
    while ((match = saveActivityRegex.exec(content)) !== null) {
      saveActivities.push({ index: match.index, worldName: match[1].trim() });
    }

    for (const worldLoad of worldLoads) {
      const next = saveActivities.find((sa) => sa.index > worldLoad.index);
      if (next) {
        const inIdx = next.worldName.lastIndexOf(' in ');
        worldIdMap.set(
          worldLoad.worldId,
          inIdx >= 0 ? next.worldName.slice(inIdx + 4).trim() : next.worldName,
        );
      }
      if (!worldIdMap.has(worldLoad.worldId)) {
        const staticName = worldNameById(worldLoad.worldId);
        if (staticName) worldIdMap.set(worldLoad.worldId, staticName);
      }
    }

    // Track worldId changes in file order
    const worldIdChanges: Array<{ index: number; worldId: number }> = [];
    worldLoadRegex.lastIndex = 0;
    while ((match = worldLoadRegex.exec(content)) !== null) {
      worldIdChanges.push({
        index: match.index,
        worldId: parseInt(match[1], 10),
      });
    }

    // Find which world is active at a given character index
    const getWorldAtIndex = (index: number): string | undefined => {
      for (let i = worldIdChanges.length - 1; i >= 0; i--) {
        if (worldIdChanges[i].index <= index) {
          return worldIdMap.get(worldIdChanges[i].worldId);
        }
      }
      // Before first world load — fall back to first known world if any
      if (worldIdChanges.length > 0) {
        return worldIdMap.get(worldIdChanges[0].worldId);
      }
      return undefined;
    };

    const result = new Map<
      string,
      { fps: number[]; startTime: string; endTime: string }
    >();
    const fpsRegex = /\[([\d:.]+)\] FPS ([\d.]+)/g;
    while ((match = fpsRegex.exec(content)) !== null) {
      const worldName = getWorldAtIndex(match.index);
      if (!worldName) continue;

      const fps = parseFloat(match[2]);
      const timestamp = match[1];
      if (!result.has(worldName)) {
        result.set(worldName, {
          fps: [],
          startTime: timestamp,
          endTime: timestamp,
        });
      }
      const entry = result.get(worldName);
      if (entry) {
        entry.fps.push(fps);
        entry.endTime = timestamp;
      }
    }

    return result;
  }

  parseWorlds(content: string, routes: RouteSession[]): WorldSession[] {
    // Find all SaveActivity messages - these contain the complete activity info
    const saveActivityRegex =
      /SaveActivity calling [^ {\n]+ with \{name: Zwift - ([^\n,]+)/g;
    const worldActivities = new Map<
      string,
      { activityNames: string[]; firstIndex: number }
    >();
    const worldOrder: string[] = [];

    let match;
    while ((match = saveActivityRegex.exec(content)) !== null) {
      const activityName = match[1].trim();

      // Extract world from activity name
      const worldMatch = activityName.match(/in ([^\n]+)$/);
      const worldName = worldMatch ? worldMatch[1].trim() : 'Unknown World';

      // Only track activities that are actual completed rides (not in-progress saves)
      // Completed activities have routes or event names with specific patterns
      // Must have " in " (world indicator) and be a meaningful activity (not just "Makuri Islands")
      if (activityName.includes(' in ') && activityName !== worldName) {
        if (!worldActivities.has(worldName)) {
          worldActivities.set(worldName, {
            activityNames: [],
            firstIndex: match.index,
          });
          worldOrder.push(worldName);
        }

        const worldData = worldActivities.get(worldName);
        // Only add if not already present (avoid duplicates from multiple saves)
        if (worldData && !worldData.activityNames.includes(activityName)) {
          worldData.activityNames.push(activityName);
        }
      }
    }

    // Build world sessions
    const worldSessions: WorldSession[] = worldOrder.map((worldName) => {
      const worldData = worldActivities.get(worldName);
      if (!worldData) return { name: worldName, activities: [] };

      // Find activities for this world
      const worldRoutes: RouteSession[] = [];

      for (const activityName of worldData.activityNames) {
        // Extract route name from activity (prefer "on RouteName in World" pattern)
        let routeName = 'Unknown';
        const routeMatch = activityName.match(/\s+on\s+(.+?)\s+in\s+/);
        if (routeMatch) {
          routeName = routeMatch[1].trim();
        } else {
          // For simple route names like "Chasing the Sun in Makuri Islands"
          // Extract just the route part (before " in")
          const simpleRouteMatch = activityName.match(/^(.+?)\s+in\s+/);
          if (simpleRouteMatch) {
            routeName = simpleRouteMatch[1].trim();
          } else {
            // Fallback to event name extraction
            const eventMatch = activityName.match(/^([^:]+)(?::|\s|$)/);
            if (eventMatch) {
              routeName = eventMatch[1].trim();
            }
          }
        }

        // Try to find route stats for this activity
        let distanceCm: number | undefined;
        let elevationCm: number | undefined;
        let startTime: string | undefined;
        let endTime: string | undefined;

        // First try to find in parsed routes by name or activity
        const matchedRoute = routes.find(
          (r) =>
            r.name.toLowerCase() === routeName.toLowerCase() ||
            activityName.includes(r.name),
        );

        if (matchedRoute) {
          distanceCm = matchedRoute.distanceCm;
          elevationCm = matchedRoute.elevationCm;
          startTime = matchedRoute.startTime;
          endTime = matchedRoute.endTime;
        } else {
          // Try to find stats in the log for this specific route
          const escapedRouteName = routeName.replace(
            /[.*+?^${}()|[\]\\]/g,
            '\\$&',
          );
          const routeStatsMatch = content.match(
            new RegExp(
              `Setting Route:\\s+${escapedRouteName}.*?Route stats: ([\\d.]+)cm long.*?and ([\\d.]+)cm ascent`,
              's',
            ),
          );
          if (routeStatsMatch) {
            distanceCm = parseFloat(routeStatsMatch[1]);
            elevationCm = parseFloat(routeStatsMatch[2]);
          }
        }

        // Add to world routes (don't deduplicate - each activity is separate)
        worldRoutes.push({
          name: routeName,
          distanceCm,
          elevationCm,
          startTime,
          endTime,
        });
      }

      return {
        name: worldName,
        activities: worldRoutes,
      };
    });

    return worldSessions;
  }

  parseDevices(content: string): PairedDevice[] {
    const deviceMap = new Map<string, Set<string>>();
    const deviceOrder: string[] = [];
    // Pure string scanning — no regex. CodeQL flags even character-class
    // regexes here as polynomial on uncontrolled log content (the classes
    // can consume subsequent lines' prefix text and force re-scans).
    const marker = '] INFO LEVEL: [BLE] Device selected for role (device: ';
    const roleMarker = ', role: ';
    let searchFrom = 0;
    while (searchFrom < content.length) {
      const start = content.indexOf(marker, searchFrom);
      if (start === -1) break;
      const nameStart = start + marker.length;
      // Delimiters must sit on the same line — the original regex's capture
      // groups could not span newlines, and an unbounded search would swallow
      // the next entry when a line is malformed
      const lineEnd = content.indexOf('\n', start);
      const pastLine = (pos: number) =>
        pos === -1 || (lineEnd !== -1 && pos > lineEnd);
      const nameEnd = content.indexOf(roleMarker, nameStart);
      if (nameEnd === -1 || pastLine(nameEnd)) {
        searchFrom = start + 1; // malformed — keep scanning like a regex would
        continue;
      }
      const roleEnd = content.indexOf(')', nameEnd);
      if (roleEnd === -1 || pastLine(roleEnd)) {
        searchFrom = start + 1;
        continue;
      }
      const name = content.slice(nameStart, nameEnd).trim();
      const role = content.slice(nameEnd + roleMarker.length, roleEnd).trim();
      // Skip empty names/roles and numeric placeholders like "[0]"
      if (!name || !role || /^\[?\d+\]?$/.test(name)) {
        searchFrom = roleEnd + 1;
        continue;
      }
      if (!deviceMap.has(name)) {
        deviceMap.set(name, new Set());
        deviceOrder.push(name);
      }
      deviceMap.get(name)!.add(role);
      searchFrom = roleEnd + 1;
    }
    return deviceOrder.map((name) => ({
      name,
      roles: [...deviceMap.get(name)!],
    }));
  }

  /**
   * Launcher_log.txt stats — the launcher's own log (updates, patching, game
   * launches). Detected by its "Launcher: " line marker so the dashboard can
   * show a launcher card instead of an empty game session.
   */
  parseGameData(content: string): ReturnType<typeof parseGameData> {
    return parseGameData(content);
  }

  /** ZP_OVER_IP (Wi-Fi/ethernet) device pairings. See device-pairings.ts. */
  parseZpDevices(content: string): ReturnType<typeof parseZpDevices> {
    return parseZpDevices(content);
  }

  /** ANT+ channel pairings with pairing-screen names where the log has them. */
  parseAntDevices(content: string): ReturnType<typeof parseAntDevices> {
    return parseAntDevices(content);
  }

  /** ANT+ FE-C transfer failures (missed resistance changes). */
  parseAntFetTransferFails(
    content: string,
  ): ReturnType<typeof parseAntFetTransferFails> {
    return parseAntFetTransferFails(content);
  }

  /** ANT+ re-pairing events ("goto search." / "tx power id"). */
  parseAntDisconnects(content: string): ReturnType<typeof parseAntDisconnects> {
    return parseAntDisconnects(content);
  }

  /** BLE FTMS resends (trainer command retries). */
  parseBleFtmsResends(content: string): ReturnType<typeof parseBleFtmsResends> {
    return parseBleFtmsResends(content);
  }

  /** BLE FTMS trainer resets mid-session. */
  parseBleFtmsTrainerResets(
    content: string,
  ): ReturnType<typeof parseBleFtmsTrainerResets> {
    return parseBleFtmsTrainerResets(content);
  }

  /** BLE UCS channel disconnects (controllers, steering). */
  parseBleUcsDisconnects(
    content: string,
  ): ReturnType<typeof parseBleUcsDisconnects> {
    return parseBleUcsDisconnects(content);
  }

  /** Global BLE unpair events (every device disconnected at once). */
  parseBleUnpairAll(content: string): ReturnType<typeof parseBleUnpairAll> {
    return parseBleUnpairAll(content);
  }

  /** Companion app connection attempts from the game. */
  parseCompanionAppConnects(
    content: string,
  ): ReturnType<typeof parseCompanionAppConnects> {
    return parseCompanionAppConnects(content);
  }

  /** Network connection/error events. See network-events.ts. */
  parseNetworkEvents(content: string): ReturnType<typeof parseNetworkEvents> {
    return parseNetworkEvents(content);
  }

  /** World clock offset updates across the session. */
  parseWorldClockOffsets(
    content: string,
  ): ReturnType<typeof parseWorldClockOffsets> {
    return parseWorldClockOffsets(content);
  }

  /** Failed one-leg latency threshold tests. */
  parseLatencyTestFailures(
    content: string,
  ): ReturnType<typeof parseLatencyTestFailures> {
    return parseLatencyTestFailures(content);
  }

  parseLauncherLog(content: string): {
    isLauncherLog: boolean;
    launcherVersion?: string;
    updateChecks: number;
    lastEventTime?: string;
  } {
    const marker = '] Launcher: ';
    const stats = {
      isLauncherLog: content.includes(marker),
      launcherVersion: undefined as string | undefined,
      updateChecks: 0,
      lastEventTime: undefined as string | undefined,
    };
    if (!stats.isLauncherLog) return stats;

    for (const line of content.split('\n')) {
      if (line.includes('Launcher Version Number ')) {
        const start =
          line.indexOf('Launcher Version Number ') +
          'Launcher Version Number '.length;
        const end = line.indexOf('(', start);
        stats.launcherVersion = (
          end === -1 ? line.slice(start) : line.slice(start, end)
        ).trim();
      }
      if (line.includes('Update Check')) stats.updateChecks += 1;
      if (line[0] === '[') {
        const timeEnd = line.indexOf(']', 1);
        if (timeEnd > 0) stats.lastEventTime = line.slice(1, timeEnd);
      }
    }
    return stats;
  }

  parseNetworkStats(content: string): NetworkStats {
    const tcpDisconnects = (content.match(/\[INFO\] TCP disconnected/g) ?? [])
      .length;
    const udpTimeouts = (
      content.match(/\[WARN\] UDP connection timeout/g) ?? []
    ).length;
    return { tcpDisconnects, udpTimeouts };
  }

  /**
   * Per-device BLE connection flakiness: disconnect/reconnect counts and the
   * time of the last event. The paired log lines ("has new connection status:
   * disconnected" + "Sending DEVICE - BLE DISCONNECT ERROR") are counted once,
   * via the DEVICE event line. Pure string scanning — no regex on log content.
   */
  parseDeviceConnectionStats(content: string): Array<{
    name: string;
    disconnects: number;
    reconnects: number;
    /** Disconnects NOT explained by a rider-initiated unpair. */
    errorDisconnects: number;
    /** Disconnects that follow an UnpairAllPairedDevices event — deliberate. */
    deliberateDisconnects: number;
    lastEventTime?: string;
  }> {
    const devices = new Map<
      string,
      {
        disconnects: number;
        reconnects: number;
        errorDisconnects: number;
        deliberateDisconnects: number;
        lastEventTime?: string;
      }
    >();

    // "HH:MM:SS" → seconds of day, so the deliberate window survives the
    // session crossing midnight. Unparseable timestamps are never deliberate.
    const toSeconds = (time: string): number | undefined => {
      const parts = time.split(':').map(Number);
      if (parts.length !== 3 || parts.some((p) => !Number.isInteger(p))) {
        return undefined;
      }
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    };
    const timeOf = (line: string): string | undefined => {
      if (line[0] !== '[') return undefined;
      const timeEnd = line.indexOf(']', 1);
      return timeEnd > 0 ? line.slice(1, timeEnd) : undefined;
    };

    // A disconnect within five minutes after an unpair-all event is the
    // rider unpairing their devices, not a fault.
    const unpairSeconds: number[] = [];
    for (const line of content.split('\n')) {
      if (!line.toLowerCase().includes('unpairallpaireddevices')) continue;
      const time = timeOf(line);
      if (time === undefined) continue;
      const seconds = toSeconds(time);
      if (seconds !== undefined) unpairSeconds.push(seconds);
    }
    const isDeliberate = (time: string | undefined): boolean => {
      if (time === undefined || unpairSeconds.length === 0) return false;
      const seconds = toSeconds(time);
      if (seconds === undefined) return false;
      return unpairSeconds.some(
        (unpair) =>
          (seconds - unpair + 86400) % 86400 <=
          DELIBERATE_UNPAIR_WINDOW_SECONDS,
      );
    };

    const scan = (
      line: string,
      marker: string,
      event: 'disconnects' | 'reconnects',
    ): void => {
      const idx = line.indexOf(marker);
      if (idx === -1) return;
      // name sits after the trailing "] " of the event line
      const after = line.slice(idx + marker.length);
      const nameStart = after.indexOf('] ');
      const name = (
        nameStart === -1 ? after : after.slice(nameStart + 2)
      ).trim();
      if (!name) return;
      const entry = devices.get(name) ?? {
        disconnects: 0,
        reconnects: 0,
        errorDisconnects: 0,
        deliberateDisconnects: 0,
      };
      const time = timeOf(line);
      entry[event] += 1;
      if (event === 'disconnects') {
        if (isDeliberate(time)) entry.deliberateDisconnects += 1;
        else entry.errorDisconnects += 1;
      }
      if (time !== undefined) entry.lastEventTime = time;
      devices.set(name, entry);
    };

    for (const line of content.split('\n')) {
      scan(line, 'Sending DEVICE - BLE DISCONNECT ERROR [', 'disconnects');
      scan(line, 'Sending DEVICE - BLE RECONNECT [', 'reconnects');
    }

    return [...devices.entries()].map(([name, stats]) => ({
      name,
      ...stats,
    }));
  }

  /**
   * ANT+ receive failures per channel. Channels are anonymous numeric IDs
   * in the log, so this reports per-channel counts rather than pretending
   * to know the device behind each channel.
   */
  parseAntRxFails(
    content: string,
  ): Array<{ channel: number; failures: number; lastEventTime?: string }> {
    const channels = new Map<
      number,
      { failures: number; lastEventTime?: string }
    >();
    const marker = '[ANT] Rx Fail on channel ';

    for (const line of content.split('\n')) {
      const idx = line.indexOf(marker);
      if (idx === -1) continue;
      const channelText = line.slice(idx + marker.length).trim();
      const channel = Number(channelText);
      if (!Number.isInteger(channel)) continue;

      const entry = channels.get(channel) ?? { failures: 0 };
      entry.failures += 1;
      if (line[0] === '[') {
        const timeEnd = line.indexOf(']', 1);
        if (timeEnd > 0) entry.lastEventTime = line.slice(1, timeEnd);
      }
      channels.set(channel, entry);
    }

    return [...channels.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([channel, stats]) => ({ channel, ...stats }));
  }

  /**
   * Runs of 8 consecutive Rx fails within two seconds, per channel. ANT+
   * sensors send at ~4 Hz, so eight straight failures is the exact condition
   * that triggers Zwift's global re-pairing of every paired ANT+ device —
   * the mechanism behind the "goto search" events. Log timestamps have
   * one-second resolution, so consecutive failures one second apart (or in
   * the same second) extend a run; gaps are measured day-wrapping so a
   * session crossing midnight stays coherent.
   */
  parseAntRxFailRuns(content: string): Array<{
    channel: number;
    runs: number;
    maxRun: number;
    failures: number;
    lastEventTime?: string;
  }> {
    const channels = new Map<
      number,
      { times: number[]; lastEventTime?: string }
    >();
    const marker = '[ANT] Rx Fail on channel ';

    const toSecondsOfDay = (time: string): number | undefined => {
      const parts = time.split(':').map(Number);
      if (parts.length !== 3 || parts.some((p) => !Number.isInteger(p))) {
        return undefined;
      }
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    };

    for (const line of content.split('\n')) {
      const idx = line.indexOf(marker);
      if (idx === -1) continue;
      const channelText = line.slice(idx + marker.length).trim();
      const channel = Number(channelText);
      if (!Number.isInteger(channel)) continue;
      const entry = channels.get(channel) ?? { times: [] };
      if (line[0] === '[') {
        const timeEnd = line.indexOf(']', 1);
        if (timeEnd > 0) {
          const time = line.slice(1, timeEnd);
          const seconds = toSecondsOfDay(time);
          if (seconds !== undefined) entry.times.push(seconds);
          entry.lastEventTime = time;
        }
      }
      channels.set(channel, entry);
    }

    const gap = (from: number, to: number): number =>
      (to - from + 86400) % 86400;
    const CONSECUTIVE_FAILS = 8;

    return [...channels.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([channel, stats]) => {
        // File order is time order — no sort, or a midnight wrap would
        // reorder the day's start ahead of the previous day's end.
        const times = stats.times;
        let runs = 0;
        let run = 0;
        let maxRun = 0;
        for (let i = 0; i < times.length; i++) {
          if (i === 0 || gap(times[i - 1], times[i]) <= 1) {
            run += 1;
          } else {
            if (run >= CONSECUTIVE_FAILS) runs += 1;
            run = 1;
          }
          if (run > maxRun) maxRun = run;
        }
        if (run >= CONSECUTIVE_FAILS) runs += 1;
        return {
          channel,
          runs,
          maxRun,
          failures: times.length,
          lastEventTime: stats.lastEventTime,
        };
      });
  }

  /**
   * Per-interval UDP traffic metrics ("UDP metrics {StC Rx: N, Rx error: N,
   * CtS Tx: N, Tx error: N}"), one per minute. A genuine time series for
   * the network view.
   */
  parseUdpMetrics(content: string): Array<{
    time: string;
    stcRx: number;
    rxError: number;
    ctsTx: number;
    txError: number;
  }> {
    const metrics: Array<{
      time: string;
      stcRx: number;
      rxError: number;
      ctsTx: number;
      txError: number;
    }> = [];
    const marker = '] [INFO] UDP metrics {';
    const readField = (
      text: string,
      label: string,
    ): { value: number; rest: string } | null => {
      const start = text.indexOf(label);
      if (start === -1) return null;
      const valueStart = start + label.length;
      const valueEnd = text.indexOf(',', valueStart);
      let raw = (
        valueEnd === -1
          ? text.slice(valueStart)
          : text.slice(valueStart, valueEnd)
      ).trim();
      if (raw.endsWith('}')) raw = raw.slice(0, -1).trim();
      const value = Number(raw);
      if (!Number.isInteger(value)) return null;
      return { value, rest: text.slice(valueStart) };
    };

    for (const line of content.split('\n')) {
      const idx = line.indexOf(marker);
      if (idx === -1) continue;
      const body = line.slice(idx + marker.length);

      let parsed = readField(body, 'StC Rx: ');
      const stcRx = parsed?.value;
      if (stcRx === undefined) continue;
      parsed = readField(body, 'Rx error: ');
      const rxError = parsed?.value;
      if (rxError === undefined) continue;
      parsed = readField(body, 'CtS Tx: ');
      const ctsTx = parsed?.value;
      if (ctsTx === undefined) continue;
      parsed = readField(body, 'Tx error: ');
      const txError = parsed?.value;
      if (txError === undefined) continue;

      let time = '';
      if (line[0] === '[') {
        const timeEnd = line.indexOf(']', 1);
        if (timeEnd > 0) time = line.slice(1, timeEnd);
      }
      metrics.push({ time, stcRx, rxError, ctsTx, txError });
    }

    return metrics;
  }
}
