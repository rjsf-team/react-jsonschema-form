import { list as cssList, parse } from 'postcss';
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
const ALT_DATE_SLUG = 'alt-date-parts-render-in-a-row';
const UI_ORDER_SLUG = 'incomplete-ui-order-renders-the-object';
const DAISYUI_SLUG = 'daisyui-renders-core-components';
const DAISYUI_FIELD_SLUG = 'daisyui-field-label-and-widget-markup-changed';
const DAISYUI_WRAPPER_SLUG = 'daisyui-ui-class-names-and-style-on-field-wrapper';
const BOOTSTRAP_SLUG = 'bootstrap-3-markup-moved-to-bootstrap3';
const guideUrl = (slug: string) => `https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/${slug}`;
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
/** What parentheses hold, with any two deep in it, as in `:not(:has(li:nth-child(2)))` */
const HELD = '(?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*';
/** The rest of a compound selector, which ends at a combinator, a comma or the `)` of what holds it */
const COMPOUND = `(?:\\(${HELD}\\)|[^\\s>+~(),])*`;
/** What leads into a `:has()`, or one a `:not()` holds, up to any one of the selectors it lists */
const HAS = `(?::not\\((?:${HELD},)?\\s*)?:has\\((?:${HELD},)?\\s*`;
/** What leads from an element to one inside it, in a `:has()` too */
const INSIDE = `(?:\\s+|${HAS})`;
/** A pseudo-class that counts an element among its siblings, as `:last-child` and `:not(:last-child)` do */
const AMONG_SIBLINGS = '(?::not\\()?:(?:first|last|only|nth)(?:-last)?-(?:child|of-type)';
/**
 * The marker classes only v6's `@rjsf/daisyui` rendered, what v7 renders for each, and what else changed there. `moved`
 * matches a selector that names the part v7 moved or dropped, so that with the v7 name it would not match what it did,
 * in any case, as a tag may be written in capitals
 */
export const DAISYUI_RENAMED: Record<string, { to: string; note?: string; moved?: RegExp }> = {
  'error-list': {
    to: 'rjsf-errors',
    note: 'v7 renders a heading before the `<ul>` inside it, whose title has `text-red-600` as the list does, so aim a rule that finds the list by its place or that class, as `.error-list > :first-child` does, at the `ul`',
    // That heading is a `<div>`, so a bare `*` names it too, as do a bare pseudo-class such as `:not(li)`, but not
    // `> :last-child`, and an `-of-type` with no `ul` before it. Its title, deeper in, has the list's `text-red-600`
    moved: new RegExp(
      `\\.error-list(?![\\w-])${COMPOUND}(?:${INSIDE}?>\\s*|${INSIDE})(?:\\*(?!\\s*>?\\s*li(?![\\w-]))|:(?!:|(?<=>\\s*:)last-child)|(?!li(?![\\w-]))${COMPOUND}(?::not\\()?:(?:first|only|nth)(?:-last)?-child|(?!(?:li|ul)(?![\\w-]))${COMPOUND}(?::not\\()?:(?:first|last|only|nth)(?:-last)?-of-type|(?<=[^>\\s]\\s+)(?!(?:li|ul)(?![\\w-])|${COMPOUND}\\.list-(?:disc|inside))${COMPOUND}\\.text-red-600(?![\\w-])(?!${COMPOUND}\\s*>?\\s*li(?![\\w-])))`,
      'i',
    ),
  },
  'description-field': {
    to: 'rjsf-field-description',
    note: 'v7 renders no `<div>` inside it, so aim a rule for that one at the class itself, and puts the class on an array’s description too, which had none in v6, so add `:not(.array-field-template > *)` to a rule that should leave those out',
    // That `<div>` was its only child, so a bare `*` or `:first-child` named it too, and v7 puts its classes on the
    // description's own element. `::selection` styled the text in it, where only a list in the description has a `::marker`
    moved: new RegExp(
      `\\.description-field(?![\\w-])${COMPOUND}(?:${INSIDE}?>|${INSIDE}(?:\\*|:(?!:marker)|(?:div|${COMPOUND}\\.text-(?:sm|base-content\\\\/80))(?![\\w-])))`,
      'i',
    ),
  },
  'rjsf-field-error-template': {
    to: 'rjsf-error-detail',
    note: 'v7 puts this class on the `<ul>` itself, where v6 put it on the `<div>` around it, so aim a rule for the `ul` inside it at the class, and one that names the `<div>` by its tag, or as a child or a sibling, as `.field-template > .rjsf-field-error-template` does, at `div:has(> .rjsf-error-detail)`; v7 renders neither for a field with no errors, where v6 rendered both empty, so a rule that keeps room for the errors, or tells a field by them in a `:has()`, no longer applies to every field',
    // A `:not()` of the class no longer leaves out that `<div>`, which has none, and a bare `*` or `:first-child` inside it
    // named the `<ul>` too
    moved: new RegExp(
      `:not\\(${HELD}\\.rjsf-field-error-template(?![\\w-])${COMPOUND}\\s*[,)]|(?:[>+~]\\s*|(?<![\\w.#:-])div|:not\\(${AMONG_SIBLINGS}${HELD}\\)|${AMONG_SIBLINGS})${COMPOUND}\\.rjsf-field-error-template(?![\\w-])|\\.rjsf-field-error-template(?![\\w-])${COMPOUND}(?:${AMONG_SIBLINGS}|${INSIDE}?[>+~]|${INSIDE}(?:\\*|:(?!:)|(?:ul|${COMPOUND}\\.list-(?:disc|inside))(?![\\w-])))`,
      'i',
    ),
  },
  'rjsf-field-help-template': { to: 'rjsf-field-help' },
};
const isDaisyui = (name: string) => Object.hasOwn(DAISYUI_RENAMED, name);
/** Every class this renames under some theme */
const NAMES = [...RENAMED, ...Object.keys(DAISYUI_RENAMED)];
/** What v7 renders for a class of `NAMES`, and the guide entry that says so */
const v7Name = (name: string) => DAISYUI_RENAMED[name]?.to ?? `rjsf-${name}`;
const slugOf = (name: string) => (isDaisyui(name) ? DAISYUI_SLUG : SLUG);
/** What else v7 changed about a class, to end a note with */
const movedNote = (name: string) => (DAISYUI_RENAMED[name]?.note ? `; ${DAISYUI_RENAMED[name].note}` : '');
/**
 * A comment, a quoted string such as `[title=".errors"]`, an unquoted `url(http://a.b/form.errors.png)`, whose `//` opens
 * no comment, or a Sass module's member, as `@include forms.errors` and `forms.errors()` name, where `#ns.errors()` is a
 * Less call. None names a class
 */
