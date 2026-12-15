import { ADDITIONAL_PROPERTY_FLAG, UI_FIELD_KEY } from '../constants.ts';
import getUiOptions from '../getUiOptions.ts';
import { DEFAULT_BOOLEAN_WIDGET, getFieldTypeForWidget } from '../getWidget.tsx';
import hasSchemaMarker from '../hasSchemaMarker.ts';
import isCustomWidget from '../isCustomWidget.ts';
import isWholeValueSelect from '../isWholeValueSelect.ts';
import type {
  FormContextType,
  GlobalUISchemaOptions,
  RJSFSchema,
  SchemaContext,
  StrictRJSFSchema,
  UiSchema,
} from '../types.ts';
import uiBooleanOption from '../uiBooleanOption.ts';
import isFilesArray from './isFilesArray.ts';
import isMultiSelect from './isMultiSelect.ts';
import keepsOwnFieldsIn from './keepsOwnFieldsIn.ts';
import resolveConstantOptions from './resolveConstantOptions.ts';

/** Whether a field of type `object` or `array` renders as one field for its whole value, which the field's label
 * labels, rather than as the fields of its contents under its title: an `enum` or a constant `anyOf`/`oneOf` over
 * objects or arrays renders as one select, and an array as a multi-select, a file input or a custom widget
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param schema - The schema of the field
 * @param schemaType - The type of the field `SchemaField` renders
 * @param [uiSchema] - The uiSchema of the field
 * @param [rootSchema] - The root schema, used to look up `$ref`s
 * @returns - True if the field renders as one field for its whole value
 */
export function rendersAsOneField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  schema: S,
  schemaType: 'array' | 'object',
  uiSchema?: UiSchema<T, S, F>,
  rootSchema?: S,
): boolean {
  // A schema handed in as written holds a select's constants as `$ref`s, so they are read resolved
  return (
    (isWholeValueSelect<S>(rootSchema === undefined ? schema : resolveConstantOptions<S>(schema, rootSchema)) &&
      !keepsOwnFieldsIn<S, F>(context, schema, rootSchema)) ||
    (schemaType === 'array' &&
      (isMultiSelect<T, S, F>(context, schema, rootSchema) ||
        isFilesArray<T, S, F>(context, schema, uiSchema, rootSchema) ||
        isCustomWidget(uiSchema)))
  );
}

/** Determines whether the combination of `schema` and `uiSchema` properties indicates that the label for the `schema`
 * should be displayed in a UI.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param schema - The schema for which the display label flag is desired
 * @param [uiSchema={}] - The UI schema from which to derive potentially displayable information
 * @param [rootSchema] - The root schema, used to primarily to look up `$ref`s
 * @param [globalOptions={}] - The optional Global UI Schema from which to get any fallback `xxx` options, as `pickGlobalUiOptions()` leaves them
 * @returns - True if the label should be displayed or false if it should not
 * @deprecated Kept through v7 for a field rendered without a plan: a field's plan, from `resolveFieldPresentation()`,
 *   says what draws its label
 */
export default function getDisplayLabel<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  schema: S,
  uiSchema: UiSchema<T, S, F> = {},
  rootSchema?: S,
  globalOptions?: GlobalUISchemaOptions,
): boolean {
  const uiOptions = getUiOptions<T, S, F>(uiSchema, globalOptions);
  let displayLabel = uiBooleanOption(uiOptions.label) ?? true;
  if (displayLabel) {
    // The label follows the field `SchemaField` renders: a `CheckboxWidget` on a `['number', 'boolean']` is a boolean's.
    // Only the field's own `ui:widget` picks that field, so a `widget` in `globalOptions` is left out
    const { widget } = getUiOptions<T, S, F>(uiSchema);
    const schemaType = getFieldTypeForWidget<S>(schema, widget, context.widgets);
    if (schemaType === 'array' || schemaType === 'object') {
      displayLabel =
        hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG) ||
        rendersAsOneField<T, S, F>(context, schema, schemaType, uiSchema, rootSchema);
    }
    // A boolean is drawn by a checkbox, which renders the field's label itself after its input, so the template
    // renders none. Naming that same widget by the key it is registered under changes nothing about who draws that
    // label — read from the reduced options, so naming one through `ui:options.widget` reaches the same answer as
    // naming it through `ui:widget`. The `checkbox` alias is deliberately not matched here: a theme's `FieldTemplate`
    // keys its own checkbox layout on that exact spelling, taking over the field's description along with its label.
    // Under a plan, `getPresentationDeclaration()` finds the widget by its alias, its key or the component itself, and
    // its declaration, not this name match, says who draws the field's label. A string with a string `const` named
    // that key renders the same checkbox, which confirms the `const` (#3882)
    const confirmsConst = schemaType === 'string' && typeof schema.const === 'string';
    if (
      (schemaType === 'boolean' && !widget) ||
      (widget === DEFAULT_BOOLEAN_WIDGET && (schemaType === 'boolean' || confirmsConst))
    ) {
      displayLabel = false;
    }
    if (uiSchema[UI_FIELD_KEY]) {
      displayLabel = false;
    }
  }
  return displayLabel;
}
