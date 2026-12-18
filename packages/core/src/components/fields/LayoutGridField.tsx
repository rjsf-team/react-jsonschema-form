import type { ComponentType, ReactNode } from 'react';
import { use, useCallback, useEffect, useInsertionEffect, useMemo, useRef } from 'react';
import {
  getSharedOptionProperties,
  ADDITIONAL_PROPERTY_FLAG,
  getByPath,
  hasSchemaMarker,
  toPath,
  deepEquals,
  getDiscriminatorFieldFromSchema,
  getItemSchema,
  getPrefixLength,
  getTemplates,
  getTestIds,
  getPropertySchema,
  getRenderedOptionSchema,
  rendersOwnFieldBesideOption,
  getUiOptions,
  getXxxOfKey,
  hashObject,
  isComponentType,
  isDecidedByData,
  describeUnresolvedComponent,
  isObject,
  isPlainObject,
  isSchemaObject,
  logOnce,
  lookupFromFormContext,
  LOOKUP_MAP_NAME,
  PROPERTIES_KEY,
  READONLY_KEY,
  resolveUiSchema,
  toFieldPath,
  fieldPathEndsWithIndex,
  fieldPathToList,
  fieldPathToId,
  UI_FIELD_KEY,
  UI_OPTIONS_KEY,
  ITEMS_KEY,
} from '@rjsf/utils';
import type {
  FieldProps,
  FieldPath,
  FormContextType,
  GenericObjectType,
  RJSFSchema,
  Registry,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
} from '@rjsf/utils';

import fieldLabelForLog from '../../fieldLabelForLog.ts';
import useSendBlur from '../../hooks/useSendBlur.ts';
import useUiState from '../../hooks/useUiState.ts';
import { optionsMayDisagreeAbout, shownSelection } from '../uiState.ts';
import type { UiState } from '../uiState.ts';
import AdditionalEntryContext from './AdditionalEntryContext.ts';
import {
  allowsNoValue,
  declaresItems,
  declaresProperty,
  ownValueRejectedAt,
  storedValue,
  subschemaOf,
  withoutAdditionalFlag,
  withoutOptionalControls,
} from './fieldWidgetUtils.ts';
import { lookUpUiField } from './namedField.ts';
import OwnValueKeptContext from './OwnValueKeptContext.ts';
import { schemaFieldRendersNoField } from './SchemaField.tsx';
import ShownOptionContext from './ShownOptionContext.ts';
import type { ShownOption } from './ShownOptionContext.ts';
import TemplateWarnEntryContext, { templateWarnEntry } from './TemplateWarnEntryContext.ts';

/** The enumeration of the three different Layout GridTemplate type values
 */
export const GridType = {
  ROW: 'ui:row',
  COLUMN: 'ui:col',
  COLUMNS: 'ui:columns',
  CONDITION: 'ui:condition',
} as const;
export type GridType = (typeof GridType)[keyof typeof GridType];

/** The enumeration of the different operators within a condition
 */
export const Operators = {
  ALL: 'all',
  SOME: 'some',
  NONE: 'none',
} as const;
export type Operators = (typeof Operators)[keyof typeof Operators];

export interface GridProps extends GenericObjectType {
  /** The optional operator to use when comparing a field's value with the expected value for `GridType.CONDITION`
   */
  operator?: Operators;
  /** The optional name of the field from which to get the value for `GridType.CONDITION`
   */
  field?: string;
  /** The optional expected value against which to compare the field's value using the `operator`
   */
  value?: unknown;
}

export type GridSchemaType = Partial<Record<GridType, object>>;

/** The types which comprise the possibilities for the `layoutGridSchema` prop
 */
export type LayoutGridSchemaType = GridSchemaType | GenericObjectType | string;

export interface LayoutGridFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> extends FieldProps<T, S, F> {
  /** Optional string or object used to describe the current level of the `LayoutGridField`
   */
  layoutGridSchema?: LayoutGridSchemaType;
}

/** The regular expression that is used to detect whether a string contains a lookup key
 */
export const LOOKUP_REGEX = /^\$lookup=(.+)/;

/** The constant representing the main layout grid schema option name in the `uiSchema`
 */
export const LAYOUT_GRID_UI_OPTION = 'layoutGrid';

/** The constant representing the main layout grid schema option name in the `uiSchema`
 */
export const LAYOUT_GRID_OPTION = `ui:${LAYOUT_GRID_UI_OPTION}`;

/** Type used to return whether a oneOf/anyOf has a discriminator */
interface OneOfOptionsInfoType {
  hasDiscriminator: boolean;
}

/** What a cell rendered in a form reads the option shown from */
interface OptionsShown {
  /** The options a `SchemaField` renders, which beside the grid are those at the grid's own path */
  beside: ShownOption | undefined;
  /** The form's option selections, for options no `SchemaField` renders */
  uiState: UiState;
}

/** What an edit in a cell records in the form's store for options it was read through, as `SchemaField` records an
 * edit inside or beside an option
 */
type CellSelection = (uiState: UiState) => void;

/** Type used to represent a React-based rendering component */
type RenderComponent = ComponentType<GenericObjectType>;

/** Type used to determine what are the UIComponent and props from the grid schema */
interface UIComponentPropsType {
  /** The name of the component */
  name: string;
  /** The render component if specified */
  UIComponent: RenderComponent | null;
  /** Any uiProps associated with the render component */
  uiProps: GenericObjectType;
  /** The special case where the component is immediately rendered */
  rendered: ReactNode;
}

/** Returns either the `value` if it is non-nullish or the fallback
 *
 * @param [value] - The potential value to return if it is non-nullish
 * @param [fallback] - The fallback value to return if `value` is nullish
 * @returns - `value` if it is non-nullish otherwise `fallback`
 */
function getNonNullishValue<T = unknown>(value?: T, fallback?: T): T | undefined {
  return value ?? fallback;
}

/** Detects if a `str` is made up entirely of numeric characters
 *
 * @param str - The string to check to see if it is a numeric index
 * @return - True if the string consists entirely of numeric characters
 */
function isNumericIndex(str: string) {
  return /^\d+?$/.test(str); // Matches positive integers
}

const LAYOUT_GRID_FIELD_TEST_IDS = getTestIds();

/** Computes the uiSchema for the field with `name` from the `uiProps` and `uiSchema` provided. The field UI Schema
 * holds the field's own options, with the `uiProps` over them, but not the `ui:globalOptions`, which the field reads
 * from the registry as every other field does. When the `forceReadonly` flag is true, then the field UI Schema is
 * updated to make "readonly" be true. When the `schemaReadonly` flag is true AND the field UI Schema does NOT have
 * the flag already provided, then we also make "readonly" true. We always make sure to return the final value of the
 * field UI Schema's "readonly" flag as `uiReadonly` along with the `fieldUiSchema` in the return value.
 *
 * @param field - The name of the field to pull the existing UI Schema for
 * @param uiProps - Any props that should be put into the field's uiSchema
 * @param [uiSchema] - The optional UI Schema from which to get the UI schema for the field
 * @param [schemaReadonly] - Optional flag indicating whether the schema indicates the field is readonly
 * @param [forceReadonly] - Optional flag indicating whether the Form itself is in readonly mode
 */
