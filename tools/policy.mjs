import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { parseEnv } from "node:util";
import { parseSync, Visitor } from "oxc-parser";

const runtime = new Set(["neverthrow", "zod"]);
const envFile = "src/adapters/env.ts";
const forbiddenLocks =
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?)$/u;
const disabled = new Set(["skip", "skipIf", "todo", "only", "runIf", "fails", "retry"]);

function member(node) {
  return node.computed ? node.property.value : node.property.name;
}

export function inspect(path, source, example = "") {
  const { program, comments, errors } = parseSync(path, source);
  const findings = [];
  function reject(node, rule) {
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
  const imports = new Set();
  const validated = new Set();
  const schemaKeys = new Map();
  for (const node of program.body) {
    if (node.type === "ImportDeclaration") {
      for (const entry of node.specifiers) {
        imports.add(entry.local.name);
      }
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
          init?.type === "CallExpression" &&
          init.callee.property?.name === "object" &&
          init.arguments[0]?.type === "ObjectExpression"
        ) {
          schemaKeys.set(
            id.name,
            init.arguments[0].properties.map((key) => key.key?.name ?? key.key?.value),
          );
        }
      }
    }
  }
  new Visitor({
    TSUnknownKeyword: (node) => reject(node, "no unknown"),
    TSAnyKeyword: (node) => reject(node, "no any"),
    ThrowStatement: (node) => reject(node, "return a typed failure"),
    ExportAllDeclaration: (node) => reject(node, "no re-exports"),
    ExportNamedDeclaration(node) {
      if (node.source || node.specifiers.some((item) => imports.has(item.local.name))) {
        reject(node, "no re-exports");
      }
    },
    ExportDefaultDeclaration(node) {
      if (imports.has(node.declaration.name)) {
        reject(node, "no re-exports");
      }
    },
    ImportExpression(node) {
      if (production) {
        reject(node, "use static imports");
      }
    },
    CallExpression(node) {
      const { callee } = node;
      if (callee.type !== "MemberExpression") {
        return;
      }
      const method = member(callee);
      if (["any", "unknown", "parse", "parseAsync"].includes(method) && path.endsWith(".ts")) {
        reject(node, "use a concrete schema and safeParse");
      }
      const input = node.arguments[0];
      if (
        path === envFile &&
        method === "safeParse" &&
        input?.object?.name === "process" &&
        member(input) === "env"
      ) {
        const keys = schemaKeys.get(callee.object.name);
        const documented = Object.keys(parseEnv(example)).toSorted();
        if (
          !keys ||
          keys.includes(undefined) ||
          JSON.stringify(keys.toSorted()) !== JSON.stringify(documented)
        ) {
          reject(node, "match the Zod environment keys to .env.example");
        }
        validated.add(input.start);
      }
    },
    MemberExpression(node) {
      const key = member(node);
      if (test && disabled.has(key)) {
        reject(node, "no skipped, focused or retried tests");
      }
      if (
        node.object.name === "process" &&
        path.endsWith(".ts") &&
        (key === "env" || key === undefined) &&
        !validated.has(node.start)
      ) {
        reject(node, "pass process.env directly to the environment schema");
      }
    },
  }).visit(program);
  if (path === envFile && validated.size !== 1) {
    reject(program, "validate the environment once");
  }
  return findings;
}

export function manifestErrors(pkg, files, nodeVersion) {
  const failures = [];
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
    if (/^(?:src|tests)\/.*\.[cm]?[jt]sx?$/u.test(path) && !path.endsWith(".ts")) {
      failures.push(`Outside the TypeScript project: ${path}`);
    }
  }
  return failures;
}

function read(path) {
  return readFileSync(path, "utf8");
}

if (import.meta.main) {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  const findings = manifestErrors(
    JSON.parse(read("package.json")),
    files,
    read(".node-version").trim(),
  );
  const example = read(".env.example");
  for (const path of files.filter((file) => /\.[cm]?[tj]sx?$/u.test(file))) {
    findings.push(...inspect(path, read(path), example));
  }
  if (findings.length > 0) {
    process.stderr.write(findings.join("\n") + "\n");
    process.exitCode = 1;
  }
}
