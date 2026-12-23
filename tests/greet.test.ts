import { err, ok } from "neverthrow";
import { expect, test } from "vitest";
import { greet } from "../src/domain/index.js";

test("trims a name without changing its spelling", () => {
  expect(greet({ greeting: "Hi", name: "  Zoë  " })).toStrictEqual(ok("Hi, Zoë!"));
});

test("rejects a blank name", () => {
  expect(greet({ greeting: "Hi", name: "  " })).toStrictEqual(err({ kind: "invalid-name" }));
});
