import constIsAjvDataReference from './constIsAjvDataReference.ts';
import deepEquals from './deepEquals.ts';
import getXxxOfKey from './getXxxOfKey.ts';
import guessType from './guessType.ts';
import { hashObject } from './hashObject.ts';
import isConstantSelect from './isConstantSelect.ts';
import isObject from './isObject.ts';
import optionsList from './optionsList.ts';
import { getByPath } from './pathUtils.ts';
import { isHandedOut } from './schema/graph/handedOut.ts';
import type {
  EnumOptionsType,
  FormContextType,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
} from './types.ts';
import { withOptionSelectorSchemas } from './withOptionSelectorSchema.ts';

/** Groups the objects and arrays among `values` by hash, so one is found in a long list without comparing it with the
 * rest. They are hashed when one is first looked for, so a list whose values are all found as they are is hashed for
 * nothing
 *
 * @param values - The values
 * @returns - A function returning the values hashing as an object or array does
 */
function hashed(values: unknown[]) {
  let byHash: Map<string, unknown[]> | undefined;
  return (like: object | null): unknown[] => {
    if (!byHash) {
      byHash = new Map<string, unknown[]>();
      for (const value of values) {
        if (typeof value === 'object') {
          const hash = hashObject(value);
          byHash.set(hash, [...(byHash.get(hash) ?? []), value]);
        }
      }
    }
    return byHash.get(hashObject(like)) ?? [];
  };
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
export default function getListedOptions<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  written: S,
  base: S,
  uiSchema: UiSchema<T, S, F>,
  schemaUtils: Pick<SchemaUtilsType<T, S, F>, 'getRootSchema' | 'retrieveSchema'>,
): { option: EnumOptionsType<S>; listed: boolean }[] | undefined {
  // Constants taking the same branch share their resolved schema, whose lists are read once for all of them
  const valuesListed = new Map<
    S,
    { values: Set<unknown>; hashingAs: (like: object | null) => unknown[]; schemas: S[] }[]
  >();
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
  // Whether an option's `const` may be an ajv `$data` reference, so a long list of plain constants isn't read per value
  const namesData = (each: unknown) => isObject(each) && isObject(each.const) && '$data' in each.const;
  // A list that isn't all constants is valued by its selector, which is no value the field takes, so it lists nothing
  const constantOptions = (schema: S) =>
    isConstantSelect<S>(schema, true) ? optionsList<T, S, F>(schema, uiSchema) : undefined;
  // A schema with a `not` of its own keeps it in `base`, so one whose empty field resolves to none skips the walk a
  // `$ref` costs. One `retrieveSchema()` handed out, such as an array item's, is resolved for the value it was retrieved
  // with, and a copy without its `not` would keep to that value's branch, so its `not` is read joined with a branch's
  const writtenOwn = base.not === undefined || isHandedOut(written) ? undefined : alone(written);
  // `retrieveSchema()` joins two valid `not`s as an `anyOf`, which `names()` reads below. Separately, a `false`
  // branch resolves to the empty `not`; the schema's own `not` is read apart, so `written` is resolved without it
  const ownNot: unknown = isObject(writtenOwn) ? writtenOwn.not : undefined;
  const branched = ownNot === undefined ? written : { ...(writtenOwn as S), not: undefined };
  // `retrieveSchema()` leaves a branch's options as written, so a lone `$ref` among them is read as its definition
  const defined = (list: unknown) =>
    Array.isArray(list)
      ? list.map((each: unknown) => {
          const definition = alone(each);
          return isObject(definition) ? definition : each;
        })
      : list;
  // A selector written as a `$ref` is retrieved, so an option is labelled by the `title` it names
  const labelled = withOptionSelectorSchemas<T, S, F>(base, uiSchema, schemaUtils);
  return constantOptions(labelled)?.map((option) => {
    const { value } = option;
    // A value that isn't an object is found by `has()` or `includes()`, so only an object is compared deeply
    const holds = (values: Iterable<unknown>) =>
      typeof value === 'object' && [...values].some((each) => deepEquals(each, value));
    const resolved = schemaUtils.retrieveSchema(branched, value as T);
    // An ajv `$data` `const` names the value another field holds, which isn't known here. An untyped schema is typed
    // by the field, else by the option, since `getSchemaType()` would guess `object` from the reference itself
    const namesOtherField = (schema: S) =>
      constIsAjvDataReference<S>({ ...schema, type: schema.type ?? resolved.type ?? guessType(value) });
    let lists = valuesListed.get(resolved);
    if (!lists) {
      // A branch can narrow an `anyOf` with a `oneOf`, which `optionsList()` reads only the first of, so each is read
      // without the other, and an `enum`, which it reads before either, alone. A branch that leaves no list of constants
      // to read, such as one adding an `anyOf` that isn't of constants, rules no option out
      const read: S[] = [
        // An ajv `$data` `enum` names no list of its own
        ...(Array.isArray(resolved.enum) ? [resolved] : []),
        { ...resolved, enum: undefined, oneOf: undefined, anyOf: defined(resolved.anyOf) },
        { ...resolved, enum: undefined, anyOf: undefined, oneOf: defined(resolved.oneOf) },
      ];
      lists = read.flatMap((only) => {
        const values = constantOptions(only)?.map((each) => each.value);
        // `optionsList()` leaves out an option whose `const` is an ajv `$data` reference, so they are read as written
        const key = Array.isArray(only.enum) ? undefined : getXxxOfKey<S>(only);
        const asWritten: unknown[] = key ? (only[key] as unknown[]) : [];
        return values
          ? [{ values: new Set(values), hashingAs: hashed(values), schemas: asWritten.filter(namesData) as S[] }]
          : [];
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
      (resolved.const !== undefined && !namesOtherField(resolved) && !deepEquals(resolved.const, value)) ||
      names(ownNot) ||
      names(resolved.not);
    // A list holding such a `const` names a value that isn't known here either, so it rules no option out
    const listed =
      !rejected &&
      lists.every(
        ({ values, hashingAs, schemas }) =>
          schemas.some(namesOtherField) || values.has(value) || (typeof value === 'object' && holds(hashingAs(value))),
      );
    return { option, listed };
  });
}
