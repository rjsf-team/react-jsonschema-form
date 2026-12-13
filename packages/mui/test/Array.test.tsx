import { arrayTests } from '@rjsf/snapshot-tests';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen } from '@testing-library/react';

import Form from '../src/index.ts';

arrayTests(Form);

describe('mui ArrayFieldItemTemplate', () => {
  const schema: RJSFSchema = {
    type: 'array',
    items: { type: 'object', properties: { name: { type: 'string' }, street: { type: 'string' } } },
  };

  test('aligns an open item toolbar with the top of its disclosure', () => {
    const { container } = render(
      <Form
        schema={schema}
        uiSchema={{ 'ui:options': { showCollapseButton: true, itemLabel: 'name' } }}
        initialFormData={[{ name: 'Home', street: 'Main' }]}
        validator={validator}
      />,
    );

    expect(container.querySelector('details')).toHaveAttribute('open');
    const row = container.querySelector('summary')?.closest('.MuiGrid-container');
    const toolbar = screen.getByRole('button', { name: 'Remove Home' }).parentElement;
    expect(row).toContainElement(toolbar);
    expect(row).toHaveStyle({ alignItems: 'flex-start' });
    // The item's inner Box pads its content by 16px, so the toolbar drops by as much to meet the summary
    expect(toolbar).toHaveStyle({ marginTop: '16px' });
  });

  test('lets an open item toolbar wrap below its item only once the item would get narrower than 200px', () => {
    const { container } = render(
      <Form
        schema={schema}
        uiSchema={{ 'ui:options': { showCollapseButton: true, itemLabel: 'name' } }}
        initialFormData={[{ name: 'Home', street: 'Main' }]}
        validator={validator}
      />,
    );

    const row = container.querySelector('summary')?.closest('.MuiGrid-container');
    const item = row?.firstElementChild;
    const toolbar = screen.getByRole('button', { name: 'Remove Home' }).parentElement;
    // The breakpoints follow the window, not the form, so the item takes what the toolbar leaves instead
    expect(row).toHaveStyle({ flexWrap: 'wrap' });
    expect(item).toHaveStyle({ flexGrow: '1', minWidth: 'min(100%, 200px)' });
    expect(toolbar).toHaveStyle({ flexShrink: '0' });
  });

  test('keeps an item without a disclosure centred on its fields', () => {
    render(<Form schema={schema} initialFormData={[{ name: 'Home', street: 'Main' }]} validator={validator} />);

    const toolbar = screen.getByRole('button', { name: 'Remove' }).parentElement;
    expect(toolbar?.closest('.MuiGrid-container')).toHaveStyle({ alignItems: 'center' });
    expect(toolbar).toHaveStyle({ marginTop: '-12px' });
  });
});
