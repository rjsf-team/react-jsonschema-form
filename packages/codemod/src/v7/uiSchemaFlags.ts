import type { ASTNode, ASTPath, ObjectExpression, ObjectProperty } from 'jscodeshift';

import type { ReportEntry } from '../report.ts';
import { createResolve, keyOf, propertiesOf as propertiesOfNode, referencesOf, unwrap } from './ast.ts';
import { importedAs } from './importEdits.ts';
import type { TransformContext } from './types.ts';

const ROOT_FIELD_ID = 'ui-root-field-id-removed';
const EMPTY_TITLE = 'ui-label-false-and-empty-ui-title-change-what-shows';
const UNREGISTERED_WIDGET = 'unregistered-widget-component-takes-theme-default-label';
const REAL_VALUE = 'enum-option-dom-values-use-index-prefix';
const MARKDOWN = 'markdown-needs-markdown-template';
const DEFINITIONS = 'ui-definitions-keyed-by-ref-as-written';
const YEARS_RANGE = 'alt-date-years-range-before-100-uses-default-years';
const LAYOUT_GRID_EMPTY = 'layout-grid-without-layout-or-field-renders-nothing';
const GLOBAL_ONLY = 'ui-global-options-hold-only-global-options';
const CUSTOM_GLOBALS = 'custom-global-options-declare-global-ui-options-keys';
const THEME_GLOBALS = 'theme-global-options-use-theme-types';
const MANTINE_GLOBALS = 'mantine-global-options-no-longer-reach-mantine-props';
const ANTD_TWELFTHS = 'antd-grid-span-counts-twelfths';
const ANTD_OWN_WIDTH = 'antd-grid-column-own-width-drops-span';
const CHAKRA = 'chakra-ui-applies-chakra-option';
const DAISY_MULTIPLE = 'daisyui-file-widget-ignores-multiple-option';
const DAISY_TYPES = 'daisyui-rating-toggle-options-need-their-types';
const MANTINE_CONTROLLED_SLUG = 'mantine-ignores-form-controlled-ui-options';
const MANTINE_COLOR_FORMAT = 'mantine-color-widget-reads-color-format';
const MANTINE_FILES = 'mantine-file-widget-passes-empty-files';
const MUI_CONTROLLED_SLUG = 'mui-ignores-form-controlled-props-in-ui-options-mui';
const MUI_HTML_INPUT = 'mui-html-input-slot-props-override-derived-attributes';
const SHADCN_RANGE = 'shadcn-range-ignores-form-controlled-props';

/** The options RJSF reads from `ui:globalOptions`; every other key there is read per field only */
const GLOBAL_OPTIONS = new Set([
  'addable',
  'copyable',
  'orderable',
  'removable',
  'label',
  'allowClearTextInputs',
  'duplicateKeySuffixSeparator',
  'enableMarkdownInDescription',
  'enableMarkdownInHelp',
  'enableOptionalDataFieldForType',
  'optionValueFormat',
  'deprecatedHandling',
]);
/**
 * The options RJSF reads per field, which `ui:globalOptions` once passed down: `RESERVED_UI_OPTION_NAMES` from
 * `@rjsf/utils` without the global ones
 */
