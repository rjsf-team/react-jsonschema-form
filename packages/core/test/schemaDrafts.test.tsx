import type { RJSFSchema } from '@rjsf/utils';
import validator2020 from '@rjsf/validator-ajv8/2020';
import { userEvent } from '@testing-library/user-event';

import { createFormComponent, errorListMessages, input, submitForm } from './testUtils.tsx';

const user = userEvent.setup();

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
  it('still submits a 2020-12 schema whose condition the default validator checked first, with a warning', async () => {
    const schema: RJSFSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { kind: { type: 'string' } },
      if: { properties: { kind: { const: 'a' } } },
      then: { properties: { detail: { type: 'string' } } },
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { node, onError, onSubmit } = createFormComponent({ schema, initialFormData: { kind: 'a' } });
      expect(warn.mock.calls).toEqual([
        [
          'This validator does not support the schema\'s "$schema", "https://json-schema.org/draft/2020-12/schema". Import the validator from "@rjsf/validator-ajv8/2020" instead.',
        ],
      ]);

      await submitForm(node, user);

      expect(onError).not.toHaveBeenCalled();
      expect(onSubmit.mock.lastCall?.[0].formData).toEqual({ kind: 'a' });
    } finally {
      warn.mockRestore();
    }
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
