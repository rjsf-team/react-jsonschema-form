import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { run } from '../src/index.ts';
import { RAISED_TO } from '../src/v7/packageJson.ts';

let cwd: string;

function write(file: string, content: string) {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), content);
}
const read = (file: string) => readFileSync(join(cwd, file), 'utf8');

const V6 = "import Form from '@rjsf/core';\nexport const App = () => <Form liveValidate schema={{}} />;\n";
const V7 = "import Form from '@rjsf/core';\nexport const App = () => <Form liveValidate='onChange' schema={{}} />;\n";

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'rjsf-codemod-'));
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

describe('run()', () => {
  it('rewrites the files under a directory and reports each fix', () => {
    write('src/App.tsx', V6);
    const report = run({ paths: ['src'], cwd });
    expect(read('src/App.tsx')).toBe(V7);
    expect(report.entries).toEqual([
      {
        slug: 'live-validate-live-omit-booleans-removed',
        transform: 'form-props',
        status: 'fixed',
        file: join('src', 'App.tsx'),
        line: 2,
      },
    ]);
  });

  it('writes nothing with `dry`, and still reports', () => {
    write('src/App.tsx', V6);
    const report = run({ paths: ['src'], cwd, dry: true });
    expect(read('src/App.tsx')).toBe(V6);
    expect(report.dry).toBe(true);
    expect(report.entries).toHaveLength(1);
  });

  it('runs a file once when two paths reach it', () => {
    write('src/App.tsx', V6);
    expect(run({ paths: ['src', 'src/App.tsx'], cwd, dry: true }).entries).toHaveLength(1);
  });

  it('leaves v7 code as it is and reports nothing', () => {
    write('App.tsx', V7);
    expect(run({ paths: ['App.tsx'], cwd }).entries).toEqual([]);
    expect(read('App.tsx')).toBe(V7);
  });

  it('skips node_modules, dot directories, declarations and other file types', () => {
    for (const file of ['node_modules/pkg/index.jsx', '.cache/App.tsx', 'types.d.ts', 'notes.md']) {
      write(file, V6);
    }
    expect(run({ paths: ['.'], cwd }).entries).toEqual([]);
  });

  it('rewrites double-quoted files with double quotes', () => {
    write('App.jsx', V6.replaceAll("'", '"'));
    run({ paths: ['.'], cwd });
    expect(read('App.jsx')).toBe(V7.replaceAll("'", '"'));
  });

  it('keeps the formatting around what it changes: line endings, indentation and comments', () => {
    const v6 =
      "import Form from '@rjsf/core';\r\nconst stray = 1;\n" +
      'export const App = () => (\n\t<Form\n\t\t// off on purpose\n\t\tliveOmit={false}\n\t\tliveValidate\n\t\tonSubmit={() => {\n\t\t\tsave();\n\t\t}}\n\t/>\n);\n';
    write('App.tsx', v6);
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toBe(
      "import Form from '@rjsf/core';\r\nconst stray = 1;\n" +
        "export const App = () => (\n\t<Form\n\t\t// off on purpose\n\t\tliveValidate='onChange'\n\t\tonSubmit={() => {\n\t\t\tsave();\n\t\t}}\n\t/>\n);\n",
    );
  });

  it('counts quotes on string literals, not on apostrophes in JSX text', () => {
    write(
      'App.tsx',
      "import Form from \"@rjsf/core\";\nexport const App = () => <><p>Don't, can't, won't</p><Form liveValidate /></>;\n",
    );
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain('liveValidate="onChange"');
  });

  it('keeps a comment inside the braces of the value it rewrites', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = (props) => <><Form liveValidate={/* on */ true} /><Form {...props} liveOmit={/* off */ false} /></>;\n",
    );
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain("liveValidate={/* on */ 'onChange'}");
    expect(read('App.tsx')).toContain('liveOmit={/* off */ undefined}');
    // The spread may carry `extraErrors`, which is reported on every run
    expect(run({ paths: ['.'], cwd }).entries.map(({ status, slug }) => `${status} ${slug}`)).toEqual([
      'possible extra-errors-block-submit-by-default',
    ]);
  });

  it('keeps a comment on the prop it rewrites', () => {
    write('App.tsx', "import Form from '@rjsf/core';\nexport const App = () => <Form\n  // keep\n  liveValidate />;\n");
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain("// keep\n  liveValidate='onChange'");
  });

  it('leaves a string in braces alone', () => {
    write('App.tsx', "import Form from '@rjsf/core';\nexport const App = () => <Form liveValidate={'onBlur'} />;\n");
    expect(run({ paths: ['.'], cwd }).entries).toEqual([]);
  });

  it('reports a value it can’t read as possible, since it may already be a v7 one', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = ({ live }) => <Form liveValidate={live} />;\n",
    );
    const [entry] = run({ paths: ['.'], cwd }).entries;
    expect(entry).toMatchObject({ status: 'possible', line: 2 });
    expect(read('App.tsx')).toContain('liveValidate={live}');
  });

  it.each(["{live ? 'onChange' : undefined}", '{`onBlur`}', '{undefined}', "{'onBlur' as const}"])(
    'reports nothing for %s, which can only be a string or undefined',
    (value) => {
      write(
        'App.tsx',
        `import Form from '@rjsf/core';\nexport const App = ({ live, event }) => <Form liveValidate=${value} />;\n`,
      );
      expect(run({ paths: ['.'], cwd }).entries).toEqual([]);
    },
  );

  it('reports a value it can’t read on a component it can’t trace, pointing at --form', () => {
    write(
      'App.tsx',
      "import { x } from '@rjsf/utils';\nimport AppForm from './AppForm';\nexport const App = ({ live }) => <AppForm liveValidate={live} />;\n",
    );
    const [entry] = run({ paths: ['.'], cwd }).entries;
    expect(entry).toMatchObject({ status: 'possible', line: 3 });
    expect(entry.note).toContain('pass --form if it is one');
  });

  it('removes a false one before a spread, which wins over it anyway', () => {
    write('App.tsx', "import Form from '@rjsf/core';\nexport const App = (p) => <Form liveOmit={false} {...p} />;\n");
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain('<Form {...p} />');
  });

  it('removes a comment after a removed prop on its line, and flags a directive above it', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = () => (\n  <Form\n    liveOmit={false} // keep it off\n    // eslint-disable-next-line no-deprecated\n    liveValidate={false}\n    schema={{}}\n  />\n);\n",
    );
    const { entries } = run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toBe(
      "import Form from '@rjsf/core';\nexport const App = () => (\n  <Form\n    // eslint-disable-next-line no-deprecated\n    schema={{}}\n  />\n);\n",
    );
    expect(entries.map(({ status, line }) => `${status} ${line}`)).toEqual(['fixed 4', 'fixed 6', 'flagged 6']);
  });

  it.each([
    ['a -disable-line one on the line before', '    schema={{}} // eslint-disable-line no-x\n    liveOmit={false}\n'],
    ['one above a line that keeps code', '    // eslint-disable-next-line no-x\n    liveOmit={false} schema={{}}\n'],
  ])('flags no directive for %s, which still governs the line it did', (_, attributes) => {
    write('App.tsx', `import Form from '@rjsf/core';\nexport const App = () => (\n  <Form\n${attributes}  />\n);\n`);
    expect(run({ paths: ['.'], cwd }).entries.map(({ status }) => status)).toEqual(['fixed']);
  });

  it.each([
    [
      'a dropped prop',
      '    // eslint-disable-next-line @typescript-eslint/no-deprecated\n    removeEmptyOptionalObjects\n',
      ['fixed 5', 'flagged 5'],
    ],
    [
      'two props removed from one line',
      '    // @ts-ignore\n    liveValidate={false} liveOmit={false}\n',
      ['fixed 5', 'fixed 5', 'flagged 5'],
    ],
    [
      'props removed into the next line',
      '    // @ts-ignore\n    liveValidate={false}\n    liveOmit={false} schema={{}}\n',
      ['fixed 5', 'flagged 5', 'fixed 6'],
    ],
  ])('flags a directive above %s whose line goes', (_, attributes, expected) => {
    write(
      'App.tsx',
      `import Form from '@rjsf/core';\nexport const App = () => (\n  <Form\n${attributes}    schema={{}}\n  />\n);\n`,
    );
    expect(run({ paths: ['.'], cwd }).entries.map(({ status, line }) => `${status} ${line}`)).toEqual(expected);
  });

  it('flags a directive above the last prop, whose line keeps only the closing />', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = () => (\n  <Form\n    schema={{}}\n    // eslint-disable-next-line @typescript-eslint/no-deprecated\n    removeEmptyOptionalObjects />\n);\n",
    );
    expect(run({ paths: ['.'], cwd }).entries.map(({ status, line }) => `${status} ${line}`)).toEqual([
      'fixed 6',
      'flagged 6',
    ]);
  });

  it('quotes a new attribute value as the file quotes its attribute values', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nimport a from 'a';\nexport const App = () => <Form className=\"x\" liveValidate />;\n",
    );
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain('liveValidate="onChange"');
  });

  it('reports a directory it can’t read and goes on', ({ skip }) => {
    // chmod can't lock root out of a directory, and does nothing on Windows
    skip(process.platform === 'win32' || process.getuid?.() === 0);
    write('src/App.tsx', V6);
    mkdirSync(join(cwd, 'src/locked'));
    chmodSync(join(cwd, 'src/locked'), 0o000);
    try {
      const report = run({ paths: ['src'], cwd });
      expect(read('src/App.tsx')).toBe(V7);
      expect(report.errors).toEqual([{ file: join('src', 'locked'), message: expect.stringContaining('EACCES') }]);
    } finally {
      chmodSync(join(cwd, 'src/locked'), 0o755);
    }
  });

  it('removes a false one', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = () => <Form liveOmit={false} schema={{}} />;\n",
    );
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain('<Form schema={{}} />');
  });

  it('writes undefined for a false one beside a spread, which may carry the prop', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = (props) => <Form {...props} liveOmit={false} />;\n",
    );
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain('<Form {...props} liveOmit={undefined} />');
    // The spread may carry `extraErrors`, which is reported on every run
    expect(run({ paths: ['.'], cwd }).entries.map(({ status, slug }) => `${status} ${slug}`)).toEqual([
      'possible extra-errors-block-submit-by-default',
    ]);
  });

  describe('the run-time check', () => {
    it('names the warnings of what it flags, once each, but not of what it fixed', () => {
      write(
        'src/App.tsx',
        "import Form from '@rjsf/core';\nexport const A = () => <AppForm extraErrorsBlockSubmit removeEmptyOptionalObjects />;\n" +
          'export const B = () => <Form liveValidate schema={{}} />;\n',
      );
      const report = run({ paths: ['src'], cwd, dry: true });
      expect(report.entries.map(({ slug, status, warning }) => [slug, status, warning])).toEqual([
        ['extra-errors-block-submit-by-default', 'flagged', ['removed-form-prop']],
        ['remove-empty-optional-objects-removed', 'flagged', ['removed-form-prop']],
        ['live-validate-live-omit-booleans-removed', 'fixed', undefined],
      ]);
      expect(report.runtimeCheck).toEqual({
        ids: ['removed-form-prop'],
        snippet: "import { setWarningOptions } from '@rjsf/utils';\nsetWarningOptions({ throwOn: ['migration'] });",
      });
    });

    it('names a warning only where the flagged code is what it watches', () => {
      write(
        'src/App.tsx',
        [
          "import { shouldRender, removeOptionalEmptyObjects, retrieveSchema, createSchemaUtils } from '@rjsf/utils';",
          'export const a = [shouldRender, removeOptionalEmptyObjects];',
          'export const c = retrieveSchema(getValidator(), {});',
          'export const d = createSchemaUtils(validator, {}).doesSchemaUtilsDiffer(validator, {});',
          'export const e = { computeSkipPopulate: (v: unknown) => !!v };',
          "export const uiSchema = { 'ui:globalOptions': { myOwnKey: true } };",
        ].join('\n'),
      );
      const { entries, runtimeCheck } = run({ paths: ['src'], cwd, dry: true });
      expect(entries.filter(({ warning }) => warning).map(({ line, warning }) => [line, warning])).toEqual([
        [4, ['create-schema-utils-validator-arg']],
      ]);
      expect(entries.length).toBeGreaterThan(1);
      expect(runtimeCheck?.ids).toEqual(['create-schema-utils-validator-arg']);
    });

    it('names the antd span warning only where a span may be over 12', () => {
      write(
        'src/App.tsx',
        "import Form from '@rjsf/antd';\nexport const uiSchema = { 'ui:layoutGrid': { 'ui:row': [" +
          "{ 'ui:col': { span: 8, children: ['a'] } }, { 'ui:col': { span: 24, children: ['b'] } }, " +
          "{ 'ui:col': { span: width, children: ['c'] } }] } };\n",
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true, theme: 'antd' });
      expect(entries.map(({ slug, note, warning }) => [slug, note?.split(';')[0], warning])).toEqual([
        ['antd-grid-span-counts-twelfths', 'a `span` now counts twelfths of a row', undefined],
        [
          'antd-grid-span-counts-twelfths',
          'a `span` now counts twelfths of a row, so halve this one written for antd’s 24 columns',
          ['antd-span-twelfths'],
        ],
        ['antd-grid-span-counts-twelfths', 'a `span` now counts twelfths of a row', ['antd-span-twelfths']],
      ]);
    });

    it('names the ui:rootFieldId warning only on a uiSchema with no field key above it', () => {
      write(
        'src/App.tsx',
        "import Form from '@rjsf/core';\nexport const uiSchema = { 'ui:rootFieldId': 'a', " +
          "address: { 'ui:rootFieldId': 'b' } };\nexport const props = { uiSchema: { 'ui:rootFieldId': 'c' } };\n",
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      expect(
        entries.filter(({ slug }) => slug === 'ui-root-field-id-removed').map(({ line, warning }) => [line, warning]),
      ).toEqual([
        [2, ['ui-root-field-id-removed']],
        [2, undefined],
        [3, ['ui-root-field-id-removed']],
      ]);
    });

    it('names no warning where the flagged code may change behaviour without setting one off', () => {
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          "export const uiSchema = { address: { 'ui:globalOptions': { widget: 'textarea', definitions: {} } } };",
          'export const A = (props) => <Form extraErrors={errors} {...props} />;',
          'export const B = () => <button onClick={() => save().then(ref.current.reset)} />;',
          "export const root = { 'ui:globalOptions': { widget: 'textarea' } };",
        ].join('\n'),
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      expect(entries.map(({ line, warning }) => [line, warning])).toEqual([
        [2, undefined],
        [2, undefined],
        [3, undefined],
        [4, undefined],
        [5, ['global-option-not-read']],
      ]);
    });

    it('names no root uiSchema warning on a grid cell or a tuple’s `items` entry', () => {
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          "export const grid = { 'ui:layoutGrid': { 'ui:row': [{ name: 'a', 'ui:rootFieldId': 'x', 'ui:globalOptions': { widget: 'textarea' } }] } };",
          "export const tuple = { items: [{ 'ui:rootFieldId': 'y', 'ui:globalOptions': { widget: 'textarea' } }] };",
        ].join('\n'),
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      expect(
        entries
          .filter(
            ({ slug }) => slug === 'ui-root-field-id-removed' || slug === 'ui-global-options-hold-only-global-options',
          )
          .map(({ line, warning }) => [line, warning]),
      ).toEqual([
        [2, undefined],
        [2, undefined],
        [3, undefined],
        [3, undefined],
      ]);
    });

    it('names a root uiSchema warning on a variable or a branch only where it may be the root', () => {
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          "const fieldUi = { 'ui:rootFieldId': 'a' };",
          'export const one = { address: fieldUi };',
          "const cell = { name: 'a', 'ui:rootFieldId': 'b' };",
          "export const two = { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [cell] } };",
          "export const three = { address: readonly ? { 'ui:rootFieldId': 'c' } : {} };",
          "const rootUi = { 'ui:rootFieldId': 'd' };",
          'export const A = () => <Form uiSchema={rootUi} />;',
          "export const props = { uiSchema: readonly && { 'ui:rootFieldId': 'e' } };",
          "export const exported = { 'ui:rootFieldId': 'f' };",
          "const step = { 'ui:rootFieldId': 'g' };",
          'const steps = [step];',
          'export const B = () => <Form uiSchema={steps[0]} />;',
          "const rowCell = { name: 'a', 'ui:rootFieldId': 'h' };",
          'const row = [rowCell];',
          "export const four = { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': row } };",
          "const wizard = [{ 'ui:rootFieldId': 'i' }];",
          'export const C = () => <Form uiSchema={wizard[0]} />;',
        ].join('\n'),
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      expect(
        entries.filter(({ slug }) => slug === 'ui-root-field-id-removed').map(({ line, warning }) => [line, warning]),
      ).toEqual([
        [2, undefined],
        [4, undefined],
        [6, undefined],
        [7, ['ui-root-field-id-removed']],
        [9, ['ui-root-field-id-removed']],
        [10, ['ui-root-field-id-removed']],
        [11, ['ui-root-field-id-removed']],
        [14, undefined],
        [17, ['ui-root-field-id-removed']],
      ]);
    });

    it('names no root uiSchema warning on an option’s uiSchema, a spread into a field’s, or a key or type sharing a name', () => {
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          "const optionUi = { 'ui:rootFieldId': 'a' };",
          'export const one = { anyOf: [optionUi, {}] };',
          "export const two = { address: { oneOf: [{ 'ui:rootFieldId': 'b' }] } };",
          "const fieldBase = { 'ui:rootFieldId': 'c' };",
          "export const three = { address: { ...fieldBase, 'ui:help': 'Street' } };",
          "const address = { 'ui:rootFieldId': 'd' };",
          'export const four = { address };',
          'export interface FormData { address?: string }',
          'export type AddressUi = typeof address;',
          'export class C { address = 1; }',
          'export enum E { address }',
          'export interface I { m(address: string): void }',
          'address: { break address; }',
          "const rootBase = { 'ui:rootFieldId': 'e' };",
          'export const A = () => <Form uiSchema={{ ...rootBase }} />;',
          'export function f(address: string): void;',
          'export function f(value: string) {}',
          'declare function g(address: string): void;',
          'export abstract class D { abstract m(address: string): void; [address: string]: unknown }',
        ].join('\n'),
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      expect(
        entries.filter(({ slug }) => slug === 'ui-root-field-id-removed').map(({ line, warning }) => [line, warning]),
      ).toEqual([
        [2, undefined],
        [4, undefined],
        [5, undefined],
        [7, undefined],
        [15, ['ui-root-field-id-removed']],
      ]);
    });

    it('names no root uiSchema warning on a field’s uiSchema whose keys the file reads or sets', () => {
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          "const address = { 'ui:rootFieldId': 'a' };",
          "address['ui:help'] = 'Street';",
          'export const uiSchema = { address };',
          "const contact = { 'ui:rootFieldId': 'b' };",
          'export const ui2 = { contact };',
          "export const hasHelp = Boolean((contact as { 'ui:help'?: string })?.['ui:help']);",
          "const steps = [{ 'ui:rootFieldId': 'c' }];",
          'export const A = () => <Form uiSchema={steps[0]} />;',
          "const pages = [{ 'ui:rootFieldId': 'd' }];",
          'const shown = pages;',
          'export const B = () => <Form uiSchema={shown[0]} />;',
        ].join('\n'),
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      expect(
        entries.filter(({ slug }) => slug === 'ui-root-field-id-removed').map(({ line, warning }) => [line, warning]),
      ).toEqual([
        [2, undefined],
        [5, undefined],
        [8, ['ui-root-field-id-removed']],
        [10, ['ui-root-field-id-removed']],
      ]);
    });

    it('reads the options a `?:` or `&&` may give', () => {
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          "export const uiSchema = { 'ui:globalOptions': readonly ? { widget: 'textarea' } : {} };",
          "export const field = { address: { 'ui:globalOptions': readonly && { widget: 'textarea' } } };",
        ].join('\n'),
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      expect(
        entries
          .filter(({ slug }) => slug === 'ui-global-options-hold-only-global-options')
          .map(({ line, warning }) => [line, warning]),
      ).toEqual([
        [2, ['global-option-not-read']],
        [3, undefined],
      ]);
    });

    it('is left out where no flag has a warning', () => {
      write('src/App.tsx', V6);
      expect(run({ paths: ['src'], cwd, dry: true })).not.toHaveProperty('runtimeCheck');
    });
  });

  describe('which components are a Form', () => {
    it('traces a theme’s Form and the result of withTheme()', () => {
      write(
        'App.tsx',
        "import { Form as MuiForm } from '@rjsf/mui';\nimport { withTheme } from '@rjsf/core';\nconst Themed = withTheme({});\n" +
          'export const App = () => <><MuiForm liveValidate /><Themed liveOmit /></>;\n',
      );
      expect(run({ paths: ['.'], cwd }).entries.map(({ status }) => status)).toEqual(['fixed', 'fixed']);
    });

    it('traces a default import written as a named one', () => {
      write(
        'App.tsx',
        "import { default as CoreForm } from '@rjsf/core';\nexport const App = () => <CoreForm liveValidate />;\n",
      );
      expect(run({ paths: ['.'], cwd }).entries).toMatchObject([{ status: 'fixed' }]);
    });

    it('flags a Form reached through a namespace, and fixes it when `forms` names it with its dot', () => {
      write('App.tsx', "import * as Mui from '@rjsf/mui';\nexport const App = () => <Mui.Form liveValidate />;\n");
      expect(run({ paths: ['.'], cwd, dry: true }).entries).toMatchObject([{ status: 'flagged' }]);
      expect(run({ paths: ['.'], cwd, forms: ['Mui.Form'] }).entries).toMatchObject([{ status: 'fixed' }]);
    });

    it('flags the app’s own wrapper, and fixes it when named with `forms`', () => {
      write(
        'App.tsx',
        "import { getUiOptions } from '@rjsf/utils';\nimport AppForm from './AppForm';\nexport const App = () => <AppForm liveValidate />;\n",
      );
      expect(run({ paths: ['.'], cwd, dry: true }).entries).toMatchObject([{ status: 'flagged' }]);
      expect(run({ paths: ['.'], cwd, forms: ['AppForm'] }).entries).toMatchObject([{ status: 'fixed' }]);
    });

    it('leaves another component alone in a file that imports nothing from @rjsf, whatever `forms` names', () => {
      write('App.tsx', "import Other from 'other';\nexport const App = () => <Other liveValidate />;\n");
      expect(run({ paths: ['.'], cwd, forms: ['AppForm'] }).entries).toEqual([]);
    });

    it('leaves a file that imports nothing from @rjsf alone', () => {
      write('App.tsx', "import Other from 'other';\nexport const App = () => <Other liveValidate />;\n");
      expect(run({ paths: ['.'], cwd }).entries).toEqual([]);
    });

    it('traces the result of a theme’s generateForm(), and hints it when exported', () => {
      write(
        'App.tsx',
        "import { generateForm } from '@rjsf/mui';\nexport const AppForm = generateForm<Data>();\n" +
          'export const App = () => <AppForm liveValidate />;\n',
      );
      const report = run({ paths: ['.'], cwd });
      expect(report.entries).toMatchObject([{ status: 'fixed' }]);
      expect(report.formHints).toEqual([{ file: 'App.tsx', name: 'AppForm' }]);
    });

    it('doesn’t trace a generateForm() that comes from elsewhere', () => {
      write(
        'App.tsx',
        "import { getUiOptions } from '@rjsf/utils';\nimport { generateForm } from './forms';\nconst F = generateForm();\n" +
          'export const App = () => <F liveValidate />;\n',
      );
      expect(run({ paths: ['.'], cwd, dry: true }).entries).toMatchObject([{ status: 'flagged' }]);
    });

    it('lists the names a file exports a Form under', () => {
      write(
        'forms.ts',
        "import Form, { withTheme } from '@rjsf/core';\nexport const AppForm = withTheme({});\nconst Other = withTheme({});\n" +
          "export { Other as OtherForm };\nexport { default as MuiForm } from '@rjsf/mui';\nexport default Form;\n",
      );
      expect(run({ paths: ['.'], cwd }).formHints).toEqual(
        ['AppForm', 'OtherForm', 'MuiForm', 'default'].map((name) => ({ file: 'forms.ts', name })),
      );
    });

    it('lists the Form that `export *` passes on from a theme, and nothing for core, whose Form is its default', () => {
      write('theme.ts', "export * from '@rjsf/mui';\n");
      write('core.ts', "export * from '@rjsf/core';\n");
      expect(run({ paths: ['.'], cwd }).formHints).toEqual([{ file: 'theme.ts', name: 'Form' }]);
    });

    it('lists the dotted Form that `export * as` passes on from a theme', () => {
      write('theme.ts', "export * as Mui from '@rjsf/mui';\n");
      write('core.ts', "export * as Core from '@rjsf/core';\n");
      expect(run({ paths: ['.'], cwd }).formHints).toEqual([{ file: 'theme.ts', name: 'Mui.Form' }]);
    });

    it('lists a default export of withTheme()', () => {
      write('AppForm.ts', "import { withTheme as themed } from '@rjsf/core';\nexport default themed({});\n");
      expect(run({ paths: ['.'], cwd }).formHints).toEqual([{ file: 'AppForm.ts', name: 'default' }]);
    });
  });

  describe('the theme', () => {
    it('comes from the package.json nearest each file', () => {
      write(
        'package.json',
        JSON.stringify({ dependencies: { '@rjsf/core': '^6', '@rjsf/utils': '^6', '@rjsf/validator-ajv8': '^6' } }),
      );
      write('apps/admin/package.json', JSON.stringify({ dependencies: { '@rjsf/mui': '^6' } }));
      write(
        'apps/both/package.json',
        JSON.stringify({ dependencies: { '@rjsf/mui': '^6' }, devDependencies: { '@rjsf/antd': '^6' } }),
      );
      for (const file of ['src/a.ts', 'apps/admin/src/a.ts', 'apps/both/a.ts']) {
        write(file, '');
      }
      expect(run({ paths: ['.'], cwd }).themes).toEqual(
        expect.arrayContaining([
          { theme: 'core', from: 'package.json' },
          { theme: 'mui', from: join('apps', 'admin', 'package.json') },
          { theme: null, from: join('apps', 'both', 'package.json') },
        ]),
      );
    });

    it('skips a package.json that names no @rjsf package, and reads peerDependencies', () => {
      write('package.json', JSON.stringify({ peerDependencies: { '@rjsf/core': '^6', '@rjsf/antd': '^6' } }));
      write('src/package.json', JSON.stringify({ type: 'module', devDependencies: { '@rjsf/codemod': '^7' } }));
      write('src/a.ts', '');
      expect(run({ paths: ['src'], cwd }).themes).toEqual([{ theme: 'antd', from: 'package.json' }]);
    });

    it('skips a package.json that names only utils or a validator', () => {
      write('package.json', JSON.stringify({ dependencies: { '@rjsf/mui': '^6' } }));
      write(
        'shared/package.json',
        JSON.stringify({ dependencies: { '@rjsf/utils': '^6', '@rjsf/validator-ajv8': '^6' } }),
      );
      write('shared/a.ts', '');
      expect(run({ paths: ['shared'], cwd }).themes).toEqual([{ theme: 'mui', from: 'package.json' }]);
    });

    it('skips a package.json it can’t parse, and still transforms the files under it', () => {
      write('package.json', JSON.stringify({ dependencies: { '@rjsf/mui': '^6' } }));
      write('src/package.json', '{ "name": "broken", }');
      write('src/App.tsx', V6);
      const report = run({ paths: ['src'], cwd });
      expect(report.errors).toEqual([]);
      expect(report.themes).toEqual([{ theme: 'mui', from: 'package.json' }]);
      expect(read('src/App.tsx')).toBe(V7);
    });

    it('is the `theme` option when given', () => {
      write('package.json', JSON.stringify({ dependencies: { '@rjsf/mui': '^6' } }));
      write('a.ts', '');
      expect(run({ paths: ['.'], cwd, theme: 'antd' }).themes).toEqual([{ theme: 'antd', from: 'option' }]);
    });

    it('drops the scope from a `theme` option given as a package name', () => {
      write('a.ts', '');
      expect(run({ paths: ['.'], cwd, theme: '@rjsf/mui' }).themes).toEqual([{ theme: 'mui', from: 'option' }]);
    });
  });

  it('reports a file that doesn’t parse and goes on', () => {
    write('a.tsx', "import Form from '@rjsf/core';\nconst = ;");
    write('b.tsx', V6);
    const report = run({ paths: ['.'], cwd });
    expect(report.errors).toMatchObject([{ file: 'a.tsx' }]);
    expect(report.entries).toHaveLength(1);
  });

  it('skips a symlinked directory, even one named like a source file', () => {
    write('shared/App.tsx', V6);
    write('src/App.tsx', V6);
    symlinkSync(join(cwd, 'shared'), join(cwd, 'src/shared'));
    symlinkSync(join(cwd, 'shared'), join(cwd, 'src/vendor.js'));
    const report = run({ paths: ['src'], cwd });
    expect(report.errors).toEqual([]);
    expect(report.entries.map(({ file }) => file)).toEqual([join('src', 'App.tsx')]);
    expect(read('shared/App.tsx')).toBe(V6);
  });

  it('reports a file it can’t read and goes on', () => {
    symlinkSync(join(cwd, 'missing.tsx'), join(cwd, 'a.tsx'));
    write('b.tsx', V6);
    const report = run({ paths: ['.'], cwd });
    expect(report.errors).toMatchObject([{ file: 'a.tsx' }]);
    expect(read('b.tsx')).toBe(V7);
  });

  it('doesn’t parse a file that names no @rjsf package', () => {
    write('a.tsx', 'const = ;');
    expect(run({ paths: ['.'], cwd }).errors).toEqual([]);
  });

  it('rejects a transform it doesn’t have', () => {
    expect(() => run({ paths: ['.'], cwd, only: ['nope'] })).toThrow('Unknown transform nope');
  });

  describe('package-json', () => {
    const PACKAGE_V6 = '{ "dependencies": { "@rjsf/core": "^6.0.0", "react-dom": "^19.2.0" } }\n';
    const PACKAGE_V7 = `{ "dependencies": { "@rjsf/core": "${RAISED_TO}", "react-dom": "^19.2.0" } }\n`;

    it('reads the project files under a path and those of the nearest package.json above it, not its subfolders', () => {
      write('package.json', PACKAGE_V6);
      write('.nvmrc', '20\n');
      write('index.html', '<script src="https://unpkg.com/@rjsf/core/dist/core.umd.js"></script>\n');
      write('docs/index.html', '<script src="https://unpkg.com/@rjsf/core/dist/core.umd.js"></script>\n');
      write('src/App.tsx', V6);
      const report = run({ paths: ['src'], cwd });
      expect(read('package.json')).toBe(PACKAGE_V7);
      expect(read('src/App.tsx')).toBe(V7);
      expect(report.transforms).toContain('package-json');
      expect(report.entries.map(({ file, transform }) => `${file} ${transform}`).toSorted()).toEqual([
        '.nvmrc package-json',
        'index.html package-json',
        'package.json package-json',
        `${join('src', 'App.tsx')} form-props`,
      ]);
    });

    it('reads a package.json in a subfolder of a path', () => {
      write('packages/app/package.json', PACKAGE_V6);
      run({ paths: ['.'], cwd });
      expect(read('packages/app/package.json')).toBe(PACKAGE_V7);
    });

    it('runs alone with --only, and is left out by an --only that doesn’t name it', () => {
      write('package.json', PACKAGE_V6);
      write('App.tsx', V6);
      run({ paths: ['.'], cwd, only: ['form-props'] });
      expect(read('package.json')).toBe(PACKAGE_V6);
      run({ paths: ['.'], cwd, only: ['package-json'] });
      expect(read('package.json')).toBe(PACKAGE_V7);
      expect(read('App.tsx')).toBe(V7);
    });

    it('reads no source file when --only names it alone', () => {
      write('package.json', PACKAGE_V6);
      write('App.tsx', `${V6}\nconst broken = ;\n`);
      const report = run({ paths: ['.'], cwd, only: ['package-json'] });
      expect(report.errors).toEqual([]);
      expect(read('package.json')).toBe(PACKAGE_V7);
    });

    it('reports a project directory it can’t list and goes on', ({ skip }) => {
      // chmod can't lock root out of a directory, and does nothing on Windows
      skip(process.platform === 'win32' || process.getuid?.() === 0);
      write('app/package.json', PACKAGE_V6);
      write('app/src/App.tsx', V6);
      // Searchable but not listable, so its package.json is found and its files can't be listed
      chmodSync(join(cwd, 'app'), 0o311);
      try {
        const report = run({ paths: ['app/src'], cwd });
        expect(read('app/src/App.tsx')).toBe(V7);
        expect(report.errors).toEqual([{ file: 'app', message: expect.stringContaining('EACCES') }]);
      } finally {
        chmodSync(join(cwd, 'app'), 0o755);
      }
    });

    it('writes nothing with `dry`, and reports the raise it would make', () => {
      write('package.json', PACKAGE_V6);
      const report = run({ paths: ['.'], cwd, dry: true });
      expect(read('package.json')).toBe(PACKAGE_V6);
      expect(report.entries).toMatchObject([
        { file: 'package.json', status: 'fixed', slug: 'every-rjsf-package-moves-to-7-together' },
      ]);
    });

    it('searches no higher than cwd, so it never changes a package.json outside it', () => {
      write('package.json', PACKAGE_V6);
      write('proj/src/App.tsx', V6);
      run({ paths: ['src'], cwd: join(cwd, 'proj') });
      expect(read('package.json')).toBe(PACKAGE_V6);
      expect(read('proj/src/App.tsx')).toBe(V7);
    });

    it('also reads the workspace root above the nearest package.json, where the overrides are', () => {
      write('package.json', '{ "workspaces": ["packages/*"], "overrides": { "@rjsf/core": "6.11.1" } }\n');
      write('.nvmrc', '20\n');
      write('packages/app/package.json', PACKAGE_V6);
      write('packages/app/src/App.tsx', V6);
      write('packages/other/package.json', PACKAGE_V6);
      const report = run({ paths: ['packages/app/src'], cwd });
      expect(read('package.json')).toBe(
        `{ "workspaces": ["packages/*"], "overrides": { "@rjsf/core": "${RAISED_TO}" } }\n`,
      );
      expect(read('packages/app/package.json')).toBe(PACKAGE_V7);
      expect(read('packages/other/package.json')).toBe(PACKAGE_V6);
      expect(report.entries.map(({ file }) => file)).toContain('.nvmrc');
    });

    it('searches no higher than a git root for the workspace root', () => {
      write('package.json', '{ "workspaces": ["tools/*"], "overrides": { "@rjsf/utils": "6.11.1" } }\n');
      write('repo/.git', 'gitdir: ../.git/worktrees/repo\n');
      write('repo/package.json', '{ "private": true }\n');
      write('repo/apps/a/package.json', PACKAGE_V6);
      write('repo/apps/a/src/App.tsx', V7);
      const report = run({ paths: ['repo/apps/a/src'], cwd, dry: true });
      expect(report.entries.map(({ file, status }) => `${file} ${status}`)).toEqual([
        `${join('repo', 'apps', 'a', 'package.json')} fixed`,
      ]);
    });

    it('takes a pnpm-workspace.yaml as the mark of a workspace root', () => {
      write('package.json', '{ "pnpm": { "overrides": { "@rjsf/core": "6.11.1" } } }\n');
      write('pnpm-workspace.yaml', "packages:\n  - packages/*\noverrides:\n  '@rjsf/utils': 6.11.1\n");
      write('packages/app/package.json', PACKAGE_V6);
      const report = run({ paths: ['packages/app'], cwd });
      expect(read('package.json')).toBe(`{ "pnpm": { "overrides": { "@rjsf/core": "${RAISED_TO}" } } }\n`);
      expect(report.entries).toContainEqual(
        expect.objectContaining({ file: 'pnpm-workspace.yaml', line: 4, status: 'possible' }),
      );
    });

    it('takes a workspace root whose package.json starts with a byte order mark', () => {
      write('package.json', '﻿{ "workspaces": ["packages/*"], "overrides": { "@rjsf/core": "6.11.1" } }\n');
      write('packages/app/package.json', PACKAGE_V6);
      run({ paths: ['packages/app'], cwd });
      expect(read('package.json')).toBe(
        `﻿{ "workspaces": ["packages/*"], "overrides": { "@rjsf/core": "${RAISED_TO}" } }\n`,
      );
    });

    it('searches past a folder whose name starts with `..`', () => {
      write('package.json', PACKAGE_V6);
      write('..app/src/App.tsx', V6);
      run({ paths: ['..app/src'], cwd });
      expect(read('package.json')).toBe(PACKAGE_V7);
    });

    it('reports a package.json that isn’t JSON and goes on', () => {
      write('package.json', '{ "dependencies": { "@rjsf/core": "^6.0.0", } }');
      write('App.tsx', V6);
      expect(run({ paths: ['.'], cwd }).errors).toMatchObject([{ file: 'package.json' }]);
      expect(read('App.tsx')).toBe(V7);
    });
  });
});
