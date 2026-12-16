import deepFreeze from 'deep-freeze-es6';

import {
  createSchemaUtils,
  isObject,
  isSchemaObject,
  noop,
  PATTERN_PROPERTIES_KEY,
  PINNED_TYPE_FLAG,
} from '../../src/index.ts';
import type { FormFieldState, GenericObjectType, RJSFMarkedSchema, RJSFSchema } from '../../src/index.ts';
import { getClosestMatchingOption, omitExtraData, retrieveSchema } from '../../src/schema/index.ts';
import { isValueEmpty } from '../../src/schema/omitExtraData.ts';
import shallowAllOfMerge from '../../src/schema/shallowAllOfMerge.ts';
import { DEPENDENCY_SPELLINGS } from '../testUtils/dependencySpellings.ts';
import { identityMergeAllOf } from '../testUtils/parsedSchemaData.ts';
import { PET_RESOURCE_SCHEMA } from '../testUtils/testData.ts';
import looseSchema from './graph/looseSchema.ts';
import { miniValidator } from './graph/miniValidator.ts';
import type { TestValidatorType } from './types.ts';

/** An `if` that holds where the data's `kind` is `'k'` */
const kindIsK: RJSFSchema = { properties: { kind: { const: 'k' } }, required: ['kind'] };

export default function omitExtraDataTest(testValidator: TestValidatorType) {
  describe('isValueEmpty()', () => {
    it('returns true for null', () => {
      expect(isValueEmpty(null)).toBe(true);
    });
    it('returns true for undefined', () => {
      expect(isValueEmpty(undefined)).toBe(true);
    });
    it('returns true for empty string', () => {
      expect(isValueEmpty('')).toBe(true);
    });
    it('returns true for empty array', () => {
      expect(isValueEmpty([])).toBe(true);
    });
    it('returns true for empty object', () => {
      expect(isValueEmpty({})).toBe(true);
    });
    it('returns true when every object value is empty', () => {
      expect(isValueEmpty({ a: null, b: '', c: undefined })).toBe(true);
    });
    it('returns true for a deeply nested empty object', () => {
      expect(isValueEmpty({ a: { b: { c: null } } })).toBe(true);
    });
    it('returns false for a non-empty string', () => {
      expect(isValueEmpty('hello')).toBe(false);
    });
    it('returns false for number 0', () => {
      expect(isValueEmpty(0)).toBe(false);
    });
    it('returns false for boolean false', () => {
      expect(isValueEmpty(false)).toBe(false);
    });
    it('returns false for a non-empty array', () => {
      expect(isValueEmpty(['a'])).toBe(false);
    });
    it('returns false when at least one object value is non-empty', () => {
      expect(isValueEmpty({ a: null, b: 'hello' })).toBe(false);
    });
  });

  describe('omitExtraData()', () => {
    describe('reading the fields as the form renders them', () => {
      const showing = (index: number): FormFieldState => ({ selectedOption: () => index, isExpanded: () => false });
      it('keeps without a fieldState the option a field shows for the data, which a key its additionalProperties: false forbids rules out', () => {
        const options: RJSFSchema[] = [
          { properties: { a: { type: 'string' }, b: { type: 'string' } }, additionalProperties: false },
          { properties: { a: { type: 'string' }, d: { type: 'string' } } },
        ];
        const schema: RJSFSchema = { type: 'object', oneOf: options };
        const formData = { a: 'x', b: 'y', z: 1 };
        testValidator.setReturnValues({ isValid: (target: unknown) => !JSON.stringify(target).includes('/oneOf/0') });
        expect(getClosestMatchingOption({ validator: testValidator }, schema, formData, options)).toBe(1);
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ a: 'x' });
        testValidator.reset?.();
      });
      it('keeps what either field renders of a key an object and the option beside it both declare', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { list: { type: 'array', items: { type: 'object', properties: { a: { type: 'number' } } } } },
          oneOf: [
            {
              properties: {
                list: { type: 'array', items: { type: 'object', properties: { b: { type: 'number' } } } },
                tag: { type: 'string' },
              },
            },
          ],
        };
        const formData = { list: [{ a: 1, b: 2, c: 3 }, { b: 4 }], tag: 't' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, showing(0))).toEqual({
          list: [{ a: 1, b: 2 }, { b: 4 }],
          tag: 't',
        });
      });
      // The object renders a property the option redeclares met with the option's declaration of it (#6019)
      it.each<[string, RJSFSchema | boolean, GenericObjectType[]]>([
        ['items of no type', { items: { properties: { b: { type: 'number' } } } }, [{ a: 1, b: 2 }, { b: 4 }]],
        ['{}', {}, [{ a: 1 }, {}]],
        ['true', true, [{ a: 1 }, {}]],
        ['annotations only', { description: 'd' }, [{ a: 1 }, {}]],
      ])('keeps only what the object renders of a list or object the option redeclares by %s', (_, declared, list) => {
        const item: RJSFSchema = { type: 'object', properties: { a: { type: 'number' } } };
        const schema: RJSFSchema = {
          type: 'object',
          properties: { list: { type: 'array', items: item }, o: item },
          oneOf: [{ properties: { list: declared, o: declared, tag: { type: 'string' } } }],
        };
        const formData = { list: [{ a: 1, b: 2 }, { b: 4 }], o: { a: 1, b: 2 }, tag: 't' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, showing(0))).toEqual({
          list,
          o: { a: 1 },
          tag: 't',
        });
      });
      it('keeps the items of a list the object holds as a tuple that the option of a list beside the shown one declares past it', () => {
        const item: RJSFSchema = { type: 'object', properties: { a: { type: 'number' } } };
        const schema: RJSFSchema = {
          type: 'object',
          properties: { list: { type: 'array', items: [item], additionalItems: false } },
          anyOf: [{ properties: { x: { type: 'string' } } }],
          oneOf: [{ properties: { list: { type: 'array', items: item } } }],
        };
        const formData = { list: [{ a: 1, b: 2 }, { a: 2 }] };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, showing(0))).toEqual({
          list: [{ a: 1 }, { a: 2 }],
        });
      });
      it('keeps the whole value of a key the option describes by items of no type, where the object has none', () => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [{ properties: { list: { items: { properties: { b: { type: 'number' } } } } } }],
        };
        const formData = { list: [{ b: 2, c: 3 }] };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, showing(0))).toEqual(formData);
      });
      it('keeps the value one of two fields rendering a key keeps, where the other drops it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            n: { type: 'object' },
            s: { type: 'string' },
            list: { type: 'array', items: { type: 'array' } },
          },
          oneOf: [
            {
              properties: {
                n: { type: 'number' },
                s: { type: 'string' },
                list: { type: 'array', items: { type: 'object', properties: { a: { type: 'number' } } } },
              },
            },
          ],
        };
        const formData = { n: 1, s: 'x', list: [{ a: 1, b: 2 }] };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, showing(0))).toEqual({
          n: 1,
          s: 'x',
          list: [{ a: 1 }],
        });
      });
      it("keeps an item the option of a list beside the shown one keeps, where the object's field drops it", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { list: { type: 'array', items: { type: 'array' } } },
          anyOf: [{ properties: { z: { type: 'string' } } }],
          oneOf: [
            {
              properties: {
                list: { type: 'array', items: { type: 'object', properties: { a: { type: 'number' } } } },
              },
            },
          ],
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, { list: [{ a: 1, b: 2 }] })).toEqual({
          list: [{ a: 1 }],
        });
      });
      it('keeps the data below a recursive field the form collapses, level by level', () => {
        const schema: RJSFSchema = {
          definitions: {
            node: { type: 'object', properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } } },
          },
          $ref: '#/definitions/node',
        };
        const formData = { name: 'a', x: 1, child: { name: 'b', y: 2, child: { name: 'c', z: 3 } } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          name: 'a',
          child: { name: 'b', child: { name: 'c' } },
        });
      });
      it('keeps the data of an option the form shows again below itself, which never ends rendering', () => {
        const schema: RJSFSchema = { anyOf: [{ anyOf: [{ $ref: '#' }] }] };
        expect(omitExtraData({ validator: testValidator }, schema, schema, 'x', showing(0))).toBe('x');
      });
      it("keeps a key only the option shown by a closed object's option declares", () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          properties: { kind: { type: 'string' } },
          oneOf: [{ oneOf: [{ properties: { a: { type: 'string' } } }] }],
        };
        const formData = { kind: 'x', a: 'q', z: 1 };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, showing(0))).toEqual({
          kind: 'x',
          a: 'q',
        });
      });
      it("keeps what the object's own field renders of a field whose form state shows none of its options", () => {
        const string = { type: 'string' } as const;
        const schema: RJSFSchema = {
          type: 'object',
          properties: { thing: { type: 'object', properties: { k: string }, oneOf: [{ properties: { a: string } }] } },
        };
        const formData = { thing: { k: 'v', a: 'x', z: 1 } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, showing(-1))).toEqual({
          thing: { k: 'v' },
        });
      });
      it('keeps the keys each allOf entry a custom merge leaves unmerged describes', () => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [{ properties: { a: { type: 'string' } } }, { properties: { b: { type: 'string' } } }],
        };
        const context = { validator: testValidator, customMergeAllOf: identityMergeAllOf };
        expect(omitExtraData(context, schema, schema, { a: 'x', b: 'y', c: 'z' })).toEqual({ a: 'x', b: 'y' });
      });
    });
    describe('an object naming no additionalProperties', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' } },
        patternProperties: { '^n_': { type: 'number' } },
      };
      const formData = { a: 'x', n_1: 1, extra: 'y' };
      const allowing = createSchemaUtils({ validator: testValidator, additionalPropertiesWhenAbsent: 'allow' }, schema);
      it('keeps the keys no property or pattern names where the context allows them', () => {
        expect(allowing.omitExtraData(schema, formData)).toEqual(formData);
      });
      it('omits them where the context forbids them, as it does by default', () => {
        const forbidding = createSchemaUtils(
          { validator: testValidator, additionalPropertiesWhenAbsent: 'forbid' },
          schema,
        );
        expect(forbidding.omitExtraData(schema, formData)).toEqual({ a: 'x', n_1: 1 });
        expect(createSchemaUtils({ validator: testValidator }, schema).omitExtraData(schema, formData)).toEqual({
          a: 'x',
          n_1: 1,
        });
      });
      it('omits them where an unevaluatedProperties forbids them, whatever the context allows', () => {
        const closed: RJSFSchema = { ...schema, unevaluatedProperties: false };
        expect(allowing.omitExtraData(closed, formData)).toEqual({ a: 'x', n_1: 1 });
      });
      it('reads it joined with the option the object shows, which renders no key a closed option leaves over', () => {
        const offering: RJSFSchema = {
          type: 'object',
          oneOf: [
            { properties: { b: { type: 'string' } }, additionalProperties: false },
            { properties: { c: { type: 'string' } } },
          ],
        };
        const utils = createSchemaUtils(
          { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' },
          offering,
        );
        const showing = (index: number): FormFieldState => ({ selectedOption: () => index, isExpanded: () => false });
        expect(utils.omitExtraData(offering, { b: 'x', e: 'y' }, showing(0))).toEqual({ b: 'x' });
        expect(utils.omitExtraData(offering, { c: 'x', e: 'y' }, showing(1))).toEqual({ c: 'x', e: 'y' });
        // The option the data matches best without a fieldState is the one read
        expect(utils.omitExtraData(offering, { b: 'x', e: 'y' })).toEqual({ b: 'x' });
      });
    });
    describe('the extra keys of an object showing an option, judged once as its field renders them', () => {
      const showingFirst: FormFieldState = { selectedOption: () => 0, isExpanded: () => false };
      const omitted = (schema: RJSFSchema, formData: object, allows = false) =>
        createSchemaUtils(
          { validator: testValidator, additionalPropertiesWhenAbsent: allows ? 'allow' : 'forbid' },
          schema,
        ).omitExtraData(schema, formData, showingFirst);

      it("omits a key the object's keyword allows and the closed option it shows does not", () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: true,
          oneOf: [{ properties: { b: { type: 'string' } }, additionalProperties: false }],
        };
        expect(omitted(schema, { b: 'x', e: 'y' })).toEqual({ b: 'x' });
      });
      it("keeps a property the option declares beside an object's additionalProperties: false", () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          oneOf: [{ properties: { b: { type: 'string' } } }],
        };
        expect(omitted(schema, { b: 'x', e: 'y' }, true)).toEqual({ b: 'x' });
      });
      it('reads an option closed through its allOf, as the field retrieves it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [{ properties: { b: { type: 'string' } }, allOf: [{ additionalProperties: false }] }],
        };
        // The merged option rejects `b` as well, so its field renders neither
        expect(omitted(schema, { b: 'x', e: 'y' }, true)).toEqual({});
      });
      it('keeps no extra key the retrieved option stubs, which declares none', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          oneOf: [{ type: 'object', properties: { b: { type: 'string' } } }],
        };
        expect(omitted(schema, { b: 'x', e: 'y' }, true)).toEqual({ b: 'x' });
      });
      it("leaves the extra keys to an option offering options of its own, which judges them with the object's", () => {
        const nested = (outer: RJSFSchema, inner: RJSFSchema): RJSFSchema => ({
          type: 'object',
          properties: { p: { type: 'string' } },
          ...outer,
          oneOf: [{ title: 'A', oneOf: [{ properties: { b: { type: 'string' } }, ...inner }] }],
        });
        const formData = { p: 'o', b: 'x', e: 'y' };
        expect(omitted(nested({}, { additionalProperties: false }), formData, true)).toEqual({ p: 'o', b: 'x' });
        expect(omitted(nested({}, {}), formData, true)).toEqual(formData);
        expect(omitted(nested({ additionalProperties: true }, { additionalProperties: false }), formData)).toEqual({
          p: 'o',
          b: 'x',
        });
        expect(omitted(nested({ additionalProperties: true }, {}), formData)).toEqual(formData);
      });
      it("omits a key the object's own if/then adds past its additionalProperties: false, whichever field judges", () => {
        const base: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          properties: { kind: { type: 'string' } },
          if: { properties: { kind: { const: 'x' } }, required: ['kind'] },
          then: { properties: { extra: { type: 'string' } } },
        };
        const a: RJSFSchema = { properties: { a: { type: 'string' } } };
        const formData = { kind: 'x', extra: 'e', a: 'q' };
        expect(omitted(base, formData)).toEqual({ kind: 'x' });
        expect(omitted({ ...base, oneOf: [a] }, formData)).toEqual({ kind: 'x', a: 'q' });
        // The option offering options of its own judges the keys it renders, `a` among them, and the object's `then`
        // key is still pruned by the object's own keywords
        expect(omitted({ ...base, oneOf: [{ oneOf: [a] }] }, formData)).toEqual({ kind: 'x', a: 'q' });
      });
    });
    it('reads the option the fieldState of each call shows, where an earlier call walked the same rows', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          oneOf: [{ properties: { a: { type: 'string' } } }, { properties: { b: { type: 'string' } } }],
        },
      };
      const shows = (index: number): FormFieldState => ({ selectedOption: () => index, isExpanded: () => false });
      const context = { validator: testValidator };
      const rows = [{ a: 'x', b: 'y' }];
      expect(omitExtraData(context, schema, schema, rows, shows(0))).toEqual([{ a: 'x' }]);
      expect(omitExtraData(context, schema, schema, rows, shows(1))).toEqual([{ b: 'y' }]);
    });
    it('keeps an optional object holding an empty value it requires in each call, where an earlier call walked the same rows', () => {
      const schema: RJSFSchema = {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: { type: 'string' },
            inner: { type: 'object', properties: { c: { type: 'string' } }, required: ['c'] },
          },
          if: { properties: { kind: { const: 'x' } }, required: ['kind'] },
          then: { properties: { t: { type: 'string' } } },
        },
      };
      const context = { validator: testValidator };
      omitExtraData(context, schema, schema, [{ kind: 'x', inner: { c: 'k' } }]);
      expect(omitExtraData(context, schema, schema, [{ kind: 'x', inner: { c: '' } }])).toEqual([
        { kind: 'x', inner: { c: '' } },
      ]);
    });
    it('keeps the keys of the option a field closed beside dependencies merges in, as it renders them', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: { type: 'string' } },
        dependencies: { p: { properties: { q: { type: 'string' } } } },
        additionalProperties: false,
        oneOf: [{ properties: { a: { type: 'string' } } }, { properties: { b: { type: 'number' } }, required: ['b'] }],
      };
      const context = { validator: testValidator };
      expect(omitExtraData(context, schema, schema, { q: 'k', a: 'x', z: 1 })).toEqual({ a: 'x' });
      expect(omitExtraData(context, schema, schema, { p: '1', q: 'k', a: 'x', z: 1 })).toEqual({
        p: '1',
        q: 'k',
        a: 'x',
      });
    });
    describe('an option offering options of its own, whose shown option is closed', () => {
      const closed = (key: string): RJSFSchema => ({
        type: 'object',
        properties: { [key]: { type: 'string' } },
        additionalProperties: false,
      });
      const string: RJSFSchema = { type: 'string' };
      it.each<[string, RJSFSchema, unknown]>([
        [
          'a oneOf',
          { type: 'object', properties: { c: { oneOf: [{ oneOf: [closed('d'), closed('e')] }, string] } } },
          { c: { e: 'x' } },
        ],
        [
          'a nullable anyOf',
          { type: 'object', properties: { c: { anyOf: [{ oneOf: [closed('d')] }, { type: 'null' }] } } },
          { c: { d: 'x' } },
        ],
        [
          'the items of a list',
          { type: 'array', items: { oneOf: [{ oneOf: [closed('d'), closed('e')] }, string] } },
          [{ d: 'x' }],
        ],
      ])('keeps the keys the inner option declares under %s', (_, schema, data) => {
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, data)).toEqual(data);
      });
    });
    describe("a branch's own additionalProperties: false", () => {
      const string: RJSFSchema = { type: 'string' };
      const kindIs = (kind: string): RJSFSchema => ({ properties: { kind: { const: kind } }, required: ['kind'] });
      it.each<[string, RJSFSchema, object, object]>([
        [
          'a then',
          {
            type: 'object',
            properties: { kind: string },
            if: kindIs('a'),
            then: { properties: { kind: {}, extra: string }, additionalProperties: false },
          },
          { kind: 'a', extra: 'v', z: 1 },
          { kind: 'a', extra: 'v' },
        ],
        [
          "a dependencies entry's oneOf option",
          {
            type: 'object',
            properties: { pets: { enum: ['no', 'yes'] } },
            dependencies: {
              pets: {
                oneOf: [
                  { properties: { pets: { const: 'no' } }, additionalProperties: false },
                  { properties: { pets: { const: 'yes' }, age: { type: 'number' } }, additionalProperties: false },
                ],
              },
            },
          },
          { pets: 'yes', age: 3, z: 1 },
          { pets: 'yes', age: 3 },
        ],
        [
          'a then, below an option offering options of its own',
          {
            type: 'object',
            properties: {
              c: {
                oneOf: [
                  {
                    oneOf: [
                      {
                        type: 'object',
                        properties: { kind: string },
                        if: kindIs('a'),
                        then: { properties: { kind: {}, extra: string }, additionalProperties: false },
                      },
                    ],
                  },
                  string,
                ],
              },
            },
          },
          { c: { kind: 'a', extra: 'v', z: 1 } },
          { c: { kind: 'a', extra: 'v' } },
        ],
      ])('keeps the keys %s declares, and drops the others', (_, schema, data, kept) => {
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, data)).toEqual(kept);
      });
      it("keeps the keys a then declares beside the object's own unevaluatedProperties: false, which they are evaluated by", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: string },
          unevaluatedProperties: false,
          if: kindIs('a'),
          then: { properties: { extra: string } },
        };
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, { kind: 'a', extra: 'v', z: 1 })).toEqual({
          kind: 'a',
          extra: 'v',
        });
      });
      it.each<[string, RJSFSchema, object]>([
        ['', { properties: { extra: string } }, { kind: 'a' }],
        // The then's own `false` rejects `kind`, which its `properties` don't name, as a validator reads it
        [' and those the then rejects', { properties: { extra: string }, additionalProperties: false }, {}],
      ])(
        "still drops the keys a then declares past the object's own additionalProperties: false (#5194)%s",
        (_, then, kept) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { kind: string },
            additionalProperties: false,
            if: kindIs('a'),
            then,
          };
          expect(omitExtraData({ validator: miniValidator() }, schema, schema, { kind: 'a', extra: 'v' })).toEqual(
            kept,
          );
        },
      );
      it('drops the keys a branch declares past the additionalProperties: false of the option the object shows', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: string },
          if: kindIs('a'),
          then: { properties: { extra: string } },
          oneOf: [{ properties: { o: string }, additionalProperties: false }],
        };
        expect(
          omitExtraData({ validator: miniValidator() }, schema, schema, { kind: 'a', extra: 'v', o: 'x' }),
        ).toEqual({
          kind: 'a',
          o: 'x',
        });
      });
    });
    describe('an object property only a then or dependencies entry declares, beside a parent taking extra keys', () => {
      const object = (extra?: boolean): RJSFSchema => ({
        type: 'object',
        properties: { a: { type: 'string' } },
        ...(extra === undefined ? {} : { additionalProperties: extra }),
      });
      const withThen = (c: RJSFSchema): RJSFSchema => ({
        type: 'object',
        additionalProperties: true,
        properties: { k: { type: 'string' } },
        if: { properties: { k: { const: 'a' } }, required: ['k'] },
        then: { properties: { c } },
      });
      const withDependency = (c: RJSFSchema): RJSFSchema => ({
        type: 'object',
        additionalProperties: true,
        properties: { k: { type: 'string' } },
        dependencies: { k: { properties: { c } } },
      });
      const formData = { k: 'a', c: { a: 'x', z: 1 } };
      it.each([
        ['a then', withThen],
        ['a dependencies entry', withDependency],
      ])('keeps the keys the object %s declares renders a field for', (_, of) => {
        const context = { validator: miniValidator() };
        expect(omitExtraData(context, of(object()), of(object()), formData)).toEqual({ k: 'a', c: { a: 'x' } });
        expect(omitExtraData(context, of(object(true)), of(object(true)), formData)).toEqual(formData);
      });
    });
    describe('a list of objects offering options', () => {
      const string = { type: 'string' } as const;
      const list = (items: RJSFSchema): RJSFSchema => ({ type: 'array', items });
      const shows = (index: number): FormFieldState => ({ selectedOption: () => index, isExpanded: () => false });
      const offering: RJSFSchema = {
        type: 'object',
        properties: { k: string },
        oneOf: [{ properties: { a: string } }, { properties: { b: string } }],
      };
      const context = { validator: testValidator };
      it('keeps nothing of a row that holds no object', () => {
        const schema = list(offering);
        expect(omitExtraData(context, schema, schema, ['x', { k: 'v', a: '1', z: 2 }])).toEqual([
          undefined,
          { k: 'v', a: '1' },
        ]);
      });
      it("keeps what the row's own field renders where its fieldState names no option", () => {
        const schema = list(offering);
        expect(omitExtraData(context, schema, schema, [{ k: 'v', a: '1', z: 2 }], shows(-1))).toEqual([{ k: 'v' }]);
      });
      it("keeps what the row's own field renders where it shows a false option, as for a false allOf entry", () => {
        const schema = list({
          type: 'object',
          properties: { k: string },
          oneOf: [false, { properties: { b: string } }],
        });
        expect(omitExtraData(context, schema, schema, [{ k: 'v', z: 1 }], shows(0))).toEqual([{ k: 'v' }]);
      });
      it('keeps the whole of a row showing an option holding an object const', () => {
        const schema = list({
          type: 'object',
          properties: { k: string },
          oneOf: [{ const: { k: 'a', x: 1 } }, { properties: { b: string } }],
        });
        expect(omitExtraData(context, schema, schema, [{ k: 'a', x: 1 }])).toEqual([{ k: 'a', x: 1 }]);
      });
      it('keeps what a row showing an option of several types renders', () => {
        const schema = list({
          type: 'object',
          properties: { k: string },
          oneOf: [{ type: ['object', 'null'], properties: { a: string } }, { properties: { b: string } }],
        });
        expect(omitExtraData(context, schema, schema, [{ k: 'a', a: 'x', z: 1 }])).toEqual([{ k: 'a', a: 'x' }]);
      });
      it('keeps what a row naming no type renders', () => {
        const schema = list({
          properties: { k: string },
          oneOf: [{ properties: { a: string } }, { properties: { b: string } }],
        });
        expect(omitExtraData(context, schema, schema, [{ k: 'v', a: '1', z: 2 }])).toEqual([{ k: 'v', a: '1' }]);
      });
      it('keeps the whole of a row showing an option of another type, which takes the whole field', () => {
        const schema = list({
          type: 'object',
          properties: { k: string },
          oneOf: [{ type: 'null' }, { properties: { a: string } }],
        });
        expect(omitExtraData(context, schema, schema, [{ k: 'v', a: '1' }], shows(0))).toEqual([{ k: 'v', a: '1' }]);
      });
      it('keeps what a row of a type the fallback UI pinned renders through an option of another type', () => {
        const pinned: RJSFMarkedSchema = {
          type: 'object',
          [PINNED_TYPE_FLAG]: true,
          properties: { k: string },
          oneOf: [{ type: 'string' }, { properties: { a: string } }],
        };
        const schema = list(pinned);
        expect(omitExtraData(context, schema, schema, [{ k: 'v', a: '1' }], shows(0))).toEqual([{ k: 'v', a: '1' }]);
      });
      it('drops an optional object offering options that holds only empty values', () => {
        const schema = list({
          type: 'object',
          properties: {
            inner: {
              type: 'object',
              properties: { c: string },
              oneOf: [{ properties: { d: string } }, { properties: { e: { type: 'number' } }, required: ['e'] }],
            },
          },
        });
        expect(omitExtraData(context, schema, schema, [{ inner: { c: '' } }, { inner: { c: 'x', z: 1 } }])).toEqual([
          {},
          { inner: { c: 'x' } },
        ]);
      });
    });
    describe('the allOf entries a customMergeAllOf leaves unmerged', () => {
      const context = { validator: testValidator, customMergeAllOf: identityMergeAllOf };
      it('drops the keys only an entry declares under an additionalProperties: false, which rejects them', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          properties: { a: { type: 'string', maxLength: 5 } },
          allOf: [{ properties: { a: { type: 'string' }, b: { type: 'string' } } }],
        };
        expect(omitExtraData(context, schema, schema, { a: 'x', b: 'y', z: 1 })).toEqual({ a: 'x' });
      });
      it('drops the keys of an entry beside an additionalProperties: false and no properties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          allOf: [{ properties: { b: { type: 'string' } } }],
        };
        expect(omitExtraData(context, schema, schema, { b: 'y', z: 1 })).toEqual({});
      });
      it('keeps nothing of a value of another type than the array beside the entries', () => {
        const schema: RJSFSchema = { type: 'array', items: { type: 'string' }, allOf: [{ minItems: 1 }] };
        expect(omitExtraData(context, schema, schema, 'text')).toBeUndefined();
      });
      it('keeps nothing by a false entry', () => {
        const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } }, allOf: [false] };
        expect(omitExtraData(context, schema, schema, { a: 'x', z: 1 })).toEqual({ a: 'x' });
      });
      it.each<[string, RJSFSchema['allOf']]>([
        ['names no type', [{ required: ['a'] }]],
        ['is true', [true, { required: ['a'] }]],
      ])('keeps no extra key by an entry that %s', (_, allOf) => {
        const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } }, allOf };
        expect(omitExtraData(context, schema, schema, { a: 'x', z: 1 })).toEqual({ a: 'x' });
      });
    });
    it('drops the value of a property declared false', () => {
      const schema: RJSFSchema = { type: 'object', properties: { never: false, keep: { type: 'string' } } };
      expect(omitExtraData({ validator: testValidator }, schema, schema, { never: 1, keep: 'y' })).toEqual({
        keep: 'y',
      });
    });
    describe('the option a field without a type shows', () => {
      const shows = (index: number): FormFieldState => ({ selectedOption: () => index, isExpanded: () => false });
      const context = { validator: testValidator };
      it('keeps the whole value of a primitive option', () => {
        const schema: RJSFSchema = { oneOf: [{ type: 'string' }, { type: 'number' }] };
        expect(omitExtraData(context, schema, schema, 'x', shows(0))).toBe('x');
      });
      it('keeps nothing of an option no value meets', () => {
        const schema: RJSFSchema = { oneOf: [{ not: {} }, { type: 'string' }] };
        expect(omitExtraData(context, schema, schema, 'x', shows(0))).toBeUndefined();
      });
      it('keeps the whole value of an option holding an object const', () => {
        const schema: RJSFSchema = { oneOf: [{ const: { x: 1 } }, { type: 'string' }] };
        expect(omitExtraData(context, schema, schema, { x: 1, y: 2 }, shows(0))).toEqual({ x: 1, y: 2 });
      });
      it.each<[string, unknown]>([
        ['an object an array option', { k: 1 }],
        ['a list an object option', ['x']],
        ['a string an object option', 'x'],
      ])('keeps whole %s is shown for', (_, data) => {
        const array = { type: 'array', items: { type: 'string' } } as const;
        const object = { type: 'object', properties: { a: { type: 'string' } } } as const;
        const schema: RJSFSchema = {
          oneOf: Array.isArray(data) || typeof data === 'string' ? [object, array] : [array, object],
        };
        expect(omitExtraData(context, schema, schema, data, shows(0))).toEqual(data);
      });
    });
    it('drops a property whose $ref names a false definition', () => {
      const schema: RJSFSchema = {
        type: 'object',
        definitions: { Never: false },
        properties: { gone: { $ref: '#/definitions/Never' }, keep: { type: 'string' } },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
      expect(schemaUtils.omitExtraData(schema, { gone: 'x', keep: 'y' })).toEqual({ keep: 'y' });
    });
    it('should omit fields not defined in the schema', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: { type: 'string' },
        },
      };
      const formData = {
        foo: 'bar',
        extraField: 'should be omitted',
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual({ foo: 'bar' });
    });

    it('should include nested object fields defined in the schema', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          nested: {
            type: 'object',
            properties: {
              foo: { type: 'string' },
            },
          },
        },
      };
      const formData = {
        nested: {
          foo: 'bar',
          extraField: 'should be omitted',
        },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual({ nested: { foo: 'bar' } });
    });

    it('should handle arrays according to the schema', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          list: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                foo: { type: 'string' },
              },
            },
          },
        },
      };
      const formData = {
        list: [{ foo: 'bar', extraField: 'should be omitted' }, { foo: 'baz' }],
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual({
        list: [{ foo: 'bar' }, { foo: 'baz' }],
      });
    });

    it('should not omit additional properties if the schema allows them', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          level1: {
            type: 'object',
            properties: {
              level2: { type: 'string' },
              mixedMap: {
                type: 'string',
                additionalProperties: true,
              },
            },
          },
        },
      };
      const formData = {
        level1: {
          level2: 'test',
          mixedMap: {
            namedField: 'foo',
            key1: 'val1',
          },
        },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual(formData);
    });

    it('should not omit additional properties when root schema has additionalProperties', () => {
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: {
          type: 'string',
        },
      };
      const formData = {
        key1: 'val1',
        key2: 'val2',
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual(formData);
    });

    it('should not omit additional properties within oneOf', () => {
      const schema: RJSFSchema = {
        oneOf: [
          {
            type: 'object',
            additionalProperties: {
              type: 'string',
            },
          },
        ],
      };
      const formData = {
        key1: 'val1',
        key2: 'val2',
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual(formData);
    });

    it('should keep additional properties but strip extras from defined properties within oneOf', () => {
      const schema: RJSFSchema = {
        oneOf: [
          {
            type: 'object',
            properties: {
              config: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                },
              },
            },
            additionalProperties: true,
          },
        ],
      };
      const formData = {
        config: { name: 'test', extraField: 'should be stripped' },
        dynamicKey: 'should be kept',
      };
      const expectedFormData = {
        config: { name: 'test' },
        dynamicKey: 'should be kept',
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual(expectedFormData);
    });

    it('should keep or strip additional properties in oneOf based on the matched option', () => {
      const schema: RJSFSchema = {
        oneOf: [
          {
            type: 'object',
            properties: {
              discriminator: { type: 'string', const: 'foo' },
            },
            additionalProperties: true,
          },
          {
            type: 'object',
            properties: {
              discriminator: { type: 'string', const: 'bar' },
            },
            additionalProperties: false,
          },
        ],
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      const keptData = { discriminator: 'foo', extra: 'should be kept' };
      expect(schemaUtils.omitExtraData(schema, keptData)).toEqual(keptData);

      const strippedData = { discriminator: 'bar', extra: 'should be stripped' };
      expect(schemaUtils.omitExtraData(schema, strippedData)).toEqual({ discriminator: 'bar' });
    });

    it('should strip extras within a oneOf when the anyOf beside it is made of constants (#5309)', () => {
      const schema: RJSFSchema = {
        anyOf: [{ const: { config: { name: 'test' } } }],
        oneOf: [
          {
            type: 'object',
            properties: { config: { type: 'object', properties: { name: { type: 'string' } } } },
          },
        ],
      };
      const formData = { config: { name: 'test', extraField: 'should be stripped' } };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual({ config: { name: 'test' } });
    });
    it('should leave the data of an enum with a oneOf alone', () => {
      const schema: RJSFSchema = {
        enum: [{ config: { name: 'test', extraField: 'kept' } }],
        oneOf: [
          {
            type: 'object',
            properties: { config: { type: 'object', properties: { name: { type: 'string' } } } },
          },
        ],
      };
      const formData = { config: { name: 'test', extraField: 'kept' } };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual(formData);
    });
    it.each<[string, RJSFSchema, unknown]>([
      ['object oneOf', { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] }, { a: 1 }],
      ['object enum', { type: 'object', enum: [{ a: 1 }, { b: 2 }] }, { a: 1 }],
      [
        'array oneOf',
        {
          type: 'array',
          items: { type: 'object', properties: { x: { type: 'number' } } },
          anyOf: [{ const: [{ x: 1, y: 2 }] }, { const: [] }],
        },
        [{ x: 1, y: 2 }],
      ],
    ])('should keep the whole value picked by a typed %s select', (_, choice, value) => {
      const schema: RJSFSchema = { type: 'object', properties: { choice } };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, { choice: value })).toEqual({ choice: value });
    });
    it.each(['allow', 'forbid'] as const)(
      "should keep the whole value an object's const pins, under additionalPropertiesWhenAbsent: '%s'",
      (additionalPropertiesWhenAbsent) => {
        const schema: RJSFSchema = { type: 'object', properties: { pinned: { type: 'object', const: { a: 1 } } } };
        const schemaUtils = createSchemaUtils({ validator: testValidator, additionalPropertiesWhenAbsent }, schema);

        expect(schemaUtils.omitExtraData(schema, { pinned: { a: 1 } })).toEqual({ pinned: { a: 1 } });
      },
    );
    it('should still prune a typed object whose oneOf is empty', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { choice: { type: 'object', properties: { a: { type: 'number' } }, oneOf: [] } },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, { choice: { a: 1, b: 2 } })).toEqual({ choice: { a: 1 } });
    });
    it('preserves properties from non-matching oneOf options when parent allows additionalProperties', () => {
      // When the parent schema has additionalProperties, keys not in the parent's own `properties`
      // are processed by additionalProperties at the parent level — including keys defined only in
      // the non-selected oneOf branch. This is correct JSON Schema behaviour: the parent's
      // additionalProperties constraint applies to all keys regardless of which oneOf option matched.
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [
          { properties: { kind: { const: 'a' }, foo: { type: 'string' } } },
          { properties: { kind: { const: 'b' }, bar: { type: 'string' } } },
        ],
        additionalProperties: { type: 'string' },
      };
      const formData = { kind: 'a', bar: 'hello', extra: 'keep me' };
      expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
    });

    it('should strip extras from within additional property values with strict schemas', () => {
      const schema: RJSFSchema = {
        oneOf: [
          {
            type: 'object',
            additionalProperties: {
              type: 'object',
              properties: {
                name: { type: 'string' },
              },
              additionalProperties: false,
            },
          },
        ],
      };
      const formData = {
        server1: { name: 'prod', secret: 'oops' },
        server2: { name: 'staging' },
      };
      const expectedFormData = {
        server1: { name: 'prod' },
        server2: { name: 'staging' },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

      expect(schemaUtils.omitExtraData(schema, formData)).toEqual(expectedFormData);
    });

    it('No form data returns undefined', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          foo: { type: 'string' },
        },
      };

      expect(omitExtraData({ validator: testValidator }, schema)).toBeUndefined();
    });

    // ---------------------------------------------------------------------------
    // Scenarios adapted from removeOptionalEmptyObjects.test.ts.
    //
    // omitExtraData filters by schema structure AND prunes optional object properties when
    // every key in the schema-filtered result is both optional (in the inner schema's
    // `required`) and has an empty value (per `isValueEmpty`). Key invariants:
    //   - Scalar properties (string, number, boolean, null) are always kept when schema-defined.
    //   - Required properties are never pruned regardless of their value.
    //   - Optional objects whose required children have empty values are kept — having any
    //     required key in the result prevents the parent from being pruned.
    //   - Optional objects whose only content is optional-and-empty values are pruned.
    // Tests that differ from removeOptionalEmptyObjects are annotated.
    // ---------------------------------------------------------------------------

    describe('basic behavior (removeOptionalEmptyObjects scenarios)', () => {
      it('should return undefined when formData is undefined', () => {
        const schema: RJSFSchema = { type: 'object', properties: {} };
        expect(omitExtraData({ validator: testValidator }, schema, schema)).toBeUndefined();
      });

      it('should return non-object formData as-is', () => {
        const schema: RJSFSchema = { type: 'string' };
        // String type falls through without object/array branching, source is returned.
        expect(omitExtraData({ validator: testValidator }, schema, schema, 'hello')).toEqual('hello');
      });

      it('should return formData as-is when schema is null or undefined', () => {
        const formData = { foo: 'bar' };
        // isEmpty(null) and isEmpty(undefined) are both true, so the schema is treated
        // as a pass-through and source is returned unchanged.
        const withNullSchema = omitExtraData(
          { validator: testValidator },
          // @ts-expect-error: TS2345, a missing schema is what this case checks
          null,
          undefined,
          formData,
        );
        expect(withNullSchema).toEqual({ foo: 'bar' });
        const withUndefinedSchema = omitExtraData(
          { validator: testValidator },
          // @ts-expect-error: TS2345, a missing schema is what this case checks
          undefined,
          undefined,
          formData,
        );
        expect(withUndefinedSchema).toEqual({ foo: 'bar' });
      });

      it('should return formData as-is when schema type is non-object but formData is an object', () => {
        // Schema type 'string' causes omitExtraData to fall through to the scalar branch,
        // where source is returned unchanged — same as removeOptionalEmptyObjects.
        const schema: RJSFSchema = { type: 'string' };
        const formData = { foo: 'bar' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ foo: 'bar' });
      });

      it('strips all formData keys when schema type is object but defines no properties', () => {
        // removeOptionalEmptyObjects returns formData unchanged here because it only prunes
        // by empty-value detection and does not strip keys absent from the schema.
        // omitExtraData returns {} because there are no schema-defined properties to copy.
        const schema: RJSFSchema = { type: 'object' };
        const formData = { foo: 'bar' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({});
      });

      it('should return formData unchanged when there are no empty optional objects', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
            address: {
              type: 'object',
              properties: {
                street: { type: 'string' },
              },
            },
          },
        };
        const formData = {
          name: 'John',
          address: { street: '123 Main St' },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
      });
    });

    describe('the core bug scenario (Issue #4954) — optional empty object pruning', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          test: {
            type: 'object',
            properties: {
              field1: { type: 'string' },
              field2: { type: 'string' },
            },
            required: ['field1', 'field2'],
          },
        },
      };

      it('keeps the optional object when its only content is required-but-empty fields', () => {
        // field1 and field2 are required, so they are preserved by setProperty even though empty.
        // The parent object is not dropped because it still has keys after depth-first filtering.
        const formData = { test: { field1: '', field2: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          test: { field1: '', field2: '' },
        });
      });

      it('should keep the optional object when at least one field has a value', () => {
        const formData = { test: { field1: 'hello', field2: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          test: { field1: 'hello', field2: '' },
        });
      });

      it('should keep the optional object when both fields have values', () => {
        const formData = { test: { field1: 'hello', field2: 'world' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
      });
    });

    describe('required objects — both functions agree they are not removed', () => {
      it('should keep a required object even if its fields are empty strings', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['test'],
          properties: {
            test: {
              type: 'object',
              properties: {
                field1: { type: 'string' },
              },
              required: ['field1'],
            },
          },
        };
        const formData = { test: { field1: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ test: { field1: '' } });
      });

      it('should keep an empty required object its additionalProperties describes', () => {
        // The `required` names the key whatever keyword describes it, so an object the `properties` do not name is as
        // required as one they do
        const schema: RJSFSchema = {
          type: 'object',
          required: ['test'],
          additionalProperties: {
            type: 'object',
            properties: { field1: { type: 'string' } },
          },
        };
        const formData = { test: { field1: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ test: { field1: '' } });
      });
    });

    describe('nested optional objects', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          outer: {
            type: 'object',
            properties: {
              inner: {
                type: 'object',
                properties: {
                  field1: { type: 'string' },
                },
              },
            },
          },
        },
      };

      it('prunes all optional objects when every nested value is empty', () => {
        // Every value is empty so each optional object is pruned bottom-up, leaving {}.
        const formData = { outer: { inner: { field1: '' } } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({});
      });

      it('should keep outer object if inner object has data', () => {
        const formData = { outer: { inner: { field1: 'hello' } } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
      });
    });

    describe('mixed required and optional properties', () => {
      const schema: RJSFSchema = {
        type: 'object',
        required: ['required_field'],
        properties: {
          required_field: { type: 'string' },
          optional_object: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              age: { type: 'number' },
            },
            required: ['name', 'age'],
          },
        },
      };

      it('keeps optional_object when its only content is required-but-empty fields', () => {
        // name is required so it is kept as '' even though empty; age is undefined so it is absent.
        // optional_object still has the 'name' key after depth-first filtering, so it is not pruned.
        const formData = { required_field: 'hello', optional_object: { name: '', age: undefined } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          required_field: 'hello',
          optional_object: { name: '' },
        });
      });

      it('should keep everything when optional object has data', () => {
        const formData = { required_field: 'hello', optional_object: { name: 'John', age: 30 } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
      });
    });

    describe('multiple optional objects', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          obj1: { type: 'object', properties: { field: { type: 'string' } } },
          obj2: { type: 'object', properties: { field: { type: 'string' } } },
          obj3: { type: 'object', properties: { field: { type: 'string' } } },
        },
      };

      it('prunes optional objects whose schema-filtered field values are all empty', () => {
        // obj2.field='' is all-empty so obj2 is pruned; obj1 and obj3 have non-empty values.
        const formData = {
          obj1: { field: 'has data' },
          obj2: { field: '' },
          obj3: { field: 'also has data' },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          obj1: { field: 'has data' },
          obj3: { field: 'also has data' },
        });
      });
    });

    describe('preserves non-object data', () => {
      it('preserves scalars but prunes optional objects whose values are all empty', () => {
        // name and count are scalars kept as-is; optional_obj.value='' is all-empty so optional_obj is pruned.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
            count: { type: 'number' },
            optional_obj: {
              type: 'object',
              properties: {
                value: { type: 'string' },
              },
            },
          },
        };
        const formData = { name: 'Test', count: 42, optional_obj: { value: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          name: 'Test',
          count: 42,
        });
      });
    });

    describe('null values', () => {
      it('keeps a null wherever the schema describes the property holding it', () => {
        // `null` is a value a schema can describe, so it is data rather than an extra key. Each of these
        // properties is described, so each keeps its null: a typed one, one the schema leaves untyped, one
        // allowing several types, and an `additionalProperties` entry the schema puts no constraint on.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            typed: { type: 'null' },
            untyped: {},
            multiType: { type: ['string', 'null'] },
            items: { type: 'array', items: { type: 'null' } },
          },
          additionalProperties: true,
        };
        const formData = { typed: null, untyped: null, multiType: null, items: [null, null], extra: null };

        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
      });
      it('keeps a value of any type a type list allows, pruning an object one by its properties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            v: { type: ['null', 'object', 'string', 'array', 'integer'], properties: { a: { type: 'string' } } },
          },
        };

        for (const v of [null, 'abc', [1, 2], 3]) {
          expect(omitExtraData({ validator: testValidator }, schema, schema, { v })).toEqual({ v });
        }
        expect(omitExtraData({ validator: testValidator }, schema, schema, { v: { a: 'x', b: 'y' } })).toEqual({
          v: { a: 'x' },
        });
        expect(omitExtraData({ validator: testValidator }, schema, schema, { v: true })).toEqual({});
      });
      it('keeps a container value whole under a type list that resolves to another type', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            o: { type: ['string', 'object'] },
            a: { type: ['string', 'array'], items: { type: 'object', properties: {} } },
          },
        };
        const formData = { o: { k: 1 }, a: [{ k: 1 }] };

        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
      });
      it.each<RJSFSchema>([
        { type: ['null', 'object'], properties: { a: { type: 'string' } } },
        { type: ['null', 'array'], items: { type: 'string' } },
      ])('keeps a null held by %j', (v) => {
        const schema: RJSFSchema = { type: 'object', properties: { v } };

        expect(omitExtraData({ validator: testValidator }, schema, schema, { v: null })).toEqual({ v: null });
      });
      it('drops a null held by a key the schema does not describe', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { described: { type: 'null' } },
          additionalProperties: false,
        };

        expect(omitExtraData({ validator: testValidator }, schema, schema, { described: null, extra: null })).toEqual({
          described: null,
        });
      });
    });

    describe('arrays inside optional objects', () => {
      it('prunes the containing optional object when its only field is an empty array', () => {
        // items=[] is treated as empty, so obj (whose only schema-filtered value is []) is pruned.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            obj: {
              type: 'object',
              properties: {
                items: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        };
        const formData = { obj: { items: [] } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({});
      });

      it('should keep optional objects with non-empty arrays', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            obj: {
              type: 'object',
              properties: {
                items: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        };
        const formData = { obj: { items: ['a', 'b'] } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(formData);
      });

      it('strips extra keys and prunes optional objects with all-empty values inside array items', () => {
        // item 0: optionalObj.name='' is all-empty so optionalObj is pruned; id:'1' is kept.
        // item 1: optionalObj.name='Test' is non-empty so optionalObj is kept.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            list: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  optionalObj: {
                    type: 'object',
                    properties: { name: { type: 'string' } },
                  },
                },
              },
            },
          },
        };
        const formData = {
          list: [
            { id: '1', optionalObj: { name: '' } },
            { id: '2', optionalObj: { name: 'Test' } },
          ],
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          list: [{ id: '1' }, { id: '2', optionalObj: { name: 'Test' } }],
        });
      });

      it('prunes optional objects with all-empty values inside root array items', () => {
        // optionalObj.name='' is all-empty so optionalObj is pruned, leaving [{}].
        const schema: RJSFSchema = {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              optionalObj: {
                type: 'object',
                properties: { name: { type: 'string' } },
              },
            },
          },
        };
        const formData = [{ optionalObj: { name: '' } }];
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual([{}]);
      });

      it('filters tuple items by their per-index schema; additionalItems schema filters extra elements', () => {
        // removeOptionalEmptyObjects: [{}, {}, {unknown:''}]
        //   (empty-value pruning within each item's schema; index[2] falls back to {} schema so unknown is kept)
        // omitExtraData: [{val:''}, {extra:''}, {}]
        //   items[0] and additionalItems schemas are applied strictly; index[2] has only properties:{extra},
        //   so {unknown:''} is stripped to {}.
        const schema: RJSFSchema = {
          type: 'array',
          items: [{ type: 'object', properties: { val: { type: 'string' } } }],
          additionalItems: { type: 'object', properties: { extra: { type: 'string' } } },
        };
        const formData = [{ val: '' }, { extra: '' }, { unknown: '' }];
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual([
          { val: '' },
          { extra: '' },
          {},
        ]);
      });

      it('drops tuple elements beyond the items array when additionalItems is absent', () => {
        // removeOptionalEmptyObjects: [{}, {unknown:''}] — preserves index[1] as-is (no schema).
        // omitExtraData: [{val:''}] — only the tuple slots covered by items[] are included;
        //   elements beyond the tuple and without additionalItems are not emitted.
        const schema: RJSFSchema = {
          type: 'array',
          items: [{ type: 'object', properties: { val: { type: 'string' } } }],
        };
        const formData = [{ val: '' }, { unknown: '' }];
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual([{ val: '' }]);
      });

      it('filters prefixItems by their per-index schema, and the items past them by the items beside them', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'object', properties: { val: { type: 'string' } } }],
          items: { type: 'object', properties: { extra: { type: 'string' } } },
        };
        const formData = [
          { val: '', extra: '' },
          { val: '', extra: '' },
        ];
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual([
          { val: '' },
          { extra: '' },
        ]);
      });

      it('keeps the elements at and past a false prefixItems position, whose rows the form renders for the user to remove', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string' }, false, { type: 'string' }],
          items: { type: 'string' },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, ['a', 'b', 'c', 'd'])).toEqual([
          'a',
          'b',
          'c',
          'd',
        ]);
      });

      it.each([false, { $ref: '#/$defs/Never' }, { not: {} }, { not: true }, { allOf: [false] }] as RJSFSchema[])(
        'keeps every element of a list whose items is %j, whose rows the form renders for the user to remove',
        (items) => {
          const schema: RJSFSchema = { $defs: { Never: false }, type: 'array', items };
          expect(omitExtraData({ validator: testValidator }, schema, schema, ['a', { k: 1 }])).toEqual(['a', { k: 1 }]);
        },
      );

      it('drops the elements past prefixItems when no items are beside them', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'object', properties: { val: { type: 'string' } } }],
        };
        const formData = [{ val: '' }, { unknown: '' }];
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual([{ val: '' }]);
      });

      it.each(['prefixItems', 'items'] as const)(
        'filters the elements past a %s tuple by the unevaluatedItems that alone describes them',
        (tupleKey) => {
          const schema: RJSFSchema = {
            type: 'array',
            [tupleKey]: [{ type: 'object', properties: { val: { type: 'string' } } }],
            unevaluatedItems: { type: 'object', properties: { extra: { type: 'string' } } },
          };
          const formData = [
            { val: '', extra: '' },
            { val: '', extra: '' },
            { val: '', extra: '' },
          ];
          expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual([
            { val: '' },
            { extra: '' },
            { extra: '' },
          ]);
        },
      );

      it.each([
        ['prefixItems', 'unevaluatedItems'],
        ['items', 'unevaluatedItems'],
        ['items', 'additionalItems'],
      ] as const)(
        'keeps the elements past a tuple written with %s whose %s is false, whose rows the form renders for the user to remove',
        (tupleKey, restKey) => {
          const schema: RJSFSchema = { type: 'array', [tupleKey]: [{ type: 'string' }], [restKey]: false };
          expect(omitExtraData({ validator: testValidator }, schema, schema, ['a', 'b'])).toEqual(['a', 'b']);
        },
      );

      it('filters the elements past a tuple by the items beside it, rather than by an unevaluatedItems', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string' }],
          items: { type: 'object', properties: { val: { type: 'string' } } },
          unevaluatedItems: { type: 'object', properties: { extra: { type: 'string' } } },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, ['a', { val: '', extra: '' }])).toEqual([
          'a',
          { val: '' },
        ]);
      });

      it('should return array as-is if no changes are made', () => {
        const schema: RJSFSchema = { type: 'array', items: { type: 'string' } };
        const formData = ['a', 'b'];
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(['a', 'b']);
      });

      it('keeps schema-defined content of a required object property', () => {
        // removeOptionalEmptyObjects returns {reqObj: undefined} — the property key is kept because it
        // is required, but its value is set to undefined (the pruned sub-result).
        // omitExtraData returns {reqObj:{foo:''}} — it keeps all schema-defined values.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            reqObj: {
              type: 'object',
              properties: { foo: { type: 'string' } },
            },
          },
          required: ['reqObj'],
        };
        const formData = { reqObj: { foo: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ reqObj: { foo: '' } });
      });

      it('returns source unchanged when the array schema has no items definition', () => {
        // No items schema means there is no filtering rule — preserve the source as-is.
        const schema: RJSFSchema = { type: 'array' };
        const formData = [{ foo: 'bar' }];
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual([{ foo: 'bar' }]);
      });
    });

    describe('optional scalar properties', () => {
      it('keeps optional empty scalar fields — only extra keys absent from the schema are stripped', () => {
        // removeOptionalEmptyObjects removes optionalField because it is optional and ''.
        // omitExtraData keeps optionalField:'' because '' is a valid string value per the schema.
        const schema: RJSFSchema = {
          type: 'object',
          required: ['requiredField'],
          properties: {
            requiredField: { type: 'string' },
            optionalField: { type: 'string' },
          },
        };
        const formData = { requiredField: 'hello', optionalField: '' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          requiredField: 'hello',
          optionalField: '',
        });
      });
    });

    describe('edge cases', () => {
      it('strips keys not in the schema even when they are non-empty', () => {
        // removeOptionalEmptyObjects preserves extra keys (it only prunes by empty-value, not by schema).
        // omitExtraData strips extra and extraEmptyObj because they are not in schema.properties.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        const formData = { name: 'Test', extra: 'data', extraEmptyObj: {} };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ name: 'Test' });
      });

      it('prunes optional objects whose schema-filtered content is all empty', () => {
        // obj.field='' means the entire obj value is all-empty so the optional obj property is pruned.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            obj: {
              type: 'object',
              properties: {
                field: { type: 'string' },
              },
            },
          },
        };
        const formData = { obj: { field: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({});
      });

      it('keeps empty scalar properties but prunes optional objects with all-empty values', () => {
        // name='' is a scalar so it is kept; obj.value='' makes obj all-empty so obj is pruned.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
            obj: {
              type: 'object',
              properties: {
                value: { type: 'string' },
              },
            },
          },
        };
        const formData = { name: '', obj: { value: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ name: '' });
      });

      it('returns undefined when schema type is object but source is a non-object scalar', () => {
        const schema: RJSFSchema = { type: 'object', properties: { foo: { type: 'string' } } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, 'not-an-object')).toBeUndefined();
      });

      it('returns undefined when schema type is array but source is a non-array value', () => {
        const schema: RJSFSchema = { type: 'array', items: { type: 'string' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, 'not-an-array')).toBeUndefined();
      });
    });

    describe('$ref and allOf support', () => {
      it('resolves $ref schemas', () => {
        const schema: RJSFSchema = {
          definitions: { Foo: { type: 'object', properties: { bar: { type: 'string' } } } },
          $ref: '#/definitions/Foo',
        };
        const formData = { bar: 'hello', extra: 'drop' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ bar: 'hello' });
      });

      it('merges allOf schemas and applies the result', () => {
        const schema: RJSFSchema = {
          allOf: [
            { type: 'object', properties: { foo: { type: 'string' } } },
            { properties: { bar: { type: 'number' } } },
          ],
        };
        const formData = { foo: 'hello', bar: 42, extra: 'drop' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          foo: 'hello',
          bar: 42,
        });
      });

      it('drops a value whose allOf merges to false', () => {
        // A `false` among the entries merges to `false`, which no value satisfies: the key goes, rather than keeping
        // the value as it was written with none of the keys the other entries describe filtered out of it
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            forbidden: { allOf: [{ type: 'object', properties: { x: { type: 'string' } } }, false] },
          },
        };
        const formData = { forbidden: { x: 'hi', extra: 'drop' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({});
      });

      // A value its own schema rejects is kept for the validator to report, as 6.11.1 keeps it; a field that allows no
      // value whatever it holds is dropped (#6167)
      describe.each<[string, RJSFSchema | false]>([
        ['false', false],
        ['a $ref to false', { $ref: '#/$defs/Never' }],
      ])('a schema that is %s', (_, never) => {
        const omit = (schema: RJSFSchema, data: unknown) =>
          omitExtraData({ validator: miniValidator() }, schema, schema, data);
        const within = (properties: RJSFSchema['properties'], rest: RJSFSchema = {}): RJSFSchema => ({
          $defs: { Never: false },
          type: 'object',
          properties,
          ...rest,
        });

        it.each<[string, RJSFSchema]>([
          ['the then of its own if', { type: 'string', if: { const: 'b' }, then: never }],
          ['the else of its own if', { type: 'string', if: { const: 'ok' }, else: never }],
        ])('keeps a value that makes %s reject it', (__, s) => {
          const data = { s: 'b', t: 'y' };
          expect(omit(within({ s, t: { type: 'string' } }), data)).toEqual(data);
        });

        it.each<[string, RJSFSchema]>([
          ['then', { if: { const: 'b' }, then: never }],
          ['else', { if: { const: 'ok' }, else: never }],
        ])('drops a value with no type that its own %s rejects, as the form renders no control for it', (__, s) => {
          expect(omit(within({ s, t: { type: 'string' } }), { s: 'b', t: 'y' })).toEqual({ t: 'y' });
          expect(omit({ $defs: { Never: false }, ...s }, 'b')).toBeUndefined();
        });

        it('keeps an array item with no type that its own then rejects, as its row can be removed', () => {
          const schema = within({ a: { type: 'array', items: { if: { const: 'b' }, then: never } } });
          expect(omit(schema, { a: ['a', 'b'] })).toEqual({ a: ['a', 'b'] });
        });

        it.each<[string, RJSFSchema]>([
          ['then of an if every value meets', { type: 'string', if: {}, then: never }],
          ['then of an if that is true', { type: 'string', if: true, then: never }],
          ['else of an if that is false', { type: 'string', if: false, else: never }],
        ])('drops a value the %s rejects, which no value decides', (__, s) => {
          expect(omit(within({ s, t: { type: 'string' } }), { s: 'b', t: 'y' })).toEqual({ t: 'y' });
        });

        it('keeps a value the then of an if that is false never applies to', () => {
          const schema = within({ s: { type: 'string', if: false, then: never }, t: { type: 'string' } });
          expect(omit(schema, { s: 'b', t: 'y' })).toEqual({ s: 'b', t: 'y' });
        });

        it('keeps an object a dependencies entry rejects, without its extra keys', () => {
          const properties: RJSFSchema['properties'] = { name: { type: 'string' }, legacy: { type: 'string' } };
          const root = within(properties, { dependencies: { legacy: never } });
          expect(omit(root, { name: 'n', legacy: 'x', extra: 1 })).toEqual({ name: 'n', legacy: 'x' });
          const nested = within({
            o: { type: 'object', properties, dependencies: { legacy: never } },
            t: { type: 'string' },
          });
          expect(omit(nested, { o: { name: 'n', legacy: 'x', extra: 1 }, t: 'y' })).toEqual({
            o: { name: 'n', legacy: 'x' },
            t: 'y',
          });
        });

        it.each(['anyOf', 'oneOf'] as const)(
          'keeps an object meeting no option of an %s beside or inside a dependencies entry',
          (key) => {
            const options = [never, { properties: { z: { type: 'string' } }, required: ['z'] }];
            const properties: RJSFSchema['properties'] = { s: { type: 'string' }, k: { type: 'string' } };
            const beside = within(properties, { dependencies: { k: ['s'] }, [key]: options });
            const inside = within(properties, { dependencies: { k: { [key]: options } } });
            for (const schema of [beside, inside]) {
              expect(omit(schema, { s: 'x', k: 'y' })).toEqual({ s: 'x', k: 'y' });
            }
          },
        );

        it('keeps an array item its own then rejects', () => {
          const schema = within({ a: { type: 'array', items: { type: 'string', if: { const: 'b' }, then: never } } });
          expect(omit(schema, { a: ['a', 'b', 'c'] })).toEqual({ a: ['a', 'b', 'c'] });
        });

        it('keeps an object its own then rejects, whether or not the if holds for an empty object too', () => {
          const sIsB: RJSFSchema = { properties: { s: { const: 'b' } } };
          for (const condition of [sIsB, { ...sIsB, required: ['s'] }]) {
            const object: RJSFSchema = {
              type: 'object',
              properties: { s: { type: 'string' } },
              if: condition,
              then: never,
            };
            expect(omit({ $defs: { Never: false }, ...object }, { s: 'b', extra: 1 })).toEqual({ s: 'b' });
            const nested = within({ o: object, t: { type: 'string' } });
            expect(omit(nested, { o: { s: 'b', extra: 1 }, t: 'y' })).toEqual({ o: { s: 'b' }, t: 'y' });
          }
        });

        it('keeps a property whose own value makes a condition of its parent reject it, beside its type', () => {
          const schema = within(
            { s: { type: 'string' }, t: { type: 'string' } },
            {
              if: { properties: { s: { const: 'b' } }, required: ['s'] },
              then: { properties: { s: { allOf: [never] } } },
            },
          );
          expect(omit(schema, { s: 'b', t: 'y' })).toEqual({ s: 'b', t: 'y' });
          expect(omit(schema, { s: 'c', t: 'y' })).toEqual({ s: 'c', t: 'y' });
        });

        it('keeps a property a condition of its parent reading its value makes this schema, which keeps its type', () => {
          const reading = (s: RJSFSchema) =>
            within(
              { s, t: { type: 'string' } },
              { if: { properties: { s: { const: 'b' } }, required: ['s'] }, then: { properties: { s: never } } },
            );
          expect(omit(reading({ type: 'string' }), { s: 'b', t: 'y' })).toEqual({ s: 'b', t: 'y' });
          // With no type the form renders no control to correct the value with
          expect(omit(reading({ title: 'S' }), { s: 'b', t: 'y' })).toEqual({ t: 'y' });
        });

        it('prunes a property whose own value makes a condition of its parent reject it as declared without it', () => {
          const box: RJSFSchema = { type: 'object', properties: { y: { type: 'string' } } };
          const schema = within(
            { a: box, b: box, c: { type: 'array', items: box } },
            {
              if: { required: ['a', 'b', 'c'] },
              then: { properties: { b: { allOf: [never] }, c: { allOf: [never] } } },
            },
          );
          expect(omit(schema, { a: { y: 'q' }, b: { y: 'z', extra: 1 }, c: [{ y: 'z', extra: 1 }] })).toEqual({
            a: { y: 'q' },
            b: { y: 'z' },
            c: [{ y: 'z' }],
          });
        });

        it('drops a property a condition of its parent reading another property rejects', () => {
          const schema = within(
            { s: { type: 'string' }, t: { type: 'string' } },
            { if: { properties: { t: { const: 'y' } }, required: ['t'] }, then: { properties: { s: never } } },
          );
          expect(omit(schema, { s: 'b', t: 'y' })).toEqual({ t: 'y' });
          expect(omit(schema, { s: 'b', t: 'n' })).toEqual({ s: 'b', t: 'n' });
        });

        it('drops an emptied optional object a condition of its parent reading its presence rejects', () => {
          const box: RJSFSchema = { type: 'object', properties: { y: { type: 'string' } } };
          const schema = within(
            { a: box, b: box },
            { if: { required: ['a', 'b'] }, then: { properties: { b: { allOf: [never] } } } },
          );
          for (const b of [{}, { y: undefined }, { y: '' }]) {
            expect(omit(schema, { a: { y: 'q' }, b })).toEqual({ a: { y: 'q' } });
          }
          expect(omit(schema, { a: { y: 'q' }, b: { y: 'z' } })).toEqual({ a: { y: 'q' }, b: { y: 'z' } });
        });

        it.each(['anyOf', 'oneOf'] as const)(
          'keeps a value the then or a dependencies entry of the shown option of an %s rejects',
          (key) => {
            const own: RJSFSchema = { properties: { k: { const: 'one' }, y: { type: 'string' } }, required: ['k'] };
            const other: RJSFSchema = {
              properties: { k: { const: 'two' }, z: { type: 'string' } },
              required: ['k', 'z'],
            };
            for (const option of [
              { ...own, if: { properties: { y: { const: 'b' } }, required: ['y'] }, then: never },
              { ...own, dependencies: { y: never } },
            ]) {
              for (const typed of [{ type: 'object' as const }, {}]) {
                const schema: RJSFSchema = { $defs: { Never: false }, ...typed, [key]: [option, other] };
                expect(omit(schema, { k: 'one', y: 'b', extra: 1 })).toEqual({ k: 'one', y: 'b' });
                expect(omit(schema, { k: 'one', y: 'c', extra: 1 })).toEqual({ k: 'one', y: 'c' });
              }
            }
          },
        );

        it.each(['anyOf', 'oneOf'] as const)(
          'keeps a property whose own value makes the then of the shown option of an %s reject it, beside its type',
          (key) => {
            const option: RJSFSchema = {
              properties: { k: { const: 'one' }, s: { type: 'string' } },
              required: ['k'],
              if: { properties: { s: { const: 'b' } }, required: ['s'] },
              then: { properties: { s: never } },
            };
            const other: RJSFSchema = {
              properties: { k: { const: 'two' }, z: { type: 'string' } },
              required: ['k', 'z'],
            };
            const schema = within({ t: { type: 'string' } }, { [key]: [option, other] });
            expect(omit(schema, { k: 'one', s: 'b', t: 'y' })).toEqual({ k: 'one', s: 'b', t: 'y' });
            expect(omit(schema, { k: 'one', s: 'c', t: 'y' })).toEqual({ k: 'one', s: 'c', t: 'y' });
          },
        );

        it.each(['anyOf', 'oneOf'] as const)(
          'reads a shown option of an %s written as true as the option {}, beside a then that rejects the object',
          (key) => {
            const other: RJSFSchema = { properties: { z: { type: 'string' } }, required: ['z'] };
            const rest = { if: { properties: { s: { const: 'b' } }, required: ['s'] }, then: never };
            for (const option of [true, {}]) {
              const typed = within({ s: { type: 'string' } }, { ...rest, [key]: [option, other] });
              expect(omit(typed, { s: 'b' })).toEqual({ s: 'b' });
              // With no type, the object renders only the option selector, which can't correct the value
              expect(omit({ $defs: { Never: false }, ...rest, [key]: [option, other] }, { s: 'b' })).toBeUndefined();
            }
          },
        );

        it('drops a key the parent declares only in a then reading the key itself', () => {
          const then = {
            if: { properties: { s: { const: 'b' } }, required: ['s'] },
            then: { properties: { s: never } },
          };
          expect(omit(within({ t: { type: 'string' } }, then), { s: 'b', t: 'y' })).toEqual({ t: 'y' });
          const open = within({ t: { type: 'string' } }, { ...then, additionalProperties: { type: 'string' } });
          expect(omit(open, { s: 'b', t: 'y' })).toEqual({ t: 'y' });
          expect(omit(open, { s: 'c', t: 'y' })).toEqual({ s: 'c', t: 'y' });
        });

        it('drops an extra key a pattern that is never-valid takes, whichever property its condition reads', () => {
          const patterned = (condition: RJSFSchema) =>
            within(
              { t: { type: 'string' } },
              {
                patternProperties: { '^x': { type: 'string' } },
                if: condition,
                then: { patternProperties: { '^x': never } },
              },
            );
          const tIsY: RJSFSchema = { properties: { t: { const: 'y' } }, required: ['t'] };
          expect(omit(patterned(tIsY), { t: 'y', x: 'q' })).toEqual({ t: 'y' });
          expect(omit(patterned(tIsY), { t: 'n', x: 'q' })).toEqual({ t: 'n', x: 'q' });
          const xIsQ: RJSFSchema = { properties: { x: { const: 'q' } }, required: ['x'] };
          expect(omit(patterned(xIsQ), { t: 'y', x: 'q' })).toEqual({ t: 'y' });
          expect(omit(patterned(xIsQ), { t: 'y', x: 'r' })).toEqual({ t: 'y', x: 'r' });
        });

        it.each<[string, RJSFSchema | false]>([
          ['itself', never],
          ['in an allOf', { allOf: [never] }],
          ['in an allOf beside a type', { allOf: [{ type: 'string' }, never] }],
          ['in an allOf beside an if of its own', { allOf: [never], if: { const: 'b' }, then: { minLength: 1 } }],
          [
            'in an allOf beside a dependencies entry and options no data meets',
            { type: 'object', allOf: [never], dependencies: { k: ['s'] }, anyOf: [never, { required: ['z'] }] },
          ],
        ])('drops a property declared %s, whatever it holds', (__, s) => {
          const schema = within({ s, t: { type: 'string' } });
          expect(omit(schema, { s: 'b', t: 'y' })).toEqual({ t: 'y' });
          expect(omit(schema, { s: { k: 'y' }, t: 'y' })).toEqual({ t: 'y' });
        });
      });

      it('keeps a value whose own then rejects it beside an if that is true whose branch leads back to itself', () => {
        const schema: RJSFSchema = {
          $defs: { A: { type: 'string', if: true, then: { $ref: '#/$defs/A' } } },
          type: 'object',
          properties: { s: { allOf: [{ $ref: '#/$defs/A' }, { if: { const: 'b' }, then: false }] } },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, { s: 'b' })).toEqual({ s: 'b' });
      });

      it('drops an extra key an additionalProperties that allows no value takes', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { t: { type: 'string' } },
          additionalProperties: { type: 'string', not: {} },
        };
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, { t: 'y', x: 'q' })).toEqual({ t: 'y' });
      });

      it.each<[string, RJSFSchema]>([
        ['not: {}', { not: {} }],
        ['not: {} beside a type', { type: 'string', not: {} }],
      ])('drops a property declared %s', (_, s) => {
        const schema: RJSFSchema = { type: 'object', properties: { s, t: { type: 'string' } } };
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, { s: 'b', t: 'y' })).toEqual({ t: 'y' });
      });

      it('treats every key as optional when a property schema is boolean true (no required list)', () => {
        // boolean true is a JSON Schema shorthand for "allow anything". It carries no required list,
        // so setProperty treats all keys in the object value as optional.
        const schema: RJSFSchema = {
          type: 'object',
          properties: { flexible: true },
        };
        // All values in flexible are optional-and-empty → flexible is pruned.
        expect(omitExtraData({ validator: testValidator }, schema, schema, { flexible: { nested: '' } })).toEqual({});
        // A non-empty value keeps flexible.
        expect(omitExtraData({ validator: testValidator }, schema, schema, { flexible: { nested: 'hi' } })).toEqual({
          flexible: { nested: 'hi' },
        });
      });

      it('keeps optional object with required-but-empty fields when the property schema is a $ref', () => {
        // Exercises the $ref resolution path inside setProperty: the required list comes from the
        // referenced definition, not the $ref wrapper schema.
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            Inner: {
              type: 'object',
              required: ['name'],
              properties: { name: { type: 'string' } },
            },
          },
          properties: {
            inner: { $ref: '#/definitions/Inner' },
          },
        };
        const formData = { inner: { name: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ inner: { name: '' } });
      });

      it('keeps the fields of both the keywords beside a $ref and its target, along a chain of references, as the form does', () => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            O: { type: 'object', properties: { a: { type: 'string' } } },
            M: { $ref: '#/definitions/O', properties: { b: { type: 'string' } } },
          },
          properties: {
            v: { $ref: '#/definitions/M' },
            w: { $ref: '#/definitions/O', properties: { c: { type: 'string' } } },
          },
        };
        const formData = { v: { a: 'x', b: 'y', d: 'gone' }, w: { a: 'x', c: 'z', d: 'gone' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          v: { a: 'x', b: 'y' },
          w: { a: 'x', c: 'z' },
        });
      });

      it('keeps the fields beside a $ref to a definition that merges itself in through its allOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            node: { type: 'object', properties: { name: { type: 'string' } }, allOf: [{ $ref: '#/definitions/node' }] },
          },
          properties: { d: { $ref: '#/definitions/node', properties: { sib: { type: 'string' } } } },
        };
        const formData = { d: { name: 'x', sib: 'y', extra: 'gone' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          d: { name: 'x', sib: 'y' },
        });
      });

      it.each(['https://json-schema.org/draft/2019-09/schema', 'https://json-schema.org/draft/2020-12/schema'])(
        "under %s, keeps the fields of both a field's own $ref and the keywords beside it, as the form renders them",
        ($schema) => {
          const schema: RJSFSchema = {
            $schema,
            type: 'object',
            $defs: { Pet: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
            properties: { cat: { $ref: '#/$defs/Pet', properties: { meow: { type: 'string' } } } },
          };
          const formData = { cat: { name: 'x', meow: 'y', extra: 'drop' } };
          expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
            cat: { name: 'x', meow: 'y' },
          });
        },
      );

      it('resolves a $ref under a relative $id against that $id', () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            child: {
              $id: 'child.json',
              type: 'object',
              properties: { a: { $ref: '#/$defs/x' } },
              $defs: { x: { type: 'object', properties: { k: { type: 'string' } } } },
            },
          },
          type: 'object',
          properties: { c: { $ref: 'child.json' } },
        };
        const formData = { c: { a: { k: 'kept', extra: 'drop' }, extra: 'drop' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          c: { a: { k: 'kept' } },
        });
      });

      it('uses customMergeAllOf when provided', () => {
        const schema: RJSFSchema = {
          allOf: [
            { type: 'object', properties: { foo: { type: 'string' } } },
            { properties: { bar: { type: 'number' } } },
          ],
        };
        const merged: RJSFSchema = { type: 'object', properties: { foo: { type: 'string' }, bar: { type: 'number' } } };
        const customMerge = vi.fn().mockReturnValue(merged);
        const formData = { foo: 'hi', bar: 1, extra: 'drop' };
        const result = omitExtraData(
          { validator: testValidator, customMergeAllOf: customMerge },
          schema,
          schema,
          formData,
        );
        expect(customMerge).toHaveBeenCalled();
        expect(result).toEqual({ foo: 'hi', bar: 1 });
      });

      it('keeps the properties of an allOf entry that is a $ref, which the form renders', () => {
        // `shallowAllOfMerge()` hoists an entry's `$ref` onto the merged schema instead of following it, so without
        // resolving the entries first the referenced schema's properties are taken for extra data and deleted
        const schema: RJSFSchema = {
          definitions: { a: { type: 'object', properties: { x: { type: 'string' } } } },
          allOf: [{ $ref: '#/definitions/a' }, { type: 'object', properties: { y: { type: 'string' } } }],
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, { x: 'X', y: 'Y', z: 'Z' })).toEqual({
          x: 'X',
          y: 'Y',
        });
      });

      it('keeps the data of a property the customMergeAllOf adds to an option with keywords beside its $ref', () => {
        // The form merges the keywords beside the `$ref` with the definition it names through the context's merge, so
        // the field that merge adds renders, and its data is not taken for extra data
        const customMergeAllOf = (aSchema: RJSFSchema): RJSFSchema => {
          const merged = shallowAllOfMerge(aSchema);
          return typeof merged === 'boolean'
            ? aSchema
            : { ...merged, properties: { ...merged.properties, fromCustom: { type: 'string' } } };
        };
        const schema: RJSFSchema = {
          definitions: { A: { type: 'object', properties: { kind: { const: 'a' }, shared: { type: 'string' } } } },
          type: 'object',
          properties: {
            p: {
              oneOf: [
                {
                  $ref: '#/definitions/A',
                  title: 'B',
                  properties: { kind: { const: 'b' }, extraB: { type: 'string' } },
                },
              ],
            },
          },
        };
        const formData = { p: { kind: 'b', extraB: 'e', shared: 's', fromCustom: 'typed', extra: 'drop' } };
        expect(omitExtraData({ validator: testValidator, customMergeAllOf }, schema, schema, formData)).toEqual({
          p: { kind: 'b', extraB: 'e', shared: 's', fromCustom: 'typed' },
        });
      });

      it('merges each allOf schema once per call, however many array rows reach it', () => {
        // `omit()` recurses per data node while the `allOf` belongs to the schema, so every row of an array would
        // otherwise repeat a merge that can only reach the same answer. The merge is the observable part: one call
        // for the rows together, rather than one a row
        const schema: RJSFSchema = {
          type: 'object',
          definitions: { audit: { type: 'object', properties: { at: { type: 'string' } } } },
          properties: {
            rows: {
              type: 'array',
              items: { allOf: [{ $ref: '#/definitions/audit' }, { properties: { n: { type: 'number' } } }] },
            },
          },
        };
        const data = {
          rows: [
            { at: 'a', n: 1, drop: 'x' },
            { at: 'b', n: 2, drop: 'y' },
          ],
        };
        const customMergeAllOf = vi.fn((aSchema: RJSFSchema) => shallowAllOfMerge(aSchema) as RJSFSchema);
        expect(omitExtraData({ validator: testValidator, customMergeAllOf }, schema, schema, data)).toEqual({
          rows: [
            { at: 'a', n: 1 },
            { at: 'b', n: 2 },
          ],
        });
        // Both rows share the one merge, whose entries were resolved for it
        expect(customMergeAllOf).toHaveBeenCalledTimes(1);
        const [{ allOf: mergedEntries }] = customMergeAllOf.mock.calls[0];
        const [refEntry, inlineEntry] = (mergedEntries ?? []) as RJSFSchema[];
        // Resolved rather than hoisted, so the merge sees the referenced properties
        expect(refEntry).not.toHaveProperty('$ref');
        expect(refEntry.properties).toEqual({ at: { type: 'string' } });
        expect(inlineEntry).toEqual({ properties: { n: { type: 'number' } } });
      });

      it('leaves a boolean allOf entry alone, since only a subschema object can carry references', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { x: { type: 'string' } },
          allOf: [true, { properties: { y: { type: 'string' } } }],
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, { x: 'X', y: 'Y', z: 'Z' })).toEqual({
          x: 'X',
          y: 'Y',
        });
      });

      it('hands customMergeAllOf the same resolved entries the form resolved with, so it agrees with what rendered', () => {
        // The merge plan follows each `allOf` entry's `$ref` before it merges the entry into the parent, so a merger
        // that rejects an unresolved `$ref` succeeds while rendering. Omission has to hand it the same input, or it
        // takes the merge-failure fallback and deletes data the user can see and edit
        const schema: RJSFSchema = {
          type: 'object',
          definitions: { a: { type: 'object', properties: { x: { type: 'string' } } } },
          properties: { top: { type: 'string' } },
          allOf: [{ $ref: '#/definitions/a' }, { type: 'object', properties: { y: { type: 'string' } } }],
        };
        const customMergeAllOf = ({ allOf, ...rest }: RJSFSchema) => {
          const entries = (allOf ?? []) as RJSFSchema[];
          if (entries.some((entry) => isObject(entry) && '$ref' in entry)) {
            throw new Error('cannot merge an unresolved $ref');
          }
          const merged: RJSFSchema = { ...rest, properties: { ...(rest.properties ?? {}) } };
          entries.forEach((entry) => Object.assign(merged.properties!, entry.properties ?? {}));
          return merged;
        };
        const data = { top: 'T', x: 'X', y: 'Y', z: 'Z' };
        const utils = createSchemaUtils({ validator: testValidator, customMergeAllOf }, schema);
        expect(Object.keys(utils.retrieveSchema(schema, data).properties ?? {})).toEqual(['top', 'x', 'y']);
        expect(utils.omitExtraData(schema, data)).toEqual({ top: 'T', x: 'X', y: 'Y' });
      });

      it('drops the allOf and warns when customMergeAllOf throws, rather than propagating out of Form', () => {
        const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(noop);
        const schema: RJSFSchema = {
          type: 'object',
          properties: { foo: { type: 'string' } },
          allOf: [{ properties: { bar: { type: 'number' } } }],
        };
        const customMergeAllOf = vi.fn().mockImplementation(() => {
          throw new Error('omission merge failed');
        });
        const formData = { foo: 'hi', extra: 'drop' };
        const result = omitExtraData({ validator: testValidator, customMergeAllOf }, schema, schema, formData);
        expect(customMergeAllOf).toHaveBeenCalled();
        expect(result).toEqual({ foo: 'hi' });
        expect(consoleWarnSpy).toHaveBeenCalledWith('could not merge subschemas in allOf:\n', expect.any(Error));
        consoleWarnSpy.mockRestore();
      });

      // Regression test for https://github.com/rjsf-team/react-jsonschema-form/issues/5142
      // When allOf entries contain if/then/else, the merger can only hoist one triple to the
      // parent level; subsequent entries remain in allOf after merging. Without the fix those
      // remaining entries are never processed and their conditional properties are silently dropped.
      it('preserves properties from if/then/else entries that remain in allOf after merging', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            prop1: { type: 'string', enum: ['without required', 'with required'] },
          },
          allOf: [
            {
              if: { properties: { prop1: { const: 'without required' } }, required: ['prop1'] },
              then: {
                properties: {
                  prop3: { type: 'object', properties: { subprop1: { type: 'string' } } },
                },
              },
            },
            {
              if: { properties: { prop1: { const: 'with required' } }, required: ['prop1'] },
              then: {
                required: ['prop2'],
                properties: {
                  prop2: {
                    type: 'object',
                    required: ['subprop1', 'subprop2'],
                    properties: {
                      subprop1: { type: 'string' },
                      subprop2: { type: 'string' },
                    },
                  },
                },
              },
            },
          ],
        };
        const formData = { prop1: 'with required', prop2: { subprop1: '123', subprop2: '456' } };
        // isValid calls, one per allOf entry's if in order: (1) prop1 is not "without required" → false,
        //                                                   (2) prop1 is "with required" → true
        testValidator.setReturnValues({ isValid: [false, true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ prop1: 'with required', prop2: { subprop1: '123', subprop2: '456' } });
      });

      // Regression test for https://github.com/rjsf-team/react-jsonschema-form/issues/3920
      // When there are ≥2 if/then entries in allOf and the merger can only hoist one, the
      // remainingAllOf loop previously returned `source` as the accumulated target (because the
      // allOf entry has no top-level type), aliasing source as the accumulator and causing
      // handleArray to push items onto the same array it was iterating — an infinite growth loop
      // that corrupted the list and dropped the conditional props with numeric-string keys.
      it('preserves numeric-string property keys from multiple if/then allOf conditions (issue #3920)', () => {
        const rankingDetails = {
          type: 'object' as const,
          properties: {
            promotionPeriod: { type: 'integer' as const, minimum: 1, maximum: 12, default: 3 },
            threshold: { type: 'number' as const },
          },
        };
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            list: {
              type: 'array',
              items: { type: 'integer', enum: [0, 1, 2, 3] },
              uniqueItems: true,
            },
          },
          allOf: [
            {
              if: { properties: { list: { contains: { const: 1 } } } },
              then: { properties: { '1': { title: 'Level 1', ...rankingDetails } } },
            },
            {
              if: { properties: { list: { contains: { const: 2 } } } },
              then: { properties: { '2': { title: 'Level 2', ...rankingDetails } } },
            },
            {
              if: { properties: { list: { contains: { const: 3 } } } },
              then: { properties: { '3': { title: 'Level 3', ...rankingDetails } } },
            },
          ],
        };
        const formData = {
          list: [1, 2],
          '1': { promotionPeriod: 5, threshold: 0.8 },
          '2': { promotionPeriod: 7, threshold: 0.5 },
        };
        // isValid calls, one per allOf entry's if in order:
        //   (1) allOf[0] if-condition (list contains 1) → true
        //   (2) allOf[1] if-condition (list contains 2) → true
        //   (3) allOf[2] if-condition (list contains 3) → false
        testValidator.setReturnValues({ isValid: [true, true, false] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({
          list: [1, 2],
          '1': { promotionPeriod: 5, threshold: 0.8 },
          '2': { promotionPeriod: 7, threshold: 0.5 },
        });
      });

      it('preserves oneOf-filtered array content for type:array schemas with no top-level items', () => {
        const schema: RJSFSchema = {
          type: 'array',
          oneOf: [
            { type: 'array', items: { type: 'object', properties: { a: { type: 'string' } } } },
            { type: 'array', items: { type: 'object', properties: { b: { type: 'number' } } } },
          ],
        };
        const formData = [
          { a: 'hello', extra: true },
          { a: 'world', extra: false },
        ];
        // isValid called once to pick the winning oneOf branch (index 0)
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        // extra keys are dropped; array is preserved, not collapsed to []
        expect(result).toEqual([{ a: 'hello' }, { a: 'world' }]);
      });

      it('preserves anyOf-filtered array content for type:array schemas with no top-level items', () => {
        const schema: RJSFSchema = {
          type: 'array',
          anyOf: [
            { type: 'array', items: { type: 'object', properties: { x: { type: 'number' } } } },
            { type: 'array', items: { type: 'object', properties: { y: { type: 'number' } } } },
          ],
        };
        const formData = [
          { x: 1, extra: true },
          { x: 2, extra: false },
        ];
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual([{ x: 1 }, { x: 2 }]);
      });
    });

    describe('patternProperties support', () => {
      it('keeps keys matching a pattern and drops unmatched keys without additionalProperties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^str_': { type: 'string' } },
        };
        const formData = { str_a: 'hello', str_b: 'world', num_c: 42 };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          str_a: 'hello',
          str_b: 'world',
        });
      });

      it('delegates rest keys (not matched by pattern) to additionalProperties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^str_': { type: 'string' } },
          additionalProperties: { type: 'number' },
        };
        const formData = { str_a: 'hello', num_b: 99, num_c: 0 };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          str_a: 'hello',
          num_b: 99,
          num_c: 0,
        });
      });

      it('keeps what every pattern matching a key describes', () => {
        // `retrieveSchema()` stubs such a key with the merge of all of them, so a field edits the value each one
        // describes; filtered by the first matching pattern alone, the rest are dropped out from under those fields
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: {
            '^a': { type: 'object', properties: { x: { type: 'string' } } },
            b$: { type: 'object', properties: { y: { type: 'string' } } },
          },
        };
        const formData = { ab: { x: 'one', y: 'two' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          ab: { x: 'one', y: 'two' },
        });
      });

      it('drops a key one of the patterns matching it forbids', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^a': { type: 'string' }, b$: false },
        };
        const formData = { ab: 'gone', ac: 'kept' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ ac: 'kept' });
      });

      it('keeps a pattern-matched object whose required child is empty', () => {
        // The names a pattern-matched key requires are in the merge of the patterns matching it, not on the `allOf`
        // wrapping them, so an empty required child must not take the object it belongs to with it
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: {
            '^a': { type: 'object', required: ['x'], properties: { x: { type: 'string' } } },
          },
        };
        const formData = { ab: { x: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ ab: { x: '' } });
      });

      it('keeps an empty pattern-matched object the object itself requires', () => {
        // Dropping a key the `required` names leaves data the form then reports as missing, for a key the user has
        // a field for and has filled in as far as it asks them to
        const schema: RJSFSchema = {
          type: 'object',
          required: ['ab'],
          patternProperties: {
            '^a': { type: 'object', properties: { x: { type: 'string' } } },
          },
        };
        const formData = { ab: { x: '' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ ab: { x: '' } });
      });

      it('skips keys already handled by properties when processing patternProperties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { name: { type: 'string' } },
          patternProperties: { '^name': { type: 'string' } },
        };
        const formData = { name: 'Alice', nameExtra: 'Bob' };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          name: 'Alice',
          nameExtra: 'Bob',
        });
      });
    });

    describe('unevaluatedProperties support', () => {
      it('keeps the keys an unevaluatedProperties describes where no additionalProperties evaluates them', () => {
        // `retrieveSchema()` renders those keys and `canExpand()` offers the add button for another, so pruning them
        // would leave the form showing a field whose value the next change deletes
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          unevaluatedProperties: { type: 'number' },
        };
        const formData = { a: 'q', b: 2 };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ a: 'q', b: 2 });
      });

      it('delegates the rest keys of a patternProperties to an unevaluatedProperties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^str_': { type: 'string' } },
          unevaluatedProperties: { type: 'number' },
        };
        const formData = { str_a: 'hello', num_b: 99 };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          str_a: 'hello',
          num_b: 99,
        });
      });

      it('drops the keys an unevaluatedProperties forbids, and the ones any additionalProperties evaluates', () => {
        const forbiddenSchema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          unevaluatedProperties: false,
        };
        expect(omitExtraData({ validator: testValidator }, forbiddenSchema, forbiddenSchema, { a: 'q', b: 2 })).toEqual(
          {
            a: 'q',
          },
        );
        // An `additionalProperties: false` evaluates the key itself, which leaves the `unevaluatedProperties` nothing
        // to say about it, the same precedence `getAdditionalPropertySchema()` reads the two keywords with
        const evaluatedSchema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: false,
          unevaluatedProperties: { type: 'number' },
        };
        expect(omitExtraData({ validator: testValidator }, evaluatedSchema, evaluatedSchema, { a: 'q', b: 2 })).toEqual(
          {
            a: 'q',
          },
        );
      });
    });

    describe('propertyNames support', () => {
      it('returns empty object when propertyNames is defined but no properties are declared', () => {
        // propertyNames only constrains key names — it does not declare which properties are allowed.
        // Without properties/patternProperties/additionalProperties, no keys survive filtering.
        const schema: RJSFSchema = {
          type: 'object',
          propertyNames: { pattern: '^[a-z]+$' },
        };
        const formData = { foo: 'bar', baz: 42 };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({});
      });
    });

    describe('if/then/else (conditions) support', () => {
      it('applies then branch when condition is met', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { type: { type: 'string' } },
          if: { properties: { type: { const: 'A' } } },
          then: { properties: { aField: { type: 'string' } } },
          else: { properties: { bField: { type: 'string' } } },
        };
        const formData = { type: 'A', aField: 'hello', bField: 'drop', extra: 'drop' };
        // isValid returns true → condition is met → then branch
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toMatchObject({ type: 'A', aField: 'hello' });
        expect(result).not.toHaveProperty('bField');
        expect(result).not.toHaveProperty('extra');
      });

      it('applies else branch when condition is not met', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { type: { type: 'string' } },
          if: { properties: { type: { const: 'A' } } },
          then: { properties: { aField: { type: 'string' } } },
          else: { properties: { bField: { type: 'string' } } },
        };
        const formData = { type: 'B', aField: 'drop', bField: 'world', extra: 'drop' };
        // isValid returns false → condition not met → else branch
        testValidator.setReturnValues({ isValid: [false] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toMatchObject({ type: 'B', bField: 'world' });
        expect(result).not.toHaveProperty('aField');
      });

      it('handles boolean true condition (always takes then branch without calling isValid)', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { foo: { type: 'string' } },
          if: true,
          then: { properties: { bar: { type: 'string' } } },
        };
        const formData = { foo: 'a', bar: 'b', extra: 'drop' };
        // boolean condition bypasses isValid; no setReturnValues needed
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toMatchObject({ foo: 'a', bar: 'b' });
      });

      it('returns target unchanged when condition is not met and there is no else branch', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { type: { type: 'string' } },
          if: { properties: { type: { const: 'A' } } },
          then: { properties: { aField: { type: 'string' } } },
          // no else branch — branch === undefined when condition fails
        };
        const formData = { type: 'B', aField: 'drop' };
        // isValid returns false → condition not met → else (branch) is undefined → target returned unchanged
        testValidator.setReturnValues({ isValid: [false] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ type: 'B' });
      });

      it('prunes then-branch keys not in parent properties/patternProperties when additionalProperties:false', () => {
        // Post-pruning mirrors the SJSF behaviour: after all branch merging, any key that is not
        // in the parent schema's own `properties` or matched by `patternProperties` is deleted
        // when additionalProperties is false. 'extra' is only declared in the then-branch, so it
        // is pruned. 'p_field' matches '^p_' and is retained.
        const schema: RJSFSchema = {
          type: 'object',
          properties: { type: { type: 'string' } },
          patternProperties: { '^p_': { type: 'string' } },
          additionalProperties: false,
          if: { properties: { type: { const: 'A' } } },
          then: { properties: { extra: { type: 'string' } } },
        };
        const formData = { type: 'A', p_field: 'keep', extra: 'drop' };
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ type: 'A', p_field: 'keep' });
      });

      it('prunes then-branch keys when parent has additionalProperties:false and no properties', () => {
        // Without a parent `properties` key the known-key set is empty, so all keys that survive
        // branch merging are removed by the post-pruning step.
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          if: { type: 'object' },
          then: { properties: { extra: { type: 'string' } } },
        };
        const formData = { extra: 'keep' };
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({});
      });

      it('returns existing filtered value when then-branch is permissive (true)', () => {
        // Covers the `target ??` short-circuit in omit when schemaDef is `true` and target is truthy.
        // handleConditions calls omit(true, source, filteredObj, false) — since filteredObj is
        // non-null, `target ?? ...` returns target immediately without evaluating the RHS.
        const schema: RJSFSchema = {
          type: 'object',
          properties: { foo: { type: 'string' } },
          if: { type: 'object' },
          then: true,
        };
        const formData = { foo: 'hello', extra: 'drop' };
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ foo: 'hello' });
      });

      it('does not apply the else branch of one allOf condition to the if of another', () => {
        // Broke with @x0k/json-schema-merge 1.0.6: the merge paired the second entry's `else` with the
        // first entry's `if`, so the result also contained `iban: 'DE89370400440532013000'` from the
        // inactive branch. Fixed in 1.1.0.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            country: { type: 'string' },
            payment: { enum: ['card', 'bank'] },
          },
          allOf: [
            {
              if: { properties: { country: { const: 'US' } }, required: ['country'] },
              then: { properties: { zip: { type: 'string' } }, required: ['zip'] },
            },
            {
              if: { properties: { payment: { const: 'card' } }, required: ['payment'] },
              then: { properties: { cardNumber: { type: 'string' } }, required: ['cardNumber'] },
              else: { properties: { iban: { type: 'string' } }, required: ['iban'] },
            },
          ],
        };
        const formData = {
          country: 'DE',
          payment: 'card',
          cardNumber: '4111111111111111',
          iban: 'DE89370400440532013000',
        };
        // the country condition (the first allOf entry) is not met, the payment condition (the second) is
        testValidator.setReturnValues({ isValid: [false, true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ country: 'DE', payment: 'card', cardNumber: '4111111111111111' });
      });
    });

    describe('anyOf support', () => {
      it('applies all anyOf branches when source is undefined', () => {
        const schema: RJSFSchema = {
          anyOf: [
            { type: 'object', properties: { foo: { type: 'string' } } },
            { type: 'object', properties: { bar: { type: 'string' } } },
          ],
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema)).toBeUndefined();
      });

      it('applies all anyOf branches when source is an empty object', () => {
        const schema: RJSFSchema = {
          type: 'object',
          anyOf: [{ properties: { foo: { type: 'string' } } }, { properties: { bar: { type: 'string' } } }],
          properties: { base: { type: 'string' } },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, {})).toEqual({});
      });

      it('returns source unchanged when anyOf contains a permissive (true) branch and source is empty object', () => {
        // anyOf sees {} as empty → applies all branches including the `true` branch.
        // `omit(true, {}, accum, false)` hits the `target ??` RHS with materializeSource=false,
        // returning `undefined` (not the source) to avoid aliasing the accumulator.
        // After all branches, result is still {}, and the outer omit returns {} via ?? source.
        const schema: RJSFSchema = {
          anyOf: [true, { properties: { foo: { type: 'string' } } }],
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, {})).toEqual({});
      });

      it('delegates to oneOf matching logic when source is non-empty', () => {
        const schema: RJSFSchema = {
          type: 'object',
          anyOf: [{ properties: { foo: { type: 'string' } } }, { properties: { bar: { type: 'string' } } }],
        };
        const formData = { foo: 'hello', bar: 'world', extra: 'drop' };
        // isValid: first option matches (true for first candidate)
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toBeDefined();
        // Result should only contain keys from the best-matching anyOf branch
        expect(result).not.toHaveProperty('extra');
      });

      it.each(['anyOf', 'oneOf'] as const)(
        'keeps the data of a field whole where the form state names an index past its %s options, as for an option a custom field shows',
        (keyword) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              thing: {
                type: 'object',
                [keyword]: [{ properties: { a: { type: 'string' } } }, { properties: { b: { type: 'string' } } }],
              },
              other: { type: 'string' },
            },
          };
          const fieldState: FormFieldState = {
            selectedOption: (_fieldPath, options) => options.length,
            isExpanded: () => false,
          };
          const formData = { thing: { a: 'x', own: { deep: 1 } }, other: 'o', extra: 'e' };
          expect(omitExtraData({ validator: testValidator }, schema, schema, formData, fieldState)).toEqual({
            thing: { a: 'x', own: { deep: 1 } },
            other: 'o',
          });
        },
      );

      it.each([
        ['in a then', (list: RJSFSchema): RJSFSchema => ({ if: kindIsK, then: list })],
        ['in an allOf entry', (list: RJSFSchema): RJSFSchema => ({ allOf: [list] })],
        ['on the object itself', (list: RJSFSchema): RJSFSchema => list],
      ])(
        'keeps the whole value of an object whose options %s a custom field shows one outside of, leaving the data handed in untouched',
        (_, place) => {
          const schema: RJSFSchema = {
            type: 'object',
            additionalProperties: false,
            properties: { kind: { type: 'string' } },
            ...place({ oneOf: [{ properties: { x: { type: 'string' } } }, { properties: { y: { type: 'string' } } }] }),
          };
          const fieldState: FormFieldState = {
            selectedOption: (_fieldPath, options) => options.length,
            isExpanded: () => false,
          };
          const formData = deepFreeze({ kind: 'k', e: 'abc', junk: '1' });
          const result = createSchemaUtils({ validator: testValidator }, schema).omitExtraData(
            schema,
            formData,
            fieldState,
          );
          expect(result).toEqual({ kind: 'k', e: 'abc', junk: '1' });
          expect(formData).toEqual({ kind: 'k', e: 'abc', junk: '1' });
        },
      );

      // A customMergeAllOf that leaves the entry unmerged has the entry's list read beside the object's own field, where
      // the default merge reads it on the object's field: the field keeps its whole value either way
      it.each<[string, (list: RJSFSchema) => RJSFSchema]>([
        ['an allOf entry', (list) => ({ allOf: [list] })],
        ['an allOf entry of an allOf entry', (list) => ({ allOf: [{ allOf: [list] }] })],
      ])(
        'keeps the whole value of an object a custom field shows an option outside the list of %s of, whether or not the merge leaves the entry unmerged',
        (_, place) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { kind: { type: 'string' } },
            ...place({
              oneOf: [
                { title: 'A', properties: { x: { type: 'string' } } },
                { title: 'B', properties: { y: { type: 'string' } } },
              ],
            }),
          };
          const showing = (pick: (count: number) => number): FormFieldState => ({
            selectedOption: (_fieldPath, options) => pick(options.length),
            isExpanded: () => false,
          });
          const formData = { kind: 'k', e: 'abc', x: '1' };
          for (const context of [
            { validator: testValidator },
            { validator: testValidator, customMergeAllOf: identityMergeAllOf },
          ]) {
            const schemaUtils = createSchemaUtils(context, schema);
            expect(
              schemaUtils.omitExtraData(
                schema,
                formData,
                showing((count) => count),
              ),
            ).toEqual(formData);
            expect(
              schemaUtils.omitExtraData(
                schema,
                formData,
                showing(() => 0),
              ),
            ).toEqual({ kind: 'k', x: '1' });
          }
        },
      );

      it('keeps the data of the option the form state says a field shows', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            thing: {
              anyOf: [
                { type: 'object', properties: { a: { type: 'string' } } },
                { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
              ],
            },
          },
        };
        const asked: unknown[] = [];
        const fieldState: FormFieldState = {
          selectedOption: (fieldPath, options, formData) => {
            asked.push([fieldPath, options.length, formData]);
            return 0;
          },
          isExpanded: () => false,
        };
        const formData = { thing: { a: 'x', b: 'y' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, fieldState)).toEqual({
          thing: { a: 'x' },
        });
        expect(asked).toEqual([['thing', 2, { a: 'x', b: 'y' }]]);
      });

      it('asks the form state among the options retrieved for the data, as the field renders them', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            thing: {
              anyOf: [
                false,
                {
                  type: 'object',
                  properties: { a: { type: 'string' } },
                  dependencies: { a: { properties: { b: { type: 'string' } } } },
                },
              ],
            },
          },
        };
        const asked: RJSFSchema[][] = [];
        const fieldState: FormFieldState = {
          selectedOption: (_fieldPath, options) => {
            asked.push(options);
            return 1;
          },
          isExpanded: () => false,
        };
        const formData = { thing: { a: 'x', b: 'y', c: 'z' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData, fieldState)).toEqual({
          thing: { a: 'x', b: 'y' },
        });
        expect(asked).toHaveLength(1);
        const [rendered, dependent] = asked[0];
        // The false option allows no value, as the field renders it (#6085)
        expect(Object.keys(rendered)).toEqual(['not']);
        expect(rendered.not).toEqual({});
        expect(Object.keys(dependent.properties ?? {})).toEqual(expect.arrayContaining(['a', 'b']));
      });

      it('hands the form state the same view of a boolean option on every call', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { thing: { anyOf: [true, { type: 'object', properties: { a: { type: 'string' } } }] } },
        };
        const asked: RJSFSchema[][] = [];
        const fieldState: FormFieldState = {
          selectedOption: (_fieldPath, options) => {
            asked.push(options);
            return 1;
          },
          isExpanded: () => false,
        };
        omitExtraData({ validator: testValidator }, schema, schema, { thing: { a: 'x' } }, fieldState);
        omitExtraData({ validator: testValidator }, schema, schema, { thing: { a: 'y' } }, fieldState);
        expect(asked).toHaveLength(2);
        expect(asked[1][0]).toBe(asked[0][0]);
      });

      // The shallow merge keeps `A×B×D`, which retrieval leaves out as a superset of `A×B`, so the field's second option
      // is `D×B` (#5977 review 6)
      // Each row of an array reads the lists alike, whether or not an entry's condition keeps them from being remembered
      it.each<[string, (item: RJSFSchema) => RJSFSchema, unknown]>([
        ['an object', (item) => item, { b: 'x', d: 'y' }],
        [
          'each row of an array',
          (items) => ({ type: 'array', items }),
          [
            { b: 'x', d: 'y' },
            { b: 'z', d: 'w' },
          ],
        ],
        [
          'each row of an array beside an entry holding a condition',
          (item) => ({ type: 'array', items: { ...item, allOf: [...(item.allOf ?? []), { if: true }] } }),
          [
            { b: 'x', d: 'y' },
            { b: 'z', d: 'w' },
          ],
        ],
      ])(
        'reads the option the form state picks for %s among the lists an allOf conjoins as the field offers them',
        (_, wrap, formData) => {
          const req = (key: string): RJSFSchema => ({ properties: { [key]: { type: 'string' } }, required: [key] });
          const B2 = { ...req('b'), title: 'B2' };
          const schema = wrap({
            type: 'object',
            anyOf: [req('a'), req('d')],
            allOf: [{ anyOf: [req('b')] }, { anyOf: [req('d'), B2] }],
          });
          const asked: RJSFSchema[][] = [];
          const fieldState: FormFieldState = {
            selectedOption: (_fieldPath, options) => {
              asked.push(options);
              return 1;
            },
            isExpanded: () => false,
          };
          expect(omitExtraData({ validator: testValidator }, schema, schema, formData, fieldState)).toEqual(formData);
          const rows = Array.isArray(formData) ? formData.length : 1;
          expect(asked.map((options) => options.map(({ required }) => required))).toEqual(
            Array.from({ length: rows }, () => [
              ['a', 'b'],
              ['d', 'b'],
            ]),
          );
        },
      );

      const r = (key: string): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string' } },
        required: [key],
      });
      // The form's list holds the field's own then, and the then of an allOf entry once, so the option is read in it as
      // it stands rather than in the list retrieved again from the merge (#5977 review 7)
      it.each<[string, RJSFSchema, Record<string, string>]>([
        [
          'its own then',
          {
            anyOf: [r('a'), r('d'), r('c')],
            allOf: [{ anyOf: [r('d'), r('c'), r('b')] }],
            if: true,
            then: { anyOf: [r('b'), r('a')] },
          },
          { a: 'x', b: 'y' },
        ],
        [
          "an allOf entry's then",
          { anyOf: [r('c')], allOf: [{ anyOf: [r('d'), r('b')] }, { if: true, then: { anyOf: [r('c'), r('b')] } }] },
          { b: 'x', c: 'y' },
        ],
      ])(
        'keeps the data of the option the form shows among the lists an allOf conjoins beside %s',
        (_, def, formData) => {
          const schema: RJSFSchema = { type: 'object', ...def };
          const keys = (options: unknown) => (options as RJSFSchema[]).map(({ required }) => required);
          const rendered = keys(
            createSchemaUtils({ validator: testValidator }, schema).retrieveSchema(schema, formData).anyOf,
          );
          const shown = rendered.findIndex((required = []) =>
            Object.keys(formData).every((key) => required.includes(key)),
          );
          const asked: unknown[] = [];
          // The form holds its pick only for the list it was made in
          const fieldState: FormFieldState = {
            selectedOption: (_fieldPath, options) => {
              asked.push(keys(options));
              return shown;
            },
            isExpanded: () => false,
          };
          expect(omitExtraData({ validator: testValidator }, schema, schema, formData, fieldState)).toEqual(formData);
          expect(asked[0]).toEqual(rendered);
        },
      );

      it("reads each row's lists anew beside a nested allOf entry whose $ref names a condition", () => {
        const req = (key: string): RJSFSchema => ({ properties: { [key]: { type: 'string' } }, required: [key] });
        const items: RJSFSchema = {
          type: 'object',
          properties: { k: { type: 'number' } },
          anyOf: [req('a'), req('b')],
          allOf: [{ anyOf: [req('a'), req('b')] }, { allOf: [{ $ref: '#/definitions/cond' }] }],
        };
        const schema: RJSFSchema = {
          definitions: {
            cond: { if: { properties: { k: { const: 1 } }, required: ['k'] }, then: { anyOf: [req('c')] } },
          },
          type: 'array',
          items,
        };
        // The `if`, the only schema validated, holds for the row whose `k` is 1
        testValidator.setReturnValues({ isValid: (_checked, data) => isObject(data) && data.k === 1 });
        const asked: unknown[] = [];
        const fieldState: FormFieldState = {
          selectedOption: (_fieldPath, options) => {
            asked.push(options.map(({ required }) => required));
            return 0;
          },
          isExpanded: () => false,
        };
        try {
          omitExtraData({ validator: testValidator }, schema, schema, [{ k: 1 }, { k: 2 }], fieldState);
        } finally {
          // The answer is a function, which later tests' answers don't replace by running out
          testValidator.setReturnValues({ isValid: [] });
        }
        expect(asked).toEqual([
          [
            ['a', 'c'],
            ['b', 'c'],
          ],
          [['a'], ['b']],
        ]);
      });

      it('keeps the value under a false option the form state says the field shows', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { thing: { oneOf: [false, { type: 'object', properties: { a: { type: 'string' } } }] } },
        };
        const fieldState: FormFieldState = { selectedOption: () => 0, isExpanded: () => false };
        expect(omitExtraData({ validator: testValidator }, schema, schema, { thing: { a: 1 } }, fieldState)).toEqual({
          thing: { a: 1 },
        });
      });

      it('applies all anyOf branches when source is an empty array', () => {
        // An empty array is an empty collection — all branches are applied so defaults flow through.
        // Neither branch declares type:'array' so both return undefined; the outer type:'array'
        // block creates a fresh [] as the initial target for handleArray.
        const schema: RJSFSchema = {
          type: 'array',
          anyOf: [{ items: { type: 'string' } }, { items: { type: 'number' } }],
          items: { type: 'string' },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, [])).toEqual([]);
      });

      it('reuses an array target already built by anyOf when outer schema is also type:array', () => {
        // anyOf sees [] as empty → applies all branches.
        // The branch has type:'array' so omit() returns [] as the filtered value.
        // The outer type:'array' block then runs handleArray with that existing [] as target,
        // hitting the Array.isArray(filtered) ? filtered : [] true-branch (filtered is an array).
        const schema: RJSFSchema = {
          type: 'array',
          anyOf: [{ type: 'array', items: { type: 'string' } }],
          items: { type: 'string' },
        };
        expect(omitExtraData({ validator: testValidator }, schema, schema, [])).toEqual([]);
      });
    });

    describe('oneOf with boolean schema entries', () => {
      it('treats boolean true entry as pass-through schema', () => {
        const schema: RJSFSchema = {
          oneOf: [true, { type: 'object', properties: { name: { type: 'string' } } }],
        };
        const formData = { name: 'Alice', extra: 'data' };
        // isValid: first candidate (true→{}) matches
        testValidator.setReturnValues({ isValid: [true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toBeDefined();
      });

      it('treats boolean false entry as a schema that rejects everything', () => {
        const schema: RJSFSchema = {
          oneOf: [false, { type: 'object', properties: { name: { type: 'string' } } }],
        };
        const formData = { name: 'Alice' };
        // isValid: first candidate (false→{not:{}}) does not match, second matches
        testValidator.setReturnValues({ isValid: [false, true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ name: 'Alice' });
      });

      it('keeps the data when a boolean false entry wins, as its { not: {} } names no property', () => {
        const schema: RJSFSchema = {
          oneOf: [false, { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] }],
        };
        testValidator.setReturnValues({ isValid: [false, false] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, { extra: 'data' });
        expect(result).toEqual({ extra: 'data' });
      });
    });

    describe('dependencies support', () => {
      it.each(DEPENDENCY_SPELLINGS)('applies schema dependencies when the trigger key is present (%s)', (_, spell) => {
        const schema: RJSFSchema = spell({
          type: 'object',
          properties: { name: { type: 'string' } },
          dependencies: {
            name: {
              properties: { age: { type: 'number' } },
            },
          },
        });
        const formData = { name: 'Alice', age: 30, extra: 'drop' };
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toMatchObject({ name: 'Alice', age: 30 });
        expect(result).not.toHaveProperty('extra');
      });

      it.each(DEPENDENCY_SPELLINGS)(
        'preserves keys added by a dependency sub-schema even when parent has additionalProperties:false (%s)',
        (_, spell) => {
          // handleDependencies runs AFTER the post-prune step, so dependency-declared properties
          // are never deleted by the additionalProperties:false sweep.
          const schema: RJSFSchema = spell({
            type: 'object',
            properties: { name: { type: 'string' } },
            additionalProperties: false,
            dependencies: {
              name: {
                properties: { age: { type: 'number' } },
              },
            },
          });
          const formData = { name: 'Alice', age: 30, extra: 'drop' };
          const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
          expect(result).toEqual({ name: 'Alice', age: 30 });
        },
      );

      it.each(DEPENDENCY_SPELLINGS)(
        'skips property dependencies (string arrays) and schema dependencies for absent keys (%s)',
        (_, spell) => {
          const schema: RJSFSchema = spell({
            type: 'object',
            properties: { name: { type: 'string' }, email: { type: 'string' } },
            dependencies: {
              name: ['email'],
              email: { properties: { domain: { type: 'string' } } },
            },
          });
          const formData = { name: 'Alice' };
          const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
          expect(result).toEqual({ name: 'Alice' });
        },
      );

      it.each(DEPENDENCY_SPELLINGS)(
        "keeps the key a oneOf is keyed on that only the chosen option declares, where the object's properties don't (%s)",
        (_, spell) => {
          const schema: RJSFSchema = spell({
            type: 'object',
            dependencies: {
              a: {
                oneOf: [
                  { properties: { a: { enum: ['1'] }, b: { type: 'string' } } },
                  { properties: { a: { enum: ['2'] }, c: { type: 'string' } } },
                ],
              },
            },
          });
          const formData = { a: '1', b: 'x', z: 1 };
          const result = omitExtraData({ validator: miniValidator() }, schema, schema, formData);
          expect(result).toEqual({ a: '1', b: 'x' });
        },
      );

      const aDep: RJSFSchema = {
        oneOf: [
          { properties: { a: { enum: ['1'] }, b: { type: 'string' } } },
          { properties: { a: { enum: ['2'] }, c: { type: 'string' } } },
        ],
      };
      // Each way the validator applies the `oneOf` to the entry's data: as the entry, through its `$ref`, as an
      // `allOf` member of it, and nested combinations of both
      const aDepHoldings: [string, RJSFSchema][] = [
        ['inline', aDep],
        ['through $ref', { $ref: '#/definitions/aDep' }],
        ['in an allOf', { allOf: [aDep] }],
        ['in an allOf through $ref', { allOf: [{ $ref: '#/definitions/aDep' }] }],
        ['through a $ref to an allOf', { $ref: '#/definitions/aDepAll' }],
      ];
      it.each(
        DEPENDENCY_SPELLINGS.flatMap(([name, spell]) =>
          [false, true].flatMap((closed) =>
            aDepHoldings.map(
              ([holding, entry]) => [name, holding, closed ? 'closed' : 'open', spell, closed, entry] as const,
            ),
          ),
        ),
      )(
        'keeps the key a oneOf an entry holds is keyed on, which only the chosen option declares (%s, %s, %s)',
        (_, _holding, _closing, spell, closed, entry) => {
          const schema: RJSFSchema = spell({
            type: 'object',
            definitions: { aDep, aDepAll: { allOf: [{ $ref: '#/definitions/aDep' }] } },
            ...(closed ? { additionalProperties: false } : {}),
            dependencies: { a: entry },
          });
          const formData = { a: '1', b: 'x', z: 1 };
          const result = omitExtraData({ validator: miniValidator() }, schema, schema, formData);
          // The object's own `additionalProperties: false` rejects the key it doesn't declare, while the chosen option
          // declares the keys it merges in
          expect(result).toEqual(closed ? { b: 'x' } : { a: '1', b: 'x' });
        },
      );
    });

    describe('a loaded value under a key an unevaluatedProperties: false of the branch taken hides (#6035)', () => {
      const string = { type: 'string' } as const;
      it.each<[string, RJSFSchema, object, object]>([
        [
          'an else',
          {
            type: 'object',
            properties: { kind: { type: 'string', enum: ['simple', 'advanced'] }, extra: string },
            if: { properties: { kind: { const: 'advanced' } }, required: ['kind'] },
            else: { properties: { kind: {} }, unevaluatedProperties: false },
          },
          { kind: 'simple', extra: 'loaded' },
          { kind: 'simple' },
        ],
        [
          'an allOf entry beside a list',
          {
            type: 'object',
            properties: { name: string },
            anyOf: [{ properties: { b: string } }, { properties: { c: string } }],
            allOf: [{ properties: { name: {} }, unevaluatedProperties: false }],
          },
          { name: 'n', b: 'loaded' },
          { name: 'n' },
        ],
      ])('drops it under %s', (_, schema, data, kept) => {
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, data)).toEqual(kept);
      });
    });
    describe('a schema applying itself again through a dependencies entry the data activates (#6052)', () => {
      const string = { type: 'string' } as const;
      const node = (trigger: string, target: string): RJSFSchema => ({
        type: 'object',
        properties: { a: string },
        dependencies: { [trigger]: { $ref: `#/$defs/${target}` } },
      });
      it.each<[string, RJSFSchema, object, object]>([
        ['itself', { $ref: '#/$defs/A', $defs: { A: node('a', 'A') } }, { a: '1' }, { a: '1' }],
        ['each other', { $ref: '#/$defs/A', $defs: { A: node('a', 'B'), B: node('a', 'A') } }, { a: '1' }, { a: '1' }],
        [
          'itself, by a key no schema declares',
          { $ref: '#/$defs/A', $defs: { A: node('z', 'A') } },
          { a: '1', z: '2' },
          { a: '1' },
        ],
      ])('keeps the data of a schema applying %s once', (_, schema, data, kept) => {
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual(kept);
      });
      it('walks once each schema many entries the data activates apply, however they apply each other', () => {
        const keys = Array.from({ length: 12 }, (_, i) => `t${i}`);
        const toSelf = Object.fromEntries(keys.map((key) => [key, { $ref: '#/$defs/A' }]));
        const toEach = Object.fromEntries(keys.map((key) => [key, { $ref: `#/$defs/${key}` }]));
        const own = (key: string, dependencies: RJSFSchema['dependencies']): RJSFSchema => ({
          type: 'object',
          properties: { [key]: string },
          dependencies,
        });
        const triggers = Object.fromEntries(keys.map((key) => [key, '1']));
        const self: RJSFSchema = { $ref: '#/$defs/A', $defs: { A: own('a', toSelf) } };
        expect(omitExtraData({ validator: testValidator }, self, self, { a: '1', ...triggers, z: 1 })).toEqual({
          a: '1',
        });
        const each: RJSFSchema = {
          $ref: '#/$defs/t0',
          $defs: Object.fromEntries(keys.map((key) => [key, own(key, toEach)])),
        };
        expect(omitExtraData({ validator: testValidator }, each, each, { ...triggers, z: 1 })).toEqual(triggers);
      });
    });
    describe('a dependencies entry the data triggers that declares no object', () => {
      const string = { type: 'string' } as const;
      const n: RJSFSchema = {
        type: 'object',
        properties: { a: string, b: string },
        dependencies: { a: { required: ['b'] } },
      };
      const failingIf = { if: { properties: { b: { const: 'q' } } }, then: { properties: { c: string } } };
      it.each<[string, RJSFSchema, object, object]>([
        [
          'a $ref root declaring the trigger',
          { $ref: '#/definitions/n', definitions: { n } },
          { a: 'x', b: 'y', z: 1 },
          { a: 'x', b: 'y' },
        ],
        [
          'a property reached through a $ref declaring the trigger',
          { type: 'object', properties: { o: { $ref: '#/definitions/n' } }, definitions: { n } },
          { o: { a: 'x', b: 'y', secret: 's' } },
          { o: { a: 'x', b: 'y' } },
        ],
        [
          'an object not declaring the trigger',
          { type: 'object', properties: { b: string }, dependencies: { a: { required: ['b'] } } },
          { a: 'x', b: 'y', z: 1 },
          { b: 'y' },
        ],
        [
          'a $ref root whose entry takes no branch of its if',
          {
            $ref: '#/definitions/m',
            definitions: {
              m: { type: 'object', properties: { a: string, b: string }, dependencies: { a: failingIf } },
            },
          },
          { a: 'x', b: 'y', z: 1 },
          { a: 'x', b: 'y' },
        ],
        [
          'an object not declaring the trigger of an entry taking no branch of its if',
          { type: 'object', properties: { b: string }, dependencies: { a: failingIf } },
          { a: 'x', b: 'y', z: 1 },
          { b: 'y' },
        ],
        [
          'an allOf entry declaring the trigger',
          { type: 'object', allOf: [n] },
          { a: 'x', b: 'y', z: 1 },
          { a: 'x', b: 'y' },
        ],
      ])('keeps no extra key by it under %s', (_, schema, data, kept) => {
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, data)).toEqual(kept);
      });
    });
    describe('a dependencies entry whose trigger only a schema beside its own declares', () => {
      const string = { type: 'string' } as const;
      const card = { properties: { card: string }, required: ['card'] };
      const cash = { properties: { cash: string }, required: ['cash'] };
      const entry = { properties: { address: string }, required: ['address'] };
      it.each<[string, RJSFSchema]>([
        ['a oneOf option', { oneOf: [card, cash] }],
        ['an anyOf option', { anyOf: [card, cash] }],
        ['a then', { if: { properties: { name: { const: 'n' } } }, then: { properties: { card: string } } }],
        ['an allOf entry beside its own properties', { allOf: [{ properties: { card: string } }] }],
      ])('keeps the keys it declares where %s declares the trigger', (_, declaring) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { name: string },
          dependencies: { card: entry },
          ...declaring,
        };
        const data = { name: 'n', card: '1', address: 'x' };
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, data)).toEqual(data);
      });
    });
    describe('keys only a schema retrieval leaves unmerged declares', () => {
      const string = { type: 'string' } as const;
      const option = (key: string): RJSFSchema => ({ properties: { [key]: string }, required: [key] });
      const omitted = (schema: RJSFSchema, data: object) =>
        omitExtraData({ validator: miniValidator() }, schema, schema, data);
      it('keeps the keys of a dependencies entry in a then whose trigger only the object declares', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          if: { properties: { a: { const: 'x' } } },
          then: { properties: { c: string }, dependencies: { a: { properties: { b: string }, required: ['b'] } } },
        };
        const data = { a: 'x', b: '1', c: '2' };
        expect(omitted(schema, data)).toEqual(data);
      });
      it('keeps the keys of a dependencies entry in another entry whose trigger only the object declares', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, q: string },
          dependencies: {
            a: { properties: { b: string }, dependencies: { q: { properties: { c: string }, required: ['c'] } } },
          },
        };
        const data = { a: '1', q: '2', b: '3', c: '4' };
        expect(omitted(schema, data)).toEqual(data);
      });
      it.each<[string, RJSFSchema]>([
        ['beside it', {}],
        ['in a then', { if: { properties: { a: { const: 'x' } } }, then: { anyOf: [option('p'), option('q')] } }],
      ])('keeps the keys the oneOf option the data meets declares where the object offers an anyOf %s', (_, beside) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          oneOf: [option('k'), option('m')],
          anyOf: [option('p'), option('q')],
          ...beside,
        };
        const data = { a: 'x', k: '1', p: '2' };
        expect(omitted(schema, data)).toEqual(data);
      });
      it('keeps nothing more for a boolean option of the other list the data meets', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          oneOf: [true, option('m')],
          anyOf: [option('p'), option('q')],
        };
        expect(omitted(schema, { a: 'x', p: '2', z: 1 })).toEqual({ a: 'x', p: '2' });
      });
      // Dropping `p` would leave the data meeting the second option too, so failing the oneOf
      const lists: RJSFSchema = {
        anyOf: [{}],
        oneOf: [{ additionalProperties: true }, { properties: { p: { properties: { b: { enum: ['y'] } } } } }],
      };
      it.each<[string, RJSFSchema]>([
        ['beside it', lists],
        ['in a then', { if: { properties: { a: { const: 'x' } } }, then: lists }],
        ['in an else', { if: { properties: { a: { const: 'x' } }, required: ['a'] }, else: lists }],
        ['in an allOf entry', { allOf: [lists] }],
      ])("keeps the extra keys an option of the other list takes where the object's lists sit %s", (_, beside) => {
        const schema: RJSFSchema = { type: 'object', ...beside };
        expect(omitted(schema, { m: {}, p: { b: 2 } })).toEqual({ p: { b: 2 } });
      });
      it('keeps the keys the option of a list beside dependencies the data meets declares, beside the one merged in', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { m: {} },
          dependencies: { k: { properties: { b: string } } },
          anyOf: [
            { properties: { b: { type: 'number' }, k: { type: 'number' }, m: true } },
            { properties: { c: { const: 'x' }, p: string } },
          ],
        };
        const data = { m: 2, c: 'x', p: 'y' };
        expect(omitted(schema, data)).toEqual(data);
      });
      it.each(['dependencies', 'dependentSchemas'])(
        'keeps the keys of the %s oneOf option the data meets where another option accepts the trigger too',
        (keyword) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            [keyword]: {
              a: {
                oneOf: [
                  { properties: { a: { enum: ['x'] }, b: string }, required: ['b'] },
                  { properties: { a: { enum: ['x', 'y'] }, c: string }, required: ['c'] },
                ],
              },
            },
          };
          const data = { a: 'x', b: '1' };
          expect(omitted(schema, data)).toEqual(data);
        },
      );
      it('keeps under additionalProperties: false the keys of the dependencies oneOf option the trigger chose', () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          properties: { a: string },
          dependencies: {
            a: {
              oneOf: [
                { properties: { a: { enum: ['x'] }, b: string } },
                { properties: { a: { enum: ['y'] }, c: string } },
              ],
            },
          },
        };
        expect(omitted(schema, { a: 'x', b: '1' })).toEqual({ a: 'x', b: '1' });
      });
    });
    describe('an additionalProperties: false a then or dependencies entry brings in', () => {
      const string = { type: 'string' } as const;
      const omitted = (schema: RJSFSchema, data: object) =>
        omitExtraData({ validator: miniValidator() }, schema, schema, data);
      it('drops the keys of the object the then does not declare', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, k: string },
          if: { properties: { k: { const: 'x' } }, required: ['k'] },
          then: { properties: { k: {}, b: string }, additionalProperties: false },
        };
        expect(omitted(schema, { k: 'x', a: '1', b: '2' })).toEqual({ k: 'x', b: '2' });
      });
      it('keeps the keys of the object where the option retrieval merges beside dependencies closes it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { m: string, p: string },
          dependencies: { c: { properties: { b: string } } },
          oneOf: [{ properties: {}, additionalProperties: false }, { properties: {} }],
        };
        expect(omitted(schema, { m: 'x', p: 'y' })).toEqual({ m: 'x', p: 'y' });
      });
      it('drops every key where the then declares none', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: string },
          if: { properties: { k: { const: 'x' } }, required: ['k'] },
          then: { additionalProperties: false },
        };
        expect(omitted(schema, { k: 'x' })).toEqual({});
      });
      it.each<[string, RJSFSchema]>([
        ['', {}],
        [' beside a pattern taking b', { patternProperties: { '^b': string } }],
      ])('drops the keys of the object the entry does not declare%s', (_, pattern) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: string, b: string },
          dependencies: { k: { properties: { k: {}, c: string }, additionalProperties: false, ...pattern } },
        };
        const kept = Object.keys(pattern).length > 0 ? { k: 'x', b: '1', c: '2' } : { k: 'x', c: '2' };
        expect(omitted(schema, { k: 'x', b: '1', c: '2' })).toEqual(kept);
      });
    });
    describe('the option an object shows under its own additionalProperties: false', () => {
      const string = { type: 'string' } as const;
      const options: RJSFSchema[] = [{ properties: { b: string } }, { properties: { c: string } }];
      it.each<[string, RJSFSchema, object]>([
        ['keeps the keys an option of its own list declares', { oneOf: options }, { a: 'x', b: 'y' }],
        [
          'drops the keys an option of a list only an else offers declares (#5194)',
          { if: { properties: { a: { const: 'q' } }, required: ['a'] }, then: {}, else: { oneOf: options } },
          { a: 'x' },
        ],
      ])('%s', (_, lists, kept) => {
        const schema: RJSFSchema = { type: 'object', additionalProperties: false, properties: { a: string }, ...lists };
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, { a: 'x', b: 'y' })).toEqual(kept);
      });
    });
    describe('a key an object only names in required', () => {
      const string = { type: 'string' } as const;
      const omitted = (schema: RJSFSchema, data: object) =>
        omitExtraData({ validator: miniValidator() }, schema, schema, data);
      it.each<[string, RJSFSchema]>([
        ['the object', { type: 'object', properties: { a: string }, required: ['a', 'z'] }],
        [
          'a then',
          {
            type: 'object',
            properties: { a: string },
            if: { properties: { a: { const: 'x' } } },
            then: { required: ['z'] },
          },
        ],
        ['an object declaring no properties', { type: 'object', required: ['a', 'z'] }],
        [
          'an object offering options',
          {
            type: 'object',
            properties: { a: string },
            required: ['a', 'z'],
            anyOf: [{ properties: { a: { const: 'x' } } }],
          },
        ],
      ])('keeps the key whole where %s requires it', (_, schema) => {
        expect(omitted(schema, { a: 'x', z: { q: 1 } })).toEqual({ a: 'x', z: { q: 1 } });
      });
      it('keeps it in a property only a then declares as an object, over a declaration with no type', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: string, c: {} },
          if: { properties: { k: { const: 'x' } } },
          then: { properties: { c: { type: 'object', properties: { a: string }, required: ['z'] } } },
        };
        expect(omitted(schema, { k: 'x', c: { a: '1', z: 1, q: 2 } })).toEqual({ k: 'x', c: { a: '1', z: 1 } });
      });
      it.each<[string, RJSFSchema]>([
        ['an additionalProperties: false', { additionalProperties: false }],
        ['an unevaluatedProperties: false', { unevaluatedProperties: false }],
        ['a false pattern', { patternProperties: { '^z': false } }],
      ])('drops it where %s rejects it', (_, rejects) => {
        const schema: RJSFSchema = { type: 'object', properties: { a: string }, required: ['a', 'z'], ...rejects };
        expect(omitted(schema, { a: 'x', z: 'y' })).toEqual({ a: 'x' });
      });
      it.each<[string, object]>([
        ['beside an empty value', { inner: { b: undefined, a: '' } }],
        ['alone', { inner: { b: undefined } }],
      ])('drops it where the data holds it as undefined, %s, and with it an optional object left empty', (_, data) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { inner: { type: 'object', properties: { a: string }, required: ['b'] } },
        };
        expect(omitted(schema, data)).toStrictEqual({});
      });
      it('drops it where the data holds it as undefined, in a required object', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { inner: { type: 'object', properties: { a: string }, required: ['b'] } },
          required: ['inner'],
        };
        expect(omitted(schema, { inner: { b: undefined, a: 'x' } })).toStrictEqual({ inner: { a: 'x' } });
      });
      it.each<[string, RJSFSchema]>([
        ['an option', { anyOf: [{ properties: { a: string }, required: ['b'] }] }],
        ['a then', { if: { properties: { a: { const: 'x' } } }, then: { required: ['b'] } }],
        ['a dependencies entry', { dependencies: { a: { required: ['b'] } } }],
        ['an allOf entry', { allOf: [{ required: ['b'] }] }],
      ])('drops it where the data holds it as undefined and %s requires it', (_, requires) => {
        const schema: RJSFSchema = { type: 'object', properties: { a: string }, ...requires };
        expect(omitted(schema, { a: 'x', b: undefined })).toStrictEqual({ a: 'x' });
      });
    });
    describe('an object property a then, else or dependencies entry lists as true', () => {
      const object: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
      it.each<[string, RJSFSchema]>([
        ['then', { if: { properties: { k: { const: 'x' } } }, then: { properties: { c: true } } }],
        ['else', { if: { properties: { k: { const: 'y' } } }, else: { properties: { c: true } } }],
        ['dependencies', { dependencies: { k: { properties: { c: true } } } }],
      ])('keeps what the property declares, as the field renders it, where a %s lists it', (_, branch) => {
        const schema: RJSFSchema = { type: 'object', properties: { k: { type: 'string' }, c: object }, ...branch };
        const data = { k: 'x', c: { a: '1', z: 1 } };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).properties?.c).toEqual(object);
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, data)).toEqual({ k: 'x', c: { a: '1' } });
      });
    });
    describe('a subschema a then or dependencies entry writes as true beside its own', () => {
      const string = { type: 'string' } as const;
      const extra: RJSFSchema = { type: 'object', properties: { q: string } };
      const when = { if: { properties: { a: { const: 'x' } } } } as const;
      const omitted = (schema: RJSFSchema, data: object) =>
        omitExtraData({ validator: miniValidator() }, schema, schema, data);

      it.each<[string, RJSFSchema]>([
        ["a then's additionalProperties", { ...when, then: { additionalProperties: true } }],
        ["a dependencies entry's additionalProperties", { dependencies: { a: { additionalProperties: true } } }],
        ["a then's pattern the object does not declare", { ...when, then: { patternProperties: { '^e': true } } }],
        ["a then's property the object does not declare", { ...when, then: { properties: { e: true } } }],
      ])("keeps what the object's additionalProperties declares of an extra key where %s is true", (_, branch) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          additionalProperties: extra,
          ...branch,
        };
        const data = { a: 'x', e: { q: '1', z: 2 } };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).additionalProperties).toEqual(
          extra,
        );
        expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1' } });
      });

      it("drops an extra key the object's additionalProperties: false rejects where a then's is true", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          additionalProperties: false,
          ...when,
          then: { additionalProperties: true },
        };
        expect(omitted(schema, { a: 'x', e: 1 })).toEqual({ a: 'x' });
      });

      it("keeps what the object's pattern declares where a then's same pattern is true", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          patternProperties: { '^e': extra },
          ...when,
          then: { patternProperties: { '^e': true } },
        };
        const data = { a: 'x', e: { q: '1', z: 2 } };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).patternProperties).toEqual({
          '^e': extra,
        });
        expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1' } });
      });

      it("keeps what a list's items declare where a then's items for it are true", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, l: { type: 'array', items: { type: 'object', properties: { x: string } } } },
          ...when,
          then: { properties: { l: { items: true } } },
        };
        const data = { a: 'x', l: [{ x: '1', z: 1 }] };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).properties?.l).toEqual({
          type: 'array',
          items: { type: 'object', properties: { x: string } },
        });
        expect(omitted(schema, data)).toEqual({ a: 'x', l: [{ x: '1' }] });
      });

      it.each<[string, RJSFSchema]>([
        ['the object declares no additionalProperties', { ...when, then: { patternProperties: { '^e': true } } }],
        [
          "the then's own additionalProperties: false takes it",
          { ...when, then: { properties: { a: {} }, patternProperties: { '^e': true }, additionalProperties: false } },
        ],
      ])("keeps an extra key a then's true pattern declares where %s", (_, branch) => {
        const schema: RJSFSchema = { type: 'object', properties: { a: string }, ...branch };
        const data = { a: 'x', e: { q: '1', z: 2 } };
        expect(omitted(schema, data)).toEqual(data);
      });

      it.each<[string, RJSFSchema]>([
        ["a then's", { ...when, then: { unevaluatedProperties: true } }],
        ["an else's", { if: { properties: { a: { const: 'y' } } }, else: { unevaluatedProperties: true } }],
        ["a dependentSchemas entry's", { dependentSchemas: { a: { unevaluatedProperties: true } } }],
      ])(
        "keeps an extra key the object's unevaluatedProperties: false rejects where %s unevaluatedProperties is true",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            unevaluatedProperties: false,
            ...branch,
          };
          const data = { a: 'x', extra: 1 };
          expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).unevaluatedProperties).toBe(true);
          expect(omitted(schema, data)).toEqual(data);
        },
      );

      it("keeps the list's own unevaluatedItems: false under a then's unevaluatedItems of true, and the items past it, whose rows render", () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [string],
          unevaluatedItems: false,
          if: { minItems: 1 },
          then: { unevaluatedItems: true },
        };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, ['x', 1]).unevaluatedItems).toBe(false);
        expect(omitted(schema, ['x', 1])).toEqual(['x', 1]);
      });

      it("keeps a property's own unevaluatedItems: false where a parent's then writes it as true", () => {
        const list: RJSFSchema = { type: 'array', prefixItems: [string], unevaluatedItems: false };
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, l: list },
          ...when,
          then: { properties: { l: { unevaluatedItems: true } } },
        };
        const data = { a: 'x', l: ['1'] };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).properties?.l).toEqual(list);
      });

      it.each<[string, RJSFSchema]>([
        ['a then', { ...when, then: { properties: { a: true, e: true }, additionalProperties: false } }],
        [
          'a dependencies entry',
          { dependencies: { a: { properties: { a: true, e: true }, additionalProperties: false } } },
        ],
        [
          'a dependentSchemas entry',
          { dependentSchemas: { a: { properties: { a: true, e: true }, additionalProperties: false } } },
        ],
        [
          'a then closing by unevaluatedProperties',
          { ...when, then: { properties: { a: true, e: true }, unevaluatedProperties: false } },
        ],
        [
          'a then naming it by a pattern',
          {
            ...when,
            then: { properties: { a: true }, patternProperties: { '^e': true }, additionalProperties: false },
          },
        ],
      ])(
        "keeps what the object's additionalProperties declares of a key %s closing its own keys names as true",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: extra,
            ...branch,
          };
          const data = { a: 'x', e: { q: '1', z: 2 } };
          const retrieved = retrieveSchema({ validator: miniValidator() }, schema, schema, data);
          expect(retrieved.patternProperties?.['^e'] ?? retrieved.properties?.e).toEqual(extra);
          expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1' } });
        },
      );

      it("keeps what a property's additionalProperties declares of a key a parent's then closing it names as true", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, c: { type: 'object', additionalProperties: extra } },
          ...when,
          then: { properties: { c: { properties: { e: true }, additionalProperties: false } } },
        };
        const data = { a: 'x', c: { e: { q: '1', z: 2 } } };
        expect(omitted(schema, data)).toEqual({ a: 'x', c: { e: { q: '1' } } });
      });

      it("drops a key a then closing its own keys names as true where the object's additionalProperties is false", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          additionalProperties: false,
          ...when,
          then: { properties: { a: true, e: true }, additionalProperties: false },
        };
        expect(omitted(schema, { a: 'x', e: 1 })).toEqual({ a: 'x' });
      });

      it.each<[string, RJSFSchema[]]>([
        ['a property', [{ properties: { e: true } }]],
        [
          'a property, beside its own additionalProperties: false',
          [{ properties: { a: true, e: true }, additionalProperties: false }],
        ],
        [
          'a pattern, beside its own additionalProperties: false',
          [{ properties: { a: true }, patternProperties: { '^e': true }, additionalProperties: false }],
        ],
      ])(
        "keeps what the object's additionalProperties declares of a key an allOf entry names as true by %s",
        (_, allOf) => {
          const schema: RJSFSchema = { type: 'object', properties: { a: string }, additionalProperties: extra, allOf };
          const data = { a: 'x', e: { q: '1', z: 2 } };
          expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1' } });
        },
      );

      it("fills the defaults the object's additionalProperties declares for a key a then closing its own keys names as true", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          additionalProperties: { type: 'object', properties: { q: { type: 'string', default: 'd' } } },
          ...when,
          then: { properties: { a: true, e: true }, additionalProperties: false },
        };
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
        expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x', e: { q: 'd' } });
      });

      it.each<[string, RJSFSchema, object, object]>([
        [
          "the object's own pattern",
          { patternProperties: { '^xy': extra } },
          { xyz: { q: '1', z: 2 } },
          { xyz: { q: '1' } },
        ],
        [
          "the object's own property",
          { properties: { a: string, xyz: extra } },
          { xyz: { q: '1', z: 2 } },
          { xyz: { q: '1' } },
        ],
        ["the object's additionalProperties", {}, { xa: 'v' }, { xa: 'v' }],
        [
          "the object's additionalProperties beside its own pattern",
          { patternProperties: { '^xy': extra }, additionalProperties: extra },
          { xa: { q: '1', z: 2 } },
          { xa: { q: '1' } },
        ],
      ])("reads a key a closing then's true pattern matches by %s, as the validator does", (_, own, keys, kept) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          additionalProperties: string,
          ...own,
          ...when,
          then: { properties: { a: true }, patternProperties: { '^x': true }, additionalProperties: false },
        };
        expect(omitted(schema, { a: 'x', ...keys })).toEqual({ a: 'x', ...kept });
      });

      it.each<[string, RJSFSchema]>([
        ['a then', { ...when, then: { properties: { xa: true }, required: ['xa'] } }],
        ['a dependencies entry', { dependencies: { a: { properties: { xa: true }, required: ['xa'] } } }],
      ])(
        "reads a property %s names as true by the object's own pattern under its additionalProperties: false",
        (_, branch) => {
          const pattern: RJSFSchema = { type: 'string', title: 'Pat' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            patternProperties: { '^x': pattern },
            additionalProperties: false,
            ...branch,
          };
          const data = { a: 'x', xa: 'v' };
          expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).properties?.xa).toEqual(pattern);
          expect(omitted(schema, data)).toEqual(data);
        },
      );

      const ownSchemaSpellings: [string, RJSFSchema][] = [
        ['a then', { ...when, then: { properties: { e: { type: 'object', properties: { r: string } } } } }],
        [
          'an else',
          {
            if: { properties: { a: { const: 'y' } } },
            else: { properties: { e: { type: 'object', properties: { r: string } } } },
          },
        ],
        [
          'a dependencies entry',
          { dependencies: { a: { properties: { e: { type: 'object', properties: { r: string } } } } } },
        ],
        [
          'a dependentSchemas entry',
          { dependentSchemas: { a: { properties: { e: { type: 'object', properties: { r: string } } } } } },
        ],
        [
          'an allOf entry beside one naming it as true',
          {
            allOf: [{ properties: { e: true } }, { properties: { e: { type: 'object', properties: { r: string } } } }],
          },
        ],
        ['an allOf entry', { allOf: [{ properties: { e: { type: 'object', properties: { r: string } } } }] }],
      ];
      it.each(ownSchemaSpellings)(
        "keeps what the object's additionalProperties declares of a key %s gives a schema of its own",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: extra,
            ...branch,
          };
          const data = { a: 'x', e: { q: '1', r: '2', z: 2 } };
          expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).properties?.e).toEqual({
            type: 'object',
            properties: { r: string, q: string },
          });
          expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1', r: '2' } });
        },
      );

      it("reads a key a then gives a schema of its own by the object's pattern it matches, not its additionalProperties", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          patternProperties: { '^e': extra },
          additionalProperties: string,
          ...when,
          then: { properties: { e: { type: 'object', properties: { r: string } } } },
        };
        const data = { a: 'x', e: { q: '1', r: '2', z: 2 } };
        expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1', r: '2' } });
      });

      it("keeps what a property's additionalProperties declares of a key a parent's then gives a schema of its own", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, c: { type: 'object', additionalProperties: extra } },
          ...when,
          then: { properties: { c: { properties: { e: { type: 'object', properties: { r: string } } } } } },
        };
        const data = { a: 'x', c: { e: { q: '1', r: '2', z: 2 } } };
        expect(omitted(schema, data)).toEqual({ a: 'x', c: { e: { q: '1', r: '2' } } });
      });

      const extraField: RJSFSchema = { type: 'string', title: 'Extra', default: 'dd', readOnly: true };
      const keySpellings = (key: RJSFSchema | boolean): [string, RJSFSchema][] => [
        ['a then', { ...when, then: { properties: { k: key } } }],
        ['an else', { if: { properties: { a: { const: 'y' } } }, else: { properties: { k: key } } }],
        ['a dependencies entry', { dependencies: { a: { properties: { k: key } } } }],
        ['a dependentSchemas entry', { dependentSchemas: { a: { properties: { k: key } } } }],
        ['an allOf entry', { allOf: [{ properties: { k: key } }] }],
      ];
      const fieldOfK = (schema: RJSFSchema) => {
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
        return {
          k: schemaUtils.retrieveSchema(schema, { a: 'x' }).properties?.k,
          defaults: schemaUtils.getDefaultFormState(schema, { a: 'x' }),
        };
      };
      it.each(keySpellings(string))(
        "gives a key %s declares the title, default and readOnly of the object's additionalProperties",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: extraField,
            ...branch,
          };
          expect(fieldOfK(schema)).toEqual({ k: extraField, defaults: { a: 'x', k: 'dd' } });
        },
      );

      // A declaration of the key by name decides its title and default over the additionalProperties reading it, while
      // any schema applying to it can make it read-only, but for a branch's own readOnly: false, as a branch overrides
      it.each<[string, RJSFSchema, boolean]>(
        keySpellings({ type: 'string', title: 'Own', default: 'own', readOnly: false }).map(([name, branch]) => [
          name,
          branch,
          name === 'an allOf entry',
        ]),
      )(
        "keeps the title and default a key %s declares over the object's additionalProperties'",
        (_, branch, readOnly) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: extraField,
            ...branch,
          };
          expect(fieldOfK(schema)).toEqual({
            k: { type: 'string', title: 'Own', default: 'own', readOnly },
            defaults: { a: 'x', k: 'own' },
          });
        },
      );

      it.each([
        ...keySpellings({ type: 'object', properties: { q: { type: 'string', title: 'Own', default: 'own' } } }),
        [
          'an allOf entry beside one naming it as true',
          {
            allOf: [
              { properties: { k: true } },
              {
                properties: {
                  k: { type: 'object', properties: { q: { type: 'string', title: 'Own', default: 'own' } } },
                },
              },
            ],
          },
        ] satisfies [string, RJSFSchema],
      ])(
        "keeps the default a key %s declares below it over the one the object's additionalProperties declares there",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: {
              type: 'object',
              properties: { q: { type: 'string', title: 'Extra', default: 'dd' } },
            },
            ...branch,
          };
          expect(fieldOfK(schema).defaults).toEqual({ a: 'x', k: { q: 'own' } });
        },
      );

      it.each<[string, RJSFSchema | boolean]>([
        ['true', true],
        ['{}', {}],
      ])(
        "keeps of a key the object declares as %s only what a then's own additionalProperties declares, as its field renders",
        (_, declaration) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string, k: declaration },
            ...when,
            then: {
              properties: { a: string },
              additionalProperties: { type: 'object', properties: { q: string } },
            },
          };
          const formData = { a: 'x', k: { q: '1', z: '2' } };
          expect(omitExtraData({ validator: miniValidator() }, schema, schema, formData)).toEqual({
            a: 'x',
            k: { q: '1' },
          });
        },
      );

      it.each<[string, RJSFSchema, unknown]>([
        ['its own', { ...when, then: { properties: { c: { properties: { k: string } } } } }, 'dd'],
        [
          'a title and default of its own',
          {
            ...when,
            then: { properties: { c: { properties: { k: { type: 'string', title: 'Own', default: 'own' } } } } },
          },
          'own',
        ],
      ])(
        "fills a property's key a parent's then gives %s by the property's additionalProperties",
        (_, branch, filled) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string, c: { type: 'object', additionalProperties: { type: 'string', default: 'dd' } } },
            ...branch,
          };
          const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
          expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x', c: { k: filled } });
        },
      );

      it.each<[string, RJSFSchema, boolean]>([
        [
          'an allOf entry',
          { allOf: [{ properties: { k: { type: 'string', title: 'Own', default: 'own', readOnly: false } } }] },
          true,
        ],
        [
          'a then',
          { ...when, then: { properties: { k: { type: 'string', title: 'Own', default: 'own', readOnly: false } } } },
          false,
        ],
        [
          'the object',
          { properties: { a: string, k: { type: 'string', title: 'Own', default: 'own', readOnly: false } } },
          true,
        ],
      ])(
        "keeps the title and default a key %s declares over the object's pattern it matches",
        (_, branch, readOnly) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            patternProperties: { '^k': extraField },
            ...branch,
          };
          expect(fieldOfK(schema)).toEqual({
            k: { type: 'string', title: 'Own', default: 'own', readOnly },
            defaults: { a: 'x', k: 'own' },
          });
        },
      );

      const ownK: RJSFSchema = { type: 'string', title: 'Own', default: 'own', readOnly: false };
      const branchSpellings = (branch: RJSFSchema): [string, RJSFSchema][] => [
        ['a then', { ...when, then: branch }],
        ['an else', { if: { properties: { a: { const: 'y' } } }, else: branch }],
        ['a dependencies entry', { dependencies: { a: branch } }],
        ['a dependentSchemas entry', { dependentSchemas: { a: branch } }],
      ];

      it.each(branchSpellings({ properties: { k: string } }))(
        "keeps the title and default an allOf entry declares for a key %s declares too over the object's additionalProperties'",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: extraField,
            allOf: [{ properties: { k: ownK } }],
            ...branch,
          };
          expect(fieldOfK(schema)).toEqual({ k: { ...ownK, readOnly: true }, defaults: { a: 'x', k: 'own' } });
        },
      );

      it.each([
        ...branchSpellings({ additionalProperties: extraField }).map(([name, branch]): [string, RJSFSchema] => [
          `the additionalProperties of ${name}`,
          branch,
        ]),
        ...branchSpellings({ patternProperties: { '^k': extraField } }).map(([name, branch]): [string, RJSFSchema] => [
          `a pattern of ${name}`,
          branch,
        ]),
      ])('keeps the title and default the object declares for a key over %s, which makes it read-only', (_, branch) => {
        const schema: RJSFSchema = { type: 'object', properties: { a: string, k: ownK }, ...branch };
        expect(fieldOfK(schema)).toEqual({ k: { ...ownK, readOnly: true }, defaults: { a: 'x', k: 'own' } });
      });

      it.each<[string, RJSFSchema]>([
        [
          "an allOf entry's additionalProperties",
          { allOf: [{ properties: { a: string }, additionalProperties: extraField }] },
        ],
        ["an allOf entry's pattern", { allOf: [{ patternProperties: { '^k': extraField } }] }],
      ])('makes a key the object declares readOnly: false read-only by %s', (_, entry) => {
        const schema: RJSFSchema = { type: 'object', properties: { a: string, k: ownK }, ...entry };
        expect(fieldOfK(schema)).toEqual({ k: { ...ownK, readOnly: true }, defaults: { a: 'x', k: 'own' } });
      });

      it.each<[string, RJSFSchema]>([
        ['a then', { ...when, then: { properties: { k: { readOnly: false } } } }],
        ['a dependencies entry', { dependencies: { a: { properties: { k: { readOnly: false } } } } }],
      ])("keeps a key editable whose readOnly: false %s declares, over the object's read-only pattern", (_, branch) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, k: ownK },
          patternProperties: { '^k': extraField },
          ...branch,
        };
        expect(fieldOfK(schema)).toEqual({ k: ownK, defaults: { a: 'x', k: 'own' } });
      });

      it("fills no default of an allOf entry's additionalProperties that can't merge with the object's declaration of a key", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, k: { type: 'number' } },
          allOf: [{ properties: { b: string }, additionalProperties: { type: 'string', default: 'dd' } }],
        };
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
        expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x' });
      });

      it.each(branchSpellings({ additionalProperties: extraField }))(
        "keeps the title the object's pattern gives a declared key over the additionalProperties of %s, which makes it read-only",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string, k: string },
            patternProperties: { '^k': { title: 'Pattern', readOnly: false } },
            ...branch,
          };
          expect(fieldOfK(schema)).toEqual({
            k: { type: 'string', title: 'Pattern', default: 'dd', readOnly: true },
            defaults: { a: 'x', k: 'dd' },
          });
        },
      );

      const nestedQ = (title: string, fill: string): RJSFSchema => ({
        type: 'object',
        properties: { q: { type: 'string', title, default: fill } },
      });
      it.each(
        branchSpellings({ properties: { a: {} }, patternProperties: { '^k': nestedQ('Pattern q', 'pd') } }).concat(
          branchSpellings({ properties: { a: {} }, additionalProperties: nestedQ('Extra q', 'ed') }).map(
            ([name, branch]): [string, RJSFSchema] => [`${name}'s additionalProperties`, branch],
          ),
        ),
      )('keeps the title and default the object declares below a key over those %s declares below it', (_, branch) => {
        const schema: RJSFSchema = { type: 'object', properties: { a: string, k: nestedQ('Own q', 'od') }, ...branch };
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
        const k = schemaUtils.retrieveSchema(schema, { a: 'x' }).properties?.k;
        const ownQ = { type: 'string', title: 'Own q', default: 'od' };
        expect(isSchemaObject(k) && k.properties?.q).toEqual(ownQ);
        expect(isSchemaObject(k) && schemaUtils.retrieveSchema(k, {}).properties?.q).toEqual(ownQ);
        expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x', k: { q: 'od' } });
      });

      it.each(ownSchemaSpellings)(
        "fills the defaults the object's additionalProperties declares below a key %s gives a schema of its own",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: { type: 'object', properties: { q: { type: 'string', default: 'd' } } },
            ...branch,
          };
          const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
          expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x', e: { q: 'd' } });
        },
      );

      it.each<[string, RJSFSchema]>([
        ['alone', {}],
        ['beside a type', { type: 'object' }],
      ])(
        "reads by the object's additionalProperties a key a then gives a schema of its own, the object a $ref %s",
        (_, beside) => {
          const object: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: { type: 'object', properties: { q: { type: 'string', default: 'd' } } },
            ...when,
            then: { properties: { e: { type: 'object', properties: { r: string } } } },
          };
          const schema: RJSFSchema = { ...beside, $defs: { object }, $ref: '#/$defs/object' };
          const data = { a: 'x', e: { q: '1', r: '2', z: 2 } };
          const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
          const e = schemaUtils.retrieveSchema(
            schemaUtils.retrieveSchema(schema, data).properties?.e as RJSFSchema,
            data.e,
          );
          expect(e.properties).toEqual({ r: string, q: { type: 'string', default: 'd' } });
          expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x', e: { q: 'd' } });
          expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1', r: '2' } });
        },
      );

      it.each(keySpellings(true))(
        "gives a key %s names as true the object's additionalProperties whole: its title, default and readOnly",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: extraField,
            ...branch,
          };
          expect(fieldOfK(schema)).toEqual({ k: extraField, defaults: { a: 'x', k: 'dd' } });
        },
      );

      it.each(keySpellings(true))(
        "fills the defaults the object's additionalProperties declares below a key %s names as true",
        (_, branch) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: { type: 'object', properties: { q: { type: 'string', default: 'd' } } },
            ...branch,
          };
          const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
          expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x', k: { q: 'd' } });
          expect(omitted(schema, { a: 'x', k: { q: '1', z: 2 } })).toEqual({ a: 'x', k: { q: '1' } });
        },
      );

      // The form renders an option's fields by the option alone, so the object's additionalProperties gives a key only
      // options declare nothing
      it.each<[string, RJSFSchema | boolean]>([
        ['a schema of its own', string],
        ['true', true],
      ])("fills no default the object's additionalProperties declares into a key only an option gives %s", (_, key) => {
        const options = [{ properties: { k: key } }, { properties: { m: string }, required: ['m'] }];
        for (const keyword of ['anyOf', 'oneOf']) {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string },
            additionalProperties: extraField,
            [keyword]: options,
          };
          const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
          expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x' });
        }
      });

      it("reads a key only an option merged beside dependencies declares below a property by the option, not the property's additionalProperties", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, p: { type: 'object', additionalProperties: extraField } },
          dependencies: {},
          oneOf: [{ properties: { p: { properties: { k: string } } } }],
        };
        const data = { a: 'x', p: { k: '1' } };
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
        const p = schemaUtils.retrieveSchema(schema, data).properties?.p;
        expect(isSchemaObject(p) && schemaUtils.retrieveSchema(p, data.p).properties?.k).toEqual(string);
      });

      it.each<[string, RJSFSchema | boolean]>([
        ['true', true],
        ['{}', {}],
      ])(
        "reads a property the object declares as %s by a then's own additionalProperties, as it fills it",
        (_, own) => {
          const number: RJSFSchema = { type: 'number', title: 'N', default: 7 };
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: string, k: own },
            ...when,
            then: { properties: { a: string }, additionalProperties: number },
          };
          const data = { a: 'x', k: 12 };
          const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
          const k = schemaUtils.retrieveSchema(schema, data).properties?.k;
          expect(isSchemaObject(k) && schemaUtils.retrieveSchema(k, data.k)).toEqual(number);
          expect(schemaUtils.getDefaultFormState(schema, { a: 'x' })).toEqual({ a: 'x', k: 7 });
          expect(omitted(schema, data)).toEqual(data);
        },
      );

      const branchExtra: RJSFSchema = { type: 'object', properties: { q: string }, required: ['q'] };
      it.each<[string, RJSFSchema]>([
        ['a then', { ...when, then: { properties: { a: {} }, additionalProperties: branchExtra } }],
        ['a dependencies entry', { dependencies: { a: { properties: { a: {} }, additionalProperties: branchExtra } } }],
        [
          'a dependentSchemas entry',
          { dependentSchemas: { a: { properties: { a: {} }, additionalProperties: branchExtra } } },
        ],
      ])('keeps what the additionalProperties of %s declares of a property the object declares', (_, branch) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string, e: { type: 'object', properties: { r: string } } },
          ...branch,
        };
        const data = { a: 'x', e: { q: '1', r: '2', z: 2 } };
        const schemaUtils = createSchemaUtils({ validator: miniValidator() }, schema);
        const e = schemaUtils.retrieveSchema(
          schemaUtils.retrieveSchema(schema, data).properties?.e as RJSFSchema,
          data.e,
        );
        expect(e.properties).toEqual({ r: string, q: string });
        expect(e.required).toEqual(['q']);
        expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1', r: '2' } });
      });

      it.each<[string, RJSFSchema]>([
        ["a then's", { ...when, then: { unevaluatedProperties: true } }],
        ["a dependentSchemas entry's", { dependentSchemas: { a: { unevaluatedProperties: true } } }],
      ])("keeps the object's own unevaluatedProperties schema where %s unevaluatedProperties is true", (_, branch) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: string },
          unevaluatedProperties: extra,
          ...branch,
        };
        const data = { a: 'x', e: { q: '1', z: 2 } };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).unevaluatedProperties).toEqual(
          extra,
        );
        expect(omitted(schema, data)).toEqual({ a: 'x', e: { q: '1' } });
      });

      it("leaves out patternProperties where it holds only patterns a then writes as true, which the object's additionalProperties reads", () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: extra,
          ...when,
          then: { patternProperties: { '^z': true } },
        };
        expect(retrieveSchema({ validator: miniValidator() }, schema, schema, { a: 'x' })).not.toHaveProperty(
          PATTERN_PROPERTIES_KEY,
        );
      });
    });
    describe.each(DEPENDENCY_SPELLINGS)('an entry whose key the data holds as undefined (%s)', (_, spell) => {
      const string = { type: 'string' } as const;
      it.each<[string, RJSFSchema]>([
        ['additionalProperties: false', { additionalProperties: false }],
        ['no additionalProperties', {}],
      ])('declares no key, under %s', (_, closing) => {
        const schema = spell({
          type: 'object',
          properties: { a: string },
          ...closing,
          dependencies: { a: { properties: { b: string } } },
        });
        expect(omitExtraData({ validator: miniValidator() }, schema, schema, { a: undefined, b: '1' })).toEqual({
          a: undefined,
        });
      });
    });
    it('keeps a key an anyOf option beside dependencies declares where the data meets it after the one merged in', () => {
      const string = { type: 'string' } as const;
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: string },
        dependencies: { a: { properties: { b: string } } },
        anyOf: [
          { properties: { k: string }, required: ['k'] },
          { properties: { k: string, m: string }, required: ['k'] },
        ],
      };
      const data = { a: '1', k: '1', m: '2' };
      expect(retrieveSchema({ validator: miniValidator() }, schema, schema, data).properties).not.toHaveProperty('m');
      expect(omitExtraData({ validator: miniValidator() }, schema, schema, data)).toEqual(data);
    });
    describe('a dependentSchemas entry the form does not read', () => {
      const string = { type: 'string' } as const;
      const entry = { properties: { c: string } };
      const closed = { type: 'object', patternProperties: { '^x$': string }, additionalProperties: false } as const;
      const data = { a: '1', x: '1', c: 'C' };

      it('drops the data of an entry keyed by a property the schema does not declare among its properties', () => {
        const schema: RJSFSchema = { ...closed, properties: { a: string }, dependentSchemas: { x: entry } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual({ a: '1', x: '1' });
      });

      it('keeps the data of an entry a schema declaring no properties holds', () => {
        const schema: RJSFSchema = { ...closed, dependentSchemas: { x: entry } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual({ x: '1', c: 'C' });
      });

      it.each<[string, RJSFSchema]>([
        ['its properties declare', { properties: { a: string, x: string }, dependentSchemas: { x: entry } }],
        [
          'an entry applied before it declares',
          { properties: { a: string }, dependentSchemas: { x: entry, a: { properties: { x: string } } } },
        ],
        [
          'a dependencies entry applied before it declares',
          {
            properties: { a: string },
            dependencies: { a: { properties: { x: string } } },
            dependentSchemas: { x: entry },
          },
        ],
      ])('keeps the data of an entry keyed by a property %s', (_, declaring) => {
        const schema: RJSFSchema = { ...closed, ...declaring };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual(data);
      });

      it('keeps the data of a dependencies entry keyed by a property the schema does not declare', () => {
        const schema: RJSFSchema = { ...closed, properties: { a: string }, dependencies: { x: entry } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual(data);
      });

      it('keeps no more for a dependencies list of names keyed by a property the schema does not declare', () => {
        const schema: RJSFSchema = { ...closed, properties: { a: string }, dependencies: { x: ['a'] } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual({ a: '1', x: '1' });
      });

      it('keeps no more for a boolean dependencies entry keyed by a property the schema does not declare', () => {
        const schema: RJSFSchema = { ...closed, properties: { a: string }, dependencies: { x: true } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual({ a: '1', x: '1' });
      });

      it.each<[string, RJSFSchema, object]>([
        [
          'drops the data of an entry an allOf entry holds for a key only the object declares',
          {
            properties: { a: string, x: string },
            allOf: [{ properties: { b: string }, dependentSchemas: { x: entry } }],
          },
          { a: '1', x: '1' },
        ],
        [
          'drops the data of an entry the object holds for a key only an allOf entry declares',
          { properties: { a: string }, dependentSchemas: { x: entry }, allOf: [{ properties: { x: string } }] },
          { a: '1', x: '1' },
        ],
        [
          'keeps the data of an entry an allOf entry holds for a key it declares',
          { properties: { a: string }, allOf: [{ properties: { x: string }, dependentSchemas: { x: entry } }] },
          data,
        ],
        [
          'keeps the data of an entry an allOf entry holds for a key another entry of it declares',
          {
            properties: { b: string },
            allOf: [
              { properties: { a: string }, dependentSchemas: { x: entry, a: { properties: { x: string } }, b: true } },
            ],
          },
          data,
        ],
      ])('%s', (_, declaring, kept) => {
        const schema: RJSFSchema = { type: 'object', ...declaring };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual(kept);
      });

      describe('in a field an allOf entry of the object above declares too', () => {
        const held = { b: entry };
        const fieldData = { a: '1', b: '1', c: 'C' };

        it.each<[string, RJSFSchema, unknown, unknown]>([
          [
            'keeps the data of an entry held by a property declaring no properties',
            {
              type: 'object',
              properties: { p: { type: 'object', dependentSchemas: held } },
              allOf: [{ properties: { p: { properties: { a: string } } } }],
            },
            { p: fieldData },
            { p: { a: '1', c: 'C' } },
          ],
          [
            'keeps the data of an entry held by an items schema declaring no properties',
            {
              type: 'object',
              properties: { p: { type: 'array', items: { type: 'object', dependentSchemas: held } } },
              allOf: [{ properties: { p: { items: { properties: { a: string } } } } }],
            },
            { p: [fieldData] },
            { p: [{ a: '1', c: 'C' }] },
          ],
          [
            'drops the data of an entry keyed by a property only the allOf entry declares',
            {
              type: 'object',
              properties: { p: { type: 'object', properties: { a: string }, dependentSchemas: held } },
              allOf: [{ properties: { p: { properties: { b: string } } } }],
            },
            { p: fieldData },
            { p: { a: '1', b: '1' } },
          ],
          [
            'drops the data of an entry keyed by a property only the allOf entry declares, in an items schema',
            {
              type: 'object',
              properties: {
                p: { type: 'array', items: { type: 'object', properties: { a: string }, dependentSchemas: held } },
              },
              allOf: [{ properties: { p: { items: { properties: { b: string } } } } }],
            },
            { p: [fieldData] },
            { p: [{ a: '1', b: '1' }] },
          ],
        ])('%s', (_, schema, formData, kept) => {
          expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(kept);
        });
      });

      it('plans a property the object hands out no schema for as the field of the schema an applied entry gives it', () => {
        // `y` is `false` beside the `dependencies` entry the form does not read, which is applied all the same
        const schema: RJSFSchema = {
          ...closed,
          properties: { a: string, y: false },
          dependencies: {
            x: { properties: { y: { type: 'object', properties: { q: string }, dependentSchemas: { r: entry } } } },
          },
        };
        const formData = { a: '1', x: '1', y: { q: '1', r: '1', c: 'C' } };
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({
          a: '1',
          x: '1',
          y: { q: '1' },
        });
      });
    });

    describe('a dependentSchemas entry of a field whose parent hands it out as written', () => {
      const string = { type: 'string' } as const;
      // `b` is declared by the entry of `a` alone, so the plan of the field decides it, and `x` by no schema
      const inner: RJSFSchema = {
        type: 'object',
        properties: { a: string },
        patternProperties: { '^x$': string },
        additionalProperties: false,
        dependentSchemas: {
          a: { properties: { b: string } },
          b: { properties: { d: string } },
          x: { properties: { c: string } },
        },
      };
      const value = { a: '1', b: '1', d: 'D', x: '1', c: 'C' };
      const kept = { a: '1', b: '1', d: 'D', x: '1' };
      const row: RJSFSchema = { type: 'object', properties: { p: inner } };

      it.each<[string, RJSFSchema, unknown, unknown]>([
        ['a property', row, { p: value }, { p: kept }],
        ['the items', { type: 'array', items: inner }, [value, value], [kept, kept]],
        ['the additionalProperties', { type: 'object', additionalProperties: inner }, { p: value }, { p: kept }],
        [
          'the definition a $ref holding nothing else names',
          { type: 'array', items: { $ref: '#/$defs/Inner' }, $defs: { Inner: inner } },
          [value],
          [kept],
        ],
        [
          "a property of a $ref's definition",
          { type: 'array', items: { $ref: '#/$defs/Row' }, $defs: { Row: row } },
          [{ p: value }],
          [{ p: kept }],
        ],
      ])('applies the entries the form reads in %s', (_, schema, formData, expected) => {
        expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual(expected);
      });

      it('applies the entries the form reads in a property of a schema retrieveSchema() handed out', () => {
        const retrieved = retrieveSchema({ validator: testValidator }, row, row, { p: value });
        expect(omitExtraData({ validator: testValidator }, retrieved, retrieved, { p: value })).toEqual({ p: kept });
      });

      it('applies the entries the form reads in a property of a schema the root does not hold', () => {
        expect(omitExtraData({ validator: testValidator }, row, { ...row }, { p: value })).toEqual({ p: kept });
      });
    });

    describe('a dependentSchemas entry the form reads through another schema', () => {
      const string = { type: 'string' } as const;
      const entry = { properties: { c: string } };
      const keyed = { type: 'object', patternProperties: { '^x$': string } } as const;
      const data = { a: '1', x: '1', c: 'C' };

      it.each<[string, RJSFSchema]>([
        ['an allOf entry declaring no properties', { allOf: [{ dependentSchemas: { x: entry } }] }],
        [
          'an allOf entry declaring no properties, beside one declaring some and a true',
          { allOf: [{ properties: { z: string } }, true, { dependentSchemas: { x: entry } }] },
        ],
        ['an allOf entry of an allOf entry', { allOf: [{ allOf: [{ dependentSchemas: { x: entry } }] }] }],
        [
          'the definition its $ref names',
          { $ref: '#/$defs/holder', $defs: { holder: { dependentSchemas: { x: entry } } } },
        ],
        [
          'the definition an allOf entry names',
          { allOf: [{ $ref: '#/$defs/holder' }], $defs: { holder: { dependentSchemas: { x: entry } } } },
        ],
      ])('keeps the data of an entry held by %s, beside an object declaring properties', (_, holding) => {
        const schema: RJSFSchema = { ...keyed, properties: { a: string }, ...holding };
        expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual(data);
      });

      it.each<[string, RJSFSchema, Record<string, RJSFSchema>?]>([
        ['its allOf', { allOf: [{ properties: { x: string } }] }],
        ['its $ref', { $ref: '#/$defs/declaring' }, { declaring: { properties: { x: string } } }],
        ['the option of its anyOf merged for the data', { anyOf: [{ properties: { x: string } }] }],
        ['its then', { if: {}, then: { properties: { x: string } } }],
      ])('keeps the data of an entry whose key an entry applied before it declares through %s', (_, first, $defs) => {
        const chains: RJSFSchema[] = [
          { dependentSchemas: { a: first, x: entry } },
          { dependencies: { a: first }, dependentSchemas: { x: entry } },
        ];
        for (const chain of chains) {
          const schema: RJSFSchema = {
            ...keyed,
            properties: { a: string },
            additionalProperties: false,
            ...chain,
            ...($defs && { $defs }),
          };
          expect(omitExtraData({ validator: testValidator }, schema, schema, data)).toEqual(data);
        }
      });
    });

    it('leaves out a dependentSchemas entry whose key only a dependencies entry the form does not read declares', () => {
      const string = { type: 'string' } as const;
      // The list is no entry `dependentSchemas` can hold, and is passed over
      const schema = looseSchema({
        type: 'object',
        properties: { a: string },
        patternProperties: { '^x$': string },
        dependencies: { x: { properties: { y: string } } },
        dependentSchemas: { y: { properties: { z: string } }, a: ['x'] },
      });
      // The `dependencies` entry is applied, as every one is, so `y` is kept: the form reads neither entry
      expect(omitExtraData({ validator: testValidator }, schema, schema, { a: '1', x: '1', y: 'Y', z: 'Z' })).toEqual({
        a: '1',
        x: '1',
        y: 'Y',
      });
    });

    describe('oneOf with $ref options resolves references before scoring', () => {
      it('resolves a $ref option before scoring', () => {
        const schema: RJSFSchema = {
          definitions: {
            Strict: {
              type: 'object',
              properties: { name: { type: 'string' } },
              additionalProperties: false,
            },
          },
          oneOf: [{ $ref: '#/definitions/Strict' }, { type: 'object', properties: { age: { type: 'number' } } }],
        };
        const formData = { name: 'Alice', extra: 'drop' };
        // Scoring reads the Strict definition through its $ref, and the first option matches
        testValidator.setReturnValues({ isValid: [false, true, false, true] });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        // The best-matching option is the resolved Strict schema; extra key is dropped.
        expect(result).toEqual({ name: 'Alice' });
      });
    });

    describe('regression #5176 — allOf with repeated list property does not loop or duplicate items', () => {
      it('merges two allOf branches defining the same list property without duplicating items', () => {
        // Two allOf entries each declare `items` on the same `list` property. Before the fix,
        // the push-based handleArray would append to an already-populated target array on the
        // second branch, doubling entries on every render cycle and eventually crashing.
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [
            {
              properties: {
                list: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
            },
            {
              properties: {
                list: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
            },
          ],
        };
        const formData = { list: ['a', 'b'] };
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ list: ['a', 'b'] });
      });
    });

    describe('regression #5196 — patternProperties empty schema over array inside dependencies does not infinite-loop', () => {
      it('terminates and returns the correct filtered data when patternProperties:{} covers an array-holding key also described by a dependencies oneOf branch', () => {
        // patternProperties: { "mux": {} } matches the "mux" key with an empty schema, which omit()
        // passes through by returning `source` directly. handleObject writes that reference to
        // target["mux"], aliasing target["mux"] to source["mux"]. When the dependencies oneOf branch
        // later calls handleObject again with mux's schema, handleArray runs with target === source
        // for the p2s array. The old push-based handleArray fed itself and never terminated; the fix
        // uses index assignment so the loop stays bounded by source.length.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            route: {
              type: 'object',
              title: 'Routing',
              properties: {
                mode: {
                  title: 'Routing mode',
                  type: 'integer',
                  default: 0,
                  oneOf: [
                    { title: 'Mux', enum: [0] },
                    { title: 'Direct', enum: [1] },
                  ],
                },
              },
              additionalProperties: false,
              patternProperties: { mux: {} },
              required: ['mode'],
              dependencies: {
                mode: {
                  oneOf: [
                    {
                      properties: {
                        mode: { enum: [0] },
                        mux: {
                          title: 'Mux',
                          type: 'object',
                          properties: {
                            p2s: {
                              title: 'Messages',
                              type: 'array',
                              items: {
                                type: 'object',
                                properties: {
                                  id_format: {
                                    title: 'ID format',
                                    type: 'integer',
                                    default: 0,
                                    oneOf: [
                                      { title: 'Standard (11-bit)', enum: [0] },
                                      { title: 'Extended (29-bit)', enum: [1] },
                                    ],
                                  },
                                  id: { title: 'ID (hex)', type: 'string', default: '11' },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                    { properties: { mode: { enum: [1] } } },
                  ],
                },
              },
            },
          },
        };
        const formData = { route: { mode: 0, mux: { p2s: [{ id_format: 0, id: '11' }] } } };
        // The dependency's oneOf option whose mode accepts the data applies: option0 accepts mode=0, option1 rejects it
        testValidator.setReturnValues({ isValid: (schema) => JSON.stringify(schema).includes('/oneOf/0/') });
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(result).toEqual({ route: { mode: 0, mux: { p2s: [{ id_format: 0, id: '11' }] } } });
        // The original p2s array must not have grown (the old bug caused it to grow unboundedly).
        expect(formData.route.mux.p2s).toHaveLength(1);
      });
    });
    it('keeps the fields of a $ref under a relative root $id through createSchemaUtils()', () => {
      const schema: RJSFSchema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'nested/root.json',
        $defs: { c: { $id: 'child.json', type: 'object', properties: { v: { type: 'string' } } } },
        type: 'object',
        properties: { c: { $ref: 'child.json' } },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
      expect(schemaUtils.omitExtraData(schemaUtils.getRootSchema(), { c: { v: 'x', extra: 1 } })).toEqual({
        c: { v: 'x' },
      });
    });
    it('scores an option by the $ref a merged property holds in a resource of its own', () => {
      // The `kind` of the first option is a definition the resource names, which the data does not match
      const formData = { p: { kind: 'woof', bark: 5, extra: 1 } };
      expect(omitExtraData({ validator: testValidator }, PET_RESOURCE_SCHEMA, PET_RESOURCE_SCHEMA, formData)).toEqual({
        p: { kind: 'woof', bark: 5 },
      });
    });
    it('keeps the value of a select over object constants written as $refs whole', () => {
      const schema: RJSFSchema = {
        definitions: { A: { const: { k: 'a' }, title: 'A' }, B: { const: { k: 'b' }, title: 'B' } },
        type: 'object',
        properties: { pick: { type: 'object', oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }] } },
      };
      const formData = { pick: { k: 'b' }, extra: 1 };
      expect(omitExtraData({ validator: testValidator }, schema, schema, formData)).toEqual({ pick: { k: 'b' } });
    });

    describe('own prototype-named keys', () => {
      it('keeps an own toString string and drops an extra __proto__ key', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"toString":{"type":"string"},"a":{"type":"string"}}}',
        );
        const formData = JSON.parse('{"__proto__":{"x":1},"toString":"t","a":"v"}');
        const result = omitExtraData({ validator: testValidator }, schema, schema, formData);
        expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
        expect(Object.hasOwn(result, '__proto__')).toBe(false);
        expect(Object.getOwnPropertyDescriptor(result, 'toString')?.value).toBe('t');
        expect(result.a).toBe('v');
      });

      it('does not read an inherited member as a schema property', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"toString":{"type":"string"},"a":{"type":"string"}}}',
        );
        const result = omitExtraData({ validator: testValidator }, schema, schema, { a: 'v' });
        expect(result).toEqual({ a: 'v' });
        expect(Object.getOwnPropertyDescriptor(result as object, 'toString')).toBeUndefined();
      });

      it('does not apply a dependency keyed by an inherited member', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"a":{"type":"string"}},"dependencies":{"toString":{"properties":{"b":{"type":"string"}}}}}',
        );
        const result = omitExtraData({ validator: testValidator }, schema, schema, { a: 'x', b: 'y' });
        expect(result).toEqual({ a: 'x' });
      });
    });
  });
}
