import jscodeshift from 'jscodeshift';

import type { ReportEntry } from '../report.ts';
import { formProps } from './formProps.ts';
import { exportedFormNames, formNames, importsRjsf } from './forms.ts';
import type { Transform } from './types.ts';

/** Every v7 transform, in the order they run */
export const TRANSFORMS: readonly Transform[] = [formProps];

export interface TransformOptions {
  /** The file's path as the report gives it; its extension picks the parser */
  file: string;
  only?: readonly string[];
  forms?: readonly string[];
  theme?: string | null;
}

export interface TransformResult {
  /** The file's new source, which is the source it was given when nothing was rewritten */
  output: string;
  entries: ReportEntry[];
  /** The names the file exports a `Form` under */
  exportedForms: string[];
}

/** Runs the v7 transforms over one file's source. It throws what the parser throws on a file it can't parse */
export function transformSource(
  source: string,
  { file, only, forms = [], theme = null }: TransformOptions,
): TransformResult {
  // Nothing here can match a file that names neither an @rjsf package nor a `--form` component, so it isn't parsed
  if (!source.includes('@rjsf/') && !forms.some((name) => source.includes(name))) {
    return { output: source, entries: [], exportedForms: [] };
  }
  const j = jscodeshift.withParser(/\.[cm]?ts$/.test(file) ? 'ts' : 'tsx');
  const root = j(source);
  // Quotes are counted on the file's own string literals, before a transform adds any, since an apostrophe in JSX
  // text or a comment says nothing about them
  const literals = root.find(j.StringLiteral).nodes();
  const singles = literals.filter(({ extra }) => String(extra?.raw).startsWith("'")).length;
  const entries: ReportEntry[] = [];
  const names = formNames(j, root, forms);
  const context = { j, root, forms: names, importsRjsf: importsRjsf(j, root), theme };
  for (const { name, run } of TRANSFORMS) {
    if (!only || only.includes(name)) {
      run({ ...context, report: ({ line = 0, ...entry }) => entries.push({ transform: name, file, line, ...entry }) });
    }
  }
  // A rewritten node is printed in the quote style, line ending and indentation the file mostly uses
  const quote = singles > literals.length - singles ? 'single' : 'double';
  const count = (pattern: RegExp) => source.match(pattern)?.length ?? 0;
  const crlf = count(/\r\n/g);
  const lineTerminator = crlf > count(/\n/g) - crlf ? '\r\n' : '\n';
  // recast prints every line with that one ending, so a file nothing rewrote is returned as it was read
  const fixed = entries.some(({ status }) => status === 'fixed');
  return {
    output: fixed ? root.toSource({ quote, lineTerminator, useTabs: count(/^\t/gm) > count(/^ /gm) }) : source,
    entries,
    exportedForms: exportedFormNames(j, root, names),
  };
}
