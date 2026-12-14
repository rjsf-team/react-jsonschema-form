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
      expect(report.errors).toMatchObject([
        { file: join('src', 'locked'), message: expect.stringContaining('EACCES') },
      ]);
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
          "{ 'ui:col': { span: width, children: ['c'] } }, { 'ui:col': { span: '8', children: ['d'] } }, " +
          "{ 'ui:col': { span: '16', children: ['e'] } }] } };\n",
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true, theme: 'antd' });
      const slug = 'antd-grid-span-counts-twelfths';
      const unsure = 'a `span` now counts twelfths of a row';
      const over = `${unsure}, so halve this one written for antd’s 24 columns`;
      expect(entries.map(({ slug, note, warning }) => [slug, note?.split(';')[0], warning])).toEqual([
        [slug, unsure, undefined],
        [slug, over, ['antd-span-twelfths']],
        [slug, unsure, ['antd-span-twelfths']],
        [slug, unsure, undefined],
        [slug, over, ['antd-span-twelfths']],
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
          "export const props = { uiSchema: { 'ui:globalOptions': { widget: 'textarea' } } };",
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

    it('names a root uiSchema warning only on an object written as a Form’s `uiSchema` prop or under a `uiSchema` key', () => {
      const both = "'ui:rootFieldId': 'a', 'ui:globalOptions': { widget: 'textarea' }";
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          `export const A = () => <Form uiSchema={{ ${both} }} />;`,
          `export const props = { uiSchema: readonly && ({ ${both} } satisfies UiSchema) };`,
          `export const B = () => <Form uiSchema={{ address: { ${both} } }} />;`,
          `export const C = () => <Form uiSchema={{ items: [{ ${both} }] }} />;`,
          `export const D = () => <Form formContext={{ ${both} }} />;`,
          `export const Street = (props) => <SchemaField {...props} uiSchema={{ ...props.uiSchema, ${both} }} />;`,
          `const addressUi = { ${both} };`,
          'export const uiSchema = { address: addressUi };',
          'export const E = () => (addressUi ? <Form uiSchema={uiSchema} /> : null);',
        ].join('\n'),
      );
      const { entries } = run({ paths: ['src'], cwd, dry: true });
      const warned = ['ui-root-field-id-removed', 'global-option-not-read'];
      expect(entries.filter(({ slug }) => slug.startsWith('ui-')).map(({ line, warning }) => [line, warning])).toEqual([
        ...[2, 3].flatMap((line) => warned.map((id) => [line, [id]])),
        ...[4, 5, 6, 7, 8].flatMap((line) => [
          [line, undefined],
          [line, undefined],
        ]),
      ]);
    });

    it('reads the options a `?:` or `&&` may give', () => {
      write(
        'src/App.tsx',
        [
          "import Form from '@rjsf/core';",
          "export const props = { uiSchema: { 'ui:globalOptions': readonly ? { widget: 'textarea' } : {} } };",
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

    it('is given where a flag names no warning, since one may still fire', () => {
      write(
        'src/App.tsx',
        "import Form from '@rjsf/core';\nconst uiSchema = { 'ui:rootFieldId': 'a' };\n" +
          'export const App = () => <Form uiSchema={uiSchema} />;\n',
      );
      const { entries, runtimeCheck } = run({ paths: ['src'], cwd, dry: true });
      expect(entries.map(({ status, warning }) => [status, warning])).toEqual([['flagged', undefined]]);
      expect(runtimeCheck).toEqual({ ids: [], snippet: expect.stringContaining('setWarningOptions(') });
    });

    it('is left out where nothing is left to check', () => {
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
        expect(report.errors).toEqual([
          { file: 'app', message: expect.stringContaining('EACCES'), transforms: ['package-json'] },
        ]);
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

  describe('css-classes', () => {
    const CSS_V6 = '.field-description {}\n';
    const CSS_V7 = '.rjsf-field-description {}\n';

    it('reads no stylesheet without --css', () => {
      write('src/app.css', CSS_V6);
      write('src/App.tsx', V6);
      const report = run({ paths: ['src'], cwd });
      expect(read('src/app.css')).toBe(CSS_V6);
      expect(report.transforms).not.toContain('css-classes');
    });

    it('renames in the stylesheets under a --css directory or named by it, and no other file there', () => {
      write('styles/app.css', CSS_V6);
      write('styles/theme/form.scss', CSS_V6);
      write('styles/node_modules/lib.css', CSS_V6);
      write('styles/App.tsx', V6);
      write('one.less', CSS_V6);
      const report = run({ paths: [], cwd, css: ['styles', 'one.less'] });
      expect(read('styles/app.css')).toBe(CSS_V7);
      expect(read('styles/theme/form.scss')).toBe(CSS_V7);
      expect(read('one.less')).toBe(CSS_V7);
      expect(read('styles/node_modules/lib.css')).toBe(CSS_V6);
      expect(read('styles/App.tsx')).toBe(V6);
      // It read no source or project file, so the report names no transform of either
      expect(report.transforms).toEqual(['css-classes']);
      expect(report.entries).toHaveLength(3);
      expect(report.errors).toEqual([]);
    });

    it('reports a file --css names that it can’t read, indented Sass included, and leaves it alone', () => {
      write('App.tsx', V6);
      write('styles/app.sass', '.field-description\n  color: red\n');
      expect(run({ paths: [], cwd, css: ['App.tsx', 'styles/app.sass', 'styles'] }).errors).toEqual(
        [
          { file: 'App.tsx', transforms: expect.arrayContaining(['form-props']) },
          { file: join('styles', 'app.sass'), transforms: ['css-classes'] },
        ].map((error) => ({ ...error, message: '--css takes .css, .scss and .less files' })),
      );
      expect(read('App.tsx')).toBe(V6);
      expect(read('styles/app.sass')).toBe('.field-description\n  color: red\n');
    });

    it('reports an indented Sass file under a --css directory', () => {
      write('styles/app.sass', '.field-description\n  color: red\n');
      expect(run({ paths: [], cwd, css: ['styles'] }).errors).toEqual([
        {
          file: join('styles', 'app.sass'),
          message: '--css takes .css, .scss and .less files',
          transforms: ['css-classes'],
        },
      ]);
    });

    it('throws on an --only naming it without --css', () => {
      expect(() => run({ paths: ['.'], cwd, only: ['css-classes'] })).toThrow('pass --css');
    });

    it('keeps a class one stylesheet appends to in the others it reads', () => {
      write('styles/_errors.scss', '.errors { &-icon {} }\n');
      write('styles/app.scss', '.b { @extend .errors; }\n');
      run({ paths: [], cwd, css: ['styles'], theme: 'core' });
      expect(read('styles/app.scss')).toBe('.b { @extend .errors; }\n');
    });

    it.each([
      ['an indented Sass file', '_base.sass', '.errors\n  color: red\n'],
      ['one that doesn’t parse', '_base.scss', '.errors { color: red; }\n.a {\n'],
      ['one that isn’t UTF-8', '_base.scss', Buffer.from('.errors { content: "\u00e9"; }\n', 'latin1')],
      ['one whose `@extend` names it', '_base.sass', '.a\n  @extend .errors\n'],
      ['one whose `@apply` names it', '_base.sass', '.a\n  @apply mt-2 errors\n'],
      ['one whose `@apply` names it on a later line', '_base.scss', '.a { @apply mt-2\n  errors;\n'],
    ])('keeps a class %s names, since it is skipped, and renames the others', (_title, file, content) => {
      const source = '.b { @extend .errors; }\n.errors {}\n.required {}\n';
      write(`styles/${file}`, '');
      writeFileSync(join(cwd, 'styles', file), content);
      write('styles/app.scss', source);
      const report = run({ paths: [], cwd, css: ['styles'], theme: 'core' });
      expect(read('styles/app.scss')).toBe(source.replace('.required', '.rjsf-required'));
      expect(report.entries.map(({ status }) => status)).toEqual(['possible', 'possible', 'fixed']);
      expect(report.errors).toMatchObject([{ file: join('styles', file) }]);
    });

    it('keeps a class a stylesheet it can’t write names', ({ skip }) => {
      // Root writes a read-only file
      skip(process.getuid?.() === 0);
      write('styles/_base.scss', '.errors { color: red; }\n');
      write('styles/app.scss', '.b { @extend .errors; }\n');
      chmodSync(join(cwd, 'styles/_base.scss'), 0o444);
      const report = run({ paths: [], cwd, css: ['styles'], theme: 'core' });
      expect(read('styles/app.scss')).toBe('.b { @extend .errors; }\n');
      expect(report.entries).toMatchObject([{ status: 'possible' }, { status: 'possible' }]);
      expect(report.errors).toMatchObject([{ file: join('styles', '_base.scss') }]);
    });

    it('keeps in a dry run what the real one would for a stylesheet it can’t write', ({ skip }) => {
      // Root writes a read-only file
      skip(process.getuid?.() === 0);
      write('styles/_base.scss', '.errors {}\n');
      write('styles/app.scss', '.errors {}\n.required {}\n');
      chmodSync(join(cwd, 'styles/_base.scss'), 0o444);
      const preview = run({ paths: [], cwd, css: ['styles'], theme: 'core', dry: true });
      expect(preview.errors).toMatchObject([{ file: join('styles', '_base.scss') }]);
      expect({ ...preview, dry: false }).toEqual(run({ paths: [], cwd, css: ['styles'], theme: 'core' }));
    });

    it('renames a class that a stylesheet it can’t write names only in a comment', ({ skip }) => {
      // Root writes a read-only file
      skip(process.getuid?.() === 0);
      write('vendor.css', '/* based on .errors */\n.vendor {}\n');
      write('app.css', '.errors {}\n');
      chmodSync(join(cwd, 'vendor.css'), 0o444);
      expect(run({ paths: [], cwd, css: ['.'], theme: 'core' }).errors).toEqual([]);
      expect(read('app.css')).toBe('.rjsf-errors {}\n');
    });

    it('reports a class interpolation makes from a name in another stylesheet', () => {
      write('_vars.scss', '$name: errors;\n');
      write('app.scss', '.#{$name} {}\n');
      expect(run({ paths: [], cwd, css: ['.'], theme: 'core' }).entries).toMatchObject([
        { file: 'app.scss', status: 'possible' },
      ]);
    });

    it.each([
      ['.btn-#{$kind} {}'],
      ['.btn { &-#{$kind} {} }'],
      ['.btn { @at-root #{&}-#{$kind} {} }'],
      ['$block: btn;\n.#{$block} { &-add {} }'],
      ['@mixin add { &-add {} }\n.btn { @include add; }'],
      ['@mixin add { @at-root #{&}-add {} }\n.btn { @include add; }'],
      ["$sel: '.btn-add';\n#{$sel} {}"],
    ])('keeps a class an `@extend` names where `%s` in another stylesheet may be its only rule', (rule) => {
      write('_buttons.scss', `$kind: add;\n${rule}\n`);
      write('app.scss', '.a { @extend .btn-add; }\n.b { @extend .errors; }\n.errors {}\n');
      run({ paths: [], cwd, css: ['.'], theme: 'core' });
      expect(read('app.scss')).toBe('.a { @extend .btn-add; }\n.b { @extend .rjsf-errors; }\n.rjsf-errors {}\n');
    });

    it.each([
      ['.btn-@{kind} {}', '.a { .btn-add(); }\n'],
      ['.btn-@{kind} {}', '.a { .btn-add; }\n'],
      ['.btn-@{kind} {}', '.a:extend(.btn-add all) {}\n'],
      ["@sel: ~'.btn-add';\n@{sel} {}", '.a { .btn-add(); }\n'],
      ['@sel: .btn-add;\n@{sel} {}', '.a { .btn-add(); }\n'],
      ['.add() { &-add {} }\n.btn { .add(); }', '.a:extend(.btn-add all) {}\n'],
      ['.tablet({ .btn-add {} });', '.a:extend(.btn-add all) {}\n'],
    ])('keeps a class where `%s` in another Less stylesheet may be the only rule of `%s`', (rule, source) => {
      write('_buttons.less', `@kind: add;\n${rule}\n`);
      write('app.less', `${source}.b { .errors(); }\n.errors() {}\n`);
      run({ paths: [], cwd, css: ['.'], theme: 'core' });
      expect(read('app.less')).toBe(`${source}.b { .rjsf-errors(); }\n.rjsf-errors() {}\n`);
    });

    it('keeps a class a string names where an `@extend` in any stylesheet interpolates, and renames it elsewhere', () => {
      const vars = "// don't\n$error: '.errors';\n";
      const rules = '.errors, .required { color: red; }\n';
      write('styles/_vars.scss', vars);
      write('styles/_rules.scss', rules);
      write('styles/app.scss', '.a { @extend #{$error}; }\n');
      const runStyles = () => run({ paths: [], cwd, css: ['styles'], theme: 'core' });
      runStyles();
      expect(read('styles/_rules.scss')).toBe('.errors, .rjsf-required { color: red; }\n');
      expect(read('styles/_vars.scss')).toBe(vars);
      write('styles/app.scss', '#{$error} .a {}\n');
      runStyles();
      expect(read('styles/_rules.scss')).toBe('.rjsf-errors, .rjsf-required { color: red; }\n');
    });

    it.each([
      ['.#{$name}', "$name: 'errors';\n", ['errors']],
      ['.#{$name}', '// required\n@each $name in errors, btn-add {}\n', ['errors', 'btn-add']],
      ['.btn-#{$kind}', '', ['btn-add']],
      ['.error#{$suffix}', '', ['errors']],
      ['.icon-#{$kind}', "$name: 'errors';\n", []],
    ])('keeps each class `@extend %s` may name, and renames the others: %j', (selector, vars, kept) => {
      const rule = (prefixed: (name: string) => boolean) =>
        ['errors', 'required', 'btn-add'].map((name) => `.${prefixed(name) ? 'rjsf-' : ''}${name} {}\n`).join('');
      write('styles/_vars.scss', vars);
      write(
        'styles/_rules.scss',
        rule(() => false),
      );
      write('styles/app.scss', `.a { @extend ${selector}; }\n`);
      run({ paths: [], cwd, css: ['styles'], theme: 'core' });
      expect(read('styles/_rules.scss')).toBe(rule((name) => !kept.includes(name)));
    });

    it('reports no stylesheet it can’t write that has nothing to rename', ({ skip }) => {
      // Root writes a read-only file
      skip(process.getuid?.() === 0);
      write('app.css', '.a {}\n');
      chmodSync(join(cwd, 'app.css'), 0o444);
      expect(run({ paths: [], cwd, css: ['app.css'], theme: 'core' }).errors).toEqual([]);
    });

    it.each([
      ['an indented Sass file', '_base.sass', '.file\n  &-info\n    color: red\n', 0o644],
      ['a stylesheet it can’t write', '_base.scss', '.file { &-info { color: red; } }\n', 0o444],
    ])('keeps a class nesting builds in %s', (_title, file, content, mode) => {
      write(file, content);
      write('app.scss', '.b { @extend .file-info; }\n');
      chmodSync(join(cwd, file), mode);
      run({ paths: [], cwd, css: ['.'], theme: 'core' });
      expect(read('app.scss')).toBe('.b { @extend .file-info; }\n');
    });

    it('keeps a class a stylesheet among the paths names, since --css doesn’t name it', () => {
      write('a.scss', '.b { @extend .errors; }\n');
      write('b.scss', '.errors { color: red; }\n');
      run({ paths: ['b.scss'], cwd, css: ['a.scss'], theme: 'core' });
      expect(read('a.scss')).toBe('.b { @extend .errors; }\n');
    });

    it.each([
      ['scss', '.errors { color: red; }\n', '.a { @extend .errors; }\n'],
      ['css', '.errors { color: red; }\n', '.errors { composes: errors from global; }\n'],
      ['css', '.errors { color: red; }\n', '.a { composes: global(errors); }\n'],
      ['scss', '.errors { color: red; }\n', '@import "errors";\n.a { composes: errors; }\n'],
      ['less', '.errors { color: red; }\n', '.a:extend(.errors) {}\n'],
      ['less', '.errors() { color: red; }\n', '.a { .errors(); }\n'],
      ['less', '.errors() { @w: 1px; }\n', '.a { width: .errors[@w]; }\n'],
      ['less', '.errors() { @w: 1px; }\n', '.a { @x:.errors[@w]; width: @x; }\n'],
    ])(
      'keeps a class a CSS module takes from another %s stylesheet, since the module is left alone',
      (extension, partial, module) => {
        write(`styles/_errors.${extension}`, partial);
        write(`styles/Form.module.${extension}`, module);
        const report = run({ paths: [], cwd, css: ['styles'], theme: 'core' });
        expect(read(`styles/_errors.${extension}`)).toBe(partial);
        expect(report.entries).toMatchObject([{ status: 'possible', file: join('styles', `_errors.${extension}`) }]);
      },
    );

    it.each([
      ['daisyui', 'error-list', null],
      ['daisyui', 'error-list', 'mui'],
      ['core', 'errors', null],
      ['core', 'errors', 'antd'],
    ])('keeps a class a %s app extends (`.%s`) where its rule is in a stylesheet under %s', (theme, name, shared) => {
      const manifest = (of: string | null) =>
        JSON.stringify({ dependencies: of ? { '@rjsf/core': '^6.0.0', [`@rjsf/${of}`]: '^6.0.0' } : {} });
      const [partial, app] = [`.${name} {}\n`, `@use "../shared/a";\n.x { @extend .${name}; }\n`];
      write('package.json', '{}');
      write('shared/package.json', manifest(shared));
      write('shared/_a.scss', partial);
      write('app/package.json', manifest(theme));
      write('app/b.scss', app);
      write('app/c.scss', '.description-field, .required {}\n');
      const { entries } = run({ paths: [], cwd, css: ['shared', 'app'] });
      expect([read('shared/_a.scss'), read('app/b.scss')]).toEqual([partial, app]);
      expect(entries).toContainEqual(
        expect.objectContaining({
          file: join('app', 'b.scss'),
          status: 'possible',
          note: expect.stringContaining('doesn’t compile') as string,
        }),
      );
      // One no `@extend` names is still renamed
      expect(read('app/c.scss')).toContain('rjsf-');
    });

    it('renames a class one app’s theme keeps in another app, where no `@extend` names it', () => {
      for (const theme of ['mui', 'daisyui']) {
        write(`${theme}/package.json`, `{ "dependencies": { "@rjsf/${theme}": "^6.0.0" } }`);
        write(`${theme}/app.css`, '.error-list, :not(.error-list) {}\n');
      }
      run({ paths: [], cwd, css: ['mui', 'daisyui'] });
      expect(read('mui/app.css')).toBe('.error-list, :not(.error-list) {}\n');
      expect(read('daisyui/app.css')).toBe('.rjsf-errors, :not(.rjsf-errors) {}\n');
    });

    it.each([
      ['scss', '@use "forms";\n.p { @include forms.errors; }\n', '.errors {}\n.x { @extend .errors; }\n', true],
      ['less', '.p { #ns.errors(); }\n#ns { .errors() {} }\n', '.errors {}\n.x { .errors(); }\n', false],
    ])(
      'reads a Sass module’s member as no call of a class, and a namespaced Less call as one: %s',
      (extension, shared, app, isRenamed) => {
        write('package.json', '{}');
        write('shared/package.json', '{}');
        write(`shared/b.${extension}`, shared);
        write('app/package.json', '{ "dependencies": { "@rjsf/core": "^6.0.0" } }');
        write(`app/c.${extension}`, app);
        run({ paths: [], cwd, css: ['shared', 'app'] });
        expect(read(`shared/b.${extension}`)).toBe(shared);
        expect(read(`app/c.${extension}`)).toBe(isRenamed ? app.replaceAll('.errors', '.rjsf-errors') : app);
      },
    );

    it.each([
      ['less', '.t({ .required .form-control[readonly] {} });\n'],
      ['less', '.t({ :not(.required .form-control) {} });\n'],
      ['scss', '$sel: ".required";\n.required .btn[disabled], :not(.required .btn) {}\n'],
      ['css', '@custom-selector :--x .required .btn;\n.a { content: ".required"; }\n'],
    ])('reads a selector in a %s stylesheet as no Less call or lookup: %s', (extension, source) => {
      write(`a.${extension}`, source);
      write(`b.${extension}`, '.required {}\n');
      run({ paths: [], cwd, css: ['.'], theme: 'core' });
      expect(read(`b.${extension}`)).toBe('.rjsf-required {}\n');
    });

    it.each([
      '{ @media (min-width: .required[width]) {} }',
      '{ @media (min-width:max(1px, .required[width])) {} }',
      '{ .a when (.required[width] = 1) {} }',
      '{ width: .required.m[width] }',
      '{ .required > .m; }',
      '{ color: red; }, .required[width]',
      '{ .a {} }, .required[width], { .b {} }',
      'rgb(0, 0, 0), .required[width], { .a {} }',
      '{ .a when (lightness(@b) > .required[width]) {} }',
    ])('keeps a class that `%s` calls or looks up beside or in rules given to a Less mixin', (args) => {
      write('a.less', `.t(${args});\n`);
      write('b.less', '.required {}\n');
      run({ paths: [], cwd, css: ['.'], theme: 'core' });
      expect(read('b.less')).toBe('.required {}\n');
    });

    it('renames a class a CSS module extends in its own rules', () => {
      write('app.css', '.errors {}\n');
      write('Form.module.scss', '.errors {}\n.a { @extend .errors; composes: errors; }\n');
      run({ paths: [], cwd, css: ['app.css', 'Form.module.scss'], theme: 'core' });
      expect(read('app.css')).toBe('.rjsf-errors {}\n');
    });

    it('reports a stylesheet among the paths that --css doesn’t name', () => {
      write('a.css', CSS_V6);
      write('b.css', CSS_V6);
      expect(run({ paths: ['b.css'], cwd, css: ['a.css'] }).errors).toEqual([
        {
          file: 'b.css',
          message: 'a stylesheet is read only where --css names it; separate several with commas',
          transforms: ['css-classes'],
        },
      ]);
      expect(run({ paths: ['b.css'], cwd }).errors).toEqual([]);
    });

    it('reports an indented Sass file among the paths once, and keeps the classes it names', () => {
      write('a.scss', '.b { @extend .errors; }\n');
      write('b.sass', '.errors\n  color: red\n');
      expect(run({ paths: ['b.sass'], cwd, css: ['a.scss'], theme: 'core' }).errors).toMatchObject([
        { file: 'b.sass' },
      ]);
      expect(read('a.scss')).toBe('.b { @extend .errors; }\n');
      expect(run({ paths: ['b.sass'], cwd, css: ['.'], theme: 'core' }).errors).toHaveLength(1);
    });

    it('reads no project file for a stylesheet among the paths', () => {
      write('a.css', CSS_V6);
      write('b.css', CSS_V6);
      const manifest = '{ "dependencies": { "@rjsf/core": "^6.0.0" } }\n';
      write('package.json', manifest);
      expect(run({ paths: ['b.css'], cwd, css: ['a.css'] }).transforms).toEqual(['css-classes']);
      expect(read('package.json')).toBe(manifest);
    });

    it('reports a stylesheet it can’t parse, and leaves it alone', () => {
      write('app.css', `${CSS_V6}.a {\n`);
      expect(run({ paths: [], cwd, css: ['app.css'] }).errors).toMatchObject([{ file: 'app.css' }]);
      expect(read('app.css')).toBe(`${CSS_V6}.a {\n`);
    });

    it('reports a stylesheet that isn’t UTF-8, and leaves its bytes as they were', () => {
      const latin1 = Buffer.from(`@charset "ISO-8859-1";\n.a::after { content: "é"; }\n${CSS_V6}`, 'latin1');
      writeFileSync(join(cwd, 'app.css'), latin1);
      expect(run({ paths: [], cwd, css: ['app.css'] }).errors).toEqual([
        { file: 'app.css', message: '--css reads only UTF-8 stylesheets', transforms: ['css-classes'] },
      ]);
      expect(readFileSync(join(cwd, 'app.css'))).toEqual(latin1);
    });

    it('reads a UTF-8 stylesheet that holds a replacement character', () => {
      write('app.css', `.a::after { content: "\uFFFD"; }\n${CSS_V6}`);
      const report = run({ paths: [], cwd, css: ['app.css'] });
      expect(report.errors).toEqual([]);
      expect(read('app.css')).toBe(`.a::after { content: "\uFFFD"; }\n${CSS_V7}`);
    });

    it('writes nothing with `dry`, and is left out by an --only that doesn’t name it', () => {
      write('app.css', CSS_V6);
      expect(run({ paths: [], cwd, css: ['app.css'], dry: true }).entries).toHaveLength(1);
      expect(run({ paths: [], cwd, css: ['app.css'], only: ['imports'] }).entries).toEqual([]);
      expect(read('app.css')).toBe(CSS_V6);
    });

    it('reads no source file when --only names it alone', () => {
      write('app.css', CSS_V6);
      write('App.tsx', `${V6}\nconst broken = ;\n`);
      const report = run({ paths: ['.'], cwd, css: ['.'], only: ['css-classes'] });
      expect(report.errors).toEqual([]);
      expect(read('app.css')).toBe(CSS_V7);
      expect(read('App.tsx')).toBe(`${V6}\nconst broken = ;\n`);
    });
  });
});
