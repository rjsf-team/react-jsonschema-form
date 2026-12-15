import dynamicRefTests from '../../utils/test/testUtils/dynamicRefTests.ts';
import { compileSchemaValidatorsCode } from '../src/compileSchemaValidators.ts';
import { createPrecompiledValidator, customizeValidator } from '../src/index.ts';
import loadModule from './harness/loadModule.ts';

dynamicRefTests(
  [
    ['a validator compiling it', () => customizeValidator()],
    [
      'a validator precompiled from it',
      (schema) => createPrecompiledValidator(loadModule(compileSchemaValidatorsCode(schema)), schema),
    ],
  ],
  ['.a.child value matched 0 of 2 anyOf variants'],
);
