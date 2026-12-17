import type { ASTNode, ClassBody, JSCodeshift, TSTypeQuery } from 'jscodeshift';

import { isMember, nameOf, propertyOf } from './ast.ts';
import { rangeOf } from './edits.ts';
import { isFormElement } from './forms.ts';
import { addNamedImport, importedAs } from './importEdits.ts';
import type { TransformContext } from './types.ts';

export const HANDLE = 'form-ref-is-a-formref-handle';
const EXTENDED = 'form-cannot-be-extended-by-a-class';

/** What v6's `Form` instance had that v7's `FormRef` handle doesn't, by the guide entry about each */
const INSTANCE_MEMBERS: Record<string, [slug: string, note: string]> = {
  setState: [HANDLE, 'use `setFieldValue(path, value)`'],
  formElement: [
    HANDLE,
    'call `submit()` or `reset()` on the handle, which doesn’t expose the DOM element; to reach it, give the Form an `id` and look it up by that',
  ],
  omitExtraData: ['form-omit-extra-data-method-removed', 'use `SchemaUtils.omitExtraData(schema, formData)`'],
};

/** React's own hooks that take a dependency list, by the index of that argument; a custom hook's array may be data */
export const DEPS_AT = new Map([
  ['useEffect', 1],
  ['useLayoutEffect', 1],
  ['useInsertionEffect', 1],
  ['useCallback', 1],
  ['useMemo', 1],
  ['useImperativeHandle', 2],
]);

