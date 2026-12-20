import type { RJSFSchema, RJSFValidationError, UiSchema, ValidatorType } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import { act } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import {
  createFormComponent,
  createFormRef,
  elementOf,
  errorListMessages,
  handleOf,
  submitForm,
} from './testUtils.tsx';
import type { NoValFormProps } from './testUtils.tsx';

const user = userEvent.setup();

/** The text of the label the form renders for the field with the given id, without the required marker. A checkbox's
 * label wraps its input rather than naming it */
function renderedLabel(node: Element, id: string): string {
  const label = node.querySelector(`label[for="${id}"]`) ?? node.querySelector(`#${id}`)?.closest('label');
  if (!label) {
    throw new Error(`No label is rendered for #${id}`);
  }
  return (label.textContent ?? '').replace(/\*$/, '');
}

/** Renders the form, submits it and returns the errors it hands `onError` */
async function submittedErrors(props: Omit<NoValFormProps, 'onError'>, validator?: ValidatorType) {
  const onError = vi.fn<(errors: RJSFValidationError[]) => void>();
  const { node } = createFormComponent({ ...props, onError }, validator);
  await submitForm(node, user);
  expect(onError).toHaveBeenCalledTimes(1);
  return { node, errors: onError.mock.lastCall?.[0] ?? [] };
}

const field = (schema: RJSFSchema): RJSFSchema => ({ type: 'object', properties: { p: schema } });

