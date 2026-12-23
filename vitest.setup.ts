import { afterAll, afterEach, onTestFinished, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { configureGlobal } from "fast-check";
import { join } from "node:path";
import { seed } from "./tools/seed.ts";
import { tmpdir } from "node:os";

configureGlobal({ seed });

const directories = new Set<string>();
const originalCwd = process.cwd();

function remove(directory: string): void {
  rmSync(directory, { force: true, recursive: true });
  directories.delete(directory);
}

export function makeTempDir(): string {
  const directory = mkdtempSync(join(tmpdir(), "test-"));
  directories.add(directory);
  onTestFinished(() => {
    remove(directory);
  });
  return directory;
}

afterEach(() => {
  vi.useRealTimers();
  process.chdir(originalCwd);
});

afterAll(() => {
  for (const directory of directories) {
    remove(directory);
  }
});
