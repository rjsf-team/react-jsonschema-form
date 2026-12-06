import jscodeshift from 'jscodeshift';

import type { ReportEntry } from '../report.ts';
import { applyEdits, createEdits } from './edits.ts';
import { formProps } from './formProps.ts';
import { exportedFormNames, formNames, importsRjsf } from './forms.ts';
import { parse } from './parse.ts';
import { signatures } from './signatures.ts';
import type { Transform } from './types.ts';

/** Every v7 transform, in the order they run */
export const TRANSFORMS: readonly Transform[] = [formProps, signatures];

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

/**
 * Runs the v7 transforms over one file's source. It throws what the parser throws on a file it can't parse, and throws
 * when a transform's edits leave the file unparseable, so that file is reported and not written.
 */
export function transformSource(
  source: string,
  { file, only, forms = [], theme = null }: TransformOptions,
): TransformResult {
  // Nothing here can match a file that names neither an @rjsf package nor a `--form` component, so it isn't parsed
  if (!source.includes('@rjsf/') && !forms.some((name) => source.includes(name))) {
    return { output: source, entries: [], exportedForms: [] };
  }
  const j = jscodeshift;
  let output = source;
  let root = parse(output, file);
  // Counted on the file's own string literals, since an apostrophe in JSX text or a comment says nothing about them
  const literals = root.find(j.StringLiteral).paths();
  const quoteOf = (counted: typeof literals, fallback: string) => {
    const singles = counted.filter(({ node }) => String(node.extra?.raw).startsWith("'")).length;
    const doubles = counted.length - singles;
    if (singles === doubles) {
      return fallback;
    }
    return singles > doubles ? "'" : '"';
  };
  const isAttributeValue = (path: (typeof literals)[number]) => j.JSXAttribute.check(path.parent?.node);
  const quote = quoteOf(
    literals.filter((path) => !isAttributeValue(path)),
    '"',
  );
  // A formatter may quote attribute values apart from other strings, as Prettier's `jsxSingleQuote` does
  const attributeQuote = quoteOf(literals.filter(isAttributeValue), quote);
  const quoted = (value: string, where?: 'attribute') =>
    where === 'attribute' ? `${attributeQuote}${value}${attributeQuote}` : `${quote}${value}${quote}`;
  const entries: ReportEntry[] = [];
  for (const { name, run } of TRANSFORMS.filter((transform) => !only || only.includes(transform.name))) {
    const edits = createEdits(output);
    const own: ReportEntry[] = [];
    run({
      j,
      root,
      file,
      edits,
      quoted,
      forms: formNames(j, root, forms),
      importsRjsf: importsRjsf(j, root),
      theme,
      report: ({ line = 0, ...entry }) => own.push({ transform: name, file, line, ...entry }),
    });
    // Rules report in the order they run; a stable sort puts them back in source order. Each transform's lines count in
    // the source the one before it wrote, so they are sorted apart
    entries.push(...own.sort((a, b) => a.line - b.line));
    if (edits.edits.length > 0) {
      // Each transform finds its nodes in the source the one before it wrote
      output = applyEdits(output, edits.edits);
      try {
        root = parse(output, file);
      } catch (error) {
        throw new Error(`${name} wrote code that doesn't parse, so the file was left as it was: ${String(error)}`, {
          cause: error,
        });
      }
    }
  }
  return { output, entries, exportedForms: exportedFormNames(j, root, formNames(j, root, forms)) };
}
