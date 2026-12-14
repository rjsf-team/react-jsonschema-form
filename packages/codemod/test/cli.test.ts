import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CLI = join(import.meta.dirname, '../src/cli.ts');
const APP = "import Form from '@rjsf/core';\nexport const App = () => <Form liveValidate schema={{}} />;\n";
const { engines } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as {
  engines: { node: string };
};

let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'rjsf-codemod-'));
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

/** Runs the command in a process that gives its Node version as `node` */
function runOn(node: string, ...args: string[]) {
  const fake = `Object.defineProperty(process, 'versions', { value: { ...process.versions, node: '${node}' } });`;
  return spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(fake)}`, CLI, ...args], {
    cwd,
    encoding: 'utf8',
    // Nx sets `FORCE_COLOR`, and Node warns on stderr where both are set
    env: { ...process.env, NO_COLOR: undefined },
  });
}

/** The message of a run stopped on `node`, with the range the package's own `engines` gives */
const stoppedOn = (node: string) =>
  expect.stringContaining(`needs Node ${engines.node}, and this is ${node}.`) as string;

it.each(['20.19.0', '22.12.0', '25.0.0'])(
  'stops on Node %s, which v7 doesn’t support, before it writes anything',
  (node) => {
    writeFileSync(join(cwd, 'App.tsx'), APP);
    expect(runOn(node, 'v7', 'App.tsx')).toMatchObject({ status: 1, stdout: '', stderr: stoppedOn(node) });
    expect(readFileSync(join(cwd, 'App.tsx'), 'utf8')).toBe(APP);
    expect(readdirSync(cwd)).toEqual(['App.tsx']);
  },
);

it('stops `v7-diff` once it has removed an earlier report, so that one isn’t read as this run’s', () => {
  writeFileSync(join(cwd, 'cases.json'), '[]');
  writeFileSync(join(cwd, 'rjsf-v7-diff.json'), '[]');
  expect(runOn('22.12.0', 'v7-diff', 'cases.json')).toMatchObject({ status: 1, stderr: stoppedOn('22.12.0') });
  expect(readdirSync(cwd)).toEqual(['cases.json']);
});

it.each(['--help', 'v7-diff --help'])('prints its usage on any Node version, given `%s`', (args) => {
  expect(runOn('20.19.0', ...args.split(' '))).toMatchObject({
    status: 0,
    stdout: expect.stringContaining('Usage: rjsf-codemod') as string,
    stderr: '',
  });
});

it.each(['22.18.0', '24.11.0', '26.0.0'])('runs on Node %s', (node) => {
  writeFileSync(join(cwd, 'App.tsx'), APP);
  expect(runOn(node, 'v7', 'App.tsx')).toMatchObject({ status: 0, stderr: '' });
  expect(readFileSync(join(cwd, 'App.tsx'), 'utf8')).not.toBe(APP);
});
