import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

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
  // As the process gives its own, where the temporary directory is a link, as on macOS
  cwd = realpathSync(mkdtempSync(join(tmpdir(), 'rjsf-codemod-')));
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

const codemodIn = (directory: string, ...args: string[]) =>
  spawnSync(process.execPath, [CLI, 'v7', ...args], { cwd: resolve(cwd, directory), encoding: 'utf8' });
const codemod = (...args: string[]) => codemodIn('.', ...args);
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

  it('uses the --form names of the earlier runs, or their findings would go', () => {
    write(
      'Other.tsx',
      "import { AppForm } from './AppForm';\nexport const A = (p) => <AppForm liveValidate={p.live} />;\n",
    );
    const first = upgrade('Other.tsx', '--form', 'AppForm');
    expect(summary(first)).toEqual(['Other.tsx form-props possible 2']);
    const second = upgrade('Other.tsx', '--form', 'MyForm');
    expect(second.entries).toEqual(first.entries);
    expect(second.forms).toEqual(['AppForm', 'MyForm']);
  });

  it('drops the findings and the error of a file moved or deleted from a directory the new run read', () => {
    write('src/App.tsx', APP);
    write('src/old/Other.tsx', APP);
    write('src/old/broken.tsx', "import Form from '@rjsf/core';\n<Form");
    const first = upgrade('src');
    expect(failed(first)).toEqual([join('src', 'old', 'broken.tsx')]);
    renameSync(join(cwd, 'src/App.tsx'), join(cwd, 'src/Main.tsx'));
    rmSync(join(cwd, 'src/old'), { recursive: true });

    write('lib/Lib.tsx', '');
    expect(upgrade('lib')).toMatchObject({ entries: first.entries, errors: first.errors });
    // No transform finds anything in a file that is gone, so one that only lists the directory does for all
    const gone = upgrade('src', '--only', 'renames');
    expect(gone.entries).toEqual(first.entries.filter(({ status }) => status === 'fixed'));
    expect(failed(gone)).toEqual([]);
    const last = upgrade('src');
    expect(summary(last)).toEqual([
      `${join('src', 'App.tsx')} form-props fixed 3`,
      `${join('src', 'old', 'Other.tsx')} form-props fixed 3`,
      `${join('src', 'Main.tsx')} form-props flagged 4`,
    ]);
    expect(failed(last)).toEqual([]);
  });

  it('drops the findings of a deleted file whose directory is now a file', () => {
    write('src/old/App.tsx', APP);
    upgrade('src');
    rmSync(join(cwd, 'src/old'), { recursive: true });
    write('src/old', '');
    expect(summary(upgrade('src'))).toEqual([`${join('src', 'old', 'App.tsx')} form-props fixed 3`]);
  });

  it('keeps the findings and hints of a moved file where a run only looked for the package.json above it', () => {
    write('package.json', '{}');
    write('lib/Lib.tsx', '');
    write('old/App.tsx', APP);
    write('old/Form.ts', "import { withTheme } from '@rjsf/core';\nexport const MuiForm = withTheme({});\n");
    const first = upgrade('old');
    expect(first.formHints).toHaveLength(1);
    renameSync(join(cwd, 'old'), join(cwd, 'new'));
    const { entries, formHints } = upgrade('lib');
    expect({ entries, formHints }).toEqual({ entries: first.entries, formHints: first.formHints });
    const last = upgrade('.');
    expect(summary(last)).toEqual([
      `${join('old', 'App.tsx')} form-props fixed 3`,
      `${join('new', 'App.tsx')} form-props flagged 4`,
    ]);
    expect(last.formHints).toEqual([{ file: join('new', 'Form.ts'), name: 'MuiForm' }]);
  });

  it('keeps the package-json findings and errors of a moved directory until a run walks the one above it', () => {
    write('package.json', '{}');
    write('.nvmrc', '18');
    write('lib/Lib.tsx', '');
    write(
      'old/package.json',
      '{ "dependencies": { "@rjsf/core": "^7.0.0", "react": "^18.0.0", "react-dom": "^19.2.0" } }',
    );
    write('old/broken/package.json', '{ "dependencies": { "@rjsf/core": "^6.0.0", } }');
    const moved = `${join('old', 'package.json')} package-json flagged 1`;
    const broken = join('old', 'broken', 'package.json');
    const first = upgrade('old', 'lib');
    expect(summary(first)).toEqual([moved, '.nvmrc package-json flagged 1']);
    expect(failed(first)).toEqual([broken]);
    renameSync(join(cwd, 'old'), join(cwd, 'new'));
    rmSync(join(cwd, '.nvmrc'));
    // It lists the root for its package.json, which shows that .nvmrc is gone
    const second = upgrade('lib');
    expect(summary(second)).toEqual([moved]);
    expect(failed(second)).toEqual([broken]);
    const last = upgrade('.');
    expect(summary(last)).toEqual([`${join('new', 'package.json')} package-json flagged 1`]);
    expect(failed(last)).toEqual([join('new', 'broken', 'package.json')]);
  });

  it('drops the error of a deleted stylesheet once a run without --css read its directory', () => {
    write('styles/bad.css', '.field-error { color: red\n');
    expect(failed(upgrade('--css', 'styles'))).toEqual([join('styles', 'bad.css')]);
    expect(failed(upgrade('styles'))).toEqual([join('styles', 'bad.css')]);
    rmSync(join(cwd, 'styles/bad.css'));
    expect(failed(upgrade('styles'))).toEqual([]);
  });

  it('keeps the error of a file no transform of an --only run reads until a run reads it', () => {
    write('package.json', '{}');
    write('App.tsx', APP);
    write('a.css', '');
    const both = ['package.json', 'App.tsx'];
    expect(failed(upgrade('--only', 'css-classes', '--css', both.join(',')))).toEqual(both);
    expect(failed(upgrade('--css', 'a.css'))).toEqual(both);
    expect(failed(upgrade('App.tsx'))).toEqual([]);
  });

  it('drops the error of a source file --css named once a run reads it as source', () => {
    write('App.tsx', APP);
    expect(failed(upgrade('--css', 'App.tsx'))).toEqual(['App.tsx']);
    expect(failed(upgrade('App.tsx'))).toEqual([]);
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

  it('keeps a file’s error until later runs have put it through every transform that missed it', () => {
    write('App.tsx', "import Form from '@rjsf/core';\n<Form");
    write('package.json', '{ "dependencies": { "@rjsf/core": "^6.0.0", } }');
    expect(failed(upgrade('App.tsx'))).toEqual(['App.tsx', 'package.json']);
    // It fails again, and isn't listed twice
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

  it(
    'drops the error of a directory --css couldn’t read once --css reads it, and not its error as source',
    { skip: process.platform === 'win32' || process.getuid?.() === 0 },
    () => {
      write('src/locked/App.tsx', APP);
      write('src/locked/package.json', '{}');
      const locked = join(cwd, 'src/locked');
      const file = join('src', 'locked');
      chmodSync(locked, 0o000);
      try {
        expect(failed(upgrade('src', '--css', 'src'))).toEqual([file, file]);
      } finally {
        chmodSync(locked, 0o755);
      }
      const { errors } = upgrade('--css', 'src');
      expect(errors).toMatchObject([{ file, transforms: expect.arrayContaining(['form-props', 'package-json']) }]);
      // It lists the directory for its package.json alone
      expect(failed(upgrade('src/locked/App.tsx'))).toEqual([file]);
      expect(failed(upgrade('src'))).toEqual([]);
    },
  );

  it(
    'keeps the error of a moved directory where a run only looked for the package.json above it',
    { skip: process.platform === 'win32' || process.getuid?.() === 0 },
    () => {
      write('package.json', '{}');
      write('lib/Lib.tsx', '');
      write('locked/package.json', '{}');
      const locked = join(cwd, 'locked');
      chmodSync(locked, 0o000);
      try {
        expect(failed(upgrade('.', '--only', 'package-json'))).toEqual(['locked']);
      } finally {
        chmodSync(locked, 0o755);
      }
      renameSync(locked, join(cwd, 'moved'));
      expect(failed(upgrade('lib', '--only', 'package-json'))).toEqual(['locked']);
      expect(failed(upgrade('.', '--only', 'package-json'))).toEqual([]);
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
    ...['transforms', 'forms', 'themes', 'entries', 'formHints', 'errors'].map((list): [string, () => void, string] => [
      `a report whose \`${list}\` holds a null`,
      () => {
        codemod('--css', '.', '--report', 'up.json');
        write('up.json', JSON.stringify({ ...reportAt('up.json'), [list]: [null] }));
      },
      'isn’t a report',
    ]),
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

  it('refuses a run from another directory than the report’s, before it changes a file', () => {
    write('src/App.tsx', APP);
    write('src/Other.tsx', APP);
    upgrade('src/Other.tsx');
    const before = read('up.json');
    const { status, stderr } = codemodIn('src', 'App.tsx', '--report', '../up.json');
    expect([status, stderr]).toEqual([1, expect.stringContaining(`is the report of runs from ${cwd}, `)]);
    expect([read('up.json'), read('src/App.tsx')]).toEqual([before, APP]);
  });

  it.each(['missing', 'notes'])(
    'changes no file where the report’s directory doesn’t exist or is a file: %s',
    (name) => {
      write('App.tsx', APP);
      write('notes', '');
      expect(codemod('App.tsx', '--report', `${name}/up.json`).status).toBe(1);
      expect(read('App.tsx')).toBe(APP);
    },
  );

  // Windows lets only some accounts make a link
  it('changes no file where the report is a link to nothing', { skip: process.platform === 'win32' }, () => {
    write('App.tsx', APP);
    symlinkSync('missing/x.json', join(cwd, 'up.json'));
    const { status, stderr } = codemod('App.tsx', '--report', 'up.json');
    expect([status, stderr]).toEqual([1, expect.stringContaining('is a link whose target doesn’t exist')]);
    expect(read('App.tsx')).toBe(APP);
  });
});
