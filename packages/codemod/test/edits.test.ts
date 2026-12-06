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

  it('keeps its line break where code follows it on its line, which would land behind a comment above', () => {
    const source = 'a // c\n  b d';
    const edits = createEdits(source);
    edits.remove({ start: 9, end: 10 });
    expect(applyEdits(source, edits.edits)).toBe('a // c\n  d');
  });

  it('removes two nodes on one line where the first starts it', () => {
    const source = 'a\n  b c\nd';
    const edits = createEdits(source);
    edits.remove({ start: 4, end: 5 });
    edits.remove({ start: 6, end: 7 });
    expect(applyEdits(source, edits.edits)).toBe('a\n  \nd');
  });

  it('removes a comment after a node that starts its line, and keeps one after a node that shares it', () => {
    const alone = 'a\n  b // about b\nc';
    const startsLine = createEdits(alone);
    startsLine.remove({ start: 4, end: 5 });
    expect(applyEdits(alone, startsLine.edits)).toBe('a\nc');

    const shared = 'a b // about a and b\nc';
    const sharesLine = createEdits(shared);
    sharesLine.remove({ start: 2, end: 3 });
    expect(applyEdits(shared, sharesLine.edits)).toBe('a // about a and b\nc');
  });

  it('rejects a node with no offsets', () => {
    expect(() => createEdits('').text({})).toThrow('The parser gave a node no offsets');
  });
});
