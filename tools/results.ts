import { API, type Program, SignatureKind, type Type, TypeFlags } from "typescript/sync";
import {
  type Node,
  type SourceFile,
  isArrayLiteralExpression,
  isArrowFunction,
  isAwaitExpression,
  isBindingElement,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLikeDeclaration,
  isFunctionTypeNode,
  isIdentifier,
  isIfStatement,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isNewExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isSatisfiesExpression,
  isSourceFile,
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

  function boundaryViolation(node: SourceNode): string | undefined {
    if (!isCallExpression(node)) {
      return undefined;
    }
    const { declaration } = checker.getResolvedSignature(node);
    if (declaration === undefined) {
      return undefined;
    }
    const zod = declaration.path.includes("/node_modules/zod/");
    if (!zod && !declaration.path.endsWith("/lib.es5.d.ts")) {
      return undefined;
    }
    const signature = declaration.resolve();
    if (signature === undefined) {
      return undefined;
    }
    const owner = isFunctionTypeNode(signature) ? signature.parent : signature;
    if (
      !isFunctionDeclaration(owner) &&
      !isMethodSignatureDeclaration(owner) &&
      !isVariableDeclaration(owner)
    ) {
      return undefined;
    }
    const method = owner.name?.getText();
    if (!zod) {
      if (
        method === "parse" &&
        isInterfaceDeclaration(owner.parent) &&
        owner.parent.name.text === "JSON"
      ) {
        return "JSON.parse can throw and returns unchecked data. Use a safe JSON decoder and validate the result with a concrete Zod schema.";
      }
      return undefined;
    }
    if (method === "any" || method === "unknown") {
      return `Zod ${method}() accepts every input. Define a concrete schema for the expected fields.`;
    }
    if (method === "parse" || method === "parseAsync") {
      const safeMethod = method === "parse" ? "safeParse" : "safeParseAsync";
      return `Zod ${method}() can throw. Use ${safeMethod}() and return err(...) on validation failure.`;
    }
    return undefined;
  }

  function forwardsResult(node: SourceNode): boolean {
    let owner = node;
    while (!isFunctionLikeDeclaration(owner) && !isSourceFile(owner)) {
      owner = owner.parent;
    }
    if (!isArrowFunction(owner) && !isFunctionExpression(owner)) {
      return true;
    }
    const context = checker.getContextualType(owner);
    if (context === undefined) {
      return true;
    }
    for (const signature of checker.getSignaturesOfType(context, SignatureKind.Call)) {
      if ((checker.getReturnTypeOfSignature(signature).flags & TypeFlags.Void) !== 0) {
        return false;
      }
    }
    return true;
  }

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
    if (
      (isPropertyAccessExpression(parent) || isElementAccessExpression(parent)) &&
      isCallExpression(parent.parent) &&
      parent.parent.expression === parent
    ) {
      const call = parent.parent;
      const declaration = checker.getResolvedSignature(call).declaration?.resolve();
      const method =
        declaration !== undefined && isMethodDeclaration(declaration)
          ? declaration.name.getText()
          : undefined;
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
    if (isArrowFunction(parent) || isReturnStatement(parent)) {
      return forwardsResult(parent);
    }
    return isYieldExpression(parent);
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
    const message = boundaryViolation(node);
    if (message !== undefined) {
      issues.push({ line, message });
    }
    if (isIdentifier(node)) {
      if ((type.flags & TypeFlags.AnyOrUnknown) !== 0) {
        issues.push({
          line,
          message: `${node.text} is inferred as ${checker.typeToString(type)}. Use a concrete type. For external data, bind the validated value after schema.safeParse(input) succeeds.`,
        });
      }
    } else if (!isAwaitExpression(node.parent) && isResult(type) && !handled(node)) {
      issues.push({
        line,
        message: "Return this Result or handle both outcomes with .match(onOk, onErr).",
      });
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
