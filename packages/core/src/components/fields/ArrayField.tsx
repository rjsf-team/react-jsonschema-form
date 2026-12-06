import { memo, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  getByPath,
  toPath,
  deepEquals,
  enumOptionsIsSelected,
  getDiscriminatorFieldFromSchema,
  getItemSchema,
  getItemUiSchemaForItem,
  getOpenPrefixLength,
  getStaticItemsUiSchema,
  getTemplates,
  getUiOptions,
  isFormDataAvailable,
  isObject,
  isSchemaObject,
  isTupleSchema,
  optionsList,
  resolveUiSchema,
  resolveWidget,
  shouldRenderOptionalField,
  toFieldPath,
  fieldPathToId,
  fieldPathToName,
  TranslatableString,
  templateMarksRequired,
} from '@rjsf/utils';
import type {
  ArrayFieldItemButtonProps,
  ArrayFieldTemplateProps,
  ErrorSchema,
  FieldPath,
  FieldProps,
  FormContextType,
  Registry,
  RJSFSchema,
  StrictRJSFSchema,
  UiSchema,
  UIOptionsType,
} from '@rjsf/utils';

import useReadFieldData from '../../hooks/useReadFieldData.ts';
import useSendMove from '../../hooks/useSendMove.ts';
import useWarnIfFormDataNotPassedThrough from '../../hooks/useWarnIfFormDataNotPassedThrough.ts';
import { EMPTY_UI_SCHEMA } from '../constants.ts';
import { moveOfItems } from '../keyMove.ts';
import type { KeyMove } from '../keyMove.ts';
import { rendersTypeSelector } from './FallbackField.tsx';
import {
  ARRAY_MODE_DEFAULT_WIDGETS,
  displaysLabel,
  getArrayFieldMode,
  getContainerErrorProps,
  getContainerHeading,
  getFieldErrorProps,
  getWidgetErrorProps,
  getWidgetLabelProps,
  storedValue,
  withFallbackItems,
  withGlobalUiOptions,
  withOptionDefinitions,
  withRenderedOptionEntries,
} from './fieldWidgetUtils.ts';
import OwnTitleAndDescription from './OwnTitleAndDescription.tsx';
import { useSchemaFieldPlan } from './SchemaField.tsx';

/** The array buttons' event, taken from the published handler type so the internal handlers can't drift from it */
type ArrayButtonEvent = Parameters<ArrayFieldTemplateProps['onAddClick']>[0];

/** A row's stable React `key`, and its `order`: when the row was added, relative to the other rows of its array */
interface RowId {
  key: string;
  order: number;
}

/** An item of the `formData` paired with its row's identity */
interface KeyedFormDataType<T> extends RowId {
  item: T;
}

/** The rows of items the field renders without a handler having made them, on mount or when the data's length gives
 * no way to tell which rows survived: keyed by `generation`, which each such pass raises, so no row of an earlier pass
 * hands its instance to one of these, and ordered as the items are
 *
 * @param keyPrefix - The field's own prefix for its rows' keys
 * @param length - The number of items
 * @param generation - The pass the rows are made in
 * @returns - The rows
 */
function renderedRows(keyPrefix: string, length: number, generation: number): RowId[] {
  return Array.from({ length }, (_, index) => ({ key: `${keyPrefix}-${generation}-${index}`, order: index }));
}

/** The highest `order` among `rows`, or `-1` for none */
function maxOrder(rows: readonly RowId[]): number {
  return rows.reduce((max, { order }) => Math.max(max, order), -1);
}

/** Keys `items` by index rather than through `map()`, which skips the holes a write past the end of an array leaves, so
 * every slot is an item with a row of its own: the row `rowFor` gives its index, or else a new one, ordered after
 * `others` and every row keyed before it
 *
 * @param items - The items to key
 * @param rowFor - The row the item at `index` keeps, if any
 * @param newRowId - Makes a row ordered after the rows it is handed
 * @param [others] - Rows beside the keyed ones that a new row is ordered after
 * @returns - The keyed items
 */
function keyItems<T>(
  items: T[],
  rowFor: (index: number, item: T) => RowId | undefined,
  newRowId: (rows: readonly RowId[]) => RowId,
  others: readonly RowId[] = [],
): KeyedFormDataType<T>[] {
  const keyed: KeyedFormDataType<T>[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const { key, order } = rowFor(index, item) ?? newRowId([...others, ...keyed]);
    keyed.push({ key, order, item });
  }
  return keyed;
}

/** Converts `KeyedFormDataType` data into the inner `formData`
 *
 * @param keyedFormData - The `KeyedFormDataType` to be converted
 * @returns - The inner `formData` item(s) in the `keyedFormData`
 */
function keyedToPlainFormData<T>(keyedFormData: KeyedFormDataType<T> | KeyedFormDataType<T>[]): T[] {
  if (Array.isArray(keyedFormData)) {
    return keyedFormData.map((keyedItem) => keyedItem.item);
  }
  return [];
}

/** Determines whether the item described in the schema is always required, which is determined by whether any item
 * may be null.
 *
 * @param itemSchema - The schema for the item
 * @return - True if the item schema type does not contain the "null" type
 */
function isItemRequired<S extends StrictRJSFSchema = RJSFSchema>(itemSchema: S) {
  if (Array.isArray(itemSchema.type)) {
    // While we don't yet support composite/nullable jsonschema types, it's
    // future-proof to check for requirement against these.
    return !itemSchema.type.includes('null');
  }
  // All non-null array item types are inherently required by design
  return itemSchema.type !== 'null';
}

/** Whether the array's options let it add an item at all, whatever its number of items. A tuple can only add an item
 * that a schema describes past its positions: the `items` beside `prefixItems`, or the `additionalItems` beside a tuple
 * `items`, or the `unevaluatedItems` of a tuple declaring neither, and none past a `false` position, which ends it. A list whose
 * `items` is `false` allows no item
 */
function isAddable<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  uiOptions: UIOptionsType<T[], S, F>,
  isTuple: boolean,
) {
  return (
    uiOptions.addable !== false &&
    (isTuple ? isObject(getItemSchema<S>(schema, getOpenPrefixLength<S>(schema))) : schema.items !== false)
  );
}

/** Whether `maxItems` leaves room for another item after `itemCount` of them */
function belowMaxItems<S extends StrictRJSFSchema>(schema: S, itemCount: number) {
  return schema.maxItems === undefined || itemCount < schema.maxItems;
}

/** `belowMaxItems()` for the rows a handler reads, among which a tuple's fixed items count even while its data is
 * shorter
 */
function hasRoomForRow<S extends StrictRJSFSchema>(schema: S, rows: readonly unknown[]) {
  return belowMaxItems(schema, Math.max(rows.length, isTupleSchema<S>(schema) ? getOpenPrefixLength<S>(schema) : 0));
}

/** A handler a template gets, which does what its button can. A refused press still prevents the default, so a
 * template's button that isn't `type='button'` doesn't submit the form. Only the event is handed on, since a button's
 * `onClick` may pass a second argument, which `handler` would read as an index
 *
 * @param allowed - Whether the button can act
 * @param handler - The array's handler for the button
 * @param index - The handler's first argument after the event
 * @param newIndex - The handler's second argument after the event
 * @returns - The handler to publish
 */
function useButtonHandler<I, J>(
  allowed: boolean,
  handler: (event: ArrayButtonEvent, index: I, newIndex: J) => void,
  index: I,
  newIndex: J,
) {
  return useCallback(
    (event: ArrayButtonEvent) => {
      if (allowed) {
        handler(event, index, newIndex);
      } else {
        event?.preventDefault();
      }
    },
    [allowed, handler, index, newIndex],
  );
}

/** The add rule an array's add button and its items' add and copy buttons share
 *
 * @param schema - The array's schema
 * @param uiOptions - The array's `ui:options`
 * @param isTuple - Whether the array is a tuple
 * @param hasData - False for an optional array without data, whose add goes through its optional data control
 * @param itemCount - The number of items the array renders
 * @param locked - Whether the array is disabled or read-only
 * @param handleAddItem - The array's add handler
 * @returns - `canAdd`, whether the add button shows, which it does disabled on a locked array; `addsItem`, whether an
 *   add acts, leaving `maxItems` to the handlers, which ask it about the items at the call; and the `onAddClick` handler
 */
