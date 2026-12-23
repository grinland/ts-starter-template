import { defineConfig } from "vitest/config";
import { seed } from "./tools/seed.ts";

export default defineConfig({
  test: {
    allowOnly: false,
    env: { TEST_SEED: String(seed) },
    expect: { requireAssertions: true },
    fileParallelism: false,
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    isolate: false,
    maxWorkers: 1,
    passWithNoTests: false,
    pool: "forks",
    restoreMocks: true,
    retry: 0,
    sequence: { seed, shuffle: true },
    setupFiles: ["./vitest.setup.ts"],
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
