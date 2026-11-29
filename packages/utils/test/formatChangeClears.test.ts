import type { RJSFSchema } from '../src/index.ts';
import { formatChangeClears } from '../src/index.ts';

describe('formatChangeClears()', () => {
  it.each<[unknown, unknown, boolean]>([
    ['date', 'abcd', true],
    ['date', '2026-01-02', false],
    ['date', '2026-01-02T10:00:00Z', true],
    ['time', 'abcd', true],
    ['time', '10:00', false],
    ['time', '10:00:00', false],
    ['time', '10:00:00.5Z', false],
    ['time', '10:00:00+02:00', false],
    ['time', '10:00:00+02', false],
    ['time', '10:00:00+0200', false],
    ['time', '10:00:00.123456Z', false],
    ['time', '99:99', true],
    ['iso-time', 'abcd', true],
    ['iso-time', '10:00:00', false],
    ['date', '2026-13-45', true],
    ['datetime', 'abcd', true],
    ['date-time', 'abcd', true],
    ['date-time', '2026-01-02T10:00:00Z', false],
    ['iso-date-time', 'abcd', true],
    ['iso-date-time', '2026-01-02T10:00:00Z', false],
    ['iso-date-time', '2026-01-02T10:00:00.123456', false],
    ['iso-date-time', '2026-01-02', false],
    // The input shows the text as it is, where a `date-time` one shows the date it reads it as
    ['iso-date-time', 'March 5, 2026', true],
    ['date-time', 'March 5, 2026', false],
    ['email', 'abcd', false],
    [undefined, 'abcd', false],
    ['date', '', false],
    ['date', 5, false],
    ['date', undefined, false],
  ])('a format that becomes %j clears %j: %s', (format, value, expected) => {
    expect(formatChangeClears(undefined, format, value)).toBe(expected);
    expect(formatChangeClears('uri', format, value)).toBe(expected);
  });

  it.each<[RJSFSchema['type'], boolean]>([
    ['string', true],
    [['null', 'string'], true],
    [['string', 'number'], true],
    [['number', 'string'], false],
    [['boolean', 'string'], false],
  ])('a format under the type %j clears a string its input hides: %s', (type, expected) => {
    expect(formatChangeClears(undefined, 'date', 'abcd', type)).toBe(expected);
  });

  it('keeps a value the same format already held', () => {
    expect(formatChangeClears('date', 'date', 'abcd')).toBe(false);
  });
});
