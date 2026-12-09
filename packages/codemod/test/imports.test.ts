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
  });

  describe('paths v7 doesn’t publish', () => {
    it.each([
      ["import Form from '@rjsf/core/dist/index.cjs';", "import Form from '@rjsf/core';", 'fixed esm-only-packages'],
      [
        'import compile from "@rjsf/validator-ata/lib/compileSchemaValidators.js";',
        'import compile from "@rjsf/validator-ata/compileSchemaValidators";',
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

    it('adds it to the file’s @rjsf/core/testing import', () => {
      const before =
        "import { getTestRegistry, SchemaField } from '@rjsf/core';\nimport {} from '@rjsf/core/testing';\n";
      expect(fix(before).output).toBe(
        "import { SchemaField } from '@rjsf/core';\nimport { getTestRegistry } from '@rjsf/core/testing';\n",
      );
    });
  });
});
