import { transformSource } from '../src/v7/index.ts';

/** Runs imports on a file, and checks that a second run changes nothing and fixes nothing */
function fix(source: string, file = 'App.tsx') {
  const result = transformSource(source, { file, only: ['imports'] });
  const again = transformSource(result.output, { file, only: ['imports'] });
  expect(again.output).toBe(result.output);
  expect(again.entries.filter(({ status }) => status === 'fixed')).toEqual([]);
  return { output: result.output, entries: result.entries.map(({ slug, status }) => `${status} ${slug}`) };
}

describe('imports', () => {
  describe('a lib/ path', () => {
    it.each([
      [
        'a default import under its own name',
        "import SchemaField from '@rjsf/core/lib/components/fields/SchemaField.js';",
        "import { SchemaField } from '@rjsf/core';",
      ],
      [
        'a default import under another name',
        "import SF from '@rjsf/core/lib/components/fields/SchemaField';",
        "import { SchemaField as SF } from '@rjsf/core';",
      ],
      [
        'a folder’s index',
        "import { getUiOptions as options } from '@rjsf/utils/lib/index.js';",
        "import { getUiOptions as options } from '@rjsf/utils';",
      ],
      [
        'a type-only import',
        "import type { RJSFSchema } from '@rjsf/utils/lib/types';",
        "import type { RJSFSchema } from '@rjsf/utils';",
      ],
      [
        'the lib folder itself',
        "import { toIdSchema } from '@rjsf/utils/lib';",
        "import { toIdSchema } from '@rjsf/utils';",
      ],
    ])('rewrites %s to the package root', (_, before, after) => {
      expect(fix(`${before}\n`)).toEqual({ output: `${after}\n`, entries: ['fixed deep-imports-removed'] });
    });

    it('adds the names to an import of the root the file has, and merges two deep imports', () => {
      const { output } = fix(
        [
          "import Form from '@rjsf/core';",
          "import SchemaField from '@rjsf/core/lib/components/fields/SchemaField';",
          "import { getUiOptions } from '@rjsf/utils/lib/getUiOptions';",
          "import type { UiSchema } from '@rjsf/utils/lib/types';",
          '',
        ].join('\n'),
      );
      expect(output).toBe(
        [
          "import Form, { SchemaField } from '@rjsf/core';",
          "import { getUiOptions, type UiSchema } from '@rjsf/utils';",
          '',
        ].join('\n'),
      );
    });

    it('rewrites a re-export', () => {
      expect(
        fix(
          "export { default as SchemaField, default as Field } from '@rjsf/core/lib/components/fields/SchemaField';\n",
        ).output,
      ).toBe("export { SchemaField, SchemaField as Field } from '@rjsf/core';\n");
    });

    it('keeps a re-exported name’s `type`', () => {
      expect(fix("export { type RJSFSchema } from '@rjsf/utils/lib/types';\n").output).toBe(
        "export { type RJSFSchema } from '@rjsf/utils';\n",
      );
    });

    it.each([
      ['core’s Form', "import Form from '@rjsf/core/lib/components/Form';", "import Form from '@rjsf/core';"],
      ['a theme’s Form', "import MuiForm from '@rjsf/mui/lib/MuiForm';", "import MuiForm from '@rjsf/mui';"],
      [
        'a template v7 exports under another name',
        "import ErrorList from '@rjsf/core/lib/components/templates/ErrorList';",
        "import { ErrorListTemplate as ErrorList } from '@rjsf/core';",
      ],
      [
        'a default import beside a named one',
        "import Form, { FormProps } from '@rjsf/core/lib/components/Form';",
        "import Form, { FormProps } from '@rjsf/core';",
      ],
    ])('rewrites %s to the export v7 names it by', (_, before, after) => {
      expect(fix(`${before}\n`)).toEqual({ output: `${after}\n`, entries: ['fixed deep-imports-removed'] });
    });

    it('imports a deep default as a default, not into the root’s named import', () => {
      expect(
        fix("import { withTheme } from '@rjsf/core';\nimport Form from '@rjsf/core/lib/components/Form';\n").output,
      ).toBe("import { withTheme } from '@rjsf/core';\nimport Form from '@rjsf/core';\n");
    });

    it('keeps a type-only default import apart from the names beside it', () => {
      expect(
        fix(
          "import type Form from '@rjsf/core/lib/components/Form';\nimport { withTheme } from '@rjsf/core/lib/withTheme';\n",
        ).output,
      ).toBe("import type Form from '@rjsf/core';\nimport { withTheme } from '@rjsf/core';\n");
    });

    it('re-exports a deep default as the root’s', () => {
      expect(fix("export { default as Form } from '@rjsf/core/lib/components/Form';\n").output).toBe(
        "export { default as Form } from '@rjsf/core';\n",
      );
    });

    it('reads `{ default as X }` as the default import', () => {
      expect(fix("import { default as SF } from '@rjsf/core/lib/components/fields/SchemaField';\n").output).toBe(
        "import { SchemaField as SF } from '@rjsf/core';\n",
      );
    });

    it('reports a moved getTestRegistry and a re-exported Label under their own entries', () => {
      expect(
        fix(
          [
            "import getTestRegistry from '@rjsf/core/lib/getTestRegistry';",
            "export { default as Label } from '@rjsf/core/lib/components/templates/FieldTemplate/Label';",
            '',
          ].join('\n'),
        ),
      ).toEqual({
        output: [
          "import { getTestRegistry } from '@rjsf/core/testing';",
          "export { FieldLabel as Label } from '@rjsf/core';",
          '',
        ].join('\n'),
        entries: ['fixed get-test-registry-moved-to-core-testing', 'fixed label-is-exported-as-fieldlabel'],
      });
    });

    it('describes what has no v7 export, naming the entry that covers a removed name', () => {
      const notes = (source: string) =>
        transformSource(source, { file: 'App.tsx', only: ['imports'] }).entries.map(({ note }) => note);
      expect(notes("import X from '@rjsf/utils/lib/types';")).toEqual([
        expect.stringMatching(/^a default import of a v6 file with no default export has no v7 export/),
      ]);
      expect(
        notes(
          "export { getWidget } from '@rjsf/utils/lib/getWidget';\nexport { getDefaultRegistry } from '@rjsf/core/lib/getDefaultRegistry';",
        ),
      ).toEqual([
        expect.stringMatching(
          /^`getWidget` has no v7 export: see the `utils-exports-only-what-rjsf-packages-use` entry/,
        ),
        expect.stringMatching(/^`getDefaultRegistry` has no v7 export: see the `get-default-registry-removed` entry/),
      ]);
      expect(notes("import { toPathSchema, useDeepCompareMemo } from '@rjsf/utils/lib/schema';")).toEqual([
        expect.stringMatching(/^`toPathSchema`, `useDeepCompareMemo` has no v7 export/),
      ]);
      expect(notes("import { useDeepCompareMemo } from '@rjsf/utils/lib/useDeepCompareMemo';")).toEqual([
        expect.stringMatching(
          /^`useDeepCompareMemo` has no v7 export: see the `tofieldpathid-and-usedeepcomparememo-removed`/,
        ),
      ]);
    });

    it('names the entry of a removed constant, component-update helper or Form type, and a namespace re-export', () => {
      const notes = (source: string) =>
        transformSource(source, { file: 'App.tsx', only: ['imports'] }).entries.map(({ note }) => note);
      expect(
        notes(
          [
            "import { NAME_KEY } from '@rjsf/utils/lib/constants';",
            "import shouldRender from '@rjsf/utils/lib/shouldRender';",
            "import type { FormState } from '@rjsf/core/lib/components/Form';",
            "export * as T from '@rjsf/utils/lib/types';",
          ].join('\n'),
        ),
      ).toEqual([
        expect.stringMatching(/^`NAME_KEY` has no v7 export: see the `utils-exports-only-what-rjsf-packages-use`/),
        expect.stringMatching(
          /^`shouldRender` has no v7 export: see the `experimental-component-update-strategy-removed`/,
        ),
        expect.stringMatching(/^`FormState` has no v7 export: see the `form-ref-is-a-formref-handle`/),
        expect.stringMatching(/^a namespace re-export has no v7 export to re-export instead/),
      ]);
    });

    it('imports a name renames rewrites from the package root, for renames to read', () => {
      expect(
        fix(
          "import { IF_KEY, getWidget as gw } from '@rjsf/utils/lib/constants';\nimport getDefaultRegistry from '@rjsf/core/lib/getDefaultRegistry';\n",
        ),
      ).toEqual({
        output:
          "import { getWidget as gw, IF_KEY } from '@rjsf/utils';\nimport { getDefaultRegistry } from '@rjsf/core';\n",
        entries: ['fixed deep-imports-removed', 'fixed deep-imports-removed'],
      });
      const all = transformSource("import { IF_KEY } from '@rjsf/utils/lib/constants';\nconst k = IF_KEY;\n", {
        file: 'App.tsx',
      });
      expect(all.output).toBe("const IF_KEY = 'if';\nexport {};\nconst k = IF_KEY;\n");
      expect(fix("import { IF_KEY, Unknown } from '@rjsf/utils/lib/constants';\n").entries).toEqual([
        'flagged deep-imports-removed',
      ]);
    });

    it('imports constIsAjvDataReference as constIsDataReference, renaming its uses', () => {
      const deep = (local: string) =>
        transformSource(
          `import ${local} from '@rjsf/utils/lib/constIsAjvDataReference.js';\nconst a = ${local}(schema);\n`,
          { file: 'App.tsx' },
        ).output;
      expect(deep('constIsAjvDataReference')).toBe(
        "import { constIsDataReference } from '@rjsf/utils';\nconst a = constIsDataReference(schema);\n",
      );
      expect(deep('isRef')).toBe(
        "import { constIsDataReference as isRef } from '@rjsf/utils';\nconst a = isRef(schema);\n",
      );
      // It answers an untyped `{ $data }` const differently from v6, so each use is left to check
      const { entries } = transformSource(
        "import isRef from '@rjsf/utils/lib/constIsAjvDataReference.js';\nconst a = isRef(schema);\nconst b = isRef(other);\n",
        { file: 'App.tsx' },
      );
      expect(entries.map(({ transform, status, slug, line }) => `${transform} ${status} ${slug} ${line}`)).toEqual([
        'imports fixed deep-imports-removed 1',
        'renames fixed deep-imports-removed 1',
        'renames possible untyped-const-shaped-as-data-is-a-data-reference 2',
        'renames possible untyped-const-shaped-as-data-is-a-data-reference 3',
      ]);
    });

    it('imports Label as FieldLabel, keeping its local name', () => {
      expect(fix("import Label from '@rjsf/core/lib/components/templates/FieldTemplate/Label.js';\n")).toEqual({
        output: "import { FieldLabel as Label } from '@rjsf/core';\n",
        entries: ['fixed label-is-exported-as-fieldlabel'],
      });
    });

    it.each([
      ['a name v7 doesn’t export', "import { Unknown } from '@rjsf/utils/lib/types';", 'flagged deep-imports-removed'],
      [
        'a namespace import',
        "import * as Fields from '@rjsf/core/lib/components/fields';",
        'flagged deep-imports-removed',
      ],
      ['`export *`', "export * from '@rjsf/utils/lib/schema';", 'flagged deep-imports-removed'],
      [
        'an import for its side effects',
        "import '@rjsf/core/lib/components/fields/SchemaField';",
        'flagged deep-imports-removed',
      ],
      [
        'a default-state internal',
        "import { computeDefaults } from '@rjsf/utils/lib/schema/getDefaultFormState';",
        'flagged utils-default-state-internals-not-exported',
      ],
    ])('leaves %s and flags it', (_, source, entry) => {
      expect(fix(`${source}\n`)).toEqual({ output: `${source}\n`, entries: [entry] });
    });

    it('rewrites none of a declaration when one of its names has no v7 export', () => {
      const source = "import { getUiOptions, computeDefaults } from '@rjsf/utils/lib/schema';\n";
      expect(fix(source).output).toBe(source);
    });
  });

  describe('a theme component', () => {
    it.each([
      [
        'a widget under another name',
        "import MySelect from '@rjsf/mui/lib/SelectWidget';",
        "import { Widgets } from '@rjsf/mui';\n\nconst { SelectWidget: MySelect } = Widgets;",
      ],
      [
        'a template whose key isn’t its name',
        "import DescriptionField from '@rjsf/antd/lib/templates/FieldDescriptionTemplate';",
        "import { Templates } from '@rjsf/antd';\n\nconst { DescriptionFieldTemplate: DescriptionField } = Templates;",
      ],
      [
        'buttons',
        "import { CopyButton, RemoveButton } from '@rjsf/mui/lib/IconButton';",
        "import { Templates } from '@rjsf/mui';\n\nconst { CopyButton, RemoveButton } = Templates.ButtonTemplates;",
      ],
    ])('reads %s from its dictionary', (_, before, after) => {
      expect(fix(`${before}\n`)).toEqual({
        output: `${after}\n`,
        entries: ['fixed theme-components-have-no-import-path'],
      });
    });

    it('reads it from the dictionary the file imports, after the last import', () => {
      const { output } = fix(
        [
          "import { Widgets as MuiWidgets } from '@rjsf/mui';",
          "import SelectWidget from '@rjsf/mui/lib/SelectWidget/SelectWidget.js';",
          "import React from 'react';",
          '',
          'export const x = 1;',
          '',
        ].join('\n'),
      );
      expect(output).toBe(
        [
          "import { Widgets as MuiWidgets } from '@rjsf/mui';",
          "import React from 'react';",
          '',
          'const { SelectWidget } = MuiWidgets;',
          '',
          'export const x = 1;',
          '',
        ].join('\n'),
      );
    });

    it('flags the second theme’s component, whose dictionary would take the same name', () => {
      const source =
        "import A from '@rjsf/mui/lib/SelectWidget';\nimport B from '@rjsf/antd/lib/widgets/SelectWidget';\n";
      expect(fix(source)).toEqual({
        output:
          "import { Widgets } from '@rjsf/mui';\nimport B from '@rjsf/antd/lib/widgets/SelectWidget';\n\nconst { SelectWidget: A } = Widgets;\n",
        entries: ['fixed theme-components-have-no-import-path', 'flagged theme-components-have-no-import-path'],
      });
    });

    it('flags a component imported as a type', () => {
      const source = "import { type CopyButton } from '@rjsf/mui/lib/IconButton';\n";
      expect(fix(source)).toEqual({ output: source, entries: ['flagged theme-components-have-no-import-path'] });
    });

    it('flags a component when the file already uses the dictionary’s name', () => {
      const source = "import SelectWidget from '@rjsf/mui/lib/SelectWidget';\nconst Widgets = {};\n";
      expect(fix(source)).toEqual({ output: source, entries: ['flagged theme-components-have-no-import-path'] });
    });

    it.each(['interface Widgets {}', 'export type Widgets = string;', 'enum Widgets { A }', 'namespace Widgets {}'])(
      'flags a component when `%s` takes its dictionary’s name',
      (declaration) => {
        const source = `import SelectWidget from '@rjsf/mui/lib/SelectWidget';\n${declaration}\n`;
        expect(fix(source)).toEqual({ output: source, entries: ['flagged theme-components-have-no-import-path'] });
      },
    );

    it.each([
      ['for its type only', "import type { Widgets } from '@rjsf/mui';"],
      ['with a type-only specifier', "import { type Widgets } from '@rjsf/mui';"],
    ])('flags a component when the file imports the dictionary %s', (_, dictionary) => {
      const source = `${dictionary}\nimport SelectWidget from '@rjsf/mui/lib/SelectWidget';\n`;
      expect(fix(source)).toEqual({ output: source, entries: ['flagged theme-components-have-no-import-path'] });
    });

    it('flags a component when code runs between the imports, before the destructure', () => {
      const source = [
        "import SelectWidget from '@rjsf/mui/lib/SelectWidget';",
        'const widgets = { SelectWidget };',
        "import React from 'react';",
        '',
      ].join('\n');
      expect(fix(source)).toEqual({ output: source, entries: ['flagged theme-components-have-no-import-path'] });
    });

    it('flags a component whose dictionary only a `declare module` block imports', () => {
      const source = [
        "declare module 'x' {",
        "  import { Widgets } from '@rjsf/mui';",
        '}',
        "import SelectWidget from '@rjsf/mui/lib/SelectWidget';",
        '',
      ].join('\n');
      expect(fix(source)).toEqual({ output: source, entries: ['flagged theme-components-have-no-import-path'] });
    });

    it('flags a component in a declaration file, which can’t destructure', () => {
      const source = "import SelectWidget from '@rjsf/mui/lib/SelectWidget';\nexport type P = typeof SelectWidget;\n";
      expect(fix(source, 'types.d.ts')).toEqual({
        output: source,
        entries: ['flagged theme-components-have-no-import-path'],
      });
    });

    it.each([
      ["import { Widgets } from '@rjsf/mui/lib';", "import { Widgets } from '@rjsf/mui';"],
      ["import { Widgets as W } from '@rjsf/mui/dist/index.cjs';", "import { Widgets as W } from '@rjsf/mui';"],
      ["import Widgets from '@rjsf/mui/lib/Widgets';", "import { Widgets } from '@rjsf/mui';"],
    ])('reads a theme component from a dictionary the file imports through `%s`', (before, after) => {
      const local = before.includes(' as W ') ? 'W' : 'Widgets';
      const source = `${before}\nimport Sel from '@rjsf/mui/lib/SelectWidget/SelectWidget';\nuse(Sel, ${local});\n`;
      expect(fix(source)).toEqual({
        output: `${after}\n\nconst { SelectWidget: Sel } = ${local};\nuse(Sel, ${local});\n`,
        entries: [
          expect.stringMatching(/^fixed (deep-imports-removed|esm-only-packages)$/),
          'fixed theme-components-have-no-import-path',
        ],
      });
    });
  });

  describe('paths v7 doesn’t publish', () => {
    it.each([
      ["import Form from '@rjsf/core/dist/index.cjs';", "import Form from '@rjsf/core';", 'fixed esm-only-packages'],
      [
        'import compile from "@rjsf/validator-ata/lib/compileSchemaValidators.js";',
        'import compile from "@rjsf/validator-ata/compileSchemaValidators";',
        'fixed compile-schema-validators-is-a-subpath',
      ],
      [
        "import SelectWidget from '@rjsf/mui/dist/SelectWidget/SelectWidget.cjs';",
        "import { Widgets } from '@rjsf/mui';\n\nconst { SelectWidget } = Widgets;",
        'fixed theme-components-have-no-import-path',
      ],
      [
        "import getUiOptions from '@rjsf/utils/dist/getUiOptions.cjs';",
        "import { getUiOptions } from '@rjsf/utils';",
        'fixed esm-only-packages',
      ],
      [
        "import { compileSchemaValidators } from '@rjsf/validator-ajv8/dist/compileSchemaValidators';",
        "import { compileSchemaValidators } from '@rjsf/validator-ajv8/compileSchemaValidators';",
        'fixed compile-schema-validators-is-a-subpath',
      ],
      ["export * from '@rjsf/utils/lib';", "export * from '@rjsf/utils';", 'fixed deep-imports-removed'],
      ["export * from '@rjsf/mui/dist/index.cjs';", "export * from '@rjsf/mui';", 'fixed esm-only-packages'],
      [
        "import { compileSchemaValidators } from '@rjsf/validator-ajv8/dist/compileSchemaValidators.esm.js';",
        "import { compileSchemaValidators } from '@rjsf/validator-ajv8/compileSchemaValidators';",
        'fixed compile-schema-validators-is-a-subpath',
      ],
      [
        "import { compileSchemaValidators } from '@rjsf/validator-ajv8/dist/compileSchemaValidators.js';",
        "import { compileSchemaValidators } from '@rjsf/validator-ajv8/compileSchemaValidators';",
        'fixed compile-schema-validators-is-a-subpath',
      ],
    ])('rewrites %s', (before, after, entry) => {
      expect(fix(`${before}\n`)).toEqual({ output: `${after}\n`, entries: [entry] });
    });

    it.each([
      ["const Form = require('@rjsf/core/dist/index.cjs');", 'flagged esm-only-packages'],
      ["vi.mock('@rjsf/utils/lib/getUiOptions');", 'flagged deep-imports-removed'],
      ["export default { alias: { '@rjsf/core': '@rjsf/core/dist/core.esm.js' } };", 'flagged esm-only-packages'],
      ["import '@rjsf/shadcn/dist/default.css';", 'flagged shadcn-prebuilt-stylesheets-removed'],
      ["import Form from '@rjsf/semantic-ui';", 'flagged semantic-ui-theme-removed'],
      ["import { Theme } from '@rjsf/primereact';", 'flagged primereact-theme-removed'],
    ])('flags %s', (source, entry) => {
      expect(fix(`${source}\n`)).toEqual({ output: `${source}\n`, entries: [entry] });
    });

    it('flags a re-export of a theme component under its entry, saying how to re-export it', () => {
      const source = "export { default as Select, default as Sel } from '@rjsf/mui/lib/SelectWidget/SelectWidget';\n";
      const { output, entries } = transformSource(source, { file: 'App.tsx', only: ['imports'] });
      expect(output).toBe(source);
      expect(entries.map(({ status, slug, note }) => [status, slug, note])).toEqual([
        [
          'flagged',
          'theme-components-have-no-import-path',
          "re-export it from the theme's dictionary: `import { Widgets } from '@rjsf/mui';`, `const { SelectWidget } = Widgets;`, `export { SelectWidget as Select, SelectWidget as Sel };`",
        ],
      ]);
    });

    it('tells a flagged per-file dist/ path to go to its deep import, not the root', () => {
      const notes = transformSource(
        [
          "export * from '@rjsf/utils/dist/getUiOptions.cjs';",
          "const SelectWidget = require('@rjsf/mui/dist/SelectWidget/SelectWidget.cjs').default;",
          "const Form = require('@rjsf/core/dist/index.cjs');",
        ].join('\n'),
        { file: 'App.tsx', only: ['imports'] },
      ).entries.map(({ note }) => note);
      expect(notes).toEqual([
        expect.stringMatching(/^it is v6’s build of `lib\/getUiOptions.js`, a deep import/),
        expect.stringMatching(/^it is v6’s build of `lib\/SelectWidget\/SelectWidget.js`, a deep import/),
        expect.stringMatching(/^point it at the package root/),
      ]);
    });

    it('rewrites export * of compileSchemaValidators to its subpath, and points a require() of it there', () => {
      expect(fix("export * from '@rjsf/validator-ajv8/lib/compileSchemaValidators';\n")).toEqual({
        output: "export * from '@rjsf/validator-ajv8/compileSchemaValidators';\n",
        entries: ['fixed compile-schema-validators-is-a-subpath'],
      });
      const [{ note }] = transformSource("require('@rjsf/validator-ajv8/lib/compileSchemaValidators');\n", {
        file: 'App.tsx',
        only: ['imports'],
      }).entries;
      expect(note).toMatch(/^point it at the `@rjsf\/validator-ajv8\/compileSchemaValidators` subpath/);
    });

    it.each([
      [
        "require('@rjsf/validator-ajv8/dist/compileSchemaValidators');",
        'compile-schema-validators-is-a-subpath',
        /^point it at the `@rjsf\/validator-ajv8\/compileSchemaValidators` subpath; v7 publishes no `dist\/` build/,
      ],
      ["vi.mock('@rjsf/utils/lib/compileSchemaValidators');", 'deep-imports-removed', /^v7 resolves only/],
    ])('reports `%s` under %s, naming the subpath only where the package publishes it', (source, slug, note) => {
      const { entries } = transformSource(`${source}\n`, { file: 'App.tsx', only: ['imports'] });
      expect(entries.map((entry) => [entry.slug, entry.note])).toEqual([[slug, expect.stringMatching(note)]]);
    });

    it('leaves the paths v7 publishes alone', () => {
      const source = [
        "import Form from '@rjsf/core';",
        "import MarkdownTemplate from '@rjsf/core/markdown';",
        "import '@rjsf/core/rjsf.css';",
        "import compile from '@rjsf/validator-ajv8/compileSchemaValidators';",
        '',
      ].join('\n');
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });
  });

  describe('getTestRegistry', () => {
    it.each([
      [
        'beside a default import',
        "import Form, { getTestRegistry } from '@rjsf/core';",
        "import Form from '@rjsf/core';\nimport { getTestRegistry } from '@rjsf/core/testing';",
      ],
      [
        'among named imports, under another name',
        "import { SchemaField, getTestRegistry as registry } from '@rjsf/core';",
        "import { SchemaField } from '@rjsf/core';\nimport { getTestRegistry as registry } from '@rjsf/core/testing';",
      ],
    ])('moves it to @rjsf/core/testing %s', (_, before, after) => {
      expect(fix(`${before}\n`)).toEqual({
        output: `${after}\n`,
        entries: ['fixed get-test-registry-moved-to-core-testing'],
      });
    });

    it.each([
      ["import { getTestRegistry } from '@rjsf/core';", "import { getTestRegistry } from '@rjsf/core/testing';"],
      [
        "import Form, { getTestRegistry } from '@rjsf/core';",
        "import Form from '@rjsf/core';\nimport { getTestRegistry } from '@rjsf/core/testing';",
      ],
    ])('leaves %s to it, giving a deep import its own @rjsf/core import', (before, after) => {
      const deep = "import SchemaField from '@rjsf/core/lib/components/fields/SchemaField';\n";
      expect(fix(`${before}\n${deep}`).output).toBe(`${after}\nimport { SchemaField } from '@rjsf/core';\n`);
    });

    it.each([
      ["export { getTestRegistry } from '@rjsf/core';", "export { getTestRegistry } from '@rjsf/core/testing';"],
      [
        "export { SchemaField, getTestRegistry as registry } from '@rjsf/core';",
        "export { SchemaField } from '@rjsf/core';\nexport { getTestRegistry as registry } from '@rjsf/core/testing';",
      ],
    ])('moves the re-export %s', (before, after) => {
      expect(fix(`${before}\n`)).toEqual({
        output: `${after}\n`,
        entries: ['fixed get-test-registry-moved-to-core-testing'],
      });
    });

    it.each([
      [
        "import Form, { getTestRegistry } from '@rjsf/core/lib/index.js';",
        "import Form from '@rjsf/core';\nimport { getTestRegistry } from '@rjsf/core/testing';",
        'fixed deep-imports-removed',
      ],
      [
        "import { getTestRegistry } from '@rjsf/core/dist/index.cjs';",
        "import { getTestRegistry } from '@rjsf/core/testing';",
        'fixed esm-only-packages',
      ],
      [
        "export { getTestRegistry } from '@rjsf/core/lib';",
        "export { getTestRegistry } from '@rjsf/core/testing';",
        'fixed deep-imports-removed',
      ],
      [
        "import { SchemaField, getTestRegistry } from '@rjsf/core/dist';",
        "import { SchemaField } from '@rjsf/core';\nimport { getTestRegistry } from '@rjsf/core/testing';",
        'fixed esm-only-packages',
      ],
    ])('moves it out of a path to the root, %s', (before, after, entry) => {
      expect(fix(`${before}\n`)).toEqual({
        output: `${after}\n`,
        entries: ['fixed get-test-registry-moved-to-core-testing', entry],
      });
    });

    it.each([
      ["export * from '@rjsf/core';", "export * from '@rjsf/core';", []],
      ["export * from '@rjsf/core/lib';", "export * from '@rjsf/core';", ['fixed deep-imports-removed']],
      ["export * as core from '@rjsf/core';", "export * as core from '@rjsf/core';", []],
    ])('flags `%s`, which no longer re-exports it', (before, after, fixed) => {
      expect(fix(`${before}\n`)).toEqual({
        output: `${after}\n`,
        entries: ['flagged get-test-registry-moved-to-core-testing', ...fixed],
      });
    });

    it.each([
      [
        "import * as Core from '@rjsf/core/lib';",
        "import * as Core from '@rjsf/core';",
        ['fixed deep-imports-removed'],
      ],
      ["import * as Core from '@rjsf/core';", "import * as Core from '@rjsf/core';", []],
    ])('flags `%s` when the file reads Core.getTestRegistry', (before, after, fixed) => {
      expect(fix(`${before}\nCore.getTestRegistry({});\n`)).toEqual({
        output: `${after}\nCore.getTestRegistry({});\n`,
        entries: ['flagged get-test-registry-moved-to-core-testing', ...fixed],
      });
      expect(fix(`${before}\nCore.SchemaField;\n`).entries).toEqual(fixed);
    });

    it.each([
      'const { getTestRegistry } = Core;',
      "Core['getTestRegistry']({});",
      'type R = typeof Core.getTestRegistry;',
      'export { Core };',
      'export default Core;',
      'module.exports = Core;',
      'const all = { ...Core };',
      'use(Core);',
      'type C = typeof Core;',
      '(Core as any).getTestRegistry({});',
      'const lib = { Core };',
      'const f = () => Core;',
      'const list = [Core];',
      'const el = <X core={Core} />;',
      'Core[key]({});',
      'namespace N {\n  export const Core = 1;\n}\nCore.getTestRegistry();',
      'const f = () => {\n  if (y) {\n    const Core = 2;\n  }\n  return Core.getTestRegistry();\n};',
    ])('flags a namespace import of @rjsf/core when the file has `%s`', (use) => {
      expect(fix(`import * as Core from '@rjsf/core';\n${use}\n`).entries).toEqual([
        'flagged get-test-registry-moved-to-core-testing',
      ]);
      expect(fix("import * as Core from '@rjsf/core';\ntype P = Core.FormProps;\n").entries).toEqual([]);
    });

    it('leaves a namespace import of @rjsf/core that reads only other exports, or whose name a parameter takes', () => {
      const source = [
        "import * as Core from '@rjsf/core';",
        'const el = <Core.Form schema={{}} core={1} />;',
        "Core['SchemaField'];",
        'const x = { Core: 1 }.Core;',
        'function f(Core) {',
        '  return use(Core);',
        '}',
        '',
      ].join('\n');
      expect(fix(source).entries).toEqual([]);
    });

    it('adds it to the file’s @rjsf/core/testing import', () => {
      const before =
        "import { getTestRegistry, SchemaField } from '@rjsf/core';\nimport {} from '@rjsf/core/testing';\n";
      expect(fix(before).output).toBe(
        "import { SchemaField } from '@rjsf/core';\nimport { getTestRegistry } from '@rjsf/core/testing';\n",
      );
    });

    it.each([
      [
        "import { getTestRegistry, SchemaField } from '@rjsf/core';\nimport type { X } from '@rjsf/core/testing';",
        "import { SchemaField } from '@rjsf/core';\nimport { getTestRegistry } from '@rjsf/core/testing';\nimport type { X } from '@rjsf/core/testing';",
      ],
      [
        "import type { getTestRegistry, SchemaField } from '@rjsf/core/lib';\nimport { y } from '@rjsf/core/testing';",
        "import type { SchemaField } from '@rjsf/core';\nimport { type getTestRegistry, y } from '@rjsf/core/testing';",
      ],
      [
        "import type { getTestRegistry, SchemaField } from '@rjsf/core';",
        "import type { SchemaField } from '@rjsf/core';\nimport type { getTestRegistry } from '@rjsf/core/testing';",
      ],
    ])('keeps it a value or type import as it was, %s', (before, after) => {
      expect(fix(`${before}\n`).output).toBe(`${after}\n`);
    });
  });
});