function useAddRule<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  uiOptions: UIOptionsType<T[], S, F>,
  isTuple: boolean,
  hasData: boolean,
  itemCount: number,
  locked: boolean,
  handleAddItem: (event: ArrayButtonEvent, index?: number) => void,
) {
  const addable = isAddable<T, S, F>(schema, uiOptions, isTuple) && hasData;
  const addsItem = addable && !locked;
  const onAddClick = useButtonHandler(addsItem, handleAddItem, undefined, undefined);
  return { canAdd: addable && belowMaxItems(schema, itemCount), addsItem, onAddClick };
}

/** Returns the default form information for an item based on the schema for that item. Deals with the possibility
 * that the schema is fixed and allows additional items.
 *
 * @param index - The position the new row is being inserted at, so a tuple-position (array) form of
 *          `uiSchema.items` resolves the same entry that the row will actually render with once added
 */
function getNewFormDataRow<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(registry: Registry<T[], S, F>, schema: S, index: number, uiSchema?: UiSchema<T[], S, F>): T {
  const { schemaUtils, globalUiOptions, uiSchemaDefinitions } = registry;
  // An item no one schema object describes renders with an empty schema, so the new item's default comes from the same
  // one; `{}` is a valid `S`, whose every keyword is optional, but a generic `S` can't be built from it
  const describedItem: unknown = isTupleSchema<S>(schema) ? getItemSchema<S>(schema, index) : schema.items;
  const itemSchema = isSchemaObject<S>(describedItem) ? describedItem : ({} as S);
  // Cast this as T[] to work around schema utils being for T/T[] caused by the FieldProps<T[], S, F> call on the class.
  // It is the uiSchema the row renders with, so that its default is computed against the same one
  const itemUiSchema = getStaticItemsUiSchema<T[], S, F>(uiSchema, index, schema);
  // `uiSchemaDefinitions` comes from the registry (the root uiSchema's `ui:definitions`) since `itemUiSchema` is
  // only the array's own sub-uiSchema and never carries `ui:definitions` itself.
  return schemaUtils.getDefaultFormState(
    itemSchema,
    undefined,
    false,
    undefined,
    withGlobalUiOptions<T[], S, F>(itemUiSchema, globalUiOptions),
    uiSchemaDefinitions,
  ) as unknown as T;
}

/** Props used for ArrayAsXxxx type components*/
interface ArrayAsFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> extends FieldProps<T, S, F> {
  /** The callback used to update the array when the selector changes */
  onSelectChange: (value: unknown) => void;
  /** The HTML name for the widget, generated with the multi-value flag since these widgets accept several values */
  htmlName?: string;
}

/** Gets the label props an array rendered as one widget hands it: its `ui:title`, else its schema `title`, else its
 * name, shown as its plan says, or where `getDisplayLabel()` lets it without a plan
 *
 * @param props - The array's props
 * @param [uiTitle] - The array's `ui:title`
 * @returns - The widget's label props
 */
function getArrayWidgetLabelProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: ArrayAsFieldProps<T[], S, F>, uiTitle: string | undefined) {
  const { presentation, schema, uiSchema, name, registry } = props;
  return getWidgetLabelProps<T, S, F>(presentation, uiTitle ?? schema.title ?? name, () =>
    displaysLabel(registry, schema, uiSchema),
  );
}

/** Renders an array as a set of checkboxes using the 'select' widget
 */
