import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { Report } from '../src/index.ts';

const CLI = join(import.meta.dirname, '../src/cli.ts');
const LIVE = 'live-validate-live-omit-booleans-removed';
const APP = `import Form from '@rjsf/core';
import { AppForm } from './AppForm';
export const App = () => <Form liveValidate schema={{}} />;
export const Other = () => <AppForm liveValidate schema={{}} />;
`;

let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'rjsf-codemod-'));
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

function write(file: string, content: string) {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), content);
}
const read = (file: string) => readFileSync(join(cwd, file), 'utf8');
const reportAt = (file: string) => JSON.parse(read(file)) as Report;

const codemod = (...args: string[]) => spawnSync(process.execPath, [CLI, 'v7', ...args], { cwd, encoding: 'utf8' });
/** Runs the codemod, which must succeed, and reads the report at `up.json` */
function upgrade(...args: string[]) {
  expect(codemod(...args, '--report', 'up.json')).toMatchObject({ status: 0 });
  return reportAt('up.json');
}
const summary = ({ entries }: Report) =>
  entries.map(({ file, transform, status, line }) => `${file} ${transform} ${status} ${line}`);
const flags = ({ entries }: Report) =>
  entries.filter(({ status }) => status === 'flagged').map(({ line, once }) => [line, once]);
const failed = ({ errors }: Report) => errors.map(({ file }) => file);

