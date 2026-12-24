import { type Manifest, inspect, manifestErrors } from "./policy.ts";
import { deepStrictEqual, equal, match } from "node:assert/strict";
import manifest from "../package.json" with { type: "json" };
import { test } from "node:test";

function oneIssue(issues: readonly string[]): string {
  equal(issues.length, 1);
  return issues[0] ?? "";
}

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
    ["function read(value: unknown) {}", "unknown.*concrete type"],
    ["type Value = any;", "any.*concrete type"],
    ["throw new Error();", "return err"],
    ["// @ts-ignore", "Remove.*suppression"],
    ["/* oxlint-disable */", "Remove.*suppression"],
    ['export * from "./impl.js";', "re-export"],
    ['import { x } from "./impl.js"; export { x };', "re-export"],
    ['import { x } from "./impl.js"; export default x;', "re-export"],
    ['import { x } from "unapproved";', "unapproved.*Use"],
    ['import("node:fs");', "static import"],
    ['import { env } from "node:process";', "node:process.*src/adapters/env.ts"],
    ["process.env.KEY", "src/adapters/env.ts"],
    ['process["env"]', "src/adapters/env.ts"],
    ["const { env: config } = process;", "src/adapters/env.ts"],
    ['const { ["env"]: config } = process;', "src/adapters/env.ts"],
    ["const alias = process; alias.env.KEY;", "src/adapters/env.ts"],
    ["globalThis.process.env.KEY", "src/adapters/env.ts"],
  ];
  for (const [source, message] of cases) {
    const found = inspect("src/adapters/index.ts", `\n${source}`);
    equal(found.length, 1, source);
    match(found[0] ?? "", new RegExp(`:2 .*${message}`, "u"));
  }
  match(
    oneIssue(inspect("src/domain/index.ts", 'import { writeFile } from "node:fs";')),
    /Move node:fs.*src\/adapters/u,
  );
  deepStrictEqual(inspect("src/adapters/index.ts", "const { argv } = process;"), []);
});

await test("only the documented schema reads the environment", () => {
  const source = "const schema = z.object({PORT: z.string()}); schema.safeParse(process.env);";
  const path = "src/adapters/env.ts";
  deepStrictEqual(inspect(path, source, "PORT=1234"), []);
  match(inspect(path, source, "")[0] ?? "", /\.env\.example.*add PORT/u);
  match(inspect(path, source, "HOST=localhost")[0] ?? "", /add PORT.*remove HOST/u);
  match(inspect(path, source, "PORT=1234\nMISSING=1")[0] ?? "", /remove MISSING/u);
  match(inspect(path, source.replace("PORT", "[key]"), "key=1234")[0] ?? "", /literal keys/u);
  match(inspect(path, "", "")[0] ?? "", /safeParse\(process.env\).*once/u);
});

await test("reject test modifiers even in bracket notation", () => {
  for (const key of ["skip", "skipIf", "only", "todo", "runIf", "fails", "retry"]) {
    equal(inspect("tests/sample.test.ts", `test["${key}"]("name", work);`).length, 1);
  }
});

await test("distinguish disabled tests from application methods and test data", () => {
  const path = "tests/sample.test.ts";
  for (const source of [
    "await client.retry(); const task = item.todo; list.skip(1);",
    'test("works", { skip: false, retry: 0 }, work);',
    'test.each([{skip: true}])("item", work);',
    'test.each([user])("normal", item => item.retry());',
    'test("normal", ctx => ctx.expect(1)); test.each([user])("valid", ctx => ctx.retry());',
    'test("normal", ({expect}) => expect(1));',
    'const item = { skip: true }; test("works", () => save(item));',
    'import { test as spec } from "vitest"; spec("works", work);',
  ]) {
    deepStrictEqual(inspect(path, source), [], source);
  }
  for (const source of [
    'test("disabled", { skip: true }, work);',
    'import { it as spec } from "vitest"; spec.only("focused", work);',
    'import * as v from "vitest"; v.it("retried", { retry: 1 }, work);',
    'import run from "node:test"; run("later", { todo: "later" }, work);',
    'describe("suite", { only: true }, work);',
    'test("disabled", (ctx) => ctx.skip());',
    'test("disabled", ({skip}) => skip());',
    'const {only: focused} = test; focused("focused", work);',
    'const options = { skip: true }; it("disabled", options, work);',
    'const spec = test; spec.runIf(condition)("sometimes", work);',
    'test.each([1]).only("focused", work);',
  ]) {
    const found = inspect(path, source);
    equal(found.length, 1, source);
    match(found[0] ?? "", /Remove.*run.*test/u);
  }
});

function problems(changes: Partial<Manifest>, files: readonly string[] = []): string[] {
  return manifestErrors({ ...manifest, ...changes }, files, manifest.engines.node);
}

await test("reject package manager drift, unpinned or unapproved dependencies and unchecked source", () => {
  deepStrictEqual(problems({}, ["pnpm-lock.yaml", "src/main.ts", "tools/policy.ts"]), []);
  match(oneIssue(problems({ packageManager: "yarn" })), /Set packageManager to pnpm@/u);
  match(oneIssue(problems({ type: "commonjs" })), /Set.*type.*module/u);
  match(
    oneIssue(problems({ engines: { ...manifest.engines, node: "0.0.1" } })),
    /engines.node.*\.node-version/u,
  );
  match(oneIssue(problems({ dependencies: { zod: "latest" } })), /Pin dependencies.zod.*exact/u);
  match(
    oneIssue(problems({ dependencies: { extra: "1.0.0" } })),
    /Remove.*extra.*neverthrow.*zod/u,
  );
  deepStrictEqual(problems({ scripts: { convert: "node tools/yarn-converter.ts" } }), []);
  for (const command of [
    "npx foo",
    "yarn test",
    "node tools/run.ts && npm run lint",
    "bun install",
  ]) {
    match(oneIssue(problems({ scripts: { test: command } })), /scripts.test.*pnpm/u);
  }
  for (const file of ["tools/check.js", "tools/sub/other.mjs", "tools/test.cjs"]) {
    deepStrictEqual(problems({}, [file]), [`Convert ${file} to .ts so TypeScript checks it.`]);
  }
  equal(problems({}, ["src/main.js", "package-lock.json", "sub/yarn.lock"]).length, 3);
  match(oneIssue(problems({}, ["yarn.lock"])), /Remove yarn.lock.*pnpm install/u);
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
