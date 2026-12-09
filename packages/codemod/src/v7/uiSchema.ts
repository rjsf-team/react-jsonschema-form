import type { ASTNode, ASTPath, ObjectExpression, ObjectProperty } from 'jscodeshift';

import { bindingOf, isCallOf, keyOf, nameOf } from './ast.ts';
import { rangeOf } from './edits.ts';
import { importedAs } from './importEdits.ts';
import type { Transform } from './types.ts';

const MOVE_OUT = 'ui-options-field-and-reserved-keys-move-out';
const TYPED = 'typed-ui-options-rejects-field-keys';
const OWN_LABEL = 'custom-field-draws-own-label-and-description';
const GUTTER = 'mantine-grid-gutter-is-gap';
const SPAN = 'layout-grid-column-width-is-span';
const ITEMS = 'items-ui-schema-function-item-can-be-undefined';

/** The keys v7 ignores in `ui:options`, which apply as `ui:` keys of the same object */
const MOVED = new Set(['field', 'fieldReplacesAnyOrOneOf']);
/** The keys v7 ignores in `ui:options`, which apply only as `ui:` keys of the root uiSchema */
const ROOT_ONLY = new Set(['definitions', 'globalOptions']);
const GRID = new Set(['ui:row', 'ui:col', 'ui:columns']);
const CONDITION = 'ui:condition';
const SHARED = 'the variable it is in is used outside the layout grid too, which the rewrite would change as well';

/**
 * Rewrites the uiSchema keys whose meaning v7 changed in object literals, in a file that imports from `@rjsf`. Which
 * object is a uiSchema isn't traced: a `'ui:options'` or a layout grid's `'ui:row'` key is what tells one. The layout
 * grid's keys depend on the theme, so they are flagged where the theme isn't known. An `items` function whose item is
 * annotated without `undefined` is flagged, as RJSF passes it `undefined`.
 */
