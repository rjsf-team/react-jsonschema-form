/**
 * A dependency's `oneOf` option is matched on its declaration of the dependency's property, which reads only that
 * property's value, so the check is reused for a value it has seen. Under Ajv's `$data` option a declaration can read
 * another key of the data too, and then the check has to be made again for each row.
 */

import { createSchemaUtils } from '@rjsf/utils';
import type { RJSFSchema } from '@rjsf/utils';

import { customizeValidator } from '../src/index.ts';

describe('a dependency oneOf option whose declaration of the property reads another key through $data', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: { kind: { type: 'string' }, a: { type: 'string' } },
    dependencies: {
      kind: {
        oneOf: [
          { properties: { kind: { const: { $data: '1/a' } }, same: { type: 'string' } } },
          { properties: { kind: { not: { const: { $data: '1/a' } } }, other: { type: 'string' } } },
        ],
      },
    },
  };

  it('is picked by that other key where the property holds the same value', () => {
    const validator = customizeValidator({ ajvOptionsOverrides: { $data: true } });
    const keysOf = (data: object) =>
      Object.keys(createSchemaUtils({ validator }, schema).retrieveSchema(schema, data).properties ?? {});

    expect(keysOf({ kind: 'x', a: 'x' })).toContain('same');
    const other = keysOf({ kind: 'x', a: 'y' });
    expect(other).toContain('other');
    expect(other).not.toContain('same');
  });
});
