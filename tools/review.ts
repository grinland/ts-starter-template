import { execFileSync } from "node:child_process";
import process from "node:process";
import { readFileSync } from "node:fs";

const gates =
  /^(?:\.github|tools|scripts|tests?)(?:\/|$)|^[^/]+\.(?:jsonc?|mjs|ts|ya?ml)$|^\.[^/]+$/u;
const sensitive =
  /(?:^|[./_-])(?:auth|authentication|authorization|oauth|money|billing|payments?|goldens?|snapshots?|snap|fixtures?|tests?|spec)(?:[./_-]|$)/iu;

function protectedPath(path: string): boolean {
  return gates.test(path) || sensitive.test(path);
}

export function reviewRequired(paths: readonly string[], body: string): boolean {
  if (!paths.some((path) => protectedPath(path))) {
    return false;
  }
  const note = /^Review note:[ \t]*(.*)$/imu.exec(body)?.[1]?.trim() ?? "";
  return note === "" || /^(?:n\/?a|none|todo|tbd|ok(?:ay)?|[-.]+)[.!]?$/iu.test(note);
}

if (import.meta.main) {
  const changes = execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD", "--"],
    { encoding: "utf8" },
  );
  const paths = changes.split("\0");
  if (reviewRequired(paths, readFileSync(0, "utf8"))) {
    process.stderr.write(
      `Protected files include ${paths.filter((path) => protectedPath(path)).join(", ")}. Add a line to the PR body beginning with "Review note:" explaining what changed and how you verified it.\n`,
    );
    process.exitCode = 1;
  }
}
