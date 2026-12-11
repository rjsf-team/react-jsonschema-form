import createFieldTitleLookup from './createFieldTitleLookup.ts';
import type { FormContextType, RJSFSchema, SchemaContext, StrictRJSFSchema, UiSchema } from './types.ts';

/** Returns the title the form labels the field at the data `path` with: its `ui:title`, then the `title` of its schema
 * as its parent declares it, then the `title` of that schema retrieved for its data, as `getFieldLabel()` reads them,
 * without a deprecated field's marker. The schema and uiSchema are walked as the form renders the data, each level
 * retrieved for its data, so a `$ref`, an `allOf` and the `if`/`then` the data meets are merged in, each level's uiSchema
 * takes the `ui:definitions` entry its schema's `$ref` names, as `resolveUiSchema()` merges it, an `anyOf`/`oneOf`
 * field's keys are read from the option shown for its data, under its `uiSchema.anyOf`/`oneOf` entry, the option's own
 * `ui:definitions` entry merged in, and an array item's from `items`, under the option's entry when an option renders
 * the array, a function-form `items` called with the item's data and index. An item with no title of its own takes the
 * one `ArrayField` hands it, the array's schema `title` and the item's position, as `Tags-1`. An extra key the form
 * renders through `additionalProperties` or `patternProperties` is labelled by its key, so it has no title, nor has an
 * item of an array labelled by its key alone, nor a root the form renders as an object or an array, whose title heads
 * the form's fields rather than labelling one, nor a field behind a `$ref` `retrieveSchema()` can't resolve. A root the
 * form renders as one field, such as a string, a number, a boolean, a multi-select or one select of whole objects, is
 * labelled with its title like any other field. The title follows the `customMergeAllOf`,
 * `additionalPropertiesWhenAbsent` and `widgets` of the `context`, and reads an `anyOf`/`oneOf` field under the option
 * its data matches best, the first of two it matches equally, and calls a function-form `items` with no `formContext`,
 * so one that throws without it gives no title, and logs nothing, since the form reports one that throws in it. A
 * validator called outside a form names its errors' fields this way with a `context` holding none of the form's
 * settings, but for the `customMergeAllOf` a precompiled validator was created with, while a `Form` hands its
 * validator the titles read with its own settings, its `formContext` and the option each field shows, see
 * `SchemaUtilsType.getFieldTitleLookup()`. Both read the fields of one validation's errors with
 * `createFieldTitleLookup()`, which reads them as this does.
 *
 * @param context - The `SchemaContext` of the form
 * @param rootSchema - The form's root schema
 * @param path - The data path of the field, such as `['arr', '0', 'name']`
 * @param [formData] - The form's data, which picks the branches and options the form renders
 * @param [uiSchema] - The form's uiSchema
 * @returns - The field's title, or `undefined` when the form labels it with none or renders no field at the path
 */
export default function getFieldTitle<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  rootSchema: S,
  path: string[],
  formData?: T,
  uiSchema?: UiSchema<T, S, F>,
): string | undefined {
  return createFieldTitleLookup<T, S, F>(context, rootSchema, formData, uiSchema)(path);
}
