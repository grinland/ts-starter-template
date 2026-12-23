import { readFileSync } from "node:fs";
import { deepStrictEqual, equal, match } from "node:assert/strict";
import { test } from "node:test";
import { inspect, manifestErrors } from "./policy.mjs";

test("concrete inputs and handled failures pass in adapters", () => {
  const valid =
    'import { z } from "zod"; const schema = z.string(); export function parse(value: string) { return schema.safeParse(value); }';
  deepStrictEqual(inspect("src/adapters/index.ts", valid), []);
  deepStrictEqual(inspect("src/domain/index.ts", 'export const url = "https://host/path";'), []);
  deepStrictEqual(
    inspect("src/adapters/index.ts", 'import { readFile } from "node:fs/promises";'),
    [],
  );
});

test("source violations report their rule and line", () => {
  for (const [source, message] of [
    ["function read(value: unknown) {}", "no unknown"],
    ["type Value = any;", "no any"],
    ["throw new Error();", "return a typed failure"],
    ["// @ts-ignore", "no comments"],
    ["/* oxlint-disable */", "no comments"],
    ['export * from "./impl.js";', "no re-exports"],
    ['export {x} from "./impl.js";', "no re-exports"],
    ['import { x } from "./impl.js"; export { x };', "no re-exports"],
    ['import { x } from "./impl.js"; export default x;', "no re-exports"],
    ['import { x } from "unapproved";', "unapproved dependency"],
    ['import("node:fs");', "static imports"],
    ['import { env } from "node:process";', "unapproved dependency"],
    ["process.env.KEY", "environment schema"],
    ['process["env"]', "environment schema"],
    ["z.unknown()", "concrete schema"],
    ["z.any()", "concrete schema"],
    ["schema.parse(raw)", "safeParse"],
  ]) {
    const found = inspect("src/adapters/index.ts", "\n" + source);
    equal(found.length, 1, source);
    match(found[0], new RegExp(`:2 .*${message}`, "u"));
  }
  equal(inspect("src/domain/index.ts", 'import { writeFile } from "node:fs";').length, 1);
});

test("only the documented schema reads the environment", () => {
  const source = "const schema = z.object({PORT: z.string()}); schema.safeParse(process.env);";
  const path = "src/adapters/env.ts";
  deepStrictEqual(inspect(path, source, "PORT=1234"), []);
  for (const example of ["", "PORT=1234\nMISSING=1"]) {
    match(inspect(path, source, example)[0], /match the Zod/u);
  }
  match(inspect(path, "", "")[0], /validate the environment/u);
});

test("reject test modifiers even in bracket notation", () => {
  for (const key of ["skip", "skipIf", "only", "todo", "runIf", "fails", "retry"]) {
    equal(inspect("tests/sample.test.ts", `test["${key}"]("name", work);`).length, 1);
  }
});

test("reject package manager drift, unpinned or unapproved dependencies and unchecked source", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const problems = (changes, files = []) =>
    manifestErrors({ ...pkg, ...changes }, files, pkg.engines.node);
  deepStrictEqual(problems({}, ["pnpm-lock.yaml", "src/main.ts"]), []);
  equal(problems({ packageManager: "yarn" }).length, 1);
  equal(problems({ dependencies: { zod: "latest" } }).length, 1);
  equal(problems({ dependencies: { extra: "1.0.0" } }).length, 1);
  equal(problems({ scripts: { test: "npx foo" } }).length, 1);
  equal(problems({}, ["src/main.js", "package-lock.json", "sub/yarn.lock"]).length, 3);
});
