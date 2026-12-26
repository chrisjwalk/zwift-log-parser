import { describe, expect, it } from 'vitest';
import {
  padEndWidth,
  takeWidth,
  textWidth,
  truncateMiddle,
  truncateWidth,
} from './text-width.js';

describe('textWidth', () => {
  it('counts ASCII as one cell per character', () => {
    expect(textWidth('abc')).toBe(3);
  });

  it('counts CJK as two cells per character', () => {
    expect(textWidth('世界')).toBe(4);
  });

  it('counts emoji correctly, including ZWJ sequences', () => {
    expect(textWidth('🚴')).toBe(2);
    expect(textWidth('👨‍👩‍👧‍👦')).toBe(2);
  });

  it('ignores ANSI escape codes', () => {
    expect(textWidth('\u001b[31mred\u001b[0m')).toBe(3);
  });
});

describe('padEndWidth', () => {
  it('pads ASCII to the target width', () => {
    expect(padEndWidth('ab', 4)).toBe('ab  ');
  });

  it('pads by visual width, not string length', () => {
    // 世界 = 4 cells, so width 8 needs four spaces, not six.
    expect(padEndWidth('世界', 8)).toBe('世界    ');
  });

  it('leaves longer text untouched', () => {
    expect(padEndWidth('abcdef', 4)).toBe('abcdef');
  });
});

describe('takeWidth', () => {
  it('takes a prefix by visual width', () => {
    expect(takeWidth('世界abc', 4)).toBe('世界');
  });

  it('never cuts inside a grapheme', () => {
    expect(takeWidth('a🚴b', 2)).toBe('a');
    expect(takeWidth('a🚴b', 3)).toBe('a🚴');
  });
});

describe('truncateWidth', () => {
  it('returns short text unchanged', () => {
    expect(truncateWidth('abc', 5)).toBe('abc');
  });

  it('truncates to width with an ellipsis', () => {
    expect(truncateWidth('abcdef', 4)).toBe('abc…');
    expect(textWidth(truncateWidth('abcdef', 4))).toBe(4);
  });

  it('handles width smaller than the ellipsis', () => {
    expect(truncateWidth('abcdef', 1)).toBe('…');
    expect(truncateWidth('abcdef', 0)).toBe('');
  });
});

describe('truncateMiddle', () => {
  it('returns short text unchanged', () => {
    expect(truncateMiddle('abc', 5)).toBe('abc');
  });

  it('keeps both ends with an ellipsis between', () => {
    const result = truncateMiddle('/long/path/to/Log.txt', 14);
    expect(result).toContain('…');
    expect(result.endsWith('Log.txt')).toBe(true);
    expect(result.startsWith('/long')).toBe(true);
    expect(textWidth(result)).toBeLessThanOrEqual(14);
  });

  it('is width-aware with CJK content', () => {
    const result = truncateMiddle('世界/very/long/path.txt', 12);
    expect(textWidth(result)).toBeLessThanOrEqual(12);
  });
});
