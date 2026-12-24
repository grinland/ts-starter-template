import {
  type BindingProperty,
  type CallExpression,
  type Expression,
  type ImportDeclaration,
  type MemberExpression,
  type ObjectExpression,
  type ObjectPattern,
  type ObjectPropertyKind,
  type VariableDeclarator,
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

const testFunctions = new Set(["test", "it", "describe", "suite", "bench"]);
const envAdvice = `Pass process.env directly to schema.safeParse in ${envFile}. Use the validated configuration elsewhere.`;
const managerCommand = /(?:^|[\s;&|("/])(?:npx|npm|yarn|bun|bunx|pnpx)(?:\.cmd)?(?=$|[\s;|&)"])/u;

function propertyName(
  node: Tree<MemberExpression | ObjectPropertyKind | BindingProperty>,
): string | undefined {
  if (node.type === "SpreadElement") {
    return undefined;
  }
  const key = node.type === "Property" ? node.key : node.property;
  if (!node.computed && (key.type === "Identifier" || key.type === "PrivateIdentifier")) {
    return key.name;
  }
  return key.type === "Literal" && typeof key.value === "string" ? key.value : undefined;
}

function isProcess(node: Tree<Expression>, names: Pick<ReadonlySet<string>, "has">): boolean {
  return (
    (node.type === "Identifier" && names.has(node.name)) ||
    (node.type === "MemberExpression" &&
      node.object.type === "Identifier" &&
      ["globalThis", "global"].includes(node.object.name) &&
      propertyName(node) === "process")
  );
}

function testImports(node: Tree<ImportDeclaration>): string[] {
  return node.specifiers
    .filter(
      (part) =>
        part.type === "ImportDefaultSpecifier" ||
        (part.type === "ImportSpecifier" &&
          part.imported.type === "Identifier" &&
          testFunctions.has(part.imported.name)),
    )
    .map((part) => part.local.name);
}

function testApi(node: Tree<Expression>, names: Pick<ReadonlySet<string>, "has">): boolean {
  if (node.type === "Identifier") {
    return names.has(node.name);
  }
  if (node.type === "CallExpression") {
    return testApi(node.callee, names);
  }
  return (
    node.type === "MemberExpression" &&
    (testFunctions.has(propertyName(node) ?? "") || testApi(node.object, names))
  );
}

function testAdvice(key: string): string {
  return `Remove ${key} and run the full test suite once. Fix the failing behavior or isolate shared state.`;
}

function envFix(
  keys: readonly (string | undefined)[] | undefined,
  example: string,
): string | undefined {
  if (keys === undefined || keys.includes(undefined)) {
    return "Declare a named Zod object with literal keys and document each one in .env.example.";
  }
  const documented = Object.keys(parseEnv(example));
  const edits = [
    ...keys
      .filter((key) => key !== undefined && !documented.includes(key))
      .map((key) => `add ${key}`),
    ...documented.filter((key) => !keys.includes(key)).map((key) => `remove ${key}`),
  ];
  if (new Set(keys).size !== keys.length) {
    return "Remove duplicate keys from the Zod environment schema.";
  }
  return edits.length > 0
    ? `In .env.example, ${edits.join(", ")} to match the Zod schema. Use placeholders for secrets.`
    : undefined;
}

function inspect(path: string, source: string, example = ""): string[] {
  const { program, comments, errors } = parseSync(path, source);
  const findings: string[] = [];
  function reject(node: Position, rule: string): void {
    const line = source.slice(0, node.start).split("\n").length;
    findings.push(`${path}:${line} ${rule}`);
  }
  for (const error of errors) {
    reject(
      error.labels[0] ?? program,
      `${error.message} Fix the syntax here so the policy checks can run.`,
    );
  }
  for (const comment of comments) {
    reject(
      comment,
      "Remove comments and suppressions. Express intent in names, types or tests and fix the underlying violation.",
    );
  }
  const production = path.startsWith("src/") && !path.endsWith(".test.ts");
  const edge = path.startsWith("src/adapters/");
  const test = /\.test\.(?:ts|mjs)$/u.test(path);
  const tests = new Set(testFunctions);
  const contexts = new Map<string, number>();
  const testOptions = new Map<string, Tree<ObjectExpression>>();
  function checkModifiers(pattern: Tree<ObjectPattern | ObjectExpression>): void {
    for (const option of pattern.properties) {
      if (option.type !== "Property") {
        continue;
      }
      const key = propertyName(option);
      if (key === undefined || !disabled.has(key)) {
        continue;
      }
      if (
        option.value.type === "Literal" &&
        (option.value.value === false || (key === "retry" && option.value.value === 0))
      ) {
        continue;
      }
      reject(option, testAdvice(key));
    }
  }
  function checkTest(node: Tree<CallExpression>): void {
    for (const arg of node.arguments) {
      if (
        node.callee.type !== "CallExpression" &&
        (arg.type === "ArrowFunctionExpression" || arg.type === "FunctionExpression")
      ) {
        const context = arg.params[0];
        if (context?.type === "Identifier") {
          contexts.set(context.name, arg.end);
        } else if (context?.type === "ObjectPattern") {
          checkModifiers(context);
        }
      }
      const options = arg.type === "Identifier" ? testOptions.get(arg.name) : arg;
      if (options?.type === "ObjectExpression") {
        checkModifiers(options);
      }
    }
  }
  const processes = new Set(["process"]);
  checkExports(path, program, reject);
  const validated = new Set<number>();
  const schemaKeys = new Map<string, (string | undefined)[]>();
  for (const node of program.body) {
    if (node.type === "ImportDeclaration") {
      const name = node.source.value;
      if (test && ["node:test", "vitest"].includes(name)) {
        for (const alias of testImports(node)) {
          tests.add(alias);
        }
      }
      const allowed =
        name.startsWith(".") ||
        runtime.has(name) ||
        (edge && isBuiltin(name) && !/^(?:node:)?process$/u.test(name));
      if (production && !allowed) {
        if (/^(?:node:)?process$/u.test(name)) {
          reject(node, `Remove the ${name} import. ${envAdvice}`);
        } else if (isBuiltin(name)) {
          reject(
            node,
            `Move ${name} into src/adapters and pass the resulting data into this module.`,
          );
        } else {
          reject(node, `Unapproved dependency "${name}". Use a local module, neverthrow or zod.`);
        }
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
      if (test && testApi(callee, tests)) {
        checkTest(node);
      }
      if (callee.type !== "MemberExpression") {
        return;
      }
      const method = propertyName(callee);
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
        const fix = envFix(keys, example);
        if (fix !== undefined) {
          reject(node, fix);
        }
        validated.add(input.start);
      }
    },
    ImportExpression(node: Position) {
      if (production) {
        reject(
          node,
          "Use a static import at the top of the module so dependency checks can follow it.",
        );
      }
    },
    MemberExpression(node: Tree<MemberExpression>) {
      const key = propertyName(node);
      if (
        test &&
        key !== undefined &&
        disabled.has(key) &&
        (testApi(node.object, tests) ||
          (node.object.type === "Identifier" && (contexts.get(node.object.name) ?? 0) > node.start))
      ) {
        reject(node, testAdvice(key));
      }
      if (
        isProcess(node.object, processes) &&
        path.endsWith(".ts") &&
        (key === "env" || key === undefined) &&
        !validated.has(node.start)
      ) {
        reject(node, envAdvice);
      }
    },
    TSAnyKeyword(node: Position) {
      reject(
        node,
        "Replace any with a concrete type. Validate external input with safeParse and derive the type with z.infer.",
      );
    },
    TSUnknownKeyword(node: Position) {
      reject(
        node,
        "Replace unknown with a concrete type. Validate external input with safeParse and derive the type with z.infer.",
      );
    },
    ThrowStatement(node: Position) {
      reject(node, "Remove the throw and return err({ kind: ... }). Propagate the typed Result.");
    },
    VariableDeclarator(node: Tree<VariableDeclarator>) {
      const { id, init } = node;
      if (!init) {
        return;
      }
      if (test && id.type === "Identifier" && init.type === "ObjectExpression") {
        testOptions.set(id.name, init);
      }
      if (test && testApi(init, tests)) {
        if (id.type === "Identifier") {
          tests.add(id.name);
        } else if (id.type === "ObjectPattern") {
          checkModifiers(id);
        }
      }
      if (path.endsWith(".ts") && isProcess(init, processes)) {
        if (id.type === "Identifier") {
          processes.add(id.name);
        } else if (
          id.type === "ObjectPattern" &&
          id.properties.some(
            (prop) => prop.type === "RestElement" || (propertyName(prop) ?? "env") === "env",
          )
        ) {
          reject(id, envAdvice);
        }
      }
    },
  }).visit(program);
  if (path === envFile && validated.size !== 1) {
    reject(
      program,
      "Call schema.safeParse(process.env) exactly once in this module and handle validation failure.",
    );
  }
  return findings;
}

function manifestErrors(pkg: Manifest, files: readonly string[], nodeVersion: string): string[] {
  const failures: string[] = [];
  if (pkg.type !== "module") {
    failures.push("Set package.json type to module and use ESM imports.");
  }
  if (pkg.engines.node !== nodeVersion) {
    failures.push(`Set engines.node to ${nodeVersion} to match .node-version.`);
  }
  if (pkg.packageManager !== `pnpm@${pkg.engines.pnpm}`) {
    failures.push(`Set packageManager to pnpm@${pkg.engines.pnpm} to match engines.pnpm.`);
  }
  for (const group of ["dependencies", "devDependencies", "engines"] as const) {
    for (const [name, version] of Object.entries(pkg[group])) {
      if (!/^\d+\.\d+\.\d+$/u.test(version)) {
        failures.push(
          `Pin ${group}.${name} to an exact major.minor.patch version and run pnpm install.`,
        );
      }
    }
  }
  for (const name of Object.keys(pkg.dependencies)) {
    if (!runtime.has(name)) {
      failures.push(`Remove ${name} from dependencies. Use local code, neverthrow or zod.`);
    }
  }
  for (const [name, script] of Object.entries(pkg.scripts)) {
    if (managerCommand.test(script)) {
      failures.push(`Update scripts.${name} to use pnpm. Run local binaries with pnpm exec.`);
    }
  }
  for (const path of files) {
    if (forbiddenLocks.test(path)) {
      failures.push(`Remove ${path} and run pnpm install to update pnpm-lock.yaml.`);
    }
    if (/^(?:src|tests|tools)\/.*\.[cm]?[jt]sx?$/u.test(path) && !path.endsWith(".ts")) {
      failures.push(`Convert ${path} to .ts so TypeScript checks it.`);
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
