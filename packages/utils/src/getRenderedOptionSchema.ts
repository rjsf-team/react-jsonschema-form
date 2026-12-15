import type { JSONSchema7TypeName } from 'json-schema';

import { conjoin, copyJoinedSchemas } from './additionalPropertiesUtils.ts';
import {
  ADDITIONAL_PROPERTY_FLAG,
  ANY_OF_KEY,
  CONST_KEY,
  DEFAULT_KEY,
  ENUM_KEY,
  EXTRA_KEYS_ELSEWHERE_FLAG,
  ONE_OF_KEY,
  PINNED_TYPE_FLAG,
  REQUIRED_KEY,
} from './constants.ts';
import { writtenAt } from './getConditionBranches.ts';
import getSchemaOwnTypes from './getSchemaOwnTypes.ts';
import hasSchemaMarker from './hasSchemaMarker.ts';
import isObject, { isSchemaObject } from './isObject.ts';
import { optionLists } from './listsValues.ts';
import type { OptionSources } from './listsValues.ts';
import rendersOwnFieldBesideOption, { takesParentExtraKeys } from './rendersOwnFieldBesideOption.ts';
import KeyedMemo from './schema/graph/keyedMemo.ts';
import { withoutKeys } from './schema/graph/mergePlan.ts';
import { joinOptionExtraKeys, planOfView } from './schema/retrieveSchema.ts';
import { CONTAINER_KEYWORDS, EXTRA_KEY_KEYWORDS, IDENTIFIER_KEYWORDS } from './schema/schemaKeywords.ts';
import { mergeBranchPair } from './schema/shallowAllOfMerge.ts';
import { DECLARED_ABOVE_KEY, OPTION_SOURCES_KEY } from './schemaMarkers.ts';
import type { GenericObjectType, RJSFSchema, StrictRJSFSchema } from './types.ts';

/** The keywords of a non-object parent that its option is rendered without. The options themselves and the
 * `discriminator` that picks between them describe the choice rather than the value. The annotations describe the
 * field the parent's own `FieldTemplate` and option selector already label, so the option's field would show them a
 * second time; `MultiSchemaField` hands them to the option's field itself where they leave the field unlabelled. The
 * `default` is applied to the parent's value, and to the option's only from the option's own, when it is selected.
 * The identifiers name the parent, and a `$id` a field registered for it, which the option would otherwise render in
 * its place. The rest are about the schema document rather than the value.
 */
const KEYWORDS_LEFT_ON_PARENT = new Set<string>([
  ANY_OF_KEY,
  ONE_OF_KEY,
  'discriminator',
  'title',
  'description',
  'deprecated',
  DEFAULT_KEY,
  ...IDENTIFIER_KEYWORDS,
  '$comment',
  ...CONTAINER_KEYWORDS,
]);

/** Returns the schema an `anyOf`/`oneOf` option of `parent` is rendered with, the one place that decides what an option
 * inherits from the schema holding it, so that `MultiSchemaField`, the `getUiRequiredErrorSchema()` walk and the
 * defaults `getDefaultFormState()` computes for a field that is not an object read the same option.
 *
 * An object parent renders its own `ObjectField` beside the option (see `getFieldComponent()` in `SchemaField`), unless
 * a `type` list or the fallback UI's type selector leaves it an option of another type (see
 * `rendersOwnFieldBesideOption()`). That field shows the parent's properties and other keywords, so the option takes
 * only its `required` list and its type. It also stubs the extra keys of the data, for the parent and the selected
 * option together (see `retrieveSchema()`'s `selectedOption`), so the option is rendered without its own
 * `additionalProperties`, `patternProperties` and `unevaluatedProperties`, which would stub the same keys a second
 * time, and marked with an internal flag, so its field offers no extra key of its own beside the parent's.
 * An option offering options of its own is the exception: the field it renders beside them takes the extra keys in the
 * parent's field's place, so it keeps its own extra-key keywords, joined with the parent's, each still judging a key
 * apart, carries the names of the properties the fields above declare, which its field leaves to them, and is not
 * marked. A `ui:field` the option's uiSchema names is that field all the same, handed the extra keys to render. Every
 * other parent renders nothing of its own and leaves the whole field to the option, so the option takes each of the
 * parent's keywords that describes the value, such as an array's `items` and `uniqueItems` or a string's `format`.
 * The two are met with `mergeBranchPair()`, as a `then` is met with its field, so an option's `items` adds to the
 * parent's rather than replacing them. A bound both declare, such as a `maxItems` or a `minimum`, keeps the stricter of
 * the two, since a value has to meet both, and an option's `true` subschema leaves the parent's in place; a keyword
 * both declare that names the kind of value or the values outright, such as an `enum`, is the option's.
 *
 * An option naming no `type` takes the parent's, and an object parent that names none is read as an object, the type
 * its `ObjectField` was picked for. A parent allowing several types passes all of them on, since the option is one
 * branch of the choice made there rather than a narrowing of what the parent accepts: a field reading `schema.type`,
 * such as the one choosing the props of `BaseInputTemplate`'s `<input>`, which withholds the numeric `pattern` from a
 * union precisely because the other types do not have to match it, would otherwise be told the value is of a type the
 * parent never pinned it to. An option taking the whole field that pins its value with a `const` or `enum` is the
 * exception: it takes only the listed types its values have, where the list holds any of them.
 *
 * The result is the same object for the same `parent` and `option`, so a reader keying its work on the schema it is
 * handed, as `retrieveSchema()` does, finds it again rather than taking a new copy for content to compare.
 *
 * @param parent - The schema holding the `anyOf`/`oneOf`, with its `$ref`s and `allOf` resolved
 * @param option - The option, with its own `$ref` resolved
 * @returns - The option as it is rendered, or `option` itself when the parent has nothing to pass on
 */
