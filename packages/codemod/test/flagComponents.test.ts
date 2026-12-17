import { transformSource } from '../src/v7/index.ts';

/** Runs flag on a file under a theme and checks that it changes nothing */
function reports(lines: string[], theme: string | null = 'core') {
  const source = lines.join('\n');
  const result = transformSource(source, { file: 'components.tsx', only: ['flag'], theme });
  expect(result.output).toBe(source);
  return result.entries.map(({ slug, status, line }) => `${status} ${slug} ${line}`);
}

const UTILS = "import type { FieldProps, FieldTemplateProps, WidgetProps } from '@rjsf/utils';";

describe('flag: custom components', () => {
  describe('widgets', () => {
    it('flags built-in widget keys and replaced select and radio widgets', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          '<Form widgets={{ RadioWidget: Mine, RatingWidget: Stars, MyWidget: Other, RangeWidget: Slider }} />;',
        ]),
      ).toEqual([
        'flagged widget-under-built-in-key-takes-its-declaration 2',
        'flagged custom-select-widget-applies-aria-props 2',
        'flagged widget-under-built-in-key-takes-its-declaration 2',
      ]);
    });

    it('flags RangeWidget only under antd', () => {
      expect(
        reports(["import Form from '@rjsf/antd';", '<Form widgets={{ RangeWidget: Slider }} />;'], 'antd'),
      ).toEqual(['flagged widget-under-built-in-key-takes-its-declaration 2']);
      expect(reports(["import Form from '@rjsf/core';", '<Form widgets={{ RangeWidget: Slider }} />;'], null)).toEqual([
        'possible widget-under-built-in-key-takes-its-declaration 2',
      ]);
      expect(reports(["import Form from '@rjsf/core';", '<Form widgets={{ RangeWidget: Slider }} />;'])).toEqual([]);
    });

    it('leaves a widget an @rjsf package exports registered under a built-in key', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          "import { Widgets } from '@rjsf/mui';",
          '<Form widgets={{ SelectWidget: Widgets.SelectWidget, RadioWidget: Widgets.RadioWidget }} />;',
        ]),
      ).toEqual([]);
    });

    it('leaves a widget destructured from an @rjsf package’s Widgets registered under a built-in key', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          "import { Widgets } from '@rjsf/mui';",
          'const { SelectWidget, RadioWidget } = Widgets;',
          '<Form widgets={{ SelectWidget, RadioWidget }} />;',
        ]),
      ).toEqual([]);
    });

    it('leaves a widget an @rjsf package’s call gives registered under a built-in key', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          "import { generateWidgets } from '@rjsf/mui';",
          '<Form widgets={{ RadioWidget: generateWidgets().SelectWidget }} />;',
        ]),
      ).toEqual([]);
    });

    it('takes a widget’s role from the type of the memo() or forwardRef() that wraps it', () => {
      expect(
        reports([
          "import { forwardRef, memo } from 'react';",
          "import type { Widget, WidgetProps } from '@rjsf/utils';",
          'export const A: Widget = memo((props) => <input aria-invalid={props.rawErrors.length > 0} />);',
          'export const B = forwardRef<HTMLInputElement, WidgetProps>((props, ref) => <input ref={ref} aria-invalid={props.rawErrors.length > 0} />);',
        ]),
      ).toEqual([
        'flagged custom-widget-error-state-from-has-widget-errors 3',
        'flagged custom-widget-error-state-from-has-widget-errors 4',
      ]);
    });

    it('takes the keys of a presentation for declarations, not widgets', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          "<Form presentation={{ widgets: { CheckboxesWidget: { labelledBy: 'for' }, SelectWidget: { label: 'self' } } }} />;",
        ]),
      ).toEqual([]);
    });

    it('reads a widget’s error state, hideLabel and options, and reports the deprecated reads it doesn’t place', () => {
      expect(
        reports([
          UTILS,
          'function MyWidget({ rawErrors, hideLabel, displayLabel, options }: WidgetProps) {',
          '  const invalid = rawErrors.length > 0;',
          '  log(rawErrors);',
          '  return <input data-hidden={hideLabel} data-label={displayLabel} required={options.required} />;',
          '}',
        ]),
      ).toEqual([
        'flagged custom-widget-error-state-from-has-widget-errors 3',
        'flagged display-label-raw-errors-hide-label-deprecated 4',
        'flagged widget-reads-the-presentation-plan 5',
        'flagged display-label-raw-errors-hide-label-deprecated 5',
        'possible get-ui-options-returns-field-options-alone 5',
      ]);
    });

    it('reports a guarded rawErrors test once, and leaves required on a DOM input', () => {
      expect(
        reports(
          [
            UTILS,
            'export const W = ({ rawErrors, required }: WidgetProps) => (',
            "  <input required={required} className={rawErrors && rawErrors.length > 0 ? 'err' : ''} />",
            ');',
          ],
          null,
        ),
      ).toEqual(['flagged custom-widget-error-state-from-has-widget-errors 3']);
    });

    it('reports a negated rawErrors guard once, and takes rawErrors ?? [] for a default, not a test', () => {
      expect(
        reports([
          UTILS,
          "export const W = ({ rawErrors }: WidgetProps) => <div className={!rawErrors || rawErrors.length === 0 ? '' : 'err'} />;",
          'export function T({ rawErrors, onKeyRename, children }: FieldTemplateProps) {',
          '  const rename = onKeyRename ?? noop;',
          '  onKeyRename(x);',
          '  return <div>{children}{(rawErrors ?? []).map((e) => <li key={e}>{e}</li>)}</div>;',
          '}',
        ]),
      ).toEqual([
        'flagged custom-widget-error-state-from-has-widget-errors 2',
        'flagged key-rename-handlers-are-optional 5',
        'flagged display-label-raw-errors-hide-label-deprecated 6',
      ]);
    });

    it('reads `x={x}` as one read of x, and a bare attribute as none', () => {
      expect(
        reports([
          UTILS,
          'export function B({ hideLabel, label }: WidgetProps) {',
          '  return <TextField label={label} hideLabel={hideLabel} />;',
          '}',
          'export function C({ hideLabel, label }: WidgetProps) {',
          '  return <TextField label={label} hideLabel />;',
          '}',
        ]),
      ).toEqual(['flagged widget-reads-the-presentation-plan 3']);
    });

    it('reads (rawErrors ?? []).length as a test, and a guard around a list of the messages as the test', () => {
      expect(
        reports([
          UTILS,
          'export function A({ rawErrors, value }: WidgetProps) {',
          '  const hasError = (rawErrors ?? []).length > 0;',
          "  return <input className={hasError ? 'is-invalid' : ''} value={value} />;",
          '}',
          'export function B({ rawErrors, value }: WidgetProps) {',
          "  return <div>{rawErrors && <span>{rawErrors.join(', ')}</span>}<input value={value} /></div>;",
          '}',
        ]),
      ).toEqual([
        'flagged custom-widget-error-state-from-has-widget-errors 3',
        'flagged custom-widget-error-state-from-has-widget-errors 7',
        'flagged display-label-raw-errors-hide-label-deprecated 7',
      ]);
    });

    it('takes rawErrors || [] for a default, and reports a ternary guard of another test once', () => {
      expect(
        reports([
          UTILS,
          'export const L = ({ rawErrors }: WidgetProps) => <ul>{(rawErrors || []).map((e) => <li key={e}>{e}</li>)}</ul>;',
          "export const T = ({ rawErrors }: WidgetProps) => <div className={rawErrors ? (rawErrors.length ? 'e' : '') : ''} />;",
        ]),
      ).toEqual([
        'flagged display-label-raw-errors-hide-label-deprecated 2',
        'flagged custom-widget-error-state-from-has-widget-errors 3',
      ]);
    });

    it('takes a widget’s role from its props type read through a namespace or a deep path', () => {
      expect(
        reports([
          "import * as U from '@rjsf/utils';",
          "import type { WidgetProps } from '@rjsf/utils/lib/types';",
          'export function A({ hideLabel }: U.WidgetProps) {',
          '  return <TextField hideLabel={hideLabel} />;',
          '}',
          'export function B({ hideLabel }: WidgetProps) {',
          '  return <TextField hideLabel={hideLabel} />;',
          '}',
        ]),
      ).toEqual(['flagged widget-reads-the-presentation-plan 4', 'flagged widget-reads-the-presentation-plan 7']);
    });

    it('reads options destructured in the parameter', () => {
      expect(
        reports([
          UTILS,
          'export function W({ options: { definitions } }: WidgetProps) {',
          '  return <pre>{JSON.stringify(definitions)}</pre>;',
          '}',
        ]),
      ).toEqual(['flagged get-ui-options-returns-field-options-alone 2']);
    });

    it('takes a widget’s role from its registration, and reads props.x as well', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'const Stars = (props) => <span className={props.rawErrors ? "bad" : ""} />;',
          '<Form widgets={{ Stars }} />;',
        ]),
      ).toEqual(['flagged custom-widget-error-state-from-has-widget-errors 2']);
    });

    it('flags aria-describedby read in a SelectWidget, and required on a labelled input under MUI', () => {
      expect(
        reports(
          [
            "import Form from '@rjsf/mui';",
            "const Select = (props) => <select aria-describedby={props['aria-describedby']} />;",
            'const Text = ({ required }) => <TextField required={required} />;',
            '<Form widgets={{ SelectWidget: Select, TextWidget: Text }} />;',
          ],
          'mui',
        ),
      ).toEqual([
        'flagged widget-reads-the-presentation-plan 2',
        'possible widget-reads-the-presentation-plan 3',
        'flagged custom-select-widget-applies-aria-props 4',
      ]);
    });

    it('flags options in a widget’s defaultProps, and reports it on a component the file doesn’t place', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'const Mine = (props) => <input />;',
          'Mine.defaultProps = { options: { rows: 3 } };',
          'const Other = (props) => <input />;',
          'Other.defaultProps = { options: { rows: 3 } };',
          'Mine.defaultProps = { label: "x" };',
          '<Form widgets={{ Mine }} />;',
        ]),
      ).toEqual([
        'flagged widget-default-props-options-not-merged 3',
        'possible widget-default-props-options-not-merged 5',
      ]);
    });

    it('flags options in a class widget’s static defaultProps', () => {
      expect(
        reports([
          UTILS,
          "import { Component } from 'react';",
          'export class W extends Component<WidgetProps> {',
          '  static defaultProps = { options: { rows: 3 } };',
          '  render() { return null; }',
          '}',
        ]),
      ).toEqual(['flagged widget-default-props-options-not-merged 4']);
    });

    it('reports getInputProps() spread onto a component in a BaseInputTemplate, and not onto an input', () => {
      expect(
        reports([
          "import { getInputProps, type BaseInputTemplateProps } from '@rjsf/utils';",
          'function Base(props: BaseInputTemplateProps) {',
          '  const inputProps = getInputProps(props.schema, props.type, props.options);',
          '  return <><Input {...inputProps} /><input {...inputProps} /></>;',
          '}',
        ]),
      ).toEqual(['possible custom-base-input-template-forwards-input-mode-and-pattern 4']);
    });
  });

  describe('fields', () => {
    it('reads the ObjectField and ArrayField imported from @rjsf/core', () => {
      expect(
        reports([
          "import { ObjectField, ArrayField } from '@rjsf/core';",
          UTILS,
          'export function DefField(props: FieldProps) {',
          '  return <ObjectField {...props} schema={props.registry.rootSchema.definitions.address} />;',
          '}',
          'export function SortedField(props: FieldProps) {',
          '  return <ArrayField {...props} formData={[...props.formData].sort()} />;',
          '}',
        ]),
      ).toEqual([
        'possible custom-objectfield-schema-must-be-retrieved 4',
        'flagged custom-field-passes-form-data-to-array-object-field 7',
      ]);
    });

    it('reads an ObjectField through a namespace import of @rjsf/core', () => {
      expect(
        reports([
          "import * as Core from '@rjsf/core';",
          UTILS,
          'function Mine(props: FieldProps) { return <Core.ObjectField formData={x} />; }',
        ]),
      ).toEqual(['flagged custom-field-passes-form-data-to-array-object-field 3']);
    });

    it('flags rawErrors in an ArraySchemaField, and the deprecated reads in another field', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          UTILS,
          'const Items = ({ rawErrors }) => <div>{rawErrors}</div>;',
          'function Mine(props: FieldProps) { return <div>{props.rawErrors}</div>; }',
          '<Form fields={{ ArraySchemaField: Items }} />;',
        ]),
      ).toEqual([
        'flagged custom-array-schema-field-raw-errors-are-the-item-errors 3',
        'flagged display-label-raw-errors-hide-label-deprecated 4',
      ]);
    });

    it('flags registry fields rendered with what v7 no longer takes', () => {
      expect(
        reports([
          UTILS,
          'function Mine(props: FieldProps) {',
          '  const { ArrayField, ObjectField, FallbackField, AnyOfField } = props.registry.fields;',
          '  return (',
          '    <>',
          '      <ArrayField {...props} formData={props.formData.items} />',
          '      <ArrayField {...props} formData={props.formData} />',
          '      <ObjectField {...props} schema={props.schema} />',
          '      <ObjectField {...props} schema={definitions.address} />',
          '      <FallbackField {...props} />',
          '      <FallbackField schema={props.schema} />',
          '      <AnyOfField {...props} options={props.schema.anyOf} />',
          '    </>',
          '  );',
          '}',
        ]),
      ).toEqual([
        'flagged custom-field-passes-form-data-to-array-object-field 6',
        'possible custom-objectfield-schema-must-be-retrieved 9',
        'flagged custom-field-fallbackfield-value-field-draws-label 11',
        'flagged anyof-oneof-field-options-are-already-retrieved 12',
      ]);
    });

    it('flags a FieldTemplate a field renders without hasErrors, and one a LayoutMultiSchemaField renders at all', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          "import { getTemplate, type FieldProps } from '@rjsf/utils';",
          'function Mine(props: FieldProps) {',
          "  const FieldTemplate = getTemplate('FieldTemplate', props.registry, {});",
          '  return <><FieldTemplate id="a" /><FieldTemplate hasErrors={false} /></>;',
          '}',
          'const Layout = (props) => <props.registry.templates.FieldTemplate {...props} />;',
          '<Form fields={{ LayoutMultiSchemaField: Layout }} />;',
        ]),
      ).toEqual([
        'flagged custom-field-rendering-field-template-passes-has-errors 5',
        'flagged custom-layout-multi-schema-field-renders-only-the-selector 7',
      ]);
    });

    it('reads a getTemplate() called through a namespace import', () => {
      expect(
        reports([
          "import * as U from '@rjsf/utils';",
          'function Mine(props: U.FieldProps) {',
          "  const FieldTemplate = U.getTemplate('FieldTemplate', props.registry, {});",
          '  return <FieldTemplate id="a" />;',
          '}',
        ]),
      ).toEqual(['flagged custom-field-rendering-field-template-passes-has-errors 4']);
    });

    it('leaves a getTemplate() that isn’t @rjsf/utils’', () => {
      expect(
        reports([
          "import type { FieldProps } from '@rjsf/utils';",
          "import { getTemplate } from './templates';",
          "function Mine(props: FieldProps) { const FieldTemplate = getTemplate('FieldTemplate'); return <FieldTemplate />; }",
        ]),
      ).toEqual([]);
    });

    it('reports an AnyOfField that holds its own selection, a Form inside a field, and a SchemaField given a ui:field', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          UTILS,
          'function Choice(props) { const [index, setIndex] = useState(0); return null; }',
          'function Mine(props: FieldProps) {',
          '  const { SchemaField } = props.registry.fields;',
          "  return <><Form schema={s} /><SchemaField uiSchema={{ 'ui:field': 'x' }} /></>;",
          '}',
          '<Form fields={{ AnyOfField: Choice }} />;',
        ]),
      ).toEqual([
        'possible custom-anyof-oneof-field-uses-option-selection 3',
        'possible custom-field-rendering-schemafield-gets-default-field 6',
        'possible custom-field-rendering-schemafield-gets-default-field 6',
      ]);
    });

    it('reports a widget a field renders with rawErrors and no presentation under Mantine', () => {
      const lines = [
        UTILS,
        'function Mine(props: FieldProps) {',
        '  const { TextWidget } = props.registry.widgets;',
        '  return <><TextWidget rawErrors={e} /><TextWidget rawErrors={e} presentation={p} /></>;',
        '}',
      ];
      expect(reports(lines, 'mantine')).toEqual(['possible mantine-field-error-template-shows-unshown-errors 4']);
      expect(reports(lines, null)).toEqual(['possible mantine-field-error-template-shows-unshown-errors 4']);
      expect(reports(lines)).toEqual([]);
    });

    it('reports a widget a field takes from getWidget() under Mantine, by its name', () => {
      expect(
        reports(
          [
            UTILS,
            "import { getWidget } from '@rjsf/utils';",
            'function Mine(props: FieldProps) {',
            "  const Widget = getWidget(props.schema, 'text', props.registry.widgets);",
            '  return <Widget rawErrors={e} />;',
            '}',
          ],
          'mantine',
        ),
      ).toEqual(['possible mantine-field-error-template-shows-unshown-errors 5']);
    });

    it('takes the theme of a widget from the Widgets it is read from, so MUI’s gets no Mantine report', () => {
      expect(
        reports(
          [
            "import { Widgets } from '@rjsf/mui';",
            "import type { FieldProps } from '@rjsf/utils';",
            'export const F = ({ rawErrors }: FieldProps) => <Widgets.TextWidget rawErrors={rawErrors} />;',
          ],
          null,
        ),
      ).toEqual(['flagged display-label-raw-errors-hide-label-deprecated 3']);
    });

    it('leaves a widget a field hands hideError under Mantine', () => {
      const lines = [
        UTILS,
        'function Mine(props: FieldProps) {',
        '  const { TextWidget } = props.registry.widgets;',
        '  return <TextWidget rawErrors={e} hideError />;',
        '}',
      ];
      expect(reports(lines, 'mantine')).toEqual([]);
    });

    it('takes a copy of the data held under the prop’s name for a copy, and a destructured prop for its own', () => {
      expect(
        reports([
          UTILS,
          'function Mine(props: FieldProps) {',
          '  const { ArrayField } = props.registry.fields;',
          '  const { formData: data } = props;',
          '  const items = () => { const formData = sorted(data); return <ArrayField {...props} formData={formData} />; };',
          '  return <><ArrayField {...props} formData={data} />{items()}</>;',
          '}',
        ]),
      ).toEqual(['flagged custom-field-passes-form-data-to-array-object-field 5']);
    });
  });

  describe('templates', () => {
    it('takes an item a callback is given for a copy, not the field’s own data', () => {
      expect(
        reports([
          UTILS,
          'function Mine(props: FieldProps) {',
          '  const { ArrayField } = props.registry.fields;',
          '  return <>{props.formData.map((item) => <ArrayField formData={item.formData} />)}</>;',
          '}',
        ]),
      ).toEqual(['flagged custom-field-passes-form-data-to-array-object-field 4']);
    });

    it('takes a callback stored under a capitalised name for a callback, not a component', () => {
      expect(
        reports([
          UTILS,
          'function Mine(props: FieldProps) {',
          '  const { ArrayField } = props.registry.fields;',
          '  const Items = props.formData.map((item) => <ArrayField formData={item.formData} />);',
          '  const Rows = props.formData.map((item) => item.rawErrors);',
          '  return <>{Items}{Rows}</>;',
          '}',
        ]),
      ).toEqual(['flagged custom-field-passes-form-data-to-array-object-field 4']);
    });

    it('reads a FieldTemplate’s error state, plan, help and key handlers', () => {
      expect(
        reports([
          UTILS,
          'function Template(props: FieldTemplateProps) {',
          '  const { rawErrors, displayLabel, rawHelp, onKeyRename, id, uiSchema } = props;',
          '  const help = rawHelp.length > 0;',
          "  const description = uiSchema['ui:description'];",
          '  onKeyRename(name);',
          '  return <label htmlFor={id} className={rawErrors ? "bad" : ""}>{displayLabel && props.label}</label>;',
          '}',
        ]),
      ).toEqual([
        'flagged field-template-raw-help-can-be-an-element 4',
        'possible field-template-reads-the-presentation-plan 5',
        'flagged key-rename-handlers-are-optional 6',
        'flagged custom-templates-take-error-state-from-has-errors 7',
        'possible field-template-reads-the-presentation-plan 7',
        'possible field-template-reads-the-presentation-plan 7',
      ]);
    });

    it('gives the presentation override for a FieldTemplate reading displayLabel under a theme whose widgets draw the label', () => {
      const notes = (theme: string | null) =>
        transformSource(
          [
            UTILS,
            'function T({ displayLabel, label }: FieldTemplateProps) {',
            '  return displayLabel && label;',
            '}',
          ].join('\n'),
          { file: 'components.tsx', only: ['flag'], theme },
        ).entries.map(({ note }) => note);
      expect(notes('mui')).toEqual([expect.stringContaining('under `@rjsf/mui`, whose plan')]);
      expect(notes('mui')).toEqual([expect.not.stringContaining('errors')]);
      expect(notes('mantine')).toEqual([
        expect.stringContaining("lists per theme, adding `errors: 'template'`, in the Form's `presentation.widgets`"),
      ]);
      expect(notes(null)).toEqual([expect.stringContaining('`@rjsf/chakra-ui` or `@rjsf/mantine`, whose plan')]);
      expect(notes(null)).toEqual([expect.stringContaining("adding `errors: 'template'` under `@rjsf/mantine`")]);
      expect(notes('core')).toEqual([expect.not.stringContaining('presentation.widgets')]);
    });

    it('reports a FieldTemplate’s rawErrors list as deprecated, and a * drawn from required', () => {
      expect(
        reports([
          UTILS,
          'function Template({ rawErrors = [], required, label, children }: FieldTemplateProps) {',
          "  return <div><label>{label}{required ? '*' : null}</label>{children}{rawErrors.map((e) => <li>{e}</li>)}</div>;",
          '}',
        ]),
      ).toEqual([
        'flagged display-label-raw-errors-hide-label-deprecated 3',
        'possible field-template-reads-the-presentation-plan 3',
      ]);
    });

    it('reports a FieldTemplate passing required to a component that draws the *', () => {
      expect(
        reports([
          "import FormLabel from '@mui/material/FormLabel';",
          UTILS,
          'export function MyFT({ label, required, children }: FieldTemplateProps) {',
          '  return <div><FormLabel required={required}>{label}</FormLabel>{children}</div>;',
          '}',
          'export function Wrapped(props: FieldTemplateProps) {',
          '  const { children, registry, required } = props;',
          '  const { WrapIfAdditionalTemplate } = registry.templates;',
          '  return <WrapIfAdditionalTemplate {...props} required={required}>{children}</WrapIfAdditionalTemplate>;',
          '}',
        ]),
      ).toEqual(['possible field-template-reads-the-presentation-plan 4']);
    });

    it('leaves a FieldTemplate passing required to a WrapIfAdditionalTemplate imported from beside it', () => {
      expect(
        reports([
          UTILS,
          "import WrapIfAdditionalTemplate from './WrapIfAdditionalTemplate';",
          'export function FT({ required, children }: FieldTemplateProps) {',
          '  return <WrapIfAdditionalTemplate required={required}>{children}</WrapIfAdditionalTemplate>;',
          '}',
        ]),
      ).toEqual([]);
    });

    it('reports an ObjectFieldTemplate reading required, and not one passing it to its title', () => {
      expect(
        reports([
          "import type { ContainerFieldTemplateProps, ObjectFieldTemplateProps } from '@rjsf/utils';",
          'export function A({ title, required, properties }: ObjectFieldTemplateProps) {',
          "  return <fieldset className={required ? 'required-group' : ''}><legend>{title}</legend>{properties.map((p) => p.content)}</fieldset>;",
          '}',
          'export function B({ title, required, properties }: ObjectFieldTemplateProps) {',
          '  return <fieldset><Title title={title} required={required} />{properties.map((p) => p.content)}</fieldset>;',
          '}',
          'export function C({ required, children }: ContainerFieldTemplateProps) {',
          "  return <div className={required ? 'required-group' : ''}>{children}</div>;",
          '}',
        ]),
      ).toEqual([
        'possible field-template-reads-the-presentation-plan 3',
        'possible field-template-reads-the-presentation-plan 9',
      ]);
    });

    it('reads a FieldTemplate from a theme’s Templates', () => {
      expect(
        reports([
          "import { Templates } from '@rjsf/mui';",
          UTILS,
          'export function F(props: FieldProps) {',
          '  return <Templates.FieldTemplate id={props.id} />;',
          '}',
        ]),
      ).toEqual(['flagged custom-field-rendering-field-template-passes-has-errors 4']);
    });

    it('flags a WrapIfAdditionalTemplate given its props one by one, once for each it misses', () => {
      expect(
        reports([
          UTILS,
          'function Template(props: FieldTemplateProps) {',
          '  const { WrapIfAdditionalTemplate } = props.registry.templates;',
          '  return <>',
          '    <WrapIfAdditionalTemplate id={props.id} hasErrors={props.hasErrors} />',
          '    <WrapIfAdditionalTemplate {...props} />',
          '  </>;',
          '}',
        ]),
      ).toEqual([
        'flagged custom-templates-forward-key-not-allowed 5',
        'flagged custom-field-template-forwards-property-names-enum 5',
      ]);
    });

    it('flags a WrapIfAdditionalTemplate keying its input by label, and its unguarded handlers', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'const Wrap = ({ label, onRemoveProperty, onKeyRename }) => {',
          '  onKeyRename?.(x);',
          '  return <input defaultValue={label} onClick={() => onRemoveProperty()} />;',
          '};',
          '<Form templates={{ WrapIfAdditionalTemplate: Wrap }} />;',
        ]),
      ).toEqual([
        'flagged key-rename-handlers-are-optional 4',
        'flagged custom-wrap-if-additional-template-reads-key-name 4',
      ]);
    });

    it('leaves a key handler the template tests before calling', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'const Wrap = ({ onRemoveProperty, onKeyRename }) => {',
          '  if (onKeyRename) onKeyRename(x);',
          '  return <button onClick={() => onRemoveProperty && onRemoveProperty()} />;',
          '};',
          '<Form templates={{ WrapIfAdditionalTemplate: Wrap }} />;',
        ]),
      ).toEqual([]);
    });

    it('leaves a key handler destructured with a default', () => {
      expect(
        reports([
          UTILS,
          'export function T({ onKeyRename = () => {}, children }: FieldTemplateProps) {',
          '  onKeyRename(x);',
          '  return <div>{children}</div>;',
          '}',
        ]),
      ).toEqual([]);
    });

    it('flags the array item templates’ totalItems and displayLabel, and rawErrors in a container template', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'const Item = ({ totalItems, displayLabel, index }) => <div>{index === totalItems - 1 && displayLabel}</div>;',
          'const Buttons = (props) => <div>{props.totalItems}</div>;',
          'const Object = ({ rawErrors }) => <div className={rawErrors.length ? "bad" : ""}>{rawErrors}</div>;',
          '<Form templates={{ ArrayFieldItemTemplate: Item, ArrayFieldItemButtonsTemplate: Buttons, ObjectFieldTemplate: Object }} />;',
        ]),
      ).toEqual([
        'flagged array-item-templates-lose-total-items 2',
        'flagged array-field-item-display-label-follows-plan 2',
        'flagged array-item-templates-lose-total-items 3',
        'flagged custom-templates-take-error-state-from-has-errors 4',
        'flagged display-label-raw-errors-hide-label-deprecated 4',
      ]);
    });

    it('flags a GridTemplate spreading its props onto a DOM element, and not onto a component', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'const Grid = ({ children, column, ...rest }) => <><div {...rest}>{children}</div><Col {...rest} /></>;',
          '<Form templates={{ GridTemplate: Grid }} />;',
        ]),
      ).toEqual(['flagged custom-grid-template-receives-field-id 2']);
    });

    it('leaves a GridTemplate that takes fieldId out of its rest, and a rest of anything but its props', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'const Grid = (props) => {',
          '  const { children, column, fieldId, ...rest } = props;',
          '  const { a, ...style } = theme;',
          '  return <div {...rest} style={style}><span {...style} />{children}</div>;',
          '};',
          '<Form templates={{ GridTemplate: Grid }} />;',
        ]),
      ).toEqual([]);
    });

    it('flags onChangeOverride on Mantine’s BaseInputTemplate', () => {
      expect(
        reports([
          "import { Templates } from '@rjsf/mantine';",
          "import BaseInputTemplate from '@rjsf/mantine/lib/templates/BaseInputTemplate';",
          '<BaseInputTemplate onChangeOverride={(value) => set(value)} />;',
        ]),
      ).toEqual(['flagged mantine-on-change-override-receives-the-change-event 3']);
    });

    it('takes the theme of a template from the Templates it is read from', () => {
      expect(
        reports(
          [
            "import { Templates } from '@rjsf/mantine';",
            "import type { WidgetProps } from '@rjsf/utils';",
            'export function Upper(props: WidgetProps) {',
            '  return <Templates.BaseInputTemplate {...props} onChangeOverride={(v) => props.onChange(v.toUpperCase())} />;',
            '}',
          ],
          null,
        ),
      ).toEqual(['flagged mantine-on-change-override-receives-the-change-event 4']);
    });

    it('reports the theme-dependent checks as possible where the theme isn’t known', () => {
      expect(
        reports(
          [
            "import Form from '@rjsf/core';",
            'const Text = ({ required, registry }) => {',
            '  const { BaseInputTemplate } = registry.templates;',
            '  return <BaseInputTemplate required={required} onChangeOverride={(event) => set(event)} />;',
            '};',
            '<Form widgets={{ TextWidget: Text }} />;',
          ],
          null,
        ),
      ).toEqual([
        'possible mantine-on-change-override-receives-the-change-event 4',
        'possible widget-reads-the-presentation-plan 4',
      ]);
    });
  });

  describe('components the file doesn’t place', () => {
    it('reports the deprecated reads, totalItems and an unguarded key handler as possible', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          'function Custom({ rawErrors, totalItems, onKeyRename }) {',
          '  onKeyRename(x);',
          '  return <div>{rawErrors}{totalItems}</div>;',
          '}',
          'function helper({ rawErrors }) { return rawErrors; }',
        ]),
      ).toEqual([
        'possible key-rename-handlers-are-optional 3',
        'possible display-label-raw-errors-hide-label-deprecated 4',
        'possible array-item-templates-lose-total-items 4',
      ]);
    });

    it('reads a forwardRef() render function, which takes the ref beside its props', () => {
      expect(
        reports([
          "import { forwardRef } from 'react';",
          "import Form from '@rjsf/core';",
          'const Custom = forwardRef((props, ref) => <i ref={ref}>{props.rawErrors}</i>);',
        ]),
      ).toEqual(['possible display-label-raw-errors-hide-label-deprecated 3']);
    });
  });

  describe('utils', () => {
    it('flags definitions and globalOptions read from getUiOptions(), required given globals, and getDisplayLabel', () => {
      expect(
        reports([
          "import { getDisplayLabel, getUiOptions } from '@rjsf/utils';",
          'const options = getUiOptions(uiSchema, globals);',
          'use(options.required, options.title);',
          'use(getUiOptions(uiSchema).globalOptions, getUiOptions(uiSchema).required);',
          'schemaUtils.getDisplayLabel(schema, uiSchema);',
        ]),
      ).toEqual([
        'flagged display-label-raw-errors-hide-label-deprecated 1',
        'possible get-ui-options-returns-field-options-alone 3',
        'flagged get-ui-options-returns-field-options-alone 4',
        'possible display-label-raw-errors-hide-label-deprecated 5',
      ]);
    });

    it('reads getUiOptions() and getDisplayLabel imported from a deep path', () => {
      expect(
        reports([
          "import { getUiOptions } from '@rjsf/utils/lib/getUiOptions';",
          "import { getDisplayLabel } from '@rjsf/utils/lib/schema/getDisplayLabel';",
          'use(getUiOptions(uiSchema).definitions);',
        ]),
      ).toEqual([
        'flagged display-label-raw-errors-hide-label-deprecated 2',
        'flagged get-ui-options-returns-field-options-alone 3',
      ]);
    });

    it('flags getDisplayLabel default-imported from v6’s deep module', () => {
      expect(
        reports([
          "import getDisplayLabel from '@rjsf/utils/lib/schema/getDisplayLabel';",
          'getDisplayLabel(v, schema);',
        ]),
      ).toEqual(['flagged display-label-raw-errors-hide-label-deprecated 1']);
    });

    it('reads getUiOptions() through a namespace import', () => {
      expect(reports(["import * as U from '@rjsf/utils';", 'use(U.getUiOptions(uiSchema).definitions);'])).toEqual([
        'flagged get-ui-options-returns-field-options-alone 2',
      ]);
    });

    it('flags required and globalOptions destructured from getUiOptions()', () => {
      expect(
        reports([
          "import { getUiOptions } from '@rjsf/utils';",
          'const { required, title, globalOptions } = getUiOptions(uiSchema, registry.globalUiOptions);',
        ]),
      ).toEqual([
        'possible get-ui-options-returns-field-options-alone 2',
        'flagged get-ui-options-returns-field-options-alone 2',
      ]);
    });

    it('reports a read of ui:globalOptions from a uiSchema, and leaves a write of it', () => {
      expect(
        reports([
          "import Form from '@rjsf/core';",
          "use(uiSchema['ui:globalOptions']);",
          "uiSchema['ui:globalOptions'] = { label: false };",
        ]),
      ).toEqual(['possible layout-grid-cells-read-globals-from-registry 2']);
    });
  });
});
