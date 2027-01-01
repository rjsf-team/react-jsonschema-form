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
import type { ValidationError } from 'ata-validator';

import type { SuppressDuplicateFilteringType } from './types.ts';

/** Filters duplicate errors from `anyOf`/`oneOf` schema paths according to
 * the `suppressDuplicateFiltering` flag. Mirrors the `@rjsf/validator-ajv8`
 * implementation: under any non-`'all'` setting, duplicate messages that
 * share a common prefix before the `/anyOf/` or `/oneOf/` segment are
 * collapsed into a single entry.
 */
export function filterDuplicateErrors(
  errorList: RJSFValidationError[],
  suppressDuplicateFiltering: SuppressDuplicateFilteringType = 'none',
): RJSFValidationError[] {
  if (suppressDuplicateFiltering === 'all') {
    return errorList;
  }
  return errorList.reduce<RJSFValidationError[]>((acc: RJSFValidationError[], err: RJSFValidationError) => {
    const { message, schemaPath } = err;
    const anyOfIndex = suppressDuplicateFiltering !== 'anyOf' ? schemaPath?.indexOf(`/${ANY_OF_KEY}/`) : undefined;
    const oneOfIndex = suppressDuplicateFiltering !== 'oneOf' ? schemaPath?.indexOf(`/${ONE_OF_KEY}/`) : undefined;
    let schemaPrefix: string | undefined;
    if (anyOfIndex && anyOfIndex >= 0) {
      schemaPrefix = schemaPath?.substring(0, anyOfIndex);
    } else if (oneOfIndex && oneOfIndex >= 0) {
      schemaPrefix = schemaPath?.substring(0, oneOfIndex);
    }
    const dup = schemaPrefix
      ? acc.find((e: RJSFValidationError) => e.message === message && e.schemaPath?.startsWith(`${schemaPrefix}/`))
      : undefined;
    if (!dup) {
      acc.push(err);
    }
    return acc;
  }, []);
}

/** Returns the key a token of ata's `instancePath` or `schemaPath` names. ata writes it as a JSON Pointer token
 * (`a/b` as `a~1b`) but, unlike Ajv, doesn't percent-encode it
 *
 * @param token - The token of the path
 * @returns - The key it names
 */
function unescapePointerToken(token: string): string {
  return token.replaceAll('~1', '/').replaceAll('~0', '~');
}

/** Transforms ata-validator errors into the RJSF-internal `RJSFValidationError` shape. ata's error objects already use
 * the same field names AJV does (`instancePath`, `keyword`, `params`, `schemaPath`, `message`), and each error is named
 * by the title the form labels its field with (see `createFieldTitleLookup()`).
 *
 * @param errors - The ata errors to convert
 * @param [titleOf] - Returns the title of the field at a data path in the form the data was validated in, see
 *        `createFieldTitleLookup()`; errors are left untitled without it
 * @param [suppressDuplicateFiltering] - Controls which duplicate filtering is suppressed
 * @returns - The converted RJSF validation errors
 */
export function transformRJSFValidationErrors(
  errors: ValidationError[] = [],
  titleOf?: (path: string[]) => string | undefined,
  suppressDuplicateFiltering?: SuppressDuplicateFilteringType,
): RJSFValidationError[] {
  const errorList = errors.map((e: ValidationError) => {
    const { instancePath, keyword, params, schemaPath } = e;
    // oxlint-disable-next-line typescript/no-useless-default-assignment -- ata's types say `message` is always set, but it can be missing at runtime
    let { message = '' } = e;
    const path = instancePath.split('/').slice(1).map(unescapePointerToken);
    let property = pathToProperty(path);
    let stack = `${property} ${message}`.trim();
    let uiTitle = '';

    const rawPropertyNames = [
      ...(typeof params?.deps === 'string' ? params.deps.split(', ') : []),
      params?.missingProperty,
      params?.property,
    ].filter((item): item is string => typeof item === 'string');

    if (rawPropertyNames.length > 0) {
      const applied = titleOf
        ? applyValidatorErrorTitles({ titleOf, message, names: rawPropertyNames, quote: "'", property })
        : { message, titles: new Map<string, string>() };
      message = applied.message;
      const { titles } = applied;
      // The error is placed on its missing property, so that is the one its `title` names
      uiTitle =
        (typeof params?.missingProperty === 'string'
          ? titles.get(params.missingProperty)
          : [...titles.values()].at(-1)) ?? '';

      stack = message;
    } else {
      const title = titleOf?.(path);
      if (title) {
        stack = `'${title}' ${message}`.trim();
        uiTitle = title;
      }
    }

    const missingProperty = params?.missingProperty;
    if (typeof missingProperty === 'string') {
      const missing = pathToProperty([missingProperty]);
      // A missing property of the root is filed under its bare name, which code matching `property === 'name'`
      // relies on; one that is empty or holds a `.`, `[` or `]` keeps its brackets
      property = property ? `${property}${missing}` : missing.replace(/^\./, '');
    }

    return {
      name: keyword,
      property,
      message,
      params,
      stack,
      schemaPath,
      title: uiTitle,
    };
  });
  return filterDuplicateErrors(errorList, suppressDuplicateFiltering);
}

/** Processes raw ata validation errors into the `ValidationData<T>` shape
 * RJSF consumes. Mirrors the AJV-validator's `processRawValidationErrors`,
 * including the optional `customValidate` and `transformErrors` hooks.
 *
 * @param [titleRootSchema=schema] - The root the engine validated against, which `isValid()` resolves `$ref`s in: the
 *        root the fields of the errors are looked up in, which a precompiled validator holds whatever `schema` it is
 *        handed
 * @param [getFieldTitle] - Returns the title the form labels the field at a data path with, which `Form` supplies so
 *        the titles follow its settings and the option each field shows; left out, they are read here with `context`,
 *        see `createFieldTitleLookup()`
 */
export default function processRawValidationErrors<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  rawErrors: RawValidationResult<ValidationError>,
  formData: T | undefined,
  schema: S,
  customValidate?: CustomValidator<T, S, F>,
  transformErrors?: ErrorTransformer<T, S, F>,
  uiSchema?: UiSchema<T, S, F>,
  suppressDuplicateFiltering?: SuppressDuplicateFilteringType,
  getCustomValidateFormData?: () => T,
  titleRootSchema: S = schema,
  getFieldTitle?: (path: string[]) => string | undefined,
) {
  const { validationError: invalidSchemaError } = rawErrors;
  let errors = transformRJSFValidationErrors(
    rawErrors.errors,
    getFieldTitle ?? createFieldTitleLookup<T, S, F>(context, titleRootSchema, formData, uiSchema),
    suppressDuplicateFiltering,
  );

  if (invalidSchemaError) {
    errors = [...errors, { stack: invalidSchemaError.message }];
  }
  if (typeof transformErrors === 'function') {
    errors = transformErrors(errors, uiSchema);
  }

  let errorSchema = toErrorSchema<T>(errors);

  if (invalidSchemaError) {
    errorSchema = {
      ...errorSchema,
      $schema: {
        __errors: [invalidSchemaError.message],
      },
    };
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
