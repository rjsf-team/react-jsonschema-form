import { parse, stringify } from 'postcss';
import type { Node, Parser, Root, Rule, Stringifier } from 'postcss';
import * as less from 'postcss-less';
import * as scss from 'postcss-scss';

import type { ReportEntry } from '../report.ts';
import type { TransformResult } from './index.ts';

const SYNTAXES: Record<string, { parse: Parser<Root>; stringify: Stringifier }> = {
  css: { parse, stringify },
  scss,
  less,
};
/** The stylesheets `css-classes` reads, from the paths `--css` names and no others. Indented `.sass` has no parser */
export const STYLESHEET = new RegExp(`\\.(${Object.keys(SYNTAXES).join('|')})$`);

const NAME = 'css-classes';
const SLUG = 'core-marker-classes-carry-rjsf-prefix';
const GUIDE = `https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/${SLUG}`;
/** Core's v6 marker classes that v7 renders with the `rjsf-` prefix and nothing else changed */
export const RENAMED = [
  'field-description',
  'error-detail',
  'errors',
  'required',
  'unsupported-field',
  'field-radio-group',
  'checkboxes',
  'file-info',
  'range-view',
  'btn-now',
  'btn-clear',
  'btn-add',
  'array-item-list',
  'array-item-toolbox',
  'field-range-wrapper',
  'file-download',
  'file-preview',
  'rating-widget',
];
/** A comment or a quoted string in a selector, such as `[title=".errors"]`, which names no class */
const NOT_A_CLASS = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\[\s\S]|[^\\"])*"|'(?:\\[\s\S]|[^\\'])*'/g;
/** A whole class name, so `.rjsf-errors` or `.errors-list` never matches `.errors`; `name` is unset in `NOT_A_CLASS` */
const RENAME = new RegExp(
  `${NOT_A_CLASS.source}|(?<![-\\\\])\\.(${RENAMED.join('|')})(?![\\w\\\\\\u0080-\\uFFFF-])`,
  'g',
);
/** A nested selector such as `&-list` or `#{&}__item` that appends to its parent's last class */
const APPENDS = /(?:&|#\{&\})([\w-]+)/g;
const MODULE = /\.module\.[^./\\]+$/;
/** The at-rules whose params are a selector */
const SELECTOR_AT_RULES = ['extend', 'at-root', 'scope'];
/** Bootstrap's classes, which v6 core put on its checkboxes and radios and v7 core puts the prefixed ones in place of */
export const BOOTSTRAP_CLASSES = ['checkbox', 'checkbox-inline', 'radio', 'radio-inline'];
/** The marker classes a theme still renders without the prefix in v7, so a stylesheet for that theme keeps them */
export const THEME_UNPREFIXED: Record<string, readonly string[]> = {
  antd: ['errors', 'btn-now', 'btn-clear', 'array-item-list'],
  mantine: ['required'],
  'react-bootstrap': ['required', 'range-view'],
};
/** `keptBy` is the theme that still renders the flagged markup, where the selector stays right */
const FLAGS: { pattern: RegExp; status: ReportEntry['status']; note: string; keptBy?: string }[] = [
  {
    pattern: /(?<![-\\])\.has-error(?![\w\\\u0080-\uFFFF-])/g,
    status: 'flagged',
    keptBy: 'bootstrap3',
    note: 'v7 marks an invalid field with a `data-invalid` attribute, so `.has-error .control-label` becomes `[data-invalid].rjsf-field-label`',
  },
  {
    pattern: /(?<![-\\])\.glyphicon(?:-[\w-]+)?(?![\w\\\u0080-\uFFFF-])/g,
    status: 'flagged',
    keptBy: 'bootstrap3',
    note: 'v7’s buttons draw an inline SVG icon, not a glyphicon',
  },
  {
    pattern: new RegExp(`(?<![-\\\\])\\.(?:${BOOTSTRAP_CLASSES.join('|')})(?![\\w\\\\\\u0080-\\uFFFF-])`, 'g'),
    status: 'possible',
    keptBy: 'bootstrap3',
    note: 'v6 core put Bootstrap’s class on its checkboxes and radios, where v7 core renders the `rjsf-` prefixed one; aim a rule for them at that, and keep one for Bootstrap’s own',
  },
  {
    pattern: /(?<![\w.#-])legend(?![\w-])/g,
    status: 'possible',
    note: 'where this `legend` heads a layout grid, v7 renders a `<div class="rjsf-title">`; aim the selector at `.rjsf-title`',
  },
];

const syntaxOf = (file: string) => SYNTAXES[STYLESHEET.exec(file)?.[1] ?? 'css'];

/**
 * Calls `found` for each nested selector that appends to its parent's classes, as `&-list`, `#{&}__item`,
 * `@at-root &-list` and Less's `&-list:extend(...)` do, with where the selector starts in the node and the last class of
 * each of the parent's selectors
 */
function forEachAppend(
  root: Root,
  isLess: boolean,
  found: (node: Node, selector: string, start: number, ends: string[]) => void,
) {
  root.walk((node) => {
    let selector: string | undefined;
    let start = 0;
    if (node.type === 'rule') {
      ({ selector } = node);
    } else if (node.type === 'atrule' && node.name === 'at-root') {
      selector = node.params;
      start = 1 + node.name.length + (node.raws.afterName?.length ?? 0);
    } else if (isLess && node.type === 'decl' && /^extend\(/i.test(node.value)) {
      selector = node.prop;
    }
    if (!selector?.match(APPENDS)) {
      return;
    }
    let parent: Node | undefined = node.parent;
    while (parent && parent.type !== 'rule') {
      ({ parent } = parent);
    }
    const parentSelector = (parent as Rule | undefined)?.selector ?? '';
    found(
      node,
      selector,
      start,
      parentSelector.split(',').flatMap((part) => /\.([\w-]+)\s*$/.exec(part)?.[1] ?? []),
    );
  });
}

/**
 * The classes a nested selector appends to in a stylesheet. `run` keeps them in every stylesheet `--css` names, since an
 * `@extend` or mixin call renamed where its class rule is kept doesn't compile
 */
export function appendedClasses(source: string, file: string): string[] {
  if (MODULE.test(file)) {
    return [];
  }
  const syntax = syntaxOf(file);
  const names: string[] = [];
  forEachAppend(syntax.parse(source, { from: file }), syntax === SYNTAXES.less, (_node, _selector, _start, ends) =>
    names.push(...ends),
  );
  return names;
}

/**
 * Runs `css-classes` over one of the stylesheets `STYLESHEET` matches. It reads only rule selectors, `@extend`, and Less's
 * mixin calls and `:extend`, never a declaration's value, a string or a comment. A `null` theme is one that isn't known,
 * where what a theme decides is reported as `possible` and left alone. `appendedElsewhere` is what `appendedClasses`
 * found in the other stylesheets
 */
function run(
  source: string,
  file: string,
  theme?: string | null,
  appendedElsewhere: Iterable<string> = [],
): TransformResult {
  const entries: ReportEntry[] = [];
  const syntax = syntaxOf(file);
  const isLess = syntax === SYNTAXES.less;
  const root = syntax.parse(source, { from: file });
  /** Reports at `index` in the node's text, which for a rule's selector is where the rule starts */
  const report = (status: ReportEntry['status'], node: Node, index: number, note?: string) =>
    entries.push({
      slug: SLUG,
      transform: NAME,
      status,
      file,
      line: node.positionInside(index).line,
      ...(note && { note }),
    });
  // A CSS module's classes are its own components', so only its `:global` selectors can be core's
  if (MODULE.test(file)) {
    let global: Rule | undefined;
    root.walkRules(/:global\b/, (rule) => {
      global = rule;
      return false;
    });
    if (global) {
      report(
        'flagged',
        global,
        0,
        `a CSS module isn’t rewritten; give core’s marker classes in its \`:global\` selectors the \`rjsf-\` prefix yourself, see ${GUIDE}`,
      );
    }
    return { output: source, entries, exportedForms: [] };
  }
  const flags = FLAGS.filter((flag) => flag.keptBy === undefined || theme !== flag.keptBy);
  /**
   * The classes a nested selector such as `&-list` appends to, kept wherever they are named, since renaming one renames
   * the app's own classes built from it, and an `@extend` or mixin call renamed without its rule doesn't compile
   */
  const appendedTo = new Set(appendedElsewhere);
  forEachAppend(root, isLess, (child, selector, start, ends) => {
    for (const name of ends) {
      appendedTo.add(name);
    }
    // One it builds, as `.field { &-description {} }` builds `.field-description`, is core's class under its v6 name
    for (const { index, 1: suffix } of selector.matchAll(APPENDS)) {
      const built = ends
        .map((end) => end + suffix)
        .filter((name) => RENAMED.includes(name) && !(theme && THEME_UNPREFIXED[theme]?.includes(name)));
      for (const name of built) {
        report(
          'possible',
          child,
          start + index,
          `this nesting builds \`.${name}\`, which v7 core renders as \`.rjsf-${name}\`; write that class out instead`,
        );
      }
    }
  });
  /** The selector text with core's classes renamed, reporting each class and flag at `start` + its index in `node` */
  const rewrite = (text: string, node: Node, start = 0) => {
    const masked = text.replace(NOT_A_CLASS, (skipped) => ' '.repeat(skipped.length));
    for (const { pattern, status, note, keptBy } of flags) {
      const isUnknown = keptBy !== undefined && theme === null;
      for (const { index } of masked.matchAll(pattern)) {
        report(
          isUnknown ? 'possible' : status,
          node,
          start + index,
          isUnknown ? `${note}, unless \`@rjsf/${keptBy}\` renders it` : note,
        );
      }
    }
    return text.replace(RENAME, (match, name: string | undefined, offset: number) => {
      if (name === undefined) {
        return match;
      }
      if (appendedTo.has(name)) {
        report(
          'possible',
          node,
          start + offset,
          `a nested \`&\` selector in this or another stylesheet appends to \`.${name}\`; give it and the classes built from it the \`rjsf-\` prefix where core renders them`,
        );
        return match;
      }
      const keptBy = Object.keys(THEME_UNPREFIXED).filter((owner) => THEME_UNPREFIXED[owner].includes(name));
      if (theme && keptBy.includes(theme)) {
        return match;
      }
      if (theme === null && keptBy.length > 0) {
        report(
          'possible',
          node,
          start + offset,
          `${keptBy.map((owner) => `\`@rjsf/${owner}\``).join(' and ')} still ${keptBy.length > 1 ? 'render' : 'renders'} \`${name}\` unprefixed; give it the \`rjsf-\` prefix where core renders it`,
        );
        return match;
      }
      report('fixed', node, start + offset);
      return `.rjsf-${name}`;
    });
  };
  /** The text as written, whose comments postcss drops from the value; postcss-scss keeps a `//` one's form in `scss` */
  const written = (raw: { raw: string; scss?: string } | undefined, value: string) => raw?.scss ?? raw?.raw ?? value;
  root.walk((node) => {
    if (node.type === 'rule') {
      node.assign({ selector: rewrite(written(node.raws.selector, node.selector), node) });
    } else if (node.type === 'atrule' && SELECTOR_AT_RULES.includes(node.name)) {
      const start = 1 + node.name.length + (node.raws.afterName?.length ?? 0);
      node.assign({ params: rewrite(written(node.raws.params, node.params), node, start) });
    } else if (node.type === 'atrule' && 'mixin' in node && node.mixin) {
      // A Less mixin call, as in `.required;`, `#ns.errors();` or `#ns > .errors();`, names a class rule renamed with it;
      // an id mixin, as in `#errors();`, names no class
      const identifier = typeof node.raws.identifier === 'string' ? node.raws.identifier : '.';
      const [path] = /^[^(]*/.exec(node.params) ?? [''];
      const start = identifier.length + node.name.length + (node.raws.afterName?.length ?? 0);
      node.assign({
        name: rewrite(identifier + node.name, node).slice(identifier.length),
        params: rewrite(path, node, start) + node.params.slice(path.length),
      });
    } else if (isLess && node.type === 'decl' && /^extend\(/i.test(node.value)) {
      // A Less `:extend` with no block, as in `&:extend(...)` or `.a:extend(...)`, parses as a declaration of its selector;
      // postcss-less marks only a one-line one as `extend`
      const start = node.prop.length + (node.raws.between?.length ?? 0);
      node.assign({
        prop: rewrite(node.prop, node),
        value: rewrite(written(node.raws.value, node.value), node, start),
      });
    }
  });
  return {
    output: entries.some(({ status }) => status === 'fixed') ? root.toString(syntax) : source,
    entries: entries.sort((a, b) => a.line - b.line),
    exportedForms: [],
  };
}

export const cssClasses = { name: NAME, guideFixtures: [SLUG], run };