function ArrayAsMultiSelect<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: ArrayAsFieldProps<T[], S, F>) {
  const {
    schema,
    id,
    uiSchema,
    disabled = false,
    readonly = false,
    autofocus = false,
    required = false,
    onBlur,
    onFocus,
    registry,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its widget, for one that doesn't read `presentation`
    rawErrors,
    presentation,
    hideError,
    name,
    onSelectChange,
    htmlName,
    fieldPath,
  } = props;
  // A `null` held by a `type` list naming `array` is no selection, where the widget would read it as one and keep it
  // beside the option checked. Any other value that isn't an array is the one selection it holds
  const items: T[] = props.formData ?? [];
  const { widgets, schemaUtils, globalUiOptions } = registry;
  // Each item is checked with its own value, never the array's, so the options are those of the items with no value,
  // each kept below where the items resolved for it as the item's value still offer it. Memoized since items that merge
  // in the option the value matches, beside `dependencies`, would otherwise be a new schema each render
  const itemsSchema = useMemo(() => schemaUtils.retrieveSchema(schema.items as S), [schema.items, schemaUtils]);
  // For computing `enumOptions`, fallback to the array property's uiSchema if there is no `items` schema
  // Avoids a breaking change reported in https://github.com/rjsf-team/react-jsonschema-form/issues/4985
  // A multi-select has no one item to call an `items` function with, so it is called with none. Memoized since the
  // function returns a new uiSchema each call, which the options below would be read again for
  const itemsUiSchema = useMemo(
    () =>
      getItemUiSchemaForItem<T[], S, F>(uiSchema, undefined as never, 0, registry.formContext, fieldPath) ?? uiSchema,
    [uiSchema, registry.formContext, fieldPath],
  ) as UiSchema<T[], S, F>;
  // Memoized since tracing the entries compares each option with each written one. Matches `SchemaField`'s single
  // select, so the `ui:definitions` entries of the options and of an `items` `$ref` apply here too
  const orderedItemsUiSchema = useMemo(
    () =>
      withOptionDefinitions<T[], S, F>(
        withRenderedOptionEntries<T[], S, F>(
          resolveUiSchema<T[], S, F>(schema.items as S, itemsUiSchema, registry),
          itemsSchema,
          registry.rootSchema,
        ),
        itemsSchema,
        registry,
      ),
    [schema.items, itemsUiSchema, itemsSchema, registry],
  );
  // Memoized apart from the selection, which only adds back the options it holds or held
  const listedOptions = useMemo(() => {
    // Constants taking the same branch share their resolved schema, whose lists are read once for all of them
    const valuesListed = new Map<S, Set<unknown>[]>();
    const { optionsSchemaSelector } = getUiOptions<T[], S, F>(orderedItemsUiSchema);
    // A `$ref` below a nested `$id`, or an `ajv-draft-04` `id`, resolves against it, which a lookup on the root can't
    // follow. A keyword holding values holds no schema, so an `$id` in a value changes nothing; under a keyword naming
    // its schemas, the keys are names, so one named like such a keyword is still read
    const nestedId = (node: unknown, ofNames = false): boolean =>
      typeof node === 'object' &&
      node !== null &&
      Object.entries(node).some(
        ([key, child]) =>
          (ofNames || !['const', 'default', 'enum', 'examples'].includes(key)) &&
          ((isObject(child) && (typeof child.$id === 'string' || typeof child.id === 'string')) ||
            nestedId(
              child,
              !ofNames &&
                [
                  'properties',
                  'patternProperties',
                  '$defs',
                  'definitions',
                  'dependentSchemas',
                  'dependencies',
                ].includes(key),
            )),
      );
    // Walked the first time a `$ref` is followed, so a form with none pays nothing
    const walked: { followsRefs?: boolean } = {};
    // A local pointer, as written; one percent-encoded, or not local, names no definition
    const definitionOf = (ref: unknown) => {
      if (typeof ref !== 'string' || !ref.startsWith('#/') || ref.includes('%')) {
        return undefined;
      }
      walked.followsRefs ??= !nestedId(registry.rootSchema);
      return walked.followsRefs
        ? getByPath(
            registry.rootSchema,
            ref
              .slice(2)
              .split('/')
              .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~')),
          )
        : undefined;
    };
    // A lone `$ref` is read as its definition is written, since `retrieveSchema()` merges an `allOf` or a `$ref`'s
    // siblings where the validator applies each. `followed` ends a definition holding a `$ref` to itself, the `$ref`
    // left as it is
    const alone = (held: unknown, followed = new Set<unknown>()): unknown => {
      let inner = held;
      while (isObject(inner) && Object.keys(inner).length === 1 && '$ref' in inner && !followed.has(inner.$ref)) {
        followed.add(inner.$ref);
        inner = definitionOf(inner.$ref);
      }
      return inner;
    };
    // Items with a `not` of their own keep it in `itemsSchema`, so items whose empty field resolves to none skip the walk
    // a `$ref` costs
    const writtenItems = itemsSchema.not === undefined ? undefined : alone(schema.items);
    // `retrieveSchema()` deep-merges a branch's `not` into the items' own, which can make a `const` neither wrote
    // (#6085) and keeps theirs over the empty one of a `false` branch, so the items are resolved without their own `not`,
    // which is read apart
    const ownNot: unknown = isObject(writtenItems) ? writtenItems.not : undefined;
    const branchedItems = (ownNot === undefined ? schema.items : { ...(writtenItems as S), not: undefined }) as S;
    // Items reaching their own `not` through a `$ref` they keep, one with siblings or one not followed, leave it merged
    // into the branch's, so neither is read, even where no branch changed it: the empty field's can be the merged one.
    // A kept `$ref` whose definition holds no `not` merges none, so the branch's is read
    const kept = isObject(writtenItems) && '$ref' in writtenItems ? alone({ $ref: writtenItems.$ref }) : writtenItems;
    const readsBranchNot =
      itemsSchema.not === undefined ||
      (isObject(kept) && !('$ref' in kept) && (kept === writtenItems || kept.not === undefined));
    // `retrieveSchema()` leaves a branch's options as written, so a lone `$ref` among them is read as its definition
    const defined = (list: unknown) =>
      Array.isArray(list)
        ? list.map((each: unknown) => {
            const definition = alone(each);
            return isObject(definition) ? definition : each;
          })
        : list;
    return optionsList<T[], S, F>(itemsSchema, orderedItemsUiSchema)?.map((option) => {
      const { value } = option;
      // A value that isn't an object is found by `has()` or `includes()`, so only an object is compared deeply
      const holds = (values: Iterable<unknown>) =>
        typeof value === 'object' && [...values].some((each) => deepEquals(each, value));
      // `schemaUtils` is typed for the array's data; the items schema is resolved for one item's value
      const resolved = schemaUtils.retrieveSchema(branchedItems, value as T[]);
      const selects = !resolved.enum && (optionsSchemaSelector ?? getDiscriminatorFieldFromSchema<S>(resolved));
      let lists = valuesListed.get(resolved);
      if (!lists) {
        // A branch can narrow an `anyOf` with a `oneOf`, which `optionsList()` reads only the first of, so each is read
        // without the other. An `enum` is read alone, and so is the list `optionsList()` picks under a selector, since
        // that list holds the items' values themselves, where a selector reads its own from a list beside it. A branch
        // that leaves no list to read, such as one adding an `anyOf` that isn't of constants, or one a selector reads
        // no value from, rules no option out
        // shortcut: one list under a selector, whose values aren't the items' (#6086), so no `const` or `not` rules one
        // out either; split the list and read those too once they are
        const read: S[] =
          resolved.enum || selects
            ? [resolved]
            : [
                { ...resolved, oneOf: undefined, anyOf: defined(resolved.anyOf) },
                { ...resolved, anyOf: undefined, oneOf: defined(resolved.oneOf) },
              ];
        lists = read.flatMap((only) => {
          const values = optionsList<T[], S, F>(only, orderedItemsUiSchema)?.map((each) => each.value);
          return values && !values.includes(undefined) ? [new Set(values)] : [];
        });
        valuesListed.set(resolved, lists);
      }
      // Whether the schema a `not` holds accepts the value, read where it only names values: by `const`, by `enum`,
      // or by an `anyOf` of such, which is what two `not`s join as. A `$ref` alone is read as its definition is
      // written; a definition holding an `allOf` or a `$ref` beside other keywords, or a `$ref` naming none, names no
      // value. `followed` spans the `anyOf`s too, so a definition holding a `$ref` to itself names no value
      const names = (held: unknown, followed = new Set<unknown>()): boolean => {
        const inner = alone(held, followed);
        if (!isObject(inner)) {
          return inner === true;
        }
        const named = inner as S;
        return Object.keys(named).every((key) => {
          if (key === 'const') {
            return deepEquals(named.const, value);
          }
          const list = named[key as 'enum' | 'anyOf'];
          return (
            Array.isArray(list) &&
            (key === 'enum'
              ? (list as unknown[]).includes(value) || holds(list)
              : key === 'anyOf' && list.some((each) => names(each, followed)))
          );
        });
      };
      // A branch also rules a value out without a list: `false`, which resolves to a `not` of `{}`, another `const`,
      // or a `not` naming the value. One rejecting it by any other keyword, such as `minLength`, still offers it, and
      // so does a `not` holding any other keyword, which the value has to meet as well to be rejected
      const rejected =
        !selects &&
        ((resolved.const !== undefined && !deepEquals(resolved.const, value)) ||
          names(ownNot) ||
          (readsBranchNot && names(resolved.not)));
      const listed = !rejected && lists.every((values) => values.has(value) || holds(values));
      return { option, listed };
    });
  }, [schema.items, itemsSchema, orderedItemsUiSchema, schemaUtils, registry.rootSchema]);
  // A selected value keeps its option where the items don't list it for itself, so it can be cleared, and keeps it once
  // cleared, since the options after it would otherwise move up, the next one into the place that has the focus
  const [keptValues, setKeptValues] = useState<unknown[]>([]);
  const newlyKept = (listedOptions ?? [])
    .filter(({ option: { value }, listed }) => !listed && !enumOptionsIsSelected<S>(value, keptValues))
    .filter(({ option: { value } }) => enumOptionsIsSelected<S>(value, items))
    .map(({ option }) => option.value);
  if (newlyKept.length > 0) {
    setKeptValues([...keptValues, ...newlyKept]);
  }
  const enumOptions = listedOptions?.flatMap(({ option, listed }) =>
    listed || enumOptionsIsSelected<S>(option.value, keptValues) ? [option] : [],
  );
  // The options naming the items' values are read from the items uiSchema too, as a single select of them reads them
  const { enumDisabled, optgroups } = getUiOptions<T[], S, F>(orderedItemsUiSchema);
  const {
    widget = ARRAY_MODE_DEFAULT_WIDGETS.multiSelect,
    title: uiTitle,
    placeholder,
    ...options
  } = getUiOptions<T[], S, F>(uiSchema, globalUiOptions);
  const { Widget } = resolveWidget<T[], S, F>(schema, widget, widgets);
  const labelProps = getArrayWidgetLabelProps<T, S, F>(props, uiTitle);
  return (
    <Widget
      id={id}
      name={name}
      multiple
      onChange={onSelectChange}
      onBlur={onBlur}
      onFocus={onFocus}
      options={{
        ...options,
        enumDisabled: options.enumDisabled ?? enumDisabled,
        optgroups: options.optgroups ?? optgroups,
        enumOptions,
      }}
      schema={schema}
      uiSchema={uiSchema}
      registry={registry}
      value={items}
      disabled={disabled}
      readonly={readonly}
      hideError={hideError}
      required={required}
      {...labelProps}
      placeholder={placeholder}
      autofocus={autofocus}
      {...getWidgetErrorProps<T, S, F>(rawErrors)}
      presentation={presentation}
      htmlName={htmlName}
    />
  );
}

/** Renders an array using the custom widget provided by the user in the `uiSchema`
 */
function ArrayAsCustomWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: ArrayAsFieldProps<T[], S, F>) {
  const {
    schema,
    id,
    uiSchema,
    disabled = false,
    readonly = false,
    autofocus = false,
    required = false,
    hideError,
    onBlur,
    onFocus,
    formData: items = [],
    registry,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its widget, for one that doesn't read `presentation`
    rawErrors,
    presentation,
    name,
    onSelectChange,
    htmlName,
  } = props;
  const { widgets, globalUiOptions } = registry;
  const { widget, title: uiTitle, placeholder, ...options } = getUiOptions<T[], S, F>(uiSchema, globalUiOptions);
  const { Widget } = resolveWidget<T[], S, F>(schema, widget, widgets);
  const labelProps = getArrayWidgetLabelProps<T, S, F>(props, uiTitle);
  return (
    <Widget
      id={id}
      name={name}
      multiple
      onChange={onSelectChange}
      onBlur={onBlur}
      onFocus={onFocus}
      options={options}
      schema={schema}
      uiSchema={uiSchema}
      registry={registry}
      value={items}
      disabled={disabled}
      readonly={readonly}
      hideError={hideError}
      required={required}
      {...labelProps}
      placeholder={placeholder}
      autofocus={autofocus}
      {...getWidgetErrorProps<T, S, F>(rawErrors)}
      presentation={presentation}
      htmlName={htmlName}
    />
  );
}

/** Renders an array of files using the `FileWidget`
 */