export function computeFieldUiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  field: string,
  uiProps: GenericObjectType,
  uiSchema?: UiSchema<T, S, F>,
  schemaReadonly?: boolean,
  forceReadonly?: boolean,
) {
  // `required` is deliberately excluded from the grid config's own `uiProps` propagated here: unlike the rest of
  // `uiProps`, it also has to be seen by getUiRequiredErrorSchema() for validation, which only ever sees a field's own
  // uiSchema, so a grid-level default would make the required indicator and schema validation disagree
  const { required: _uiPropsRequired, ...restUiProps } = uiProps;
  // This reads the caller's uiSchema before `resolveUiSchema()` has normalized it, so neither value is known to be an
  // object yet; spreading a non-object would scatter its characters or digits as keys
  const rawLocalUiSchema = getByPath<UiSchema<T, S, F> | undefined>(uiSchema, toPath(field));
  const localUiSchema = isObject(rawLocalUiSchema) ? rawLocalUiSchema : undefined;
  const rawLocalUiOptions = localUiSchema?.[UI_OPTIONS_KEY];
  const localUiOptions = {
    ...(isObject(rawLocalUiOptions) ? rawLocalUiOptions : {}),
    ...restUiProps,
  };
  const fieldUiSchema: UiSchema<T, S, F> = localUiSchema ? { ...localUiSchema } : {};
  if (Object.keys(localUiOptions).length > 0) {
    fieldUiSchema[UI_OPTIONS_KEY] = localUiOptions;
  }
  let { readonly: uiReadonly } = getUiOptions<T, S, F>(fieldUiSchema);
  if (forceReadonly === true || (uiReadonly === undefined && schemaReadonly === true)) {
    // If we are forcing all widgets to be readonly, OR the schema indicates it is readonly AND the uiSchema does not
    // have an overriding value, then update the uiSchema to set readonly to true. Doing this will
    uiReadonly = true;
    const fieldUiOptions = fieldUiSchema[UI_OPTIONS_KEY];
    if (fieldUiOptions && READONLY_KEY in fieldUiOptions) {
      // If the local options has the key value provided in it, then set that one to true
      fieldUiOptions[READONLY_KEY] = true;
    } else {
      // otherwise set the `ui:` version
      fieldUiSchema[`ui:${READONLY_KEY}`] = true;
    }
  }
  return { fieldUiSchema, uiReadonly };
}

/** Orders two values the way `Array.prototype.sort()` does without a compare function: by their string forms, in
 * UTF-16 code unit order.
 */
function compareAsStrings(a: unknown, b: unknown): number {
  const left = String(a);
  const right = String(b);
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

/** Given an `operator`, `datum` and `value` determines whether this condition is considered matching. Matching
 * depends on the `operator`. The `datum` and `value` are converted into arrays if they aren't already and then the
 * contents of the two arrays are compared using the `operator`. When `operator` is All, then the two arrays must be
 * equal to match. When `operator` is SOME then the intersection of the two arrays must have at least one value in
 * common to match. When `operator` is NONE then the intersection of the two arrays must not have any values in common
 * to match.
 *
 * @param [operator] - The optional operator for the condition
 * @param [datum] - The optional datum for the condition, this can be an item or a list of items of type unknown
 * @param [value='$0m3tH1nG Un3xP3cT3d'] The optional value for the condition, defaulting to a highly unlikely value
 *        to avoid comparing two undefined elements when `value` was forgotten in the condition definition.
 *        This can be an item or a list of items of type unknown
 * @returns - True if the condition matches, false otherwise
 */
export function conditionMatches(
  operator?: Operators,
  datum?: unknown,
  value: unknown = '$0m3tH1nG Un3xP3cT3d',
): boolean {
  const data = [datum].flat().sort(compareAsStrings);
  const values = [value].flat().sort(compareAsStrings);
  switch (operator) {
    case Operators.ALL:
      return deepEquals(data, values);
    case Operators.SOME:
      return data.some((entry) => values.includes(entry));
    case Operators.NONE:
      return !data.some((entry) => values.includes(entry));
    default:
      return false;
  }
}

/** From within the `layoutGridSchema` finds the `children` and any extra `gridProps` from the object keyed by
 * `schemaKey`. If the `children` contains extra `gridProps` and those props contain a `className` string, try to
 * lookup whether that `className` has a replacement value in the `registry` using the `FORM_CONTEXT_LOOKUP_BASE`.
 * When the `className` value contains multiple classNames separated by a space, the lookup will look for a
 * replacement value for each `className` and combine them into one.
 *
 * @param layoutGridSchema - The GridSchemaType instance from which to obtain the `schemaKey` children and extra props
 * @param schemaKey - A `GridType` value, used to get the children and extra props from within the `layoutGridSchema`
 * @param registry - The `@rjsf` Registry from which to look up `classNames` if they are present in the extra props
 * @returns - An object containing the list of `LayoutGridSchemaType` `children` and any extra `gridProps`
 * @throws - A `TypeError` when the `children` is not an array
 */
export function findChildrenAndProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  layoutGridSchema: GridSchemaType,
  schemaKey: GridType,
  registry: Registry<T, S, F>,
): { children: LayoutGridSchemaType[]; gridProps: GridProps } {
  let gridProps: GridProps = {};
  let children: unknown = layoutGridSchema[schemaKey];
  if (isPlainObject(children)) {
    const { children: elements, className: toMapClassNames, ...otherProps } = children;
    children = elements;
    if (typeof toMapClassNames === 'string' && toMapClassNames) {
      const classes = toMapClassNames.split(' ');
      const className = classes.map((ele) => lookupFromFormContext<T, S, F>(registry, ele, ele)).join(' ');
      gridProps = { ...otherProps, className };
    } else {
      gridProps = otherProps;
    }
  }
  if (!Array.isArray(children)) {
    throw new TypeError(`Expected array for "${schemaKey}" in ${JSON.stringify(layoutGridSchema)}`);
  }
  // An `undefined` or `false` cell, such as a conditional one a layout built in code leaves out, is no cell: handed on,
  // an `undefined` one would read as a grid handed no layout and render the grid's own layout inside itself
  return { children: children.filter((child) => child !== undefined && child !== false), gridProps };
}

/** Computes the `rawSchema` and array `index` for a `schema` and a `potentialIndex`. If the `schema` is of type
 * array, has an `ITEMS_KEY` or `prefixItems` element and `potentialIndex` represents a numeric value, the schema is
 * checked to see if it is a tuple, through `prefixItems` or an array `ITEMS_KEY`. If it is AND the `potentialIndex`th
 * position is available, it is used as the `rawSchema`, otherwise the schema of the items past the tuple is (the `items`
 * beside `prefixItems`, or the `additionalItems` beside a tuple `items`), as `ArrayField` renders them, flagged by
 * `isAdditionalItem` so the caller can treat one that resolves to the empty schema as no schema, or no `rawSchema`
 * where that isn't a schema. If the schema is no tuple, its `ITEMS_KEY` element is used as the `rawSchema`. In either
 * case, the numeric `index` is returned so the caller can record the path segment as a number, addressing an array
 * element rather than an object key. If the `schema` does not represent an array or the `potentialIndex` is not a
 * numeric value, then all are returned as undefined.
 *
 * @param schema - The schema to check for an array item schema
 * @param potentialIndex - A string containing a potential index
 * @returns - An object containing the numeric `index` of an array item, its `rawSchema` where one describes it and
 *            whether that is the schema of the items past a tuple, otherwise all undefined
 */
export function computeArraySchemasIfPresent<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S | undefined,
  potentialIndex: string,
): {
  rawSchema?: S;
  index?: number;
  isAdditionalItem?: boolean;
} {
  let rawSchema: S | undefined;
  let index: number | undefined;
  let isAdditionalItem: boolean | undefined;
  if (isNumericIndex(potentialIndex) && schema && schema?.type === 'array' && declaresItems<S>(schema)) {
    index = Number(potentialIndex);
    const items = schema[ITEMS_KEY];
    if (Array.isArray(schema.prefixItems) || Array.isArray(items)) {
      const itemSchema = getItemSchema<S>(schema, index);
      if (index < getPrefixLength<S>(schema)) {
        rawSchema = itemSchema as S;
      } else if (isSchemaObject<S>(itemSchema)) {
        rawSchema = itemSchema;
        isAdditionalItem = true;
      }
    } else {
      rawSchema = items as S;
    }
  }
  return { rawSchema, index, isAdditionalItem };
}

