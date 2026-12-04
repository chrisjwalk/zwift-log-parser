import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ZwiftLogParser } from '@zwift-log-parser/core';
import {
  buildJsonOutput,
  buildSingleReportHtml,
  defaultJsonPath,
  defaultReportPath,
  pathToFileUrl,
  terminalLink,
  writeJsonFile,
  writeSingleReport,
} from './outputs';

describe('outputs', () => {
  let parser: ZwiftLogParser;
  let dir: string;

  beforeEach(() => {
    vi.clearAllMocks();
    dir = mkdtempSync(join(tmpdir(), 'zlp-outputs-'));
    parser = {
      readFile: vi.fn().mockReturnValue('raw content'),
      parseFile: vi.fn().mockReturnValue({
        metadata: { gameVersion: '1.0.0', device: 'PC' },
        fps: [
          { timestamp: '10:00:00', fps: 60, value1: 0, value2: 0, value3: 0 },
        ],
        routes: [
          {
            name: 'Figure 8',
            startTime: '10:00:00',
            endTime: '10:30:00',
            distanceCm: 1000,
            elevationCm: 100,
          },
        ],
      }),
      parseWorlds: vi.fn().mockReturnValue([
        {
          name: 'Watopia',
          activities: [
            {
              name: 'Figure 8',
              startTime: '10:00:00',
              endTime: '10:30:00',
              distanceCm: 1000,
              elevationCm: 100,
            },
          ],
        },
      ]),
      parseFpsPerWorld: vi
        .fn()
        .mockReturnValue(
          new Map([
            [
              'Watopia',
              { fps: [60], startTime: '10:00:00', endTime: '10:00:00' },
            ],
          ]),
        ),
      parseDevices: vi.fn().mockReturnValue([]),
      parseNetworkStats: vi
        .fn()
        .mockReturnValue({ tcpDisconnects: 0, udpTimeouts: 0 }),
      calculateDurationSeconds: vi.fn().mockReturnValue(1800),
      calculateDuration: vi.fn().mockReturnValue('30m 0s'),
      calculateFpsStats: vi
        .fn()
        .mockReturnValue({
          avg: 60,
          min: 60,
          max: 60,
          p1: 60,
          p95: 60,
          count: 1,
        }),
    } as unknown as ZwiftLogParser;
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('buildJsonOutput', () => {
    const allOptions = { fps: true, routes: true, metadata: true };

    it('matches the --json shape with durations and stripped distances', () => {
      const json = buildJsonOutput(join(dir, 'Log.txt'), allOptions, parser);
      expect(json.metadata).toEqual({ gameVersion: '1.0.0', device: 'PC' });
      expect(json.networkStats).toEqual({ tcpDisconnects: 0, udpTimeouts: 0 });
      expect(json.routes).toEqual([
        {
          name: 'Figure 8',
          startTime: '10:00:00',
          endTime: '10:30:00',
          durationSeconds: 1800,
          duration: '30m 0s',
        },
      ]);
      expect(json.worlds).toHaveLength(1);
      expect(json.worlds?.[0]).toMatchObject({ name: 'Watopia' });
      expect(json.fps).toEqual({
        stats: { avg: 60, min: 60, max: 60, p1: 60, p95: 60, count: 1 },
      });
      expect(json.diagnosis).toBeDefined();
    });

    it('omits toggled-off sections', () => {
      const json = buildJsonOutput(
        join(dir, 'Log.txt'),
        { fps: false, routes: false, metadata: false },
        parser,
      );
      expect(json.metadata).toBeUndefined();
      expect(json.routes).toBeUndefined();
      expect(json.worlds).toBeUndefined();
      expect(json.fps).toBeUndefined();
      expect(json.diagnosis).toBeDefined();
    });

    it('omits devices when the list is empty', () => {
      const json = buildJsonOutput(join(dir, 'Log.txt'), allOptions, parser);
      expect(json.devices).toBeUndefined();
    });
  });

  describe('single report output', () => {
    it('builds a complete single-log report', () => {
      const html = buildSingleReportHtml(join(dir, 'Log.txt'), '0.5.0', parser);
      expect(html).toContain('<!doctype html>');
      expect(html).toContain('Zwift Session Report');
      expect(html).toContain('Log.txt');
      expect(html).toContain('v0.5.0');
      expect(html).toContain('Watopia');
    });

    it('writes to the default <log>-report.html path and returns it', () => {
      const written = writeSingleReport(
        join(dir, 'Log.txt'),
        undefined,
        '0.5.0',
        parser,
      );
      expect(written).toBe(join(dir, 'Log-report.html'));
      expect(readFileSync(written, 'utf-8')).toContain('Zwift Session Report');
    });

    it('writes to an explicit report path', () => {
      const outDir = join(dir, 'out');
      mkdirSync(outDir);
      const target = join(outDir, 'report.html');
      const written = writeSingleReport(
        join(dir, 'Log.txt'),
        target,
        '0.5.0',
        parser,
      );
      expect(written).toBe(target);
      expect(readFileSync(target, 'utf-8')).toContain('<!doctype html>');
    });
  });

  describe('default paths', () => {
    it('derives the report and JSON paths from the log file', () => {
      expect(defaultReportPath('/logs/Log.txt')).toBe('/logs/Log-report.html');
      expect(defaultJsonPath('/logs/Log.txt')).toBe('/logs/Log.json');
    });
  });

  describe('writeJsonFile', () => {
    it('writes pretty-printed JSON', () => {
      const target = join(dir, 'data.json');
      writeJsonFile({ a: 1, b: [true] }, target);
      expect(readFileSync(target, 'utf-8')).toBe(
        JSON.stringify({ a: 1, b: [true] }, null, 2),
      );
    });
  });

  describe('terminal links', () => {
    it('emits the OSC-8 escape sequence around the text', () => {
      expect(terminalLink('report', 'file:///tmp/r.html')).toBe(
        '\x1b]8;;file:///tmp/r.html\x1b\\report\x1b]8;;\x1b\\',
      );
    });

    it('builds file URLs with encoded paths', () => {
      expect(pathToFileUrl('/tmp/my logs/r.html')).toBe(
        'file:///tmp/my%20logs/r.html',
      );
    });
  });
});