export const uiSchema: Transform = {
  name: 'ui-schema',
  guideFixtures: [
    'ui-options-field-and-reserved-keys-move-out',
    'mantine-grid-gutter-is-gap',
    'layout-grid-column-width-is-span',
  ],
  run({ j, root, edits, quoted, importsRjsf, theme, report }) {
    if (!importsRjsf) {
      return;
    }
    const getUiOptions = importedAs(j, root, '@rjsf/utils', 'getUiOptions');
    const getUiOptionsCalls = new Set(getUiOptions ? [getUiOptions] : []);
    const flag = (slug: string, node: unknown, note: string) => report({ slug, status: 'flagged', node, note });
    /** A key written in the style of the one it replaces, quoted where that was */
    const keyLike = (property: ObjectProperty, name: string) =>
      j.StringLiteral.check(property.key) ? quoted(name) : name;
    const propertiesOf = (object: ObjectExpression) =>
      object.properties.map((property) => ({ property, key: keyOf(j, property) }));
    /** A spread or a computed key, whose key can't be read; `''` is a key */
    const isUnread = (property: unknown) => keyOf(j, property) === undefined;
    /** Whether an object is a layout grid node, whose other keys no field reads as its uiSchema */
    const holdsGridKey = (object: ObjectExpression) =>
      propertiesOf(object).some(({ key }) => key && (GRID.has(key) || key === CONDITION));
    /** A value without the type assertions around it */
    const unwrap = (node: ASTNode) => {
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
    };
    /** Whether a parameter is annotated with a type that leaves out `undefined`, as `(item: Row)` is */
    const leavesOutUndefined = (param: unknown) => {
      if (!(j.Identifier.check(param) || j.ObjectPattern.check(param) || j.ArrayPattern.check(param))) {
        return false;
      }
      const { optional, typeAnnotation } = param as { optional?: boolean; typeAnnotation?: unknown };
      const type = j.TSTypeAnnotation.check(typeAnnotation) ? typeAnnotation.typeAnnotation : undefined;
      return !optional && type !== undefined && !takesUndefined(type);
    };
    /** The type aliases declared in the file, by name; one imported or declared as an interface can't be read */
    const aliases = new Map(
      root
        .find(j.TSTypeAliasDeclaration)
        .nodes()
        .map((alias) => [alias.id.name, alias]),
    );
    /**
     * Whether a type holds `undefined`, through parentheses, unions and the file's aliases, a generic one's parameters
     * standing for whether the arguments given for them do; `seen` stops `type A = B; type B = A`
     */
    const takesUndefined = (type: unknown, seen = new Set<string>(), given = new Map<string, boolean>()): boolean => {
      if (j.TSParenthesizedType.check(type)) {
        return takesUndefined(type.typeAnnotation, seen, given);
      }
      if (j.TSUnionType.check(type)) {
        return type.types.some((member) => takesUndefined(member, seen, given));
      }
      const name = j.TSTypeReference.check(type) && j.Identifier.check(type.typeName) ? type.typeName.name : undefined;
      if (name !== undefined && given.has(name)) {
        return given.get(name) === true;
      }
      if (j.TSTypeReference.check(type) && name !== undefined && !seen.has(name)) {
        const alias = aliases.get(name);
        const args = type.typeParameters?.params ?? [];
        const params = new Map(
          (alias?.typeParameters?.params ?? []).map((param, index) => [
            nameOf(param) ?? '',
            takesUndefined(args[index] ?? param.default, seen, given),
          ]),
        );
        return takesUndefined(alias?.typeAnnotation, new Set([...seen, name]), params);
      }
      return (
        j.TSUndefinedKeyword.check(type) ||
        j.TSVoidKeyword.check(type) ||
        j.TSAnyKeyword.check(type) ||
        j.TSUnknownKeyword.check(type)
      );
    };

    /** Whether a node's text holds a comment outside the given nodes inside it, which are kept */
    const commentOutside = (node: unknown, kept: readonly unknown[]) => {
      const offsets = [rangeOf(node)[0], ...kept.flatMap((inner) => rangeOf(inner)), rangeOf(node)[1]];
      return offsets.some(
        (start, index) => index % 2 === 0 && /\/[/*]/.test(edits.text({ start, end: offsets[index + 1] })),
      );
    };
    /** The text `removeItems` may take or strand with a property: from the end of the line before it to the next one */
    const spanOf = (object: ObjectExpression, property: unknown) => {
      const { properties } = object;
      const at = properties.indexOf(property as ObjectExpression['properties'][number]);
      const [open, close] = rangeOf(object);
      const previous = at > 0 ? rangeOf(properties[at - 1])[1] : open + 1;
      const newline = edits.text({ start: previous, end: rangeOf(property)[0] }).search(/[\r\n]/);
      return {
        start: newline < 0 ? previous : previous + newline,
        end: at + 1 < properties.length ? rangeOf(properties[at + 1])[0] : close - 1,
      };
    };

    const moveOut = (
      owner: ObjectExpression,
      options: ObjectProperty,
      value: ObjectExpression,
      inGrid: boolean,
      mayBeCell: boolean,
    ) => {
      const properties = propertiesOf(value);
      for (const { property, key } of properties) {
        if (key && ROOT_ONLY.has(key)) {
          flag(MOVE_OUT, property, `\`${key}\` applies only as \`ui:${key}\` on the root uiSchema`);
        }
      }
      const moved = properties.filter(({ key }) => key && MOVED.has(key));
      if (moved.length === 0) {
        return;
      }
      if (inGrid) {
        const note = 'a layout grid cell or element doesn’t read `ui:field`; set it in the field’s own uiSchema';
        flag(MOVE_OUT, options, note);
        return;
      }
      if (mayBeCell) {
        const note =
          'its `name` may make it a layout grid cell, which doesn’t read `ui:field`; otherwise move these to `ui:` keys beside it';
        report({ slug: MOVE_OUT, status: 'possible', node: options, note });
        return;
      }
      const twice = moved.find(({ key }, index) => moved.findIndex((other) => other.key === key) !== index);
      if (twice) {
        flag(MOVE_OUT, options, `\`${twice.key}\` is set twice in it, and only the last one counts`);
        return;
      }
      const ownerKeys = new Set(propertiesOf(owner).map(({ key }) => key));
      const taken = moved.find(({ key }) => ownerKeys.has(`ui:${key}`));
      if (taken) {
        flag(MOVE_OUT, options, `\`ui:${taken.key}\` is set beside it, so one of the two has to go`);
        return;
      }
      if (owner.properties.some((property) => property !== options && keyOf(j, property) === 'ui:options')) {
        flag(MOVE_OUT, options, '`ui:options` is set twice here, and only the last one counts');
        return;
      }
      if (value.properties.some(isUnread)) {
        flag(MOVE_OUT, options, 'a spread or computed key in it may hold a key that has to move too');
        return;
      }
      // One after `ui:options` may replace it along with what it held, but not the `ui:` keys the move writes
      const at = owner.properties.indexOf(options);
      if (owner.properties.slice(at + 1).some(isUnread)) {
        flag(MOVE_OUT, options, 'a spread or computed key after it may hold a `ui:options` or a key the move writes');
        return;
      }
      const whole = moved.length === properties.length;
      // One before it may hold a `ui:options` that ours overrides, so a whole move leaves ours empty in place
      const keepsEmpty = whole && owner.properties.slice(0, at).some(isUnread);
      if (moved.some(({ property }) => !j.ObjectProperty.check(property))) {
        flag(MOVE_OUT, options, 'a method has no value to move');
        return;
      }
      const values = moved.map(({ property }) => (property as ObjectProperty).value);
      // Its own rewrites would land inside the text the move copies or removes
      const holdsUiKey = ({ node }: { node: ObjectProperty }) => keyOf(j, node)?.startsWith('ui:');
      if (values.some((moving) => j(moving).find(j.ObjectProperty).paths().some(holdsUiKey))) {
        flag(MOVE_OUT, options, 'it holds a uiSchema of its own, which this rewrite would overlap');
        return;
      }
      // Only the moved values are copied; a whole move replaces `ui:options`, a partial one removes the moved properties
      if (
        whole
          ? commentOutside(options, values)
          : moved.some(({ property }, index) => commentOutside(spanOf(value, property), [values[index]]))
      ) {
        flag(MOVE_OUT, options, 'a comment in it would be lost');
        return;
      }
      const siblings = moved.map(({ key }, index) => `${quoted(`ui:${key}`)}: ${edits.text(values[index])}`);
      if (keepsEmpty) {
        edits.replace(value, '{}');
        edits.insertSiblingAfter(options, siblings, ',');
      } else if (whole) {
        edits.replace(options, siblings[0]);
        if (siblings.length > 1) {
          edits.insertSiblingAfter(options, siblings.slice(1), ',');
        }
      } else {
        edits.removeItems(value.properties, new Set(moved.map(({ property }) => property)));
        edits.insertSiblingAfter(options, siblings, ',');
      }
      report({ slug: MOVE_OUT, status: 'fixed', node: options });
      if (moved.some(({ key }) => key === 'field')) {
        flag(
          OWN_LABEL,
          options,
          'a field named by `ui:field` draws its own label and description, which the template drew for one named by `ui:options.field`',
        );
      }
    };

    const gutter = (element: ObjectExpression, shared: boolean) => {
      const properties = propertiesOf(element);
      const found = properties.findLast(({ key }) => key === 'gutter');
      if (!found || (theme !== 'mantine' && theme !== null)) {
        return;
      }
      const { property } = found;
      if (theme === null) {
        flag(GUTTER, property, 'the theme isn’t known; under `@rjsf/mantine` this is `gap`');
        return;
      }
      if (properties.some(({ key }) => key === 'gap')) {
        flag(GUTTER, property, '`gap` is set beside it, and wins');
        return;
      }
      if (properties.filter(({ key }) => key === 'gutter').length > 1) {
        flag(GUTTER, property, '`gutter` is set twice here, and only the last one counts');
        return;
      }
      if (element.properties.some(isUnread)) {
        flag(
          GUTTER,
          property,
          'a spread or computed key in it may hold a `gap`, which wins, or a `gutter`, which a `gap` would override',
        );
        return;
      }
      if (!j.ObjectProperty.check(property)) {
        flag(GUTTER, property, 'a method has no value to move');
        return;
      }
      if (shared) {
        flag(GUTTER, property, SHARED);
        return;
      }
      if (property.shorthand) {
        edits.replace(property, `gap: ${edits.text(property.value)}`);
      } else {
        edits.replace(property.key, keyLike(property, 'gap'));
      }
      report({ slug: GUTTER, status: 'fixed', node: property });
    };

    /** A string literal's value, or a template literal's with no placeholders, which is a string as written */
    const stringOf = (node: unknown) => {
      if (j.StringLiteral.check(node)) {
        return node.value;
      }
      return j.TemplateLiteral.check(node) && node.expressions.length === 0 ? node.quasis[0].value.cooked : undefined;
    };
    /**
     * Core's grid takes a column's width as `span` and adds its own row class, where v6's took Bootstrap 3 classes.
     * `ui:columns` hands its properties to each of its columns, so it is sized as a `ui:col` is.
     */
    const bootstrapClasses = (element: ObjectExpression, grid: string, shared: boolean) => {
      if (theme !== 'core' && theme !== null) {
        return;
      }
      const isColumn = grid !== 'ui:row';
      const properties = propertiesOf(element);
      const found = properties.findLast(({ key }) => key === 'className');
      if (!found) {
        return;
      }
      const { property } = found;
      const value = j.ObjectProperty.check(property) ? unwrap(property.value) : undefined;
      const written = stringOf(value);
      if (!j.ObjectProperty.check(property) || typeof written !== 'string') {
        // Under core or a theme that isn't known, since it is a lead and not a flag
        if (isColumn) {
          const note =
            'a `col-xs-N` class here no longer sizes the column under `@rjsf/core`, which takes its width as `span: N`';
          report({ slug: SPAN, status: 'possible', node: property, note });
        }
        return;
      }
      const text = written.trim();
      const classes = text.split(/\s+/);
      const column = isColumn && /^col-xs-([1-9]\d*)$/.exec(text);
      const width = column ? Number(column[1]) : 0;
      const isBootstrap = isColumn ? classes.some((name) => name.startsWith('col-')) : classes.includes('row');
      if (!isBootstrap) {
        return;
      }
      if (theme === null) {
        const note =
          'the theme isn’t known; under `@rjsf/core` a column takes its width as `span` and the row class goes';
        flag(SPAN, property, note);
        return;
      }
      if (isColumn && !(width >= 1 && width <= 12)) {
        flag(SPAN, property, 'only a lone `col-xs-N` class is rewritten as `span: N`');
        return;
      }
      if (!isColumn && classes.length > 1) {
        flag(SPAN, property, 'only a lone `row` class is dropped');
        return;
      }
      if (isColumn && properties.some(({ key }) => key === 'span')) {
        flag(SPAN, property, '`span` is set beside it');
        return;
      }
      if (properties.filter(({ key }) => key === 'className').length > 1) {
        flag(SPAN, property, '`className` is set twice here, and only the last one counts');
        return;
      }
      if (element.properties.some(isUnread)) {
        const note =
          'a spread or computed key in it may hold a `className` or `span` of its own, which one wins changes';
        flag(SPAN, property, note);
        return;
      }
      // Only `as const` still holds for a number; `as string` or `satisfies string` would not, so it goes
      const { value: whole } = property;
      const asConst =
        j.TSAsExpression.check(whole) &&
        whole.expression === value &&
        j.TSTypeReference.check(whole.typeAnnotation) &&
        j.Identifier.check(whole.typeAnnotation.typeName) &&
        whole.typeAnnotation.typeName.name === 'const';
      if (isColumn ? !asConst && commentOutside(whole, [value]) : commentOutside(spanOf(element, property), [value])) {
        flag(SPAN, property, 'a comment beside it would be lost');
        return;
      }
      if (shared) {
        flag(SPAN, property, SHARED);
        return;
      }
      if (isColumn) {
        // Key and value apart, so a comment between them stays
        edits.replace(property.key, keyLike(property, 'span'));
        edits.replace(asConst ? value : whole, String(width));
      } else {
        edits.removeItems(element.properties, new Set([property]));
      }
      // shortcut: a class mapped through `formContext` loses its mapping, which the codemod can't see; read the Form's formContext if apps map these
      const note = 'a class core looked up in `formContext` loses its mapping there';
      report({ slug: SPAN, status: 'fixed', node: property, note });
    };

    // The walk holds nodes, and a name's binding is found from its path
    const identifiers = new Map(
      root
        .find(j.Identifier)
        .paths()
        .map((path) => [path.node as unknown, path]),
    );
    /** A grid value as written, or the object or list the variable it names is declared with in scope */
    const resolve = (node: ASTNode) => {
      const value = unwrap(node);
      const name = j.Identifier.check(value) ? value.name : undefined;
      const at = name === undefined ? undefined : identifiers.get(value);
      const binding = at && name !== undefined ? bindingOf(j, at, name) : undefined;
      const declarator: unknown = binding?.parent?.node;
      const init =
        j.VariableDeclarator.check(declarator) && declarator.id === binding?.node && declarator.init
          ? unwrap(declarator.init)
          : undefined;
      return j.ObjectExpression.check(init) || j.ArrayExpression.check(init) ? init : value;
    };
    /** Whether an identifier is a grid key's value, through type assertions */
    const isGridValue = (path: ASTPath) => {
      let at = path;
      while (at.parent && unwrap(at.parent.node) === path.node) {
        at = at.parent;
      }
      const holder: unknown = at.parent?.node;
      const key = keyOf(j, holder);
      return j.ObjectProperty.check(holder) && holder.value === at.node && key !== undefined && GRID.has(key);
    };
    /** Whether a grid element built in a variable is exported or reached other than as a grid value, where a rewrite lands too */
    const usedElsewhere = (written: ASTNode) => {
      const value = unwrap(written);
      const at = j.Identifier.check(value) ? identifiers.get(value) : undefined;
      const binding = at && bindingOf(j, at, at.node.name);
      if (!at || !binding) {
        return false;
      }
      const { name } = at.node;
      if (j.ExportNamedDeclaration.check(binding.parent?.parent?.parent?.node)) {
        return true;
      }
      return [...identifiers.values()].some((path) => {
        // A key of an object, class or interface member, or a member access's property, names no variable
        const holder = path.parent?.node as { computed?: boolean } | undefined;
        const isName = (path.name === 'key' || path.name === 'property') && !holder?.computed;
        return (
          path.node.name === name &&
          path !== binding &&
          !isName &&
          bindingOf(j, path, name) === binding &&
          !isGridValue(path)
        );
      });
    };
    /** The grid elements and cells, found before any `ui:options`, since a cell built in a variable may come first */
    const gridObjects = new Set<unknown>();
    /** A grid cell's other properties become its field's `ui:options`, so a `field` there is ignored too */
    const cells = (node: ASTNode) => {
      const list = resolve(node);
      for (const element of j.ArrayExpression.check(list) ? list.elements : []) {
        // A cell may carry its own `as const` or `satisfies`, or be built in a variable placed here
        const cell = element && resolve(element);
        // A cell placed twice is flagged once
        const seen = gridObjects.has(cell);
        const properties = j.ObjectExpression.check(cell) ? propertiesOf(cell) : [];
        // A cell holding a grid key is a nested grid, not a field
        const isGrid = j.ObjectExpression.check(cell) && holdsGridKey(cell);
        // A cell with no `name`, which a spread or computed key may still hold, renders no field
        const named = properties.some(({ key }) => key === 'name' || key === undefined);
        // A `render` cell whose `name` isn't a schema field hands its other keys to the component as props
        const renders = properties.some(({ key }) => key === 'render');
        // A nested grid's cell doesn't read `ui:field` either
        gridObjects.add(cell);
        for (const { property, key } of isGrid || !named || seen ? [] : properties) {
          if (key && (MOVED.has(key) || ROOT_ONLY.has(key))) {
            const where = MOVED.has(key) ? 'the field’s own uiSchema' : 'the root uiSchema';
            const note = `a grid cell passes \`${key}\` as its field’s \`ui:options\`; it applies only as \`ui:${key}\` on ${where}`;
            if (renders) {
              const lead = `${note}, where the cell’s \`name\` is a schema field; otherwise its \`render\` component gets it as a prop`;
              report({ slug: MOVE_OUT, status: 'possible', node: property, note: lead });
            } else {
              flag(MOVE_OUT, property, note);
            }
          }
        }
      }
    };

    const keyed = root
      .find(j.ObjectProperty)
      .paths()
      .flatMap(({ node, parent }) => {
        const key = keyOf(j, node);
        const owner: unknown = parent?.node;
        return key && j.ObjectExpression.check(owner) ? [{ node, key, owner, value: unwrap(node.value) }] : [];
      });
    for (const { key, value: written } of keyed) {
      if (GRID.has(key) || key === CONDITION) {
        // An element built in a variable is followed as a cell is, and one placed twice is rewritten once
        const value = resolve(written);
        cells(value);
        if (j.ObjectExpression.check(value) && !gridObjects.has(value)) {
          gridObjects.add(value);
          // A condition's own `field` names the field it tests, so only its children are cells
          if (key !== CONDITION) {
            const shared = usedElsewhere(written);
            gutter(value, shared);
            bootstrapClasses(value, key, shared);
          }
          const children = propertiesOf(value).find(({ key: inner }) => inner === 'children');
          if (j.ObjectProperty.check(children?.property)) {
            cells(children.property.value);
          }
        }
      }
    }
    for (const { node, key, owner, value } of keyed) {
      if (key === 'ui:options') {
        if (j.ObjectExpression.check(value)) {
          const spread = value.properties.find(
            (property) => j.SpreadElement.check(property) && isCallOf(j, property.argument, getUiOptionsCalls),
          );
          if (spread) {
            const note =
              'the spread result may hold `field` and `fieldReplacesAnyOrOneOf`, which a typed `ui:options` rejects';
            flag(TYPED, spread, note);
          }
          // A string `name` gives a cell built apart away, since a uiSchema's `name` entry is an object; a `name` built
          // elsewhere, such as a `map()`'s parameter or a call, may be either
          const names = propertiesOf(owner).flatMap(({ property, key: inner }) =>
            inner === 'name' && j.ObjectProperty.check(property) ? [resolve(property.value)] : [],
          );
          const named = names.some((name) => j.StringLiteral.check(name) || j.TemplateLiteral.check(name));
          const mayBeCell = names.some((name) => !j.ObjectExpression.check(name));
          moveOut(owner, node, value, gridObjects.has(owner) || holdsGridKey(owner) || named, mayBeCell);
        } else if (isCallOf(j, value, getUiOptionsCalls)) {
          flag(
            TYPED,
            node,
            'the result may hold `field` and `fieldReplacesAnyOrOneOf`, which a typed `ui:options` rejects',
          );
        }
      }
    }
    const itemsFunctions = [
      ...keyed.filter(({ key }) => key === 'items').map(({ value }) => value),
      ...root
        .find(j.ObjectMethod)
        .nodes()
        .filter((method) => keyOf(j, method) === 'items'),
    ];
    for (const itemsFunction of itemsFunctions) {
      // A `this` parameter is a type annotation, not the item
      const [item] = j.Function.check(itemsFunction)
        ? itemsFunction.params.filter((param) => !(j.Identifier.check(param) && param.name === 'this'))
        : [];
      if (leavesOutUndefined(item)) {
        const note = 'RJSF passes `undefined` for a new row or a multi-select; add `| undefined` and guard its reads';
        flag(ITEMS, item, note);
      }
    }
  },
};
