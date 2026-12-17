import type { ASTPath, JSXOpeningElement } from 'jscodeshift';

import { bindingOf, declarationOf, declaratorOf, isMember, keyOf, nameOf, propertyOf, unwrap, usesOf } from './ast.ts';
import { componentRoles, GROUPS, groupOf, propReads, WRAPPERS } from './components.ts';
import type { Role } from './components.ts';
import { attributeOf, hasSpread } from './formProps.ts';
import { isFormElement } from './forms.ts';
import { defaultImportName, importOf, isPackage } from './importEdits.ts';
import type { TransformContext } from './types.ts';

const DEPRECATED = 'display-label-raw-errors-hide-label-deprecated';
const WIDGET_ERRORS = 'custom-widget-error-state-from-has-widget-errors';
const WIDGET_PLAN = 'widget-reads-the-presentation-plan';
const BUILT_IN = 'widget-under-built-in-key-takes-its-declaration';
const SELECT_ARIA = 'custom-select-widget-applies-aria-props';
const DEFAULT_PROPS = 'widget-default-props-options-not-merged';
const ITEM_LABEL = 'array-field-item-display-label-follows-plan';
const TOTAL_ITEMS = 'array-item-templates-lose-total-items';
const ARRAY_SCHEMA = 'custom-array-schema-field-raw-errors-are-the-item-errors';
const RAW_HELP = 'field-template-raw-help-can-be-an-element';
const TEMPLATE_PLAN = 'field-template-reads-the-presentation-plan';
const ERROR_STATE = 'custom-templates-take-error-state-from-has-errors';
const KEY_NOT_ALLOWED = 'custom-templates-forward-key-not-allowed';
const PROPERTY_NAMES = 'custom-field-template-forwards-property-names-enum';
const KEY_NAME = 'custom-wrap-if-additional-template-reads-key-name';
const KEY_RENAME = 'key-rename-handlers-are-optional';
const UI_OPTIONS = 'get-ui-options-returns-field-options-alone';
const GRID_GLOBALS = 'layout-grid-cells-read-globals-from-registry';
const GRID_FIELD_ID = 'custom-grid-template-receives-field-id';
const BASE_INPUT = 'custom-base-input-template-forwards-input-mode-and-pattern';
const MANTINE_OVERRIDE = 'mantine-on-change-override-receives-the-change-event';
const MANTINE_ERRORS = 'mantine-field-error-template-shows-unshown-errors';
const OPTIONS_RETRIEVED = 'anyof-oneof-field-options-are-already-retrieved';
const OPTION_SELECTION = 'custom-anyof-oneof-field-uses-option-selection';
const FALLBACK = 'custom-field-fallbackfield-value-field-draws-label';
const FORM_DATA = 'custom-field-passes-form-data-to-array-object-field';
const FIELD_HAS_ERRORS = 'custom-field-rendering-field-template-passes-has-errors';
const DEFAULT_FIELD = 'custom-field-rendering-schemafield-gets-default-field';
const LAYOUT_MULTI = 'custom-layout-multi-schema-field-renders-only-the-selector';
const OBJECT_SCHEMA = 'custom-objectfield-schema-must-be-retrieved';

/** The guide entries this pass reports */
export const COMPONENT_SLUGS = [
  DEPRECATED,
  WIDGET_ERRORS,
  WIDGET_PLAN,
  BUILT_IN,
  SELECT_ARIA,
  DEFAULT_PROPS,
  ITEM_LABEL,
  TOTAL_ITEMS,
  ARRAY_SCHEMA,
  RAW_HELP,
  TEMPLATE_PLAN,
  ERROR_STATE,
  KEY_NOT_ALLOWED,
  PROPERTY_NAMES,
  KEY_NAME,
  KEY_RENAME,
  UI_OPTIONS,
  GRID_GLOBALS,
  GRID_FIELD_ID,
  BASE_INPUT,
  MANTINE_OVERRIDE,
  MANTINE_ERRORS,
  OPTIONS_RETRIEVED,
  OPTION_SELECTION,
  FALLBACK,
  FORM_DATA,
  FIELD_HAS_ERRORS,
  DEFAULT_FIELD,
  LAYOUT_MULTI,
  OBJECT_SCHEMA,
];

const DEPRECATED_NOTE: Record<string, string> = {
  displayLabel: '`displayLabel` is deprecated; read what to draw from `templateDrawsLabel()` and the presentation plan',
  rawErrors: '`rawErrors` is deprecated; use `hasErrors`, or `errorSchema` for the messages',
  hideLabel: '`hideLabel` is deprecated; read what to draw from the presentation plan',
};

/** Widgets keyed by a name v7 declares, which now take that declaration's label and description handling */
const BUILT_IN_WIDGETS = new Set([
  'RadioWidget',
  'CheckboxesWidget',
  'RatingWidget',
  'AltDateWidget',
  'AltDateTimeWidget',
]);

/** Themes whose input components draw their own label, and the `*` from `required` beside the label v7 already draws */
const REQUIRED_THEMES = new Set(['mui', 'chakra-ui', 'fluentui-rc', 'mantine']);

const KEY_HANDLERS = ['onKeyRename', 'onKeyRenameBlur', 'onRemoveProperty'];

/** Whether a function or class name is capitalised, as React requires of a component */
const isCapitalised = (name: string | undefined) => name !== undefined && /^[A-Z]/.test(name);

