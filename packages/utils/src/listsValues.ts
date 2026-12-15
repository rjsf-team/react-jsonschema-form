import { allowsNoValue } from './allowsNoValueUntyped.ts';
import { ANY_OF_KEY, ONE_OF_KEY } from './constants.ts';
import deepEquals from './deepEquals.ts';
import { conditionBranches } from './getConditionBranches.ts';
import getXxxOfKey from './getXxxOfKey.ts';
import getXxxOfOptions from './getXxxOfOptions.ts';
import isConstantSelect from './isConstantSelect.ts';
import { isSchemaObject } from './isObject.ts';
import { withoutKeys } from './schema/graph/mergePlan.ts';
import { planOfView } from './schema/retrieveSchema.ts';
import { OPTION_SOURCES_KEY } from './schemaMarkers.ts';
import type { FormContextType, RJSFSchema, SchemaUtilsType, StrictRJSFSchema } from './types.ts';

/** What `getRenderedOptionSchema()` built an option from, kept under `OPTION_SOURCES_KEY` */
export interface OptionSources {
  /** The `optionLists()` of the option as built, which a copy a custom field gives a list of its own no longer holds */
  lists: unknown[];
  /** The schemas met, as written: the parent's, and then the option's */
  schemas: unknown[][];
}

/** The lists `schema` can offer its values from */
export function optionLists({ enum: values, anyOf, oneOf }: StrictRJSFSchema): unknown[] {
  return [values, anyOf, oneOf];
}

/** The sources of an option `getRenderedOptionSchema()` built, unless `schema` is a copy given a list of its own since */
export function optionSourcesOf<S extends StrictRJSFSchema>(schema: S): OptionSources | undefined {
  const sources = Reflect.get(schema, OPTION_SOURCES_KEY) as OptionSources | undefined;
  return sources && deepEquals(sources.lists, optionLists(schema)) ? sources : undefined;
}

/** Returns whether a field lists the values it can hold whichever it holds: in constants of its own, or in those of both
 * the `then` and the `else` of an `if`, where one that allows no value needs none and an `if` in a branch is read as the
 * field's own is. An `anyOf`/`oneOf` option rendered with its parent's keywords lists them where either schema does,
 * unless a custom field gave the copy it hands on a list of its own
 *
 * @param retrieved - A schema `retrieveSchema()` returned
 * @param schemaUtils - The `SchemaUtils` that resolves each branch
 * @param [read] - The schemas being read, since a branch can hold a `$ref` to the schema holding it
 * @param [unread] - The keywords whose constants the field doesn't offer: an option takes no `anyOf`/`oneOf` from its
 * parent, and an `anyOf` that isn't constants is read before a `oneOf` a branch gives
 * @returns - Whether it lists them
 */
export default function listsValues<
  T,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  retrieved: S,
  schemaUtils: SchemaUtilsType<T, S, F>,
  read: readonly unknown[] = [],
  unread: readonly string[] = [],
): boolean {
  const listedIn = (written: unknown, alsoUnread: readonly string[] = [], isBranch = false) => {
    if (!isSchemaObject<S>(written) || read.includes(written)) {
      return false;
    }
    try {
      const resolved = schemaUtils.retrieveSchema(written);
      return (
        (isBranch &&
          (allowsNoValue<S>(resolved) ||
            getXxxOfOptions<S>(resolved)?.options.every((option) =>
              allowsNoValue<S>(schemaUtils.retrieveSchema(option)),
            ))) ||
        listsValues<T, S, F>(resolved, schemaUtils, [...read, written], [...unread, ...alsoUnread])
      );
    } catch {
      // A branch with a `$ref` to nothing throws once the data takes it, which it may never do
      return false;
    }
  };
  const sources = optionSourcesOf<S>(retrieved);
  if (sources) {
    return sources.schemas.some((schemas, index) =>
      schemas.some((each) => listedIn(each, index === 0 ? [ANY_OF_KEY, ONE_OF_KEY] : [])),
    );
  }
  const conditions = conditionBranches<S>(retrieved, true);
  const hidden = getXxxOfKey<S>(retrieved) === ANY_OF_KEY ? [ONE_OF_KEY] : [];
  if (conditions.some((branches) => branches.every((branch) => branch === false || listedIn(branch, hidden, true)))) {
    return true;
  }
  // `isSelect()` reads a list only the branch `{}` takes gives a schema whose `if`s are checked against it
  if (conditions.length > 0 && !planOfView(retrieved)?.checked.every(({ noValue }) => noValue)) {
    return false;
  }
  return unread.length > 0
    ? isConstantSelect<S>(withoutKeys<S>(retrieved, ...unread), true)
    : schemaUtils.isSelect(retrieved);
}
