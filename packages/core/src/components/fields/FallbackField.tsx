import { use, useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  ADDITIONAL_PROPERTIES_KEY,
  ADDITIONAL_PROPERTY_FLAG,
  ANY_OF_KEY,
  fallbackTypeSelectorId,
  getFieldTypeForWidget,
  getTemplates,
  getUiOptions,
  getXxxOfKey,
  GUESSED_TYPE_FLAG,
  guessType,
  hasSchemaMarker,
  ONE_OF_KEY,
  PATTERN_PROPERTIES_KEY,
  PINNED_TYPE_FLAG,
  PROPERTIES_KEY,
  RJSF_REF_KEY,
  toFieldPath,
  TranslatableString,
  UI_OPTIONS_KEY,
  uiBooleanOption,
  UNEVALUATED_PROPERTIES_KEY,
} from '@rjsf/utils';
import type {
  ErrorSchema,
  FallbackFieldProps,
  FieldPath,
  FormContextType,
  Registry,
  RJSFSchema,
  StrictRJSFSchema,
  UiSchema,
  UIOptionsType,
} from '@rjsf/utils';

import useSendBlur from '../../hooks/useSendBlur.ts';
import useUiState from '../../hooks/useUiState.ts';
import type { SchemaTypeName } from '../schemaTypeName.ts';
import type { KeptFallbackType, UiState } from '../uiState.ts';
import AdditionalEntryContext from './AdditionalEntryContext.ts';
import {
  fallbackValueKeepsWidget,
  fallbackValueUiSchema,
  getFallbackTypes,
  storedValue,
  withoutUnionBranchConstants,
} from './fieldWidgetUtils.ts';
import OwnTitleAndDescription from './OwnTitleAndDescription.tsx';
import PresentationContext from './PresentationContext.ts';
import type { InheritedPresentation } from './PresentationContext.ts';
import SelectorsAboveContext, { useSelectorsAbove } from './SelectorsAboveContext.ts';

/** Whether the fallback UI renders its type selector for `schema`, above the value: only where it offers a choice of
 * types, since one type is not a choice to be made
 *
 * @param schema - The schema being rendered by the fallback UI
 * @returns - True when the fallback UI offers more than one type
 */
export function rendersTypeSelector<S extends StrictRJSFSchema = RJSFSchema>(schema: S): boolean {
  return getFallbackTypes<S>(schema).length > 1;
}

/**
 * Get the type the selection starts on when the form data gives nothing to match: for a schema listing its types, the
 * type of the field its widget renders, and otherwise the first type the schema offers that can hold a value. Starting
 * on `null` would show a `null` for a field the user has not touched, which the data does not hold. A schema that
 * offers nothing but `null` starts there all the same, since it is the only value that schema allows.
 * @param schema - The schema being rendered by the fallback UI.
 * @param types - The types the selection offers.
 * @param widget - The `ui:widget` for the field, if any
 * @param registeredWidgets - The form's registered widgets
 */
function getDefaultType<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S,
  types: SchemaTypeName[],
  widget: unknown,
  registeredWidgets: Readonly<Record<string, unknown>>,
): SchemaTypeName {
  // The rule every other reader of a type list resolves it by, so the selection starts on the field `SchemaField`
  // renders, and on the type `getDefaultFormState()` fills the value in as: a `textarea` on a
  // `['null', 'boolean', 'string']` starts on `string` rather than on a checkbox nothing seeded with `false`. Only a
  // schema that lists its types has its widget read, since `getDefaultFormState()` fills nothing in for the widget's
  // type of one that names no type, which offers every type. The list itself is still resolved, so one whose types
  // come from an `enum` of `[null, 'a']` starts on `string` rather than on `null`
  const type = getFieldTypeForWidget(
    { type: types },
    Array.isArray(schema.type) ? widget : undefined,
    registeredWidgets,
  );
  return types.find((aType) => aType === type) ?? types[0];
}

/**
 * Get the schema for the type selection component.
 * @param types - The types the selection offers.
 * @param title - The translated title for the type selection schema.
 * @param defaultType - The type the selection starts on when the form data gives nothing to match.
 */
function getFallbackTypeSelectionSchema(
  types: SchemaTypeName[],
  title: string,
  defaultType: SchemaTypeName,
): RJSFSchema {
  return {
    type: 'string',
    enum: types,
    default: defaultType,
    title,
  };
}

