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
