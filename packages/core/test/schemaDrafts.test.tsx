import type { RJSFSchema } from '@rjsf/utils';
import { customizeValidator } from '@rjsf/validator-ajv8';
import validator2020, { customizeValidator as customizeValidator2020 } from '@rjsf/validator-ajv8/2020';
import { screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import {
  createFormComponent,
  errorListMessages,
  input,
  setupConsoleWarnSuppression,
  submitForm,
} from './testUtils.tsx';

const user = userEvent.setup();

const DRAFT_07 = 'http://json-schema.org/draft-07/schema#';
const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';

/** A field offering two options under `keyword` */
const choice = (keyword: 'oneOf' | 'anyOf'): RJSFSchema => ({
  [keyword]: [
    { title: 'Text', type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    { title: 'Count', type: 'object', properties: { count: { type: 'number' } }, required: ['count'] },
  ],
});
const condition: RJSFSchema = {
  type: 'object',
  properties: { kind: { type: 'string' } },
  if: { properties: { kind: { const: 'a' } } },
  then: { properties: { detail: { type: 'string' } } },
};
const nested = (inner: RJSFSchema): RJSFSchema => ({ type: 'object', properties: { inner } });

/** Schemas the form asks the validator's `isValid()` about while it renders, each with data it holds as valid */
const ASKED_WHILE_RENDERING: [string, RJSFSchema, unknown][] = [
  ['a oneOf at the root', choice('oneOf'), { text: 'x' }],
  ['an anyOf at the root', choice('anyOf'), { text: 'x' }],
  ['an if at the root', condition, { kind: 'a' }],
  ['a nested oneOf', nested(choice('oneOf')), { inner: { text: 'x' } }],
  ['a nested anyOf', nested(choice('anyOf')), { inner: { text: 'x' } }],
  ['a nested if', nested(condition), { inner: { kind: 'a' } }],
  ['a oneOf at the root and an $id', { $id: 'https://example.com/form.json', ...choice('oneOf') }, { text: 'x' }],
];

describe('a schema that declares its JSON Schema draft', () => {
  const draft2020: RJSFSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'array',
    prefixItems: [{ type: 'string' }, { type: 'number' }],
  };

  it('names the validator to import when the default validator is handed a 2020-12 schema', async () => {
    const message =
      'This validator does not support the schema\'s "$schema", "https://json-schema.org/draft/2020-12/schema". Import the validator from "@rjsf/validator-ajv8/2020" instead.';
    const { node, onError, onSubmit } = createFormComponent({ schema: draft2020, initialFormData: ['a', 1] });

    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenLastCalledWith([{ stack: message }]);
    expect(errorListMessages(node)).toEqual([message]);
  });
  it('submits a 2020-12 schema with the validator of @rjsf/validator-ajv8/2020', async () => {
    const { node, onError, onSubmit } = createFormComponent(
      { schema: draft2020, initialFormData: ['a', 1] },
      validator2020,
    );

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit.mock.lastCall?.[0].formData).toEqual(['a', 1]);
  });
  it('checks each position of a 2020-12 tuple with that validator', async () => {
    const { node, onSubmit } = createFormComponent(
      { schema: draft2020, initialFormData: ['a', 1], noHtml5Validate: true },
      validator2020,
    );

    await user.clear(input(node, 'root_1'));
    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(errorListMessages(node)).toEqual(['.1 must be number']);
  });
  it('names the validator to import when that validator is handed a draft-07 schema', async () => {
    const message =
      'This validator does not support the schema\'s "$schema", "http://json-schema.org/draft-07/schema#". Import the validator from "@rjsf/validator-ajv8" instead.';
    const schema: RJSFSchema = { $schema: 'http://json-schema.org/draft-07/schema#', type: 'string' };
    const { node, onError } = createFormComponent({ schema, initialFormData: 'a' }, validator2020);

    await submitForm(node, user);

    expect(onError).toHaveBeenLastCalledWith([{ stack: message }]);
  });
});

describe.each([
  ['the default validator', DRAFT_2020_12, customizeValidator, '@rjsf/validator-ajv8/2020'],
  ['the validator of @rjsf/validator-ajv8/2020', DRAFT_07, customizeValidator2020, '@rjsf/validator-ajv8'],
] as const)('%s and a schema declaring %s', (_, $schema, customize, entry) => {
  const message = `This validator does not support the schema's "$schema", "${$schema}". Import the validator from "${entry}" instead.`;
  const warned = setupConsoleWarnSuppression();

  describe.each(ASKED_WHILE_RENDERING)('with %s', (__, shape, initialFormData) => {
    const schema: RJSFSchema = { $schema, ...shape };

    it('reports the error on submit, and warns once while rendering', async () => {
      const { node, onError, onSubmit } = createFormComponent({ schema, initialFormData }, customize());
      expect(warned.consoleSpy.mock.calls).toEqual([[message]]);

      await submitForm(node, user);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onError).toHaveBeenLastCalledWith([{ stack: message }]);
      expect(errorListMessages(node)).toEqual([message]);
    });
    it('reports the error on a change under live validation', async () => {
      const { node, onChange } = createFormComponent(
        { schema, initialFormData, liveValidate: 'onChange' },
        customize(),
      );

      await user.type(screen.getAllByRole('textbox')[0], 'y');

      expect(onChange.mock.lastCall?.[0].errors).toEqual([{ stack: message }]);
      expect(errorListMessages(node)).toEqual([message]);
    });
  });

  it('reports the error on submit once isValid() was asked about the schema before the form rendered', async () => {
    const schema: RJSFSchema = { $schema, type: 'string' };
    const validator = customize();
    expect(validator.isValid({ type: 'string' }, 'a', schema)).toBe(true);
    const { node, onError, onSubmit } = createFormComponent({ schema, initialFormData: 'a' }, validator);

    await submitForm(node, user);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onError).toHaveBeenLastCalledWith([{ stack: message }]);
  });
});

describe.each([
  ['the default validator', 'no draft', customizeValidator, {}],
  ['the default validator', 'draft-07', customizeValidator, { $schema: DRAFT_07 }],
  ['the validator of @rjsf/validator-ajv8/2020', 'no draft', customizeValidator2020, {}],
  ['the validator of @rjsf/validator-ajv8/2020', '2020-12', customizeValidator2020, { $schema: DRAFT_2020_12 }],
] as const)('%s and a schema declaring %s', (_, __, customize, declared) => {
  const warned = setupConsoleWarnSuppression();

  it.each(ASKED_WHILE_RENDERING)('validates one with %s as before', async (___, shape, initialFormData) => {
    const { node, onChange, onError, onSubmit } = createFormComponent(
      { schema: { ...declared, ...shape }, initialFormData, liveValidate: 'onChange' },
      customize(),
    );

    await user.type(screen.getAllByRole('textbox')[0], 'y');

    expect(onChange.mock.lastCall?.[0].errors).toEqual([]);

    await submitForm(node, user);

    expect(onError).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(warned.consoleSpy).not.toHaveBeenCalled();
  });
});
