import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@zwift-log-parser/core': path.resolve(__dirname, 'core/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['{core,cli}/src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage',
      reporter: ['text', 'lcov', 'cobertura'],
      // Entrypoint and barrel files are never imported by tests
      include: [
        'cli/src/**/*.{ts,tsx}',
        'core/src/**/*.ts',
        '!cli/src/main.tsx',
        '!core/src/index.ts',
      ],
      // Per-file thresholds, enforced by vitest (mirrors angular-cli-netcore-ngrx-starter)
      thresholds: {
        perFile: true,
        lines: 80,
        statements: 80,
        functions: 60,
        branches: 70,
      },
    },
  },
});
