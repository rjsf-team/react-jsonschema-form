import { createSchemaUtils, JSON_SCHEMA_DRAFT_2020_12 } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';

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

describe('a `$ref` naming a `$dynamicAnchor`', () => {
  // As the schema graph reads it: an anchor under the draft defining it, or a root declaring no `$schema`
  it.each([
    ['2020-12', { $schema: JSON_SCHEMA_DRAFT_2020_12 }],
    ['no `$schema`', {}],
  ])('is resolved by a validator precompiled from a root declaring %s', (_, dialect) => {
    const schema: RJSFSchema = {
      ...dialect,
      type: 'object',
      properties: { a: { $ref: '#node' } },
      $defs: { node: { $dynamicAnchor: 'node', type: 'string' } },
    };
    const validator = createPrecompiledValidator(loadModule(compileSchemaValidatorsCode(schema)), schema);
    const schemaUtils = createSchemaUtils({ validator }, schema);
    expect(validator.validateFormData({ a: 5 }, schemaUtils.getRootSchema()).errors.map(({ stack }) => stack)).toEqual([
      '.a must be string',
    ]);
  });
});
