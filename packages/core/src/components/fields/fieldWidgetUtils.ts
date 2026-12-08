import { useState } from 'react';
import {
  JSON_SCHEMA_TYPES,
  ADDITIONAL_PROPERTY_FLAG,
  ANY_OF_KEY,
  deepEquals,
  enumOptionsIsSelected,
  fieldPathEndsWithIndex,
  getByPath,
  getDescribedControlAttributes,
  getSchemaType,
  getSelectFieldType,
  getSchemaOwnTypes,
  getUiOptions,
  getXxxOfKey,
  getXxxOfOptions,
  guessType,
  hasSchemaMarker,
  hasWidget,
  isConstantOptionList,
  isConstantSelect,
  isCustomWidget,
  isObject,
  isTupleSchema,
  ITEMS_KEY,
  mergeOptionDefinitions,
  ONE_OF_KEY,
  optionsList,
  renderedOptionsUiSchema,
  resolveUiSchema,
  resolveDefaultWidget,
  RJSF_REF_KEY,
  toConstant,
  UI_GLOBAL_OPTIONS_KEY,
  UI_OPTIONS_KEY,
  UI_WIDGET_KEY,
  uiBooleanOption,
} from '@rjsf/utils';
import type {
  ContainerFieldTemplateProps,
  EnumOptionsType,
  Field,
  FieldPath,
  FieldPresentation,
  FieldProps,
  FieldTemplateProps,
  FormContextType,
  GlobalUISchemaOptions,
  PartPresentation,
  Registry,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
  UIOptionsType,
  Widget,
  WidgetProps,
} from '@rjsf/utils';

import type { SchemaTypeName } from '../schemaTypeName.ts';
import { getFirstOption, getSelectorField, resolveSelectorWidget } from './layoutMultiSchemaFieldSelector.ts';

/**
 * Get the types the type selection component offers for a schema: the ones the schema allows, or every JSON Schema
 * type for a schema that allows no particular one.
 * @param schema - The schema being rendered by the fallback UI.
 */
export function getFallbackTypes<S extends StrictRJSFSchema = RJSFSchema>(schema: S): SchemaTypeName[] {
  return getSchemaOwnTypes<S>(schema) ?? [...JSON_SCHEMA_TYPES];
}

/** How `ArrayField` renders an array: as one widget (`multiSelect`, `customWidget`, `files`), as a list of items
 * (`fixed`, `normal`), or as the unsupported-field template when the schema declares neither `items` nor `prefixItems`
 */
export type ArrayFieldMode = 'unsupported' | 'multiSelect' | 'customWidget' | 'fixed' | 'files' | 'normal';

/** Decides how `ArrayField` renders `schema`, which `SchemaField` also reads to plan the field, so the two can't tell
 * the array apart
 *
 * @param schema - The schema of the array
 * @param uiSchema - The uiSchema of the array
 * @param registry - The registry, whose `schemaUtils` and `globalFormOptions` are read
 * @returns - How the array renders
 */
export function getArrayFieldMode<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, uiSchema: UiSchema<T, S, F> | undefined, registry: Registry<T, S, F>): ArrayFieldMode {
  const { schemaUtils, globalFormOptions } = registry;
  if (!declaresItems<S>(schema) && !globalFormOptions.useFallbackUiForUnsupportedType) {
    return 'unsupported';
  }
  const arraySchema = withFallbackItems<S>(schema);
  if (schemaUtils.isMultiSelect(arraySchema)) {
    return 'multiSelect';
  }
  if (isCustomWidget<T, S, F>(uiSchema)) {
    return 'customWidget';
  }
  if (isTupleSchema<S>(arraySchema)) {
    return 'fixed';
  }
  if (schemaUtils.isFilesArray(arraySchema, uiSchema)) {
    return 'files';
  }
  return 'normal';
}

/** Whether the array `schema` declares its items, through `items` or `prefixItems` */
export function declaresItems<S extends StrictRJSFSchema = RJSFSchema>(schema: S) {
  return ITEMS_KEY in schema || 'prefixItems' in schema;
}

/** Gets the schema `ArrayField` renders an array with: one that declares no `items` takes an items schema with no type,
 * which the fallback UI renders through `FallbackField`. A `prefixItems` tuple without `items` keeps none, so that, as
 * a tuple `items` without `additionalItems`, it renders no item past its positions
 *
 * @param schema - The schema of the array
 * @returns - The schema, with an untyped `items` where it declares its items through neither keyword
 */
export function withFallbackItems<S extends StrictRJSFSchema = RJSFSchema>(schema: S): S {
  return declaresItems<S>(schema) ? schema : { ...schema, [ITEMS_KEY]: { type: undefined } };
}

/** The widget each widget-rendering mode of `ArrayField` falls back to when the `uiSchema` names none, which
 * `ArrayField` renders with and `getArrayFieldWidget()` plans with
 */
export const ARRAY_MODE_DEFAULT_WIDGETS: Readonly<Record<'multiSelect' | 'files', string>> = {
  multiSelect: 'select',
  files: 'files',
};

