import { describe, expect, it, vi } from 'vitest';
import {
  enableMouseReporting,
  MOUSE_REPORTING_OFF,
  MOUSE_REPORTING_ON,
  parseMousePress,
} from './mouse';

describe('parseMousePress', () => {
  it('parses a left-button press with 1-based SGR coordinates', () => {
    expect(parseMousePress('[<0;5;10M')).toEqual({
      button: 0,
      x: 4,
      y: 9,
    });
  });

  it('parses right-button presses', () => {
    expect(parseMousePress('[<2;1;1M')).toEqual({ button: 2, x: 0, y: 0 });
  });

  it('ignores release events, wheel events, and garbage', () => {
    expect(parseMousePress('[<0;5;10m')).toBeUndefined();
    expect(parseMousePress('[<64;5;10M')).toBeUndefined();
    expect(parseMousePress('[<0;5;10')).toBeUndefined();
    expect(parseMousePress('[<0;x;10M')).toBeUndefined();
    expect(parseMousePress('2')).toBeUndefined();
    expect(parseMousePress('[<0;0;1M')).toBeUndefined();
  });
});

describe('enableMouseReporting', () => {
  it('writes enable sequences and disables on cleanup, once', () => {
    const write = vi.fn();
    const cleanup = enableMouseReporting(write, true);
    expect(write).toHaveBeenCalledWith(MOUSE_REPORTING_ON);
    cleanup();
    cleanup();
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith(MOUSE_REPORTING_OFF);
  });

  it('writes nothing when stdout is not a TTY', () => {
    const write = vi.fn();
    const cleanup = enableMouseReporting(write, false);
    expect(write).not.toHaveBeenCalled();
    cleanup();
    expect(write).not.toHaveBeenCalled();
  });
});
