import type { ASTNode, ASTPath, CallExpression, Identifier } from 'jscodeshift';

import { bindingOf, isBound, isCallOf, isFunction, isMember, nameOf, propertyOf } from './ast.ts';
import { rangeOf } from './edits.ts';
import { DEPS_AT, isRefCurrent, MUTATORS } from './formRefs.ts';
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

/** `@rjsf/utils`' types of a widget or `BaseInputTemplate`, which raise errors through `onChange`'s second argument */
const WIDGET_TYPES = new Set(['Widget', 'WidgetProps', 'BaseInputTemplateProps']);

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

/** Assignments that may store their right side in their target */
const STORES = new Set(['=', '??=', '||=', '&&=']);

/** A list's methods that return a list from it: a new one, or the one they are called on */
const LIST_METHODS = new Set([
  'concat',
  'copyWithin',
  'fill',
  'filter',
  'flat',
  'flatMap',
  'map',
  'reverse',
  'slice',
  'sort',
  'toReversed',
  'toSorted',
  'toSpliced',
  'with',
]);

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

    /** The function, class or variable `name` declares where `at` is; none for a parameter, whose value is anything */
    const declarationOf = (at: ASTPath, name: string): ASTPath | undefined => {
      const binding = bindingOf(j, at, name);
      const declared = binding?.parent as ASTPath | undefined;
      return (declared?.node as { id?: unknown } | undefined)?.id === binding?.node ? declared : undefined;
    };
    /** What a registered value renders: itself, what a name holds, or the component `memo(F)` or `forwardRef(F)` wraps */
    const componentOf = (at: ASTPath, value: unknown, depth = 0): unknown => {
      if (depth > 3) {
        return value;
      }
      if (j.Identifier.check(value)) {
        const declared = declarationOf(at, value.name);
        const declaration: unknown = declared?.node;
        return declared
          ? componentOf(declared, j.VariableDeclarator.check(declaration) ? declaration.init : declaration, depth + 1)
          : undefined;
      }
      const callee: unknown = j.CallExpression.check(value) ? value.callee : undefined;
      return j.CallExpression.check(value) &&
        WRAPPERS.has((j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) ?? '') &&
        j.Identifier.check(value.arguments[0])
        ? componentOf(at, value.arguments[0], depth + 1)
        : value;
    };
    /** An object key's name, quoted or not, as a registry name such as `'my-widget'` must be */
    const keyName = (key: unknown) =>
      j.StringLiteral.check(key) ? key.value : nameOf(key as { name?: unknown } | undefined);
    // Components registered in this file under `fields` or `templates`, by the function or class that renders them
    const registered = new Map<unknown, Kind>();
    // And under `widgets`, or as `BaseInputTemplate`, which raise errors through `onChange` but get neither `fieldPathId`
    // nor `fieldPath`
    const widgets = new Set<unknown>();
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
      const group = keyName(label);
      if (group !== 'fields' && group !== 'templates' && group !== 'widgets') {
        return;
      }
      for (const property of path.node.properties) {
        const isEntry = j.ObjectProperty.check(property) || j.ObjectMethod.check(property);
        const name = isEntry ? keyName(property.key) : undefined;
        if (isEntry && name !== undefined) {
          const kind = group === 'fields' ? 'field' : TEMPLATE_KEYS.get(name);
          const component = componentOf(path, j.ObjectMethod.check(property) ? property : property.value);
          const widget = group === 'widgets' || (group === 'templates' && name === 'BaseInputTemplate');
          if (widget && component) {
            widgets.add(component);
          } else if (kind && component) {
            registered.set(component, kind);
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
    /** Whether a function or class is a widget, by its annotation or registration in this file */
    const isWidget = (at: ASTPath) => {
      const { node } = at;
      const declarator: unknown = at.parent?.node;
      const isWidgetType = (type: unknown) =>
        typeNames(type).some((name) => WIDGET_TYPES.has(utils.get(name ?? '') ?? ''));
      if (
        widgets.has(node) ||
        (j.CallExpression.check(declarator) && declarator.arguments[0] === node && widgets.has(declarator))
      ) {
        return true;
      }
      if (j.ClassDeclaration.check(node) || j.ClassExpression.check(node)) {
        return isWidgetType(node.superTypeParameters);
      }
      return (
        isFunction(j, node) &&
        (isWidgetType(node.params[0]) || (j.VariableDeclarator.check(declarator) && isWidgetType(declarator.id)))
      );
    };
    /** A class member's name, from its key or a non-computed `this.` read of it, with `#` before a private one */
    const memberName = (node: unknown) => {
      const isPrivate = j.PrivateName.check(node);
      const name = nameOf((isPrivate ? node.id : node) as { name?: unknown });
      return isPrivate && name !== undefined ? `#${name}` : name;
    };
    const isCast = (node: unknown) =>
      j.TSNonNullExpression.check(node) ||
      j.TSAsExpression.check(node) ||
      j.TSSatisfiesExpression.check(node) ||
      j.TSTypeAssertion.check(node);
    /** Whether a declared name is `props` taken from `this`, as in `const { props } = this` */
    const isThisProps = (binding: ASTPath) => {
      const declared: unknown = binding.parent?.node;
      const from: unknown = binding.parent?.parent?.parent?.node;
      return (
        j.ObjectProperty.check(declared) &&
        declared.value === binding.node &&
        nameOf(declared.key as { name?: unknown }) === 'props' &&
        j.VariableDeclarator.check(from) &&
        j.ThisExpression.check(from.init)
      );
    };
    const classAround = (path: ASTPath): ASTPath | undefined => {
      for (let at = path.parent as ASTPath | null; at; at = at.parent as ASTPath | null) {
        if (j.ClassDeclaration.check(at.node) || j.ClassExpression.check(at.node)) {
          return at;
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
      if (isCast(node)) {
        return propsOwner(holder.get('expression') as ASTPath, depth);
      }
      if (isMember(j, node)) {
        return classAround(holder);
      }
      const binding = j.Identifier.check(node) ? bindingOf(j, holder, node.name) : holder;
      if (binding && isThisProps(binding)) {
        return classAround(binding);
      }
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
    /** The kind of the component whose props `holder` is; with none to trace, such as an unbound `props`, unknown */
    const propsKind = (holder: ASTPath) => {
      const owner = propsOwner(holder);
      return owner ? ownKind(owner) : undefined;
    };

    /** The function a handler expression gives: itself, the one a name holds, or a call's first argument, as `useCallback()`'s */
    const handlerOf = (at: ASTPath, node: unknown, depth = 0): unknown => {
      if (depth > 3) {
        return undefined;
      }
      if (j.Identifier.check(node)) {
        const declared = declarationOf(at, node.name);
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
      // A constructor's, only in a class that extends one, as a component does; a plain class's argument is anything
      const cls: unknown = fn.parent?.parent?.node;
      const constructs =
        j.ClassMethod.check(fn.node) &&
        fn.node.kind === 'constructor' &&
        (j.ClassDeclaration.check(cls) || j.ClassExpression.check(cls)) &&
        Boolean(cls.superClass);
      if (ownKind(fn) || isWidget(fn) || constructs) {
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
      if (isCast(node)) {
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
      if (isThisProps(binding)) {
        return true;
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

    /**
     * The props a callee is the `onChange` prop of: read from props, destructured from them under any name, or held in a
     * variable set from one, rather than a class method, a helper's parameter, an import or another object's `onChange`
     */
    const propOnChangeHolder = (callee: ASTPath, depth = 0): ASTPath | undefined => {
      const { node } = callee;
      if (isCast(node)) {
        return propOnChangeHolder(callee.get('expression') as ASTPath, depth);
      }
      if (isMember(j, node)) {
        const object = callee.get('object') as ASTPath;
        // `rest.onChange`, the rest of a props pattern
        const rest = j.Identifier.check(object.node) ? bindingOf(j, object, object.node.name)?.parent : undefined;
        if (propertyOf(j, node) !== 'onChange') {
          return undefined;
        }
        if (isPropsObject(object)) {
          return object;
        }
        return j.RestElement.check(rest?.node) && isPropsPattern(rest.parent as ASTPath)
          ? (rest.parent as ASTPath)
          : undefined;
      }
      const binding = j.Identifier.check(node) && depth < 4 ? bindingOf(j, callee, node.name) : undefined;
      // `{ onChange = noop }` puts the name in a default
      const value = binding && paramOf(binding);
      const property = value?.parent as ASTPath | undefined;
      // A default of the prop, as `(c, cb = onChange) => cb(…)` or `({ cb = onChange }) => cb(…)` give
      const fallback =
        value !== undefined && value !== binding
          ? propOnChangeHolder(value.get('right') as ASTPath, depth + 1)
          : undefined;
      if (j.ObjectProperty.check(property?.node) && property.node.value === value?.node) {
        if (fallback) {
          return fallback;
        }
        return nameOf(property.node.key as { name?: unknown }) === 'onChange' &&
          j.ObjectPattern.check(property.parent?.node) &&
          isPropsPattern(property.parent as ASTPath)
          ? (property.parent as ASTPath)
          : undefined;
      }
      if (fallback) {
        return fallback;
      }
      const declarator = binding?.parent as ASTPath | undefined;
      return declarator !== undefined &&
        j.VariableDeclarator.check(declarator.node) &&
        declarator.node.id === binding?.node &&
        Boolean(declarator.node.init)
        ? propOnChangeHolder(declarator.get('init') as ASTPath, depth + 1)
        : undefined;
    };
    const isPropOnChange = (callee: ASTPath) => propOnChangeHolder(callee) !== undefined;
    /** Whether a call's `callee`, or the member of it `field` names, is `onChange` */
    const isOnChangeCall = (call: ASTPath, field = 'callee') => {
      const at = call.get(field) as ASTPath;
      const callee: unknown = at.node;
      return (j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) === 'onChange' || isPropOnChange(at);
    };
    /** The second argument of an `onChange()` call, the prop under any name included, that `at` is or sits inside */
    const onChangePathArg = (at: ASTPath): ASTPath | undefined => {
      for (let arg: ASTPath | null = at; arg?.parent; arg = arg.parent as ASTPath | null) {
        const call: unknown = arg.parent.node;
        if (j.CallExpression.check(call) && call.arguments[1] === arg.node && isOnChangeCall(arg.parent as ASTPath)) {
          return arg;
        }
      }
      return undefined;
    };
    const callsPropOnChange = (call: ASTPath) => isPropOnChange(call.get('callee') as ASTPath);
    // Members whose several `this.x = …` values are being weighed, as `this.a = this.b; this.b = this.a` would loop
    const settling = new Set<unknown>();
    /** The function or class member a call's callee names in this file: a declared function, or `this`'s member */
    const localFunction = (call: ASTPath, callee: unknown): ASTPath | undefined => {
      if (isMember(j, callee) && j.ThisExpression.check(callee.object)) {
        const name = callee.computed ? undefined : memberName(callee.property);
        const body = j(call).closest(j.ClassBody).paths()[0];
        const index =
          name === undefined
            ? -1
            : (body?.node.body.findIndex((item) => memberName((item as { key?: unknown }).key) === name) ?? -1);
        const member = index === -1 ? undefined : (body?.get('body', index) as ASTPath);
        // `null` or `undefined` holds a member's place until something sets it
        const isPlaceholder = (value: unknown) =>
          value == null || j.NullLiteral.check(value) || (j.Identifier.check(value) && value.name === 'undefined');
        if (member && !(j.ClassProperty.check(member.node) && isPlaceholder(member.node.value))) {
          return member;
        }
        // A member the class body gives no value, set as `this.send = …` in the constructor or another method
        if (name === undefined || !body) {
          return undefined;
        }
        // `this` is the class's only up to the first function that isn't an arrow, which must be the class's own member
        const ownThis = (at: ASTPath) => {
          let up = at.parent as ASTPath | null;
          while (
            up &&
            !j.ClassProperty.check(up.node) &&
            !(isFunction(j, up.node) && !j.ArrowFunctionExpression.check(up.node))
          ) {
            up = up.parent as ASTPath | null;
          }
          return up?.parent?.node === body.node;
        };
        const values = j(body)
          .find(j.AssignmentExpression)
          .filter(
            (assigned) =>
              STORES.has(assigned.node.operator) &&
              isMember(j, assigned.node.left) &&
              j.ThisExpression.check(assigned.node.left.object) &&
              !assigned.node.left.computed &&
              memberName(assigned.node.left.property) === name &&
              !isPlaceholder(assigned.node.right) &&
              ownThis(assigned),
          )
          .paths()
          .map((assigned) => assigned.get('right') as ASTPath);
        // Of several, as `componentWillUnmount()`'s `this.send = noop` after `componentDidMount()`'s bound copy, the
        // one that reaches the prop
        const key = values[0]?.node;
        if (values.length < 2 || settling.has(key)) {
          return values.at(-1);
        }
        settling.add(key);
        try {
          return values.findLast((value) => touchesOnChange(value)) ?? values.at(-1);
        } finally {
          settling.delete(key);
        }
      }
      if (!j.Identifier.check(callee)) {
        return undefined;
      }
      const declared = declarationOf(call, callee.name);
      const { node: declaration } = declared ?? {};
      if (j.FunctionDeclaration.check(declaration)) {
        return declared;
      }
      // `useCallback((v, p) => …, [])`, or another call wrapping the function it gives, is searched whole
      const init: unknown = j.VariableDeclarator.check(declaration) ? declaration.init : undefined;
      return isFunction(j, init) || (j.CallExpression.check(init) && isFunction(j, init.arguments[0]))
        ? (declared?.get('init') as ASTPath)
        : undefined;
    };
    const searching = new Set<unknown>();
    /** Whether a call hands the `onChange` prop on, as `update(onChange, v)` does */
    const handsOnOnChange = (call: ASTPath<CallExpression>) =>
      call.node.arguments.some((_, index) => holdsOnChange(call.get('arguments', index) as ASTPath));
    /**
     * Whether a value is the `onChange` prop, the props or a rest that keeps it, or an object, array or branch holding
     * one of those, as `{ onChange }`, `[onChange]` or `{ ...props }` do; a function that calls it isn't counted
     */
    const holdsOnChange = (at: ASTPath, depth = 0): boolean => {
      const { node } = at;
      if (isCast(node)) {
        return holdsOnChange(at.get('expression') as ASTPath, depth);
      }
      // `onChange.bind(null)` is a copy of the prop
      if (j.CallExpression.check(node) && propertyOf(j, node.callee) === 'bind') {
        return isPropOnChange(at.get('callee', 'object') as ASTPath);
      }
      // `const handlers = { onChange }` holds it under a name
      const declared = j.Identifier.check(node) && depth < 4 ? declarationOf(at, node.name) : undefined;
      // A wrapper or ref of the prop, as `debounce(onChange)` or `useRef(onChange)` give or `ref.current = onChange`
      // sets, which touchesOnChange() follows; a function that calls it, or a call wrapping one, still isn't counted
      const value: unknown = j.VariableDeclarator.check(declared?.node) ? declared.node.init : node;
      const wraps =
        (j.CallExpression.check(node) || j.VariableDeclarator.check(declared?.node)) &&
        (value == null || (j.CallExpression.check(value) && !isFunction(j, value.arguments[0])));
      return (
        (wraps && touchesOnChange(at, depth)) ||
        isPropOnChange(at) ||
        isPropsObject(at) ||
        isRestWithOnChange(at) ||
        (j.VariableDeclarator.check(declared?.node) &&
          Boolean(declared.node.init) &&
          holdsOnChange(declared.get('init') as ASTPath, depth + 1)) ||
        (depth < 4 && partsOf(at).some((part) => holdsOnChange(part, depth + 1)))
      );
    };
    /** The values an object or array holds, or a conditional's or logical expression's possible values */
    const partsOf = (at: ASTPath): ASTPath[] => {
      const { node } = at;
      const parts: ASTPath[] = [];
      if (j.ObjectExpression.check(node)) {
        node.properties.forEach((property, index) => {
          // An object method is the function itself
          const field = j.ObjectMethod.check(property) ? [] : [j.SpreadElement.check(property) ? 'argument' : 'value'];
          parts.push(at.get('properties', index, ...field) as ASTPath);
        });
      } else if (j.ArrayExpression.check(node)) {
        node.elements.forEach((element, index) =>
          parts.push(at.get('elements', index, ...(j.SpreadElement.check(element) ? ['argument'] : [])) as ASTPath),
        );
      } else if (j.ConditionalExpression.check(node)) {
        parts.push(at.get('consequent') as ASTPath, at.get('alternate') as ASTPath);
      } else if (j.LogicalExpression.check(node)) {
        parts.push(at.get('left') as ASTPath, at.get('right') as ASTPath);
      }
      return parts;
    };
    /** Whether a call calls what the prop's `.bind()` returns, as `onChange.bind(null)(v)` does */
    const callsBoundOnChange = (call: ASTPath<CallExpression>) => {
      const { callee } = call.node;
      return (
        j.CallExpression.check(callee) &&
        propertyOf(j, callee.callee) === 'bind' &&
        isPropOnChange(call.get('callee', 'callee', 'object') as ASTPath)
      );
    };
    /**
     * Whether a call `onChangeCalls()` found may pass a path on: one handing the prop on, or one giving it more than one
     * value or a spread, past `.call()`'s and `.bind()`'s `this` and through `.apply()`'s list
     */
    const passesPath = (call: ASTPath<CallExpression>) => {
      if (handsOnOnChange(call)) {
        return true;
      }
      const { callee, arguments: args } = call.node;
      const method = isOnChangeCall(call) ? undefined : propertyOf(j, callee);
      // A spread in `this`'s place may hold the values too
      if ((method === 'call' || method === 'apply') && j.SpreadElement.check(args[0])) {
        return true;
      }
      let values: unknown[] = method === 'call' ? args.slice(1) : args;
      if (method === 'apply') {
        const [, list] = args;
        if (list !== undefined && !j.ArrayExpression.check(list)) {
          return true;
        }
        values = list?.elements ?? [];
      }
      // `const send = onChange.bind(null, value)` binds values `send(p)` and `send.call(null, p)` don't show, as a
      // class field's or the constructor's `this.send = …` does for `this.send(p)`
      const named: unknown = (method === 'call' || method === 'apply') && isMember(j, callee) ? callee.object : callee;
      const member =
        isMember(j, named) && j.ThisExpression.check(named.object) ? localFunction(call, named) : undefined;
      let binder = j.ClassProperty.check(member?.node) ? (member?.get('value') as ASTPath) : member;
      // `ref.current(p)` calls what `useRef()` was given
      const held: unknown = propertyOf(j, named) === 'current' && isMember(j, named) ? named.object : named;
      if (j.Identifier.check(held)) {
        binder = declarationOf(call, held.name)?.get('init') as ASTPath | undefined;
      }
      if (callsBoundOnChange(call)) {
        binder = call.get('callee') as ASTPath;
      }
      // `debounce(onChange.bind(null, value))` and `useRef(onChange.bind(null, value))` keep the values it binds
      const wrapper: unknown = binder?.node;
      if (j.CallExpression.check(wrapper) && propertyOf(j, wrapper.callee) !== 'bind') {
        const index = wrapper.arguments.findIndex(
          (arg) => j.CallExpression.check(arg) && propertyOf(j, arg.callee) === 'bind',
        );
        binder = index === -1 ? binder : (binder?.get('arguments', index) as ASTPath);
      }
      const bind: unknown = binder?.node;
      if (
        binder &&
        j.CallExpression.check(bind) &&
        propertyOf(j, bind.callee) === 'bind' &&
        isPropOnChange(binder.get('callee', 'object') as ASTPath)
      ) {
        const bound = bind.arguments;
        if (j.SpreadElement.check(bound[0])) {
          return true;
        }
        values = [...bound.slice(1), ...values];
      }
      return values.length > 1 || j.SpreadElement.check(values[0]);
    };
    /**
     * The `onChange()` calls a function makes, itself or through functions this file declares that it calls, and the
     * calls it hands the prop on to
     */
    const onChangeCalls = (fn: ASTPath, depth = 0): ASTPath<CallExpression>[] => {
      // A function that reaches itself, through a name `touchesOnChange()` follows, is searched once
      if (searching.has(fn.node)) {
        return [];
      }
      searching.add(fn.node);
      try {
        return j(fn)
          .find(j.CallExpression)
          .paths()
          .flatMap((call) => {
            const { callee } = call.node;
            const forwarded = isMember(j, callee) && ['call', 'apply'].includes(propertyOf(j, callee) ?? '');
            // `onChange.call(this, v, p)` and `onChange.apply(this, args)` call it too
            const forwards = forwarded && isOnChangeCall(call.get('callee') as ASTPath, 'object');
            if (forwards || isOnChangeCall(call) || callsBoundOnChange(call) || handsOnOnChange(call)) {
              return [call];
            }
            // `emit.call(null, v, p)` calls `emit`
            const target = (forwarded ? call.get('callee', 'object') : call.get('callee')) as ASTPath;
            const next = localFunction(call, target.node);
            // A class field or constructor value holding the prop, as `send = this.props.onChange.bind(null)`, is
            // followed as a name below
            const value: unknown = j.ClassProperty.check(next?.node) ? next.node.value : next?.node;
            const holdsProp =
              value !== undefined &&
              !isFunction(j, value) &&
              !(j.CallExpression.check(value) && propertyOf(j, value.callee) !== 'bind');
            if (next !== undefined && !holdsProp) {
              // The constructor's `this.send = debounce(props.onChange)` is searched whole, as a class field is
              const searched = j.AssignmentExpression.check(next.parent?.node) ? (next.parent as ASTPath) : next;
              return next.node === fn.node || depth >= 3 ? [] : onChangeCalls(searched, depth + 1);
            }
            // A name that holds the prop another way, as `const send = onChange.bind(null)` or `onChange || noop`
            return !isFunction(j, target.node) && touchesOnChange(target) ? [call] : [];
          });
      } finally {
        searching.delete(fn.node);
      }
    };
    /** Whether a function calls `onChange()`, itself or through functions this file declares that it calls */
    const reachesOnChange = (fn: ASTPath) => onChangeCalls(fn).length > 0;
    /**
     * Whether `at` is or sits inside an argument, in this function, to a function this file declares that calls
     * `onChange()`, so may hand it on
     */
    const passedToLocal = (at: ASTPath) => {
      for (let arg: ASTPath | null = at; arg?.parent && !isFunction(j, arg.node); arg = arg.parent as ASTPath) {
        const call: unknown = arg.parent.node;
        if (j.CallExpression.check(call) && call.arguments.includes(arg.node as never)) {
          const fn = localFunction(arg.parent as ASTPath, call.callee);
          if (fn && reachesOnChange(fn)) {
            return true;
          }
        }
      }
      return false;
    };
    /** Whether a name is the rest of a props pattern that leaves `onChange` in it */
    const isRestWithOnChange = (at: ASTPath) => {
      const rest = j.Identifier.check(at.node) ? bindingOf(j, at, at.node.name)?.parent : undefined;
      const pattern = rest?.parent as ASTPath | undefined;
      return (
        j.RestElement.check(rest?.node) &&
        j.ObjectPattern.check(pattern?.node) &&
        isPropsPattern(pattern) &&
        !pattern.node.properties.some(
          (item) => j.ObjectProperty.check(item) && nameOf(item.key as { name?: unknown }) === 'onChange',
        )
      );
    };
    /**
     * Whether an expression is the `onChange` prop or a function that calls it: the prop, its `.call`, `.apply` or
     * `.bind`, what `.bind()` returns or binds it into, a function that may pass on a path it is given to it, the props
     * that hold it, or a variable or function declaration that holds one of those
     */
    const touchesOnChange = (at: ASTPath, depth = 0): boolean => {
      const { node } = at;
      if (isCast(node)) {
        return touchesOnChange(at.get('expression') as ASTPath, depth);
      }
      if (isPropOnChange(at) || isPropsObject(at) || isRestWithOnChange(at)) {
        return true;
      }
      // One that gives `onChange` a single value or none, as an input's `(e) => onChange(e.target.value)` does, can't
      // pass a path on, whatever its parameters
      if (isFunction(j, node)) {
        return onChangeCalls(at).some(passesPath);
      }
      if (depth >= 4) {
        return false;
      }
      if (isMember(j, node) && ['call', 'apply', 'bind'].includes(propertyOf(j, node) ?? '')) {
        return touchesOnChange(at.get('object') as ASTPath, depth + 1);
      }
      // `onChangeRef.current` is the ref's, below
      if (isMember(j, node) && propertyOf(j, node) === 'current' && j.Identifier.check(node.object)) {
        return touchesOnChange(at.get('object') as ASTPath, depth + 1);
      }
      // A class's `this.ref.current`, of a ref made from the prop or given it by a `this.ref.current = …` in the class
      const ref: unknown = isMember(j, node) && propertyOf(j, node) === 'current' ? node.object : undefined;
      if (isMember(j, ref) && j.ThisExpression.check(ref.object) && !ref.computed) {
        const name = memberName(ref.property);
        const body = j(at).closest(j.ClassBody).paths()[0];
        return (
          touchesOnChange(at.get('object') as ASTPath, depth + 1) ||
          (body !== undefined &&
            j(body)
              .find(j.AssignmentExpression)
              .filter(({ node: { operator, left } }) => {
                const held: unknown = isMember(j, left) && propertyOf(j, left) === 'current' ? left.object : undefined;
                return (
                  STORES.has(operator) &&
                  isMember(j, held) &&
                  j.ThisExpression.check(held.object) &&
                  !held.computed &&
                  memberName(held.property) === name
                );
              })
              .some((assigned) => touchesOnChange(assigned.get('right') as ASTPath, depth + 1)))
        );
      }
      // A class's own handler, as in `onChange={this.handleChange}`
      if (isMember(j, node) && j.ThisExpression.check(node.object)) {
        const member = localFunction(at, node);
        const field: ASTPath | undefined = j.ClassProperty.check(member?.node) ? member?.get('value') : member;
        return field !== undefined && touchesOnChange(field, depth + 1);
      }
      // Held in an object or array, or one of a conditional's or logical expression's possible values
      if (partsOf(at).some((part) => touchesOnChange(part, depth + 1))) {
        return true;
      }
      if (j.CallExpression.check(node)) {
        // Another call, such as `useCallback(fn, [])`, is taken as wrapping the function it is given first, or else
        // what it is given, as `debounce(onChange, 300)`; a hook's dependency list isn't wrapped
        if (propertyOf(j, node.callee) !== 'bind') {
          if (isFunction(j, node.arguments[0])) {
            return touchesOnChange(at.get('arguments', 0) as ASTPath, depth + 1);
          }
          const hook = /^use[A-Z]/.test(
            (j.Identifier.check(node.callee) ? node.callee.name : propertyOf(j, node.callee)) ?? '',
          );
          return node.arguments.some(
            (arg, index) =>
              !(hook && index > 0 && j.ArrayExpression.check(arg)) &&
              touchesOnChange(at.get('arguments', index) as ASTPath, depth + 1),
          );
        }
        return [
          at.get('callee', 'object') as ASTPath,
          ...node.arguments.map((_, index) => at.get('arguments', index) as ASTPath),
        ].some((part) => touchesOnChange(part, depth + 1));
      }
      const declared = j.Identifier.check(node) ? declarationOf(at, node.name) : undefined;
      const declaration: unknown = declared?.node;
      if (j.VariableDeclarator.check(declaration)) {
        const { id } = declaration;
        // A ref made from the prop, as `useRef(onChange)`, or given it later, as `onChangeRef.current = onChange`, or a
        // variable given it later, as `let send; send = onChange.bind(null)`
        const givenLater = () =>
          j(((declared as ASTPath).scope as { path: ASTPath }).path)
            .find(j.AssignmentExpression)
            .filter((assigned) => {
              const { operator, left } = assigned.node;
              const target: unknown = isMember(j, left) && propertyOf(j, left) === 'current' ? left.object : left;
              return (
                STORES.has(operator) && j.Identifier.check(target) && bindingOf(j, assigned, target.name)?.node === id
              );
            })
            .some((assigned) => touchesOnChange(assigned.get('right') as ASTPath, depth + 1));
        return (
          (Boolean(declaration.init) && touchesOnChange((declared as ASTPath).get('init') as ASTPath, depth + 1)) ||
          givenLater()
        );
      }
      return j.FunctionDeclaration.check(declaration) && touchesOnChange(declared as ASTPath, depth + 1);
    };
    /**
     * Whether `at` is or sits inside an argument, in this function, to a call that also gets the `onChange` prop or
     * calls it another way, or inside a JSX attribute of an element another attribute or spread of which hands it on
     */
    const handedWithOnChange = (at: ASTPath) => {
      for (let arg: ASTPath | null = at; arg?.parent && !isFunction(j, arg.node); arg = arg.parent as ASTPath) {
        const holder: unknown = arg.parent.node;
        if (j.CallExpression.check(holder) && holder.arguments.includes(arg.node as never)) {
          const call = arg.parent as ASTPath;
          if (
            touchesOnChange(call.get('callee') as ASTPath) ||
            holder.arguments.some((_, index) => touchesOnChange(call.get('arguments', index) as ASTPath))
          ) {
            return true;
          }
        }
        const element = arg.parent.parent?.parent as ASTPath | undefined;
        const opening: unknown = element?.node;
        if (
          j.JSXExpressionContainer.check(holder) &&
          j.JSXOpeningElement.check(opening) &&
          (opening.attributes ?? []).some(
            (attribute, index) =>
              (j.JSXSpreadAttribute.check(attribute) &&
                touchesOnChange((element as ASTPath).get('attributes', index, 'argument') as ASTPath)) ||
              (j.JSXAttribute.check(attribute) &&
                j.JSXExpressionContainer.check(attribute.value) &&
                touchesOnChange((element as ASTPath).get('attributes', index, 'value', 'expression') as ASTPath)),
          )
        ) {
          return true;
        }
      }
      return false;
    };
    /** Whether `at` sits in a variable's initialiser, in this function, and a read of that variable passes `test` */
    const storedAnd = (at: ASTPath, test: (read: ASTPath) => boolean, follow = carried) => {
      for (let node: ASTPath | null = at; node?.parent && !isFunction(j, node.node); node = node.parent as ASTPath) {
        const names = storedIn(node);
        if (names) {
          return readsAnd(names, test, follow);
        }
      }
      return false;
    };
    /**
     * Whether a read of a variable passes `test`, or a read of one a read of it is then stored in, as `child` holds
     * `[...path, 'x']` after `const path = fieldPathId.path`; `follow` gives what a read is stored as
     */
    const readsAnd = (
      names: ASTPath<Identifier>[],
      test: (read: ASTPath) => boolean,
      follow = carried,
      depth = 0,
    ): boolean =>
      names.some((name) =>
        readsOfBinding(name).some(
          (read) => test(read) || (depth < 3 && readsAnd(storedIn(follow(read)) ?? [], test, follow, depth + 1)),
        ),
      );
    /**
     * The functions that return what `at` is part of, as `carried()` holds it or through a variable that is returned
     */
    const returnedBy = (at: ASTPath, depth = 0): ASTPath[] => {
      const value = carried(at);
      const up = value.parent as ASTPath | null;
      const holder: unknown = up?.node;
      if (!up) {
        return [];
      }
      if (j.ReturnStatement.check(holder)) {
        return j(up).closest(j.Function).paths().slice(0, 1) as ASTPath[];
      }
      if (j.ArrowFunctionExpression.check(holder) && holder.body === value.node) {
        return [up];
      }
      const names = storedIn(value);
      return names && depth < 4 ? names.flatMap(readsOfBinding).flatMap((read) => returnedBy(read, depth + 1)) : [];
    };
    /**
     * The outermost expression that holds what `at` is as part of its value: through arrays, objects, branches, casts,
     * a list method that returns a list from it, and `concat()`'s arguments, not other calls
     */
    const carried = (at: ASTPath): ASTPath => {
      let value = at;
      for (;;) {
        const up = value.parent as ASTPath | null;
        const holder: unknown = up?.node;
        if (!up) {
          return value;
        }
        const call: unknown = up.parent?.node;
        const listCall =
          isMember(j, holder) &&
          holder.object === value.node &&
          LIST_METHODS.has(propertyOf(j, holder) ?? '') &&
          j.CallExpression.check(call) &&
          call.callee === holder;
        const carries =
          listCall ||
          (j.CallExpression.check(holder) &&
            propertyOf(j, holder.callee) === 'concat' &&
            holder.arguments.includes(value.node as never)) ||
          j.ArrayExpression.check(holder) ||
          j.SpreadElement.check(holder) ||
          j.ObjectExpression.check(holder) ||
          (j.ObjectProperty.check(holder) && holder.value === value.node) ||
          (j.ConditionalExpression.check(holder) && holder.test !== value.node) ||
          j.LogicalExpression.check(holder) ||
          isCast(holder);
        if (!carries) {
          return value;
        }
        value = listCall ? (up.parent as ASTPath) : up;
      }
    };
    /**
     * Whether `at` is part of what a function inside the component returns, where that function is kept for later: one
     * declared, a class's or object's method, stored in a variable, class field or object, given to `useMemo`,
     * `useCallback`, `useState` or a state setter, or `useReducer()`'s `init`. Where that result goes isn't followed, so
     * it may reach `onChange`; a read used inside the function, as in `log(fieldPathId.path)`, isn't kept
     */
    const inKeptFunction = (at: ASTPath) => {
      let base: unknown = at.node;
      while (isMember(j, base) || isCast(base)) {
        base = isMember(j, base) ? base.object : base.expression;
      }
      const binding = j.Identifier.check(base) ? bindingOf(j, at, base.name) : undefined;
      if (!binding && !j.ThisExpression.check(base)) {
        return false;
      }
      // The function that declares what is read is the component's own
      const [declaredAt] = binding ? rangeOf(binding.node) : [-1];
      return returnedBy(at).some((fn) => {
        const [start, end] = rangeOf(fn.node);
        if (declaredAt >= start && declaredAt < end) {
          return false;
        }
        const holder: unknown = fn.parent?.node;
        // A class's method is kept like its field, as `getPath()` beside `getPath = () => …`, but what `render()`
        // returns goes to React, as a function component's does
        if (j.ClassMethod.check(fn.node)) {
          return keyName(fn.node.key) !== 'render';
        }
        if (
          j.FunctionDeclaration.check(fn.node) ||
          j.ClassPrivateMethod.check(fn.node) ||
          j.ObjectMethod.check(fn.node)
        ) {
          return true;
        }
        if (j.VariableDeclarator.check(holder)) {
          return holder.init === fn.node;
        }
        if (j.ClassProperty.check(holder) || j.ObjectProperty.check(holder)) {
          return holder.value === fn.node;
        }
        if (!j.CallExpression.check(holder)) {
          return false;
        }
        // `useState(() => …)`'s initialiser is kept as the state, as `useReducer(reducer, arg, init)`'s and a setter's
        // updater are
        const index = holder.arguments.indexOf(fn.node as never);
        const hook = j.Identifier.check(holder.callee) ? holder.callee.name : propertyOf(j, holder.callee);
        return index === 0
          ? hook === 'useMemo' ||
              hook === 'useCallback' ||
              hook === 'useState' ||
              setsState(fn.parent as ASTPath<CallExpression>)
          : index === 2 && hook === 'useReducer';
      });
    };
    /** Whether a call is `useState()` or `useReducer()`, whose second element sets the state */
    const isStateHook = (node: unknown) =>
      j.CallExpression.check(node) &&
      ['useState', 'useReducer'].includes(
        (j.Identifier.check(node.callee) ? node.callee.name : propertyOf(j, node.callee)) ?? '',
      );
    /**
     * Whether a call sets state: `this.setState()`, a setter or `dispatch` that `useState()` or `useReducer()` gives,
     * destructured or read as `[1]`, or a function this file declares that calls one of those
     */
    const setsState = (call: ASTPath<CallExpression>, depth = 0): boolean => {
      const { callee } = call.node;
      if (isMember(j, callee) && j.ThisExpression.check(callee.object) && propertyOf(j, callee) === 'setState') {
        return true;
      }
      const binding = j.Identifier.check(callee) ? bindingOf(j, call, callee.name) : undefined;
      const pattern: unknown = binding?.parent?.node;
      const declarator: unknown = binding?.parent?.parent?.node;
      if (
        j.ArrayPattern.check(pattern) &&
        pattern.elements[1] === binding?.node &&
        j.VariableDeclarator.check(declarator) &&
        isStateHook(declarator.init)
      ) {
        return true;
      }
      // `const setPath = state[1]`, after `const state = useState([])`
      const init: unknown =
        j.VariableDeclarator.check(pattern) && pattern.id === binding?.node ? pattern.init : undefined;
      if (
        isMember(j, init) &&
        init.computed &&
        j.NumericLiteral.check(init.property) &&
        init.property.value === 1 &&
        j.Identifier.check(init.object)
      ) {
        const held: unknown = declarationOf(binding as ASTPath, init.object.name)?.node;
        if (j.VariableDeclarator.check(held) && isStateHook(held.init)) {
          return true;
        }
      }
      const fn = depth < 3 ? localFunction(call, callee) : undefined;
      return (
        fn !== undefined &&
        j(fn)
          .find(j.CallExpression)
          .paths()
          .some((inner) => inner.node !== call.node && setsState(inner, depth + 1))
      );
    };
    /**
     * Whether what `at` is part of is kept where its reads aren't followed: on a member, as `ref.current = …`,
     * `this.x = …` or a class field keep it, or in state, through `setState()` or a `useState()` setter
     */
    const keptAside = (at: ASTPath): boolean => {
      const value = carried(at);
      const up = value.parent as ASTPath | null;
      const holder: unknown = up?.node;
      if (j.AssignmentExpression.check(holder) && holder.right === value.node) {
        return isMember(j, holder.left) || keptAside(up as ASTPath);
      }
      if (j.ClassProperty.check(holder) && holder.value === value.node) {
        return true;
      }
      // `[ref.current = …] = []`
      if (j.AssignmentPattern.check(holder) && holder.right === value.node) {
        return isMember(j, holder.left);
      }
      return (
        j.CallExpression.check(holder) &&
        holder.arguments.includes(value.node as never) &&
        setsState(up as ASTPath<CallExpression>)
      );
    };
    /** Whether a list is written into, as `list[0] = x` or `list.push(x)` do */
    const writesInto = (list: ASTPath) => {
      const member = list.parent as ASTPath | null;
      if (!member || !isMember(j, member.node) || member.node.object !== list.node) {
        return false;
      }
      const call: unknown = member.parent?.node;
      return (
        isWritten(member) ||
        (j.CallExpression.check(call) && call.callee === member.node && MUTATORS.has(propertyOf(j, member.node) ?? ''))
      );
    };
    /** Whether a member is written to: assigned, updated or deleted */
    const isWritten = (member: ASTPath) => {
      const { node } = member;
      const assigned: unknown = member.parent?.node;
      return (
        ((j.AssignmentExpression.check(assigned) ||
          j.AssignmentPattern.check(assigned) ||
          j.ForOfStatement.check(assigned) ||
          j.ForInStatement.check(assigned)) &&
          assigned.left === node) ||
        // A target of `[a.b] = …`, `({ k: a.b } = …)` or `[...a.b] = …`
        j.ArrayPattern.check(assigned) ||
        j.RestElement.check(assigned) ||
        (j.ObjectProperty.check(assigned) &&
          assigned.value === node &&
          j.ObjectPattern.check(member.parent?.parent?.node)) ||
        j.UpdateExpression.check(assigned) ||
        (j.UnaryExpression.check(assigned) && assigned.operator === 'delete')
      );
    };
    /** What a read of `fieldPathId` at `ref` becomes, from how it is used in a component of `kind` */
    const useOf = (ref: ASTPath, kind: Kind | undefined): Use => {
      const parent: unknown = ref.parent?.node;
      if (isMember(j, parent) && parent.object === ref.node) {
        const property = propertyOf(j, parent);
        // `.path[0] = x` or `.path.push(x)` writes into v6's list, directly or through a variable holding it, which
        // `fieldPathToList()` would make a copy of; a copy of that variable, as `[...p]`, was already one
        const list = ref.parent as ASTPath;
        if (
          isWritten(list) ||
          (property === 'path' && (writesInto(list) || storedAnd(list, writesInto, (read) => read)))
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
          // A list built in a hook's dependency list would be new each render; the string changes when the path does
          if (isHookDep(list)) {
            return { target: parent, to: 'fieldPath' };
          }
          // v6's path was a list and v7's `fieldPath` is a string, which only `onChange` takes in its place
          const pathArg = onChangePathArg(ref.parent as ASTPath);
          if (pathArg && !callsPropOnChange(pathArg.parent as ASTPath)) {
            return {
              note: 'passed to an `onChange` other than the prop, which may want v6’s list or pass on v7’s `FieldPath` string',
            };
          }
          if (pathArg?.node === parent) {
            return { target: parent, to: 'fieldPath' };
          }
          if (
            pathArg ||
            storedAnd(ref.parent as ASTPath, (read) => onChangePathArg(read) !== undefined || passedToLocal(read))
          ) {
            return { note: '`onChange` takes a `FieldPath` string; build it with `toFieldPath(segment, fieldPath)`' };
          }
          if (passedToLocal(ref.parent as ASTPath)) {
            return {
              note: 'passed to a function that may hand it to `onChange`, which takes the `fieldPath` string, not a list',
            };
          }
          if (handedWithOnChange(ref.parent as ASTPath) || storedAnd(ref.parent as ASTPath, handedWithOnChange)) {
            return {
              note: 'handed on with the `onChange` prop, which may get it and takes the `fieldPath` string, not a list',
            };
          }
          // Only a variable holding the list itself, not one holding its `.join()` or `.length`
          if (keptAside(list) || readsAnd(storedIn(carried(list)) ?? [], keptAside)) {
            return {
              note: 'kept on a member or in state, where it may reach `onChange`, which takes the `fieldPath` string, not a list',
            };
          }
          if (inKeptFunction(ref.parent as ASTPath)) {
            return {
              note: 'returned by a function whose result is kept and may reach `onChange`, which takes the `fieldPath` string, not a list',
            };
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
    const flag = (node: unknown, note: string) => report({ slug: SLUG, status: 'flagged', node, note });
    /** Whether `at` is an entry of a hook's dependency list, as in `useCallback(fn, [fieldPathId])` */
    const isHookDep = (at: ASTPath) => {
      const list: unknown = at.parent?.node;
      const call: unknown = at.parent?.parent?.node;
      if (!j.ArrayExpression.check(list) || !j.CallExpression.check(call)) {
        return false;
      }
      // By the name of one of React's own, whose list is known to be dependencies, however React is imported; a custom
      // hook's array may be data
      const { callee } = call;
      const hook = (j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) ?? '';
      return call.arguments.indexOf(list) === (DEPS_AT.get(hook) ?? -1);
    };
    /** Whether `at` sits in the function a hook whose dependency list holds `dep` is given, the argument before the list */
    const inHookOf = (dep: ASTPath, at: ASTPath) => {
      const call: unknown = dep.parent?.parent?.node;
      if (!j.CallExpression.check(call)) {
        return false;
      }
      const [start, end] = rangeOf(call.arguments[call.arguments.indexOf(dep.parent?.node as never) - 1]);
      const [from] = rangeOf(at.node);
      return start <= from && from < end;
    };
    /**
     * What `fieldPathId` in a hook's dependency list becomes: the names its reads in the hook's function become, as
     * react-hooks/exhaustive-deps expects, or, with none there, the props that changed when it did
     */
    const depsOf = (kind: Kind | undefined, used: ReadonlySet<string>) => {
      if (!kind) {
        return undefined;
      }
      const all = getsFieldPath(kind) ? (['id', 'fieldPath'] as const) : (['id'] as const);
      const named = all.filter((name) => used.has(name));
      return named.length > 0 ? named : all;
    };
    /**
     * Replaces `dep` with `deps`, written by `text`, less those its dependency list already has, counting a
     * `fieldPathId.$id` or `.path` beside it as what it becomes; with all of them there, `dep` goes with its comma
     */
    const writeDeps = (dep: ASTPath, deps: readonly string[], text: (name: string) => string) => {
      const { elements } = (dep.parent as ASTPath).node as { elements: unknown[] };
      const listed = elements.filter(Boolean).map((item) =>
        edits
          .text(item)
          .replace(/fieldPathId\??\.\$id$/, 'id')
          .replace(/fieldPathId\??\.path$/, 'fieldPath'),
      );
      const fresh = deps.filter((name) => !listed.includes(text(name)));
      if (fresh.length > 0) {
        edits.replace(dep.node, fresh.map(text).join(', '));
        return;
      }
      const at = elements.indexOf(dep.node);
      const [start, end] = rangeOf(dep.node);
      const range = at > 0 ? { start: rangeOf(elements[at - 1])[1], end } : { start, end: rangeOf(elements[1])[0] };
      // A comment beside it would go with it, so it keeps one, listed twice
      const alone = /^[\s,]*$/.test(edits.text(range).replace(edits.text(dep.node), ''));
      edits.replace(alone ? range : dep.node, alone ? '' : deps.map(text).join(', '));
    };
    const DEPS_NOTE =
      'in a hook’s dependency list of a component of unknown kind; list `id`, and `fieldPath` in a field or `FieldTemplate`';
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
        // On the line after the type import and any comment that starts on its line, a block comment running on
        // included, so a directive or file pragma above it keeps the place it was written for
        const [, importEnd] = rangeOf(typeImport);
        const trailing = /^(?:[ \t]*(?:\/\*[\s\S]*?\*\/|\/\/[^\r\n]*))*/.exec(source.slice(importEnd))?.[0] ?? '';
        const lineEnd = source.indexOf('\n', importEnd + trailing.length);
        const statement = `import { fieldPathToList } from ${edits.text(typeImport.source)};`;
        // Code after it on its line, such as a template literal, may run on past that line, so it goes straight after
        const sharesLine = (root.get().node.program.body as unknown[]).some(
          (item) => rangeOf(item)[0] >= importEnd && rangeOf(item)[0] < lineEnd,
        );
        if (sharesLine) {
          edits.insertAfter(typeImport, ` ${statement}`);
        } else {
          const at = lineEnd === -1 ? source.length : lineEnd + 1;
          edits.replace({ start: at, end: at }, lineEnd === -1 ? `${eol}${statement}` : `${statement}${eol}`);
        }
        listAdded = true;
      }
      return listName ?? 'fieldPathToList';
    };
    const eventFlag = (node: unknown) =>
      report({
        slug: 'change-event-has-no-fieldpathid',
        status: 'flagged',
        node,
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
    /**
     * The variables `value` is stored in, as a declarator's value or what `a = …`, `a ??= …`, `[a] = …` or a chain
     * `b = a = …` assigns, or undefined where it is neither
     */
    const storedIn = (value: ASTPath): ASTPath<Identifier>[] | undefined => {
      const up = value.parent as ASTPath | null;
      const holder: unknown = up?.node;
      if (j.VariableDeclarator.check(holder) && holder.init === value.node) {
        return boundBy((up as ASTPath).get('id') as ASTPath);
      }
      // `{ path = fallback }`, in a declaration, a parameter or an assignment, stores `fallback` in `path`
      const isDefault = j.AssignmentPattern.check(holder) && holder.right === value.node;
      if (
        isDefault ||
        (j.AssignmentExpression.check(holder) && STORES.has(holder.operator) && holder.right === value.node)
      ) {
        // `[a] = …` stores in `a`; `a.b = …` in a member, which `keptAside()` covers
        const left = (up as ASTPath).get('left') as ASTPath;
        // `[a = fallback] = …` reads `fallback`, rather than storing in it
        const inDefault = (name: ASTPath) => {
          for (let at = name; at !== left && at.parent; at = at.parent as ASTPath) {
            const parent: unknown = at.parent.node;
            if (j.AssignmentPattern.check(parent) && parent.right === at.node) {
              return true;
            }
          }
          return false;
        };
        const targets = isMember(j, left.node)
          ? []
          : [left, ...j(left).find(j.Identifier, { type: 'Identifier' }).paths()].filter(
              (name) =>
                j.Identifier.check(name.node) &&
                name.node.type === 'Identifier' &&
                !isKey(name) &&
                !isMember(j, name.parent?.node) &&
                !inDefault(name),
            );
        const names = targets
          .map((name) => bindingOf(j, name, (name.node as Identifier).name))
          .filter((binding): binding is ASTPath<Identifier> => j.Identifier.check(binding?.node));
        // `a = b = …` stores in both
        return [...names, ...(storedIn(up as ASTPath) ?? [])];
      }
      return undefined;
    };
    /** The reads of the variable a binding declares, past where it is declared */
    const readsOfBinding = ({ node: id, scope }: ASTPath<Identifier>) =>
      readsOf((scope as { path: ASTPath }).path, id.name)
        .paths()
        .filter((read) => read.node !== id && bindingOf(j, read, id.name)?.node === id);
    /** The names a parameter or declarator binds: itself, or those its pattern does, as `[path]` or `{ value, path }` */
    const boundBy = (pattern: ASTPath) =>
      [pattern, ...j(pattern).find(j.Identifier, { type: 'Identifier' }).paths()].filter(
        (name): name is ASTPath<Identifier> =>
          j.Identifier.check(name.node) &&
          name.node.type === 'Identifier' &&
          bindingOf(j, name, name.node.name)?.node === name.node,
      );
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
        const hookDep = isProps(object) && isHookDep(path);
        const used = new Set<string>();
        let readFlagged = false;
        if (hookDep) {
          j(path.parent?.parent as ASTPath)
            .find(j.MemberExpression)
            .filter(
              (read) =>
                read.node !== node &&
                propertyOf(j, read.node) === 'fieldPathId' &&
                edits.text((read.node as { object: unknown }).object) === edits.text(node.object) &&
                // Not a nested function's own `props`
                propsOwner(read.get('object') as ASTPath)?.node === propsOwner(object)?.node &&
                inHookOf(path, read),
            )
            .forEach((read) => {
              const use = useOf(read, propsKind(object));
              if ('to' in use) {
                used.add(use.to);
              } else {
                readFlagged = true;
              }
            });
        }
        // A read left as it was still reads `fieldPathId`, so the list keeps it until that read is done by hand
        if (readFlagged) {
          flag(node, 'a read of `fieldPathId` in this hook is flagged; update this dependency with it');
          return;
        }
        const deps = hookDep ? depsOf(propsKind(object), used) : undefined;
        if (hookDep && !deps) {
          flag(node, DEPS_NOTE);
          return;
        }
        if (deps) {
          const holder = `${edits.text(node.object)}${(node as { optional?: boolean }).optional ? '?.' : '.'}`;
          const write = (name: string) => `${holder}${name}`;
          writeDeps(path, deps, write);
          report({ slug: SLUG, status: 'fixed', node });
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
          report({ slug: SLUG, status: 'fixed', node });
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
      // A hook's dependency list takes the props `fieldPathId` stood for, rather than the names the other reads take
      const depRefs = refs.filter(isHookDep);
      const reads = refs.filter((ref) => !depRefs.includes(ref)).map((ref) => ({ ref, use: useOf(ref, kind) }));
      const depsAt = depRefs.map((ref) => {
        const used = reads.flatMap(({ ref: read, use }) => ('to' in use && inHookOf(ref, read) ? [use.to] : []));
        return { ref, deps: depsOf(kind, new Set(used)) };
      });
      const uses = [...reads, ...depsAt.flatMap(({ ref, deps }) => (deps ? [] : [{ ref, use: { note: DEPS_NOTE } }]))];
      const names = new Set<string>(uses.flatMap(({ use }) => ('to' in use ? [use.to] : [])));
      for (const name of depsAt.flatMap(({ deps }) => deps ?? [])) {
        names.add(name);
      }
      // A rest element would otherwise collect the props v7 adds, but v6 already gave a `FieldTemplate` its `id`
      const hasRest = patternNode.properties.some((item) => j.RestElement.check(item));
      // v6 already gave a `FieldTemplate` its `id`, the same as `fieldPathId.$id`, so one this pattern binds is the target
      const ownId =
        kind === 'fieldTemplate'
          ? patternNode.properties.find(
              (item): item is typeof node =>
                j.ObjectProperty.check(item) &&
                item.shorthand === true &&
                j.Identifier.check(item.value) &&
                item.value.name === 'id',
            )?.value
          : undefined;
      const idInRest = hasRest && kind === 'fieldTemplate' && names.has('id') && !ownId;
      // Of unknown kind, it may be a `FieldTemplate` registered elsewhere, whose rest held `id` in v6
      const unknownRest = hasRest && !kind;
      if (idInRest) {
        flag(node, 'taking `id` out beside the rest element would leave it out of the rest, which v6 gave it');
      } else if (unknownRest) {
        const note =
          'beside a rest element in a component of unknown kind; a `FieldTemplate` already got `id` in v6, so taking it out would leave it out of the rest';
        flag(node, note);
      }
      if (hasRest ? kind !== 'fieldTemplate' : uses.length === 0 && depRefs.length === 0) {
        names.add('id');
      }
      if (hasRest && getsFieldPath(kind)) {
        names.add('fieldPath');
      }
      const blocked = [...names].filter((name) =>
        name === 'id' && ownId
          ? uses.some(({ ref, use }) => 'to' in use && use.to === 'id' && bindingOf(j, ref, 'id')?.node !== ownId)
          : isBound(pattern, name) || refs.some((ref) => isBound(ref, name)),
      );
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
      const kept = (['id', 'fieldPath'] as const).filter((name) => names.has(name) && !(name === 'id' && ownId));
      if (kept.length > 0) {
        edits.replace(node, kept.join(', '));
      } else {
        // Only the `id` the pattern already binds is wanted, so `fieldPathId` goes with the comma beside it
        const { properties } = patternNode;
        const at = properties.indexOf(node);
        const [start, end] = rangeOf(node);
        const range =
          at > 0 ? { start: rangeOf(properties[at - 1])[1], end } : { start, end: rangeOf(properties[at + 1])[0] };
        const around = edits.text(range).replace(edits.text(node), '');
        if (!/^[\s,]*$/.test(around)) {
          flag(node, 'a comment beside `fieldPathId` would be lost; drop it, since `id` is already destructured');
          return;
        }
        edits.replace(range, '');
      }
      if (uses.length === 0 && depRefs.length === 0) {
        report({ slug: SLUG, status: 'fixed', node });
      }
      for (const { ref, deps } of depsAt) {
        writeDeps(ref, deps ?? [], (name) => name);
        report({ slug: SLUG, status: 'fixed', node: ref.node });
      }
      for (const { use } of uses) {
        if ('to' in use) {
          edits.replace(use.target, use.list ? `${listCall()}(${use.to})` : use.to);
          report({ slug: SLUG, status: 'fixed', node: use.target });
        }
      }
    });

    // The child's `fieldPath` already addresses its data
    root.find(j.JSXAttribute, { name: { name: 'childFieldPathId' } }).forEach(({ node }) => {
      edits.remove(node);
      report({ slug: SLUG, status: 'fixed', node });
    });

    root.find(j.ImportSpecifier).forEach(({ node }) => {
      if (REMOVED_EXPORTS.has(utils.get(nameOf(node.local) ?? '') ?? '')) {
        const note = `\`${nameOf(node.imported) ?? ''}\` is removed; see the entry for what replaces it`;
        report({ slug: 'tofieldpathid-and-usedeepcomparememo-removed', status: 'flagged', node, note });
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
    /** Whether an expression holds a field's `errorSchema` prop, read in it or in a variable it is built from */
    const handsBack = (errors: ASTPath, depth = 0): boolean => {
      if (isFunction(j, errors.node)) {
        return false;
      }
      // A read inside a function there, such as a helper's body, is what that function does, not what it returns
      const outside = (ref: ASTPath) => {
        for (let at = ref.parent as ASTPath | null; at && at !== errors; at = at.parent as ASTPath | null) {
          if (isFunction(j, at.node)) {
            return false;
          }
        }
        return true;
      };
      return [
        errors,
        ...j(errors).find(j.MemberExpression).filter(outside).paths(),
        ...j(errors)
          .find(j.Identifier, { type: 'Identifier' })
          .filter((ref) => !isKey(ref) && outside(ref))
          .paths(),
      ].some((ref) => {
        const holder = errorSchemaHolder(ref);
        if (holder) {
          return getsFieldPath(propsKind(holder));
        }
        // `const next = { ...errorSchema, x }`, built before it is handed back
        const binding = j.Identifier.check(ref.node) && depth < 4 ? bindingOf(j, ref, ref.node.name) : undefined;
        const declarator = binding?.parent as ASTPath | undefined;
        return declarator !== undefined &&
          j.VariableDeclarator.check(declarator.node) &&
          declarator.node.id === binding?.node &&
          Boolean(declarator.node.init)
          ? handsBack(declarator.get('init') as ASTPath, depth + 1)
          : false;
      });
    };
    /**
     * The field, `FieldTemplate` or widget whose `onChange` prop a call makes, and which argument holds what it raises;
     * by the component whose props hold it, not the nearest one around the call
     */
    const raiserOf = (call: ASTPath): { component: ASTPath; at: number } | undefined => {
      const holder = propOnChangeHolder(call.get('callee') as ASTPath);
      const component = holder && propsOwner(holder);
      if (!component) {
        return undefined;
      }
      if (getsFieldPath(ownKind(component))) {
        return { component, at: 2 };
      }
      return isWidget(component) ? { component, at: 1 } : undefined;
    };
    /** Whether a raise is none, as core reads it: `undefined`, `null` or a `void`, or a clear: `{}` or `{ __errors: [] }` */
    const isEmptyList = (node: unknown): boolean =>
      (isCast(node) && isEmptyList(node.expression)) || (j.ArrayExpression.check(node) && node.elements.length === 0);
    const raisesNothing = (node: unknown): boolean =>
      (isCast(node) && raisesNothing(node.expression)) ||
      (j.Identifier.check(node) && node.name === 'undefined') ||
      j.NullLiteral.check(node) ||
      (j.UnaryExpression.check(node) && node.operator === 'void') ||
      (j.ObjectExpression.check(node) &&
        node.properties.every(
          (property) =>
            j.ObjectProperty.check(property) && keyName(property.key) === '__errors' && isEmptyList(property.value),
        ));
    /** Whether `ref` is a parameter of a callback inside the component, not the component's own */
    const isCallbackParam = (ref: ASTPath, component: ASTPath) => {
      const { node } = ref;
      const binding = j.Identifier.check(node) ? bindingOf(j, ref, node.name) : undefined;
      const declared = binding && paramOf(binding);
      const owner: unknown = declared?.parent?.node;
      return isFunction(j, owner) && owner !== component.node && (owner.params as unknown[]).includes(declared?.node);
    };
    /**
     * Whether a raise hands on a callback's parameter, as a child's raise is: whole, spread, as a key's value other than
     * `__errors`, as the right of `&&`, either side of `||` or `??`, either branch of a `?:`, as in
     * `es && { ...errorSchema, [name]: es }`, or through a variable set from one. A raise only built from a parameter's
     * members or messages, such as an event's message, is the field's own
     */
    const handsOn = (raised: ASTPath, component: ASTPath, depth = 0): boolean => {
      const { node } = raised;
      if (isCast(node)) {
        return handsOn(raised.get('expression') as ASTPath, component, depth);
      }
      // `&&`'s left side is only the value when it is falsy, which hands nothing on
      if (j.LogicalExpression.check(node)) {
        return (
          (node.operator !== '&&' && handsOn(raised.get('left') as ASTPath, component, depth)) ||
          handsOn(raised.get('right') as ASTPath, component, depth)
        );
      }
      if (j.ConditionalExpression.check(node)) {
        return (
          handsOn(raised.get('consequent') as ASTPath, component, depth) ||
          handsOn(raised.get('alternate') as ASTPath, component, depth)
        );
      }
      if (j.ObjectExpression.check(node)) {
        return node.properties.some((property, index) => {
          if (j.SpreadElement.check(property)) {
            return handsOn(raised.get('properties', index, 'argument') as ASTPath, component, depth);
          }
          return (
            j.ObjectProperty.check(property) &&
            keyName(property.key) !== '__errors' &&
            handsOn(raised.get('properties', index, 'value') as ASTPath, component, depth)
          );
        });
      }
      // `const next = es && { x: es }`, built before it is handed on; the depth stops a cycle such as `var a = a`
      const binding = j.Identifier.check(node) && depth < 4 ? bindingOf(j, raised, node.name) : undefined;
      const declarator = binding?.parent as ASTPath | undefined;
      if (
        declarator !== undefined &&
        j.VariableDeclarator.check(declarator.node) &&
        declarator.node.id === binding?.node &&
        declarator.node.init
      ) {
        return handsOn(declarator.get('init') as ASTPath, component, depth + 1);
      }
      return isCallbackParam(raised, component);
    };
    // A field that hands its `errorSchema` prop back to `onChange` now claims every error in it as its own; only in a
    // known field, since an `onChange` elsewhere, such as a `Form`'s, isn't a field's
    root.find(j.CallExpression).forEach((path) => {
      const { node } = path;
      if (!isOnChangeCall(path)) {
        return;
      }
      if (node.arguments.length >= 3 && handsBack(path.get('arguments', 2) as ASTPath)) {
        const note = 'pass only the errors this field raises, not its `errorSchema` prop';
        report({ slug: 'onchange-error-schema-is-the-field-own-errors', status: 'flagged', node, note });
      }
      const raiser = raiserOf(path);
      const raised: unknown = raiser && node.arguments[raiser.at];
      // A spread in or before the raise's place hands on arguments the call was given, which may or may not hold one
      const spread =
        raiser !== undefined && node.arguments.slice(0, raiser.at + 1).some((arg) => j.SpreadElement.check(arg));
      if (!raiser || (!spread && (raised === undefined || raisesNothing(raised)))) {
        return;
      }
      // A child's raise handed on behaves the new way too, but is raised, and so changed, where the child is
      const onward = spread || handsOn(path.get('arguments', raiser.at) as ASTPath, raiser.component);
      const note = onward
        ? 'hands on errors a child raised, which now stay beside the validator’s; check where they are raised'
        : 'errors raised here now stay beside the validator’s after the next validation, and block submit until the field clears them';
      report({
        slug: 'field-raised-errors-kept-apart-from-validator-errors',
        status: onward ? 'possible' : 'flagged',
        node,
        note,
      });
    });
  },
};
