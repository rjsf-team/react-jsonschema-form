import { parse } from 'postcss';
import type { AtRule, Declaration, Node, Parser, Root, Rule } from 'postcss';
import { parse as parseLess } from 'postcss-less';
import { parse as parseScss } from 'postcss-scss';

import type { ReportEntry } from '../report.ts';
import { applyEdits } from './edits.ts';
import type { Edit } from './edits.ts';
import type { TransformResult } from './index.ts';

const PARSERS: Record<string, Parser<Root>> = { css: parse, scss: parseScss, less: parseLess };
/** The stylesheets `css-classes` reads, from the paths `--css` names and no others. Indented `.sass` has no parser */
export const STYLESHEET = new RegExp(`\\.(${Object.keys(PARSERS).join('|')})$`);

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
/**
 * A comment, a quoted string such as `[title=".errors"]`, or an unquoted `url(http://a.b/form.errors.png)`, whose `//` opens
 * no comment. None names a class
 */
const NOT_A_CLASS =
  /(?<![\w-])[uU][rR][lL]\((?:\\[\s\S]|[^\\()"'])*\)|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\[\s\S]|[^\\"])*"|'(?:\\[\s\S]|[^\\'])*'/g;
/**
 * A whole class name, so `.rjsf-errors` or `.errors-list` never matches `.errors`, and the Sass or Less interpolation that
 * may go on with it, as in `.errors#{$suffix}`; both groups are unset in `NOT_A_CLASS`. A name inside `#{}`, as in
 * `#{forms.errors()}`, is a Sass module's member
 */
const RENAME = new RegExp(
  `${NOT_A_CLASS.source}|(?<![-\\\\]|#\\{[^}]*)\\.(${RENAMED.join('|')})(?![\\w\\\\\\u0080-\\uFFFF-])([#@]\\{)?`,
  'g',
);
/** A `class` attribute selector, such as `[class~="errors"]`; `operator` and `value` are unset in `NOT_A_CLASS` */
const CLASS_ATTRIBUTE = new RegExp(
  // The closing quote is matched too, or it would open a string that runs to the next selector's
  `${NOT_A_CLASS.source}|\\[\\s*class\\s*(?<operator>[~^|*$]?)=\\s*["']?(?<value>[^"'\\]]*)["']?`,
  'gi',
);
/** A class in a string, such as `$error: '.errors'`, which may be interpolated as a selector */
const CLASS_IN_STRING = /(?<=["'][^"']*)(?<=["'\s,>+~(])\.((?:[\w\u0080-\uFFFF-]|\\.)+)(?=[^"']*["'])/g;
/** A class that a stylesheet names as a selector or in `@apply` or `composes`, read as text */
const CLASS_IN_TEXT = new RegExp(
  // The name comes first, so that what is before it is searched only where there is one
  `(${RENAMED.join('|')})(?![\\w\\\\\\u0080-\\uFFFF-])(?<=(?:(?<![-\\\\])\\.|(?:@apply|composes:)[^;{}]*[\\s:!(])\\1)`,
  'g',
);
/** A nested selector such as `&-list` that appends to its parent's last class, once `plainParent` has read `#{&}` as `&` */
const APPENDS = /&((?:[\w\u0080-\uFFFF-]|\\.)+)/g;
/** A selector that appends to its parent or may, as `&-list`, `&#{$suffix}` and `#{selector.append(&, '-icon')}` do */
const MAY_APPEND = /&(?:[\w\\\u0080-\uFFFF-]|[#@]\{)|#\{[^}]*&/;
const plainParent = (selector: string) => selector.replace(/#\{\s*&\s*\}/g, '&');
/** A Less lookup or a variable set from a mixin call, as `.errors[@w]` and `@r: .errors()`, which name the mixin's rule */
const LESS_LOOKUP = new RegExp(`\\.(?:${RENAMED.join('|')})\\s*[([]`);
/** The rules in a Less mixin's or function's arguments, and not an `@{name}` interpolation */
const HAS_RULES = /(?<!@)\{/;
/** A Less mixin call or lookup in rules passed as arguments, as `.errors;` is in `.tablet({ .errors; })` */
const CALLED = new RegExp(`(?<![-\\\\])\\.(${RENAMED.join('|')})(?=\\s*[;([)}!])`, 'g');
/** A Less `:extend` in a selector */
const EXTEND = /:extend\((?:[^()]|\([^()]*\))*\)/gi;
/** The Sass at-rules whose string is a message */
const SASS_MESSAGES = ['debug', 'warn', 'error'];
const MODULE = /\.module\.[^./\\]+$/;
/** The at-rules whose params are a selector */
const SELECTOR_AT_RULES = ['extend', 'at-root', 'scope', 'custom-selector', 'nest'];
/** Bootstrap's classes, which v6 core put on its checkboxes and radios and v7 core puts the prefixed ones in place of */
export const BOOTSTRAP_CLASSES = ['checkbox', 'checkbox-inline', 'radio', 'radio-inline'];
/** The marker classes a theme still renders without the prefix in v7, so a stylesheet for that theme keeps them */
export const THEME_UNPREFIXED: Record<string, readonly string[]> = {
  antd: ['errors', 'btn-now', 'btn-clear', 'array-item-list'],
  mantine: ['required'],
  'react-bootstrap': ['required', 'range-view'],
};
/** `keptBy` is the themes that still render the flagged markup, where the selector stays right */
const FLAGS: { pattern: RegExp; status: ReportEntry['status']; note: string; keptBy: readonly string[] }[] = [
  {
    // v6 core rendered Bootstrap 4's `has-danger` beside `has-error`
    pattern: /(?<![-\\])\.has-(?:error|danger)(?![\w\\\u0080-\uFFFF-])/g,
    status: 'flagged',
    keptBy: ['bootstrap3'],
    note: 'v7 marks an invalid field with a `data-invalid` attribute, so `.has-error .control-label` becomes `[data-invalid].rjsf-field-label`',
  },
  {
    pattern: /(?<![-\\])\.glyphicon(?:-[\w-]*)?(?![\w\\\u0080-\uFFFF-])/g,
    status: 'flagged',
    keptBy: ['bootstrap3'],
    note: 'v7’s buttons draw an inline SVG icon, not a glyphicon',
  },
  ...BOOTSTRAP_CLASSES.map((name) => ({
    pattern: new RegExp(`(?<![-\\\\])\\.${name}(?![\\w\\\\\\u0080-\\uFFFF-])`, 'g'),
    status: 'possible' as const,
    // daisyUI has `checkbox` and `radio` classes of its own
    keptBy: name.endsWith('-inline') ? ['bootstrap3'] : ['bootstrap3', 'daisyui'],
    note: 'v6 core put Bootstrap’s class on its checkboxes and radios, where v7 core renders the `rjsf-` prefixed one; aim a rule for them at that, and keep one for Bootstrap’s own',
  })),
  {
    pattern: /(?<=^|[\s,>+~(])legend(?![\w-])/g,
    status: 'possible',
    keptBy: [],
    note: 'where this `legend` heads a layout grid, v7 renders a `<div class="rjsf-title">`; aim the selector at `.rjsf-title`',
  },
];

const parserOf = (file: string) => PARSERS[STYLESHEET.exec(file)?.[1] ?? 'css'];

/** The text as written, whose comments postcss drops from the value; postcss-scss keeps a `//` one's form in `scss` */
const written = (raw: { raw: string; scss?: string } | undefined, value: string) => raw?.scss ?? raw?.raw ?? value;

/** The selector an at-rule gives its block, as `@at-root .a` does and `@at-root (without: media)` doesn't */
const atRootSelector = (node: Node) =>
  node.type === 'atrule' && (node as AtRule).name === 'at-root' && /^[^(]/.test((node as AtRule).params)
    ? (node as AtRule).params
    : undefined;

/** The `.` or `#` a Less mixin call starts with, which postcss-less leaves out of its name */
const identifierOf = ({ raws }: AtRule) => (typeof raws.identifier === 'string' ? raws.identifier : '.');

/** An at-rule as written up to its block. With no space, postcss-less reads `@x:.errors[@w]` as one named `x:.errors` */
const atRuleText = ({ name, params, raws }: AtRule) => `@${name}${raws.afterName ?? ''}${written(raws.params, params)}`;

/** The last class of each selector around a node, with the `&` of one such as `.dark &` or `&-item` resolved */
function parentClasses(node: Node): string[] {
  for (let parent: Node | undefined = node.parent; parent; { parent } = parent) {
    const around = parent;
    const selector = parent.type === 'rule' ? (parent as Rule).selector : atRootSelector(parent);
    if (selector !== undefined) {
      return (
        plainParent(selector)
          // Less's `:extend`, a guard and a mixin's parameters, as in `.errors when (@a)` and `.item(@name)`
          .replace(EXTEND, '')
          .replace(/\s+when\b[\s\S]*$/, '')
          .replace(/^([\w\s.#>-]+)\([\s\S]*$/, '$1')
          .split(',')
          .flatMap((part) => {
            const suffix = /&([\w-]*)\s*$/.exec(part)?.[1];
            return suffix === undefined
              ? (/\.([\w-]+)\s*$/.exec(part)?.[1] ?? [])
              : parentClasses(around).map((end) => end + suffix);
          })
      );
    }
  }
  return [];
}

/** The selector a node nests in its parent's, with where it starts in the node: a rule's, an at-rule's or a Less `:extend`'s */
function nestedSelector(node: Node, isLess: boolean): { selector: string; start: number } | undefined {
  if (node.type === 'rule') {
    return { selector: (node as Rule).selector, start: 0 };
  }
  if (node.type === 'atrule' && SELECTOR_AT_RULES.includes((node as AtRule).name)) {
    const { name, params, raws } = node as AtRule;
    return { selector: params, start: 1 + name.length + (raws.afterName?.length ?? 0) };
  }
  if (isLess && node.type === 'decl' && /^extend\(/i.test((node as Declaration).value)) {
    return { selector: (node as Declaration).prop, start: 0 };
  }
  return undefined;
}

/**
 * Whether a node may append to the class of the rule around it. A mixin, a `@content` block or a Less detached ruleset
 * may whatever it holds, since it may be in a stylesheet that isn't read, and so may a variable given `&`
 */
function mayAppend(node: Node, isLess: boolean) {
  const nested = nestedSelector(node, isLess);
  if (nested) {
    return MAY_APPEND.test(plainParent(nested.selector));
  }
  if (node.type === 'decl') {
    const { prop, value } = node as Declaration;
    return prop.startsWith('$') && value.includes('&');
  }
  if (node.type !== 'atrule') {
    return false;
  }
  const { name, params } = node as AtRule;
  return (
    name === 'include' ||
    name === 'content' ||
    'mixin' in node ||
    (isLess && /^\(\s*\)/.test(params)) ||
    params.includes('&') ||
    ('value' in node && String(node.value).includes('&'))
  );
}

/** The core classes a node's nested selector builds, as `.field { &-description {} }` does, and where in the node */
function builtClasses(node: Node, isLess: boolean): { name: string; index: number }[] {
  const { selector, start } = nestedSelector(node, isLess) ?? { selector: '', start: 0 };
  return [...plainParent(selector).matchAll(APPENDS)].flatMap(({ index, 1: suffix }) =>
    parentClasses(node)
      .map((end) => ({ name: end + suffix, index: start + index }))
      .filter(({ name }) => RENAMED.includes(name)),
  );
}

/** The core classes a selector or a value names */
const classesIn = (text: string) => [...text.matchAll(RENAME)].flatMap(([, name]) => name ?? []);

/** The core classes the Less `:extend`s in a selector or in rules name */
const extendedIn = (text: string) => (text.match(EXTEND) ?? []).flatMap(classesIn);

/**
 * The core classes a CSS module extends, composes, or calls or looks up as a Less mixin, and has no rule for itself. `run`
 * leaves a module alone, so the stylesheet that has the rule keeps its name or the module doesn't compile
 */
function classesFromOthers(root: Root, isLess: boolean): string[] {
  const own = new Set<string>();
  const used: string[] = [];
  root.walk((node) => {
    if (node.type === 'rule') {
      classesIn(node.selector.replace(EXTEND, '')).forEach((name) => own.add(name));
      used.push(...extendedIn(node.selector));
    } else if (node.type === 'decl' && node.prop === 'composes') {
      // `composes: global(errors)` names the class as `composes: errors from global` does
      used.push(...node.value.split(/[\s,()]+/).filter((name) => RENAMED.includes(name)));
    } else if (node.type === 'atrule' && 'mixin' in node && node.mixin) {
      used.push(...classesIn(`${identifierOf(node)}${node.name}${node.params}`));
    } else if (node.type === 'atrule' && (node.name === 'extend' || (isLess && LESS_LOOKUP.test(atRuleText(node))))) {
      used.push(...classesIn(atRuleText(node)));
    } else if (isLess && node.type === 'decl' && (LESS_LOOKUP.test(node.value) || /^extend\(/i.test(node.value))) {
      used.push(...classesIn(node.value));
    }
  });
  return used.filter((name) => !own.has(name));
}

/**
 * The core classes a stylesheet names where `run` can't rename them: in Tailwind's `@apply`, a CSS module's `composes` from
 * another file, or any in a module whose file isn't named `.module`, and the mixin calls and `:extend`s in rules passed to a
 * Less mixin or function
 */
function classesNamedElsewhere(root: Root, isModule: boolean): string[] {
  const names: string[] = [];
  root.walk((node) => {
    if (node.type === 'decl' && node.prop === 'composes' && (!isModule || /\sfrom\s/.test(node.value))) {
      names.push(...node.value.split(/[\s,()]+/));
    } else if (node.type === 'atrule' && node.name === 'apply') {
      // Without a variant or Tailwind's `!`, as in `hover:btn-add` and `!btn-add`
      names.push(...node.params.split(/\s+/).map((name) => name.replace(/^.*:|!/g, '')));
    } else if (node.type === 'atrule' && ('mixin' in node || 'function' in node) && HAS_RULES.test(node.params)) {
      const rules = node.params.replace(NOT_A_CLASS, ' ');
      names.push(...[...rules.matchAll(CALLED)].map(([, name]) => name), ...extendedIn(rules));
    }
  });
  return names.filter((name) => RENAMED.includes(name));
}

/**
 * The classes a stylesheet's nesting builds or may append to, and those it names where `run` can't rename them or, in a
 * CSS module, takes from another. `run` keeps them in every stylesheet `--css` names, since an `@extend` or mixin call
 * renamed where its class rule is kept doesn't compile
 */
export function appendedClasses(source: string, file: string): string[] {
  const parser = parserOf(file);
  const isLess = parser === parseLess;
  const root = parser(source, { from: file });
  const names = classesNamedElsewhere(root, MODULE.test(file));
  if (MODULE.test(file)) {
    return [...names, ...classesFromOthers(root, isLess)];
  }
  root.walk((node) => {
    names.push(...builtClasses(node, isLess).map(({ name }) => name));
    if (mayAppend(node, isLess)) {
      names.push(...parentClasses(node));
    }
  });
  return names;
}

/**
 * The classes named in a stylesheet that `run` can't rewrite. `run` keeps them in every other one, since an `@extend` or
 * mixin call and the class rule it names may be on either side. It may not parse, so one in a comment counts too, as does
 * each that ends as a nested `&-info` does, whatever its parent
 */
export const classesInSkipped = (source: string): string[] => [
  ...[...source.matchAll(CLASS_IN_TEXT)].map(([, name]) => name),
  ...[...plainParent(source).matchAll(APPENDS)].flatMap(([, suffix]) =>
    RENAMED.filter((name) => name.endsWith(suffix)),
  ),
];

/**
 * The classes an `@extend` in any stylesheet may name through interpolation, so their rules keep their names or Sass finds
 * no target: each a selector such as `.btn-#{$kind}` fits, each the stylesheets name as a bare word where one is only
 * `.#{$name}`, and each their strings name as a selector, for `#{$error}`. A name may be in another stylesheet
 */
export function classesExtendedByInterpolation(sources: readonly string[]): string[] {
  const code = sources.map((source) => source.replace(NOT_A_CLASS, (text) => (/^["']/.test(text) ? text : ' ')));
  const extended = code
    .flatMap((source) => source.match(/@extend\s(?:#\{[^}]*\}|[^;{}])*/g) ?? [])
    .filter((text) => text.includes('#{'));
  if (extended.length === 0) {
    return [];
  }
  const built = extended
    .flatMap((text) => text.match(/\.(?:[\w-]|#\{[^}]*\})+/g) ?? [])
    .filter((name) => name.includes('#{'))
    .map((name) => name.slice(1).replace(/#\{[^}]*\}/g, '.*'));
  return [
    ...RENAMED.filter((name) =>
      built.some((pattern) =>
        /^[.*]+$/.test(pattern)
          ? code.some((source) => new RegExp(`(?<![\\w.-])${name}(?![\\w-])`).test(source))
          : new RegExp(`^${pattern}$`).test(name),
      ),
    ),
    ...code
      .flatMap((source) => source.match(NOT_A_CLASS) ?? [])
      .flatMap((string) => [...string.matchAll(CLASS_IN_STRING)].map(([, name]) => name)),
  ];
}

/** Whether a node is nested in a `:global { }` block or a `:global .a { }` rule; `:global(.a) { }` leaves it local */
function isUnderGlobal(node: Node) {
  for (let parent: Node | undefined = node.parent; parent; { parent } = parent) {
    if (parent.type === 'rule' && /:global(?![\w(-])/.test((parent as Rule).selector)) {
      return true;
    }
  }
  return false;
}

/**
 * Runs `css-classes` over one of the stylesheets `STYLESHEET` matches. It reads only rule selectors, the at-rules that take
 * a selector, and Less's mixin calls, lookups and `:extend`, never any other value, a string or a comment. A `null` theme is
 * one that isn't known, where what a theme decides is reported as `possible` and left alone. `appendedElsewhere` is what
 * `appendedClasses` found in the other stylesheets
 */
function run(
  source: string,
  file: string,
  theme?: string | null,
  appendedElsewhere: Iterable<string> = [],
): TransformResult {
  const entries: ReportEntry[] = [];
  const edits: Edit[] = [];
  const parser = parserOf(file);
  const isLess = parser === parseLess;
  const root = parser(source, { from: file });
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
  const rendersUnprefixed = (name: string) => Boolean(theme && THEME_UNPREFIXED[theme]?.includes(name));
  const flags = FLAGS.filter(({ keptBy }) => !(theme && keptBy.includes(theme)));
  /**
   * The classes a nested selector such as `&-list` builds or may append to, kept wherever they are named, since renaming
   * one renames the app's own classes built from it, and an `@extend` or mixin call renamed without its rule doesn't
   * compile
   */
  const appendedTo = new Set([...appendedElsewhere, ...appendedClasses(source, file)]);
  /**
   * Adds the prefix to a class in the source, since postcss-less prints some mixin calls it parses back as Less that doesn't
   * compile, such as `#ns > .m((1)) !important;`
   */
  const prefix = (name: string, node: Node, index: number) => {
    // postcss takes the byte order mark off what it parses
    const at = node.positionInside(index).offset + (source.startsWith('\uFEFF') ? 1 : 0);
    if (!source.startsWith(`.${name}`, at)) {
      throw new Error(`the parser gave no place for \`.${name}\` on line ${node.positionInside(index).line}`);
    }
    edits.push({ start: at + 1, end: at + 1, text: 'rjsf-' });
    report(
      'fixed',
      node,
      index,
      `where the app’s own markup uses \`${name}\` too, keep a rule for the old name beside this one`,
    );
  };
  /** Reports each flag in text, whose index in `node` `at` gives */
  const reportFlags = (text: string, node: Node, at: (index: number) => number, from = flags) => {
    for (const { pattern, status, note, keptBy } of from) {
      const isUnknown = keptBy.length > 0 && theme === null;
      for (const { index } of text.matchAll(pattern)) {
        report(
          isUnknown ? 'possible' : status,
          node,
          at(index),
          isUnknown ? `${note}, unless ${keptBy.map((owner) => `\`@rjsf/${owner}\``).join(' or ')} renders it` : note,
        );
      }
    }
  };
  /**
   * Renames core's classes in text at `start` in `node`, reporting each and each flag. One in rules passed to a mixin or
   * `each()`, as in `.tablet({ .errors {} })`, is only reported, since they are text to postcss-less, declarations included
   */
  const rewrite = (text: string, node: Node, start = 0, inRules = false) => {
    const masked = text.replace(NOT_A_CLASS, (skipped) => ' '.repeat(skipped.length));
    reportFlags(masked, node, (index) => start + index);
    for (const { index, groups } of text.matchAll(CLASS_ATTRIBUTE)) {
      const names = groups?.value?.split(/\s+/) ?? [];
      // `*=` and `$=` still match a class v7 only prefixes, as `[class*="errors"]` does `rjsf-errors`, but not one after a
      // space, as in `[class*=" errors"]`
      const unmatched = /[*$]/.test(groups?.operator ?? '') ? names.slice(1) : names;
      const reportNames = (list: string[], from: typeof flags) =>
        reportFlags(list.map((name) => `.${name}`).join(' '), node, () => start + index, from);
      reportNames(
        names,
        flags.filter(({ status }) => status === 'flagged'),
      );
      reportNames(
        unmatched,
        flags.filter(({ status }) => status !== 'flagged'),
      );
      const found = unmatched.find((name) => RENAMED.includes(name) && !rendersUnprefixed(name));
      if (found) {
        report(
          'possible',
          node,
          start + index,
          `an attribute selector isn’t rewritten; v7 core renders \`${found}\` as \`rjsf-${found}\``,
        );
      }
    }
    const named = [...text.matchAll(RENAME)].filter(({ 1: name }) => name && !rendersUnprefixed(name));
    for (const { index, 1: name, 2: interpolation } of named) {
      const keptBy = Object.keys(THEME_UNPREFIXED).filter((owner) => THEME_UNPREFIXED[owner].includes(name));
      let note;
      if (appendedTo.has(name)) {
        note = `a nested \`&\` builds or may append to \`.${name}\`, a mixin its rule calls may append to it, or a CSS module, an \`@apply\`, an interpolated \`@extend\`, rules given to a Less mixin or a stylesheet that was skipped use it, in this or another stylesheet; give it and the classes built from it the \`rjsf-\` prefix where core renders them`;
      } else if (theme === null && keptBy.length > 0) {
        note = `${keptBy.map((owner) => `\`@rjsf/${owner}\``).join(' and ')} still ${keptBy.length > 1 ? 'render' : 'renders'} \`${name}\` unprefixed; give it the \`rjsf-\` prefix where core renders it`;
      } else if (interpolation) {
        note = `the interpolation after \`.${name}\` may go on with its name; give it the \`rjsf-\` prefix where core renders the class it makes`;
      } else if (inRules) {
        note =
          'rules passed to a Less mixin or function aren’t rewritten; give core’s marker classes there the `rjsf-` prefix yourself';
      }
      if (note) {
        report('possible', node, start + index, note);
      } else {
        prefix(name, node, start + index);
      }
    }
  };
  // A CSS module's classes are its own components', so only those under `:global` can be core's
  if (MODULE.test(file)) {
    root.walk((node) => {
      let selector = '';
      if (node.type === 'rule') {
        ({ selector } = node);
      } else if (node.type === 'atrule' && SELECTOR_AT_RULES.includes(node.name)) {
        selector = node.params;
      }
      const global = isUnderGlobal(node) ? 0 : selector.search(/:global\b/);
      if (global === -1) {
        return undefined;
      }
      rewrite(selector.slice(global), node, 0, true);
      if (entries.length === 0) {
        return undefined;
      }
      entries.length = 0;
      report(
        'flagged',
        node,
        0,
        `a CSS module isn’t rewritten; give core’s marker classes in its \`:global\` selectors the \`rjsf-\` prefix yourself, see ${GUIDE}`,
      );
      return false;
    });
    return { output: source, entries, exportedForms: [] };
  }
  root.walk((node) => {
    // One it builds, as `.field { &-description {} }` builds `.field-description`, is core's class under its v6 name
    for (const { name, index } of builtClasses(node, isLess)) {
      if (!rendersUnprefixed(name)) {
        report(
          'possible',
          node,
          index,
          `this nesting builds \`.${name}\`, which v7 core renders as \`.rjsf-${name}\`; write that class out instead`,
        );
      }
    }
  });
  /** Reports a class in a Sass or Less string, which is never renamed, since it may be no selector */
  const reportStrings = (text: string, node: Node, start = 0) => {
    for (const { index, 1: name } of text.matchAll(CLASS_IN_STRING)) {
      reportFlags(`.${name}`, node, () => start + index);
      if (RENAMED.includes(name) && !rendersUnprefixed(name)) {
        report(
          'possible',
          node,
          start + index,
          `a string isn’t rewritten; where this one is used as a selector, v7 core renders \`.${name}\` as \`.rjsf-${name}\``,
        );
      }
    }
  };
  root.walk((node) => {
    if (node.type === 'rule') {
      rewrite(written(node.raws.selector, node.selector), node);
    } else if (node.type === 'decl') {
      // A Less `:extend` with no block, as in `&:extend(...)` or `.a:extend(...)`, parses as a declaration of its selector;
      // postcss-less marks only a one-line one as `extend`
      const isExtend = isLess && /^extend\(/i.test(node.value);
      if (isExtend) {
        rewrite(node.prop, node);
      }
      const value = written(node.raws.value, node.value);
      // postcss moves the `*` or `_` of an old IE hack, as in `*width`, from the property to `raws.before`
      const hack = /[*_]$/.test(node.raws.before ?? '') ? 1 : 0;
      const start = hack + node.prop.length + (node.raws.between?.length ?? 0);
      if (isExtend || (isLess && LESS_LOOKUP.test(node.value))) {
        rewrite(value, node, start);
      } else if (node.prop.startsWith('$')) {
        reportStrings(value, node, start);
      }
    } else if (node.type === 'atrule') {
      const identifier = 'mixin' in node && node.mixin ? identifierOf(node) : '@';
      const start = identifier.length + node.name.length + (node.raws.afterName?.length ?? 0);
      const params = written(node.raws.params, node.params);
      if (SELECTOR_AT_RULES.includes(node.name) || (node.name === 'supports' && /\bselector\(/i.test(node.params))) {
        rewrite(params, node, start);
      } else if ('mixin' in node && node.mixin) {
        // A Less mixin call, as in `.required;`, `#ns.errors();` or `#ns > .errors();`, names a class rule renamed with it;
        // an id mixin, as in `#errors();`, names no class
        const [path] = /^[^(]*/.exec(params) ?? [''];
        const args = params.slice(path.length);
        const hasRules = HAS_RULES.test(args);
        rewrite(identifier + node.name, node);
        rewrite(path, node, start);
        if (hasRules || LESS_LOOKUP.test(args)) {
          rewrite(args, node, start + path.length, hasRules);
        }
      } else if ('function' in node && HAS_RULES.test(node.params)) {
        rewrite(node.params, node, start, true);
      } else if (isLess && LESS_LOOKUP.test(atRuleText(node))) {
        // A variable set from a lookup or a mixin call, or a lookup in another at-rule, as in `@media (width: .errors[@w])`
        rewrite(atRuleText(node), node);
      } else if ('variable' in node || (isLess && node.name.includes(':'))) {
        reportStrings(atRuleText(node), node);
      } else if (node.name === 'utility') {
        // Tailwind 4's `@utility btn-add {}` styles `.btn-add`
        const name = node.params.trim();
        if (RENAMED.includes(name) && !rendersUnprefixed(name)) {
          report(
            'possible',
            node,
            0,
            `v7 core renders \`${name}\` as \`rjsf-${name}\`; rename this utility to match it`,
          );
        }
      } else if (parser === parseScss && !SASS_MESSAGES.includes(node.name)) {
        // A string in `@each $s in '.errors', '.required'`, a mixin's arguments or `@return` may be a selector as well
        reportStrings(params, node, start);
      }
    }
  });
  return {
    output: applyEdits(source, edits),
    entries: entries.sort((a, b) => a.line - b.line),
    exportedForms: [],
  };
}

export const cssClasses = { name: NAME, guideFixtures: [SLUG], run };
