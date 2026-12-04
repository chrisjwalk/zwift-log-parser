import React from 'react';
import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import type { Diagnosis } from '@zwift-log-parser/core';
import { DiagnosticsPanel } from './DiagnosticsPanel.js';

const diagnosis: Diagnosis = {
  score: 75,
  grade: 'C',
  tips: [
    {
      severity: 'serious',
      icon: '⚠️',
      text: '3 UDP timeouts — heavy Wi-Fi interference.',
    },
    {
      severity: 'warning',
      icon: '🔌',
      text: '3 TCP disconnects — check router/ISP stability.',
    },
  ],
};

describe('DiagnosticsPanel', () => {
  it('renders the section header', () => {
    const { lastFrame } = render(<DiagnosticsPanel diagnosis={diagnosis} />);
    expect(lastFrame()).toContain('Diagnostics');
  });

  it('renders the score with grade and label', () => {
    const { lastFrame } = render(<DiagnosticsPanel diagnosis={diagnosis} />);
    expect(lastFrame()).toContain('75/100');
    expect(lastFrame()).toContain('C · Fair');
  });

  it('renders every tip with its icon', () => {
    const { lastFrame } = render(<DiagnosticsPanel diagnosis={diagnosis} />);
    expect(lastFrame()).toContain('⚠️');
    expect(lastFrame()).toContain('🔌');
    expect(lastFrame()).toContain('3 UDP timeouts');
    expect(lastFrame()).toContain('check router/ISP stability');
  });

  it('renders grade labels for every grade', () => {
    const { lastFrame } = render(
      <DiagnosticsPanel
        diagnosis={{
          score: 95,
          grade: 'A',
          tips: [{ severity: 'good', icon: '✅', text: 'Clean.' }],
        }}
      />,
    );
    expect(lastFrame()).toContain('95/100');
    expect(lastFrame()).toContain('A · Excellent');
  });
});
