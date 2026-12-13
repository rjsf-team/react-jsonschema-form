import { createSchemaUtils } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import { customizeValidator as customizeValidator2020 } from '@rjsf/validator-ajv8/2020';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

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
    ['options that are null', [{ name: 'a', schema: {}, v6Options: null }]],
    ['options that are a list', [{ name: 'a', schema: {}, v7Options: [] }]],
  ])('refuses %s', (_, cases) => {
    expect(() => readCases(casesFile(cases))).toThrow('must hold an array of');
  });

  it('refuses two cases of one name', () => {
    const cases = ['a', 'b', 'a'].map((name) => ({ name, schema: {} }));
    expect(() => readCases(casesFile(cases))).toThrow('more than one case named "a"');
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

  it('tells an array item that is undefined from a null one', () => {
    const items = [undefined, null];
    const utils = { getRootSchema: () => schema, getDefaultFormState: () => ({ items }), retrieveSchema: () => ({}) };
    const api = {
      createSchemaUtils: () => utils,
      customizeValidator: () => ({ validateFormData: () => ({ errors: [] }) }),
    };
    expect(runCases(api, [{ name: 'a', schema }], 7)[0].defaults).toEqual({ items: ['$undefined', null] });
  });

  it('validates the data as JSON holds it, as `Form` does', () => {
    const utils = {
      getRootSchema: () => schema,
      getDefaultFormState: () => ({ n: [undefined], a: undefined }),
      retrieveSchema: () => ({}),
    };
    const validateFormData = vi.fn(() => ({ errors: [] }));
    const api = { createSchemaUtils: () => utils, customizeValidator: () => ({ validateFormData }) };
    runCases(api, [{ name: 'a', schema }], 6);
    expect(validateFormData.mock.calls).toStrictEqual([[{ n: [null] }, schema]]);
  });

  it("resolves each field's own `$ref`, as deep as the data", () => {
    const api = { createSchemaUtils, customizeValidator } as unknown as RjsfApi;
    const node = {
      type: 'object',
      properties: { name: { type: 'string' }, kids: { type: 'array', items: { $ref: '#/definitions/node' } } },
    };
    const root = { definitions: { node }, type: 'object', properties: { tree: { $ref: '#/definitions/node' } } };
    const formData = [{ tree: { kids: [{ name: 'a' }, { kids: [] }] } }];
    const [{ retrieved }] = runCases(api, [{ name: 'tree', schema: root, formData }], 7);
    const name = { type: 'string' };
    const field = (kids: object) => ({ type: 'object', properties: { name, kids: { type: 'array', ...kids } } });
    // The first kid's data has no `kids`, and the second's has none to go into
    const kids = [field({}), field({ items: [{ type: 'object' }] })];
    expect(retrieved).toEqual({ ...root, properties: { tree: field({ items: kids }) } });
  });

  it("resolves a tuple's own `$ref`s, by item, and `additionalItems` by the items past it", () => {
    const api = { createSchemaUtils, customizeValidator } as unknown as RjsfApi;
    const $ref = '#/definitions/a';
    const definitions = { a: { type: 'string' } };
    const root = { definitions, type: 'array', items: [{ $ref }, { $ref }], additionalItems: { $ref } };
    const [{ retrieved }] = runCases(api, [{ name: 'tuple', schema: root, formData: [['x', 'y', 'z']] }], 7);
    const a = { type: 'string' };
    expect(retrieved).toEqual({ definitions, type: 'array', items: [a, a], additionalItems: [a] });
  });

  it("validates a schema as its `$schema`'s draft, and gives the text of an error with no keyword", () => {
    const $schema = 'https://json-schema.org/draft/2020-12/schema';
    const schema = { $schema, type: 'array', prefixItems: [{ type: 'string' }] };
    const cases = [{ name: 'draft', schema, formData: [[1]] }];
    const api = {
      createSchemaUtils,
      customizeValidator: ({ AjvClass }: { AjvClass?: unknown }) =>
        AjvClass === '2020' ? customizeValidator2020() : customizeValidator(),
    } as unknown as RjsfApi;
    const errorsWith = (ajvClasses?: RjsfApi['ajvClasses']) => runCases({ ...api, ajvClasses }, cases, 7)[0].errors;
    expect(errorsWith({ [$schema]: '2020' })).toEqual([{ property: '.0', name: 'type' }]);
    expect(errorsWith()).toEqual([{ stack: expect.stringContaining($schema) }]);
  });

  it('gives a `$ref` v6 made absolute as the schema writes it', () => {
    const refsAt = (root: string, child: string) => ({
      $defs: { child: { $id: 'child', items: { $ref: child } } },
      anyOf: [{ $ref: root }],
    });
    const written = refsAt('#/$defs/child', '#/$defs/x');
    const root = refsAt('https://example.com/s#/$defs/child', 'https://example.com/child#/$defs/x');
    const utils = { getRootSchema: () => root, getDefaultFormState: () => ({}), retrieveSchema: () => root };
    const api = {
      createSchemaUtils: () => utils,
      customizeValidator: () => ({ validateFormData: () => ({ errors: [] }) }),
    };
    expect(runCases(api, [{ name: 'a', schema: written }], 6)[0].retrieved).toEqual(written);
  });

  it('finds no difference in a `$ref` the schema writes both with its `$id` and without', () => {
    const $id = 'https://example.com/s';
    const refs = (...written: string[]) => ({ $id, anyOf: written.map(($ref) => ({ $ref })) });
    const written = refs(`${$id}#/$defs/a`, '#/$defs/a');
    const retrievedFrom = (root: object, major: 6 | 7) => {
      const utils = { getRootSchema: () => root, getDefaultFormState: () => ({}), retrieveSchema: () => root };
      const api = {
        createSchemaUtils: () => utils,
        customizeValidator: () => ({ validateFormData: () => ({ errors: [] }) }),
      };
      return runCases(api, [{ name: 'a', schema: written }], major)[0].retrieved;
    };
    // v6 holds both as the one absolute `$ref`
    const v6 = retrievedFrom(refs(`${$id}#/$defs/a`, `${$id}#/$defs/a`), 6);
    expect(v6).toEqual(retrievedFrom(written, 7));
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
        v7Options: { defaultFormStateBehavior: {}, validator: 'not the one to use' },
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

it("removes an earlier run's report where a run fails", () => {
  const report = join(dir, 'rjsf-v7-diff.json');
  writeFileSync(report, '[]');
  const cli = join(import.meta.dirname, '../src/cli.ts');
  const { status, stderr } = spawnSync(process.execPath, [cli, 'v7-diff', 'missing.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  expect([status, stderr]).toEqual([1, expect.stringContaining('missing.json')]);
  expect(existsSync(report)).toBe(false);
});

// The link stands in for a name that differs only in case, which is the same file on macOS and Windows alone
it.each(['./rjsf-v7-diff.json', 'link.json'])("refuses a cases file that is the report's, given as %s", (name) => {
  const file = join(dir, 'rjsf-v7-diff.json');
  writeFileSync(file, '[]');
  symlinkSync(file, join(dir, 'link.json'));
  const cli = join(import.meta.dirname, '../src/cli.ts');
  const { status, stderr } = spawnSync(process.execPath, [cli, 'v7-diff', name], {
    cwd: dir,
    encoding: 'utf8',
  });
  expect([status, stderr]).toEqual([1, expect.stringContaining('give the cases file another name')]);
  expect(existsSync(file)).toBe(true);
});

it.each(['SIGINT', 'SIGHUP'] as const)(
  'removes its installs, and the .npmrc in them, on %s',
  async (signal) => {
    const [bin, temp] = ['bin', 'temp'].map((name) => join(dir, name));
    mkdirSync(bin);
    mkdirSync(temp);
    // Stands in for installs still running, which write their directory back if they outlive its removal. v7's takes
    // longer to stop than v6's
    const npm = `#!/bin/sh
case "$*" in
  *@6.11.1*) trap "exit 1" TERM ;;
  *) trap "sleep 1; exit 1" TERM; echo > "$TMPDIR/started" ;;
esac
for i in $(seq 200); do mkdir -p "$PWD/node_modules/$i"; sleep 0.01; done
`;
    writeFileSync(join(bin, 'npm'), npm, { mode: 0o755 });
    writeFileSync(join(dir, '.npmrc'), '//npm.example.com/:_authToken=secret\n');
    const cli = spawn(
      process.execPath,
      [join(import.meta.dirname, '../src/cli.ts'), 'v7-diff', casesFile([{ name: 'a', schema: {} }])],
      { cwd: dir, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: temp } },
    );
    await vi.waitFor(() => expect(existsSync(join(temp, 'started'))).toBe(true), { timeout: 10_000 });
    const exited = once(cli, 'exit');
    if (signal === 'SIGHUP') {
      // The terminal is gone, so writing the error to it fails and ends the process
      cli.stderr.destroy();
    }
    cli.kill(signal);
    // A second one, as `npx` passes on what the terminal sent already, while npm is still stopping
    await setTimeout(50);
    cli.kill(signal);
    expect(await exited).toEqual([1, null]);
    await setTimeout(200);
    expect(readdirSync(temp)).toEqual(['started']);
  },
  15_000,
);

it('stops and removes the other install where one fails, and says why it failed', () => {
  const [bin, temp] = ['bin', 'temp'].map((name) => join(dir, name));
  mkdirSync(bin);
  mkdirSync(temp);
  const npm = `#!/bin/sh
case "$*" in
  *@6.11.1*) sleep 0.3; echo "no v6 here" >&2; exit 1 ;;
esac
for i in $(seq 500); do sleep 0.01; done
echo > "$TMPDIR/finished"
`;
  writeFileSync(join(bin, 'npm'), npm, { mode: 0o755 });
  const { status, stderr } = spawnSync(
    process.execPath,
    [join(import.meta.dirname, '../src/cli.ts'), 'v7-diff', casesFile([{ name: 'a', schema: {} }])],
    { cwd: dir, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: temp }, encoding: 'utf8' },
  );
  expect([status, stderr]).toEqual([1, expect.stringContaining('no v6 here')]);
  expect(readdirSync(temp)).toEqual([]);
}, 15_000);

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
