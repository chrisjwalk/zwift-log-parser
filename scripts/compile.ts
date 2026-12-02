import { build, type BunPlugin } from 'bun';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));

// Ink optionally loads react-devtools-core (only when process.env.DEV === 'true').
// Since we're bundling for production, shim it out to keep the binary lean.
const devtoolsShim: BunPlugin = {
  name: 'react-devtools-core-shim',
  setup(builder) {
    builder.onResolve({ filter: /^react-devtools-core$/ }, () => ({
      path: 'react-devtools-core',
      namespace: 'shim',
    }));
    builder.onLoad({ filter: /.*/, namespace: 'shim' }, () => ({
      contents: 'export default { connectToDevTools() {} };',
      loader: 'js',
    }));
  },
};

// Cross-compiled single-file executables, one per platform
const targets = [
  { name: 'windows-x64', target: 'bun-windows-x64', outfile: 'dist/bin/zwift-log-parser-windows-x64.exe' },
  { name: 'macos-arm64', target: 'bun-darwin-arm64', outfile: 'dist/bin/zwift-log-parser-macos-arm64' },
  { name: 'macos-x64', target: 'bun-darwin-x64', outfile: 'dist/bin/zwift-log-parser-macos-x64' },
  { name: 'linux-x64', target: 'bun-linux-x64', outfile: 'dist/bin/zwift-log-parser-linux-x64' },
  { name: 'linux-arm64', target: 'bun-linux-arm64', outfile: 'dist/bin/zwift-log-parser-linux-arm64' },
] as const;

mkdirSync('dist/bin', { recursive: true });

let failed = false;
for (const { name, target, outfile } of targets) {
  console.log(`Compiling ${name}...`);
  // Bun's JS API writes the executable as <outdir>/main regardless of the
  // naming option, so compile each target into its own temp dir and rename
  const tmpDir = `dist/.compile-${name}`;
  const result = await build({
    entrypoints: ['cli/src/main.tsx'],
    outdir: tmpDir,
    target,
    compile: true,
    plugins: [devtoolsShim],
    define: { __ZLP_VERSION__: JSON.stringify(pkg.version) },
  });
  if (!result.success) {
    failed = true;
    for (const message of result.logs) {
      console.error(message);
    }
    continue;
  }
  // Output name varies with target (main vs main.exe) — take whatever landed
  const produced = readdirSync(tmpDir);
  if (produced.length !== 1) {
    failed = true;
    console.error(`Expected one compiled file, got ${produced.join(', ')}`);
    continue;
  }
  renameSync(join(tmpDir, produced[0]), outfile);
  rmSync(tmpDir, { recursive: true, force: true });
  console.log(`  ${outfile}`);
}

if (failed) {
  process.exit(1);
}

console.log('All binaries compiled.');
