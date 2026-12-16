import {
  ADDITIONAL_PROPERTIES_KEY,
  ALL_OF_KEY,
  CONST_KEY,
  ENUM_KEY,
  PATTERN_PROPERTIES_KEY,
  PROPERTIES_KEY,
  REF_KEY,
} from '../constants.ts';
import constIsDataReference from '../constIsDataReference.ts';
import deepEquals from '../deepEquals.ts';
import getSchemaType from '../getSchemaType.ts';
import guessType from '../guessType.ts';
import { isSchemaObject } from '../isObject.ts';
import { getByPath } from '../pathUtils.ts';
import type { FormContextType, RJSFSchema, SchemaContext, StrictRJSFSchema } from '../types.ts';
import { asTarget } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import type { AdoptedSchema, NodeId, SchemaNode } from './graph/parseSchemaGraph.ts';
import {
  declaredProperties,
  declaredPropertyTarget,
  declaresProperties,
  holdsDeclaredKey,
  pointerTo,
  scoringTarget,
  targetOf,
} from './graph/validationTargets.ts';
import { constrainsValue } from './schemaKeywords.ts';
import { sourcesOf } from './shallowAllOfMerge.ts';

/** An option as matching reads it: the node it stands for, or a boolean option given as one */
export type OptionNode<S extends StrictRJSFSchema = RJSFSchema> = AdoptedSchema<S> | boolean;

/** Returns the node `option` stands for, see `nodeOfSchema()`, or the boolean it is
 *
 * @param option - The option
 * @param rootSchema - The root schema the option belongs to
 * @returns - The option as matching reads it
 */
export function optionNodeOf<S extends StrictRJSFSchema = RJSFSchema>(option: unknown, rootSchema: S): OptionNode<S> {
  return isSchemaObject<S>(option) ? nodeOfSchema<S>(option, rootSchema) : Boolean(option);
}

/** Returns whether `type`, a schema's `type` keyword, allows `value`, as a schema without one does
 *
 * @param type - The `type` keyword, if any
 * @param value - The value
 * @returns - Whether the keyword allows the value
 */
export function typeAllows(type: unknown, value: unknown): boolean {
  if (type === undefined) {
    return true;
  }
  const valueType = guessType(value);
  return (Array.isArray(type) ? type : [type]).some(
    (entry) => entry === valueType || (entry === 'integer' && Number.isInteger(value)),
  );
}

/** Returns the values a discriminator declaration says the property holds by its `const` or `enum`. A declaration
 * stating neither gives an empty list when it cannot reject `value`, holding no keyword that constrains a value but a
 * `type` allowing it, and undefined otherwise, since only the validator can check what it says
 *
 * @param node - The declaration's node
 * @param value - The data's value for the property
 * @returns - The lists of values the declaration states
 */
function statedValues<S extends StrictRJSFSchema = RJSFSchema>(
  node: SchemaNode<S>,
  value: unknown,
): (readonly unknown[])[] | undefined {
  if (node.kind !== 'schema' || node.raw.type === 'object' || node.raw.type === 'array') {
    return undefined;
  }
  const { raw } = node;
  if (CONST_KEY in raw) {
    return [[raw[CONST_KEY]]];
  }
  const enumValues = raw[ENUM_KEY];
  if (Array.isArray(enumValues)) {
    return [enumValues];
  }
  const constrains = Object.keys(raw).some(constrainsValue);
  return constrains || !typeAllows(raw.type, value) ? undefined : [];
}

/** Returns whether the declarations of `discriminatorField` that `declaredProperties()` finds in the option say by their
 * `const` or `enum` alone that it holds `value`, see `simpleDiscriminatorMatch()`, or undefined when one of them leaves
 * that to the validator
 *
 * @param option - The option's node
 * @param discriminatorField - The name of the property the options are told apart by
 * @param value - The data's value for the property
 * @returns - Whether the option holds the value, or undefined when only the validator can tell
 */
