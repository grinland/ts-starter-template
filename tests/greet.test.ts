import { assert, constantFrom, property, string } from "fast-check";
import { err, ok } from "neverthrow";
import { expect, test } from "vitest";
import { greet } from "../src/domain/index.js";

test("trims a name without changing its spelling", () => {
  expect(greet({ greeting: "Hi", name: "  Zoë  " })).toStrictEqual(ok("Hi, Zoë!"));
});

test("rejects a blank name", () => {
  expect(greet({ greeting: "Hi", name: "  " })).toStrictEqual(err({ kind: "invalid-name" }));
});

test("rejects a tab alone", () => {
  expect(greet({ greeting: "Hi", name: "\t" })).toStrictEqual(err({ kind: "invalid-name" }));
});

test("surrounding whitespace never changes a greeting or makes a blank name valid", async () => {
  const padding = string({ unit: constantFrom(" ", "\t", "\n", "\u00A0", "\u3000") });
  await assert(
    property(padding, string({ unit: "grapheme" }), padding, (left, raw, right) => {
      const name = raw.trim();
      const expected = name === "" ? err({ kind: "invalid-name" }) : ok(`Hi, ${name}!`);
      expect(greet({ greeting: "Hi", name: `${left}${raw}${right}` })).toStrictEqual(expected);
    }),
  );
});
