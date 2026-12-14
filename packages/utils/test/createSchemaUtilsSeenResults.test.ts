import { createSchemaUtils } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';
import { miniValidator } from './schema/graph/miniValidator.ts';

// Counted, so a test can tell a result handed back from one compared again with the last result
const comparisons = vi.hoisted(() => ({ count: 0 }));
vi.mock(import('../src/replaceEqualDeep.ts'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    default: <T>(prev: unknown, next: T, unchanged?: unknown): T => {
      comparisons.count += 1;
      return actual.default(prev, next, unchanged);
    },
  };
});

describe('SchemaUtils.retrieveSchema() for data alternating between the branches of a condition (#6063)', () => {
  const branched: RJSFSchema = {
    type: 'string',
    oneOf: [{ const: 'a' }, { const: 'b' }, { const: 'c' }],
    if: { const: 'a' },
    then: { minLength: 1 },
  };

  it('hands back the result of a branch it retrieved before without comparing it again', () => {
    const utils = createSchemaUtils({ validator: miniValidator() }, branched);
    const met = utils.retrieveSchema(branched, 'a');
    const unmet = utils.retrieveSchema(branched, 'b');
    expect(unmet).not.toEqual(met);
    comparisons.count = 0;

    expect(utils.retrieveSchema(branched, 'a')).toBe(met);
    expect(utils.retrieveSchema(branched, 'c')).toBe(unmet);
    expect(comparisons.count).toBe(0);
  });

  it('hands back each result of a field four conditions decide 16 ways without comparing it again (#6108)', () => {
    const values = Array.from({ length: 16 }, (_, value) => value);
    const thens: RJSFSchema[] = [{ minimum: 0 }, { maximum: 15 }, { title: 'Titled' }, { description: 'Described' }];
    const decided: RJSFSchema = {
      type: 'number',
      allOf: thens.map((then, bit) => ({
        if: { enum: values.filter((value) => Math.floor(value / 2 ** bit) % 2 === 1) },
        then,
      })),
    };
    const utils = createSchemaUtils({ validator: miniValidator() }, decided);
    const results = values.map((value) => utils.retrieveSchema(decided, value));
    expect(new Set(results.map((result) => JSON.stringify(result))).size).toBe(16);
    comparisons.count = 0;

    values.forEach((value, index) => expect(utils.retrieveSchema(decided, value)).toBe(results[index]));
    expect(comparisons.count).toBe(0);
  });

  it('compares a result afresh for another SchemaUtils', () => {
    createSchemaUtils({ validator: miniValidator() }, branched).retrieveSchema(branched, 'a');
    comparisons.count = 0;

    createSchemaUtils({ validator: miniValidator() }, branched).retrieveSchema(branched, 'a');
    expect(comparisons.count).toBe(1);
  });
});