function statesValue<S extends StrictRJSFSchema = RJSFSchema>(
  { graph, node }: AdoptedSchema<S>,
  discriminatorField: string,
  value: unknown,
): boolean | undefined {
  const stated: (readonly unknown[])[] = [];
  for (const id of declaredProperties(graph, node, discriminatorField)) {
    const values = statedValues<S>(graph.node(id), value);
    if (values === undefined) {
      return undefined;
    }
    stated.push(...values);
  }
  return stated.length > 0 && stated.every((values) => values.includes(value));
}

/** Returns the indexes of the options whose discriminator property says by its `const` or `enum` alone that it holds
 * the data's value for `discriminatorField`, which needs no validator: at least one declaration `declaredProperties()`
 * finds states a `const` or `enum`, each one that does holds the value, and every other one holds no keyword
 * constraining a value but a `type` allowing it. An option with a declaration that is a boolean, is of type `object` or
 * `array`, or constrains the value otherwise, such as by a `pattern`, a `$ref` or an `allOf`, is left for the validator,
 * and so are the options after it where it comes before the first that says so, since the first option that matches is
 * the one wanted. Every later option saying so is returned too, as options sharing the value, such as those a merge of
 * lists builds from one option, are told apart by the rest of the data.
 *
 * @param options - The options
 * @param formData - The data being matched
 * @param [discriminatorField] - The name of the property the options are told apart by
 * @returns - The indexes of the options, in their order, or undefined when no option says so
 */
export function simpleDiscriminatorMatch<S extends StrictRJSFSchema = RJSFSchema>(
  options: readonly OptionNode<S>[],
  formData: unknown,
  discriminatorField?: string,
): number[] | undefined {
  if (!formData || !discriminatorField) {
    return undefined;
  }
  const value = getByPath(formData, discriminatorField);
  if (value === undefined) {
    return undefined;
  }
  const held: number[] = [];
  for (const [index, option] of options.entries()) {
    const states = typeof option === 'boolean' ? false : statesValue(option, discriminatorField, value);
    // An option only the validator can tell holds the value or not comes before any later option matching by its
    // `const` or `enum` alone, and the first option that matches is the one wanted
    if (states === undefined && held.length === 0) {
      return undefined;
    }
    if (states === true) {
      held.push(index);
    }
  }
  return held.length > 0 ? held : undefined;
}

/** Returns whether some declaration of `discriminatorField` that `declaredProperties()` finds in the option can reject
 * `value`: one that is `false`, or one `statedValues()` does not find to accept every value of its `type`. Declarations
 * that all accept the value, such as a base's `{ type: 'string' }` and an option's `true`, cannot tell options apart, and
 * neither can a value the data does not hold yet
 *
 * @param option - The option's node
 * @param discriminatorField - The name of the property the options are told apart by
 * @param value - The data's value for the property
 * @returns - Whether the discriminator can tell the option from the others
 */
function discriminates<S extends StrictRJSFSchema = RJSFSchema>(
  { graph, node }: AdoptedSchema<S>,
  discriminatorField: string,
  value: unknown,
): boolean {
  if (value === undefined) {
    return false;
  }
  return declaredProperties(graph, node, discriminatorField).some((id) => {
    const declaration = graph.node(id);
    return declaration.kind === 'boolean' ? !declaration.value : statedValues<S>(declaration, value)?.length !== 0;
  });
}

/** Returns the written options `option` was built from, by a merge of lists or a closer, see `validatedNodes()`, or
 * undefined for an option as written
 */
export function builtSources<S extends StrictRJSFSchema>({
  graph,
  node,
}: AdoptedSchema<S>): OptionNode<S>[] | undefined {
  const declared = graph.node(node);
  const raw = declared.kind === 'schema' ? declared.raw : undefined;
  const sources = sourcesOf(raw);
  // A closed copy of one written option is built from that one alone
  return sources[0] !== raw ? sources.map((source) => optionNodeOf<S>(source, graph.rawRoot)) : undefined;
}