/** The types whose field renders its value with a widget of its own choosing once the caller's one is dropped */
const SCALAR_TYPES: SchemaTypeName[] = ['string', 'number', 'integer', 'boolean'];

/**
 * Determines whether the field for `type` can show data of `dataType` as the value it is. The textual types stand in
 * for one another while a value is being edited — a `number` field holds the string `'3.'` until the user types the
 * next digit — but every other type only shows data of its own: a `string` field handed an object shows
 * `[object Object]`, and one handed a `null` shows an empty input that the next keystroke silently replaces.
 * @param type - The type currently chosen in the type selector.
 * @param dataType - The type of the form data being rendered.
 */
function canShowDataAsType(type: SchemaTypeName, dataType: SchemaTypeName): boolean {
  const isTextual = (aType: SchemaTypeName) => aType === 'string' || aType === 'number' || aType === 'integer';
  return (isTextual(type) && isTextual(dataType)) || type === dataType;
}

/**
 * Determines which of the `types` the selection starts on, preferring the type the `formData` already has so that
 * existing data is shown by the field that matches it. An integer-only schema takes a number. Having no data to go on
 * starts on the type the selection defaults to, which follows the widget, as does a `null`, which every widget shows
 * as no value, and data of a type the schema does not allow that the field of that type can show. Other data starts on
 * a scalar type whose field drops the widget, whatever its place in the list: the widget's type keeps the widget, which
 * would be handed a value it can't render, and a `range` handed an object takes the form down. When every type keeps
 * the widget, the selection starts on its default type all the same.
 * @param formData - The form data being rendered.
 * @param types - The types the selection offers.
 * @param defaultType - The type the selection starts on when there is no form data.
 * @param keepsWidget - Whether the value field keeps the widget when the selection is on a given type.
 */
function getInitialType(
  formData: unknown,
  types: SchemaTypeName[],
  defaultType: SchemaTypeName,
  keepsWidget: (type: SchemaTypeName) => boolean,
): SchemaTypeName {
  if (formData === undefined) {
    return defaultType;
  }
  // Not `getSchemaTypeForValue()`, which answers data of a type the list doesn't name with the list's own resolved
  // type, which can be `null` rather than the first type that can hold a value
  const dataType = guessType(formData);
  if (types.includes(dataType)) {
    return dataType;
  }
  if (dataType === 'number' && types.includes('integer')) {
    return 'integer';
  }
  if (dataType === 'null' || canShowDataAsType(defaultType, dataType)) {
    return defaultType;
  }
  return types.find((aType) => SCALAR_TYPES.includes(aType) && !keepsWidget(aType)) ?? defaultType;
}

/** What the type a fallback UI's selector is on is worked out from, see `fallbackTypeSetup()` */
interface FallbackTypeSetup {
  /** The types the selection offers */
  types: SchemaTypeName[];
  /** The key the form keeps the selection under, beside the field's path: the selector's depth there, since an option
   * offering types of its own renders a selector below the field's at the same path
   */
  selector: string;
  /** The types the selection offers, as the form records them with the selection: one kept under another list is the
   * schema's previous choice of types, not this one's, so it gives way like a type the list doesn't offer
   */
  typeList: string;
  /** The type the selection starts on when there is no form data */
  defaultType: SchemaTypeName;
  /** Whether the value field keeps the widget when the selection is on a given type */
  keepsWidget: (type: SchemaTypeName) => boolean;
}

/**
 * Gets what the type the selector is on is worked out from, for the field rendering and for `fallbackUiType()` alike,
 * so the two can't disagree about it
 * @param schema - The schema being rendered by the fallback UI.
 * @param widget - The `ui:widget` for the field, if any
 * @param widgets - The form's registered widgets
 * @param depth - The selector's depth among the type selectors at the field's path, from 1 for the outermost
 * @returns - The types on offer, the keys the form keeps the selection under, the type with no data to go on, and
 *        whether the value field keeps the widget for a given type
 */
function fallbackTypeSetup<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  widget: UIOptionsType<T, S, F>['widget'],
  widgets: Registry<T, S, F>['widgets'],
  depth: number,
): FallbackTypeSetup {
  const types = getFallbackTypes<S>(schema);
  return {
    types,
    selector: String(depth),
    typeList: types.join(','),
    defaultType: getDefaultType<S>(schema, types, widget, widgets),
    keepsWidget: (aType: SchemaTypeName) => fallbackValueKeepsWidget<T, S, F>(schema, aType, widget, widgets),
  };
}

