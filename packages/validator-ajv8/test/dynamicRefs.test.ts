import { Ajv2020 } from 'ajv/dist/2020.js';

import dynamicRefTests from '../../utils/test/testUtils/dynamicRefTests.ts';
import { compileSchemaValidatorsCode } from '../src/compileSchemaValidatorsCode.ts';
import { createPrecompiledValidator, customizeValidator } from '../src/index.ts';
import { evalValidatorCode } from './harness/compileSuperSchema.ts';

dynamicRefTests(
  [
    ['a validator compiling it', () => customizeValidator({ AjvClass: Ajv2020 })],
    [
      'a validator precompiled from it',
      (schema) =>
        createPrecompiledValidator(
          evalValidatorCode(compileSchemaValidatorsCode(schema, { AjvClass: Ajv2020 })),
          schema,
        ),
    ],
  ],
  [
    '.a.child must be string',
    ".a.child.extra must have required property 'extra'",
    '.a.child must match a schema in anyOf',
  ],
);
