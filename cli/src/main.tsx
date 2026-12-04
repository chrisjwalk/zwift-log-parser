import {
  ZwiftLogParser,
  diagnoseSession,
  generateComparisonReportHtml,
  generateReportHtml,
  pickFile,
  summarizeLog,
} from '@zwift-log-parser/core';
import type { ComparisonSession } from '@zwift-log-parser/core';
import chalk from 'chalk';
import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import { render } from 'ink';
import React from 'react';
import { App } from './App.js';

// Baked in at build time by scripts/build.ts and scripts/compile.ts —
// a compiled single-file binary has no package.json to read at runtime
declare const __ZLP_VERSION__: string | undefined;

const main = async (): Promise<void> => {
  let appVersion = __ZLP_VERSION__ ?? 'dev';
  if (appVersion === 'dev') {
    try {
      const pkgPath = path.resolve(import.meta.dirname, '../../package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      if (pkg?.version) appVersion = pkg.version;
    } catch {
      // fall back to 'dev'
    }
  }

  const program = new Command();

  program
    .name('zwift-log-parser')
    .description(
      'Parse and analyze Zwift activity log files with FPS metrics and route information',
    )
    .version(appVersion)
    .argument('[logfile]', 'path to Zwift log file to parse')
    .option('--no-fps', 'skip FPS analysis and graphs')
    .option('--no-routes', 'skip route/activity information')
    .option('--no-metadata', 'skip session and system metadata')
    .option('--json', 'output results as JSON instead of formatted text')
    .option(
      '--report [path]',
      'generate a standalone HTML report (pass a directory for a multi-log comparison)',
    )
    .showHelpAfterError(true)
    .configureOutput({
      outputError: (str, write) => {
        write(chalk.red.bold('\n✗ ') + chalk.red(str.trim()) + '\n');
      },
    });

  program.parse();

  const options = program.opts<{
    fps: boolean;
    routes: boolean;
    metadata: boolean;
    json: boolean;
    report?: string | boolean;
  }>();
  let logfile = program.args[0];
  const explicitReportPath =
    typeof options.report === 'string' ? options.report : undefined;
  const reportTarget = explicitReportPath ?? logfile;
  const reportTargetIsDirectory =
    reportTarget !== undefined &&
    fs.existsSync(reportTarget) &&
    fs.statSync(reportTarget).isDirectory();

  if (!logfile && !reportTargetIsDirectory) {
    const selectedFile = await pickFile({
      message: 'Select a Zwift log file',
      fileExtensions: ['.log', '.txt'],
      defaultPath: './logs/Log.txt',
    });

    if (!selectedFile) {
      console.log(chalk.yellow('\nOperation cancelled.'));
      process.exit(0);
    }

    logfile = selectedFile;
  }

  if (!reportTargetIsDirectory && !fs.existsSync(logfile)) {
    console.error(
      chalk.red.bold('✗ Error: ') + chalk.red(`File not found: ${logfile}`),
    );
    console.error(
      chalk.yellow(
        '\n💡 Tip: Please provide a valid path to a Zwift log file.',
      ),
    );
    console.error(chalk.dim('Example: zwift-log-parser /path/to/Log.txt\n'));
    process.exit(1);
  }

  // JSON output — no Ink needed
  if (options.json) {
    const parser = new ZwiftLogParser();
    const rawContent = parser.readFile(logfile);
    const { metadata, fps: entries, routes } = parser.parseFile(logfile);
    const worlds = parser.parseWorlds(rawContent, routes);
    const devices = parser.parseDevices(rawContent);
    const networkStats = parser.parseNetworkStats(rawContent);

    const processedRoutes = routes.map(
      ({ distanceCm: _dc, elevationCm: _ec, ...rest }) => ({
        ...rest,
        durationSeconds: parser.calculateDurationSeconds(
          rest.startTime,
          rest.endTime,
        ),
        duration: parser.calculateDuration(rest.startTime, rest.endTime),
      }),
    );

    const processedWorlds = worlds.map((world) => ({
      name: world.name,
      activities: world.activities.map(
        ({ distanceCm: _dc, elevationCm: _ec, ...rest }) => ({
          ...rest,
          durationSeconds: parser.calculateDurationSeconds(
            rest.startTime,
            rest.endTime,
          ),
          duration: parser.calculateDuration(rest.startTime, rest.endTime),
        }),
      ),
    }));

    const diagnosis = diagnoseSession({
      fps: parser.calculateFpsStats(entries.map((e) => e.fps)),
      metadata,
      networkStats,
    });

    console.log(
      JSON.stringify(
        {
          metadata: options.metadata ? metadata : undefined,
          devices: devices.length > 0 ? devices : undefined,
          networkStats,
          routes: options.routes ? processedRoutes : undefined,
          worlds: options.routes ? processedWorlds : undefined,
          fps: options.fps
            ? {
                stats: parser.calculateFpsStats(entries.map((e) => e.fps)),
              }
            : undefined,
          diagnosis,
        },
        null,
        2,
      ),
    );
    return;
  }

  // HTML report — no Ink needed
  if (options.report !== undefined) {
    if (reportTargetIsDirectory) {
      // Multi-log comparison: parse every log in the directory into one report
      const dir = reportTarget;
      const logPaths = fs
        .readdirSync(dir, { withFileTypes: true })
        .filter(
          (entry) =>
            entry.isFile() &&
            (entry.name.endsWith('.log') || entry.name.endsWith('.txt')),
        )
        .map((entry) => path.join(dir, entry.name))
        .sort();

      if (logPaths.length === 0) {
        console.error(
          chalk.red.bold('✗ Error: ') +
            chalk.red(`No .log or .txt files found in ${dir}`),
        );
        console.error(
          chalk.yellow(
            '\n💡 Tip: point --report at a directory containing Zwift logs, e.g. ~/Documents/Zwift/Logs\n',
          ),
        );
        process.exit(1);
      }

      const parser = new ZwiftLogParser();
      const sessions: ComparisonSession[] = [];
      let skipped = 0;
      for (const logPath of logPaths) {
        try {
          const content = parser.readFile(logPath);
          sessions.push(summarizeLog(content, path.basename(logPath)));
        } catch {
          skipped += 1;
          console.warn(chalk.yellow(`⚠ Skipping unreadable log: ${logPath}`));
        }
      }
      if (sessions.length === 0) {
        console.error(
          chalk.red.bold('✗ Error: ') +
            chalk.red(`None of the logs in ${dir} could be read`),
        );
        process.exit(1);
      }

      const reportPath = path.join(dir, 'comparison-report.html');
      fs.writeFileSync(
        reportPath,
        generateComparisonReportHtml({
          logDirName: path.basename(dir),
          version: appVersion,
          generatedAt: new Date().toISOString(),
          sessions,
        }),
      );
      const skippedNote =
        skipped > 0
          ? ` (${skipped} unreadable log${skipped === 1 ? '' : 's'} skipped)`
          : '';
      console.log(
        chalk.green(
          `\n📊 Comparison report: ${sessions.length} log${sessions.length === 1 ? '' : 's'} parsed${skippedNote} → ${reportPath}\n`,
        ),
      );
      return;
    }

    const parser = new ZwiftLogParser();
    const rawContent = parser.readFile(logfile);
    const { metadata, fps: fpsEntries, routes } = parser.parseFile(logfile);
    const worlds = parser.parseWorlds(rawContent, routes);
    const devices = parser.parseDevices(rawContent);
    const networkStats = parser.parseNetworkStats(rawContent);
    const fpsByWorld = parser.parseFpsPerWorld(rawContent);

    const reportWorlds = worlds.map((world) => ({
      name: world.name,
      activities: world.activities.map(
        ({ distanceCm: _dc, elevationCm: _ec, ...rest }) => ({
          ...rest,
          duration: parser.calculateDuration(rest.startTime, rest.endTime),
        }),
      ),
    }));

    const fps = [...fpsByWorld.entries()].map(([world, data]) => ({
      world,
      stats: parser.calculateFpsStats(data.fps),
      samples: data.fps,
      startTime: data.startTime,
      endTime: data.endTime,
      duration: parser.calculateDuration(data.startTime, data.endTime),
    }));

    const reportPath =
      typeof options.report === 'string'
        ? options.report
        : path.join(
            path.dirname(logfile),
            `${path.basename(logfile, path.extname(logfile))}-report.html`,
          );

    const sessionFps = parser.calculateFpsStats(fpsEntries.map((e) => e.fps));
    const diagnosis = diagnoseSession({
      fps: sessionFps,
      metadata,
      networkStats,
    });

    const html = generateReportHtml({
      logFileName: path.basename(logfile),
      version: appVersion,
      generatedAt: new Date().toISOString(),
      metadata,
      devices,
      networkStats,
      worlds: reportWorlds,
      fps,
      diagnosis,
    });
    fs.writeFileSync(reportPath, html);
    console.log(chalk.green(`\n📄 Report written to ${reportPath}\n`));
    return;
  }

  const { waitUntilExit } = render(
    React.createElement(App, {
      logfile,
      options: {
        fps: options.fps,
        routes: options.routes,
        metadata: options.metadata,
      },
      version: appVersion,
    }),
  );

  await waitUntilExit();
};

main().catch((err) => {
  console.error(
    chalk.red.bold('Error: ') +
      chalk.red(err instanceof Error ? err.message : String(err)),
  );
  process.exit(1);
});
