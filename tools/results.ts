import { API, type Program, type Type, TypeFlags } from "typescript/sync";
import {
  type Node,
  type SourceFile,
  isArrayLiteralExpression,
  isArrowFunction,
  isAwaitExpression,
  isBindingElement,
  isCallExpression,
  isConditionalExpression,
  isExpression,
  isIdentifier,
  isIfStatement,
  isNewExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isSatisfiesExpression,
  isVariableDeclaration,
  isVariableOrParameterDeclaration,
  isYieldExpression,
} from "typescript/ast";
import { ok } from "node:assert/strict";
import process from "node:process";
import { relative } from "node:path";

type Issue = { readonly line: number; readonly message: string };

type TypeView = {
  readonly isIntersectionType: Type["isIntersectionType"];
  readonly isUnionType: Type["isUnionType"];
  readonly getSymbol: () => ReturnType<Type["getSymbol"]>;
};
type SourceNode = Omit<Node, "jsDoc" | "parent"> & { readonly parent: SourceNode };
type ProjectView = {
  readonly getSourceFile: (file: string) => SourceFile | undefined;
  readonly getProject: Program["getProject"];
};

function isResult(type: TypeView | undefined): boolean {
  if (type === undefined) {
    return false;
  }
  if (type.isUnionType() || type.isIntersectionType()) {
    return type.getTypes().some((part: TypeView) => isResult(part));
  }
  const symbol = type.getSymbol();
  return (
    symbol !== undefined &&
    ["Ok", "Err", "ResultAsync"].includes(symbol.name) &&
    symbol.valueDeclaration?.path.includes("/neverthrow/") === true
  );
}

export function typeViolations(program: ProjectView, path: string): Issue[] {
  const { checker } = program.getProject();
  const file = program.getSourceFile(path);
  ok(file);
  const { fileName } = file;
  const test = fileName.endsWith(".test.ts");

  function handled(node: SourceNode, seen: readonly number[] = []): boolean {
    const parent = node.parent;
    if (isVariableDeclaration(parent) && isIdentifier(parent.name)) {
      const symbol = checker.getSymbolAtLocation(parent.name);
      if (symbol === undefined || seen.includes(symbol.id)) {
        return false;
      }
      for (const ref of checker.getReferencesToSymbolInFile(fileName, symbol)) {
        const use = ref.resolve();
        if (use !== undefined && use !== parent.name && handled(use, [...seen, symbol.id])) {
          return true;
        }
      }
      return false;
    }
    if (
      isParenthesizedExpression(parent) ||
      isConditionalExpression(parent) ||
      isAwaitExpression(parent) ||
      isArrayLiteralExpression(parent) ||
      isSatisfiesExpression(parent)
    ) {
      return handled(parent, seen);
    }
    if (isPropertyAccessExpression(parent) && isCallExpression(parent.parent)) {
      const call = parent.parent;
      const method = parent.name.text;
      if (method === "isErr" || method === "isOk") {
        let condition = call.parent;
        while (isParenthesizedExpression(condition) || isPrefixUnaryExpression(condition)) {
          condition = condition.parent;
        }
        return (
          isIfStatement(condition) ||
          isConditionalExpression(condition) ||
          (test && isCallExpression(condition) && condition.expression.getText() === "expect")
        );
      }
      return method === "match" || isResult(checker.getTypeAtLocation(call));
    }
    if (isCallExpression(parent)) {
      return (
        (isExpression(node) && isResult(checker.getContextualType(node))) ||
        isResult(checker.getTypeAtLocation(parent)) ||
        (test &&
          /^(expect|toStrictEqual|toEqual)$/u.test(
            isPropertyAccessExpression(parent.expression)
              ? parent.expression.name.text
              : parent.expression.getText(),
          ))
      );
    }
    return isReturnStatement(parent) || isArrowFunction(parent) || isYieldExpression(parent);
  }

  const nodes: Node[] = [];
  function visit(node: SourceNode): void {
    if (isCallExpression(node) || isNewExpression(node) || isAwaitExpression(node)) {
      nodes.push(node);
    } else if (
      (isVariableOrParameterDeclaration(node) || isBindingElement(node)) &&
      node.name !== undefined &&
      isIdentifier(node.name)
    ) {
      nodes.push(node.name);
    }
    node.forEachChild(visit);
  }
  visit(file);
  const types = checker.getTypeAtLocation(nodes);
  const issues: Issue[] = [];
  for (const [index, node] of nodes.entries()) {
    const type = types[index];
    ok(type);
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    if (isIdentifier(node)) {
      if ((type.flags & TypeFlags.AnyOrUnknown) !== 0) {
        issues.push({
          line,
          message: `Parse input with Zod before binding ${node.text} (${checker.typeToString(type)}).`,
        });
      }
    } else if (!isAwaitExpression(node.parent) && isResult(type) && !handled(node)) {
      issues.push({ line, message: "Handle or return this Result." });
    }
  }
  return issues;
}

if (import.meta.main) {
  using api = new API();
  const { fileNames, options } = api.parseConfigFile("tsconfig.json");
  using program = api.createProgram(fileNames, options);
  for (const path of fileNames) {
    for (const { line, message } of typeViolations(program, path)) {
      process.stderr.write(`${relative(".", path)}:${line} ${message}\n`);
      process.exitCode = 1;
    }
  }
}
