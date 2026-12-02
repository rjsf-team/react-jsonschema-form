import type { JSONSchema7Definition } from 'json-schema';

import {
  absentKeywordAllows,
  additionalPropertiesKeyword,
  getAdditionalPropertySchema,
  getMatchingPatternProperties,
} from '../additionalPropertiesUtils.ts';
import {
  ADDITIONAL_PROPERTY_FLAG,
  ANY_OF_KEY,
  DEPENDENCIES_KEY,
  DEPENDENT_SCHEMAS_KEY,
  ELSE_KEY,
  IF_KEY,
  ONE_OF_KEY,
  PATTERN_PROPERTIES_KEY,
  REF_KEY,
  THEN_KEY,
} from '../constants.ts';
import getDiscriminatorFieldFromSchema from '../getDiscriminatorFieldFromSchema.ts';
import getRenderedOptionSchema from '../getRenderedOptionSchema.ts';
import getSchemaType from '../getSchemaType.ts';
import getSchemaTypeForValue from '../getSchemaTypeForValue.ts';
import hasSchemaMarker from '../hasSchemaMarker.ts';
import isContainerValue from '../isContainerValue.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import isWholeValueSelect from '../isWholeValueSelect.ts';
import rendersOwnFieldBesideOption, { takesParentExtraKeys } from '../rendersOwnFieldBesideOption.ts';
import { DECLARED_ABOVE_KEY } from '../schemaMarkers.ts';
import setOwn from '../setOwn.ts';
import type {
  FieldPathList,
  FormContextType,
  FormFieldState,
  GenericObjectType,
  RJSFSchema,
  SchemaContext,
  StrictRJSFSchema,
} from '../types.ts';
import { fieldShownOptionSchema, rendersOptionsAsSelect } from './fieldShownOption.ts';
import { closestOption } from './getClosestMatchingOption.ts';
import { getItemSchema, getOpenPrefixLength, getRestItemsKeyword } from './getItemSchema.ts';
import { mayClose, mergeAllOf } from './graph/mergePlan.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import { provenanceOf } from './graph/provenance.ts';
import { schemaFrom, schemaOfBoolean } from './graph/schemaFrom.ts';
import resolveConstantOptions from './resolveConstantOptions.ts';
import retrieveSchema, {
  conditionHolds,
  fieldOf,
  joinOptionExtraKeys,
  mergesOwnSubschemas,
  resolveOwnRef,
  planFieldFor,
  retrieveFieldFor,
} from './retrieveSchema.ts';
import { DEPENDENCY_KEYWORDS, DEPENDENT_SCHEMA_KEYWORDS } from './schemaKeywords.ts';
import type { ClosedParts } from './shallowAllOfMerge.ts';

/** The `anyOf`/`oneOf` option `omitExtraData()` applied to an object, as the field holding it shows it */
interface ShownOption<S extends StrictRJSFSchema> {
  /** The option, as the field retrieves it for its data */
  option?: S;
  /** Whether the option's field takes the object's extra keys in the place of the object's own (see
   * `getRenderedOptionSchema()`)
   */
  takesExtraKeys?: boolean;
}

/** The extra keys of an object, as the one field taking them judges them: the keys none of `declared` names, which the
 * extra-key keywords of `schema` describe
 */
interface ExtraKeyJudge<S extends StrictRJSFSchema> {
  /** The object's extra-key keywords, joined with those of the option it shows where the object's field takes them */
  schema: S;
  /** The names of the properties the object, the option it shows and the fields above it declare */
  declared: Set<string>;
}

/** The field the form renders a value with, followed down from a field `omitExtraData()` applies a schema of as the form
 * follows it: a child's field is the schema its parent's field, retrieved for the parent's value, hands out for it.
 * Each is made the first time it is asked for
 */
interface FormField<S extends StrictRJSFSchema> {
  /** The schema the form hands the field, which its merge plan is built from */
  schema(): S;
  /** The field's schema retrieved for its value */
  retrieved(): S;
  /** What the merge plan of the field, built for its value, closed, see `closeOver()`. Asked once per value */
  closed(): ClosedParts | undefined;
}

/** Returns `option` without the stubs `retrieveSchema()` makes among its `properties` for the extra keys of the data,
 * which the option takes no more than it declares
 */
function withoutStubs<S extends StrictRJSFSchema>(option: S): S {
  const { properties } = option;
  if (!properties) {
    return option;
  }
  const declared = Object.entries(properties).filter(
    ([, property]) => !hasSchemaMarker(property, ADDITIONAL_PROPERTY_FLAG),
  );
  return declared.length === Object.keys(properties).length
    ? option
    : { ...option, properties: Object.fromEntries(declared) };
}

/** Returns how the field of `schema` judges its extra keys, joined with those of the `option` it shows: the keys the
 * schema, the option and the fields above declare are theirs, and the rest are described by the keywords of the two
 * joined (see `joinOptionExtraKeys()`)
 *
 * @param schema - The object schema
 * @param [option] - The option the object shows, as its field retrieves it
 * @returns - How the field judges the object's extra keys
 */
function extraKeyJudgeOf<S extends StrictRJSFSchema>(schema: S, option?: S): ExtraKeyJudge<S> {
  const declaredAbove: unknown = Reflect.get(schema, DECLARED_ABOVE_KEY);
  const declared = new Set<string>([
    ...Object.keys(schema.properties ?? {}),
    ...Object.keys(option?.properties ?? {}),
    ...(Array.isArray(declaredAbove) ? declaredAbove : []),
  ]);
  return { schema: option === undefined ? schema : joinOptionExtraKeys<S>(schema, option), declared };
}

/** Returns true when a form value is considered empty: null/undefined/'', an empty array, or a plain
 * object whose every own value is itself empty (recursive). Scalars like `0` and `false` are not empty.
 *
 * @param value - The value to check
 * @returns - True if the value is considered empty, false otherwise
 * @testSeam Exported for utils' own tests
 */
