import {
  createSchemaUtils,
  ErrorSchemaBuilder,
  getValidationTarget,
  isSchemaObject,
  noop,
  ROOT_SCHEMA_PREFIX,
  SHARED_COPY_ID,
} from '@rjsf/utils';
import type {
  CustomValidator,
  ErrorSchema,
  ErrorTransformer,
  FormValidation,
  RJSFSchema,
  RJSFValidationError,
  UiSchema,
  ValidatorType,
} from '@rjsf/utils';
import type { Ajv, ErrorObject, SchemaValidateFunction } from 'ajv';
import AjvDraft04 from 'ajv-draft-04';
import ajvI18n from 'ajv-i18n';
import { Ajv2019 } from 'ajv/dist/2019.js';
import { Ajv2020 } from 'ajv/dist/2020.js';
import metaSchemaDraft6 from 'ajv/lib/refs/json-schema-draft-06.json' with { type: 'json' };
import type { Mock } from 'vitest';

import errorPropertyTests from '../../utils/test/testUtils/errorPropertyTests.ts';
import nestedResourceTests, {
  handedResourceTests,
  mergedResourceViewTests,
} from '../../utils/test/testUtils/nestedResourceTests.ts';
import pointerValidationTests, {
  absoluteRefValidationTests,
  sharedObjectValidationTests,
  sharedSubschemaValidationTests,
} from '../../utils/test/testUtils/pointerValidationTests.ts';
import relativeOptionScoringTests from '../../utils/test/testUtils/relativeOptionScoringTests.ts';
import requiredTitleTests from '../../utils/test/testUtils/requiredTitleTests.ts';
import sharedCopyScoringTests, {
  chainedDefinitions,
  draft04SharedCopyScoringTests,
} from '../../utils/test/testUtils/sharedCopyScoringTests.ts';
import customizeValidator from '../src/customizeValidator.ts';
import * as pkg from '../src/index.ts';
import type { Localizer } from '../src/index.ts';
import AJV8Validator from '../src/validator.ts';
import { expectWarn } from './harness/testData.ts';

const illFormedKey = "bar`'()=+*&^%$#@!";

relativeOptionScoringTests(() => new AJV8Validator({}));