/** The type `kept` holds, if it was kept under the types `setup` offers */
function keptTypeIn(setup: FallbackTypeSetup, kept: KeptFallbackType | undefined) {
  return kept?.typeList === setup.typeList ? kept.type : undefined;
}

/**
 * Whether `formData` is the echo of a clear `kept` says the field sent itself
 * @param kept - What the form keeps for the selector
 * @param formData - The field's form data
 */
function isOwnClearEcho(kept: KeptFallbackType | undefined, formData: unknown) {
  return kept?.ownClear !== undefined && Object.is(formData, kept.ownClear);
}

/**
 * Gets what a value the field sends arrives back as if it is a clear: one its container stores as it stores a clear
 * @param value - The value the field sends
 * @param clearedValue - What the field's container stores its value as once it is cleared, see `storedValue()`, which
 *   stores any value but `undefined` as it is
 * @returns - `clearedValue` for a clear, otherwise `undefined`
 */
function ownClearOf(value: unknown, clearedValue: unknown) {
  return value === undefined || Object.is(value, clearedValue) ? clearedValue : undefined;
}

/**
 * Determines the type the selector is on: the one it was last on while the data is still what the field of that type
 * shows, and otherwise the type the data starts it on. The types on offer change with the schema — a `dependencies` or
 * `oneOf` branch switch can replace them wholesale — so a selection the schema no longer allows gives way to the type
 * the current data fits. A selection the data no longer fits gives way too, since data replaced from outside the form
 * arrives without going through the selector. Without this the selector would show one type while the field below it
 * rendered another
 * @param setup - What the type is worked out from, see `fallbackTypeSetup()`.
 * @param formData - The form data being rendered.
 * @param selectedType - The type the selector was last on, if any.
 * @param isOwnClear - Whether the form data is the echo of a clear the field sent itself.
 * @param emptyValue - The `ui:emptyValue` the field's input reports being cleared as.
 */
function getShownType(
  { types, defaultType, keepsWidget }: FallbackTypeSetup,
  formData: unknown,
  selectedType: SchemaTypeName | undefined,
  isOwnClear: boolean,
  emptyValue: unknown,
): SchemaTypeName {
  // Neither of the two ways a value reports being cleared says anything about the type it was cleared from, so both
  // are read as the empty state of the type the selector is on rather than as data of the type they resemble. Both
  // are the business of a type that empties to nothing: an `object` and an `array` start out as the empty one of
  // their own, and a field for either never renders the widget a `ui:emptyValue` belongs to, so a value matching
  // either convention under one of them arrived from outside the form and is data of its own type like any other
  const emptiesToNothing = selectedType !== 'object' && selectedType !== 'array';
  // An input reports being cleared as whatever `ui:emptyValue` names — a `null`, a `0`, a `false` — which is the empty
  // value of the type being edited rather than a switch to that value's own type, so it must not swap the input out
  // from under the user. Only the types that stand in for one another survive this on their own; every other one, a
  // `false` among them, would otherwise take the selector with it the moment the user cleared the field
  const isClearedInput = emptiesToNothing && emptyValue !== undefined && formData === emptyValue;
  // A clear the field sent itself is the empty state of the type the selector is on, not data of the type it
  // resembles, so the selection must survive it rather than go back to `string`, `null` or its default
  const isKeptOwnClear = emptiesToNothing && isOwnClear;
  const isSelectionUsable =
    selectedType !== undefined &&
    types.includes(selectedType) &&
    (formData === undefined ||
      isKeptOwnClear ||
      isClearedInput ||
      canShowDataAsType(selectedType, guessType(formData)));
  return isSelectionUsable ? selectedType : getInitialType(formData, types, defaultType, keepsWidget);
}

/**
 * Gets the type the fallback UI's selector is on for the field at `fieldPath`, as the form keeps it in `uiState`, for
 * the readers that walk the fields on screen without rendering them. The echo of the field's own clear is read from
 * what the field kept, since the schema such a reader is handed doesn't always say the field is an
 * `additionalProperties` entry, as an `anyOf` option's at an entry doesn't
 * @param registry - The registry the form renders with
 * @param uiState - The form's option selections, cycle expansions and fallback UI types
 * @param fieldPath - The path of the field
 * @param schema - The field's schema
 * @param uiSchema - The field's uiSchema
 * @param formData - The field's form data
 * @param depth - The selector's depth among the type selectors at the path, from 1 for the outermost
 * @returns - The type the selector is on
 */
