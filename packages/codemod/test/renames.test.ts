import { transformSource } from '../src/v7/index.ts';

/** Runs renames on a file, and checks that a second run changes nothing and fixes nothing */
function fix(source: string, file = 'App.tsx') {
  const result = transformSource(source, { file, only: ['renames'] });
  const again = transformSource(result.output, { file, only: ['renames'] });
  expect(again.output).toBe(result.output);
  expect(again.entries.filter(({ status }) => status === 'fixed')).toEqual([]);
  return { output: result.output, entries: result.entries.map(({ slug, status }) => `${status} ${slug}`) };
}

const lines = (...text: string[]) => `${text.join('\n')}\n`;

describe('renames', () => {
  describe('a renamed @rjsf/utils export', () => {
    it('renames its references, as a type and in a shorthand property, but not a local of the same name', () => {
      const { output, entries } = fix(
        lines(
          "import { schemaParser, type Experimental_ArrayMinItems } from '@rjsf/utils';",
          'const map = schemaParser(root);',
          'const parsers = { schemaParser };',
          'let min: Experimental_ArrayMinItems;',
          'function f(schemaParser: unknown) {',
          '  return schemaParser;',
          '}',
        ),
      );
      expect(output).toBe(
        lines(
          "import { getValidationSchemas, type ArrayMinItems } from '@rjsf/utils';",
          'const map = getValidationSchemas(root);',
          'const parsers = { schemaParser: getValidationSchemas };',
          'let min: ArrayMinItems;',
          'function f(schemaParser: unknown) {',
          '  return schemaParser;',
          '}',
        ),
      );
      expect(entries).toEqual([
        'fixed precompiled-validator-code-must-be-regenerated',
        'fixed experimental-prefix-dropped',
      ]);
    });

    it('keeps an alias, so its references stay as they are', () => {
      const source = lines("import { hashForSchema as hash } from '@rjsf/utils';", 'hash(schema);');
      expect(fix(source).output).toBe(lines("import { hashObject as hash } from '@rjsf/utils';", 'hash(schema);'));
    });

    it('drops the type arguments its replacement doesn’t take, alias or not, called, instantiated or in typeof', () => {
      const { output } = fix(
        lines(
          "import { hashForSchema, schemaParser as parse, type RJSFSchema, TranslatableString } from '@rjsf/utils';",
          'const h = hashForSchema<RJSFSchema>(schema);',
          'const m = parse<any, RJSFSchema, any>(root);',
          'const n = parse<any>(root);',
          'const p = parse<any, RJSFSchema, any>;',
          'const t = parse<any, TranslatableString.Foo>(root);',
          'type P = typeof parse<any, RJSFSchema, any>;',
          'type H = typeof hashForSchema<RJSFSchema>;',
        ),
      );
      expect(output).toBe(
        lines(
          "import { hashObject, getValidationSchemas as parse, type RJSFSchema, TranslatableString } from '@rjsf/utils';",
          'const h = hashObject(schema);',
          'const m = parse<RJSFSchema>(root);',
          'const n = parse(root);',
          'const p = parse<RJSFSchema>;',
          'const t = parse<typeof TranslatableString.Foo>(root);',
          'type P = typeof parse<RJSFSchema>;',
          'type H = typeof hashObject;',
        ),
      );
    });

    it('leaves no trailing comma where the dropped type arguments are one per line', () => {
      const { output } = fix(
        lines(
          "import { schemaParser } from '@rjsf/utils';",
          'const m = schemaParser<',
          '  any,',
          '  RJSFSchema,',
          '  any',
          '>(root);',
        ),
      );
      expect(output).toBe(
        lines(
          "import { getValidationSchemas } from '@rjsf/utils';",
          'const m = getValidationSchemas<',
          '  RJSFSchema',
          '>(root);',
        ),
      );
    });

    it('keeps a comment on the kept type argument’s line', () => {
      const { output } = fix(
        lines(
          "import { schemaParser } from '@rjsf/utils';",
          'const m = schemaParser<',
          '  any,',
          '  RJSFSchema, // the schema type',
          '  any,',
          '>(root);',
        ),
      );
      expect(output).toBe(
        lines(
          "import { getValidationSchemas } from '@rjsf/utils';",
          'const m = getValidationSchemas<',
          '  RJSFSchema // the schema type',
          '>(root);',
        ),
      );
    });

    it('flags it where a scope it is read in declares the new name', () => {
      const source = lines(
        "import { hashForSchema } from '@rjsf/utils';",
        'function f(hashObject: unknown) {',
        '  return hashForSchema(schema);',
        '}',
      );
      expect(fix(source)).toEqual({ output: source, entries: ['flagged utils-exports-only-what-rjsf-packages-use'] });
    });

    it('flags a re-export, whose name the file exports', () => {
      const source = lines("export { hashForSchema, ENUM_KEY, isObject } from '@rjsf/utils';");
      expect(fix(source)).toEqual({
        output: source,
        entries: [
          'flagged utils-exports-only-what-rjsf-packages-use',
          'flagged utils-exports-only-what-rjsf-packages-use',
        ],
      });
    });

    it('leaves a re-export from another module of an imported name alone', () => {
      const { output } = fix(
        lines(
          "import { schemaParser } from '@rjsf/utils';",
          "export { schemaParser } from './other';",
          'schemaParser(root);',
        ),
      );
      expect(output).toBe(
        lines(
          "import { getValidationSchemas } from '@rjsf/utils';",
          "export { schemaParser } from './other';",
          'getValidationSchemas(root);',
        ),
      );
    });

    it('flags one read through a namespace import', () => {
      const source = lines(
        "import * as utils from '@rjsf/utils';",
        "import * as core from '@rjsf/core';",
        'f(utils.hashForSchema, utils.ENUM_KEY, utils.isObject, core.getDefaultRegistry());',
      );
      expect(fix(source)).toEqual({
        output: source,
        entries: [
          'flagged get-default-registry-removed',
          'flagged utils-exports-only-what-rjsf-packages-use',
          'flagged utils-exports-only-what-rjsf-packages-use',
        ],
      });
    });

    it('flags one named as a type through a namespace import', () => {
      const source = lines(
        "import * as utils from '@rjsf/utils';",
        'let m: utils.Experimental_ArrayMinItems;',
        'let t: utils.RJSFSchema;',
      );
      expect(fix(source)).toEqual({ output: source, entries: ['flagged experimental-prefix-dropped'] });
    });

    it('leaves a method signature or enum member of the same name alone', () => {
      const { output } = fix(
        lines(
          "import { schemaParser } from '@rjsf/utils';",
          'interface P { schemaParser(): void }',
          'enum E { schemaParser = 1 }',
          'schemaParser(x);',
        ),
      );
      expect(output).toBe(
        lines(
          "import { getValidationSchemas } from '@rjsf/utils';",
          'interface P { schemaParser(): void }',
          'enum E { schemaParser = 1 }',
          'getValidationSchemas(x);',
        ),
      );
    });

    it('flags one whose new name the file already uses', () => {
      const source = lines("import { hashForSchema } from '@rjsf/utils';", 'const hashObject = 1;');
      expect(fix(source)).toEqual({ output: source, entries: ['flagged utils-exports-only-what-rjsf-packages-use'] });
    });

    it.each([
      ['an enum', 'enum ArrayMinItems { A }'],
      ['a namespace', 'namespace ArrayMinItems { export const x = 1; }'],
      ['a type parameter', 'function f<ArrayMinItems>(a: Experimental_ArrayMinItems) {}'],
    ])('flags one whose new name %s declares', (_, declaration) => {
      const source = lines("import { type Experimental_ArrayMinItems } from '@rjsf/utils';", declaration);
      expect(fix(source)).toEqual({ output: source, entries: ['flagged experimental-prefix-dropped'] });
    });
  });

  describe('a @rjsf/utils function called differently', () => {
    it('rewrites getWidget() and withIdRefPrefix() calls', () => {
      const { output } = fix(
        lines(
          "import { getWidget, withIdRefPrefix } from '@rjsf/utils';",
          'const Widget = getWidget(schema, "select", widgets);',
          'const prefixed = withIdRefPrefix(schema);',
        ),
      );
      expect(output).toBe(
        lines(
          "import { resolveWidget, withRootIdRefPrefix } from '@rjsf/utils';",
          'const Widget = resolveWidget(schema, "select", widgets).Widget;',
          'const prefixed = withRootIdRefPrefix(schema, {});',
        ),
      );
    });

    it('casts the root withRootIdRefPrefix() takes to the type argument a withIdRefPrefix() call passes', () => {
      expect(
        fix(
          lines(
            "import { withIdRefPrefix } from '@rjsf/utils';",
            'function f<S>(s: S) { return withIdRefPrefix<S>(s); }',
          ),
        ).output,
      ).toBe(
        lines(
          "import { withRootIdRefPrefix } from '@rjsf/utils';",
          'function f<S>(s: S) { return withRootIdRefPrefix<S>(s, {} as S); }',
        ),
      );
    });

    it('keeps type arguments, and a rewrite inside an argument', () => {
      const { output } = fix(
        lines(
          "import { getWidget } from '@rjsf/utils';",
          "import { getDefaultRegistry } from '@rjsf/core';",
          'const Widget = getWidget<T>(schema, "select", getDefaultRegistry().widgets);',
        ),
      );
      expect(output).toBe(
        lines(
          "import { resolveWidget } from '@rjsf/utils';",
          "import { generateTheme } from '@rjsf/core';",
          'const Widget = resolveWidget<T>(schema, "select", generateTheme().widgets).Widget;',
        ),
      );
    });

    it('flags one read other than by a call', () => {
      const source = lines("import { getWidget } from '@rjsf/utils';", 'const pick = getWidget;');
      expect(fix(source)).toEqual({ output: source, entries: ['flagged utils-exports-only-what-rjsf-packages-use'] });
    });

    it('flags one called where a local declares the new name', () => {
      const source = lines(
        "import { getWidget } from '@rjsf/utils';",
        'function f(resolveWidget: unknown) {',
        '  return getWidget(schema);',
        '}',
      );
      expect(fix(source)).toEqual({ output: source, entries: ['flagged utils-exports-only-what-rjsf-packages-use'] });
    });
  });

  describe('a removed @rjsf/utils constant or type', () => {
    it('declares the constants after the imports', () => {
      const { output, entries } = fix(
        lines(
          "import { ENUM_KEY, getUiOptions, DISCRIMINATOR_PATH } from '@rjsf/utils';",
          "import React from 'react';",
          '',
          'getUiOptions(ENUM_KEY, DISCRIMINATOR_PATH);',
        ),
      );
      expect(output).toBe(
        lines(
          "import { getUiOptions } from '@rjsf/utils';",
          "import React from 'react';",
          '',
          "const ENUM_KEY = 'enum';",
          "const DISCRIMINATOR_PATH = ['discriminator', 'propertyName'];",
          '',
          'getUiOptions(ENUM_KEY, DISCRIMINATOR_PATH);',
        ),
      );
      expect(entries).toEqual([
        'fixed utils-exports-only-what-rjsf-packages-use',
        'fixed utils-exports-only-what-rjsf-packages-use',
      ]);
    });

    it('declares them before code between two imports, which could read them, and its comment', () => {
      expect(
        fix(
          lines(
            "import { ENUM_KEY } from '@rjsf/utils';",
            '// the key',
            'export const k = ENUM_KEY;',
            "import x from 'x';",
            'x(k);',
          ),
        ).output,
      ).toBe(
        lines(
          "const ENUM_KEY = 'enum';",
          '',
          '// the key',
          'export const k = ENUM_KEY;',
          "import x from 'x';",
          'x(k);',
        ),
      );
    });

    it.each([
      [
        'the emptied import',
        "import { ENUM_KEY } from '@rjsf/utils'; // the key",
        ["const ENUM_KEY = 'enum';", '', 'export const k = ENUM_KEY;'],
      ],
      [
        'a kept import',
        "import { ENUM_KEY } from '@rjsf/utils';\nimport y from 'y'; // y",
        ["import y from 'y'; // y", "const ENUM_KEY = 'enum';", '', 'export const k = ENUM_KEY;'],
      ],
    ])('declares them before code between two imports, not before a comment ending %s', (_, imports, expected) => {
      expect(fix(lines(imports, 'export const k = ENUM_KEY;', "import x from 'x';")).output).toBe(
        lines(...expected, "import x from 'x';"),
      );
    });

    it('declares them after a comment ending the last import’s line, which stays on it', () => {
      expect(
        fix(
          lines("import { ENUM_KEY } from '@rjsf/utils';", "import x from 'x'; // eslint-disable-line", 'f(ENUM_KEY);'),
        ).output,
      ).toBe(lines("import x from 'x'; // eslint-disable-line", '', "const ENUM_KEY = 'enum';", 'f(ENUM_KEY);'));
    });

    it('declares them after the header comment of code before every import', () => {
      expect(
        fix(lines('/** @jest-environment jsdom */', 'const a = 1;', "import { ENUM_KEY } from '@rjsf/utils';", 'f(a);'))
          .output,
      ).toBe(
        lines('/** @jest-environment jsdom */', "const ENUM_KEY = 'enum';", 'export {};', '', 'const a = 1;', 'f(a);'),
      );
    });

    it('leaves no blank first line where the import it empties is the first', () => {
      expect(fix(lines("import { IF_KEY } from '@rjsf/utils';", "import './side';", 'f(IF_KEY);')).output).toBe(
        lines("import './side';", '', "const IF_KEY = 'if';", 'f(IF_KEY);'),
      );
    });

    it('declares them in place of a removed last import that a comment follows', () => {
      expect(
        fix(
          lines(
            "import React from 'react';",
            "import { ENUM_KEY } from '@rjsf/utils';",
            "import { IF_KEY } from '@rjsf/utils'; // keys",
            'f(ENUM_KEY, IF_KEY);',
          ),
        ).output,
      ).toBe(
        lines(
          "import React from 'react';",
          "const ENUM_KEY = 'enum';",
          "const IF_KEY = 'if'; // keys",
          'f(ENUM_KEY, IF_KEY);',
        ),
      );
    });

    it('declares their v6 types in a declaration file, which can’t initialize a const with an array', () => {
      expect(
        fix(
          lines("import { IF_KEY, DISCRIMINATOR_PATH } from '@rjsf/utils';", 'export type K = typeof IF_KEY;'),
          'types.d.ts',
        ).output,
      ).toBe(
        lines(
          "declare const IF_KEY: 'if';",
          'declare const DISCRIMINATOR_PATH: string[];',
          'export type K = typeof IF_KEY;',
        ),
      );
    });

    it('keeps a file a module once its last import goes, so its constants stay its own', () => {
      expect(fix(lines("import { ENUM_KEY } from '@rjsf/utils';", 'check(ENUM_KEY);'), 'a.test.ts').output).toBe(
        lines("const ENUM_KEY = 'enum';", 'export {};', 'check(ENUM_KEY);'),
      );
    });

    it('keeps a declaration file a module with an export modifier, so its other declarations stay exported', () => {
      expect(
        fix(lines("import { IF_KEY } from '@rjsf/utils';", 'interface Foo { k: typeof IF_KEY }'), 'types.d.ts').output,
      ).toBe(lines("export declare const IF_KEY: 'if';", 'interface Foo { k: typeof IF_KEY }'));
    });

    it('keeps a declaration file that gains no declaration a module with an empty import', () => {
      expect(
        fix(lines("import { canExpand } from '@rjsf/utils';", 'declare const x: number;'), 'types.d.ts').output,
      ).toBe(lines("import {} from '@rjsf/utils';", 'declare const x: number;'));
    });

    it('keeps a file that augments a module a module once its last import goes', () => {
      const augment = (block: string) =>
        fix(lines("import { IF_KEY } from '@rjsf/utils';", `${block} { interface K { k?: typeof IF_KEY } }`), 'a.d.ts')
          .output;
      expect(augment("declare module '@rjsf/utils'")).toBe(
        lines(
          "export declare const IF_KEY: 'if';",
          "declare module '@rjsf/utils' { interface K { k?: typeof IF_KEY } }",
        ),
      );
      expect(augment('declare global')).toBe(
        lines("export declare const IF_KEY: 'if';", 'declare global { interface K { k?: typeof IF_KEY } }'),
      );
      expect(augment('export type T = 1;\ndeclare global')).toBe(
        lines(
          "declare const IF_KEY: 'if';",
          'export type T = 1;',
          'declare global { interface K { k?: typeof IF_KEY } }',
        ),
      );
    });

    it('declares GenericSymbolObjectType with the GenericObjectType the file imports', () => {
      expect(
        fix(lines("import { type GenericObjectType as G, type GenericSymbolObjectType, isObject } from '@rjsf/utils';"))
          .output,
      ).toBe(
        lines(
          "import { type GenericObjectType as G, isObject } from '@rjsf/utils';",
          '',
          'type GenericSymbolObjectType = G & Record<symbol, boolean | string>;',
        ),
      );
    });

    it('flags GenericSymbolObjectType where the file declares its own GenericObjectType', () => {
      const source = lines(
        "import { type GenericSymbolObjectType } from '@rjsf/utils';",
        'interface GenericObjectType {}',
        'let x: GenericSymbolObjectType;',
      );
      expect(fix(source)).toEqual({ output: source, entries: ['flagged generic-symbol-object-type-removed'] });
    });

    it.each([
      ['ariaDescribedByIds', 'utils-exports-only-what-rjsf-packages-use'],
      ['isRootSchema', 'removed-option-scoring-and-root-schema-utils'],
    ])('flags %s', (name, slug) => {
      const source = lines(`import { ${name} } from '@rjsf/utils';`);
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${slug}`] });
    });
  });

  describe('a removed export with no replacement', () => {
    it('flags one imported, from @rjsf/utils or @rjsf/core, with what to use instead', () => {
      const source = lines(
        "import { type FormState } from '@rjsf/core';",
        "import { shouldRender, removeOptionalEmptyObjects } from '@rjsf/utils';",
      );
      const result = transformSource(source, { file: 'App.tsx', only: ['renames'] });
      expect(result.output).toBe(source);
      expect(result.entries.map(({ slug, status, note }) => `${status} ${slug}: ${note}`)).toEqual([
        'flagged form-ref-is-a-formref-handle: use `IChangeEvent`, the shape your callbacks receive',
        'flagged experimental-component-update-strategy-removed: extend `PureComponent`, which makes the same comparison',
        'flagged remove-empty-optional-objects-removed: `omitExtraData` prunes empty optional objects',
      ]);
    });

    it('flags one imported in a declare module block', () => {
      const source = lines(
        "declare module 'my-forms' {",
        "  import type { FormState } from '@rjsf/core';",
        '  export function f(s: FormState): void;',
        '}',
      );
      expect(fix(source, 'types.d.ts')).toEqual({ output: source, entries: ['flagged form-ref-is-a-formref-handle'] });
    });

    it('flags one re-exported, under any name', () => {
      const source = lines(
        "export { shouldRender as sr } from '@rjsf/utils';",
        "export type { FormState } from '@rjsf/core';",
      );
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged experimental-component-update-strategy-removed', 'flagged form-ref-is-a-formref-handle'],
      });
    });

    it('flags one read through a namespace import', () => {
      const source = lines(
        "import * as utils from '@rjsf/utils';",
        'utils.shouldRender(a);',
        'let s: utils.ComponentUpdateStrategy;',
      );
      expect(fix(source)).toEqual({
        output: source,
        entries: [
          'flagged experimental-component-update-strategy-removed',
          'flagged experimental-component-update-strategy-removed',
        ],
      });
    });

    it('flags one read through a namespace import in a declare module block', () => {
      const source = lines(
        "declare module 'my-forms' {",
        "  import * as utils from '@rjsf/utils';",
        "  import * as core from '@rjsf/core';",
        '  export const r: typeof utils.shouldRender;',
        '  export function f(s: core.FormState): void;',
        '}',
      );
      expect(fix(source, 'types.d.ts')).toEqual({
        output: source,
        entries: ['flagged experimental-component-update-strategy-removed', 'flagged form-ref-is-a-formref-handle'],
      });
    });

    it('flags a block’s namespace import only where that block reads it', () => {
      const source = lines(
        'const utils = { getWidget() {} };',
        'utils.getWidget();',
        "declare module 'a' { import * as utils from '@rjsf/utils'; export const r: typeof utils.shouldRender; }",
        "declare module 'b' { import * as utils from '@rjsf/utils'; export const s: typeof utils.getWidget; }",
      );
      expect(fix(source, 'types.ts')).toEqual({
        output: source,
        entries: [
          'flagged experimental-component-update-strategy-removed',
          'flagged utils-exports-only-what-rjsf-packages-use',
        ],
      });
    });

    it('leaves a read of a block’s own binding or a parameter that shadows a namespace import alone', () => {
      const source = lines(
        "import * as utils from '@rjsf/utils';",
        'export declare const s: typeof utils.shouldRender;',
        'export declare namespace N {',
        '  import utils = Other.x;',
        '  export const r: typeof utils.shouldRender;',
        '}',
        "declare module 'a' { const utils: { shouldRender: number }; export const r: typeof utils.shouldRender; }",
        "declare module 'b' { export function f(utils: { shouldRender: number }): typeof utils.shouldRender; }",
        'declare namespace Other { const x: { shouldRender: number } }',
      );
      expect(fix(source, 'types.d.ts')).toEqual({
        output: source,
        entries: ['flagged experimental-component-update-strategy-removed'],
      });
    });

    it('flags a read past an interface or type alias of the namespace import’s name, which names no value', () => {
      const source = lines(
        "import * as utils from '@rjsf/utils';",
        "declare module 'a' { interface utils {} export const r: typeof utils.shouldRender; }",
        "declare module 'b' { type utils = 1; export const s: utils.ComponentUpdateStrategy; }",
      );
      expect(fix(source, 'types.d.ts')).toEqual({
        output: source,
        entries: [
          'flagged experimental-component-update-strategy-removed',
          'flagged experimental-component-update-strategy-removed',
        ],
      });
    });

    it('flags a type read past a variable, class or parameter of the namespace import’s name, which names no namespace', () => {
      const source = lines(
        "import * as utils from '@rjsf/utils';",
        "declare module 'a' { const utils: number; export type T = utils.ComponentUpdateStrategy; }",
        "declare module 'b' { class utils {} export type T = utils.ComponentUpdateStrategy; }",
        "declare module 'c' { export function f(utils: number): utils.ComponentUpdateStrategy; }",
      );
      expect(fix(source, 'types.d.ts')).toEqual({
        output: source,
        entries: [
          'flagged experimental-component-update-strategy-removed',
          'flagged experimental-component-update-strategy-removed',
          'flagged experimental-component-update-strategy-removed',
        ],
      });
    });
  });

  describe('canExpand', () => {
    it('calls it on registry.schemaUtils where registry is in scope, and drops the import', () => {
      const { output } = fix(
        lines(
          "import { canExpand, getUiOptions } from '@rjsf/utils';",
          'function T({ schema, uiSchema, formData, registry }) {',
          '  return canExpand(schema, uiSchema, formData);',
          '}',
        ),
      );
      expect(output).toBe(
        lines(
          "import { getUiOptions } from '@rjsf/utils';",
          'function T({ schema, uiSchema, formData, registry }) {',
          '  return registry.schemaUtils.canExpand(schema, uiSchema, formData);',
          '}',
        ),
      );
    });

    it('drops type arguments the method doesn’t take', () => {
      expect(
        fix(lines("import { canExpand } from '@rjsf/utils';", 'const T = ({ registry }) => canExpand<A, B, C>(s);'))
          .output,
      ).toBe(lines('export {};', 'const T = ({ registry }) => registry.schemaUtils.canExpand(s);'));
    });

    it.each([
      [
        'destructured from props',
        'function T(props) {\n  const { registry } = props;\n  return canExpand(s);\n}',
        'fixed',
      ],
      ['some other binding', 'const registry = new Map();\nconst T = () => canExpand(s);', 'possible'],
      ['another prop renamed to it', 'const T = ({ parentRegistry: registry }) => canExpand(s);', 'possible'],
    ])('reports a rewrite where registry is %s as %s', (_, body, status) => {
      const { output, entries } = fix(lines("import { canExpand } from '@rjsf/utils';", body));
      expect(output).toContain('registry.schemaUtils.canExpand(s)');
      expect(entries).toEqual([`${status} object-field-template-calls-schema-utils-can-expand`]);
    });

    it.each([
      ['before registry is declared', '  const expandable = canExpand(props.schema);\n  const { registry } = props;'],
      ['in registry’s own declaration', '  const registry = canExpand(props.schema) ? props.registry : null;'],
      [
        'outside the block that declares registry',
        '  if (props.x) {\n    const { registry } = props;\n  }\n  canExpand(s);',
      ],
    ])('flags a call %s, which would read it unset, and keeps the import', (_, body) => {
      const source = lines("import { canExpand } from '@rjsf/utils';", 'function T(props) {', body, '}');
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged object-field-template-calls-schema-utils-can-expand'],
      });
    });

    it('flags a call without registry in scope, and keeps the import', () => {
      const source = lines("import { canExpand } from '@rjsf/utils';", 'canExpand(schema, uiSchema, formData);');
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged object-field-template-calls-schema-utils-can-expand'],
      });
    });
  });

  describe('ADDITIONAL_PROPERTY_FLAG', () => {
    it('reads it with hasSchemaMarker()', () => {
      const { output, entries } = fix(
        lines(
          "import { ADDITIONAL_PROPERTY_FLAG } from '@rjsf/utils';",
          'const additional = ADDITIONAL_PROPERTY_FLAG in schema;',
        ),
      );
      expect(output).toBe(
        lines(
          "import { ADDITIONAL_PROPERTY_FLAG, hasSchemaMarker } from '@rjsf/utils';",
          'const additional = hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG);',
        ),
      );
      expect(entries).toEqual(['fixed additional-property-flag-counts-only-when-truthy']);
    });

    it('keeps a rename inside the schema it reads', () => {
      expect(
        fix(
          lines(
            "import { ADDITIONAL_PROPERTY_FLAG, schemaParser } from '@rjsf/utils';",
            'const additional = ADDITIONAL_PROPERTY_FLAG in (schemaParser(root));',
          ),
        ).output,
      ).toBe(
        lines(
          "import { ADDITIONAL_PROPERTY_FLAG, getValidationSchemas, hasSchemaMarker } from '@rjsf/utils';",
          'const additional = hasSchemaMarker(getValidationSchemas(root), ADDITIONAL_PROPERTY_FLAG);',
        ),
      );
    });

    it('flags it set to false', () => {
      const source = lines(
        "import { ADDITIONAL_PROPERTY_FLAG } from '@rjsf/utils';",
        'const extra = { ...schema, [ADDITIONAL_PROPERTY_FLAG]: false };',
      );
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged additional-property-flag-counts-only-when-truthy'],
      });
    });
  });

  it('names a member of GridType imported from 6.x’s LayoutGridField file with typeof', () => {
    const imported = "import { GridType } from '@rjsf/core/lib/components/fields/LayoutGridField.js';";
    expect(fix(lines(imported, 'let row: GridType.ROW;')).output).toBe(
      lines(imported, 'let row: typeof GridType.ROW;'),
    );
  });

  it('names a member of GridType used as a type with typeof', () => {
    expect(fix(lines("import { GridType } from '@rjsf/core';", 'let row: GridType.ROW;')).output).toBe(
      lines("import { GridType } from '@rjsf/core';", 'let row: typeof GridType.ROW;'),
    );
  });

  it('flags TranslatableString.InvalidObjectField used as a type, since it is gone', () => {
    const source = lines(
      "import { TranslatableString } from '@rjsf/utils';",
      'type K = TranslatableString.InvalidObjectField;',
    );
    expect(fix(source)).toEqual({
      output: source,
      entries: ['flagged translatable-string-invalid-object-field-removed'],
    });
  });

  describe('TranslatableString.InvalidObjectField', () => {
    it('removes its case, or only its label where another case falls into it, and its table entry', () => {
      const { output } = fix(
        lines(
          "import { TranslatableString } from '@rjsf/utils';",
          'switch (key) {',
          '  case TranslatableString.InvalidObjectField:',
          '    return a;',
          '  case TranslatableString.ArrayItemTitle:',
          '  case TranslatableString.InvalidObjectField:',
          '    return b;',
          '}',
          'const table = {',
          "  [TranslatableString.InvalidObjectField]: 'x',",
          "  [TranslatableString.ArrayItemTitle]: 'y',",
          '};',
        ),
      );
      expect(output).toBe(
        lines(
          "import { TranslatableString } from '@rjsf/utils';",
          'switch (key) {',
          '  case TranslatableString.ArrayItemTitle:',
          '    return b;',
          '}',
          'const table = {',
          "  [TranslatableString.ArrayItemTitle]: 'y',",
          '};',
        ),
      );
    });

    it('removes only the label of a case the case before may fall into', () => {
      const { output } = fix(
        lines(
          "import { TranslatableString } from '@rjsf/utils';",
          'switch (key) {',
          '  case TranslatableString.ArrayItemTitle:',
          '    a();',
          '  case TranslatableString.InvalidObjectField:',
          '    return b;',
          '}',
        ),
      );
      expect(output).toBe(
        lines(
          "import { TranslatableString } from '@rjsf/utils';",
          'switch (key) {',
          '  case TranslatableString.ArrayItemTitle:',
          '    a();',
          '    return b;',
          '}',
        ),
      );
    });

    it('keeps the statement before a removed label apart from the one after it, without a `;`', () => {
      const { output } = fix(
        lines(
          "import { TranslatableString } from '@rjsf/utils'",
          'switch (key) {',
          '  case TranslatableString.ArrayItemTitle:',
          '    x = a',
          '  case TranslatableString.InvalidObjectField:',
          '    [a, b] = [b, a]',
          '}',
        ),
      );
      expect(output).toBe(
        lines(
          "import { TranslatableString } from '@rjsf/utils'",
          'switch (key) {',
          '  case TranslatableString.ArrayItemTitle:',
          '    x = a;',
          '    [a, b] = [b, a]',
          '}',
        ),
      );
    });

    it('flags another use', () => {
      const source = lines(
        "import { TranslatableString } from '@rjsf/utils';",
        'if (key === TranslatableString.InvalidObjectField) {}',
      );
      expect(fix(source).entries).toEqual(['flagged translatable-string-invalid-object-field-removed']);
    });

    it('flags a computed read and a `typeof` of it', () => {
      const source = lines(
        "import { TranslatableString } from '@rjsf/utils';",
        "const k = TranslatableString['InvalidObjectField'];",
        'type K = typeof TranslatableString.InvalidObjectField;',
      );
      expect(fix(source)).toEqual({
        output: source,
        entries: [
          'flagged translatable-string-invalid-object-field-removed',
          'flagged translatable-string-invalid-object-field-removed',
        ],
      });
    });
  });

  describe('a Form', () => {
    it('flags an experimental_ prop passed beside its new name', () => {
      const source = lines(
        "import Form from '@rjsf/core';",
        '<Form experimental_customMergeAllOf={a} customMergeAllOf={b} />;',
      );
      expect(fix(source)).toEqual({ output: source, entries: ['flagged experimental-prefix-dropped'] });
    });

    it('flags another component’s experimental_ prop, which may reach a Form', () => {
      const source = lines("import Form from '@rjsf/core';", '<Other experimental_customMergeAllOf={a} />;');
      expect(fix(source)).toEqual({ output: source, entries: ['flagged experimental-prefix-dropped'] });
    });

    it.each([
      [
        'hasSchemaMarker',
        "import { ADDITIONAL_PROPERTY_FLAG } from '@rjsf/utils';",
        'function f(hasSchemaMarker) { return ADDITIONAL_PROPERTY_FLAG in s; }',
      ],
      ['buildRegistry', "import Form from '@rjsf/core';", 'function f(buildRegistry) { return Form.getRegistry(p); }'],
      [
        'MarkdownTemplate',
        "import { RichHelp } from '@rjsf/core';",
        'function f(MarkdownTemplate) { return RichHelp.TEST_IDS.markdown; }',
      ],
    ])('flags a use where an inner scope declares %s, the name it would add', (_, imports, body) => {
      const source = lines(imports, body);
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.length).toBeGreaterThan(0);
      expect(entries.every((entry) => entry.startsWith('flagged'))).toBe(true);
    });

    it('keeps Form where it is still used once getRegistry() is buildRegistry()', () => {
      expect(fix(lines("import Form from '@rjsf/core';", 'Form.getRegistry(props);', '<Form />;')).output).toBe(
        lines("import Form, { buildRegistry } from '@rjsf/core';", 'buildRegistry(props);', '<Form />;'),
      );
    });

    it('imports buildRegistry apart from a namespace import beside Form', () => {
      expect(fix(lines("import Form, * as Core from '@rjsf/core';", 'Form.getRegistry(props);', 'Core;')).output).toBe(
        lines(
          "import * as Core from '@rjsf/core';",
          "import { buildRegistry } from '@rjsf/core';",
          'buildRegistry(props);',
          'Core;',
        ),
      );
    });

    it('flags getRegistry read other than by a call', () => {
      const source = lines("import Form from '@rjsf/core';", 'const build = Form.getRegistry;');
      expect(fix(source)).toEqual({ output: source, entries: ['flagged form-get-registry-is-build-registry'] });
    });
  });

  it('flags getDefaultRegistry() read for something other than its dictionaries', () => {
    const source = lines(
      "import { getDefaultRegistry } from '@rjsf/core';",
      'const { rootSchema } = getDefaultRegistry();',
    );
    expect(fix(source)).toEqual({ output: source, entries: ['flagged get-default-registry-removed'] });
  });

  it('flags getDefaultRegistry under its own entry where generateTheme is taken', () => {
    const source = lines(
      "import { getDefaultRegistry, generateTheme } from '@rjsf/core';",
      'const { fields } = getDefaultRegistry();',
    );
    expect(fix(source)).toEqual({ output: source, entries: ['flagged get-default-registry-removed'] });
  });

  it('keeps RichHelp where a TEST_IDS read it can’t fix is left', () => {
    expect(
      fix(
        lines(
          "import { RichHelp } from '@rjsf/core';",
          'getByTestId(RichHelp.TEST_IDS.markdown);',
          'const ids = RichHelp.TEST_IDS;',
        ),
      ).output,
    ).toBe(
      lines(
        "import { RichHelp } from '@rjsf/core';",
        "import MarkdownTemplate from '@rjsf/core/markdown';",
        'getByTestId(MarkdownTemplate.TEST_IDS.markdown);',
        'const ids = RichHelp.TEST_IDS;',
      ),
    );
  });

  it('adds the MarkdownTemplate import among the file’s own, not a declare module block’s', () => {
    const { output } = fix(
      lines(
        "import { RichHelp, SchemaField } from '@rjsf/core';",
        'export const id = [RichHelp.TEST_IDS.markdown, SchemaField];',
        "declare module 'x' {",
        "  import { Y } from 'y';",
        '  export const z: Y;',
        '}',
      ),
    );
    expect(output).toBe(
      lines(
        "import { SchemaField } from '@rjsf/core';",
        "import MarkdownTemplate from '@rjsf/core/markdown';",
        'export const id = [MarkdownTemplate.TEST_IDS.markdown, SchemaField];',
        "declare module 'x' {",
        "  import { Y } from 'y';",
        '  export const z: Y;',
        '}',
      ),
    );
  });

  it('flags, without rewriting, an @rjsf/utils import inside a declare module block', () => {
    const source = lines(
      "declare module 'x' {",
      "  import { ENUM_KEY, getWidget, Experimental_ArrayMinItems } from '@rjsf/utils';",
      '  export const k: typeof ENUM_KEY;',
      '}',
    );
    expect(fix(source)).toEqual({
      output: source,
      entries: [
        'flagged utils-exports-only-what-rjsf-packages-use',
        'flagged utils-exports-only-what-rjsf-packages-use',
        'flagged experimental-prefix-dropped',
      ],
    });
  });

  it('says what to use instead of a name it flags in a declare module block or a re-export', () => {
    const source = lines(
      "export { hashForSchema } from '@rjsf/utils';",
      "declare module 'x' {",
      "  import { ENUM_KEY, getWidget, Experimental_ArrayMinItems } from '@rjsf/utils';",
      '}',
    );
    const { entries } = transformSource(source, { file: 'types.ts', only: ['renames'] });
    expect(entries.map(({ note }) => note)).toEqual([
      'use `hashObject`',
      "use its value, `'enum'`",
      'call `resolveWidget()`',
      'use `ArrayMinItems`',
    ]);
  });

  it('reads RichHelp.TEST_IDS from the MarkdownTemplate the file imports', () => {
    expect(
      fix(
        lines(
          "import { RichHelp, SchemaField } from '@rjsf/core';",
          "import Markdown from '@rjsf/core/markdown';",
          'getByTestId(RichHelp.TEST_IDS.markdown);',
        ),
      ).output,
    ).toBe(
      lines(
        "import { SchemaField } from '@rjsf/core';",
        "import Markdown from '@rjsf/core/markdown';",
        'getByTestId(Markdown.TEST_IDS.markdown);',
      ),
    );
  });

  it('flags TEST_IDS destructured from RichDescription', () => {
    const source = lines("import { RichDescription } from '@rjsf/core';", 'const { TEST_IDS } = RichDescription;');
    expect(fix(source)).toEqual({ output: source, entries: ['flagged rich-description-test-ids-removed'] });
  });

  it.each(['@rjsf/validator-ajv8/compileSchemaValidators', '@rjsf/validator-ajv8/lib/compileSchemaValidators'])(
    'reports a compileSchemaValidators() call from %s as one whose output to regenerate',
    (module) => {
      const source = lines(
        `import compileSchemaValidators from '${module}';`,
        'compileSchemaValidators(schema, output);',
      );
      expect(fix(source)).toEqual({
        output: source,
        entries: ['possible precompiled-validator-code-must-be-regenerated'],
      });
    },
  );

  it('reports a precompile script that requires compileSchemaValidators', () => {
    const source = lines(
      "const compileSchemaValidators = require('@rjsf/validator-ajv8/compileSchemaValidators').default;",
      'compileSchemaValidators(schema, output);',
    );
    expect(fix(source, 'precompile.cjs')).toEqual({
      output: source,
      entries: ['possible precompiled-validator-code-must-be-regenerated'],
    });
  });

  it('leaves the transforms after it the file whose only @rjsf import it removed', () => {
    const { output } = transformSource(
      lines(
        "import { ENUM_KEY } from '@rjsf/utils';",
        "export const uiSchema = { a: { 'ui:options': { field: 'X' } } };",
        'f(ENUM_KEY);',
      ),
      { file: 'a.ts' },
    );
    expect(output).toBe(
      lines("const ENUM_KEY = 'enum';", "export const uiSchema = { a: { 'ui:field': 'X' } };", 'f(ENUM_KEY);'),
    );
  });
});
