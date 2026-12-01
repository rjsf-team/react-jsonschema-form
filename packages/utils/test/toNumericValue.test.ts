import { numericWidgetStoresString, ratingStarValues, toNumericValue } from '../src/index.ts';
import type { RJSFSchema } from '../src/index.ts';

describe('toNumericValue()', () => {
  it.each([
    [3, 3],
    [0, 0],
    ['7', 7],
    [' 2.5 ', 2.5],
    ['-3', -3],
    ['+4', 4],
    ['.5', 0.5],
    ['5.', 5],
  ])('reads %j as a number', (value, expected) => {
    expect(toNumericValue(value)).toBe(expected);
  });

  it.each([
    [undefined],
    [null],
    [''],
    ['  '],
    ['abc'],
    ['0x3'],
    ['0b11'],
    ['0o7'],
    ['1e1'],
    ['Infinity'],
    ['-Infinity'],
    ['.'],
    ['1.2.3'],
    [false],
    [[]],
    [{}],
    [NaN],
    [Infinity],
  ])('reads %j as no number', (value) => {
    expect(toNumericValue(value)).toBeUndefined();
  });
});

describe('numericWidgetStoresString()', () => {
  it.each<{ schema: RJSFSchema; value: unknown; expected: boolean }>([
    { schema: { type: 'string' }, value: 3, expected: true },
    { schema: { type: ['string', 'null'] }, value: null, expected: true },
    { schema: { type: 'integer' }, value: '3', expected: false },
    { schema: { type: ['integer', 'string'] }, value: 3, expected: false },
    { schema: { type: ['number', 'string'] }, value: '3', expected: false },
    { schema: {}, value: '3', expected: true },
    { schema: {}, value: 3, expected: false },
    { schema: { enum: ['1', '2'] }, value: undefined, expected: true },
    { schema: { enum: [1, 2] }, value: '1', expected: false },
    { schema: { enum: ['1', 2] }, value: '1', expected: true },
    { schema: { enum: ['1', 2] }, value: undefined, expected: false },
    { schema: { enum: [] }, value: '1', expected: true },
    { schema: { enum: ['1', '2', null] }, value: undefined, expected: true },
    { schema: { enum: ['n/a', 1, 2] }, value: 'n/a', expected: false },
    { schema: { enum: [1, 2], const: 1 }, value: '1', expected: false },
    { schema: { type: ['string', 'number'], enum: ['1', '2'] }, value: undefined, expected: true },
    { schema: { type: ['string', 'integer'], enum: ['1', 2] }, value: '1', expected: false },
    { schema: { const: '1' }, value: undefined, expected: true },
    { schema: { const: 1 }, value: '1', expected: false },
    { schema: { type: 'integer', enum: ['1'] }, value: undefined, expected: false },
  ])('$schema holding $value', ({ schema, value, expected }) => {
    expect(numericWidgetStoresString(schema, value)).toBe(expected);
  });
});

