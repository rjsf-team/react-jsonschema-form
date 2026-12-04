import { useMemo, useState } from 'react';
import {
  createSchemaUtils,
  fieldPathToList,
  getRenderedOptionSchema,
  isPlainObject,
  mergeSchemas,
  ROOT_FIELD_PATH,
  setByPath,
  toFieldPath,
} from '@rjsf/utils';
import type {
  CustomMergeAllOf,
  CustomValidator,
  DefaultFormStateBehavior,
  FieldProps,
  RegistryFieldsType,
  RJSFSchema,
  UiSchema,
} from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Ajv2020 } from 'ajv/dist/2020.js';

import { useShownOptionBeside } from '../src/components/fields/ShownOptionContext.ts';
import { MultiSchemaField, useOptionSelection } from '../src/index.ts';
import type { FormRef } from '../src/index.ts';
import { getTestRegistry } from '../src/testing.ts';
import {
  AcceptingParent,
  createFormComponent,
  createFormRef,
  elementOf,
  errorListMessages,
  expectToHaveBeenCalledWithFormData,
  getSelectedOptionValue,
  handleOf,
  submitForm,
} from './testUtils.tsx';

const user = userEvent.setup();

const ids = (node: ParentNode, selector = '[id]') => [...node.querySelectorAll(selector)].map((element) => element.id);

function selectOf(node: ParentNode, id: string) {
  const select = node.querySelector(`#${id}`);
  if (!(select instanceof HTMLSelectElement)) {
    throw new Error(`There is no select #${id}`);
  }
  return select;
}

/** An `AnyOfField` that switches between the first two options without changing the data */
function FirstOrSecond({ fieldPath, formData, options, registry, onChange }: FieldProps & { options: RJSFSchema[] }) {
  const { selectedOption, selectOption } = useOptionSelection(registry, fieldPath, options, formData);
  return (
    <button
      id='switch'
      type='button'
      onClick={() => {
        selectOption(1 - selectedOption);
        onChange(formData, fieldPath);
      }}
    >
      {selectedOption}
    </button>
  );
}