describe('AJV8Validator', () => {
  let builder: ErrorSchemaBuilder;
  beforeAll(() => {
    builder = new ErrorSchemaBuilder();
  });
  afterEach(() => {
    builder.resetAllErrors();
  });
  describe('default options', () => {
    let validator: AJV8Validator;
    beforeAll(() => {
      validator = new AJV8Validator({});
    });
    describe('validator.isValid()', () => {
      it('should return true if the data is valid against the schema', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
          },
        };

        expect(validator.isValid(schema, { foo: 'bar' }, schema)).toBe(true);
      });
      it('should return false if the data is not valid against the schema', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
          },
        };

        expect(validator.isValid(schema, { foo: 12345 }, schema)).toBe(false);
      });
      it('should key a schema whose $id is empty by its hash, since an empty $id names nothing', () => {
        const emptyIdRootSchema: RJSFSchema = { type: 'object' };

        expect(validator.isValid({ $id: '', type: 'string' }, 'a', emptyIdRootSchema)).toBe(true);
        // Keyed by the empty `$id`, this would be answered by the function compiled for the schema above
        expect(validator.isValid({ $id: '', type: 'number' }, 'a', emptyIdRootSchema)).toBe(false);
      });
      it("should resolve a local $ref when the root schema's $id is empty, since an empty $id names nothing", () => {
        const emptyIdRootSchema: RJSFSchema = {
          $id: '',
          type: 'object',
          definitions: { aStr: { type: 'string' } },
          properties: { a: { $ref: '#/definitions/aStr' } },
        };

        // Registered under the empty `$id`, the root would not answer the `__rjsf_rootSchema#/...` ref rewritten here
        expect(validator.isValid({ $ref: '#/definitions/aStr' }, 'hello', emptyIdRootSchema)).toBe(true);
      });
      it('should return false if the schema is invalid', () => {
        const schema: RJSFSchema = 'foobarbaz' as unknown as RJSFSchema;

        const isValid = expectWarn(
          () => validator.isValid(schema, { foo: 'bar' }, schema),
          // A root that won't register is skipped, so the schema itself is what fails to compile, by its key
          expect.stringMatching(/^Error encountered compiling schema "\w+":$/),
          expect.any(Error),
        );
        expect(isValid).toBe(false);
      });
      it('says the form data is what failed when the schema compiled and validating it threw', () => {
        // A custom format that throws runs during validation, not compilation. The two are told apart so a schema
        // that won't compile and one that throws on its data don't share a key when the errors read alike
        const localValidator = new AJV8Validator({
          customFormats: {
            boom: () => {
              throw new Error('custom format threw');
            },
          },
        });
        const schema: RJSFSchema = { $id: 'throws-on-data', type: 'string', format: 'boom' };

        const isValid = expectWarn(
          () => localValidator.isValid(schema, 'anything', { type: 'string' }),
          'Error encountered validating form data against schema "throws-on-data":',
          expect.any(Error),
        );
        expect(isValid).toBe(false);
      });
      it('should return true if the data is valid against the schema including refs to rootSchema', () => {
        const schema: RJSFSchema = {
          anyOf: [{ $ref: '#/definitions/foo' }],
        };
        const rootSchema: RJSFSchema = {
          definitions: {
            foo: {
              properties: {
                name: { type: 'string' },
              },
            },
          },
        };
        const formData = {
          name: 'John Doe',
        };

        expect(validator.isValid(schema, formData, rootSchema)).toBe(true);
      });
      it('Only compiles the schema once', () => {
        const schema: RJSFSchema = {
          $id: 'schema-id',
        };

        const rootSchema: RJSFSchema = {
          $id: 'root-schema-id',
          type: 'object',
          properties: {
            name: {
              type: 'string',
            },
          },
        };
        const formData = {
          name: 'John Doe',
        };

        const addSchemaSpy = vi.spyOn(validator.ajv, 'addSchema');

        // Call isValid twice with the same schema
        validator.isValid(schema, formData, rootSchema);
        validator.isValid(schema, formData, rootSchema);

        // Root schema is added twice
        expect(addSchemaSpy).toHaveBeenCalledTimes(2);
        expect(addSchemaSpy).toHaveBeenNthCalledWith(1, expect.objectContaining(rootSchema), rootSchema.$id);
        expect(addSchemaSpy).toHaveBeenNthCalledWith(2, expect.objectContaining(schema), schema.$id);
      });
      it('should fallback to using compile', () => {
        const schema: RJSFSchema = {
          $id: 'schema-id-2',
        };

        const rootSchema: RJSFSchema = {
          $id: 'root-schema-id',
          type: 'object',
          properties: {
            name: {
              type: 'string',
            },
          },
        };
        const formData = {
          name: 'John Doe',
        };

        const ajvInstance = validator.ajv;
        const originalGetSchema = ajvInstance.getSchema.bind(ajvInstance);
        const getSchemaSpy = vi.spyOn(ajvInstance, 'getSchema');
        getSchemaSpy.mockClear();
        getSchemaSpy.mockImplementation((schemaId) => {
          if (schemaId === schema.$id) {
            return undefined;
          }

          return originalGetSchema(schemaId);
        });

        const compileSpy = vi.spyOn(ajvInstance, 'compile');
        compileSpy.mockClear();

        // Call isValid twice with the same schema; the mocked getSchema forces the
        // addSchema path to throw ("already exists"), which isValid warns about
        expectWarn(
          () => {
            validator.isValid(schema, formData, rootSchema);
            validator.isValid(schema, formData, rootSchema);
          },
          'Error encountered compiling schema "schema-id-2":',
          expect.any(Error),
        );

        getSchemaSpy.mockRestore();
        expect(compileSpy).toHaveBeenCalledTimes(1);
      });
      it('skips Ajv re-registration when handleSchemaUpdate is called repeatedly with the same rootSchema reference', () => {
        const localValidator = new AJV8Validator({});
        const rootSchema: RJSFSchema = {
          type: 'object',
          properties: { foo: { type: 'string' } },
        };

        const addSchemaSpy = vi.spyOn(localValidator.ajv, 'addSchema');
        const removeSchemaSpy = vi.spyOn(localValidator.ajv, 'removeSchema');

        localValidator.handleSchemaUpdate(rootSchema);
        localValidator.handleSchemaUpdate(rootSchema);
        localValidator.handleSchemaUpdate(rootSchema);
        localValidator.handleSchemaUpdate(rootSchema);

        expect(addSchemaSpy).toHaveBeenCalledTimes(1);
        expect(removeSchemaSpy).not.toHaveBeenCalled();

        addSchemaSpy.mockRestore();
        removeSchemaSpy.mockRestore();
      });
      it('normalizes the id of a root once, not on every isValid() against it', () => {
        const localValidator = new AJV8Validator({});
        const rootSchema: RJSFSchema = {
          $id: 'http://example.com/root.json',
          definitions: { s: { type: 'string' } },
        };
        const pointer: RJSFSchema = { $ref: '#/definitions/s' };
        const parseSpy = vi.spyOn(localValidator.ajv.opts.uriResolver, 'parse');

        expect(localValidator.isValid(pointer, 'x', rootSchema)).toBe(true);
        const callsForFirst = parseSpy.mock.calls.length;
        expect(localValidator.isValid(pointer, 1, rootSchema)).toBe(false);
        expect(localValidator.isValid(pointer, 'y', rootSchema)).toBe(true);

        expect(parseSpy).toHaveBeenCalledTimes(callsForFirst);
        parseSpy.mockRestore();
      });
      it('falls back to deep-equality when handleSchemaUpdate receives a different rootSchema reference', () => {
        const localValidator = new AJV8Validator({});
        const rootSchemaA: RJSFSchema = {
          type: 'object',
          properties: { foo: { type: 'string' } },
        };
        const rootSchemaAClone: RJSFSchema = JSON.parse(JSON.stringify(rootSchemaA));
        const rootSchemaB: RJSFSchema = {
          type: 'object',
          properties: { foo: { type: 'number' } },
        };

        const addSchemaSpy = vi.spyOn(localValidator.ajv, 'addSchema');
        const removeSchemaSpy = vi.spyOn(localValidator.ajv, 'removeSchema');

        localValidator.handleSchemaUpdate(rootSchemaA);
        localValidator.handleSchemaUpdate(rootSchemaAClone);
        expect(addSchemaSpy).toHaveBeenCalledTimes(1);
        expect(removeSchemaSpy).not.toHaveBeenCalled();

        localValidator.handleSchemaUpdate(rootSchemaB);
        expect(removeSchemaSpy).not.toHaveBeenCalled();
        expect(addSchemaSpy).toHaveBeenCalledTimes(2);

        addSchemaSpy.mockRestore();
        removeSchemaSpy.mockRestore();
      });
      describe('holding the last two roots', () => {
        const rootOf = (type: 'string' | 'number' | 'boolean'): RJSFSchema => ({ definitions: { v: { type } } });
        const sample = { string: 'a', number: 1, boolean: true };
        const nested = (type: string): RJSFSchema => ({
          definitions: { v: { $id: 'https://example.com/v.json', type } as RJSFSchema },
        });
        const check = (validator: AJV8Validator, root: RJSFSchema) => {
          const { type } = root.definitions!.v as RJSFSchema as { type: keyof typeof sample };
          expect(validator.isValid({ $ref: '#/definitions/v' }, sample[type], root)).toBe(true);
          expect(validator.isValid({ $ref: '#/definitions/v' }, [], root)).toBe(false);
        };

        it('compiles a subschema once per root while two roots alternate', () => {
          const localValidator = new AJV8Validator({});
          const compileSpy = vi.spyOn(localValidator.ajv, 'compile');
          const addSchemaSpy = vi.spyOn(localValidator.ajv, 'addSchema');
          const [a, b] = [rootOf('string'), rootOf('number')];
          for (let i = 0; i < 3; i++) {
            check(localValidator, a);
            check(localValidator, b);
          }
          // Each root once, and the `{ $ref }` once under each
          expect(addSchemaSpy).toHaveBeenCalledTimes(4);
          expect(compileSpy).not.toHaveBeenCalled();
        });
        it('resolves a relative `$ref` in the second root it holds as in the first', () => {
          const root: RJSFSchema = { type: 'string' };
          const schema: RJSFSchema = { type: 'object', properties: { a: { $ref: '' } } };
          const alone = new AJV8Validator({});
          const beside = new AJV8Validator({});
          beside.isValid({ type: 'string' }, 'x', { title: 'other form' });
          // `$ref: ''` names the schema handed over, under either id, as it does on a root without an `$id`
          expect(alone.isValid(schema, { a: {} }, root)).toBe(true);
          expect(beside.isValid(schema, { a: {} }, root)).toBe(true);
        });
        it('drops the least recently used root once a third arrives', () => {
          const localValidator = new AJV8Validator({});
          const [a, b, c] = [rootOf('string'), rootOf('number'), rootOf('boolean')];
          check(localValidator, a);
          check(localValidator, b);
          check(localValidator, a);
          const addSchemaSpy = vi.spyOn(localValidator.ajv, 'addSchema');
          check(localValidator, c);
          check(localValidator, a);
          // `c` and its `{ $ref }` are added and `a` is kept, so only `b` is gone
          expect(addSchemaSpy).toHaveBeenCalledTimes(2);
          check(localValidator, b);
          expect(addSchemaSpy).toHaveBeenCalledTimes(4);
          expect(
            Object.keys(localValidator.ajv.schemas).filter((id) => id.startsWith(ROOT_SCHEMA_PREFIX)),
          ).toHaveLength(2);
        });
        it('checks a subschema with the `$id` of the other root held against itself, not that root', () => {
          const localValidator = new AJV8Validator({});
          const withId: RJSFSchema = { $id: 'https://example.com/a.json', ...rootOf('string') };
          const b = rootOf('number');
          const own: RJSFSchema = { $id: 'https://example.com/a.json', type: 'number' };
          for (let i = 0; i < 2; i++) {
            check(localValidator, withId);
            expect(localValidator.isValid(own, 1, b)).toBe(true);
            expect(localValidator.isValid(own, 'a', b)).toBe(false);
          }
        });
        it('checks a subschema with the `$id` of the other root, spelled as Ajv normalizes it or not, against itself', () => {
          const localValidator = new AJV8Validator({});
          const b = rootOf('number');
          for (const [rootId, ownId] of [
            ['https://example.com/a b.json', 'https://example.com/a b.json'],
            ['https://example.com/a b.json', 'https://example.com/a%20b.json'],
            ['https://example.com/a%20b.json', 'https://example.com/a b.json'],
          ]) {
            check(localValidator, { $id: rootId, ...rootOf('string') });
            const own: RJSFSchema = { $id: ownId, type: 'number' };
            expect(localValidator.isValid(own, 1, b)).toBe(true);
            expect(localValidator.isValid(own, 'a', b)).toBe(false);
          }
        });
        it('gives a subschema with an `$id` of its own to the root it is checked against', () => {
          const localValidator = new AJV8Validator({});
          const [a, b] = [rootOf('string'), rootOf('number')];
          const own: RJSFSchema = { $id: 'own', $ref: '#/definitions/v' };
          for (let i = 0; i < 2; i++) {
            expect(localValidator.isValid(own, 'a', a)).toBe(true);
            expect(localValidator.isValid(own, 'a', b)).toBe(false);
            expect(localValidator.isValid(own, 1, b)).toBe(true);
          }
        });
        it('holds alone a root holding an `$id` below its own', () => {
          const localValidator = new AJV8Validator({});
          const [a, b] = [nested('string'), nested('number')];
          for (let i = 0; i < 2; i++) {
            expect(localValidator.isValid({ $ref: 'https://example.com/v.json' }, 'a', a)).toBe(true);
            expect(localValidator.isValid({ $ref: 'https://example.com/v.json' }, 1, b)).toBe(true);
            expect(localValidator.isValid({ $ref: 'https://example.com/v.json' }, 'a', b)).toBe(false);
          }
        });
        it('resolves no `$ref` into a dropped root that held the `$id` it names', () => {
          const localValidator = new AJV8Validator({});
          const without: RJSFSchema = { definitions: { w: { $ref: 'https://example.com/v.json' } } };
          expect(localValidator.isValid({ $ref: 'https://example.com/v.json' }, 'a', nested('string'))).toBe(true);
          expect(localValidator.isValid({ $ref: 'https://example.com/v.json' }, 1, nested('number'))).toBe(true);
          expect(localValidator.isValid({ $ref: '#/definitions/w' }, 1, without)).toBe(false);
        });
        it('holds a root with a fragment `$id` below its own beside another', () => {
          const localValidator = new AJV8Validator({});
          const anchored = (type: 'string' | 'number'): RJSFSchema => ({ definitions: { v: { $id: '#v', type } } });
          const [a, b] = [anchored('string'), anchored('number')];
          const addSchemaSpy = vi.spyOn(localValidator.ajv, 'addSchema');
          for (let i = 0; i < 2; i++) {
            expect(localValidator.isValid({ $ref: '#v' }, 'x', a)).toBe(true);
            expect(localValidator.isValid({ $ref: '#v' }, 1, a)).toBe(false);
            expect(localValidator.isValid({ $ref: '#v' }, 1, b)).toBe(true);
            expect(localValidator.isValid({ $ref: '#v' }, 'x', b)).toBe(false);
          }
          // Each root once, and the `{ $ref }` once under each
          expect(addSchemaSpy).toHaveBeenCalledTimes(4);
        });
        it('replaces a schema added to `ajv` with the `$id` of a root', () => {
          const localValidator = new AJV8Validator({});
          const id = 'https://example.com/r.json';
          localValidator.ajv.addSchema({ type: 'boolean' }, id);
          const root: RJSFSchema = { $id: id, ...rootOf('string') };
          check(localValidator, root);
          expect(localValidator.ajv.getSchema(id)?.schema).toBe(root);
          const equal = structuredClone(root);
          const keeping = new AJV8Validator({});
          keeping.ajv.addSchema(equal, id);
          check(keeping, root);
          expect(keeping.ajv.getSchema(id)?.schema).toBe(equal);
        });
        it('keeps a root registered under the `$id` of a subschema the root kept beside it added', () => {
          const localValidator = new AJV8Validator({});
          const id = 'https://example.com/b.json';
          const b: RJSFSchema = { $id: id, ...rootOf('number') };
          expect(localValidator.isValid({ $id: id, type: 'string' }, 'a', rootOf('string'))).toBe(true);
          check(localValidator, b);
          check(localValidator, rootOf('boolean'));
          expect(localValidator.isValid({ properties: { q: { $ref: '#/definitions/v' } } }, { q: 1 }, b)).toBe(true);
        });
        it('holds two roots with different `$id`s and replaces one with the same `$id`', () => {
          const localValidator = new AJV8Validator({});
          const withId = (id: string, type: 'string' | 'number'): RJSFSchema => ({ $id: id, ...rootOf(type) });
          const [a, b, a2] = [
            withId('https://example.com/a.json', 'string'),
            withId('https://example.com/b.json', 'number'),
            withId('https://example.com/a.json', 'number'),
          ];
          check(localValidator, a);
          check(localValidator, b);
          const addSchemaSpy = vi.spyOn(localValidator.ajv, 'addSchema');
          check(localValidator, a);
          expect(addSchemaSpy).not.toHaveBeenCalled();
          check(localValidator, a2);
          check(localValidator, b);
          check(localValidator, a);
        });
        it('holds two roots whose dialect it rejects', () => {
          const localValidator = new AJV8Validator({});
          const rejected = (type: 'string' | 'number'): RJSFSchema => ({
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            $defs: { v: { type } },
          });
          const [a, b] = [rejected('string'), rejected('number')];
          const addSchemaSpy = vi.spyOn(localValidator.ajv, 'addSchema');
          for (let i = 0; i < 3; i++) {
            expect(localValidator.isValid({ $ref: '#/$defs/v' }, 'a', a)).toBe(true);
            expect(localValidator.isValid({ $ref: '#/$defs/v' }, 1, b)).toBe(true);
            expect(localValidator.isValid({ $ref: '#/$defs/v' }, 'a', b)).toBe(false);
          }
          // Each root rejected and then added unvalidated once, and the `{ $ref }` once under each
          expect(addSchemaSpy).toHaveBeenCalledTimes(6);
        });
        it('drops the root kept when a root it rejects clashes with it', () => {
          const localValidator = new AJV8Validator({});
          const id = 'https://example.com/v.json';
          const kept = rootOf('string');
          expect(localValidator.isValid({ $id: id, type: 'string' }, 'a', kept)).toBe(true);
          const clashing: RJSFSchema = {
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            $defs: { v: { $id: id, type: 'number' } },
          };
          expect(localValidator.isValid({ $ref: id }, 1, clashing)).toBe(true);
          expect(localValidator.isValid({ $ref: id }, 'a', clashing)).toBe(false);
        });
      });
      it('resolves a $ref into a root whose dialect it rejects from the first call on, and registers the next root', () => {
        const localValidator = new AJV8Validator({});
        const rejectedRoot: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $defs: { n: { type: 'object' } },
          type: 'object',
        };
        const nextRoot: RJSFSchema = { definitions: { animal: { const: 'Cat' } } };

        expect(localValidator.isValid({ $ref: '#/$defs/n' }, {}, rejectedRoot)).toBe(true);
        expect(localValidator.isValid({ $ref: '#/$defs/n' }, 'text', rejectedRoot)).toBe(false);
        expect(localValidator.isValid({ $ref: '#/$defs/n' }, {}, rejectedRoot)).toBe(true);
        expect(localValidator.isValid({ $ref: '#/definitions/animal' }, 'Cat', nextRoot)).toBe(true);
        expect(localValidator.isValid({ $ref: '#/definitions/animal' }, 'Dog', nextRoot)).toBe(false);
      });
      it('picks the then of an if that is a $ref into such a root on the first call, so the defaults take it', () => {
        const rootSchema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $defs: { I: { properties: { k: { const: 'x' } } } },
          type: 'object',
          properties: { k: { type: 'string', default: 'x' } },
          if: { $ref: '#/$defs/I' },
          then: { properties: { t: { type: 'string', default: 't' } } },
          else: { properties: { e: { type: 'string', default: 'e' } } },
        };
        const defaults = createSchemaUtils({ validator: new AJV8Validator({}) }, rootSchema).getDefaultFormState(
          rootSchema,
          { k: 'x' },
        );
        expect(defaults).toEqual({ k: 'x', t: 't' });
      });
    });
    it('replaces a root whose $id ends in an empty fragment with an edited root under the same $id', () => {
      const localValidator = new AJV8Validator({});
      const root: RJSFSchema = {
        $id: 'http://example.com/root.json#',
        definitions: { x: { type: 'string' } },
      };
      const edited: RJSFSchema = { ...root, definitions: { x: { type: 'number' } } };
      expect(localValidator.isValid({ $ref: '#/definitions/x' }, 's', root)).toBe(true);
      expect(localValidator.isValid({ $ref: '#/definitions/x' }, 's', edited)).toBe(false);
      expect(localValidator.isValid({ $ref: '#/definitions/x' }, 1, edited)).toBe(true);
    });
    describe('scoring an option whose $id is the base of a relative $ref', () => {
      const pickOptions: RJSFSchema[] = [
        { type: 'object', properties: { other: { type: 'number' } }, required: ['other'] },
        { $ref: '#/definitions/a' },
      ];
      const rootSchema: RJSFSchema = {
        definitions: {
          b: { $id: 'http://example.com/b.json', type: 'string', minLength: 3 },
          a: {
            $id: 'http://example.com/a.json',
            type: 'object',
            properties: { x: { type: 'string', not: { $ref: 'b.json' } } },
          },
        },
        type: 'object',
        properties: { pick: { oneOf: pickOptions } },
      };

      it('resolves the $ref against the option it augments, which the derived $id keeps as its base', () => {
        const schemaUtils = createSchemaUtils({ validator }, rootSchema);
        const retrieved = pickOptions.map((option) => schemaUtils.retrieveSchema(option, {}));

        expect(schemaUtils.getFirstMatchingOption({ x: 'ab' }, retrieved)).toBe(1);
      });
    });
    describe('scoring an option whose $id is the base of a relative $ref to a schema beside the root', () => {
      const ext: RJSFSchema = { $id: 'https://ex.com/schemas/ext.json', type: 'string', minLength: 3 };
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

      it('resolves the $ref against the option it sits in rather than against the root', () => {
        const withExt = new AJV8Validator({
          extenderFn: (ajv: Ajv) => {
            ajv.addSchema(ext);
            return ajv;
          },
        });
        expect(
          createSchemaUtils({ validator: withExt }, rootSchema).getFirstMatchingOption({ s: 'abcd' }, options),
        ).toBe(1);
        expect(withExt.isValid(options[1], { s: 'ab' }, rootSchema)).toBe(false);
      });
    });
    describe('compilation error caching (issue #3933)', () => {
      // AJV 8 registers a schema in its internal cache *before* running meta-schema
      // validation (validateSchema: true by default). When that validation throws (e.g.
      // anyOf: [] violates draft-07's minItems:1 requirement), the broken schema stays
      // cached so subsequent compile calls skip revalidation and silently return no
      // errors. The fix removes the schema from AJV's cache whenever a compilation
      // error occurs so every call correctly produces a validationError.
      it('rawValidation returns a validationError on repeated calls for a schema without $id', () => {
        const v = new AJV8Validator({});
        // Empty anyOf violates the draft-07 meta-schema (minItems: 1).
        // The full-schema case from issue #3933 uses no $id, so AJV caches by object ref.
        const schema: RJSFSchema = {
          type: 'object',
          properties: { foo: { type: 'string', anyOf: [] } },
        };

        const result1 = v.rawValidation(schema, {});
        expect(result1.validationError).toBeInstanceOf(Error);

        const result2 = v.rawValidation(schema, {});
        expect(result2.validationError).toBeInstanceOf(Error);
      });

      it('rawValidation returns a validationError on repeated calls for a schema with $id', () => {
        const v = new AJV8Validator({});
        const schema: RJSFSchema = { $id: 'test-caching-raw-$id', anyOf: [] };

        const result1 = v.rawValidation(schema, {});
        expect(result1.validationError).toBeInstanceOf(Error);

        const result2 = v.rawValidation(schema, {});
        expect(result2.validationError).toBeInstanceOf(Error);
      });

      it.each([null, 5, true, {}])('rawValidation returns a validationError for a schema whose $id is %j', (id) => {
        const v = new AJV8Validator({});
        const schema: RJSFSchema = { type: 'string' };
        Reflect.set(schema, '$id', id);

        expect(v.rawValidation(schema, 'a').validationError).toBeInstanceOf(Error);
        expect(v.rawValidation(schema, 'a').validationError).toBeInstanceOf(Error);
      });

      it('rawValidation returns a validationError when the schema was previously cached by isValid', () => {
        const v = new AJV8Validator({});
        // isValid uses addSchema (no meta-schema validation) so the broken schema
        // ends up in AJV's registry as a compiled always-false validator.  A
        // subsequent rawValidation call must not silently reuse that cached entry.
        const schema: RJSFSchema = {
          $id: 'test-caching-isvalid-cross',
          anyOf: [],
        };
        const rootSchema: RJSFSchema = {};

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);
        v.isValid(schema, {}, rootSchema);
        warnSpy.mockRestore();

        const result = v.rawValidation(schema, {});
        expect(result.validationError).toBeInstanceOf(Error);
      });

      it('isValid returns false consistently when a compilation error occurs', () => {
        const v = new AJV8Validator({});
        // null is not a valid schema – AJV will throw when it tries to compile it.
        const schema = null as unknown as RJSFSchema;
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);

        const result1 = v.isValid(schema, {}, schema);
        const result2 = v.isValid(schema, {}, schema);

        warnSpy.mockRestore();
        expect(result1).toBe(false);
        expect(result2).toBe(false);
      });

      it('rawValidation does not evict a correctly-compiled schema when data evaluation throws', () => {
        // A keyword whose validate() throws during data evaluation (not compilation).
        // The schema is valid and compiles fine; the throw happens when the compiled
        // validator runs against formData.  The fix guards removeSchema with
        // compiledValidator === undefined so only compile-phase failures evict.
        const v = new AJV8Validator({
          extenderFn: (ajv: Ajv) => {
            ajv.addKeyword({
              keyword: 'throwOnValidate',
              schemaType: 'boolean',
              validate: () => {
                throw new Error('keyword threw during data evaluation');
              },
            });
            return ajv;
          },
        });
        const schema = {
          $id: 'test-exec-throw-raw',
          type: 'string',
          throwOnValidate: true,
        } as unknown as RJSFSchema;

        // First call — compiledValidator(formData) throws, so compilationError is set.
        const result = v.rawValidation(schema, 'hello');
        expect(result.validationError).toBeInstanceOf(Error);

        // Schema must still be cached — the execution throw must not have evicted it.
        expect(v.ajv.getSchema('test-exec-throw-raw')).toBeDefined();
      });

      it('isValid does not evict a correctly-compiled schema when data evaluation throws', () => {
        const v = new AJV8Validator({
          extenderFn: (ajv: Ajv) => {
            ajv.addKeyword({
              keyword: 'throwOnValidate',
              schemaType: 'boolean',
              validate: () => {
                throw new Error('keyword threw during data evaluation');
              },
            });
            return ajv;
          },
        });
        const schema = {
          $id: 'test-exec-throw-isvalid',
          type: 'string',
          throwOnValidate: true,
        } as unknown as RJSFSchema;
        const rootSchema: RJSFSchema = {};
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);

        // Execution throw — isValid should return false but NOT evict the schema.
        const result = v.isValid(schema, 'hello', rootSchema);
        expect(result).toBe(false);

        // $id is preserved by withRootIdRefPrefix, so schemaId === schema.$id.
        expect(v.ajv.getSchema('test-exec-throw-isvalid')).toBeDefined();

        warnSpy.mockRestore();
      });
    });
    describe('validator.validateFormData()', () => {
      describe('No custom validate function, single value', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: { type: 'string' },
              [illFormedKey]: { type: 'string' },
            },
          };
          const result = validator.validateFormData({ foo: 42, [illFormedKey]: 41 }, schema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });

        it('should return an error list', () => {
          expect(errors).toHaveLength(2);
          expect(errors[0].message).toEqual('must be string');
          expect(errors[1].message).toEqual('must be string');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema.foo!.__errors).toHaveLength(1);
          expect(errorSchema.foo!.__errors![0]).toEqual('must be string');
          expect(errorSchema[illFormedKey]!.__errors).toHaveLength(1);
          expect(errorSchema[illFormedKey]!.__errors![0]).toEqual('must be string');
        });
      });
      describe('Validating multipleOf with a float', () => {
        let errors: RJSFValidationError[];
        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              price: {
                title: 'Price per task ($)',
                type: 'number',
                multipleOf: 0.01,
                minimum: 0,
              },
            },
          };
          const result = validator.validateFormData({ price: 0.14 }, schema);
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
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              price: {
                title: 'Price per task ($)',
                type: 'number',
                multipleOf: 0.03,
                minimum: 1,
              },
            },
          };
          const result = validator.validateFormData({ price: 0.14 }, schema);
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
        describe('formData is not provided at top level', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1', 'pass2'],
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
              },
            };

            const formData = { pass1: 'a' };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
          });
        });
        describe('formData is not provided for nested child', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                nested: {
                  type: 'object',
                  required: ['pass1', 'pass2'],
                  properties: {
                    pass1: { type: 'string' },
                    pass2: { type: 'string' },
                  },
                },
              },
            };

            const formData = { nested: { pass1: 'a' } };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.nested!.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.nested!.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
          });
        });
      });
      describe('No custom validate function, single additionalProperties value', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            additionalProperties: {
              type: 'string',
            },
          };
          const result = validator.validateFormData({ foo: 42 }, schema);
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
      describe("Doesn't recompile a schema with a specified ID", () => {
        it('Only compiles the schema once', () => {
          const schema: RJSFSchema = {
            $id: 'this-schema-has-an-id',
            type: 'object',
            properties: {
              string: {
                type: 'string',
              },
            },
          };

          const compileSpy = vi.spyOn(validator.ajv, 'compile');
          compileSpy.mockClear();

          // Call validateFormData twice with the same schema
          validator.validateFormData({ string: 'a' }, schema);
          validator.validateFormData({ string: 'b' }, schema);

          expect(compileSpy).toHaveBeenCalledTimes(1);
        });
      });
      describe('TransformErrors', () => {
        let errors: RJSFValidationError[];
        let newErrorMessage: string;
        let transformErrors: Mock;
        let uiSchema: UiSchema;
        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: { type: 'string' },
              [illFormedKey]: { type: 'string' },
            },
          };
          uiSchema = {
            foo: { 'ui:label': false },
          };
          newErrorMessage = 'Better error message';
          transformErrors = vi.fn((errors: RJSFValidationError[]) => [{ ...errors[0], message: newErrorMessage }]);
          const result = validator.validateFormData(
            { foo: 42, [illFormedKey]: 41 },
            schema,
            undefined,
            transformErrors,
            uiSchema,
          );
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
            foo: { 'ui:label': false },
          };

          validate = vi.fn(
            (formData: { pass1?: string; pass2?: string }, errors: FormValidation<{ pass2?: string }>) => {
              if (formData.pass1 !== formData.pass2) {
                errors.pass2?.addError('passwords don`t match.');
              }
              return errors;
            },
          );
        });
        describe('formData is provided', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1', 'pass2'],
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
                foo: { type: 'array', items: { type: 'string' } }, // Adding an array for test coverage
              },
            };
            const formData = { pass1: 'a', pass2: 'b', foo: ['a'] };
            const result = validator.validateFormData(formData, schema, validate, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual('.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual('passwords don`t match.');
          });
          it('validate function was called with uiSchema', () => {
            expect(validate).toHaveBeenCalledWith(expect.any(Object), expect.any(Object), uiSchema, expect.any(Object));
          });
        });
        describe('formData is missing data', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
              },
            };
            const formData = { pass1: 'a' };
            const result = validator.validateFormData(formData, schema, validate);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual('.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual('passwords don`t match.');
          });
        });
        describe('formData does not pass ajv validation', () => {
          let validate: Mock;
          let errorSchema: ErrorSchema;

          beforeAll(() => {
            validate = vi.fn(
              (
                _formData: unknown,
                errors: FormValidation<{ pass1?: string }>,
                _uiSchema?: UiSchema,
                errorSchema?: ErrorSchema<{ pass1: string }>,
              ) => {
                if ((errorSchema?.pass1?.__errors?.length ?? 0) > 0) {
                  errors.pass1?.addError('custom error from customValidate');
                }
                return errors;
              },
            );

            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1'],
              properties: {
                pass1: { type: 'string' },
              },
            };

            const formData = {};
            const result = validator.validateFormData(formData, schema, validate, undefined, {});
            errorSchema = result.errorSchema;
          });

          it('validate function was called with errorSchema', () => {
            expect(validate).toHaveBeenCalledTimes(1);
            const passedErrorSchema = validate.mock.calls[0][3];
            expect(passedErrorSchema).toBeDefined();
            expect(passedErrorSchema.pass1.__errors).toEqual(["must have required property 'pass1'"]);
          });

          it('returns merged errorSchema including customValidate errors', () => {
            expect(errorSchema.pass1!.__errors).toEqual([
              "must have required property 'pass1'",
              'custom error from customValidate',
            ]);
          });
        });
        describe('customValidate returns an array for the items of an array field', () => {
          it("lists its errors and keeps ajv's for the other items", () => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                list: {
                  type: 'array',
                  items: { type: 'object', properties: { name: { type: 'string', minLength: 3 } } },
                },
              },
            };
            const validate = (_formData: unknown, errors: FormValidation): FormValidation => ({
              ...errors,
              list: [{ name: { __errors: ['taken'] } }],
            });
            const result = validator.validateFormData({ list: [{ name: 'abc' }, { name: 'a' }] }, schema, validate);
            expect(result.errorSchema.list).toEqual({
              0: { name: { __errors: ['taken'] } },
              1: { name: { __errors: ['must NOT have fewer than 3 characters'] } },
            });
            expect(result.errors.map(({ stack }) => stack)).toEqual([
              '.list.1.name must NOT have fewer than 3 characters',
              '.list.0.name taken',
            ]);
          });
        });
        describe('uiSchema declares ui:initialValue', () => {
          it('passes customValidate a formData reflecting the ui:initialValue default, matching what the form renders', () => {
            const validate = vi.fn((_formData: unknown, errors: FormValidation) => errors);
            const schema: RJSFSchema = { type: 'object', properties: { country: { type: 'string' } } };
            const uiSchema: UiSchema = { country: { 'ui:initialValue': 'US' } };
            validator.validateFormData({}, schema, validate, undefined, uiSchema);
            expect(validate).toHaveBeenCalledWith({ country: 'US' }, expect.any(Object), uiSchema, expect.any(Object));
          });
        });
      });
      describe('Data-Url validation', () => {
        let schema: RJSFSchema;
        beforeAll(() => {
          schema = {
            type: 'object',
            properties: {
              dataUrlWithName: { type: 'string', format: 'data-url' },
              dataUrlWithoutName: { type: 'string', format: 'data-url' },
            },
          };
        });
        it('Data-Url with name is accepted', () => {
          const formData = {
            dataUrlWithName: 'data:text/plain;name=file1.txt;base64,x=',
          };
          const result = validator.validateFormData(formData, schema);
          expect(result.errors).toHaveLength(0);
        });
        it('Data-Url without name is accepted', () => {
          const formData = {
            dataUrlWithoutName: 'data:text/plain;base64,x=',
          };
          const result = validator.validateFormData(formData, schema);
          expect(result.errors).toHaveLength(0);
        });
      });
      describe('Invalid schema', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: {
                type: 'string',
                required: 'invalid_type_non_array' as unknown as string[],
              },
            },
          };
          const result = validator.validateFormData({ foo: 42 }, schema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });
        it('should return an error list', () => {
          expect(errors).toHaveLength(1);
          expect(errors[0].stack).toEqual('schema is invalid: data/properties/foo/required must be array');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema).toEqual({
            $schema: {
              __errors: ['schema is invalid: data/properties/foo/required must be array'],
            },
          });
        });
      });
    });
  });
  describe('default options, with Ajv2019', () => {
    let validator: AJV8Validator;
    beforeAll(() => {
      validator = new AJV8Validator({ AjvClass: Ajv2019 });
    });
    describe('validator.isValid()', () => {
      it('should return true if the data is valid against the schema', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
          },
        };

        expect(validator.isValid(schema, { foo: 'bar' }, schema)).toBe(true);
      });
      it('should return false if the data is not valid against the schema', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
          },
        };

        expect(validator.isValid(schema, { foo: 12345 }, schema)).toBe(false);
      });
      it('should return false if the schema is invalid', () => {
        const schema: RJSFSchema = 'foobarbaz' as unknown as RJSFSchema;

        const isValid = expectWarn(
          () => validator.isValid(schema, { foo: 'bar' }, schema),
          expect.stringMatching(/^Error encountered compiling schema "\w+":$/),
          expect.any(Error),
        );
        expect(isValid).toBe(false);
      });
      it('should return true if the data is valid against the schema including refs to rootSchema', () => {
        const schema: RJSFSchema = {
          anyOf: [{ $ref: '#/definitions/foo' }],
        };
        const rootSchema: RJSFSchema = {
          definitions: {
            foo: {
              properties: {
                name: { type: 'string' },
              },
            },
          },
        };
        const formData = {
          name: 'John Doe',
        };

        expect(validator.isValid(schema, formData, rootSchema)).toBe(true);
      });
      it('Only compiles the schema once', () => {
        const schema: RJSFSchema = {
          $id: 'schema-id',
        };

        const rootSchema: RJSFSchema = {
          $id: 'root-schema-id',
          type: 'object',
          properties: {
            name: {
              type: 'string',
            },
          },
        };
        const formData = {
          name: 'John Doe',
        };

        const addSchemaSpy = vi.spyOn(validator.ajv, 'addSchema');
        addSchemaSpy.mockClear();

        // Call isValid twice with the same schema
        validator.isValid(schema, formData, rootSchema);
        validator.isValid(schema, formData, rootSchema);

        // Root schema is added twice
        expect(addSchemaSpy).toHaveBeenCalledTimes(2);
        expect(addSchemaSpy).toHaveBeenNthCalledWith(1, expect.objectContaining(rootSchema), rootSchema.$id);
        expect(addSchemaSpy).toHaveBeenNthCalledWith(2, expect.objectContaining(schema), schema.$id);
      });
    });
    describe('validator.validateFormData()', () => {
      describe('No custom validate function, single value', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: { type: 'string' },
              [illFormedKey]: { type: 'string' },
            },
          };
          const result = validator.validateFormData({ foo: 42, [illFormedKey]: 41 }, schema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });

        it('should return an error list', () => {
          expect(errors).toHaveLength(2);
          expect(errors[0].message).toEqual('must be string');
          expect(errors[1].message).toEqual('must be string');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema.foo!.__errors).toHaveLength(1);
          expect(errorSchema.foo!.__errors![0]).toEqual('must be string');
          expect(errorSchema[illFormedKey]!.__errors).toHaveLength(1);
          expect(errorSchema[illFormedKey]!.__errors![0]).toEqual('must be string');
        });
      });
      describe('Validating multipleOf with a float', () => {
        let errors: RJSFValidationError[];
        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              price: {
                title: 'Price per task ($)',
                type: 'number',
                multipleOf: 0.01,
                minimum: 0,
              },
            },
          };
          const result = validator.validateFormData({ price: 0.14 }, schema);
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
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              price: {
                title: 'Price per task ($)',
                type: 'number',
                multipleOf: 0.03,
                minimum: 1,
              },
            },
          };
          const result = validator.validateFormData({ price: 0.14 }, schema);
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
        describe('formData is not provided at top level', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1', 'pass2'],
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
              },
            };

            const formData = { pass1: 'a' };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
          });
        });
        describe('formData is not provided for nested child', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                nested: {
                  type: 'object',
                  required: ['pass1', 'pass2'],
                  properties: {
                    pass1: { type: 'string' },
                    pass2: { type: 'string' },
                  },
                },
              },
            };

            const formData = { nested: { pass1: 'a' } };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.nested!.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.nested!.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
          });
        });
      });
      describe('No custom validate function, single additionalProperties value', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            additionalProperties: {
              type: 'string',
            },
          };
          const result = validator.validateFormData({ foo: 42 }, schema);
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
      describe("Doesn't recompile a schema with a specified ID", () => {
        it('Only compiles the schema once', () => {
          const schema: RJSFSchema = {
            $id: 'this-schema-has-an-id',
            type: 'object',
            properties: {
              string: {
                title: 'String field',
                type: 'string',
              },
            },
          };

          const compileSpy = vi.spyOn(validator.ajv, 'compile');
          compileSpy.mockClear();

          // Call validateFormData twice with the same schema
          validator.validateFormData({ string: 'a' }, schema);
          validator.validateFormData({ string: 'b' }, schema);

          expect(compileSpy).toHaveBeenCalledTimes(1);
        });
      });
      describe('TransformErrors', () => {
        let errors: RJSFValidationError[];
        let newErrorMessage: string;
        let transformErrors: Mock;
        let uiSchema: UiSchema;
        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: { type: 'string' },
              [illFormedKey]: { type: 'string' },
            },
          };
          uiSchema = {
            foo: { 'ui:label': false },
          };
          newErrorMessage = 'Better error message';
          transformErrors = vi.fn((errors: RJSFValidationError[]) => [{ ...errors[0], message: newErrorMessage }]);
          const result = validator.validateFormData(
            { foo: 42, [illFormedKey]: 41 },
            schema,
            undefined,
            transformErrors,
            uiSchema,
          );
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
            foo: { 'ui:label': false },
          };

          validate = vi.fn(
            (formData: { pass1?: string; pass2?: string }, errors: FormValidation<{ pass2?: string }>) => {
              if (formData.pass1 !== formData.pass2) {
                errors.pass2?.addError('passwords don`t match.');
              }
              return errors;
            },
          );
        });
        describe('formData is provided', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1', 'pass2'],
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
                foo: { type: 'array', items: { type: 'string' } }, // Adding an array for test coverage
              },
            };
            const formData = { pass1: 'a', pass2: 'b', foo: ['a'] };
            const result = validator.validateFormData(formData, schema, validate, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual('.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual('passwords don`t match.');
          });
          it('validate function was called with uiSchema', () => {
            expect(validate).toHaveBeenCalledWith(expect.any(Object), expect.any(Object), uiSchema, expect.any(Object));
          });
        });
        describe('formData is missing data', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
              },
            };
            const formData = { pass1: 'a' };
            const result = validator.validateFormData(formData, schema, validate);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual('.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual('passwords don`t match.');
          });
        });
        describe('formData does not pass ajv validation', () => {
          let validate: Mock;
          let errorSchema: ErrorSchema;

          beforeAll(() => {
            validate = vi.fn(
              (
                _formData: unknown,
                errors: FormValidation<{ pass1?: string }>,
                _uiSchema?: UiSchema,
                errorSchema?: ErrorSchema<{ pass1: string }>,
              ) => {
                if ((errorSchema?.pass1?.__errors?.length ?? 0) > 0) {
                  errors.pass1?.addError('custom error from customValidate');
                }
                return errors;
              },
            );

            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1'],
              properties: {
                pass1: { type: 'string' },
              },
            };

            const formData = {};
            const result = validator.validateFormData(formData, schema, validate, undefined, {});
            errorSchema = result.errorSchema;
          });

          it('validate function was called with errorSchema', () => {
            expect(validate).toHaveBeenCalledTimes(1);
            const passedErrorSchema = validate.mock.calls[0][3];
            expect(passedErrorSchema).toBeDefined();
            expect(passedErrorSchema.pass1.__errors).toEqual(["must have required property 'pass1'"]);
          });

          it('returns merged errorSchema including customValidate errors', () => {
            expect(errorSchema.pass1!.__errors).toEqual([
              "must have required property 'pass1'",
              'custom error from customValidate',
            ]);
          });
        });
      });
      describe('Data-Url validation', () => {
        let schema: RJSFSchema;
        beforeAll(() => {
          schema = {
            type: 'object',
            properties: {
              dataUrlWithName: { type: 'string', format: 'data-url' },
              dataUrlWithoutName: { type: 'string', format: 'data-url' },
            },
          };
        });
        it('Data-Url with name is accepted', () => {
          const formData = {
            dataUrlWithName: 'data:text/plain;name=file1.txt;base64,x=',
          };
          const result = validator.validateFormData(formData, schema);
          expect(result.errors).toHaveLength(0);
        });
        it('Data-Url without name is accepted', () => {
          const formData = {
            dataUrlWithoutName: 'data:text/plain;base64,x=',
          };
          const result = validator.validateFormData(formData, schema);
          expect(result.errors).toHaveLength(0);
        });
      });
      describe('Invalid schema', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: {
                type: 'string',
                required: 'invalid_type_non_array' as unknown as string[],
              },
            },
          };
          const result = validator.validateFormData({ foo: 42 }, schema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });
        it('should return an error list', () => {
          expect(errors).toHaveLength(1);
          expect(errors[0].stack).toEqual('schema is invalid: data/properties/foo/required must be array');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema).toEqual({
            $schema: {
              __errors: ['schema is invalid: data/properties/foo/required must be array'],
            },
          });
        });
      });
    });
    it('should name a missing property by the ui:title its schema path leads to, past an array index, under a key Ajv escapes', () => {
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
      const { errors } = validator.validateFormData({ 'a/b %~é': [{}] }, schema, undefined, undefined, uiSchema);
      expect(errors[0].message).toEqual("must have required property 'Full name'");
    });
    it('should file and title the error for a missing property under a key holding `/` or `~` at that key', () => {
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
      const { errors, errorSchema } = validator.validateFormData({ 'a/b~': {} }, schema);
      expect(errors[0].property).toEqual('.a/b~.name');
      expect(errors[0].message).toEqual("must have required property 'Name'");
      expect(errorSchema).toEqual({ 'a/b~': { name: { __errors: ["must have required property 'Name'"] } } });
    });
    describe('validating dependencies without a localizer', () => {
      const titles = { creditCard: 'Credit card', billingAddress: 'Billing address' };
      const titledMessage = "must have property 'Billing address' when property 'Credit card' is present";
      const creditCardSchema = (
        { creditCard, billingAddress }: { creditCard?: string; billingAddress?: string } = {},
        keyword: 'dependentRequired' | 'dependencies' = 'dependentRequired',
      ): RJSFSchema => ({
        type: 'object',
        properties: {
          creditCard: { type: 'number', title: creditCard },
          billingAddress: { type: 'string', title: billingAddress },
        },
        [keyword]: { creditCard: ['billingAddress'] },
      });
      it('should leave the message as Ajv wrote it when no property has a title', () => {
        const { errors, errorSchema } = validator.validateFormData({ creditCard: 1 }, creditCardSchema());
        const errMessage = 'must have property billingAddress when property creditCard is present';
        expect(errors).toHaveLength(1);
        expect(errors[0].message).toEqual(errMessage);
        expect(errors[0].stack).toEqual(errMessage);
        expect(errors[0].title).toEqual('');
        expect(errorSchema).toEqual({ billingAddress: { __errors: [errMessage] } });
      });
      it('should name the properties by their schema titles', () => {
        const { errors, errorSchema } = validator.validateFormData({ creditCard: 1 }, creditCardSchema(titles));
        expect(errors[0].message).toEqual(titledMessage);
        expect(errors[0].stack).toEqual(titledMessage);
        expect(errors[0].title).toEqual('Billing address');
        expect(errors[0].params?.deps).toEqual('billingAddress');
        expect(errorSchema).toEqual({ billingAddress: { __errors: [titledMessage] } });
      });
      it('should title the error by the missing property, not the present one', () => {
        const { errors } = validator.validateFormData(
          { creditCard: 1 },
          creditCardSchema({ creditCard: 'Credit card' }),
        );
        expect(errors[0].message).toEqual("must have property billingAddress when property 'Credit card' is present");
        expect(errors[0].title).toEqual('');
      });
      it('should name the properties by their uiSchema titles, leaving an untitled one bare', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            creditCard: { type: 'number' },
            holderName: { type: 'string' },
            billingAddress: { type: 'string' },
          },
          dependentRequired: { creditCard: ['holderName', 'billingAddress'] },
        };
        const uiSchema: UiSchema = {
          creditCard: { 'ui:title': 'uiSchema Credit card' },
          billingAddress: { 'ui:title': 'uiSchema Billing address' },
        };
        const { errors } = validator.validateFormData({ creditCard: 1 }, schema, undefined, undefined, uiSchema);
        const errMessage =
          "must have properties holderName, 'uiSchema Billing address' when property 'uiSchema Credit card' is present";
        expect(errors.map(({ message, title }) => ({ message, title }))).toEqual([
          { message: errMessage, title: '' },
          { message: errMessage, title: 'uiSchema Billing address' },
        ]);
      });
      it('should name a dependency whose name contains a comma by its title', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            creditCard: { type: 'number', title: 'Credit card' },
            'street, city': { type: 'string', title: 'Address' },
          },
          dependentRequired: { creditCard: ['street, city'] },
        };
        const { errors } = validator.validateFormData({ creditCard: 1 }, schema);
        expect(errors).toHaveLength(1);
        expect(errors[0].message).toEqual("must have property 'Address' when property 'Credit card' is present");
      });
      it('should name the properties of a draft-07 `dependencies` by their titles', () => {
        const { errors } = validator.validateFormData({ creditCard: 1 }, creditCardSchema(titles, 'dependencies'));
        expect(errors[0].name).toEqual('dependencies');
        expect(errors[0].message).toEqual(titledMessage);
      });
      it('should name nested properties by their titles', () => {
        const schema: RJSFSchema = { type: 'object', properties: { payment: creditCardSchema(titles) } };
        const { errors, errorSchema } = validator.validateFormData({ payment: { creditCard: 1 } }, schema);
        expect(errors[0].stack).toEqual(titledMessage);
        expect(errorSchema).toEqual({ payment: { billingAddress: { __errors: [titledMessage] } } });
      });
      it('should not rename a title that matches another property key', () => {
        const { errors } = validator.validateFormData(
          { creditCard: 1 },
          creditCardSchema({ ...titles, creditCard: 'billingAddress' }),
        );
        expect(errors[0].message).toEqual(
          "must have property 'Billing address' when property 'billingAddress' is present",
        );
      });
      it('should name the properties by their titles when Ajv is not verbose', () => {
        const notVerbose = new AJV8Validator({ AjvClass: Ajv2019, ajvOptionsOverrides: { verbose: false } });
        const { errors } = notVerbose.validateFormData({ creditCard: 1 }, creditCardSchema(titles));
        expect(errors[0].message).toEqual(titledMessage);
      });
    });
  });
  describe('default options, with Ajv2020', () => {
    let validator: AJV8Validator;
    beforeAll(() => {
      validator = new AJV8Validator({ AjvClass: Ajv2020 });
    });
    describe('the root `createSchemaUtils()` hands out under a relative base', () => {
      const child = (id: string): RJSFSchema => ({
        $id: id,
        type: 'object',
        properties: { a: { $ref: '#/$defs/x' } },
        $defs: { x: { type: 'string' } },
      });
      it.each([
        ['no', undefined],
        ['a relative', 'schemas/root.json'],
      ])('resolves each `$ref` in a nested resource under a root with %s `$id`', (_, rootId) => {
        const rootSchema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          ...(rootId === undefined ? {} : { $id: rootId }),
          type: 'object',
          properties: {
            c: { $ref: '#/$defs/parent/$defs/child' },
            d: { $ref: '#/$defs/sub' },
            e: { $ref: '#/$defs/x' },
          },
          $defs: {
            parent: { $id: 'nested/parent.json', $defs: { child: child('child.json') } },
            sub: child('sub/child.json'),
            x: { type: 'number' },
          },
        };
        const handedOut = createSchemaUtils({ validator }, rootSchema).getRootSchema();

        const { errors } = validator.validateFormData({ c: { a: 1 }, d: { a: 1 }, e: 'e' }, handedOut);

        expect(errors.map(({ stack }) => stack)).toStrictEqual([
          '.c.a must be string',
          '.d.a must be string',
          '.e must be number',
        ]);
      });
    });
    describe('validator.isValid()', () => {
      it('should return true if the data is valid against the schema', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
          },
        };

        expect(validator.isValid(schema, { foo: 'bar' }, schema)).toBe(true);
      });
      it('should return false if the data is not valid against the schema', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
          },
        };

        expect(validator.isValid(schema, { foo: 12345 }, schema)).toBe(false);
      });
      it('should return false if the schema is invalid', () => {
        const schema: RJSFSchema = 'foobarbaz' as unknown as RJSFSchema;

        const isValid = expectWarn(
          () => validator.isValid(schema, { foo: 'bar' }, schema),
          expect.stringMatching(/^Error encountered compiling schema "\w+":$/),
          expect.any(Error),
        );
        expect(isValid).toBe(false);
      });
      it('checks a schema against a root its dialect rejects, and registers the next root as usual', () => {
        // A draft-07 tuple: under 2020-12 `items` must be a single subschema
        const rejectedRoot: RJSFSchema = { type: 'array', items: [{ type: 'string' }] };
        const condition: RJSFSchema = { properties: { animal: { const: 'Cat' } } };
        const nextRoot: RJSFSchema = { definitions: { animal: { const: 'Cat' } } };

        expect(validator.isValid(condition, { animal: 'Cat' }, rejectedRoot)).toBe(true);
        expect(validator.isValid(condition, { animal: 'Dog' }, rejectedRoot)).toBe(false);
        expect(validator.isValid({ $ref: '#/definitions/animal' }, 'Cat', nextRoot)).toBe(true);
        expect(validator.isValid({ $ref: '#/definitions/animal' }, 'Dog', nextRoot)).toBe(false);
      });
      it('should return true if the data is valid against the schema including refs to rootSchema', () => {
        const schema: RJSFSchema = {
          anyOf: [{ $ref: '#/definitions/foo' }],
        };
        const rootSchema: RJSFSchema = {
          definitions: {
            foo: {
              properties: {
                name: { type: 'string' },
              },
            },
          },
        };
        const formData = {
          name: 'John Doe',
        };

        expect(validator.isValid(schema, formData, rootSchema)).toBe(true);
      });
      it('Only compiles the schema once', () => {
        const schema: RJSFSchema = {
          $id: 'schema-id',
        };

        const rootSchema: RJSFSchema = {
          $id: 'root-schema-id',
          type: 'object',
          properties: {
            name: {
              type: 'string',
            },
          },
        };
        const formData = {
          name: 'John Doe',
        };

        const addSchemaSpy = vi.spyOn(validator.ajv, 'addSchema');
        addSchemaSpy.mockClear();

        // Call isValid twice with the same schema
        validator.isValid(schema, formData, rootSchema);
        validator.isValid(schema, formData, rootSchema);

        // Root schema is added twice
        expect(addSchemaSpy).toHaveBeenCalledTimes(2);
        expect(addSchemaSpy).toHaveBeenNthCalledWith(1, expect.objectContaining(rootSchema), rootSchema.$id);
        expect(addSchemaSpy).toHaveBeenNthCalledWith(2, expect.objectContaining(schema), schema.$id);
      });
    });
    describe('validator.validateFormData()', () => {
      describe('No custom validate function, single value', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: { type: 'string' },
              [illFormedKey]: { type: 'string' },
            },
          };
          const result = validator.validateFormData({ foo: 42, [illFormedKey]: 41 }, schema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });

        it('should return an error list', () => {
          expect(errors).toHaveLength(2);
          expect(errors[0].message).toEqual('must be string');
          expect(errors[1].message).toEqual('must be string');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema.foo!.__errors).toHaveLength(1);
          expect(errorSchema.foo!.__errors![0]).toEqual('must be string');
          expect(errorSchema[illFormedKey]!.__errors).toHaveLength(1);
          expect(errorSchema[illFormedKey]!.__errors![0]).toEqual('must be string');
        });
      });
      describe('Validating multipleOf with a float', () => {
        let errors: RJSFValidationError[];
        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              price: {
                title: 'Price per task ($)',
                type: 'number',
                multipleOf: 0.01,
                minimum: 0,
              },
            },
          };
          const result = validator.validateFormData({ price: 0.14 }, schema);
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
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              price: {
                title: 'Price per task ($)',
                type: 'number',
                multipleOf: 0.03,
                minimum: 1,
              },
            },
          };
          const result = validator.validateFormData({ price: 0.14 }, schema);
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
        describe('formData is not provided at top level', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1', 'pass2'],
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
              },
            };

            const formData = { pass1: 'a' };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
          });
        });
        describe('formData is not provided for nested child', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                nested: {
                  type: 'object',
                  required: ['pass1', 'pass2'],
                  properties: {
                    pass1: { type: 'string' },
                    pass2: { type: 'string' },
                  },
                },
              },
            };

            const formData = { nested: { pass1: 'a' } };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual("must have required property 'pass2'");
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.nested!.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.nested!.pass2!.__errors![0]).toEqual("must have required property 'pass2'");
          });
        });
        describe('title is in validation messages at the top level', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['firstName', 'lastName'],
              properties: {
                firstName: { title: 'First Name', type: 'string' },
                lastName: { title: 'Last Name', type: 'string' },
                numberOfChildren: {
                  title: 'Number of children',
                  type: 'string',
                  pattern: '\\d+',
                },
              },
            };

            const formData = { firstName: 'a', numberOfChildren: 'aa' };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual([
              "must have required property 'Last Name'",
              '\'Number of children\' must match pattern "\\d+"',
            ]);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.lastName!.__errors).toHaveLength(1);
            expect(errorSchema.lastName!.__errors![0]).toEqual("must have required property 'Last Name'");

            expect(errorSchema.numberOfChildren!.__errors).toHaveLength(1);
            expect(errorSchema.numberOfChildren!.__errors![0]).toEqual('must match pattern "\\d+"');
          });
        });
        describe('title is in validation messages at the top level, with an allOf', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                animal: {
                  title: 'My animal',
                  enum: ['Cat', 'Fish'],
                },
              },
              allOf: [
                {
                  required: ['animal'],
                },
              ],
            };

            const formData = {};
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);

            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual(["must have required property 'My animal'"]);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.animal!.__errors).toHaveLength(1);
            expect(errorSchema.animal!.__errors![0]).toEqual("must have required property 'My animal'");
          });
        });
        describe('title is in validation messages at the top level, with if-then-else', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                hasPet: { type: 'boolean' },
                animal: {
                  title: 'My animal',
                  enum: ['Cat', 'Fish'],
                },
              },
              if: {
                properties: { hasPet: { const: true } },
                required: ['hasPet'],
              },
              then: {
                required: ['animal'],
              },
            };

            const formData = { hasPet: true };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual(["must have required property 'My animal'", 'must match "then" schema']);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.animal!.__errors).toHaveLength(1);
            expect(errorSchema.animal!.__errors![0]).toEqual("must have required property 'My animal'");
          });
        });
        describe('title is in validation messages at the top level, with an allOf, uiSchema title', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                animal: {
                  title: 'My animal',
                  enum: ['Cat', 'Fish'],
                },
              },
              allOf: [
                {
                  required: ['animal'],
                },
              ],
            };
            const uiSchema: UiSchema = {
              animal: {
                'ui:title': 'My animal uiSchema',
              },
            };

            const formData = {};
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);

            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual(["must have required property 'My animal uiSchema'"]);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.animal!.__errors).toHaveLength(1);
            expect(errorSchema.animal!.__errors![0]).toEqual("must have required property 'My animal uiSchema'");
          });
        });
        describe('title is in validation messages at the top level, with if-then-else', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                hasPet: { type: 'boolean' },
                animal: {
                  title: 'My animal',
                  enum: ['Cat', 'Fish'],
                },
              },
              if: {
                properties: { hasPet: { const: true } },
                required: ['hasPet'],
              },
              then: {
                required: ['animal'],
              },
            };
            const uiSchema: UiSchema = {
              animal: {
                'ui:title': 'My animal uiSchema',
              },
            };

            const formData = { hasPet: true };
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual(["must have required property 'My animal uiSchema'", 'must match "then" schema']);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.animal!.__errors).toHaveLength(1);
            expect(errorSchema.animal!.__errors![0]).toEqual("must have required property 'My animal uiSchema'");
          });
        });
        describe('title is in validation message with a nested child', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                nested: {
                  type: 'object',
                  required: ['firstName', 'lastName'],
                  properties: {
                    firstName: { type: 'string', title: 'First Name' },
                    lastName: { type: 'string', title: 'Last Name' },
                    numberOfChildren: {
                      title: 'Number of children',
                      type: 'string',
                      pattern: '\\d+',
                    },
                  },
                },
              },
            };

            const formData = {
              nested: { firstName: 'a', numberOfChildren: 'aa' },
            };
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);
            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual([
              "must have required property 'Last Name'",
              '\'Number of children\' must match pattern "\\d+"',
            ]);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.nested!.lastName!.__errors).toHaveLength(1);
            expect(errorSchema.nested!.lastName!.__errors![0]).toEqual("must have required property 'Last Name'");

            expect(errorSchema.nested!.numberOfChildren!.__errors).toHaveLength(1);
            expect(errorSchema.nested!.numberOfChildren!.__errors![0]).toEqual('must match pattern "\\d+"');
          });
        });
        describe('title is in validation message when it is in the uiSchema ui:title field', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['firstName', 'lastName'],
              properties: {
                firstName: { title: 'First Name', type: 'string' },
                lastName: { title: 'Last Name', type: 'string' },
                numberOfChildren: {
                  title: 'Number of children',
                  type: 'string',
                  pattern: '\\d+',
                },
              },
            };
            const uiSchema: UiSchema = {
              lastName: {
                'ui:title': 'uiSchema Last Name',
              },
              numberOfChildren: {
                'ui:title': 'uiSchema Number of children',
              },
            };

            const formData = { firstName: 'a', numberOfChildren: 'aa' };
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual([
              "must have required property 'uiSchema Last Name'",
              '\'uiSchema Number of children\' must match pattern "\\d+"',
            ]);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.lastName!.__errors).toHaveLength(1);
            expect(errorSchema.lastName!.__errors![0]).toEqual("must have required property 'uiSchema Last Name'");

            expect(errorSchema.numberOfChildren!.__errors).toHaveLength(1);
            expect(errorSchema.numberOfChildren!.__errors![0]).toEqual('must match pattern "\\d+"');
          });
        });
        describe('title is in validation message when it is in the uiSchema ui:title field with anyOf', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              anyOf: [
                {
                  type: 'object',
                  required: ['firstName', 'lastName'],
                  properties: {
                    firstName: { type: 'string', title: 'First Name' },
                    lastName: { type: 'string', title: 'Last Name' },
                  },
                },
              ],
            };
            const uiSchema: UiSchema = {
              anyOf: [
                {
                  firstName: {
                    'ui:title': 'uiSchema First Name',
                  },
                  lastName: {
                    'ui:title': 'uiSchema Last Name',
                  },
                },
              ],
            };

            const formData = { firstName: 'a' };
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const expected = ["must have required property 'uiSchema Last Name'", 'must match a schema in anyOf'];

            const messages = errors.map((e) => e.message);
            expect(messages).toEqual(expected);

            const stack = errors.map((e) => e.stack);
            expect(stack).toEqual(expected);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.lastName!.__errors).toHaveLength(1);
            expect(errorSchema.lastName!.__errors![0]).toEqual("must have required property 'uiSchema Last Name'");

            expect(errorSchema.__errors).toHaveLength(1);
            expect(errorSchema.__errors![0]).toEqual('must match a schema in anyOf');
          });
        });
        describe('title is in validation message when it is in the uiSchema ui:title field with oneOf', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              oneOf: [
                {
                  type: 'object',
                  required: ['firstName', 'lastName'],
                  properties: {
                    firstName: { type: 'string', title: 'First Name' },
                    lastName: { type: 'string', title: 'Last Name' },
                  },
                },
              ],
            };
            const uiSchema: UiSchema = {
              oneOf: [
                {
                  firstName: {
                    'ui:title': 'uiSchema First Name',
                  },
                  lastName: {
                    'ui:title': 'uiSchema Last Name',
                  },
                },
              ],
            };

            const formData = { firstName: 'a' };
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const expected = [
              "must have required property 'uiSchema Last Name'",
              'must match exactly one schema in oneOf',
            ];

            const messages = errors.map((e) => e.message);
            expect(messages).toEqual(expected);

            const stack = errors.map((e) => e.stack);
            expect(stack).toEqual(expected);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.lastName!.__errors).toHaveLength(1);
            expect(errorSchema.lastName!.__errors![0]).toEqual("must have required property 'uiSchema Last Name'");

            expect(errorSchema.__errors).toHaveLength(1);
            expect(errorSchema.__errors![0]).toEqual('must match exactly one schema in oneOf');
          });
        });
        describe('ui:title is in validation message when it is defined in referrer', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              definitions: {
                address: {
                  type: 'object',
                  properties: {
                    streetAddress: { type: 'string' },
                    city: { type: 'string' },
                    state: { type: 'string' },
                  },
                  required: ['streetAddress', 'city', 'state'],
                },
              },
              type: 'object',
              required: ['billingAddress', 'shippingAddress'],
              properties: {
                billingAddress: {
                  $ref: '#/definitions/address',
                },
                shippingAddress: {
                  $ref: '#/definitions/address',
                },
              },
            };
            const uiSchema: UiSchema = {
              billingAddress: {
                'ui:title': 'uiSchema Billing Address',
              },
              shippingAddress: {
                city: {
                  'ui:title': 'uiSchema City',
                },
              },
            };

            const formData = {
              shippingAddress: {
                streetAddress: 'El Camino Real',
                state: 'California',
              },
            };
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const expected = [
              "must have required property 'uiSchema Billing Address'",
              "must have required property 'uiSchema City'",
            ];

            const messages = errors.map((e) => e.message);
            expect(messages).toEqual(expected);

            const stack = errors.map((e) => e.stack);
            expect(stack).toEqual(expected);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.billingAddress!.__errors).toHaveLength(1);
            expect(errorSchema.billingAddress!.__errors![0]).toEqual(
              "must have required property 'uiSchema Billing Address'",
            );

            expect(errorSchema.shippingAddress!.city!.__errors).toHaveLength(1);
            expect(errorSchema.shippingAddress!.city!.__errors![0]).toEqual(
              "must have required property 'uiSchema City'",
            );
          });
        });
        describe("ui:title under uiSchema.definitions isn't in validation message, as the form doesn't label a field with it", () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              definitions: {
                address: {
                  type: 'object',
                  properties: {
                    streetAddress: { type: 'string' },
                    city: { type: 'string' },
                    state: { type: 'string' },
                  },
                  required: ['streetAddress', 'city', 'state'],
                },
              },
              type: 'object',
              required: ['billingAddress', 'shippingAddress'],
              properties: {
                billingAddress: {
                  $ref: '#/definitions/address',
                },
                shippingAddress: {
                  $ref: '#/definitions/address',
                },
              },
            };
            const uiSchema: UiSchema = {
              definitions: {
                address: {
                  city: {
                    'ui:title': 'uiSchema City',
                  },
                },
              },
              billingAddress: {
                'ui:title': 'uiSchema Billing Address',
              },
            };

            const formData = {
              shippingAddress: {
                streetAddress: 'El Camino Real',
                state: 'California',
              },
            };
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const expected = [
              "must have required property 'uiSchema Billing Address'",
              "must have required property 'city'",
            ];

            const messages = errors.map((e) => e.message);
            expect(messages).toEqual(expected);

            const stack = errors.map((e) => e.stack);
            expect(stack).toEqual(expected);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.billingAddress!.__errors).toHaveLength(1);
            expect(errorSchema.billingAddress!.__errors![0]).toEqual(
              "must have required property 'uiSchema Billing Address'",
            );

            expect(errorSchema.shippingAddress!.city!.__errors).toHaveLength(1);
            expect(errorSchema.shippingAddress!.city!.__errors![0]).toEqual("must have required property 'city'");
          });
        });
        describe('uiSchema title in validation when defined in nested field', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                nested: {
                  type: 'object',
                  required: ['firstName', 'lastName'],
                  properties: {
                    firstName: { type: 'string', title: 'First Name' },
                    lastName: { type: 'string', title: 'Last Name' },
                    numberOfChildren: {
                      title: 'Number of children',
                      type: 'string',
                      pattern: '\\d+',
                    },
                  },
                },
              },
            };
            const uiSchema: UiSchema = {
              nested: {
                lastName: {
                  'ui:title': 'uiSchema Last Name',
                },
                numberOfChildren: {
                  'ui:title': 'uiSchema Number of children',
                },
              },
            };

            const formData = {
              nested: { firstName: 'a', numberOfChildren: 'aa' },
            };
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);
            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual([
              "must have required property 'uiSchema Last Name'",
              '\'uiSchema Number of children\' must match pattern "\\d+"',
            ]);
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.nested!.lastName!.__errors).toHaveLength(1);
            expect(errorSchema.nested!.lastName!.__errors![0]).toEqual(
              "must have required property 'uiSchema Last Name'",
            );

            expect(errorSchema.nested!.numberOfChildren!.__errors).toHaveLength(1);
            expect(errorSchema.nested!.numberOfChildren!.__errors![0]).toEqual('must match pattern "\\d+"');
          });
        });
        describe('replace the error message field with schema property title', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['a', 'r'],
              properties: {
                a: { title: 'First Name', type: 'string' },
                r: { title: 'Last Name', type: 'string' },
              },
            };

            const formData = {};
            const result = validator.validateFormData(formData, schema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);

            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual([
              "must have required property 'First Name'",
              "must have required property 'Last Name'",
            ]);
          });
        });
        describe('replace the error message field with uiSchema property title', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['a', 'r'],
              properties: {
                a: { type: 'string', title: 'First Name' },
                r: { type: 'string', title: 'Last Name' },
              },
            };
            const uiSchema: UiSchema = {
              a: {
                'ui:title': 'uiSchema First Name',
              },
              r: {
                'ui:title': 'uiSchema Last Name',
              },
            };

            const formData = {};
            const result = validator.validateFormData(formData, schema, undefined, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(2);
            const stack = errors.map((e) => e.stack);

            expect(stack).toEqual([
              "must have required property 'uiSchema First Name'",
              "must have required property 'uiSchema Last Name'",
            ]);
          });
        });
      });
      describe('No custom validate function, single additionalProperties value', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            additionalProperties: {
              type: 'string',
            },
          };
          const result = validator.validateFormData({ foo: 42 }, schema);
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
      describe("Doesn't recompile a schema with a specified ID", () => {
        it('Only compiles the schema once', () => {
          const schema: RJSFSchema = {
            $id: 'this-schema-has-an-id',
            type: 'object',
            properties: {
              string: {
                title: 'String field',
                type: 'string',
              },
            },
          };

          const compileSpy = vi.spyOn(validator.ajv, 'compile');
          compileSpy.mockClear();

          // Call validateFormData twice with the same schema
          validator.validateFormData({ string: 'a' }, schema);
          validator.validateFormData({ string: 'b' }, schema);

          expect(compileSpy).toHaveBeenCalledTimes(1);
        });
      });
      describe('TransformErrors', () => {
        let errors: RJSFValidationError[];
        let newErrorMessage: string;
        let transformErrors: Mock;
        let uiSchema: UiSchema;
        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: { type: 'string' },
              [illFormedKey]: { type: 'string' },
            },
          };
          uiSchema = {
            foo: { 'ui:label': false },
          };
          newErrorMessage = 'Better error message';
          transformErrors = vi.fn((errors: RJSFValidationError[]) => [{ ...errors[0], message: newErrorMessage }]);
          const result = validator.validateFormData(
            { foo: 42, [illFormedKey]: 41 },
            schema,
            undefined,
            transformErrors,
            uiSchema,
          );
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
            foo: { 'ui:label': false },
          };

          validate = vi.fn(
            (formData: { pass1?: string; pass2?: string }, errors: FormValidation<{ pass2?: string }>) => {
              if (formData.pass1 !== formData.pass2) {
                errors.pass2?.addError('passwords don`t match.');
              }
              return errors;
            },
          );
        });
        describe('formData is provided', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1', 'pass2'],
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
                foo: { type: 'array', items: { type: 'string' } }, // Adding an array for test coverage
              },
            };
            const formData = { pass1: 'a', pass2: 'b', foo: ['a'] };
            const result = validator.validateFormData(formData, schema, validate, undefined, uiSchema);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual('.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual('passwords don`t match.');
          });
          it('validate function was called with uiSchema', () => {
            expect(validate).toHaveBeenCalledWith(expect.any(Object), expect.any(Object), uiSchema, expect.any(Object));
          });
        });
        describe('formData is missing data', () => {
          beforeAll(() => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                pass1: { type: 'string' },
                pass2: { type: 'string' },
              },
            };
            const formData = { pass1: 'a' };
            const result = validator.validateFormData(formData, schema, validate);
            errors = result.errors;
            errorSchema = result.errorSchema;
          });
          it('should return an error list', () => {
            expect(errors).toHaveLength(1);
            expect(errors[0].stack).toEqual('.pass2 passwords don`t match.');
          });
          it('should return an errorSchema', () => {
            expect(errorSchema.pass2!.__errors).toHaveLength(1);
            expect(errorSchema.pass2!.__errors![0]).toEqual('passwords don`t match.');
          });
        });
        describe('formData does not pass ajv validation', () => {
          let validate: Mock;
          let errorSchema: ErrorSchema;

          beforeAll(() => {
            validate = vi.fn(
              (
                _formData: unknown,
                errors: FormValidation<{ pass1?: string }>,
                _uiSchema?: UiSchema,
                errorSchema?: ErrorSchema<{ pass1: string }>,
              ) => {
                if ((errorSchema?.pass1?.__errors?.length ?? 0) > 0) {
                  errors.pass1?.addError('custom error from customValidate');
                }
                return errors;
              },
            );

            const schema: RJSFSchema = {
              type: 'object',
              required: ['pass1'],
              properties: {
                pass1: { type: 'string' },
              },
            };

            const formData = {};
            const result = validator.validateFormData(formData, schema, validate, undefined, {});
            errorSchema = result.errorSchema;
          });

          it('validate function was called with errorSchema', () => {
            expect(validate).toHaveBeenCalledTimes(1);
            const passedErrorSchema = validate.mock.calls[0][3];
            expect(passedErrorSchema).toBeDefined();
            expect(passedErrorSchema.pass1.__errors).toEqual(["must have required property 'pass1'"]);
          });

          it('returns merged errorSchema including customValidate errors', () => {
            expect(errorSchema.pass1!.__errors).toEqual([
              "must have required property 'pass1'",
              'custom error from customValidate',
            ]);
          });
        });
      });
      describe('Data-Url validation', () => {
        let schema: RJSFSchema;
        beforeAll(() => {
          schema = {
            type: 'object',
            properties: {
              dataUrlWithName: { type: 'string', format: 'data-url' },
              dataUrlWithoutName: { type: 'string', format: 'data-url' },
            },
          };
        });
        it('Data-Url with name is accepted', () => {
          const formData = {
            dataUrlWithName: 'data:text/plain;name=file1.txt;base64,x=',
          };
          const result = validator.validateFormData(formData, schema);
          expect(result.errors).toHaveLength(0);
        });
        it('Data-Url without name is accepted', () => {
          const formData = {
            dataUrlWithoutName: 'data:text/plain;base64,x=',
          };
          const result = validator.validateFormData(formData, schema);
          expect(result.errors).toHaveLength(0);
        });
      });
      describe('Invalid schema', () => {
        let errors: RJSFValidationError[];
        let errorSchema: ErrorSchema;

        beforeAll(() => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              foo: {
                type: 'string',
                required: 'invalid_type_non_array' as unknown as string[],
              },
            },
          };
          const result = validator.validateFormData({ foo: 42 }, schema);
          errors = result.errors;
          errorSchema = result.errorSchema;
        });
        it('should return an error list', () => {
          expect(errors).toHaveLength(1);
          expect(errors[0].stack).toEqual('schema is invalid: data/properties/foo/required must be array');
        });
        it('should return an errorSchema', () => {
          expect(errorSchema).toEqual({
            $schema: {
              __errors: ['schema is invalid: data/properties/foo/required must be array'],
            },
          });
        });
      });
    });
  });
  describe('validator.validateFormData(), custom options, and localizer', () => {
    let validator: AJV8Validator;
    let schema: RJSFSchema;
    let localizer: Localizer;
    beforeAll(() => {
      localizer = vi.fn().mockImplementation(noop);
      validator = new AJV8Validator({}, localizer);
      schema = {
        $ref: '#/definitions/Dataset',
        $schema: 'http://json-schema.org/draft-06/schema#',
        definitions: {
          Dataset: {
            properties: {
              datasetId: {
                pattern: '\\d+',
                type: 'string',
              },
            },
            required: ['datasetId'],
            type: 'object',
          },
        },
      };
    });
    it('should return a validation error about meta schema when meta schema is not defined', () => {
      const errors = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
      const errMessage =
        'This validator does not support the schema\'s "$schema", "http://json-schema.org/draft-06/schema#". Pass its meta-schema in the "additionalMetaSchemas" option.';
      expect(errors.errors).toEqual([{ stack: errMessage }]);
      expect(errors.errorSchema).toEqual({
        $schema: { __errors: [errMessage] },
      });
      expect(localizer).not.toHaveBeenCalled();
    });
    describe('validating using single custom meta schema', () => {
      let errors: RJSFValidationError[];
      beforeAll(() => {
        vi.mocked(localizer).mockClear();
        validator = new AJV8Validator(
          {
            additionalMetaSchemas: [metaSchemaDraft6],
          },
          localizer,
        );
        const result = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
        errors = result.errors;
      });
      it('should return 1 error about formData', () => {
        expect(errors).toHaveLength(1);
      });
      it('has a pattern match validation error about formData', () => {
        expect(errors[0].stack).toEqual('.datasetId must match pattern "\\d+"');
      });
      it('localizer was called with the errors', () => {
        expect(localizer).toHaveBeenCalledWith([
          {
            data: 'some kind of text',
            instancePath: '/datasetId',
            keyword: 'pattern',
            message: 'must match pattern "\\d+"',
            params: { pattern: '\\d+' },
            parentSchema: {
              pattern: '\\d+',
              type: 'string',
            },
            schema: '\\d+',
            schemaPath: '#/definitions/Dataset/properties/datasetId/pattern',
          },
        ]);
      });
    });
    describe('validating using several custom meta schemas', () => {
      let errors: RJSFValidationError[];

      beforeAll(() => {
        validator = new AJV8Validator({
          additionalMetaSchemas: [metaSchemaDraft6],
        });
        const result = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
        errors = result.errors;
      });
      it('should return 1 error about formData', () => {
        expect(errors).toHaveLength(1);
      });
      it('has a pattern match validation error about formData', () => {
        expect(errors[0].stack).toEqual('.datasetId must match pattern "\\d+"');
      });
    });
    describe('validating using custom string formats', () => {
      let validator: ValidatorType;
      let schema: RJSFSchema;
      beforeAll(() => {
        validator = new AJV8Validator({});
        schema = {
          type: 'object',
          properties: {
            phone: {
              type: 'string',
              format: 'phone-us',
            },
          },
        };
      });
      it('should not return a validation error if unknown string format is used', () => {
        const result = expectWarn(
          () => validator.validateFormData({ phone: '800.555.2368' }, schema),
          expect.stringContaining('unknown format'),
        );
        expect(result.errors).toHaveLength(0);
      });
      describe('validating using a custom formats', () => {
        let errors: RJSFValidationError[];

        beforeAll(() => {
          validator = new AJV8Validator({
            customFormats: {
              'phone-us': /\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}$/,
              'area-code': /\d{3}/,
            },
          });
          const result = validator.validateFormData({ phone: '800.555.2368' }, schema);
          errors = result.errors;
        });
        it('should return 1 error about formData', () => {
          expect(errors).toHaveLength(1);
        });
        it('should return a validation error about formData', () => {
          expect(errors[0].stack).toEqual('.phone must match format "phone-us"');
        });
        describe('prop updates with new custom formats are accepted', () => {
          beforeAll(() => {
            const result = validator.validateFormData(
              { phone: 'abc' },
              {
                type: 'object',
                properties: {
                  phone: {
                    type: 'string',
                    format: 'area-code',
                  },
                },
              },
            );
            errors = result.errors;
          });

          it('should return 1 error about formData', () => {
            expect(errors).toHaveLength(1);
          });
          it('should return a validation error about formData', () => {
            expect(errors[0].stack).toEqual('.phone must match format "area-code"');
          });
        });
      });
    });
    describe('validating required fields with localizer', () => {
      beforeAll(() => {
        localizer = vi.fn().mockImplementation(noop);
        validator = new AJV8Validator({}, localizer);
        schema = {
          type: 'object',
          required: ['a'],
          properties: {
            a: {
              type: 'string',
              title: 'A',
            },
          },
        };
      });
      it('should enclose missing properties with quotes', () => {
        const errors = validator.validateFormData({}, schema);
        const errMessage = "must have required property 'A'";
        expect(errors.errors[0].message).toEqual(errMessage);
        expect(errors.errors[0].stack).toEqual(errMessage);
        expect(errors.errorSchema).toEqual({
          a: { __errors: [errMessage] },
        });
        expect(errors.errors[0].params?.missingProperty).toEqual('a');
      });
      it('should handle the case when errors are not present', () => {
        const errors = validator.validateFormData({ a: 'some kind of text' }, schema);
        expect(errors.errors).toHaveLength(0);
      });
    });
  });
  describe('validator.validateFormData(), custom options, localizer and Ajv2019', () => {
    let validator: AJV8Validator;
    let schema: RJSFSchema;
    let localizer: Localizer;
    beforeAll(() => {
      localizer = vi.fn().mockImplementation(noop);
      validator = new AJV8Validator({ AjvClass: Ajv2019 }, localizer);
      schema = {
        $ref: '#/definitions/Dataset',
        $schema: 'http://json-schema.org/draft-06/schema#',
        definitions: {
          Dataset: {
            properties: {
              datasetId: {
                pattern: '\\d+',
                type: 'string',
              },
            },
            required: ['datasetId'],
            type: 'object',
          },
        },
      };
    });
    it('should return a validation error about meta schema when meta schema is not defined', () => {
      const errors = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
      const errMessage =
        'This validator does not support the schema\'s "$schema", "http://json-schema.org/draft-06/schema#". Pass its meta-schema in the "additionalMetaSchemas" option.';
      expect(errors.errors).toEqual([{ stack: errMessage }]);
      expect(errors.errorSchema).toEqual({
        $schema: { __errors: [errMessage] },
      });
      expect(localizer).not.toHaveBeenCalled();
    });
    describe('validating using single custom meta schema', () => {
      let errors: RJSFValidationError[];
      beforeAll(() => {
        vi.mocked(localizer).mockClear();
        validator = new AJV8Validator(
          {
            additionalMetaSchemas: [metaSchemaDraft6],
            AjvClass: Ajv2019,
          },
          localizer,
        );
        const result = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
        errors = result.errors;
      });
      it('should return 1 error about formData', () => {
        expect(errors).toHaveLength(1);
      });
      it('has a pattern match validation error about formData', () => {
        expect(errors[0].stack).toEqual('.datasetId must match pattern "\\d+"');
      });
      it('localizer was called with the errors', () => {
        expect(localizer).toHaveBeenCalledWith([
          {
            data: 'some kind of text',
            instancePath: '/datasetId',
            keyword: 'pattern',
            message: 'must match pattern "\\d+"',
            params: { pattern: '\\d+' },
            parentSchema: {
              pattern: '\\d+',
              type: 'string',
            },
            schema: '\\d+',
            schemaPath: '#/definitions/Dataset/properties/datasetId/pattern',
          },
        ]);
      });
    });
    describe('validating using several custom meta schemas', () => {
      let errors: RJSFValidationError[];

      beforeAll(() => {
        validator = new AJV8Validator({
          additionalMetaSchemas: [metaSchemaDraft6],
          AjvClass: Ajv2019,
        });
        const result = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
        errors = result.errors;
      });
      it('should return 1 error about formData', () => {
        expect(errors).toHaveLength(1);
      });
      it('has a pattern match validation error about formData', () => {
        expect(errors[0].stack).toEqual('.datasetId must match pattern "\\d+"');
      });
    });
    describe('validating using custom string formats', () => {
      let validator: ValidatorType;
      let schema: RJSFSchema;
      beforeAll(() => {
        validator = new AJV8Validator({ AjvClass: Ajv2019 });
        schema = {
          type: 'object',
          properties: {
            phone: {
              type: 'string',
              format: 'phone-us',
            },
          },
        };
      });
      it('should not return a validation error if unknown string format is used', () => {
        const result = expectWarn(
          () => validator.validateFormData({ phone: '800.555.2368' }, schema),
          expect.stringContaining('unknown format'),
        );
        expect(result.errors).toHaveLength(0);
      });
      describe('validating using a custom formats', () => {
        let errors: RJSFValidationError[];

        beforeAll(() => {
          validator = new AJV8Validator({
            customFormats: {
              'phone-us': /\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}$/,
              'area-code': /\d{3}/,
            },
          });
          const result = validator.validateFormData({ phone: '800.555.2368' }, schema);
          errors = result.errors;
        });
        it('should return 1 error about formData', () => {
          expect(errors).toHaveLength(1);
        });
        it('should return a validation error about formData', () => {
          expect(errors[0].stack).toEqual('.phone must match format "phone-us"');
        });
        describe('prop updates with new custom formats are accepted', () => {
          beforeAll(() => {
            const result = validator.validateFormData(
              { phone: 'abc' },
              {
                type: 'object',
                properties: {
                  phone: {
                    type: 'string',
                    format: 'area-code',
                  },
                },
              },
            );
            errors = result.errors;
          });

          it('should return 1 error about formData', () => {
            expect(errors).toHaveLength(1);
          });
          it('should return a validation error about formData', () => {
            expect(errors[0].stack).toEqual('.phone must match format "area-code"');
          });
        });
      });
    });
    describe('validating dependencies', () => {
      beforeAll(() => {
        validator = new AJV8Validator({ AjvClass: Ajv2019 }, ajvI18n.en);
      });
      it('should return an error when a dependent is missing', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: {
              type: 'number',
            },
            billingAddress: {
              type: 'string',
            },
          },
          dependentRequired: {
            creditCard: ['billingAddress'],
          },
        };
        const errors = validator.validateFormData({ creditCard: 1234567890 }, schema);
        const errMessage = "must have property 'billingAddress' when property 'creditCard' is present";
        expect(errors.errors[0].message).toEqual(errMessage);
        expect(errors.errors[0].stack).toEqual(errMessage);
        expect(errors.errorSchema).toEqual({
          billingAddress: {
            __errors: [errMessage],
          },
        });
        expect(errors.errors[0].params?.deps).toEqual('billingAddress');
      });
      it('should return an error when multiple dependents are missing', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: {
              type: 'number',
            },
            holderName: {
              type: 'string',
            },
            billingAddress: {
              type: 'string',
            },
          },
          dependentRequired: {
            creditCard: ['holderName', 'billingAddress'],
          },
        };
        const errors = validator.validateFormData({ creditCard: 1234567890 }, schema);
        const errMessage = "must have properties 'holderName', 'billingAddress' when property 'creditCard' is present";
        expect(errors.errors[0].message).toEqual(errMessage);
        expect(errors.errors[0].stack).toEqual(errMessage);
        expect(errors.errorSchema).toEqual({
          billingAddress: {
            __errors: [errMessage],
          },
          holderName: {
            __errors: [errMessage],
          },
        });
        expect(errors.errors[0].params?.deps).toEqual('holderName, billingAddress');
      });
      it('should return an error with title when a dependent is missing', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: {
              type: 'number',
              title: 'Credit card',
            },
            billingAddress: {
              type: 'string',
              title: 'Billing address',
            },
          },
          dependentRequired: {
            creditCard: ['billingAddress'],
          },
        };
        const errors = validator.validateFormData({ creditCard: 1234567890 }, schema);
        const errMessage = "must have property 'Billing address' when property 'Credit card' is present";
        expect(errors.errors[0].message).toEqual(errMessage);
        expect(errors.errors[0].stack).toEqual(errMessage);
        expect(errors.errorSchema).toEqual({
          billingAddress: {
            __errors: [errMessage],
          },
        });
        expect(errors.errors[0].params?.deps).toEqual('billingAddress');
      });
      it('should return an error with titles when multiple dependents are missing', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: {
              type: 'number',
              title: 'Credit card',
            },
            holderName: {
              type: 'string',
              title: 'Holder name',
            },
            billingAddress: {
              type: 'string',
              title: 'Billing address',
            },
          },
          dependentRequired: {
            creditCard: ['holderName', 'billingAddress'],
          },
        };
        const errors = validator.validateFormData({ creditCard: 1234567890 }, schema);
        const errMessage =
          "must have properties 'Holder name', 'Billing address' when property 'Credit card' is present";
        expect(errors.errors[0].message).toEqual(errMessage);
        expect(errors.errors[0].stack).toEqual(errMessage);
        expect(errors.errorSchema).toEqual({
          billingAddress: {
            __errors: [errMessage],
          },
          holderName: {
            __errors: [errMessage],
          },
        });
        expect(errors.errors[0].params?.deps).toEqual('holderName, billingAddress');
      });
      it('should return an error with uiSchema title when a dependent is missing', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: {
              type: 'number',
            },
            billingAddress: {
              type: 'string',
            },
          },
          dependentRequired: {
            creditCard: ['billingAddress'],
          },
        };
        const uiSchema: UiSchema = {
          creditCard: {
            'ui:title': 'uiSchema Credit card',
          },
          billingAddress: {
            'ui:title': 'uiSchema Billing address',
          },
        };
        const errors = validator.validateFormData({ creditCard: 1234567890 }, schema, undefined, undefined, uiSchema);
        const errMessage =
          "must have property 'uiSchema Billing address' when property 'uiSchema Credit card' is present";
        expect(errors.errors[0].message).toEqual(errMessage);
        expect(errors.errors[0].stack).toEqual(errMessage);
        expect(errors.errorSchema).toEqual({
          billingAddress: {
            __errors: [errMessage],
          },
        });
        expect(errors.errors[0].params?.deps).toEqual('billingAddress');
      });
      it('should return an error with uiSchema titles when multiple dependents are missing', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: {
              type: 'number',
            },
            holderName: {
              type: 'string',
            },
            billingAddress: {
              type: 'string',
            },
          },
          dependentRequired: {
            creditCard: ['holderName', 'billingAddress'],
          },
        };
        const uiSchema: UiSchema = {
          creditCard: {
            'ui:title': 'uiSchema Credit card',
          },
          holderName: {
            'ui:title': 'uiSchema Holder name',
          },
          billingAddress: {
            'ui:title': 'uiSchema Billing address',
          },
        };
        const errors = validator.validateFormData({ creditCard: 1234567890 }, schema, undefined, undefined, uiSchema);
        const errMessage =
          "must have properties 'uiSchema Holder name', 'uiSchema Billing address' when property 'uiSchema Credit card' is present";
        expect(errors.errors[0].message).toEqual(errMessage);
        expect(errors.errors[0].stack).toEqual(errMessage);
        expect(errors.errorSchema).toEqual({
          billingAddress: {
            __errors: [errMessage],
          },
          holderName: {
            __errors: [errMessage],
          },
        });
        expect(errors.errors[0].params?.deps).toEqual('holderName, billingAddress');
      });
      it('should not rename a title that matches another property key', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: { type: 'number', title: 'Credit card' },
            billingAddress: { type: 'string', title: 'creditCard' },
          },
          dependentRequired: { creditCard: ['billingAddress'] },
        };
        const { errors } = validator.validateFormData({ creditCard: 1 }, schema);
        expect(errors[0].message).toEqual("must have property 'creditCard' when property 'Credit card' is present");
      });
      it('should handle the case when errors are not present', () => {
        schema = {
          type: 'object',
          properties: {
            creditCard: {
              type: 'number',
            },
            holderName: {
              type: 'string',
            },
            billingAddress: {
              type: 'string',
            },
          },
          dependentRequired: {
            creditCard: ['holderName', 'billingAddress'],
          },
        };
        const errors = validator.validateFormData(
          {
            creditCard: 1234567890,
            holderName: 'Alice',
            billingAddress: 'El Camino Real',
          },
          schema,
        );
        expect(errors.errors).toHaveLength(0);
      });
      describe('with a dependency whose name contains a comma', () => {
        const schema = (keyword: 'dependentRequired' | 'dependencies'): RJSFSchema => ({
          type: 'object',
          properties: {
            creditCard: { type: 'number', title: 'Credit card' },
            'street, city': { type: 'string', title: 'Address' },
            street: { type: 'string', title: 'Street' },
          },
          [keyword]: { creditCard: ['street, city'] },
        });
        const message = "must have property 'Address' when property 'Credit card' is present";
        it('should name it by its title', () => {
          const { errors, errorSchema } = validator.validateFormData({ creditCard: 1 }, schema('dependentRequired'));
          expect(errors).toHaveLength(1);
          expect(errors[0].message).toEqual(message);
          expect(errors[0].title).toEqual('Address');
          expect(errorSchema).toEqual({ 'street, city': { __errors: [message] } });
        });
        it('should name it by its title in a draft-07 `dependencies`', () => {
          const { errors } = new AJV8Validator({}, ajvI18n.en).validateFormData(
            { creditCard: 1 },
            schema('dependencies'),
          );
          expect(errors[0].message).toEqual(message);
        });
      });
    });
  });
  describe('validator.validateFormData(), custom options, localizer and Ajv2020', () => {
    let validator: AJV8Validator;
    let schema: RJSFSchema;
    let localizer: Localizer;
    beforeAll(() => {
      localizer = vi.fn().mockImplementation(noop);
      validator = new AJV8Validator({ AjvClass: Ajv2020 }, localizer);
      schema = {
        $ref: '#/definitions/Dataset',
        $schema: 'http://json-schema.org/draft-06/schema#',
        definitions: {
          Dataset: {
            properties: {
              datasetId: {
                pattern: '\\d+',
                type: 'string',
              },
            },
            required: ['datasetId'],
            type: 'object',
          },
        },
      };
    });
    it('should return a validation error about meta schema when meta schema is not defined', () => {
      const errors = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
      const errMessage =
        'This validator does not support the schema\'s "$schema", "http://json-schema.org/draft-06/schema#". Pass its meta-schema in the "additionalMetaSchemas" option.';
      expect(errors.errors).toEqual([{ stack: errMessage }]);
      expect(errors.errorSchema).toEqual({
        $schema: { __errors: [errMessage] },
      });
      expect(localizer).not.toHaveBeenCalled();
    });
    describe('validating using single custom meta schema', () => {
      let errors: RJSFValidationError[];
      beforeAll(() => {
        vi.mocked(localizer).mockClear();
        validator = new AJV8Validator(
          {
            additionalMetaSchemas: [metaSchemaDraft6],
            AjvClass: Ajv2020,
          },
          localizer,
        );
        const result = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
        errors = result.errors;
      });
      it('should return 1 error about formData', () => {
        expect(errors).toHaveLength(1);
      });
      it('has a pattern match validation error about formData', () => {
        expect(errors[0].stack).toEqual('.datasetId must match pattern "\\d+"');
      });
      it('localizer was called with the errors', () => {
        expect(localizer).toHaveBeenCalledWith([
          {
            data: 'some kind of text',
            instancePath: '/datasetId',
            keyword: 'pattern',
            message: 'must match pattern "\\d+"',
            params: { pattern: '\\d+' },
            parentSchema: {
              pattern: '\\d+',
              type: 'string',
            },
            schema: '\\d+',
            schemaPath: '#/definitions/Dataset/properties/datasetId/pattern',
          },
        ]);
      });
    });
    describe('validating using several custom meta schemas', () => {
      let errors: RJSFValidationError[];

      beforeAll(() => {
        validator = new AJV8Validator({
          additionalMetaSchemas: [metaSchemaDraft6],
          AjvClass: Ajv2020,
        });
        const result = validator.validateFormData({ datasetId: 'some kind of text' }, schema);
        errors = result.errors;
      });
      it('should return 1 error about formData', () => {
        expect(errors).toHaveLength(1);
      });
      it('has a pattern match validation error about formData', () => {
        expect(errors[0].stack).toEqual('.datasetId must match pattern "\\d+"');
      });
    });
    describe('validating using custom string formats', () => {
      let validator: ValidatorType;
      let schema: RJSFSchema;
      beforeAll(() => {
        validator = new AJV8Validator({ AjvClass: Ajv2020 });
        schema = {
          type: 'object',
          properties: {
            phone: {
              type: 'string',
              format: 'phone-us',
            },
          },
        };
      });
      it('should not return a validation error if unknown string format is used', () => {
        const result = expectWarn(
          () => validator.validateFormData({ phone: '800.555.2368' }, schema),
          expect.stringContaining('unknown format'),
        );
        expect(result.errors).toHaveLength(0);
      });
      describe('validating using a custom formats', () => {
        let errors: RJSFValidationError[];

        beforeAll(() => {
          validator = new AJV8Validator({
            customFormats: {
              'phone-us': /\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}$/,
              'area-code': /\d{3}/,
            },
          });
          const result = validator.validateFormData({ phone: '800.555.2368' }, schema);
          errors = result.errors;
        });
        it('should return 1 error about formData', () => {
          expect(errors).toHaveLength(1);
        });
        it('should return a validation error about formData', () => {
          expect(errors[0].stack).toEqual('.phone must match format "phone-us"');
        });
        describe('prop updates with new custom formats are accepted', () => {
          beforeAll(() => {
            const result = validator.validateFormData(
              { phone: 'abc' },
              {
                type: 'object',
                properties: {
                  phone: {
                    type: 'string',
                    format: 'area-code',
                  },
                },
              },
            );
            errors = result.errors;
          });

          it('should return 1 error about formData', () => {
            expect(errors).toHaveLength(1);
          });
          it('should return a validation error about formData', () => {
            expect(errors[0].stack).toEqual('.phone must match format "area-code"');
          });
        });
      });
    });
  });
  describe('with suppressDuplicateFiltering option', () => {
    it('should store the suppressDuplicateFiltering value on the instance', () => {
      const validator = new AJV8Validator({
        suppressDuplicateFiltering: 'all',
      });
      expect(validator.suppressDuplicateFiltering).toBe('all');
    });
  });
  describe('time and date-time formats (RFC 3339 timezone requirement)', () => {
    let validator: AJV8Validator;
    beforeAll(() => {
      validator = new AJV8Validator({});
    });
    const timeSchema: RJSFSchema = { type: 'string', format: 'time' };
    const dateTimeSchema: RJSFSchema = { type: 'string', format: 'date-time' };
    const isoTimeSchema: RJSFSchema = { type: 'string', format: 'iso-time' };
    const isoDateTimeSchema: RJSFSchema = { type: 'string', format: 'iso-date-time' };

    it('should accept a "time" value with a "Z" offset', () => {
      expect(validator.isValid(timeSchema, '20:20:39Z', timeSchema)).toBe(true);
    });
    it('should accept a "time" value with a numeric offset', () => {
      expect(validator.isValid(timeSchema, '20:20:39+05:30', timeSchema)).toBe(true);
    });
    it('should reject a "time" value with no timezone offset', () => {
      expect(validator.isValid(timeSchema, '20:20:39', timeSchema)).toBe(false);
    });
    it('should accept a "date-time" value with a "Z" offset', () => {
      expect(validator.isValid(dateTimeSchema, '2016-04-05T14:01:30.000Z', dateTimeSchema)).toBe(true);
    });
    it('should reject a "date-time" value with no timezone offset', () => {
      expect(validator.isValid(dateTimeSchema, '2016-04-05T14:01:30', dateTimeSchema)).toBe(false);
    });
    it('should accept an "iso-time" value with no timezone offset, for backwards compatibility', () => {
      expect(validator.isValid(isoTimeSchema, '20:20:39', isoTimeSchema)).toBe(true);
    });
    it('should accept an "iso-date-time" value with no timezone offset, for backwards compatibility', () => {
      expect(validator.isValid(isoDateTimeSchema, '2016-04-05T14:01:30', isoDateTimeSchema)).toBe(true);
    });
  });
});

