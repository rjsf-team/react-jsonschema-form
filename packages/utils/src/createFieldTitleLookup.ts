import { ADDITIONAL_PROPERTIES_KEY, ITEMS_KEY, UI_DEFINITIONS_KEY } from './constants.ts';
import getFieldLabel from './getFieldLabel.ts';
import { selectOptionUiSchema } from './getOptionUiSchema.ts';
import { getSharedPropertyUiSchema } from './getRenderedOptionUiSchema.ts';
import getStaticItemsUiSchema, { getItemsUiSchemaKey } from './getStaticItemsUiSchema.ts';
import getUiOptions from './getUiOptions.ts';
import { getFieldTypeForUiSchema } from './getWidget.tsx';
import isObject, { isSchemaObject } from './isObject.ts';
import { withoutConstants } from './keepsOwnFields.ts';
import { getByPath } from './pathUtils.ts';
import rendersOwnFieldBesideOption from './rendersOwnFieldBesideOption.ts';
import resolveUiSchema, { definitionRefs, mergeOptionDefinitions } from './resolveUiSchema.ts';
import fieldShownOption, { renderedOptionsUiSchema, shownOrOutside } from './schema/fieldShownOption.ts';
import { findChildField, retrieveParent } from './schema/findFieldInSchema.ts';
import type { RetrievedParent, SelectedOption } from './schema/findFieldInSchema.ts';
import { rendersAsOneField } from './schema/getDisplayLabel.ts';
import keepsOwnFieldsIn from './schema/keepsOwnFieldsIn.ts';
import retrieveSchema, { retrievedRootOf } from './schema/retrieveSchema.ts';
import type {
  FieldPathList,
  FormContextType,
  FormFieldState,
  RJSFSchema,
  SchemaContext,
  StrictRJSFSchema,
  UiSchema,
} from './types.ts';

/** A field as its `SchemaField` reads it, worked out once for its title and the keys looked up in it */
interface FieldRead<S extends StrictRJSFSchema, F extends FormContextType> {
  /** The field's schema retrieved for its data, with the option it renders */
  retrieved: RetrievedParent<S>;
  /** The field's uiSchema, with the `ui:definitions` entry its schema's `$ref` names merged in */
  uiSchema: UiSchema<unknown, S, F>;
}

/** The field the form renders at a data path, as the walk from the root reached it. Its data is read by key, so its
 * uiSchema is typed by data of no known type
 */
interface FieldStep<S extends StrictRJSFSchema, F extends FormContextType> {
  /** The field's schema as its parent declares it, if it declares one */
  field: S | undefined;
  /** The field's uiSchema, as its parent's hands it down */
  uiSchema?: UiSchema<unknown, S, F>;
  /** The field's data */
  data: unknown;
  /** The field's path, as the form's `fieldState` is asked about it, an item's index a number */
  path: FieldPathList;
  /** The title `ArrayField` hands the field, an item's */
  handedTitle?: string;
  /** Whether the field is an extra key, which the form labels by its key */
  isExtraKey: boolean;
  /** The field of each key below this one walked so far, `null` where the form renders none */
  children: Map<string, FieldStep<S, F> | null>;
  /** The field's title, once read */
  title?: { value: string | undefined };
}

/** Used by the validator packages, and by a form for them, to name the fields of the errors of one validation. Returns
 * a function that returns the title the form labels the field at a data `path` with, as `getFieldTitle()` reads it.
 * Each field is retrieved, and its option picked, once, so the paths of errors that share an ancestor share its walk,
 * and an `anyOf`/`oneOf` above many errors picks its option once rather than once per error.
 *
 * @param context - The `SchemaContext` of the form
 * @param givenRootSchema - The form's root schema, or that root as `retrieveSchema()` resolved it for the data
 * @param [formData] - The form's data, which picks the branches and options the form renders
 * @param [uiSchema] - The form's uiSchema
 * @param [formContext] - The form's `formContext`, which a function-form `uiSchema.items` is called with
 * @param [fieldState] - The option each field of the form shows. Without it, or where the field shows an option
 *        outside its list, a field is read under the option its data matches best
 * @returns - A function returning the title of the field at the data `path`, such as `['arr', '0', 'name']`, or
 *          `undefined` when the form labels it with none or renders no field at the path
 */