/** Returns the schema to read `key` from: `schema` where it has no oneOf/anyOf, or where its field renders beside the
 * option (see `rendersOwnFieldBesideOption()`) and it declares `key`, else the option selected for `data`, as it is
 * rendered, with the `required` and `type` of the schema offering it. Any other field, such as an array's, renders only
 * the option, merged with the schema, so even what the schema declares, such as its `items`, is read from there. A
 * property YAML leaves empty or code leaves `undefined` declares nothing. A stub `retrieveSchema()` made for an extra key
 * says only what the data holds, so what the option declares comes first, and the stub stands for a key the option leaves
 * undeclared.
 *
 * With `shown`, options show the option the form shows, see `shownSelection()`, and options `SchemaField` renders
 * beside the grid, discriminated or not, render what they hold themselves, so nothing is read from them.
 *
 * @param schemaUtils - The `SchemaUtilsType` used to find the selected option
 * @param schema - The schema, retrieved for `data`
 * @param key - The key to read
 * @param data - The data of `schema`
 * @param fieldPath - The path of `schema`'s field
 * @param [shown] - The options shown, which a cell rendered in a form reads
 * @returns - The schema to read `key` from, or undefined where no option is selected, and what an edit in the cell
 *            records of the options read, see `CellSelection`, and whether that option is one the discriminator's value
 *            switched to, see `heldOption()`
 */
function schemaHolding<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  schema: S,
  key: string,
  data: T | undefined,
  fieldPath: FieldPath,
  shown?: OptionsShown,
): { holder: S | undefined; selection?: CellSelection; isSwitch?: boolean } {
  const xxx = getXxxOfKey<S>(schema);
  if (!xxx) {
    return { holder: schema };
  }
  const properties: NonNullable<S['properties']> = schema[PROPERTIES_KEY] ?? {};
  const discriminator = getDiscriminatorFieldFromSchema<S>(schema);
  const beside = shown?.beside?.fieldPath === fieldPath ? shown.beside : undefined;
  const readsSelection = shown !== undefined && !beside;
  // An edit to a property of the object's own other than the discriminator is released where the options can disagree
  // about it, and otherwise keeps the option shown, as `SchemaField`'s `editOwnProperty()` does. Worked out on the
  // edit, since nothing the cell renders reads it
  const editOwnProperty = (uiState: UiState) => {
    const at = shownSelection<T, S, F>(schemaUtils, schema, xxx, data, fieldPath, uiState, discriminator);
    if (!at) {
      return;
    }
    if (key !== discriminator && optionsMayDisagreeAbout<S>(at.options, key)) {
      uiState.release(fieldPath, at.list);
    } else {
      const pick = uiState.selection(fieldPath, at.list)?.pick;
      uiState.keep(fieldPath, at.list, at.index, data, pick, at.options.length, discriminator);
    }
  };
  const ownProperty = () => ({ holder: schema, selection: readsSelection ? editOwnProperty : undefined });
  if (
    rendersOwnFieldBesideOption<S>(schema) &&
    declaresProperty<S>(properties, key) &&
    getByPath(properties, key) != null
  ) {
    return ownProperty();
  }
  const shownAt = readsSelection
    ? shownSelection<T, S, F>(schemaUtils, schema, xxx, data, fieldPath, shown.uiState, discriminator)
    : undefined;
  let selected: S | undefined;
  if (beside) {
    selected = beside.options[beside.selectedOption] as S | undefined;
  } else if (shownAt) {
    selected = shownAt.options[shownAt.index];
  } else {
    selected = schemaUtils.findSelectedOptionInXxxOf(schema, key, xxx, data);
  }
  const isStubOnly = Object.hasOwn(properties, key) && getByPath(selected?.[PROPERTIES_KEY], key) == null;
  if (isStubOnly) {
    return ownProperty();
  }
  const pick = shownAt && shown?.uiState.selection(fieldPath, shownAt.list)?.pick;
  return {
    holder: !beside && selected ? getRenderedOptionSchema<S>(schema, selected) : undefined,
    selection:
      shownAt &&
      ((uiState: UiState) =>
        uiState.keep(fieldPath, shownAt.list, shownAt.index, data, pick, shownAt.options.length, discriminator)),
    isSwitch: shownAt?.isSwitch,
  };
}

/** Given a `dottedPath` to a field in the `initialSchema`, iterate through each individual path in the schema until
 * the leaf path is found and returned (along with whether that leaf path `isRequired`) OR no schema exists for an
 * element in the path. If the leaf schema element happens to be a oneOf/anyOf then also return whether it has a
 * discriminator.
 *
 * @param registry - The registry
 * @param dottedPath - The dotted-path to the field for which to get the schema
 * @param initialSchema - The initial schema to start the search from
 * @param formData - The formData, useful for resolving a oneOf/anyOf selection in the path hierarchy
 * @param initialFieldIdPath - The initial fieldPath to start the search from
 * @param [shown] - The options shown, see `schemaHolding()`
 * @returns - An object containing the destination schema, isRequired and isReadonly flags for the field, whether
 *            a oneOf/anyOf has a discriminator and, with `shown`, what an edit in the cell records of the options read on
 *            the way, and which of those records a switch the discriminator's value made, for the cell to record as it
 *            commits
 */
export function getSchemaDetailsForField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  registry: Registry<T, S, F>,
  dottedPath: string,
  initialSchema: S,
  formData: FieldProps<T, S, F>['formData'],
  initialFieldPath: FieldPath,
  shown?: OptionsShown,
): {
  schema?: S;
  isRequired: boolean;
  isReadonly?: boolean;
  optionsInfo?: OneOfOptionsInfoType;
  fieldPath: FieldPath;
  selections?: CellSelection[];
  switches?: CellSelection[];
  ownValueRejected?: boolean;
} {
  const selections: CellSelection[] = [];
  const switches: CellSelection[] = [];
  const holding = (holderSchema: S, key: string, data: T | undefined, path: FieldPath) => {
    const { holder, selection, isSwitch } = schemaHolding<T, S, F>(
      registry.schemaUtils,
      holderSchema,
      key,
      data,
      path,
      shown,
    );
    if (selection) {
      selections.push(selection);
      if (isSwitch) {
        switches.push(selection);
      }
    }
    return holder;
  };
  const { schemaUtils } = registry;
  let rawSchema: S = initialSchema;
  let fieldPath = initialFieldPath;
  const parts: string[] = dottedPath.split('.');
  const leafPath: string | undefined = parts.pop(); // pop off the last element in the list as the leaf
  // An empty path names no field, so it finds no schema rather than the parent's, which a cell would render inside itself
  // Stubbed with the option shown beside the grid, as `SchemaField` stubs the grid's schema, so a key the option renders
  // is left to it
  const besideOption = shown?.beside?.fieldPath === initialFieldPath ? shown.beside.selectedOption : undefined;
  let schema: S | undefined = dottedPath
    ? schemaUtils.retrieveSchema(rawSchema, formData, false, besideOption)
    : undefined;
  let innerData = formData;
  let isReadonly: boolean | undefined = schema?.readOnly;

  // For all the remaining path parts
  parts.forEach((part) => {
    // dive into the current schema, or the option holding the part, and get the schema for the next part
    const holder = schema && holding(schema, part, innerData, fieldPath);
    isReadonly = getNonNullishValue(holder?.readOnly, isReadonly);
    const result = computeArraySchemasIfPresent<S>(holder, part);
    rawSchema = result.rawSchema ?? getPropertySchema<S>(holder, part);
    fieldPath = toFieldPath(result.index ?? part, fieldPath);
    // Now drill into the innerData for the part
    innerData = getByPath<T>(innerData, part);
    // Resolve any `$ref`s for the current rawSchema
    schema = schemaUtils.retrieveSchema(rawSchema, innerData);
    isReadonly = getNonNullishValue(schema.readOnly, isReadonly);
  });

  let optionsInfo: OneOfOptionsInfoType | undefined;
  let isRequired = false;
  let ownValueRejected = false;
  // retrieveSchema will return an empty schema in the worst case scenario, convert it to undefined
  if (!schema || Object.keys(schema).length === 0) {
    schema = undefined;
  }
  if (schema && leafPath) {
    // When we have both a schema and a leafPath...
    const holder = holding(schema, leafPath, innerData, fieldPath);
    schema = holder;
    isReadonly = getNonNullishValue(schema?.readOnly, isReadonly);
    isRequired = Array.isArray(schema?.required) && schema.required.includes(leafPath);
    const result = computeArraySchemasIfPresent<S>(schema, leafPath);
    fieldPath = toFieldPath(result.index ?? leafPath, fieldPath);
    if (result.rawSchema !== undefined) {
      // An array hands its items out as written, so items written as a `$ref` are retrieved for the item's data
      schema = schemaUtils.retrieveSchema(result.rawSchema, getByPath<T>(innerData, leafPath));
      // An `additionalItems` that resolves to the empty schema gives no schema, as a missing one does, so the cell
      // falls back to its `render`; the parts above the leaf treat an empty schema the same way
      if (result.isAdditionalItem && Object.keys(schema).length === 0) {
        schema = undefined;
      }
    } else {
      // Now grab the schema from the leafPath of the current schema properties, by own key, so a leaf named like an
      // `Object.prototype` member that the schema doesn't declare finds no schema rather than the inherited function
      const declared: unknown = getByPath(schema?.[PROPERTIES_KEY], leafPath);
      // Resolve any `$ref`s for the current schema; a `false` is read as the `{ not: {} }` it is retrieved as, so the
      // cell renders as a property that allows no value does
      ownValueRejected = holder !== undefined && ownValueRejectedAt<T, S, F>(schemaUtils, holder, innerData, leafPath);
      schema =
        typeof declared === 'boolean' || isSchemaObject<S>(declared)
          ? schemaUtils.retrieveSchema(subschemaOf<S>(declared))
          : undefined;
    }
    isReadonly = getNonNullishValue(schema?.readOnly, isReadonly);
    const optionsKey = schema && getXxxOfKey<S>(schema);
    if (schema && optionsKey) {
      // Note whether a schema with a oneOf/anyOf has a discriminator
      const discriminator = getDiscriminatorFieldFromSchema(schema);
      optionsInfo = { hasDiscriminator: !!discriminator };
    }
  }

  return {
    schema,
    isRequired,
    isReadonly,
    optionsInfo,
    fieldPath,
    selections: shown && selections,
    switches: shown && switches,
    // Left out where it is false, as the cell has nothing to tell its field then
    ownValueRejected: ownValueRejected || undefined,
  };
}

