import type { RJSFSchema, StrictRJSFSchema } from '@rjsf/utils';
import { JSON_SCHEMA_DRAFT_2019_09, JSON_SCHEMA_DRAFT_2020_12 } from '@rjsf/utils';
import type { ErrorObject } from 'ajv';
import { Ajv } from 'ajv';
import ajvI18n from 'ajv-i18n';
import { Ajv2020 } from 'ajv/dist/2020.js';
import metaSchemaDraft6 from 'ajv/lib/refs/json-schema-draft-06.json' with { type: 'json' };

import validator2019, { customizeValidator as customizeValidator2019 } from '../src/2019/index.ts';
import type { AJV8Validator as AJV8ValidatorType, CustomValidatorOptionsType } from '../src/2020/index.ts';
import validator2020, { customizeValidator as customizeValidator2020 } from '../src/2020/index.ts';
import { compileSchemaValidatorsCode } from '../src/compileSchemaValidators.ts';
import validator, { AJV8Validator, customizeValidator } from '../src/index.ts';
import { expectWarn } from './harness/testData.ts';

const DRAFT_04 = 'http://json-schema.org/draft-04/schema#';
const DRAFT_06 = 'http://json-schema.org/draft-06/schema#';
const DRAFT_07 = 'http://json-schema.org/draft-07/schema#';

const ROOT_ENTRY = '@rjsf/validator-ajv8';
const ENTRY_2019 = '@rjsf/validator-ajv8/2019';
const ENTRY_2020 = '@rjsf/validator-ajv8/2020';

/** The start of the message for a schema declaring `$schema` */
const unsupported = ($schema: string) => `This validator does not support the schema's "$schema", "${$schema}".`;

/** What the message says to do about a `$schema` no entry point has a validator for */
const ADD_META_SCHEMA = 'Pass its meta-schema in the "additionalMetaSchemas" option.';

/** The `stack` of each error validating `formData` against `schema` gives */
function stacks(validating: AJV8Validator, schema: RJSFSchema, formData: unknown): string[] {
  return validating.validateFormData(formData, schema).errors.map(({ stack }) => stack);
}

const tuple: RJSFSchema = {
  type: 'array',
  prefixItems: [{ type: 'string' }, { type: 'number' }],
  items: { type: 'boolean' },
};
const dependentRequired: RJSFSchema = {
  type: 'object',
  properties: { a: { type: 'string' }, b: { type: 'string' } },
  dependentRequired: { a: ['b'] },
};
const unevaluatedProperties: RJSFSchema = {
  type: 'object',
  allOf: [{ properties: { a: { type: 'string' } } }],
  unevaluatedProperties: false,
};
const recursive: RJSFSchema = {
  $recursiveAnchor: true,
  type: 'object',
  properties: { name: { type: 'string' }, child: { $recursiveRef: '#' } },
};
const draft07Tuple: RJSFSchema = { type: 'array', items: [{ type: 'string' }], additionalItems: false };

describe('@rjsf/validator-ajv8/2019', () => {
  it('exports a ready validator', () => {
    expect(validator2019).toBeInstanceOf(AJV8Validator);
  });
  it.each([JSON_SCHEMA_DRAFT_2019_09, `${JSON_SCHEMA_DRAFT_2019_09}#`])(
    'validates a schema declaring %s',
    ($schema) => {
      expect(stacks(validator2019, { $schema, ...dependentRequired }, { a: 'x', b: 'y' })).toEqual([]);
      expect(stacks(validator2019, { $schema, ...dependentRequired }, { a: 'x' })).toEqual([
        'must have property b when property a is present',
      ]);
    },
  );
  it('validates the keywords of 2019-09 in a schema that declares no draft', () => {
    expect(stacks(validator2019, dependentRequired, { a: 'x' })).toEqual([
      'must have property b when property a is present',
    ]);
    expect(stacks(validator2019, unevaluatedProperties, { a: 'x', z: 1 })).toEqual([
      'must NOT have unevaluated properties',
    ]);
    expect(stacks(validator2019, recursive, { child: { name: 'x' } })).toEqual([]);
    expect(stacks(validator2019, recursive, { child: { name: 1 } })).toEqual(['.child.name must be string']);
  });
  it('reads a tuple as 2019-09 writes it, not as 2020-12 does', () => {
    expect(stacks(validator2019, draft07Tuple, ['a'])).toEqual([]);
    expect(stacks(validator2019, draft07Tuple, ['a', 'b'])).toEqual(['must NOT have more than 1 items']);
    expect(stacks(validator2019, tuple, [true, false])).toEqual([]);
  });
});

