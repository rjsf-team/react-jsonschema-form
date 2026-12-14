import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  BOOTSTRAP_CLASSES,
  cssClasses,
  DAISYUI_RENAMED,
  DROPPED,
  RENAMED,
  THEME_UNPREFIXED,
} from '../src/v7/cssClasses.ts';
import V6_CORE_CLASSES from './v6CoreClasses.json' with { type: 'json' };

const run = (source: string, theme: string | null = 'core', file = 'app.css') => cssClasses.run(source, file, theme);
const statuses = ({ entries }: ReturnType<typeof run>) => entries.map(({ line, status }) => `${line} ${status}`);
/** Each entry's line, status and guide entry */
const found = ({ entries }: ReturnType<typeof run>) =>
  entries.map(({ line, slug, status }) => `${line} ${status} ${slug}`);
/** Every `.ts` and `.tsx` file under a package's `src`, joined */
const sourceOf = (pkg: string) => {
  const dir = join(import.meta.dirname, `../../${pkg}/src`);
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => readFileSync(join(dir, name), 'utf8'))
    .join('\n');
};

describe('css-classes', () => {
  it('renames or reports each class v6 core rendered that v7 core renders with the prefix, and no other', () => {
    const source = sourceOf('core');
    const prefixed = V6_CORE_CLASSES.filter((name) => new RegExp(`(?<![\\w-])rjsf-${name}(?![\\w-])`).test(source));
    // `button` is `type='button'` on a line that names a class, not a class
    expect(prefixed.filter((name) => name !== 'button')).toEqual([...RENAMED, ...BOOTSTRAP_CLASSES].toSorted());
  });

  it('knows each class v6 core rendered that v7 core doesn’t, and the guide says what to aim at for each Bootstrap one', () => {
    const source = sourceOf('core');
    const unknown = V6_CORE_CLASSES.filter(
      (name) =>
        !new RegExp(`(?<![\\w-])(?:rjsf-)?${name}(?![\\w-])`).test(source) &&
        !DROPPED.includes(name) &&
        run(`.${name} {}\n`).entries.length === 0,
    );
    expect(unknown.filter((name) => !name.startsWith('col-'))).toEqual([
      // The start of `btn-${iconType}`, whose classes `DROPPED` lists
      'btn-',
      // Words of a style on a line that names a class
      'px',
      'red',
      // v7 core's `SchemaField` puts these together
      'rjsf-field-',
      'rjsf-field-error',
    ]);
    const entry = readFileSync(
      join(import.meta.dirname, '../../docs/docs/migration-guides/v7/bootstrap-3-markup-moved-to-bootstrap3.md'),
      'utf8',
    );
    expect(DROPPED.filter((name) => !entry.includes(`\`.${name}\``))).toEqual([]);
  });

  it('prefixes each marker class, whole names only, and reports each as fixed; a second run changes nothing', () => {
    const source =
      '.field-description,\n.rjsf-form .error-detail > li {}\n.errors-list, .my-required, .required:hover {}\n@extend .btn-add;\n';
    const result = run(source);
    const { output } = result;
    expect(output).toBe(
      '.rjsf-field-description,\n.rjsf-form .rjsf-error-detail > li {}\n.errors-list, .my-required, .rjsf-required:hover {}\n@extend .rjsf-btn-add;\n',
    );
    expect(statuses(result)).toEqual(['1 fixed', '2 fixed', '3 fixed', '4 fixed']);
    expect(run(output)).toEqual({ output, entries: [], exportedForms: [] });
  });

  it('prefixes and flags a class an element or id qualifies', () => {
    const source = 'span.required, h1.errors, #form.error-detail {}\ndiv.has-error, i.glyphicon, div.checkbox {}\n';
    const result = run(source);
    expect(result.output).toBe(
      'span.rjsf-required, h1.rjsf-errors, #form.rjsf-error-detail {}\ndiv.has-error, i.glyphicon, div.checkbox {}\n',
    );
    expect(statuses(result)).toEqual(['1 fixed', '1 fixed', '1 fixed', '2 flagged', '2 flagged', '2 possible']);
  });

  it('reads only selectors: no value, string, url(), `@import`, `@use` or `@include`', () => {
    const source =
      '@import \'form.errors.scss\';\n@use "forms";\n' +
      ".a { background: URL(icons/field.required.svg), url('x.glyphicon.png'); content: '.has-error'; }\n" +
      '.b { @include forms.errors; width: $a\n    +forms.required(1); }\n' +
      '.c {\n  +div.errors { margin: 0; }\n}\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source.replace('+div.errors', '+div.rjsf-errors'));
    expect(statuses(result)).toEqual(['7 fixed']);
  });

  it('prints a comment in SCSS as it was, `//` ones and their apostrophes included', () => {
    const source = "/* don't */ .required {} // it's\n";
    expect(run(source, 'core', 'app.scss').output).toBe("/* don't */ .rjsf-required {} // it's\n");
  });

  it('keeps a comment inside a selector, and reports the line its class is on', () => {
    const source = '.a, /* x\n y */ .errors {}\n.b,\n// c\n.required {}\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source.replace('.errors', '.rjsf-errors').replace('.required', '.rjsf-required'));
    expect(statuses(result)).toEqual(['2 fixed', '5 fixed']);
  });

  it('leaves a class named in a selector’s comment or string alone', () => {
    const source = '.a, /* .errors */ .b {}\n.c, // .required\n.d {}\na[title=".errors"], a[title=\'.has-error\'] {}\n';
    expect(run(source, 'core', 'app.scss')).toEqual({ output: source, entries: [], exportedForms: [] });
  });

  it('reports a `class` attribute selector the prefix stops matching as possible, and leaves it alone', () => {
    const source =
      '[class~="errors"] > li {}\n[class=\'a required\'] {}\n[ class ^= btn-add ] {}\na[href="//x"][class~="errors"] {}\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible', '2 possible', '3 possible', '4 possible']);
    expect(run('[class~="errors"] {}\n', 'antd').entries).toEqual([]);
  });

  it('reports each `class` attribute selector after another', () => {
    const result = run('[class~="a"],\n[class~="errors"] .b,\n[class~=\'required\'] {}\n');
    expect(statuses(result)).toEqual(['2 possible', '3 possible']);
  });

  it('reports a `*=` or `$=` attribute selector whose class follows a space, which the prefix stops matching', () => {
    const source = '[class*=" btn-add"] {}\n[class$=" errors"] {}\n[class*=" checkbox"] {}\n[class*=" has-error"] {}\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible', '2 possible', '3 possible', '4 flagged']);
  });

  it('reports a `^=` or `*=` attribute selector that the start of a class matches, which the prefix stops matching', () => {
    const source = '[class^="field-"], [class*=" field-"] {}\n[class^="icon-"], [class*="field-"], [class^=""] {}\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible', '1 possible']);
  });

  it('reports no attribute selector that still matches the prefixed class, or that names none', () => {
    const source =
      '[class*="field-description"], [class$=errors] {}\n[class~="my-errors"], [title="errors"] {}\n/* [class~="errors"] */\n';
    expect(run(source)).toEqual({ output: source, entries: [], exportedForms: [] });
  });

  it.each([
    ['scss', '$error: ".errors";\n#{$error} {}\n'],
    ['scss', "$all: '.rjsf-form .errors';\n#{$all} {}\n"],
    ['less', '@error: ~".errors";\n@{error} {}\n'],
    ['less', '@error:~".errors";\n@{error} {}\n'],
  ])('reports a class in a %s variable’s string as possible, and leaves it alone: %s', (extension, source) => {
    const result = run(source, 'core', `app.${extension}`);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible']);
    expect(run(source, 'antd', `app.${extension}`).entries).toEqual([]);
  });

  it.each([
    ['less', '@sel: .errors;\n@{sel} {}\n', ['1 possible']],
    ['less', '@sel:.a .errors, li.required;\n@{sel} {}\n', ['1 possible', '1 possible']],
    ['less', '@sel: .has-error; /* .errors */\n@icon: url(form.errors.png);\n', ['1 flagged']],
  ])('reports a class in a %s variable with no quotes, and leaves it alone: %s', (extension, source, expected) => {
    const result = run(source, 'core', `app.${extension}`);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(expected);
  });

  it.each([
    ['scss', '@each $n in errors, required {\n  .#{$n} {}\n}\n', ['errors', 'required']],
    ['scss', '$m: (errors: red);\n@each $k, $v in $m { .a .#{$k}:hover {} }\n', ['errors']],
    ['scss', "$kind: 'add';\n.btn-#{$kind} {}\n", ['btn-add']],
    ['less', '@name: errors;\n.@{name} {}\n', ['errors']],
    ['scss', '$block: field;\n$part: radio-group;\n.#{$block}-#{$part} {}\n', ['field-radio-group']],
    ['scss', "$block: btn;\n$suffix: '-add';\n.#{$block}#{$suffix} {}\n", ['btn-add']],
    ['scss', '@each $kind in now, add {\n  .btn { &-#{$kind} {} }\n}\n', ['btn-now', 'btn-add']],
    ['scss', '$kind: add;\n.btn { @at-root #{&}-#{$kind} {} }\n', ['btn-add']],
  ])('reports the classes interpolation may make in %s as one possible entry: %s', (extension, source, names) => {
    const result = run(source, 'core', `app.${extension}`);
    expect(result.output).toBe(source);
    expect(result.entries.map(({ status, note }) => `${status}: ${note}`)).toEqual([
      `possible: interpolation may make this class ${names.map((name) => `\`.${name}\``).join(' or ')}; v7 core renders each with the \`rjsf-\` prefix`,
    ]);
  });

  it('flags `.has-error` where interpolation may make it, except under bootstrap3', () => {
    const source = '@each $state in error, warning {\n  .has-#{$state} {}\n}\n';
    expect(statuses(run(source, 'core', 'app.scss'))).toEqual(['2 flagged']);
    expect(run(source, 'bootstrap3', 'app.scss').entries).toEqual([]);
  });

  it('reports no interpolated class where no word in the stylesheets makes it one of core’s', () => {
    const scss =
      '$errors: my-errors; // required\n.#{$errors} {}\n.col-#{$i} {}\n.btn-#{$kind} {}\n.#{$ns}-errors-list {}\n';
    expect(run(scss, 'core', 'app.scss').entries).toEqual([]);
    expect(run('@errors: my-errors;\n.@{errors} {}\n', 'core', 'app.less').entries).toEqual([]);
    expect(run('$n: errors;\n.#{$n} {}\n', 'antd', 'app.scss').entries).toEqual([]);
  });

  it.each([
    ['`@each`', "@each $s in '.errors', '.required' { #{$s} {} }\n", 2],
    ['a mixin’s argument', "@include form-text('.errors');\n", 1],
    ['a mixin’s parameter', "@mixin form-text($s: '.errors') {}\n", 1],
    ['`@return`', "@function f() { @return '.errors'; }\n", 1],
    ['an interpolated selector', "li { @at-root #{selector.unify(&, '.errors')} {} }\n", 1],
    ['an interpolated `@extend`', ".a { @extend #{'.errors'}; }\n", 1],
  ])('reports a class in a string in %s as possible, and leaves it alone', (_title, source, count) => {
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(Array.from({ length: count }, () => '1 possible'));
  });

  it('flags a class v7 replaced in a string or a `class` attribute selector, whatever its operator', () => {
    const source =
      '$e: ".has-error";\n[class~="has-danger"] {}\n[class*="has-error"] {}\n[class^="glyphicon-"] {}\n[class*=checkbox] {}\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 flagged', '2 flagged', '3 flagged', '4 flagged']);
    expect(run(source, 'bootstrap3', 'app.scss').entries).toEqual([]);
  });

  it('reports a Tailwind `@utility` that defines a marker class as possible, and leaves it alone', () => {
    const source = '@utility btn-add { color: red; }\n@utility errors-list { color: red; }\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible']);
  });

  it('reports no path, message or other value in a string', () => {
    const scss =
      '$icon: "img/form.errors.svg";\n$list: ".errors-list";\n.a { content: ".errors"; }\n@warn "No .errors rule";\n';
    expect(run(scss, 'core', 'app.scss').entries).toEqual([]);
  });

  it('notes on each rename that the app’s own markup may use the old name', () => {
    expect(run('.required {}\n').entries[0].note).toBe(
      'where the app’s own markup uses `required` too, keep a rule for the old name beside this one',
    );
  });

  it('names in a rename’s note each Bootstrap 3 class v7 core dropped that the same selector holds', () => {
    const source =
      '.control-label, :is(:not(.form-group), .panel) > .control-label .required {}\n.btn.btn-add {}\n.panel, .errors {}\n.checkboxes .disabled {}\n';
    const dropped = (theme?: string | null) =>
      run(source, theme).entries.map(({ note }) => /v7 core renders no (.*), which/.exec(note ?? '')?.[1]);
    expect(dropped()).toEqual(['`.form-group` or `.panel` or `.control-label`', '`.btn`', undefined, '`.disabled`']);
    expect(dropped('bootstrap3')).toEqual([undefined, undefined, undefined, undefined]);
    expect(run('.control-label {}\n').entries).toEqual([]);
  });

  it.each([
    ['.btn { .errors {} }', '`.btn`'],
    ['.panel { @media print { .a { .errors, .b {} } } }', '`.panel`'],
    ['.form-group { &.has-error .errors.disabled {} }', '`.form-group` or `.disabled`'],
    ['.btn { @at-root .x & .errors {} }', '`.btn`'],
    ['.a { .panel &, .errors {} }', undefined],
    ['.btn { @at-root .errors {} }', undefined],
    ['.btn { @at-root { .errors {} } }', undefined],
    ['.btn { @extend .errors; }', undefined],
    ['@at-root .btn { .errors {} }', '`.btn`'],
    ['.a { @at-root .btn & { .errors {} } }', '`.btn`'],
    ['.btn { @at-root { & .errors {} } }', '`.btn`'],
    ['.btn { @at-root (without: media) { .errors {} } }', '`.btn`'],
    ['.btn { @at-root (without: rule) { .errors {} } }', undefined],
    ['.panel { &-mine .errors {} }', undefined],
    ['.panel { #{&}-mine { .errors {} } }', undefined],
    ['.btn, .panel { &-mine .errors {} }', undefined],
    ['.btn { &-mine, .a { .errors {} } }', '`.btn`'],
    ['.btn { @at-root { &-mine, .a { .errors {} } } }', undefined],
    ['.errors { .a { .text-danger, .b {} } &.panel {} }', '`.text-danger` or `.panel`'],
    ['.errors { @at-root .btn & {} }', '`.btn`'],
    ['.errors { @at-root { .btn {} } }', undefined],
    ['.btn, .errors { .a {} }', undefined],
  ])(
    'names in a rename’s note each dropped class the rules around it or in it add to its selector: %s',
    (source, expected) => {
      const { entries } = run(`${source}\n`, 'core', 'app.scss');
      const { note } = entries.find(({ status }) => status === 'fixed') ?? {};
      expect(note).toBeDefined();
      expect(/v7 core renders no (.*), which/.exec(note ?? '')?.[1]).toBe(expected);
      expect(
        run(`${source}\n`, 'bootstrap3', 'app.scss').entries.every(({ note: other }) => !other?.includes('renders no')),
      ).toBe(true);
    },
  );

  it('names in a rename’s note no class a Less `:extend` takes', () => {
    const source = '.errors:extend(.btn) {}\n.a:extend(.btn all) { .errors {} }\n.btn.errors:extend(.panel) {}\n';
    const notes = run(source, 'core', 'app.less').entries.map(({ note }) => note);
    expect(notes.map((note) => /v7 core renders no (.*), which/.exec(note ?? '')?.[1])).toEqual([
      undefined,
      undefined,
      '`.btn`',
    ]);
  });

  it('says in a rename’s note that bootstrap3 still renders a dropped class where the theme isn’t known', () => {
    const note = (theme: string | null) => run('.panel .field-description {}\n', theme).entries[0].note;
    expect(note(null)).toMatch(/for what to aim at instead, unless `@rjsf\/bootstrap3` renders it$/);
    expect(note('core')).toMatch(/for what to aim at instead$/);
  });

  it('keeps a class a nested `&-` selector appends to wherever it is named, and reports it as possible', () => {
    const source =
      '.errors {\n  @media print { &-list { color: red; } }\n  &.a {}\n}\n.b { @extend .errors; }\n.required { &:hover {} }\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source.replace('.required', '.rjsf-required'));
    expect(statuses(result)).toEqual(['1 possible', '5 possible', '6 fixed']);
  });

  it('keeps a class `@at-root &-`, `#{&}__` or a Less `&-` `:extend` appends to, and only the last class of the parent', () => {
    const scss = '.errors { @at-root &-list {} }\n.required { #{&}__item {} }\n.error-detail .x { &-y {} }\n';
    expect(run(scss, 'core', 'app.scss').output).toBe(scss.replace('.error-detail', '.rjsf-error-detail'));
    const less = '.errors { &-list:extend(.x); }\n';
    expect(run(less, 'core', 'app.less').output).toBe(less);
  });

  it.each([
    ['a variable holding `&`', 'scss', '.errors {\n  $self: &;\n  &:hover #{$self}-icon {}\n}\n'],
    ['a quoted `&` in a variable', 'scss', '.errors { $self: "#{&}"; .x #{$self}-icon {} }\n'],
    ['a Sass function given `&`', 'scss', '.errors { @at-root #{selector.append(&, "-icon")} {} }\n'],
    ['a variable a function given `&` sets', 'scss', '.errors { $icon: selector.append(&, "-icon"); }\n'],
    ['a Less variable holding `&`', 'less', '.errors { @self: ~"&"; @{self}-icon {} }\n'],
    ['interpolation after `&`', 'scss', '.errors { &#{$suffix} {} }\n'],
    ['Less interpolation after `&`', 'less', '.errors { &@{suffix} {} }\n'],
    ['a selector ending in `&`', 'scss', '.errors { .dark & { &-icon {} } }\n'],
    ['a selector ending in `#{&}`', 'scss', '.errors { .dark #{&} { &-icon {} } }\n'],
    ['spaced interpolation of `&`', 'scss', '.errors { @at-root #{ & }-icon {} }\n'],
    ['`&` added to a string', 'scss', '.errors { @at-root #{& + "-icon"} {} }\n'],
    ['a string that `&` ends', 'scss', '.errors { $self: ".dark #{&}"; @at-root #{$self}-icon {} }\n'],
    ['an escape after `&`', 'scss', '.errors { &\\:x {} }\n'],
    ['an `@at-root` around it', 'scss', '.a { @at-root .errors { &-icon {} } }\n'],
    ['any mixin its rule calls', 'scss', '.errors { @include media(print) {} }\n'],
    ['any Less mixin its rule calls', 'less', '.errors { .el(icon); }\n'],
    ['rules given to a Less mixin', 'less', '.errors { .tablet({ &-icon {} }); }\n'],
    ['a Less guard', 'less', '.errors when (@a = 1) { &-icon {} }\n'],
    ['a Less `:extend` on it', 'less', '.errors:extend(.b, .c) { &-icon {} }\n'],
    ['a Less id mixin', 'less', '.errors { #el(icon); }\n'],
    ['a Less detached ruleset', 'less', '.errors { @icon(); }\n'],
    ['`@each` over `&`', 'scss', '.errors { @each $part in & { @at-root #{$part}-icon {} } }\n'],
    ['a block given to the mixin it is in', 'scss', '@mixin el { .errors { @content; } }\n@include el { &-icon {} }\n'],
  ])('keeps a class that may be appended to through %s, and reports it as possible', (_title, extension, source) => {
    const result = run(source, 'core', `app.${extension}`);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible']);
  });

  it('renames a class whose nested rules use `&` without appending to it', () => {
    const source =
      '.errors { $gap: 4px; :not(&) {} &#{&} {} .x & {} li { @include media(md) {} } @at-root #{$root} & {} &:is(.a, &) {} }\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source.replace('.errors', '.rjsf-errors'));
    expect(statuses(result)).toEqual(['1 fixed']);
  });

  it('leaves a class interpolation may go on with alone, and reports it as possible', () => {
    const scss = '.required#{$suffix} {}\n.required {}\n';
    const result = run(scss, 'core', 'app.scss');
    expect(result.output).toBe('.required#{$suffix} {}\n.rjsf-required {}\n');
    expect(statuses(result)).toEqual(['1 possible', '2 fixed']);
    const less = '.errors@{suffix} {}\n';
    expect(run(less, 'core', 'app.less').output).toBe(less);
    expect(run(less, 'antd', 'app.less').entries).toEqual([]);
  });

  it('leaves a Sass module’s member in an interpolation alone', () => {
    const source = '.x#{forms.errors()} {}\n';
    expect(run(source, 'core', 'app.scss')).toEqual({ output: source, entries: [], exportedForms: [] });
  });

  it('keeps a class another stylesheet appends to', () => {
    const source = '.b { @extend .errors; }\n';
    expect(run(source, 'core', 'app.scss').output).toBe('.b { @extend .rjsf-errors; }\n');
    expect(cssClasses.run(source, 'app.scss', 'core', ['errors']).output).toBe(source);
  });

  it('leaves a class whose name goes on past a marker in an escape or a non-ASCII letter alone', () => {
    const source = '.errors\\:hover, .requiredé, .has-error\\:x, .checkbox\\/2 {}\n';
    expect(run(source)).toEqual({ output: source, entries: [], exportedForms: [] });
  });

  it('leaves an escaped dot alone, and a value that looks like a Less `:extend` outside Less', () => {
    const source = '.foo\\.errors, .a\\.has-error {}\n.x { --v: extend(.errors); }\n';
    expect(run(source)).toEqual({ output: source, entries: [], exportedForms: [] });
  });

  it('reports a nested `&-` selector that builds one of core’s classes as possible, and leaves it alone', () => {
    const source = '.field {\n  &-description { color: grey; }\n  &-other {}\n}\n.btn { &-now {} }\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source);
    expect(result.entries.map(({ line, status, note }) => `${line} ${status}: ${note}`)).toEqual([
      '2 possible: this nesting builds or may build `.field-description`, which v7 core renders as `.rjsf-field-description`; write that class out instead',
      '5 possible: this nesting builds or may build `.btn-now`, which v7 core renders as `.rjsf-btn-now`; write that class out instead',
    ]);
    expect(statuses(run(source, 'antd', 'app.scss'))).toEqual(['2 possible']);
  });

  it('keeps a class nesting builds wherever it is named, so an `@extend` still finds it', () => {
    const source = '.file { &-info {} }\n.a { @extend .file-info; }\n.required {}\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source.replace('.required', '.rjsf-required'));
    expect(statuses(result)).toEqual(['1 possible', '2 possible', '3 fixed']);
    expect(run('.btn { &-now {} }\n.a { @extend .btn-now; }\n', 'antd', 'app.scss').entries).toEqual([]);
  });

  it('reads a class built or appended to over several levels of nesting', () => {
    const built = run('.array { &-item {\n &-list {} } }\n', 'core', 'app.scss');
    expect(statuses(built)).toEqual(['2 possible']);
    const appended = '.file { &-info { &-text {} } }\n.a { @extend .file-info; }\n';
    expect(run(appended, 'core', 'app.scss').output).toBe(appended);
  });

  it('renames a class in `@at-root`, `@scope` and `@nest`', () => {
    const source = '.a { @at-root .errors {} }\n@scope (.required) to (.b) {}\n.c { @nest .btn-add & {} }\n';
    expect(run(source, 'core', 'app.scss').output).toBe(
      source
        .replace('.errors', '.rjsf-errors')
        .replace('.required', '.rjsf-required')
        .replace('.btn-add', '.rjsf-btn-add'),
    );
  });

  it('renames a class in `@custom-selector` and in the `selector()` of `@supports`', () => {
    const source =
      '@custom-selector :--err .errors, .error-detail;\n@supports (display: grid) and selector(:has(.errors)) {}\n@supports (background: url(x.errors.svg)) {}\n';
    const result = run(source);
    expect(result.output).toBe(
      '@custom-selector :--err .rjsf-errors, .rjsf-error-detail;\n@supports (display: grid) and selector(:has(.rjsf-errors)) {}\n@supports (background: url(x.errors.svg)) {}\n',
    );
    expect(statuses(result)).toEqual(['1 fixed', '1 fixed', '2 fixed']);
  });

  it('renames both sides of a Less `:extend` on any selector with no block', () => {
    const source = '.errors:extend(.required);\n.a { &-b:extend(.errors); }\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(source.replaceAll('.errors', '.rjsf-errors').replace('.required', '.rjsf-required'));
    expect(statuses(result)).toEqual(['1 fixed', '1 fixed', '2 fixed']);
  });

  it('renames a Less mixin and the namespaced call to it alike', () => {
    const source = '#ns {\n  .errors() { color: red; }\n}\n.a { #ns.errors(); #ns > .errors(); }\n';
    expect(run(source, 'core', 'app.less').output).toBe(source.replaceAll('.errors', '.rjsf-errors'));
  });

  it('leaves every other Less mixin call as written, and a byte order mark', () => {
    const source =
      '\uFEFF.errors {}\n.a { #ns > .m((1 + 2)) !important; #ns .m((1)) !important; #ns > .m(darken(#fff, 1%)); .m() !important }\n';
    expect(run(source, 'core', 'app.less').output).toBe(source.replace('.errors', '.rjsf-errors'));
  });

  it('renames a Less mixin and each lookup in it alike', () => {
    const source = '.errors() { @w: 1px; }\n@r: .errors();\n.a { width: .errors[@w]; height: .errors()[@w]; }\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(source.replaceAll('.errors', '.rjsf-errors'));
    expect(statuses(result)).toEqual(['1 fixed', '2 fixed', '3 fixed', '3 fixed']);
  });

  it('renames a Less lookup or mixin call in a variable with no space after its colon', () => {
    const source =
      '.errors() { @w: 1px; }\n@r:.errors();\n.a { @x:.errors[@w]; @y:1px + .errors[@w]; @z: /* .errors */ .errors[@w]; }\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(
      '.rjsf-errors() { @w: 1px; }\n@r:.rjsf-errors();\n.a { @x:.rjsf-errors[@w]; @y:1px + .rjsf-errors[@w]; @z: /* .errors */ .rjsf-errors[@w]; }\n',
    );
    expect(statuses(result)).toEqual(['1 fixed', '2 fixed', '3 fixed', '3 fixed', '3 fixed']);
  });

  it('renames a Less mixin call given to a function with no rules', () => {
    const source = '.errors() {}\n.a { if((@a), .errors()); }\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(source.replaceAll('.errors', '.rjsf-errors'));
    expect(statuses(result)).toEqual(['1 fixed', '2 fixed']);
  });

  it('renames a Less mixin call in a variable with a comment before it and another in its arguments', () => {
    const source = '@r: /* a */ .errors(1, /* b */ 2);\n';
    expect(run(source, 'core', 'app.less').output).toBe(source.replace('.errors', '.rjsf-errors'));
  });

  it.each([
    ['.a { background: .errors[@c] url(img/form.errors.png); }\n'],
    ['.a { background: url(http://a.b/c.png) .errors[@c]; }\n'],
    ['@bg: url(//a.b/form.errors.png) .errors[@c];\n'],
    ['.a { .m(url(//a.b/form.errors.png), .errors[@c]); }\n'],
  ])('renames a Less lookup beside an unquoted `url()`, and nothing in the `url()`: %s', (source) => {
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(source.replace('.errors[', '.rjsf-errors['));
    expect(result.entries.map((entry) => entry.status)).toEqual(['fixed']);
  });

  it('keeps a class `composes` names in a CSS module whose file isn’t named `.module`', () => {
    const source = '.errors {}\n.a { composes: errors; }\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible']);
  });

  it('renames a Less lookup in a property with an old IE hack', () => {
    const result = run('.a { *width: .errors[@w]; _width: .errors[@w]; }\n', 'core', 'app.less');
    expect(result.output).toBe('.a { *width: .rjsf-errors[@w]; _width: .rjsf-errors[@w]; }\n');
  });

  it('renames a Less lookup in a mixin call’s arguments and in an at-rule', () => {
    const source =
      '.errors() { @w: 1px; }\n.a { .m(.errors[@w], ~"@{b}"); }\n@media (min-width: .errors()[@w]) {}\n.b { .m(~".errors"); }\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(
      '.rjsf-errors() { @w: 1px; }\n.a { .m(.rjsf-errors[@w], ~"@{b}"); }\n@media (min-width: .rjsf-errors()[@w]) {}\n.b { .m(~".errors"); }\n',
    );
    expect(statuses(result)).toEqual(['1 fixed', '2 fixed', '3 fixed', '4 possible']);
  });

  it('reports a class in the rules given to a Less function as possible, and leaves it alone', () => {
    const source = 'each(@list, {\n  .errors {}\n});\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['2 possible']);
  });

  it('reports a class in the rules given to a Less mixin as possible, and leaves it alone', () => {
    const source = '.a { .tablet({\n  .errors {}\n}); }\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['2 possible']);
  });

  it.each([
    ['Tailwind’s `@apply`', 'css', '.errors {}\n.a { @apply mt-2 errors; }\n', ['1 possible']],
    ['`@apply` under a variant', 'css', '.btn-add {}\n.a { @apply hover:btn-add; }\n', ['1 possible']],
    [
      'an important `@apply`',
      'css',
      '.btn-add, .errors {}\n.a { @apply !btn-add errors!; }\n',
      ['1 possible', '1 possible'],
    ],
    [
      'an `:extend` in rules given to a Less mixin',
      'less',
      '.errors, .required {}\n.tablet({ .a { &:extend(.errors all, .required, .b); } });\n',
      ['1 possible', '1 possible', '2 possible', '2 possible'],
    ],
    [
      'a call in rules given to a Less mixin',
      'less',
      '.errors() {}\n.a { .tablet({ .errors(); }); }\n',
      ['1 possible', '2 possible'],
    ],
    [
      'a call in rules given to a Less function',
      'less',
      '.errors {}\n.a { each(@list, { .errors }); }\n',
      ['1 possible', '2 possible'],
    ],
  ])('keeps a class %s names, and reports it as possible', (_title, extension, source, expected) => {
    const result = run(source, 'core', `app.${extension}`);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(expected);
  });

  it('renames a class only a selector in rules given to a Less mixin, or a variant in `@apply`, names', () => {
    const less = '.errors {}\n.a { .tablet({ .errors { color: red; } }); }\n';
    expect(run(less, 'core', 'app.less').output).toBe(less.replace('.errors', '.rjsf-errors'));
    const css = '.required {}\n.a { @apply required:mt-2; }\n';
    expect(run(css).output).toBe(css.replace('.required', '.rjsf-required'));
  });

  it('leaves a Less id mixin and the call to it alone', () => {
    const source = '#errors() { color: red; }\n.a { #errors(); #required; }\n';
    expect(run(source, 'core', 'app.less')).toEqual({ output: source, entries: [], exportedForms: [] });
  });

  it('renames a Less `&:extend` that spans lines', () => {
    const source = '.a { &:extend(.b,\n .errors); }\n';
    const result = run(source, 'core', 'app.less');
    expect(result.output).toBe(source.replace('.errors', '.rjsf-errors'));
    expect(statuses(result)).toEqual(['2 fixed']);
  });

  it('flags .has-error and a glyphicon, and reports a legend selector as possible', () => {
    const source =
      '.has-error .control-label, .has-danger {}\n.glyphicon-plus, .glyphicon {}\nlegend, .legend, fieldset > legend {}\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 flagged', '1 flagged', '2 flagged', '2 flagged', '3 possible', '3 possible']);
  });

  it('reports `legend` only where it is an element selector', () => {
    const scss = '.a-#{$legend} {}\n%legend {}\n[data-x=legend] {}\n.b { @extend %legend; }\n';
    expect(run(scss, 'core', 'app.scss').entries).toEqual([]);
    expect(run('.a-@{legend} {}\n', 'core', 'app.less').entries).toEqual([]);
    expect(statuses(run('.a>legend {}\n:is(legend) {}\nlegend.b {}\n'))).toEqual([
      '1 possible',
      '2 possible',
      '3 possible',
    ]);
  });

  it('reports the classes of additional properties and add buttons only under the themes that changed them, or an unknown one', () => {
    const source =
      '.form-additional {}\n.rjsf-array-item-add button, .rjsf-object-property-expand {}\n.form-additional-x {}\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 flagged', '2 possible', '2 possible']);
    const unknown = run(source, null);
    expect(statuses(unknown)).toEqual(['1 possible', '2 possible', '2 possible']);
    expect(unknown.entries[0].note).toMatch(/, where `@rjsf\/core` renders it$/);
    expect(unknown.entries[1].note).toMatch(/, where `@rjsf\/core` or `@rjsf\/daisyui` renders it$/);
    expect(statuses(run(source, 'daisyui'))).toEqual(['2 possible', '2 possible']);
    expect(run(source, 'antd').entries).toEqual([]);
    // It still matches the class, which is now on the button itself
    expect(statuses(run('[class*="rjsf-array-item-add"] button {}\n'))).toEqual(['1 possible']);
  });

  it('reports a `class` attribute selector for part of an add button’s class, but not for what other classes share', () => {
    const source =
      '[class*="array-item-add"] button {}\n[class^="rjsf-object-property"] button {}\n[class$=\'item-add\'] button {}\n[class*="rjsf-"], [class*="array-item"], [class~="item-add"], [class*=""] {}\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 possible', '2 possible', '3 possible']);
    expect(run(source, 'bootstrap3').entries).toEqual([]);
  });

  it('reports a flagged class that nesting builds', () => {
    const source =
      '.rjsf-array-item {\n  &-add button {}\n  &-list {}\n}\n.form {\n  &-additional {}\n}\n.rjsf {\n  #{&}-config-error {}\n}\n';
    const result = run(source, 'core', 'app.scss');
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['2 possible', '6 flagged', '9 flagged']);
    expect(statuses(run(source, 'mui', 'app.scss'))).toEqual(['9 flagged']);
  });

  it('flags `.rjsf-config-error` under every theme, and leaves it alone', () => {
    const source = '.rjsf-config-error, .rjsf-config-errors {}\n';
    const expected = [['flagged', 'incomplete-ui-order-renders-the-object']];
    for (const theme of ['core', 'mui', 'bootstrap3', null]) {
      const { output, entries } = run(source, theme);
      expect(output).toBe(source);
      expect(entries.map(({ status, slug }) => [status, slug])).toEqual(expected);
    }
  });

  it('reports `legend` only under core, whose title it is, or where the theme isn’t known', () => {
    expect(run('legend {}\n', 'mui').entries).toEqual([]);
    expect(statuses(run('legend {}\n', null))).toEqual(['1 possible']);
  });

  it('names only classes each theme still renders unprefixed', () => {
    const missing = Object.entries(THEME_UNPREFIXED).flatMap(([theme, names]) => {
      const source = sourceOf(theme);
      return names.filter((name) => !new RegExp(`className='[^']*\\b(?<!rjsf-)${name}\\b`).test(source));
    });
    expect(missing).toEqual([]);
  });

  it('keeps a class the theme renders unprefixed, and reports it as possible where the theme isn’t known', () => {
    const source = '.errors, .required, .btn-now {}\n';
    expect(run(source, 'core').output).toBe('.rjsf-errors, .rjsf-required, .rjsf-btn-now {}\n');
    expect(run(source, 'antd').output).toBe(source);
    expect(run(source, 'mantine').output).toBe(source);
    expect(run('.errors, .file-info {}\n', 'antd').output).toBe('.errors, .rjsf-file-info {}\n');
    const unknown = run(source, null);
    expect(unknown.output).toBe(source);
    expect(unknown.entries.map(({ status }) => status)).toEqual(['possible', 'possible', 'possible']);
  });

  it('keeps a class the theme never rendered in v6, and reports it as possible', () => {
    const result = run('.required, .errors {}\n.file-info {}\n', 'mui');
    expect(result.output).toBe('.required, .errors {}\n.rjsf-file-info {}\n');
    expect(statuses(result)).toEqual(['1 possible', '1 possible', '2 fixed']);
    expect(result.entries[0].note).toMatch(/^`@rjsf\/mui` rendered no `required` in v6/);
    expect(run(':global(.required) {}\n', 'mui', 'Form.module.css').entries).toEqual([]);
  });

  it('renames every class under a theme v6 didn’t have, or that it doesn’t know', () => {
    expect(run('.required {}\n', 'bootstrap3').output).toBe('.rjsf-required {}\n');
    expect(run('.required {}\n', 'acme').output).toBe('.rjsf-required {}\n');
  });

  it('leaves .has-error and a glyphicon alone under bootstrap3, which still renders them, and reports them as possible where the theme isn’t known', () => {
    const source = '.has-error {}\n.glyphicon-#{$name} {}\n';
    expect(run(source, 'bootstrap3', 'app.scss').entries).toEqual([]);
    expect(run(source, null, 'app.scss').entries.map(({ status }) => status)).toEqual(['possible', 'possible']);
    expect(run(source, 'core', 'app.scss').entries.map(({ status }) => status)).toEqual(['flagged', 'flagged']);
  });

  it('reports Bootstrap’s checkbox and radio classes as possible, and leaves them alone under bootstrap3', () => {
    const source = '.checkbox, .radio-inline {}\n.checkboxes {}\n';
    const result = run(source);
    expect(result.output).toBe('.checkbox, .radio-inline {}\n.rjsf-checkboxes {}\n');
    expect(statuses(result)).toEqual(['1 possible', '1 possible', '2 fixed']);
    expect(run(source, 'bootstrap3').entries.map(({ status }) => status)).toEqual(['fixed']);
  });

  it('leaves .checkbox and .radio alone under daisyui, whose own classes they are, and not the -inline forms', () => {
    const source = '.checkbox, .radio {}\n.checkbox-inline, .radio-inline {}\n';
    expect(statuses(run(source, 'daisyui'))).toEqual(['2 possible', '2 possible']);
    expect(run('.checkbox {}\n', null).entries[0].note).toMatch(
      /, unless `@rjsf\/bootstrap3` or `@rjsf\/daisyui` renders it$/,
    );
  });

  describe('the marker classes of v6’s daisyui', () => {
    const CORE = 'core-marker-classes-carry-rjsf-prefix';
    const DAISYUI = 'daisyui-renders-core-components';
    const FIELD = 'daisyui-field-label-and-widget-markup-changed';
    const WRAPPER = 'daisyui-ui-class-names-and-style-on-field-wrapper';

    it('are gone from v7’s daisyui, and what each is renamed to is core’s', () => {
      const [core, daisyui] = [sourceOf('core'), sourceOf('daisyui')];
      const has = (source: string, name: string) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(source);
      for (const [name, { to }] of Object.entries(DAISYUI_RENAMED)) {
        expect([name, has(daisyui, name), has(core, to)]).toEqual([name, false, true]);
      }
    });

    it('are renamed under daisyui, with a note where more changed, and a second run changes nothing', () => {
      const result = run(
        '.error-list li, .my-error-list {}\n.description-field {}\n.rjsf-field-error-template li {}\n.rjsf-field-help-template {}\n',
        'daisyui',
      );
      expect(result.output).toBe(
        '.rjsf-errors li, .my-error-list {}\n.rjsf-field-description {}\n.rjsf-error-detail li {}\n.rjsf-field-help {}\n',
      );
      expect(found(result)).toEqual([1, 2, 3, 4].map((line) => `${line} fixed ${DAISYUI}`));
      expect(result.entries[2].note).toMatch(/; v7 puts this class on the `<ul>` itself/);
      // v6 rendered it, empty, for a field with no errors too
      expect(result.entries[2].note).toContain('v7 renders neither for a field with no errors');
      // A `>`, `+` or `~` before or after the class no longer joins what it did
      expect(result.entries[2].note).toContain('at `div:has(> .rjsf-error-detail)`');
      expect(run(result.output, 'daisyui').entries).toEqual([]);
    });

    it.each([
      '.field-template > .rjsf-field-error-template',
      '.rjsf-field-error-template ul',
      '.rjsf-field-error-template.mine:not(.other) > ul > li',
      '.rjsf-field-error-template + .mine',
      '.mine ~ :where(.rjsf-field-error-template)',
      'div.rjsf-field-error-template',
      '.rjsf-field-error-template:not(:last-child)',
      '.rjsf-field-error-template.mine:nth-child(2n + 1)',
      '.field-template:has(> .rjsf-field-error-template)',
      '.field-template > :is(.mine, .rjsf-field-error-template)',
      ':is(.rjsf-field-error-template, .mine) > ul',
      '.description-field > div',
      '.description-field[title="a b"] div.mine',
      '.description-field > *',
      '.description-field > :first-child',
      '.description-field .text-sm',
      '.rjsf-field-error-template .mine.list-disc',
      '.field-template > :not(.rjsf-field-error-template)',
      '.field-template > div:not(.label, .rjsf-field-error-template.mine)',
      '.rjsf-field-error-template:not(:has(li:nth-child(2))) > ul',
      '.rjsf-field-error-template:where(:not(.mine:has(.other))) > ul',
      '.description-field:not(:has(p)) > div',
      '.description-field *',
      '.description-field :first-child',
      '.description-field .text-base-content\\/80',
      '.description-field:has(> div)',
      '.description-field:has(div)',
      '.rjsf-field-error-template:has(ul)',
      '.rjsf-field-error-template:has(> ul)',
      '.rjsf-field-error-template:has(+ .mine)',
      ':last-child.rjsf-field-error-template',
      ':not(:last-child).rjsf-field-error-template',
      ':not(:nth-child(2)).mine.rjsf-field-error-template',
      '.rjsf-field-error-template *',
      '.rjsf-field-error-template :first-child',
      '.rjsf-field-error-template:has(:first-child)',
      '.error-list > :first-child',
      '.error-list > ul:first-child',
      '.error-list .list-disc:only-child',
      '.error-list:has(> :nth-child(1))',
      '.rjsf-field-error-template:has(.mine, > ul)',
      '.description-field:has(p, div)',
      '.rjsf-field-error-template UL',
      '.field-template > .rjsf-field-error-template:is(.dark *)',
      '.rjsf-field-error-template:is(.field-template > *)',
      'ul:is(.rjsf-field-error-template *)',
      ':not(:is(.dark *):not(.rjsf-field-error-template))',
      '.description-field ::selection',
      '.error-list > *',
      '.error-list *',
      '.error-list > :first-of-type',
      '.error-list > .mine:only-of-type',
      '.error-list > :last-of-type',
      '.error-list > :not(li)',
      '.error-list :hover',
      '.error-list :last-child',
      '.error-list > :not(:last-child)',
      '.error-list .text-red-600',
      '.error-list .mine.text-red-600:hover',
      '.rjsf-field-error-template [class*="list-"]',
      '.rjsf-field-error-template [title][class~="list-disc"]',
      '.rjsf-field-error-template [class*=" list-"]',
      '.rjsf-field-error-template [class$=" list-inside"]',
      '.rjsf-field-error-template [class*="list-disc list-inside"]',
      '.description-field [class*="text-sm"]',
      '.description-field [class^="text-sm "]',
      '.description-field [class="text-sm text-base-content/80"]',
      '.description-field [class]',
      '.error-list [class*="text-red"]',
      '.field-template > :is(.dark .rjsf-field-error-template)',
      '.description-field :where(.mine, .dark div)',
      '.rjsf-field-error-template:not(:has(ul))',
      '.description-field:not(.mine, :has(> div))',
      '.error-list:not(:has(> :first-child))',
      '.error-list > ul:not(:first-child)',
    ])('are flagged and left alone where `%s` names the part that moved', (selector) => {
      const source = `${selector} {}\n`;
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${DAISYUI}`]);
      expect(result.entries[0].note).toMatch(/would no longer match what it did, so it is left as it is; v7 /);
    });

    it.each([
      ['.mine .rjsf-field-error-template', '.mine .rjsf-error-detail'],
      ['.field-template:has(.rjsf-field-error-template) > label', '.field-template:has(.rjsf-error-detail) > label'],
      [
        '.field-template:has(.rjsf-field-error-template):last-child',
        '.field-template:has(.rjsf-error-detail):last-child',
      ],
      ['.rjsf-field-error-template li:last-child', '.rjsf-error-detail li:last-child'],
      ['.rjsf-field-error-template, .mine ul', '.rjsf-error-detail, .mine ul'],
      ['.description-field + div', '.rjsf-field-description + div'],
      ['.description-field .divider', '.rjsf-field-description .divider'],
      ['.description-field .text-sm-mine', '.rjsf-field-description .text-sm-mine'],
      ['.description-field a', '.rjsf-field-description a'],
      ['.description-field:has(a:first-child)', '.rjsf-field-description:has(a:first-child)'],
      ['.rjsf-field-error-template:has(li)', '.rjsf-error-detail:has(li)'],
      ['.rjsf-field-error-template ::marker', '.rjsf-error-detail ::marker'],
      [':has(:last-child).rjsf-field-error-template', ':has(:last-child).rjsf-error-detail'],
      ['.error-list > ul', '.rjsf-errors > ul'],
      ['.description-field:is(.dark *)', '.rjsf-field-description:is(.dark *)'],
      ['.rjsf-field-error-template:where(.dark, .dark *)', '.rjsf-error-detail:where(.dark, .dark *)'],
      ['.error-list:first-child > ul', '.rjsf-errors:first-child > ul'],
      ['.error-list li:first-child', '.rjsf-errors li:first-child'],
      ['.error-list > ul > li:first-child', '.rjsf-errors > ul > li:first-child'],
      ['.field-template:not(:has(.rjsf-field-error-template))', '.field-template:not(:has(.rjsf-error-detail))'],
      ['.description-field ::marker', '.rjsf-field-description ::marker'],
      ['.error-list > * > li', '.rjsf-errors > * > li'],
      ['.error-list > :last-child', '.rjsf-errors > :last-child'],
      ['.error-list > ul:first-of-type', '.rjsf-errors > ul:first-of-type'],
      ['.error-list li:last-of-type', '.rjsf-errors li:last-of-type'],
      ['.error-list > .text-red-600', '.rjsf-errors > .text-red-600'],
      ['.description-field [href]', '.rjsf-field-description [href]'],
      ['.description-field [class~="mine"]', '.rjsf-field-description [class~="mine"]'],
      ['.description-field a[class]', '.rjsf-field-description a[class]'],
      ['.error-list [class^="list-"]', '.rjsf-errors [class^="list-"]'],
      ['.rjsf-field-error-template li[class*="mine"]', '.rjsf-error-detail li[class*="mine"]'],
      ['.error-list ul.text-red-600', '.rjsf-errors ul.text-red-600'],
      ['.error-list .list-disc.text-red-600', '.rjsf-errors .list-disc.text-red-600'],
      ['.error-list .text-red-600 > li', '.rjsf-errors .text-red-600 > li'],
      ['.error-list:has(.text-red-600)', '.rjsf-errors:has(.text-red-600)'],
      ['.mine :is(.dark .rjsf-field-error-template)', '.mine :is(.dark .rjsf-error-detail)'],
      ['.rjsf-field-error-template:not(:has(li))', '.rjsf-error-detail:not(:has(li))'],
      ['.error-list > ul > li:not(:first-child)', '.rjsf-errors > ul > li:not(:first-child)'],
    ])('are renamed in `%s`, which still matches', (selector, renamed) => {
      const result = run(`${selector} {}\n`, 'daisyui');
      expect(result.output).toBe(`${renamed} {}\n`);
      expect(found(result)).toEqual([`1 fixed ${DAISYUI}`]);
    });

    it('say that v7 puts the class of a description on an array’s too', () => {
      expect(run('.description-field {}\n', 'daisyui').entries[0].note).toContain('on an array’s description too');
    });

    it.each([
      '@scope (.rjsf-field-error-template) {\n  ul {}\n}\n',
      '@scope (.description-field, .mine) to (.other) {\n  :scope > div {}\n}\n',
      '@scope (.description-field) {\n  & > div {}\n}\n',
      '@scope (.rjsf-field-error-template) to (ul) {\n  li {}\n}\n',
      '@scope (.mine, .rjsf-field-error-template) to (.other, :scope > ul) {\n  li {}\n}\n',
      '.rjsf-field-error-template {\n  @scope (&) to (ul) {\n    li {}\n  }\n}\n',
    ])('are left alone where a rule in an `@scope` or its limit names the part that moved: %s', (source) => {
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${DAISYUI}`]);
    });

    it('are renamed in an `@scope` whose rules still match, and the selectors v7 splits are read in one', () => {
      const renamed = run('@scope (.rjsf-field-error-template) {\n  :scope, li {}\n}\n', 'daisyui');
      expect(renamed.output).toBe('@scope (.rjsf-error-detail) {\n  :scope, li {}\n}\n');
      expect(run('@scope (.rjsf-field-error-template) to (.mine) {}\n', 'daisyui').output).toBe(
        '@scope (.rjsf-error-detail) to (.mine) {}\n',
      );
      const split = run('@scope (.rjsf-array-item-list) {\n  fieldset {}\n}\n', 'daisyui');
      expect(found(split)).toEqual([`2 flagged ${DAISYUI}`]);
    });

    it.each([
      ['@scope (.rjsf-array-item-list) to (fieldset) {\n  a {}\n}\n', DAISYUI],
      ['@scope (.mine) to (.field-template.rjsf-field-error) {\n  a {}\n}\n', WRAPPER],
      ['@scope (.rjsf-array-item-list fieldset) {\n  :scope {}\n}\n', DAISYUI],
    ])('are reported once where the root or limit of an `@scope` is a selector v7 splits: %s', (source, slug) => {
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${slug}`]);
    });

    it.each(['.description-field > .m();', '.description-field.m();', '.description-field .m;'])(
      'are left alone in the Less call `%s`, whose namespace keeps its name',
      (call) => {
        const source = `.description-field { .m() { color: red } > div {} }\n.x { ${call} }\n`;
        const result = run(source, 'daisyui', 'app.less');
        expect(result.output).toBe(source);
        expect(found(result)).toEqual([`1 possible ${DAISYUI}`, `2 possible ${DAISYUI}`]);
      },
    );

    it.each(['error-list', 'errors'])('rename the namespace `%s` in a Less call or lookup with its rule', (name) => {
      const source = `.${name} { .m() { @w: 1px; } }
.x { width: .${name}.m()[@w]; height: .${name} > .m[@w]; .t(.${name}.m[@w]); }
@r: .${name}.m();
@media (min-width: .${name}.m[@w]) {}
`;
      const result = run(source, name === 'errors' ? 'core' : 'daisyui', 'app.less');
      expect(result.output).toBe(source.replaceAll(`.${name}`, '.rjsf-errors'));
    });

    it('are kept where rules given to a Less mixin call one as a namespace', () => {
      const source = '.error-list { .m() { color: red; } }\n.x { .t({ .error-list > .m(); }); }\n';
      const result = run(source, 'daisyui', 'app.less');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 possible ${DAISYUI}`, `2 possible ${DAISYUI}`]);
    });

    it('are left alone where a nested rule names the part that moved, in that selector of the list alone', () => {
      const source =
        '.rjsf-field-error-template {\n  ul {}\n}\n.field-template {\n  > .rjsf-field-error-template, .description-field {}\n}\n';
      const result = run(source, 'daisyui', 'app.scss');
      expect(result.output).toBe(source.replace('.description-field', '.rjsf-field-description'));
      expect(found(result)).toEqual([`1 flagged ${DAISYUI}`, `5 flagged ${DAISYUI}`, `5 fixed ${DAISYUI}`]);
    });

    it('are renamed in a Less lookup with the rule it names, where a `+` after it is no combinator', () => {
      const source =
        '.rjsf-field-error-template { @w: 1px; }\n@r: .rjsf-field-error-template[@w] + 2px;\n.x { width: .rjsf-field-error-template[@w] + 2px; }\n';
      const result = run(source, 'daisyui', 'app.less');
      expect(result.output).toBe(source.replaceAll('rjsf-field-error-template', 'rjsf-error-detail'));
    });

    it('are left alone where a rule nested in a guarded Less one names the part that moved', () => {
      const source = '.rjsf-field-error-template when (@a) { ul {} }\n';
      const result = run(source, 'daisyui', 'app.less');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${DAISYUI}`]);
    });

    it('are kept where a Less lookup of a property names one that a selector keeps', () => {
      const source =
        '.rjsf-field-error-template { color: red; ul {} }\n.x { color: .rjsf-field-error-template[color]; }\n';
      expect(run(source, 'daisyui', 'app.less').output).toBe(source);
    });

    it('are left alone where a nested rule finds the part that moved by a `class` attribute', () => {
      const source = '.rjsf-field-error-template {\n  [class$="inside"] {}\n}\n';
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${DAISYUI}`]);
    });

    it('are kept where an `@extend` names one that a selector keeps', () => {
      const source =
        '.field-template > .rjsf-field-error-template {}\n.rjsf-field-error-template {}\n.a { @extend .rjsf-field-error-template; }\n';
      const result = run(source, 'daisyui', 'app.scss');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([1, 2, 3].map((line) => `${line} possible ${DAISYUI}`));
    });

    it('are left alone under another theme, and reported as possible where the theme isn’t known', () => {
      const source = '.error-list, .description-field {}\n[class~="error-list"] {}\n@utility error-list {}\n';
      for (const theme of ['core', 'mui', 'bootstrap3', 'acme']) {
        expect(run(source, theme)).toEqual({ output: source, entries: [], exportedForms: [] });
      }
      const unknown = run(source, null);
      expect(unknown.output).toBe(source);
      expect(found(unknown)).toEqual([1, 1, 2, 3].map((line) => `${line} possible ${DAISYUI}`));
    });

    it.each([
      ['.field-template > .rjsf-field-error-template {}', null],
      ['.rjsf-field-error-template { &-mine {} }', 'daisyui'],
      ['.rjsf-field-error { &-template ul {} }', 'daisyui'],
      ['$a: ".rjsf-field-error-template ul";', 'daisyui'],
      ['[class~="rjsf-field-error-template"] ul {}', 'daisyui'],
      ['$k: error; .rjsf-field-#{$k}-template ul {}', 'daisyui'],
      ['@utility rjsf-field-error-template {}', 'daisyui'],
    ])('say where v7 puts the class in `%s`, which is only reported', (source, theme) => {
      const { entries } = run(source, theme, 'app.scss');
      expect(entries.map(({ status }) => status)).toEqual(['possible']);
      expect(entries[0].note).toMatch(/; v7 puts this class on the `<ul>` itself/);
    });

    it('are renamed with the `@extend` that names one, and kept where nesting appends to one', () => {
      expect(run('.error-list {}\n.a { @extend .error-list; }\n', 'daisyui', 'app.scss').output).toBe(
        '.rjsf-errors {}\n.a { @extend .rjsf-errors; }\n',
      );
      const source = '.error-list {\n  &-mine {}\n}\n.error {\n  &-list {}\n}\n$a: ".description-field";\n';
      const result = run(source, 'daisyui', 'app.scss');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([1, 5, 7].map((line) => `${line} possible ${DAISYUI}`));
    });

    it('are reported in a `class` attribute selector unless it still matches the new name', () => {
      const reported =
        '[class="error-list"] {}\n[class*="error-list"] {}\n[class^="rjsf-field-"] {}\n[class$="description-field"] {}\n';
      const result = run(`${reported}[class^="rjsf-"], [class*="errors"], [class*="rjsf-field-help"] {}\n`, 'daisyui');
      // Part of a name that v7 replaced whole, unlike one it only prefixed, but not a part many classes share
      expect(
        found(
          run(
            '[class*="error-template"] {}\n[class$="field-help-template"] {}\n[class*="-list"], [class*="field-template"] {}\n',
            'daisyui',
          ),
        ),
      ).toEqual([1, 2].map((line) => `${line} possible ${DAISYUI}`));
      expect(found(result)).toEqual([1, 2, 3, 4].map((line) => `${line} possible ${DAISYUI}`));
    });

    it('are reported beside core’s where a `class` attribute selector may match both', () => {
      for (const theme of ['daisyui', null]) {
        const { entries } = run('[class^="error-"] {}\n', theme);
        expect(entries.map(({ slug }) => slug)).toEqual([CORE, DAISYUI]);
        expect(entries[1].note).toContain('`error-list` as `rjsf-errors`');
      }
    });

    it('are read in an `@custom-selector`, as the selectors v7 splits are', () => {
      const source =
        '@custom-selector :--row .wrap-if-additional-template .flex;\n@custom-selector :--a .radio + span;\n';
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${FIELD}`]);
    });

    it('are flagged in a CSS module apart from core’s', () => {
      const source = ':global(.error-list) {}\n:global(.btn-add) {}\n:global(.description-field) {}\n.error-list {}\n';
      const result = run(source, 'daisyui', 'Form.module.css');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${DAISYUI}`, `2 flagged ${CORE}`]);
      expect(found(run(source, null, 'Form.module.css'))).toEqual([`1 possible ${DAISYUI}`, `2 flagged ${CORE}`]);
    });

    it.each([
      ['.wrap-if-additional-template .flex', `flagged ${FIELD}`],
      ['.wrap-if-additional-template > div.flex > input', `flagged ${FIELD}`],
      ['.field-template.rjsf-field-error > label', `flagged ${WRAPPER}`],
      ['.rjsf-field-string.field-template:hover', `flagged ${WRAPPER}`],
      ['.radio + .label-text', `possible ${DAISYUI}`],
      ['.checkbox:checked ~ span.label-text', `possible ${DAISYUI}`],
      ['.radio[type="radio"] + span.mine.label-text', `possible ${DAISYUI}`],
      ['.field-template[data-theme="dark"].rjsf-field-error', `flagged ${WRAPPER}`],
      ['.wrap-if-additional-template > .items-baseline.flex', `flagged ${FIELD}`],
      ['.rjsf-array-item-list > fieldset', `flagged ${DAISYUI}`],
      ['.rjsf-array-item-list > * + fieldset', `flagged ${DAISYUI}`],
      ['.rjsf-array-item-list>*+fieldset', `flagged ${DAISYUI}`],
      ['.field-template:where(.rjsf-field-error) > label', `flagged ${WRAPPER}`],
      ['.field-template:has(> label).rjsf-field-error', `flagged ${WRAPPER}`],
      [':is(.field-template).rjsf-field-error', `flagged ${WRAPPER}`],
      ['.radio:where(input) + .label-text', `possible ${DAISYUI}`],
      ['.wrap-if-additional-template:not(.grid) .flex', `flagged ${FIELD}`],
      ['.wrap-if-additional-template:not(:has(.grid:nth-child(2))) .flex', `flagged ${FIELD}`],
      ['.wrap-if-additional-template > :nth-child(1).flex', `flagged ${FIELD}`],
      ['.radio:nth-child(2n + 1) + .label-text', `possible ${DAISYUI}`],
      ['.radio + span:not(.a).label-text', `possible ${DAISYUI}`],
      ['.mine:has(.rjsf-array-item-list) fieldset', `flagged ${DAISYUI}`],
      ['.rjsf-array-item-list:has(fieldset)', `flagged ${DAISYUI}`],
      ['.radio:has(+ .label-text)', `possible ${DAISYUI}`],
      ['.radio + :is(.dark .label-text)', `possible ${DAISYUI}`],
      ['.mine .label-text:is(.radio + span)', `possible ${DAISYUI}`],
      ['.rjsf-array-item-list > FIELDSET', `flagged ${DAISYUI}`],
      ['.wrap-if-additional-template:has(+ .x) .flex', `flagged ${FIELD}`],
      ['.wrap-if-additional-template:has(+ .flex):hover > .flex', `flagged ${FIELD}`],
      ['.wrap-if-additional-template:has(> .flex):has(+ .x)', `flagged ${FIELD}`],
      ['.rjsf-array-item-list:has(~ .x) fieldset', `flagged ${DAISYUI}`],
      ['.rjsf-array-item-list:has(> fieldset):has(+ .x)', `flagged ${DAISYUI}`],
      ['.mine:has(.rjsf-array-item-list:has(+ .x)) fieldset', `flagged ${DAISYUI}`],
      ['.field-template:not(.rjsf-field-error) > label', `flagged ${WRAPPER}`],
      [':not(.mine, .rjsf-field-string.a).field-template', `flagged ${WRAPPER}`],
      ['.field-template.rjsf-field-string:not(.rjsf-field-error)', `flagged ${WRAPPER}`],
      ['label:not(.field-template.rjsf-field-error > label)', `flagged ${WRAPPER}`],
    ])('reports `%s` under daisyui only, and leaves it alone', (selector, expected) => {
      const source = `.a, ${selector} {}\n`;
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 ${expected}`]);
      // `.radio` and `.checkbox` are Bootstrap's too, which another entry reports
      const ofDaisyui = (theme: string | null) => run(source, theme).entries.filter(({ slug }) => slug !== CORE);
      expect(ofDaisyui('shadcn')).toEqual([]);
      const unknown = ofDaisyui(null);
      expect(unknown.map(({ status }) => status)).toEqual(['possible']);
      expect(unknown[0].note).toMatch(/, where `@rjsf\/daisyui` renders it$/);
    });

    it('reports `.form-control` as possible under daisyui alone, and not where the theme isn’t known', () => {
      const source = '.form-control input, .form-control-lg {}\n[class~="form-control"] {}\n';
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([1, 2].map((line) => `${line} possible ${DAISYUI}`));
      for (const theme of ['core', 'bootstrap3', 'react-bootstrap', null]) {
        expect(run(source, theme).entries).toEqual([]);
      }
    });

    it('keeps the `.form-control` entries of a CSS module apart from its renames', () => {
      const source = ':global(.form-control) input {}\n:global(.error-list) {}\n:global(.form-control) textarea {}\n';
      const { entries } = run(source, 'daisyui', 'Form.module.css');
      expect(entries.map(({ line, status }) => `${line} ${status}`)).toEqual(['1 possible', '2 flagged', '3 possible']);
      expect(entries[0].note).toBe(run('.form-control {}\n', 'daisyui').entries[0].note);
      expect(entries[1].note).toMatch(/^a CSS module isn’t rewritten/);
    });

    it('reports none of those selectors as the guide writes them for v7, nor one whose classes are apart', () => {
      const source = [
        '.wrap-if-additional-template > .grid',
        '.wrap-if-additional-template > .grid > .flex',
        '.wrap-if-additional-template .flex-grow',
        '.rjsf-field-error > .field-template > label',
        '.field-template .rjsf-field-error',
        '.radio + span',
        '.label .label-text',
        '.rjsf-array-item-list .rjsf-array-item',
        '.rjsf-array-item-list + fieldset',
        '.rjsf-array-item-list+fieldset',
        ':is(.rjsf-array-item-list, .mine) + fieldset',
        '.rjsf-array-item-list:hover ~ .mine fieldset',
        '.rjsf-field:not(.rjsf-field-error) > .field-template',
        '.field-template:not(.rjsf-field-error > *)',
        '.field-template:not(:has(.rjsf-field-error))',
        '.rjsf-field-error:not(.field-template)',
        '.wrap-if-additional-template, .flex',
        '.wrap-if-additional-template + .flex',
        '.wrap-if-additional-template:hover ~ .mine .flex',
        '.mine:has(.wrap-if-additional-template) + .flex',
        '.mine:has(.rjsf-array-item-list) + fieldset',
        '.rjsf-array-item-list:has(+ fieldset)',
        '.wrap-if-additional-template:has(+ .flex)',
        '.wrap-if-additional-template:has(+ .mine .flex)',
        '.mine:has(.rjsf-array-item-list:has(+ .x)) + fieldset',
        '.field-template:is(.rjsf-field-error *)',
      ].join(' {}\n');
      expect(run(`${source} {}\n`, 'daisyui').entries).toEqual([]);
    });

    it('reports one that nesting completes once, where it is completed', () => {
      const source =
        '.wrap-if-additional-template {\n  .flex {\n    input {}\n  }\n}\n.radio {\n  & + .label-text {}\n}\n.field-template {\n  &.rjsf-field-error {}\n}\n';
      expect(found(run(source, 'daisyui', 'app.scss'))).toEqual([
        `2 flagged ${FIELD}`,
        `7 possible ${DAISYUI}`,
        `10 flagged ${WRAPPER}`,
      ]);
    });

    it('are left alone, and the selectors v7 splits reported, where a `@nest` completes the selector', () => {
      const source =
        '.error-list {\n  @nest & > :first-child {}\n}\n.wrap-if-additional-template {\n  @nest & > .flex {}\n}\n';
      const result = run(source, 'daisyui');
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([`1 flagged ${DAISYUI}`, `5 flagged ${FIELD}`]);
    });

    it('are renamed beside an `@custom-selector`, which is no call of the class it names', () => {
      const source =
        '@custom-selector :--e .rjsf-field-error-template;\n.rjsf-field-error-template {}\n.rjsf-field-error-template ul {}\n';
      expect(found(run(source, 'daisyui'))).toEqual([
        `1 fixed ${DAISYUI}`,
        `2 fixed ${DAISYUI}`,
        `3 flagged ${DAISYUI}`,
      ]);
    });

    it('reports one nested in another that writes the whole selector out again', () => {
      const source =
        '.field-template.rjsf-field-object {\n  .field-template.rjsf-field-string {\n    label {}\n  }\n}\n';
      expect(found(run(source, 'daisyui', 'app.scss'))).toEqual([`1 flagged ${WRAPPER}`, `2 flagged ${WRAPPER}`]);
    });

    it('reports one in a CSS module only under `:global`', () => {
      const local = '.wrap-if-additional-template .flex {}\n';
      const source = `${local}:global(.wrap-if-additional-template .flex) {}\n:global {\n  .radio + .label-text {}\n}\n`;
      expect(found(run(source, 'daisyui', 'Form.module.scss'))).toEqual([
        `2 flagged ${FIELD}`,
        `4 possible ${DAISYUI}`,
      ]);
      // `.dark` alone is global here
      expect(run(':global(.dark) .radio + .label-text {}\n', 'daisyui', 'Form.module.css').entries).toEqual([]);
      expect(
        found(run(':global(.radio:not(:checked)) + :global(.label-text) {}\n', 'daisyui', 'Form.module.css')),
      ).toEqual([`1 possible ${DAISYUI}`]);
    });
  });

  it('names the one theme or the two that keep a class where the theme isn’t known', () => {
    expect(run('.errors, .required {}\n', null).entries.map(({ note }) => note)).toEqual([
      '`@rjsf/antd` still renders `errors` unprefixed; give it the `rjsf-` prefix where core renders it',
      '`@rjsf/mantine` and `@rjsf/react-bootstrap` still render `required` unprefixed; give it the `rjsf-` prefix where core renders it',
    ]);
  });

  describe('the list classes v6 gave the date parts', () => {
    const CORE = 'core-marker-classes-carry-rjsf-prefix';
    const ALT_DATE = 'alt-date-parts-render-in-a-row';
    const source = '.list-inline .a {}\n.list-inline-item, .list-inline-group {}\n[class*="list-inline"] {}\n';

    it.each([
      ['core', [CORE]],
      ['shadcn', [CORE]],
      ['mui', [ALT_DATE]],
      ['fluentui-rc', [ALT_DATE]],
      // Either entry may apply where the theme isn't known
      [null, [CORE, ALT_DATE]],
    ])('are reported as possible under %s', (theme, slugs) => {
      const result = run(source, theme);
      expect(result.output).toBe(source);
      expect(found(result)).toEqual([1, 2, 3].flatMap((line) => slugs.map((slug) => `${line} possible ${slug}`)));
    });

    it.each(['react-bootstrap', 'bootstrap3', 'antd'])('are left alone under %s', (theme) => {
      expect(run(source, theme).entries).toEqual([]);
    });
  });

  it('reports a list class under :global in a CSS module beside the module’s own flag, and not as a class to prefix', () => {
    const list = ':global(.list-inline) {}\n';
    const slugs = (source: string) => found(run(source, 'mui', 'Form.module.css'));
    expect(slugs(list)).toEqual(['1 possible alt-date-parts-render-in-a-row']);
    expect(slugs(`:global(.btn-now) {}\n:global(.btn-clear) {}\n${list}.list-inline {}\n`)).toEqual([
      '1 flagged core-marker-classes-carry-rjsf-prefix',
      '3 possible alt-date-parts-render-in-a-row',
    ]);
  });

  it('flags a CSS module once, and only where a class or element it looks for is under :global', () => {
    const flaggedIn = (source: string, theme?: string) => statuses(run(source, theme, 'Form.module.scss'));
    expect(flaggedIn(':global(body) { margin: 0; }\n.errors :global(.ant-btn) {}\n')).toEqual([]);
    expect(flaggedIn(':global(.ant-form) { .errors {} }\n')).toEqual([]);
    expect(flaggedIn(':global(body) {}\n:global(.has-error) {}\n:global(.errors) {}\n')).toEqual(['2 flagged']);
    expect(flaggedIn(':global {\n  .errors {}\n}\n')).toEqual(['2 flagged']);
    expect(flaggedIn(':global(.dark) .errors, .required:global(.b) {}\n')).toEqual([]);
    expect(flaggedIn(':global(.dark) .a :global(li:not(:is(.errors))) {}\n')).toEqual(['1 flagged']);
    expect(flaggedIn(':global .dark .errors {}\n')).toEqual(['1 flagged']);
    expect(flaggedIn(':global(.errors) {}\n', 'antd')).toEqual([]);
    expect(flaggedIn('.a { @at-root :global(.errors) {} }\n')).toEqual(['1 flagged']);
    expect(flaggedIn('.a { @extend :global(.errors); }\n')).toEqual(['1 flagged']);
  });

  it('leaves a CSS module alone, and flags one with a :global selector, pointing at the guide', () => {
    const local = '.errors { color: red; }\n';
    expect(run(local, 'core', 'Form.module.scss')).toEqual({ output: local, entries: [], exportedForms: [] });
    const global = `${local}\n:global(.required) {}\n`;
    expect(run(global, 'core', 'Form.module.css').output).toBe(global);
    expect(
      run(global, 'core', 'Form.module.css').entries.map(({ line, status, note }) => `${line} ${status}: ${note}`),
    ).toEqual([
      '3 flagged: a CSS module isn’t rewritten; in its `:global` selectors, give core’s marker classes the `rjsf-` prefix yourself, or aim at what v7 core renders where more than the prefix changed, see https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix',
    ]);
  });
});
