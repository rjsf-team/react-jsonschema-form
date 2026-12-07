import type { ASTNode, ASTPath } from 'jscodeshift';

import { bindingOf, isBound, isCallOf, isFunction, isMember, nameOf, propertyOf } from './ast.ts';
import { rangeOf } from './edits.ts';
import { isRefCurrent } from './formRefs.ts';
import { isFormElement } from './forms.ts';
import { addNamedImport, namedImports } from './importEdits.ts';
import type { Transform } from './types.ts';

const SLUG = 'fieldpathid-prop-is-fieldpath-and-id';

/**
 * Whether v7 gives a component `fieldPath` beside `id`, which only fields and `FieldTemplate` get, and whether v6
 * already gave it `id`, which only `FieldTemplate` had
 */
type Kind = 'field' | 'fieldTemplate' | 'template';

const getsFieldPath = (kind: Kind | undefined) => kind === 'field' || kind === 'fieldTemplate';

/** v6's types of a component that received `fieldPathId`, from `@rjsf/utils` */
const PROPS_TYPES = new Map<string, Kind>([
  ['Field', 'field'],
  ['FieldProps', 'field'],
  ['FieldTemplateProps', 'fieldTemplate'],
  ...[
    'ArrayFieldTemplateProps',
    'ArrayFieldTitleProps',
    'ArrayFieldDescriptionProps',
    'ArrayFieldItemButtonsTemplateProps',
    'ContainerFieldTemplateProps',
    'ObjectFieldTemplateProps',
    'CyclicSchemaExpandProps',
    'FieldErrorProps',
    'FieldHelpProps',
    'UnsupportedFieldProps',
  ].map((name) => [name, 'template'] as const),
]);

/** The keys of `templates` whose components received `fieldPathId` */
const TEMPLATE_KEYS = new Map<string, Kind>([
  ['FieldTemplate', 'fieldTemplate'],
  ...[
    'ArrayFieldTemplate',
    'ArrayFieldTitleTemplate',
    'ArrayFieldDescriptionTemplate',
    'ArrayFieldItemButtonsTemplate',
    'CyclicSchemaExpandTemplate',
    'FieldErrorTemplate',
    'FieldHelpTemplate',
    'ObjectFieldTemplate',
    'UnsupportedFieldTemplate',
  ].map((name) => [name, 'template'] as const),
]);

/** `@rjsf/utils`' id helpers, which took a `fieldPathId` or a string and now take only the string */
const ID_HELPERS = new Set([
  'titleId',
  'descriptionId',
  'helpId',
  'errorId',
  'examplesId',
  'buttonId',
  'optionalControlsId',
]);

const REMOVED_EXPORTS = new Set(['toFieldPathId', 'FieldPathId', 'useDeepCompareMemo']);

/** React's calls that wrap a component as it is declared */
const WRAPPERS = new Set(['memo', 'forwardRef']);

/**
 * What a read of `fieldPathId` becomes: the node to replace and the name it becomes, through `fieldPathToList()` where
 * v6's list is read as one, or the reason it can't
 */
type Use = { target: unknown; to: 'id' | 'fieldPath'; list?: boolean } | { note: string };

