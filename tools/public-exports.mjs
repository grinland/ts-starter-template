import { relative, resolve, sep } from "node:path";

const root = resolve(import.meta.dirname, "..");
const publicEntry = /^src\/[^/]+\/index\.ts$/u;
const implementation = /^\.\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.[jt]s$/u;

function isNamed(item) {
  return (
    item.local.type === "Identifier" &&
    item.exported.type === "Identifier" &&
    item.local.name !== "default" &&
    item.exported.name !== "default"
  );
}

export function checkExports(path, program, reject) {
  const imported = new Set();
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
      if (imported.has(expression.name)) {
        reject(node, "Default re-exports are forbidden.");
      }
    }
    if (node.type !== "ExportNamedDeclaration") {
      continue;
    }
    if (!node.source) {
      if (node.specifiers.some((item) => imported.has(item.local.name))) {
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
      !node.specifiers.length ||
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
  create(context) {
    return {
      Program(program) {
        const path = relative(root, context.filename).split(sep).join("/");
        checkExports(path, program, (node, message) => context.report({ node, message }));
      },
    };
  },
};

export default { meta: { name: "starter" }, rules: { "public-exports": rule } };