/** Returns the nodes data is validated against to match `option`: for an option a merge of lists built, the options it
 * was built from, since data meets the pair where it meets each, and a precompiled validator compiled each of those as
 * a subschema of the root but not the pair, which has no place in it; or else `option` itself
 */
function validatedNodes<S extends StrictRJSFSchema>(option: AdoptedSchema<S>): OptionNode<S>[] {
  return builtSources(option) ?? [option];
}

/** Returns the schemas `option` declares, each of which the data has to satisfy: the option, what its `$ref`s resolve
 * to, its `allOf` entries, and both sides of a `$ref` with keywords beside it, see `asTarget()`. A chain that loops or
 * names nothing adds nothing
 *
 * @param option - The option
 * @returns - The schemas, none for a boolean option
 */
function declaredSchemasOf<S extends StrictRJSFSchema = RJSFSchema>(option: OptionNode<S>): S[] {
  if (typeof option === 'boolean') {
    return [];
  }
  const { graph } = option;
  const schemas: S[] = [];
  const seen = new Set<NodeId>();
  const visit = (id: NodeId) => {
    const node = graph.node(id);
    if (node.kind !== 'schema' || seen.has(id)) {
      return;
    }
    seen.add(id);
    const target = asTarget(graph, node);
    const members = graph.subschemas(target.id, ALL_OF_KEY).map(([, member]) => member);
    if (target === node) {
      schemas.push(node.raw);
      members.push(...(node.ref === undefined ? [] : [node.ref]));
    }
    members.forEach(visit);
  };
  visit(option.node);
  return schemas;
}

/** Returns the schemas `option` declares, see `declaredSchemasOf()`, where the `const` of one is an Ajv `$data`
 * reference, see `constIsDataReference()`. Its reference reads the data around the value, which a validator checking the
 * option on its own can't reach, so such an option is matched only where every other option rejects the value, see
 * `takesOtherValue()`
 *
 * @param option - The option
 * @returns - The schemas, if one holds a reference
 */
function dataReferenceOf<S extends StrictRJSFSchema = RJSFSchema>(option: OptionNode<S>): S[] | undefined {
  const schemas = declaredSchemasOf(option);
  // A `const` an `object` or `array` type declared beside it applies to is that value, as it is once merged
  const isContainer = (schema: S) => ['object', 'array'].includes(getSchemaType<S>(schema) ?? '');
  return schemas.some((schema) => constIsDataReference<S>(schema)) && !schemas.some(isContainer) ? schemas : undefined;
}

/** Returns whether `option` rejects `formData` by the `type`, `const` or `enum` of a schema it declares, see
 * `declaredSchemasOf()`, read without the validator, or is a `$data` option, see `dataReferenceOf()`
 *
 * @param option - The option
 * @param formData - The data being matched
 * @returns - Whether the option rejects the data
 */
function rejectsValue<S extends StrictRJSFSchema = RJSFSchema>(option: OptionNode<S>, formData: unknown): boolean {
  if (typeof option === 'boolean') {
    return !option;
  }
  return declaredSchemasOf(option).some(
    (schema) =>
      constIsDataReference<S>(schema) ||
      !typeAllows(schema.type, formData) ||
      (CONST_KEY in schema && !deepEquals(schema[CONST_KEY], formData)) ||
      (Array.isArray(schema[ENUM_KEY]) && !schema[ENUM_KEY].some((value) => deepEquals(value, formData))),
  );
}

/** Returns whether the option at `index` of `options` is a `$data` option, see `dataReferenceOf()`, whose `type`s allow
 * `formData`, where every other option rejects it, see `rejectsValue()`. A value an option's `type` allows and only its
 * other keywords reject, such as a half-typed email, may be that option's, so it is left to the scoring
 *
 * @param options - The options
 * @param index - The index of the option
 * @param formData - The data being matched
 * @returns - Whether the option takes the data
 */
