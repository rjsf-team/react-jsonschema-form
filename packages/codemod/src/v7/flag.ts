import type { ASTPath, JSCodeshift } from 'jscodeshift';

import {
  bindingOf,
  declaratorOf,
  isFunction,
  isMember,
  keyOf,
  nameOf,
  propertyOf,
  isCallOf,
  typeReferences,
  unwrap,
  usesOf,
} from './ast.ts';
import { COMPONENT_SLUGS, flagComponents } from './flagComponents.ts';
import { formEvents } from './formEvents.ts';
import { attributeOf } from './formProps.ts';
import { isRefCurrent } from './formRefs.ts';
import { formFactoryNames } from './forms.ts';
import { defaultImportName, importOf, isPackage, typeImportOf } from './importEdits.ts';
import type { Transform, TransformContext } from './types.ts';

const ENCODER = 'enum-option-value-encoder-removed';
const ABSOLUTE = 'make-all-references-absolute-removed';
const PATH_SCHEMA = 'path-schema-helpers-removed';
const THEME_CONTEXT = 'daisyui-theme-context-removed';
const USE_THEME = 'daisyui-use-theme-reads-the-stored-theme';
const CLOSEST = 'get-closest-matching-option-always-returns-an-option';
const SELECTED = 'find-selected-option-returns-closest-option';
const CHANGED = 'get-changed-fields-deep-paths-bracket-dotted-keys';
const EMPTY_OBJECT = 'is-form-data-available-true-for-empty-object';
const UTC = 'local-to-utc-can-return-null';
const SANITIZE = 'sanitize-data-for-new-schema-removes-discarded-keys';
const ENUM_HELPERS = 'enum-option-helpers-match-options-by-encoded-value';
const OPTIONS_LIST = 'options-list-returns-undefined-for-non-constant-options';
const NESTED_REFS = 'retrieve-schema-leaves-nested-refs-unresolved';
const REF_CYCLE = 'ref-cycle-expansion-uses-expand-ref-cycle';
const FROZEN = 'test-registry-is-frozen';
const ICON = 'icon-button-draws-five-icons';
const DATE_CLASS = 'date-element-has-no-default-class';
const THEME_COPIES = 'theme-copies-of-core-templates-removed';
const CLIENT_MODULE = 'validator-default-export-is-a-client-module';
const LOCALIZER = 'localizer-gets-quoted-property-names';
const CONST_ALWAYS = 'all-of-const-takes-precedence-under-const-as-defaults-always';
const ANCESTOR_WINS = 'ancestor-wins-default-applies-where-the-property-type-holds-it';
const THEMED_FORM = 'with-theme-returns-a-themed-form';
const SLOT = 'widget-type-is-a-slot-component';
const OMIT_TEMPLATES = 'partial-templates-type-for-template-sets';
const PROPERTY_TYPE = 'object-field-template-property-type-is-generic';
const RECEIVES_REFS = 'custom-validator-is-valid-receives-refs';
const KEEPS_DATA = 'custom-validator-isvalid-must-not-change-data';
const EDIT = 'change-event-edit-removed';

/** The guide entries `flag` reports, its own and the custom components' */
export const FLAG_SLUGS = [
  ENCODER,
  ABSOLUTE,
  PATH_SCHEMA,
  THEME_CONTEXT,
  USE_THEME,
  CLOSEST,
  SELECTED,
  CHANGED,
  EMPTY_OBJECT,
  UTC,
  SANITIZE,
  ENUM_HELPERS,
  OPTIONS_LIST,
  NESTED_REFS,
  REF_CYCLE,
  FROZEN,
  ICON,
  DATE_CLASS,
  THEME_COPIES,
  CLIENT_MODULE,
  LOCALIZER,
  CONST_ALWAYS,
  ANCESTOR_WINS,
  THEMED_FORM,
  SLOT,
  OMIT_TEMPLATES,
  PROPERTY_TYPE,
  RECEIVES_REFS,
  KEEPS_DATA,
  EDIT,
  ...COMPONENT_SLUGS,
];

/** `@rjsf/utils` exports v7 removed, imported from the root or a deep path, by the entry and what to use instead */
export const REMOVED: Record<string, [slug: string, note: string]> = {
  enumOptionValueEncoder: [ENCODER, 'options are valued by their index now; drop the encoding'],
  makeAllReferencesAbsolute: [ABSOLUTE, 'removed; `retrieveSchema()` resolves references against the root schema'],
  getUsedFormData: [PATH_SCHEMA, 'removed; read the data you need from `formData`'],
  getFieldNames: [PATH_SCHEMA, 'removed; read the data you need from `formData`'],
  toPathSchema: [PATH_SCHEMA, 'removed, with `PathSchema`'],
  PathSchema: [PATH_SCHEMA, 'removed, with `toPathSchema()`'],
};

const ENUM_HELPER_NAMES = new Set([
  'enumOptionSelectedValue',
  'enumOptionsIsSelected',
  'enumOptionsIndexForValue',
  'enumOptionsSelectValue',
  'enumOptionValueDecoder',
]);