// shortcut: copied from @rjsf/utils, which the codemod doesn't depend on; add a drift test if utils adds names in a minor
const PER_FIELD_OPTIONS = new Set([
  'ArrayFieldDescriptionTemplate',
  'ArrayFieldItemCollapseTemplate',
  'ArrayFieldItemButtonsTemplate',
  'ArrayFieldItemTemplate',
  'ArrayFieldTemplate',
  'ArrayFieldTitleTemplate',
  'BaseInputTemplate',
  'CyclicSchemaExpandTemplate',
  'DescriptionFieldTemplate',
  'ErrorListTemplate',
  'FallbackFieldTemplate',
  'FieldErrorTemplate',
  'FieldHelpTemplate',
  'FieldTemplate',
  'GridTemplate',
  'MarkdownTemplate',
  'MultiSchemaFieldTemplate',
  'ObjectFieldTemplate',
  'OptionalDataControlsTemplate',
  'TitleFieldTemplate',
  'UnsupportedFieldTemplate',
  'WrapIfAdditionalTemplate',
  'field',
  'classNames',
  'style',
  'title',
  'description',
  'placeholder',
  'help',
  'autofocus',
  'autocomplete',
  'autocapitalize',
  'disabled',
  'emptyValue',
  'initialValue',
  'required',
  'enumDisabled',
  'enumNames',
  'enumOrder',
  'optgroups',
  'optionsSchemaSelector',
  'itemLabel',
  'hideError',
  'readonly',
  'order',
  'filePreview',
  'inline',
  'inputType',
  'rows',
  'submitButtonOptions',
  'widget',
  'fieldReplacesAnyOrOneOf',
  'definitions',
  'globalOptions',
  'enumOptions',
  'accept',
  'expandable',
  'showCollapseButton',
  'autoCollapse',
  'format',
  'hideClearButton',
  'hideNowButton',
  'shape',
  'stars',
  'yearsRange',
]);
/** The global options each theme reads, which its own `UiSchema` type declares */
const THEME_GLOBAL_OPTIONS: Record<string, readonly string[]> = {
  antd: ['block'],
  'chakra-ui': ['chakra'],
  daisyui: ['daisy'],
  mantine: ['gridCols', 'gridSpacing', 'gridVerticalSpacing'],
  mui: ['mui'],
};
const MANTINE_CONTROLLED = new Set([
  'id',
  'name',
  'value',
  'defaultValue',
  'readOnly',
  'autoFocus',
  'data',
  'multiple',
  'error',
  'onChange',
  'onBlur',
  'onFocus',
]);
const MUI_CONTROLLED = new Set(['disabled', 'onChange', 'onBlur', 'onFocus', 'value', 'checked']);
const MUI_DERIVED = new Set(['step', 'min', 'max', 'accept']);
const SHADCN_RANGE_CONTROLLED = new Set(['name', 'disabled', 'value', 'defaultValue']);
const DATE_ORDERS = new Set(['DMY', 'MDY', 'YMD']);
/** The strings `toNumericValue()` in `@rjsf/utils` reads as numbers */
const DECIMAL = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)\s*$/;
/** The written `name` of a cell or `field` of a condition that core reads as naming no field */
const NO_NAME = new Set<unknown>(['', null, true, false, undefined]);
/** The bare cells core keeps and warns about as naming no field */
const NAMELESS_CELLS = new Set<unknown>(['', true]);
export const CONDITION = 'ui:condition';
/** The keys of a layout grid's elements and conditions, whose cells are fields */
export const GRID_KEYS = new Set(['ui:row', 'ui:col', 'ui:columns', CONDITION]);
const COLUMN = new Set(['ui:col', 'ui:columns']);
/** The uiSchema keys besides the grid's whose lists hold a field's uiSchemas, never the root */
const LIST_KEYS = new Set(['items', 'children', 'anyOf', 'oneOf']);

type Status = Exclude<ReportEntry['status'], 'fixed'>;

/**
 * Reports the uiSchema keys v7 reads differently and that have no safe rewrite. Which object is a uiSchema isn't
 * traced: an option counts where it is a `ui:` key, a key of a `ui:options` or a key of a `ui:globalOptions`. A check
 * that depends on the field's schema reports `possible`, since the schema isn't read.
 */
