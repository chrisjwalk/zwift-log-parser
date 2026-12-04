import { describe, expect, it } from 'vitest';
import { CI_ENV_VARS, isCi, resolveTuiMode } from './tui-mode';

describe('isCi', () => {
  it('detects any known CI env var', () => {
    for (const name of CI_ENV_VARS) {
      expect(isCi({ [name]: '1' })).toBe(true);
    }
  });

  it('treats empty and "false" values as not CI', () => {
    expect(isCi({ CI: '' })).toBe(false);
    expect(isCi({ CI: 'false' })).toBe(false);
    expect(isCi({})).toBe(false);
    expect(isCi({ SOME_OTHER_VAR: '1' })).toBe(false);
  });
});

describe('resolveTuiMode', () => {
  const base = {
    env: {},
    stdoutIsTTY: true,
    staticFlag: false,
  };

  it('defaults to interactive for a TTY outside CI', () => {
    expect(resolveTuiMode(base)).toBe('interactive');
  });

  it('falls back to static when stdout is not a TTY', () => {
    expect(resolveTuiMode({ ...base, stdoutIsTTY: false })).toBe('static');
  });

  it('falls back to static in CI', () => {
    expect(resolveTuiMode({ ...base, env: { CI: 'true' } })).toBe('static');
  });

  it('falls back to static when the flag is set', () => {
    expect(resolveTuiMode({ ...base, staticFlag: true })).toBe('static');
  });

  it('env override beats everything else', () => {
    expect(
      resolveTuiMode({
        env: { ZLP_TUI: 'interactive' },
        stdoutIsTTY: false,
        staticFlag: true,
      }),
    ).toBe('interactive');
    expect(
      resolveTuiMode({
        env: { ZLP_TUI: 'static' },
        stdoutIsTTY: true,
        staticFlag: false,
      }),
    ).toBe('static');
  });

  it('ignores an unknown env override value', () => {
    expect(
      resolveTuiMode({
        env: { ZLP_TUI: 'sometimes' },
        stdoutIsTTY: true,
        staticFlag: false,
      }),
    ).toBe('interactive');
  });
});