export function fallbackUiType<T, S extends StrictRJSFSchema, F extends FormContextType>(
  registry: Registry<T, S, F>,
  uiState: Pick<UiState, 'fallbackType'>,
  fieldPath: FieldPath,
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  formData: unknown,
  depth: number,
): SchemaTypeName {
  const { widget, emptyValue } = getUiOptions<T, S, F>(uiSchema);
  const setup = fallbackTypeSetup<T, S, F>(schema, widget, registry.widgets, depth);
  const kept = uiState.fallbackType(fieldPath, setup.selector);
  return getShownType(setup, formData, keptTypeIn(setup, kept), isOwnClearEcho(kept, formData), emptyValue);
}

/**
 * Get the schema the value field renders: the `schema` with its `type` pinned to the one the selector is on, so that
 * every other keyword — a union's `properties`, `enum`, `items`, `format`, ... — still describes the value being
 * entered. The markers `retrieveSchema()` adds are dropped, since keeping `GUESSED_TYPE_FLAG` would route the value
 * field straight back here, keeping `ADDITIONAL_PROPERTY_FLAG` would render a second key input within this one, and
 * keeping `RJSF_REF_KEY` would merge the `ui:definitions` entry of the `$ref` it was resolved from back into the
 * `uiSchema` below, undoing the widget `getValueUiSchema()` drops. The outer field has already resolved that entry
 * into the `uiSchema` handed to this one, so nothing else is lost with it. A `$id` is dropped because the value schema
 * is not the schema that identifier names — its `type` is pinned to one of the several that one allows — so carrying it
 * would give two schemas the same identity, and the same base URI for a relative `$ref` to resolve against. Where the
 * selector offers a choice, it is marked `PINNED_TYPE_FLAG`, so an `anyOf`/`oneOf` option of another type than an
 * `object` pinned takes the whole field as it would under the types the selector offers. A schema of one type, which a
 * `ui:field` or `$id` naming this field sends here, pins nothing, so a plain object keeps its own field beside its
 * options.
 * @param schema - The schema being rendered by the fallback UI.
 * @param type - The type currently chosen in the type selector.
 * @param title - The translated title naming the value's role.
 * @param isLabelled - Whether the field around the value renders the schema's title and description.
 */
function getValueSchema<S extends StrictRJSFSchema = RJSFSchema>(
  schema: S,
  type: SchemaTypeName,
  title: string,
  isLabelled: boolean,
): S {
  const valueSchema: S = { ...schema, type };
  if (rendersTypeSelector<S>(schema)) {
    Reflect.set(valueSchema, PINNED_TYPE_FLAG, true);
  }
  Reflect.deleteProperty(valueSchema, GUESSED_TYPE_FLAG);
  Reflect.deleteProperty(valueSchema, ADDITIONAL_PROPERTY_FLAG);
  Reflect.deleteProperty(valueSchema, RJSF_REF_KEY);
  delete valueSchema.$id;
  // A field around the value that renders the schema's title and description leaves the value field naming nothing but
  // its own role, which the plan it inherits then has it render nothing of. One that renders neither — an `object` or
  // `boolean` union resolves to a type whose field renders no label — leaves the value field the only place the
  // schema's own title and description can appear, so both are left as they are. Naming the role there instead would
  // put it where the heading goes, renaming a property the schema gives no title of its own to fall back on
  if (isLabelled) {
    valueSchema.title = title;
  }
  const hasOptions = getXxxOfKey(valueSchema) !== undefined;
  // A `null` is the whole of the value it describes, so there is nothing for an option to say about it. Keeping the
  // options would leave an option selector standing over a field that renders nothing, changing nothing below it
  if (type === 'null') {
    delete valueSchema[ANY_OF_KEY];
    delete valueSchema[ONE_OF_KEY];
  }
  // An object the schema says nothing more about takes any key/value pair, which is what this UI is here to offer.
  // Options are what says more about it, even when the members they describe are their own rather than the schema's:
  // taking them for silence would stub the keys the data already holds as additional properties of the value field,
  // rendering each of them a second time alongside the option's own, under a remove button for a described property.
  // `unevaluatedProperties` says as much about them as `additionalProperties` does, and the `true` written in below
  // would take precedence over it where `getAdditionalPropertySchema()` reads the two
  const describesMembers =
    PROPERTIES_KEY in valueSchema ||
    ADDITIONAL_PROPERTIES_KEY in valueSchema ||
    UNEVALUATED_PROPERTIES_KEY in valueSchema ||
    PATTERN_PROPERTIES_KEY in valueSchema ||
    hasOptions;
  if (type === 'object' && !describesMembers) {
    valueSchema[ADDITIONAL_PROPERTIES_KEY] = true;
  }
  return valueSchema;
}

