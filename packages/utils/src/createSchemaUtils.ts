import { allowsAdditionalProperties, readsAbsentAsAllowed } from './additionalPropertiesUtils.ts';
import canExpand from './canExpand.ts';
import createFieldTitleLookup from './createFieldTitleLookup.ts';
import deepEquals from './deepEquals.ts';
import logOnce from './logOnce.ts';
import replaceEqualDeep from './replaceEqualDeep.ts';
import {
  childFillOf,
  findFieldInSchema,
  findSelectedOptionInXxxOf,
  getDefaultFormState,
  getDisplayLabel,
  constrainsAlike,
  getClosestMatchingOption,
  getFieldDefault,
  getFilledDefault,
  getFirstMatchingOption,
  getFromSchema,
  getUiRequiredErrorSchema,
  isFilesArray,
  isMultiSelect,
  isSelect,
  omitExtraData,
  retrieveSchema,
  sanitizeDataForNewSchema,
} from './schema/index.ts';
import readRootSchema, { readSchema, readSchemas } from './schema/readRootSchema.ts';
import type {
  FieldFill,
  FormContextType,
  FormFieldState,
  FoundFieldType,
  GenericObjectType,
  GlobalUISchemaOptions,
  RJSFSchema,
  SchemaContext,
  SchemaFieldPath,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
  UiSchemaDefinitions,
} from './types.ts';

/** The `SchemaUtils` class provides a wrapper around the publicly exported APIs in the `utils/schema` directory such
 * that one does not have to explicitly pass the `SchemaContext` or `rootSchema` to each method. Since these generally
 * do not change across a `Form`, this allows for providing a simplified set of APIs to the `@rjsf/core` components and
 * the various themes as well. This class implements the `SchemaUtilsType` interface.
 */
class SchemaUtils<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> implements SchemaUtilsType<T, S, F> {
  private readonly context: SchemaContext<S, F>;
  rootSchema: S;
  /** The last `retrieveSchema()` result per schema object, used only as the base for `replaceEqualDeep()` so a
   * recomputed schema keeps the identity of every subschema that did not change. Nothing is served from it directly,
   * so a `rawFormData` object mutated in place after a call is still resolved afresh. Resolving the `anyOf`/`oneOf`
   * refs, or stubbing the extra keys with a selected option, yields a differently shaped result, so each gets a slot of
   * its own rather than evicting the plain one.
   */
  private readonly lastRetrievedSchemas = new WeakMap<object, Map<string, S>>();
  /** The result handed out for each schema `retrieveSchema()` resolved to. A field whose data moves between the
   * branches of a condition resolves to one of the schemas `retrieveSchema()` keeps per field (`KEPT_VIEWS`), each
   * its own object, so the result for one seen before is handed back as it is rather than compared again with the last
   * result, which is the other branch's. Data deciding the field more ways than that gets a schema built anew, which is
   * compared again
   */
  private readonly seenResults = new WeakMap<S, S>();

  /** Constructs the `SchemaUtils` instance with the given `context` and `rootSchema` stored as instance variables
   *
   * @param context - The `SchemaContext` that will be forwarded to all the APIs
   * @param rootSchema - The root schema that will be forwarded to all the APIs
   */
  constructor(context: SchemaContext<S, F>, rootSchema: S) {
    this.rootSchema = rootSchema;
    // A v6 caller passing the validator here leaves `validator` undefined, which surfaces only as a `TypeError` from
    // inside `retrieveSchema()` that names nothing. Warned rather than thrown, since TypeScript already rejects it
    if (context && !('validator' in context) && typeof (context as GenericObjectType).isValid === 'function') {
      logOnce(
        'createSchemaUtils() takes a SchemaContext rather than a validator: pass `{ validator }`, plus any `customMergeAllOf` and `defaultFormStateBehavior`',
        { id: 'create-schema-utils-validator-arg' },
      );
    }
    // Snapshotted so a caller swapping a setting on the object it passed cannot change how this instance behaves
    // behind `doesSchemaUtilsDiffer()`, and frozen because the snapshot is what reaches `computeSkipPopulate()`. The
    // settings objects it points at stay the caller's, as `SchemaContext` documents
    this.context = Object.freeze({ ...context });
  }

