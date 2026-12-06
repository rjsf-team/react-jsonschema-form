import { applyEdits, createEdits } from '../src/v7/edits.ts';

describe('applyEdits()', () => {
  it('applies edits in source order, and insertions at one offset in the order they were made', () => {
    expect(
      applyEdits('abcdef', [
        { start: 4, end: 5, text: 'E' },
        { start: 1, end: 1, text: '1' },
        { start: 1, end: 1, text: '2' },
        { start: 0, end: 1, text: '' },
      ]),
    ).toBe('12bcdEf');
  });

  it('rejects edits that overlap', () => {
    expect(() =>
      applyEdits('abcdef', [
        { start: 0, end: 3, text: 'x' },
        { start: 2, end: 4, text: 'y' },
      ]),
    ).toThrow('Two edits overlap at offset 2');
  });
});

describe('createEdits()', () => {
  it('removes a node with the whitespace before it, and stops at a comment', () => {
    const source = 'a // c\n  b';
    const edits = createEdits(source);
    edits.remove({ start: 9, end: 10 });
    expect(applyEdits(source, edits.edits)).toBe('a // c');
  });

  it('rejects a node with no offsets', () => {
    expect(() => createEdits('').text({})).toThrow('The parser gave a node no offsets');
  });
});