export function takesOtherValue<S extends StrictRJSFSchema = RJSFSchema>(
  options: readonly OptionNode<S>[],
  index: number,
  formData: unknown,
): boolean {
  const schemas = dataReferenceOf(options[index]);
  // Its schema is no object or array, see `constIsDataReference()`, so it takes neither even where it states no `type`
  const dataType = guessType(formData);
  return (
    schemas !== undefined &&
    dataType !== 'object' &&
    dataType !== 'array' &&
    schemas.every((schema) => typeAllows(schema.type, formData)) &&
    options.every((option, other) => other === index || rejectsValue(option, formData))
  );
}

/** Returns whether `option` matches `formData`. With a `discriminatorField` the option names a property for, and whose
 * declarations of it can tell it from the others, see `discriminates()`, only that property is checked, against the
 * data's value for it. Otherwise the data has to hold a key the option declares, see `holdsDeclaredKey()`, and
 * validate against the option as scored, see `scoringTarget()`, which reads a property or item recurring along with a
 * recursive choice as the types it takes. An option a merge of lists built is checked against each option it was built
 * from, see `validatedNodes()`, each with its `required`s loosened where the merged option declares `properties`. A
 * boolean option matches whatever it says, and a `$data` option nothing, see `dataReferenceOf()`.
 *
 * @param context - The `SchemaContext` whose `validator` checks the option
 * @param formData - The data being matched
 * @param option - The option
 * @param [discriminatorField] - The name of the property the options are told apart by
 * @returns - Whether the option matches
 */
export function optionMatches<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  context: SchemaContext<S, F>,
  formData: unknown,
  option: OptionNode<S>,
  discriminatorField?: string,
): boolean {
  if (typeof option === 'boolean') {
    return option;
  }
  if (dataReferenceOf(option) !== undefined) {
    return false;
  }
  const { graph, node } = option;
  const validated = validatedNodes(option);
  if (discriminatorField) {
    const value = getByPath(formData, discriminatorField);
    const discriminators = validated.map((source) =>
      typeof source === 'boolean' ? undefined : declaredPropertyTarget(source.graph, source.node, discriminatorField),
    );
    if (discriminators.some((one) => one !== undefined) && discriminates<S>(option, discriminatorField, value)) {
      return discriminators.every((one) => one === undefined || context.validator.isValid(one, value, graph.rawRoot));
    }
  }
  const looseRequired = validated.length > 1 && declaresProperties(graph, node);
  // A closed copy holds the keys its written option declares, which it is validated against, so one the closer left no
  // key of doesn't take any data
  const [only] = validated;
  const declaring = validated.length === 1 && typeof only === 'object' ? only : { graph, node };
  // A pair a closer left no key of holds the keys the options it was built from declare, as a closed copy of one does.
  // A closer strips only the pair's own keys, so one holding a `$ref` or an `allOf` keeps what those declare
  const declared = graph.node(node);
  const keyed = validated.filter(
    (source): source is Exclude<OptionNode<S>, boolean> =>
      typeof source === 'object' && declaresProperties(source.graph, source.node),
  );
  const emptied =
    validated.length > 1 &&
    keyed.length > 0 &&
    declared.kind === 'schema' &&
    [PROPERTIES_KEY, PATTERN_PROPERTIES_KEY, ADDITIONAL_PROPERTIES_KEY, REF_KEY, ALL_OF_KEY].every(
      (key) => !Object.hasOwn(declared.raw, key),
    );
  return (
    (emptied
      ? keyed.some((source) => holdsDeclaredKey(context, source.graph, source.node, formData))
      : holdsDeclaredKey(context, declaring.graph, declaring.node, formData)) &&
    validated.every(
      (source) =>
        source === true ||
        (source !== false &&
          context.validator.isValid(scoringTarget(source.graph, source.node, looseRequired), formData, graph.rawRoot)),
    )
  );
}

