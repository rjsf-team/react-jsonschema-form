import {
  createSchemaUtils,
  ErrorSchemaBuilder,
  ID_KEY,
  ROOT_SCHEMA_PREFIX,
  getValidationTarget,
  noop,
} from '@rjsf/utils';
import type {
  CustomValidator,
  ErrorTransformer,
  FormValidation,
  RJSFSchema,
  RJSFValidationError,
  UiSchema,
} from '@rjsf/utils';
import { Validator } from 'ata-validator';

import errorPropertyTests from '../../utils/test/testUtils/errorPropertyTests.ts';
import nestedResourceTests, {
  handedResourceTests,
  mergedResourceViewTests,
} from '../../utils/test/testUtils/nestedResourceTests.ts';
import pointerValidationTests, {
  absoluteRefValidationTests,
  sharedObjectValidationTests,
} from '../../utils/test/testUtils/pointerValidationTests.ts';
import relativeOptionScoringTests from '../../utils/test/testUtils/relativeOptionScoringTests.ts';
import requiredTitleTests from '../../utils/test/testUtils/requiredTitleTests.ts';
import sharedCopyScoringTests from '../../utils/test/testUtils/sharedCopyScoringTests.ts';
import customizeValidator from '../src/customizeValidator.ts';
// Static import of the package surface so its top-level evaluation
// (`export default customizeValidator()`) is included in coverage.
import * as pkg from '../src/index.ts';
import type { CustomValidatorOptionsType } from '../src/index.ts';

relativeOptionScoringTests(() => customizeValidator());

/** ATAValidator behavior tests. The shared `@rjsf/utils` schema test suite
 * (see `test/utilsTests/schema.test.ts`) exercises the full ValidatorType
 * contract end-to-end against this validator; the cases here cover behavior
 * specific to the ata-backed implementation: option propagation, format
 * customization, error format compatibility, and cache/reset semantics.
 */
