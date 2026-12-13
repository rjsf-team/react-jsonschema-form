import { execFile } from 'node:child_process';
import type { ExecFileOptions } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { VERSION } from './v7/packageJson.ts';
import type { CaseResult, DiffCase } from './v7DiffRunner.ts';

/** One place where v6 and v7 compute something different for a case */
export interface Difference {
  name: string;
  sample: number;
  part: 'defaults' | 'retrieved' | 'errors' | 'thrown';
  /** The JSON path inside `part`, empty for the whole of it */
  path: string;
  v6: unknown;
  v7: unknown;
}

const execute = promisify(execFile);

/**
 * Runs a command, stopped once `signal` aborts. `execFile`'s own `signal` rejects before the process has ended, while it
 * may still be writing to the directory its caller then removes
 */
async function run(file: string, args: string[], { signal, ...options }: ExecFileOptions) {
  signal?.throwIfAborted();
  const running = execute(file, args, { ...options, encoding: 'utf8' });
  const stop = () => running.child.kill();
  signal?.addEventListener('abort', stop);
  try {
    return await running;
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

/** The last v6, as `test/buildLayout.mts` reads it */
const V6 = '6.11.1';

const PARTS = ['defaults', 'retrieved'] as const;

/** The paths where two JSON values differ, each as deep as both still hold an object or array there */
function differingPaths(a: unknown, b: unknown, path = ''): { path: string; a: unknown; b: unknown }[] {
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Array.isArray(a) === Array.isArray(b)
  ) {
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])];
    return keys.flatMap((key) =>
      differingPaths(left[key], right[key], Array.isArray(a) ? `${path}[${key}]` : `${path}.${key}`),
    );
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ path, a, b }];
}

/** The errors one list holds more often than the other; by index, one added error would shift every error after it */
function onlyIn(errors: CaseResult['errors'], other: CaseResult['errors']) {
  const left = other.map((error) => JSON.stringify(error));
  return errors.filter((error) => {
    const index = left.indexOf(JSON.stringify(error));
    if (index !== -1) {
      left.splice(index, 1);
    }
    return index === -1;
  });
}

export function compareResults(v6: CaseResult[], v7: CaseResult[]): Difference[] {
  return v6.flatMap((before, index): Difference[] => {
    const after = v7[index];
    const { name, sample } = before;
    if (before.thrown !== undefined || after.thrown !== undefined) {
      return [{ name, sample, part: 'thrown', path: '', v6: before.thrown, v7: after.thrown }];
    }
    return [
      ...PARTS.flatMap((part) =>
        differingPaths(before[part], after[part]).map(({ path, a, b }) => ({ name, sample, part, path, v6: a, v7: b })),
      ),
      ...onlyIn(before.errors, after.errors).map((error) => ({
        name,
        sample,
        part: 'errors' as const,
        path: '',
        v6: error,
        v7: undefined,
      })),
      ...onlyIn(after.errors, before.errors).map((error) => ({
        name,
        sample,
        part: 'errors' as const,
        path: '',
        v6: undefined,
        v7: error,
      })),
    ];
  });
}

const isObject = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads the cases a person or agent wrote, which must at least name each one and give its schema */
export function readCases(file: string): DiffCase[] {
  const cases: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const valid =
    Array.isArray(cases) &&
    cases.every(
      (item: Partial<DiffCase> | null) =>
        typeof item?.name === 'string' &&
        typeof item.schema === 'object' &&
        item.schema !== null &&
        // An empty list would run no sample, and report no difference for a case never compared
        (item.formData === undefined || (Array.isArray(item.formData) && item.formData.length !== 0)) &&
        // One version alone would throw on a `null`, which reads as a difference between the two
        [item.v6Options, item.v7Options].every((options) => options === undefined || isObject(options)),
    );
  if (!valid) {
    throw new Error(
      `${file} must hold an array of { "name", "schema", "formData"?: [at least one], "v6Options"?: {}, "v7Options"?: {} } objects`,
    );
  }
  const names = (cases as DiffCase[]).map(({ name }) => name);
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated !== undefined) {
    throw new Error(`${file} has more than one case named "${repeated}", so its differences couldn't be told apart`);
  }
  return cases as DiffCase[];
}

