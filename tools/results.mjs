import { relative } from "node:path";
import * as ts from "typescript/ast";
import { API, TypeFlags } from "typescript/sync";

function isResult(type) {
  if (type?.isUnionType() || type?.isIntersectionType()) {
    return type.getTypes().some(isResult);
  }
  const symbol = type?.getSymbol();
  return (
    ["Ok", "Err", "ResultAsync"].includes(symbol?.name) &&
    symbol.valueDeclaration?.path.includes("/neverthrow/")
  );
}

function handled(node, checker, file, seen = new Set()) {
  const parent = node.parent;
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
    const symbol = checker.getSymbolAtLocation(parent.name);
    if (!symbol || seen.has(symbol.id)) {
      return false;
    }
    seen.add(symbol.id);
    return checker.getReferencesToSymbolInFile(file.fileName, symbol).some((ref) => {
      const use = ref.resolve();
      return use && use !== parent.name && handled(use, checker, file, seen);
    });
  }
  if (
    ts.isParenthesizedExpression(parent) ||
    ts.isConditionalExpression(parent) ||
    ts.isAwaitExpression(parent) ||
    ts.isArrayLiteralExpression(parent) ||
    ts.isSatisfiesExpression(parent)
  ) {
    return handled(parent, checker, file, seen);
  }
  if (ts.isPropertyAccessExpression(parent) && ts.isCallExpression(parent.parent)) {
    const call = parent.parent;
    const method = parent.name.text;
    if (method === "isErr" || method === "isOk") {
      let condition = call.parent;
      while (ts.isParenthesizedExpression(condition) || ts.isPrefixUnaryExpression(condition)) {
        condition = condition.parent;
      }
      return (
        ts.isIfStatement(condition) ||
        ts.isConditionalExpression(condition) ||
        (file.fileName.endsWith(".test.ts") &&
          ts.isCallExpression(condition) &&
          condition.expression.text === "expect")
      );
    }
    return method === "match" || isResult(checker.getTypeAtLocation(call));
  }
  if (ts.isCallExpression(parent)) {
    return (
      isResult(checker.getContextualType(node)) ||
      isResult(checker.getTypeAtLocation(parent)) ||
      (file.fileName.endsWith(".test.ts") &&
        /^(expect|toStrictEqual|toEqual)$/u.test(
          parent.expression.name?.text ?? parent.expression.text,
        ))
    );
  }
  return ts.isReturnStatement(parent) || ts.isArrowFunction(parent) || ts.isYieldExpression(parent);
}

export function typeViolations(program, file) {
  const { checker } = program.getProject();
  const nodes = [];
  function visit(node) {
    if (ts.isCallExpression(node) || ts.isNewExpression(node) || ts.isAwaitExpression(node)) {
      nodes.push(node);
    } else if (
      (ts.isVariableOrParameterDeclaration(node) || ts.isBindingElement(node)) &&
      ts.isIdentifier(node.name)
    ) {
      nodes.push(node.name);
    }
    node.forEachChild(visit);
  }
  visit(file);
  const types = checker.getTypeAtLocation(nodes);
  const issues = [];
  for (const [index, node] of nodes.entries()) {
    const type = types[index];
    if (ts.isIdentifier(node)) {
      if (type.flags & TypeFlags.AnyOrUnknown) {
        issues.push({
          node,
          message: `Parse input with Zod before binding ${node.text} (${checker.typeToString(type)}).`,
        });
      }
    } else if (
      !ts.isAwaitExpression(node.parent) &&
      isResult(type) &&
      !handled(node, checker, file)
    ) {
      issues.push({ node, message: "Handle or return this Result." });
    }
  }
  return issues.map(({ node, message }) => ({
    line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1,
    message,
  }));
}

if (import.meta.main) {
  using api = new API();
  const { fileNames, options } = api.parseConfigFile("tsconfig.json");
  using program = api.createProgram(fileNames, options);
  for (const path of fileNames) {
    for (const { line, message } of typeViolations(program, program.getSourceFile(path))) {
      process.stderr.write(`${relative(".", path)}:${line} ${message}\n`);
      process.exitCode = 1;
    }
  }
}
