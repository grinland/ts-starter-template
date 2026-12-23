import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    allowOnly: false,
    expect: { requireAssertions: true },
    fileParallelism: false,
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    isolate: false,
    maxWorkers: 1,
    passWithNoTests: false,
    pool: "forks",
    restoreMocks: true,
    retry: 0,
    sequence: { shuffle: true },
    setupFiles: ["./vitest.setup.ts"],
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