/** Reports the uses of custom fields, widgets and templates v7 reads differently */
export function flagComponents({ j, root, forms, theme, report }: TransformContext) {
  const { registrations, roleOf } = componentRoles(j, root);

  /** Whether a value is read from an `@rjsf` import, as a theme's own `Widgets.SelectWidget`, or a name holding one */
  const isFromRjsf = (at: ASTPath, value: unknown, depth = 0): boolean => {
    let base: unknown = unwrap(j, value as never);
    // `generateWidgets().SelectWidget` is read from what the import's call gives
    while (isMember(j, base) || j.CallExpression.check(base)) {
      base = unwrap(j, isMember(j, base) ? base.object : base.callee);
    }
    if (!j.Identifier.check(base) || depth > 3) {
      return false;
    }
    if (importOf(j, at, base.name)?.source.startsWith('@rjsf/')) {
      return true;
    }
    // `const { SelectWidget } = Widgets`
    const binding = bindingOf(j, at, base.name);
    const declarator = binding && declaratorOf(j, binding);
    const init: unknown = (declarator?.node as { init?: unknown } | undefined)?.init;
    return declarator !== undefined && Boolean(init) && isFromRjsf(declarator, init, depth + 1);
  };
  /** Whether a registration is of a widget an `@rjsf` package exports */
  const isRjsfWidget = (property: ASTPath) => {
    const { node } = property;
    return j.ObjectProperty.check(node) && isFromRjsf(property, node.value);
  };
  for (const { role, property } of registrations.filter(
    (registration) => groupOf(registration.role) === 'widgets' && !isRjsfWidget(registration.property),
  )) {
    const key = role.replace(/^widgets\./, '');
    if (BUILT_IN_WIDGETS.has(key) || (key === 'RangeWidget' && theme === 'antd')) {
      const note = `under \`${key}\` your widget now takes the label and description handling v7 declares for it`;
      report({ slug: BUILT_IN, status: 'flagged', node: property.node, note });
    } else if (key === 'RangeWidget' && theme === null) {
      const note = 'the theme isn’t known; under `@rjsf/antd` your widget takes the declaration of its `RangeWidget`';
      report({ slug: BUILT_IN, status: 'possible', node: property.node, note });
    }
    if (key === 'SelectWidget' || key === 'RadioWidget') {
      const note = 'apply `widgetAriaProps()` so its control keeps an accessible name, as the theme’s own does';
      report({ slug: SELECT_ARIA, status: 'flagged', node: property.node, note });
    }
  }

  /** The role an `@rjsf` export's name gives it: `@rjsf/core` exports its fields and templates under their registry keys */
  const importedRole = (imported: string) => {
    const kind = /(Field|Template|Widget)$/.exec(imported)?.[1];
    return kind ? `${kind.toLowerCase()}s.${imported}` : `imported.${imported}`;
  };
  /** The role of the field, widget or template a JSX element renders, read from where its component comes from */
  const renderedRole = (path: ASTPath<JSXOpeningElement>): Role | undefined => {
    const { name } = path.node;
    if (j.JSXMemberExpression.check(name)) {
      const holder = name.object;
      // `<Templates.FieldTemplate>` through a theme's `Templates` or `Widgets`
      const set = j.JSXIdentifier.check(holder) ? importOf(j, path, holder.name) : undefined;
      // `<Core.ObjectField>` through a namespace import
      if (set?.imported === '*' && set.source.startsWith('@rjsf/')) {
        return importedRole(name.property.name);
      }
      let group = j.JSXMemberExpression.check(holder) ? holder.property.name : nameOf(holder);
      if (set?.source.startsWith('@rjsf/')) {
        group = set.imported.toLowerCase();
      }
      return group && GROUPS.has(group) ? `${group}.${name.property.name}` : undefined;
    }
    const local = j.JSXIdentifier.check(name) ? name.name : undefined;
    const binding = local === undefined ? undefined : bindingOf(j, path, local);
    if (!binding || local === undefined) {
      return undefined;
    }
    const from = importOf(j, path, local);
    if (from) {
      return from.source.startsWith('@rjsf/') ? importedRole(from.imported) : undefined;
    }
    const declarator: unknown = binding.parent?.node;
    // `const Template = getTemplate('FieldTemplate', registry, options)`
    if (j.VariableDeclarator.check(declarator) && declarator.id === binding.node) {
      const init = unwrap(j, declarator.init as never);
      const callee: unknown = j.CallExpression.check(init) ? init.callee : undefined;
      const first: unknown = j.CallExpression.check(init) ? init.arguments[0] : undefined;
      // `getTemplate(…)`, or `U.getTemplate(…)` through a namespace import
      const called: unknown = isMember(j, callee) ? callee.object : callee;
      if (j.Identifier.check(called) && j.StringLiteral.check(first)) {
        const getTemplate = importOf(j, path, called.name);
        const imported = getTemplate?.imported === '*' ? propertyOf(j, callee) : getTemplate?.imported;
        return getTemplate && imported === 'getTemplate' && isPackage(getTemplate.source, '@rjsf/utils')
          ? `templates.${first.value}`
          : undefined;
      }
      // `const ArrayField = registry.fields.ArrayField`
      const key = propertyOf(j, init);
      const group = isMember(j, init) ? propertyOf(j, init.object) : undefined;
      return key && group && GROUPS.has(group) ? `${group}.${key}` : undefined;
    }
    // `const { ArrayField } = registry.fields`, `const { fields: { ArrayField } } = registry`
    const property = binding.parent as ASTPath | null;
    const pattern = property?.parent as ASTPath | null;
    const key = property ? keyOf(j, property.node) : undefined;
    if (!key || !pattern || !j.ObjectPattern.check(pattern.node)) {
      return undefined;
    }
    const outer: unknown = pattern.parent?.node;
    let group: string | undefined;
    if (j.ObjectProperty.check(outer) && outer.value === pattern.node) {
      group = keyOf(j, outer);
    } else if (j.VariableDeclarator.check(outer) && outer.id === pattern.node) {
      const init = unwrap(j, outer.init as never);
      group = j.Identifier.check(init) ? init.name : propertyOf(j, init);
    }
    return group && GROUPS.has(group) ? `${group}.${key}` : undefined;
  };
  /** The name an element is written with: `X` in `<X>` and `<Templates.X>` */
  const elementName = ({ name }: JSXOpeningElement) =>
    j.JSXMemberExpression.check(name) ? name.property.name : nameOf(name);
  /** The `@rjsf` package an element's component, or the set it is read from, is imported from, as `mantine` */
  const packageOf = (path: ASTPath<JSXOpeningElement>) => {
    const { name } = path.node;
    const holder = j.JSXMemberExpression.check(name) ? name.object : name;
    const from = j.JSXIdentifier.check(holder) ? importOf(j, path, holder.name) : undefined;
    return from ? /^@rjsf\/([^/]+)/.exec(from.source)?.[1] : undefined;
  };
  const valueOf = (item: { value?: unknown } | undefined): unknown =>
    j.JSXExpressionContainer.check(item?.value) ? unwrap(j, item.value.expression) : item?.value;
  /** Whether an element is given a prop of the component it sits in as it was, traced from that component's props */
  const isOwn = (element: ASTPath, name: string) => {
    const value = valueOf(attributeOf(element.node as JSXOpeningElement, name));
    for (let at = element.parent as ASTPath | null; at; at = at.parent as ASTPath | null) {
      // A callback such as `items.map((item) => …)` takes no props, so `item.formData` is another value
      const isComponent =
        j.ClassDeclaration.check(at.node) ||
        j.ClassExpression.check(at.node) ||
        (j.Function.check(at.node) &&
          ((roleOf(at) ?? wrappedRole(at)) !== undefined || isCapitalised(componentName(at))));
      if (isComponent && propReads(j, at, name).some((read) => unwrap(j, read.node) === value)) {
        return true;
      }
    }
    return false;
  };

  // What a JSX element renders, wherever it is: these are taken from the registry, which is what custom fields do
  root.find(j.JSXOpeningElement).forEach((path) => {
    const { node } = path;
    const role = renderedRole(path);
    if (role === 'fields.FallbackField' && !attributeOf(node, 'presentation') && !hasSpread(node)) {
      const note = 'pass it a `presentation`, or it draws its own label beside yours';
      report({ slug: FALLBACK, status: 'flagged', node, note });
    }
    if (
      (role === 'fields.ArrayField' || role === 'fields.ObjectField') &&
      attributeOf(node, 'formData') &&
      !isOwn(path, 'formData')
    ) {
      const note = 'v7 reads the data at the field’s `fieldPath`, not this copy; sort or filter in a template';
      report({ slug: FORM_DATA, status: 'flagged', node, note, warns: true });
    }
    if (role === 'fields.ObjectField' && attributeOf(node, 'schema') && !isOwn(path, 'schema')) {
      const note =
        'pass it a schema `retrieveSchema()` has resolved, or `$ref`, `allOf` and `if` properties render nothing';
      report({ slug: OBJECT_SCHEMA, status: 'possible', node, note });
    }
    if (role === 'fields.AnyOfField' || role === 'fields.OneOfField') {
      const options = valueOf(attributeOf(node, 'options'));
      if (['anyOf', 'oneOf'].includes(propertyOf(j, options) ?? '')) {
        const note = 'its `options` are already retrieved; pass the ones it was given';
        report({ slug: OPTIONS_RETRIEVED, status: 'flagged', node, note });
      }
    }
    if (attributeOf(node, 'onChangeOverride')) {
      const from = packageOf(path);
      const themeHere = from ?? theme;
      if (
        (from === 'mantine' && j.JSXIdentifier.check(node.name)) ||
        (themeHere === 'mantine' && role === 'templates.BaseInputTemplate')
      ) {
        const note = 'the override now gets the change event, not the text; read `event.target.value`';
        report({ slug: MANTINE_OVERRIDE, status: 'flagged', node, note });
      } else if (themeHere === null && role === 'templates.BaseInputTemplate') {
        const note = 'the theme isn’t known; under `@rjsf/mantine` the override gets the change event, not the text';
        report({ slug: MANTINE_OVERRIDE, status: 'possible', node, note });
      }
    }
  });

  // `uiSchema['ui:globalOptions']`, which a layout grid cell no longer holds
  root.find(j.MemberExpression).forEach((path) => {
    const { node } = path;
    // Setting the globals on the root uiSchema is how they are set, in v7 too
    const isWritten = j.AssignmentExpression.check(path.parent?.node) && path.parent.node.left === node;
    if (
      !isWritten &&
      node.computed &&
      j.StringLiteral.check(node.property) &&
      node.property.value === 'ui:globalOptions'
    ) {
      const note = 'a layout grid cell reads globals from `registry.globalUiOptions`, not its `uiSchema`';
      report({ slug: GRID_GLOBALS, status: 'possible', node, note });
    }
  });

  // `getUiOptions(uiSchema).required`
  root.find(j.CallExpression).forEach((path) => {
    const { callee } = path.node;
    // `getUiOptions(…)`, or `U.getUiOptions(…)` through a namespace import
    const local = isMember(j, callee) ? callee.object : callee;
    const from = j.Identifier.check(local) ? importOf(j, path, local.name) : undefined;
    const imported = from?.imported === '*' ? propertyOf(j, callee) : from?.imported;
    if (from && isPackage(from.source, '@rjsf/utils') && imported === 'getUiOptions') {
      for (const use of usesOf(j, path)) {
        uiOptionsRead(use, path.node.arguments.length > 1);
      }
    } else if (propertyOf(j, callee) === 'getDisplayLabel') {
      report({ slug: DEPRECATED, status: 'possible', node: path.node, note: 'use `templateDrawsLabel()`' });
    }
  });
  // `import { getDisplayLabel } from '@rjsf/utils'`, or v6's deep module, which default-exports it
  root.find(j.ImportDeclaration).forEach(({ node: declaration }) => {
    const source = String(declaration.source.value);
    for (const specifier of isPackage(source, '@rjsf/utils') ? (declaration.specifiers ?? []) : []) {
      let imported: string | undefined;
      if (j.ImportSpecifier.check(specifier)) {
        imported = nameOf(specifier.imported);
      } else if (j.ImportDefaultSpecifier.check(specifier)) {
        imported = defaultImportName(source);
      }
      if (imported === 'getDisplayLabel') {
        report({ slug: DEPRECATED, status: 'flagged', node: specifier, note: 'use `templateDrawsLabel()`' });
      }
    }
  });
  /** `withGlobals`: whether the options were read with the global options, the only `required` v7 leaves out */
  function uiOptionsRead(use: ASTPath, withGlobals: boolean) {
    const parent: unknown = use.parent?.node;
    // `getUiOptions(uiSchema).required`, or `const { required } = getUiOptions(uiSchema)`
    let pattern: unknown = use.node;
    if (j.VariableDeclarator.check(parent) && parent.init === use.node) {
      pattern = parent.id;
    }
    const reads = j.ObjectPattern.check(pattern)
      ? pattern.properties.map((property) => ({ key: keyOf(j, property), node: property }))
      : [
          {
            key: isMember(j, parent) && parent.object === use.node ? propertyOf(j, parent) : undefined,
            node: parent,
          },
        ];
    for (const { key, node } of reads) {
      if (key === 'definitions' || key === 'globalOptions') {
        const note = `the options no longer hold \`${key}\`; read it from the registry`;
        report({ slug: UI_OPTIONS, status: 'flagged', node, note });
      } else if (key === 'required' && withGlobals) {
        const note = 'the options no longer hold a global `required`, only the field’s own `ui:required`';
        report({ slug: UI_OPTIONS, status: 'possible', node, note });
      }
    }
  }

  // `MyWidget.defaultProps = { options: … }`
  root.find(j.AssignmentExpression).forEach((path) => {
    const { left, right } = path.node;
    const value = unwrap(j, right);
    const target = isMember(j, left) && propertyOf(j, left) === 'defaultProps' ? left.object : undefined;
    if (!j.Identifier.check(target) || !j.ObjectExpression.check(value)) {
      return;
    }
    const options = value.properties.find((property) => keyOf(j, property) === 'options');
    const declared = declarationOf(j, path, target.name);
    const init = declared && j.VariableDeclarator.check(declared.node) ? (declared.get('init') as ASTPath) : declared;
    if (options && init) {
      defaultOptions(init, options);
    }
  });
  // `static defaultProps = { options: … }` in a class
  root.find(j.ClassProperty, { static: true }).forEach((path) => {
    const value: unknown = path.node.value ? unwrap(j, path.node.value) : undefined;
    const options = j.ObjectExpression.check(value)
      ? value.properties.find((property) => keyOf(j, property) === 'options')
      : undefined;
    const owner = path.parent?.parent as ASTPath | undefined;
    const isDefaultProps = !path.node.computed && nameOf(path.node.key as { name?: unknown }) === 'defaultProps';
    if (isDefaultProps && options && owner) {
      defaultOptions(owner, options);
    }
  });
  function defaultOptions(component: ASTPath, options: unknown) {
    const isWidget = groupOf(roleAt(component)) === 'widgets';
    const note = 'v7 no longer merges `defaultProps.options` into the options it passes; read a default in the widget';
    report({ slug: DEFAULT_PROPS, status: isWidget ? 'flagged' : 'possible', node: options, note });
  }
  /** The role of a component as written, or of the function `memo()` or `forwardRef()` is given */
  function roleAt(at: ASTPath): Role | undefined {
    const inner = j.CallExpression.check(at.node) ? (at.get('arguments', 0) as ASTPath) : undefined;
    return roleOf(at) ?? (inner ? roleOf(inner) : undefined);
  }

  /** The role of a function `memo()` or `forwardRef()` wraps where it is declared, as `const W = memo((props) => …)` */
  function wrappedRole(at: ASTPath): Role | undefined {
    const call = at.parent as ASTPath | null;
    return call && j.CallExpression.check(call.node) && call.node.arguments[0] === at.node ? roleOf(call) : undefined;
  }
  function componentName(at: ASTPath): string | undefined {
    const { node } = at;
    const own = nameOf((node as { id?: { name?: unknown } | null }).id);
    if (own) {
      return own;
    }
    let holder = at.parent as ASTPath | null;
    // `const W = memo((props) => …)` names its component, but `const Items = list.map((item) => …)` names no component
    if (holder && j.CallExpression.check(holder.node)) {
      const { callee } = holder.node;
      holder = WRAPPERS.has((j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) ?? '')
        ? (holder.parent as ASTPath | null)
        : null;
    }
    return holder && j.VariableDeclarator.check(holder.node) ? nameOf(holder.node.id as { name?: unknown }) : undefined;
  }
  function hasProps(at: ASTPath) {
    const { node } = at;
    if (j.ClassDeclaration.check(node) || j.ClassExpression.check(node)) {
      return Boolean(node.superClass);
    }
    const count = (node as { params?: unknown[] }).params?.length;
    // `forwardRef((props, ref) => …)` takes the ref beside its props
    const call: unknown = at.parent?.node;
    const isForwardRef =
      j.CallExpression.check(call) &&
      call.arguments[0] === node &&
      (j.Identifier.check(call.callee) ? call.callee.name : propertyOf(j, call.callee)) === 'forwardRef';
    return count === 1 || (count === 2 && isForwardRef);
  }

  /** A read reported once, under the entry about the component it is in, else under the deprecation */
  function readsOf(component: ASTPath, prop: string, check: (read: ASTPath) => boolean) {
    for (const read of propReads(j, component, prop)) {
      if (!check(read)) {
        report({ slug: DEPRECATED, status: 'flagged', node: read.node, note: DEPRECATED_NOTE[prop] });
      }
    }
  }
  /** Whether a read tests a value for being there, as `rawErrors.length`, `!rawErrors` or `rawErrors ? … : …` */
  const isTested = (read: ASTPath): boolean => {
    const parent: unknown = read.parent?.node;
    // `rawErrors ?? []` or `rawErrors || []` gives a default, which `(rawErrors ?? []).length` then tests
    if (
      j.LogicalExpression.check(parent) &&
      parent.left === read.node &&
      (parent.operator === '??' || parent.operator === '||')
    ) {
      return isTested(read.parent as ASTPath);
    }
    return (
      (isMember(j, parent) && parent.object === read.node && propertyOf(j, parent) === 'length') ||
      (j.UnaryExpression.check(parent) && parent.operator === '!') ||
      (j.LogicalExpression.check(parent) && parent.left === read.node) ||
      ((j.IfStatement.check(parent) || j.ConditionalExpression.check(parent)) && parent.test === read.node)
    );
  };
  /**
   * Whether a read only guards another read of the prop, as the first `rawErrors` in `!rawErrors || rawErrors.length`
   * or `rawErrors ? rawErrors.length : 0`
   */
  const guardsAnother = (component: ASTPath, prop: string, read: ASTPath) => {
    const negation: unknown = read.parent?.node;
    const guard = j.UnaryExpression.check(negation) && negation.operator === '!' ? (read.parent as ASTPath) : read;
    const logical: unknown = guard.parent?.node;
    const guards =
      (j.LogicalExpression.check(logical) && logical.left === guard.node && logical.operator !== '??') ||
      ((j.ConditionalExpression.check(logical) || j.IfStatement.check(logical)) && logical.test === guard.node);
    if (!guards) {
      return false;
    }
    // Only another test: `rawErrors && rawErrors.join(', ')` lists the messages, and the guard is the test
    return propReads(j, component, prop).some((other) => {
      if (!isTested(other)) {
        return false;
      }
      for (let at = other.parent as ASTPath | null; at && other.node !== read.node; at = at.parent as ASTPath | null) {
        if (at.node === logical) {
          return true;
        }
      }
      return false;
    });
  };
  /** A `rawErrors` read that tests for errors, reported once per test, under the entry for the component's kind */
  const errorTest = (component: ASTPath, read: ASTPath, place: (read: ASTPath) => void) => {
    if (!isTested(read)) {
      return false;
    }
    if (!guardsAnother(component, 'rawErrors', read)) {
      place(read);
    }
    return true;
  };
  /** Whether a read is of a name destructured with a default, as `{ onKeyRename = noop }` */
  const isDefaulted = (read: ASTPath) => {
    const name = nameOf(read.node as { name?: unknown });
    const binding = name === undefined ? undefined : bindingOf(j, read, name);
    const holder: unknown = binding?.parent?.node;
    return j.AssignmentPattern.check(holder) && holder.left === binding?.node;
  };
  /** The calls of a component's own `onKeyRename`, `onKeyRenameBlur` or `onRemoveProperty` that don't guard it */
  function keyHandlerCalls(component: ASTPath, status: 'flagged' | 'possible') {
    for (const handler of KEY_HANDLERS) {
      const reads = propReads(j, component, handler);
      // `if (onKeyRename) onKeyRename(key)`, `onKeyRename && onKeyRename(key)` and `{ onKeyRename = noop }` already guard it
      const guarded = reads.some((read) => isTested(read) || isDefaulted(read));
      for (const read of guarded ? [] : reads) {
        const parent: unknown = read.parent?.node;
        if (j.CallExpression.check(parent) && !j.OptionalCallExpression.check(parent) && parent.callee === read.node) {
          const note = `\`${handler}\` may be \`undefined\` now; call it as \`${handler}?.(…)\``;
          report({ slug: KEY_RENAME, status, node: parent, note });
        }
      }
    }
  }
  /** The elements a component renders whose role is one of these */
  const renders = (component: ASTPath, roles: readonly Role[]) =>
    j(component)
      .find(j.JSXOpeningElement)
      .paths()
      .filter((path) => {
        const role = renderedRole(path);
        return role !== undefined && roles.includes(role);
      });

  function ofRole(component: ASTPath, role: Role) {
    const group = groupOf(role);
    const isWidget = group === 'widgets' || role === 'templates.BaseInputTemplate';
    if (isWidget) {
      readsOf(component, 'rawErrors', (read) =>
        errorTest(component, read, () => {
          const note = 'take the error state from `hasWidgetErrors()`, which follows `ui:hideError`';
          report({ slug: WIDGET_ERRORS, status: 'flagged', node: read.node, note });
        }),
      );
      readsOf(component, 'hideLabel', (read) => {
        const note = 'read what to draw from the presentation plan, which `hideLabel` no longer tells';
        report({ slug: WIDGET_PLAN, status: 'flagged', node: read.node, note });
        return true;
      });
      readsOf(component, 'displayLabel', () => false);
      if (role === 'widgets.SelectWidget') {
        for (const read of propReads(j, component, 'aria-describedby')) {
          const note = '`AltDateWidget` no longer passes `aria-describedby`; apply `widgetAriaProps()`';
          report({ slug: WIDGET_PLAN, status: 'flagged', node: read.node, note });
        }
      }
      if (theme === null || REQUIRED_THEMES.has(theme)) {
        for (const owner of propReads(j, component, 'required').flatMap(requiredPassedOn)) {
          const note = 'a component that draws its label draws a second `*`; pass `required` only to the input';
          report({ slug: WIDGET_PLAN, status: 'possible', node: owner, note });
        }
      }
      for (const read of propReads(j, component, 'options')) {
        uiOptionsRead(read, true);
      }
      if (role === 'templates.BaseInputTemplate') {
        baseInputSpreads(component);
      }
      return;
    }
    if (group === 'fields') {
      readsOf(component, 'rawErrors', (read) => {
        if (role === 'fields.ArraySchemaField') {
          const note = 'its `rawErrors` are the item’s errors now, not the array’s';
          report({ slug: ARRAY_SCHEMA, status: 'flagged', node: read.node, note });
          return true;
        }
        return false;
      });
      readsOf(component, 'displayLabel', () => false);
      readsOf(component, 'hideLabel', () => false);
      const fieldTemplates = renders(component, ['templates.FieldTemplate']);
      for (const element of fieldTemplates) {
        if (role === 'fields.LayoutMultiSchemaField') {
          const note = 'it renders only the selector now; its `SchemaField` draws the field’s template';
          report({ slug: LAYOUT_MULTI, status: 'flagged', node: element.node, note });
        } else if (!attributeOf(element.node, 'hasErrors') && !hasSpread(element.node)) {
          const note = 'pass `hasErrors`, which the template now reads for its error state';
          report({ slug: FIELD_HAS_ERRORS, status: 'flagged', node: element.node, note });
        }
      }
      if (role === 'fields.AnyOfField' || role === 'fields.OneOfField') {
        const holdsState =
          j(component)
            .find(j.CallExpression)
            .some(({ node }) =>
              ['useState', 'useRef', 'useReducer'].includes(
                (j.Identifier.check(node.callee) ? node.callee.name : propertyOf(j, node.callee)) ?? '',
              ),
            ) ||
          j(component)
            .find(j.MemberExpression)
            .some(({ node }) => j.ThisExpression.check(node.object) && propertyOf(j, node) === 'state');
        if (holdsState) {
          const note = 'take the selected option from `useOptionSelection()`, which keeps it with the form data';
          report({ slug: OPTION_SELECTION, status: 'possible', node: component.node, note });
        }
      }
      for (const element of renders(component, ['fields.SchemaField'])) {
        const uiSchema = valueOf(attributeOf(element.node, 'uiSchema'));
        if (j.ObjectExpression.check(uiSchema) && uiSchema.properties.some((item) => keyOf(j, item) === 'ui:field')) {
          const note = 'v7 picks the field for a `fieldPath` once; a `ui:field` here may not apply';
          report({ slug: DEFAULT_FIELD, status: 'possible', node: element.node, note });
        }
      }
      j(component)
        .find(j.JSXOpeningElement)
        .forEach((element) => {
          if (isFormElement(element.node, forms)) {
            const note = 'a `Form` inside a field shares its `fieldPath`s; render its fields through `SchemaField`';
            report({ slug: DEFAULT_FIELD, status: 'possible', node: element.node, note });
          }
        });
      j(component)
        .find(j.JSXOpeningElement)
        .forEach((element) => {
          const rendered = renderedRole(element);
          // `const Widget = getWidget(…)` too, which no role reads
          const isWidgetElement =
            groupOf(rendered) === 'widgets' || (elementName(element.node) ?? '').endsWith('Widget');
          const themeHere = packageOf(element) ?? theme;
          if (
            (themeHere === 'mantine' || themeHere === null) &&
            isWidgetElement &&
            attributeOf(element.node, 'rawErrors') &&
            !attributeOf(element.node, 'presentation') &&
            !attributeOf(element.node, 'hideError')
          ) {
            const note = 'pass the widget your `presentation`, or Mantine shows its errors a second time';
            report({ slug: MANTINE_ERRORS, status: 'possible', node: element.node, note });
          }
        });
      return;
    }
    const key = role.replace(/^templates\./, '');
    if (key === 'FieldTemplate') {
      fieldTemplate(component);
    } else if (['ArrayFieldTemplate', 'ObjectFieldTemplate', 'ContainerFieldTemplate'].includes(key)) {
      readsOf(component, 'rawErrors', (read) => errorTest(component, read, errorState));
      // `required={required}` on its title marks the heading, which is what it says now
      for (const read of propReads(j, component, 'required')) {
        if (requiredPassedOn(read).length === 0) {
          const note =
            '`required` now says whether the heading is marked, `false` under a required `anyOf`/`oneOf`; read the schema for anything else';
          report({ slug: TEMPLATE_PLAN, status: 'possible', node: read.node, note });
        }
      }
    } else if (key === 'ArrayFieldItemTemplate' || key === 'ArrayFieldItemButtonsTemplate') {
      for (const read of propReads(j, component, 'totalItems')) {
        const note = 'v7 no longer passes `totalItems`; read `canMoveDown` and the buttons’ props';
        report({ slug: TOTAL_ITEMS, status: 'flagged', node: read.node, note });
      }
      if (key === 'ArrayFieldItemTemplate') {
        readsOf(component, 'displayLabel', (read) => {
          const note = 'it follows the presentation plan now; place the buttons from `hasToolbar` and the plan';
          report({ slug: ITEM_LABEL, status: 'flagged', node: read.node, note });
          return true;
        });
      }
    } else if (key === 'WrapIfAdditionalTemplate') {
      keyHandlerCalls(component, 'flagged');
      for (const read of propReads(j, component, 'label')) {
        const holder: unknown = read.parent?.node;
        const owner: unknown = read.parent?.parent?.node;
        if (
          j.JSXExpressionContainer.check(holder) &&
          j.JSXAttribute.check(owner) &&
          j.JSXIdentifier.check(owner.name) &&
          ['defaultValue', 'value'].includes(owner.name.name)
        ) {
          const note = 'the key input’s value is `keyName`; `label` may carry a title or `(deprecated)`';
          report({ slug: KEY_NAME, status: 'flagged', node: owner, note });
        }
      }
    } else if (key === 'GridTemplate') {
      gridSpreads(component);
    }
  }

  /** The `required={required}` attribute a read is, on a component rather than a DOM element such as `<input>` */
  function requiredPassedOn(read: ASTPath): unknown[] {
    const holder: unknown = read.parent?.node;
    const owner: unknown = read.parent?.parent?.node;
    const element: unknown = read.parent?.parent?.parent?.node;
    const isDom =
      j.JSXOpeningElement.check(element) && j.JSXIdentifier.check(element.name) && !isCapitalised(element.name.name);
    return j.JSXExpressionContainer.check(holder) &&
      j.JSXAttribute.check(owner) &&
      owner.name.name === 'required' &&
      !isDom
      ? [owner]
      : [];
  }

  function errorState(read: ASTPath) {
    const note = 'take the error state from `hasErrors`, which follows `ui:hideError`';
    report({ slug: ERROR_STATE, status: 'flagged', node: read.node, note });
  }

  function fieldTemplate(component: ASTPath) {
    readsOf(component, 'rawErrors', (read) => errorTest(component, read, errorState));
    readsOf(component, 'hideLabel', () => false);
    readsOf(component, 'displayLabel', (read) => {
      let note = 'read what to draw from the presentation plan, as `templateDrawsLabel()` does';
      if (theme === null || REQUIRED_THEMES.has(theme)) {
        let where = `\`@rjsf/${theme}\``;
        let errors = theme === 'mantine' ? ", adding `errors: 'template'`" : '';
        if (theme === null) {
          where = '`@rjsf/mui`, `@rjsf/fluentui-rc`, `@rjsf/chakra-ui` or `@rjsf/mantine`';
          errors = ", adding `errors: 'template'` under `@rjsf/mantine`";
        }
        note += `; under ${where}, whose plan leaves the label to the widget, declare \`{ label: 'template', description: 'template' }\` under the key of each widget of yours that draws none, and of each widget that renders a \`BaseInputTemplate\` of yours, which the guide entry lists per theme${errors}, in the Form's \`presentation.widgets\` rather than its \`default\`, which takes the theme's own widgets' labels too`;
      }
      report({ slug: TEMPLATE_PLAN, status: 'possible', node: read.node, note });
      return true;
    });
    // `required ? '*' : null`, or `<FormLabel required={required}>`, which draws the `*`
    for (const read of propReads(j, component, 'required')) {
      // v7's own `FieldTemplate`s still hand `required` to `WrapIfAdditionalTemplate`, which marks the key's label
      // or a copy of it imported from the file beside, as the themes' own are
      const passed = requiredPassedOn(read).filter(() => {
        const element = read.parent?.parent?.parent as ASTPath<JSXOpeningElement>;
        return (
          renderedRole(element) !== 'templates.WrapIfAdditionalTemplate' &&
          elementName(element.node) !== 'WrapIfAdditionalTemplate'
        );
      });
      if (isTested(read) || passed.length > 0) {
        const note = 'mark the label from `templateMarksRequired()`, which follows the presentation plan';
        report({ slug: TEMPLATE_PLAN, status: 'possible', node: passed[0] ?? read.node, note });
      }
    }
    for (const read of propReads(j, component, 'rawHelp')) {
      const parent: unknown = read.parent?.node;
      const asString =
        (isMember(j, parent) && parent.object === read.node) ||
        j.TemplateLiteral.check(parent) ||
        (j.BinaryExpression.check(parent) && parent.operator === '+');
      if (asString) {
        const note = '`rawHelp` may be an element now; check its type before reading it as a string';
        report({ slug: RAW_HELP, status: 'flagged', node: read.node, note });
      }
    }
    for (const read of propReads(j, component, 'uiSchema')) {
      const parent: unknown = read.parent?.node;
      const key =
        isMember(j, parent) && parent.computed && j.StringLiteral.check(parent.property)
          ? parent.property.value
          : undefined;
      if (key === 'ui:description' || key === 'ui:help') {
        const note = 'read what to draw from the presentation plan, not the uiSchema';
        report({ slug: TEMPLATE_PLAN, status: 'possible', node: parent, note });
      }
    }
    for (const read of propReads(j, component, 'id')) {
      const owner: unknown = read.parent?.parent?.node;
      const element: unknown = read.parent?.parent?.parent?.node;
      if (
        j.JSXAttribute.check(owner) &&
        owner.name.name === 'htmlFor' &&
        j.JSXOpeningElement.check(element) &&
        j.JSXIdentifier.check(element.name) &&
        element.name.name === 'label'
      ) {
        const note =
          'v7 draws the label through `FieldLabel`, which points it at the control; check yours isn’t a second';
        report({ slug: TEMPLATE_PLAN, status: 'possible', node: owner, note });
      }
    }
    keyHandlerCalls(component, 'flagged');
    for (const element of renders(component, ['templates.WrapIfAdditionalTemplate']).filter(
      (at) => !hasSpread(at.node),
    )) {
      const missing: [string, string][] = [
        ['hasErrors', ERROR_STATE],
        ['keyNotAllowed', KEY_NOT_ALLOWED],
        ['propertyNamesEnum', PROPERTY_NAMES],
      ];
      for (const [prop, slug] of missing) {
        if (!attributeOf(element.node, prop)) {
          report({ slug, status: 'flagged', node: element.node, note: `pass \`${prop}\` on, or spread the props` });
        }
      }
    }
  }

  function unknownComponent(component: ASTPath) {
    for (const prop of ['displayLabel', 'rawErrors', 'hideLabel']) {
      for (const read of propReads(j, component, prop)) {
        report({ slug: DEPRECATED, status: 'possible', node: read.node, note: DEPRECATED_NOTE[prop] });
      }
    }
    for (const read of propReads(j, component, 'totalItems')) {
      const note = 'v7 passes no `totalItems` to the array item templates';
      report({ slug: TOTAL_ITEMS, status: 'possible', node: read.node, note });
    }
    keyHandlerCalls(component, 'possible');
  }

  /** Spreads of `getInputProps()` onto a component, which may not pass `inputMode` and `pattern` to its `<input>` */
  function baseInputSpreads(component: ASTPath) {
    j(component)
      .find(j.JSXSpreadAttribute)
      .forEach((spread) => {
        const element: unknown = spread.parent?.node;
        const name = j.JSXOpeningElement.check(element) && j.JSXIdentifier.check(element.name) ? element.name.name : '';
        let value: unknown = unwrap(j, spread.node.argument);
        if (j.Identifier.check(value)) {
          const declared = declarationOf(j, spread, value.name);
          value = declared && j.VariableDeclarator.check(declared.node) ? declared.node.init : undefined;
        }
        const callee: unknown = j.CallExpression.check(value) ? value.callee : undefined;
        const from = j.Identifier.check(callee) ? importOf(j, spread, callee.name) : undefined;
        if (
          isCapitalised(name) &&
          from &&
          isPackage(from.source, '@rjsf/utils') &&
          (from.imported === 'getInputProps' || from.imported === 'getBaseInputProps')
        ) {
          const note = `check that \`${name}\` passes \`inputMode\` and \`pattern\` on to its \`<input>\``;
          report({ slug: BASE_INPUT, status: 'possible', node: spread.node, note });
        }
      });
  }

  /** A `GridTemplate` spreading its props, or a rest of them, onto a DOM element, which gets `fieldId` now */
  function gridSpreads(component: ASTPath) {
    j(component)
      .find(j.JSXSpreadAttribute)
      .forEach((spread) => {
        const element: unknown = spread.parent?.node;
        const isDom =
          j.JSXOpeningElement.check(element) && j.JSXIdentifier.check(element.name) && /^[a-z]/.test(element.name.name);
        const { argument } = spread.node;
        const binding = j.Identifier.check(argument) ? bindingOf(j, spread, argument.name) : undefined;
        const param = (component.node as { params?: unknown[] }).params?.[0];
        // A rest of the props that hasn't taken `fieldId` out, as `const { children, ...rest } = props`
        const pattern = j.RestElement.check(binding?.parent?.node) ? (binding?.parent?.parent as ASTPath) : undefined;
        const declarator: unknown = pattern?.parent?.node;
        const fromProps =
          pattern?.node === param ||
          (j.VariableDeclarator.check(declarator) &&
            j.Identifier.check(declarator.init) &&
            bindingOf(j, pattern as ASTPath, declarator.init.name)?.node === param);
        const isRest =
          pattern !== undefined &&
          fromProps &&
          !(pattern.node as { properties: unknown[] }).properties.some((property) => keyOf(j, property) === 'fieldId');
        if (isDom && binding && (binding.node === param || isRest)) {
          const note = 'it gets `fieldId` now, which React warns about on a DOM element; take it out of the spread';
          report({ slug: GRID_FIELD_ID, status: 'flagged', node: spread.node, note });
        }
      });
  }

  // One walk, then the same order three walks would give
  const nodes = root.find(j.Node).paths() as ASTPath[];
  const components = [j.Function, j.ClassDeclaration, j.ClassExpression].flatMap((type) =>
    nodes.filter((path) => type.check(path.node)),
  );
  for (const component of components) {
    const role = roleOf(component) ?? wrappedRole(component);
    if (role) {
      ofRole(component, role);
    } else if (isCapitalised(componentName(component)) && hasProps(component)) {
      unknownComponent(component);
    }
  }
}
