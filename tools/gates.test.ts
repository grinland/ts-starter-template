import {
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { deepStrictEqual, equal, match } from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { env } from "node:process";
import manifest from "../package.json" with { type: "json" };
import { spawnSync } from "node:child_process";
import { stripVTControlCharacters } from "node:util";
import { test } from "node:test";
import { tmpdir } from "node:os";

const [linter, ...lintArgs] = manifest.scripts.lint.split(" ");
equal(linter, "oxlint");

type Project = {
  readonly run: (command: string, args: readonly string[], status: number) => string;
  readonly write: (path: string, source: string) => void;
};

function project(root: string): Project {
  symlinkSync(resolve("node_modules"), join(root, "node_modules"), "junction");
  mkdirSync(join(root, "tools"));
  for (const file of [
    "tools/public-exports.ts",
    "tsconfig.json",
    ".oxlintrc.json",
    ".dependency-cruiser.mjs",
    "package.json",
  ]) {
    copyFileSync(file, join(root, file));
  }
  function write(path: string, source: string): void {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }
  function run(command: string, args: readonly string[], status: number): string {
    const binary = resolve("node_modules", ".bin", command);
    const {
      status: actual,
      stdout,
      stderr,
    } = spawnSync(binary, args, { cwd: root, encoding: "utf8" });
    const output = stripVTControlCharacters(`${stdout}${stderr}`);
    equal(actual, status, output);
    return output;
  }
  return { run, write };
}

await test("module checks distinguish public, private, cyclic and effectful imports", () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "modules-"));
  const { write, run } = project(dir.path);
  const [cruiser, ...args] = manifest.scripts.architecture.split(" && ")[0]?.split(" ") ?? [];
  equal(cruiser, "depcruise");
  write("tests/example.test.ts", "export const sample = 1;");
  write("src/main.ts", 'import "./a/index.js";');
  write("src/a/index.ts", 'import "./internal.js"; import "../b/index.js";');
  write("src/b/index.ts", "export const b = 1;");
  write("src/a/internal.ts", "export const a = 1;");
  run(cruiser, args, 0);
  write("src/main.ts", 'import "./a/internal.js";');
  write(
    "src/b/index.ts",
    'import "../a/internal.js"; import "../a/index.js"; import "../adapters/index.js"; import "node:fs";',
  );
  write("src/adapters/index.ts", 'import "./missing.js"; import "../../tests/example.test.js";');
  const expected = new Set([
    "no-cycles",
    "public-api-only",
    "enter-through-public-api",
    "isolate-effects",
    "node-at-the-edge",
    "resolve-imports",
    "source-only",
  ]);
  const problems = run(cruiser, args, expected.size);
  const violations = problems.matchAll(/error ([a-z-]+):/gu);
  const rules = Array.from(violations, (hit: readonly string[]) => hit[1]);
  deepStrictEqual(new Set(rules), expected);
  match(problems, /Break the cycle/u);
  match(problems, /Import through/u);
  match(problems, /Move I\/O/u);
});

await test("the production linter and compiler reject invalid application and tool code", () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "lint-"));
  const { write, run } = project(dir.path);
  const file = "src/domain/index.ts";
  const tool = "tools/probe.ts";
  const args = [...lintArgs, "--format", "unix"];
  write("tools/.oxlintrc.json", "{}");
  const valid = "export function read(input: string): string { return input.trim(); }";
  write("src/adapters/index.ts", "export function now(): number { return Date.now(); }");
  write(file, valid);
  write(tool, valid);
  run("oxlint", args, 0);
  run("tsc", ["--noEmit"], 0);
  const invalid = [
    "const sample = 1 as number;",
    "const value = process.argv[0];",
    "function fail(input: readonly string[]): string { return input[0]; }",
    "Promise.resolve(1);",
    'function choose(kind: "a" | "b"): number { switch(kind) { case "a": return 1; default: return 0; } }',
    "export { choose, fail, sample, value };",
  ].join("\n");
  const effects = [
    "Date.now()",
    "new Date()",
    "Math.random()",
    'Math["random"]()',
    "crypto.randomUUID()",
    "performance.now()",
    "setTimeout(String, 1)",
  ];
  write(file, [invalid, ...effects.map((value) => `String(${value});`)].join("\n"));
  write(tool, invalid);
  const diagnostics = run("oxlint", args, 1).split("\n");
  for (const path of [file, tool]) {
    const issues = diagnostics.filter((line) => line.startsWith(`${path}:`)).join("\n");
    match(issues, /\(no-floating-promises\)/u);
    match(issues, /\(consistent-type-assertions\)/u);
    match(issues, /\(switch-exhaustiveness-check\)/u);
    match(issues, /\(no-restricted-globals\)/u);
    match(issues, /Read process data in src\/adapters/u);
  }
  match(diagnostics.join("\n"), /Read the clock in src\/adapters/u);
  for (const [index, effect] of effects.entries()) {
    const line = invalid.split("\n").length + index + 1;
    const issue = diagnostics.find(
      (entry) => entry.startsWith(`${file}:${line}:`) && entry.includes("no-restricted-"),
    );
    equal(issue !== undefined, true, effect);
  }
  const errors = run("tsc", ["--noEmit", "--pretty", "false"], 2);
  match(errors, /^src\/domain\/index\.ts\(.*error TS2322/mu);
  match(errors, /^tools\/probe\.ts\(.*error TS2322/mu);
});

