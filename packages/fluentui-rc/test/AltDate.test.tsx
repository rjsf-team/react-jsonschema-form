import { altDateTests } from '@rjsf/snapshot-tests';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen, within } from '@testing-library/react';

import Form from '../src/index.ts';

altDateTests(Form);

describe("fluentui-rc's AltDateWidget", () => {
  const schema: RJSFSchema = { type: 'string', title: 'When' };

  test('lays its parts and its own buttons out in a wrapping row', () => {
    render(<Form schema={schema} uiSchema={{ 'ui:widget': 'alt-date' }} validator={validator} />);
    const group = screen.getByRole('group', { name: 'When' });

    expect(group).toHaveStyle({ display: 'flex', flexWrap: 'wrap' });
    expect(within(group).getAllByRole('combobox')).toHaveLength(3);
    expect(within(group).getByRole('button', { name: 'Now' })).toHaveClass('fui-Button', 'rjsf-btn-now');
    expect(within(group).getByRole('button', { name: 'Clear' })).toHaveClass('fui-Button', 'rjsf-btn-clear');
  });

  test("shows an empty part's name", () => {
    render(<Form schema={schema} uiSchema={{ 'ui:widget': 'alt-datetime' }} validator={validator} />);
    for (const part of ['year', 'month', 'day', 'hour', 'minute', 'second']) {
      expect(screen.getByRole('combobox', { name: `When, ${part}` })).toHaveTextContent(part);
    }
  });
});