describe('@rjsf/validator-ajv8/2020', () => {
  it('exports a ready validator', () => {
    expect(validator2020).toBeInstanceOf(AJV8Validator);
  });
  it.each([JSON_SCHEMA_DRAFT_2020_12, `${JSON_SCHEMA_DRAFT_2020_12}#`])(
    'validates a schema declaring %s',
    ($schema) => {
      expect(stacks(validator2020, { $schema, ...tuple }, ['a', 1, true])).toEqual([]);
      expect(stacks(validator2020, { $schema, ...tuple }, ['a', 1, 'c'])).toEqual(['.2 must be boolean']);
    },
  );
  it('validates the keywords of 2020-12 in a schema that declares no draft', () => {
    expect(stacks(validator2020, tuple, [1, 'a'])).toEqual(['.0 must be string', '.1 must be number']);
    expect(stacks(validator2020, dependentRequired, { a: 'x' })).toEqual([
      'must have property b when property a is present',
    ]);
    expect(stacks(validator2020, unevaluatedProperties, { a: 'x', z: 1 })).toEqual([
      'must NOT have unevaluated properties',
    ]);
  });
});

describe.each([
  ['@rjsf/validator-ajv8/2019', customizeValidator2019, dependentRequired, { a: 'x' }],
  ['@rjsf/validator-ajv8/2020', customizeValidator2020, tuple, [true, false]],
] as const)('customizeValidator() of %s', (_, customize, ownSchema, invalidData) => {
  it('builds a validator for its draft', () => {
    expect(stacks(customize(), ownSchema, invalidData)).not.toEqual([]);
    expect(stacks(customizeValidator(), ownSchema, invalidData)).toEqual([]);
  });
  it('builds one for its draft when `AjvClass` is given as `undefined`', () => {
    expect(stacks(customize({ AjvClass: undefined }), ownSchema, invalidData)).not.toEqual([]);
  });
  it('keeps the other options and the localizer', () => {
    const schema: RJSFSchema = {
      $schema: DRAFT_06,
      type: 'object',
      properties: { phone: { type: 'string', format: 'phone-us' }, zip: { type: 'number' } },
    };
    const options: CustomValidatorOptionsType = {
      additionalMetaSchemas: [metaSchemaDraft6],
      customFormats: { 'phone-us': /^\d{3}-\d{4}$/ },
      ajvOptionsOverrides: { allErrors: false },
    };
    const localizer = vi.fn((errors?: null | ErrorObject[]) => ajvI18n.es(errors));
    const custom: AJV8ValidatorType = customize(options, localizer);

    expect(stacks(custom, schema, { phone: '555-1234', zip: 1 })).toEqual([]);
    // One error rather than two, since `allErrors` is off
    expect(stacks(custom, schema, { phone: 'x', zip: 'y' })).toEqual([
      '.phone debe coincidir con el formato "phone-us"',
    ]);
    expect(stacks(custom, ownSchema, invalidData)).not.toEqual([]);
  });
  it('lets an explicit `AjvClass` win', () => {
    const custom = customize({ AjvClass: Ajv });

    expect(stacks(custom, { $schema: DRAFT_07, ...draft07Tuple }, ['a'])).toEqual([]);
    expect(stacks(custom, ownSchema, invalidData)).toEqual([]);
  });
});

