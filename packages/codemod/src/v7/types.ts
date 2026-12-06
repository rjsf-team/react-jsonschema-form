import type { Collection, JSCodeshift } from 'jscodeshift';

import type { ReportEntry } from '../report.ts';

/** What a transform is given for one file. It edits `root` in place and reports what it did or found */
export interface TransformContext {
  j: JSCodeshift;
  root: Collection;
  /** The local names bound to a `Form` in this file, `--form` names included */
  forms: ReadonlySet<string>;
  /** Whether the file imports from an `@rjsf` package */
  importsRjsf: boolean;
  /** The theme that renders this file, or `null` where it can't be told */
  theme: string | null;
  /** Every edit needs a `fixed` entry: a file with none is written back as it was read, whatever was done to `root` */
  report: (entry: Pick<ReportEntry, 'slug' | 'status' | 'note'> & { line: number | undefined }) => void;
}

export interface Transform {
  name: string;
  /** The guide entries whose ` ```diff codemod ` blocks this transform is tested against */
  guideFixtures: string[];
  run: (context: TransformContext) => void;
}