/** Gets the widget `StringField`, and `NumberField` through it, renders a string with: the field's own `ui:widget`, or
 * the default `resolveDefaultWidget()` picks for the schema, along with the `enumOptions` it computed on the way, each
 * valued by its constant, see `constantValued()`
 *
 * @param schema - The schema of the field
 * @param uiSchema - The uiSchema of the field
 * @param registry - The registry, whose `schemaUtils` and `widgets` are read
 * @param [uiOptions] - The field's ui options, where its caller has read them already
 * @returns - The widget and the `enumOptions`, if the schema is a select
 */
export function resolveStringFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  registry: Registry<T, S, F>,
  uiOptions: UIOptionsType<T, S, F> = getUiOptions<T, S, F>(uiSchema),
): { widget: Widget<T, S, F> | string; enumOptions: EnumOptionsType<S>[] | undefined } {
  const { defaultWidget, enumOptions } = resolveDefaultWidget<T, S, F>(
    schema,
    uiSchema,
    registry.schemaUtils,
    registry.widgets,
  );
  const { widget = defaultWidget } = uiOptions;
  return { widget, enumOptions: constantValued<S>(enumOptions) };
}

/** Values each option of a select by its own constant, which is what the select stores. `optionsList()` values a
 * constant declaring the property a discriminator or `ui:optionsSchemaSelector` names by that property instead, which
 * the schema doesn't accept as the field's value
 *
 * @param options - The options `optionsList()` read
 * @returns - The options, each valued by its constant, or `undefined` when there is no list or one isn't a constant
 */
export function constantValued<S extends StrictRJSFSchema = RJSFSchema>(options: EnumOptionsType<S>[] | undefined) {
  // A list a selector reads can hold an option that isn't a constant, which `toConstant()` throws for
  return isConstantOptionList<S>(options?.flatMap(({ schema }) => schema ?? []))
    ? options?.map((option) => (option.schema ? { ...option, value: toConstant<S>(option.schema) } : option))
    : undefined;
}

/** Reads the constant options of `base` and whether each is listed: whether `written`
 * resolved with that option as its value still offers it, so a select offers each option the branch its own value takes
 * allows, rather than those of the branch the current value takes
 *
 * @param written - The schema as written, before its conditions are resolved for any value
 * @param base - `written` resolved with no data, or without its `if`, which the options are read from
 * @param uiSchema - The uiSchema labelling the options, its entries ordered against `base`
 * @param schemaUtils - The `SchemaUtils` that resolves `written` for each option's value
 * @returns - Each option with whether it is listed, or `undefined` when `base` offers no constants
 */