function ArrayAsFiles<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: ArrayAsFieldProps<T[], S, F>) {
  const {
    schema,
    uiSchema,
    id,
    name,
    disabled = false,
    readonly = false,
    autofocus = false,
    required = false,
    onBlur,
    onFocus,
    registry,
    formData: items = [],
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its widget, for one that doesn't read `presentation`
    rawErrors,
    presentation,
    hideError,
    onSelectChange,
    htmlName,
  } = props;
  const { widgets, globalUiOptions } = registry;
  const {
    widget = ARRAY_MODE_DEFAULT_WIDGETS.files,
    title: uiTitle,
    placeholder,
    ...options
  } = getUiOptions<T[], S, F>(uiSchema, globalUiOptions);
  const { Widget } = resolveWidget<T[], S, F>(schema, widget, widgets);
  const labelProps = getArrayWidgetLabelProps<T, S, F>(props, uiTitle);
  return (
    <Widget
      options={options}
      id={id}
      name={name}
      multiple
      onChange={onSelectChange}
      onBlur={onBlur}
      onFocus={onFocus}
      schema={schema}
      uiSchema={uiSchema}
      value={items}
      disabled={disabled}
      readonly={readonly}
      hideError={hideError}
      required={required}
      registry={registry}
      autofocus={autofocus}
      {...getWidgetErrorProps<T, S, F>(rawErrors)}
      presentation={presentation}
      {...labelProps}
      placeholder={placeholder}
      htmlName={htmlName}
    />
  );
}

/** An item's errors as `ItemSchemaField` takes them. It comes from a registry typed for the array, so it takes a single
 * item's errors as `ErrorSchema<T[]>` too; the overload is the one trust point for that.
 */
function asItemErrorSchema<T>(errorSchema: ErrorSchema<T> | undefined): ErrorSchema<T[]> | undefined;
function asItemErrorSchema(errorSchema: unknown): unknown {
  return errorSchema;
}

/** The name `ui:options.itemLabel` gives an item from the value it points at: a non-empty string, or a number */
function itemNameFrom(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const name = value.trim();
    return name || undefined;
  }
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined;
}

/** Numbers the names that more than one item has, `a (1)` and `a (2)`, in the order the items sharing each name were
 * added to the array, given as each entry's `order`. A number then stays with its item when items are moved, copied or
 * edited, and a copy takes the next one. A numbered name already in use, as another item's own name or an earlier
 * numbered one, moves on to the next free number.
 */
function numberSharedNames(
  entries: readonly (readonly [name: string | null, order: number])[],
  translateString: Registry['translateString'],
): (string | undefined)[] {
  const counts = new Map<string, number>();
  for (const [name] of entries) {
    if (name !== null) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  const taken = new Set(counts.keys());
  const nextNumbers = new Map<string, number>();
  const names: (string | undefined)[] = entries.map(([name]) => name ?? undefined);
  const shared = entries
    .flatMap(([name, order], index) => (name !== null && (counts.get(name) ?? 0) > 1 ? [{ name, order, index }] : []))
    .sort((a, b) => a.order - b.order || a.index - b.index);
  for (const { name, index } of shared) {
    const numberedAs = (number: number) =>
      translateString(TranslatableString.ItemNameWithNumber, [name, String(number)]);
    let number = nextNumbers.get(name) ?? 1;
    let numbered = numberedAs(number);
    // With a working format at most `taken.size` numbers are in use, so a free one is found within the bound. A format
    // that leaves the number out translates the next number the same, and searching further can't help
    for (let attempts = 0; taken.has(numbered) && attempts < taken.size; attempts++) {
      const next = numberedAs(number + 1);
      if (next === numbered) {
        break;
      }
      number += 1;
      numbered = next;
    }
    nextNumbers.set(name, number + 1);
    if (numbered) {
      taken.add(numbered);
      names[index] = numbered;
    }
  }
  return names;
}

/** The `ui:options` that decide which buttons an array item shows, with their defaults, read in one place so that the
 * buttons and the names `itemLabel` gives the items agree
 */
function itemButtonOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiOptions: UIOptionsType<T[], S, F>,
) {
  const { orderable = true, removable = true, copyable = false } = uiOptions;
  return { orderable, removable, copyable };
}

/** Whether Copy can ever show on an array's items, whatever their number. Copy shows only while an item can be added,
 * so this asks the rule the array's own Add and Copy buttons follow, `isAddable` and `belowMaxItems`, about the fewest
 * items there can be with one to copy, `itemsBeforeCopy`
 */
function canEverCopy<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  uiOptions: UIOptionsType<T[], S, F>,
  itemsBeforeCopy: number,
  isTuple: boolean,
) {
  return (
    itemButtonOptions(uiOptions).copyable &&
    isAddable<T, S, F>(schema, uiOptions, isTuple) &&
    belowMaxItems(schema, itemsBeforeCopy)
  );
}

/** The title of one of an item's buttons, or undefined when the item has no name or the button can't show. Memoized per
 * button, so that a change to whether one button shows doesn't re-translate the others.
 */
function useButtonTitle(
  itemName: string | undefined,
  shows: boolean,
  key: TranslatableString,
  translateString: Registry['translateString'],
) {
  return useMemo(
    () => (itemName !== undefined && shows ? translateString(key, [itemName]) : undefined),
    [itemName, shows, key, translateString],
  );
}

/** The names `ui:options.itemLabel` gives the items of an array, read from each item's data at that path, or from the
 * item itself for `'.'`. Items are named when their options give them buttons, not when a button shows right now, as a
 * lone item can't move and an array at `maxItems` can't copy, so that reaching those limits doesn't renumber them. A
 * tuple passes its `fixedItemCount`: its fixed items can only show Copy, and only the last of them, so that one is named
 * only when Copy can ever show, which in a tuple also needs a schema for the items past it.
 */
function useItemNames<T, S extends StrictRJSFSchema, F extends FormContextType>(
  keyedItems: readonly KeyedFormDataType<T>[],
  registry: Registry<T[], S, F>,
  schema: S,
  uiOptions: UIOptionsType<T[], S, F>,
  fixedItemCount?: number,
): (string | undefined)[] | undefined {
  const { itemLabel } = uiOptions;
  // A uiSchema from JSON isn't type-checked, so a value other than a path leaves the items unnamed rather than throwing
  const labelled = typeof itemLabel === 'string' && itemLabel !== '';
  const isTuple = fixedItemCount !== undefined;
  const canCopy = useMemo(
    () => labelled && canEverCopy<T, S, F>(schema, uiOptions, Math.max(fixedItemCount ?? 0, 1), isTuple),
    [labelled, isTuple, fixedItemCount, schema, uiOptions],
  );
  const { orderable, removable } = itemButtonOptions(uiOptions);
  const hasButtons = orderable || removable || canCopy;
  const path = useMemo(() => {
    if (!labelled || !hasButtons) {
      return undefined;
    }
    if (itemLabel === '.') {
      return [];
    }
    // Only `'.'` names an item by its own value, so a path of nothing but separators, such as `'[]'`, names nothing
    const segments = toPath(itemLabel);
    return segments.length > 0 ? segments : undefined;
  }, [labelled, hasButtons, itemLabel]);
  // Of a tuple's fixed items, only the last can show Copy, since a copy goes below its item
  const firstNamedIndex = Math.max((fixedItemCount ?? 0) - (canCopy ? 1 : 0), 0);
  // Serialized, so that the numbering below reruns only when a name or the items' order changes, not on every edit to
  // another field
  const namesKey = useMemo(
    () =>
      path &&
      JSON.stringify(
        keyedItems.map(({ order, item }, index) => [
          index < firstNamedIndex ? null : (itemNameFrom(path.length === 0 ? item : getByPath(item, path)) ?? null),
          order,
        ]),
      ),
    [keyedItems, path, firstNamedIndex],
  );
  const { translateString } = registry;
  return useMemo(
    () =>
      namesKey === undefined
        ? undefined
        : numberSharedNames(JSON.parse(namesKey) as [string | null, number][], translateString),
    [namesKey, translateString],
  );
}

/** Renders the individual array item using a `SchemaField` along with the additional properties that are needed to
 * render the whole of the `ArrayFieldItemTemplate`.
 */
