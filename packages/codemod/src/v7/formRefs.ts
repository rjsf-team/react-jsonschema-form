import type { ASTNode, JSCodeshift } from 'jscodeshift';

import { rangeOf } from './edits.ts';
import { isFormElement, nameOf } from './forms.ts';
import { addNamedImport, importedAs } from './importEdits.ts';
import type { TransformContext } from './types.ts';

export const HANDLE = 'form-ref-is-a-formref-handle';

/** What v6's `Form` instance had that v7's `FormRef` handle doesn't, by the guide entry about each */
const INSTANCE_MEMBERS: Record<string, [slug: string, note: string]> = {
  setState: [HANDLE, 'use `setFieldValue(path, value)`'],
  formElement: [HANDLE, 'the handle doesn’t expose the DOM element'],
  omitExtraData: ['form-omit-extra-data-method-removed', 'use `SchemaUtils.omitExtraData(schema, formData)`'],
};

/** Array, Map and Set methods that change what they are called on, so a call of one under `formData` is a write */
const MUTATORS = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
  'set',
  'add',
  'delete',
  'clear',
]);

interface Member {
  object: ASTNode;
  property: ASTNode;
  computed?: boolean;
}

const isMember = (j: JSCodeshift, node: unknown): node is Member =>
  j.MemberExpression.check(node) || j.OptionalMemberExpression.check(node);

/** A member access's property name, for a non-computed one */
const propertyOf = (j: JSCodeshift, node: unknown) =>
  isMember(j, node) && !node.computed && j.Identifier.check(node.property) ? node.property.name : undefined;

/** Whether a node reads `.current` off something, as a ref does, looking through a `!` or an `as` */
const isRefCurrent = (j: JSCodeshift, node: unknown): boolean =>
  j.TSNonNullExpression.check(node) || j.TSAsExpression.check(node)
    ? isRefCurrent(j, node.expression)
    : propertyOf(j, node) === 'current';

type RefKind = 'form' | 'other';

/** The import of core's `Form` and its local name, from `import Form` or `import { default as Form }` */
function coreForm({ j, root }: TransformContext) {
  const isDefault = (specifier: { type: string; imported?: { name?: unknown } | null }) =>
    specifier.type === 'ImportDefaultSpecifier' ||
    (specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === 'default');
  const declaration = root
    .find(j.ImportDeclaration, { source: { value: '@rjsf/core' } })
    .filter(({ node }) => (node.specifiers ?? []).some(isDefault))
    .nodes()[0];
  return { declaration, form: nameOf(declaration?.specifiers?.find(isDefault)?.local) };
}

/**
 * What each ref holds where the file says: passed as `ref` to an element, made by `useRef` or `createRef` with a type
 * argument, or annotated with a ref type. Keyed by the ref's text, such as `formRef` or `this.formRef`.
 * shortcut: matched by text, not by scope, so a name reused in another function shares its kind; a Form wins a tie
 */