  /** Returns the `rootSchema` in the `SchemaUtilsType`: the object the `SchemaUtilsType` was created with, its `$ref`s
   * as written, since each one is resolved against the `$id`s around it where it is looked up. For a root holding a
   * `$dynamicRef` or `$recursiveRef` its draft reads, it is the schema every API reads the root as, which says the same
   * with `$ref`s alone: the one to hand a validator as the root of a schema these APIs returned
   *
   * @returns - The `rootSchema`
   */
  getRootSchema() {
    return readRootSchema<S>(this.rootSchema);
  }

  /** Returns the schema a method reads in place of the `schema` it is handed, see `readSchema()` */
  private read(schema: S): S {
    return readSchema<S>(schema, this.rootSchema);
  }

  /** Returns the list a method reads in place of the `options` it is handed, see `readSchemas()` */
  private readAll(options: S[]): S[] {
    return readSchemas<S>(options, this.rootSchema);
  }

  /** Returns the `ValidatorType` in the `SchemaUtilsType`
   *
   * @returns - The `ValidatorType`
   */
  getValidator() {
    return this.context.validator;
  }

  /** Determines whether either the `context` or `rootSchema` differ from the ones associated with this instance of the
   * `SchemaUtilsType`. If either `context.validator` or `rootSchema` are falsy, then return false to prevent the
   * creation of a new `SchemaUtilsType` with incomplete properties.
   *
   * @param context - The `SchemaContext` that will be compared against the current one
   * @param rootSchema - The root schema that will be compared against the current one
   * @returns - True if the `SchemaUtilsType` differs from the given `context` or `rootSchema`
   */
  doesSchemaUtilsDiffer(context: SchemaContext<S, F>, rootSchema: S): boolean {
    // If either validator or rootSchema are falsy, return false to prevent the creation of a new SchemaUtilsType with
    // incomplete properties
    if (!context?.validator || !rootSchema) {
      return false;
    }

    // `deepEquals()` treats any two functions as equal, so a `defaultFormStateBehavior` differing only in
    // `arrayMinItems.computeSkipPopulate` reads as no difference and this instance keeps the callback it was built
    // with. Comparing by identity would rebuild on every render for the common case of an inline callback, discarding
    // the `retrieveSchema()` caches, so the stale read is the deliberate trade
    return (
      this.context.validator !== context.validator ||
      !deepEquals(this.rootSchema, rootSchema) ||
      !deepEquals(this.context.defaultFormStateBehavior ?? {}, context.defaultFormStateBehavior ?? {}) ||
      this.context.customMergeAllOf !== context.customMergeAllOf ||
      // By name alone, as only the names are read, so a `widgets` object rebuilt each render keeps the caches
      Object.keys(this.context.widgets ?? {}).join() !== Object.keys(context.widgets ?? {}).join() ||
      readsAbsentAsAllowed<S, F>(this.context) !== readsAbsentAsAllowed<S, F>(context)
    );
  }

  /** Returns whether the object `schema` takes keys its own `properties` don't name, an absent `additionalProperties`
   * read as the `context`'s `additionalPropertiesWhenAbsent` says
   *
   * @param schema - The object schema to check
   * @returns - True when the object takes keys beyond the ones its `properties` name
   */
  allowsAdditionalProperties(schema: S): boolean {
    return allowsAdditionalProperties<S, F>(this.context, this.read(schema));
  }