export function listedOptionsOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  written: S,
  base: S,
  uiSchema: UiSchema<T, S, F>,
  schemaUtils: SchemaUtilsType<T, S, F>,
): { option: EnumOptionsType<S>; listed: boolean }[] | undefined {
  // Constants taking the same branch share their resolved schema, whose lists are read once for all of them
  const valuesListed = new Map<S, Set<unknown>[]>();
  const rootSchema = schemaUtils.getRootSchema();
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
              ['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas', 'dependencies'].includes(
                key,
              ),
          )),
    );
  // Walked the first time a `$ref` is followed, so a form with none pays nothing
  const walked: { followsRefs?: boolean } = {};
  // A local pointer, as written; one percent-encoded, or not local, names no definition
  const definitionOf = (ref: unknown) => {
    if (typeof ref !== 'string' || !ref.startsWith('#/') || ref.includes('%')) {
      return undefined;
    }
    walked.followsRefs ??= !nestedId(rootSchema);
    return walked.followsRefs
      ? getByPath(
          rootSchema,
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
  // A schema with a `not` of its own keeps it in `base`, so one whose empty field resolves to none skips the walk a
  // `$ref` costs
  const writtenOwn = base.not === undefined ? undefined : alone(written);
  // `retrieveSchema()` deep-merges a branch's `not` into the schema's own, which can make a `const` neither wrote
  // (#6085) and keeps its own over the empty one of a `false` branch, so `written` is resolved without its own `not`,
  // which is read apart
  const ownNot: unknown = isObject(writtenOwn) ? writtenOwn.not : undefined;
  const branched = ownNot === undefined ? written : { ...(writtenOwn as S), not: undefined };
  // A schema reaching its own `not` through a `$ref` it keeps, one with siblings or one not followed, leaves it merged
  // into the branch's, so neither is read, even where no branch changed it: the empty field's can be the merged one.
  // A kept `$ref` whose definition holds no `not` merges none, so the branch's is read
  const kept = isObject(writtenOwn) && '$ref' in writtenOwn ? alone({ $ref: writtenOwn.$ref }) : writtenOwn;
  const readsBranchNot =
    base.not === undefined || (isObject(kept) && !('$ref' in kept) && (kept === writtenOwn || kept.not === undefined));
  // `retrieveSchema()` leaves a branch's options as written, so a lone `$ref` among them is read as its definition
  const defined = (list: unknown) =>
    Array.isArray(list)
      ? list.map((each: unknown) => {
          const definition = alone(each);
          return isObject(definition) ? definition : each;
        })
      : list;
  return constantValued<S>(optionsList<T, S, F>(base, uiSchema))?.map((option) => {
    const { value } = option;
    // A value that isn't an object is found by `has()` or `includes()`, so only an object is compared deeply
    const holds = (values: Iterable<unknown>) =>
      typeof value === 'object' && [...values].some((each) => deepEquals(each, value));
    const resolved = schemaUtils.retrieveSchema(branched, value as T);
    let lists = valuesListed.get(resolved);
    if (!lists) {
      // A branch can narrow an `anyOf` with a `oneOf`, which `optionsList()` reads only the first of, so each is read
      // without the other, and an `enum`, which it reads before either, alone. A branch that leaves no list of constants
      // to read, such as one adding an `anyOf` that isn't of constants, rules no option out
      const read: S[] = [
        ...(resolved.enum ? [resolved] : []),
        { ...resolved, enum: undefined, oneOf: undefined, anyOf: defined(resolved.anyOf) },
        { ...resolved, enum: undefined, anyOf: undefined, oneOf: defined(resolved.oneOf) },
      ];
      lists = read.flatMap((only) => {
        const values = constantValued<S>(optionsList<T, S, F>(only, uiSchema))?.map((each) => each.value);
        return values ? [new Set(values)] : [];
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
      (resolved.const !== undefined && !deepEquals(resolved.const, value)) ||
      names(ownNot) ||
      (readsBranchNot && names(resolved.not));
    const listed = !rejected && lists.every((values) => values.has(value) || holds(values));
    return { option, listed };
  });
}

/** `uiSchema` resolved for `written`, its option entries ordered against the options of `base` and the `ui:definitions`
 * entries of those options applied, as `SchemaField`'s single select orders them
 *
 * @param written - The schema the uiSchema was written for
 * @param uiSchema - The uiSchema as written
 * @param base - The schema whose options the entries are ordered against
 * @param registry - The registry
 * @returns - The uiSchema with its entries ordered against `base`'s options
 */
export function orderedOptionsUiSchema<T, S extends StrictRJSFSchema, F extends FormContextType>(
  written: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  base: S,
  registry: Registry<T, S, F>,
) {
  return withOptionDefinitions<T, S, F>(
    withRenderedOptionEntries<T, S, F>(
      resolveUiSchema<T, S, F>(written, uiSchema, registry),
      base,
      registry.rootSchema,
    ),
    base,
    registry,
  );
}

/** The options `listedOptionsOf()` lists, with the option of each value the field holds or has held kept, so a held
 * value its schema doesn't list can be seen and changed, and once changed the options after it don't move up, the next
 * one into the place that has the focus
 *
 * @param listedOptions - The options, each with whether it is listed
 * @param held - The values the field holds
 * @returns - The options offered, or `undefined` when there are none to list
 */
export function useKeptOptions<S extends StrictRJSFSchema = RJSFSchema>(
  listedOptions: { option: EnumOptionsType<S>; listed: boolean }[] | undefined,
  held: unknown[],
) {
  const [keptValues, setKeptValues] = useState<unknown[]>([]);
  const newlyKept = (listedOptions ?? [])
    .filter(({ option: { value }, listed }) => !listed && !enumOptionsIsSelected<S>(value, keptValues))
    .filter(({ option: { value } }) => enumOptionsIsSelected<S>(value, held))
    .map(({ option }) => option.value);
  if (newlyKept.length > 0) {
    setKeptValues([...keptValues, ...newlyKept]);
  }
  return listedOptions?.flatMap(({ option, listed }) =>
    listed || enumOptionsIsSelected<S>(option.value, keptValues) ? [option] : [],
  );
}

/** The keyword a field offering `schema`'s options reads its ids and uiSchema from. A field named on an empty list keeps
 * that list's, as there is no option to read them from
 *
 * @param schema - The schema the field renders
 * @returns - The keyword of the options, or of the list holding none
 */
export function optionsKeywordOf<S extends StrictRJSFSchema = RJSFSchema>(schema: S) {
  return getXxxOfKey<S>(schema) ?? (Array.isArray(schema[ANY_OF_KEY]) ? ANY_OF_KEY : ONE_OF_KEY);
}

/** Gets the widget `BooleanField` renders with: its `ui:widget`, or for none or a `null` one the widget declared for
 * `BooleanField`, or else a checkbox
 *
 * @param uiOptions - The field's ui options
 * @param registry - The registry, whose `presentation` is read
 * @returns - The widget
 */
export function getBooleanFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(uiOptions: UIOptionsType<T, S, F>, registry: Registry<T, S, F>): Widget<T, S, F> | string {
  return uiOptions.widget ?? registry.presentation.fields.BooleanField?.widget ?? 'checkbox';
}

/** Whether `BooleanField` lists a schema's constant `anyOf`/`oneOf` options. Unlike `optionsList()`, which reads an `enum`
 * first, it reads them before an `enum`, so they can title its values
 *
 * @param schema - The retrieved schema of the field
 * @returns - True when the options come from the constants rather than any `enum`
 */
export function booleanListsConstantOptions<S extends StrictRJSFSchema = RJSFSchema>(schema: S) {
  const keyword = getXxxOfKey<S>(schema);
  return keyword !== undefined && isConstantOptionList<S>(schema[keyword]);
}

/** Gets the single widget `ArrayField` renders an array with, or `undefined` when it renders a list of items or the
 * unsupported-field template
 *
 * @param schema - The schema of the array
 * @param uiSchema - The uiSchema of the array
 * @param registry - The registry
 * @returns - The widget, if the array renders as one
 */
function getArrayFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  registry: Registry<T, S, F>,
): Widget<T, S, F> | string | undefined {
  const mode = getArrayFieldMode<T, S, F>(schema, uiSchema, registry);
  if (mode !== 'multiSelect' && mode !== 'customWidget' && mode !== 'files') {
    return undefined;
  }
  const { widget = mode === 'customWidget' ? undefined : ARRAY_MODE_DEFAULT_WIDGETS[mode] } = getUiOptions<T, S, F>(
    uiSchema,
  );
  return widget;
}

/** Gets the widget `LayoutMultiSchemaField` renders its option selector with, from the schema's own `anyOf`/`oneOf`,
 * which the field renders the options of too, or `undefined` where it has no selector property, which the field throws
 * for
 *
 * @param schema - The schema of the field
 * @param uiSchema - The uiSchema of the field
 * @param registry - The registry
 * @returns - The widget, if the field has a selector property
 */
function getLayoutSelectorWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schema: S, uiSchema: UiSchema<T, S, F> | undefined, registry: Registry<T, S, F>): Widget<T, S, F> | undefined {
  const uiOptions = getUiOptions<T, S, F>(uiSchema, registry.globalUiOptions);
  const selectorField = getSelectorField<T, S, F>(schema, uiOptions);
  if (!selectorField) {
    return undefined;
  }
  const firstOption = getFirstOption<T, S, F>(schema, registry.schemaUtils, selectorField);
  return resolveSelectorWidget<T, S, F>(schema, firstOption, selectorField, uiOptions, registry.widgets).Widget;
}

/** Whether a widget is told to hide its label: unless its plan has it draw the label. A field with no label text has
 * none for anyone to draw, and there it says whether the widget draws the description, which a widget that keys its
 * description on `hideLabel` still has to draw
 *
 * @param presentation - The plan of the field the widget renders the value of
 * @returns - The `hideLabel` the widget receives
 */
function hidesWidgetLabel({ label, description }: FieldPresentation): boolean {
  if (label.by === 'none') {
    return description.by !== 'self';
  }
  return label.by !== 'self';
}

/** Whether a field shows its label, as the deprecated `getDisplayLabel()` decides. The one place core asks it, for the
 * deprecated props a field without a plan hands on and, while planning, whether the fallback UI labels a value other
 * than a boolean from outside
 *
 * @param registry - The registry's `schemaUtils` and `globalUiOptions`
 * @param schema - The field's schema
 * @param [uiSchema] - The field's uiSchema
 * @returns - True when the field shows its label
 */
export function displaysLabel<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  { schemaUtils, globalUiOptions }: Pick<Registry<T, S, F>, 'schemaUtils' | 'globalUiOptions'>,
  schema: S,
  uiSchema?: UiSchema<T, S, F>,
): boolean {
  // oxlint-disable-next-line typescript/no-deprecated -- kept through v7, and nothing in the plan answers it for those callers
  return schemaUtils.getDisplayLabel(schema, uiSchema, globalUiOptions);
}

/** Gets the `label` and deprecated `hideLabel` a field hands the widget it renders, for the widget to spread: the
 * field's label from its plan, whoever draws it, and whether the widget draws it, or, for a field rendered without a
 * plan, the field's own label and whether `displaysLabel()` shows it. The one place a field sets `hideLabel`
 *
 * @param presentation - The field's plan, if `SchemaField` built one
 * @param ownLabel - The label the field computes for itself, used without a plan
 * @param showsLabel - Whether the field shows its label without a plan, called only then
 * @returns - The `label` and `hideLabel` for the widget
 */
export function getWidgetLabelProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  presentation: FieldPresentation | undefined,
  ownLabel: string,
  showsLabel: () => boolean,
): Pick<WidgetProps<T, S, F>, 'label' | 'hideLabel'> {
  const hideLabel = presentation ? hidesWidgetLabel(presentation) : !showsLabel();
  // oxlint-disable-next-line typescript/no-deprecated -- set for a widget that doesn't read `presentation`
  return { label: presentation ? presentation.label.text : ownLabel, hideLabel };
}