/** Array, Map and Set methods that change what they are called on, so a call of one under `formData` is a write */
export const MUTATORS = new Set([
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

/** Whether a node reads `.current` off something, as a ref does, looking through a `!` or an `as` */
export const isRefCurrent = (j: JSCodeshift, node: unknown): boolean =>
  j.TSNonNullExpression.check(node) || j.TSAsExpression.check(node)
    ? isRefCurrent(j, node.expression)
    : propertyOf(j, node) === 'current';

type RefKind = 'form' | 'other';

/** A Form outranks a ref typed through a type the file can't trace, which may be a Form's, and that outranks other */
const RANK = ['other', 'untraced', 'form'];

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
 * shortcut: matched by text, not by scope, so a name reused in another function shares its kind; a Form wins a tie,
 * then an untraced type, and a name, parameter's member or destructured name is other only where none of that name
 * is typed otherwise
 */
function refKinds(context: TransformContext): Map<string, RefKind> {
  const { j, root, edits, forms } = context;
  const { form } = coreForm(context);
  const formTypes = new Set([form, importedAs(j, root, '@rjsf/core', 'FormRef')]);
  const kinds = new Map<string, RefKind | 'untraced'>();
  const untraced = new Set<string | undefined>();
  root.find(j.ImportDeclaration).forEach(({ node }) => {
    for (const specifier of node.specifiers ?? []) {
      untraced.add(nameOf(specifier.local));
    }
  });
  // v7's Form is a function component, so a subclass of v6's no longer works the same, whatever its refs hold
  const extendsForm = (node: { superClass?: unknown }) =>
    form !== undefined && j.Identifier.check(node.superClass) && node.superClass.name === form;
  root.find(j.ClassDeclaration).forEach(({ node }) => {
    if (extendsForm(node)) {
      untraced.add(nameOf(node.id));
    }
  });
  // `const MyForm = class extends Form {}` goes by its variable's name
  root.find(j.ClassExpression).forEach(({ node, parent }) => {
    if (extendsForm(node)) {
      const declarator: unknown = parent.node;
      untraced.add(nameOf(j.VariableDeclarator.check(declarator) ? (declarator.id as { name?: unknown }) : node.id));
    }
  });
  // A type parameter, as in `RefObject<T>`, stands for whatever its caller passes, a Form included
  root.find(j.TSTypeParameter).forEach(({ node }) => {
    untraced.add(typeof node.name === 'string' ? node.name : nameOf(node.name));
  });
  const set = (key: string, kind: RefKind | 'untraced' | undefined) => {
    if (kind && RANK.indexOf(kind) > RANK.indexOf(kinds.get(key) ?? '')) {
      kinds.set(key, kind);
    }
  };
  /**
   * Whether a type names a Form type or an untraced one anywhere in it, as `Form & X`, `Maybe<AppForm>` or
   * `InstanceType<typeof AppForm>` do
   */
  const mentions = (type: ASTNode): boolean =>
    [type, ...j(type).find(j.TSTypeReference).nodes(), ...j(type).find(j.TSTypeQuery).nodes()].some((node) => {
      let name = '';
      if (j.TSTypeReference.check(node)) {
        name = edits.text(node.typeName);
      } else if (j.TSTypeQuery.check(node)) {
        name = edits.text(node.exprName);
      }
      return formTypes.has(name) || untraced.has(name.split('.')[0]);
    });
  const typeKind = (node: unknown): RefKind | undefined => {
    if (j.TSParenthesizedType.check(node)) {
      return typeKind(node.typeAnnotation);
    }
    if (j.TSUnionType.check(node)) {
      // `Form | null`, as React 19's `RefObject<T | null>` is written
      const members = node.types.map(typeKind);
      if (members.includes('form')) {
        return 'form';
      }
      // A member that may be a Form's, as in `AppForm | HTMLElement`, leaves it untraced; a keyword such as `null` doesn't
      const untracedMember = node.types.some((type, index) => !members[index] && j.TSTypeReference.check(type));
      return untracedMember ? undefined : members.find(Boolean);
    }
    if (!j.TSTypeReference.check(node)) {
      return undefined;
    }
    const name = edits.text(node.typeName);
    if (formTypes.has(name)) {
      return 'form';
    }
    const [held] = node.typeParameters?.params ?? [];
    if (name === 'InstanceType' && j.TSTypeQuery.check(held)) {
      const of = edits.text(held.exprName);
      if (formTypes.has(of) || forms.has(of)) {
        return 'form';
      }
      return untraced.has(of.split('.')[0]) ? undefined : 'other';
    }
    // `RefObject<T>`, `MutableRefObject<T>`, `ForwardedRef<T>` and the like hold a `T`
    if (/Ref(?:Object)?$/.test(name) && held) {
      return typeKind(held);
    }
    // A type from another module may be a Form's, so only one the file declares, or a global such as a DOM type, is other
    return untraced.has(name.split('.')[0]) || (node.typeParameters && mentions(node.typeParameters))
      ? undefined
      : 'other';
  };
  // An alias such as `type MyForm = Form<D>`, or an interface extending a Form type, names a Form type too, in either
  // order; one otherwise naming a Form or an untraced type, or an interface extending an untraced one, is untraced
  // shortcut: an alias of a ref type, `type H = RefObject<Form>`, counts as Form too, so `useRef<H>` (a ref holding a
  // ref) is traced as a Form ref; keep the two alias kinds apart if that shape turns up
  const aliases = root.find(j.TSTypeAliasDeclaration).nodes();
  const interfaces = root.find(j.TSInterfaceDeclaration).nodes();
  for (let size = -1; size !== formTypes.size + untraced.size;) {
    size = formTypes.size + untraced.size;
    for (const node of aliases) {
      const kind = typeKind(node.typeAnnotation);
      if (kind === 'form') {
        formTypes.add(nameOf(node.id));
      } else if (!kind && mentions(node.typeAnnotation)) {
        untraced.add(nameOf(node.id));
      }
    }
    for (const node of interfaces) {
      const bases = (node.extends ?? []).map(({ expression }) => edits.text(expression));
      if (bases.some((base) => formTypes.has(base))) {
        formTypes.add(edits.text(node.id));
      } else if (bases.some((base) => untraced.has(base.split('.')[0]))) {
        untraced.add(edits.text(node.id));
      }
    }
  }
  /** A type's kind, or untraced where it names a Form or untraced type the kind doesn't settle, as `AppForm` does */
  const tracedKind = (type: unknown) =>
    typeKind(type) ?? (type && mentions(type as ASTNode) ? ('untraced' as const) : undefined);
  const madeKind = (node: unknown) =>
    j.CallExpression.check(node) && /(?:^|\.)(?:useRef|createRef)$/.test(edits.text(node.callee))
      ? tracedKind((node as { typeParameters?: { params: unknown[] } }).typeParameters?.params[0])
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
  // A ref declared as a member of an annotated object, as a wrapper's props often are: `{ formRef }: P`, `props: P`
  const declared = new Map<string | undefined, unknown[]>();
  for (const node of interfaces) {
    declared.set(edits.text(node.id), node.body.body);
  }
  for (const node of aliases) {
    if (j.TSTypeLiteral.check(node.typeAnnotation)) {
      declared.set(nameOf(node.id), node.typeAnnotation.members);
    }
  }
  const membersOf = (type: unknown): unknown[] => {
    if (j.TSTypeLiteral.check(type)) {
      return type.members;
    }
    return j.TSTypeReference.check(type) ? (declared.get(edits.text(type.typeName)) ?? []) : [];
  };
  const memberKinds = (type: unknown) =>
    membersOf(type).flatMap((member) =>
      j.TSPropertySignature.check(member) && nameOf(member.key as { name?: unknown })
        ? [[nameOf(member.key as { name?: unknown }), tracedKind(member.typeAnnotation?.typeAnnotation)] as const]
        : [],
    );
  const annotationOf = (node: unknown) =>
    (node as { typeAnnotation?: { typeAnnotation?: unknown } | null }).typeAnnotation?.typeAnnotation;
  // Every parameter or variable named `props` shares `props.formRef`, so it is other only where each one's type says so
  const bindings = [
    ...root
      .find(j.Function)
      .nodes()
      .flatMap(({ params }) => params.map((param) => (j.AssignmentPattern.check(param) ? param.left : param))),
    ...root
      .find(j.VariableDeclarator)
      .nodes()
      .map(({ id }) => id),
  ];
  const others = new Set<string>();
  root.find(j.Identifier).forEach(({ node }) => {
    set(node.name, tracedKind(annotationOf(node)));
    for (const [key, kind] of memberKinds(annotationOf(node))) {
      const member = `${node.name}.${key}`;
      if (kind === 'other') {
        others.add(member);
      } else {
        set(member, kind);
      }
    }
  });
  for (const member of others) {
    const [name, key] = member.split('.');
    const saysOther = (param: unknown) =>
      !j.Identifier.check(param) ||
      param.name !== name ||
      memberKinds(annotationOf(param)).some(([k, kind]) => k === key && kind === 'other');
    if (bindings.every(saysOther)) {
      set(member, 'other');
    }
  }
  // A destructured name is shared the same way, so it is other only where every pattern, parameter or variable binding
  // it says so
  const bound = new Map<string, (RefKind | 'untraced' | undefined)[]>();
  root.find(j.ObjectPattern).forEach(({ node }) => {
    const members = new Map(memberKinds(annotationOf(node)));
    for (const property of node.properties) {
      const local = j.ObjectProperty.check(property) ? property.value : undefined;
      const name = j.AssignmentPattern.check(local) ? local.left : local;
      if (j.ObjectProperty.check(property) && j.Identifier.check(name)) {
        const kind = members.get(nameOf(property.key as { name?: unknown }));
        bound.set(name.name, [...(bound.get(name.name) ?? []), kind]);
      }
    }
  });
  for (const binding of bindings) {
    if (j.Identifier.check(binding)) {
      bound.get(binding.name)?.push(tracedKind(annotationOf(binding)));
    }
  }
  for (const [name, found] of bound) {
    for (const kind of found) {
      if (kind !== 'other' || found.every((each) => each === 'other')) {
        set(name, kind);
      }
    }
  }
  root.find(j.VariableDeclarator).forEach(({ node }) => {
    if (j.Identifier.check(node.id)) {
      set(node.id.name, madeKind(node.init));
    }
  });
  root.find(j.ClassProperty).forEach(({ node }) => {
    if (j.Identifier.check(node.key)) {
      const annotation = (node.typeAnnotation as { typeAnnotation?: unknown } | null)?.typeAnnotation;
      set(`this.${node.key.name}`, madeKind(node.value) ?? tracedKind(annotation));
    }
  });
  root.find(j.AssignmentExpression).forEach(({ node }) => {
    set(edits.text(node.left), madeKind(node.right));
  });
  return new Map([...kinds].filter((entry): entry is [string, RefKind] => entry[1] !== 'untraced'));
}

/** `Form` from `@rjsf/core` written as a type is v6's instance type, which v7 calls `FormRef`, wherever it appears */
function refTypes(context: TransformContext) {
  const { j, root, edits, report } = context;
  const { declaration, form } = coreForm(context);
  // A value typed as the instance itself, not as a ref to it, is read without `.current`, which the read rules don't
  // follow; `FormRef` too, so a second run's report still has it
  const instanceTypes = new Set([form, importedAs(j, root, '@rjsf/core', 'FormRef')].filter(Boolean));
  root.find(j.TSTypeReference).forEach((path) => {
    if (!instanceTypes.has(nameOf(path.node.typeName as { name?: unknown }))) {
      return;
    }
    const outer = (j.TSUnionType.check(path.parent?.node) ? path.parent : path) as typeof path;
    const holder: unknown = outer.parent?.parent?.node;
    const holds = j.Identifier.check(holder) || j.ClassProperty.check(holder) || j.TSPropertySignature.check(holder);
    if (j.TSTypeAnnotation.check(outer.parent?.node) && holds) {
      const note =
        'a Form handle typed here is read without `.current`, which isn’t followed; check its `.state`, `.setState` and methods against `FormRef`';
      report({ slug: HANDLE, status: 'possible', line: path.node.loc?.start.line, note });
    }
  });
  if (!declaration || !form) {
    return;
  }
  for (const node of [...root.find(j.ClassDeclaration).nodes(), ...root.find(j.ClassExpression).nodes()]) {
    if (j.Identifier.check(node.superClass) && node.superClass.name === form) {
      const note = 'v7’s `Form` is a function component, which a class can’t extend; wrap it and pass its ref on';
      report({ slug: EXTENDED, status: 'flagged', line: node.loc?.start.line, note });
    }
  }
  // An interface's `extends Form<D>` names the type the same way, as an expression rather than a type reference
  const references = [
    ...root
      .find(j.TSTypeReference, { typeName: { name: form } })
      .nodes()
      .map((node) => ({ node, name: node.typeName, typeParameters: node.typeParameters })),
    ...root
      .find(j.TSExpressionWithTypeArguments, { expression: { name: form } })
      .nodes()
      .map((node) => ({ node, name: node.expression, typeParameters: node.typeParameters })),
    // v7's `Form` is a function component, which `InstanceType` doesn't take; `typeof Form<D>` keeps its `<D>`
    ...root
      .find(j.TSTypeReference, { typeName: { name: 'InstanceType' } })
      .filter(({ node }) => {
        const [held] = node.typeParameters?.params ?? [];
        return j.TSTypeQuery.check(held) && nameOf(held.exprName as { name?: unknown }) === form;
      })
      .nodes()
      .map((node) => {
        const held = node.typeParameters?.params[0] as TSTypeQuery & { typeParameters?: typeof node.typeParameters };
        const [start, end] = rangeOf(node);
        return {
          node,
          name: { start, end: rangeOf(held.exprName)[1] },
          typeParameters: held.typeParameters,
          closing: { start: rangeOf(held)[1], end },
        };
      }),
  ];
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
  } else {
    const others = root
      .find(j.ImportDeclaration, { source: { value: declaration.source.value } })
      .nodes()
      .filter((other) => other !== declaration);
    if (!existing && ![declaration, ...others].some((target) => addNamedImport(edits, target, 'FormRef', true))) {
      // Such as `import type Form` or `import Form, * as Core`, which can't take a named import
      const semicolon = edits.text(declaration).endsWith(';') ? ';' : '';
      edits.insertAfter(declaration, `\nimport type { FormRef } from ${edits.text(declaration.source)}${semicolon}`);
    }
    references.forEach((reference) => {
      const { node, name, typeParameters } = reference;
      // v6's bare `Form` typed the data as `any`, which a bare `FormRef` would type as `unknown`
      edits.replace(name, `${existing ?? 'FormRef'}${typeParameters ? '' : '<any>'}`);
      if ('closing' in reference) {
        edits.replace(reference.closing, '');
      }
      // v6's `Form` also took the schema and context types, which `FormRef` doesn't
      const [data, ...rest] = typeParameters?.params ?? [];
      if (rest.length > 0) {
        edits.replaceAfter(data, typeParameters, '>');
      }
      const note = data ? undefined : 'v6’s bare `Form` typed the form data as `any`; give `FormRef` your data type';
      report({ slug: HANDLE, status: 'fixed', line: node.loc?.start.line, note });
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
          report({ slug: RESET, status: 'flagged', line, note, warns: true });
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
    // Only tested, as in `if (ref.current.reset)`, `typeof ref.current.reset` or `ref.current.reset && …`, also as
    // the side of a `&&`, `||` or `??` that is itself only tested, as in `if (ref.current && ref.current.reset)`
    let operand = path;
    for (;;) {
      const up: unknown = operand.parent?.node;
      if (!j.LogicalExpression.check(up) || (up.operator === '&&' && up.left === operand.node)) {
        break;
      }
      operand = operand.parent;
    }
    const test: unknown = operand.parent?.node;
    // Called through a fallback, as in `(ref.current.reset || noop)()`, is called with no argument too
    const isCalledVia =
      (j.CallExpression.check(test) || j.OptionalCallExpression.check(test)) && test.callee === operand.node;
    const isTested =
      ((j.IfStatement.check(test) || j.ConditionalExpression.check(test)) && test.test === operand.node) ||
      (j.LogicalExpression.check(test) && test.operator === '&&' && test.left === operand.node) ||
      j.UnaryExpression.check(test);
    if (onRef && property === 'reset' && !isCalled && !isCalledVia && !isTested && !handlers.has(node)) {
      // Whatever calls it passes its own argument, which v7 reads as the data to reset to
      const note = '`reset` passed as a value is called with its caller’s argument; pass `() => ref.current.reset()`';
      // No warning: one fires only for an event, and the caller may pass any argument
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
        // edit inside `ref.current` from overlapping this one; parentheses closing after `state` are kept too, and so
        // is a comment on either side of the `.` that goes
        const closing = edits
          .text({ start: rangeOf(state)[1], end: rangeOf(node.property)[0] })
          .replace(/^((?:\s|\)|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*)\??\./, '$1');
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
  // A dependency list only compares what it holds, by the hook's name however React is imported, aliases included
  const depsAt = new Map([
    ...DEPS_AT,
    ...[...DEPS_AT].map(([hook, at]): [string, number] => [importedAs(j, root, 'react', hook) ?? hook, at]),
  ]);
  const isHookDeps = (list: unknown, call: unknown) => {
    if (!j.CallExpression.check(call)) {
      return false;
    }
    const { callee } = call;
    const member = j.MemberExpression.check(callee) && !callee.computed ? callee.property : undefined;
    const name = nameOf((j.Identifier.check(callee) ? callee : member) as { name?: unknown } | undefined) ?? '';
    return call.arguments.indexOf(list as never) === (depsAt.get(name) ?? -1);
  };
  root.find(j.Node).forEach((path) => {
    const { node } = path;
    // A branch of `?:`, or a side of `&&`, `||` or `??` that may be its value, is handed on with what holds it
    let at = path;
    for (;;) {
      const up: unknown = at.parent?.node;
      if (
        !(j.ConditionalExpression.check(up) && up.test !== at.node) &&
        !(j.LogicalExpression.check(up) && (up.operator !== '&&' || up.right === at.node))
      ) {
        break;
      }
      at = at.parent;
    }
    const on: unknown = at.parent?.node;
    const value = at.node;
    // Stored, passed, returned, put in an object or array, or given as a prop, as in `save(ref.current)`
    const handedOn =
      (j.VariableDeclarator.check(on) && on.init === value) ||
      (j.AssignmentExpression.check(on) && on.right === value) ||
      ((j.CallExpression.check(on) || j.OptionalCallExpression.check(on)) && on.arguments.includes(value as never)) ||
      (j.ArrowFunctionExpression.check(on) && on.body === value) ||
      (j.ObjectProperty.check(on) && on.value === value && !j.ObjectPattern.check(at.parent.parent?.node)) ||
      j.ReturnStatement.check(on) ||
      (j.ArrayExpression.check(on) && !isHookDeps(on, at.parent.parent?.node)) ||
      (j.JSXExpressionContainer.check(on) && j.JSXAttribute.check(at.parent.parent?.node));
    if (handedOn && isRefCurrent(j, node) && kindOf(node) === 'form') {
      report({ slug: HANDLE, status: 'possible', line: node.loc?.start.line, note: held });
    }
  });
  /** What a pattern takes apart, such as `props.formRef` for the inner one of `const { formRef: { current } } = props` */
  const sourceOf = (path: { node: unknown; parent?: typeof path | null }): string | undefined => {
    const on: unknown = path.parent?.node;
    let whole: unknown;
    if (j.VariableDeclarator.check(on)) {
      whole = on.init;
    } else if (j.AssignmentExpression.check(on)) {
      whole = on.right;
    }
    // Looking through a `!` or an `as`, as in `const { current } = ref!`
    while (j.TSNonNullExpression.check(whole) || j.TSAsExpression.check(whole)) {
      whole = whole.expression;
    }
    if (whole) {
      return edits.text(whole);
    }
    const outer = j.ObjectProperty.check(on) && on.value === path.node && path.parent?.parent;
    const key = outer && nameOf(on.key as { name?: unknown });
    const from = outer && j.ObjectPattern.check(outer.node) ? sourceOf(outer) : undefined;
    return from && key ? `${from}.${key}` : undefined;
  };
  // Taken off the ref whole, as in `const { current: form } = ref`
  root.find(j.ObjectPattern).forEach((path) => {
    const { node } = path;
    const takesCurrent = node.properties.some(
      (property) => j.ObjectProperty.check(property) && nameOf(property.key as { name?: unknown }) === 'current',
    );
    if (takesCurrent && kinds.get(sourceOf(path) ?? '') === 'form') {
      report({ slug: HANDLE, status: 'possible', line: node.loc?.start.line, note: held });
    }
  });
  const declarators = root.find(j.VariableDeclarator).nodes();
  // A state setter given as the ref stores the handle, as in `const [form, setForm] = useState()` and `ref={setForm}`
  const isSetter = (value: unknown) =>
    j.Identifier.check(value) &&
    declarators.some(
      ({ id, init }) =>
        j.ArrayPattern.check(id) &&
        j.Identifier.check(id.elements[1]) &&
        id.elements[1].name === value.name &&
        j.CallExpression.check(init) &&
        /(?:^|\.)useState$/.test(edits.text(init.callee)),
    );
  /**
   * The function a ref callback names in the scope it is passed in, as in `const onRef = useCallback((f) => …)` or
   * `function onRef(f) {…}` and `ref={onRef}`, or a member of the class it is passed in by its name, as in
   * `setForm = (f) => …` or `setForm(f) {…}` and `ref={this.setForm}`
   */
  const resolve = (value: unknown, scope: unknown, own: ClassBody | undefined): unknown => {
    const member = isMember(j, value) && j.ThisExpression.check(value.object) ? propertyOf(j, value) : undefined;
    if (member) {
      // The class's own members only, not those of a class nested in one of its methods
      const found = own?.body.find(
        (item) =>
          (j.ClassMethod.check(item) || j.ClassProperty.check(item)) &&
          !item.static &&
          nameOf(item.key as { name?: unknown }) === member,
      );
      return j.ClassProperty.check(found) ? found.value : found;
    }
    if (!j.Identifier.check(value)) {
      return value;
    }
    const binding = (
      scope as {
        lookup: (name: string) => {
          getBindings: () => Record<string, { node: unknown; parent?: { node: unknown } }[] | undefined>;
        } | null;
      } | null
    )
      ?.lookup(value.name)
      ?.getBindings()[value.name]?.[0];
    const declaration: unknown = binding?.parent?.node;
    if (j.FunctionDeclaration.check(declaration)) {
      // A parameter is bound under the function that declares it too, and is a value its caller passes
      return declaration.id === binding?.node ? declaration : undefined;
    }
    const init = j.VariableDeclarator.check(declaration) ? declaration.init : undefined;
    return j.CallExpression.check(init) ? init.arguments[0] : init;
  };
  root.find(j.JSXAttribute, { name: { name: 'ref' } }).forEach((path) => {
    const { node, parent, scope } = path;
    const given = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : undefined;
    if (isSetter(given) && isFormElement(parent.node, context.forms)) {
      report({ slug: HANDLE, status: 'possible', line: node.loc?.start.line, note: held });
      return;
    }
    const callback = resolve(given, scope, j(path).closest(j.ClassBody).nodes()[0]);
    if (
      !j.ArrowFunctionExpression.check(callback) &&
      !j.FunctionExpression.check(callback) &&
      !j.FunctionDeclaration.check(callback) &&
      !j.ClassMethod.check(callback)
    ) {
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