export const fieldPath: Transform = {
  name: 'field-path',
  guideFixtures: [SLUG],
  run({ j, root, edits, forms, importsRjsf, report }) {
    if (!importsRjsf) {
      return;
    }
    const utils = namedImports(j, root, (source) => source === '@rjsf/utils');
    const line = (node: unknown) => (node as { loc?: { start: { line: number } } | null }).loc?.start.line;
    const idHelpers = new Set([...utils].filter(([, imported]) => ID_HELPERS.has(imported)).map(([local]) => local));
    // It took a `fieldPathId` like the id helpers, but v7 doesn't export it, so its argument isn't worth rewriting
    const describedBy = new Set(
      [...utils].filter(([, imported]) => imported === 'ariaDescribedByIds').map(([local]) => local),
    );

    /** The names of the types referred to inside a type annotation */
    const typeNames = (node: unknown) =>
      node
        ? j(node as ASTNode)
            .find(j.TSTypeReference)
            .nodes()
            .map(({ typeName }) => nameOf(j.Identifier.check(typeName) ? typeName : undefined))
        : [];
    /** The kind a props type gives, where one of v6's types appears in it */
    const kindOfType = (node: unknown): Kind | undefined =>
      typeNames(node)
        .map((name) => PROPS_TYPES.get(utils.get(name ?? '') ?? ''))
        .find(Boolean);
    const isEventType = (node: unknown) =>
      typeNames(node).some((name) => name === 'IChangeEvent' || name === 'FormState');

    // Components registered in this file under `fields` or `templates`, by the function or class that renders them
    const registered = new Map<unknown, Kind>();
    root.find(j.ObjectExpression).forEach((path) => {
      const holder: unknown = path.parent?.node;
      const owner: unknown = j.JSXExpressionContainer.check(holder) ? path.parent?.parent?.node : holder;
      let label: unknown;
      if (j.ObjectProperty.check(owner)) {
        label = owner.key;
      } else if (j.VariableDeclarator.check(owner)) {
        label = owner.id;
      } else if (j.JSXAttribute.check(owner)) {
        label = owner.name;
      }
      const group = nameOf(label as { name?: unknown } | undefined);
      if (group !== 'fields' && group !== 'templates') {
        return;
      }
      for (const property of path.node.properties) {
        if ((j.ObjectProperty.check(property) || j.ObjectMethod.check(property)) && j.Identifier.check(property.key)) {
          const kind = group === 'fields' ? 'field' : TEMPLATE_KEYS.get(property.key.name);
          const value: unknown = j.ObjectMethod.check(property) ? property : property.value;
          const declaration: unknown = j.Identifier.check(value) ? bindingOf(j, path, value.name)?.parent?.node : value;
          if (kind) {
            registered.set(j.VariableDeclarator.check(declaration) ? declaration.init : declaration, kind);
          }
        }
      }
    });

    /** The kind a function's or class's annotation or registration in this file gives it */
    const ownKind = (at: ASTPath): Kind | undefined => {
      const { node } = at;
      const declarator: unknown = at.parent?.node;
      if (registered.has(node)) {
        return registered.get(node);
      }
      // A component registered wrapped, as in `memo(F)` or `forwardRef(F)`
      const wrapper: unknown = at.parent?.node;
      if (j.CallExpression.check(wrapper) && wrapper.arguments[0] === node && registered.has(wrapper)) {
        return registered.get(wrapper);
      }
      if (j.ClassDeclaration.check(node) || j.ClassExpression.check(node)) {
        return kindOfType(node.superTypeParameters);
      }
      if (!isFunction(j, node)) {
        return undefined;
      }
      // Only the first parameter is a component's props
      return (
        kindOfType(node.params[0]) ?? (j.VariableDeclarator.check(declarator) ? kindOfType(declarator.id) : undefined)
      );
    };
    const kinds = new Map<unknown, Kind | undefined>();
    /**
     * The kind of the nearest component around `path` whose kind its annotation or registration tells, stopping at an
     * untyped component, whose props are whatever its caller passes
     */
    const kindAt = (path: ASTPath): Kind | undefined => {
      for (let at: ASTPath | null = path; at; at = at.parent as ASTPath | null) {
        if (!kinds.has(at.node)) {
          kinds.set(at.node, ownKind(at));
        }
        const kind = kinds.get(at.node);
        if (kind) {
          return kind;
        }
        // A class method, a constructor included, takes its props from the class
        if (
          isFunction(j, at.node) &&
          !j.ClassMethod.check(at.node) &&
          at.node.params.length > 0 &&
          isPropsParam(at.get('params', 0) as ASTPath)
        ) {
          return undefined;
        }
      }
      return undefined;
    };
    /** The entry of a function's `params` a declared parameter is: itself, or the default `(props = {})` puts it in */
    const paramOf = (declared: ASTPath): ASTPath => {
      const parent = declared.parent as ASTPath | null;
      return parent && j.AssignmentPattern.check(parent.node) && parent.node.left === declared.node ? parent : declared;
    };
    /**
     * The function or class whose props `holder` is, which decides their kind rather than any function the read sits
     * in: the class of `this.props`, the function a props parameter or pattern is first in, or the owner of what a
     * variable is set from
     */
    const propsOwner = (holder: ASTPath, depth = 0): ASTPath | undefined => {
      const { node } = holder;
      if (isMember(j, node)) {
        for (let at = holder.parent as ASTPath | null; at; at = at.parent as ASTPath | null) {
          if (j.ClassDeclaration.check(at.node) || j.ClassExpression.check(at.node)) {
            return at;
          }
        }
        return undefined;
      }
      const binding = j.Identifier.check(node) ? bindingOf(j, holder, node.name) : holder;
      const declared = binding && paramOf(binding);
      const parent = declared?.parent as ASTPath | undefined;
      if (parent && isFunction(j, parent.node) && parent.node.params[0] === declared?.node) {
        // A constructor's props are its class's
        return j.ClassMethod.check(parent.node) && parent.node.kind === 'constructor'
          ? (parent.parent?.parent as ASTPath | undefined)
          : parent;
      }
      return parent && j.VariableDeclarator.check(parent.node) && parent.node.id === declared?.node && depth < 4
        ? propsOwner(parent.get('init') as ASTPath, depth + 1)
        : undefined;
    };
    /** The kind of the component whose props `holder` is, or of the one around it where `props` is bound nowhere */
    const propsKind = (holder: ASTPath) => {
      const owner = propsOwner(holder);
      return owner ? ownKind(owner) : kindAt(holder);
    };

    /** The function a handler expression gives: itself, the one a name holds, or a call's first argument, as `useCallback()`'s */
    const handlerOf = (at: ASTPath, node: unknown, depth = 0): unknown => {
      if (depth > 3) {
        return undefined;
      }
      if (j.Identifier.check(node)) {
        const binding = bindingOf(j, at, node.name);
        const declaration: unknown = binding?.parent?.node;
        return binding && j.VariableDeclarator.check(declaration)
          ? handlerOf(binding, declaration.init, depth + 1)
          : declaration;
      }
      // `this.handleSubmit`: the class's method or property of that name
      if (isMember(j, node) && j.ThisExpression.check(node.object)) {
        const name = propertyOf(j, node);
        const body = j(at).closest(j.ClassBody).nodes()[0];
        const member: unknown =
          name === undefined
            ? undefined
            : body?.body.find((item) => nameOf((item as { key?: { name?: unknown } }).key) === name);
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
    /**
     * Whether a declared name or pattern holds a `Form` event or state, which v7 dropped `fieldPathId` from: typed as
     * one, a `Form` handler's parameter, or a variable set from one
     */
    const declaresEvent = (declared: ASTPath, depth = 0): boolean => {
      const { node } = declared;
      const parent: unknown = declared.parent?.node;
      if (isEventType((node as { typeAnnotation?: unknown }).typeAnnotation)) {
        return true;
      }
      if (isFunction(j, parent)) {
        return isFormHandler(declared.parent as ASTPath);
      }
      return j.VariableDeclarator.check(parent) && parent.id === node && j.Identifier.check(parent.init)
        ? holdsEvent((declared.parent as ASTPath).get('init') as ASTPath, depth + 1)
        : false;
    };
    /** Whether an expression `fieldPathId` is read from is a name holding a `Form` event or state */
    const holdsEvent = (holder: ASTPath, depth = 0): boolean => {
      const { node } = holder;
      // The depth stops a cycle such as `var a = a`
      const binding = j.Identifier.check(node) && depth < 4 ? bindingOf(j, holder, node.name) : undefined;
      return binding !== undefined && declaresEvent(binding, depth);
    };

    /**
     * Whether a parameter is a component's first, its props: a function whose kind its annotation or registration
     * tells, or one capitalised, by React's naming rule
     */
    const isPropsParam = (declared: ASTPath) => {
      const param = paramOf(declared);
      const fn = param.parent as ASTPath | null;
      if (!fn || !isFunction(j, fn.node) || fn.node.params[0] !== param.node) {
        return false;
      }
      if (ownKind(fn) || (j.ClassMethod.check(fn.node) && fn.node.kind === 'constructor')) {
        return true;
      }
      // A component wrapped where it is declared, as in `const F = memo((props) => …)`
      const call: unknown = fn.parent?.node;
      const callee = j.CallExpression.check(call) && call.arguments[0] === fn.node ? call.callee : undefined;
      const wrapped = WRAPPERS.has((j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) ?? '');
      const declarator: unknown = (wrapped ? fn.parent?.parent : fn.parent)?.node;
      let name: string | undefined;
      if (j.FunctionDeclaration.check(fn.node)) {
        name = nameOf(fn.node.id);
      } else if (j.VariableDeclarator.check(declarator) && j.Identifier.check(declarator.id)) {
        name = declarator.id.name;
      }
      return /^[A-Z]/.test(name ?? '') || (!name && j.ExportDefaultDeclaration.check(declarator));
    };
    /** Whether an expression is `props`, `this.props`, a component's first parameter or a variable set from one */
    const isPropsObject = (holder: ASTPath, depth = 0): boolean => {
      const { node } = holder;
      if (
        j.TSNonNullExpression.check(node) ||
        j.TSAsExpression.check(node) ||
        j.TSSatisfiesExpression.check(node) ||
        j.TSTypeAssertion.check(node)
      ) {
        return isPropsObject(holder.get('expression') as ASTPath, depth);
      }
      if (isMember(j, node)) {
        return j.ThisExpression.check(node.object) && propertyOf(j, node) === 'props';
      }
      if (!j.Identifier.check(node)) {
        return false;
      }
      const binding = bindingOf(j, holder, node.name);
      // `props` counts by its name only where nothing binds it; a bound one, such as a `.map()` callback's, must be props
      if (!binding) {
        return node.name === 'props';
      }
      const declared: unknown = binding.parent?.node;
      // `const { props } = this`
      if (
        j.ObjectProperty.check(declared) &&
        declared.value === binding.node &&
        nameOf(declared.key as { name?: unknown }) === 'props'
      ) {
        const from: unknown = binding.parent?.parent?.parent?.node;
        return j.VariableDeclarator.check(from) && j.ThisExpression.check(from.init);
      }
      if (j.VariableDeclarator.check(declared) && declared.id === binding.node && declared.init && depth < 4) {
        return isPropsObject((binding.parent as ASTPath).get('init') as ASTPath, depth + 1);
      }
      return isPropsParam(binding);
    };
    /**
     * Whether `fieldPathId` is read from a component's props, so `id` can stand in for it: from `props`, `this.props` or
     * a component's first parameter; anything else, even inside a known component, such as a helper's parameter, may be
     * a `Form` event or another object, where `id` would be undefined
     */
    const isProps = (holder: ASTPath) => {
      const { node } = holder;
      // A class's `this.state` or other field isn't its props, whatever the class renders
      if (isMember(j, node) && j.ThisExpression.check(node.object)) {
        return propertyOf(j, node) === 'props';
      }
      return isPropsObject(holder);
    };
    /** Whether a pattern destructures a component's props: a component's first parameter, or a variable set from props */
    const isPropsPattern = (pattern: ASTPath) => {
      const declarator: unknown = pattern.parent?.node;
      if (isPropsParam(pattern)) {
        return true;
      }
      return (
        j.VariableDeclarator.check(declarator) &&
        declarator.id === pattern.node &&
        Boolean(declarator.init) &&
        isProps((pattern.parent as ASTPath).get('init') as ASTPath)
      );
    };
    const NOT_PROPS =
      "not known to be read from a component's props; from props, use `id` (or `fieldPath` in a field), and from a `Form` event, see change-event-has-no-fieldpathid";

    /** The second argument of an `onChange()` call that `at` is or sits inside */
    const onChangePathArg = (at: ASTPath): ASTPath | undefined => {
      for (let arg: ASTPath | null = at; arg?.parent; arg = arg.parent as ASTPath | null) {
        const call: unknown = arg.parent.node;
        if (j.CallExpression.check(call) && call.arguments[1] === arg.node) {
          const { callee } = call;
          if ((j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) === 'onChange') {
            return arg;
          }
        }
      }
      return undefined;
    };
    /** Whether an `onChange()` call is the component's own function, such as a class method, rather than the prop */
    const callsOwnOnChange = (call: ASTPath) => {
      const { callee } = call.node as { callee: unknown };
      if (isMember(j, callee)) {
        return j.ThisExpression.check(callee.object);
      }
      const declaration: unknown = bindingOf(j, call, 'onChange')?.parent?.node;
      return j.VariableDeclarator.check(declaration) || j.FunctionDeclaration.check(declaration);
    };
    /** Whether `at` sits in a variable's initialiser, in this function, and that variable is passed on to `onChange()` */
    const storedForOnChange = (at: ASTPath) => {
      for (let node: ASTPath | null = at; node?.parent && !isFunction(j, node.node); node = node.parent as ASTPath) {
        const declarator: unknown = node.parent.node;
        if (j.VariableDeclarator.check(declarator) && declarator.init === node.node) {
          const { id } = declarator;
          return (
            j.Identifier.check(id) &&
            readsOf(((node.parent as ASTPath).scope as { path: ASTPath }).path, id.name).some(
              (read) =>
                read.node !== id && bindingOf(j, read, id.name)?.node === id && onChangePathArg(read) !== undefined,
            )
          );
        }
      }
      return false;
    };
    /** What a read of `fieldPathId` at `ref` becomes, from how it is used in a component of `kind` */
    const useOf = (ref: ASTPath, kind: Kind | undefined): Use => {
      const parent: unknown = ref.parent?.node;
      if (isMember(j, parent) && parent.object === ref.node) {
        const property = propertyOf(j, parent);
        const assigned: unknown = ref.parent?.parent?.node;
        if (
          (j.AssignmentExpression.check(assigned) && assigned.left === parent) ||
          j.UpdateExpression.check(assigned) ||
          (j.UnaryExpression.check(assigned) && assigned.operator === 'delete')
        ) {
          return {
            note: `\`.${property ?? '[…]'}\` of \`fieldPathId\` assigned to; \`id\` and \`fieldPath\` are props`,
          };
        }
        if (property === '$id') {
          return { target: parent, to: 'id' };
        }
        if (property === 'path') {
          if (!getsFieldPath(kind)) {
            return {
              note: '`.path` is the `fieldPath` prop only in a field or `FieldTemplate`; use `fieldPathToList(fieldPath)`',
            };
          }
          // v6's path was a list and v7's `fieldPath` is a string, which only `onChange` takes in its place
          const pathArg = onChangePathArg(ref.parent as ASTPath);
          if (pathArg && callsOwnOnChange(pathArg.parent as ASTPath)) {
            return {
              note: 'passed to a local `onChange`, which may want v6’s list or pass on v7’s `FieldPath` string',
            };
          }
          if (pathArg?.node === parent) {
            return { target: parent, to: 'fieldPath' };
          }
          if (pathArg || storedForOnChange(ref.parent as ASTPath)) {
            return { note: '`onChange` takes a `FieldPath` string; build it with `toFieldPath(segment, fieldPath)`' };
          }
          const listImport: unknown = importedList ? bindingOf(j, ref, importedList)?.parent?.node : undefined;
          return listName && (!importedList || j.ImportSpecifier.check(listImport))
            ? { target: parent, to: 'fieldPath', list: true }
            : { note: '`.path` is a list, which `fieldPath` isn’t; use `fieldPathToList(fieldPath)` from @rjsf/utils' };
        }
        return property === 'name'
          ? { note: 'use `fieldPathToName(fieldPath, options, isMulti)`' }
          : { note: `\`.${property ?? '[…]'}\` of \`fieldPathId\`` };
      }
      if (j.CallExpression.check(parent) && parent.arguments[0] === ref.node && isCallOf(j, parent, idHelpers)) {
        return { target: ref.node, to: 'id' };
      }
      if (j.CallExpression.check(parent) && parent.arguments[0] === ref.node && isCallOf(j, parent, describedBy)) {
        return {
          note: '`ariaDescribedByIds` is no longer exported; use `getControlDescribedBy({ id, presentation })`, see utils-exports-only-what-rjsf-packages-use',
        };
      }
      return { note: '`fieldPathId` passed on whole; pass `id`, or `fieldPath` where a path is wanted' };
    };
    const flag = (node: unknown, note: string) => report({ slug: SLUG, status: 'flagged', line: line(node), note });
    /** `fieldPathToList` as the file imports it, or as it can be added to the file's `@rjsf/utils` import */
    const utilsImport = root
      .find(j.ImportDeclaration, { source: { value: '@rjsf/utils' } })
      // A namespace or bare import can't take a named one
      .filter(
        ({ node }) =>
          node.importKind !== 'type' &&
          (node.specifiers ?? []).some((specifier) => specifier.type === 'ImportSpecifier'),
      )
      .nodes()[0];
    const importedList = [...utils].find(([, imported]) => imported === 'fieldPathToList')?.[0];
    // `import type { FieldProps }` alone, as `verbatimModuleSyntax` code writes it, gets a value import of its own
    const typeImport = utilsImport
      ? undefined
      : root.find(j.ImportDeclaration, { source: { value: '@rjsf/utils' }, importKind: 'type' }).nodes()[0];
    const canAddList =
      (utilsImport ?? typeImport) !== undefined && root.find(j.Identifier, { name: 'fieldPathToList' }).length === 0;
    const listName = importedList ?? (canAddList ? 'fieldPathToList' : undefined);
    let listAdded = false;
    /** `fieldPathToList`'s name, adding its import the first time a rewrite calls it */
    const listCall = () => {
      if (!importedList && !listAdded && utilsImport) {
        addNamedImport(edits, utilsImport, 'fieldPathToList');
        listAdded = true;
      } else if (!importedList && !listAdded && typeImport) {
        const source = edits.text(root.get().node);
        const eol = source.includes('\r\n') ? '\r\n' : '\n';
        // On the line after the type import, so a directive or file pragma above it, or a comment after it on its line,
        // keeps the place it was written for
        const lineEnd = source.indexOf('\n', rangeOf(typeImport)[1]);
        const statement = `import { fieldPathToList } from ${edits.text(typeImport.source)};`;
        const at = lineEnd === -1 ? source.length : lineEnd + 1;
        edits.replace({ start: at, end: at }, lineEnd === -1 ? `${eol}${statement}` : `${statement}${eol}`);
        listAdded = true;
      }
      return listName ?? 'fieldPathToList';
    };
    const eventFlag = (node: unknown) =>
      report({
        slug: 'change-event-has-no-fieldpathid',
        status: 'flagged',
        line: line(node),
        note: 'the event has no `fieldPathId`; the root id is the `idPrefix` you pass to `Form`',
      });

    /** Whether an identifier is a member's or an object key's name, rather than a read of a variable */
    const isKey = (ref: ASTPath) => {
      const parent: unknown = ref.parent?.node;
      return (
        (isMember(j, parent) && parent.property === ref.node && !parent.computed) ||
        (j.ObjectProperty.check(parent) && parent.key === ref.node)
      );
    };
    // ast-types counts a JSX name as an `Identifier`, so the type is matched exactly to leave those out
    const readsOf = (scope: ASTNode | ASTPath, name: string) =>
      j(scope)
        .find(j.Identifier, { type: 'Identifier', name })
        .filter((ref) => !isKey(ref));
    // A read inside a `childFieldPathId` goes with the attribute, which is removed below
    const inChildFieldPathId = (path: ASTPath) =>
      j(path)
        .closest(j.JSXAttribute, { name: { name: 'childFieldPathId' } })
        .size() > 0;

    /** A `Form` ref's `.current.state`, which form-props reports as a read of the handle's missing `state` */
    const isRefState = (node: unknown): boolean =>
      j.TSNonNullExpression.check(node) || j.TSAsExpression.check(node)
        ? isRefState(node.expression)
        : isMember(j, node) && propertyOf(j, node) === 'state' && isRefCurrent(j, node.object);

    // `props.fieldPathId`, `this.props.fieldPathId`: the property becomes `id` or `fieldPath`, keeping what holds it
    // `find(j.MemberExpression)` includes optional members, which ast-types makes a kind of member
    root
      .find(j.MemberExpression)
      .filter((path) => propertyOf(j, path.node) === 'fieldPathId' && !inChildFieldPathId(path))
      .forEach((path) => {
        const { node } = path;
        const object = path.get('object') as ASTPath;
        if (isRefState(object.node)) {
          return;
        }
        if (holdsEvent(object)) {
          eventFlag(node);
          return;
        }
        const use = isProps(object) ? useOf(path, propsKind(object)) : { note: NOT_PROPS };
        if ('note' in use) {
          flag(node, use.note);
        } else {
          if (use.list) {
            edits.insertBefore(use.target, `${listCall()}(`);
            edits.insertAfter(use.target, ')');
          }
          edits.replace({ start: rangeOf(node.property)[0], end: rangeOf(use.target)[1] }, use.to);
          report({ slug: SLUG, status: 'fixed', line: line(node) });
        }
      });

    // `const { fieldPathId } = props`, or the same in a parameter: rewritten where every read of it can be
    root.find(j.ObjectProperty, { key: { name: 'fieldPathId' } }).forEach((path) => {
      const { node } = path;
      const pattern = path.parent as ASTPath;
      const { node: patternNode } = pattern;
      const declarator: unknown = pattern.parent?.node;
      if (
        !j.ObjectPattern.check(patternNode) ||
        (j.VariableDeclarator.check(declarator) && declarator.id === patternNode && isRefState(declarator.init))
      ) {
        return;
      }
      if (declaresEvent(pattern)) {
        eventFlag(node);
        return;
      }
      if (!isPropsPattern(pattern)) {
        flag(node, NOT_PROPS);
        return;
      }
      const { value } = node;
      if (!node.shorthand || !j.Identifier.check(value)) {
        flag(node, 'rename or nested destructuring of `fieldPathId`; destructure `id` and `fieldPath` instead');
        return;
      }
      // ast-types can't tell which of two block-scoped `fieldPathId`s in one function a read refers to
      if (bindingOf(j, path.get('value') as ASTPath, value.name)?.node !== value) {
        flag(node, '`fieldPathId` is declared more than once in this function');
        return;
      }
      // Every read that resolves to this declaration is inside the scope that declares it
      const refs = readsOf((pattern.scope as { path: ASTPath }).path, value.name)
        .filter(
          (ref) => ref.node !== value && !inChildFieldPathId(ref) && bindingOf(j, ref, value.name)?.node === value,
        )
        .paths();
      const kind = propsKind(pattern);
      const uses = refs.map((ref) => ({ ref, use: useOf(ref, kind) }));
      const names = new Set(uses.flatMap(({ use }) => ('to' in use ? [use.to] : [])));
      // A rest element would otherwise collect the props v7 adds, but v6 already gave a `FieldTemplate` its `id`
      const hasRest = patternNode.properties.some((item) => j.RestElement.check(item));
      const idInRest = hasRest && kind === 'fieldTemplate' && names.has('id');
      // Of unknown kind, it may be a `FieldTemplate` registered elsewhere, whose rest held `id` in v6
      const unknownRest = hasRest && !kind;
      if (idInRest) {
        flag(node, 'taking `id` out beside the rest element would leave it out of the rest, which v6 gave it');
      } else if (unknownRest) {
        const note =
          'beside a rest element in a component of unknown kind; a `FieldTemplate` already got `id` in v6, so taking it out would leave it out of the rest';
        flag(node, note);
      }
      if (hasRest ? kind !== 'fieldTemplate' : uses.length === 0) {
        names.add('id');
      }
      if (hasRest && getsFieldPath(kind)) {
        names.add('fieldPath');
      }
      const blocked = [...names].filter((name) => isBound(pattern, name) || refs.some((ref) => isBound(ref, name)));
      const unplaced = uses.flatMap(({ ref, use }) => ('note' in use ? [{ ref, note: use.note }] : []));
      for (const { ref, note } of unplaced) {
        flag(ref.node, note);
      }
      if (blocked.length > 0) {
        flag(node, `\`${blocked.join('`, `')}\` is already a name here`);
      }
      if (idInRest || unknownRest || blocked.length > 0 || unplaced.length > 0) {
        return;
      }
      const kept = (['id', 'fieldPath'] as const).filter((name) => names.has(name));
      edits.replace(node, kept.join(', '));
      if (uses.length === 0) {
        report({ slug: SLUG, status: 'fixed', line: line(node) });
      }
      for (const { use } of uses) {
        if ('to' in use) {
          edits.replace(use.target, use.list ? `${listCall()}(${use.to})` : use.to);
          report({ slug: SLUG, status: 'fixed', line: line(use.target) });
        }
      }
    });

    // The child's `fieldPath` already addresses its data
    root.find(j.JSXAttribute, { name: { name: 'childFieldPathId' } }).forEach(({ node }) => {
      edits.remove(node);
      report({ slug: SLUG, status: 'fixed', line: line(node) });
    });

    root.find(j.ImportSpecifier).forEach(({ node }) => {
      if (REMOVED_EXPORTS.has(utils.get(nameOf(node.local) ?? '') ?? '')) {
        const note = `\`${nameOf(node.imported) ?? ''}\` is removed; see the entry for what replaces it`;
        report({ slug: 'tofieldpathid-and-usedeepcomparememo-removed', status: 'flagged', line: line(node), note });
      }
    });

    /**
     * The props a read of their `errorSchema` is taken from: `props.errorSchema`, or a name destructured from it or set
     * from one; a variable of that name holding errors of the field's own isn't one
     */
    const errorSchemaHolder = (ref: ASTPath, depth = 0): ASTPath | undefined => {
      const { node } = ref;
      if (isMember(j, node)) {
        const object = ref.get('object') as ASTPath;
        return propertyOf(j, node) === 'errorSchema' && isPropsObject(object) ? object : undefined;
      }
      const binding = j.Identifier.check(node) && depth < 4 ? bindingOf(j, ref, node.name) : undefined;
      // `{ errorSchema: es = {} }` puts the name in a default
      const value = j.AssignmentPattern.check(binding?.parent?.node) ? (binding?.parent as ASTPath) : binding;
      const property = value?.parent as ASTPath | undefined;
      const pattern = property?.parent as ASTPath | undefined;
      if (
        j.ObjectProperty.check(property?.node) &&
        property.node.value === value?.node &&
        nameOf(property.node.key as { name?: unknown }) === 'errorSchema' &&
        pattern &&
        j.ObjectPattern.check(pattern.node)
      ) {
        return isPropsPattern(pattern) ? pattern : undefined;
      }
      const declarator = binding?.parent as ASTPath | undefined;
      return declarator && j.VariableDeclarator.check(declarator.node) && declarator.node.id === binding?.node
        ? errorSchemaHolder(declarator.get('init') as ASTPath, depth + 1)
        : undefined;
    };
    // A field that hands its `errorSchema` prop back to `onChange` now claims every error in it as its own; only in a
    // known field, since an `onChange` elsewhere, such as a `Form`'s, isn't a field's
    root.find(j.CallExpression).forEach((path) => {
      const { node } = path;
      const callee = j.Identifier.check(node.callee) ? node.callee.name : propertyOf(j, node.callee);
      if (callee !== 'onChange' || node.arguments.length < 3) {
        return;
      }
      const errors = path.get('arguments', 2) as ASTPath;
      const reads = [
        errors,
        ...j(errors).find(j.MemberExpression).paths(),
        ...j(errors)
          .find(j.Identifier, { type: 'Identifier' })
          .filter((ref) => !isKey(ref))
          .paths(),
      ];
      const handsBack = reads.some((ref) => {
        const holder = errorSchemaHolder(ref);
        return holder !== undefined && getsFieldPath(propsKind(holder));
      });
      if (handsBack) {
        const note = 'pass only the errors this field raises, not its `errorSchema` prop';
        report({ slug: 'onchange-error-schema-is-the-field-own-errors', status: 'flagged', line: line(node), note });
      }
    });
  },
};
