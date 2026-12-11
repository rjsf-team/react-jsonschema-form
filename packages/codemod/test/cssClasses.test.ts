import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BOOTSTRAP_CLASSES, cssClasses, RENAMED, THEME_UNPREFIXED } from '../src/v7/cssClasses.ts';
import V6_CORE_CLASSES from './v6CoreClasses.json' with { type: 'json' };

const run = (source: string, theme: string | null = 'core', file = 'app.css') => cssClasses.run(source, file, theme);
const statuses = ({ entries }: ReturnType<typeof run>) => entries.map(({ line, status }) => `${line} ${status}`);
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
      '2 possible: this nesting builds `.field-description`, which v7 core renders as `.rjsf-field-description`; write that class out instead',
      '5 possible: this nesting builds `.btn-now`, which v7 core renders as `.rjsf-btn-now`; write that class out instead',
    ]);
    expect(statuses(run(source, 'antd', 'app.scss'))).toEqual(['2 possible']);
  });

  it('renames a class in `@at-root` and `@scope`', () => {
    const source = '.a { @at-root .errors {} }\n@scope (.required) to (.b) {}\n';
    expect(run(source, 'core', 'app.scss').output).toBe(
      source.replace('.errors', '.rjsf-errors').replace('.required', '.rjsf-required'),
    );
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
      '.has-error .control-label {}\n.glyphicon-plus, .glyphicon {}\nlegend, .legend, fieldset > legend {}\n';
    const result = run(source);
    expect(result.output).toBe(source);
    expect(statuses(result)).toEqual(['1 flagged', '2 flagged', '2 flagged', '3 possible', '3 possible']);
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
    expect(run(source, 'antd').output).toBe('.errors, .rjsf-required, .btn-now {}\n');
    expect(run(source, 'mantine').output).toBe('.rjsf-errors, .required, .rjsf-btn-now {}\n');
    const unknown = run(source, null);
    expect(unknown.output).toBe(source);
    expect(unknown.entries.map(({ status }) => status)).toEqual(['possible', 'possible', 'possible']);
  });

  it('leaves .has-error and a glyphicon alone under bootstrap3, which still renders them, and reports them as possible where the theme isn’t known', () => {
    const source = '.has-error {}\n.glyphicon {}\n';
    expect(run(source, 'bootstrap3').entries).toEqual([]);
    expect(run(source, null).entries.map(({ status }) => status)).toEqual(['possible', 'possible']);
    expect(run(source, 'core').entries.map(({ status }) => status)).toEqual(['flagged', 'flagged']);
  });

  it('reports Bootstrap’s checkbox and radio classes as possible, and leaves them alone under bootstrap3', () => {
    const source = '.checkbox, .radio-inline {}\n.checkboxes {}\n';
    const result = run(source);
    expect(result.output).toBe('.checkbox, .radio-inline {}\n.rjsf-checkboxes {}\n');
    expect(statuses(result)).toEqual(['1 possible', '1 possible', '2 fixed']);
    expect(run(source, 'bootstrap3').entries.map(({ status }) => status)).toEqual(['fixed']);
  });

  it('names the one theme or the two that keep a class where the theme isn’t known', () => {
    expect(run('.errors, .required {}\n', null).entries.map(({ note }) => note)).toEqual([
      '`@rjsf/antd` still renders `errors` unprefixed; give it the `rjsf-` prefix where core renders it',
      '`@rjsf/mantine` and `@rjsf/react-bootstrap` still render `required` unprefixed; give it the `rjsf-` prefix where core renders it',
    ]);
  });

  it('leaves a CSS module alone, and flags one with a :global selector, pointing at the guide', () => {
    const local = '.errors { color: red; }\n';
    expect(run(local, 'core', 'Form.module.scss')).toEqual({ output: local, entries: [], exportedForms: [] });
    const global = `${local}\n:global(.required) {}\n`;
    expect(run(global, 'core', 'Form.module.css').output).toBe(global);
    expect(
      run(global, 'core', 'Form.module.css').entries.map(({ line, status, note }) => `${line} ${status}: ${note}`),
    ).toEqual([
      '3 flagged: a CSS module isn’t rewritten; give core’s marker classes in its `:global` selectors the `rjsf-` prefix yourself, see https://rjsf-team.github.io/react-jsonschema-form/docs/migration-guides/v7/core-marker-classes-carry-rjsf-prefix',
    ]);
  });
});