export function flagUiSchema({ j, root, file, theme, report }: TransformContext) {
  /** Set while a `render` cell's keys are checked, which reach a field only where its `name` is a schema field */
  let renderCell = false;
  /** Set while a named grid cell's keys are checked, where a `$lookup=` string is resolved */
  let inCell = false;
  const at = (status: Status, slug: string, node: unknown, note: string, warns = false) =>
    renderCell
      ? report({ slug, status: 'possible', node, note: `${note}, where the cell’s \`name\` is a schema field`, warns })
      : report({ slug, status, node, note, warns });
  /** A check of one theme's, which runs under it, and as a lead where the theme isn't known */
  const under = (name: string, status: Status, slug: string, node: unknown, note: string, warns = false) => {
    if (theme === name) {
      at(status, slug, node, note, warns);
    } else if (theme === null) {
      at('possible', slug, node, `under \`@rjsf/${name}\`, ${note}`, warns);
    }
  };
  const literal = (node: ASTNode) => {
    const value = unwrap(j, node);
    if (j.StringLiteral.check(value) || j.NumericLiteral.check(value) || j.BooleanLiteral.check(value)) {
      return { value: value.value };
    }
    if (j.TemplateLiteral.check(value) && value.expressions.length === 0) {
      return { value: value.quasis[0].value.cooked };
    }
    if (j.NullLiteral.check(value)) {
      return { value: null };
    }
    if (j.Identifier.check(value) && value.name === 'undefined') {
      return { value: undefined };
    }
    if (j.UnaryExpression.check(value) && value.operator === '-' && j.NumericLiteral.check(value.argument)) {
      return { value: -value.argument.value };
    }
    return undefined;
  };
  const propertiesOf = (object: ObjectExpression) => propertiesOfNode(j, object);
  /** The last property under a key, which is the one JS keeps */
  const lastProperty = (object: ObjectExpression, key: string) =>
    propertiesOf(object).findLast((entry) => entry.key === key)?.property;
  /** Whether a value is written as one core reads as naming no field; one it can't read may name one */
  const isNoName = (node: ASTNode) => {
    const read = literal(node);
    return read !== undefined && NO_NAME.has(read.value);
  };
  /** Whether an object's `name` or `field` is missing or one core reads as naming no field */
  const namesNoField = (object: ObjectExpression, key: string) => {
    const named = lastProperty(object, key);
    return !named || (j.ObjectProperty.check(named) && isNoName(named.value));
  };
  // The guide's own fix, which a second run finds in place; looked up only for a file with a markdown option
  let importsMarkdownTemplate: boolean | undefined;
  const hasUnread = (object: ObjectExpression) => propertiesOf(object).some(({ key }) => key === undefined);
  /** What holds a value, past an `as`, a `satisfies`, parentheses, or a `?:` or `&&` it may be the result of */
  const holderOfValue = (path: ASTPath) => {
    let holder = path.parent as ASTPath | null | undefined;
    while (
      holder &&
      (holder.node !== unwrap(j, holder.node) ||
        j.ConditionalExpression.check(holder.node) ||
        j.LogicalExpression.check(holder.node))
    ) {
      holder = holder.parent as ASTPath | null | undefined;
    }
    return holder ?? undefined;
  };
  /** What holds the object a property path sits in */
  const outerOf = (path: ASTPath) => (path.parent ? holderOfValue(path.parent as ASTPath) : undefined);
  /** The property whose value is the object a property path sits in */
  const holderOf = (path: ASTPath): ASTPath | undefined => {
    const holder = outerOf(path);
    return holder && j.ObjectProperty.check(holder.node) ? holder : undefined;
  };
  /** The key of the property whose value is the object a property path sits in */
  const containerOf = (path: ASTPath) => {
    const holder = holderOf(path);
    return holder && keyOf(j, holder.node);
  };
  /** Whether the object a property path sits in may be the Form's root uiSchema, the only one v7 reads `ui:rootFieldId`
   * and `ui:globalOptions` from: not one under a field's key, nor a grid cell, a tuple's `items` entry or an
   * `anyOf`/`oneOf` option's uiSchema in a list
   */
  const mayBeRoot = (path: ASTPath) => mayHoldRoot(outerOf(path));
  const mayHoldRoot = (holder: ASTPath | undefined, depth = 0, inList = false): boolean => {
    const outer = holder?.node;
    if (j.ObjectProperty.check(outer)) {
      return keyOf(j, outer) === 'uiSchema';
    }
    // An object in a variable is a root only where it is used as one, or exported to be
    if (
      holder &&
      j.VariableDeclarator.check(outer) &&
      j.Identifier.check(outer.id) &&
      !j.ExportNamedDeclaration.check(holder.parent?.parent?.node) &&
      depth < 4
    ) {
      // A key, a label, another declaration's name, a type or a bodiless signature's parameter that shares the name
      // reads no value
      const declaresOnly = [j.TSType, j.TSInterfaceBody, j.TSDeclareFunction, j.TSDeclareMethod, j.TSIndexSignature];
      // A member read gives one of the object's values, never the object; only a list's, as `steps[i]`, may be the root
      const readsMember = (ref: ASTPath) => {
        const read = holderOfValue(ref)?.node;
        return (
          (j.MemberExpression.check(read) || j.OptionalMemberExpression.check(read)) &&
          unwrap(j, read.object) === ref.node
        );
      };
      return referencesOf(j, holder.get('id') as ASTPath, true)
        .filter(
          (ref) =>
            !['key', 'id', 'label'].includes(ref.name) &&
            declaresOnly.every((type) => j(ref).closest(type).size() === 0) &&
            (inList || !readsMember(ref)),
        )
        .some((ref) => mayHoldRoot(holderOfValue(ref), depth + 1, inList));
    }
    // An object spread into another is held where that one is
    if (holder && j.SpreadElement.check(outer)) {
      const into = holderOfValue(holder);
      return mayHoldRoot(into && j.ObjectExpression.check(into.node) ? holderOfValue(into) : into, depth + 1);
    }
    // An object in a list, written there or placed by a variable, is a cell, an `items` entry or an option's uiSchema
    // only where the list is held under their keys
    if (holder && j.ArrayExpression.check(outer)) {
      const list = holderOfValue(holder);
      const key = j.ObjectProperty.check(list?.node) ? keyOf(j, list.node) : undefined;
      return key === undefined ? mayHoldRoot(list, depth + 1, true) : !(LIST_KEYS.has(key) || GRID_KEYS.has(key));
    }
    return true;
  };

  const yearsRangeReachesOut = (node: ASTNode) => {
    const value = unwrap(j, node);
    // A numeric string counts as its number and a fraction rounds down, as `normalizeYearsRange()` reads them
    const years = j.ArrayExpression.check(value)
      ? value.elements.slice(0, 2).map((element) => {
          const year = element ? literal(element)?.value : undefined;
          const numeric = typeof year === 'string' && DECIMAL.test(year) ? Number(year) : year;
          return typeof numeric === 'number' ? Math.floor(numeric) : Number.NaN;
        })
      : [];
    if (years.length !== 2 || !years.every(Number.isFinite)) {
      return false;
    }
    const [start, stop] = years;
    // Both at or below 0 count back from the current year
    const relative = start <= 0 && stop <= 0;
    const first = relative ? new Date().getFullYear() + Math.min(start, stop) : Math.min(start, stop);
    return first < 100 || (!relative && Math.max(start, stop) > 9999);
  };

  const resolve = createResolve(j, root);
  const checked = new Set<unknown>();
  /** A grid's cells; one with no field to render, no `render` and no grid of its own renders nothing */
  const cells = (node: ASTNode) => {
    const list = resolve(node);
    // A cell, or the list it is in, built in a variable may be placed more than once, and is checked once
    const unchecked = [
      ...new Set((j.ArrayExpression.check(list) ? list.elements : []).map((element) => element && resolve(element))),
    ].filter((cell): cell is ASTNode => Boolean(cell) && !checked.has(cell));
    for (const cell of unchecked) {
      checked.add(cell);
      if (j.ObjectExpression.check(cell)) {
        // Core skips a `render` written as a falsy value
        const renders = propertiesOf(cell).some(({ key, property }) => {
          const read = j.ObjectProperty.check(property) ? literal(property.value) : undefined;
          return key === 'render' && !(read && !read.value);
        });
        const rendersSomething = renders || propertiesOf(cell).some(({ key }) => GRID_KEYS.has(key ?? ''));
        if (!hasUnread(cell) && !rendersSomething && namesNoField(cell, 'name')) {
          at('flagged', LAYOUT_GRID_EMPTY, cell, 'a cell with no `name` or `render` renders nothing', true);
        }
        // A named cell's other keys are its field's `ui:options`; beside `render`, only where `name` is a schema field
        const properties = propertiesOf(cell);
        const isGrid = properties.some(({ key }) => GRID_KEYS.has(key ?? ''));
        if (!isGrid && !namesNoField(cell, 'name')) {
          inCell = true;
          renderCell = renders;
          for (const { property, key } of properties) {
            if (key && key !== 'name' && key !== 'render' && j.ObjectProperty.check(property)) {
              anyOption(key, property);
              fieldOption(key, property);
            }
          }
          inCell = false;
          renderCell = false;
        }
        // A bare `null` is the cell a layout leaves empty on purpose, and core drops a bare `false` or `undefined` unread
      } else if (NAMELESS_CELLS.has(literal(cell)?.value)) {
        at('flagged', LAYOUT_GRID_EMPTY, cell, 'a cell that names no field renders nothing', true);
      }
    }
  };

  const antdSpan = (element: ObjectExpression) => {
    const span = lastProperty(element, 'span');
    if (!span) {
      return;
    }
    const style = lastProperty(element, 'style');
    const styleValue = j.ObjectProperty.check(style) ? unwrap(j, style.value) : undefined;
    const ownWidth =
      propertiesOf(element).some(({ key }) => key === 'flex') ||
      (j.ObjectExpression.check(styleValue) &&
        propertiesOf(styleValue).some(({ key }) => key === 'flex' || key === 'flexBasis' || key === 'width'));
    const read = j.ObjectProperty.check(span) ? literal(span.value)?.value : undefined;
    // The run-time warning names only a `span` over 12, the one surely written for antd's 24 columns
    const over = typeof read === 'number' ? read > 12 : undefined;
    if (ownWidth) {
      under('antd', 'flagged', ANTD_OWN_WIDTH, span, 'a column with a width of its own ignores its `span`', true);
    } else if (over) {
      under(
        'antd',
        'flagged',
        ANTD_TWELFTHS,
        span,
        'a `span` now counts twelfths of a row, so halve this one written for antd’s 24 columns',
        true,
      );
    } else {
      const unknown =
        over === undefined ? '; the run-time warning names one over 12' : ', which the run-time warning can’t tell';
      const note = `a \`span\` now counts twelfths of a row; halve one written for antd’s 24 columns. This can’t tell a migrated \`span\` of 12 or under from one that isn’t${unknown}`;
      under('antd', 'flagged', ANTD_TWELFTHS, span, note, over === undefined);
    }
  };

  const muiProps = (value: ASTNode) => {
    j(value)
      .find(j.ObjectProperty)
      .forEach((path) => {
        const key = keyOf(j, path.node);
        const container = containerOf(path);
        if (key && MUI_CONTROLLED.has(key)) {
          under(
            'mui',
            'flagged',
            MUI_CONTROLLED_SLUG,
            path.node,
            `the form controls \`${key}\`; check that this one still takes effect`,
          );
        } else if (key === 'inputProps' && container === 'input') {
          under('mui', 'flagged', MUI_CONTROLLED_SLUG, path.node, 'the `input` slot’s `inputProps` is ignored');
        } else if (key && MUI_DERIVED.has(key) && container === 'htmlInput') {
          const note = `this \`${key}\` now wins over the one derived from the schema`;
          under('mui', 'possible', MUI_HTML_INPUT, path.node, note);
        }
      });
  };

  /** Whether a widget is given by name or not at all: a string however written, `null` or `undefined` */
  const namesWidget = (node: ASTNode): boolean => {
    const value = unwrap(j, node);
    if (j.ConditionalExpression.check(value)) {
      return namesWidget(value.consequent) && namesWidget(value.alternate);
    }
    const read = literal(value);
    const text = j.TemplateLiteral.check(value) ? value.quasis[0].value.cooked : read?.value;
    // A grid cell's `$lookup=` string becomes what the form context's `lookupMap` holds, which may be a component
    if (inCell && typeof text === 'string' && text.startsWith('$lookup=')) {
      return false;
    }
    return read ? read.value == null || typeof read.value === 'string' : j.TemplateLiteral.check(value);
  };
  /** An option set on a field, by a `ui:` key or in `ui:options` */
  const fieldOption = (option: string, property: ObjectProperty, onRoot = false) => {
    const { value } = property;
    const written = literal(value)?.value;
    switch (option) {
      case 'rootFieldId':
        // Only the Form reads it, from the root uiSchema's `ui:rootFieldId`
        at(
          'flagged',
          ROOT_FIELD_ID,
          property,
          'v7 ignores it; pass the Form’s `idPrefix` instead',
          keyOf(j, property) === 'ui:rootFieldId' && onRoot,
        );
        break;
      case 'title':
      case 'description':
        if (written === '') {
          const note = `on an object, an empty \`${option}\` no longer hides the schema’s; \`ui:label: false\` hides both`;
          at('possible', EMPTY_TITLE, property, note);
        }
        break;
      case 'label':
        if (written === false) {
          under('antd', 'possible', EMPTY_TITLE, property, 'it now hides the description too');
        }
        break;
      case 'widget':
        if (!namesWidget(value)) {
          const note = 'a component not in the Form’s `widgets` now takes the theme’s default label placement';
          at('possible', UNREGISTERED_WIDGET, property, note);
        }
        break;
      case 'yearsRange':
        if (yearsRangeReachesOut(value)) {
          at('possible', YEARS_RANGE, property, 'a range reaching before 100 or after 9999 shows the default years');
        }
        break;
      case 'chakra':
        under('chakra-ui', 'flagged', CHAKRA, property, 'the widgets now apply it');
        break;
      case 'multiple':
        if (written === true) {
          under(
            'daisyui',
            'possible',
            DAISY_MULTIPLE,
            property,
            'a string file field holds one file; an array of files takes several',
          );
        }
        break;
      case 'size':
      case 'color':
        if (typeof written === 'number' || typeof written === 'boolean') {
          under(
            'daisyui',
            'possible',
            DAISY_TYPES,
            property,
            `a rating or toggle reads \`${option}\` only as a string`,
          );
        }
        break;
      case 'colorGradient':
        // v6 drew the gradient for any truthy value, so only a truthy one that isn't `true` changes
        if (written && written !== true) {
          under('daisyui', 'possible', DAISY_TYPES, property, 'a rating reads `colorGradient` only as `true`');
        }
        break;
      case 'format':
        if (typeof written === 'string' && !DATE_ORDERS.has(written)) {
          under(
            'mantine',
            'possible',
            MANTINE_COLOR_FORMAT,
            property,
            'a color field reads its format from `colorFormat` instead',
          );
        }
        break;
      case 'valueComponent':
        under('mantine', 'possible', MANTINE_FILES, property, 'a file field hands it empty files for those it holds');
        break;
      case 'props': {
        const props = unwrap(j, value);
        for (const { property: prop, key } of j.ObjectExpression.check(props) ? propertiesOf(props) : []) {
          if (key && SHADCN_RANGE_CONTROLLED.has(key)) {
            under('shadcn', 'possible', SHADCN_RANGE, prop, `a range field sets \`${key}\` itself`);
          }
        }
        break;
      }
      default:
        break;
    }
    if (MANTINE_CONTROLLED.has(option)) {
      under(
        'mantine',
        'flagged',
        MANTINE_CONTROLLED_SLUG,
        property,
        `the form sets \`${option}\`, which wins over this one`,
      );
    }
  };

  /** An option set on every field, in the root's `ui:globalOptions`; v7 reads, and warns about, only the root's */
  const globalOption = (option: string, property: ObjectProperty, onRoot: boolean) => {
    if (GLOBAL_OPTIONS.has(option)) {
      return;
    }
    const owner = Object.keys(THEME_GLOBAL_OPTIONS).find((name) => THEME_GLOBAL_OPTIONS[name].includes(option));
    if (owner && (theme === owner || theme === null)) {
      // The guide's own fix, which a second run finds in place
      // A file that isn't TypeScript has no type to change
      if (/\.[cm]?tsx?$/.test(file) && !importedAs(j, root, `@rjsf/${owner}`, 'UiSchema')) {
        under(
          owner,
          'flagged',
          THEME_GLOBALS,
          property,
          'type the uiSchema with the theme’s `UiSchema`, which declares it',
        );
      }
    } else if (option === 'definitions' || option === 'globalOptions') {
      at('flagged', GLOBAL_ONLY, property, `only the root uiSchema’s \`ui:${option}\` sets it`, onRoot);
    } else if (PER_FIELD_OPTIONS.has(option)) {
      at('flagged', GLOBAL_ONLY, property, `RJSF reads \`${option}\` per field only; set it on each field`, onRoot);
    } else if (theme === 'mantine') {
      const note = `a global option no longer reaches the Mantine components as a prop; a key your own components read needs the Form’s \`globalUiOptionsKeys\` (${CUSTOM_GLOBALS})`;
      // A key may be one your own components read, which a Form in another file may already declare
      at('possible', MANTINE_GLOBALS, property, note);
    } else {
      const mantine =
        theme === null
          ? `; under \`@rjsf/mantine\`, a Mantine prop here no longer reaches its components (${MANTINE_GLOBALS})`
          : '';
      const note = `RJSF doesn’t read \`${option}\` globally; a key your own components read needs the Form’s \`globalUiOptionsKeys\` (${CUSTOM_GLOBALS})${mantine}`;
      // The guide's fix declares the key on the Form, which is usually in another file
      at('possible', GLOBAL_ONLY, property, note);
    }
  };

  /** An option set on a field or every field */
  const anyOption = (option: string, property: ObjectProperty) => {
    const read = literal(property.value);
    const written = read?.value;
    if (option === 'optionValueFormat' && written === 'realValue') {
      const note = "options whose values are objects, `null`, `''` or alike as strings now render by index";
      at('possible', REAL_VALUE, property, note);
    } else if (
      (option === 'enableMarkdownInDescription' || option === 'enableMarkdownInHelp') &&
      (!read || written) &&
      !(importsMarkdownTemplate ??=
        root.find(j.ImportDeclaration, { source: { value: '@rjsf/core/markdown' } }).size() > 0)
    ) {
      const note = 'markdown renders only with a `MarkdownTemplate` in the Form’s `templates`';
      // The guide's fix registers the template on the Form, which is usually in another file
      at('possible', MARKDOWN, property, note);
    } else if (option === 'mui') {
      muiProps(property.value);
    }
  };

  /** A `LayoutGridField` reads its layout through `getUiOptions()`, so as `ui:layoutGrid` or in `ui:options` */
  const layoutGrid = (uiSchema: ObjectExpression, field: ObjectProperty) => {
    const options = lastProperty(uiSchema, 'ui:options');
    const optionsValue = j.ObjectProperty.check(options) ? unwrap(j, options.value) : undefined;
    const readable = j.ObjectExpression.check(optionsValue) && !hasUnread(optionsValue);
    if (hasUnread(uiSchema) || (options && !readable)) {
      return;
    }
    // `getUiOptions()` reads the keys in order and the last layout wins; a key written twice keeps its first place and
    // its last value, as JS does
    const order = [...new Set(propertiesOf(uiSchema).map(({ key }) => key))];
    const written = order.map((key) => {
      if (key === 'ui:layoutGrid') {
        return lastProperty(uiSchema, key);
      }
      return key === 'ui:options' && readable ? lastProperty(optionsValue, 'layoutGrid') : undefined;
    });
    const last = written.findLast((property) => property !== undefined);
    const layout = j.ObjectProperty.check(last) ? resolve(last.value) : undefined;
    if (layout === undefined || j.ArrayExpression.check(layout) || literal(layout)) {
      at(
        'flagged',
        LAYOUT_GRID_EMPTY,
        field,
        'a `LayoutGridField` with no `ui:layoutGrid` object renders nothing',
        true,
      );
    }
  };

  root.find(j.ObjectProperty).forEach((path) => {
    const { node } = path;
    const key = keyOf(j, node);
    const owner: unknown = path.parent?.node;
    if (!key || !j.ObjectExpression.check(owner)) {
      return;
    }
    const container = containerOf(path);
    if (container === 'ui:globalOptions') {
      anyOption(key, node);
      globalOption(key, node, mayBeRoot(holderOf(path) as ASTPath));
      // The two field checks a global option reaches every field with
      if (key === 'chakra' || key === 'label') {
        fieldOption(key, node);
      }
      return;
    }
    if (container === 'ui:definitions' && !key.startsWith('#')) {
      at('possible', DEFINITIONS, node, 'an entry is keyed by the `$ref` as the schema writes it');
      return;
    }
    if (container === 'ui:options' || key.startsWith('ui:')) {
      const option = container === 'ui:options' ? key : key.slice('ui:'.length);
      anyOption(option, node);
      // Traced only for the one key it decides, since tracing a variable's uses walks the whole file
      fieldOption(option, node, key === 'ui:rootFieldId' && mayBeRoot(path));
    }
    // `ui:field` on the uiSchema, or `field` in its `ui:options`, which the move makes one where no `ui:field` is beside
    // it; v7 reads only `ui:field`, and of a key written twice JS keeps the last
    const holder = key === 'field' && container === 'ui:options' ? holderOf(path) : undefined;
    const fieldOwner: unknown = key === 'ui:field' ? owner : holder?.parent?.node;
    if (
      j.ObjectExpression.check(fieldOwner) &&
      lastProperty(owner, key) === node &&
      (!holder || lastProperty(fieldOwner, 'ui:options') === holder.node) &&
      (key === 'ui:field' || !lastProperty(fieldOwner, 'ui:field')) &&
      literal(node.value)?.value === 'LayoutGridField'
    ) {
      layoutGrid(fieldOwner, node);
    } else if (GRID_KEYS.has(key)) {
      // An element built in a variable is followed as a cell is, and checked once
      const element = resolve(node.value);
      cells(element);
      if (j.ObjectExpression.check(element) && !checked.has(element)) {
        checked.add(element);
        const children = lastProperty(element, 'children');
        if (j.ObjectProperty.check(children)) {
          cells(children.value);
        }
        if (COLUMN.has(key)) {
          antdSpan(element);
        }
        if (key === CONDITION && !hasUnread(element) && namesNoField(element, 'field')) {
          at('flagged', LAYOUT_GRID_EMPTY, node, 'a condition with no `field` is never met', true);
        }
      }
    }
  });
}
