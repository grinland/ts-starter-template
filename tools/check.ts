import {
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import process, { env } from "node:process";
import { propertyRuns, seed } from "./seed.ts";
import { fileURLToPath } from "node:url";
import { finished } from "node:stream/promises";
import { once } from "node:events";
import { performance } from "node:perf_hooks";

function git(...args: readonly string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

mkdirSync("evidence", { recursive: true });
const revision = git("rev-parse", "HEAD");
const dirty = git("status", "--porcelain") !== "";
const profile = process.argv.includes("--verify") ? "verify" : "check";
const tasks = [
  "fmt:check",
  "lint",
  "typecheck",
  "architecture",
  "policy",
  "results",
  "proof",
  "build",
  "spec",
];
if (profile === "verify") {
  rmSync("evidence/mutation.json", { force: true });
  tasks.push("mutation");
}
const log = createWriteStream(`evidence/${profile}.log`);
process.stdout.write(`Replay with TEST_SEED=${seed} pnpm run ${profile}\n`);
const start = performance.now();
const run = spawn(
  process.execPath,
  [
    fileURLToPath(import.meta.resolve("turbo")),
    "run",
    ...tasks,
    "--continue=dependencies-successful",
    "--log-order=grouped",
    "--force",
  ],
  {
    env: { ...env, TEST_PROFILE: profile, TEST_SEED: String(seed), TURBO_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
for (const stream of [run.stdout, run.stderr]) {
  stream.pipe(log, { end: false });
  stream.pipe(process.stdout, { end: false });
}
await once(run, "close");
log.end();
await finished(log);
const result = {
  dirty,
  durationMs: Math.round(performance.now() - start),
  exitCode: run.exitCode ?? 1,
  node: process.version,
  profile,
  propertyRuns: propertyRuns[profile],
  revision,
  seed,
  tasks,
};
writeFileSync(`evidence/${profile}.json`, `${JSON.stringify(result, null, 2)}\n`);
if (result.exitCode !== 0) {
  const path = `evidence/failures/${revision}-${seed}`;
  mkdirSync(path, { recursive: true });
  const files = [`${profile}.json`, `${profile}.log`];
  if (profile === "verify" && existsSync("evidence/mutation.json")) {
    files.push("mutation.json");
  }
  for (const file of files) {
    copyFileSync(`evidence/${file}`, `${path}/${file}`);
  }
}
process.exitCode = result.exitCode;