describe('ATAValidator', () => {
  describe('isValid()', () => {
    it('returns true for valid data', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: { name: { type: 'string' } },
      };
      expect(v.isValid(schema, { name: 'Alice' }, schema)).toBe(true);
    });

    it('returns false for invalid data', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = { type: 'object', required: ['name'] };
      expect(v.isValid(schema, {}, schema)).toBe(false);
    });

    it('resolves $ref against rootSchema', () => {
      const v = customizeValidator();
      const rootSchema: RJSFSchema = {
        definitions: { name: { type: 'string', minLength: 2 } },
        type: 'object',
        properties: { first: { $ref: '#/definitions/name' } },
      };
      expect(v.isValid(rootSchema, { first: 'Al' }, rootSchema)).toBe(true);
      expect(v.isValid(rootSchema, { first: 'A' }, rootSchema)).toBe(false);
    });

    it('resolves $ref against a rootSchema whose $id is empty, since an empty $id names nothing', () => {
      const v = customizeValidator();
      const rootSchema: RJSFSchema = {
        $id: '',
        definitions: { name: { type: 'string', minLength: 2 } },
        type: 'object',
        properties: { first: { $ref: '#/definitions/name' } },
      };
      // Registered under the empty `$id`, the root would not answer the `__rjsf_rootSchema#/...` ref rewritten here
      expect(v.isValid({ $ref: '#/definitions/name' }, 'Al', rootSchema)).toBe(true);
      expect(v.isValid({ $ref: '#/definitions/name' }, 'A', rootSchema)).toBe(false);
    });

    // ata is permissive on unrecognized `type` strings (treats them as
    // annotation-only) and does not throw at compile time, so the
    // AJV-validator's "malformed schema -> false" assertion does not have a
    // direct counterpart. Schema-shape errors that ata does throw on (e.g.
    // `null` schema, mutually-recursive `$ref` past the depth guard) are
    // covered indirectly by the rawValidation try/catch and the shared
    // `@rjsf/utils` schema test suite.
  });

  describe('rawValidation()', () => {
    it('returns errors in AJV-compatible shape', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: { age: { type: 'number', minimum: 18 } },
        required: ['age'],
      };
      const { errors, validationError } = v.rawValidation(schema, { age: 5 });
      expect(validationError).toBeUndefined();
      expect(errors).toBeDefined();
      const errorList = errors as {
        keyword: string;
        instancePath: string;
        schemaPath: string;
        params: Record<string, unknown>;
        message: string;
      }[];
      const minimumError = errorList.find((e) => e.keyword === 'minimum');
      expect(minimumError).toBeDefined();
      expect(minimumError!.instancePath).toBe('/age');
      expect(minimumError!.schemaPath).toContain('minimum');
      expect(minimumError!.params).toEqual(expect.objectContaining({ limit: 18 }));
    });

    it('returns undefined errors when valid', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = { type: 'string' };
      const { errors, validationError } = v.rawValidation(schema, 'ok');
      expect(errors).toBeUndefined();
      expect(validationError).toBeUndefined();
    });

    it('captures schema-compilation errors instead of throwing', () => {
      const v = customizeValidator();
      // ata throws on `null` as the schema body; this is the closest analog
      // to AJV's "schema not an object" error and verifies that we don't
      // surface the throw to the caller.
      const { validationError } = v.rawValidation(null as unknown as RJSFSchema, {});
      expect(validationError).toBeInstanceOf(Error);
    });

    it('returns a validationError on every call for an invalid schema (no caching of errors)', () => {
      const v = customizeValidator();
      // Verify that a schema that fails construction is not cached between calls –
      // each rawValidation call with the same invalid schema must produce a
      // validationError, not silently succeed after the first failure.
      const schema = null as unknown as RJSFSchema;

      const result1 = v.rawValidation(schema, {});
      expect(result1.validationError).toBeInstanceOf(Error);

      const result2 = v.rawValidation(schema, {});
      expect(result2.validationError).toBeInstanceOf(Error);
    });
  });

  describe('validateFormData()', () => {
    interface PetData {
      hasPet?: boolean;
      animal?: string;
    }
    it('returns errors and an errorSchema for invalid data', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          email: { type: 'string', format: 'email' },
        },
        required: ['email'],
      };
      const { errors, errorSchema } = v.validateFormData({ email: 'not-an-email' }, schema);
      expect(errors.length).toBeGreaterThan(0);
      const formatError = errors.find((e) => e.name === 'format');
      expect(formatError).toBeDefined();
      expect(errorSchema).toBeDefined();
      // ErrorSchemaBuilder gives us a stable shape to compare against.
      const expected = new ErrorSchemaBuilder().addErrors(formatError!.message!, 'email').ErrorSchema;
      expect(errorSchema.email).toEqual(expected.email);
    });

    it('runs the user-supplied transformErrors hook', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = { type: 'string', minLength: 5 };
      const transform = vi.fn((errs: RJSFValidationError[]) => errs.map((e) => ({ ...e, message: 'transformed' })));
      const { errors } = v.validateFormData('abc', schema, undefined, transform);
      expect(transform).toHaveBeenCalled();
      expect(errors[0].message).toBe('transformed');
    });

    it('runs the user-supplied customValidate function', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: { x: { type: 'string' } },
      };
      const customValidate = vi.fn((_data: unknown, errorHandler: FormValidation<{ x?: string }>) => {
        errorHandler.x?.addError('custom error');
        return errorHandler;
      });
      const { errorSchema } = v.validateFormData({ x: 'a' }, schema, customValidate);
      expect(customValidate).toHaveBeenCalled();
      expect(errorSchema.x?.__errors).toContain('custom error');
    });

    it('passes customValidate a formData reflecting the ui:initialValue default, matching what the form renders', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = { type: 'object', properties: { country: { type: 'string' } } };
      const uiSchema: UiSchema<{ country?: string }> = { country: { 'ui:initialValue': 'US' } };
      const customValidate = vi.fn<CustomValidator>((_data, errorHandler) => errorHandler);
      v.validateFormData<{ country?: string }>({}, schema, customValidate, undefined, uiSchema);
      expect(customValidate).toHaveBeenCalledWith({ country: 'US' }, expect.any(Object), uiSchema, expect.any(Object));
    });

    it('uses the uiSchema title when required is inside allOf', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: { animal: { title: 'My animal', enum: ['Cat', 'Fish'] } },
        allOf: [{ required: ['animal'] }],
      };
      const uiSchema = { animal: { 'ui:title': 'My animal uiSchema' } };
      const { errors, errorSchema } = v.validateFormData<PetData>({}, schema, undefined, undefined, uiSchema);
      expect(errors).toHaveLength(1);
      expect(errors[0].stack).toBe("must have required property 'My animal uiSchema'");
      expect(errorSchema.animal?.__errors).toEqual(["must have required property 'My animal uiSchema'"]);
    });

    it('uses the uiSchema title when required is inside if-then-else', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          hasPet: { type: 'boolean' },
          animal: { title: 'My animal', enum: ['Cat', 'Fish'] },
        },
        if: { properties: { hasPet: { const: true } }, required: ['hasPet'] },
        then: { required: ['animal'] },
      };
      const uiSchema = { animal: { 'ui:title': 'My animal uiSchema' } };
      const { errors, errorSchema } = v.validateFormData<PetData>(
        { hasPet: true },
        schema,
        undefined,
        undefined,
        uiSchema,
      );
      expect(errors).toHaveLength(1);
      expect(errors[0].stack).toBe("must have required property 'My animal uiSchema'");
      expect(errorSchema.animal?.__errors).toEqual(["must have required property 'My animal uiSchema'"]);
    });

    it('uses the property title when required is inside allOf', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: { animal: { title: 'My animal', enum: ['Cat', 'Fish'] } },
        allOf: [{ required: ['animal'] }],
      };
      const { errors, errorSchema } = v.validateFormData<PetData>({}, schema);
      expect(errors).toHaveLength(1);
      expect(errors[0].stack).toBe("must have required property 'My animal'");
      expect(errorSchema.animal?.__errors).toEqual(["must have required property 'My animal'"]);
    });

    it('uses the property title when required is inside if-then-else', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          hasPet: { type: 'boolean' },
          animal: { title: 'My animal', enum: ['Cat', 'Fish'] },
        },
        if: { properties: { hasPet: { const: true } }, required: ['hasPet'] },
        then: { required: ['animal'] },
      };
      const { errors, errorSchema } = v.validateFormData<PetData>({ hasPet: true }, schema);
      expect(errors).toHaveLength(1);
      expect(errors[0].stack).toBe("must have required property 'My animal'");
      expect(errorSchema.animal?.__errors).toEqual(["must have required property 'My animal'"]);
    });

    it('names a missing property by the ui:title its schema path leads to, past an array index, under a key ata escapes', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          'a/b %~é': {
            type: 'array',
            items: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
          },
        },
      };
      const uiSchema: UiSchema = { 'a/b %~é': { items: { name: { 'ui:title': 'Full name' } } } };
      const { errors } = customizeValidator().validateFormData(
        { 'a/b %~é': [{}] },
        schema,
        undefined,
        undefined,
        uiSchema,
      );
      expect(errors[0].message).toBe("must have required property 'Full name'");
    });

    it('files and titles the error for a missing property under a key holding `/` or `~` at that key', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          'a/b~': {
            type: 'object',
            properties: { name: { type: 'string', title: 'Name' } },
            allOf: [{ required: ['name'] }],
          },
        },
      };
      const { errors, errorSchema } = customizeValidator().validateFormData({ 'a/b~': {} }, schema);
      expect(errors[0].property).toBe('.a/b~.name');
      expect(errors[0].message).toBe("must have required property 'Name'");
      expect(errorSchema).toEqual({ 'a/b~': { name: { __errors: ["must have required property 'Name'"] } } });
    });
  });

  describe('customFormats option', () => {
    it('routes a RegExp through to ata as a format checker', () => {
      const v = customizeValidator({
        customFormats: { 'phone-us': /\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}$/ },
      });
      const schema: RJSFSchema = { type: 'string', format: 'phone-us' };
      expect(v.isValid(schema, '(415) 555-0142', schema)).toBe(true);
      expect(v.isValid(schema, 'not-a-phone', schema)).toBe(false);
    });

    it('routes a function through to ata as a format checker', () => {
      const v = customizeValidator({
        customFormats: { 'starts-with-x': (s: string) => s.startsWith('x') },
      });
      const schema: RJSFSchema = { type: 'string', format: 'starts-with-x' };
      expect(v.isValid(schema, 'xyz', schema)).toBe(true);
      expect(v.isValid(schema, 'abc', schema)).toBe(false);
    });
  });

  describe('extenderFn option', () => {
    it('is invoked with the constructed validator', () => {
      const extenderFn = vi.fn((validator: Validator) => validator);
      const v = customizeValidator({ extenderFn });
      v.isValid({ type: 'string' }, 'a', {
        type: 'string',
      });
      expect(extenderFn).toHaveBeenCalled();
    });
  });

  describe('localizer option', () => {
    it('runs against ata error objects when invalid', () => {
      const localizer = vi.fn();
      const v = customizeValidator({}, localizer);
      const schema: RJSFSchema = { type: 'object', required: ['x'] };
      v.rawValidation(schema, {});
      expect(localizer).toHaveBeenCalled();
    });
  });

  describe('reset()', () => {
    it('clears the cached validator state', () => {
      const v = customizeValidator();
      const schema: RJSFSchema = { type: 'string' };
      v.isValid(schema, 'a', schema);
      v.reset();
      // After reset, repeating the call should still work without error
      // (and rebuilds the validator under the hood).
      expect(v.isValid(schema, 'b', schema)).toBe(true);
    });
  });

  describe('isValid() error handling', () => {
    it('returns false (and warns) when the schema-build path throws', () => {
      const v = customizeValidator();
      // `null` as a schema body throws at ata's compile step. The catch in
      // isValid swallows it and returns false rather than propagating to RJSF.
      const broken = null as unknown as RJSFSchema;
      const warn = vi.spyOn(console, 'warn').mockImplementation(noop);
      expect(v.isValid(broken, {}, broken)).toBe(false);
      // The throw happens before the schema's id is known, so there is no schema to name
      expect(warn).toHaveBeenCalledWith('Error encountered validating schema:', expect.any(Error));
      warn.mockRestore();
    });
    it('names the schema in the warning once its id is known', () => {
      const v = customizeValidator({ ataOptionsOverrides: { useDefaults: true } });
      const schema: RJSFSchema = { [ID_KEY]: 'has-an-id', type: 'object' };
      // `structuredClone`, which copies the data under `useDefaults`, rejects a function, so this throws after the id
      // has been computed. The message names the schema so two schemas failing with the same error text are reported
      // separately rather than deduped into one
      const warn = vi.spyOn(console, 'warn').mockImplementation(noop);
      expect(v.isValid(schema, { fn: () => undefined }, { type: 'object' })).toBe(false);
      expect(warn).toHaveBeenCalledWith('Error encountered validating schema "has-an-id":', expect.any(Error));
      warn.mockRestore();
    });
  });

  describe('additionalMetaSchemas and extenderFn options', () => {
    it('registers each additional meta schema via Validator#addSchema', () => {
      const meta = { $id: 'https://example.com/meta-schema', type: 'object' };
      const v = customizeValidator({ additionalMetaSchemas: [meta] });
      // Smoke check: validator constructs successfully and validates against
      // a schema that uses the registered meta-schema $id via $ref.
      const schema: RJSFSchema = { $ref: 'https://example.com/meta-schema' };
      expect(v.isValid(schema, {}, schema)).toBe(true);
    });

    it('resolves a relative $ref under an option of its own $id against that $id, as a schema beside the root', () => {
      const ext = { $id: 'https://ex.com/schemas/ext.json', type: 'string', minLength: 3 };
      const options: RJSFSchema[] = [
        { type: 'number' },
        {
          $id: 'https://ex.com/schemas/a.json',
          type: 'object',
          properties: { s: { $ref: 'ext.json' } },
          required: ['s'],
        },
      ];
      const rootSchema: RJSFSchema = { $id: 'https://ex.com/root.json', properties: { q: { oneOf: options } } };
      const v = customizeValidator({ additionalMetaSchemas: [ext] });
      const schemaUtils = createSchemaUtils({ validator: v }, rootSchema);
      expect(schemaUtils.getFirstMatchingOption({ s: 'abcd' }, options)).toBe(1);
      expect(v.isValid(options[1], { s: 'ab' }, rootSchema)).toBe(false);
    });

    it('passes the constructed Validator through extenderFn', () => {
      const extenderFn = vi.fn((validator: Validator) => validator);
      const v = customizeValidator({ extenderFn });
      v.isValid({ type: 'string' }, 'a', {
        type: 'string',
      });
      expect(extenderFn).toHaveBeenCalled();
    });
  });
});