  /** Checks whether the field described by `schema`, having the `uiSchema` and `formData`, supports expanding, an
   * absent `additionalProperties` read as the `context`'s `additionalPropertiesWhenAbsent` says
   *
   * @param schema - The schema for the field that is being checked
   * @param [uiSchema] - The uiSchema for the field
   * @param [formData] - The formData for the field
   * @returns - True if the schema element has additionalProperties, is expandable, is not at the maxProperties limit
   *          and has an allowed property name left to take
   */
  canExpand(schema: S, uiSchema?: UiSchema<T, S, F>, formData?: T): boolean {
    return canExpand<T, S, F>(this.context, this.read(schema), uiSchema, formData);
  }

  /** Says whether `newSchema` constrains a field as `oldSchema` did, each `default` read as the one the defaults fill
   * the field with under the `context`'s `defaultFormStateBehavior`, see `constrainsAlike()`
   *
   * @param oldSchema - The field's schema before the change
   * @param newSchema - The field's schema after the change
   * @param [oldFill={}] - What the defaults handed the field before the change, see `FieldFill`
   * @param [newFill={}] - What the defaults hand the field after the change
   * @returns - Whether both schemas constrain the field alike
   */
  constrainsAlike(oldSchema: S, newSchema: S, oldFill?: FieldFill, newFill?: FieldFill): boolean {
    return constrainsAlike<S, F>(
      this.context,
      this.read(oldSchema),
      this.read(newSchema),
      this.getRootSchema(),
      oldFill,
      newFill,
    );
  }

  /** Returns what the defaults hand the child of the field `schema` describes at `key`, a property name or an item's
   * index, given `fill`, what they hand that field, see `childFillOf()`
   *
   * @param schema - The field's schema, already retrieved
   * @param fill - What the defaults hand the field
   * @param key - The property name or item index of the child
   * @returns - What the defaults hand the child
   */
  childFillOf(schema: S, fill: FieldFill, key: string | number): FieldFill {
    return childFillOf<S, F>(this.context, this.read(schema), this.getRootSchema(), fill, key);
  }

  /** Finds the field specified by the `path` within the root or recursed `schema`. If there is no field for the specified
   * `path`, then the default `{ field: undefined, isRequired: undefined }` is returned. It determines whether a leaf
   * field is in the `required` list for its parent and if so, it is marked as required on return. At each key of the
   * `path`, a property declared beside an `anyOf` or `oneOf` is found before its options are, and a key no property
   * declares is found through `patternProperties` or `additionalProperties`.
   *
   * @param schema - The current node within the JSON schema
   * @param path - The remaining keys in the path to the desired field
   * @param [formData] - The form data that is used to determine which oneOf option
   * @returns - An object that contains the field and its required state. If no field can be found then
   *            `{ field: undefined, isRequired: undefined }` is returned.
   */
  findFieldInSchema(schema: S, path: SchemaFieldPath, formData?: T): FoundFieldType<S> {
    return findFieldInSchema(this.context, this.getRootSchema(), this.read(schema), path, formData);
  }

  /** Finds the option of `schema['any/oneOf']` a field renders for `formData`: with a discriminator, the option whose
   * `properties[discriminator].default` or `.const` matches the `formData[discriminator]` value, or whose `.enum` holds
   * it, the one `getClosestMatchingOption()` picks for the data among several holding it, and with none, the option
   * `getClosestMatchingOption()` picks for the data.
   *
   * @param schema - The schema element in which to search for the selected oneOf option
   * @param fallbackField - Not read, since options with no discriminator aren't told apart by any one property
   * @param xxx - Either `oneOf` or `anyOf`, defines which value is being sought
   * @param [formData] - The form data that is used to determine which oneOf option
   * @returns - The anyOf/oneOf option that matches the discriminator, or the closest to the data for options with no
   *            discriminator, or undefined if a discriminated list selects nothing
   */
  findSelectedOptionInXxxOf(schema: S, fallbackField: string, xxx: 'anyOf' | `oneOf`, formData?: T): S | undefined {
    return findSelectedOptionInXxxOf(
      this.context,
      this.getRootSchema(),
      this.read(schema),
      fallbackField,
      xxx,
      formData,
    );
  }

