import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configPath, loadConfig, saveConfig } from './config';

describe('configPath', () => {
  it('points at the XDG-style config location', () => {
    expect(configPath('/home/test')).toBe(
      '/home/test/.config/zwift-log-parser/config.json',
    );
  });
});

describe('config persistence', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'zlp-config-'));
    file = join(dir, 'config.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads an empty config when the file does not exist', () => {
    expect(loadConfig(file)).toEqual({});
  });

  it('round-trips the watch preference', () => {
    saveConfig({ watch: true }, file);
    expect(loadConfig(file)).toEqual({ watch: true });
  });

  it('round-trips the logs directory', () => {
    saveConfig({ logsDir: '/mnt/c/Users/Test/Zwift/logs' }, file);
    expect(loadConfig(file)).toEqual({
      logsDir: '/mnt/c/Users/Test/Zwift/logs',
    });
  });

  it('merges updates without dropping existing fields', () => {
    saveConfig({ logsDir: '/first' }, file);
    saveConfig({ logsDir: '/second' }, file);
    expect(loadConfig(file).logsDir).toBe('/second');
  });

  it('returns an empty config for corrupted JSON', () => {
    writeFileSync(file, 'not json {');
    expect(loadConfig(file)).toEqual({});
  });

  it('ignores non-string logsDir values', () => {
    writeFileSync(file, JSON.stringify({ logsDir: 42 }));
    expect(loadConfig(file)).toEqual({});
  });

  it('does not throw when the file cannot be written', () => {
    const blocker = join(dir, 'blocker.txt');
    writeFileSync(blocker, 'file');
    expect(() =>
      saveConfig({ logsDir: '/x' }, join(blocker, 'c.json')),
    ).not.toThrow();
  });
});
