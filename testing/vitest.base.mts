import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Shared vitest defaults for every package; package configs extend this via mergeConfig().
export default defineConfig({
  // Resolve @rjsf/* workspace imports to TypeScript source via the custom
  // "@rjsf/source" export condition, so tests run against current code with no
  // prerequisite build. The custom name (rather than "development") keeps
  // consumers' dev servers on the published lib/ output.
  resolve: {
    conditions: ['@rjsf/source'],
  },
  // A test in the node environment resolves through Vite's SSR conditions, which `resolve.conditions` doesn't reach
  ssr: { resolve: { conditions: ['@rjsf/source'] } },
  test: {
    // utils and validator tests fail when this is set to true
    clearMocks: false,
    globals: true,
    environment: 'jsdom',
    // A test is CPU-bound, and CI runs more vitest workers than it has CPUs, so a heavy render that takes 0.3 s alone can
    // take longer than the default 5 s there. The first test of a file pays for compiling what it renders on top
    testTimeout: 15_000,
    // resolved against this file, so it works regardless of where a consuming config lives
    setupFiles: [fileURLToPath(new URL('./testSetup.ts', import.meta.url))],
    coverage: {
      provider: 'v8',
    },
  },
});

/** The 100%-coverage gate shared by the packages that enforce it (utils and the validators). */
export function fullCoverage(extraExcludes: string[] = []) {
  return {
    enabled: true,
    reportsDirectory: 'coverage',
    include: ['src/**'],
    exclude: ['node_modules/**', 'test/**', ...extraExcludes],
    thresholds: {
      branches: 100,
      functions: 100,
      lines: 100,
      statements: 100,
    },
  };
}