function ArrayFieldItemInner<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: {
  itemKey: string;
  index: number;
  name: string;
  disabled: boolean;
  readonly: boolean;
  required: boolean;
  hideError: boolean;
  registry: Registry<T[], S, F>;
  uiOptions: UIOptionsType<T[], S, F>;
  parentUiSchema: UiSchema<T[], S, F>;
  title: string | undefined;
  itemName?: string;
  canAdd: boolean;
  /** Whether an add to the array acts, from `useAddRule()` */
  addsItem: boolean;
  /** Whether an item can go after this one, by an add or a copy, which only the last fixed item of a tuple and its
   * additional items allow
   */
  canAddAfter?: boolean;
  canRemove?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  rawItemSchema: S;
  itemData: T[];
  itemUiSchema: UiSchema<T[], S, F> | undefined;
  parentFieldPath: FieldPath;
  itemErrorSchema?: ErrorSchema<T>;
  autofocus?: boolean;
  onBlur: FieldProps<T[], S, F>['onBlur'];
  onFocus: FieldProps<T[], S, F>['onFocus'];
  onChange: FieldProps<T[], S, F>['onChange'];
  handleAddItem: (event: ArrayButtonEvent, index?: number) => void;
  handleCopyItem: (event: ArrayButtonEvent, index: number) => void;
  handleRemoveItem: (event: ArrayButtonEvent, index: number) => void;
  handleReorderItems: (event: ArrayButtonEvent, index: number, newIndex: number) => void;
}) {
  const {
    itemKey,
    index,
    name,
    disabled,
    hideError,
    readonly,
    registry,
    uiOptions,
    parentUiSchema,
    canAdd,
    addsItem,
    canAddAfter = true,
    canRemove = true,
    canMoveUp,
    canMoveDown,
    rawItemSchema,
    itemData,
    itemUiSchema,
    parentFieldPath,
    itemErrorSchema,
    autofocus,
    onBlur,
    onFocus,
    onChange,
    title,
    itemName,
    handleAddItem,
    handleCopyItem,
    handleRemoveItem,
    handleReorderItems,
  } = props;
  const {
    schemaUtils,
    fields: { ArraySchemaField, SchemaField },
    globalFormOptions,
  } = registry;
  const itemSchema = useMemo(
    () => schemaUtils.retrieveSchema(rawItemSchema, itemData),
    [schemaUtils, rawItemSchema, itemData],
  );
  const fieldPath = toFieldPath(index, parentFieldPath);
  const fieldId = fieldPathToId(fieldPath, globalFormOptions);
  const ItemSchemaField = ArraySchemaField || SchemaField;
  const { ArrayFieldItemTemplate } = getTemplates<T[], S, F>(registry, uiOptions);
  const itemFieldProps: FieldProps<T[], S, F> = {
    name,
    title,
    index,
    schema: itemSchema,
    uiSchema: itemUiSchema,
    formData: itemData,
    errorSchema: asItemErrorSchema(itemErrorSchema),
    fieldPath,
    id: fieldId,
    required: isItemRequired<S>(itemSchema),
    onChange,
    onBlur,
    onFocus,
    registry,
    disabled,
    readonly,
    hideError,
    autofocus,
    ...getFieldErrorProps<T, S, F>(itemErrorSchema?.__errors),
  };
  // The toolbar is laid out level with the item's first control below a label above it: one its template draws, as the
  // plan the item's `SchemaField` builds from these same props says, so the two can't disagree about it however the
  // field is named, or one its field or widget draws itself where its declaration places that label above the control.
  // A hidden item has no control on screen, so nothing draws a label above it: its template hides the fallback UI's type
  // selector with the value. A shown type selector comes first, and its label names the type rather than the item, so
  // it is drawn above it whatever the item's title, wherever `ui:label` leaves the field's labels shown
  const {
    schema: plannedSchema,
    fieldToRender,
    presentation,
    labelPlacement,
    ownUiOptions,
    disabled: itemDisabled,
    readonly: itemReadonly,
    hidden: itemHidden,
  } = useSchemaFieldPlan<T[], S, F>(itemFieldProps);
  const typeSelectorFirst =
    fieldToRender?.FieldComponent === registry.fields.FallbackField &&
    Boolean(globalFormOptions.useFallbackUiForUnsupportedType) &&
    rendersTypeSelector<S>(plannedSchema);
  const labelBy = presentation?.control && presentation.label.by;
  const displayLabel = typeSelectorFirst
    ? !itemHidden && presentation?.showLabel === true
    : labelBy === 'template' || (labelBy === 'self' && labelPlacement === 'above');
  const hasDescription = !!ownUiOptions.description || !!itemSchema.description;
  // The buttons change the array, so its lock holds them whatever an item's own `ui:disabled: false` unlocks. The
  // template gets the same lock, so one that draws its own move or remove control can't disagree with them
  const lockedDisabled = disabled || itemDisabled;
  const lockedReadonly = readonly || itemReadonly;
  const { orderable, removable, copyable } = itemButtonOptions(uiOptions);
  const has: Record<string, boolean> = {
    moveUp: orderable && canMoveUp,
    moveDown: orderable && canMoveDown,
    copy: copyable && canAdd && canAddAfter,
    remove: removable && canRemove,
    toolbar: false,
  };
  has.toolbar = Object.keys(has).some((key: keyof typeof has) => has[key]);

  const { translateString } = registry;
  // Titles only for the buttons this item can show. Both move buttons show, one of them disabled, whenever the item can
  // move either way, so their titles depend on whether it can move at all rather than on `has.moveUp` and
  // `has.moveDown`, which change as other items are added, removed or moved
  const movable = orderable && (canMoveUp || canMoveDown);
  const copyTitle = useButtonTitle(itemName, has.copy, TranslatableString.CopyItemButton, translateString);
  const moveDownTitle = useButtonTitle(itemName, movable, TranslatableString.MoveDownItemButton, translateString);
  const moveUpTitle = useButtonTitle(itemName, movable, TranslatableString.MoveUpItemButton, translateString);
  const removeTitle = useButtonTitle(itemName, has.remove, TranslatableString.RemoveItemButton, translateString);
  const itemButtonProps = useMemo(() => {
    // An empty title, as from a translator without these strings, is left out, since it would replace the default one
    const buttonProps: ArrayFieldItemButtonProps = {};
    if (copyTitle) {
      buttonProps.copy = { title: copyTitle };
    }
    if (moveDownTitle) {
      buttonProps.moveDown = { title: moveDownTitle };
    }
    if (moveUpTitle) {
      buttonProps.moveUp = { title: moveUpTitle };
    }
    if (removeTitle) {
      buttonProps.remove = { title: removeTitle };
    }
    return Object.keys(buttonProps).length > 0 ? buttonProps : undefined;
  }, [copyTitle, moveDownTitle, moveUpTitle, removeTitle]);

  // What decides each button, so a template calling these from its own control can't do what the button can't
  const locked = lockedDisabled || lockedReadonly;
  const addsAfter = addsItem && canAddAfter;
  const copiesItem = copyable && addsAfter && !locked;
  const removesItem = has.remove && !locked;
  const movesUp = has.moveUp && !locked;
  // Not `has.moveDown`, which counts the items at render, when an add earlier in the same handler gives the last item
  // one below it. Only a tuple's fixed items can't remove, and they can't move down either; `handleReorderItems()`
  // refuses a move past the rows at the call
  const movesDown = orderable && canRemove && !locked;
  const onAddItem = useButtonHandler(addsAfter, handleAddItem, index + 1, undefined);
  const onCopyItem = useButtonHandler(copiesItem, handleCopyItem, index, undefined);
  const onRemoveItem = useButtonHandler(removesItem, handleRemoveItem, index, undefined);
  const onMoveUpItem = useButtonHandler(movesUp, handleReorderItems, index, index - 1);
  const onMoveDownItem = useButtonHandler(movesDown, handleReorderItems, index, index + 1);

  const templateProps = {
    children: <ItemSchemaField {...itemFieldProps} />,
    buttonsProps: {
      id: fieldId,
      disabled: lockedDisabled,
      readonly: lockedReadonly,
      canAdd: canAdd && addsAfter,
      hasCopy: has.copy,
      hasMoveUp: has.moveUp,
      hasMoveDown: has.moveDown,
      hasRemove: has.remove,
      index,
      onAddItem,
      onCopyItem,
      onRemoveItem,
      onMoveUpItem,
      onMoveDownItem,
      itemButtonProps,
      registry,
      schema: itemSchema,
      uiSchema: itemUiSchema,
    },
    itemKey,
    className: 'rjsf-array-item',
    disabled: lockedDisabled,
    hasToolbar: has.toolbar,
    index,
    readonly: lockedReadonly,
    registry,
    schema: itemSchema,
    uiSchema: itemUiSchema,
    parentUiSchema,
    displayLabel,
    hasDescription,
  };
  return <ArrayFieldItemTemplate {...templateProps} />;
}
const ArrayFieldItem = memo(ArrayFieldItemInner) as typeof ArrayFieldItemInner;

