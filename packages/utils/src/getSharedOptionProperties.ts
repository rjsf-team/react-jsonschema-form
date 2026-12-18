import { ADDITIONAL_PROPERTY_FLAG, ANY_OF_KEY, ONE_OF_KEY, OPTION_VALUES_FLAG, UI_OPTIONS_KEY } from './constants.ts';
import deepEquals from './deepEquals.ts';
import { selectOptionUiSchema } from './getOptionUiSchema.ts';
import getUiOptions from './getUiOptions.ts';
import getXxxOfKey from './getXxxOfKey.ts';
import hasSchemaMarker from './hasSchemaMarker.ts';
import isConstantOptionList from './isConstantOptionList.ts';
import isObject, { isSchemaObject } from './isObject.ts';
import mergeObjects from './mergeObjects.ts';
import { getByPath } from './pathUtils.ts';
import { definitionRefs, mergeOptionDefinitions } from './resolveUiSchema.ts';
import { renderedOptionsUiSchema, withOptionListEntries } from './schema/fieldShownOption.ts';
import { ownWrittenList } from './schema/writtenTrace.ts';
import toConstant from './toConstant.ts';
import type {
  FormContextType,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
  UiSchemaDefinitions,
} from './types.ts';

/** What the `anyOf`/`oneOf` option shown beside an object's own field says of a property both declare, see
 * `getSharedOptionProperties()`
 */
export interface SharedOptionProperty<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** The uiSchema entry the object's field renders the property with: the option's entry merged over the object's, or
   * the object's alone where the option adds nothing to it */
  readonly uiSchema?: UiSchema<T, S, F>;
  /** Whether the option requires the property */
  readonly required: boolean;
}

/** What `getSharedOptionProperties()` reads the form by: its root schema, its `ui:definitions` and what retrieves a
 * property's schema for its data
 */
export interface SharedOptionPropertiesRegistry<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** The form's root schema */
  rootSchema: S;
  /** The form's `ui:definitions` */
  uiSchemaDefinitions?: UiSchemaDefinitions<S, F>;
  /** Retrieves a property's schema for its data, as the form's `SchemaUtilsType` does */
  schemaUtils: Pick<SchemaUtilsType<T, S, F>, 'retrieveSchema'>;
}

/** What retrieves a property's schema for its data */
type Resolver<T, S extends StrictRJSFSchema, F extends FormContextType> = SharedOptionPropertiesRegistry<
  T,
  S,
  F
>['schemaUtils'];

/** The uiSchemas `getSharedOptionProperties()` merged, by what retrieved the schemas, then by the option's entry, or its
 * declaration where it has none, with the object's entry, the option's declaration and the field each was built for,
 * since one entry object can serve properties declaring different lists, and the field's values, which the labels are
 * laid out on, can change with the data while the rest stay. Each caller retrieves with its own, so a walk asking for
 * the entries leaves the ones a field keeps its `memo` by in place
 */
const mergedEntries = new WeakMap<
  object,
  WeakMap<
    object,
    {
      own: unknown;
      declaration: unknown;
      field: unknown;
      data: unknown;
      laidOut: unknown;
      merged: object | undefined;
    }
  >
>();

/** Returns what the `anyOf`/`oneOf` `option` shown beside an object's own field says of each property both declare,
 * which the object's field renders once, met with the option's declaration of it (see `retrieveSchema()`), while the
 * option's field leaves it out: the uiSchema entry the property renders with, and whether the option requires it. The
 * entry is the option's, merged with its `ui:definitions` entry as `MultiSchemaField` merges it, then over the object's
 * entry, as a `then`'s annotations win, with each `ui:enumNames` name, the object's and the option's, moved onto the
 * value it was written for wherever the property offers another list than the one it was written beside. Every reader
 * of a shared property's entry asks this: `ObjectField` and a `LayoutGridField` cell rendering it, and the walks of the
 * error titles, `getUiRequiredErrorSchema()` and `getDefaultFormState()`, so the property is titled, required, labelled
 * and filled alike in each. The entry is the same object while the two entries, the option's declaration of the
 * property and the field are, so a property's field keeps its `memo`; one a `ui:definitions` entry joins is built
 * anew, as the object's own schema changing renders the property again anyway.
 *
 * @param schema - The object's schema, retrieved for its data, offering the options
 * @param uiSchema - The object's uiSchema
 * @param option - The option shown, with its own `$ref` resolved
 * @param index - The option's index in the list
 * @param registry - The form's root schema, `ui:definitions` and what retrieves a schema for its data
 * @param [formData] - The object's data, which a property's nested objects are retrieved with to lay labels out on
 * @returns - What the option says of each property both declare, or undefined where the object offers no options
 */