/** Gets the custom render component from the `render`, by either determining that it is already a component, which
 * `memo()`, `forwardRef()` and `lazy()` return as an object rather than a function, or that it is a name that can be
 * used to look up the component in the registry. If no component can be found, null is returned.
 *
 * @param render - The potential render component or lookup name to one
 * @param registry - The `@rjsf` Registry from which to look up `classNames` if they are present in the extra props
 * @returns - Either a render component if available, or null if not
 */
export function getCustomRenderComponent<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(render: unknown, registry: Registry<T, S, F>): RenderComponent | null {
  const customRenderer = lookUpRender<T, S, F>(render, registry);
  return isComponentType<unknown>(customRenderer) ? customRenderer : null;
}

/** Looks up what a cell's `render` refers to: the value in the lookup map when it is a name, otherwise the `render`
 * itself
 *
 * @param render - The `render` the cell gives
 * @param registry - The `@rjsf` Registry whose `formContext` holds the lookup map
 * @returns - The value the `render` refers to, which is not necessarily a component
 */
function lookUpRender<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(render: unknown, registry: Registry<T, S, F>): unknown {
  return typeof render === 'string' ? lookupFromFormContext<T, S, F>(registry, render) : render;
}

/** Gets the name of the field a layout cell renders: the cell itself, or the `name` of a cell object. A JSON layout can
 * name a field by a number, which names the same property as its string; any other value names no field.
 *
 * @param cell - A cell of a layout grid's `children`
 * @returns - The name of the field the cell renders, or `''` when it names none
 */
function cellFieldName(cell: unknown): string {
  const name = isObject(cell) ? cell.name : cell;
  return typeof name === 'string' || typeof name === 'number' ? String(name) : '';
}

/** Extract the `name`, and optional `render` and all other props from the `gridSchema`. We look up the `render` to
 * see if can be resolved to a UIComponent. If `name` does not exist and there is an optional `render` UIComponent, we
 * set the `rendered` component with only specified props for that component in the object.
 *
 * @param registry - The `@rjsf` Registry from which to look up `classNames` if they are present in the extra props
 * @param gridSchema - The string or object that represents the configuration for the grid field
 * @returns - The UIComponentPropsType computed from the gridSchema
 */
export function computeUIComponentPropsFromGridSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(registry: Registry<T, S, F>, gridSchema?: string | GenericObjectType): UIComponentPropsType {
  const name = cellFieldName(gridSchema);
  let UIComponent: RenderComponent | null = null;
  let uiProps: GenericObjectType = {};
  let rendered: ReactNode | undefined;
  if (isObject(gridSchema)) {
    const { name: _name, render, ...innerProps } = gridSchema;
    uiProps = innerProps;
    // Transform any `$lookup=` in the uiProps props with the appropriate value
    Object.entries(uiProps).forEach(([key, prop]) => {
      if (typeof prop === 'string') {
        const match: string[] | null = LOOKUP_REGEX.exec(prop);
        if (Array.isArray(match) && match.length > 1) {
          const lookupName = match[1];
          uiProps[key] = lookupFromFormContext(registry, lookupName, lookupName);
        }
      }
    });
    UIComponent = getCustomRenderComponent<T, S, F>(render, registry);
    if (!name && UIComponent) {
      rendered = <UIComponent {...innerProps} data-testid={LAYOUT_GRID_FIELD_TEST_IDS.uiComponent} />;
    }
  }
  return { name, UIComponent, uiProps, rendered };
}

/**
 * The props for the LayoutGridFieldChildren component.
 */
type LayoutGridFieldChildrenProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = LayoutGridFieldProps<T, S, F> & {
  /** The list of strings or objects that represents the configurations for the children fields */
  childrenLayoutGridSchemaId: LayoutGridSchemaType[];
};

/** Iterates through all the `childrenLayoutGridSchemaId`, rendering a nested `LayoutGridField` for each item in the
 * list, passing all the props for the current `LayoutGridField` along, updating the `schema` by calling
 * `retrieveSchema()` on it to resolve any `$ref`s. In addition to the updated `schema`, each item in
 * `childrenLayoutGridSchemaId` is passed as `layoutGridSchema`.
 *
 * @returns - The nested `LayoutGridField`s
 */
function LayoutGridFieldChildren<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: LayoutGridFieldChildrenProps<T, S, F>) {
  const { childrenLayoutGridSchemaId, ...layoutGridFieldProps } = props;
  const { registry, schema: rawSchema, formData } = layoutGridFieldProps;
  const { schemaUtils } = registry;
  const schema = schemaUtils.retrieveSchema(rawSchema, formData);
  // A falsy cell, such as an empty `null` or `''` one, is keyed by its index, since those hash alike, wrapped in an array
  // so it can't hash as a number cell does. An empty cell renders nothing, so a conditional cell ahead of it shifting its
  // index remounts nothing, while any other cell keeps its key
  return childrenLayoutGridSchemaId.map((layoutGridSchema, i) => (
    <LayoutGridField<T, S, F>
      {...layoutGridFieldProps}
      key={`layoutGrid-${hashObject(layoutGridSchema || [i])}`}
      schema={schema}
      layoutGridSchema={layoutGridSchema}
    />
  ));
}

/**
 * Describes the props for LayoutGridCondition, LayoutGridCol, LayoutGridColumns, and LayoutGridRow. This is typically
 * the original props passed through from the nearest ancestor LayoutGridField, plus the layoutGridSchema for the
 * current node.
 */
type LayoutFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = LayoutGridFieldProps<T, S, F> & {
  /**  The string or object that represents the configuration for the grid field */
  layoutGridSchema: GridSchemaType;
};

/** Renders the `children` of the `GridType.CONDITION` if it passes. The `layoutGridSchema` for the
 * `GridType.CONDITION` is separated into the `children` and other `gridProps`. The `gridProps` are used to extract
 * the `operator`, `field` and `value` of the condition. If the condition matches, then all of the `children` are
 * rendered, otherwise null is returned.
 *
 * @returns - The rendered the children for the `GridType.CONDITION` or null
 */
