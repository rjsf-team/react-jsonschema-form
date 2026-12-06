import type { RJSFSchema } from '@rjsf/utils';
import { screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import { createFormComponent, expectToHaveBeenCalledWithFormData, submitForm } from './testUtils.tsx';

const user = userEvent.setup();

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    street_address: {
      type: 'string',
    },
    country: {
      enum: ['United States of America', 'Canada'],
    },
  },
  if: {
    properties: { country: { const: 'United States of America' } },
  },
  then: {
    properties: { zipcode: { type: 'string' } },
  },
  else: {
    properties: { postal_code: { type: 'string' } },
  },
};

const schemaWithRef: RJSFSchema = {
  type: 'object',
  properties: {
    country: {
      enum: ['United States of America', 'Canada'],
    },
  },
  if: {
    properties: {
      country: {
        const: 'United States of America',
      },
    },
  },
  then: {
    $ref: '#/definitions/us',
  },
  else: {
    $ref: '#/definitions/other',
  },
  definitions: {
    us: {
      properties: {
        zip_code: {
          type: 'string',
        },
      },
    },
    other: {
      properties: {
        postal_code: {
          type: 'string',
        },
      },
    },
  },
};

describe('conditional items', () => {
  it('should render then when condition is true', () => {
    const formData = {
      country: 'United States of America',
    };

    const { node } = createFormComponent({
      schema,
      initialFormData: formData,
    });

    expect(node.querySelector('input#root_zipcode')).not.toBeNull();
    expect(node.querySelector('input#root_postal_code')).toBeNull();
  });

  it('should render else when condition is false', () => {
    const formData = {
      country: 'France',
    };

    const { node } = createFormComponent({
      schema,
      initialFormData: formData,
    });

    expect(node.querySelector('input#root_zipcode')).toBeNull();
    expect(node.querySelector('input#root_postal_code')).not.toBeNull();
  });

  it('should render control when data has not been filled in', () => {
    const formData = {};

    const { node } = createFormComponent({
      schema,
      initialFormData: formData,
    });

    // An empty formData will make the conditional evaluate to true because no properties are required in the if statement
    // Please see https://github.com/epoberezkin/ajv/issues/913
    expect(node.querySelector('input#root_zipcode')).not.toBeNull();
    expect(node.querySelector('input#root_postal_code')).toBeNull();
  });

  it('should render then when condition is true with reference', () => {
    const formData = {
      country: 'United States of America',
    };

    const { node } = createFormComponent({
      schema: schemaWithRef,
      initialFormData: formData,
    });

    expect(node.querySelector('input#root_zip_code')).not.toBeNull();
    expect(node.querySelector('input#root_postal_code')).toBeNull();
  });

  it('should render else when condition is false with reference', () => {
    const formData = {
      country: 'France',
    };

    const { node } = createFormComponent({
      schema: schemaWithRef,
      initialFormData: formData,
    });

    expect(node.querySelector('input#root_zip_code')).toBeNull();
    expect(node.querySelector('input#root_postal_code')).not.toBeNull();
  });

  describe('allOf if then else', () => {
    const schemaWithAllOf: RJSFSchema = {
      type: 'object',
      properties: {
        street_address: {
          type: 'string',
        },
        country: {
          enum: ['United States of America', 'Canada', 'United Kingdom', 'France'],
        },
      },
      allOf: [
        {
          if: {
            properties: { country: { const: 'United States of America' } },
          },
          then: {
            properties: { zipcode: { type: 'string' } },
          },
        },
        {
          if: {
            properties: { country: { const: 'United Kingdom' } },
          },
          then: {
            properties: { postcode: { type: 'string' } },
          },
        },
        {
          if: {
            properties: { country: { const: 'France' } },
          },
          then: {
            properties: { telephone: { type: 'string' } },
          },
        },
      ],
    };

    it('should render correctly when condition is true in allOf (1)', () => {
      const formData = {
        country: 'United States of America',
      };

      const { node } = createFormComponent({
        schema: schemaWithAllOf,
        initialFormData: formData,
      });

      expect(node.querySelector('input#root_zipcode')).not.toBeNull();
    });

    it('should render correctly when condition is false in allOf (1)', () => {
      const formData = {
        country: '',
      };

      const { node } = createFormComponent({
        schema: schemaWithAllOf,
        initialFormData: formData,
      });

      expect(node.querySelector('input#root_zipcode')).toBeNull();
    });

    it('should render correctly when condition is true in allof (2)', () => {
      const formData = {
        country: 'United Kingdom',
      };

      const { node } = createFormComponent({
        schema: schemaWithAllOf,
        initialFormData: formData,
      });

      expect(node.querySelector('input#root_postcode')).not.toBeNull();
      expect(node.querySelector('input#root_zipcode')).toBeNull();
      expect(node.querySelector('input#root_telephone')).toBeNull();
    });

    it('should render correctly when condition is true in allof (3)', () => {
      const formData = {
        country: 'France',
      };

      const { node } = createFormComponent({
        schema: schemaWithAllOf,
        initialFormData: formData,
      });

      expect(node.querySelector('input#root_postcode')).toBeNull();
      expect(node.querySelector('input#root_zipcode')).toBeNull();
      expect(node.querySelector('input#root_telephone')).not.toBeNull();
    });

    const schemaWithAllOfRef: RJSFSchema = {
      type: 'object',
      properties: {
        street_address: {
          type: 'string',
        },
        country: {
          enum: ['United States of America', 'Canada', 'United Kingdom', 'France'],
        },
      },
      definitions: {
        unitedkingdom: {
          properties: { postcode: { type: 'string' } },
        },
      },
      allOf: [
        {
          if: {
            properties: { country: { const: 'United Kingdom' } },
          },
          then: {
            $ref: '#/definitions/unitedkingdom',
          },
        },
      ],
    };

    it('should render correctly when condition is true when then contains a reference', () => {
      const formData = {
        country: 'United Kingdom',
      };

      const { node } = createFormComponent({
        schema: schemaWithAllOfRef,
        initialFormData: formData,
      });

      expect(node.querySelector('input#root_postcode')).not.toBeNull();
    });
  });

  it('handles additionalProperties with if then else', () => {
    /**
     * Ensures that fields defined in "then" or "else" (e.g. zipcode) are handled
     * with regular form fields, not as additional properties
     */

    const formData = {
      country: 'United States of America',
      zipcode: '12345',
      otherKey: 'otherValue',
    };
    const { node } = createFormComponent({
      schema: {
        ...schema,
        additionalProperties: true,
      },
      initialFormData: formData,
    });

    // The zipcode field exists, but not as an additional property
    expect(node.querySelector('input#root_zipcode')).not.toBeNull();
    expect(node.querySelector('.rjsf-additional-property input#root_zipcode')).toBeNull();

    // The "otherKey" field exists as an additional property
    expect(node.querySelector('.rjsf-additional-property input#root_otherKey')).not.toBeNull();
  });

  it('re-resolves the conditional branch when a field with a default is cleared', async () => {
    const conditionalOnPresence: RJSFSchema = {
      type: 'object',
      properties: {
        a: { type: 'string', default: 'x' },
      },
      if: { required: ['a'] },
      then: { properties: { b: { type: 'string' } } },
    };
    const { node } = createFormComponent({ schema: conditionalOnPresence });

    expect(node.querySelector('#root_b')).not.toBeNull();

    await user.clear(node.querySelector<HTMLInputElement>('#root_a')!);

    expect(node.querySelector('#root_b')).toBeNull();
  });
});

