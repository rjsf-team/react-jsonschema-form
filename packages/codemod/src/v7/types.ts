import type { Collection, JSCodeshift } from 'jscodeshift';

import type { ReportEntry } from '../report.ts';
import type { Edits } from './edits.ts';

/** What a transform is given for one file. It finds nodes in `root`, changes the source through `edits`, and reports */
export interface TransformContext {
  j: JSCodeshift;
  root: Collection;
  /** The file's path as the report gives it */
  file: string;
  /** The changes to the file's source, made at the offsets of the nodes found in `root` */
  edits: Edits;
  /**
   * A string literal holding `value`, in the quote style the file's own string literals mostly use, or for a JSX
   * attribute's value, its attribute values, which a formatter may quote differently
   */
  quoted: (value: string, where?: 'attribute') => string;
  /** The local names bound to a `Form` in this file, `--form` names included */
  forms: ReadonlySet<string>;
  /** Whether the file imports from an `@rjsf` package */
  importsRjsf: boolean;
  /** The theme that renders this file, or `null` where it can't be told */
  theme: string | null;
  /** Takes the node an entry is about, or its line where an earlier transform hasn't changed the source */
  report: (
    entry: Pick<ReportEntry, 'slug' | 'status' | 'note'> & {
      /** Whether the construct reported is one the entry's run-time warning watches, so the entry names its ID */
      warns?: boolean;
    } & ({ line: number | undefined } | { node: unknown }),
  ) => void;
}

export interface Transform {
  name: string;
  /** The guide entries whose ` ```diff codemod ` blocks this transform is tested against */
  guideFixtures: string[];
  run: (context: TransformContext) => void;
}
