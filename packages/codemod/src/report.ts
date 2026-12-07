/** One thing a transform did or found, as `rjsf-v7-report.json` lists it */
export interface ReportEntry {
  /** The upgrade guide entry this is about, which is its file name without `.md` */
  slug: string;
  transform: string;
  /** `fixed`: rewritten. `flagged`: recognised and left for a person. `possible`: matched by name alone, or with a value it can't read */
  status: 'fixed' | 'flagged' | 'possible';
  file: string;
  line: number;
  note?: string;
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
  /** Exported components that are a `Form`, which the files importing them need `--form <name>` to have covered */
  formHints: { file: string; name: string }[];
  /** Files left as they were, because they couldn't be read, parsed or written */
  errors: { file: string; message: string }[];
}
