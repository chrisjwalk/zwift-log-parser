// ---------------------------------------------------------------------------
// Interactive TUI state: which panels exist, which is focused, and how far
// the FPS charts are scrolled. A plain reducer so every transition is
// unit-tested without a terminal.
// ---------------------------------------------------------------------------

export type PanelId = 'metadata' | 'diagnostics' | 'devices' | 'worlds' | 'fps';

export interface TuiState {
  panels: PanelId[];
  focused: number;
  fpsScroll: number;
}

export type TuiAction =
  | { type: 'set-panels'; panels: PanelId[] }
  | { type: 'focus-next' }
  | { type: 'focus-prev' }
  | { type: 'focus-index'; index: number }
  | { type: 'scroll-up' }
  | { type: 'scroll-down' }
  | { type: 'reset-scroll' };

export const INITIAL_TUI_STATE: TuiState = {
  panels: [],
  focused: 0,
  fpsScroll: 0,
};

export interface PanelVisibility {
  metadata: boolean;
  routes: boolean;
  fps: boolean;
  hasDiagnosis: boolean;
  hasDevices: boolean;
  hasWorlds: boolean;
}

/** Panels visible for the given toggles and analysis result. */
export function visiblePanels(visibility: PanelVisibility): PanelId[] {
  const panels: PanelId[] = [];
  if (visibility.metadata) panels.push('metadata');
  if (visibility.hasDiagnosis) panels.push('diagnostics');
  if (visibility.hasDevices) panels.push('devices');
  if (visibility.routes && visibility.hasWorlds) panels.push('worlds');
  if (visibility.fps) panels.push('fps');
  return panels;
}

export function tuiReducer(state: TuiState, action: TuiAction): TuiState {
  switch (action.type) {
    case 'set-panels': {
      const focused = Math.min(
        state.focused,
        Math.max(0, action.panels.length - 1),
      );
      const fpsScroll = action.panels.includes('fps') ? state.fpsScroll : 0;
      return { panels: action.panels, focused, fpsScroll };
    }
    case 'focus-next':
      if (state.panels.length === 0) return state;
      return { ...state, focused: (state.focused + 1) % state.panels.length };
    case 'focus-prev':
      if (state.panels.length === 0) return state;
      return {
        ...state,
        focused:
          (state.focused - 1 + state.panels.length) % state.panels.length,
      };
    case 'focus-index': {
      const focused = Math.min(
        Math.max(0, action.index),
        Math.max(0, state.panels.length - 1),
      );
      return { ...state, focused, fpsScroll: 0 };
    }
    case 'scroll-up':
      return { ...state, fpsScroll: Math.max(0, state.fpsScroll - 1) };
    case 'scroll-down':
      return { ...state, fpsScroll: state.fpsScroll + 1 };
    case 'reset-scroll':
      return { ...state, fpsScroll: 0 };
  }
}
