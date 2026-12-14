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
    // A toolbar that runs out of room wraps its own buttons rather than sticking out past the row
    expect(toolbar).not.toHaveStyle({ flexShrink: '0' });
  });

  test('keeps a wrapped toolbar as far from the next item as from its own', () => {
    const { container } = render(
      <Form
        schema={schema}
        uiSchema={{ 'ui:options': { showCollapseButton: true, itemLabel: 'name' } }}
        initialFormData={[{ name: 'Home', street: 'Main' }]}
        validator={validator}
      />,
    );

    const row = container.querySelector('summary')?.closest('.MuiGrid-container');
    const outerBox = container.querySelector('.MuiPaper-root')?.parentElement;
    const toolbar = screen.getByRole('button', { name: 'Remove Home' }).parentElement;
    // The gap after the item belongs to the row, so a toolbar below the item has 16px on both sides
    expect(row).toHaveStyle({ marginBottom: '16px' });
    expect(outerBox).not.toHaveStyle({ marginBottom: '16px' });
    expect(toolbar).toHaveStyle({ marginTop: '16px' });
  });

  test('keeps an open item its full height and width when its row is stacked as a column', () => {
    const { container } = render(
      <Form
        schema={schema}
        uiSchema={{
          'ui:options': { showCollapseButton: true, itemLabel: 'name' },
          items: { 'ui:options': { mui: { rjsfSlotProps: { arrayItemGridContainer: { direction: 'column' } } } } },
        }}
        initialFormData={[{ name: 'Home', street: 'Main' }]}
        validator={validator}
      />,
    );

    const row = container.querySelector('summary')?.closest('.MuiGrid-container');
    const item = row?.firstElementChild;
    expect(row).toHaveStyle({ flexDirection: 'column' });
    // A grow item has a zero flex-basis, and overflow: auto drops its automatic minimum height, so without these it collapses to 0px in a column
    expect(item).toHaveStyle({ minHeight: 'min-content', width: '100%' });
  });

  test('keeps an item without a disclosure centred on its fields', () => {
    render(<Form schema={schema} initialFormData={[{ name: 'Home', street: 'Main' }]} validator={validator} />);

    const toolbar = screen.getByRole('button', { name: 'Remove' }).parentElement;
    expect(toolbar?.closest('.MuiGrid-container')).toHaveStyle({ alignItems: 'center' });
    expect(toolbar).toHaveStyle({ marginTop: '-12px' });
  });
});
