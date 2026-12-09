import type { ASTNode, ASTPath, JSCodeshift } from 'jscodeshift';

import { rangeOf } from './edits.ts';

/** The name of an identifier node, which the AST types as wider than a string */
export const nameOf = (node: { name?: unknown } | null | undefined): string | undefined =>
  typeof node?.name === 'string' ? node.name : undefined;

/** Whether a node is a call of one of the given local names */
export const isCallOf = (j: JSCodeshift, node: unknown, callees: ReadonlySet<string>) =>
  j.CallExpression.check(node) && j.Identifier.check(node.callee) && callees.has(node.callee.name);

/** Whether a node is a function of any form, which all have `params` */
export const isFunction = (j: JSCodeshift, node: unknown): node is { params: ASTNode[] } =>
  j.ArrowFunctionExpression.check(node) ||
  j.FunctionExpression.check(node) ||
  j.FunctionDeclaration.check(node) ||
  j.ClassMethod.check(node) ||
  j.ClassPrivateMethod.check(node) ||
  j.ObjectMethod.check(node);

interface Member {
  object: ASTNode;
  property: ASTNode;
  computed?: boolean;
}

export const isMember = (j: JSCodeshift, node: unknown): node is Member =>
  j.MemberExpression.check(node) || j.OptionalMemberExpression.check(node);

/** A member access's property name, for a non-computed one */
export const propertyOf = (j: JSCodeshift, node: unknown) =>
  isMember(j, node) && !node.computed && j.Identifier.check(node.property) ? node.property.name : undefined;

/** The part of ast-types' scope, which jscodeshift types as `any`, that finds where a name is declared */
interface Scope {
  lookup: (name: string) => Scope | null;
  getBindings: () => Record<string, ASTPath[] | undefined>;
}

/** Whether `name` is declared anywhere in scope where `path` is */
export const isBound = (path: ASTPath, name: string) => Boolean((path.scope as Scope | null)?.lookup(name));

/**
 * The declaration `name` refers to where `path` is, as its identifier's path, or none where its scope declares it more
 * than once, since ast-types puts a block's `const` in the function's scope and can't tell which one applies, or where
 * that is a block's `const` or `let` and `path` is outside the block
 */
export function bindingOf(j: JSCodeshift, path: ASTPath, name: string): ASTPath | undefined {
  const bindings = (path.scope as Scope | null)?.lookup(name)?.getBindings()[name];
  const binding = bindings?.length === 1 ? bindings[0] : undefined;
  // A name a pattern declares, as `const { a } = …`, sits below its declarator
  let declarator = binding?.parent as ASTPath | null | undefined;
  while (
    declarator &&
    (j.ObjectProperty.check(declarator.node) ||
      j.ObjectPattern.check(declarator.node) ||
      j.ArrayPattern.check(declarator.node) ||
      j.AssignmentPattern.check(declarator.node) ||
      j.RestElement.check(declarator.node))
  ) {
    declarator = declarator.parent as ASTPath | null;
  }
  const declaration: unknown = declarator?.parent?.node;
  const block: unknown = declarator?.parent?.parent?.node;
  if (
    j.VariableDeclarator.check(declarator?.node) &&
    j.VariableDeclaration.check(declaration) &&
    declaration.kind !== 'var' &&
    (j.BlockStatement.check(block) ||
      j.ForStatement.check(block) ||
      j.ForInStatement.check(block) ||
      j.ForOfStatement.check(block) ||
      j.SwitchCase.check(block))
  ) {
    const [start, end] = rangeOf(block);
    const [at] = rangeOf(path.node);
    return start <= at && at < end ? binding : undefined;
  }
  return binding;
}
