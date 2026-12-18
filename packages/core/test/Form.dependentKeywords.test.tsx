import type { RJSFSchema } from '@rjsf/utils';
import validator, { customizeValidator } from '@rjsf/validator-ajv8';
import { userEvent } from '@testing-library/user-event';
import { Ajv2019 } from 'ajv/dist/2019.js';
import { Ajv2020 } from 'ajv/dist/2020.js';

import { createFormComponent, elementOf, errorListMessages, input, submitForm } from './testUtils.tsx';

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

  it.each<[string, RJSFSchema, string[], object]>([
    [
      'keeps the data of a dependentSchemas field it renders',
      { type: 'object', dependentSchemas: { b: { properties: { c: string } } } },
      ['a'],
      { a: '1', c: 'C' },
    ],
    [
      'drops the data of a dependentSchemas field it does not render',
      { type: 'object', properties: { a: string }, dependentSchemas: { b: { properties: { c: string } } } },
      ['b'],
      { a: '1', b: '1' },
    ],
  ])(
    '%s in a property an allOf entry of the object declares too, with omitExtraData',
    async (_, property, declaredInAllOf, submitted) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { p: property },
        allOf: [{ properties: { p: { properties: Object.fromEntries(declaredInAllOf.map((key) => [key, string])) } } }],
      };
      const { container, node, onSubmit } = createFormComponent(
        { schema, omitExtraData: true, initialFormData: { p: { a: '1', b: '1', c: 'C' } } },
        dialectValidator,
      );
      const rendersC = 'c' in submitted;
      expect(container.querySelector('#root_p_c') !== null).toBe(rendersC);

      await submitForm(node, user);

      expect(onSubmit).toHaveBeenLastCalledWith(
        expect.objectContaining({ formData: { p: submitted } }),
        expect.anything(),
      );
    },
  );

  it.each(['dependencies', 'dependentSchemas'])(
    'labels the options a %s schema repeats under other titles by those titles',
    (keyword) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { a: string },
        allOf: [
          {
            anyOf: [
              { title: 'One', properties: { x: string } },
              { title: 'Two', properties: { y: string } },
            ],
          },
        ],
        [keyword]: {
          a: {
            allOf: [
              {
                anyOf: [
                  { title: 'Uno', properties: { x: string } },
                  { title: 'Dos', properties: { y: string } },
                ],
              },
            ],
          },
        },
      };
      const { container } = createFormComponent({ schema, initialFormData: { a: 'x' } }, dialectValidator);

      const select = elementOf(container, '#root__anyof_select');
      expect(Array.from(select.querySelectorAll('option'), (option) => option.text)).toEqual(['Uno', 'Dos']);
    },
  );

  describe('beside an anyOf or oneOf of the field', () => {
    const options: RJSFSchema[] = [
      { title: 'Person', properties: { first: string }, required: ['first'] },
      { title: 'Company', properties: { vat: string }, required: ['vat'] },
    ];
    const optionTitles = (select: Element) => Array.from(select.querySelectorAll('option'), (option) => option.text);

    describe.each<[string, (field: RJSFSchema) => RJSFSchema, string, (data: object) => object]>([
      ['the root', (field) => field, 'root', (data) => data],
      [
        'a property',
        (field) => ({ type: 'object', properties: { pay: field } }),
        'root_pay',
        (data) => ({ pay: data }),
      ],
    ])('of %s', (_where, placed, id, dataAt) => {
      it.each<[string, 'anyOf' | 'oneOf', RJSFSchema]>([
        ['dependentRequired', 'oneOf', { dependentRequired: { card: ['billing'] } }],
        ['dependentRequired', 'anyOf', { dependentRequired: { card: ['billing'] } }],
        ['an empty dependentRequired', 'oneOf', { dependentRequired: {} }],
        ['dependentSchemas', 'oneOf', { dependentSchemas: { card: { properties: { cvc: string } } } }],
        ['dependentSchemas', 'anyOf', { dependentSchemas: { card: { properties: { cvc: string } } } }],
        ['an empty dependentSchemas', 'anyOf', { dependentSchemas: {} }],
      ])('offers every option beside %s (%s), and submits the second', async (_keyword, list, dependent) => {
        const schema = placed({
          type: 'object',
          properties: { card: string, billing: string },
          ...dependent,
          [list]: options,
        });
        const { container, node, onSubmit, onError } = createFormComponent({ schema }, dialectValidator);
        const select = elementOf(container, `#${id}__${list.toLowerCase()}_select`);
        expect(optionTitles(select)).toEqual(['Person', 'Company']);
        expect(input(container, `${id}_first`)).toBeRequired();
        expect(container.querySelector(`#${id}_vat`)).toBeNull();

        await user.selectOptions(select, 'Company');

        expect(container.querySelector(`#${id}_first`)).toBeNull();
        await user.type(input(container, `${id}_vat`), 'V1');
        await submitForm(node, user);
        expect(errorListMessages(node)).toEqual([]);
        expect(onError).not.toHaveBeenCalled();
        expect(onSubmit).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: dataAt({ vat: 'V1' }) }),
          expect.anything(),
        );
      });

      it('marks a field dependentRequired lists as required under the option the user picked', async () => {
        const schema = placed({
          type: 'object',
          properties: { card: string, billing: string },
          dependentRequired: { card: ['billing'] },
          oneOf: options,
        });
        const { container, node, onSubmit } = createFormComponent({ schema }, dialectValidator);
        await user.selectOptions(elementOf(container, `#${id}__oneof_select`), 'Company');
        await user.type(input(container, `${id}_vat`), 'V1');
        expect(input(container, `${id}_billing`)).not.toBeRequired();

        await user.type(input(container, `${id}_card`), '4');

        expect(input(container, `${id}_billing`)).toBeRequired();
        expect(elementOf(container, `#${id}__oneof_select`)).toHaveDisplayValue('Company');
        await user.type(input(container, `${id}_billing`), 'B');
        await submitForm(node, user);
        expect(onSubmit).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: dataAt({ vat: 'V1', card: '4', billing: 'B' }) }),
          expect.anything(),
        );
      });

      it('renders and drops a field a dependentSchemas schema declares under the option the user picked', async () => {
        const schema = placed({
          type: 'object',
          properties: { card: string },
          dependentSchemas: { card: { properties: { cvc: { type: 'string', default: '000' } } } },
          anyOf: options,
        });
        const { container, node, onSubmit } = createFormComponent({ schema }, dialectValidator);
        await user.selectOptions(elementOf(container, `#${id}__anyof_select`), 'Company');
        await user.type(input(container, `${id}_vat`), 'V1');
        expect(container.querySelector(`#${id}_cvc`)).toBeNull();

        await user.type(input(container, `${id}_card`), '4');

        expect(input(container, `${id}_cvc`)).toHaveValue('000');
        expect(elementOf(container, `#${id}__anyof_select`)).toHaveDisplayValue('Company');
        await submitForm(node, user);
        expect(onSubmit).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: dataAt({ vat: 'V1', card: '4', cvc: '000' }) }),
          expect.anything(),
        );

        await user.clear(input(container, `${id}_card`));

        expect(container.querySelector(`#${id}_cvc`)).toBeNull();
        expect(input(container, `${id}_vat`)).toHaveValue('V1');
        await submitForm(node, user);
        expect(onSubmit).toHaveBeenLastCalledWith(
          expect.objectContaining({ formData: dataAt({ vat: 'V1' }) }),
          expect.anything(),
        );
      });

      it.each<[string, 'anyOf' | 'oneOf', RJSFSchema]>([
        ['dependencies', 'oneOf', { dependencies: { card: ['billing'] } }],
        ['dependencies', 'anyOf', { dependencies: { card: { properties: { cvc: string } } } }],
        ['an empty dependencies', 'oneOf', { dependencies: {} }],
        ['dependencies and dependentRequired', 'oneOf', { dependencies: {}, dependentRequired: { card: ['billing'] } }],
      ])('merges the option the data matches beside %s (%s), with no selector', (_keyword, list, dependent) => {
        const schema = placed({
          type: 'object',
          properties: { card: string, billing: string },
          ...dependent,
          [list]: options,
        });
        const empty = createFormComponent({ schema }, dialectValidator);
        expect(empty.container.querySelector('select')).toBeNull();
        expect(input(empty.container, `${id}_first`)).toBeRequired();
        expect(empty.container.querySelector(`#${id}_vat`)).toBeNull();

        const filled = createFormComponent({ schema, initialFormData: dataAt({ vat: 'V1' }) }, dialectValidator);
        expect(filled.container.querySelector('select')).toBeNull();
        expect(input(filled.container, `${id}_vat`)).toHaveValue('V1');
        expect(filled.container.querySelector(`#${id}_first`)).toBeNull();
      });
    });
  });
});

