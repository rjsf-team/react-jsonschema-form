import type { CustomValidator, ErrorTransformer, RJSFSchema, UiSchema, ValidationData } from '@rjsf/utils';

import type { TestValidatorType } from '../../../utils/test/schema/index.ts';
import { customizeValidator } from '../../src/index.ts';
import type { CustomValidatorOptionsType } from '../../src/index.ts';

/** In this environment, a test validator merely creates an internal `AJV8` validator with the custom `options` and
 * then forwards all calls into it. It is provided to mirror the test validator in the `utils` directory, except that
 * the `setReturnValues()` function does nothing.
 *
 * @param options
 */
export default function getTestValidator(options: CustomValidatorOptionsType): TestValidatorType {
  const validator = customizeValidator(options);
  return {
    validateFormData<T = unknown>(
      formData: T | undefined,
      schema: RJSFSchema,
      customValidate?: CustomValidator<T>,
      transformErrors?: ErrorTransformer<T>,
      uiSchema?: UiSchema<T>,
      getCustomValidateFormData?: () => T,
      getFieldTitle?: (path: string[]) => string | undefined,
    ): ValidationData<T> {
      return validator.validateFormData(
        formData,
        schema,
        customValidate,
        transformErrors,
        uiSchema,
        getCustomValidateFormData,
        getFieldTitle,
      );
    },
    isValid(schema: RJSFSchema, formData: unknown, rootSchema: RJSFSchema): boolean {
      return validator.isValid(schema, formData, rootSchema);
    },
    rawValidation(schema: RJSFSchema, formData?: unknown) {
      return validator.rawValidation(schema, formData);
    },
    // This is intentionally a no-op as we are using the real validator here
    setReturnValues() {
      /* empty */
    },
    reset() {
      validator.reset?.();
    },
  };
}