/** The names `IconButton` draws an icon for; any other string draws none */
const ICONS = new Set(['plus', 'copy', 'arrow-up', 'arrow-down', 'remove']);

/** What a theme kept of its own copies of core's components, or for shadcn what it dropped, by `Templates` or `Widgets` */
const THEME_KEPT: Record<string, Record<string, (name: string) => boolean>> = {
  '@rjsf/daisyui': {
    Templates: (name) =>
      [
        'FieldTemplate',
        'ObjectFieldTemplate',
        'WrapIfAdditionalTemplate',
        'ArrayFieldTemplate',
        'ArrayFieldItemButtonsTemplate',
        'TitleFieldTemplate',
        'ArrayFieldTitleTemplate',
        'GridTemplate',
      ].includes(name),
    Widgets: (name) =>
      [
        'CheckboxWidget',
        'DateTimeWidget',
        'DateWidget',
        'RatingWidget',
        'SelectWidget',
        'TimeWidget',
        'ToggleWidget',
        'toggle',
      ].includes(name),
  },
  '@rjsf/shadcn': {
    Templates: (name) =>
      ![
        'FieldTemplate',
        'DescriptionFieldTemplate',
        'FieldErrorTemplate',
        'FieldHelpTemplate',
        'MultiSchemaFieldTemplate',
        'ArrayFieldTemplate',
        'ArrayFieldItemTemplate',
        'ObjectFieldTemplate',
      ].includes(name),
    Widgets: () => true,
  },
};
/** What a theme export, or a call of one, holds: a `Templates` or `Widgets` set, or a `Theme` holding both */
const GENERATORS: Record<string, string> = {
  generateTemplates: 'Templates',
  generateWidgets: 'Widgets',
  generateTheme: 'Theme',
};
const THEME_SETS: Record<string, string> = { templates: 'Templates', widgets: 'Widgets' };

/** The `ObjectFieldTemplatePropertyType` content props v7 types; any other is no longer there to read */
const CONTENT_PROPS = new Set(['schema', 'uiSchema']);

/** The keys of a schema `retrieveSchema()` leaves a nested `$ref` in */
const NESTED_KEYS = new Set(['properties', 'items', 'anyOf', 'oneOf']);

const MIRRORED: Record<string, string> = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };

/** Whether a node is `-1`, or `0` on the far side of a `<` or `>=`, which an index that is never `-1` can't reach */
const isNoMatch = (j: JSCodeshift, node: unknown, operator: string) =>
  (j.UnaryExpression.check(node) &&
    node.operator === '-' &&
    j.NumericLiteral.check(node.argument) &&
    node.argument.value === 1) ||
  (j.NumericLiteral.check(node) && node.value === 0 && (operator === '<' || operator === '>='));

/**
 * Reports what no transform can rewrite: uses of what v7 removed or changed that the file shows, as `flagged` where it
 * traces them to an `@rjsf` import and the change reaches every such use, or as `possible` where it matched a name
 * alone or the data or schema decides
 */
export const flag: Transform = {
  name: 'flag',
  guideFixtures: [],
  run(context) {
    // A barrel file only re-exports, so it imports nothing
    removedImports(context);
    if (!context.importsRjsf) {
      return;
    }
    calls(context);
    shapes(context);
    types(context);
    validators(context);
    flagComponents(context);
  },
};

/** The export `U.name` reads, where `U` is a namespace import of `@rjsf/utils` */
function utilsNamespaceRead(j: JSCodeshift, path: ASTPath, object: unknown, property: unknown) {
  const from = j.Identifier.check(object) ? importOf(j, path, object.name) : undefined;
  return from?.imported === '*' && isPackage(from.source, '@rjsf/utils')
    ? nameOf(property as { name?: unknown })
    : undefined;
}

function removedImports({ j, root, report }: TransformContext) {
  const check = (source: string, name: string | undefined, node: unknown) => {
    if (isPackage(source, '@rjsf/utils') && name && Object.hasOwn(REMOVED, name)) {
      const [slug, note] = REMOVED[name];
      report({ slug, status: 'flagged', node, note });
    } else if (isPackage(source, '@rjsf/daisyui') && name === 'ThemeContext') {
      const note = 'removed; wrap the form in `ThemeProvider` and read it with `useTheme()`';
      report({ slug: THEME_CONTEXT, status: 'flagged', node, note });
    }
  };
  root.find(j.ImportDeclaration).forEach(({ node }) => {
    const source = String(node.source.value);
    for (const specifier of node.specifiers ?? []) {
      if (j.ImportSpecifier.check(specifier)) {
        check(source, nameOf(specifier.imported), specifier);
      } else if (j.ImportDefaultSpecifier.check(specifier)) {
        check(source, defaultImportName(source), specifier);
      }
    }
  });
  // `export { toPathSchema } from '@rjsf/utils'`
  root.find(j.ExportNamedDeclaration).forEach(({ node }) => {
    for (const specifier of node.source ? (node.specifiers ?? []) : []) {
      check(
        String(node.source?.value),
        j.ExportSpecifier.check(specifier) ? nameOf(specifier.local) : undefined,
        specifier,
      );
    }
  });
  // `U.toPathSchema` and `U.PathSchema` through `import * as U from '@rjsf/utils'`
  root.find(j.MemberExpression).forEach((path) => {
    const { object, property, computed } = path.node;
    check('@rjsf/utils', computed ? undefined : utilsNamespaceRead(j, path, object, property), path.node);
  });
  root.find(j.TSQualifiedName).forEach((path) => {
    const from = typeImportOf(j, path, path.node);
    check(from?.source ?? '', from?.imported, path.node);
  });
}