function LayoutGridCondition<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: LayoutFieldProps<T, S, F>) {
  const { layoutGridSchema, ...layoutGridFieldProps } = props;
  const { formData, registry, id, fieldPath } = layoutGridFieldProps;
  const { children, gridProps } = findChildrenAndProps<T, S, F>(layoutGridSchema, GridType.CONDITION, registry);
  const { operator, field, value } = gridProps;
  // A JSON layout can hold any value here, though `GridProps` types it as a string
  const fieldName: unknown = field;
  if (fieldName === '' || (typeof fieldName !== 'string' && typeof fieldName !== 'number')) {
    logOnce(
      `${LAYOUT_GRID_OPTION} ${GridType.CONDITION} in ${fieldLabelForLog(id, fieldPath)} names no field, so it renders ` +
        'nothing.',
      { id: 'layout-grid-renders-nothing' },
    );
    return null;
  }
  const fieldData = getByPath(formData, toPath(String(fieldName)), null);
  if (conditionMatches(operator, fieldData, value)) {
    return <LayoutGridFieldChildren {...layoutGridFieldProps} childrenLayoutGridSchemaId={children} />;
  }
  return null;
}

/** The options shown, which a cell reads its field by, and the form's store an edit in it keeps a selection in */
function useOptionsShown(): OptionsShown {
  const beside = use(ShownOptionContext);
  // shortcut: unsubscribed, so a cell misses a selection change that leaves the data as it was, which only a selector
  // rendered at the same path below the grid makes; subscribe as `useShownOption()` does if a layout needs both
  const { uiState } = useUiState();
  return useMemo(() => ({ beside, uiState }), [beside, uiState]);
}

/** Gets the id of the first field among a column's `children`, which tells one column's `span` warnings apart from
 * another's in the same grid. A column whose children name no field, only nested grids or `render`s, gets the id of
 * the field whose layout grid holds it.
 *
 * @param children - The column's `children` from its `layoutGridSchema`
 * @param props - The props of the column, whose `registry`, `schema`, `formData` and `fieldPath` locate the field
 * @param shown - The options shown, as its cells read them
 * @returns - The id the column's first field renders with, or the grid's own id when it names no field
 */
function columnFieldId<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(children: LayoutGridSchemaType[], props: LayoutGridFieldProps<T, S, F>, shown: OptionsShown) {
  const { registry, schema, formData, fieldPath, id } = props;
  for (const child of children) {
    // A name the schema doesn't hold, such as a `render` cell's, renders no field
    const details = getSchemaDetailsForField<T, S, F>(
      registry,
      cellFieldName(child),
      schema,
      formData,
      fieldPath,
      shown,
    );
    if (details.schema) {
      return fieldPathToId(details.fieldPath, registry.globalFormOptions);
    }
  }
  return id;
}

/** Renders a `GridTemplate` as an item. The `layoutGridSchema` for the `GridType.COLUMN` is separated into the
 * `children` and other `gridProps`. The `gridProps` will be spread onto the outer `GridTemplate`. Inside the
 * `GridTemplate` all the `children` are rendered.
 *
 * @returns - The rendered `GridTemplate` containing the children for the `GridType.COLUMN`
 */
function LayoutGridCol<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: LayoutFieldProps<T, S, F>) {
  const { layoutGridSchema, ...layoutGridFieldProps } = props;
  const { registry, uiSchema } = layoutGridFieldProps;
  const { children, gridProps } = findChildrenAndProps<T, S, F>(layoutGridSchema, GridType.COLUMN, registry);
  const shown = useOptionsShown();
  const uiOptions = getUiOptions<T, S, F>(uiSchema);
  const { GridTemplate } = getTemplates<T, S, F>(registry, uiOptions);

  return (
    <GridTemplate
      column
      fieldId={columnFieldId<T, S, F>(children, layoutGridFieldProps, shown)}
      data-testid={LAYOUT_GRID_FIELD_TEST_IDS.col}
      {...gridProps}
    >
      <LayoutGridFieldChildren {...layoutGridFieldProps} childrenLayoutGridSchemaId={children} />
    </GridTemplate>
  );
}

/** Renders a `GridTemplate` as an item. The `layoutGridSchema` for the `GridType.COLUMNS` is separated into the
 *  `children` and other `gridProps`. The `children` is iterated on and `gridProps` will be spread onto the outer
 *  `GridTemplate`. Each child will have their own rendered `GridTemplate`.
 *
 * @returns - The rendered `GridTemplate` containing the children for the `GridType.COLUMNS`
 */
function LayoutGridColumns<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: LayoutFieldProps<T, S, F>) {
  const { layoutGridSchema, ...layoutGridFieldProps } = props;

  const { registry, uiSchema } = layoutGridFieldProps;
  const { children, gridProps } = findChildrenAndProps<T, S, F>(layoutGridSchema, GridType.COLUMNS, registry);
  const shown = useOptionsShown();
  const uiOptions = getUiOptions<T, S, F>(uiSchema);
  const { GridTemplate } = getTemplates<T, S, F>(registry, uiOptions);

  // Keyed as `LayoutGridFieldChildren` keys a cell
  return children.map((child, i) => (
    <GridTemplate
      column
      fieldId={columnFieldId<T, S, F>([child], layoutGridFieldProps, shown)}
      key={`column-${hashObject(child || [i])}`}
      data-testid={LAYOUT_GRID_FIELD_TEST_IDS.col}
      {...gridProps}
    >
      <LayoutGridFieldChildren {...layoutGridFieldProps} childrenLayoutGridSchemaId={[child]} />
    </GridTemplate>
  ));
}

/** Renders a `GridTemplate` as a container. The `layoutGridSchema` for the `GridType.ROW` is separated into the
 * `children` and other `gridProps`. The `gridProps` will be spread onto the outer `GridTemplate`. Inside of the
 * `GridTemplate` all of the `children` are rendered.
 *
 * @returns - The rendered `GridTemplate` containing the children for the `GridType.ROW`
 */
function LayoutGridRow<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: LayoutFieldProps<T, S, F>) {
  const { layoutGridSchema, ...layoutGridFieldProps } = props;

  const { registry, uiSchema, id, fieldPath } = layoutGridFieldProps;
  const { children, gridProps } = findChildrenAndProps<T, S, F>(layoutGridSchema, GridType.ROW, registry);
  const uiOptions = getUiOptions<T, S, F>(uiSchema);
  const { GridTemplate } = getTemplates<T, S, F>(registry, uiOptions);
  const { span, ...rowGridProps } = gridProps;
  const entryAbove = use(TemplateWarnEntryContext);
  if (span !== undefined) {
    const entry = templateWarnEntry(entryAbove, false, fieldPath, registry.globalFormOptions);
    logOnce(
      `span on a ui:row in ${entry.label()} is ignored, ` +
        'since span sizes a ui:col or ui:columns rather than a row.',
      { id: 'row-span-ignored' },
    );
  }

  return (
    <GridTemplate fieldId={id} {...rowGridProps} data-testid={LAYOUT_GRID_FIELD_TEST_IDS.row}>
      <LayoutGridFieldChildren {...layoutGridFieldProps} childrenLayoutGridSchemaId={children} />
    </GridTemplate>
  );
}

/**
 * The props for the LayoutGridFieldComponent.
 */
type LayoutGridFieldComponentProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = LayoutGridFieldProps<T, S, F> & {
  /** The string or object that represents the configuration for the grid field */
  gridSchema?: GenericObjectType | string;
};

/** Whether the array in `formData` that the path `at` ends in an index of holds that index, since its list renders a row
 * only for an index it holds. `formData` is the array itself where `at` is the index alone
 */
function listHoldsItem(formData: unknown, at: readonly string[]): boolean {
  const list = at.length > 1 ? getByPath(formData, at.slice(0, -1)) : formData;
  return Array.isArray(list) && Number(at.at(-1)) < list.length;
}