export default function getSharedOptionProperties<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  uiSchema: UiSchema<T, S, F> | undefined,
  option: unknown,
  index: number,
  registry: SharedOptionPropertiesRegistry<T, S, F>,
  formData?: unknown,
): ReadonlyMap<string, SharedOptionProperty<T, S, F>> | undefined {
  if (!isSchemaObject<S>(option) || !getXxxOfKey<S>(schema)) {
    return undefined;
  }
  const { rootSchema, uiSchemaDefinitions, schemaUtils } = registry;
  const written =
    selectOptionUiSchema<T, S, F>(renderedOptionsUiSchema<T, S, F>(uiSchema, schema, rootSchema), undefined, index) ??
    {};
  const refs = definitionRefs(option).filter((ref) => uiSchemaDefinitions && Object.hasOwn(uiSchemaDefinitions, ref));
  const [entry] = mergeOptionDefinitions<T, S, F>([refs], [written], { rootSchema, uiSchemaDefinitions });
  const ownProperties = schema.properties ?? {};
  const shared = new Map<string, SharedOptionProperty<T, S, F>>();
  for (const key of Object.keys(option.properties ?? {})) {
    // An extra key `retrieveSchema()` stubbed in among the object's properties is no property the object declares
    if (Object.hasOwn(ownProperties, key) && !hasSchemaMarker(ownProperties[key], ADDITIONAL_PROPERTY_FLAG)) {
      const own = getByPath<UiSchema<T, S, F> | undefined>(uiSchema, key);
      const optionEntry = getByPath<UiSchema<T, S, F> | undefined>(entry, key);
      const declaration: unknown = option.properties?.[key];
      // Untyped code can give a non-object entry, which no `WeakMap` can key. Without an entry the titles of the
      // option's own constants, and the object's names keyed by value, can still label the field, so the merge is kept
      // by the declaration
      const keptBy: unknown = optionEntry ?? declaration;
      const merged = isObject(keptBy)
        ? mergedEntry<T, S, F>(
            own,
            isObject(optionEntry) ? optionEntry : undefined,
            declaration,
            schemaUtils,
            ownProperties[key],
            keptBy,
            isObject(formData) ? formData[key] : undefined,
            rootSchema,
          )
        : undefined;
      shared.set(key, {
        uiSchema: merged ?? own,
        required: Array.isArray(option.required) && option.required.includes(key),
      });
    }
  }
  return shared;
}

/** Returns `optionEntry` merged over `own`, the same object while both are, see `getSharedOptionProperties()`. Without
 * an `optionEntry`, it is undefined unless the option's declaration lays labels out on the field
 */
function mergedEntry<T, S extends StrictRJSFSchema, F extends FormContextType>(
  own: UiSchema<T, S, F> | undefined,
  optionEntry: UiSchema<T, S, F> | undefined,
  declaration: unknown,
  resolver: Resolver<T, S, F>,
  field: unknown,
  keptBy: object,
  propertyData: unknown,
  rootSchema: S,
): UiSchema<T, S, F> | undefined {
  // Only nested objects are retrieved with the data, so a property declaring none keeps its merge as the data changes
  const data = isSchemaObject<S>(declaration) && isObject(declaration.properties) ? propertyData : undefined;
  let byEntry = mergedEntries.get(resolver);
  if (!byEntry) {
    byEntry = new WeakMap();
    mergedEntries.set(resolver, byEntry);
  }
  const kept = byEntry.get(keptBy);
  const keeps = kept && kept.own === own && kept.declaration === declaration && kept.field === field;
  if (keeps && kept.data === data) {
    return kept.merged as UiSchema<T, S, F> | undefined;
  }
  const laidOut = withNestedValueKeyedLabels<T, S, F>(
    optionEntry ?? {},
    declaration,
    resolver,
    field,
    own,
    data,
    rootSchema,
  );
  // The data decides only the labels laid out on nested fields, so where they come out the same the merge is kept, and
  // each nested field keeps its `memo` as the property's data changes
  if (keeps && deepEquals(kept.laidOut, laidOut)) {
    byEntry.set(keptBy, { ...kept, data });
    return kept.merged as UiSchema<T, S, F> | undefined;
  }
  const [labelled, paired] = laidOut;
  const merged =
    optionEntry || Object.keys(labelled).length > 0
      ? withOptionLists<T, S, F>(mergeObjects(own ?? {}, labelled) as UiSchema<T, S, F>, own, paired, declaration)
      : undefined;
  byEntry.set(keptBy, { own, declaration, field, data, laidOut, merged });
  return merged;
}

