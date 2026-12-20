import { JSON_SCHEMA_DRAFT_2019_09, JSON_SCHEMA_DRAFT_2020_12 } from '@rjsf/utils';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import { userEvent } from '@testing-library/user-event';
import { Ajv2019 } from 'ajv/dist/2019.js';
import { Ajv2020 } from 'ajv/dist/2020.js';

import { createFormComponent, fieldErrorsById, input, setupConsoleErrorSuppression, submitForm } from './testUtils.tsx';

const user = userEvent.setup();
const validator2019 = customizeValidator({ AjvClass: Ajv2019 });
const validator2020 = customizeValidator({ AjvClass: Ajv2020 });

/** The ids of the inputs the form renders, without the `root_` each starts with */
function inputIds(container: Element): string[] {
  return Array.from(container.querySelectorAll('input'), ({ id }) => id.replace('root_', ''));
}

/** A tree whose nodes are what the schema on the way to them says a node is, reached through an extension of it
 * requiring `extra` under `a`, and as it is under `b`
 */
function twoPaths($schema: string, ref: RJSFSchema, anchor: RJSFSchema): RJSFSchema {
  return {
    $schema,
    $id: 'https://example.com/form',
    type: 'object',
    properties: { a: { $ref: 'strict' }, b: { $ref: 'tree' } },
    $defs: {
      tree: {
        $id: 'https://example.com/tree',
        ...anchor,
        type: 'object',
        properties: { name: { type: 'string' }, kids: { type: 'array', items: ref } },
      },
      strict: {
        $id: 'https://example.com/strict',
        ...anchor,
        $ref: 'tree',
        properties: { extra: { type: 'number' } },
        required: ['extra'],
      },
    },
  };
}

describe('a schema referring to itself with `$recursiveRef` (#5988)', () => {
  const schema: RJSFSchema = {
    $schema: JSON_SCHEMA_DRAFT_2019_09,
    $recursiveAnchor: true,
    type: 'object',
    properties: { name: { type: 'string', title: 'Name' }, child: { $recursiveRef: '#' } },
  };

  it('renders the field of the reference as it does that of a `$ref` to the root', () => {
    const { $recursiveAnchor: _anchor, ...withRef } = schema;
    const control: RJSFSchema = { ...withRef, properties: { ...schema.properties, child: { $ref: '#' } } };
    const formData = { child: { child: {} } };
    const { container } = createFormComponent({ schema, formData }, validator2019);

    expect(inputIds(container)).toEqual(['name', 'child_name']);
    expect(container.querySelector('.rjsf-unsupported-field')).toBeNull();
    expect(container.innerHTML).toBe(
      createFormComponent({ schema: control, formData }, validator2019).container.innerHTML,
    );
  });

  it('validates and submits the data of the field', async () => {
    const formData = { name: 'a', child: { name: 1 } };
    const { container, node, onSubmit, onError } = createFormComponent({ schema, formData }, validator2019);

    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(fieldErrorsById(node)).toEqual({ root_child_name: ['must be string'] });

    await user.clear(input(container, 'root_child_name'));
    await user.type(input(container, 'root_child_name'), 'b');
    await submitForm(node, user);

    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({ formData: { name: 'a', child: { name: 'b' } } }),
      expect.anything(),
    );
  });
});

describe.each<[string, typeof validator2019, RJSFSchema]>([
  [
    '`$dynamicRef`',
    validator2020,
    twoPaths(JSON_SCHEMA_DRAFT_2020_12, { $dynamicRef: '#node' }, { $dynamicAnchor: 'node' }),
  ],
  [
    '`$recursiveRef`',
    validator2019,
    twoPaths(JSON_SCHEMA_DRAFT_2019_09, { $recursiveRef: '#' }, { $recursiveAnchor: true }),
  ],
])('a subschema a %s resolves in by the path it is reached through', (_, validator, schema) => {
  const node = { name: 'r', kids: [{ name: 'k', junk: true }] };

  it('renders each field as the schema on the way to it says', () => {
    const { container } = createFormComponent({ schema, formData: { a: node, b: node } }, validator);

    expect(inputIds(container)).toEqual([
      'a_extra',
      'a_name',
      'a_kids_0_extra',
      'a_kids_0_name',
      'b_name',
      'b_kids_0_name',
    ]);
  });

  // A validator binding the anchor to the first schema it meets reports `b` as it does `a`, or neither, by their order
  it.each([
    ['first', { a: node, b: node }],
    ['last', { b: node, a: node }],
  ])('reports the errors of each field alone, with the stricter one validated %s', async (_order, formData) => {
    // The browser would block the submit on the empty required inputs before the validator runs
    const props = { schema, formData, noHtml5Validate: true };
    const { node: form, onSubmit } = createFormComponent(props, validator);

    await submitForm(form, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(fieldErrorsById(form)).toEqual({
      root_a_extra: ["must have required property 'extra'"],
      root_a_kids_0_extra: ["must have required property 'extra'"],
    });
  });

  it('omits what the fields of the reference do not render', async () => {
    const formData = { a: { ...node, extra: 1, kids: [{ ...node.kids[0], extra: 2 }] }, b: node };
    const { node: form, onSubmit } = createFormComponent({ schema, formData, omitExtraData: true }, validator);

    await submitForm(form, user);

    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        formData: {
          a: { extra: 1, name: 'r', kids: [{ extra: 2, name: 'k' }] },
          b: { name: 'r', kids: [{ name: 'k' }] },
        },
      }),
      expect.anything(),
    );
  });
});

describe('`ui:definitions` for a schema holding a `$dynamicRef`', () => {
  it('names a definition by the reference as the schema writes it', () => {
    const schema = twoPaths(JSON_SCHEMA_DRAFT_2020_12, { $dynamicRef: '#node' }, { $dynamicAnchor: 'node' });
    const uiSchema: UiSchema = {
      'ui:definitions': {
        '#node': { name: { 'ui:title': 'Node name' } },
        strict: { extra: { 'ui:title': 'Strict extra' } },
      },
    };
    const formData = { a: { kids: [{}] }, b: { kids: [{}] } };
    const { container } = createFormComponent({ schema, uiSchema, formData }, validator2020);

    const labels = Object.fromEntries(
      Array.from(container.querySelectorAll('label'), (label) => [
        label.htmlFor.replace('root_', ''),
        label.textContent,
      ]),
    );
    expect(labels).toEqual({
      a_extra: 'Strict extra*',
      a_name: 'name',
      a_kids_0_extra: 'extra*',
      a_kids_0_name: 'Node name',
      b_name: 'name',
      b_kids_0_name: 'Node name',
    });
  });
});

describe('a `$dynamicRef` naming nothing', () => {
  setupConsoleErrorSuppression();

  // The draft resolves one as it resolves a `$ref`, which throws where it names nothing
  it.each([{ $dynamicRef: '#missing' }, { $ref: '#missing' }])(
    'throws for %o as for a `$ref` naming nothing',
    (other) => {
      const schema: RJSFSchema = {
        $schema: JSON_SCHEMA_DRAFT_2020_12,
        type: 'object',
        properties: { name: { type: 'string' }, other },
      };
      expect(() => createFormComponent({ schema }, validator2020)).toThrow('Could not find a definition for #missing.');
    },
  );
});