describe('ATAValidator with a localizer that names properties', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: { foo: { type: 'string', title: 'Foo title' } },
    required: ['foo'],
  };
  const validator = customizeValidator({}, (errors) => {
    for (const error of errors ?? []) {
      error.message = `falta ${String(error.params.missingProperty)}`;
    }
  });

  it('replaces the property names in the localized messages with their titles', () => {
    expect(validator.validateFormData({}, schema).errors.map(({ message }) => message)).toEqual(["falta 'Foo title'"]);
  });

  it('hands back the raw errors with their params unquoted', () => {
    expect(validator.rawValidation(schema, {}).errors?.map(({ params }) => params)).toEqual([
      { missingProperty: 'foo' },
    ]);
  });
});

describe('package surface', () => {
  it('re-exports customizeValidator and ATAValidator from index.ts', () => {
    expect(typeof pkg.customizeValidator).toBe('function');
    expect(typeof pkg.ATAValidator).toBe('function');
    expect(pkg.default).toBeInstanceOf(pkg.ATAValidator);
  });
  it('exports ATAPrecompiledValidator as a value', () => {
    const schema: RJSFSchema = { $id: 'surface', type: 'string' };
    expect(typeof pkg.ATAPrecompiledValidator).toBe('function');
    expect(pkg.createPrecompiledValidator({ surface: () => true }, schema)).toBeInstanceOf(pkg.ATAPrecompiledValidator);
  });
});

