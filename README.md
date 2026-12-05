# Zwift Log Parser

A TypeScript command-line tool for parsing and analyzing Zwift activity log files. Built with [Bun](https://bun.sh) and [React Ink](https://github.com/vadimdemedes/ink).

🌐 **Website**: <https://chrisjwalk.github.io/zwift-log-parser>

> **Looking for TrainerDX?** This project was inspired by
> [TrainerDX](https://trainerdx.com/) (formerly Zwiftalizer), which shut down
> permanently on November 30, 2026. Zwift Log Parser carries on that spirit as
> an open-source, self-hosted alternative — parse your logs locally for FPS
> analysis, route tracking, device diagnostics, and more.

## Features

- 📊 **FPS Analysis** — Visualize frame rate performance with ASCII graphs and statistics
- 🗺️ **Route Tracking** — Identify routes/activities with duration, distance, and elevation data
- 🌍 **World Sessions** — Track world changes and activity segments
- 💻 **System Information** — Extract GPU, CPU, RAM, resolution, and graphics settings
- 🎮 **Session Metadata** — View game version, launcher version, device info, and timestamps
- 📤 **JSON Export** — Output data as JSON for further processing
- 📄 **HTML Report** — Generate a standalone, shareable report with stats and FPS charts
- 🔧 **Flexible Options** — Enable/disable specific analysis sections as needed
- 🖥️ **Interactive Dashboard** — One-screen summary sized to the terminal, with report-style section cards, world drill-downs, and a built-in picker
- 📡 **Sensor Diagnostics** — Per-device BLE reconnects and ANT+ radio failures, so flaky trainers and HR straps stand out
- 📶 **Network Insights** — Per-minute UDP traffic chart and error totals alongside TCP/UDP counters
- 🔴 **Live Mode** — `--watch` re-parses the log every two seconds as Zwift writes to it
- 📁 **Interactive File Picker** — Browse and select log files if no path is provided

## Installation

### From npm

```bash
npm install -g zwift-log-parser
# or, with Bun:
bun install -g zwift-log-parser

zwift-log-parser /path/to/your/Log.txt
```

Requires Node.js.

### Standalone binaries

No Node.js? Every release ships self-contained executables for Windows,
macOS, and Linux (x64 + arm64) — grab one from the
[releases page](https://github.com/chrisjwalk/zwift-log-parser/releases/latest),
then:

```bash
# e.g. on Linux
chmod +x zwift-log-parser-linux-x64
./zwift-log-parser-linux-x64 /path/to/your/Log.txt
```

### From a GitHub Release

Every release also ships an npm package tarball attached to the release page —
no registry needed. Get the tarball URL from
<https://github.com/chrisjwalk/zwift-log-parser/releases/latest>, then:

```bash
# replace v0.0.2 with the release you want
npm install -g https://github.com/chrisjwalk/zwift-log-parser/releases/download/v0.0.2/zwift-log-parser-0.0.2.tgz
zwift-log-parser /path/to/your/Log.txt
```

### Local Development

```bash
git clone https://github.com/chrisjwalk/zwift-log-parser.git
cd zwift-log-parser
bun install
bun run build
npm link          # makes the zwift-log-parser command available globally
zwift-log-parser /path/to/your/Log.txt
```

## Usage

### Basic Usage

```bash
zwift-log-parser /path/to/Log.txt
```

If no file path is provided, an interactive file picker will launch:

```bash
zwift-log-parser
```

### Command-Line Options

```
zwift-log-parser [logfile] [options]

Arguments:
  logfile            Path to Zwift log file to parse

Options:
  -V, --version      Output the version number
  --no-fps           Skip FPS analysis and graphs
  --no-routes        Skip route/activity information
  --no-metadata      Skip session and system metadata
  --json             Output results as JSON instead of formatted display
  --report [path]    Generate a standalone HTML report (pass a directory to
                     compare every log in it)
  --static           Render the TUI once and exit (for scripts and CI)
  --watch            Live mode — re-parse the log as Zwift writes to it
  -h, --help         Display help information
```

### Interactive dashboard

On a terminal, the default is a one-screen dashboard sized to fit the
terminal: KPI tiles (score + grade, avg/P1/P95 FPS), the whole-session FPS
chart, and a tips card with severity-colored recommendations, side by side
on wide terminals. Navigation mirrors the HTML report's sections — a tab
strip on top (`Summary · Session · Network · Devices`, keys `1`-`4`), each
section rendered in its own box like the report's cards; the world chips
share that line (`a All · b London · c Video`, hidden when there is only
one world). Run it with no arguments and it opens straight into the
built-in picker (type to filter, `↑↓` + `Enter` to open, `Esc` to
dismiss); recently opened logs are pinned first and remembered in
`~/.config/zwift-log-parser/`. Keys are actions only:

| Key     | Action                                                                           |
| ------- | -------------------------------------------------------------------------------- |
| `1`-`4` | Switch section (Summary, Session, Network, Devices)                              |
| `a`-`z` | Select a world from any view (`a` = whole session, full-width chart, `Esc` back) |
| `p`     | Open a log file (built-in picker)                                                |
| `r`     | Export the HTML report next to the log                                           |
| `j`     | Write the JSON output to `<log>.json`                                            |
| `q`     | Quit                                                                             |

Drilling into a world hides the info column and renders that world's chart
full-width, with the tiles and score/grade following the world; `Esc` steps
back up. The devices card reports per-device BLE reconnects and ANT+ radio
failures with severity colors, the network card shows a per-minute UDP
traffic chart with error totals, and Zwift's frame-capped video cooldown
segments are excluded from the score and stutter warnings (noted in the
tips card, still visible in their own world drill). The layout is
responsive — two columns on wide terminals, stacked on medium ones, and
the lower-priority cards drop away on small windows so nothing scrolls.

Once a default logs directory is configured (`--logs-dir`, the config
file, or `s` in the picker), a bare launch opens the current `Log.txt`
directly — the picker stays one `p` away.

Pass `--watch` to enter live mode: the dashboard polls the log every two
seconds and re-parses in place as Zwift writes to it (a green `● live`
indicator shows in the header).

Static mode (the full vertical detail view, render once and exit) is used
automatically when output is piped or in CI, and can be forced with
`--static` or `ZLP_TUI=static`; use `ZLP_TUI=interactive` to force the
dashboard. `--json`, `--report`, and `--static` require an explicit
logfile — only the interactive dashboard picks for you.

### Examples

```bash
# Analyze everything (default)
zwift-log-parser ~/Documents/Zwift/Logs/Log.txt

# Routes and metadata only, no FPS graph
zwift-log-parser ~/Documents/Zwift/Logs/Log.txt --no-fps

# Export to JSON for further processing
zwift-log-parser ~/Documents/Zwift/Logs/Log.txt --json > output.json

# FPS analysis only
zwift-log-parser ~/Documents/Zwift/Logs/Log.txt --no-routes --no-metadata

# Generate a standalone HTML report (defaults to <log>-report.html)
zwift-log-parser ~/Documents/Zwift/Logs/Log.txt --report

# Compare every log in a directory: config changes vs FPS and score
zwift-log-parser --report ~/Documents/Zwift/Logs
```

## Sample Output

<details>
<summary>📸 Click to see a screenshot of the full output</summary>

![Zwift Log Parser terminal output](assets/terminal.svg)

</details>

```
🚴 Zwift Log Parser v0.0.2

Session Information
  Log Date/Time:  21:09:07 2026-01-08
  Game Version:   1.104.4(157262) rc/1.104.4
  Device:         PC

System Information
  GPU:            NVIDIA GeForce RTX 5060/PCIe/SSE2
  Driver:         4.6.0 NVIDIA 591.74
  CPU:            12th Gen Intel(R) Core(TM) i5-12600KF
  RAM:            64GB
  Resolution:     1920x1080
  Graphics:       ultra

Worlds
  Watopia
  • Triple Flat Loops
  • The Big Ring

FPS Analysis

  📍 Watopia

     126.00 ┤
     121.33 ┤  ╭───╮                     ╭──────╮
     116.67 ┼──╯   │        ╭╮           │      ╰╮
     ...

  Time: 1h 48m 52s | Average: 99.76 | Min: 61.73 | Max: 120.97
```

## Development

### Project Structure

This is a Bun workspace monorepo with two packages:

```
core/                       # Parser library (@zwift-log-parser/core)
├── src/
│   ├── index.ts            # Library entry point
│   └── lib/
│       ├── parser.ts       # ZwiftLogParser class
│       ├── file-picker.ts  # Interactive file picker
│       └── __fixtures__/   # Test data (real log files)
└── package.json

cli/                        # CLI application
├── src/
│   ├── main.tsx            # Entry point — argument parsing
│   ├── App.tsx             # Root React Ink component
│   └── components/         # Individual UI panel components
│       ├── Banner.tsx
│       ├── MetadataPanel.tsx
│       ├── WorldsPanel.tsx
│       ├── FpsPanel.tsx
│       └── Section.tsx
└── package.json

scripts/
└── build.ts                # Bun build script (bundles CLI via esbuild)

bin/
└── zwift-log-parser.js     # npm bin wrapper
```

### Available Commands

```bash
bun install              # Install dependencies
bun run build            # Build CLI bundle to dist/
bun run dev              # Run CLI directly with Bun (no build needed)
bun start                # Run the built CLI from dist/
bun test                 # Run all tests
bun lint                 # Lint all source files with ESLint
bun run clean            # Remove build artifacts
bun run pack             # Create npm tarball in dist/
```

### Cutting a Release

1. Bump `version` in `package.json` and merge to `main`
2. Go to **Actions → Release → Run workflow**, leave the branch as `main`, and
   run it — the workflow reads the version from `package.json`, runs lint +
   tests, builds, smoke-tests the tarball, publishes to npm, and attaches
   `zwift-log-parser-<version>.tgz` to a GitHub Release

Tag pushes still work as an alternative: `git tag v0.0.2 && git push origin v0.0.2`
(the tag must match the `package.json` version).

### Development Workflow

```bash
# 1. Install dependencies
bun install

# 2. Run directly without building (fastest iteration)
bun run dev /path/to/Log.txt

# 3. Build for production
bun run build

# 4. Test the built bundle
bun start /path/to/Log.txt

# 5. Run tests
bun test

# 6. Lint
bun lint
```

### Publishing to npm

```bash
# Bump version, build, and publish
npm version patch
bun run build
npm publish --access public
```

To test the package locally before publishing:

```bash
bun run pack
npm install -g dist/zwift-log-parser-<version>.tgz
```

## Technology Stack

- **Runtime**: [Bun](https://bun.sh)
- **Language**: TypeScript 6.0
- **UI**: [React Ink](https://github.com/vadimdemedes/ink) 7 (terminal UI, React 19)
- **Bundler**: esbuild (via Bun build API)
- **CLI Arg Parsing**: Commander.js
- **FPS Graphs**: asciichart
- **File Picker**: @inquirer/prompts
- **Testing**: Vitest
- **Linting**: ESLint 10 + typescript-eslint

## Architecture

### Core Library (`@zwift-log-parser/core`)

Provides the `ZwiftLogParser` class and `pickFile()` utility:

- `parseMetadata(content)` — session and system info
- `parseRouteSessions(content)` — routes and world sessions with timing
- `parseFPSLines(content)` — raw FPS sample array
- `parseFpsPerWorld(content)` — FPS data grouped by world, with timestamps
- `calculateFpsStats(fps)` — average, min, max statistics
- `downsampleData(data, width)` — reduce data points for graph rendering

### CLI Application

Built with React Ink — the terminal output is a rendered React component tree. Commander.js handles argument and option parsing before React renders.

## Contributing

Contributions are welcome! Please feel free to submit issues or pull requests.

## License

MIT
