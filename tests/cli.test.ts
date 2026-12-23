import { expect, onTestFinished, test } from "vitest";
import { fileURLToPath } from "node:url";
import { makeTempDir } from "../vitest.setup.js";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

const cli = fileURLToPath(new URL("../dist/main.js", import.meta.url));

async function invoke(
  args: readonly string[],
  env: Readonly<NodeJS.ProcessEnv>,
  cwd = makeTempDir(),
): Promise<{ status: number | null; stderr: string; stdout: string }> {
  const run = new AbortController();
  onTestFinished(() => {
    run.abort();
  });
  const child = spawn(process.execPath, [cli, ...args], { cwd, env, signal: run.signal });
  const [stdout, stderr] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    once(child, "close"),
  ]);
  return { status: child.exitCode, stderr, stdout };
}

test("greets a name with the default greeting", async () => {
  expect(await invoke(["Ada"], {})).toStrictEqual({
    status: 0,
    stderr: "",
    stdout: "Hello, Ada!\n",
  });
});

test("uses the configured greeting", async () => {
  expect(await invoke(["Ada", "Lovelace"], { GREETING: "Hi" })).toStrictEqual({
    status: 0,
    stderr: "",
    stdout: "Hi, Ada Lovelace!\n",
  });
});

test("rejects a missing name", async () => {
  expect(await invoke([], {})).toStrictEqual({
    status: 1,
    stderr: "Usage: greet <name>\n",
    stdout: "",
  });
});

test("rejects invalid configuration", async () => {
  expect(await invoke(["Ada"], { GREETING: " " })).toStrictEqual({
    status: 1,
    stderr: "GREETING must not be blank\n",
    stdout: "",
  });
});

test("concurrent instances keep their configuration and output isolated", async () => {
  const first = makeTempDir();
  const second = makeTempDir();
  expect(first).not.toBe(second);
  const outputs = await Promise.all([
    invoke(["Ada"], { GREETING: "Hi" }, first),
    invoke(["Lin"], { GREETING: "Hola" }, second),
  ]);
  expect(outputs).toStrictEqual([
    { status: 0, stderr: "", stdout: "Hi, Ada!\n" },
    { status: 0, stderr: "", stdout: "Hola, Lin!\n" },
  ]);
});