/** The properties required by the stateless components that render the items using the `ArrayFieldItem` */
interface InternalArrayFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> extends FieldProps<T[], S, F> {
  /** The `formData` items paired with their stable React keys */
  keyedFormData: KeyedFormDataType<T>[];
  /** The callback used to handle the adding of an item at the given index (or the end, if missing) */
  handleAddItem: (event: ArrayButtonEvent, index?: number) => void;
  /** The callback used to handle the copying of the item at the given index, below itself */
  handleCopyItem: (event: ArrayButtonEvent, index: number) => void;
  /** The callback used to handle removing an item at the given index */
  handleRemoveItem: (event: ArrayButtonEvent, index: number) => void;
  /** The callback used to handle reordering an item at the given index to its newIndex */
  handleReorderItems: (event: ArrayButtonEvent, index: number, newIndex: number) => void;
}

/** Renders a normal array without any limitations of length
 */
function NormalArray<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  props: InternalArrayFieldProps<T, S, F>,
) {
  const {
    schema,
    uiSchema = EMPTY_UI_SCHEMA,
    errorSchema,
    fieldPath,
    id,
    formData: formDataFromProps,
    name,
    title,
    disabled = false,
    readonly = false,
    autofocus = false,
    required = false,
    hideError = false,
    registry,
    onBlur,
    onFocus,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its template and items, for those that don't read `presentation`
    rawErrors,
    onChange,
    keyedFormData,
    handleAddItem,
    handleCopyItem,
    handleRemoveItem,
    handleReorderItems,
    presentation,
  } = props;
  const fieldTitle = schema.title || title || name;
  const { schemaUtils, fields, formContext, globalUiOptions } = registry;
  const { OptionalDataControlsField } = fields;
  const uiOptions = useMemo(() => getUiOptions<T[], S, F>(uiSchema, globalUiOptions), [uiSchema, globalUiOptions]);
  // Memoize schemaItems to avoid a new `{}` object identity on every render (which would bust retrieveSchema cache)
  const schemaItems: S = useMemo(() => (isObject(schema.items) ? (schema.items as S) : ({} as S)), [schema.items]);
  const itemsSchema: S = useMemo(() => schemaUtils.retrieveSchema(schemaItems), [schemaUtils, schemaItems]);
  const formData = useMemo(() => keyedToPlainFormData<T>(keyedFormData), [keyedFormData]);
  const itemNames = useItemNames<T, S, F>(keyedFormData, registry, schema, uiOptions);
  const renderOptionalField = shouldRenderOptionalField<T[], S, F>(registry, schema, required, uiSchema, fieldPath);
  const hasFormData = isFormDataAvailable<T[]>(formDataFromProps);
  const { canAdd, addsItem, onAddClick } = useAddRule<T, S, F>(
    schema,
    uiOptions,
    false,
    !renderOptionalField || hasFormData,
    formData.length,
    disabled || readonly,
    handleAddItem,
  );
  const actualFormData = hasFormData ? keyedFormData : [];
  const extraClass = renderOptionalField ? ' rjsf-optional-array-field' : '';
  const optionalDataControl = renderOptionalField ? <OptionalDataControlsField {...props} /> : undefined;
  const arrayProps: ArrayFieldTemplateProps<T[], S, F> = {
    canAdd,
    presentation,
    items: actualFormData.map((keyedItem, index: number) => {
      const { key, item } = keyedItem;
      // While we are actually dealing with a single item of type T, the types require a T[], so cast
      const itemCast = item as unknown as T[];
      const itemErrorSchema = errorSchema?.[index];

      // Compute the item UI schema using the helper method
      const itemUiSchema = getItemUiSchemaForItem<T[], S, F>(uiSchema, itemCast, index, formContext, fieldPath);

      const itemProps = {
        itemKey: key,
        index,
        name: name && `${name}-${index}`,
        registry,
        uiOptions,
        parentUiSchema: uiSchema,
        hideError,
        readonly,
        disabled,
        required,
        title: fieldTitle ? `${fieldTitle}-${index + 1}` : undefined,
        itemName: itemNames?.[index],
        canAdd,
        addsItem,
        canMoveUp: index > 0,
        canMoveDown: index < formData.length - 1,
        rawItemSchema: schemaItems,
        parentFieldPath: fieldPath,
        itemErrorSchema,
        itemData: itemCast,
        itemUiSchema,
        autofocus: autofocus && index === 0,
        onBlur,
        onFocus,
        handleAddItem,
        handleCopyItem,
        handleRemoveItem,
        handleReorderItems,
        onChange,
      };
      return <ArrayFieldItem key={key} {...itemProps} />;
    }),
    className: `rjsf-field rjsf-field-array rjsf-field-array-of-${String(itemsSchema.type)}${extraClass}`,
    disabled,
    id,
    uiSchema,
    onAddClick,
    readonly,
    hideError,
    required: templateMarksRequired<T[], S, F>({ required, presentation }),
    schema,
    title: getContainerHeading<T[], S, F>(presentation, schema, uiOptions, uiOptions.title || fieldTitle),
    formData,
    errorSchema,
    ...getContainerErrorProps<T[], S, F>(rawErrors, hideError),
    registry,
    optionalDataControl,
  };

  const { ArrayFieldTemplate: Template } = getTemplates<T[], S, F>(registry, uiOptions);
  return <Template {...arrayProps} />;
}

/** Renders an array that has a maximum limit of items
 */
function FixedArray<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  props: InternalArrayFieldProps<T, S, F>,
) {
  const {
    schema,
    uiSchema = EMPTY_UI_SCHEMA,
    formData,
    errorSchema,
    fieldPath,
    id,
    name,
    title,
    disabled = false,
    readonly = false,
    autofocus = false,
    required = false,
    hideError = false,
    registry,
    onBlur,
    onFocus,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its template and items, for those that don't read `presentation`
    rawErrors,
    keyedFormData,
    onChange,
    handleAddItem,
    handleCopyItem,
    handleRemoveItem,
    handleReorderItems,
    presentation,
  } = props;
  // A `type` list naming `array` alongside another type can hold a `null` or a value of that other type here
  let items: T[] = Array.isArray(props.formData) ? props.formData : [];
  const fieldTitle = schema.title || title || name;
  const { fields, formContext, globalUiOptions } = registry;
  const uiOptions = useMemo(() => getUiOptions<T[], S, F>(uiSchema, globalUiOptions), [uiSchema, globalUiOptions]);
  const { OptionalDataControlsField } = fields;
  const renderOptionalField = shouldRenderOptionalField<T[], S, F>(registry, schema, required, uiSchema, fieldPath);
  const hasFormData = isFormDataAvailable<T[]>(formData);
  // A `false` position allows no item, so the fields stop before it
  const tupleLength = getOpenPrefixLength<S>(schema);

  if (items.length < tupleLength) {
    // to make sure at least all fixed items are generated
    items = items.concat(new Array(tupleLength - items.length));
  }
  const actualFormData = hasFormData ? keyedFormData : [];
  const extraClass = renderOptionalField ? ' rjsf-optional-array-field' : '';
  const optionalDataControl = renderOptionalField ? <OptionalDataControlsField {...props} /> : undefined;

  // These are the props passed into the render function
  const { canAdd, addsItem, onAddClick } = useAddRule<T, S, F>(
    schema,
    uiOptions,
    true,
    !renderOptionalField || hasFormData,
    items.length,
    disabled || readonly,
    handleAddItem,
  );
  const itemNames = useItemNames<T, S, F>(keyedFormData, registry, schema, uiOptions, tupleLength);
  const arrayProps: ArrayFieldTemplateProps<T[], S, F> = {
    canAdd,
    presentation,
    className: `rjsf-field rjsf-field-array rjsf-field-array-fixed-items${extraClass}`,
    disabled,
    id,
    formData,
    items: actualFormData.map((keyedItem, index) => {
      const { key, item } = keyedItem;
      // While we are actually dealing with a single item of type T, the types require a T[], so cast
      const itemCast = item as unknown as T[];
      const additional = index >= tupleLength;
      const describedItem = getItemSchema<S>(schema, index);
      const rawItemSchema = isSchemaObject<S>(describedItem) ? describedItem : ({} as S);
      // A position reads its `prefixItems` or `items` entry, and an item past the tuple its `items` or `additionalItems`
      // uiSchema, mirroring the keyword that describes it
      const itemUiSchema = getItemUiSchemaForItem<T[], S, F>(uiSchema, itemCast, index, formContext, fieldPath, schema);
      const itemErrorSchema = errorSchema?.[index];

      const itemProps = {
        index,
        itemKey: key,
        name: name && `${name}-${index}`,
        registry,
        uiOptions,
        parentUiSchema: uiSchema,
        hideError,
        readonly,
        disabled,
        required,
        title: fieldTitle ? `${fieldTitle}-${index + 1}` : undefined,
        itemName: itemNames?.[index],
        canAdd,
        addsItem,
        canAddAfter: index >= tupleLength - 1,
        canRemove: additional,
        canMoveUp: index >= tupleLength + 1,
        canMoveDown: additional && index < items.length - 1,
        rawItemSchema,
        itemData: itemCast,
        itemUiSchema,
        parentFieldPath: fieldPath,
        itemErrorSchema,
        autofocus: autofocus && index === 0,
        onBlur,
        onFocus,
        onChange,
        handleAddItem,
        handleCopyItem,
        handleRemoveItem,
        handleReorderItems,
      };
      return <ArrayFieldItem key={key} {...itemProps} />;
    }),
    onAddClick,
    readonly,
    hideError,
    required: templateMarksRequired<T[], S, F>({ required, presentation }),
    registry,
    schema,
    uiSchema,
    title: getContainerHeading<T[], S, F>(presentation, schema, uiOptions, uiOptions.title || fieldTitle),
    errorSchema,
    ...getContainerErrorProps<T[], S, F>(rawErrors, hideError),
    optionalDataControl,
  };

  const { ArrayFieldTemplate: Template } = getTemplates<T[], S, F>(registry, uiOptions);
  return <Template {...arrayProps} />;
}

