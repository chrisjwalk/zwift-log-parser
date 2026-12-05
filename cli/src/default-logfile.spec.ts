import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveDefaultLogfile } from './default-logfile';

describe('resolveDefaultLogfile', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zlp-default-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('returns Log.txt from the configured directory', () => {
    writeFileSync(join(dir, 'Log.txt'), 'content');
    writeFileSync(join(dir, 'Log (old 1).txt'), 'content');
    expect(resolveDefaultLogfile(undefined, dir)).toBe(join(dir, 'Log.txt'));
  });

  it('prefers the flag directory over the config directory', () => {
    const flagDir = join(dir, 'flag');
    const configDir = join(dir, 'config');
    mkdirSync(flagDir);
    mkdirSync(configDir);
    writeFileSync(join(flagDir, 'Log.txt'), 'flag');
    writeFileSync(join(configDir, 'Log.txt'), 'config');
    expect(resolveDefaultLogfile(flagDir, configDir)).toBe(
      join(flagDir, 'Log.txt'),
    );
  });

  it('returns null when no directory is configured', () => {
    expect(resolveDefaultLogfile(undefined, undefined)).toBeNull();
  });

  it('returns null when the directory does not exist', () => {
    expect(resolveDefaultLogfile(join(dir, 'missing'), undefined)).toBeNull();
  });

  it('returns null when the directory has no Log.txt', () => {
    mkdirSync(join(dir, 'empty'));
    expect(resolveDefaultLogfile(undefined, join(dir, 'empty'))).toBeNull();
  });
});
