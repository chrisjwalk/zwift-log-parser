import { createCliRenderer } from '@opentui/core';
import { createRoot } from '@opentui/react';
import { SpikeApp } from './app';

// ---------------------------------------------------------------------------
// SPIKE bootstrap. Raw mode, the alt screen, the render loop, and mouse
// reporting all live inside @opentui/core — this file only supplies config
// and mounts the tree. Compare with the Ink app: no tui-mode decision, no
// mouse enable/disable sequences, no resize subscriptions.
// ---------------------------------------------------------------------------

const logfileIndex = Bun.argv.indexOf('--logfile');
const logfile = logfileIndex >= 0 ? (Bun.argv[logfileIndex + 1] ?? null) : null;

const renderer = await createCliRenderer({
  useMouse: true,
  // Kitty keyboard protocol: without it the terminal layer swallows ESC.
  useKittyKeyboard: {},
  exitOnCtrlC: false,
  targetFps: 30,
  clearOnShutdown: true,
});

const root = createRoot(renderer);

root.render(
  <SpikeApp
    logfile={logfile}
    onExit={() => {
      root.unmount();
      renderer.destroy();
      process.exit(0);
    }}
  />,
);