interface KeyedFormDataState<T = unknown> {
  /** The keyed form data elements */
  keyedFormData: KeyedFormDataType<T>[];
  /** The rows as a handler sees them: those rendered, or sent since by a handler */
  readSentRows: () => KeyedFormDataType<T>[];
  /** The items of those rows, the field's own record of its data for a handler outside a `Form` */
  readSentItems: () => T[];
  /** Updates the keyed form data elements to the given value */
  updateKeyedFormData: (newData: KeyedFormDataType<T>[]) => T[];
}

const NO_ITEMS: never[] = [];

/** Pairs each item of the `formData` prop with a stable React key. Only the keys live in state: the items are read
 * from props on every render, so the rows always show the value the form holds. The keys are UI metadata, kept so that
 * React reuses row instances (and their DOM focus) across adds, removes and reorders.
 *
 * Two sets of rows are kept: `keys`, the rows of the field's latest change, and `confirmed`, the rows of the last data
 * whose length matched them. Data of the latest change's length uses `keys`, and becomes the confirmed rows. Data of
 * the confirmed rows' length uses `confirmed`, as when a custom parent field keeps the change to itself, so the form's
 * data stays what it was. Data whose length matches neither, an external replacement, gives no way to tell which rows
 * survived, so every key is regenerated. Where the form keeps other items than a change sent, the handler rekeys the
 * rows itself, see `commitRows()`.
 *
 * A handler reads the rows from a ref rather than closing over the render's: a second handler in the same event has to
 * start from the rows the first one sent, which React has yet to render, and a handler closing over the rendered rows
 * would change identity with them and re-render every row on every edit. Each committed render installs its rows from
 * a layout Effect, which React runs children first: a handler called from a layout Effect of a row or a template in
 * the same commit still reads the rows of the commit before, under the keys of which it reads the form's current items.
 */
function useKeyedFormData<T = unknown>(keyPrefix: string, formData: T[] = NO_ITEMS): KeyedFormDataState<T> {
  const items: T[] = Array.isArray(formData) ? formData : NO_ITEMS;
  // `keys` are the rows of the field's latest change, and `confirmed` those of the last data that matched them;
  // `generation` counts the passes that made rows while rendering, see `renderedRows()`
  const [rows, setRows] = useState<{ keys: RowId[]; confirmed: RowId[]; generation: number }>(() => {
    const keys = renderedRows(keyPrefix, items.length, 0);
    return { keys, confirmed: keys, generation: 0 };
  });

  let itemKeys: RowId[];
  if (rows.keys.length === items.length) {
    itemKeys = rows.keys;
    if (rows.confirmed !== rows.keys) {
      setRows({ ...rows, confirmed: rows.keys });
    }
  } else if (rows.confirmed.length === items.length) {
    // A custom parent field kept the change to itself, so the form's data matches the confirmed rows; keeping those
    // stops the rows and the order they were added in from being regenerated. Only lengths are compared, so data set
    // to another array of that length keeps the confirmed keys too
    itemKeys = rows.confirmed;
  } else {
    const generation = rows.generation + 1;
    itemKeys = renderedRows(keyPrefix, items.length, generation);
    setRows({ keys: itemKeys, confirmed: itemKeys, generation });
  }

  const keyedFormData = useMemo(
    () => itemKeys.map(({ key, order }, index) => ({ key, order, item: items[index] })),
    [itemKeys, items],
  );
  const sentRows = useRef(keyedFormData);
  // Every commit, not only one that changed the rows: a change that never reached the form, as under a custom field
  // that keeps it to itself, re-renders the rows it sent no data for, which must not outlive that render
  useLayoutEffect(() => {
    sentRows.current = keyedFormData;
  });
  const readSentRows = useCallback(() => sentRows.current, []);
  const readSentItems = useCallback(() => keyedToPlainFormData(sentRows.current), []);

  const updateKeyedFormData = useCallback((newData: KeyedFormDataType<T>[]) => {
    sentRows.current = newData;
    const keys = newData.map(({ key, order }) => ({ key, order }));
    setRows((current) => ({ ...current, keys }));
    return keyedToPlainFormData(newData);
  }, []);

  return { keyedFormData, readSentRows, readSentItems, updateKeyedFormData };
}

/** The `ArrayField` component is used to render a field in the schema that is of type `array`. It supports both normal
 * and fixed array, allowing user to add and remove elements from the array data.
 */
