import {
  type CallExpression,
  type MemberExpression,
  type ObjectPropertyKind,
  Visitor,
  parseSync,
} from "oxc-parser";
import { type Position, type Tree, checkExports } from "./public-exports.ts";
import { execFileSync } from "node:child_process";
import { isBuiltin } from "node:module";
import manifest from "../package.json" with { type: "json" };
import { parseEnv } from "node:util";
import process from "node:process";
import { readFileSync } from "node:fs";

type Fields = Readonly<Record<string, string>>;
type Manifest = Readonly<{
  dependencies: Fields;
  devDependencies: Fields;
  engines: Readonly<{ node: string; pnpm: string }>;
  packageManager: string;
  scripts: Fields;
  type: string;
}>;

const runtime = new Set(["neverthrow", "zod"]);
const envFile = "src/adapters/env.ts";
const forbiddenLocks =
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?)$/u;
const disabled = new Set(["skip", "skipIf", "todo", "only", "runIf", "fails", "retry"]);

function propertyName(node: Tree<MemberExpression | ObjectPropertyKind>): string | undefined {
  if (node.type === "SpreadElement") {
    return undefined;
  }
  const key = node.type === "Property" ? node.key : node.property;
  if (!node.computed && (key.type === "Identifier" || key.type === "PrivateIdentifier")) {
    return key.name;
  }
  return key.type === "Literal" && typeof key.value === "string" ? key.value : undefined;
}

function inspect(path: string, source: string, example = ""): string[] {
  const { program, comments, errors } = parseSync(path, source);
  const findings: string[] = [];
  function reject(node: Position, rule: string): void {
    const line = source.slice(0, node.start).split("\n").length;
    findings.push(`${path}:${line} ${rule}`);
  }
  for (const error of errors) {
    reject(program, error.message);
  }
  for (const comment of comments) {
    reject(comment, "no comments or suppressions");
  }
  const production = path.startsWith("src/") && !path.endsWith(".test.ts");
  const edge = path.startsWith("src/adapters/");
  const test = /\.test\.(?:ts|mjs)$/u.test(path);
  checkExports(path, program, reject);
  const validated = new Set<number>();
  const schemaKeys = new Map<string, (string | undefined)[]>();
  for (const node of program.body) {
    if (node.type === "ImportDeclaration") {
      const name = node.source.value;
      const allowed =
        name.startsWith(".") ||
        runtime.has(name) ||
        (edge && isBuiltin(name) && !/^(?:node:)?process$/u.test(name));
      if (production && !allowed) {
        reject(node, "unapproved dependency");
      }
    }
    if (path === envFile && node.type === "VariableDeclaration") {
      for (const { id, init } of node.declarations) {
        if (
          id.type === "Identifier" &&
          init?.type === "CallExpression" &&
          init.callee.type === "MemberExpression" &&
          propertyName(init.callee) === "object" &&
          init.arguments[0]?.type === "ObjectExpression"
        ) {
          schemaKeys.set(id.name, init.arguments[0].properties.map(propertyName));
        }
      }
    }
  }
  new Visitor({
    CallExpression(node: Tree<CallExpression>) {
      const { callee } = node;
      if (callee.type !== "MemberExpression") {
        return;
      }
      const method = propertyName(callee);
      if (
        method !== undefined &&
        ["any", "unknown", "parse", "parseAsync"].includes(method) &&
        path.endsWith(".ts")
      ) {
        reject(node, "use a concrete schema and safeParse");
      }
      const input = node.arguments[0];
      if (
        path === envFile &&
        method === "safeParse" &&
        input?.type === "MemberExpression" &&
        input.object.type === "Identifier" &&
        input.object.name === "process" &&
        propertyName(input) === "env"
      ) {
        const keys =
          callee.object.type === "Identifier" ? schemaKeys.get(callee.object.name) : undefined;
        const documented = Object.keys(parseEnv(example));
        if (
          keys === undefined ||
          keys.length !== documented.length ||
          !documented.every((key) => keys.includes(key))
        ) {
          reject(node, "match the Zod environment keys to .env.example");
        }
        validated.add(input.start);
      }
    },
    ImportExpression(node: Position) {
      if (production) {
        reject(node, "use static imports");
      }
    },
    MemberExpression(node: Tree<MemberExpression>) {
      const key = propertyName(node);
      if (test && key !== undefined && disabled.has(key)) {
        reject(node, "no skipped, focused or retried tests");
      }
      if (
        node.object.type === "Identifier" &&
        node.object.name === "process" &&
        path.endsWith(".ts") &&
        (key === "env" || key === undefined) &&
        !validated.has(node.start)
      ) {
        reject(node, "pass process.env directly to the environment schema");
      }
    },
    TSAnyKeyword(node: Position) {
      reject(node, "no any");
    },
    TSUnknownKeyword(node: Position) {
      reject(node, "no unknown");
    },
    ThrowStatement(node: Position) {
      reject(node, "return a typed failure");
    },
  }).visit(program);
  if (path === envFile && validated.size !== 1) {
    reject(program, "validate the environment once");
  }
  return findings;
}

function manifestErrors(pkg: Manifest, files: readonly string[], nodeVersion: string): string[] {
  const failures: string[] = [];
  if (
    pkg.type !== "module" ||
    pkg.engines.node !== nodeVersion ||
    pkg.packageManager !== `pnpm@${pkg.engines.pnpm}` ||
    Object.values({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.engines }).some(
      (version) => !/^\d+\.\d+\.\d+$/u.test(version),
    )
  ) {
    failures.push("Use ESM and exact Node, pnpm and dependency versions.");
  }
  if (Object.keys(pkg.dependencies).some((name) => !runtime.has(name))) {
    failures.push("Unapproved runtime dependency.");
  }
  for (const [name, script] of Object.entries(pkg.scripts)) {
    if (/\b(?:npx|npm|yarn|bun|pnpx)\b/u.test(script)) {
      failures.push(`Use pnpm in ${name}.`);
    }
  }
  for (const path of files) {
    if (forbiddenLocks.test(path)) {
      failures.push(`Unexpected lockfile: ${path}`);
    }
    if (/^(?:src|tests|tools)\/.*\.[cm]?[jt]sx?$/u.test(path) && !path.endsWith(".ts")) {
      failures.push(`Outside the TypeScript project: ${path}`);
    }
  }
  return failures;
}

function read(path: string): string {
  return readFileSync(path, "utf8");
}

if (import.meta.main) {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  const findings = manifestErrors(manifest, files, read(".node-version").trim());
  const example = read(".env.example");
  for (const path of files.filter((file) => /\.[cm]?[tj]sx?$/u.test(file))) {
    findings.push(...inspect(path, read(path), example));
  }
  if (findings.length > 0) {
    process.stderr.write(`${findings.join("\n")}\n`);
    process.exitCode = 1;
  }
}

export { inspect, type Manifest, manifestErrors };