describe('customFormats option (extra spec shapes)', () => {
  it('accepts a regex source string', () => {
    const v = customizeValidator({
      customFormats: { 'lower-letters': '^[a-z]+$' },
    });
    const schema: RJSFSchema = { type: 'string', format: 'lower-letters' };
    expect(v.isValid(schema, 'abc', schema)).toBe(true);
    expect(v.isValid(schema, 'ABC', schema)).toBe(false);
  });
});

describe('ataOptionsOverrides.schemas next to the root', () => {
  it('keeps the caller schemas for sub-schemas, and a record entry under the empty key does not break them', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const v = customizeValidator({
        ataOptionsOverrides: { schemas: { '': { type: 'string' }, 'urn:x': { type: 'integer' } } },
      });
      const root = { [ID_KEY]: 'root', type: 'object' } as unknown as RJSFSchema;
      const sub = { $ref: 'urn:x' } as RJSFSchema;
      expect(v.isValid(sub, 5, root)).toBe(true);
      expect(v.isValid(sub, 'five', root)).toBe(false);
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it('leaves out a record entry under a fragment key, which ata would read as an anchor and reject', () => {
    const v = customizeValidator({ ataOptionsOverrides: { schemas: { '#k': { maxLength: 2 } } } });
    const root = { type: 'object', properties: { x: { type: 'string' } } } as RJSFSchema;
    expect(v.validateFormData({ x: 'abc' }, root).errors).toEqual([]);
    expect(v.isValid(root.properties!.x as RJSFSchema, 'abc', root)).toBe(true);
  });

  it.each(['#frag', '#1', '#/x'])(
    'refuses an additionalMetaSchemas entry whose only $id is the fragment %s, for every validation',
    (id) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(noop);
      onTestFinished(() => warn.mockRestore());
      const v = customizeValidator({ additionalMetaSchemas: [{ $id: id, maxLength: 2 }] });
      const root = { type: 'object', properties: { x: { type: 'string' } } } as RJSFSchema;
      const { validationError } = v.rawValidation(root, { x: 'abc' });
      expect(validationError?.message).toBe(
        `Schema in additionalMetaSchemas must have an $id other than a fragment, not ${id}`,
      );
      expect(v.isValid(root.properties!.x as RJSFSchema, 'abc', root)).toBe(false);
    },
  );

  it('keeps an additionalMetaSchemas entry whose $id is a lone #, which ata takes', () => {
    const v = customizeValidator({ additionalMetaSchemas: [{ $id: '#', maxLength: 2 }] });
    const root = { type: 'object', properties: { x: { type: 'string' } } } as RJSFSchema;
    expect(v.rawValidation(root, { x: 'abc' }).validationError).toBeUndefined();
    expect(v.isValid(root.properties!.x as RJSFSchema, 'abc', root)).toBe(true);
  });

  it('keeps a boolean record entry what it is for the root and every sub-schema', () => {
    const v = customizeValidator(
      // A boolean entry, which the options type rules out but callers can still pass
      { ataOptionsOverrides: { schemas: { 'urn:never': false } } } as unknown as CustomValidatorOptionsType,
    );
    const root = {
      [ID_KEY]: 'root',
      type: 'object',
      properties: { x: { not: { $ref: 'urn:never' } } },
    } as unknown as RJSFSchema;
    const sub = { not: { $ref: 'urn:never' } } as RJSFSchema;
    expect(v.isValid(root, { x: 1 }, root)).toBe(true);
    expect(v.isValid(sub, 1, root)).toBe(true);
  });

  it('lets the root win over a caller entry with the same $id', () => {
    const stale = { [ID_KEY]: 'root', $defs: { n: { type: 'string' } } };
    const v = customizeValidator({ ataOptionsOverrides: { schemas: [stale] } });
    const root = { [ID_KEY]: 'root', $defs: { n: { type: 'integer' } } } as unknown as RJSFSchema;
    const sub = { $ref: 'root#/$defs/n' } as RJSFSchema;
    expect(v.isValid(sub, 5, root)).toBe(true);
    expect(v.isValid(sub, 'five', root)).toBe(false);
  });
});

