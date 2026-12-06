import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { run } from '../src/index.ts';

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

  it('keeps a file’s CRLF line endings', () => {
    write('App.tsx', V6.replaceAll('\n', '\r\n'));
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toBe(V7.replaceAll('\n', '\r\n'));
  });

  it('writes the line ending most lines have where a file mixes them', () => {
    write('App.tsx', `const stray = 1;\r\n${V6}`);
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toBe(`const stray = 1;\n${V7}`);
  });

  it('leaves the mixed line endings of a file it rewrites nothing in', () => {
    write('App.tsx', `const stray = 1;\r\n${V7}`);
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toBe(`const stray = 1;\r\n${V7}`);
  });

  it('indents the element it reprints with tabs in a file that uses them', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = () => (\n\t<Form\n\t\tliveOmit={false}\n\t\tonSubmit={() => {\n\t\t\tsave();\n\t\t}}\n\t/>\n);\n",
    );
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).toContain('\t<Form\n\t\tonSubmit={() => {\n\t\t\tsave();\n\t\t}} />\n);\n');
  });

  it('indents with spaces in a file that only starts a line with a tab inside a string', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nconst text = `\n\tx`;\nexport const App = () => (\n  <Form\n    liveOmit={false}\n    schema={{}}\n  />\n);\n",
    );
    run({ paths: ['.'], cwd });
    expect(read('App.tsx')).not.toMatch(/^\t<Form/m);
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
    expect(run({ paths: ['.'], cwd }).entries).toEqual([]);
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

  it('flags a value it can’t read as a boolean', () => {
    write(
      'App.tsx',
      "import Form from '@rjsf/core';\nexport const App = ({ live }) => <Form liveValidate={live} />;\n",
    );
    const [entry] = run({ paths: ['.'], cwd }).entries;
    expect(entry).toMatchObject({ status: 'flagged', line: 2 });
    expect(read('App.tsx')).toContain('liveValidate={live}');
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
    expect(run({ paths: ['.'], cwd }).entries).toEqual([]);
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
});
