import { describe, expect, it } from 'vitest';
import {
  tuiReducer,
  visiblePanels,
  type PanelId,
  type TuiState,
} from './tui-state';

const stateWith = (
  panels: PanelId[],
  focused = 0,
  fpsScroll = 0,
): TuiState => ({ panels, focused, fpsScroll });

describe('visiblePanels', () => {
  it('includes panels per toggles and available data', () => {
    expect(
      visiblePanels({
        metadata: true,
        routes: true,
        fps: true,
        hasDiagnosis: true,
        hasDevices: true,
        hasWorlds: true,
      }),
    ).toEqual(['metadata', 'diagnostics', 'devices', 'worlds', 'fps']);
  });

  it('omits disabled toggles and absent data', () => {
    expect(
      visiblePanels({
        metadata: false,
        routes: true,
        fps: true,
        hasDiagnosis: false,
        hasDevices: false,
        hasWorlds: false,
      }),
    ).toEqual(['fps']);
  });

  it('keeps worlds out when routes are off even if worlds exist', () => {
    expect(
      visiblePanels({
        metadata: false,
        routes: false,
        fps: false,
        hasDiagnosis: false,
        hasDevices: false,
        hasWorlds: true,
      }),
    ).toEqual([]);
  });
});

describe('tuiReducer', () => {
  it('set-panels clamps the focused index when panels shrink', () => {
    const next = tuiReducer(stateWith(['metadata', 'diagnostics', 'fps'], 2), {
      type: 'set-panels',
      panels: ['metadata'],
    });
    expect(next).toEqual({ panels: ['metadata'], focused: 0, fpsScroll: 0 });
  });

  it('set-panels keeps focus and scroll when fps remains visible', () => {
    const next = tuiReducer(stateWith(['metadata', 'fps'], 1, 4), {
      type: 'set-panels',
      panels: ['metadata', 'fps'],
    });
    expect(next).toEqual({
      panels: ['metadata', 'fps'],
      focused: 1,
      fpsScroll: 4,
    });
  });

  it('set-panels drops scroll when fps disappears', () => {
    const next = tuiReducer(stateWith(['fps'], 0, 4), {
      type: 'set-panels',
      panels: ['metadata'],
    });
    expect(next.fpsScroll).toBe(0);
  });

  it('focus-next and focus-prev cycle with wraparound', () => {
    const state = stateWith(['metadata', 'diagnostics', 'fps']);
    expect(
      tuiReducer({ ...state, focused: 2 }, { type: 'focus-next' }).focused,
    ).toBe(0);
    expect(
      tuiReducer({ ...state, focused: 0 }, { type: 'focus-prev' }).focused,
    ).toBe(2);
    expect(
      tuiReducer({ ...state, focused: 1 }, { type: 'focus-next' }).focused,
    ).toBe(2);
  });

  it('focus movement is a no-op with no panels', () => {
    const empty = stateWith([]);
    expect(tuiReducer(empty, { type: 'focus-next' })).toBe(empty);
    expect(tuiReducer(empty, { type: 'focus-prev' })).toBe(empty);
  });

  it('focus-index clamps and resets scroll', () => {
    const state = stateWith(['metadata', 'fps'], 0, 3);
    expect(tuiReducer(state, { type: 'focus-index', index: 5 }).focused).toBe(
      1,
    );
    expect(tuiReducer(state, { type: 'focus-index', index: -2 }).focused).toBe(
      0,
    );
    expect(tuiReducer(state, { type: 'focus-index', index: 0 }).fpsScroll).toBe(
      0,
    );
  });

  it('scroll-up clamps at zero and scroll-down increments', () => {
    expect(
      tuiReducer(stateWith(['fps'], 0, 0), { type: 'scroll-up' }).fpsScroll,
    ).toBe(0);
    expect(
      tuiReducer(stateWith(['fps'], 0, 3), { type: 'scroll-up' }).fpsScroll,
    ).toBe(2);
    expect(
      tuiReducer(stateWith(['fps'], 0, 0), { type: 'scroll-down' }).fpsScroll,
    ).toBe(1);
  });

  it('reset-scroll returns to the top', () => {
    expect(
      tuiReducer(stateWith(['fps'], 0, 7), { type: 'reset-scroll' }).fpsScroll,
    ).toBe(0);
  });
});
