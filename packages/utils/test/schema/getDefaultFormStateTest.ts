import { createDeepAllOfMerge } from '@x0k/json-schema-merge';
import type { MockInstance } from 'vitest';

import {
  createSchemaUtils,
  fieldPathFromList,
  getByPath,
  isObject,
  noop,
  resetLogOnce,
  REUSES_DEFAULTS_FLAG,
} from '../../src/index.ts';
import type {
  CustomMergeAllOf,
  DefaultFormStateBehavior,
  FormFieldState,
  GenericObjectType,
  RJSFSchema,
  UiSchema,
} from '../../src/index.ts';
import fieldShownOption from '../../src/schema/fieldShownOption.ts';
import {
  computeDefaultBasedOnSchemaTypeAndDefaults,
  computeDefaults,
  getArrayDefaults,
  getDefaultBasedOnSchemaType,
  getObjectDefaults,
  ensureFormDataMatchingSchema,
} from '../../src/schema/getDefaultFormState.ts';
import { AdditionalItemsHandling, getInnerSchemaForArrayItem } from '../../src/schema/getInnerSchemaForArrayItem.ts';
import { getDefaultFormState, getFilledDefault, retrieveSchema } from '../../src/schema/index.ts';
import shallowAllOfMerge from '../../src/schema/shallowAllOfMerge.ts';
import { DEPENDENCY_SPELLINGS } from '../testUtils/dependencySpellings.ts';
import {
  PET_RESOURCE_DEEP_SCHEMA,
  PET_RESOURCE_SCHEMA,
  RECURSIVE_REF,
  RECURSIVE_REF_ALLOF,
} from '../testUtils/testData.ts';
import { check, miniValidator } from './graph/miniValidator.ts';
import type { IsValidAnswer, TestValidatorType } from './types.ts';

/** Answers the mock validator's `isValid()` for the schema and data of each call, as the real validators do, for a test
 * whose outcome an `if` decides: the answers hold whatever order the fill checks its conditions in
 */
const asRealValidator: IsValidAnswer = (schema, formData, rootSchema) => check(schema, formData, rootSchema);

const ENUM_WITH_DEFAULT: RJSFSchema = { type: 'string', enum: ['x', 'y'], default: 'x' };

/** Runs the `getDefaultFormState()` suite against `testValidator`
 *
 * @param testValidator - The validator the suite runs against
 * @param [readsTupleItems=true] - Whether the validator's dialect reads an array-valued `items` as a tuple, which
 *        Ajv's 2020-12 class rejects: a condition the form validates by its place in such a root is then checked
 *        against a root that validator cannot compile, and fails as validating the whole root does
 */
export default function getDefaultFormStateTest(testValidator: TestValidatorType, readsTupleItems = true) {
  describe('getDefaultFormState()', () => {
    let consoleWarnSpy: MockInstance;
    beforeAll(() => {
      consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(noop); // mock this to avoid actually warning in the tests
    });
    afterAll(() => {
      consoleWarnSpy.mockRestore();
    });
    // A fresh spy on a view of `testValidator`, since `vi.spyOn()` on the utils mock's own `vi.fn()` would count the
    // calls of earlier tests and reset its implementation on restore
    function withIsValidSpy() {
      const isValid = vi.fn<TestValidatorType['isValid']>((...args) => testValidator.isValid(...args));
      const validator: TestValidatorType = Object.assign(Object.create(testValidator) as TestValidatorType, {
        isValid,
      });
      return { validator, isValid };
    }
    describe.each<[string, RJSFSchema | false]>([
      ['false', false],
      ['a $ref to false', { $ref: '#/$defs/Never' }],
      ['not: {}', { not: {} }],
      ['not: true', { not: true }],
      ['an allOf entry that is false', { allOf: [false] }],
    ])('a property that allows no value as a schema that is %s, which the form hides (#6167)', (_, never) => {
      const fill = (schema: RJSFSchema, formData?: unknown) =>
        createSchemaUtils({ validator: miniValidator() }, schema).getDefaultFormState(schema, formData);
      const K_ON: RJSFSchema = { properties: { k: { const: 'on' } }, required: ['k'] };
      const hiddenWhileOn = (x: RJSFSchema): RJSFSchema => ({
        $defs: { Never: false },
        type: 'object',
        properties: { m: { type: 'string' }, x },
        if: { properties: { m: { const: 'on' } }, required: ['m'] },
        then: { properties: { x: never } },
      });
      it.each<[string, RJSFSchema]>([
        ['default', { type: 'string', default: 'd' }],
        ['const', { type: 'string', const: 'c' }],
      ])('takes none of its %s where a then of its parent declares it so', (__, x) => {
        expect(fill(hiddenWhileOn(x), { m: 'on' })).toStrictEqual({ m: 'on' });
        expect(fill(hiddenWhileOn(x), { m: 'off' })).toStrictEqual({ m: 'off', x: x.default ?? x.const });
      });
      it('takes none of its default where an allOf entry of its parent or its own declares it so', () => {
        const besideEntry: RJSFSchema = {
          $defs: { Never: false },
          type: 'object',
          properties: { x: { type: 'string', default: 'd' } },
          allOf: [{ properties: { x: never } }],
        };
        expect(fill(besideEntry)).toStrictEqual({});
        const ownEntry: RJSFSchema = {
          $defs: { Never: false },
          type: 'object',
          properties: { x: { type: 'string', default: 'd', allOf: [never] } },
        };
        expect(fill(ownEntry)).toStrictEqual({});
      });
      it.each<[string, string, RJSFSchema]>([
        ['default', 'oneOf', { type: 'string', default: 'd' }],
        ['const', 'anyOf', { type: 'string', const: 'c' }],
      ])(
        'takes none of its %s where a then of its parent declares it so beside the %s option it shows',
        (__, list, x) => {
          const options: RJSFSchema[] = [
            { properties: { k: { type: 'string' } } },
            { properties: { j: { type: 'number' } }, required: ['j'] },
          ];
          expect(fill({ ...hiddenWhileOn(x), [list]: options }, { m: 'on' })).toStrictEqual({ m: 'on' });
        },
      );
      it('takes none of its default where the then of the option its object shows declares it so', () => {
        const schema: RJSFSchema = {
          $defs: { Never: false },
          type: 'object',
          properties: {
            o: {
              type: 'object',
              oneOf: [
                {
                  properties: { k: { type: 'string' }, a: { type: 'string', default: 'd' } },
                  if: { properties: { k: { const: 'on' } }, required: ['k'] },
                  then: { properties: { a: never } },
                },
              ],
            },
          },
        };
        expect(fill(schema, { o: { k: 'on' } })).toStrictEqual({ o: { k: 'on' } });
        expect(fill(schema, { o: { k: 'off' } })).toStrictEqual({ o: { k: 'off', a: 'd' } });
      });
      it.each<[string, RJSFSchema, unknown]>([
        ['a then of the object annotating it', { if: K_ON, then: { properties: { a: { title: 'A!' } } } }, undefined],
        [
          'a dependencies entry annotating it',
          { dependencies: { k: { properties: { a: { description: 'x' } } } } },
          undefined,
        ],
        ['an allOf entry annotating it', { allOf: [{ properties: { a: { title: 'A' } } }] }, undefined],
        ['a declaration of the object giving it a type', { properties: { a: { type: 'string' } } }, 'd'],
        [
          'a declaration of the object offering options',
          { properties: { a: { anyOf: [{ type: 'string' }, { type: 'number' }] } } },
          'd',
        ],
      ])(
        'reads it with the option whose then declares it so, beside %s, unless that gives it a control',
        (__, outside, filled) => {
          const schema: RJSFSchema = {
            $defs: { Never: false },
            type: 'object',
            ...outside,
            oneOf: [
              {
                properties: { k: { type: 'string' }, a: { type: 'string', default: 'd' } },
                if: K_ON,
                then: { properties: { a: never } },
              },
            ],
          };
          expect(fill(schema, { k: 'on' })).toStrictEqual(filled === undefined ? { k: 'on' } : { k: 'on', a: filled });
        },
      );
      it('takes the default its object gives it where the option the object shows declares it so beside it', () => {
        const schema: RJSFSchema = {
          $defs: { Never: false },
          type: 'object',
          properties: {
            o: {
              type: 'object',
              default: { a: 'y' },
              properties: { a: { type: 'string' } },
              oneOf: [{ properties: { a: never } }],
            },
          },
        };
        expect(fill(schema)).toStrictEqual({ o: { a: 'y' } });
      });
      it('keeps the value the data holds for it, and takes a default its own value would make its then reject', () => {
        expect(fill(hiddenWhileOn({ type: 'string', default: 'd' }), { m: 'on', x: 'held' })).toStrictEqual({
          m: 'on',
          x: 'held',
        });
        const ownThen: RJSFSchema = {
          $defs: { Never: false },
          type: 'object',
          properties: { x: { type: 'string', default: 'b', if: { const: 'b' }, then: never } },
        };
        expect(fill(ownThen)).toStrictEqual({ x: 'b' });
      });
    });
    describe('an object naming no additionalProperties', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' } },
        default: { a: 'x', extra: 'y' },
      };
      it('seeds the extra keys of its default where the context allows them', () => {
        const allowing = createSchemaUtils(
          { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' },
          schema,
        );
        expect(allowing.getDefaultFormState(schema)).toEqual({ a: 'x', extra: 'y' });
      });
      it('seeds none of them where the context forbids them', () => {
        expect(createSchemaUtils({ validator: testValidator }, schema).getDefaultFormState(schema)).toEqual({ a: 'x' });
      });
      it('fills the defaults of an option beside dependencies whose properties name nothing only where it forbids extra keys', () => {
        const dependent: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          dependencies: { kind: ['kind'] },
          oneOf: [
            { properties: {} },
            { properties: { b: { type: 'string' }, c: { type: 'string', default: 'filled' } } },
          ],
        };
        const forbidding = createSchemaUtils({ validator: testValidator }, dependent);
        const allowing = createSchemaUtils(
          { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' },
          dependent,
        );
        expect(forbidding.getDefaultFormState(dependent, { b: 'x' })).toEqual({ b: 'x', c: 'filled' });
        expect(allowing.getDefaultFormState(dependent, { b: 'x' })).toEqual({ b: 'x' });
        expect(forbidding.getDefaultFormState(dependent, { b: 'x' })).toEqual({ b: 'x', c: 'filled' });
      });
    });
    describe('a const and the defaults beneath it (#5819)', () => {
      const fill = (schema: RJSFSchema, behavior?: DefaultFormStateBehavior, formData?: unknown) =>
        getDefaultFormState({ validator: testValidator, defaultFormStateBehavior: behavior }, { schema, formData });
      const declaredDefault: RJSFSchema = {
        type: 'object',
        const: { a: 1 },
        properties: { a: { type: 'number', default: 2 } },
      };
      const extraDefault: RJSFSchema = { type: 'object', const: { x: 1 }, additionalProperties: { default: 6 } };
      const grandchildDefault: RJSFSchema = {
        type: 'object',
        const: { p: { a: 1 } },
        properties: { p: { type: 'object', properties: { a: { type: 'number', default: 2 } } } },
      };
      const middleDefault: RJSFSchema = {
        type: 'object',
        const: { p: { a: 1 } },
        properties: {
          p: {
            type: 'object',
            default: { a: 3, c: 4 },
            properties: { a: { type: 'number', default: 2 }, c: { type: 'number' } },
          },
        },
      };
      const undeclaredBelow: RJSFSchema = {
        type: 'object',
        const: { k: { x: 1 } },
        properties: { k: { type: 'object' } },
      };
      describe.each<[string, DefaultFormStateBehavior]>([
        ['descendantWins', {}],
        ['ancestorWins', { nestedDefaultsPrecedence: 'ancestorWins' }],
      ])('under %s', (_name, behavior) => {
        it("takes a parent's object const over a declared key's own default", () => {
          expect(fill(declaredDefault, behavior)).toStrictEqual({ a: 1 });
        });
        it("takes a parent's object const over an additionalProperties default", () => {
          expect(fill(extraDefault, behavior)).toStrictEqual({ x: 1 });
        });
        it("takes a grandparent's object const over a grandchild's default", () => {
          expect(fill(grandchildDefault, behavior)).toStrictEqual({ p: { a: 1 } });
        });
        it("takes the const over the default of the object between them, leaving out the keys the const doesn't name (#6116)", () => {
          expect(fill(middleDefault, behavior)).toStrictEqual({ p: { a: 1 } });
        });
        it("fills the keys of an ancestor's const that a nested object declares no property for", () => {
          expect(fill(undeclaredBelow, behavior)).toStrictEqual({ k: { x: 1 } });
        });
      });
      it.each([false, true])(
        "gives a row of an array the data holds the const's value, its own or an ancestor's, initialDefaultsGenerated %s",
        (initialDefaultsGenerated) => {
          const item: RJSFSchema = { type: 'object', properties: { v: { type: 'number', default: 9 } } };
          const fillRows = (schema: RJSFSchema) =>
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { l: [{}] }, initialDefaultsGenerated },
            );
          expect(
            fillRows({ type: 'object', const: { l: [{ v: 1 }] }, properties: { l: { type: 'array', items: item } } }),
          ).toStrictEqual({ l: [{ v: 1 }] });
          expect(
            fillRows({ type: 'object', properties: { l: { type: 'array', const: [{ v: 1 }], items: item } } }),
          ).toStrictEqual({ l: [{ v: 1 }] });
          expect(fillRows({ type: 'object', properties: { l: { type: 'array', items: item } } })).toStrictEqual({
            l: [{ v: 9 }],
          });
        },
      );
      it("leaves out a key only the shown option declares under an ancestor's const, as under the object's own", () => {
        const option: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'number' } },
          oneOf: [{ properties: { q: { type: 'string', default: 'd' } } }],
        };
        expect(fill({ type: 'object', const: { o: { a: 1 } }, properties: { o: option } })).toStrictEqual({
          o: { a: 1 },
        });
        expect(fill({ type: 'object', properties: { o: { ...option, const: { a: 1 } } } })).toStrictEqual({
          o: { a: 1 },
        });
        expect(fill({ type: 'object', properties: { o: option } })).toStrictEqual({ o: { q: 'd' } });
      });
      it("leaves out a key only the shown option declares in an array row the const gives, the array's own or an ancestor's", () => {
        const option: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'number' } },
          oneOf: [{ properties: { q: { type: 'string', default: 'd' } } }],
        };
        const list: RJSFSchema = { type: 'array', items: { type: 'object', properties: { o: option } } };
        const rows = [{ o: { a: 1 } }];
        expect(fill({ type: 'object', const: { l: rows }, properties: { l: list } })).toStrictEqual({ l: rows });
        expect(fill({ type: 'object', properties: { l: { ...list, const: rows } } })).toStrictEqual({ l: rows });
        expect(fill({ type: 'object', properties: { l: { ...list, default: rows } } })).toStrictEqual({
          l: [{ o: { a: 1, q: 'd' } }],
        });
      });
      it("keeps the keys of a ui:initialValue beside the shown option under an ancestor's const, but not those of the field's own default (#6116)", () => {
        const option: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'number' } },
          additionalProperties: { type: 'number' },
          oneOf: [{ properties: { q: { type: 'string' } } }],
        };
        const uiSchema: UiSchema = { o: { 'ui:initialValue': { a: 1, q: 'z' } } };
        for (const schema of [
          { type: 'object', const: { o: { a: 1 } }, properties: { o: option } },
          { type: 'object', properties: { o: { ...option, const: { a: 1 } } } },
        ] satisfies RJSFSchema[]) {
          expect(getDefaultFormState({ validator: testValidator }, { schema, uiSchema })).toStrictEqual({
            o: { a: 1, q: 'z' },
          });
        }
        // As the same field leaves them out beside no options
        const ownDefault: RJSFSchema = { ...option, default: { z: 9 } };
        expect(fill({ type: 'object', const: { o: { a: 1 } }, properties: { o: ownDefault } })).toStrictEqual({
          o: { a: 1 },
        });
        expect(
          fill({ type: 'object', const: { o: { a: 1 } }, properties: { o: { ...ownDefault, oneOf: undefined } } }),
        ).toStrictEqual({ o: { a: 1 } });
      });
      it("keeps a key the data holds as undefined beside a const that doesn't name it, without its default, beside options or not (#6116)", () => {
        const declared: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'number' }, q: { type: 'string', default: 'd' } },
        };
        const optioned: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'number' } },
          oneOf: [{ properties: { q: { type: 'string', default: 'd' } } }],
        };
        for (const o of [declared, optioned]) {
          for (const schema of [
            { type: 'object', const: { o: { a: 1 } }, properties: { o } },
            { type: 'object', properties: { o: { ...o, const: { a: 1 } } } },
          ] satisfies RJSFSchema[]) {
            const filled = fill(schema, undefined, { o: { a: 1, q: undefined } });
            expect(filled).toStrictEqual({ o: { a: 1, q: undefined } });
          }
        }
      });
      it("leaves out a key only an ancestor's ui:initialValue names beside a nested object's const, as only the object's own keeps it (#6116)", () => {
        const p: RJSFSchema = {
          type: 'object',
          properties: { k: { type: 'string' }, other: { type: 'string', default: 'O' } },
        };
        const initialValue = { p: { k: 'a', other: 'X' } };
        for (const schema of [
          { type: 'object', properties: { p: { ...p, const: { k: 'a' } } } },
          { type: 'object', const: { p: { k: 'a' } }, properties: { p } },
        ] satisfies RJSFSchema[]) {
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, uiSchema: { 'ui:initialValue': initialValue } },
            ),
          ).toStrictEqual({ p: { k: 'a' } });
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, uiSchema: { p: { 'ui:initialValue': initialValue.p } } },
            ),
          ).toStrictEqual({ p: { k: 'a', other: 'O' } });
        }
      });
      it.each<[string, RJSFSchema, RJSFSchema?]>([
        ['a string', { type: 'string', default: 'Z' }],
        ['a boolean', { type: 'boolean', default: false }],
        [
          'a null-typed key beside an anyOf key',
          { type: 'null' },
          { anyOf: [{ properties: { other: { type: 'string', default: 'O' } } }] },
        ],
      ])(
        "leaves out %s the object's own ui:initialValue holds as undefined, as where the data holds it so (#6116)",
        (_name, z, extra) => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: {
              p: { type: 'object', const: { k: 'a' }, properties: { k: { type: 'string' }, z }, ...extra },
            },
          };
          const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a', z: undefined } } };
          const first = getDefaultFormState({ validator: testValidator }, { schema, uiSchema });
          expect(first).toStrictEqual({ p: { k: 'a' } });
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, uiSchema, formData: first, initialDefaultsGenerated: true },
            ),
          ).toStrictEqual({ p: { k: 'a' } });
        },
      );
      it("keeps the keys of an object's own ui:initialValue beside its options where the uiSchema has an entry per option, under a const or none (#6116)", () => {
        const optioned = (q: RJSFSchema): RJSFSchema => ({
          type: 'object',
          properties: { a: { type: 'number' } },
          oneOf: [{ properties: { q } }],
        });
        const own = { 'ui:initialValue': { a: 1, q: 'z' } };
        const perOption = { ...own, oneOf: [{ q: { 'ui:widget': 'textarea' } }] };
        // The option's own default for a key still takes precedence over the ui:initialValue's
        for (const [q, expected] of [
          [{ type: 'string' }, { a: 1, q: 'z' }],
          [
            { type: 'string', default: 'd' },
            { a: 1, q: 'd' },
          ],
        ] satisfies [RJSFSchema, unknown][]) {
          const o = optioned(q);
          for (const schema of [
            { type: 'object', const: { o: { a: 1 } }, properties: { o } },
            { type: 'object', properties: { o } },
          ] satisfies RJSFSchema[]) {
            for (const uiSchema of [{ o: own }, { o: perOption }]) {
              expect(getDefaultFormState({ validator: testValidator }, { schema, uiSchema })).toStrictEqual({
                o: expected,
              });
            }
          }
        }
        // As does a field of another type
        const either: RJSFSchema = {
          type: 'object',
          properties: { f: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
        };
        for (const uiSchema of [
          { f: { 'ui:initialValue': 'hi' } },
          { f: { 'ui:initialValue': 'hi', anyOf: [{}, {}] } },
        ]) {
          expect(getDefaultFormState({ validator: testValidator }, { schema: either, uiSchema })).toStrictEqual({
            f: 'hi',
          });
        }
      });
      it("leaves out a key the const doesn't name under includeUndefinedValues too, as a validator rejects it listed as undefined (#6116)", () => {
        const schema: RJSFSchema = {
          type: 'object',
          const: { a: 1 },
          properties: { a: { type: 'number' }, b: { type: 'string', default: 'B' }, c: { type: 'string' } },
        };
        for (const includeUndefinedValues of [true, 'excludeObjectChildren'] as const) {
          expect(
            createSchemaUtils({ validator: testValidator }, schema).getDefaultFormState(
              schema,
              undefined,
              includeUndefinedValues,
            ),
          ).toStrictEqual({ a: 1 });
        }
        expect(fill(schema)).toStrictEqual({ a: 1 });
      });
      it("takes neither a field's own default nor that of an object between it and the const for a key the const doesn't name (#6116)", () => {
        const schema: RJSFSchema = {
          type: 'object',
          const: { p: { q: { a: 1 } } },
          properties: {
            p: {
              type: 'object',
              default: { q: { b: 2 } },
              properties: {
                q: {
                  type: 'object',
                  default: { a: 3, b: 4 },
                  properties: { a: { type: 'number' }, b: { type: 'number' } },
                },
              },
            },
          },
        };
        expect(fill(schema)).toStrictEqual({ p: { q: { a: 1 } } });
        expect(fill(schema, { nestedDefaultsPrecedence: 'ancestorWins' })).toStrictEqual({ p: { q: { a: 1 } } });
      });
      describe("an object's const in the option it shows that no option matches (#6140)", () => {
        beforeEach(() => {
          testValidator.setReturnValues({ isValid: asRealValidator });
        });
        afterEach(() => {
          testValidator.reset?.();
        });
        const passes = (schema: RJSFSchema, defaultFormStateBehavior?: DefaultFormStateBehavior) => {
          const context = { validator: testValidator, defaultFormStateBehavior };
          const first = getDefaultFormState(context, { schema });
          const next = getDefaultFormState(context, { schema, formData: first, initialDefaultsGenerated: true });
          return [first, next];
        };
        type Properties = NonNullable<RJSFSchema['properties']>;
        type ConstValue = Exclude<RJSFSchema['const'], undefined>;
        const optionsWith = (contradicting: Properties, own: Properties = {}): RJSFSchema => ({
          type: 'object',
          properties: { k: { type: 'string' }, ...own },
          anyOf: [{ properties: { ...contradicting, q: { default: 'Q' } } }, { properties: { r: { default: 'R' } } }],
        });
        describe.each<[string, (pConst: ConstValue, p: RJSFSchema) => RJSFSchema]>([
          [
            'its own const',
            (pConst, p) => ({ type: 'object', required: ['p'], properties: { p: { ...p, const: pConst } } }),
          ],
          ["an ancestor's const", (pConst, p) => ({ type: 'object', const: { p: pConst }, properties: { p } })],
        ])('under %s', (_name, placed) => {
          const n: RJSFSchema = { type: 'object', properties: { x: { type: 'number' } } };
          const nested: RJSFSchema = { ...n, anyOf: [{ properties: { x: { const: 2 } } }] };
          it.each<[string, ConstValue, Properties, Properties?]>([
            ['a key of its own', { k: 'a' }, { k: { const: 'b' } }],
            [
              'a nested key',
              { k: 'a', n: { x: 1 } },
              { n: { properties: { x: { const: 2 } } } },
              { n: { type: 'object', properties: { x: { type: 'number' } } } },
            ],
            [
              "a nested object's own const, keys it doesn't name included,",
              { k: 'a', n: { x: 1, y: 3 } },
              { n: { const: { x: 2 } } },
              { n: { type: 'object', properties: { x: { type: 'number' } } } },
            ],
            ['an item of a tuple', { k: 'a', t: [1] }, { t: { type: 'array', items: [{ const: 2 }] } }],
            ['a key under an option list in the shown option', { k: 'a', n: { x: 1 } }, { n: nested }, { n }],
            [
              'a key under an option list on the object beside it',
              { k: 'a', n: { x: 1 } },
              { k: { const: 'b' } },
              { n: nested },
            ],
          ])(
            "takes the const's value for %s over the shown option's own const on every pass",
            (_key, pConst, contra, own) => {
              expect(passes(placed(pConst, optionsWith(contra, own)))).toStrictEqual([{ p: pConst }, { p: pConst }]);
            },
          );
          it("takes the const's value over a whole-object const of the shown option's own on every pass", () => {
            const p = placed(
              { k: 'a' },
              {
                type: 'object',
                properties: { k: { type: 'string' } },
                anyOf: [{ const: { k: 'b' } }, { properties: { r: { default: 'R' } } }],
              },
            );
            expect(passes(p)).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
          });
          it("takes the const's value over the shown option's own const on every pass under constAsDefaults: 'always'", () => {
            const p = placed({ k: 'a' }, optionsWith({ k: { const: 'b' } }));
            expect(passes(p, { constAsDefaults: 'always' })).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
          });
          it("takes the const's value over the own const of a select over objects in the shown option on every pass under constAsDefaults: 'always'", () => {
            const pConst = { k: 'a', n: { x: 1 } };
            const p = placed(pConst, optionsWith({ n: { enum: [{ x: 1 }, { x: 2 }], const: { x: 2 } } }));
            expect(passes(p, { constAsDefaults: 'always' })).toStrictEqual([{ p: pConst }, { p: pConst }]);
          });
          it.each<[string, Properties, Properties?]>([
            ["the shown option's own const that agrees with it", { k: { const: 'a' } }],
            ["the shown option's own const that names another", { k: { const: 'b' } }],
            ['the own const of a property it declares itself', {}, { k: { type: 'string', const: 'a' } }],
          ])(
            "replaces data both reject with the const's value over %s on every pass under constAsDefaults: 'always'",
            (_const, contra, own) => {
              const schema = placed({ k: 'a' }, optionsWith(contra, own));
              const context = {
                validator: testValidator,
                defaultFormStateBehavior: { constAsDefaults: 'always' as const },
              };
              const formData = { p: { k: 'z' } };
              expect(
                [false, true].map((initialDefaultsGenerated) =>
                  getDefaultFormState(context, { schema, formData, initialDefaultsGenerated }),
                ),
              ).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
            },
          );
          it.each(['b', 'c'])(
            "keeps the value %s of an option the data picks over the const's value on every pass under constAsDefaults: 'always'",
            (k) => {
              const schema = placed(
                { k: 'a' },
                {
                  type: 'object',
                  properties: { k: { type: 'string' } },
                  oneOf: [{ properties: { k: { const: 'b' } } }, { properties: { k: { const: 'c' } } }],
                },
              );
              const context = {
                validator: testValidator,
                defaultFormStateBehavior: { constAsDefaults: 'always' as const },
              };
              const formData = { p: { k } };
              expect(
                [false, true].map((initialDefaultsGenerated) =>
                  getDefaultFormState(context, { schema, formData, initialDefaultsGenerated }),
                ),
              ).toStrictEqual([formData, formData]);
            },
          );
          const alwaysPasses = (schema: RJSFSchema, formData: unknown) => {
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { constAsDefaults: 'always' as const },
            };
            return [false, true].map((initialDefaultsGenerated) =>
              getDefaultFormState(context, { schema, formData, initialDefaultsGenerated }),
            );
          };
          const keyed: RJSFSchema = {
            type: 'object',
            properties: { k: { type: 'string' }, zz: { type: 'string' } },
          };
          const byK: RJSFSchema[] = [{ properties: { k: { const: 'b' } } }, { properties: { k: { const: 'c' } } }];
          // The data picked the option where it matches it as an option is matched to be shown or merged, which passes
          // over a key the option requires that the data doesn't hold yet
          it.each<[string, RJSFSchema, ConstValue, Record<string, unknown>]>([
            [
              'an option requiring a key the data lacks',
              {
                type: 'object',
                properties: { k: { type: 'string' } },
                anyOf: [{ required: ['q'], properties: { k: { const: 'b' } } }, { required: ['r'] }],
              },
              { k: 'a' },
              { k: 'b' },
            ],
            [
              'an option, for a key nested in it,',
              {
                type: 'object',
                properties: { n: { type: 'object', properties: { x: { type: 'number' } } } },
                oneOf: [
                  { properties: { n: { properties: { x: { const: 2 } } } } },
                  { properties: { n: { properties: { x: { const: 3 } } } } },
                ],
              },
              { n: { x: 1 } },
              { n: { x: 3 } },
            ],
            [
              'an option merged beside dependencies',
              { ...keyed, dependencies: { zz: ['k'] }, anyOf: byK },
              { k: 'a', zz: 'y' },
              { k: 'c', zz: 'y' },
            ],
            [
              'an option of a list in a dependencies entry',
              { ...keyed, dependencies: { zz: { anyOf: byK } } },
              { k: 'a', zz: 'y' },
              { k: 'c', zz: 'y' },
            ],
            [
              "the option a dependencies entry's oneOf merges by its key",
              {
                ...keyed,
                dependencies: {
                  zz: {
                    oneOf: [
                      { properties: { zz: { const: 'x' }, k: { const: 'b' } } },
                      { properties: { zz: { const: 'y' }, k: { const: 'c' } } },
                    ],
                  },
                },
              },
              { k: 'a', zz: 'y' },
              { k: 'c', zz: 'y' },
            ],
          ])(
            "keeps the value of %s the data picks over the const's value on every pass under constAsDefaults: 'always' (#6158)",
            (_case, p, pConst, data) => {
              expect(alwaysPasses(placed(pConst, p), { p: data })).toStrictEqual([{ p: data }, { p: data }]);
            },
          );
          // A const the data didn't choose yields to the outer one whatever the data holds, as it does without the data
          it.each<[string, RJSFSchema, ConstValue, Record<string, unknown>]>([
            [
              'a property the object declares itself',
              {
                type: 'object',
                properties: { k: { type: 'string', const: 'b' } },
                anyOf: [{ properties: { q: { default: 'Q' } } }, { properties: { r: { default: 'R' } } }],
              },
              { k: 'a' },
              { k: 'b' },
            ],
            [
              'the option shown where no option matches',
              {
                type: 'object',
                properties: { k: { type: 'string' }, m: { type: 'number' } },
                anyOf: [
                  { properties: { k: { const: 'b' }, m: { const: 2 } } },
                  { properties: { r: { type: 'string' } } },
                ],
              },
              { k: 'a', m: 1 },
              { k: 'b', m: 3 },
            ],
            [
              'a property beside an option list in a dependencies entry whose key the const names',
              {
                type: 'object',
                properties: { k: { type: 'string', const: 'b' }, zz: { type: 'string' } },
                dependencies: { zz: { anyOf: [{ properties: { q: { default: 'Q' } } }] } },
              },
              { k: 'a', zz: 'z' },
              { k: 'b', zz: 'z' },
            ],
            [
              'a then the data applies',
              {
                ...keyed,
                if: { required: ['zz'], properties: { zz: { const: 'y' } } },
                then: { properties: { k: { const: 'c' } } },
              },
              { k: 'a', zz: 'y' },
              { k: 'c', zz: 'y' },
            ],
          ])(
            "replaces data equal to the own const of %s with the const's value on every pass under constAsDefaults: 'always', as without the data (#6158)",
            (_case, p, pConst, data) => {
              const schema = placed(pConst, p);
              expect(alwaysPasses(schema, undefined)).toStrictEqual([{ p: pConst }, { p: pConst }]);
              expect(alwaysPasses(schema, { p: data })).toStrictEqual([{ p: pConst }, { p: pConst }]);
            },
          );
          // The same option object reached again is picked or not by the data of the field merging it there, whatever
          // the data of a field above it picked
          const optB: RJSFSchema = { properties: { k: { const: 'b' }, m: { const: 2 } } };
          const kAndM: Properties = { k: { type: 'string' }, m: { type: 'number' } };
          it.each<[string, RJSFSchema]>([
            [
              'an option object two lists share',
              {
                type: 'object',
                properties: {
                  ...kAndM,
                  inner: { type: 'object', properties: kAndM, anyOf: [optB, { properties: { r: {} } }] },
                },
                anyOf: [optB, { properties: { q: {} } }],
              },
            ],
            [
              'an option a recursive $ref reaches again',
              {
                $ref: '#/properties/p/$defs/node',
                $defs: {
                  node: {
                    type: 'object',
                    properties: { ...kAndM, inner: { $ref: '#/properties/p/$defs/node' } },
                    anyOf: [optB, { properties: { q: {} } }],
                  },
                },
              },
            ],
          ])(
            "replaces data equal to the own const of %s, picked above but not by the data where it is shown again, with the const's value on every pass under constAsDefaults: 'always' (#6158)",
            (_case, p) => {
              const picksOptB = { k: 'b', m: 2 };
              const pConst = { ...picksOptB, inner: { k: 'a', m: 1 } };
              const schema = placed(pConst, p);
              expect(alwaysPasses(schema, { p: { ...picksOptB, inner: { k: 'b', m: 3 } } })).toStrictEqual([
                { p: pConst },
                { p: pConst },
              ]);
              const kept = { p: { ...picksOptB, inner: picksOptB } };
              expect(alwaysPasses(schema, kept)).toStrictEqual([kept, kept]);
            },
          );
          it("replaces data the option a discriminator picks rejects with the const's value on every pass under constAsDefaults: 'always' (#6158)", () => {
            const p: RJSFSchema = {
              type: 'object',
              required: ['type'],
              properties: { type: { type: 'string' }, k: { type: 'string' } },
              discriminator: { propertyName: 'type' },
              oneOf: [
                { properties: { type: { const: 'x' }, k: { const: 'b' } } },
                { properties: { type: { const: 'y' }, k: { const: 'c' } } },
              ],
            };
            const schema = placed({ k: 'a' }, p);
            expect(alwaysPasses(schema, { p: { type: 'y', k: 'z' } })).toStrictEqual([
              { p: { type: 'y', k: 'a' } },
              { p: { type: 'y', k: 'a' } },
            ]);
            expect(alwaysPasses(schema, { p: { type: 'y', k: 'c' } })).toStrictEqual([
              { p: { type: 'y', k: 'c' } },
              { p: { type: 'y', k: 'c' } },
            ]);
          });
          const fromAllOf: RJSFSchema = {
            type: 'object',
            allOf: [{ properties: { k: { type: 'string', const: 'b' } } }],
          };
          it.each<[string, RJSFSchema, DefaultFormStateBehavior]>([
            [
              'an allOf entry of an object with an if',
              {
                ...fromAllOf,
                properties: { t: { type: 'string' } },
                if: { properties: { t: { const: 'q' } } },
                then: {},
              },
              { constAsDefaults: 'always' },
            ],
            [
              'an allOf entry under allOf: populateDefaults',
              fromAllOf,
              { constAsDefaults: 'always', allOf: 'populateDefaults' },
            ],
          ])(
            "takes the const's value over a key's const from %s on every pass, for data either const accepts or neither",
            (_from, p, behavior) => {
              const context = { validator: testValidator, defaultFormStateBehavior: behavior };
              for (const k of ['b', 'z']) {
                expect(
                  [false, true].map((initialDefaultsGenerated) =>
                    getDefaultFormState(context, {
                      schema: placed({ k: 'a' }, p),
                      formData: { p: { k } },
                      initialDefaultsGenerated,
                    }),
                  ),
                ).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
              }
            },
          );
          it("takes the const's value over a key's const that only an allOf entry it leaves unmerged gives, under constAsDefaults: 'always' (#6221)", () => {
            const schema = placed({ k: 'a' }, fromAllOf);
            for (const formData of [undefined, { p: { k: 'b' } }, { p: { k: 'z' } }]) {
              expect(alwaysPasses(schema, formData)).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
            }
          });
          it("asks again whether the data picked an option for a child holding the same data, as Form's next call does, under constAsDefaults: 'always' (#6158)", () => {
            const p: RJSFSchema = {
              type: 'object',
              properties: { sel: { type: 'number' }, d: { type: 'object', properties: { k: { type: 'string' } } } },
              anyOf: [
                { properties: { sel: { const: 1 }, d: { properties: { k: { const: 'b' } } } } },
                { properties: { sel: { const: 2 } } },
              ],
            };
            const schema = placed({ d: { k: 'a' } }, p);
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { constAsDefaults: 'always' as const },
              [REUSES_DEFAULTS_FLAG]: true as const,
            };
            const d = { k: 'b' };
            const dOf = (sel: number) =>
              getByPath(
                getDefaultFormState(context, { schema, formData: { p: { sel, d } }, initialDefaultsGenerated: true }),
                ['p', 'd'],
              );
            expect([1, 3, 1].map(dOf)).toStrictEqual([{ k: 'b' }, { k: 'a' }, { k: 'b' }]);
          });
          it("takes the const's value over the own const of an object in the shown option whose own options hold none of it on every pass under constAsDefaults: 'always'", () => {
            const n: RJSFSchema = { type: 'object', const: { x: 2 }, anyOf: [{ type: 'string' }, { type: 'number' }] };
            const [first, next] = passes(placed({ k: 'a', n: { x: 1 } }, optionsWith({ n })), {
              constAsDefaults: 'always',
            });
            expect(next).toStrictEqual(first);
            expect(next).toHaveProperty(['p', 'n'], { x: 1 });
          });
          it.each<[string, Pick<RJSFSchema, 'dependencies'>]>([
            ['a property list', { dependencies: { zz: ['k'] } }],
            ['a schema', { dependencies: { zz: { properties: {} } } }],
          ])(
            "takes the const's value over the own const of an option merged beside dependencies naming %s on every pass",
            (_form, dependencies) => {
              const p = placed({ k: 'a' }, { ...optionsWith({ k: { const: 'b' } }), ...dependencies });
              expect(passes(p)).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
            },
          );
          it("keeps a key's own const over the const's value beside an option list in a dependencies entry, whatever the entry's key holds (#4381)", () => {
            const schema = placed(
              { k: 'a' },
              {
                type: 'object',
                properties: { k: { type: 'string', const: 'b' }, zz: { type: 'string' } },
                dependencies: { zz: { anyOf: [{ properties: { q: { default: 'Q' } } }] } },
              },
            );
            const context = { validator: testValidator };
            expect(getDefaultFormState(context, { schema })).toStrictEqual({ p: { k: 'b' } });
            expect(getDefaultFormState(context, { schema, formData: { p: { zz: 'z' } } })).toStrictEqual({
              p: { k: 'b', zz: 'z', q: 'Q' },
            });
          });
          it("takes the const's value over the own const of an option in a dependencies entry whose key the const names on every pass", () => {
            const pConst = { k: 'a', zz: 'z' };
            const p = placed(pConst, {
              type: 'object',
              properties: { k: { type: 'string' }, zz: { type: 'string' } },
              dependencies: { zz: { anyOf: [{ properties: { k: { const: 'b' } } }, { properties: { r: {} } }] } },
            });
            expect(passes(p)).toStrictEqual([{ p: pConst }, { p: pConst }]);
            expect(passes(p, { constAsDefaults: 'always' })).toStrictEqual([{ p: pConst }, { p: pConst }]);
          });
          describe("the oneOf option a draft-07 dependencies entry picks by its key's value (#6160)", () => {
            const keyedWith = (second: RJSFSchema): RJSFSchema => ({
              type: 'object',
              properties: { t: { type: 'string', enum: ['x', 'y'] }, k: { type: 'string' } },
              dependencies: {
                t: { oneOf: [{ properties: { t: { const: 'x' }, k: { const: 'b' }, q: { default: 'Q' } } }, second] },
              },
            });
            const keyed = keyedWith({ properties: { t: { const: 'y' }, r: { default: 'R' } } });
            it.each<[string, DefaultFormStateBehavior | undefined]>([
              ['with the flag unset', undefined],
              ["under constAsDefaults: 'always'", { constAsDefaults: 'always' }],
            ])(
              "takes the const's value over the picked option's own const where the const names the key, on every pass %s",
              (_flag, behavior) => {
                const pConst = { t: 'x', k: 'a' };
                expect(passes(placed(pConst, keyed), behavior)).toStrictEqual([{ p: pConst }, { p: pConst }]);
              },
            );
            it("keeps the picked option's own const where the const doesn't name the key, as the data picked it", () => {
              const schema = placed({ k: 'a' }, keyed);
              expect(
                getDefaultFormState({ validator: testValidator }, { schema, formData: { p: { t: 'x' } } }),
              ).toStrictEqual({ p: { t: 'x', k: 'b', q: 'Q' } });
            });
            it('keeps the own const of the option data holding another value at the key picks, on every pass', () => {
              const schema = placed(
                { t: 'x', k: 'a' },
                keyedWith({ properties: { t: { const: 'y' }, k: { const: 'c' } } }),
              );
              const formData = { p: { t: 'y' } };
              const filled = [false, true].map((initialDefaultsGenerated) =>
                getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated }),
              );
              for (const value of filled) {
                expect(value).toHaveProperty(['p', 'k'], 'c');
              }
            });
            it("keeps the own const of the option the data picks where the const's value at the key meets another option too, on every pass", () => {
              const schema = placed(
                { t: 'x', k: 'a' },
                {
                  ...keyed,
                  dependencies: {
                    t: {
                      oneOf: [
                        { properties: { t: { enum: ['x', 'y'] }, k: { const: 'b' } } },
                        { properties: { t: { const: 'x' }, k: { const: 'c' } } },
                      ],
                    },
                  },
                },
              );
              const formData = { p: { t: 'y' } };
              for (const initialDefaultsGenerated of [false, true]) {
                expect(
                  getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated }),
                ).toHaveProperty(['p', 'k'], 'b');
              }
            });
            it('keeps the own const of the option the data picks where the data meets two options of another oneOf of the entry, on every pass', () => {
              const schema = placed(
                { t: 'x', k: 'a' },
                {
                  ...keyed,
                  dependencies: {
                    t: {
                      allOf: [
                        {
                          oneOf: [{ properties: { t: { enum: ['x', 'y'] } } }, { properties: { t: { const: 'y' } } }],
                        },
                        {
                          oneOf: [
                            { properties: { t: { const: 'x' }, k: { const: 'b' } } },
                            { properties: { t: { const: 'y' }, k: { const: 'c' } } },
                          ],
                        },
                      ],
                    },
                  },
                },
              );
              const formData = { p: { t: 'y' } };
              for (const initialDefaultsGenerated of [false, true]) {
                expect(
                  getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated }),
                ).toHaveProperty(['p', 'k'], 'c');
              }
            });
            describe("a key the picked option doesn't declare", () => {
              const pickedBy: RJSFSchema = {
                type: 'object',
                properties: {
                  t: { type: 'string', enum: ['x', 'y'] },
                  u: { type: 'string' },
                  j: { type: 'string' },
                  n: { type: 'object', properties: { s: { type: 'string' }, w: { type: 'string' } } },
                },
                dependencies: {
                  t: {
                    oneOf: [
                      { properties: { t: { const: 'x' }, k: { const: 'b' } } },
                      { properties: { t: { const: 'y' } } },
                    ],
                  },
                },
              };
              it.each<[string, RJSFSchema, unknown, string[], string]>([
                [
                  'a then the data picks',
                  {
                    ...pickedBy,
                    if: { required: ['u'], properties: { u: { const: '2' } } },
                    then: { properties: { j: { const: 'j2' } } },
                  },
                  { u: '2' },
                  ['p', 'j'],
                  'j2',
                ],
                [
                  "an option the data picks of another dependencies entry's oneOf",
                  {
                    ...pickedBy,
                    dependencies: {
                      ...pickedBy.dependencies,
                      u: {
                        oneOf: [
                          { properties: { u: { const: '1' } } },
                          { properties: { u: { const: '2' }, j: { const: 'j2' } } },
                        ],
                      },
                    },
                  },
                  { u: '2' },
                  ['p', 'j'],
                  'j2',
                ],
                [
                  "an option the data picks of a dependencies entry's oneOf of a nested object",
                  {
                    ...pickedBy,
                    properties: {
                      ...pickedBy.properties,
                      n: {
                        type: 'object',
                        properties: { s: { type: 'string' }, w: { type: 'string' } },
                        dependencies: {
                          s: {
                            oneOf: [
                              { properties: { s: { const: '1' } } },
                              { properties: { s: { const: '2' }, w: { const: 'w2' } } },
                            ],
                          },
                        },
                      },
                    },
                  },
                  { n: { s: '2' } },
                  ['p', 'n', 'w'],
                  'w2',
                ],
                [
                  'a property declaring a const of its own',
                  { ...pickedBy, properties: { ...pickedBy.properties, j: { type: 'string', const: 'own' } } },
                  undefined,
                  ['p', 'j'],
                  'own',
                ],
              ])('keeps the own const of %s, on every pass', (_source, p, data, path, expected) => {
                const schema = placed({ t: 'x', u: '1', j: 'jj', n: { s: '1', w: 'ww' } }, p);
                const formData = data === undefined ? undefined : { p: data };
                for (const initialDefaultsGenerated of [false, true]) {
                  expect(
                    getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated }),
                  ).toHaveProperty(path, expected);
                }
              });
            });
            describe.each<[string, RJSFSchema]>([
              ['a $ref', { $ref: '#/definitions/X' }],
              ['an allOf holding a $ref', { allOf: [{ $ref: '#/definitions/X' }] }],
              ['a $ref beside a type', { type: 'string', $ref: '#/definitions/X' }],
            ])('an option declaring the key through %s', (_spelling, t) => {
              const withDefinitions = (schema: RJSFSchema): RJSFSchema => ({
                ...schema,
                definitions: { X: { const: 'x' } },
              });
              const declaredThrough: RJSFSchema = {
                ...keyed,
                dependencies: {
                  t: {
                    oneOf: [
                      { properties: { t, k: { const: 'b' } } },
                      { properties: { t: { const: 'y' }, k: { const: 'c' } } },
                    ],
                  },
                },
              };
              it("takes the const's value over the picked option's own const, on every pass", () => {
                const pConst = { t: 'x', k: 'a' };
                expect(passes(withDefinitions(placed(pConst, declaredThrough)))).toStrictEqual([
                  { p: pConst },
                  { p: pConst },
                ]);
              });
              it('keeps the own const of the option data holding another value at the key picks, on every pass', () => {
                const schema = withDefinitions(placed({ t: 'x', k: 'a' }, declaredThrough));
                const formData = { p: { t: 'y' } };
                for (const initialDefaultsGenerated of [false, true]) {
                  expect(
                    getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated }),
                  ).toHaveProperty(['p', 'k'], 'c');
                }
              });
            });
            it.each<[string, RJSFSchema]>([
              ['patternProperties', { patternProperties: { '^k$': { const: 'b' } } }],
              ['additionalProperties', { additionalProperties: { const: 'b' } }],
            ])(
              "takes the const's value over the own const the picked option gives the key through %s, on every pass",
              (_keyword, gives) => {
                const pConst = { t: 'x', k: 'a' };
                const p: RJSFSchema = {
                  ...keyed,
                  dependencies: {
                    t: {
                      oneOf: [{ properties: { t: { const: 'x' } }, ...gives }, { properties: { t: { const: 'y' } } }],
                    },
                  },
                };
                expect(passes(placed(pConst, p))).toStrictEqual([{ p: pConst }, { p: pConst }]);
              },
            );
            it("keeps a property's own const for a key only a then of the picked option names, where its if isn't met, on every pass", () => {
              const p: RJSFSchema = {
                type: 'object',
                properties: {
                  t: { type: 'string', enum: ['x', 'y'] },
                  m: { type: 'string' },
                  j: { type: 'string', const: 'own' },
                },
                dependencies: {
                  t: {
                    oneOf: [
                      {
                        properties: { t: { const: 'x' } },
                        if: { required: ['m'], properties: { m: { const: '2' } } },
                        then: { properties: { j: { title: 'J' } } },
                      },
                      { properties: { t: { const: 'y' } } },
                    ],
                  },
                },
              };
              for (const filled of passes(placed({ t: 'x', m: '1', j: 'a' }, p))) {
                expect(filled).toHaveProperty(['p', 'j'], 'own');
              }
            });
            it("takes the const's value over a property's own const beside the picked option, on every pass", () => {
              const pConst = { t: 'x', k: 'a' };
              const own: RJSFSchema = {
                ...keyed,
                properties: { ...keyed.properties, k: { type: 'string', const: 'own' } },
              };
              expect(passes(placed(pConst, own))).toStrictEqual([{ p: pConst }, { p: pConst }]);
            });
          });
          it("takes the const's value over a property's own const beside an option list in a dependencies entry whose key the const names on every pass", () => {
            const pConst = { k: 'a', zz: 'z' };
            const p = placed(pConst, {
              type: 'object',
              properties: { k: { type: 'string', const: 'b' }, zz: { type: 'string' } },
              dependencies: { zz: { anyOf: [{ properties: { q: { default: 'Q' } } }] } },
            });
            expect(passes(p)).toStrictEqual([{ p: pConst }, { p: pConst }]);
          });
        });
        it.each<[string, ConstValue, RJSFSchema]>([
          [
            'an array',
            [1],
            { type: 'array', anyOf: [{ items: [{ type: 'number', const: 2 }] }, { items: { type: 'string' } }] },
          ],
          ['a string', 'a', { type: 'string', anyOf: [{ const: 'b' }, { maxLength: 3 }] }],
        ])(
          "takes an ancestor's const value for %s over its shown option's own const on every pass",
          (_type, f, schema) => {
            const root: RJSFSchema = { type: 'object', const: { f }, properties: { f: schema } };
            expect(passes(root)).toStrictEqual([{ f }, { f }]);
          },
        );
        it.each<[string, RJSFSchema]>([
          ['its own list', { oneOf: [{ const: 'b' }, { const: 'c' }] }],
          ['a list an allOf entry offers', { allOf: [{ oneOf: [{ const: 'b' }, { const: 'c' }] }] }],
        ])(
          "keeps the value of a string's option the data picks from %s over an ancestor's const on every pass under constAsDefaults: 'always'",
          (_list, select) => {
            const schema: RJSFSchema = {
              type: 'object',
              const: { f: 'a' },
              properties: { f: { type: 'string', ...select } },
            };
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { constAsDefaults: 'always' as const },
            };
            expect(
              [false, true].map((initialDefaultsGenerated) =>
                getDefaultFormState(context, { schema, formData: { f: 'c' }, initialDefaultsGenerated }),
              ),
            ).toStrictEqual([{ f: 'c' }, { f: 'c' }]);
          },
        );
        it("keeps the value of a key's option the data picks from a list an allOf entry of its object offers over an ancestor's const on every pass under constAsDefaults: 'always'", () => {
          const schema: RJSFSchema = {
            type: 'object',
            const: { p: { k: 'a' } },
            properties: {
              p: {
                type: 'object',
                properties: { k: { type: 'string' } },
                allOf: [{ oneOf: [{ properties: { k: { const: 'b' } } }, { properties: { k: { const: 'c' } } }] }],
              },
            },
          };
          const context = {
            validator: testValidator,
            defaultFormStateBehavior: { constAsDefaults: 'always' as const },
          };
          expect(
            [false, true].map((initialDefaultsGenerated) =>
              getDefaultFormState(context, { schema, formData: { p: { k: 'c' } }, initialDefaultsGenerated }),
            ),
          ).toStrictEqual([{ p: { k: 'c' } }, { p: { k: 'c' } }]);
        });
        it("still takes a property's own const over its object's outside an option, as #4381 has it", () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: { p: { type: 'object', properties: { k: { const: 'b' } }, const: { k: 'a' } } },
          };
          expect(passes(schema)).toStrictEqual([{ p: { k: 'b' } }, { p: { k: 'b' } }]);
        });
        describe("an object's const over the object data beneath it under constAsDefaults: 'always' (#6221)", () => {
          const context = {
            validator: testValidator,
            defaultFormStateBehavior: { constAsDefaults: 'always' as const },
          };
          /** The result of each pass over `formData`, before and once the defaults were generated */
          const passesOf = (schema: RJSFSchema, formData: unknown) =>
            [false, true].map((initialDefaultsGenerated) =>
              getDefaultFormState(context, { schema, formData, initialDefaultsGenerated }),
            );
          const objectOf = (properties: RJSFSchema['properties'], rest: RJSFSchema = {}): RJSFSchema => ({
            type: 'object',
            properties,
            ...rest,
          });
          const number: RJSFSchema = { type: 'number' };
          const d = objectOf({ x: number });
          const ownConst: RJSFSchema = { ...d, const: { x: 2 } };
          const rootConst = { d: { x: 1 } };

          it('keeps data under the own const of an object no const lies above', () => {
            const formData = { d: { x: 5 } };
            expect(passesOf(objectOf({ d: ownConst }), formData)).toStrictEqual([formData, formData]);
          });
          it.each<[string, RJSFSchema]>([
            ['an object with a const of its own', ownConst],
            ['an object with no const of its own', d],
            ['an untyped object', { properties: { x: number } }],
          ])("replaces data an ancestor's const rejects in %s", (_case, property) => {
            const schema = objectOf({ d: property }, { const: rootConst });
            for (const x of [5, null]) {
              expect(passesOf(schema, { d: { x } })).toStrictEqual([rootConst, rootConst]);
            }
          });
          it("replaces data at any depth, under an ancestor's const and the const of an object above", () => {
            const inner = objectOf({ d });
            const onParent = objectOf({ p: { ...inner, const: rootConst } });
            const onRoot = objectOf({ p: inner }, { const: { p: rootConst } });
            const expected = { p: rootConst };
            for (const schema of [onParent, onRoot]) {
              expect(passesOf(schema, { p: { d: { x: 5 } } })).toStrictEqual([expected, expected]);
            }
          });
          it("keeps data for a key of the const's own object that declares no const", () => {
            const formData = { p: { x: 5 } };
            const onParent = objectOf({ p: { ...d, const: { x: 1 } } });
            expect(passesOf(onParent, formData)).toStrictEqual([formData, formData]);
            expect(passesOf({ ...d, const: { x: 1 } }, { x: 5 })).toStrictEqual([{ x: 5 }, { x: 5 }]);
          });
          it('keeps a key the const does not name, and a value the const cannot give', () => {
            const extra = { d: { x: 5, y: 7 } };
            const kept = { d: { x: 1, y: 7 } };
            expect(passesOf(objectOf({ d }, { const: rootConst }), extra)).toStrictEqual([kept, kept]);
            const formData = { d: { x: 5 } };
            expect(passesOf(objectOf({ d }, { const: { d: 3 } }), formData)).toStrictEqual([formData, formData]);
          });
          it.each<[string, RJSFSchema]>([
            ['additionalProperties', { type: 'object', additionalProperties: number }],
            ['patternProperties', { type: 'object', patternProperties: { '^k': number } }],
            ['no property in a closed object', { type: 'object', additionalProperties: false }],
          ])('replaces data the const rejects for a key %s declares', (_case, property) => {
            const expected = { d: { k: 1 } };
            const schema = objectOf({ d: property }, { const: expected });
            expect(passesOf(schema, { d: { k: 5 } })).toStrictEqual([expected, expected]);
          });
          it.each<[string, RJSFSchema, number | GenericObjectType]>([
            ['an object', d, { x: 1 }],
            ['a number', number, 1],
          ])('replaces data the const rejects in %s that only an unmerged allOf declares', (_case, k, kConst) => {
            const p: RJSFSchema = { type: 'object', allOf: [{ properties: { k } }] };
            const schema = objectOf({ p }, { const: { p: { k: kConst } } } as RJSFSchema);
            const data = isObject(kConst) ? { x: 5 } : 5;
            const expected = { p: { k: kConst } };
            expect(passesOf(schema, { p: { k: data } })).toStrictEqual([expected, expected]);
          });
          it("replaces data only an unmerged allOf's const accepts, under the const of the key's own object", () => {
            const k: RJSFSchema = { type: 'string', const: 'b' };
            const p: RJSFSchema = { type: 'object', const: { k: 'a' }, allOf: [{ properties: { k } }] };
            const expected = { p: { k: 'a' } };
            expect(passesOf(objectOf({ p }), { p: { k: 'b' } })).toStrictEqual([expected, expected]);
          });

          const items = objectOf({ k: { type: 'string', const: 'b' } });
          it.each<[string, RJSFSchema, unknown, RJSFSchema['const']]>([
            ["a property with a const of the array's items", { type: 'array', items }, [{ k: 'b' }], [{ k: 'a' }]],
            ["a property with no const of the array's items", { type: 'array', items: d }, [{ x: 5 }], [{ x: 1 }]],
            [
              "a property only an allOf of the array's items declares",
              { type: 'array', items: { type: 'object', allOf: [{ properties: items.properties! }] } },
              [{ k: 'z' }],
              [{ k: 'a' }],
            ],
            ['an item of a prefixItems tuple', { type: 'array', prefixItems: [items] }, [{ k: 'z' }], [{ k: 'a' }]],
            ['a primitive item with a const', { type: 'array', items: { type: 'string', const: 'b' } }, ['b'], ['a']],
          ])("replaces data an ancestor's const rejects in %s", (_case, a, data, aConst) => {
            const expected = { a: aConst };
            const schema = objectOf({ a }, { const: expected } as RJSFSchema);
            expect(passesOf(schema, { a: data })).toStrictEqual([expected, expected]);
          });
          it('keeps the rows and items the const does not reject', () => {
            const rows = objectOf({ a: { type: 'array', items } }, { const: { a: [{ k: 'a' }] } });
            const expected = { a: [{ k: 'a' }, { k: 'z' }] };
            expect(passesOf(rows, { a: [{ k: 'b' }, { k: 'z' }] })).toStrictEqual([expected, expected]);
            const numbers = objectOf({ a: { type: 'array', items: number } }, { const: { a: [1] } });
            expect(passesOf(numbers, { a: [5] })).toStrictEqual([{ a: [5] }, { a: [5] }]);
          });
          it('replaces the items of an array inside an object the const reaches, keeping the rows added', () => {
            const schema = objectOf(
              { d: objectOf({ a: { type: 'array', items: number } }) },
              { const: { d: { a: [1] } } },
            );
            const expected = { d: { a: [1, 7] } };
            expect(passesOf(schema, { d: { a: [5, 7] } })).toStrictEqual([expected, expected]);
          });

          const offering = (dOption: RJSFSchema): RJSFSchema =>
            objectOf(
              { sel: number, d },
              { anyOf: [{ properties: { sel: { const: 1 }, d: dOption } }, { properties: { sel: { const: 2 } } }] },
            );
          const dConsts: [string, RJSFSchema][] = [
            ['the object', { const: { x: 2 } }],
            ['a property of the object', { properties: { x: { const: 2 } } }],
          ];
          it.each(dConsts)(
            'replaces data only a const of %s in an option the data did not pick accepts',
            (_case, dOption) => {
              const p = offering(dOption);
              const expected = { p: { sel: 1, d: { x: 1 } } };
              for (const schema of [
                objectOf({ p: { ...p, const: rootConst } }),
                objectOf({ p }, { const: { p: rootConst } }),
              ]) {
                expect(passesOf(schema, { p: { sel: 3, d: { x: 2 } } })).toStrictEqual([expected, expected]);
              }
            },
          );
          it.each(dConsts)('keeps the value of a const of %s in an option the data picks', (_case, dOption) => {
            const schema = objectOf({ p: offering(dOption) }, { const: { p: rootConst } });
            const formData = { p: { sel: 1, d: { x: 2 } } };
            expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);
          });
          const constants: RJSFSchema[] = [{ const: { x: 2 } }, { const: { x: 3 } }];
          it.each<[string, RJSFSchema]>([
            ['anyOf of an object with properties', { ...d, anyOf: constants }],
            ['oneOf select', { type: 'object', oneOf: constants }],
            ['anyOf of constants written as $refs', { ...d, anyOf: [{ $ref: '#/$defs/three' }] }],
          ])("keeps the object constant the data picks from the %s over an ancestor's const", (_case, property) => {
            const schema = objectOf({ d: property }, { const: rootConst, $defs: { three: { const: { x: 3 } } } });
            const formData = { d: { x: 3 } };
            expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);
          });
          it("keeps the array constant the data picks from a list over an ancestor's const", () => {
            const a: RJSFSchema = { type: 'array', items: number, anyOf: [{ const: [3] }, { const: [4] }] };
            const schema = objectOf({ a }, { const: { a: [1] } });
            expect(passesOf(schema, { a: [3] })).toStrictEqual([{ a: [3] }, { a: [3] }]);
          });
          it('keeps a constant the data picks from a select inside the object, and replaces any other value', () => {
            const sel: RJSFSchema = { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] };
            const schema = objectOf({ d: objectOf({ sel }) }, { const: { d: { sel: 'a' } } });
            expect(passesOf(schema, { d: { sel: 'b' } })).toStrictEqual([{ d: { sel: 'b' } }, { d: { sel: 'b' } }]);
            expect(passesOf(schema, { d: { sel: 'z' } })).toStrictEqual([{ d: { sel: 'a' } }, { d: { sel: 'a' } }]);
          });
          it('keeps the object constant the data picks from a list only an unmerged allOf declares', () => {
            const picked: RJSFSchema = { ...d, oneOf: [{ const: { x: 1 } }, { const: { x: 2 } }] };
            const p: RJSFSchema = { type: 'object', allOf: [{ properties: { d: picked } }] };
            const schema = objectOf({ p }, { const: { p: rootConst } });
            const formData = { p: { d: { x: 2 } } };
            expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);
            const expected = { p: rootConst };
            expect(passesOf(schema, { p: { d: { x: 5 } } })).toStrictEqual([expected, expected]);
          });
          it.each<[string, RJSFSchema, GenericObjectType, GenericObjectType]>([
            [
              'a select',
              objectOf({ sel: { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] } }),
              { sel: 'a' },
              { sel: 'b' },
            ],
            [
              'a property of an option',
              { ...d, oneOf: [{ properties: { x: { const: 1 } } }, { properties: { x: { const: 2 } } }] },
              { x: 1 },
              { x: 2 },
            ],
          ])('keeps the pick of %s nested in a key only an unmerged allOf declares', (_case, k, kConst, picked) => {
            const p: RJSFSchema = { type: 'object', allOf: [{ properties: { k } }] };
            const schema = objectOf({ p }, { const: { p: { k: kConst } } } as RJSFSchema);
            const formData = { p: { k: picked } };
            expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);
          });
          it('keeps the rows and keys the const does not name in an array only an unmerged allOf declares', () => {
            const k: RJSFSchema = { type: 'array', items: objectOf({ x: number, y: number }) };
            const p: RJSFSchema = { type: 'object', allOf: [{ properties: { k } }] };
            const schema = objectOf({ p }, { const: { p: { k: [{ x: 1 }] } } });
            const expected = {
              p: {
                k: [
                  { x: 1, y: 8 },
                  { x: 9, y: 9 },
                ],
              },
            };
            const formData = {
              p: {
                k: [
                  { x: 5, y: 8 },
                  { x: 9, y: 9 },
                ],
              },
            };
            expect(passesOf(schema, formData)).toStrictEqual([expected, expected]);
          });
          it("adds the const's keys an object only an unmerged allOf declares lacks", () => {
            const p: RJSFSchema = { type: 'object', allOf: [{ properties: { k: d } }] };
            const schema = objectOf({ p }, { const: { p: { k: { x: 1 } } } });
            const expected = { p: { k: { x: 1, y: 8 } } };
            expect(passesOf(schema, { p: { k: { y: 8 } } })).toStrictEqual([expected, expected]);
          });
          it("adds the const's rows an array only an unmerged allOf declares is short of", () => {
            const p: RJSFSchema = { type: 'object', allOf: [{ properties: { k: { type: 'array', items: number } } }] };
            const schema = objectOf({ p }, { const: { p: { k: [1, 2] } } });
            const expected = { p: { k: [1, 2] } };
            expect(passesOf(schema, { p: { k: [5] } })).toStrictEqual([expected, expected]);
          });
          it('keeps the rows and keys the const does not name in an array no property declares', () => {
            const schema = objectOf({ d: { type: 'object' } }, { const: { d: { z: [{ x: 1 }, { x: 2 }] } } });
            const short = { d: { z: [{ x: 1, y: 8 }, { x: 2 }] } };
            expect(passesOf(schema, { d: { z: [{ x: 5, y: 8 }] } })).toStrictEqual([short, short]);
            const long = { d: { z: [{ x: 1 }, { x: 2 }, { x: 7 }] } };
            expect(passesOf(schema, { d: { z: [{ x: 1 }, { x: 5 }, { x: 7 }] } })).toStrictEqual([long, long]);
          });
          it('keeps the value of a const behind a $ref in an option the data picks from a list an allOf offers', () => {
            const options: RJSFSchema[] = [
              { properties: { x: { const: 1 } } },
              { properties: { x: { $ref: '#/$defs/two' } } },
            ];
            const p = objectOf({ x: number }, { allOf: [{ oneOf: options }] });
            const schema = objectOf({ p }, { const: { p: { x: 1 } }, $defs: { two: { const: 2 } } });
            const formData = { p: { x: 2 } };
            expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);
            const expected = { p: { x: 1 } };
            expect(passesOf(schema, { p: { x: 5 } })).toStrictEqual([expected, expected]);
          });
          it('keeps the keys the const does not name in a nested object no property declares', () => {
            const schema = objectOf({ d: { type: 'object' } }, { const: { d: { z: { x: 1 } } } });
            const expected = { d: { z: { x: 1, y: 8 } } };
            expect(passesOf(schema, { d: { z: { x: 5, y: 8 } } })).toStrictEqual([expected, expected]);
          });
          it.each(['anyOf', 'oneOf'])(
            "keeps the value of an extra key's const in the option the data picks from the object's own %s",
            (keyword) => {
              const options = [1, 2].map((value) => ({
                properties: { d: { additionalProperties: { const: value } } },
              }));
              const schema = objectOf({ p: objectOf({ d }, { [keyword]: options }) }, { const: { p: rootConst } });
              const formData = { p: { d: { x: 2 } } };
              expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);
              const expected = { p: rootConst };
              expect(passesOf(schema, { p: { d: { x: 5 } } })).toStrictEqual([expected, expected]);
            },
          );
          it.each(['anyOf', 'oneOf'])(
            "keeps the value of an extra key's const in an option of the object's own %s over a const declared below it",
            (keyword) => {
              const options = [1, 2].map((value) => ({
                properties: { d: { properties: { e: { additionalProperties: { const: value } } } } },
              }));
              const inner = objectOf({ e: d }, { const: { e: { x: 1 } } });
              const schema = objectOf({ p: objectOf({ d: inner }, { [keyword]: options }) });
              const formData = { p: { d: { e: { x: 2 } } } };
              expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);
            },
          );

          describe('a const nested in an option the data picks from a list an allOf offers', () => {
            /** An option giving `d.x` the `const` `value`, inline or behind a `$ref` */
            type Option = (value: number) => RJSFSchema;
            const nested = (x: RJSFSchema): RJSFSchema => ({ properties: { d: { properties: { x } } } });
            const inline: Option = (value) => nested({ const: value });
            const option = (value: number): RJSFSchema => ({ properties: { x: { const: value } } });
            const $defs: RJSFSchema['$defs'] = { one: { const: 1 }, two: { const: 2 } };
            const picked = (value: number) => ({ p: { d: { x: value } } });
            const rootK = { p: { d: { x: 1 } } };
            const offeringOf = (options: RJSFSchema[], rest: RJSFSchema = {}, inner: RJSFSchema = d) =>
              objectOf({ d: inner }, { allOf: [{ oneOf: options }], ...rest });
            const under = (p: RJSFSchema) => objectOf({ p }, { const: rootK, $defs });
            const expectKept = (schema: RJSFSchema, formData: unknown) =>
              expect(passesOf(schema, formData)).toStrictEqual([formData, formData]);

            it.each<[string, Option]>([
              ['inline', inline],
              ['behind a $ref', (value) => nested({ $ref: value === 1 ? '#/$defs/one' : '#/$defs/two' })],
              ['of an option reached through a $ref', (value) => ({ allOf: [inline(value)] })],
              ['under an allOf inside the option', (value) => nested({ allOf: [{ const: value }] })],
              ['on the object holding the key', (value) => ({ properties: { d: { const: { x: value } } } })],
              ['in a list inside the option', (value) => ({ properties: { d: { oneOf: [option(value)] } } })],
              [
                'in the then of an if inside the option',
                (value) => ({
                  properties: { d: { if: { required: ['x'] }, then: { properties: { x: { const: value } } } } },
                }),
              ],
            ])('keeps the value of one %s, and replaces a value no option gives it', (_case, option) => {
              const schema = under(offeringOf([option(1), option(2)]));
              expectKept(schema, picked(2));
              expect(passesOf(schema, picked(5))).toStrictEqual([rootK, rootK]);
            });
            it('replaces data the const rejects beside one, for a key the option declares with no const', () => {
              const beside = (value: number): RJSFSchema => ({
                properties: { d: { properties: { x: { const: value }, y: number } } },
              });
              const p = offeringOf([beside(1), beside(2)], {}, objectOf({ x: number, y: number }));
              const schema = objectOf({ p }, { const: { p: { d: { x: 1, y: 1 } } } });
              const expected = { p: { d: { x: 2, y: 1 } } };
              expect(passesOf(schema, { p: { d: { x: 2, y: 7 } } })).toStrictEqual([expected, expected]);
            });
            it('keeps the value of one in an anyOf', () => {
              const p = objectOf({ d }, { allOf: [{ anyOf: [inline(1), inline(2)] }] });
              expectKept(under(p), picked(2));
            });
            it('keeps the value of one several levels down', () => {
              const deep = (value: number): RJSFSchema => ({
                properties: { d: { properties: { e: { properties: { x: { const: value } } } } } },
              });
              const p = offeringOf([deep(1), deep(2)], {}, objectOf({ e: d }));
              const schema = objectOf({ p }, { const: { p: { d: { e: { x: 1 } } } } });
              expectKept(schema, { p: { d: { e: { x: 2 } } } });
            });
            it('keeps the value of one an option reached through a list leading back to itself gives', () => {
              const p = offeringOf([{ $ref: '#/$defs/again' }, inline(9)]);
              const schema = objectOf(
                { p },
                {
                  const: rootK,
                  $defs: { again: { anyOf: [{ $ref: '#/$defs/again' }, inline(2)] } },
                },
              );
              expectKept(schema, picked(2));
            });
            it("keeps the value of one under the const of the field's own, which adopts no list", () => {
              for (const keyword of ['anyOf', 'oneOf']) {
                const p = objectOf(
                  { d },
                  {
                    allOf: [{ [keyword]: [inline(1), inline(2)] }],
                    const: { d: { x: 1 } },
                  },
                );
                expectKept(objectOf({ p }), picked(2));
                expect(passesOf(objectOf({ p }), picked(5))).toStrictEqual([rootK, rootK]);
              }
            });
            it.each<[string, RJSFSchema, (value: number) => RJSFSchema, unknown, unknown]>([
              [
                'an array item',
                { type: 'array', items: d },
                (value) => ({ items: { properties: { x: { const: value } } } }),
                [{ x: 2 }],
                [{ x: 1 }],
              ],
              [
                'an extra key',
                { type: 'object', additionalProperties: number },
                (value) => ({ additionalProperties: { const: value } }),
                { x: 2 },
                { x: 1 },
              ],
              [
                'a key of a closed object',
                { type: 'object', additionalProperties: false },
                (value) => ({ properties: { x: { const: value } } }),
                { x: 2 },
                { x: 1 },
              ],
            ])('keeps the value of one of %s', (_case, inner, dOption, data, dConst) => {
              const options = [2, 1].map((value) => ({ properties: { d: dOption(value) } }));
              const schema = objectOf({ p: offeringOf(options, {}, inner) }, {
                const: { p: { d: dConst } },
              } as RJSFSchema);
              expectKept(schema, { p: { d: data } });
            });
            it('keeps the value of one in an array the list is offered to', () => {
              const items = [1, 2].map((value) => ({ items: { properties: { x: { const: value } } } }));
              const p: RJSFSchema = { type: 'array', items: d, allOf: [{ oneOf: items }] };
              expectKept(objectOf({ p }, { const: { p: [{ x: 1 }] } }), { p: [{ x: 2 }] });
            });
          });
        });
        describe("an object's const over a property's own const under constAsDefaults: 'always' (#6154)", () => {
          const always = { constAsDefaults: 'always' as const };
          const uiPasses = (schema: RJSFSchema, uiSchema: UiSchema, behavior?: DefaultFormStateBehavior) => {
            const context = { validator: testValidator, defaultFormStateBehavior: behavior };
            const first = getDefaultFormState(context, { schema, uiSchema });
            const next = getDefaultFormState(context, {
              schema,
              uiSchema,
              formData: first,
              initialDefaultsGenerated: true,
            });
            return [first, next];
          };
          const nested: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: { p: { type: 'object', properties: { k: { const: 'b' } }, const: { k: 'a' } } },
          };
          const root: RJSFSchema = {
            type: 'object',
            const: { k: 'a' },
            properties: { k: { type: 'string', const: 'b' } },
          };
          it("takes the object's const on every pass for a nested object", () => {
            expect(passes(nested, always)).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
          });
          it("takes the object's const on every pass for the root", () => {
            expect(passes(root, always)).toStrictEqual([{ k: 'a' }, { k: 'a' }]);
          });
          it("still takes the property's own const on every pass with the flag unset (#4381)", () => {
            expect(passes(root)).toStrictEqual([{ k: 'b' }, { k: 'b' }]);
          });
          it("takes the object's const over data neither const names on every pass", () => {
            const context = { validator: testValidator, defaultFormStateBehavior: always };
            expect(
              [false, true].map((initialDefaultsGenerated) =>
                getDefaultFormState(context, { schema: nested, formData: { p: { k: 'z' } }, initialDefaultsGenerated }),
              ),
            ).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
          });
          it("takes the object's const over a ui:initialValue on the property on every pass", () => {
            const uiSchema = { p: { k: { 'ui:initialValue': 'z' } } };
            expect(uiPasses(nested, uiSchema, always)).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
          });
          const dataPasses = (schema: RJSFSchema, formData: unknown, uiSchema?: UiSchema) => {
            const context = { validator: testValidator, defaultFormStateBehavior: always };
            const first = getDefaultFormState(context, { schema, uiSchema, formData });
            const next = getDefaultFormState(context, {
              schema,
              uiSchema,
              formData: first,
              initialDefaultsGenerated: true,
            });
            return [first, next];
          };
          describe("where the object's const gives the property its own const's value", () => {
            it("takes it over an option of the property's select the data picks on every pass", () => {
              const schema: RJSFSchema = {
                type: 'object',
                required: ['p'],
                properties: {
                  p: {
                    type: 'object',
                    const: { k: 'b' },
                    properties: { k: { type: 'string', const: 'b', oneOf: [{ const: 'b' }, { const: 'c' }] } },
                  },
                },
              };
              expect(dataPasses(schema, { p: { k: 'c' } })).toStrictEqual([{ p: { k: 'b' } }, { p: { k: 'b' } }]);
            });
            it('leaves out a key of the data that neither const names on every pass', () => {
              const schema: RJSFSchema = {
                type: 'object',
                required: ['p'],
                properties: {
                  p: {
                    type: 'object',
                    const: { k: { x: 1 } },
                    properties: { k: { type: 'object', const: { x: 1 }, properties: { x: { type: 'number' } } } },
                  },
                },
              };
              expect(dataPasses(schema, { p: { k: { x: 1, y: 2 } } })).toStrictEqual([
                { p: { k: { x: 1 } } },
                { p: { k: { x: 1 } } },
              ]);
            });
          });
          it("takes the root's const over a ui:initialValue on a property the data leaves out on every pass", () => {
            const schema: RJSFSchema = { type: 'object', const: { k: 'a' }, properties: { k: { type: 'string' } } };
            expect(dataPasses(schema, {}, { k: { 'ui:initialValue': 'z' } })).toStrictEqual([{ k: 'a' }, { k: 'a' }]);
          });
          it("adds no default of the option a ui:initialValue picks over the object's const on any pass", () => {
            const schema: RJSFSchema = {
              type: 'object',
              const: { kind: 'b', y: 'q' },
              oneOf: [
                { properties: { kind: { const: 'a' }, x: { type: 'string', default: 'X' } } },
                { properties: { kind: { const: 'b' } } },
              ],
            };
            expect(dataPasses(schema, undefined, { 'ui:initialValue': { kind: 'a' } })).toStrictEqual([
              { kind: 'b', y: 'q' },
              { kind: 'b', y: 'q' },
            ]);
          });
          it("leaves out a key of an object's ui:initialValue its const doesn't name on every pass", () => {
            const schema: RJSFSchema = {
              type: 'object',
              const: { k: 'a' },
              properties: { k: { type: 'string' }, q: { type: 'string' } },
            };
            expect(dataPasses(schema, undefined, { 'ui:initialValue': { k: 'a', q: 'Q' } })).toStrictEqual([
              { k: 'a' },
              { k: 'a' },
            ]);
          });
          it("takes the object's const over a nested property's own const an allOf of the property declares on every pass", () => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: {
                p: {
                  type: 'object',
                  const: { k: { x: 'a' } },
                  properties: { k: { allOf: [{ properties: { x: { type: 'string', const: 'b' } } }] } },
                },
              },
            };
            expect(dataPasses(schema, undefined)).toStrictEqual([{ p: { k: { x: 'a' } } }, { p: { k: { x: 'a' } } }]);
          });
          const withOptions: RJSFSchema = {
            type: 'object',
            properties: { k: { type: 'string' } },
            anyOf: [
              { properties: { k: { const: 'b' }, q: { default: 'Q' } } },
              { properties: { r: { default: 'R' } } },
            ],
          };
          describe.each<[string, RJSFSchema]>([
            [
              'its own const',
              {
                type: 'object',
                required: ['p'],
                properties: { s: { type: 'string' }, p: { ...withOptions, const: { k: 'a' } } },
              },
            ],
            [
              "the root's const",
              { type: 'object', const: { p: { k: 'a' } }, properties: { s: { type: 'string' }, p: withOptions } },
            ],
          ])('with a ui:initialValue on a field with options under %s', (_whose, schema) => {
            it.each<[string, Record<string, unknown>]>([
              ['naming another value', { k: 'z' }],
              ['empty', {}],
            ])(
              "takes the const's value over the shown option's own const on every pass, the ui:initialValue %s",
              (_iv, iv) => {
                const uiSchema = { p: { 'ui:initialValue': iv } };
                expect(uiPasses(schema, uiSchema, always)).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
              },
            );
            it("still lets the shown option's own const win over the ui:initialValue with the flag unset", () => {
              const uiSchema = { p: { 'ui:initialValue': { k: 'z' } } };
              const [first, next] = uiPasses(schema, uiSchema);
              expect(first).toStrictEqual(next);
              expect(first).toHaveProperty(['p', 'k'], 'b');
            });
          });
        });
        it("takes the object's const over its own property's once it has options, as its properties render in the option", () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: {
              p: {
                type: 'object',
                properties: { k: { const: 'b' } },
                const: { k: 'a' },
                anyOf: [{ properties: { r: { default: 'R' } } }],
              },
            },
          };
          expect(passes(schema)).toStrictEqual([{ p: { k: 'a' } }, { p: { k: 'a' } }]);
        });
        it("still takes a property's own const over its object's inside the shown option, where the const names neither", () => {
          const n: RJSFSchema = { type: 'object', const: { x: 2 }, properties: { x: { const: 3 } } };
          const schema: RJSFSchema = {
            type: 'object',
            const: { p: { k: 'a' } },
            properties: {
              p: { type: 'object', properties: { k: { type: 'string' } }, anyOf: [{ properties: { n } }] },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { p: { k: 'a', n: {} } } }),
          ).toStrictEqual({ p: { k: 'a', n: { x: 3 } } });
        });
        it("still takes the shown option's own const over an ancestor's value the field's type can't hold", () => {
          const schema: RJSFSchema = {
            type: 'object',
            const: { f: 5 },
            properties: { f: { type: 'string', anyOf: [{ const: 'b' }, { maxLength: 3 }] } },
          };
          expect(passes(schema)).toStrictEqual([{ f: 'b' }, { f: 'b' }]);
        });
      });
      it("hands out the arrays an ancestor's const gives a field with a default of its own as copies", () => {
        const items = [1, 2];
        const withDefault: RJSFSchema = { type: 'object', default: { b: 1 }, properties: { a: {}, b: {} } };
        const filled = fill({ type: 'object', const: { p: { a: items } }, properties: { p: withDefault } });
        expect(filled).toStrictEqual({ p: { a: [1, 2] } });
        expect(isObject(filled) && isObject(filled.p) && filled.p.a).not.toBe(items);
      });
      describe("a key only a branch the const's value picks declares (#6110)", () => {
        // The mock validator can't decide an `if`, so it answers each check as the real ones do
        beforeEach(() => {
          testValidator.setReturnValues({ isValid: asRealValidator });
        });
        afterEach(() => {
          testValidator.reset?.();
        });
        type Branched = (branch: RJSFSchema) => RJSFSchema;
        const k: RJSFSchema = { type: 'string' };
        const adds: RJSFSchema = { properties: { other: { type: 'string', default: 'O' } } };
        const otherwise = (branch: RJSFSchema): RJSFSchema => ({
          if: { properties: { k: { const: 'b' } } },
          else: branch,
        });
        const unbranched: Branched = () => ({});
        const branches: [string, Branched, boolean?][] = [
          ['an else', otherwise],
          ['a then', (branch) => ({ if: { properties: { k: { const: 'a' } } }, then: branch })],
          ["an allOf entry's else", (branch) => ({ allOf: [otherwise(branch)] }), true],
          ["the else a $ref's definition holds", () => ({ $ref: '#/definitions/branched' })],
          ...DEPENDENCY_SPELLINGS.map(([name, spell]): [string, Branched] => [
            name,
            (branch) => spell({ dependencies: { k: branch } }),
          ]),
        ];
        const field = (branched: Branched, branch = adds): RJSFSchema => ({
          type: 'object',
          properties: { k },
          ...branched(branch),
        });
        const ownConst = (branched: Branched, branch = adds): RJSFSchema => ({
          type: 'object',
          required: ['p'],
          definitions: { branched: otherwise(branch) },
          properties: { p: { ...field(branched, branch), const: { k: 'a' } } },
        });
        const twoPasses = (schema: RJSFSchema, uiSchema: UiSchema, behavior?: DefaultFormStateBehavior) => {
          const context = { validator: testValidator, defaultFormStateBehavior: behavior };
          const first = getDefaultFormState(context, { schema, uiSchema });
          const next = getDefaultFormState(context, {
            schema,
            uiSchema,
            formData: first,
            initialDefaultsGenerated: true,
          });
          return [first, next];
        };
        const withConst = (pSchema: RJSFSchema, pConst: Exclude<RJSFSchema['const'], undefined>): RJSFSchema => ({
          type: 'object',
          required: ['p'],
          properties: { p: { ...field(otherwise), ...pSchema, const: pConst } },
        });
        const ancestorConst = (branched: Branched, branch = adds): RJSFSchema => ({
          type: 'object',
          const: { p: { k: 'a' } },
          definitions: { branched: otherwise(branch) },
          properties: { p: field(branched, branch) },
        });
        // The plan merges an `allOf` entry's branch only under `populateDefaults`, and `branchNullFills()` fills the `null`s of
        // one it leaves unmerged
        describe.each<NonNullable<DefaultFormStateBehavior['allOf']>>(['populateDefaults', 'skipDefaults'])(
          'allOf: %s',
          (allOf) => {
            const fillBranched = (schema: RJSFSchema, behavior?: DefaultFormStateBehavior, formData?: unknown) =>
              fill(schema, { allOf, ...behavior }, formData);
            describe.each(branches)('%s', (_name, branched, inAllOf) => {
              it.each<DefaultFormStateBehavior['constAsDefaults']>(['always', 'skipOneOf'])(
                "leaves it out under the field's own const and an ancestor's, constAsDefaults: %s",
                (constAsDefaults) => {
                  expect(fillBranched(ownConst(branched), { constAsDefaults })).toStrictEqual({ p: { k: 'a' } });
                  expect(fillBranched(ancestorConst(branched), { constAsDefaults })).toStrictEqual({ p: { k: 'a' } });
                },
              );
              it('fills it where no const gives the value that picks the branch', () => {
                const { const: _const, ...noConst } = ancestorConst(branched);
                // `skipDefaults` skips the defaults of an `allOf` entry's branch with or without a `const`
                const filled = inAllOf && allOf === 'skipDefaults' ? { p: { k: 'a' } } : { p: { k: 'a', other: 'O' } };
                expect(fillBranched(noConst, undefined, { p: { k: 'a' } })).toStrictEqual(filled);
                expect(fillBranched(ownConst(branched), { constAsDefaults: 'never' }, { p: { k: 'a' } })).toStrictEqual(
                  filled,
                );
              });
              it('keeps it where the data holds it', () => {
                for (const schema of [ownConst(branched), ancestorConst(branched)]) {
                  expect(
                    fillBranched(schema, { constAsDefaults: 'skipOneOf' }, { p: { k: 'a', other: 'x' } }),
                  ).toStrictEqual({
                    p: { k: 'a', other: 'x' },
                  });
                }
              });
              it("leaves out the null of a null field it declares, under the field's own const and an ancestor's", () => {
                const nullBranch: RJSFSchema = { properties: { n: { type: 'null' } } };
                expect(fillBranched(ownConst(branched, nullBranch))).toStrictEqual({ p: { k: 'a' } });
                expect(fillBranched(ancestorConst(branched, nullBranch))).toStrictEqual({ p: { k: 'a' } });
              });
            });
          },
        );
        it('fills it where the data already differs from the const on a key the const names', () => {
          const differs = { p: { k: 'x' } };
          expect(fill(ownConst(otherwise), undefined, differs)).toStrictEqual({ p: { k: 'x', other: 'O' } });
          expect(fill(ancestorConst(otherwise), undefined, differs)).toStrictEqual({ p: { k: 'x', other: 'O' } });
          expect(fill(ownConst(otherwise), undefined, { p: { k: null } })).toStrictEqual({
            p: { k: null, other: 'O' },
          });
        });
        it.each<[string, RJSFSchema, Exclude<RJSFSchema['const'], undefined>, unknown, boolean]>([
          [
            'a cleared nested key',
            { type: 'object', properties: { x: { type: ['number', 'null'] } } },
            { x: 1 },
            { x: null },
            true,
          ],
          [
            'an extra nested key',
            { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
            { x: 1 },
            { x: 1, y: 2 },
            true,
          ],
          [
            'a missing nested key',
            { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
            { x: 1, y: 2 },
            { x: 1 },
            false,
          ],
          [
            'a nested key held as undefined',
            { type: 'object', properties: { x: { type: 'number' } } },
            { x: 1 },
            { x: undefined },
            true,
          ],
          ['a shorter array', { type: 'array', items: { type: 'number' } }, [1, 2], [1], true],
          [
            'an array item missing a key',
            { type: 'array', items: { type: 'object', properties: { x: { type: 'number' } } } },
            [{ x: 1 }],
            [{}],
            false,
          ],
        ])(
          'reads %s of a key the const names as the data differing from it',
          (_name, kSchema, kConst, kData, fills) => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: { p: { ...field(otherwise), properties: { k: kSchema }, const: { k: kConst } } },
            };
            const { p } = fill(schema, undefined, { p: { k: kData } }) as { p: Record<string, unknown> };
            expect(p.other).toBe(fills ? 'O' : undefined);
          },
        );
        it.each<[string, Exclude<RJSFSchema['const'], undefined>, unknown, boolean]>([
          ['a null', 1, null, false],
          ['a shorter array', [1, 2], [1], false],
          ['a nested null', { y: 1 }, { y: null }, false],
          ['another value', 1, 2, true],
        ])(
          'reads %s of a key the const names and no property declares as the closing fill leaves it',
          (_name, zConst, zData, fills) => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: { p: { ...field(otherwise), const: { k: 'a', z: zConst } } },
            };
            expect(fill(schema, undefined, { p: { k: 'a', z: zData } })).toStrictEqual({
              p: fills ? { k: 'a', other: 'O', z: zData } : { k: 'a', z: zConst },
            });
          },
        );
        it('fills it where the data holds a key the const names as undefined, unless mergeDefaultsIntoFormData replaces it', () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: {
              p: { ...field(otherwise), properties: { k, z: { type: 'number' } }, const: { k: 'a', z: 1 } },
            },
          };
          const cleared = { p: { k: 'a', z: undefined } };
          expect(fill(schema, undefined, cleared)).toStrictEqual({ p: { k: 'a', z: undefined, other: 'O' } });
          expect(fill(schema, { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' }, cleared)).toStrictEqual({
            p: { k: 'a', z: 1 },
          });
        });
        it('fills it once the form has generated its defaults where the user removed an extra key the const names from an object that takes extra keys', () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: {
              p: { ...field(otherwise), patternProperties: { '^x': { type: 'number' } }, const: { k: 'a', xu: 1 } },
            },
          };
          const generated = (formData: unknown) =>
            getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated: true });
          expect(fill(schema)).toStrictEqual({ p: { k: 'a', xu: 1 } });
          expect(generated({ p: { k: 'a', xu: 1 } })).toStrictEqual({ p: { k: 'a', xu: 1 } });
          expect(generated({ p: { k: 'a' } })).toStrictEqual({ p: { k: 'a', other: 'O' } });
        });
        it("keeps it where a ui:initialValue names it, under the field's own const", () => {
          const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a', other: 'I' } } };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema: ownConst(otherwise, { properties: { other: { type: 'string' } } }), uiSchema },
            ),
          ).toStrictEqual({ p: { k: 'a', other: 'I' } });
        });
        it.each<[string, UiSchema, unknown]>([
          ["the object's", { p: { 'ui:initialValue': { k: 'x' } } }, 'x'],
          ["the key's own", { p: { k: { 'ui:initialValue': 'x' } } }, 'x'],
          ["the key's own null", { p: { k: { 'ui:initialValue': null } } }, null],
        ])(
          'fills it on the first pass where %s ui:initialValue starts a key the const names at another value, as the next pass does',
          (_name, uiSchema, k) => {
            const schema = ownConst(otherwise);
            const first = getDefaultFormState({ validator: testValidator }, { schema, uiSchema });
            expect(first).toStrictEqual({ p: { k, other: 'O' } });
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, uiSchema, formData: first, initialDefaultsGenerated: true },
              ),
            ).toStrictEqual(first);
          },
        );
        it.each<[string, RJSFSchema['properties'], GenericObjectType]>([
          // A declared key the defaults lack is held as `undefined`
          ['a property', { k: { type: 'string' }, z: { type: 'number' } }, { k: 'a', other: 'O', z: undefined }],
          ['no property', { k: { type: 'string' } }, { k: 'a', other: 'O' }],
          [
            'a property with another default',
            { k: { type: 'string' }, z: { type: 'number', default: 2 } },
            { k: 'a', other: 'O', z: 2 },
          ],
        ])(
          "fills it on the first pass where the object's ui:initialValue leaves out a key the const names that %s declares, as the next pass does",
          (_name, properties, p) => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: { p: { ...field(otherwise), properties, const: { k: 'a', z: 1 } } },
            };
            const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a' } } };
            const first = getDefaultFormState({ validator: testValidator }, { schema, uiSchema });
            expect(first).toStrictEqual({ p });
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, uiSchema, formData: first, initialDefaultsGenerated: true },
              ),
            ).toStrictEqual(first);
          },
        );
        it.each<[string, RJSFSchema]>([
          ['defaults to', { type: 'number', default: 1 }],
          ['is its own const for', { type: 'number', const: 1 }],
        ])(
          "leaves it out where the object's ui:initialValue leaves out a key the const names whose property %s the const's value",
          (_name, z) => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: {
                p: { ...field(otherwise), properties: { k: { type: 'string' }, z }, const: { k: 'a', z: 1 } },
              },
            };
            const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a' } } };
            const first = getDefaultFormState({ validator: testValidator }, { schema, uiSchema });
            expect(first).toStrictEqual({ p: { k: 'a', z: 1 } });
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, uiSchema, formData: first, initialDefaultsGenerated: true },
              ),
            ).toStrictEqual(first);
          },
        );
        it.each<[string, RJSFSchema, DefaultFormStateBehavior?]>([
          ['under constAsDefaults: never', { type: 'number', const: 1 }, { constAsDefaults: 'never' }],
        ])(
          "fills it on the first pass where the object's ui:initialValue leaves out a key the const names whose property's own const starts nothing %s",
          (_name, z, behavior) => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: {
                p: { ...field(otherwise), properties: { k: { type: 'string' }, z }, const: { k: 'a', z: 1 } },
              },
            };
            const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a' } } };
            const context = { validator: testValidator, defaultFormStateBehavior: behavior };
            const first = getDefaultFormState(context, { schema, uiSchema });
            expect(first).toStrictEqual({ p: { k: 'a', other: 'O' } });
            expect(
              getDefaultFormState(context, { schema, uiSchema, formData: first, initialDefaultsGenerated: true }),
            ).toStrictEqual(first);
          },
        );
        it.each<[string, Branched, GenericObjectType]>([
          ['an else', otherwise, { k: 'a', other: 'O' }],
          ['no branch', unbranched, { k: 'a' }],
        ])(
          "keeps the object's ui:initialValue in place of its const on every pass where a key's property has an ajv $data const, beside %s (#6132)",
          (_name, branched, p) => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: {
                p: {
                  ...field(branched),
                  properties: { k: { type: 'string' }, z: { type: 'number', const: { $data: '1/k' } } as RJSFSchema },
                  const: { k: 'a', z: 1 },
                },
              },
            };
            expect(twoPasses(schema, { p: { 'ui:initialValue': { k: 'a' } } })).toStrictEqual([{ p }, { p }]);
          },
        );
        it.each<[string, RJSFSchema]>([
          ['a closed', {}],
          ['an open', { additionalProperties: true }],
        ])(
          "fills it where the object's ui:initialValue gives only part of a key the const names that no property of %s object declares",
          (_name, extraKeys) => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['p'],
              properties: {
                p: {
                  ...field(otherwise),
                  ...extraKeys,
                  properties: { k: { type: 'string' } },
                  const: { k: 'a', z: { y: 1, w: 2 } },
                },
              },
            };
            const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a', z: { y: 1 } } } };
            const first = getDefaultFormState({ validator: testValidator }, { schema, uiSchema });
            expect(first).toStrictEqual({ p: { k: 'a', other: 'O', z: { y: 1 } } });
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, uiSchema, formData: first, initialDefaultsGenerated: true },
              ),
            ).toStrictEqual(first);
          },
        );
        it("fills it once the form has generated its defaults where the object's ui:initialValue and the data leave out a key the const names that no property declares", () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: { p: { ...field(otherwise), properties: { k: { type: 'string' } }, const: { k: 'a', z: 1 } } },
          };
          const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a' } } };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, uiSchema, formData: { p: { k: 'a' } }, initialDefaultsGenerated: true },
            ),
          ).toStrictEqual({ p: { k: 'a', other: 'O' } });
        });
        it("fills it on the first pass where the object's ui:initialValue starts an extra key the const names at another value", () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: {
              p: { ...field(otherwise), additionalProperties: { type: 'number' }, const: { k: 'a', z: 1 } },
            },
          };
          const uiSchema: UiSchema = { p: { 'ui:initialValue': { k: 'a', z: 2 } } };
          const first = getDefaultFormState({ validator: testValidator }, { schema, uiSchema });
          expect(first).toStrictEqual({ p: { k: 'a', other: 'O', z: 2 } });
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, uiSchema, formData: first, initialDefaultsGenerated: true },
            ),
          ).toStrictEqual(first);
        });
        it('leaves it out where only its own ui:initialValue names it, as a key only an option declares', () => {
          const uiSchema: UiSchema = { p: { other: { 'ui:initialValue': 'I' } } };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema: ownConst(otherwise), uiSchema }),
          ).toStrictEqual({ p: { k: 'a' } });
        });
        it("leaves it out where only the field's own default names it, under an ancestor's const (#6116)", () => {
          const schema = ancestorConst((branch) => ({ ...otherwise(branch), default: { other: 'D' } }));
          expect(fill(schema)).toStrictEqual({ p: { k: 'a' } });
        });
        it('leaves out a key the field declares itself beside its own const too (#6116)', () => {
          const declared: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: { p: { type: 'object', const: { k: 'a' }, properties: { k, ...adds.properties } } },
          };
          expect(fill(declared)).toStrictEqual({ p: { k: 'a' } });
        });
        it("leaves out a key a branch declares where the field's own allOf entry declares it too, allOf: skipDefaults (#6116)", () => {
          const schema = ownConst((branch) => ({
            dependencies: { k: branch },
            allOf: [{ properties: { other: { type: 'string' } } }],
          }));
          expect(fill(schema)).toStrictEqual({ p: { k: 'a' } });
        });
        it("leaves out a field's own keys and its branch's alike where the field itself sits in a parent's branch (#6116)", () => {
          const inParentThen = (p: RJSFSchema): RJSFSchema => ({
            type: 'object',
            properties: { s: { type: 'string', default: 'y' } },
            if: { properties: { s: { const: 'y' } } },
            then: { required: ['p'], properties: { p } },
          });
          const declared: RJSFSchema = { type: 'object', const: { k: 'a' }, properties: { k, ...adds.properties } };
          expect(fill(inParentThen(declared))).toStrictEqual({ s: 'y', p: { k: 'a' } });
          const branched: RJSFSchema = { ...field(otherwise), const: { k: 'a' } };
          expect(fill(inParentThen(branched))).toStrictEqual({ s: 'y', p: { k: 'a' } });
        });
        it("leaves out a key a parent's branch adds to a field declared outside it too", () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: {
              s: { type: 'string', default: 'y' },
              p: { type: 'object', const: { k: 'a' }, properties: { k } },
            },
            if: { properties: { s: { const: 'y' } } },
            then: { properties: { p: adds } },
          };
          expect(fill(schema)).toStrictEqual({ s: 'y', p: { k: 'a' } });
        });
        it.each(['anyOf', 'oneOf'] as const)(
          "leaves it out where an %s option of the field's declares it too",
          (xxxOf) => {
            const schema = ownConst((branch) => ({
              ...otherwise(branch),
              [xxxOf]: [{ properties: { other: { type: 'string', default: 'Q' } } }],
            }));
            expect(fill(schema)).toStrictEqual({ p: { k: 'a' } });
          },
        );
        it.each<[string, RJSFSchema]>([
          ['additionalProperties', { additionalProperties: { type: 'string' } }],
          ['patternProperties', { patternProperties: { '^o': { type: 'string' } } }],
        ])('leaves it out where the field reads it by its own %s too', (_name, reads) => {
          expect(fill(ownConst((branch) => ({ ...otherwise(branch), ...reads })))).toStrictEqual({ p: { k: 'a' } });
        });
        describe('decides from the values the object starts with (#6119)', () => {
          it("fills the null of a null field an allOf entry's unmerged branch declares where the data already differs", () => {
            const nullBranch: RJSFSchema = { properties: { n: { type: 'null' }, m: { type: 'null' } } };
            const inAllOf: Branched = (branch) => ({ allOf: [otherwise(branch)] });
            const schema = ownConst(inAllOf, nullBranch);
            expect(fill(schema, { allOf: 'skipDefaults' }, { p: { k: 'x' } })).toStrictEqual({
              p: { k: 'x', n: null, m: null },
            });
            expect(fill(schema, { allOf: 'skipDefaults' })).toStrictEqual({ p: { k: 'a' } });
          });
          it.each<[string, UiSchema]>([
            ['the root', { 'ui:initialValue': { p: { k: 'a' } } }],
            ['the field', { p: { 'ui:initialValue': { k: 'a' } } }],
          ])(
            "leaves it out under an ancestor's const beside a ui:initialValue on %s that equals it",
            (_name, uiSchema) => {
              const p = { k: 'a' };
              expect(twoPasses(ancestorConst(otherwise), uiSchema)).toStrictEqual([{ p }, { p }]);
            },
          );
          it.each<[string, UiSchema]>([
            ['the root', { 'ui:initialValue': { p: { k: 'a' } } }],
            ['the field', { p: { 'ui:initialValue': { k: 'a' } } }],
          ])(
            "leaves out a key only an option declares under an ancestor's const beside a ui:initialValue on %s that equals it, as a branch's",
            (_name, uiSchema) => {
              const optioned = (): RJSFSchema => ({
                oneOf: [{ properties: { other: { type: 'string', default: 'Q' } } }],
              });
              const p = { k: 'a' };
              expect(twoPasses(ancestorConst(optioned), uiSchema)).toStrictEqual([{ p }, { p }]);
            },
          );
          it("leaves it out of an array row under an ancestor's const beside a ui:initialValue on the root that equals it", () => {
            const rows = [{ k: 'a' }];
            const schema: RJSFSchema = {
              type: 'object',
              const: { arr: rows },
              properties: { arr: { type: 'array', items: field(otherwise) } },
            };
            expect(twoPasses(schema, { 'ui:initialValue': { arr: rows } })).toStrictEqual([
              { arr: rows },
              { arr: rows },
            ]);
          });
          it.each<[string, UiSchema]>([
            ['the root', { 'ui:initialValue': { arr: [{ k: 'a' }] } }],
            ['the tuple', { arr: { 'ui:initialValue': [{ k: 'a' }] } }],
          ])(
            "leaves it out of a tuple item under an ancestor's const beside a ui:initialValue on %s that equals it",
            (_name, uiSchema) => {
              const rows = [{ k: 'a' }];
              const schema: RJSFSchema = {
                type: 'object',
                const: { arr: rows },
                properties: { arr: { type: 'array', items: [field(otherwise)] } },
              };
              expect(twoPasses(schema, uiSchema)).toStrictEqual([{ arr: rows }, { arr: rows }]);
            },
          );
          it.each<[string, (row: RJSFSchema) => RJSFSchema['items']]>([
            ['a row', (row) => row],
            ['a tuple item', (row) => [row]],
          ])(
            "leaves a declared key out of %s under the array's own const beside its own ui:initialValue that equals it (#6116)",
            (_name, items) => {
              const row: RJSFSchema = {
                type: 'object',
                properties: { k, other: { type: 'string', default: 'O' } },
              };
              const rows = [{ k: 'a' }];
              const array: RJSFSchema = { type: 'array', const: rows, items: items(row) };
              const schema: RJSFSchema = { type: 'object', properties: { arr: array } };
              expect(twoPasses(schema, { arr: { 'ui:initialValue': rows } })).toStrictEqual([
                { arr: rows },
                { arr: rows },
              ]);
              expect(twoPasses(array, { 'ui:initialValue': rows })).toStrictEqual([rows, rows]);
              const differs = { arr: [{ k: 'b', other: 'O' }] };
              expect(twoPasses(schema, { arr: { 'ui:initialValue': [{ k: 'b' }] } })).toStrictEqual([differs, differs]);
            },
          );
          it.each<[string, Branched]>([
            ['an else', otherwise],
            ['no branch', unbranched],
          ])(
            "keeps an empty ui:initialValue in place of an ancestor's const on every pass, beside %s (#6133)",
            (_name, branched) => {
              expect(twoPasses(ancestorConst(branched), { p: { 'ui:initialValue': {} } })).toStrictEqual([
                { p: {} },
                { p: {} },
              ]);
            },
          );
          it.each<[string, RJSFSchema, UiSchema, GenericObjectType]>([
            ["an ancestor's", ancestorConst(unbranched), { p: { 'ui:initialValue': {} } }, { k: 'a' }],
            [
              'its own, a key no property declares included,',
              withConst({ properties: { k } }, { k: 'a', z: 1 }),
              { p: { 'ui:initialValue': { k: 'b' } } },
              { k: 'a', z: 1 },
            ],
          ])(
            'refills the field from %s const on a later pass whose data no longer holds it, beside its ui:initialValue (#6133)',
            (_name, schema, uiSchema, p) => {
              expect(
                getDefaultFormState(
                  { validator: testValidator },
                  { schema, uiSchema, formData: {}, initialDefaultsGenerated: true },
                ),
              ).toStrictEqual({ p });
            },
          );
          it("refills the field from an ancestor's const on a later pass whose data is a null its defaults replace, beside its ui:initialValue (#6133)", () => {
            const uiSchema: UiSchema = { p: { 'ui:initialValue': {} } };
            expect(
              getDefaultFormState(
                {
                  validator: testValidator,
                  defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
                },
                {
                  schema: ancestorConst(unbranched),
                  uiSchema,
                  formData: { p: null },
                  initialDefaultsGenerated: true,
                },
              ),
            ).toStrictEqual({ p: { k: 'a' } });
          });
          it('leaves a key no property declares out on every pass while the field holds data, beside a ui:initialValue and a default equal to the const (#6133)', () => {
            expect(
              twoPasses(withConst({ properties: { k }, default: { k: 'a', z: 1 } }, { k: 'a', z: 1 }), {
                p: { 'ui:initialValue': { k: 'b' } },
              }),
            ).toStrictEqual([{ p: { k: 'b' } }, { p: { k: 'b' } }]);
          });
          it("keeps a tuple's ui:initialValue in place of an ancestor's const on every pass (#6133)", () => {
            const schema: RJSFSchema = {
              type: 'object',
              const: { t: [{ k: 'a' }] },
              properties: { t: { type: 'array', items: [{ type: 'object', properties: { k } }] } },
            };
            expect(twoPasses(schema, { t: { 'ui:initialValue': [{}] } })).toStrictEqual([{ t: [{}] }, { t: [{}] }]);
          });
          const row: RJSFSchema = { type: 'object', properties: { k } };
          it.each<[string, RJSFSchema, UiSchema, unknown]>([
            [
              "its own object const's key below its top level",
              {
                type: 'object',
                properties: { p: { type: 'object', properties: { n: row }, const: { n: { k: 'a' } } } },
              },
              { p: { 'ui:initialValue': { n: {} } } },
              { p: { n: {} } },
            ],
            [
              'its own array const on a tuple',
              { type: 'object', properties: { t: { type: 'array', items: [row], const: [{ k: 'a' }] } } },
              { t: { 'ui:initialValue': [{}] } },
              { t: [{}] },
            ],
            [
              "an ancestor's array const",
              { type: 'array', items: [row], const: [{ k: 'a' }] },
              { items: [{ 'ui:initialValue': {} }] },
              [{}],
            ],
          ])('keeps a ui:initialValue in place of %s on every pass (#6133)', (_name, schema, uiSchema, value) => {
            expect(twoPasses(schema, uiSchema)).toStrictEqual([value, value]);
          });
          it("fills no key from an ancestor's default the field's own const wins over on a later pass, beside its ui:initialValue (#6133)", () => {
            const n: RJSFSchema = { type: 'object', properties: { x: { type: 'number' } } };
            const schema: RJSFSchema = {
              type: 'object',
              default: { p: { k: 'a', n: { x: 1 } } },
              properties: {
                p: { type: 'object', required: ['n'], properties: { k, n }, const: { k: 'a', n: { x: 2 } } },
              },
            };
            const p = { k: 'a', n: {} };
            expect(twoPasses(schema, { p: { 'ui:initialValue': { k: 'a' } } })).toStrictEqual([{ p }, { p }]);
          });
          it('keeps it as undefined where the data holds it so, as any key', () => {
            expect(fill(ownConst(otherwise), undefined, { p: { k: 'a', other: undefined } })).toStrictEqual({
              p: { k: 'a', other: undefined },
            });
          });
          it("fills it where the data holds a key the field declares that the const doesn't name", () => {
            const schema = withConst({ properties: { k, z: { type: 'string' } } }, { k: 'a' });
            expect(fill(schema, undefined, { p: { k: 'a', z: 'q' } })).toStrictEqual({
              p: { k: 'a', z: 'q', other: 'O' },
            });
          });
          it.each<[DefaultFormStateBehavior['constAsDefaults'], GenericObjectType]>([
            ['always', { k: 'a' }],
            ['skipOneOf', { k: 'a', x: 'q', other: 'O' }],
          ])(
            'reads an extra key the data holds as constAsDefaults: %s leaves it beside the const',
            (constAsDefaults, p) => {
              const schema = withConst({ properties: { k }, additionalProperties: { type: 'string' } }, { k: 'a' });
              expect(fill(schema, { constAsDefaults }, { p: { k: 'a', x: 'q' } })).toStrictEqual({ p });
            },
          );
          it.each<[DefaultFormStateBehavior['constAsDefaults'], GenericObjectType]>([
            ['always', { k: 'a', xu: 1 }],
            ['skipOneOf', { k: 'a', xv: 3, xu: 1, other: 'O' }],
          ])(
            'reads an extra key outside the const on an object taking extra keys by pattern, constAsDefaults: %s',
            (constAsDefaults, p) => {
              const schema = withConst(
                { properties: { k }, patternProperties: { '^x': { type: 'number' } } },
                { k: 'a', xu: 1 },
              );
              expect(fill(schema, { constAsDefaults }, { p: { k: 'a', xv: 3 } })).toStrictEqual({ p });
            },
          );
          it.each<[string, RJSFSchema, UiSchema, GenericObjectType]>([
            [
              "ui:definitions by the key's $ref",
              {
                definitions: { K: { type: 'string' } },
                properties: {
                  p: { ...field(otherwise), properties: { k: { $ref: '#/definitions/K' } }, const: { k: 'a' } },
                },
              },
              { 'ui:definitions': { '#/definitions/K': { 'ui:initialValue': 'x' } } },
              { k: 'x', other: 'O' },
            ],
            [
              'a nested key',
              {
                properties: {
                  p: {
                    ...field(otherwise),
                    properties: { k: { type: 'object', properties: { y: { type: 'number' } } } },
                    const: { k: { y: 1 } },
                  },
                },
              },
              { p: { k: { y: { 'ui:initialValue': 5 } } } },
              { k: { y: 5 }, other: 'O' },
            ],
            [
              'the extra keys of an open object',
              {
                properties: {
                  p: { ...field(otherwise), additionalProperties: { type: 'number' }, const: { k: 'a', z: 1 } },
                },
              },
              { p: { additionalProperties: { 'ui:initialValue': 5 } } },
              { k: 'a', z: 5, other: 'O' },
            ],
          ])(
            'fills it on every pass where a ui:initialValue from %s starts a key the const names at another value',
            (_name, rest, uiSchema, p) => {
              const schema: RJSFSchema = { type: 'object', required: ['p'], ...rest };
              expect(twoPasses(schema, uiSchema)).toStrictEqual([{ p }, { p }]);
            },
          );
          it.each<[string, RJSFSchema, Exclude<RJSFSchema['const'], undefined>, RJSFSchema?]>([
            [
              'a default nested below it',
              { type: 'object', properties: { y: { type: 'number', default: 1 } } },
              { y: 1 },
            ],
            ['a default in an anyOf option', { anyOf: [{ type: 'number', default: 1 }] }, 1],
            ['a const in its allOf', { type: 'number', allOf: [{ const: 1 }] }, 1],
            ['the false a required boolean starts at', { type: 'boolean' }, false, { required: ['k', 'z'] }],
          ])(
            "leaves it out on every pass where the object's ui:initialValue leaves out a key the const names that its property starts at the const's value through %s",
            (_name, z, zConst, extra) => {
              const schema = withConst({ properties: { k, z }, ...extra }, { k: 'a', z: zConst });
              const p = { k: 'a', z: zConst };
              expect(twoPasses(schema, { p: { 'ui:initialValue': { k: 'a' } } })).toStrictEqual([{ p }, { p }]);
            },
          );
          it.each(['anyOf', 'oneOf'] as const)(
            "fills a key only an %s option declares where the data already differs from the const, under the field's own const and an ancestor's",
            (xxxOf) => {
              const optioned = (): RJSFSchema => ({
                [xxxOf]: [{ properties: { other: { type: 'string', default: 'Q' } } }],
              });
              const differs = { p: { k: 'x' } };
              expect(fill(ownConst(optioned), undefined, differs)).toStrictEqual({ p: { k: 'x', other: 'Q' } });
              expect(fill(ancestorConst(optioned), undefined, differs)).toStrictEqual({ p: { k: 'x', other: 'Q' } });
              expect(fill(ownConst(optioned))).toStrictEqual({ p: { k: 'a' } });
              expect(fill(ancestorConst(optioned))).toStrictEqual({ p: { k: 'a' } });
            },
          );
          it.each(
            (['anyOf', 'oneOf'] as const).flatMap((xxxOf) =>
              [
                ['an else', otherwise],
                ['a dependencies entry', (branch: RJSFSchema): RJSFSchema => ({ dependencies: { k: branch } })],
              ].map(([name, branched]) => [xxxOf, name, branched] as [string, string, Branched]),
            ),
          )(
            "leaves out both a key only an %s option declares and one only %s declares, so neither counts as the other's difference",
            (xxxOf, _name, branched) => {
              const both = (branch: RJSFSchema): RJSFSchema => ({
                ...branched(branch),
                [xxxOf]: [{ properties: { q: { type: 'string', default: 'Q' } } }],
              });
              expect(fill(ownConst(both))).toStrictEqual({ p: { k: 'a' } });
              expect(fill(ownConst(both), undefined, { p: { k: 'a' } })).toStrictEqual({ p: { k: 'a' } });
              expect(fill(ancestorConst(both))).toStrictEqual({ p: { k: 'a' } });
              const row: RJSFSchema = { ...field(both), const: { k: 'a' } };
              expect(fill({ type: 'array', minItems: 1, items: row })).toStrictEqual([{ k: 'a' }]);
              expect(fill(ownConst(both), undefined, { p: { k: 'x' } })).toStrictEqual({
                p: { k: 'x', other: 'O', q: 'Q' },
              });
            },
          );
          it.each(['anyOf', 'oneOf'] as const)(
            "leaves out a key only an %s option of the object's parent declares, unless the data already differs",
            (xxxOf) => {
              const schema: RJSFSchema = {
                type: 'object',
                required: ['p'],
                properties: { p: { type: 'object', const: { k: 'a' }, properties: { k } } },
                [xxxOf]: [{ properties: { p: { properties: { other: { type: 'string', default: 'Q' } } } } }],
              };
              expect(fill(schema)).toStrictEqual({ p: { k: 'a' } });
              expect(fill(schema, undefined, { p: { k: 'x' } })).toStrictEqual({ p: { k: 'x', other: 'Q' } });
            },
          );
          it.each([
            ['an else', otherwise],
            ['an anyOf option', (branch: RJSFSchema): RJSFSchema => ({ anyOf: [branch] })],
          ] as [string, Branched][])(
            "leaves out a key only %s declares where the data holds a null field the const doesn't name as undefined, which takes no null fill, and fills it where the data holds the null (#6116)",
            (_name, branched) => {
              const schema: RJSFSchema = {
                type: 'object',
                required: ['p'],
                properties: {
                  p: { type: 'object', const: { k: 'a' }, properties: { k, n: { type: 'null' } }, ...branched(adds) },
                },
              };
              expect(fill(schema, undefined, { p: { k: 'a', n: undefined } })).toStrictEqual({
                p: { k: 'a', n: undefined },
              });
              expect(fill(schema, undefined, { p: { k: 'a', n: null } })).toStrictEqual({
                p: { k: 'a', n: null, other: 'O' },
              });
            },
          );
          it("fills it where the object's ui:initialValue leaves an array item short of a key the const names", () => {
            const schema = withConst(
              {
                properties: {
                  k,
                  z: { type: 'array', items: { type: 'object', properties: { x: { type: 'number' } } } },
                },
              },
              { k: 'a', z: [{ x: 1 }] },
            );
            const p = { k: 'a', z: [{}], other: 'O' };
            expect(twoPasses(schema, { p: { 'ui:initialValue': { k: 'a', z: [{}] } } })).toStrictEqual([{ p }, { p }]);
          });
          it("leaves it out of a property of an object offering options under an ancestor's const beside a ui:initialValue on that object", () => {
            const schema: RJSFSchema = {
              type: 'object',
              const: { o: { kind: 'y', p: { k: 'a' } } },
              properties: {
                o: {
                  type: 'object',
                  properties: { p: field(otherwise) },
                  oneOf: [{ properties: { kind: { const: 'x' } } }, { properties: { kind: { const: 'y' } } }],
                },
              },
            };
            const o = { p: { k: 'a' }, kind: 'y' };
            expect(twoPasses(schema, { o: { 'ui:initialValue': { kind: 'y', p: { k: 'a' } } } })).toStrictEqual([
              { o },
              { o },
            ]);
          });
          it('leaves an optional object behind the optional data controls where only its own const and a branch would fill it', () => {
            const uiSchema: UiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] } };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                p: {
                  ...field((branch) => ({ if: { properties: { k: { const: 'a' } } }, then: branch })),
                  const: { k: 'a' },
                },
              },
            };
            expect(getDefaultFormState({ validator: testValidator }, { schema, uiSchema })).toStrictEqual({});
          });
        });
      });
      it('gives a declared key and an extra key the const alike', () => {
        const mixed: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'number', default: 5 } },
          additionalProperties: { type: 'number', default: 6 },
          const: { a: 1, b: 2 },
        };
        expect(fill(mixed)).toStrictEqual({ a: 1, b: 2 });
      });
      it("keeps the extra keys a nested object's data holds under an ancestor's const, but not its default's, under constAsDefaults: 'always' (#6116)", () => {
        const always: DefaultFormStateBehavior = { constAsDefaults: 'always' };
        const open: RJSFSchema = { type: 'object', additionalProperties: { type: 'number' } };
        const nested: RJSFSchema = { type: 'object', const: { k: { x: 1 } }, properties: { k: open } };
        for (const initialDefaultsGenerated of [false, true]) {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: always },
              { schema: nested, formData: { k: { x: 1, y: 2 } }, initialDefaultsGenerated },
            ),
          ).toStrictEqual({ k: { x: 1, y: 2 } });
        }
        const withDefault: RJSFSchema = { ...nested, properties: { k: { ...open, default: { y: 5 } } } };
        expect(fill(withDefault, always)).toStrictEqual({ k: { x: 1 } });
        // The object's own `const` still drops them
        expect(
          fill({ type: 'object', properties: { k: { ...open, const: { x: 1 } } } }, always, {
            k: { x: 1, y: 2 },
          }),
        ).toStrictEqual({ k: { x: 1 } });
      });
      it("leaves out a key of an ancestor's const that the user removed where a nested object's allOf takes extra keys", () => {
        const schema: RJSFSchema = {
          type: 'object',
          const: { k: { x: 1 } },
          properties: { k: { type: 'object', allOf: [{ additionalProperties: { type: 'number' } }] } },
        };
        expect(fill(schema)).toStrictEqual({ k: { x: 1 } });
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { k: { y: 2 } }, initialDefaultsGenerated: true },
          ),
        ).toStrictEqual({ k: { y: 2 } });
      });
      it("keeps the order of keys the defaults have where an ancestor's const meets a nested default", () => {
        const schema: RJSFSchema = {
          type: 'object',
          const: { k: { x: 1, n: { a: 1 } } },
          properties: {
            k: { type: 'object', additionalProperties: true, default: { y: 5, n: { b: 2, a: 3 }, x: 4 } },
          },
        };
        const filled = fill(schema);
        expect(filled).toStrictEqual({ k: { x: 1, n: { a: 1, b: 2 }, y: 5 } });
        expect(isObject(filled) && isObject(filled.k) && Object.keys(filled.k)).toStrictEqual(['x', 'n', 'y']);
      });
      it.each<[string, RJSFSchema]>([
        [
          "an ancestor's const",
          {
            type: 'object',
            const: { p: { a: 1, b: 2 } },
            properties: {
              p: {
                type: 'object',
                properties: { a: { type: 'number' }, b: { type: 'number', default: 7 } },
              },
            },
          },
        ],
        [
          "the object's own const",
          {
            type: 'object',
            properties: {
              p: {
                type: 'object',
                const: { a: 1, b: 2 },
                properties: { a: { type: 'number' }, b: { type: 'number', default: 7 } },
              },
            },
          },
        ],
      ])(
        'gives a key beneath a ui:initialValue, which stands in the place of %s, its own default on every pass',
        (_name, schema) => {
          const uiSchema: UiSchema = { p: { 'ui:initialValue': { a: 5 } } };
          const pass = (formData: unknown, initialDefaultsGenerated: boolean) =>
            getDefaultFormState({ validator: testValidator }, { schema, formData, uiSchema, initialDefaultsGenerated });
          expect(pass(undefined, false)).toStrictEqual({ p: { a: 5, b: 7 } });
          expect(pass({ p: { a: 5 } }, true)).toStrictEqual({ p: { a: 5, b: 7 } });
        },
      );
      it("gives the shown option and the field beneath a ui:initialValue their own default over an ancestor's const once the defaults were generated", () => {
        const uiSchema: UiSchema = { f: { 'ui:initialValue': { a: 1 } } };
        const pass = (f: RJSFSchema, formData: unknown, initialDefaultsGenerated: boolean) =>
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: { type: 'object', const: { f: { a: 1, b: 9 } }, properties: { f } },
              formData,
              uiSchema,
              initialDefaultsGenerated,
            },
          );
        const optionDefault: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'number' } },
          oneOf: [{ default: { b: 2 }, properties: { b: { type: 'number' } } }],
        };
        const fieldDefault: RJSFSchema = {
          type: 'object',
          default: { b: 2 },
          properties: { a: { type: 'number' }, b: { type: 'number' } },
        };
        expect(pass(optionDefault, { f: { a: 1 } }, true)).toStrictEqual({ f: { a: 1, b: 2 } });
        expect(pass(fieldDefault, undefined, false)).toStrictEqual({ f: { a: 1 } });
        expect(pass(fieldDefault, { f: { a: 1 } }, true)).toStrictEqual({ f: { a: 1, b: 2 } });
      });
      it("gives a tuple the items of an ancestor's const over its own item defaults, as its own const does", () => {
        const tuple: RJSFSchema = { type: 'array', items: [{ type: 'number' }, { type: 'number', default: 5 }] };
        expect(fill({ type: 'object', const: { t: [1] }, properties: { t: tuple } })).toStrictEqual({ t: [1] });
        expect(fill({ type: 'object', properties: { t: { ...tuple, const: [1] } } })).toStrictEqual({ t: [1] });
        expect(fill({ type: 'object', default: { t: [1] }, properties: { t: tuple } })).toStrictEqual({ t: [1, 5] });
      });
      it("selects the option an ancestor's const matches, and seeds none of the keys only that option declares", () => {
        const kinds: RJSFSchema = {
          type: 'object',
          oneOf: [
            { properties: { kind: { const: 'x' }, p: { type: 'number', default: 1 } } },
            { properties: { kind: { const: 'y' }, q: { type: 'number', default: 2 } } },
          ],
        };
        // The mock validator can't tell the options apart, so it answers each check as the real ones do
        testValidator.setReturnValues({ isValid: asRealValidator });
        try {
          expect(fill({ type: 'object', const: { o: { kind: 'y' } }, properties: { o: kinds } })).toStrictEqual({
            o: { kind: 'y' },
          });
          expect(fill({ type: 'object', default: { o: { kind: 'y' } }, properties: { o: kinds } })).toStrictEqual({
            o: { kind: 'y', q: 2 },
          });
        } finally {
          testValidator.reset?.();
        }
      });
      describe.each(['oneOf', 'anyOf'] as const)(
        "selects the %s option an ancestor's default matches (#5944)",
        (key) => {
          const objects: RJSFSchema = {
            [key]: [
              { title: 'A', type: 'object', properties: { a: { type: 'string', default: 'A' } } },
              {
                title: 'B',
                type: 'object',
                properties: { b: { type: 'string', default: 'B' }, c: { type: 'string' } },
              },
            ],
          };
          const tagged: RJSFSchema = {
            [key]: [
              { type: 'object', properties: { kind: { const: 'x' } } },
              { type: 'object', properties: { kind: { const: 'y' }, n: { type: 'string' } } },
            ],
          };
          const scalars: RJSFSchema = { [key]: [{ type: 'number', default: 1 }, { type: 'string' }] };
          beforeEach(() => {
            testValidator.setReturnValues({ isValid: asRealValidator });
          });
          afterEach(() => {
            testValidator.reset?.();
          });

          it.each<[string, RJSFSchema, unknown, unknown]>([
            ['object options', objects, { c: 'q' }, { b: 'B', c: 'q' }],
            ['options told apart by a const', tagged, { kind: 'y' }, { kind: 'y' }],
            ['scalar options', scalars, 'q', 'q'],
          ])('of %s, as its own default does', (_, o, value, expected) => {
            const own: RJSFSchema = {
              type: 'object',
              properties: { o: { ...o, default: value as RJSFSchema['default'] } },
            };
            const parent = { type: 'object', default: { o: value }, properties: { o } } as RJSFSchema;
            const grandparent = {
              type: 'object',
              default: { p: { o: value } },
              properties: { p: { type: 'object', properties: { o } } },
            } as RJSFSchema;

            expect(fill(own)).toStrictEqual({ o: expected });
            expect(fill(parent)).toStrictEqual({ o: expected });
            expect(fill(grandparent)).toStrictEqual({ p: { o: expected } });
            expect(fill(parent, undefined, fill(parent))).toStrictEqual({ o: expected });
          });

          it('unless the field has a default of its own, which picks its option', () => {
            expect(
              fill({
                type: 'object',
                default: { o: { c: 'q' } },
                properties: { o: { ...objects, default: { a: 'z' } } },
              }),
            ).toStrictEqual({ o: { a: 'A' } });
          });

          it('unless the field has a default spelled out as undefined, which the inherited one gives way to', () => {
            expect(
              fill({
                type: 'object',
                default: { o: { c: 'q' } },
                properties: { o: { ...objects, default: undefined } },
              }),
            ).toStrictEqual({ o: { a: 'A' } });
          });

          it("unless the field's type can't hold the value", () => {
            const o: RJSFSchema = {
              type: 'object',
              [key]: [{ properties: { a: { type: 'string', default: 'A' } } }, { type: 'number' }],
            };
            expect(fill({ type: 'object', default: { o: 1 }, properties: { o } })).toStrictEqual({ o: { a: 'A' } });
          });

          it.each<[string, RJSFSchema]>([
            ['an allOf entry gives it', { allOf: [{ type: 'object' }] }],
            ['a definition an allOf entry refers to gives it', { allOf: [{ $ref: '#/definitions/base' }] }],
            ['a nested allOf entry gives it', { allOf: [{ allOf: [{ type: 'object' }] }] }],
            ["an allOf entry's then gives it", { allOf: [{ if: {}, then: { type: 'object' } }] }],
          ])("unless the field's type can't hold the value, where %s", (_, typed) => {
            const o: RJSFSchema = {
              ...typed,
              [key]: [{ properties: { a: { type: 'string', default: 'A' } } }, { type: 'number' }],
            };
            const definitions: RJSFSchema['definitions'] = { base: { type: 'object' } };
            expect(fill({ type: 'object', definitions, default: { o: 1 }, properties: { o } })).toStrictEqual({
              o: { a: 'A' },
            });
          });

          it('where an allOf entry gives the field a type that holds the value', () => {
            const o: RJSFSchema = { ...scalars, allOf: [{ type: ['number', 'string'] }] };
            expect(fill({ type: 'object', default: { o: 'q' }, properties: { o } })).toStrictEqual({ o: 'q' });
          });

          it("as it selects the one the field's own const matches", () => {
            expect(
              fill({ type: 'object', properties: { o: { ...tagged, type: 'object', const: { kind: 'y' } } } }),
            ).toStrictEqual({ o: { kind: 'y' } });
          });

          it.each<[string, RJSFSchema['default']]>([
            ['an empty object', {}],
            ["another option's value", { kind: 'x' }],
            ['spelled out as undefined', undefined],
          ])("as it selects the one the field's own const matches, over a default of its own that is %s", (_, own) => {
            const o: RJSFSchema = { ...tagged, type: 'object', const: { kind: 'y' }, default: own };
            expect(fill({ type: 'object', properties: { o } })).toStrictEqual({ o: { kind: 'y' } });
          });

          it.each<[string, RJSFSchema, RJSFSchema]>([
            ["an ancestor's default", { default: { o: { b: 1 } } }, {}],
            ["an ancestor's const", { const: { o: { b: 1 } } }, {}],
            ["the field's own const", {}, { const: { b: 1 } }],
          ])(
            'unless a ui:initialValue takes the place of %s, which picks the option that holds it',
            (_, root, field) => {
              const o: RJSFSchema = {
                ...field,
                type: 'object',
                [key]: ['a', 'b'].map((name) => ({ properties: { [name]: { type: 'number' } }, required: [name] })),
              };
              const start = (initialValue: unknown) =>
                getDefaultFormState(
                  { validator: testValidator },
                  {
                    schema: { ...root, type: 'object', properties: { o } },
                    uiSchema: { o: { 'ui:initialValue': initialValue } },
                  },
                );

              expect(start({ a: 5 })).toStrictEqual({ o: { a: 5 } });
              expect(start({ b: 5 })).toStrictEqual({ o: { b: 5 } });
            },
          );
        },
      );
      it("hands none of an ancestor's const to the children of a field whose type can't hold the value it gives", () => {
        const schema: RJSFSchema = {
          type: 'object',
          const: { p: ['a'] },
          properties: { p: { type: 'object', properties: { '0': { type: 'string', default: 'z' } } } },
        };
        expect(fill(schema)).toStrictEqual({ p: { '0': 'z' } });
      });
      it("still takes the defaults beneath where constAsDefaults is 'never'", () => {
        const never: DefaultFormStateBehavior = { constAsDefaults: 'never' };
        expect(fill(declaredDefault, never)).toStrictEqual({ a: 2 });
        expect(fill(extraDefault, never)).toStrictEqual({});
        expect(fill(grandchildDefault, never)).toStrictEqual({ p: { a: 2 } });
      });
      it('keeps the form data over the const', () => {
        expect(fill(declaredDefault, {}, { a: 3 })).toStrictEqual({ a: 3 });
        expect(fill(extraDefault, {}, { x: 3 })).toStrictEqual({ x: 3 });
        expect(fill(grandchildDefault, {}, { p: { a: 3 } })).toStrictEqual({ p: { a: 3 } });
      });
      it("gives an extra key the const's value past emptyObjectFields: 'skipDefaults', which skips its own empty default", () => {
        const skipDefaults: DefaultFormStateBehavior = { emptyObjectFields: 'skipDefaults' };
        const withConst: RJSFSchema = {
          type: 'object',
          additionalProperties: { type: 'object', default: {} },
          const: { k: { x: 1 } },
        };
        const withDefault: RJSFSchema = { ...withConst, const: undefined, default: { k: { x: 1 } } };
        expect(fill(withConst, skipDefaults)).toStrictEqual({ k: { x: 1 } });
        expect(fill(withDefault, skipDefaults)).toStrictEqual({});
      });
      it.each([false, true])(
        'fills a partial nested value under a const key whether or not the key is declared, initialDefaultsGenerated %s',
        (initialDefaultsGenerated) => {
          const undeclared: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', const: { a: { b: 1, c: 2 } } } },
          };
          const declared: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', properties: { a: { type: 'object' } }, const: { a: { b: 1, c: 2 } } } },
          };
          for (const schema of [undeclared, declared]) {
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { x: { a: { b: 1 } } }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ x: { a: { b: 1, c: 2 } } });
          }
        },
      );
    });
    describe('the extra keys of an object const or default, seeded through the schema that describes each (#5819)', () => {
      const fill = (schema: RJSFSchema, formData?: unknown, behavior?: DefaultFormStateBehavior, generated = false) =>
        getDefaultFormState(
          { validator: testValidator, defaultFormStateBehavior: behavior },
          { schema, formData, initialDefaultsGenerated: generated },
        );
      const patterned: RJSFSchema = { type: 'object', patternProperties: { '^x': { type: 'number' } } };
      const unevaluated: RJSFSchema = { type: 'object', unevaluatedProperties: { type: 'number' } };
      describe.each([
        ['forbids', {}],
        ['allows', { additionalPropertiesWhenAbsent: 'allow' as const }],
      ])('where the context %s extra keys', (_name, absent) => {
        const fillIn = (schema: RJSFSchema, formData?: unknown, generated = false) =>
          getDefaultFormState(
            { validator: testValidator, ...absent },
            { schema, formData, initialDefaultsGenerated: generated },
          );
        it('seeds the keys of a const or default where only patternProperties or unevaluatedProperties take extra keys', () => {
          expect(fillIn({ ...patterned, const: { x1: 1 } })).toStrictEqual({ x1: 1 });
          expect(fillIn({ ...patterned, default: { x1: 1 } })).toStrictEqual({ x1: 1 });
          expect(fillIn({ ...unevaluated, const: { a: 1 } })).toStrictEqual({ a: 1 });
          expect(fillIn({ ...unevaluated, default: { a: 1 } })).toStrictEqual({ a: 1 });
        });
        it('seeds no key of a default once the defaults were generated, nor beside the extra keys the data holds, as additionalProperties seeds none', () => {
          const additional: RJSFSchema = { type: 'object', additionalProperties: { type: 'number' } };
          for (const open of [additional, patterned, unevaluated]) {
            const schema: RJSFSchema = { ...open, default: { x1: 1 } };
            expect(fillIn(schema, {}, true)).toStrictEqual({});
            const nested: RJSFSchema = { type: 'object', properties: { o: schema } };
            expect(fillIn(nested, { o: { x2: 5 } })).toStrictEqual({ o: { x2: 5 } });
            expect(fillIn(nested, { o: {} })).toStrictEqual({ o: { x1: 1 } });
          }
        });
      });
      it('folds a key a pattern matches through that pattern, even beside additionalProperties', () => {
        const patternDefault: RJSFSchema = {
          type: 'object',
          patternProperties: { '^x': { type: 'number', default: 7 } },
        };
        const besideAdditional: RJSFSchema = {
          ...patternDefault,
          additionalProperties: { type: 'number', default: 6 },
        };
        expect(fill({ ...patternDefault, default: { x1: 1 } })).toStrictEqual({ x1: 7 });
        expect(
          fill({ ...patternDefault, default: { x1: 1 } }, undefined, { nestedDefaultsPrecedence: 'ancestorWins' }),
        ).toStrictEqual({ x1: 1 });
        expect(fill({ ...besideAdditional, default: { x1: 1, y: 2 } })).toStrictEqual({ x1: 7, y: 6 });
        // The `const` wins over the pattern's `default` as over any other
        expect(fill({ ...besideAdditional, const: { x1: 1 } })).toStrictEqual({ x1: 1 });
      });
      it('folds a key no pattern matches through unevaluatedProperties, and seeds none the object rejects', () => {
        const unevaluatedDefault: RJSFSchema = {
          type: 'object',
          unevaluatedProperties: { type: 'number', default: 4 },
          default: { a: 1 },
        };
        const closedBeside: RJSFSchema = {
          ...patterned,
          additionalProperties: false,
          default: { x1: 1, y: 2 },
        };
        expect(fill(unevaluatedDefault)).toStrictEqual({ a: 4 });
        expect(fill({ ...unevaluatedDefault, unevaluatedProperties: true })).toStrictEqual({ a: 1 });
        expect(fill(closedBeside)).toStrictEqual({ x1: 1 });
      });
      it("folds no key a member's pattern matches through the unevaluatedProperties beside it, which doesn't apply to it", () => {
        const member: RJSFSchema = {
          patternProperties: { '^x': { type: 'object', properties: { p: { default: 'p' } } } },
        };
        const unevaluated: RJSFSchema = { type: 'object', properties: { u: { default: 'u' } } };
        for (const schema of [
          { type: 'object', unevaluatedProperties: unevaluated, allOf: [member], default: { x1: {}, y: {} } },
          { type: 'object', unevaluatedProperties: unevaluated, oneOf: [member], default: { x1: {}, y: {} } },
        ] satisfies RJSFSchema[]) {
          expect(fill(schema)).toStrictEqual({ x1: { p: 'p' }, y: { u: 'u' } });
        }
        const closed: RJSFSchema = {
          type: 'object',
          unevaluatedProperties: false,
          allOf: [{ patternProperties: { '^x': { type: 'number' } } }],
        };
        expect(fill({ ...closed, const: { x1: 1 } })).toStrictEqual({ x1: 1 });
        expect(fill({ ...closed, default: { x1: 1, y: 2 } }, undefined, { allOf: 'populateDefaults' })).toStrictEqual({
          x1: 1,
        });
      });
      it("folds a key one chain's pattern matches through the additionalProperties of another chain as well", () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^x': { type: 'object', properties: { z: { default: 9 } } } },
          oneOf: [{ additionalProperties: { type: 'object', properties: { w: { default: 8 } } } }],
          default: { x1: {}, y: {} },
        };
        expect(fill(schema)).toStrictEqual({ x1: { z: 9, w: 8 }, y: { w: 8 } });
        // As the key the data holds is folded
        expect(fill(schema, { x1: {} })).toStrictEqual({ x1: { z: 9, w: 8 }, y: { w: 8 } });
        // A `false` in any chain rejects the key
        expect(fill({ ...schema, oneOf: [{ additionalProperties: false }] })).toStrictEqual({});
        expect(
          fill({
            type: 'object',
            patternProperties: { '^x': false },
            additionalProperties: { default: 3 },
            default: { x1: 1, y: 2 },
          }),
        ).toStrictEqual({ y: 3 });
      });
      it("seeds a default's key no pattern matches only where the context allows it, as omitExtraData keeps it, unless the const names it", () => {
        const schema: RJSFSchema = { ...patterned, default: { x1: 1, y: 2 } };
        expect(fill(schema)).toStrictEqual({ x1: 1 });
        expect(
          getDefaultFormState(
            { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' },
            { schema, initialDefaultsGenerated: false },
          ),
        ).toStrictEqual({ x1: 1, y: 2 });
        expect(fill({ type: 'object', properties: { o: schema } })).toStrictEqual({ o: { x1: 1 } });
        expect(fill({ ...patterned, const: { x1: 1, y: 2 } })).toStrictEqual({ x1: 1, y: 2 });
      });
    });
    describe('an object const naming keys no property declares', () => {
      const constProperty: RJSFSchema = { type: 'object', const: { a: 2 } };
      const withParentDefault: RJSFSchema = {
        type: 'object',
        default: { x: { a: 2 } },
        properties: { x: constProperty },
      };
      const withoutParentDefault: RJSFSchema = { type: 'object', properties: { x: constProperty } };
      const bare: RJSFSchema = { type: 'object', const: { a: 1 } };
      describe.each([
        ['forbids', {}],
        ['allows', { additionalPropertiesWhenAbsent: 'allow' as const }],
      ])('where the context %s extra keys', (_, absent) => {
        const utils = (schema: RJSFSchema, defaultFormStateBehavior?: DefaultFormStateBehavior) =>
          createSchemaUtils({ validator: testValidator, defaultFormStateBehavior, ...absent }, schema);
        it('defaults a property to its const, beside a parent default and without one', () => {
          expect(utils(withParentDefault).getDefaultFormState(withParentDefault)).toStrictEqual({ x: { a: 2 } });
          expect(utils(withoutParentDefault).getDefaultFormState(withoutParentDefault)).toStrictEqual({ x: { a: 2 } });
        });
        it('defaults a bare object const to its value', () => {
          expect(utils(bare).getDefaultFormState(bare)).toStrictEqual({ a: 1 });
          expect(utils(bare, { constAsDefaults: 'skipOneOf' }).getDefaultFormState(bare)).toStrictEqual({ a: 1 });
          const prototypeNamed: RJSFSchema = { type: 'object', const: { toString: 1 } };
          expect(utils(prototypeNamed).getDefaultFormState(prototypeNamed, {})).toStrictEqual({ toString: 1 });
        });
        it('fills the const into empty object data, and keeps the keys the data holds', () => {
          expect(utils(withoutParentDefault).getDefaultFormState(withoutParentDefault, { x: {} })).toStrictEqual({
            x: { a: 2 },
          });
          expect(utils(bare).getDefaultFormState(bare, { a: 3 })).toStrictEqual({ a: 3 });
        });
        it('keeps a nested object of the const whole', () => {
          const nested: RJSFSchema = { type: 'object', const: { a: { b: 1 } } };
          expect(utils(nested).getDefaultFormState(nested)).toStrictEqual({ a: { b: 1 } });
        });
        it('fills the keys no property declares beside the ones its properties compute', () => {
          const declared: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'number' } },
            const: { a: 1, b: 2 },
          };
          expect(utils(declared).getDefaultFormState(declared)).toStrictEqual({ a: 1, b: 2 });
        });
        it('takes the const over the defaults its properties and additionalProperties give a key (#5819)', () => {
          const ownDefaults: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'number', default: 5 } },
            additionalProperties: { type: 'number', default: 6 },
            const: { a: 1, b: 2 },
          };
          expect(utils(ownDefaults).getDefaultFormState(ownDefaults)).toStrictEqual({ a: 1, b: 2 });
        });
        it('leaves the extra keys the data holds once the defaults were generated, as for a default', () => {
          const extra: RJSFSchema = { type: 'object', additionalProperties: { type: 'number' }, const: { b: 2 } };
          expect(utils(extra).getDefaultFormState(extra, {}, false, true)).toStrictEqual({});
          expect(utils(extra).getDefaultFormState(extra, { c: 2 }, false, true)).toStrictEqual({ c: 2 });
          // On the first pass the defaults are computed without the data and merged beneath it, as for a `default`
          expect(utils(extra).getDefaultFormState(extra, { c: 2 })).toStrictEqual({ c: 2, b: 2 });
          const withDefault: RJSFSchema = { ...extra, const: undefined, default: { b: 2 } };
          expect(utils(withDefault).getDefaultFormState(withDefault, { c: 2 })).toStrictEqual({ c: 2, b: 2 });
        });
        it('seeds the keys of a nested open object const beside the extra keys the data holds on the first pass', () => {
          const nested: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', additionalProperties: { type: 'number' }, const: { b: 2 } } },
          };
          expect(utils(nested).getDefaultFormState(nested, { x: { c: 3 } })).toStrictEqual({ x: { c: 3, b: 2 } });
          expect(utils(nested).getDefaultFormState(nested, { x: { c: 3 } }, false, true)).toStrictEqual({
            x: { c: 3 },
          });
        });
        it('seeds only the keys of the const beside the extra keys the data holds, read from a ui:initialValue', () => {
          const nested: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', additionalProperties: { type: 'number' }, const: { b: 2 } } },
          };
          const data = { x: { c: 3 } };
          const initialValue = (value: object) => ({ x: { 'ui:initialValue': value } });
          expect(utils(nested).getDefaultFormState(nested, data, false, false, initialValue({ z: 9 }))).toStrictEqual({
            x: { c: 3 },
          });
          expect(
            utils(nested).getDefaultFormState(nested, data, false, false, initialValue({ b: 5, z: 9 })),
          ).toStrictEqual({ x: { c: 3, b: 5 } });
        });
        it('seeds the keys of the const where patternProperties or unevaluatedProperties take extra keys, as additionalProperties does (#5819)', () => {
          const patterned: RJSFSchema = {
            type: 'object',
            patternProperties: { '^x': { type: 'number' } },
            const: { x1: 1 },
          };
          const unevaluated: RJSFSchema = {
            type: 'object',
            unevaluatedProperties: { type: 'number' },
            const: { a: 1 },
          };
          expect(utils(patterned).getDefaultFormState(patterned, {})).toStrictEqual({ x1: 1 });
          expect(utils(patterned).getDefaultFormState(patterned, { x2: 1 })).toStrictEqual({ x2: 1, x1: 1 });
          expect(utils(patterned).getDefaultFormState(patterned, {}, false, true)).toStrictEqual({});
          expect(utils(unevaluated).getDefaultFormState(unevaluated, {})).toStrictEqual({ a: 1 });
        });
        it('fills the keys of a const that closes the object whatever the data holds, and once the defaults were generated', () => {
          const two: RJSFSchema = { type: 'object', const: { a: 1, b: 2 } };
          expect(utils(two).getDefaultFormState(two, { a: 3 })).toStrictEqual({ a: 3, b: 2 });
          expect(utils(two, { constAsDefaults: 'always' }).getDefaultFormState(two, { a: 1 })).toStrictEqual({
            a: 1,
            b: 2,
          });
          expect(utils(bare).getDefaultFormState(bare, {}, false, true)).toStrictEqual({ a: 1 });
          const unevaluatedClosed: RJSFSchema = { ...bare, unevaluatedProperties: false };
          expect(utils(unevaluatedClosed).getDefaultFormState(unevaluatedClosed, {}, false, true)).toStrictEqual({
            a: 1,
          });
          const regenerated = utils(withoutParentDefault).getDefaultFormState(
            withoutParentDefault,
            undefined,
            false,
            true,
          );
          expect(regenerated).toStrictEqual({ x: { a: 2 } });
        });
        it('refills a nested object of a const that closes the object where the data holds part of it', () => {
          const nested: RJSFSchema = { type: 'object', const: { a: { b: 1, c: 2 } } };
          expect(utils(nested).getDefaultFormState(nested, { a: { b: 1 } })).toStrictEqual({ a: { b: 1, c: 2 } });
          expect(utils(nested).getDefaultFormState(nested, { a: { b: 1 } }, false, true)).toStrictEqual({
            a: { b: 1, c: 2 },
          });
          expect(utils(nested).getDefaultFormState(nested, { a: { b: 3 } }, false, true)).toStrictEqual({
            a: { b: 3, c: 2 },
          });
        });
        it('fills a key of a const that closes the object where the data holds it as undefined, which a declared key keeps', () => {
          expect(utils(bare).getDefaultFormState(bare, { a: undefined })).toStrictEqual({ a: 1 });
          expect(utils(bare).getDefaultFormState(bare, { a: undefined }, false, true)).toStrictEqual({ a: 1 });
          const declared: RJSFSchema = { ...bare, properties: { a: { type: 'number' } } };
          expect(utils(declared).getDefaultFormState(declared, { a: undefined }, false, true)).toStrictEqual({
            a: undefined,
          });
        });
        it('fills a key of a const that closes the object where the data holds it as null, at any depth', () => {
          expect(utils(bare).getDefaultFormState(bare, { a: null })).toStrictEqual({ a: 1 });
          expect(utils(bare).getDefaultFormState(bare, { a: null }, false, true)).toStrictEqual({ a: 1 });
          const nested: RJSFSchema = { type: 'object', const: { a: { b: 1, c: 2 } } };
          expect(utils(nested).getDefaultFormState(nested, { a: { b: null } }, false, true)).toStrictEqual({
            a: { b: 1, c: 2 },
          });
          const declared: RJSFSchema = { ...bare, properties: { a: { type: ['number', 'null'] } } };
          expect(utils(declared).getDefaultFormState(declared, { a: null }, false, true)).toStrictEqual({ a: null });
        });
        it('completes an array of a const that closes the object where the data holds fewer items', () => {
          const list: RJSFSchema = { type: 'object', const: { a: [1, 2] } };
          expect(utils(list).getDefaultFormState(list, { a: [1] })).toStrictEqual({ a: [1, 2] });
          expect(utils(list).getDefaultFormState(list, { a: [1] }, false, true)).toStrictEqual({ a: [1, 2] });
          expect(utils(list).getDefaultFormState(list, { a: [3, 4, 5] }, false, true)).toStrictEqual({ a: [3, 4, 5] });
          const rows: RJSFSchema = { type: 'object', const: { a: [{ x: 1, y: 2 }, { x: 3 }] } };
          expect(utils(rows).getDefaultFormState(rows, { a: [{ x: 1 }] }, false, true)).toStrictEqual({
            a: [{ x: 1, y: 2 }, { x: 3 }],
          });
        });
        it('fills a key of a const that closes the object held as NaN, and keeps one held as another kind of object', () => {
          expect(utils(bare).getDefaultFormState(bare, { a: Number.NaN }, false, true)).toStrictEqual({ a: 1 });
          class Holder {
            b = 2;
          }
          const held = new Holder();
          const nested: RJSFSchema = { type: 'object', const: { a: { b: 1, c: 2 } } };
          const state = utils(nested).getDefaultFormState(nested, { a: held }, false, true);
          expect(isObject(state) && state.a).toBe(held);
        });
        it("keeps an array of a const that closes the object as the user's where its items differ from the const's", () => {
          const list: RJSFSchema = { type: 'object', const: { a: [1, 2] } };
          expect(utils(list).getDefaultFormState(list, { a: [3] })).toStrictEqual({ a: [3] });
          expect(utils(list).getDefaultFormState(list, { a: [3] }, false, true)).toStrictEqual({ a: [3] });
          const rows: RJSFSchema = { type: 'object', const: { a: [{ x: 1 }, { x: 2 }] } };
          expect(utils(rows).getDefaultFormState(rows, { a: [{ x: 5 }] }, false, true)).toStrictEqual({
            a: [{ x: 5 }],
          });
        });
        it('getObjectDefaults seeds only the keys of the const that the defaults it is handed hold', () => {
          const context = { validator: testValidator, ...absent };
          expect(getObjectDefaults(context, bare, { includeUndefinedValues: true })).toStrictEqual({});
          expect(getObjectDefaults(context, bare, { includeUndefinedValues: true }, { a: 1 })).toStrictEqual({ a: 1 });
          // A `const` an `allOf` gives the object is read from the object retrieved
          const viaAllOf: RJSFSchema = { type: 'object', allOf: [{ const: { a: 1 } }] };
          expect(getObjectDefaults(context, viaAllOf, {}, { a: 1 })).toStrictEqual({ a: 1 });
        });
        it('keeps an empty object the const holds', () => {
          const emptyMeta: RJSFSchema = { type: 'object', const: { meta: {} } };
          expect(utils(emptyMeta).getDefaultFormState(emptyMeta)).toStrictEqual({ meta: {} });
          const open: RJSFSchema = { ...emptyMeta, additionalProperties: true };
          expect(utils(open).getDefaultFormState(open)).toStrictEqual({ meta: {} });
        });
        it('seeds no key of a ui:initialValue that the const closing the object does not name', () => {
          const closed: RJSFSchema = { type: 'object', const: { a: 1 }, additionalProperties: false };
          const uiSchema = { 'ui:initialValue': { z: 1 } };
          expect(utils(closed).getDefaultFormState(closed, undefined, false, false, uiSchema)).toStrictEqual({});
        });
        it('seeds no key of a const beside a ui:initialValue, on the first pass or once the defaults were generated', () => {
          const uiSchema = { 'ui:initialValue': { z: 1 } };
          expect(utils(bare).getDefaultFormState(bare, undefined, false, false, uiSchema)).toStrictEqual({});
          expect(utils(bare).getDefaultFormState(bare, {}, false, true, uiSchema)).toStrictEqual({});
        });
        it('leaves out a key of a const that closes the object which a ui:initialValue gives as undefined, unless undefined values are included', () => {
          const two: RJSFSchema = { type: 'object', const: { a: 1, b: 2 } };
          const uiSchema = { 'ui:initialValue': { a: 5, b: undefined } };
          const withUndefined = (include: boolean | 'excludeObjectChildren') =>
            utils(two).getDefaultFormState(two, undefined, include, false, uiSchema);
          expect(withUndefined(false)).toStrictEqual({ a: 5 });
          expect(withUndefined('excludeObjectChildren')).toStrictEqual({ a: 5, b: undefined });
          expect(withUndefined(true)).toStrictEqual({ a: 5, b: undefined });
        });
        it('reads the keys of a const that closes the object from a ui:initialValue, as a declared key is', () => {
          const uiSchema = { 'ui:initialValue': { a: 5, z: 1 } };
          const closed: RJSFSchema = { ...bare, additionalProperties: false };
          const declared: RJSFSchema = { ...bare, properties: { a: { type: 'number' } } };
          const two: RJSFSchema = { type: 'object', const: { a: 1, b: 2 } };
          for (const schema of [bare, closed, declared, two]) {
            expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({
              a: 5,
            });
          }
          expect(utils(two).getDefaultFormState(two, { a: 5 }, false, true, uiSchema)).toStrictEqual({ a: 5 });
        });
        it('reads the ui:initialValue of an object const beside options whether or not the uiSchema spells out its options', () => {
          const schema: RJSFSchema = {
            type: 'object',
            const: { a: 1 },
            oneOf: [{ properties: { a: { type: 'number' } } }, { properties: { b: { type: 'number' } } }],
          };
          for (const initialValue of [{ a: 5 }, { z: 1 }]) {
            const parentOnly = { 'ui:initialValue': initialValue };
            const spelled = { ...parentOnly, oneOf: [{}, {}] };
            // A list the uiSchema spells out with a hole at the option gives the option the field's uiSchema, and one
            // with `null` there, which only untyped code can write, gives it none
            const holeyOptions: UiSchema[] = [];
            holeyOptions[1] = {};
            const holey = { ...parentOnly, oneOf: holeyOptions };
            const nulled = { ...parentOnly, oneOf: [null, {}] as unknown as UiSchema[] };
            const firstPass = utils(schema).getDefaultFormState(schema, undefined, false, false, parentOnly);
            const later = utils(schema).getDefaultFormState(schema, {}, false, true, parentOnly);
            for (const uiSchema of [spelled, holey, nulled]) {
              expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual(
                firstPass,
              );
              expect(utils(schema).getDefaultFormState(schema, {}, false, true, uiSchema)).toStrictEqual(later);
            }
          }
          expect(
            utils(schema).getDefaultFormState(schema, undefined, false, false, {
              'ui:initialValue': { a: 5 },
              oneOf: [{}, {}],
            }),
          ).toStrictEqual({ a: 5 });
        });
        it('hands out the keys of a const that closes the object read from a ui:initialValue as copies', () => {
          const nested: RJSFSchema = { type: 'object', const: { a: { b: 1 } } };
          const initialValue = { a: { b: 1 } };
          const state = utils(nested).getDefaultFormState(nested, undefined, false, false, {
            'ui:initialValue': initialValue,
          });
          expect(state).toStrictEqual({ a: { b: 1 } });
          expect(isObject(state) && state.a).not.toBe(initialValue.a);
        });
        it('asks whether an object takes extra keys, and which keys it declares, of the field with its allOf merged', () => {
          const open: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', const: { a: 1 }, allOf: [{ additionalProperties: true }] } },
          };
          expect(utils(open).getDefaultFormState(open)).toStrictEqual({ x: { a: 1 } });
          expect(utils(open).getDefaultFormState(open, { x: {} }, false, true)).toStrictEqual({ x: {} });
          const declared: RJSFSchema = {
            type: 'object',
            properties: {
              x: { type: 'object', const: { a: 1 }, allOf: [{ properties: { a: { type: 'number' } } }] },
            },
          };
          expect(utils(declared).getDefaultFormState(declared, { x: { a: undefined } }, false, true)).toStrictEqual({
            x: { a: undefined },
          });
        });
        it('fills a key of a const that only a property its fold leaves unmerged declares, which keeps a value the user cleared', () => {
          const declared: RJSFSchema = {
            type: 'object',
            properties: {
              x: { type: 'object', const: { a: 1 }, allOf: [{ properties: { a: { type: 'number' } } }] },
            },
          };
          expect(utils(declared).getDefaultFormState(declared)).toStrictEqual({ x: { a: 1 } });
          expect(utils(declared).getDefaultFormState(declared, { x: {} }, false, true)).toStrictEqual({ x: { a: 1 } });
          const conditional: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                const: { a: 1, b: 2 },
                properties: { a: {} },
                if: { properties: { a: { const: 1 } } },
                then: { properties: { b: {} } },
              },
            },
          };
          const skipEmpty: DefaultFormStateBehavior = { emptyObjectFields: 'skipEmptyDefaults' };
          expect(utils(conditional, skipEmpty).getDefaultFormState(conditional)).toStrictEqual({ x: { a: 1, b: 2 } });
          expect(
            utils(conditional, skipEmpty).getDefaultFormState(conditional, { x: { a: 1, b: undefined } }, false, true),
          ).toStrictEqual({ x: { a: 1, b: undefined } });
        });
        it("keeps the value a key of a const that only an unmerged allOf declares folds to, without a null fill the const doesn't name (#6116)", () => {
          const nullInside: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                allOf: [
                  {
                    properties: {
                      a: { type: 'object', additionalProperties: true, properties: { n: { type: 'null' } } },
                    },
                  },
                ],
                const: { a: { b: 1 } },
              },
            },
          };
          expect(utils(nullInside).getDefaultFormState(nullInside)).toStrictEqual({ x: { a: { b: 1 } } });
        });
        it("leaves out the nulls of a key of a const that only an unmerged allOf declares as of a declared key, its $ref, recursion and dependencies included, where the const doesn't name them (#6116)", () => {
          const A: RJSFSchema = { type: 'object', properties: { n: { type: 'null' } } };
          const R: RJSFSchema = {
            type: 'object',
            properties: { n: { type: 'null' }, child: { $ref: '#/definitions/R' } },
          };
          const D: RJSFSchema = {
            type: 'object',
            properties: { p: { type: 'string' } },
            dependencies: { p: { properties: { q: { type: 'null' } } } },
          };
          const both = (a: RJSFSchema, aConst: Record<string, string>) => {
            const x = (declared: boolean): RJSFSchema => ({
              definitions: { A, R, D },
              type: 'object',
              properties: {
                x: declared
                  ? { type: 'object', properties: { a }, const: { a: aConst } }
                  : { type: 'object', allOf: [{ properties: { a } }], const: { a: aConst } },
              },
            });
            return [x(false), x(true)];
          };
          const cases: [RJSFSchema, Record<string, string>, unknown][] = [
            [{ $ref: '#/definitions/A' }, {}, { x: { a: {} } }],
            [{ $ref: '#/definitions/R' }, {}, { x: { a: {} } }],
            // The `dependencies` are read from the value the `const` gives the key, which rejects the `null` of a key only
            // they declare (#6110)
            [{ $ref: '#/definitions/D' }, { p: 'x' }, { x: { a: { p: 'x' } } }],
            [D, { p: 'x' }, { x: { a: { p: 'x' } } }],
          ];
          for (const [a, aConst, expected] of cases) {
            for (const schema of both(a, aConst)) {
              expect(utils(schema).getDefaultFormState(schema)).toStrictEqual(expected);
            }
          }
        });
        it("leaves out the required default of a key of a const the const doesn't name, whether the allOf declaring it is merged or not (#6116)", () => {
          const k: RJSFSchema = {
            type: 'object',
            properties: { n: { type: 'string', default: 'd' } },
            required: ['n'],
          };
          const z: RJSFSchema = { type: 'string' };
          const inAllOf: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                properties: { z },
                required: ['z'],
                allOf: [{ properties: { k }, required: ['k'] }],
                const: { k: {} },
              },
            },
          };
          const declared: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', properties: { z, k }, required: ['z', 'k'], const: { k: {} } } },
          };
          const requiredOnly: DefaultFormStateBehavior = { emptyObjectFields: 'populateRequiredDefaults' };
          expect(utils(declared, requiredOnly).getDefaultFormState(declared)).toStrictEqual({ x: { k: {} } });
          expect(
            utils(inAllOf, { ...requiredOnly, allOf: 'populateDefaults' }).getDefaultFormState(inAllOf),
          ).toStrictEqual({ x: { k: {} } });
          expect(utils(inAllOf, requiredOnly).getDefaultFormState(inAllOf)).toStrictEqual({ x: { k: {} } });
        });
        it('folds the keys of an open object const from the additionalProperties an allOf merges in beside its own', () => {
          const merged: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                additionalProperties: { type: 'number' },
                allOf: [{ additionalProperties: { type: 'number', default: 7 } }],
                const: { c: 1 },
              },
            },
          };
          const plain: RJSFSchema = {
            type: 'object',
            properties: {
              x: { type: 'object', additionalProperties: { type: 'number', default: 7 }, const: { c: 1 } },
            },
          };
          // The `const` wins over an `additionalProperties` default for a key it computes, wherever it is declared
          for (const schema of [merged, plain]) {
            expect(utils(schema).getDefaultFormState(schema)).toStrictEqual({ x: { c: 1 } });
          }
        });
        it("stubs the data's extra keys of a root whose option holds the const as the option written into it does", () => {
          const other: RJSFSchema = { properties: { c: { type: 'string' } } };
          const pairs: [RJSFSchema, RJSFSchema][] = [
            [
              {
                type: 'object',
                additionalProperties: false,
                properties: { a: { type: 'string' } },
                oneOf: [
                  { const: { b: 1 }, properties: { b: { type: 'number' } }, additionalProperties: { type: 'null' } },
                  other,
                ],
              },
              {
                type: 'object',
                additionalProperties: false,
                properties: { a: { type: 'string' }, b: { type: 'number' } },
                const: { b: 1 },
              },
            ],
            [
              {
                type: 'object',
                properties: { a: { type: 'string' } },
                oneOf: [
                  { const: { b: 1 }, properties: { b: { type: 'number' } }, additionalProperties: { type: 'null' } },
                  other,
                ],
              },
              {
                type: 'object',
                properties: { a: { type: 'string' }, b: { type: 'number' } },
                additionalProperties: { type: 'null' },
                const: { b: 1 },
              },
            ],
          ];
          const cases: [unknown, boolean][] = [
            [{ e: 5 }, false],
            [{ e: undefined, b: 1 }, false],
            [{ e: null }, true],
          ];
          for (const [withOption, written] of pairs) {
            for (const [formData, generated] of cases) {
              expect(utils(withOption).getDefaultFormState(withOption, formData, false, generated)).toStrictEqual(
                utils(written).getDefaultFormState(written, formData, false, generated),
              );
            }
          }
        });
        it('defaults a nested object to a const only an unmerged allOf or if branch gives it, and still skips its defaults', () => {
          const viaAllOf: RJSFSchema = {
            type: 'object',
            required: ['x'],
            properties: { x: { type: 'object', allOf: [{ const: { a: 1 } }] } },
          };
          expect(utils(viaAllOf).getDefaultFormState(viaAllOf)).toStrictEqual({ x: { a: 1 } });
          expect(utils(viaAllOf).getDefaultFormState(viaAllOf, { x: {} })).toStrictEqual({ x: { a: 1 } });
          const viaThen: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', if: {}, then: { const: { a: 1 } } } },
          };
          expect(utils(viaThen).getDefaultFormState(viaThen)).toStrictEqual({ x: { a: 1 } });
          // Under `allOf: 'skipDefaults'` a plain default in the same `allOf` is still skipped
          const plainDefault: RJSFSchema = {
            type: 'object',
            required: ['x'],
            properties: { x: { type: 'object', allOf: [{ properties: { b: { type: 'number', default: 2 } } }] } },
          };
          expect(utils(plainDefault).getDefaultFormState(plainDefault)).toStrictEqual({ x: {} });
        });
        it('leaves out an optional object const the optional data controls show behind their add control', () => {
          const schema: RJSFSchema = { type: 'object', properties: { x: { type: 'object', const: { a: 2 } } } };
          const uiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object' as const] } };
          expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({});
          // Once the user adds it, the `const` fills it
          expect(utils(schema).getDefaultFormState(schema, { x: {} }, false, true, uiSchema)).toStrictEqual({
            x: { a: 2 },
          });
          expect(utils(schema).getDefaultFormState(schema)).toStrictEqual({ x: { a: 2 } });
          const required: RJSFSchema = { ...schema, required: ['x'] };
          expect(utils(required).getDefaultFormState(required, undefined, false, false, uiSchema)).toStrictEqual({
            x: { a: 2 },
          });
          // Where constants are never defaults, the object is collapsed as one without a `const` is
          const never: DefaultFormStateBehavior = { constAsDefaults: 'never' };
          expect(utils(schema, never).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({});
        });
        it('opens an optional object the optional data controls show whose option holding no const gives it a value', () => {
          const uiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object' as const] } };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                oneOf: [{ properties: { k: { type: 'string', default: 'd' } } }, { const: { k: 'c' } }],
              },
            },
          };
          expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({
            x: { k: 'd' },
          });
        });
        it('collapses an optional object const behind the optional data controls only where nothing else gives it a value', () => {
          const uiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object' as const] } };
          const withY: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', const: { a: 2 } }, y: { type: 'string' } },
          };
          // A `null` the data holds is kept, as for an object without a `const`
          expect(utils(withY).getDefaultFormState(withY, { x: null, y: 'k' }, false, false, uiSchema)).toStrictEqual({
            x: null,
            y: 'k',
          });
          // A `const` an unmerged `allOf` gives the object collapses it as its own `const` does
          const viaAllOf: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', allOf: [{ const: { a: 2 } }] } },
          };
          expect(utils(viaAllOf).getDefaultFormState(viaAllOf, undefined, false, false, uiSchema)).toStrictEqual({});
          // So does one whose `type` comes through the `allOf` too, written there or in the definition a `$ref` names
          const typedInAllOf: RJSFSchema = { allOf: [{ type: 'object', const: { a: 2 } }] };
          const typedViaAllOf: RJSFSchema = { type: 'object', properties: { x: typedInAllOf } };
          const typedViaRef: RJSFSchema = {
            type: 'object',
            properties: { x: { $ref: '#/$defs/X' } },
            $defs: { X: typedInAllOf },
          };
          for (const schema of [typedViaAllOf, typedViaRef]) {
            expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({});
            expect(utils(schema).getDefaultFormState(schema)).toStrictEqual({ x: { a: 2 } });
          }
          // A default of its own, or one the object's defaults give it, opens it
          const ownDefault: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', const: { a: 2 }, default: { a: 2 } } },
          };
          const parentDefault: RJSFSchema = {
            type: 'object',
            default: { x: { a: 2 } },
            properties: { x: { type: 'object', const: { a: 2 } } },
          };
          for (const schema of [ownDefault, parentDefault]) {
            expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({
              x: { a: 2 },
            });
          }
          // So does a `ui:initialValue`
          const withProperty: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', const: { a: 2 }, properties: { a: { type: 'number' } } } },
          };
          const initialValue = { ...uiSchema, x: { 'ui:initialValue': { a: 2 } } };
          for (const schema of [withProperty, withY]) {
            expect(utils(schema).getDefaultFormState(schema, undefined, false, false, initialValue)).toStrictEqual({
              x: { a: 2 },
            });
          }
          // The `const` of the option the object shows collapses it as its own does
          const viaOption: RJSFSchema = {
            type: 'object',
            properties: {
              x: { type: 'object', oneOf: [{ const: { a: 1 } }, { properties: { b: { type: 'string' } } }] },
            },
          };
          expect(utils(viaOption).getDefaultFormState(viaOption, undefined, false, false, uiSchema)).toStrictEqual({});
          // An optional object without a `const` that a default of one of its properties gives a value opens, with the
          // `null` of its `null` field
          const withNull: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                properties: { n: { type: 'null' }, s: { type: 'string', default: 'd' } },
              },
            },
          };
          expect(utils(withNull).getDefaultFormState(withNull, undefined, false, false, uiSchema)).toStrictEqual({
            x: { n: null, s: 'd' },
          });
          // and stays out where the form adds only the defaults of what is required
          const requiredInside: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                required: ['s'],
                properties: { n: { type: 'null' }, s: { type: 'string', default: 'd' } },
              },
            },
          };
          expect(
            utils(requiredInside, { emptyObjectFields: 'populateRequiredDefaults' }).getDefaultFormState(
              requiredInside,
              undefined,
              false,
              false,
              uiSchema,
            ),
          ).toStrictEqual({});
          // An item `minItems` adds collapses it as an item the data holds does
          const items: RJSFSchema = { type: 'object', properties: { x: { type: 'object', const: { a: 2 } } } };
          const filled: RJSFSchema = { type: 'array', minItems: 1, items };
          expect(utils(filled).getDefaultFormState(filled, undefined, false, false, uiSchema)).toStrictEqual([{}]);
          const held: RJSFSchema = { type: 'array', items };
          expect(utils(held).getDefaultFormState(held, [{}], false, false, uiSchema)).toStrictEqual([{}]);
        });
        it('collapses the optional object consts inside an optional object const that opens, as inside one without a const', () => {
          const uiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object' as const] } };
          const inside: RJSFSchema = {
            type: 'object',
            properties: { b: { type: 'string', default: 's' }, y: { type: 'object', const: { c: 1 } } },
          };
          const schema: RJSFSchema = {
            type: 'object',
            properties: { x: { ...inside, const: { a: 1, b: 's' } }, z: inside },
          };
          expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({
            x: { b: 's', a: 1 },
            z: { b: 's' },
          });
          // Where the data already differs from the `const`, the keys it doesn't name are folded, `y` collapsed among them
          expect(utils(schema).getDefaultFormState(schema, { x: { b: 't' } }, false, false, uiSchema)).toStrictEqual({
            x: { b: 't', a: 1 },
            z: { b: 's' },
          });
        });
        it('includes an optional object behind the optional data controls as an empty one under includeUndefinedValues, with or without a const', () => {
          const uiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object' as const] } };
          const viaAllOf: RJSFSchema = { type: 'object', allOf: [{ properties: { a: { type: 'string' } } }] };
          const shapes: RJSFSchema[] = [
            { type: 'object', properties: { x: viaAllOf } },
            { type: 'object', properties: { x: { $ref: '#/$defs/X' } }, $defs: { X: viaAllOf } },
            { type: 'object', properties: { x: { type: 'object', const: { a: 2 } } } },
          ];
          for (const schema of shapes) {
            expect(utils(schema).getDefaultFormState(schema, undefined, true, false, uiSchema)).toStrictEqual({
              x: {},
            });
          }
        });
        it('opens an optional object that a property const gives a value, and collapses only an object const', () => {
          const uiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object' as const] } };
          const shapes: [RJSFSchema, unknown][] = [
            [{ type: 'object', properties: { a: { type: 'string', const: 'k' } } }, { a: 'k' }],
            [
              { type: 'object', properties: { kind: { type: 'string', const: 'k' }, name: { type: 'string' } } },
              { kind: 'k' },
            ],
            [
              {
                type: 'object',
                properties: { o: { type: 'object', properties: { a: { type: 'string', const: 'k' } } } },
              },
              { o: { a: 'k' } },
            ],
          ];
          for (const [x, expected] of shapes) {
            const schema: RJSFSchema = { type: 'object', properties: { x } };
            expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({
              x: expected,
            });
          }
          // A list of constants gives no value until one is picked (#5944), so it opens no object, as an `enum` opens
          // none
          for (const a of [{ oneOf: [{ const: 'p' }, { const: 'q' }] }, { enum: ['p', 'q'] }]) {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { x: { type: 'object', properties: { a: { type: 'string', ...a } } } },
            };
            expect(utils(schema).getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({});
          }
          // A select over object constants collapses as its own `const` does, and holds its first constant only under
          // an explicit `constAsDefaults: 'always'`
          const select: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { a: 2 } }] } },
          };
          expect(utils(select).getDefaultFormState(select, undefined, false, false, uiSchema)).toStrictEqual({});
          expect(utils(select).getDefaultFormState(select)).toStrictEqual({});
          const picking = utils(select, { constAsDefaults: 'always' });
          expect(picking.getDefaultFormState(select, undefined, false, false, uiSchema)).toStrictEqual({});
          expect(picking.getDefaultFormState(select)).toStrictEqual({ x: { a: 1 } });
          // A field that may also be `null` and defaults to it still opens with its `const`
          const nullable: RJSFSchema = {
            type: 'object',
            properties: { x: { type: ['object', 'null'], const: { a: 1 }, default: null } },
          };
          expect(utils(nullable).getDefaultFormState(nullable, undefined, false, false, uiSchema)).toStrictEqual({
            x: { a: 1 },
          });
          // The shown option's defaults for keys the `const` doesn't name, which the `const` leaves out, don't open it
          const withOption: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                const: { a: 1 },
                oneOf: [
                  { properties: { b: { type: 'string', default: 'd' } } },
                  { properties: { c: { type: 'string' } } },
                ],
              },
            },
          };
          expect(utils(withOption).getDefaultFormState(withOption, undefined, false, false, uiSchema)).toStrictEqual(
            {},
          );
          // A `patternProperties` the property matches can give it the object `const` too
          const patterned: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object' } },
            patternProperties: { '^x$': { const: { a: 1 } } },
          };
          expect(utils(patterned).getDefaultFormState(patterned, undefined, false, false, uiSchema)).toStrictEqual({});
          // A `null` field beside the object `const` doesn't open it either
          const withNull: RJSFSchema = {
            type: 'object',
            properties: {
              x: { type: 'object', const: { a: 2 }, properties: { a: { type: 'number' }, n: { type: 'null' } } },
            },
          };
          expect(utils(withNull).getDefaultFormState(withNull, undefined, false, false, uiSchema)).toStrictEqual({});
          // Nor does a `ui:initialValue` once the defaults were generated, where it no longer applies
          const initialValue = { ...uiSchema, x: { 'ui:initialValue': { a: 2 } } };
          expect(utils(withNull).getDefaultFormState(withNull, {}, false, true, initialValue)).toStrictEqual({});
          // An array is filled from its `const` under the controls for arrays, as without them
          const arrays = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['array' as const] } };
          const list: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'array', const: ['a'], items: { type: 'string' } } },
          };
          expect(utils(list).getDefaultFormState(list, undefined, false, false, arrays)).toStrictEqual({ x: ['a'] });
        });
        it('takes a primitive const an unmerged allOf gives a field, but not one an if branch gives an empty field', () => {
          const viaAllOf: RJSFSchema = {
            type: 'object',
            properties: { s: { type: 'string', allOf: [{ const: 'x' }] } },
          };
          expect(utils(viaAllOf).getDefaultFormState(viaAllOf)).toStrictEqual({ s: 'x' });
          const viaThen: RJSFSchema = {
            type: 'object',
            properties: { s: { type: 'string', if: {}, then: { const: 'x' } } },
          };
          expect(utils(viaThen, { emptyObjectFields: 'skipEmptyDefaults' }).getDefaultFormState(viaThen)).toStrictEqual(
            {},
          );
        });
        it("keeps an extra key the option's own retrieve stubs as the user's once the defaults were generated", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                properties: { p: { type: 'string' } },
                oneOf: [
                  {
                    const: { a: { z: 1 } },
                    additionalProperties: { type: 'object', properties: { m: { type: 'number', default: 3 } } },
                  },
                  { properties: { q: { type: 'string' } } },
                ],
              },
            },
          };
          // `a` is an extra key of the open object, not a property the option declares, so it isn't filled again (#3759)
          expect(utils(schema).getDefaultFormState(schema, { x: { a: {} } }, false, true)).toStrictEqual({
            x: { a: {} },
          });
        });
        it('asks whether an object const beside options takes extra keys with the shown option joined', () => {
          const open: RJSFSchema = {
            type: 'object',
            const: { a: 1 },
            oneOf: [{ additionalProperties: true }, { properties: { q: { type: 'string' } } }],
          };
          expect(utils(open).getDefaultFormState(open)).toStrictEqual({ a: 1 });
          // A key the user removed or renamed stays so once the defaults were generated (#3759)
          expect(utils(open).getDefaultFormState(open, {}, false, true)).toStrictEqual({});
          expect(utils(open).getDefaultFormState(open, { b: 1 }, false, true)).toStrictEqual({ b: 1 });
          const nested: RJSFSchema = { type: 'object', properties: { x: open } };
          expect(utils(nested).getDefaultFormState(nested, { x: {} }, false, true)).toStrictEqual({ x: {} });
        });
        it("leaves out a key only the shown option beside an object const declares, which the const doesn't name", () => {
          const schema: RJSFSchema = {
            type: 'object',
            const: { k: 'x' },
            properties: { k: { type: 'string' } },
            oneOf: [{ properties: { z: { type: 'string', default: 'q' } } }, { properties: { w: { type: 'string' } } }],
          };
          expect(utils(schema).getDefaultFormState(schema)).toStrictEqual({ k: 'x' });
          expect(utils(schema).getDefaultFormState(schema, { k: 'x', z: 'r' })).toStrictEqual({ k: 'x', z: 'r' });
        });
        it('keeps a key the ui:initialValue of an object const beside options names, which the const does not', () => {
          const options: RJSFSchema[] = [
            { properties: { b: { type: 'string', default: 'q' } } },
            { properties: { c: { type: 'string' } } },
          ];
          const open: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', additionalProperties: true, const: { a: 1 }, oneOf: options } },
          };
          const initialValue = (value: object) => ({ x: { 'ui:initialValue': value } });
          const withoutOptions: RJSFSchema = {
            type: 'object',
            properties: { x: { type: 'object', additionalProperties: true, const: { a: 1 } } },
          };
          const extraKey = initialValue({ a: 5, z: 1 });
          // The ui:initialValue already differs from the const, so the shown option fills its keys too, as a branch
          // does (#6119)
          expect(utils(open).getDefaultFormState(open, undefined, false, false, extraKey)).toStrictEqual({
            x: { a: 5, z: 1, b: 'q' },
          });
          expect(utils(open).getDefaultFormState(open, undefined, false, false, initialValue({ a: 1 }))).toStrictEqual({
            x: { a: 1 },
          });
          expect(
            utils(withoutOptions).getDefaultFormState(withoutOptions, undefined, false, false, extraKey),
          ).toStrictEqual({ x: { a: 5, z: 1 } });
          // A default of the shown option for a key neither names is still left out, open as the object is
          expect(utils(open).getDefaultFormState(open)).toStrictEqual({ x: { a: 1 } });
        });
        it('folds a key of an object const beside options as the shown option declares or takes it', () => {
          const declared: RJSFSchema = {
            type: 'object',
            const: { a: 1 },
            oneOf: [{ properties: { a: { type: 'number', default: 5 } } }],
          };
          const extra: RJSFSchema = {
            type: 'object',
            const: { a: 1 },
            oneOf: [{ additionalProperties: { type: 'number', default: 6 } }],
          };
          // The object's `const` wins over a key's own field's default, wherever the field is declared
          expect(utils(declared).getDefaultFormState(declared)).toStrictEqual({ a: 1 });
          expect(utils(extra).getDefaultFormState(extra)).toStrictEqual({ a: 1 });
        });
        it('folds a key of a const that only an unmerged allOf declares from that property, not the extra-key schema', () => {
          const withDefault: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                const: { a: 1 },
                additionalProperties: { type: 'number', default: 6 },
                allOf: [{ properties: { a: { type: 'number', default: 5 } } }],
              },
            },
          };
          const declared: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                const: { a: 1 },
                additionalProperties: { type: 'number', default: 6 },
                properties: { a: { type: 'number', default: 5 } },
              },
            },
          };
          // The object's `const` wins over a property's own default, whether `properties` or a populated `allOf`
          // declares it, and the `allOf`'s is skipped with it where it is not populated
          expect(utils(declared).getDefaultFormState(declared)).toStrictEqual({ x: { a: 1 } });
          expect(utils(withDefault, { allOf: 'populateDefaults' }).getDefaultFormState(withDefault)).toStrictEqual({
            x: { a: 1 },
          });
          expect(utils(withDefault).getDefaultFormState(withDefault)).toStrictEqual({ x: { a: 1 } });
        });
        it("skips the defaults of a key of a const that only an unmerged allOf declares, as allOf: 'skipDefaults' skips that allOf's", () => {
          const inAllOf: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                allOf: [{ const: { a: 1 }, properties: { a: { type: 'number', default: 9 } } }],
              },
            },
          };
          expect(utils(inAllOf).getDefaultFormState(inAllOf)).toStrictEqual({ x: { a: 1 } });
          expect(utils(inAllOf).getDefaultFormState(inAllOf, { x: {} }, false, true)).toStrictEqual({ x: { a: 1 } });
          expect(utils(inAllOf, { allOf: 'populateDefaults' }).getDefaultFormState(inAllOf)).toStrictEqual({
            x: { a: 1 },
          });
          expect(utils(inAllOf).getDefaultFormState(inAllOf, { x: { a: 7 } }, false, true)).toStrictEqual({
            x: { a: 7 },
          });
          // Nor does the skipped default give an optional object the optional data controls show a value of its own
          const uiSchema = { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object' as const] } };
          expect(utils(inAllOf).getDefaultFormState(inAllOf, undefined, false, false, uiSchema)).toStrictEqual({});
          // Below the key the `allOf`'s defaults stay skipped, and so do its `null` fills the `const` doesn't name
          const nested: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                const: { a: { c: 3 } },
                allOf: [
                  {
                    properties: {
                      a: {
                        type: 'object',
                        properties: { c: { type: 'number' }, n: { type: 'number', default: 9 }, z: { type: 'null' } },
                      },
                    },
                  },
                ],
              },
            },
          };
          expect(utils(nested).getDefaultFormState(nested)).toStrictEqual({ x: { a: { c: 3 } } });
          expect(utils(nested).getDefaultFormState(nested, { x: { a: { c: 4 } } }, false, true)).toStrictEqual({
            x: { a: { c: 4, z: null } },
          });
        });
        it("keeps the object data of a key of a const that only an unmerged allOf declares beside a ui:initialValue that doesn't name it", () => {
          const b: RJSFSchema = { type: 'object', properties: { b: { type: 'number' } } };
          const x = (declared: boolean): RJSFSchema => ({
            type: 'object',
            const: { a: { b: 1 } },
            ...(declared ? { properties: { a: b } } : { allOf: [{ properties: { a: b } }] }),
          });
          const uiSchema = { x: { 'ui:initialValue': { z: 1 } } };
          for (const declared of [false, true]) {
            const schema: RJSFSchema = { type: 'object', properties: { x: x(declared) } };
            for (const initialDefaultsGenerated of [false, true]) {
              expect(
                utils(schema).getDefaultFormState(
                  schema,
                  { x: { a: { b: 5 } } },
                  false,
                  initialDefaultsGenerated,
                  uiSchema,
                ),
              ).toStrictEqual({ x: { a: { b: 5 } } });
            }
          }
        });
        it('keeps a null the data holds for a key of a const that only an unmerged allOf declares', () => {
          const a: RJSFSchema = { type: ['number', 'null'] };
          for (const declared of [false, true]) {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                x: {
                  type: 'object',
                  const: { a: 1 },
                  ...(declared ? { properties: { a } } : { allOf: [{ properties: { a } }] }),
                },
              },
            };
            for (const initialDefaultsGenerated of [false, true]) {
              expect(
                utils(schema).getDefaultFormState(schema, { x: { a: null } }, false, initialDefaultsGenerated),
              ).toStrictEqual({ x: { a: null } });
            }
          }
        });
        it('adds the default of a property that names const, as undefined, under skipDefaults', () => {
          const spread: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string', const: undefined, default: 'd' } },
          };
          expect(utils(spread, { emptyObjectFields: 'skipDefaults' }).getDefaultFormState(spread)).toStrictEqual({
            a: 'd',
          });
        });
        it("asks whether an option's parent takes extra keys of the parent with its allOf merged", () => {
          const parent: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: 'object',
                allOf: [{ additionalProperties: true }],
                oneOf: [{ const: { b: 1 } }, { properties: { c: { type: 'string' } } }],
              },
            },
          };
          expect(utils(parent).getDefaultFormState(parent, { x: {} }, false, true)).toStrictEqual({ x: {} });
          const typedByAllOf: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                allOf: [{ type: 'object', additionalProperties: true }],
                oneOf: [{ const: { b: 1 } }, { properties: { c: { type: 'string' } } }],
              },
            },
          };
          expect(utils(typedByAllOf).getDefaultFormState(typedByAllOf)).toStrictEqual({ x: { b: 1 } });
          expect(utils(typedByAllOf).getDefaultFormState(typedByAllOf, { x: {} }, false, true)).toStrictEqual({
            x: {},
          });
        });
        it("fills a mixed oneOf option's const under skipOneOf, whether or not the option declares its keys", () => {
          const skipOneOf: DefaultFormStateBehavior = { constAsDefaults: 'skipOneOf' };
          const other: RJSFSchema = { properties: { b: { type: 'string' } } };
          const undeclared: RJSFSchema = { type: 'object', oneOf: [{ const: { a: 1 } }, other] };
          const declared: RJSFSchema = {
            type: 'object',
            oneOf: [{ const: { a: 1 }, properties: { a: { type: 'number' } } }, other],
          };
          expect(utils(undeclared, skipOneOf).getDefaultFormState(undeclared)).toStrictEqual({ a: 1 });
          expect(utils(declared, skipOneOf).getDefaultFormState(declared)).toStrictEqual({ a: 1 });
        });
        it('defaults to none of it when constants are never defaults', () => {
          const never: DefaultFormStateBehavior = { constAsDefaults: 'never' };
          expect(utils(withoutParentDefault, never).getDefaultFormState(withoutParentDefault)).toStrictEqual({});
          expect(utils(bare, never).getDefaultFormState(bare)).toStrictEqual({});
        });
      });
      test("keeps the guards for an option's const where the parent's field takes extra keys, as an explicit additionalProperties does", () => {
        const options: RJSFSchema = {
          type: 'object',
          oneOf: [{ const: { b: 1 } }, { required: ['z'], properties: { z: { type: 'string' } } }],
        };
        const allowing = createSchemaUtils(
          { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' },
          options,
        );
        const explicit: RJSFSchema = { ...options, additionalProperties: true };
        const explicitUtils = createSchemaUtils({ validator: testValidator }, explicit);
        for (const [utils, schema] of [
          [allowing, options],
          [explicitUtils, explicit],
        ] as const) {
          expect(utils.getDefaultFormState(schema, {})).toStrictEqual({ b: 1 });
          expect(utils.getDefaultFormState(schema, {}, false, true)).toStrictEqual({});
          expect(utils.getDefaultFormState(schema, { c: 1 }, false, true)).toStrictEqual({ c: 1 });
        }
        const closed = createSchemaUtils({ validator: testValidator }, options);
        expect(closed.getDefaultFormState(options, {}, false, true)).toStrictEqual({ b: 1 });
      });
      test("keeps the guards for an option's const where the option offers options of its own", () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: true,
          oneOf: [
            {
              const: { b: 1 },
              anyOf: [
                { properties: { x: { type: 'string' } } },
                { properties: { y: { type: 'number' } }, required: ['y'] },
              ],
            },
            { properties: { z: { type: 'string' } }, required: ['z'] },
          ],
        };
        const utils = createSchemaUtils({ validator: testValidator }, schema);
        expect(utils.getDefaultFormState(schema, {}, false, true)).toStrictEqual({});
        expect(utils.getDefaultFormState(schema, { c: 1 }, false, true)).toStrictEqual({ c: 1 });
      });
      test("folds the keys of an option's const through the extra-key schema of the field that decides they close the object", () => {
        const schema: RJSFSchema = {
          type: 'object',
          additionalProperties: false,
          oneOf: [
            { const: { b: 1 }, additionalProperties: { type: 'number', default: 7 } },
            { properties: { z: { type: 'string' } }, required: ['z'] },
          ],
        };
        const utils = createSchemaUtils({ validator: testValidator }, schema);
        expect(utils.getDefaultFormState(schema, {})).toStrictEqual({ b: 1 });
        expect(utils.getDefaultFormState(schema, {}, false, true)).toStrictEqual({ b: 1 });
      });
      test('folds the keys of a const that closes the object without the uiSchema of its additional properties', () => {
        const schema: RJSFSchema = { type: 'object', const: { a: 1 } };
        const uiSchema = { additionalProperties: { 'ui:initialValue': 7 } };
        const utils = createSchemaUtils({ validator: testValidator }, schema);
        expect(utils.getDefaultFormState(schema, undefined, false, false, uiSchema)).toStrictEqual({ a: 1 });
        expect(utils.getDefaultFormState(schema, {}, false, true, uiSchema)).toStrictEqual({ a: 1 });
      });
      test('computeDefaults gives the const without data, which getDefaultFormState merges in', () => {
        expect(computeDefaults({ validator: testValidator }, bare, { rawFormData: { a: 3 } })).toStrictEqual({ a: 1 });
      });
    });
    describe('an explicitly undefined property schema', () => {
      // A JS-authored schema can conditionally omit a property with `{ properties: { foo: cond ? {...} : undefined } }`
      const schema = {
        type: 'object',
        properties: { foo: undefined, bar: { type: 'string' } },
      } as unknown as RJSFSchema;

      test('getObjectDefaults treats it as an empty schema', () => {
        expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual({});
      });

      test('ensureFormDataMatchingSchema treats it as an empty schema', () => {
        const allOfSchema = {
          allOf: [schema],
          type: 'object',
          properties: { foo: undefined },
        } as unknown as RJSFSchema;
        expect(
          ensureFormDataMatchingSchema(
            { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
            allOfSchema,
            allOfSchema,
            { foo: 'a value' },
          ),
        ).toEqual({ foo: 'a value' });
      });
    });

    it('throws error when schema is not an object', () => {
      expect(() =>
        getDefaultFormState({ validator: testValidator }, { schema: null as unknown as RJSFSchema }),
      ).toThrow('Invalid schema:');
    });
    it('reports a schema that is a circular array or a BigInt, which JSON.stringify() would throw for', () => {
      const circular: unknown[] = [];
      circular.push(circular);
      expect(() =>
        getDefaultFormState({ validator: testValidator }, { schema: circular as unknown as RJSFSchema }),
      ).toThrow('Invalid schema:');
      expect(() =>
        getDefaultFormState({ validator: testValidator }, { schema: BigInt(1) as unknown as RJSFSchema }),
      ).toThrow('Invalid schema: 1');
    });

    describe('object schemas', () => {
      describe('schema with a ref', () => {
        const schema: RJSFSchema = {
          definitions: {
            foo: {
              type: 'number',
              default: 42,
            },
            testdef: {
              type: 'object',
              properties: {
                foo: {
                  $ref: '#/definitions/foo',
                },
              },
            },
          },
          $ref: '#/definitions/testdef',
        };
        const expected = {
          foo: 42,
        };

        test('getDefaultFormState', () => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema }, expected),
          ).toBe(undefined);
        });

        test('getObjectDefaults', () => {
          expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema }, expected)).toEqual({});
        });
      });

      describe('schema with anyOf containing $ref AND default should preserve existing formData', () => {
        // This test verifies the fix for a bug where anyOf schemas with $ref AND default
        // would incorrectly override existing formData with the default value.
        // The bug occurs when:
        // 1. anyOf with default gets merged with the matched $ref option
        // 2. parentDefaults accumulates during recursion
        // 3. The "merge defaults" branch catches anyOf/$ref schemas
        const schema: RJSFSchema = {
          $defs: {
            Inner: {
              type: 'object',
              properties: {
                str: { type: 'string', default: 'default_str' },
                extra: { type: 'object', default: { key: 'value' } },
              },
            },
            Wrapper: {
              type: 'object',
              properties: {
                inner: {
                  $ref: '#/$defs/Inner',
                  default: { str: 'default_str', extra: { key: 'value' } },
                },
              },
            },
          },
          type: 'object',
          properties: {
            outer: {
              anyOf: [{ $ref: '#/$defs/Wrapper' }],
              default: { inner: { str: 'default_str', extra: { key: 'value' } } },
            },
          },
        };

        test('getDefaultFormState should preserve existing formData when anyOf has $ref and default', () => {
          const existingFormData = {
            outer: {
              inner: {
                str: 'user_value', // User's change - should be preserved
                extra: { key: 'value' },
              },
            },
          };

          const result = getDefaultFormState(
            { validator: testValidator },
            { schema, formData: existingFormData, rootSchema: schema },
          ) as { outer?: { inner?: { str?: string } } };

          // The user's value should be preserved, NOT overridden by the default
          expect(result?.outer?.inner?.str).toBe('user_value');
        });

        test('getDefaultFormState should apply defaults when formData is undefined', () => {
          const result = getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema }) as {
            outer?: { inner?: { str?: string } };
          };

          // Defaults should be applied when no formData exists
          expect(result?.outer?.inner?.str).toBe('default_str');
        });
      });

      describe('schema with a const property', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            test: {
              type: 'string',
              const: 'test',
            },
          },
        };
        const expected = {
          test: 'test',
        };

        test('getDefaultFormState', () => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(
            expected,
          );
        });

        test('getObjectDefaults', () => {
          expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });

        describe('constAsDefaults is never', () => {
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            constAsDefaults: 'never',
          };
          const expected = {};

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, rootSchema: schema },
              ),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
              }),
            ).toEqual(expected);
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });
        });
      });

      describe('a property written as a $ref to a const', () => {
        const schema: RJSFSchema = {
          definitions: { K: { type: 'string', const: 'k' } },
          type: 'object',
          properties: { constInPlace: { type: 'string', const: 'k' }, constViaRef: { $ref: '#/definitions/K' } },
        };
        it.each<NonNullable<DefaultFormStateBehavior['emptyObjectFields']>>([
          'skipDefaults',
          'populateRequiredDefaults',
        ])(
          'fills the const behind the $ref as the const written in place, under emptyObjectFields %s',
          (emptyObjectFields) => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
                { schema, rootSchema: schema },
              ),
            ).toEqual({ constInPlace: 'k', constViaRef: 'k' });
          },
        );
      });

      describe('an object with an optional property that has a nested required property', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        const expected = {
          requiredProperty: 'foo',
        };

        test('getDefaultFormState', () => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(
            expected,
          );
        });

        test('getObjectDefaults', () => {
          expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });
      });

      describe('an object with an optional property that has a nested required property with default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                  default: '',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        const expected = {
          requiredProperty: 'foo',
          optionalProperty: { nestedRequiredProperty: '' },
        };

        test('getDefaultFormState', () => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(
            expected,
          );
        });

        test('getObjectDefaults', () => {
          expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });
      });

      describe('an object with an optional property that has a nested required property and includeUndefinedValues', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        const includeUndefinedValues = true;
        const expected = {
          optionalProperty: {
            nestedRequiredProperty: {
              undefinedProperty: undefined,
            },
          },
          requiredProperty: 'foo',
        };

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
            }),
          ).toEqual(expected);
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });
      });

      describe("an object with an optional property that has a nested required property and includeUndefinedValues is 'excludeObjectChildren'", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalNumberProperty: {
              type: 'number',
            },
            optionalObjectProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        const includeUndefinedValues = 'excludeObjectChildren';
        const expected = {
          optionalNumberProperty: undefined,
          optionalObjectProperty: {
            nestedRequiredProperty: {},
          },
          requiredProperty: 'foo',
        };

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
            }),
          ).toEqual(expected);
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });
      });

      describe("an object with an null-type property and includeUndefinedValues is 'excludeObjectChildren'", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalNullProperty: {
              type: 'null',
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        const includeUndefinedValues = 'excludeObjectChildren';
        // A `null` schema allows one value, so a missing one is that value
        const expected = {
          optionalNullProperty: null,
          requiredProperty: 'foo',
        };

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
            }),
          ).toEqual(expected);
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });
      });

      describe('required boolean properties default to false when no default is provided', () => {
        it('sets required boolean to false when no default is given', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              agree: { type: 'boolean' },
            },
            required: ['agree'],
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
            agree: false,
          });
        });

        it('preserves an explicit schema default of true for a required boolean', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              agree: { type: 'boolean', default: true },
            },
            required: ['agree'],
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
            agree: true,
          });
        });

        it('does not set a default for an optional boolean', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              agree: { type: 'boolean' },
            },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({});
        });

        it('preserves existing formData true for a required boolean', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              agree: { type: 'boolean' },
            },
            required: ['agree'],
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { agree: true }, rootSchema: schema },
            ),
          ).toEqual({ agree: true });
        });

        it('preserves existing formData false for a required boolean', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              agree: { type: 'boolean' },
            },
            required: ['agree'],
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { agree: false }, rootSchema: schema },
            ),
          ).toEqual({ agree: false });
        });

        it('sets no false for a type list resolving to boolean whose widget renders another listed type', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { agree: { type: ['null', 'boolean', 'string'] } },
            required: ['agree'],
          };
          const uiSchema: UiSchema = { agree: { 'ui:widget': 'textarea' } };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, uiSchema })).toEqual(
            {},
          );
        });

        describe('a type list resolving to a container whose widget renders another listed type', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              v: {
                type: ['null', 'object', 'string'],
                properties: { a: { type: 'string', default: 'x' }, b: { type: 'string', default: 'y' } },
              },
            },
          };
          const uiSchema: UiSchema = { v: { 'ui:widget': 'textarea' } };
          it("doesn't fill the object in behind the textarea", () => {
            expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, uiSchema })).toEqual(
              {},
            );
          });
          it('fills in an object it already holds, which keeps its own field', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, rootSchema: schema, uiSchema, formData: { v: { a: 'q' } } },
              ),
            ).toEqual({ v: { a: 'q', b: 'y' } });
          });
          it('fills the object in for a widget the form registers under the alias', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, widgets: { textarea: () => null } },
                { schema, rootSchema: schema, uiSchema },
              ),
            ).toEqual({ v: { a: 'x', b: 'y' } });
          });
        });

        it('sets no false for a select over a type list naming boolean first among several non-null types', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { agree: { type: ['null', 'boolean', 'string'], enum: [null, true, 'a'] } },
            required: ['agree'],
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({});
        });

        it('sets false for a select over a nullable boolean', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { agree: { type: ['null', 'boolean'], enum: [null, true, false] } },
            required: ['agree'],
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
            agree: false,
          });
        });

        it('sets false for a type list whose checkbox widget renders its boolean type', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { agree: { type: ['number', 'boolean'] } },
            required: ['agree'],
          };
          const uiSchema: UiSchema = { agree: { 'ui:widget': 'checkbox' } };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, uiSchema })).toEqual({
            agree: false,
          });
        });
      });

      // The list resolves to its container type, but the value it holds is of another type it names, which the
      // container's defaults would be spread into or put in place of
      describe('a type list holding a value of another listed type', () => {
        it('spreads no array defaults into an object held by a list resolving to array', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              v: { type: ['null', 'array', 'object'], items: { type: 'string', default: 'q' }, minItems: 2 },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, rootSchema: schema, formData: { v: { a: 'x' } } },
            ),
          ).toEqual({ v: { a: 'x' } });
        });

        it.each<[string, RJSFSchema]>([
          ['object', { type: ['null', 'object', 'string'], properties: { a: { type: 'string', default: 'x' } } }],
          ['object', { type: ['null', 'object'], properties: { a: { type: 'string', default: 'x' } } }],
          ['array', { type: ['null', 'array', 'string'], items: { type: 'string' }, minItems: 1 }],
        ])('keeps a null held by a list resolving to %s', (_, schema) => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: null }),
          ).toBe(null);
        });

        it.each<[string, RJSFSchema]>([
          [
            'object',
            {
              type: ['null', 'object', 'string'],
              default: 'abc',
              properties: { a: { type: 'string', default: 'x' } },
            },
          ],
          ['array', { type: ['null', 'array', 'string'], default: 'abc', items: { type: 'string' }, minItems: 1 }],
        ])('keeps a default of another listed type on a list resolving to %s', (_, schema) => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toBe('abc');
        });

        it('fills in the defaults when the list holds no value yet', () => {
          const schema: RJSFSchema = {
            type: ['null', 'object', 'string'],
            properties: { a: { type: 'string', default: 'x' } },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({ a: 'x' });
        });

        it('fills in the array defaults of a list naming object behind a oneOf', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              list: { oneOf: [{ type: ['array', 'object'], items: { type: 'string', default: 'x' }, minItems: 2 }] },
            },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
            list: ['x', 'x'],
          });
        });

        it('fills in the array defaults of a list naming object with dependencies', () => {
          const schema: RJSFSchema = {
            type: ['array', 'object'],
            items: { type: 'string', default: 'x' },
            minItems: 2,
            dependencies: {},
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(['x', 'x']);
        });
      });

      describe('required boolean properties and the requiredBooleanDefault flag', () => {
        const defaultFormStateBehavior: DefaultFormStateBehavior = {
          requiredBooleanDefault: 'skip',
        };
        const requiredBooleanSchema: RJSFSchema = {
          type: 'object',
          properties: {
            agree: { type: 'boolean' },
          },
          required: ['agree'],
        };

        it('leaves a required boolean undefined when no default is given', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema: requiredBooleanSchema, rootSchema: requiredBooleanSchema, includeUndefinedValues: false },
            ),
          ).toEqual({});
        });

        it('leaves a required nullable boolean undefined when no default is given', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              agree: { type: ['boolean', 'null'] },
            },
            required: ['agree'],
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, rootSchema: schema, includeUndefinedValues: false },
            ),
          ).toEqual({});
        });

        it('still applies an explicit schema default for a required boolean', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              agree: { type: 'boolean', default: true },
            },
            required: ['agree'],
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, rootSchema: schema, includeUndefinedValues: false },
            ),
          ).toEqual({ agree: true });
        });

        it('still applies a parent default for a required boolean', () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: { agree: false },
            properties: {
              agree: { type: 'boolean' },
            },
            required: ['agree'],
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, rootSchema: schema, includeUndefinedValues: false },
            ),
          ).toEqual({ agree: false });
        });

        it('preserves existing formData false for a required boolean', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              {
                schema: requiredBooleanSchema,
                formData: { agree: false },
                rootSchema: requiredBooleanSchema,
                includeUndefinedValues: false,
              },
            ),
          ).toEqual({ agree: false });
        });

        it('populates false again when the flag is populateFalse', () => {
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: {
                  requiredBooleanDefault: 'populateFalse',
                },
              },
              { schema: requiredBooleanSchema, rootSchema: requiredBooleanSchema, includeUndefinedValues: false },
            ),
          ).toEqual({ agree: false });
        });

        it('returns undefined from getDefaultBasedOnSchemaType for a required boolean when skip is set', () => {
          const schema: RJSFSchema = { type: 'boolean' };
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
              rootSchema: schema,
              required: true,
            }),
          ).toBeUndefined();
        });

        it('populates false when the flag is omitted', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: {} },
              { schema: requiredBooleanSchema, rootSchema: requiredBooleanSchema, includeUndefinedValues: false },
            ),
          ).toEqual({
            agree: false,
          });
        });

        it('populates false for an unrecognized string value instead of silently skipping', () => {
          // An untyped JS consumer or a deserialized setting can hand in a value the type does not admit
          const misspelled = {
            requiredBooleanDefault: 'populatefalse',
          } as unknown as DefaultFormStateBehavior;
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: misspelled },
              { schema: requiredBooleanSchema, rootSchema: requiredBooleanSchema, includeUndefinedValues: false },
            ),
          ).toEqual({ agree: false });
        });

        it('populates false for a non-string value instead of silently skipping', () => {
          const wrongType = { requiredBooleanDefault: true } as unknown as DefaultFormStateBehavior;
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: wrongType },
              { schema: requiredBooleanSchema, rootSchema: requiredBooleanSchema, includeUndefinedValues: false },
            ),
          ).toEqual({ agree: false });
        });
      });

      describe('an object with an additionalProperties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          additionalProperties: true,
          required: ['requiredProperty'],
          default: {
            foo: 'bar',
          },
        };
        const expected = {
          requiredProperty: 'foo',
          foo: 'bar',
        };

        test('getDefaultFormState', () => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema }, { foo: 'bar' }),
          ).toEqual(expected);
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema }, { foo: 'bar' }),
          ).toEqual(expected);
        });
      });

      describe('an object with an additionalProperties and includeUndefinedValues', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          additionalProperties: {
            type: 'string',
          },
          required: ['requiredProperty'],
          default: {
            foo: 'bar',
          },
        };
        const includeUndefinedValues = true;
        const expected = {
          requiredProperty: 'foo',
          foo: 'bar',
        };

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType(
              { validator: testValidator },
              schema,
              { rootSchema: schema, includeUndefinedValues },
              { foo: 'bar' },
            ),
          ).toEqual(expected);
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults(
              { validator: testValidator },
              schema,
              { rootSchema: schema, includeUndefinedValues },
              { foo: 'bar' },
            ),
          ).toEqual(expected);
        });
      });

      describe('an object with additionalProperties type object with defaults and formdata', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            test: {
              title: 'Test',
              type: 'object',
              properties: {
                foo: {
                  type: 'string',
                },
              },
              additionalProperties: {
                type: 'object',
                properties: {
                  host: {
                    title: 'Host',
                    type: 'string',
                    default: 'localhost',
                  },
                  port: {
                    title: 'Port',
                    type: 'integer',
                    default: 389,
                  },
                },
              },
            },
          },
        };
        const rawFormData = { test: { foo: 'x', newKey: {} } };

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: rawFormData, rootSchema: schema }),
          ).toEqual({
            test: {
              foo: 'x',
              newKey: {
                host: 'localhost',
                port: 389,
              },
            },
          });
        });

        test('computeDefaults', () => {
          expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData })).toEqual({
            test: {
              newKey: {
                host: 'localhost',
                port: 389,
              },
            },
          });
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
          ).toEqual({
            test: {
              newKey: {
                host: 'localhost',
                port: 389,
              },
            },
          });
        });

        test('getObjectDefaults', () => {
          expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData })).toEqual({
            test: {
              newKey: {
                host: 'localhost',
                port: 389,
              },
            },
          });
        });

        describe('an object with schema-level default and renamed additionalProperties key in formData', () => {
          // Regression: when a schema has a top-level `default` that seeds additionalProperties keys,
          // renaming one of those keys in formData should NOT re-inject the stale default key.
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              options: {
                type: 'object',
                title: 'Options',
                additionalProperties: {
                  type: 'object',
                  properties: {
                    option_name: { type: 'string', title: 'Option Name' },
                  },
                },
                default: { efs: { option_name: 'EFS' } },
              },
            },
          };

          test('getDefaultFormState does not re-inject default key when formData has a renamed key', () => {
            const rawFormData = { options: { efsKey: { option_name: 'EFS' } } };
            expect(
              getDefaultFormState({ validator: testValidator }, { schema, formData: rawFormData, rootSchema: schema }),
            ).toEqual({
              options: { efsKey: { option_name: 'EFS' } },
            });
          });

          test('getDefaultFormState seeds default keys when options formData is empty', () => {
            const rawFormData = { options: {} };
            expect(
              getDefaultFormState({ validator: testValidator }, { schema, formData: rawFormData, rootSchema: schema }),
            ).toEqual({
              options: { efs: { option_name: 'EFS' } },
            });
          });

          test('getDefaultFormState seeds default when options is absent from formData', () => {
            expect(
              getDefaultFormState({ validator: testValidator }, { schema, formData: {}, rootSchema: schema }),
            ).toEqual({
              options: { efs: { option_name: 'EFS' } },
            });
          });

          test('getObjectDefaults does not re-inject default key when formData has a renamed key', () => {
            const rawFormData = { options: { efsKey: { option_name: 'EFS' } } };
            // getObjectDefaults only computes schema defaults, not formData values, so efsKey gets {}
            // (the additionalProperties schema has no value defaults). The key point is that the stale
            // schema-level default key 'efs' is NOT present in the result.
            expect(
              getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
            ).toEqual({ options: { efsKey: {} } });
          });
        });

        describe('an object with additionalProperties type object with formdata and no defaults', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              test: {
                title: 'Test',
                type: 'object',
                properties: {
                  foo: {
                    type: 'string',
                  },
                },
                additionalProperties: {
                  type: 'object',
                  properties: {
                    host: {
                      title: 'Host',
                      type: 'string',
                    },
                    port: {
                      title: 'Port',
                      type: 'integer',
                    },
                  },
                },
              },
            },
          };
          const rawFormData = { test: { foo: 'x', newKey: {} } };

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState({ validator: testValidator }, { schema, formData: rawFormData, rootSchema: schema }),
            ).toEqual({
              test: {
                foo: 'x',
                newKey: {},
              },
            });
          });

          test('computeDefaults', () => {
            expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData })).toEqual({
              test: {
                newKey: {},
              },
            });
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
            ).toEqual({
              test: {
                newKey: {},
              },
            });
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
            ).toEqual({
              test: {
                newKey: {},
              },
            });
          });
        });

        describe('an object with additionalProperties type object with no defaults and non-object formdata', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              test: {
                title: 'Test',
                type: 'object',
                properties: {
                  foo: {
                    type: 'string',
                  },
                },
                additionalProperties: {
                  type: 'object',
                  properties: {
                    host: {
                      title: 'Host',
                      type: 'string',
                    },
                    port: {
                      title: 'Port',
                      type: 'integer',
                    },
                  },
                },
              },
            },
          };
          const rawFormData = {};
          const expected = {};

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState({ validator: testValidator }, { schema, formData: rawFormData, rootSchema: schema }),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData })).toEqual(
              expected,
            );
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
            ).toEqual(expected);
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
            ).toEqual(expected);
          });
        });

        describe('an object with deep nested dependencies with formData', () => {
          beforeEach(() => {
            // The mock validator cannot evaluate a dependency's `oneOf`, so it answers each check as the real ones do
            testValidator.setReturnValues({ isValid: asRealValidator });
          });
          afterAll(() => {
            // Reset the testValidator
            if (typeof testValidator.reset === 'function') {
              testValidator?.reset();
            }
          });

          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              nestedObject: {
                type: 'object',
                properties: {
                  first: {
                    type: 'string',
                    enum: ['no', 'yes'],
                    default: 'no',
                  },
                },
                dependencies: {
                  first: {
                    oneOf: [
                      {
                        properties: {
                          first: {
                            enum: ['yes'],
                          },
                          second: {
                            type: 'object',
                            properties: {
                              deeplyNestedThird: {
                                type: 'string',
                                enum: ['before', 'after'],
                                default: 'before',
                              },
                            },
                          },
                        },
                      },
                      {
                        properties: {
                          first: {
                            enum: ['no'],
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          };
          const rawFormData = {
            nestedObject: {
              first: 'yes',
            },
          };

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                {
                  validator: testValidator,
                  defaultFormStateBehavior: {
                    emptyObjectFields: 'populateAllDefaults',
                    allOf: 'skipDefaults',
                    arrayMinItems: {
                      // @ts-expect-error: TS2322, an unknown `populate` value is what this case checks
                      populate: 'populate',
                      mergeExtraDefaults: false,
                    },
                    mergeDefaultsIntoFormData: 'useFormDataIfPresent',
                  },
                },
                { schema, formData: rawFormData, rootSchema: schema, includeUndefinedValues: false },
              ),
            ).toEqual({
              nestedObject: {
                first: 'yes',
                second: {
                  deeplyNestedThird: 'before',
                },
              },
            });
          });

          test('computeDefaults', () => {
            expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData })).toEqual({
              nestedObject: {
                first: 'no',
                second: {
                  deeplyNestedThird: 'before',
                },
              },
            });
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
            ).toEqual({
              nestedObject: {
                first: 'no',
                second: {
                  deeplyNestedThird: 'before',
                },
              },
            });
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, rawFormData }),
            ).toEqual({
              nestedObject: {
                first: 'no',
                second: {
                  deeplyNestedThird: 'before',
                },
              },
            });
          });
        });

        describe('handling an invalid property schema', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              invalidProperty: 'not a valid property value',
            },
          } as RJSFSchema;
          const includeUndefinedValues = 'excludeObjectChildren';
          const expected = {};

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
            ).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
                rootSchema: schema,
                includeUndefinedValues,
              }),
            ).toEqual(expected);
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
            ).toEqual(expected);
          });
        });

        describe('a recursive schema', () => {
          const schema = RECURSIVE_REF;
          // NOTE: defined at L410
          // const includeUndefinedValues = 'excludeObjectChildren';

          test('getDefaultFormState', () => {
            // NOTE: `includeUndefinedValues` is not used L861
            expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
              children: {
                name: '',
              },
              name: '',
            });
          });

          test('computeDefaults', () => {
            // NOTE: `includeUndefinedValues` is not used L1275
            expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual({
              children: {
                name: '',
              },
              name: '',
            });
          });

          test('getDefaultBasedOnSchemaType', () => {
            // NOTE: `includeUndefinedValues` is not used L1598
            expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema })).toBe(
              undefined,
            );
          });

          test('getObjectDefaults', () => {
            // NOTE: `includeUndefinedValues` is not used L1930
            expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual({});
          });
        });

        describe('a recursive schema whose then branch refers back to it', () => {
          const node: RJSFSchema = {
            type: 'object',
            properties: { name: { type: 'string', default: 'n' } },
            if: {},
            then: { properties: { child: { $ref: '#/definitions/node' } } },
          };
          const schema: RJSFSchema = { definitions: { node }, $ref: '#/definitions/node' };

          test('getDefaultFormState stops at the recursion the branch expanded', () => {
            // The recursion is reached through the branch's expanded `$ref`, which the retrieve of the `if` leaves in
            // place for the `$ref` check to stop at
            expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
              name: 'n',
              child: { name: 'n' },
            });
          });
        });

        describe('a recursive schema whose anyOf option refers back to it', () => {
          const nodeWith = (c: RJSFSchema): RJSFSchema => ({
            definitions: {
              node: { type: 'object', properties: { name: { type: 'string', default: 'n' }, c } },
            },
            $ref: '#/definitions/node',
          });
          const ref: RJSFSchema = { $ref: '#/definitions/node' };
          const formData = { c: { c: { c: { c: {} } } } };

          test.each<[string, RJSFSchema]>([
            ['as an option', { anyOf: [ref, { type: 'null' }] }],
            ['as an option of an object', { type: 'object', anyOf: [ref, { properties: { z: { type: 'string' } } }] }],
            ['as a property', ref],
          ])('getDefaultFormState stops where the schema does, whatever the data holds below, %s', (_, c) => {
            const schema = nodeWith(c);
            expect(getDefaultFormState({ validator: testValidator }, { schema, formData, rootSchema: schema })).toEqual(
              {
                name: 'n',
                c: { name: 'n', c: { c: { c: {} } } },
              },
            );
          });
        });

        describe('a schema resolved from a $ref whose then branch is a $ref to a recursive definition', () => {
          const kid: RJSFSchema = {
            type: 'object',
            properties: { tag: { type: 'string', default: 't' }, kid: { $ref: '#/definitions/kid' } },
          };
          const parent: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' } },
            if: {},
            then: { $ref: '#/definitions/kid' },
          };
          const schema: RJSFSchema = {
            definitions: { parent, kid },
            type: 'object',
            properties: { p: { $ref: '#/definitions/parent' } },
          };

          test('getDefaultFormState fills one level of the recursion, as it does for a $ref property', () => {
            expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
              p: { tag: 't', kid: { tag: 't' } },
            });
          });
        });

        describe('a recursive schema whose dependencies entry refers back to it', () => {
          const node: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string', default: 'x' } },
            dependencies: { a: { properties: { child: { $ref: '#/definitions/node' } } } },
          };
          const expected = { a: 'x', child: { a: 'x' } };

          test.each<[string, RJSFSchema, unknown]>([
            ['the root', { definitions: { node }, $ref: '#/definitions/node' }, expected],
            [
              'a property',
              { definitions: { node }, type: 'object', properties: { p: { $ref: '#/definitions/node' } } },
              { p: expected },
            ],
          ])('getDefaultFormState stops at the recursion the entry declares, from %s', (_, schema, defaults) => {
            // The default meets the dependency at every level, so the entry applies wherever the definition is reached
            expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(defaults);
          });
        });

        describe('a branch beside a $ref that uses the definition a second time', () => {
          const Q: RJSFSchema = { type: 'object', properties: { name: { type: 'string', default: 'd' } } };
          const friend: RJSFSchema = { properties: { friend: { $ref: '#/definitions/Q' } } };

          test.each<[string, RJSFSchema]>([
            ['an allOf entry', { allOf: [friend] }],
            ['a then branch', { if: {}, then: friend }],
            ['a dependencies entry', { dependencies: { name: friend } }],
          ])('getDefaultFormState fills in the property %s declares', (_, sibling) => {
            // The branch is not part of the definition, so its `$ref` to the definition is not a recursion to stop at
            const schema: RJSFSchema = {
              definitions: { Q },
              type: 'object',
              properties: { b: { $ref: '#/definitions/Q', ...sibling } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
                { schema, rootSchema: schema },
              ),
            ).toEqual({ b: { name: 'd', friend: { name: 'd' } } });
          });

          it('getDefaultFormState fills in the items an allOf beside the $ref of an array declares', () => {
            // The array's `allOf` is merged by `computeDefaults()` itself rather than by `getObjectDefaults()`, and
            // the same schema written without the `$ref` beside the `allOf` gets these defaults
            const L: RJSFSchema = { type: 'array', minItems: 1, items: {} };
            const schema: RJSFSchema = {
              definitions: { L },
              type: 'object',
              required: ['p'],
              properties: { p: { $ref: '#/definitions/L', allOf: [{ items: { $ref: '#/definitions/L' } }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
                { schema, rootSchema: schema },
              ),
            ).toEqual({ p: [[undefined]] });
          });
        });

        describe('a recursive schema whose if has its properties resolved', () => {
          // Resolving the `if` expands the `$ref` back to the definition in place, so the recursion is reached through
          // the expanded property rather than through the `$ref` the plain schema holds; both pin the same result
          const recursion: RJSFSchema = { $ref: '#/definitions/node' };
          const withDefault = (child: RJSFSchema): RJSFSchema => ({
            type: 'object',
            properties: { name: { type: 'string', default: 'n' }, child },
            default: { child: { child: { name: 'deep' } } },
          });
          const withItems = (items: RJSFSchema): RJSFSchema => ({
            type: 'object',
            properties: { name: { type: 'string', default: 'n' }, kids: { type: 'array', minItems: 1, items } },
            required: ['kids'],
          });
          const rooted = (node: RJSFSchema): RJSFSchema => ({ definitions: { node }, $ref: '#/definitions/node' });
          const defaults = (schema: RJSFSchema, uiSchema?: UiSchema) =>
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, uiSchema });

          test('keeps the parent and own defaults at the recursion, as a $ref to it does', () => {
            const expected = { name: 'n', child: { name: 'n', child: { name: 'deep', child: { name: 'deep' } } } };
            expect(defaults(rooted(withDefault(recursion)))).toEqual(expected);
            expect(defaults(rooted({ ...withDefault(recursion), if: {} }))).toEqual(expected);
          });

          test('takes the ui:initialValue at the recursion, as a $ref to it does', () => {
            const uiSchema: UiSchema = { child: { child: { 'ui:initialValue': { name: 'init' } } } };
            const expected = { name: 'n', child: { name: 'n', child: { name: 'init' } } };
            const node: RJSFSchema = {
              type: 'object',
              properties: { name: { type: 'string', default: 'n' }, child: recursion },
            };
            expect(defaults(rooted(node), uiSchema)).toEqual(expected);
            expect(defaults(rooted({ ...node, if: {} }), uiSchema)).toEqual(expected);
          });

          test('stops at a recursion reached through array items', () => {
            const expected = { name: 'n', kids: [{ name: 'n', kids: [undefined] }] };
            expect(defaults(rooted(withItems(recursion)))).toEqual(expected);
            expect(defaults(rooted({ ...withItems(recursion), if: {} }))).toEqual(expected);
          });

          test('stops at a recursion an allOf around the $ref hides from the $ref check', () => {
            const schema = rooted(withDefault({ allOf: [recursion] }));
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
                { schema, rootSchema: schema },
              ),
            ).toEqual({ name: 'n', child: { name: 'n', child: { name: 'deep', child: { name: 'deep' } } } });
          });

          test('expands a $ref back to the definition whose allOf merged another $ref in once', () => {
            const schema: RJSFSchema = {
              definitions: {
                outer: {
                  allOf: [{ $ref: '#/definitions/inner' }, { properties: { extra: { type: 'string', default: 'e' } } }],
                },
                inner: {
                  type: 'object',
                  properties: { name: { type: 'string', default: 'n' }, back: { $ref: '#/definitions/outer' } },
                },
              },
              type: 'object',
              properties: { a: { $ref: '#/definitions/outer' } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
                { schema, rootSchema: schema },
              ),
            ).toEqual({ a: { name: 'n', extra: 'e', back: { name: 'n', extra: 'e' } } });
          });

          test('stops a recursion under a populated allOf where it stops the same one without it', () => {
            const tags: RJSFSchema = { type: 'array', minItems: 1, items: { $ref: '#/definitions/tags' } };
            const populated = (definition: RJSFSchema) => {
              const schema: RJSFSchema = {
                definitions: { tags: definition },
                type: 'object',
                required: ['t'],
                properties: { t: { $ref: '#/definitions/tags' } },
              };
              return getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
                { schema, rootSchema: schema },
              );
            };
            expect(populated(tags)).toEqual({ t: [[undefined]] });
            expect(populated({ ...tags, allOf: [{ minItems: 1 }] })).toEqual({ t: [[undefined]] });
          });
        });

        describe('a recursive schema whose typed property resolves its way back to it', () => {
          // The property is an object or holds one, so `getObjectDefaults()` is what resolves its `allOf` or `then`,
          // and what expands the `$ref` back to the definition where the `$ref` check cannot see it
          const recursion: RJSFSchema = { $ref: '#/definitions/node' };
          const throughAllOf: RJSFSchema = { type: 'object', allOf: [recursion] };
          const rooted = (node: RJSFSchema): RJSFSchema => ({
            definitions: { node: { type: 'object', ...node } },
            $ref: '#/definitions/node',
          });
          const withChild = (child: RJSFSchema): RJSFSchema =>
            rooted({ properties: { name: { type: 'string', default: 'n' }, child } });
          const defaults = (schema: RJSFSchema, allOf?: 'populateDefaults') =>
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf } },
              { schema, rootSchema: schema },
            );

          test('stops at a recursion reached through the allOf of a property', () => {
            expect(defaults(withChild(throughAllOf), 'populateDefaults')).toEqual({ name: 'n', child: { name: 'n' } });
          });

          test('stops at a recursion reached through the then branch of a property', () => {
            expect(defaults(withChild({ type: 'object', if: {}, then: recursion }))).toEqual({
              name: 'n',
              child: { name: 'n' },
            });
          });

          test('stops at a recursion reached through the allOf of array items', () => {
            const schema = withChild({ type: 'array', minItems: 1, items: throughAllOf });
            expect(defaults(schema, 'populateDefaults')).toEqual({ name: 'n', child: [{ name: 'n', child: [{}] }] });
          });

          test('stops at a recursion reached through the allOf of additionalProperties', () => {
            // The keys come from a default, which names one at the recursion without holding data for it
            const schema: RJSFSchema = {
              ...rooted({ properties: { name: { type: 'string', default: 'n' } }, additionalProperties: throughAllOf }),
              default: { extra: { extra: {} } },
            };
            expect(defaults(schema, 'populateDefaults')).toEqual({ name: 'n', extra: { name: 'n' } });
          });
        });

        describe('a recursive allof schema', () => {
          const schema = RECURSIVE_REF_ALLOF;
          const expected = {
            value: [undefined],
          };

          test('getDefaultFormState', () => {
            expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(
              expected,
            );
          });

          test('getObjectDefaults', () => {
            expect(getObjectDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
          });
        });

        describe('a simple schema and no optional args', () => {
          const schema: RJSFSchema = { type: 'string' };
          const expected = undefined;

          test('getDefaultFormState', () => {
            expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(computeDefaults({ validator: testValidator }, schema)).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema)).toEqual(expected);
          });

          test('getObjectDefaults', () => {
            expect(getObjectDefaults({ validator: testValidator }, schema)).toEqual({});
          });
        });

        describe('an object const value merge with formData', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              localConst: {
                type: 'string',
                const: 'local',
              },
              RootConst: {
                type: 'object',
                properties: {
                  attr1: {
                    type: 'number',
                  },
                  attr2: {
                    type: 'boolean',
                  },
                },
                const: {
                  attr1: 1,
                  attr2: true,
                },
              },
              RootAndLocalConst: {
                type: 'string',
                const: 'FromLocal',
              },
              fromFormData: {
                type: 'string',
              },
            },
            const: {
              RootAndLocalConst: 'FromRoot',
            },
          };
          const rawFormData = {
            fromFormData: 'fromFormData',
          };
          const includeUndefinedValues = false;
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            emptyObjectFields: 'skipDefaults',
          };

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, formData: rawFormData, rootSchema: schema, includeUndefinedValues },
              ),
            ).toEqual({
              localConst: 'local',
              RootConst: {
                attr1: 1,
                attr2: true,
              },
              RootAndLocalConst: 'FromLocal',
              fromFormData: 'fromFormData',
            });
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                rawFormData,
                includeUndefinedValues,
              }),
            ).toEqual({
              localConst: 'local',
              RootConst: {
                attr1: 1,
                attr2: true,
              },
              RootAndLocalConst: 'FromLocal',
            });
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                rawFormData,
                includeUndefinedValues,
              }),
            ).toEqual({
              localConst: 'local',
              RootConst: {
                attr1: 1,
                attr2: true,
              },
              RootAndLocalConst: 'FromLocal',
            });
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                rawFormData,
                includeUndefinedValues,
              }),
            ).toEqual({
              localConst: 'local',
              RootConst: {
                attr1: 1,
                attr2: true,
              },
              RootAndLocalConst: 'FromLocal',
            });
          });

          describe('constAsDefault is never', () => {
            const defaultFormStateBehavior: DefaultFormStateBehavior = {
              emptyObjectFields: 'skipDefaults',
              constAsDefaults: 'never',
            };

            test('getDefaultFormState', () => {
              expect(
                getDefaultFormState(
                  { validator: testValidator, defaultFormStateBehavior },
                  { schema, formData: rawFormData, rootSchema: schema, includeUndefinedValues },
                ),
              ).toEqual({
                fromFormData: 'fromFormData',
              });
            });

            test('computeDefaults', () => {
              expect(
                computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                  rootSchema: schema,
                  rawFormData,
                  includeUndefinedValues,
                }),
              ).toEqual({});
            });

            test('getDefaultBasedOnSchemaType', () => {
              expect(
                getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
                  rootSchema: schema,
                }),
              ).toEqual({});
            });

            test('getObjectDefaults', () => {
              expect(
                getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                  rootSchema: schema,
                }),
              ).toEqual({});
            });
          });
        });
      });

      describe('an object with non valid formData for enum properties', () => {
        beforeEach(() => {
          // The mock validator cannot evaluate a dependency's `oneOf`, so it answers each check as the real ones do
          testValidator.setReturnValues({ isValid: asRealValidator });
        });
        afterAll(() => {
          // Reset the testValidator
          if (typeof testValidator.reset === 'function') {
            testValidator?.reset();
          }
        });

        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            animal: {
              enum: ['Cat', 'Fish'],
            },
          },
          dependencies: {
            animal: {
              oneOf: [
                {
                  properties: {
                    animal: {
                      enum: ['Cat'],
                    },
                    food: {
                      type: 'string',
                      enum: ['meat', 'grass', 'fish'],
                      default: 'meat',
                    },
                  },
                },
                {
                  properties: {
                    animal: {
                      enum: ['Fish'],
                    },
                    food: {
                      type: 'string',
                      enum: ['insect', 'worms'],
                      default: 'worms',
                    },
                    water: {
                      type: 'string',
                      enum: ['lake', 'sea'],
                      default: 'sea',
                    },
                  },
                },
              ],
            },
          },
        };
        const rawFormData = {
          animal: 'Fish',
          food: 'meat',
          water: null,
        };
        const shouldMergeDefaultsIntoFormData = true;

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: rawFormData, rootSchema: schema }),
          ).toEqual({
            animal: 'Fish',
            food: 'worms',
            water: null,
          });
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, {
              rootSchema: schema,
              rawFormData,
              shouldMergeDefaultsIntoFormData,
            }),
          ).toEqual({
            animal: 'Fish',
            food: 'worms',
            water: null,
          });
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              rawFormData,
              shouldMergeDefaultsIntoFormData,
            }),
          ).toEqual({
            animal: 'Fish',
            food: 'meat',
            water: null,
          });
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults({ validator: testValidator }, schema, {
              rootSchema: schema,
              rawFormData,
              shouldMergeDefaultsIntoFormData,
            }),
          ).toEqual({
            animal: 'Fish',
            food: 'meat',
            water: null,
          });
        });

        describe('mergeDefaultsIntoFormData set to "useDefaultIfFormDataUndefined"', () => {
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined',
          };
          const expected = {
            animal: 'Fish',
            food: 'worms',
            water: 'sea',
          };

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, formData: rawFormData, rootSchema: schema },
              ),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                rawFormData,
                shouldMergeDefaultsIntoFormData,
              }),
            ).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                rawFormData,
                shouldMergeDefaultsIntoFormData,
              }),
            ).toEqual({
              animal: 'Fish',
              food: 'meat',
              water: null,
            });
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                rawFormData,
                shouldMergeDefaultsIntoFormData,
              }),
            ).toEqual({
              animal: 'Fish',
              food: 'meat',
              water: null,
            });
          });
        });
      });

      it.each<[string, RJSFSchema]>([
        ['an untyped field', { default: { a: 1 } }],
        [
          'an object field declaring the key',
          { type: 'object', properties: { a: { type: 'number' } }, default: { a: 1 } },
        ],
        [
          'an anyOf/oneOf field',
          {
            oneOf: [{ type: 'string' }, { type: 'object', properties: { a: { type: 'number' } } }],
            default: { a: 1 },
          },
        ],
      ])(
        'fills in a key the data leaves undefined from the default of %s, under useDefaultIfFormDataUndefined',
        (_, p) => {
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
              },
              { schema: { type: 'object', properties: { p } }, formData: { p: { a: undefined, b: 2 } } },
            ),
          ).toEqual({ p: { a: 1, b: 2 } });
        },
      );

      it.each<[string, Record<string, RJSFSchema>, GenericObjectType, GenericObjectType]>([
        ['at the top', { b: ENUM_WITH_DEFAULT }, { b: 'zz' }, { b: 'x' }],
        [
          'one level down',
          { a: { type: 'object', properties: { b: ENUM_WITH_DEFAULT } } },
          { a: { b: 'zz' } },
          { a: { b: 'x' } },
        ],
        [
          'two levels down',
          { a: { type: 'object', properties: { c: { type: 'object', properties: { b: ENUM_WITH_DEFAULT } } } } },
          { a: { c: { b: 'zz' } } },
          { a: { c: { b: 'x' } } },
        ],
      ])(
        'replaces a value its enum no longer offers with the default %s (#5523)',
        (_, properties, formData, expected) => {
          const schema: RJSFSchema = { type: 'object', properties };
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(expected);
        },
      );

      it('replaces an object value its enum no longer offers with the default one level down (#5523)', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            test: { type: 'string', enum: [{ label: 'a' }, { label: 'b' }], default: { label: 'a' } },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: { test: { label: 'z' } } }),
        ).toEqual({ test: { label: 'a' } });
      });

      describe('an object with a valid formData and enum property with default value', () => {
        test('getDefaultFormState', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              test: {
                type: 'string',
                enum: [
                  { label: 'a', value: 'a' },
                  { label: 'b', value: 'b' },
                ],
                default: { label: 'a', value: 'a' },
              },
            },
          };

          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { test: { label: 'b', value: 'b' } } },
            ),
          ).toEqual({
            test: { label: 'b', value: 'b' },
          });
        });
      });

      describe('an enum property wrapped in allOf', () => {
        const COLOR: RJSFSchema = { type: 'string', enum: ['red', 'green', 'blue'] };
        const SHAPE: RJSFSchema = { oneOf: [{ const: { k: 'a' } }, { const: { k: 'b' } }] };
        const KIND: RJSFSchema = {
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { const: { kind: 'a', v: 1 }, properties: { kind: { const: 'a' } } },
            { const: { kind: 'b', v: 1 }, properties: { kind: { const: 'b' } } },
          ],
        };
        const NESTED: RJSFSchema = { type: 'object', properties: { q: { enum: ['a', 'b'], default: 'a' } } };
        const definitions = { Color: COLOR, Shape: SHAPE, Kind: KIND, Nested: NESTED };
        it.each<[string, RJSFSchema, unknown, unknown]>([
          ['keeps a valid value of a $ref', { allOf: [{ $ref: '#/definitions/Color' }] }, 'green', 'green'],
          [
            'keeps a valid value of a $ref with a default',
            { allOf: [{ $ref: '#/definitions/Color' }], default: 'red' },
            'green',
            'green',
          ],
          ['keeps a valid value of an inline enum', { allOf: [COLOR] }, 'green', 'green'],
          [
            'keeps a valid value of an inline enum with a default',
            { allOf: [COLOR], default: 'red' },
            'green',
            'green',
          ],
          [
            'replaces a value outside the enum with the default',
            { allOf: [{ $ref: '#/definitions/Color' }], default: 'red' },
            'purple',
            'red',
          ],
          [
            'keeps a valid value of a oneOf of constants',
            { allOf: [{ oneOf: [{ const: 'red' }, { const: 'green' }] }], default: 'red' },
            'green',
            'green',
          ],
          [
            'keeps a valid value of an enum an allOf picks by a condition on the value',
            { allOf: [{ type: 'string', if: { const: 'x' }, then: { enum: ['x'] }, else: { enum: ['y', 'z'] } }] },
            'x',
            'x',
          ],
          [
            'replaces a value an allOf leaves out of the enum with the default',
            { ...COLOR, allOf: [{ enum: ['red', 'green'] }], default: 'red' },
            'blue',
            'red',
          ],
          [
            'replaces object data outside the enum with the default',
            { allOf: [{ $ref: '#/definitions/Color' }], default: 'red' },
            { x: 1 },
            'red',
          ],
          [
            'keeps a null the enum leaves out rather than filling it with the default, as a plain enum does',
            { allOf: [{ $ref: '#/definitions/Color' }], default: 'red' },
            null,
            null,
          ],
          [
            'keeps a value of an allOf that narrows the enum to one value, as a field declaring one value does',
            { allOf: [{ enum: ['a'] }], default: 'a' },
            'b',
            'b',
          ],
          [
            "replaces a value outside the field's own enum with the default where the allOf narrows it to one value",
            { type: 'string', enum: ['a', 'b'], allOf: [{ enum: ['a'] }], default: 'a' },
            'c',
            'a',
          ],
          [
            "keeps a value of the field's own enum where the allOf narrows it to one value",
            { type: 'string', enum: ['a', 'b'], allOf: [{ enum: ['a'] }], default: 'a' },
            'b',
            'b',
          ],
          [
            'keeps a value outside the enum of a property declared inside the allOf, whose own default skipDefaults skips',
            { allOf: [{ type: 'object', properties: { c: { enum: ['red', 'green'], default: 'red' } } }] },
            { c: 'purple', d: 1 },
            { c: 'purple', d: 1 },
          ],
          [
            "replaces a value outside the enum of a property declared inside the allOf with the field's default",
            { allOf: [{ type: 'object', properties: { c: { enum: ['red', 'green'] } } }], default: { c: 'red' } },
            { c: 'purple' },
            { c: 'red' },
          ],
          [
            "replaces a value outside the oneOf constants of a property declared inside the allOf with the field's default, as the enum does",
            {
              allOf: [{ type: 'object', properties: { c: { oneOf: [{ const: 'red' }, { const: 'green' }] } } }],
              default: { c: 'red' },
            },
            { c: 'purple' },
            { c: 'red' },
          ],
          [
            'keeps a value outside the enum nested in a $ref property declared inside the allOf, whose default skipDefaults skips',
            { allOf: [{ properties: { n: { $ref: '#/definitions/Nested' } } }] },
            { n: { q: 'z' }, d: 1 },
            { n: { q: 'z' }, d: 1 },
          ],
          [
            'keeps a valid value nested in a $ref property declared inside the allOf',
            { allOf: [{ properties: { n: { $ref: '#/definitions/Nested' } } }] },
            { n: { q: 'b' } },
            { n: { q: 'b' } },
          ],
          [
            "keeps a value outside the enum of a property declared inside an object field's allOf, whose own default skipDefaults skips",
            { type: 'object', allOf: [{ properties: { c: { enum: ['red', 'green'], default: 'red' } } }] },
            { c: 'purple', d: 1 },
            { c: 'purple', d: 1 },
          ],
          [
            "replaces a value outside the enum of a property declared inside an object field's allOf with the field's default",
            { type: 'object', allOf: [{ properties: { c: { enum: ['a', 'b'] } } }], default: { c: 'a' } },
            { c: 'z' },
            { c: 'a' },
          ],
          [
            "keeps a value outside the enum nested in object data of a property declared inside an object field's allOf, with no default",
            {
              type: 'object',
              allOf: [{ properties: { c: { type: 'object', properties: { d: { enum: ['a', 'b'] } } } } }],
            },
            { c: { d: 'z' } },
            { c: { d: 'z' } },
          ],
          [
            "drops object data of a property an object field's allOf types as a string",
            { type: 'object', allOf: [{ properties: { c: { type: 'string' } } }] },
            { c: { z: 1 }, d: 1 },
            { d: 1 },
          ],
          [
            "keeps a valid value of a property declared inside an object field's allOf",
            { type: 'object', allOf: [{ properties: { c: { enum: ['red', 'green'], default: 'red' } } }] },
            { c: 'green', d: 1 },
            { c: 'green', d: 1 },
          ],
          [
            'keeps a valid value of a property declared inside the allOf',
            { allOf: [{ type: 'object', properties: { c: { enum: ['red', 'green'], default: 'red' } } }] },
            { c: 'green', d: 1 },
            { c: 'green', d: 1 },
          ],
          [
            "drops object data of a field declared inside a parent's allOf that types it as a string",
            { allOf: [{ properties: { c: { allOf: [{ type: 'string' }] } } }] },
            { c: { z: 1 }, d: 1 },
            { d: 1 },
          ],
          [
            "replaces a value outside the allOf enum of a property declared inside the allOf with the field's default",
            { default: { c: 'red' }, allOf: [{ properties: { c: { allOf: [{ enum: ['red', 'green'] }] } } }] },
            { c: 'purple' },
            { c: 'red' },
          ],
          [
            "replaces a value outside the allOf enum of a property declared inside an object field's allOf with the field's default",
            {
              type: 'object',
              default: { c: 'red' },
              allOf: [{ properties: { c: { allOf: [{ enum: ['red', 'green'] }] } } }],
            },
            { c: 'purple' },
            { c: 'red' },
          ],
          [
            "keeps a value outside the allOf enum of a property declared inside an object field's allOf, with no default",
            { type: 'object', allOf: [{ properties: { c: { allOf: [{ enum: ['red', 'green'] }] } } }] },
            { c: 'purple', d: 1 },
            { c: 'purple', d: 1 },
          ],
          [
            'keeps a null the enum offers',
            { allOf: [{ type: ['string', 'null'], enum: ['red', null] }], default: 'red' },
            null,
            null,
          ],
          [
            "replaces a value outside a oneOf of constants with the field's default, as the field's own oneOf does",
            { allOf: [{ oneOf: [{ const: 'red' }, { const: 'green' }] }], default: 'red' },
            'blue',
            'red',
          ],
          ['keeps a valid value of an inline object-valued select', { allOf: [SHAPE] }, { k: 'b' }, { k: 'b' }],
          [
            'keeps a valid value of an object-valued select through a $ref',
            { allOf: [{ $ref: '#/definitions/Shape' }] },
            { k: 'b' },
            { k: 'b' },
          ],
          [
            'replaces an invalid value of an inline object-valued select with the default',
            { allOf: [SHAPE], default: { k: 'a' } },
            { k: 'z' },
            { k: 'a' },
          ],
          [
            'replaces an invalid value of an object-valued select through a $ref with the default',
            { allOf: [{ $ref: '#/definitions/Shape' }], default: { k: 'a' } },
            { k: 'z' },
            { k: 'a' },
          ],
          [
            "keeps a value of an object-valued select under a discriminator that is an option's constant",
            { allOf: [{ $ref: '#/definitions/Kind' }] },
            { kind: 'b', v: 1 },
            { kind: 'b', v: 1 },
          ],
          [
            "drops object data its discriminator names an option of, which is no option's constant (#6109)",
            { allOf: [{ $ref: '#/definitions/Kind' }] },
            { kind: 'b', v: 9 },
            undefined,
          ],
          ['drops object data an allOf types as a string', { allOf: [{ type: 'string' }] }, { x: 1 }, undefined],
          [
            'keeps object data a condition in the allOf types as an object',
            {
              allOf: [
                {
                  if: { required: ['kind'] },
                  then: { type: 'object', properties: { kind: { type: 'string' } } },
                  else: { type: 'string' },
                },
              ],
            },
            { kind: 'a' },
            { kind: 'a' },
          ],
          [
            'keeps a valid value of an object-valued select a condition in the allOf picks',
            {
              allOf: [
                {
                  if: { properties: { k: { const: 'a' } }, required: ['k'] },
                  then: { oneOf: [{ const: { k: 'a' } }] },
                  else: { oneOf: [{ const: { k: 'b' } }] },
                },
              ],
            },
            { k: 'a' },
            { k: 'a' },
          ],
        ])('%s', (_name, color, value, expected) => {
          const schema: RJSFSchema = { type: 'object', properties: { color }, definitions };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { color: value } }),
          ).toStrictEqual({ color: expected });
        });

        it.each<[string, RJSFSchema, unknown, unknown]>([
          [
            'replaces an invalid value of an object-valued select with the default',
            { allOf: [SHAPE], default: { k: 'a' } },
            { k: 'z' },
            { k: 'a' },
          ],
          [
            'replaces object data an allOf types as a string with the default',
            { allOf: [{ type: 'string' }], default: 'd' },
            { x: 1 },
            'd',
          ],
          [
            'keeps a valid value of an object-valued select',
            { allOf: [SHAPE], default: { k: 'a' } },
            { k: 'b' },
            { k: 'b' },
          ],
        ])('%s once the defaults are generated', (_name, color, value, expected) => {
          const schema: RJSFSchema = { type: 'object', properties: { color }, definitions };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { color: value }, initialDefaultsGenerated: true },
            ),
          ).toStrictEqual({ color: expected });
        });

        it('keeps a null the enum leaves out under populateDefaults too', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { color: { allOf: [{ $ref: '#/definitions/Color' }], default: 'red' } },
            definitions,
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
              { schema, formData: { color: null } },
            ),
          ).toStrictEqual({ color: null });
        });

        it('replaces the data with the const an allOf holds under constAsDefaults always', () => {
          const schema: RJSFSchema = { type: 'object', properties: { color: { allOf: [{ const: 'red' }] } } };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { color: 'blue' } },
            ),
          ).toEqual({ color: 'red' });
        });

        it('replaces the data of a property declared inside the allOf with its const under constAsDefaults always', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { color: { allOf: [{ properties: { c: { const: 'red' } } }] } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { color: { c: 'blue' } } },
            ),
          ).toStrictEqual({ color: { c: 'red' } });
        });

        it("keeps the data of an object field whose allOf's const is no object under constAsDefaults always", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { color: { type: 'object', allOf: [{ const: 'k' }] } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { color: { d: 1 } } },
            ),
          ).toStrictEqual({ color: { d: 1 } });
        });

        it('fills an empty field with the const an allOf holds under constAsDefaults always', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { plain: { const: 'red' }, wrapped: { allOf: [{ const: 'red' }] } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: {} },
            ),
          ).toStrictEqual({ plain: 'red', wrapped: 'red' });
        });

        it.each<[DefaultFormStateBehavior['constAsDefaults'], GenericObjectType]>([
          [undefined, { plain: 'k', wrapped: 'k' }],
          ['skipOneOf', { plain: 'k', wrapped: 'k' }],
          ['never', {}],
        ])(
          'fills an empty field with the const an allOf holds as with its own, constAsDefaults %s',
          (constAsDefaults, expected) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { plain: { const: 'k' }, wrapped: { allOf: [{ const: 'k' }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: constAsDefaults ? { constAsDefaults } : {} },
                { schema, formData: {} },
              ),
            ).toStrictEqual(expected);
          },
        );

        it.each([[[]], [['plain', 'wrapped']]])(
          'fills an empty object field with the object const its allOf holds under constAsDefaults always, as with its own, required %j',
          (required) => {
            const schema: RJSFSchema = {
              type: 'object',
              required,
              properties: {
                plain: { type: 'object', const: { a: 1 } },
                wrapped: { type: 'object', allOf: [{ const: { a: 1 } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: {} },
              ),
            ).toStrictEqual({ plain: { a: 1 }, wrapped: { a: 1 } });
          },
        );

        it.each<[string, RJSFSchema, GenericObjectType, GenericObjectType]>([
          ['drops a key it does not name', { type: 'object' }, { b: 'x' }, { a: 1 }],
          ['keeps the data of a key it names', { type: 'object' }, { a: 2, b: 'x' }, { a: 2 }],
          [
            'fills a property it names that the data lacks',
            { type: 'object', properties: { a: { type: 'number' } } },
            { b: 'x' },
            { a: 1 },
          ],
        ])(
          "%s, for an object field's allOf const under constAsDefaults always as for its own const",
          (_name, field, value, expected) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { own: { ...field, const: { a: 1 } }, wrapped: { ...field, allOf: [{ const: { a: 1 } }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: { own: value, wrapped: value } },
              ),
            ).toStrictEqual({ own: expected, wrapped: expected });
          },
        );

        it.each([false, true])(
          "keeps the data of the keys an untyped field's allOf const names under constAsDefaults always as for its own const, initialDefaultsGenerated %s",
          (initialDefaultsGenerated) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { own: { const: { a: 1 } }, wrapped: { allOf: [{ const: { a: 1 } }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: { own: { a: 2, b: 3 }, wrapped: { a: 2, b: 3 } }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ own: { a: 2 }, wrapped: { a: 2 } });
          },
        );

        it.each<[string, GenericObjectType, GenericObjectType]>([
          ['drops a key it does not name', { a: 'y', extra: 1 }, { a: 'y' }],
          ['fills a property it names that the data lacks', {}, { a: 'x' }],
        ])(
          '%s, for an object const a condition left unmerged holds under constAsDefaults always',
          (_name, formData, expected) => {
            const field: RJSFSchema = {
              type: 'object',
              properties: { a: { type: 'string' } },
              if: { properties: { a: { type: 'string' } } },
              then: { const: { a: 'x' } },
            };
            const schema: RJSFSchema = { type: 'object', properties: { field } };
            expect(
              getDefaultFormState(
                {
                  validator: testValidator,
                  defaultFormStateBehavior: { constAsDefaults: 'always', emptyObjectFields: 'skipEmptyDefaults' },
                },
                { schema, formData: { field: formData } },
              ),
            ).toStrictEqual({ field: expected });
          },
        );

        it("pins the data to an object field's dependencies const on a key only a default fills, beside an allOf", () => {
          const field: RJSFSchema = {
            type: 'object',
            properties: { k: { type: 'string', default: 'd' } },
            allOf: [{ properties: { a: { type: 'number' } } }],
            dependencies: { k: { const: { k: 'd', a: 1 } } },
          };
          const schema: RJSFSchema = { type: 'object', properties: { field } };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { field: { a: 5, b: 6 } } },
            ),
          ).toStrictEqual({ field: { k: 'd', a: 5 } });
        });

        it.each<[string, RJSFSchema]>([
          ['its own', { type: 'string', const: { $data: '1/a' } }],
          ['an allOf', { allOf: [{ type: 'string', const: { $data: '1/a' } }] }],
        ])('keeps the data over an AJV $data const of %s under constAsDefaults always', (_name, b) => {
          const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' }, b } };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { a: 'x', b: 'y' } },
            ),
          ).toStrictEqual({ a: 'x', b: 'y' });
        });

        it.each([false, true])(
          'pins no keys from a dependency option only the data without its defaults matches beside an allOf under constAsDefaults always, initialDefaultsGenerated %s',
          (initialDefaultsGenerated) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                o: {
                  type: 'object',
                  properties: { k: { type: 'string', default: 'b' }, j: { type: 'string', default: 'b' } },
                  allOf: [{ properties: { other: { type: 'string' } } }],
                  dependencies: {
                    k: {
                      anyOf: [
                        { properties: { z: { type: 'string' } }, const: { k: 'b', j: 'b', pinned: 'A' } },
                        { properties: { j: { type: 'string' } } },
                      ],
                    },
                  },
                },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: { o: { other: 'x' } }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ o: { k: 'b', j: 'b', other: 'x' } });
          },
        );

        it.each<[string, RJSFSchema, string]>([
          ['no const', { type: 'string', enum: ['a', 'b'] }, 'b'],
          ['a const', { const: 'a' }, 'a'],
        ])(
          'reads a field whose allOf reaches one definition twice beside a boolean entry and %s under constAsDefaults always',
          (_name, definition, expected) => {
            const schema: RJSFSchema = {
              definitions: { d: definition },
              type: 'object',
              properties: { a: { allOf: [true, { $ref: '#/definitions/d' }, { $ref: '#/definitions/d' }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: { a: 'b' } },
              ),
            ).toStrictEqual({ a: expected });
          },
        );

        it('keeps the data of a field beside an allOf whose const is undefined under constAsDefaults always', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { allOf: [{ type: 'string' }], const: undefined } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { a: 'x' } },
            ),
          ).toStrictEqual({ a: 'x' });
        });

        it.each<[string, RJSFSchema]>([
          ['an object field', { type: 'object', allOf: [{ properties: { c: { enum: ['red', 'green'] } } }] }],
          [
            'an untyped field',
            { allOf: [{ type: 'object', properties: { c: { enum: ['red', 'green'], default: 'red' } } }] },
          ],
        ])('keeps a null the enum of a property declared inside the allOf of %s leaves out', (_name, color) => {
          const schema: RJSFSchema = { type: 'object', properties: { color } };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { color: { c: null, d: 1 } } }),
          ).toStrictEqual({ color: { c: null, d: 1 } });
        });

        it.each([0, false, '', null])('replaces the data with a const of %j under constAsDefaults always', (value) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { plain: { const: value }, wrapped: { allOf: [{ const: value }] } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { plain: 5, wrapped: 5 } },
            ),
          ).toStrictEqual({ plain: value, wrapped: value });
        });

        it.each<[string, GenericObjectType, boolean]>([
          ['a key', { c: undefined }, false],
          ['a key nested one level deeper', { n: { c: undefined } }, false],
          ['a key', { c: undefined }, true],
        ])(
          'keeps %s the user left undefined below an allOf whose enum declares it, initialDefaultsGenerated %s',
          (_name, value, initialDefaultsGenerated) => {
            const enumProperty: RJSFSchema = { properties: { c: { enum: ['a', 'b'] } } };
            const schema: RJSFSchema = {
              type: 'object',
              properties: { obj: { allOf: [{ properties: { ...enumProperty.properties, n: enumProperty } }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { obj: value }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ obj: value });
          },
        );

        it.each([false, true])(
          'keeps a key the user left undefined that an allOf declares through an allOf of its own, initialDefaultsGenerated %s',
          (initialDefaultsGenerated) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { obj: { allOf: [{ properties: { c: { allOf: [{ enum: ['a', 'b'] }] } } }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { obj: { c: undefined } }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ obj: { c: undefined } });
          },
        );

        it.each<[string, RJSFSchema, GenericObjectType]>([
          ['an object field', { type: 'object' }, { extra: { a: 1 } }],
          ['an untyped field', {}, { extra: { a: 1 }, c: 'x' }],
          [
            'an object field, for a value nested in it',
            { type: 'object', additionalProperties: { type: 'object', properties: { n: { type: 'string' } } } },
            { extra: { n: { a: 1 } } },
          ],
        ])(
          "keeps the object data of an extra key its schema can't take beside the allOf of %s once the defaults are generated",
          (_name, field, value) => {
            const o: RJSFSchema = {
              additionalProperties: { type: 'string' },
              allOf: [{ properties: { c: { type: 'string' } } }],
              ...field,
            };
            const schema: RJSFSchema = { type: 'object', properties: { o } };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { o: value }, initialDefaultsGenerated: true },
              ),
            ).toStrictEqual({ o: value });
          },
        );

        it.each<[string, string, boolean, GenericObjectType]>([
          ['keeps', 'zz', false, { c: 'zz' }],
          ['keeps', 'zz', true, { c: 'zz' }],
          ['keeps', 'g', false, { c: 'g' }],
          ['keeps', 'g', true, { c: 'g' }],
        ])(
          '%s a value %j of a key only the allOf of an object taking extra keys declares, as its enum offers it or not, initialDefaultsGenerated %s',
          (_name, value, initialDefaultsGenerated, expected) => {
            const o: RJSFSchema = {
              type: 'object',
              properties: { a: { type: 'string' } },
              additionalProperties: true,
              allOf: [{ properties: { c: { enum: ['r', 'g'] } } }],
            };
            const schema: RJSFSchema = { type: 'object', properties: { o } };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { o: { c: value } }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ o: expected });
          },
        );

        it.each([false, true])(
          'keeps a value the options of an allOf leave out where the field has no default, as a plain enum does, initialDefaultsGenerated %s',
          (initialDefaultsGenerated) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                plain: { type: 'string', enum: ['r', 'g'] },
                wrapped: { allOf: [{ type: 'string', enum: ['r', 'g'] }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { plain: 'zz', wrapped: 'zz' }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ plain: 'zz', wrapped: 'zz' });
          },
        );

        it.each<[RJSFSchema, GenericObjectType, boolean]>(
          [{}, { additionalProperties: true }].flatMap((beside) =>
            [{}, { e: 'q' }].flatMap((value) =>
              [false, true].map((generated): [RJSFSchema, GenericObjectType, boolean] => [beside, value, generated]),
            ),
          ),
        )(
          "fills a key a nested object's allOf declares from the object's default as its own property, beside %j, with %j, initialDefaultsGenerated %s",
          (beside, value, initialDefaultsGenerated) => {
            const c: RJSFSchema = { type: 'string' };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', properties: { c }, default: { c: 'a' }, ...beside },
                wrapped: { type: 'object', allOf: [{ properties: { c } }], default: { c: 'a' }, ...beside },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { own: value, wrapped: value }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ own: { c: 'a', ...value }, wrapped: { c: 'a', ...value } });
          },
        );

        it.each<[string, 'skipDefaults' | 'populateDefaults', unknown, unknown]>([
          ['a property', 'skipDefaults', 'c', 'a'],
          ['a property', 'populateDefaults', 'c', 'a'],
          ['the root', 'skipDefaults', 'c', 'a'],
          ['the root', 'populateDefaults', 'c', 'a'],
          ['a property', 'populateDefaults', 'b', 'b'],
          ['the root', 'skipDefaults', 'b', 'b'],
        ])(
          "gives %s whose allOf narrows its own enum to one value, under allOf %s, %j the outcome %j by the field's own options",
          (where, allOf, value, expected) => {
            const w: RJSFSchema = { enum: ['a', 'b'], allOf: [{ enum: ['a'] }], default: 'a' };
            const options = { validator: testValidator, defaultFormStateBehavior: { allOf } };
            const result =
              where === 'the root'
                ? getDefaultFormState(options, { schema: w, formData: value })
                : getDefaultFormState(options, {
                    schema: { type: 'object', properties: { w } },
                    formData: { w: value },
                  });
            expect(result).toStrictEqual(where === 'the root' ? expected : { w: expected });
          },
        );

        it("fills a key an object's allOf requires through its fold as required under populateRequiredDefaults, without the defaults the allOf nests in it", () => {
          const b: RJSFSchema = {
            type: 'object',
            required: ['c'],
            properties: { c: { type: 'string', default: 'z' } },
          };
          const zz: RJSFSchema = { type: 'string' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              own: { type: 'object', required: ['zz', 'b'], properties: { zz, b }, default: { b: {} } },
              wrapped: {
                type: 'object',
                required: ['zz'],
                properties: { zz },
                default: { b: {} },
                allOf: [{ required: ['b'], properties: { b } }],
              },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
              { schema, formData: { own: {}, wrapped: {} } },
            ),
          ).toStrictEqual({ own: { b: { c: 'z' } }, wrapped: { b: {} } });
        });

        it.each<[DefaultFormStateBehavior]>([
          [{ constAsDefaults: 'always' }],
          [{ emptyObjectFields: 'populateRequiredDefaults' }],
          [{ emptyObjectFields: 'skipDefaults' }],
        ])(
          "fills a key the data lacks with the const of an object's allOf property, as of its own, under %j",
          (behavior) => {
            const a: RJSFSchema = { const: 'c' };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', properties: { a } },
                wrapped: { type: 'object', allOf: [{ properties: { a } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: behavior },
                { schema, formData: { own: {}, wrapped: {} } },
              ),
            ).toStrictEqual({ own: { a: 'c' }, wrapped: { a: 'c' } });
          },
        );

        it("keeps a key an object's allOf declares that the data holds as undefined under useDefaultIfFormDataUndefined where only the allOf gives it a default", () => {
          const a: RJSFSchema = { enum: ['x', 'y'], default: 'x' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              own: { type: 'object', properties: { a } },
              wrapped: { type: 'object', allOf: [{ properties: { a } }] },
            },
          };
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
              },
              { schema, formData: { own: { a: undefined }, wrapped: { a: undefined } } },
            ),
          ).toStrictEqual({ own: { a: 'x' }, wrapped: { a: undefined } });
        });

        it.each([false, true])(
          "matches a key an object's allOf declares that an object const pins, at any depth, taking the const over its own default, initialDefaultsGenerated %s",
          (initialDefaultsGenerated) => {
            const c: RJSFSchema = { enum: ['a', 'b'], default: 'a' };
            const d: RJSFSchema = { type: 'object', properties: { d: c } };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', allOf: [{ const: { c: 'b', n: { d: 'a' } } }], properties: { c, n: d } },
                wrapped: { type: 'object', allOf: [{ const: { c: 'b', n: { d: 'a' } } }, { properties: { c, n: d } }] },
              },
            };
            const value = { c: 'zz', n: { d: 'zz' } };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: { own: value, wrapped: value }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ own: { c: 'b', n: { d: 'a' } }, wrapped: { c: 'b', n: { d: 'a' } } });
          },
        );

        describe.each<[string, RJSFSchema]>([
          ['the enum', { enum: ['red', 'green'] }],
          ['the anyOf constants', { anyOf: [{ const: 'red' }, { const: 'green' }] }],
          ['the oneOf constants', { oneOf: [{ const: 'red' }, { const: 'green' }] }],
        ])('%s', (list, options) => {
          it.each<[string, DefaultFormStateBehavior, string | number | null, string]>([
            ["the property's own", {}, 'red', 'green'],
            ["the object's under ancestorWins", { nestedDefaultsPrecedence: 'ancestorWins' }, 'red', 'red'],
            [
              "the property's own under ancestorWins where its type can't hold the object's number",
              { nestedDefaultsPrecedence: 'ancestorWins' },
              5,
              'green',
            ],
            [
              "the property's own under ancestorWins where its type can't hold the object's null",
              { nestedDefaultsPrecedence: 'ancestorWins' },
              null,
              'green',
            ],
          ])(
            `replaces a value outside ${list} of a key an object's allOf declares with the object's default, where its own property takes %s default`,
            (_name, behavior, objectDefault, expected) => {
              const c: RJSFSchema = { type: 'string', ...options, default: 'green' };
              const schema: RJSFSchema = {
                type: 'object',
                properties: {
                  own: { type: 'object', default: { c: objectDefault }, properties: { c } },
                  wrapped: { type: 'object', default: { c: objectDefault }, allOf: [{ properties: { c } }] },
                },
              };
              expect(
                getDefaultFormState(
                  { validator: testValidator, defaultFormStateBehavior: behavior },
                  { schema, formData: { own: { c: 'zz' }, wrapped: { c: 'zz' } } },
                ),
              ).toStrictEqual({ own: { c: expected }, wrapped: { c: objectDefault } });
            },
          );
        });

        it.each<[string, DefaultFormStateBehavior, boolean, RJSFSchema]>([
          ['anyOf', {}, false, {}],
          ['oneOf', {}, false, {}],
          ['anyOf', {}, true, {}],
          ['anyOf', { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' }, false, {}],
          ['anyOf', {}, false, { enum: ['red', 'green'] }],
          ['oneOf', {}, true, { enum: ['red', 'green'] }],
        ])(
          "replaces a value the %s constants of a property don't offer with its default, and keeps it for a key an object's allOf declares, whose own default skipDefaults skips, under %j, initialDefaultsGenerated %s, beside %j",
          (keyword, behavior, initialDefaultsGenerated, beside) => {
            const c: RJSFSchema = {
              type: 'string',
              ...beside,
              [keyword]: [{ const: 'red' }, { const: 'green' }],
              default: 'green',
            };
            const nested: RJSFSchema = { type: 'object', properties: { c } };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', properties: { c, x: nested } },
                wrapped: { type: 'object', allOf: [{ properties: { c, x: nested } }] },
              },
            };
            const value = { c: 'zz', x: { c: 'zz' } };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: behavior },
                { schema, formData: { own: value, wrapped: value }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ own: { c: 'green', x: { c: 'green' } }, wrapped: value });
          },
        );

        describe.each<[string, RJSFSchema]>([
          ['an enum', { type: 'string', enum: ['red', 'green'] }],
          ['a oneOf of constants', { type: 'string', oneOf: [{ const: 'red' }, { const: 'green' }] }],
          ['an anyOf of constants', { type: 'string', anyOf: [{ const: 'red' }, { const: 'green' }] }],
          ['an allOf enum', { allOf: [{ type: 'string', enum: ['red', 'green'] }] }],
        ])('a value %s offers none of', (_list, list) => {
          it.each<DefaultFormStateBehavior['allOf']>([undefined, 'populateDefaults', 'skipDefaults'])(
            'is kept with no default, at the root as for a property, under allOf %s',
            (allOf) => {
              const context = { validator: testValidator, defaultFormStateBehavior: { allOf } };
              const property: RJSFSchema = { type: 'object', properties: { c: list } };
              expect(getDefaultFormState(context, { schema: list, formData: 'zz' })).toBe('zz');
              expect(getDefaultFormState(context, { schema: property, formData: { c: 'zz' } })).toStrictEqual({
                c: 'zz',
              });
            },
          );

          it("is replaced by the field's default, at the root as for a property", () => {
            const withDefault: RJSFSchema = { ...list, default: 'green' };
            const property: RJSFSchema = { type: 'object', properties: { c: withDefault } };
            const context = { validator: testValidator };
            expect(getDefaultFormState(context, { schema: withDefault, formData: 'zz' })).toBe('green');
            expect(getDefaultFormState(context, { schema: property, formData: { c: 'zz' } })).toStrictEqual({
              c: 'green',
            });
          });
        });

        it.each<[string, RJSFSchema]>([
          ['a number', { type: 'number' }],
          ['an integer', { type: 'integer' }],
          ['an untyped', {}],
        ])(
          'keeps a NaN %s field with no default holds, at the root as for a property and an array item',
          (_, field) => {
            const context = { validator: testValidator };
            for (const initialDefaultsGenerated of [false, true]) {
              expect(
                getDefaultFormState(context, { schema: field, formData: NaN, initialDefaultsGenerated }),
              ).toBeNaN();
              expect(
                getDefaultFormState(context, {
                  schema: { type: 'object', properties: { n: field } },
                  formData: { n: NaN },
                  initialDefaultsGenerated,
                }),
              ).toStrictEqual({ n: NaN });
              expect(
                getDefaultFormState(context, {
                  schema: { type: 'array', items: field },
                  formData: [NaN],
                  initialDefaultsGenerated,
                }),
              ).toStrictEqual([NaN]);
            }
            expect(getDefaultFormState(context, { schema: { ...field, default: 2 }, formData: NaN })).toBe(2);
          },
        );

        it("replaces a value the $ref'd constants of a property don't offer with its default, and keeps it for a key an object's allOf declares, whose own default skipDefaults skips", () => {
          const c: RJSFSchema = {
            type: 'string',
            anyOf: [{ $ref: '#/definitions/Red' }, { $ref: '#/definitions/Green' }],
            default: 'green',
          };
          const schema: RJSFSchema = {
            type: 'object',
            definitions: { Red: { const: 'red' }, Green: { const: 'green' } },
            properties: {
              own: { type: 'object', properties: { c } },
              wrapped: { type: 'object', allOf: [{ properties: { c } }] },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { own: { c: 'zz' }, wrapped: { c: 'zz' } } },
            ),
          ).toStrictEqual({ own: { c: 'green' }, wrapped: { c: 'zz' } });
        });

        it.each<[string, RJSFSchema]>([
          ['an enum beside options that are no constants', { enum: ['red', 'green'], anyOf: [{ maxLength: 9 }] }],
          ['object constants', { type: 'object', anyOf: [{ const: { k: 1 } }, { const: { k: 2 } }] }],
        ])(
          "replaces a value a property rejects with its default where it has %s, and drops object data or keeps any other value for a key only an object's allOf declares, whose own default skipDefaults skips",
          (name, options) => {
            const objectValued = name === 'object constants';
            const c: RJSFSchema = { ...options, default: objectValued ? { k: 1 } : 'green' };
            const value = objectValued ? { k: 9 } : 'zz';
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', properties: { c } },
                wrapped: { type: 'object', allOf: [{ properties: { c } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { own: { c: value }, wrapped: { c: value } } },
              ),
            ).toStrictEqual({ own: { c: c.default }, wrapped: objectValued ? {} : { c: value } });
          },
        );

        it.each<[string, RJSFSchema, unknown]>([
          [
            'an enum of objects',
            {
              type: 'object',
              properties: { x: { type: 'number', default: 1 }, y: { type: 'string' } },
              enum: [
                { x: 1, y: 'p' },
                { x: 2, y: 'q' },
              ],
              default: { y: 'p' },
            },
            'z',
          ],
          ['an untyped enum of objects', { enum: [{ y: 'p' }, { y: 'q' }], default: { y: 'p' } }, 5],
          ['an enum of a string and an object', { enum: ['p', { y: 'p' }], default: 'p' }, 'z'],
          [
            'an enum of arrays',
            { type: 'array', items: { type: 'string' }, enum: [['p'], ['q']], default: ['p'] },
            ['z'],
          ],
        ])(
          "keeps a value of another type that a key an object's allOf declares with %s doesn't offer, as for its own property",
          (_, c, value) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', properties: { c } },
                wrapped: { type: 'object', allOf: [{ properties: { c } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { own: { c: value }, wrapped: { c: value } } },
              ),
            ).toStrictEqual({ own: { c: value }, wrapped: { c: value } });
          },
        );

        it("gives an untyped field's allOf key the field's default under ancestorWins where its value is rejected, as for a typed one", () => {
          const c: RJSFSchema = { enum: ['a', 'b'], default: 'a' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              typed: { type: 'object', default: { c: 'b' }, allOf: [{ properties: { c } }] },
              untyped: { default: { c: 'b' }, allOf: [{ properties: { c } }] },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { nestedDefaultsPrecedence: 'ancestorWins' } },
              { schema, formData: { typed: { c: 'z' }, untyped: { c: 'z' } } },
            ),
          ).toStrictEqual({ typed: { c: 'b' }, untyped: { c: 'b' } });
        });

        it.each<[string, RJSFSchema]>([
          ['options of other types', { anyOf: [{ type: 'string' }, { type: 'number' }] }],
          ['a type list that takes it whole', { type: ['string', 'object'] }],
        ])(
          "gives a nested value an untyped field's allOf rejects the field's object default where it has %s, as where it has none",
          (_, keywords) => {
            const allOf: RJSFSchema[] = [{ properties: { c: { enum: ['a', 'b'] } } }];
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                plain: { allOf, default: { c: 'a' } },
                w: { ...keywords, allOf, default: { c: 'a' } },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { plain: { c: 'z' }, w: { c: 'z' } } },
              ),
            ).toStrictEqual({ plain: { c: 'a' }, w: { c: 'a' } });
          },
        );

        it("gives a nested value an untyped field's allOf rejects the default its object gives it where it has options of other types, as where it has none", () => {
          const allOf: RJSFSchema[] = [{ properties: { c: { enum: ['a', 'b'] } } }];
          const schema: RJSFSchema = {
            type: 'object',
            default: { plain: { c: 'b' }, w: { c: 'b' } },
            properties: { plain: { allOf }, w: { anyOf: [{ type: 'string' }, { type: 'number' }], allOf } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { plain: { c: 'z' }, w: { c: 'z' } } },
            ),
          ).toStrictEqual({ plain: { c: 'b' }, w: { c: 'b' } });
        });

        it("keeps a value the $ref'd constants of an untyped field's allOf key don't offer, as for a typed one", () => {
          const c: RJSFSchema = {
            anyOf: [{ $ref: '#/definitions/Red' }, { $ref: '#/definitions/Green' }],
            default: 'green',
          };
          const schema: RJSFSchema = {
            type: 'object',
            definitions: { Red: { const: 'red' }, Green: { const: 'green' } },
            properties: {
              typed: { type: 'object', allOf: [{ properties: { c } }] },
              untyped: { allOf: [{ properties: { c } }] },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { typed: { c: 'zz' }, untyped: { c: 'zz' } } },
            ),
          ).toStrictEqual({ typed: { c: 'zz' }, untyped: { c: 'zz' } });
        });

        it.each<DefaultFormStateBehavior['emptyObjectFields']>(['skipDefaults', 'populateRequiredDefaults'])(
          "fills the null of a key an object's allOf declares inside the object's default for it under %s, as for its own property",
          (emptyObjectFields) => {
            const n: RJSFSchema = { type: 'object', properties: { z: { type: 'null' }, a: { type: 'number' } } };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', default: { n: {} }, properties: { n } },
                wrapped: { type: 'object', default: { n: {} }, allOf: [{ properties: { n } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
                { schema, formData: { own: {}, wrapped: {} } },
              ),
            ).toStrictEqual({ own: { n: { z: null } }, wrapped: { n: { z: null } } });
          },
        );

        it("gives a nullable key an object's allOf requires the object's default over its null, as its own property", () => {
          const c: RJSFSchema = { type: 'null' };
          const schema: RJSFSchema = {
            type: 'object',
            required: ['own', 'wrapped'],
            properties: {
              own: { type: 'object', default: { c: 'x' }, required: ['c'], properties: { c } },
              wrapped: { type: 'object', default: { c: 'x' }, allOf: [{ required: ['c'], properties: { c } }] },
            },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toStrictEqual({
            own: { c: 'x' },
            wrapped: { c: 'x' },
          });
        });

        it.each<[RJSFSchema, string]>([
          [{ const: 'q' }, 'q'],
          [{ type: 'string' }, 'r'],
        ])(
          "keeps a key an object's allOf declares that the data holds beside an object const that doesn't name it, as its own property %j",
          (c, expected) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', allOf: [{ const: { a: 1 } }], properties: { c } },
                wrapped: { type: 'object', allOf: [{ const: { a: 1 } }, { properties: { c } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: { own: { c: 'r', a: 1 }, wrapped: { c: 'r', a: 1 } } },
              ),
            ).toStrictEqual({ own: { c: expected, a: 1 }, wrapped: { c: expected, a: 1 } });
          },
        );

        it("keeps the null fill of a key only an unmerged then declares that the object's default names", () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['w'],
            properties: {
              w: {
                type: 'object',
                default: { c: 'x' },
                if: true,
                then: { required: ['c'], properties: { c: { type: 'null' } } },
              },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
              { schema, formData: {} },
            ),
          ).toStrictEqual({ w: { c: null } });
        });

        it.each([false, true])(
          'keeps the data of an object whose properties are null, beside an allOf or not, with constAsDefaults always %s',
          (always) => {
            const plain: RJSFSchema = { type: 'object' };
            const withAllOf: RJSFSchema = { type: 'object', allOf: [{ properties: { k: { type: 'string' } } }] };
            // Generated schemas can hold a `properties: null` no JSON Schema type allows
            Reflect.set(plain, 'properties', null);
            Reflect.set(withAllOf, 'properties', null);
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: always ? { constAsDefaults: 'always' as const } : undefined,
            };
            expect(getDefaultFormState(context, { schema: plain, formData: { x: 1 } })).toStrictEqual({ x: 1 });
            expect(getDefaultFormState(context, { schema: withAllOf, formData: { x: 1 } })).toStrictEqual({ x: 1 });
          },
        );

        it.each<[string, RJSFSchema]>([
          [
            'typed, its options in an allOf',
            { type: 'object', allOf: [{ enum: [{ a: 1 }, { a: 2 }] }], default: { a: 1 } },
          ],
          ['untyped, its options in an allOf', { allOf: [{ enum: [{ a: 1 }, { a: 2 }] }], default: { a: 1 } }],
          ['its options its own', { type: 'object', enum: [{ a: 1 }, { a: 2 }], default: { a: 1 } }],
        ])("replaces object data a select over object constants doesn't offer with its default, %s", (_name, o) => {
          const schema: RJSFSchema = { type: 'object', properties: { o } };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { o: { a: 3 } } }),
          ).toStrictEqual({ o: { a: 1 } });
        });

        it.each<[string, RJSFSchema]>([
          ['through an allOf $ref', { allOf: [{ $ref: '#/definitions/E' }], default: { a: 1 } }],
          ['of its own', { type: 'object', enum: [{ a: 1 }, { b: 2 }], default: { a: 1 } }],
        ])(
          "gives a select over object constants its own default unblended with an ancestor's, its options %s",
          (_name, o) => {
            const schema: RJSFSchema = {
              type: 'object',
              default: { o: { b: 2 } },
              properties: { o },
              definitions: { E: { type: 'object', enum: [{ a: 1 }, { b: 2 }] } },
            };
            expect(getDefaultFormState({ validator: testValidator }, { schema })).toStrictEqual({ o: { a: 1 } });
          },
        );

        it("keeps the data's key order for a key only an object's allOf declares beside a key its allOf const names", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              o: { type: 'object', allOf: [{ const: { a: 1 } }, { properties: { k: { type: 'string' } } }] },
            },
          };
          const defaults = getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
            { schema, formData: { o: { a: 1, k: 'v' } } },
          );
          expect(defaults).toStrictEqual({ o: { a: 1, k: 'v' } });
          expect(isObject(defaults) && isObject(defaults.o) ? Object.keys(defaults.o) : []).toStrictEqual(['a', 'k']);
        });

        it("leaves out a key an object's allOf declares beside an object const that doesn't name it, as its own property, whose own const it is (#6116)", () => {
          const b: RJSFSchema = { const: 'q' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              own: { type: 'object', allOf: [{ const: { a: 1 } }], properties: { b } },
              wrapped: { type: 'object', allOf: [{ const: { a: 1 } }, { properties: { b } }] },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { own: {}, wrapped: {} } },
            ),
          ).toStrictEqual({ own: { a: 1 }, wrapped: { a: 1 } });
        });

        it("fills a key an object's allOf declares with a boolean schema from the object's default, as its own", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              own: { type: 'object', default: { t: 5 }, properties: { t: true } },
              wrapped: { type: 'object', default: { t: 5 }, allOf: [{ properties: { t: true } }] },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { own: {}, wrapped: {} } }),
          ).toStrictEqual({ own: { t: 5 }, wrapped: { t: 5 } });
        });

        it("folds the object's default for a key its allOf declares through that property, without the defaults the allOf nests in it", () => {
          const o: RJSFSchema = { type: 'object', properties: { y: { type: 'string', default: 'Y' } } };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              own: { type: 'object', default: { o: { x: 1 } }, properties: { o } },
              wrapped: { type: 'object', default: { o: { x: 1 } }, allOf: [{ properties: { o } }] },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { own: {}, wrapped: {} } }),
          ).toStrictEqual({ own: { o: { y: 'Y' } }, wrapped: {} });
        });

        it.each<[string, GenericObjectType, DefaultFormStateBehavior, unknown, unknown]>([
          ['skipDefaults', {}, {}, 'q', 'p'],
          ['skipDefaults', { k: 'z' }, {}, 'q', 'p'],
          ['populateDefaults', {}, { allOf: 'populateDefaults' }, 'p', 'p'],
          ['ancestorWins', {}, { nestedDefaultsPrecedence: 'ancestorWins' }, 'q', 'q'],
        ])(
          "gives a key only an object's allOf declares the object's default over its own under %s, with %j",
          (_name, value, defaultFormStateBehavior, wrapped, own) => {
            const k: RJSFSchema = { enum: ['p', 'q'], default: 'p' };
            const o: RJSFSchema = { type: 'object', additionalProperties: true, default: { k: 'q' } };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { ...o, properties: { k } },
                wrapped: { ...o, allOf: [{ properties: { k } }] },
                untyped: { default: { k: 'q' }, allOf: [{ properties: { k } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, formData: { own: value, wrapped: value, untyped: value } },
              ),
            ).toStrictEqual({ own: { k: own }, wrapped: { k: wrapped }, untyped: { k: wrapped } });
          },
        );

        it.each<[string, GenericObjectType, DefaultFormStateBehavior]>([
          ['skipDefaults', { k: {} }, {}],
          ['populateDefaults', { k: { y: 'Y', n: [1] } }, { allOf: 'populateDefaults' }],
        ])(
          "gives a key only an object's allOf declares the defaults nested in that allOf under %s as %j",
          (_name, wrapped, defaultFormStateBehavior) => {
            const k: RJSFSchema = {
              type: 'object',
              properties: {
                y: { type: 'string', default: 'Y' },
                n: { type: 'array', minItems: 1, items: { default: 1 } },
              },
            };
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', properties: { k } },
                wrapped: { type: 'object', allOf: [{ properties: { k } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, formData: { own: { k: {} }, wrapped: { k: {} } } },
              ),
            ).toStrictEqual({ own: { k: { y: 'Y', n: [1] } }, wrapped });
          },
        );

        it("leaves an array key only an object's allOf declares as the object's default gives it under skipDefaults, without padding it to its minItems, as below an untyped field's allOf", () => {
          const allOf: RJSFSchema[] = [
            { properties: { arr: { type: 'array', minItems: 2, items: { type: 'string', default: 'i' } } } },
          ];
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              typed: { type: 'object', default: { arr: [] }, allOf },
              untyped: { default: { arr: [] }, allOf },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { typed: {}, untyped: {} } }),
          ).toStrictEqual({ typed: { arr: [] }, untyped: { arr: [] } });
        });

        it("leaves a required boolean of a key only an object's allOf declares unfilled under skipDefaults, typed or not, where the object's own property fills it", () => {
          const schema: RJSFSchema = {
            definitions: {
              Model: {
                type: 'object',
                properties: { a: { type: 'object', required: ['flag'], properties: { flag: { type: 'boolean' } } } },
              },
            },
            type: 'object',
            properties: {
              own: { $ref: '#/definitions/Model' },
              typed: { type: 'object', allOf: [{ $ref: '#/definitions/Model' }] },
              untyped: { allOf: [{ $ref: '#/definitions/Model' }] },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { own: { a: {} }, typed: { a: {} }, untyped: { a: {} } } },
            ),
          ).toStrictEqual({ own: { a: { flag: false } }, typed: { a: {} }, untyped: { a: {} } });
        });

        it.each<[string, DefaultFormStateBehavior, string]>([
          ['deepest-wins', {}, 'own'],
          ['ancestorWins', { nestedDefaultsPrecedence: 'ancestorWins' }, 'parent'],
        ])(
          'gives a nested value a field with options rejects its own default over the inherited one under %s, as a field without options',
          (_name, defaultFormStateBehavior, expected) => {
            const o: RJSFSchema = {
              default: { k: 'own' },
              allOf: [{ properties: { k: { enum: ['a', 'own', 'parent'] } } }],
            };
            const schema: RJSFSchema = {
              type: 'object',
              default: { plain: { k: 'parent' }, w: { k: 'parent' } },
              properties: { plain: o, w: { ...o, anyOf: [{ type: 'string' }, { type: 'number' }] } },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, formData: { plain: { k: 'z' }, w: { k: 'z' } } },
              ),
            ).toStrictEqual({ plain: { k: expected }, w: { k: expected } });
          },
        );

        it.each(['populateRequiredDefaults', 'skipDefaults'] as const)(
          'adds an optional property whose allOf holds a const as one with its own, under emptyObjectFields %s',
          (emptyObjectFields) => {
            const schema: RJSFSchema = {
              type: 'object',
              definitions: { K: { const: 'a' } },
              properties: {
                own: { type: 'string', const: 'a' },
                wrapped: { type: 'string', allOf: [{ const: 'a' }] },
                ref: { $ref: '#/definitions/K' },
                wrappedRef: { allOf: [{ $ref: '#/definitions/K' }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
                { schema, formData: {} },
              ),
            ).toStrictEqual({ own: 'a', wrapped: 'a', ref: 'a', wrappedRef: 'a' });
          },
        );

        it.each<[GenericObjectType, GenericObjectType]>([
          [{}, {}],
          [{ c: 'z' }, { c: 'z' }],
        ])(
          "reads a key the merge leaves out of an object's allOf beside additionalProperties false as an extra key, with %j",
          (value, expected) => {
            const w: RJSFSchema = {
              type: 'object',
              additionalProperties: false,
              default: { c: 'b' },
              allOf: [{ properties: { c: { type: 'string', enum: ['a', 'b'], default: 'a' } } }],
            };
            const schema: RJSFSchema = { type: 'object', properties: { w } };
            expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { w: value } })).toStrictEqual(
              { w: expected },
            );
          },
        );

        it.each<[string, RJSFSchema, RJSFSchema, string | null]>([
          [
            'keeps it beside its own null default, which skipDefaults skips',
            { enum: ['red', 'green', null], default: null },
            {},
            'purple',
          ],
          [
            "replaces it with the object's null default",
            { enum: ['red', 'green', null] },
            { default: { c: null } },
            null,
          ],
        ])("%s, for a value outside the enum of a key an object's allOf declares", (_name, c, field, expected) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { color: { ...field, allOf: [{ type: 'object', properties: { c } }] } },
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { color: { c: 'purple' } } }),
          ).toStrictEqual({ color: { c: expected } });
        });

        it("fills a key an object's allOf declares that the data holds as undefined from the object's default under useDefaultIfFormDataUndefined, as its own property", () => {
          const c: RJSFSchema = { type: 'string' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              own: { type: 'object', default: { c: 'D' }, properties: { c } },
              wrapped: { type: 'object', default: { c: 'D' }, allOf: [{ properties: { c } }] },
            },
          };
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
              },
              { schema, formData: { own: { c: undefined }, wrapped: { c: undefined } } },
            ),
          ).toStrictEqual({ own: { c: 'D' }, wrapped: { c: 'D' } });
        });

        it("fills a key an object's allOf requires from the object's default under populateRequiredDefaults, as its own required property", () => {
          const properties: Record<string, RJSFSchema> = { c: { type: 'string' }, d: { type: 'string' } };
          const schema: RJSFSchema = {
            type: 'object',
            required: ['own', 'wrapped'],
            properties: {
              own: { type: 'object', default: { c: 'x', d: 'y' }, required: ['c'], properties },
              wrapped: { type: 'object', default: { c: 'x', d: 'y' }, allOf: [{ required: ['c'], properties }] },
            },
          };
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' },
              },
              { schema, formData: {} },
            ),
          ).toStrictEqual({ own: { c: 'x' }, wrapped: { c: 'x' } });
        });

        it.each<[RJSFSchema, unknown, boolean]>([
          [{ enum: ['a', 'b'] }, 'z', false],
          [{ enum: ['a', 'b'] }, 'z', true],
          [{ enum: ['a', 'b'], default: 'a' }, 'a', false],
          [{ enum: ['a', 'b'], default: 'a' }, 'a', true],
        ])(
          "keeps a value outside the enum of a key a nested object's allOf declares, as %j, where the object's own property takes %j, initialDefaultsGenerated %s",
          (c, expected, initialDefaultsGenerated) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                own: { type: 'object', properties: { c } },
                wrapped: { type: 'object', allOf: [{ properties: { c } }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                {
                  schema,
                  formData: { own: { c: 'z', d: 1 }, wrapped: { c: 'z', d: 1 } },
                  initialDefaultsGenerated,
                },
              ),
            ).toStrictEqual({ own: { c: expected, d: 1 }, wrapped: { c: 'z', d: 1 } });
          },
        );

        it.each<[string, RJSFSchema]>([
          ['without an allOf', {}],
          ['beside an unrelated allOf', { allOf: [{ title: 'x' }] }],
        ])('matches no key only an unmerged then declares %s, see #5816', (_name, beside) => {
          const o: RJSFSchema = {
            type: 'object',
            properties: { k: { type: 'string' } },
            if: { properties: { k: { const: 'x' } } },
            then: { properties: { c: { enum: ['red', 'green'] } } },
            ...beside,
          };
          const schema: RJSFSchema = { type: 'object', properties: { o } };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
              { schema, formData: { o: { k: 'x', c: 'blue' } } },
            ),
          ).toStrictEqual({ o: { k: 'x', c: 'blue' } });
        });

        it.each<[GenericObjectType, boolean, GenericObjectType]>([
          [{}, false, { a: 'x' }],
          [{ a: 'y' }, false, { a: 'y' }],
          [{ a: 'y' }, true, { a: 'y' }],
          [{ a: 'z' }, false, { a: 'x' }],
          [{ a: 'z' }, true, { a: 'x' }],
        ])(
          "reads a key an object's allOf declares by that property whether its value comes from the data %j or the default, initialDefaultsGenerated %s",
          (value, initialDefaultsGenerated, expected) => {
            const o: RJSFSchema = {
              type: 'object',
              additionalProperties: { type: 'number' },
              default: { a: 'x' },
              allOf: [{ properties: { a: { enum: ['x', 'y'] } } }],
            };
            const schema: RJSFSchema = { type: 'object', properties: { o } };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, formData: { o: value }, initialDefaultsGenerated },
              ),
            ).toStrictEqual({ o: expected });
          },
        );

        it("keeps the data of a key an object's allOf declares beside null additionalProperties once the defaults are generated, as for its own property", () => {
          const n: RJSFSchema = { type: 'number' };
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              own: { type: 'object', additionalProperties: { type: 'null' }, properties: { n } },
              wrapped: { type: 'object', additionalProperties: { type: 'null' }, allOf: [{ properties: { n } }] },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { own: { n: 5 }, wrapped: { n: 5 } }, initialDefaultsGenerated: true },
            ),
          ).toStrictEqual({ own: { n: 5 }, wrapped: { n: 5 } });
        });

        it.each<[string, RJSFSchema]>([
          ['no if', { type: 'object' }],
          ['an if testing a const', { type: 'object', if: { const: {} }, then: {} }],
        ])('folds an untyped field whose allOf holds %s alike under constAsDefaults always', (_name, member) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { f: { default: { d: 1 }, allOf: [member] } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { f: { a: 2 } } },
            ),
          ).toStrictEqual({ f: { d: 1, a: 2 } });
        });

        it.each<[string, RJSFSchema]>([
          ['no const', {}],
          ['a const', { const: { k: 'e' } }],
        ])(
          "folds an untyped field whose allOf's else, which the data doesn't take, holds %s alike under constAsDefaults always",
          (_name, otherwise) => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: {
                f: { default: { d: 1 }, allOf: [{ type: 'object' }, { if: true, then: {}, else: otherwise }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
                { schema, formData: { f: { a: 2 } } },
              ),
            ).toStrictEqual({ f: { d: 1, a: 2 } });
          },
        );

        describe('decides the if of an empty field as met only for {}, or leaves it under skipEmptyDefaults', () => {
          beforeEach(() => {
            // The mock validator cannot evaluate an `if`, so it answers each check as the real ones do
            testValidator.setReturnValues({ isValid: asRealValidator });
          });
          afterAll(() => {
            testValidator.reset?.();
          });
          it.each<[string, RJSFSchema, DefaultFormStateBehavior, GenericObjectType]>([
            [
              'leaves the const of a then in its allOf whose if a value would decide unfilled (#5895)',
              { type: 'number', allOf: [{ if: { minimum: 10 }, then: { const: 10 } }] },
              {},
              {},
            ],
            [
              "leaves the const of a then in its allOf whose if: { type } names the field's type unfilled (#5916)",
              { type: 'number', allOf: [{ if: { type: 'number' }, then: { const: 10 } }] },
              {},
              {},
            ],
            [
              'leaves the const of a then in its allOf unfilled under skipEmptyDefaults',
              { type: 'number', allOf: [{ if: { minimum: 10 }, then: { const: 10 } }] },
              { emptyObjectFields: 'skipEmptyDefaults' },
              {},
            ],
            [
              'leaves the const of its own then unfilled under skipEmptyDefaults',
              { type: 'number', if: { minimum: 10 }, then: { const: 10 } },
              { emptyObjectFields: 'skipEmptyDefaults' },
              {},
            ],
            [
              'leaves the const of its own then and else unfilled under constAsDefaults always and skipEmptyDefaults',
              { type: 'number', if: { minimum: 0 }, then: { const: 10 }, else: { const: 10 } },
              { constAsDefaults: 'always', emptyObjectFields: 'skipEmptyDefaults' },
              {},
            ],
            [
              'leaves the const of an else in its allOf unfilled, as an empty field takes neither branch',
              { type: 'number', allOf: [{ if: { maximum: 10 }, then: {}, else: { const: 10 } }] },
              {},
              {},
            ],
          ])('%s', (_name, n, defaultFormStateBehavior, expected) => {
            const schema: RJSFSchema = { type: 'object', required: ['n'], properties: { n } };
            expect(
              getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
            ).toStrictEqual(expected);
          });
        });

        it('fills a field with the const of a then its data takes', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { n: { type: 'number', allOf: [{ if: { minimum: 10 }, then: { const: 10 } }] } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
              { schema, formData: { n: 12 } },
            ),
          ).toStrictEqual({ n: 10 });
        });
      });

      it("skips the constant default of a schema's anyOf under skipOneOf when it also has a oneOf", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            field: { type: 'string', anyOf: [{ const: 'a' }, { const: 'b' }], oneOf: [{ const: 'a' }] },
          },
          required: ['field'],
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'skipOneOf' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({});
      });

      it("takes the constant of a schema's one-entry anyOf under skipOneOf when the oneOf beside it is empty", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { field: { type: 'string', anyOf: [{ const: 'a' }], oneOf: [] } },
          required: ['field'],
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'skipOneOf' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ field: 'a' });
      });

      it('takes the constant default from the oneOf of a schema whose anyOf is empty', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { field: { anyOf: [], oneOf: [{ const: 'a' }] } },
          required: ['field'],
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ field: 'a' });
      });

      it('takes the constant default from the anyOf of a schema that also has a oneOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            field: { anyOf: [{ const: 1 }, { const: 2 }], oneOf: [{ const: 'a' }] },
          },
          required: ['field'],
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ field: 1 });
      });

      it.each<[string, RJSFSchema, GenericObjectType, GenericObjectType]>([
        [
          'at the root',
          { type: 'object', const: { a: 1 }, properties: { a: { type: 'number' } } },
          { a: 2, b: 5 },
          { a: 2 },
        ],
        [
          'inside an object',
          {
            type: 'object',
            properties: { o: { type: 'object', const: { a: 1 }, properties: { a: { type: 'number' } } } },
          },
          { o: { a: 2, b: 5 } },
          { o: { a: 2 } },
        ],
        [
          'at the root, where the object takes extra keys',
          {
            type: 'object',
            const: { a: 1 },
            additionalProperties: { type: 'number' },
            properties: { a: { type: 'number' } },
          },
          { a: 2, b: 5 },
          { a: 2 },
        ],
        [
          'inside an object that takes extra keys',
          {
            type: 'object',
            properties: {
              o: {
                type: 'object',
                const: { a: 1 },
                additionalProperties: { type: 'number' },
                properties: { a: { type: 'number' } },
              },
            },
          },
          { o: { a: 2, b: 5 } },
          { o: { a: 2 } },
        ],
        [
          'inside an object whose extra keys a pattern describes',
          {
            type: 'object',
            properties: {
              o: {
                type: 'object',
                const: { a: 1 },
                patternProperties: { '^b': { type: 'number' } },
                properties: { a: { type: 'number' } },
              },
            },
          },
          { o: { a: 2, b: 5 } },
          { o: { a: 2 } },
        ],
      ])('keeps only the data keys an object const names %s', (_name, schema, formData, expected) => {
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
            { schema, formData },
          ),
        ).toEqual(expected);
      });

      describe('oneOf with const values', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            oneOfField: {
              title: 'One Of Field',
              type: 'string',
              oneOf: [
                {
                  const: 'username',
                  title: 'Username and password',
                },
                {
                  const: 'secret',
                  title: 'SSO',
                },
              ],
            },
          },
          required: ['oneOfField'],
        };

        describe('constAsDefaults is always', () => {
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            constAsDefaults: 'always',
          };
          const expected = {
            oneOfField: 'username',
          };

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, rootSchema: schema },
              ),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
              }),
            ).toEqual(expected);
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });
        });

        describe('constAsDefaults is skipOneOf', () => {
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            constAsDefaults: 'skipOneOf',
          };
          const expected = {};

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, rootSchema: schema },
              ),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
              }),
            ).toEqual(expected);
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });
        });

        describe('constAsDefaults is never', () => {
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            constAsDefaults: 'never',
          };
          const expected = {};

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, rootSchema: schema },
              ),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
              }),
            ).toEqual(expected);
          });

          test('getObjectDefaults', () => {
            expect(
              getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toEqual(expected);
          });
        });
      });

      describe('a oneOf or anyOf of scalar constants, as an enum', () => {
        const list = (keyword: 'oneOf' | 'anyOf'): RJSFSchema => ({
          [keyword]: [{ const: 'red' }, { const: 'green' }],
        });
        const cases: [string, RJSFSchema, DefaultFormStateBehavior][] = [
          ["the field's own oneOf", { type: 'string', ...list('oneOf') }, {}],
          ["the field's own anyOf", { type: 'string', ...list('anyOf') }, {}],
          ["a oneOf the field's allOf brings in, under skipDefaults", { allOf: [list('oneOf')] }, {}],
          [
            "a oneOf the field's allOf brings in, under populateDefaults",
            { allOf: [list('oneOf')] },
            { allOf: 'populateDefaults' },
          ],
          ["an anyOf the field's allOf brings in, under skipDefaults", { allOf: [list('anyOf')] }, {}],
        ];
        it.each(cases)("replaces a value outside %s with the field's default", (_name, field, behavior) => {
          const color: RJSFSchema = { ...field, default: 'red' };
          const context = { validator: testValidator, defaultFormStateBehavior: behavior };
          expect(getDefaultFormState(context, { schema: color, formData: 'blue' })).toBe('red');
          const schema: RJSFSchema = { type: 'object', properties: { color } };
          expect(getDefaultFormState(context, { schema, formData: { color: 'blue' } })).toStrictEqual({
            color: 'red',
          });
        });
        it.each(cases)('keeps a value outside %s where the field has no default', (_name, color, behavior) => {
          const context = { validator: testValidator, defaultFormStateBehavior: behavior };
          expect(getDefaultFormState(context, { schema: color, formData: 'blue' })).toBe('blue');
          const schema: RJSFSchema = { type: 'object', properties: { color } };
          expect(getDefaultFormState(context, { schema, formData: { color: 'blue' } })).toStrictEqual({
            color: 'blue',
          });
        });
        it.each(cases)('keeps a value %s offers', (_name, field, behavior) => {
          const color: RJSFSchema = { ...field, default: 'red' };
          const context = { validator: testValidator, defaultFormStateBehavior: behavior };
          expect(getDefaultFormState(context, { schema: color, formData: 'green' })).toBe('green');
          const schema: RJSFSchema = { type: 'object', properties: { color } };
          expect(getDefaultFormState(context, { schema, formData: { color: 'green' } })).toStrictEqual({
            color: 'green',
          });
        });
        it.each(
          cases.flatMap(([name, field, behavior]) =>
            [true, false].map((hasDefault) => [name, hasDefault, field, behavior] as const),
          ),
        )(
          'replaces a value outside %s with its ui:initialValue as an enum does, the field having a default: %s',
          (_name, hasDefault, field, behavior) => {
            const context = { validator: testValidator, defaultFormStateBehavior: behavior };
            const color: RJSFSchema = hasDefault ? { ...field, default: 'red' } : field;
            const enumColor: RJSFSchema = hasDefault
              ? { type: 'string', enum: ['red', 'green'], default: 'red' }
              : { type: 'string', enum: ['red', 'green'] };
            const uiSchema: UiSchema = { color: { 'ui:initialValue': 'green' } };
            for (const initialDefaultsGenerated of [false, true]) {
              const read = (property: RJSFSchema) =>
                getDefaultFormState(context, {
                  schema: { type: 'object', properties: { color: property } },
                  formData: { color: 'blue' },
                  uiSchema,
                  initialDefaultsGenerated,
                });
              expect(read(color)).toStrictEqual(read(enumColor));
            }
            expect(
              getDefaultFormState(context, {
                schema: color,
                formData: 'blue',
                uiSchema: { 'ui:initialValue': 'green' },
              }),
            ).toBe('green');
          },
        );
      });

      describe('an object with invalid formData const and constAsDefault set to always', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            stringField: {
              type: 'string',
              const: 'fromConst',
            },
          },
        };
        const rawFormData = {
          stringField: 'fromFormData',
        };
        const defaultFormStateBehavior: DefaultFormStateBehavior = {
          constAsDefaults: 'always',
        };
        const expected = {
          stringField: 'fromConst',
        };

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, formData: rawFormData, rootSchema: schema },
            ),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
              rootSchema: schema,
              rawFormData,
            }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator, defaultFormStateBehavior }, schema, {
              rootSchema: schema,
              rawFormData,
            }),
          ).toEqual(expected);
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
              rootSchema: schema,
              rawFormData,
            }),
          ).toEqual(expected);
        });
      });

      describe('an nested object with if/then condition', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            wrappingObject: {
              type: 'object',
              properties: {
                checkbox: {
                  type: 'boolean',
                },
              },
              if: {
                properties: {
                  checkbox: {
                    const: true,
                  },
                },
                required: ['checkbox'],
              },
              then: {
                properties: {
                  foo: {
                    type: 'string',
                    default: 'foo value',
                  },
                },
                required: ['foo'],
              },
            },
          },
        };
        const rawFormData = {
          wrappingObject: {
            checkbox: true,
          },
        };
        const expected = {
          wrappingObject: {
            checkbox: true,
            foo: 'foo value',
          },
        };
        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: rawFormData, rootSchema: schema }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, {
              rootSchema: schema,
              rawFormData,
              shouldMergeDefaultsIntoFormData: true,
            }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              rawFormData,
              shouldMergeDefaultsIntoFormData: true,
            }),
          ).toEqual(expected);
        });

        test('getObjectDefaults', () => {
          expect(
            getObjectDefaults({ validator: testValidator }, schema, {
              rootSchema: schema,
              rawFormData,
              shouldMergeDefaultsIntoFormData: true,
            }),
          ).toEqual(expected);
        });
      });
    });

    describe('selects over object or array constants', () => {
      it.each([
        [
          'declares the discriminator property without pinning it',
          { title: 'a', const: { k: 'a' }, properties: { k: { type: 'string' } } },
          { k: 'a' },
        ],
        [
          'does not hold the discriminator property it pins',
          { title: 'A', const: { id: 1 }, properties: { k: { const: 'A' } } },
          { id: 1 },
        ],
      ] satisfies [string, RJSFSchema, unknown][])(
        'keeps the constant of an option under a discriminator that %s (#6092)',
        (_, option, formData) => {
          const schema: RJSFSchema = { discriminator: { propertyName: 'k' }, oneOf: [option, { const: { k: 'z' } }] };
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(formData);
        },
      );
      it('keeps the value getDefaultBasedOnSchemaType() is handed for constants written as $refs', () => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [{ $ref: '#/definitions/a' }, { $ref: '#/definitions/b' }],
        };
        const rootSchema: RJSFSchema = {
          definitions: { a: { const: { x: 1 } }, b: { const: { x: 2 } } },
          type: 'object',
          properties: { pick: schema },
        };
        expect(
          getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema, rawFormData: { x: 2 } }),
        ).toEqual({ x: 2 });
      });
      it('leaves a required enum select with no default unfilled, rather than an empty value no option allows', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['x', 'e'],
          properties: {
            x: { type: 'object', enum: [{ a: 1 }, { b: 2 }] },
            e: { type: 'array', enum: [[1], [2]] },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({});
      });
      it('leaves a required oneOf select with no default unfilled, as a primitive one and an enum are (#5944)', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['s', 'o', 'e'],
          properties: {
            s: { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] },
            o: { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] },
            e: { type: 'array', anyOf: [{ const: [1] }, { const: [2] }] },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({});
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ s: 'a', o: { a: 1 }, e: [1] });
      });
      it('defaults a select over object constants written as $refs as one written in place', () => {
        const pick: RJSFSchema = { type: 'object', oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }] };
        const schema: RJSFSchema = {
          definitions: { A: { const: { k: 'a' }, title: 'A' }, B: { const: { k: 'b' }, title: 'B' } },
          type: 'object',
          properties: { pick },
        };
        const withDefault: RJSFSchema = { ...schema, properties: { pick: { ...pick, default: { k: 'b' } } } };
        const required: RJSFSchema = { ...schema, required: ['pick'] };
        expect(getDefaultFormState({ validator: testValidator }, { schema: withDefault })).toEqual({
          pick: { k: 'b' },
        });
        expect(getDefaultFormState({ validator: testValidator }, { schema: required })).toEqual({});
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
            { schema: required },
          ),
        ).toEqual({ pick: { k: 'a' } });
      });
      it('defaults a oneOf select to the constant matching its own default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { o: { type: 'object', default: { b: 2 }, oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
          o: { b: 2 },
        });
      });
      it("defaults a oneOf select to the constant matching its own null default over its parent's (#5817)", () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { o: { a: 1 } },
          properties: { o: { default: null, oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }, { const: null }] } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({ o: null });
      });
      it('keeps its own default when constants are never defaults', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['o', 'p'],
          properties: {
            o: { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] },
            p: { type: 'object', default: { b: 2 }, oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'never' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ p: { b: 2 } });
      });
      it.each<[string, RJSFSchema]>([
        ['a oneOf', { type: 'object', default: { a: 1 }, oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] }],
        ['an enum', { type: 'object', default: { a: 1 }, enum: [{ a: 1 }, { b: 2 }] }],
      ])('keeps the constant picked in %s select rather than blending its default into it', (_, choice) => {
        const schema: RJSFSchema = { type: 'object', properties: { choice } };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { choice: { b: 2 } }, rootSchema: schema },
          ),
        ).toEqual({ choice: { b: 2 } });
      });
      it('keeps the array picked in a select rather than padding it with its default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { choice: { type: 'array', default: [1, 2, 3], enum: [[1, 2, 3], [4]] } },
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined',
                arrayMinItems: { mergeExtraDefaults: true },
              },
            },
            { schema, formData: { choice: [4] }, rootSchema: schema },
          ),
        ).toEqual({ choice: [4] });
      });
      it('leaves an object oneOf select unfilled under skipOneOf, as a primitive one is', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['s', 'o'],
          properties: {
            s: { type: 'string', oneOf: [{ const: 'x' }, { const: 'y' }] },
            o: { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'skipOneOf' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({});
      });
      it('keeps a default the parent sets for an object select when constants are never defaults', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { s: 'y', o: { b: 2 } },
          properties: {
            s: { type: 'string', oneOf: [{ const: 'x' }, { const: 'y' }] },
            o: { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'never' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ s: 'y', o: { b: 2 } });
      });
      it('fills the minimum items of an array of object selects as it does for primitive selects', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['arr', 'strs'],
          properties: {
            arr: { type: 'array', minItems: 1, items: { type: 'object', enum: [{ a: 1 }, { b: 2 }] } },
            strs: { type: 'array', minItems: 1, items: { type: 'string', enum: ['a', 'b'] } },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
          arr: [undefined],
          strs: [undefined],
        });
      });
      it('leaves a typeless oneOf of object constants unfilled, as a typed one is (#5944)', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['p'],
          properties: { p: { oneOf: [{ const: { a: 1, b: 1 } }, { const: { a: 2 } }] } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({});
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'always' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ p: { a: 1, b: 1 } });
      });
      it('does not throw for an enum beside a oneOf of options that are not constants', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            choice: {
              type: 'object',
              enum: [{ a: 1 }, { b: 2 }],
              anyOf: [{ required: ['a'] }, { required: ['b'] }],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({});
      });
      it.each<[string, RJSFSchema]>([
        ['a typed', { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] }],
        ['a typeless', { oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] }],
      ])('applies ui:initialValue to %s object oneOf select', (_, choice) => {
        const schema: RJSFSchema = { type: 'object', required: ['choice'], properties: { choice } };
        const uiSchema: UiSchema = { choice: { 'ui:initialValue': { b: 2 } } };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, uiSchema })).toEqual({
          choice: { b: 2 },
        });
      });
      it('applies ui:emptyValue to an object oneOf select with nothing else to default to', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { choice: { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 2 } }] } },
        };
        const uiSchema: UiSchema = { choice: { 'ui:emptyValue': { b: 2 } } };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'never' } },
            { schema, rootSchema: schema, uiSchema },
          ),
        ).toEqual({ choice: { b: 2 } });
      });
      it('picks the constant an ancestor default names over its own default when ancestors win', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { plan: { tier: 2 } },
          properties: {
            plan: { type: 'object', default: { tier: 1 }, oneOf: [{ const: { tier: 1 } }, { const: { tier: 2 } }] },
          },
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                nestedDefaultsPrecedence: 'ancestorWins',
              },
            },
            { schema, rootSchema: schema },
          ),
        ).toEqual({ plan: { tier: 2 } });
      });
      it('picks the constant an ancestor default names for an object oneOf select', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { plan: { tier: 2 } },
          properties: { plan: { type: 'object', oneOf: [{ const: { tier: 1 } }, { const: { tier: 2 } }] } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({
          plan: { tier: 2 },
        });
      });
      it.each<[string, DefaultFormStateBehavior | undefined, Record<string, unknown>]>([
        ['its own default', undefined, { tier: 1 }],
        ['the ancestor default when ancestors win', { nestedDefaultsPrecedence: 'ancestorWins' }, { color: 'red' }],
      ])('picks %s for an enum select over object constants rather than blending the two', (_, behavior, expected) => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { plan: { color: 'red' } },
          properties: {
            plan: { type: 'object', default: { tier: 1 }, enum: [{ tier: 1 }, { color: 'red' }] },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: behavior },
            { schema, rootSchema: schema },
          ),
        ).toEqual({
          plan: expected,
        });
      });
    });

    describe('array schemas', () => {
      test.each([false, 0, '', 'ab', {}, 5, true])(
        'fills minItems with the item default when the array default is %j',
        (value) => {
          const schema: RJSFSchema = {
            type: 'array',
            minItems: 2,
            default: value,
            items: { type: 'string', default: 'x' },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(['x', 'x']);
        },
      );

      describe('array with defaults with no formData', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 4,
          default: ['Raphael', 'Michaelangelo'],
          items: {
            type: 'string',
            default: 'Unknown',
          },
        };
        const includeUndefinedValues = 'excludeObjectChildren';
        const expected = ['Raphael', 'Michaelangelo', 'Unknown', 'Unknown'];

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType(
              { validator: testValidator },
              schema,
              { rootSchema: schema, includeUndefinedValues },
              ['Raphael', 'Michaelangelo'],
            ),
          ).toEqual(expected);
        });

        test('getArrayDefaults', () => {
          expect(
            getArrayDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }, [
              'Raphael',
              'Michaelangelo',
            ]),
          ).toEqual(expected);
        });

        describe('with empty array as formData', () => {
          const rawFormData: unknown = [];
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            arrayMinItems: {
              mergeExtraDefaults: true,
              populate: 'all',
            },
          };

          test('getDefaultFormState', () => {
            expect(
              // NOTE: `rawFormData` is not used L1003
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, rootSchema: schema, includeUndefinedValues },
              ),
            ).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                rawFormData,
                includeUndefinedValues,
              }),
            ).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            expect(
              getDefaultBasedOnSchemaType(
                { validator: testValidator, defaultFormStateBehavior },
                schema,
                { rootSchema: schema, rawFormData, includeUndefinedValues },
                ['Raphael', 'Michaelangelo'],
              ),
            ).toEqual(expected);
          });

          test('getArrayDefaults', () => {
            expect(
              getArrayDefaults(
                { validator: testValidator, defaultFormStateBehavior },
                schema,
                { rootSchema: schema, rawFormData, includeUndefinedValues },
                ['Raphael', 'Michaelangelo'],
              ),
            ).toEqual(expected);
          });
        });
      });

      describe('array with no defaults', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 4,
          items: {
            type: 'string',
          },
        };
        const includeUndefinedValues = 'excludeObjectChildren';
        const expected: undefined[] = [undefined, undefined, undefined, undefined];

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
            }),
          ).toEqual(expected);
        });

        test('getArrayDefaults', () => {
          expect(
            getArrayDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });
      });

      describe('array const value populate as defaults', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 4,
          const: ['ConstFromRoot', 'ConstFromRoot'],
          items: {
            type: 'string',
            const: 'Constant',
          },
        };
        const includeUndefinedValues = 'excludeObjectChildren';
        const expected = ['ConstFromRoot', 'ConstFromRoot', 'Constant', 'Constant'];

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType(
              { validator: testValidator },
              schema,
              { rootSchema: schema, includeUndefinedValues },
              ['ConstFromRoot', 'ConstFromRoot'],
            ),
          ).toEqual(expected);
        });

        test('getArrayDefaults', () => {
          expect(
            getArrayDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }, [
              'ConstFromRoot',
              'ConstFromRoot',
            ]),
          ).toEqual(expected);
        });
      });

      describe('array with nested dependent fixed-length array schema', () => {
        const schema: RJSFSchema = {
          items: [
            {
              dependencies: {
                checkbox: {
                  if: {
                    properties: {
                      checkbox: {
                        const: true,
                      },
                    },
                  },
                  then: {
                    properties: {
                      inner_array: {
                        items: [
                          {
                            title: 'Fixed Item',
                            type: 'string',
                          },
                        ],
                        title: 'Inner Fixed-Length Array',
                        type: 'array',
                      },
                    },
                  },
                },
              },
              properties: {
                checkbox: {
                  title: 'Dependency Checkbox',
                  type: 'boolean',
                },
              },
              title: 'Outer Item',
              type: 'object',
            },
          ],
          title: 'Outer Fixed Length Array',
          type: 'array',
        };
        const formData = [{ checkbox: true }];
        const includeUndefinedValues = 'excludeObjectChildren';
        const expected = [
          {
            checkbox: true,
            inner_array: [undefined],
          },
        ];

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData, includeUndefinedValues }),
          ).toEqual(readsTupleItems ? expected : formData);
        });

        test('computeDefaults', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, {
              rawFormData: formData,
              includeUndefinedValues,
              shouldMergeDefaultsIntoFormData: true,
            }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { includeUndefinedValues }, [
              {
                checkbox: true,
              },
            ]),
          ).toEqual(expected);
        });

        test('getArrayDefaults', () => {
          expect(
            getArrayDefaults({ validator: testValidator }, schema, { includeUndefinedValues }, [
              {
                checkbox: true,
              },
            ]),
          ).toEqual(expected);
        });
      });

      describe('an invalid array schema', () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: 'not a valid item value',
        } as RJSFSchema;
        const includeUndefinedValues = 'excludeObjectChildren';
        const expected: never[] = [];

        test('getDefaultFormState', () => {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, includeUndefinedValues }),
          ).toEqual(expected);
        });

        test('computeDefaults, requiredAsRoot = true', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
              requiredAsRoot: true,
            }),
          ).toEqual(expected);
        });

        test('computeDefaults, requiredAsRoot = false', () => {
          expect(
            computeDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toBeUndefined();
        });

        test('getDefaultBasedOnSchemaType, requiredAsRoot = true', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
              requiredAsRoot: true,
            }),
          ).toEqual(expected);
        });

        test('getDefaultBasedOnSchemaType, requiredAsRoot = false', () => {
          expect(
            getDefaultBasedOnSchemaType({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
            }),
          ).toBeUndefined();
        });

        test('getArrayDefaults, requiredAsRoot = true', () => {
          expect(
            getArrayDefaults({ validator: testValidator }, schema, {
              rootSchema: schema,
              includeUndefinedValues,
              requiredAsRoot: true,
            }),
          ).toEqual(expected);
        });

        test('getArrayDefaults, requiredAsRoot = false', () => {
          expect(
            getArrayDefaults({ validator: testValidator }, schema, { rootSchema: schema, includeUndefinedValues }),
          ).toBeUndefined();
        });
      });

      describe('simple schema and no optional args', () => {
        const schema: RJSFSchema = { type: 'array' };
        const expected: never[] = [];

        test('getDefaultFormState', () => {
          expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual(expected);
        });

        test('computeDefaults, requiredAsRoot = true', () => {
          expect(computeDefaults({ validator: testValidator }, schema, { requiredAsRoot: true })).toEqual(expected);
        });

        test('computeDefaults, requiredAsRoot = false', () => {
          expect(computeDefaults({ validator: testValidator }, schema)).toBeUndefined();
        });

        test('getDefaultBasedOnSchemaType, requiredAsRoot = true', () => {
          expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { requiredAsRoot: true })).toEqual(
            expected,
          );
        });

        test('getDefaultBasedOnSchemaType, requiredAsRoot = false', () => {
          expect(getDefaultBasedOnSchemaType({ validator: testValidator }, schema)).toBeUndefined();
        });

        test('getArrayDefaults, requiredAsRoot = true', () => {
          expect(getArrayDefaults({ validator: testValidator }, schema, { requiredAsRoot: true })).toEqual(expected);
        });

        test('getArrayDefaults, requiredAsRoot = false', () => {
          expect(getArrayDefaults({ validator: testValidator }, schema)).toBeUndefined();
        });
      });

      describe('an array with const', () => {
        const schema: RJSFSchema = { type: 'array', const: ['foo', 'bar'] };

        describe('constAsDefaults is not never (default)', () => {
          const expected = ['foo', 'bar'];

          test('getDefaultFormState', () => {
            expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
          });

          test('computeDefaults', () => {
            expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(expected);
          });

          test('getDefaultBasedOnSchemaType', () => {
            // computeDefaults resolves the const value into `defaults` before calling getDefaultBasedOnSchemaType
            expect(
              getDefaultBasedOnSchemaType({ validator: testValidator }, schema, { rootSchema: schema }, expected),
            ).toEqual(expected);
          });

          test('getArrayDefaults', () => {
            // computeDefaults resolves the const value into `defaults` before calling getArrayDefaults
            expect(getArrayDefaults({ validator: testValidator }, schema, { rootSchema: schema }, expected)).toEqual(
              expected,
            );
          });
        });

        describe('constAsDefaults is never', () => {
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            constAsDefaults: 'never',
          };

          test('getDefaultFormState', () => {
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, rootSchema: schema },
              ),
            ).toEqual([]);
          });

          test('computeDefaults, requiredAsRoot = true', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                requiredAsRoot: true,
              }),
            ).toEqual([]);
          });

          test('computeDefaults, requiredAsRoot = false', () => {
            expect(
              computeDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toBeUndefined();
          });

          test('getArrayDefaults, requiredAsRoot = true', () => {
            expect(
              getArrayDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, {
                rootSchema: schema,
                requiredAsRoot: true,
              }),
            ).toEqual([]);
          });

          test('getArrayDefaults, requiredAsRoot = false', () => {
            expect(
              getArrayDefaults({ validator: testValidator, defaultFormStateBehavior }, schema, { rootSchema: schema }),
            ).toBeUndefined();
          });
        });
      });

      describe('optional array with arrayMinItems.populate = never', () => {
        test('optional array with arrayMinItems.populate = never, no form data', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              array: {
                type: 'array',
                items: {
                  type: 'string',
                },
              },
              minItemsArray: {
                type: 'array',
                minItems: 1,
                items: {
                  type: 'string',
                },
              },
            },
          };
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            arrayMinItems: { populate: 'never' },
          };

          expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({});
        });

        test('optional array with arrayMinItems.populate = never preserves short formData as-is', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              minItemsArray: {
                type: 'array',
                minItems: 2,
                items: { type: 'string' },
              },
            },
          };
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            arrayMinItems: { populate: 'never' },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, formData: { minItemsArray: ['foo'] } },
            ),
          ).toEqual({ minItemsArray: ['foo'] });
        });

        test('optional array with arrayMinItems.populate = never preserves formData that already meets minItems', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              minItemsArray: {
                type: 'array',
                minItems: 2,
                items: { type: 'string' },
              },
            },
          };
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            arrayMinItems: { populate: 'never' },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, formData: { minItemsArray: ['foo', 'bar'] } },
            ),
          ).toEqual({ minItemsArray: ['foo', 'bar'] });
        });

        test('required array with arrayMinItems.populate = never does not pad minItems with null (issue #5163)', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              tags: {
                type: 'array',
                minItems: 1,
                items: { type: 'string' },
              },
            },
            required: ['tags'],
          };
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            arrayMinItems: { populate: 'never' },
          };

          expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
            tags: [],
          });
        });
      });
    });

    it('getInnerSchemaForArrayItem() item of type boolean returns empty schema', () => {
      expect(getInnerSchemaForArrayItem({ items: [true] }, AdditionalItemsHandling.Ignore, 0)).toEqual({});
    });
    describe('getInnerSchemaForArrayItem() of a prefixItems tuple', () => {
      const first: RJSFSchema = { type: 'string' };
      const rest: RJSFSchema = { type: 'number' };
      const schema: RJSFSchema = { type: 'array', prefixItems: [first], items: rest };
      it.each<[string, AdditionalItemsHandling, number, RJSFSchema]>([
        ['a position', AdditionalItemsHandling.Ignore, 0, first],
        ['an item past it, falling back to its items', AdditionalItemsHandling.Fallback, 1, rest],
        ['an item past it, ignoring its items', AdditionalItemsHandling.Ignore, 1, {}],
        ['the list items, which its items are not', AdditionalItemsHandling.Ignore, -1, {}],
        ['the items past it, inverted', AdditionalItemsHandling.Invert, -1, rest],
      ])('returns %s as a tuple items beside additionalItems does', (_, handling, idx, expected) => {
        expect(getInnerSchemaForArrayItem(schema, handling, idx)).toStrictEqual(expected);
      });
      it('returns its items for an item past an empty prefixItems', () => {
        const empty: RJSFSchema = { type: 'array', prefixItems: [], items: rest };
        expect(getInnerSchemaForArrayItem(empty, AdditionalItemsHandling.Fallback, 0)).toStrictEqual(rest);
      });
      it('returns the empty schema for a boolean position, rather than the items past the tuple', () => {
        const open: RJSFSchema = { type: 'array', prefixItems: [first, true], items: rest };
        expect(getInnerSchemaForArrayItem(open, AdditionalItemsHandling.Fallback, 1)).toStrictEqual({});
      });
      it.each<[string, RJSFSchema]>([
        ['prefixItems', { type: 'array', prefixItems: [first], unevaluatedItems: rest }],
        ['a tuple items', { type: 'array', items: [first], unevaluatedItems: rest }],
      ])('returns the unevaluatedItems beside %s for an item past it, which nothing else describes', (_, tuple) => {
        expect(getInnerSchemaForArrayItem(tuple, AdditionalItemsHandling.Fallback, 1)).toBe(rest);
        expect(getInnerSchemaForArrayItem(tuple, AdditionalItemsHandling.Invert, -1)).toBe(rest);
        expect(getInnerSchemaForArrayItem(tuple, AdditionalItemsHandling.Fallback, 0)).toBe(first);
      });
      it.each<[string, RJSFSchema]>([
        ['the items beside prefixItems', { type: 'array', prefixItems: [first], items: rest, unevaluatedItems: false }],
        [
          'the additionalItems of a tuple',
          { type: 'array', items: [first], additionalItems: rest, unevaluatedItems: false },
        ],
      ])('returns %s for an item past it, which leaves an unevaluatedItems nothing to describe', (_, tuple) => {
        expect(getInnerSchemaForArrayItem(tuple, AdditionalItemsHandling.Fallback, 1)).toBe(rest);
      });
      it('returns the empty schema past a tuple whose unevaluatedItems is a boolean', () => {
        const closed: RJSFSchema = { type: 'array', prefixItems: [first], unevaluatedItems: false };
        expect(getInnerSchemaForArrayItem(closed, AdditionalItemsHandling.Fallback, 1)).toStrictEqual({});
      });
    });
    describe('computeDefaultBasedOnSchemaTypeAndDefaults()', () => {
      let schema: RJSFSchema;
      describe('Object', () => {
        beforeAll(() => {
          schema = {
            type: 'object',
            default: null,
          };
        });
        it('computedDefaults is undefined', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, undefined)).toBeUndefined();
        });
        it('computedDefaults is empty object', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, {})).toEqual({});
        });
        it('computedDefaults is non-empty object', () => {
          const computedDefault = { foo: 'bar' };
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, computedDefault)).toEqual(computedDefault);
        });
      });
      describe('Nullable Object', () => {
        beforeAll(() => {
          schema = {
            type: ['null', 'object'],
            default: null,
          };
        });
        it('computedDefaults is undefined', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, undefined)).toBeNull();
        });
        it('computedDefaults is empty object', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, {})).toBeNull();
        });
        it('computedDefaults is non-empty object', () => {
          const computedDefault = { foo: 'bar' };
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, computedDefault)).toEqual(computedDefault);
        });
      });
      describe('Array', () => {
        beforeAll(() => {
          schema = {
            type: 'array',
            default: null,
            items: { type: 'string' },
          };
        });
        it('computedDefaults is undefined', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, undefined)).toBeUndefined();
        });
        it('computedDefaults is empty object', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, [])).toEqual([]);
        });
        it('computedDefaults is non-empty object', () => {
          const computedDefault = ['bar'];
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, computedDefault)).toEqual(computedDefault);
        });
      });
      describe('Nullable Array', () => {
        beforeAll(() => {
          schema = {
            type: ['null', 'array'],
            default: null,
            items: { type: 'string' },
          };
        });
        it('computedDefaults is undefined', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, undefined)).toBeNull();
        });
        it('computedDefaults is empty object', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, [])).toBeNull();
        });
        it('computedDefaults is non-empty object', () => {
          const computedDefault = ['bar'];
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, computedDefault)).toEqual(computedDefault);
        });
      });
      describe('Nullable String', () => {
        beforeAll(() => {
          schema = {
            type: 'string',
            default: null,
          };
        });
        it('computedDefaults is undefined', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, undefined)).toBeUndefined();
        });
        it('computedDefaults is empty object', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, '')).toEqual('');
        });
        it('computedDefaults is non-empty object', () => {
          const computedDefault = 'bar';
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, computedDefault)).toEqual(computedDefault);
        });
      });
      describe('Nullable String', () => {
        beforeAll(() => {
          schema = {
            type: ['null', 'string'],
            default: null,
          };
        });
        it('computedDefaults is undefined', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, undefined)).toBeNull();
        });
        it('computedDefaults is empty object', () => {
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, '')).toBeNull();
        });
        it('computedDefaults is non-empty object', () => {
          const computedDefault = 'bar';
          expect(computeDefaultBasedOnSchemaTypeAndDefaults(schema, computedDefault)).toEqual(computedDefault);
        });
      });
    });
    describe('getValidFormData', () => {
      let schema: RJSFSchema;
      it('Test schema with non valid formData for enum property', () => {
        schema = {
          type: 'string',
          enum: ['a', 'b', 'c'],
        };

        expect(ensureFormDataMatchingSchema({ validator: testValidator }, schema, schema, 'd')).toBeUndefined();
      });
      it('Test schema with valid formData for enum property', () => {
        expect(ensureFormDataMatchingSchema({ validator: testValidator }, schema, schema, 'b')).toEqual('b');
      });
      it('drops object data a schema of no object type holds, at the top and inside an object (#5522)', () => {
        const string: RJSFSchema = { type: 'string' };
        const holder: RJSFSchema = { type: 'object', properties: { s: string, t: { type: 'number' } } };
        expect(ensureFormDataMatchingSchema({ validator: testValidator }, string, string, { b: 2 })).toBeUndefined();
        expect(
          ensureFormDataMatchingSchema({ validator: testValidator }, holder, holder, { s: { b: 2 }, t: 1 }),
        ).toEqual({ t: 1 });
      });
      it('drops object data an allOf below a property types as a string, with no defaults to fall back to', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { o: { allOf: [{ properties: { s: { type: 'string' } } }] } },
        };
        expect(
          ensureFormDataMatchingSchema({ validator: testValidator }, schema, schema, { o: { s: { b: 2 }, t: 1 } }),
        ).toEqual({ o: { t: 1 } });
      });
      it('drops object data a property written as a $ref to a schema of no object type holds', () => {
        const rootSchema: RJSFSchema = {
          definitions: { S: { type: 'string' } },
          type: 'object',
          properties: { s: { $ref: '#/definitions/S' }, t: { type: 'number' } },
        };
        expect(
          ensureFormDataMatchingSchema({ validator: testValidator }, rootSchema, rootSchema, { s: { b: 2 }, t: 1 }),
        ).toEqual({ t: 1 });
      });
      it('drops object data a property merged from several declarations of no object type holds, its allOf populated', () => {
        const rootSchema: RJSFSchema = {
          definitions: { S: { type: 'string' } },
          type: 'object',
          properties: { s: { minLength: 1 }, t: { type: 'number' } },
          allOf: [{ properties: { s: { $ref: '#/definitions/S' } } }],
        };
        const defaultFormStateBehavior: DefaultFormStateBehavior = { allOf: 'populateDefaults' };
        const context = { validator: testValidator, defaultFormStateBehavior };
        expect(ensureFormDataMatchingSchema(context, rootSchema, rootSchema, { s: { b: 2 }, t: 1 })).toEqual({ t: 1 });
        expect(ensureFormDataMatchingSchema(context, rootSchema, rootSchema, { s: 'x', t: 1 })).toEqual({
          s: 'x',
          t: 1,
        });
      });
      it('drops object data none of the constants a nested select reads through $refs is', () => {
        const rootSchema: RJSFSchema = {
          definitions: { A: { const: { a: 1 } }, B: { const: { a: 2 } } },
          type: 'object',
          properties: {
            o: {
              type: 'object',
              properties: { p: { type: 'object', oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }] } },
            },
          },
        };
        expect(
          ensureFormDataMatchingSchema({ validator: testValidator }, rootSchema, rootSchema, { o: { p: { a: 3 } } }),
        ).toEqual({ o: {} });
        expect(
          ensureFormDataMatchingSchema({ validator: testValidator }, rootSchema, rootSchema, { o: { p: { a: 2 } } }),
        ).toEqual({ o: { p: { a: 2 } } });
      });
      it('keeps an option of constants written as $refs and drops a value none of them holds', () => {
        const color: RJSFSchema = {
          type: 'string',
          oneOf: [{ $ref: '#/definitions/red' }, { $ref: '#/definitions/blue' }],
        };
        const rootSchema: RJSFSchema = {
          definitions: { red: { const: 'red' }, blue: { const: 'blue' } },
          type: 'object',
          properties: { color },
        };
        expect(ensureFormDataMatchingSchema({ validator: testValidator }, color, rootSchema, 'blue')).toEqual('blue');
        expect(ensureFormDataMatchingSchema({ validator: testValidator }, color, rootSchema, 'green')).toBeUndefined();
      });
      it('drops a value none of the options of a property written as a $ref to an allOf holds', () => {
        const rootSchema: RJSFSchema = {
          definitions: { E: { allOf: [{ type: 'string', enum: ['a', 'b'] }] } },
          type: 'object',
          properties: {
            inPlace: { allOf: [{ type: 'string', enum: ['a', 'b'] }] },
            viaRef: { $ref: '#/definitions/E' },
            free: true,
          },
        };
        expect(
          ensureFormDataMatchingSchema({ validator: testValidator }, rootSchema, rootSchema, {
            inPlace: 'zzz',
            viaRef: 'zzz',
            free: 'zzz',
          }),
        ).toEqual({ inPlace: undefined, viaRef: undefined, free: 'zzz' });
      });
      it('Test schema with const property', () => {
        schema = {
          type: 'string',
          enum: ['a', 'b', 'c'],
          const: 'a',
        };

        expect(ensureFormDataMatchingSchema({ validator: testValidator }, schema, schema, 'a')).toEqual('a');
      });

      it('Test schema with valid formData with an enum and its default value', () => {
        schema = {
          type: 'string',
          enum: [
            { label: 'a', value: 'a' },
            { label: 'b', value: 'b' },
          ],
          default: { label: 'a', value: 'a' },
        };

        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: { label: 'b', value: 'b' } }),
        ).toEqual({
          label: 'b',
          value: 'b',
        });
      });
    });
    describe('AJV $data reference in const property in schema should not be treated as default/const value', () => {
      let schema: RJSFSchema;
      it.each(['always', 'skipOneOf'] as const)(
        'fills nothing from a $data const on a field with no type, under constAsDefaults %s',
        (constAsDefaults) => {
          const untyped: RJSFSchema = {
            type: 'object',
            properties: { email: { type: 'string' }, confirmation: { title: 'Confirm', const: { $data: '1/email' } } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { constAsDefaults } },
              { schema: untyped, formData: {} },
            ),
          ).toEqual({});
        },
      );
      // A $data option leaves the choice to the user, as a constant does, in either order and however it is written
      it.each([
        ['last', [{ const: 'none' }, { const: { $data: '1/email' } }]],
        ['first', [{ const: { $data: '1/email' } }, { const: 'none' }]],
        ['through a $ref', [{ const: 'none' }, { $ref: '#/definitions/same' }]],
        ['beside a constant through a $ref', [{ $ref: '#/definitions/none' }, { $ref: '#/definitions/same' }]],
        ['through a $ref with a type beside it', [{ const: 'none' }, { type: 'string', $ref: '#/definitions/same' }]],
      ] as const)('fills nothing from a list of constants holding a $data option %s', (_, oneOf) => {
        const listed: RJSFSchema = {
          type: 'object',
          definitions: { same: { const: { $data: '1/email' } }, none: { const: 'none' } },
          properties: { email: { type: 'string' }, confirmation: { type: 'string', oneOf: [...oneOf] } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema: listed, formData: {} })).toEqual({});
        // An `allOf` beside the list reads the options as `retrieveSchema()` hands them out
        const withAllOf: RJSFSchema = {
          ...listed,
          properties: { ...listed.properties, confirmation: { type: 'string', allOf: [{}], oneOf: [...oneOf] } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema: withAllOf, formData: {} })).toEqual({});
      });
      it('test nested object with $data in the schema, optional array', () => {
        schema = {
          type: 'object',
          properties: {
            email: {
              type: 'string',
              title: 'E-mail',
              format: 'email',
            },
            emailConfirm: {
              type: 'string',
              const: {
                $data: '/email',
              },
              title: 'Confirm e-mail',
              format: 'email',
            },
            nestedObject: {
              type: 'object',
              properties: {
                nestedEmail: {
                  type: 'string',
                  title: 'E-mail',
                  format: 'email',
                },
                nestedEmailConfirm: {
                  type: 'string',
                  title: 'Confirm e-mail',
                  const: {
                    $data: '/nestedObject/nestedEmail',
                  },
                  format: 'email',
                },
              },
            },
            nestedObjectConfirm: {
              type: 'object',
              properties: {
                nestedEmailConfirm: {
                  type: 'string',
                  title: 'Confirm e-mail',
                  const: {
                    $data: '/nestedObject/nestedEmail',
                  },
                  format: 'email',
                },
              },
            },
            arrayConfirm: {
              type: 'array',
              items: {
                type: 'string',
                title: 'Confirm e-mail',
                const: {
                  $data: '/nestedObject/nestedEmail',
                },
                format: 'email',
              },
            },
          },
        };
        expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual({});
      });
      it('test nested object with $data in the schema, required array', () => {
        schema = {
          type: 'object',
          properties: {
            email: {
              type: 'string',
              title: 'E-mail',
              format: 'email',
            },
            emailConfirm: {
              type: 'string',
              const: {
                $data: '/email',
              },
              title: 'Confirm e-mail',
              format: 'email',
            },
            nestedObject: {
              type: 'object',
              properties: {
                nestedEmail: {
                  type: 'string',
                  title: 'E-mail',
                  format: 'email',
                },
                nestedEmailConfirm: {
                  type: 'string',
                  title: 'Confirm e-mail',
                  const: {
                    $data: '/nestedObject/nestedEmail',
                  },
                  format: 'email',
                },
              },
            },
            nestedObjectConfirm: {
              type: 'object',
              properties: {
                nestedEmailConfirm: {
                  type: 'string',
                  title: 'Confirm e-mail',
                  const: {
                    $data: '/nestedObject/nestedEmail',
                  },
                  format: 'email',
                },
              },
            },
            arrayConfirm: {
              type: 'array',
              items: {
                type: 'string',
                title: 'Confirm e-mail',
                const: {
                  $data: '/nestedObject/nestedEmail',
                },
                format: 'email',
              },
            },
          },
          required: ['arrayConfirm'],
        };
        expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual({
          arrayConfirm: [],
        });
      });
      it('test nested object with $data in the schema and emptyObjectFields set to populateRequiredDefaults', () => {
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ arrayConfirm: [] });
      });
      it('test nested object with $data in the schema and emptyObjectFields set to skipEmptyDefaults', () => {
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({});
      });
      it('test nested object with $data in the schema and emptyObjectFields set to skipDefaults', () => {
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({});
      });
    });
    describe('default form state behavior: ignore min items unless required', () => {
      it('should return empty data for an optional array property with minItems', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalArray: {
              type: 'array',
              minItems: 2,
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'requiredOnly' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({});
      });
      it('should return empty array when given an empty array as form data for an optional array property with minItems', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalArray: {
              type: 'array',
              minItems: 2,
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'requiredOnly' } } },
            schema,
            { rootSchema: schema, rawFormData: { optionalArray: [] } },
          ),
        ).toEqual({ optionalArray: [] });
      });
      it('should return undefined filled array for a required array property with minItems', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredArray: {
              type: 'array',
              items: { type: 'string' },
              minItems: 2,
            },
          },
          required: ['requiredArray'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'requiredOnly' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredArray: [undefined, undefined] });
      });
      it('should return defaults array for a required array property with minItems', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredArray: {
              type: 'array',
              items: { type: 'string' },
              minItems: 2,
              default: ['default0', 'default1'],
            },
          },
          required: ['requiredArray'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'requiredOnly' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredArray: ['default0', 'default1'] });
      });
      it('should not combine defaults with raw form data for a required array property with minItems', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredArray: {
              type: 'array',
              items: { type: 'string', default: 'default0' },
              minItems: 2,
            },
          },
          required: ['requiredArray'],
        };
        // merging defaults with formData does not happen in computeDefaults, regardless of parameters
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'requiredOnly' } } },
            schema,
            { rootSchema: schema, rawFormData: { requiredArray: ['raw0'] } },
          ),
        ).toEqual({ requiredArray: ['default0', 'default0'] });
      });
    });
    describe('default form state behaviour: allOf = "populateDefaults"', () => {
      it('should populate default values correctly', () => {
        const schema: RJSFSchema = {
          title: 'Example',
          type: 'object',
          properties: {
            animalInfo: {
              properties: {
                animal: {
                  type: 'string',
                  default: 'Cat',
                  enum: ['Cat', 'Fish'],
                },
              },
              allOf: [
                {
                  if: {
                    properties: {
                      animal: {
                        const: 'Cat',
                      },
                    },
                  },
                  then: {
                    properties: {
                      food: {
                        type: 'string',
                        default: 'meat',
                        enum: ['meat', 'grass', 'fish'],
                      },
                    },
                    required: ['food'],
                  },
                },
              ],
            },
          },
        };

        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ animalInfo: { animal: 'Cat', food: 'meat' } });
      });
      it('should populate the default of a `$ref` wrapped in a single-element `allOf`', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            animal: { title: 'Animal', allOf: [{ $ref: '#/definitions/Animal' }] },
          },
          required: ['animal'],
          definitions: {
            Animal: { type: 'string', enum: ['Cat', 'Dog', 'Bird'], default: 'Dog' },
          },
        };

        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ animal: 'Dog' });
      });
      it('should populate the defaults of a `$ref` to an object wrapped in a single-element `allOf`', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            pet: { allOf: [{ $ref: '#/definitions/Pet' }] },
          },
          definitions: {
            Pet: {
              type: 'object',
              properties: {
                name: { type: 'string', default: 'Rex' },
                legs: { type: 'integer', default: 4 },
              },
            },
          },
        };

        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ pet: { name: 'Rex', legs: 4 } });
      });
      it('should populate no default for a non-object `allOf` schema that merges to one with no default', () => {
        // A `contains` subschema inside `allOf` merges into the array schema rather than producing a
        // default, so the array property is correctly left out of the result.
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            list: {
              type: 'array',
              items: { type: 'string' },
              allOf: [{ contains: { const: 'a' } }],
            },
          },
        };

        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({});
      });
    });

    describe('default form state behaviour: allOf = "skipDefaults"', () => {
      it('should populate default values correctly', () => {
        const schema: RJSFSchema = {
          title: 'Example',
          type: 'object',
          properties: {
            animalInfo: {
              properties: {
                animal: {
                  type: 'string',
                  default: 'Cat',
                  enum: ['Cat', 'Fish'],
                },
              },
              allOf: [
                {
                  if: {
                    properties: {
                      animal: {
                        const: 'Cat',
                      },
                    },
                  },
                  then: {
                    properties: {
                      food: {
                        type: 'string',
                        default: 'meat',
                        enum: ['meat', 'grass', 'fish'],
                      },
                    },
                    required: ['food'],
                  },
                },
              ],
            },
          },
        };

        expect(
          computeDefaults({ validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } }, schema, {
            rootSchema: schema,
          }),
        ).toEqual({ animalInfo: { animal: 'Cat' } });
      });
      it('should not populate the default of a `$ref` wrapped in a single-element `allOf`', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            animal: { title: 'Animal', allOf: [{ $ref: '#/definitions/Animal' }] },
          },
          required: ['animal'],
          definitions: {
            Animal: { type: 'string', enum: ['Cat', 'Dog', 'Bird'], default: 'Dog' },
          },
        };

        expect(
          computeDefaults({ validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } }, schema, {
            rootSchema: schema,
          }),
        ).toEqual({});
      });
      it("skips the default of a nested field's own allOf but takes its const, where the root's own allOf keeps its default", () => {
        const defaultFormStateBehavior: DefaultFormStateBehavior = { allOf: 'skipDefaults' };
        const context = { validator: testValidator, defaultFormStateBehavior };
        const nestedDefault: RJSFSchema = {
          type: 'object',
          properties: { x: { type: 'number', allOf: [{ default: 3 }] } },
        };
        const nestedConst: RJSFSchema = {
          type: 'object',
          properties: { x: { type: 'number', allOf: [{ const: 3 }] } },
        };
        const rootDefault: RJSFSchema = {
          type: 'object',
          allOf: [{ properties: { x: { type: 'number', default: 3 } } }],
        };
        expect(getDefaultFormState(context, { schema: nestedDefault })).toStrictEqual({});
        expect(getDefaultFormState(context, { schema: nestedConst })).toStrictEqual({ x: 3 });
        expect(getDefaultFormState(context, { schema: rootDefault })).toStrictEqual({ x: 3 });
      });
      describe("takes a const in the option a nested field's allOf member offers (#5895)", () => {
        const C = { a: 1, b: 2 };
        const rootOf = (field: RJSFSchema): RJSFSchema => ({
          type: 'object',
          required: ['x'],
          properties: { x: { type: 'object', ...field } },
        });
        const skipping = { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' as const } };
        // A list of constants is left unpicked unless `constAsDefaults` is explicitly `'always'` (#5944)
        const picking = {
          validator: testValidator,
          defaultFormStateBehavior: { allOf: 'skipDefaults' as const, constAsDefaults: 'always' as const },
        };
        it.each<[string, RJSFSchema]>([
          ['a oneOf', { allOf: [{ oneOf: [{ const: C }] }] }],
          ['an anyOf', { allOf: [{ anyOf: [{ const: C }] }] }],
        ])('in %s', (_, field) => {
          expect(getDefaultFormState(skipping, { schema: rootOf(field) })).toStrictEqual({ x: C });
        });
        it('the option a primitive field shows being the one closest to its data', () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['n'],
            properties: { n: { type: 'number', allOf: [{ oneOf: [{ const: 3 }, { const: 4 }] }] } },
          };
          expect(getDefaultFormState(picking, { schema })).toStrictEqual({ n: 3 });
          expect(getDefaultFormState(skipping, { schema })).toStrictEqual({});
          expect(getDefaultFormState(skipping, { schema, formData: { n: 4 } })).toStrictEqual({ n: 4 });
        });
        it('but skips a default beside the const in the same option', () => {
          const schema = rootOf({
            allOf: [{ oneOf: [{ const: C, properties: { c: { type: 'number', default: 5 } } }] }],
          });
          expect(getDefaultFormState(skipping, { schema })).toStrictEqual({ x: C });
        });
        describe("the option a field's own default names, where it holds no data", () => {
          beforeEach(() => {
            // The mock validator cannot tell which option a value matches, so it answers each check as the real ones do
            testValidator.setReturnValues({ isValid: asRealValidator });
          });
          afterAll(() => {
            testValidator.reset?.();
          });
          it('of a primitive field', () => {
            const schema: RJSFSchema = {
              type: 'object',
              required: ['n'],
              properties: { n: { type: 'number', allOf: [{ oneOf: [{ const: 3 }, { const: 4 }] }], default: 4 } },
            };
            expect(getDefaultFormState(skipping, { schema })).toStrictEqual({ n: 4 });
          });
          it('of an object field', () => {
            const schema = rootOf({
              allOf: [{ oneOf: [{ const: { a: 1 } }, { const: { a: 2 } }] }],
              default: { a: 2 },
            });
            expect(getDefaultFormState(skipping, { schema })).toStrictEqual({ x: { a: 2 } });
          });
        });
        it('but keeps the data the field holds, which picks the option, as for a list the field offers itself', () => {
          const objects = rootOf({ allOf: [{ oneOf: [{ const: { k: 'a', v: 1 } }, { const: { k: 'b', v: 2 } }] }] });
          expect(getDefaultFormState(skipping, { schema: objects, formData: { x: { k: 'b', v: 2 } } })).toStrictEqual({
            x: { k: 'b', v: 2 },
          });
          const numbers: RJSFSchema = {
            type: 'object',
            required: ['n'],
            properties: { n: { type: 'number', allOf: [{ oneOf: [{ const: 1 }, { const: 2 }] }] } },
          };
          expect(getDefaultFormState(skipping, { schema: numbers, formData: { n: 7 } })).toStrictEqual({ n: 7 });
        });
        it("but takes the value an ancestor's const gives the field, which picks the option", () => {
          const schema: RJSFSchema = {
            type: 'object',
            const: { x: { k: 'b', v: 2 } },
            properties: {
              x: { type: 'object', allOf: [{ oneOf: [{ const: { k: 'a', v: 1 } }, { const: { k: 'b', v: 2 } }] }] },
            },
          };
          expect(getDefaultFormState(skipping, { schema })).toStrictEqual({ x: { k: 'b', v: 2 } });
        });
        it("but takes none of a oneOf option's under constAsDefaults: 'skipOneOf', as of the field's own oneOf", () => {
          const skipOneOf = {
            validator: testValidator,
            defaultFormStateBehavior: { constAsDefaults: 'skipOneOf' as const },
          };
          const nested = rootOf({ allOf: [{ oneOf: [{ const: C }] }] });
          const own = rootOf({ oneOf: [{ const: C }] });
          expect(getDefaultFormState(skipOneOf, { schema: nested })).toStrictEqual(
            getDefaultFormState(skipOneOf, { schema: own }),
          );
          expect(getDefaultFormState(skipOneOf, { schema: nested })).toStrictEqual({});
          expect(
            getDefaultFormState(skipOneOf, { schema: rootOf({ allOf: [{ anyOf: [{ const: C }] }] }) }),
          ).toStrictEqual({ x: C });
        });
        it('but takes none where the option the field shows holds none', () => {
          const schema = rootOf({
            allOf: [{ oneOf: [{ properties: { p: { type: 'string' } } }, { const: C }] }],
          });
          expect(getDefaultFormState(skipping, { schema })).toStrictEqual({ x: {} });
          expect(getDefaultFormState(skipping, { schema, formData: { x: { p: 'q' } } })).toStrictEqual({
            x: { p: 'q' },
          });
        });
        it("reads the const of an option written as an allOf, as allOf: 'populateDefaults' reads it", () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['n'],
            properties: { n: { type: 'number', allOf: [{ oneOf: [{ allOf: [{ const: 3 }] }] }] } },
          };
          expect(getDefaultFormState(skipping, { schema })).toStrictEqual({ n: 3 });
        });
        it("takes none where a customMergeAllOf leaves the list out of the field's merge", () => {
          const schema = rootOf({ allOf: [{ oneOf: [{ const: C }] }] });
          const dropping = { ...skipping, customMergeAllOf: (): RJSFSchema => ({ type: 'object' }) };
          expect(getDefaultFormState(dropping, { schema })).toStrictEqual({ x: {} });
        });
        it("in an option's allOf, not the anyOf of the field's own that the option was chosen from", () => {
          const objects = rootOf({ anyOf: [{ title: 'A', allOf: [{ oneOf: [{ const: C }] }] }, { const: { a: 9 } }] });
          expect(getDefaultFormState(skipping, { schema: objects })).toStrictEqual({ x: C });
          const numbers: RJSFSchema = {
            type: 'object',
            required: ['n'],
            properties: {
              n: { type: 'number', anyOf: [{ title: 'A', allOf: [{ oneOf: [{ const: 3 }] }] }, { const: 9 }] },
            },
          };
          expect(getDefaultFormState(skipping, { schema: numbers })).toStrictEqual({ n: 3 });
          const only = (n: RJSFSchema): RJSFSchema => ({ type: 'object', required: ['n'], properties: { n } });
          expect(
            getDefaultFormState(skipping, {
              schema: only({ type: 'number', anyOf: [{ allOf: [{ oneOf: [{ const: 3 }] }] }] }),
            }),
          ).toStrictEqual({ n: 3 });
          expect(
            getDefaultFormState(skipping, { schema: rootOf({ anyOf: [{ allOf: [{ oneOf: [{ const: C }] }] }] }) }),
          ).toStrictEqual({ x: C });
        });
        it("in an option's allOf at the root, as in the same field as a property and under allOf: 'populateDefaults'", () => {
          const field: RJSFSchema = { type: 'number', anyOf: [{ allOf: [{ oneOf: [{ const: 3 }] }] }] };
          const populating = {
            validator: testValidator,
            defaultFormStateBehavior: { allOf: 'populateDefaults' as const },
          };
          const property: RJSFSchema = { type: 'object', properties: { n: field } };
          expect(getDefaultFormState(skipping, { schema: field })).toBe(3);
          expect(getDefaultFormState(skipping, { schema: property })).toStrictEqual({ n: 3 });
          expect(getDefaultFormState(populating, { schema: field })).toBe(3);
          expect(getDefaultFormState(populating, { schema: property })).toStrictEqual({ n: 3 });
        });
        describe("in an option of the field's anyOf, over a default naming none of the constants", () => {
          beforeEach(() => {
            testValidator.setReturnValues({ isValid: asRealValidator });
          });
          afterAll(() => {
            testValidator.reset?.();
          });
          const only = (n: RJSFSchema): RJSFSchema => ({ type: 'object', required: ['n'], properties: { n } });
          const shapes = (constants: RJSFSchema[]): [string, RJSFSchema][] => [
            [
              'beside an allOf of its own',
              { type: 'number', default: 7, allOf: [{ minimum: 0 }], anyOf: [{ oneOf: constants }] },
            ],
            ["in the option's allOf", { type: 'number', default: 7, anyOf: [{ allOf: [{ oneOf: constants }] }] }],
          ];
          it.each(shapes([{ const: 3 }]))('starts from the one constant of a oneOf %s', (_, n) => {
            expect(getDefaultFormState(skipping, { schema: only(n) })).toStrictEqual({ n: 3 });
          });
          it.each(shapes([{ const: 3 }, { const: 4 }]))(
            'starts from the default where a oneOf %s lists several constants (#5944)',
            (_, n) => {
              expect(getDefaultFormState(skipping, { schema: only(n) })).toStrictEqual({ n: 7 });
            },
          );
        });
        describe('as the option of a list the field offers itself is picked', () => {
          beforeEach(() => {
            testValidator.setReturnValues({ isValid: asRealValidator });
          });
          afterAll(() => {
            testValidator.reset?.();
          });
          const ownAndNested = (list: RJSFSchema, field: (list: RJSFSchema) => RJSFSchema) => ({
            own: field(list),
            nested: field({ allOf: [list] }),
          });
          it('an ancestor null naming none of the object constants, as an enum takes it', () => {
            const { own, nested } = ownAndNested({ oneOf: [{ const: C }] }, (list) => ({
              ...rootOf(list),
              default: { x: null },
            }));
            const enumField: RJSFSchema = { ...rootOf({ enum: [C] }), default: { x: null } };
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: own }),
            );
            expect(getDefaultFormState(skipping, { schema: own })).toStrictEqual(
              getDefaultFormState(skipping, { schema: enumField }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual({ x: null });
          });
          it.each<[string, Partial<DefaultFormStateBehavior>]>([
            ['descendantWins', {}],
            ['ancestorWins', { nestedDefaultsPrecedence: 'ancestorWins' }],
          ])('an ancestor default naming none of the object constants under %s, as an enum takes it', (_, behavior) => {
            const { own, nested } = ownAndNested({ oneOf: [{ const: C }] }, (list) => ({
              ...rootOf(list),
              default: { x: {} },
            }));
            const enumField: RJSFSchema = { ...rootOf({ enum: [C] }), default: { x: {} } };
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'skipDefaults' as const, ...behavior },
            };
            expect(getDefaultFormState(context, { schema: nested })).toStrictEqual(
              getDefaultFormState(context, { schema: own }),
            );
            expect(getDefaultFormState(context, { schema: own })).toStrictEqual(
              getDefaultFormState(context, { schema: enumField }),
            );
            expect(getDefaultFormState(context, { schema: nested })).toStrictEqual({ x: {} });
          });
          it('a parent default naming none of the constants, as an enum takes it', () => {
            const { own, nested } = ownAndNested({ oneOf: [{ const: 3 }, { const: 4 }] }, (list) => ({
              type: 'object',
              required: ['n'],
              default: { n: 7 },
              properties: { n: { type: 'number', ...list } },
            }));
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: own }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual({ n: 7 });
          });
          describe.each<[string, DefaultFormStateBehavior['allOf']]>([
            ['skipDefaults', 'skipDefaults'],
            ['populateDefaults', 'populateDefaults'],
          ])('under allOf: %s', (_, allOf) => {
            const context = { validator: testValidator, defaultFormStateBehavior: { allOf } };
            it.each<[string, RJSFSchema]>([
              ['oneOf', { oneOf: [{ const: 3 }, { const: 4 }] }],
              ['anyOf', { anyOf: [{ const: 3 }, { const: 4 }] }],
            ])(
              'the const of a %s an ancestor default names, where the field has no default of its own, as an enum keeps it',
              (_keyword, list) => {
                const { own, nested } = ownAndNested(list, (field) => ({
                  type: 'object',
                  default: { n: 4 },
                  properties: { n: { type: 'number', ...field } },
                }));
                const enumField: RJSFSchema = {
                  type: 'object',
                  default: { n: 4 },
                  properties: { n: { type: 'number', allOf: [{ enum: [3, 4] }] } },
                };
                for (const [formData, initialDefaultsGenerated] of [
                  [undefined, false],
                  [{}, true],
                ] as const) {
                  const props = { formData, initialDefaultsGenerated };
                  expect(getDefaultFormState(context, { schema: nested, ...props })).toStrictEqual(
                    getDefaultFormState(context, { schema: own, ...props }),
                  );
                  expect(getDefaultFormState(context, { schema: own, ...props })).toStrictEqual(
                    getDefaultFormState(context, { schema: enumField, ...props }),
                  );
                  expect(getDefaultFormState(context, { schema: nested, ...props })).toStrictEqual({ n: 4 });
                }
              },
            );
            it.each<
              [string, (field: RJSFSchema, value: string | null) => RJSFSchema, (value: string | null) => unknown]
            >([
              ['its own at the root', (field, value) => ({ ...field, default: value }), (value) => value],
              [
                'its own as a property',
                (field, value) => ({ type: 'object', properties: { c: { ...field, default: value } } }),
                (value) => ({ c: value }),
              ],
              [
                'an ancestor at the root',
                (field, value) => ({ type: 'object', default: { c: value }, properties: { c: field } }),
                (value) => ({ c: value }),
              ],
              [
                'an ancestor as a property',
                (field, value) => ({
                  type: 'object',
                  properties: { o: { type: 'object', default: { c: value }, properties: { c: field } } },
                }),
                (value) => ({ o: { c: value } }),
              ],
            ])('a default of %s naming none of the constants, taken as an enum takes it', (_where, withDefault, at) => {
              const list = { oneOf: [{ const: 'red' }, { const: 'green' }] };
              const enumField: RJSFSchema = { type: 'string', enum: ['red', 'green'] };
              const own: RJSFSchema = { type: 'string', ...list };
              const nested: RJSFSchema = { type: 'string', allOf: [list] };
              for (const [value, data, expected] of [
                ['blue', undefined, 'blue'],
                ['blue', 'purple', 'blue'],
                ['green', undefined, 'green'],
                [null, undefined, null],
                [null, 'purple', null],
              ] as const) {
                const formData = data === undefined ? undefined : at(data);
                // The first pass, the second on the same data, and the second on what the first pass gave
                const defaultsOf = (field: RJSFSchema) => {
                  const schema = withDefault(field, value);
                  const first = getDefaultFormState(context, { schema, formData });
                  return [
                    first,
                    getDefaultFormState(context, { schema, formData, initialDefaultsGenerated: true }),
                    getDefaultFormState(context, { schema, formData: first, initialDefaultsGenerated: true }),
                  ];
                };
                expect(defaultsOf(own)).toStrictEqual(defaultsOf(enumField));
                expect(defaultsOf(nested)).toStrictEqual(defaultsOf(enumField));
                expect(defaultsOf(own)).toStrictEqual([at(expected), at(expected), at(expected)]);
              }
            });
            it.each<[string, RJSFSchema, unknown, unknown, DefaultFormStateBehavior]>([
              ['a NaN', { type: 'number', default: 5 }, NaN, 5, {}],
              [
                "a null under mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'",
                { type: 'string', default: 'blue' },
                null,
                'blue',
                { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
              ],
            ])(
              'a default naming none of the constants over data the defaults replace, %s, as an enum takes it',
              (_data, field, data, expected, behavior) => {
                const replacing = { validator: testValidator, defaultFormStateBehavior: { allOf, ...behavior } };
                const constants = field.type === 'number' ? [3, 4] : ['red', 'green'];
                const list = { oneOf: constants.map((value) => ({ const: value })) };
                const defaultsOf = (values: RJSFSchema) => {
                  const schema: RJSFSchema = { type: 'object', properties: { c: { ...field, ...values } } };
                  return [false, true].map((initialDefaultsGenerated) =>
                    getDefaultFormState(replacing, { schema, formData: { c: data }, initialDefaultsGenerated }),
                  );
                };
                const enumDefaults = defaultsOf({ enum: constants });
                expect(defaultsOf(list)).toStrictEqual(enumDefaults);
                expect(defaultsOf({ allOf: [list] })).toStrictEqual(enumDefaults);
                expect(enumDefaults).toStrictEqual([{ c: expected }, { c: expected }]);
              },
            );
            it.each<[string, Record<string, unknown> | undefined]>([
              ['no data', undefined],
              ['data naming none of the constants', { c: { k: 5 } }],
            ])(
              'an own default naming none of the object constants, beside an ancestor default, on both passes as an enum takes it, with %s',
              (_d, formData) => {
                const list = { oneOf: [{ const: { k: 1 } }, { const: { k: 2 } }] };
                const withDefaults = (field: RJSFSchema): RJSFSchema => ({
                  type: 'object',
                  default: { c: { k: 9 } },
                  properties: { c: { type: 'object', ...field, default: { k: 3 } } },
                });
                const defaultsOf = (field: RJSFSchema) => {
                  const schema = withDefaults(field);
                  const first = getDefaultFormState(context, { schema, formData });
                  const second = getDefaultFormState(context, {
                    schema,
                    formData: first,
                    initialDefaultsGenerated: true,
                  });
                  return [first, second];
                };
                const enumDefaults = defaultsOf({ enum: [{ k: 1 }, { k: 2 }] });
                expect(defaultsOf(list)).toStrictEqual(enumDefaults);
                expect(defaultsOf({ allOf: [list] })).toStrictEqual(enumDefaults);
                expect(enumDefaults).toStrictEqual([{ c: { k: 3 } }, { c: { k: 3 } }]);
              },
            );
            it.each<[string, UiSchema]>([
              ['no entries of their own', { n: { 'ui:initialValue': 4 } }],
              ['entries of their own', { n: { 'ui:initialValue': 4, oneOf: [{}, {}] } }],
            ])("the field's ui:initialValue, its options having %s, which a select renders none of", (_e, uiSchema) => {
              const { own, nested } = ownAndNested({ oneOf: [{ const: 3 }, { const: 4 }] }, (field) => ({
                type: 'object',
                properties: { n: { type: 'number', ...field } },
              }));
              expect(getDefaultFormState(context, { schema: nested, uiSchema })).toStrictEqual(
                getDefaultFormState(context, { schema: own, uiSchema }),
              );
              expect(getDefaultFormState(context, { schema: nested, uiSchema })).toStrictEqual({ n: 4 });
            });
          });
          it.each(['populateRequiredDefaults', 'skipDefaults'] as const)(
            "an optional key left out under emptyObjectFields: '%s'",
            (emptyObjectFields) => {
              const { own, nested } = ownAndNested({ oneOf: [{ const: 3 }] }, (list) => ({
                type: 'object',
                properties: { n: { type: 'number', ...list } },
              }));
              const context = {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' as const, emptyObjectFields },
              };
              expect(getDefaultFormState(context, { schema: nested })).toStrictEqual(
                getDefaultFormState(context, { schema: own }),
              );
              expect(getDefaultFormState(context, { schema: nested })).toStrictEqual({});
            },
          );
          it('no option of a list of constants one of which is null, where the field has no default', () => {
            const { own, nested } = ownAndNested(
              {
                oneOf: [
                  { type: 'string', const: 'a' },
                  { type: 'null', const: null },
                ],
              },
              (list) => ({ type: 'object', required: ['n'], properties: { n: list } }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: own }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual({});
          });
          it("a key only an allOf declares picking by no default, since the fold skips the allOf's", () => {
            const { own, nested } = ownAndNested({ oneOf: [{ type: 'string' }, { const: 4 }] }, (list) => ({
              type: 'object',
              allOf: [{ properties: { n: { default: 4, ...list } } }],
            }));
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: own }),
            );
          });
          it("the object constant taken whole in an option's allOf, not the anyOf of the field's own it was chosen from", () => {
            const field = (option: RJSFSchema) =>
              rootOf({
                properties: { d: { type: 'number', default: 7 } },
                anyOf: [{ title: 'A', ...option }, { const: { a: 9 } }],
              });
            const own = field({ oneOf: [{ const: C }] });
            const nested = field({ allOf: [{ oneOf: [{ const: C }] }] });
            for (const formData of [undefined, { x: C }]) {
              expect(getDefaultFormState(skipping, { schema: nested, formData })).toStrictEqual(
                getDefaultFormState(skipping, { schema: own, formData }),
              );
              expect(getDefaultFormState(skipping, { schema: nested, formData })).toStrictEqual({ x: C });
            }
          });
          it('no const where the option shown is a boolean schema', () => {
            const { own, nested } = ownAndNested({ oneOf: [true, { const: 3 }] }, (list) => ({
              type: 'object',
              required: ['n'],
              properties: { n: { type: 'number', ...list } },
            }));
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: own }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual({});
          });
          it("the const replacing the field's data under constAsDefaults: 'always'", () => {
            const always = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'skipDefaults' as const, constAsDefaults: 'always' as const },
            };
            const numbers = ownAndNested({ oneOf: [{ const: 3 }, { const: 4 }] }, (list) => ({
              type: 'object',
              required: ['n'],
              properties: { n: { type: 'number', ...list } },
            }));
            for (const [formData, expected] of [
              [{ n: 7 }, { n: 3 }],
              [{ n: 4 }, { n: 4 }],
              [{ n: null }, { n: 3 }],
            ]) {
              expect(getDefaultFormState(always, { schema: numbers.nested, formData })).toStrictEqual(
                getDefaultFormState(always, { schema: numbers.own, formData }),
              );
              expect(getDefaultFormState(always, { schema: numbers.nested, formData })).toStrictEqual(expected);
            }
            const objects = ownAndNested({ oneOf: [{ const: C }] }, rootOf);
            expect(getDefaultFormState(always, { schema: objects.nested, formData: { x: null } })).toStrictEqual(
              getDefaultFormState(always, { schema: objects.own, formData: { x: null } }),
            );
          });
          describe("a select over whole values under constAsDefaults: 'always'", () => {
            const always = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'skipDefaults' as const, constAsDefaults: 'always' as const },
            };
            const objects = ownAndNested({ oneOf: [{ const: { a: 1 } }, { const: { a: 2 } }] }, rootOf);
            it('keeping no constant for object data none of them is', () => {
              for (const formData of [{ x: { a: 5 } }, { x: {} }]) {
                // `toEqual`, since the nested field keeps its key as `undefined` where the field's own select drops
                // it, as it does under every setting
                expect(getDefaultFormState(always, { schema: objects.nested, formData })).toEqual(
                  getDefaultFormState(always, { schema: objects.own, formData }),
                );
              }
            });
            it('starting as its ui:initialValue', () => {
              const uiSchema = { x: { 'ui:initialValue': { a: 2 } } };
              expect(getDefaultFormState(always, { schema: objects.nested, uiSchema })).toStrictEqual(
                getDefaultFormState(always, { schema: objects.own, uiSchema }),
              );
              expect(getDefaultFormState(always, { schema: objects.nested, uiSchema })).toStrictEqual({ x: { a: 2 } });
            });
          });
          it.each<[string, unknown, Partial<DefaultFormStateBehavior>]>([
            ['a NaN', Number.NaN, {}],
            [
              "a null under mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined'",
              null,
              { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
            ],
          ])('%s the field holds kept where it has no default, as an enum keeps it', (_, n, behavior) => {
            const { own, nested } = ownAndNested({ oneOf: [{ const: 3 }, { const: 4 }] }, (list) => ({
              type: 'object',
              required: ['n'],
              properties: { n: { type: 'number', ...list } },
            }));
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'skipDefaults' as const, ...behavior },
            };
            expect(getDefaultFormState(context, { schema: nested, formData: { n } })).toStrictEqual(
              getDefaultFormState(context, { schema: own, formData: { n } }),
            );
            const enumField: RJSFSchema = {
              type: 'object',
              required: ['n'],
              properties: { n: { type: 'number', enum: [3, 4] } },
            };
            expect(getDefaultFormState(context, { schema: own, formData: { n } })).toStrictEqual(
              getDefaultFormState(context, { schema: enumField, formData: { n } }),
            );
            expect(getDefaultFormState(context, { schema: nested, formData: { n } })).toStrictEqual({ n });
            // A select over whole values keeps the value as it holds it
            const objects = ownAndNested({ oneOf: [{ const: C }] }, rootOf);
            expect(getDefaultFormState(context, { schema: objects.nested, formData: { x: n } })).toStrictEqual(
              getDefaultFormState(context, { schema: objects.own, formData: { x: n } }),
            );
          });
          it('the const of a key the option declares, as of one the allOf declares itself, its default and required skipped', () => {
            const option: RJSFSchema = {
              properties: { a: { const: 1 }, b: { type: 'number', default: 2 } },
              required: ['b'],
            };
            const nested = rootOf({ allOf: [{ oneOf: [option] }] });
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: rootOf({ allOf: [option] }) }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual({ x: { a: 1 } });
          });
          it.each<[string, RJSFSchema['type'], RJSFSchema, unknown]>([
            ['a oneOf of the option', 'number', { oneOf: [{ oneOf: [{ const: 3 }, { const: 4 }] }] }, {}],
            ["a oneOf in the option's allOf", 'number', { oneOf: [{ allOf: [{ oneOf: [{ const: 3 }] }] }] }, { n: 3 }],
            [
              'a oneOf of the option over objects',
              'object',
              { oneOf: [{ oneOf: [{ properties: { q: { const: 'q' } } }] }] },
              { n: { q: 'q' } },
            ],
          ])('the const of the option shown from %s, a list of several left unpicked', (_, type, list, expected) => {
            const { own, nested } = ownAndNested(list, (field) => ({
              type: 'object',
              required: ['n'],
              properties: { n: { type, ...field } },
            }));
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: own }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(expected);
          });
          it("the const of an anyOf an allOf offers beside the field's own oneOf", () => {
            const oneOf = [{ properties: { p: { const: 'p' } } }];
            const anyOf = [{ properties: { q: { const: 'q' } } }];
            const nested = rootOf({ oneOf, allOf: [{ anyOf }] });
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual(
              getDefaultFormState(skipping, { schema: rootOf({ oneOf, anyOf }) }),
            );
            expect(getDefaultFormState(skipping, { schema: nested })).toStrictEqual({ x: { p: 'p', q: 'q' } });
          });
          it("the const of each of two oneOfs the field's allOf merges, as allOf: 'populateDefaults' takes them", () => {
            const schema = rootOf({
              allOf: [
                { oneOf: [{ properties: { p: { const: 'p' } } }] },
                { oneOf: [{ properties: { q: { const: 'q' } } }] },
              ],
            });
            const populating = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'populateDefaults' as const },
            };
            expect(getDefaultFormState(skipping, { schema })).toStrictEqual(
              getDefaultFormState(populating, { schema }),
            );
            expect(getDefaultFormState(skipping, { schema })).toStrictEqual({ x: { p: 'p', q: 'q' } });
          });
          it.each<[string, UiSchema]>([
            ['no entry of its own', { x: { k: { 'ui:initialValue': 5 }, a: { 'ui:initialValue': 7 } } }],
            ['an entry of its own', { x: { k: { 'ui:initialValue': 5 }, a: { 'ui:initialValue': 7 }, oneOf: [{}] } }],
            [
              // `null`, which only untyped code can write, gives the option no uiSchema of its own
              'a null entry',
              {
                x: { k: { 'ui:initialValue': 5 }, a: { 'ui:initialValue': 7 }, oneOf: [null] as unknown as UiSchema[] },
              },
            ],
          ])(
            'the ui:initialValue of a key the field declares itself, beside the const of the option shown, with %s',
            (name, uiSchema) => {
              const { own, nested } = ownAndNested({ oneOf: [{ properties: { a: { const: 3 } } }] }, (list) =>
                rootOf({ properties: { k: { type: 'number' } }, ...list }),
              );
              // An option with an entry of its own renders the keys it declares with that entry, not the field's
              const a = name === 'no entry of its own' ? 7 : 3;
              expect(getDefaultFormState(skipping, { schema: nested, uiSchema })).toStrictEqual({ x: { k: 5, a } });
              expect(getDefaultFormState(skipping, { schema: own, uiSchema })).toStrictEqual({ x: { k: 5, a } });
            },
          );
          it('the ui:initialValue of a key named __proto__ the field declares itself, beside an option with an entry of its own', () => {
            const { own, nested } = ownAndNested({ oneOf: [{ properties: { a: { const: 3 } } }] }, (list) =>
              rootOf({ properties: JSON.parse('{ "__proto__": { "type": "number" } }'), ...list }),
            );
            const uiSchema: UiSchema = {
              x: { ...JSON.parse('{ "__proto__": { "ui:initialValue": 5 } }'), oneOf: [{}] },
            };
            const expected = { x: { ...JSON.parse('{ "__proto__": 5 }'), a: 3 } };
            expect(getDefaultFormState(skipping, { schema: nested, uiSchema })).toStrictEqual(expected);
            expect(getDefaultFormState(skipping, { schema: own, uiSchema })).toStrictEqual(expected);
          });
          describe.each<[string, DefaultFormStateBehavior | undefined]>([
            ['no defaultFormStateBehavior', undefined],
            ['allOf: skipDefaults', { allOf: 'skipDefaults' }],
            ['allOf: populateDefaults', { allOf: 'populateDefaults' }],
          ])('under %s', (_, defaultFormStateBehavior) => {
            it.each<[string, Record<string, unknown> | undefined]>([
              ['no data', undefined],
              ['an empty object', { x: {} }],
            ])('the null of a type: null key beside the option const, with %s', (__, formData) => {
              const { own, nested } = ownAndNested(
                { oneOf: [{ properties: { a: { const: 1 }, n: { type: 'null' } } }] },
                rootOf,
              );
              const context = { validator: testValidator, defaultFormStateBehavior };
              expect(getDefaultFormState(context, { schema: own, formData })).toStrictEqual({ x: { a: 1, n: null } });
              expect(getDefaultFormState(context, { schema: nested, formData })).toStrictEqual({
                x: { a: 1, n: null },
              });
            });
          });
          it("the null of a type: null key beside the option const under constAsDefaults: 'never', as without it", () => {
            const option: RJSFSchema = { properties: { a: { const: 1 }, n: { type: 'null' } } };
            const { own, nested } = ownAndNested({ oneOf: [option] }, rootOf);
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'skipDefaults' as const, constAsDefaults: 'never' as const },
            };
            expect(getDefaultFormState(context, { schema: rootOf({ allOf: [option] }) })).toStrictEqual({
              x: { n: null },
            });
            expect(getDefaultFormState(context, { schema: own })).toStrictEqual({ x: { n: null } });
            expect(getDefaultFormState(context, { schema: nested })).toStrictEqual({ x: { n: null } });
          });
          it.each<[string, RJSFSchema['properties']]>([
            ['a const', { z: { const: 9 } }],
            ['a const and a type: null', { z: { const: 9 }, n: { type: 'null' } }],
          ])(
            'no key of %s the option declares where the field forbids it, as an allOf declaring it gives none',
            (_k, properties) => {
              const closed = (field: RJSFSchema) =>
                rootOf({ additionalProperties: false, properties: { a: {} }, ...field });
              const option: RJSFSchema = { properties };
              const populating = {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'populateDefaults' as const },
              };
              expect(getDefaultFormState(skipping, { schema: closed({ allOf: [option] }) })).toStrictEqual({ x: {} });
              expect(
                getDefaultFormState(populating, { schema: closed({ allOf: [{ oneOf: [option] }] }) }),
              ).toStrictEqual({ x: {} });
              expect(getDefaultFormState(skipping, { schema: closed({ allOf: [{ oneOf: [option] }] }) })).toStrictEqual(
                {
                  x: {},
                },
              );
            },
          );
          describe.each<[string, DefaultFormStateBehavior]>([
            ['allOf: skipDefaults', { allOf: 'skipDefaults' }],
            ['allOf: populateDefaults', { allOf: 'populateDefaults' }],
          ])('under %s', (_b, behavior) => {
            const context = { validator: testValidator, defaultFormStateBehavior: behavior };
            const bothPasses = (schema: RJSFSchema, formData?: unknown) => {
              const first = getDefaultFormState(context, { schema, formData });
              return [first, getDefaultFormState(context, { schema, formData: first, initialDefaultsGenerated: true })];
            };
            it.each<[string, { a: number }]>([
              ['naming another constant', { a: 1 }],
              ['naming none of the constants', { a: 3 }],
            ])("the field's own object const over its default %s, as an enum takes it", (_d, fieldDefault) => {
              const field = (values: RJSFSchema): RJSFSchema =>
                rootOf({ const: { a: 2 }, default: fieldDefault, ...values });
              const list = { oneOf: [{ const: { a: 1 } }, { const: { a: 2 } }] };
              const enumDefaults = bothPasses(field({ enum: [{ a: 1 }, { a: 2 }] }));
              expect(bothPasses(field(list))).toStrictEqual(enumDefaults);
              expect(bothPasses(field({ allOf: [list] }))).toStrictEqual(enumDefaults);
              expect(enumDefaults).toStrictEqual([{ x: { a: 2 } }, { x: { a: 2 } }]);
            });
            it.each<[string, (field: RJSFSchema) => RJSFSchema, unknown, unknown]>([
              ['its own at the root', (field) => ({ ...field, default: 4 }), NaN, 4],
              [
                'its own as a property',
                (field) => ({ type: 'object', properties: { n: { ...field, default: 4 } } }),
                { n: NaN },
                { n: 4 },
              ],
              [
                'an ancestor as a property',
                (field) => ({ type: 'object', default: { n: 4 }, properties: { n: field } }),
                { n: NaN },
                { n: 4 },
              ],
            ])(
              'the constant a default of %s names over a NaN the defaults replace, as an enum takes it',
              (_where, withDefault, data, expected) => {
                const list = { oneOf: [{ const: 3 }, { const: 4 }] };
                const defaultsOf = (values: RJSFSchema) => bothPasses(withDefault({ type: 'number', ...values }), data);
                const enumDefaults = defaultsOf({ enum: [3, 4] });
                expect(defaultsOf(list)).toStrictEqual(enumDefaults);
                expect(defaultsOf({ allOf: [list] })).toStrictEqual(enumDefaults);
                expect(enumDefaults).toStrictEqual([expected, expected]);
              },
            );
          });
          it("the keys of an option before those of the option its allOf offers, as the field's own list and allOf: 'populateDefaults' order them", () => {
            const inner: RJSFSchema = {
              properties: { p: { const: 1 } },
              allOf: [{ oneOf: [{ properties: { q: { const: 2 } } }] }],
            };
            const { own, nested } = ownAndNested({ oneOf: [inner] }, rootOf);
            const populating = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'populateDefaults' as const },
            };
            const keysOf = (defaults: unknown) =>
              isObject(defaults) && isObject(defaults.x) ? Object.keys(defaults.x) : [];
            expect(keysOf(getDefaultFormState(skipping, { schema: nested }))).toStrictEqual(['p', 'q']);
            expect(keysOf(getDefaultFormState(skipping, { schema: own }))).toStrictEqual(['p', 'q']);
            expect(keysOf(getDefaultFormState(populating, { schema: nested }))).toStrictEqual(['p', 'q']);
          });
          describe.each<[string, DefaultFormStateBehavior]>([
            ['allOf: skipDefaults', { allOf: 'skipDefaults' }],
            ["constAsDefaults: 'never'", { allOf: 'skipDefaults', constAsDefaults: 'never' }],
          ])('under %s, the keys the field merged with the option as an allOf member keeps', (_b, behavior) => {
            const context = { validator: testValidator, defaultFormStateBehavior: behavior };
            const list: RJSFSchema = { oneOf: [{ properties: { z: { const: 9 } } }] };
            it('the null of a type: null key the field declares itself beside additionalProperties: false, as without the option', () => {
              const field = (allOf: RJSFSchema[]) =>
                rootOf({
                  additionalProperties: false,
                  properties: { a: {} },
                  allOf: [{ properties: { a: { type: 'null' } } }, ...allOf],
                });
              expect(getDefaultFormState(context, { schema: field([list]) })).toStrictEqual(
                getDefaultFormState(context, { schema: field([]) }),
              );
              expect(getDefaultFormState(context, { schema: field([list]) })).toStrictEqual({ x: { a: null } });
            });
            it('the keys beside unevaluatedProperties: false, which the option evaluates, as a direct allOf', () => {
              const declared: RJSFSchema = { properties: { q: { const: 4 }, m: { type: 'null' } } };
              const field = (allOf: RJSFSchema[]) =>
                rootOf({ unevaluatedProperties: false, allOf: [declared, ...allOf] });
              const expected =
                behavior.constAsDefaults === 'never' ? { x: { m: null } } : { x: { q: 4, z: 9, m: null } };
              expect(getDefaultFormState(context, { schema: field([list]) })).toStrictEqual(
                getDefaultFormState(context, { schema: field([{ properties: { z: { const: 9 } } }]) }),
              );
              expect(getDefaultFormState(context, { schema: field([list]) })).toStrictEqual(expected);
            });
            it('no key a merge with the additionalProperties schema drops, as a direct allOf', () => {
              const properties = { z: { const: 9 }, n: { type: 'null' as const } };
              const field = (member: RJSFSchema) =>
                rootOf({ additionalProperties: { type: 'string' }, allOf: [member] });
              expect(getDefaultFormState(context, { schema: field({ oneOf: [{ properties }] }) })).toStrictEqual(
                getDefaultFormState(context, { schema: field({ properties }) }),
              );
              expect(getDefaultFormState(context, { schema: field({ oneOf: [{ properties }] }) })).toStrictEqual({
                x: {},
              });
            });
          });
        });
      });
      describe('gives a field the const of a then/else in an allOf member as of one of its own (#5895)', () => {
        beforeEach(() => {
          // The mock validator cannot evaluate an `if`, so it answers each check as the real ones do
          testValidator.setReturnValues({ isValid: asRealValidator });
        });
        afterAll(() => {
          testValidator.reset?.();
        });
        const C = { a: 1, b: 2 };
        /** The field `x`, of type `type`, with `conditional` written on it or in a member of its `allOf` */
        const placed = (type: 'object' | 'number' | 'string' | 'null', conditional: RJSFSchema, inAllOf: boolean) =>
          inAllOf ? { type, allOf: [conditional] } : { type, ...conditional };
        const rootOf = (x: RJSFSchema, required = true): RJSFSchema => ({
          type: 'object',
          ...(required ? { required: ['x'] } : {}),
          properties: { x },
        });
        const PLACEMENTS = [
          ['in an allOf member', true],
          ['on the field', false],
        ] as const;
        const OFF_OR_ON: RJSFSchema = { if: { const: false }, then: { const: false }, else: { const: true } };
        const OBJECT_CONDITIONALS: [string, RJSFSchema][] = [
          ['if: true', { if: true, then: { const: C } }],
          ['if: {}', { if: {}, then: { const: C } }],
          ["if: { type: 'object' }", { if: { type: 'object' }, then: { const: C } }],
          [
            'an if on a property the field leaves out',
            { if: { properties: { t: { const: 'a' } } }, then: { const: C } },
          ],
          ['if: false with an else', { if: false, then: {}, else: { const: C } }],
        ];
        describe.each(PLACEMENTS)('%s', (_placement, inAllOf) => {
          it.each(OBJECT_CONDITIONALS)(
            'fills an object field with the const of a branch whose %s takes {}, under every setting',
            (_name, conditional) => {
              const x = placed('object', conditional, inAllOf);
              const behaviors: DefaultFormStateBehavior[] = [
                { allOf: 'skipDefaults' },
                { allOf: 'populateDefaults' },
                { allOf: 'skipDefaults', emptyObjectFields: 'populateRequiredDefaults' },
                { allOf: 'skipDefaults', constAsDefaults: 'always' },
              ];
              for (const defaultFormStateBehavior of behaviors) {
                const context = { validator: testValidator, defaultFormStateBehavior };
                expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual({ x: C });
              }
              const skipping = {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' as const },
              };
              expect(getDefaultFormState(skipping, { schema: rootOf(x, false) })).toStrictEqual({ x: C });
            },
          );
          it.each(OBJECT_CONDITIONALS)(
            'leaves the branch of an empty object field whose %s unresolved under skipEmptyDefaults',
            (_name, conditional) => {
              const context = {
                validator: testValidator,
                defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' as const },
              };
              const x = placed('object', conditional, inAllOf);
              expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual({});
              expect(getDefaultFormState(context, { schema: rootOf(x, false) })).toStrictEqual({});
            },
          );
          it('leaves the if of an empty primitive field unresolved under skipEmptyDefaults, at the root too', () => {
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' as const },
            };
            const x = placed('number', { if: { type: 'number' }, then: { const: 3 } }, inAllOf);
            expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual({});
            expect(getDefaultFormState(context, { schema: x })).toBeUndefined();
          });
          it('leaves an object field without the const of a then whose if rejects {}, the value the field holds', () => {
            const x = placed('object', { if: { required: ['a'] }, then: { const: C } }, inAllOf);
            const skipping = { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' as const } };
            expect(getDefaultFormState(skipping, { schema: rootOf(x) })).toStrictEqual({ x: {} });
          });
          it('decides the if of an object field by {}, not by the primitive const of a branch', () => {
            const conditional: RJSFSchema = { if: { type: 'null' }, then: { const: null }, else: { const: C } };
            const skipping = { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' as const } };
            const x = placed('object', conditional, inAllOf);
            expect(getDefaultFormState(skipping, { schema: rootOf(x) })).toStrictEqual({ x: C });
          });
          it.each<[string, 'number' | 'string' | 'null', RJSFSchema, GenericObjectType]>([
            [
              "fills the null const of a then whose if: { type: 'null' } takes it",
              'null',
              { if: { type: 'null' }, then: { const: null } },
              { x: null },
            ],
            ['fills the const of a then under if: true', 'number', { if: true, then: { const: 3 } }, { x: 3 }],
            ['fills the const of a then under if: {}', 'number', { if: {}, then: { const: 3 } }, { x: 3 }],
            ['fills the const of an else under if: false', 'number', { if: false, else: { const: 3 } }, { x: 3 }],
            [
              "leaves the const of a then whose if: { type: 'number' } names its type unfilled",
              'number',
              { if: { type: 'number' }, then: { const: 3 } },
              {},
            ],
            [
              'leaves the const of a then whose if holds only annotations unfilled',
              'number',
              { if: { title: 'any', description: 'value', $comment: 'c', examples: [1] }, then: { const: 3 } },
              {},
            ],
            [
              'leaves the const of an else under if: { not: {} } unfilled',
              'number',
              { if: { not: {} }, else: { const: 3 } },
              {},
            ],
            [
              "leaves the const of a then whose if: { type: ['number', 'string'] } names its type unfilled",
              'number',
              { if: { type: ['number', 'string'] }, then: { const: 3 } },
              {},
            ],
            [
              "leaves the const of a then whose if: { type: 'integer' } takes some values it holds unfilled",
              'number',
              { if: { type: 'integer' }, then: { const: 3 } },
              {},
            ],
            [
              'leaves the const of a then whose if: { minimum: 10 } a value would decide unfilled',
              'number',
              { if: { minimum: 10 }, then: { const: 10 } },
              {},
            ],
            [
              'leaves the const of an else whose if: { maximum: 10 } not every value it holds meets unfilled',
              'number',
              { if: { maximum: 10 }, else: { const: 10 } },
              {},
            ],
            [
              "leaves the const of a then whose if: { type: 'object' } rejects every value it holds unfilled",
              'number',
              { if: { type: 'object' }, then: { const: 3 } },
              {},
            ],
            [
              'leaves the const of a then whose if: { maxLength: 0 } a value would decide unfilled',
              'string',
              { if: { maxLength: 0 }, then: { const: 'z' } },
              {},
            ],
            [
              'fills the const of the one option a then offers under if: true',
              'number',
              { if: true, then: { oneOf: [{ const: 3 }] } },
              { x: 3 },
            ],
          ])('%s in an empty primitive field, under either allOf setting', (_name, type, conditional, expected) => {
            const x = placed(type, conditional, inAllOf);
            for (const allOf of ['skipDefaults', 'populateDefaults'] as const) {
              const context = { validator: testValidator, defaultFormStateBehavior: { allOf } };
              expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual(expected);
            }
          });
          it.each<[string, RJSFSchema, GenericObjectType]>([
            [
              "keeps the NaN where only a then whose if: { type: 'number' } names its type gives a const",
              { if: { type: 'number' }, then: { const: 10 } },
              { x: Number.NaN },
            ],
            [
              'keeps the NaN where only a then whose if a value would decide gives a const',
              { if: { minimum: 10 }, then: { const: 10 } },
              { x: Number.NaN },
            ],
            [
              'keeps the NaN where only an else whose if not every value meets gives a const',
              { if: { maximum: 10 }, else: { const: 10 } },
              { x: Number.NaN },
            ],
          ])(
            'decides a number field holding a NaN the defaults replace as an empty one: %s',
            (_name, conditional, expected) => {
              const x = placed('number', conditional, inAllOf);
              for (const allOf of ['skipDefaults', 'populateDefaults'] as const) {
                const context = { validator: testValidator, defaultFormStateBehavior: { allOf } };
                expect(getDefaultFormState(context, { schema: rootOf(x), formData: { x: Number.NaN } })).toStrictEqual(
                  expected,
                );
              }
            },
          );
          it.each(DEPENDENCY_SPELLINGS)(
            'fills an object field with the const of the option a dependencies entry offers, whatever data it holds (%s)',
            (_, spell) => {
              const dependencies = { k: { oneOf: [{ const: { k: 'a', z: 1 } }] } };
              const x = spell({
                type: 'object' as const,
                properties: { k: { type: 'string' as const, default: 'a' } },
                ...(inAllOf ? { allOf: [{ dependencies }] } : { dependencies }),
              });
              const skipping = {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' as const },
              };
              for (const formData of [undefined, { x: {} }, { x: { k: 'a' } }]) {
                expect(getDefaultFormState(skipping, { schema: rootOf(x), formData })).toStrictEqual({
                  x: { k: 'a', z: 1 },
                });
              }
            },
          );
          it.each(DEPENDENCY_SPELLINGS)(
            'keeps an object field whose default qualifies a dependencies entry offering an enum as the same entry on the field does (%s)',
            (_, spell) => {
              const dependencies = { k: { enum: [{ k: 'a', z: 1 }] } };
              const x = spell({
                type: 'object' as const,
                properties: { k: { type: 'string' as const, default: 'a' } },
                ...(inAllOf ? { allOf: [{ dependencies }] } : { dependencies }),
              });
              const skipping = {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' as const },
              };
              expect(getDefaultFormState(skipping, { schema: rootOf(x) })).toStrictEqual({ x: { k: 'a' } });
            },
          );
        });
        it('keeps the default of an object field whose allOf member offers options beside dependencies under skipDefaults', () => {
          const options = ['a', 'b'].map((k, index) => ({
            properties: { k: { const: k }, z: { type: 'number' as const, default: index } },
          }));
          const member = {
            dependencies: { k: { properties: { w: { type: 'number' as const, default: 7 } } } },
            oneOf: options,
            if: { properties: { k: { const: 'b' } } },
            then: { properties: { q: { default: 'Q' } } },
          };
          const x = { type: 'object' as const, properties: { k: { type: 'string' as const, default: 'b' } } };
          const schema = rootOf({ ...x, allOf: [member] });
          const context = { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' as const } };
          for (const formData of [undefined, { x: {} }]) {
            expect(getDefaultFormState(context, { schema, formData })).toStrictEqual({ x: { k: 'b' } });
          }
        });
        describe.each(PLACEMENTS)(
          'decides the if of a primitive field by the default it holds, %s',
          (_placement, inAllOf) => {
            const thenTen: RJSFSchema = { if: { maximum: 7 }, then: { const: 10 } };
            const thenThree: RJSFSchema = { if: { maximum: 3 }, then: { const: 3 } };
            const elseTen: RJSFSchema = { if: { minimum: 7 }, else: { const: 10 } };
            const BEHAVIORS: DefaultFormStateBehavior[] = [
              {},
              { constAsDefaults: 'always' },
              { allOf: 'populateDefaults' },
              { emptyObjectFields: 'skipEmptyDefaults' },
            ];
            const withDefault = (conditional: RJSFSchema, value: number) => ({
              ...placed('number', conditional, inAllOf),
              default: value,
            });
            it.each<[string, RJSFSchema, number]>([
              ['fills the const of a then whose if takes its own default', thenTen, 10],
              ['keeps its own default where the if rejects it', thenThree, 5],
              ['fills the const of an else whose if rejects its own default', elseTen, 10],
            ])('%s', (_name, conditional, expected) => {
              for (const defaultFormStateBehavior of BEHAVIORS) {
                const context = { validator: testValidator, defaultFormStateBehavior };
                const schema = rootOf(withDefault(conditional, 5));
                expect(getDefaultFormState(context, { schema })).toStrictEqual({ x: expected });
                expect(getDefaultFormState(context, { schema, formData: { x: Number.NaN } })).toStrictEqual({
                  x: expected,
                });
              }
            });
            it.each<[string, RJSFSchema, number]>([
              ['fills the const of a then whose if takes an inherited default', thenTen, 10],
              ['keeps an inherited default where the if rejects it', thenThree, 5],
            ])('%s', (_name, conditional, expected) => {
              const schema: RJSFSchema = { ...rootOf(placed('number', conditional, inAllOf)), default: { x: 5 } };
              for (const defaultFormStateBehavior of BEHAVIORS) {
                const context = { validator: testValidator, defaultFormStateBehavior };
                expect(getDefaultFormState(context, { schema })).toStrictEqual({ x: expected });
              }
            });
            it.each<[string, RJSFSchema['else'], number]>([
              ['fills the const of a then whose if takes its own default beside an else of true', true, 10],
              ['keeps its own default where a then takes it and an else of false rejects the const', false, 5],
            ])('%s (#5916)', (_name, otherwise, expected) => {
              const context = { validator: testValidator };
              const schema = rootOf(withDefault({ ...thenTen, else: otherwise }, 5));
              expect(getDefaultFormState(context, { schema })).toStrictEqual({ x: expected });
            });
            it('checks the default that wins of its own and an inherited one', () => {
              const schema: RJSFSchema = { ...rootOf(withDefault(thenThree, 1)), default: { x: 5 } };
              const descendant = { validator: testValidator };
              expect(getDefaultFormState(descendant, { schema })).toStrictEqual({ x: 3 });
              const ancestor = {
                validator: testValidator,
                defaultFormStateBehavior: { nestedDefaultsPrecedence: 'ancestorWins' as const },
              };
              expect(getDefaultFormState(ancestor, { schema })).toStrictEqual({ x: 5 });
            });
            it('checks its own default where a then or a dependencies entry of its object declares it', () => {
              const context = { validator: testValidator };
              const declaring: RJSFSchema = { required: ['x'], properties: { x: withDefault(thenThree, 5) } };
              const kind = { kind: { type: 'string', default: 'a' } } as const;
              const viaDependencies: RJSFSchema = {
                type: 'object',
                properties: kind,
                dependencies: { kind: declaring },
              };
              const viaThen: RJSFSchema = {
                type: 'object',
                properties: kind,
                if: { properties: { kind: { const: 'a' } } },
                then: declaring,
              };
              for (const schema of [viaDependencies, viaThen]) {
                expect(getDefaultFormState(context, { schema })).toStrictEqual({ kind: 'a', x: 5 });
              }
            });
            it('checks the default of the root field', () => {
              const context = { validator: testValidator };
              expect(getDefaultFormState(context, { schema: withDefault(thenTen, 5) })).toBe(10);
              expect(getDefaultFormState(context, { schema: withDefault(thenThree, 5) })).toBe(5);
            });
            it('checks a null default as null, own or inherited', () => {
              const nullOrOne: RJSFSchema = { if: { type: 'null' }, then: { const: null }, else: { const: 1 } };
              const ownNull = (type: RJSFSchema['type']): RJSFSchema => ({
                type,
                default: null,
                ...(inAllOf ? { allOf: [nullOrOne] } : nullOrOne),
              });
              const inheritedNull: RJSFSchema = {
                ...rootOf({ type: ['number', 'null'], ...(inAllOf ? { allOf: [nullOrOne] } : nullOrOne) }),
                default: { x: null },
              };
              for (const defaultFormStateBehavior of BEHAVIORS) {
                const context = { validator: testValidator, defaultFormStateBehavior };
                const optional: RJSFSchema = { type: 'object', properties: { x: ownNull('null') } };
                expect(getDefaultFormState(context, { schema: optional })).toStrictEqual({ x: null });
                expect(getDefaultFormState(context, { schema: rootOf(ownNull(['number', 'null'])) })).toStrictEqual({
                  x: null,
                });
                expect(getDefaultFormState(context, { schema: ownNull(['number', 'null']) })).toBeNull();
                expect(getDefaultFormState(context, { schema: inheritedNull })).toStrictEqual({ x: null });
              }
            });
            it('checks null data as null, as the null default is checked (#5916)', () => {
              const nullOrThree: RJSFSchema = { if: { type: 'null' }, then: { const: null }, else: { const: 3 } };
              const x: RJSFSchema = {
                type: ['number', 'null'],
                default: null,
                ...(inAllOf ? { allOf: [nullOrThree] } : nullOrThree),
              };
              const noDefault: RJSFSchema = { ...x, default: undefined };
              const context = {
                validator: testValidator,
                defaultFormStateBehavior: { constAsDefaults: 'always' as const },
              };
              for (const field of [x, noDefault]) {
                expect(getDefaultFormState(context, { schema: rootOf(field), formData: { x: null } })).toStrictEqual({
                  x: null,
                });
                expect(getDefaultFormState(context, { schema: field, formData: null })).toBeNull();
              }
              expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual({ x: null });
              expect(getDefaultFormState(context, { schema: x })).toBeNull();
            });
            it("checks its own default where an ancestor's default wins but its type can't hold it", () => {
              const ancestor = {
                validator: testValidator,
                defaultFormStateBehavior: { nestedDefaultsPrecedence: 'ancestorWins' as const },
              };
              for (const inherited of [null, 'a']) {
                const schema: RJSFSchema = { ...rootOf(withDefault(thenThree, 5)), default: { x: inherited } };
                expect(getDefaultFormState(ancestor, { schema })).toStrictEqual({ x: 5 });
              }
              const rejected: RJSFSchema = { ...rootOf(withDefault(elseTen, 5)), default: { x: false } };
              expect(getDefaultFormState(ancestor, { schema: rejected })).toStrictEqual({ x: 10 });
            });
            it.each<[string, RJSFSchema, number]>([
              ['fills the const of a then whose if takes the default of the option it shows', thenTen, 10],
              ['keeps the default of the option it shows where the if rejects it', thenThree, 5],
              ['fills the const of an else whose if rejects the default of the option it shows', elseTen, 10],
            ])('%s', (_name, conditional, expected) => {
              const context = { validator: testValidator };
              for (const keyword of ['oneOf', 'anyOf']) {
                const options = { [keyword]: [withDefault(conditional, 5), { type: 'string' }] };
                expect(getDefaultFormState(context, { schema: rootOf(options) })).toStrictEqual({ x: expected });
                expect(getDefaultFormState(context, { schema: options })).toBe(expected);
                const list: RJSFSchema = { type: 'array', minItems: 1, items: options };
                expect(getDefaultFormState(context, { schema: rootOf(list) })).toStrictEqual({ x: [expected] });
              }
            });
          },
        );
        it('checks a root null form data as null, which an if of only object keywords accepts, and no data as {} (#5916)', () => {
          const context = { validator: testValidator };
          const schema: RJSFSchema = {
            type: 'object',
            if: { required: ['a'] },
            then: { properties: { a: { default: 1 } } },
          };
          expect(getDefaultFormState(context, { schema })).toStrictEqual({});
          expect(getDefaultFormState(context, { schema, formData: null })).toStrictEqual({ a: 1 });
        });
        it('checks the {} a fill puts over a root null form data again, so the branch it takes fills on the first fill (#5916)', () => {
          const context = { validator: testValidator };
          const schema: RJSFSchema = {
            type: 'object',
            if: { required: ['a'] },
            then: { properties: { a: { title: 'A' } } },
            else: { properties: { c: { default: 2 } } },
          };
          const filled = getDefaultFormState(context, { schema, formData: null });
          expect(filled).toStrictEqual({ c: 2 });
          expect(getDefaultFormState(context, { schema, formData: filled })).toStrictEqual({ c: 2 });
        });
        it('fills a handed-out option, and a copy of one, as part of the field offering it, so an empty field takes neither branch of its if (#5916)', () => {
          const context = { validator: testValidator };
          const conditional: RJSFSchema = { if: { minLength: 3 }, then: { title: 'Long', default: 'abcd' } };
          const schema: RJSFSchema = { type: 'string', oneOf: [conditional, { title: 'Other' }] };
          const option = retrieveSchema(context, schema, schema).oneOf?.[0];
          if (typeof option !== 'object') {
            throw new Error('retrieveSchema() handed out no option');
          }
          for (const read of [option, { ...option }]) {
            expect(retrieveSchema(context, read, schema)).not.toHaveProperty('title');
            expect(getDefaultFormState(context, { schema: read, rootSchema: schema })).toBeUndefined();
            expect(computeDefaults(context, read, { rootSchema: schema })).toBeUndefined();
            expect(getFilledDefault(context, read, schema)).toBeUndefined();
            expect(ensureFormDataMatchingSchema(context, read, schema, 'ab')).toBe('ab');
            expect(retrieveSchema(context, read, schema, 'abcd').title).toBe('Long');
          }
          // Not handed out with its field, the option names no type, so its if is checked against `{}`
          expect(getDefaultFormState(context, { schema: conditional, rootSchema: schema })).toBe('abcd');
        });
        describe.each(PLACEMENTS)(
          'takes neither branch of an if of a field holding no value but a constant one, true, {} and false, which decides it, and lets the validator decide one holding a value, %s',
          (_placement, inAllOf) => {
            // The start value and title of the empty field, where its constant `if` decides it
            const THEN: [number, string] = [1, 'Then'];
            const ELSE: [number, string] = [2, 'Else'];
            const IFS: [string, RJSFSchema['if'], boolean, [number, string] | undefined][] = [
              ['true', true, true, THEN],
              ['{}', {}, true, THEN],
              ['false', false, false, ELSE],
              ["{ type: 'number' }", { type: 'number' }, true, undefined],
              ['{ title }', { title: 'any' }, true, undefined],
              ['{ not: { const: 3 } }', { not: { const: 3 } }, false, undefined],
              ['{ const: 3 }', { const: 3 }, true, undefined],
            ];
            it.each(IFS)('if: %s', (_name, condition, metByThree, empty) => {
              const context = { validator: testValidator };
              const filled = placed('number', { if: condition, then: { const: 1 }, else: { const: 2 } }, inAllOf);
              expect(getDefaultFormState(context, { schema: rootOf(filled) })).toStrictEqual(
                empty === undefined ? {} : { x: empty[0] },
              );
              expect(getDefaultFormState(context, { schema: filled })).toBe(empty?.[0]);
              const titled = placed(
                'number',
                { if: condition, then: { title: 'Then' }, else: { title: 'Else' } },
                inAllOf,
              );
              expect(retrieveSchema(context, titled, titled).title).toBe(empty?.[1]);
              expect(retrieveSchema(context, titled, titled, 3).title).toBe(metByThree ? 'Then' : 'Else');
            });
          },
        );
        describe.each(PLACEMENTS)(
          'decides the if of a field holding no value by the constant its $ref chain reaches, as the inline one, %s',
          (_placement, inAllOf) => {
            const definitions: RJSFSchema['definitions'] = {
              always: true,
              any: {},
              never: false,
              aliasOfAlways: { $ref: '#/definitions/always' },
              aliasOfNever: { $ref: '#/definitions/never' },
              num: { type: 'number' },
            };
            const THEN: [number, string] = [1, 'Then'];
            const ELSE: [number, string] = [2, 'Else'];
            it.each<[string, boolean, [number, string] | undefined]>([
              ['always', true, THEN],
              ['any', true, THEN],
              ['never', false, ELSE],
              ['aliasOfAlways', true, THEN],
              ['aliasOfNever', false, ELSE],
              ['num', true, undefined],
            ])('if: { $ref: #/definitions/%s }', (name, metByThree, empty) => {
              const context = { validator: testValidator };
              const condition = { $ref: `#/definitions/${name}` };
              const filled = placed('number', { if: condition, then: { const: 1 }, else: { const: 2 } }, inAllOf);
              expect(getDefaultFormState(context, { schema: { ...rootOf(filled), definitions } })).toStrictEqual(
                empty === undefined ? {} : { x: empty[0] },
              );
              expect(getDefaultFormState(context, { schema: { ...filled, definitions } })).toBe(empty?.[0]);
              const titled: RJSFSchema = {
                ...placed('number', { if: condition, then: { title: 'Then' }, else: { title: 'Else' } }, inAllOf),
                definitions,
              };
              expect(retrieveSchema(context, titled, titled).title).toBe(empty?.[1]);
              expect(retrieveSchema(context, titled, titled, 3).title).toBe(metByThree ? 'Then' : 'Else');
            });
          },
        );
        it('takes neither branch of the if of an empty field whose type comes through a $ref or an allOf', () => {
          const context = { validator: testValidator };
          const $defs = { Num: { type: 'number' as const } };
          const elseOfObject: RJSFSchema = { if: { type: 'object' }, else: { const: 3 } };
          const typeObject: RJSFSchema = { if: { type: 'object' }, then: { const: 3 } };
          const viaRef = (conditional: RJSFSchema) => ({ ...rootOf({ $ref: '#/$defs/Num', ...conditional }), $defs });
          const viaAllOf = (conditional: RJSFSchema) => rootOf({ allOf: [conditional, { type: 'number' }] });
          for (const via of [viaRef, viaAllOf]) {
            expect(getDefaultFormState(context, { schema: via(elseOfObject) })).toStrictEqual({});
            expect(getDefaultFormState(context, { schema: via(typeObject) })).toStrictEqual({});
          }
        });
        describe.each(PLACEMENTS)(
          'takes neither branch of the if of an empty field whose type an allOf member narrows to a primitive, %s',
          (_placement, inAllOf) => {
            it.each<[string, RJSFSchema['type']]>([
              ['a type allowing an object', ['number', 'object']],
              ['a type allowing an array', ['number', 'array']],
            ])('%s', (_name, type) => {
              const context = { validator: testValidator };
              const narrowed = (conditional: RJSFSchema): RJSFSchema =>
                rootOf(
                  inAllOf
                    ? { type, allOf: [{ type: 'number' }, conditional] }
                    : { type, allOf: [{ type: 'number' }], ...conditional },
                );
              expect(
                getDefaultFormState(context, { schema: narrowed({ if: { type: 'object' }, else: { const: 3 } }) }),
              ).toStrictEqual({});
              expect(
                getDefaultFormState(context, { schema: narrowed({ if: { type: 'object' }, then: { const: 3 } }) }),
              ).toStrictEqual({});
            });
          },
        );
        describe.each(PLACEMENTS)(
          'leaves the const a branch reaches through a $ref or an allOf unfilled in an empty primitive field, but under a constant if, %s',
          (_placement, inAllOf) => {
            const $defs = {
              Three: { const: 3 },
              ThreeInAllOf: { allOf: [{ const: 3 }] },
              ToThree: { $ref: '#/$defs/Three' },
            };
            it.each<[string, RJSFSchema]>([
              ['a $ref', { $ref: '#/$defs/Three' }],
              ['an allOf', { allOf: [{ const: 3 }] }],
              ['a $ref to an allOf', { $ref: '#/$defs/ThreeInAllOf' }],
              ['a chain of $refs', { $ref: '#/$defs/ToThree' }],
            ])('%s', (_name, branch) => {
              for (const allOf of ['skipDefaults', 'populateDefaults'] as const) {
                const context = { validator: testValidator, defaultFormStateBehavior: { allOf } };
                const fill = (conditional: RJSFSchema) =>
                  getDefaultFormState(context, {
                    schema: { ...rootOf(placed('number', conditional, inAllOf)), $defs },
                  });
                expect(fill({ if: {}, then: branch })).toStrictEqual({ x: 3 });
                expect(fill({ if: { type: 'number' }, then: branch })).toStrictEqual({});
                expect(fill({ if: { type: 'object' }, then: branch })).toStrictEqual({});
                expect(fill({ if: { maximum: 2 }, else: branch })).toStrictEqual({});
              }
            });
          },
        );
        it('checks the if of an integer field narrowed by a number one, or the other way round, against the default it inherits', () => {
          const context = { validator: testValidator };
          for (const [own, member] of [
            ['integer', 'number'],
            ['number', 'integer'],
          ] as const) {
            const schema: RJSFSchema = {
              type: 'object',
              default: { x: 5 },
              properties: { x: { type: own, allOf: [{ type: member }], if: { maximum: 7 }, then: { const: 10 } } },
            };
            expect(getDefaultFormState(context, { schema })).toStrictEqual({ x: 10 });
          }
        });
        it("takes neither branch of an empty number field's if: { type: 'number', minimum: 1 } under every constAsDefaults, so its else's default does not fill it", () => {
          const schema: RJSFSchema = rootOf(
            { type: 'number', if: { type: 'number', minimum: 1 }, then: { const: 5 }, else: { default: 0 } },
            false,
          );
          for (const constAsDefaults of ['always', 'skipOneOf', 'never'] as const) {
            const context = { validator: testValidator, defaultFormStateBehavior: { constAsDefaults } };
            expect(getDefaultFormState(context, { schema })).toStrictEqual({});
          }
          expect(getDefaultFormState({ validator: testValidator }, { schema })).toStrictEqual({});
        });
        it('takes the else of each if of an empty enum field that tests the value its then pins, so no then is taken', () => {
          const titled: RJSFSchema = {
            type: 'string',
            enum: ['a', 'b'],
            allOf: [
              { if: { const: 'a' }, then: { const: 'a', title: 'A' } },
              { if: { const: 'b' }, then: { const: 'b', title: 'B' } },
            ],
          };
          const single: RJSFSchema = {
            type: 'string',
            enum: ['a', 'b'],
            if: { const: 'a' },
            then: { const: 'a' },
            else: { title: 'other' },
          };
          for (const allOf of ['skipDefaults', 'populateDefaults'] as const) {
            const context = { validator: testValidator, defaultFormStateBehavior: { allOf } };
            expect(getDefaultFormState(context, { schema: rootOf(titled, false) })).toStrictEqual({});
            expect(getDefaultFormState(context, { schema: rootOf(single, false) })).toStrictEqual({});
          }
        });
        it('checks the type-only if of an empty field with no type against {}, so its then makes it null', () => {
          const x: RJSFSchema = { if: { type: 'object' }, then: { type: 'null' }, else: { minimum: 3 } };
          expect(getDefaultFormState({ validator: testValidator }, { schema: rootOf(x, false) })).toStrictEqual({
            x: null,
          });
        });
        it('checks the if of a field with no type against {} while it is empty, so a value does not swap the branch its object or array keywords gave it', () => {
          const context = { validator: testValidator };
          const byProperty: RJSFSchema = {
            if: { properties: { a: { const: 1 } } },
            then: { properties: { b: { type: 'string', default: 'B' } } },
            else: { properties: { c: { type: 'string' } } },
          };
          expect(getDefaultFormState(context, { schema: byProperty })).toStrictEqual({ b: 'B' });
          expect(Object.keys(retrieveSchema(context, byProperty, byProperty).properties ?? {})).toStrictEqual(['b']);
          expect(
            Object.keys(retrieveSchema(context, byProperty, byProperty, { c: 'z' }).properties ?? {}),
          ).toStrictEqual(['b']);
          const byLength: RJSFSchema = {
            items: { type: 'string' },
            if: { maxItems: 3 },
            then: { title: 'Short' },
            else: { title: 'Long' },
          };
          for (const data of [undefined, []]) {
            expect(retrieveSchema(context, byLength, byLength, data).title).toBe('Short');
          }
        });
        it('takes neither branch of an if whose keywords constrain no value of the type of the empty field, and the then the validator gives once the field holds one', () => {
          const context = { validator: testValidator };
          const titled = (type: 'number' | 'string', condition: RJSFSchema): RJSFSchema => ({
            type,
            if: condition,
            then: { title: 'A', default: type === 'number' ? 5 : 'x' },
            else: { title: 'B' },
          });
          for (const schema of [
            titled('number', { minLength: 1 }),
            titled('string', { minimum: 10 }),
            titled('string', { properties: { a: { const: 1 } } }),
          ]) {
            const held = schema.type === 'number' ? 5 : 'x';
            expect(retrieveSchema(context, schema, schema).title).toBeUndefined();
            expect(retrieveSchema(context, schema, schema, held).title).toBe('A');
            expect(getDefaultFormState(context, { schema: rootOf(schema) })).toStrictEqual({});
          }
        });
        it('reads the type of an empty field with no type off its enum or const, as of the same field with the type written, so it takes neither branch', () => {
          const context = { validator: testValidator };
          const conditional: RJSFSchema = { if: { type: 'object' }, else: { default: 'b' } };
          const fields: [RJSFSchema, GenericObjectType][] = [
            [{ enum: ['a', 'b'] }, {}],
            [{ type: 'string', enum: ['a', 'b'] }, {}],
            [{ const: 'b' }, { x: 'b' }],
          ];
          for (const [field, expected] of fields) {
            expect(getDefaultFormState(context, { schema: rootOf({ ...field, ...conditional }) })).toStrictEqual(
              expected,
            );
          }
        });
        it.each<[string, RJSFSchema]>([
          ['its own const', { const: { a: 1 } }],
          ['its own enum', { type: 'object', enum: [{ a: 1 }, { b: 1 }] }],
          ['its own enum, {} among them,', { type: 'object', enum: [{}, { a: 1 }, { b: 1 }] }],
          [
            'oneOf options that are all constants',
            { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { b: 1 } }] },
          ],
          ['an allOf member', { type: 'object', allOf: [{ enum: [{ a: 1 }, { b: 1 }] }] }],
          ['a $ref', { $ref: '#/definitions/listed' }],
        ])('takes neither branch of the if of an empty object field whose values %s lists (#6055)', (_, field) => {
          const context = { validator: testValidator };
          const schema: RJSFSchema = {
            definitions: { listed: { type: 'object', enum: [{ a: 1 }, { b: 1 }] } },
            ...field,
            if: { required: ['a'] },
            then: { title: 'met' },
            else: { title: 'unmet' },
          };
          expect(retrieveSchema(context, schema, schema).title).toBeUndefined();
          expect(retrieveSchema(context, schema, schema, { a: 1 }).title).toBe('met');
          expect(retrieveSchema(context, schema, schema, { b: 1 }).title).toBe('unmet');
        });
        it.each<[string, RJSFSchema]>([
          ['a field no const or enum lists the values of', { type: 'object' }],
          [
            'oneOf options one of which is no constant',
            { type: 'object', oneOf: [{ const: { a: 1 } }, { properties: { b: { type: 'number' } } }] },
          ],
        ])('still checks the if of an empty object field against {} where it is %s', (_, field) => {
          const context = { validator: testValidator };
          const schema: RJSFSchema = { ...field, if: { required: ['a'] }, else: { title: 'unmet' } };
          expect(retrieveSchema(context, schema, schema).title).toBe('unmet');
        });
        it.each<['always' | 'skipOneOf' | 'never', GenericObjectType | undefined]>([
          ['always', { k: 'a' }],
          ['skipOneOf', { k: 'a' }],
          ['never', undefined],
        ])(
          'starts an object field at the root whose values an enum lists from its own const alone, under constAsDefaults: %s (#6055)',
          (constAsDefaults, fromConst) => {
            const context = { validator: testValidator, defaultFormStateBehavior: { constAsDefaults } };
            const field: RJSFSchema = {
              type: 'object',
              enum: [{ k: 'a' }, { k: 'b' }],
              if: { properties: { k: { const: 'a' } } },
              then: { title: 'met', default: { k: 'a' } },
            };
            expect(getDefaultFormState(context, { schema: field })).toBeUndefined();
            expect(retrieveSchema(context, field, field).title).toBeUndefined();
            const constant: RJSFSchema = { ...field, const: { k: 'a' } };
            expect(getDefaultFormState(context, { schema: constant })).toEqual(fromConst);
          },
        );
        it('fills no then const of an empty object field whose values an enum lists, as of a string field (#6055)', () => {
          const context = { validator: testValidator };
          const field: RJSFSchema = {
            type: 'object',
            enum: [{ k: 'a' }, { k: 'b' }],
            if: { properties: { k: { const: 'a' } } },
            then: { const: { k: 'a' } },
          };
          expect(getDefaultFormState(context, { schema: rootOf(field) })).toStrictEqual({});
        });
        const constObject: RJSFSchema = {
          type: 'object',
          const: { k: 'a' },
          properties: { k: { type: 'string' } },
          if: { properties: { k: { const: 'a' } } },
          then: { properties: { extra: { type: 'string', default: 'E' } } },
        };
        const constArray: RJSFSchema = {
          type: 'array',
          items: { type: 'number' },
          const: [1],
          if: { type: 'array' },
          then: { minItems: 1, items: { default: 7 } },
        };
        it.each<[string, RJSFSchema, unknown]>([
          ['an object field as a required property', rootOf(constObject), { x: { extra: 'E' } }],
          ['an object field as an optional property', rootOf(constObject, false), { x: { extra: 'E' } }],
          ['an object field at the root', constObject, { extra: 'E' }],
          ['an array field as a required property', rootOf(constArray), { x: [7] }],
          [
            'an object field as a required property whose option',
            rootOf({
              type: 'object',
              properties: { k: { type: 'string' } },
              oneOf: [
                {
                  const: { k: 'a' },
                  if: { properties: { k: { const: 'a' } } },
                  then: { properties: { e: { default: 'E' } } },
                },
                { properties: { z: { type: 'string' } } },
              ],
            }),
            { x: { e: 'E' } },
          ],
        ])(
          'checks the if of %s its const lists against the {} or [] its fill gives it (#6055)',
          (_, schema, expected) => {
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { constAsDefaults: 'never' as const },
            };
            expect(getDefaultFormState(context, { schema })).toStrictEqual(expected);
          },
        );
        it('gives the if of an option within an option the type the option around it declares, so it takes neither branch', () => {
          const context = { validator: testValidator };
          const conditional: RJSFSchema = { if: { type: 'object' }, else: { const: 3 } };
          const nestings: RJSFSchema[] = [
            { oneOf: [{ type: 'number', ...conditional }] },
            { oneOf: [{ type: 'number', oneOf: [conditional] }] },
            { type: 'number', oneOf: [{ oneOf: [conditional] }] },
          ];
          for (const x of nestings) {
            expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual({});
          }
        });
        it("takes neither branch of an empty string field's if: { const }, so neither branch's default fills it", () => {
          const x: RJSFSchema = {
            type: 'string',
            if: { const: 'x' },
            then: { default: 'ok' },
            else: { default: 'fallback' },
          };
          for (const allOf of ['skipDefaults', 'populateDefaults'] as const) {
            const context = { validator: testValidator, defaultFormStateBehavior: { allOf } };
            expect(getDefaultFormState(context, { schema: rootOf(x, false) })).toStrictEqual({});
          }
        });
        it.each(['skipDefaults', 'populateDefaults'] as const)(
          "narrows only the ifs the option a field with no type shows brings by the option's type, the field's own wherever they sit, under allOf: '%s'",
          (allOf) => {
            const fill = (x: RJSFSchema) =>
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: { allOf } },
                { schema: rootOf(x) },
              );
            const conditional = { if: { type: 'object' }, else: { const: 'z' } } as const;
            expect(fill({ oneOf: [{ type: 'string' }], allOf: [conditional] })).toStrictEqual({});
            expect(fill({ oneOf: [{ type: 'string' }], ...conditional })).toStrictEqual({});
            expect(fill({ oneOf: [{ type: 'string', ...conditional }] })).toStrictEqual({});
          },
        );
        it('fills the option a dependency offers inside a field whose start value is read, with no warning that none matches', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              x: {
                type: ['object', 'null'],
                if: { required: ['k'] },
                then: { title: 'T' },
                properties: {
                  y: {
                    type: 'object',
                    properties: { k: { type: 'string', default: 'a' } },
                    dependencies: { k: { oneOf: [{ properties: { k: { const: 'a' }, z: { default: 1 } } }] } },
                  },
                },
              },
            },
          };
          resetLogOnce();
          consoleWarnSpy.mockClear();
          expect(getDefaultFormState({ validator: testValidator }, { schema })).toStrictEqual({
            x: { y: { k: 'a', z: 1 } },
          });
          expect(consoleWarnSpy).not.toHaveBeenCalled();
        });
        it.each<[string, RJSFSchema, DefaultFormStateBehavior]>([
          [
            'an inherited default',
            {
              type: 'object',
              default: { x: 10 },
              properties: { x: { if: { maximum: 3 }, then: { const: { a: 1 } } } },
            },
            {},
          ],
          [
            'an inherited default that wins over its own',
            {
              type: 'object',
              default: { x: 10 },
              properties: { x: { default: 2, if: { maximum: 3 }, then: { const: { a: 1 } } } },
            },
            { nestedDefaultsPrecedence: 'ancestorWins' },
          ],
        ])(
          'checks the if of a field with no type against {} before %s, so the object const of the then {} meets fills it',
          (_name, schema, defaultFormStateBehavior) => {
            const context = { validator: testValidator, defaultFormStateBehavior };
            expect(getDefaultFormState(context, { schema })).toStrictEqual({ x: { a: 1 } });
          },
        );
        it("takes neither branch of the if of an empty field with no type whose options allow no object, so the option's default fills it", () => {
          const schema = rootOf({
            default: 2,
            if: { maximum: 3 },
            then: { const: { a: 1 } },
            oneOf: [{ type: 'number', default: 10 }],
          });
          expect(getDefaultFormState({ validator: testValidator }, { schema })).toStrictEqual({ x: 10 });
        });
        it('leaves a required primitive field empty where its own if rejects its then const, on the field or in the option it shows', () => {
          const context = { validator: testValidator };
          const rejected: RJSFSchema = { if: { maximum: 7 }, then: { const: 10 } };
          for (const inAllOf of [false, true]) {
            expect(getDefaultFormState(context, { schema: rootOf(placed('number', rejected, inAllOf)) })).toStrictEqual(
              {},
            );
          }
          for (const other of [{ type: 'string' }, { type: 'string', default: 'a' }] as const) {
            const options = rootOf({ oneOf: [{ type: 'number', ...rejected }, other] });
            expect(getDefaultFormState(context, { schema: options })).toStrictEqual({});
          }
        });
        it('takes neither branch of the if of an empty field where another seed of the field gives its type', () => {
          const context = { validator: testValidator };
          const withPattern = (conditional: RJSFSchema): RJSFSchema => ({
            type: 'object',
            required: ['x'],
            properties: { x: conditional },
            patternProperties: { '^x$': { type: 'number' } },
          });
          expect(
            getDefaultFormState(context, { schema: withPattern({ if: { type: 'object' }, else: { const: 3 } }) }),
          ).toStrictEqual({});
          expect(
            getDefaultFormState(context, { schema: withPattern({ if: { type: 'object' }, then: { const: 3 } }) }),
          ).toStrictEqual({});
        });
        it('takes neither branch of the type-only if of an empty field with no type beside options of value types, nor of the one an option brings', () => {
          const context = { validator: testValidator };
          const options: RJSFSchema[] = [{ type: 'number' }, { type: 'string' }];
          const besideOptions: RJSFSchema = { oneOf: options, if: { type: 'object' }, then: { const: 3 } };
          expect(getDefaultFormState(context, { schema: rootOf(besideOptions) })).toStrictEqual({});
          const besideMixed: RJSFSchema = { ...besideOptions, oneOf: [options[0], { type: 'object' }] };
          expect(getDefaultFormState(context, { schema: rootOf(besideMixed) })).toStrictEqual({ x: 3 });
          const inOption: RJSFSchema = {
            oneOf: [{ type: 'number', if: { type: 'object' }, else: { const: 3 } }, options[1]],
          };
          expect(getDefaultFormState(context, { schema: rootOf(inOption) })).toStrictEqual({});
        });
        it('decides the if of an empty field with no type by {} where the fill reads it as an object, and as unmet by an empty field otherwise', () => {
          const conditional: RJSFSchema = {
            if: { required: ['a'] },
            then: { properties: { b: { const: 'T' } } },
            else: { const: null },
          };
          const context = { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' as const } };
          const objectLike: RJSFSchema = { properties: { a: { type: 'string' } }, ...conditional };
          expect(getDefaultFormState(context, { schema: rootOf(objectLike) })).toStrictEqual({ x: null });
          expect(getDefaultFormState(context, { schema: rootOf(conditional) })).toStrictEqual({ x: null });
        });
        it.each<[string, RJSFSchema, number]>([
          ['fills the const of a then whose if takes it', { if: { maximum: 7 }, then: { const: 10 } }, 10],
          ['keeps it where the if rejects it', { if: { maximum: 3 }, then: { const: 3 } }, 5],
        ])(
          'decides the if of a primitive field by the default a merged allOf member gives it: %s',
          (_n, conditional, expected) => {
            const context = {
              validator: testValidator,
              defaultFormStateBehavior: { allOf: 'populateDefaults' as const },
            };
            const inMember: RJSFSchema = { type: 'number', allOf: [{ default: 5 }, conditional] };
            const onField: RJSFSchema = { type: 'number', allOf: [{ default: 5 }], ...conditional };
            for (const x of [inMember, onField]) {
              expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual({ x: expected });
              expect(getDefaultFormState(context, { schema: x })).toBe(expected);
            }
          },
        );
        it("decides the if of a primitive field by the default of the option it shows, which wins over the field's own", () => {
          const context = { validator: testValidator };
          const conditional: RJSFSchema = { if: { maximum: 3 }, then: { const: 3 } };
          const optionFive: RJSFSchema = {
            type: 'number',
            default: 1,
            oneOf: [{ default: 5, ...conditional }, { minimum: 100 }],
          };
          expect(getDefaultFormState(context, { schema: rootOf(optionFive) })).toStrictEqual({ x: 5 });
          const optionOne: RJSFSchema = {
            type: 'number',
            default: 5,
            oneOf: [{ default: 1, ...conditional }, { minimum: 100 }],
          };
          expect(getDefaultFormState(context, { schema: rootOf(optionOne) })).toStrictEqual({ x: 3 });
        });
        describe.each(PLACEMENTS)(
          'decides the if of a field beside its options by the default of the option it shows, %s',
          (_placement, inAllOf) => {
            const beside = (field: RJSFSchema, conditional: RJSFSchema): RJSFSchema =>
              inAllOf ? { ...field, allOf: [conditional] } : { ...field, ...conditional };
            const nullOrTwo: RJSFSchema = { if: { type: 'null' }, then: { const: null }, else: { const: 2 } };
            const showingTwo: RJSFSchema = { oneOf: [{ type: 'number', default: 2 }] };
            it('checks it where the const of a branch would hide the option', () => {
              const context = { validator: testValidator };
              const nullable = beside({ type: ['number', 'null'], ...showingTwo }, nullOrTwo);
              expect(getDefaultFormState(context, { schema: rootOf(nullable) })).toStrictEqual({ x: 2 });
              expect(getDefaultFormState(context, { schema: nullable })).toBe(2);
              const overOwn = beside(
                { type: 'number', default: 1, oneOf: [{ default: 5 }, { minimum: 100 }] },
                { if: { maximum: 3 }, then: { const: 3 } },
              );
              expect(getDefaultFormState(context, { schema: rootOf(overOwn) })).toStrictEqual({ x: 5 });
            });
            it("checks it where it wins over an inherited default its type can't hold", () => {
              for (const nestedDefaultsPrecedence of ['ancestorWins', 'descendantWins'] as const) {
                const context = { validator: testValidator, defaultFormStateBehavior: { nestedDefaultsPrecedence } };
                const inheritingNull = (conditional: RJSFSchema): RJSFSchema => ({
                  ...rootOf(beside(showingTwo, conditional), false),
                  default: { x: null },
                });
                expect(getDefaultFormState(context, { schema: inheritingNull(nullOrTwo) })).toStrictEqual({ x: 2 });
                expect(
                  getDefaultFormState(context, { schema: inheritingNull({ if: { maximum: 1 }, else: { const: 1 } }) }),
                ).toStrictEqual({ x: 1 });
              }
            });
          },
        );
        describe.each(PLACEMENTS)(
          'decides the if of a field with no type, or one allowing an object, by {} before the primitive default it holds, %s',
          (_placement, inAllOf) => {
            it.each<[string, RJSFSchema, number, number]>([
              [
                'fills the const of the then {} meets, but keeps its default where skipEmptyDefaults leaves {} unchecked in a property',
                { if: { maximum: 3 }, then: { const: 3 } },
                3,
                5,
              ],
              [
                'fills the const of an else whose if rejects its default',
                { if: { minimum: 7 }, else: { const: 10 } },
                10,
                10,
              ],
            ])('%s', (_name, conditional, expected, inPropertySkippingEmpty) => {
              const TYPES: RJSFSchema[] = [{}, { type: ['number', 'object'] }];
              for (const typed of TYPES) {
                const x: RJSFSchema = { ...typed, default: 5, ...(inAllOf ? { allOf: [conditional] } : conditional) };
                const BEHAVIORS: DefaultFormStateBehavior[] = [
                  { allOf: 'skipDefaults' },
                  { allOf: 'populateDefaults' },
                  { emptyObjectFields: 'skipEmptyDefaults' },
                ];
                for (const defaultFormStateBehavior of BEHAVIORS) {
                  const context = { validator: testValidator, defaultFormStateBehavior };
                  const inProperty = defaultFormStateBehavior.emptyObjectFields ? inPropertySkippingEmpty : expected;
                  expect(getDefaultFormState(context, { schema: rootOf(x) })).toStrictEqual({ x: inProperty });
                  expect(getDefaultFormState(context, { schema: x })).toBe(expected);
                }
              }
            });
          },
        );
        describe.each(PLACEMENTS)(
          'decides the if of a required boolean with no default by the false it is filled with, and of an optional one as an empty one, %s',
          (_placement, inAllOf) => {
            it('takes the then where the field is required, and neither branch where it is not', () => {
              const x: RJSFSchema = {
                type: 'boolean',
                ...(inAllOf ? { allOf: [OFF_OR_ON] } : OFF_OR_ON),
              };
              expect(getDefaultFormState({ validator: testValidator }, { schema: rootOf(x, true) })).toStrictEqual({
                x: false,
              });
              expect(getDefaultFormState({ validator: testValidator }, { schema: rootOf(x, false) })).toStrictEqual({});
            });
          },
        );
        it("checks a required boolean's if against the false it is filled with, and leaves an optional one empty", () => {
          const x: RJSFSchema = {
            type: 'boolean',
            if: { const: false },
            then: { title: 'off' },
            else: { default: true },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema: rootOf(x, true) })).toStrictEqual({
            x: false,
          });
          expect(getDefaultFormState({ validator: testValidator }, { schema: rootOf(x, false) })).toStrictEqual({});
        });
      });
      describe("takes the const and keys of the option the field shows from a list a nested field's allOf member offers (#5930)", () => {
        beforeEach(() => {
          // The mock validator cannot tell which option a value matches, so it answers each check as the real ones do
          testValidator.setReturnValues({ isValid: asRealValidator });
        });
        const A = { properties: { a: { type: 'string' }, c: { type: 'string' } } } as const;
        const B = { properties: { b: { type: 'number', default: 5 }, bb: { type: 'string' } } } as const;
        const C = { properties: { c: { type: 'string' }, cd: { type: 'string', default: 'CD' } } } as const;
        const D = { properties: { d: { type: 'string' } } } as const;
        const O = (key: string): RJSFSchema => ({
          title: key.toUpperCase(),
          properties: { [key]: { type: 'string', default: `d${key}` } },
          required: [key],
        });
        const rootOf = (p: RJSFSchema): RJSFSchema => ({ type: 'object', properties: { p: { type: 'object', ...p } } });
        const context = { validator: testValidator };
        /** Fills `schema` for `formData`, then fills it again for what that gave, as an edit and a `reset()` do */
        const passes = (schema: RJSFSchema, formData?: unknown) => {
          const first = getDefaultFormState(context, { schema, formData });
          return [first, getDefaultFormState(context, { schema, formData: first })];
        };
        // The field renders A×C, A×D, B×C and B×D and shows B×C, which only the rebuilt list matches better than A
        it("takes the const of the option it shows, not of the one its own list's options alone score best", () => {
          const schema = rootOf({
            allOf: [
              {
                oneOf: [
                  { properties: { ...A.properties, k: { const: 'a' } } },
                  { properties: { ...B.properties, k: { const: 'b' } } },
                ],
              },
              { oneOf: [C, D] },
            ],
          });
          const filled = { p: { bb: 'y', c: 'z', k: 'b' } };
          expect(passes(schema, { p: { bb: 'y', c: 'z' } })).toStrictEqual([filled, filled]);
        });
        it('keeps a key of its default that only the option it shows declares, though no option holds a const', () => {
          const schema = rootOf({ default: { c: 'z' }, allOf: [{ oneOf: [C, D] }] });
          expect(passes(schema)).toStrictEqual([{ p: { c: 'z' } }, { p: { c: 'z' } }]);
        });
        it("keeps a key of its default that the rebuilt option it shows declares beside an option of the field's own list", () => {
          const schema = rootOf({ default: { bb: 'y', c: 'z' }, oneOf: [A, B], allOf: [{ oneOf: [C, D] }] });
          const filled = { p: { b: 5, bb: 'y', c: 'z' } };
          expect(passes(schema)).toStrictEqual([filled, filled]);
        });
        it.each<[string, unknown, RJSFSchema]>(
          (
            [
              ['a plain', { oneOf: [O('b'), O('c')] }],
              ['a conditional', { if: true, then: { oneOf: [O('b'), O('c')] } }],
            ] as [string, RJSFSchema][]
          ).flatMap(([name, entry]) => [
            [name, undefined, entry],
            [name, { p: {} }, entry],
          ]),
        )(
          "fills the first option %s allOf entry narrowing the field's own list leaves it, from %j",
          (_, formData, entry) => {
            const schema = rootOf({ oneOf: [O('a'), O('b'), O('c')], allOf: [entry] });
            expect(passes(schema, formData)).toStrictEqual([{ p: { b: 'db' } }, { p: { b: 'db' } }]);
          },
        );
        it.each<[string, string, DefaultFormStateBehavior | undefined, unknown]>(
          (
            [
              ['leaves unpicked', undefined, undefined],
              ["fills the first of under constAsDefaults: 'always'", { constAsDefaults: 'always' }, 'a'],
            ] as [string, DefaultFormStateBehavior | undefined, unknown][]
          ).flatMap(([name, behavior, filled]) => [
            [name, 'inline', behavior, filled],
            [name, 'as $refs', behavior, filled],
          ]),
        )(
          '%s a list of constants an entry narrows the field to, written %s',
          (_, written, defaultFormStateBehavior, filled) => {
            const $defs = { A: { title: 'CA', const: 'a' }, B: { title: 'CB', const: 'b' } };
            const constants =
              written === 'inline' ? [$defs.A, $defs.B] : [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }];
            const schema: RJSFSchema = {
              $defs,
              type: 'object',
              required: ['p'],
              properties: {
                x: { type: 'string' },
                p: { oneOf: [{ title: 'None', type: 'null' }, ...constants], allOf: [{ oneOf: constants }] },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior },
                { schema, formData: { x: 'on' } },
              ),
            ).toStrictEqual(filled === undefined ? { x: 'on' } : { x: 'on', p: filled });
          },
        );
        // The form renders the constants the entry narrows the field's list to as one select, which reads no option's
        // uiSchema entry
        it('reads no option uiSchema entry where an entry narrows a list holding other options to constants', () => {
          const constants = [
            { title: 'CA', const: 'a' },
            { title: 'CB', const: 'b' },
          ];
          const schema: RJSFSchema = {
            type: 'object',
            required: ['p'],
            properties: {
              x: { type: 'string' },
              p: { oneOf: [{ title: 'None', type: 'null' }, ...constants], allOf: [{ oneOf: constants }] },
            },
          };
          const uiSchema = { p: { oneOf: [{}, { 'ui:emptyValue': 'z' }, { 'ui:emptyValue': 'y' }] } };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { x: 'on' }, uiSchema }),
          ).toStrictEqual({ x: 'on' });
        });
        it.each<[string, RJSFSchema, unknown]>([
          [
            'starts a required boolean or string at no false where an entry narrows it to constants without one',
            {
              type: ['boolean', 'string'],
              oneOf: [{ title: 'S', type: 'string' }, { const: true }, { const: 'x' }],
              allOf: [{ oneOf: [{ const: true }, { const: 'x' }] }],
            },
            undefined,
          ],
          [
            'fills the one constant an entry narrows a list of constants to',
            { oneOf: [{ const: 'a' }, { const: 'b' }], allOf: [{ oneOf: [{ const: 'a' }] }] },
            'a',
          ],
        ])('%s', (_, p, filled) => {
          const schema: RJSFSchema = { type: 'object', required: ['p'], properties: { x: { type: 'string' }, p } };
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { x: 'on' } })).toStrictEqual(
            filled === undefined ? { x: 'on' } : { x: 'on', p: filled },
          );
        });
        // The form stores its pick for the options the field renders, the product of both lists, so the option the
        // fieldState names, B×C at 2, is read among them as the option of each list it was built from
        it('takes the const of the option the fieldState says it shows among the options it renders', () => {
          const schema = rootOf({
            allOf: [
              {
                oneOf: [
                  { properties: { ...A.properties, k: { const: 'a' } } },
                  { properties: { ...B.properties, k: { const: 'b' } } },
                ],
              },
              { oneOf: [C, D] },
            ],
          });
          const lists: number[] = [];
          const fieldState: FormFieldState = {
            selectedOption: (_fieldPath, options) => {
              lists.push(options.length);
              return 2;
            },
            isExpanded: () => false,
          };
          expect(
            createSchemaUtils(context, schema).getDefaultFormState(
              schema,
              { p: { bb: 'y', c: 'z' } },
              false,
              undefined,
              undefined,
              undefined,
              fieldState,
            ),
          ).toStrictEqual({ p: { bb: 'y', c: 'z', k: 'b' } });
          expect(lists.length).toBeGreaterThan(0);
          expect(lists.every((length) => length === 4)).toBe(true);
        });
      });
    });
    describe('default form state behavior: arrayMinItems.populate = "never"', () => {
      it('should not be filled if minItems defined and required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredArray: {
              type: 'array',
              items: { type: 'string' },
              minItems: 1,
            },
          },
          required: ['requiredArray'],
        };

        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toStrictEqual({ requiredArray: [] });
      });
      it('should not be filled if minItems defined and non required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            nonRequiredArray: {
              type: 'array',
              items: { type: 'string' },
              minItems: 1,
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toStrictEqual({ nonRequiredArray: [] });
      });

      it('should be filled with default values if required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredArray: {
              type: 'array',
              default: ['raw0'],
              items: { type: 'string' },
              minItems: 1,
            },
          },
          required: ['requiredArray'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toStrictEqual({ requiredArray: ['raw0'] });
      });

      it('should be filled with default values if non required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            nonRequiredArray: {
              type: 'array',
              default: ['raw0'],
              items: { type: 'string' },
              minItems: 1,
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toStrictEqual({ nonRequiredArray: ['raw0'] });
      });

      it('should be filled with default values partly and not fill others', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            nonRequiredArray: {
              type: 'array',
              default: ['raw0'],
              items: { type: 'string' },
              minItems: 2,
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema, rawFormData: { nonRequiredArray: ['raw1'] } },
          ),
        ).toStrictEqual({ nonRequiredArray: ['raw1'] });
      });

      it('should not add items to formData', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            nonRequiredArray: {
              type: 'array',
              items: { type: 'string' },
              minItems: 2,
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema, rawFormData: { nonRequiredArray: ['not add'] } },
          ),
        ).toStrictEqual({ nonRequiredArray: ['not add'] });
      });

      it('should be empty array if minItems not defined and required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            requiredArray: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['requiredArray'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toStrictEqual({ requiredArray: [] });
      });
      it('should be empty array if minItems not defined and non required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            nonRequiredArray: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toStrictEqual({ nonRequiredArray: [] });
      });

      it('injecting data should be stopped at the top level of tree', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            nonRequiredArray: {
              type: 'array',
              minItems: 2,
              items: {
                type: 'object',
                properties: {
                  nestedValue: { type: 'string' },
                  nestedArray: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            { rootSchema: schema },
          ),
        ).toStrictEqual({ nonRequiredArray: [] });
      });
      it('no injecting for childs', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            nonRequiredArray: {
              type: 'array',
              minItems: 2,
              items: {
                type: 'object',
                properties: {
                  nestedValue: { type: 'string' },
                  nestedArray: { type: 'array', minItems: 3, items: { type: 'string' } },
                },
              },
            },
          },
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            schema,
            {
              rootSchema: schema,
              rawFormData: {
                nonRequiredArray: [
                  {
                    nestedArray: ['raw0'],
                  },
                ],
              },
            },
          ),
        ).toStrictEqual({
          nonRequiredArray: [
            {
              nestedArray: ['raw0'],
            },
          ],
        });
      });
    });
    /**
     * emptyObjectFields options tests
     */
    describe('default form state behavior: emptyObjectFields = "populateRequiredDefaults"', () => {
      it('test an object with an optional property that has a nested required property', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredProperty: 'foo' });
      });
      it('test an object with a nested required property in a ref', () => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            nestedRequired: {
              properties: {
                nested: {
                  type: 'string',
                  default: 'foo',
                },
              },
              required: ['nested'],
            },
          },
          properties: {
            nestedRequiredProperty: {
              $ref: '#/definitions/nestedRequired',
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty', 'nestedRequiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredProperty: 'foo', nestedRequiredProperty: { nested: 'foo' } });
      });
      it('test an object with a nested optional property in a ref', () => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            nestedOptional: {
              properties: {
                nested: {
                  type: 'string',
                  default: 'foo',
                },
              },
            },
          },
          properties: {
            nestedOptionalProperty: {
              $ref: '#/definitions/nestedOptional',
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty', 'nestedOptionalProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredProperty: 'foo', nestedOptionalProperty: {} });
      });
      it('test an object with an optional property that has a nested required property with default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                  default: '',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredProperty: 'foo' });
      });
      it('test an object with a required property that has a nested optional property which has a nested required property with default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            baseRequiredProperty: {
              type: 'object',
              properties: {
                optionalProperty: {
                  type: 'object',
                  properties: {
                    nestedRequiredProperty: {
                      type: 'string',
                      default: '',
                    },
                  },
                  required: ['nestedRequiredProperty'],
                },
                requiredProperty: {
                  type: 'string',
                  default: 'foo',
                },
              },
              required: ['requiredProperty'],
            },
            baseOptionalProperty: {
              type: 'string',
              default: 'baseOptionalProperty',
            },
          },
          required: ['baseRequiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({
          baseRequiredProperty: {
            requiredProperty: 'foo',
          },
        });
      });
      it('test an object with an optional property that has a nested required property and includeUndefinedValues', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema, includeUndefinedValues: true },
          ),
        ).toEqual({
          optionalProperty: {
            nestedRequiredProperty: {
              undefinedProperty: undefined,
            },
          },
          requiredProperty: 'foo',
        });
      });
      it("test an object with an optional property that has a nested required property and includeUndefinedValues is 'excludeObjectChildren'", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalNumberProperty: {
              type: 'number',
            },
            optionalObjectProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'populateRequiredDefaults' } },
            schema,
            { rootSchema: schema, includeUndefinedValues: 'excludeObjectChildren' },
          ),
        ).toEqual({
          optionalNumberProperty: undefined,
          requiredProperty: 'foo',
        });
      });
    });
    describe('default form state behavior: emptyObjectFields = "skipDefaults"', () => {
      it('test an object with an optional property that has a nested required property', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({});
      });
      it('test an object with an optional property that has a nested required property with default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                  default: '',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({});
      });
      it('test an object with an optional property that has a nested required property and includeUndefinedValues', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipDefaults' } },
            schema,
            { rootSchema: schema, includeUndefinedValues: true },
          ),
        ).toEqual({
          optionalProperty: {
            nestedRequiredProperty: {
              undefinedProperty: undefined,
            },
          },
          requiredProperty: 'foo',
        });
      });
      it("test an object with an optional property that has a nested required property and includeUndefinedValues is 'excludeObjectChildren'", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalNumberProperty: {
              type: 'number',
            },
            optionalObjectProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipDefaults' } },
            schema,
            { rootSchema: schema, includeUndefinedValues: 'excludeObjectChildren' },
          ),
        ).toEqual({
          optionalNumberProperty: undefined,
          requiredProperty: 'foo',
        });
      });
    });
    describe('default form state behavior: emptyObjectFields = "skipEmptyDefaults"', () => {
      it('test an object with an optional property that has a nested required property', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredProperty: 'foo' });
      });
      it('test an object with a nested required property in a ref', () => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            nestedRequired: {
              properties: {
                nested: {
                  type: 'string',
                  default: 'foo',
                },
              },
              required: ['nested'],
            },
          },
          properties: {
            nestedRequiredProperty: {
              $ref: '#/definitions/nestedRequired',
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty', 'nestedRequiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({ requiredProperty: 'foo', nestedRequiredProperty: { nested: 'foo' } });
      });
      it('test an object with a nested optional property in a ref', () => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            nestedOptional: {
              properties: {
                nested: {
                  type: 'string',
                  default: 'foo',
                },
              },
            },
          },
          properties: {
            nestedOptionalProperty: {
              $ref: '#/definitions/nestedOptional',
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty', 'nestedOptionalProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({
          nestedOptionalProperty: {
            nested: 'foo',
          },
          requiredProperty: 'foo',
        });
      });
      it('test an object with an optional property that has a nested required property with default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'string',
                  default: '',
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema },
          ),
        ).toEqual({
          optionalProperty: {
            nestedRequiredProperty: '',
          },
          requiredProperty: 'foo',
        });
      });
      it('test an object with an optional property that has a nested required property and includeUndefinedValues', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema, includeUndefinedValues: true },
          ),
        ).toEqual({
          optionalProperty: {
            nestedRequiredProperty: {
              undefinedProperty: undefined,
            },
          },
          requiredProperty: 'foo',
        });
      });
      it("test an object with an optional property that has a nested required property and includeUndefinedValues is 'excludeObjectChildren'", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            optionalNumberProperty: {
              type: 'number',
            },
            optionalObjectProperty: {
              type: 'object',
              properties: {
                nestedRequiredProperty: {
                  type: 'object',
                  properties: {
                    undefinedProperty: {
                      type: 'string',
                    },
                  },
                },
              },
              required: ['nestedRequiredProperty'],
            },
            requiredProperty: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['requiredProperty'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema, includeUndefinedValues: 'excludeObjectChildren' },
          ),
        ).toEqual({
          optionalNumberProperty: undefined,
          requiredProperty: 'foo',
        });
      });
      it('test an optional array without default value, an optional array with a default value, and a required array', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            array: {
              type: 'array',
              title: 'Multiple Select Input',
              items: {
                type: 'string',
                enum: ['option1', 'option2'],
              },
              uniqueItems: true,
            },
            arrayWithDefault: {
              type: 'array',
              title: 'Required multiple Select Input',
              items: {
                type: 'string',
                enum: ['option1', 'option2'],
              },
              uniqueItems: true,
              default: ['option1'],
            },
            arrayRequired: {
              type: 'array',
              title: 'Required multiple Select Input',
              items: {
                type: 'string',
                enum: ['option1', 'option2'],
              },
              uniqueItems: true,
            },
          },
          required: ['arrayRequired'],
        };
        expect(
          computeDefaults(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields: 'skipEmptyDefaults' } },
            schema,
            { rootSchema: schema, includeUndefinedValues: 'excludeObjectChildren' },
          ),
        ).toEqual({ arrayWithDefault: ['option1'] });
      });
    });

    describe('root default', () => {
      it('should map root schema default to form state, if any', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'string',
                default: 'foo',
              },
            },
          ),
        ).toEqual('foo');
      });
      it('should keep existing form data that is equal to 0', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'number',
                default: 1,
              },
              formData: 0,
            },
          ),
        ).toEqual(0);
      });
      it('should keep existing form data that is equal to false', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'boolean',
              },
              formData: false,
            },
          ),
        ).toEqual(false);
      });

      it.each([null, undefined, NaN])('should overwrite existing form data that is equal to a %s', (noneValue) => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'number',
                default: 1,
              },
              formData: noneValue,
            },
          ),
        ).toEqual(1);
      });
      it('should prefer a non-object const over an object default on a non-object schema', () => {
        const schema: RJSFSchema = { type: 'string', const: 'x', default: { a: 1 } };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual('x');
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: 'y' })).toEqual('y');
      });
      it.each<[string, RJSFSchema, GenericObjectType, (string | number)[]]>([
        ['a string const schema', { type: 'string', const: 'x', default: { a: 1 } }, { b: 2 }, ['0']],
        ['an array default', { type: 'array', default: [1, 2] }, { b: 2 }, ['0']],
        ['the tail of an array default', { type: 'array', default: [1, 2] }, { b: 2 }, ['1']],
        ['a string default inside allOf', { allOf: [{ type: 'string', default: 'x' }] }, { b: 2 }, ['0']],
        [
          'a nested string property default',
          { type: 'object', properties: { a: { type: 'string', default: 'x' } } },
          { a: { b: 2 } },
          ['a', '0'],
        ],
      ])('should not add index keys to object form data for %s', (_, schema, formData, indexKeyPath) => {
        const result = getDefaultFormState({ validator: testValidator }, { schema, formData });
        // Only an object holding the key is the bug; a string or array that satisfies the schema has index keys too.
        // An object holder must equal the form data it was given, so dropping that form data fails as well
        const holderPath = indexKeyPath.slice(0, -1);
        const holder = holderPath.reduce<unknown>((value, key) => (value as GenericObjectType)?.[key], result);
        const formDataHolder = holderPath.reduce<GenericObjectType>(
          (value, key) => value[key] as GenericObjectType,
          formData,
        );
        expect(isObject(holder) ? holder : formDataHolder).toEqual(formDataHolder);
      });
      it.each<[string, RJSFSchema, unknown]>([
        ['a string const', { type: 'string', const: 'x' }, 'x'],
        ['a string', { type: 'string' }, undefined],
        ['a string default', { type: 'string', default: 'ok' }, 'ok'],
        ['an array default', { type: 'array', default: [1, 2] }, [1, 2]],
        ['a number', { type: 'number' }, undefined],
        ['an integer', { type: 'integer' }, undefined],
        ['a boolean', { type: 'boolean' }, undefined],
        ['a null', { type: 'null' }, null],
        ['an untyped const', { const: 'x' }, 'x'],
        ['a type list of no object', { type: ['string', 'number'], default: 7 }, 7],
      ])('replaces object form data of %s schema, whose type takes no object (#5522)', (_, schema, expected) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { b: 2 } })).toEqual(expected);
      });
      it.each<[string, RJSFSchema]>([
        ['an object or null', { type: ['object', 'null'] }],
        ['a string or object', { type: ['string', 'object'] }],
        ['an untyped default', { default: 'foo' }],
        ['an untyped schema', {}],
        ['an anyOf naming no type of its own', { anyOf: [{ type: 'string' }, { type: 'number' }] }],
      ])('keeps object form data of a schema that allows %s (#5522)', (_, schema) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { b: 2 } })).toEqual({ b: 2 });
      });
      it.each<[string, object]>([
        ['a Date', new Date(0)],
        ['an object whose valueOf() gives an epoch, as a moment object does', { valueOf: () => 0 }],
      ])('keeps %s held by a string schema, which is no object form data (#5522)', (_, formData) => {
        const schema: RJSFSchema = { type: 'string', format: 'date-time' };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(formData);
      });
      it.each<[string, RJSFSchema, GenericObjectType, GenericObjectType]>([
        [
          'a string property with a default',
          { type: 'object', properties: { s: { type: 'string', default: 'd' } } },
          { s: { z: 1 }, t: 1 },
          { s: 'd', t: 1 },
        ],
        [
          'a string property',
          { type: 'object', properties: { s: { type: 'string' } } },
          { s: { z: 1 }, t: 1 },
          { t: 1 },
        ],
        [
          'an array property',
          { type: 'object', properties: { s: { type: 'array', items: { type: 'number' }, default: [1, 2] } } },
          { s: { z: 1 } },
          { s: [1, 2] },
        ],
        [
          'a property two levels down',
          {
            type: 'object',
            properties: { a: { type: 'object', properties: { s: { type: 'string', default: 'd' } } } },
          },
          { a: { s: { z: 1 }, t: 1 } },
          { a: { s: 'd', t: 1 } },
        ],
        [
          'a $ref property',
          {
            type: 'object',
            definitions: { S: { type: 'string', default: 'r' } },
            properties: { s: { $ref: '#/definitions/S' } },
          },
          { s: { z: 1 } },
          { s: 'r' },
        ],
      ])('replaces object form data of %s, whose type takes no object (#5522)', (_, schema, formData, expected) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(expected);
      });
      it('replaces null-prototype object form data of a string property with its default, as plain object data (#5522)', () => {
        const schema: RJSFSchema = { type: 'object', properties: { s: { type: 'string', default: 'd' } } };
        const formData = { s: Object.assign(Object.create(null), { a: 1 }) };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual({ s: 'd' });
      });
      describe.each([false, true])('with initialDefaultsGenerated %s', (initialDefaultsGenerated) => {
        it.each<[string, RJSFSchema, GenericObjectType]>([
          ['additionalProperties', { type: 'object', additionalProperties: { type: 'string' } }, { extra: { a: 1 } }],
          [
            'additionalProperties with a default',
            { type: 'object', additionalProperties: { type: 'string', default: 'a' } },
            { k: { q: 1 } },
          ],
          ['patternProperties', { type: 'object', patternProperties: { '^x': { type: 'string' } } }, { xa: { a: 1 } }],
          [
            'patternProperties with a default',
            { type: 'object', patternProperties: { '^x': { type: 'string', default: 'a' } } },
            { xa: { q: 1 } },
          ],
        ])('keeps object data under a root %s of no object type, as it does one level down', (_, schema, formData) => {
          const holder: RJSFSchema = { type: 'object', properties: { o: schema } };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated }),
          ).toEqual(formData);
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema: holder, formData: { o: formData }, initialDefaultsGenerated },
            ),
          ).toEqual({
            o: formData,
          });
        });
      });
      it('keeps the nested objects the user cleared under an untyped field with an object default, once defaults are generated', () => {
        const field: RJSFSchema = { default: { a: 1, b: { c: 2 } } };
        const schema: RJSFSchema = { type: 'object', properties: { p: field } };
        const formData = { a: 1, b: {} };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema: field, formData, initialDefaultsGenerated: true },
          ),
        ).toEqual(formData);
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { p: formData }, initialDefaultsGenerated: true },
          ),
        ).toEqual({ p: formData });
      });
      it.each<[string, GenericObjectType | null]>([
        ['an empty object', {}],
        ['an object with a key', { a: 'x' }],
      ])('keeps %s the data holds for a nullable object field defaulting to null', (_, value) => {
        const field: RJSFSchema = { type: ['null', 'object'], default: null, properties: { a: { type: 'string' } } };
        const schema: RJSFSchema = { type: 'object', properties: { o: field } };
        for (const initialDefaultsGenerated of [false, true]) {
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { o: value }, initialDefaultsGenerated },
            ),
          ).toEqual({ o: value });
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema: field, formData: value, initialDefaultsGenerated },
            ),
          ).toEqual(value);
        }
      });
      it.each<[string, RJSFSchema, DefaultFormStateBehavior]>([
        [
          'with no default, under useDefaultIfFormDataUndefined',
          { type: 'string' },
          { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
        ],
        [
          'with a default, under useDefaultIfFormDataUndefined and skipDefaults',
          { type: 'string', default: 'd' },
          { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined', emptyObjectFields: 'skipDefaults' },
        ],
      ])('keeps a declared key the data holds as undefined, %s', (_, property, defaultFormStateBehavior) => {
        const schema: RJSFSchema = { type: 'object', properties: { s: property } };
        const result = getDefaultFormState(
          { validator: testValidator, defaultFormStateBehavior },
          { schema, formData: { s: undefined } },
        );
        expect(isObject(result) && Object.hasOwn(result, 's')).toBe(true);
        expect(result).toEqual({ s: undefined });
      });
      it.each<[string, RJSFSchema, GenericObjectType, string]>([
        ['an extra key', { type: 'object', properties: { o: { type: 'object' } } }, { extra: { a: 1 } }, 'extra'],
        [
          'a select over object constants',
          { type: 'object', properties: { p: { oneOf: [{ const: { a: 1 } }, { const: { a: 2 } }] } } },
          { p: { a: 2 } },
          'p',
        ],
      ])('returns no object of the form data it keeps, for %s', (_, schema, formData, key) => {
        const result = getDefaultFormState({ validator: testValidator }, { schema, formData });
        expect(result).toEqual(formData);
        expect(isObject(result) && Reflect.get(result, key)).not.toBe(formData[key]);
      });
      it.each<[string, RJSFSchema, GenericObjectType, GenericObjectType]>([
        [
          'inside an object',
          {
            type: 'object',
            properties: { x: { type: 'object', enum: [{ a: 1 }, { a: 2 }], default: { a: 1 } } },
          },
          { x: { a: 3, c: 1 } },
          { x: { a: 1 } },
        ],
        ['at the root', { type: 'object', enum: [{ a: 1 }, { a: 2 }], default: { a: 1 } }, { a: 3 }, { a: 1 }],
        [
          'typed as a string, at the root',
          { type: 'string', enum: [{ l: 'a' }, { l: 'b' }], default: { l: 'a' } },
          { l: 'z' },
          { l: 'a' },
        ],
      ])(
        'replaces object form data that none of the constants of a select over objects is, %s (#5522)',
        (_, schema, formData, expected) => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(expected);
        },
      );
      it.each<[string, RJSFSchema]>([
        ['an object enum', { type: 'object', enum: [{ a: 1 }, { a: 2 }] }],
        ['object constants', { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { a: 2 } }] }],
        ['a string enum of objects', { type: 'string', enum: [{ a: 1 }, { a: 2 }] }],
      ])(
        'leaves out object form data that none of the constants of a nested select with no default is, over %s (#5522)',
        (_, select) => {
          const schema: RJSFSchema = { type: 'object', properties: { p: select } };
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { p: { a: 3 } } })).toEqual({});
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { p: { a: 3 } }, initialDefaultsGenerated: true },
            ),
          ).toEqual({});
        },
      );
      it('should not spread a primitive form data value into an object default', () => {
        const schema: RJSFSchema = { type: 'string', enum: ['a', 'b'], default: { a: 1 } };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: 'zz' })).toEqual({ a: 1 });
      });
      it.each([
        ['number', 5],
        ['boolean', true],
      ] as const)('should keep %s form data on a schema with an object default', (type, value) => {
        expect(
          getDefaultFormState({ validator: testValidator }, { schema: { type, default: { a: 1 } }, formData: value }),
        ).toEqual(value);
      });
      it('should keep array form data on a root array schema with an object default', () => {
        const schema: RJSFSchema = { type: 'array', default: {}, items: { type: 'string' } };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: ['q'] })).toEqual(['q']);
      });
      it('should prefer an array const over an object default', () => {
        expect(
          getDefaultFormState({ validator: testValidator }, { schema: { const: [1, 2], default: { a: 1 } } }),
        ).toEqual([1, 2]);
      });
      it.each(DEPENDENCY_SPELLINGS)(
        'should compute array defaults for an array schema with dependencies (%s)',
        (_, spell) => {
          const schema: RJSFSchema = spell({
            type: 'array',
            items: { type: 'string', default: 'x' },
            minItems: 2,
            dependencies: { a: ['b'] },
          });
          expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual(['x', 'x']);
        },
      );
      it.each(DEPENDENCY_SPELLINGS)(
        'should compute the item defaults of an array schema with dependencies only once (%s)',
        (_, spell) => {
          // Each computation of the item's defaults validates its `oneOf` dependency once
          const schema: RJSFSchema = spell({
            type: 'array',
            items: {
              type: 'object',
              properties: { a: { type: 'string', default: 'x' } },
              dependencies: { a: { oneOf: [{ properties: { a: { const: 'x' } } }] } },
            },
            minItems: 1,
            dependencies: { b: ['c'] },
          });
          const { validator, isValid } = withIsValidSpy();
          computeDefaults({ validator }, schema, { rootSchema: schema });
          expect(isValid).toHaveBeenCalledTimes(1);
        },
      );
      it.each(DEPENDENCY_SPELLINGS)(
        'should resolve dependencies against the inherited default of a whole-value select with an array type (%s)',
        (_, spell) => {
          const schema: RJSFSchema = spell({
            type: ['array', 'object'],
            enum: [{ a: 1 }, { a: 2 }],
            dependencies: { a: { oneOf: [{ properties: { a: { const: 1 } } }] } },
          });
          const { validator, isValid } = withIsValidSpy();
          computeDefaults({ validator }, schema, { rootSchema: schema, parentDefaults: { a: 1 } });
          expect(isValid).toHaveBeenCalled();
        },
      );
    });
    describe('nested default', () => {
      it('should map schema object prop default to form state', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'object',
                properties: {
                  string: {
                    type: 'string',
                    default: 'foo',
                  },
                },
              },
            },
          ),
        ).toEqual({ string: 'foo' });
      });
      it('should default to empty object if no properties are defined', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'object',
              },
            },
          ),
        ).toEqual({});
      });
      it('should recursively map schema object default to form state', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'object',
                properties: {
                  object: {
                    type: 'object',
                    properties: {
                      string: {
                        type: 'string',
                        default: 'foo',
                      },
                    },
                  },
                },
              },
            },
          ),
        ).toEqual({ object: { string: 'foo' } });
      });
      it('should map schema array default to form state', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'object',
                properties: {
                  array: {
                    type: 'array',
                    default: ['foo', 'bar'],
                    items: {
                      type: 'string',
                    },
                  },
                },
              },
            },
          ),
        ).toEqual({ array: ['foo', 'bar'] });
      });
      it('should recursively map schema array default to form state', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'object',
                properties: {
                  object: {
                    type: 'object',
                    properties: {
                      array: {
                        type: 'array',
                        default: ['foo', 'bar'],
                        items: {
                          type: 'string',
                        },
                      },
                    },
                  },
                },
              },
            },
          ),
        ).toEqual({ object: { array: ['foo', 'bar'] } });
      });
      it('should propagate nested defaults to resulting formData by default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            object: {
              type: 'object',
              properties: {
                array: {
                  type: 'array',
                  default: ['foo', 'bar'],
                  items: {
                    type: 'string',
                  },
                },
                bool: {
                  type: 'boolean',
                  default: true,
                },
              },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          object: { array: ['foo', 'bar'], bool: true },
        });
      });
      it('should keep parent defaults if they don`t have a node level default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            level1: {
              type: 'object',
              default: {
                level2: {
                  leaf1: 1,
                  leaf2: 1,
                  leaf3: 1,
                  leaf4: 1,
                },
              },
              properties: {
                level2: {
                  type: 'object',
                  default: {
                    // No level2 default for leaf1
                    leaf2: 2,
                    leaf3: 2,
                  },
                  properties: {
                    leaf1: { type: 'number' }, // No level2 default for leaf1
                    leaf2: { type: 'number' }, // No level3 default for leaf2
                    leaf3: { type: 'number', default: 3 },
                    leaf4: { type: 'number' }, // Defined in formData.
                  },
                },
              },
            },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema,
              formData: {
                level1: { level2: { leaf4: 4 } },
              },
            },
          ),
        ).toEqual({
          level1: {
            level2: { leaf1: 1, leaf2: 2, leaf3: 3, leaf4: 4 },
          },
        });
      });
      it('should support nested values in formData', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            level1: {
              type: 'object',
              properties: {
                level2: {
                  oneOf: [
                    {
                      type: 'object',
                      properties: {
                        leaf1: {
                          type: 'string',
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        };
        const formData = {
          level1: {
            level2: {
              leaf1: 'a',
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual({
          level1: { level2: { leaf1: 'a' } },
        });
      });
      it('should use parent defaults for ArrayFields', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            level1: {
              type: 'array',
              default: [1, 2, 3],
              items: { type: 'number' },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          level1: [1, 2, 3],
        });
      });
      it('should use parent defaults for ArrayFields if declared in parent', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { level1: [1, 2, 3] },
          properties: {
            level1: {
              type: 'array',
              items: { type: 'number' },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          level1: [1, 2, 3],
        });
      });
      it('should map item defaults to fixed array default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            array: {
              type: 'array',
              items: [
                {
                  type: 'string',
                  default: 'foo',
                },
                {
                  type: 'number',
                },
              ],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          array: ['foo', undefined],
        });
      });
      it('should merge schema array item defaults from grandparent for overlapping default definitions', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: {
            level1: { level2: ['root-default-1', 'root-default-2'] },
          },
          properties: {
            level1: {
              type: 'object',
              properties: {
                level2: {
                  type: 'array',
                  items: [
                    {
                      type: 'string',
                      default: 'child-default-1',
                    },
                    {
                      type: 'string',
                    },
                  ],
                },
              },
            },
          },
        };

        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          level1: { level2: ['child-default-1', 'root-default-2'] },
        });
      });
      it('should overwrite schema array item defaults from parent for nested default definitions', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: {
            level1: {
              level2: [{ item: 'root-default-1' }, { item: 'root-default-2' }],
            },
          },
          properties: {
            level1: {
              type: 'object',
              default: { level2: [{ item: 'parent-default-1' }, {}] },
              properties: {
                level2: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      item: {
                        type: 'string',
                      },
                    },
                  },
                },
              },
            },
          },
        };

        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          level1: { level2: [{ item: 'parent-default-1' }, {}] },
        });
      });
      it('should merge schema array item defaults from the same item for overlapping default definitions', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            level1: {
              type: 'array',
              default: ['property-default-1', 'property-default-2'],
              items: [
                {
                  type: 'string',
                  default: 'child-default-1',
                },
                // this falls back to an empty item when it is missing
              ],
            },
          },
        };

        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          level1: ['child-default-1', 'property-default-2'],
        });
      });
      it('should merge schema from additionalItems defaults into property default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            level1: {
              type: 'array',
              default: [
                {
                  item: 'property-default-1',
                },
                {},
              ],
              additionalItems: {
                type: 'object',
                properties: {
                  item: {
                    type: 'string',
                    default: 'additional-default',
                  },
                },
              },
              items: [
                {
                  type: 'object',
                  properties: {
                    item: {
                      type: 'string',
                    },
                  },
                },
              ],
            },
          },
        };

        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          level1: [{ item: 'property-default-1' }, { item: 'additional-default' }],
        });
      });
      it('should overwrite defaults over multiple levels with arrays', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: {
            level1: [
              {
                item: 'root-default-1',
              },
              {
                item: 'root-default-2',
              },
              {
                item: 'root-default-3',
              },
              {
                item: 'root-default-4',
              },
            ],
          },
          properties: {
            level1: {
              type: 'array',
              default: [
                {
                  item: 'property-default-1',
                },
                {},
                {},
              ],
              additionalItems: {
                type: 'object',
                properties: {
                  item: {
                    type: 'string',
                    default: 'additional-default',
                  },
                },
              },
              items: [
                {
                  type: 'object',
                  properties: {
                    item: {
                      type: 'string',
                    },
                  },
                },
                {
                  type: 'object',
                  properties: {
                    item: {
                      type: 'string',
                      default: 'child-default-2',
                    },
                  },
                },
              ],
            },
          },
        };

        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          level1: [{ item: 'property-default-1' }, { item: 'child-default-2' }, { item: 'additional-default' }],
        });
      });
      it('should use schema default for referenced definitions', () => {
        const schema: RJSFSchema = {
          definitions: {
            foo: {
              type: 'number',
            },
            testdef: {
              type: 'object',
              properties: {
                foo: {
                  $ref: '#/definitions/foo',
                },
              },
            },
          },
          $ref: '#/definitions/testdef',
          default: { foo: 42 },
        };
        const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

        expect(schemaUtils.getDefaultFormState(schema)).toEqual({
          foo: 42,
        });
      });
      it("should prefer descendant's default with a $ref", () => {
        const schema: RJSFSchema = {
          definitions: {
            foo: {
              type: 'number',
              default: 1,
            },
            testdef: {
              type: 'object',
              properties: {
                foo: {
                  $ref: '#/definitions/foo',
                },
              },
            },
          },
          $ref: '#/definitions/testdef',
          default: { foo: 42 },
        };
        const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);

        expect(schemaUtils.getDefaultFormState(schema)).toEqual({
          foo: 1,
        });
      });
      it('should populate defaults for oneOf + ref', () => {
        const schema: RJSFSchema = {
          definitions: {
            foo: {
              type: 'object',
              properties: {
                fooProp: {
                  type: 'string',
                },
                fooProp2: {
                  type: 'string',
                  default: 'fooProp2',
                },
              },
            },
            bar: {
              type: 'object',
              properties: {
                barProp: {
                  type: 'string',
                },
                barProp2: {
                  type: 'string',
                  default: 'barProp2',
                },
              },
            },
          },
          oneOf: [
            {
              $ref: '#/definitions/foo',
            },
            {
              $ref: '#/definitions/bar',
            },
          ],
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { fooProp: 'fooProp' }, rootSchema: schema },
          ),
        ).toEqual({
          fooProp: 'fooProp',
          fooProp2: 'fooProp2',
        });
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { barProp: 'barProp' }, rootSchema: schema },
          ),
        ).toEqual({
          barProp: 'barProp',
          barProp2: 'barProp2',
        });
      });
      it('should fill array with additional items schema when items is empty', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            array: {
              type: 'array',
              minItems: 1,
              additionalItems: {
                type: 'string',
                default: 'foo',
              },
              items: [],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          array: ['foo'],
        });
      });
      it('should not fill array with additional items from schema when items is empty and form data contains partial array', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            array: {
              type: 'array',
              minItems: 2,
              additionalItems: {
                type: 'string',
                default: 'foo',
              },
              items: [],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { array: ['bar'] } })).toEqual({
          array: ['bar'],
        });
      });
      it('should fill defaults in existing array items', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: {
            type: 'object',
            properties: {
              item: {
                type: 'string',
                default: 'foo',
              },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: [{}] })).toEqual([
          { item: 'foo' },
        ]);
      });
      it('defaults passed along for multiselect arrays when minItems is present', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            array: {
              type: 'array',
              minItems: 1,
              uniqueItems: true,
              default: ['foo', 'qux'],
              items: {
                type: 'string',
                enum: ['foo', 'bar', 'fuzz', 'qux'],
              },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          array: ['foo', 'qux'],
        });
      });
      it('returns empty defaults when no item defaults are defined for required array', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            array: {
              type: 'array',
              minItems: 1,
              uniqueItems: true,
              items: {
                type: 'string',
                enum: ['foo', 'bar', 'fuzz', 'qux'],
              },
            },
          },
          required: ['array'],
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          array: [],
        });
      });
      it('returns undefined defaults when no item defaults are defined for optional array', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            array: {
              type: 'array',
              minItems: 1,
              uniqueItems: true,
              items: {
                type: 'string',
                enum: ['foo', 'bar', 'fuzz', 'qux'],
              },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({});
      });
      it('returns explicit defaults along with auto-fill when provided', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            turtles: {
              type: 'array',
              minItems: 4,
              default: ['Raphael', 'Michaelangelo'],
              items: {
                type: 'string',
                default: 'Unknown',
              },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          turtles: ['Raphael', 'Michaelangelo', 'Unknown', 'Unknown'],
        });
      });
      describe('nestedDefaultsPrecedence is ancestorWins', () => {
        const defaultFormStateBehavior: DefaultFormStateBehavior = {
          nestedDefaultsPrecedence: 'ancestorWins',
        };
        it('should default to empty object if no properties are defined', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              {
                schema: {
                  type: 'object',
                },
              },
            ),
          ).toEqual({});
        });
        it('should recursively map schema object default to form state', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              {
                schema: {
                  type: 'object',
                  properties: {
                    object: {
                      type: 'object',
                      properties: {
                        string: {
                          type: 'string',
                          default: 'foo',
                        },
                      },
                    },
                  },
                },
              },
            ),
          ).toEqual({ object: { string: 'foo' } });
        });
        it('should map schema array default to form state', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              {
                schema: {
                  type: 'object',
                  properties: {
                    array: {
                      type: 'array',
                      default: ['foo', 'bar'],
                      items: {
                        type: 'string',
                      },
                    },
                  },
                },
              },
            ),
          ).toEqual({ array: ['foo', 'bar'] });
        });
        it('should recursively map schema array default to form state', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              {
                schema: {
                  type: 'object',
                  properties: {
                    object: {
                      type: 'object',
                      properties: {
                        array: {
                          type: 'array',
                          default: ['foo', 'bar'],
                          items: {
                            type: 'string',
                          },
                        },
                      },
                    },
                  },
                },
              },
            ),
          ).toEqual({ object: { array: ['foo', 'bar'] } });
        });
        it('should propagate nested defaults to resulting formData by default', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              object: {
                type: 'object',
                properties: {
                  array: {
                    type: 'array',
                    default: ['foo', 'bar'],
                    items: {
                      type: 'string',
                    },
                  },
                  bool: {
                    type: 'boolean',
                    default: true,
                  },
                },
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            object: { array: ['foo', 'bar'], bool: true },
          });
        });
        it('should keep parent defaults regardless of node level defaults', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              level1: {
                type: 'object',
                default: {
                  level2: {
                    leaf1: 1,
                    leaf2: 1,
                    leaf3: 1,
                    leaf4: 1,
                  },
                },
                properties: {
                  level2: {
                    type: 'object',
                    default: {
                      // No level2 default for leaf1
                      leaf2: 2,
                      leaf3: 2,
                    },
                    properties: {
                      leaf1: { type: 'number' }, // No level2 default for leaf1
                      leaf2: { type: 'number' }, // No level3 default for leaf2
                      leaf3: { type: 'number', default: 3 },
                      leaf4: { type: 'number' }, // Defined in formData.
                    },
                  },
                },
              },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              {
                schema,
                formData: {
                  level1: { level2: { leaf4: 4 } },
                },
              },
            ),
          ).toEqual({
            level1: {
              level2: { leaf1: 1, leaf2: 1, leaf3: 1, leaf4: 4 },
            },
          });
        });
        it('should support nested values in formData', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              level1: {
                type: 'object',
                properties: {
                  level2: {
                    oneOf: [
                      {
                        type: 'object',
                        properties: {
                          leaf1: {
                            type: 'string',
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          };
          const formData = {
            level1: {
              level2: {
                leaf1: 'a',
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData }),
          ).toEqual({
            level1: { level2: { leaf1: 'a' } },
          });
        });
        it('should use parent defaults for ArrayFields', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              level1: {
                type: 'array',
                default: [1, 2, 3],
                items: { type: 'number' },
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            level1: [1, 2, 3],
          });
        });
        it('should use parent defaults for ArrayFields if declared in parent', () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: { level1: [1, 2, 3] },
            properties: {
              level1: {
                type: 'array',
                items: { type: 'number' },
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            level1: [1, 2, 3],
          });
        });
        it('should map item defaults to fixed array default', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              array: {
                type: 'array',
                items: [
                  {
                    type: 'string',
                    default: 'foo',
                  },
                  {
                    type: 'number',
                  },
                ],
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            array: ['foo', undefined],
          });
        });
        it('should prefer schema array item defaults from grandparent for overlapping default definitions', () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: {
              level1: { level2: ['root-default-1', 'root-default-2'] },
            },
            properties: {
              level1: {
                type: 'object',
                properties: {
                  level2: {
                    type: 'array',
                    items: [
                      {
                        type: 'string',
                        default: 'child-default-1',
                      },
                      {
                        type: 'string',
                      },
                    ],
                  },
                },
              },
            },
          };

          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            level1: { level2: ['root-default-1', 'root-default-2'] },
          });
        });
        it('should prefer schema array item defaults from parent for nested default definitions', () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: {
              level1: {
                level2: [{ item: 'root-default-1' }, { item: 'root-default-2' }],
              },
            },
            properties: {
              level1: {
                type: 'object',
                default: { level2: [{ item: 'parent-default-1' }, {}] },
                properties: {
                  level2: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        item: {
                          type: 'string',
                        },
                      },
                    },
                  },
                },
              },
            },
          };

          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            level1: { level2: [{ item: 'root-default-1' }, { item: 'root-default-2' }] },
          });
        });
        it('should prefer schema array defaults for overlapping item default definitions', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              level1: {
                type: 'array',
                default: ['property-default-1', 'property-default-2'],
                items: [
                  {
                    type: 'string',
                    default: 'child-default-1',
                  },
                  // this falls back to an empty item when it is missing
                ],
              },
            },
          };

          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            level1: ['property-default-1', 'property-default-2'],
          });
        });
        it('should merge schema from additionalItems defaults into property default', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              level1: {
                type: 'array',
                default: [
                  {
                    item: 'property-default-1',
                  },
                  {},
                ],
                additionalItems: {
                  type: 'object',
                  properties: {
                    item: {
                      type: 'string',
                      default: 'additional-default',
                    },
                  },
                },
                items: [
                  {
                    type: 'object',
                    properties: {
                      item: {
                        type: 'string',
                      },
                    },
                  },
                ],
              },
            },
          };

          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            level1: [{ item: 'property-default-1' }, { item: 'additional-default' }],
          });
        });
        it("should prefer ancestor's defaults over multiple levels with arrays", () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: {
              level1: [
                {
                  item: 'root-default-1',
                },
                {
                  item: 'root-default-2',
                },
                {
                  item: 'root-default-3',
                },
                {
                  item: 'root-default-4',
                },
              ],
            },
            properties: {
              level1: {
                type: 'array',
                default: [
                  {
                    item: 'property-default-1',
                  },
                  {},
                  {},
                ],
                additionalItems: {
                  type: 'object',
                  properties: {
                    item: {
                      type: 'string',
                      default: 'additional-default',
                    },
                  },
                },
                items: [
                  {
                    type: 'object',
                    properties: {
                      item: {
                        type: 'string',
                      },
                    },
                  },
                  {
                    type: 'object',
                    properties: {
                      item: {
                        type: 'string',
                        default: 'child-default-2',
                      },
                    },
                  },
                ],
              },
            },
          };

          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            level1: [
              {
                item: 'root-default-1',
              },
              {
                item: 'root-default-2',
              },
              {
                item: 'root-default-3',
              },
              {
                item: 'root-default-4',
              },
            ],
          });
        });
        it('should use schema default for referenced definitions', () => {
          const schema: RJSFSchema = {
            definitions: {
              foo: {
                type: 'number',
              },
              testdef: {
                type: 'object',
                properties: {
                  foo: {
                    $ref: '#/definitions/foo',
                  },
                },
              },
            },
            $ref: '#/definitions/testdef',
            default: { foo: 42 },
          };
          const schemaUtils = createSchemaUtils({ validator: testValidator, defaultFormStateBehavior }, schema);

          expect(schemaUtils.getDefaultFormState(schema)).toEqual({
            foo: 42,
          });
        });
        it("should prefer ancestor's default with a $ref", () => {
          const schema: RJSFSchema = {
            definitions: {
              foo: {
                type: 'number',
                default: 1,
              },
              testdef: {
                type: 'object',
                properties: {
                  foo: {
                    $ref: '#/definitions/foo',
                  },
                },
              },
            },
            $ref: '#/definitions/testdef',
            default: { foo: 42 },
          };
          const schemaUtils = createSchemaUtils({ validator: testValidator, defaultFormStateBehavior }, schema);

          expect(schemaUtils.getDefaultFormState(schema)).toEqual({
            foo: 42,
          });
        });
        it('should populate defaults for oneOf + ref', () => {
          const schema: RJSFSchema = {
            definitions: {
              foo: {
                type: 'object',
                properties: {
                  fooProp: {
                    type: 'string',
                  },
                  fooProp2: {
                    type: 'string',
                    default: 'fooProp2',
                  },
                },
              },
              bar: {
                type: 'object',
                properties: {
                  barProp: {
                    type: 'string',
                  },
                  barProp2: {
                    type: 'string',
                    default: 'barProp2',
                  },
                },
              },
            },
            oneOf: [
              {
                $ref: '#/definitions/foo',
              },
              {
                $ref: '#/definitions/bar',
              },
            ],
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, formData: { fooProp: 'fooProp' }, rootSchema: schema },
            ),
          ).toEqual({
            fooProp: 'fooProp',
            fooProp2: 'fooProp2',
          });
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, formData: { barProp: 'barProp' }, rootSchema: schema },
            ),
          ).toEqual({
            barProp: 'barProp',
            barProp2: 'barProp2',
          });
        });
        it('should fill array with additional items schema when items is empty', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              array: {
                type: 'array',
                minItems: 1,
                additionalItems: {
                  type: 'string',
                  default: 'foo',
                },
                items: [],
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            array: ['foo'],
          });
        });
        it('should not fill array with additional items from schema when items is empty and form data contains partial array', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              array: {
                type: 'array',
                minItems: 2,
                additionalItems: {
                  type: 'string',
                  default: 'foo',
                },
                items: [],
              },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema, formData: { array: ['bar'] } },
            ),
          ).toEqual({
            array: ['bar'],
          });
        });
        it('should fill defaults in existing array items', () => {
          const schema: RJSFSchema = {
            type: 'array',
            minItems: 2,
            items: {
              type: 'object',
              properties: {
                item: {
                  type: 'string',
                  default: 'foo',
                },
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: [{}] }),
          ).toEqual([{ item: 'foo' }]);
        });
        it('defaults passed along for multiselect arrays when minItems is present', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              array: {
                type: 'array',
                minItems: 1,
                uniqueItems: true,
                default: ['foo', 'qux'],
                items: {
                  type: 'string',
                  enum: ['foo', 'bar', 'fuzz', 'qux'],
                },
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            array: ['foo', 'qux'],
          });
        });
        it('returns empty defaults when no item defaults are defined for required array', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              array: {
                type: 'array',
                minItems: 1,
                uniqueItems: true,
                items: {
                  type: 'string',
                  enum: ['foo', 'bar', 'fuzz', 'qux'],
                },
              },
            },
            required: ['array'],
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            array: [],
          });
        });
        it('returns undefined defaults when no item defaults are defined for optional array', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              array: {
                type: 'array',
                minItems: 1,
                uniqueItems: true,
                items: {
                  type: 'string',
                  enum: ['foo', 'bar', 'fuzz', 'qux'],
                },
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({});
        });
        it('returns explicit defaults along with auto-fill when provided', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              turtles: {
                type: 'array',
                minItems: 4,
                default: ['Raphael', 'Michaelangelo'],
                items: {
                  type: 'string',
                  default: 'Unknown',
                },
              },
            },
          };
          expect(
            getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema, formData: {} }),
          ).toEqual({
            turtles: ['Raphael', 'Michaelangelo', 'Unknown', 'Unknown'],
          });
        });
        it.each<[string, RJSFSchema, Exclude<RJSFSchema['default'], undefined>]>([
          ['0', { type: 'integer', default: 1 }, 0],
          ['false', { type: 'boolean', default: true }, false],
          ["''", { type: 'string', default: 'deeper' }, ''],
          ['null', { type: ['integer', 'null'], default: 1 }, null],
          [
            'null on a nullable object',
            {
              type: ['object', 'null'],
              default: { a: 'own' },
              properties: { a: { type: 'string', default: 'x' } },
            },
            null,
          ],
          [
            'null on a nullable object with no default',
            { type: ['object', 'null'], properties: { a: { type: 'string', default: 'x' } } },
            null,
          ],
        ])('keeps an ancestor default of %s over the property default (#5624)', (_name, property, ancestorDefault) => {
          const schema: RJSFSchema = {
            type: 'object',
            default: { value: ancestorDefault },
            properties: { value: property },
          };
          expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
            value: ancestorDefault,
          });
        });
        it.each<[string, RJSFSchema, Exclude<RJSFSchema['default'], undefined>, unknown]>([
          ['an object on a string', { type: 'string', default: 'x' }, { v: 5 }, 'x'],
          ['a string on a number', { type: 'number', default: 1 }, '5', 1],
          ['a fraction on an integer', { type: 'integer', default: 1 }, 1.5, 1],
        ])(
          'gives the property default over an ancestor default its type cannot hold, %s',
          (_name, property, ancestorDefault, expected) => {
            const schema: RJSFSchema = { type: 'object', default: { v: ancestorDefault }, properties: { v: property } };
            expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
              v: expected,
            });
          },
        );
        it.each<[string, RJSFSchema, Exclude<RJSFSchema['default'], undefined>, unknown]>([
          ['an anyOf option', { anyOf: [{ type: 'number' }, { type: 'string' }], default: 'x' }, 5, 5],
          ['a oneOf option', { oneOf: [{ type: 'number' }, { type: 'string' }], default: 'x' }, 5, 5],
          ['no option', { anyOf: [{ type: 'number' }, { type: 'string' }], default: 'x' }, true, 'x'],
        ])(
          'gives an ancestor default over the property default where %s holds it',
          (_name, property, ancestor, expected) => {
            const schema: RJSFSchema = { type: 'object', default: { v: ancestor }, properties: { v: property } };
            expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
              v: expected,
            });
          },
        );
        it.each<[string, Exclude<RJSFSchema['default'], undefined>]>([
          ['true', true],
          ['null', null],
          ['{}', {}],
        ])(
          'gives the option the own default picks, with its default, over an ancestor default of %s no option holds',
          (_name, ancestor) => {
            const schema: RJSFSchema = {
              type: 'object',
              default: { v: ancestor },
              properties: {
                v: {
                  anyOf: [
                    { type: 'number', default: 1 },
                    { type: 'string', default: 's' },
                  ],
                  default: 'x',
                },
              },
            };
            expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
              v: 's',
            });
          },
        );
        it('gives an ancestor default over the property default where a true option holds it', () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: { v: 5 },
            properties: { v: { anyOf: [true, { type: 'string', default: 's' }], default: 'x' } },
          };
          expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
            v: 5,
          });
        });
        it('gives the option the own default picks over an ancestor default no option read through $refs holds', () => {
          const schema: RJSFSchema = {
            definitions: { N: { type: 'number', default: 1 }, S: { type: 'string', default: 's' } },
            type: 'object',
            default: { v: true },
            properties: { v: { anyOf: [{ $ref: '#/definitions/N' }, { $ref: '#/definitions/S' }], default: 'x' } },
          };
          expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
            v: 's',
          });
        });
        it('keeps a falsy default two levels up over the property default (#5624)', () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: { inner: { value: 0 } },
            properties: {
              inner: {
                type: 'object',
                default: { value: 2 },
                properties: { value: { type: 'integer', default: 1 } },
              },
            },
          };
          expect(getDefaultFormState({ validator: testValidator, defaultFormStateBehavior }, { schema })).toEqual({
            inner: { value: 0 },
          });
        });
      });
    });
    describe('defaults with allOf', () => {
      let schema: RJSFSchema;
      const animalInfoSchema: RJSFSchema = {
        properties: {
          animal: {
            type: 'string',
            default: 'Cat',
            enum: ['Cat', 'Fish'],
          },
        },
        allOf: [
          {
            if: {
              properties: {
                animal: {
                  const: 'Cat',
                },
              },
            },
            then: {
              properties: {
                food: {
                  type: 'string',
                  default: 'meat',
                  enum: ['meat', 'grass', 'fish'],
                },
              },
              required: ['food'],
            },
          },
        ],
      };
      const animalInfoObjectSchema: RJSFSchema = {
        title: 'Example',
        type: 'object',
        properties: {
          animalInfo: animalInfoSchema,
        },
      };
      const animalInfoArraySchema: RJSFSchema = { type: 'array', items: animalInfoSchema };
      const rootAllOfSchema: RJSFSchema = {
        ...animalInfoObjectSchema,
        allOf: [{ properties: { name: { type: 'string' } } }],
      };
      const [animalCondition] = animalInfoSchema.allOf as RJSFSchema[];
      const fishFirstAnimalInfoSchema: RJSFSchema = {
        properties: { animal: { type: 'string', default: 'Cat', enum: ['Cat', 'Fish', 'Dog'] } },
        allOf: [
          {
            if: { properties: { animal: { const: 'Fish' } } },
            then: { properties: { food: { type: 'string', default: 'grass' } } },
          },
          {
            if: { properties: { animal: { const: 'Dog' } } },
            then: { properties: { food: { type: 'string', default: 'fish' } } },
          },
          animalCondition,
        ],
      };

      afterEach(() => {
        testValidator.reset?.();
      });

      it('should populate root defaults for allOf', () => {
        schema = {
          allOf: [
            {
              properties: {
                first: {
                  title: 'First',
                  type: 'string',
                },
              },
            },
            {
              properties: {
                second: {
                  title: 'Second',
                  type: 'string',
                },
              },
            },
          ],
          default: {
            second: 'Second 2!',
          },
          type: 'object',
        };

        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          second: 'Second 2!',
        });
      });

      describe('default form state behaviour: allOf = "populateDefaults"', () => {
        it('should populate default values correctly', () => {
          expect(
            computeDefaults(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
              animalInfoObjectSchema,
              { rootSchema: animalInfoObjectSchema },
            ),
          ).toEqual({ animalInfo: { animal: 'Cat', food: 'meat' } });
        });

        it('should apply conditional const defaults consistently for root and nested allOf schemas', () => {
          const defaultFormStateBehavior: DefaultFormStateBehavior = {
            allOf: 'populateDefaults',
            constAsDefaults: 'always',
          };
          const conditionalSchema = {
            type: 'object',
            properties: {
              animal: {
                enum: ['Cat', 'Fish'],
              },
              food: {
                type: 'string',
                enum: ['meat', 'grass', 'fish'],
              },
            },
            allOf: [
              {
                if: {
                  properties: {
                    animal: {
                      const: 'Cat',
                    },
                  },
                },
                then: {
                  properties: {
                    food: {
                      const: 'fish',
                    },
                  },
                  required: ['food'],
                },
              },
              {
                required: ['animal'],
              },
            ],
          } satisfies RJSFSchema;
          const formData = {
            animal: 'Cat',
            food: 'meat',
          };

          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema: conditionalSchema, formData, rootSchema: conditionalSchema },
            ),
          ).toEqual({
            animal: 'Cat',
            food: 'fish',
          });

          const nestedSchema: RJSFSchema = {
            type: 'object',
            properties: {
              nested: conditionalSchema,
            },
            required: ['nested'],
          };

          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior },
              { schema: nestedSchema, formData: { nested: formData }, rootSchema: nestedSchema },
            ),
          ).toEqual({
            nested: {
              animal: 'Cat',
              food: 'fish',
            },
          });
        });

        it('keeps the data of a nested object over its own default where its allOf is left unmerged', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              field: {
                allOf: [{ properties: { first: { type: 'string' } } }, { properties: { second: { type: 'string' } } }],
                default: { second: 'second!' },
              },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, formData: { field: { second: 'changed!' } }, rootSchema: schema },
            ),
          ).toEqual({ field: { second: 'changed!' } });
        });

        it('should populate the conditional defaults of an allOf in array items', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
              { schema: animalInfoArraySchema, formData: [{ animal: 'Cat' }], rootSchema: animalInfoArraySchema },
            ),
          ).toEqual([{ animal: 'Cat', food: 'meat' }]);
        });

        it('should fill in the then default of the if the defaulted value matches in array items with no data (#5830)', () => {
          testValidator.setReturnValues({ isValid: asRealValidator });
          const fishFirstArraySchema: RJSFSchema = { type: 'array', items: fishFirstAnimalInfoSchema };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
              { schema: fishFirstArraySchema, formData: [{}], rootSchema: fishFirstArraySchema },
            ),
          ).toEqual([{ animal: 'Cat', food: 'meat' }]);
        });
      });

      describe('default form state behaviour: allOf = "skipDefaults"', () => {
        const directConditionArraySchema: RJSFSchema = {
          type: 'array',
          items: { properties: animalInfoSchema.properties, ...animalCondition },
        };
        const directIfArraySchema: RJSFSchema = {
          type: 'array',
          items: {
            ...animalInfoSchema,
            properties: { ...animalInfoSchema.properties, x: {} },
            if: { properties: { x: { const: 1 } } },
          },
        };
        const nestedPlacements = [
          {
            where: 'array items',
            wrap: (schema: RJSFSchema): RJSFSchema => ({ type: 'array', items: schema }),
            wrapData: (data: object) => [data],
          },
          {
            where: 'an object property',
            wrap: (schema: RJSFSchema): RJSFSchema => ({ type: 'object', properties: { nested: schema } }),
            wrapData: (data: object) => ({ nested: data }),
          },
        ];

        it('should populate default values correctly', () => {
          expect(
            computeDefaults(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              animalInfoObjectSchema,
              { rootSchema: animalInfoObjectSchema },
            ),
          ).toEqual({ animalInfo: { animal: 'Cat' } });
        });

        it('should not populate the conditional defaults of an allOf in array items', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              { schema: animalInfoArraySchema, formData: [{ animal: 'Cat' }], rootSchema: animalInfoArraySchema },
            ),
          ).toEqual([{ animal: 'Cat' }]);
        });

        it('should skip the plain property defaults of a nested allOf too', () => {
          const plainAllOfSchema: RJSFSchema = {
            type: 'object',
            properties: {
              animalInfo: {
                type: 'object',
                properties: { name: { type: 'string', default: 'Tom' } },
                allOf: [{ properties: { animal: { type: 'string', default: 'Cat' } } }],
              },
            },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              { schema: plainAllOfSchema, rootSchema: plainAllOfSchema },
            ),
          ).toEqual({ animalInfo: { name: 'Tom' } });
        });

        it("should populate the conditional defaults of the root schema's own allOf, which skipDefaults does not skip", () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              { schema: animalInfoSchema, formData: { animal: 'Cat' }, rootSchema: animalInfoSchema },
            ),
          ).toEqual({ animal: 'Cat', food: 'meat' });
        });

        it('should skip the allOf of the oneOf option picked on the initial render, even in the root schema', () => {
          const rootOneOfSchema: RJSFSchema = { oneOf: [{ type: 'object', ...animalInfoSchema }] };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              { schema: rootOneOfSchema, rootSchema: rootOneOfSchema },
            ),
          ).toEqual({ animal: 'Cat' });
        });

        it('should pick the if-then-else branch from the defaults under the form data, so a then default whose if requires a defaulted value is filled in (#5830)', () => {
          testValidator.setReturnValues({ isValid: asRealValidator });
          const requiredAnimalSchema: RJSFSchema = {
            ...animalInfoSchema,
            allOf: [{ ...animalCondition, if: { ...(animalCondition.if as RJSFSchema), required: ['animal'] } }],
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              { schema: requiredAnimalSchema, rootSchema: requiredAnimalSchema },
            ),
          ).toEqual({ animal: 'Cat', food: 'meat' });
        });

        it('should fill in the then default of the if the defaulted value matches on empty data (#5830)', () => {
          testValidator.setReturnValues({ isValid: asRealValidator });
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              { schema: fishFirstAnimalInfoSchema, rootSchema: fishFirstAnimalInfoSchema },
            ),
          ).toEqual({ animal: 'Cat', food: 'meat' });
        });

        it('should drop the whole allOf when a custom merger throws on the conflicting then defaults, then fill in the branch the defaulted value selects', () => {
          consoleWarnSpy.mockClear();
          const conflict = new Error('conflicting food defaults');
          const mergeAllOfUnlessFoodDefaultsConflict: CustomMergeAllOf = (schema) => {
            const foodDefaults = new Set(
              (schema.allOf as RJSFSchema[]).map(
                (entry) => (entry.properties?.food as RJSFSchema | undefined)?.default,
              ),
            );
            foodDefaults.delete(undefined);
            if (foodDefaults.size > 1) {
              throw conflict;
            }
            return shallowAllOfMerge(schema) as RJSFSchema;
          };
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' },
                customMergeAllOf: mergeAllOfUnlessFoodDefaultsConflict,
              },
              { schema: animalInfoSchema, formData: { animal: 'Cat' }, rootSchema: animalInfoSchema },
            ),
          ).toEqual({ animal: 'Cat', food: 'meat' });
          expect(consoleWarnSpy).not.toHaveBeenCalledWith('could not merge subschemas in allOf:\n', conflict);
          testValidator.setReturnValues({ isValid: asRealValidator });
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' },
                customMergeAllOf: mergeAllOfUnlessFoodDefaultsConflict,
              },
              { schema: fishFirstAnimalInfoSchema, rootSchema: fishFirstAnimalInfoSchema },
            ),
          ).toEqual({ animal: 'Cat', food: 'meat' });
          expect(consoleWarnSpy).toHaveBeenCalledWith('could not merge subschemas in allOf:\n', conflict);
        });

        it('should populate the conditional defaults of an if-then-else placed directly in array items', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              {
                schema: directConditionArraySchema,
                formData: [{ animal: 'Cat' }],
                rootSchema: directConditionArraySchema,
              },
            ),
          ).toEqual([{ animal: 'Cat', food: 'meat' }]);
        });

        it('should not populate the conditional defaults of an if-then-else placed directly in array items when emptyObjectFields is skipEmptyDefaults', () => {
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults', emptyObjectFields: 'skipEmptyDefaults' },
              },
              {
                schema: directConditionArraySchema,
                formData: [{ animal: 'Cat' }],
                rootSchema: directConditionArraySchema,
              },
            ),
          ).toEqual([{ animal: 'Cat' }]);
        });

        it("should skip a property's allOf conditional defaults even where a deep custom merger merges the root's allOf", () => {
          const deepAllOfMerge: CustomMergeAllOf = (schema) => {
            const merged = shallowAllOfMerge(schema) as RJSFSchema;
            const properties = Object.fromEntries(
              Object.entries(merged.properties ?? {}).map(([key, property]) => [
                key,
                typeof property === 'object' && 'allOf' in property ? shallowAllOfMerge(property) : property,
              ]),
            );
            return { ...merged, properties };
          };
          const formData = { animalInfo: { animal: 'Cat' } };
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' },
                customMergeAllOf: deepAllOfMerge,
              },
              { schema: rootAllOfSchema, formData, rootSchema: rootAllOfSchema },
            ),
          ).toEqual(formData);
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults' },
                customMergeAllOf: deepAllOfMerge,
              },
              { schema: animalInfoObjectSchema, formData, rootSchema: animalInfoObjectSchema },
            ),
          ).toEqual(formData);
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'populateDefaults' },
                customMergeAllOf: deepAllOfMerge,
              },
              { schema: rootAllOfSchema, formData, rootSchema: rootAllOfSchema },
            ),
          ).toEqual({ animalInfo: { animal: 'Cat', food: 'meat' } });
        });

        it("should skip a property's allOf conditional defaults with @x0k/json-schema-merge's createDeepAllOfMerge", () => {
          const getDefaults = (allOf: DefaultFormStateBehavior['allOf']) =>
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf },
                customMergeAllOf: createDeepAllOfMerge(shallowAllOfMerge) as CustomMergeAllOf,
              },
              { schema: rootAllOfSchema, formData: { animalInfo: { animal: 'Cat' } }, rootSchema: rootAllOfSchema },
            );
          expect(getDefaults('skipDefaults')).toEqual({ animalInfo: { animal: 'Cat' } });
          expect(getDefaults('populateDefaults')).toEqual({ animalInfo: { animal: 'Cat', food: 'meat' } });
        });

        it.each(nestedPlacements)(
          "should skip a property's allOf conditional defaults with createDeepAllOfMerge in $where whose schema also has a direct if",
          ({ wrap, wrapData }) => {
            const deepMerge = createDeepAllOfMerge(shallowAllOfMerge) as CustomMergeAllOf;
            const directIfSchema = wrap({ ...rootAllOfSchema, if: { properties: { x: { const: 1 } } }, then: {} });
            const allOfSchema = wrap(rootAllOfSchema);
            const formData = wrapData({ animalInfo: { animal: 'Cat' } });
            const getDefaults = (schema: RJSFSchema, behavior: DefaultFormStateBehavior) =>
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: behavior, customMergeAllOf: deepMerge },
                { schema, formData, rootSchema: schema },
              );
            expect(getDefaults(directIfSchema, { allOf: 'skipDefaults' })).toEqual(formData);
            expect(getDefaults(directIfSchema, { allOf: 'populateDefaults' })).toEqual(
              wrapData({ animalInfo: { animal: 'Cat', food: 'meat' } }),
            );
            expect(getDefaults(allOfSchema, { allOf: 'skipDefaults' })).toEqual(formData);
            expect(
              getDefaults(directIfSchema, { allOf: 'skipDefaults', emptyObjectFields: 'skipEmptyDefaults' }),
            ).toEqual(formData);
          },
        );

        it('should populate the conditional defaults of an allOf in array items whose schema also has a direct if', () => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'skipDefaults' } },
              { schema: directIfArraySchema, formData: [{ animal: 'Cat' }], rootSchema: directIfArraySchema },
            ),
          ).toEqual([{ animal: 'Cat', food: 'meat' }]);
        });

        it('should not populate the conditional defaults of an allOf next to a direct if in array items when emptyObjectFields is skipEmptyDefaults', () => {
          expect(
            getDefaultFormState(
              {
                validator: testValidator,
                defaultFormStateBehavior: { allOf: 'skipDefaults', emptyObjectFields: 'skipEmptyDefaults' },
              },
              { schema: directIfArraySchema, formData: [{ animal: 'Cat' }], rootSchema: directIfArraySchema },
            ),
          ).toEqual([{ animal: 'Cat' }]);
        });

        const dependencyCases: { entry: string; dependency: RJSFSchema }[] = [
          { entry: 'an allOf with an if-then-else', dependency: { allOf: [animalCondition] } },
          {
            entry: 'an allOf with a plain property default',
            dependency: { allOf: [{ properties: { food: { type: 'string', default: 'meat' } } }] },
          },
          { entry: 'a direct if-then-else', dependency: animalCondition },
          {
            entry: 'an if-then-else whose if requires the property',
            dependency: { ...animalCondition, if: { properties: { animal: { const: 'Cat' } }, required: ['animal'] } },
          },
        ];
        it.each(
          nestedPlacements.flatMap((placement) =>
            dependencyCases.flatMap((dependencyCase) =>
              DEPENDENCY_SPELLINGS.map(([spelling, spell]) => ({ ...placement, ...dependencyCase, spelling, spell })),
            ),
          ),
        )(
          'should populate the defaults of $entry in a dependencies entry in $where once its property has a value, even when emptyObjectFields is skipEmptyDefaults ($spelling)',
          ({ wrap, wrapData, dependency, spell }) => {
            const dependentSchema = (animal: RJSFSchema): RJSFSchema =>
              spell(wrap({ type: 'object', properties: { animal }, dependencies: { animal: dependency } }));
            const defaultedSchema = dependentSchema({ type: 'string', default: 'Cat' });
            const noDefaultSchema = dependentSchema({ type: 'string' });
            const formData = wrapData({});
            const getDefaults = (schema: RJSFSchema, behavior: DefaultFormStateBehavior) =>
              getDefaultFormState(
                { validator: testValidator, defaultFormStateBehavior: behavior },
                { schema, formData, rootSchema: schema },
              );
            expect(getDefaults(defaultedSchema, { allOf: 'skipDefaults' })).toEqual(
              wrapData({ animal: 'Cat', food: 'meat' }),
            );
            expect(
              getDefaults(defaultedSchema, { allOf: 'skipDefaults', emptyObjectFields: 'skipEmptyDefaults' }),
            ).toEqual(wrapData({ animal: 'Cat', food: 'meat' }));
            expect(getDefaults(defaultedSchema, { allOf: 'skipDefaults', emptyObjectFields: 'skipDefaults' })).toEqual(
              formData,
            );
            expect(getDefaults(noDefaultSchema, { allOf: 'skipDefaults' })).toEqual(formData);
          },
        );
      });
    });
    describe('a list of constants with no data (#5944)', () => {
      const fill = (field: RJSFSchema, constAsDefaults?: DefaultFormStateBehavior['constAsDefaults']) =>
        getDefaultFormState(
          { validator: testValidator, defaultFormStateBehavior: constAsDefaults && { constAsDefaults } },
          { schema: { type: 'object', properties: { field } } },
        );
      const lists: [string, RJSFSchema, unknown, RJSFSchema][] = [
        ['a oneOf', { oneOf: [{ const: 'a' }, { const: 'b' }] }, 'a', { enum: ['a', 'b'] }],
        ['an anyOf', { anyOf: [{ const: 'a' }, { const: 'b' }] }, 'a', { enum: ['a', 'b'] }],
        [
          'a typed oneOf',
          { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] },
          'a',
          { type: 'string', enum: ['a', 'b'] },
        ],
        [
          'a nullable oneOf',
          { type: ['string', 'null'], oneOf: [{ const: 'a' }, { const: null }] },
          'a',
          { type: ['string', 'null'], enum: ['a', null] },
        ],
        ['boolean constants', { oneOf: [{ const: true }, { const: false }] }, true, { enum: [true, false] }],
        [
          'object constants',
          { type: 'object', oneOf: [{ const: { x: 1 } }, { const: { x: 2 } }] },
          { x: 1 },
          { type: 'object', enum: [{ x: 1 }, { x: 2 }] },
        ],
        [
          'array constants',
          { type: 'array', anyOf: [{ const: [1] }, { const: [2] }] },
          [1],
          { type: 'array', enum: [[1], [2]] },
        ],
        [
          'a list an allOf brings in',
          { allOf: [{ oneOf: [{ const: 'a' }, { const: 'b' }] }] },
          'a',
          { allOf: [{ enum: ['a', 'b'] }] },
        ],
      ];
      it.each(lists)('leaves %s empty, as an enum is', (_, field, _first, asEnum) => {
        expect(fill(field)).toEqual(fill(asEnum));
        expect(fill(field)).toEqual({});
      });
      it.each(lists)("leaves %s empty under the deprecated 'skipOneOf' and under 'never'", (_, field) => {
        expect(fill(field, 'skipOneOf')).toEqual({});
        expect(fill(field, 'never')).toEqual({});
      });
      it.each(lists)("starts %s on its first constant under an explicit 'always'", (_, field, first) => {
        expect(fill(field, 'always')).toEqual({ field: first });
      });
      it.each<[string, RJSFSchema, unknown]>([
        ['a oneOf', { default: 'b', oneOf: [{ const: 'a' }, { const: 'b' }] }, 'b'],
        ['an anyOf', { default: 'b', anyOf: [{ const: 'a' }, { const: 'b' }] }, 'b'],
        ['boolean constants', { default: false, oneOf: [{ const: true }, { const: false }] }, false],
        [
          'object constants',
          { type: 'object', default: { x: 2 }, oneOf: [{ const: { x: 1 } }, { const: { x: 2 } }] },
          { x: 2 },
        ],
      ])('starts %s on the value its default names', (_, field, named) => {
        expect(fill(field)).toEqual({ field: named });
        expect(fill(field, 'skipOneOf')).toEqual({ field: named });
      });
      it('starts on the default a parent declares for it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { field: 'b' },
          properties: { field: { oneOf: [{ const: 'a' }, { const: 'b' }] } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({ field: 'b' });
      });
      it('is left empty at the root', () => {
        const schema: RJSFSchema = { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toBeUndefined();
      });
      it('pads an array to minItems with empty rows, as for enum items', () => {
        const items = (item: RJSFSchema): RJSFSchema => ({ type: 'array', minItems: 2, items: item });
        const ofEnum = getDefaultFormState(
          { validator: testValidator },
          { schema: items({ type: 'string', enum: ['a', 'b'] }) },
        );
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema: items({ type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] }) },
          ),
        ).toEqual(ofEnum);
        expect(ofEnum).toEqual([undefined, undefined]);
      });
      it('leaves a tuple position and an additional property empty', () => {
        const list: RJSFSchema = { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] };
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            tuple: { type: 'array', items: [{ type: 'string', default: 'x' }, list] },
            extras: { type: 'object', additionalProperties: list },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: { extras: { key: undefined } } }),
        ).toEqual({ tuple: ['x', undefined], extras: {} });
      });
      it("still fills a field's own const", () => {
        expect(fill({ const: 'a' })).toEqual({ field: 'a' });
        expect(fill({ const: 'a' }, 'skipOneOf')).toEqual({ field: 'a' });
      });
      it('still fills the const of a property inside the option a field shows', () => {
        const tagged: RJSFSchema = {
          oneOf: [
            { type: 'object', properties: { kind: { const: 'a' }, n: { type: 'number' } } },
            { type: 'object', properties: { kind: { const: 'b' } } },
          ],
        };
        expect(fill(tagged)).toEqual({ field: { kind: 'a' } });
        expect(fill({ ...tagged, type: 'object' }, 'skipOneOf')).toEqual({ field: { kind: 'a' } });
      });
      it("keeps skipping every const inside the option of an untyped oneOf under 'skipOneOf'", () => {
        const tagged: RJSFSchema = {
          oneOf: [{ type: 'object', properties: { kind: { const: 'a' } } }],
        };
        expect(fill(tagged)).toEqual({ field: { kind: 'a' } });
        expect(fill(tagged, 'skipOneOf')).toEqual({});
      });
      it('keeps data the list names, and replaces data it does not name by a default only', () => {
        const list: RJSFSchema = { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] };
        const withData = (field: RJSFSchema, value: unknown) =>
          getDefaultFormState(
            { validator: testValidator },
            { schema: { type: 'object', properties: { field } }, formData: { field: value } },
          );
        expect(withData(list, 'b')).toEqual({ field: 'b' });
        expect(withData(list, 'zzz')).toEqual(withData({ type: 'string', enum: ['a', 'b'] }, 'zzz'));
        expect(withData({ ...list, default: 'b' }, 'zzz')).toEqual({ field: 'b' });
      });
      it.each<[string, RJSFSchema]>([
        ['an anyOf', { anyOf: [{ title: 'y' }] }],
        ['an anyOf of two options', { anyOf: [{ title: 'y' }, { title: 'z' }] }],
      ])('leaves a oneOf of object constants beside %s empty, as without it', (_, beside) => {
        const list: RJSFSchema = { type: 'object', oneOf: [{ const: { a: 1 } }, { const: { a: 2 } }] };
        expect(fill({ ...list, ...beside })).toEqual(fill(list));
        expect(fill({ ...list, ...beside })).toEqual({});
        expect(fill({ ...list, ...beside }, 'always')).toEqual({ field: { a: 1 } });
      });
      it('picks the option of a oneOf beside an anyOf by its own list, not by the anyOf option the data picks', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            field: {
              type: 'object',
              anyOf: [
                { properties: { k: { const: 'p' }, p: { default: 'p0' } }, required: ['k'] },
                { properties: { k: { const: 'z' }, z: { default: 'z1' } }, required: ['k'] },
              ],
              oneOf: [{ properties: { q: { default: 'q0' } } }, { properties: { q: { default: 'q1' } } }],
            },
          },
        };
        // The mock validator can't tell the options apart, so it answers each check as the real ones do
        testValidator.setReturnValues({ isValid: asRealValidator });
        try {
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { field: { k: 'z' } } }),
          ).toEqual({ field: { k: 'z', z: 'z1', q: 'q0' } });
        } finally {
          testValidator.reset?.();
        }
      });
      describe('whose first constant is null', () => {
        const nullFirst: [string, RJSFSchema, RJSFSchema, RJSFSchema][] = [
          [
            'a nullable oneOf',
            { type: ['string', 'null'], oneOf: [{ const: null }, { const: 'a' }] },
            { type: ['string', 'null'], oneOf: [{ const: 'a' }, { const: null }] },
            { type: ['string', 'null'], enum: [null, 'a'] },
          ],
          [
            'a nullable anyOf',
            { type: ['string', 'null'], anyOf: [{ const: null }, { const: 'a' }] },
            { type: ['string', 'null'], anyOf: [{ const: 'a' }, { const: null }] },
            { type: ['string', 'null'], enum: [null, 'a'] },
          ],
          [
            'an untyped oneOf',
            { oneOf: [{ const: null }, { const: 'a' }] },
            { oneOf: [{ const: 'a' }, { const: null }] },
            { enum: [null, 'a'] },
          ],
        ];
        it.each(nullFirst)('leaves %s empty, as with null second and as an enum', (_, field, nullSecond, asEnum) => {
          expect(fill(field)).toEqual(fill(nullSecond));
          expect(fill(field)).toEqual(fill(asEnum));
          expect(fill(field)).toEqual({});
        });
        it.each(nullFirst)("leaves %s empty under the deprecated 'skipOneOf' and under 'never'", (_, field) => {
          expect(fill(field, 'skipOneOf')).toEqual({});
          expect(fill(field, 'never')).toEqual({});
        });
        it.each(nullFirst)("starts %s on null under an explicit 'always'", (_, field) => {
          expect(fill(field, 'always')).toEqual({ field: null });
        });
        it.each(nullFirst)('leaves %s empty at the root', (_, field) => {
          expect(getDefaultFormState({ validator: testValidator }, { schema: field })).toBeUndefined();
        });
        it("still fills the null of a field whose own type is null, as an enum's", () => {
          const field: RJSFSchema = { type: 'null', oneOf: [{ const: null }, { const: null, title: 'None' }] };
          expect(fill(field)).toEqual(fill({ type: 'null', enum: [null] }));
          expect(fill(field)).toEqual({ field: null });
        });
      });
      it.each<[string, unknown]>([
        ['NaN', NaN],
        ['null', null],
      ])('gives a root holding %s what an enum gives', (_, value) => {
        const filled = (schema: RJSFSchema) =>
          getDefaultFormState({ validator: testValidator }, { schema, formData: value });
        expect(filled({ type: 'number', oneOf: [{ const: 1 }, { const: 2 }] })).toEqual(
          filled({ type: 'number', enum: [1, 2] }),
        );
      });
    });
    describe('a required boolean offering a list of constants (#5944)', () => {
      type Behavior = DefaultFormStateBehavior;
      const fill = (b: RJSFSchema, required: boolean, behavior?: Behavior) =>
        getDefaultFormState(
          { validator: testValidator, defaultFormStateBehavior: behavior },
          { schema: { type: 'object', required: required ? ['b'] : [], properties: { b } } },
        );
      const untitled: RJSFSchema[] = [{ const: true }, { const: false }];
      const titled: RJSFSchema[] = [
        { const: true, title: 'Yes' },
        { const: false, title: 'No' },
      ];
      const lists: [string, RJSFSchema][] = [
        ['an untitled oneOf', { type: 'boolean', oneOf: untitled }],
        ['an untitled anyOf', { type: 'boolean', anyOf: untitled }],
        ['a titled oneOf', { type: 'boolean', oneOf: titled }],
        ['a titled anyOf', { type: 'boolean', anyOf: titled }],
        ['an untyped oneOf', { oneOf: untitled }],
        ['an untyped anyOf', { anyOf: titled }],
      ];
      it.each(lists)('starts at false for %s, as any required boolean, whatever control renders it', (_, b) => {
        expect(fill(b, true)).toEqual({ b: false });
        expect(fill({ type: 'boolean' }, true)).toEqual({ b: false });
      });
      it.each(lists)('is left empty for %s where it is optional', (_, b) => {
        expect(fill(b, false)).toEqual({});
      });
      it.each(lists)("starts on the first constant of %s under an explicit 'always'", (_, b) => {
        expect(fill(b, true, { constAsDefaults: 'always' })).toEqual({ b: true });
        expect(fill(b, false, { constAsDefaults: 'always' })).toEqual({ b: true });
      });
      it.each(lists)("is left empty for %s under requiredBooleanDefault: 'skip'", (_, b) => {
        expect(fill(b, true, { requiredBooleanDefault: 'skip' })).toEqual({});
      });
      it('starts on the value its default names', () => {
        for (const [, b] of lists) {
          expect(fill({ ...b, default: true }, true)).toEqual({ b: true });
        }
      });
      const trueOrNull: RJSFSchema[] = [
        { const: true, title: 'Yes' },
        { const: null, title: 'N/A' },
      ];
      it.each<[string, RJSFSchema, Behavior?]>([
        ['an enum of true', { type: 'boolean', enum: [true] }],
        ['an enum of true and null', { type: ['boolean', 'null'], enum: [true, null] }],
        ['a oneOf of true and null', { type: ['boolean', 'null'], oneOf: trueOrNull }],
        ['an anyOf of true and null', { type: ['boolean', 'null'], anyOf: trueOrNull }],
        ['an untyped oneOf of true and null', { oneOf: trueOrNull }],
        [
          'a oneOf of null and true, null first',
          { type: ['boolean', 'null'], oneOf: [{ const: null }, { const: true }] },
        ],
        ['a oneOf of true', { type: 'boolean', oneOf: [{ const: true }] }, { constAsDefaults: 'never' }],
        ['a const of true', { type: 'boolean', const: true }, { constAsDefaults: 'never' }],
        ['an enum of true beside a oneOf of false and true', { type: 'boolean', enum: [true], oneOf: untitled }],
        ['an enum of true through allOf', { type: 'boolean', allOf: [{ enum: [true] }] }],
        ['a const of true through allOf', { type: 'boolean', allOf: [{ const: true }] }, { constAsDefaults: 'never' }],
        ['a oneOf of true and null through allOf', { type: ['boolean', 'null'], allOf: [{ oneOf: trueOrNull }] }],
        ['an enum of true in the branch its condition takes', { type: 'boolean', if: true, then: { enum: [true] } }],
        [
          'an enum of true beside options that are not constants',
          { type: 'boolean', enum: [true], anyOf: [{ title: 'a' }, { title: 'b' }] },
        ],
        [
          'a list of true and null inside an option of a list that is not one',
          { type: ['boolean', 'null'], anyOf: [{ oneOf: trueOrNull }, { title: 'any' }] },
        ],
        [
          'options that are not constants, starting on an enum of true',
          { type: 'boolean', anyOf: [{ enum: [true] }, { title: 'any' }] },
        ],
        [
          'an untyped anyOf starting on a boolean enum of true and null',
          { anyOf: [{ type: ['boolean', 'null'], enum: [true, null] }, { const: true }] },
        ],
        [
          'a oneOf starting on a const of true',
          { type: 'boolean', oneOf: [{ const: true, description: 'yes' }, { type: 'boolean' }] },
          { constAsDefaults: 'never' },
        ],
        [
          'a list of true and null inside an option of an untyped anyOf',
          { anyOf: [{ oneOf: trueOrNull }, { type: 'number' }] },
        ],
        [
          'a list of true and null inside an option of an untyped oneOf',
          {
            oneOf: [
              { title: 'flag', oneOf: trueOrNull },
              { title: 'nums', oneOf: [{ const: 1 }, { const: 2 }] },
            ],
          },
        ],
        [
          'a list of true and null inside an option of an untyped anyOf, two levels down',
          { anyOf: [{ anyOf: [{ oneOf: trueOrNull }, { type: 'number' }] }, { type: 'number' }] },
        ],
      ])('is left empty for %s, whose values leave out false', (_, b, behavior) => {
        expect(fill(b, true, behavior)).toEqual({});
      });
      it.each<[string, RJSFSchema, Behavior?]>([
        ['an enum of true and false', { type: 'boolean', enum: [true, false] }],
        ['an enum of false', { type: 'boolean', enum: [false] }],
        [
          'a oneOf of true, false and null',
          { type: ['boolean', 'null'], oneOf: [{ const: true }, { const: false }, { const: null }] },
        ],
        [
          'a oneOf of null, true and false, null first',
          { type: ['boolean', 'null'], oneOf: [{ const: null }, { const: true }, { const: false }] },
        ],
        ['an untyped oneOf of null and false, null first', { oneOf: [{ const: null }, { const: false }] }],
        [
          'a boolean listing false beside a value of another type',
          { type: 'boolean', oneOf: [{ const: false }, { const: 'x' }] },
        ],
        ['a boolean or string listing no values', { type: ['boolean', 'string'] }],
        ['a const of false', { type: 'boolean', const: false }, { constAsDefaults: 'never' }],
        ['a plain boolean', { type: 'boolean' }],
        ['a boolean or null', { type: ['boolean', 'null'] }],
        ['a const spelled out as undefined', { type: 'boolean', const: undefined }],
        [
          'options that are not constants, starting on one that lists false',
          { type: 'boolean', anyOf: [{ enum: [true, false] }, { title: 'any' }] },
        ],
        [
          'options that are not constants, starting on one that lists nothing',
          { type: 'boolean', anyOf: [{ title: 'any' }, { enum: [true] }] },
        ],
        [
          'an untyped anyOf starting on a boolean enum of false and true',
          { anyOf: [{ type: 'boolean', enum: [false, true] }, { const: true }] },
        ],
        [
          'a list of true and false inside an option of a list that is not one',
          { type: ['boolean', 'null'], anyOf: [{ oneOf: untitled }, { title: 'any' }] },
        ],
        ['a not that rules false out', { type: 'boolean', not: { const: false } }],
      ])('starts at false for %s, whose values include it or are not listed', (_, b, behavior) => {
        expect(fill(b, true, behavior)).toEqual({ b: false });
      });
      it.each<[string, RJSFSchema, RJSFSchema]>([
        [
          'an untyped anyOf of false, a number and a string',
          { anyOf: [{ const: false, title: 'Never' }, { const: 1 }, { const: 'unlimited' }] },
          { anyOf: [{ const: 1 }, { const: false, title: 'Never' }, { const: 'unlimited' }] },
        ],
        [
          'a oneOf of false and a string on a boolean or string',
          { type: ['boolean', 'string'], oneOf: [{ const: false }, { const: 'x' }] },
          { type: ['boolean', 'string'], oneOf: [{ const: 'x' }, { const: false }] },
        ],
        [
          'an enum of false and a string on a boolean or string',
          { type: ['boolean', 'string'], enum: [false, 'x'] },
          { type: ['string', 'boolean'], enum: [false, 'x'] },
        ],
      ])('is left empty for %s, which is no boolean, whichever value comes first', (_, b, reordered) => {
        expect(fill(b, true)).toEqual(fill(reordered, true));
        expect(fill(b, true)).toEqual({});
      });
      it('starts at false for a const that is an Ajv $data reference, which lists no value', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema: {
                type: 'object',
                required: ['b'],
                properties: { b: { type: 'boolean', const: { $data: '1/other' } }, other: { type: 'string' } },
              },
            },
          ),
        ).toEqual({ b: false });
      });
      it.each<[string, RJSFSchema, RJSFSchema, unknown]>([
        [
          'a oneOf of true and false',
          { type: 'boolean', oneOf: untitled },
          { type: 'boolean', enum: [true, false] },
          false,
        ],
        [
          'an anyOf of true and false',
          { type: 'boolean', anyOf: titled },
          { type: 'boolean', enum: [true, false] },
          false,
        ],
        ['an untyped oneOf of true and false', { oneOf: untitled }, { type: 'boolean', enum: [true, false] }, false],
        [
          'a oneOf of true and false through allOf',
          { type: 'boolean', allOf: [{ oneOf: untitled }] },
          { type: 'boolean', enum: [true, false] },
          false,
        ],
        [
          'a oneOf of null, true and false, null first',
          { type: ['boolean', 'null'], oneOf: [{ const: null }, { const: true }, { const: false }] },
          { type: ['boolean', 'null'], enum: [null, true, false] },
          false,
        ],
        [
          'a oneOf of true and null',
          { type: ['boolean', 'null'], oneOf: trueOrNull },
          { type: ['boolean', 'null'], enum: [true, null] },
          null,
        ],
      ])('starts a null %s holds under useDefaultIfFormDataUndefined as its enum does', (_, b, asEnum, expected) => {
        const behavior: Behavior = { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' };
        const defaultsOf = (field: RJSFSchema) =>
          [false, true].map((initialDefaultsGenerated) =>
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: behavior },
              {
                schema: { type: 'object', required: ['b'], properties: { b: field } },
                formData: { b: null },
                initialDefaultsGenerated,
              },
            ),
          );
        expect(defaultsOf(b)).toStrictEqual(defaultsOf(asEnum));
        expect(defaultsOf(b)).toStrictEqual([{ b: expected }, { b: expected }]);
      });
      it('replaces a NaN it holds by false, as its enum does', () => {
        const defaultsOf = (field: RJSFSchema) =>
          getDefaultFormState(
            { validator: testValidator },
            { schema: { type: 'object', required: ['b'], properties: { b: field } }, formData: { b: Number.NaN } },
          );
        expect(defaultsOf({ type: 'boolean', oneOf: untitled })).toStrictEqual(
          defaultsOf({ type: 'boolean', enum: [true, false] }),
        );
        expect(defaultsOf({ type: 'boolean', oneOf: untitled })).toStrictEqual({ b: false });
      });
      it.each<[string, unknown, Behavior]>([
        ['a NaN', Number.NaN, {}],
        ['a null', null, { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' }],
      ])('replaces %s it holds by its default rather than by false, as its enum does', (_, data, behavior) => {
        const defaultsOf = (field: RJSFSchema) =>
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: behavior },
            { schema: { type: 'object', required: ['b'], properties: { b: field } }, formData: { b: data } },
          );
        expect(defaultsOf({ type: 'boolean', default: true, oneOf: untitled })).toStrictEqual(
          defaultsOf({ type: 'boolean', default: true, enum: [true, false] }),
        );
        expect(defaultsOf({ type: 'boolean', default: true, oneOf: untitled })).toStrictEqual({ b: true });
      });
      const letters: RJSFSchema = { oneOf: [{ const: 'a' }, { const: 'b' }] };
      const numbers: RJSFSchema = { oneOf: [{ const: 1 }, { const: 2 }] };
      it.each<[string, RJSFSchema, RJSFSchema]>([
        [
          'strings inside an option of an untyped anyOf',
          { anyOf: [letters, { type: 'number' }] },
          { anyOf: [{ enum: ['a', 'b'] }, { type: 'number' }] },
        ],
        [
          'strings inside a typed option of an untyped anyOf',
          { anyOf: [{ ...letters, type: 'string' }, { type: 'number' }] },
          { anyOf: [{ type: 'string', enum: ['a', 'b'] }, { type: 'number' }] },
        ],
        [
          'numbers inside an option of an untyped anyOf',
          { anyOf: [numbers, { type: 'string' }] },
          { anyOf: [{ enum: [1, 2] }, { type: 'string' }] },
        ],
        [
          'strings inside an option of an untyped oneOf of such lists',
          {
            oneOf: [
              { title: 'letters', ...letters },
              { title: 'nums', ...numbers },
            ],
          },
          {
            oneOf: [
              { title: 'letters', enum: ['a', 'b'] },
              { title: 'nums', enum: [1, 2] },
            ],
          },
        ],
      ])('leaves a list of %s empty, as its enum, since it is no boolean', (_, b, asEnum) => {
        expect(fill(b, true)).toEqual(fill(asEnum, true));
        expect(fill(b, true)).toEqual({});
        expect(fill(b, false)).toEqual({});
      });
      it.each<[string, RJSFSchema]>([
        ['an untyped anyOf', { anyOf: [{ oneOf: untitled }, { type: 'number' }] }],
        [
          'an untyped oneOf',
          {
            oneOf: [
              { title: 'flag', oneOf: titled },
              { title: 'nums', ...numbers },
            ],
          },
        ],
      ])('starts a list of true and false inside an option of %s at false, as a boolean option', (_, b) => {
        expect(fill(b, true)).toEqual(fill({ anyOf: [{ type: 'boolean' }, { type: 'number' }] }, true));
        expect(fill(b, true)).toEqual({ b: false });
      });
    });
    describe('a list of one constant leaves nothing to choose, so it fills (#5944)', () => {
      type Behavior = DefaultFormStateBehavior;
      const fill = (field: RJSFSchema, behavior?: Behavior, formData?: unknown, required: string[] = []) =>
        getDefaultFormState(
          { validator: testValidator, defaultFormStateBehavior: behavior },
          { schema: { type: 'object', required, properties: { field } }, formData },
        );
      const fixed: [string, RJSFSchema][] = [
        ['a oneOf', { type: 'string', oneOf: [{ const: 'a' }] }],
        ['an anyOf', { type: 'string', anyOf: [{ const: 'a' }] }],
      ];
      it.each(fixed)('fills %s with no data', (_, field) => {
        expect(fill(field)).toEqual({ field: 'a' });
        expect(fill(field, { constAsDefaults: 'always' })).toEqual({ field: 'a' });
      });
      it.each(fixed)("leaves %s empty under constAsDefaults: 'never'", (_, field) => {
        expect(fill(field, { constAsDefaults: 'never' })).toEqual({});
      });
      it.each(fixed)('keeps the form data of %s, and replaces it under always', (_, field) => {
        expect(fill(field, undefined, { field: 'zzz' })).toEqual({ field: 'zzz' });
        expect(fill(field, { constAsDefaults: 'always' }, { field: 'zzz' })).toEqual({ field: 'a' });
      });
      it("leaves a one-entry oneOf empty under the deprecated 'skipOneOf', which takes no const of a oneOf option", () => {
        expect(fill(fixed[0][1], { constAsDefaults: 'skipOneOf' })).toEqual({});
        expect(fill(fixed[1][1], { constAsDefaults: 'skipOneOf' })).toEqual({ field: 'a' });
      });
      it.each<[string, RJSFSchema, unknown]>([
        ['an object', { type: 'object', oneOf: [{ const: { a: 1 } }] }, { a: 1 }],
        ['an array', { type: 'array', oneOf: [{ const: [1] }] }, [1]],
      ])("leaves a one-entry oneOf select over %s constant empty under 'skipOneOf' too", (_, field, constant) => {
        expect(fill(field)).toEqual({ field: constant });
        expect(fill(field, { constAsDefaults: 'skipOneOf' })).toEqual({});
      });
      it.each(fixed)('starts %s on a default naming another value, as a list of several does', (_, field) => {
        expect(fill({ ...field, default: 'b' })).toEqual({ field: 'b' });
      });
      it('starts a required boolean on its one constant rather than on false', () => {
        expect(fill({ type: 'boolean', oneOf: [{ const: true }] }, undefined, undefined, ['field'])).toEqual({
          field: true,
        });
      });
      it('leaves an enum of one value empty, as an enum of several', () => {
        expect(fill({ type: 'string', enum: ['a'] })).toEqual({});
        expect(fill({ type: 'string', enum: ['a'] }, { constAsDefaults: 'always' })).toEqual({});
        expect(fill({ type: 'string', oneOf: [{ enum: ['a'] }] })).toEqual({});
        expect(
          fill({
            oneOf: [{ properties: { kind: { enum: ['a'] } } }, { properties: { kind: { enum: ['b'] } } }],
          }),
        ).toEqual({});
      });
      it('counts a constant listed twice as two options, so the list is left empty', () => {
        const twice: RJSFSchema = { type: 'boolean', anyOf: [{ const: true }, { const: true, title: 'again' }] };
        expect(fill(twice, undefined, undefined, ['field'])).toEqual({});
        expect(fill(twice, { constAsDefaults: 'always' }, undefined, ['field'])).toEqual({ field: true });
      });
      it('leaves a list of several empty', () => {
        expect(fill({ type: 'string', enum: ['a', 'b'] })).toEqual({});
        expect(fill({ type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }] })).toEqual({});
      });
    });
    describe('defaults with oneOf', () => {
      afterEach(() => {
        // Reset the testValidator
        if (typeof testValidator.reset === 'function') {
          testValidator?.reset();
        }
      });
      it('should not populate defaults for empty oneOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              oneOf: [],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({});
      });
      it('should populate defaults from the schema itself beside an empty oneOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string', default: 'a', oneOf: [] },
            nested: { type: 'object', properties: { b: { type: 'string', default: 'b' } }, oneOf: [] },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          name: 'a',
          nested: { b: 'b' },
        });
      });
      it.each<[string, RJSFSchema, unknown]>([
        ['a string', { type: 'string', default: 'a', oneOf: [] }, 'hello'],
        ['a number', { type: 'number', default: 1, anyOf: [] }, 5],
        ['an enum', { type: 'string', default: 'a', enum: [] }, 'hello'],
      ])(
        'should keep the form data of %s beside an empty option list rather than replace it with the default',
        (_, field, value) => {
          const schema: RJSFSchema = { type: 'object', properties: { field } };
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { field: value } })).toEqual({
            field: value,
          });
          expect(getDefaultFormState({ validator: testValidator }, { schema: field, formData: value })).toEqual(value);
        },
      );
      it('should keep the form data of an array beside an empty anyOf at the root', () => {
        const schema: RJSFSchema = { type: 'array', items: { type: 'string' }, anyOf: [] };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: ['x', 'y'] })).toEqual(['x', 'y']);
      });
      it('should populate defaults for oneOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              oneOf: [
                { type: 'string', default: 'a' },
                { type: 'string', default: 'b' },
              ],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          name: 'a',
        });
      });
      it('should populate root defaults for oneOf', () => {
        const schema: RJSFSchema = {
          oneOf: [
            {
              properties: {
                first: {
                  title: 'First',
                  type: 'string',
                },
              },
            },
            {
              properties: {
                second: {
                  title: 'Second',
                  type: 'string',
                },
              },
            },
          ],
          default: {
            second: 'Second 2!',
          },
          type: 'object',
        };

        // Mock isValid so that withExactlyOneSubschema works as expected
        testValidator.setReturnValues({
          isValid: [
            false, // First oneOf... first === first
            false, // Second oneOf... second !== first
            false, // Third oneOf... second === second
            true, // Fourth oneOf... second === second
          ],
        });

        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({
          second: 'Second 2!',
        });
      });
      it('should populate defaults for oneOf when `type`: `object` is missing', () => {
        const schema: RJSFSchema = {
          type: 'object',
          oneOf: [
            {
              properties: { name: { type: 'string', default: 'a' } },
            },
            {
              properties: { id: { type: 'number', default: 13 } },
            },
          ],
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          name: 'a',
        });
      });
      it('should populate nested default values for oneOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: {
              type: 'object',
              oneOf: [
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: 'First Name' },
                  },
                },
                { type: 'string', default: 'b' },
              ],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          name: {
            first: 'First Name',
          },
        });
      });
      it('should not populate nested default values for oneOf, when not required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['name'],
          properties: {
            name: {
              type: 'object',
              oneOf: [
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: 'First Name' },
                  },
                },
                { type: 'string', default: 'b' },
              ],
            },
          },
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                emptyObjectFields: 'populateRequiredDefaults',
              },
            },
            { schema, formData: {} },
          ),
        ).toEqual({ name: {} });
      });
      it('should populate nested default values for oneOf, when required is merged in', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['name'],
          properties: {
            name: {
              type: 'object',
              required: ['first'],
              oneOf: [
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: 'First Name' },
                  },
                },
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: '1st Name' },
                  },
                },
              ],
            },
          },
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                emptyObjectFields: 'populateRequiredDefaults',
              },
            },
            { schema, formData: {} },
          ),
        ).toEqual({
          name: {
            first: 'First Name',
          },
        });
      });
      it('should populate nested default values merging required fields', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['foo', 'bar'],
          properties: {
            foo: {
              type: 'string',
              default: 'fooVal',
            },
          },
          oneOf: [
            {
              properties: {
                bar: {
                  type: 'number',
                },
                baz: {
                  default: 'bazIsRequired',
                },
              },
              required: ['baz'],
            },
          ],
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                emptyObjectFields: 'populateRequiredDefaults',
              },
            },
            { schema, formData: {} },
          ),
        ).toEqual({ foo: 'fooVal', baz: 'bazIsRequired' });
      });
      it.each(DEPENDENCY_SPELLINGS)('should populate defaults for oneOf + dependencies (%s)', (_, spell) => {
        const schema: RJSFSchema = spell({
          oneOf: [
            {
              type: 'object',
              properties: {
                name: {
                  type: 'string',
                },
              },
            },
          ],
          dependencies: {
            name: {
              oneOf: [
                {
                  properties: {
                    name: {
                      type: 'string',
                    },
                    grade: {
                      default: 'A',
                    },
                  },
                },
              ],
            },
          },
        });
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { name: 'Name' } })).toEqual({
          name: 'Name',
          grade: 'A',
        });
      });
      it('should populate defaults for oneOf second option', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            test: {
              oneOf: [
                { properties: { a: { type: 'string', default: 'a' } } },
                { properties: { b: { type: 'string', default: 'b' } } },
              ],
            },
          },
        };
        // Mock errors so that getMatchingOption works as expected
        testValidator.setReturnValues({ isValid: [false, false, false, true] });
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { test: { b: 'b' } } })).toEqual({
          test: { b: 'b' },
        });
      });
    });
    describe('defaults with anyOf', () => {
      afterEach(() => {
        // Reset the testValidator
        if (typeof testValidator.reset === 'function') {
          testValidator?.reset();
        }
      });
      it("computes an array's defaults from its selected option as it is rendered, meeting the parent's bounds and items", () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: { type: 'object', properties: { a: { type: 'string', default: 'dflt' } } },
          anyOf: [{ items: true, minItems: 1 }, { maxItems: 3 }],
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual([{ a: 'dflt' }, { a: 'dflt' }]);
      });
      it("computes an array's defaults from a selected option written as a $ref as from the option it names", () => {
        const schema: RJSFSchema = {
          definitions: { loose: { items: true, minItems: 1 } },
          type: 'array',
          minItems: 2,
          items: { type: 'object', properties: { a: { type: 'string', default: 'dflt' } } },
          anyOf: [{ $ref: '#/definitions/loose' }, { maxItems: 3 }],
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
          { a: 'dflt' },
          { a: 'dflt' },
        ]);
      });
      describe('a selected option written as a $ref naming an allOf', () => {
        const pet = (field: RJSFSchema): RJSFSchema => ({
          $defs: {
            Base: { type: 'object', properties: { id: { type: 'string', default: 'ID' } } },
            Cat: {
              allOf: [
                { $ref: '#/$defs/Base' },
                { type: 'object', properties: { meow: { type: 'boolean', default: true } } },
              ],
            },
          },
          type: 'object',
          properties: { pet: { ...field, anyOf: [{ $ref: '#/$defs/Cat' }] } },
        });
        it.each<[string, RJSFSchema]>([
          ['that inherits nothing', {}],
          ['that inherits from its field', { minProperties: 1 }],
        ])('leaves the allOf defaults to the allOf behavior for an option %s', (_, field) => {
          const schema = pet(field);
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: { pet: {} } }),
          ).toEqual({ pet: {} });
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
              { schema, rootSchema: schema, formData: { pet: {} } },
            ),
          ).toEqual({ pet: { id: 'ID', meow: true } });
        });
      });
      it("merges a selected option written as a $ref with its field's default, as it merges one written in place", () => {
        const schema: RJSFSchema = {
          $defs: {
            O: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } },
            S: { type: 'string', default: 'child' },
          },
          type: 'object',
          properties: {
            o: { default: { a: 1 }, anyOf: [{ $ref: '#/$defs/O' }] },
            s: { default: 'parent', anyOf: [{ $ref: '#/$defs/S' }] },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: { o: { b: 2 } } }),
        ).toEqual({ o: { a: 1, b: 2 }, s: 'child' });
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { nestedDefaultsPrecedence: 'ancestorWins' } },
            { schema, rootSchema: schema, formData: { o: { b: 2 } } },
          ),
        ).toEqual({ o: { a: 1, b: 2 }, s: 'child' });
      });
      it('keeps object data of a schema whose options, read through $refs, take none of it (#5522)', () => {
        const schema: RJSFSchema = {
          definitions: { A: { const: 'a' }, N: { type: 'number' } },
          anyOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/N' }],
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { b: 2 } })).toEqual({ b: 2 });
      });
      it.each<[string, RJSFSchema, unknown, unknown]>([
        [
          'at the root',
          { oneOf: [{ type: 'string' }, { type: 'object', properties: { a: { type: 'number' } } }], default: { a: 1 } },
          { b: 2 },
          { a: 1, b: 2 },
        ],
        [
          'nested in an object',
          {
            type: 'object',
            properties: {
              p: {
                oneOf: [{ type: 'string' }, { type: 'object', properties: { a: { type: 'number' } } }],
                default: { a: 1 },
              },
            },
          },
          { p: { b: 2 } },
          { p: { a: 1, b: 2 } },
        ],
      ])(
        'keeps object data under its object default where it opens on an option taking no object, %s',
        (_, schema, formData, expected) => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(expected);
        },
      );
      it.each<[string, RJSFSchema, GenericObjectType]>([
        ['at the root', { type: 'object', additionalProperties: { type: 'string', enum: ['a'] } }, { extra: 'zz' }],
        [
          'nested in an object',
          {
            type: 'object',
            properties: { o: { type: 'object', additionalProperties: { type: 'string', enum: ['a'] } } },
          },
          { o: { extra: 'zz' } },
        ],
      ])('keeps an additional property its field takes none of as the user left it, %s', (_, schema, formData) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(formData);
      });
      it.each<[string, RJSFSchema, GenericObjectType, GenericObjectType]>([
        [
          'at the root',
          { type: 'object', additionalProperties: { type: 'object', properties: { n: { type: 'string' } } } },
          { k: { n: { bad: 1 }, m: { kept: 1 } } },
          { k: { m: { kept: 1 } } },
        ],
        [
          'under a pattern',
          { type: 'object', patternProperties: { '^k': { type: 'object', properties: { n: { type: 'string' } } } } },
          { k: { n: { bad: 1 }, m: { kept: 1 } } },
          { k: { m: { kept: 1 } } },
        ],
        [
          'nested in an object',
          {
            type: 'object',
            properties: {
              o: { type: 'object', additionalProperties: { type: 'object', properties: { n: { type: 'string' } } } },
            },
          },
          { o: { k: { n: { bad: 1 }, m: { kept: 1 } } } },
          { o: { k: { m: { kept: 1 } } } },
        ],
      ])(
        "drops object data a property an extra key's schema declares can't take, keeping the extra key's own, %s",
        (_, schema, formData, expected) => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(expected);
        },
      );
      it('gives the defaults of a field none of whose options, nor the field itself, takes its object data', () => {
        const schema: RJSFSchema = { type: 'string', default: 'd', anyOf: [{ minLength: 1 }, { maxLength: 5 }] };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { b: 2 } })).toEqual('d');
      });
      it.each<[string, unknown, GenericObjectType]>([
        ['the constant one option holds', { answer: '2' }, { p: { answer: '2' } }],
        ['a constant no option holds', { answer: '3' }, {}],
        ['an object naming no selector value', { other: 1 }, {}],
        ['a value of another type', 'x', { p: 'x' }],
      ])('matches data of a discriminated select over object constants by its selector, for %s', (_, p, expected) => {
        const option = (answer: string): RJSFSchema => ({
          type: 'object',
          properties: { answer: { type: 'string', default: answer } },
          const: { answer },
        });
        const select: RJSFSchema = {
          type: 'object',
          discriminator: { propertyName: 'answer' },
          oneOf: [option('1'), option('2')],
        };
        const schema: RJSFSchema = { type: 'object', properties: { p: select } };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { p } })).toEqual(expected);
      });
      it('keeps a value its select no longer offers where no default replaces it', () => {
        const schema: RJSFSchema = { type: 'object', properties: { country: { type: 'string', enum: ['US', 'CA'] } } };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { country: 'FR' } })).toEqual({
          country: 'FR',
        });
      });
      it.each<[string, RJSFSchema, GenericObjectType]>([
        ['true', { type: 'object', properties: { x: true } }, { x: { a: 1 } }],
        ['false', { type: 'object', properties: { x: false } }, { x: { a: 1 } }],
        [
          'true, nested',
          { type: 'object', properties: { x: { type: 'object', properties: { y: true } } } },
          { x: { y: { a: 1 } } },
        ],
      ])('keeps object data under a property whose schema is %s as it is', (_, schema, formData) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(formData);
      });
      it.each<[string, RJSFSchema, GenericObjectType]>([
        [
          'an untyped property with an object default',
          { type: 'object', properties: { x: { default: { a: 1 } } } },
          { x: { a: 5 } },
        ],
        [
          'an untyped property under an object parent default',
          { type: 'object', default: { x: { a: 1 } }, properties: { x: {} } },
          { x: { a: 5 } },
        ],
        [
          'a type list property with an object default',
          { type: 'object', properties: { x: { type: ['array', 'object'], default: { a: 1 } } } },
          { x: { a: 5 } },
        ],
        [
          'an untyped property nested in an object',
          { type: 'object', properties: { x: { type: 'object', properties: { y: { default: { a: 1 } } } } } },
          { x: { y: { a: 5 } } },
        ],
      ])('keeps object data over the defaults of %s', (_, schema, formData) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(formData);
      });
      it.each<[string, RJSFSchema, GenericObjectType]>([
        [
          'an integer',
          { type: 'object', default: { v: null }, properties: { v: { type: 'integer', default: 1 } } },
          { v: 1 },
        ],
        [
          'a boolean',
          { type: 'object', default: { b: null }, properties: { b: { type: 'boolean', default: true } } },
          { b: true },
        ],
        [
          'a tuple',
          {
            type: 'object',
            default: { t: null },
            properties: { t: { type: 'array', items: [{ type: 'integer', default: 1 }] } },
          },
          { t: [1] },
        ],
        [
          'an object, under a false ancestor default',
          {
            type: 'object',
            default: { o: false },
            properties: { o: { type: 'object', properties: { a: { type: 'number' } }, default: { a: 2 } } },
          },
          { o: { a: 2 } },
        ],
      ])(
        "gives a property's own default over an empty ancestor default its type can't hold, for %s, when ancestorWins",
        (_, schema, expected) => {
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { nestedDefaultsPrecedence: 'ancestorWins' } },
              { schema },
            ),
          ).toEqual(expected);
        },
      );
      it('stops following a selected option written as a $ref once it leads back to a $ref already followed', () => {
        const schema: RJSFSchema = {
          definitions: {
            a: { type: 'string', anyOf: [{ $ref: '#/definitions/b' }, { minLength: 1 }] },
            b: { type: 'string', default: 'b', anyOf: [{ $ref: '#/definitions/a' }, { maxLength: 3 }] },
          },
          $ref: '#/definitions/a',
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual('b');
      });
      it("computes a tuple's defaults from its selected option as it is rendered", () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: [{ type: 'string', default: 'a' }],
          additionalItems: { type: 'string', default: 'z' },
          anyOf: [{ minItems: 3 }, { maxItems: 5 }],
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual(['a', 'z', 'z']);
      });
      it("seeds a field's selected option with the field's default, whether the option is a schema or true", () => {
        const schema: RJSFSchema = { type: 'string', default: 'x', anyOf: [true, { minLength: 1 }] };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual('x');
        expect(getDefaultFormState({ validator: testValidator }, { schema: { ...schema, anyOf: [{}] } })).toEqual('x');
      });
      it("adds both options' defaults to an object whose type comes through its allOf, as to one declaring it", () => {
        const field: RJSFSchema = {
          allOf: [{ $ref: '#/definitions/Base' }],
          anyOf: [{ properties: { a: { type: 'string', default: 'A' } } }],
          oneOf: [{ properties: { b: { type: 'string', default: 'B' } } }],
        };
        const withField = (v: RJSFSchema): RJSFSchema => ({
          definitions: { Base: { type: 'object', properties: { id: { type: 'string' } } } },
          type: 'object',
          properties: { v },
        });
        const expected = { v: { a: 'A', b: 'B' } };
        expect(getDefaultFormState({ validator: testValidator }, { schema: withField(field) })).toEqual(expected);
        expect(
          getDefaultFormState({ validator: testValidator }, { schema: withField({ ...field, type: 'object' }) }),
        ).toEqual(expected);
      });
      it('should not populate defaults for empty anyOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              anyOf: [],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({});
      });
      it('should populate defaults from the schema itself beside an empty anyOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string', default: 'a', anyOf: [] },
            nested: { type: 'object', properties: { b: { type: 'string', default: 'b' } }, anyOf: [] },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          name: 'a',
          nested: { b: 'b' },
        });
      });
      it('should merge a default beside an empty anyOf with its parent default, as it would without the anyOf', () => {
        const child: RJSFSchema = {
          type: 'object',
          default: { b: 2 },
          properties: { a: { type: 'number' }, b: { type: 'number' } },
        };
        const withParent = (c: RJSFSchema): RJSFSchema => ({
          type: 'object',
          properties: { p: { type: 'object', default: { c: { a: 1 } }, properties: { c } } },
        });
        const expected = getDefaultFormState({ validator: testValidator }, { schema: withParent(child), formData: {} });
        expect(expected).toEqual({ p: { c: { a: 1, b: 2 } } });
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema: withParent({ ...child, anyOf: [] }), formData: {} },
          ),
        ).toEqual(expected);
      });
      it('should populate defaults for anyOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              anyOf: [
                { type: 'string', default: 'a' },
                { type: 'string', default: 'b' },
              ],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          name: 'a',
        });
      });
      it('should populate root defaults for anyOf', () => {
        const schema: RJSFSchema = {
          anyOf: [
            {
              properties: {
                first: {
                  title: 'First',
                  type: 'string',
                },
              },
            },
            {
              properties: {
                second: {
                  title: 'Second',
                  type: 'string',
                },
              },
            },
          ],
          default: {
            second: 'Second 2!',
          },
          type: 'object',
        };

        // Mock isValid so that withExactlyOneSubschema works as expected
        testValidator.setReturnValues({
          isValid: [
            false, // First anyOf... first === first
            false, // Second anyOf... second !== first
            false, // Third anyOf... second === second
            true, // Fourth anyOf... second === second
          ],
        });

        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({
          second: 'Second 2!',
        });
      });
      it('should populate nested default values for anyOf', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: {
              type: 'object',
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: 'First Name' },
                  },
                },
                { type: 'string', default: 'b' },
              ],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {} })).toEqual({
          name: {
            first: 'First Name',
          },
        });
      });
      it('should not populate nested default values for anyOf, when not required', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['name'],
          properties: {
            name: {
              type: 'object',
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: 'First Name' },
                  },
                },
                { type: 'string', default: 'b' },
              ],
            },
          },
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                emptyObjectFields: 'populateRequiredDefaults',
              },
            },
            { schema, formData: {} },
          ),
        ).toEqual({ name: {} });
      });
      it('should populate nested default values for anyOf, when required is merged in', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['name'],
          properties: {
            name: {
              type: 'object',
              required: ['first'],
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: 'First Name' },
                  },
                },
                {
                  type: 'object',
                  properties: {
                    first: { type: 'string', default: '1st Name' },
                  },
                },
              ],
            },
          },
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                emptyObjectFields: 'populateRequiredDefaults',
              },
            },
            { schema, formData: {} },
          ),
        ).toEqual({
          name: {
            first: 'First Name',
          },
        });
      });
      it('should populate nested default values merging required fields', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['foo', 'bar'],
          properties: {
            foo: {
              type: 'string',
              default: 'fooVal',
            },
          },
          anyOf: [
            {
              properties: {
                bar: {
                  type: 'number',
                },
                baz: {
                  default: 'bazIsRequired',
                },
              },
              required: ['baz'],
            },
          ],
        };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                emptyObjectFields: 'populateRequiredDefaults',
              },
            },
            { schema, formData: {} },
          ),
        ).toEqual({ foo: 'fooVal', baz: 'bazIsRequired' });
      });
      it.each(DEPENDENCY_SPELLINGS)('should populate defaults for anyOf + dependencies (%s)', (_, spell) => {
        const schema: RJSFSchema = spell({
          anyOf: [
            {
              type: 'object',
              properties: {
                name: {
                  type: 'string',
                },
              },
            },
          ],
          dependencies: {
            name: {
              oneOf: [
                {
                  properties: {
                    name: {
                      type: 'string',
                    },
                    grade: {
                      type: 'string',
                      default: 'A',
                    },
                  },
                },
              ],
            },
          },
        });
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { name: 'Name' } })).toEqual({
          name: 'Name',
          grade: 'A',
        });
      });
      it('should populate defaults for anyOf second option', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            test: {
              anyOf: [
                { properties: { a: { type: 'string', default: 'a' } } },
                { properties: { b: { type: 'string', default: 'b' } } },
              ],
            },
          },
        };
        // Mock errors so that getMatchingOption works as expected
        testValidator.setReturnValues({ isValid: [false, false, false, true] });
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { test: { b: 'b' } } })).toEqual({
          test: { b: 'b' },
        });
      });
    });
    describe('with dependencies', () => {
      describe('a select over object constants beside the keyword, under skipOneOf', () => {
        const defaultOfSelect = (dependent: RJSFSchema, place: 'root' | 'property') => {
          const select: RJSFSchema = {
            type: 'object',
            oneOf: [{ const: { kind: 'x' } }, { const: { kind: 'y' } }],
            ...dependent,
          };
          const defaults: unknown = getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { constAsDefaults: 'skipOneOf' } },
            { schema: place === 'root' ? select : { type: 'object', properties: { pick: select } } },
          );
          return place === 'root' || !isObject(defaults) ? defaults : defaults.pick;
        };
        const places = ['root', 'property'] as const;

        it.each<[string, RJSFSchema]>([
          ['dependentRequired', { dependentRequired: { kind: ['other'] } }],
          ['an empty dependentRequired', { dependentRequired: {} }],
          ['dependentSchemas', { dependentSchemas: { kind: { properties: { other: { type: 'string' } } } } }],
          ['an empty dependentSchemas', { dependentSchemas: {} }],
        ])(
          'leaves the select beside %s unset, as one beside neither keyword, since the field offers the list',
          (_, dependent) => {
            for (const place of places) {
              expect(defaultOfSelect({}, place)).toBeUndefined();
              expect(defaultOfSelect(dependent, place)).toBeUndefined();
            }
          },
        );

        it.each<[string, RJSFSchema]>([
          ['dependencies', { dependencies: { kind: ['other'] } }],
          ['an empty dependencies', { dependencies: {} }],
          ['dependencies and dependentRequired', { dependencies: {}, dependentRequired: { kind: ['other'] } }],
        ])('starts the select beside %s on the constant of the option merged in', (_, dependent) => {
          for (const place of places) {
            expect(defaultOfSelect(dependent, place)).toEqual({ kind: 'x' });
          }
        });
      });
      describe('a select over object constants (#5407)', () => {
        type Dependencies = NonNullable<RJSFSchema['dependencies']>;
        const defaultOfSelect = (
          field: RJSFSchema,
          {
            defaultOn = 'parent',
            behavior,
            formData,
          }: { defaultOn?: 'parent' | 'field' | 'none'; behavior?: DefaultFormStateBehavior; formData?: unknown } = {},
        ) =>
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: behavior },
            {
              schema: {
                type: 'object',
                ...(defaultOn === 'parent' && { default: { x: { a: 1 } } }),
                properties: {
                  x: {
                    type: 'object',
                    enum: [{ a: 1 }, { a: 2 }],
                    ...(defaultOn === 'field' && { default: { a: 1 } }),
                    ...field,
                  },
                },
              },
              formData,
            },
          );
        const pinningA2: Dependencies = { a: { const: { a: 2 } } };
        // No option declares `properties.a`, so this is applied as a `oneOf` beside `dependencies` is rather than as a
        // dynamic dependency's branches
        const branchWithoutKey: Dependencies = { a: { oneOf: [{ const: { a: 2 } }] } };
        const formDataInputs: [string, unknown][] = [
          ['no form data', undefined],
          ['empty form data', {}],
        ];
        it.each<[string, Dependencies, DefaultFormStateBehavior, unknown, unknown]>([
          ["gives a dependency's const over the inherited default", pinningA2, {}, undefined, { a: 2 }],
          ["gives a dependency's const over the inherited default for empty form data", pinningA2, {}, {}, { a: 2 }],
          [
            "gives a dependency's const over the inherited default when constAsDefaults is skipOneOf",
            pinningA2,
            { constAsDefaults: 'skipOneOf' },
            undefined,
            { a: 2 },
          ],
          [
            "gives a dependency's const over the inherited default when constAsDefaults is skipOneOf, for empty form data",
            pinningA2,
            { constAsDefaults: 'skipOneOf' },
            {},
            { a: 2 },
          ],
          [
            "keeps the inherited default over a dependency's const when constAsDefaults is never",
            pinningA2,
            { constAsDefaults: 'never' },
            undefined,
            { a: 1 },
          ],
          [
            "gives a dependency oneOf option's const over the inherited default when constAsDefaults is skipOneOf",
            branchWithoutKey,
            { constAsDefaults: 'skipOneOf' },
            {},
            { a: 2 },
          ],
          [
            "keeps the inherited default over a dependency oneOf option's const when constAsDefaults is never",
            branchWithoutKey,
            { constAsDefaults: 'never' },
            {},
            { a: 1 },
          ],
          [
            'keeps the inherited default under dependencies naming a schema it satisfies',
            { a: { properties: { c: { type: 'number' } } } },
            {},
            {},
            { a: 1 },
          ],
          [
            'keeps the inherited default under dependencies keyed by a property it lacks',
            { b: { const: { a: 2 } } },
            {},
            {},
            { a: 1 },
          ],
        ])('%s', (_, dependencies, behavior, formData, expected) => {
          expect(defaultOfSelect({ dependencies }, { behavior, formData })).toStrictEqual({ x: expected });
        });
        // Neither result was decided: the kept default lacks `b`, so the form starts invalid, and the const matches no
        // option, so the select starts with nothing chosen
        it.each<[string, Dependencies, unknown]>([
          ['keeps the inherited default under a property list it fails', { a: ['b'] }, { a: 1 }],
          ["gives a dependency's const that none of the select's options holds", { a: { const: { a: 3 } } }, { a: 3 }],
        ])('%s (current behaviour)', (_, dependencies, expected) => {
          expect(defaultOfSelect({ dependencies })).toStrictEqual({ x: expected });
        });
        it.each(formDataInputs)(
          "gives a dependency oneOf option's const over the inherited default for %s",
          (_, formData) => {
            expect(defaultOfSelect({ dependencies: branchWithoutKey }, { formData })).toStrictEqual({ x: { a: 2 } });
          },
        );
        it.each(formDataInputs)(
          "gives a dependency oneOf none of whose options declares the key its option's const without warning that it ignores it for %s",
          (_, formData) => {
            consoleWarnSpy.mockClear();
            expect(defaultOfSelect({ dependencies: branchWithoutKey }, { formData })).toStrictEqual({ x: { a: 2 } });
            expect(consoleWarnSpy).not.toHaveBeenCalledWith(
              `ignoring oneOf in dependencies of "a" because there isn't exactly one subschema that is valid`,
            );
          },
        );
        it.each<DefaultFormStateBehavior['constAsDefaults']>(['always', 'skipOneOf', 'never'])(
          'gives a dependency oneOf none of whose options declares the key the default a oneOf beside dependencies gets, under constAsDefaults %s',
          (constAsDefaults) => {
            const behavior = { constAsDefaults };
            expect(defaultOfSelect({ dependencies: branchWithoutKey }, { behavior })).toStrictEqual(
              defaultOfSelect({ oneOf: [{ const: { a: 2 } }], dependencies: { a: ['a'] } }, { behavior }),
            );
          },
        );
        it("gives a dependency's const over the select's own default", () => {
          expect(defaultOfSelect({ dependencies: pinningA2 }, { defaultOn: 'field' })).toStrictEqual({ x: { a: 2 } });
        });
        it("keeps the select's own default over a dependency's const when constAsDefaults is never", () => {
          expect(
            defaultOfSelect(
              { dependencies: pinningA2 },
              { defaultOn: 'field', behavior: { constAsDefaults: 'never' } },
            ),
          ).toStrictEqual({ x: { a: 1 } });
        });
        // getDefaultFormState fills in only what form data leaves out, so a dependency's const can't replace a value
        // that is there
        it("keeps form data over a dependency's const", () => {
          expect(defaultOfSelect({ dependencies: pinningA2 }, { formData: { x: { a: 1 } } })).toStrictEqual({
            x: { a: 1 },
          });
        });
        it("fills in no default when only a dependency's const names one", () => {
          expect(defaultOfSelect({ dependencies: pinningA2 }, { defaultOn: 'none' })).toStrictEqual({});
        });
      });
      it.each(
        [
          'inline',
          'allOf',
          '$ref',
          'inside allOf',
          '$ref inside allOf',
          'nested allOf',
          'properties outside allOf',
        ].flatMap((variant) => DEPENDENCY_SPELLINGS.map(([spelling, spell]) => ({ variant, spelling, spell }))),
      )(
        'should populate dependency defaults when formData is undefined with $variant ($spelling)',
        ({ variant, spell }) => {
          testValidator.setReturnValues({ isValid: asRealValidator });
          const dependencySchema: RJSFSchema = {
            type: 'object',
            required: ['type'],
            properties: {
              type: { type: 'integer', default: 0 },
            },
            dependencies: {
              type: {
                oneOf: [
                  {
                    properties: {
                      type: { enum: [0] },
                      value: { type: 'integer', default: 5 },
                    },
                    required: ['value'],
                  },
                  {
                    properties: {
                      type: { enum: [1] },
                    },
                  },
                ],
              },
            },
          };
          let schema = dependencySchema;
          if (variant === '$ref') {
            schema = { $ref: '#/definitions/dep', definitions: { dep: dependencySchema } };
          } else if (variant === 'allOf') {
            schema = {
              ...dependencySchema,
              allOf: [{ properties: { fromAllOf: { type: 'string', default: 'A' } } }],
            };
          } else if (variant === 'inside allOf') {
            schema = { type: 'object', allOf: [dependencySchema] };
          } else if (variant === '$ref inside allOf') {
            schema = {
              type: 'object',
              allOf: [{ $ref: '#/definitions/dep' }],
              definitions: { dep: dependencySchema },
            };
          } else if (variant === 'nested allOf') {
            schema = { type: 'object', allOf: [{ allOf: [dependencySchema] }] };
          } else if (variant === 'properties outside allOf') {
            schema = {
              type: 'object',
              properties: dependencySchema.properties,
              allOf: [{ dependencies: dependencySchema.dependencies }],
            };
          }
          const spelled = spell(schema);
          expect(getDefaultFormState({ validator: testValidator }, { schema: spelled, rootSchema: spelled })).toEqual({
            type: 0,
            value: 5,
            ...(variant === 'allOf' ? { fromAllOf: 'A' } : {}),
          });
        },
      );
      it.each(DEPENDENCY_SPELLINGS)(
        'should count a default as the value of a root dependencies entry whatever else the form data holds, as a nested entry does (%s)',
        (_, spell) => {
          const schema: RJSFSchema = spell({
            type: 'object',
            properties: { animal: { type: 'string', default: 'Cat' }, other: { type: 'string' } },
            dependencies: { animal: { properties: { food: { type: 'string', default: 'meat' } } } },
          });
          const nested: RJSFSchema = { type: 'object', properties: { n: schema } };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: { other: 'x' }, rootSchema: schema }),
          ).toEqual({ animal: 'Cat', other: 'x', food: 'meat' });
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema: nested, formData: { n: { other: 'x' } }, rootSchema: nested },
            ),
          ).toEqual({ n: { animal: 'Cat', other: 'x', food: 'meat' } });
        },
      );
      it.each(DEPENDENCY_SPELLINGS)(
        'should populate dependency defaults when formData is an empty object (%s)',
        (_, spell) => {
          testValidator.setReturnValues({ isValid: [true] });
          const schema: RJSFSchema = spell({
            type: 'object',
            properties: { type: { type: 'integer', default: 0 } },
            dependencies: {
              type: {
                oneOf: [{ properties: { type: { enum: [0] }, value: { type: 'integer', default: 5 } } }],
              },
            },
          });
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, formData: {}, rootSchema: schema }),
          ).toEqual({ type: 0, value: 5 });
        },
      );
      it.each([undefined, {}])(
        'should resolve dependency references without rootSchema and with formData=%j',
        (formData) => {
          testValidator.setReturnValues({ isValid: [true] });
          const schema: RJSFSchema = {
            type: 'object',
            definitions: { extra: { type: 'string', default: 'RefDefault' } },
            properties: { type: { type: 'integer', default: 0 } },
            dependencies: {
              type: {
                oneOf: [{ properties: { type: { enum: [0] }, extraField: { $ref: '#/definitions/extra' } } }],
              },
            },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual({
            type: 0,
            extraField: 'RefDefault',
          });
        },
      );
      describe.each(['oneOf', 'anyOf'])('inside %s', (keyword) => {
        it.each([undefined, {}])(
          'should resolve dependency references without rootSchema and with formData=%j',
          (formData) => {
            const schema: RJSFSchema = {
              type: 'object',
              definitions: { extra: { type: 'string', default: 'RefDefault' } },
              [keyword]: [
                {
                  properties: { type: { type: 'integer', default: 0 } },
                  dependencies: {
                    type: {
                      properties: { extraField: { $ref: '#/definitions/extra' } },
                    },
                  },
                },
              ],
            };
            expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual({
              type: 0,
              extraField: 'RefDefault',
            });
          },
        );
      });
      it('should preserve dependency defaults when resolving a conditional branch', () => {
        const schema: RJSFSchema = {
          type: 'object',
          if: {},
          then: {
            properties: { name: { type: 'string', default: 'Name' } },
            dependencies: { name: { properties: { grade: { type: 'string', default: 'A' } } } },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({ name: 'Name', grade: 'A' });
      });
      it('should preserve dependency defaults when merging matching pattern properties', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            child: {
              type: 'object',
              properties: { name: { type: 'string', default: 'Name' } },
              dependencies: { name: { properties: { grade: { type: 'string', default: 'A' } } } },
            },
          },
          patternProperties: { '^child$': { type: 'object' } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({
          child: { name: 'Name', grade: 'A' },
        });
      });
      it('should populate defaults for dependencies', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: {
              type: 'string',
            },
          },
          dependencies: {
            name: {
              oneOf: [
                {
                  properties: {
                    name: {
                      type: 'string',
                    },
                    grade: {
                      type: 'string',
                      default: 'A',
                    },
                  },
                },
              ],
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { name: 'Name' } })).toEqual({
          name: 'Name',
          grade: 'A',
        });
      });
      it('should populate defaults for nested dependencies', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: {
              type: 'object',
              properties: {
                name: {
                  type: 'string',
                },
              },
              dependencies: {
                name: {
                  oneOf: [
                    {
                      properties: {
                        name: {
                          type: 'string',
                        },
                        grade: {
                          type: 'string',
                          default: 'A',
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: { foo: { name: 'Name' } } }),
        ).toEqual({
          foo: {
            name: 'Name',
            grade: 'A',
          },
        });
      });
      it('should populate defaults for nested dependencies in arrays', () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: {
            properties: {
              foo: {
                type: 'object',
                properties: {
                  name: {
                    type: 'string',
                  },
                },
                dependencies: {
                  name: {
                    oneOf: [
                      {
                        properties: {
                          name: {
                            type: 'string',
                          },
                          grade: {
                            type: 'string',
                            default: 'A',
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: [{ foo: { name: 'Name' } }] }),
        ).toEqual([
          {
            foo: {
              name: 'Name',
              grade: 'A',
            },
          },
        ]);
      });
      it('should populate defaults for nested dependencies in arrays that sit below another object', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            outer: {
              type: 'object',
              properties: {
                rows: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: {
                        type: 'string',
                      },
                    },
                    dependencies: {
                      name: {
                        oneOf: [
                          {
                            properties: {
                              name: {
                                type: 'string',
                              },
                              grade: {
                                type: 'string',
                                default: 'A',
                              },
                            },
                          },
                        ],
                      },
                    },
                  },
                },
              },
            },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { outer: { rows: [{ name: 'Name' }] } } },
          ),
        ).toEqual({
          outer: {
            rows: [
              {
                name: 'Name',
                grade: 'A',
              },
            ],
          },
        });
      });
      it("applies a dependency's oneOf option that declares the property in an allOf entry", () => {
        testValidator.setReturnValues({ isValid: asRealValidator });
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: { type: 'string', enum: ['a', 'b'] } },
          dependencies: {
            k: {
              oneOf: [
                {
                  allOf: [{ properties: { k: { enum: ['a'] } } }],
                  properties: { ka: { type: 'string', default: 'A' } },
                },
                {
                  allOf: [{ properties: { k: { enum: ['b'] } } }],
                  properties: { kb: { type: 'string', default: 'B' } },
                },
              ],
            },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: { k: 'b' } }),
        ).toEqual({ k: 'b', kb: 'B' });
      });
      it('should populate defaults for nested dependencies in arrays when matching enum values in oneOf', () => {
        // The mock validator cannot evaluate a dependency's `oneOf`, so it answers each check as the real ones do
        testValidator.setReturnValues({ isValid: asRealValidator });
        const schema: RJSFSchema = {
          type: 'array',
          items: {
            properties: {
              foo: {
                type: 'object',
                properties: {
                  name: {
                    type: 'string',
                  },
                },
                dependencies: {
                  name: {
                    oneOf: [
                      {
                        properties: {
                          name: {
                            enum: ['first'],
                          },
                          grade: {
                            type: 'string',
                            default: 'A',
                          },
                        },
                      },
                      {
                        properties: {
                          name: {
                            enum: ['second'],
                          },
                          grade: {
                            type: 'string',
                            default: 'B',
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: [{ foo: { name: 'first' } }, { foo: { name: 'second' } }, { foo: { name: 'third' } }] },
          ),
        ).toEqual([
          {
            foo: {
              name: 'first',
              grade: 'A',
            },
          },
          {
            foo: {
              name: 'second',
              grade: 'B',
            },
          },
          {
            foo: {
              name: 'third',
            },
          },
        ]);
        expect(consoleWarnSpy).toHaveBeenCalledWith(
          `ignoring oneOf in dependencies of "name" because there isn't exactly one subschema that is valid`,
        );
      });
      it('should populate defaults for nested oneOf + dependencies', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: {
              oneOf: [
                {
                  type: 'object',
                  properties: {
                    name: {
                      type: 'string',
                    },
                  },
                },
              ],
              dependencies: {
                name: {
                  oneOf: [
                    {
                      properties: {
                        name: {
                          type: 'string',
                        },
                        grade: {
                          type: 'string',
                          default: 'A',
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: { foo: { name: 'Name' } } }),
        ).toEqual({
          foo: {
            name: 'Name',
            grade: 'A',
          },
        });
      });
      it('should populate defaults for properties to ensure the dependencies conditions are resolved based on it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['authentication'],
          properties: {
            authentication: {
              title: 'Authentication',
              type: 'object',
              properties: {
                credentialType: {
                  title: 'Credential type',
                  type: 'string',
                  default: 'username',
                  oneOf: [
                    {
                      const: 'username',
                      title: 'Username and password',
                    },
                    {
                      const: 'secret',
                      title: 'SSO',
                    },
                  ],
                },
              },
              dependencies: {
                credentialType: {
                  allOf: [
                    {
                      if: {
                        properties: {
                          credentialType: {
                            const: 'username',
                          },
                        },
                      },
                      then: {
                        properties: {
                          usernameAndPassword: {
                            type: 'object',
                            properties: {
                              username: {
                                type: 'string',
                                title: 'Username',
                              },
                              password: {
                                type: 'string',
                                title: 'Password',
                              },
                            },
                            required: ['username', 'password'],
                          },
                        },
                        required: ['usernameAndPassword'],
                      },
                    },
                    {
                      if: {
                        properties: {
                          credentialType: {
                            const: 'secret',
                          },
                        },
                      },
                      then: {
                        properties: {
                          sso: {
                            type: 'string',
                            title: 'SSO',
                          },
                        },
                        required: ['sso'],
                      },
                    },
                  ],
                },
              },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({
          authentication: {
            credentialType: 'username',
            usernameAndPassword: {},
          },
        });
      });
      it('should populate defaults for nested dependencies when formData passed to computeDefaults is undefined', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            can_1: {
              type: 'object',
              properties: {
                phy: {
                  title: 'Physical',
                  description: 'XYZ',
                  type: 'object',
                  properties: {
                    bit_rate_cfg_mode: {
                      title: 'Sub title',
                      description: 'XYZ',
                      type: 'integer',
                      default: 0,
                    },
                  },
                  dependencies: {
                    bit_rate_cfg_mode: {
                      oneOf: [
                        {
                          properties: {
                            bit_rate_cfg_mode: {
                              enum: [0],
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({
          can_1: {
            phy: {
              bit_rate_cfg_mode: 0,
            },
          },
        });
      });
      it('should not crash for defaults for nested dependencies when formData passed to computeDefaults is null', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            can_1: {
              type: 'object',
              properties: {
                phy: {
                  title: 'Physical',
                  description: 'XYZ',
                  type: 'object',
                  properties: {
                    bit_rate_cfg_mode: {
                      title: 'Sub title',
                      description: 'XYZ',
                      type: 'integer',
                      default: 0,
                    },
                  },
                  dependencies: {
                    bit_rate_cfg_mode: {
                      oneOf: [
                        {
                          properties: {
                            bit_rate_cfg_mode: {
                              enum: [0],
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: { can_1: { phy: null } } }),
        ).toEqual({
          can_1: {
            phy: null,
          },
        });
      });
    });
    describe('with schema keys not defined in the formData', () => {
      it('shouldn`t add in undefined keys to formData', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
            bar: { type: 'string' },
          },
        };
        const formData = {
          foo: 'foo',
          baz: 'baz',
        };
        const result = {
          foo: 'foo',
          baz: 'baz',
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(result);
      });
    });
    describe('object with defaults and undefined in formData, testing mergeDefaultsIntoFormData', () => {
      let schema: RJSFSchema;
      let defaultedFormData: unknown;
      beforeAll(() => {
        schema = {
          type: 'object',
          properties: {
            field: {
              type: 'string',
              default: 'foo',
            },
          },
          required: ['field'],
        };
        defaultedFormData = { field: 'foo' };
      });
      it('returns field value of default when formData is empty', () => {
        const formData = {};
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(defaultedFormData);
      });
      it('returns field value of undefined when formData has undefined for field', () => {
        const formData = { field: undefined };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(formData);
      });
      it('returns field value of default when formData has undefined for field and `useDefaultIfFormDataUndefined`', () => {
        const formData = { field: undefined };
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: {
                mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined',
              },
            },
            { schema, formData },
          ),
        ).toEqual(defaultedFormData);
      });
    });
    it('should return undefined defaults for a required array property with minItems', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          requiredArray: {
            type: 'array',
            items: { type: 'string' },
            minItems: 2,
          },
        },
      };
      expect(
        getDefaultFormState(
          { validator: testValidator },
          { schema, rootSchema: schema, includeUndefinedValues: false },
        ),
      ).toEqual({
        requiredArray: [undefined, undefined],
      });
    });
    it('should not combine defaults with raw form data for a required array property with minItems', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          requiredArray: {
            type: 'array',
            items: { type: 'string' },
            minItems: 2,
          },
        },
      };
      expect(
        getDefaultFormState(
          { validator: testValidator },
          { schema, formData: { requiredArray: ['raw0'] }, rootSchema: schema, includeUndefinedValues: false },
        ),
      ).toEqual({
        requiredArray: ['raw0'],
      });
    });
    it('should combine ALL defaults with raw form data for a array property with minItems', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          requiredArray: {
            type: 'array',
            items: { type: 'string' },
            minItems: 2,
          },
        },
      };
      expect(
        getDefaultFormState(
          {
            validator: testValidator,
            defaultFormStateBehavior: {
              arrayMinItems: { mergeExtraDefaults: true },
            },
          },
          { schema, formData: { requiredArray: ['raw0'] }, rootSchema: schema, includeUndefinedValues: false },
        ),
      ).toEqual({
        requiredArray: ['raw0', undefined],
      });
    });
    it('should return given defaults for a required array property with minItems', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          requiredArray: {
            type: 'array',
            items: { type: 'string', default: 'default0' },
            minItems: 2,
          },
        },
        required: ['requiredArray'],
      };
      expect(
        getDefaultFormState(
          {
            validator: testValidator,
            defaultFormStateBehavior: {
              arrayMinItems: { populate: 'requiredOnly' },
            },
          },
          { schema, rootSchema: schema, includeUndefinedValues: false },
        ),
      ).toEqual({ requiredArray: ['default0', 'default0'] });
    });
    it('should not combine defaults with raw form data for a required array property with minItems', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          requiredArray: {
            type: 'array',
            items: { type: 'string', default: 'default0' },
            minItems: 2,
          },
        },
        required: ['requiredArray'],
      };
      expect(
        getDefaultFormState(
          {
            validator: testValidator,
            defaultFormStateBehavior: {
              arrayMinItems: { populate: 'requiredOnly' },
            },
          },
          { schema, formData: { requiredArray: ['raw0'] }, rootSchema: schema, includeUndefinedValues: false },
        ),
      ).toEqual({ requiredArray: ['raw0'] });
    });
    it('should combine ALL defaults with raw form data for a required array property with minItems', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          requiredArray: {
            type: 'array',
            items: { type: 'string', default: 'default0' },
            minItems: 2,
          },
        },
        required: ['requiredArray'],
      };
      expect(
        getDefaultFormState(
          {
            validator: testValidator,
            defaultFormStateBehavior: {
              arrayMinItems: { populate: 'requiredOnly', mergeExtraDefaults: true },
            },
          },
          { schema, formData: { requiredArray: ['raw0'] }, rootSchema: schema, includeUndefinedValues: false },
        ),
      ).toEqual({ requiredArray: ['raw0', 'default0'] });
    });
    it('should not populate defaults for array items when computeSkipPopulate returns true', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          stringArray: {
            type: 'array',
            items: { type: 'string' },
            minItems: 1,
          },
          numberArray: {
            type: 'array',
            items: { type: 'number' },
            minItems: 1,
          },
        },
        required: ['stringArray', 'numberArray'],
      };
      expect(
        getDefaultFormState(
          {
            validator: testValidator,
            defaultFormStateBehavior: {
              arrayMinItems: {
                computeSkipPopulate: (_, schema) =>
                  !Array.isArray(schema?.items) &&
                  typeof schema?.items !== 'boolean' &&
                  schema?.items?.type === 'number',
              },
            },
          },
          { schema, formData: {}, rootSchema: schema, includeUndefinedValues: false },
        ),
      ).toEqual({ stringArray: [undefined], numberArray: [] });
    });
    it('handles a `null` default value', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          empty: {
            type: 'null',
            default: null,
          },
        },
      };
      expect(getDefaultFormState({ validator: testValidator }, { schema, formData: {}, rootSchema: schema })).toEqual({
        empty: null,
      });
    });

    describe.each(['skipDefaults', 'populateRequiredDefaults'] as const)(
      'the null of a missing null value under emptyObjectFields: %s',
      (emptyObjectFields) => {
        const defaultsOf = (schema: RJSFSchema, formData?: unknown) =>
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
            { schema, formData, rootSchema: schema },
          );

        it('is filled in for an optional property, through a `$ref` and inside an optional object', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              n: { type: 'null' },
              viaRef: { $ref: '#/$defs/alias' },
              o: { type: 'object', properties: { n: { $ref: '#/$defs/none' }, s: { type: 'string', default: 'x' } } },
            },
            $defs: { alias: { $ref: '#/$defs/none' }, none: { type: 'null' } },
          };
          expect(defaultsOf(schema)).toEqual({ n: null, viaRef: null, o: { n: null } });
        });

        it('is filled in again when the same schema is read a second time in the same context', () => {
          const context = { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } };
          const schema: RJSFSchema = { type: 'object', properties: { n: { type: 'null' } } };
          expect(getDefaultFormState(context, { schema, rootSchema: schema })).toEqual({ n: null });
          expect(getDefaultFormState(context, { schema, rootSchema: schema })).toEqual({ n: null });
        });

        it.each<[string, RJSFSchema, unknown?]>([
          ['allOf', { type: 'object', allOf: [{ properties: { n: { type: 'null' } }, required: ['n'] }] }],
          [
            'if/then',
            {
              type: 'object',
              properties: { k: { type: 'string' } },
              if: { properties: { k: { const: 'x' } } },
              then: { properties: { n: { type: 'null' } } },
            },
          ],
          [
            'dependencies',
            {
              type: 'object',
              properties: { k: { type: 'string' } },
              dependencies: { k: { properties: { n: { type: 'null' } } } },
            },
            { a: { k: 'x' } },
          ],
        ])('is filled in inside an optional object for a property its %s brings in', (_, objectSchema, formData) => {
          const schema: RJSFSchema = { type: 'object', properties: { a: objectSchema } };
          expect(defaultsOf(schema, formData)).toEqual({ a: expect.objectContaining({ n: null }) });
        });

        it('is filled in for a property that is null only through its own allOf or if/then/else', () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['wrapped', 'plain', 'conditional'],
            properties: {
              wrapped: { description: 'x', allOf: [{ $ref: '#/$defs/none' }] },
              plain: { allOf: [{ type: 'null' }] },
              conditional: { if: { minLength: 1 }, then: { type: 'null' }, else: { type: 'null' } },
            },
            $defs: { none: { type: 'null' } },
          };
          expect(defaultsOf(schema)).toEqual({ wrapped: null, plain: null, conditional: null });
        });

        it("is filled in for an own property the object's allOf makes null", () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              a: {
                type: 'object',
                properties: { n: { title: 'N' } },
                allOf: [{ properties: { n: { type: 'null' } }, required: ['n'] }],
              },
            },
          };
          expect(defaultsOf(schema)).toEqual({ a: { n: null } });
        });

        it("is filled in as an own key for a property named __proto__ the object's allOf makes null", () => {
          const schema: RJSFSchema = JSON.parse(
            '{"type":"object","properties":{"a":{"type":"object","properties":{"__proto__":{"title":"P"}},"allOf":[{"properties":{"__proto__":{"type":"null"}},"required":["__proto__"]}]}}}',
          );
          const result = defaultsOf(schema);
          const a = isObject(result) ? result.a : undefined;
          expect(Object.getPrototypeOf(a)).toBe(Object.prototype);
          expect(Object.getOwnPropertyDescriptor(a, '__proto__')).toMatchObject({ value: null, enumerable: true });
        });

        it('is filled in for an array item and an additional property the data holds', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              arr: {
                type: 'array',
                items: { type: 'object', properties: { n: { type: 'null' }, s: { type: 'string' } }, required: ['n'] },
              },
              extra: { type: 'object', additionalProperties: { type: 'object', properties: { n: { type: 'null' } } } },
            },
          };
          expect(defaultsOf(schema, { arr: [{ s: 'x' }], extra: { k: {} } })).toEqual({
            arr: [{ s: 'x', n: null }],
            extra: { k: { n: null } },
          });
        });

        it('is filled in for a null schema with a `default: null`, directly and through a `$ref`', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              d: { type: 'null', default: null },
              o: { type: 'object', properties: { d: { type: 'null', default: null } } },
              r: { $ref: '#/$defs/nullDefault' },
            },
            $defs: { nullDefault: { type: 'null', default: null } },
          };
          expect(defaultsOf(schema)).toEqual({ d: null, o: { d: null }, r: null });
        });

        it('is not added for an optional object the optional data controls render without its fields', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { o: { type: 'object', properties: { n: { type: 'null' }, s: { type: 'string' } } } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
              {
                schema,
                rootSchema: schema,
                uiSchema: { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] } },
              },
            ),
          ).toEqual({});
        });

        it('is not looked for in an allOf that brings in no property', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'object', allOf: [{ minProperties: 0 }] } },
          };
          expect(defaultsOf(schema)).toEqual({});
        });

        it('is filled in for a property an allOf of the root brings in', () => {
          const schema: RJSFSchema = { type: 'object', allOf: [{ properties: { n: { type: 'null' } } }] };
          expect(defaultsOf(schema)).toEqual({ n: null });
        });

        it('is filled in alone among the properties an allOf brings in', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              a: {
                type: 'object',
                allOf: [{ properties: { s: { type: 'string', default: 'x' }, n: { type: 'null' } } }],
              },
            },
          };
          expect(defaultsOf(schema)).toEqual({ a: { n: null } });
        });

        it('is filled in for a property an allOf brings into an item of a tuple', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              pair: {
                type: 'array',
                items: [{ type: 'object', allOf: [{ properties: { n: { type: 'null' } } }] }],
              },
            },
          };
          expect(defaultsOf(schema, { pair: [{}] })).toEqual({ pair: [{ n: null }] });
        });

        it('is looked for, and not found, in an allOf that brings in no property of a schema that allows null', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              a: { type: 'object', allOf: [{ minProperties: 0 }] },
              s: { type: ['string', 'null'] },
              t: { type: ['string', 'number'] },
            },
          };
          expect(defaultsOf(schema)).toEqual({});
        });

        it('is not added for a `default: null` of another type', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              s: { type: 'string', default: null },
              viaRef: { $ref: '#/$defs/text', default: null },
              o: { type: 'object', properties: { s: { type: 'string', default: 'x' } } },
            },
            $defs: { text: { $ref: '#/$defs/string' }, string: { type: 'string' } },
          };
          expect(defaultsOf(schema)).toEqual({});
        });
      },
    );

    describe.each(['populateAllDefaults', 'populateRequiredDefaults', 'skipEmptyDefaults', 'skipDefaults'] as const)(
      'an optional object the optional data controls render collapsed, under emptyObjectFields: %s',
      (emptyObjectFields) => {
        const collapsedDefaultsOf = (schema: RJSFSchema) =>
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
            {
              schema,
              rootSchema: schema,
              uiSchema: { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] } },
            },
          );

        it('is left out with the null schema it holds when its oneOf options name no type', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              opt: {
                type: 'object',
                properties: { s: { type: 'string' }, n: { type: 'null' } },
                oneOf: [{ required: ['s'] }, { required: ['n'] }],
              },
            },
          };
          expect(collapsedDefaultsOf(schema)).toEqual({});
        });

        it('is left out with the null schema it holds, as it would be without one', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              opt: { type: 'object', required: ['s'], properties: { s: { type: 'string' }, n: { type: 'null' } } },
            },
          };
          expect(collapsedDefaultsOf(schema)).toEqual({});
        });

        it('fills in no null in an optional object inside it', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              opt: {
                type: 'object',
                properties: { inner: { type: 'object', properties: { n: { type: 'null' } } } },
              },
            },
          };
          expect(collapsedDefaultsOf(schema)).toEqual({});
        });

        it.each<[string, (opt: RJSFSchema) => RJSFSchema]>([
          ['an allOf', (opt) => ({ type: 'object', allOf: [{ properties: { opt } }] })],
          [
            'an if/then',
            (opt) => ({ type: 'object', if: { properties: { s: { const: 'x' } } }, then: { properties: { opt } } }),
          ],
        ])('is left out where %s of an object below the root brings it in, as where the object names it', (_, of) => {
          const opt: RJSFSchema = { type: 'object', properties: { n: { type: 'null' } } };
          const withOpt = (o: RJSFSchema): RJSFSchema => ({
            type: 'object',
            required: ['o'],
            properties: { o: { ...o, properties: { s: { type: 'string' }, ...o.properties } } },
          });
          const defaultsOf = (schema: RJSFSchema) =>
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
              {
                schema,
                rootSchema: schema,
                formData: { o: { s: 'x' } },
                uiSchema: { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] } },
              },
            );
          const broughtIn = defaultsOf(withOpt(of(opt)));
          expect(broughtIn).toEqual({ o: { s: 'x' } });
          expect(broughtIn).toEqual(defaultsOf(withOpt({ type: 'object', properties: { opt } })));
        });

        it('fills in the null of one the data holds as an empty object, which the controls show as added', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { opt: { type: 'object', properties: { n: { type: 'null' } } } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
              {
                schema,
                rootSchema: schema,
                formData: { opt: {} },
                uiSchema: { 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] } },
              },
            ),
          ).toEqual({ opt: { n: null } });
        });

        it('fills in the null of one its own defaults add, which renders its fields', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              opt: { type: 'object', properties: { s: { type: 'string', default: 'x' }, n: { type: 'null' } } },
            },
          };
          // The settings that add an optional object holding a default
          const isAdded = emptyObjectFields === 'populateAllDefaults' || emptyObjectFields === 'skipEmptyDefaults';
          expect(collapsedDefaultsOf(schema)).toEqual(isAdded ? { opt: { s: 'x', n: null } } : {});
        });

        it('still fills in the null of a required one, which renders its fields', () => {
          const schema: RJSFSchema = {
            type: 'object',
            required: ['req'],
            properties: { req: { type: 'object', properties: { n: { type: 'null' } } } },
          };
          expect(collapsedDefaultsOf(schema)).toEqual({ req: { n: null } });
        });

        it('fills in the null of a ui:required one, which renders its fields, as without the controls', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { opt: { type: 'object', properties: { n: { type: 'null' } } } },
          };
          const defaultsWith = (uiSchema: UiSchema) =>
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
              { schema, rootSchema: schema, uiSchema },
            );
          const uiRequired: UiSchema = { opt: { 'ui:required': true } };
          expect(
            defaultsWith({ ...uiRequired, 'ui:globalOptions': { enableOptionalDataFieldForType: ['object'] } }),
          ).toEqual(defaultsWith(uiRequired));
        });

        it('is left out when the `ui:definitions` entry of the definition it references asks for the controls', () => {
          const schema: RJSFSchema = {
            type: 'object',
            definitions: { Opt: { type: 'object', properties: { n: { type: 'null' } } } },
            properties: { opt: { $ref: '#/definitions/Opt' } },
          };
          expect(
            getDefaultFormState(
              { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
              {
                schema,
                rootSchema: schema,
                uiSchema: {
                  'ui:definitions': {
                    '#/definitions/Opt': { 'ui:options': { enableOptionalDataFieldForType: ['object'] } },
                  },
                },
              },
            ),
          ).toEqual({});
        });
      },
    );

    describe('an optional object an allOf of an object below the root brings in', () => {
      const opt: RJSFSchema = { type: 'object', properties: { n: { type: 'null' } } };

      it('is left out when its own uiSchema entry asks for the optional data controls', () => {
        // A property schema of `true` beside it, which names no field of its own
        const schema: RJSFSchema = {
          type: 'object',
          required: ['o'],
          properties: { o: { type: 'object', allOf: [{ properties: { opt, any: true } }] } },
        };
        const formData: GenericObjectType = { o: {} };
        const uiSchema: UiSchema<GenericObjectType> = {
          o: { opt: { 'ui:options': { enableOptionalDataFieldForType: ['object'] } } },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData, uiSchema }),
        ).toEqual({ o: {} });
      });

      it('is left out as an additional property when the entry its additional properties share asks for the controls', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['o'],
          properties: { o: { type: 'object', allOf: [{ additionalProperties: opt }] } },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema,
              rootSchema: schema,
              formData: { o: { k: undefined } },
              uiSchema: {
                o: { additionalProperties: { 'ui:options': { enableOptionalDataFieldForType: ['object'] } } },
              },
            },
          ),
        ).toEqual({ o: { k: undefined } });
      });
    });

    describe('a null the user left in the data', () => {
      const nullableItems: RJSFSchema = { type: 'array', items: { type: ['string', 'null'], default: 'd' } };
      it.each<[string, RJSFSchema, unknown, unknown]>([
        ['an item of a type list', nullableItems, [null], [null]],
        [
          'an item offering anyOf options',
          { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'null' }], default: 'd' } },
          [null],
          [null],
        ],
        [
          'an array inside an object',
          { type: 'object', properties: { a: nullableItems } },
          { a: [null, 'x'] },
          { a: [null, 'x'] },
        ],
        ['a tuple entry', { type: 'array', items: [{ type: ['string', 'null'], default: 'd' }] }, [null], [null]],
      ])('is kept for %s', (_name, schema, formData, expected) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData })).toEqual(expected);
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData, initialDefaultsGenerated: true }),
        ).toEqual(expected);
      });
      it.each<NonNullable<DefaultFormStateBehavior['emptyObjectFields']>>([
        'populateAllDefaults',
        'populateRequiredDefaults',
        'skipEmptyDefaults',
        'skipDefaults',
      ])('is kept for the keys of an object under emptyObjectFields %s', (emptyObjectFields) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            a: { type: ['string', 'null'], default: 'd' },
            o: { type: ['object', 'null'], properties: { x: { type: 'string', default: 'd' } } },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { emptyObjectFields } },
            { schema, formData: { a: null, o: null } },
          ),
        ).toEqual({ a: null, o: null });
      });
      it('takes the default under useDefaultIfFormDataUndefined', () => {
        expect(
          getDefaultFormState(
            {
              validator: testValidator,
              defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' },
            },
            { schema: nullableItems, formData: [null] },
          ),
        ).toEqual(['d']);
      });
      it('takes the default as the whole form data', () => {
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema: { type: ['string', 'null'], default: 'd' }, formData: null },
          ),
        ).toBe('d');
      });
    });

    describe('where a null fill can come from', () => {
      it('is filled in from a definition a typeless allOf reaches through a $ref', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { n: { allOf: [{ $ref: '#/definitions/Nothing' }] } },
          definitions: { Nothing: { type: 'null' } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({ n: null });
      });

      it("fills in nothing from an object's allOf that declares no properties, whatever else the root holds", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { n: { type: 'null' }, o: { type: 'object', allOf: [{ $ref: '#/definitions/Described' }] } },
          definitions: { Described: { description: 'An object' } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({ n: null });
      });
    });

    describe('the null of a null value the data holds as `undefined`', () => {
      it('is filled in, as for a missing one', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['n'],
          properties: {
            n: { type: 'null' },
            s: { type: 'string' },
            a: { type: 'object', properties: { n: { type: 'null' } } },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, formData: { n: undefined, s: 'a', a: { n: undefined } } },
          ),
        ).toEqual({ n: null, s: 'a', a: { n: null } });
      });

      it('is filled in for an object schema with an object `default` and no `type`, leaving the data as it was', () => {
        const schema: RJSFSchema = {
          properties: {
            n: { type: 'null' },
            s: { type: 'string' },
            a: { type: 'object', properties: { n: { type: 'null' } } },
            arr: { type: 'array', items: { type: 'object', properties: { n: { type: 'null' } } } },
          },
          default: {},
        };
        const formData = { n: undefined, s: 'a', a: { n: undefined }, arr: [{ n: undefined }] };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData })).toEqual({
          n: null,
          s: 'a',
          a: { n: null },
          arr: [{ n: null }],
        });
        expect(formData).toEqual({ n: undefined, s: 'a', a: { n: undefined }, arr: [{ n: undefined }] });
      });

      it.each<[string, RJSFSchema]>([
        ['an additional property', { type: 'object', additionalProperties: { type: 'null' } }],
        ['a property an allOf brings in', { type: 'object', allOf: [{ properties: { n: { type: 'null' } } }] }],
      ])('is filled in for %s of an object below the root, as for one of the root', (_, nested) => {
        const schema: RJSFSchema = { type: 'object', properties: { o: nested } };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, formData: { o: { n: undefined } } },
          ),
        ).toEqual({ o: { n: null } });
      });

      it('is not filled in for a value of another type', () => {
        const schema: RJSFSchema = { type: 'object', properties: { s: { type: 'string', default: null } } };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: { s: undefined } }),
        ).toEqual({ s: undefined });
      });

      // The data's `undefined` wins over every default of the object, as it does for an object that holds no null schema
      const holder: RJSFSchema = {
        type: 'object',
        properties: { n: { type: 'null' }, s: { type: 'string', default: 'x' } },
      };
      it.each<[string, RJSFSchema, GenericObjectType, boolean]>([
        ['a property', { type: 'object', properties: { p: holder } }, { p: undefined }, false],
        [
          'a property an allOf brings in',
          { type: 'object', properties: { o: { type: 'object', allOf: [{ properties: { p: holder } }] } } },
          { o: { p: undefined } },
          false,
        ],
        [
          'an additional property',
          { type: 'object', properties: { o: { type: 'object', additionalProperties: holder } } },
          { o: { p: undefined } },
          false,
        ],
        [
          'an additional property, once the defaults are generated',
          { type: 'object', properties: { o: { type: 'object', additionalProperties: holder } } },
          { o: { p: undefined } },
          true,
        ],
        [
          'an anyOf/oneOf property',
          { type: 'object', properties: { p: { oneOf: [holder, { type: 'string' }] } } },
          { p: undefined },
          false,
        ],
      ])(
        'is not filled in for an object holding a null field that is %s the data holds as undefined',
        (_, schema, formData, initialDefaultsGenerated) => {
          expect(
            getDefaultFormState(
              { validator: testValidator },
              { schema, rootSchema: schema, formData, initialDefaultsGenerated },
            ),
          ).toEqual(formData);
        },
      );
    });

    describe('the null of an additional property of an object below the root, once the defaults are generated', () => {
      const defaultsOf = (additionalProperties: RJSFSchema, formData: GenericObjectType) => {
        const schema: RJSFSchema = { type: 'object', properties: { o: { type: 'object', additionalProperties } } };
        return getDefaultFormState(
          { validator: testValidator },
          { schema, rootSchema: schema, formData, initialDefaultsGenerated: true },
        );
      };

      it('is filled in for a value the data holds as undefined', () => {
        expect(defaultsOf({ type: 'null' }, { o: { k: undefined } })).toEqual({ o: { k: null } });
      });

      it('is filled in beside the properties the object names, which are left to their own defaults', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            o: { type: 'object', properties: { s: { type: 'string' } }, additionalProperties: { type: 'null' } },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, formData: { o: { s: 'a', k: undefined } }, initialDefaultsGenerated: true },
          ),
        ).toEqual({ o: { s: 'a', k: null } });
      });

      it('is filled in by getObjectDefaults() for an object it is handed alone', () => {
        const schema: RJSFSchema = { type: 'object', additionalProperties: { type: 'null' } };
        expect(
          getObjectDefaults({ validator: testValidator }, schema, {
            rootSchema: schema,
            rawFormData: { k: undefined },
            initialDefaultsGenerated: true,
          }),
        ).toEqual({ k: null });
      });

      it('is filled in alone in an object the data holds, which takes no other default', () => {
        const additionalProperties: RJSFSchema = {
          type: 'object',
          properties: { n: { type: 'null' }, s: { type: 'string', default: 'x' } },
        };
        expect(defaultsOf(additionalProperties, { o: { k: {} } })).toEqual({ o: { k: { n: null } } });
      });

      it('leaves an additional property that holds no null fill as the data holds it', () => {
        expect(defaultsOf({ type: 'object', properties: { s: { default: 'x' } } }, { o: { k: {} } })).toEqual({
          o: { k: {} },
        });
      });

      it('leaves a value of a nullable type, whose field renders the type beside null, as it is held', () => {
        expect(defaultsOf({ type: ['string', 'null'] }, { o: { k: undefined } })).toEqual({ o: { k: undefined } });
      });
    });

    describe('the null of an anyOf/oneOf option', () => {
      const defaultsOf = (option: RJSFSchema) => {
        const schema: RJSFSchema = { type: 'object', properties: { p: { oneOf: [option, { type: 'string' }] } } };
        return getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema });
      };

      it('is left out for an option of `type: "null"`, which renders no field', () => {
        expect(defaultsOf({ type: 'null' })).toEqual({});
      });

      it.each<[string, RJSFSchema]>([
        ["`type: ['null']`", { type: ['null'] }],
        ['`const: null`', { const: null }],
      ])('is filled in for an option of %s, which renders a field', (_, option) => {
        expect(defaultsOf(option)).toEqual({ p: null });
      });

      it('is left out for an option that is `type: "null"` once its allOf is merged', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { oneOf: [{ allOf: [{ type: 'null' }] }, { type: 'string' }] } },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
            { schema, rootSchema: schema },
          ),
        ).toEqual({});
      });

      describe('of a required field (#5944)', () => {
        const text: RJSFSchema = { title: 'Text', type: 'string' };
        const none: RJSFSchema = { title: 'None', type: 'null' };
        const nullable: RJSFSchema = { oneOf: [none, text] };
        const requiring = (p: RJSFSchema, others: RJSFSchema['properties'] = {}): RJSFSchema => ({
          type: 'object',
          required: ['p'],
          properties: { p, ...others },
        });
        const fill = (schema: RJSFSchema, formData?: unknown, behavior?: DefaultFormStateBehavior) =>
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: behavior },
            { schema, rootSchema: schema, formData },
          );

        it.each(['populateAllDefaults', 'populateRequiredDefaults', 'skipEmptyDefaults', 'skipDefaults'] as const)(
          'is filled in under emptyObjectFields %s',
          (emptyObjectFields) => {
            expect(fill(requiring(nullable), undefined, { emptyObjectFields })).toEqual({ p: null });
          },
        );

        it.each<[string, RJSFSchema]>([
          ['a string', { ...nullable, type: 'string' }],
          ['a string an allOf brings in', { ...nullable, allOf: [{ type: 'string' }] }],
        ])("is left out where the field's own type is %s", (_, p) => {
          expect(fill(requiring(p), undefined, { allOf: 'populateDefaults' })).toEqual({});
        });

        it.each<[string, RJSFSchema]>([
          ['a type list naming null', { ...nullable, type: ['string', 'null'] }],
          ['nullable: true', { ...nullable, type: 'string', nullable: true }],
          ['an allOf offering the options', { allOf: [nullable] }],
        ])('is filled in where the field has %s', (_, p) => {
          expect(fill(requiring(p))).toEqual({ p: null });
        });

        it.each<[string, RJSFSchema]>([
          ['enum: [null]', { title: 'None', enum: [null] }],
          ['a $ref to one', { $ref: '#/definitions/none' }],
          ['an allOf holding one', { title: 'None', allOf: [{ enum: [null] }] }],
        ])('is filled in for an option of %s, and adds no optional object', (_, option) => {
          const definitions = { none: { title: 'None', enum: [null] } };
          const p: RJSFSchema = { oneOf: [option, text] };
          expect(fill({ ...requiring(p), definitions }, undefined, { allOf: 'populateDefaults' })).toEqual({ p: null });
          expect(
            fill({ type: 'object', definitions, properties: { o: requiring(p) } }, undefined, {
              allOf: 'populateDefaults',
            }),
          ).toEqual({});
          expect(fill({ type: 'object', definitions, properties: { p } })).toEqual({});
        });

        it('is left out once the field shows another option that holds nothing yet', () => {
          const schema = requiring(nullable);
          const shows = (index: number) =>
            getDefaultFormState(
              { validator: testValidator },
              {
                schema,
                rootSchema: schema,
                formData: {},
                fieldState: { selectedOption: () => index, isExpanded: () => false },
              },
            );
          expect(shows(1)).toEqual({});
          expect(shows(0)).toEqual({ p: null });
        });

        it('keeps a value the data holds', () => {
          expect(fill(requiring(nullable), { p: 'a' })).toEqual({ p: 'a' });
        });

        it('adds no optional object for it', () => {
          expect(fill({ type: 'object', properties: { o: requiring(nullable) } })).toEqual({});
        });

        it.each<[string, RJSFSchema, unknown]>([
          ['the data holds', { type: 'object', properties: { o: requiring(nullable) } }, { o: {} }],
          [
            'its object requires',
            { type: 'object', required: ['o'], properties: { o: requiring(nullable) } },
            undefined,
          ],
        ])('is filled in in an object %s', (_, schema, formData) => {
          expect(fill(schema, formData)).toEqual({ o: { p: null } });
        });

        it.each<[string, RJSFSchema, unknown]>([
          ["a sibling's default", { type: 'number', default: 1 }, 1],
          ["a sibling's type: null", { type: 'null' }, null],
        ])('is filled in in an optional object %s adds', (_, sibling, value) => {
          expect(fill({ type: 'object', properties: { o: requiring(nullable, { s: sibling }) } })).toEqual({
            o: { p: null, s: value },
          });
        });

        describe.each<[string, (branch: RJSFSchema) => RJSFSchema, object]>([
          ['an allOf', (branch) => ({ type: 'object', allOf: [branch] }), {}],
          [
            'a then',
            (branch) => ({
              type: 'object',
              allOf: [{ if: { properties: { k: { const: 1 } }, required: ['k'] }, then: branch }],
            }),
            { k: 1 },
          ],
        ])('that %s of a nested object brings in', (_, object, o) => {
          it('is filled in', () => {
            const schema: RJSFSchema = { type: 'object', properties: { o: object(requiring(nullable)) } };
            expect(fill(schema, { o })).toEqual({ o: { p: null, ...o } });
          });

          it('adds no optional object for it', () => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { o: object({ properties: { q: requiring(nullable) } }) },
            };
            expect(fill(schema, { o })).toEqual({ o });
          });

          it("is filled in in an optional object a sibling's type: null adds", () => {
            const schema: RJSFSchema = {
              type: 'object',
              properties: { o: object({ properties: { q: requiring(nullable, { s: { type: 'null' } }) } }) },
            };
            expect(fill(schema, { o })).toEqual({ o: { q: { p: null, s: null }, ...o } });
          });
        });

        it('is in getFilledDefault() as the defaults fill it', () => {
          const schema: RJSFSchema = {
            type: 'object',
            default: { s: 1 },
            properties: { s: { type: 'number' }, o: requiring(nullable) },
          };
          expect(fill(schema)).toEqual({ s: 1 });
          expect(getFilledDefault({ validator: testValidator }, schema, schema)).toEqual({ s: 1 });
        });

        it.each<[string, boolean, unknown]>([
          ['an optional property', false, undefined],
          ['a required property', true, { p: null }],
        ])(
          'is in the getFilledDefault() of %s inheriting an empty default as the defaults fill it',
          (_, isRequired, filled) => {
            const o = requiring(nullable);
            expect(
              fill({ type: 'object', default: { o: {} }, ...(isRequired && { required: ['o'] }), properties: { o } }),
            ).toEqual(filled === undefined ? {} : { o: filled });
            expect(
              getFilledDefault({ validator: testValidator }, o, o, {
                isRequired,
                isProperty: true,
                inheritedDefault: {},
              }),
            ).toEqual(filled);
          },
        );

        it.each<[string, RJSFSchema, unknown, unknown]>([
          ['a padded row', { type: 'array', minItems: 1, items: nullable }, undefined, [undefined]],
          [
            'a padded row nesting the options',
            { type: 'array', minItems: 1, items: { oneOf: [nullable] } },
            undefined,
            [undefined],
          ],
          ['a tuple position', { type: 'array', items: [nullable] }, undefined, [undefined]],
          ['a row the data holds', { type: 'array', items: nullable }, [undefined, 'a'], [undefined, 'a']],
        ])('is left out of %s of a required array, which requires no item', (_, p, data, expected) => {
          expect(fill(requiring(p), data && { p: data })).toStrictEqual({ p: expected });
        });

        it('adds no extra key for it that an empty default names', () => {
          const additionalProperties = requiring(nullable, { s: { type: 'number' } });
          expect(fill({ type: 'object', default: { x: {} }, additionalProperties })).toEqual({});
          expect(fill({ type: 'object', default: { x: { s: 1 } }, additionalProperties })).toEqual({
            x: { p: null, s: 1 },
          });
          expect(
            getDefaultFormState(
              { validator: testValidator },
              {
                schema: { type: 'object', default: { x: {} }, additionalProperties },
                includeUndefinedValues: true,
              },
            ),
          ).toEqual({ x: { p: null } });
        });

        it.each<[string, unknown, RJSFSchema, unknown]>([
          ['null', null, requiring(nullable), null],
          ['a number', 5, requiring(nullable), 5],
          ['an array', [{}], requiring(nullable), [{}]],
          ['an object', {}, requiring(nullable), { p: null }],
          ['rows', [{}], { type: 'array', items: requiring(nullable) }, [{ p: null }]],
        ])(
          'leaves an extra key holding %s what a later fill can fill of it',
          (_, x, additionalProperties, expected) => {
            const schema: RJSFSchema = { type: 'object', properties: { o: { type: 'object', additionalProperties } } };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema, rootSchema: schema, formData: { o: { x } }, initialDefaultsGenerated: true },
              ),
            ).toEqual({ o: { x: expected } });
          },
        );

        it('ends a list whose required next is null', () => {
          const schema: RJSFSchema = {
            definitions: {
              node: {
                type: 'object',
                required: ['next'],
                properties: { next: { oneOf: [none, { $ref: '#/definitions/node' }] } },
              },
            },
            $ref: '#/definitions/node',
          };
          expect(fill(schema)).toEqual({ next: null });
        });

        it('changes nothing when the filled data is filled again', () => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: { o: requiring(nullable, { s: { type: 'number', default: 1 } }), q: requiring(nullable) },
          };
          const filled = fill(schema);
          expect(fill(schema, filled)).toEqual(filled);
        });
      });
    });

    describe('array object reference sharing fix (issue #4756)', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          config: {
            oneOf: [
              {
                title: 'List Configuration',
                properties: {
                  items: {
                    type: 'array',
                    minItems: 2,
                    items: {
                      type: 'object',
                      properties: {
                        field: {
                          type: 'string',
                        },
                      },
                    },
                  },
                },
                required: ['items'],
              },
            ],
          },
        },
      };

      it('should create independent object instances for array items via getDefaultFormState', () => {
        const result = getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema }) as {
          config: { items: { field?: string }[] };
        };

        expect(result).toStrictEqual({ config: { items: [{}, {}] } });

        // Verify that modifying properties of one array item doesn't affect others
        expect(result.config.items).toBeDefined();
        expect(Array.isArray(result.config.items)).toBe(true);

        // Verify objects are independent instances - modifying one shouldn't affect the other
        result.config.items[0].field = 'test-value-1';
        expect(result.config.items[1].field).toBeUndefined();
        expect(result.config.items[0]).not.toBe(result.config.items[1]);
      });

      it('should create independent object instances for array items via computeDefaults', () => {
        const result = computeDefaults({ validator: testValidator }, schema, {
          rootSchema: schema,
        }) as { config: { items: { field?: string }[] } };

        expect(result).toStrictEqual({ config: { items: [{}, {}] } });

        // Verify that modifying properties of one array item doesn't affect others
        expect(result.config.items).toBeDefined();
        expect(Array.isArray(result.config.items)).toBe(true);

        // Verify objects are independent instances - modifying one shouldn't affect the other
        result.config.items[0].field = 'test-value-1';
        expect(result.config.items[1].field).toBeUndefined();
        expect(result.config.items[0]).not.toBe(result.config.items[1]);
      });

      it('should create independent object instances for array items via getArrayDefaults', () => {
        const arraySchema: RJSFSchema = {
          type: 'array',
          minItems: 3,
          items: {
            type: 'object',
            properties: {
              field: {
                type: 'string',
              },
            },
          },
        };

        const result = getArrayDefaults({ validator: testValidator }, arraySchema, {
          rootSchema: arraySchema,
        }) as GenericObjectType[];

        expect(result).toStrictEqual([{}, {}, {}]);

        // Verify that array exists and objects are independent
        expect(result).toBeDefined();
        expect(Array.isArray(result)).toBe(true);

        // Verify objects are independent instances
        result[0].field = 'test-value-1';
        result[1].field = 'test-value-2';
        expect(result[2].field).toBeUndefined();
        expect(result[0]).not.toBe(result[1]);
        expect(result[1]).not.toBe(result[2]);
        expect(result[0]).not.toBe(result[2]);
      });

      it('should ensure array items with default values are independent instances', () => {
        const arraySchemaWithDefaults: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: {
            type: 'object',
            properties: {
              field: {
                type: 'string',
                default: 'default-value',
              },
            },
          },
        };

        const result = getArrayDefaults({ validator: testValidator }, arraySchemaWithDefaults, {
          rootSchema: arraySchemaWithDefaults,
        }) as GenericObjectType[];

        expect(result).toStrictEqual([{ field: 'default-value' }, { field: 'default-value' }]);

        // Verify that array exists and objects are independent
        expect(result).toBeDefined();
        expect(Array.isArray(result)).toBe(true);

        // Verify objects are independent instances - modifying one shouldn't affect the other
        result[0].field = 'modified-value';
        expect(result[1].field).toBe('default-value');
        expect(result[0]).not.toBe(result[1]);
      });

      it('should ensure nested objects in arrays are independent instances', () => {
        const nestedObjectSchema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: {
            type: 'object',
            properties: {
              nested: {
                type: 'object',
                properties: {
                  value: {
                    type: 'string',
                    default: 'nested-default',
                  },
                },
              },
            },
          },
        };

        const result = getArrayDefaults({ validator: testValidator }, nestedObjectSchema, {
          rootSchema: nestedObjectSchema,
        }) as { nested: { value: string } }[];

        expect(result).toStrictEqual([
          { nested: { value: 'nested-default' } },
          { nested: { value: 'nested-default' } },
        ]);

        // Verify that array exists and nested objects are independent
        expect(result).toBeDefined();
        expect(Array.isArray(result)).toBe(true);

        // Verify nested objects are independent instances
        result[0].nested.value = 'modified-nested-value';
        expect(result[1].nested.value).toBe('nested-default');
        expect(result[0]).not.toBe(result[1]);
        expect(result[0].nested).not.toBe(result[1].nested);
      });
    });

    describe('ui:emptyValue in getDefaultFormState', () => {
      it('uses emptyValue as the default when there is no schema default and no formData', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        const uiSchema = {
          name: { 'ui:emptyValue': '' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ name: '' });
      });

      it('does not use emptyValue when a schema default exists', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string', default: 'hello' },
          },
        };
        const uiSchema = {
          name: { 'ui:emptyValue': '' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ name: 'hello' });
      });

      it('does not use emptyValue when formData is provided', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        const uiSchema = {
          name: { 'ui:emptyValue': '' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { name: 'world' }, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ name: 'world' });
      });

      it('applies emptyValue in nested objects', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            address: {
              type: 'object',
              properties: {
                city: { type: 'string' },
              },
            },
          },
        };
        const uiSchema = {
          address: {
            city: { 'ui:emptyValue': '' },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ address: { city: '' } });
      });

      it('behaves unchanged when no uiSchema is passed', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({});
      });
    });

    describe('ui:initialValue in getDefaultFormState', () => {
      it('uses initialValue as the default when there is no formData and no schema default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            country: { type: 'string' },
          },
        };
        const uiSchema = {
          country: { 'ui:initialValue': 'US' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ country: 'US' });
      });

      it('overrides a schema default with initialValue', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            country: { type: 'string', default: 'UK' },
          },
        };
        const uiSchema = {
          country: { 'ui:initialValue': 'US' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ country: 'US' });
      });

      it('does not override formData that was already provided', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            country: { type: 'string' },
          },
        };
        const uiSchema = {
          country: { 'ui:initialValue': 'US' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: { country: 'FR' }, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ country: 'FR' });
      });

      it('takes priority over emptyValue', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            country: { type: 'string' },
          },
        };
        const uiSchema = {
          country: { 'ui:initialValue': 'US', 'ui:emptyValue': '' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ country: 'US' });
      });

      it('applies initialValue in nested objects', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            address: {
              type: 'object',
              properties: {
                country: { type: 'string' },
                city: { type: 'string' },
              },
            },
          },
        };
        const uiSchema = {
          address: {
            country: { 'ui:initialValue': 'US' },
          },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ address: { country: 'US' } });
      });

      it('applies initialValue on reset (undefined formData)', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            name: { type: 'string' },
          },
        };
        const uiSchema = {
          name: { 'ui:initialValue': 'default name' },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ name: 'default name' });
      });
    });

    describe('ui:initialValue/ui:emptyValue in array items', () => {
      it('applies ui:initialValue to array items created to satisfy minItems', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: {
            type: 'object',
            properties: { name: { type: 'string' } },
          },
        };
        const uiSchema = {
          items: { name: { 'ui:initialValue': 'Anonymous' } },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{ name: 'Anonymous' }, { name: 'Anonymous' }]);
      });

      it('applies ui:initialValue to existing array item formData missing the field', () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: {
            type: 'object',
            properties: { name: { type: 'string' } },
          },
        };
        const uiSchema = {
          items: { name: { 'ui:initialValue': 'Anonymous' } },
        };
        const formData = [{}, { name: 'Chuck' }];
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{ name: 'Anonymous' }, { name: 'Chuck' }]);
      });

      it('applies ui:emptyValue to tuple (fixed) items', () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: [
            { type: 'object', properties: { name: { type: 'string' } } },
            { type: 'object', properties: { name: { type: 'string' } } },
          ],
        };
        const uiSchema = {
          items: { name: { 'ui:emptyValue': 'unnamed' } },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{ name: 'unnamed' }, { name: 'unnamed' }]);
      });

      it('ignores a dynamic (function) uiSchema.items rather than applying it blindly', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: { name: { type: 'string' } },
          },
        };
        const uiSchema = {
          items: () => ({ name: { 'ui:initialValue': 'Anonymous' } }),
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{}]);
      });

      it('ignores a dynamic (function) uiSchema.items for tuple (fixed) items too', () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: [{ type: 'object', properties: { name: { type: 'string' } } }],
        };
        const uiSchema = {
          items: () => ({ name: { 'ui:emptyValue': 'unnamed' } }),
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{}]);
      });

      it('applies a per-position ui:initialValue to minItems filler entries when uiSchema.items is a tuple (array)', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: { type: 'string' },
        };
        const uiSchema = {
          items: [{ 'ui:initialValue': 'first' }, { 'ui:initialValue': 'second' }],
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual(['first', 'second']);
      });

      it('applies a per-position ui:initialValue when uiSchema.items is itself a tuple (array)', () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: [
            { type: 'object', properties: { name: { type: 'string' } } },
            { type: 'object', properties: { name: { type: 'string' } } },
          ],
        };
        const uiSchema = {
          items: [{ name: { 'ui:initialValue': 'first' } }, { name: { 'ui:initialValue': 'second' } }],
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{ name: 'first' }, { name: 'second' }]);
      });

      it('applies additionalItems uiSchema, not the tuple uiSchema.items, to items beyond the tuple', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: [{ type: 'object', properties: { name: { type: 'string' } } }],
          additionalItems: { type: 'object', properties: { name: { type: 'string' } } },
        };
        const uiSchema = {
          items: { name: { 'ui:initialValue': 'tuple position' } },
          additionalItems: { name: { 'ui:initialValue': 'beyond the tuple' } },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{ name: 'tuple position' }, { name: 'beyond the tuple' }]);
      });

      it('applies additionalItems uiSchema to existing formData beyond a tuple length', () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: [{ type: 'string' }],
          additionalItems: { type: 'string' },
        };
        const uiSchema = {
          items: { 'ui:emptyValue': 'tuple' },
          additionalItems: { 'ui:emptyValue': 'extra' },
        };
        const formData = [undefined, undefined];
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual(['tuple', 'extra']);
      });

      it('applies uiSchema.prefixItems to a prefixItems position and uiSchema.items to the items past it', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          prefixItems: [{ type: 'object', properties: { name: { type: 'string' } } }],
          items: { type: 'object', properties: { name: { type: 'string' } } },
        };
        const uiSchema = {
          prefixItems: [{ name: { 'ui:initialValue': 'tuple position' } }],
          items: { name: { 'ui:initialValue': 'beyond the tuple' } },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual([{ name: 'tuple position' }, { name: 'beyond the tuple' }]);
      });

      it('fills a boolean prefixItems position with no default, rather than that of the items past the tuple', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string', default: 'a' }, true],
          items: { type: 'string', default: 'z' },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
          'a',
          undefined,
        ]);
      });

      it('fills the rows past a prefixItems tuple from its items, as a list fills its rows', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string' }],
          items: { type: 'object', properties: { x: { type: 'number', default: 1 } } },
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: ['a', {}] }),
        ).toEqual(['a', { x: 1 }]);
      });

      it("fills an option's prefixItems positions and the rows past them from the list items it is met with", () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: { type: 'object', properties: { x: { type: 'number', default: 1 } } },
          oneOf: [{ prefixItems: [{}] }],
        };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: [{}, {}] }),
        ).toEqual([{ x: 1 }, { x: 1 }]);
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([{ x: 1 }]);
      });

      it("fills the rows at a prefixItems tuple's positions where the array declares its own default", () => {
        const obj: RJSFSchema = { type: 'object', properties: { a: { type: 'number', default: 1 } } };
        const schema: RJSFSchema = { type: 'array', prefixItems: [obj], items: obj, default: [] };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: [{}, {}] }),
        ).toEqual([{ a: 1 }, { a: 1 }]);
      });

      it("fills a draft-07 tuple's positions with the default of a single items its allOf declares, which describes every item", () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: [{ type: 'string' }],
          additionalItems: { type: 'string', default: 'q' },
          allOf: [{ items: { type: 'string', default: 'z' } }],
          minItems: 2,
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(['z', 'q']);
      });

      it('fills no prefixItems position at or past a false one, which allows no item', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string', default: 'a' }, false, { type: 'string', default: 'b' }],
          items: { type: 'string' },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(['a']);
      });

      it('pads minItems with no filler at or past a false prefixItems position', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 3,
          prefixItems: [{ type: 'string', default: 'a' }, false],
          items: { type: 'string', default: 'z' },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(['a']);
      });

      it.each<[string, RJSFSchema, unknown[]]>([
        [
          'a tuple a then closes at a false position',
          {
            prefixItems: [{ type: 'string', default: 'a' }, { type: 'string' }],
            items: { type: 'string', default: 'z' },
            if: true,
            then: { prefixItems: [true, false] },
          },
          ['a'],
        ],
        [
          'a tuple closed with additionalItems: false',
          { items: [{ type: 'string' }], additionalItems: false },
          [undefined],
        ],
        ['a list whose items is false', { items: false }, []],
      ])('pads minItems with no filler past %s', (_, declared, expected) => {
        const schema: RJSFSchema = { type: 'array', minItems: 3, ...declared };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
      });

      it.each<[string, RJSFSchema, unknown[]]>([
        [
          "a then's additionalItems: false beside an items that is no tuple",
          { items: [{ type: 'string', default: 'd' }], if: true, then: { items: true, additionalItems: false } },
          ['d', undefined, undefined],
        ],
        [
          "the field's additionalItems: false beside an items that is no tuple",
          { items: { type: 'string' }, additionalItems: false, if: true, then: { items: [{}] } },
          [undefined, undefined, undefined],
        ],
        [
          "a then's additionalItems: false beside no items",
          { items: [{ type: 'string', default: 'd' }], if: true, then: { additionalItems: false } },
          ['d', undefined, undefined],
        ],
      ])('pads minItems past a met tuple %s leaves open', (_, declared, expected) => {
        const schema: RJSFSchema = { type: 'array', minItems: 3, ...declared };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
      });

      it('pads minItems with the items default beside an empty prefixItems', () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [],
          items: { type: 'string', default: 'a' },
          minItems: 2,
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(['a', 'a']);
      });

      it('pads minItems below a prefixItems tuple with each position default, then the items past it', () => {
        const schema: RJSFSchema = {
          type: 'array',
          default: [],
          minItems: 3,
          prefixItems: [
            { type: 'string', default: 'a' },
            { type: 'string', default: 'b' },
          ],
          items: { type: 'string', default: 'z' },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
          'a',
          'b',
          'z',
        ]);
      });

      it("fills a position a then's longer tuple declares from the default of the field's own rest past its tuple", () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string' }],
          items: { type: 'number', default: 7 },
          if: true,
          then: { prefixItems: [{}, { title: 'Width' }] },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
          undefined,
          7,
        ]);
      });

      it("fills a field's position past a then's shorter tuple from the default of the then's unevaluatedItems", () => {
        const schema: RJSFSchema = {
          type: 'array',
          prefixItems: [{ type: 'string' }, { type: 'number' }],
          if: true,
          then: { prefixItems: [{}], unevaluatedItems: { default: 7 } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
          undefined,
          7,
        ]);
      });
      // A parent's then declares the field in a schema of its own, whose tuple the field's unevaluatedItems doesn't see
      it.each<[string, RJSFSchema, unknown]>([
        [
          "a parent's then, from the field's own unevaluatedItems",
          {
            type: 'object',
            properties: { p: { type: 'array', prefixItems: [{}], unevaluatedItems: { default: 3 } } },
            if: true,
            then: { properties: { p: { prefixItems: [{}, {}] } } },
          },
          { p: [undefined, 3] },
        ],
        [
          'a then on the field itself, which evaluates it',
          {
            type: 'array',
            prefixItems: [{}],
            unevaluatedItems: { default: 3 },
            if: true,
            then: { prefixItems: [{}, {}] },
          },
          [undefined, undefined],
        ],
        [
          "a then on a field only a parent's then declares, which evaluates it",
          {
            type: 'object',
            if: true,
            then: {
              properties: {
                p: {
                  type: 'array',
                  prefixItems: [{}],
                  unevaluatedItems: { default: 3 },
                  if: true,
                  then: { prefixItems: [{}, {}] },
                },
              },
            },
          },
          { p: [undefined, undefined] },
        ],
        [
          "a then on the field itself and a parent's then both reach, which the field's then evaluates",
          {
            type: 'object',
            properties: {
              p: {
                type: 'array',
                prefixItems: [{}],
                unevaluatedItems: { default: 3 },
                if: true,
                then: { prefixItems: [{}, {}] },
              },
            },
            if: true,
            then: { properties: { p: { prefixItems: [{}, {}] } } },
          },
          { p: [undefined, undefined] },
        ],
        [
          "a parent's then reaches past the tuple of a then on the field itself, from the field's own unevaluatedItems",
          {
            type: 'object',
            properties: {
              p: {
                type: 'array',
                prefixItems: [{}],
                unevaluatedItems: { default: 3 },
                if: true,
                then: { prefixItems: [{}, {}] },
              },
            },
            if: true,
            then: { properties: { p: { prefixItems: [{}, {}, {}] } } },
          },
          { p: [undefined, undefined, 3] },
        ],
        [
          "a parent's then reaches through a then of its own, which evaluates it before the parent's unevaluatedItems",
          {
            type: 'object',
            properties: { p: { type: 'array', prefixItems: [{}] } },
            if: true,
            then: {
              properties: {
                p: { prefixItems: [{}], unevaluatedItems: { default: 3 }, if: true, then: { prefixItems: [{}, {}] } },
              },
            },
          },
          { p: [undefined, undefined] },
        ],
        [
          "a then on the field itself reaches through a then of its own, which evaluates it before the outer then's unevaluatedItems",
          {
            type: 'array',
            prefixItems: [{}, {}, {}],
            if: true,
            then: { prefixItems: [{}], unevaluatedItems: { default: 3 }, if: true, then: { prefixItems: [{}, {}] } },
          },
          [undefined, undefined, 3],
        ],
      ])("fills a position past the field's own tuple that %s", (_, schema, expected) => {
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual(expected);
      });

      it('merges the defaults of the items past a prefixItems tuple into the default, as additionalItems ones', () => {
        const schema: RJSFSchema = {
          type: 'array',
          default: [{ item: 'property-default-1' }, {}],
          prefixItems: [{ type: 'object', properties: { item: { type: 'string' } } }],
          items: { type: 'object', properties: { item: { type: 'string', default: 'additional-default' } } },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
          { item: 'property-default-1' },
          { item: 'additional-default' },
        ]);
      });

      describe('a tuple whose items past it only unevaluatedItems describes', () => {
        const row: RJSFSchema = { type: 'object', properties: { x: { type: 'number', default: 1 } } };

        it('fills the rows past a prefixItems tuple from it, as from the items beside one', () => {
          const schema: RJSFSchema = { type: 'array', prefixItems: [{ type: 'string' }], unevaluatedItems: row };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: ['a', {}] }),
          ).toEqual(['a', { x: 1 }]);
        });

        it('fills them from the definition its $ref names', () => {
          const schema: RJSFSchema = {
            type: 'array',
            definitions: { row },
            prefixItems: [{ type: 'string' }],
            unevaluatedItems: { $ref: '#/definitions/row' },
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: ['a', {}] }),
          ).toEqual(['a', { x: 1 }]);
        });

        it('fills them from the items beside the tuple instead, where the array declares both', () => {
          const schema: RJSFSchema = {
            type: 'array',
            prefixItems: [{ type: 'string' }],
            items: { type: 'object', properties: { y: { type: 'number', default: 2 } } },
            unevaluatedItems: row,
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: ['a', {}] }),
          ).toEqual(['a', { y: 2 }]);
        });

        it.each<[string, RJSFSchema]>([
          ['prefixItems', { prefixItems: [{ type: 'string', default: 'a' }] }],
          ['a tuple items', { items: [{ type: 'string', default: 'a' }] }],
        ])('pads minItems past %s with its default', (_, tuple) => {
          const schema: RJSFSchema = {
            type: 'array',
            minItems: 3,
            ...tuple,
            unevaluatedItems: { type: 'string', default: 'z' },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
            'a',
            'z',
            'z',
          ]);
        });

        it('merges its defaults into the items of the default past the tuple', () => {
          const schema: RJSFSchema = {
            type: 'array',
            default: [{ item: 'property-default-1' }, {}],
            prefixItems: [{ type: 'object', properties: { item: { type: 'string' } } }],
            unevaluatedItems: { type: 'object', properties: { item: { type: 'string', default: 'unevaluated' } } },
          };
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual([
            { item: 'property-default-1' },
            { item: 'unevaluated' },
          ]);
        });

        it('reads it off the array an allOf entry declares the tuple of', () => {
          const schema: RJSFSchema = {
            type: 'array',
            allOf: [{ prefixItems: [{ type: 'string' }] }],
            unevaluatedItems: row,
          };
          expect(
            getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: ['a', {}] }),
          ).toEqual(['a', { x: 1 }]);
        });
      });

      it('does not resurrect ui:initialValue on a cleared tuple position after the initial pass', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { pair: { type: 'array', items: [{ type: 'string' }, { type: 'string' }] } },
        };
        const uiSchema = { pair: { items: [{ 'ui:initialValue': 'a' }, {}] } };
        // initialDefaultsGenerated: true (the 8th positional arg) means this is a subsequent recompute, not the
        // initial/reset pass, so `ui:initialValue` must not spring back onto the cleared first position.
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema,
              formData: { pair: [undefined, 'z'] },
              rootSchema: schema,
              includeUndefinedValues: false,
              initialDefaultsGenerated: true,
              uiSchema,
            },
          ),
        ).toEqual({ pair: [undefined, 'z'] });
      });

      it('does not apply ui:initialValue to a minItems filler entry after the initial pass', () => {
        const schema: RJSFSchema = {
          type: 'array',
          minItems: 2,
          items: { type: 'string' },
        };
        const uiSchema = { items: { 'ui:initialValue': 'a' } };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, initialDefaultsGenerated: true, uiSchema },
          ),
        ).toEqual([undefined, undefined]);
      });
    });

    describe('ui:initialValue for additionalProperties', () => {
      it('applies uiSchema.additionalProperties, not a dynamically-named uiSchema entry, to an additional property', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            foo: { type: 'string' },
          },
          additionalProperties: {
            type: 'object',
            properties: { name: { type: 'string' } },
          },
        };
        const uiSchema = {
          extraKey: { name: { 'ui:initialValue': 'wrong entry' } },
          additionalProperties: { name: { 'ui:initialValue': 'from additionalProperties' } },
        };
        const rawFormData = { foo: 'x', extraKey: {} };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, formData: rawFormData, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({
          foo: 'x',
          extraKey: { name: 'from additionalProperties' },
        });
      });
    });

    describe('ui:initialValue/ui:emptyValue in oneOf/anyOf options', () => {
      it('applies ui:initialValue declared under uiSchema.oneOf[i] on first render, matching what applies on option change', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            thing: {
              oneOf: [
                { type: 'object', title: 'A', properties: { a: { type: 'string' } } },
                { type: 'object', title: 'B', properties: { b: { type: 'string' } } },
              ],
            },
          },
        };
        const uiSchema = {
          thing: { oneOf: [{ a: { 'ui:initialValue': 'x' } }, {}] },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ thing: { a: 'x' } });
      });

      it('applies ui:initialValue declared under uiSchema.anyOf[i] on first render', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            thing: {
              anyOf: [
                { type: 'object', title: 'A', properties: { a: { type: 'string' } } },
                { type: 'object', title: 'B', properties: { b: { type: 'string' } } },
              ],
            },
          },
        };
        const uiSchema = {
          thing: { anyOf: [{ a: { 'ui:initialValue': 'x' } }, {}] },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ thing: { a: 'x' } });
      });

      it("doesn't hand the field's anyOf entries to the options of an option with no entry of its own", () => {
        const schema: RJSFSchema = {
          anyOf: [
            {
              anyOf: [
                { type: 'object', properties: { y: { type: 'string' } } },
                { type: 'object', properties: { x: { type: 'string' }, z: { type: 'string' } } },
              ],
            },
            { type: 'number' },
          ],
        };
        const anyOf: UiSchema[] = [];
        anyOf[1] = { z: { 'ui:initialValue': 'leak' } };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, formData: { x: 'a' }, uiSchema: { anyOf } },
          ),
        ).toEqual({ x: 'a' });
      });
    });

    describe('ui:definitions in getDefaultFormState', () => {
      it('applies ui:initialValue declared inside a ui:definitions fragment', () => {
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            Address: { type: 'object', properties: { country: { type: 'string' } } },
          },
          properties: { home: { $ref: '#/definitions/Address' } },
        };
        const uiSchema = {
          'ui:definitions': { '#/definitions/Address': { country: { 'ui:initialValue': 'US' } } },
        };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            { schema, rootSchema: schema, includeUndefinedValues: false, uiSchema },
          ),
        ).toEqual({ home: { country: 'US' } });
      });

      it('applies ui:initialValue from an explicitly-passed uiSchemaDefinitions even when uiSchema itself has none', () => {
        // Mirrors how a sub-uiSchema (an array's uiSchema.items, a oneOf/anyOf option, additionalProperties, ...)
        // is handed to getDefaultFormState() without carrying the root's own ui:definitions alongside it.
        const schema: RJSFSchema = {
          type: 'object',
          definitions: {
            Address: { type: 'object', properties: { country: { type: 'string' } } },
          },
          properties: { home: { $ref: '#/definitions/Address' } },
        };
        const subUiSchema = {};
        const rootUiSchemaDefinitions = { '#/definitions/Address': { country: { 'ui:initialValue': 'US' } } };
        expect(
          getDefaultFormState(
            { validator: testValidator },
            {
              schema,
              rootSchema: schema,
              includeUndefinedValues: false,
              uiSchema: subUiSchema,
              uiSchemaDefinitions: rootUiSchemaDefinitions,
            },
          ),
        ).toEqual({ home: { country: 'US' } });
      });
    });
    describe('under a draft 2020-12 root with $id resources', () => {
      it("fills the defaults of the same #/ $ref text in two resources from each one's own definition (#5529)", () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/root.json',
          $defs: {
            node: { type: 'object', properties: { l: { $ref: 'lib.json' } } },
            lib: { $id: 'lib.json', $defs: { node: { type: 'number', default: 7 } }, $ref: '#/$defs/node' },
          },
          $ref: '#/$defs/node',
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema })).toEqual({ l: 7 });
        const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
        expect(schemaUtils.getDefaultFormState(schemaUtils.getRootSchema())).toEqual({ l: 7 });
      });
      it('fills the defaults of a $ref under a relative root $id through createSchemaUtils()', () => {
        const schema: RJSFSchema = {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'nested/root.json',
          $defs: { c: { $id: 'child.json', type: 'object', properties: { v: { type: 'string', default: 'ok' } } } },
          type: 'object',
          properties: { c: { $ref: 'child.json' } },
        };
        const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
        expect(schemaUtils.getDefaultFormState(schemaUtils.getRootSchema())).toEqual({ c: { v: 'ok' } });
      });
      it.each<[number, RJSFSchema, unknown]>([
        [1, PET_RESOURCE_SCHEMA, { p: { kind: 5 } }],
        [2, PET_RESOURCE_DEEP_SCHEMA, { p: { info: { kind: 5 } } }],
      ])(
        'picks the option for data by the $ref a merged property holds in a resource of its own, %i level(s) down',
        (_, schema, formData) => {
          expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData })).toEqual(
            formData,
          );
        },
      );
    });
    describe('of a subschema retrieveSchema() handed out', () => {
      // The root and the nested resource each define `x`, so a `$ref` resolved against the wrong one fills 1
      it.each<[string, RJSFSchema]>([
        [
          'draft-07',
          {
            definitions: {
              x: { type: 'number', default: 1 },
              child: {
                $id: 'child.json',
                definitions: { x: { type: 'string', default: 'nested' } },
                type: 'array',
                items: { $ref: '#/definitions/x' },
              },
            },
            type: 'object',
            properties: { list: { $ref: '#/definitions/child' } },
          },
        ],
        [
          'draft 2020-12',
          {
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            $id: 'https://example.com/root.json',
            $defs: {
              x: { type: 'number', default: 1 },
              child: {
                $id: 'nested/child.json',
                $defs: { x: { type: 'string', default: 'nested' } },
                type: 'array',
                items: { $ref: '#/$defs/x' },
              },
            },
            type: 'object',
            properties: { list: { $ref: 'nested/child.json' } },
          },
        ],
      ])('fills an item of a nested resource from that resource, as a new row does (%s)', (_, schema) => {
        const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
        const list = schemaUtils.retrieveSchema(schema).properties?.list;
        const items = isObject(list) ? schemaUtils.retrieveSchema(list).items : undefined;
        if (!isObject(items) || Array.isArray(items)) {
          throw new Error('The list has no items schema');
        }
        expect(schemaUtils.getDefaultFormState(items)).toBe('nested');
      });
    });

    describe('own prototype-named properties', () => {
      it('keeps an additionalProperties key named like an Object.prototype member', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: { type: 'string' },
        };
        const result = getDefaultFormState(
          { validator: testValidator },
          { schema: { ...schema, default: JSON.parse('{"constructor":"c","valueOf":"v"}') }, formData: { a: 'x' } },
        );
        expect(Object.getOwnPropertyDescriptor(result, 'constructor')?.value).toBe('c');
        expect(Object.getOwnPropertyDescriptor(result, 'valueOf')?.value).toBe('v');
      });

      it('keeps extra form data through the public entry point', () => {
        const schema: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, formData: { toString: 'abc', b: 1 } }),
        ).toEqual({
          toString: 'abc',
          b: 1,
        });
      });

      it('does not turn an inherited toString into own data during allOf matching', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"toString":{"allOf":[{"type":"string"}]},"a":{"type":"string","default":"x"}}}',
        );
        const result = getDefaultFormState(
          { validator: testValidator, defaultFormStateBehavior: { allOf: 'populateDefaults' } },
          { schema, formData: { a: 'y' } },
        );
        expect(result).toEqual({ a: 'y' });
        expect(Object.hasOwn(result!, 'toString')).toBe(false);
      });

      it.each([{}, JSON.parse('{"__proto__":{"y":"u"}}')])(
        'retains __proto__ schema defaults with data %s',
        (formData) => {
          const schema: RJSFSchema = JSON.parse(
            '{"type":"object","properties":{"__proto__":{"type":"object","properties":{"x":{"default":"dx"}}}}}',
          );
          const result = getDefaultFormState({ validator: testValidator }, { schema, formData });
          expect(Object.hasOwn(result, '__proto__')).toBe(true);
          expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
          expect(Object.getOwnPropertyDescriptor(result, '__proto__')?.value).toEqual({
            x: 'dx',
            ...(Object.getOwnPropertyDescriptor(formData, '__proto__')?.value ?? {}),
          });
        },
      );

      it.each<[string, RJSFSchema]>([
        ['a declaration of it is false', { properties: { b: false } }],
        [
          "it can't meet a sibling entry's unevaluatedProperties",
          { properties: { a: { type: 'string' } }, unevaluatedProperties: { type: 'string' } },
        ],
      ])('fills no default into a property an allOf merges to false, where %s (#5958)', (_, entry) => {
        const schema: RJSFSchema = {
          type: 'object',
          allOf: [entry, { properties: { b: { type: 'number', default: 3 } } }],
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema })).toEqual({});
      });

      describe("a nested object's property beside an allOf entry's unevaluatedProperties: false (#5958)", () => {
        const own: RJSFSchema = { type: 'number', default: 3 };
        const a: RJSFSchema = { type: 'string' };
        const closing: RJSFSchema = { properties: { a }, unevaluatedProperties: false };
        const defaultsOf = (p: RJSFSchema, formData?: unknown) => {
          const schema: RJSFSchema = {
            type: 'object',
            definitions: { closing },
            properties: { p: { type: 'object', properties: { own }, ...p } },
            required: ['p'],
          };
          return getDefaultFormState({ validator: testValidator }, { schema, formData });
        };
        it.each<[string, RJSFSchema]>([
          ['the entry rejects it', { allOf: [closing] }],
          ['an entry behind a $ref rejects it', { allOf: [{ $ref: '#/definitions/closing' }] }],
          [
            'none of the options beside the keyword declares it',
            { allOf: [{ oneOf: [{ properties: { a } }], unevaluatedProperties: false }] },
          ],
        ])('takes no default where %s, and keeps its data', (_, p) => {
          expect(defaultsOf(p)).toEqual({ p: {} });
          expect(defaultsOf(p, { p: { own: 9 } })).toEqual({ p: { own: 9 } });
        });
        it.each<[string, RJSFSchema]>([
          ['the entry declares it too', { allOf: [{ properties: { a, own: {} }, unevaluatedProperties: false }] }],
          ['the keyword sits beside the allOf', { unevaluatedProperties: false, allOf: [{ properties: { a } }] }],
        ])('takes its default where %s', (_, p) => {
          expect(defaultsOf(p)).toEqual({ p: { own: 3 } });
        });
      });

      it('seeds object defaults beside a property declared as false', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { x: false },
          additionalProperties: { type: 'string' },
          default: { y: 'd' },
        };
        expect(getDefaultFormState({ validator: testValidator }, { schema, formData: { x: 1 } })).toEqual({
          x: 1,
          y: 'd',
        });
      });

      it('does not read an inherited member of a parent const for a property named like one', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","const":{"a":"q"},"properties":{"a":{"type":"string"},"toString":{"type":"string"}}}',
        );
        const result = getDefaultFormState({ validator: testValidator }, { schema, formData: {} });
        expect(Object.hasOwn(result!, 'toString')).toBe(false);
      });

      it('copies a __proto__ key of a default as an own key', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { default: JSON.parse('{"__proto__":{"x":1}}') } },
        };
        const result = getDefaultFormState({ validator: testValidator }, { schema });
        expect(result).toEqual(JSON.parse('{"p":{"__proto__":{"x":1}}}'));
        expect(Object.getPrototypeOf(Object.getOwnPropertyDescriptor(result, 'p')?.value)).toBe(Object.prototype);
      });

      it('matches no property named __proto__ that the data holds no own value for', () => {
        const schema: RJSFSchema = JSON.parse(
          '{"type":"object","properties":{"__proto__":{"type":"object","allOf":[{}],"properties":{"x":{"type":"string"}}}}}',
        );
        const result = ensureFormDataMatchingSchema({ validator: testValidator }, schema, schema, { a: 'y' });
        expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
        expect(result).toEqual({ a: 'y' });
      });
    });

    it("seeds the extra keys of an option taking an object's in its place with the object's uiSchema entry for them", () => {
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: { type: 'string' },
        default: { p: 'd' },
        oneOf: [{ title: 'A', oneOf: [{ properties: { x: { type: 'string' } } }] }],
      };
      // The option's own uiSchema entry says nothing of the extra keys, which its field renders with the object's
      const uiSchema = { additionalProperties: { 'ui:initialValue': 'I' }, oneOf: [{}] };
      expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, uiSchema })).toEqual({
        p: 'I',
      });
    });

    describe('the option a field shows, from a fieldState', () => {
      const a: RJSFSchema = { title: 'A', properties: { a: { type: 'string', default: 'x' } } };
      const b: RJSFSchema = { title: 'B', properties: { b: { type: 'string', default: 'y' } } };
      /** A `fieldState` showing the option at `index` of every field it is asked about, recording each field's path */
      const showing = (index: number) => {
        const paths: string[] = [];
        const fieldState: FormFieldState = {
          selectedOption: (fieldPath) => {
            paths.push(fieldPath);
            return index;
          },
          isExpanded: () => false,
        };
        return { fieldState, paths };
      };

      it("computes a field's defaults from the option it shows rather than the one its data matches", () => {
        const schema: RJSFSchema = { type: 'object', oneOf: [a, b] };
        const { fieldState, paths } = showing(1);
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: {}, fieldState }),
        ).toEqual({ b: 'y' });
        expect(paths).toEqual([fieldPathFromList([])]);
        expect(getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: {} })).toEqual(
          { a: 'x' },
        );
        expect(
          createSchemaUtils({ validator: testValidator }, schema).getDefaultFormState(
            schema,
            {},
            false,
            undefined,
            undefined,
            undefined,
            fieldState,
          ),
        ).toEqual({ b: 'y' });
      });

      it('asks for each field by its path: a property, an array item, a tuple item and an additional property', () => {
        const optionField: RJSFSchema = { type: 'object', oneOf: [a, b] };
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            o: optionField,
            list: { type: 'array', items: optionField },
            tuple: { type: 'array', items: [optionField] },
          },
          additionalProperties: optionField,
        };
        const { fieldState, paths } = showing(1);
        const formData = { o: {}, list: [{}], tuple: [{}], k: {} };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData, fieldState }),
        ).toEqual({ o: { b: 'y' }, list: [{ b: 'y' }], tuple: [{ b: 'y' }], k: { b: 'y' } });
        expect(paths).toEqual(
          expect.arrayContaining([['o'], ['list', 0], ['tuple', 0], ['k']].map((path) => fieldPathFromList(path))),
        );
      });

      it('reads an option written as a boolean as an option allowing anything', () => {
        const schema: RJSFSchema = { type: 'object', oneOf: [true, b] };
        const { fieldState } = showing(1);
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: {}, fieldState }),
        ).toEqual({ b: 'y' });
      });

      describe("the options a typed object renders beside its own field, which leave the data's extra keys to it (#5886)", () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          oneOf: [
            { const: { b: 1 }, properties: { b: { type: 'number' } }, additionalProperties: { type: 'null' } },
            { properties: { c: { type: 'string' } } },
          ],
        };
        const context = { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' as const };
        /** A `fieldState` showing the first option, recording the names each option it is handed declares */
        const recording = () => {
          const declared: string[][] = [];
          const fieldState: FormFieldState = {
            selectedOption: (_fieldPath, options) => {
              declared.push(...options.map((option) => Object.keys(isObject(option) ? (option.properties ?? {}) : {})));
              return 0;
            },
            isExpanded: () => false,
          };
          return { fieldState, declared };
        };

        it('are what the fill hands the fieldState', () => {
          const { fieldState, declared } = recording();
          getDefaultFormState(context, { schema, rootSchema: schema, formData: { e: 5 }, fieldState });
          expect(declared).toEqual([['b'], ['c']]);
        });

        it.each<[string, RJSFSchema, unknown]>([
          ['an option of a field rendering none of its own', {}, { t: 2 }],
          ["an option beside an object's own field", { type: 'object' }, { b: 5, t: 2 }],
        ])(
          'stub the extra keys an absent keyword takes for %s alone, first rendering what the field shows',
          (_, field, expected) => {
            const options: RJSFSchema[] = [
              { type: 'object', properties: { a: { type: 'number' } } },
              { type: 'object', properties: { b: { type: 'number', default: 5 } }, additionalProperties: true },
            ];
            const offering: RJSFSchema = { ...field, oneOf: options };
            expect(
              getDefaultFormState(context, { schema: offering, rootSchema: offering, formData: { t: 2 } }),
            ).toEqual(expected);
          },
        );

        it('are retrieved as written where the list is not the one the schema holds', () => {
          const { fieldState, declared } = recording();
          fieldShownOption(context, fieldState, [], schema, [...(schema.oneOf ?? [])], schema, { e: 5 });
          expect(declared).toEqual([
            ['b', 'e'],
            ['c', 'e'],
          ]);
        });

        describe("where the retrieval rebuilds the list, merging each option with each of an allOf entry's", () => {
          const rebuilt: RJSFSchema = {
            type: 'object',
            oneOf: [{ properties: { a: { type: 'number' } } }, { properties: { b: { type: 'number' } } }],
            allOf: [{ oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }] }],
          };
          /** A `fieldState` showing the option at `shown` of the list it is handed, recording what each declares */
          const showing = (shown: number) => {
            const declared: string[][] = [];
            const fieldState: FormFieldState = {
              selectedOption: (_fieldPath, options) => {
                declared.push(
                  ...options.map((option) => Object.keys(isObject(option) ? (option.properties ?? {}) : {})),
                );
                return shown;
              },
              isExpanded: () => false,
            };
            return { fieldState, declared };
          };

          it.each([
            [0, 0],
            [1, 0],
            [2, 1],
            [3, 1],
          ])(
            'hands the fieldState the rebuilt options, and reads the one at %i as the option it was built from, %i',
            (shown, expected) => {
              const { fieldState, declared } = showing(shown);
              expect(
                fieldShownOption(
                  { validator: testValidator },
                  fieldState,
                  [],
                  rebuilt,
                  rebuilt.oneOf ?? [],
                  rebuilt,
                  {},
                ),
              ).toBe(expected);
              expect(declared).toEqual([
                ['a', 'c'],
                ['a', 'd'],
                ['b', 'c'],
                ['b', 'd'],
              ]);
            },
          );

          it("reads an option a then's list rebuilds as the option of the field's own list it was built from", () => {
            const { allOf, ...own } = rebuilt;
            const conditional: RJSFSchema = { ...own, if: true, then: allOf?.[0] };
            const { fieldState, declared } = showing(2);
            expect(
              fieldShownOption(
                { validator: testValidator },
                fieldState,
                [],
                conditional,
                conditional.oneOf ?? [],
                conditional,
                {},
              ),
            ).toBe(1);
            expect(declared).toEqual([
              ['a', 'c'],
              ['a', 'd'],
              ['b', 'c'],
              ['b', 'd'],
            ]);
          });

          it('reads an index past the rebuilt options as none shown', () => {
            const { fieldState } = showing(4);
            expect(
              fieldShownOption({ validator: testValidator }, fieldState, [], rebuilt, rebuilt.oneOf ?? [], rebuilt, {}),
            ).toBe(-1);
          });

          it("hands it the options as written under a customMergeAllOf, whose rebuilt options keep no record of what they're built from", () => {
            const { fieldState, declared } = showing(0);
            const context = {
              validator: testValidator,
              customMergeAllOf: createDeepAllOfMerge(shallowAllOfMerge) as CustomMergeAllOf,
            };
            fieldShownOption(context, fieldState, [], rebuilt, rebuilt.oneOf ?? [], rebuilt, {});
            expect(declared).toEqual([['a'], ['b']]);
          });

          // Merged with an empty option, an option merges to itself, which must not then read as built from that pair
          it("reads each rebuilt option as the option it was built from where the allOf entry's list holds an empty option", () => {
            const withEmpty: RJSFSchema = {
              ...rebuilt,
              allOf: [{ oneOf: [{}, { properties: { d: { type: 'string' } } }] }],
            };
            const { fieldState, declared } = showing(1);
            expect(
              fieldShownOption(
                { validator: testValidator },
                fieldState,
                [],
                withEmpty,
                withEmpty.oneOf ?? [],
                withEmpty,
                {},
              ),
            ).toBe(0);
            expect(declared).toEqual([['a'], ['a', 'd'], ['b'], ['b', 'd']]);
          });

          // C sits in both lists, so only its position among each rebuilt option's sources says which list it came from
          it('reads a rebuilt option as built from the option of the field’s own list where both lists hold one option object', () => {
            const c: RJSFSchema = { properties: { c: { type: 'string' } } };
            const shared: RJSFSchema = {
              type: 'object',
              oneOf: [c, { properties: { b: { type: 'number' } } }],
              allOf: [{ oneOf: [c, { properties: { d: { type: 'string' } } }] }],
            };
            const { fieldState, declared } = showing(1);
            expect(
              fieldShownOption({ validator: testValidator }, fieldState, [], shared, shared.oneOf ?? [], shared, {}),
            ).toBe(1);
            expect(declared).toEqual([['c'], ['b', 'd']]);
          });

          // Each option merges with the `false` to `false`, which records nothing it was built from and stands for
          // none of the field's options
          it.each<[string, RJSFSchema['oneOf'], number[]]>([
            ['ending', [{ properties: { c: { type: 'string' } } }, false], [0, -1, 1]],
            ['opening', [false, { properties: { c: { type: 'string' } } }], [-1, 0, 1]],
          ])(
            "reads the other rebuilt options as built from the field's own where a false option is %s the allOf entry's list",
            (_, list, expected) => {
              const withFalse: RJSFSchema = { ...rebuilt, allOf: [{ oneOf: list }] };
              const shownAt = (shown: number) =>
                fieldShownOption(
                  { validator: testValidator },
                  showing(shown).fieldState,
                  [],
                  withFalse,
                  withFalse.oneOf ?? [],
                  withFalse,
                  {},
                );
              expect([0, 1, 2].map(shownAt)).toEqual(expected);
            },
          );

          // No option of the field's own list holds both keys, so only scoring the rebuilt list finds B×C, which an
          // edit then shows
          it('first fills the field from the rebuilt option its data matches, where the data splits its keys across both lists', () => {
            const split: RJSFSchema = {
              type: 'object',
              properties: {
                p: {
                  type: 'object',
                  oneOf: [
                    { properties: { a: { type: 'string' }, c: { type: 'string' } } },
                    { properties: { b: { type: 'number', default: 5 }, bb: { type: 'string' } } },
                  ],
                  allOf: [
                    { oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }] },
                  ],
                },
              },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema: split, rootSchema: split, formData: { p: { bb: 'y', c: 'z' } } },
              ),
            ).toEqual({ p: { b: 5, bb: 'y', c: 'z' } });
          });

          it("first fills the field from the option its data matches of those a then's list rebuilds with the field's own", () => {
            const conditional: RJSFSchema = {
              type: 'object',
              properties: {
                p: {
                  type: 'object',
                  oneOf: [
                    { properties: { a: { type: 'string' }, c: { type: 'string' } } },
                    { properties: { b: { type: 'number', default: 5 }, bb: { type: 'string' } } },
                  ],
                  if: true,
                  then: {
                    oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }],
                  },
                },
              },
            };
            const context = { validator: testValidator };
            const filled = { p: { b: 5, bb: 'y', c: 'z' } };
            expect(
              getDefaultFormState(context, {
                schema: conditional,
                rootSchema: conditional,
                formData: { p: { bb: 'y', c: 'z' } },
              }),
            ).toEqual(filled);
            expect(
              getDefaultFormState(context, { schema: conditional, rootSchema: conditional, formData: filled }),
            ).toEqual(filled);
          });

          // An entry of `uiSchema.oneOf` describes the option as written, so B×C, at 2 of the rebuilt list, reads B's
          it("fills the option a then's list rebuilds with the field's own with the uiSchema entry of the option it was built from", () => {
            const conditional: RJSFSchema = {
              type: 'object',
              properties: {
                p: {
                  type: 'object',
                  oneOf: [
                    { properties: { a: { type: 'string' }, c: { type: 'string' } } },
                    { properties: { bb: { type: 'string' }, bz: { type: 'string' } } },
                  ],
                  if: true,
                  then: {
                    oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }],
                  },
                },
              },
            };
            const uiSchema: UiSchema = {
              p: { oneOf: [{ bz: { 'ui:initialValue': 'A' } }, { bz: { 'ui:initialValue': 'B' } }] },
            };
            expect(
              getDefaultFormState(
                { validator: testValidator },
                { schema: conditional, rootSchema: conditional, formData: { p: { bb: 'y', c: 'z' } }, uiSchema },
              ),
            ).toEqual({ p: { bb: 'y', bz: 'B', c: 'z' } });
          });

          // The `then` holding the second list applies to the default, not to no data, so the list is rebuilt only for
          // the default the field renders with, and an edit then fills B's default
          it('first fills the field from the rebuilt option its default matches, where only the default selects the list', () => {
            const conditional: RJSFSchema = {
              type: 'object',
              properties: {
                p: {
                  type: 'object',
                  default: { k: 2, bb: 'y', c: 'z' },
                  oneOf: [
                    { properties: { a: { type: 'string' }, c: { type: 'string' } } },
                    { properties: { b: { type: 'number', default: 5 }, bb: { type: 'string' } } },
                  ],
                  allOf: [
                    {
                      if: { type: 'object', required: ['k'] },
                      then: {
                        oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }],
                      },
                    },
                  ],
                },
              },
            };
            const context = { validator: testValidator, additionalPropertiesWhenAbsent: 'allow' as const };
            const filled = { p: { b: 5, bb: 'y', c: 'z', k: 2 } };
            expect(getDefaultFormState(context, { schema: conditional, rootSchema: conditional })).toEqual(filled);
            expect(
              getDefaultFormState(context, { schema: conditional, rootSchema: conditional, formData: filled }),
            ).toEqual(filled);
          });

          it("keeps each $ref of an option's own allOf where it merges the option with an allOf entry's", () => {
            const refs: RJSFSchema = {
              definitions: {
                x: { properties: { x: { type: 'string' } } },
                y: { properties: { y: { type: 'string' } } },
              },
              type: 'object',
              oneOf: [{ allOf: [{ $ref: '#/definitions/x' }, { $ref: '#/definitions/y' }] }],
              allOf: [{ oneOf: [{ properties: { c: { type: 'string' } } }] }],
            };
            const { fieldState, declared } = showing(0);
            fieldShownOption({ validator: testValidator }, fieldState, [], refs, refs.oneOf ?? [], refs, {});
            expect(declared).toEqual([['c', 'x', 'y']]);
          });
        });

        it("stub no extra key an absent keyword takes for an option beside an object's own field typed through an allOf", () => {
          const typedThroughAllOf: RJSFSchema = {
            type: 'object',
            properties: {
              p: {
                allOf: [{ type: 'object', properties: { k: { type: 'string' } } }],
                oneOf: [
                  { type: 'object', properties: { a: { type: 'number' } } },
                  { type: 'object', properties: { b: { type: 'number', default: 5 } }, additionalProperties: true },
                ],
              },
            },
          };
          expect(
            getDefaultFormState(context, {
              schema: typedThroughAllOf,
              rootSchema: typedThroughAllOf,
              formData: { p: { t: 2 } },
            }),
          ).toEqual({ p: { b: 5, t: 2 } });
        });

        // The first option's `additionalProperties` rejects the string `d`, so that pair is left out
        it('are the rebuilt options, traced to the ones written, where the retrieval rebuilds the list into another number of options', () => {
          const { fieldState, declared } = recording();
          const rebuilt: RJSFSchema = {
            ...schema,
            allOf: [{ oneOf: [{ properties: { d: { type: 'string' } } }, {}] }],
          };
          expect(fieldShownOption(context, fieldState, [], rebuilt, rebuilt.oneOf ?? [], rebuilt, { e: 5 })).toBe(0);
          expect(declared).toEqual([['b'], ['c', 'd'], ['c']]);
        });
      });

      it('falls back to the option the data matches where the fieldState shows none', () => {
        const schema: RJSFSchema = { type: 'object', oneOf: [a, b] };
        const { fieldState } = showing(-1);
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: {}, fieldState }),
        ).toEqual({ a: 'x' });
      });

      it('folds no option where the fieldState names an index past the options, as for an option a custom field shows', () => {
        const schema: RJSFSchema = { type: 'object', oneOf: [a, b] };
        const { fieldState } = showing(2);
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData: {}, fieldState }),
        ).toEqual({});
      });

      it("fills the field's own default, as a field with no options does, where the fieldState names an index past them", () => {
        const own: RJSFSchema = { type: 'object', default: { own: 'd' }, properties: { own: { type: 'string' } } };
        const plain: RJSFSchema = { type: 'object', properties: { o: own } };
        const schema: RJSFSchema = { type: 'object', properties: { o: { ...own, oneOf: [a, b] } } };
        const { fieldState } = showing(2);
        const filled = (given: RJSFSchema) =>
          getDefaultFormState(
            { validator: testValidator },
            { schema: given, rootSchema: given, formData: { o: {} }, fieldState },
          );
        expect(filled(schema)).toEqual(filled(plain));
        expect(filled(plain)).toEqual({ o: { own: 'd' } });
      });

      it('asks nothing of a select, over constants or an enum, nor of a field holding no data, which its default matches', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            kind: { oneOf: [{ const: 'p' }, { const: 'q' }] },
            size: { type: 'string', enum: ['s', 'm'], oneOf: [{ minLength: 1 }, { maxLength: 1 }] },
            o: { type: 'object', oneOf: [a, b] },
          },
        };
        const { fieldState, paths } = showing(0);
        const formData = { kind: 'q', size: 'm' };
        expect(
          getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData, fieldState }),
        ).toEqual({ kind: 'q', size: 'm', o: { a: 'x' } });
        expect(paths).toEqual([]);
      });
    });

    describe('a default that decides an `if` (#5830)', () => {
      const fill = (schema: RJSFSchema, formData?: unknown, defaultFormStateBehavior?: DefaultFormStateBehavior) =>
        getDefaultFormState(
          { validator: testValidator, defaultFormStateBehavior },
          { schema, rootSchema: schema, formData },
        );
      // The mock validator cannot evaluate an `if`, so it answers each check as the real validators do
      beforeEach(() => {
        testValidator.setReturnValues({ isValid: asRealValidator });
      });
      afterEach(() => {
        testValidator.reset?.();
      });
      const thenSchema: RJSFSchema = {
        type: 'object',
        properties: { k: { type: 'string', default: 'x' } },
        if: { properties: { k: { const: 'x' } }, required: ['k'] },
        then: { properties: { t: { type: 'number', default: 2 } } },
      };
      const elseSchema: RJSFSchema = {
        type: 'object',
        properties: { k: { type: 'string', default: 'y' } },
        if: { properties: { k: { const: 'x' } } },
        then: { properties: { t: { type: 'number', default: 2 } } },
        else: { properties: { e: { type: 'number', default: 3 } } },
      };
      const chainedSchema: RJSFSchema = {
        type: 'object',
        properties: { k: { type: 'string', default: 'x' } },
        allOf: [
          {
            if: { properties: { k: { const: 'x' } }, required: ['k'] },
            then: { properties: { t: { type: 'string', default: 'u' } } },
          },
          {
            if: { properties: { t: { const: 'u' } }, required: ['t'] },
            then: { properties: { v: { type: 'number', default: 4 } } },
          },
        ],
      };

      it('fills the `then` its default satisfies', () => {
        expect(fill(thenSchema)).toEqual({ k: 'x', t: 2 });
      });

      it('fills the `else` its default selects, and nothing of the `then`', () => {
        expect(fill(elseSchema)).toEqual({ k: 'y', e: 3 });
      });

      it('fills a condition that reads what another condition defaulted', () => {
        expect(fill(chainedSchema)).toEqual({ k: 'x', t: 'u', v: 4 });
      });

      it('fills the same for a property as for the root', () => {
        const schema: RJSFSchema = { type: 'object', properties: { q: thenSchema } };
        expect(fill(schema)).toEqual({ q: { k: 'x', t: 2 } });
      });

      it('fills the `null` of a field the `else` of an unmerged `allOf` entry brings in for a default', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            r: {
              type: 'object',
              properties: { k: { type: 'string', default: 'y' } },
              allOf: [{ if: { properties: { k: { const: 'x' } } }, else: { properties: { e: { type: 'null' } } } }],
            },
          },
        };
        const filled = fill(schema);
        expect(filled).toEqual({ r: { k: 'y', e: null } });
        expect(fill(schema, filled)).toEqual(filled);
      });

      it('keeps the branch the data selects over the one the default would', () => {
        expect(fill(elseSchema, { k: 'x' })).toEqual({ k: 'x', t: 2 });
      });

      it.each([
        { name: 'then', schema: thenSchema },
        { name: 'else', schema: elseSchema },
        { name: 'chained', schema: chainedSchema },
      ])('changes nothing when the filled data of the $name schema is filled again', ({ schema }) => {
        const filled = fill(schema);
        expect(fill(schema, filled)).toEqual(filled);
      });

      it.each([
        {
          name: 'beside the data of the object holding it',
          formData: { r: { k: 'a' } },
          expected: { r: { k: 'a', j: 'x' }, t: 2 },
        },
        {
          name: 'over data held as `undefined`',
          formData: { r: { j: undefined } },
          expected: { r: { j: 'x' }, t: 2 },
          behavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' } as const,
        },
        {
          name: 'over data its field does not take',
          formData: { r: { j: 'z' } },
          expected: { r: { j: 'x' }, t: 2 },
        },
      ])('fills the `then` a nested default satisfies $name', ({ formData, expected, behavior }) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            r: {
              type: 'object',
              properties: { k: { type: 'string' }, j: { type: 'string', enum: ['x', 'y'], default: 'x' } },
            },
          },
          if: { properties: { r: { properties: { j: { const: 'x' } }, required: ['j'] } }, required: ['r'] },
          then: { properties: { t: { type: 'number', default: 2 } } },
        };
        const filled = fill(schema, formData, behavior);
        expect(filled).toEqual(expected);
        expect(fill(schema, filled, behavior)).toEqual(filled);
      });

      it.each([
        { name: 'beside the data of the object holding it', formData: { r: { s: { k: 'a' } } } },
        {
          name: 'over data held as `undefined`',
          formData: { r: { s: { j: undefined } } },
          behavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' } as const,
        },
        { name: 'over data its field does not take', formData: { r: { s: { j: 'z' } } } },
      ])(
        'fills the `null` of a field the `then` of an unmerged `allOf` entry brings in for a nested default $name',
        ({ formData, behavior }) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              r: {
                type: 'object',
                properties: {
                  s: {
                    type: 'object',
                    properties: { k: { type: 'string' }, j: { type: 'string', enum: ['x', 'y'], default: 'x' } },
                  },
                },
                allOf: [
                  {
                    if: { properties: { s: { properties: { j: { const: 'x' } }, required: ['j'] } }, required: ['s'] },
                    then: { properties: { n: { type: 'null' } } },
                  },
                ],
              },
            },
          };
          const filled = fill(schema, formData, behavior);
          expect(filled).toEqual({ r: { s: { ...formData.r.s, j: 'x' }, n: null } });
          expect(fill(schema, filled, behavior)).toEqual(filled);
        },
      );

      it('fills the `null` of the `then` a `null` decides, in a field the fill brings in for its `null`s alone', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            r: {
              type: 'object',
              allOf: [
                {
                  properties: {
                    q: {
                      type: 'object',
                      properties: { z: { type: 'null' } },
                      allOf: [
                        {
                          if: { properties: { z: { const: null } }, required: ['z'] },
                          then: { properties: { n: { type: 'null' } } },
                        },
                      ],
                    },
                  },
                },
              ],
            },
          },
        };
        const filled = fill(schema, { r: {} });
        expect(filled).toEqual({ r: { q: { z: null, n: null } } });
        expect(fill(schema, filled)).toEqual(filled);
      });

      it('fills the `then` the `null` decides that the fill puts over a value the data holds as `undefined`', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { r: { type: 'object', properties: { z: { type: 'null' } } } },
          if: { properties: { r: { properties: { z: { const: null } }, required: ['z'] } }, required: ['r'] },
          then: { properties: { n: { type: 'string', default: 'w' } } },
        };
        const filled = fill(schema, { r: { z: undefined } });
        expect(filled).toEqual({ r: { z: null }, n: 'w' });
        expect(fill(schema, filled)).toEqual(filled);
      });

      it('puts no `null` over a value the data holds as `undefined` for a branch its default does not select', () => {
        // The `if` holds for the data alone and fails once `k` is `'x'`
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: { type: 'string', default: 'x' }, z: {} },
          if: { properties: { k: { const: 'y' } } },
          then: { properties: { z: { type: 'null' } } },
          else: { properties: { z: { type: 'string' } } },
        };
        expect(fill(schema, { z: undefined })).toStrictEqual({ k: 'x', z: undefined });
      });

      it('decides a condition for the data it is checked against, whatever data it was checked against before', () => {
        // `'Aa'` and `'BB'` hash alike as strings, so no check made for the one may answer for the other
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: { type: 'string', default: 'BB' } },
          if: { properties: { k: { const: 'BB' } }, required: ['k'] },
          then: { properties: { t: { type: 'number', default: 2 } } },
        };
        fill(schema, { k: 'Aa' });
        expect(fill(schema)).toEqual({ k: 'BB', t: 2 });
      });

      it('fills the `null` of the branch an `allOf` entry selects for the defaults that are kept', () => {
        // The first pass fills the `t` of the `then`, which the `k` it also fills takes back for the `else`
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            r: { ...elseSchema, allOf: [{ if: { required: ['t'] }, else: { properties: { n: { type: 'null' } } } }] },
          },
        };
        const filled = fill(schema);
        expect(filled).toEqual({ r: { k: 'y', e: 3, n: null } });
        expect(fill(schema, filled)).toEqual(filled);
      });

      it.each([
        { branch: 'then', expected: { r: { k: 'x', m: { q: 1 } } }, differing: { q: 2, n: null } },
        { branch: 'else', expected: { r: { k: 'x', m: { q: 1 } } }, differing: { q: 2 } },
      ])(
        "leaves out the keys the `$branch` of an unmerged `allOf` entry adds beneath a key of an object `const` that doesn't name them (#6116)",
        ({ branch, expected, differing }) => {
          const schema: RJSFSchema = {
            type: 'object',
            properties: {
              r: {
                type: 'object',
                const: { k: 'x', m: { q: 1 } },
                properties: { k: { type: 'string', default: 'x' } },
                allOf: [
                  {
                    if: { properties: { k: { const: 'x' } }, required: ['k'] },
                    [branch]: {
                      properties: { m: { type: 'object', properties: { q: { type: 'number' }, n: { type: 'null' } } } },
                    },
                  },
                ],
              },
            },
          };
          const filled = fill(schema);
          expect(filled).toEqual(expected);
          expect(fill(schema, filled)).toEqual(filled);
          // Where the data already differs from the `const`, only the branch the `if` takes fills its keys
          expect(fill(schema, { r: { k: 'x', m: { q: 2 } } })).toEqual({ r: { k: 'x', m: differing } });
        },
      );

      it.each([
        { name: 'an unmerged `allOf` entry', behavior: undefined },
        { name: 'an `if` under `skipEmptyDefaults`', behavior: { emptyObjectFields: 'skipEmptyDefaults' } as const },
      ])('fills the object `const` the `then` of $name brings in for a default', ({ name, behavior }) => {
        const condition: RJSFSchema = {
          if: { properties: { k: { const: 'x' } }, required: ['k'] },
          then: { const: { k: 'x', c: 1 } },
        };
        const r: RJSFSchema = {
          type: 'object',
          properties: { k: { type: 'string', default: 'x' } },
          ...(name.startsWith('an unmerged') ? { allOf: [condition] } : condition),
        };
        const schema: RJSFSchema = { type: 'object', properties: { r } };
        const filled = fill(schema, undefined, behavior);
        expect(filled).toEqual({ r: { k: 'x', c: 1 } });
        expect(fill(schema, filled, behavior)).toEqual(filled);
      });

      // `k` holds an object in the data, so its dependency is qualified for the data alone, and only the nested default
      // of `j` decides which option the dependency's `oneOf` matches
      const nestedKey: RJSFSchema = { type: 'object', properties: { j: { type: 'string', default: 'x' } } };
      const optionOf = (value: string, key: string, fill: number): RJSFSchema => ({
        properties: {
          k: { properties: { j: { enum: [value] } }, required: ['j'] },
          [key]: { type: 'number', default: fill },
        },
      });

      it('fills the option of a `dependencies` `oneOf` a nested default matches', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: nestedKey },
          dependencies: { k: { oneOf: [optionOf('y', 'b', 2), optionOf('x', 'a', 1)] } },
        };
        const filled = fill(schema, { k: {} });
        expect(filled).toEqual({ k: { j: 'x' }, a: 1 });
        expect(fill(schema, filled)).toEqual(filled);
      });

      it('fills the option of a `oneOf` beside `dependencies` a nested default matches', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { k: nestedKey },
          dependencies: { z: ['k'] },
          oneOf: [optionOf('y', 'b', 2), optionOf('x', 'a', 1)],
        };
        const filled = fill(schema, { k: {} });
        expect(filled).toEqual({ k: { j: 'x' }, a: 1 });
        expect(fill(schema, filled)).toEqual(filled);
      });

      describe('a branch that takes back the default that selects it', () => {
        // The `else` fills the `'e'` that selects the `then`, whose `'d'` selects the `else` again: no fill is the one
        // its own defaults select, so the defaults decide nothing here and the data alone does
        const schema: RJSFSchema = {
          type: 'object',
          properties: { a: { type: 'string' } },
          if: { properties: { a: { const: 'e' } }, required: ['a'] },
          then: { properties: { a: { default: 'd' }, t: { type: 'number', default: 1 } } },
          else: { properties: { a: { default: 'e' } } },
        };

        it('fills the branch the data alone selects', () => {
          expect(fill(schema)).toEqual({ a: 'e' });
        });

        it('fills the branch the data alone selects where the branch taken back brings a condition of its own', () => {
          const nested: RJSFSchema = {
            ...schema,
            then: {
              ...(schema.then as RJSFSchema),
              if: { required: ['t'] },
              then: { properties: { u: { type: 'number', default: 2 } } },
            },
          };
          expect(fill(nested)).toEqual({ a: 'e' });
        });

        it('keeps the pass whose fill the branch its if selects accepts, whatever the rest of the data holds (#5916)', () => {
          // The `then` rejects the `{ a: 'e' }` the `else` fills, which selects it, and the `else` accepts the
          // `{ a: 'd', t: 1 }` the `then` fills; `b` is read by neither branch, valid or not
          const rejecting: RJSFSchema = {
            ...schema,
            properties: { a: { type: 'string' }, b: { type: 'string', minLength: 5 } },
            then: { ...(schema.then as RJSFSchema), required: ['z'] },
          };
          expect(fill(rejecting)).toEqual({ a: 'd', t: 1 });
          expect(fill(rejecting, { b: 'ab' })).toEqual({ a: 'd', b: 'ab', t: 1 });
          expect(fill(rejecting, { b: 'abcdef' })).toEqual({ a: 'd', b: 'abcdef', t: 1 });
        });

        it('fills the branch the filled data selects once the data holds it, and nothing more after that', () => {
          const filled = fill(schema, fill(schema));
          expect(filled).toEqual({ a: 'e', t: 1 });
          expect(fill(schema, filled)).toEqual(filled);
        });

        it('fills the branch a default selects for every other condition of the field', () => {
          // The first entry takes back the default of `k` that selects it, which leaves the default of `m` to decide
          // the second entry
          const twoConditions: RJSFSchema = {
            type: 'object',
            properties: { k: { type: 'string' }, m: { type: 'string', default: 'x' } },
            allOf: [
              {
                if: { properties: { k: { const: 'x' } }, required: ['k'] },
                then: { properties: { k: { default: 'y' } } },
                else: { properties: { k: { default: 'x' } } },
              },
              {
                if: { properties: { m: { const: 'x' } }, required: ['m'] },
                then: { properties: { t: { type: 'number', default: 2 } } },
              },
            ],
          };
          const filled = fill(twoConditions, {});
          expect(filled).toEqual({ k: 'x', m: 'x', t: 2 });
          expect(fill(twoConditions, filled)).toEqual(filled);
        });

        it.each([
          { order: 'after', reversed: false },
          { order: 'before', reversed: true },
        ])(
          'fills the branch the settled default selects for a condition $order the one taking it back',
          ({ reversed }) => {
            // Both entries share one `if`, which flips with `k`, but only `takingBack`'s branches take back the `k`
            // that selects them; `following` reads the `k` the fill settles on
            const kIsX: RJSFSchema = { properties: { k: { const: 'x' } }, required: ['k'] };
            const takingBack: RJSFSchema = {
              if: kIsX,
              then: { properties: { k: { default: 'y' } } },
              else: { properties: { k: { default: 'x' } } },
            };
            const following: RJSFSchema = {
              if: kIsX,
              then: { properties: { t: { type: 'number', default: 1 } } },
              else: { properties: { e: { type: 'number', default: 2 } } },
            };
            const schema: RJSFSchema = {
              type: 'object',
              properties: { k: { type: 'string' } },
              allOf: reversed ? [following, takingBack] : [takingBack, following],
            };
            const filled = fill(schema, {});
            expect(filled).toEqual({ k: 'x', t: 1 });
            expect(fill(schema, filled)).toEqual(filled);
          },
        );

        it('fills neither branch for a condition of an empty string field', () => {
          const stringField: RJSFSchema = {
            type: 'object',
            properties: { s: { type: 'string', if: { const: 'x' }, then: { default: 'y' }, else: { default: 'x' } } },
          };
          expect(fill(stringField, {})).toEqual({});
        });

        it('fills the option the data alone matches where an option takes back the default that matches it', () => {
          const options: RJSFSchema = {
            type: 'object',
            properties: { k: { type: 'string', default: 'x' } },
            dependencies: { z: ['k'] },
            oneOf: [
              { properties: { k: { enum: ['x'], default: 'y' } }, required: ['k'] },
              { properties: { k: { enum: ['y'], default: 'x' } }, required: ['k'] },
            ],
          };
          expect(fill(options, {})).toEqual({ k: 'y' });
        });

        it('fills the branch the data alone selects once the passes outnumber the decisions, each deciding otherwise', () => {
          // The passes select the branches of `a` and `b` failing both, then `a`'s alone, then `b`'s alone, and stop
          // there, before the branch of both, which its own defaults select
          const branch = (a: string, b: string): RJSFSchema => ({
            properties: { a: { default: a }, b: { default: b } },
          });
          const bIsOne: RJSFSchema = { properties: { b: { const: '1' } }, required: ['b'] };
          const twoBits: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' }, b: { type: 'string' } },
            if: { properties: { a: { const: '1' } }, required: ['a'] },
            then: { if: bIsOne, then: branch('1', '1'), else: branch('2', '1') },
            else: { if: bIsOne, then: branch('1', '1'), else: branch('1', '2') },
          };
          expect(fill(twoBits, {})).toEqual({ a: '1', b: '2' });
        });
      });
    });

    describe('the items of an array `default` (#5831)', () => {
      const fill = (schema: RJSFSchema, formData?: unknown) =>
        getDefaultFormState({ validator: testValidator }, { schema, rootSchema: schema, formData });
      const item: RJSFSchema = {
        type: 'object',
        properties: { q: { type: 'number', default: 1 }, c: { const: 'c' } },
      };

      it('fills an item of the default with the defaults of its own properties', () => {
        const schema: RJSFSchema = { type: 'array', default: [{}], items: item };
        expect(fill(schema)).toEqual([{ q: 1, c: 'c' }]);
      });

      it('fills it the same for a default the array takes from its parent', () => {
        const schema: RJSFSchema = {
          type: 'object',
          default: { list: [{}] },
          properties: { list: { type: 'array', items: item } },
        };
        expect(fill(schema)).toEqual({ list: [{ q: 1, c: 'c' }] });
      });

      it('keeps what an item of the default states over the default of the items', () => {
        const schema: RJSFSchema = { type: 'array', default: ['a', 'b'], items: { type: 'string', default: 'z' } };
        expect(fill(schema)).toEqual(['a', 'b']);
        const objects: RJSFSchema = { type: 'array', default: [{ q: 5 }], items: item };
        expect(fill(objects)).toEqual([{ q: 5, c: 'c' }]);
      });

      it('keeps a `null` item of the default, as it keeps one the data holds', () => {
        const schema: RJSFSchema = { type: 'array', default: [null], items: { type: 'string', default: 'z' } };
        expect(fill(schema)).toEqual([null]);
      });

      it('keeps an item of the default the items reject, as it keeps one the data holds', () => {
        const schema: RJSFSchema = { type: 'array', default: ['x'], items: { type: 'string', enum: ['a', 'b'] } };
        expect(fill(schema)).toEqual(['x']);
        expect(fill(schema, ['x'])).toEqual(['x']);
      });

      it('keeps an item of the default the items reject over their own default, as it keeps one the data holds', () => {
        const schema: RJSFSchema = {
          type: 'array',
          default: ['x', 'a'],
          items: { type: 'string', enum: ['a', 'b'], default: 'b' },
        };
        expect(fill(schema)).toEqual(['x', 'a']);
        expect(fill(schema, ['x', 'a'])).toEqual(['x', 'a']);
        const multiSelect: RJSFSchema = {
          type: 'array',
          uniqueItems: true,
          default: ['x'],
          items: { enum: ['a', 'b'], default: 'a' },
        };
        expect(fill(multiSelect)).toEqual(['x']);
        expect(fill(multiSelect, ['x'])).toEqual(['x']);
      });

      it('reads an item of the default by `items`, not by an `additionalItems` beside it', () => {
        const schema: RJSFSchema = {
          type: 'array',
          default: [{}],
          items: item,
          additionalItems: { type: 'object', properties: { z: { type: 'number', default: 9 } } },
        };
        expect(fill(schema)).toEqual([{ q: 1, c: 'c' }]);
        expect(fill(schema, [{}])).toEqual([{ q: 1, c: 'c' }]);
      });

      it('fills an item of the default as the form does without `shouldMergeDefaultsIntoFormData`', () => {
        const schema: RJSFSchema = {
          type: 'array',
          default: [{ e: null }],
          items: {
            type: 'object',
            properties: { e: { type: ['string', 'null'], default: 'a' }, q: { type: 'number', default: 1 } },
          },
        };
        expect(fill(schema)).toEqual([{ e: null, q: 1 }]);
        expect(computeDefaults({ validator: testValidator }, schema, { rootSchema: schema })).toEqual(fill(schema));
      });

      it('leaves an item of the default as it states it under `populate: never`, as it leaves a row', () => {
        const schema: RJSFSchema = { type: 'array', default: [{}], items: item };
        const fillNever = (formData?: unknown) =>
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { populate: 'never' } } },
            { schema, rootSchema: schema, formData },
          );
        expect(fillNever([{}])).toEqual([{}]);
        expect(fillNever()).toEqual([{}]);
      });

      it('fills an item past the rows of the data when extra defaults are merged', () => {
        const schema: RJSFSchema = { type: 'array', default: [{}, {}], items: item };
        expect(
          getDefaultFormState(
            { validator: testValidator, defaultFormStateBehavior: { arrayMinItems: { mergeExtraDefaults: true } } },
            { schema, rootSchema: schema, formData: [{ q: 3 }] },
          ),
        ).toEqual([
          { q: 3, c: 'c' },
          { q: 1, c: 'c' },
        ]);
      });

      it('changes nothing when the filled data is filled again', () => {
        const schema: RJSFSchema = { type: 'array', default: [{}], items: item };
        const filled = fill(schema);
        expect(fill(schema, filled)).toEqual(filled);
      });
    });
  });
}
