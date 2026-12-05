import { describe, expect, it } from 'vitest';
import { createProgram } from './cli-options';

describe('createProgram', () => {
  it('registers every CLI switch', () => {
    const program = createProgram('0.0.0-test');
    const longs = program.options.map((option) => option.long);
    for (const expected of [
      '--no-fps',
      '--no-routes',
      '--no-metadata',
      '--json',
      '--report',
      '--static',
      '--watch',
      '--logs-dir',
      '--activities-dir',
    ]) {
      expect(longs).toContain(expected);
    }
  });

  it('gives every switch a description', () => {
    const program = createProgram('0.0.0-test');
    for (const option of program.options) {
      expect(option.description).toBeTruthy();
    }
  });

  it('takes a logfile argument', () => {
    const program = createProgram('0.0.0-test');
    const argument = program.registeredArguments[0];
    expect(argument.name()).toBe('logfile');
  });

  it('uses the provided version', () => {
    const program = createProgram('1.2.3');
    expect(program.version()).toBe('1.2.3');
  });
});