describe('validateFormData() and the data handed to customValidate', () => {
  it('hands customValidate the formData whose defaults the caller computed', () => {
    const validator = new AJV8Validator({});
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    // `Form` computes these with its own `SchemaUtils`, so they honor the `customMergeAllOf` and
    // `defaultFormStateBehavior` it was given, which a validator has no way to know
    validator.validateFormData({}, schema, customValidate, undefined, undefined, () => ({ a: 'fromTheForm' }));
    expect(customValidate.mock.calls[0][0]).toEqual({ a: 'fromTheForm' });
  });

  it('hands customValidate an undefined the caller computed, rather than recomputing its own defaults', () => {
    const validator = new AJV8Validator({});
    // A root whose defaults legitimately come out `undefined` for the form: read rather than called, the parameter
    // could not say that, and the validator would recompute `[]` here with neither of the form's settings
    const schema: RJSFSchema = { type: 'array', items: { type: 'object', properties: { a: { type: 'string' } } } };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    validator.validateFormData(undefined, schema, customValidate, undefined, undefined, () => undefined);
    expect(customValidate.mock.calls[0][0]).toBeUndefined();
  });

  it('computes them itself, with the default allOf merge, when the caller supplies none', () => {
    const validator = new AJV8Validator({});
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
    const validator = new AJV8Validator({});
    const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string', minLength: 8 } } };
    const transformErrors: ErrorTransformer = (errors) => errors.map((error) => ({ ...error, message: undefined }));
    const customValidate: CustomValidator = (_formData, errors) => errors;
    const { errors } = validator.validateFormData({ a: 'short' }, schema, undefined, transformErrors);
    expect(errors).not.toEqual([]);
    expect(validator.validateFormData({ a: 'short' }, schema, customValidate, transformErrors).errors).toEqual(errors);
  });
});

