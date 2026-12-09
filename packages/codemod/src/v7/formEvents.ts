import type { ASTPath, Collection, JSCodeshift } from 'jscodeshift';

import { bindingOf, declarationOf, isFunction, isMember, nameOf, propertyOf, typeReferences } from './ast.ts';
import { isFormElement } from './forms.ts';
import { isPackage, typeImportOf } from './importEdits.ts';

/**
 * Finds where a file holds a `Form` event or state: a value typed `IChangeEvent` or `FormState`, the parameter of a
 * function passed to a `Form`'s `onChange`, `onSubmit` or `onError`, or a variable set from either
 */
export function formEvents(j: JSCodeshift, root: Collection, forms: ReadonlySet<string>) {
  /** Whether a type annotation refers to `IChangeEvent` or `FormState`, imported from `@rjsf/core` where `at` is */
  const isEventType = (at: ASTPath, node: unknown) =>
    typeReferences(j, node).some(({ typeName }) => {
      const from = typeImportOf(j, at, typeName);
      return (
        from !== undefined &&
        isPackage(from.source, '@rjsf/core') &&
        (from.imported === 'IChangeEvent' || from.imported === 'FormState')
      );
    });
  /** A class member's name, from its key or a non-computed `this.` read of it, with `#` before a private one */
  const memberName = (node: unknown) => {
    const isPrivate = j.PrivateName.check(node);
    const name = nameOf((isPrivate ? node.id : node) as { name?: unknown });
    return isPrivate && name !== undefined ? `#${name}` : name;
  };
  /** The function a handler expression gives: itself, the one a name holds, or a call's first argument, as `useCallback()`'s */
  const handlerOf = (at: ASTPath, node: unknown, depth = 0): unknown => {
    if (depth > 3) {
      return undefined;
    }
    if (j.Identifier.check(node)) {
      const declared = declarationOf(j, at, node.name);
      const declaration: unknown = declared?.node;
      return declared && j.VariableDeclarator.check(declaration)
        ? handlerOf(declared, declaration.init, depth + 1)
        : declaration;
    }
    // `this.handleSubmit`: the class's method or property of that name
    if (isMember(j, node) && j.ThisExpression.check(node.object)) {
      const name = node.computed ? undefined : memberName(node.property);
      const body = j(at).closest(j.ClassBody).nodes()[0];
      const member: unknown =
        name === undefined
          ? undefined
          : body?.body.find((item) => memberName((item as { key?: unknown }).key) === name);
      return j.ClassProperty.check(member) || j.ClassPropertyDefinition.check(member)
        ? handlerOf(at, (member as { value: unknown }).value, depth + 1)
        : member;
    }
    if (!j.CallExpression.check(node)) {
      return node;
    }
    // `fn.bind(this)` is `fn`; another call, such as `useCallback(fn, [])`, is taken as wrapping its first argument
    const { callee } = node;
    return handlerOf(
      at,
      propertyOf(j, callee) === 'bind' ? (callee as { object: unknown }).object : node.arguments[0],
      depth + 1,
    );
  };
  // The functions passed to a `Form`'s `onChange`, `onSubmit` or `onError`, whose argument is the event
  const formHandlers = new Set<unknown>();
  root.find(j.JSXAttribute).forEach((path) => {
    const { node } = path;
    const opening: unknown = path.parent?.node;
    if (
      /^on(?:Change|Submit|Error)$/.test(nameOf(node.name) ?? '') &&
      j.JSXExpressionContainer.check(node.value) &&
      j.JSXOpeningElement.check(opening) &&
      isFormElement(opening, forms)
    ) {
      formHandlers.add(handlerOf(path, node.value.expression));
    }
  });
  const isFormHandler = (fn: ASTPath | null | undefined) => formHandlers.has(fn?.node);
  /** Whether a declared name or pattern holds a `Form` event or state: typed as one, a `Form` handler's parameter, or a variable set from one */
  const declaresEvent = (declared: ASTPath, depth = 0): boolean => {
    const { node } = declared;
    const parent: unknown = declared.parent?.node;
    if (isEventType(declared, (node as { typeAnnotation?: unknown }).typeAnnotation)) {
      return true;
    }
    if (isFunction(j, parent)) {
      return isFormHandler(declared.parent as ASTPath);
    }
    return j.VariableDeclarator.check(parent) && parent.id === node && j.Identifier.check(parent.init)
      ? holdsEvent((declared.parent as ASTPath).get('init') as ASTPath, depth + 1)
      : false;
  };
  /** Whether an expression is a name holding a `Form` event or state */
  const holdsEvent = (holder: ASTPath, depth = 0): boolean => {
    const { node } = holder;
    // The depth stops a cycle such as `var a = a`
    const binding = j.Identifier.check(node) && depth < 4 ? bindingOf(j, holder, node.name) : undefined;
    return binding !== undefined && declaresEvent(binding, depth);
  };
  return { declaresEvent, holdsEvent };
}
