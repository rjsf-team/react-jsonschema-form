import type { RJSFSchema } from '@rjsf/utils';
import { userEvent } from '@testing-library/user-event';

import {
  createFormComponent,
  errorListMessages,
  expectToHaveBeenCalledWithFormData,
  submitForm,
} from './testUtils.tsx';

const user = userEvent.setup();

describe('const', () => {
  it('should render a schema that uses const with a string value', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { const: 'bar' },
      },
    };

    const { node } = createFormComponent({
      schema,
    });

    expect(node.querySelector('input#root_foo')).not.toBeNull();
  });

  it('should render a schema that uses const with a number value', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { const: 123 },
      },
    };

    const { node } = createFormComponent({
      schema,
    });

    expect(node.querySelector('input#root_foo')).not.toBeNull();
  });

  it('should render a schema that uses const with a boolean value', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        foo: { const: true },
      },
    };

    const { node } = createFormComponent({
      schema,
    });

    expect(node.querySelector("input#root_foo[type='checkbox']")).not.toBeNull();
  });

  it.each([
    ['beside a parent default', { default: { x: { a: 2 } } }],
    ['without a parent default', {}],
  ])('should submit an object const declaring no properties as the const %s', async (_, parent) => {
    const schema: RJSFSchema = {
      type: 'object',
      ...parent,
      properties: { x: { type: 'object', const: { a: 2 } } },
    };
    const { node, onSubmit } = createFormComponent({ schema });

    await submitForm(node, user);

    expect(errorListMessages(node)).toEqual([]);
    expectToHaveBeenCalledWithFormData(onSubmit, { x: { a: 2 } }, true);
  });

  it('should submit an object const without the default of a key only the branch its value picks declares (#6110)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['p'],
      properties: {
        p: {
          type: 'object',
          const: { k: 'a' },
          properties: { k: { type: 'string' } },
          if: { properties: { k: { const: 'b' } } },
          else: { properties: { other: { type: 'string', default: 'O' } } },
        },
      },
    };
    const { node, onSubmit } = createFormComponent({ schema });

    await submitForm(node, user);

    expect(errorListMessages(node)).toEqual([]);
    expectToHaveBeenCalledWithFormData(onSubmit, { p: { k: 'a' } }, true);
  });
});
