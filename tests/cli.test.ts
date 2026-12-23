import { expect, test } from "vitest";
import { fileURLToPath } from "node:url";
import { makeTempDir } from "../vitest.setup.js";
import { spawnSync } from "node:child_process";

const cli = fileURLToPath(new URL("../dist/main.js", import.meta.url));

function invoke(
  args: readonly string[],
  env: Readonly<NodeJS.ProcessEnv>,
): { status: number | null; stderr: string; stdout: string } {
  const { status, stderr, stdout } = spawnSync(process.execPath, [cli, ...args], {
    cwd: makeTempDir(),
    encoding: "utf8",
    env,
  });
  return { status, stderr, stdout };
}

test("greets a name with the default greeting", () => {
  expect(invoke(["Ada"], {})).toStrictEqual({ status: 0, stderr: "", stdout: "Hello, Ada!\n" });
});

test("uses the configured greeting", () => {
  expect(invoke(["Ada", "Lovelace"], { GREETING: "Hi" })).toStrictEqual({
    status: 0,
    stderr: "",
    stdout: "Hi, Ada Lovelace!\n",
  });
});

test("rejects a missing name", () => {
  expect(invoke([], {})).toStrictEqual({ status: 1, stderr: "Usage: greet <name>\n", stdout: "" });
});

test("rejects invalid configuration", () => {
  expect(invoke(["Ada"], { GREETING: " " })).toStrictEqual({
    status: 1,
    stderr: "GREETING must not be blank\n",
    stdout: "",
  });
});