describe.each([
  ['a 2019-09 validator', customizeValidator({ AjvClass: Ajv2019 })],
  ['a 2020-12 validator', customizeValidator({ AjvClass: Ajv2020 })],
])('live validation of an entry the form does not apply, under %s', (_, dialectValidator) => {
  const string = { type: 'string' } as const;

  it.each<[string, RJSFSchema, string]>([
    ['dependentRequired', { dependentRequired: { x: ['a'] } }, 'must have property a when property x is present'],
    ['dependentSchemas', { dependentSchemas: { x: { required: ['a'] } } }, "must have required property 'a'"],
  ])('reports a %s entry whose key the object does not declare', async (_keyword, dependent, message) => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { a: string, b: string },
      additionalProperties: string,
      ...dependent,
    };
    const { container, node } = createFormComponent(
      { schema, liveValidate: 'onChange', initialFormData: { x: '1' } },
      dialectValidator,
    );

    await user.type(input(container, 'root_b'), 'y');

    expect(input(container, 'root_a')).not.toBeRequired();
    expect(errorListMessages(node)).toEqual([message]);

    await user.type(input(container, 'root_a'), 'z');

    expect(errorListMessages(node)).toEqual([]);
  });

  it('reports the oneOf of a dependentSchemas entry whose key matches no option of it', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { k: string },
      dependentSchemas: {
        k: {
          oneOf: [
            { properties: { k: { const: 'a' } } },
            { properties: { k: { const: 'b' }, o: string }, required: ['o'] },
          ],
        },
      },
    };
    const { container, node } = createFormComponent({ schema, liveValidate: 'onChange' }, dialectValidator);

    await user.type(input(container, 'root_k'), 'z');

    expect(errorListMessages(node)).toContain('must match exactly one schema in oneOf');

    await user.clear(input(container, 'root_k'));
    await user.type(input(container, 'root_k'), 'a');

    expect(errorListMessages(node)).toEqual([]);
  });

  it.each(['dependencies', 'dependentSchemas'])(
    'reports the required of a property naming no type beside the one its %s entry adds for it',
    async (keyword) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { k: string, addr: { required: ['street'] } },
        [keyword]: { k: { properties: { addr: { required: ['zip'] } } } },
      };
      const { container, node } = createFormComponent(
        { schema, liveValidate: 'onChange', initialFormData: { addr: {} } },
        dialectValidator,
      );

      await user.type(input(container, 'root_k'), 'y');

      expect(errorListMessages(node)).toEqual([
        "must have required property 'street'",
        "must have required property 'zip'",
      ]);
    },
  );

  it.each(['dependencies', 'dependentSchemas'])(
    'reports the required of an allOf entry naming no type beside the one its %s entry adds',
    async (keyword) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { k: string, p: string, o: string },
        allOf: [{ required: ['p'], [keyword]: { k: { required: ['o'] } } }],
      };
      const { container, node } = createFormComponent({ schema, liveValidate: 'onChange' }, dialectValidator);

      await user.type(input(container, 'root_k'), 'y');

      expect(input(container, 'root_p')).toBeRequired();
      expect(input(container, 'root_o')).toBeRequired();
      expect(errorListMessages(node)).toEqual(["must have required property 'p'", "must have required property 'o'"]);
    },
  );

  it.each<[string, RJSFSchema, string]>([
    ['dependentRequired', { dependentRequired: { k: ['o'] } }, 'must have property o when property k is present'],
    ['dependentSchemas', { dependentSchemas: { k: { required: ['o'] } } }, "must have required property 'o'"],
  ])(
    'reports a %s entry of an option merged beside dependencies, on a key the object declares',
    async (_keyword, dependent, message) => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: { k: string },
        dependencies: {},
        oneOf: [{ properties: { o: string }, ...dependent }],
      };
      const { container, node } = createFormComponent({ schema, liveValidate: 'onChange' }, dialectValidator);

      await user.type(input(container, 'root_k'), 'y');

      expect(input(container, 'root_o')).not.toBeRequired();
      expect(errorListMessages(node)).toEqual([message]);

      await user.type(input(container, 'root_o'), 'z');

      expect(errorListMessages(node)).toEqual([]);
    },
  );
});

