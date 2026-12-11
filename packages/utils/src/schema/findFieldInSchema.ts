import { getAdditionalPropertySchema } from '../additionalPropertiesUtils.ts';
import { ADDITIONAL_PROPERTY_FLAG, ITEMS_KEY, PREFIX_ITEMS_KEY, PROPERTIES_KEY } from '../constants.ts';
import { renderOption } from '../getRenderedOptionSchema.ts';
import getXxxOfKey from '../getXxxOfKey.ts';
import hasSchemaMarker from '../hasSchemaMarker.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import { getByPath } from '../pathUtils.ts';
import type {
  FormContextType,
  FoundFieldType,
  RJSFSchema,
  SchemaContext,
  SchemaFieldPath,
  StrictRJSFSchema,
} from '../types.ts';
import { findSelectedOption } from './findSelectedOptionInXxxOf.ts';
import getFromSchema from './getFromSchema.ts';
import { AdditionalItemsHandling, getInnerSchemaForArrayItem } from './getInnerSchemaForArrayItem.ts';
import { getPrefixLength } from './getItemSchema.ts';
import retrieveSchema, { joinOptionExtraKeys } from './retrieveSchema.ts';

const NOT_FOUND = { field: undefined, isRequired: undefined };

/** The `anyOf`/`oneOf` option a field renders for its data: the keyword offering it, the options it offers, each
 * retrieved for the data, and the option's index among them */
export interface SelectedOption<S extends StrictRJSFSchema = RJSFSchema> {
  xxxOf: 'anyOf' | 'oneOf';
  options: S[];
  option: S;
  index: number;
}

/** Where `findChildField()` found a key's field, which says where the form reads the field's uiSchema from: the
 * parent's own `properties`, the `properties` of the `anyOf`/`oneOf` option `selected`, the item of `array`, under the
 * uiSchema entry of the option `option` when that option renders the array, or the parent's extra keys */
type FieldOrigin<S extends StrictRJSFSchema = RJSFSchema> =
  | { kind: 'property' }
  | { kind: 'option'; selected: SelectedOption<S> }
  | { kind: 'item'; array: S; option?: SelectedOption<S> }
  | { kind: 'additional' };

/** Returns the schema `holder` declares for `key`. A stub `retrieveSchema()` made for an extra key the data holds is no
 * declaration: it says what the data holds, so a key would otherwise be found differently with the data than without.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root schema that will be forwarded to all the APIs
 * @param holder - The schema whose `properties` to read
 * @param key - The key to find
 * @returns - The schema `holder` declares for `key`, or undefined if it declares none
 */
function declaredField<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  holder: S,
  key: string,
): S | undefined {
  // The key is read apart, since a property can be keyed `''`, a segment `getFromSchema()` reads as no key
  const properties = getFromSchema<unknown, S, F>(context, rootSchema, holder, [PROPERTIES_KEY], undefined);
  const declared = getByPath<S | undefined>(properties, [key]);
  const field =
    declared === undefined ? undefined : getFromSchema<S, S, F>(context, rootSchema, declared, [], declared);
  // `??` since a property YAML leaves empty is `null`, which declares nothing
  return hasSchemaMarker(field, ADDITIONAL_PROPERTY_FLAG) ? undefined : (field ?? undefined);
}

/** A field's schema as the form renders it, with the option it renders picked the first time a key is looked for among
 * the option's, so that the keys looked up in one field share both
 */
export interface RetrievedParent<S extends StrictRJSFSchema = RJSFSchema> {
  /** The field's schema, with its `$ref`, `allOf` and the `if`/`then` its data meets merged in */
  schema: S;
  /** Returns the `anyOf`/`oneOf` option the field renders for its data, if it has one */
  selected(): SelectedOption<S> | undefined;
}

/** Returns the field of `rawParent` as `findChildField()` reads its keys
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root schema that will be forwarded to all the APIs
 * @param rawParent - The field's schema
 * @param data - The form data of the field, which picks its branches and option
 * @param [shownIndex] - Returns the index of the option the form shows, see `findSelectedOption()`
 * @returns - The field, retrieved for its data
 */
export function retrieveParent<T, S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  rawParent: S,
  data: T | undefined,
  shownIndex?: (retrieved: S, options: readonly unknown[]) => number,
): RetrievedParent<S> {
  const schema = retrieveSchema<T, S, F>(context, rawParent, rootSchema, data);
  let picked: { value: ReturnType<RetrievedParent<S>['selected']> } | undefined;
  const selected = () => {
    if (picked === undefined) {
      const xxxOf = getXxxOfKey<S>(schema);
      const found = xxxOf && findSelectedOption<T, S, F>(context, rootSchema, schema, xxxOf, data, shownIndex);
      picked = { value: xxxOf && found ? { xxxOf, ...found } : undefined };
    }
    return picked.value;
  };
  return { schema, selected };
}