function calls({ j, root, report }: TransformContext) {
  root.find(j.CallExpression).forEach((path) => {
    const { node: call } = path;
    const { callee } = call;
    const local = j.Identifier.check(callee) ? callee.name : undefined;
    const from = local === undefined ? undefined : importOf(j, path, local);
    const method = propertyOf(j, callee);
    const throughNamespace =
      isMember(j, callee) && method ? utilsNamespaceRead(j, path, callee.object, callee.property) : undefined;
    const utils = from && isPackage(from.source, '@rjsf/utils') ? from.imported : throughNamespace;
    const name = utils ?? method;
    const uses = () => usesOf(j, path);
    const parentOf = (use: ASTPath): unknown => use.parent?.node;
    if (name === 'getClosestMatchingOption') {
      const operator = uses()
        .map((use) => {
          const parent = parentOf(use);
          if (!j.BinaryExpression.check(parent)) {
            return undefined;
          }
          const isLeft = parent.left === use.node;
          // Read as though the result were on the left, so `0 > index` is `index < 0`
          const read = isLeft ? parent.operator : (MIRRORED[parent.operator] ?? parent.operator);
          return isNoMatch(j, isLeft ? parent.right : parent.left, read) ? read : undefined;
        })
        .find(Boolean);
      if (operator) {
        const outcome = /^(?:!==?|>=?)$/.test(operator) ? 'always' : 'never';
        const note = `it always returns an option now, so this comparison is ${outcome} true`;
        report({ slug: CLOSEST, status: utils ? 'flagged' : 'possible', node: call, note });
      }
    } else if (name === 'findSelectedOptionInXxxOf') {
      const tested = uses().some((use) => {
        const parent = parentOf(use);
        if (j.UnaryExpression.check(parent) && parent.operator === '!') {
          return true;
        }
        if (j.UnaryExpression.check(parent) && parent.operator === 'typeof') {
          const compare: unknown = use.parent?.parent?.node;
          return (
            j.BinaryExpression.check(compare) &&
            [compare.left, compare.right].some((side) => j.StringLiteral.check(side) && side.value === 'undefined')
          );
        }
        if ((j.IfStatement.check(parent) || j.ConditionalExpression.check(parent)) && parent.test === use.node) {
          return true;
        }
        if (j.LogicalExpression.check(parent) && parent.left === use.node) {
          return true;
        }
        const other = j.BinaryExpression.check(parent) && (parent.left === use.node ? parent.right : parent.left);
        return (j.Identifier.check(other) && other.name === 'undefined') || j.NullLiteral.check(other);
      });
      if (tested) {
        const note = 'without a `discriminator` it returns the closest option rather than `undefined`';
        report({ slug: SELECTED, status: 'possible', node: call, note });
      }
    } else if (utils === 'getChangedFields' && call.arguments.length >= 3) {
      const [, , deep] = call.arguments;
      if (!(j.BooleanLiteral.check(deep) && !deep.value)) {
        const note = 'a key that is empty or holds `.`, `[` or `]` is now bracketed in the paths it returns';
        report({ slug: CHANGED, status: 'possible', node: call, note });
      }
    } else if (utils === 'isFormDataAvailable') {
      const note = 'it returns `true` for `{}` now';
      report({ slug: EMPTY_OBJECT, status: 'possible', node: call, note });
    } else if (utils === 'localToUTC') {
      const note = 'it returns `null` for a value it can’t read';
      report({ slug: UTC, status: 'possible', node: call, note });
    } else if (name === 'sanitizeDataForNewSchema' && !j.ExpressionStatement.check(path.parent?.node)) {
      const note = 'its result now drops the keys the new schema discards; check what reads it';
      report({ slug: SANITIZE, status: 'possible', node: call, note });
    } else if (utils && ENUM_HELPER_NAMES.has(utils)) {
      const note = "it matches options by their encoded value now; check options valued by objects, `null` or `''`";
      report({ slug: ENUM_HELPERS, status: 'possible', node: call, note });
    } else if (utils === 'optionsList' || utils === 'getRenderedOptionSchema') {
      const note = 'it returns `undefined` for options that aren’t constants';
      report({ slug: OPTIONS_LIST, status: 'possible', node: call, note });
    } else if (name === 'retrieveSchema') {
      // A destructured result has no name to read, so its one use is the call, whose parent is the declarator
      const nested = uses().some((use) => {
        const parent = parentOf(use);
        return (
          (isMember(j, parent) && parent.object === use.node && NESTED_KEYS.has(propertyOf(j, parent) ?? '')) ||
          (j.VariableDeclarator.check(parent) &&
            j.ObjectPattern.check(parent.id) &&
            parent.id.properties.some((property) => NESTED_KEYS.has(keyOf(j, property) ?? '')))
        );
      });
      if (nested) {
        const note = 'a nested `$ref` is left unresolved now; retrieve the subschema before reading it';
        report({ slug: NESTED_REFS, status: 'possible', node: call, note });
      }
    } else if (method === 'toPathSchema' && !utils) {
      report({ slug: PATH_SCHEMA, status: 'possible', node: call, note: REMOVED.toPathSchema[1] });
    } else if ((method === 'getFieldNames' || method === 'getUsedFormData') && isMember(j, callee)) {
      if (isRefCurrent(j, unwrap(j, callee.object))) {
        const note = '`FormRef` has no such method; read the data you need from `getFormData()`';
        report({ slug: PATH_SCHEMA, status: 'possible', node: call, note });
      }
    } else if (
      from &&
      (isPackage(from.source, '@rjsf/validator-ajv8') || isPackage(from.source, '@rjsf/validator-ata')) &&
      isLocalizing(j, from, call.arguments)
    ) {
      const note =
        'a property name in `missingProperty`, `property` or `deps` now arrives quoted; strip the quotes before looking it up';
      report({ slug: LOCALIZER, status: 'possible', node: call, note });
    } else if (from && isPackage(from.source, '@rjsf/daisyui') && from.imported === 'useTheme') {
      const note = 'it reads the stored theme outside a `ThemeProvider`, and every provider shares it';
      report({ slug: USE_THEME, status: 'possible', node: call, note });
    }
  });
}