/** Returns `optionEntry` with its labels laid out by `withValueKeyedLabels()` on `field`, and on the field of each
 * property the option's `declaration` declares in turn, retrieved with `data` so a `then` choosing its values counts,
 * and the entry `withOptionLists()` pairs with the object's `own`, without the list entries laid out, which are no
 * entries of the option's own list
 */
function withNestedValueKeyedLabels<T, S extends StrictRJSFSchema, F extends FormContextType>(
  optionEntry: UiSchema<T, S, F>,
  declaration: unknown,
  resolver: Resolver<T, S, F>,
  field: unknown,
  own: UiSchema<T, S, F> | undefined,
  data: unknown,
  rootSchema: S,
): [UiSchema<T, S, F>, UiSchema<T, S, F>] {
  const [labelled, laidOut] = withValueKeyedLabels<T, S, F>(
    optionEntry,
    declaration,
    resolver,
    field,
    own && getUiOptions<T, S, F>(own).enumNames,
    rootSchema,
  );
  let result = [labelled, laidOut ? { ...optionEntry, [ANY_OF_KEY]: undefined, [ONE_OF_KEY]: undefined } : optionEntry];
  const properties: unknown = isSchemaObject<S>(declaration) && declaration.properties;
  const offered: unknown =
    isObject(properties) && isSchemaObject<S>(field) && resolver.retrieveSchema(field, data as T).properties;
  for (const [key, child] of Object.entries(isObject(properties) ? properties : {})) {
    const optionChild: unknown = getByPath(optionEntry, key);
    const nested = withNestedValueKeyedLabels<T, S, F>(
      isObject(optionChild) ? (optionChild as UiSchema<T, S, F>) : {},
      child,
      resolver,
      isObject(offered) ? offered[key] : undefined,
      getByPath<UiSchema<T, S, F>>(own, key),
      isObject(data) ? data[key] : undefined,
      rootSchema,
    );
    if (Object.keys(nested[0]).length > 0) {
      result = result.map((entry, index) => ({ ...entry, [key]: nested[index] }));
    }
  }
  return result as [UiSchema<T, S, F>, UiSchema<T, S, F>];
}

/** Returns the name `names`, a `ui:enumNames` array or map, gives `value` at `index`. A map is keyed by strings, which
 * can't name an object or array value
 */
function nameIn(names: unknown, value: unknown, index: number): unknown {
  if (Array.isArray(names)) {
    return names[index];
  }
  return isObject(names) && (typeof value !== 'object' || value === null) ? names[String(value)] : undefined;
}

/** Returns `optionEntry` with its labels laid out on the values of every option the field offers, and whether its
 * list entries were, see `getSharedOptionProperties()`. The field may offer them, the option's among others, in a list
 * `retrieveSchema()` marks with `OPTION_VALUES_FLAG`, where the option's entry, describing its own list, would label
 * the wrong positions, as it would on an `enum` the object gives the property, offered in place of the option's. Where
 * that list is a list of constants and no `enum`, the entries of the option's own list of constants and
 * its `ui:enumNames` become the entries of the constants holding their values; where it is an `enum`, its
 * `ui:enumNames` array, or a `ui:options.enumNames` one, names the values of the option's own `enum`, and otherwise the
 * `ui:title`s of its own list of constants' entries do. A value of an `enum` the object gives the property that the
 * option names neither way keeps the name `ownNames`, the object's `enumNames` array or map, gives it, and failing
 * that the title of the option's constant holding it
 */
