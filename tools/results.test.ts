import { deepStrictEqual, match, strictEqual } from "node:assert/strict";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { API } from "typescript/sync";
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
    "export const callback = () => read();",
    "const original = read(); const alias = original; report(alias);",
    "read().map(Math.abs).match(String, String);",
    'read()["match"](String, String);',
    "await okAsync(1).match(String, String);",
    "class Err {} new Err();",
  ];
  const invalid = [
    "read();",
    "[1].forEach(() => read());",
    "[1].forEach(() => { return read(); });",
    "[1].forEach(function () { return read(); });",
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
  verify(
    valid,
    invalid.map((code) => [code, /\.match/u]),
  );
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
      ["export const raw = input();", /raw.*unknown.*safeParse/u],
      ['export const payload = JSON.parse("{}");', /payload.*any.*safeParse/u, /JSON\.parse/u],
      ['export const { label } = JSON.parse("{}");', /label.*any.*safeParse/u, /JSON\.parse/u],
      ["handle((value) => console.log(value));", /value.*unknown.*safeParse/u],
      ["Promise.reject().catch((reason) => console.log(reason));", /reason.*any.*safeParse/u],
      ["try {} catch (problem) { console.log(problem); }", /problem.*unknown.*safeParse/u],
    ],
  );
});

await test("identify unsafe Zod and JSON calls by declaration, including aliases", () => {
  verify(
    [
      'import { z, parse as decode, any as anything } from "zod";',
      'const raw = "1"; const schema = z.string();',
      "schema.safeParse(raw); z.safeParse(schema, raw); await schema.safeParseAsync(raw);",
      "const calculator = { parse: Number, parseAsync: Number, any: Boolean, unknown: Boolean };",
      "calculator.parse(raw); calculator.parseAsync(raw); calculator.any(raw); calculator.unknown(raw);",
      "Date.parse(raw);",
    ],
    [
      ["z.unknown();", /concrete schema/u],
      ["z.any();", /concrete schema/u],
      ["schema.parse(raw);", /safeParse/u],
      ["await schema.parseAsync(raw);", /safeParseAsync/u],
      ['schema["parse"](raw);', /safeParse/u],
      ["const read = schema.parse; read(raw);", /safeParse/u],
      ["const { parseAsync: run } = schema; await run(raw);", /safeParseAsync/u],
      ["decode(schema, raw);", /safeParse/u],
      ["anything();", /concrete schema/u],
      ['z["unknown"]();', /concrete schema/u],
      ["const { parse: json } = JSON; json(raw);", /JSON\.parse/u],
    ],
  );
});

type ViolationCase = readonly [string, Readonly<RegExp>, ...Readonly<RegExp>[]];

function verify(valid: readonly string[], invalid: readonly ViolationCase[]): void {
  using dir = mkdtempDisposableSync("node_modules/.results-");
  const path = join(dir.path, "sample.mts");
  writeFileSync(path, [...valid, ...invalid.map(([code]) => code)].join("\n"));
  using api = new API();
  const { options } = api.parseConfigFile("tsconfig.json");
  using program = api.createProgram([path], options);
  deepStrictEqual(program.getSyntacticDiagnostics(), []);
  deepStrictEqual(program.getSemanticDiagnostics(), []);
  const actual = typeViolations(program, path);
  const expected = invalid.flatMap(([, ...patterns], index) =>
    patterns.map((pattern) => ({ line: valid.length + index + 1, pattern })),
  );
  strictEqual(actual.length, expected.length);
  for (const [index, { line, pattern }] of expected.entries()) {
    strictEqual(actual[index]?.line, line);
    match(actual[index].message, pattern);
  }
}