describe("an empty field's then/else const (#5895)", () => {
  it.each<[string, RJSFSchema, unknown]>([
    [
      "fills an object field from the then of its allOf member under allOf: 'skipDefaults', and submits it",
      { type: 'object', allOf: [{ if: { type: 'object' }, then: { const: { a: 1, b: 2 } } }] },
      { a: 1, b: 2 },
    ],
    [
      'fills a number field from the then of its allOf member whose if is {}, which every value meets, and submits it',
      { type: 'number', allOf: [{ if: {}, then: { const: 3 } }] },
      3,
    ],
  ])('%s', async (_name, x, filled) => {
    const { node, onSubmit, onError } = createFormComponent({
      schema: { type: 'object', required: ['x'], properties: { x } },
    });
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expectToHaveBeenCalledWithFormData(onSubmit, { x: filled }, true);
  });
  it('leaves a required number field empty under the then of its allOf member whose if a value decides, so submitting reports it missing', async () => {
    // The browser's own check of the required input would block the submit before the schema's is reported
    const { node, onSubmit, onError } = createFormComponent({
      noHtml5Validate: true,
      schema: {
        type: 'object',
        required: ['x'],
        properties: { x: { type: 'number', allOf: [{ if: { type: 'number' }, then: { const: 3 } }] } },
      },
    });
    expect(node.querySelector<HTMLInputElement>('#root_x')?.value).toBe('');
    await submitForm(node, user);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenLastCalledWith([expect.objectContaining({ name: 'required', property: 'x' })]);
  });
});

