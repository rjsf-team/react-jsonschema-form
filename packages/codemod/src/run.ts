import { isUtf8 } from 'node:buffer';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import type { Report } from './report.ts';
import { createThemeFinder } from './theme.ts';
import { appendedClasses, cssClasses, STYLESHEET } from './v7/cssClasses.ts';
import { TRANSFORM_NAMES, TRANSFORMS, transformSource } from './v7/index.ts';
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
  /** The stylesheets and directories of them to rename core's marker classes in, which `paths` never reads */
  css?: readonly string[];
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
 * The files at a path whose names `reads` takes. A directory it can't read inside the given one goes to `fail`, so the run
 * goes on. A symlinked directory isn't followed, since it may lead out of the project or back into it
 */
function filesAt(
  path: string,
  reads: (name: string) => boolean,
  fail: (path: string, error: unknown) => void,
  isGiven = true,
): string[] {
  try {
    if (!statSync(path).isDirectory()) {
      return [path];
    }
    return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isDirectory()) {
        const skipped = entry.name === 'node_modules' || entry.name.startsWith('.');
        return skipped ? [] : filesAt(join(path, entry.name), reads, fail, false);
      }
      const file = join(path, entry.name);
      return reads(entry.name) && !(entry.isSymbolicLink() && isDirectory(file)) ? [file] : [];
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

/** Runs the v7 codemod over `paths`, rewriting files in place unless `dry`, and returns the report */
// shortcut: one process, one file at a time; move to worker threads if a large app proves it slow
export function run({ paths, only, dry = false, forms, theme, css = [], cwd = process.cwd() }: RunOptions): Report {
  const unknown = only?.filter((name) => !TRANSFORM_NAMES.includes(name)) ?? [];
  if (unknown.length > 0) {
    throw new Error(`Unknown transform ${unknown.join(', ')}; the transforms are ${TRANSFORM_NAMES.join(', ')}.`);
  }
  if (only?.includes(cssClasses.name) && css.length === 0) {
    throw new Error(`${cssClasses.name} reads only the stylesheets --css names; pass --css with them.`);
  }
  const reads = {
    project: !only || only.includes(packageJson.name),
    source: !only || only.some((name) => TRANSFORMS.some((transform) => transform.name === name)),
    stylesheet: css.length > 0 && (!only || only.includes(cssClasses.name)),
  };
  const named = paths.map((path) => resolve(cwd, path));
  // A shell's `--css *.css` gives --css the first file and leaves the others here, which name no source or project to read
  const given = named.filter((path) => !(reads.stylesheet && STYLESHEET.test(path)));
  const themes = createThemeFinder(cwd, theme);
  const report: Report = {
    version: 'v7',
    dry,
    transforms: TRANSFORM_NAMES.filter(
      (name) => (!only || only.includes(name)) && (name === cssClasses.name ? css : given).length > 0,
    ),
    themes: [],
    entries: [],
    formHints: [],
    errors: [],
  };
  const fail = (path: string, error: unknown) =>
    report.errors.push({ file: relative(cwd, path), message: error instanceof Error ? error.message : String(error) });
  // Looked up once per directory, since a shell glob may give many files in one
  const directories = new Set(given.map((path) => (isDirectory(path) ? path : dirname(path))));
  const stylesheets = new Set(
    [
      ...new Set(
        (reads.stylesheet ? css : [])
          .map((path) => resolve(cwd, path))
          // `.sass` is taken so one under a directory is reported too, and the set reports it once
          .flatMap((path) => filesAt(path, (name) => STYLESHEET.test(name) || name.endsWith('.sass'), fail)),
      ),
    ].filter((path) => {
      // A file given by name is returned whatever it is, and renaming classes in source could hit the app's own
      const isStylesheet = STYLESHEET.test(path);
      if (!isStylesheet) {
        fail(path, new Error('--css takes .css, .scss and .less files'));
      }
      return isStylesheet;
    }),
  );
  // An `@extend` or mixin call in one stylesheet may name a class rule another keeps, so each keeps what any of them does
  const appended = [...stylesheets].flatMap((path) => {
    try {
      return appendedClasses(readFileSync(path, 'utf8'), relative(cwd, path));
    } catch {
      // The loop below reports a stylesheet it can't read or parse
      return [];
    }
  });
  for (const path of named.filter((file) => !given.includes(file) && !stylesheets.has(file))) {
    fail(path, new Error('a stylesheet is read only where --css names it; separate several with commas'));
  }
  const files = new Set([
    ...given.flatMap((path) => filesAt(path, (name) => SOURCE_FILE.test(name) || PROJECT_FILE.test(name), fail)),
    ...(reads.project ? [...directories].flatMap((directory) => nearestProjectFiles(directory, cwd, fail)) : []),
    ...stylesheets,
  ]);
  const toRead = [...files]
    .map((path) => {
      if (stylesheets.has(path)) {
        return { path, kind: 'stylesheet' as const };
      }
      return { path, kind: PROJECT_FILE.test(basename(path)) ? ('project' as const) : ('source' as const) };
    })
    .filter(({ kind }) => reads[kind]);
  for (const { path, kind } of toRead) {
    const file = relative(cwd, path);
    try {
      const source = readFileSync(path, 'utf8');
      let result;
      if (kind === 'stylesheet') {
        // A legacy `@charset` stylesheet read as UTF-8 would be written back with its other characters replaced
        if (source.includes('\uFFFD') && !isUtf8(readFileSync(path))) {
          throw new Error('--css reads only UTF-8 stylesheets');
        }
        result = cssClasses.run(source, file, themes.themeFor(path).theme, appended);
      } else if (kind === 'project') {
        result = packageJson.run(source, file);
      } else {
        result = transformSource(source, { file, only, forms, theme: themes.themeFor(path).theme });
      }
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