export default function createFieldTitleLookup<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  givenRootSchema: S,
  formData?: T,
  uiSchema?: UiSchema<T, S, F>,
  formContext?: F,
  fieldState?: FormFieldState<S>,
): (path: string[]) => string | undefined {
  // A form's root resolved for its data is read as the root itself, which the validator checks against already: read
  // as a root of its own, it would be compiled against in turn, each time the data resolves it differently
  const rootSchema = retrievedRootOf<S>(givenRootSchema) ?? givenRootSchema;
  const registry = { rootSchema, uiSchemaDefinitions: uiSchema?.[UI_DEFINITIONS_KEY] };
  const root: FieldStep<S, F> = {
    field: rootSchema,
    uiSchema,
    data: formData,
    path: [],
    isExtraKey: false,
    children: new Map(),
  };

  // Each field as its `SchemaField` reads it, once read: `null` for a boolean subschema or a field behind a `$ref`
  // `retrieveSchema()` can't resolve, such as one to a schema only the validator was given, which names no field
  const reads = new Map<FieldStep<S, F>, FieldRead<S, F> | null>();
  const readOf = (step: FieldStep<S, F>): FieldRead<S, F> | null => {
    let read = reads.get(step);
    if (read === undefined) {
      read = null;
      if (isSchemaObject<S>(step.field)) {
        try {
          const { path, data } = step;
          const retrieved = retrieveParent<unknown, S, F>(
            context,
            rootSchema,
            step.field,
            data,
            fieldState &&
              ((schema, options) => {
                const shown = shownOrOutside<S, F>(context, fieldState, path, schema, options, rootSchema, data);
                // A field showing an option outside its list leaves its data to that option, but the validator still
                // checks the data against the list, so the field is read under the listed option the data matches
                return shown.isOutside
                  ? fieldShownOption<S, F>(context, undefined, path, schema, options, rootSchema, data)
                  : shown.index;
              }),
          );
          read = { retrieved, uiSchema: resolveUiSchema<unknown, S, F>(step.field, step.uiSchema, registry) };
        } catch {
          // Such a field is `null`, as above
        }
      }
      reads.set(step, read);
    }
    return read;
  };

  // The uiSchema entry of each `anyOf`/`oneOf` option of a field, as its `MultiSchemaField` reads them, once read
  const optionEntries = new Map<FieldRead<S, F>, UiSchema<unknown, S, F>[]>();
  // The uiSchema the option `selected` reads, as its `MultiSchemaField` picks it
  const optionUiSchemaOf = (read: FieldRead<S, F>, { options, index }: SelectedOption<S>) => {
    let entries = optionEntries.get(read);
    if (entries === undefined) {
      entries = mergeOptionDefinitions<unknown, S, F>(
        options.map(definitionRefs),
        renderedOptionsUiSchema<unknown, S, F>(read.uiSchema, read.retrieved.schema, rootSchema) ?? [],
        registry,
      );
      optionEntries.set(read, entries);
    }
    return selectOptionUiSchema<unknown, S, F>(entries, read.uiSchema, index);
  };

  // The schema each field renders beside the option it shows, its properties the option declares too met with the
  // option's declarations, once retrieved: `null` where it renders none beside an option
  const besideViews = new Map<FieldStep<S, F>, { schema: S; selected: SelectedOption<S> } | null>();
  // The declaration and uiSchema the object's field renders `key` with where the option it shows declares `key` too
  const sharedPropertyOf = (parent: FieldStep<S, F>, read: FieldRead<S, F>, key: string) => {
    let beside = besideViews.get(parent);
    if (beside === undefined) {
      beside = null;
      // Asked for every property the field declares, so an option behind a `$ref` that can't be resolved leaves them
      // read from the field's own declarations rather than untitled
      try {
        const selected = read.retrieved.selected();
        if (
          selected &&
          isSchemaObject<S>(parent.field) &&
          rendersOwnFieldBesideOption<S>(read.retrieved.schema, selected.option)
        ) {
          beside = {
            schema: retrieveSchema<unknown, S, F>(
              context,
              parent.field,
              rootSchema,
              parent.data,
              false,
              selected.index,
            ),
            selected,
          };
        }
      } catch {
        // As described above
      }
      besideViews.set(parent, beside);
    }
    const optionProperties = beside?.selected.option.properties;
    if (!beside || !isObject(optionProperties) || !Object.hasOwn(optionProperties, key)) {
      return undefined;
    }
    return {
      // The field declares `key` itself, so its view beside the option holds `key`
      field: getByPath<S>(beside.schema.properties, [key]),
      uiSchema: getSharedPropertyUiSchema<unknown, S, F>(
        getByPath(read.uiSchema, [key]),
        getByPath(optionUiSchemaOf(read, beside.selected), [key]),
      ),
    };
  };

  const childOf = (parent: FieldStep<S, F>, key: string): FieldStep<S, F> | null => {
    const known = parent.children.get(key);
    if (known !== undefined) {
      return known;
    }
    const read = readOf(parent);
    let child: FieldStep<S, F> | null = null;
    if (read) {
      try {
        const found = findChildField<unknown, S, F>(context, rootSchema, read.retrieved, key, parent.data);
        const { origin } = found;
        let { field } = found;
        if (origin !== undefined) {
          const index = Number(key);
          const { data, handedTitle } = parent;
          let fieldUiSchema: UiSchema<unknown, S, F> | undefined;
          const shared = origin.kind === 'property' ? sharedPropertyOf(parent, read, key) : undefined;
          if (origin.kind === 'item') {
            const { array, option } = origin;
            const arrayUiSchema = option ? optionUiSchemaOf(read, option) : read.uiSchema;
            const items = arrayUiSchema?.items;
            if (typeof items === 'function' && getItemsUiSchemaKey<S>(array, index) === ITEMS_KEY) {
              // Called as `ArrayField` calls it, with the `formContext` where the form gave it. One that throws gives
              // no title, and one that throws in the form is reported by the form
              try {
                fieldUiSchema = items(getByPath(data, [key]), index, formContext) ?? undefined;
              } catch {
                // As described above
              }
            } else {
              fieldUiSchema = getStaticItemsUiSchema<unknown, S, F>(arrayUiSchema, index, array);
            }
          } else if (origin.kind === 'option') {
            fieldUiSchema = getByPath(optionUiSchemaOf(read, origin.selected), [key]);
          } else if (shared) {
            field = shared.field;
            fieldUiSchema = shared.uiSchema;
          } else {
            fieldUiSchema = getByPath(read.uiSchema, [origin.kind === 'additional' ? ADDITIONAL_PROPERTIES_KEY : key]);
          }
          // `ArrayField` hands an item a title after the array's schema title, then the title handed to the array, then
          // the array's key. One after the key labels the item by the key, no title, as the key's own label isn't one
          const arrayTitle = origin.kind === 'item' && (origin.array.title || handedTitle);
          child = {
            field,
            uiSchema: fieldUiSchema,
            data: getByPath(data, [key]),
            path: [...parent.path, origin.kind === 'item' ? index : key],
            handedTitle: arrayTitle ? `${arrayTitle}-${index + 1}` : undefined,
            isExtraKey: origin.kind === 'additional',
            children: new Map(),
          };
        }
      } catch {
        // As for a field read, for a `$ref` below the field
      }
    }
    parent.children.set(key, child);
    return child;
  };

  // A root `SchemaField` renders as an object or an array is titled by a heading over its fields, which titles the
  // form, not by a label on one field, as a root it renders as a string, a number, a boolean or one select is. A
  // container value keeps its type's field, which drops a widget that names another type, as `SchemaField` does
  const headsForm = ({ retrieved, uiSchema: fieldUiSchema }: FieldRead<S, F>, data: unknown) => {
    // The checks read the root's `items` or options, whose `$ref` can fail to resolve as a field read's can; the root
    // is then left untitled, as the form's heading titles a root it renders as an object or an array
    try {
      const schema = keepsOwnFieldsIn<S, F>(context, retrieved.schema, rootSchema)
        ? withoutConstants<S>(retrieved.schema)
        : retrieved.schema;
      const type = getFieldTypeForUiSchema<unknown, S, F>(schema, fieldUiSchema, context.widgets, data);
      if (type !== 'object' && type !== 'array') {
        return false;
      }
      const widgetIsAnotherTypes =
        type !== getFieldTypeForUiSchema<unknown, S, F>(schema, fieldUiSchema, context.widgets);
      return !rendersAsOneField<unknown, S, F>(
        context,
        schema,
        type,
        widgetIsAnotherTypes ? undefined : fieldUiSchema,
        rootSchema,
      );
    } catch {
      return true;
    }
  };

  const titleOf = (step: FieldStep<S, F>): string | undefined => {
    const read = readOf(step);
    if (step.isExtraKey || !read || (step === root && headsForm(read, step.data))) {
      return undefined;
    }
    const label = getFieldLabel<unknown, S, F>(
      read.retrieved.schema,
      getUiOptions<unknown, S, F>(read.uiSchema),
      // An error names the field, not its deprecation, so the marker's one parameter, the label, is taken as it is
      (_, params) => String(params),
      { title: step.handedTitle, unresolvedSchema: step.field },
    );
    return label || undefined;
  };

  return (path) => {
    let step: FieldStep<S, F> | null = root;
    for (const key of path) {
      step = childOf(step, key);
      if (step === null) {
        return undefined;
      }
    }
    step.title ??= { value: titleOf(step) };
    return step.title.value;
  };
}