/** Gets the deprecated `rawErrors` a field hands the widget it renders, for a widget that doesn't read `presentation`:
 * the field's own error messages, whatever `ui:hideError` says, so the widget can render them its own way. The one
 * place a field sets them
 *
 * @param rawErrors - The field's own error messages
 * @returns - The `rawErrors` for the widget
 */
export function getWidgetErrorProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(rawErrors: string[] | undefined): Pick<WidgetProps<T, S, F>, 'rawErrors'> {
  // oxlint-disable-next-line typescript/no-deprecated -- set for a widget that doesn't read `presentation`
  return { rawErrors };
}

/** Gets the deprecated `rawErrors` a field hands the field component it renders, for one that doesn't read
 * `presentation`: the field's own error messages, whatever `ui:hideError` says, so the component can render them its
 * own way. The one place a field component is handed them
 *
 * @param rawErrors - The field's own error messages
 * @returns - The `rawErrors` for the field component
 */
export function getFieldErrorProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(rawErrors: string[] | undefined): Pick<FieldProps<T, S, F>, 'rawErrors'> {
  // oxlint-disable-next-line typescript/no-deprecated -- set for a field component that doesn't read `presentation`
  return { rawErrors };
}

/** Gets the error props an array or object hands its container template: `hasErrors`, its own errors as `ui:hideError`
 * leaves them, as `SchemaField` works out its `FieldTemplate`'s, and the deprecated `rawErrors`, for one that doesn't
 * read `presentation`, the container's own error messages, whatever `ui:hideError` says, as a widget is handed them.
 * The one place a container template is handed them
 *
 * @param rawErrors - The container's own error messages
 * @param hideError - Whether the container hides its errors
 * @returns - The `hasErrors` and `rawErrors` for the container template
 */