describe('handleSchemaUpdate', () => {
  it('reuses the existing rootSchema entry when $id matches the prefix', () => {
    const v = customizeValidator();
    // A rootSchema that already carries ROOT_SCHEMA_PREFIX as $id exercises
    // the equality branch that skips the spread-clone in handleSchemaUpdate.
    const rootSchema = {
      [ID_KEY]: ROOT_SCHEMA_PREFIX,
      type: 'string',
    } as unknown as RJSFSchema;
    expect(v.isValid(rootSchema, 'a', rootSchema)).toBe(true);
    // Second call with the same reference takes the early-return fast path.
    expect(v.isValid(rootSchema, 'b', rootSchema)).toBe(true);
  });

  it('rebuilds the cached entry when a different rootSchema is provided', () => {
    const v = customizeValidator();
    // First call seeds the cache; second call passes a structurally-different
    // rootSchema (same id slot, different schema body), exercising the
    // deep-equality refresh branch.
    const a: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' } },
    };
    const b: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'number' } },
    };
    expect(v.isValid(a, { x: 'a' }, a)).toBe(true);
    expect(v.isValid(b, { x: 1 }, b)).toBe(true);
    // After the rebuild, the new shape applies, so a string in slot x fails.
    expect(v.isValid(b, { x: 'a' }, b)).toBe(false);
  });

  it('reuses the cached entry when a structurally-identical rootSchema arrives', () => {
    const v = customizeValidator();
    // Same content, different reference. The reference-equality fast path at
    // the top of handleSchemaUpdate misses, but the deep-equality cache hit
    // below it should keep us from rebuilding.
    const first: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' } },
    };
    const second: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' } },
    };
    expect(v.isValid(first, { x: 'a' }, first)).toBe(true);
    expect(v.isValid(second, { x: 'b' }, second)).toBe(true);
  });
});

describe('createAtaInstance defaults', () => {
  it('builds a Validator when called with no options', async () => {
    // The factory has a default `options = {}` parameter that customizeValidator
    // never triggers (it always passes an options object). Cover it directly.
    const { default: createAtaInstance } = await import('../src/createAtaInstance.ts');
    const validator = createAtaInstance({ type: 'string' });
    expect(validator).toBeDefined();
    expect(validator.validate('hello').valid).toBe(true);
  });

  describe('a required field with a default', () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['a'],
      properties: { a: { type: 'string', default: 'x' } },
    };

    it.each([
      ['cleared', { a: undefined }],
      ['missing', {}],
    ])('is rejected when %s, rather than filled in', (_state, formData) => {
      const validator = customizeValidator();
      expect(validator.isValid(schema, formData, schema)).toBe(false);
      expect(validator.validateFormData(formData, schema).errors).toEqual([
        expect.objectContaining({ name: 'required', property: 'a' }),
      ]);
    });

    it('is not filled in where ataOptionsOverrides.useDefaults is undefined', () => {
      const validator = customizeValidator({ ataOptionsOverrides: { useDefaults: undefined } });
      const formData = {};
      expect(validator.isValid(schema, formData, schema)).toBe(false);
      expect(formData).toEqual({});
    });

    it('is filled in under ataOptionsOverrides.useDefaults', () => {
      const validator = customizeValidator({ ataOptionsOverrides: { useDefaults: true } });
      expect(validator.isValid(schema, {}, schema)).toBe(true);
    });
  });
});

describe('the data handed to ata', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: { n: { type: 'number' }, a: { type: 'string', default: 'x' } },
    additionalProperties: false,
  };

  it.each<[string, CustomValidatorOptionsType]>([
    ['useDefaults', { ataOptionsOverrides: { useDefaults: true } }],
    ['coerceTypes', { ataOptionsOverrides: { coerceTypes: true } }],
    ['removeAdditional', { ataOptionsOverrides: { removeAdditional: true } }],
    ['keywords', { ataOptionsOverrides: { keywords: { noop: () => true } } }],
    ['extenderFn', { extenderFn: () => new Validator(schema, { useDefaults: true }) }],
  ])('is a copy under %s, so validating leaves the form data as it was', (_name, options) => {
    const clone = vi.spyOn(globalThis, 'structuredClone');
    try {
      const validator = customizeValidator(options);
      const formData = { n: '1', extra: 1 };
      validator.isValid(schema, formData, schema);
      validator.rawValidation(schema, formData);
      expect(clone).toHaveBeenCalledTimes(2);
      expect(formData).toEqual({ n: '1', extra: 1 });
    } finally {
      clone.mockRestore();
    }
  });

  it('is the form data itself where no option lets ata change it', () => {
    const clone = vi.spyOn(globalThis, 'structuredClone');
    try {
      const formData = { n: '1', extra: 1 };
      customizeValidator().isValid(schema, formData, schema);
      expect(clone).not.toHaveBeenCalled();
      expect(formData).toEqual({ n: '1', extra: 1 });
    } finally {
      clone.mockRestore();
    }
  });

  it('takes a primitive as it is', () => {
    const validator = customizeValidator({ ataOptionsOverrides: { useDefaults: true } });
    expect(validator.isValid({ type: 'string' }, 'hello', { type: 'string' })).toBe(true);
    expect(validator.isValid({ type: 'string' }, undefined, { type: 'string' })).toBe(false);
  });
});