/**
 * Every `.npmrc` at or above a directory, no higher than the git root, the nearest last, where npm reads its settings
 * over the others'. A workspace package's own one doesn't hide its root's, which is the only one npm reads there
 */
function npmrcsFor(directory: string): string[] {
  const npmrc = join(directory, '.npmrc');
  const parent = dirname(directory);
  const above = parent === directory || existsSync(join(directory, '.git')) ? [] : npmrcsFor(parent);
  return existsSync(npmrc) ? [...above, npmrc] : above;
}

/** Installs one version of `@rjsf/utils` and `@rjsf/validator-ajv8` in a directory of its own and runs the cases there */
async function resultsUnder(
  version: string,
  major: 6 | 7,
  casesFile: string,
  signal?: AbortSignal,
): Promise<{ results: CaseResult[]; warnings: string }> {
  const dir = mkdtempSync(join(tmpdir(), `rjsf-v${major}-diff-`));
  try {
    writeFileSync(join(dir, 'package.json'), '{ "private": true, "type": "module" }\n');
    // npm reads a project's `.npmrc` only inside that project, so the app's registry and auth come along
    const npmrcs = npmrcsFor(process.cwd());
    if (npmrcs.length > 0) {
      writeFileSync(join(dir, '.npmrc'), npmrcs.map((npmrc) => readFileSync(npmrc, 'utf8')).join('\n'));
    }
    const packages = [`@rjsf/utils@${version}`, `@rjsf/validator-ajv8@${version}`];
    // Both versions import `react`, a peer, which a user's `legacy-peer-deps` or `omit` setting would leave out. Not
    // `--prefer-offline`: a packument cached before this v7 was published lacks it, and npm fails rather than refetch.
    // `--loglevel=error`, not `--silent`, which drops the reason from the error a failed install throws
    const install = [
      'install',
      '--no-audit',
      '--no-fund',
      '--loglevel=error',
      '--legacy-peer-deps=false',
      '--include=peer',
      // A copied `global` or `location` setting would install over the user's own global packages
      '--no-global',
      '--location=project',
      // A copied `workspaces=true` would fail the install, since its directory has none
      '--no-workspaces',
      ...packages,
    ];
    // npm is a `.cmd` script on Windows, which only a shell runs. Node warns of arguments passed beside `shell`, so they
    // go in the command, unquoted since they are this file's own
    await (process.platform === 'win32'
      ? run(['npm', ...install].join(' '), [], { cwd: dir, shell: true, signal })
      : run('npm', install, { cwd: dir, signal }));
    // From source, as the tests run it, the runner is TypeScript, which Node runs outside `node_modules`
    const extension = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
    const runner = join(dir, `runner${extension}`);
    copyFileSync(fileURLToPath(new URL(`./v7DiffRunner${extension}`, import.meta.url)), runner);
    const { stdout, stderr } = await run(process.execPath, [runner, casesFile, String(major)], {
      cwd: dir,
      maxBuffer: 1024 ** 3,
      signal,
    });
    return { results: JSON.parse(stdout) as CaseResult[], warnings: stderr.replace(/^(?=.)/gm, `v${major}: `) };
  } finally {
    // First, since it may hold a token and the rest can fail
    rmSync(join(dir, '.npmrc'), { force: true });
    // Retried, since Windows may hold a file for a moment after the process that used it ends
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

/**
 * Runs every case under v6.11.1 and under this codemod's own v7, and lists where they differ. Aborting `signal` stops
 * the installs and removes them
 */
export async function v7Diff(casesFile: string, signal?: AbortSignal): Promise<Difference[]> {
  const file = resolve(casesFile);
  readCases(file);
  const failed = new AbortController();
  const stop = signal ? AbortSignal.any([signal, failed.signal]) : failed.signal;
  const runs = [resultsUnder(V6, 6, file, stop), resultsUnder(VERSION, 7, file, stop)];
  try {
    const [v6, v7] = await Promise.all(runs);
    // What a version logs, such as an `allOf` it couldn't merge, explains a difference. Written once both installs are
    // removed, since writing to a closed stderr ends the process
    process.stderr.write(v6.warnings);
    process.stderr.write(v7.warnings);
    return compareResults(v6.results, v7.results);
  } catch (error) {
    // The caller may end the process on an error, so the other install is stopped and removed first
    failed.abort();
    await Promise.allSettled(runs);
    throw error;
  }
}
