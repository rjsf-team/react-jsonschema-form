import { ErrorSchemaBuilder, hashObject, isObject, mergeSchemas, noop, createSchemaUtils } from '@rjsf/utils';
import type { ErrorSchema, FormValidation, RJSFSchema, RJSFValidationError, UiSchema } from '@rjsf/utils';
import type { ErrorObject } from 'ajv';
import ajvI18n from 'ajv-i18n';
import type { Mock } from 'vitest';

import { compileSchemaValidatorsCode } from '../src/compileSchemaValidators.ts';
import type { Localizer, ValidatorFunctions } from '../src/index.ts';
import AJV8PrecompiledValidator from '../src/precompiledValidator.ts';
import type { CompiledValidateFunction } from '../src/types.ts';
import AJV8Validator from '../src/validator.ts';
import {
  SUPER_SCHEMA_OPTIONS,
  compileSuperSchema,
  evalValidatorCode,
  superSchema,
} from './harness/compileSuperSchema.ts';

const validateFns = compileSuperSchema();

const validateOptionsFns = compileSuperSchema(SUPER_SCHEMA_OPTIONS);
const rootSchema = superSchema;

describe('AJV8PrecompiledValidator', () => {
  it('accepts a hand-written validator with a specific data parameter', () => {
    const schema: RJSFSchema = { $id: 'typed', type: 'object', properties: { name: { type: 'string' } } };
    const functions: ValidatorFunctions = { typed: (data: { name: string }) => data.name === 'valid' };
    const validator = new AJV8PrecompiledValidator(functions, schema);
    expect(validator.isValid(schema, { name: 'valid' }, schema)).toBe(true);
    expect(validator.isValid(schema, { name: 'invalid' }, schema)).toBe(false);
  });

  let builder: ErrorSchemaBuilder;
  beforeAll(() => {
    builder = new ErrorSchemaBuilder();
  });
  afterEach(() => {
    builder.resetAllErrors();
  });
  describe('default options', () => {
    // Use the AJV8PrecompiledValidator
    let validator: AJV8PrecompiledValidator;
    beforeAll(() => {
      validator = new AJV8PrecompiledValidator(validateFns, rootSchema);
    });
    describe('validator.ensureSameRootSchema', () => {
      it('using rootSchema returns true', () => {
        expect(validator.ensureSameRootSchema(rootSchema)).toBe(true);
      });
      it('using an equal copy of the rootSchema returns true each time it is asked', () => {
        const copy = structuredClone(rootSchema);
        expect(validator.ensureSameRootSchema(copy)).toBe(true);
        // Accepted by object, so a copy is not compared again once it has been: a change to it goes unseen
        copy.title = 'changed after it was accepted';
        expect(validator.ensureSameRootSchema(copy)).toBe(true);
      });
      it('using resolved rootSchema returns true each time it is asked', () => {
        const resolvedRootSchema = createSchemaUtils({ validator }, rootSchema).retrieveSchema(rootSchema);
        expect(validator.ensureSameRootSchema(resolvedRootSchema)).toBe(true);
        expect(validator.ensureSameRootSchema(resolvedRootSchema)).toBe(true);
      });
      it('using a different schema throws', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        expect(() => validator.ensureSameRootSchema(schema)).toThrow(
          new Error(
            'The schema associated with the precompiled validator differs from the rootSchema provided for validation',
          ),
        );
      });
    });
    describe('validator.isValid()', () => {
      it('should return true if the data is valid against the subschema a pointer names', () => {
        expect(validator.isValid({ $ref: '#/properties/multi/anyOf/0' }, { name: 'bar' }, rootSchema)).toBe(true);
      });
      it('should return false if the data is not valid against the subschema a pointer names', () => {
        expect(validator.isValid({ $ref: '#/properties/multi/anyOf/0' }, { name: 12345 }, rootSchema)).toBe(false);
      });
      it('should name the subschema of a pointer it has no function for', () => {
        const schema: RJSFSchema = { $ref: '#/definitions/notListed' };
        expect(() => validator.isValid(schema, {}, rootSchema)).toThrow(
          new Error(
            `No precompiled validator function was found for the given schema for "${hashObject(schema)}" (the subschema at "#/definitions/notListed")`,
          ),
        );
      });
      it('should throw if the schema is not recognized', () => {
        const schema: RJSFSchema = 'foobarbaz' as unknown as RJSFSchema;
        const hash = hashObject(schema);
        expect(() => validator.isValid(schema, { name: 'bar' }, rootSchema)).toThrow(
          new Error(`No precompiled validator function was found for the given schema for "${hash}"`),
        );
      });
      it('should throw if the rootSchema is different than the one the validator was constructed with', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        expect(() => validator.isValid(schema, { foo: { name: 'bar' } }, schema)).toThrow(
          new Error(
            'The schema associated with the precompiled validator differs from the rootSchema provided for validation',
          ),
        );
      });
    });
    describe('validator.validateFormData()', () => {
      it('throws an error when the schemas differ', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        expect(() => validator.validateFormData({}, schema)).toThrow(
          new Error(
            'The schema associated with the precompiled validator differs from the rootSchema provided for validation',
          ),
        );
      });
      describe('No custom validate function, single value of correct type generates no errors', () => {
        let errors: RJSFValidationError[];

        beforeAll(() => {
          const result = validator.validateFormData({ foo: '42' }, rootSchema);
          errors = result.errors;
        });

        it('should return an empty error list', () => {
          expect(errors).toHaveLength(0);
        });
      });
      describe('No custom validate function, single value of wrong type generates error', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const result = validator.validateFormData({ foo: 42 }, rootSchema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });

        it('should return an error list', () => {
          expect(errors).toHaveLength(1);
          expect(errors[0].message).toEqual('must be string');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema.foo!.__errors).toHaveLength(1);
          expect(errorSchema.foo!.__errors![0]).toEqual('must be string');
        });
      });
      describe('Validating multipleOf with a float', () => {
        let errors: RJSFValidationError[];
        beforeAll(() => {
          const result = validator.validateFormData({ price: 1.05 }, rootSchema);
          errors = result.errors;
        });
        it('should not return an error', () => {
          expect(errors).toHaveLength(0);
        });
      });
      describe('Validating multipleOf with a float, with multiple errors', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;
        beforeAll(() => {
          const result = validator.validateFormData({ price: 0.14 }, rootSchema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });
        it('should have 2 errors', () => {
          expect(errors).toHaveLength(2);
        });
        it('first error is for minimum', () => {
          expect(errors[0].message).toEqual('must be >= 1');
        });
        it('first error is for multipleOf', () => {
          expect(errors[1].message).toEqual('must be multiple of 0.03');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema.price!.__errors).toHaveLength(2);
          expect(errorSchema.price!.__errors).toEqual(['must be >= 1', 'must be multiple of 0.03']);
        });
      });
      describe('Validating required fields', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;
        describe('formData is provided at top level', () => {
          beforeAll(() => {
            const formData = { passwords: { pass1: 'a', pass2: 'b' } };
            const result = validator.validateFormData(formData, rootSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an empty error list', () => {
            expect(errors).toHaveLength(0);
          });
        });
        describe('formData is not provided at top level', () => {
          beforeAll(() => {
            const formData = { passwords: { pass1: 'a' } };
            const result = validator.validateFormData(formData, rootSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.passwords!.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.passwords!.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
          });
        });
      });
      describe('No custom validate function, single additionalProperties value of correct type', () => {
        let errors: RJSFValidationError[];

        beforeAll(() => {
          const result = validator.validateFormData({ anything: { foo: '42' } }, rootSchema);
          errors = result.errors;
        });

        it('should return an empty error list', () => {
          expect(errors).toHaveLength(0);
        });
      });
      describe('No custom validate function, single additionalProperties value of wrong type', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const result = validator.validateFormData({ anything: { foo: 42 } }, rootSchema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });

        it('should return an error list', () => {
          expect(errors).toHaveLength(1);
          expect(errors[0].message).toEqual('must be string');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema.anything!.foo!.__errors).toHaveLength(1);
          expect(errorSchema.anything!.foo!.__errors![0]).toEqual('must be string');
        });
      });
      describe('TransformErrors', () => {
        let errors: RJSFValidationError[];
        let newErrorMessage: string;
        let transformErrors: Mock;
        let uiSchema: UiSchema;
        beforeAll(() => {
          uiSchema = {
            name: { 'ui:label': false },
          };
          newErrorMessage = 'Better error message';
          transformErrors = vi.fn((errors: RJSFValidationError[]) => [{ ...errors[0], message: newErrorMessage }]);
          const result = validator.validateFormData({ name: 42 }, rootSchema, undefined, transformErrors, uiSchema);
          errors = result.errors;
        });

        it('should use transformErrors function', () => {
          expect(errors).not.toHaveLength(0);
          expect(errors[0].message).toEqual(newErrorMessage);
        });
        it('transformErrors function was called with uiSchema', () => {
          expect(transformErrors).toHaveBeenCalledWith(expect.any(Array), uiSchema);
        });
      });
      describe('Custom validate function', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;
        let validate: Mock;
        let uiSchema: UiSchema;
        beforeAll(() => {
          uiSchema = {
            name: { 'ui:label': false },
          };

          validate = vi.fn(
            (
              formData: { passwords: { pass1?: string; pass2?: string } },
              errors: FormValidation<{ passwords?: { pass2?: string } }>,
            ) => {
              if (formData.passwords.pass1 !== formData.passwords.pass2) {
                errors.passwords?.pass2?.addError('passwords don`t match.');
              }
              return errors;
            },
          );
        });
        describe('formData is provided and passes custom validation', () => {
          beforeAll(() => {
            const formData = { passwords: { pass1: 'a', pass2: 'a' } };
            const result = validator.validateFormData(formData, rootSchema, validate, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an empty error list', () => {
            expect(errors).toHaveLength(0);
          });
          it('validate function was called with uiSchema', () => {
            expect(validate).toHaveBeenCalledWith(expect.any(Object), expect.any(Object), uiSchema, expect.any(Object));
          });
        });
        describe('formData is provided, but fails custom validation', () => {
          beforeAll(() => {
            const formData = { passwords: { pass1: 'a', pass2: 'b' } };
            const result = validator.validateFormData(formData, rootSchema, validate, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual('.passwords.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.passwords!.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.passwords!.pass2!.__errors![0]).toEqual('passwords don`t match.');
          });
          it('validate function was called with uiSchema', () => {
            expect(validate).toHaveBeenCalledWith(expect.any(Object), expect.any(Object), uiSchema, expect.any(Object));
          });
        });
        describe('formData is missing data', () => {
          beforeAll(() => {
            const formData = { passwords: { pass1: 'a' } };
            const result = validator.validateFormData(formData, rootSchema, validate);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
            expect(errors[1].stack).toEqual('.passwords.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.passwords!.pass2!.__errors).toHaveLength(2);
            expect(errorSchema.passwords!.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
            expect(errorSchema.passwords!.pass2!.__errors![1]).toEqual('passwords don`t match.');
          });
        });
      });
      describe('Data-Url validation', () => {
        it('Data-Url with name is accepted', () => {
          const formData = {
            dataUrlWithName: 'data:text/plain;name=file1.txt;base64,x=',
          };
          const result = validator.validateFormData(formData, rootSchema);
          expect(result.errors).toHaveLength(0);
        });
        it('Data-Url without name is accepted', () => {
          const formData = {
            dataUrlWithName: 'data:text/plain;base64,x=',
          };
          const result = validator.validateFormData(formData, rootSchema);
          expect(result.errors).toHaveLength(0);
        });
        it('Data-Url with bad data generates error', () => {
          const formData = {
            dataUrlWithName: 'x=',
          };
          const result = validator.validateFormData(formData, rootSchema);
          expect(result.errors).toHaveLength(1);
          expect(result.errorSchema.dataUrlWithName!.__errors).toHaveLength(1);
          expect(result.errorSchema.dataUrlWithName!.__errors![0]).toEqual('must match format "data-url"');
        });
      });
    });
  });
  describe('validator.validateFormData(), custom options, and localizer', () => {
    let validator: AJV8PrecompiledValidator;
    let localizer: Localizer;
    beforeAll(() => {
      localizer = vi.fn().mockImplementation(noop);
      validator = new AJV8PrecompiledValidator(validateOptionsFns, rootSchema, { localizer });
    });
    describe('validating using single custom meta schema', () => {
      let errors: RJSFValidationError[];
      beforeAll(() => {
        vi.mocked(localizer).mockClear();
        const result = validator.validateFormData({ foo: 42 }, rootSchema);
        errors = result.errors;
      });
      it('should return 1 error about formData', () => {
        expect(errors).toHaveLength(1);
      });
      it('has a pattern match validation error about formData', () => {
        expect(errors[0].stack).toEqual('.foo must be string');
      });
      it('localizer was called with the errors', () => {
        expect(localizer).toHaveBeenCalledWith([
          {
            data: 42,
            instancePath: '/foo',
            keyword: 'type',
            message: 'must be string',
            params: {
              type: 'string',
            },
            parentSchema: {
              type: 'string',
            },
            schema: 'string',
            schemaPath: '#/properties/foo/type',
          },
        ]);
      });
    });
    describe('validating using custom string formats', () => {
      it('should not return a validation error if proper string format is used', () => {
        const result = validator.validateFormData({ phone: '800-555-2368' }, rootSchema);
        expect(result.errors).toHaveLength(0);
      });
      describe('validating using a custom formats', () => {
        let errors: RJSFValidationError[];

        beforeAll(() => {
          const result = validator.validateFormData({ phone: '800.555.2368' }, rootSchema);
          errors = result.errors;
        });
        it('should return 1 error about formData', () => {
          expect(errors).toHaveLength(1);
        });
        it('should return a validation error about formData', () => {
          expect(errors[0].stack).toEqual('.phone must match format "phone-us"');
        });
      });
    });
  });
  describe('with suppressDuplicateFiltering option', () => {
    it('should store the suppressDuplicateFiltering value on the instance', () => {
      const validator = new AJV8PrecompiledValidator(validateOptionsFns, rootSchema, {
        suppressDuplicateFiltering: 'all',
      });
      expect(validator.suppressDuplicateFiltering).toBe('all');
    });
  });
});

