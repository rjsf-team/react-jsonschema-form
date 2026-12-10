import type { OutputUnit, Validator } from '@cfworker/json-schema';
import { deepEquals, logOnce, ID_KEY, rootSchemaIdOf, schemaKey, withRootIdRefPrefix } from '@rjsf/utils';
import type {
  CustomValidator,
  ErrorTransformer,
  FormContextType,
  RJSFSchema,
  StrictRJSFSchema,
  UiSchema,
  ValidationData,
  ValidatorType,
  RawValidationResult,
} from '@rjsf/utils';

import createCfworkerInstance from './createCfworkerInstance.ts';
import processRawValidationErrors from './processRawValidationErrors.ts';
import type { CFWorkerValidationError, CustomValidatorOptionsType } from './types.ts';

/** Cached schema-bound validator and the schemas used to construct it. */
interface CachedValidator {
  /** The schema-bound validator instance. */
  validator: Validator;

  /** The schema used to construct the validator. */
  schema: object;

  /** The root schema registered for cross-schema `$ref` resolution. */
  rootSchema?: object;
}

/** Converts JavaScript `undefined` values into JSON-compatible input.
 * Object members with undefined values are omitted so a `required` keyword
 * sees them as missing; array entries and a top-level undefined become null.
 *
 * @param data - The form data to normalize
 * @returns - The form data with `undefined` values converted to JSON-compatible values
 */
export function normalizeFormDataForValidation(data: unknown): unknown {
  if (data === undefined) {
    return null;
  }
  if (Array.isArray(data)) {
    return data.map((value: unknown) => normalizeFormDataForValidation(value));
  }
  if (data !== null && typeof data === 'object') {
    return Object.fromEntries(
      Object.entries(data).flatMap(([key, value]) =>
        value === undefined ? [] : [[key, normalizeFormDataForValidation(value)]],
      ),
    );
  }
  return data;
}

/** Returns `schema` carrying the `$id` the engine is handed it under: the `$id` less any fragment, as
 * `rootSchemaIdOf()` registers a root, so a schema is compared and built as the root it may be, the root as it is handed
 * included. A schema whose `$id` is only a fragment, which names a place in the resource around it, is handed as it is.
 *
 * @param schema - The schema the engine is handed
 * @returns - The schema with its `$id` as registered
 */
function asRegistered(schema: object): object {
  const id: unknown = Reflect.get(schema, ID_KEY);
  if (typeof id !== 'string') {
    return schema;
  }
  const [document] = id.split('#', 1);
  return document === '' || document === id ? schema : { ...schema, [ID_KEY]: document };
}