function withValueKeyedLabels<T, S extends StrictRJSFSchema, F extends FormContextType>(
  optionEntry: UiSchema<T, S, F>,
  declaration: unknown,
  resolver: Resolver<T, S, F>,
  field: unknown,
  ownNames: unknown,
  rootSchema: S,
): [UiSchema<T, S, F>, boolean] {
  const offered = isSchemaObject<S>(field) ? resolver.retrieveSchema(field) : undefined;
  if (!offered) {
    return [optionEntry, false];
  }
  // Resolved, so a declaration naming its values by `$ref` or in an `allOf` labels them too
  const resolved = isSchemaObject<S>(declaration) ? resolver.retrieveSchema(declaration) : undefined;
  const values: unknown = resolved?.enum;
  const constants = ([ANY_OF_KEY, ONE_OF_KEY] as const).flatMap((keyword): unknown[] =>
    isConstantOptionList<S>(resolved?.[keyword]) ? resolved[keyword] : [],
  );
  // An `enum` the object gives the property, which the field offers in place of the option's `enum` or constants, is
  // labelled by value too. It reads no list entries, so it is laid out even where it lists the constants' values as is
  const offeredEnum = Array.isArray(offered.enum) ? offered.enum : undefined;
  const offersOtherEnum =
    offeredEnum !== undefined &&
    (Array.isArray(values) ? values.length > 0 && !deepEquals(values, offeredEnum) : constants.length > 0);
  const flagged = hasSchemaMarker(offered, OPTION_VALUES_FLAG);
  // The object's `ui:enumNames` array names the values of the `enum` it was written beside, the object's own, so where
  // the field offers another list, as one the option narrows, each name moves onto its value. A map is keyed by value
  // already
  const ownList: unknown =
    Array.isArray(ownNames) && isSchemaObject<S>(field) && ownWrittenList<S>(field, rootSchema, 'enum');
  const ownValues = Array.isArray(ownList) ? ownList : undefined;
  const ownListMoved = ownValues !== undefined && offeredEnum !== undefined && !deepEquals(ownValues, offeredEnum);
  if (!flagged && !offersOtherEnum && !ownListMoved) {
    return [optionEntry, false];
  }
  const options = optionEntry[UI_OPTIONS_KEY];
  const list: unknown = offered[ONE_OF_KEY];
  const entries: [unknown, unknown][] = ([ANY_OF_KEY, ONE_OF_KEY] as const).flatMap((keyword) => {
    const own: unknown = resolved?.[keyword];
    const written: unknown = optionEntry[keyword];
    return isConstantOptionList<S>(own) && Array.isArray(written)
      ? own.map((constant, index): [unknown, unknown] => [toConstant<S>(constant), written[index]])
      : [];
  });
  // A list of constants the field keeps beside an `enum` is no list it offers
  if (offeredEnum !== undefined || !isConstantOptionList<S>(list)) {
    const offeredValues = offeredEnum ?? [];
    // Each spelling stays where the option wrote it, so it overrides the object's entry as it would unmerged. It names
    // the values of the option's own `enum`, so without one it names none, and the titles of its constants still do
    // The object's names describe its own `enum`, so they follow their values onto the list the field offers. Where that
    // list can't be traced, an array of them names no value of the flagged union of every option's values, which
    // replaces it
    const ownName = (value: unknown, index: number): unknown => {
      if (ownValues) {
        return nameIn(
          ownNames,
          value,
          ownValues.findIndex((own) => deepEquals(own, value)),
        );
      }
      // A map names its values wherever they are offered
      return flagged && Array.isArray(ownNames) ? undefined : nameIn(ownNames, value, index);
    };
    // An `enum` reads no list entries, so the `ui:title`s the option gives its own constants name their values instead,
    // then the object's names, as a uiSchema label beats a schema title, and then the constants' own titles
    const titles = offeredValues.map((value, index): unknown => {
      const entry = entries.find(([entered]) => deepEquals(entered, value))?.[1];
      const constant = constants.find((own) => deepEquals(toConstant<S>(own as S), value));
      return (
        (isObject(entry) ? getUiOptions<T, S, F>(entry as UiSchema<T, S, F>).title : undefined) ??
        ownName(value, index) ??
        (isObject(constant) ? constant.title : undefined)
      );
    });
    // A map is laid out too where the object's names fill the values it doesn't name, as a merge would replace them
    const keyed = (raw: unknown) => {
      if (!Array.isArray(values)) {
        return titles;
      }
      return Array.isArray(raw) || (!flagged && isObject(raw))
        ? offeredValues.map(
            (value, index): unknown =>
              nameIn(
                raw,
                value,
                values.findIndex((own) => deepEquals(own, value)),
              ) ?? ownName(value, index),
          )
        : raw;
    };
    const namesByTitle =
      optionEntry['ui:enumNames'] === undefined &&
      options?.enumNames === undefined &&
      titles.some((title) => title !== undefined);
    return [
      {
        ...optionEntry,
        ...(namesByTitle && { 'ui:enumNames': titles }),
        ...(optionEntry['ui:enumNames'] !== undefined && { 'ui:enumNames': keyed(optionEntry['ui:enumNames']) }),
        ...(options?.enumNames !== undefined && {
          [UI_OPTIONS_KEY]: { ...options, enumNames: keyed(options.enumNames) },
        }),
      },
      false,
    ];
  }
  const rawNames: unknown = optionEntry['ui:enumNames'] ?? options?.enumNames;
  const names: [unknown, unknown][] = Array.isArray(values)
    ? values
        .map((value, index): [unknown, unknown] => [value, nameIn(rawNames, value, index)])
        .filter(([, name]) => name !== undefined)
    : [];
  const nameOf = (value: unknown) => names.find(([named]) => deepEquals(named, value))?.[1];
  const { 'ui:enumNames': _names, ...unnamed } = optionEntry;
  const { enumNames: _optionNames, ...otherOptions } = options ?? {};
  if (entries.length + names.length === 0) {
    return [optionEntry, false];
  }
  const { [UI_OPTIONS_KEY]: _options, [ANY_OF_KEY]: _anyOf, ...rest } = unnamed;
  const entry = {
    ...rest,
    ...(options && { [UI_OPTIONS_KEY]: otherOptions }),
    [ONE_OF_KEY]: list.map((constant) => {
      const value = toConstant<S>(constant);
      const name = nameOf(value);
      return (
        entries.find(([entered]) => deepEquals(entered, value))?.[1] ?? (name === undefined ? {} : { 'ui:title': name })
      );
    }),
  };
  return [entry as UiSchema<T, S, F>, true];
}