/** Returns the index of the first of `options` that matches `formData`, else of the first `$data` option that takes it,
 * see `takesOtherValue()`, or 0 when there is none or no data
 *
 * @param context - The `SchemaContext` whose `validator` checks the options
 * @param formData - The data being matched
 * @param options - The options
 * @param [discriminatorField] - The name of the property the options are told apart by
 * @returns - The index of the first matching option
 */
export function firstMatchingOption<
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  formData: unknown,
  options: readonly OptionNode<S>[],
  discriminatorField?: string,
): number {
  if (formData === undefined) {
    return 0;
  }
  const shared = simpleDiscriminatorMatch(options, formData, discriminatorField);
  if (shared === undefined) {
    const matching = options.findIndex((option) => optionMatches<S, F>(context, formData, option, discriminatorField));
    return Math.max(
      matching === -1 ? options.findIndex((_, index) => takesOtherValue(options, index, formData)) : matching,
      0,
    );
  }
  // Options sharing the data's discriminator value are told apart by validating the data against each as written, since
  // the copy matching scores passes over a missing `required` key; the first of them where none holds the data
  return shared.length === 1
    ? shared[0]
    : (shared.find((at) => matchesAsWritten<S, F>(context, formData, options[at])) ?? shared[0]);
}

/** Returns whether `formData` is valid against `option` as a whole, as written: against each option a merge of lists
 * built it from, see `validatedNodes()`, each checked as the subschema of the root it is
 *
 * @param context - The `SchemaContext` whose `validator` checks the option
 * @param formData - The data being matched
 * @param option - The option
 * @returns - Whether the data is valid against the option
 */
export function matchesAsWritten<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  context: SchemaContext<S, F>,
  formData: unknown,
  option: OptionNode<S>,
): boolean {
  return typeof option === 'boolean'
    ? option
    : validatedNodes(option).every(
        (source) =>
          source === true ||
          (source !== false &&
            context.validator.isValid(targetOf(source.graph, source.node), formData, option.graph.rawRoot)),
      );
}

/** Returns whether `option` can be checked as written as subschemas of the root, see `matchesAsWritten()`: each option a
 * merge of lists built it from has a place in the root, so a precompiled validator holds a function for it
 *
 * @param option - The option
 * @returns - Whether each part of the option has a place in the root
 */
export function isPlacedInRoot<S extends StrictRJSFSchema = RJSFSchema>(option: OptionNode<S>): boolean {
  return (
    typeof option === 'boolean' ||
    validatedNodes(option).every(
      (source) => typeof source === 'boolean' || pointerTo<S>(source.graph, source.node) !== undefined,
    )
  );
}

/** Given the `formData` and list of `options`, attempts to find the index of the first option that matches the data.
 * Where no option matches, returns the first option whose `const` is an Ajv `$data` reference, see
 * `constIsDataReference()`, and whose `type` allows the data, which is no object or array, where every other option
 * rejects the data by its `type`, `const` or `enum`, and otherwise the first option. Each option is matched as the
 * subschema of the root it stands for. Where several options hold the data's `discriminatorField` value by their
 * `const` or `enum`, such as the options a merge of lists builds from one option, the first of them the data is valid
 * against as a whole is returned, or the first of them where it is valid against none.
 *
 * @param context - The `SchemaContext` whose `validator` is used to match the options
 * @param formData - The current formData, if any, used to figure out a match
 * @param options - The list of options to find a matching options from
 * @param rootSchema - The root schema, used to primarily to look up `$ref`s
 * @param [discriminatorField] - The optional name of the field within the options object whose value is used to
 *          determine which option is selected
 * @returns - The index of the first matched option or 0 if none is available
 */
export default function getFirstMatchingOption<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  formData: T | undefined,
  options: S[],
  rootSchema: S,
  discriminatorField?: string,
): number {
  return firstMatchingOption<S, F>(
    context,
    formData,
    options.map((option) => optionNodeOf<S>(option, rootSchema)),
    discriminatorField,
  );
}