describe('option selection as form state', () => {
  it('renders a key the selected option declares once, and nothing for it once a switch discards its value (#5461)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      unevaluatedProperties: { type: 'string' },
      anyOf: [
        { title: 'A', properties: { a: { type: 'string' } } },
        { title: 'B', properties: { a: { type: 'string' }, b: { type: 'number' } } },
      ],
    };
    const { node, onChange } = createFormComponent({ schema, initialFormData: { a: 'x', b: 2 } });

    expect(selectOf(node, 'root__anyof_select')).toHaveValue('1');
    expect(ids(node, '#root_b')).toHaveLength(1);
    expect(node.querySelector('#root_b__key')).toBeNull();

    await user.selectOptions(selectOf(node, 'root__anyof_select'), 'A');

    // The switch deletes `b`, which only B declares, so the extra-key keyword has no entry to render a row for
    expect(onChange.mock.lastCall?.[0].formData).not.toHaveProperty('b');
    expect(node.querySelector('#root_b__key')).toBeNull();
    expect(ids(node, '#root_b')).toHaveLength(0);
  });

  it('renders a key only another option declares as an extra key (#5461)', () => {
    const schema: RJSFSchema = {
      type: 'object',
      unevaluatedProperties: { type: 'string' },
      anyOf: [
        { title: 'A', properties: { a: { type: 'string' } } },
        { title: 'B', properties: { a: { type: 'string' }, b: { type: 'number' } } },
      ],
    };
    // `b` holds a string, which B's number rejects, so A is the option on screen
    const { node } = createFormComponent({ schema, initialFormData: { a: 'x', b: 'y' } });

    expect(selectOf(node, 'root__anyof_select')).toHaveValue('0');
    // Under A nothing evaluates `b`, so the keyword describing the extra keys renders it, with its key and remove button
    expect(node.querySelector('#root_b__key')).toHaveValue('b');
    expect(ids(node, '#root_b')).toHaveLength(1);
  });

  it('hands customValidate the defaults of the option on screen', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { a: { type: 'string', default: 'x' } } },
        { title: 'B', properties: { b: { type: 'string', default: 'y' } } },
      ],
    };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    const { node } = createFormComponent({ schema, liveValidate: 'onChange', customValidate });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
    await user.clear(elementOf(node, '#root_b'));

    // The cleared field reaches customValidate holding its default, as it does outside options, and that default is
    // B's: `{}` fits A as well, whose `a` would come back with A's
    expect(customValidate.mock.lastCall?.[0]).toEqual({ b: 'y' });
  });

  it.each<[string, RJSFSchema, Record<string, string>]>([
    // The validator is handed `{}`, which only A validates, yet B, which the form shows for `{ b: undefined }`, is the
    // option the defaults come from
    [
      '',
      {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { a: { type: 'string', default: 'x' } } },
          { title: 'B', properties: { b: { type: 'string', default: 'y' } }, required: ['b'] },
        ],
      },
      { b: 'y' },
    ],
    // B keeps the `c` A's `const` filled in, so the validator is handed `{ c: 'z' }`, which A fits better, yet B is shown
    // for `{ b: undefined, c: 'z' }`
    [
      ' where another fits the validated data better',
      {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { c: { type: 'string', const: 'z' }, a: { type: 'string', default: 'x' } } },
          { title: 'B', properties: { b: { type: 'string', default: 'y' }, c: { type: 'string' } } },
        ],
      },
      { b: 'y', c: 'z' },
    ],
  ])('hands customValidate the defaults of the option on screen on submit%s', async (_where, schema, expected) => {
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    // The browser's own check of a required `b` would block the submit
    const { node } = createFormComponent({ schema, customValidate, noHtml5Validate: true });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
    await user.clear(elementOf(node, '#root_b'));
    await submitForm(node, user);

    expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('B');
    expect(customValidate.mock.lastCall?.[0]).toEqual(expected);
  });

  it('hands customValidate the defaults of the option on screen on submit where an array item holds `undefined`', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { c: { type: 'string', const: 'z' }, a: { type: 'string', default: 'x' } } },
        {
          title: 'B',
          properties: { b: { type: 'array', items: { type: 'string' } }, c: { type: 'string' } },
        },
      ],
    };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    // The browser's own check of the new, empty item would block the submit
    const { node } = createFormComponent({ schema, customValidate, noHtml5Validate: true });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
    await user.click(elementOf(node, '.rjsf-array-item-add'));
    await submitForm(node, user);

    // The validator is handed the new item as `null`, the JSON copy of the `undefined` it holds
    expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('B');
    expect(customValidate.mock.lastCall?.[0]).toEqual({ b: [null], c: 'z' });
  });

  it('matches the root data setFieldValue sets again for customValidate and liveOmit, as the render does', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { a: { type: 'string', default: 'x' } } },
        { title: 'B', properties: { b: { type: 'string', default: 'y' } } },
      ],
    };
    const ref = createFormRef();
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    const { node, onChange } = createFormComponent({
      ref,
      schema,
      liveValidate: 'onChange',
      customValidate,
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
    act(() => handleOf(ref).setFieldValue('', { a: 'q' }));

    // `{ a: 'q' }` fits only A, which the form now shows: holding B would prune `a` and hand customValidate B's `b`
    expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('A');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'q' });
    expect(customValidate.mock.lastCall?.[0]).toEqual({ a: 'q' });
  });

  it('matches the root data setFieldValue sets again for customValidate where it is the JSON copy of the held data', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { c: { type: 'string', const: 'z' } } },
        { title: 'B', properties: { b: { type: 'string', default: 'y' }, c: { type: 'string' } } },
      ],
    };
    const ref = createFormRef();
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    const { node } = createFormComponent({ ref, schema, liveValidate: 'onChange', customValidate });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
    await user.clear(elementOf(node, '#root_b'));
    act(() => handleOf(ref).setFieldValue('', { c: 'z' }));

    // B held for `{ b: undefined, c: 'z' }`, whose JSON copy is the `{ c: 'z' }` set, yet the form matches it again as A
    expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('A');
    expect(customValidate.mock.lastCall?.[0]).toEqual({ c: 'z' });
  });

  it('hands customValidate the defaults of the option a field below the root shows on submit where another fits the validated data better', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { c: { type: 'string', const: 'z' }, a: { type: 'string', default: 'x' } } },
            { title: 'B', properties: { b: { type: 'string', default: 'y' }, c: { type: 'string' } } },
          ],
        },
      },
    };
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    const { node } = createFormComponent({ schema, customValidate });

    await user.selectOptions(selectOf(node, 'root_o__oneof_select'), 'B');
    await user.clear(elementOf(node, '#root_o_b'));
    await submitForm(node, user);

    expect(getSelectedOptionValue(selectOf(node, 'root_o__oneof_select'))).toBe('B');
    expect(customValidate.mock.lastCall?.[0]).toEqual({ o: { b: 'y', c: 'z' } });
  });

  describe('with omitExtraData', () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { c: { type: 'string', const: 'z' }, a: { type: 'string', default: 'x' } } },
        { title: 'B', properties: { b: { type: 'string', default: 'y' }, c: { type: 'string' } } },
      ],
    };
    const anyOfSchema: RJSFSchema = { type: 'object', anyOf: schema.oneOf };

    // The omitted data drops the cleared `b`, and the `d` no option describes, which the data's JSON copy would keep
    it.each<
      [
        string,
        Record<string, string> | undefined,
        (node: Element, ref: ReturnType<typeof createFormRef>) => Promise<void>,
      ]
    >([
      ['a submit', undefined, (node) => submitForm(node, user)],
      ['a submit of a key no option describes', { d: 'q' }, (node) => submitForm(node, user)],
      [
        'validateForm()',
        undefined,
        async (_node, ref) =>
          act(() => {
            handleOf(ref).validateForm();
          }),
      ],
    ])('hands customValidate the defaults of the option on screen on %s', async (_on, initialFormData, validate) => {
      const ref = createFormRef();
      const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
      const { node } = createFormComponent({ ref, schema, initialFormData, customValidate, omitExtraData: true });

      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      await user.clear(elementOf(node, '#root_b'));
      await validate(node, ref);

      expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('B');
      expect(customValidate.mock.lastCall?.[0]).toEqual({ b: 'y', c: 'z' });
    });

    it('matches the data validateFormWithFormData is handed again for customValidate', async () => {
      const ref = createFormRef();
      const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
      const { node } = createFormComponent({ ref, schema, customValidate, omitExtraData: true });

      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      await user.clear(elementOf(node, '#root_b'));
      act(() => {
        handleOf(ref).validateFormWithFormData({ c: 'z' });
      });

      // The consumer's data is matched as it is, not as the form's: B held for `{ b: undefined, c: 'z' }`, which the
      // `{ c: 'z' }` handed in is not, so it does not hold for it
      expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('B');
      expect(customValidate.mock.lastCall?.[0]).toEqual({ c: 'z', a: 'x' });
    });

    it('keeps the option on screen for ui:required where an array item holds `undefined`', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { c: { type: 'string', const: 'z' }, a: { type: 'string' } } },
          { title: 'B', properties: { b: { type: 'array', items: { type: 'string' } }, c: { type: 'string' } } },
        ],
      };
      const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
      // The browser's own check of the new, empty item would block the submit
      const { node, onError, onSubmit } = createFormComponent({
        schema,
        initialFormData: { d: 'q' },
        uiSchema: { a: { 'ui:required': true } },
        customValidate,
        omitExtraData: true,
        noHtml5Validate: true,
      });

      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      await user.click(elementOf(node, '.rjsf-array-item-add'));
      expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('B');
      await submitForm(node, user);

      // The omitted data, which the ui:required walk reads, is neither the data B holds for nor its JSON copy, yet B,
      // which hides A's required `a`, is the option it walks
      expect(customValidate.mock.lastCall?.[0]).toEqual({ b: [null], c: 'z' });
      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalled();
      expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('B');
    });

    // An `anyOf`, as the `{ c: 'z' }` installed would match both options of a `oneOf` and block the submit
    it.each<[string, 'onBlur' | undefined]>([
      ['a submit installs', undefined],
      ['a blur installs under liveOmit', 'onBlur'],
    ])('keeps the option on screen for the data %s', async (_where, liveOmit) => {
      const { node, onSubmit } = createFormComponent({ schema: anyOfSchema, omitExtraData: true, liveOmit });

      await user.selectOptions(selectOf(node, 'root__anyof_select'), 'B');
      await user.clear(elementOf(node, '#root_b'));
      await user.tab();
      await submitForm(node, user);

      // The omitted data drops the cleared `b`, leaving `{ c: 'z' }`, which A fits better
      expect(onSubmit.mock.lastCall?.[0].formData).toEqual({ c: 'z' });
      expect(getSelectedOptionValue(selectOf(node, 'root__anyof_select'))).toBe('B');
    });

    it('hands customValidate the defaults of the option on screen on a blur that omits and validates', async () => {
      const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
      const { node } = createFormComponent({
        schema: anyOfSchema,
        customValidate,
        omitExtraData: true,
        liveOmit: 'onBlur',
        liveValidate: 'onBlur',
      });

      await user.selectOptions(selectOf(node, 'root__anyof_select'), 'B');
      await user.clear(elementOf(node, '#root_b'));
      await user.tab();

      // The blur validates the omitted `{ c: 'z' }`, which A fits better, before the form keeps B for it
      expect(getSelectedOptionValue(selectOf(node, 'root__anyof_select'))).toBe('B');
      expect(customValidate.mock.lastCall?.[0]).toEqual({ b: 'y', c: 'z' });
    });

    it.each<{ type: RJSFSchema['type'] }>([{ type: ['object', 'array'] }, { type: ['array', 'object'] }])(
      "omits by the $type list's items an array option renders with",
      async ({ type }) => {
        const { node, onSubmit } = createFormComponent({
          schema: {
            type: 'object',
            properties: {
              val: {
                type,
                properties: { p: { type: 'string' } },
                items: { type: 'object', properties: { x: { type: 'string' } } },
                oneOf: [{ type: 'object' }, { type: 'array' }],
              },
            },
          },
          initialFormData: { val: [{ x: '1', extra: '2' }] },
          omitExtraData: true,
        });

        expect(elementOf(node, '#root_val_0_x')).toBeInTheDocument();
        await submitForm(node, user);

        expectToHaveBeenCalledWithFormData(onSubmit, { val: [{ x: '1' }] }, true);
      },
    );

    // The shallow merge keeps an option retrieval leaves out, so the omit must read the shown option where the field
    // offers it (#5977 review 6)
    it('keeps the key being edited in an option an allOf rebuilds while omitting live', async () => {
      const req = (key: string, title = key.toUpperCase()): RJSFSchema => ({
        title,
        properties: { [key]: { type: 'string' } },
        required: [key],
      });
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          anyOf: [req('a'), req('d')],
          allOf: [{ anyOf: [req('b')] }, { anyOf: [req('d'), req('b', 'B2')] }],
        },
        initialFormData: { b: 'x', d: 'y' },
        omitExtraData: true,
        liveOmit: 'onChange',
      });

      await user.type(elementOf(node, '#root_d'), '!');

      expectToHaveBeenCalledWithFormData(onChange, { b: 'x', d: 'y!' }, 'root_d');
    });

    it("keeps the key being edited in an option a parent's then puts at another place in the list", async () => {
      const req = (key: string): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string' } },
        required: [key],
      });
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: { p: { type: 'object', oneOf: [req('b'), req('a')] } },
          if: true,
          then: { properties: { p: { oneOf: [req('d'), req('c'), req('a')] } } },
        },
        initialFormData: { p: { b: 'x', c: 'y' } },
        omitExtraData: true,
        liveOmit: 'onChange',
      });

      await user.type(elementOf(node, '#root_p_c'), '!');

      expectToHaveBeenCalledWithFormData(onChange, { p: { b: 'x', c: 'y!' } }, 'root_p_c');
    });
  });

  // The narrowed list holds the field's own options at other places, so the pick is stored apart from the full list's
  it.each([
    ['stops holding', 'on', 'z', 'onz'],
    ['starts holding', 'o', 'n', 'on'],
  ])(
    "keeps the option picked where a parent's then narrowing the list %s, and again once it swaps back",
    async (_, x, typed, after) => {
      const req = (key: string): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string' } },
        required: [key],
      });
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: { x: { type: 'string' }, p: { type: 'object', oneOf: [req('a'), req('b'), req('c')] } },
          if: { properties: { x: { const: 'on' } }, required: ['x'] },
          then: { properties: { p: { oneOf: [req('b'), req('c')] } } },
        },
        initialFormData: { x, p: {} },
      });

      await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'B');
      await user.type(elementOf(node, '#root_p_b'), 'val');
      await user.type(elementOf(node, '#root_x'), typed);

      expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B');
      expectToHaveBeenCalledWithFormData(onChange, { x: after, p: { b: 'val' } }, 'root_x');

      await user.type(elementOf(node, '#root_x'), '{Backspace}');

      expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B');
      expectToHaveBeenCalledWithFormData(onChange, { x, p: { b: 'val' } }, 'root_x');
    },
  );

  // The relabelled options are merged copies, keyed by the places of the options they were built from
  it("keeps the option picked where a parent's then and else relabel the options they narrow the list to", async () => {
    const o = (key: string, extra: RJSFSchema = {}): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string' } },
      required: [key],
      ...extra,
    });
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: { x: { type: 'string' }, p: { type: 'object', oneOf: [o('a'), o('b'), o('c')] } },
        if: { properties: { x: { const: 'on' } }, required: ['x'] },
        then: { properties: { p: { oneOf: [o('b', { description: 'x' }), o('c', { description: 'x' })] } } },
        else: {
          properties: {
            p: { oneOf: [o('a', { description: 'y' }), o('b', { description: 'y' }), o('c', { description: 'y' })] },
          },
        },
      },
      initialFormData: { x: 'on', p: {} },
    });

    await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'B');
    await user.type(elementOf(node, '#root_p_b'), 'val');
    await user.type(elementOf(node, '#root_x'), 'z');

    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B');
    expectToHaveBeenCalledWithFormData(onChange, { x: 'onz', p: { b: 'val' } }, 'root_x');

    await user.type(elementOf(node, '#root_x'), '{Backspace}');

    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B');
    expectToHaveBeenCalledWithFormData(onChange, { x: 'on', p: { b: 'val' } }, 'root_x');
  });

  it('keeps the key being edited in a pair of merged copies while omitting live', async () => {
    const o = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string' } },
      required: [key],
    });
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          x: { type: 'string' },
          p: { type: 'object', oneOf: [o('c'), o('a'), o('b')], allOf: [{ oneOf: [o('d')] }] },
        },
        if: { properties: { x: { const: 'on' } }, required: ['x'] },
        then: { properties: { p: { oneOf: [o('c'), o('d')] } } },
      },
      initialFormData: { x: 'on', p: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'A, D');
    await user.type(elementOf(node, '#root_p_a'), 'v');

    expectToHaveBeenCalledWithFormData(onChange, { x: 'on', p: { a: 'v' } }, 'root_p_a');
  });

  // A branch's list replacing the field's as it stands is paired with the entry's again, and a customMergeAllOf is
  // handed the entries after the branches, so the data entered in the entry's option is kept
  it.each<[string, { customMergeAllOf?: CustomMergeAllOf }, RJSFSchema['properties'], string, Record<string, string>]>([
    ['a discriminated list', {}, { t: { const: 'b' } }, 'C, B', { b: 'bee', t: 'b' }],
    [
      'a list under a customMergeAllOf',
      {
        customMergeAllOf: ({ allOf = [], ...rest }) =>
          allOf.reduce<RJSFSchema>((merged, entry) => mergeSchemas(merged, entry as RJSFSchema), rest),
      },
      {},
      'B',
      { b: 'bee' },
    ],
  ])(
    "keeps the data entered in an option of a parent's allOf entry's %s once a then declares a list",
    async (_, props, extra, shown, p) => {
      const o = (key: string, more: RJSFSchema['properties'] = {}): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string' }, ...more },
        required: [key, ...Object.keys(more ?? {})],
      });
      const discriminated = Object.keys(extra ?? {}).length > 0;
      const { node, onChange } = createFormComponent({
        schema: {
          $defs: {
            Base: {
              type: 'object',
              properties: {
                p: {
                  type: 'object',
                  ...(discriminated ? { discriminator: { propertyName: 't' }, required: ['t'] } : {}),
                  oneOf: discriminated ? [o('a', { t: { const: 'a' } }), o('b', extra)] : [o('a'), o('b')],
                },
              },
            },
          },
          type: 'object',
          properties: { x: { type: 'string' } },
          allOf: [{ $ref: '#/$defs/Base' }],
          if: { properties: { x: { const: 'on' } }, required: ['x'] },
          then: { properties: { p: { oneOf: [o('c'), o('d')] } } },
        },
        initialFormData: { x: 'o', p: {} },
        ...props,
      });

      await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'B');
      await user.type(elementOf(node, '#root_p_b'), 'bee');
      await user.type(elementOf(node, '#root_x'), 'n');

      expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe(shown);
      expectToHaveBeenCalledWithFormData(onChange, { x: 'on', p }, 'root_x');
    },
  );

  it('shows the option of a list of $refs an allOf entry repeats that the data loaded meets', async () => {
    const pinned = (name: string): RJSFSchema => ({
      title: name.charAt(0).toUpperCase() + name.slice(1),
      properties: { [name]: { type: 'string' } },
      required: [name],
    });
    const contact = [{ $ref: '#/$defs/Email' }, { $ref: '#/$defs/Phone' }];
    const { node, onChange } = createFormComponent({
      schema: {
        $defs: { Email: pinned('email'), Phone: pinned('phone'), Contact: { type: 'object', anyOf: contact } },
        type: 'object',
        properties: { p: { anyOf: contact, allOf: [{ $ref: '#/$defs/Contact' }] } },
      },
      formData: { p: { phone: '1' } },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    expect(getSelectedOptionValue(selectOf(node, 'root_p__anyof_select'))).toBe('Phone');
    await user.type(elementOf(node, '#root_p_phone'), '2');

    expectToHaveBeenCalledWithFormData(onChange, { p: { phone: '12' } }, 'root_p_phone');
  });

  it("keeps the option picked in an allOf entry's list once a then repeats another of its options", async () => {
    const w = (title: string, d?: number): RJSFSchema => ({
      title,
      properties: { w: { type: 'number', ...(d !== undefined && { default: d }) } },
    });
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: { x: { type: 'string' } },
        allOf: [{ properties: { p: { type: 'object', anyOf: [w('Small', 10), w('Large', 100), w('Medium', 50)] } } }],
        if: { properties: { x: { const: 'on' } }, required: ['x'] },
        then: { properties: { p: { anyOf: [w('Small', 10), w('Any')] } } },
      },
      initialFormData: { x: 'o', p: {} },
    });

    await user.selectOptions(selectOf(node, 'root_p__anyof_select'), 'Medium');
    await user.type(elementOf(node, '#root_x'), 'n');
    await user.type(elementOf(node, '#root_x'), 'z');

    expect(getSelectedOptionValue(selectOf(node, 'root_p__anyof_select'))).toBe('Medium');
    expectToHaveBeenCalledWithFormData(onChange, { x: 'onz', p: { w: 50 } }, 'root_x');
  });

  it('matches the root data setFieldValue sets again when transformChange rewrites it', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { a: { type: 'string', default: 'x' } } },
        { title: 'B', properties: { b: { type: 'string', default: 'y' } } },
      ],
    };
    const ref = createFormRef();
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    const { node, onChange } = createFormComponent({
      ref,
      schema,
      liveValidate: 'onChange',
      customValidate,
      omitExtraData: true,
      liveOmit: 'onChange',
      transformChange: (next) =>
        isPlainObject(next) && typeof next.a === 'string' ? { ...next, a: next.a.toUpperCase() } : next,
    });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
    act(() => handleOf(ref).setFieldValue('', { a: 'q' }));

    // The rewrite is still data set from outside, so it is matched again rather than holding B and pruning `a`
    expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('A');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'Q' });
    expect(customValidate.mock.lastCall?.[0]).toEqual({ a: 'Q' });
  });

  it('matches the data setFieldValue sets below the root again for customValidate, as the render does', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        {
          title: 'A',
          properties: { kind: { const: 'a' }, a: { type: 'string', default: 'x' } },
          required: ['kind'],
        },
        {
          title: 'B',
          properties: { kind: { const: 'b' }, b: { type: 'string', default: 'y' } },
          required: ['kind'],
        },
      ],
    };
    const ref = createFormRef();
    const customValidate = vi.fn<CustomValidator>((_formData, errors) => errors);
    const { node, onChange } = createFormComponent({ ref, schema, liveValidate: 'onChange', customValidate });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
    act(() => handleOf(ref).setFieldValue('kind', 'a'));

    // `kind: 'a'` fits only A, which the form shows, so the form and customValidate get A's `a` rather than holding B's
    // defaults
    expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('A');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'a', a: 'x', b: 'y' });
    expect(customValidate.mock.lastCall?.[0]).toEqual({ kind: 'a', a: 'x', b: 'y' });
  });

  it('counts no key a switch of options discards for failing the extra-key schema against maxProperties', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      // A string extra key would keep `a`, which only A declares, as a branch keeps it
      additionalProperties: { type: 'number' },
      maxProperties: 2,
      anyOf: [
        { title: 'A', properties: { a: { type: 'string' } } },
        { title: 'B', properties: { b: { type: 'string' } } },
      ],
    };
    const { node } = createFormComponent({ schema });

    await user.type(elementOf(node, '#root_a'), 'x');
    await user.selectOptions(selectOf(node, 'root__anyof_select'), 'B');

    expect(node.querySelector('#root_a__key')).toBeNull();
    expect(node.querySelector('.rjsf-object-property-expand')).not.toBeNull();
  });

  it('renders a key a switch of options leaves to an object allowing any extra key once, as an extra key (#5782)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: true,
      oneOf: [
        { title: 'A', properties: { a: { type: 'string' } } },
        { title: 'B', properties: { b: { type: 'string' } } },
      ],
    };
    const { node, onChange } = createFormComponent({ schema });

    await user.type(elementOf(node, '#root_a'), 'x');
    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');

    expect(node.querySelector('#root_a__key')).not.toBeNull();
    expect(ids(node, '#root_a')).toHaveLength(1);
    // The defaults are B's, the option on screen: under A, which `b` fits as well, `b` is an extra key whose `null`
    // fills it. `toEqual()` reads a key holding `undefined` as missing, so that `null` fails it
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'x', b: undefined });
  });

  it('computes the defaults of a root switch from the option switched to, where the old one takes the new key as an extra one', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: true,
      oneOf: [
        { title: 'A', properties: { a: { type: 'string' } }, additionalProperties: true },
        { title: 'B', properties: { b: { type: 'string' } }, additionalProperties: true },
      ],
    };
    const { node, onChange } = createFormComponent({ schema });

    await user.type(elementOf(node, '#root_a'), 'x');
    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');

    // The data fits A too, `b` as an extra key of A whose `null` fills it, so matching the data again would pick
    // A. `toEqual()` reads a key holding `undefined` as missing, so that `null` fails it
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'x', b: undefined });
  });

  it("gives an object union one heading and one add button of its own under additionalPropertiesWhenAbsent 'allow'", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      title: 'Outer',
      oneOf: [
        { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
        { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
      ],
    };
    const forbidding = createFormComponent({ schema });
    expect(forbidding.node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(0);
    forbidding.unmount();

    const { node, onChange } = createFormComponent({ schema, additionalPropertiesWhenAbsent: 'allow' });
    // The union's own `ObjectField` takes the extra keys, so the option it shows, an object naming no
    // `additionalProperties` either, offers none of its own
    expect(node.querySelectorAll('.rjsf-object-property-expand')).toHaveLength(1);
    expect(elementOf(node, '#root__XxxOf__title')).toHaveTextContent('Outer');

    await user.type(node.querySelector('#root_a')!, 'x');
    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');

    expect(node.querySelector('#root_a__key')).not.toBeNull();
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'x', b: undefined });
  });

  it.each([
    ['allow', { type: 'string' }],
    ['forbid', { type: 'string' }],
    ['allow', undefined],
  ] as const)(
    "keeps the old option's value as an extra key of a new option that takes extra keys (%s, additionalProperties %o)",
    async (additionalPropertiesWhenAbsent, additionalProperties) => {
      const schema: RJSFSchema = {
        oneOf: [
          { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
          { title: 'B', type: 'object', properties: { b: { type: 'string' } }, additionalProperties },
        ],
      };
      const { node, onChange } = createFormComponent({ schema, additionalPropertiesWhenAbsent });

      await user.type(elementOf(node, '#root_a'), 'x');
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');

      // An untyped union renders no field of its own beside the option, so B itself takes the extra keys
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'x' });
      expect(node.querySelector('#root_a__key')).toHaveValue('a');
    },
  );

  it("lays out an object union whose shown option is closed as it does under 'forbid', under additionalPropertiesWhenAbsent 'allow'", () => {
    const schema: RJSFSchema = {
      type: 'object',
      title: 'Outer',
      oneOf: [
        { title: 'A', type: 'object', properties: { a: { type: 'string' } }, additionalProperties: false },
        { title: 'B', type: 'object', properties: { b: { type: 'string' } }, additionalProperties: false },
      ],
    };
    const forbidding = createFormComponent({ schema });
    const forbiddingMarkup = forbidding.node.innerHTML;
    forbidding.unmount();

    // The object itself names no `additionalProperties`, but joined with the option it shows it takes no extra key, as
    // its add button reads it, so it renders no heading of its own beside the option
    const { node } = createFormComponent({ schema, additionalPropertiesWhenAbsent: 'allow' });

    expect(node.querySelector('#root__XxxOf__title')).toBeNull();
    expect(node.innerHTML).toBe(forbiddingMarkup);
  });

  it("omits the extra keys an object union's closed shown option renders no field for, under additionalPropertiesWhenAbsent 'allow'", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [{ properties: { b: { type: 'string' } }, additionalProperties: false }],
    };
    const { node, onChange, onSubmit } = createFormComponent({
      schema,
      additionalPropertiesWhenAbsent: 'allow',
      initialFormData: { b: 'x', e: 'y' },
      omitExtraData: true,
      liveOmit: 'onChange',
    });
    expect(node.querySelector('#root_e')).toBeNull();

    await user.type(elementOf(node, '#root_b'), 'z');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ b: 'xz' });
    await submitForm(node, user);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it.each<[string, RJSFSchema]>([
    [
      'an option closing through its if/then, as the field merges it in',
      {
        type: 'object',
        oneOf: [
          {
            properties: { b: { type: 'string' } },
            if: { required: ['b'] },
            then: { additionalProperties: false },
          },
        ],
      },
    ],
    [
      "an option declaring a property beside the object's additionalProperties: false",
      { type: 'object', additionalProperties: false, oneOf: [{ properties: { b: { type: 'string' } } }] },
    ],
  ])('keeps the property the field renders and omits the extra key it renders none for, for %s', async (_, schema) => {
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { b: 'x', e: 'y' },
      omitExtraData: true,
      liveOmit: 'onChange',
    });
    expect(node.querySelector('#root_e')).toBeNull();

    await user.type(elementOf(node, '#root_b'), 'z');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ b: 'xz' });
  });

  it('renders a key the selected option declares once outside a Form, where the outermost field keeps the selection (#5461)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string' },
      oneOf: [
        { title: 'A', properties: { p: { type: 'string' } } },
        { title: 'B', properties: { p: { type: 'string' }, z: { type: 'number' } } },
      ],
    };
    const registry = getTestRegistry(schema);
    const { SchemaField } = registry.fields;
    function Host() {
      const [formData, setFormData] = useState<unknown>({ p: '1', z: '2' });
      return (
        <SchemaField
          name=''
          schema={schema}
          fieldPath={ROOT_FIELD_PATH}
          id='root'
          formData={formData}
          registry={registry}
          onChange={setFormData}
          onBlur={() => undefined}
          onFocus={() => undefined}
        />
      );
    }
    const { container } = render(<Host />);
    expect(selectOf(container, 'root__oneof_select')).toHaveValue('0');

    await user.selectOptions(selectOf(container, 'root__oneof_select'), 'B');

    expect(selectOf(container, 'root__oneof_select')).toHaveValue('1');
    expect(ids(container, '#root_z')).toHaveLength(1);
    expect(container.querySelector('#root_z__key')).toBeNull();
  });

  it('seeds a new key renamed onto a name the selected option declares from that option (#5461)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string' },
      anyOf: [
        { title: 'A', properties: { count: { type: 'number' } } },
        { title: 'B', properties: { count: { type: 'number' }, b: { type: 'string' } } },
      ],
    };
    const { node, onChange } = createFormComponent({ schema, initialFormData: {} });
    await user.click(elementOf(node, '.rjsf-object-property-expand'));
    const keyInput = elementOf(node, '#root_newKey__key');

    await user.clear(keyInput);
    await user.type(keyInput, 'count');
    await user.tab();

    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: { count: 0 } }), 'root');
    expect(ids(node, '#root_count')).toHaveLength(1);
    expect(elementOf(node, '#root_count')).toHaveValue('0');
    expect(node.querySelector('#root_count__key')).toBeNull();
  });

  it("seeds a key renamed onto a name the selected option declares from that option's entry of the uiSchema's option list", async () => {
    const count: RJSFSchema = { type: 'number', enum: [0, 1, 2] };
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string' },
      anyOf: [
        { title: 'A', properties: { count } },
        { title: 'B', properties: { count, b: { type: 'string' } } },
      ],
    };
    const optionUiSchema: UiSchema = { count: { 'ui:enumDisabled': [0] } };
    const uiSchema: UiSchema = { anyOf: [optionUiSchema, optionUiSchema] };
    const { node, onChange } = createFormComponent({ schema, uiSchema, initialFormData: {} });
    await user.click(elementOf(node, '.rjsf-object-property-expand'));
    const keyInput = elementOf(node, '#root_newKey__key');

    await user.clear(keyInput);
    await user.type(keyInput, 'count');
    await user.tab();

    // The select the option renders disables `0`, so the seed is the first value it offers
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: { count: 1 } }), 'root');
    expect(getSelectedOptionValue(selectOf(node, 'root_count'))).toBe('1');
  });

  it('seeds a renamed key from the extra-key keyword when a ui:field replaces the options (#5461)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string' },
      anyOf: [
        { title: 'A', properties: { count: { type: 'number' } } },
        { title: 'B', properties: { count: { type: 'number' }, b: { type: 'string' } } },
      ],
    };
    const uiSchema: UiSchema = { 'ui:field': 'ObjectField', 'ui:fieldReplacesAnyOrOneOf': true };
    const { node, onChange } = createFormComponent({ schema, uiSchema, initialFormData: {} });
    await user.click(elementOf(node, '.rjsf-object-property-expand'));
    const keyInput = elementOf(node, '#root_newKey__key');

    await user.clear(keyInput);
    await user.type(keyInput, 'count');
    await user.tab();

    expect(node.querySelector('#root__anyof_select')).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: { count: 'New Value' } }), 'root');
    expect(elementOf(node, '#root_count__key')).toHaveValue('count');
    expect(elementOf(node, '#root_count')).toHaveValue('New Value');
  });

  it('renders and edits the extra keys of an option a field offers without an object field of its own beside it', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        v: {
          oneOf: [
            { type: 'object', properties: { id: { type: 'string' } }, additionalProperties: { type: 'string' } },
            { type: 'number' },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({ schema, initialFormData: { v: { id: 'a', extra: 'x' } } });
    expect(elementOf(node, '#root_v_extra__key')).toHaveValue('extra');
    expect(ids(node, '#root_v_extra')).toHaveLength(1);

    await user.type(elementOf(node, '#root_v_extra'), 'y');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { v: { id: 'a', extra: 'xy' } } }),
      'root_v_extra',
    );
  });

  it("renders a key the selected option allows without describing it as the object's extra-key keyword does (#5462)", () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'object', properties: { host: { type: 'string' }, port: { type: 'number' } } },
      anyOf: [{ title: 'A', patternProperties: { '^x-': { type: 'string' } } }],
    };
    const { node } = createFormComponent({ schema, initialFormData: { db: { host: 'h', port: 1 } } });

    expect(node.querySelector('#root_db_host')).toHaveValue('h');
    expect(node.querySelector('#root_db_port')).toHaveValue('1');
    expect(ids(node, '#root_db__key')).toHaveLength(1);
  });

  it("renders an enum the object's extra-key keyword declares as a select beside such an option (#5462)", () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string', enum: ['x', 'y'] },
      anyOf: [{ title: 'A', patternProperties: { '^x-': { type: 'string' } } }],
    };
    const { node } = createFormComponent({ schema, initialFormData: { foo: 'x' } });

    expect(node.querySelector('#root_foo')).toBeInstanceOf(HTMLSelectElement);
  });

  it('restores the defaults the field declares when switching back from a null option (#5368)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        {
          title: 'Obj',
          type: 'object',
          required: ['kind'],
          properties: {
            kind: { const: 'obj' },
            note: { type: 'string', default: 'from-option' },
            extra: { type: 'string' },
          },
        },
        { title: 'None', type: 'null' },
      ],
      default: { kind: 'obj', extra: 'from-root' },
    };
    const { node, getFormData } = createFormComponent({ schema });
    const mounted = getFormData();

    expect(mounted).toEqual({ kind: 'obj', note: 'from-option', extra: 'from-root' });

    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'None');
    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'Obj');

    expect(getFormData()).toEqual(mounted);
    expect(node.querySelector('#root_extra')).toHaveValue('from-root');
  });

  describe("restores the field's own default switching to an object option from an empty string", () => {
    const entry: RJSFSchema = {
      default: { shared: 'x' },
      oneOf: [
        { title: 'Text', type: 'string' },
        {
          title: 'Obj',
          type: 'object',
          properties: { a: { type: 'string', default: 'A' }, shared: { type: 'string' } },
        },
        { title: 'None', type: 'null' },
      ],
    };

    it('held by a declared field', async () => {
      const { node, getFormData } = createFormComponent({
        schema: { type: 'object', properties: { p: entry } },
        initialFormData: { p: '' },
      });

      await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'Obj');

      expect(getFormData()).toEqual({ p: { a: 'A', shared: 'x' } });
    });

    it.each<[string, UiSchema]>([
      ['a plain entry', {}],
      ['a layout grid cell', { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': [{ 'ui:col': ['p'] }] } }],
    ])('left by clearing the text option of %s', async (_title, uiSchema) => {
      const { node, getFormData } = createFormComponent({
        schema: { type: 'object', additionalProperties: entry },
        initialFormData: { p: 'abc' },
        uiSchema,
      });

      // A plain entry's key input is a textbox too
      await user.clear(node.querySelector('input[id="root_p"]')!);
      expect(getFormData()).toEqual({ p: '' });
      await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'Obj');

      expect(getFormData()).toEqual({ p: { a: 'A', shared: 'x' } });
    });
  });

  it.each([
    ['a null option', null],
    ['another object option', {}],
  ])('leaves out an optional object property the data does not hold, switching from %s', async (_from, p) => {
    const options: RJSFSchema[] = [
      { title: 'Other', type: 'object', properties: { z: { type: 'string' } } },
      {
        title: 'Obj',
        type: 'object',
        properties: { meta: { type: 'object', properties: { a: { type: 'string' } } }, d: { default: 'D' } },
      },
      { title: 'None', type: 'null' },
    ];
    const schema: RJSFSchema = { type: 'object', properties: { p: { oneOf: options } } };
    const { node, onChange } = createFormComponent({ schema, initialFormData: { p } });

    await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'Obj');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { p: { d: 'D' } } }),
      'root_p__oneof_select',
    );
  });

  it('restores the defaults an ancestor declares for the field when switching back from a null option (#5368)', async () => {
    const optionsOf = (): RJSFSchema => ({
      oneOf: [
        {
          title: 'Obj',
          type: 'object',
          required: ['kind'],
          properties: {
            kind: { const: 'obj' },
            note: { type: 'string', default: 'from-option' },
            extra: { type: 'string' },
          },
        },
        { title: 'None', type: 'null' },
      ],
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: { w: { type: 'object', properties: { p: optionsOf() } } },
      default: { w: { p: { kind: 'obj', extra: 'from-root' } } },
    };
    const { node, getFormData } = createFormComponent({ schema });
    expect(getFormData()).toEqual({ w: { p: { kind: 'obj', note: 'from-option', extra: 'from-root' } } });

    await user.selectOptions(selectOf(node, 'root_w_p__oneof_select'), 'None');
    await user.selectOptions(selectOf(node, 'root_w_p__oneof_select'), 'Obj');

    expect(getFormData()).toEqual({ w: { p: { kind: 'obj', note: 'from-option', extra: 'from-root' } } });
    expect(node.querySelector('#root_w_p_extra')).toHaveValue('from-root');
  });

  describe('options that refer to one another across definitions (#4990)', () => {
    const names = ['A', 'B', 'C', 'D', 'E'];
    const definitions = Object.fromEntries(
      names.map((name): [string, RJSFSchema] => [
        name,
        {
          type: 'object',
          title: name,
          properties: {
            child: {
              oneOf: [
                { type: 'null', title: 'None' },
                ...names.filter((other) => other !== name).map((other) => ({ $ref: `#/definitions/${other}` })),
              ],
            },
          },
        },
      ]),
    );
    const schema: RJSFSchema = {
      definitions,
      oneOf: [{ type: 'null', title: 'None' }, ...names.map((name) => ({ $ref: `#/definitions/${name}` }))],
    };
    const nested = (depth: number): unknown => (depth === 0 ? null : { child: nested(depth - 1) });

    it('matches each option list once per level of data, so the matching grows linearly with depth', () => {
      const counts = [1, 2, 3, 4, 5].map((depth) => {
        const counting = customizeValidator();
        const isValid = vi.spyOn(counting, 'isValid');
        createFormComponent({ schema, initialFormData: nested(depth) }, counting);
        return isValid.mock.calls.length;
      });
      const steps = counts.slice(1).map((count, index) => count - counts[index]);

      // Each level adds the same matching, rather than multiplying the matching below it by the options it scores
      expect(new Set(steps).size).toBe(1);
    });

    it('opens every level the data holds on an option that fits it, down to the None that ends it', () => {
      const { node } = createFormComponent({ schema, initialFormData: nested(3) });

      expect(ids(node, 'select')).toEqual([
        'root__oneof_select',
        'root_child__oneof_select',
        'root_child_child__oneof_select',
        'root_child_child_child__oneof_select',
      ]);
      expect(getSelectedOptionValue(selectOf(node, 'root__oneof_select'))).toBe('A');
      expect(getSelectedOptionValue(selectOf(node, 'root_child_child_child__oneof_select'))).toBe('None');
    });
  });

  it('renders only the selector for an option that adds nothing to the field offering it', async () => {
    const schema: RJSFSchema = {
      definitions: {
        node: {
          type: 'object',
          anyOf: [{ $ref: '#/definitions/node' }, { title: 'X', properties: { x: { type: 'string' } } }],
        },
      },
      $ref: '#/definitions/node',
    };
    const { node } = createFormComponent({ schema });

    expect(ids(node, 'input, select')).toEqual(['root__anyof_select']);

    await user.selectOptions(selectOf(node, 'root__anyof_select'), 'X');

    expect(ids(node, 'input, select')).toEqual(['root__anyof_select', 'root_x']);
  });

  it('keeps the selected option while typing makes the data match another option better', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: {
          anyOf: [
            { title: 'A', type: 'object', properties: { a: { type: 'string', default: 'd' } } },
            { title: 'B', type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
          ],
        },
      },
    };
    const { node } = createFormComponent({ schema });
    await user.selectOptions(selectOf(node, 'root_o__anyof_select'), 'B');
    const field = node.querySelector('#root_o_a');
    if (!(field instanceof HTMLInputElement)) {
      throw new Error('There is no input #root_o_a');
    }

    // A scores the default it declares, so the data `{ a: 'd' }` matches A best
    await user.clear(field);
    await user.type(field, 'd');

    expect(selectOf(node, 'root_o__anyof_select')).toHaveValue('1');
    expect(node.querySelector('#root_o_b')).toBeInTheDocument();
  });

  describe('an edit inside a held option whose data matches only another option', () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { a: { type: 'string' } } },
        { title: 'B', properties: { a: { type: 'string', maxLength: 2 }, b: { type: 'string' } } },
      ],
    };

    it('keeps the data of the option shown when omitting extra data on change', async () => {
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: {},
        omitExtraData: true,
        liveOmit: 'onChange',
      });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      await user.type(elementOf(node, '#root_b'), 'z');

      await user.type(elementOf(node, '#root_a'), 'abc');
      await user.type(elementOf(node, '#root_b'), 'q');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ a: 'abc', b: 'zq' });
    });

    it('enforces ui:required on the option shown under live validation', async () => {
      const { node } = createFormComponent({
        schema,
        uiSchema: { b: { 'ui:required': true } },
        initialFormData: {},
        liveValidate: 'onChange',
      });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');

      await user.type(elementOf(node, '#root_a'), 'abc');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(errorListMessages(node)).toEqual([".b must have required property 'b'"]);
    });
  });

  describe('an edit to the property the options are told apart by', () => {
    const optionsBy = (discriminator: RJSFSchema): RJSFSchema => ({
      type: 'object',
      properties: { kind: { type: 'string', enum: ['a', 'b'] } },
      required: ['kind'],
      ...discriminator,
      oneOf: [
        { title: 'A', properties: { kind: { const: 'a' }, x: { type: 'string' } } },
        { title: 'B', properties: { kind: { const: 'b' }, y: { type: 'string' } } },
      ],
    });

    it('switches to the option the declared discriminator names', async () => {
      const { node } = createFormComponent({
        schema: optionsBy({ discriminator: { propertyName: 'kind' } }),
        initialFormData: { kind: 'a' },
      });

      await user.selectOptions(selectOf(node, 'root_kind'), 'b');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(ids(node, 'input, select')).toEqual(['root_kind', 'root__oneof_select', 'root_kind', 'root_y']);
    });

    it('matches the option again without a declared discriminator', async () => {
      const { node } = createFormComponent({ schema: optionsBy({}), initialFormData: { kind: 'a' } });

      await user.selectOptions(selectOf(node, 'root_kind'), 'b');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(ids(node, 'input, select')).toEqual(['root_kind', 'root__oneof_select', 'root_kind', 'root_y']);
    });

    it('matches the option again after typing inside it, and submits the data the option left', async () => {
      const { node, onSubmit } = createFormComponent({ schema: optionsBy({}), initialFormData: { kind: 'a' } });
      await user.type(elementOf(node, '#root_x'), 'foo');

      await user.selectOptions(selectOf(node, 'root_kind'), 'b');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(ids(node, 'input, select')).toEqual(['root_kind', 'root__oneof_select', 'root_kind', 'root_y']);
      await submitForm(node, user);
      expect(onSubmit).toHaveBeenLastCalledWith(
        expect.objectContaining({ formData: { kind: 'b', x: 'foo' } }),
        expect.anything(),
      );
    });

    const ownKindSchema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' } },
      discriminator: { propertyName: 'kind' },
      oneOf: [
        { title: 'A', properties: { kind: { const: 'alpha' }, x: { type: 'string' } } },
        { title: 'B', properties: { kind: { const: 'beta' }, y: { type: 'string' } } },
      ],
    };

    // The value no option pins names no other option, so the edit doesn't match the rest of the data again (#5982)
    it('keeps the option shown while a user clears and retypes the declared discriminator the object holds', async () => {
      const { node } = createFormComponent({ schema: ownKindSchema, initialFormData: { kind: 'alpha', y: 'yy' } });

      await user.clear(elementOf(node, '#root_kind'));

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(ids(node, 'input, select')).toEqual(['root_kind', 'root__oneof_select', 'root_kind', 'root_x']);

      await user.type(elementOf(node, '#root_kind'), 'beta');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(ids(node, 'input, select')).toEqual(['root_kind', 'root__oneof_select', 'root_kind', 'root_y']);
    });

    // `y` matches B better, so a partway value matched again would switch to it before the retyped value names A
    it('keeps the option shown while a user retypes the declared discriminator the object holds partway', async () => {
      const { node } = createFormComponent({ schema: ownKindSchema, initialFormData: { kind: 'alpha', y: 'yy' } });
      await user.clear(elementOf(node, '#root_kind'));

      await user.type(elementOf(node, '#root_kind'), 'alp');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(ids(node, 'input, select')).toEqual(['root_kind', 'root__oneof_select', 'root_kind', 'root_x']);
    });

    const optionKindSchema: RJSFSchema = {
      type: 'object',
      discriminator: { propertyName: 'kind' },
      oneOf: [
        { title: 'A', properties: { kind: { type: 'string', default: 'alpha' }, x: { type: 'string' } } },
        { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
      ],
    };

    // The selection follows the option the retyped value switched to, so a later value no option pins keeps that one
    it.each([
      ['on the object', ownKindSchema],
      ['in each option', optionKindSchema],
    ])('keeps the option a retyped discriminator %s switched to while the user edits it again', async (_, schema) => {
      const { node } = createFormComponent({ schema, initialFormData: { kind: 'alpha' } });
      await user.clear(elementOf(node, '#root_kind'));
      await user.type(elementOf(node, '#root_kind'), 'beta');
      await user.type(elementOf(node, '#root_y'), 'yy');

      await user.type(elementOf(node, '#root_kind'), '{Backspace}');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(elementOf(node, '#root_y')).toHaveValue('yy');

      await user.clear(elementOf(node, '#root_kind'));

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(elementOf(node, '#root_y')).toHaveValue('yy');
    });

    // No option pins the retyped value, but B's declaration of the discriminator accepts it where A's doesn't. Nested
    // constants render the options' own declaration as a select, so they're typed into the object's own only
    it.each<[string, boolean, RJSFSchema, RJSFSchema]>([
      ['patterns', true, { pattern: '^a' }, { pattern: '^b' }],
      ['patterns', false, { pattern: '^a' }, { pattern: '^b' }],
      ['a const and a not', true, { const: 'a1' }, { not: { const: 'a1' } }],
      ['a const and a not', false, { const: 'a1' }, { not: { const: 'a1' } }],
      ['nested oneOf constants', true, { oneOf: [{ const: 'a1' }, { const: 'a2' }] }, { oneOf: [{ const: 'b1' }] }],
    ])(
      'switches to the option whose declaration accepts a retyped discriminator, told apart by %s, on the object: %s',
      async (_, own, a, b) => {
        const schema: RJSFSchema = {
          type: 'object',
          ...(own && { properties: { kind: { type: 'string' } } }),
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', properties: { kind: { type: 'string', ...a }, x: { type: 'string' } } },
            { title: 'B', properties: { kind: { type: 'string', ...b }, y: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData: { kind: 'a1' } });
        await user.clear(elementOf(node, '#root_kind'));

        await user.type(elementOf(node, '#root_kind'), 'b1');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(node.querySelector('#root_y')).toBeInTheDocument();
      },
    );

    const rejectingKind: [string, RJSFSchema][] = [
      ['a false declaration', { properties: { kind: false, x: { type: 'string' } } }],
      ['a not requiring it', { properties: { x: { type: 'string' } }, not: { required: ['kind'] } }],
      ['additionalProperties: false', { properties: { x: { type: 'string' } }, additionalProperties: false }],
      ['propertyNames leaving it out', { properties: { x: { type: 'string' } }, propertyNames: { enum: ['x'] } }],
      [
        'a patternProperties entry',
        { properties: { x: { type: 'string' } }, patternProperties: { '^kind$': { type: 'string', pattern: '^a' } } },
      ],
    ];

    // A declares no schema for `kind` that accepts it, so B, whose declaration does, is the option the value names
    it.each<[string, RJSFSchema]>([
      ...rejectingKind,
      [
        'a dependency on its own field',
        { properties: { x: { type: 'string' } }, dependencies: { x: { not: { required: ['kind'] } } } },
      ],
    ])(
      'switches from an option rejecting a retyped discriminator by %s to the one accepting it (#5982)',
      async (_, a) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', ...a },
            { title: 'B', properties: { kind: { type: 'string', pattern: '^b' }, y: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData: { x: 'q' } });
        await user.type(elementOf(node, '#root_x'), 'q');

        await user.type(elementOf(node, '#root_kind'), 'b1');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(node.querySelector('#root_y')).toBeInTheDocument();
      },
    );

    // A rejects the data with or without `kind` for its half-filled `x`, so it is asked about `kind` alone, which it rejects
    it.each(rejectingKind)(
      'switches from an option rejecting a retyped discriminator by %s while a field of its own is invalid (#5999)',
      async (_, a) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', ...a, properties: { ...a.properties, x: { type: 'string', minLength: 3 } } },
            { title: 'B', properties: { kind: { type: 'string', pattern: '^b' }, y: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData: { x: 'abc' } });
        await user.type(elementOf(node, '#root_x'), '{Backspace}');

        await user.type(elementOf(node, '#root_kind'), 'b1');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(node.querySelector('#root_y')).toBeInTheDocument();
      },
    );

    // A declares no schema for `kind` and accepts it alone, scored without the `required`s it leaves unmet, so its
    // half-filled `x` is what it rejects
    it.each<[string, Record<string, unknown>, RJSFSchema]>([
      ['the plain form', {}, {}],
      ['omitExtraData with liveOmit', { omitExtraData: true, liveOmit: 'onChange' }, {}],
      ['the plain form, with x required', {}, { required: ['x'] }],
      ['the plain form, with x required once kind is set', {}, { dependencies: { kind: ['x'] } }],
      [
        'omitExtraData with liveOmit, with x required once kind is set',
        { omitExtraData: true, liveOmit: 'onChange' },
        { dependencies: { kind: ['x'] } },
      ],
      [
        'the plain form, with x required by an if on kind',
        {},
        { if: { required: ['kind'] }, then: { required: ['x'] } },
      ],
    ])(
      'keeps an option declaring no discriminator with an invalid field of its own through a typed discriminator, %s (#5999)',
      async (_, props, a) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', ...a, properties: { x: { type: 'string', minLength: 3 } } },
            { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
          ],
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData: { x: 'abc' }, ...props });
        await user.type(elementOf(node, '#root_x'), '{Backspace}');

        await user.type(elementOf(node, '#root_kind'), 'a');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
        expect(node.querySelector('#root_x')).toHaveValue('ab');
        expect(node.querySelector('#root_y')).not.toBeInTheDocument();
        expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'a', x: 'ab' });
      },
    );

    // A rejects `kind` alone, its required `x` left out, so typing `kind` switches at once, before `x` is ever typed into
    it.each<[string, Record<string, unknown>, RJSFSchema]>([
      ['additionalProperties: false', {}, { additionalProperties: false }],
      [
        'additionalProperties: false, under liveOmit',
        { omitExtraData: true, liveOmit: 'onChange' },
        { additionalProperties: false },
      ],
      ['a not requiring it', {}, { not: { required: ['kind'] } }],
      ['propertyNames leaving it out', {}, { propertyNames: { enum: ['x'] } }],
    ])(
      'switches from an option requiring an empty field of its own and rejecting a typed discriminator by %s (#5999)',
      async (_, props, a) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', ...a, properties: { x: { type: 'string', minLength: 3 } }, required: ['x'] },
            { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema, ...props });

        await user.type(elementOf(node, '#root_kind'), 'b1');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(node.querySelector('#root_x')).not.toBeInTheDocument();
      },
    );

    // Other, with nothing but `kind` and what the form starts it with filled in, holds no half-filled field, even where it
    // rejects that data, so v2, the only option matching the data, is shown, as on 6.11.1
    it.each<[string, RJSFSchema]>([
      ['requiring its field', { required: ['note'] }],
      ['not requiring its field', {}],
      ['with minProperties', { minProperties: 1 }],
      ['with a minItems list', { properties: { tags: { type: 'array', items: { type: 'string' }, minItems: 1 } } }],
      [
        'with a fixed tuple',
        { properties: { pair: { type: 'array', items: [{ type: 'string' }, { type: 'number' }] } } },
      ],
      ['with a default its field rejects', { properties: { code: { type: 'string', default: '', minLength: 1 } } }],
    ])(
      'switches from a catch-all option %s on a new form to the one a typed discriminator names (#5999)',
      async (_, other) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'Other', properties: { note: { type: 'string' } }, ...other },
            { title: 'v2', properties: { kind: { type: 'string', pattern: '^v2\\.' }, y: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema });

        await user.type(elementOf(node, '#root_kind'), 'v2.1');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(node.querySelector('#root_y')).toBeInTheDocument();
      },
    );

    // Other holds nothing but `kind` and an empty value the data or a cleared edit left, which isn't half-filled, so v2,
    // the only option matching the data, is shown
    it.each<[string, RJSFSchema, Record<string, unknown>]>([
      ['a null field', {}, { note: null }],
      [
        'an empty minItems list',
        { properties: { tags: { type: 'array', items: { type: 'string' }, minItems: 1 } } },
        { tags: [] },
      ],
      [
        'a list of a null row',
        { properties: { tags: { type: 'array', items: { type: 'string' }, minItems: 1 } } },
        { tags: [null] },
      ],
      [
        'an empty object requiring a field',
        { properties: { addr: { type: 'object', properties: { street: { type: 'string' } }, required: ['street'] } } },
        { addr: {} },
      ],
      ['an empty string under minLength', { properties: { note: { type: 'string', minLength: 1 } } }, { note: '' }],
    ])(
      'switches from a catch-all option holding %s to the one a typed discriminator names (#5999)',
      async (_, other, initialFormData) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'Other', properties: { note: { type: 'string' } }, ...other },
            { title: 'v2', properties: { kind: { type: 'string', pattern: '^v2\\.' }, y: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData });

        await user.type(elementOf(node, '#root_kind'), 'v2.1');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(node.querySelector('#root_y')).toBeInTheDocument();
      },
    );

    // The list row typed into and cleared holds `null`, nothing filled in, so Other holds no half-filled field
    it('switches from a catch-all option whose list row was typed into and cleared to the one a typed discriminator names (#5999)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: { type: 'string' } },
        discriminator: { propertyName: 'kind' },
        oneOf: [
          { title: 'Other', properties: { tags: { type: 'array', items: { type: 'string' }, minItems: 1 } } },
          { title: 'v2', properties: { kind: { type: 'string', pattern: '^v2\\.' }, y: { type: 'string' } } },
        ],
      };
      const { node } = createFormComponent({ schema });
      await user.type(elementOf(node, '#root_tags_0'), 'a{Backspace}');

      await user.type(elementOf(node, '#root_kind'), 'v2.1');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(node.querySelector('#root_y')).toBeInTheDocument();
    });

    // Other's filled `note` is checked beside the `minItems` row the form starts it with, which Other rejects, so Other is
    // kept, as a catch-all without the list is
    it('keeps a catch-all option whose own filled field is valid beside a list it starts through a typed discriminator (#5999)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: { type: 'string' } },
        discriminator: { propertyName: 'kind' },
        oneOf: [
          {
            title: 'Other',
            properties: { note: { type: 'string' }, tags: { type: 'array', items: { type: 'string' }, minItems: 1 } },
          },
          { title: 'v2', properties: { kind: { type: 'string', pattern: '^v2\\.' }, y: { type: 'string' } } },
        ],
      };
      const { node } = createFormComponent({ schema });
      await user.type(elementOf(node, '#root_note'), 'hello');

      await user.type(elementOf(node, '#root_kind'), 'v2.1');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_note')).toHaveValue('hello');
      expect(node.querySelector('#root_y')).not.toBeInTheDocument();
    });

    const halfFilled: RJSFSchema = { type: 'string', minLength: 3 };
    // A's half-filled `x` is checked beside the start A rejects, an untouched `minItems` row, a tuple's empty slots or the
    // `default` `x`'s constraint hangs on, so A isn't left as `x` turns valid
    it.each<[string, Record<string, unknown>, RJSFSchema, Record<string, unknown>]>([
      [
        'a minItems list',
        {},
        { properties: { x: halfFilled, tags: { type: 'array', items: { type: 'string' }, minItems: 1 } } },
        { x: 'abc' },
      ],
      [
        'a minItems list under liveOmit',
        { omitExtraData: true, liveOmit: 'onChange' },
        { properties: { x: halfFilled, tags: { type: 'array', items: { type: 'string' }, minItems: 1 } } },
        { x: 'abc' },
      ],
      [
        'a fixed tuple',
        {},
        { properties: { x: halfFilled, pair: { type: 'array', items: [{ type: 'string' }, { type: 'number' }] } } },
        { x: 'abc' },
      ],
      [
        'a default its constraint depends on',
        {},
        {
          properties: { mode: { type: 'string', enum: ['strict', 'lenient'], default: 'strict' } },
          dependencies: {
            mode: {
              oneOf: [
                { properties: { mode: { enum: ['strict'] }, x: halfFilled } },
                { properties: { mode: { enum: ['lenient'] }, z: { type: 'string' } } },
              ],
            },
          },
        },
        { mode: 'strict', x: 'abc' },
      ],
    ])(
      'keeps an option declaring no discriminator as its own field turns valid beside a start it rejects, %s (#5999)',
      async (_, props, a, initialFormData) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', ...a },
            { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
          ],
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData, ...props });
        await user.type(elementOf(node, '#root_x'), '{Backspace}');
        await user.type(elementOf(node, '#root_kind'), 'a');

        await user.type(elementOf(node, '#root_x'), 'cd');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
        expect(node.querySelector('#root_x')).toHaveValue('abcd');
        expect(node.querySelector('#root_y')).not.toBeInTheDocument();
        expect(onChange.mock.lastCall?.[0].formData).toMatchObject({ kind: 'a', x: 'abcd' });
      },
    );

    // A rejects `kind` only beside `x`, so, kept while `x` is invalid, it switches once, as `x` turns valid, and the omitted `x` doesn't bring it back
    it('switches once from an option rejecting a typed discriminator beside its own field as that field turns valid, under liveOmit (#5999)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: { type: 'string' } },
        discriminator: { propertyName: 'kind' },
        oneOf: [
          {
            title: 'A',
            properties: { x: { type: 'string', minLength: 3 } },
            dependencies: { x: { not: { required: ['kind'] } } },
          },
          { title: 'B', properties: { kind: { type: 'string', pattern: '^b' }, y: { type: 'string' } } },
        ],
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: { x: 'abc' },
        omitExtraData: true,
        liveOmit: 'onChange',
      });
      await user.type(elementOf(node, '#root_x'), '{Backspace}');
      await user.type(elementOf(node, '#root_kind'), 'b1');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');

      await user.type(elementOf(node, '#root_x'), 'c');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(node.querySelector('#root_x')).not.toBeInTheDocument();
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'b1' });

      await user.type(elementOf(node, '#root_y'), 'y');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'b1', y: 'y' });
    });

    // A's `not` holds of any object without `kind`, so it rejects `{}` and its other data too; it rejects `kind` alone
    it.each<[string, RJSFSchema]>([
      ['a not on its pattern', { not: { properties: { kind: { pattern: '^b' } } } }],
      ['a not on its enum', { not: { properties: { kind: { enum: ['b1', 'b2'] } } } }],
      ['an if on its pattern with a false then', { if: { properties: { kind: { pattern: '^b' } } }, then: false }],
      ['a not inside an allOf', { allOf: [{ not: { properties: { kind: { pattern: '^b' } } } }] }],
    ])(
      'switches from an option rejecting a retyped discriminator by %s, which no required beside it bounds (#5999)',
      async (_, a) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { kind: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', ...a, properties: { x: { type: 'string' } } },
            { title: 'B', properties: { kind: { type: 'string', pattern: '^b' }, y: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData: { kind: 'a1', x: 'abc' } });
        await user.clear(elementOf(node, '#root_kind'));

        await user.type(elementOf(node, '#root_kind'), 'b1');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(node.querySelector('#root_y')).toBeInTheDocument();
      },
    );

    // A is asked about the value of `kind` alone, so its own half-filled `x`, which B doesn't declare, can't switch it
    it.each<[string, Record<string, unknown>]>([
      ['the plain form', {}],
      ['omitExtraData with liveOmit', { omitExtraData: true, liveOmit: 'onChange' }],
    ])(
      'keeps an option with an invalid field of its own through a retyped discriminator, %s (#5982)',
      async (_, props) => {
        const schema: RJSFSchema = {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            {
              title: 'A',
              properties: { kind: { type: 'string', default: 'alpha' }, x: { type: 'string', minLength: 3 } },
            },
            { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
          ],
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData: { kind: 'alpha' }, ...props });
        await user.type(elementOf(node, '#root_x'), 'q');
        await user.clear(elementOf(node, '#root_kind'));

        await user.type(elementOf(node, '#root_kind'), 'a');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
        expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'a', x: 'q' });

        await user.type(elementOf(node, '#root_kind'), 'lpha');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
        expect(node.querySelector('#root_x')).toHaveValue('q');
        expect(node.querySelector('#root_y')).not.toBeInTheDocument();
        expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'alpha', x: 'q' });
      },
    );

    // B alone pins `beta`, so the form switches there although A, a free string, also accepts it
    it('switches to the one option pinning a retyped discriminator by its default (#5982)', async () => {
      const option = (title: string, kind: string, key: string): RJSFSchema => ({
        title,
        properties: { kind: { type: 'string', default: kind }, [key]: { type: 'string' } },
        additionalProperties: false,
      });
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: { type: 'string' } },
        discriminator: { propertyName: 'kind' },
        oneOf: [option('A', 'alpha', 'x'), option('B', 'beta', 'y')],
      };
      const { node } = createFormComponent({ schema, initialFormData: { kind: 'alpha' } });
      await user.type(elementOf(node, '#root_x'), 'q');
      await user.clear(elementOf(node, '#root_kind'));

      await user.type(elementOf(node, '#root_kind'), 'beta');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(node.querySelector('#root_y')).toBeInTheDocument();
      expect(node.querySelector('#root_x')).not.toBeInTheDocument();
    });

    // Other was shown for `beta` before any edit, so an edit to `x` keeps it although B alone pins `beta`
    it.each([
      ['on the plain form', {}],
      ['under liveOmit', { omitExtraData: true, liveOmit: 'onChange' as const }],
    ])(
      'keeps an option shown for a value another option pins while the user types elsewhere, %s (#5982)',
      async (_, props) => {
        const schema: RJSFSchema = {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'Other', properties: { kind: { type: 'string' }, x: { type: 'string' } } },
            { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
          ],
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData: { kind: 'beta', x: 'q' }, ...props });

        await user.type(elementOf(node, '#root_x'), 'wer');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
        expect(node.querySelector('#root_x')).toHaveValue('qwer');
        expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'beta', x: 'qwer' });
      },
    );

    // No option pins `custom`, which Other accepts, so the pick of Other stands through the retyped discriminator
    it('keeps a pick of an option accepting a value another option pins through a retyped discriminator (#5982)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
          { title: 'C', properties: { kind: { type: 'string', default: 'gamma' }, z: { type: 'string' } } },
          { title: 'Other', properties: { kind: { type: 'string' }, note: { type: 'string' } } },
        ],
      };
      const { node, onChange } = createFormComponent({ schema, initialFormData: { kind: 'beta' } });

      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'Other');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('2');

      await user.clear(elementOf(node, '#root_kind'));
      await user.type(elementOf(node, '#root_kind'), 'custom');
      await user.type(elementOf(node, '#root_note'), 'hello');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('2');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'custom', note: 'hello' });
    });

    // The pick of B was made for `alpha`, but B's own `beta` is what it was left at, so retyping `alpha` goes back to A
    it('switches back to the option pinning a value retyped after a pick of another (#5982)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          { title: 'A', properties: { kind: { type: 'string', default: 'alpha' }, x: { type: 'string' } } },
          { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { kind: 'alpha' } });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      expect(elementOf(node, '#root_kind')).toHaveValue('beta');
      await user.clear(elementOf(node, '#root_kind'));

      await user.type(elementOf(node, '#root_kind'), 'alpha');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_x')).toBeInTheDocument();
    });

    // Person requires one of `x` and `z`, which `{ kind }` alone holds neither of, so it is asked about its free string
    it('keeps an option requiring one of several fields with an invalid one through a retyped discriminator (#5982)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          {
            title: 'Person',
            properties: {
              kind: { type: 'string', default: 'person' },
              x: { type: 'string', format: 'email' },
              z: { type: 'string' },
            },
            anyOf: [{ required: ['x'] }, { required: ['z'] }],
          },
          { title: 'Company', properties: { kind: { type: 'string', default: 'company' }, y: { type: 'string' } } },
        ],
      };
      const { node, onChange } = createFormComponent({ schema, initialFormData: { kind: 'person', x: 'q@e.se' } });
      await user.clear(elementOf(node, '#root_kind'));
      await user.type(elementOf(node, '#root_x'), '@');

      await user.type(elementOf(node, '#root_kind'), 'p');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_x')).toHaveValue('q@e.se@');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'p', x: 'q@e.se@' });
    });

    // As above with an integer discriminator, which a value's guessed type `number` still allows
    it('keeps an option requiring one of several fields through a retyped integer discriminator (#5982)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          {
            title: 'Person',
            properties: { kind: { type: 'integer', default: 1 }, x: { type: 'string', format: 'email' }, z: {} },
            anyOf: [{ required: ['x'] }, { required: ['z'] }],
          },
          { title: 'Company', properties: { kind: { type: 'integer', default: 2 }, y: { type: 'string' } } },
        ],
      };
      const { node, onChange } = createFormComponent({ schema, initialFormData: { kind: 1, x: 'q@e.se' } });
      await user.clear(elementOf(node, '#root_kind'));
      await user.type(elementOf(node, '#root_x'), '@');

      await user.type(elementOf(node, '#root_kind'), '3');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_x')).toHaveValue('q@e.se@');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 3, x: 'q@e.se@' });
    });

    // The pick of Other was made for `beta`, but clearing and retyping `beta` is the user naming B again
    it.each([
      ['const', { const: 'beta' }, { const: 'gamma' }],
      ['default', { default: 'beta' }, { default: 'gamma' }],
    ])(
      'switches to the option a discriminator retyped after a pick of another names by its %s (#5982)',
      async (_, beta: RJSFSchema, gamma: RJSFSchema) => {
        const schema: RJSFSchema = {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'B', properties: { kind: { type: 'string', ...beta }, y: { type: 'string' } } },
            { title: 'C', properties: { kind: { type: 'string', ...gamma }, z: { type: 'string' } } },
            { title: 'Other', properties: { kind: { type: 'string' }, note: { type: 'string' } } },
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData: { kind: 'beta' } });
        await user.selectOptions(selectOf(node, 'root__oneof_select'), 'Other');
        await user.clear(elementOf(node, '#root_kind'));

        await user.type(elementOf(node, '#root_kind'), 'beta');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
        expect(node.querySelector('#root_y')).toBeInTheDocument();
      },
    );

    // As above, through a select for `kind` on the object, set to a value only Other accepts and back
    it('switches to the option a discriminator select names again after a pick of another (#5982)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: { type: 'string', enum: ['beta', 'gamma', 'custom'] } },
        discriminator: { propertyName: 'kind' },
        oneOf: [
          { title: 'B', properties: { kind: { const: 'beta' }, y: { type: 'string' } } },
          { title: 'C', properties: { kind: { const: 'gamma' }, z: { type: 'string' } } },
          { title: 'Other', properties: { kind: { type: 'string' }, note: { type: 'string' } } },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { kind: 'beta' } });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'Other');
      await user.selectOptions(selectOf(node, 'root_kind'), 'custom');

      await user.selectOptions(selectOf(node, 'root_kind'), 'beta');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_y')).toBeInTheDocument();
    });

    // A rejects `beta` and B rejects `x`, so an edit to `x` matches the data again rather than switching to B
    it('keeps the option shown for a value it rejects and another pins while the user types elsewhere (#5982)', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          { title: 'A', properties: { kind: { type: 'string', pattern: '^a' }, x: { type: 'string' } } },
          {
            title: 'B',
            properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } },
            additionalProperties: false,
          },
        ],
      };
      const { node, onChange } = createFormComponent({ schema, initialFormData: { kind: 'beta', x: 'q' } });

      await user.type(elementOf(node, '#root_x'), 'we');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_x')).toHaveValue('qwe');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ kind: 'beta', x: 'qwe' });
    });

    // Without a discriminator, an edit to the object as a whole is matched again however the field is told apart
    it('matches the options again when a key is added to an object with no discriminator', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { n: { type: 'string' } },
        additionalProperties: { type: 'string' },
        oneOf: [
          { title: 'A', properties: { x: { type: 'string' } }, maxProperties: 2 },
          { title: 'B', properties: { x: { type: 'string' }, y: { type: 'string' } }, minProperties: 3 },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { n: 'n', x: 'q' } });
      await user.type(elementOf(node, '#root_x'), 'q');

      await user.click(screen.getByRole('button', { name: 'Add Item' }));

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(node.querySelector('#root_y')).toBeInTheDocument();
    });

    it('keeps the option that data edited in a property of the object itself fits as well as another', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { name: { type: 'string' } },
        oneOf: [
          { title: 'A', properties: { a: { type: 'string' } } },
          { title: 'B', properties: { a: { type: 'string' }, b: { type: 'string' } } },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: {} });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');

      await user.type(elementOf(node, '#root_name'), 'n');
      await user.type(elementOf(node, '#root_a'), 'a');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(ids(node, 'input, select')).toEqual(['root_name', 'root__oneof_select', 'root_a', 'root_b']);
    });

    it('keeps an option held through an edit inside it when a property no option declares is edited', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { name: { type: 'string' } },
        oneOf: [
          { title: 'A', properties: { a: { type: 'string' } } },
          {
            title: 'B',
            properties: { a: { type: 'string', maxLength: 2 }, b: { type: 'string' } },
            required: ['b'],
          },
        ],
      };
      const { node, onChange } = createFormComponent({
        schema,
        initialFormData: {},
        omitExtraData: true,
        liveOmit: 'onChange',
      });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      await user.type(elementOf(node, '#root_b'), 'z');
      await user.type(elementOf(node, '#root_a'), 'abc');

      await user.type(elementOf(node, '#root_name'), 'n');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(ids(node, 'input, select')).toEqual(['root_name', 'root__oneof_select', 'root_a', 'root_b']);
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ formData: { a: 'abc', b: 'z', name: 'n' } }),
        'root_name',
      );
    });

    it.each<[string, RJSFSchema & { 'x-group'?: string }]>([
      ['$defs', { $defs: { unused: { type: 'string' } } }],
      ['discriminator', { discriminator: { propertyName: 'b' } }],
      ['an x- keyword', { 'x-group': 'b' }],
    ])(
      'keeps an option carrying %s, which constrains no value, held through an edit to a property no option declares',
      async (_, keywords) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { name: { type: 'string' } },
          oneOf: [
            { title: 'A', properties: { a: { type: 'string' } } },
            {
              title: 'B',
              properties: { a: { type: 'string', maxLength: 2 }, b: { type: 'string' } },
              required: ['b'],
              ...keywords,
            },
          ],
        };
        const { node } = createFormComponent({ schema, initialFormData: {} });
        await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
        await user.type(elementOf(node, '#root_b'), 'z');
        await user.type(elementOf(node, '#root_a'), 'abc');

        await user.type(elementOf(node, '#root_name'), 'n');

        expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
        expect(ids(node, 'input, select')).toEqual(['root_name', 'root__oneof_select', 'root_a', 'root_b']);
      },
    );

    it("matches the option again after an edit to a property only an option's required names", async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' }, b: { type: 'string' } },
        oneOf: [
          { title: 'A', required: ['a'] },
          { title: 'B', required: ['b'] },
        ],
      };
      const { node, onChange } = createFormComponent({ schema, initialFormData: { a: 'q' } });
      await user.clear(elementOf(node, '#root_a'));

      await user.type(elementOf(node, '#root_b'), 'x');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ formData: { b: 'x' } }), 'root_b');
    });

    it('matches the option again after an edit to a property options tell apart by their number of keys', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' }, b: { type: 'string' } },
        anyOf: [
          { title: 'Few', maxProperties: 1 },
          { title: 'Many', minProperties: 2 },
        ],
      };
      const { node } = createFormComponent({ schema, initialFormData: { a: 'x' } });

      await user.type(elementOf(node, '#root_b'), 'y');

      expect(selectOf(node, 'root__anyof_select')).toHaveValue('1');
    });

    it('keeps the option shown, and submits under it, when transformChange refuses an edit to a property its options can disagree about', async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { name: { type: 'string' } },
        oneOf: [
          { title: 'A', properties: { a: { type: 'string' } } },
          { title: 'B', properties: { b: { type: 'string' } }, required: ['name'] },
        ],
      };
      let refuses = false;
      const { node, onSubmit } = createFormComponent({
        schema,
        initialFormData: { a: 'v' },
        omitExtraData: true,
        transformChange: (next, previous) => (refuses ? previous : next),
      });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      refuses = true;

      await user.type(elementOf(node, '#root_name'), 'x');

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
      await submitForm(node, user);
      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ formData: {} }), expect.anything());
    });
  });

  it('moves the selections of array items with the items', async () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        anyOf: [
          { title: 'A', type: 'object', properties: { name: { type: 'string' } } },
          { title: 'B', type: 'object', properties: { name: { type: 'string' }, more: { type: 'string' } } },
        ],
      },
    };
    const { node } = createFormComponent({ schema, initialFormData: [{ name: 'first' }, { name: 'second' }] });
    await user.selectOptions(selectOf(node, 'root_0__anyof_select'), 'B');

    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(node.querySelector('#root_0_name')).toHaveValue('second');
    expect(selectOf(node, 'root_0__anyof_select')).toHaveValue('0');
    expect(node.querySelector('#root_1_name')).toHaveValue('first');
    expect(selectOf(node, 'root_1__anyof_select')).toHaveValue('1');
  });

  it('keeps the selections of array items on their items when transformChange refuses the reorder', async () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        anyOf: [
          { title: 'A', type: 'object', properties: { name: { type: 'string' } } },
          { title: 'B', type: 'object', properties: { name: { type: 'string' }, more: { type: 'string' } } },
        ],
      },
    };
    let refuses = false;
    const { node } = createFormComponent({
      schema,
      initialFormData: [{ name: 'first' }, { name: 'second' }],
      transformChange: (next, previous) => (refuses ? previous : next),
    });
    await user.selectOptions(selectOf(node, 'root_0__anyof_select'), 'B');
    refuses = true;

    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(node.querySelector('#root_0_name')).toHaveValue('first');
    expect(selectOf(node, 'root_0__anyof_select')).toHaveValue('1');
    expect(node.querySelector('#root_1_name')).toHaveValue('second');
    expect(selectOf(node, 'root_1__anyof_select')).toHaveValue('0');
  });

  it('keeps the selections of array items on the items transformChange leaves where they were when it rewrites a reorder', async () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        anyOf: [
          { title: 'A', type: 'object', properties: { name: { type: 'string' } } },
          { title: 'B', type: 'object', properties: { name: { type: 'string' }, more: { type: 'string' } } },
        ],
      },
    };
    let rewrites = false;
    const { node } = createFormComponent({
      schema,
      initialFormData: [{ name: 'first' }, { name: 'second' }],
      // Puts the rows back where they were, renaming the second
      transformChange: (next, previous) =>
        rewrites && Array.isArray(previous) ? [previous[0], { ...previous[1], name: 'second!' }] : next,
    });
    await user.selectOptions(selectOf(node, 'root_0__anyof_select'), 'B');
    rewrites = true;

    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(node.querySelector('#root_0_name')).toHaveValue('first');
    expect(selectOf(node, 'root_0__anyof_select')).toHaveValue('1');
    expect(node.querySelector('#root_1_name')).toHaveValue('second!');
    expect(selectOf(node, 'root_1__anyof_select')).toHaveValue('0');
  });

  it('keeps the selections of array items where they are when setFieldValue changes the array after a refused reorder', async () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        anyOf: [
          { title: 'A', type: 'object', properties: { name: { type: 'string' } } },
          { title: 'B', type: 'object', properties: { name: { type: 'string' }, more: { type: 'string' } } },
        ],
      },
    };
    const ref = createFormRef();
    let refuses = false;
    const { node } = createFormComponent({
      ref,
      schema,
      initialFormData: [{ name: 'first' }, { name: 'second' }],
      transformChange: (next, previous) => (refuses ? previous : next),
    });
    await user.selectOptions(selectOf(node, 'root_0__anyof_select'), 'B');
    refuses = true;
    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);
    refuses = false;

    act(() => handleOf(ref).setFieldValue('', [{ name: 'first' }, { name: 'second' }, { name: 'third' }]));

    expect(node.querySelector('#root_0_name')).toHaveValue('first');
    expect(selectOf(node, 'root_0__anyof_select')).toHaveValue('1');
    expect(selectOf(node, 'root_1__anyof_select')).toHaveValue('0');
    expect(selectOf(node, 'root_2__anyof_select')).toHaveValue('0');
  });

  it('keeps the selections of array items on their items when transformChange takes an edit and refuses the removal made on top of it', async () => {
    const schema: RJSFSchema = {
      type: 'array',
      items: {
        anyOf: [
          { title: 'A', type: 'object', properties: { name: { type: 'string' } } },
          { title: 'B', type: 'object', properties: { name: { type: 'string' }, more: { type: 'string' } } },
        ],
      },
    };
    const ref = createFormRef();
    const { node } = createFormComponent({
      ref,
      schema,
      initialFormData: [{ name: 'first' }, { name: 'second' }],
      // Refuses any change that shortens the array
      transformChange: (next, previous) =>
        Array.isArray(next) && Array.isArray(previous) && next.length < previous.length ? previous : next,
    });
    await user.selectOptions(selectOf(node, 'root_1__anyof_select'), 'B');

    // Both before any commit, so the removal is made on top of the edit
    act(() => {
      handleOf(ref).setFieldValue([1, 'name'], 'edited');
      node.querySelectorAll<HTMLButtonElement>('.rjsf-array-item-remove')[0].click();
    });

    expect(node.querySelector('#root_0_name')).toHaveValue('first');
    expect(node.querySelector('#root_1_name')).toHaveValue('edited');
    expect(selectOf(node, 'root_0__anyof_select')).toHaveValue('0');
    expect(selectOf(node, 'root_1__anyof_select')).toHaveValue('1');
  });

  it('drops the selection of an additional property with the property, so one added under its name starts over', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: {
        anyOf: [
          { title: 'A', type: 'object', properties: { name: { type: 'string' } } },
          { title: 'B', type: 'object', properties: { name: { type: 'string' }, more: { type: 'string' } } },
        ],
      },
    };
    const { node } = createFormComponent({ schema, initialFormData: {} });
    await user.click(elementOf(node, '.rjsf-object-property-expand'));
    await user.selectOptions(selectOf(node, 'root_newKey__anyof_select'), 'B');

    await user.click(elementOf(node, '.rjsf-object-property-remove'));
    await user.click(elementOf(node, '.rjsf-object-property-expand'));

    expect(selectOf(node, 'root_newKey__anyof_select')).toHaveValue('0');
  });

  it('keeps the selection of a field whose components unmount and mount again', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: {
          anyOf: [
            { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
            { title: 'B', type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
          ],
        },
      },
    };
    const hidden: UiSchema = { o: { 'ui:field': () => null, 'ui:fieldReplacesAnyOrOneOf': true } };
    const { node, rerender } = createFormComponent({ schema });
    await user.selectOptions(selectOf(node, 'root_o__anyof_select'), 'B');

    rerender({ schema, uiSchema: hidden });
    expect(node.querySelector('#root_o__anyof_select')).toBeNull();
    rerender({ schema, uiSchema: {} });

    expect(selectOf(node, 'root_o__anyof_select')).toHaveValue('1');
  });

  it('starts the choice over when a condition swaps the option list, and finds it again when it swaps back', async () => {
    const options = (prefix: string): RJSFSchema[] => [
      { title: `${prefix}1`, type: 'object', properties: { v: { type: 'string' } } },
      { title: `${prefix}2`, type: 'object', properties: { v: { type: 'string' }, w: { type: 'string' } } },
    ];
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string', enum: ['a', 'b'], default: 'a' } },
      if: { properties: { kind: { const: 'a' } } },
      then: { properties: { x: { anyOf: options('A') } } },
      else: { properties: { x: { anyOf: options('B') } } },
    };
    const { node } = createFormComponent({ schema });
    await user.selectOptions(selectOf(node, 'root_x__anyof_select'), 'A2');

    await user.selectOptions(selectOf(node, 'root_kind'), 'b');
    // The selection is kept by the list it was made in, so the new list opens on the option the data matches
    expect(getSelected(selectOf(node, 'root_x__anyof_select'))).toBe('B1');

    await user.selectOptions(selectOf(node, 'root_kind'), 'a');
    expect(getSelected(selectOf(node, 'root_x__anyof_select'))).toBe('A2');
  });

  it('leaves the option shown when transformChange refuses a switch, and matches data setFieldValue sets again, preferring the selection', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        o: {
          anyOf: [
            { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
            { title: 'B', type: 'object', properties: { b: { type: 'string' } }, required: ['b'] },
          ],
        },
      },
    };
    const ref = createFormRef();
    let refuses = true;
    const { node } = createFormComponent({
      ref,
      schema,
      initialFormData: { o: { a: 'x' } },
      transformChange: (next, previous) => (refuses ? previous : next),
    });
    await user.selectOptions(selectOf(node, 'root_o__anyof_select'), 'B');
    expect(selectOf(node, 'root_o__anyof_select')).toHaveValue('0');
    refuses = false;
    await user.selectOptions(selectOf(node, 'root_o__anyof_select'), 'B');

    act(() => handleOf(ref).setFieldValue('o', { a: 'v' }));
    expect(selectOf(node, 'root_o__anyof_select')).toHaveValue('0');

    act(() => handleOf(ref).setFieldValue('o', { b: 'z', a: 'w' }));
    expect(selectOf(node, 'root_o__anyof_select')).toHaveValue('1');
  });

  it('shows data setFieldValue sets under the option it fits best, even when the selected option fits it too', async () => {
    const schema: RJSFSchema = {
      oneOf: [
        { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
        { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
      ],
    };
    const ref = createFormRef();
    const { node } = createFormComponent({ ref, schema, initialFormData: {} });
    await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');

    act(() => handleOf(ref).setFieldValue('', { a: 'x' }));

    expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
    expect(node.querySelector('#root_a')).toHaveValue('x');
  });

  describe('picking the selected option again while the data shows another', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' } },
      anyOf: [
        { title: 'A', required: ['x'], properties: { x: { minLength: 3 } } },
        { title: 'B', properties: { x: { maxLength: 2 } } },
      ],
    };

    it('shows the option after an edit to a property of the object matched the other', async () => {
      const { node } = createFormComponent({ schema, initialFormData: {} });
      await user.selectOptions(selectOf(node, 'root__anyof_select'), 'B');
      await user.selectOptions(selectOf(node, 'root__anyof_select'), 'A');
      await user.type(elementOf(node, '#root_x'), 'h');
      expect(selectOf(node, 'root__anyof_select')).toHaveValue('1');

      await user.selectOptions(selectOf(node, 'root__anyof_select'), 'A');
      expect(selectOf(node, 'root__anyof_select')).toHaveValue('0');
    });

    it('shows the option after data setFieldValue sets matched the other', async () => {
      const ref = createFormRef();
      const { node } = createFormComponent({ ref, schema, initialFormData: {} });
      await user.selectOptions(selectOf(node, 'root__anyof_select'), 'B');
      act(() => handleOf(ref).setFieldValue('', { x: 'abcd' }));
      expect(selectOf(node, 'root__anyof_select')).toHaveValue('0');

      await user.selectOptions(selectOf(node, 'root__anyof_select'), 'B');
      expect(selectOf(node, 'root__anyof_select')).toHaveValue('1');
    });
  });

  describe('an option holding a condition (#5990)', () => {
    const declared: RJSFSchema = { properties: { kind: { type: 'string' } } };
    const branch: RJSFSchema = {
      properties: { n: { type: 'number' }, extra: { type: 'string', default: 'E' } },
    };
    const conditional: RJSFSchema = {
      ...declared,
      if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
      then: branch,
    };
    const plain: RJSFSchema = {
      title: 'B',
      properties: { kind: { type: 'string' }, n: { type: 'number' }, d: { type: 'string', default: 'D' } },
    };

    const options: [string, RJSFSchema][] = [
      ['an if', { ...conditional, title: 'A' }],
      ['an if in an allOf entry', { title: 'A', allOf: [conditional] }],
      ['dependencies', { ...declared, title: 'A', dependencies: { kind: branch } }],
      ['a $ref to an if', { title: 'A', $ref: '#/definitions/conditional' }],
    ];
    const seeds = [
      { kind: 'a', n: 1 },
      { kind: 'z', n: 1 },
      { kind: 'z', q: 1 },
    ];
    it.each(
      options.flatMap(([name, option]) =>
        (['allow', 'forbid'] as const).flatMap((whenAbsent) =>
          seeds.map((seed) => ({ name, option, whenAbsent, seed })),
        ),
      ),
    )(
      'shows after a reset what it shows at mount, holding $name under $whenAbsent for $seed',
      ({ option, whenAbsent, seed }) => {
        const ref = createFormRef();
        const { node, getFormData } = createFormComponent({
          ref,
          schema: {
            definitions: { conditional },
            type: 'object',
            properties: { v: { type: 'object', anyOf: [option, plain] } },
          },
          initialFormData: { v: seed },
          additionalPropertiesWhenAbsent: whenAbsent,
        });
        const shown = () => [selectOf(node, 'root_v__anyof_select').value, getFormData()];
        const atMount = shown();

        act(() => handleOf(ref).reset());

        expect(shown()).toEqual(atMount);
      },
    );

    const extraKeyOptions: RJSFSchema[] = [
      { title: 'A', properties: { d: { type: 'string', default: 'D' } } },
      {
        title: 'B',
        type: 'object',
        additionalProperties: { type: 'number' },
        if: { required: ['z'] },
        then: { properties: { z: { type: 'number' } } },
      },
    ];
    // An option whose `properties` name nothing matches the data only where an absent keyword takes the data's keys
    const dependencyOptions: RJSFSchema[] = [
      { ...declared, title: 'A' },
      {
        title: 'B',
        properties: { ...declared.properties, d: { type: 'string', default: 'D' } },
        dependencies: {
          kind: { anyOf: [{ properties: { kind: { const: 'b' }, n: { type: 'number' } } }, { properties: {} }] },
        },
      },
    ];
    it.each<[string, RJSFSchema, unknown, 'allow' | 'forbid']>([
      ['extra keys the data holds none of', { type: 'object', anyOf: extraKeyOptions }, {}, 'forbid'],
      ['extra keys the data holds none of, on no type', { anyOf: extraKeyOptions }, {}, 'forbid'],
      ['dependencies options', { type: 'object', anyOf: dependencyOptions }, { kind: 'a', n: 1 }, 'allow'],
    ])(
      'shows after a reset what it shows at mount, the option holding %s',
      (_, field, seed, additionalPropertiesWhenAbsent) => {
        const ref = createFormRef();
        const { node, getFormData } = createFormComponent({
          ref,
          schema: { type: 'object', properties: { v: field } },
          initialFormData: { v: seed },
          additionalPropertiesWhenAbsent,
        });
        const shown = () => [selectOf(node, 'root_v__anyof_select').value, getFormData()];
        const atMount = shown();

        act(() => handleOf(ref).reset());

        expect(shown()).toEqual(atMount);
      },
    );

    it('is picked by the keys the branch that applies declares', () => {
      const { node, getFormData } = createFormComponent({
        schema: {
          type: 'object',
          properties: { v: { type: 'object', anyOf: [{ ...conditional, title: 'A' }, plain] } },
        },
        initialFormData: { v: { kind: 'a', n: 1 } },
      });

      expect(selectOf(node, 'root_v__anyof_select')).toHaveDisplayValue('A');
      expect(getFormData()).toEqual({ v: { kind: 'a', n: 1, extra: 'E' } });
    });
  });

  describe('a reset (#5944)', () => {
    const optionsOf = (hasDefaults: boolean): RJSFSchema[] =>
      ['a', 'b'].map((key) => ({
        title: key.toUpperCase(),
        type: 'object',
        properties: { [key]: { type: 'string', ...(hasDefaults && { default: `${key.toUpperCase()}!` }) } },
      }));
    const placements = (
      field: RJSFSchema,
      keyword: string,
    ): { place: string; schema: RJSFSchema; selectId: string; seeds: unknown[] }[] => [
      { place: 'the root', schema: field, selectId: `root__${keyword}_select`, seeds: [{}, undefined] },
      {
        place: 'an object property',
        schema: { type: 'object', properties: { v: field } },
        selectId: `root_v__${keyword}_select`,
        seeds: [{ v: {} }, {}, undefined],
      },
      {
        place: 'an array item',
        schema: { type: 'object', properties: { l: { type: 'array', minItems: 1, items: field } } },
        selectId: `root_l_0__${keyword}_select`,
        seeds: [{ l: [{}] }, undefined],
      },
    ];

    it.each(
      (['oneOf', 'anyOf'] as const).flatMap((keyword) =>
        [true, false].flatMap((hasDefaults) =>
          placements({ [keyword]: optionsOf(hasDefaults) }, keyword.toLowerCase()).flatMap(
            ({ place, schema, selectId, seeds }) =>
              seeds.map((seed) => ({
                keyword,
                defaults: hasDefaults ? 'with defaults' : 'without defaults',
                place,
                schema,
                selectId,
                seed,
              })),
          ),
        ),
      ),
    )(
      'shows what a mount on the seed shows after a pick, $keyword options $defaults at $place seeded with $seed',
      async ({ schema, selectId, seed }) => {
        const ref = createFormRef();
        const { node, getFormData } = createFormComponent({ ref, schema, initialFormData: seed });
        const shown = () => [selectOf(node, selectId).value, getFormData()];
        const atMount = shown();
        expect(selectOf(node, selectId)).toHaveDisplayValue('A');
        await user.selectOptions(selectOf(node, selectId), 'B');
        expect(selectOf(node, selectId)).toHaveDisplayValue('B');

        act(() => handleOf(ref).reset());

        expect(shown()).toEqual(atMount);
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      },
    );

    it('drops what the user typed under the option picked along with the pick', async () => {
      const ref = createFormRef();
      const { node } = createFormComponent({ ref, schema: { oneOf: optionsOf(false) }, initialFormData: {} });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      await user.type(elementOf(node, '#root_b'), 'y');

      act(() => handleOf(ref).reset());

      expect(selectOf(node, 'root__oneof_select')).toHaveDisplayValue('A');
      expect(node.querySelector('#root_a')).toHaveValue('');
      expect(node.querySelector('#root_b')).toBeNull();
    });

    it('shows a form passed formData the option a mount on the data it holds shows', async () => {
      const ref = createFormRef();
      const schema: RJSFSchema = {
        type: 'object',
        properties: { plain: { oneOf: optionsOf(false) }, filled: { oneOf: optionsOf(true) } },
      };
      const { container } = render(<AcceptingParent ref={ref} schema={schema} initialValue={{ plain: {} }} />);
      await user.selectOptions(selectOf(container, 'root_plain__oneof_select'), 'B');
      await user.selectOptions(selectOf(container, 'root_filled__oneof_select'), 'B');
      expect(handleOf(ref).getFormData()).toEqual({ plain: {}, filled: { b: 'B!' } });

      act(() => handleOf(ref).reset());

      // The parent stored both switches, so the data stays: `filled` holds what only B fills, and `plain` nothing to
      // tell its options apart by
      expect(handleOf(ref).getFormData()).toEqual({ plain: {}, filled: { b: 'B!' } });
      expect(selectOf(container, 'root_plain__oneof_select')).toHaveDisplayValue('A');
      expect(selectOf(container, 'root_filled__oneof_select')).toHaveDisplayValue('B');
      expect(handleOf(ref).getStatus().dirty).toBe(false);
    });

    describe('to saved data', () => {
      // Each option of `shared` takes `name`, so data holding nothing else fits both
      const optionsWith = (shared: boolean, hasDefaults = false): RJSFSchema[] =>
        optionsOf(hasDefaults).map((option) => ({
          ...option,
          properties: { ...(shared && { name: { type: 'string' } }), ...option.properties },
        }));
      const mount = (options: RJSFSchema[], initialFormData: unknown = { v: {}, w: {} }) => {
        const ref = createFormRef();
        const { node } = createFormComponent({
          ref,
          schema: {
            type: 'object',
            properties: { note: { type: 'string' }, v: { oneOf: options }, w: { oneOf: options } },
          },
          initialFormData,
        });
        return { node, handle: handleOf(ref), option: (key: string) => selectOf(node, `root_${key}__oneof_select`) };
      };
      /** The form's data with `changes` written over it, each key they leave out holding the form's own value */
      const dataWith = (handle: FormRef, changes: object) => {
        const data = handle.getFormData();
        if (!isPlainObject(data)) {
          throw new Error('The form holds no object');
        }
        return { ...data, ...changes };
      };
      const jsonCopyOf = (data: unknown): unknown => JSON.parse(JSON.stringify(data));

      it('keeps the options picked where the saved data is the data the form holds', async () => {
        const { handle, option } = mount(optionsWith(false));
        await user.selectOptions(option('v'), 'B');
        await user.selectOptions(option('w'), 'B');

        act(() => handle.reset(dataWith(handle, { note: 'saved' })));

        expect(handle.getFormData()).toEqual({ note: 'saved', v: {}, w: {} });
        expect(option('v')).toHaveDisplayValue('B');
        expect(option('w')).toHaveDisplayValue('B');
        expect(handle.getStatus().dirty).toBe(false);
      });

      it('keeps an option picked for a copy a server sent back, which holds no key the form left undefined', async () => {
        const { node, handle, option } = mount(optionsWith(true));
        await user.selectOptions(option('v'), 'B');
        await user.type(elementOf(node, '#root_v_name'), 'n');
        expect(handle.getFormData()).toStrictEqual({ v: { name: 'n', b: undefined }, w: {} });

        act(() => handle.reset(jsonCopyOf(handle.getFormData())));

        expect(handle.getFormData()).toStrictEqual({ v: { name: 'n' }, w: {} });
        expect(option('v')).toHaveDisplayValue('B');
        expect(handle.getStatus().dirty).toBe(false);

        await user.selectOptions(option('v'), 'A');
        act(() => handle.reset());

        expect(handle.getFormData()).toStrictEqual({ v: { name: 'n' }, w: {} });
        expect(option('v')).toHaveDisplayValue('B');
        expect(handle.getStatus().dirty).toBe(false);
      });

      it('keeps an option picked at the root where the saved data differs in another field', async () => {
        const ref = createFormRef();
        const { node } = createFormComponent({
          ref,
          schema: {
            type: 'object',
            properties: { note: { type: 'string' } },
            oneOf: optionsWith(true).map(({ title, properties }) => ({ title, properties })),
          },
          initialFormData: {},
        });
        const handle = handleOf(ref);
        const option = () => selectOf(node, 'root__oneof_select');
        await user.selectOptions(option(), 'B');
        await user.type(elementOf(node, '#root_name'), 'n');

        act(() => handle.reset({ name: 'n', note: 'saved' }));

        expect(handle.getFormData()).toEqual({ name: 'n', note: 'saved' });
        expect(option()).toHaveDisplayValue('B');
        expect(handle.getStatus().dirty).toBe(false);

        await user.selectOptions(option(), 'A');
        act(() => handle.reset());

        expect(handle.getFormData()).toEqual({ name: 'n', note: 'saved' });
        expect(option()).toHaveDisplayValue('B');
        expect(handle.getStatus().dirty).toBe(false);
      });

      it.each([
        { record: 'no data', saved: {} },
        { record: 'empty fields', saved: { v: {}, w: {} } },
        { record: 'another record', saved: { v: { name: 'other' }, w: { name: 'other' } } },
      ])('keeps an option picked for $record that fits it as well as the first option', async ({ saved }) => {
        const { node, handle, option } = mount(optionsWith(true));
        await user.selectOptions(option('v'), 'B');
        await user.type(elementOf(node, '#root_v_name'), 'n');

        act(() => handle.reset(saved));

        expect(handle.getFormData()).toEqual(saved);
        expect(option('v')).toHaveDisplayValue('B');
        expect(option('w')).toHaveDisplayValue('A');
        expect(handle.getStatus().dirty).toBe(false);
      });

      it('shows the option the saved data fits where it no longer fits the one picked', async () => {
        const { handle, option } = mount(optionsWith(false));
        await user.selectOptions(option('v'), 'B');
        await user.selectOptions(option('w'), 'B');

        act(() => handle.reset(dataWith(handle, { w: { a: 'x' } })));

        expect(handle.getFormData()).toEqual({ v: {}, w: { a: 'x' } });
        expect(option('v')).toHaveDisplayValue('B');
        expect(option('w')).toHaveDisplayValue('A');
        expect(handle.getStatus().dirty).toBe(false);

        await user.selectOptions(option('w'), 'B');
        act(() => handle.reset());

        expect(handle.getFormData()).toEqual({ v: {}, w: { a: 'x' } });
        expect(option('v')).toHaveDisplayValue('B');
        expect(option('w')).toHaveDisplayValue('A');
      });

      it.each([
        { defaults: 'without defaults', hasDefaults: false, saved: { v: {}, w: {} } },
        { defaults: 'with defaults', hasDefaults: true, saved: { v: { b: 'B!' }, w: { a: 'A!' } } },
      ])(
        'is where a later reset() goes back to, with the option saved under, options $defaults',
        async ({ hasDefaults, saved }) => {
          const { node, handle, option } = mount(optionsWith(false, hasDefaults));
          await user.selectOptions(option('v'), 'B');
          act(() => handle.reset(handle.getFormData()));
          expect(handle.getFormData()).toEqual(saved);
          expect(option('v')).toHaveDisplayValue('B');

          await user.selectOptions(option('v'), 'A');
          await user.type(elementOf(node, '#root_v_a'), 'x');
          await user.selectOptions(option('w'), 'B');
          act(() => handle.reset());

          expect(handle.getFormData()).toEqual(saved);
          expect(option('v')).toHaveDisplayValue('B');
          expect(option('w')).toHaveDisplayValue('A');
          expect(handle.getStatus().dirty).toBe(false);
        },
      );

      it('shows the option saved under again after every later reset()', async () => {
        const { handle, option } = mount(optionsWith(false));
        await user.selectOptions(option('v'), 'B');
        act(() => handle.reset(handle.getFormData()));

        await user.selectOptions(option('v'), 'A');
        act(() => handle.reset());
        expect(option('v')).toHaveDisplayValue('B');

        await user.selectOptions(option('v'), 'A');
        act(() => handle.reset());
        expect(option('v')).toHaveDisplayValue('B');
      });
    });
  });

  describe('data from outside equal to the data before a switch the form rendered', () => {
    // `B` requires `b`, so `{ a: 'x' }` fits `A` alone
    const schema: RJSFSchema = {
      oneOf: [
        { title: 'A', type: 'object', properties: { a: { type: 'string' } }, required: ['a'] },
        { title: 'B', type: 'object', properties: { b: { type: 'string' } }, required: ['b'] },
      ],
    };

    it('is matched again after a reset', async () => {
      const ref = createFormRef();
      const { node } = createFormComponent({ ref, schema, initialFormData: { a: 'x' } });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      await user.type(elementOf(node, '#root_b'), 'q');

      act(() => handleOf(ref).reset());

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_a')).toHaveValue('x');
    });

    it.each([
      { edits: false, title: 'right after the switch' },
      { edits: true, title: 'after an edit under the new option' },
    ])('is matched again when setFieldValue puts it back, $title', async ({ edits }) => {
      const ref = createFormRef();
      const { node } = createFormComponent({ ref, schema, initialFormData: { a: 'x' } });
      await user.selectOptions(selectOf(node, 'root__oneof_select'), 'B');
      if (edits) {
        await user.type(elementOf(node, '#root_b'), 'q');
      }
      expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');

      act(() => handleOf(ref).setFieldValue('', { a: 'x' }));

      expect(selectOf(node, 'root__oneof_select')).toHaveValue('0');
      expect(node.querySelector('#root_a')).toHaveValue('x');
    });
  });

  it('keeps the selection when the schema adds an option to the list', async () => {
    const options: RJSFSchema[] = [
      { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
      { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
    ];
    const schemaOf = (oneOf: RJSFSchema[]): RJSFSchema => ({ type: 'object', properties: { o: { oneOf } } });
    // `{ o: {} }` fits every option, so only the selection shows `B`
    const props = { initialFormData: { o: {} } };
    const { node, rerender } = createFormComponent({ schema: schemaOf(options), ...props });
    await user.selectOptions(selectOf(node, 'root_o__oneof_select'), 'B');

    const withC = schemaOf([...options, { title: 'C', type: 'object', properties: { c: { type: 'string' } } }]);
    rerender({ schema: withC, ...props });

    expect(selectOf(node, 'root_o__oneof_select')).toHaveValue('1');
  });

  it('hands a custom AnyOfField only the option shown and the function that selects one', () => {
    const results: object[] = [];
    function Recording({ fieldPath, formData, options, registry }: FieldProps & { options: RJSFSchema[] }) {
      results.push(useOptionSelection(registry, fieldPath, options, formData));
      return null;
    }
    const schema: RJSFSchema = { anyOf: [{ type: 'string' }, { type: 'number' }] };
    createFormComponent({ schema, fields: { AnyOfField: Recording } });

    expect(results.length).toBeGreaterThan(0);
    for (const result of results) {
      expect(Object.keys(result).sort()).toEqual(['selectOption', 'selectedOption']);
    }
  });

  it('lets a custom AnyOfField select the option the field stubs its extra keys with', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string' },
      anyOf: [
        { title: 'A', properties: { a: { type: 'string' } } },
        { title: 'B', properties: { b: { type: 'string' } } },
      ],
    };
    const { node } = createFormComponent({
      schema,
      fields: { AnyOfField: FirstOrSecond },
      initialFormData: { b: 'v' },
    });
    expect(node.querySelector('#switch')).toHaveTextContent('1');
    expect(node.querySelector('#root_b__key')).toBeNull();

    await user.click(elementOf(node, '#switch'));

    expect(node.querySelector('#switch')).toHaveTextContent('0');
    expect(node.querySelector('#root_b__key')).toHaveValue('b');
  });

  it('shares the selection with a custom AnyOfField that passes copies of the options', async () => {
    function CopyingFirstOrSecond(props: FieldProps & { options: RJSFSchema[] }) {
      return <FirstOrSecond {...props} options={props.options.map((option) => ({ ...option }))} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      additionalProperties: { type: 'string' },
      anyOf: [
        { title: 'A', properties: { a: { type: 'string' } } },
        { title: 'B', properties: { b: { type: 'string' } } },
      ],
    };
    const { node } = createFormComponent({
      schema,
      fields: { AnyOfField: CopyingFirstOrSecond },
      initialFormData: { b: 'v' },
    });

    await user.click(elementOf(node, '#switch'));

    expect(node.querySelector('#switch')).toHaveTextContent('0');
    expect(node.querySelector('#root_b__key')).toHaveValue('b');
  });

  // `SchemaField` matches the data among the schema's options alone, so an edit must not hand its match the selection
  it('keeps the pick of an option a custom OneOfField offers beyond the schema while the user edits it (#5982)', async () => {
    const other: RJSFSchema = { title: 'Other', type: 'object', properties: { z: { type: 'string' } } };
    function WithOther(props: FieldProps & { options: RJSFSchema[] }) {
      const { fieldPath, formData, options, registry, onChange, schema } = props;
      const all = useMemo(() => [...options, other], [options]);
      const { selectedOption, selectOption } = useOptionSelection(registry, fieldPath, all, formData);
      const { SchemaField } = registry.fields;
      return (
        <>
          <button
            id='other'
            type='button'
            onClick={() => {
              selectOption(2);
              onChange(formData, fieldPath);
            }}
          >
            Other
          </button>
          <SchemaField {...props} schema={getRenderedOptionSchema(schema, all[selectedOption])} />
        </>
      );
    }
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', properties: { kind: { type: 'string', const: 'alpha' }, x: { type: 'string' } } },
        { title: 'B', properties: { kind: { type: 'string', const: 'beta' }, y: { type: 'string' } } },
      ],
    };
    const { node } = createFormComponent({
      schema,
      fields: { OneOfField: WithOther },
      initialFormData: { kind: 'alpha' },
    });
    await user.click(elementOf(node, '#other'));

    await user.type(elementOf(node, '#root_z'), 'zz');

    expect(elementOf(node, '#root_z')).toHaveValue('zz');
    expect(node.querySelector('#root_x')).toBeNull();
  });

  // The change is to the field as a whole, as a switch sends it, but names B's `beta`, which A's free string accepts
  it('switches to the option a custom OneOfField names by sending the whole object (#5982)', async () => {
    function WithBeta(props: FieldProps & { options: RJSFSchema[] }) {
      const { fieldPath, formData, onChange } = props;
      return (
        <>
          <button
            id='beta'
            type='button'
            onClick={() => onChange({ ...(formData as object), kind: 'beta' }, fieldPath)}
          >
            Beta
          </button>
          <MultiSchemaField {...props} />
        </>
      );
    }
    const schema: RJSFSchema = {
      type: 'object',
      discriminator: { propertyName: 'kind' },
      oneOf: [
        { title: 'A', properties: { kind: { type: 'string', default: 'alpha' }, x: { type: 'string' } } },
        { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
      ],
    };
    const { node } = createFormComponent({
      schema,
      fields: { OneOfField: WithBeta },
      initialFormData: { kind: 'alpha' },
    });

    await user.click(elementOf(node, '#beta'));

    expect(selectOf(node, 'root__oneof_select')).toHaveValue('1');
    expect(node.querySelector('#root_y')).toBeInTheDocument();
    expect(node.querySelector('#root_x')).toBeNull();
  });

  const innerList: RJSFSchema = {
    title: 'Company',
    type: 'object',
    properties: { vat: { type: 'string' } },
    discriminator: { propertyName: 'kind' },
    oneOf: [
      { title: 'B', properties: { kind: { type: 'string', const: 'beta' }, y: { type: 'string' } } },
      { title: 'C', properties: { kind: { type: 'string', const: 'gamma' }, z: { type: 'string' } } },
      { title: 'Other', properties: { kind: { type: 'string' }, note: { type: 'string' } } },
    ],
  };

  it('switches to the option a discriminator another list declares names again after a pick of another (#5982)', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { kind: { type: 'string' } },
      oneOf: [innerList, { title: 'Person', properties: { name: { type: 'string' } }, required: ['name'] }],
    };
    const { node } = createFormComponent({ schema, initialFormData: { kind: 'beta' } });
    await user.selectOptions(selectOf(node, 'root__oneof_select2'), 'Other');
    const kind = elementOf(node, '#root_kind');
    await user.clear(kind);
    await user.type(kind, 'custom');
    await user.clear(kind);

    await user.type(kind, 'beta');

    expect(selectOf(node, 'root__oneof_select2')).toHaveValue('0');
    expect(node.querySelector('#root_y')).toBeInTheDocument();
    expect(node.querySelector('#root_note')).toBeNull();
  });

  it('switches to the option a custom field elsewhere names by writing the discriminator after a pick of another (#5982)', async () => {
    function KindSetter({ onChange }: FieldProps) {
      const kindPath = toFieldPath('kind', toFieldPath('thing'));
      return (
        <>
          <button id='custom' type='button' onClick={() => onChange('custom', kindPath)}>
            Custom
          </button>
          <button id='beta' type='button' onClick={() => onChange('beta', kindPath)}>
            Beta
          </button>
        </>
      );
    }
    const schema: RJSFSchema = { type: 'object', properties: { setter: { type: 'string' }, thing: innerList } };
    const { node } = createFormComponent({
      schema,
      uiSchema: { setter: { 'ui:field': KindSetter } },
      initialFormData: { thing: { kind: 'beta' } },
    });
    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'Other');

    await user.click(elementOf(node, '#custom'));
    await user.click(elementOf(node, '#beta'));

    expect(selectOf(node, 'root_thing__oneof_select')).toHaveValue('0');
    expect(node.querySelector('#root_thing_y')).toBeInTheDocument();
    expect(node.querySelector('#root_thing_note')).toBeNull();
  });

  it('keeps the option a discriminator written elsewhere switched to through a later edit written elsewhere (#5982)', async () => {
    function Setter({ onChange }: FieldProps) {
      const write = (property: string, value: string) => onChange(value, toFieldPath(property, toFieldPath('thing')));
      return (
        <>
          <button id='custom' type='button' onClick={() => write('kind', 'custom')}>
            Custom
          </button>
          <button id='beta' type='button' onClick={() => write('kind', 'beta')}>
            Beta
          </button>
          <button id='vat' type='button' onClick={() => write('vat', 'v1')}>
            VAT
          </button>
        </>
      );
    }
    const schema: RJSFSchema = { type: 'object', properties: { setter: { type: 'string' }, thing: innerList } };
    const { node } = createFormComponent({
      schema,
      uiSchema: { setter: { 'ui:field': Setter } },
      initialFormData: { thing: { kind: 'beta' } },
    });
    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'Other');
    await user.click(elementOf(node, '#custom'));
    await user.click(elementOf(node, '#beta'));

    await user.click(elementOf(node, '#vat'));

    expect(selectOf(node, 'root_thing__oneof_select')).toHaveValue('0');
    expect(node.querySelector('#root_thing_y')).toBeInTheDocument();
  });

  // The custom field and `SchemaField` both record the switch, each at its own index of the option pinning the value
  it('keeps the option a discriminator written elsewhere switched to in a custom OneOfField listing the options in reverse (#5982)', async () => {
    function Reversed(props: FieldProps & { options: RJSFSchema[] }) {
      return <MultiSchemaField {...props} options={[...props.options].reverse()} />;
    }
    function Setter({ onChange }: FieldProps) {
      const write = (property: string, value: string) => onChange(value, toFieldPath(property, toFieldPath('thing')));
      return (
        <>
          <button id='custom' type='button' onClick={() => write('kind', 'custom')}>
            Custom
          </button>
          <button id='beta' type='button' onClick={() => write('kind', 'beta')}>
            Beta
          </button>
          <button id='vat' type='button' onClick={() => write('vat', 'v1')}>
            VAT
          </button>
        </>
      );
    }
    const schema: RJSFSchema = { type: 'object', properties: { setter: { type: 'string' }, thing: innerList } };
    const { node } = createFormComponent({
      schema,
      uiSchema: { setter: { 'ui:field': Setter } },
      fields: { OneOfField: Reversed },
      initialFormData: { thing: { kind: 'beta' } },
    });
    const select = () => selectOf(node, 'root_thing__oneof_select');
    await user.selectOptions(select(), 'Other');
    await user.click(elementOf(node, '#custom'));
    await user.click(elementOf(node, '#beta'));

    await user.click(elementOf(node, '#vat'));

    expect(select().selectedOptions[0]).toHaveTextContent('B');
    expect(node.querySelector('#root_thing_y')).toBeInTheDocument();
    expect(node.querySelector('#root_thing_note')).toBeNull();
  });

  it('keeps the option the middle option of a custom OneOfField listing the options in reverse switched to through a later edit written elsewhere (#5982)', async () => {
    function Reversed(props: FieldProps & { options: RJSFSchema[] }) {
      return <MultiSchemaField {...props} options={[...props.options].reverse()} />;
    }
    function Setter({ onChange }: FieldProps) {
      const write = (property: string, value: string) => onChange(value, toFieldPath(property, toFieldPath('thing')));
      return (
        <>
          {['custom', 'gamma', 'beta'].map((kind) => (
            <button key={kind} id={kind} type='button' onClick={() => write('kind', kind)}>
              {kind}
            </button>
          ))}
          <button id='vat' type='button' onClick={() => write('vat', 'v1')}>
            VAT
          </button>
        </>
      );
    }
    const schema: RJSFSchema = { type: 'object', properties: { setter: { type: 'string' }, thing: innerList } };
    const { node } = createFormComponent({
      schema,
      uiSchema: { setter: { 'ui:field': Setter } },
      fields: { OneOfField: Reversed },
      initialFormData: { thing: { kind: 'beta' } },
    });
    const select = () => selectOf(node, 'root_thing__oneof_select');
    await user.selectOptions(select(), 'C');
    await user.click(elementOf(node, '#custom'));
    await user.click(elementOf(node, '#gamma'));
    await user.click(elementOf(node, '#vat'));
    await user.type(elementOf(node, '#root_thing_vat'), 'q');
    await user.click(elementOf(node, '#beta'));

    await user.click(elementOf(node, '#vat'));

    expect(select().selectedOptions[0]).toHaveTextContent('B');
    expect(node.querySelector('#root_thing_y')).toBeInTheDocument();
    expect(node.querySelector('#root_thing_note')).toBeNull();
  });

  it('shares the option shown with SchemaField in a custom OneOfField relabelling every option (#5982)', async () => {
    function Relabelled(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () => props.options.map((option) => ({ ...option, title: `${option.title}!` })),
        [props.options],
      );
      const beside = useShownOptionBeside(props.fieldPath);
      return (
        <>
          <span id='beside'>{beside?.index}</span>
          <MultiSchemaField {...props} options={options} />
        </>
      );
    }
    const { node } = createFormComponent({
      schema: { type: 'object', properties: { thing: innerList } },
      fields: { OneOfField: Relabelled },
      initialFormData: { thing: { kind: 'beta' } },
    });

    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'Other!');

    expect(node.querySelector('#root_thing_note')).toBeInTheDocument();
    expect(node.querySelector('#beside')).toHaveTextContent('2');
  });

  it('switches to the option a retyped discriminator names after a pick a custom field made without naming it (#5982)', async () => {
    function PicksOther(props: FieldProps & { options: RJSFSchema[] }) {
      const { registry, fieldPath, formData } = props;
      const copies = useMemo(() => [...props.options], [props.options]);
      const { selectOption } = useOptionSelection(registry, fieldPath, copies, formData);
      return (
        <>
          <button id='other' type='button' onClick={() => selectOption(2)}>
            Other
          </button>
          <MultiSchemaField {...props} />
        </>
      );
    }
    const { node } = createFormComponent({
      schema: { type: 'object', properties: { thing: innerList } },
      fields: { OneOfField: PicksOther },
      initialFormData: { thing: { kind: 'beta' } },
    });
    await user.click(elementOf(node, '#other'));
    expect(node.querySelector('#root_thing_note')).toBeInTheDocument();
    const kind = () => elementOf(node, '#root_thing_kind');
    await user.clear(kind());
    await user.type(kind(), 'x');
    await user.clear(kind());

    await user.type(kind(), 'beta');

    expect(node.querySelector('#root_thing_y')).toBeInTheDocument();
    expect(node.querySelector('#root_thing_note')).toBeNull();
  });

  describe.each([
    ['the plain form', {}],
    ['liveOmit', { omitExtraData: true, liveOmit: 'onChange' as const }],
  ])('a custom OneOfField relabelling one option, on %s', (_where, props) => {
    it('drops the old option’s data at a pick of the relabelled one (#5982)', async () => {
      function Recommended(fieldProps: FieldProps & { options: RJSFSchema[] }) {
        const options = useMemo(
          () =>
            fieldProps.options.map((option, at) =>
              at === 1 ? { ...option, title: `${option.title} (recommended)` } : option,
            ),
          [fieldProps.options],
        );
        return <MultiSchemaField {...fieldProps} options={options} />;
      }
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            oneOf: [
              { title: 'A', properties: { x: { type: 'string' } }, required: ['x'] },
              { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
            ],
          },
        },
      };
      const { node, onChange } = createFormComponent({
        ...props,
        schema,
        fields: { OneOfField: Recommended },
        initialFormData: { thing: { x: 'q' } },
      });
      await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'B (recommended)');

      await user.type(elementOf(node, '#root_thing_y'), 'abc');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { y: 'abc' } });
    });
  });

  describe.each<[string, (options: RJSFSchema[]) => RJSFSchema[], string]>([
    [
      'sorting the options',
      (options) => [...options].sort((a, b) => String(a.title).localeCompare(String(b.title))),
      '#root_thing_x',
    ],
    [
      'putting an option of its own first',
      (options) => [{ title: 'X', properties: { e: { type: 'string' } } }, ...options],
      '#root_thing_e',
    ],
    [
      'offering an option of its own in place of one it hides',
      (options) => [{ title: 'X', properties: { e: { type: 'string' } } }, options[1]],
      '#root_thing_e',
    ],
  ])('a custom OneOfField %s', (_how, reorder, input) => {
    it.each([
      ['while the user types on an empty form (#5982)', {}],
      ['under liveOmit as the user types (#6001)', { omitExtraData: true, liveOmit: 'onChange' as const }],
    ])('keeps the option shown %s', async (_when, formProps) => {
      function Reordered(props: FieldProps & { options: RJSFSchema[] }) {
        const options = useMemo(() => reorder(props.options), [props.options]);
        return <MultiSchemaField {...props} options={options} />;
      }
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            oneOf: [
              { title: 'B', properties: { y: { type: 'string' } } },
              { title: 'A', properties: { x: { type: 'string' } } },
            ],
          },
        },
      };
      const { node, onChange } = createFormComponent({
        schema,
        fields: { OneOfField: Reordered },
        initialFormData: { thing: {} },
        ...formProps,
      });
      const key = input.slice('#root_thing_'.length);

      await user.type(elementOf(node, input), 'abc');

      expect(node.querySelector(input)).toHaveValue('abc');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { [key]: 'abc' } });
    });
  });

  it('keeps what the user types under liveOmit into an option a custom OneOfField offers beyond the list, picked from its select (#6001)', async () => {
    const extra: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } } };
    function Extended(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(() => [...props.options, extra], [props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Extended },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });
    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'X');

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(elementOf(node, '#root_thing_e')).toHaveValue('abc');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'abc' } });
  });

  it('keeps under liveOmit what the edit brings in from a dependency of a listed option a custom OneOfField relabels', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            {
              title: 'A',
              properties: { trigger: { type: 'string' } },
              dependencies: { trigger: { properties: { dep: { type: 'string', default: 'd' } } } },
            },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    function Relabelled(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () => props.options.map((option) => ({ ...option, title: `${option.title}!` })),
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Relabelled },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_trigger'), 'k');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { trigger: 'k', dep: 'd' } });
  });

  it.each([
    ['', {}],
    [' with a discriminator naming it', { discriminator: { propertyName: 'kind' } }],
  ])(
    'keeps a property a custom OneOfField leaves out of its copies of the listed options under omitExtraData%s',
    async (_with, discriminator) => {
      const option = (title: string, kind: string, key: string): RJSFSchema => ({
        title,
        properties: { kind: { const: kind }, [key]: { type: 'string' } },
        required: ['kind'],
      });
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          thing: { type: 'object', ...discriminator, oneOf: [option('A', 'a', 'x'), option('B', 'b', 'y')] },
        },
      };
      function WithoutKind(props: FieldProps & { options: RJSFSchema[] }) {
        const options = useMemo(
          () =>
            props.options.map((listed) => {
              const { kind: _kind, ...properties } = listed.properties ?? {};
              return { ...listed, properties };
            }),
          [props.options],
        );
        return <MultiSchemaField {...props} options={options} />;
      }
      const { node, onError, onSubmit } = createFormComponent({
        schema,
        fields: { OneOfField: WithoutKind },
        initialFormData: { thing: { kind: 'a' } },
        omitExtraData: true,
      });

      await user.type(elementOf(node, '#root_thing_x'), 'q');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expectToHaveBeenCalledWithFormData(onSubmit, { thing: { kind: 'a', x: 'q' } }, true);
    },
  );

  it.each<[string, RJSFSchema]>([
    ['by a $ref', { $ref: '#/definitions/X' }],
    ['in an allOf', { title: 'X', allOf: [{ properties: { e: { type: 'string' } } }] }],
    ['in an if/then', { title: 'X', if: true, then: { properties: { e: { type: 'string' } } } }],
    [
      'in a nested oneOf',
      {
        title: 'X',
        oneOf: [
          { title: 'X1', properties: { e: { type: 'string' } } },
          { title: 'X2', properties: { f: { type: 'string' } } },
        ],
      },
    ],
  ])(
    'keeps under liveOmit what the user types into an option of its own a custom OneOfField declares %s in place of one it hides (#6001)',
    async (_how, own) => {
      function InPlace(props: FieldProps & { options: RJSFSchema[] }) {
        // Only `thing`'s list: the nested `oneOf` row's own list is passed through
        const options = useMemo(
          () => (props.options[0]?.title === 'A' ? [own, props.options[1]] : props.options),
          [props.options],
        );
        return <MultiSchemaField {...props} options={options} />;
      }
      const schema: RJSFSchema = {
        type: 'object',
        definitions: { X: { title: 'X', properties: { e: { type: 'string' } } } },
        properties: {
          thing: {
            type: 'object',
            oneOf: [
              { title: 'A', properties: { x: { type: 'string' } } },
              { title: 'B', properties: { y: { type: 'string' } } },
            ],
          },
        },
      };
      const { node, onChange } = createFormComponent({
        schema,
        fields: { OneOfField: InPlace },
        initialFormData: { thing: {} },
        omitExtraData: true,
        liveOmit: 'onChange',
      });

      await user.type(elementOf(node, '#root_thing_e'), 'abc');

      expect(elementOf(node, '#root_thing_e')).toHaveValue('abc');
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'abc' } });
    },
  );

  it.each<[string, RJSFSchema]>([
    ['an items', { items: { type: 'string' } }],
    ['an unevaluatedItems', { unevaluatedItems: { type: 'string' } }],
  ])(
    'keeps under liveOmit the items a custom OneOfField copy opens past a listed prefixItems tuple with %s (#6001)',
    async (_with, rest) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            oneOf: [
              { title: 'A', properties: { tags: { type: 'array', prefixItems: [{ type: 'string' }] } } },
              { title: 'B', properties: { y: { type: 'string' } } },
            ],
          },
        },
      };
      function Opened(props: FieldProps & { options: RJSFSchema[] }) {
        const options = useMemo(
          () =>
            props.options.map((option) =>
              option.title === 'A'
                ? { ...option, title: 'A!', properties: { tags: { ...(option.properties?.tags as object), ...rest } } }
                : option,
            ),
          [props.options],
        );
        return <MultiSchemaField {...props} options={options} />;
      }
      const { node, onChange } = createFormComponent(
        {
          schema,
          fields: { OneOfField: Opened },
          initialFormData: { thing: { tags: ['a', 'b'] } },
          omitExtraData: true,
          liveOmit: 'onChange',
        },
        customizeValidator({ AjvClass: Ajv2020 }),
      );

      await user.type(elementOf(node, '#root_thing_tags_1'), 'c');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { tags: ['a', 'bc'] } });
    },
  );

  it('keeps under liveOmit an option of its own a custom OneOfField shows in place of one it hides once the data scores higher on the hidden one (#6001)', async () => {
    const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } } };
    function InPlace(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(() => [own, props.options[1]], [props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          properties: { name: { type: 'string' }, age: { type: 'string' } },
          oneOf: [
            { title: 'A', properties: { name: { type: 'string' }, age: { type: 'string' }, x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: InPlace },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_e'), 'abc');
    // A names both, so each edit releases the selection to be matched again
    await user.type(elementOf(node, '#root_thing_name'), 'n');
    await user.type(elementOf(node, '#root_thing_age'), 'a');

    expect(elementOf(node, '#root_thing_e')).toHaveValue('abc');
    expect(node.querySelector('#root_thing_x')).toBeNull();
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { name: 'n', age: 'a', e: 'abc' } });
  });

  it('keeps under liveOmit an option of its own a custom OneOfField shows past the options it reorders, once the data scores higher on one it hides (#6001)', async () => {
    const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } } };
    function Reordered(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(() => [props.options[1], own], [props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          properties: { name: { type: 'string' }, age: { type: 'string' } },
          oneOf: [
            { title: 'A', properties: { name: { type: 'string' }, age: { type: 'string' }, x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Reordered },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.selectOptions(elementOf(node, 'select'), 'X');
    await user.type(elementOf(node, '#root_thing_e'), 'abc');
    // A names both, so each edit releases the selection to be matched again
    await user.type(elementOf(node, '#root_thing_name'), 'n');
    await user.type(elementOf(node, '#root_thing_age'), 'a');

    expect(elementOf(node, '#root_thing_e')).toHaveValue('abc');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { name: 'n', age: 'a', e: 'abc' } });
  });

  it('omits by the listed option a custom AnyOfField shows, not the one its own option hides, once data from outside scores lower on its own (#6001)', async () => {
    const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } } };
    function InPlace(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(() => [own, props.options[1]], [props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          properties: { name: { type: 'string' }, age: { type: 'string' } },
          anyOf: [
            { title: 'A', properties: { name: { type: 'string' }, age: { type: 'string' }, x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const props = { schema, fields: { AnyOfField: InPlace }, omitExtraData: true };
    const { node, onSubmit, rerender } = createFormComponent({ ...props, formData: { thing: {} } });

    await user.type(elementOf(node, '#root_thing_e'), 'abc');
    rerender({ ...props, formData: { thing: { name: 'n', age: 'a', y: 'q' } } });
    expect(elementOf(node, '#root_thing_y')).toHaveValue('q');
    await submitForm(node, user);

    expectToHaveBeenCalledWithFormData(onSubmit, { thing: { name: 'n', age: 'a', y: 'q' } }, true);
  });

  it("keeps under liveOmit what a dependency brings in for a copy of a listed option a custom OneOfField passes with its properties' $refs resolved", async () => {
    const addr: RJSFSchema = { type: 'object', properties: { street: { type: 'string' } } };
    const schema: RJSFSchema = {
      type: 'object',
      definitions: { Addr: addr },
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            {
              title: 'A',
              properties: { trigger: { type: 'string' }, addr: { $ref: '#/definitions/Addr' } },
              dependencies: { trigger: { properties: { dep: { type: 'string', default: 'd' } } } },
            },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    function Dereferenced(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () =>
          props.options.map((option) => ({
            ...option,
            properties: Object.fromEntries(
              Object.entries(option.properties ?? {}).map(([key, value]) => [
                key,
                isPlainObject(value) && value.$ref ? addr : value,
              ]),
            ),
          })),
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Dereferenced },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_trigger'), 'k');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { trigger: 'k', dep: 'd' } });
  });

  it("keeps under liveOmit what a dependency brings in for a copy of a listed option a custom OneOfField passes with a nested anyOf's $refs resolved", async () => {
    const addr: RJSFSchema = { type: 'object', properties: { street: { type: 'string' } } };
    const schema: RJSFSchema = {
      type: 'object',
      definitions: { Addr: addr },
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            {
              title: 'A',
              properties: {
                trigger: { type: 'string' },
                addr: { anyOf: [{ $ref: '#/definitions/Addr' }, { type: 'null' }] },
              },
              dependencies: { trigger: { properties: { dep: { type: 'string', default: 'd' } } } },
            },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    function Dereferenced(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () =>
          props.options.map((option): RJSFSchema =>
            option.title === 'A'
              ? { ...option, properties: { ...option.properties, addr: { anyOf: [addr, { type: 'null' }] } } }
              : option,
          ),
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Dereferenced },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_trigger'), 'k');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { trigger: 'k', dep: 'd' } });
  });

  it('reads a relabelled copy of a listed option with a recursive $ref as that option under liveOmit', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: {
        node: { type: 'object', properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } } },
      },
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            {
              title: 'A',
              properties: { trigger: { type: 'string' }, node: { $ref: '#/definitions/node' } },
              dependencies: { trigger: { properties: { dep: { type: 'string', default: 'd' } } } },
            },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    function Relabelled(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () => props.options.map((option) => ({ ...option, title: `${option.title}!` })),
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Relabelled },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_trigger'), 'k');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { trigger: 'k', dep: 'd' } });
  });

  it('reads a copy of a listed option a custom OneOfField passes with a recursive $ref dereferenced into a circular object as that option under liveOmit', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: {
        node: {
          type: 'object',
          properties: { name: { type: 'string' }, children: { type: 'array', items: { $ref: '#/definitions/node' } } },
        },
      },
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            {
              title: 'A',
              properties: { trigger: { type: 'string' }, node: { $ref: '#/definitions/node' } },
              dependencies: { trigger: { properties: { dep: { type: 'string', default: 'd' } } } },
            },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    // As a dereferencer leaves a recursive `$ref`: the node's items are the node itself
    const circular: RJSFSchema = { type: 'object', properties: { name: { type: 'string' } } };
    circular.properties!.children = { type: 'array', items: circular };
    function Dereferenced(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () =>
          props.options.map((option) =>
            option.title === 'A' ? { ...option, properties: { ...option.properties, node: circular } } : option,
          ),
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Dereferenced },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_trigger'), 'k');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { trigger: 'k', dep: 'd' } });
  });

  it('reads a copy of a listed option that points a recursive $ref at a recursive definition of its own as that option under liveOmit', async () => {
    const recursive = (ref: string): RJSFSchema => ({
      type: 'object',
      properties: { name: { type: 'string' }, child: { $ref: ref } },
    });
    const schema: RJSFSchema = {
      type: 'object',
      definitions: { node: recursive('#/definitions/node'), other: recursive('#/definitions/other') },
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            {
              title: 'A',
              properties: { trigger: { type: 'string' }, node: { $ref: '#/definitions/node' } },
              dependencies: { trigger: { properties: { dep: { type: 'string', default: 'd' } } } },
            },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    function Repointed(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () =>
          props.options.map((option) =>
            option.title === 'A'
              ? { ...option, properties: { ...option.properties, node: { $ref: '#/definitions/other' } } }
              : option,
          ),
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Repointed },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_trigger'), 'k');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { trigger: 'k', dep: 'd' } });
  });

  it('keeps under liveOmit the extra keys a custom OneOfField opens its copy of a listed option to', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    function Opened(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        (): RJSFSchema[] => [{ ...props.options[0], additionalProperties: { type: 'string' } }, props.options[1]],
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Opened },
      initialFormData: { thing: { extra: 'v' } },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_x'), 'q');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { extra: 'v', x: 'q' } });
  });

  it('keeps under liveOmit a nested property a custom OneOfField adds to its copy of a listed option', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { x: { type: 'object', properties: { a: { type: 'string' } } } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const copy: RJSFSchema = {
      title: 'A+',
      properties: { x: { type: 'object', properties: { b: { type: 'string' } } } },
    };
    function Extended(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(() => [copy, props.options[1]], [props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Extended },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_x_b'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { x: { b: 'abc' } } });
  });

  it('stops applying the option a custom OneOfField offered once it shows the listed option at its place again', async () => {
    const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } } };
    function Swapping(props: FieldProps & { options: RJSFSchema[] }) {
      const offersOwn = (props.registry.formContext as { own?: boolean }).own;
      const options = useMemo(() => (offersOwn ? [own, props.options[1]] : props.options), [offersOwn, props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const props = {
      schema,
      fields: { OneOfField: Swapping },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange' as const,
    };
    const { node, onChange, rerender } = createFormComponent({ ...props, formContext: { own: true } });
    await user.type(elementOf(node, '#root_thing_e'), 'ab');

    rerender({ ...props, formContext: { own: false } });
    await user.type(elementOf(node, '#root_thing_x'), 'cd');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { x: 'cd' } });
  });

  it('stops applying the option a custom OneOfField offered beyond the list once it passes the list through', async () => {
    const own: RJSFSchema = { title: 'X', properties: { e: { type: 'string' } } };
    function Swapping(props: FieldProps & { options: RJSFSchema[] }) {
      const offersOwn = (props.registry.formContext as { own?: boolean }).own;
      const options = useMemo(() => (offersOwn ? [...props.options, own] : props.options), [offersOwn, props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const props = {
      schema,
      fields: { OneOfField: Swapping },
      initialFormData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange' as const,
    };
    const { node, onChange, rerender } = createFormComponent({ ...props, formContext: { own: true } });
    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'X');
    await user.type(elementOf(node, '#root_thing_e'), 'ab');

    rerender({ ...props, formContext: { own: false } });
    await user.type(elementOf(node, '#root_thing_x'), 'cd');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { x: 'cd' } });
  });

  it("keeps under liveOmit a key a custom OneOfField adds to the items of its copy of a listed option's array", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            {
              title: 'A',
              properties: { list: { type: 'array', items: { type: 'object', properties: { a: { type: 'string' } } } } },
            },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const copy: RJSFSchema = {
      title: 'A+',
      properties: { list: { type: 'array', items: { type: 'object', properties: { b: { type: 'string' } } } } },
    };
    function Extended(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(() => [copy, props.options[1]], [props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Extended },
      initialFormData: { thing: { list: [{}] } },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_list_0_b'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { list: [{ b: 'abc' }] } });
  });

  it.each([
    ['no options', undefined],
    ['an empty list', []],
  ])('keeps the option shown while the user types beside a custom field reading %s (#5982)', async (_what, own) => {
    function Reading(props: FieldProps & { options: RJSFSchema[] }) {
      useOptionSelection(props.registry, props.fieldPath, own, props.formData);
      return <MultiSchemaField {...props} />;
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { x: { type: 'string' } } },
            { title: 'B', properties: { y: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField: Reading },
      initialFormData: { thing: { y: '' } },
    });

    await user.type(elementOf(node, '#root_thing_y'), 'abc');

    expect(node.querySelector('#root_thing_y')).toHaveValue('abc');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { y: 'abc' } });
  });

  it('keeps the option shown while the user types in a custom OneOfField hiding an option (#5982)', async () => {
    function Hiding(props: FieldProps & { options: RJSFSchema[] }) {
      return <MultiSchemaField {...props} options={props.options.slice(1)} />;
    }
    const { node, onChange } = createFormComponent({
      schema: { type: 'object', properties: { thing: innerList } },
      fields: { OneOfField: Hiding },
      initialFormData: { thing: { kind: 'gamma' } },
    });

    await user.type(elementOf(node, '#root_thing_z'), 'abc');

    expect(selectOf(node, 'root_thing__oneof_select').selectedOptions[0]).toHaveTextContent('C');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { kind: 'gamma', z: 'abc' } });
  });

  it('keeps the option a custom OneOfField switched to from an option it offers beyond the list once the discriminator is cleared (#5982)', async () => {
    const extra: RJSFSchema = { title: 'Extra', properties: { kind: { type: 'string' }, e: { type: 'string' } } };
    function Extended(props: FieldProps & { options: RJSFSchema[] }) {
      return <MultiSchemaField {...props} options={[...props.options, extra]} />;
    }
    function Setter({ onChange }: FieldProps) {
      const write = (value: string | undefined) => onChange(value, toFieldPath('kind', toFieldPath('thing')));
      return (
        <>
          <button id='gamma' type='button' onClick={() => write('gamma')}>
            gamma
          </button>
          <button id='clear' type='button' onClick={() => write(undefined)}>
            clear
          </button>
        </>
      );
    }
    const { node } = createFormComponent({
      schema: { type: 'object', properties: { setter: { type: 'string' }, thing: innerList } },
      uiSchema: { setter: { 'ui:field': Setter } },
      fields: { OneOfField: Extended },
      initialFormData: { thing: { kind: 'beta' } },
    });
    const select = () => selectOf(node, 'root_thing__oneof_select');
    await user.selectOptions(select(), 'Extra');
    await user.click(elementOf(node, '#gamma'));
    expect(select().selectedOptions[0]).toHaveTextContent('C');

    await user.click(elementOf(node, '#clear'));

    expect(select().selectedOptions[0]).toHaveTextContent('C');
  });

  it('keeps the option the user typed into after leaving an option a custom OneOfField offers beyond the list, once the discriminator is cleared (#5982)', async () => {
    const extra: RJSFSchema = {
      title: 'X',
      properties: { kind: { type: 'string', const: 'ex' }, e: { type: 'string' } },
    };
    function Extended(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(() => [...props.options, extra], [props.options]);
      return <MultiSchemaField {...props} options={options} />;
    }
    const { node } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            discriminator: { propertyName: 'kind' },
            oneOf: [
              { title: 'A', properties: { kind: { type: 'string', const: 'alpha' }, x: { type: 'string' } } },
              { title: 'Other', properties: { kind: { type: 'string' }, note: { type: 'string' } } },
            ],
          },
        },
      },
      fields: { OneOfField: Extended },
      initialFormData: { thing: { kind: 'ex' } },
    });
    const kind = () => elementOf(node, '#root_thing_kind');
    await user.type(elementOf(node, '#root_thing_e'), 'q');
    await user.clear(kind());
    await user.type(kind(), 'zed');
    await user.type(elementOf(node, '#root_thing_note'), 'abc');

    await user.clear(kind());

    expect(selectOf(node, 'root_thing__oneof_select').selectedOptions[0]).toHaveTextContent('Other');
    expect(elementOf(node, '#root_thing_note')).toHaveValue('abc');
  });

  it('shows no option once a custom field passing options of its own clears its selection (#5982)', async () => {
    function Clearing({ registry, fieldPath, formData, options }: FieldProps & { options: RJSFSchema[] }) {
      const { selectedOption, selectOption } = useOptionSelection(registry, fieldPath, [...options], formData);
      return (
        <>
          <output id='shown'>{selectedOption}</output>
          <button id='pick' type='button' onClick={() => selectOption(0)}>
            Pick
          </button>
          <button id='clear' type='button' onClick={() => selectOption(-1)}>
            Clear
          </button>
        </>
      );
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { a: { type: 'string' } } },
            { title: 'B', properties: { b: { type: 'string' } } },
          ],
        },
      },
    };
    const { node } = createFormComponent({ schema, fields: { OneOfField: Clearing }, initialFormData: { thing: {} } });
    await user.click(elementOf(node, '#pick'));

    await user.click(elementOf(node, '#clear'));

    expect(elementOf(node, '#shown')).toHaveTextContent('-1');
  });

  describe.each([
    ['the plain form', {}],
    ['liveOmit', { omitExtraData: true, liveOmit: 'onChange' as const }],
  ])('two edits written elsewhere in one handler, on %s', (_where, props) => {
    it('switches to the option the first names (#5982)', async () => {
      function Filler({ onChange }: FieldProps) {
        const write = (property: string, value: string) => onChange(value, toFieldPath(property, toFieldPath('thing')));
        return (
          <button
            id='fill'
            type='button'
            onClick={() => {
              write('kind', 'beta');
              write('y', 'yy');
            }}
          >
            Fill
          </button>
        );
      }
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          go: { type: 'string' },
          thing: {
            type: 'object',
            discriminator: { propertyName: 'kind' },
            oneOf: [
              { title: 'B', properties: { kind: { type: 'string', default: 'beta' }, y: { type: 'string' } } },
              { title: 'C', properties: { kind: { type: 'string', default: 'gamma' }, z: { type: 'string' } } },
            ],
          },
        },
      };
      const { node, onChange } = createFormComponent({
        ...props,
        schema,
        uiSchema: { go: { 'ui:field': Filler } },
        initialFormData: { thing: { kind: 'gamma' } },
      });
      await user.type(elementOf(node, '#root_thing_z'), 'w');

      await user.click(elementOf(node, '#fill'));

      expect(selectOf(node, 'root_thing__oneof_select').selectedOptions[0]).toHaveTextContent('B');
      expect(node.querySelector('#root_thing_y')).toHaveValue('yy');
      expect(onChange.mock.lastCall?.[0].formData.thing.y).toBe('yy');
    });
  });

  it('keeps the option a value two options share was matched to through a later edit written elsewhere (#5982)', async () => {
    function VatSetter({ onChange }: FieldProps) {
      return (
        <button id='vat' type='button' onClick={() => onChange('v1', toFieldPath('vat', toFieldPath('thing')))}>
          VAT
        </button>
      );
    }
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        setter: { type: 'string' },
        thing: {
          type: 'object',
          properties: { vat: { type: 'string' } },
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'Other', properties: { kind: { type: 'string' }, note: { type: 'string' } } },
            { title: 'B', properties: { kind: { type: 'string', enum: ['beta', 'shared'] }, y: { type: 'string' } } },
            { title: 'C', properties: { kind: { type: 'string', enum: ['gamma', 'shared'] }, z: { type: 'string' } } },
          ],
        },
      },
    };
    const { node } = createFormComponent({
      schema,
      uiSchema: { setter: { 'ui:field': VatSetter } },
      initialFormData: { thing: { kind: 'custom' } },
    });
    const select = () => selectOf(node, 'root_thing__oneof_select');
    await user.type(elementOf(node, '#root_thing_note'), 'n');
    const kind = elementOf(node, '#root_thing_kind');
    await user.clear(kind);
    await user.type(kind, 'shared');
    expect(select().selectedOptions[0]).toHaveTextContent('B');

    await user.click(elementOf(node, '#vat'));

    expect(select().selectedOptions[0]).toHaveTextContent('B');
    expect(node.querySelector('#root_thing_y')).toBeInTheDocument();
  });

  const takesExtraKeys: RJSFSchema[] = [
    { additionalProperties: false },
    { properties: { q: { default: 'b' } }, additionalProperties: true },
  ];
  const besideX = (properties: RJSFSchema['properties']): RJSFSchema => ({
    type: 'object',
    properties: { x: { type: 'string' }, ...properties },
  });
  describe.each<[string, RJSFSchema, object | undefined, object]>([
    [
      'adding the default of the option it shows',
      besideX({ p: { oneOf: takesExtraKeys } }),
      { p: { t: 2 } },
      { p: { q: 'b', t: 2 } },
    ],
    [
      'leaving out the default of an option it does not show',
      besideX({
        q: { anyOf: [{ required: ['p'], additionalProperties: {} }, { properties: { p: { type: 'null' } } }] },
      }),
      { q: { m: 'b' } },
      { q: { m: 'b' } },
    ],
    [
      'for the default it holds',
      besideX({ p: { default: { t: 2 }, oneOf: takesExtraKeys } }),
      undefined,
      { p: { q: 'b', t: 2 } },
    ],
  ])(
    'a field whose options declare no type fills its first render from the option it shows, %s (#5832)',
    (_, schema, initialFormData, filled) => {
      it('and gives the same data after a reset', () => {
        const ref = createFormRef();
        createFormComponent({ ref, schema, initialFormData });
        expect(handleOf(ref).getFormData()).toEqual(filled);

        act(() => handleOf(ref).reset());

        expect(handleOf(ref).getFormData()).toEqual(filled);
      });

      it('and after an edit to another field', async () => {
        const ref = createFormRef();
        const { node } = createFormComponent({ ref, schema, initialFormData });

        await user.type(elementOf(node, '#root_x'), 'a');

        expect(handleOf(ref).getFormData()).toEqual({ x: 'a', ...filled });
      });
    },
  );

  /** Renders a form from `props` and checks the option the select `selectId` shows and the form's data on the first
   * render, after typing `x` into the input `editId` and after a reset
   */
  async function expectShownOnEveryPass(
    props: Parameters<typeof createFormComponent>[0],
    selectId: string,
    editId: string,
    shown: string,
    filled: object,
    edited: object,
  ) {
    const ref = createFormRef();
    const { node } = createFormComponent({ ref, ...props });
    const expectPass = (data: object) => {
      expect(getSelectedOptionValue(selectOf(node, selectId))).toBe(shown);
      expect(handleOf(ref).getFormData()).toEqual(data);
    };

    expectPass(filled);

    await user.type(elementOf(node, `#${editId}`), 'x');

    expectPass(edited);

    act(() => handleOf(ref).reset());

    expectPass(filled);
  }

  // The root renders its own field beside the option, so the data's extra key is the root's, not an option's
  it.each(['forbid', 'allow'] as const)(
    'fills a typed-object root from the option it shows on every pass, extra keys %s (#5886)',
    async (additionalPropertiesWhenAbsent) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' } },
        oneOf: [
          {
            title: 'B',
            const: { b: 1 },
            properties: { b: { type: 'number' } },
            additionalProperties: { type: 'null' },
          },
          { title: 'C', properties: { c: { type: 'string' } } },
        ],
      };
      await expectShownOnEveryPass(
        { schema, initialFormData: { e: 5 }, additionalPropertiesWhenAbsent },
        'root__oneof_select',
        'root_a',
        'B',
        { b: 1, e: 5 },
        { a: 'x', b: 1, e: 5 },
      );
    },
  );

  const optionA: RJSFSchema = { title: 'A', type: 'object', properties: { a: { type: 'number' } } };

  // The `allOf`'s list merges into each option, so the field offers each option merged with each of the `allOf`'s, and
  // each B it offers keeps its `additionalProperties: true`. A pair that can't merge, as an object with a string, is left
  // out
  const allOfOptions: [string, RJSFSchema[]][] = [
    ['one', [{ title: 'C', properties: { c: { type: 'string' } } }]],
    [
      'two',
      [
        { title: 'C', properties: { c: { type: 'string' } } },
        { title: 'D', properties: { d: { type: 'string' } } },
      ],
    ],
    ['one and one no option merges with', [{ title: 'C', properties: { c: { type: 'string' } } }, { type: 'string' }]],
  ];
  it.each(
    allOfOptions.flatMap(([name, list]) => (['forbid', 'allow'] as const).map((absent) => ({ name, list, absent }))),
  )(
    'fills a typed object whose options an allOf holding $name of its own rebuilds from the option it shows on every pass, extra keys $absent (#5886)',
    async ({ list, absent }) => {
      const schema = besideX({
        p: {
          type: 'object',
          oneOf: [
            optionA,
            {
              title: 'B',
              type: 'object',
              properties: { b: { type: 'number', default: 5 } },
              additionalProperties: true,
            },
          ],
          allOf: [{ oneOf: list }],
        },
      });
      await expectShownOnEveryPass(
        { schema, initialFormData: { p: { t: 2 } }, additionalPropertiesWhenAbsent: absent },
        'root_p__oneof_select',
        'root_x',
        'B, C',
        { p: { b: 5, t: 2 } },
        { x: 'x', p: { b: 5, t: 2 } },
      );
    },
  );

  // The data's keys are split across the two lists: no written option of the field's holds both, so only B×C, the
  // option the field shows, matches both
  const optionC: RJSFSchema = { title: 'C', properties: { c: { type: 'string' } } };
  const splitKeysB: RJSFSchema = {
    title: 'B',
    properties: { b: { type: 'number', default: 5 }, bb: { type: 'string' } },
  };
  it.each(
    [
      {
        name: 'distinct options',
        oneOf: [{ title: 'A', properties: { a: { type: 'string' }, c: { type: 'string' } } }, splitKeysB],
        allOf: [optionC, { title: 'D', properties: { d: { type: 'string' } } }],
      },
      // A pair merged to `false` records nothing it was built from, and is never the option shown
      {
        name: "a false option ending the allOf's list",
        oneOf: [{ title: 'A', properties: { a: { type: 'string' }, c: { type: 'string' } } }, splitKeysB],
        allOf: [optionC, false],
      },
      {
        name: "a false option opening the allOf's list",
        oneOf: [{ title: 'A', properties: { a: { type: 'string' }, c: { type: 'string' } } }, splitKeysB],
        allOf: [false, optionC],
      },
    ].flatMap((lists) => (['forbid', 'allow'] as const).map((absent) => ({ ...lists, absent }))),
  )(
    'fills a typed object whose rebuilt options split the data keys, $name, from the option it shows on every pass, extra keys $absent (#5886)',
    async ({ oneOf, allOf, absent }) => {
      const schema = besideX({
        p: { type: 'object', oneOf: oneOf as RJSFSchema[], allOf: [{ oneOf: allOf as RJSFSchema[] }] },
      });
      await expectShownOnEveryPass(
        { schema, initialFormData: { p: { bb: 'y', c: 'z' } }, additionalPropertiesWhenAbsent: absent },
        'root_p__oneof_select',
        'root_x',
        'B, C',
        { p: { b: 5, bb: 'y', c: 'z' } },
        { x: 'x', p: { b: 5, bb: 'y', c: 'z' } },
      );
    },
  );

  // The data meets the `then`'s list and the field's own alike, so the field offers each option of its own merged
  // with each of the `then`'s, as it does for an `allOf` entry holding the second list
  it.each(['forbid', 'allow'] as const)(
    'fills a typed object from the option it shows on every pass where a then holds a list beside its own, extra keys %s (#5930)',
    async (additionalPropertiesWhenAbsent) => {
      const schema = besideX({
        p: {
          type: 'object',
          oneOf: [{ title: 'A', properties: { a: { type: 'string' }, c: { type: 'string' } } }, splitKeysB],
          if: true,
          then: { oneOf: [optionC, { title: 'D', properties: { d: { type: 'string' } } }] },
        },
      });
      await expectShownOnEveryPass(
        { schema, initialFormData: { p: { bb: 'y', c: 'z' } }, additionalPropertiesWhenAbsent },
        'root_p__oneof_select',
        'root_x',
        // An option a merge built is named by each option it was built from
        'B, C',
        { p: { b: 5, bb: 'y', c: 'z' } },
        { x: 'x', p: { b: 5, bb: 'y', c: 'z' } },
      );
    },
  );

  // An entry of `uiSchema.oneOf` describes the option as written, so each option a merge rebuilds reads the entry of
  // the option of the field's own list it was built from
  describe.each<[string, RJSFSchema]>([
    ['an allOf entry', { allOf: [{ oneOf: [optionC, { title: 'D', properties: { d: { type: 'string' } } }] }] }],
    ['a then', { if: true, then: { oneOf: [optionC, { title: 'D', properties: { d: { type: 'string' } } }] } }],
  ])(
    "reads the uiSchema entry of the written option each option %s's list rebuilds with the field's own was built from (#5930)",
    (_, rest) => {
      const schema = besideX({
        p: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { a: { type: 'string' }, c: { type: 'string' } } },
            { title: 'B', properties: { bb: { type: 'string' }, bz: { type: 'string' } } },
          ],
          ...rest,
        },
      });
      const uiSchema = {
        p: {
          oneOf: [
            { 'ui:title': 'UI-A' },
            { 'ui:title': 'UI-B', bb: { 'ui:title': 'BB-B' }, bz: { 'ui:initialValue': 'init' } },
          ],
        },
      };

      it('labels each option and renders the one shown with it', () => {
        const { node } = createFormComponent({ schema, uiSchema, initialFormData: { p: { bb: 'y', c: 'z' } } });
        const select = selectOf(node, 'root_p__oneof_select');
        expect([...select.options].map(({ text }) => text)).toEqual(['UI-A, C', 'UI-A, D', 'UI-B, C', 'UI-B, D']);
        expect(getSelectedOptionValue(select)).toBe('UI-B, C');
        expect(elementOf(node, 'label[for="root_p_bb"]')).toHaveTextContent('BB-B');
      });

      it('fills the option switched to with it', async () => {
        const ref = createFormRef();
        const { node } = createFormComponent({ ref, schema, uiSchema, initialFormData: { p: { a: 'q', c: 'z' } } });
        await user.selectOptions(selectOf(node, 'root_p__oneof_select'), '3');
        expect(handleOf(ref).getFormData()).toMatchObject({ p: { bz: 'init' } });
      });
    },
  );

  // Each pair keeps both options' `required`, so pairs built from A and from B stay apart and B can be picked
  it("offers and switches to each pair of a then's list with the field's own whose options differ only by required (#5930)", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' }, d: { type: 'string' } },
      oneOf: [
        { title: 'A', required: ['a'] },
        { title: 'B', required: ['b'] },
      ],
      if: true,
      then: {
        oneOf: [
          { title: 'C', required: ['c'] },
          { title: 'D', required: ['d'] },
        ],
      },
    };
    const { node } = createFormComponent({ schema });
    const select = selectOf(node, 'root__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
    await user.selectOptions(select, '2');
    expect(getSelectedOptionValue(select)).toBe('B, C');
  });

  // `MultiSchemaField` labels a lone option written as a `$ref` by its definition's title, and so a merged one too
  it("labels each pair of a then's list with the field's own options written as $refs by their definitions' titles (#5930)", () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: {
        A: { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
        B: { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
      },
      properties: {
        p: {
          oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }],
          if: true,
          then: {
            oneOf: [
              { title: 'C', properties: { c: { type: 'string' } } },
              { title: 'D', properties: { d: { type: 'string' } } },
            ],
          },
        },
      },
    };
    const { node } = createFormComponent({ schema });
    const select = selectOf(node, 'root_p__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
  });

  it("labels each pair an allOf list merges with the field's own $ref options by their ui:definitions titles (#5930)", () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: {
        A: { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
        B: { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
      },
      properties: {
        p: {
          oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }],
          allOf: [
            {
              oneOf: [
                { title: 'C', properties: { c: { type: 'string' } } },
                { title: 'D', properties: { d: { type: 'string' } } },
              ],
            },
          ],
        },
      },
    };
    const uiSchema = { 'ui:definitions': { '#/definitions/A': { 'ui:title': 'Alpha' } } };
    const { node } = createFormComponent({ schema, uiSchema });
    const select = selectOf(node, 'root_p__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual(['Alpha, C', 'Alpha, D', 'B, C', 'B, D']);
  });

  // Otherwise every pair built from the titled option reads alike, as "A", "A", "B", "B"
  it("labels each pair of a then's list with the field's own by an untitled option's place in its list (#5930)", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { a: { type: 'string' } } },
            { title: 'B', properties: { b: { type: 'string' } } },
          ],
          if: true,
          then: { oneOf: [{ properties: { c: { type: 'string' } } }, { properties: { d: { type: 'string' } } }] },
        },
      },
    };
    const { node } = createFormComponent({ schema });
    const select = selectOf(node, 'root_p__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual([
      'A, Option 1',
      'A, Option 2',
      'B, Option 1',
      'B, Option 2',
    ]);
  });

  // Without the field's title, the pairs no option names would fall back to "P option 3", numbered in the merged list
  it("labels each pair of a then's list with the field's own alike where only some options are titled (#5930)", () => {
    const option = (key: string, title?: string): RJSFSchema => ({
      ...(title ? { title } : {}),
      properties: { [key]: { type: 'string' } },
      required: [key],
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          title: 'P',
          oneOf: [option('a', 'A'), option('b')],
          if: true,
          then: { oneOf: [option('c'), option('d')] },
        },
      },
    };
    const { node } = createFormComponent({ schema });
    const select = selectOf(node, 'root_p__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual([
      'A, Option 1',
      'A, Option 2',
      'Option 2, Option 1',
      'Option 2, Option 2',
    ]);
  });

  const xyList: RJSFSchema = {
    oneOf: [
      { title: 'X', properties: { x: { type: 'string' } }, required: ['x'] },
      { title: 'Y', properties: { y: { type: 'string' } }, required: ['y'] },
    ],
  };
  const sharedValueSchemaOf = (pin: RJSFSchema, listIn: 'allOf' | 'then' = 'allOf'): RJSFSchema => ({
    type: 'object',
    properties: {
      p: {
        type: 'object',
        discriminator: { propertyName: 'kind' },
        oneOf: [
          { title: 'A', properties: { kind: pin, aa: { type: 'string' } }, required: ['kind'] },
          { title: 'B', properties: { kind: { const: 'b' }, bb: { type: 'string' } }, required: ['kind'] },
        ],
        ...(listIn === 'allOf' ? { allOf: [xyList] } : { if: true, then: xyList }),
      },
    },
  });

  it.each([
    { by: 'an allOf entry', listIn: 'allOf' as const },
    { by: 'a then', listIn: 'then' as const },
  ])(
    "shows the pair of $by's list with the field's own that the data matches, where the pairs share a discriminator value (#5957, #5979)",
    ({ listIn }) => {
      const { node } = createFormComponent({
        schema: sharedValueSchemaOf({ const: 'a' }, listIn),
        initialFormData: { p: { kind: 'a', y: 'yy' } },
      });
      expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('A, Y');
      expect(node.querySelector('#root_p_y')).toHaveValue('yy');
      expect(node.querySelector('#root_p_x')).toBeNull();
    },
  );

  // A known limit: the closer drops `kind` from each pair, which `holdsDeclaredKey()` and `discriminates()` read, while
  // `isValid()` reads the pair's sources, so the pair `kind` names is picked. A validator that applies
  // `unevaluatedProperties` rejects this data whichever pair is picked. Pinned so a change to it is deliberate
  it("picks the pair the data's discriminator names where an allOf entry's unevaluatedProperties: false drops it from the pairs (#5979)", () => {
    const shared = sharedValueSchemaOf({ const: 'a' });
    const p = shared.properties?.p as RJSFSchema;
    const closer: RJSFSchema = { properties: { z: { type: 'string' } }, unevaluatedProperties: false };
    const schema: RJSFSchema = { ...shared, properties: { p: { ...p, allOf: [xyList, closer] } } };
    const { node } = createFormComponent({ schema, initialFormData: { p: { kind: 'b', x: 'q' } } });

    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B, X');
  });

  it("merges a then's list with a discriminated field's own, so a pair's discriminator is set and the form submits (#5979)", async () => {
    const { node, onSubmit } = createFormComponent({ schema: sharedValueSchemaOf({ const: 'a' }, 'then') });
    const select = selectOf(node, 'root_p__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual(['A, X', 'A, Y', 'B, X', 'B, Y']);

    await user.type(node.querySelector('#root_p_x')!, 'xx');
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.lastCall?.[0].formData).toEqual({ p: { kind: 'a', x: 'xx' } });
  });

  it('offers each pair of the lists both options of a merged pair hold, labelled after both (#5979)', () => {
    const atLeastOne = (pinned: RJSFSchema, ...keys: string[]): RJSFSchema => ({
      ...pinned,
      properties: { ...pinned.properties, ...Object.fromEntries(keys.map((key) => [key, { type: 'string' }])) },
      anyOf: keys.map((key) => ({ title: `has ${key}`, required: [key] })),
    });
    const pin = (kind: string): RJSFSchema => ({ properties: { kind: { const: kind } }, required: ['kind'] });
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          discriminator: { propertyName: 'kind' },
          oneOf: [
            { title: 'A', ...atLeastOne(pin('a'), 'a1', 'a2') },
            { title: 'B', ...pin('b') },
          ],
          if: true,
          then: {
            oneOf: [
              { title: 'X', ...atLeastOne({}, 'x1', 'x2') },
              { title: 'Y', properties: { y: { type: 'string' } }, required: ['y'] },
            ],
          },
        },
      },
    };
    const { node } = createFormComponent({ schema, initialFormData: { p: { kind: 'a', a2: 'q', x2: 'q' } } });

    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('A, X');
    const inner = selectOf(node, 'root_p__anyof_select');
    expect([...inner.options].map(({ text }) => text)).toEqual([
      'has a1, has x1',
      'has a1, has x2',
      'has a2, has x1',
      'has a2, has x2',
    ]);
    expect(getSelectedOptionValue(inner)).toBe('has a2, has x2');
  });

  // The data's `y` scores A×Y above A×X, yet the discriminator value names both, so the user's pick decides
  it.each([
    { by: 'a const', pin: { const: 'a' }, listIn: 'allOf' as const },
    { by: 'an enum', pin: { enum: ['a'] }, listIn: 'allOf' as const },
    { by: "a const, merged from a then's list", pin: { const: 'a' }, listIn: 'then' as const },
  ])(
    'switches between pairs sharing a discriminator value pinned by $by where the data holds a key only one declares (#5957, #5979)',
    async ({ pin, listIn }) => {
      const { node, onChange } = createFormComponent({
        schema: sharedValueSchemaOf(pin, listIn),
        initialFormData: { p: { kind: 'a', y: 'yy' } },
      });
      const select = selectOf(node, 'root_p__oneof_select');

      await user.selectOptions(select, 'A, X');

      expect(getSelectedOptionValue(select)).toBe('A, X');
      expect(node.querySelector('#root_p_x')).toBeInTheDocument();
      expect(node.querySelector('#root_p_y')).toBeNull();
      expect(onChange.mock.lastCall?.[0].formData).toEqual({ p: { kind: 'a' } });
    },
  );

  // The parent's `then` declares `p`'s list, which would replace `p`'s own and drop the picked option's data (#5953)
  it("keeps the picked option and its data where a parent's then declaring the property's list applies", async () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string' } },
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' }, p: { type: 'object', oneOf: [option('a'), option('b')] } },
      if: { properties: { x: { const: 'on' } }, required: ['x'] },
      then: { properties: { p: { oneOf: [option('c'), option('d')] } } },
    };
    const { node, onChange } = createFormComponent({ schema });
    await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'B');
    await user.type(elementOf(node, '#root_p_b'), 'bee');
    await user.type(elementOf(node, '#root_x'), 'on');

    const select = selectOf(node, 'root_p__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
    expect(getSelectedOptionValue(select)).toBe('B, C');
    expect(node.querySelector('#root_p_b')).toHaveValue('bee');
    expectToHaveBeenCalledWithFormData(onChange, { x: 'on', p: { b: 'bee' } }, 'root_x');
  });

  // The `$ref`s are followed where the key is merged from its declarations, as a property is (#5953)
  it.each<[string, (list: RJSFSchema) => RJSFSchema]>([
    ['an additionalProperties', (list) => ({ additionalProperties: list })],
    ['a pattern', (list) => ({ patternProperties: { '^k': list } })],
  ])(
    "keeps the picked option and its data where a parent's then declares %s's list through a $ref",
    async (_, holding) => {
      const option = (key: string): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string' } },
      });
      const schema: RJSFSchema = {
        $defs: {
          P: { type: 'object', oneOf: [option('a'), option('b')] },
          Q: { type: 'object', oneOf: [option('c'), option('d')] },
        },
        type: 'object',
        properties: { x: { type: 'string' } },
        ...holding({ $ref: '#/$defs/P' }),
        if: { properties: { x: { const: 'on' } }, required: ['x'] },
        then: holding({ $ref: '#/$defs/Q' }),
      };
      const { node, onChange } = createFormComponent({ schema, formData: { k: {} } });
      await user.selectOptions(selectOf(node, 'root_k__oneof_select'), 'B');
      await user.type(elementOf(node, '#root_k_b'), 'bee');
      await user.type(elementOf(node, '#root_x'), 'on');

      const select = selectOf(node, 'root_k__oneof_select');
      expect([...select.options].map(({ text }) => text)).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
      expect(node.querySelector('#root_k_b')).toHaveValue('bee');
      expectToHaveBeenCalledWithFormData(onChange, { x: 'on', k: { b: 'bee' } }, 'root_x');
    },
  );

  // The data picks the dependency's option, so it is merged as the dependency is (#5953)
  it("keeps the picked option and its data where the anyOf option of a parent's dependencies declares the property's list", async () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string' } },
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' }, p: { type: 'object', oneOf: [option('a'), option('b')] } },
      dependencies: { x: { anyOf: [{ properties: { p: { oneOf: [option('c'), option('d')] } } }] } },
    };
    const { node, onChange } = createFormComponent({ schema });
    await user.selectOptions(selectOf(node, 'root_p__oneof_select'), 'B');
    await user.type(elementOf(node, '#root_p_b'), 'bee');
    await user.type(elementOf(node, '#root_x'), 'on');

    const select = selectOf(node, 'root_p__oneof_select');
    expect([...select.options].map(({ text }) => text)).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
    expect(node.querySelector('#root_p_b')).toHaveValue('bee');
    expectToHaveBeenCalledWithFormData(onChange, { x: 'on', p: { b: 'bee' } }, 'root_x');
  });

  // Merging the option with itself again would sort its `enum`, so a pick would write another value (#5953)
  it("writes the value picked in an option a parent's then repeats, and labels a relabelled option by its new title", async () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string' } },
      required: [key],
    });
    const level: RJSFSchema = {
      title: 'E',
      properties: { q: { type: 'string', enum: ['low', 'high', 'mid'] } },
      required: ['q'],
    };
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', oneOf: [level, option('b')] } },
      if: true,
      then: { properties: { p: { oneOf: [{ ...level, title: 'New E' }] } } },
    };
    const uiSchema: UiSchema = { p: { q: { 'ui:enumNames': ['Low', 'High', 'Mid'] } } };
    const { node, onChange } = createFormComponent({ schema, uiSchema });
    await user.selectOptions(selectOf(node, 'root_p_q'), 'High');

    expect([...selectOf(node, 'root_p__oneof_select').options].map(({ text }) => text)).toEqual(['New E']);
    expectToHaveBeenCalledWithFormData(onChange, { p: { q: 'high' } }, 'root_p_q');
  });

  const closingP: RJSFSchema = { properties: { a: { type: 'string' } }, additionalProperties: false };
  // The parent's allOf entry is conjoined after the branch, so the branch's `additionalProperties: false` closes `p` to
  // the entry's `b` too, which is neither rendered nor filled (#5977 review 9)
  it.each<[string, RJSFSchema]>([
    [
      'then',
      { if: { properties: { kind: { const: 'k' } }, required: ['kind'] }, then: { properties: { p: closingP } } },
    ],
    ['dependencies schema', { dependencies: { kind: { properties: { p: closingP } } } }],
  ])("submits an object a parent's %s closes to a property a parent's allOf entry declares", async (_, branch) => {
    const schema: RJSFSchema = {
      $defs: {
        Base: {
          type: 'object',
          properties: { p: { type: 'object', properties: { b: { type: 'string', default: 'DEF' } } } },
        },
      },
      type: 'object',
      properties: { kind: { type: 'string' } },
      allOf: [{ $ref: '#/$defs/Base' }],
      ...branch,
    };
    const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData: { kind: 'k', p: {} } });

    expect(node.querySelector('#root_p_b')).toBeNull();
    expect(node.querySelector('#root_p_a')).toBeInTheDocument();
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expectToHaveBeenCalledWithFormData(onSubmit, { kind: 'k', p: {} }, true);
  });

  // The parent's view conjoins the entry's and the then's lists, but `q` merges its own declarations, so each option
  // the then relabels pairs with itself (#5977 review 9)
  it("offers once a nested list of a parent's allOf entry that the parent's then relabels", () => {
    const schema: RJSFSchema = {
      type: 'object',
      allOf: [
        { properties: { p: { type: 'object', properties: { q: { anyOf: [{ minimum: 0 }, { maximum: 10 }] } } } } },
      ],
      if: true,
      then: {
        properties: {
          p: {
            properties: {
              q: {
                anyOf: [
                  { minimum: 0, title: 'X' },
                  { maximum: 10, title: 'Y' },
                ],
              },
            },
          },
        },
      },
    };
    const { node } = createFormComponent({ schema, formData: { p: {} } });

    expect([...selectOf(node, 'root_p_q__anyof_select').options].map(({ text }) => text)).toEqual(['X', 'Y']);
  });

  describe("an allOf entry narrowing the field's own list", () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string', default: `d${key}` } },
      required: [key],
    });
    it.each<[string, object, RJSFSchema]>(
      (
        [
          ['a plain', { oneOf: [option('b'), option('c')] }],
          ['a conditional', { if: true, then: { oneOf: [option('b'), option('c')] } }],
          ['a $ref', { $ref: '#/$defs/E' }],
        ] as [string, RJSFSchema][]
      ).flatMap(([name, entry]) => [
        [name, { x: 'on' }, entry],
        [name, { x: 'on', p: {} }, entry],
      ]),
    )('starts at the first option %s entry leaves and submits it, from %j', async (_, initialFormData, entry) => {
      const schema: RJSFSchema = {
        $defs: { E: { oneOf: [option('b'), option('c')] } },
        type: 'object',
        properties: {
          x: { type: 'string' },
          p: { type: 'object', oneOf: [option('a'), option('b'), option('c')], allOf: [entry] },
        },
      };
      const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData });

      expect(elementOf(node, '#root_p_b')).toHaveValue('db');
      expect(node.querySelector('#root_p_a')).toBeNull();
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expectToHaveBeenCalledWithFormData(onSubmit, { x: 'on', p: { b: 'db' } }, true);
    });
    // The entry's `if` reads `t`, which only its default fills, so the list is the one that default leaves
    it.each<[string, object | undefined, RJSFSchema, object]>(
      (
        [
          [
            "a condition on the field's property with a default",
            {
              type: 'object',
              properties: { t: { type: 'string', enum: ['x', 'y'], default: 'x' } },
              oneOf: [option('a'), option('b'), option('c')],
              allOf: [
                {
                  if: { properties: { t: { const: 'x' } }, required: ['t'] },
                  then: { oneOf: [option('b'), option('c')] },
                },
              ],
            },
            { t: 'x', b: 'db' },
          ],
          [
            'an option whose own list an entry narrows',
            {
              type: 'object',
              oneOf: [
                {
                  title: 'Z',
                  oneOf: [option('a'), option('b'), option('c')],
                  allOf: [{ oneOf: [option('b'), option('c')] }],
                },
                option('y'),
              ],
            },
            { b: 'db' },
          ],
        ] as [string, RJSFSchema, object][]
      ).flatMap(([name, p, filled]) => [
        [name, undefined, p, filled],
        [name, { p: {} }, p, filled],
      ]),
    )('starts at the first option left by %s and submits it, from %j', async (_, initialFormData, p, filled) => {
      const schema: RJSFSchema = { type: 'object', properties: { p } };
      const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData });

      expect(elementOf(node, '#root_p_b')).toHaveValue('db');
      expect(node.querySelector('#root_p_a')).toBeNull();
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expectToHaveBeenCalledWithFormData(onSubmit, { p: filled }, true);
    });
    const constants = { a: { title: 'CA', const: 'a' }, b: { title: 'CB', const: 'b' } } as const;
    it.each<[string, RJSFSchema, RJSFSchema]>([
      ['a null', { title: 'None', type: 'null' }, { $ref: '#/$defs/Set' }],
      ['a number', { title: 'N', type: 'number' }, { oneOf: [constants.a, constants.b] }],
      ['a string', { title: 'S', type: 'string' }, { if: true, then: { oneOf: [constants.a, constants.b] } }],
    ])(
      'leaves a list of constants an entry narrows the field to unpicked beside %s option',
      async (_, first, entry) => {
        const schema: RJSFSchema = {
          type: 'object',
          $defs: { Set: { oneOf: [constants.a, constants.b] } },
          required: ['p'],
          properties: { x: { type: 'string' }, p: { oneOf: [first, constants.a, constants.b], allOf: [entry] } },
        };
        const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData: { x: 'on' } });

        expect(getSelectedOptionValue(selectOf(node, 'root_p'))).toBe('');
        // Forced past the browser's own check of the required select, so the form's validation is what rejects it
        await submitForm(node, user, true);

        expect(onSubmit).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalled();
      },
    );
    it("fills the first constant an entry narrows the field to under constAsDefaults: 'always'", () => {
      const schema: RJSFSchema = {
        type: 'object',
        required: ['p'],
        properties: {
          x: { type: 'string' },
          p: {
            oneOf: [{ title: 'None', type: 'null' }, constants.a, constants.b],
            allOf: [{ oneOf: [constants.a, constants.b] }],
          },
        },
      };
      const { node } = createFormComponent({
        schema,
        initialFormData: { x: 'on' },
        defaultFormStateBehavior: { constAsDefaults: 'always' },
      });

      expect(getSelectedOptionValue(selectOf(node, 'root_p'))).toBe('CA');
    });
    it.each<[string, RJSFSchema]>([
      ['on the field', { type: 'object', properties: { p: { type: 'object', default: {} } } }],
      ['on its parent', { type: 'object', default: { p: {} }, properties: { p: { type: 'object' } } }],
    ])(
      'starts at the first option a condition on a defaulted property leaves, with a default {} %s',
      async (_, root) => {
        const p = root.properties!.p as RJSFSchema;
        const schema: RJSFSchema = {
          ...root,
          properties: {
            p: {
              ...p,
              properties: { t: { type: 'string', enum: ['x', 'y'], default: 'x' } },
              oneOf: [option('a'), option('b'), option('c')],
              allOf: [
                {
                  if: { properties: { t: { const: 'x' } }, required: ['t'] },
                  then: { oneOf: [option('b'), option('c')] },
                },
              ],
            },
          },
        };
        const { node, onSubmit, onError } = createFormComponent({ schema });

        expect(elementOf(node, '#root_p_b')).toHaveValue('db');
        expect(node.querySelector('#root_p_a')).toBeNull();
        await submitForm(node, user);

        expect(onError).not.toHaveBeenCalled();
        expectToHaveBeenCalledWithFormData(onSubmit, { p: { t: 'x', b: 'db' } }, true);
      },
    );
    const refDefs = {
      S: { title: 'S', type: 'string', minLength: 3, default: 'zzz' },
      A: constants.a,
      B: constants.b,
    } as const;
    const refTo = (name: keyof typeof refDefs): RJSFSchema => ({ $ref: `#/$defs/${name}` });
    it.each<[string, RJSFSchema[], RJSFSchema[]]>([
      ['inline constants', [constants.a, constants.b], [constants.b]],
      ['$refs', [refTo('A'), refTo('B')], [refTo('B')]],
      ['$refs after an option with a default', [refTo('S'), refTo('A'), refTo('B')], [refTo('B')]],
    ])('fills the one constant an entry narrows a list of %s to', async (_, own, narrowed) => {
      const schema: RJSFSchema = {
        type: 'object',
        $defs: refDefs,
        properties: { x: { type: 'string' }, p: { oneOf: own, allOf: [{ oneOf: narrowed }] } },
      };
      const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData: { x: 'on' } });

      expect(getSelectedOptionValue(selectOf(node, 'root_p'))).toBe('CB');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expectToHaveBeenCalledWithFormData(onSubmit, { x: 'on', p: 'b' }, true);
    });
    it.each<[string, RJSFSchema[], RJSFSchema[]]>([
      [
        'a list of object constants narrowed to its second',
        [
          { title: 'OA', const: { a: 1 } },
          { title: 'OB', const: { b: 2 } },
        ],
        [{ title: 'OB', const: { b: 2 } }],
      ],
      [
        'a list of $refs narrowed to the constants after an option with a default',
        [refTo('S'), refTo('A'), refTo('B')],
        [refTo('A'), refTo('B')],
      ],
    ])('leaves %s empty, as no option it offers is picked', async (_, own, narrowed) => {
      const schema: RJSFSchema = {
        type: 'object',
        $defs: refDefs,
        properties: { x: { type: 'string' }, p: { oneOf: own, allOf: [{ oneOf: narrowed }] } },
      };
      const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData: { x: 'on' } });

      expect(getSelectedOptionValue(selectOf(node, 'root_p'))).toBe('');
      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expectToHaveBeenCalledWithFormData(onSubmit, { x: 'on' }, true);
    });
    it("leaves a list of constants unpicked beside an entry's anyOf of options that are no constants", async () => {
      const schema: RJSFSchema = {
        type: 'object',
        required: ['p'],
        properties: {
          x: { type: 'string' },
          p: {
            type: 'string',
            oneOf: [constants.a, constants.b],
            allOf: [
              {
                anyOf: [
                  { title: 'l', minLength: 1 },
                  { title: 'm', maxLength: 5 },
                ],
              },
            ],
          },
        },
      };
      const { node, onSubmit, onError } = createFormComponent({ schema, initialFormData: { x: 'on' } });

      // Forced past the browser's own check of the required field, so the form's validation is what rejects it
      await submitForm(node, user, true);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ message: "must have required property 'p'" })]),
      );
    });
    it.each<[string, RJSFSchema[]]>([
      ['as written', [{ $ref: '#/$defs/Own' }, { $ref: '#/$defs/Preset' }]],
      [
        'leaving out a null option of its own',
        [{ $ref: '#/$defs/Own' }, { title: 'None', type: 'null' }, { $ref: '#/$defs/Preset' }],
      ],
    ])(
      "keeps data no option accepts as the user edits another field, where an entry lists the field's $refs %s",
      async (_, own) => {
        const schema: RJSFSchema = {
          type: 'object',
          $defs: {
            Own: { title: 'Own', type: 'string', pattern: 'q', default: 'q' },
            Preset: { title: 'Preset', type: 'string', enum: ['m', 'n'] },
          },
          properties: {
            x: { type: 'string' },
            p: { anyOf: own, allOf: [{ anyOf: [{ $ref: '#/$defs/Own' }, { $ref: '#/$defs/Preset' }] }] },
          },
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData: { x: 'on', p: 'zz' } });

        await user.type(elementOf(node, '#root_x'), 'z');

        expectToHaveBeenCalledWithFormData(onChange, { x: 'onz', p: 'zz' }, 'root_x');
      },
    );
    it.each<[string, RJSFSchema]>([
      ['two dependencies', {}],
      ['a dependencies and a then on the field', { if: true, then: { anyOf: [{ $ref: '#/$defs/Any' }] } }],
    ])(
      "keeps each of the field's $ref options and the pick where %s list one option without a default",
      async (name, own) => {
        const weighted = (title: string, value?: number): RJSFSchema => ({
          title,
          properties: { w: { type: 'number', ...(value !== undefined && { default: value }) } },
        });
        const any = (): RJSFSchema => ({ properties: { p: { anyOf: [{ $ref: '#/$defs/Any' }] } } });
        const twice = name === 'two dependencies';
        const schema: RJSFSchema = {
          $defs: { S: weighted('S', 10), L: weighted('L', 100), Any: weighted('Any') },
          type: 'object',
          properties: {
            x: { type: 'string' },
            y: { type: 'string' },
            p: { type: 'object', anyOf: [{ $ref: '#/$defs/S' }, { $ref: '#/$defs/L' }], ...own },
          },
          dependencies: twice ? { x: any(), y: any() } : { x: any() },
        };
        const { node, onChange } = createFormComponent({ schema, initialFormData: { x: 'on', p: {} } });
        const select = selectOf(node, 'root_p__anyof_select');
        expect(select.options).toHaveLength(2);

        await user.selectOptions(select, select.options[1]);
        await user.type(elementOf(node, '#root_y'), 'o');

        expect(selectOf(node, 'root_p__anyof_select').options).toHaveLength(2);
        expectToHaveBeenCalledWithFormData(onChange, { x: 'on', y: 'o', p: { w: 100 } }, 'root_y');
      },
    );
    describe('labels a select of constants by the uiSchema entries of the options it lists', () => {
      const sv = { title: 'Svenska', const: 'sv' };
      const en = { title: 'English', const: 'en' };
      const de = { title: 'Deutsch', const: 'de' };
      const entries = [{ 'ui:title': 'Swedish' }, { 'ui:title': 'English' }, { 'ui:title': 'German' }];
      const refs = (...names: string[]) => names.map((name) => ({ $ref: `#/$defs/${name}` }));
      it.each<[string, RJSFSchema, RJSFSchema]>([
        ['of a typed field', { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] }, {}],
        ['of a typeless field', { oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] }, {}],
        [
          'of $refs',
          { oneOf: refs('sv', 'en', 'de'), allOf: [{ oneOf: refs('en', 'de') }] },
          { $defs: { sv, en, de } },
        ],
        [
          'narrowed by an entry on the parent',
          { type: 'string', oneOf: [sv, en, de] },
          { allOf: [{ properties: { p: { oneOf: [en, de] } } }] },
        ],
      ])('%s', async (_, p, root) => {
        const schema: RJSFSchema = { ...root, type: 'object', properties: { x: { type: 'string' }, p } };
        const { node, onChange } = createFormComponent({ schema, uiSchema: { p: { oneOf: entries } } });
        const select = selectOf(node, 'root_p');

        expect([...select.options].map((option) => option.textContent)).toEqual(['', 'English', 'German']);
        await user.selectOptions(select, 'German');

        expectToHaveBeenCalledWithFormData(onChange, { p: 'de' }, 'root_p');
      });
      it('of the items of a multiple select', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              type: 'array',
              uniqueItems: true,
              items: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] },
            },
          },
        };
        const { node, onChange } = createFormComponent({ schema, uiSchema: { p: { items: { oneOf: entries } } } });
        const select = selectOf(node, 'root_p');

        expect([...select.options].map((option) => option.textContent)).toEqual(['English', 'German']);
        await user.selectOptions(select, 'German');

        expectToHaveBeenCalledWithFormData(onChange, { p: ['de'] }, 'root_p');
      });
      it('of the one constant it fills', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['p'],
          properties: {
            p: { type: 'number', oneOf: [{ const: 1 }, { const: 2 }], allOf: [{ oneOf: [{ const: 2 }] }] },
          },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { oneOf: [{ 'ui:title': 'One' }, { 'ui:title': 'Two' }] } },
        });

        expect(getSelectedOptionValue(selectOf(node, 'root_p'))).toBe('Two');
      });
      it('as an option field named over it, which orders the entries itself', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { 'ui:field': 'OneOfField', oneOf: entries } },
        });

        expect([...node.querySelectorAll('option')].map((option) => option.textContent)).toEqual(['English', 'German']);
      });
      it.each<[string, RJSFSchema]>([
        ['typed', { additionalProperties: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } }],
        ['typeless', { additionalProperties: { oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } }],
        [
          'of a $ref',
          {
            $defs: { L: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } },
            additionalProperties: { $ref: '#/$defs/L' },
          },
        ],
      ])('of an additional property, %s', async (_, root) => {
        const schema: RJSFSchema = { ...root, type: 'object' };
        const { node, onChange } = createFormComponent({
          schema,
          uiSchema: { additionalProperties: { oneOf: entries } },
        });
        await user.click(elementOf(node, '#root__add'));
        const select = selectOf(node, 'root_newKey');

        expect([...select.options].map((option) => option.textContent)).toEqual(['', 'English', 'German']);
        await user.selectOptions(select, 'German');

        expectToHaveBeenCalledWithFormData(onChange, { newKey: 'de' }, 'root_newKey');
        expect(node.querySelectorAll('.rjsf-object-property-remove')).toHaveLength(1);
      });
      it('of a pattern property', () => {
        const schema: RJSFSchema = {
          type: 'object',
          patternProperties: { '^l': { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { additionalProperties: { oneOf: entries } },
          formData: { lang: 'de' },
        });

        expect(getSelectedOptionValue(selectOf(node, 'root_lang'))).toBe('German');
        expect(node.querySelectorAll('.rjsf-object-property-remove')).toHaveLength(1);
      });
      it('as a select field named over it', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { 'ui:field': 'StringField', oneOf: entries } },
        });

        expect([...selectOf(node, 'root_p').options].map((option) => option.textContent)).toEqual([
          '',
          'English',
          'German',
        ]);
      });
      it('as a field named over it rendering SchemaField with the props it is handed', () => {
        function Wrapper(props: FieldProps) {
          const { SchemaField } = props.registry.fields;
          return <SchemaField {...props} />;
        }
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { 'ui:field': 'Wrapper', oneOf: entries } },
          fields: { Wrapper },
        });

        expect([...selectOf(node, 'root_p').options].map((option) => option.textContent)).toEqual([
          '',
          'English',
          'German',
        ]);
      });
      it('as a field named over it rendering an option field with the props it is handed', () => {
        function Wrapper(props: FieldProps) {
          const { OneOfField } = props.registry.fields;
          return <OneOfField {...props} />;
        }
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { 'ui:field': 'Wrapper', oneOf: entries } },
          fields: { Wrapper },
        });

        expect([...node.querySelectorAll('option')].map((option) => option.textContent)).toEqual(['English', 'German']);
      });
      it.each(['OneOfField', 'AnyOfField'])('inside the option a %s named over the union renders', (field) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              oneOf: [
                { title: 'Lang', type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] },
                { title: 'Num', type: 'number' },
              ],
            },
          },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { 'ui:field': field, oneOf: [{ oneOf: entries }, {}] } },
        });

        expect([...selectOf(node, 'root_p').options].map((option) => option.textContent)).toEqual([
          '',
          'English',
          'German',
        ]);
      });
      it.each<[string, RJSFSchema, RJSFSchema]>([
        ['on the option', {}, { type: 'string' }],
        ['on the union', { type: 'string' }, {}],
      ])('inside a union option, typed %s', async (_, union, typed) => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              ...union,
              oneOf: [
                { title: 'Lang', ...typed, oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] },
                { title: 'Other', type: 'string', pattern: '^x' },
              ],
            },
          },
        };
        const { node, onChange } = createFormComponent({
          schema,
          uiSchema: { p: { oneOf: [{ oneOf: entries }, {}] } },
        });
        const select = selectOf(node, 'root_p');

        expect([...select.options].map((option) => option.textContent)).toEqual(['', 'English', 'German']);
        await user.selectOptions(select, 'English');

        expectToHaveBeenCalledWithFormData(onChange, { p: 'en' }, 'root_p');
      });
      it.each<[string, RJSFSchema, UiSchema]>([
        ['ui:field', {}, { 'ui:field': 'Wrapper' }],
        ['$id', { $id: 'Wrapper' }, {}],
      ])('inside the option a field rendering SchemaField named over the union by %s renders', (_, id, named) => {
        function Wrapper(props: FieldProps) {
          const { SchemaField } = props.registry.fields;
          return <SchemaField {...props} />;
        }
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              ...id,
              oneOf: [
                { title: 'Lang', type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] },
                { title: 'Num', type: 'number' },
              ],
            },
          },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { ...named, oneOf: [{ oneOf: entries }, {}] } },
          fields: { Wrapper },
        });

        expect([...selectOf(node, 'root_p').options].map((option) => option.textContent)).toEqual([
          '',
          'English',
          'German',
        ]);
      });
      describe('labelled by ui:definitions', () => {
        function Wrapper(props: FieldProps) {
          const { SchemaField } = props.registry.fields;
          return <SchemaField {...props} />;
        }
        const refs = (...names: string[]) => names.map((name) => ({ $ref: `#/$defs/${name}` }));
        const $defs = { A: { const: 'a' }, B: { const: 'b' }, C: { const: 'c' } };
        const definitions = {
          '#/$defs/A': { 'ui:title': 'A-def' },
          '#/$defs/B': { 'ui:title': 'B-def' },
          '#/$defs/C': { 'ui:title': 'C-def' },
        };

        it.each([undefined, 'OneOfField', 'AnyOfField', 'Wrapper'])(
          'inside the option a union named by %s renders',
          async (field) => {
            const schema: RJSFSchema = {
              type: 'object',
              $defs,
              properties: {
                p: {
                  oneOf: [
                    { title: 'Lang', type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] },
                    { title: 'Num', type: 'number' },
                  ],
                },
              },
            };
            const { node, onChange } = createFormComponent({
              schema,
              uiSchema: { 'ui:definitions': definitions, p: field ? { 'ui:field': field } : {} },
              fields: { Wrapper },
            });
            const select = selectOf(node, 'root_p');

            expect([...select.options].map((option) => option.textContent)).toEqual(['', 'B-def', 'C-def']);
            await user.selectOptions(select, 'C-def');

            expectToHaveBeenCalledWithFormData(onChange, { p: 'c' }, 'root_p');
          },
        );
        it('inside a union option typed on the union', async () => {
          const schema: RJSFSchema = {
            type: 'object',
            $defs,
            properties: {
              p: {
                type: 'string',
                oneOf: [
                  { title: 'Lang', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] },
                  { title: 'Other', pattern: '^x' },
                ],
              },
            },
          };
          const { node, onChange } = createFormComponent({ schema, uiSchema: { 'ui:definitions': definitions } });
          const select = selectOf(node, 'root_p');

          expect([...select.options].map((option) => option.textContent)).toEqual(['', 'B-def', 'C-def']);
          await user.selectOptions(select, 'C-def');

          expectToHaveBeenCalledWithFormData(onChange, { p: 'c' }, 'root_p');
        });
        it('as an array item', () => {
          const schema: RJSFSchema = {
            type: 'array',
            $defs,
            items: { type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] },
          };
          const { node } = createFormComponent({
            schema,
            uiSchema: { 'ui:definitions': definitions },
            formData: ['c'],
          });

          expect([...selectOf(node, 'root_0').options].map((option) => option.textContent)).toEqual([
            '',
            'B-def',
            'C-def',
          ]);
        });
        it('as the items of a multi-select (#6034)', async () => {
          const schema: RJSFSchema = {
            type: 'object',
            $defs,
            properties: {
              langs: {
                type: 'array',
                uniqueItems: true,
                items: { type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] },
              },
            },
          };
          const { node, onChange } = createFormComponent({ schema, uiSchema: { 'ui:definitions': definitions } });
          const select = selectOf(node, 'root_langs');

          expect([...select.options].map((option) => option.textContent)).toEqual(['B-def', 'C-def']);
          await user.selectOptions(select, 'C-def');

          expectToHaveBeenCalledWithFormData(onChange, { langs: ['c'] }, 'root_langs');
        });
        it.each<[string, RJSFSchema, string, unknown]>([
          [
            'at the root',
            { $defs, type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] },
            'root',
            'c',
          ],
          [
            'as a property',
            {
              type: 'object',
              $defs,
              properties: { p: { type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] } },
            },
            'root_p',
            { p: 'c' },
          ],
        ])('%s', async (_, schema, id, formData) => {
          const { node, onChange } = createFormComponent({ schema, uiSchema: { 'ui:definitions': definitions } });
          const select = selectOf(node, id);

          expect([...select.options].map((option) => option.textContent)).toEqual(['', 'B-def', 'C-def']);
          await user.selectOptions(select, 'C-def');

          expectToHaveBeenCalledWithFormData(onChange, formData, id);
        });
        it('as a field rendering SchemaField named over it', () => {
          const schema: RJSFSchema = {
            type: 'object',
            $defs,
            properties: { p: { type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('C', 'A') }] } },
          };
          const { node } = createFormComponent({
            schema,
            uiSchema: { 'ui:definitions': definitions, p: { 'ui:field': 'Wrapper' } },
            fields: { Wrapper },
          });

          expect([...selectOf(node, 'root_p').options].map((option) => option.textContent)).toEqual([
            '',
            'A-def',
            'C-def',
          ]);
        });
        describe('as a field named over it rendering an option field with the props it is handed', () => {
          function OptionWrapper(props: FieldProps) {
            const { OneOfField } = props.registry.fields;
            return <OneOfField {...props} />;
          }
          const select: RJSFSchema = { type: 'string', oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] };
          it.each<[string, UiSchema, string[]]>([
            ['', {}, ['B-def', 'C-def']],
            [
              ' beside entries it writes',
              { oneOf: [{ 'ui:title': 'A-loc' }, {}, { 'ui:title': 'C-loc' }] },
              ['B-def', 'C-loc'],
            ],
          ])('as a property%s', (_, entries, labels) => {
            const schema: RJSFSchema = { type: 'object', $defs, properties: { p: select } };
            const { node } = createFormComponent({
              schema,
              uiSchema: { 'ui:definitions': definitions, p: { 'ui:field': 'OptionWrapper', ...entries } },
              fields: { OptionWrapper },
            });

            expect([...node.querySelectorAll('option')].map((option) => option.textContent)).toEqual(labels);
          });
          it('at the root', () => {
            const { node } = createFormComponent({
              schema: { $defs, ...select },
              uiSchema: { 'ui:definitions': definitions, 'ui:field': 'OptionWrapper' },
              fields: { OptionWrapper },
            });

            expect([...node.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
              'B-def',
              'C-def',
            ]);
          });
        });
        it("reads each object option's definition in an array item's option field", () => {
          const option = (kind: string): RJSFSchema => ({
            title: kind,
            type: 'object',
            properties: { kind: { const: kind, default: kind }, v: { type: 'string' } },
            required: ['kind'],
          });
          const schema: RJSFSchema = {
            type: 'array',
            $defs: { A: option('a'), B: option('b'), C: option('c') },
            items: { oneOf: refs('A', 'B', 'C'), allOf: [{ oneOf: refs('B', 'C') }] },
          };
          const { node } = createFormComponent({
            schema,
            uiSchema: {
              'ui:definitions': {
                '#/$defs/A': { 'ui:title': 'A-def', v: { 'ui:title': 'A-v' } },
                '#/$defs/B': { 'ui:title': 'B-def', v: { 'ui:title': 'B-v' } },
                '#/$defs/C': { 'ui:title': 'C-def', v: { 'ui:title': 'C-v', 'ui:required': true } },
              },
            },
            formData: [{ kind: 'b' }],
          });

          expect([...selectOf(node, 'root_0__oneof_select').options].map((option) => option.textContent)).toEqual([
            'B-def',
            'C-def',
          ]);
          expect(node.querySelector('label[for="root_0_v"]')).toHaveTextContent(/^B-v$/);
        });
      });
      it('as a field named over it rendering SchemaField with a copy of its entries', () => {
        function Wrapper(props: FieldProps) {
          const { SchemaField } = props.registry.fields;
          return <SchemaField {...props} uiSchema={{ ...props.uiSchema, oneOf: [...(props.uiSchema?.oneOf ?? [])] }} />;
        }
        const schema: RJSFSchema = {
          type: 'object',
          properties: { p: { type: 'string', oneOf: [sv, en, de], allOf: [{ oneOf: [en, de] }] } },
        };
        const { node } = createFormComponent({
          schema,
          uiSchema: { p: { 'ui:field': 'Wrapper', oneOf: entries } },
          fields: { Wrapper },
        });

        expect([...selectOf(node, 'root_p').options].map((option) => option.textContent)).toEqual([
          '',
          'English',
          'German',
        ]);
      });
      it('as a select of booleans its labels ask for', () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            p: {
              type: ['boolean', 'null'],
              oneOf: [{ const: null }, { const: true }, { const: false }],
              allOf: [{ oneOf: [{ const: true }, { const: false }] }],
            },
          },
        };
        const { node } = createFormComponent({ schema, uiSchema: { p: { oneOf: [{}, {}, { 'ui:title': 'Off' }] } } });

        expect([...selectOf(node, 'root_p').options].map((option) => option.textContent)).toEqual(['', 'Yes', 'Off']);
      });
    });
    it('seeds a new additional property at the first option it renders, by that option uiSchema entry', async () => {
      const B: RJSFSchema = { type: ['string', 'number'], title: 'B' };
      const C: RJSFSchema = { type: 'object', title: 'C' };
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: { anyOf: [{ type: 'boolean', title: 'A' }, B, C], allOf: [{ anyOf: [B, C] }] },
      };
      const { node, onChange } = createFormComponent({
        schema,
        uiSchema: { additionalProperties: { anyOf: [{}, { 'ui:widget': 'updown' }, {}] } },
      });
      await user.click(elementOf(node, '#root__add'));

      expectToHaveBeenCalledWithFormData(onChange, { newKey: 0 }, 'root');
    });
  });

  // `uiSchema.oneOf` describes the field's own options, which the parent's branch list is merged over (#5953)
  describe("beside a parent's then declaring the list", () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string' } },
    });
    const own: RJSFSchema = { type: 'object', oneOf: [option('a'), option('b')] };
    const branch: RJSFSchema = { oneOf: [option('c'), option('d')] };
    const entries: UiSchema = {
      oneOf: [{ 'ui:title': 'UI A' }, { 'ui:title': 'UI B', b: { 'ui:widget': 'textarea' } }],
    };
    it.each<[string, RJSFSchema, UiSchema, unknown, string]>([
      [
        'a property',
        { properties: { p: own }, then: { properties: { p: branch } } },
        { p: entries },
        { p: { b: 'bee', c: 'cee' } },
        'root_p',
      ],
      [
        "an array's items",
        { properties: { arr: { type: 'array', items: own } }, then: { properties: { arr: { items: branch } } } },
        { arr: { items: entries } },
        { arr: [{ b: 'bee', c: 'cee' }] },
        'root_arr_0',
      ],
      [
        'an extra key',
        { additionalProperties: own, then: { additionalProperties: branch } },
        { additionalProperties: entries },
        { k: { b: 'bee', c: 'cee' } },
        'root_k',
      ],
      [
        'an extra key whose options imply its type',
        { additionalProperties: { oneOf: own.oneOf }, then: { additionalProperties: branch } },
        { additionalProperties: entries },
        { k: { b: 'bee', c: 'cee' } },
        'root_k',
      ],
    ])('labels and renders the options of %s by its own uiSchema.oneOf entries', (_, rest, uiSchema, formData, id) => {
      const { node } = createFormComponent({ schema: { type: 'object', if: true, ...rest }, formData, uiSchema });

      const select = selectOf(node, `${id}__oneof_select`);
      expect([...select.options].map(({ text }) => text)).toEqual(['UI A, C', 'UI A, D', 'UI B, C', 'UI B, D']);
      expect(elementOf(node, `#${id}_b`).tagName).toBe('TEXTAREA');
    });
  });

  // The key is retrieved from its declarations, so each retrieval of it, which builds it anew, flags it as an extra key
  it.each<[string, RJSFSchema, unknown, number]>([
    [
      'holding extra keys of its own',
      { type: 'object', additionalProperties: { type: 'string' } },
      { k: { newKey: 'New Value' } },
      2,
    ],
    [
      'whose own schema reads its data',
      {
        type: 'object',
        properties: { m: { type: 'string' } },
        if: { properties: { m: { const: 'on' } }, required: ['m'] },
        then: { properties: { n: { type: 'string' } } },
      },
      { k: { m: 'on' } },
      1,
    ],
  ])(
    "renders the key input and remove button of an extra key a parent's then describes too, %s",
    (_, key, formData, removes) => {
      const schema: RJSFSchema = {
        type: 'object',
        additionalProperties: key,
        if: true,
        then: { additionalProperties: { title: 'X' } },
      };
      const { node } = createFormComponent({ schema, formData });

      expect(node.querySelector('#root_k__key')).toBeInTheDocument();
      expect(node.querySelectorAll('.rjsf-object-property-remove')).toHaveLength(removes);
    },
  );

  // Every other pair holds an option of the field's `oneOf` beside the one it repeats, which the validator rejects
  it.each([
    ['narrows', ['a'], ['A']],
    ['reorders', ['b', 'a'], ['A', 'B']],
  ])("offers only the options a parent's then that %s the property's oneOf repeats", (_, keys, expected) => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string' } },
      required: [key],
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', oneOf: [option('a'), option('b')] } },
      if: true,
      then: { properties: { p: { oneOf: keys.map(option) } } },
    };
    const { node } = createFormComponent({ schema });

    expect([...selectOf(node, 'root_p__oneof_select').options].map(({ text }) => text)).toEqual(expected);
  });

  // `p`'s own `allOf` entry sees only its own keys, so the validator rejects every key the merged option declares
  it("renders none of the keys the property's own allOf closes, beside a parent's then declaring its list", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          type: 'object',
          oneOf: [{ title: 'B', properties: { b: { type: 'string' } }, additionalProperties: true }],
          allOf: [{ unevaluatedProperties: false }],
        },
      },
      if: true,
      then: { properties: { p: { oneOf: [{ title: 'A', properties: { a: { type: 'string' } } }] } } },
    };
    const { node } = createFormComponent({ schema, formData: { p: {} } });

    expect(node.querySelector('#root_p_a')).not.toBeInTheDocument();
    expect(node.querySelector('#root_p_b')).not.toBeInTheDocument();
  });

  // The `allOf` entry of the branch's declaration of `p` sees only `c`, so the validator rejects the field's `a`
  it("renders none of the keys the allOf of a parent's then declaring the property's list closes", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', anyOf: [{ title: 'A', properties: { a: { type: 'string' } } }] } },
      if: true,
      then: {
        properties: {
          p: {
            anyOf: [{ title: 'C', properties: { c: { type: 'string' } } }],
            allOf: [{ properties: { c: {} }, unevaluatedProperties: false }],
          },
        },
      },
    };
    const { node } = createFormComponent({ schema, formData: { p: {} } });

    expect(node.querySelector('#root_p_c')).toBeInTheDocument();
    expect(node.querySelector('#root_p_a')).not.toBeInTheDocument();
  });

  // Each closer sees only its own keys, so the validator rejects every key the option declares (#5973)
  it.each<[string, RJSFSchema]>([
    [
      "a parent's allOf entry declaring the property, beside a then merging a list",
      {
        type: 'object',
        properties: { p: { type: 'object', oneOf: [{ title: 'B', properties: { b: { type: 'string' } } }] } },
        allOf: [{ properties: { p: { unevaluatedProperties: false } } }],
        if: true,
        then: { properties: { p: { oneOf: [{ title: 'A', properties: { a: { type: 'string' } } }] } } },
      },
    ],
    [
      "the property's own allOf entry, beside a single list",
      {
        type: 'object',
        properties: {
          p: {
            type: 'object',
            oneOf: [{ title: 'B', properties: { b: { type: 'string' } }, additionalProperties: true }],
            allOf: [{ unevaluatedProperties: false }],
          },
        },
      },
    ],
  ])('renders none of the keys of an option that %s closes', (_, schema) => {
    const { node } = createFormComponent({ schema, formData: { p: {} } });

    expect(node.querySelector('#root_p_a')).not.toBeInTheDocument();
    expect(node.querySelector('#root_p_b')).not.toBeInTheDocument();
  });

  describe('a closer the validator reads, with Ajv2020 (#5973)', () => {
    const validator = customizeValidator({ AjvClass: Ajv2020 });

    // The data that took the branch has to stay editable, or the form can't leave it
    it("keeps the field a closing then's if reads as the user types into it", async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: { type: 'string' }, b: { type: 'string' } },
        if: { required: ['a'] },
        then: { unevaluatedProperties: false },
      };
      const { node } = createFormComponent({ schema }, validator);

      await user.type(elementOf(node, '#root_a'), 'x');

      expect(node.querySelector('#root_a')).toHaveValue('x');
      expect(node.querySelector('#root_b')).not.toBeInTheDocument();
    });

    it("keeps the field a closing else's if reads, so the user can take the then", async () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { kind: { type: 'string', enum: ['simple', 'advanced'] }, extra: { type: 'string' } },
        if: { properties: { kind: { const: 'advanced' } }, required: ['kind'] },
        then: { required: ['extra'] },
        else: { unevaluatedProperties: false },
      };
      const { node } = createFormComponent({ schema }, validator);
      expect(node.querySelector('#root_extra')).not.toBeInTheDocument();

      await user.selectOptions(selectOf(node, 'root_kind'), 'advanced');

      expect(node.querySelector('#root_extra')).toBeInTheDocument();
    });

    it("keeps the field a closing then's if reads in each pair its own list builds with the field's", () => {
      const schema: RJSFSchema = {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { kind: { const: 'a' }, x: { type: 'string' } } },
          { title: 'B', properties: { kind: { const: 'b' }, y: { type: 'string' } } },
        ],
        if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
        then: { oneOf: [{ title: 'Z', properties: { z: { type: 'string' } } }], unevaluatedProperties: false },
      };
      const { node } = createFormComponent({ schema, formData: { kind: 'a' } }, validator);

      expect([...selectOf(node, 'root__oneof_select').options].map(({ text }) => text)).toEqual(['A, Z', 'B, Z']);
      expect(node.querySelector('#root_kind')).toBeInTheDocument();
    });

    // An option the closer leaves no key of holds no key of the data either, so it doesn't take it
    it.each<[string, RJSFSchema, object | undefined, string, string]>([
      [
        'no data',
        {
          definitions: {
            base: {
              properties: { name: { type: 'string' }, street: { type: 'string' } },
              unevaluatedProperties: false,
            },
          },
          allOf: [{ $ref: '#/definitions/base' }],
          anyOf: [
            { title: 'Home', properties: { street: { type: 'string' } } },
            { title: 'Work', properties: { company: { type: 'string' } } },
          ],
        },
        undefined,
        'root__anyof_select',
        'Home',
      ],
      [
        'data holding a key no option declares',
        {
          definitions: {
            base: {
              properties: { name: { type: 'string' }, street: { type: 'string' } },
              unevaluatedProperties: false,
            },
          },
          allOf: [{ $ref: '#/definitions/base' }],
          anyOf: [
            { title: 'Home', properties: { street: { type: 'string' } } },
            { title: 'Work', properties: { company: { type: 'string' } } },
          ],
        },
        { name: 'n' },
        'root__anyof_select',
        'Home',
      ],
      [
        'no data, beside an allOf entry closing every key but the first option',
        {
          oneOf: [
            { title: 'B', properties: { b: { type: 'string' } } },
            { title: 'C', properties: { c: { type: 'string' } } },
          ],
          allOf: [{ properties: { b: {} }, unevaluatedProperties: false }],
        },
        undefined,
        'root__oneof_select',
        'B',
      ],
    ])('opens on the first option, not one the closer leaves no key of, for %s', (_, rest, formData, select, shown) => {
      const { node } = createFormComponent({ schema: { type: 'object', ...rest }, formData }, validator);

      expect(getSelectedOptionValue(selectOf(node, select))).toBe(shown);
    });
  });

  // Matching passes over the pairs' missing `required` keys and the typed values differ from the defaults, so every
  // pair holding `b` or `d` scores alike, and the first, A×D, would fill `a`'s default and hide `b`
  it("shows the pair of a then's list with the field's own whose required keys saved data holds, where their properties have defaults (#5930)", async () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string', default: `${key}-default` } },
      required: [key],
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: { type: 'object', oneOf: [option('a'), option('b')], if: true, then: { oneOf: [option('c'), option('d')] } },
      },
    };
    const ref = createFormRef();
    const formData = { p: { b: 'typed b', d: 'typed d' } };
    const { node, onSubmit } = createFormComponent({ ref, schema, formData });
    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B, D');
    expect(node.querySelector('#root_p_b')).toHaveValue('typed b');
    expect(node.querySelector('#root_p_d')).toHaveValue('typed d');
    expect(handleOf(ref).validateForm()).toBe(true);
    await submitForm(node, user);
    expectToHaveBeenCalledWithFormData(onSubmit, formData, true);
  });

  // The switched-to pair ties with B×D for the restored data, so keeping it would fill `c`'s default and hide `d`
  it("restores the pair of a then's list with the field's own the saved data fills on reset() after a switch (#5930)", async () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string', default: `${key}-default` } },
      required: [key],
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: { type: 'object', oneOf: [option('a'), option('b')], if: true, then: { oneOf: [option('c'), option('d')] } },
      },
    };
    const ref = createFormRef();
    const formData = { p: { b: 'typed b', d: 'typed d' } };
    const { node } = createFormComponent({ ref, schema, formData });
    const select = selectOf(node, 'root_p__oneof_select');
    await user.selectOptions(select, 'B, C');
    expect(getSelectedOptionValue(select)).toBe('B, C');

    act(() => handleOf(ref).reset());

    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B, D');
    expect(handleOf(ref).getFormData()).toEqual(formData);
    expect(handleOf(ref).validateForm()).toBe(true);
  });

  // A custom merge's pairs record nothing of what they were built from, yet it merged two lists, so the switched-to pair
  // still gives the tie up to the one the restored data fills
  it("restores the pair a customMergeAllOf builds from an allOf entry's list and the field's own on reset() after a switch (#5930)", async () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string', default: `${key}-default` } },
      required: [key],
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: { type: 'object', oneOf: [option('a'), option('b')], allOf: [{ oneOf: [option('c'), option('d')] }] },
      },
    };
    const customMergeAllOf: CustomMergeAllOf = (merged) => {
      const { allOf, oneOf, ...rest } = merged;
      const other = (allOf?.[0] as RJSFSchema | undefined)?.oneOf as RJSFSchema[] | undefined;
      if (!other || !oneOf) {
        return ((allOf ?? []) as RJSFSchema[]).reduce<RJSFSchema>((acc, entry) => ({ ...acc, ...entry }), rest);
      }
      return {
        ...rest,
        oneOf: (oneOf as RJSFSchema[]).flatMap((left) =>
          other.map((right) => ({
            title: `${left.title}${right.title}`,
            properties: { ...left.properties, ...right.properties },
            required: [...(left.required ?? []), ...(right.required ?? [])],
          })),
        ),
      };
    };
    const ref = createFormRef();
    const formData = { p: { b: 'typed b', d: 'typed d' } };
    const { node } = createFormComponent({ ref, schema, formData, customMergeAllOf });
    const select = selectOf(node, 'root_p__oneof_select');
    expect(getSelectedOptionValue(select)).toBe('BD');
    await user.selectOptions(select, 'BC');
    expect(getSelectedOptionValue(select)).toBe('BC');

    act(() => handleOf(ref).reset());

    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('BD');
    expect(handleOf(ref).getFormData()).toEqual(formData);
  });

  // The pairs still tie where `required` doesn't tell them apart, so only the keys each declares do
  it.each([
    { case: 'neither list requires its keys', own: false, then: false },
    { case: "only the then's list requires its keys", own: false, then: true },
    { case: "only the field's own list requires its keys", own: true, then: false },
  ])(
    "shows the pair of a then's list with the field's own declaring the keys saved data holds, where $case (#5930)",
    async ({ own, then }) => {
      const option = (key: string, required: boolean): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string', default: `${key}-default` } },
        ...(required ? { required: [key] } : {}),
      });
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          p: {
            type: 'object',
            anyOf: [option('a', own), option('b', own)],
            if: true,
            then: { anyOf: [option('c', then), option('d', then)] },
          },
        },
      };
      const formData = { p: { b: 'typed b', d: 'typed d' } };
      const { node, onSubmit } = createFormComponent({ schema, formData });
      expect(getSelectedOptionValue(selectOf(node, 'root_p__anyof_select'))).toBe('B, D');
      expect(node.querySelector('#root_p_b')).toHaveValue('typed b');
      expect(node.querySelector('#root_p_d')).toHaveValue('typed d');
      await submitForm(node, user);
      expectToHaveBeenCalledWithFormData(onSubmit, formData, true);
    },
  );

  // The defaults pick for a written list ties the same way, so it must break the tie as the field does, or it fills A's
  // default and A then outscores B
  it('shows the option of a written list whose required keys saved data holds, where their properties have defaults (#5930)', () => {
    const option = (key: string): RJSFSchema => ({
      title: key.toUpperCase(),
      properties: { [key]: { type: 'string', default: `${key}-default` }, d: { type: 'string', default: 'd-default' } },
      required: [key, 'd'],
    });
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', oneOf: [option('a'), option('b')] } },
    };
    const { node } = createFormComponent({ schema, formData: { p: { b: 'typed b', d: 'typed d' } } });
    expect(getSelectedOptionValue(selectOf(node, 'root_p__oneof_select'))).toBe('B');
    expect(node.querySelector('#root_p_a')).toBeNull();
    expect(node.querySelector('#root_p_b')).toHaveValue('typed b');
  });

  // The grid's selector writes the selector property, whose value each option of the rebuilt list built from the same
  // written option shares, so switching to B picks B×C, which reads B's entry
  it('labels and switches the options of a LayoutMultiSchemaField by the uiSchema entry of the written option each was built from (#5930)', async () => {
    const schema = besideX({
      p: {
        type: 'object',
        oneOf: [
          { properties: { kind: { type: 'string', const: 'a' }, a: { type: 'string' } } },
          { properties: { kind: { type: 'string', const: 'b' }, bb: { type: 'string' }, bz: { type: 'string' } } },
        ],
        allOf: [{ oneOf: [optionC, { title: 'D', properties: { d: { type: 'string' } } }] }],
      },
    });
    const uiSchema = {
      p: {
        'ui:field': 'LayoutMultiSchemaField',
        'ui:optionsSchemaSelector': 'kind',
        oneOf: [{ 'ui:title': 'UI-A' }, { 'ui:title': 'UI-B', bz: { 'ui:initialValue': 'init' } }],
      },
    };
    const ref = createFormRef();
    const { node } = createFormComponent({ ref, schema, uiSchema, initialFormData: { p: { kind: 'a', c: 'z' } } });
    const select = node.querySelectorAll('select')[0];
    expect([...select.options].map(({ text }) => text)).toEqual(['', 'UI-A, C', 'UI-A, D', 'UI-B, C', 'UI-B, D']);

    await user.selectOptions(select, 'UI-B, C');

    expect(handleOf(ref).getFormData()).toMatchObject({ p: { kind: 'b', bz: 'init' } });
  });

  // Under `allOf: 'skipDefaults'` the fill takes only the `const` of the option a nested field's `allOf` offers, B's,
  // which only the rebuilt list matches better than A's. The form stores its pick for that list, so an edit and a reset
  // pick B too
  it('fills the const of the option it shows on every pass where its option lists sit only in allOf entries (#5930)', async () => {
    const schema = besideX({
      p: {
        type: 'object',
        allOf: [
          {
            oneOf: [
              { title: 'A', properties: { a: { type: 'string' }, c: { type: 'string' }, k: { const: 'a' } } },
              { ...splitKeysB, properties: { ...splitKeysB.properties, k: { const: 'b' } } },
            ],
          },
          { oneOf: [optionC, { title: 'D', properties: { d: { type: 'string' } } }] },
        ],
      },
    });
    await expectShownOnEveryPass(
      { schema, initialFormData: { p: { bb: 'y', c: 'z' } } },
      'root_p__oneof_select',
      'root_x',
      'B, C',
      { p: { bb: 'y', c: 'z', k: 'b' } },
      { x: 'x', p: { bb: 'y', c: 'z', k: 'b' } },
    );
  });

  // A `ui:widget` that enters a value renders the options that inherit it, not the selector, unless every option has
  // an entry of its own; here only the options built from N have one
  it('renders the selector as a select where some options a then rebuilds read no uiSchema entry (#5930)', () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        p: {
          oneOf: [
            { type: 'number', title: 'N' },
            { type: 'number', title: 'M', minimum: 0 },
          ],
          if: true,
          then: { oneOf: [{ maximum: 9 }, { maximum: 99 }] },
        },
      },
    };
    const { node } = createFormComponent({
      schema,
      uiSchema: { p: { 'ui:widget': 'updown', oneOf: [{}] } },
      initialFormData: { p: 5 },
    });
    expect(elementOf(node, '#root_p__oneof_select').tagName).toBe('SELECT');
  });

  // A list of constants follows `ui:enumOrder`, so each name is read at its option's position in the schema, before
  // the list is reordered
  it("names each option of a LayoutMultiSchemaField's rebuilt list of constants where ui:enumOrder reorders it (#5930)", () => {
    const schema = besideX({
      p: {
        oneOf: [
          { const: 'a', title: 'A' },
          { const: 'b', title: 'B' },
        ],
        allOf: [{ oneOf: [{ title: 'X' }] }],
      },
    });
    const { node } = createFormComponent({
      schema,
      uiSchema: {
        p: { 'ui:field': 'LayoutMultiSchemaField', 'ui:optionsSchemaSelector': 'kind', 'ui:enumOrder': ['b', '*'] },
      },
    });
    expect([...node.querySelectorAll('select')[0].options].map(({ text }) => text)).toEqual(['', 'B, X', 'A, X']);
  });

  // B's `then` declares `t` only for data holding `z`, so for this data `t` is an extra key B's own
  // `additionalProperties` takes
  it.each<{ name: string; field: RJSFSchema; absent: 'forbid' | 'allow'; shown: string; filled: object }>([
    { name: 'with no type', field: {}, absent: 'forbid', shown: 'B', filled: { a: 1, db: 'B', t: 2 } },
    { name: 'with no type', field: {}, absent: 'allow', shown: 'A', filled: { a: 1, da: 'A', t: 2 } },
    { name: 'typed object', field: { type: 'object' }, absent: 'forbid', shown: 'B', filled: { a: 1, db: 'B', t: 2 } },
    { name: 'typed object', field: { type: 'object' }, absent: 'allow', shown: 'B', filled: { a: 1, db: 'B', t: 2 } },
  ])(
    "fills a property $name from the option it shows on every pass where a then that doesn't apply declares the extra key, extra keys $absent (#5886)",
    async ({ field, absent, shown, filled }) => {
      const schema = besideX({
        p: {
          ...field,
          oneOf: [
            { title: 'A', type: 'object', properties: { a: { type: 'number' }, da: { type: 'string', default: 'A' } } },
            {
              title: 'B',
              type: 'object',
              properties: { a: { type: 'number' }, db: { type: 'string', default: 'B' } },
              additionalProperties: true,
              if: { required: ['z'] },
              then: { properties: { t: { type: 'string' } } },
            },
          ],
        },
      });
      await expectShownOnEveryPass(
        { schema, initialFormData: { p: { a: 1, t: 2 } }, additionalPropertiesWhenAbsent: absent },
        'root_p__oneof_select',
        'root_x',
        shown,
        { p: filled },
        { x: 'x', p: filled },
      );
    },
  );

  // An option takes the extra keys its own `additionalProperties` takes wherever it sits, and those an absent keyword
  // takes only where no object renders its own field beside it, however the option declares its properties. The fill
  // takes the defaults an `allOf` declares only under `allOf: 'populateDefaults'`
  const declaringB: { declares: string; b: RJSFSchema; defaultFormStateBehavior?: DefaultFormStateBehavior }[] = [
    { declares: 'by its own properties', b: { properties: { b: { type: 'number', default: 5 } } } },
    {
      declares: 'through an allOf',
      b: { allOf: [{ properties: { b: { type: 'number', default: 5 } } }] },
      defaultFormStateBehavior: { allOf: 'populateDefaults' },
    },
    {
      declares: 'beside an if',
      b: { properties: { b: { type: 'number', default: 5 } }, if: { required: ['z'] }, then: {} },
    },
    {
      declares: 'beside dependencies',
      b: { properties: { b: { type: 'number', default: 5 } }, dependencies: { z: {} } },
    },
  ];
  const fields: { name: string; field: RJSFSchema; absent: 'forbid' | 'allow'; shown: string; filled: object }[] = [
    { name: 'with no type', field: {}, absent: 'forbid', shown: 'B', filled: { b: 5, t: 2 } },
    { name: 'with no type', field: {}, absent: 'allow', shown: 'A', filled: { t: 2 } },
    { name: 'typed object', field: { type: 'object' }, absent: 'forbid', shown: 'B', filled: { b: 5, t: 2 } },
    { name: 'typed object', field: { type: 'object' }, absent: 'allow', shown: 'B', filled: { b: 5, t: 2 } },
    {
      name: 'with properties',
      field: { properties: { k: { type: 'string' } } },
      absent: 'forbid',
      shown: 'B',
      filled: { b: 5, t: 2 },
    },
    {
      name: 'with properties',
      field: { properties: { k: { type: 'string' } } },
      absent: 'allow',
      shown: 'B',
      filled: { b: 5, t: 2 },
    },
  ];
  it.each(fields.flatMap((field) => declaringB.map((declaring) => ({ ...field, ...declaring }))))(
    'fills a property $name offering options from the option it shows on every pass, extra keys $absent, B declaring b $declares (#5886)',
    async ({ field, absent, b, defaultFormStateBehavior, shown, filled }) => {
      const schema = besideX({
        p: { ...field, oneOf: [optionA, { title: 'B', type: 'object', ...b, additionalProperties: true }] },
      });
      await expectShownOnEveryPass(
        { schema, initialFormData: { p: { t: 2 } }, additionalPropertiesWhenAbsent: absent, defaultFormStateBehavior },
        'root_p__oneof_select',
        'root_x',
        shown,
        { p: filled },
        { x: 'x', p: filled },
      );
    },
  );
});

