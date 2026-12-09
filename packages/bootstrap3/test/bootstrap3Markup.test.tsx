import { generateTemplates as coreTemplates, withTheme } from '@rjsf/core';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import Form, { generateClassMap, generateTemplates, generateTheme } from '../src/index.ts';

const user = userEvent.setup();

/** The Bootstrap 3 classes a form carries, which `@rjsf/core`'s own tests stop asserting once core renders unstyled
 * markup
 */
describe('Bootstrap 3 markup', () => {
  it('styles a field, its label, help, errors and the error list', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string', title: 'Name' } },
    };
    const uiSchema: UiSchema = { name: { 'ui:help': 'Your name' } };
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    const { container } = render(<Form schema={schema} uiSchema={uiSchema} noHtml5Validate validator={validator} />);
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(container.querySelector('.form-group.has-error')).toContainElement(container.querySelector('#root_name'));
    expect(container.querySelector('label.control-label[for="root_name"]')).toHaveTextContent('Name');
    expect(container.querySelector('#root_name')).toHaveClass('form-control');
    expect(container.querySelector('.help-block')).toHaveTextContent('Your name');
    expect(container.querySelector('.rjsf-error-detail.bs-callout.bs-callout-info .text-danger')).toHaveTextContent(
      "must have required property 'Name'",
    );
    expect(container.querySelector('.panel.panel-danger.rjsf-errors .panel-heading .panel-title')).toHaveTextContent(
      'Errors',
    );
    expect(container.querySelector('.panel-danger .list-group .list-group-item.text-danger')).toHaveTextContent(
      "must have required property 'Name'",
    );
    expect(container.querySelector('button[type="submit"]')).toHaveClass('btn', 'btn-info');
  });

  it('styles the select, textarea, checkbox, checkboxes and radio widgets', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        color: { type: 'string', enum: ['red', 'green'] },
        notes: { type: 'string' },
        agree: { type: 'boolean' },
        toppings: { type: 'array', items: { type: 'string', enum: ['ham', 'egg'] }, uniqueItems: true },
        size: { type: 'string', enum: ['s', 'm'] },
      },
    };
    const uiSchema: UiSchema = {
      notes: { 'ui:widget': 'textarea' },
      toppings: { 'ui:widget': 'checkboxes', 'ui:options': { inline: true } },
      size: { 'ui:widget': 'radio', 'ui:options': { inline: true } },
    };
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    const { container } = render(<Form schema={schema} uiSchema={uiSchema} validator={validator} />);

    expect(container.querySelector('select#root_color')).toHaveClass('form-control');
    expect(container.querySelector('textarea#root_notes')).toHaveClass('form-control');
    expect(container.querySelector('#root_agree')?.closest('.checkbox')).toBeInTheDocument();
    expect(container.querySelector('#root_toppings__0')?.closest('label')).toHaveClass('checkbox-inline');
    expect(container.querySelector('#root_size__0')?.closest('label')).toHaveClass('radio-inline');
  });

  it('styles the alt date widget as an inline list with Now and Clear buttons', () => {
    const schema: RJSFSchema = { type: 'string', format: 'date' };
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    const { container } = render(<Form schema={schema} uiSchema={{ 'ui:widget': 'alt-date' }} validator={validator} />);

    expect(container.querySelector('ul.list-inline li.list-inline-item select')).toHaveClass('form-control');
    expect(container.querySelector('.rjsf-btn-now')).toHaveClass('btn', 'btn-info');
    expect(container.querySelector('.rjsf-btn-clear')).toHaveClass('btn', 'btn-warning');
  });

  it('lays an array out on the grid with glyphicon buttons', () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string' } };
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    const { container } = render(<Form schema={schema} initialFormData={['a', 'b']} validator={validator} />);

    expect(container.querySelector('.rjsf-array-item-list')).toHaveClass('row');
    expect(container.querySelector('.rjsf-array-item .col-xs-9.col-md-10.col-xl-11')).toContainElement(
      container.querySelector('.rjsf-array-item input'),
    );
    expect(
      container.querySelector('.rjsf-array-item .col-xs-3.col-md-2.col-xl-1.rjsf-array-item-toolbox .btn-group'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('.rjsf-array-item button.btn.btn-default .glyphicon.glyphicon-arrow-down'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('.rjsf-array-item button.btn.btn-danger .glyphicon.glyphicon-remove'),
    ).toBeInTheDocument();
    expect(
      container.querySelector(
        '.row > .col-xs-4.col-xs-offset-8.text-right > .btn.btn-info.rjsf-btn-add.col-xs-12 .glyphicon-plus',
      ),
    ).toBeInTheDocument();
  });

  it('keeps the native disclosure marker when Bootstrap resets summary to a block', () => {
    const { container } = render(
      <>
        <style>{'summary { display: block; }'}</style>
        {/* oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test */}
        <Form
          schema={{ type: 'array', items: { type: 'string' } }}
          uiSchema={{ 'ui:options': { showCollapseButton: true, autoCollapse: true, itemLabel: '.' } }}
          initialFormData={['Home']}
          validator={validator}
        />
      </>,
    );

    const summary = container.querySelector('summary');
    expect(summary).toHaveTextContent('Home');
    expect(summary).toHaveStyle({ display: 'list-item' });
  });

  it('keeps the disclosure marker stylesheet in the same shadow root as the items', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    const container = root.appendChild(document.createElement('div'));
    render(
      // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
      <Form
        schema={{ type: 'array', items: { type: 'string' } }}
        uiSchema={{ 'ui:options': { showCollapseButton: true } }}
        initialFormData={['Home', 'Office']}
        validator={validator}
      />,
      { container },
    );

    const markerStyles = Array.from(root.querySelectorAll('style')).filter((style) =>
      style.textContent.includes('.rjsf-bootstrap3-disclosure'),
    );
    expect(container.querySelectorAll('summary')).toHaveLength(2);
    expect(markerStyles).toHaveLength(1);
    expect(markerStyles[0]).toHaveTextContent('display: list-item');
  });

  it("adds a Form's arrayItem and arrayItemToolbox classes beside the grid classes", () => {
    const schema: RJSFSchema = { type: 'array', items: { type: 'string' } };
    const { container } = render(
      // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
      <Form
        schema={schema}
        initialFormData={['a']}
        classMap={{ arrayItem: 'my-item', arrayItemToolbox: 'my-toolbox' }}
        validator={validator}
      />,
    );

    expect(container.querySelector('.rjsf-array-item')).toHaveClass('my-item');
    expect(container.querySelector('.rjsf-array-item-toolbox')).toHaveClass('col-xs-3', 'my-toolbox');
  });

  it('lays an additional property out as a key, value and remove button row', () => {
    const schema: RJSFSchema = { type: 'object', additionalProperties: { type: 'string' } };
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    const { container } = render(<Form schema={schema} initialFormData={{ extra: 'x' }} validator={validator} />);

    const row = container.querySelector('.form-group > .row');
    expect(row?.querySelector('.col-xs-5.form-additional > .form-group > label.control-label')).toHaveTextContent(
      'extra Key',
    );
    expect(row?.querySelector('.col-xs-5.form-additional input[id$="__key"]')).toHaveClass('form-control');
    expect(row?.querySelector('.form-additional.form-group.col-xs-5 #root_extra')).toHaveClass('form-control');
    expect(
      row?.querySelector('.col-xs-2 > button.btn.btn-danger.rjsf-object-property-remove.btn-block'),
    ).toBeInTheDocument();
  });

  // Identity catches a template the theme stops supplying even where core's markup would still pass an assertion
  it("renders its own templates and buttons in place of core's, apart from core's SubmitButton", () => {
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    const own = generateTemplates();
    const core = coreTemplates();

    for (const name of [
      'ArrayFieldItemTemplate',
      'CyclicSchemaExpandTemplate',
      'OptionalDataControlsTemplate',
      'TitleFieldTemplate',
      'WrapIfAdditionalTemplate',
    ] as const) {
      expect(own[name], name).toBeDefined();
      expect(own[name], name).not.toBe(core[name]);
    }
    // Core's names, so a button the theme stops supplying fails here rather than being skipped
    const ownButtons = new Map(Object.entries(own.ButtonTemplates ?? {}));
    for (const [name, coreButton] of Object.entries(core.ButtonTemplates)) {
      const button = ownButtons.get(name);
      expect(button, name).toBeDefined();
      if (name === 'SubmitButton') {
        expect(button, name).toBe(coreButton);
      } else {
        expect(button, name).not.toBe(coreButton);
      }
    }
  });

  // Core's own map is Bootstrap 3's until it drops it, so only the map's content shows the theme carries one
  it("carries Bootstrap 3's class map", () => {
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    expect(generateClassMap()).toMatchInlineSnapshot(`
      {
        "altDateClearButton": "btn btn-warning",
        "altDateList": "list-inline",
        "altDateListItem": "list-inline-item",
        "altDateNowButton": "btn btn-info",
        "arrayFieldset": "",
        "arrayItem": "",
        "arrayItemList": "row",
        "arrayItemToolbox": "",
        "buttonIcon": "",
        "checkboxInlineLabel": "checkbox-inline",
        "checkboxInput": "",
        "checkboxLabel": "",
        "checkboxWrapper": "checkbox",
        "cyclicSchemaExpandButton": "btn btn-sm btn-warning",
        "cyclicSchemaMessage": "text-danger",
        "disabled": "disabled",
        "errorList": "panel panel-danger",
        "errorListHeading": "panel-heading",
        "errorListItem": "list-group-item text-danger",
        "errorListItems": "list-group",
        "errorListTitle": "panel-title",
        "fieldDescription": "",
        "fieldError": "text-danger",
        "fieldErrors": "bs-callout bs-callout-info",
        "fieldHelp": "help-block",
        "fieldLabel": "control-label",
        "fileInput": "form-control",
        "iconButton": "",
        "input": "form-control",
        "multiSchema": "panel panel-default panel-body",
        "multiSchemaSelector": "form-group",
        "objectFieldset": "",
        "optionalDataAddButton": "btn-sm",
        "optionalDataRemoveButton": "btn-sm",
        "radioInlineLabel": "radio-inline",
        "radioInput": "",
        "radioLabel": "",
        "radioWrapper": "radio",
        "rangeInput": "form-control",
        "rangeWrapper": "",
        "select": "form-control",
        "submitButton": "btn btn-info",
        "textarea": "form-control",
      }
    `);
  });

  it('hands a Form put together from its templates the class map generateTheme() carries, a fresh copy each call', () => {
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    expect(generateClassMap()).toEqual(generateTheme().classMap);
    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    expect(generateClassMap()).not.toBe(generateClassMap());

    // oxlint-disable-next-line typescript/no-deprecated -- the deprecated package under test
    const Composed = withTheme({ templates: generateTemplates(), classMap: generateClassMap() });
    const { container } = render(<Composed schema={{ type: 'string', title: 'Name' }} validator={validator} />);
    expect(container.querySelector('#root')).toHaveClass('form-control');
    expect(container.querySelector('label[for="root"]')).toHaveClass('control-label');
  });
});
