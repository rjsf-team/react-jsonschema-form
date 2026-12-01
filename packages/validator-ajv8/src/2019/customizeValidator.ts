import type { FormContextType, RJSFSchema, StrictRJSFSchema } from '@rjsf/utils';
import { Ajv2019 } from 'ajv/dist/2019.js';

import type { CustomValidatorOptionsType, Localizer } from '../types.ts';
import AJV8Validator from '../validator.ts';

/** Creates and returns a customized implementation of the `ValidatorType` for JSON Schema draft 2019-09, as the
 * `customizeValidator()` of the package root does for draft-07: the `AjvClass` option defaults to Ajv's `Ajv2019`.
 *
 * @param [options={}] - The `CustomValidatorOptionsType` options that are used to create the `ValidatorType` instance
 * @param [localizer] - If provided, is used to localize a list of Ajv `ErrorObject`s
 * @returns - The custom validator implementation resulting from the set of parameters provided
 */
export default function customizeValidator<
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(options: CustomValidatorOptionsType = {}, localizer?: Localizer) {
  return new AJV8Validator<S, F>(options, localizer, Ajv2019);
}