describe('a schema declaring a draft the validator does not support', () => {
  it.each([
    ['the root entry', JSON_SCHEMA_DRAFT_2020_12, validator, ENTRY_2020],
    ['the root entry', `${JSON_SCHEMA_DRAFT_2020_12}#`, validator, ENTRY_2020],
    ['the root entry', JSON_SCHEMA_DRAFT_2019_09, validator, ENTRY_2019],
    ['the root entry', `${JSON_SCHEMA_DRAFT_2019_09}#`, validator, ENTRY_2019],
    ['the 2019 entry', DRAFT_07, validator2019, ROOT_ENTRY],
    ['the 2019 entry', JSON_SCHEMA_DRAFT_2020_12, validator2019, ENTRY_2020],
    ['the 2020 entry', DRAFT_07, validator2020, ROOT_ENTRY],
    ['the 2020 entry', 'http://json-schema.org/draft-07/schema', validator2020, ROOT_ENTRY],
    ['the 2020 entry', JSON_SCHEMA_DRAFT_2019_09, validator2020, ENTRY_2019],
  ])('%s names the validator to import for %s', (_, $schema, validating, entry) => {
    const schema: RJSFSchema = { $schema, type: 'object', properties: { a: { type: 'string' } } };
    const message = `${unsupported($schema)} Import the validator from "${entry}" instead.`;

    const { errors, errorSchema } = validating.validateFormData({ a: 1 }, schema);

    expect(errors).toEqual([{ stack: message }]);
    expect(errorSchema).toEqual({ $schema: { __errors: [message] } });
    // Reported on every validation, not only the first
    expect(stacks(validating, schema, { a: 'a' })).toEqual([message]);
  });
  it.each([
    ['the root entry', DRAFT_06, validator],
    ['the root entry', DRAFT_04, validator],
    ['the 2020 entry', DRAFT_06, validator2020],
    ['the root entry', 'https://example.com/meta.json', validator],
  ])('%s asks for the meta-schema of %s, which no entry point has a validator for', (_, $schema, validating) => {
    const schema: RJSFSchema = { $schema, type: 'object', properties: { a: { type: 'string' } } };

    expect(stacks(validating, schema, { a: 1 })).toEqual([`${unsupported($schema)} ${ADD_META_SCHEMA}`]);
  });
  it("keeps Ajv's error as the cause in rawValidation()", () => {
    const { errors, validationError } = validator.rawValidation({ $schema: JSON_SCHEMA_DRAFT_2020_12 }, 1);

    expect(errors).toBeUndefined();
    expect(validationError).toEqual(
      new Error(
        'This validator does not support the schema\'s "$schema", "https://json-schema.org/draft/2020-12/schema". Import the validator from "@rjsf/validator-ajv8/2020" instead.',
      ),
    );
    expect(validationError?.cause).toEqual(
      new Error('no schema with key or ref "https://json-schema.org/draft/2020-12/schema"'),
    );
  });
  it('warns once when isValid() is handed a root declaring it, and still resolves a $ref into it', () => {
    const custom = customizeValidator();
    const rootSchema: RJSFSchema = { $schema: JSON_SCHEMA_DRAFT_2020_12, $defs: { text: { type: 'string' } } };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(custom.isValid({ $ref: '#/$defs/text' }, 'a', rootSchema)).toBe(true);
      expect(custom.isValid({ $ref: '#/$defs/text' }, 1, rootSchema)).toBe(false);
      expect(custom.isValid({ type: 'number' }, 1, { ...rootSchema })).toBe(true);
      expect(warn.mock.calls).toEqual([
        [`${unsupported(JSON_SCHEMA_DRAFT_2020_12)} Import the validator from "${ENTRY_2020}" instead.`],
      ]);
    } finally {
      warn.mockRestore();
    }
  });
  it('names the validator to import when isValid() is handed a schema declaring it', () => {
    const custom = customizeValidator2020();
    const schema: RJSFSchema = { $schema: DRAFT_07, type: 'string' };

    expectWarn(
      () => expect(custom.isValid(schema, 'a', {})).toBe(false),
      expect.stringContaining('Error encountered compiling schema'),
      new Error(`${unsupported(DRAFT_07)} Import the validator from "${ROOT_ENTRY}" instead.`),
    );
  });
  it.each([
    ['the default Ajv class', JSON_SCHEMA_DRAFT_2020_12, {}, 'ajv/dist/2020'],
    ['the default Ajv class', JSON_SCHEMA_DRAFT_2019_09, {}, 'ajv/dist/2019'],
    ['the 2020-12 Ajv class', DRAFT_07, { AjvClass: Ajv2020 }, 'ajv'],
  ])('compileSchemaValidatorsCode() with %s names the Ajv class to pass for %s', (_, $schema, options, module) => {
    expect(() => compileSchemaValidatorsCode({ $schema, type: 'string' }, options)).toThrow(
      new Error(`${unsupported($schema)} Pass the Ajv class of "${module}" as the "AjvClass" option.`),
    );
  });
  it('compileSchemaValidatorsCode() asks for the meta-schema of a draft no entry point has a validator for', () => {
    expect(() => compileSchemaValidatorsCode({ $schema: DRAFT_06, type: 'string' })).toThrow(
      new Error(`${unsupported(DRAFT_06)} ${ADD_META_SCHEMA}`),
    );
  });
});