describe('ratingStarValues()', () => {
  it.each<{ schema: RJSFSchema; stars: unknown; expected: number }>([
    { schema: {}, stars: 3, expected: 3 },
    { schema: {}, stars: '3', expected: 3 },
    { schema: {}, stars: 2.5, expected: 2 },
    { schema: {}, stars: 9, expected: 5 },
    { schema: {}, stars: 0, expected: 1 },
    { schema: {}, stars: undefined, expected: 5 },
    { schema: {}, stars: true, expected: 5 },
    { schema: { maximum: 3 }, stars: 5, expected: 3 },
    { schema: { maximum: 9 }, stars: 2, expected: 2 },
    { schema: { maximum: 9 }, stars: 7, expected: 5 },
    { schema: { maximum: 0.5 }, stars: 2, expected: 1 },
    { schema: { maximum: 0 }, stars: 3, expected: 1 },
    { schema: { maximum: -2 }, stars: 2, expected: 1 },
    { schema: { maximum: 3.7 }, stars: 5, expected: 3 },
    { schema: { minimum: 1, maximum: 3 }, stars: 5, expected: 3 },
    { schema: { minimum: 1.3, maximum: 2.3 }, stars: 5, expected: 2 },
    { schema: { minimum: 2 }, stars: 4, expected: 4 },
  ])('$schema with stars $stars', ({ schema, stars, expected }) => {
    expect(ratingStarValues(schema, stars)).toHaveLength(expected);
  });
  it.each<{ maximum: string; stars: unknown; expected: number }>([
    { maximum: '3', stars: 5, expected: 3 },
    { maximum: '0', stars: 3, expected: 1 },
    { maximum: '0.5', stars: 2, expected: 1 },
    { maximum: 'three', stars: 2, expected: 2 },
  ])('a string maximum of $maximum with stars $stars', ({ maximum, stars, expected }) => {
    // @ts-expect-error `maximum` is a number, but a schema that skips Ajv's meta-schema can hold a string
    expect(ratingStarValues({ maximum }, stars)).toHaveLength(expected);
  });

  it.each([
    ['a string that is not a number', '{"maximum": "abc"}'],
    ['a `$data` reference', '{"maximum": {"$data": "1/max"}}'],
    ['null', '{"maximum": null}'],
  ])('falls back to the `stars` option for a JSON schema `maximum` of %s', (_, json) => {
    const schema: RJSFSchema = JSON.parse(json);
    expect(ratingStarValues(schema, 3)).toHaveLength(3);
  });
  it('draws the bounds for a JSON schema `enum` of a `$data` reference, which lists no values', () => {
    const schema: RJSFSchema = JSON.parse('{"enum": {"$data": "1/allowed"}, "maximum": 3}');
    expect(ratingStarValues(schema, undefined)).toEqual([1, 2, 3]);
    expect(numericWidgetStoresString(schema, '3')).toBe(true);
  });
  it('reads a numeric string `minimum` and `maximum` from a JSON schema as their numbers', () => {
    const schema: RJSFSchema = JSON.parse('{"minimum": "1", "maximum": "3"}');
    expect(ratingStarValues(schema, 5)).toEqual([1, 2, 3]);
  });
  it.each<{ schema: RJSFSchema; expected: number[] }>([
    { schema: {}, expected: [1, 2, 3] },
    { schema: { minimum: 1.3, maximum: 3.3 }, expected: [1.3, 2.3, 3.3] },
    { schema: { minimum: 0.57 }, expected: [0.57, 1.57, 2.57] },
  ])('gives each star of $schema its value', ({ schema, expected }) => {
    expect(ratingStarValues(schema, 3)).toEqual(expected);
  });

  it.each<[RJSFSchema, number[]]>([
    [{}, [1, 2, 3, 4, 5]],
    [{ maximum: 5 }, [1, 2, 3, 4, 5]],
    [{ maximum: 3 }, [1, 2, 3]],
    [{ minimum: 0, maximum: 5 }, [0, 1, 2, 3, 4]],
    [{ minimum: 3, maximum: 5 }, [3, 4, 5]],
    [{ minimum: -2, maximum: 0 }, [-2, -1, 0]],
    [{ maximum: 0 }, [0]],
    [{ maximum: -1 }, [-1]],
    [{ maximum: 0.5 }, [0]],
    [{ exclusiveMaximum: 1 }, [0]],
    [{ exclusiveMaximum: 0.5 }, [0]],
    [{ exclusiveMinimum: 0, maximum: 5 }, [1, 2, 3, 4, 5]],
    [{ minimum: 1, exclusiveMaximum: 4 }, [1, 2, 3]],
    [{ minimum: 2, exclusiveMinimum: 2, maximum: 4 }, [3, 4]],
    [{ minimum: 1, exclusiveMinimum: 2, maximum: 9, exclusiveMaximum: 5 }, [3, 4]],
    [{ minimum: 0, maximum: 10, multipleOf: 2 }, [0, 2, 4, 6, 8]],
    [{ exclusiveMinimum: 0, multipleOf: 2 }, [2, 4, 6, 8, 10]],
    [{ maximum: 5, multipleOf: 2 }, [2, 4]],
    [{ maximum: 1, multipleOf: 2 }, [0]],
    [{ exclusiveMaximum: 2, multipleOf: 2 }, [0]],
    [{ minimum: 1, maximum: 5, multipleOf: 0.5 }, [1, 2, 3, 4, 5]],
    [{ minimum: 0.3, maximum: 3, multipleOf: 0.3 }, [0.3, 1.5, 2.7]],
    [{ type: 'integer', minimum: 1.5, maximum: 4 }, [2, 3, 4]],
    [{ type: 'integer', multipleOf: 0.5 }, [1, 2, 3, 4, 5]],
    [{ type: 'integer', multipleOf: 0.3, maximum: 7 }, [3, 6]],
    [{ type: 'integer', multipleOf: 0.0007 }, [7, 14, 21, 28, 35]],
    [{ type: 'integer', multipleOf: 0.0007, minimum: 10, maximum: 30 }, [14, 21, 28]],
    [{ type: 'integer', multipleOf: 0.0007, enum: [1, 7, 10, 14] }, [7, 14]],
    [{ type: 'integer', multipleOf: 1.0001 }, [10001, 20002, 30003, 40004, 50005]],
    [{ type: 'integer', multipleOf: 1 / 3 }, [1, 2, 3, 4, 5]],
    [{ type: 'integer', multipleOf: 1e-10 }, [1, 2, 3, 4, 5]],
    [{ type: 'integer', multipleOf: 2.5 }, [5, 10, 15, 20, 25]],
    [{ type: 'integer', multipleOf: Math.PI, maximum: 5 }, [0]],
    [{ type: 'integer', multipleOf: Number.MIN_VALUE }, [1, 2, 3, 4, 5]],
    [{ type: 'integer', multipleOf: 0 }, [1, 2, 3, 4, 5]],
    [{ type: 'number', minimum: 0.57, maximum: 2.57 }, [0.57, 1.57, 2.57]],
    [{ multipleOf: 0 }, [1, 2, 3, 4, 5]],
    [{ minimum: 3, maximum: 1 }, [3]],
    [{ type: ['integer', 'null'], minimum: 1.5, maximum: 4 }, [2, 3, 4]],
    [{ type: ['integer', 'number'], minimum: 1.5, maximum: 4 }, [1.5, 2.5, 3.5]],
    [{ type: 'integer', multipleOf: 0.003, maximum: 7 }, [3, 6]],
    [{ type: 'number', exclusiveMinimum: 4.2, maximum: 5 }, [5]],
    [{ multipleOf: 1e10, minimum: 0, maximum: 2e10 }, [0, 1e10, 2e10]],
    [{ multipleOf: 1e10, minimum: 1, maximum: 2e10 }, [1e10, 2e10]],
    [{ multipleOf: 1e10 }, [1e10, 2e10, 3e10, 4e10, 5e10]],
    [{ multipleOf: 2 }, [2, 4, 6, 8, 10]],
    [{ multipleOf: 0.3 }, [1.2, 2.4, 3.6, 4.8, 6]],
    [{ enum: [1, 2, 3] }, [1, 2, 3]],
    [{ enum: [1, 2, 3, 4, 5, 6], minimum: 2, exclusiveMaximum: 5 }, [2, 3, 4]],
    [{ enum: [1, 2, 3], exclusiveMinimum: 1 }, [2, 3]],
    [{ enum: [1, 2, 3, 4], multipleOf: 2 }, [2, 4]],
    [{ type: 'integer', enum: [1, 2.5, 3] }, [1, 3]],
    [{ type: 'string', enum: ['1', '2', '3'], minimum: 2 }, [1, 2, 3]],
    [{ enum: [1, 2], minimum: 3 }, [1]],
    [{ enum: [1, '1', 2] }, [1, 2]],
    [{ type: 'integer', enum: ['1', 2, 3] }, [2, 3]],
    [{ type: 'string', enum: [1, '2', '3'] }, [2, 3]],
    [{ type: ['string', 'number'], enum: ['1', 2] }, [2]],
    [{ type: ['string', 'number'], enum: ['1', '2'] }, [1, 2]],
    [{ type: 'integer', enum: [1, '1', 2], multipleOf: 2 }, [2]],
    [{ type: 'integer', enum: ['1', '2'] }, [1]],
    [{ enum: [1, 2, 3], const: 2 }, [2]],
    [{ enum: [8, 2, 4] }, [2, 4, 8]],
    [{ enum: ['1', '2'] }, [1, 2]],
    [{ enum: ['1', '2.0', 'x', null] }, [1]],
    [{ enum: ['1.0', '2.0'] }, [1]],
    [{ enum: [' 1', ' 2'] }, [1]],
    [{ type: 'string', enum: ['3.0', '4.0'] }, [3]],
    [{ const: '2.0' }, [2]],
    [{ enum: ['1.0', 2, 3] }, [2, 3]],
    [{ enum: [1, 2, 3, 4, 5, 6] }, [1, 2, 3, 4, 5]],
    [{ enum: ['low', 'high'] }, [1, 2, 3, 4, 5]],
    [{ const: 3 }, [3]],
  ])('draws stars of %j worth %j', (schema, expected) => {
    expect(ratingStarValues(schema, undefined)).toEqual(expected);
  });
});
