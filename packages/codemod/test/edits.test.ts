import { applyEdits, createEdits, offsetBefore } from '../src/v7/edits.ts';
import type { Edit } from '../src/v7/edits.ts';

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

  it('maps an offset in its output back through deletions it merged and text it inserted', () => {
    const applied: Edit[] = [];
    applyEdits(
      'abcdef',
      [
        { start: 1, end: 3, text: '' },
        { start: 2, end: 5, text: '' },
        { start: 5, end: 5, text: 'XY' },
      ],
      applied,
    );
    expect([0, 1, 2, 3].map((offset) => offsetBefore(applied, offset))).toEqual([0, 5, 5, 5]);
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

  it('keeps its line break where code follows it on its line, which would land behind a comment above', () => {
    const source = 'a // c\n  b d';
    const edits = createEdits(source);
    edits.remove({ start: 9, end: 10 });
    expect(applyEdits(source, edits.edits)).toBe('a // c\n  d');
  });

  it('removes a node that starts the file with the blank lines after it, leaving no blank first line', () => {
    const source = 'a\n\n  b';
    const edits = createEdits(source);
    edits.remove({ start: 0, end: 1 });
    expect(applyEdits(source, edits.edits)).toBe('  b');
  });

  it('removes two nodes that fill a line with the line', () => {
    const source = 'a\n  b c\nd';
    const edits = createEdits(source);
    edits.remove({ start: 4, end: 5 });
    edits.remove({ start: 6, end: 7 });
    expect(applyEdits(source, edits.edits)).toBe('a\nd');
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

  it.each(['// eslint-disable-next-line x', '/* @ts-expect-error */'])(
    'keeps a %j after a node that starts its line, since it governs the line after',
    (directive) => {
      const source = `a\n  b ${directive}\nc`;
      const edits = createEdits(source);
      edits.remove({ start: 4, end: 5 });
      expect(applyEdits(source, edits.edits)).toBe(`a\n  ${directive}\nc`);
    },
  );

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

  it('says whether a removed node’s line goes, counting a node removed beside it on that line', () => {
    const edits = createEdits('<F\n  X Y\n  b\n/>');
    edits.remove({ start: 5, end: 6 });
    expect(edits.takesLine({ start: 5, end: 6 })).toBe(false);
    edits.remove({ start: 7, end: 8 });
    expect(edits.takesLine({ start: 5, end: 6 })).toBe(true);
    expect(edits.takesLine({ start: 11, end: 12 })).toBe(false);
  });

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
  ])('puts a sibling after a node that follows a blank line without repeating the blank line (%s)', (_, eol) => {
    const source = `{${eol}  a: 1,${eol}${eol}  b: 2,${eol}}`;
    const start = source.indexOf('b');
    const edits = createEdits(source);
    edits.insertSiblingAfter({ start, end: start + 4 }, 'c: 3', ',');
    expect(applyEdits(source, edits.edits)).toBe(`{${eol}  a: 1,${eol}${eol}  b: 2,${eol}  c: 3,${eol}}`);
  });

  it.each([
    ['a run before one kept, up to it', [0, 1], '[c, d]'],
    ['a run at the end, from the one before it', [2, 3], '[a, b]'],
    ['runs on both sides of one kept', [0, 2, 3], '[b]'],
    ['every item', [0, 1, 2, 3], '[]'],
  ])('removes list items: %s', (_, indexes, expected) => {
    const source = '[a, b, c, d]';
    const items = [1, 4, 7, 10].map((start) => ({ start, end: start + 1 }));
    const edits = createEdits(source);
    edits.removeItems(items, new Set(indexes.map((index) => items[index])));
    expect(applyEdits(source, edits.edits)).toBe(expected);
  });

  it('keeps a trailing comma after the last item kept', () => {
    const source = '{\n  a: 1,\n  b: 2,\n}';
    const items = [
      { start: 4, end: 8 },
      { start: 12, end: 16 },
    ];
    const edits = createEdits(source);
    edits.removeItems(items, new Set([items[1]]));
    expect(applyEdits(source, edits.edits)).toBe('{\n  a: 1,\n}');
  });

  it('keeps a comment after the last item kept, on its line', () => {
    const source = '{\n  a: 1, // about a\n  b: 2\n}';
    const items = [
      { start: 4, end: 8 },
      { start: 23, end: 27 },
    ];
    const edits = createEdits(source);
    edits.removeItems(items, new Set([items[1]]));
    expect(applyEdits(source, edits.edits)).toBe('{\n  a: 1, // about a\n}');
  });

  it('keeps every comment after the last item kept, on its line', () => {
    const source = '{\n  a: 1, /* x */ /* y */\n  b: 2\n}';
    const items = [
      { start: 4, end: 8 },
      { start: 28, end: 32 },
    ];
    const edits = createEdits(source);
    edits.removeItems(items, new Set([items[1]]));
    expect(applyEdits(source, edits.edits)).toBe('{\n  a: 1, /* x */ /* y */\n}');
  });

  it('takes a comment after the last item it removes, on its line, rather than leaving it on the one before', () => {
    const source = '{\n  a: 1,\n  b: 2, // about b\n}';
    const items = [
      { start: 4, end: 8 },
      { start: 12, end: 16 },
    ];
    const edits = createEdits(source);
    edits.removeItems(items, new Set([items[1]]));
    expect(applyEdits(source, edits.edits)).toBe('{\n  a: 1,\n}');
  });

  it('takes the comma after a block comment ending the last item it removes, rather than leaving a second comma', () => {
    const source = '{\n  a: 1,\n  b: 2 /* x */,\n}';
    const items = [
      { start: 4, end: 8 },
      { start: 12, end: 16 },
    ];
    const edits = createEdits(source);
    edits.removeItems(items, new Set([items[1]]));
    expect(applyEdits(source, edits.edits)).toBe('{\n  a: 1,\n}');
  });

  it('keeps the line break before a closing brace on the last removed item’s line, out of a comment before it', () => {
    const source = '{\n  a: 1, // about a\n  b: 2 }';
    const items = [
      { start: 4, end: 8 },
      { start: 23, end: 27 },
    ];
    const edits = createEdits(source);
    edits.removeItems(items, new Set([items[1]]));
    expect(applyEdits(source, edits.edits)).toBe('{\n  a: 1, // about a\n  }');
  });

  it.each([
    ['{\n  a: 1,\n}', 4, 8],
    ['{ a: 1 }', 2, 6],
  ])('removes the space around an only item in %j, leaving empty braces', (source, start, end) => {
    const items = [{ start, end }];
    const edits = createEdits(source);
    edits.removeItems(items, new Set(items));
    expect(applyEdits(source, edits.edits)).toBe('{}');
  });

  it('keeps the line break ending a comment after the opening brace when removing an only item', () => {
    const source = '{ // about it\n  a: 1,\n}';
    const items = [{ start: 16, end: 20 }];
    const edits = createEdits(source);
    edits.removeItems(items, new Set(items));
    expect(applyEdits(source, edits.edits)).toBe('{ // about it\n}');
  });

  it('puts siblings on the lines after a node that follows a blank line, without repeating the blank line', () => {
    const source = '{\n  a: 1,\n\n  b: 2,\n}';
    const edits = createEdits(source);
    edits.insertSiblingAfter({ start: 13, end: 17 }, ['c: 3', 'd: 4'], ',');
    expect(applyEdits(source, edits.edits)).toBe('{\n  a: 1,\n\n  b: 2,\n  c: 3,\n  d: 4,\n}');
  });

  it('keeps a CRLF line break between siblings after a node that follows a blank line', () => {
    const source = '{\r\n  a: 1,\r\n\r\n  b: 2,\r\n}';
    const edits = createEdits(source);
    edits.insertSiblingAfter({ start: 16, end: 20 }, ['c: 3', 'd: 4'], ',');
    expect(applyEdits(source, edits.edits)).toBe('{\r\n  a: 1,\r\n\r\n  b: 2,\r\n  c: 3,\r\n  d: 4,\r\n}');
  });

  it('rejects a node with no offsets', () => {
    expect(() => createEdits('').text({})).toThrow('The parser gave a node no offsets');
  });
});
