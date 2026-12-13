import { altDateTests } from '@rjsf/snapshot-tests';
import type { RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen, within } from '@testing-library/react';

import Form from '../src/index.ts';

altDateTests(Form);

describe("mui's AltDateWidget", () => {
  const schema: RJSFSchema = { type: 'string', title: 'When' };

  test('lays its parts and its own buttons out in a wrapping row', () => {
    render(<Form schema={schema} uiSchema={{ 'ui:widget': 'alt-date' }} validator={validator} />);
    const group = screen.getByRole('group', { name: 'When' });

    expect(group).toHaveStyle({ display: 'flex', flexWrap: 'wrap' });
    expect(within(group).getAllByRole('combobox')).toHaveLength(3);
    expect(within(group).getByRole('button', { name: 'Now' })).toHaveClass('MuiButton-root', 'rjsf-btn-now');
    expect(within(group).getByRole('button', { name: 'Clear' })).toHaveClass('MuiButton-root', 'rjsf-btn-clear');
  });

  test("shows an empty part's name, and a set part's value", () => {
    const { rerender } = render(
      <Form schema={schema} uiSchema={{ 'ui:widget': 'alt-datetime' }} validator={validator} />,
    );
    for (const part of ['year', 'month', 'day', 'hour', 'minute', 'second']) {
      expect(screen.getByRole('combobox', { name: `When, ${part}` })).toHaveTextContent(part);
    }

    rerender(
      <Form
        schema={schema}
        uiSchema={{ 'ui:widget': 'alt-datetime' }}
        validator={validator}
        formData='2021-06-15T12:00:00.000Z'
      />,
    );
    expect(screen.getByRole('combobox', { name: 'When, year' })).toHaveTextContent('2021');
  });

  test('gives its parts only the size and variant of the mui props', () => {
    const mui = { size: 'small', variant: 'filled', id: 'mine', helperText: 'Mine' };
    const { container } = render(
      <Form schema={schema} uiSchema={{ 'ui:widget': 'alt-date', 'ui:options': { mui } }} validator={validator} />,
    );

    const parts = screen.getAllByRole('combobox');
    expect(parts.map((part) => part.id)).toEqual(['root__year', 'root__month', 'root__day']);
    parts.forEach((part) =>
      expect(part.closest('.MuiInputBase-root')).toHaveClass('MuiFilledInput-root', 'MuiInputBase-sizeSmall'),
    );
    expect(container).not.toHaveTextContent('Mine');
    // The part's name stays beside them
    expect(parts[0]).toHaveTextContent('year');
  });
});