/** Whether a validator factory is given a localizer: ata's `customizeValidator()` second, or `createPrecompiledValidator()`'s third, positional as v6's or in v7's options object */
function isLocalizing(j: JSCodeshift, from: { source: string; imported: string }, args: readonly unknown[]) {
  const isGiven = (node: unknown) =>
    node !== undefined && !j.NullLiteral.check(node) && !(j.Identifier.check(node) && node.name === 'undefined');
  if (from.imported === 'customizeValidator') {
    return isPackage(from.source, '@rjsf/validator-ata') && isGiven(args[1]);
  }
  if (from.imported !== 'createPrecompiledValidator') {
    return false;
  }
  const third = args[2];
  return j.ObjectExpression.check(third)
    ? third.properties.some((property) => keyOf(j, property) === 'localizer' || j.SpreadElement.check(property))
    : isPackage(from.source, '@rjsf/validator-ajv8') && isGiven(third);
}

/** The value of a JSX attribute, or none for one written without a value */
const attributeValue = (j: JSCodeshift, value: unknown) =>
  j.JSXExpressionContainer.check(value) ? value.expression : value;

function shapes({ j, root, file, forms, report }: TransformContext) {
  const { holdsEvent, declaresEvent } = formEvents(j, root, forms);
  // `event.edit` and `const { edit } = event`
  root.find(j.MemberExpression).forEach((path) => {
    if (propertyOf(j, path.node) === 'edit' && holdsEvent(path.get('object') as ASTPath)) {
      report({ slug: EDIT, status: 'flagged', node: path.node, note: 'the change event no longer has `edit`' });
    }
  });
  root.find(j.ObjectPattern).forEach((path) => {
    const edit = path.node.properties.find((property) => keyOf(j, property) === 'edit');
    if (edit && declaresEvent(path)) {
      report({ slug: EDIT, status: 'flagged', node: edit, note: 'the change event no longer has `edit`' });
    }
  });

  const imported = new Set(
    root
      .find(j.ImportDeclaration)
      .filter(({ node }) => String(node.source.value).startsWith('@rjsf/'))
      .find(j.Identifier)
      .nodes()
      .map(({ name }) => name),
  );
  root.find(j.Identifier).forEach((path) => {
    const { node } = path;
    if (!imported.has(node.name) || j(path).closest(j.ImportDeclaration).size() > 0) {
      return;
    }
    const from = importOf(j, path, node.name);
    const parent: unknown = path.parent?.node;
    if (!from) {
      return;
    }
    // `{ [RJSF_REF_CYCLE_KEY]: false }`, `schema[RJSF_REF_CYCLE_KEY] = false`
    if (isPackage(from.source, '@rjsf/utils') && from.imported === 'RJSF_REF_CYCLE_KEY') {
      const written =
        (j.ObjectProperty.check(parent) && parent.computed && parent.key === node) ||
        (isMember(j, parent) &&
          parent.computed &&
          parent.property === node &&
          j.AssignmentExpression.check(path.parent?.parent?.node) &&
          path.parent.parent.node.left === parent);
      if (written) {
        const note = 'v7 no longer reads it to expand a field; set `expandRefCycle` on the field’s `uiSchema`';
        report({ slug: REF_CYCLE, status: 'flagged', node: parent, note });
      }
    }
    // `Templates.BaseInputTemplate` from a theme that renders core's, or the same set reached through `Theme.templates`,
    // `generateTemplates()`, a namespace or a name it is stored in
    const theme = Object.keys(THEME_KEPT).find((name) => isPackage(from.source, name));
    if (!theme || (isMember(j, parent) && parent.property === node && !parent.computed)) {
      return;
    }
    const follow = (at: ASTPath, held: string | undefined) => {
      if (!held) {
        return;
      }
      for (const use of usesOf(j, at)) {
        const next: unknown = use.parent?.node;
        if (Object.hasOwn(THEME_KEPT[theme], held)) {
          themeCopies(j, use, theme, held, report);
        } else if (held === '*' && isMember(j, next) && next.object === use.node) {
          follow(use.parent as ASTPath, propertyOf(j, next));
        } else if (Object.hasOwn(GENERATORS, held) && j.CallExpression.check(next) && next.callee === use.node) {
          follow(use.parent as ASTPath, GENERATORS[held]);
        } else if (held === 'Theme' && isMember(j, next) && next.object === use.node) {
          const key = propertyOf(j, next);
          follow(use.parent as ASTPath, key && Object.hasOwn(THEME_SETS, key) ? THEME_SETS[key] : undefined);
        } else if (
          (held === 'Theme' || held === '*') &&
          j.VariableDeclarator.check(next) &&
          next.init === use.node &&
          j.ObjectPattern.check(next.id)
        ) {
          // `const { templates } = Theme` or `const { Templates } = NS`: follow the reads of each name taken
          for (const [index, property] of next.id.properties.entries()) {
            const key = keyOf(j, property);
            const value: unknown = j.ObjectProperty.check(property) ? property.value : undefined;
            const themeSet = key && Object.hasOwn(THEME_SETS, key) ? THEME_SETS[key] : undefined;
            const set = held === '*' ? key : themeSet;
            if (set && j.Identifier.check(value)) {
              const declared = (use.parent as ASTPath).get('id', 'properties', index, 'value') as ASTPath;
              j(declared.scope?.path as ASTPath)
                .find(j.Identifier, { name: value.name })
                .filter((read) => read.node !== value && bindingOf(j, read, value.name)?.node === value)
                .forEach((read) => follow(read, set));
            }
          }
        }
      }
    };
    follow(path, from.imported);
  });

  root.find(j.JSXOpeningElement).forEach((path) => {
    const { node } = path;
    const tag = node.name;
    const named = j.JSXIdentifier.check(tag) ? importOf(j, path, tag.name) : undefined;
    // `<Core.IconButton>` through `import * as Core from '@rjsf/core'`
    const through =
      j.JSXMemberExpression.check(tag) && j.JSXIdentifier.check(tag.object)
        ? importOf(j, path, tag.object.name)
        : undefined;
    const from =
      through?.imported === '*' && j.JSXMemberExpression.check(tag)
        ? { source: through.source, imported: tag.property.name }
        : named;
    const spreads = node.attributes?.some((item) => j.JSXSpreadAttribute.check(item));
    if (
      from &&
      isPackage(from.source, '@rjsf/core') &&
      // Only the deep path's default: the module's other exports, such as `RemoveButton`, set their own `icon`
      from.imported === 'IconButton'
    ) {
      const icon = attributeOf(node, 'icon');
      const value: unknown = icon && attributeValue(j, icon.value);
      if (j.StringLiteral.check(value) && !ICONS.has(value.value)) {
        const note = `\`${value.value}\` draws no icon; pass the icon as an element`;
        report({ slug: ICON, status: 'flagged', node: icon, note });
      } else if (value && !j.StringLiteral.check(value) && !j.JSXElement.check(value)) {
        const note =
          'only `plus`, `copy`, `arrow-up`, `arrow-down` and `remove` draw an icon; pass any other as an element';
        report({ slug: ICON, status: 'possible', node: icon, note });
      }
    } else if (
      from &&
      isPackage(from.source, '@rjsf/utils') &&
      from.imported === 'DateElement' &&
      !attributeOf(node, 'className') &&
      !spreads
    ) {
      const note = 'it no longer adds `form-control`; pass the `className` your select needs';
      report({ slug: DATE_CLASS, status: 'flagged', node, note });
    }
  });

  root.find(j.ObjectProperty).forEach(({ node }) => {
    const key = keyOf(j, node);
    const value = unwrap(j, node.value);
    if (key === 'constAsDefaults' && j.StringLiteral.check(value) && value.value === 'always') {
      const note = 'an object `const` or constant options in an `allOf` now replace the data, as the field’s own do';
      report({ slug: CONST_ALWAYS, status: 'possible', node, note });
    } else if (key === 'nestedDefaultsPrecedence' && j.StringLiteral.check(value) && value.value === 'ancestorWins') {
      const note = 'a parent’s default now applies only where the property’s type holds it';
      report({ slug: ANCESTOR_WINS, status: 'possible', node, note });
    }
  });

  // `ThemedForm: ComponentType<FormProps<T>> = withTheme(…)`, `ThemedForm.displayName`
  const factories = formFactoryNames(j, root);
  const isThemedForm = (declarator: unknown) =>
    j.VariableDeclarator.check(declarator) && isCallOf(j, declarator.init, factories);
  root.find(j.VariableDeclarator).forEach(({ node }) => {
    const annotation = (node.id as { typeAnnotation?: unknown }).typeAnnotation;
    const isComponentType = () =>
      typeReferences(j, annotation).some(({ typeName }) => {
        const named = j.TSQualifiedName.check(typeName) ? typeName.right : typeName;
        return j.Identifier.check(named) && named.name === 'ComponentType';
      });
    if (isThemedForm(node) && isComponentType()) {
      const note = 'the annotation fixes the form data type; drop it to keep `ThemedForm`’s inference';
      report({ slug: THEMED_FORM, status: 'flagged', node: node.id, note });
    }
  });
  root.find(j.MemberExpression).forEach((path) => {
    const { object } = path.node;
    if (propertyOf(j, path.node) !== 'displayName' || !j.Identifier.check(object)) {
      return;
    }
    const binding = bindingOf(j, path.get('object') as ASTPath, object.name);
    if (binding && isThemedForm(declaratorOf(j, binding)?.node)) {
      const note = 'what `withTheme()` returns is a generic function type, which has no statics';
      report({ slug: THEMED_FORM, status: 'flagged', node: path.node, note });
    }
  });

  // `getTestRegistry().widgets.MyWidget = MyWidget`, `Object.assign(registry.fields, …)`, `delete registry.x`
  /** The keys from a `getTestRegistry()` result to a node, as `['templates']` for `registry.templates`, or none */
  const registryPath = (at: ASTPath, node: unknown, depth = 0): string[] | undefined => {
    const value = unwrap(j, node as never);
    // `getTestRegistry()`, or `T.getTestRegistry()` through `import * as T from '@rjsf/core/testing'`
    if (j.CallExpression.check(value)) {
      const { callee } = value;
      const named = j.Identifier.check(callee) ? importOf(j, at, callee.name) : undefined;
      const namespace =
        isMember(j, callee) && j.Identifier.check(callee.object) ? importOf(j, at, callee.object.name) : undefined;
      const isTestRegistry =
        (named?.imported === 'getTestRegistry' && isPackage(named.source, '@rjsf/core')) ||
        (namespace?.imported === '*' &&
          isPackage(namespace.source, '@rjsf/core') &&
          propertyOf(j, callee) === 'getTestRegistry');
      return isTestRegistry ? [] : undefined;
    }
    if (isMember(j, value)) {
      const key = propertyOf(j, value);
      const keys = key === undefined ? undefined : registryPath(at, value.object, depth);
      return keys && key !== undefined ? [...keys, key] : undefined;
    }
    const name = j.Identifier.check(value) && depth < 4 ? value.name : undefined;
    const binding = name === undefined ? undefined : bindingOf(j, at, name);
    const declarator = binding && declaratorOf(j, binding);
    if (!(name !== undefined && binding && declarator && j.VariableDeclarator.check(declarator.node))) {
      return undefined;
    }
    // `const { widgets } = registry`: the keys from the declarator's value to the name
    const keys: string[] = [];
    for (let below = binding; below.node !== declarator.node.id; below = below.parent as ASTPath) {
      const holder: unknown = below.parent?.node;
      const key = j.ObjectProperty.check(holder) && holder.value === below.node ? keyOf(j, holder) : undefined;
      // `{ widgets = {} }`: the default sits between the name and its property
      const isDefault = j.AssignmentPattern.check(holder) && holder.left === below.node;
      if (key !== undefined) {
        keys.unshift(key);
      } else if (!j.ObjectPattern.check(holder) && !isDefault) {
        return undefined;
      }
    }
    let source: ASTPath = declarator;
    let init: unknown = declarator.node.init;
    const assignments = () =>
      j(binding.scope?.path as ASTPath)
        .find(j.AssignmentExpression, { left: { type: 'Identifier', name } })
        .filter((assignment) => bindingOf(j, assignment.get('left') as ASTPath, name)?.node === binding.node)
        .paths();
    // `let registry; beforeEach(() => { registry = getTestRegistry(); })`: the one value a name declared without one is given
    if (!init) {
      const assigned = assignments();
      if (assigned.length !== 1) {
        return undefined;
      }
      [source] = assigned;
      init = assigned[0].node.right;
    }
    const base = registryPath(source, init, depth + 1);
    // `let registry = getTestRegistry(); registry = { ...registry }`: a name given another value may hold a copy
    const declaration: unknown = declarator.parent?.node;
    if (
      base &&
      declarator.node.init &&
      !(j.VariableDeclaration.check(declaration) && declaration.kind === 'const') &&
      assignments().length > 0
    ) {
      return undefined;
    }
    return base && [...base, ...keys];
  };
  /** The registry and the maps in it that `getTestRegistry()` freezes */
  const FROZEN_PARTS = new Set(['', 'fields', 'templates', 'widgets', 'templates.ButtonTemplates']);
  const isFrozen = (at: ASTPath, node: unknown) => FROZEN_PARTS.has(registryPath(at, node)?.join('.') ?? '-');
  const frozen = (node: unknown) =>
    report({
      slug: FROZEN,
      status: 'flagged',
      node,
      note: 'the registry is frozen; pass your components to `getTestRegistry()` or spread it into a new object',
    });
  // Each check walks the tree and may scan a name's scope per write, so it runs only where the file can reach the call
  const importsTestRegistry = root
    .find(j.ImportDeclaration)
    .some(
      ({ node }) =>
        isPackage(String(node.source.value), '@rjsf/core') &&
        (node.specifiers ?? []).some(
          (specifier) =>
            j.ImportNamespaceSpecifier.check(specifier) ||
            (j.ImportSpecifier.check(specifier) && nameOf(specifier.imported) === 'getTestRegistry') ||
            (j.ImportDefaultSpecifier.check(specifier) &&
              defaultImportName(String(node.source.value)) === 'getTestRegistry'),
        ),
    );
  if (importsTestRegistry) {
    root.find(j.AssignmentExpression).forEach((path) => {
      if (isMember(j, path.node.left) && isFrozen(path, path.node.left.object)) {
        frozen(path.node);
      }
    });
    root.find(j.UnaryExpression, { operator: 'delete' }).forEach((path) => {
      if (isMember(j, path.node.argument) && isFrozen(path, path.node.argument.object)) {
        frozen(path.node);
      }
    });
    root.find(j.CallExpression).forEach((path) => {
      const { callee, arguments: args } = path.node;
      const assigns =
        isMember(j, callee) &&
        j.Identifier.check(callee.object) &&
        callee.object.name === 'Object' &&
        propertyOf(j, callee) === 'assign';
      if (assigns && args.length > 0 && isFrozen(path, args[0])) {
        frozen(path.node);
      }
    });
  }

  // A validator's default export, which is a client module, in a Server Action, a route handler or a server component
  const uses = (directives: unknown, name: string) =>
    Array.isArray(directives) &&
    directives.some((directive: { value?: { value?: unknown } }) => directive.value?.value === name);
  const usesServer = (directives: unknown) => uses(directives, 'use server');
  const program = root.get().node.program as { directives?: unknown };
  const onServer =
    /(^|[/\\])app[/\\](.*[/\\])?(route|page|layout|template|default)\.[cm]?[jt]sx?$/.test(file) &&
    !uses(program.directives, 'use client');
  root.find(j.ImportDefaultSpecifier).forEach((path) => {
    const declaration: unknown = path.parent?.node;
    const source = j.ImportDeclaration.check(declaration) ? String(declaration.source.value) : '';
    if (!/^@rjsf\/validator-(ajv8|ata|cfworker)$/.test(source)) {
      return;
    }
    const name = nameOf(path.node.local) ?? '';
    const inServerFunction = root.find(j.Identifier, { name }).some((use) => {
      const parent: unknown = use.parent?.node;
      if (
        use.node === path.node.local ||
        (isMember(j, parent) && !parent.computed && parent.property === use.node) ||
        (j.ObjectProperty.check(parent) && !parent.computed && parent.key === use.node && parent.value !== use.node) ||
        bindingOf(j, use, name)?.node !== path.node.local
      ) {
        return false;
      }
      // Any function around the use, as a callback inside a Server Action runs on the server too
      for (let at = use.parent as ASTPath | null; at; at = at.parent as ASTPath | null) {
        if (isFunction(j, at.node) && usesServer((at.node as { body?: { directives?: unknown } }).body?.directives)) {
          return true;
        }
      }
      return false;
    });
    if (usesServer(program.directives) || inServerFunction) {
      const note =
        'it is a client module, so its methods throw on the server; make a validator with `customizeValidator()`';
      report({ slug: CLIENT_MODULE, status: 'flagged', node: path.node, note });
    } else if (onServer) {
      const note = 'a route handler or server component runs on the server, where this client module’s methods throw';
      report({ slug: CLIENT_MODULE, status: 'possible', node: path.node, note });
    }
  });

  // `property.content.props.onChange`: v7 types `content`'s props as `schema` and `uiSchema` alone
  root.find(j.MemberExpression).forEach(({ node }) => {
    const props = node.object;
    const content = isMember(j, props) ? props.object : undefined;
    const read = propertyOf(j, node);
    if (propertyOf(j, props) === 'props' && propertyOf(j, content) === 'content' && read && !CONTENT_PROPS.has(read)) {
      const note = `v7 types a property's \`content.props\` as \`schema\` and \`uiSchema\` alone, so \`${read}\` doesn't type-check`;
      report({ slug: PROPERTY_TYPE, status: 'possible', node, note });
    }
  });
}