describe('validateFormData() and the data handed to customValidate', () => {
  it('hands customValidate the formData whose defaults the caller computed', () => {
    const validator = customizeValidator();
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    // `Form` computes these with its own `SchemaUtils`, so they honor the `customMergeAllOf` and
    // `defaultFormStateBehavior` it was given, which a validator has no way to know
    validator.validateFormData({}, schema, customValidate, undefined, undefined, () => ({ a: 'fromTheForm' }));
    expect(customValidate.mock.calls[0][0]).toEqual({ a: 'fromTheForm' });
  });

  it('hands customValidate an undefined the caller computed, rather than recomputing its own defaults', () => {
    const validator = customizeValidator();
    // A root whose defaults legitimately come out `undefined` for the form: read rather than called, the parameter
    // could not say that, and the validator would recompute `[]` here with neither of the form's settings
    const schema: RJSFSchema = { type: 'array', items: { type: 'object', properties: { a: { type: 'string' } } } };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    validator.validateFormData(undefined, schema, customValidate, undefined, undefined, () => undefined);
    expect(customValidate.mock.calls[0][0]).toBeUndefined();
  });

  it('computes them itself, with the default allOf merge, when the caller supplies none', () => {
    const validator = customizeValidator();
    const schema: RJSFSchema = {
      type: 'object',
      allOf: [{ properties: { merged: { type: 'string', default: 'fromAllOf' } } }],
    };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    validator.validateFormData({}, schema, customValidate);
    expect(customValidate.mock.calls[0][0]).toEqual({ merged: 'fromAllOf' });
  });
});

describe('validateFormData() with a transformErrors that clears every message', () => {
  it('lists the errors whether or not a customValidate is passed', () => {
    const validator = customizeValidator();
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string', minLength: 8 } } };
    const transformErrors: ErrorTransformer = (errors) => errors.map((error) => ({ ...error, message: undefined }));
    const customValidate: CustomValidator = (_formData, errors) => errors;
    const { errors } = validator.validateFormData({ a: 'short' }, schema, undefined, transformErrors);
    expect(errors).not.toEqual([]);
    expect(validator.validateFormData({ a: 'short' }, schema, customValidate, transformErrors).errors).toEqual(errors);
  });
});

describe('ATAValidator resolving a $ref local to the root', () => {
  const optionRoot = (extra: RJSFSchema): RJSFSchema => ({
    ...extra,
    type: 'object',
    definitions: { a: { const: 'a' }, b: { const: 'b' } },
    properties: {
      v: {
        type: 'object',
        oneOf: [
          {
            properties: { kind: { $ref: '#/definitions/a' }, x: { type: 'string', default: 'X' } },
            required: ['kind'],
          },
          {
            properties: { kind: { $ref: '#/definitions/b' }, y: { type: 'string', default: 'Y' } },
            required: ['kind'],
          },
        ],
      },
    },
  });
  it.each([
    ['an absolute $id', { $id: 'https://example.com/root.json' }],
    ['a relative $id', { $id: 'root.json' }],
    ['no $id', {}],
  ])('picks the option a nested $ref matches under a root with %s, the validator shared', (_name, extra) => {
    const rootSchema = optionRoot(extra);
    const schemaUtils = createSchemaUtils({ validator: pkg.default }, rootSchema);
    expect(schemaUtils.getDefaultFormState(rootSchema, { v: { kind: 'b' } })).toEqual({ v: { kind: 'b', y: 'Y' } });
  });
  it('does not answer a $ref with what it built against an earlier root under the same id', () => {
    const validator = customizeValidator();
    const ref: RJSFSchema = { $ref: '#/definitions/x' };
    expect(validator.isValid(ref, 's', { definitions: { x: { type: 'string' } } })).toBe(true);
    const numberRoot: RJSFSchema = { definitions: { x: { type: 'number' } } };
    expect(validator.isValid(ref, 's', numberRoot)).toBe(false);
    expect(validator.isValid(ref, 5, numberRoot)).toBe(true);
  });
  it('resolves a $ref into a root that carries an $id', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = { $id: 'https://example.com/root.json', definitions: { x: { type: 'string' } } };
    expect(validator.isValid({ $ref: '#/definitions/x' }, 's', rootSchema)).toBe(true);
    expect(validator.isValid({ $ref: '#/definitions/x' }, 5, rootSchema)).toBe(false);
  });
  it('resolves against the root it is handed after validating that root while another was registered', () => {
    const validator = customizeValidator();
    const rootA: RJSFSchema = { $id: 'http://a.example/root.json', definitions: { x: { type: 'string' } } };
    const rootB: RJSFSchema = { $id: 'http://b.example/root.json', definitions: { x: { type: 'number' } } };
    const ref: RJSFSchema = { $ref: '#/definitions/x' };
    expect(validator.isValid(ref, 's', rootA)).toBe(true);
    expect(validator.isValid(ref, 1, rootB)).toBe(true);
    validator.validateFormData({}, rootA);
    expect(validator.isValid(ref, 's', rootA)).toBe(true);
    expect(validator.isValid(ref, 1, rootA)).toBe(false);
  });
  it('resolves against an edited root under the same $id that was validated before it was registered', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = { $id: 'http://a.example/root.json', definitions: { x: { type: 'string' } } };
    const ref: RJSFSchema = { $ref: '#/definitions/x' };
    expect(validator.isValid(ref, 's', rootSchema)).toBe(true);
    const edited: RJSFSchema = { ...rootSchema, definitions: { x: { type: 'number' } } };
    validator.validateFormData({}, edited);
    expect(validator.isValid(ref, 1, edited)).toBe(true);
    expect(validator.isValid(ref, 's', edited)).toBe(false);
  });
});