  /** Returns the superset of `formData` that includes the given set updated to include any missing fields that have
   * computed to have defaults provided in the `schema`.
   *
   * @param schema - The schema for which the default state is desired
   * @param [formData] - The current formData, if any, onto which to provide any missing defaults
   * @param [includeUndefinedValues=false] - Optional flag, if true, cause undefined values to be added as defaults.
   *          If "excludeObjectChildren", pass `includeUndefinedValues` as false when computing defaults for any nested
   *          object properties. A key an object `const` doesn't name is left out even so, since the `const` rejects the
   *          object listing it as undefined.
   * @param initialDefaultsGenerated - Indicates whether or not initial defaults have been generated
   * @param [uiSchema] - Optional uiSchema, used to apply `ui:emptyValue` and `ui:initialValue` as defaults
   * @param [uiSchemaDefinitions] - Optional `ui:definitions`, applied at every `$ref`-resolved node the same way
   *          `SchemaField` applies them. Defaults to `uiSchema['ui:definitions']`; pass it explicitly when `uiSchema`
   *          is itself a sub-uiSchema (an array item, a `oneOf`/`anyOf` option, `additionalProperties`, ...) that
   *          doesn't carry the root's own `ui:definitions`.
   * @param [fieldState] - The option each field shows, by its path from `schema`, so a field offering `anyOf`/`oneOf`
   *        options that holds data computes its defaults from its shown option. Without it, or for a field holding no
   *        data yet, the option the data, or the field's `default`, matches best
   * @returns - The resulting `formData` with all the defaults provided
   */
  getDefaultFormState(
    schema: S,
    formData?: T,
    includeUndefinedValues: boolean | 'excludeObjectChildren' = false,
    initialDefaultsGenerated?: boolean,
    uiSchema?: UiSchema<T, S, F>,
    uiSchemaDefinitions?: UiSchemaDefinitions<S, F>,
    fieldState?: FormFieldState<S>,
  ): T | T[] | null | undefined {
    return getDefaultFormState<T, S, F>(this.context, {
      schema: this.read(schema),
      formData,
      rootSchema: this.getRootSchema(),
      includeUndefinedValues,
      initialDefaultsGenerated,
      uiSchema,
      uiSchemaDefinitions,
      fieldState,
    });
  }

  /** Returns the value the defaults fill the field `schema` describes with when it holds no data, given `fill`, what
   * they hand it, under the `context`'s `defaultFormStateBehavior`, see `getFilledDefault()`
   *
   * @param schema - The field's schema, already retrieved
   * @param [fill={}] - What the defaults hand the field, see `FieldFill`
   * @returns - The value the field is filled with, or `undefined` where there is none
   */
  getFilledDefault(schema: S, fill?: FieldFill): unknown {
    return getFilledDefault<S, F>(this.context, this.read(schema), this.getRootSchema(), fill);
  }

  /** Returns the default the field `schema` describes takes before the defaults fill it out, given `fill`, what they
   * hand it, see `getFieldDefault()`
   *
   * @param schema - The field's schema, already retrieved
   * @param [fill={}] - What the defaults hand the field, see `FieldFill`
   * @returns - The field's default, or `undefined` where it has none
   */
  getFieldDefault(schema: S, fill?: FieldFill): unknown {
    return getFieldDefault<S, F>(this.context, this.read(schema), this.getRootSchema(), fill);
  }

  /** Determines whether the combination of `schema` and `uiSchema` properties indicates that the label for the `schema`
   * should be displayed in a UI.
   *
   * @param schema - The schema for which the display label flag is desired
   * @param [uiSchema] - The UI schema from which to derive potentially displayable information
   * @param [globalOptions={}] - The optional Global UI Schema from which to get any fallback `xxx` options, as `pickGlobalUiOptions()` leaves them
   * @returns - True if the label should be displayed or false if it should not
   */
  getDisplayLabel(schema: S, uiSchema?: UiSchema<T, S, F>, globalOptions?: GlobalUISchemaOptions) {
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated method answers as the deprecated function does through v7
    return getDisplayLabel<T, S, F>(this.context, this.read(schema), uiSchema, this.getRootSchema(), globalOptions);
  }

