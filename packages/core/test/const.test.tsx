import type { RJSFSchema } from '@rjsf/utils';
import { userEvent } from '@testing-library/user-event';

import {
  createFormComponent,
  elementOf,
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

  it("should keep an object const's value over a property's own const after a change elsewhere under constAsDefaults: 'always' (#6154)", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['p'],
      properties: {
        s: { type: 'string' },
        p: { type: 'object', properties: { k: { const: 'b' } }, const: { k: 'a' } },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      defaultFormStateBehavior: { constAsDefaults: 'always' },
    });

    await user.type(elementOf(node, 'input#root_s'), 'x');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ s: 'x', p: { k: 'a' } });
  });

  // Typed, since a select offers no option its `const` rejects (#6192)
  it("should put back a property's own const over another value typed into it where the object's const gives the same value under constAsDefaults: 'always' (#6154)", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['p'],
      properties: {
        p: {
          type: 'object',
          const: { k: 'b' },
          properties: { k: { type: 'string', const: 'b', oneOf: [{ const: 'b' }, { const: 'c' }] } },
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: { p: { k: { 'ui:widget': 'text' } } },
      defaultFormStateBehavior: { constAsDefaults: 'always' },
    });

    await user.type(elementOf(node, 'input#root_p_k'), 'c');

    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { k: 'b' } });
    expect(elementOf(node, 'input#root_p_k')).toHaveValue('b');
  });
});