describe('ATAValidator validating a subschema by its place in the root', () => {
  it('does not answer a pointer with what it compiled for an earlier root', () => {
    const validator = customizeValidator();
    const pointer: RJSFSchema = { $ref: '#/definitions/X' };
    expect(validator.isValid(pointer, 's', { definitions: { X: { type: 'string' } } })).toBe(true);
    const numberRoot: RJSFSchema = { definitions: { X: { type: 'number' } } };
    expect(validator.isValid(pointer, 's', numberRoot)).toBe(false);
    expect(validator.isValid(pointer, 5, numberRoot)).toBe(true);
  });
  it('resolves a pointer into a root that carries an $id', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = { $id: 'http://example.com/root.json', definitions: { X: { type: 'string' } } };
    expect(validator.isValid({ $ref: '#/definitions/X' }, 's', rootSchema)).toBe(true);
    expect(validator.isValid({ $ref: '#/definitions/X' }, 5, rootSchema)).toBe(false);
  });
  it.each([
    ['5', 5],
    ['true', true],
    ['{}', {}],
  ])('resolves a pointer into a root whose $id is %s, as into one without an $id', (_written, id) => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = { definitions: { X: { type: 'number' } } };
    // An untyped caller may hand over an `$id` that is no string
    Reflect.set(rootSchema, '$id', id);
    const pointer: RJSFSchema = { $ref: '#/definitions/X' };
    expect(validator.isValid(pointer, 1, rootSchema)).toBe(true);
    expect(validator.isValid(pointer, 's', rootSchema)).toBe(false);
  });
  it('resolves a pointer into a root whose $id ends in an empty fragment', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = { $id: 'http://example.com/root.json#', definitions: { X: { type: 'string' } } };
    expect(validator.isValid({ $ref: '#/definitions/X' }, 's', rootSchema)).toBe(true);
    expect(validator.isValid({ $ref: '#/definitions/X' }, 5, rootSchema)).toBe(false);
  });
  it('resolves a $ref to the anchor a root whose $id is only a fragment names itself by', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = {
      $id: '#root',
      type: 'object',
      properties: { n: { type: 'integer' }, child: { $ref: '#root' } },
    };
    expect(validator.isValid(rootSchema, { n: 1, child: { n: 2 } }, rootSchema)).toBe(true);
    expect(validator.isValid(rootSchema, { n: 1, child: { n: 'x' } }, rootSchema)).toBe(false);
    expect(validator.isValid(rootSchema.properties!.child as RJSFSchema, { n: 2 }, rootSchema)).toBe(true);
  });
  it('resolves a $ref to the fragment $id of a root that also has an $anchor of its own', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = {
      $id: '#root',
      $anchor: 'other',
      type: 'object',
      $defs: { int: { type: 'integer' } },
      properties: { n: { $ref: '#/$defs/int' }, child: { $ref: '#root' }, other: { $ref: '#other' } },
    };
    expect(validator.validateFormData({ n: 1, child: { n: 2 } }, rootSchema).errors).toEqual([]);
    expect(validator.validateFormData({ n: 1, child: { n: 'x' } }, rootSchema).errors.map((e) => e.stack)).toEqual([
      '.child.n must be integer',
    ]);
    expect(validator.isValid(rootSchema, { n: 1, child: { n: 2 }, other: { n: 3 } }, rootSchema)).toBe(true);
    expect(validator.isValid(rootSchema, { n: 1, child: { n: 'x' } }, rootSchema)).toBe(false);
    expect(validator.isValid(rootSchema.properties!.child as RJSFSchema, { n: 2 }, rootSchema)).toBe(true);
  });
  it.each([undefined, 'root'])('resolves a $ref to the fragment $id of a root whose $anchor is %s', ($anchor) => {
    const validator = customizeValidator();
    const rootSchema = {
      $id: '#root',
      $anchor,
      type: 'object',
      properties: { n: { type: 'integer' }, child: { $ref: '#root' } },
    } as RJSFSchema;
    expect(validator.isValid(rootSchema, { n: 1, child: { n: 2 } }, rootSchema)).toBe(true);
    expect(validator.isValid(rootSchema, { n: 1, child: { n: 'x' } }, rootSchema)).toBe(false);
  });
  it('resolves a pointer under $defs to a property whose name holds characters a fragment may and may not hold, a # ending it', () => {
    const validator = customizeValidator();
    const property: RJSFSchema = { type: 'string' };
    const rootSchema: RJSFSchema = { $defs: { X: { properties: { 'a$b:c@d+e#f g%h#': property } } } };
    const pointer = getValidationTarget(property, rootSchema);
    expect(pointer).toEqual({ $ref: '#/$defs/X/properties/a$b:c@d+e%23f%20g%25h%23' });
    expect(validator.isValid(pointer, 's', rootSchema)).toBe(true);
    expect(validator.isValid(pointer, 5, rootSchema)).toBe(false);
  });
  it('resolves a pointer below a property whose name holds a lone surrogate, which has no URI encoding', () => {
    const validator = customizeValidator();
    const condition: RJSFSchema = { properties: { v: { const: 'x' } }, required: ['v'] };
    const rootSchema: RJSFSchema = { properties: { 'a\uD800b': { if: condition } } };
    const pointer = getValidationTarget(condition, rootSchema);
    expect(pointer).toEqual({ $ref: '#/properties/a\uD800b/if' });
    expect(validator.isValid(pointer, { v: 'x' }, rootSchema)).toBe(true);
    expect(validator.isValid(pointer, { v: 'y' }, rootSchema)).toBe(false);
  });
  it('validates the form through a $ref naming an extra schema by URI below a property whose name holds a lone surrogate', () => {
    const validator = customizeValidator({
      additionalMetaSchemas: [{ $id: 'urn:x', properties: { 'a\uD800b': { type: 'string' } } }],
    });
    const rootSchema: RJSFSchema = { type: 'object', properties: { c: { $ref: 'urn:x#/properties/a\uD800b' } } };
    expect(validator.validateFormData({ c: 'x' }, rootSchema).errors).toEqual([]);
    expect(validator.validateFormData({ c: 5 }, rootSchema).errors.map((e) => e.stack)).toEqual(['.c must be string']);
  });
  it('shows the branch of a condition whose $ref names a definition by a name holding a lone surrogate', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = {
      definitions: { 'a\uD800b': { properties: { v: { const: 'x' } }, required: ['v'] } },
      type: 'object',
      properties: {
        f: {
          type: 'object',
          properties: { v: { type: 'string' } },
          if: { $ref: '#/definitions/a\uD800b' },
          then: { properties: { t: { type: 'string', title: 'then' } } },
          else: { properties: { e: { type: 'string', title: 'else' } } },
        },
      },
    };
    const schemaUtils = createSchemaUtils({ validator }, rootSchema);
    const field = rootSchema.properties!.f as RJSFSchema;
    expect(Object.keys(schemaUtils.retrieveSchema(field, { v: 'x' }).properties!)).toEqual(['v', 't']);
    expect(Object.keys(schemaUtils.retrieveSchema(field, { v: 'y' }).properties!)).toEqual(['v', 'e']);
    expect(validator.validateFormData({ f: { v: 'x', t: 5 } }, rootSchema).errors.map((e) => e.stack)).toEqual([
      "'then' must be string",
    ]);
  });
  it('fails data reaching a $ref to a root $id that is only a fragment ata does not read as an anchor, such as #1', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = {
      $id: '#1',
      type: 'object',
      properties: { a: { type: 'string' }, n: { $ref: '#1' } },
    };
    expect(validator.validateFormData({ a: 's' }, rootSchema).errors).toEqual([]);
    expect(validator.validateFormData({ a: 's', n: { a: 's' } }, rootSchema).errors.map((e) => e.stack)).toEqual([
      '.n cannot resolve $ref #1',
    ]);
    expect(validator.isValid(rootSchema, { a: 's', n: { a: 's' } }, rootSchema)).toBe(false);
    // `$ref: '#'` names the root whatever its `$id`
    const byRoot = { ...rootSchema, properties: { a: { type: 'string' }, n: { $ref: '#' } } } as RJSFSchema;
    expect(validator.validateFormData({ a: 's', n: { a: 's' } }, byRoot).errors).toEqual([]);
    expect(validator.validateFormData({ a: 's', n: { a: 5 } }, byRoot).errors.map((e) => e.stack)).toEqual([
      '.n.a must be string',
    ]);
  });
  it('resolves a pointer into a dependencies entry named like a keyword', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = {
      properties: { type: { type: 'string' } },
      dependencies: { type: { oneOf: [{ properties: { type: { const: 'a' } } }] } },
    };
    const pointer: RJSFSchema = { $ref: '#/dependencies/type/oneOf/0/properties/type' };
    expect(validator.isValid(pointer, 'a', rootSchema)).toBe(true);
    expect(validator.isValid(pointer, 'b', rootSchema)).toBe(false);
  });
});