export function getContainerErrorProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  rawErrors: string[] | undefined,
  hideError: boolean | undefined,
): Pick<ContainerFieldTemplateProps<T, S, F>, 'hasErrors' | 'rawErrors'> {
  // oxlint-disable-next-line typescript/no-deprecated -- set for a container template that doesn't read `presentation`
  return { hasErrors: !hideError && (rawErrors?.length ?? 0) > 0, rawErrors };
}

/** Gets the parts of a field's plan its template draws, from which the deprecated props a template that doesn't read
 * `presentation` renders from are derived, so it draws a part exactly where the plan says the template draws it
 *
 * @param presentation - The field's plan, if one was built
 * @returns - The description, help and error messages the template draws, if any
 */
export function getTemplateParts(presentation: FieldPresentation | undefined) {
  return {
    description: presentation?.description.by === 'template' ? presentation.description : undefined,
    help: presentation?.help.by === 'template' ? presentation.help.text : undefined,
    errors: presentation?.errors.by === 'template' ? presentation.errors.messages : undefined,
  };
}

/** Returns whether the object declares `key` in its own `properties`, rather than holding it as an extra key
 * `retrieveSchema()` stubbed in among them for the form data. A stub is told from a declared property by the flag it
 * carries. The name is read as an own property, since a key called `constructor` or `toString` would otherwise be
 * answered for by `Object.prototype`.
 *
 * @param schemaProperties - The `properties` of the resolved object schema
 * @param key - The property name to check
 * @returns - True when the object declares the name itself, rather than taking it as an additional property
 */
export function declaresProperty<S extends StrictRJSFSchema = RJSFSchema>(
  schemaProperties: NonNullable<S['properties']>,
  key: string,
) {
  return Object.hasOwn(schemaProperties, key) && !hasSchemaMarker(schemaProperties[key], ADDITIONAL_PROPERTY_FLAG);
}

/** Returns `schema` without the `ADDITIONAL_PROPERTY_FLAG` that has its template draw the input and remove button of
 * an extra key, for a field whose key is edited elsewhere or not at all
 *
 * @param schema - The field's schema, which may be a boolean subschema
 * @returns - The schema without `ADDITIONAL_PROPERTY_FLAG`, or `schema` itself where the flag is unset, as it is when
 *   absent, `undefined` or `false`
 */
export function withoutAdditionalFlag<S extends StrictRJSFSchema = RJSFSchema>(schema: S): S {
  if (!hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG)) {
    return schema;
  }
  const unflagged = { ...schema };
  Reflect.deleteProperty(unflagged, ADDITIONAL_PROPERTY_FLAG);
  return unflagged;
}

/** Returns the uiSchema of an `additionalProperties` entry, which has no Optional Data Controls: they say optional data
 * is absent, while an entry whose key is there is present and is taken away by its key, so their Remove could only leave
 * the empty value its key is kept with. Set in both spellings, since `getUiOptions()` reads the two in key order
 *
 * @param [rawUiSchema] - The uiSchema of the entry, as the caller supplied it, since `resolveUiSchema()` hasn't normalized
 *        it yet, so it can be any value
 * @returns - A copy of `uiSchema` turning the Optional Data Controls off for the entry
 */
export function withoutOptionalControls<T, S extends StrictRJSFSchema, F extends FormContextType>(
  rawUiSchema?: UiSchema<T, S, F>,
): UiSchema<T, S, F> {
  const uiSchema: UiSchema<T, S, F> = isObject(rawUiSchema) ? rawUiSchema : {};
  const options: UIOptionsType<T, S, F> = {
    ...(isObject(uiSchema[UI_OPTIONS_KEY]) ? uiSchema[UI_OPTIONS_KEY] : {}),
    enableOptionalDataFieldForType: [],
  };
  return { ...uiSchema, 'ui:enableOptionalDataFieldForType': [], [UI_OPTIONS_KEY]: options };
}

/** The value a container field stores for what its child at `fieldPath` sends. A cleared child sends `undefined`,
 * which would take its slot out of the data, so an array item is stored as `null`, which keeps its index and gives the
 * validator an item to check (https://github.com/tdegrunt/jsonschema/issues/206), and an `additionalProperties` entry
 * as `''`, which keeps its key and the key input with it. A field that announces a key move with its change, as an
 * option switch does, sends this value itself, so the change that reaches the form carries the value the move was
 * announced with. The overload is the one trust point that the stored value is of the type the child's `onChange`
 * hands over, as `FieldProps['onChange']` types a change at any depth
 *
 * @param value - The value the child sends
 * @param fieldPath - The `FieldPath` of the child
 * @param isAdditionalProperty - Whether the child is an `additionalProperties` entry of its object
 * @returns - The value the container stores
 */
