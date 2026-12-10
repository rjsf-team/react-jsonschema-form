import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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

const run = promisify(execFile);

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
        (item.formData === undefined || (Array.isArray(item.formData) && item.formData.length !== 0)),
    );
  if (!valid) {
    throw new Error(`${file} must hold an array of { "name", "schema", "formData"?: [at least one] } objects`);
  }
  return cases as DiffCase[];
}

/** Installs one version of `@rjsf/utils` and `@rjsf/validator-ajv8` in a directory of its own and runs the cases there */
async function resultsUnder(version: string, major: 6 | 7, casesFile: string): Promise<CaseResult[]> {
  const dir = mkdtempSync(join(tmpdir(), `rjsf-v${major}-diff-`));
  try {
    writeFileSync(join(dir, 'package.json'), '{ "private": true, "type": "module" }\n');
    // npm reads a project's `.npmrc` only inside that project, so the app's registry and auth come along
    const npmrc = join(process.cwd(), '.npmrc');
    if (existsSync(npmrc)) {
      copyFileSync(npmrc, join(dir, '.npmrc'));
    }
    const packages = [`@rjsf/utils@${version}`, `@rjsf/validator-ajv8@${version}`];
    // npm is a `.cmd` script on Windows, which only a shell runs; the arguments are this file's own
    const shell = process.platform === 'win32';
    // Both versions import `react`, a peer, which a user's `legacy-peer-deps` setting would leave out. Not
    // `--prefer-offline`: a packument cached before this v7 was published lacks it, and npm fails rather than refetch.
    // `--loglevel=error`, not `--silent`, which drops the reason from the error a failed install throws
    const install = ['install', '--no-audit', '--no-fund', '--loglevel=error', '--legacy-peer-deps=false', ...packages];
    await run('npm', install, { cwd: dir, shell });
    // From source, as the tests run it, the runner is TypeScript, which Node runs outside `node_modules`
    const extension = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
    const runner = join(dir, `runner${extension}`);
    copyFileSync(fileURLToPath(new URL(`./v7DiffRunner${extension}`, import.meta.url)), runner);
    const { stdout, stderr } = await run(process.execPath, [runner, casesFile, String(major)], {
      cwd: dir,
      encoding: 'utf8',
      maxBuffer: 1024 ** 3,
    });
    // What a version logs, such as an `allOf` it couldn't merge, explains a difference
    process.stderr.write(stderr.replace(/^(?=.)/gm, `v${major}: `));
    return JSON.parse(stdout) as CaseResult[];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs every case under v6.11.1 and under this codemod's own v7, and lists where they differ */
export async function v7Diff(casesFile: string): Promise<Difference[]> {
  const file = resolve(casesFile);
  readCases(file);
  const [v6, v7] = await Promise.all([resultsUnder(V6, 6, file), resultsUnder(VERSION, 7, file)]);
  return compareResults(v6, v7);
}
