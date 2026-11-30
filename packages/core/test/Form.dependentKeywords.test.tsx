import type { RJSFSchema } from '@rjsf/utils';
import validator, { customizeValidator } from '@rjsf/validator-ajv8';
import { userEvent } from '@testing-library/user-event';
import { Ajv2020 } from 'ajv/dist/2020.js';

import { createFormComponent, errorListMessages, input, submitForm } from './testUtils.tsx';

const user = userEvent.setup();

// The draft-07 validator ignores both keywords and the 2020-12 one applies them: the form reads them either way
describe.each([
  ['the draft-07 validator', validator],
  ['a 2020-12 validator', customizeValidator({ AjvClass: Ajv2020 })],
])('dependentRequired and dependentSchemas under %s (#2241)', (_, dialectValidator) => {
  const string = { type: 'string' } as const;

  it.each<[string, RJSFSchema]>([
    ['dependencies', { dependencies: { a: ['b'] } }],
    ['dependentRequired', { dependentRequired: { a: ['b'] } }],
  ])('marks a field %s lists as required once the key has a value', async (_keyword, dependent) => {
    const schema: RJSFSchema = { type: 'object', properties: { a: string, b: string }, ...dependent };
    const { container } = createFormComponent({ schema }, dialectValidator);
    expect(input(container, 'root_b')).not.toBeRequired();

    await user.type(input(container, 'root_a'), 'x');

    expect(input(container, 'root_b')).toBeRequired();
  });

  it.each<[string, (entry: RJSFSchema) => RJSFSchema]>([
    ['dependencies', (entry) => ({ dependencies: { a: entry } })],
    ['dependentSchemas', (entry) => ({ dependentSchemas: { a: entry } })],
  ])('renders, fills and submits a field a %s schema declares and requires', async (_keyword, dependent) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: string },
      ...dependent({ properties: { b: { type: 'string', default: 'B' } }, required: ['b'] }),
    };
    const { container, node, onSubmit, onError } = createFormComponent({ schema }, dialectValidator);
    expect(container.querySelector('#root_b')).toBeNull();

    await user.type(input(container, 'root_a'), 'x');

    expect(input(container, 'root_b')).toHaveValue('B');
    expect(input(container, 'root_b')).toBeRequired();
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { a: 'x', b: 'B' } }),
      expect.anything(),
    );
  });

  it('applies both a list and a schema written for one key', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: string, b: string },
      dependentRequired: { a: ['b'] },
      dependentSchemas: { a: { properties: { c: string } } },
    };
    const { container } = createFormComponent({ schema }, dialectValidator);
    expect(container.querySelector('#root_c')).toBeNull();

    await user.type(input(container, 'root_a'), 'x');

    expect(input(container, 'root_b')).toBeRequired();
    expect(input(container, 'root_c')).not.toBeRequired();
  });

  it('applies a key both dependencies and dependentSchemas name from each', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: string },
      dependencies: { a: { properties: { b: string } } },
      dependentSchemas: { a: { properties: { c: string } } },
    };
    const { container } = createFormComponent({ schema }, dialectValidator);

    await user.type(input(container, 'root_a'), 'x');

    expect(input(container, 'root_b')).toBeInTheDocument();
    expect(input(container, 'root_c')).toBeInTheDocument();
  });

  it.each<[string, (entry: RJSFSchema) => RJSFSchema]>([
    ['dependencies', (entry) => ({ dependencies: { pets: entry } })],
    ['dependentSchemas', (entry) => ({ dependentSchemas: { pets: entry } })],
  ])('follows a dynamic oneOf dependency written as %s', async (_keyword, dependent) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { pets: { type: 'string', enum: ['No', 'One', 'More'], default: 'No' } },
      ...dependent({
        oneOf: [
          { properties: { pets: { enum: ['No'] } } },
          { properties: { pets: { enum: ['One'] }, age: { type: 'number', default: 3 } }, required: ['age'] },
          { properties: { pets: { enum: ['More'] }, rehome: { type: 'boolean' } }, required: ['rehome'] },
        ],
      }),
    };
    const { container, node, onSubmit, onError, getFormData } = createFormComponent({ schema }, dialectValidator);
    expect(container.querySelector('#root_age')).toBeNull();
    expect(container.querySelector('#root_rehome')).toBeNull();
    expect(container.querySelector('#root__oneof_select')).toBeNull();

    await user.selectOptions(container.querySelector('#root_pets') ?? node, 'One');

    expect(input(container, 'root_age')).toHaveValue('3');
    expect(input(container, 'root_age')).toBeRequired();
    expect(container.querySelector('#root_rehome')).toBeNull();
    expect(getFormData()).toEqual({ pets: 'One', age: 3 });

    await user.selectOptions(container.querySelector('#root_pets') ?? node, 'More');

    expect(container.querySelector('#root_age')).toBeNull();
    expect(input(container, 'root_rehome')).toBeInTheDocument();
    expect(getFormData()).toEqual({ pets: 'More', rehome: false });

    await user.selectOptions(container.querySelector('#root_pets') ?? node, 'One');
    await submitForm(node, user);
    expect(errorListMessages(node)).toEqual([]);
    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { pets: 'One', age: 3 } }),
      expect.anything(),
    );
  });

  it('drops the data of a field a dependentSchemas schema declared once its key is cleared, with omitExtraData', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: string },
      dependentSchemas: { a: { properties: { b: string } } },
    };
    const { container, node, onSubmit } = createFormComponent(
      { schema, omitExtraData: true, initialFormData: { a: 'x', b: 'kept' } },
      dialectValidator,
    );
    expect(input(container, 'root_b')).toHaveValue('kept');
    await submitForm(node, user);
    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { a: 'x', b: 'kept' } }),
      expect.anything(),
    );

    await user.clear(input(container, 'root_a'));

    expect(container.querySelector('#root_b')).toBeNull();
    await submitForm(node, user);
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ formData: {} }), expect.anything());
  });
});