export function storedValue<V>(value: V, fieldPath: FieldPath, isAdditionalProperty: boolean): V;
export function storedValue(value: unknown, fieldPath: FieldPath, isAdditionalProperty: boolean): unknown {
  if (value !== undefined) {
    return value;
  }
  if (fieldPathEndsWithIndex(fieldPath)) {
    return null;
  }
  return isAdditionalProperty ? '' : undefined;
}

/** `uiSchema` with the form's global UI options, for a `getDefaultFormState()` call on part of the schema, which reads
 * them off the uiSchema it is handed: a field's own entry does not carry the root's. They say where the Optional Data
 * Controls show an optional object without its fields, whose `null` fills the defaults leave out, so data a control adds
 * leaves such an object out as the data the form mounts with does
 *
 * @param uiSchema - The uiSchema of the part of the schema
 * @param globalUiOptions - The form's global UI options, from the `registry`
 * @returns - The uiSchema to compute the defaults with
 */
export function withGlobalUiOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F> | undefined,
  globalUiOptions: GlobalUISchemaOptions | undefined,
): UiSchema<T, S, F> | undefined {
  if (!globalUiOptions) {
    return uiSchema;
  }
  return uiSchema
    ? { ...uiSchema, [UI_GLOBAL_OPTIONS_KEY]: globalUiOptions }
    : { [UI_GLOBAL_OPTIONS_KEY]: globalUiOptions };
}

/** Whether a container rendered without a plan draws its own heading and description: unless `ui:label: false` turns
 * them off
 *
 * @param label - The container's `ui:label`
 * @returns - True when the container draws them
 */
export function showsOwnHeadingWithoutPlan(label: unknown): boolean {
  return uiBooleanOption(label) ?? true;
}

/** Gets the heading an object or array draws itself. Under its plan: none where the plan gives its label to someone
 * else, and otherwise the plan's label, except that the key input beside an `additionalProperties` entry already shows
 * its key, which labels the entry, so the entry is headed by the `ui:title` or the schema `title` naming such entries
 * where there is one. Without a plan: its own title, unless `ui:label: false` turns it off. Its template is handed
 * exactly this as its `title`, so a template reading only `title` draws that heading and lays out what it would put
 * beside it elsewhere where it is empty
 *
 * @param presentation - The container's plan, if `SchemaField` built one
 * @param schema - The container's schema
 * @param uiOptions - The container's ui options
 * @param ownTitle - The title the container draws without a plan
 * @returns - The heading the container draws, or the empty string for none
 */
export function getContainerHeading<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(presentation: FieldPresentation | undefined, schema: S, uiOptions: UIOptionsType<T, S, F>, ownTitle: string): string {
  if (!presentation) {
    return showsOwnHeadingWithoutPlan(uiOptions.label) ? ownTitle : '';
  }
  if (presentation.label.by !== 'self') {
    return '';
  }
  return (
    (hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG) && (uiOptions.title || schema.title)) || presentation.label.text
  );
}

/** Gets the deprecated `displayLabel` and `rawErrors` a field hands its template, for a template that doesn't read
 * `presentation`: whether its plan has the template draw the label, and the field's errors unless `ui:hideError` hides
 * them. The one place core sets them
 *
 * @param presentation - The field's plan, if one was built
 * @param errors - The field's own error messages
 * @param hideError - Whether `ui:hideError` hides the field's errors
 * @returns - The `displayLabel` and `rawErrors` for the template
 */
export function getDeprecatedTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  presentation: FieldPresentation | undefined,
  errors: string[] | undefined,
  hideError: boolean | undefined,
): Pick<FieldTemplateProps<T, S, F>, 'displayLabel' | 'rawErrors'> {
  const displayLabel = presentation?.label.by === 'template';
  const rawErrors = hideError ? undefined : errors;
  // oxlint-disable-next-line typescript/no-deprecated -- set for a template that doesn't read `presentation`
  return { displayLabel, rawErrors };
}

/** Gets the single widget the field component renders its value with, as the field itself picks it, so `SchemaField`
 * plans the field with the widget the field renders rather than predicting one. A component registered under one of
 * core's widget-rendering field keys is taken to pick its widget the way core's does; any other renders no single
 * widget `SchemaField` can know of
 *
 * @param field - The field component `SchemaField` renders
 * @param schema - The schema it renders
 * @param uiSchema - The uiSchema it renders
 * @param registry - The registry
 * @returns - The widget, if the field renders one
 */
export default function getFieldWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  field: Field<T, S, F>,
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  registry: Registry<T, S, F>,
): Widget<T, S, F> | string | undefined {
  const { fields } = registry;
  if (field === fields.StringField || field === fields.NumberField) {
    return resolveStringFieldWidget<T, S, F>(schema, uiSchema, registry).widget;
  }
  if (field === fields.BooleanField) {
    return getBooleanFieldWidget<T, S, F>(getUiOptions<T, S, F>(uiSchema), registry);
  }
  if (field === fields.ArrayField) {
    return getArrayFieldWidget<T, S, F>(schema, uiSchema, registry);
  }
  if (field === fields.LayoutMultiSchemaField) {
    return getLayoutSelectorWidget<T, S, F>(schema, uiSchema, registry);
  }
  return undefined;
}

