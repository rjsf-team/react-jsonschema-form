import type { CustomValidator, ErrorTransformer, RJSFSchema, UiSchema, ValidationData } from '@rjsf/utils';

import type { TestValidatorType } from '../../../utils/test/schema/index.ts';
import { customizeValidator } from '../../src/index.ts';
import type { CustomValidatorOptionsType } from '../../src/index.ts';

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
    setReturnValues() {
      /* The real validator does not use injected return values. */
    },
    reset() {
      validator.reset?.();
    },
  };
}