describe('--report', () => {
  it('keeps what an earlier run fixed, and replaces a finding the new run fixed', () => {
    write('App.tsx', APP);
    const first = upgrade('App.tsx');
    expect(summary(first)).toEqual(['App.tsx form-props fixed 3', 'App.tsx form-props flagged 4']);
    expect(first.runtimeCheck).toBeDefined();

    const second = upgrade('App.tsx', '--form', 'AppForm');
    expect(summary(second)).toEqual(['App.tsx form-props fixed 3', 'App.tsx form-props fixed 4']);
    expect(second.runtimeCheck).toBeUndefined();
    expect(existsSync(join(cwd, 'rjsf-v7-report.json'))).toBe(false);
  });

  it('keeps the findings in a file, and of a transform, the new run didn’t cover', () => {
    write('App.tsx', APP);
    write('Other.tsx', APP);
    const flagged = (report: Report) => summary(report).filter((line) => line.includes('flagged'));
    const both = ['App.tsx form-props flagged 4', 'Other.tsx form-props flagged 4'];
    expect(flagged(upgrade('App.tsx', 'Other.tsx'))).toEqual(both);
    expect(flagged(upgrade('App.tsx', '--only', 'renames'))).toEqual(both);
    expect(flagged(upgrade('App.tsx', '--form', 'AppForm'))).toEqual(both.slice(1));
  });

  it('lists a finding that still holds once', () => {
    write('App.tsx', APP);
    upgrade('App.tsx');
    expect(summary(upgrade('App.tsx'))).toEqual(['App.tsx form-props fixed 3', 'App.tsx form-props flagged 4']);
  });

  it('keeps a finding the rewrite itself brought about, which no later run makes', () => {
    write(
      'App.tsx',
      `import Form from '@rjsf/core';
export const App = () => (
  <Form
    // eslint-disable-next-line no-deprecated
    liveValidate={false}
    schema={{}}
  />
);
`,
    );
    upgrade('App.tsx');
    const { entries } = upgrade('App.tsx');
    expect(entries.map(({ slug, status, once }) => ({ slug, status, once }))).toEqual([
      { slug: LIVE, status: 'fixed', once: undefined },
      { slug: LIVE, status: 'flagged', once: true },
    ]);
  });

  it('marks the finding the rewrite hid, not one like it on a line it left alone', () => {
    write(
      'App.tsx',
      `import Form from '@rjsf/core';
export const App = ({ ref }) => <Form removeEmptyOptionalObjects={ref.current.state.formData.p} />;
export const read = (ref) => ref.current.state.formData;
`,
    );
    const both = [
      [2, true],
      [3, undefined],
    ];
    expect(flags(upgrade('App.tsx'))).toEqual(both);
    expect(flags(upgrade('App.tsx'))).toEqual(both);
  });

  it('marks the finding the rewrite hid, not one like it on a line it also rewrote', () => {
    write(
      'App.tsx',
      `import Form from '@rjsf/core';
export const App = ({ ref }) => (
  <Form
    liveValidate={false}
    removeEmptyOptionalObjects={ref.current.state.formData.p}
  />
);
export const Other = ({ ref }) => <Form liveValidate={false} id={ref.current.state.formData} />;
`,
    );
    expect(flags(upgrade('App.tsx'))).toEqual([
      [5, true],
      [8, undefined],
    ]);
    // The rewrite took two lines out above the one left
    expect(flags(upgrade('App.tsx'))).toEqual([
      [5, true],
      [6, undefined],
    ]);
  });

  it('lists each fix once across dry runs, which leave the code to be found again', () => {
    write('App.tsx', APP);
    upgrade('App.tsx', '--dry');
    expect(summary(upgrade('App.tsx', '--dry', '--form', 'AppForm'))).toEqual([
      'App.tsx form-props fixed 3',
      'App.tsx form-props fixed 4',
    ]);
    expect(read('App.tsx')).toBe(APP);
  });

  it('merges the transforms, themes, hints and errors', () => {
    write('package.json', '{ "dependencies": { "@rjsf/mui": "^6.0.0", "@rjsf/antd": "^6.0.0" } }');
    write('mui/Form.ts', "import { withTheme } from '@rjsf/core';\nexport const MuiForm = withTheme({});\n");
    write('mui/broken.tsx', "import Form from '@rjsf/core';\n<Form");
    write('antd/broken.tsx', "import Form from '@rjsf/core';\n<Form");
    write('mui/a.css', '.field-error {}\n');
    const first = upgrade('mui', 'antd');
    expect(first.transforms).not.toContain('css-classes');
    expect(first.themes).toEqual([{ theme: null, from: 'package.json' }]);
    const broken = [join('mui', 'broken.tsx'), join('antd', 'broken.tsx')];
    expect(failed(first)).toEqual(broken);

    write('mui/broken.tsx', "import Form from '@rjsf/core';\n");
    upgrade('mui', '--theme', 'mui', '--css', 'mui');
    const last = upgrade('antd', '--theme', 'antd');
    expect(last.transforms).toEqual([...first.transforms, 'css-classes']);
    expect(last.themes).toEqual([
      { theme: null, from: 'package.json' },
      { theme: 'mui', from: 'option' },
      { theme: 'antd', from: 'option' },
    ]);
    expect(last.formHints).toEqual([{ file: join('mui', 'Form.ts'), name: 'MuiForm' }]);
    expect(failed(last)).toEqual(broken.slice(1));
  });

  it('keeps a file’s error until a run puts it through every transform the earlier ones used on source files', () => {
    write('App.tsx', "import Form from '@rjsf/core';\n<Form");
    write('package.json', '{ "dependencies": { "@rjsf/core": "^6.0.0", } }');
    expect(failed(upgrade('App.tsx'))).toEqual(['App.tsx', 'package.json']);
    write('App.tsx', APP);
    write('package.json', '{}');
    expect(failed(upgrade('App.tsx', '--only', 'renames,package-json'))).toEqual(['App.tsx']);
    expect(failed(upgrade('App.tsx'))).toEqual([]);
  });

  // Root reads a directory whatever its mode, and Windows has no such mode
  it(
    'drops a directory’s error once a run reads the directory, not only a file in it',
    { skip: process.platform === 'win32' || process.getuid?.() === 0 },
    () => {
      write('src/locked/App.tsx', APP);
      const locked = join(cwd, 'src/locked');
      chmodSync(locked, 0o000);
      try {
        expect(failed(upgrade('src'))).toEqual([join('src', 'locked')]);
      } finally {
        chmodSync(locked, 0o755);
      }
      expect(failed(upgrade('src', '--only', 'renames'))).toEqual([join('src', 'locked')]);
      expect(failed(upgrade('src/locked/App.tsx'))).toEqual([join('src', 'locked')]);
      expect(failed(upgrade('src'))).toEqual([]);
    },
  );

  it('overwrites rjsf-v7-report.json without the option', () => {
    write('App.tsx', APP);
    codemod('App.tsx');
    codemod('App.tsx');
    expect(summary(reportAt('rjsf-v7-report.json'))).toEqual(['App.tsx form-props flagged 4']);
  });

  it.each([
    ['the report of a dry run', () => codemod('App.tsx', '--dry', '--report', 'up.json'), 'is the report of a dry run'],
    ['JSON that is no report', () => write('up.json', '{ "name": "app" }'), 'isn’t a report'],
    [
      'a report with a list missing',
      () => write('up.json', '{ "version": "v7", "dry": false, "entries": [] }'),
      'isn’t a report',
    ],
    ['a file that isn’t JSON', () => write('up.json', 'notes'), 'isn’t a report'],
  ])('refuses %s, before it changes a file', (_, prepare, message) => {
    write('App.tsx', APP);
    prepare();
    const before = read('up.json');
    const { status, stderr } = codemod('App.tsx', '--report', 'up.json');
    expect([status, stderr]).toEqual([1, expect.stringContaining(message)]);
    expect([read('up.json'), read('App.tsx')]).toEqual([before, APP]);
  });

  it('refuses to add a dry run to the report of a real one', () => {
    write('App.tsx', APP);
    upgrade('App.tsx');
    const { status, stderr } = codemod('App.tsx', '--dry', '--report', 'up.json');
    expect([status, stderr]).toEqual([1, expect.stringContaining('is the report of a real run')]);
  });

  it('changes no file where the report’s directory doesn’t exist', () => {
    write('App.tsx', APP);
    expect(codemod('App.tsx', '--report', 'missing/up.json').status).toBe(1);
    expect(read('App.tsx')).toBe(APP);
  });
});