/** Returns `merged` with the `anyOf`/`oneOf` entries of `optionEntry`, which describe the list the option's
 * `declaration` writes, recorded beside the object's from `own` rather than merged over them, as the field pairs the two
 * lists, and those of each property the declaration declares in turn
 */
function withOptionLists<T, S extends StrictRJSFSchema, F extends FormContextType>(
  merged: UiSchema<T, S, F> | undefined,
  own: UiSchema<T, S, F> | undefined,
  optionEntry: UiSchema<T, S, F>,
  declaration: unknown,
): UiSchema<T, S, F> | undefined {
  const lists = ([ANY_OF_KEY, ONE_OF_KEY] as const).flatMap((keyword) => {
    const entries: unknown = optionEntry[keyword];
    const ownEntries: unknown = own?.[keyword];
    return Array.isArray(entries)
      ? [[keyword, withOptionListEntries<T, S, F>(Array.isArray(ownEntries) ? ownEntries : [], declaration, entries)]]
      : [];
  });
  // shortcut: a list under the declaration's `items`, `$ref` or `allOf` keeps the option's entries merged over the
  // object's, which reads them as the object's, and gets no labels laid out by `withNestedValueKeyedLabels()`; fix by
  // following those as the declaration's `properties` are followed here
  const properties: unknown = isSchemaObject<S>(declaration) ? declaration.properties : undefined;
  const nested = Object.entries(isObject(properties) ? properties : {}).flatMap(([key, child]) => {
    const optionChild: unknown = getByPath(optionEntry, key);
    return isObject(optionChild)
      ? [
          [
            key,
            withOptionLists<T, S, F>(
              getByPath<UiSchema<T, S, F>>(merged, key),
              getByPath<UiSchema<T, S, F>>(own, key),
              optionChild as UiSchema<T, S, F>,
              child,
            ),
          ],
        ]
      : [];
  });
  return lists.length + nested.length === 0
    ? merged
    : ({ ...merged, ...Object.fromEntries([...lists, ...nested]) } as UiSchema<T, S, F>);
}
