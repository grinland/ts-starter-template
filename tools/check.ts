import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import process, { env } from "node:process";
import { fileURLToPath } from "node:url";
import { finished } from "node:stream/promises";
import { once } from "node:events";

function git(...args: readonly string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

mkdirSync("evidence", { recursive: true });
const revision = git("rev-parse", "HEAD");
const dirty = git("status", "--porcelain") !== "";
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
const log = createWriteStream("evidence/check.log");
const start = Date.now();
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
    env: { ...env, TURBO_TELEMETRY_DISABLED: "1" },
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
  durationMs: Date.now() - start,
  exitCode: run.exitCode ?? 1,
  node: process.version,
  revision,
  tasks,
};
writeFileSync("evidence/check.json", `${JSON.stringify(result, null, 2)}\n`);
process.exitCode = result.exitCode;
