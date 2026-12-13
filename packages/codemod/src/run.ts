import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import type { Report } from './report.ts';
import { createThemeFinder } from './theme.ts';
import { TRANSFORM_NAMES, transformSource } from './v7/index.ts';
import { packageJson, PROJECT_FILE } from './v7/packageJson.ts';

export interface RunOptions {
  /** The files and directories to transform */
  paths: readonly string[];
  /** The transforms to run, by name; all of them when omitted */
  only?: readonly string[];
  /** Report what would change and write nothing */
  dry?: boolean;
  /** Names of the app's own components to treat as a `Form` */
  forms?: readonly string[];
  /** The theme that renders the files, in place of reading it from each file's nearest `package.json` */
  theme?: string;
  /** The directory `paths` and the report's file names are relative to */
  cwd?: string;
}

const SOURCE_FILE = /(?<!\.d)\.[cm]?[jt]sx?$/;

/** Whether a path leads to a directory, for a symlink, whose target may not exist */
function isDirectory(path: string) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * The source files at a path. A directory it can't read inside the given one goes to `fail`, so the run goes on. A
 * symlinked directory isn't followed, since it may lead out of the project or back into it
 */
function sourceFiles(path: string, fail: (path: string, error: unknown) => void, isGiven = true): string[] {
  try {
    if (!statSync(path).isDirectory()) {
      return [path];
    }
    return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isDirectory()) {
        const skipped = entry.name === 'node_modules' || entry.name.startsWith('.');
        return skipped ? [] : sourceFiles(join(path, entry.name), fail, false);
      }
      const file = join(path, entry.name);
      const read = SOURCE_FILE.test(entry.name) || PROJECT_FILE.test(entry.name);
      return read && !(entry.isSymbolicLink() && isDirectory(file)) ? [file] : [];
    });
  } catch (error) {
    if (isGiven) {
      throw error;
    }
    fail(path, error);
    return [];
  }
}

/** Whether a directory is a workspace's root, where npm, Yarn and pnpm read the overrides for every package in it */
function isWorkspaceRoot(directory: string) {
  if (existsSync(join(directory, 'pnpm-workspace.yaml'))) {
    return true;
  }
  try {
    return 'workspaces' in JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    // One that can't be read is reported when the run reads it as a project file
    return false;
  }
}

/**
 * The `package-json` files of the nearest directory at or above `start` that holds a `package.json`, so a run on `src/`
 * reads the app's own, and of the workspace root above it, whose overrides would hold the raised ranges back. The search
 * stops at `cwd` and at a git root, so it never changes a file outside the directory the run started in or the project.
 */
function nearestProjectFiles(start: string, cwd: string, fail: (path: string, error: unknown) => void): string[] {
  const top = resolve(cwd);
  const found: string[] = [];
  for (let directory = start; ; directory = dirname(directory)) {
    if (existsSync(join(directory, 'package.json'))) {
      const isRoot = isWorkspaceRoot(directory);
      if (found.length === 0 || isRoot) {
        found.push(directory);
      }
      if (isRoot) {
        break;
      }
    }
    // A git root is the edge of the project, so a workspace in a directory above it is another project's
    if (existsSync(join(directory, '.git'))) {
      break;
    }
    const fromTop = relative(top, directory);
    if (fromTop === '' || fromTop === '..' || fromTop.startsWith(`..${sep}`) || isAbsolute(fromTop)) {
      break;
    }
  }
  return found.flatMap((directory) => {
    try {
      return readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && PROJECT_FILE.test(entry.name))
        .map((entry) => join(directory, entry.name));
    } catch (error) {
      fail(directory, error);
      return [];
    }
  });
}

/** Makes v7's `migration` warnings throw, for a test setup file or a development entry point */
const RUNTIME_CHECK =
  "import { setWarningOptions } from '@rjsf/utils';\nsetWarningOptions({ throwOn: ['migration'] });";

/** Runs the v7 codemod over `paths`, rewriting files in place unless `dry`, and returns the report */
// shortcut: one process, one file at a time; move to worker threads if a large app proves it slow
export function run({ paths, only, dry = false, forms, theme, cwd = process.cwd() }: RunOptions): Report {
  const unknown = only?.filter((name) => !TRANSFORM_NAMES.includes(name)) ?? [];
  if (unknown.length > 0) {
    throw new Error(`Unknown transform ${unknown.join(', ')}; the transforms are ${TRANSFORM_NAMES.join(', ')}.`);
  }
  const themes = createThemeFinder(cwd, theme);
  const report: Report = {
    version: 'v7',
    dry,
    transforms: TRANSFORM_NAMES.filter((name) => !only || only.includes(name)),
    themes: [],
    entries: [],
    formHints: [],
    errors: [],
  };
  const fail = (path: string, error: unknown) =>
    report.errors.push({ file: relative(cwd, path), message: error instanceof Error ? error.message : String(error) });
  const readsProject = !only || only.includes(packageJson.name);
  const readsSource = !only || only.some((name) => name !== packageJson.name);
  const given = paths.map((path) => resolve(cwd, path));
  // Looked up once per directory, since a shell glob may give many files in one
  const directories = new Set(given.map((path) => (isDirectory(path) ? path : dirname(path))));
  const files = new Set([
    ...given.flatMap((path) => sourceFiles(path, fail)),
    ...(readsProject ? [...directories].flatMap((directory) => nearestProjectFiles(directory, cwd, fail)) : []),
  ]);
  const toRead = [...files]
    .map((path) => ({ path, isProjectFile: PROJECT_FILE.test(basename(path)) }))
    .filter(({ isProjectFile }) => (isProjectFile ? readsProject : readsSource));
  for (const { path, isProjectFile } of toRead) {
    const file = relative(cwd, path);
    try {
      const source = readFileSync(path, 'utf8');
      const result = isProjectFile
        ? packageJson.run(source, file)
        : transformSource(source, { file, only, forms, theme: themes.themeFor(path).theme });
      if (!dry && result.output !== source) {
        writeFileSync(path, result.output);
      }
      report.entries.push(...result.entries);
      report.formHints.push(...result.exportedForms.map((name) => ({ file, name })));
    } catch (error) {
      fail(path, error);
    }
  }
  report.themes = themes.choices();
  // Not only where an entry names a warning: the check also covers code the codemod can't see or trace
  if (report.entries.some(({ status }) => status !== 'fixed')) {
    const ids = new Set(report.entries.flatMap(({ warning = [] }) => warning));
    report.runtimeCheck = { ids: [...ids].sort(), snippet: RUNTIME_CHECK };
  }
  return report;
}
