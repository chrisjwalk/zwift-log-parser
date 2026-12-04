import React, { type ReactNode } from 'react';
import { Box } from 'ink';

// ---------------------------------------------------------------------------
// Focus chrome for the interactive TUI: the focused panel gets a cyan
// rounded border, everything else renders plain. Static mode never uses
// this, so its output is untouched.
// ---------------------------------------------------------------------------

interface PanelFrameProps {
  focused: boolean;
  children: ReactNode;
}

export function PanelFrame({ focused, children }: PanelFrameProps) {
  if (!focused) {
    return <Box marginTop={1}>{children}</Box>;
  }
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="cyan"
      marginTop={1}
      paddingX={1}
    >
      {children}
    </Box>
  );
}
