import type { RJSFSchema } from '@rjsf/utils';
import { userEvent } from '@testing-library/user-event';

import { createFormComponent, elementOf, errorListMessages, expectToHaveBeenCalledWithFormData } from './testUtils.tsx';

const user = userEvent.setup();

const whenBig = { if: { properties: { kind: { const: 'big' } }, required: ['kind'] } };

describe('a field under a then that declares a keyword of its own again', () => {
  it('keeps the stricter bound, so live validation reports what a submit would', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, seats: { type: 'integer', minimum: 1, maximum: 10 } },
      ...whenBig,
      then: { properties: { seats: { maximum: 500 } } },
    };
    const { node } = createFormComponent({ schema, formData: { kind: 'big' }, liveValidate: 'onChange' });
    await user.type(elementOf(node, '#root_seats'), '200');
    expect(errorListMessages(node)).toEqual(['.seats must be <= 10']);
  });

  it('keeps the multipleOf of both, so live validation rejects a value a submit would', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, seats: { type: 'integer', multipleOf: 2 } },
      ...whenBig,
      then: { properties: { seats: { multipleOf: 3 } } },
    };
    const { node } = createFormComponent({ schema, formData: { kind: 'big' }, liveValidate: 'onChange' });
    await user.type(elementOf(node, '#root_seats'), '9');
    expect(errorListMessages(node)).toEqual(['.seats must be multiple of 6']);
  });

  it('keeps the pattern of both as each is written, so live validation reports each as a submit does', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, code: { type: 'string', pattern: '^a' } },
      ...whenBig,
      then: { properties: { code: { pattern: 'b$' } } },
    };
    const { node } = createFormComponent({ schema, formData: { kind: 'big' }, liveValidate: 'onChange' });
    await user.type(elementOf(node, '#root_code'), 'x');
    expect(errorListMessages(node)).toEqual(['.code must match pattern "b$"', '.code must match pattern "^a"']);
  });

  it("offers the then's enum as it lists it, each value under the ui:enumNames entry at its position", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, size: { type: 'string', enum: ['S', 'M', 'L'] } },
      ...whenBig,
      then: { properties: { size: { enum: ['L', 'M', 'XL'] } } },
    };
    const uiSchema = { size: { 'ui:enumNames': ['Large', 'Medium', 'Extra large'] } };
    const { node, onChange } = createFormComponent({ schema, uiSchema, formData: { kind: 'big' } });
    const select = elementOf(node, '#root_size');
    await user.selectOptions(select, 'Large');
    expectToHaveBeenCalledWithFormData(onChange, { kind: 'big', size: 'L' }, 'root_size');
    await user.selectOptions(select, 'Extra large');
    expectToHaveBeenCalledWithFormData(onChange, { kind: 'big', size: 'XL' }, 'root_size');
  });

  it("renders each row of an array from what the field's items and a then's tuple both declare for it", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, list: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } } },
      ...whenBig,
      then: { properties: { list: { items: [{ title: 'First' }], additionalItems: { title: 'Extra' } } } },
    };
    const { node } = createFormComponent({ schema, formData: { kind: 'big', list: ['a', 'b'] } });
    const rows = ['#root_list_0', '#root_list_1'].map((id) => elementOf(node, id));
    expect(rows.map((row) => row.tagName)).toEqual(['SELECT', 'SELECT']);
    const labels = rows.map((row) => node.querySelector(`label[for="${row.id}"]`));
    expect(labels[0]).toHaveTextContent(/^First/);
    expect(labels[1]).toHaveTextContent(/^Extra/);
  });

  it("takes the then's title and default", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, note: { type: 'string', title: 'Note' } },
      ...whenBig,
      then: { properties: { note: { title: 'Big note', default: 'big' } } },
    };
    const { node } = createFormComponent({ schema, formData: { kind: 'big' } });
    expect(node.querySelector('label[for="root_note"]')).toHaveTextContent('Big note');
    expect(elementOf(node, '#root_note')).toHaveValue('big');
  });
});

describe("an array option whose items names another $ref than the field's", () => {
  it("labels each row by the option's annotations, its fields the field's first, as a then's rows are", () => {
    const schema: RJSFSchema = {
      definitions: {
        base: { type: 'object', title: 'Base', properties: { name: { type: 'string', title: 'Name' } } },
        extra: { type: 'object', title: 'Extra', properties: { zip: { type: 'string', title: 'Zip' } } },
      },
      type: 'object',
      properties: {
        list: {
          type: 'array',
          items: { $ref: '#/definitions/base' },
          anyOf: [{ items: { $ref: '#/definitions/extra' } }],
        },
      },
    };
    const { node } = createFormComponent({ schema, formData: { list: [{}] } });
    expect([...node.querySelectorAll('legend')].map((legend) => legend.textContent)).toEqual(['Extra*']);
    expect([...node.querySelectorAll('input')].map((input) => input.id)).toEqual([
      'root_list_0_name',
      'root_list_0_zip',
    ]);
  });
});