const NOT_A_CLASS =
  /(?<![\w-])[uU][rR][lL]\((?:\\[\s\S]|[^\\()"'])*\)|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\[\s\S]|[^\\"])*"|'(?:\\[\s\S]|[^\\'])*'|@include\s+[\w-]+\.[\w-]+|(?<![\w.#-])[\w-]+\.[\w-]+(?=\()/g;
/**
 * A whole class name, so `.rjsf-errors` or `.errors-list` never matches `.errors`, and the Sass or Less interpolation that
 * may go on with it, as in `.errors#{$suffix}`; both groups are unset in `NOT_A_CLASS`. A name inside `#{}`, as in
 * `#{forms.errors()}`, is a Sass module's member
 */
const RENAME = new RegExp(
  `${NOT_A_CLASS.source}|(?<![-\\\\]|#\\{[^}]*)\\.(${NAMES.join('|')})(?![\\w\\\\\\u0080-\\uFFFF-])([#@]\\{)?`,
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
/** A class in a Less variable's value with no quotes, such as `@sel: .errors`, once `masked` has read it */
const CLASS_IN_VALUE = /(?<![-\\])\.((?:[\w\u0080-\uFFFF-]|\\.)+)/g;
/** What Sass or Less interpolation makes or goes on with, as `.#{$name}`, `.btn-@{kind}` or a nested `&-#{$kind}` or `#{&}-#{$kind}` */
const INTERPOLATED = /([.&]|#\{\s*&\s*\})((?:[\w-]|[#@]\{[^}]*\})*[#@]\{[^}]*\}(?:[\w-]|[#@]\{[^}]*\})*)/g;
const INTERPOLATION = /[#@]\{[^}]*\}/g;
/** A class that a stylesheet names as a selector or in `@apply` or `composes`, read as text */
const CLASS_IN_TEXT = new RegExp(
  // The name comes first, so that what is before it is searched only where there is one
  `(${NAMES.join('|')})(?![\\w\\\\\\u0080-\\uFFFF-])(?<=(?:(?<![-\\\\])\\.|(?:@apply|composes:)[^;{}]*[\\s:!(])\\1)`,
  'g',
);
/** A nested selector such as `&-list` that appends to its parent's last class, once `plainParent` has read `#{&}` as `&` */
const APPENDS = /&((?:[\w\u0080-\uFFFF-]|\\.)+)/g;
/** A selector that appends to its parent or may, as `&-list`, `&#{$suffix}` and `#{selector.append(&, '-icon')}` do */
const MAY_APPEND = /&(?:[\w\\\u0080-\uFFFF-]|[#@]\{)|#\{[^}]*&/;
const plainParent = (selector: string) => selector.replace(/#\{\s*&\s*\}/g, '&');
/** What a Less call or lookup names in the class before it, where that is a namespace, as in `.errors > .m()` */
const IN_NAMESPACE = '(?:\\s*(?:>\\s*)?[.#][\\w-]+)*';
/** A Less lookup or a variable set from a mixin call, as `.errors[@w]` and `@r: .errors()`, which name the mixin's rule */
const LESS_LOOKUP = new RegExp(`\\.(?:${NAMES.join('|')})${IN_NAMESPACE}\\s*[([]`);
/** The rules in a Less mixin's or function's arguments, and not an `@{name}` interpolation */
const HAS_RULES = /(?<!@)\{/;
/** What ends a Less call or lookup, where the `[title]` of `.errors .btn[title] {}` is a selector's */
const ENDS_CALL = '\\s*(?:[;(}!]|\\[(?:[@$\\]]|[^\\]]*\\][^{;}]*[;}]))';
/**
 * A Less mixin call or lookup in rules passed as arguments, as `.errors;` is in `.tablet({ .errors; })`. Any `[` or `)` right
 * after the class counts, a selector's too, since a lookup whose rule is renamed doesn't compile
 */
const CALLED = new RegExp(`(?<![-\\\\])\\.(${NAMES.join('|')})(?=\\s*[;([)}!]|${IN_NAMESPACE}${ENDS_CALL})`, 'g');
/** An `@custom-selector`, which ends in a `;` as a Less call does, and calls nothing */
const CUSTOM_SELECTOR = /@custom-selector\s[^;]*/g;
/** A Less `:extend` in a selector */
const EXTEND = /:extend\((?:[^()]|\([^()]*\))*\)/gi;
/** The Sass at-rules whose string is a message */
const SASS_MESSAGES = ['debug', 'warn', 'error'];
const MODULE = /\.module\.[^./\\]+$/;
/** The at-rules whose params are a selector */
const SELECTOR_AT_RULES = ['extend', 'at-root', 'scope', 'custom-selector', 'nest'];
/** Bootstrap's classes, which v6 core put on its checkboxes and radios and v7 core puts the prefixed ones in place of */
export const BOOTSTRAP_CLASSES = ['checkbox', 'checkbox-inline', 'radio', 'radio-inline'];
/** A selector's class of one of the `names`, a regular expression's alternatives, and no longer one that holds it */
const wholeClass = (names: string) => new RegExp(`(?<![-\\\\])\\.(?:${names})(?![\\w\\\\\\u0080-\\uFFFF-])`, 'g');
/**
 * Bootstrap 3's classes v6 core rendered and v7 core doesn't, but not its grid's, which a page may use around a form. A
 * selector naming one is no finding by itself, since the app's own markup may use it
 */
export const DROPPED = [
  'bs-callout',
  'bs-callout-info',
  'btn',
  'btn-block',
  'btn-danger',
  'btn-default',
  'btn-group',
  'btn-info',
  'btn-sm',
  'btn-warning',
  'control-label',
  'disabled',
  'form-control',
  'form-group',
  'help-block',
  'hidden',
  'list-group',
  'list-group-item',
  'panel',
  'panel-body',
  'panel-danger',
  'panel-default',
  'panel-heading',
  'panel-title',
  'pull-right',
  'text-danger',
  'text-right',
];
const DROPPED_CLASS = wholeClass(DROPPED.join('|'));
/** The classes v7 core moved from the `<p>` around an add button to the button */
const ADD_BUTTON_CLASSES = ['rjsf-array-item-add', 'rjsf-object-property-expand'];
/** A `*=`, `^=` or `$=` value that is part of one of those, and not only of `rjsf-` or `array-item-`, which others share */
const addButtonClass = (value: string) =>
  /add|expand|property/.test(value) ? ADD_BUTTON_CLASSES.find((name) => name.includes(value)) : undefined;
/** The marker classes a theme still renders without the prefix in v7, so a stylesheet for that theme keeps them */
export const THEME_UNPREFIXED: Record<string, readonly string[]> = {
  antd: ['errors', 'btn-now', 'btn-clear', 'array-item-list'],
  mantine: ['required'],
  'react-bootstrap': ['required', 'range-view'],
};
/** The marker classes of the core components no v6 theme but the ones below replaced */
const V6_INHERITED = [
  'unsupported-field',
  'file-info',
  'file-download',
  'file-preview',
  'rating-widget',
  'btn-now',
  'btn-clear',
];
/**
 * The marker classes each v6 theme rendered, in its own components or the core ones it didn't replace. A stylesheet for
 * the theme that names another means the app's own class
 */
export const V6_THEME_CLASSES: Record<string, readonly string[]> = {
  antd: [...V6_INHERITED, 'errors', 'array-item-list'],
  'chakra-ui': ['unsupported-field', 'file-info', 'file-download', 'file-preview', 'rating-widget'],
  daisyui: [
    'unsupported-field',
    'file-info',
    'file-download',
    'file-preview',
    'btn-add',
    ...Object.keys(DAISYUI_RENAMED),
  ],
  'fluentui-rc': V6_INHERITED,
  mantine: ['unsupported-field', 'rating-widget', 'required'],
  mui: V6_INHERITED,
  primereact: V6_INHERITED,
  'react-bootstrap': [...V6_INHERITED, 'required', 'range-view'],
  'semantic-ui': [...V6_INHERITED, 'array-item-list'],
  shadcn: V6_INHERITED,
};
/** Bootstrap's classes v6 core gave the list of an `alt-date` widget's parts and each of its items */
const DATE_LIST = /(?<![-\\])\.list-inline(?:-item)?(?![\w\\\u0080-\uFFFF-])/g;
/**
 * `keptBy` is the themes that still render the flagged markup, where the selector stays right, and `changedBy` the only
 * ones whose markup changed, where that isn't every other theme. `slug` is the guide entry, where it isn't `SLUG`.
 * `isPrefixed` marks a class v7 only gives the prefix, which `*=` and `$=` still match. `needsTheme` marks one too common
 * elsewhere to report where the theme isn't known
 */
const FLAGS: {
  pattern: RegExp;
  status: ReportEntry['status'];
  note: string;
  keptBy: readonly string[];
  changedBy?: readonly string[];
  slug?: string;
  isPrefixed?: boolean;
  needsTheme?: boolean;
}[] = [
  {
    // v6 core rendered Bootstrap 4's `has-danger` beside `has-error`
    pattern: /(?<![-\\])\.has-(?:error|danger)(?![\w\\\u0080-\uFFFF-])/g,
    status: 'flagged',
    keptBy: ['bootstrap3'],
    note: 'v7 marks an invalid field with a `data-invalid` attribute, so `.has-error .control-label` becomes `[data-invalid].rjsf-field-label`; a control carries no such attribute, so `.has-error input` becomes `.rjsf-field-error input`',
  },
  {
    pattern: /(?<![-\\])\.glyphicon(?:-[\w-]*)?(?![\w\\\u0080-\uFFFF-])/g,
    status: 'flagged',
    keptBy: ['bootstrap3'],
    note: 'v7’s buttons draw an inline SVG icon, not a glyphicon',
  },
  {
    pattern: wholeClass('rjsf-config-error'),
    status: 'flagged',
    keptBy: [],
    slug: UI_ORDER_SLUG,
    note: 'v7 renders no `.rjsf-config-error`, since an object with an incomplete `ui:order` now renders its fields; remove the rule for it',
  },
  {
    pattern: wholeClass('form-additional'),
    status: 'flagged',
    keptBy: ['antd', 'bootstrap3', 'mantine'],
    changedBy: ['core'],
    note: 'v7 core renders an additional property’s key in `.rjsf-additional-property-key` and its value in `.rjsf-additional-property-value`',
  },
  {
    pattern: wholeClass(ADD_BUTTON_CLASSES.join('|')),
    status: 'possible',
    keptBy: ['bootstrap3'],
    changedBy: ['core', 'daisyui'],
    note: 'v7 puts this class on the add button itself, where v6 put it on the `<p>` around it; aim a rule for the button inside it at the class',
  },
  {
    // Bootstrap's too, so an app on another theme may name it in every form rule
    pattern: wholeClass('form-control'),
    status: 'possible',
    keptBy: [],
    changedBy: ['daisyui'],
    needsTheme: true,
    slug: DAISYUI_SLUG,
    note: 'v7 renders no `.form-control` around a text input, textarea, radio, checkboxes, range or `alt-date` widget, and still does around an object and a checkbox, toggle, select, date, time or rating widget; aim a rule for one of the first at the markers the guide entry lists',
  },
  ...BOOTSTRAP_CLASSES.map((name) => ({
    pattern: wholeClass(name),
    isPrefixed: true,
    status: 'possible' as const,
    // daisyUI has `checkbox` and `radio` classes of its own
    keptBy: name.endsWith('-inline') ? ['bootstrap3'] : ['bootstrap3', 'daisyui'],
    note: 'v6 core put Bootstrap’s class on its checkboxes and radios, where v7 core renders the `rjsf-` prefixed one; aim a rule for them at that, and keep one for Bootstrap’s own',
  })),
  {
    pattern: /(?<=^|[\s,>+~(])legend(?![\w-])/g,
    status: 'possible',
    keptBy: [],
    changedBy: ['core'],
    note: 'where this `legend` heads a layout grid, v7 core renders a `<div class="rjsf-title">`; aim the selector at `.rjsf-title`',
  },
  {
    pattern: DATE_LIST,
    status: 'possible',
    keptBy: [],
    changedBy: ['core', 'shadcn'],
    note: 'v6 listed the date parts of the `alt-date` widgets under Bootstrap’s class, where v7’s `@rjsf/core` and `@rjsf/shadcn` render `.rjsf-alt-date-list`; aim a rule for them at that or its `li`, and keep one for the app’s own lists',
  },
  {
    pattern: DATE_LIST,
    status: 'possible',
    keptBy: [],
    changedBy: ['mui', 'fluentui-rc'],
    slug: ALT_DATE_SLUG,
    note: 'v6 listed the date parts of the `alt-date` widgets under Bootstrap’s class, where v7’s `@rjsf/mui` and `@rjsf/fluentui-rc` render no list; aim a rule for them at the field’s id, and keep one for the app’s own lists',
  },
];

/** A compound with both `.field-template` and one of the field's own classes */
const FIELD_ON_TEMPLATE = `(?=${COMPOUND}\\.field-template(?![\\w-]))${COMPOUND}\\.rjsf-field(?![\\w]|-(?:error|help)-template)`;

const SIBLING_HAS = ':has\\(\\s*[+~]';
/**
 * The rest of the compound that names an element, where what comes next is no sibling of it. One in a `:has()`, as in
 * `:has(+ .flex)`, is passed over, since it is only a condition on the element, and it stops at any other `:has()`, which
 * may hold what is inside the element
 */
const NO_SIBLING = `(?!${COMPOUND}\\)*\\s*[+~])(?:(?!${SIBLING_HAS})(?:\\(${HELD}\\)|[^\\s>+~(),])|${SIBLING_HAS}${HELD}\\))*(?=[\\s>),]|$|:has\\((?!\\s*[+~]))`;

/**
 * Selectors of `@rjsf/daisyui`'s v6 markup whose classes v7 still renders, but not together, each read once completed and
 * without what a `:not()` holds. `withNot` is read with it, for a `:not()` that no longer leaves anything out
 */
const DAISYUI_SELECTORS: {
  pattern: RegExp;
  withNot?: RegExp;
  status: ReportEntry['status'];
  note: string;
  slug: string;
}[] = [
  {
    // A sibling of the wrapper is no part of its row
    pattern: new RegExp(
      `\\.wrap-if-additional-template(?![\\w-])${NO_SIBLING}(?:(?!\\.grid(?![\\w-])).)*[\\s>]${COMPOUND}\\.flex(?![\\w-])`,
      's',
    ),
    status: 'flagged',
    slug: DAISYUI_FIELD_SLUG,
    note: 'v7 lays out an additional property’s row as a grid, so this finds only the element around the remove button; aim a rule for the row at `.wrap-if-additional-template > .grid`, with `column-gap` for `gap`',
  },
  {
    pattern: new RegExp(FIELD_ON_TEMPLATE),
    withNot: new RegExp(
      `${FIELD_ON_TEMPLATE}|(?=${COMPOUND}\\.field-template(?![\\w-]))${COMPOUND}:not\\(${HELD}\\.rjsf-field(?!\\w|-(?:error|help)-template)${COMPOUND}\\s*[,)]`,
    ),
    status: 'flagged',
    slug: DAISYUI_WRAPPER_SLUG,
    note: 'v7 puts a field’s own classes only on the wrapper above `.field-template`; aim `.field-template.rjsf-field-error` at `.rjsf-field-error > .field-template`, `.field-template:not(.rjsf-field-error)` at `.rjsf-field:not(.rjsf-field-error) > .field-template`, and an additional property’s as the guide entry says',
  },
  {
    pattern: new RegExp(
      `\\.(?:radio|checkbox)(?![\\w-])${COMPOUND}(?:${HAS})?\\s*[+~]\\s*${COMPOUND}\\.label-text(?![\\w-])`,
    ),
    status: 'possible',
    slug: DAISYUI_SLUG,
    note: 'v7 renders the text of a radio or checkboxes option in a plain `<span>`; aim `.radio + .label-text` at `.radio + span`, and `.checkbox + .label-text` at `.rjsf-checkboxes .checkbox + span`, since `.checkbox + .label-text` now matches the label of a single checkbox, which it didn’t in v6',
  },
  {
    // A sibling of the list holds no array item of it
    pattern: new RegExp(`\\.rjsf-array-item-list(?![\\w-])${NO_SIBLING}.*[\\s>+~(]fieldset(?![\\w-])`, 'is'),
    status: 'flagged',
    slug: DAISYUI_SLUG,
    note: 'v7 renders an array item in a `<div class="rjsf-array-item">`; aim at `.rjsf-array-item` in place of `fieldset`',
  },
];

/** Whether a theme's markup gives no reason to rename a class, which v7 renders as it was or v6 never did */
const isKeptBy = (theme: string | null | undefined, name: string) =>
  Boolean(theme && (THEME_UNPREFIXED[theme]?.includes(name) || (isDaisyui(name) && theme !== 'daisyui')));
/** Whether a class is one the theme never rendered in v6 */
const isAppsOwnUnder = (theme: string | null | undefined, name: string) =>
  Boolean(theme && theme in V6_THEME_CLASSES && !V6_THEME_CLASSES[theme].includes(name));
/** The themes that still render a class without the prefix */
const unprefixedBy = (name: string) =>
  Object.keys(THEME_UNPREFIXED).filter((owner) => THEME_UNPREFIXED[owner].includes(name));

const parserOf = (file: string) => PARSERS[STYLESHEET.exec(file)?.[1] ?? 'css'];

/** The text as written, whose comments postcss drops from the value; postcss-scss keeps a `//` one's form in `scss` */
const written = (raw: { raw: string; scss?: string } | undefined, value: string) => raw?.scss ?? raw?.raw ?? value;

/** The text with what names no class blanked out, so that each index stays right */
const masked = (text: string) => text.replace(NOT_A_CLASS, (skipped) => ' '.repeat(skipped.length));

/** The classes v6's daisyUI gave the elements that the `moved` patterns look for */
const MOVED_CLASSES = ['list-disc', 'list-inside', 'text-red-600', 'text-sm', 'text-base-content/80'];
/**
 * A selector `masked`, with each `class` attribute selector read as those of `MOVED_CLASSES` it matches, as
 * `[class*="list-"]` is as `.list-disc.list-inside`, and a `[class]` as `*`
 */
const withClasses = (selector: string) =>
  masked(
    selector.replace(
      /\[\s*class\s*(?:([~^|*$]?)=\s*["']?([^"'\]]*)["']?[^\]]*)?\]/gi,
      (_, operator?: string, value?: string) => {
        if (value === undefined) {
          return '*';
        }
        const words = value.trim().split(/\s+/);
        const isMatch = (name: string) => {
          // `*=` and `$=` may start at the space before a class, as `[class*=" list-"]` does, `*=` and `^=` may end at the one
          // after it, and each may hold several classes
          switch (words.length > 1 ? undefined : operator) {
            case '*':
              return ` ${name} `.includes(value);
            case '$':
              return ` ${name}`.endsWith(value);
            case '^':
            case '|':
              return `${name} `.startsWith(value);
            default:
              return words.includes(name);
          }
        };
        return MOVED_CLASSES.filter(isMatch)
          .map((name) => `.${name.replace('/', '\\/')}`)
          .join('');
      },
    ),
  );

/** The selector an at-rule gives its block, as `@at-root .a` does and `@at-root (without: media)` doesn't */
const atRootSelector = (node: Node) =>
  node.type === 'atrule' && (node as AtRule).name === 'at-root' && /^[^(]/.test((node as AtRule).params)
    ? (node as AtRule).params
    : undefined;

/** The selector a node nests what it holds in, where it is a rule, a `@nest` or an `@at-root` with one */
const selectorOf = (node: Node) => {
  if (node.type === 'rule') {
    return (node as Rule).selector;
  }
  return node.type === 'atrule' && (node as AtRule).name === 'nest' ? (node as AtRule).params : atRootSelector(node);
};

/** The selector of an `@scope`'s root, which `:scope`, `&` or nothing stands for in the rules it holds */
const scopeRoot = (node: Node) =>
  node.type === 'atrule' && (node as AtRule).name === 'scope'
    ? new RegExp(`^\\(${HELD}\\)`).exec((node as AtRule).params)?.[0].slice(1, -1)
    : undefined;

/** The selector of an `@scope`'s limit, as `ul` is in `@scope (.a) to (ul)`, which is read inside its root */
const scopeLimit = (node: Node) =>
  scopeRoot(node) === undefined
    ? undefined
    : new RegExp(`^\\(${HELD}\\)\\s*to\\s*\\((${HELD})\\)`, 'i').exec((node as AtRule).params)?.[1];

/** The `.` or `#` a Less mixin call starts with, which postcss-less leaves out of its name */
const identifierOf = ({ raws }: AtRule) => (typeof raws.identifier === 'string' ? raws.identifier : '.');

/** An at-rule as written up to its block. With no space, postcss-less reads `@x:.errors[@w]` as one named `x:.errors` */
const atRuleText = (node: AtRule) => {
  const { name, params, raws } = node;
  // A Less variable's params have its comments already, and its raws lack the one it starts with
  return `@${name}${raws.afterName ?? ''}${'variable' in node ? params : written(raws.params, params)}`;
};

/** The rules given to a Less mixin or function, as in `.tablet({ .errors {} })`, read as text up to the first `})` */
const GIVEN_RULES = /[(,;]\s*\{[\s\S]*?\}\s*\)/g;
/** The definition of a Less mixin with parameters, such as `.m()` or `.m(@a) when (@a)` */
const LESS_MIXIN = /^[.#][\w-]+\s*\(/;
/** What `parentClasses` gives for a mixin's caller, which may be in any stylesheet, as `classMaker` reads it */
const ANY_PARENT = '[\\w-]*';

/**
 * The last class of each selector around a node, with the `&` of one such as `.dark &` or `&-item` resolved, and any
 * interpolation in it as written. In a mixin, `&` may be any class
 */
function parentClasses(node: Node): string[] {
  for (let parent: Node | undefined = node.parent; parent; { parent } = parent) {
    const around = parent;
    const selector = selectorOf(parent);
    if (parent.type === 'atrule' && (parent as AtRule).name === 'mixin') {
      return [ANY_PARENT];
    }
    if (selector !== undefined) {
      const ends = LESS_MIXIN.test(selector) ? [ANY_PARENT] : [];
      return ends.concat(
        plainParent(selector)
          // Less's `:extend`, a guard and a mixin's parameters, as in `.errors when (@a)` and `.item(@name)`
          .replace(EXTEND, '')
          .replace(/\s+when\b[\s\S]*$/, '')
          .replace(/^([\w\s.#>-]+)\([\s\S]*$/, '$1')
          .split(',')
          .flatMap((part) => {
            const suffix = /&((?:[\w-]|[#@]\{[^}]*\})*)\s*$/.exec(part)?.[1];
            return suffix === undefined
              ? (/\.((?:[\w-]|[#@]\{[^}]*\})+)\s*$/.exec(part)?.[1] ?? [])
              : parentClasses(around).map((end) => end + suffix);
          }),
      );
    }
  }
  return [];
}

/** An `@at-root` query that keeps the rules around it, as `(without: media)` does and `(without: rule)` doesn't */
const KEEPS_RULES = /^\(\s*(?:without\s*:(?!.*\b(?:all|rule)\b)|with\s*:.*\b(?:all|rule)\b)/;

/**
 * A node's selectors once the rules around it complete them, as `.btn .errors` is in `.btn { .errors {} }`, and
 * `.btn-mine .errors`, whose class is the app's own, in `.btn { &-mine .errors {} }`. `isInside` is for a selector read
 * inside the node itself, as an `@scope`'s limit is
 */
function completed(selector: string, node: Node, isInside = false): string[] {
  // Each selector apart, since one of a list may append to a class, as `&-mine` does, or name no `&` where another does
  let nested = cssList.comma(plainParent(selector));
  const complete: string[] = [];
  // What an `@extend` or a mixin call names is no part of the selector around it
  const isNested = isInside || selectorOf(node) !== undefined;
  for (let at: Node | undefined = isNested ? node : undefined; at; at = at.parent) {
    const root = scopeRoot(at);
    const around = root ?? selectorOf(at);
    if ((isInside || at !== node) && around !== undefined && !LESS_MIXIN.test(around)) {
      const inners = root === undefined ? nested : nested.map((inner) => inner.replaceAll(':scope', '&'));
      nested = cssList
        // Without a Less guard, as in `.errors when (@a)`
        .comma(plainParent(withClasses(around)).replace(/\s+when\b[\s\S]*$/, ''))
        .flatMap((outer) =>
          inners.map((inner) => (inner.includes('&') ? inner.replaceAll('&', () => outer) : `${outer} ${inner}`)),
        );
    }
    // `@at-root` leaves out the rules around it, unless the selector names them with `&`
    if (at.type === 'atrule' && (at as AtRule).name === 'at-root' && !KEEPS_RULES.test((at as AtRule).params)) {
      complete.push(...nested.filter((inner) => !inner.includes('&')));
      nested = nested.filter((inner) => inner.includes('&'));
    }
  }
  // A Less `:extend` names another rule
  return [...complete, ...nested].map((full) => full.replace(EXTEND, ''));
}

/** The selectors of an `@scope`'s limit once its root and the rules around it complete them */
const completedLimit = (node: Node) => {
  const limit = scopeLimit(node);
  return limit === undefined ? [] : completed(withClasses(limit), node, true);
};

/**
 * A node's selector of the class `name` once completed, and each a rule nested in it or an `@scope`'s limit completes that
 * names that class, as `.errors .btn` is in `.errors { .btn {} }`
 */
function selectorsWith(name: string, selector: string, node: Node): string[] {
  const namesClass = (full: string) => wholeClass(name).test(full);
  const selectors = [...completed(selector, node), ...completedLimit(node).filter(namesClass)];
  if ((selectorOf(node) ?? scopeRoot(node)) !== undefined) {
    (node as Rule | AtRule).walk((child) => {
      const inner = selectorOf(child);
      const inners = inner === undefined ? completedLimit(child) : completed(withClasses(inner), child);
      selectors.push(...inners.filter(namesClass));
    });
  }
  return selectors;
}

/** A selector's last compound, after what leads to it or opens the parentheses that hold it */
const LAST_COMPOUND = new RegExp(`^([\\s\\S]*[\\s>+~(,])?(${COMPOUND})$`);

/**
 * A selector with its attributes taken out, since `masked` leaves spaces for a quoted value, which would read as a
 * descendant combinator, once for each selector its `:is()` and `:where()` hold, with that one in their place. Only the
 * last compound of one such as `.dark *` is the element's own, so what leads to it goes before the element's compound, and
 * is left out in a second reading, where it would part that compound from what leads to it outside
 */
function unwrapped(selector: string): string[] {
  const plain = selector.replace(/\[[^\]]*\]/g, '');
  const holder = new RegExp(`:(?:is|where)\\((${HELD})\\)`).exec(plain);
  if (!holder) {
    return [plain];
  }
  const start = plain.slice(0, holder.index);
  const [, before = '', element = ''] = LAST_COMPOUND.exec(start) ?? ['', start];
  const after = plain.slice(holder.index + holder[0].length);
  return cssList.comma(holder[1]).flatMap((held) => {
    const [, around = '', last = ''] = LAST_COMPOUND.exec(held) ?? ['', held];
    // A tag, as in `.radio:where(input)`, would go on with the name before it
    const joined = `${element}${/^\w/.test(last) && /[\w-]$/.test(element) ? ':' : ''}${last}${after}`;
    return [...new Set([`${before}${around}${joined}`, `${before}${joined}`])].flatMap(unwrapped);
  });
}

/** Whether one of the selectors names the part of a daisyUI class that v7 moved */
const namesMoved = (name: string, selectors: string[]) =>
  selectors.flatMap(unwrapped).some((selector) => DAISYUI_RENAMED[name]?.moved?.test(selector));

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

/**
 * The core classes a node's nested selector builds, as `.field { &-description {} }` does, or may, as `.#{$block} { &-add {} }`
 * does where one of `words` is `btn`, and where in the node
 */
function builtClasses(node: Node, isLess: boolean, words: ReadonlySet<string>): { name: string; index: number }[] {
  const { selector, start } = nestedSelector(node, isLess) ?? { selector: '', start: 0 };
  const appends = [...plainParent(selector).matchAll(APPENDS)];
  if (appends.length === 0) {
    return [];
  }
  const madeBy = classMaker(words);
  return appends.flatMap(({ index, 1: suffix }) =>
    parentClasses(node)
      .flatMap((end) => madeBy(end + suffix))
      .filter((name) => NAMES.includes(name))
      .map((name) => ({ name, index: start + index })),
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
      used.push(...node.value.split(/[\s,()]+/).filter((name) => NAMES.includes(name)));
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
  return names.filter((name) => NAMES.includes(name));
}

/**
 * The classes a stylesheet's nesting builds or may append to, and those it names where `run` can't rename them or, in a
 * CSS module, takes from another. `run` keeps them in every stylesheet `--css` names, since an `@extend` or mixin call
 * renamed where its class rule is kept doesn't compile
 */
export function appendedClasses(
  source: string,
  file: string,
  words: ReadonlySet<string> = wordsIn([source]),
): string[] {
  const parser = parserOf(file);
  const isLess = parser === parseLess;
  const root = parser(source, { from: file });
  const names = classesNamedElsewhere(root, MODULE.test(file));
  if (MODULE.test(file)) {
    return [...names, ...classesFromOthers(root, isLess)];
  }
  root.walk((node) => {
    names.push(...builtClasses(node, isLess, words).map(({ name }) => name));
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
  ...[...plainParent(source).matchAll(APPENDS)].flatMap(([, suffix]) => NAMES.filter((name) => name.endsWith(suffix))),
];

/** The classes interpolation is checked for: those v7 renames, and the ones it replaced that take a suffix */
const MADE = [...NAMES, 'has-error', 'has-danger'];

/**
 * Every bare word in the stylesheets, quoted ones included, that is part of one of core's classes, so interpolation may
 * make it. A variable's own name, as in `$errors`, is no word
 */
export const wordsIn = (sources: readonly string[]): Set<string> =>
  new Set(
    sources
      .flatMap(
        (source) =>
          source.replace(NOT_A_CLASS, (text) => (/^["']/.test(text) ? text : ' ')).match(/(?<![\w.$@-]|@\{)[\w-]+/g) ??
          [],
      )
      .filter((word) => MADE.some((name) => name.includes(word))),
  );

/**
 * Finds the core classes that interpolated text makes with the stylesheets' words, as `btn-#{$kind}` makes `btn-add` where
 * one is `add`
 */
function classMaker(words: ReadonlySet<string>) {
  const parts = [...words].join('|') || '(?!)';
  return (text: string) => {
    const made = new RegExp(`^${text.replace(INTERPOLATION, `(?:${parts})`)}$`);
    return MADE.filter((name) => made.test(name));
  };
}

/**
 * The classes an `@extend` in any stylesheet may name through interpolation, so their rules keep their names or Sass finds
 * no target: each a selector such as `.btn-#{$kind}` fits, each the stylesheets name as a bare word where one is only
 * `.#{$name}`, and each their strings name as a selector, for `#{$error}`. Each an `@extend`, a Less mixin call or an
 * `:extend` writes out and interpolation may make the rule of, as `.btn-#{$kind} {}` does `.btn-add`, keeps its name too. A
 * name may be in another stylesheet
 */
export function classesExtendedByInterpolation(sources: readonly string[]): string[] {
  const code = sources.map((source) => source.replace(NOT_A_CLASS, (text) => (/^["']/.test(text) ? text : ' ')));
  const extended = code.flatMap((source) => source.match(/@extend\s(?:#\{[^}]*\}|[^;{}])*/g) ?? []);
  const isInterpolated = extended.some((text) => text.includes('#{'));
  const lessExtended = new Set(code.flatMap(extendedIn));
  const writtenOut = new Set([
    ...extended.flatMap(classesIn),
    ...lessExtended,
    ...code.flatMap((source) =>
      [...masked(source).replace(CUSTOM_SELECTOR, '').matchAll(CALLED)].map(([, name]) => name),
    ),
  ]);
  if (!isInterpolated && writtenOut.size === 0) {
    return [];
  }
  const built = extended.flatMap((text) =>
    [...text.matchAll(INTERPOLATED)].map(([, , name]) => name.replace(INTERPOLATION, '.*')),
  );
  const words = wordsIn(sources);
  const madeBy = classMaker(words);
  return [
    ...NAMES.filter((name) =>
      built.some((pattern) => (/^[.*]+$/.test(pattern) ? words.has(name) : new RegExp(`^${pattern}$`).test(name))),
    ),
    ...code
      .flatMap((source) => [...masked(source).matchAll(INTERPOLATED)])
      // A nested `&-#{$kind}` counts whatever its parent
      .flatMap(([, opener, name]) => madeBy(opener === '.' ? name : `[\\w-]*${name}`))
      .filter((name) => writtenOut.has(name)),
    ...code
      .flatMap((source) => source.match(NOT_A_CLASS) ?? [])
      .flatMap((string) => [...string.matchAll(CLASS_IN_STRING)].map(([, name]) => name))
      .filter((name) => isInterpolated || writtenOut.has(name)),
    // A class whose rule is given to a Less mixin isn't renamed, so neither is the `:extend` that names it
    ...code
      .flatMap((source) => masked(source).match(GIVEN_RULES) ?? [])
      .flatMap(classesIn)
      .filter((name) => lessExtended.has(name)),
    // A Less variable's value with no quotes, as in `@sel: .errors`, where `@r: .errors()` is a call
    ...code
      .flatMap((source) => masked(source).match(/@[\w-]+\s*:[^;{}]*/g) ?? [])
      .filter((text) => !LESS_LOOKUP.test(text))
      .flatMap(classesIn)
      .filter((name) => writtenOut.has(name)),
  ];
}

/**
 * A Less mixin call or lookup, as in `.errors;`, `.errors[@w]` and `.errors[color];`, or the namespace of one, as in
 * `.errors > .m();`, where `.errors[title] {}` and `:not(.errors)` are selectors
 */
const CALLED_ANYWHERE = new RegExp(`(?<![-\\\\])\\.(${NAMES.join('|')})(?=${IN_NAMESPACE}${ENDS_CALL})`, 'g');

/**
 * The classes an `@extend`, a Less `:extend`, or a Less mixin call or lookup in the stylesheets names, whose rule has to
 * keep the same name
 */
export const classesWrittenOut = (sources: readonly string[]): Set<string> =>
  new Set(
    sources
      .map((source) => masked(source).replace(CUSTOM_SELECTOR, ''))
      .flatMap((source) => [
        ...(source.match(/@extend\s[^;{}]*/g) ?? []).flatMap(classesIn),
        ...extendedIn(source),
        ...[...source.matchAll(CALLED_ANYWHERE)].map(([, name]) => name),
      ]),
  );

/**
 * The classes of `writtenOut` a stylesheet names and keeps, for its theme or since a selector of it names the part v7
 * moved. `run` keeps them in every stylesheet `--css` names, as it does those of `appendedClasses`
 */
export function classesKeptApart(
  source: string,
  file: string,
  theme: string | null | undefined,
  writtenOut: ReadonlySet<string> = classesWrittenOut([source]),
): string[] {
  // `classesFromOthers` finds what a CSS module takes from another stylesheet
  if (MODULE.test(file)) {
    return [];
  }
  const names = [...new Set(classesIn(source))].filter((name) => writtenOut.has(name));
  const kept = names.filter(
    (name) =>
      isKeptBy(theme, name) ||
      isAppsOwnUnder(theme, name) ||
      (theme === null && (isDaisyui(name) || unprefixedBy(name).length > 0)),
  );
  const movable = names.filter((name) => !kept.includes(name) && DAISYUI_RENAMED[name]?.moved);
  if (movable.length > 0) {
    parserOf(file)(source, { from: file }).walk((node) => {
      const selectors = cssList.comma(withClasses(selectorOf(node) ?? ''));
      kept.push(
        ...movable.filter((name) =>
          selectors.some(
            (selector) => classesIn(selector).includes(name) && namesMoved(name, selectorsWith(name, selector, node)),
          ),
        ),
      );
    });
  }
  return kept;
}

/** What `:global` takes: the argument of `:global(.a)`, or all that follows a bare one */
const GLOBAL = /:global\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)|:global\b([\s\S]*)/g;
const GLOBAL_OR_CLASS = new RegExp(`${GLOBAL.source}|\\.[\\w-]+`, 'g');

/** The parts of a selector that `:global` takes */
const globalIn = (selector: string) =>
  [...selector.matchAll(GLOBAL)].map(([, argument, rest]) => argument ?? rest).join(' ');

/** A CSS module's completed selector with its local classes taken out, and what joins the global ones left as it is */
const withoutLocals = (selector: string) =>
  selector.replace(
    GLOBAL_OR_CLASS,
    (_, argument?: string, rest?: string) => argument ?? rest?.replaceAll(':global', '') ?? '',
  );

function hasAncestor(node: Node, test: (parent: Node) => boolean) {
  for (let parent: Node | undefined = node.parent; parent; { parent } = parent) {
    if (test(parent)) {
      return true;
    }
  }
  return false;
}

/** Whether a node is nested in a `:global { }` block or a `:global .a { }` rule; `:global(.a) { }` leaves it local */
const isUnderGlobal = (node: Node) =>
  hasAncestor(node, (parent) => parent.type === 'rule' && /:global(?![\w(-])/.test((parent as Rule).selector));

/**
 * Runs `css-classes` over one of the stylesheets `STYLESHEET` matches. It reads only rule selectors, the at-rules that take
 * a selector, and Less's mixin calls, lookups and `:extend`, never any other value, a string or a comment. A `null` theme is
 * one that isn't known, where what a theme decides is reported as `possible` and left alone. `appendedElsewhere` is what
 * `appendedClasses` found in the other stylesheets, `words` what `wordsIn` found in them all, and `keptElsewhere` what
 * `classesKeptApart` did
 */
function run(
  source: string,
  file: string,
  theme?: string | null,
  appendedElsewhere: Iterable<string> = [],
  words: ReadonlySet<string> = wordsIn([source]),
  keptElsewhere: Iterable<string> = [],
): TransformResult {
  const entries: ReportEntry[] = [];
  const edits: Edit[] = [];
  const parser = parserOf(file);
  const isLess = parser === parseLess;
  const isModule = MODULE.test(file);
  const root = parser(source, { from: file });
  /** Reports at `index` in the node's text, which for a rule's selector is where the rule starts */
  const report = (status: ReportEntry['status'], node: Node, index: number, note?: string, slug = SLUG) =>
    entries.push({
      slug,
      transform: NAME,
      status,
      file,
      line: node.positionInside(index).line,
      ...(note && { note }),
    });
  const madeBy = classMaker(words);
  const isKept = (name: string) => isKeptBy(theme, name);
  const isAppsOwn = (name: string) => isAppsOwnUnder(theme, name);
  const flags = FLAGS.filter(({ keptBy, changedBy, needsTheme }) =>
    theme ? !(keptBy.includes(theme) || (changedBy && !changedBy.includes(theme))) : !needsTheme,
  );
  /**
   * The classes a nested selector such as `&-list` builds or may append to, kept wherever they are named, since renaming
   * one renames the app's own classes built from it, and an `@extend` or mixin call renamed without its rule doesn't
   * compile
   */
  const appendedTo = new Set([...appendedElsewhere, ...appendedClasses(source, file, words)]);
  const keptApart = new Set([...keptElsewhere, ...classesKeptApart(source, file, theme)]);
  /**
   * Renames a class in the source, since postcss-less prints some mixin calls it parses back as Less that doesn't
   * compile, such as `#ns > .m((1)) !important;`
   */
  const rename = (name: string, node: Node, index: number, dropped: string[]) => {
    // postcss takes the byte order mark off what it parses
    const at = node.positionInside(index).offset + (source.startsWith('\uFEFF') ? 1 : 0);
    if (!source.startsWith(`.${name}`, at)) {
      throw new Error(`the parser gave no place for \`.${name}\` on line ${node.positionInside(index).line}`);
    }
    edits.push({ start: at + 1, end: at + 1 + name.length, text: v7Name(name) });
    report(
      'fixed',
      node,
      index,
      `where the app’s own markup uses \`${name}\` too, keep a rule for the old name beside this one${movedNote(name)}${
        dropped.length > 0
          ? `; v7 core renders no ${dropped.map((other) => `\`${other}\``).join(' or ')}, which this selector or one nested in it also names, see \`${BOOTSTRAP_SLUG}\` for what to aim at instead${theme === null ? ', unless `@rjsf/bootstrap3` renders it' : ''}`
          : ''
      }`,
      slugOf(name),
    );
  };
  /** Reports each flag in text, whose index in `node` `at` gives */
  const reportFlags = (text: string, node: Node, at: (index: number) => number, from = flags) => {
    for (const { pattern, status, note, keptBy, changedBy, slug } of from) {
      const isUnknown = keptBy.length > 0 && theme === null;
      const themes = (changedBy ?? keptBy).map((owner) => `\`@rjsf/${owner}\``).join(' or ');
      for (const { index } of text.matchAll(pattern)) {
        report(
          isUnknown ? 'possible' : status,
          node,
          at(index),
          isUnknown ? `${note}, ${changedBy ? 'where' : 'unless'} ${themes} renders it` : note,
          slug,
        );
      }
    }
  };
  /** Reports a class in a Sass or Less string or variable, which is never renamed, since it may be no selector */
  const reportStrings = (text: string, node: Node, start = 0, pattern = CLASS_IN_STRING) => {
    for (const { index, 1: name } of text.matchAll(pattern)) {
      reportFlags(`.${name}`, node, () => start + index);
      if (NAMES.includes(name) && !isKept(name)) {
        report(
          'possible',
          node,
          start + index,
          `a string or variable isn’t rewritten; where this one is used as a selector, v7 core renders \`.${name}\` as \`.${v7Name(name)}\`${movedNote(name)}`,
          slugOf(name),
        );
      }
    }
  };
  /**
   * Renames core's classes in text at `start` in `node`, reporting each and each flag. One in rules passed to a mixin or
   * `each()`, as in `.tablet({ .errors {} })`, is only reported, since they are text to postcss-less, declarations included
   */
  const rewrite = (text: string, node: Node, start = 0, inRules = false) => {
    const selector = masked(text);
    reportFlags(selector, node, (index) => start + index);
    for (const { index, 1: opener, 2: interpolated } of selector.matchAll(INTERPOLATED)) {
      const starts = opener === '.' ? [''] : parentClasses(node).filter((parent) => !parent.startsWith(ANY_PARENT));
      const made = new Set(starts.flatMap((parent) => madeBy(parent + interpolated)));
      made.forEach((name) => reportFlags(`.${name}`, node, () => start + index));
      const names = NAMES.filter((name) => made.has(name) && !isKept(name));
      for (const slug of new Set(names.map(slugOf))) {
        const ofSlug = names.filter((name) => slugOf(name) === slug);
        const list = (classes: string[]) => classes.map((name) => `\`.${name}\``).join(' or ');
        report(
          'possible',
          node,
          start + index,
          `interpolation may make this class ${list(ofSlug)}; v7 core renders ${slug === SLUG ? 'each with the `rjsf-` prefix' : `${list(ofSlug.map(v7Name))} in its place`}${ofSlug.map(movedNote).join('')}`,
          slug,
        );
      }
    }
    // As in `@at-root #{selector.unify(&, '.errors')}`
    for (const { 0: interpolation, index } of text.matchAll(INTERPOLATION)) {
      reportStrings(interpolation, node, start + index);
    }
    for (const { index, groups } of text.matchAll(CLASS_ATTRIBUTE)) {
      const names = groups?.value?.split(/\s+/) ?? [];
      const operator = groups?.operator ?? '';
      // `*=` and `$=` still match a class v7 only prefixes, as `[class*="errors"]` does `rjsf-errors`, but not one after a
      // space, as in `[class*=" errors"]`
      const unmatched = /[*$]/.test(operator) ? names.slice(1) : names;
      const isPart = /[*^$]/.test(operator);
      const reportNames = (list: string[], from: typeof flags) =>
        reportFlags(list.map((name) => `.${name}`).join(' '), node, () => start + index, from);
      reportNames(
        isPart ? names.map((name) => addButtonClass(name) ?? name) : names,
        flags.filter(({ isPrefixed }) => !isPrefixed),
      );
      reportNames(
        unmatched,
        flags.filter(({ isPrefixed }) => isPrefixed),
      );
      // `^=` and `*=` may stop at the start of a class, as `[class^="field-"]` does
      const isStart = /[\^*]/.test(operator);
      // One v7 only prefixes still matches `*=` and `$=`, but no value after a space, which starts a class
      const stillMatches = (name: string, value: string, at: number) =>
        isPart && (operator === '^' || at > 0 ? name.startsWith(value) : name.includes(value));
      // `*=` and `$=` may start inside one, as `[class*="error-template"]` does, where `-list` says too little
      const isEnd = (name: string, value: string, at: number) =>
        at === 0 && /[*$]/.test(operator) && /^\w+-/.test(value) && name.endsWith(value);
      const matched = NAMES.filter(
        (name) =>
          !isKept(name) &&
          names.some(
            (value, at) =>
              !stillMatches(v7Name(name), value, at) &&
              (value === name || isEnd(name, value, at) || (isStart && value.endsWith('-') && name.startsWith(value))),
          ),
      );
      // One of each guide entry, as `[class^="error-"]` matches core's `error-detail` and daisyUI's `error-list`
      for (const slug of new Set(matched.map(slugOf))) {
        const found = matched.find((name) => slugOf(name) === slug)!;
        report(
          'possible',
          node,
          start + index,
          `an attribute selector isn’t rewritten; v7 core renders \`${found}\` as \`${v7Name(found)}\`${movedNote(found)}`,
          slug,
        );
      }
    }
    const named = [...text.matchAll(RENAME)].filter(
      // A CSS module is flagged only for a class it has to change
      ({ 1: name }) => name && !isKept(name) && !(isModule && isAppsOwn(name)),
    );
    const selectors = named.length > 0 ? cssList.comma(withClasses(text)) : [];
    for (const { index, 1: name, 2: interpolation } of named) {
      const keptBy = unprefixedBy(name);
      const advice = isDaisyui(name)
        ? `rename it to \`${v7Name(name)}\` where \`@rjsf/daisyui\` rendered it`
        : 'give it the `rjsf-` prefix where core renders it';
      // The one selector of the list that holds the class
      const own = selectors[cssList.comma(selector.slice(0, index)).length - 1];
      const full = own === undefined ? [] : selectorsWith(name, own, node);
      let note;
      if (isAppsOwn(name)) {
        note = `\`@rjsf/${theme}\` rendered no \`${name}\` in v6, so this is probably the app’s own class; give it the \`rjsf-\` prefix only where it styles a core component the app uses`;
      } else if (appendedTo.has(name)) {
        note = `a nested \`&\` builds or may append to \`.${name}\`, a mixin its rule calls may append to it, or a CSS module, an \`@apply\`, an interpolated \`@extend\`, an \`@extend\` or a Less mixin call of a class interpolation makes, rules given to a Less mixin or a stylesheet that was skipped use it, in this or another stylesheet; ${advice}, and rename the classes built from it to match`;
      } else if (theme === null && keptBy.length > 0) {
        note = `${keptBy.map((owner) => `\`@rjsf/${owner}\``).join(' and ')} still ${keptBy.length > 1 ? 'render' : 'renders'} \`${name}\` unprefixed; ${advice}`;
      } else if (theme === null && isDaisyui(name)) {
        note = `this may be the app’s own class; ${advice}`;
      } else if (interpolation) {
        note = `the interpolation after \`.${name}\` may go on with its name; ${advice}`;
      } else if (inRules) {
        note = `rules passed to a Less mixin or function aren’t rewritten; ${advice}`;
      } else if (keptApart.has(name)) {
        note = `an \`@extend\` or a Less mixin call names \`.${name}\`, which this or another stylesheet keeps, for its theme or in a selector of an element v7 moved, and one renamed without the other doesn’t compile; ${advice}, in every stylesheet that shares it`;
      }
      if (note) {
        report('possible', node, start + index, `${note}${movedNote(name)}`, slugOf(name));
      } else if (nestedSelector(node, isLess) && namesMoved(name, full)) {
        // Only a selector, since the `+` in a Less value such as `.errors[@w] + 2px` is no combinator
        report(
          'flagged',
          node,
          start + index,
          `with \`${v7Name(name)}\`, its v7 name, this selector or one nested in it would no longer match what it did, so it is left as it is${movedNote(name)}`,
          slugOf(name),
        );
      } else {
        // Under core or a theme that isn't known
        const dropped = !theme || theme === 'core' ? full.flatMap((each) => each.match(DROPPED_CLASS) ?? []) : [];
        rename(name, node, start + index, [...new Set(dropped)]);
      }
    }
  };
  if (!theme || theme === 'daisyui') {
    const found = DAISYUI_SELECTORS.map(() => new Set<Node>());
    root.walk((node) => {
      const isCustom = node.type === 'atrule' && node.name === 'custom-selector';
      const selector = isCustom ? node.params : (selectorOf(node) ?? scopeRoot(node));
      if (selector === undefined) {
        return;
      }
      const readable = (text: string) =>
        unwrapped(isModule ? withoutLocals(text) : text).map((whole) => ({
          whole,
          plain: whole.replace(new RegExp(`:not\\(${HELD}\\)`, 'g'), ''),
        }));
      const own = cssList.comma(masked(selector)).flatMap(readable);
      const full = [...completed(masked(selector), node), ...completedLimit(node)].flatMap(readable);
      DAISYUI_SELECTORS.forEach(({ pattern, withNot, status, note, slug }, index) => {
        const isMatch = ({ plain, whole }: (typeof full)[number]) => pattern.test(plain) || withNot?.test(whole);
        if (!full.some(isMatch)) {
          return;
        }
        found[index].add(node);
        // A rule nested in one that is reported holds the same selector, unless it writes out one of its own
        if (own.some(isMatch) || !hasAncestor(node, (parent) => found[index].has(parent))) {
          report(
            theme ? status : 'possible',
            node,
            0,
            theme ? note : `${note}, where \`@rjsf/daisyui\` renders it`,
            slug,
          );
        }
      });
    });
  }
  // A CSS module's classes are its own components', so only those under `:global` can be core's
  if (isModule) {
    const others = entries.splice(0);
    const renamed: ReportEntry[] = [];
    // A flag that names its own guide entry is no rename, as `.form-control`'s isn't, though daisyUI's renames share it
    const ownNotes = new Set(FLAGS.filter(({ slug }) => slug).map(({ note }) => note));
    const isRename = ({ slug, note = '' }: ReportEntry) =>
      (slug === SLUG || slug === DAISYUI_SLUG) && !ownNotes.has(note);
    root.walk((node) => {
      let selector = '';
      if (node.type === 'rule') {
        ({ selector } = node);
      } else if (node.type === 'atrule' && SELECTOR_AT_RULES.includes(node.name)) {
        selector = node.params;
      }
      rewrite(isUnderGlobal(node) ? selector : globalIn(selector), node, 0, true);
      const found = entries.splice(0);
      others.push(...found.filter((entry) => !isRename(entry)));
      for (const [own, advice] of [
        [
          SLUG,
          'give core’s marker classes the `rjsf-` prefix yourself, or aim at what v7 core renders where more than the prefix changed',
        ],
        [
          DAISYUI_SLUG,
          'give `@rjsf/daisyui`’s marker classes their v7 names yourself, or aim at what v7 renders where more than the name changed',
        ],
      ]) {
        if (found.some((entry) => entry.slug === own && isRename(entry)) && !renamed.some(({ slug }) => slug === own)) {
          report(
            own === DAISYUI_SLUG && !theme ? 'possible' : 'flagged',
            node,
            0,
            `a CSS module isn’t rewritten; in its \`:global\` selectors, ${advice}, see ${guideUrl(own)}`,
            own,
          );
          renamed.push(...entries.splice(0));
        }
      }
    });
    return { output: source, entries: [...renamed, ...others].sort((a, b) => a.line - b.line), exportedForms: [] };
  }
  root.walk((node) => {
    const { selector, start } = nestedSelector(node, isLess) ?? { selector: '', start: 0 };
    // A flagged class it builds, as `.rjsf-array-item { &-add button {} }` builds `.rjsf-array-item-add`
    for (const { index, 1: suffix } of plainParent(selector).matchAll(APPENDS)) {
      new Set(parentClasses(node)).forEach((end) => reportFlags(`.${end}${suffix}`, node, () => start + index));
    }
    // One it builds, as `.field { &-description {} }` builds `.field-description`, is core's class under its v6 name
    for (const { name, index } of builtClasses(node, isLess, words)) {
      if (!isKept(name)) {
        report(
          'possible',
          node,
          index,
          `this nesting builds or may build \`.${name}\`, which v7 core renders as \`.${v7Name(name)}\`; write that class out instead${movedNote(name)}`,
          slugOf(name),
        );
      }
    }
  });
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
      let identifier = 'function' in node ? '' : '@';
      if ('mixin' in node && node.mixin) {
        identifier = identifierOf(node);
      }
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
        reportStrings(args, node, start + path.length);
      } else if ('function' in node) {
        const hasRules = HAS_RULES.test(node.params);
        if (hasRules || LESS_LOOKUP.test(node.params)) {
          rewrite(node.params, node, start, hasRules);
        }
      } else if (isLess && LESS_LOOKUP.test(atRuleText(node))) {
        // A variable set from a lookup or a mixin call, or a lookup in another at-rule, as in `@media (width: .errors[@w])`
        rewrite(atRuleText(node), node);
      } else if ('variable' in node || (isLess && node.name.includes(':'))) {
        reportStrings(atRuleText(node), node);
        reportStrings(masked(atRuleText(node)), node, 0, CLASS_IN_VALUE);
      } else if (node.name === 'utility') {
        // Tailwind 4's `@utility btn-add {}` styles `.btn-add`
        const name = node.params.trim();
        if (NAMES.includes(name) && !isKept(name)) {
          report(
            'possible',
            node,
            0,
            `v7 core renders \`${name}\` as \`${v7Name(name)}\`; rename this utility to match it${movedNote(name)}`,
            slugOf(name),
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

/** `slugs` is every entry it reports, where only those in `guideFixtures` have a block to be tested against */
export const cssClasses = {
  name: NAME,
  guideFixtures: [SLUG, DAISYUI_SLUG],
  slugs: [SLUG, DAISYUI_SLUG, ALT_DATE_SLUG, UI_ORDER_SLUG, DAISYUI_FIELD_SLUG, DAISYUI_WRAPPER_SLUG],
  run,
};