function refKinds(context: TransformContext): Map<string, RefKind> {
  const { j, root, edits, forms } = context;
  const formTypes = new Set([coreForm(context).form, importedAs(j, root, '@rjsf/core', 'FormRef')]);
  const kinds = new Map<string, RefKind>();
  const set = (key: string, kind: RefKind | undefined) => {
    if (kind && kinds.get(key) !== 'form') {
      kinds.set(key, kind);
    }
  };
  const typeKind = (node: unknown): RefKind | undefined => {
    if (j.TSUnionType.check(node)) {
      // `Form | null`, as React 19's `RefObject<T | null>` is written
      const members = node.types.map(typeKind);
      return members.includes('form') ? 'form' : members.find(Boolean);
    }
    if (!j.TSTypeReference.check(node)) {
      return undefined;
    }
    const name = edits.text(node.typeName);
    if (formTypes.has(name)) {
      return 'form';
    }
    const [held] = node.typeParameters?.params ?? [];
    // `RefObject<T>`, `MutableRefObject<T>`, `ForwardedRef<T>` and the like hold a `T`
    return /Ref(?:Object)?$/.test(name) && held ? typeKind(held) : 'other';
  };
  // An alias such as `type MyForm = Form<D>` names a Form type too, and so does an alias of it declared before it
  // shortcut: an alias of a ref type, `type H = RefObject<Form>`, counts as Form too, so `useRef<H>` (a ref holding a
  // ref) is traced as a Form ref; keep the two alias kinds apart if that shape turns up
  const aliases = root.find(j.TSTypeAliasDeclaration).nodes();
  for (let size = -1; size !== formTypes.size;) {
    size = formTypes.size;
    for (const node of aliases) {
      if (typeKind(node.typeAnnotation) === 'form') {
        formTypes.add(nameOf(node.id));
      }
    }
  }
  const madeKind = (node: unknown) =>
    j.CallExpression.check(node) && /(?:^|\.)(?:useRef|createRef)$/.test(edits.text(node.callee))
      ? typeKind((node as { typeParameters?: { params: unknown[] } }).typeParameters?.params[0])
      : undefined;
  root.find(j.JSXOpeningElement).forEach(({ node: opening }) => {
    for (const attribute of opening.attributes ?? []) {
      const { value } = attribute.type === 'JSXAttribute' && nameOf(attribute.name) === 'ref' ? attribute : {};
      if (value?.type === 'JSXExpressionContainer' && value.expression.type !== 'JSXEmptyExpression') {
        // A component not traced to Form may be a wrapper that passes the ref on to one, so only a DOM element is other
        if (isFormElement(opening, forms)) {
          set(edits.text(value.expression), 'form');
        } else if (j.JSXIdentifier.check(opening.name) && /^[a-z]/.test(opening.name.name)) {
          set(edits.text(value.expression), 'other');
        }
      }
    }
  });
  root.find(j.Identifier).forEach(({ node }) => {
    set(node.name, typeKind((node.typeAnnotation as { typeAnnotation?: unknown } | null)?.typeAnnotation));
  });
  root.find(j.VariableDeclarator).forEach(({ node }) => {
    if (j.Identifier.check(node.id)) {
      set(node.id.name, madeKind(node.init));
    }
  });
  root.find(j.ClassProperty).forEach(({ node }) => {
    if (j.Identifier.check(node.key)) {
      const annotation = (node.typeAnnotation as { typeAnnotation?: unknown } | null)?.typeAnnotation;
      set(`this.${node.key.name}`, madeKind(node.value) ?? typeKind(annotation));
    }
  });
  root.find(j.AssignmentExpression).forEach(({ node }) => {
    set(edits.text(node.left), madeKind(node.right));
  });
  return kinds;
}

/** `Form` from `@rjsf/core` written as a type is v6's instance type, which v7 calls `FormRef`, wherever it appears */
function refTypes(context: TransformContext) {
  const { j, root, edits, report } = context;
  const { declaration, form } = coreForm(context);
  if (!declaration || !form) {
    return;
  }
  const references = root.find(j.TSTypeReference, { typeName: { name: form } });
  const flag = (note: string) =>
    references.forEach(({ node }) => {
      const line = node.loc?.start.line;
      report({ slug: HANDLE, status: 'flagged', line, note: `${note}; change the type to @rjsf/core’s \`FormRef\`` });
    });
  if (references.length === 0) {
    return;
  }
  const existing = importedAs(j, root, '@rjsf/core', 'FormRef');
  if (!existing && root.find(j.Identifier, { name: 'FormRef' }).length > 0) {
    flag('`FormRef` is already a name in this file');
  } else if (!existing && !addNamedImport(edits, declaration, 'FormRef', true)) {
    flag('`FormRef` can’t be added to this import');
  } else {
    references.forEach(({ node }) => {
      edits.replace(node.typeName, existing ?? 'FormRef');
      // v6's `Form` also took the schema and context types, which `FormRef` doesn't
      const [data, ...rest] = node.typeParameters?.params ?? [];
      if (rest.length > 0) {
        edits.replaceAfter(data, node.typeParameters, '>');
      }
      report({ slug: HANDLE, status: 'fixed', line: node.loc?.start.line });
    });
  }
}

/**
 * Reads through a ref of what v6's `Form` instance had: `state.formData` and a `reset` handler are rewritten on a ref
 * traced to a `Form`, and flagged on one the file doesn't say, and the rest is flagged. A ref traced to anything else
 * is left alone.
 */
