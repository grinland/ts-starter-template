import { stripVTControlCharacters } from "node:util";
import { deepStrictEqual, equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

function project(root) {
  symlinkSync(resolve("node_modules"), join(root, "node_modules"), "junction");
  mkdirSync(join(root, "tools"));
  for (const file of [
    "tools/public-exports.mjs",
    "tsconfig.json",
    ".oxlintrc.json",
    ".dependency-cruiser.mjs",
    "package.json",
  ]) {
    copyFileSync(file, join(root, file));
  }
  function write(path, source) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }
  function run(command, args, status) {
    const {
      status: actual,
      stdout,
      stderr,
    } = spawnSync(command, args, { cwd: root, encoding: "utf8" });
    equal(actual, status, stdout + stderr);
    return stripVTControlCharacters(stdout + stderr);
  }
  return { write, run };
}

test("module checks distinguish public, private, cyclic and effectful imports", () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "modules-"));
  const { write, run } = project(dir.path);
  const args = ["--config", ".dependency-cruiser.mjs", "src"];
  write("src/main.ts", 'import "./a/index.js";');
  write("src/a/index.ts", 'import "./internal.js"; import "../b/index.js";');
  write("src/b/index.ts", "export const b = 1;");
  write("src/a/internal.ts", "export const a = 1;");
  run("depcruise", args, 0);
  write("src/main.ts", 'import "./a/internal.js";');
  write(
    "src/b/index.ts",
    'import "../a/internal.js"; import "../a/index.js"; import "../adapters/index.js"; import "node:fs";',
  );
  write("src/adapters/index.ts", 'import "./missing.js"; import "../../tests/example.test.js";');
  write("tests/example.test.ts", "export const sample = 1;");
  const problems = run("depcruise", args, 7);
  deepStrictEqual(
    new Set(Array.from(problems.matchAll(/error ([a-z-]+):/gu), (hit) => hit[1])),
    new Set([
      "no-cycles",
      "public-api-only",
      "enter-through-public-api",
      "isolate-effects",
      "node-at-the-edge",
      "resolve-imports",
      "source-only",
    ]),
  );
});

test("the production linter and compiler reject invalid source", () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "lint-"));
  const { write, run } = project(dir.path);
  const file = "src/domain/index.ts";
  const args = ["--type-aware", "--deny-warnings", "src"];
  write(file, "export function read(input: string): string { return input.trim(); }");
  run("oxlint", args, 0);
  run("tsc", ["--noEmit"], 0);
  write(
    file,
    [
      "export const sample = 1 as number;",
      "export const value = process.argv[0];",
      "export function fail(input: string[]): string { return input[0]; }",
      "Promise.resolve(1);",
      'export function choose(kind: "a" | "b"): number { switch(kind) { case "a": return 1; default: return 0; } }',
    ].join("\n"),
  );
  const diagnostics = run("oxlint", args, 1);
  for (const rule of [
    "no-floating-promises",
    "consistent-type-assertions",
    "no-restricted-globals",
    "switch-exhaustiveness-check",
  ]) {
    match(diagnostics, new RegExp(rule, "u"));
  }
  match(run("tsc", ["--noEmit"], 2), /TS2322/u);
});

test("Oxlint allows named public exports and stops a second hop at its source", () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "exports-"));
  const { write, run } = project(dir.path);
  const args = ["--type-aware", "--deny-warnings", "src"];
  write("src/orders/order.ts", "export type Order = string; export const order = 1;");
  write("src/orders/create.ts", "export const create = 2;");
  write(
    "src/orders/index.ts",
    'export { create as make } from "./create.js"; export { type Order, order } from "./order.js";',
  );
  run("oxlint", args, 0);
  write("src/orders/hop.ts", 'export { order } from "./order.js";');
  write("src/orders/index.ts", 'export { order } from "./hop.js";');
  write("src/other/index.ts", 'export { order } from "../orders/index.js";');
  write("src/all/index.ts", 'export * from "./impl.js";');
  write("src/all/impl.ts", "export const value = 1;");
  const diagnostics = run("oxlint", [...args, "--format", "json"], 1);
  const rejected = JSON.parse(diagnostics).diagnostics.filter(({ code }) =>
    code.includes("public-exports"),
  );
  deepStrictEqual(rejected.map(({ filename }) => filename).toSorted(), [
    "src/all/index.ts",
    "src/orders/hop.ts",
    "src/other/index.ts",
  ]);
});
