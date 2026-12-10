import { transformSource } from '../src/v7/index.ts';

/** Runs flag on a file and checks that it changes nothing */
function reports(source: string, file = 'flag.tsx') {
  const result = transformSource(source, { file, only: ['flag'] });
  expect(result.output).toBe(source);
  return result.entries.map(({ slug, status, line }) => `${status} ${slug} ${line}`);
}

describe('flag', () => {
  it('reports nothing in a file that imports nothing from @rjsf', () => {
    expect(reports('const x = { constAsDefaults: "always" };\nevent.edit;\n')).toEqual([]);
  });

  it('flags a removed export re-exported from a file that imports nothing', () => {
    expect(reports("export { toPathSchema } from '@rjsf/utils';")).toEqual(['flagged path-schema-helpers-removed 1']);
  });

  describe('removed exports', () => {
    it('flags their imports, from the root or a deep path', () => {
      expect(
        reports(
          [
            "import { enumOptionValueEncoder, toPathSchema, type PathSchema } from '@rjsf/utils';",
            "import { makeAllReferencesAbsolute } from '@rjsf/utils/lib/findSchemaDefinition.js';",
            "import { ThemeContext } from '@rjsf/daisyui/lib/theme/Theme.js';",
            "import { getUiOptions } from '@rjsf/utils';",
          ].join('\n'),
        ),
      ).toEqual([
        'flagged enum-option-value-encoder-removed 1',
        'flagged path-schema-helpers-removed 1',
        'flagged path-schema-helpers-removed 1',
        'flagged make-all-references-absolute-removed 2',
        'flagged daisyui-theme-context-removed 3',
      ]);
    });

    it('flags them through a namespace import or a re-export, and calls through a namespace', () => {
      expect(
        reports(
          [
            "import * as U from '@rjsf/utils';",
            "export { toPathSchema } from '@rjsf/utils';",
            'U.enumOptionValueEncoder(x);',
            'const schema: U.PathSchema = {};',
            'U.localToUTC(value);',
            'U.getUiOptions(uiSchema);',
            'U.toPathSchema(schema);',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged path-schema-helpers-removed 2',
        'flagged enum-option-value-encoder-removed 3',
        'flagged path-schema-helpers-removed 4',
        'possible local-to-utc-can-return-null 5',
        'flagged path-schema-helpers-removed 7',
      ]);
    });

    it('reports the path schema methods on a ref or a SchemaUtils as possible', () => {
      expect(
        reports(
          [
            "import Form from '@rjsf/core';",
            'ref.current.getFieldNames();',
            'ref.current!.getUsedFormData(data, names);',
            'schemaUtils.toPathSchema(schema);',
            'list.getFieldNames();',
          ].join('\n'),
        ),
      ).toEqual([
        'possible path-schema-helpers-removed 2',
        'possible path-schema-helpers-removed 3',
        'possible path-schema-helpers-removed 4',
      ]);
    });
  });

  describe('utils calls', () => {
    it('flags a getClosestMatchingOption() result compared with -1, directly or through a name', () => {
      expect(
        reports(
          [
            "import { getClosestMatchingOption } from '@rjsf/utils';",
            'if (getClosestMatchingOption(v, data, options, root) === -1) {}',
            'const index = getClosestMatchingOption(v, data, options, root);',
            'if (index < 0) {}',
            'const other = getClosestMatchingOption(v, data, options, root);',
            'use(other === 1);',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged get-closest-matching-option-always-returns-an-option 2',
        'flagged get-closest-matching-option-always-returns-an-option 3',
      ]);
    });

    it('says whether a getClosestMatchingOption() comparison is never or always true, with the result on either side', () => {
      const result = transformSource(
        [
          "import { getClosestMatchingOption } from '@rjsf/utils';",
          'if (getClosestMatchingOption(v, data, options, root) !== -1) {}',
          'if (0 > getClosestMatchingOption(v, data, options, root)) {}',
          'if (getClosestMatchingOption(v, data, options, root) >= 0) {}',
        ].join('\n'),
        { file: 'flag.tsx', only: ['flag'] },
      );
      expect(result.entries.map(({ line, note }) => `${line} ${note}`)).toEqual([
        '2 it always returns an option now, so this comparison is always true',
        '3 it always returns an option now, so this comparison is never true',
        '4 it always returns an option now, so this comparison is always true',
      ]);
    });

    it('reports a getClosestMatchingOption() method it can’t trace to @rjsf/utils as possible', () => {
      expect(
        reports(
          [
            "import { getUiOptions } from '@rjsf/utils';",
            'const api = { getClosestMatchingOption: () => 3 };',
            'if (api.getClosestMatchingOption() === -1) {}',
          ].join('\n'),
        ),
      ).toEqual(['possible get-closest-matching-option-always-returns-an-option 3']);
    });

    it('reads a call imported from a deep @rjsf/utils path as the export it names', () => {
      expect(
        reports(
          [
            "import { getClosestMatchingOption } from '@rjsf/utils/lib/schema/getClosestMatchingOption.js';",
            "import { isFormDataAvailable } from '@rjsf/utils/lib/isFormDataAvailable.js';",
            'if (getClosestMatchingOption(v, root, data, options) === -1) {}',
            'isFormDataAvailable(data);',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged get-closest-matching-option-always-returns-an-option 3',
        'possible is-form-data-available-true-for-empty-object 4',
      ]);
    });

    it('reads a default import of a deep @rjsf path as the export the module is named for', () => {
      expect(
        reports(
          [
            "import getClosestMatchingOption from '@rjsf/utils/lib/schema/getClosestMatchingOption.js';",
            "import toPathSchema from '@rjsf/utils/lib/schema/toPathSchema';",
            "import getTestRegistry from '@rjsf/core/lib/getTestRegistry.js';",
            "import Templates from '@rjsf/daisyui/lib/templates/Templates.js';",
            "import Form from '@rjsf/core';",
            'if (getClosestMatchingOption(v, root, data, options) === -1) {}',
            'getTestRegistry().widgets.X = Y;',
            'Templates.BaseInputTemplate;',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged path-schema-helpers-removed 2',
        'flagged get-closest-matching-option-always-returns-an-option 6',
        'flagged test-registry-is-frozen 7',
        'flagged theme-copies-of-core-templates-removed 8',
      ]);
    });

    it('reports a findSelectedOptionInXxxOf() result tested for undefined', () => {
      expect(
        reports(
          [
            "import { findSelectedOptionInXxxOf } from '@rjsf/utils';",
            'const option = findSelectedOptionInXxxOf(v, schema, root, data, "anyOf");',
            'if (!option) {}',
            'render(findSelectedOptionInXxxOf(v, schema, root, data, "oneOf"));',
          ].join('\n'),
        ),
      ).toEqual(['possible find-selected-option-returns-closest-option 2']);
    });

    it('reports a findSelectedOptionInXxxOf() result whose typeof is tested for undefined', () => {
      expect(
        reports(
          [
            "import { findSelectedOptionInXxxOf } from '@rjsf/utils';",
            'const option = findSelectedOptionInXxxOf(v, root, schema, "anyOf", data);',
            "if (typeof option === 'undefined') {}",
            'const other = findSelectedOptionInXxxOf(v, root, schema, "anyOf", data);',
            "if (typeof other === 'object') {}",
          ].join('\n'),
        ),
      ).toEqual(['possible find-selected-option-returns-closest-option 2']);
    });

    it('reports the calls whose result now depends on the data or schema', () => {
      expect(
        reports(
          [
            "import { getChangedFields, isFormDataAvailable, localToUTC, optionsList, enumOptionsIsSelected } from '@rjsf/utils';",
            'getChangedFields(a, b, true);',
            'getChangedFields(a, b, false);',
            'getChangedFields(a, b);',
            'isFormDataAvailable(data);',
            'const utc = localToUTC(value);',
            'optionsList(schema);',
            'enumOptionsIsSelected(value, selected);',
          ].join('\n'),
        ),
      ).toEqual([
        'possible get-changed-fields-deep-paths-bracket-dotted-keys 2',
        'possible is-form-data-available-true-for-empty-object 5',
        'possible local-to-utc-can-return-null 6',
        'possible options-list-returns-undefined-for-non-constant-options 7',
        'possible enum-option-helpers-match-options-by-encoded-value 8',
      ]);
    });

    it('leaves a local function of the same name alone', () => {
      expect(
        reports(
          [
            "import { getUiOptions } from '@rjsf/utils';",
            'function isFormDataAvailable(data) { return true; }',
            'isFormDataAvailable(data);',
          ].join('\n'),
        ),
      ).toEqual([]);
    });

    it('reports a sanitizeDataForNewSchema() result that is read, and a retrieveSchema() result read for a nested schema', () => {
      expect(
        reports(
          [
            "import { retrieveSchema, sanitizeDataForNewSchema } from '@rjsf/utils';",
            'const data = sanitizeDataForNewSchema(v, root, next, prev, old);',
            'schemaUtils.sanitizeDataForNewSchema(next, prev, old);',
            'const retrieved = schemaUtils.retrieveSchema(schema, data);',
            'use(retrieved.properties.name);',
            'use(retrieveSchema(v, schema, root, data).items);',
            'use(retrieveSchema(v, schema, root, data).title);',
          ].join('\n'),
        ),
      ).toEqual([
        'possible sanitize-data-for-new-schema-removes-discarded-keys 2',
        'possible retrieve-schema-leaves-nested-refs-unresolved 4',
        'possible retrieve-schema-leaves-nested-refs-unresolved 6',
      ]);
    });

    it('reports a retrieveSchema() result destructured for a nested schema', () => {
      expect(
        reports(
          [
            "import { retrieveSchema } from '@rjsf/utils';",
            'const { properties } = retrieveSchema(v, schema, root, data);',
            'const { title } = retrieveSchema(v, schema, root, data);',
            'const resolved = retrieveSchema(v, schema, root, data);',
            'const { items } = resolved;',
          ].join('\n'),
        ),
      ).toEqual([
        'possible retrieve-schema-leaves-nested-refs-unresolved 2',
        'possible retrieve-schema-leaves-nested-refs-unresolved 4',
      ]);
    });

    it('reads a call result through a type cast', () => {
      expect(
        reports(
          [
            "import { getClosestMatchingOption, retrieveSchema } from '@rjsf/utils';",
            'const { properties } = retrieveSchema(v, schema, root, data) as RJSFSchema;',
            'const stored = retrieveSchema(v, schema, root, data)!;',
            'stored.items;',
            'const index = getClosestMatchingOption(v, root, data, options) as number;',
            'if (index === -1) {}',
          ].join('\n'),
        ),
      ).toEqual([
        'possible retrieve-schema-leaves-nested-refs-unresolved 2',
        'possible retrieve-schema-leaves-nested-refs-unresolved 3',
        'flagged get-closest-matching-option-always-returns-an-option 5',
      ]);
    });

    it('reports a localizer given to a validator factory whose params are now quoted', () => {
      expect(
        reports(
          [
            "import { createPrecompiledValidator } from '@rjsf/validator-ajv8';",
            "import { customizeValidator } from '@rjsf/validator-ata';",
            "import { customizeValidator as ajv } from '@rjsf/validator-ajv8';",
            'createPrecompiledValidator(fns, schema, localize);',
            'createPrecompiledValidator(fns, schema, { localizer: localize });',
            'createPrecompiledValidator(fns, schema, { suppressDuplicateFiltering: true });',
            'customizeValidator({}, localize);',
            'ajv({}, localize);',
          ].join('\n'),
        ),
      ).toEqual([
        'possible localizer-gets-quoted-property-names 4',
        'possible localizer-gets-quoted-property-names 5',
        'possible localizer-gets-quoted-property-names 7',
      ]);
    });

    it('reports a localizer given to a validator factory imported from a deep path', () => {
      expect(
        reports(
          [
            "import createPrecompiledValidator from '@rjsf/validator-ajv8/lib/createPrecompiledValidator.js';",
            "import customizeValidator from '@rjsf/validator-ata/lib/customizeValidator.js';",
            'createPrecompiledValidator(fns, schema, localize);',
            'customizeValidator({}, localize);',
          ].join('\n'),
        ),
      ).toEqual(['possible localizer-gets-quoted-property-names 3', 'possible localizer-gets-quoted-property-names 4']);
    });

    it('reports useTheme() from @rjsf/daisyui', () => {
      expect(
        reports(
          [
            "import { useTheme } from '@rjsf/daisyui';",
            "import { useTheme as useMui } from '@mui/material';",
            'useTheme();',
            'useMui();',
          ].join('\n'),
        ),
      ).toEqual(['possible daisyui-use-theme-reads-the-stored-theme 3']);
    });
  });

  describe('Form events', () => {
    it('flags edit read from a Form handler’s event', () => {
      expect(
        reports(
          [
            "import Form from '@rjsf/core';",
            'function App() {',
            '  const onSubmit = ({ edit }) => save(edit);',
            '  return <Form onChange={(e) => use(e.edit)} onSubmit={onSubmit} />;',
            '}',
            'const other = (e) => e.edit;',
          ].join('\n'),
        ),
      ).toEqual(['flagged change-event-edit-removed 3', 'flagged change-event-edit-removed 4']);
    });

    it('reads a value typed IChangeEvent or FormState only where @rjsf/core gives the type', () => {
      expect(
        reports(
          [
            "import Form, { type IChangeEvent } from '@rjsf/core';",
            'interface FormState { edit: boolean }',
            'const reducer = (state: FormState) => ({ ...state, edit: !state.edit });',
            'const onChange = (event: IChangeEvent) => event.edit;',
          ].join('\n'),
        ),
      ).toEqual(['flagged change-event-edit-removed 4']);
    });
  });

  describe('shapes', () => {
    it('flags a write of RJSF_REF_CYCLE_KEY, and not a read', () => {
      expect(
        reports(
          [
            "import { RJSF_REF_CYCLE_KEY } from '@rjsf/utils';",
            'const expanded = { ...schema, [RJSF_REF_CYCLE_KEY]: false };',
            'schema[RJSF_REF_CYCLE_KEY] = false;',
            'use(schema[RJSF_REF_CYCLE_KEY]);',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged ref-cycle-expansion-uses-expand-ref-cycle 2',
        'flagged ref-cycle-expansion-uses-expand-ref-cycle 3',
      ]);
    });

    it('leaves a property that is only named RJSF_REF_CYCLE_KEY alone', () => {
      expect(
        reports(["import { RJSF_REF_CYCLE_KEY } from '@rjsf/utils';", 'schema.RJSF_REF_CYCLE_KEY = false;'].join('\n')),
      ).toEqual([]);
    });

    it('flags a write into the frozen parts of a getTestRegistry() result, and not into a copy', () => {
      expect(
        reports(
          [
            "import { getTestRegistry } from '@rjsf/core/testing';",
            'const registry = getTestRegistry({});',
            'registry.widgets.MyWidget = MyWidget;',
            'registry.templates.ButtonTemplates.AddButton = Add;',
            'Object.assign(registry.fields, { MyField });',
            'delete registry.formContext;',
            'const widgets = registry.widgets;',
            'widgets.Other = Other;',
            'registry.formContext.x = 1;',
            'const copy = { ...registry };',
            'copy.widgets = {};',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged test-registry-is-frozen 3',
        'flagged test-registry-is-frozen 4',
        'flagged test-registry-is-frozen 5',
        'flagged test-registry-is-frozen 6',
        'flagged test-registry-is-frozen 8',
      ]);
    });

    it('flags a write into a getTestRegistry() result called through a namespace import', () => {
      expect(
        reports(
          [
            "import * as T from '@rjsf/core/testing';",
            'const registry = T.getTestRegistry();',
            'registry.widgets.X = Y;',
          ].join('\n'),
        ),
      ).toEqual(['flagged test-registry-is-frozen 3']);
    });

    it('flags a write into a getTestRegistry() result assigned once after its declaration, or destructured', () => {
      expect(
        reports(
          [
            "import { getTestRegistry } from '@rjsf/core';",
            'let registry;',
            'beforeEach(() => { registry = getTestRegistry({}); });',
            "it('x', () => { registry.widgets.MyWidget = MyWidget; });",
            'const { widgets, templates: { ButtonTemplates } } = getTestRegistry();',
            'widgets.X = Y;',
            'ButtonTemplates.AddButton = Add;',
            'const { fields = {} } = getTestRegistry();',
            'fields.X = Y;',
            'let twice;',
            'twice = getTestRegistry();',
            'twice = {};',
            'twice.widgets.X = Y;',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged test-registry-is-frozen 4',
        'flagged test-registry-is-frozen 6',
        'flagged test-registry-is-frozen 7',
        'flagged test-registry-is-frozen 9',
      ]);
    });

    it('leaves a write into a let given another value after the getTestRegistry() result', () => {
      expect(
        reports(
          [
            "import { getTestRegistry } from '@rjsf/core/testing';",
            'let registry = getTestRegistry();',
            'registry = { ...registry, widgets: { ...registry.widgets } };',
            'registry.widgets.X = Mine;',
          ].join('\n'),
        ),
      ).toEqual([]);
    });

    it('flags an IconButton icon it no longer draws', () => {
      expect(
        reports(
          [
            "import IconButton from '@rjsf/core/lib/components/templates/ButtonTemplates/IconButton';",
            '<IconButton icon="star" />;',
            "<IconButton icon={'plus'} />;",
            '<IconButton icon={name} />;',
            '<IconButton icon={<Star />} />;',
            "import { RemoveButton } from '@rjsf/core/lib/components/templates/ButtonTemplates/IconButton';",
            '<RemoveButton icon="trash" />;',
          ].join('\n'),
        ),
      ).toEqual(['flagged icon-button-draws-five-icons 2', 'possible icon-button-draws-five-icons 4']);
    });

    it('flags a DateElement with no className', () => {
      expect(
        reports(
          [
            "import { DateElement } from '@rjsf/utils';",
            '<DateElement type="year" />;',
            '<DateElement type="year" className="x" />;',
            '<DateElement {...props} />;',
          ].join('\n'),
        ),
      ).toEqual(['flagged date-element-has-no-default-class 2']);
    });

    it('reads an IconButton or DateElement element through a namespace import', () => {
      expect(
        reports(
          [
            "import * as Core from '@rjsf/core';",
            "import * as U from '@rjsf/utils';",
            '<Core.IconButton icon="star" />;',
            '<U.DateElement type="year" />;',
          ].join('\n'),
        ),
      ).toEqual(['flagged icon-button-draws-five-icons 3', 'flagged date-element-has-no-default-class 4']);
    });

    it('flags a theme copy of a core component the theme dropped', () => {
      expect(
        reports(
          [
            "import { Templates, Widgets, generateTemplates } from '@rjsf/daisyui';",
            "import { Templates as Shadcn } from '@rjsf/shadcn';",
            'use(Templates.BaseInputTemplate, Templates.FieldTemplate);',
            'const { TextareaWidget, SelectWidget } = Widgets;',
            'use(generateTemplates().DescriptionFieldTemplate);',
            'use(Shadcn.FieldTemplate, Shadcn.BaseInputTemplate);',
            'use(Templates.TitleFieldTemplate, Shadcn.DescriptionFieldTemplate);',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged theme-copies-of-core-templates-removed 3',
        'flagged theme-copies-of-core-templates-removed 4',
        'flagged theme-copies-of-core-templates-removed 5',
        'flagged theme-copies-of-core-templates-removed 6',
        'flagged theme-copies-of-core-templates-removed 7',
      ]);
    });

    it('follows a theme’s set through its Theme, a generator, a namespace or a name it is stored in', () => {
      expect(
        reports(
          [
            "import { Theme, generateTemplates, generateTheme } from '@rjsf/daisyui';",
            "import * as Shadcn from '@rjsf/shadcn';",
            'const B = Theme.templates.BaseInputTemplate;',
            'const templates = generateTemplates();',
            'const C = templates.BaseInputTemplate;',
            'const D = Shadcn.Templates.BaseInputTemplate;',
            'const E = generateTheme().widgets.TextWidget;',
            'const F = Theme.templates.FieldTemplate;',
            'const G = Shadcn.Templates.FieldTemplate;',
            'const theme = generateTheme();',
            'const H = theme.templates.BaseInputTemplate;',
            'const S = Shadcn;',
            'const I = S.Templates.FieldTemplate;',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged theme-copies-of-core-templates-removed 3',
        'flagged theme-copies-of-core-templates-removed 5',
        'flagged theme-copies-of-core-templates-removed 7',
        'flagged theme-copies-of-core-templates-removed 9',
        'flagged theme-copies-of-core-templates-removed 11',
        'flagged theme-copies-of-core-templates-removed 13',
      ]);
    });

    it('follows a theme’s set destructured from its Theme or a namespace', () => {
      expect(
        reports(
          [
            "import { Theme } from '@rjsf/daisyui';",
            "import * as Shadcn from '@rjsf/shadcn';",
            'const { templates } = Theme;',
            'const { BaseInputTemplate, FieldTemplate } = templates;',
            'const { Templates } = Shadcn;',
            'const D = Templates.FieldTemplate;',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged theme-copies-of-core-templates-removed 4',
        'flagged theme-copies-of-core-templates-removed 6',
      ]);
    });

    it('reports the defaults settings whose result now depends on the schema', () => {
      expect(
        reports(
          [
            "import Form from '@rjsf/core';",
            "<Form defaultFormStateBehavior={{ constAsDefaults: 'always', nestedDefaultsPrecedence: 'ancestorWins' }} />;",
            "<Form defaultFormStateBehavior={{ constAsDefaults: 'never' }} />;",
          ].join('\n'),
        ),
      ).toEqual([
        'possible all-of-const-takes-precedence-under-const-as-defaults-always 2',
        'possible ancestor-wins-default-applies-where-the-property-type-holds-it 2',
      ]);
    });

    it('flags a React.ComponentType annotation of a themed form', () => {
      expect(
        reports(
          [
            "import { withTheme } from '@rjsf/core';",
            'const ThemedForm: React.ComponentType<FormProps<MyData>> = withTheme(Theme);',
          ].join('\n'),
        ),
      ).toEqual(['flagged with-theme-returns-a-themed-form 2']);
    });

    it('flags a ComponentType annotation of a themed form and its statics', () => {
      expect(
        reports(
          [
            "import { withTheme } from '@rjsf/core';",
            'const ThemedForm: ComponentType<FormProps<MyData>> = withTheme(Theme);',
            'const Other = withTheme(Theme);',
            "Other.displayName = 'Other';",
            "Panel.displayName = 'Panel';",
          ].join('\n'),
        ),
      ).toEqual(['flagged with-theme-returns-a-themed-form 2', 'flagged with-theme-returns-a-themed-form 4']);
    });

    it('flags a validator’s default import used in a Server Action, and reports one in a route handler', () => {
      expect(
        reports(
          ["'use server';", "import validator from '@rjsf/validator-ajv8';", 'export async function save() {}'].join(
            '\n',
          ),
        ),
      ).toEqual(['flagged validator-default-export-is-a-client-module 2']);
      expect(
        reports(
          [
            "import validator from '@rjsf/validator-ata';",
            'export async function save(data) {',
            "  'use server';",
            '  return validator.isValid(schema, data, schema);',
            '}',
          ].join('\n'),
        ),
      ).toEqual(['flagged validator-default-export-is-a-client-module 1']);
      expect(reports("import validator from '@rjsf/validator-ajv8';\n", 'src/app/api/route.ts')).toEqual([
        'possible validator-default-export-is-a-client-module 1',
      ]);
      expect(reports("'use client';\nimport validator from '@rjsf/validator-ajv8';\n")).toEqual([]);
      // An object key of the same name isn't a use
      expect(
        reports(
          [
            "import validator from '@rjsf/validator-ajv8';",
            'export async function save() {',
            "  'use server';",
            '  return { validator: 1 };',
            '}',
          ].join('\n'),
        ),
      ).toEqual([]);
      // Used in a callback inside a Server Action
      expect(
        reports(
          [
            "import validator from '@rjsf/validator-ajv8';",
            'export async function save(items) {',
            "  'use server';",
            '  return items.map((data) => validator.isValid(schema, data, schema));',
            '}',
          ].join('\n'),
        ),
      ).toEqual(['flagged validator-default-export-is-a-client-module 1']);
      // A Server Action's own validator of the same name, and a property of that name
      expect(
        reports(
          [
            "import validator, { customizeValidator } from '@rjsf/validator-ajv8';",
            'export async function save(data) {',
            "  'use server';",
            '  const validator = customizeValidator();',
            '  return [validator.isValid(schema, data, schema), utils.validator];',
            '}',
          ].join('\n'),
        ),
      ).toEqual([]);
    });

    it('reports a validator’s default import in an App Router server component', () => {
      const page = [
        "import validator from '@rjsf/validator-ajv8';",
        "import { getDefaultFormState } from '@rjsf/utils';",
        'export default async function Page() {',
        '  return <pre>{JSON.stringify(getDefaultFormState({ validator, schema, rootSchema: schema }))}</pre>;',
        '}',
      ].join('\n');
      expect(reports(page, 'app/form/page.tsx')).toEqual(['possible validator-default-export-is-a-client-module 1']);
      expect(reports(`'use client';\n${page}`, 'app/form/page.tsx')).toEqual([]);
      expect(reports(page, 'src/components/page.tsx')).toEqual([]);
    });

    it('reports a property’s content props other than schema and uiSchema', () => {
      expect(
        reports(
          [
            "import type { ObjectFieldTemplateProps } from '@rjsf/utils';",
            'use(property.content.props.onChange, property.content.props.schema);',
          ].join('\n'),
        ),
      ).toEqual(['possible object-field-template-property-type-is-generic 2']);
    });
  });

  describe('types', () => {
    it('flags Widget[‘MergedWidget’] and an Omit of TemplatesType', () => {
      expect(
        reports(
          [
            "import type { TemplatesType, Widget } from '@rjsf/utils';",
            "type Merged = Widget['MergedWidget'];",
            "const templates: Partial<Omit<TemplatesType, 'ButtonTemplates'>> = {};",
            "type Kept = Omit<Other, 'x'>;",
          ].join('\n'),
        ),
      ).toEqual(['flagged widget-type-is-a-slot-component 2', 'flagged partial-templates-type-for-template-sets 3']);
    });
  });

  describe('custom validators', () => {
    it('flags an isValid that ignores the root schema, and reports one that reads it', () => {
      expect(
        reports(
          [
            "import type { ValidatorType } from '@rjsf/utils';",
            'class Mine implements ValidatorType {',
            '  isValid(schema, data) { return true; }',
            '}',
            'const other: ValidatorType = {',
            '  isValid: (schema, data, root) => check(schema, data, root),',
            '};',
            'class Plain { isValid(schema, data) {} }',
            'const rest: ValidatorType = { isValid: (...args) => check(...args) };',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged custom-validator-is-valid-receives-refs 3',
        'possible custom-validator-isvalid-must-not-change-data 3',
        'possible custom-validator-is-valid-receives-refs 6',
        'possible custom-validator-isvalid-must-not-change-data 6',
        'possible custom-validator-is-valid-receives-refs 9',
        'possible custom-validator-isvalid-must-not-change-data 9',
      ]);
    });

    it('reads an anonymous default class, and an object cast or checked as ValidatorType', () => {
      expect(
        reports(
          [
            "import type { RJSFSchema, ValidatorType } from '@rjsf/utils';",
            'export default class implements ValidatorType {',
            '  isValid(schema, formData, rootSchema) { return true; }',
            '}',
            'const v1 = { isValid(schema, data) { return true; } } as ValidatorType;',
            'const v2 = { isValid(schema, data) { return true; } } satisfies ValidatorType<RJSFSchema>;',
          ].join('\n'),
        ),
      ).toEqual([
        'possible custom-validator-is-valid-receives-refs 3',
        'possible custom-validator-isvalid-must-not-change-data 3',
        'flagged custom-validator-is-valid-receives-refs 5',
        'possible custom-validator-isvalid-must-not-change-data 5',
        'flagged custom-validator-is-valid-receives-refs 6',
        'possible custom-validator-isvalid-must-not-change-data 6',
      ]);
    });

    it('reads the isValid that implements an overload, not its signature', () => {
      expect(
        reports(
          [
            "import type { ValidatorType } from '@rjsf/utils';",
            'class V implements ValidatorType {',
            '  isValid(schema: RJSFSchema): boolean;',
            '  isValid(schema, formData?) { return true; }',
            '}',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged custom-validator-is-valid-receives-refs 4',
        'possible custom-validator-isvalid-must-not-change-data 4',
      ]);
    });

    it('reads the types it checks through a namespace import', () => {
      expect(
        reports(
          [
            "import type * as U from '@rjsf/utils';",
            "import type * as Core from '@rjsf/core';",
            'class V implements U.ValidatorType { isValid(schema, data) { return true; } }',
            "type X = U.Widget['MergedWidget'];",
            "type Y = Omit<U.TemplatesType, 'x'>;",
            'function h(event: Core.IChangeEvent) { return event.edit; }',
          ].join('\n'),
        ),
      ).toEqual([
        'flagged custom-validator-is-valid-receives-refs 3',
        'possible custom-validator-isvalid-must-not-change-data 3',
        'flagged widget-type-is-a-slot-component 4',
        'flagged partial-templates-type-for-template-sets 5',
        'flagged change-event-edit-removed 6',
      ]);
    });
  });
});