describe('submit validation of a dynamic dependency (#4866)', () => {
  const makeSchema = (optionsEnum = ['Warrant', 'Misdemeanor Probable Cause']): RJSFSchema => ({
    title: 'Test form',
    type: 'object',
    required: ['reason_held'],
    properties: {
      reason_held: {
        type: 'object',
        title: 'Reason Held',
        required: ['options'],
        properties: {
          options: {
            type: 'string',
            title: 'Select Reason',
            enum: optionsEnum,
          },
        },
        dependencies: {
          options: {
            oneOf: [
              {
                properties: {
                  options: { enum: ['Misdemeanor Probable Cause'] },
                  synopsis: { type: 'string', title: 'Synopsis' },
                },
                required: ['synopsis'],
              },
              {
                properties: {
                  options: { enum: ['Warrant'] },
                  reason_held_detail: {
                    type: 'string',
                    title: 'Reason held detail',
                    enum: ['Failure to Appear', 'Abscond/Runaway', 'Failed Court Order Program', 'Probation Violation'],
                  },
                },
                required: ['reason_held_detail'],
              },
            ],
          },
        },
      },
    },
  });
  const schema = makeSchema();

  it('reports only the errors of the selected dependency option', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema,
      initialFormData: { reason_held: { options: 'Misdemeanor Probable Cause' } },
      noHtml5Validate: true,
    });

    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(errorListMessages(node)).toEqual(["must have required property 'Synopsis'"]);
  });

  it('reports only the errors of the other dependency option when it is selected', async () => {
    const { node, onSubmit, onError } = createFormComponent({
      schema,
      initialFormData: { reason_held: { options: 'Warrant' } },
      noHtml5Validate: true,
    });

    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(errorListMessages(node)).toEqual(["must have required property 'Reason held detail'"]);
  });

  it('submits when the selected dependency option is valid', async () => {
    const formData = { reason_held: { options: 'Misdemeanor Probable Cause', synopsis: 'Details' } };
    const { node, onSubmit, onError } = createFormComponent({
      schema,
      initialFormData: formData,
      noHtml5Validate: true,
    });

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.lastCall?.[0].formData).toEqual(formData);
  });

  it('keeps the dependency constraint when no option matches', async () => {
    const unmatched = makeSchema(['Warrant', 'Misdemeanor Probable Cause', 'Other']);
    const { node, onSubmit, onError } = createFormComponent({
      schema: unmatched,
      initialFormData: { reason_held: { options: 'Other' } },
      noHtml5Validate: true,
    });

    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(errorListMessages(node)).toContain("'Reason Held' must match exactly one schema in oneOf");
  });

  it('does not apply the dependency when its key is absent', async () => {
    const { node, onError } = createFormComponent({
      schema,
      initialFormData: { reason_held: {} },
      noHtml5Validate: true,
    });

    await submitForm(node, user);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(errorListMessages(node)).toEqual(["must have required property 'Select Reason'"]);
  });
});