await test("Oxlint allows named public exports and stops a second hop at its source", () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "exports-"));
  const { write, run } = project(dir.path);
  write("src/orders/order.ts", "export type Order = string; export const order = 1;");
  write("src/orders/create.ts", "export const create = 2;");
  write("src/orders/v1.1/impl.ts", "export const version = 2;");
  write(
    "src/orders/total.ts",
    'import { order } from "./order.js";\n\nexport const total = order + 1;',
  );
  write(
    "src/orders/index.ts",
    'export { create as make } from "./create.js"; export { type Order, order } from "./order.js"; export { version } from "./v1.1/impl.js";',
  );
  run("oxlint", lintArgs, 0);
  write("src/orders/hop.ts", 'export { order } from "./order.js";');
  write("src/orders/alias.ts", 'import { order } from "./order.js";\n\nexport const copy = order;');
  write(
    "src/orders/namespace.ts",
    'import * as api from "./order.js";\n\nexport default api.order;',
  );
  write(
    "src/orders/indirect.ts",
    'import * as api from "./order.js";\n\nconst alias = api; export { alias };',
  );
  write("src/orders/index.ts", 'export { order } from "./hop.js";');
  write("src/other/index.ts", 'export { order } from "../orders/index.js";');
  write("src/all/index.ts", 'export * from "./impl.js";');
  write("src/all/impl.ts", "export const value = 1;");
  const diagnostics = run("oxlint", [...lintArgs, "--format", "unix"], 1);
  const rejected = diagnostics
    .split("\n")
    .filter((line) => line.includes("[Error/starter(public-exports)]"))
    .map((line) => line.slice(0, line.indexOf(":")));
  deepStrictEqual(rejected.toSorted(), [
    "src/all/index.ts",
    "src/orders/alias.ts",
    "src/orders/hop.ts",
    "src/orders/indirect.ts",
    "src/orders/namespace.ts",
    "src/other/index.ts",
  ]);
  match(diagnostics, /Move the re-export to src\/orders\/index\.ts/u);
  match(diagnostics, /Import from the owning module/u);
  match(diagnostics, /export \{ value \} from "\.\/value\.js"/u);
});

await test("tool startup explains how to reproduce a valid run", () => {
  const cases = [
    { TEST_PROFILE: "verify", TEST_SEED: "0", status: 0 },
    { TEST_PROFILE: "check", TEST_SEED: "2147483647", status: 0 },
    { TEST_PROFILE: "check", TEST_SEED: "2147483648", status: 1 },
    { TEST_PROFILE: "check", TEST_SEED: "invalid", status: 1 },
    { TEST_PROFILE: "skip", TEST_SEED: "42", status: 1 },
  ];
  for (const { status, ...values } of cases) {
    const run = spawnSync(process.execPath, ["tools/seed.ts"], {
      encoding: "utf8",
      env: { ...values },
    });
    equal(run.status, status, run.stderr);
    if (status === 1) {
      match(run.stderr, /TEST_SEED.*0.*2147483647/u);
      match(run.stderr, /TEST_PROFILE.*check.*verify/u);
    }
  }
});

await test("installation accepts pnpm and tells other clients how to install", () => {
  for (const client of ["pnpm/test", "npm/test", "yarn/test", ""]) {
    const run = spawnSync(manifest.scripts.preinstall, {
      encoding: "utf8",
      env: { PATH: env["PATH"], npm_config_user_agent: client },
      shell: true,
    });
    if (client === "pnpm/test") {
      equal(run.status, 0, run.stderr);
    } else {
      equal(run.status, 1, run.stderr);
      match(run.stderr, /pnpm install/u);
    }
  }
});