// The expected titles aren't written by hand: each is the label the form renders for the error's field
describe('an error is titled by the label the form renders for its field', () => {
  it.each<[string, RJSFSchema, unknown, UiSchema | undefined, string, string]>([
    [
      "a field's own title beside an allOf entry's",
      field({ title: 'Field', allOf: [{ title: 'Branch', type: 'string' }] }),
      { p: 1 },
      undefined,
      '.p',
      'root_p',
    ],
    [
      "an allOf entry's title where the field has none",
      field({ allOf: [{ title: 'Branch', type: 'string' }] }),
      { p: 1 },
      undefined,
      '.p',
      'root_p',
    ],
    [
      "a then's title where the field has none",
      field({ type: 'number', if: { type: 'number' }, then: { title: 'Branch', minimum: 5 } }),
      { p: 1 },
      undefined,
      '.p',
      'root_p',
    ],
    [
      "a field's own title beside its $ref target's",
      { $defs: { D: { title: 'Definition', type: 'string' } }, ...field({ title: 'Field', $ref: '#/$defs/D' }) },
      { p: 1 },
      undefined,
      '.p',
      'root_p',
    ],
    [
      "the title a parent's then redeclares a property with",
      {
        type: 'object',
        properties: { x: { type: 'string' }, p: { title: 'Field', type: 'number' } },
        if: { required: ['x'] },
        then: { properties: { p: { title: 'Branch', minimum: 5 } } },
      },
      { x: 'on', p: 1 },
      undefined,
      '.p',
      'root_p',
    ],
    [
      "an array item's ui:title under items",
      {
        type: 'object',
        properties: {
          arr: {
            type: 'array',
            items: { type: 'object', properties: { name: { type: 'string', title: 'Name', minLength: 3 } } },
          },
        },
      },
      { arr: [{ name: 'x' }] },
      { arr: { items: { name: { 'ui:title': 'Item name' } } } },
      '.arr.0.name',
      'root_arr_0_name',
    ],
    [
      'a property of the oneOf option the data picks',
      field({
        type: 'object',
        oneOf: [
          { title: 'A', properties: { a: { type: 'string', title: 'Aa' } }, required: ['a'] },
          { title: 'B', properties: { b: { type: 'number', title: 'Bb', minimum: 5 } }, required: ['b'] },
        ],
      }),
      { p: { b: 1 } },
      undefined,
      '.p.b',
      'root_p_b',
    ],
    [
      "a draft-07 tuple item's $ref target title",
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        definitions: { N: { title: 'Num', type: 'number', minimum: 5 } },
        type: 'object',
        properties: { t: { type: 'array', items: [{ $ref: '#/definitions/N' }] } },
      },
      { t: [1] },
      undefined,
      '.t.0',
      'root_t_0',
    ],
    [
      "a property's own title where a then redeclares it as an untitled $ref",
      {
        $defs: {
          Short: { type: 'string', minLength: 3 },
          T: {
            type: 'object',
            properties: { k: { type: 'string' }, n: { type: 'string', title: 'N' } },
            if: { required: ['k'] },
            then: { properties: { n: { $ref: '#/$defs/Short' } } },
          },
        },
        type: 'object',
        properties: { a: { $ref: '#/$defs/T' } },
      },
      { a: { k: 'on', n: 'a' } },
      undefined,
      '.a.n',
      'root_a_n',
    ],
    [
      "the title an array hands an untitled item, from the array's title over its ui:title",
      {
        type: 'object',
        properties: { tags: { type: 'array', title: 'Tags', items: { type: 'string', minLength: 3 } } },
      },
      { tags: ['x'] },
      { tags: { 'ui:title': 'Tags ui' } },
      '.tags.0',
      'root_tags_0',
    ],
    [
      'the title an untitled array item hands an untitled item of its own',
      {
        type: 'object',
        properties: {
          m: { type: 'array', title: 'M', items: { type: 'array', items: { type: 'string', minLength: 3 } } },
        },
      },
      { m: [['abc', 'x']] },
      undefined,
      '.m.0.1',
      'root_m_0_1',
    ],
    [
      'the title a fixed array hands an untitled position',
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: { t: { type: 'array', title: 'T', items: [{ type: 'string' }, { type: 'number', minimum: 5 }] } },
      },
      { t: ['a', 1] },
      undefined,
      '.t.1',
      'root_t_1',
    ],
    [
      "the ui:title a function-form uiSchema.items gives an item's field for its data",
      {
        type: 'object',
        properties: {
          arr: {
            type: 'array',
            items: { type: 'object', properties: { name: { type: 'string', minLength: 3 } } },
          },
        },
      },
      { arr: [{ name: 'x' }] },
      { arr: { items: (item: unknown) => ({ name: { 'ui:title': `Name of ${JSON.stringify(item)}` } }) } },
      '.arr.0.name',
      'root_arr_0_name',
    ],
    [
      'the ui:title a ui:definitions entry gives a property of the field whose $ref names it',
      {
        definitions: {
          address: { type: 'object', properties: { city: { type: 'string', minLength: 3 } }, required: ['city'] },
        },
        type: 'object',
        properties: { billing: { $ref: '#/definitions/address' } },
      },
      { billing: { city: 'x' } },
      { 'ui:definitions': { '#/definitions/address': { city: { 'ui:title': 'City' } } } },
      '.billing.city',
      'root_billing_city',
    ],
    [
      'the ui:title a ui:definitions entry gives the field whose $ref names it',
      { definitions: { short: { type: 'string', minLength: 3 } }, ...field({ $ref: '#/definitions/short' }) },
      { p: 'x' },
      { 'ui:definitions': { '#/definitions/short': { 'ui:title': 'Short' } } },
      '.p',
      'root_p',
    ],
    [
      'the ui:title a ui:definitions entry gives a property of the oneOf option whose $ref names it',
      {
        definitions: {
          a: { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] },
          b: { type: 'object', properties: { b: { type: 'number', minimum: 5 } }, required: ['b'] },
        },
        ...field({ type: 'object', oneOf: [{ $ref: '#/definitions/a' }, { $ref: '#/definitions/b' }] }),
      },
      { p: { b: 1 } },
      { 'ui:definitions': { '#/definitions/b': { b: { 'ui:title': 'Bee' } } } },
      '.p.b',
      'root_p_b',
    ],
  ])('takes %s', async (_, schema, initialFormData, uiSchema, property, id) => {
    const submitted = await submittedErrors({ schema, initialFormData, uiSchema, noHtml5Validate: true });
    const { node } = submitted;
    const errors = submitted.errors.filter((error) => error.property === property);
    expect(errors).not.toEqual([]);
    const label = renderedLabel(node, id);
    expect(label).not.toBe('');
    expect(errors.map((error) => error.title)).toEqual(errors.map(() => label));
  });
});