export function isValueEmpty(value: unknown): boolean {
  if (value == null || value === '') {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (isObject(value)) {
    return Object.values(value).every(isValueEmpty);
  }
  return false;
}

/** The filtered data, in the type of the data it was filtered from */
function dataOf<T>(value: unknown): T | undefined;
function dataOf(value: unknown): unknown {
  return value;
}

/** A recursive, schema-driven filter that walks `schema` and `formData` in lockstep, keeping only
 * values that are described by the schema. Handles `$ref`, `allOf`, `anyOf`, `oneOf`, `if/then/else`,
 * `patternProperties`, `additionalProperties`, `propertyNames`, and `dependencies`. Optional object properties whose
 * schema-filtered content is entirely empty (`null`, `undefined`, `''`, or an array or object holding only such values)
 * are pruned; required properties and scalar values are always kept when schema-defined.
 *
 * An object's shown `anyOf`/`oneOf` option is read as its field renders it, retrieved for the data, and the object's
 * extra keys are judged once, as the one field taking them stubs them: by the keywords of the object and the option
 * joined, or by the option's own field where it offers options of its own and takes them in the object's place.
 *
 * A property declared both beside a `$ref` and in the definition it names, or an option an `allOf` merge here rebuilds,
 * is a schema no `$id` resource holds, so a `$ref` inside it that a resource of its own wrote is resolved against the
 * root: filtering through it throws or reads the root's definition of the same name.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param schema - The schema for which to filter the formData
 * @param [rootSchema] - The root schema, used primarily to look up `$ref`s
 * @param [formData] - The data for the `Form`
 * @param [fieldState] - The option each field shows, so a field offering `anyOf`/`oneOf` options keeps the data its
 *        shown option describes. Without it, the option the data matches best
 * @returns - The `formData` after omitting extra data, or `undefined` when `formData` is undefined
 */
export default function omitExtraData<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  schema: S,
  rootSchema: S = schemaFrom(schema, {}),
  formData?: T,
  fieldState?: FormFieldState<S>,
): T | undefined {
  // Only a schema holding an `unevaluatedProperties: false` has keys or options a field's merge plan closes, see
  // `closeOver()`, so only then is a field's reach checked for one
  let closesMemo: boolean | undefined;
  const closes = (): boolean => {
    if (closesMemo === undefined) {
      const graph = parseSchemaGraph<S>(rootSchema);
      closesMemo = !context.customMergeAllOf && (graph.closes || graph.adopt(schema).graph.closes);
    }
    return closesMemo;
  };

  /** The path of the child at `key`, which only `fieldState` is asked about, so without one no path is built */
  const childPath = (path: FieldPathList, key: string | number): FieldPathList => (fieldState ? [...path, key] : path);

  /** Reads `key` off `obj` only when it is an own property, returning `undefined` for a missing or
   * inherited key, so an `Object.prototype` member is never mistaken for form data.
   *
   * @param obj - The object to read from
   * @param key - The property key to read
   * @returns - The own value at `key`, or `undefined`
   */
  function ownValue(obj: GenericObjectType, key: string): unknown {
    return Object.hasOwn(obj, key) ? obj[key] : undefined;
  }

  /** Type predicate that narrows `value` to `GenericObjectType` — true when `value` is a plain,
   * non-array object (i.e. a JSON object). Used to distinguish JSON objects from arrays and primitives.
   *
   * @param value - The value to check
   * @returns - True if `value` is a plain non-array object
   */
  function isObjectValue(value: unknown): value is GenericObjectType {
    return isObject(value);
  }

  /** Returns the field of `value` whose schema `schemaOf()` gives, retrieved for `value` once asked for */
  function formField(schemaOf: () => S, value: unknown): FormField<S> {
    let fieldSchema: S | undefined;
    let retrieved: S | undefined;
    const schemaOnce = (): S => {
      fieldSchema ??= schemaOf();
      return fieldSchema;
    };
    return {
      schema: schemaOnce,
      retrieved: () => {
        retrieved ??= retrieveSchema<unknown, S, F>(context, schemaOnce(), rootSchema, value);
        return retrieved;
      },
      // The plan is built only where a closer is in reach, see `mayClose()`, and where it closed something the field is
      // retrieved from it, as `retrieveSchema()` would build it again
      closed: () => {
        const root = parseSchemaGraph<S>(rootSchema);
        const field = fieldOf<S>(root, schemaOnce());
        if (!field.seeds.some(({ node }) => mayClose<S>(field.graph, node))) {
          return undefined;
        }
        const plan = planFieldFor<S, F>(context, root, field, value, value);
        if (plan.closed) {
          retrieved ??= retrieveFieldFor<S, F>(context, root, field, value, value, plan).schema;
        }
        return plan.closed;
      },
    };
  }

  /** Returns the field the form renders `value`, a child of the value of `parent`, with: the schema `pick` reads off
   * `parent` retrieved, or `own`, the schema `omit()` applies to the child, where the retrieved parent hands out none.
   * A parent of the root graph that merges nothing and declares `own` there hands out `own`'s field as written, so it
   * is not retrieved to ask. A child `omit()` applies no schema object to asks for no field
   */
  function childField(
    parent: FormField<S>,
    value: unknown,
    own: unknown,
    pick: (retrieved: S) => unknown,
  ): FormField<S> | undefined {
    if (!isSchemaObject<S>(own)) {
      return undefined;
    }
    return formField(() => {
      const written = parent.schema();
      if (
        pick(written) === own &&
        !mergesOwnSubschemas(written) &&
        [REF_KEY, ANY_OF_KEY, ONE_OF_KEY, PATTERN_PROPERTIES_KEY].every(
          (keyword) => !Object.hasOwn(written, keyword),
        ) &&
        provenanceOf<S>(written) === undefined &&
        parseSchemaGraph<S>(rootSchema).byObject(written) !== undefined
      ) {
        return own;
      }
      const handedOut = pick(parent.retrieved());
      return isSchemaObject<S>(handedOut) ? handedOut : own;
    }, value);
  }

  /** Copies schema-defined properties from `source` into `target`, applying `omit` recursively for
   * each value. Handles `properties`, `patternProperties`, and `additionalProperties` — or the
   * `unevaluatedProperties` that answers for the leftover keys where no `additionalProperties` does.
   * Optional object-valued properties are pruned when every key in the filtered result is both
   * optional (per the inner schema's `required`) and empty, as described above. This preserves
   * optional objects whose required children have empty values, while still dropping objects whose
   * schema-filtered content is entirely optional-and-empty. Required properties and scalar values
   * are always written when defined. Always returns `target` — pruning of the object itself is
   * the caller's responsibility.
   *
   * @param childSchema - The object schema describing which properties are allowed
   * @param source - The source form data object to read values from
   * @param target - The accumulator object to write filtered values into
   * @param path - The path of the object
   * @param field - The field the form renders the object with
   * @param [judge] - How the object's extra keys are judged, or undefined where another field takes them
   * @returns - `target` after all schema-defined properties have been processed
   */
  function handleObject(
    childSchema: S,
    source: GenericObjectType,
    target: GenericObjectType,
    path: FieldPathList,
    field: FormField<S>,
    judge?: ExtraKeyJudge<S>,
  ): GenericObjectType {
    const { properties } = childSchema;
    const extraKeys = judge?.schema;
    const patternProperties = extraKeys?.patternProperties;
    // Read with the precedence `getAdditionalPropertySchema()` reads the two keywords with, so a key the form renders
    // a field for, and the add button seeds, through an `unevaluatedProperties` is one this keeps rather than prunes
    // out from under it, and with neither of them named, as the context says an absent one reads
    let additionalProperties: unknown;
    if (extraKeys !== undefined) {
      additionalProperties = absentKeywordAllows<S, F>(context, extraKeys)
        ? true
        : additionalPropertiesKeyword<S>(extraKeys);
    }
    const requiredSet = new Set(childSchema.required ?? []);

    /** Recursively omits extra data from `value` via `omit`, then conditionally writes the result to
     * `target[key]`. Optional object-valued properties are dropped when every key in the filtered
     * result is both optional (within the inner schema's `required` list) and has an empty value, as
     * described above. This per-key approach prevents required-but-empty child properties — kept by
     * inner `setProperty` calls — from inadvertently causing the parent optional object to be dropped,
     * while still pruning optional objects whose schema-filtered content is entirely empty. Vacuously
     * true for `{}`, so empty results are always dropped. Scalar and array values are not pruned here.
     *
     * @param key - The property key to write on `target`
     * @param schemaDef - The schema (or boolean shorthand) that governs the value at `key`
     * @param value - The raw source value to filter
     * @param [required=false] - When true the property is never pruned regardless of its filtered value
     */
    function setProperty(key: string, schemaDef: S | boolean, value: unknown, required = false) {
      const v = omit(
        schemaDef,
        value,
        childPath(path, key),
        ownValue(target, key),
        true,
        true,
        undefined,
        childField(field, value, schemaDef, (retrieved) => retrieved.properties?.[key]),
      );
      if (!required && isObject(v)) {
        // Resolve $ref so we can inspect the effective required list for the inner schema.
        let sd = isSchemaObject<S>(schemaDef) ? schemaDef : ({} as S);
        if (sd.$ref !== undefined) {
          sd = resolveOwnRef<S>(sd, rootSchema, context.customMergeAllOf);
        }
        // A key the `patternProperties` match is described by the `allOf` of every pattern matching it, which is where
        // the names it requires live: read off the wrapper around them it requires nothing, and a required child
        // holding an empty value would take the whole object down with it
        const innerRequired = new Set((sd.allOf ? mergeAllOfOnce(sd, sd.allOf) : sd)?.required);
        // Drop this optional object when every key in v is both optional in the inner schema
        // and has an empty value. Vacuously true for {} so empty objects are always dropped.
        const shouldDrop = Object.entries(v).every(([k, val]) => !innerRequired.has(k) && isValueEmpty(val));
        if (shouldDrop) {
          return;
        }
      }
      if (v !== undefined) {
        setOwn(target, key, v);
      }
    }

    if (properties !== undefined) {
      for (const [key, schemaDef] of Object.entries(properties)) {
        setProperty(key, schemaDef as S | boolean, ownValue(source, key), requiredSet.has(key));
      }
    }

    // Track keys not handled by properties/patterns so additionalProperties can pick them up.
    let patternPropertiesRest: string[] | undefined;
    if (judge !== undefined && extraKeys !== undefined && patternProperties !== undefined) {
      patternPropertiesRest = [];
      for (const [key, value] of Object.entries(source)) {
        if (!judge.declared.has(key)) {
          // The patterns are read through `getMatchingPatternProperties()` rather than compiled here, so the keys this
          // keeps are the keys the rest of the form describes and seeds through a pattern: one compiled a second way
          // matches a different set of keys, and a key kept by one rule and described by the other is either dropped
          // from under a field that edited it or kept with nothing to edit it
          if (Object.keys(getMatchingPatternProperties<S>(extraKeys, key)).length === 0) {
            patternPropertiesRest.push(key);
          } else {
            // A key several patterns match is described by all of them together, which is the schema the form renders
            // it with, so `getAdditionalPropertySchema()` answers for it here too: filtered by the first matching
            // pattern alone, such a key loses whatever only another of them describes, out from under a field that
            // edited it
            setProperty(key, getAdditionalPropertySchema<S>(extraKeys, key), value, requiredSet.has(key));
          }
        }
      }
    }

    // JSON Schema spec: absent additionalProperties defaults to true (allow all extra keys). Unless the context's
    // `additionalPropertiesWhenAbsent` is 'allow', we treat it as false so omitExtraData never inadvertently passes
    // through undescribed keys.
    if (judge !== undefined && additionalProperties !== undefined && additionalProperties !== false) {
      const addlSchema = additionalProperties as S | boolean;
      if (patternPropertiesRest !== undefined) {
        for (const key of patternPropertiesRest) {
          // `patternPropertiesRest` comes from `Object.entries(source)`, so its keys are always own
          setProperty(key, addlSchema, source[key], requiredSet.has(key));
        }
      } else {
        for (const [key, value] of Object.entries(source)) {
          if (!judge.declared.has(key)) {
            setProperty(key, addlSchema, value, requiredSet.has(key));
          }
        }
      }
    }

    return target;
  }

  /** Filters array elements from `source` into `target` according to `schema.items` and
   * `schema.additionalItems`, or `schema.prefixItems` and the `schema.items` beside them. Only called
   * when `items` or `prefixItems` is defined (guarded in `omit`). Uses index assignment (not push) so a
   * pre-populated `target` from a prior branch is overwritten rather than appended to, preventing item
   * duplication. For tuple schemas (`prefixItems`, or else `items`, is an array) elements up to
   * `min(tuple.length, source.length)` are filtered by their per-index schema; elements beyond the
   * tuple are covered by the `items` beside `prefixItems`, or the `additionalItems` beside a tuple
   * `items`, or the `unevaluatedItems` of a tuple declaring neither, when present, or the target is
   * truncated when absent. A `false` position allows no item,
   * so the target is truncated before it. For list schemas (`items` is a
   * single schema) every source element is filtered and `target.length` is set to `source.length`.
   *
   * @param childSchema - The array schema describing `items`, `prefixItems` and `additionalItems`
   * @param source - The source array to read elements from
   * @param target - The accumulator array to write filtered elements into
   * @param path - The path of the array
   * @param field - The field the form renders the array with
   * @returns - `target` after all applicable source elements have been written
   */
  function handleArray(
    childSchema: S,
    source: unknown[],
    target: unknown[],
    path: FieldPathList,
    field: FormField<S>,
  ): unknown[] {
    const item = (schemaDef: unknown, index: number): unknown =>
      omit(
        schemaDef,
        source[index],
        childPath(path, index),
        undefined,
        true,
        true,
        undefined,
        childField(field, source[index], schemaDef, (retrieved) => getItemSchema<S>(retrieved, index)),
      );
    const { items, prefixItems } = childSchema;
    const tuple = Array.isArray(prefixItems) ? prefixItems : items;
    const additionalItems = childSchema[getRestItemsKeyword<S>(childSchema)];
    if (Array.isArray(tuple)) {
      const openLength = getOpenPrefixLength<S>(childSchema);
      const tupleLength = Math.min(openLength, source.length);
      let i = 0;
      for (; i < tupleLength; i += 1) {
        // oxlint-disable-next-line no-param-reassign
        target[i] = item(tuple[i], i);
      }
      // Without additionalItems, or at a `false` position, truncate at the tuple boundary to drop any pre-existing items.
      if (!additionalItems || openLength < tuple.length) {
        // oxlint-disable-next-line no-param-reassign
        target.length = tupleLength;
        return target;
      }
      for (; i < source.length; i += 1) {
        // oxlint-disable-next-line no-param-reassign
        target[i] = item(additionalItems, i);
      }
    } else {
      for (let i = 0; i < source.length; i += 1) {
        // oxlint-disable-next-line no-param-reassign
        target[i] = item(items, i);
      }
    }
    // Truncate any pre-existing items beyond the source length.
    // oxlint-disable-next-line no-param-reassign
    target.length = source.length;
    return target;
  }

  /** Applies the `if/then/else` conditional keywords from `schema` to `target`. When `schema.if` is
   * absent the original `target` is returned unchanged. Otherwise the condition is evaluated — using
   * `validator.isValid` for schema conditions or the boolean value directly — and the matching branch
   * (`then` or `else`) is applied via `omit`. When the selected branch is absent, `target` is returned
   * unchanged.
   *
   * @param childSchema - The schema potentially containing `if`, `then`, and `else` keywords
   * @param source - The current form data value, passed to `validator.isValid` and the branch `omit`
   * @param target - The already-filtered value to merge the branch result into
   * @param path - The path of the value
   * @param field - The field the form renders the value with
   * @returns - The result of applying the matched branch, or `target` when no branch applies
   */
  function handleConditions(
    childSchema: S,
    source: unknown,
    target: unknown,
    path: FieldPathList,
    field: FormField<S>,
  ): unknown {
    const { if: condition, then, else: otherwise } = childSchema;
    if (condition === undefined) {
      return target;
    }
    const branch = conditionHolds<S, F>(context, condition, source, rootSchema) ? then : otherwise;
    return branch === undefined ? target : omit(branch, source, path, target, false, true, undefined, field);
  }

  /** Applies the `oneOf` option the field shows to `source`, the best-matching one without a `fieldState`, merging
   * the result into `target`. When
   * `oneOf` is not an array or the schema represents a select widget (enum-driven), `target` is
   * returned unchanged. `additionalProperties: false` is relaxed on each option before scoring so that
   * `getClosestMatchingOption` can validate freely, but the original option schema is used for the
   * actual `omit` call.
   *
   * @param oneOf - The `oneOf` array from the schema, or `undefined`
   * @param childSchema - The parent schema containing the `oneOf` keyword
   * @param source - The current form data value used to score each option
   * @param target - The already-filtered value to merge the winning option's result into
   * @param path - The path of the value
   * @param shown - Where the option applied is recorded
   * @returns - The result of applying the best-matching option, or `target` when no matching applies
   */
  function handleOneOf(
    oneOf: S['oneOf'],
    childSchema: S,
    source: unknown,
    target: unknown,
    path: FieldPathList,
    shown: ShownOption<S>,
  ): unknown {
    // A select's value has no branch to omit extra data by
    if (!Array.isArray(oneOf) || rendersOptionsAsSelect<S>(childSchema, oneOf)) {
      return target;
    }
    let winning: unknown;
    if (fieldState) {
      const retrieved = renderedLists.has(oneOf) ? oneOf : undefined;
      winning = fieldShownOptionSchema<S, F>(
        context,
        fieldState,
        path,
        childSchema,
        oneOf,
        rootSchema,
        source,
        retrieved,
      );
    } else {
      // `additionalProperties: false` is relaxed for matching only, so the data's extra keys don't rule out the option
      // that is then applied with it, to omit them
      const discriminator = getDiscriminatorFieldFromSchema<S>(childSchema);
      winning = oneOf[closestOption<S, F>(context, rootSchema, source, oneOf, -1, true, discriminator)];
    }
    // An index naming no option, as -1 does for none shown, keeps nothing the options describe, as a `false` option does.
    // The field renders the option retrieved for its data, its `allOf`, `if`/`then` and `dependencies` merged in, so
    // that is the option applied, and whose extra-key keywords are read
    const option = isSchemaObject<S>(winning)
      ? withoutStubs<S>(retrieveSchema<unknown, S, F>(context, winning, rootSchema, source))
      : schemaOfBoolean(Boolean(winning), rootSchema);
    // The option takes the whole field, rendered with the keywords it inherits, such as the `items` of a type list
    // naming `object` first, which the object's own omit leaves unapplied
    if (!rendersOwnFieldBesideOption<S>(childSchema, option)) {
      return omit(getRenderedOptionSchema<S>(childSchema, option), source, path, target, false);
    }
    // An object's field takes the extra keys of the object and its option, unless the option's own field takes them in
    // its place, rendered with the object's extra-key keywords joined to its own
    // oxlint-disable-next-line no-param-reassign
    shown.option = option;
    // oxlint-disable-next-line no-param-reassign
    shown.takesExtraKeys = takesParentExtraKeys<S>(childSchema, option);
    return shown.takesExtraKeys
      ? omit(getRenderedOptionSchema<S>(childSchema, option), source, path, target, false)
      : omit(option, source, path, target, false, false);
  }

  /** Applies `anyOf` branches from `schema` to `source`, merging results into `target`. When `anyOf`
   * is absent or not an array, `target` is returned unchanged. For undefined or empty sources (so that
   * defaults can flow through all branches) every branch is applied in sequence. For non-empty sources
   * the best-matching branch is selected via `handleOneOf`.
   *
   * @param childSchema - The schema potentially containing an `anyOf` keyword
   * @param source - The current form data value; empty or undefined triggers all-branch application
   * @param target - The already-filtered value to merge branch results into
   * @param path - The path of the value
   * @param shown - Where the option applied is recorded, when one is picked
   * @returns - The result after applying the relevant `anyOf` branch(es), or `target` when inapplicable
   */
  function handleAnyOf(
    childSchema: S,
    source: unknown,
    target: unknown,
    path: FieldPathList,
    shown: ShownOption<S>,
  ): unknown {
    const { anyOf } = childSchema;
    if (!Array.isArray(anyOf)) {
      return target;
    }
    // For undefined or empty collections, apply every branch so defaults flow through.
    if (
      source === undefined ||
      (Array.isArray(source) && source.length === 0) ||
      (isObject(source) && Object.keys(source).length === 0)
    ) {
      let result = target;
      for (const branch of anyOf as (S | boolean)[]) {
        result = omit(branch, source, path, result, false);
      }
      return result;
    }
    return handleOneOf(anyOf, childSchema, source, target, path, shown);
  }

  /** Returns the `dependentSchemas` entries the form leaves unread of those the field of `schemaDef` holds, itself or
   * through a schema merged into it: the merge plan of the field, built for `source` as `retrieveSchema()` builds it,
   * merged a schema holding the entry and not the entry, see `applyDependencies()` in the plan. An entry no schema the
   * plan merged holds, such as one an `allOf` merge built from two, is not known to be unread
   */
  function unreadEntries(schemaDef: S, source: unknown): Set<unknown> {
    const root = parseSchemaGraph<S>(rootSchema);
    const plan = planFieldFor<S, F>(context, root, fieldOf<S>(root, schemaDef), source, source);
    const { graph } = plan;
    const unread = new Set<unknown>();
    const read = new Set<unknown>();
    for (const holder of plan.set) {
      const node = graph.node(holder);
      const entries: unknown = node.kind === 'schema' ? node.raw[DEPENDENT_SCHEMAS_KEY] : undefined;
      for (const [key, entry] of Object.entries(isObject(entries) ? entries : {})) {
        const merged = graph.child(holder, DEPENDENT_SCHEMAS_KEY, key);
        if (merged !== undefined) {
          (plan.set.has(merged) ? read : unread).add(entry);
        }
      }
    }
    read.forEach((entry) => unread.delete(entry));
    return unread;
  }

  /** Whether the plan of `schemaDef` applies the `dependentSchemas` entry of `key` it holds itself the moment it reads
   * it, with no plan built to ask: `source` holds a value at `key`, and `schemaDef` declares `key` among its
   * `properties` or declares none. That is the test `applyDependencies()` puts an entry to before any other is applied,
   * against the `properties` of the node providing them, which is the node itself where it holds no `$ref`, so only a
   * node of the root graph is read at once. A schema `retrieveSchema()` handed out is planned as the field it came
   * from, and a copy merged here, such as a property an `allOf` entry of the object declares too, holds the
   * `properties` of several declarations; both are left to the plan, as is an entry another schema holds. A `$ref`
   * holding nothing but annotations provides the `properties` and entries of the node it resolves to, so it is judged
   * by that node
   */
  function isReadAtOnce(written: S, source: Record<string, unknown>, key: string, entry: unknown): boolean {
    const graph = parseSchemaGraph<S>(rootSchema);
    const id = graph.byObject(written);
    const node = id === undefined ? undefined : graph.node(id);
    const target = node?.kind === 'schema' && node.pureRef && node.ref !== undefined ? graph.node(node.ref) : node;
    if (target?.kind !== 'schema') {
      return false;
    }
    const schemaDef = target.raw;
    const entries: unknown = schemaDef[DEPENDENT_SCHEMAS_KEY];
    const { properties } = schemaDef;
    return (
      isObject(entries) &&
      entries[key] === entry &&
      source[key] !== undefined &&
      !(REF_KEY in schemaDef) &&
      provenanceOf<S>(schemaDef) === undefined &&
      (!isObject(properties) || Object.hasOwn(properties, key))
    );
  }

  /** Applies schema-based `dependencies` and `dependentSchemas` from `schema` to `source`, merging each active
   * dependency's schema into `target` via `omit`. Property dependencies (plain string arrays) are skipped — only
   * schema dependencies are processed. A dependency is considered active when its trigger key is
   * present on `source`.
   *
   * A `dependentSchemas` entry the form is known to leave unread, see `unreadEntries()`, is not applied: its fields
   * never render, so their data is not kept. The plan that says so is that of the field the form renders the object
   * with, built once for the object, and only where an entry is not read at once, see `isReadAtOnce()`. Every active
   * `dependencies` entry is applied, so a schema written for `dependencies` keeps the data of every entry whose key
   * the data holds.
   *
   * @param childSchema - The schema potentially containing a `dependencies` or `dependentSchemas` keyword
   * @param schemaDef - The schema as written that `childSchema` was merged from
   * @param source - The current form data value; must be a plain object for dependencies to apply
   * @param target - The already-filtered value to merge dependency results into
   * @param path - The path of the value
   * @param field - The field the form renders the value with
   * @returns - The result after applying all active schema dependencies, or `target` when inapplicable
   */
  function handleDependencies(
    childSchema: S,
    schemaDef: S,
    source: unknown,
    target: unknown,
    path: FieldPathList,
    field: FormField<S>,
  ): unknown {
    if (!isObjectValue(source)) {
      return target;
    }
    let result = target;
    let unread: Set<unknown> | undefined;
    for (const keyword of DEPENDENT_SCHEMA_KEYWORDS) {
      for (const [key, deps] of Object.entries(childSchema[keyword] ?? {})) {
        // Skip property dependencies (string arrays); only process schema dependencies.
        const active = Object.hasOwn(source, key) && !Array.isArray(deps);
        if (
          active &&
          (keyword === DEPENDENCIES_KEY ||
            isReadAtOnce(schemaDef, source, key, deps) ||
            !(unread ??= unreadEntries(field.schema(), source)).has(deps))
        ) {
          result = omit(deps, source, path, result, false, true, undefined, field);
        }
      }
    }
    return result;
  }

  /** Each `allOf` schema merged once per call rather than once per data node. The `allOf` and its entries belong to
   * the schema, so the merge yields the same result every time, while `omit()` recurses per array element and per
   * object property: a 200-row array merged the same schema once a row. Keyed on the schema, so it is only valid for
   * this call's `rootSchema`, which is why it lives here rather than at module scope
   */
  const mergedAllOfSchemas = new WeakMap<object, S | JSONSchema7Definition>();
  const retrievedListSchemas = new WeakMap<object, S>();
  const renderedLists = new WeakSet<readonly unknown[]>();

  /** Resolves the reference of one `allOf` entry. Only its own `$ref` needs resolving: the merge would hoist it rather
   * than follow it, where the ones below are resolved as `omit()` reaches them
   *
   * @param entry - The `allOf` entry to resolve, which a boolean shorthand leaves alone
   * @returns - The entry with its own reference resolved
   */
  function resolveAllOfEntry(entry: JSONSchema7Definition): JSONSchema7Definition {
    return isSchemaObject<S>(entry) ? resolveOwnRef<S>(entry, rootSchema, context.customMergeAllOf) : entry;
  }

  /** Returns `merged`, the `allOf` of `schemaDef` merged, with the `anyOf`/`oneOf` lists it conjoins as retrieval
   * builds them, which leaves out options the shallow merge keeps, so the option the field shows is read among those
   * it offers. `schemaDef` is retrieved with its conditions, so each list is the one the form renders. A list alone is
   * merged as retrieval merges it, and lists of a schema none of whose entries holds a condition are remembered for
   * the rest of this call, since nothing else in the data changes which options they offer. The others are recorded
   * in `renderedLists`, so the field's option is read in them as they stand rather than in a retrieval that applies
   * the conditions again
   */
  function withRetrievedLists(merged: S, schemaDef: S, allOf: NonNullable<S['allOf']>, source: unknown): S {
    // The shallow merge flattens nested `allOf`s, so their lists are conjoined too
    const flat = (entry: unknown): S[] =>
      isObject(entry) ? [entry as S, ...(Array.isArray(entry.allOf) ? entry.allOf.flatMap(flat) : [])] : [];
    const entries = [schemaDef, ...allOf.map(resolveAllOfEntry).flatMap(flat)];
    const keywords = ([ANY_OF_KEY, ONE_OF_KEY] as const).filter(
      (keyword) => entries.filter((entry) => Array.isArray(entry[keyword])).length > 1,
    );
    if (keywords.length === 0 || context.customMergeAllOf) {
      return merged;
    }
    const remembered = retrievedListSchemas.get(schemaDef);
    if (remembered) {
      return remembered;
    }
    const retrieved = retrieveSchema<unknown, S, F>(context, schemaDef, rootSchema, source);
    const rebuilt = { ...merged, ...Object.fromEntries(keywords.map((keyword) => [keyword, retrieved[keyword]])) };
    // A nested entry's `$ref` isn't followed here, so the condition it may name keeps the lists from being remembered
    const conditional = [IF_KEY, THEN_KEY, ELSE_KEY, ...DEPENDENCY_KEYWORDS, REF_KEY];
    if (!entries.some((entry) => conditional.some((key) => key in entry))) {
      retrievedListSchemas.set(schemaDef, rebuilt);
    } else {
      // Only a list retrieved for this data is read as it stands; a remembered one holds options retrieved for the
      // first data the call met
      for (const list of keywords.map((keyword) => retrieved[keyword]).filter(Array.isArray)) {
        renderedLists.add(list);
      }
    }
    return rebuilt;
  }

  /** Returns `localSchema` with the lists `closed` names in place of its own, as the field renders them, retrieved for
   * its data. They are recorded in `renderedLists`, so the option the field shows is read in them as they stand
   */
  function withClosedLists(localSchema: S, field: FormField<S>, closed: ClosedParts): S {
    const lists = closed.lists.filter((keyword) => Array.isArray(Reflect.get(localSchema, keyword)));
    if (lists.length === 0) {
      return localSchema;
    }
    const retrieved = field.retrieved();
    const rendered = lists.map((keyword) => [keyword, Reflect.get(retrieved, keyword) as unknown[]] as const);
    rendered.forEach(([, list]) => renderedLists.add(list));
    return { ...localSchema, ...Object.fromEntries(rendered) };
  }

  /** Returns the keys of `value` that `closed` closed, by name or as an extra key, and that the field the form renders
   * it with, retrieved for its data, takes neither among its own nor through the `option` it shows: their fields the
   * form hides
   */
  function closedKeys(value: GenericObjectType, field: FormField<S>, closed: ClosedParts, option?: S): string[] {
    const judge = extraKeyJudgeOf<S>(withoutStubs<S>(field.retrieved()), option);
    const rest = absentKeywordAllows<S, F>(context, judge.schema) || additionalPropertiesKeyword<S>(judge.schema);
    return Object.keys(value).filter(
      (key) =>
        (closed.keys.has(key) || closed.extraKeys) &&
        !judge.declared.has(key) &&
        (rest === undefined || rest === false) &&
        Object.keys(getMatchingPatternProperties<S>(judge.schema, key)).length === 0,
    );
  }

  /** Returns the merge of a schema's `allOf`, made once per schema object and remembered for the rest of this call.
   *
   * Each entry's own reference is resolved before merging, as the merge plan follows an entry's `$ref` before it merges
   * the entry into the parent. The shallow merge hoists an entry's `$ref` onto the merged
   * schema rather than following it, so the referenced schema's properties would be taken for extra data, and a
   * `customMergeAllOf` would be handed a `$ref` the form's own merge never sees.
   *
   * @param schemaDef - The schema carrying the `allOf`, which is what the merge is remembered under
   * @param allOf - The `allOf` entries to merge into it
   * @returns - The merged schema, or `undefined` for an `allOf` merged to `false`
   */
  function mergeAllOfOnce(schemaDef: S, allOf: NonNullable<S['allOf']>): S | undefined {
    let merged = mergedAllOfSchemas.get(schemaDef);
    if (merged === undefined) {
      merged = mergeAllOf<S, F>(context, { ...schemaDef, allOf: allOf.map(resolveAllOfEntry) });
      mergedAllOfSchemas.set(schemaDef, merged);
    }
    return isSchemaObject<S>(merged) ? merged : undefined;
  }

  /** Core recursive filter. Resolves `$ref`s, merges `allOf`, then delegates to the type-specific
   * handlers (`handleObject`, `handleArray`) and keyword handlers (`handleAnyOf`, `handleOneOf`,
   * `handleConditions`, `handleDependencies`). Returns `undefined` when `source` is undefined or
   * `schemaDef` is `false`; when `schemaDef` is `true` or empty returns `target ?? source` (when
   * `useSourceAsFallback` is true) or `target` (when false) to avoid aliasing `source` as the
   * accumulator across multiple compositional branches.
   *
   * @param schemaDef - The schema (or boolean shorthand) to filter `source` against
   * @param source - The raw form data value to filter
   * @param path - The path of the value
   * @param [target] - An optional accumulator carrying results from prior oneOf/anyOf processing
   * @param [useSourceAsFallback=true] - When false a permissive schema (`true`/`{}`) returns `target`
   *   rather than `source`, preventing compositional branches from aliasing the accumulator to `source`
   * @param [judgesExtraKeys=true] - False for an option whose object's field judges its extra keys, which keeps only
   *   the properties it declares
   * @param [written] - The schema whose `$ref` `schemaDef` was resolved from
   * @param [field] - The field the form renders the value with, which is `schemaDef` as a field of its own where the
   *   caller follows none
   * @returns - The filtered value, or `undefined` when the schema rejects the value
   */
  function omit(
    schemaDef: unknown,
    source: unknown,
    path: FieldPathList,
    target?: unknown,
    useSourceAsFallback = true,
    judgesExtraKeys = true,
    written?: S,
    field?: FormField<S>,
  ): unknown {
    if (source === undefined || schemaDef === false) {
      return undefined;
    }
    if (!isSchemaObject<S>(schemaDef) || Object.keys(schemaDef).length === 0) {
      return target ?? (useSourceAsFallback ? source : undefined);
    }
    // The `not` of the empty schema, which a `false` definition reads as behind a `$ref`, holds no value either
    const { not } = schemaDef;
    if (not === true || (isObject(not) && Object.keys(not).length === 0)) {
      return undefined;
    }

    let localSchema = schemaDef;
    const { $ref: ref, allOf } = localSchema;
    const valueField = field ?? formField(() => schemaDef, source);

    if (ref !== undefined) {
      return omit(
        resolveOwnRef<S>(localSchema, rootSchema, context.customMergeAllOf),
        source,
        path,
        target,
        useSourceAsFallback,
        judgesExtraKeys,
        written ?? localSchema,
        valueField,
      );
    }
    if (allOf) {
      const merged = mergeAllOfOnce(localSchema, allOf);
      // An `allOf` holding a `false` merges to that `false`, the one boolean a merge yields — a `true` entry merges to
      // `{}` — and no value satisfies it. The keyword handlers below read nothing off a boolean, so the value would
      // otherwise reach the fallback that returns `source`, keeping even the keys the entries beside the `false`
      // describe nothing about
      if (merged === undefined) {
        return undefined;
      }
      localSchema = withRetrievedLists(merged, schemaDef, allOf, source);
      // Schemas whose allOf entries contain if/then/else keywords may not fully merge: the merger
      // can only hoist one if/then/else triple to the parent level, so additional entries stay in
      // allOf. Process any that remain so their conditional properties are not silently dropped.
      // See: https://github.com/rjsf-team/react-jsonschema-form/issues/5142
      const remainingAllOf = localSchema.allOf;
      if (remainingAllOf) {
        for (let i = 0; i < remainingAllOf.length; i++) {
          // oxlint-disable-next-line no-param-reassign
          target = omit(remainingAllOf[i], source, path, target, false, true, undefined, valueField);
        }
      }
    }

    // A branch, dependency or `allOf` entry applied to the same value leaves what a closer closed to the value's own
    // omit, which knows the option the field shows
    const closed = useSourceAsFallback && isObjectValue(source) && closes() ? valueField.closed() : undefined;
    if (closed) {
      localSchema = withClosedLists(localSchema, valueField, closed);
    }
    // The options of a select are read as the constants they name, as the form renders them, `$ref`s included
    localSchema = resolveConstantOptions<S>(localSchema, rootSchema);
    // An `anyOf` is the list the field reads over a `oneOf` beside it (see `getXxxOfKey()`), so its option, applied
    // second, is the one recorded
    const shown: ShownOption<S> = {};
    let filtered = handleAnyOf(
      localSchema,
      source,
      handleOneOf(localSchema.oneOf, localSchema, source, target, path, shown),
      path,
      shown,
    );
    // The one field taking the object's extra keys judges them once, by the keywords of the object and the option it
    // shows joined, as `retrieveSchema()` stubs them, rather than each keeping the keys its own keywords allow
    const judge = judgesExtraKeys && !shown.takesExtraKeys ? extraKeyJudgeOf<S>(localSchema, shown.option) : undefined;

    // A select holds one of its constants as a whole, so an `object` or `array` one has no contents to prune, nor has a
    // container `const`, which takes no extra key (see `absentKeywordAllows()`) yet needs every key it names to hold. A
    // value of another type a `type` list allows is kept as it is, rather than pruned or dropped as the type the list
    // resolves to
    const schemaType =
      isWholeValueSelect<S>(localSchema) || isContainerValue(localSchema.const)
        ? undefined
        : getSchemaType<S>(localSchema);
    const type =
      Array.isArray(localSchema.type) && getSchemaTypeForValue<S>(localSchema, source) !== schemaType
        ? undefined
        : schemaType;
    if (type === 'object') {
      if (!isObjectValue(source)) {
        return undefined;
      }
      filtered = handleObject(localSchema, source, isObjectValue(filtered) ? filtered : {}, path, valueField, judge);
    } else if (type === 'array') {
      if (!Array.isArray(source)) {
        return undefined;
      }
      if (localSchema.items !== undefined || Array.isArray(localSchema.prefixItems)) {
        filtered = handleArray(localSchema, source, Array.isArray(filtered) ? filtered : [], path, valueField);
      }
    }

    // Post-prune after conditions (oneOf/anyOf/if-then) but BEFORE dependencies: keys added by
    // dependency sub-schemas are legitimate extensions of the allowed property set and must not be
    // pruned. Keys added only by winning conditional branches are still removed here so the result
    // honours additionalProperties:false.
    // Where the shown option's field took the object's extra keys, the keys it kept stand, and only those the object's
    // own conditions add are pruned, by the object's keywords
    const judgedByOption =
      judgesExtraKeys && shown.takesExtraKeys && localSchema.additionalProperties === false && isObjectValue(filtered)
        ? new Set(Object.keys(filtered))
        : undefined;
    const afterConditions = handleConditions(localSchema, source, filtered, path, valueField);
    const pruning = judge ?? (judgedByOption ? extraKeyJudgeOf<S>(localSchema) : undefined);
    if (pruning?.schema.additionalProperties === false && isObjectValue(afterConditions)) {
      for (const key of Object.keys(afterConditions)) {
        if (
          !judgedByOption?.has(key) &&
          !pruning.declared.has(key) &&
          Object.keys(getMatchingPatternProperties<S>(pruning.schema, key)).length === 0
        ) {
          delete afterConditions[key];
        }
      }
    }

    const result = handleDependencies(localSchema, written ?? schemaDef, source, afterConditions, path, valueField);
    if (closed && judgesExtraKeys && type === 'object' && isObjectValue(result)) {
      for (const key of closedKeys(result, valueField, closed, shown.option)) {
        delete result[key];
      }
    }

    return result ?? (useSourceAsFallback ? source : undefined);
  }

  return dataOf<T>(omit(schema, formData, []));
}