describe('null data checked as null for an if (#5916)', () => {
  const x: RJSFSchema = {
    type: ['number', 'null'],
    default: null,
    if: { type: 'null' },
    then: { const: null, title: 'Then' },
    else: { const: 3, title: 'Else' },
  };
  const label = (node: Element) => node.querySelector('label')?.textContent;

  it.each<[string, RJSFSchema, unknown, unknown]>([
    ['as a property starting from its null default', { type: 'object', properties: { x } }, undefined, { x: null }],
    ['as a property holding null form data', { type: 'object', properties: { x } }, { x: null }, { x: null }],
    ['at the root starting from its null default', x, undefined, null],
    ['at the root holding null form data', x, null, null],
  ])('renders and submits the then %s', async (_name, schema, formData, submitted) => {
    const { node, onSubmit, onError } = createFormComponent({ schema, formData });
    expect(label(node)).toMatch(/^Then/);
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expectToHaveBeenCalledWithFormData(onSubmit, submitted, true);
  });

  it('renders the then once the user clears a field to null', async () => {
    const { node, onChange } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          x: { type: ['number', 'null'], if: { type: 'null' }, then: { title: 'Then' }, else: { title: 'Else' } },
        },
      },
      uiSchema: { x: { 'ui:emptyValue': null } },
      formData: { x: 5 },
    });
    expect(label(node)).toMatch(/^Else/);
    await user.clear(screen.getByRole('textbox'));
    expectToHaveBeenCalledWithFormData(onChange, { x: null }, 'root_x');
    expect(label(node)).toMatch(/^Then/);
  });

  it('renders and submits the then an if of only object keywords picks for a root holding null form data', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      if: { required: ['a'] },
      then: { properties: { a: { type: 'number', title: 'A', default: 1 } } },
    };
    const { node, onSubmit, onError } = createFormComponent({ schema, formData: null });
    expect(screen.getByRole('textbox', { name: 'A' })).toHaveValue('1');
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expectToHaveBeenCalledWithFormData(onSubmit, { a: 1 }, true);
  });

  it('renders the else default on the first render once the fill puts {} over a root holding null form data', async () => {
    const schema: RJSFSchema = {
      type: 'object',
      if: { required: ['a'] },
      then: { properties: { a: { type: 'number', title: 'A' } } },
      else: { properties: { c: { type: 'number', title: 'C', default: 2 } } },
    };
    const { node, onSubmit, onError } = createFormComponent({ schema, formData: null });
    expect(screen.getByRole('textbox', { name: 'C' })).toHaveValue('2');
    await submitForm(node, user);
    expect(onError).not.toHaveBeenCalled();
    expectToHaveBeenCalledWithFormData(onSubmit, { c: 2 }, true);
  });

  it('titles a nullable string by the if its null default meets', () => {
    const { node } = createFormComponent({
      schema: {
        type: 'object',
        properties: {
          s: {
            type: ['string', 'null'],
            default: null,
            if: { const: null },
            then: { title: 'Null' },
            else: { title: 'Text' },
          },
        },
      },
    });
    expect(label(node)).toMatch(/^Null/);
  });
});