/** Gets a part of a field's plan with the field's own drawing of it taken away, so nothing draws a part the field was
 * planned to draw itself
 *
 * @param part - The part of the plan
 * @returns - The part, `none` where the field was to draw it
 */
export function withoutOwnDrawing<P extends PartPresentation>(part: P): P {
  return part.by === 'self' ? { ...part, by: 'none' } : part;
}

/** Gets a field's label, description, help and errors with the field's own drawing of each taken away
 *
 * @param presentation - The field's plan
 * @returns - The four parts, each `none` where the field was to draw it
 */
export function withoutOwnParts({ label, description, help, errors }: FieldPresentation) {
  return {
    label: withoutOwnDrawing(label),
    description: withoutOwnDrawing(description),
    help: withoutOwnDrawing(help),
    errors: withoutOwnDrawing(errors),
  };
}

/** Gets a plan's `describedBy` without the ids of parts it leaves to the field below, and its control described by the
 * parts still left, marked invalid while its errors show, so neither names a part nothing draws here
 *
 * @param presentation - The plan
 * @param ids - The ids of the parts left to the field below
 * @returns - The plan's `describedBy` and `control`
 */
export function withoutDescribers(
  presentation: FieldPresentation,
  ids: ReadonlySet<string>,
): Pick<FieldPresentation, 'describedBy' | 'control'> {
  const { describedBy, control, errors } = presentation;
  const shownDescribers = describedBy.filter((id) => !ids.has(id));
  if (!control) {
    return { describedBy: shownDescribers, control };
  }
  const { 'aria-describedby': _describedBy, 'aria-invalid': _invalid, ...attributes } = control.attributes;
  return {
    describedBy: shownDescribers,
    control: {
      ...control,
      attributes: { ...attributes, ...getDescribedControlAttributes(shownDescribers, errors.messages) },
    },
  };
}

/** What `SchemaField` needs to know about a retrieved schema that may be a select */
export interface SelectSchemaInfo<S extends StrictRJSFSchema> {
  /** The retrieved schema, with a `type` inferred from its constants when it is a typeless `oneOf`/`anyOf` select */
  schema: S;
  /** Whether the `type` was inferred rather than declared */
  hasInferredType: boolean;
  /** The keyword the schema's options are read from, if it has any */
  xxxOfKey: typeof ANY_OF_KEY | typeof ONE_OF_KEY | undefined;
  /** The non-empty constant options of that keyword, when they all are constants */
  constantOptions: S[] | undefined;
  /** Whether the schema is an `enum`, empty or not, or a `oneOf`/`anyOf` of constants, see `isConstantSelect()` */
  isSelectSchema: boolean;
  /** Whether that select offers at least one option */
  hasConstantOptions: boolean;
}

/** Works out whether a retrieved schema is a select, reading its options from the same keyword `isSelect()` and
 * `optionsList()` read. A `oneOf`/`anyOf` whose options are all constants renders as a select through the field for the
 * schema's `type`, but JSON Schema doesn't require that `type`, and without it neither a field nor a widget can be
 * resolved, so it is inferred from the constant values.
 *
 * @param retrievedSchema - The retrieved schema for the field
 * @returns - The `SelectSchemaInfo` for the schema
 */
export function getSelectSchemaInfo<S extends StrictRJSFSchema = RJSFSchema>(retrievedSchema: S): SelectSchemaInfo<S> {
  const xxxOfKey = getXxxOfKey<S>(retrievedSchema);
  const options = xxxOfKey && retrievedSchema[xxxOfKey];
  const constantOptions = isConstantOptionList<S>(options) ? options : undefined;
  let schema = retrievedSchema;
  if (constantOptions && getSchemaType<S>(retrievedSchema) === undefined) {
    // `toConstant()` throws for an option that isn't a constant, which is why only a list of them is mapped
    const types = [...new Set(constantOptions.map((option) => guessType(toConstant<S>(option))))];
    schema = { ...retrievedSchema, type: getSelectFieldType(types) };
  }
  return {
    schema,
    hasInferredType: schema !== retrievedSchema,
    xxxOfKey,
    constantOptions,
    // The schema is already retrieved, so it's checked directly rather than through `isSelect()`, which would resolve
    // it again. As for `isSelect()`, an empty `enum` still counts as a select, with nothing to choose. A list already
    // found to be all constants isn't scanned again, which a long one makes worth skipping
    isSelectSchema: constantOptions !== undefined || isConstantSelect<S>(schema, true),
    hasConstantOptions: constantOptions !== undefined || isConstantSelect<S>(schema),
  };
}

/** Returns `uiSchema` with its `anyOf`/`oneOf` entries in the order of the options `view` offers, as
 * `renderedOptionsUiSchema()` orders them, for `optionsList()`, which reads each option's entry by its position. An
 * `allOf` entry narrowing the field's list leaves fewer options than the entries describe
 *
 * @param uiSchema - The field's uiSchema
 * @param view - The field's schema as `retrieveSchema()` handed it out, not a copy, which can't be traced
 * @param rootSchema - The root schema
 * @returns - The uiSchema with its entries in rendered order, or `uiSchema` itself where they already are
 */