  /** Determines which of the given `options` provided most closely matches the `formData`.
   * Returns the index of the option that is valid and is the closest match, or 0 if there is no match.
   *
   * The closest match is determined using the number of matching properties, and more heavily favors options with
   * matching readOnly, default, or const values.
   *
   * @param formData - The form data associated with the schema
   * @param options - The list of options that can be selected from
   * @param [selectedOption] - The index of the currently selected option, defaulted to -1 if not specified
   * @param [discriminatorField] - The optional name of the field within the options object whose value is used to
   *          determine which option is selected
   * @param [offeredBy] - The schema of the field offering the options, as written where it offers them, which says
   *          whether an option takes the data's extra keys an absent keyword takes (see `getClosestMatchingOption()`); it
   *          has no effect on the options `retrieveSchema()` hands out, so pass copies of a retrieved field's options
   * @returns - The index of the option that is the closest match to the `formData` or the `selectedOption` if no match
   */
  getClosestMatchingOption(
    formData: T | undefined,
    options: S[],
    selectedOption?: number,
    discriminatorField?: string,
    offeredBy?: S,
  ): number {
    return getClosestMatchingOption<T, S, F>(
      this.context,
      this.getRootSchema(),
      formData,
      this.readAll(options),
      selectedOption,
      discriminatorField,
      offeredBy && this.read(offeredBy),
    );
  }

  /** Given the `formData` and list of `options`, attempts to find the index of the first option that matches the data.
   * Where no option matches, returns the first option whose `const` is an Ajv `$data` reference, see
   * `constIsDataReference()`, and whose `type` allows the data, which is no object or array, where every other option
   * rejects the data by its `type`, `const` or `enum`, and otherwise the first option.
   *
   * @param formData - The current formData, if any, used to figure out a match
   * @param options - The list of options to find a matching options from
   * @param [discriminatorField] - The optional name of the field within the options object whose value is used to
   *          determine which option is selected
   * @returns - The firstindex of the matched option or 0 if none is available
   */
  getFirstMatchingOption(formData: T | undefined, options: S[], discriminatorField?: string): number {
    return getFirstMatchingOption<T, S, F>(
      this.context,
      formData,
      this.readAll(options),
      this.getRootSchema(),
      discriminatorField,
    );
  }

  /** Reads the value at `path` within a schema, additionally retrieving `$ref`s as needed to resolve
   * schemas containing potentially nested `$ref`s.
   *
   * @param schema - The current node within the JSON schema recursion
   * @param path - The remaining keys in the path to the desired property
   * @param defaultValue - The value to return if a value is not found for the `pathList` path
   * @returns - The internal schema from the `schema` for the given `path` or the `defaultValue` if not found
   */
  getFromSchema(schema: S, path: SchemaFieldPath, defaultValue: T): T;
  getFromSchema(schema: S, path: SchemaFieldPath, defaultValue: S): S;
  getFromSchema(schema: S, path: SchemaFieldPath, defaultValue: T | S): T | S {
    return getFromSchema<T, S, F>(
      this.context,
      this.getRootSchema(),
      this.read(schema),
      path,
      // @ts-expect-error TS2769: No overload matches this call
      defaultValue,
    );
  }

  /** Checks to see if the `schema` and `uiSchema` combination represents an array of files
   *
   * @param schema - The schema for which check for array of files flag is desired
   * @param [uiSchema] - The UI schema from which to check the widget
   * @returns - True if schema/uiSchema contains an array of files, otherwise false
   */
  isFilesArray(schema: S, uiSchema?: UiSchema<T, S, F>) {
    return isFilesArray<T, S, F>(this.context, this.read(schema), uiSchema, this.getRootSchema());
  }

