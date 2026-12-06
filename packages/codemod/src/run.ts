import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import type { Report } from './report.ts';
import { createThemeFinder } from './theme.ts';
import { TRANSFORMS, transformSource } from './v7/index.ts';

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
      return SOURCE_FILE.test(entry.name) && !(entry.isSymbolicLink() && isDirectory(file)) ? [file] : [];
    });
  } catch (error) {
    if (isGiven) {
      throw error;
    }
    fail(path, error);
    return [];
  }
}

/** Runs the v7 codemod over `paths`, rewriting files in place unless `dry`, and returns the report */
// shortcut: one process, one file at a time; move to worker threads if a large app proves it slow
export function run({ paths, only, dry = false, forms, theme, cwd = process.cwd() }: RunOptions): Report {
  const unknown = only?.filter((name) => !TRANSFORMS.some((transform) => transform.name === name)) ?? [];
  if (unknown.length > 0) {
    throw new Error(
      `Unknown transform ${unknown.join(', ')}; the transforms are ${TRANSFORMS.map(({ name }) => name).join(', ')}.`,
    );
  }
  const themes = createThemeFinder(cwd, theme);
  const report: Report = {
    version: 'v7',
    dry,
    transforms: TRANSFORMS.map(({ name }) => name).filter((name) => !only || only.includes(name)),
    themes: [],
    entries: [],
    formHints: [],
    errors: [],
  };
  const fail = (path: string, error: unknown) =>
    report.errors.push({ file: relative(cwd, path), message: error instanceof Error ? error.message : String(error) });
  for (const path of new Set(paths.flatMap((given) => sourceFiles(resolve(cwd, given), fail)))) {
    const file = relative(cwd, path);
    try {
      const source = readFileSync(path, 'utf8');
      const result = transformSource(source, { file, only, forms, theme: themes.themeFor(path).theme });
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
  return report;
}