/** Reports the components a read of a theme's `Templates` or `Widgets`, or a destructure of it, takes that it dropped */
function themeCopies(
  j: JSCodeshift,
  object: ASTPath,
  theme: string,
  group: string,
  report: TransformContext['report'],
) {
  const kept = THEME_KEPT[theme][group];
  const dropped = (name: string | undefined, node: unknown) => {
    if (name !== undefined && !kept(name)) {
      const note = `${theme} no longer has its own \`${name}\`; take core’s from \`registry.${group.toLowerCase()}\``;
      report({ slug: THEME_COPIES, status: 'flagged', node, note });
    }
  };
  const parent: unknown = object.parent?.node;
  if (isMember(j, parent) && parent.object === object.node) {
    dropped(
      propertyOf(j, parent) ?? (j.StringLiteral.check(parent.property) ? parent.property.value : undefined),
      parent,
    );
  } else if (j.VariableDeclarator.check(parent) && parent.init === object.node && j.ObjectPattern.check(parent.id)) {
    for (const property of parent.id.properties) {
      dropped(keyOf(j, property), property);
    }
  }
}

/** The `@rjsf/utils` export a type's name refers to where `path` is */
function utilsType(j: JSCodeshift, path: ASTPath, typeName: unknown) {
  const from = typeImportOf(j, path, typeName);
  return from && isPackage(from.source, '@rjsf/utils') ? from.imported : undefined;
}