/** Used by `findFieldInSchema()` and `createFieldTitleLookup()` to find the schema of `key` in `parent`. A property
 * `parent` declares comes first, then the array item an index key names, then one of the option rendered for `data`
 * when `parent` has an `anyOf` or `oneOf`, since a form renders both. Only then is `key` an extra key, described by the
 * `patternProperties` and `additionalProperties` of the two together, as the form describes it. An option's field reads
 * the `required` of its parent too, as `getRenderedOptionSchema()` renders it.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root schema that will be forwarded to all the APIs
 * @param retrieved - The field in which to find `key`, as `retrieveParent()` returns it, if it is a schema object
 * @param key - The key to find
 * @param data - The form data of `parent`, used to determine which anyOf/oneOf option is rendered
 * @returns - The schema of `key`, its required state and where it was found, or `NOT_FOUND`
 */
export function findChildField<T, S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  retrieved: RetrievedParent<S> | undefined,
  key: string,
  data: T | undefined,
): FoundFieldType<S> & { origin?: FieldOrigin<S> } {
  // A boolean subschema has no keys to find
  if (retrieved === undefined) {
    return NOT_FOUND;
  }
  const parent = retrieved.schema;
  const foundIn = (field: S, origin: FieldOrigin<S>, ...holders: (S | undefined)[]) => ({
    field,
    isRequired: holders.some((holder) => Array.isArray(holder?.required) && holder.required.includes(key)),
    origin,
  });
  const own = declaredField<S, F>(context, rootSchema, parent, key);
  if (own !== undefined) {
    return foundIn(own, { kind: 'property' }, parent);
  }
  const selected = retrieved.selected();
  const option = selected?.option;
  // The item the array renders at the index, as the `ui:required` check walks it, its options' `items` met in; an item
  // is never required. Object data holds an extra key there, as a type list naming both `object` and `array` can
  const array = /^\d+$/.test(key) && !isObject(data) && (option ? renderOption<S>(parent, option) : parent);
  if (array && (ITEMS_KEY in array || PREFIX_ITEMS_KEY in array)) {
    const item = getInnerSchemaForArrayItem<S>(
      array,
      AdditionalItemsHandling.Fallback,
      getPrefixLength<S>(array) > 0 ? Number(key) : -1,
    );
    return {
      field: getFromSchema<T, S, F>(context, rootSchema, item, [], item),
      isRequired: false,
      origin: {
        kind: 'item',
        array,
        option: selected,
      },
    };
  }
  const field = option && declaredField<S, F>(context, rootSchema, option, key);
  if (selected && field !== undefined) {
    return foundIn(field, { kind: 'option', selected }, parent, option);
  }
  const keySchema = getAdditionalPropertySchema<S>(option ? joinOptionExtraKeys<S>(parent, option) : parent, key);
  // `true` is also the answer for a schema with no extra-key keywords, and describes no field either way
  return isSchemaObject<S>(keySchema)
    ? foundIn(
        retrieveSchema<unknown, S, F>(context, keySchema, rootSchema, getByPath(data, key)),
        { kind: 'additional' },
        parent,
        option,
      )
    : NOT_FOUND;
}

/** Finds the field specified by the `path` within the root or recursed `schema`. If there is no field for the specified
 * `path`, then the default `{ field: undefined, isRequired: undefined }` is returned. It determines whether a leaf
 * field is in the `required` list for its parent and if so, it is marked as required on return. At each key of the
 * `path`, a property declared beside an `anyOf` or `oneOf` is found before its options are, and a key no property
 * declares is found through `patternProperties` or `additionalProperties`. An index key finds the item of an array.
 * Each step is read with its `$ref`, `allOf` and the `if`/`then` its data meets merged in.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root schema that will be forwarded to all the APIs
 * @param schema - The node within the JSON schema in which to search
 * @param path - The keys in the path to the desired field
 * @param [formData] - The form data that is used to determine which anyOf/oneOf option to descend
 * @returns - An object that contains the field and its required state. If no field can be found then
 *            `{ field: undefined, isRequired: undefined }` is returned.
 */
export default function findFieldInSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(context: SchemaContext<S, F>, rootSchema: S, schema: S, path: SchemaFieldPath, formData?: T): FoundFieldType<S> {
  let parent: S | undefined = schema;
  let found: FoundFieldType<S> = NOT_FOUND;
  let data = formData;
  const keys = Array.isArray(path) ? path.map(String) : path.split('.');
  // An empty segment of a dotted path, as `a.` leaves, names no key, while a key list can name a property keyed `''`
  if (!Array.isArray(path) && keys.includes('')) {
    return { ...NOT_FOUND };
  }
  for (const key of keys) {
    const retrieved = isSchemaObject<S>(parent)
      ? retrieveParent<T, S, F>(context, rootSchema, parent, data)
      : undefined;
    found = findChildField<T, S, F>(context, rootSchema, retrieved, key, data);
    parent = found.field;
    data = getByPath<T>(data, key);
  }
  // A copy, since the caller owns its result and `NOT_FOUND` is shared
  return { field: found.field, isRequired: found.isRequired };
}
