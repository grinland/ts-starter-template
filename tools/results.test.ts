import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { API } from "typescript/sync";
import { deepStrictEqual } from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { typeViolations } from "./results.ts";

await test("require handling for inferred, aliased and asynchronous Results", () => {
  const valid = [
    'import { type Result as R, err, okAsync } from "neverthrow";',
    "type Outcome = R<number, string>;",
    "declare function read(): Outcome;",
    "declare function report(result: Outcome): void;",
    "export function forward() { const r = read(); return r; }",
    "export function branch() { const r = read(); if (r.isErr()) return r.error; return r.value; }",
    "const original = read(); const alias = original; report(alias);",
    "read().map(Math.abs).match(String, String);",
    "await okAsync(1).match(String, String);",
    "class Err {} new Err();",
  ];
  const invalid = [
    "read();",
    "void read();",
    "const ignored = read(); void ignored;",
    "const logged = read(); console.log(logged);",
    "read().map(Math.abs);",
    "read().isErr();",
    "void (read().isOk());",
    "console.log(read().isOk());",
    "read().unwrapOr(0);",
    "read().mapErr(String);",
    "read()._unsafeUnwrap();",
    'err("bad");',
    "okAsync(1);",
    "await okAsync(1);",
    "const result = read(); const copy = result; void copy;",
  ];
  verify(valid, invalid);
});

await test("bind concrete values only, including destructured and inferred parameters", () => {
  verify(
    [
      'import { z } from "zod";',
      "declare function input<T>(): T;",
      "declare function handle<T>(callback: (value: T) => void): void;",
      "export const parsed = z.string().safeParse(input());",
      "handle<string>((value) => console.log(value));",
    ],
    [
      "export const raw = input();",
      'export const payload = JSON.parse("{}");',
      'export const { label } = JSON.parse("{}");',
      "handle((value) => console.log(value));",
      "Promise.reject().catch((reason) => console.log(reason));",
      "try {} catch (problem) { console.log(problem); }",
    ],
  );
});

function verify(valid: readonly string[], invalid: readonly string[]): void {
  using dir = mkdtempDisposableSync("node_modules/.results-");
  const path = join(dir.path, "sample.mts");
  writeFileSync(path, [...valid, ...invalid].join("\n"));
  using api = new API();
  const { options } = api.parseConfigFile("tsconfig.json");
  using program = api.createProgram([path], options);
  deepStrictEqual(program.getSyntacticDiagnostics(), []);
  deepStrictEqual(program.getSemanticDiagnostics(), []);
  deepStrictEqual(
    typeViolations(program, path).map(({ line }) => line),
    invalid.map((_, index) => valid.length + index + 1),
  );
}