describe('omitting extra data', () => {
  it('omits the data the shown option has no field for', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          anyOf: [
            { title: 'A', type: 'object', properties: { a: { type: 'string' } } },
            { title: 'B', type: 'object', properties: { b: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onSubmit } = createFormComponent({
      schema,
      fields: { AnyOfField: FirstOrSecond },
      initialFormData: { thing: { b: 'v' } },
      omitExtraData: true,
    });
    await user.click(elementOf(node, '#switch'));

    await submitForm(node, user);

    // Without `b`, `thing` is an optional object holding nothing, which omitting prunes as well
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ formData: {} }), expect.anything());
  });
  it('keeps the data of the option the form shows where the option matches it only once retrieved for it', async () => {
    const kind = { type: 'string' } as const;
    const schema: RJSFSchema = {
      anyOf: [
        {
          title: 'A',
          type: 'object',
          properties: { kind },
          if: { properties: { kind: { const: 'a' } } },
          then: { properties: { n: { type: 'number' }, extra: { type: 'string' } } },
        },
        { title: 'B', type: 'object', properties: { kind, n: { type: 'number' } } },
      ],
    };
    const formData = { kind: 'a', n: 1, extra: 'x' };
    const { node, onSubmit } = createFormComponent({ schema, initialFormData: formData, omitExtraData: true });
    expect(getSelectedOptionValue(selectOf(node, 'root__anyof_select'))).toBe('A');

    await submitForm(node, user);

    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ formData }), expect.anything());
  });
  it('keeps the data of a field that shows a false option, which it renders as any value', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: {
        other: { type: 'string' },
        thing: { oneOf: [false, { title: 'Object', type: 'object', properties: { a: { type: 'string' } } }] },
      },
    };
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { thing: { a: 1 } },
      omitExtraData: true,
      liveOmit: 'onChange',
    });
    expect(selectOf(node, 'root_thing__oneof_select')).toHaveValue('0');

    await user.type(elementOf(node, '#root_other'), 'x');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { other: 'x', thing: { a: 1 } } }),
      'root_other',
    );
  });
});

