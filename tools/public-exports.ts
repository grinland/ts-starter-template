import type { ExportSpecifier, Program } from "oxc-parser";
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
const implementation = /^\.\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.[jt]s$/u;

function isNamed(item: Tree<ExportSpecifier>): boolean {
  return (
    item.local.type === "Identifier" &&
    item.exported.type === "Identifier" &&
    item.local.name !== "default" &&
    item.exported.name !== "default"
  );
}

function checkExports(path: string, program: Tree<Program>, reject: Reject): void {
  const imported = new Set<string>();
  for (const node of program.body) {
    if (node.type === "ImportDeclaration") {
      for (const specifier of node.specifiers) {
        imported.add(specifier.local.name);
      }
    }
  }
  for (const node of program.body) {
    if (node.type === "ExportAllDeclaration") {
      reject(node, "Wildcard and namespace re-exports are forbidden.");
    }
    if (node.type === "ExportDefaultDeclaration") {
      let expression = node.declaration;
      while (
        expression.type === "ParenthesizedExpression" ||
        expression.type === "TSSatisfiesExpression"
      ) {
        expression = expression.expression;
      }
      if (expression.type === "Identifier" && imported.has(expression.name)) {
        reject(node, "Default re-exports are forbidden.");
      }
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
        reject(node, "Use direct named re-exports from the implementation.");
      }
      continue;
    }
    const from = node.source.value;
    if (
      !publicEntry.test(path) ||
      !implementation.test(from) ||
      /^\.\/index\.[jt]s$/u.test(from) ||
      /\.test\.[jt]s$/u.test(from) ||
      node.specifiers.length === 0 ||
      !node.specifiers.every(isNamed)
    ) {
      reject(
        node,
        "Only src/<module>/index.ts may re-export named symbols from its own implementation.",
      );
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
