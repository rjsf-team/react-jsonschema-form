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

  it('merges deletions that overlap', () => {
    expect(
      applyEdits('abcdef', [
        { start: 1, end: 3, text: '' },
        { start: 2, end: 5, text: '' },
      ]),
    ).toBe('af');
  });

  it('drops an edit inside text another edit deletes', () => {
    expect(
      applyEdits('abcdef', [
        { start: 1, end: 5, text: '' },
        { start: 2, end: 3, text: 'x' },
        { start: 4, end: 4, text: 'y' },
      ]),
    ).toBe('af');
  });
});

describe('createEdits()', () => {
  it('removes a node with the whitespace before it, and stops at a comment', () => {
    const source = 'a // c\n  b';
    const edits = createEdits(source);
    edits.remove({ start: 9, end: 10 });
    expect(applyEdits(source, edits.edits)).toBe('a // c');
  });

  it('keeps the line break and indentation before a node with more after it on its line, which a comment above may end on', () => {
    const source = 'a // c\n  b />';
    const edits = createEdits(source);
    edits.remove({ start: 9, end: 10 });
    expect(applyEdits(source, edits.edits)).toBe('a // c\n  />');
  });

  it.each([
    ['a={1} X Y b={2} />', 'a={1} b={2} />'],
    ['<F\n  X Y b={2}\n/>', '<F\n  b={2}\n/>'],
    ['<F a={1}\n  X b={2} />', '<F a={1}\n  b={2} />'],
    ['<F a X Y />', '<F a />'],
    ['<F a X>', '<F a>'],
    ['<F a X Y\n/>', '<F a\n/>'],
    ['<F\n  X Y\n/>', '<F\n/>'],
  ])('removes neighbouring nodes from %j, keeping the spacing around them', (source, expected) => {
    const edits = createEdits(source);
    for (const name of ['X', 'Y']) {
      const start = source.search(new RegExp(`(?<=\\s)${name}(?=[\\s/>])`));
      if (start >= 0) {
        edits.remove({ start, end: start + 1 });
      }
    }
    expect(applyEdits(source, edits.edits)).toBe(expected);
  });

  it('rejects a node with no offsets', () => {
    expect(() => createEdits('').text({})).toThrow('The parser gave a node no offsets');
  });
});
