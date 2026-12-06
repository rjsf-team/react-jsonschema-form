import type { RJSFSchema } from '@rjsf/utils';
import { userEvent } from '@testing-library/user-event';

import { createFormComponent, elementOf, errorListMessages } from './testUtils.tsx';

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

  it("offers the then's enum as it lists it, which its ui:enumNames name by position", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' }, size: { type: 'string', enum: ['S', 'M', 'L'] } },
      ...whenBig,
      then: { properties: { size: { enum: ['L', 'M', 'XL'] } } },
    };
    const uiSchema = { size: { 'ui:enumNames': ['Large', 'Medium', 'Extra large'] } };
    const { node } = createFormComponent({ schema, uiSchema, formData: { kind: 'big' } });
    const offered = [...node.querySelectorAll('#root_size option')].map((option) => option.textContent);
    expect(offered.filter((text) => text !== '')).toEqual(['Large', 'Medium', 'Extra large']);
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