describe('an object const over the oneOf option a draft-07 dependencies entry picks (#6160)', () => {
  const p: RJSFSchema = {
    type: 'object',
    const: { t: 'x', k: 'a' },
    properties: { t: { type: 'string', enum: ['x', 'y'] }, k: { type: 'string' } },
    dependencies: {
      t: {
        oneOf: [
          { properties: { t: { const: 'x' }, k: { const: 'b' }, q: { default: 'Q' } } },
          { properties: { t: { const: 'y' } } },
        ],
      },
    },
  };

  it("keeps the const's value after the key switches to another option and back", async () => {
    const schema: RJSFSchema = { type: 'object', required: ['p'], properties: { p } };
    const { node, onChange } = createFormComponent({ schema });
    const select = elementOf(node, 'select#root_p_t', HTMLSelectElement);

    await user.selectOptions(select, 'y');
    await user.selectOptions(select, 'x');

    expect(onChange.mock.lastCall?.[0].formData.p).toMatchObject({ t: 'x', k: 'a' });
  });

  it("replaces the const's value with the other option's default when the parent switches options", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      oneOf: [
        { title: 'A', required: ['p'], properties: { p } },
        {
          title: 'B',
          required: ['p'],
          properties: { p: { type: 'object', properties: { k: { type: 'string', default: 'zz' } } } },
        },
      ],
    };
    const { node } = createFormComponent({ schema });
    const optionSelect = elementOf(node, 'select#root__oneof_select', HTMLSelectElement);
    await user.selectOptions(optionSelect, 'A');
    await user.selectOptions(optionSelect, 'B');

    expect(elementOf(node, 'input#root_p_k')).toHaveValue('zz');
  });

  it("starts with the own const of the option the data picks where the const's value at the key meets another option too", () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['p'],
      properties: {
        p: {
          ...p,
          dependencies: {
            t: {
              oneOf: [
                { properties: { t: { enum: ['x', 'y'] }, k: { const: 'b' } } },
                { properties: { t: { const: 'x' }, k: { const: 'c' } } },
              ],
            },
          },
        },
      },
    };
    const { node } = createFormComponent({ schema, formData: { p: { t: 'y' } } });

    expect(elementOf(node, 'input#root_p_k')).toHaveValue('b');
  });

  it("takes the own const of a then the data picks for a key the picked option doesn't declare", async () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['p'],
      properties: {
        p: {
          type: 'object',
          const: { t: 'x', m: '1', j: 'jj' },
          properties: { t: { type: 'string', enum: ['x', 'y'] }, m: { type: 'string' }, j: { type: 'string' } },
          dependencies: {
            t: { oneOf: [{ properties: { t: { const: 'x' } } }, { properties: { t: { const: 'y' } } }] },
          },
          if: { required: ['m'], properties: { m: { const: '2' } } },
          then: { properties: { j: { const: 'j2' } } },
        },
      },
    };
    const { node, onChange } = createFormComponent({ schema });
    const m = elementOf(node, 'input#root_p_m');

    await user.clear(m);
    await user.type(m, '2');

    expect(onChange.mock.lastCall?.[0].formData.p).toMatchObject({ m: '2', j: 'j2' });
  });
});
