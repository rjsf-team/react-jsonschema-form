import {
  ANY_OF_KEY,
  applyValidatorErrorTitles,
  createFieldTitleLookup,
  createErrorHandler,
  getDefaultFormState,
  ONE_OF_KEY,
  pathToProperty,
  toErrorSchema,
  unwrapErrorHandler,
  validationDataMerge,
} from '@rjsf/utils';
import type {
  CustomValidator,
  ErrorTransformer,
  FormContextType,
  RawValidationResult,
  RJSFSchema,
  RJSFValidationError,
  SchemaContext,
  StrictRJSFSchema,
  UiSchema,
} from '@rjsf/utils';

import type { CFWorkerValidationError, SuppressDuplicateFilteringType } from './types.ts';

/** Returns the key a token of a pointer the engine reports names. The engine writes each key as a JSON Pointer token in
 * a URI fragment (`a/b` as `a~1b`, `a#b` as `a%23b`), where the form keys its data and uiSchema plainly
 *
 * @param token - The token of the instance or keyword location
 * @returns - The key it names
 */
function decodePointerToken(token: string): string {
  return decodeURIComponent(token).replaceAll('~1', '/').replaceAll('~0', '~');
}

/** Converts a cfworker instance location into the keys of the data path it names
 *
 * @param instanceLocation - The instance location emitted by `@cfworker/json-schema`
 * @returns - The keys of the data path, none for the root
 */