export function formRefs(context: TransformContext) {
  const { j, root, edits, report } = context;
  refTypes(context);
  const kinds = refKinds(context);
  /** What the ref a `.current` is read off holds, looking through a `!` or an `as` */
  const kindOf = (node: unknown): RefKind | undefined => {
    if (j.TSNonNullExpression.check(node) || j.TSAsExpression.check(node)) {
      return kindOf(node.expression);
    }
    if (!isMember(j, node)) {
      return undefined;
    }
    let ref: unknown = node.object;
    while (j.TSNonNullExpression.check(ref) || j.TSAsExpression.check(ref)) {
      ref = ref.expression;
    }
    return kinds.get(edits.text(ref));
  };
  const RESET = 'form-ref-reset-as-event-handler-seeds-event';
  const handlers = new Set<unknown>();
  root.find(j.Node).forEach((path) => {
    const { node } = path;
    // A ref's `reset` passed straight as a handler is called with the event, which v7 reads as the data to reset to
    if (j.JSXAttribute.check(node)) {
      const expression = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : undefined;
      if (
        /^on[A-Z]/.test(nameOf(node.name) ?? '') &&
        propertyOf(j, expression) === 'reset' &&
        isMember(j, expression) &&
        isRefCurrent(j, expression.object)
      ) {
        handlers.add(expression);
        const kind = kindOf(expression.object);
        const line = node.loc?.start.line;
        if (kind === 'form') {
          // Inserted around it, so an edit inside it doesn't overlap
          edits.insertBefore(expression, '() => ');
          edits.insertAfter(expression, '()');
          report({ slug: RESET, status: 'fixed', line });
        } else if (!kind) {
          const note = '`reset` passed as a handler on a ref not traced to a Form; wrap it in an arrow if it is one';
          report({ slug: RESET, status: 'flagged', line, note });
        }
      }
      return;
    }
    const property = propertyOf(j, node);
    if (!property || !isMember(j, node)) {
      return;
    }
    const line = node.loc?.start.line;
    const state = propertyOf(j, node.object) === 'state' && isMember(j, node.object) ? node.object : undefined;
    const current = isRefCurrent(j, node.object) ? node.object : state && isRefCurrent(j, state.object) && state.object;
    if (current && kindOf(current) === 'other') {
      return;
    }
    const onRef = current === node.object;
    const call: unknown = path.parent?.node;
    const isCalled = (j.CallExpression.check(call) || j.OptionalCallExpression.check(call)) && call.callee === node;
    // Only tested, as in `if (ref.current.reset)`, `typeof ref.current.reset` or `ref.current.reset && …`
    const isTested =
      ((j.IfStatement.check(call) || j.ConditionalExpression.check(call)) && call.test === node) ||
      (j.LogicalExpression.check(call) && call.operator === '&&' && call.left === node) ||
      j.UnaryExpression.check(call);
    if (onRef && property === 'reset' && !isCalled && !isTested && !handlers.has(node)) {
      // Whatever calls it passes its own argument, which v7 reads as the data to reset to
      const note = '`reset` passed as a value is called with its caller’s argument; pass `() => ref.current.reset()`';
      report({ slug: RESET, status: 'flagged', line, note });
    } else if (onRef && Object.hasOwn(INSTANCE_MEMBERS, property)) {
      const [slug, note] = INSTANCE_MEMBERS[property];
      report({ slug, status: 'flagged', line, note: `\`.${property}\` through a ref: ${note}` });
    } else if (onRef && property === 'validate') {
      if (j.CallExpression.check(call) && call.callee === node && call.arguments.length > 1) {
        const note = '`validate()` takes only the data';
        report({ slug: 'form-ref-validate-takes-only-the-data', status: 'flagged', line, note });
      }
    } else if (state && current) {
      // A write to `formData` or to something under it, as in `.state.formData.name = x`, `(.state.formData as D).x = y`
      // or `.state.formData.items.find(f).name = x`, whose call gives back an object `formData` holds
      let target = path;
      let mutated = false;
      for (;;) {
        const parent: unknown = target.parent?.node;
        const called =
          (j.CallExpression.check(parent) || j.OptionalCallExpression.check(parent)) && parent.callee === target.node;
        mutated = called && MUTATORS.has(propertyOf(j, target.node) ?? '');
        if (
          mutated ||
          !(
            called ||
            (isMember(j, parent) && parent.object === target.node) ||
            j.TSNonNullExpression.check(parent) ||
            j.TSAsExpression.check(parent)
          )
        ) {
          break;
        }
        target = target.parent;
      }
      const parent: unknown = target.parent?.node;
      const isLeft =
        j.AssignmentExpression.check(parent) ||
        j.AssignmentPattern.check(parent) ||
        j.ForOfStatement.check(parent) ||
        j.ForInStatement.check(parent);
      const written =
        mutated ||
        (isLeft && parent.left === target.node) ||
        // A destructuring target, as in `[ref.current.state.formData] = x`
        j.ArrayPattern.check(parent) ||
        j.RestElement.check(parent) ||
        (j.ObjectProperty.check(parent) &&
          parent.value === target.node &&
          j.ObjectPattern.check(target.parent.parent?.node)) ||
        j.UpdateExpression.check(parent) ||
        (j.UnaryExpression.check(parent) && parent.operator === 'delete') ||
        (j.CallExpression.check(parent) &&
          parent.arguments[0] === target.node &&
          edits.text(parent.callee) === 'Object.assign');
      if (property === 'formData' && !written && kindOf(current) === 'form') {
        // From `state` on, which keeps the `.` or `?.` before it, any parentheses closing after `ref.current`, and any
        // edit inside `ref.current` from overlapping this one; parentheses closing after `state` are kept too
        const closing = edits
          .text({ start: rangeOf(state)[1], end: rangeOf(node)[1] })
          .replace(/\??\.\s*formData$/, '');
        edits.replace({ start: rangeOf(state.property)[0], end: rangeOf(node)[1] }, `getFormData()${closing}`);
        report({ slug: HANDLE, status: 'fixed', line });
      } else if (property === 'formData' && !written) {
        const note = '`.state.formData` through a ref not traced to a Form; read `getFormData()` if it is one';
        report({ slug: HANDLE, status: 'flagged', line, note });
      } else {
        report({ slug: HANDLE, status: 'flagged', line, note: `\`.state.${property}\` through a ref` });
      }
    } else if (onRef && property === 'state' && !propertyOf(j, path.parent?.node)) {
      // `.state.<name>` is the branch above; this is `.state` read whole, such as by destructuring
      report({ slug: HANDLE, status: 'flagged', line, note: '`.state` through a ref' });
    }
  });
  // The rules above follow only `ref.current.…`, so a handle held anywhere else is pointed out instead
  const held = 'a Form handle held outside `ref.current` isn’t followed; check what it reads against `FormRef`';
  root.find(j.Node).forEach(({ node, parent }) => {
    const on: unknown = parent?.node;
    // Stored, passed, returned, put in an object or array, or given as a prop, as in `save(ref.current)`
    const handedOn =
      (j.VariableDeclarator.check(on) && on.init === node) ||
      (j.AssignmentExpression.check(on) && on.right === node) ||
      ((j.CallExpression.check(on) || j.OptionalCallExpression.check(on)) && on.arguments.includes(node as never)) ||
      (j.ArrowFunctionExpression.check(on) && on.body === node) ||
      (j.ObjectProperty.check(on) && on.value === node && !j.ObjectPattern.check(parent.parent?.node)) ||
      j.ReturnStatement.check(on) ||
      j.ArrayExpression.check(on) ||
      (j.JSXExpressionContainer.check(on) && j.JSXAttribute.check(parent.parent?.node));
    if (handedOn && isRefCurrent(j, node) && kindOf(node) === 'form') {
      report({ slug: HANDLE, status: 'possible', line: node.loc?.start.line, note: held });
    }
  });
  root.find(j.JSXAttribute, { name: { name: 'ref' } }).forEach(({ node, parent }) => {
    const callback = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : undefined;
    if (!j.ArrowFunctionExpression.check(callback) && !j.FunctionExpression.check(callback)) {
      return;
    }
    const [param] = callback.params;
    if (!j.Identifier.check(param)) {
      return;
    }
    const isParam = (value: unknown): boolean =>
      j.TSNonNullExpression.check(value) || j.TSAsExpression.check(value)
        ? isParam(value.expression)
        : j.Identifier.check(value) && value.name === param.name;
    if (
      isFormElement(parent.node, context.forms) &&
      // Stored, as in `form = f`, or handed on, as in `setForm(f)`
      (j(callback).find(j.AssignmentExpression, ({ right }) => isParam(right)).length > 0 ||
        j(callback).find(j.CallExpression, ({ arguments: args }) => args.some(isParam)).length > 0)
    ) {
      report({ slug: HANDLE, status: 'possible', line: node.loc?.start.line, note: held });
    }
  });
}