export default function getRenderedOptionSchema<S extends StrictRJSFSchema = RJSFSchema>(parent: S, option: S): S {
  return renderedOptions.get([parent, option], () => renderOption<S>(parent, option)) as S;
}

/** The options `getRenderedOptionSchema()` rendered, by parent and option: the option of an object parent is a copy
 * on every call, and the sanitize walk and `MultiSchemaField` render each option again on every edit
 */
const renderedOptions = new KeyedMemo<object>();

/** Renders `option` as `getRenderedOptionSchema()` describes, without keeping it: for a caller whose `parent` is a
 * copy it made for the call, which no later call would find again
 *
 * @param parent - The schema holding the `anyOf`/`oneOf`, with its `$ref`s and `allOf` resolved
 * @param option - The option, with its own `$ref` resolved
 * @returns - The option as it is rendered, or `option` itself when the parent has nothing to pass on
 */
export function renderOption<S extends StrictRJSFSchema>(parent: S, option: S): S {
  const rendersOwnField = rendersOwnFieldBesideOption<S>(parent, option);
  // Such an option's own field takes the extra keys the parent's field leaves to it (see `withOptionExtraKeys()` in
  // `retrieveSchema()`), described by the parent's extra-key keywords and the option's together
  const takesExtraKeys = takesParentExtraKeys<S>(parent, option);
  if (rendersOwnField && !takesExtraKeys && EXTRA_KEY_KEYWORDS.some((keyword) => Object.hasOwn(option, keyword))) {
    return renderOption<S>(parent, withoutKeys<S>(option, ...EXTRA_KEY_KEYWORDS));
  }
  // The parent's field renders a property both declare, met with the option's declaration (see `besideOption()` in
  // `retrieveSchema()`), so the option's field leaves it out rather than rendering it a second time
  const optionProperties = option.properties;
  if (rendersOwnField && isObject(optionProperties)) {
    const parentProperties: GenericObjectType = parent.properties ?? {};
    // A declaration that is no schema, as code leaving it `undefined` or `null` writes, gives the field nothing to meet
    const shared = Object.keys(optionProperties).filter((name) => {
      const property: unknown = Object.hasOwn(parentProperties, name) ? parentProperties[name] : undefined;
      return (
        (typeof property === 'boolean' || isSchemaObject(property)) &&
        !hasSchemaMarker(property, ADDITIONAL_PROPERTY_FLAG)
      );
    });
    if (shared.length > 0) {
      return renderOption<S>(parent, { ...option, properties: withoutKeys(optionProperties, ...shared) });
    }
  }
  const inherited: GenericObjectType = {};
  if (rendersOwnField) {
    if (!takesExtraKeys) {
      // Marked, since a form whose `additionalPropertiesWhenAbsent` is `'allow'` reads an object naming no
      // `additionalProperties` as taking any key, which would give the option an add button of its own. An
      // `additionalProperties: false` in its place would be read as the option's own by a field joining it with an
      // option of its own, and so shut out that option's
      Reflect.set(inherited, EXTRA_KEYS_ELSEWHERE_FLAG, true);
    }
    if (parent.required) {
      inherited[REQUIRED_KEY] = parent.required;
    }
    if (option.type === undefined) {
      inherited.type = parent.type ?? 'object';
      // The type taken is still the one the fallback UI pinned, so options of the option's own read it as the parent does
      if (hasSchemaMarker(parent, PINNED_TYPE_FLAG)) {
        Reflect.set(inherited, PINNED_TYPE_FLAG, true);
      }
    }
  } else {
    // `Object.entries()` skips Symbol keys, so a marker such as `ADDITIONAL_PROPERTY_FLAG` stays on the parent, whose
    // field renders the key editor it asks for
    for (const [key, value] of Object.entries(parent)) {
      if (!KEYWORDS_LEFT_ON_PARENT.has(key)) {
        inherited[key] = value;
      }
    }
    // An option naming no type but pinning its value with a `const` or `enum` holds only those of the parent's types
    // its values have, which the meet would otherwise leave as the whole list, rendered as its first: an object under
    // `['object', 'string']`. A typeless option that only implies a type keeps the list, for the fallback UI to offer
    const pinsValue = isObject(option) && option.type === undefined && (ENUM_KEY in option || CONST_KEY in option);
    const ownTypes = pinsValue ? getSchemaOwnTypes<S>(option) : undefined;
    if (ownTypes && Array.isArray(inherited.type)) {
      // `guessType()` reads every number as `number`, so a list's `integer` holds a numeric value too
      const types = inherited.type.filter(
        (type: JSONSchema7TypeName) => ownTypes.includes(type) || (type === 'integer' && ownTypes.includes('number')),
      );
      if (types.length > 0) {
        inherited.type = types;
      }
    }
  }
  // An option taking the parent's extra keys is a new schema even where the parent names no extra-key keyword: its
  // field stubs the extra keys in the parent's field's place, which `retrieveSchema()` reads the option itself as
  // leaving to the parent's, and it carries the names the fields above declare, which it would otherwise stub as extra
  // keys of its own
  if (Reflect.ownKeys(inherited).length === 0 && !takesExtraKeys) {
    return option;
  }
  const met = mergeBranchPair(inherited, option);
  // An option that is no schema object, which nothing is met with, renders as the keywords it inherits
  const merged: GenericObjectType = { ...(isSchemaObject(met) ? met : inherited) };
  if (!rendersOwnField || !takesExtraKeys) {
    // An option beside a field of its parent's takes none of the values that one lists
    const plans = [rendersOwnField ? undefined : planOfView(parent), planOfView(option)];
    // A parent that is itself a rendered option was built for the value held, so its own sources are carried on
    if (plans.some((plan) => plan?.readsData) || (!rendersOwnField && OPTION_SOURCES_KEY in parent)) {
      const schemas = plans.map((plan) => plan?.seeds.map(({ node }) => writtenAt(plan, node)) ?? []);
      const sources: OptionSources = { lists: optionLists(merged), schemas };
      Reflect.set(merged, OPTION_SOURCES_KEY, sources);
    }
    return merged as S;
  }
  for (const keyword of EXTRA_KEY_KEYWORDS) {
    if (Object.hasOwn(parent, keyword)) {
      merged[keyword] = Reflect.get(parent, keyword);
    } else {
      delete merged[keyword];
    }
  }
  // The option's field offers the add button in the parent's field's place, so it takes the parent's bounds on the
  // object's keys too, which a value has to meet beside the option's own: the stricter `maxProperties`, and both
  // `propertyNames`
  if (typeof parent.maxProperties === 'number') {
    merged.maxProperties =
      typeof option.maxProperties === 'number'
        ? Math.min(parent.maxProperties, option.maxProperties)
        : parent.maxProperties;
  }
  const propertyNames = conjoin(parent.propertyNames, option.propertyNames);
  if (propertyNames !== undefined) {
    merged.propertyNames = propertyNames;
  }
  // A parent taking the extra keys of a field above it in turn describes a key by each of the schemas it joins apart
  copyJoinedSchemas(parent, merged);
  Reflect.set(merged, DECLARED_ABOVE_KEY, declaredAbove<S>(parent));
  return joinOptionExtraKeys<S>(merged as S, option);
}

/** Returns the names of the properties `parent` declares, a stub of an extra key aside, and those the fields above it
 * declare, which an option taking the extra keys of its field leaves to them
 */
function declaredAbove<S extends StrictRJSFSchema>(parent: S): string[] {
  const above: unknown = Reflect.get(parent, DECLARED_ABOVE_KEY);
  const names = new Set<string>(Array.isArray(above) ? above : []);
  for (const [name, property] of Object.entries(parent.properties ?? {})) {
    if (!hasSchemaMarker(property, ADDITIONAL_PROPERTY_FLAG)) {
      names.add(name);
    }
  }
  return [...names];
}
