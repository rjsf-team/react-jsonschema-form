import { transformSource } from '../src/v7/index.ts';

const UTILS = "import type { UiSchema } from '@rjsf/utils';\n";

/** Runs ui-schema on a file under a theme, and checks that a second run changes nothing and fixes nothing */
function fix(source: string, theme: string | null = 'core') {
  const options = { file: 'uiSchema.tsx', only: ['ui-schema'], theme };
  const result = transformSource(source, options);
  const again = transformSource(result.output, options);
  expect(again.output).toBe(result.output);
  expect(again.entries.filter(({ status }) => status === 'fixed')).toEqual([]);
  return {
    output: result.output,
    entries: result.entries.map(({ slug, status, line }) => `${status} ${slug} ${line}`),
  };
}

const MOVE_OUT = 'ui-options-field-and-reserved-keys-move-out';
const OWN_LABEL = 'custom-field-draws-own-label-and-description';
const GUTTER = 'mantine-grid-gutter-is-gap';
const SPAN = 'layout-grid-column-width-is-span';
const ITEMS = 'items-ui-schema-function-item-can-be-undefined';

describe('ui-schema', () => {
  describe('field and fieldReplacesAnyOrOneOf in ui:options', () => {
    it('moves them out as ui: keys, as the guide shows, and flags the label the field now draws', () => {
      const { output, entries } = fix(
        `${UTILS}const uiSchema: UiSchema = {\n  'ui:options': { field: 'MyField', fieldReplacesAnyOrOneOf: true },\n  'ui:title': 'A',\n};\n`,
      );
      expect(output).toBe(
        `${UTILS}const uiSchema: UiSchema = {\n  'ui:field': 'MyField',\n  'ui:fieldReplacesAnyOrOneOf': true,\n  'ui:title': 'A',\n};\n`,
      );
      expect(entries).toEqual([`fixed ${MOVE_OUT} 3`, `flagged ${OWN_LABEL} 3`]);
    });

    it('keeps the other options, and moves a shorthand key with its value', () => {
      const { output, entries } = fix(
        `${UTILS}const field = 'MyField';\nconst uiSchema = { 'ui:options': { label: false, field }, 'ui:title': 'A' };\n`,
      );
      expect(output).toBe(
        `${UTILS}const field = 'MyField';\nconst uiSchema = { 'ui:options': { label: false }, 'ui:field': field, 'ui:title': 'A' };\n`,
      );
      expect(entries).toEqual([`fixed ${MOVE_OUT} 3`, `flagged ${OWN_LABEL} 3`]);
    });

    it('keeps the options after the moved key, on their own lines, and writes in the file’s quote style', () => {
      const { output } = fix(
        `import Form from "@rjsf/core";\nconst uiSchema = {\n  "ui:options": {\n    fieldReplacesAnyOrOneOf: true,\n    label: false,\n  },\n};\n`,
      );
      expect(output).toBe(
        `import Form from "@rjsf/core";\nconst uiSchema = {\n  "ui:options": {\n    label: false,\n  },\n  "ui:fieldReplacesAnyOrOneOf": true,\n};\n`,
      );
    });

    it('moves them in a nested uiSchema and a JSX attribute', () => {
      const { output } = fix(
        `import Form from '@rjsf/core';\n<Form uiSchema={{ name: { 'ui:options': { field: 'F' } } }} />;\n`,
      );
      expect(output).toBe(`import Form from '@rjsf/core';\n<Form uiSchema={{ name: { 'ui:field': 'F' } }} />;\n`);
    });

    it('keeps an emptied ui:options after a spread, which may hold a ui:options it overrides', () => {
      const { output, entries } = fix(
        `${UTILS}const uiSchema = {\n  ...base,\n  'ui:options': { field: 'F', fieldReplacesAnyOrOneOf: true },\n};\n`,
      );
      expect(output).toBe(
        `${UTILS}const uiSchema = {\n  ...base,\n  'ui:options': {},\n  'ui:field': 'F',\n  'ui:fieldReplacesAnyOrOneOf': true,\n};\n`,
      );
      expect(entries).toEqual([`fixed ${MOVE_OUT} 4`, `flagged ${OWN_LABEL} 4`]);
    });

    it.each([
      ['a ui: key it would move to is set', `{ 'ui:field': 'A', 'ui:options': { field: 'B' } }`],
      ['a spread may hold one too', `{ 'ui:options': { ...base, field: 'B' } }`],
      ['a computed key may be one too', `{ 'ui:options': { [key]: 'A', field: 'B' } }`],
      ['a spread after it may replace ui:options', `{ 'ui:options': { label: false, field: 'B' }, ...base }`],
      ['the key is a method', `{ 'ui:options': { field() {} } }`],
      ['ui:options is set twice', `{ 'ui:options': { field: 'B' }, 'ui:options': { label: false } }`],
      ['a key it moves is set twice in it', `{ 'ui:options': { label: false, field: 'A', field: 'B' } }`],
    ])('flags them where %s', (_, object) => {
      const source = `${UTILS}const uiSchema = ${object};\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${MOVE_OUT} 2`]);
    });

    it('flags definitions and globalOptions, which belong on the root uiSchema', () => {
      const source = `${UTILS}const uiSchema = {\n  'ui:options': { definitions: {}, globalOptions: {} },\n};\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${MOVE_OUT} 3`, `flagged ${MOVE_OUT} 3`]);
    });

    it('moves them out of a ui:options written with as or satisfies', () => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:options': { field: 'F' } as const };\n`).output).toBe(
        `${UTILS}const uiSchema = { 'ui:field': 'F' };\n`,
      );
      expect(fix(`${UTILS}const uiSchema = { 'ui:options': { field: 'F' } as const satisfies X };\n`).output).toBe(
        `${UTILS}const uiSchema = { 'ui:field': 'F' };\n`,
      );
    });

    it('keeps a block comment before the comma of the option it keeps before a moved one', () => {
      expect(
        fix(`${UTILS}const uiSchema = {\n  'ui:options': {\n    label: false /* ours */,\n    field: 'F',\n  },\n};\n`)
          .output,
      ).toBe(
        `${UTILS}const uiSchema = {\n  'ui:options': {\n    label: false /* ours */,\n  },\n  'ui:field': 'F',\n};\n`,
      );
    });

    it.each([['0'], ["''"]])('reads a %s key as a key, not as a spread or computed one', (key) => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:options': { ${key}: 'a', field: 'F' } };\n`).output).toBe(
        `${UTILS}const uiSchema = { 'ui:options': { ${key}: 'a' }, 'ui:field': 'F' };\n`,
      );
    });

    it('flags a moved value holding a uiSchema of its own, and rewrites that one', () => {
      const { output, entries } = fix(
        `${UTILS}const uiSchema = {\n  'ui:options': { field: () => <F uiSchema={{ 'ui:options': { field: 'G' } }} /> },\n};\n`,
      );
      expect(output).toBe(
        `${UTILS}const uiSchema = {\n  'ui:options': { field: () => <F uiSchema={{ 'ui:field': 'G' }} /> },\n};\n`,
      );
      expect(entries).toEqual([`flagged ${MOVE_OUT} 3`, `fixed ${MOVE_OUT} 3`, `flagged ${OWN_LABEL} 3`]);
    });

    it('moves a first option out from under a comment on the brace’s line', () => {
      expect(
        fix(`${UTILS}const uiSchema = {\n  'ui:options': { // ours\n    field: 'F',\n    label: false,\n  },\n};\n`)
          .output,
      ).toBe(
        `${UTILS}const uiSchema = {\n  'ui:options': { // ours\n    label: false,\n  },\n  'ui:field': 'F',\n};\n`,
      );
    });

    it('keeps a comment on the line of an option it keeps, and flags one the rewrite would drop', () => {
      expect(
        fix(`${UTILS}const uiSchema = {\n  'ui:options': {\n    label: false, // no label\n    field: 'F',\n  },\n};\n`)
          .output,
      ).toBe(
        `${UTILS}const uiSchema = {\n  'ui:options': {\n    label: false, // no label\n  },\n  'ui:field': 'F',\n};\n`,
      );
      const source = `${UTILS}const uiSchema = {\n  'ui:options': {\n    // ours\n    field: 'F',\n  },\n};\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${MOVE_OUT} 3`]);
      for (const kept of [
        `${UTILS}const uiSchema = { 'ui:options': /* ours */ { field: 'F' } };\n`,
        `${UTILS}const uiSchema = { 'ui:options': { field: /* ours */ 'F' } };\n`,
        `${UTILS}const uiSchema = { 'ui:options': { field: 'F' } /* ours */ as const };\n`,
        `${UTILS}const uiSchema = { 'ui:options': { label: false, field: /* ours */ 'F' } };\n`,
        `${UTILS}const uiSchema = {\n  'ui:options': {\n    label: false,\n    field: 'F', // ours\n  },\n};\n`,
        `${UTILS}const uiSchema = {\n  'ui:options': {\n    label: false,\n    // ours\n    field: 'F',\n  },\n};\n`,
      ]) {
        expect(fix(kept).output).toBe(kept);
      }
    });

    it('flags a getUiOptions() result spread into ui:options', () => {
      const source = `import { getUiOptions } from '@rjsf/utils';\nconst a = { 'ui:options': { ...getUiOptions(uiSchema), label: false } };\n`;
      expect(fix(source).entries).toEqual(['flagged typed-ui-options-rejects-field-keys 2']);
    });

    it('flags a getUiOptions() result handed to ui:options, and leaves other values alone', () => {
      const source = `import { getUiOptions } from '@rjsf/utils';\nconst a = { 'ui:options': getUiOptions(uiSchema) };\nconst b = { 'ui:options': options };\n`;
      expect(fix(source).entries).toEqual(['flagged typed-ui-options-rejects-field-keys 2']);
    });

    it('flags each ignored key in a layout grid cell, whose other properties are its field’s ui:options', () => {
      const source = `${UTILS}const uiSchema = {\n  'ui:layoutGrid': {\n    'ui:row': [\n      { 'ui:col': { children: [{ name: 'a', field: 'F', fieldReplacesAnyOrOneOf: true }] } },\n      { 'ui:col': [{ name: 'b', definitions: {} }] },\n    ],\n  },\n};\n`;
      expect(fix(source).entries).toEqual([`flagged ${MOVE_OUT} 5`, `flagged ${MOVE_OUT} 5`, `flagged ${MOVE_OUT} 6`]);
    });

    it('flags ui:options in a grid cell or element, which pass it on unread', () => {
      const source = `${UTILS}const uiSchema = {\n  'ui:row': {\n    'ui:options': { field: 'F' },\n    children: [{ name: 'a', 'ui:options': { field: 'G' } }],\n  },\n};\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${MOVE_OUT} 4`, `flagged ${MOVE_OUT} 5`]);
    });

    it.each([['as const'], ['satisfies object']])(
      'flags a grid cell written with its own %s like a plain one',
      (wrapper) => {
        const source = `${UTILS}const uiSchema = {\n  'ui:row': [{ name: 'a', 'ui:options': { field: 'F' } } ${wrapper}],\n  'ui:col': [{ name: 'b', field: 'G' } ${wrapper}],\n};\n`;
        expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 3`, `flagged ${MOVE_OUT} 4`] });
      },
    );

    it('flags a key set on a grid cell built in a variable, but not on a like object no grid holds', () => {
      const source = `${UTILS}const cell = { name: 'a', field: 'F' };\nconst column = { name: 'b', field: 'b' };\nconst uiSchema = { 'ui:row': [cell] };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 2`] });
    });

    it('flags ui:options in an object with a string name, which is a grid cell built apart', () => {
      const source = `${UTILS}const cell = { name: 'a', 'ui:options': { field: 'F' } };\nconst uiSchema = { 'ui:row': [cell] };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 2`] });
    });

    it('flags ui:options in a grid cell built in a variable before the grid, whatever its name holds', () => {
      const source = `${UTILS}const cell = { name: NAME, 'ui:options': { field: 'F' } };\nconst uiSchema = { 'ui:row': [cell] };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 2`] });
    });

    it.each([
      ['in a map()', `names.map((name) => ({ name, 'ui:options': { field: 'F' } }))`],
      ['spread from a list', `[...cells]`],
    ])('reports ui:options in a grid cell %s, whose name may be a field’s, as possible', (_, row) => {
      const source = `${UTILS}const cells = [{ name: NAME, 'ui:options': { field: 'F' } }];\nconst uiSchema = { 'ui:row': ${row} };\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.length).toBeGreaterThan(0);
      expect(entries.every((entry) => entry.startsWith(`possible ${MOVE_OUT}`))).toBe(true);
    });

    it.each([
      ['a string', `'a'`],
      ['a template literal', '`a`'],
    ])('flags ui:options in a cell built apart, whose name is %s', (_, name) => {
      const source = `${UTILS}export const cell = { name: ${name}, 'ui:options': { field: 'F' } };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 2`] });
    });

    it('reports ui:options beside a name entry built by a call or an import as possible', () => {
      const source = `${UTILS}import { nameUi } from './nameUi';\nconst a = { name: makeNameUi(), 'ui:options': { field: 'F' } };\nconst b = { name: nameUi, 'ui:options': { field: 'F' } };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`possible ${MOVE_OUT} 3`, `possible ${MOVE_OUT} 4`] });
    });

    it('moves them beside a name entry built in a variable, which is a uiSchema', () => {
      expect(
        fix(
          `${UTILS}const nameUi = { 'ui:title': 'A' };\nconst uiSchema = { name: nameUi, 'ui:options': { field: 'F' } };\n`,
        ).output,
      ).toBe(`${UTILS}const nameUi = { 'ui:title': 'A' };\nconst uiSchema = { name: nameUi, 'ui:field': 'F' };\n`);
    });

    it('flags ui:options in a grid cell built in a variable whose name another function declares too', () => {
      const source = `${UTILS}function f() {\n  const cell = { name: NAME, 'ui:options': { field: 'F' } };\n  return { 'ui:row': [cell] };\n}\nfunction g() {\n  const cell = 1;\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 3`] });
    });

    it('flags a key on a grid cell in a list built in a variable', () => {
      const source = `${UTILS}const row = [{ name: 'a', field: 'F' }];\nconst uiSchema = { 'ui:row': row };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 2`] });
    });

    it('flags a key on a grid cell placed twice once', () => {
      const source = `${UTILS}const cell = { name: 'a', field: 'F' };\nconst uiSchema = { 'ui:row': [cell], 'ui:col': [cell] };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${MOVE_OUT} 2`] });
    });

    it('flags ui:options in a nested grid’s cell, which doesn’t read it either', () => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [{ 'ui:col': ['a'], 'ui:options': { field: 'F' } }] };\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${MOVE_OUT} 2`]);
    });

    it('reports a key in a render cell as possible, since it reaches the component where the name isn’t a field', () => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [{ 'ui:col': [{ name: 'a', render: 'X', field: 'f' }] }] };\n`;
      expect(fix(source).entries).toEqual([`possible ${MOVE_OUT} 2`]);
    });

    it('leaves a cell with no name, which renders no field', () => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [{ render: 'X', field: 'f' }, { ...cell, field: 'g' }] };\n`;
      expect(fix(source).entries).toEqual([`flagged ${MOVE_OUT} 2`]);
    });

    it('flags ui:options beside a grid key, which the grid doesn’t read', () => {
      const source = `${UTILS}const uiSchema = { 'ui:layoutGrid': { 'ui:row': ['a'], 'ui:options': { field: 'F' } } };\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${MOVE_OUT} 2`]);
    });

    it('flags a cell under ui:condition or in children written with as const, but not the condition’s own field or a nested grid', () => {
      const source = `${UTILS}const uiSchema = {\n  'ui:row': [\n    { 'ui:condition': { field: 'x', operator: 'all', value: 1, children: [{ name: 'a', field: 'F' }] } },\n    { 'ui:col': { children: [{ name: 'b', field: 'F' }] as const } },\n    { 'ui:col': ['c'], field: 'F' },\n  ],\n};\n`;
      expect(fix(source).entries).toEqual([`flagged ${MOVE_OUT} 4`, `flagged ${MOVE_OUT} 5`]);
    });

    it('flags a cell written with as const, and its ui:options, rather than moving the field out', () => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [{ name: 'a', field: 'F', 'ui:options': { field: 'G' } } as const] };\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${MOVE_OUT} 2`, `flagged ${MOVE_OUT} 2`]);
    });

    it('leaves a file that imports nothing from @rjsf, and a destructure', () => {
      expect(fix(`const uiSchema = { 'ui:options': { field: 'F' } };\n`).entries).toEqual([]);
      expect(fix(`${UTILS}const { 'ui:options': { field } } = uiSchema;\n`).entries).toEqual([]);
    });
  });

  describe('gutter in a Mantine layout grid', () => {
    it('renames it gap in ui:row and ui:col, keeping a quoted key quoted', () => {
      const { output, entries } = fix(
        `${UTILS}const uiSchema = {\n  'ui:row': { gutter: 'md', children: [{ 'ui:col': { 'gutter': 'xs', children: ['a'] } }] },\n};\n`,
        'mantine',
      );
      expect(output).toBe(
        `${UTILS}const uiSchema = {\n  'ui:row': { gap: 'md', children: [{ 'ui:col': { 'gap': 'xs', children: ['a'] } }] },\n};\n`,
      );
      expect(entries).toEqual([`fixed ${GUTTER} 3`, `fixed ${GUTTER} 3`]);
    });

    it('rewrites a shorthand gutter with its value', () => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:row': { gutter } };\n`, 'mantine').output).toBe(
        `${UTILS}const uiSchema = { 'ui:row': { gap: gutter } };\n`,
      );
    });

    it('flags it beside a gap or a spread, and where the theme isn’t known', () => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:row': { gap: 'md', gutter: 'xs' } };\n`, 'mantine').entries).toEqual([
        `flagged ${GUTTER} 2`,
      ]);
      expect(fix(`${UTILS}const uiSchema = { 'ui:row': { ...base, gutter: 'xs' } };\n`, 'mantine').entries).toEqual([
        `flagged ${GUTTER} 2`,
      ]);
      expect(fix(`${UTILS}const uiSchema = { 'ui:row': { [key]: 'md', gutter: 'xs' } };\n`, 'mantine').entries).toEqual(
        [`flagged ${GUTTER} 2`],
      );
      expect(
        fix(`${UTILS}const uiSchema = { 'ui:row': { gutter: 'md', gutter: 'xs' } };\n`, 'mantine').entries,
      ).toEqual([`flagged ${GUTTER} 2`]);
      expect(fix(`${UTILS}const uiSchema = { 'ui:row': { gutter: 'xs' } };\n`, null).entries).toEqual([
        `flagged ${GUTTER} 2`,
      ]);
    });

    it('leaves it under another theme, such as antd, whose row takes a gutter', () => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:row': { gutter: 8 } };\n`, 'antd').entries).toEqual([]);
    });
  });

  describe('Bootstrap 3 classes in a core layout grid', () => {
    it('rewrites a column’s col-xs-N as span and drops the row class, as the guide shows', () => {
      const { output, entries } = fix(
        `${UTILS}const uiSchema = {\n  'ui:row': {\n    className: 'row',\n    children: [\n      { 'ui:col': { className: 'col-xs-4', children: ['first'] } },\n    ],\n  },\n};\n`,
      );
      expect(output).toBe(
        `${UTILS}const uiSchema = {\n  'ui:row': {\n    children: [\n      { 'ui:col': { span: 4, children: ['first'] } },\n    ],\n  },\n};\n`,
      );
      expect(entries).toEqual([`fixed ${SPAN} 4`, `fixed ${SPAN} 6`]);
    });

    it('rewrites col-xs-N as span in ui:columns, whose properties reach each column', () => {
      expect(
        fix(`${UTILS}const uiSchema = { 'ui:columns': { className: 'col-xs-6', children: ['a', 'b'] } };\n`).output,
      ).toBe(`${UTILS}const uiSchema = { 'ui:columns': { span: 6, children: ['a', 'b'] } };\n`);
    });

    it('rewrites a column built in a variable once, wherever it is placed, and flags its ui:options', () => {
      const { output, entries } = fix(
        `${UTILS}const column = { className: 'col-xs-4', 'ui:options': { field: 'F' }, children: ['a'] };\nconst uiSchema = { 'ui:row': [{ 'ui:col': column }, { 'ui:col': column }] };\n`,
      );
      expect(output).toBe(
        `${UTILS}const column = { span: 4, 'ui:options': { field: 'F' }, children: ['a'] };\nconst uiSchema = { 'ui:row': [{ 'ui:col': column }, { 'ui:col': column }] };\n`,
      );
      expect(entries).toEqual([`fixed ${SPAN} 2`, `flagged ${MOVE_OUT} 2`]);
    });

    it.each([
      ['spread into props', `const col = { className: 'col-xs-4' };\nconst el = <div {...col} />;`],
      ['reassigned', `let col = { className: 'col-xs-4' };\ncol = other;`],
      ['exported', `export const col = { className: 'col-xs-4' };`],
    ])('flags a column built in a variable %s, which the rewrite would reach too', (_, declared) => {
      const source = `${UTILS}${declared}\nconst uiSchema = { 'ui:col': col };\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${SPAN} 2`]);
    });

    it.each([
      ['an object method', 'const o = { col() {} };'],
      ['a class member', 'class C { col = 1; }'],
      ['an interface member', 'interface P { col: number }'],
      ['a member access', 'const n = a.col ?? b?.col;'],
    ])('rewrites a column built in a variable whose name is %s’s too', (_, other) => {
      expect(
        fix(`${UTILS}const col = { className: 'col-xs-4' };\nconst uiSchema = { 'ui:col': col };\n${other}\n`),
      ).toEqual({
        output: `${UTILS}const col = { span: 4 };\nconst uiSchema = { 'ui:col': col };\n${other}\n`,
        entries: [`fixed ${SPAN} 2`],
      });
    });

    it('flags a Mantine gutter in a variable used outside the grid too', () => {
      const source = `${UTILS}const row = { gutter: 'md' };\nconst uiSchema = { 'ui:row': row };\nconsole.log(row);\n`;
      expect(fix(source, 'mantine')).toEqual({ output: source, entries: [`flagged ${GUTTER} 2`] });
    });

    it('rewrites a column and a row class written in backticks with no placeholders', () => {
      expect(
        fix(
          `${UTILS}const uiSchema = { 'ui:row': { className: \`row\`, children: [{ 'ui:col': { className: \`col-xs-4\` } }] } };\n`,
        ).output,
      ).toBe(`${UTILS}const uiSchema = { 'ui:row': { children: [{ 'ui:col': { span: 4 } }] } };\n`);
    });

    it('leaves a column class with a placeholder as a lead', () => {
      const source = `${UTILS}const uiSchema = { 'ui:col': { className: \`col-xs-\${n}\` } };\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`possible ${SPAN} 2`] });
    });

    it('rewrites a column class written with as const', () => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:col': { className: 'col-xs-4' as const } };\n`).output).toBe(
        `${UTILS}const uiSchema = { 'ui:col': { span: 4 as const } };\n`,
      );
    });

    it.each([['as string'], ['satisfies string']])('drops a %s a number wouldn’t pass', (assertion) => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:col': { className: 'col-xs-4' ${assertion} } };\n`).output).toBe(
        `${UTILS}const uiSchema = { 'ui:col': { span: 4 } };\n`,
      );
    });

    it('keeps a comment between a column’s className and its value', () => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:col': { className: /* w */ 'col-xs-4' } };\n`).output).toBe(
        `${UTILS}const uiSchema = { 'ui:col': { span: /* w */ 4 } };\n`,
      );
    });

    it('drops a row class that is the last property', () => {
      expect(fix(`${UTILS}const uiSchema = { 'ui:row': { children: ['a'], className: 'row' } };\n`).output).toBe(
        `${UTILS}const uiSchema = { 'ui:row': { children: ['a'] } };\n`,
      );
    });

    it('drops a row class that is the only property, leaving empty braces', () => {
      expect(fix(`${UTILS}const uiSchema = {\n  'ui:row': {\n    className: 'row',\n  },\n};\n`).output).toBe(
        `${UTILS}const uiSchema = {\n  'ui:row': {},\n};\n`,
      );
      expect(
        fix(`${UTILS}const uiSchema = {\n  'ui:row': { // the row\n    className: 'row',\n  },\n};\n`).output,
      ).toBe(`${UTILS}const uiSchema = {\n  'ui:row': { // the row\n  },\n};\n`);
    });

    it.each([
      ['several classes', `'ui:col': { className: 'col-xs-4 wide' }`],
      ['another breakpoint', `'ui:col': { className: 'col-md-4' }`],
      ['a width over 12', `'ui:col': { className: 'col-xs-13' }`],
      ['a span beside it', `'ui:col': { span: 4, className: 'col-xs-4' }`],
      ['a span beside it in ui:columns', `'ui:columns': { span: 4, className: 'col-xs-4' }`],
      ['a spread beside it', `'ui:col': { className: 'col-xs-4', ...cell }`],
      ['a computed key beside it', `'ui:col': { className: 'col-xs-4', [key]: 6 }`],
      ['a row beside a spread', `'ui:row': { ...row, className: 'row' }`],
      ['a row with another class', `'ui:row': { className: 'row wide' }`],
      ['a width with a leading zero', `'ui:col': { className: 'col-xs-04' }`],
      ['a column class set twice', `'ui:col': { className: 'wide', className: 'col-xs-4' }`],
      ['a row with a comment beside it', `'ui:row': { className: 'row', /* the cells */ children: ['a'] }`],
      ['a column with a comment in its assertion', `'ui:col': { className: 'col-xs-4' /* w */ as string }`],
    ])('flags %s', (_, property) => {
      const source = `${UTILS}const uiSchema = { ${property} };\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([`flagged ${SPAN} 2`]);
    });

    it.each([['core'], [null]])(
      'reports a column class it can’t read as possible under %s, and leaves other classes alone',
      (theme) => {
        const source = `${UTILS}const a = { 'ui:col': { className: width } };\nconst b = { 'ui:col': { className: 'wide' } };\n`;
        expect(fix(source, theme).entries).toEqual([`possible ${SPAN} 2`]);
        expect(fix(source, 'bootstrap3').entries).toEqual([]);
      },
    );

    it('flags the classes where the theme isn’t known, and leaves them under bootstrap3', () => {
      const source = `${UTILS}const uiSchema = { 'ui:row': { className: 'row', children: [{ 'ui:col': { className: 'col-xs-4' } }] } };\n`;
      expect(fix(source, null).entries).toEqual([`flagged ${SPAN} 2`, `flagged ${SPAN} 2`]);
      expect(fix(source, 'bootstrap3').entries).toEqual([]);
    });
  });

  it('gives its line from its node, after form-props joined that line to the one above', () => {
    const source =
      "import Form from '@rjsf/core';\nconst a = <Form\n  liveValidate={false}\n  liveOmit={false} uiSchema={{ 'ui:options': { field: 'F' } }}\n/>;\n";
    const { entries } = transformSource(source, { file: 'App.tsx', theme: 'core' });
    expect(entries.map(({ transform, line }) => `${transform} ${line}`)).toEqual([
      'form-props 3',
      'form-props 4',
      'ui-schema 4',
      'ui-schema 4',
    ]);
  });

  describe('an items function’s item, which RJSF passes undefined', () => {
    it.each([
      ['an arrow function’s', 'items: (item: { label: string }) => ({})'],
      ['a function expression’s', 'items: function (item: Row) {\n    return {};\n  }'],
      ['a method’s', 'items(item: Row) {\n    return {};\n  }'],
      ['a destructured', 'items: ({ label }: Row) => ({})'],
      ['a cast function’s', 'items: ((item: Row) => ({})) as never'],
      ['a union’s without undefined', 'items: (item: Row | null) => ({})'],
      ['a looping alias’s', 'items: (item: Loop) => ({})'],
      ['an alias’s without undefined', 'items: (item: Plain) => ({})'],
      ['a generic alias’s given no undefined', 'items: (item: Same<Row | null>) => ({})'],
    ])('flags %s item annotated without undefined', (_, property) => {
      const source = `${UTILS}type Loop = Loop2;\ntype Loop2 = Loop;\ntype Plain = Row | null;\ntype Same<T> = T;\nconst uiSchema: UiSchema = {\n  ${property},\n};\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${ITEMS} 7`] });
    });

    it.each([
      ['unannotated', 'items: (item) => ({})'],
      ['annotated with undefined', 'items: (item: Row | undefined) => ({})'],
      ['optional', 'items: (item?: Row) => ({})'],
      ['given a default', 'items: (item: Row = { label: "" }) => ({})'],
      ['annotated unknown', 'items: (item: unknown) => ({})'],
      ['not a function’s', "items: { 'ui:widget': 'text' }"],
      ['annotated with a local alias holding undefined', 'items: (item: Maybe<Row>) => ({})'],
      ['annotated with a local alias of one holding undefined', 'items: (item: MaybeRow) => ({})'],
      ['annotated with a union holding an alias of undefined', 'items: (item: Row | Nil) => ({})'],
      ['optional after a this parameter', 'items: function (this: Ctx, item?: Row) {\n    return {};\n  }'],
      ['annotated with a parenthesized union holding undefined', 'items: (item: (Row | undefined)) => ({})'],
      ['annotated with a long chain of aliases to undefined', 'items: (item: A1) => ({})'],
      ['annotated with a generic alias given undefined', 'items: (item: Same<Row | undefined>) => ({})'],
    ])('leaves an item %s', (_, property) => {
      const source = `${UTILS}type Same<T> = T;\ntype Maybe<T> = T | undefined;\ntype MaybeRow = Maybe<Row>;\ntype Nil = undefined;\ntype A1 = A2;\ntype A2 = A3;\ntype A3 = A4;\ntype A4 = A5;\ntype A5 = Row | (undefined);\nconst uiSchema: UiSchema = {\n  ${property},\n};\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });
  });

  describe('flags', () => {
    it.each([
      ['ui:rootFieldId', `'ui:rootFieldId': 'x'`, 'core', 'flagged ui-root-field-id-removed'],
      ['an empty ui:title', `'ui:title': ''`, 'core', 'possible ui-label-false-and-empty-ui-title-change-what-shows'],
      [
        'an empty description in ui:options',
        `'ui:options': { description: '' }`,
        'core',
        'possible ui-label-false-and-empty-ui-title-change-what-shows',
      ],
      [
        'ui:label false under antd',
        `'ui:label': false`,
        'antd',
        'possible ui-label-false-and-empty-ui-title-change-what-shows',
      ],
      [
        'a ui:widget component',
        `'ui:widget': MyWidget`,
        'core',
        'possible unregistered-widget-component-takes-theme-default-label',
      ],
      ['realValue', `'ui:optionValueFormat': 'realValue'`, 'core', 'possible enum-option-dom-values-use-index-prefix'],
      [
        'realValue in ui:globalOptions',
        `'ui:globalOptions': { optionValueFormat: 'realValue' }`,
        'core',
        'possible enum-option-dom-values-use-index-prefix',
      ],
      [
        'markdown in a description',
        `'ui:enableMarkdownInDescription': true`,
        'core',
        'possible markdown-needs-markdown-template',
      ],
      [
        'markdown in ui:globalOptions',
        `'ui:globalOptions': { enableMarkdownInHelp: true }`,
        'core',
        'possible markdown-needs-markdown-template',
      ],
      [
        'an absolute ui:definitions key',
        `'ui:definitions': { 'https://example.com/root.json#/$defs/s': {} }`,
        'core',
        'possible ui-definitions-keyed-by-ref-as-written',
      ],
      [
        'a yearsRange before 100',
        `'ui:options': { yearsRange: [50, 2030] }`,
        'core',
        'possible alt-date-years-range-before-100-uses-default-years',
      ],
      [
        'a yearsRange before 100 held as strings',
        `'ui:options': { yearsRange: ['50', '2030'] }`,
        'core',
        'possible alt-date-years-range-before-100-uses-default-years',
      ],
      [
        'a relative yearsRange before 100',
        `'ui:yearsRange': [-5000, 0]`,
        'core',
        'possible alt-date-years-range-before-100-uses-default-years',
      ],
      [
        'a LayoutGridField with no layout',
        `'ui:field': 'LayoutGridField'`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a LayoutGridField with a layout that isn’t an object',
        `'ui:field': 'LayoutGridField', 'ui:layoutGrid': null`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a cell whose render is undefined',
        `'ui:row': [{ render: undefined }]`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a cell with an empty name',
        `'ui:row': [{ name: '' }]`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'an empty cell written with as const',
        `'ui:row': [{ name: '' } as const]`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a yearsRange before 100 with a year after its two',
        `'ui:options': { yearsRange: [50, 2030, 1] }`,
        'core',
        'possible alt-date-years-range-before-100-uses-default-years',
      ],
      [
        'an empty cell among children',
        `'ui:row': { children: ['a', {}] }`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a cell whose name is null',
        `'ui:row': [{ name: null }]`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a condition whose field is null',
        `'ui:condition': { field: null, operator: 'none', value: 'x', children: ['a'] }`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a bare cell naming no field',
        `'ui:row': ['']`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a cell whose name is undefined',
        `'ui:row': [{ name: undefined }]`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a LayoutGridField whose layout is undefined',
        `'ui:field': 'LayoutGridField', 'ui:layoutGrid': undefined`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'markdown set from a value it can’t read',
        `'ui:enableMarkdownInDescription': markdown`,
        'core',
        'possible markdown-needs-markdown-template',
      ],
      [
        'a condition with no field',
        `'ui:condition': { operator: 'none', value: 'x', children: ['a'] }`,
        'core',
        'flagged layout-grid-without-layout-or-field-renders-nothing',
      ],
      [
        'a per-field option in ui:globalOptions',
        `'ui:globalOptions': { readonly: true }`,
        'core',
        'flagged ui-global-options-hold-only-global-options',
      ],
      [
        'a collapsible array item option in ui:globalOptions',
        `'ui:globalOptions': { autoCollapse: true }`,
        'core',
        'flagged ui-global-options-hold-only-global-options',
      ],
      [
        'a theme’s option in ui:globalOptions',
        `'ui:globalOptions': { block: true }`,
        'antd',
        'flagged theme-global-options-use-theme-types',
      ],
      [
        'another theme’s option in ui:globalOptions',
        `'ui:globalOptions': { block: true }`,
        'mui',
        'possible ui-global-options-hold-only-global-options',
      ],
      [
        'another theme’s chakra option in ui:globalOptions',
        `'ui:globalOptions': { chakra: {} }`,
        'core',
        'possible ui-global-options-hold-only-global-options',
      ],
      [
        'a global ui:label false under antd',
        `'ui:globalOptions': { label: false }`,
        'antd',
        'possible ui-label-false-and-empty-ui-title-change-what-shows',
      ],
      ['an antd span', `'ui:col': { span: 12, children: ['a'] }`, 'antd', 'flagged antd-grid-span-counts-twelfths'],
      [
        'an antd span beside a width',
        `'ui:columns': { span: 6, style: { width: 100 }, children: ['a'] }`,
        'antd',
        'flagged antd-grid-column-own-width-drops-span',
      ],
      [
        'a chakra option',
        `'ui:options': { chakra: { width: '50%' } }`,
        'chakra-ui',
        'flagged chakra-ui-applies-chakra-option',
      ],
      [
        'multiple under daisyUI',
        `'ui:options': { multiple: true }`,
        'daisyui',
        'possible daisyui-file-widget-ignores-multiple-option',
      ],
      [
        'a numeric size under daisyUI',
        `'ui:options': { size: 5 }`,
        'daisyui',
        'possible daisyui-rating-toggle-options-need-their-types',
      ],
      [
        'a string colorGradient under daisyUI',
        `'ui:options': { colorGradient: 'true' }`,
        'daisyui',
        'possible daisyui-rating-toggle-options-need-their-types',
      ],
      [
        'a form-controlled key under Mantine',
        `'ui:options': { readOnly: true }`,
        'mantine',
        'flagged mantine-ignores-form-controlled-ui-options',
      ],
      [
        'a color format under Mantine',
        `'ui:format': 'rgba'`,
        'mantine',
        'possible mantine-color-widget-reads-color-format',
      ],
      [
        'a valueComponent under Mantine',
        `'ui:options': { valueComponent: Files }`,
        'mantine',
        'possible mantine-file-widget-passes-empty-files',
      ],
      [
        'a form-controlled prop under MUI',
        `'ui:options': { mui: { slotProps: { input: { onBlur } } } }`,
        'mui',
        'flagged mui-ignores-form-controlled-props-in-ui-options-mui',
      ],
      [
        'inputProps in the input slot under MUI',
        `'ui:options': { mui: { slotProps: { input: { inputProps: {} } } } }`,
        'mui',
        'flagged mui-ignores-form-controlled-props-in-ui-options-mui',
      ],
      [
        'a derived attribute in htmlInput under MUI',
        `'ui:options': { mui: { slotProps: { htmlInput: { step: 5 } } } }`,
        'mui',
        'possible mui-html-input-slot-props-override-derived-attributes',
      ],
      [
        'a form-controlled range prop under shadcn',
        `'ui:options': { props: { disabled: true } }`,
        'shadcn',
        'possible shadcn-range-ignores-form-controlled-props',
      ],
    ])('reports %s', (_, property, theme, expected) => {
      const source = `${UTILS}const uiSchema = { ${property} };\n`;
      const { output, entries } = fix(source, theme);
      expect(output).toBe(source);
      expect(entries).toEqual([`${expected} 2`]);
    });

    it.each([
      ['a string ui:title', `'ui:title': 'Name'`],
      ['ui:label false outside antd', `'ui:label': false`],
      ['a ui:widget name', `'ui:widget': 'textarea'`],
      ['markdown turned off', `'ui:enableMarkdownInDescription': false`],
      ['markdown left undefined', `'ui:enableMarkdownInDescription': undefined`],
      ['a ui:definitions key as written', `'ui:definitions': { '#/$defs/s': {} }`],
      ['a yearsRange from 100', `'ui:options': { yearsRange: [100, 2030] }`],
      ['a recent relative yearsRange', `'ui:yearsRange': [-100, 0]`],
      ['a yearsRange with a year utils doesn’t read as a number', `'ui:yearsRange': ['1e1', 2030]`],
      ['a LayoutGridField with a layout', `'ui:field': 'LayoutGridField', 'ui:layoutGrid': layout`],
      ['a LayoutGridField beside a spread', `...base, 'ui:field': 'LayoutGridField'`],
      ['cells that render', `'ui:row': ['a', { name: 'b' }, { render: Heading }, { ...cell }]`],
      [
        'a null cell, which a layout leaves empty on purpose, false and undefined ones core drops, and one it can’t read',
        `'ui:row': [null, false, undefined, cell]`,
      ],
      ['a condition with a field', `'ui:condition': { field: 'kind', operator: 'none', value: 'x', children: ['a'] }`],
      ['a global option RJSF reads', `'ui:globalOptions': { label: false }`],
      ['an antd span outside antd', `'ui:col': { span: 12, children: ['a'] }`],
      [
        'options for themes that aren’t this one',
        `'ui:options': { chakra: {}, size: 5, readOnly: true, mui: { value: 1 }, props: { name: 'n' } }`,
      ],
      ['a date format under Mantine', `'ui:format': 'DMY'`],
    ])('leaves %s alone under core', (_, property) => {
      const source = `${UTILS}const uiSchema = { ${property} };\n`;
      expect(fix(source).entries).toEqual([]);
    });

    it.each([
      [`readonly: true`, 'mantine', 'flagged ui-global-options-hold-only-global-options'],
      [`radius: 'xl'`, 'mantine', 'possible mantine-global-options-no-longer-reach-mantine-props'],
      [`radius: 'xl'`, null, 'possible ui-global-options-hold-only-global-options'],
    ])(
      'reports %s in ui:globalOptions under %s once, as RJSF reads it, as a Mantine prop or as a key of its own',
      (option, theme, entry) => {
        const source = `${UTILS}const uiSchema = { 'ui:globalOptions': { ${option} } };\n`;
        expect(fix(source, theme).entries).toEqual([`${entry} 2`]);
      },
    );

    it.each([['false'], ['0'], ["''"]])(
      'leaves a colorGradient of %s alone under daisyUI, which drew no gradient in v6 either',
      (value) => {
        const source = `${UTILS}const uiSchema = { 'ui:options': { colorGradient: ${value} } };\n`;
        expect(fix(source, 'daisyui').entries).toEqual([]);
      },
    );

    it('leaves a null size alone under daisyUI, which drew no size in v6 either', () => {
      const source = `${UTILS}const uiSchema = { 'ui:options': { size: null } };\n`;
      expect(fix(source, 'daisyui').entries).toEqual([]);
    });

    it('reads a LayoutGridField’s field and layout in ui:options as well', () => {
      const moved = `${UTILS}const uiSchema = { 'ui:options': { field: 'LayoutGridField' } };\n`;
      expect(fix(moved).entries).toContain('flagged layout-grid-without-layout-or-field-renders-nothing 2');
      for (const property of [
        `'ui:field': 'LayoutGridField', 'ui:options': { layoutGrid: { 'ui:row': ['a'] } }`,
        `'ui:options': { field: 'LayoutGridField', layoutGrid: { 'ui:row': ['a'] } }`,
        `'ui:field': 'LayoutGridField', 'ui:options': options`,
      ]) {
        const source = `${UTILS}const uiSchema = { ${property} };\n`;
        expect(fix(source).entries.filter((entry) => entry.includes('layout-grid'))).toEqual([]);
      }
    });

    it('follows a LayoutGridField’s layout held in a variable', () => {
      const source = `${UTILS}const layout = ['a'];\nconst uiSchema = { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': layout };\n`;
      expect(fix(source).entries).toEqual(['flagged layout-grid-without-layout-or-field-renders-nothing 3']);
    });

    it.each([
      [`'ui:options': { field: 'LayoutGridField' }, 'ui:field': 'Other'`, 0],
      [`'ui:field': 'LayoutGridField', 'ui:field': 'Other'`, 0],
      [`'ui:field': 'LayoutGridField', 'ui:options': { field: 'LayoutGridField' }`, 1],
      [`'ui:options': { field: 'LayoutGridField' }, 'ui:options': { label: false }`, 0],
    ])('reads only the field v7 renders, once: %s', (properties, count) => {
      const source = `${UTILS}const uiSchema = { ${properties} };\n`;
      const { entries } = transformSource(source, { file: 'uiSchema.tsx', only: ['ui-schema'], theme: 'core' });
      expect(entries.filter(({ slug }) => slug === 'layout-grid-without-layout-or-field-renders-nothing')).toHaveLength(
        count,
      );
    });

    it.each([
      [
        'a yearsRange before 100',
        'yearsRange: [50, 2030]',
        'core',
        'possible alt-date-years-range-before-100-uses-default-years',
      ],
      ['an empty title', "title: ''", 'core', 'possible ui-label-false-and-empty-ui-title-change-what-shows'],
      [
        'a form-controlled key under Mantine',
        'readOnly: true',
        'mantine',
        'flagged mantine-ignores-form-controlled-ui-options',
      ],
    ])('reports %s on a named grid cell, whose keys are its field’s ui:options', (_, option, theme, expected) => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [{ name: 'a', ${option} }] };\n`;
      expect(fix(source, theme).entries).toEqual([`${expected} 2`]);
    });

    it('reports a grid cell built in a variable once, wherever it is placed', () => {
      const source = `${UTILS}const cell = { name: 'a', title: '' };\nconst empty = { name: '' };\nconst uiSchema = { 'ui:row': [cell, empty], 'ui:col': [cell] };\n`;
      expect(fix(source).entries).toEqual([
        'possible ui-label-false-and-empty-ui-title-change-what-shows 2',
        'flagged layout-grid-without-layout-or-field-renders-nothing 3',
      ]);
    });

    it('flags an empty cell in a grid list built in a variable once, wherever the list is placed', () => {
      const source = `${UTILS}const list = ['', 'a'];\nconst uiSchema = { 'ui:row': list, 'ui:col': { children: list } };\n`;
      expect(fix(source).entries).toEqual(['flagged layout-grid-without-layout-or-field-renders-nothing 2']);
    });

    it('flags an antd span on a column built in a variable', () => {
      const source = `${UTILS}const col = { span: 12, children: ['a'] };\nconst uiSchema = { 'ui:col': col };\n`;
      expect(fix(source, 'antd').entries).toEqual(['flagged antd-grid-span-counts-twelfths 2']);
    });

    it('reports a form-controlled key under Mantine on a cell with render as possible, not flagged', () => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [{ name: 'a', render: Help, readOnly: true }] };\n`;
      expect(fix(source, 'mantine').entries).toEqual(['possible mantine-ignores-form-controlled-ui-options 2']);
    });

    it('reports the keys of a cell with render as possible, which reach a field only where its name is one', () => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [{ name: 'when', render: Help, yearsRange: [50, 2030], title: '' }] };\n`;
      expect(fix(source).entries).toEqual([
        'possible alt-date-years-range-before-100-uses-default-years 2',
        'possible ui-label-false-and-empty-ui-title-change-what-shows 2',
      ]);
    });

    it.each([
      [
        'an empty template title',
        "{ name: 'a', title: `` }",
        'possible ui-label-false-and-empty-ui-title-change-what-shows 2',
      ],
      [
        'a cell whose template name is empty',
        '{ name: `` }',
        'flagged layout-grid-without-layout-or-field-renders-nothing 2',
      ],
      [
        'a widget looked up in the form context',
        "{ name: 'a', widget: '$lookup=Stars' }",
        'possible unregistered-widget-component-takes-theme-default-label 2',
      ],
      [
        'a widget looked up in the form context by a template',
        `{ name: 'a', widget: \`$lookup=\${kind}\` }`,
        'possible unregistered-widget-component-takes-theme-default-label 2',
      ],
    ])('reports %s on a grid cell', (_, cell, expected) => {
      const source = `${UTILS}const uiSchema = { 'ui:row': [${cell}] };\n`;
      expect(fix(source).entries).toEqual([expected]);
    });

    it.each([
      ['undefined'],
      ['null'],
      ['`textarea`'],
      [`\`\${kind}Widget\``],
      ["wide ? 'textarea' : `text`"],
      ["'$lookup=Stars'"],
    ])('leaves a ui:widget of %s alone, which names no component', (widget) => {
      const source = `${UTILS}const uiSchema = { 'ui:widget': ${widget} };\n`;
      expect(fix(source).entries).toEqual([]);
    });

    it('leaves a theme’s global option alone in a JavaScript file, which has no type to change', () => {
      const source =
        "import Form from '@rjsf/mui';\nconst uiSchema = { 'ui:globalOptions': { mui: { size: 'small' } } };\n";
      const { entries } = transformSource(source, { file: 'App.jsx', only: ['ui-schema'], theme: 'mui' });
      expect(entries).toEqual([]);
    });

    it.each([
      ["'ui:options': { layoutGrid: { 'ui:row': ['a'] } }, 'ui:layoutGrid': null"],
      ["'ui:layoutGrid': { 'ui:row': ['a'] }, 'ui:options': { layoutGrid: null }"],
    ])('flags a LayoutGridField whose last layout, as getUiOptions() reads them, isn’t an object: %s', (layouts) => {
      const source = `${UTILS}const uiSchema = { 'ui:field': 'LayoutGridField', ${layouts} };\n`;
      expect(fix(source).entries).toEqual(['flagged layout-grid-without-layout-or-field-renders-nothing 2']);
    });

    it('leaves a theme’s global option alone in a file typed with its UiSchema, as the guide shows', () => {
      const source =
        "import type { UiSchema } from '@rjsf/mui';\nconst uiSchema: UiSchema = { 'ui:globalOptions': { mui: {} } };\n";
      expect(fix(source, 'mui').entries).toEqual([]);
    });

    it('leaves markdown alone in a file that imports the MarkdownTemplate, as the guide shows', () => {
      const source = `import MarkdownTemplate from '@rjsf/core/markdown';\nconst uiSchema = { 'ui:enableMarkdownInDescription': true };\n`;
      expect(fix(source).entries).toEqual([]);
    });

    it('flags a global chakra option for its styling and for the theme’s UiSchema type', () => {
      const source = `${UTILS}const uiSchema = { 'ui:globalOptions': { chakra: { width: '50%' } } };\n`;
      expect(fix(source, 'chakra-ui').entries).toEqual([
        'flagged theme-global-options-use-theme-types 2',
        'flagged chakra-ui-applies-chakra-option 2',
      ]);
    });

    it('reports a theme’s check as possible where the theme isn’t known', () => {
      const source = `${UTILS}const uiSchema = { 'ui:options': { readOnly: true } };\n`;
      expect(fix(source, null).entries).toEqual(['possible mantine-ignores-form-controlled-ui-options 2']);
    });

    it('reports a theme’s global option as possible where the theme isn’t known', () => {
      const source = `${UTILS}const uiSchema = { 'ui:globalOptions': { mui: {} } };\n`;
      expect(fix(source, null).entries).toEqual(['possible theme-global-options-use-theme-types 2']);
    });

    it('leaves a file that imports nothing from @rjsf alone', () => {
      expect(fix(`const uiSchema = { 'ui:rootFieldId': 'x' };\n`).entries).toEqual([]);
    });
  });
});