describe('errors that are not about the draft', () => {
  it('reports a schema its own draft rejects as Ajv does', () => {
    const invalid: RJSFSchema = { $schema: DRAFT_07, type: 'object', anyOf: [] };

    expect(stacks(validator, invalid, {})).toEqual(['schema is invalid: data/anyOf must NOT have fewer than 1 items']);
    expect(() => compileSchemaValidatorsCode(invalid)).toThrow(
      new Error('schema is invalid: data/anyOf must NOT have fewer than 1 items'),
    );
  });
  it('does not guess the draft of a schema that declares none', () => {
    const [stack] = stacks(validator2020, draft07Tuple, ['a']);

    expect(stack).toMatch(/^schema is invalid: data\/items must be object,boolean/);
  });
  it('leaves what a keyword throws as it is', () => {
    const thrown = 'not an Error';
    const throwing = customizeValidator<StrictRJSFSchema & { throws?: boolean }>({
      extenderFn: (ajv) =>
        ajv.addKeyword({
          keyword: 'throws',
          validate: () => {
            // oxlint-disable-next-line typescript/only-throw-error -- a keyword is free to throw anything
            throw thrown;
          },
        }),
    });

    expect(throwing.rawValidation({ $schema: DRAFT_07, throws: true }, 1).validationError).toBe(thrown);
  });
});

describe('the root entry', () => {
  it.each([
    ['declaring draft-07', { $schema: DRAFT_07 }],
    ['declaring draft-07 without the empty fragment', { $schema: 'http://json-schema.org/draft-07/schema' }],
    ['declaring no draft', {}],
  ])('validates a schema %s as before', (_, declared) => {
    const schema: RJSFSchema = { ...declared, ...draft07Tuple };

    expect(stacks(validator, schema, ['a'])).toEqual([]);
    expect(stacks(validator, schema, ['a', 'b'])).toEqual(['must NOT have more than 1 items']);
  });
  it('ignores the keywords of later drafts in a schema that declares no draft', () => {
    expect(stacks(validator, dependentRequired, { a: 'x' })).toEqual([]);
    expect(stacks(validator, unevaluatedProperties, { a: 'x', z: 1 })).toEqual([]);
    expect(stacks(validator, tuple, [true, false])).toEqual([]);
  });
  it.each([
    ['under its $id', { $id: 'https://example.com/later.json' }],
    ['without an $id', {}],
  ])('still validates a root declaring a later draft once isValid() holds it %s, with a warning', (_, idProps) => {
    const custom = customizeValidator();
    const rootSchema: RJSFSchema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      ...idProps,
      type: 'object',
      properties: { a: { type: 'string' } },
    };

    expectWarn(
      () => custom.isValid({ type: 'string' }, 'a', rootSchema),
      `${unsupported(JSON_SCHEMA_DRAFT_2020_12)} Import the validator from "${ENTRY_2020}" instead.`,
    );
    expect(stacks(custom, rootSchema, { a: 1 })).toEqual(['.a must be string']);
  });
});
