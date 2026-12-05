import { describe, expect, it } from 'vitest';
import { parseGameData } from './game-data';

describe('parseGameData', () => {
  it('extracts the equipped bike and jersey IDs', () => {
    const result = parseGameData(
      '[20:54:15] [Garage Last Selected] Player Profile Update set Jersey: 3773958879, set Bike: 2346116422\n',
    );
    expect(result.bikeId).toBe('2346116422');
    expect(result.jerseyId).toBe('3773958879');
  });

  it('keeps the last garage update of the session', () => {
    const result = parseGameData(
      [
        '[16:43:57] [Garage Last Selected] Player Profile Update set Jersey: 111, set Bike: 222',
        '[16:44:22] [Garage Last Selected] Player Profile Update set Jersey: 333, set Bike: 444',
      ].join('\n'),
    );
    expect(result.bikeId).toBe('444');
    expect(result.jerseyId).toBe('333');
  });

  it('extracts the training plan', () => {
    const result = parseGameData(
      "[20:54:22] Loaded training plan 'FTP Builder' : 1803127634\n",
    );
    expect(result.trainingPlan).toBe('FTP Builder');
  });

  it('extracts the group event and subgroup', () => {
    const result = parseGameData(
      '[21:15:45] INFO LEVEL: [Group Events] "WTRL Team Time Trial - Zone35" (Subgroup 7514716) state NONE => SIGNEDUP)\n' +
        '[21:15:45] INFO LEVEL: [Group Events] External signup for group "WTRL Team Time Trial - Zone35", subgroup "WTRL Team Time Trial - Zone35 (FRAPPE)", start time 12/03/2026 09:33 PM\n',
    );
    expect(result.groupEvent).toBe('WTRL Team Time Trial - Zone35');
    expect(result.groupSubgroup).toBe('WTRL Team Time Trial - Zone35 (FRAPPE)');
  });

  it('counts ride-ons', () => {
    const result = parseGameData(
      [
        '[20:57:37] Ride on received',
        '[20:57:37] HUD_Notify: J.Doom says Ride On!',
        '[21:01:02] Ride on received',
      ].join('\n'),
    );
    expect(result.rideOnCount).toBe(2);
  });

  it('extracts the activity name', () => {
    const result = parseGameData(
      'Name                     : Free ride on:  Shisa Shakedown\n',
    );
    expect(result.activityName).toBe('Free ride on:  Shisa Shakedown');
  });

  it('returns an empty result for an unrecognized log', () => {
    expect(parseGameData('nothing here')).toEqual({ rideOnCount: 0 });
  });
});