pointerValidationTests(() => customizeValidator());
requiredTitleTests(() => customizeValidator());
errorPropertyTests(() => customizeValidator());
absoluteRefValidationTests(() => customizeValidator());
sharedObjectValidationTests(() => customizeValidator());
sharedCopyScoringTests(() => customizeValidator());

describe('ATAValidator', () => {
  nestedResourceTests(() => customizeValidator());
  mergedResourceViewTests(() => customizeValidator());
  handedResourceTests(() => customizeValidator());
});

describe('validateFormData() and the titles its errors name their fields by', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: { foo: { type: 'string', title: 'Foo title', minLength: 3 } },
  };

  it('names an error by the title the caller reads for its field', () => {
    const validator = customizeValidator();
    // `Form` reads these with its own `SchemaUtils`, so they follow its settings and the option each field shows
    const getFieldTitle = vi.fn((path: string[]) => `Form's ${path.join('.')}`);
    const { errors } = validator.validateFormData(
      { foo: 'x' },
      schema,
      undefined,
      undefined,
      undefined,
      undefined,
      getFieldTitle,
    );
    expect(errors.map(({ title }) => title)).toEqual(["Form's foo"]);
    expect(errors.map(({ stack }) => stack.startsWith("'Form's foo' "))).toEqual([true]);
    expect(getFieldTitle).toHaveBeenCalledWith(['foo']);
  });

  it('reads the title itself when the caller supplies none', () => {
    const validator = customizeValidator();
    expect(validator.validateFormData({ foo: 'x' }, schema).errors.map(({ title }) => title)).toEqual(['Foo title']);
  });
});