/** `ValidatorType` implementation backed by `@cfworker/json-schema`. */
export default class CFWorkerValidator<
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> implements ValidatorType<S, F> {
  /** The resolved options used to configure this validator.
   *
   * @private
   */
  readonly options: CustomValidatorOptionsType;

  /** Per-schema-id cache of constructed `@cfworker/json-schema` validators, those of the root registered last. AJV
   * uses a single instance with a schema registry; cfworker is schema-bound, so this
   * class maintains the registry itself.
   *
   * @private
   */
  private validators = new Map<string, CachedValidator>();

  /** The roots registered last, most recent first, at most two, each with the validators built beside it: `Form`'s
   * sanitize alternates between the old and new root field by field, and each would otherwise drop what the other
   * built. `schema` is the reference each was seen as last, which skips the deep-equality check when it comes back,
   * so a root mutated in place keeps the validators built beside it.
   *
   * @private
   */
  private roots: { schema: S; withId: object; validators: Map<string, CachedValidator> }[] = [];

  /** The root schema registered under its `$id`, or `ROOT_SCHEMA_PREFIX` without one, used to resolve prefixed `$ref`
   * values.
   *
   * @private
   */
  private get cachedRootSchema(): object | undefined {
    return this.roots[0]?.withId;
  }

  /** Constructs a `CFWorkerValidator` instance using the provided options.
   *
   * @param [options={}] - The options used to configure the cfworker validator
   */
  constructor(options: CustomValidatorOptionsType = {}) {
    this.options = { draft: '2020-12', shortCircuit: false, ...options };
  }

  /** Clears all cached schema-bound validators and root-schema state. */
  reset(): void {
    this.validators = new Map();
    this.roots = [];
  }

  /** Returns a cached schema-bound validator or builds and caches a new one. The root is bound beside the schema unless
   * the schema is registered under the root's own `$id`, which makes it the document the root is: the engine takes one
   * schema per URI, and the schema's `$ref`s into that document resolve against the schema itself.
   *
   * @param id - The cache key for the schema
   * @param handed - The schema to bind to the validator, bound with its `$id` as `asRegistered()` gives it
   * @returns - The cached or newly constructed validator
   */
  private getOrBuild(id: string, handed: object): Validator {
    const schema = asRegistered(handed);
    const rootId: unknown = this.cachedRootSchema && Reflect.get(this.cachedRootSchema, ID_KEY);
    const rootSchema = Reflect.get(schema, ID_KEY) === rootId ? undefined : this.cachedRootSchema;
    const cached = this.validators.get(id);
    if (
      cached &&
      deepEquals(cached.schema, schema) &&
      ((cached.rootSchema === undefined && rootSchema === undefined) || deepEquals(cached.rootSchema, rootSchema))
    ) {
      return cached.validator;
    }

    const validator = createCfworkerInstance(schema, this.options, rootSchema);
    this.validators.set(id, { validator, schema, rootSchema });
    return validator;
  }

  /** Runs validation without applying RJSF error transformation or custom validation.
   *
   * @param schema - The schema against which to validate the form data
   * @param [formData] - The form data to validate
   * @returns - The raw cfworker errors and any engine exception
   */
  rawValidation(schema: S, formData?: unknown): RawValidationResult<CFWorkerValidationError> {
    let validationError: Error | undefined;
    let errors: OutputUnit[] | undefined;
    try {
      const id = schemaKey(schema);
      const validator = this.getOrBuild(id, schema);
      const result = validator.validate(normalizeFormDataForValidation(formData));
      errors = result.valid ? undefined : result.errors;
    } catch (error) {
      validationError = error as Error;
    }
    return { errors, validationError };
  }

  /** Validates form data and applies RJSF error transformation and custom validation.
   *
   * @param formData - The form data to validate
   * @param schema - The schema against which to validate the form data
   * @param [customValidate] - A function that adds application-specific validation errors
   * @param [transformErrors] - A function that transforms errors before custom validation
   * @param [uiSchema] - The uiSchema passed to error transformation and custom validation
   * @param [getCustomValidateFormData] - Returns the `formData` to hand `customValidate`, with the form's
   *        defaults applied; left out, they are computed here with the default `allOf` merge
   * @param [getFieldTitle] - Returns the title the form labels the field at a data path with, which `Form`
   *        supplies; left out, the titles are read here, see `createFieldTitleLookup()`
   * @returns - The processed validation errors and error schema
   */
  validateFormData<T = unknown>(
    formData: T | undefined,
    schema: S,
    customValidate?: CustomValidator<T, S, F>,
    transformErrors?: ErrorTransformer<T, S, F>,
    uiSchema?: UiSchema<T, S, F>,
    getCustomValidateFormData?: () => T,
    getFieldTitle?: (path: string[]) => string | undefined,
  ): ValidationData<T> {
    const rawErrors = this.rawValidation(schema, formData);
    return processRawValidationErrors(
      { validator: this },
      rawErrors,
      formData,
      schema,
      customValidate,
      transformErrors,
      uiSchema,
      this.options.suppressDuplicateFiltering,
      getCustomValidateFormData,
      getFieldTitle,
    );
  }

  /** Registers a root schema when it changes so prefixed `$ref` values can be resolved.
   *
   * @param rootSchema - The root schema used to provide `$ref` resolutions
   */
  handleSchemaUpdate(rootSchema: S): void {
    const [current] = this.roots;
    if (current?.schema === rootSchema) {
      return;
    }
    const seen = this.roots.find((root) => root.schema === rootSchema);
    if (seen !== undefined) {
      this.useRoot(seen);
      return;
    }
    // Registered under its own `$id`, a root is what both its own `$ref`s, which resolve against that `$id`, and the
    // local `$ref`s `withRootIdRefPrefix()` prefixes with it resolve into
    const rootSchemaId = rootSchemaIdOf(rootSchema);
    const rootWithId =
      rootSchema[ID_KEY] === rootSchemaId
        ? (rootSchema as object)
        : { ...(rootSchema as object), [ID_KEY]: rootSchemaId };
    const equal = this.roots.find((root) => deepEquals(root.withId, rootWithId));
    if (equal !== undefined) {
      equal.schema = rootSchema;
      this.useRoot(equal);
      return;
    }
    // Every validator resolves its `$ref`s against the root it was bound beside, so a schema such as
    // `{ $ref: '#/definitions/x' }`, which means something else under every root, is built again for this one. The
    // first root keeps those `rawValidation()` built before it, which `getOrBuild()` rebuilds where the root changes them
    this.useRoot({
      schema: rootSchema,
      withId: rootWithId,
      validators: this.roots.length === 0 ? this.validators : new Map(),
    });
    this.getOrBuild(rootSchemaId, rootWithId);
  }

  /** Makes `root` the one validators are bound beside, dropping the least recently used beyond two
   *
   * @param root - The root to use
   */
  private useRoot(root: (typeof this.roots)[number]) {
    const [current, previous] = this.roots;
    if (root === previous) {
      this.roots.reverse();
    } else if (root !== current) {
      this.roots = current === undefined ? [root] : [root, current];
    }
    this.validators = root.validators;
  }

  /** Validates data against a schema, returning false if the schema is invalid.
   *
   * @param schema - The schema against which to validate the form data
   * @param formData - The form data to validate
   * @param rootSchema - The root schema used to provide `$ref` resolutions
   * @returns - Whether the form data is valid
   */
  isValid(schema: S, formData: unknown, rootSchema: S): boolean {
    // Declared outside the try so the catch block can say which schema the error is about
    let id: string | undefined;
    try {
      this.handleSchemaUpdate(rootSchema);
      const schemaWithIdRefPrefix = withRootIdRefPrefix<S>(schema, rootSchema);
      id = schemaKey(schemaWithIdRefPrefix);
      const validator = this.getOrBuild(id, schemaWithIdRefPrefix);
      return validator.validate(normalizeFormDataForValidation(formData)).valid;
    } catch (error) {
      // The schema is named so two schemas that fail with the same error text aren't deduped into one warning. Which of
      // the schema and the form data is at fault is deliberately not claimed: the `Validator` constructor only
      // dereferences, leaving `$ref` resolution and keyword checks to `validate()`, so a schema defect such as a
      // dangling `$ref` or an unparseable `pattern` throws from there and would be reported as a problem with the data
      const named = id === undefined ? '' : ` "${id}"`;
      logOnce(`Error encountered validating schema${named}:`, { error });
      return false;
    }
  }
}