/** Renders the field described by `gridSchema`. If `gridSchema` is not an object, then is will be assumed
 * to be the dotted-path to the field in the schema. Otherwise, we extract the `name`, and optional `render` and all
 * other props. If `name` does not exist and there is an optional `render`, we return the `render` component with only
 * specified props for that component. If `name` exists, we take the name, the initial & root schemas and the formData
 * and get the destination schema, is required state and whether its oneOf/anyOf has a discriminator. If the destination
 * schema was located, then a `SchemaField` will be rendered with the `uiSchema`, `errorSchema`, `fieldPath` and
 * `formData` drilled down to the dotted-path field, spreading any other props from `gridSchema` into the `ui:options`.
 * A destination schema with discriminated oneOf/anyOf options has its `uiSchema` name the `LayoutMultiSchemaField`,
 * which renders only its option selector. If no destination schema was located, but a custom render component was
 * found, then it will be rendered with many of the non-event handling props. If none of the previous render paths are
 * valid, then a null is returned.
 *
 * @returns - One of `SchemaField`, a custom render component or null, depending
 */
// oxlint-disable-next-line typescript/promise-function-async -- ReactNode's type includes Promise for async components; this component is always synchronous
function LayoutGridFieldComponent<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: LayoutGridFieldComponentProps<T, S, F>) {
  const {
    gridSchema,
    schema: initialSchema,
    uiSchema,
    errorSchema,
    fieldPath: parentFieldPath,
    id,
    onBlur,
    onFocus,
    formData,
    readonly,
    registry,
    layoutGridSchema, // Used to pull this out of otherProps since we don't want to pass it through
    ...otherProps
  } = props;
  const { onChange } = otherProps;
  const { fields } = registry;
  const { SchemaField } = fields;
  // A cell's own component is no field of the data, so its blur touches nothing: handed the cell's `onBlur`, it would
  // be sent for the parent's path and touch every field the parent holds
  const handleComponentBlur = useSendBlur(parentFieldPath, onBlur, 'nothing');

  const uiComponentProps = useMemo(
    () => computeUIComponentPropsFromGridSchema<T, S, F>(registry, gridSchema),
    [registry, gridSchema],
  );
  const { name, UIComponent, uiProps } = uiComponentProps;
  const shown = useOptionsShown();
  const {
    schema: flaggedSchema,
    isRequired,
    isReadonly,
    optionsInfo,
    fieldPath,
    selections,
    switches,
    ownValueRejected,
  } = useMemo(
    () => getSchemaDetailsForField<T, S, F>(registry, name, initialSchema, formData, parentFieldPath, shown),
    [registry, name, initialSchema, formData, parentFieldPath, shown],
  );
  // A property the object and the option shown beside the grid both declare renders in its cell, met with the option's
  // declaration of it, so the option's uiSchema entry and `required` apply there, as `ObjectField` applies them. A cell
  // naming a path into it reads the merged entry at that path, as the property's own field would. Read from the schema
  // retrieved as `getSchemaDetailsForField()` retrieves it, which offers the property every option's values where
  // `retrieveSchema()` does
  const [sharedName] = toPath(name);
  const fromOption = useMemo(() => {
    const beside = shown?.beside;
    return beside?.fieldPath === parentFieldPath
      ? getSharedOptionProperties<T, S, F>(
          registry.schemaUtils.retrieveSchema(initialSchema, formData, false, beside.selectedOption),
          uiSchema,
          beside.options[beside.selectedOption],
          beside.selectedOption,
          registry,
          formData,
        )?.get(sharedName)
      : undefined;
  }, [shown, parentFieldPath, sharedName, initialSchema, formData, uiSchema, registry]);
  const cellRequired = isRequired || (sharedName === name && fromOption?.required === true);
  const isAdditionalProperty = hasSchemaMarker(flaggedSchema, ADDITIONAL_PROPERTY_FLAG);
  // A cell the layout names by an `additionalProperties` key keeps that key, since renaming or removing it would take
  // the cell out of the layout, so its template draws no key input or remove button
  const schema = useMemo(() => flaggedSchema && withoutAdditionalFlag<S>(flaggedSchema), [flaggedSchema]);
  // Memoized so the cell's `SchemaField` keeps its uiSchema reference while nothing it is built from changed. Keyed on
  // the option's entry rather than `fromOption`, which is built anew with the options on every change of the data
  const optionUiSchema = fromOption?.uiSchema;
  const { fieldUiSchema, uiReadonly } = useMemo(
    () =>
      computeFieldUiSchema<T, S, F>(
        name,
        uiProps,
        optionUiSchema ? ({ ...uiSchema, [sharedName]: optionUiSchema } as UiSchema<T, S, F>) : uiSchema,
        isReadonly,
        readonly,
      ),
    [name, uiProps, uiSchema, sharedName, optionUiSchema, isReadonly, readonly],
  );
  // A discriminated cell renders its option selector alone, the field `SchemaField` renders in place of the options
  // once the cell names it with `ui:fieldReplacesAnyOrOneOf`. It is named over any field the cell names itself, which
  // would render beside the options the rest of the grid lays out
  const hasDiscriminator = optionsInfo?.hasDiscriminator ?? false;
  const cellUiSchema = useMemo<UiSchema<T, S, F>>(() => {
    const namedUiSchema = hasDiscriminator
      ? {
          ...fieldUiSchema,
          [UI_FIELD_KEY]: 'LayoutMultiSchemaField',
          'ui:fieldReplacesAnyOrOneOf': true,
        }
      : fieldUiSchema;
    return isAdditionalProperty ? withoutOptionalControls<T, S, F>(namedUiSchema) : namedUiSchema;
  }, [hasDiscriminator, fieldUiSchema, isAdditionalProperty]);
  // A cell whose field would render nothing, as `SchemaField` renders a field that allows no value, renders its `render`
  // in its place. Only a schema that allows none, or that its data may turn to one, is planned
  const fieldRendersNothing = useMemo(
    () =>
      schema !== undefined &&
      (allowsNoValue<S>(schema) || isDecidedByData<S>(schema)) &&
      schemaFieldRendersNoField<T, S, F>(
        registry,
        schema,
        cellUiSchema,
        getByPath<T>(formData, toPath(name)),
        ownValueRejected === true,
        () => fieldPathEndsWithIndex(fieldPath) && listHoldsItem(formData, toPath(name)),
      ),
    [schema, registry, cellUiSchema, formData, name, ownValueRejected, fieldPath],
  );
  // A field the cell names never renders, since the grid names `LayoutMultiSchemaField` over it, so it is warned about,
  // as `MultiSchemaField` warns about an option's. Naming `SchemaField` is not: `SchemaField` reads a `ui:field` naming
  // itself as naming no field, so a cell naming it asks for its default rendering, which for a discriminated cell is the
  // selector, as it is for a cell naming no field, and nothing it asked for goes unrendered. `MultiSchemaField` exempts
  // `SchemaField` for the same reason. Read as `SchemaField` reads the cell's `uiSchema`, with its `ui:definitions`
  // entry merged beneath, so a field named there is found too
  const namesIgnoredField = useMemo(() => {
    if (!hasDiscriminator || !schema) {
      return false;
    }
    const field = resolveUiSchema<T, S, F>(schema, fieldUiSchema, registry)[UI_FIELD_KEY];
    if (!field) {
      return false;
    }
    const namedField = lookUpUiField<T, S, F>(field, fields);
    return namedField !== fields.LayoutMultiSchemaField && namedField !== fields.SchemaField;
  }, [hasDiscriminator, schema, fieldUiSchema, registry, fields]);
  // An edit in the cell records the options it was read through, see `CellSelection`. Read from the last committed
  // render rather than closed over, so the cell's field keeps its `onChange` while the data changes
  const shownSelections = useRef(selections);
  useInsertionEffect(() => {
    shownSelections.current = selections;
  }, [selections]);
  const { uiState } = shown;
  // The option a value the discriminator names switched to is recorded as the render commits, as `useShownOption()`
  // records it, for options no `SchemaField` renders
  useEffect(() => {
    switches?.forEach((record) => record(uiState));
  }, [switches, uiState]);
  // The cell is cleared as `ObjectField` clears an `additionalProperties` entry, see `storedValue()`, so its key and the
  // cell with it outlive a round trip through JSON
  const onCellChange = useCallback<FieldProps<T, S, F>['onChange']>(
    (value, path, newErrorSchema, changedId) => {
      shownSelections.current?.forEach((record) => record(uiState));
      onChange(
        isAdditionalProperty && path === fieldPath ? storedValue(value, path, true) : value,
        path,
        newErrorSchema,
        changedId,
      );
    },
    [onChange, isAdditionalProperty, fieldPath, uiState],
  );

  if (uiComponentProps.rendered) {
    return uiComponentProps.rendered;
  }

  if (schema && !fieldRendersNothing) {
    if (namesIgnoredField) {
      logOnce(
        `ui:field for cell '${name}' in ${fieldLabelForLog(id, parentFieldPath)} is ignored, since a cell with ` +
          'discriminated oneOf/anyOf options renders only its option selector.',
        { id: 'layout-grid-cell-field-ignored' },
      );
    }
    const namePath = toPath(name);
    // A cell with no title is labelled as it is outside a grid: by its property name, or for an array item by its
    // array's name and indexes, as `ArrayField` names the item. Its ids and data still come from the full path
    const segments = fieldPathToList(fieldPath);
    const nameIndex = segments.findLastIndex((segment) => typeof segment === 'string');
    const cellName = segments.slice(Math.max(nameIndex, 0)).join('-');
    // The grid's own title, such as the one `ArrayField` gives an item, labels the grid, not each cell it lays out,
    // which `SchemaField` would otherwise label by the title ahead of the cell's name. An autofocus handed to the grid,
    // from its own `ui:autofocus` or the array whose item it lays out, would likewise autofocus every cell, leaving the
    // focus on whichever rendered last, so it focuses no cell, as an object's focuses none of its properties; a cell is
    // focused by its own. The handlers and names for an `additionalProperties` entry's key edit the grid's key, not a
    // cell's, so its cells' templates aren't handed them
    const {
      title: _gridTitle,
      autofocus: _gridAutofocus,
      onKeyRename: _onKeyRename,
      onKeyRenameBlur: _onKeyRenameBlur,
      onRemoveProperty: _onRemoveProperty,
      propertyNamesEnum: _propertyNamesEnum,
      keyNotAllowed: _keyNotAllowed,
      ...cellProps
    } = otherProps;

    return (
      <AdditionalEntryContext value={isAdditionalProperty ? fieldPath : undefined}>
        <OwnValueKeptContext value={ownValueRejected ? fieldPath : undefined}>
          <SchemaField
            data-testid={
              hasDiscriminator ? LAYOUT_GRID_FIELD_TEST_IDS.layoutMultiSchemaField : LAYOUT_GRID_FIELD_TEST_IDS.field
            }
            {...cellProps}
            name={cellName}
            required={cellRequired}
            readonly={uiReadonly}
            schema={schema}
            uiSchema={cellUiSchema}
            errorSchema={getByPath(errorSchema, namePath)}
            fieldPath={fieldPath}
            id={fieldPathToId(fieldPath, registry.globalFormOptions)}
            formData={getByPath(formData, namePath)}
            onChange={onCellChange}
            onBlur={onBlur}
            onFocus={onFocus}
            registry={registry}
          />
        </OwnValueKeptContext>
      </AdditionalEntryContext>
    );
  }

  if (UIComponent) {
    // Unlike `computeFieldUiSchema()` above, this renders an arbitrary user-supplied component with `uiProps` as
    // plain component props, unconnected to schema validation — so `required` isn't stripped out here: a custom
    // component may read it for its own purposes, and `uiProps` is otherwise passed through untouched.
    return (
      <UIComponent
        data-testid={LAYOUT_GRID_FIELD_TEST_IDS.uiComponent}
        {...otherProps}
        name={name}
        required={isRequired}
        formData={formData}
        readOnly={!!isReadonly || readonly}
        errorSchema={errorSchema}
        uiSchema={uiSchema}
        schema={initialSchema}
        fieldPath={parentFieldPath}
        id={id}
        onBlur={handleComponentBlur}
        onFocus={onFocus}
        registry={registry}
        {...uiProps}
      />
    );
  }
  // Warned about here, where the cell has nothing else to render, rather than wherever the `render` is looked up: a cell
  // whose `name` resolves to a schema renders that field and never uses its `render`, good or bad
  const render: unknown = isObject(gridSchema) ? gridSchema.render : undefined;
  if (render) {
    const cellName = name ? `cell '${name}'` : 'a cell';
    const description = describeUnresolvedComponent(
      render,
      lookUpRender(render, registry),
      `value in formContext.${LOOKUP_MAP_NAME}`,
      'MyRenderer',
    );
    logOnce(
      `${LAYOUT_GRID_OPTION} render for ${cellName} in ${fieldLabelForLog(id, parentFieldPath)} ${description}, so it ` +
        'is ignored.',
    );
  } else if (!name && gridSchema != null) {
    // A `null` cell is the one a layout leaves empty on purpose, and an `undefined` one is a grid handed no layout, which
    // has been warned about
    logOnce(
      `${LAYOUT_GRID_OPTION} cell in ${fieldLabelForLog(id, parentFieldPath)} names no field, so it renders nothing.`,
      { id: 'layout-grid-renders-nothing' },
    );
  }
  return null;
}

