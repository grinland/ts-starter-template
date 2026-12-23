import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { once } from "node:events";

function git(...args) {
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
  "turbo",
  ["run", ...tasks, "--continue=dependencies-successful", "--log-order=grouped", "--force"],
  {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, TURBO_TELEMETRY_DISABLED: "1" },
  },
);
for (const stream of [run.stdout, run.stderr]) {
  stream.pipe(log, { end: false });
  stream.pipe(process.stdout, { end: false });
}
const [code] = await once(run, "close");
log.end();
const result = {
  revision,
  dirty,
  node: process.version,
  tasks,
  exitCode: code ?? 1,
  durationMs: Date.now() - start,
};
writeFileSync("evidence/check.json", JSON.stringify(result, null, 2) + "\n");
process.exitCode = result.exitCode;
