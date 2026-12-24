import type { ExportDefaultDeclarationKind, ExportSpecifier, Program } from "oxc-parser";
import { relative, resolve, sep } from "node:path";

type Tree<T> = { readonly [K in keyof T]: Tree<T[K]> };
type Position = Readonly<{ start: number }>;
type Reject = (node: Position, message: string) => void;
type Context = Readonly<{
  filename: string;
  report: (diagnostic: Readonly<{ message: string; node: Position }>) => void;
}>;
type Visitors = Readonly<{ Program: (program: Tree<Program>) => void }>;

const root = resolve(import.meta.dirname, "..");
const publicEntry = /^src\/[^/]+\/index\.ts$/u;
const implementation = /^\.\/[\w-]+(?:[./][\w-]+)*\.[jt]s$/u;
const namedExport =
  'Use a direct named re-export in src/<module>/index.ts, e.g. export { value } from "./value.js".';
type Origin = "namespace" | "symbol";

function isNamed(item: Tree<ExportSpecifier>): boolean {
  return (
    item.local.type === "Identifier" &&
    item.exported.type === "Identifier" &&
    item.local.name !== "default" &&
    item.exported.name !== "default"
  );
}

function checkExports(path: string, program: Tree<Program>, reject: Reject): void {
  const imported = new Map<string, Origin>();
  function origin(expression: Tree<ExportDefaultDeclarationKind>): Origin | undefined {
    if (expression.type === "Identifier") {
      return imported.get(expression.name);
    }
    if (expression.type === "MemberExpression") {
      return origin(expression.object) === "namespace" ? "symbol" : undefined;
    }
    if (
      expression.type === "ParenthesizedExpression" ||
      expression.type === "TSSatisfiesExpression" ||
      expression.type === "TSNonNullExpression" ||
      expression.type === "TSAsExpression" ||
      expression.type === "ChainExpression"
    ) {
      return origin(expression.expression);
    }
    return undefined;
  }

  for (const node of program.body) {
    if (node.type === "ImportDeclaration") {
      for (const specifier of node.specifiers) {
        imported.set(
          specifier.local.name,
          specifier.type === "ImportNamespaceSpecifier" ? "namespace" : "symbol",
        );
      }
    }
  }
  for (const node of program.body) {
    const declaration = node.type === "ExportNamedDeclaration" ? node.declaration : node;
    if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const") {
      continue;
    }
    for (const { id, init } of declaration.declarations) {
      if (id.type !== "Identifier" || !init) {
        continue;
      }
      const source = origin(init);
      if (source) {
        imported.set(id.name, source);
        if (node.type === "ExportNamedDeclaration") {
          reject(node, `Remove the imported alias. ${namedExport}`);
        }
      }
    }
  }
  for (const node of program.body) {
    if (node.type === "ExportAllDeclaration") {
      reject(node, `Replace the wildcard or namespace. ${namedExport}`);
    }
    if (node.type === "ExportDefaultDeclaration" && origin(node.declaration)) {
      reject(node, `Remove the default export of the import. ${namedExport}`);
    }
    if (node.type !== "ExportNamedDeclaration") {
      continue;
    }
    if (!node.source) {
      if (
        node.specifiers.some(
          (item) => item.local.type === "Identifier" && imported.has(item.local.name),
        )
      ) {
        reject(node, `Remove the imported alias. ${namedExport}`);
      }
      continue;
    }
    const from = node.source.value;
    if (!publicEntry.test(path)) {
      const owner = /^src\/[^/]+\//u.exec(path)?.[0] ?? "src/<module>/";
      reject(node, `Move the re-export to ${owner}index.ts and name the implementation directly.`);
    } else if (!implementation.test(from)) {
      reject(
        node,
        "Import from the owning module at the call site. Only re-export local implementations via ./ paths.",
      );
    } else if (/^\.\/index\.[jt]s$/u.test(from) || /\.test\.[jt]s$/u.test(from)) {
      reject(
        node,
        "Point the re-export at the implementation file. The entry point and tests cannot be its source.",
      );
    } else if (node.specifiers.length === 0 || !node.specifiers.every(isNamed)) {
      reject(node, namedExport);
    }
  }
}

const rule = {
  create(context: Context): Visitors {
    return {
      Program(program: Tree<Program>): void {
        const path = relative(root, context.filename).split(sep).join("/");
        checkExports(path, program, (node, message) => {
          context.report({ message, node });
        });
      },
    };
  },
};

const plugin = { meta: { name: "starter" }, rules: { "public-exports": rule } };

export { type Position, type Tree, checkExports, plugin as default };