  /** Checks to see if the `schema` combination represents a multi-select
   *
   * @param schema - The schema for which check for a multi-select flag is desired
   * @returns - True if schema contains a multi-select, otherwise false
   */
  isMultiSelect(schema: S) {
    return isMultiSelect<T, S, F>(this.context, this.read(schema), this.getRootSchema());
  }

  /** Checks to see if the `schema` combination represents a select
   *
   * @param schema - The schema for which check for a select flag is desired
   * @returns - True if schema contains a select, otherwise false
   */
  isSelect(schema: S) {
    return isSelect<T, S, F>(this.context, this.read(schema), this.getRootSchema());
  }
  /**
   * The function takes a `schema` and `formData` and returns a copy of the formData with any fields not defined in the schema removed.
   * This is useful for ensuring that only data that is relevant to the schema is preserved. Objects with `additionalProperties`
   * keyword set to `true` will not have their extra fields removed.
   *
   * @param schema - The schema to use for filtering the `formData`
   * @param [formData] - The formData to filter
   * @param [fieldState] - The option each field shows
   * @returns The new form data, with any fields not defined in the schema removed
   */
  omitExtraData(schema: S, formData?: T, fieldState?: FormFieldState<S>): T | undefined {
    return omitExtraData<T, S, F>(this.context, this.read(schema), this.getRootSchema(), formData, fieldState);
  }

  /** Retrieves an expanded schema that has had all of its conditions, additional properties, references and
   * dependencies resolved and merged into the `schema` given a `rawFormData` that is used to do the potentially
   * recursive resolution.
   *
   * @param schema - The schema for which retrieving a schema is desired
   * @param [rawFormData] - The current formData, if any, to assist retrieving a schema
   * @param [resolveAnyOfOrOneOfRefs] - Optional flag indicating whether to resolved refs in anyOf/oneOf lists
   * @param [selectedOption] - The index of the `anyOf`/`oneOf` option selected for the field, see `retrieveSchema()`
   * @param [forValidation=false] - Whether the schema is resolved for validation, which keeps a draft-07
   *        `dependencies` entry's `anyOf`/`oneOf` under that keyword when no option applies
   * @returns - The schema having its conditions, additional properties, references and dependencies resolved
   */
  retrieveSchema(
    schema: S,
    rawFormData?: T,
    resolveAnyOfOrOneOfRefs?: boolean,
    selectedOption?: number,
    forValidation = false,
  ) {
    // `Form` renders an error for a non-object schema instead of throwing, so one reaches here despite the type, and a
    // `WeakMap` refuses it as a key
    const read = this.read(schema);
    const cacheKey = read !== null && typeof read === 'object' ? read : undefined;
    const slot = `${Boolean(resolveAnyOfOrOneOfRefs)}|${selectedOption}|${forValidation}`;
    const results = cacheKey && this.lastRetrievedSchemas.get(cacheKey);
    const retrieved = retrieveSchema<T, S, F>(
      this.context,
      read,
      this.getRootSchema(),
      rawFormData,
      resolveAnyOfOrOneOfRefs,
      selectedOption,
      forValidation,
    );
    let result = this.seenResults.get(retrieved);
    if (!result) {
      result = replaceEqualDeep(results?.get(slot), retrieved);
      this.seenResults.set(retrieved, result);
    }
    if (results) {
      results.set(slot, result);
    } else if (cacheKey) {
      this.lastRetrievedSchemas.set(cacheKey, new Map([[slot, result]]));
    }
    return result;
  }

  /** Returns a function returning the title the form labels the field at a data path with, see
   * `createFieldTitleLookup()`
   *
   * @param [formData] - The data the form shows, which picks the branches and options the form renders
   * @param [uiSchema] - The form's uiSchema
   * @param [formContext] - The form's `formContext`, passed to the function form of `uiSchema.items`
   * @param [fieldState] - The option each field shows
   * @returns - A function returning the title of the field at a data path
   */
  getFieldTitleLookup(formData?: T, uiSchema?: UiSchema<T, S, F>, formContext?: F, fieldState?: FormFieldState<S>) {
    return createFieldTitleLookup<T, S, F>(
      this.context,
      this.getRootSchema(),
      formData,
      uiSchema,
      formContext,
      fieldState,
    );
  }

