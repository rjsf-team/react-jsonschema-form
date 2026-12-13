import { arrayTests } from '@rjsf/snapshot-tests';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen } from '@testing-library/react';

import WrappedForm from './WrappedForm.tsx';

arrayTests(WrappedForm);

describe('mantine ArrayFieldItemTemplate', () => {
  const schema: RJSFSchema = {
    type: 'array',
    items: { type: 'object', properties: { name: { type: 'string' }, street: { type: 'string' } } },
  };

  test('aligns an open item toolbar with the top of its disclosure', () => {
    const { container } = render(
      <WrappedForm
        schema={schema}
        uiSchema={{ 'ui:options': { showCollapseButton: true, itemLabel: 'name' } }}
        initialFormData={[{ name: 'Home', street: 'Main' }]}
        validator={validator}
      />,
    );

    expect(container.querySelector('details')).toHaveAttribute('open');
    const row = container.querySelector('summary')?.closest('.mantine-Flex-root');
    expect(row).toContainElement(screen.getByRole('button', { name: 'Remove Home' }));
    expect(row).toHaveStyle({ alignItems: 'start' });
  });

  test('keeps an item without a disclosure aligned to the bottom of its fields', () => {
    render(<WrappedForm schema={schema} initialFormData={[{ name: 'Home', street: 'Main' }]} validator={validator} />);

    const row = screen.getByRole('button', { name: 'Remove' }).closest('.mantine-Flex-root');
    expect(row).toHaveStyle({ alignItems: 'end' });
  });
});
