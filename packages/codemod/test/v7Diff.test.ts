import { createSchemaUtils } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compareResults, readCases, v7Diff } from '../src/v7Diff.ts';
import { runCases } from '../src/v7DiffRunner.ts';
import type { CaseResult, DiffCase, RjsfApi } from '../src/v7DiffRunner.ts';

const result = (overrides: Partial<CaseResult>): CaseResult => ({
  name: 'case',
  sample: 0,
  defaults: {},
  retrieved: {},
  errors: [],
  ...overrides,
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'v7-diff-test-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function casesFile(cases: unknown) {
  const file = join(dir, 'cases.json');
  writeFileSync(file, JSON.stringify(cases));
  return file;
}

describe('compareResults', () => {
  it('finds nothing where both versions agree', () => {
    const same = result({ defaults: { a: [1, { b: 'x' }] } });
    expect(compareResults([same], [structuredClone(same)])).toEqual([]);
  });

  it('names each path that differs, as deep as both sides hold an object or array', () => {
    const v6 = result({
      defaults: { a: 1, list: [1, 2], nested: { b: 'x' } },
      errors: [{ property: 'n', name: 'required' }],
    });
    const v7 = result({ defaults: { a: 2, list: [1], nested: 'x', added: true }, errors: [] });
    expect(compareResults([v6], [v7])).toEqual([
      { name: 'case', sample: 0, part: 'defaults', path: '.a', v6: 1, v7: 2 },
      { name: 'case', sample: 0, part: 'defaults', path: '.list[1]', v6: 2, v7: undefined },
      { name: 'case', sample: 0, part: 'defaults', path: '.nested', v6: { b: 'x' }, v7: 'x' },
      { name: 'case', sample: 0, part: 'defaults', path: '.added', v6: undefined, v7: true },
      { name: 'case', sample: 0, part: 'errors', path: '', v6: { property: 'n', name: 'required' }, v7: undefined },
    ]);
  });

  it('names only the errors one version alone reports, wherever they sit in the list', () => {
    const a = { property: 'a', name: 'required' };
    const b = { property: 'b', name: 'type' };
    const c = { property: 'c', name: 'type' };
    expect(compareResults([result({ errors: [a, b, b] })], [result({ errors: [b, c] })])).toEqual([
      { name: 'case', sample: 0, part: 'errors', path: '', v6: a, v7: undefined },
      { name: 'case', sample: 0, part: 'errors', path: '', v6: b, v7: undefined },
      { name: 'case', sample: 0, part: 'errors', path: '', v6: undefined, v7: c },
    ]);
  });

  it('tells starting data that is undefined from null', () => {
    expect(compareResults([result({ defaults: undefined })], [result({ defaults: null })])).toEqual([
      { name: 'case', sample: 0, part: 'defaults', path: '', v6: undefined, v7: null },
    ]);
  });

  it('names only what a version threw, where either threw', () => {
    const thrown = result({ defaults: null, retrieved: null, thrown: 'bad $ref' });
    expect(compareResults([result({ defaults: { a: 1 } })], [thrown])).toEqual([
      { name: 'case', sample: 0, part: 'thrown', path: '', v6: undefined, v7: 'bad $ref' },
    ]);
  });

  it('tells an array from an object with the same keys', () => {
    expect(compareResults([result({ defaults: ['x'] })], [result({ defaults: { 0: 'x' } })])).toEqual([
      { name: 'case', sample: 0, part: 'defaults', path: '', v6: ['x'], v7: { 0: 'x' } },
    ]);
  });
});

describe('readCases', () => {
  it('reads cases that name a schema', () => {
    const cases = [{ name: 'a', schema: { type: 'string' }, formData: ['x'] }];
    expect(readCases(casesFile(cases))).toEqual(cases);
  });

  it.each([
    ['not an array', { name: 'a', schema: {} }],
    ['no name', [{ schema: {} }]],
    ['no schema', [{ name: 'a' }]],
    ['form data that is not a list', [{ name: 'a', schema: {}, formData: 'x' }]],
    ['an empty form data list', [{ name: 'a', schema: {}, formData: [] }]],
  ])('refuses %s', (_, cases) => {
    expect(() => readCases(casesFile(cases))).toThrow('must hold an array of');
  });
});

describe('runCases', () => {
  const schema = {
    type: 'object',
    properties: { a: { type: 'string', default: 'x' }, n: { type: 'number' } },
    required: ['n'],
    additionalProperties: { type: 'string' },
  };

  it('computes the defaults, the retrieved schema and the errors as JSON, without the symbol markers', () => {
    const api = { createSchemaUtils, customizeValidator } as unknown as RjsfApi;
    const [initial, withData] = runCases(api, [{ name: 'object', schema, formData: [undefined, { extra: 'e' }] }], 7);
    expect(initial).toEqual({
      name: 'object',
      sample: 0,
      defaults: { a: 'x' },
      retrieved: schema,
      errors: [{ property: 'n', name: 'required' }],
    });
    expect(withData.defaults).toEqual({ a: 'x', extra: 'e' });
    expect(withData.retrieved).toEqual({ ...schema, properties: { ...schema.properties, extra: { type: 'string' } } });
  });

  it('records what a sample threw and goes on to the next one', () => {
    const utils = { getRootSchema: () => schema, getDefaultFormState: () => undefined, retrieveSchema: () => ({}) };
    const createSchemaUtils = vi
      .fn(() => utils)
      .mockImplementationOnce(() => {
        throw new Error('bad $ref');
      });
    const api = { createSchemaUtils, customizeValidator: () => ({ validateFormData: () => ({ errors: [] }) }) };
    const results = runCases(api, [{ name: 'a', schema, formData: [1, 2] }], 7);
    expect(results).toEqual([
      { name: 'a', sample: 0, defaults: null, retrieved: null, errors: [], thrown: 'bad $ref' },
      { name: 'a', sample: 1, defaults: undefined, retrieved: {}, errors: [] },
    ]);
  });

  it("calls each major version's createSchemaUtils with its own arguments", () => {
    const utils = { getRootSchema: () => schema, getDefaultFormState: () => ({}), retrieveSchema: () => ({}) };
    const validator = { validateFormData: () => ({ errors: [] }) };
    const api = { createSchemaUtils: vi.fn(() => utils), customizeValidator: () => validator };
    const cases: DiffCase[] = [
      {
        name: 'a',
        schema,
        v6Options: { emptyObjectFields: 'skipDefaults' },
        v7Options: { defaultFormStateBehavior: {} },
      },
    ];
    runCases(api, cases, 6);
    runCases(api, cases, 7);
    expect(api.createSchemaUtils.mock.calls).toEqual([
      [validator, schema, { emptyObjectFields: 'skipDefaults' }],
      [{ validator, defaultFormStateBehavior: {} }, schema],
    ]);
  });

  it('validates each case against its own schema where two share an `$id`', () => {
    const api = { createSchemaUtils, customizeValidator } as unknown as RjsfApi;
    const of = (type: string) => ({ $id: 'https://example.com/s', type: 'object', properties: { b: { type } } });
    const cases = [
      { name: 'number', schema: of('number'), formData: [{ b: 'x' }] },
      { name: 'string', schema: of('string'), formData: [{ b: 'x' }] },
    ];
    expect(runCases(api, cases, 7).map(({ errors }) => errors)).toEqual([[{ property: '.b', name: 'type' }], []]);
  });
});

// Installs both versions from npm, so it runs only where asked: `RJSF_V7_DIFF_NPM=1 pnpm test`
it(
  "v7Diff installs each version and lists where they differ, as the guide's additionalItems entry describes",
  { skip: !process.env.RJSF_V7_DIFF_NPM, timeout: 300_000 },
  async () => {
    const schema = {
      type: 'array',
      default: [{}],
      items: { type: 'object', properties: { q: { type: 'number', default: 1 } } },
      additionalItems: { type: 'object', properties: { z: { type: 'number', default: 9 } } },
    };
    expect(await v7Diff(casesFile([{ name: 'additionalItems', schema }]))).toEqual([
      { name: 'additionalItems', sample: 0, part: 'defaults', path: '[0].z', v6: 9, v7: undefined },
      { name: 'additionalItems', sample: 0, part: 'defaults', path: '[0].q', v6: undefined, v7: 1 },
    ]);
  },
);