  /** Returns an `ErrorSchema` holding a required error for every field marked `ui:required: true` (via
   * `ui:options.required` or its shorthand) in `uiSchema` whose value is missing from `formData`.
   *
   * @param uiSchema - The uiSchema to scan for `ui:required` fields
   * @param [formData] - The current formData, used to determine which `ui:required` fields are missing
   * @param [uiSchemaDefinitions] - Optional uiSchema fragments keyed by $ref path, resolved via `ui:definitions`
   * @param [globalUiOptions] - Optional global ui:options applied to every field
   * @param [formContext] - Optional formContext passed to the function form of `uiSchema.items`
   * @param [fieldState] - The option each field shows and the `$ref` cycles the user expanded
   * @returns - An `ErrorSchema` with a required error for every missing `ui:required` field
   */
  getUiRequiredErrorSchema(
    uiSchema: UiSchema<T, S, F> | undefined,
    formData?: T,
    uiSchemaDefinitions?: UiSchemaDefinitions<S, F>,
    globalUiOptions?: GlobalUISchemaOptions,
    formContext?: F,
    fieldState?: FormFieldState<S>,
  ) {
    return getUiRequiredErrorSchema<T, S, F>(
      this.context,
      this.getRootSchema(),
      uiSchema,
      formData,
      uiSchemaDefinitions,
      globalUiOptions,
      formContext,
      fieldState,
    );
  }

  /** Sanitize the `data` associated with the `oldSchema` so it is considered appropriate for the `newSchema`. If the
   * new schema does not contain any properties, then `undefined` is returned to clear an object. Due to the
   * nature of schemas, this sanitization happens recursively for nested objects of data. Also, any properties in the
   * old schemas that are non-existent in the new schema, or that hold a value the `type` it changes them to can't hold
   * or a string the date or time `format` it changes them to can't show, are removed from the data at every level, as is
   * a property whose value the new schema rejects. A property the data holds as `undefined` stays so where both schemas
   * constrain it alike, and is otherwise removed unless a value replaces it. Scalar `data` is returned as it is where the
   * new schema holds it and, for a string, a new date or time `format` can show it.
   *
   * @param [newSchema] - The new schema for which the data is being sanitized
   * @param [oldSchema] - The old schema from which the data originated
   * @param [data={}] - The form data associated with the schema, defaulting to an empty object when undefined
   * @returns - The new form data, without the fields uniquely associated with the old schema. Will return `undefined`
   *      if the new schema holds none of the data, or where its object or array `const` rejects the
   *      data, and a copy of that `const` where the data holds the old schema's
   */
  sanitizeDataForNewSchema(newSchema?: S, oldSchema?: S, data?: unknown): T {
    return sanitizeDataForNewSchema(
      this.context,
      this.getRootSchema(),
      newSchema && this.read(newSchema),
      oldSchema && this.read(oldSchema),
      data,
    );
  }
}

/** Creates a `SchemaUtilsType` interface that is based around the given `context` and `rootSchema` parameters. The
 * resulting interface implementation will forward the `context` and `rootSchema` to all the wrapped APIs.
 *
 * @param context - The `SchemaContext` that will be forwarded to all the APIs
 * @param rootSchema - The root schema that will be forwarded to all the APIs. It is parsed once per object and treated
 *        as immutable, so a change made to it in place is not seen, even by a new `createSchemaUtils()`: pass a new
 *        object to change it
 * @returns - An implementation of a `SchemaUtilsType` interface
 */
export default function createSchemaUtils<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(context: SchemaContext<S, F>, rootSchema: S): SchemaUtilsType<T, S, F> {
  return new SchemaUtils<T, S, F>(context, rootSchema);
}