describe("an error on the root is titled by the root's label where the form renders it as one labelled field", () => {
  it.each<[string, RJSFSchema, unknown, UiSchema?]>([
    ['a string', { type: 'string', title: 'Name', minLength: 3 }, 'x'],
    ['a number', { type: 'number', title: 'Num', minimum: 5 }, 1],
    ['a boolean', { type: 'boolean', title: 'Flag', const: true }, false],
    [
      'a multi-select',
      { type: 'array', title: 'Tags', items: { type: 'string', enum: ['a', 'b'] }, uniqueItems: true, minItems: 2 },
      [],
    ],
    [
      "a type list's string, holding a string, by the widget it names",
      { type: ['object', 'string'], title: 'Value', minLength: 3 },
      'x',
      { 'ui:widget': 'textarea' },
    ],
  ])('takes the label of %s', async (_, schema, initialFormData, uiSchema) => {
    const submitted = await submittedErrors({ schema, uiSchema, initialFormData, noHtml5Validate: true });
    const errors = submitted.errors.filter((error) => error.property === '');
    expect(errors).not.toEqual([]);
    const label = renderedLabel(submitted.node, 'root');
    expect(label).not.toBe('');
    expect(errors.map((error) => error.title)).toEqual(errors.map(() => label));
  });

  it.each<[string, RJSFSchema, unknown, UiSchema?]>([
    ['an object', { type: 'object', title: 'Form', minProperties: 2 }, {}],
    ['an array', { type: 'array', title: 'List', items: { type: 'string' }, minItems: 2 }, []],
    [
      "a type list's object, holding an object, for which it drops another type's widget",
      { type: ['object', 'string'], title: 'Value', maxProperties: 0 },
      { a: 1 },
      { 'ui:widget': 'textarea' },
    ],
    [
      "a type list's array, holding an array, for which it drops another type's widget",
      { type: ['array', 'string'], title: 'List', items: { type: 'string' }, minItems: 2 },
      ['a'],
      { 'ui:widget': 'textarea' },
    ],
    [
      "a type list's object, which keeps its fields while it holds a constant only a branch of its if lists",
      {
        type: ['object', 'string'],
        title: 'Value',
        properties: { k: { type: 'string' } },
        maxProperties: 0,
        if: { required: ['k'] },
        then: { enum: [{ k: 'a' }] },
      },
      { k: 'a' },
    ],
  ])(
    'takes no title for %s, whose title heads its fields rather than labelling one',
    async (_, schema, initialFormData, uiSchema) => {
      const submitted = await submittedErrors({ schema, uiSchema, initialFormData, noHtml5Validate: true });
      const errors = submitted.errors.filter((error) => error.property === '');
      expect(errors).not.toEqual([]);
      expect(submitted.node.querySelector('label[for="root"]')).toBeNull();
      expect(errors.map((error) => error.title)).toEqual(errors.map(() => ''));
    },
  );
});