/** The `LayoutGridField` will render a schema, uiSchema and formData combination out into a GridTemplate in the shape
 * described in the uiSchema. To define the grid to use to render the elements within a field in the schema, provide in
 * the uiSchema for that field the object contained under a `ui:layoutGrid` element. E.g. (as a JSON object):
 *
 * ```
 * {
 *   "field1" : {
 *     "ui:field": "LayoutGridField",
 *     "ui:layoutGrid": {
 *       "ui:row": { ... }
 *     }
 *   }
 * }
 * ```
 *
 * The outermost level of a `LayoutGridField` is the `ui:row` that defines the nested rows, columns, and/or condition
 * elements (i.e. "grid elements") in the grid. This definition is either a simple "grid elements" OR an object with
 * native `GridTemplate` implementation specific props and a `children` array of "grid elements". E.g. (as JSON objects):
 *
 * Simple `ui:row` definition, without additional `GridTemplate` props:
 * ```
 *  "ui:row": [
 *    { "ui:row"|"ui:col"|"ui:columns"|"ui:condition": ... },
 *    ...
 *  ]
 * ```
 *
 * Complex `ui:row` definition, with additional `GridTemplate` (this example uses @mui/material/Grid native props):
 * ```
 *  "ui:row": {
 *    "spacing": 2,
 *    "size": { md": 4 },
 *    "alignContent": "flex-start",
 *    "className": "GridRow",
 *    "children": [
 *      { "ui:row"|"ui:col"|"ui:columns"|"ui:condition": ... },
 *      ...
 *    ]
 *  }
 * ```
 *
 * NOTE: Special note about the native `className` prop values. All className values will automatically be looked up in
 *       the `formContext.lookupMap` in case they have been defined using a CSS-in-JS approach. In other words, from the
 *       example above, if the `Form` was constructed with a `lookupMap` set to `{ GridRow: cssInJs.GridRowClass }`
 *       then when rendered, the native `GridTemplate` will get the `className` with the value from
 *       `cssInJs.GridRowClass`. This automatic lookup will happen for any of the "grid elements" when rendering with
 *       `GridTemplate` props. If multiple className values are present, for example:
 *       `{ className: 'GridRow GridColumn' }`, the classNames are split apart, looked up individually, and joined
 *       together to form one className with the values from `cssInJs.GridRowClass` and `cssInJs.GridColumnClass`.
 *
 * The `ui:col` grid element is used to specify the list of columns within a grid row. A `ui:col` element can take on
 * several forms: 1) a simple list of dotted-path field names within the root field; 2) a list of objects containing the
 * dotted-path field `name` any other props that are gathered into `ui:options` for the field; 3) a list with a one-off
 * `render` functional component with or without a non-field `name` identifier and any other to-be-spread props; and
 * 4) an object with native `GridTemplate` implementation specific props and a `children` array with 1) or 2) or even a
 * nested `ui:row` or a `ui:condition` containing a `ui:row` (although this should be used carefully). E.g.
 * (as JSON objects):
 *
 * Simple `ui:col` definition, without additional `GridTemplate` props and form 1 only children:
 * ```
 * "ui:col": ["innerField", "inner.grandChild", ...]
 * ```
 *
 * Complicated `ui:col` definition, without additional `GridTemplate` props and form 2 only children:
 * ```
 * "ui:col": [
 *    { "name": "innerField", "fullWidth": true },
 *    { "name": "inner.grandChild", "convertOther": true },
 *    ...
 *  ]
 * ```
 *
 * More complicated `ui:col` definition, without additional `GridTemplate` props and form 2 children, one being a
 * one-off `render` functional component without a non-field `name` identifier
 * ```
 * "ui:col": [
 *   "innerField",
 *     {
 *       "render": "WizardNavButton",
 *       "isNext": true,
 *       "size": "large"
 *     }
 *  ]
 *  ```
 *
 * Most complicated `ui:col` definition, additional `GridTemplate` props and form 1, 2 and 3 children  (this example
 * uses @mui/material/Grid native props):
 * ```
 * "ui:col": {
 *    "size": { "md": 4 },
 *    "className": "GridColumn",
 *    "children": [
 *      "innerField",
 *      { "name": "inner.grandChild", "convertOther": true },
 *      { "name": "customRender", "render": "CustomRender", toSpread: "prop-value" }
 *      { "ui:row|ui:condition": ... }
 *      ...
 *    ]
 *    }
 * ```
 *
 * NOTE: If a `name` prop does not exist or its value does not match any field in a schema, then it is assumed to be a
 *       custom `render` component. If the `render` prop does not exist, a null render will occur. If `render` is a
 *       string, its value will be looked up in the `formContext.lookupMap` first before defaulting to a null render.
 *
 * The `ui:columns` grid element is syntactic sugar to specify a set of `ui:col` columns that all share the same set of
 * native `GridTemplate` props. In other words rather than writing the following configuration that renders a
 * `<GridTemplate>` element with 3 `<GridTemplate column className="GridColumn col-md-4">` nodes and 2
 * `<GridTemplate column className="col-md-6">` nodes within it (one for each of the fields contained in the `children`
 * list):
 *
 * ```
 * "ui:row": {
 *   "children": [
 *     {
 *       "ui:col": {
 *         "className": "GridColumn col-md-4",
 *         "children": ["innerField"],
 *       }
 *     },
 *     {
 *       "ui:col": {
 *         "className": "GridColumn col-md-4",
 *         "children": ["inner.grandChild"],
 *       }
 *     },
 *     {
 *       "ui:col": {
 *         "className": "GridColumn col-md-4",
 *         "children": [{ "name": "inner.grandChild2" }],
 *       }
 *     },
 *     {
 *       "ui:col": {
 *         "className": "col-md-6",
 *         "children": ["innerField2"],
 *       }
 *     },
 *     {
 *       "ui:col": {
 *         "className": "col-md-6",
 *         "children": ["inner.grandChild3"],
 *       }
 *     },

 *   ]
 * }
 * ```
 *
 * One can write this instead:
 * ```
 * "ui:row": {
 *   "children": [
 *     {
 *       "ui:columns": {
 *         "className": "GridColumn col-md-4",
 *         "children": ["innerField", "inner.grandChild", { "name": "inner.grandChild2", "convertOther": true }],
 *       }
 *     },
 *     {
 *       "ui:columns": {
 *         "className": "col-md-6",
 *         "children": ["innerField2", "inner.grandChild3"],
 *       }
 *     }
 *   ]
 * }
 * ```
 *
 * NOTE: This syntax differs from
 *       `"ui:col": { "className": "col-md-6", "children": ["innerField2", "inner.grandChild3"] }` in that
 *       the `ui:col` will render the two children fields inside a single `<GridTemplate "className": "col-md-6",>`
 *       element.
 *
 * The final grid element, `ui:condition`, allows for conditionally displaying "grid elements" within a row based on the
 * current value of a field as it relates to a (list of) hard-coded value(s). There are four elements that make up a
 * `ui:condition`: 1) the dotted-path `field` name within the root field that makes up the left-side of the condition;
 * 2) the hard-coded `value` (single or list) that makes up the right-side of the condition; 3) the `operator` that
 * controls how the left and right sides of the condition are compared; and 4) the `children` array that defines the
 * "grid elements" to display if the condition passes.
 *
 * A `ui:condition` uses one of three `operators` when deciding if a condition passes: 1) The `all` operator will pass
 * when the right-side and left-side contains all the same value(s); 2) the `some` operator will pass when the
 * right-side and left-side contain as least one value in common; 3) the `none` operator will pass when the right-side
 * and left-side do not contain any values in common. E.g. (as JSON objects):
 *
 * Here is how to render an if-then-else for `field2` which is an enum that has 3 known values and supports allowing
 * any other value:
 * ```
 * "ui:row": [
 *   {
 *     "ui:condition": {
 *       "field": "field2",
 *       "operator": "all",
 *       "value": "value1",
 *       "children": [
 *         { "ui:row": [...] },
 *       ],
 *     }
 *   },
 *   {
 *     "ui:condition": {
 *       "field": "field2",
 *       "operator": "some",
 *       "value": ["value2", "value3"],
 *       "children": [
 *         { "ui:row": [...] },
 *       ],
 *     }
 *   },
 *   {
 *     "ui:condition": {
 *       "field": "field2",
 *       "operator": "none",
 *       "value": ["value1", "value2", "value3"],
 *       "children": [
 *         { "ui:row": [...] },
 *       ],
 *     }
 *   }
 * ]
 * ```
 */
