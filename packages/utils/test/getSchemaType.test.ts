import { getSchemaType } from '../src/index.ts';

const cases: { schema: object; expected: string | undefined }[] = [
  {
    schema: { type: 'string' },
    expected: 'string',
  },
  {
    schema: { type: 'number' },
    expected: 'number',
  },
  {
    schema: { type: 'integer' },
    expected: 'integer',
  },
  {
    schema: { type: 'object' },
    expected: 'object',
  },
  {
    schema: { type: 'array' },
    expected: 'array',
  },
  {
    schema: { type: 'boolean' },
    expected: 'boolean',
  },
  {
    schema: { type: 'null' },
    expected: 'null',
  },
  {
    schema: { const: 'foo' },
    expected: 'string',
  },
  {
    schema: { const: 1 },
    expected: 'number',
  },
  {
    schema: { const: 0 },
    expected: 'number',
  },
  {
    schema: { const: false },
    expected: 'boolean',
  },
  {
    schema: { const: '' },
    expected: 'string',
  },
  {
    schema: { const: null },
    expected: 'null',
  },
  {
    schema: { type: ['string', 'null'] },
    expected: 'string',
  },
  {
    schema: { type: ['null', 'number'] },
    expected: 'number',
  },
  {
    schema: { type: ['integer', 'null'] },
    expected: 'integer',
  },
  {
    schema: { type: ['string', 'number'] },
    expected: 'string',
  },
  {
    schema: { type: ['number', 'string'] },
    expected: 'number',
  },
  {
    schema: { type: ['null', 'string', 'number'] },
    expected: 'string',
  },
  {
    schema: { type: ['null', 'object', 'string'] },
    expected: 'object',
  },
  {
    schema: { type: ['string', 'null', 'number'] },
    expected: 'string',
  },
  {
    schema: { type: ['null', 'foo', 'string'] },
    expected: 'string',
  },
  {
    schema: { type: ['null', 'foo'] },
    expected: 'foo',
  },
  {
    schema: { type: ['null'] },
    expected: 'null',
  },
  {
    schema: { type: ['null', 'null'] },
    expected: 'null',
  },
  {
    schema: { type: [] },
    expected: undefined,
  },
  {
    schema: { properties: {} },
    expected: 'object',
  },
  {
    schema: { additionalProperties: {} },
    expected: 'object',
  },
  {
    schema: { patternProperties: { '^foo': {} } },
    expected: 'object',
  },
  {
    schema: { enum: ['foo'] },
    expected: 'string',
  },
  {
    schema: {},
    expected: undefined,
  },
  {
    schema: { const: { $data: '1/email' } },
    expected: undefined,
  },
  {
    schema: { const: { $data: 1 } },
    expected: 'object',
  },
];

describe('getSchemaType()', () => {
  test.each(cases.map((c) => [c.expected, c.schema]))(
    `should correctly guess the type "%s" of a schema %j`,
    (expected, schema) => {
      expect(getSchemaType(schema)).toBe(expected);
    },
  );
});
