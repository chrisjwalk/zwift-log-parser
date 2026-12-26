import {
  ZwiftLogParser,
  generateComparisonReportHtml,
  loadConfig,
  saveConfig,
  summarizeLog,
} from '@zwift-log-parser/core';
import type { ComparisonSession } from '@zwift-log-parser/core';
import chalk from 'chalk';
import { createProgram } from './cli-options.js';
import { resolveDefaultLogfile } from './default-logfile.js';
import * as fs from 'fs';
import * as path from 'path';
import { render } from 'ink';
import React from 'react';
import { App } from './App.js';
import { DashboardApp } from './DashboardApp.js';
import {
  buildJsonOutput,
  defaultJsonPath,
  pathToFileUrl,
  terminalLink,
  writeJsonFile,
  writeSingleReport,
} from './outputs.js';
import { resolveTuiMode } from './tui-mode.js';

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

  const program = createProgram(appVersion);
  program.showHelpAfterError(true).configureOutput({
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
    static: boolean;
    watch: boolean;
    logsDir?: string;
  }>();
  const tuiOptions = {
    fps: options.fps,
    routes: options.routes,
    metadata: options.metadata,
  };
  let logfile: string | null = program.args[0] ?? null;
  const explicitReportPath =
    typeof options.report === 'string' ? options.report : undefined;
  const reportTarget = explicitReportPath ?? logfile;
  const reportTargetIsDirectory =
    reportTarget !== undefined &&
    fs.existsSync(reportTarget) &&
    fs.statSync(reportTarget).isDirectory();

  // --logs-dir persists: future bare launches use the same directory.
  // --watch persists too — the dashboard starts in live mode next time.
  if (options.logsDir || options.watch) {
    saveConfig({
      ...(options.logsDir ? { logsDir: options.logsDir } : {}),
      ...(options.watch ? { watch: true } : {}),
    });
  }

  // With a configured logs directory, a bare interactive launch opens the
  // current Log.txt directly — the picker stays one p away.
  if (
    !logfile &&
    !reportTargetIsDirectory &&
    resolveTuiMode({
      env: process.env,
      stdoutIsTTY: Boolean(process.stdout.isTTY),
      staticFlag: options.static,
    }) === 'interactive'
  ) {
    logfile = resolveDefaultLogfile(options.logsDir, loadConfig().logsDir);
  }

  const mode = resolveTuiMode({
    env: process.env,
    stdoutIsTTY: Boolean(process.stdout.isTTY),
    staticFlag: options.static,
  });

  // JSON, report, and static rendering all need a concrete log file —
  // the default resolution above only applies to the interactive dashboard.
  // The helper exits on a missing file, so callers get a narrowed string.
  const requireLogfile = (): string => {
    if (!logfile) {
      console.error(
        chalk.red.bold('✗ Error: ') +
          chalk.red(
            'No log file provided. Point the CLI at one, e.g. zwift-log-parser Log.txt',
          ),
      );
      process.exit(1);
    }
    return logfile;
  };

  if (options.watch && mode !== 'interactive') {
    console.error(
      chalk.red.bold('✗ Error: ') +
        chalk.red('--watch needs the interactive dashboard.'),
    );
    console.error(
      chalk.yellow(
        '\n💡 Tip: run zwift-log-parser <logfile> --watch in a terminal.\n',
      ),
    );
    process.exit(1);
  }

  // Only the interactive dashboard can open without a log file — it has a
  // built-in picker. Every other mode needs an explicit path.
  if (!logfile && !reportTargetIsDirectory && mode !== 'interactive') {
    console.error(
      chalk.red.bold('✗ Error: ') +
        chalk.red('A log file is required for this mode.'),
    );
    console.error(
      chalk.yellow(
        '\n💡 Tip: run zwift-log-parser with no arguments — the dashboard opens\n   with a built-in picker.\n',
      ),
    );
    process.exit(1);
  }

  if (logfile && !reportTargetIsDirectory && !fs.existsSync(logfile)) {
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
    console.log(
      JSON.stringify(buildJsonOutput(requireLogfile(), tuiOptions), null, 2),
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

    const reportPath = writeSingleReport(
      requireLogfile(),
      explicitReportPath,
      appVersion,
    );
    console.log(chalk.green(`\n📄 Report written to ${reportPath}\n`));
    return;
  }

  // Terminal UI — dual mode, like Nx: interactive dashboard on a TTY,
  // static detail view elsewhere
  if (mode === 'static') {
    const { waitUntilExit } = render(
      React.createElement(App, {
        logfile: requireLogfile(),
        options: tuiOptions,
        version: appVersion,
      }),
    );
    await waitUntilExit();
    return;
  }

  // Interactive: one-screen dashboard with the built-in picker. The
  // keep-alive handle guarantees the process outlives the first paint even
  // if Ink's stdin listener never attaches (an unresolved promise does not
  // keep the Node event loop alive).
  const keepAlive = setInterval(() => {}, 1 << 30);
  const instance = render(
    React.createElement(DashboardApp, {
      logfile: logfile ?? null,
      watch: options.watch,
      pickerStartDir: options.logsDir,
      logsDir: options.logsDir ?? loadConfig().logsDir,
      options: tuiOptions,
      version: appVersion,
      onExit: () => {
        instance.unmount();
      },
      onExportReport: (file) => {
        try {
          const reportPath = writeSingleReport(file, undefined, appVersion);
          return `Report written to ${terminalLink(reportPath, pathToFileUrl(reportPath))}`;
        } catch (error) {
          return `Report failed: ${error instanceof Error ? error.message : String(error)}`;
        }
      },
      onExportJson: (file) => {
        try {
          const jsonPath = defaultJsonPath(file);
          writeJsonFile(buildJsonOutput(file, tuiOptions), jsonPath);
          return `JSON written to ${terminalLink(jsonPath, pathToFileUrl(jsonPath))}`;
        } catch (error) {
          return `JSON export failed: ${error instanceof Error ? error.message : String(error)}`;
        }
      },
    }),
  );
  await instance.waitUntilExit();
  clearInterval(keepAlive);
};

main().catch((err) => {
  console.error(
    chalk.red.bold('Error: ') +
      chalk.red(err instanceof Error ? err.message : String(err)),
  );
  process.exit(1);
});