export default function LayoutGridField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: LayoutGridFieldProps<T, S, F>) {
  /** Render the `LayoutGridField`. If there isn't a `layoutGridSchema` prop defined, then try pulling it out of the
   * `uiSchema` via `ui:LayoutGridField`. If `layoutGridSchema` is an object, then check to see if any of the properties
   * match one of the `GridType`s. If so, call the appropriate render function for the type. Otherwise, just call the
   * generic `renderField()` function with the `layoutGridSchema`.
   */
  const { uiSchema, id, fieldPath } = props;
  let { layoutGridSchema } = props;
  // Only a grid handed no layout reads its uiSchema's: a cell is handed its own, and a `null` or `''` one reading the
  // grid's layout again would render it inside itself without end
  if (layoutGridSchema === undefined) {
    const uiLayoutGrid = getUiOptions<T, S, F>(uiSchema)[LAYOUT_GRID_UI_OPTION];
    if (isObject(uiLayoutGrid)) {
      layoutGridSchema = uiLayoutGrid;
    } else {
      logOnce(
        `${LAYOUT_GRID_OPTION} in ${fieldLabelForLog(id, fieldPath)} is not an object, so the LayoutGridField renders ` +
          'nothing.',
        { id: 'layout-grid-renders-nothing' },
      );
    }
  }

  if (isObject(layoutGridSchema)) {
    if (GridType.ROW in layoutGridSchema) {
      return <LayoutGridRow {...props} layoutGridSchema={layoutGridSchema} />;
    }
    if (GridType.COLUMN in layoutGridSchema) {
      return <LayoutGridCol {...props} layoutGridSchema={layoutGridSchema} />;
    }
    if (GridType.COLUMNS in layoutGridSchema) {
      return <LayoutGridColumns {...props} layoutGridSchema={layoutGridSchema} />;
    }
    if (GridType.CONDITION in layoutGridSchema) {
      return <LayoutGridCondition {...props} layoutGridSchema={layoutGridSchema} />;
    }
  }
  return <LayoutGridFieldComponent {...props} gridSchema={layoutGridSchema} />;
}

LayoutGridField.TEST_IDS = LAYOUT_GRID_FIELD_TEST_IDS;