/** The `uiSchema` entry for the help text, in both the spellings a caller can write it in. `FieldTemplate` renders help
 * whatever else it renders, so the field around the value renders it for both of them and neither the value field nor
 * the type selector does: the value field renders for the same `id`, which would put a second copy of the help under
 * the DOM id the first one's `aria-describedby` names, and the selector is a control within the field rather than a
 * field of its own.
 */
const HELP_UI_KEY = 'ui:help';
const HELP_UI_OPTION = 'help';

/**
 * Get the `uiSchema` the value field renders with: the caller's, without what the field around the value has already
 * rendered — the help among it, wherever it was written — and without its `ui:widget` when no widget implements it for
 * the type the selector is on. A widget named for one member of a union — `textarea` for its `string` — has no
 * implementation for the others, and `getWidget()` throws rather than falling back, which would take the whole form
 * down as soon as another type was selected. A widget registered under its own name is left alone since it is expected
 * to handle whatever it is given.
 * @param schema - The schema the fallback UI renders.
 * @param type - The type the selector is on.
 * @param uiSchema - The uiSchema for the field being rendered.
 * @param widgets - The registered widgets.
 */
function getValueUiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  type: SchemaTypeName,
  uiSchema: UiSchema<T, S, F> | undefined,
  widgets: Registry<T, S, F>['widgets'],
): UiSchema<T, S, F> {
  const noUiSchema: UiSchema<T, S, F> = {};
  const valueUiSchema = { ...fallbackValueUiSchema<T, S, F>(schema, type, uiSchema ?? noUiSchema, widgets) };
  delete valueUiSchema[HELP_UI_KEY];
  const uiOptions = { ...valueUiSchema[UI_OPTIONS_KEY] };
  delete uiOptions[HELP_UI_OPTION];
  valueUiSchema[UI_OPTIONS_KEY] = uiOptions;
  return valueUiSchema;
}

/** The text that reads as a `false` boolean, once trimmed and lower-cased
 */
const FALSE_SPELLINGS = ['false', '0', 'no', 'off'];

/** The notation a number is written in, which is the one the number field's own input accepts. `Number()` reads more
 * than that — hex, binary and octal, and the word `Infinity` — so text switched to a number without this check comes
 * back as a value nobody typed: `'0x10'` as `16`, `'Infinity'` as a quantity no JSON number can hold.
 */
const DECIMAL_NOTATION = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Casts the given formData to the specified type.
 * @param formData - The form data to be casted.
 * @param newType - The target type to which the form data should be casted.
 * @param canHoldNothing - Whether the place the value is stored at can leave it out, as an object property can and an
 *   array item or an `additionalProperties` entry cannot
 */
