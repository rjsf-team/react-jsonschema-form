import type { ASTNode, ASTPath, Collection, JSCodeshift, TSTypeReference } from 'jscodeshift';

import { rangeOf } from './edits.ts';

/** The name of an identifier node, which the AST types as wider than a string */
export const nameOf = (node: { name?: unknown } | null | undefined): string | undefined =>
  typeof node?.name === 'string' ? node.name : undefined;

/** The name of a property's key as written, for one that isn't computed from an expression */
export function keyOf(j: JSCodeshift, property: unknown): string | undefined {
  if (!(j.ObjectProperty.check(property) || j.ObjectMethod.check(property))) {
    return undefined;
  }
  const { key, computed } = property;
  if (j.StringLiteral.check(key) || j.NumericLiteral.check(key)) {
    return String(key.value);
  }
  return !computed && j.Identifier.check(key) ? key.name : undefined;
}

/** An object key's name, quoted or not, as a registry name such as `'my-widget'` must be */
export const keyName = (j: JSCodeshift, key: unknown) =>
  j.StringLiteral.check(key) ? key.value : nameOf(key as { name?: unknown } | undefined);

/** An object literal's properties with their keys as `keyOf` reads them */
export const propertiesOf = (j: JSCodeshift, object: { properties: readonly unknown[] }) =>
  object.properties.map((property) => ({ property, key: keyOf(j, property) }));

/** A value without the type assertions around it */
export function unwrap(j: JSCodeshift, node: ASTNode): ASTNode {
  let value = node;
  while (
    j.TSAsExpression.check(value) ||
    j.TSSatisfiesExpression.check(value) ||
    j.TSTypeAssertion.check(value) ||
    j.TSNonNullExpression.check(value)
  ) {
    value = value.expression;
  }
  return value;
}

/**
 * Gives a value as written, or the object or list literal the variable it names is declared with in scope, for a walk
 * that holds nodes rather than paths
 */
export function createResolve(j: JSCodeshift, root: Collection): (node: ASTNode) => ASTNode {
  const identifiers = new Map(
    root
      .find(j.Identifier)
      .paths()
      .map((path) => [path.node as unknown, path]),
  );
  return (node: ASTNode) => {
    const value = unwrap(j, node);
    const name = j.Identifier.check(value) ? value.name : undefined;
    const at = name === undefined ? undefined : identifiers.get(value);
    const binding = at && name !== undefined ? bindingOf(j, at, name) : undefined;
    const declarator: unknown = binding?.parent?.node;
    const init =
      j.VariableDeclarator.check(declarator) && declarator.id === binding?.node && declarator.init
        ? unwrap(j, declarator.init)
        : undefined;
    return j.ObjectExpression.check(init) || j.ArrayExpression.check(init) ? init : value;
  };
}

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

/** The outermost pattern a name sits in, as `{ a }` in `const { a } = …`, or the name itself */
export function patternOf(j: JSCodeshift, path: ASTPath): ASTPath {
  let at = path;
  while (
    at.parent &&
    (j.ObjectProperty.check(at.parent.node) ||
      j.ObjectPattern.check(at.parent.node) ||
      j.ArrayPattern.check(at.parent.node) ||
      j.AssignmentPattern.check(at.parent.node) ||
      j.RestElement.check(at.parent.node))
  ) {
    at = at.parent as ASTPath;
  }
  return at;
}

/** The declarator a name is declared in, directly or below a pattern, as `const { a } = …` */
export function declaratorOf(j: JSCodeshift, path: ASTPath): ASTPath | undefined {
  const at = patternOf(j, path);
  const declarator = at.parent as ASTPath | null;
  return j.VariableDeclarator.check(declarator?.node) && declarator.node.id === at.node ? declarator : undefined;
}

/**
 * The declaration `name` refers to where `path` is, as its identifier's path, or none where its scope declares it more
 * than once, since ast-types puts a block's `const` in the function's scope and can't tell which one applies, or where
 * that is a block's `const` or `let` and `path` is outside the block
 */
export function bindingOf(j: JSCodeshift, path: ASTPath, name: string): ASTPath | undefined {
  const bindings = (path.scope as Scope | null)?.lookup(name)?.getBindings()[name];
  const binding = bindings?.length === 1 ? bindings[0] : undefined;
  const declarator = binding && declaratorOf(j, binding);
  const declaration: unknown = declarator?.parent?.node;
  const block: unknown = declarator?.parent?.parent?.node;
  if (
    declarator &&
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

/** The function, class or variable `name` declares where `at` is; none for a parameter, whose value is anything */
export function declarationOf(j: JSCodeshift, at: ASTPath, name: string): ASTPath | undefined {
  const binding = bindingOf(j, at, name);
  const declared = binding?.parent as ASTPath | undefined;
  return (declared?.node as { id?: unknown } | undefined)?.id === binding?.node ? declared : undefined;
}

/** The type references a type annotation is or holds */
export const typeReferences = (j: JSCodeshift, node: unknown): TSTypeReference[] =>
  node
    ? [
        ...(j.TSTypeReference.check(node) ? [node] : []),
        ...j(node as ASTNode)
          .find(j.TSTypeReference)
          .nodes(),
      ]
    : [];

/** The places a call's result is read: the call itself, or each read of the `const` or `let` it is stored in */
export function usesOf(j: JSCodeshift, call: ASTPath): ASTPath[] {
  // `retrieveSchema(…) as RJSFSchema` is read as the call
  let at = call;
  while (at.parent && unwrap(j, at.parent.node) !== at.parent.node) {
    at = at.parent as ASTPath;
  }
  const declarator: unknown = at.parent?.node;
  if (!(j.VariableDeclarator.check(declarator) && declarator.init === at.node && j.Identifier.check(declarator.id))) {
    return [at];
  }
  const { name } = declarator.id;
  const { id } = declarator;
  return j(call.scope?.path as ASTPath)
    .find(j.Identifier, { name })
    .filter((path) => path.node !== id && bindingOf(j, path, name)?.node === id)
    .filter((path) => !(isMember(j, path.parent?.node) && path.parent.node.property === path.node))
    .filter((path) => !(j.JSXAttribute.check(path.parent?.node) && path.parent.node.name === path.node))
    .paths();
}

/**
 * The references to a declared name in the scope that declares it, and with `orUnresolved` those `bindingOf` can't
 * resolve, which may be it
 */
export function referencesOf(j: JSCodeshift, binding: ASTPath, orUnresolved = false): ASTPath[] {
  const { name } = binding.node as { name: string };
  const scope = (binding.scope as { path?: ASTPath } | null)?.path;
  return scope
    ? j(scope)
        .find(j.Identifier, { name })
        .filter((path) => {
          const found = bindingOf(j, path, name);
          return path.node !== binding.node && (found ? found.node === binding.node : orUnresolved);
        })
        .filter(
          (path) =>
            !(isMember(j, path.parent?.node) && path.parent.node.property === path.node && !path.parent.node.computed),
        )
        // The key of a property, method or signature, in an object, class or type, names no binding
        .filter((path) => !(path.name === 'key' && !(path.parent.node as { computed?: boolean }).computed))
        // `x={x}`: ast-types matches the attribute's name as an `Identifier` too
        .filter((path) => !(j.JSXAttribute.check(path.parent?.node) && path.parent.node.name === path.node))
        .paths()
    : [];
}

/** Whether a file is a declaration file, which can hold no code */
export const isDeclarationFile = (file: string) => /\.d\.[cm]?ts$/.test(file);