describe('an error is titled by what only the form knows of its field', () => {
  const option = (title: string, name: string): RJSFSchema => ({
    title,
    type: 'object',
    properties: { n: { type: 'string', title: name, minLength: 5 } },
    required: ['n'],
  });

  it('takes the label of the option the user picked where the data matches another as well', async () => {
    const onError = vi.fn<(errors: RJSFValidationError[]) => void>();
    const { node } = createFormComponent({
      schema: { type: 'object', properties: { o: { oneOf: [option('A', 'Name A'), option('B', 'Name B')] } } },
      noHtml5Validate: true,
      onError,
    });
    await user.selectOptions(elementOf(node, '#root_o__oneof_select'), 'B');
    await user.type(elementOf(node, '#root_o_n'), 'x');
    await submitForm(node, user);
    const errors = (onError.mock.lastCall?.[0] ?? []).filter((error) => error.property === '.o.n');
    expect(errors).not.toEqual([]);
    expect(renderedLabel(node, 'root_o_n')).toBe('Name B');
    expect(errors.map((error) => error.title)).toEqual(errors.map(() => 'Name B'));
    expect(errors.map((error) => error.stack)).toEqual(errors.map((error) => `'Name B' ${error.message}`));
  });

  it("takes the title the form's customMergeAllOf keeps", async () => {
    const customMergeAllOf = (schema: RJSFSchema): RJSFSchema => {
      const { allOf = [], ...rest } = schema;
      return Object.assign({}, rest, ...allOf) as RJSFSchema;
    };
    const { node, errors } = await submittedErrors({
      schema: field({ type: 'string', minLength: 5, allOf: [{ title: 'One' }, { title: 'Two' }] }),
      initialFormData: { p: 'x' },
      customMergeAllOf,
      noHtml5Validate: true,
    });
    const named = errors.filter((error) => error.property === '.p');
    expect(named).not.toEqual([]);
    expect(renderedLabel(node, 'root_p')).toBe('Two');
    expect(named.map((error) => error.title)).toEqual(named.map(() => 'Two'));
  });

  it('takes the ui:title a function items uiSchema reads off the formContext', async () => {
    const { node, errors } = await submittedErrors({
      schema: {
        type: 'object',
        properties: {
          arr: { type: 'array', items: { type: 'object', properties: { name: { type: 'string', minLength: 3 } } } },
        },
      },
      initialFormData: { arr: [{ name: 'x' }] },
      formContext: { label: 'From context' },
      uiSchema: {
        arr: {
          items: (_item: unknown, _index: number, formContext?: { label: string }) => ({
            name: { 'ui:title': formContext?.label },
          }),
        },
      },
      noHtml5Validate: true,
    });
    const named = errors.filter((error) => error.property === '.arr.0.name');
    expect(named).not.toEqual([]);
    expect(renderedLabel(node, 'root_arr_0_name')).toBe('From context');
    expect(named.map((error) => error.title)).toEqual(named.map(() => 'From context'));
  });

  it('takes no title for a root a widget the form registers under a built-in alias leaves an object', async () => {
    const { node, errors } = await submittedErrors({
      schema: { type: ['object', 'string'], title: 'Value', minLength: 3 },
      initialFormData: 'x',
      uiSchema: { 'ui:widget': 'textarea' },
      widgets: { textarea: () => null },
      noHtml5Validate: true,
    });
    const named = errors.filter((error) => error.property === '');
    expect(named).not.toEqual([]);
    expect(node.querySelector('label[for="root"]')).toBeNull();
    expect(named.map((error) => error.title)).toEqual(named.map(() => ''));
  });

  it('takes the label of the option shown where additionalPropertiesWhenAbsent lets the options take any key', async () => {
    const { node, errors } = await submittedErrors({
      schema: {
        type: 'object',
        properties: {
          o: {
            oneOf: [
              { title: 'A', type: 'object', properties: { n: { type: 'string', title: 'Name A', minLength: 5 } } },
              {
                title: 'B',
                type: 'object',
                properties: { n: { type: 'string', title: 'Name B', minLength: 5 }, z: { type: 'number' } },
              },
            ],
          },
        },
      },
      initialFormData: { o: { n: 'x', z: 1 } },
      additionalPropertiesWhenAbsent: 'allow',
      noHtml5Validate: true,
    });
    const named = errors.filter((error) => error.property === '.o.n');
    expect(named).not.toEqual([]);
    const label = renderedLabel(node, 'root_o_n');
    expect(named.map((error) => error.title)).toEqual(named.map(() => label));
  });

  it('takes the ui:title a function items uiSchema reads off the data the form shows, not a copy the validator coerced', async () => {
    const { node, errors } = await submittedErrors(
      {
        schema: {
          type: 'object',
          properties: {
            arr: {
              type: 'array',
              items: {
                type: 'object',
                properties: { count: { type: 'number' }, name: { type: 'string', minLength: 3 } },
              },
            },
          },
        },
        initialFormData: { arr: [{ count: '1', name: 'x' }] },
        uiSchema: {
          arr: { items: (item: { count?: unknown }) => ({ name: { 'ui:title': `Name of a ${typeof item.count}` } }) },
        },
        noHtml5Validate: true,
      },
      customizeValidator({ ajvOptionsOverrides: { coerceTypes: true } }),
    );
    const named = errors.filter((error) => error.property === '.arr.0.name');
    expect(named).not.toEqual([]);
    expect(renderedLabel(node, 'root_arr_0_name')).toBe('Name of a string');
    expect(named.map((error) => error.title)).toEqual(named.map(() => 'Name of a string'));
  });
});

describe('an error is titled by the data the form shows where extra data is omitted from the copy it validates', () => {
  const props: Omit<NoValFormProps, 'onError'> = {
    schema: {
      type: 'object',
      properties: {
        arr: { type: 'array', items: { type: 'object', properties: { name: { type: 'string', minLength: 3 } } } },
      },
    },
    initialFormData: { arr: [{ name: 'x', label: 'From data' }] },
    uiSchema: { arr: { items: (item?: { label?: string }) => ({ name: { 'ui:title': item?.label } }) } },
    omitExtraData: true,
    noHtml5Validate: true,
  };
  const expected = ["'From data' must NOT have fewer than 3 characters"];

  it('on a submit', async () => {
    const { node } = await submittedErrors(props);
    expect(renderedLabel(node, 'root_arr_0_name')).toBe('From data');
    expect(errorListMessages(node)).toEqual(expected);
  });

  it('on validateForm()', () => {
    const ref = createFormRef();
    const { node } = createFormComponent({ ...props, ref });
    act(() => {
      handleOf(ref).validateForm();
    });
    expect(renderedLabel(node, 'root_arr_0_name')).toBe('From data');
    expect(errorListMessages(node)).toEqual(expected);
  });

  // The blur commits the omitted data, so the field is labelled without the extra key, and so is its error
  it("on a blur with liveOmit: 'onBlur', by the data it commits", async () => {
    const { node } = createFormComponent({ ...props, liveValidate: 'onBlur', liveOmit: 'onBlur' });
    await user.click(elementOf(node, '#root_arr_0_name'));
    await user.tab();
    expect(renderedLabel(node, 'root_arr_0_name')).toBe('name');
    expect(errorListMessages(node)).toEqual(['.arr.0.name must NOT have fewer than 3 characters']);
  });
});