function castToNewType<T = unknown>(formData: T, newType: SchemaTypeName, canHoldNothing: boolean): T {
  switch (newType) {
    case 'string':
      // A value of any other shape has no text form a user would have typed: `String()` would put the literal
      // `null` or `[object Object]` into the input as though it were real data
      return (formData == null || typeof formData === 'object' ? '' : String(formData)) as T;
    case 'number':
    case 'integer': {
      const castedNumber = Number(formData);
      // A value with no numeric form a user would have typed — a boolean, or text that is blank or written in a
      // notation the number field would not take back — leaves the field empty rather than holding a `0`: unlike the
      // empty string the `string` case falls back to, a `0` satisfies `required` and `minimum` as real input. A value
      // that is already a number is taken as it is, except that an infinite one is no JSON number at all:
      // `JSON.stringify()` writes it as `null`, so it would not survive the round trip the form data makes
      if (
        formData == null ||
        typeof formData === 'object' ||
        typeof formData === 'boolean' ||
        !DECIMAL_NOTATION.test(String(formData).trim()) ||
        !Number.isFinite(castedNumber)
      ) {
        return undefined as T;
      }
      // A fractional value has no integer a user would have typed either: rounding it to one would rewrite the data
      // they entered, and switching back would show the rounded value rather than what they had
      if (newType === 'integer' && !Number.isInteger(castedNumber)) {
        return undefined as T;
      }
      return castedNumber as T;
    }
    case 'boolean': {
      const text = typeof formData === 'string' ? formData.trim() : undefined;
      // A value that is not there, a container that has no boolean reading of its own, and text the user has cleared
      // would all become a definite `true` or `false` that satisfies `required` for a field the user never filled
      // in: `Boolean({})` is `true` and blank text reads as a `false` below
      // Where the value can't be left out, though, its container would store a `null` or `''` in its place, which the
      // checkbox shows as unchecked over data the schema refuses: `false` is the one value that checkbox stands for
      if (formData == null || typeof formData === 'object' || text === '') {
        return (canHoldNothing ? undefined : false) as T;
      }
      // Text that spells a false boolean reads back as `false`, since `Boolean()` reads it the other way round —
      // `Boolean('false')` is `true` — which would turn a `false` into a `true` on the way back from `string`. The
      // spellings a user types into the `string` field count too, whatever their case or surrounding whitespace
      return (text !== undefined ? !FALSE_SPELLINGS.includes(text.toLowerCase()) : Boolean(formData)) as T;
    }
    case 'null':
      return null as T;
    // An array or object cannot hold the data of any other type, so they start out empty
    case 'array':
      return [] as T;
    case 'object':
      return {} as T;
    default:
      return formData;
  }
}

/**
 * The `FallbackUiField` component renders the opt-in fallback UI: a selector for the type the value is entered as, and
 * the field for the type it is on. It is a component of its own so that a form without the opt-in builds none of what
 * it takes to render — the schemas and the `uiSchema` — for every typeless or unknown-type field it has.
 */
