import { isUtf8 } from 'node:buffer';
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import { runtimeCheckFor } from './report.ts';
import type { Covered, Report, ReportEntry } from './report.ts';
import { createThemeFinder } from './theme.ts';
import {
  appendedClasses,
  classesExtendedByInterpolation,
  classesInSkipped,
  classesKeptApart,
  classesWrittenOut,
  cssClasses,
  STYLESHEET,
  wordsIn,
} from './v7/cssClasses.ts';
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
/** `.sass` is taken too, so that one is reported, though `css-classes` can't read it */
const isStyles = (name: string) => STYLESHEET.test(name) || name.endsWith('.sass');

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
 * goes on, and each one it reads to `walked`. A symlinked directory isn't followed, since it may lead out of the project
 * or back into it
 */
function filesAt(
  path: string,
  reads: (name: string) => boolean,
  fail: (path: string, error: unknown) => void,
  walked?: (directory: string) => void,
  isGiven = true,
): string[] {
  try {
    if (!statSync(path).isDirectory()) {
      return [path];
    }
    const inside = readdirSync(path, { withFileTypes: true });
    walked?.(path);
    return inside.flatMap((entry) => {
      if (entry.isDirectory()) {
        const skipped = entry.name === 'node_modules' || entry.name.startsWith('.');
        return skipped ? [] : filesAt(join(path, entry.name), reads, fail, walked, false);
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

/** A stylesheet's text. A legacy `@charset` one read as UTF-8 would be written back with its other characters replaced */
function readStylesheet(path: string) {
  const bytes = readFileSync(path);
  if (!isUtf8(bytes)) {
    throw new Error('--css reads only UTF-8 stylesheets');
  }
  return bytes.toString('utf8');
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
function nearestProjectFiles(
  start: string,
  cwd: string,
  fail: (path: string, error: unknown) => void,
  listed: (directory: string) => void,
): string[] {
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
      const inside = readdirSync(directory, { withFileTypes: true });
      listed(directory);
      return inside
        .filter((entry) => entry.isFile() && PROJECT_FILE.test(entry.name))
        .map((entry) => join(directory, entry.name));
    } catch (error) {
      fail(directory, error);
      return [];
    }
  });
}

/** Marks each finding that `again`, what a run over the rewritten file gives, no longer has */
function markOnce(
  entries: readonly ReportEntry[],
  again: readonly ReportEntry[],
  lineBefore = (line: number) => line,
): ReportEntry[] {
  const keyOf = ({ slug, transform, status, note }: ReportEntry) => JSON.stringify([slug, transform, status, note]);
  const left = again.map((entry) => ({ key: keyOf(entry), line: lineBefore(entry.line) }));
  const kept = new Set<ReportEntry>();
  // Matched one for one: first those on the same line, so that one the rewrite removed doesn't take the match of another
  // with its note, then the rest, since a line the rewrite joined to the one above maps to that one
  for (const sameLine of [true, false]) {
    for (const entry of entries.filter((each) => !kept.has(each))) {
      const at = left.findIndex(({ key, line }) => key === keyOf(entry) && (!sameLine || line === entry.line));
      if (at >= 0) {
        left.splice(at, 1);
        kept.add(entry);
      }
    }
  }
  return entries.map((entry) => (entry.status === 'fixed' || kept.has(entry) ? entry : { ...entry, once: true }));
}

/** Runs the v7 codemod over `paths`, rewriting files in place unless `dry`, and returns the report */
export function run(options: RunOptions): Report {
  return runCovering(options).report;
}

/** `run()`, with what it covered, which `mergeReports()` needs */
// shortcut: one process, one file at a time; move to worker threads if a large app proves it slow
export function runCovering({ paths, only, dry = false, forms, theme, css = [], cwd = process.cwd() }: RunOptions): {
  report: Report;
  covered: Covered;
  walked: ReadonlySet<string>;
} {
  const unknown = only?.filter((name) => !TRANSFORM_NAMES.includes(name)) ?? [];
  if (unknown.length > 0) {
    throw new Error(`Unknown transform ${unknown.join(', ')}; the transforms are ${TRANSFORM_NAMES.join(', ')}.`);
  }
  if (only?.includes(cssClasses.name) && css.length === 0) {
    throw new Error(`${cssClasses.name} reads only the stylesheets --css names; pass --css with them.`);
  }
  const runs = (name: string) => !only || only.includes(name);
  const transformsOf = {
    project: [packageJson.name],
    source: TRANSFORMS.map(({ name }) => name),
    stylesheet: [cssClasses.name],
  };
  const reads = {
    project: transformsOf.project.some(runs),
    source: transformsOf.source.some(runs),
    stylesheet: css.length > 0 && transformsOf.stylesheet.some(runs),
  };
  const named = paths.map((path) => resolve(cwd, path));
  // A shell's `--css *.css` gives --css the first file and leaves the others here, which name no source or project to read
  const given = named.filter((path) => !(reads.stylesheet && isStyles(path)));
  const themes = createThemeFinder(cwd, theme);
  const report: Report = {
    version: 'v7',
    cwd: resolve(cwd),
    dry,
    transforms: TRANSFORM_NAMES.filter((name) => runs(name) && (name === cssClasses.name ? css : given).length > 0),
    forms: [...(forms ?? [])],
    themes: [],
    entries: [],
    formHints: [],
    errors: [],
  };
  /** Those that read the files in a directory of `paths` */
  const walkTransforms = [...transformsOf.source, ...transformsOf.project];
  const failIn = (transforms: string[]) => (path: string, error: unknown) => {
    const missed = transforms.filter(runs);
    report.errors.push({
      file: relative(cwd, path),
      message: error instanceof Error ? error.message : String(error),
      // Where `--only` leaves none of them, all, since a merge drops an error that lists none
      transforms: missed.length > 0 ? missed : transforms,
    });
  };
  const failStyles = failIn(transformsOf.stylesheet);
  const covered = new Map<string, string[]>();
  const cover = (transforms: string[]) => (path: string) => {
    const file = relative(cwd, path);
    covered.set(file, [...(covered.get(file) ?? []), ...transforms.filter(runs)]);
  };
  const walked = new Set<string>();
  const walk = (transforms: string[]) => (path: string) => {
    walked.add(relative(cwd, path));
    cover(transforms)(path);
  };
  // Looked up once per directory, since a shell glob may give many files in one
  const directories = new Set(given.map((path) => (isDirectory(path) ? path : dirname(path))));
  const inCss = [
    ...new Set(
      (reads.stylesheet ? css : [])
        .map((path) => resolve(cwd, path))
        .flatMap((path) => filesAt(path, isStyles, failStyles, walk(transformsOf.stylesheet))),
    ),
  ];
  const stylesheets = new Set(inCss.filter((path) => STYLESHEET.test(path)));
  // A file given by name is returned whatever it is, and renaming classes in source could hit the app's own
  for (const path of inCss.filter((file) => !stylesheets.has(file))) {
    // What missed a source or project file is the transforms that read it, since `css-classes` never will
    const others = PROJECT_FILE.test(basename(path)) ? transformsOf.project : transformsOf.source;
    const fail = isStyles(path) ? failStyles : failIn(others);
    fail(path, new Error('--css takes .css, .scss and .less files'));
  }
  const unnamed = named.filter((path) => !given.includes(path) && !inCss.includes(path));
  for (const path of unnamed) {
    failStyles(path, new Error('a stylesheet is read only where --css names it; separate several with commas'));
  }
  /** A file's text, or none where it can't be read, which the loop below reports */
  const textOf = (path: string) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return '';
    }
  };
  const inSkipped = (path: string) => classesInSkipped(textOf(path));
  const sources = [...unnamed, ...inCss.filter(isStyles)].map(textOf);
  const words = wordsIn(sources);
  const unwritable = new Map<string, unknown>();
  // An `@extend` or mixin call in one stylesheet may name a class rule another keeps, so each keeps what any of them does
  const kept = [
    ...classesExtendedByInterpolation(sources),
    ...[...unnamed, ...inCss.filter((path) => path.endsWith('.sass'))].flatMap(inSkipped),
    ...[...stylesheets].flatMap((path) => {
      try {
        const source = readStylesheet(path);
        const file = relative(cwd, path);
        const appended = appendedClasses(source, file, words);
        // It throws where the loop below leaves the stylesheet alone
        const { output } = cssClasses.run(source, file, themes.themeFor(path).theme);
        try {
          // A dry run checks too, or it would report renames that the real one keeps back
          accessSync(path, constants.W_OK);
          return appended;
        } catch (error) {
          // One with nothing to rename needs no write, so it holds back no other
          if (output === source) {
            return appended;
          }
          unwritable.set(path, error);
          return [...appended, ...inSkipped(path)];
        }
      } catch {
        // The loop below reports a stylesheet it can't read or parse
        return inSkipped(path);
      }
    }),
  ];
  const writtenOut = classesWrittenOut(sources);
  const keptApart = [...stylesheets].flatMap((path) => {
    try {
      return classesKeptApart(readStylesheet(path), relative(cwd, path), themes.themeFor(path).theme, writtenOut);
    } catch {
      // `kept` has each class it names
      return [];
    }
  });
  const files = new Set([
    ...given.flatMap((path) =>
      filesAt(
        path,
        (name) => SOURCE_FILE.test(name) || PROJECT_FILE.test(name),
        failIn(walkTransforms),
        walk(walkTransforms),
      ),
    ),
    ...(reads.project
      ? [...directories].flatMap((directory) =>
          nearestProjectFiles(directory, cwd, failIn(transformsOf.project), cover(transformsOf.project)),
        )
      : []),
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
    const fail = failIn(transformsOf[kind]);
    try {
      const source = kind === 'stylesheet' ? readStylesheet(path) : readFileSync(path, 'utf8');
      const transform = (text: string) => {
        if (kind === 'stylesheet') {
          return cssClasses.run(text, file, themes.themeFor(path).theme, kept, words, keptApart);
        }
        return kind === 'project'
          ? packageJson.run(text, file)
          : transformSource(text, { file, only, forms, theme: themes.themeFor(path).theme });
      };
      const result = transform(source);
      let { entries } = result;
      // It keeps its own classes, so no write fails to report it
      if (unwritable.has(path)) {
        fail(path, unwritable.get(path));
      }
      if (!dry && result.output !== source) {
        if (entries.some(({ status }) => status !== 'fixed')) {
          entries = markOnce(entries, transform(result.output).entries, result.lineBefore);
        }
        writeFileSync(path, result.output);
      }
      cover(transformsOf[kind])(path);
      report.entries.push(...entries);
      report.formHints.push(...result.exportedForms.map((name) => ({ file, name })));
    } catch (error) {
      fail(path, error);
    }
  }
  report.themes = themes.choices();
  return { report: { ...report, ...runtimeCheckFor(report.entries) }, covered, walked };
}
