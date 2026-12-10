import { createSchemaUtils, getListedOptions } from '../../src/index.ts';
import type { RJSFSchema } from '../../src/index.ts';
import { check } from './graph/miniValidator.ts';
import type { TestValidatorType } from './types.ts';

/** A select's schema, with the root its `$ref`s resolve against */
interface ParityRow {
  title: string;
  schema: RJSFSchema;
  rootSchema?: RJSFSchema;
}

const abc = { type: 'string', oneOf: [{ const: 'a' }, { const: 'b' }, { const: 'c' }] } satisfies RJSFSchema;
/** `abc` where `b` takes the `then` branch */
export const whenB = (then: RJSFSchema | boolean, more: RJSFSchema = {}): RJSFSchema => ({
  ...abc,
  ...more,
  if: { const: 'b' },
  then,
});
const definitions = { A: { const: 'a' }, B: { const: 'b' }, C: { const: 'c' }, ToB: { $ref: '#/definitions/B' } };
const withDefinitions = (title: string, schema: RJSFSchema): ParityRow => ({
  title,
  schema,
  rootSchema: { ...schema, definitions },
});

/** One row per keyword `getListedOptions()` reads, each leaving out an option */
const READ_ROWS: ParityRow[] = [
  { title: 'a const in a branch', schema: whenB({ const: 'a' }) },
  {
    title: 'an enum in a branch',
    schema: { type: 'string', enum: ['a', 'b', 'c'], if: { enum: ['a', 'b'] }, then: { enum: ['a'] } },
  },
  { title: 'an anyOf of constants narrowing a oneOf', schema: whenB({ anyOf: [{ const: 'a' }, { const: 'c' }] }) },
  {
    title: 'a oneOf of constants narrowing an anyOf',
    schema: {
      type: 'string',
      anyOf: [{ const: 'a' }, { const: 'b' }, { const: 'c' }],
      if: { const: 'b' },
      then: { oneOf: [{ const: 'a' }, { const: 'c' }] },
    },
  },
  { title: 'a false branch', schema: whenB(false) },
  { title: 'a not of a const', schema: whenB({ not: { const: 'b' } }) },
  { title: 'a not of an enum', schema: whenB({ not: { enum: ['b', 'c'] } }) },
  { title: 'a not of an anyOf of constants', schema: whenB({ not: { anyOf: [{ const: 'c' }, { enum: ['b'] }] } }) },
  {
    title: 'two nots, which retrieveSchema() joins as an anyOf',
    schema: {
      ...abc,
      allOf: [
        { if: { const: 'b' }, then: { not: { const: 'b' } } },
        { if: { const: 'c' }, then: { not: { const: 'c' } } },
      ],
    },
  },
  { title: 'a not of its own beside a branch', schema: whenB({ minLength: 1 }, { not: { const: 'c' } }) },
  withDefinitions('a lone $ref among the options of a branch', whenB({ anyOf: [{ $ref: '#/definitions/A' }] })),
  withDefinitions('options written as lone $refs', {
    type: 'string',
    oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }, { $ref: '#/definitions/C' }],
    if: { const: 'b' },
    then: { not: { $ref: '#/definitions/B' } },
  }),
  withDefinitions('a not of a chain of lone $refs', whenB({ not: { $ref: '#/definitions/ToB' } })),
  {
    title: 'a not of its own on a schema written as a lone $ref',
    schema: { $ref: '#/definitions/S' },
    rootSchema: { definitions: { S: whenB({ minLength: 1 }, { not: { const: 'c' } }) } },
  },
  {
    title: 'object constants',
    schema: {
      type: 'object',
      enum: [{ k: 'a' }, { k: 'b' }, { k: 'c' }],
      if: { properties: { k: { enum: ['a', 'b'] } } },
      then: { enum: [{ k: 'a' }, { k: 'b' }], not: { enum: [{ k: 'b' }] } },
    },
  },
];

/** One row per keyword `getListedOptions()` doesn't read, each listing every option, whatever the validator decides */
const FALLBACK_ROWS: ParityRow[] = [
  { title: 'a pattern', schema: whenB({ pattern: '^x' }) },
  { title: 'a minLength', schema: whenB({ minLength: 5 }) },
  { title: 'a format', schema: whenB({ format: 'email' }) },
  {
    title: 'a multipleOf',
    schema: { type: 'number', enum: [1, 2, 3], if: { const: 1 }, then: { multipleOf: 2 } },
  },
  { title: 'a not holding another keyword beside its const', schema: whenB({ not: { const: 'b', minLength: 1 } }) },
  { title: 'a not of a pattern', schema: whenB({ not: { pattern: 'b' } }) },
  {
    title: 'an if inside an option',
    schema: {
      type: 'string',
      oneOf: [{ const: 'a' }, { const: 'b', if: { const: 'b' }, then: { minLength: 5 } }, { const: 'c' }],
      if: { const: 'a' },
      then: { minLength: 1 },
    },
  },
];

/** Checks that `getListedOptions()` lists every option the validator accepts. The other direction is not checked: the
 * evaluator reads only some keywords, and lists an option any other keyword would reject
 *
 * @param testValidator - The validator whose answers the listing must not contradict
 */
export default function getListedOptionsParityTest(testValidator: TestValidatorType) {
  describe('getListedOptions() parity with the validator', () => {
    beforeEach(() => {
      // The utils mock answers like a validator for the keywords these rows use; a real validator ignores this
      testValidator.setReturnValues({ isValid: (schema, formData, rootSchema) => check(schema, formData, rootSchema) });
    });
    afterEach(() => {
      testValidator.reset?.();
    });
    /** Each option's value, whether it is listed and whether the validator accepts it */
    const listing = ({ schema, rootSchema = schema }: ParityRow) => {
      const schemaUtils = createSchemaUtils({ validator: testValidator }, rootSchema);
      const base = schemaUtils.retrieveSchema({ ...schema, if: undefined });
      return (getListedOptions(schema, base, {}, schemaUtils) ?? []).map(({ option: { value }, listed }) => ({
        value,
        listed,
        accepted: testValidator.isValid(schema, value, rootSchema),
      }));
    };
    it.each(READ_ROWS)('lists each option it accepts, reading $title', (row) => {
      const options = listing(row);
      expect(options.filter(({ listed, accepted }) => accepted && !listed)).toEqual([]);
      // A row that leaves nothing out no longer checks the keyword it is named for
      expect(options.some(({ listed }) => !listed)).toBe(true);
    });
    it.each(FALLBACK_ROWS)('lists every option beside $title', (row) => {
      const options = listing(row);
      expect(options).not.toEqual([]);
      expect(options.filter(({ listed }) => !listed)).toEqual([]);
    });
  });
}