function FallbackUiField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FallbackFieldProps<T, S, F>) {
  const {
    id,
    formData,
    schema,
    name,
    uiSchema,
    disabled = false,
    readonly = false,
    onBlur,
    onFocus,
    registry,
    fieldPath,
    onChange,
    presentation,
  } = props;
  const { translateString, fields, widgets, globalUiOptions } = registry;
  const isEntryPath = use(AdditionalEntryContext) === fieldPath;
  const uiOptions = getUiOptions<T, S, F>(uiSchema);
  // The value can offer types of its own, as an `anyOf` option listing several does, so its type selector is numbered by
  // the type selectors above for this id
  const selectorsAbove = useSelectorsAbove(id);
  const typeSelectorDepth = selectorsAbove.type + 1;
  const setup = useMemo(
    () => fallbackTypeSetup<T, S, F>(schema, uiOptions.widget, widgets, typeSelectorDepth),
    [schema, uiOptions.widget, widgets, typeSelectorDepth],
  );
  const { types, selector, typeList, defaultType } = setup;
  // What `getUiOptions(uiSchema, globalUiOptions)` returns for the label, without reading the `uiSchema` a second time
  const { label } = { ...globalUiOptions, ...uiOptions };
  const { uiState } = useUiState();
  const isAdditionalEntry = hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG) || isEntryPath;
  // What the container stores this field's value as once it is cleared: `null` in an array item, `''` in an
  // `additionalProperties` entry, nothing in an object property. `storedValue()` is the rule `ArrayField` and
  // `ObjectField` store a change with, so a container that stores a clear its own way doesn't echo this value back,
  // and the selector then follows that data as it follows any other
  const clearedValue = storedValue<unknown>(undefined, fieldPath, isAdditionalEntry);
  // Lives as long as this field does, an `<Activity>` hiding it included, so a field mounting at this path later starts
  // on the type its data starts it on rather than on one kept for the field before it. The form's ui:required check
  // reads the kept type whoever kept it, since a hidden field still holds its pick
  // oxlint-disable-next-line react/hook-use-state
  const [owner] = useState(() => ({}));
  // A clear this field sent itself, from its input or by a switch to a type the value has no reading in, arrives back
  // as `clearedValue`. The same value put there from outside the field, by `setFieldValue()`, `reset()` or a container
  // keeping it as data, is data like any other, which the selector follows. So the clear is remembered, with the data
  // it was sent over, only until data other than its echo arrives. Only a clear is remembered: any other value the
  // field sends is data the selector reads as it reads data from outside. A value the container stores as it stores a
  // clear, such as a widget's own `''` in an entry, is a clear too. The form keeps it beside the type, so the
  // ui:required check reads the clear's echo as the field does. `sendOwnValue` reads the data the clear is sent over
  // from there too rather than closing over it: a handler that changed with the data would hand the value field a new
  // `onChange` on every edit, re-rendering every property of an `object` below it
  const sendOwnValue = useCallback(
    (value: unknown, changedFieldPath: FieldPath, errorSchema?: ErrorSchema<T>, changedId?: string) => {
      const kept = uiState.fallbackType(fieldPath, selector);
      if (changedFieldPath === fieldPath && kept?.owner === owner) {
        uiState.keepFallbackType(fieldPath, selector, { ...kept, ownClear: ownClearOf(value, clearedValue) });
      }
      onChange(value, changedFieldPath, errorSchema, changedId);
    },
    [fieldPath, selector, owner, clearedValue, onChange, uiState],
  );
  // The shown type rather than the kept one, which is the same once the effect below keeps it, so keeping it is no
  // change of the store for React to render again for
  const readShownType = () => {
    const kept = uiState.fallbackType(fieldPath, selector);
    const own = kept?.owner === owner ? kept : undefined;
    return getShownType(setup, formData, keptTypeIn(setup, own), isOwnClearEcho(own, formData), uiOptions.emptyValue);
  };
  const type = useSyncExternalStore(uiState.subscribe, readShownType, readShownType);
  // Keeping the type the selector is showing stops a selection the user can no longer see from coming back: with the old
  // one still kept, clearing the value would swap the field out for the type the data used to have. A clear stays while
  // the data is the data it was sent over or its echo, so the first data of any other value drops it
  useLayoutEffect(() => {
    const kept = uiState.fallbackType(fieldPath, selector);
    const ownClear =
      kept?.owner === owner && (Object.is(formData, kept.lastFormData) || Object.is(formData, kept.ownClear))
        ? kept.ownClear
        : undefined;
    uiState.keepFallbackType(fieldPath, selector, { type, typeList, owner, lastFormData: formData, ownClear });
  });

  const typesOptionSchema = useMemo(
    () => getFallbackTypeSelectionSchema(types, translateString(TranslatableString.Type), defaultType),
    [types, translateString, defaultType],
  );
  // The selector is a control of its own within the field, so the `ui:options.label` that turns the field's own label
  // off turns the selector's off with it. Nothing else in the caller's `uiSchema` describes the selector — the rest of
  // it describes the value — so that one option is all it is given. It is given either way, since the selector is a
  // `SchemaField` that would otherwise read a `ui:globalOptions` label the field's own one beat
  const typeSelectorUiSchema = useMemo(
    () => ({ [UI_OPTIONS_KEY]: { label: uiBooleanOption(label) !== false } }),
    [label],
  );
  // The selector's `SchemaField` sits at a path no data is stored at, so the blur it names is replaced by this field's
  // own, which touches nothing, as an option selector's does
  const handleTypeSelectorBlur = useSendBlur(fieldPath, onBlur, 'nothing', true);

  // Exactly one of the two fields renders the title: the outer one where a template's label names the value, which its
  // plan gives a control only where the value is one, and the value field otherwise, as where the theme declares the
  // field drawing its own label. Only a custom field renders this one without a plan, however the form reached it, and
  // that field is taken to draw no label of its own, so the value field draws it. So does the value field below a label
  // drawn above this one, as for an option's type selector: that label is the field above's, not this schema's title
  const isLabelled = presentation?.control !== undefined && presentation.label.by === 'template';
  // Without the constants only the branch the data takes lists, as `SchemaField` picked this field without them: the
  // value field would turn into a select of them as one is typed, taking the focus from the input
  const fieldSchema = useMemo(
    () => withoutUnionBranchConstants<T, S, F>(schema, registry.schemaUtils),
    [schema, registry.schemaUtils],
  );
  const valueSchema = useMemo(
    () => getValueSchema<S>(fieldSchema, type, translateString(TranslatableString.Value), isLabelled),
    [fieldSchema, type, translateString, isLabelled],
  );
  const valueUiSchema = useMemo(
    () => getValueUiSchema<T, S, F>(schema, type, uiSchema, widgets),
    [schema, type, uiSchema, widgets],
  );

  const { SchemaField } = fields;
  const valueField = <SchemaField {...props} schema={valueSchema} uiSchema={valueUiSchema} onChange={sendOwnValue} />;
  const selectorsBelow = useMemo(
    () => ({ ...selectorsAbove, type: typeSelectorDepth }),
    [selectorsAbove, typeSelectorDepth],
  );
  const typeSelectorId = fallbackTypeSelectorId(id, typeSelectorDepth);
  // A value with a heading of its own leaves the field no control for its errors and help to describe, so the type
  // selector beside it is described by them and marked invalid while errors show, as an option selector beside a
  // container is. Its plan is built from the parts that describe alone, so its label, description and help stay its own,
  // and a part `FieldPresentation` gains later isn't handed on
  const typeSelectorDescribers = useMemo<InheritedPresentation | undefined>(
    () =>
      presentation && presentation.control === undefined && (type === 'object' || type === 'array')
        ? {
            id: typeSelectorId,
            plan: {
              label: { text: '', by: 'none', id: presentation.label.id, requiredMarker: false },
              description: { text: '', by: 'none', id: presentation.description.id },
              help: { by: 'none', id: presentation.help.id },
              errors: presentation.errors,
              describedBy: presentation.describedBy,
              showLabel: presentation.showLabel,
            },
            title: '',
            schemaDescription: '',
          }
        : undefined,
    [presentation, type, typeSelectorId],
  );

  // One type is not a choice to be made, so the value field renders alone: without a control that can only be left as
  // it is, and without the template that lays that control out above it, whose wrapper would otherwise put a theme's
  // card or panel chrome and the gap meant for the control around an ordinary field. This arises whenever something
  // other than the type sent the schema here — a `ui:field` or a `$id` naming this field — since a schema naming one
  // type is otherwise rendered by the field for it
  if (!rendersTypeSelector<S>(schema)) {
    return valueField;
  }

  const typeSelectorFieldPath = toFieldPath('__internal_type_selector', fieldPath);
  const onTypeChange = (newType: T | undefined) => {
    const selected = types.find((aType) => aType === newType);
    if (selected) {
      const value = castToNewType(formData, selected, clearedValue === undefined);
      // Kept with the type, so the render the pick starts reads the clear a switch to a type the value has no reading
      // in sends, even where the data stays as it was
      uiState.selectFallbackType(fieldPath, selector, {
        type: selected,
        typeList,
        owner,
        lastFormData: formData,
        ownClear: ownClearOf(value, clearedValue),
      });
      // The errors raised against the old value describe a type it no longer has, so an empty raise takes them off:
      // passing none would leave them standing
      onChange(value, fieldPath, {}, id);
    }
  };

  const { FallbackFieldTemplate } = getTemplates<T, S, F>(registry, uiOptions);

  return (
    <FallbackFieldTemplate
      schema={schema}
      registry={registry}
      typeSelector={
        <PresentationContext value={typeSelectorDescribers}>
          <SchemaField
            fieldPath={typeSelectorFieldPath}
            id={typeSelectorId}
            name={`${name}__fallback_type`}
            schema={typesOptionSchema as S}
            uiSchema={typeSelectorUiSchema}
            formData={type as T}
            onChange={onTypeChange}
            onBlur={handleTypeSelectorBlur}
            onFocus={onFocus}
            registry={registry}
            disabled={disabled}
            readonly={readonly}
          />
        </PresentationContext>
      }
      schemaField={<SelectorsAboveContext value={selectorsBelow}>{valueField}</SelectorsAboveContext>}
    />
  );
}

/**
 * The `FallbackField` component is used to render a field for unsupported or unknown schema types. If
 * `useFallbackUiForUnsupportedType` is enabled in the `globalUiOptions`, it provides a type selector. Otherwise it
 * renders the unsupported-field template, which has no control for a label to name, under the title and description
 * its plan has it draw itself
 */
export default function FallbackField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FallbackFieldProps<T, S, F>) {
  const { id, schema, uiSchema, registry } = props;
  const { translateString, globalFormOptions } = registry;
  if (globalFormOptions.useFallbackUiForUnsupportedType) {
    return <FallbackUiField<T, S, F> {...props} />;
  }

  const reason = props.reason ?? translateString(TranslatableString.UnknownFieldType, [String(schema.type)]);
  const { UnsupportedFieldTemplate } = getTemplates<T, S, F>(registry, getUiOptions<T, S, F>(uiSchema));

  return (
    <OwnTitleAndDescription<T, S, F> {...props}>
      <UnsupportedFieldTemplate schema={schema} uiSchema={uiSchema} id={id} reason={reason} registry={registry} />
    </OwnTitleAndDescription>
  );
}