describe('AJV8PrecompiledValidator with a localizer that names properties', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      foo: { type: 'string', title: 'Foo title' },
      bar: { type: 'string', title: 'Bar title' },
      baz: { type: 'string' },
    },
    required: ['foo'],
    dependencies: { baz: ['bar'] },
  };
  const validator = new AJV8PrecompiledValidator(evalValidatorCode(compileSchemaValidatorsCode(schema)), schema, {
    localizer: ajvI18n.es,
  });

  it('replaces the property names in the localized messages with their titles, as AJV8Validator does', () => {
    const { errors } = validator.validateFormData({ baz: 'x' }, schema);
    expect(errors.map(({ message }) => message)).toEqual([
      "debe tener la propiedad requerida 'Foo title'",
      "debe contener la propiedad 'Bar title' cuando la propiedad 'baz' se encuentra presente",
    ]);
    expect(errors).toEqual(new AJV8Validator({}, ajvI18n.es).validateFormData({ baz: 'x' }, schema).errors);
  });

  it('hands back the raw errors with their params unquoted', () => {
    const { errors } = validator.rawValidation(schema, { baz: 'x' });
    expect(errors?.map(({ params }) => params)).toEqual([
      { missingProperty: 'foo' },
      { property: 'baz', missingProperty: 'bar', depsCount: 1, deps: 'bar' },
    ]);
  });
});