describe('a condition swapped inside the selected option', () => {
  const cfgFor = (name: string): RJSFSchema => ({
    type: 'object',
    default: { name },
    properties: { name: { type: 'string' } },
  });
  const optionWithDependency: RJSFSchema = {
    title: 'X',
    type: 'object',
    properties: { mode: { type: 'string', enum: ['a', 'b'], default: 'a' } },
    dependencies: {
      mode: {
        oneOf: [
          { properties: { mode: { const: 'a' }, cfg: cfgFor('a') } },
          { properties: { mode: { const: 'b' }, cfg: cfgFor('b') } },
        ],
      },
    },
  };
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      thing: {
        oneOf: [optionWithDependency, { title: 'Y', type: 'object', properties: { other: { type: 'string' } } }],
      },
    },
  };

  it("replaces the old branch's default with the new branch's (#5465)", async () => {
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { thing: { mode: 'a', cfg: { name: 'a' } } },
    });

    await user.selectOptions(selectOf(node, 'root_thing_mode'), 'b');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { thing: { mode: 'b', cfg: { name: 'b' } } } }),
      'root_thing_mode',
    );
  });

  it('keeps a value the user edited away from the old default', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      initialFormData: { thing: { mode: 'a', cfg: { name: 'a' } } },
    });
    await user.clear(elementOf(node, '#root_thing_cfg_name'));
    await user.type(elementOf(node, '#root_thing_cfg_name'), 'mine');

    await user.selectOptions(selectOf(node, 'root_thing_mode'), 'b');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { thing: { mode: 'b', cfg: { name: 'mine' } } } }),
      'root_thing_mode',
    );
  });

  it('reads the option the user selected, not the one the data matches best (#5465)', async () => {
    const shared: RJSFSchema = { type: 'object', properties: { mode: { type: 'string', enum: ['a', 'b'] } } };
    const selected: RJSFSchema = {
      ...optionWithDependency,
      title: 'Z',
      properties: { mode: { type: 'string', enum: ['a', 'b'] } },
    };
    const { node, onChange } = createFormComponent({
      schema: { type: 'object', properties: { thing: { anyOf: [{ title: 'W', ...shared }, selected] } } },
      initialFormData: { thing: { mode: 'a' } },
    });
    await user.selectOptions(selectOf(node, 'root_thing__anyof_select'), 'Z');

    await user.selectOptions(selectOf(node, 'root_thing_mode'), 'b');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { thing: { mode: 'b', cfg: { name: 'b' } } } }),
      'root_thing_mode',
    );
  });
});