describe('an option retrieved as part of its field (#5916)', () => {
  const field: RJSFSchema = {
    type: 'string',
    oneOf: [
      { if: { minLength: 3 }, then: { title: 'long', const: 'abc' } },
      { title: 'other', maxLength: 1 },
    ],
  };
  const optionLabels = (node: Element) =>
    [...node.querySelectorAll('#root_x__oneof_select option')].map((option) => option.textContent);

  it("labels an empty field's option as it stands, taking neither branch of its if", () => {
    const { node } = createFormComponent({ schema: { type: 'object', properties: { x: field } } });
    expect(optionLabels(node)).toEqual(['Option 1', 'other']);
  });
  it('labels the option of a field holding a value by the branch its if takes for the value', () => {
    const { node } = createFormComponent({
      schema: { type: 'object', properties: { x: field } },
      formData: { x: 'abcd' },
    });
    expect(optionLabels(node)).toEqual(['long', 'other']);
  });
});

describe("an option's defaults, filled as part of its field (#5916)", () => {
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      x: {
        type: 'string',
        oneOf: [{ if: { minLength: 3 }, then: { title: 'Long', default: 'abcd' } }, { title: 'Other' }],
      },
    },
  };

  it('starts the option empty, taking neither branch, and again after switching away and back', async () => {
    const { node, onChange } = createFormComponent({ schema });
    const input = () => node.querySelector<HTMLInputElement>('#root_x');
    const select = screen.getByRole('combobox');
    expect(input()).toHaveValue('');
    expect(screen.queryByText('Long')).toBeNull();

    await user.selectOptions(select, 'Other');
    await user.selectOptions(select, 'Option 1');

    expect(input()).toHaveValue('');
    expect(screen.queryByText('Long')).toBeNull();
    expectToHaveBeenCalledWithFormData(onChange, {}, 'root_x__oneof_select');
  });
});

describe('an item past one tuple that the other tuple declares (#6000)', () => {
  const optionTexts = (select: Element | null) =>
    [...(select?.querySelectorAll('option') ?? [])].map((option) => option.textContent);

  it("renders the field's positions past a then's shorter tuple from the then's additionalItems", () => {
    const { node } = createFormComponent({
      schema: {
        type: 'array',
        items: [
          { type: 'string', title: 'Unit', enum: ['size', 'text'] },
          { type: 'string', title: 'First' },
          { type: 'string', title: 'Second' },
        ],
        if: { items: [{ const: 'size' }] },
        then: { items: [{}], additionalItems: { enum: ['S', 'M', 'L'] } },
      },
      formData: ['size', 'M', 'L'],
    });
    for (const [id, title] of [
      ['root_1', 'First'],
      ['root_2', 'Second'],
    ]) {
      expect(optionTexts(node.querySelector(`select#${id}`))).toEqual(expect.arrayContaining(['S', 'M', 'L']));
      expect(node.querySelector(`label[for="${id}"]`)).toHaveTextContent(title);
    }
  });
  it("renders a then's positions past the field's shorter tuple from the field's additionalItems", () => {
    const { node } = createFormComponent({
      schema: {
        type: 'array',
        items: [{ type: 'string', title: 'Label' }],
        additionalItems: { type: 'number' },
        if: true,
        then: { items: [{}, { title: 'Width' }, { title: 'Height' }] },
      },
      formData: ['a', 1, 2],
    });
    for (const [id, title] of [
      ['root_1', 'Width'],
      ['root_2', 'Height'],
    ]) {
      expect(node.querySelector(`input#${id}`)).toHaveAttribute('inputmode', 'decimal');
      expect(node.querySelector(`label[for="${id}"]`)).toHaveTextContent(title);
    }
  });
});
