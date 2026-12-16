import jscodeshift from 'jscodeshift';

import type { ReportEntry } from '../report.ts';
import { cssClasses } from './cssClasses.ts';
import { applyEdits, createEdits, offsetBefore, rangeOf } from './edits.ts';
import type { Edit } from './edits.ts';
import { fieldPath } from './fieldPath.ts';
import { flag } from './flag.ts';
import { formProps } from './formProps.ts';
import { exportedFormNames, formNames, importsRjsf } from './forms.ts';
import { removeOrphanedImports } from './importEdits.ts';
import { imports } from './imports.ts';
import { packageJson } from './packageJson.ts';
import { parse } from './parse.ts';
import { renames } from './renames.ts';
import { signatures } from './signatures.ts';
import type { Transform } from './types.ts';
import { uiSchema } from './uiSchema.ts';
import { WARNINGS } from './warnings.ts';

/** Every v7 transform, in the order they run */
export const TRANSFORMS: readonly Transform[] = [imports, renames, formProps, signatures, fieldPath, uiSchema, flag];

/**
 * Every transform's name, `package-json`, which reads project files and not source, and `css-classes`, which reads the
 * stylesheets `--css` names, included
 */
export const TRANSFORM_NAMES = [...TRANSFORMS.map(({ name }) => name), packageJson.name, cssClasses.name];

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
  /** The line in the source given of a line in `output`; left out where the rewrite moves none */
  lineBefore?: (line: number) => number;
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
  const parsedSource = root;
  // Read from the source as given, since a transform may remove the file's only @rjsf import
  const rjsf = importsRjsf(j, root);
  /** The forms the transforms are told about, worked out again only once a transform's edits are parsed */
  let formsIn = formNames(j, root, forms);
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
  /** The edits each earlier transform applied, so a later one's lines can be given in the source the user has */
  const steps: Edit[][] = [];
  /** The line in the given source of an offset in `output`, counting the line breaks the parser counts */
  const sourceLine = (at: number) => {
    let offset = at;
    for (const applied of steps.toReversed()) {
      offset = offsetBefore(applied, offset);
    }
    return source.slice(0, offset).split(/\r\n?|[\n\u2028\u2029]/).length;
  };
  /**
   * The line in the given source of a line in `output`, mapped from its start, which a node later on it may not share once
   * lines were joined
   */
  const lineBefore = (line: number) =>
    sourceLine(
      output
        .split(/(?<=\r\n|\r(?!\n)|[\n\u2028\u2029])/)
        .slice(0, line - 1)
        .join('').length,
    );
  for (const { name, run } of TRANSFORMS.filter((transform) => !only || only.includes(transform.name))) {
    const edits = createEdits(output);
    run({
      j,
      root,
      file,
      edits,
      quoted,
      forms: formsIn,
      importsRjsf: rjsf,
      theme,
      report: (entry) => {
        const { line: given = 0, node, warns, ...rest } = entry as typeof entry & { line?: number; node?: unknown };
        let line = node === undefined ? given : sourceLine(rangeOf(node)[0]);
        if (node === undefined && steps.length > 0 && line > 0) {
          line = lineBefore(line);
        }
        const warning = warns && rest.status !== 'fixed' ? WARNINGS[rest.slug] : undefined;
        entries.push({ transform: name, file, line, ...rest, ...(warning && { warning }) });
      },
    });
    if (edits.edits.length > 0) {
      // Each transform finds its nodes in the source the one before it wrote
      const applied: Edit[] = [];
      output = applyEdits(output, edits.edits, applied);
      steps.push(applied);
      try {
        root = parse(output, file);
      } catch (error) {
        throw new Error(`${name} wrote code that doesn't parse, so the file was left as it was: ${String(error)}`, {
          cause: error,
        });
      }
      formsIn = formNames(j, root, forms);
    }
  }
  if (output !== source) {
    const pruned = createEdits(output);
    removeOrphanedImports(j, parsedSource, root, pruned);
    if (pruned.edits.length > 0) {
      const applied: Edit[] = [];
      output = applyEdits(output, pruned.edits, applied);
      steps.push(applied);
      root = parse(output, file);
    }
  }
  // Every transform's lines are in the source as given, so one stable sort puts all the entries in its order
  return {
    output,
    entries: entries.sort((a, b) => a.line - b.line),
    exportedForms: exportedFormNames(j, root, formsIn),
    lineBefore,
  };
}
