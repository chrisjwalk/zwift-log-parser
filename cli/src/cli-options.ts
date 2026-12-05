import { Command } from 'commander';

// ---------------------------------------------------------------------------
// The CLI surface, extracted from main.tsx so every switch is registered in
// one place — and unit-tested. A missing option fails the spec instead of
// shipping.
// ---------------------------------------------------------------------------

export function createProgram(version: string): Command {
  const program = new Command();

  program
    .name('zwift-log-parser')
    .description(
      'Parse and analyze Zwift activity log files with FPS metrics and route information',
    )
    .version(version)
    .argument('[logfile]', 'path to Zwift log file to parse')
    .option('--no-fps', 'skip FPS analysis and graphs')
    .option('--no-routes', 'skip route/activity information')
    .option('--no-metadata', 'skip session and system metadata')
    .option('--json', 'output results as JSON instead of formatted text')
    .option(
      '--report [path]',
      'generate a standalone HTML report (pass a directory for a multi-log comparison)',
    )
    .option(
      '--static',
      'render the TUI once and exit (non-interactive, for scripts and CI)',
    )
    .option('--watch', 'live mode — re-parse the log as Zwift writes to it')
    .option('--logs-dir <path>', 'default directory for the file picker')
    .option(
      '--activities-dir <path>',
      'directory holding .fit activity files for performance data',
    );

  return program;
}