describe('AJV8PrecompiledValidator naming dependencies without a localizer', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      bar: { type: 'string', title: 'Bar title' },
      'baz, qux': { type: 'string' },
    },
    dependencies: { 'baz, qux': ['bar'] },
  };
  const validator = new AJV8PrecompiledValidator(evalValidatorCode(compileSchemaValidatorsCode(schema)), schema);

  it('replaces the titled property names in the message with their titles, as AJV8Validator does', () => {
    const { errors } = validator.validateFormData({ 'baz, qux': 'x' }, schema);
    expect(errors.map(({ message }) => message)).toEqual([
      "must have property 'Bar title' when property baz, qux is present",
    ]);
    expect(errors).toEqual(new AJV8Validator({}).validateFormData({ 'baz, qux': 'x' }, schema).errors);
  });
});

describe('AJV8PrecompiledValidator localizing errors it reports itself', () => {
  const schema: RJSFSchema = { $id: 'reportedErrors', type: 'object' };
  function validatorReporting(params: ErrorObject['params'][], localizer: Localizer) {
    const reported: ErrorObject[] = params.map((param) => ({
      keyword: 'custom',
      instancePath: '',
      schemaPath: '#/custom',
      params: param,
    }));
    const validate: CompiledValidateFunction = () => {
      validate.errors = reported;
      return false;
    };
    return {
      validate,
      reported,
      validator: new AJV8PrecompiledValidator({ reportedErrors: validate }, schema, { localizer }),
    };
  }

  it('hands back the params that are not strings untouched', () => {
    const { validator } = validatorReporting([{ property: 5 }, { property: ['a', 'b'] }], noop);
    expect(validator.rawValidation(schema, {}).errors?.map(({ params }) => params)).toEqual([
      { property: 5 },
      { property: ['a', 'b'] },
    ]);
  });

  it('clears the errors and leaves their params unquoted when the localizer throws', () => {
    const { validate, reported, validator } = validatorReporting([{ missingProperty: 'foo' }], () => {
      throw new Error('localizer failed');
    });
    expect(() => validator.rawValidation(schema, {})).toThrow('localizer failed');
    expect(validate.errors).toBeNull();
    expect(reported.map(({ params }) => params)).toEqual([{ missingProperty: 'foo' }]);
  });
});