describe('AJV8Validator resolving a $ref local to the root', () => {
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
    ['no $id', {}],
    ['an absolute $id', { $id: 'https://example.com/root.json' }],
    ['a relative $id', { $id: 'root.json' }],
    ['an $id ending in an empty fragment', { $id: 'https://example.com/root.json#' }],
  ])('picks the option a nested $ref matches under a root with %s', (_name, extra) => {
    const rootSchema = optionRoot(extra);
    const schemaUtils = createSchemaUtils({ validator: new AJV8Validator({}) }, rootSchema);
    expect(schemaUtils.getDefaultFormState(rootSchema, { v: { kind: 'b' } })).toEqual({ v: { kind: 'b', y: 'Y' } });
  });
  it('takes the then branch of an if holding a $ref under a 2020-12 root with an $id', () => {
    const rootSchema: RJSFSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: 'https://example.com/root.json',
      $defs: { x: { const: 'x' } },
      type: 'object',
      properties: { k: { type: 'string', default: 'x' } },
      if: { properties: { k: { $ref: '#/$defs/x' } } },
      then: { properties: { t: { type: 'string', default: 't' } } },
      else: { properties: { e: { type: 'string', default: 'e' } } },
    };
    const schemaUtils = createSchemaUtils({ validator: new AJV8Validator({ AjvClass: Ajv2020 }) }, rootSchema);
    expect(schemaUtils.getDefaultFormState(rootSchema, { k: 'x' })).toEqual({ k: 'x', t: 't' });
  });
  it('does not resolve a root with an $id against an earlier root without one', () => {
    const validator = new AJV8Validator({});
    validator.isValid({ $ref: '#/definitions/a' }, 'x', { definitions: { a: { const: 'b' }, b: { const: 'a' } } });
    const rootSchema = optionRoot({ $id: 'https://example.com/root.json' });
    const schemaUtils = createSchemaUtils({ validator }, rootSchema);
    expect(schemaUtils.getDefaultFormState(rootSchema, { v: { kind: 'b' } })).toEqual({ v: { kind: 'b', y: 'Y' } });
  });
  it('does not answer a $ref with what it compiled against an earlier root under the same id', () => {
    const validator = new AJV8Validator({});
    const ref: RJSFSchema = { $ref: '#/definitions/x' };
    expect(validator.isValid(ref, 's', { definitions: { x: { type: 'string' } } })).toBe(true);
    const numberRoot: RJSFSchema = { definitions: { x: { type: 'number' } } };
    expect(validator.isValid(ref, 's', numberRoot)).toBe(false);
    expect(validator.isValid(ref, 5, numberRoot)).toBe(true);
  });
  it.each([
    'https://example.com/root.json#',
    'http://example.com:80/root.json',
    'HTTP://Example.COM/root.json',
    'http://example.com/a b.json',
  ])('replaces a root whose $id is %j with an edited root under the same $id', (id) => {
    const validator = new AJV8Validator({});
    const rootSchema: RJSFSchema = { $id: id, definitions: { x: { type: 'string' } } };
    const edited: RJSFSchema = { ...rootSchema, definitions: { x: { type: 'number' } } };
    expect(validator.isValid({ $ref: '#/definitions/x' }, 's', rootSchema)).toBe(true);
    expect(validator.isValid({ $ref: '#/definitions/x' }, 's', edited)).toBe(false);
    expect(validator.isValid({ $ref: '#/definitions/x' }, 1, edited)).toBe(true);
  });
  it('scores a 2020-12 option whose $ref has constraints beside it against the resource it sits in', () => {
    const rootSchema: RJSFSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: 'http://x/root.json',
      $defs: {
        x: { type: 'object', properties: { v: { const: 'root' } }, required: ['v'] },
        B: {
          $id: 'http://x/b.json',
          $defs: { x: { type: 'object', properties: { v: { const: 'b' } }, required: ['v'] } },
          type: 'object',
          properties: {
            c: {
              oneOf: [
                { $ref: '#/$defs/x', minProperties: 1 },
                { type: 'object', properties: { w: { type: 'number' } }, required: ['w'] },
              ],
            },
          },
        },
      },
      type: 'object',
      properties: { b: { $ref: 'http://x/b.json' } },
    };
    const schemaUtils = createSchemaUtils({ validator: new AJV8Validator({}) }, rootSchema);
    const schemaOf = (value: unknown): RJSFSchema => (isSchemaObject(value) ? value : {});
    const b = schemaUtils.retrieveSchema(schemaOf(schemaUtils.retrieveSchema(rootSchema).properties?.b));
    const options = (schemaUtils.retrieveSchema(schemaOf(b.properties?.c), { v: 'b' }).oneOf ?? []).map(schemaOf);
    expect(schemaUtils.getFirstMatchingOption({ v: 'b' }, options)).toBe(0);
    expect(schemaUtils.getClosestMatchingOption({ v: 'b' }, options)).toBe(0);
  });
  it('matches the options beside dependencies of an object reached in two resources as each resource reads them', () => {
    const shared: RJSFSchema = {
      type: 'object',
      properties: { k: { type: 'string' } },
      dependencies: { k: { properties: { d: { type: 'string' } } } },
      oneOf: [{ $ref: '#/$defs/o1' }, { $ref: '#/$defs/o2' }],
    };
    const resource = (id: string, first: string, second: string): RJSFSchema => ({
      $id: id,
      $defs: {
        o1: { properties: { k: { const: first }, one: { type: 'string' } } },
        o2: { properties: { k: { const: second }, two: { type: 'string' } } },
        s: shared,
      },
    });
    const rootSchema: RJSFSchema = {
      $id: 'http://x/root.json',
      type: 'object',
      $defs: { A: resource('http://x/a.json', 'x', 'y'), B: resource('http://x/b.json', 'y', 'x') },
      properties: { pa: { $ref: 'http://x/a.json#/$defs/s' }, pb: { $ref: 'http://x/b.json#/$defs/s' } },
    };
    const schemaUtils = createSchemaUtils({ validator: new AJV8Validator({}) }, rootSchema);
    const view = schemaUtils.retrieveSchema(rootSchema, { pa: { k: 'x' }, pb: { k: 'x' } });
    const propertyKeys = (key: string) => {
      const property = view.properties?.[key];
      const retrieved = schemaUtils.retrieveSchema(isSchemaObject(property) ? property : {}, { k: 'x' });
      return Object.keys(retrieved.properties ?? {});
    };
    expect(propertyKeys('pa')).toEqual(['k', 'one', 'd']);
    expect(propertyKeys('pb')).toEqual(['k', 'two', 'd']);
  });
  it.each(['http://s.example/sub.json', 'http://s.example/sub.json#'])(
    'compiles a schema with an $id of its own, %s, anew under each root it is checked against',
    (id) => {
      const validator = new AJV8Validator({});
      const rootA: RJSFSchema = { $id: 'http://a.example/root.json', definitions: { x: { type: 'string' } } };
      const rootB: RJSFSchema = { $id: 'http://b.example/root.json', definitions: { x: { type: 'number' } } };
      const own: RJSFSchema = { $id: id, $ref: '#/definitions/x' };
      expect(validator.isValid(own, 'str', rootA)).toBe(true);
      expect(validator.isValid(own, 1, rootB)).toBe(true);
      expect(validator.isValid(own, 'str', rootB)).toBe(false);
      expect(validator.isValid(own, 'str', rootA)).toBe(true);
    },
  );
  it.each(['http://example.com:80/root.json', 'HTTP://Example.COM/root.json', 'http://example.com/a b.json'])(
    'validates form data against an edited root whose $id is %j rather than the root it replaced',
    (id) => {
      const validator = new AJV8Validator({});
      const rootSchema: RJSFSchema = {
        $id: id,
        definitions: { x: { type: 'string' } },
        type: 'object',
        properties: { x: { $ref: '#/definitions/x' } },
      };
      const edited: RJSFSchema = { ...rootSchema, definitions: { x: { type: 'number' } } };
      expect(validator.isValid({ $ref: '#/definitions/x' }, 's', rootSchema)).toBe(true);
      expect(validator.isValid({ $ref: '#/definitions/x' }, 1, edited)).toBe(true);
      expect(validator.validateFormData({ x: 1 }, edited).errors).toEqual([]);
    },
  );
});

