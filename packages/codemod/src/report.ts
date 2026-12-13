import { lstatSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';

import { TRANSFORM_NAMES } from './v7/index.ts';
import { PROJECT_FILE } from './v7/packageJson.ts';

/** One thing a transform did or found, as `rjsf-v7-report.json` lists it */
export interface ReportEntry {
  /** The upgrade guide entry this is about, which is its file name without `.md` */
  slug: string;
  transform: string;
  /** `fixed`: rewritten. `flagged`: recognised and left for a person. `possible`: as `How it is built` in the README defines it */
  status: 'fixed' | 'flagged' | 'possible';
  file: string;
  /** The line in the file as it was before the run, which a rewrite may have moved */
  line: number;
  note?: string;
  /** The run-time warnings v7 logs for this entry, on a `flagged` or `possible` one, which `runtimeCheck` turns on */
  warning?: string[];
  /**
   * On a `flagged` or `possible` one the run's own rewrite leaves no later run to find, such as a comment directive
   * whose line it removed, so `mergeReports()` keeps it
   */
  once?: true;
}

/** The theme the theme-dependent transforms assumed for the files under one `package.json` */
export interface ThemeChoice {
  /** An `@rjsf` theme's name without its scope, `core` for none, or `null` where several are installed */
  theme: string | null;
  /** `option` for `--theme`, else the `package.json` it was read from, or `none` where none names an `@rjsf` package */
  from: string;
}

export interface Report {
  version: 'v7';
  /** The directory the run was made in, which the report's other paths are relative to */
  cwd: string;
  dry: boolean;
  transforms: string[];
  /** The components `--form` named, which the CLI passes again to each later run that adds to the report */
  forms: string[];
  themes: ThemeChoice[];
  entries: ReportEntry[];
  /** The run-time warnings the entries name, if any, and the line that makes every `migration` one throw; absent where nothing is `flagged` or `possible` */
  runtimeCheck?: { ids: string[]; snippet: string };
  /** Exported components that are a `Form`, which the files importing them need `--form <name>` to have covered */
  formHints: { file: string; name: string }[];
  /** Files left as they were, because they couldn't be read, parsed or written, each with the transforms that missed it */
  errors: { file: string; message: string; transforms: string[] }[];
}

/** Makes v7's `migration` warnings throw, for a test setup file or a development entry point */
const RUNTIME_CHECK =
  "import { setWarningOptions } from '@rjsf/utils';\nsetWarningOptions({ throwOn: ['migration'] });";

/** A report's `runtimeCheck`, to spread into it */
export function runtimeCheckFor(entries: readonly ReportEntry[]): Pick<Report, 'runtimeCheck'> {
  // Not only where an entry names a warning: the check also covers code the codemod can't see or trace
  if (entries.every(({ status }) => status === 'fixed')) {
    return {};
  }
  const ids = new Set(entries.flatMap(({ warning = [] }) => warning));
  return { runtimeCheck: { ids: [...ids].sort(), snippet: RUNTIME_CHECK } };
}

/**
 * The transforms a run put each file through, by the file's name in the report, and those it listed each directory's files
 * for. One it couldn't read isn't in it
 */
export type Covered = ReadonlyMap<string, readonly string[]>;

/** Whether nothing is at a path, and not only that it can't be reached */
function isGone(path: string) {
  try {
    return !lstatSync(path, { throwIfNoEntry: false });
  } catch (error) {
    // A directory above it is now a file
    return (error as NodeJS.ErrnoException).code === 'ENOTDIR';
  }
}

/**
 * Adds a run to the report of the ones before it. What was fixed stays, since the rewritten code no longer shows it, and
 * a finding gives way to what this run found with the same transform in the same file. `walked` names the directories the
 * run was given or found inside those, and not one it listed only for its `package.json`
 */
export function mergeReports(earlier: Report, run: Report, covered: Covered, walked: ReadonlySet<string>): Report {
  /**
   * The transforms the run put a file through. For one moved or deleted, that is all of them once the run walked the
   * nearest directory left above it, since none can find anything there
   */
  const ranOn = (file: string): readonly string[] => {
    const given = resolve(run.cwd, file);
    let path = given;
    while (isGone(path) && path !== dirname(path)) {
      path = dirname(path);
    }
    // What is left may be a file that took the place of a directory, which no run walks
    if (path !== given && lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
      path = dirname(path);
    }
    const left = relative(run.cwd, path);
    if (path !== given && walked.has(left)) {
      return TRANSFORM_NAMES;
    }
    // A directory listed only for its own project files says nothing of those in one that was moved from inside it
    const wasListed = path === dirname(given) && PROJECT_FILE.test(basename(given));
    return path === given || wasListed ? (covered.get(left) ?? []) : [];
  };
  const isStale = ({ file, transform, status, once }: ReportEntry) =>
    // A dry run rewrites nothing, so the next one finds the same fixes again
    (run.dry || (status !== 'fixed' && !once)) && ranOn(file).includes(transform);
  const entries = [...earlier.entries.filter((entry) => !isStale(entry)), ...run.entries];
  /** An earlier error, with only the transforms that haven't been through the file since, nor failed on it again */
  const left = (error: Report['errors'][number]) => {
    const again = run.errors.filter(({ file }) => file === error.file).flatMap(({ transforms }) => transforms);
    const done = [...ranOn(error.file), ...again];
    return { ...error, transforms: error.transforms.filter((name) => !done.includes(name)) };
  };
  return {
    version: run.version,
    cwd: run.cwd,
    dry: run.dry,
    transforms: [...new Set([...earlier.transforms, ...run.transforms])],
    // The CLI gave the run the earlier ones' too
    forms: run.forms,
    themes: [
      ...earlier.themes.filter(
        ({ theme, from }) =>
          !run.themes.some((choice) => choice.from === from && (from !== 'option' || choice.theme === theme)),
      ),
      ...run.themes,
    ],
    entries,
    formHints: [...earlier.formHints.filter(({ file }) => ranOn(file).length === 0), ...run.formHints],
    errors: [...earlier.errors.map(left).filter(({ transforms }) => transforms.length > 0), ...run.errors],
    ...runtimeCheckFor(entries),
  };
}
