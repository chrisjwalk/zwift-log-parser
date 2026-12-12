// ---------------------------------------------------------------------------
// Static worldId → name table. World IDs and names are facts from Zwift's
// own world list; this table exists so world naming works even when the
// log's SaveActivity correlation (the primary source in parser.ts) misses.
// Extend as Zwift adds worlds.
// ---------------------------------------------------------------------------

const WORLD_NAMES: Record<number, string> = {
  0: 'Menu',
  1: 'Watopia',
  2: 'Richmond',
  3: 'London',
  4: 'New York',
  5: 'Innsbruck',
  6: 'Bologna TT',
  7: 'Yorkshire',
  8: 'Crit City',
  9: 'Makuri Islands',
  10: 'France',
  11: 'Paris',
  13: 'Scotland',
};

export function worldNameById(worldId: number): string | undefined {
  return WORLD_NAMES[worldId];
}
