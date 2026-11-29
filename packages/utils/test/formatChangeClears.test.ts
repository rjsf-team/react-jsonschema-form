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
    ['date-time', 'abcd', true],
    ['date-time', '2026-01-02T10:00:00Z', false],
    ['iso-date-time', 'abcd', true],
    ['iso-date-time', '2026-01-02T10:00:00Z', false],
    ['email', 'abcd', false],
    [undefined, 'abcd', false],
    ['date', '', false],
    ['date', 5, false],
    ['date', undefined, false],
  ])('a format that becomes %j clears %j: %s', (format, value, expected) => {
    expect(formatChangeClears(undefined, format, value)).toBe(expected);
    expect(formatChangeClears('uri', format, value)).toBe(expected);
  });

  it('keeps a value the same format already held', () => {
    expect(formatChangeClears('date', 'date', 'abcd')).toBe(false);
  });
});