function instanceLocationToPath(instanceLocation: string): string[] {
  if (!instanceLocation || instanceLocation === '#') {
    return [];
  }
  return instanceLocation.replace(/^#?\//, '').split('/').map(decodePointerToken);
}

/** Extracts the property names a cfworker `required`, `dependentRequired` or `dependencies` error names.
 *
 * @param error - The cfworker validation error to inspect
 * @returns - The missing property name when the error describes one, and for a dependency the property that is present
 */
function extractPropertyNames(error: CFWorkerValidationError): [missingProperty?: string, presentProperty?: string] {
  if (error.keyword === 'required') {
    return [error.error.match(/^Instance does not have required property "(.*)"\.$/s)?.[1]];
  }
  if (error.keyword === 'dependentRequired' || error.keyword === 'dependencies') {
    const [, presentProperty, missingProperty] =
      error.error.match(/^Instance has "(.*)" but does not have "(.*)"\.$/s) ?? [];
    return [missingProperty, presentProperty];
  }
  return [];
}

/** Filters duplicate errors from `anyOf`/`oneOf` schema paths according to the `suppressDuplicateFiltering` flag.
 *
 * @param errorList - The list of RJSF validation errors to filter
 * @param [suppressDuplicateFiltering='none'] - Controls which duplicate filtering is suppressed
 * @returns - The filtered list of validation errors
 */
export function filterDuplicateErrors(
  errorList: RJSFValidationError[],
  suppressDuplicateFiltering: SuppressDuplicateFilteringType = 'none',
): RJSFValidationError[] {
  if (suppressDuplicateFiltering === 'all') {
    return errorList;
  }
  return errorList.reduce<RJSFValidationError[]>((acc, error) => {
    const { message, schemaPath } = error;
    const anyOfIndex = suppressDuplicateFiltering !== 'anyOf' ? schemaPath?.indexOf(`/${ANY_OF_KEY}/`) : undefined;
    const oneOfIndex = suppressDuplicateFiltering !== 'oneOf' ? schemaPath?.indexOf(`/${ONE_OF_KEY}/`) : undefined;
    let schemaPrefix: string | undefined;
    if (anyOfIndex && anyOfIndex >= 0) {
      schemaPrefix = schemaPath?.substring(0, anyOfIndex);
    } else if (oneOfIndex && oneOfIndex >= 0) {
      schemaPrefix = schemaPath?.substring(0, oneOfIndex);
    }
    const duplicate = schemaPrefix
      ? acc.find((candidate) => candidate.message === message && candidate.schemaPath?.startsWith(`${schemaPrefix}/`))
      : undefined;
    if (!duplicate) {
      acc.push(error);
    }
    return acc;
  }, []);
}

/** Converts `@cfworker/json-schema` output units into RJSF validation errors, each named by the title the form labels
 * its field with (see `createFieldTitleLookup()`).
 *
 * @param errors - The cfworker errors to convert
 * @param [titleOf] - Returns the title of the field at a data path in the form the data was validated in, see
 *        `createFieldTitleLookup()`; errors are left untitled without it
 * @param [suppressDuplicateFiltering] - Controls which duplicate filtering is suppressed
 * @returns - The converted RJSF validation errors
 */
export function transformRJSFValidationErrors(
  errors: CFWorkerValidationError[] = [],
  titleOf?: (path: string[]) => string | undefined,
  suppressDuplicateFiltering?: SuppressDuplicateFilteringType,
): RJSFValidationError[] {
  const errorList = errors.map((error) => {
    const { instanceLocation, keyword, keywordLocation } = error;
    let { error: message } = error;
    message ||= `Validation failed for keyword "${keyword}"`;
    const path = instanceLocationToPath(instanceLocation);
    let property = pathToProperty(path);
    let stack = `${property} ${message}`.trim();
    let uiTitle = '';
    const [missingProperty, presentProperty] = extractPropertyNames(error);

    if (missingProperty !== undefined) {
      const applied = titleOf
        ? applyValidatorErrorTitles({
            titleOf,
            message,
            names: presentProperty === undefined ? [missingProperty] : [missingProperty, presentProperty],
            quote: '"',
            property,
          })
        : { message, titles: new Map<string, string>() };
      message = applied.message;
      uiTitle = applied.titles.get(missingProperty) ?? '';
      const missing = pathToProperty([missingProperty]);
      // A missing property of the root is filed under its bare name, which code matching `property === 'name'`
      // relies on; one that is empty or holds a `.`, `[` or `]` keeps its brackets
      property = property ? `${property}${missing}` : missing.replace(/^\./, '');
      stack = message;
    } else {
      const title = titleOf?.(path);
      if (title) {
        stack = `'${title}' ${message}`.trim();
        uiTitle = title;
      }
    }

    return {
      name: keyword,
      property,
      message,
      params: missingProperty === undefined ? {} : { missingProperty },
      stack,
      schemaPath: keywordLocation,
      title: uiTitle,
    };
  });
  return filterDuplicateErrors(errorList, suppressDuplicateFiltering);
}

/** Processes raw validation errors and applies optional error transforms and custom validation.
 *
 * @param context - The `SchemaContext` of the form, used when computing the defaults handed to `customValidate`
 * @param rawErrors - The raw cfworker errors and any engine exception
 * @param formData - The form data being validated
 * @param schema - The schema against which the form data is validated
 * @param [customValidate] - A function that adds application-specific validation errors
 * @param [transformErrors] - A function that transforms errors before custom validation
 * @param [uiSchema] - The uiSchema passed to error transformation and custom validation
 * @param [suppressDuplicateFiltering] - Controls which duplicate filtering is suppressed
 * @param [getCustomValidateFormData] - Returns the `formData` to hand `customValidate`, with the form's defaults
 *        already applied. `Form` supplies it so those defaults honor its `customMergeAllOf` and
 *        `defaultFormStateBehavior`; without it they are computed here with the default `allOf` merge
 * @param [getFieldTitle] - Returns the title the form labels the field at a data path with, which `Form` supplies so
 *        the titles follow its settings and the option each field shows; left out, they are read here with `context`,
 *        see `createFieldTitleLookup()`
 * @returns - The processed validation errors and error schema
 */
export default function processRawValidationErrors<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  rawErrors: RawValidationResult<CFWorkerValidationError>,
  formData: T | undefined,
  schema: S,
  customValidate?: CustomValidator<T, S, F>,
  transformErrors?: ErrorTransformer<T, S, F>,
  uiSchema?: UiSchema<T, S, F>,
  suppressDuplicateFiltering?: SuppressDuplicateFilteringType,
  getCustomValidateFormData?: () => T,
  getFieldTitle?: (path: string[]) => string | undefined,
) {
  const { validationError } = rawErrors;
  let errors = transformRJSFValidationErrors(
    rawErrors.errors,
    getFieldTitle ?? createFieldTitleLookup<T, S, F>(context, schema, formData, uiSchema),
    suppressDuplicateFiltering,
  );
  if (validationError) {
    errors = [...errors, { stack: validationError.message }];
  }
  if (typeof transformErrors === 'function') {
    errors = transformErrors(errors, uiSchema);
  }

  let errorSchema = toErrorSchema<T>(errors);
  if (validationError) {
    errorSchema = { ...errorSchema, $schema: { __errors: [validationError.message] } };
  }
  if (typeof customValidate !== 'function') {
    return { errors, errorSchema };
  }

  // `uiSchema` is threaded through so `ui:initialValue`/`ui:emptyValue` defaults match what the form itself computed
  // and rendered.
  // Called rather than read, so defaults that come out `undefined` are not mistaken for "not supplied"
  const newFormData = getCustomValidateFormData
    ? getCustomValidateFormData()
    : // The `SchemaUtilsType` method would bundle every schema function into a validator used without a `Form`
      // oxlint-disable-next-line typescript/no-deprecated -- see above
      (getDefaultFormState<T, S, F>(context, {
        schema,
        formData,
        rootSchema: schema,
        includeUndefinedValues: true,
        uiSchema,
      }) as T);
  const errorHandler = customValidate(newFormData, createErrorHandler<T>(newFormData), uiSchema, errorSchema);
  const userErrorSchema = unwrapErrorHandler<T>(errorHandler);
  return validationDataMerge<T>({ errors, errorSchema }, userErrorSchema);
}