export function withRenderedOptionEntries<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F>,
  view: S,
  rootSchema: S,
): UiSchema<T, S, F> {
  const keyword = getXxxOfKey<S>(view);
  const entries = keyword && renderedOptionsUiSchema<T, S, F>(uiSchema, view, rootSchema);
  return !keyword || !entries || entries === uiSchema[keyword] ? uiSchema : { ...uiSchema, [keyword]: entries };
}

/** Returns the `ui:definitions` key of an option's `$ref`, where `ui:definitions` has an entry for it
 *
 * @param option - The option, with its own `$ref` resolved, if one is
 * @param [uiSchemaDefinitions] - The form's `ui:definitions`
 * @returns - The key, or undefined
 */
export function optionDefinitionRef<S extends StrictRJSFSchema>(
  option: S,
  uiSchemaDefinitions: object | undefined,
): string | undefined {
  const ref: unknown = Reflect.get(option, RJSF_REF_KEY) ?? option.$ref;
  return typeof ref === 'string' && uiSchemaDefinitions && Object.hasOwn(uiSchemaDefinitions, ref) ? ref : undefined;
}

/** Returns `uiSchema` with the `ui:definitions` entry of each option `view` offers merged under that option's entry, as
 * `mergeOptionDefinitions()` merges it, for entries in the order of those options. `resolveUiSchema()` merges none for
 * a field whose schema as written offers two lists, as one with an `allOf` list beside its own does
 *
 * @param uiSchema - The field's uiSchema, its entries in the order of the options `view` offers
 * @param view - The field's schema as `retrieveSchema()` handed it out
 * @param registry - The registry containing `uiSchemaDefinitions`
 * @returns - The uiSchema with the definitions merged, or `uiSchema` itself where there are none to merge
 */
export function withOptionDefinitions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F>,
  view: S,
  registry: Registry<T, S, F>,
): UiSchema<T, S, F> {
  const listed = getXxxOfOptions<S>(view);
  const given: unknown = listed && uiSchema[listed.key];
  const entries: UiSchema<T, S, F>[] = Array.isArray(given) ? given : [];
  const merged =
    listed &&
    mergeOptionDefinitions<T, S, F>(
      listed.options.map((option) => optionDefinitionRef<S>(option, registry.uiSchemaDefinitions)),
      entries,
      registry,
    );
  return !listed || merged === entries ? uiSchema : { ...uiSchema, [listed.key]: merged };
}

/** Returns `uiSchema` without a `ui:widget` in either of the spellings `getUiOptions()` reads, for a control that has no
 * implementation of it, since `getWidget()` throws rather than falling back
 *
 * @param uiSchema - The uiSchema to drop the widget from
 * @returns - The uiSchema without the widget
 */
export function withoutUiWidget<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F>,
): UiSchema<T, S, F> {
  const { [UI_WIDGET_KEY]: _widget, ...rest } = uiSchema;
  const { widget: _optionWidget, ...options } = uiSchema[UI_OPTIONS_KEY] ?? {};
  return {
    // The rest of a generic `UiSchema<T, S, F>` is a type the checker can't relate back to it
    ...(rest as UiSchema<T, S, F>),
    [UI_OPTIONS_KEY]: options,
  };
}

/** Whether the fallback UI's value field keeps its `ui:widget` on `type`, which `withoutUiWidget()` otherwise drops, since
 * a widget named for one member of a union has no implementation for the others. Read both to render the value and to
 * plan the field around it, so the plan can't label one widget while another renders. Checked against the schema with
 * its type pinned, which is all of the value schema `getWidget()` reads
 *
 * @param schema - The schema the fallback UI renders
 * @param type - The type the value is on
 * @param widget - The field's own `ui:widget`, if any
 * @param widgets - The registered widgets
 * @returns - True when there is no widget to drop or one implements it for `type`
 */
export function fallbackValueKeepsWidget<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  type: SchemaTypeName,
  widget: UIOptionsType<T, S, F>['widget'],
  widgets: Registry<T, S, F>['widgets'],
): boolean {
  return !widget || hasWidget<T, S, F>({ ...schema, type }, widget, widgets);
}

/** Gets the `uiSchema` the fallback UI's value field renders with on `type`, as far as its widget goes: `uiSchema`
 * without its `ui:widget` where `fallbackValueKeepsWidget()` finds no widget implementing it for that type
 *
 * @param schema - The schema the fallback UI renders
 * @param type - The type the value is on
 * @param uiSchema - The field's uiSchema
 * @param widgets - The registered widgets
 * @returns - `uiSchema`, without its `ui:widget` where it is dropped
 */
export function fallbackValueUiSchema<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  type: SchemaTypeName,
  uiSchema: UiSchema<T, S, F>,
  widgets: Registry<T, S, F>['widgets'],
): UiSchema<T, S, F> {
  return fallbackValueKeepsWidget<T, S, F>(schema, type, getUiOptions<T, S, F>(uiSchema).widget, widgets)
    ? uiSchema
    : withoutUiWidget<T, S, F>(uiSchema);
}
