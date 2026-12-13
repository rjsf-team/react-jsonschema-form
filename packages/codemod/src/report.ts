import { TRANSFORMS } from './v7/index.ts';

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
  dry: boolean;
  transforms: string[];
  themes: ThemeChoice[];
  entries: ReportEntry[];
  /** The run-time warnings the entries name, if any, and the line that makes every `migration` one throw; absent where nothing is `flagged` or `possible` */
  runtimeCheck?: { ids: string[]; snippet: string };
  /** Exported components that are a `Form`, which the files importing them need `--form <name>` to have covered */
  formHints: { file: string; name: string }[];
  /** Files left as they were, because they couldn't be read, parsed or written */
  errors: { file: string; message: string }[];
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
 * The transforms a run put each file through, by the file's name in the report, and each directory it read the source
 * files of. One it couldn't read isn't in it
 */
export type Covered = ReadonlyMap<string, readonly string[]>;

/**
 * Adds a run to the report of the ones before it. What was fixed stays, since the rewritten code no longer shows it, and
 * a finding gives way to what this run found with the same transform in the same file
 */
export function mergeReports(earlier: Report, run: Report, covered: Covered): Report {
  const isStale = ({ file, transform, status, once }: ReportEntry) =>
    // A dry run rewrites nothing, so the next one finds the same fixes again
    (run.dry || (status !== 'fixed' && !once)) && covered.get(file)?.includes(transform);
  const entries = [...earlier.entries.filter((entry) => !isStale(entry)), ...run.entries];
  const isSource = (name: string) => TRANSFORMS.some((transform) => transform.name === name);
  /** Whether what failed earlier has caught up, which an `--only` run leaves short of the other source transforms */
  const isDone = (file: string) => {
    const ran = covered.get(file);
    return ran && (!ran.some(isSource) || earlier.transforms.every((name) => !isSource(name) || ran.includes(name)));
  };
  return {
    version: run.version,
    dry: run.dry,
    transforms: [...new Set([...earlier.transforms, ...run.transforms])],
    themes: [
      ...earlier.themes.filter(
        ({ theme, from }) =>
          !run.themes.some((choice) => choice.from === from && (from !== 'option' || choice.theme === theme)),
      ),
      ...run.themes,
    ],
    entries,
    formHints: [...earlier.formHints.filter(({ file }) => !covered.has(file)), ...run.formHints],
    errors: [
      ...earlier.errors.filter(({ file }) => !isDone(file) && !run.errors.some((error) => error.file === file)),
      ...run.errors,
    ],
    ...runtimeCheckFor(entries),
  };
}