export default function ArrayField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FieldProps<T[], S, F>) {
  const { schema, uiSchema, fieldPath, id: fieldId, registry, formData, onChange } = props;
  const { globalFormOptions, translateString } = registry;
  // Each field's own, so a row's `itemKey` is unique beyond its array, among the rows of an array nested in it or of
  // another form, as a template that uses it as a DOM id needs; the field's id would not do, since it moves with the
  // row it is in
  const rowKeyPrefix = `rjsf-array-item-${useId()}`;
  const { keyedFormData, readSentRows, readSentItems, updateKeyedFormData } = useKeyedFormData<T>(
    rowKeyPrefix,
    formData,
  );
  const readItems = useReadFieldData(fieldPath, readSentItems);
  useWarnIfFormDataNotPassedThrough('ArrayField', fieldId, fieldPath, formData);
  const sendMove = useSendMove(fieldPath);
  // Counts the rows the handlers made, so that a row a handler adds never takes the key of one it removed in the same
  // event, whose instance React would then reuse; mutated by handlers only, so rendering stays pure
  const handlerRowCount = useRef(0);
  /** A row a handler adds next to `rows`, ordered after every one of them, as the newest */
  const newRowId = useCallback(
    (rows: readonly RowId[]): RowId => {
      handlerRowCount.current += 1;
      return { key: `${rowKeyPrefix}-added-${handlerRowCount.current}`, order: maxOrder(rows) + 1 };
    },
    [rowKeyPrefix],
  );

  /** The rows as a handler sees them: the form's current items at this path, edits made since the form last rendered
   * included, under the keys of the rows rendered or sent since, with a fresh key for an item those do not cover.
   * Outside a `Form`, the rows rendered or sent since.
   */
  const readRows = useCallback(() => {
    const rows = readSentRows();
    const items = readItems();
    if (!Array.isArray(items)) {
      return [];
    }
    return keyItems(items, (index) => rows[index], newRowId);
  }, [readItems, readSentRows, newRowId]);

  /** Sends the rows a handler built from `rows`, keying them first so a second handler in the same event starts from
   * them, and saying where each item went, so the form moves the items' errors along. Where that is, is read off the
   * rows themselves, so the errors go nowhere the items did not. A change `transformChange` refused leaves the items
   * where they were, so the rows go back to `rows`: kept, a refused reorder, which leaves the length as it was, would
   * hand each row's instance, and the state it holds, to another item. So do the rows of a change a custom parent field
   * kept, for later as a debounced `onChange` does or for good, wherever the form holds other items than the change
   * sent: a second change before the next render would key the form's items by them. Otherwise the form may hold other
   * items than the change put there: `transformChange` rewrote them, the defaults put one back, or `setFieldValue()`
   * set the field back. A row then keeps its key only where the form holds the item the change put there, as the form
   * made it, with the defaults it filled in and the extra data it omitted, so an item the form only derived keeps its
   * row. An item past the rows the change sent, as one the defaults put back, gets a row of its own, as does every
   * other item
   */
  const commitRows = useCallback(
    (rows: KeyedFormDataType<T>[], newKeyedFormData: KeyedFormDataType<T>[], sourceKeyOf?: KeyMove) => {
      const newIndexes = new Map(newKeyedFormData.map((row, index) => [row, index]));
      const value = updateKeyedFormData(newKeyedFormData);
      const newKeyOf = moveOfItems((index) => newIndexes.get(rows[index]));
      const outcome = sendMove({ value, newKeyOf, sourceKeyOf }, () => onChange(value, fieldPath));
      if (outcome === undefined) {
        if (!deepEquals(readItems(), value)) {
          updateKeyedFormData(rows);
        }
        return;
      }
      if (outcome.kind === 'refused') {
        updateKeyedFormData(rows);
        return;
      }
      const held = readItems();
      const items: T[] = Array.isArray(held) ? held : [];
      const made = outcome.kind === 'rewritten' ? outcome.edited : outcome.kept;
      const sent: unknown[] = Array.isArray(made) ? made : keyedToPlainFormData(newKeyedFormData);
      if (items.length === newKeyedFormData.length && deepEquals(items, sent)) {
        return;
      }
      const kept = keyItems(
        items,
        (index, item) => {
          const row = newKeyedFormData[index];
          return row && index < sent.length && deepEquals(item, sent[index]) ? row : undefined;
        },
        newRowId,
        newKeyedFormData,
      );
      updateKeyedFormData(kept);
    },
    [sendMove, onChange, updateKeyedFormData, fieldPath, newRowId, readItems],
  );

  /** Callback handler for when the user clicks on the add or add at index buttons. Creates a new row of keyed form data
   * either at the end of the list (when index is not specified) or inserted at the `index` when it is, adding it into
   * the state, and then returning `onChange()` with the plain form data converted from the keyed data
   *
   * @param event - The event for the click
   * @param [index] - The optional index at which to add the new data
   */
  const handleAddItem = useCallback(
    (event: ArrayButtonEvent, index?: number) => {
      if (event) {
        event.preventDefault();
      }

      const rows = readRows();
      if (!hasRoomForRow(schema, rows)) {
        return;
      }

      const newKeyedFormDataRow: KeyedFormDataType<T> = {
        ...newRowId(rows),
        item: getNewFormDataRow<T, S, F>(registry, schema, index ?? rows.length, uiSchema),
      };
      const newKeyedFormData = [...rows];
      if (index !== undefined) {
        newKeyedFormData.splice(index, 0, newKeyedFormDataRow);
      } else {
        newKeyedFormData.push(newKeyedFormDataRow);
      }
      commitRows(rows, newKeyedFormData);
    },
    [registry, schema, uiSchema, commitRows, readRows, newRowId],
  );

  /** Callback handler for when the user clicks on the copy button on an existing array element. Clones the row of
   * keyed form data at the `index` into the next position in the state, and then returning `onChange()` with the plain
   * form data converted from the keyed data
   *
   * @param index - The index at which the copy button is clicked
   */
  const handleCopyItem = useCallback(
    (event: ArrayButtonEvent, index: number) => {
      if (event) {
        event.preventDefault();
      }

      const rows = readRows();
      if (index >= rows.length || !hasRoomForRow(schema, rows)) {
        return;
      }

      const newKeyedFormDataRow: KeyedFormDataType<T> = {
        ...newRowId(rows),
        item: structuredClone(rows[index].item),
      };
      const newKeyedFormData = [...rows];
      if (index !== undefined) {
        newKeyedFormData.splice(index + 1, 0, newKeyedFormDataRow);
      } else {
        newKeyedFormData.push(newKeyedFormDataRow);
      }
      const copyKey = String(index + 1);
      commitRows(rows, newKeyedFormData, (key) => (key === copyKey ? String(index) : undefined));
    },
    [schema, commitRows, readRows, newRowId],
  );

  /** Callback handler for when the user clicks on the remove button on an existing array element. Removes the row of
   * keyed form data at the `index` in the state, and then returning `onChange()` with the plain form data converted
   * from the keyed data
   *
   * @param index - The index at which the remove button is clicked
   */
  const handleRemoveItem = useCallback(
    (event: ArrayButtonEvent, index: number) => {
      if (event) {
        event.preventDefault();
      }
      // refs #195: revalidate to ensure properly reindexing errors
      const rows = readRows();
      if (index >= rows.length) {
        return;
      }

      const newKeyedFormData = rows.filter((_, i) => i !== index);
      commitRows(rows, newKeyedFormData);
    },
    [commitRows, readRows],
  );

  /** Callback handler for when the user clicks on one of the move item buttons on an existing array element. Moves the
   * row of keyed form data at the `index` to the `newIndex` in the state, and then returning `onChange()` with the
   * plain form data converted from the keyed data
   *
   * @param index - The index of the item to move
   * @param newIndex - The index to where the item is to be moved
   */
  const handleReorderItems = useCallback(
    (event: ArrayButtonEvent, index: number, newIndex: number) => {
      event?.preventDefault();
      const rows = readRows();
      if (index >= rows.length || newIndex >= rows.length) {
        return;
      }
      // React clears `currentTarget` once dispatch ends, so a template calling this after an `await` passes the event
      // with a `null` one
      const target: HTMLElement | null | undefined = event?.currentTarget;
      target?.blur();

      function reOrderArray() {
        const newKeyedFormData = rows.slice();
        newKeyedFormData.splice(index, 1);
        newKeyedFormData.splice(newIndex, 0, rows[index]);
        return newKeyedFormData;
      }
      const newKeyedFormData = reOrderArray();
      commitRows(rows, newKeyedFormData);
    },
    [commitRows, readRows],
  );

  /** Callback handler used to deal with changing the value of the data in the array at the `index`. Calls the
   * `onChange` callback with the updated form data
   *
   * @param index - The index of the item being changed
   */
  const handleChange = useCallback(
    (value: unknown, changedFieldPath: FieldPath, newErrorSchema?: ErrorSchema<T[]>, id?: string) => {
      // A cleared item is stored as `null`, and a cleared property inside an item as `undefined`
      onChange(storedValue(value, changedFieldPath, false), changedFieldPath, newErrorSchema, id);
    },
    [onChange],
  );

  /** Callback handler used to change the value for a checkbox */
  const onSelectChange = useCallback(
    (value: unknown) => {
      onChange(value, fieldPath, undefined, fieldId);
    },
    [onChange, fieldPath, fieldId],
  );

  const mode = getArrayFieldMode<T[], S, F>(schema, uiSchema, registry);
  if (mode === 'unsupported') {
    const uiOptions = getUiOptions<T[], S, F>(uiSchema);
    const { UnsupportedFieldTemplate } = getTemplates<T[], S, F>(registry, uiOptions);

    return (
      <OwnTitleAndDescription<T[], S, F> {...props}>
        <UnsupportedFieldTemplate
          schema={schema}
          uiSchema={uiSchema}
          id={fieldId}
          reason={translateString(TranslatableString.MissingItems)}
          registry={registry}
        />
      </OwnTitleAndDescription>
    );
  }
  const arraySchema = withFallbackItems<S>(schema);
  const arrayAsMultiProps: ArrayAsFieldProps<T[], S, F> = {
    ...props,
    schema: arraySchema,
    formData,
    fieldPath,
    onSelectChange,
    htmlName: fieldPathToName(fieldPath, globalFormOptions, true),
    // The plan's, which an array widget the schema lets be empty is not, so a widget written for any theme reads it as
    // `BooleanField`'s checkbox does (#5573, #5744)
    required: props.presentation?.control ? props.presentation.control.attributes.required === true : props.required,
  };
  const arrayProps: InternalArrayFieldProps<T, S, F> = {
    ...props,
    schema: arraySchema,
    handleAddItem,
    handleCopyItem,
    handleRemoveItem,
    handleReorderItems,
    keyedFormData,
    onChange: handleChange,
  };
  switch (mode) {
    case 'multiSelect':
      // If array has enum or uniqueItems set to true, call renderMultiSelect() to render the default multiselect widget or a custom widget, if specified.
      return <ArrayAsMultiSelect<T, S, F> {...arrayAsMultiProps} />;
    case 'customWidget':
      return <ArrayAsCustomWidget<T, S, F> {...arrayAsMultiProps} />;
    case 'fixed':
      return <FixedArray<T, S, F> {...arrayProps} />;
    case 'files':
      return <ArrayAsFiles<T, S, F> {...arrayAsMultiProps} />;
    default:
      return <NormalArray<T, S, F> {...arrayProps} />;
  }
}
