// ---------------------------------------------------------------------------
// Game-level data from the log, beyond FPS/network: equipped gear, group
// events, training plans, ride-ons, activity names. Pure string scanning —
// uncontrolled log content never goes through regexes.
// ---------------------------------------------------------------------------

export interface GameData {
  /** Equipped frame/bike ID (numeric — Zwift does not log item names). */
  bikeId?: string;
  /** Equipped jersey ID. */
  jerseyId?: string;
  /** Active training plan, e.g. 'FTP Builder'. */
  trainingPlan?: string;
  /** Group event the player signed up for, e.g. 'WTRL Team Time Trial - Zone35'. */
  groupEvent?: string;
  /** The event subgroup/category, e.g. 'FRAPPE'. */
  groupSubgroup?: string;
  /** Number of ride-ons received. */
  rideOnCount: number;
  /** Activity name, e.g. 'Free ride on: Shisa Shakedown'. */
  activityName?: string;
}

const GARAGE_PREFIX = '[Garage Last Selected] Player Profile Update set ';
const TRAINING_PREFIX = "Loaded training plan '";
const GROUP_PREFIX = '[Group Events] ';
const NAME_PREFIX = 'Name                     : ';
const RIDE_ON_RECEIVED = 'Ride on received';

function extractGarageIds(line: string): {
  bikeId?: string;
  jerseyId?: string;
} {
  const prefixAt = line.indexOf(GARAGE_PREFIX);
  if (prefixAt < 0) return {};
  const body = line.slice(prefixAt + GARAGE_PREFIX.length);
  const jerseyAt = body.indexOf('Jersey: ');
  const bikeAt = body.indexOf('Bike: ');
  if (jerseyAt < 0 || bikeAt < 0) return {};
  const jerseyStart = jerseyAt + 'Jersey: '.length;
  const jerseyEnd = body.indexOf(',', jerseyStart);
  const bikeStart = bikeAt + 'Bike: '.length;
  const jersey =
    jerseyEnd > jerseyStart ? body.slice(jerseyStart, jerseyEnd) : undefined;
  const bike = body.slice(bikeStart).trim();
  return {
    bikeId: bike.length > 0 ? bike : undefined,
    jerseyId: jersey && jersey.length > 0 ? jersey : undefined,
  };
}

export function parseGameData(content: string): GameData {
  const result: GameData = { rideOnCount: 0 };

  for (const line of content.split('\n')) {
    const trimmed = line.trim();

    const gear = extractGarageIds(trimmed);
    if (gear.bikeId) result.bikeId = gear.bikeId;
    if (gear.jerseyId) result.jerseyId = gear.jerseyId;

    const trainingAt = trimmed.indexOf(TRAINING_PREFIX);
    if (trainingAt >= 0) {
      const start = trainingAt + TRAINING_PREFIX.length;
      const end = trimmed.indexOf("'", start);
      if (end > start) {
        result.trainingPlan = trimmed.slice(start, end);
      }
    }

    const groupAt = trimmed.indexOf(GROUP_PREFIX);
    if (groupAt >= 0) {
      const afterPrefix = groupAt + GROUP_PREFIX.length;
      const quoteAt = trimmed.indexOf('"', afterPrefix);
      if (quoteAt > afterPrefix) {
        const quoteEnd = trimmed.indexOf('"', quoteAt + 1);
        if (quoteEnd > quoteAt) {
          result.groupEvent = trimmed.slice(quoteAt + 1, quoteEnd);
        }
      }
      const subgroupAt = trimmed.indexOf('subgroup "', afterPrefix);
      if (subgroupAt >= 0) {
        const subgroupStart = subgroupAt + 'subgroup "'.length;
        const subgroupEnd = trimmed.indexOf('"', subgroupStart);
        if (subgroupEnd > subgroupStart) {
          result.groupSubgroup = trimmed.slice(subgroupStart, subgroupEnd);
        }
      }
    }

    const nameAt = trimmed.indexOf(NAME_PREFIX);
    if (nameAt >= 0) {
      const name = trimmed.slice(nameAt + NAME_PREFIX.length).trim();
      if (name.length > 0) result.activityName = name;
    }

    if (trimmed.includes(RIDE_ON_RECEIVED)) {
      result.rideOnCount += 1;
    }
  }

  return result;
}
