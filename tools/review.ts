import { execFileSync } from "node:child_process";
import process from "node:process";
import { readFileSync } from "node:fs";

const gates =
  /^(?:\.github|tools|scripts|tests?)(?:\/|$)|^[^/]+\.(?:jsonc?|mjs|ts|ya?ml)$|^\.[^/]+$/u;
const sensitive =
  /(?:^|[./_-])(?:auth|authentication|authorization|oauth|money|billing|payments?|goldens?|snapshots?|snap|fixtures?|tests?|spec)(?:[./_-]|$)/iu;

export function reviewRequired(paths: readonly string[], body: string): boolean {
  if (!paths.some((path) => gates.test(path) || sensitive.test(path))) {
    return false;
  }
  const note = /^Review note:[ \t]*(.*)$/imu.exec(body)?.[1]?.trim() ?? "";
  return note === "" || /^(?:n\/?a|none|todo|tbd|[-.]+)$/iu.test(note);
}

if (import.meta.main) {
  const changes = execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD", "--"],
    { encoding: "utf8" },
  );
  if (reviewRequired(changes.split("\0"), readFileSync(0, "utf8"))) {
    process.stderr.write(
      "Add a 'Review note:' line to the PR body explaining the protected change and its verification.\n",
    );
    process.exitCode = 1;
  }
}
