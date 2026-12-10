import { CONST_KEY, DEFAULT_KEY } from '../constants.ts';
import deepEquals from '../deepEquals.ts';
import getDiscriminatorFieldFromSchema from '../getDiscriminatorFieldFromSchema.ts';
import getOptionSelectorSchema from '../getOptionSelectorSchema.ts';
import { getByPath } from '../pathUtils.ts';
import type { FormContextType, RJSFSchema, SchemaContext, StrictRJSFSchema } from '../types.ts';
import getClosestMatchingOption from './getClosestMatchingOption.ts';
import retrieveSchema from './retrieveSchema.ts';

/** Finds the option of `schema['any/oneOf']` a field renders for `formData`, among the options `schema` retrieved for
 * the data hands out, each retrieved for that data. With a discriminator, it is the option whose
 * `properties[discriminator].default` or `.const` matches the `formData[discriminator]` value, or whose `.enum` holds
 * it, as `getClosestMatchingOption()` reads it, making this faster than `getFirstMatchingOption()` for the
 * `LayoutGridField`, which works directly with schemas in a recursive manner, and no matching value has nothing
 * selected. Among several options holding that value, it is the one
 * `getClosestMatchingOption()` picks for the data. With no discriminator, it is the option `getClosestMatchingOption()`
 * picks for the data, as `MultiSchemaField` picks it, since no one property's value can tell the options apart.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root schema that will be forwarded to all the APIs
 * @param schema - The schema element in which to search for the selected anyOf/oneOf option
 * @param _fallbackField - Not read, since options with no discriminator aren't told apart by any one property
 * @param xxx - Either `anyOf` or `oneOf`, defines which value is being sought
 * @param [formData] - The form data that is used to determine which anyOf/oneOf option to descend
 * @returns - The anyOf/oneOf option that matches the discriminator, or the closest to the data for options with no
 *        discriminator, or undefined if a discriminated list selects nothing
 */
export default function findSelectedOptionInXxxOf<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  schema: S,
  _fallbackField: string,
  xxx: 'anyOf' | 'oneOf',
  formData?: T,
): S | undefined {
  return findSelectedOption<T, S, F>(context, rootSchema, schema, xxx, formData)?.option;
}

/** Returns the option `findSelectedOptionInXxxOf()` finds, with its index in the list, which picks the option's entry of
 * a `uiSchema.anyOf`/`oneOf` list, and the options it was picked among, each retrieved for the data
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root schema that will be forwarded to all the APIs
 * @param schema - The schema element in which to search for the selected anyOf/oneOf option
 * @param xxx - Either `anyOf` or `oneOf`, defines which value is being sought
 * @param [formData] - The form data that is used to determine which anyOf/oneOf option to descend
 * @param [shownIndex] - Returns the index of the option the form shows among `options`, those of the field `retrieved`
 *        for the data, for a caller that knows it, in place of the option found from the data
 * @returns - The option, its index and the options, or undefined if nothing is selected
 */
export function findSelectedOption<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  schema: S,
  xxx: 'anyOf' | 'oneOf',
  formData?: T,
  shownIndex?: (retrieved: S, options: readonly unknown[]) => number,
): { options: S[]; option: S; index: number } | undefined {
  const ownOptions = schema[xxx];
  if (Array.isArray(ownOptions)) {
    // The options as the field's retrieved schema hands them out, so one beside an object rendering its own field leaves
    // the data's extra keys to that field, as the field renders it
    const retrieved = retrieveSchema<T, S, F>(context, schema, rootSchema, formData);
    const listed: unknown = retrieved[xxx];
    // A retrieval that merged one of the options in, as a `dependencies` option sharing the list does, offers none
    const offered: readonly unknown[] = Array.isArray(listed) ? listed : ownOptions;
    const xxxOfs = offered.map((xxxOf) => retrieveSchema<T, S, F>(context, xxxOf as S, rootSchema, formData));
    const pick = (index: number) =>
      xxxOfs[index] === undefined ? undefined : { options: xxxOfs, option: xxxOfs[index], index };
    if (shownIndex) {
      return pick(shownIndex(retrieved, offered));
    }
    const discriminator = getDiscriminatorFieldFromSchema<S>(schema);
    if (!discriminator) {
      // A tie goes to the first option the data matches (the first option when it matches none), and each read picks
      // afresh: the option a user picked is the form's state, which schemas alone can't see, so `LayoutGridField` reads
      // that itself
      return pick(getClosestMatchingOption<T, S, F>(context, rootSchema, formData, xxxOfs));
    }
    const data = getByPath(formData, discriminator);
    if (data !== undefined) {
      const holding = xxxOfs.flatMap((option, index) => {
        // An option without a selector has no value to match
        const selector = getOptionSelectorSchema<S>(option, discriminator, (written) =>
          retrieveSchema<unknown, S, F>(context, written, rootSchema, data),
        );
        if (selector === undefined) {
          return [];
        }
        const constValue: unknown = getByPath(selector, CONST_KEY);
        const holds =
          deepEquals(getByPath(selector, DEFAULT_KEY, constValue), data) ||
          (selector.enum?.some((entry) => deepEquals(entry, data)) ?? false);
        return holds ? [index] : [];
      });
      // Options sharing the value, such as those a merge of lists builds from one option, are told apart by the rest of
      // the data, as `MultiSchemaField` tells them apart
      const shared = holding.map((index) => xxxOfs[index]);
      return pick(
        holding.length > 1
          ? holding[getClosestMatchingOption<T, S, F>(context, rootSchema, formData, shared, -1, discriminator)]
          : (holding[0] ?? -1),
      );
    }
  }
  return undefined;
}
