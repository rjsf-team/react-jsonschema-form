import { typeChangeClears } from '../src/index.ts';

describe('typeChangeClears()', () => {
  it.each<[unknown, unknown, unknown, boolean]>([
    ['string', 'string', 'a', false],
    ['string', ['string', 'null'], 'a', false],
    [['string', 'null'], 'string', 'a', false],
    [['string', 'null'], 'string', null, true],
    ['integer', 'number', 1, false],
    ['number', 'integer', 1, false],
    ['number', 'integer', 1.5, true],
    [['integer', 'null'], ['null', 'number'], null, false],
    ['string', 'number', 'a', true],
    ['string', 'number', 5, false],
    ['array', ['array', 'null'], [], false],
    ['array', 'object', [], true],
    ['string', 'number', undefined, true],
    ['integer', 'number', undefined, false],
    [undefined, 'number', 'a', false],
    ['string', undefined, 'a', false],
  ])('%j to %j holding %j is %s', (oldType, newType, value, expected) => {
    expect(typeChangeClears(oldType, newType, value)).toBe(expected);
  });

  it('keeps a null the new schema allows by nullable: true', () => {
    expect(typeChangeClears(['number', 'null'], 'string', null)).toBe(true);
    expect(typeChangeClears(['number', 'null'], 'string', null, true)).toBe(false);
    expect(typeChangeClears(['number', 'null'], 'string', 1, true)).toBe(true);
  });
});
