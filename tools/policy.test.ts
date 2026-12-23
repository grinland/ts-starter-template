import { type Manifest, inspect, manifestErrors } from "./policy.ts";
import { deepStrictEqual, equal, match } from "node:assert/strict";
import manifest from "../package.json" with { type: "json" };
import { test } from "node:test";

await test("concrete inputs and handled failures pass in adapters", () => {
  const valid =
    'import { z } from "zod"; const schema = z.string(); export function parse(value: string) { return schema.safeParse(value); }';
  deepStrictEqual(inspect("src/adapters/index.ts", valid), []);
  deepStrictEqual(inspect("src/domain/index.ts", 'export const url = "https://host/path";'), []);
  deepStrictEqual(
    inspect("src/adapters/index.ts", 'import { readFile } from "node:fs/promises";'),
    [],
  );
});

await test("source violations report their rule and line", () => {
  const cases: [string, string][] = [
    ["function read(value: unknown) {}", "no unknown"],
    ["type Value = any;", "no any"],
    ["throw new Error();", "return a typed failure"],
    ["// @ts-ignore", "no comments"],
    ["/* oxlint-disable */", "no comments"],
    ['export * from "./impl.js";', "re-export"],
    ['import { x } from "./impl.js"; export { x };', "re-export"],
    ['import { x } from "./impl.js"; export default x;', "re-export"],
    ['import { x } from "unapproved";', "unapproved dependency"],
    ['import("node:fs");', "static imports"],
    ['import { env } from "node:process";', "unapproved dependency"],
    ["process.env.KEY", "environment schema"],
    ['process["env"]', "environment schema"],
    ["z.unknown()", "concrete schema"],
    ["z.any()", "concrete schema"],
    ["schema.parse(raw)", "safeParse"],
  ];
  for (const [source, message] of cases) {
    const found = inspect("src/adapters/index.ts", `\n${source}`);
    equal(found.length, 1, source);
    match(found[0] ?? "", new RegExp(`:2 .*${message}`, "u"));
  }
  equal(inspect("src/domain/index.ts", 'import { writeFile } from "node:fs";').length, 1);
});

await test("only the documented schema reads the environment", () => {
  const source = "const schema = z.object({PORT: z.string()}); schema.safeParse(process.env);";
  const path = "src/adapters/env.ts";
  deepStrictEqual(inspect(path, source, "PORT=1234"), []);
  for (const example of ["", "HOST=localhost", "PORT=1234\nMISSING=1"]) {
    match(inspect(path, source, example)[0] ?? "", /match the Zod/u);
  }
  match(inspect(path, source.replace("PORT", "[key]"), "key=1234")[0] ?? "", /match the Zod/u);
  match(inspect(path, "", "")[0] ?? "", /validate the environment/u);
});

await test("reject test modifiers even in bracket notation", () => {
  for (const key of ["skip", "skipIf", "only", "todo", "runIf", "fails", "retry"]) {
    equal(inspect("tests/sample.test.ts", `test["${key}"]("name", work);`).length, 1);
  }
});

function problems(changes: Partial<Manifest>, files: readonly string[] = []): string[] {
  return manifestErrors({ ...manifest, ...changes }, files, manifest.engines.node);
}

await test("reject package manager drift, unpinned or unapproved dependencies and unchecked source", () => {
  deepStrictEqual(problems({}, ["pnpm-lock.yaml", "src/main.ts", "tools/policy.ts"]), []);
  equal(problems({ packageManager: "yarn" }).length, 1);
  equal(problems({ dependencies: { zod: "latest" } }).length, 1);
  equal(problems({ dependencies: { extra: "1.0.0" } }).length, 1);
  equal(problems({ scripts: { test: "npx foo" } }).length, 1);
  for (const file of ["tools/check.js", "tools/sub/other.mjs", "tools/test.cjs"]) {
    deepStrictEqual(problems({}, [file]), [`Outside the TypeScript project: ${file}`]);
  }
  equal(problems({}, ["src/main.js", "package-lock.json", "sub/yarn.lock"]).length, 3);
});

await test("a public entry can name local implementations exactly one hop away", () => {
  const entry = "src/orders/index.ts";
  for (const source of [
    'export { x } from "./impl.js";',
    'export { makeOrder, type Order } from "./order.js";',
    'export type { Order as Purchase } from "./types/order.js";',
    'export { create as makeOrder } from "./create.js";',
    "const local = 1; export { local };",
  ]) {
    deepStrictEqual(inspect(entry, source), []);
  }
  const direct = 'export { order } from "./order.js";';
  for (const path of [
    "index.ts",
    "src/index.ts",
    "src/orders/internal.ts",
    "src/orders/nested/index.ts",
    "tests/orders/index.ts",
  ]) {
    match(inspect(path, direct)[0] ?? "", /re-export/u);
  }
  for (const source of [
    'export * from "./order.js";',
    'export * as api from "./order.js";',
    'export { default as order } from "./order.js";',
    'export { order as default } from "./order.js";',
    'export { order } from "./index.js";',
    'export type { Order } from "./index.ts";',
    'export { order } from "./order.test.js";',
    'import { order } from "./order.js"; export default (order);',
    'export type { Order } from "../other/index.js";',
    'export { order } from "./../other/order.js";',
    'export { order } from "./inner/../../other/order.js";',
    'export { z } from "zod";',
    'import { order as local } from "./order.js"; export { local as order };',
    'import { order } from "./order.js"; export default order;',
  ]) {
    match(inspect(entry, source)[0] ?? "", /re-export/u);
  }
});