describe('AJV8PrecompiledValidator checking a rootSchema it is handed', () => {
  // Resolving this root schema means evaluating its `if`, so which validator answers decides which branch it resolves to
  const conditionalSchema: RJSFSchema = {
    type: 'object',
    properties: { a: { type: 'string' } },
    if: { properties: { a: { const: 'yes' } }, required: ['a'] },
    then: { properties: { b: { type: 'string' } } },
    else: { properties: { c: { type: 'string' } } },
  };

  it('resolves it with itself rather than the validator the context names', () => {
    const validator = new AJV8PrecompiledValidator(
      evalValidatorCode(compileSchemaValidatorsCode(conditionalSchema)),
      conditionalSchema,
    );
    const formData = { a: 'yes' };
    const resolvedRootSchema = createSchemaUtils({ validator }, conditionalSchema).retrieveSchema(
      conditionalSchema,
      formData,
    );
    expect(resolvedRootSchema.properties).toHaveProperty('b');

    // Answering every condition `false` takes the `else` branch instead, so the branch really does decide the result
    const otherValidator = { isValid: vi.fn(() => false), validateFormData: vi.fn(), rawValidation: vi.fn() };
    const otherResolved = createSchemaUtils({ validator: otherValidator }, conditionalSchema).retrieveSchema(
      conditionalSchema,
      formData,
    );
    expect(otherResolved.properties).toHaveProperty('c');
    expect(otherResolved).not.toEqual(resolvedRootSchema);
    expect(otherValidator.isValid).toHaveBeenCalled();
    otherValidator.isValid.mockClear();

    // So had the check resolved with the context's validator, it would have rejected a root schema that does match
    expect(() => validator.isValid(conditionalSchema, formData, resolvedRootSchema)).not.toThrow();
    expect(otherValidator.isValid).not.toHaveBeenCalled();
  });
});