describe('AJV8Validator scoring an option whose allOf reaches a $ref naming nothing', () => {
  const B_NUMBER: RJSFSchema = { properties: { b: { type: 'number' } } };
  it.each<[string, RJSFSchema]>([
    ['beside an entry naming nothing', { allOf: [{ $ref: '#/definitions/missing' }, B_NUMBER] }],
    [
      'beside a definition whose allOf names nothing',
      { allOf: [{ $ref: '#/definitions/ok' }, { $ref: '#/definitions/good' }] },
    ],
    ['through a property of the definition it names', { allOf: [{ $ref: '#/definitions/P' }] }],
  ])('scores it as nothing %s, so the defaults leave the data as v7 does', (_name, broken) => {
    const options: RJSFSchema[] = [{ type: 'object', properties: { a: { type: 'string' } } }, broken];
    const rootSchema: RJSFSchema = {
      definitions: {
        ok: { allOf: [{ $ref: '#/definitions/missing' }], properties: { b: { type: 'number' } } },
        good: B_NUMBER,
        P: { properties: { b: { type: 'number' }, c: { $ref: '#/definitions/missing' } } },
      },
      type: 'object',
      properties: { v: { anyOf: options } },
    };
    const schemaUtils = createSchemaUtils({ validator: new AJV8Validator({}) }, rootSchema);
    // Both options score nothing, so the tie goes to the first candidate
    expect(schemaUtils.getClosestMatchingOption({ b: 1 }, options)).toBe(0);
    expect(schemaUtils.getDefaultFormState(rootSchema, { v: { b: 1 } })).toEqual({ v: { b: 1 } });
  });
});