describe('cycle expansion as form state', () => {
  const schema: RJSFSchema = {
    definitions: {
      node: { type: 'object', properties: { name: { type: 'string' }, child: { $ref: '#/definitions/node' } } },
    },
    type: 'array',
    items: { $ref: '#/definitions/node' },
  };

  it('keeps an expansion when the field mounts again, and moves it with the array item', async () => {
    const { node, rerender } = createFormComponent({ schema, initialFormData: [{ name: 'a' }, { name: 'b' }] });
    await user.click(elementOf(node, '#root_0_child__expand'));
    expect(node.querySelector('#root_0_child_name')).toBeInTheDocument();

    rerender({ schema, uiSchema: { items: { 'ui:field': () => null } } });
    rerender({ schema, uiSchema: {} });
    expect(node.querySelector('#root_0_child_name')).toBeInTheDocument();

    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(node.querySelector('#root_0_child__expand')).toBeInTheDocument();
    expect(node.querySelector('#root_1_child_name')).toBeInTheDocument();
  });

  it('keeps an expansion on its array item when transformChange refuses the reorder', async () => {
    const { node } = createFormComponent({
      schema,
      initialFormData: [{ name: 'a' }, { name: 'b' }],
      transformChange: (_next, previous) => previous,
    });
    await user.click(elementOf(node, '#root_0_child__expand'));

    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(node.querySelector('#root_0_name')).toHaveValue('a');
    expect(node.querySelector('#root_0_child_name')).toBeInTheDocument();
    expect(node.querySelector('#root_1_child__expand')).toBeInTheDocument();
  });

  it('keeps an expansion on the item transformChange leaves where it was when it rewrites a reorder', async () => {
    let rewrites = false;
    const { node } = createFormComponent({
      schema,
      initialFormData: [{ name: 'a' }, { name: 'b' }],
      transformChange: (next, previous) =>
        rewrites && Array.isArray(previous) ? [previous[0], { ...previous[1], name: 'b!' }] : next,
    });
    await user.click(elementOf(node, '#root_0_child__expand'));
    rewrites = true;

    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(node.querySelector('#root_0_name')).toHaveValue('a');
    expect(node.querySelector('#root_0_child_name')).toBeInTheDocument();
    expect(node.querySelector('#root_1_child__expand')).toBeInTheDocument();
  });

  it('moves an expansion with its array item on a reorder of items holding equal data', async () => {
    const { node } = createFormComponent({ schema, initialFormData: [{ name: 'a' }, { name: 'a' }] });
    await user.click(elementOf(node, '#root_0_child__expand'));

    await user.click(node.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(node.querySelector('#root_0_child__expand')).toBeInTheDocument();
    expect(node.querySelector('#root_1_child_name')).toBeInTheDocument();
  });

  it('keeps an expansion through a reset', async () => {
    const ref = createFormRef();
    const { node } = createFormComponent({ ref, schema, initialFormData: [{ name: 'a' }] });
    await user.click(elementOf(node, '#root_0_child__expand'));

    act(() => handleOf(ref).reset());

    expect(node.querySelector('#root_0_child_name')).toBeInTheDocument();
  });
});

function getSelected(select: HTMLSelectElement) {
  return select.selectedOptions[0]?.textContent;
}

describe('the option of its own a custom OneOfField shows in place of one it hides (#6030)', () => {
  /** Shows `own` in place of `thing`'s first option, A, leaving any other list as it is */
  const inPlaceOf = (own: RJSFSchema) =>
    function InPlace(props: FieldProps & { options: RJSFSchema[] }) {
      const options = useMemo(
        () => (props.options[0]?.title === 'A' ? [own, ...props.options.slice(1)] : props.options),
        [props.options],
      );
      return <MultiSchemaField {...props} options={options} />;
    };
  const schemaWith = (x: RJSFSchema): RJSFSchema => ({
    type: 'object',
    properties: {
      thing: {
        type: 'object',
        oneOf: [
          { title: 'A', properties: { x } },
          { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
        ],
      },
    },
  });
  // A parent that sends every change below it as its own value whole
  function SendingWhole(props: FieldProps) {
    const { ObjectField } = props.registry.fields;
    const onChange: FieldProps['onChange'] = (value, fieldPath, ...rest) => {
      const whole = structuredClone(props.formData ?? {});
      setByPath(whole, fieldPathToList(fieldPath), value);
      props.onChange(whole, ROOT_FIELD_PATH, ...rest);
    };
    return <ObjectField {...props} onChange={onChange} />;
  }
  // A list of objects declaring `p`, which a default fills, or `q`, which none does
  const rows = (key: 'p' | 'q'): RJSFSchema => ({
    type: 'array',
    items: { type: 'object', properties: { [key]: { type: 'string', ...(key === 'p' && { default: 'dp' }) } } },
  });
  // X shown in A's place, each declaring a list `t` of its own
  const withListOf = (hidden: RJSFSchema, shown: RJSFSchema): { schema: RJSFSchema; fields: RegistryFieldsType } => ({
    schema: {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { t: hidden } },
            { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
          ],
        },
      },
    },
    fields: { OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string' }, t: shown } }) },
  });
  const schema = schemaWith({ type: 'string', default: 'dx' });
  const OneOfField = inPlaceOf({ title: 'X', properties: { e: { type: 'string' } } });

  it('fills none of the hidden option’s defaults once the user edits the option shown', async () => {
    const { node, onChange } = createFormComponent({ schema, fields: { OneOfField }, formData: { thing: {} } });

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'abc' } });
  });

  it('keeps the data loaded under a key only the hidden option declares once the user edits the option shown', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField },
      formData: { thing: { e: 'q', x: 'saved', extra: 'k' } },
    });

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'qabc', x: 'saved', extra: 'k' } });
  });

  it('keeps the data loaded under a key the option shown declares with another type than the hidden one', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      fields: {
        OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string' }, x: { type: 'number' } } }),
      },
      formData: { thing: { x: 'saved' } },
    });

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'abc', x: 'saved' } });
  });

  it.each([
    [
      'loaded data sits beside them',
      { addr: { city: 's' } },
      '#root_thing_e',
      { e: 'a', addr: { city: 's', kind: 'x' } },
    ],
    ['the edit is made beside them', {}, '#root_thing_addr_city', { addr: { city: 'a', kind: 'x' } }],
  ])(
    'refills what the hidden option filled in an object both options declare where %s',
    async (_where, thing, at, expected) => {
      const addr = (kind: string, more: RJSFSchema['properties'] = {}): RJSFSchema => ({
        type: 'object',
        properties: { kind: { type: 'string', const: kind }, city: { type: 'string' }, ...more },
        required: ['kind'],
      });
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            thing: {
              type: 'object',
              oneOf: [
                { title: 'A', properties: { addr: addr('a', { zip: { type: 'string', default: 'dz' } }) } },
                { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
              ],
            },
          },
        },
        fields: { OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string' }, addr: addr('x') } }) },
        formData: { thing },
      });

      await user.type(elementOf(node, at), 'a');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: expected });
    },
  );

  it.each<[string, RJSFSchema, RJSFSchema, unknown, string, object]>([
    ['an item', rows('p'), rows('q'), [{}], '#root_thing_e', { e: 'a', t: [{}] }],
    ['the item edited', rows('p'), rows('q'), [{}], '#root_thing_t_0_q', { t: [{ q: 'a' }] }],
    [
      'an item beside one holding its own value',
      rows('p'),
      rows('q'),
      [{ p: 'mine' }, {}],
      '#root_thing_e',
      { e: 'a', t: [{ p: 'mine' }, {}] },
    ],
    [
      'a list inside an item',
      { type: 'array', items: { type: 'object', properties: { s: rows('p') } } },
      { type: 'array', items: { type: 'object', properties: { s: rows('q') } } },
      [{ s: [{}] }],
      '#root_thing_e',
      { e: 'a', t: [{ s: [{}] }] },
    ],
    [
      'a list of lists',
      { type: 'array', items: rows('p') },
      { type: 'array', items: rows('q') },
      [[{}]],
      '#root_thing_e',
      { e: 'a', t: [[{}]] },
    ],
    [
      'more items than the option shown takes',
      rows('p'),
      { ...rows('q'), maxItems: 1 },
      [{}, { p: 'mine' }],
      '#root_thing_e',
      { e: 'a', t: [{}, { p: 'mine' }] },
    ],
    [
      'plain values equal to the hidden option’s item default',
      { type: 'array', items: { type: 'string', default: 'd' } },
      { type: 'array', items: { type: 'string', default: 'n' } },
      ['d', 'z'],
      '#root_thing_e',
      { e: 'a', t: ['d', 'z'] },
    ],
    [
      'plain values the option shown can’t hold',
      { type: 'array', items: { type: 'string', default: 'd' } },
      { type: 'array', items: { type: 'number' } },
      ['d', 'z'],
      '#root_thing_e',
      { e: 'a', t: ['d', 'z'] },
    ],
    [
      'items past a tuple the option shown closes',
      rows('p'),
      { type: 'array', items: [{ type: 'object', properties: { q: { type: 'string' } } }], additionalItems: false },
      [{}, { p: 'mine' }],
      '#root_thing_e',
      { e: 'a', t: [{}, { p: 'mine' }] },
    ],
    [
      'an item the hidden option fills by another value it holds',
      {
        type: 'array',
        items: {
          type: 'object',
          properties: { k: { type: 'string' } },
          if: { properties: { k: { const: 'a' } }, required: ['k'] },
          then: { properties: { p: { type: 'string', default: 'dp' } } },
        },
      },
      { type: 'array', items: { type: 'object', properties: { k: { type: 'string' } } } },
      [{ k: 'a' }],
      '#root_thing_e',
      { e: 'a', t: [{ k: 'a' }] },
    ],
  ])(
    'drops what the hidden option filled in a loaded array both options declare, and keeps its items, for %s',
    async (_what, hidden, shown, t, at, expected) => {
      const { node, onChange } = createFormComponent({
        ...withListOf(hidden, shown),
        formData: { thing: { t } },
      });

      await user.type(elementOf(node, at), 'a');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: expected });
    },
  );

  it('drops the items the hidden option’s default filled that the option shown can’t hold when the user edits one', async () => {
    const { node, onChange } = createFormComponent({
      ...withListOf(
        { type: 'array', items: { type: 'string' }, default: ['d', 'z'] },
        { type: 'array', items: { type: 'number' } },
      ),
      formData: { thing: {} },
    });

    await user.type(elementOf(node, '#root_thing_t_0'), '1');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { t: ['d1'] } });
  });

  it('keeps what the form loaded in a row and in the copy the user makes of it as the first edit', async () => {
    const { node, onChange } = createFormComponent({
      ...withListOf(rows('p'), rows('q')),
      uiSchema: { thing: { t: { 'ui:copyable': true } } },
      formData: { thing: { t: [{ p: 'mine', q: 'r' }] } },
    });

    await user.click(elementOf(node, '.rjsf-array-item-copy'));

    const row = { p: 'mine', q: 'r' };
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { t: [row, row] } });
  });

  it.each<[string, RJSFSchema, object, object[]]>([
    ['a loaded list', rows('p'), { t: [{}] }, [{}]],
    ['a list the hidden option filled', { ...rows('p'), default: [{ p: 'a' }] }, {}, [{}]],
  ])('keeps all of a row a custom field adds to %s as the first edit', async (_what, hidden, thing, kept) => {
    const row = { p: 'mine', q: 'r' };
    const Adding = ({ formData, fieldPath, onChange }: FieldProps) => (
      <button type='button' id='add' onClick={() => onChange([...(formData as object[]), row], fieldPath)}>
        Add
      </button>
    );
    const { node, onChange } = createFormComponent({
      ...withListOf(hidden, rows('q')),
      uiSchema: { thing: { t: { 'ui:field': Adding } } },
      formData: { thing },
    });

    await user.click(elementOf(node, '#add'));

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { t: [...kept, row] } });
  });

  it('drops what the hidden option filled in a row it filled whole and in the copy the user makes of it', async () => {
    const { node, onChange } = createFormComponent({
      ...withListOf({ ...rows('p'), default: [{ p: 'a' }] }, rows('q')),
      uiSchema: { thing: { t: { 'ui:copyable': true } } },
      formData: { thing: {} },
    });

    await user.click(elementOf(node, '.rjsf-array-item-copy'));

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { t: [{}, {}] } });
  });

  it('drops the hidden option’s defaults where a parent hands the field data of its own', async () => {
    function FillingIn(props: FieldProps) {
      const { ObjectField } = props.registry.fields;
      const thing: unknown = isPlainObject(props.formData) ? props.formData.thing : undefined;
      const formData = useMemo(() => ({ thing: { note: '', ...(isPlainObject(thing) && thing) } }), [thing]);
      return <ObjectField {...props} formData={formData} />;
    }
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: { 'ui:field': FillingIn },
      fields: { OneOfField },
      formData: { thing: {} },
    });

    await user.type(elementOf(node, '#root_thing_e'), 'a');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'a' } });
  });

  it('drops the hidden option’s defaults where a change made in the same event refilled the field', async () => {
    const changeE = vi.fn();
    const E = ({ fieldPath, onChange }: FieldProps) => {
      changeE.mockImplementation(() => onChange('b', fieldPath));
      return null;
    };
    const ChangingBoth = (props: FieldProps) => {
      const { ObjectField } = props.registry.fields;
      const changeBoth = () => {
        props.onChange('z', toFieldPath('other'));
        changeE();
      };
      return (
        <>
          <button type='button' id='both' onClick={changeBoth}>
            Both
          </button>
          <ObjectField {...props} />
        </>
      );
    };
    const { node, onChange } = createFormComponent({
      schema: {
        ...schema,
        properties: { ...schema.properties, other: { type: 'string' } },
        if: { properties: { other: { const: 'z' } }, required: ['other'] },
        then: { properties: { thing: { properties: { w: { type: 'string', default: 'dw' } } } } },
      },
      uiSchema: { 'ui:field': ChangingBoth, thing: { e: { 'ui:field': E } } },
      fields: { OneOfField },
      formData: { thing: {} },
    });

    await user.click(elementOf(node, '#both'));

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'b', w: 'dw' }, other: 'z' });
  });

  it.each<[string, RJSFSchema, unknown, object[]]>([
    [
      'a condition fills one item by another',
      {
        type: 'object',
        properties: { s: { type: 'array', items: { type: 'object', properties: { p: { type: 'string' } } } } },
        if: { properties: { s: { contains: { properties: { p: { const: 'x' } }, required: ['p'] } } } },
        then: { properties: { s: { items: { properties: { p: { default: 'dp' } } } } } },
      },
      [{ s: [{ p: 'x' }, {}] }],
      [{ s: [{ p: 'x' }, {}] }],
    ],
    ...Object.entries<(reading: RJSFSchema) => RJSFSchema>({
      'in the branch of another': (reading) => ({ if: { required: ['s'] }, then: reading }),
      'in an allOf': (reading) => ({ allOf: [reading] }),
      'in a dependency': (reading) => ({ dependencies: { s: reading } }),
      'that negates one': ({ if: condition, then }) => ({ if: { not: { not: condition } }, then }),
      'by an allOf of its own': ({ if: condition, then }) => ({ if: { allOf: [condition as RJSFSchema] }, then }),
      'by a pattern': ({ if: condition, then }) => ({
        if: { patternProperties: { '^s$': (condition as RJSFSchema).properties?.s as RJSFSchema } },
        then,
      }),
    }).map<[string, RJSFSchema, unknown, object[]]>(([how, wrap]) => [
      `a condition ${how} fills one item by another`,
      {
        type: 'object',
        properties: { s: { type: 'array', items: { type: 'object', properties: { p: { type: 'string' } } } } },
        ...wrap({
          if: { properties: { s: { contains: { properties: { p: { const: 'x' } }, required: ['p'] } } } },
          then: { properties: { s: { items: { properties: { p: { default: 'dp' } } } } } },
        }),
      },
      [{ s: [{ p: 'x' }, {}] }],
      [{ s: [{ p: 'x' }, {}] }],
    ]),
    [
      'the items show options of their own',
      {
        type: 'object',
        oneOf: ['a', 'b'].map((k) => ({
          title: k,
          properties: {
            s: {
              type: 'array',
              items: {
                type: 'object',
                properties: { k: { type: 'string', enum: [k] }, p: { type: 'string', default: `d${k}` } },
                required: ['k'],
              },
            },
          },
        })),
      },
      [{ s: [{ k: 'a' }] }, { s: [{ k: 'b' }] }],
      [{ s: [{ k: 'a' }] }, { s: [{ k: 'b' }] }],
    ],
  ])(
    'drops what the hidden option filled in the lists of a loaded list where %s',
    async (_what, items, t, expected) => {
      const shownItem: RJSFSchema = {
        type: 'object',
        properties: { s: { type: 'array', items: { type: 'object', properties: { k: { type: 'string' } } } } },
      };
      const { node, onChange } = createFormComponent({
        ...withListOf({ type: 'array', items }, { type: 'array', items: shownItem }),
        formData: { thing: { t } },
      });

      await user.type(elementOf(node, '#root_thing_e'), 'a');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'a', t: expected } });
    },
  );

  it.each<[string, RJSFSchema]>([
    ['without a condition above it', {}],
    [
      'with a condition above it that reads another field',
      { if: { properties: { z: { const: 'k' } }, required: ['z'] } },
    ],
    ['with a dependency above it', { dependencies: { z: { properties: { w: { type: 'string' } } } } }],
  ])('fills the form no more often for more rows of a loaded list that hold lists %s', async (_what, above) => {
    const schemaUtils: object = Object.getPrototypeOf(createSchemaUtils({ validator: customizeValidator() }, {}));
    const fill = vi.spyOn(schemaUtils as ReturnType<typeof createSchemaUtils>, 'getDefaultFormState');
    const fillsFor = async (count: number) => {
      const list = (inner: RJSFSchema): RJSFSchema => ({
        type: 'array',
        items: { type: 'object', properties: { s: inner } },
      });
      const { schema: listSchema, fields } = withListOf(list(rows('p')), list(rows('q')));
      const { node, unmount } = createFormComponent({
        schema: { ...listSchema, ...above },
        fields,
        // Renders no row, so only the form fills
        uiSchema: { thing: { t: { 'ui:field': () => null } } },
        formData: { thing: { t: Array.from({ length: count }, () => ({ s: [{}] })) } },
      });
      fill.mockClear();
      await user.type(elementOf(node, '#root_thing_e'), 'a');
      unmount();
      // The walk also asks for the default of each field alone
      return fill.mock.calls.filter(([schema]) => schema.properties?.thing).length;
    };

    try {
      const fills = await fillsFor(3);
      expect(fills).toBeGreaterThan(0);
      expect(await fillsFor(12)).toBe(fills);
    } finally {
      fill.mockRestore();
    }
  });

  it.each<[string, (choices: RJSFSchema) => RJSFSchema, unknown, unknown]>([
    ['an object', (choices) => choices, { k: '2' }, { k: '2' }],
    ['an object holding its own value', (choices) => choices, { k: '2', p: 'mine' }, { k: '2', p: 'mine' }],
    [
      'the items of a list',
      (choices) => ({ type: 'array', items: choices }),
      [{ k: '1' }, { k: '2' }, { k: '2', p: 'mine' }],
      [{ k: '1' }, { k: '2' }, { k: '2', p: 'mine' }],
    ],
  ])('drops what the hidden option filled by the choice shown in %s', async (_what, wrap, t, expected) => {
    const choices: RJSFSchema = {
      type: 'object',
      oneOf: ['1', '2'].map((k) => ({
        title: k,
        properties: { k: { type: 'string', enum: [k] }, p: { type: 'string', default: `p${k}` } },
        required: ['k'],
      })),
    };
    const { node, onChange } = createFormComponent({
      ...withListOf(wrap(choices), wrap({ type: 'object', properties: { k: { type: 'string' } } })),
      formData: { thing: { t } },
    });

    await user.type(elementOf(node, '#root_thing_e'), 'a');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'a', t: expected } });
  });

  it('drops what the hidden option filled in list items whose choices are told apart by what it filled', async () => {
    const items: RJSFSchema = {
      type: 'object',
      oneOf: ['a', 'b'].map((p) => ({
        title: p,
        properties: { p: { type: 'string', enum: [p], default: p } },
        required: ['p'],
      })),
    };
    const { node, onChange } = createFormComponent({
      ...withListOf({ type: 'array', items }, rows('q')),
      formData: { thing: { t: [{ p: 'a' }, { p: 'mine' }, { p: 'b' }] } },
    });

    await user.type(elementOf(node, '#root_thing_e'), 'a');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'a', t: [{}, { p: 'mine' }, {}] } });
  });

  it('drops what the hidden option fills by another value the data holds', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: {
            type: 'object',
            oneOf: [
              {
                title: 'A',
                properties: { k: { type: 'string' } },
                if: { properties: { k: { const: 'a' } }, required: ['k'] },
                then: { properties: { p: { type: 'string', default: 'dp' }, s: { type: 'string', default: 'ds' } } },
              },
              { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
            ],
          },
        },
      },
      fields: {
        OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string' }, k: { type: 'string' } } }),
      },
      formData: { thing: { k: 'a', s: 'saved' } },
    });

    await user.type(elementOf(node, '#root_thing_e'), 'b');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'b', k: 'a', s: 'saved' } });
  });

  describe('where a condition of the hidden option reads a value the data holds', () => {
    const kinds: RJSFSchema = { type: 'object', properties: { kind: { type: 'string' } } };
    const filling: RJSFSchema = {
      ...kinds,
      properties: { ...kinds.properties, p: { type: 'string' } },
      if: { properties: { kind: { const: 'a' } } },
      then: { properties: { p: { default: 'dp' } } },
    };
    const otherwise: RJSFSchema = { ...filling, else: { properties: { p: { default: 'other' } } } };

    it.each<[string, RJSFSchema, object, object]>([
      [
        'keeps a saved value equal to a default it wouldn’t fill',
        filling,
        { kind: 'b', p: 'dp' },
        { kind: 'b', p: 'dp' },
      ],
      [
        'keeps a saved value equal to the other branch’s default',
        otherwise,
        { kind: 'b', p: 'dp' },
        { kind: 'b', p: 'dp' },
      ],
      ['drops the default it fills for that value', filling, { kind: 'a' }, { kind: 'a' }],
      ['drops the other branch’s default it fills for that value', otherwise, { kind: 'b' }, { kind: 'b' }],
      ['drops the default it fills where the data holds no such value', filling, {}, {}],
    ])('%s, in the field, an object and a list item', async (_what, hidden, loaded, kept) => {
      const list = (items: RJSFSchema): RJSFSchema => ({ type: 'array', items });
      const { node, onChange } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            thing: {
              type: 'object',
              oneOf: [
                { title: 'A', ...hidden, properties: { ...hidden.properties, o: hidden, t: list(hidden) } },
                { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
              ],
            },
          },
        },
        fields: {
          OneOfField: inPlaceOf({
            title: 'X',
            properties: { e: { type: 'string' }, ...kinds.properties, o: kinds, t: list(kinds) },
          }),
        },
        formData: { thing: { ...loaded, o: loaded, t: [loaded, { kind: 'a', p: 'dp' }] } },
      });

      await user.type(elementOf(node, '#root_thing_e'), 'a');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({
        thing: { e: 'a', ...kept, o: kept, t: [kept, { kind: 'a' }] },
      });
    });
  });

  describe('where a parent changes the items of an array in its own value', () => {
    const choices = (key: string): RJSFSchema => ({
      type: 'object',
      oneOf: [1, 2, 3].map((n) => ({ title: `${key}${n}`, properties: { v: { type: 'string' } } })),
    });
    const tuple: RJSFSchema = { type: 'array', items: [choices('a'), choices('b')] };
    const withRest: RJSFSchema = { ...tuple, additionalItems: choices('c') };
    const prefixTuple: RJSFSchema = { type: 'array', prefixItems: [choices('a'), choices('b')] };
    const pq = [{ v: 'p' }, { v: 'q' }];
    type Change = (list: unknown[]) => unknown[];
    const swap: Change = ([first, second, ...rest]) => [second, first, ...rest];
    const draft2020 = { validator: customizeValidator({ AjvClass: Ajv2020 }) };

    // `picked` is the option picked at each select beside the items, `expected` what each select shows after the change
    const cases: {
      what: string;
      list: RJSFSchema;
      data?: unknown[];
      change?: Change;
      picked?: string[];
      expected: string[];
      props?: object;
    }[] = [
      { what: 'a tuple whose values it swaps', list: tuple, expected: ['1', '2'] },
      {
        what: 'a tuple of equal items whose values it swaps',
        list: { type: 'array', items: [choices('a'), choices('a')] },
        expected: ['1', '2'],
      },
      {
        what: 'a tuple it copies one value of and changes another',
        list: tuple,
        change: ([, second]) => [second, { v: 'new' }],
        expected: ['1', '2'],
      },
      {
        what: 'a tuple it removes the first value of',
        list: tuple,
        change: ([, second]) => [second],
        expected: ['1'],
      },
      {
        what: 'a tuple with items past it whose fixed values it swaps',
        list: withRest,
        data: [...pq, { v: 'r' }],
        picked: ['1', '2', '1'],
        expected: ['1', '2', '1'],
      },
      {
        what: 'a tuple with items past it whose values past it it swaps',
        list: withRest,
        data: [...pq, { v: 'r' }, { v: 's' }],
        change: ([first, second, third, fourth]) => [first, second, fourth, third],
        picked: ['1', '2', '1', '2'],
        expected: ['1', '2', '1', '2'],
      },
      {
        what: 'a prefixItems tuple whose values it swaps',
        list: prefixTuple,
        expected: ['1', '2'],
        props: draft2020,
      },
      {
        what: 'a tuple a $ref names whose values it swaps',
        list: { $ref: '#/definitions/tuple' },
        expected: ['1', '2'],
      },
      {
        what: 'a tuple an allOf declares whose values it swaps',
        list: { allOf: [tuple] },
        expected: ['1', '2'],
      },
      {
        what: 'a tuple a then declares whose values it swaps',
        list: { type: 'array', if: { minItems: 1 }, then: { items: tuple.items } },
        expected: ['1', '2'],
      },
      {
        what: 'a tuple that is an item of a list whose values it swaps',
        list: { type: 'array', items: tuple },
        data: [pq],
        change: ([inner]) => [swap(inner as unknown[])],
        expected: ['1', '2'],
      },
      {
        what: 'a list whose values it swaps',
        list: { type: 'array', items: choices('a') },
        expected: ['2', '1'],
      },
      {
        what: 'a list that is an item of a tuple whose values it swaps',
        list: { type: 'array', items: [{ type: 'array', items: choices('a') }] },
        data: [pq],
        change: ([inner]) => [swap(inner as unknown[])],
        expected: ['2', '1'],
      },
    ];
    const optionCases: typeof cases = [
      {
        what: 'a tuple a listed option holds whose values it swaps',
        list: {
          oneOf: [
            { title: 'Tuple', ...tuple },
            { title: 'Text', type: 'string' },
          ],
        },
        expected: ['0', '1', '2'],
      },
      {
        what: 'a tuple a custom field’s own option holds whose values it swaps',
        list: {
          oneOf: [
            { title: 'A', type: 'array', items: choices('a') },
            { title: 'B', type: 'string' },
          ],
        },
        expected: ['0', '1', '2'],
        props: { fields: { OneOfField: inPlaceOf({ title: 'X', ...tuple }) } },
      },
      {
        what: 'a list a custom field’s own option holds in place of a tuple whose values it swaps',
        list: {
          oneOf: [
            { title: 'A', ...tuple },
            { title: 'B', type: 'string' },
          ],
        },
        expected: ['0', '2', '1'],
        props: { fields: { OneOfField: inPlaceOf({ title: 'X', type: 'array', items: choices('x') }) } },
      },
      ...Object.entries<RJSFSchema>({
        'names by $ref': { $ref: '#/definitions/tuple' },
        'declares in an allOf': { allOf: [tuple] },
      }).map(([how, own]) => ({
        what: `a tuple a custom field’s own option ${how} whose values it swaps`,
        list: {
          oneOf: [
            { title: 'A', type: 'array', items: choices('a') },
            { title: 'B', type: 'string' },
          ],
        } satisfies RJSFSchema,
        expected: ['0', '1', '2'],
        props: { fields: { OneOfField: inPlaceOf({ title: 'X', ...own }) } },
      })),
      {
        what: 'a tuple an option of a listed option holds whose values it swaps',
        list: {
          oneOf: [
            {
              title: 'Outer',
              oneOf: [
                { title: 'Tuple', ...tuple },
                { title: 'Text', type: 'string' },
              ],
            },
            { title: 'Number', type: 'number' },
          ],
        },
        expected: ['0', '0', '1', '2'],
      },
    ];
    it.each([...cases, ...optionCases])(
      'keeps the options shown at the indexes of a tuple, and on the items of a list, in $what',
      async ({ list, data = pq, change = swap, picked = ['1', '2'], expected, props }) => {
        function Changing({ formData, onChange, ...rest }: FieldProps<{ list: unknown[] }>) {
          const { ObjectField } = rest.registry.fields;
          const send = () => onChange({ list: change(formData?.list ?? []) }, ROOT_FIELD_PATH);
          return (
            <>
              <ObjectField {...rest} formData={formData} onChange={onChange} />
              <button type='button' className='change' onClick={send}>
                Change
              </button>
            </>
          );
        }
        const { node } = createFormComponent({
          schema: { type: 'object', definitions: { tuple }, properties: { list } },
          uiSchema: { 'ui:field': Changing },
          formData: { list: data },
          ...props,
        });
        const selects = () => Array.from(node.querySelectorAll('select'));
        const before = selects().length - picked.length;
        await picked.reduce(
          (done, option, index) => done.then(() => user.selectOptions(selects()[before + index], option)),
          Promise.resolve(),
        );
        expect(
          selects()
            .slice(before)
            .map(({ value }) => value),
        ).toEqual(picked);

        await user.click(elementOf(node, '.change'));

        expect(selects().map(({ value }) => value)).toEqual(expected);
      },
    );
  });

  it('drops the hidden option’s defaults where a parent sends an edit that makes an item equal a later one', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: { list: { type: 'array', items: schema.properties?.thing as RJSFSchema } },
      },
      uiSchema: { 'ui:field': SendingWhole },
      fields: { OneOfField },
      formData: { list: [{ e: 'q' }, { e: 'qa' }] },
    });

    await user.type(elementOf(node, '#root_list_0_e'), 'a');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ list: [{ e: 'qa' }, { e: 'qa', x: 'dx' }] });
  });

  it.each<[string, object, object]>([
    ['', {}, {}],
    [
      ' and the form rewrote data elsewhere',
      { transformChange: (next: unknown) => (isPlainObject(next) ? { ...next, stamp: 1 } : next) },
      { stamp: 1 },
    ],
  ])(
    'drops the hidden option’s defaults on the next edit inside the field where a change outside it refilled it after a parent dropped the first%s',
    async (_what, props, rewritten) => {
      let dropped = false;
      function DroppingFirst(props: FieldProps) {
        const { ObjectField } = props.registry.fields;
        const onChange: FieldProps['onChange'] = (value, fieldPath, ...rest) => {
          if (!dropped && fieldPath.startsWith('thing')) {
            dropped = true;
            return;
          }
          props.onChange(value, fieldPath, ...rest);
        };
        return <ObjectField {...props} onChange={onChange} />;
      }
      const { node, onChange } = createFormComponent({
        schema: {
          ...schema,
          properties: { ...schema.properties, other: { type: 'string' } },
          if: { properties: { other: { const: 'z' } }, required: ['other'] },
          then: { properties: { thing: { properties: { w: { type: 'string', default: 'dw' } } } } },
        },
        ...props,
        uiSchema: { 'ui:field': DroppingFirst },
        fields: { OneOfField },
        formData: { thing: {} },
      });
      await user.type(elementOf(node, '#root_thing_e'), 'a');
      expect(dropped).toBe(true);
      await user.type(elementOf(node, '#root_other'), 'z');

      await user.type(elementOf(node, '#root_thing_e'), 'b');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'b', w: 'dw' }, other: 'z', ...rewritten });
    },
  );

  it('judges no edit outside the field as a switch from the hidden option where a parent dropped the edit that learned the option, but the next edit inside it', async () => {
    // Drops the first change below `thing`, after `SchemaField` learned the option the edit was made in
    let dropped = false;
    function DroppingFirst(props: FieldProps) {
      const { ObjectField } = props.registry.fields;
      const onChange: FieldProps['onChange'] = (value, fieldPath, ...rest) => {
        if (!dropped && fieldPath.startsWith('thing')) {
          dropped = true;
          return;
        }
        props.onChange(value, fieldPath, ...rest);
      };
      return <ObjectField {...props} onChange={onChange} />;
    }
    const { node, onChange } = createFormComponent({
      schema: { ...schema, properties: { ...schema.properties, other: { type: 'string' } } },
      uiSchema: { 'ui:field': DroppingFirst },
      fields: { OneOfField },
      formData: { thing: {} },
    });
    await user.type(elementOf(node, '#root_thing_e'), 'a');
    expect(dropped).toBe(true);

    await user.type(elementOf(node, '#root_other'), 'z');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { x: 'dx' }, other: 'z' });

    await user.type(elementOf(node, '#root_thing_e'), 'b');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'b' }, other: 'z' });
  });

  it('drops the hidden option’s defaults where a parent sends the edit at its own path', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      uiSchema: { 'ui:field': SendingWhole },
      fields: { OneOfField },
      formData: { thing: {} },
    });

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'abc' } });
  });

  it('judges no edit a parent sends at its own path that leaves the field alone as a switch where the parent dropped the edit that learned the option', async () => {
    // Drops the first change below `thing`, and sends every other as the whole value at the root
    let dropped = false;
    function DroppingThenSendingWhole(props: FieldProps) {
      const { ObjectField } = props.registry.fields;
      const onChange: FieldProps['onChange'] = (value, fieldPath, ...rest) => {
        if (!dropped && fieldPath.startsWith('thing')) {
          dropped = true;
          return;
        }
        const whole = structuredClone(props.formData ?? {});
        setByPath(whole, fieldPathToList(fieldPath), value);
        props.onChange(whole, ROOT_FIELD_PATH, ...rest);
      };
      return <ObjectField {...props} onChange={onChange} />;
    }
    const { node, onChange } = createFormComponent({
      schema: { ...schema, properties: { ...schema.properties, other: { type: 'string' } } },
      uiSchema: { 'ui:field': DroppingThenSendingWhole },
      fields: { OneOfField },
      formData: { thing: {} },
    });
    await user.type(elementOf(node, '#root_thing_e'), 'a');
    expect(dropped).toBe(true);

    await user.type(elementOf(node, '#root_other'), 'z');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { x: 'dx' }, other: 'z' });
  });

  it('drops the option’s data when the user switches from it to a listed option, as a switch between listed options does', async () => {
    const { node, onChange } = createFormComponent({ schema, fields: { OneOfField }, formData: { thing: {} } });
    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: {} });
  });

  test.each([
    ['drops the hidden option’s defaults and the option’s data', { e: 'q', extra: 'k' }, { extra: 'k' }],
    ['keeps data loaded under a key only the hidden option declares', { x: 'saved' }, { x: 'saved' }],
  ])('%s when the user switches to a listed option before editing anything', async (_, thing, expected) => {
    const { node, onChange } = createFormComponent({ schema, fields: { OneOfField }, formData: { thing } });

    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: expected });
  });

  it('drops the option’s own default an edit elsewhere filled when the user switches to a listed option before editing it', async () => {
    const { node, onChange } = createFormComponent({
      schema: { ...schema, properties: { ...schema.properties, other: { type: 'string' } } },
      fields: { OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string', default: 'de' } } }) },
      formData: { thing: {} },
    });
    await user.type(elementOf(node, '#root_other'), 'a');
    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { x: 'dx', e: 'de' }, other: 'a' });

    await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'B');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: {}, other: 'a' });
  });

  test.each([
    ['', {}],
    [' where a parent sends the switch at its own path', { 'ui:field': SendingWhole }],
  ])(
    'drops the hidden option’s defaults when the first edit switches an option nested in the option shown%s',
    async (_, uiSchema: UiSchema) => {
      const nested: RJSFSchema = {
        type: 'object',
        oneOf: [
          { title: 'C', properties: { c: { type: 'string' } } },
          { title: 'D', properties: { d: { type: 'string' } } },
        ],
      };
      const { node, onChange } = createFormComponent({
        schema,
        uiSchema,
        fields: { OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string' }, inner: nested } }) },
        formData: { thing: { inner: { c: 'v' } } },
      });

      await user.selectOptions(selectOf(node, 'root_thing_inner__oneof_select'), 'D');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { inner: {} } });
    },
  );

  test.each([
    ['an option nested in the option shown', 'root_thing_inner__oneof_select', 'D', { e: 'a', inner: { c: 'v' } }],
    ['the option shown to a listed one', 'root_thing__oneof_select', 'B', { e: 'a' }],
  ])(
    'shows no errors of untouched fields under `liveErrors: field` when the first edit switches %s',
    async (_, select, option, thing) => {
      const nested: RJSFSchema = {
        type: 'object',
        oneOf: [
          { title: 'C', properties: { c: { type: 'string' } } },
          { title: 'D', properties: { d: { type: 'string' } } },
        ],
      };
      const { node } = createFormComponent({
        schema: {
          type: 'object',
          properties: {
            thing: {
              type: 'object',
              properties: { e: { type: 'string', minLength: 3 } },
              oneOf: [
                { title: 'A', properties: { x: { type: 'string', default: 'dx' } } },
                { title: 'B', properties: { y: { type: 'string' } }, required: ['y'] },
              ],
            },
          },
        },
        liveValidate: 'onChange',
        liveErrors: 'field',
        fields: {
          OneOfField: inPlaceOf({
            title: 'X',
            properties: { e: { type: 'string' }, f: { type: 'string' }, inner: nested },
          }),
        },
        formData: { thing },
      });

      await user.selectOptions(selectOf(node, select), option);

      expect(errorListMessages(node)).toEqual([]);
    },
  );

  describe('where every option declares the object or list the hidden option fills inside', () => {
    const obj = (key: 'p' | 'q'): RJSFSchema => ({
      type: 'object',
      properties: { [key]: { type: 'string', ...(key === 'p' && { default: 'dp' }) } },
    });
    const sharedSchema = (key: 'o' | 't', of: (inner: 'p' | 'q') => RJSFSchema): RJSFSchema => ({
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { [key]: of('p') } },
            { title: 'B', properties: { [key]: of('q'), y: { type: 'string' } }, required: ['y'] },
          ],
        },
      },
    });
    const list = (inner: 'p' | 'q'): RJSFSchema => ({ type: 'array', items: obj(inner) });

    test.each([
      ['drops the default the hidden option fills in an object', 'o' as const, obj, {}, { o: {} }],
      ['drops the default the hidden option fills in a list item', 't' as const, list, { t: [{}] }, { t: [{}] }],
      ['keeps a loaded value in an object', 'o' as const, obj, { o: { p: 'saved' } }, { o: { p: 'saved' } }],
    ])('%s when the user switches to a listed option before editing anything', async (_, key, of, thing, expected) => {
      const { node, onChange } = createFormComponent({
        schema: sharedSchema(key, of),
        fields: { OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string' }, [key]: of('q') } }) },
        formData: { thing },
      });

      await user.selectOptions(selectOf(node, 'root_thing__oneof_select'), 'B');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: expected });
    });
  });

  it('reads the option shown with the uiSchema entry of its own place when the data matches another listed option better', async () => {
    // Among the listed options the data matches B, since A requires `x`, while the custom field shows X in A's place
    const requiringX: RJSFSchema = {
      type: 'object',
      properties: {
        thing: {
          type: 'object',
          oneOf: [
            { title: 'A', properties: { x: { type: 'string' } }, required: ['x'] },
            { title: 'B', properties: { e: { type: 'string' }, y: { type: 'string' } } },
          ],
        },
      },
    };
    const { node, onSubmit, onError } = createFormComponent({
      schema: requiringX,
      uiSchema: { thing: { oneOf: [{ f: { 'ui:required': true } }, {}] } },
      fields: { OneOfField: inPlaceOf({ title: 'X', properties: { e: { type: 'string' }, f: { type: 'string' } } }) },
      formData: { thing: { e: 'q' } },
      noHtml5Validate: true,
    });
    expect(elementOf(node, '#root_thing_f')).toBeInTheDocument();

    await submitForm(node, user);

    expect(onError).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps the option’s data under omitExtraData when the user submits it untouched', async () => {
    const { node, onSubmit } = createFormComponent({
      schema,
      fields: { OneOfField },
      formData: { thing: { e: 'q' } },
      omitExtraData: true,
    });

    await submitForm(node, user);

    expectToHaveBeenCalledWithFormData(onSubmit, { thing: { e: 'q' } }, true);
  });

  it.each([
    ['once the user edits the option shown', 'abc'],
    ['when the user submits it untouched', undefined],
  ])('checks none of the hidden option’s ui:required fields %s', async (_when, typed) => {
    // No default, which would fill the hidden field and meet its ui:required whichever option is read
    const { node, onSubmit, onError } = createFormComponent({
      schema: schemaWith({ type: 'string' }),
      uiSchema: { thing: { x: { 'ui:required': true } } },
      fields: { OneOfField },
      formData: { thing: {} },
      noHtml5Validate: true,
    });
    if (typed) {
      await user.type(elementOf(node, '#root_thing_e'), typed);
    }

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalled();
  });

  it.each([
    ['with', { discriminator: { propertyName: 'kind' } }],
    ['without', {}],
  ])('fills the option’s own const, not the hidden one’s, under liveOmit %s a discriminator', async (_with, extra) => {
    const pinned = (title: string, kind: string, key: string): RJSFSchema => ({
      title,
      properties: { kind: { type: 'string', const: kind }, [key]: { type: 'string' } },
      required: ['kind'],
    });
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          thing: { type: 'object', ...extra, oneOf: [pinned('A', 'a', 'x'), pinned('B', 'b', 'y')] },
        },
      },
      fields: { OneOfField: inPlaceOf(pinned('X', 'x', 'e')) },
      formData: { thing: {} },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { kind: 'x', e: 'abc' } });
  });

  it('drops the hidden option’s defaults on the first edit the form takes after refusing one', async () => {
    const { node, onChange } = createFormComponent({
      schema,
      fields: { OneOfField },
      formData: { thing: {} },
      transformChange: (next: unknown, previous: unknown) =>
        JSON.stringify(next ?? null).includes('"e":"1') ? previous : next,
    });
    await user.type(elementOf(node, '#root_thing_e'), '1');

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ thing: { e: 'abc' } });
  });

  it('drops the hidden option’s defaults where the user picked in the list a condition swapped out at the same path', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: { mode: { type: 'string', enum: ['p', 'q'] }, thing: { type: 'object' } },
        if: { properties: { mode: { const: 'p' } } },
        then: { properties: { thing: schemaWith({ type: 'string', default: 'dx' }).properties?.thing as RJSFSchema } },
        else: {
          properties: {
            thing: {
              oneOf: [
                { title: 'C', properties: { c: { type: 'string' } } },
                { title: 'D', properties: { d: { type: 'string' } } },
              ],
            },
          },
        },
      },
      fields: { OneOfField },
      formData: { mode: 'q', thing: {} },
    });
    await user.selectOptions(elementOf(node, 'select:not(#root_mode)'), 'D');
    await user.selectOptions(elementOf(node, '#root_mode'), 'p');

    await user.type(elementOf(node, '#root_thing_e'), 'abc');

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ mode: 'p', thing: { e: 'abc' } });
  });

  it('keeps the option’s data under liveOmit when the user moves its array item', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: { list: { type: 'array', items: schemaWith({ type: 'string' }).properties?.thing as RJSFSchema } },
      },
      fields: { OneOfField },
      formData: { list: [{ y: 'keep' }, { e: 'q' }] },
      omitExtraData: true,
      liveOmit: 'onChange',
    });

    await user.click(node.querySelectorAll<HTMLElement>('.rjsf-array-item-move-up')[1]);

    expect(onChange.mock.lastCall?.[0].formData).toEqual({ list: [{ e: 'q' }, { y: 'keep' }] });
  });

  describe('where the form refused the edit that learned the option of an array item', () => {
    const listSchema: RJSFSchema = {
      type: 'object',
      properties: { list: { type: 'array', items: schema.properties?.thing as RJSFSchema } },
    };
    const refusing = (next: unknown, previous: unknown) =>
      JSON.stringify(next ?? null).includes('"e":"q1') ? previous : next;

    it.each([
      ['moves the item', 'move-up', 1, [{ y: 'keep', x: 'loaded' }, { e: 'q' }], '#root_list_1_e', '#root_list_0_e'],
      [
        'removes an earlier item',
        'remove',
        0,
        [{ y: 'first' }, { e: 'q' }, { y: 'keep', x: 'loaded' }],
        '#root_list_1_e',
        '#root_list_0_e',
      ],
    ])(
      'keeps another item’s data when the user %s, and drops the hidden option’s defaults on the next edit',
      async (_what, button, at, list, editedBefore, editedAfter) => {
        const { node, onChange } = createFormComponent({
          schema: listSchema,
          fields: { OneOfField },
          formData: { list },
          transformChange: refusing,
        });
        await user.type(elementOf(node, editedBefore), '1');

        await user.click(node.querySelectorAll<HTMLElement>(`.rjsf-array-item-${button}`)[at]);

        expect(onChange.mock.lastCall?.[0].formData).toEqual({
          list: [
            { e: 'q', x: 'dx' },
            { y: 'keep', x: 'loaded' },
          ],
        });

        await user.type(elementOf(node, editedAfter), 'a');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({
          list: [{ e: 'qa' }, { y: 'keep', x: 'loaded' }],
        });
      },
    );

    it.each<[string, string, number, object[], string, object[]]>([
      [
        'a move',
        'move-up',
        1,
        [{ y: 'keep', x: 'loaded' }, { e: 'q' }],
        '#root_list_1_e',
        [
          { e: 'q', x: 'dx' },
          { y: 'keep', x: 'loaded' },
        ],
      ],
      [
        'a move of an item holding the hidden option’s default',
        'move-up',
        1,
        [{ y: 'keep', x: 'dx' }, { e: 'q' }],
        '#root_list_1_e',
        [
          { e: 'q', x: 'dx' },
          { y: 'keep', x: 'dx' },
        ],
      ],
      [
        'a move down',
        'move-down',
        0,
        [{ e: 'q' }, { y: 'keep', x: 'dx' }],
        '#root_list_0_e',
        [
          { y: 'keep', x: 'dx' },
          { e: 'q', x: 'dx' },
        ],
      ],
      [
        'a removal',
        'remove',
        0,
        [{ y: 'first' }, { e: 'q' }, { y: 'keep', x: 'dx' }],
        '#root_list_1_e',
        [
          { e: 'q', x: 'dx' },
          { y: 'keep', x: 'dx' },
        ],
      ],
    ])(
      'keeps another item’s data when a parent sends %s at its own path',
      async (_what, button, at, list, edited, expected) => {
        const { node, onChange } = createFormComponent({
          schema: listSchema,
          uiSchema: { 'ui:field': SendingWhole },
          fields: { OneOfField },
          formData: { list },
          transformChange: refusing,
        });
        await user.type(elementOf(node, edited), '1');

        await user.click(node.querySelectorAll<HTMLElement>(`.rjsf-array-item-${button}`)[at]);

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ list: expected });

        const moved = expected.findIndex((item) => 'e' in item);
        await user.type(elementOf(node, `#root_list_${moved}_e`), 'z');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({
          list: expected.map((item, index) => (index === moved ? { e: 'qz' } : item)),
        });
      },
    );

    it.each<[string, string, number, object[], number, object[]]>([
      ['moves', 'move-up', 1, [{ e: 'p' }, { e: 'q' }], 0, [{ e: 'qz' }, { e: 'p!' }]],
      ['removes', 'remove', 0, [{ e: 'p' }, { e: 'q' }], 0, [{ e: 'qz' }]],
    ])(
      'drops the hidden option’s defaults on the first edit of an item a parent’s whole value %s to an edited item’s index',
      async (_what, button, at, list, typedIn, expected) => {
        const { node, onChange } = createFormComponent({
          schema: listSchema,
          uiSchema: { 'ui:field': SendingWhole },
          fields: { OneOfField },
          formData: { list },
        });
        await user.type(elementOf(node, '#root_list_0_e'), '!');
        await user.click(node.querySelectorAll<HTMLElement>(`.rjsf-array-item-${button}`)[at]);

        await user.type(elementOf(node, `#root_list_${typedIn}_e`), 'z');

        expect(onChange.mock.lastCall?.[0].formData).toEqual({ list: expected });
      },
    );

    it('keeps the edited state of an item where the form refuses a move a parent sends whole', async () => {
      let refuses = false;
      const { node, onChange } = createFormComponent({
        schema: listSchema,
        uiSchema: { 'ui:field': SendingWhole },
        fields: { OneOfField },
        formData: { list: [{ e: 'p' }, { e: 'q' }] },
        transformChange: (next: unknown, previous: unknown) => (refuses ? previous : next),
      });
      await user.type(elementOf(node, '#root_list_0_e'), '!');
      refuses = true;
      await user.click(node.querySelectorAll<HTMLElement>('.rjsf-array-item-move-up')[1]);
      refuses = false;

      await user.type(elementOf(node, '#root_list_1_e'), 'z');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({ list: [{ e: 'p!' }, { e: 'qz' }] });
    });

    it.each<
      [string, (list: object[], ref: ReturnType<typeof createFormRef>, rerender: (props: object) => void) => void]
    >([
      ['setFieldValue()', (list, ref) => act(() => handleOf(ref).setFieldValue('list', list))],
      ['new formData', (list, _ref, rerender) => rerender({ formData: { list } })],
    ])('keeps another item’s data on its first edit after %s put it where the item was', async (_what, replace) => {
      const ref = createFormRef();
      const props = { schema: listSchema, fields: { OneOfField }, transformChange: refusing, ref };
      const { node, onChange, rerender } = createFormComponent({
        ...props,
        formData: { list: [{ y: 'keep', x: 'dx' }, { e: 'q' }] },
      });
      await user.type(elementOf(node, '#root_list_1_e'), '1');
      replace(
        [
          { e: 'q', x: 'dx' },
          { y: 'keep', x: 'dx' },
        ],
        ref,
        (more) => rerender({ ...props, ...more }),
      );

      await user.type(elementOf(node, '#root_list_1_y'), '!');

      expect(onChange.mock.lastCall?.[0].formData.list[1]).toEqual({ y: 'keep!', x: 'dx' });
    });

    it.each([
      ['refuses the move', (_next: unknown, previous: unknown) => previous, {}],
      ['rewrites the move back', (_next: unknown, previous: unknown) => ({ ...(previous as object), n: 1 }), { n: 1 }],
    ])('drops the hidden option’s defaults on the next edit where the form %s', async (_what, decideMove, rest) => {
      let decide = (_next: unknown, previous: unknown) => previous;
      const { node, onChange } = createFormComponent({
        schema: { ...listSchema, properties: { ...listSchema.properties, n: { type: 'number' } } },
        fields: { OneOfField },
        formData: { list: [{ y: 'keep', x: 'loaded' }, { e: 'q' }] },
        transformChange: (next: unknown, previous: unknown) => decide(next, previous),
      });
      await user.type(elementOf(node, '#root_list_1_e'), '1');
      decide = decideMove;
      await user.click(node.querySelectorAll<HTMLElement>('.rjsf-array-item-move-up')[1]);
      decide = (next) => next;

      await user.type(elementOf(node, '#root_list_1_e'), 'a');

      expect(onChange.mock.lastCall?.[0].formData).toEqual({
        ...rest,
        list: [{ y: 'keep', x: 'loaded' }, { e: 'qa' }],
      });
    });
  });
});
