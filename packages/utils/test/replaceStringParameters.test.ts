import replaceStringParameters from '../src/replaceStringParameters.ts';

const PARAMS = ['one', 'two'];
const FUNKY_PARAMS = ['o%20n%20e'];
const REPLACEABLE = 'String with %1 replaceable parameters %2';
const REPLACED = 'String with one replaceable parameters two';
const NO_REPLACEABLE = 'String without replaceable parameter';
const REPLACED_FUNKY = 'String with o%20n%20e replaceable parameters %2';

describe('replaceStringParameters()', () => {
  it('returns inputString when there are no parameters', () => {
    expect(replaceStringParameters(REPLACEABLE)).toBe(REPLACEABLE);
  });
  it('returns same string as input string when there are no replaceable params', () => {
    expect(replaceStringParameters(NO_REPLACEABLE, PARAMS)).toEqual(NO_REPLACEABLE);
  });
  it('returns string as input string when there are no replaceable params', () => {
    expect(replaceStringParameters(REPLACEABLE, PARAMS)).toEqual(REPLACED);
  });
  it('returns string with funky strings when replaceable params', () => {
    expect(replaceStringParameters(REPLACEABLE, FUNKY_PARAMS)).toEqual(REPLACED_FUNKY);
  });
  it('replaces every occurrence of a placeholder', () => {
    expect(replaceStringParameters('%1 and %1', ['one'])).toBe('one and one');
  });
  it('preserves placeholder text in a field title', () => {
    expect(replaceStringParameters('%1 (%2)', ['%2', '3'])).toBe('%2 (3)');
  });
  it('handles multi-digit indexes and leaves unavailable ones intact', () => {
    expect(
      replaceStringParameters(
        '%10 / %11 / %1',
        Array.from({ length: 10 }, (_, i) => String(i + 1)),
      ),
    ).toBe('10 / %11 / 1');
  });
});