describe('AJV8Validator validating a subschema by its place in the root', () => {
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
  it('resolves a pointer into a root whose $id ends in an empty fragment', () => {
    const validator = customizeValidator();
    const rootSchema: RJSFSchema = { $id: 'http://example.com/root.json#', definitions: { X: { type: 'string' } } };
    expect(validator.isValid({ $ref: '#/definitions/X' }, 's', rootSchema)).toBe(true);
    expect(validator.isValid({ $ref: '#/definitions/X' }, 5, rootSchema)).toBe(false);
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

describe('AJV8Validator naming a property a branch requires in a $ref target Ajv compiles on its own', () => {
  it('takes no title from a root property of the same name', () => {
    // `F` holds a `$ref` of its own, so Ajv doesn't inline it and starts its schema paths at `F`
    const schema: RJSFSchema = {
      $defs: {
        N: { type: 'string' },
        F: {
          type: 'object',
          properties: { flag: {}, name: { $ref: '#/$defs/N' } },
          if: { required: ['flag'] },
          then: { required: ['name'] },
        },
      },
      type: 'object',
      properties: { name: { type: 'string', title: 'Root name' }, a: { $ref: '#/$defs/F' } },
    };
    const { errors } = customizeValidator().validateFormData({ name: 'x', a: { flag: 1 } }, schema);
    expect(errors.find((error) => error.name === 'required')).toEqual(
      expect.objectContaining({
        schemaPath: '#/then/required',
        title: '',
        message: "must have required property 'name'",
      }),
    );
  });

  it('takes no title from a root property of the same name where the root holds the same branch', () => {
    const schema: RJSFSchema = {
      $defs: {
        N: { type: 'string' },
        F: {
          type: 'object',
          properties: { flag: {}, name: { $ref: '#/$defs/N' } },
          if: { required: ['flag'] },
          then: { required: ['name'] },
        },
      },
      type: 'object',
      properties: { name: { type: 'string', title: 'Root name' }, a: { $ref: '#/$defs/F' } },
      if: { required: ['other'] },
      then: { properties: {} },
    };
    const { errors } = customizeValidator().validateFormData({ name: 'x', a: { flag: 1 } }, schema);
    expect(errors.find((error) => error.name === 'required')).toEqual(
      expect.objectContaining({ schemaPath: '#/then/required', title: '' }),
    );
  });

  it.each<[string, RJSFSchema, unknown]>([
    ['an allOf branch', { allOf: [{ required: ['name'] }] }, {}],
    ['a then branch', { if: { required: ['flag'] }, then: { required: ['name'] } }, { flag: 1 }],
  ])(
    'names a property by the target’s title, not a root property’s title or ui:title, where the root holds %s equal to the target’s',
    (_, branch, a) => {
      const schema: RJSFSchema = {
        $defs: {
          N: { type: 'string' },
          F: { type: 'object', properties: { name: { $ref: '#/$defs/N', title: 'F name' } }, ...branch },
        },
        type: 'object',
        properties: { name: { type: 'string', title: 'Root name' }, a: { $ref: '#/$defs/F' } },
        ...branch,
      };
      const uiSchema: UiSchema = { name: { 'ui:title': 'Root UI name' } };
      const { errors } = customizeValidator().validateFormData(
        { name: 'x', flag: 1, a },
        schema,
        undefined,
        undefined,
        uiSchema,
      );
      expect(errors.find((error) => error.name === 'required')).toEqual(
        expect.objectContaining({
          property: '.a.name',
          title: 'F name',
          message: "must have required property 'F name'",
        }),
      );
    },
  );

  // The root a recursive `$ref: '#'` names is reached again only at its kids, so `.a` still doesn't lead to it
  it('names a property by the target’s title, not a root property’s ui:title, where the root also names itself in a recursive $ref', () => {
    const branch: RJSFSchema = { allOf: [{ required: ['name'] }] };
    const schema: RJSFSchema = {
      $defs: {
        N: { type: 'string' },
        F: { type: 'object', properties: { name: { $ref: '#/$defs/N', title: 'F name' } }, ...branch },
      },
      type: 'object',
      properties: {
        name: { type: 'string', title: 'Root name' },
        kids: { type: 'array', items: { $ref: '#' } },
        a: { $ref: '#/$defs/F' },
      },
      ...branch,
    };
    const uiSchema: UiSchema = { name: { 'ui:title': 'Root UI name' } };
    const { errors } = customizeValidator().validateFormData(
      { name: 'x', a: {} },
      schema,
      undefined,
      undefined,
      uiSchema,
    );
    expect(errors.find((error) => error.name === 'required')).toEqual(
      expect.objectContaining({
        property: '.a.name',
        title: 'F name',
        message: "must have required property 'F name'",
      }),
    );
  });

  it('names a property the target requires itself by the target’s title, not a root property of the same name', () => {
    const schema: RJSFSchema = {
      $defs: {
        N: { type: 'string' },
        F: { type: 'object', properties: { name: { $ref: '#/$defs/N', title: 'F name' } }, required: ['name'] },
      },
      type: 'object',
      properties: { name: { type: 'string', title: 'Root name' }, a: { $ref: '#/$defs/F' } },
    };
    const { errors } = customizeValidator().validateFormData({ name: 'x', a: {} }, schema);
    expect(errors.find((error) => error.name === 'required')).toEqual(
      expect.objectContaining({ schemaPath: '#/required', title: 'F name' }),
    );
  });

  it('names a property the target requires itself by the target’s title, not a root property’s ui:title', () => {
    const schema: RJSFSchema = {
      $defs: {
        N: { type: 'string' },
        F: { type: 'object', properties: { name: { $ref: '#/$defs/N', title: 'F name' } }, required: ['name'] },
      },
      type: 'object',
      properties: { name: { type: 'string', title: 'Root name' }, a: { $ref: '#/$defs/F' } },
    };
    const uiSchema: UiSchema = { name: { 'ui:title': 'Root UI name' } };
    const { errors } = customizeValidator().validateFormData(
      { name: 'x', a: {} },
      schema,
      undefined,
      undefined,
      uiSchema,
    );
    expect(errors.find((error) => error.name === 'required')).toEqual(
      expect.objectContaining({ property: '.a.name', schemaPath: '#/required', title: 'F name' }),
    );
  });

  it('names a property an array item’s branch holding a $ref requires by the item’s title and ui:title', () => {
    const schema: RJSFSchema = {
      $defs: { O: { type: 'object' } },
      type: 'array',
      items: {
        type: 'object',
        properties: { n: { type: 'string', title: 'N' }, m: { type: 'string' } },
        allOf: [{ $ref: '#/$defs/O', required: ['n', 'm'] }],
      },
    };
    const uiSchema: UiSchema = { items: { m: { 'ui:title': 'UI M' } } };
    const { errors } = customizeValidator().validateFormData([{}], schema, undefined, undefined, uiSchema);
    expect(errors.filter((error) => error.name === 'required').map(({ title }) => title)).toEqual(['N', 'UI M']);
  });
});

pointerValidationTests(() => customizeValidator());
requiredTitleTests(() => customizeValidator());
errorPropertyTests(() => customizeValidator());
describe('an error on an array root whose items are a $ref only Ajv holds', () => {
  it('is returned untitled rather than thrown', () => {
    const validator = customizeValidator({
      additionalMetaSchemas: [{ $id: 'https://example.com/item.json', type: 'string' }],
    });
    const schema: RJSFSchema = {
      type: 'array',
      title: 'List',
      minItems: 1,
      items: { $ref: 'https://example.com/item.json' },
    };
    const { errors } = validator.validateFormData([], schema);
    expect(errors).toEqual([
      expect.objectContaining({ name: 'minItems', property: '', title: '', stack: 'must NOT have fewer than 1 items' }),
    ]);
  });
});
absoluteRefValidationTests(() => customizeValidator());
sharedObjectValidationTests(() => customizeValidator());
sharedSubschemaValidationTests(() => customizeValidator());
sharedCopyScoringTests(() => customizeValidator());
describe('a validator built by ajv-draft-04, which reads only draft-04 identifiers', () => {
  draft04SharedCopyScoringTests(() => customizeValidator({ AjvClass: AjvDraft04.default }));
  it('holds a root with an `id` and a fragment `id` below it beside another (#5903)', () => {
    const validator = customizeValidator({ AjvClass: AjvDraft04.default });
    const a = { id: 'https://example.com/a.json', definitions: { v: { id: '#v', type: 'string' } } } as RJSFSchema;
    const b = { definitions: { v: { type: 'number' } } } as RJSFSchema;
    const ref = { $ref: '#/definitions/v' } as RJSFSchema;
    validator.isValid(ref, 'a', a);
    validator.isValid(ref, 1, b);
    const addSchemaSpy = vi.spyOn(validator.ajv, 'addSchema');
    expect(validator.isValid(ref, 'a', a)).toBe(true);
    expect(validator.isValid(ref, 1, a)).toBe(false);
    expect(validator.isValid(ref, 1, b)).toBe(true);
    expect(addSchemaSpy).not.toHaveBeenCalled();
  });
  it('resolves a `$ref` by a dropped root’s `id` into the root registered with that `id` next (#5903)', () => {
    const validator = customizeValidator({ AjvClass: AjvDraft04.default });
    const rootOf = (type: string, id?: string) => ({ id, definitions: { v: { type } } }) as RJSFSchema;
    const local = { $ref: '#/definitions/v' } as RJSFSchema;
    validator.isValid(local, 'a', rootOf('string', 'https://example.com/a.json'));
    validator.isValid(local, true, rootOf('boolean'));
    validator.isValid(local, null, rootOf('null'));
    const next = rootOf('number', 'https://example.com/a.json');
    const absolute = { $ref: 'https://example.com/a.json#/definitions/v' } as RJSFSchema;
    expect(validator.isValid(absolute, 1, next)).toBe(true);
    expect(validator.isValid(absolute, 'a', next)).toBe(false);
  });
  it('gives a subschema with an `id` of its own to the root it is checked against, as one with an `$id` (#5903)', () => {
    const validator = customizeValidator({ AjvClass: AjvDraft04.default });
    const rootOf = (type: string): RJSFSchema => ({ definitions: { v: { type } } }) as RJSFSchema;
    const [a, b] = [rootOf('string'), rootOf('number')];
    const own = { id: 'own', properties: { x: { $ref: '#/definitions/v' } } } as RJSFSchema;
    for (let i = 0; i < 2; i++) {
      expect(validator.isValid(own, { x: 'a' }, a)).toBe(true);
      expect(validator.isValid(own, { x: 1 }, b)).toBe(true);
      expect(validator.isValid(own, { x: 1 }, a)).toBe(false);
    }
  });
});

describe('the parts an option scoring copy holds once', () => {
  it('are removed from Ajv with the copy holding them when its root is dropped', () => {
    const validator = customizeValidator();
    const copyRefs = () => Object.keys(validator.ajv.refs).filter((ref) => ref.includes(SHARED_COPY_ID));
    const match = (levels: number) => {
      const { root, options } = chainedDefinitions(levels);
      createSchemaUtils({ validator }, root).getFirstMatchingOption({ v: {} }, options);
    };

    match(2);
    const first = copyRefs();
    expect(first).not.toEqual([]);
    match(3);
    // The root before is held beside the next, so its copies go once a third arrives
    match(4);
    const third = copyRefs();
    expect(third).not.toEqual([]);
    expect(third.filter((ref) => first.includes(ref))).toEqual([]);
  });
  it('are removed from Ajv with a copy holding them that does not compile', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const validator = customizeValidator();
    const part = `${SHARED_COPY_ID}p`;
    const schema: RJSFSchema = {
      allOf: [{ properties: { a: { $ref: part }, b: { $ref: 'https://example.com/missing.json' } } }],
      definitions: { p: { $id: part, type: 'string' } },
    };
    expect(validator.isValid(schema, { a: 'a' }, { type: 'object' })).toBe(false);
    expect(warn).toHaveBeenCalled();
    expect(Object.keys(validator.ajv.refs).filter((ref) => ref.includes(SHARED_COPY_ID))).toEqual([]);
    warn.mockRestore();
  });
});

describe('AJV8Validator', () => {
  const validatorFor = (rootSchema: RJSFSchema) =>
    new AJV8Validator(String(rootSchema.$schema).includes('2020-12') ? { AjvClass: Ajv2020 } : {});
  nestedResourceTests(validatorFor);
  mergedResourceViewTests(validatorFor);
  handedResourceTests(validatorFor);
});

describe('AJV8Validator localizing the errors of a custom keyword', () => {
  function validatorReporting(params: ErrorObject['params'][], localizer: Localizer) {
    const reported: Partial<ErrorObject>[] = params.map((param) => ({ keyword: 'custom', params: param }));
    const validate: SchemaValidateFunction = () => {
      validate.errors = reported;
      return false;
    };
    const validator = new AJV8Validator(
      { ajvOptionsOverrides: { keywords: [{ keyword: 'custom', errors: true, validate }] } },
      localizer,
    );
    return { reported, validator };
  }

  it('hands back the params that are not strings untouched', () => {
    const { validator } = validatorReporting([{ property: 5 }, { property: ['a', 'b'] }], noop);
    const schema: RJSFSchema & { custom?: boolean } = { $id: 'customNonString', custom: true };
    expect(validator.rawValidation(schema, {}).errors?.map(({ params }) => params)).toEqual([
      { property: 5 },
      { property: ['a', 'b'] },
    ]);
  });

  it('clears the errors and leaves their params unquoted when the localizer throws', () => {
    const { reported, validator } = validatorReporting([{ missingProperty: 'foo' }], () => {
      throw new Error('localizer failed');
    });
    const schema: RJSFSchema & { custom?: boolean } = { $id: 'customThrowing', custom: true };
    expect(() => validator.rawValidation(schema, {})).toThrow('localizer failed');
    expect(validator.ajv.getSchema('customThrowing')?.errors).toBeNull();
    expect(reported.map(({ params }) => params)).toEqual([{ missingProperty: 'foo' }]);
  });
});

describe('getDefaultFormState() for an option whose own fill is data it rejects (#5830)', () => {
  const rootSchema: RJSFSchema = {
    type: 'object',
    properties: {
      p: {
        anyOf: [
          { properties: { r: { default: 1 } } },
          {
            properties: { kind: {} },
            additionalProperties: false,
            if: { required: ['k'] },
            else: { properties: { e: { const: 2 } } },
          },
        ],
      },
    },
  };

  // A known limit, not a contract: a default decides an `if` within one fill, but not which option a field shows.
  // The option is chosen from the data, as the form renders it, not from the defaults the option then fills. Those of
  // the second option hold an `e` its own `additionalProperties` rejects, so no fill of it stays on it, and the next
  // fill chooses the first option, whose `r` the data then holds beside the `e`. A fill that chose the option from
  // its own defaults would settle in one call, and this test should then expect that
  it('known limit: takes a second fill to settle, since the option is chosen from the data alone', () => {
    const schemaUtils = createSchemaUtils({ validator: new AJV8Validator({}) }, rootSchema);
    const first = schemaUtils.getDefaultFormState(rootSchema, { p: { kind: 'o2' } });
    expect(first).toEqual({ p: { kind: 'o2', e: 2 } });
    const second = schemaUtils.getDefaultFormState(rootSchema, first);
    expect(second).toEqual({ p: { r: 1, kind: 'o2', e: 2 } });
    expect(schemaUtils.getDefaultFormState(rootSchema, second)).toEqual(second);
  });
});

describe('an if a custom keyword decides', () => {
  const validator = customizeValidator({
    ajvOptionsOverrides: {
      keywords: [{ keyword: 'isEven', type: 'number', validate: (_: unknown, data: number) => data % 2 === 0 }],
    },
  });
  const isEven: RJSFSchema & { isEven: boolean } = { isEven: true };

  it('merges the branch the validator picks for the data', () => {
    const schema: RJSFSchema = { type: 'number', if: isEven, then: { title: 'Even' }, else: { title: 'Odd' } };
    const schemaUtils = createSchemaUtils({ validator }, schema);
    expect(schemaUtils.retrieveSchema(schema, 3).title).toBe('Odd');
    expect(schemaUtils.retrieveSchema(schema, 4).title).toBe('Even');
  });

  it('fills the branch the validator picks for the default', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { n: { type: 'number', default: 3, if: isEven, then: { const: 100 } } },
    };
    expect(createSchemaUtils({ validator }, schema).getDefaultFormState(schema)).toEqual({ n: 3 });
  });
});

describe('an if a number format decides', () => {
  const validator = customizeValidator();
  const x: RJSFSchema = { type: 'number', if: { format: 'int32' }, then: { const: 0 } };

  it.each<[string, RJSFSchema]>([
    ['its own default', { type: 'object', properties: { x: { ...x, default: 1e12 } } }],
    ['an inherited default', { type: 'object', default: { x: 1e12 }, properties: { x } }],
    ['the default of the option it shows', { type: 'object', properties: { x: { ...x, anyOf: [{ default: 1e12 }] } } }],
  ])('checks it against %s', (_name, schema) => {
    expect(createSchemaUtils({ validator }, schema).getDefaultFormState(schema)).toEqual({ x: 1e12 });
  });
});

describe('a constant if of a field holding no value (#5916)', () => {
  const validator = customizeValidator();
  const enumThen = { then: { enum: ['a', 'b'] } } satisfies RJSFSchema;

  it.each<[string, RJSFSchema]>([
    ['if: true', { if: true, ...enumThen }],
    ['if: {}', { if: {}, ...enumThen }],
    ['if: false', { if: false, else: enumThen.then }],
  ])('decides %s by its constant, so the branch its enum is in makes a select', (_name, conditional) => {
    const items: RJSFSchema = { type: 'string', ...conditional };
    const array: RJSFSchema = { type: 'array', uniqueItems: true, items };
    expect(createSchemaUtils({ validator }, array).isMultiSelect(array)).toBe(true);
    expect(createSchemaUtils({ validator }, items).isSelect(items)).toBe(true);
    expect(createSchemaUtils({ validator }, items).retrieveSchema(items).enum).toEqual(['a', 'b']);
  });

  it("leaves out the enum a then gives an array's items under an if a value decides, as the items are retrieved with no data", () => {
    const items: RJSFSchema = { type: 'string', if: { minLength: 1 }, ...enumThen };
    const unique: RJSFSchema = { type: 'array', uniqueItems: true, items };
    expect(createSchemaUtils({ validator }, unique).isMultiSelect(unique)).toBe(false);
    expect(createSchemaUtils({ validator }, items).retrieveSchema(items, 'a').enum).toEqual(['a', 'b']);
  });

  it.each<[string, RJSFSchema]>([
    ['if: true', { if: true, then: { title: 'T', default: 'x' } }],
    ['if: {}', { if: {}, then: { title: 'T', default: 'x' } }],
    ['if: false', { if: false, else: { title: 'T', default: 'x' } }],
  ])("renders and fills the branch %s picks for an empty field, the branch's default", (_name, conditional) => {
    const field: RJSFSchema = { type: 'string', ...conditional };
    const schema: RJSFSchema = { type: 'object', properties: { s: field } };
    const schemaUtils = createSchemaUtils({ validator }, schema);
    expect(schemaUtils.retrieveSchema(field).title).toBe('T');
    expect(schemaUtils.getDefaultFormState(schema)).toEqual({ s: 'x' });
  });
});

describe('an if of a field holding NaN (#5916)', () => {
  const validator = customizeValidator();
  const n: RJSFSchema = {
    type: 'number',
    if: { not: { minimum: 10 } },
    then: { title: 'Small', default: 1 },
    else: { title: 'Big', default: 99 },
  };

  it('reads the NaN as an empty field on the render and the defaults paths alike', () => {
    const retrieved = createSchemaUtils({ validator }, n).retrieveSchema(n, Number.NaN);
    expect(retrieved.title).toBeUndefined();
    expect(retrieved.default).toBeUndefined();
    expect(createSchemaUtils({ validator }, n).getDefaultFormState(n, Number.NaN)).toBeNaN();
    const parent: RJSFSchema = { type: 'object', properties: { n } };
    expect(createSchemaUtils({ validator }, parent).getDefaultFormState(parent)).toEqual({});
  });
});

describe('AJV8Validator naming the errors of a form root resolved for the data, as live validation passes it', () => {
  const option: RJSFSchema = { type: 'object', properties: { x: { type: 'string', title: 'X', minLength: 3 } } };
  const rootFor = (withId: boolean): RJSFSchema => ({
    ...(withId ? { $id: 'https://example.com/root' } : {}),
    type: 'object',
    allOf: [{ properties: { a: { type: 'string', title: 'A' } } }],
    properties: {
      p: { oneOf: [option, { type: 'object', properties: { y: { type: 'number' } }, required: ['y'] }] },
    },
  });

  it.each([
    ['with an $id', true],
    ['without one', false],
  ])("keeps the form's root and what was compiled against it, a root %s", (_, withId) => {
    const validator = new AJV8Validator({});
    const root = rootFor(withId);
    const removeSchema = vi.spyOn(validator.ajv, 'removeSchema');
    // What a form does on each keystroke: checks an option against its root as it renders, then validates the data
    // against its root resolved for the data
    for (const x of ['x', 'xx', 'x', 'xx']) {
      const formData = { a: 'a', p: { x } };
      validator.isValid(option, formData.p, root);
      const { errors } = validator.validateFormData(
        formData,
        createSchemaUtils({ validator }, root).retrieveSchema(root, formData),
      );
      expect(errors).toContainEqual(expect.objectContaining({ property: '.p.x', title: 'X' }));
    }
    expect(removeSchema).not.toHaveBeenCalled();
  });

  it("keeps the form's root, a root without an $id, while a root-level if resolves it differently between keystrokes", () => {
    const validator = new AJV8Validator({});
    const other: RJSFSchema = { type: 'object', properties: { y: { type: 'number' } }, required: ['y'] };
    const root: RJSFSchema = {
      type: 'object',
      if: { properties: { a: { const: 'x' } }, required: ['a'] },
      then: { properties: { t: { type: 'string' } } },
      else: { properties: { e: { type: 'string' } } },
      properties: { a: { type: 'string' }, p: { oneOf: [option, other] } },
    };
    const removeSchema = vi.spyOn(validator.ajv, 'removeSchema');
    const addSchema = vi.spyOn(validator.ajv, 'addSchema');
    const round = (a: string) => {
      const formData = { a, p: { x: 'x' } };
      validator.isValid(option, formData.p, root);
      validator.isValid(other, formData.p, root);
      const { errors } = validator.validateFormData(
        formData,
        createSchemaUtils({ validator }, root).retrieveSchema(root, formData),
      );
      expect(errors).toContainEqual(expect.objectContaining({ property: '.p.x', title: 'X' }));
    };
    round('x');
    round('y');
    addSchema.mockClear();
    ['x', 'y', 'x', 'y', 'x', 'y'].forEach(round);
    expect(removeSchema).not.toHaveBeenCalled();
    expect(addSchema).not.toHaveBeenCalled();
  });
});

describe('package surface', () => {
  it('exports the validator classes as values', () => {
    const schema: RJSFSchema = { $id: 'surface', type: 'string' };
    expect(typeof pkg.AJV8Validator).toBe('function');
    expect(typeof pkg.AJV8PrecompiledValidator).toBe('function');
    expect(pkg.default).toBeInstanceOf(pkg.AJV8Validator);
    expect(pkg.createPrecompiledValidator({ surface: () => true }, schema)).toBeInstanceOf(
      pkg.AJV8PrecompiledValidator,
    );
  });
});

describe('validateFormData() and the titles its errors name their fields by', () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: { foo: { type: 'string', title: 'Foo title', minLength: 3 } },
  };

  it('names an error by the title the caller reads for its field', () => {
    const validator = new AJV8Validator({});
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
    const validator = new AJV8Validator({});
    expect(validator.validateFormData({ foo: 'x' }, schema).errors.map(({ title }) => title)).toEqual(['Foo title']);
  });
});
