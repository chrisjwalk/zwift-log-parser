import React from 'react';
import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import { Text } from 'ink';
import { PanelFrame } from './PanelFrame.js';

describe('PanelFrame', () => {
  it('renders children plain when not focused', () => {
    const { lastFrame } = render(
      <PanelFrame focused={false}>
        <Text>content</Text>
      </PanelFrame>,
    );
    expect(lastFrame()).toContain('content');
    expect(lastFrame()).not.toContain('╭'); // no rounded border
  });

  it('draws a rounded cyan border when focused', () => {
    const { lastFrame } = render(
      <PanelFrame focused>
        <Text>content</Text>
      </PanelFrame>,
    );
    const frame = lastFrame() ?? '';
    expect(frame).toContain('content');
    expect(frame).toContain('╭'); // rounded border corner
  });
});