function types({ j, root, report }: TransformContext) {
  root.find(j.TSIndexedAccessType).forEach((path) => {
    const { objectType, indexType } = path.node;
    const index = j.TSLiteralType.check(indexType) ? indexType.literal : undefined;
    if (
      j.TSTypeReference.check(objectType) &&
      utilsType(j, path, objectType.typeName) === 'Widget' &&
      j.StringLiteral.check(index) &&
      index.value === 'MergedWidget'
    ) {
      const note = '`Widget` is a slot component with no `MergedWidget`; use `Widget` itself';
      report({ slug: SLOT, status: 'flagged', node: path.node, note });
    }
  });
  root.find(j.TSTypeReference).forEach((path) => {
    const { typeName, typeParameters } = path.node;
    const [first] = typeParameters?.params ?? [];
    if (
      j.Identifier.check(typeName) &&
      typeName.name === 'Omit' &&
      j.TSTypeReference.check(first) &&
      utilsType(j, path, first.typeName) === 'TemplatesType'
    ) {
      const note = '`Omit` checks none of the templates it holds; type the set as `PartialTemplatesType`';
      report({ slug: OMIT_TEMPLATES, status: 'flagged', node: path.node, note });
    }
  });
}

/** A custom validator's `isValid`, which v7 hands `$ref`s and expects to leave the data as it was */
function validators({ j, root, report }: TransformContext) {
  const isValidator = (path: ASTPath, typeName: unknown) => utilsType(j, path, typeName) === 'ValidatorType';
  const isValidatorType = (path: ASTPath, node: unknown) =>
    typeReferences(j, node).some(({ typeName }) => isValidator(path, typeName));
  const check = (member: unknown) => {
    const fn: unknown =
      j.ObjectProperty.check(member) || j.ClassProperty.check(member) ? unwrap(j, member.value as never) : member;
    if (!isFunction(j, fn)) {
      return;
    }
    if (fn.params.length < 3 && !fn.params.some((param) => j.RestElement.check(param))) {
      const note =
        'its schema may be a `{ $ref }` into the root schema now, which it must resolve against `rootSchema`';
      report({ slug: RECEIVES_REFS, status: 'flagged', node: member, note });
    } else {
      const note = 'its schema may be a `{ $ref }` into the root schema now; check that it resolves one';
      report({ slug: RECEIVES_REFS, status: 'possible', node: member, note });
    }
    const note =
      'v7 expects it to leave the data as it was; check that the engine fills in, coerces or removes nothing';
    report({ slug: KEEPS_DATA, status: 'possible', node: member, note });
  };
  const isValidOf = (members: readonly unknown[]) =>
    members.find(
      (member) =>
        // An overload signature comes before the method that implements it
        !j.TSDeclareMethod.check(member) &&
        (keyOf(j, member) === 'isValid' || nameOf((member as { key?: { name?: unknown } }).key) === 'isValid'),
    );
  const classes = [...root.find(j.ClassDeclaration).paths(), ...root.find(j.ClassExpression).paths()];
  for (const path of classes) {
    const implemented = (path.node as { implements?: unknown[] }).implements ?? [];
    const implementsValidator = implemented.some(
      (item) => j.TSExpressionWithTypeArguments.check(item) && isValidator(path, item.expression),
    );
    if (implementsValidator) {
      check(isValidOf(path.node.body.body));
    }
  }
  root.find(j.ObjectExpression).forEach((path) => {
    const parent: unknown = path.parent?.node;
    const typed =
      (j.VariableDeclarator.check(parent) &&
        isValidatorType(path, (parent.id as { typeAnnotation?: unknown }).typeAnnotation)) ||
      ((j.TSSatisfiesExpression.check(parent) || j.TSAsExpression.check(parent)) &&
        isValidatorType(path, parent.typeAnnotation));
    if (typed) {
      check(isValidOf(path.node.properties));
    }
  });
}