describe('AJV8PrecompiledValidator with a customMergeAllOf', () => {
  const allOfSchema: RJSFSchema = {
    type: 'object',
    allOf: [{ properties: { name: { type: 'string' } } }],
  };
  // Merges the `allOf` the way the default merge does, plus a title, so the resolved root schema differs from the
  // default resolution of the same root schema
  const customMergeAllOf = ({ allOf, ...rest }: RJSFSchema): RJSFSchema => {
    const [first] = allOf ?? [];
    return { ...mergeSchemas(rest, isObject(first) ? first : {}), title: 'Custom merge' };
  };

  it('accepts the root schema the form resolved with the customMergeAllOf it was constructed with', () => {
    const validator = new AJV8PrecompiledValidator(
      evalValidatorCode(compileSchemaValidatorsCode(allOfSchema)),
      allOfSchema,
      { customMergeAllOf },
    );
    const formData = { name: 'x' };
    const resolvedRootSchema = createSchemaUtils({ validator, customMergeAllOf }, allOfSchema).retrieveSchema(
      allOfSchema,
      formData,
    );
    expect(resolvedRootSchema.title).toBe('Custom merge');
    expect(validator.validateFormData(formData, resolvedRootSchema).errors).toEqual([]);
  });

  it('accepts that root schema through isValid(), which the schema functions reach while scoring options', () => {
    const validator = new AJV8PrecompiledValidator(
      evalValidatorCode(compileSchemaValidatorsCode(allOfSchema)),
      allOfSchema,
      { customMergeAllOf },
    );
    const formData = { name: 'x' };
    const resolvedRootSchema = createSchemaUtils({ validator, customMergeAllOf }, allOfSchema).retrieveSchema(
      allOfSchema,
      formData,
    );
    expect(validator.isValid(allOfSchema, formData, resolvedRootSchema)).toBe(true);
  });

  it('accepts that root schema through rawValidation()', () => {
    const validator = new AJV8PrecompiledValidator(
      evalValidatorCode(compileSchemaValidatorsCode(allOfSchema)),
      allOfSchema,
      { customMergeAllOf },
    );
    const formData = { name: 'x' };
    const resolvedRootSchema = createSchemaUtils({ validator, customMergeAllOf }, allOfSchema).retrieveSchema(
      allOfSchema,
      formData,
    );
    expect(validator.rawValidation(resolvedRootSchema, formData).errors).toBeUndefined();
  });

  it('rejects that root schema when constructed without the customMergeAllOf, which resolves it the default way', () => {
    const validator = new AJV8PrecompiledValidator(
      evalValidatorCode(compileSchemaValidatorsCode(allOfSchema)),
      allOfSchema,
    );
    const formData = { name: 'x' };
    const resolvedRootSchema = createSchemaUtils({ validator, customMergeAllOf }, allOfSchema).retrieveSchema(
      allOfSchema,
      formData,
    );
    expect(() => validator.rawValidation(resolvedRootSchema, formData)).toThrow(
      'The schema associated with the precompiled validator differs from the rootSchema provided for validation',
    );
  });
});

describe('validateFormData() and the titles its errors name their fields by', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: { foo: { type: 'string', title: 'Foo title', minLength: 3 } },
  };

  it('names an error by the title the caller reads for its field', () => {
    const validator = new AJV8PrecompiledValidator(evalValidatorCode(compileSchemaValidatorsCode(schema)), schema);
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
    const validator = new AJV8PrecompiledValidator(evalValidatorCode(compileSchemaValidatorsCode(schema)), schema);
    expect(validator.validateFormData({ foo: 'x' }, schema).errors.map(({ title }) => title)).toEqual(['Foo title']);
  });
});
