/** A replacement of `source.slice(start, end)` with `text`; an insertion has `start === end` */
export interface Edit {
  start: number;
  end: number;
  text: string;
}

/** A node as the parser gives it, with its offsets in the source */
interface Located {
  start?: number | null;
  end?: number | null;
}

/** The node's offsets in the source it was parsed from */
export function rangeOf(node: unknown): [number, number] {
  const { start, end } = node as Located;
  if (typeof start !== 'number' || typeof end !== 'number') {
    throw new Error('The parser gave a node no offsets');
  }
  return [start, end];
}

/**
 * Collects the edits one transform makes to one file's source. Transforms change text in place, rather than having the
 * syntax tree reprinted, so everything they don't change keeps its formatting and comments.
 */
export function createEdits(source: string) {
  const edits: Edit[] = [];
  const spaceBefore = (offset: number) => /\s*$/.exec(source.slice(0, offset))?.[0] ?? '';
  return {
    edits,
    /** The source text of a node */
    text: (node: unknown) => source.slice(...rangeOf(node)),
    replace(node: unknown, text: string) {
      const [start, end] = rangeOf(node);
      edits.push({ start, end, text });
    },
    /** Replaces the text from the end of `node` to the end of `through`, which contains it */
    replaceAfter(node: unknown, through: unknown, text: string) {
      const [, start] = rangeOf(node);
      const [, end] = rangeOf(through);
      edits.push({ start, end, text });
    },
    insertBefore(node: unknown, text: string) {
      const [start] = rangeOf(node);
      edits.push({ start, end: start, text });
    },
    insertAfter(node: unknown, text: string) {
      const [, end] = rangeOf(node);
      edits.push({ start: end, end, text });
    },
    /**
     * Removes a node and the whitespace before it, which leaves a comment above it in place, and, where it starts its
     * line, a comment after it on that line, which could only be about it. Where more follows on its line, it takes the
     * space after it instead, which keeps the line's indentation and a line break that may end a `//` comment above it.
     * Returns whether its line went with it
     */
    remove(node: unknown): boolean {
      const [start, end] = rangeOf(node);
      const before = spaceBefore(start);
      const rest = source.slice(end);
      const startsLine = before.length === start || /[\r\n]/.test(before);
      // A comment after code before it on its line may be about that code too
      const comment = startsLine ? (/^[ \t]*(?:\/\/[^\r\n]*|\/\*(?:(?!\*\/)[^\r\n])*\*\/)/.exec(rest)?.[0] ?? '') : '';
      if (/^[ \t]*(?:\r?\n|$)/.test(rest.slice(comment.length))) {
        edits.push({ start: start - before.length, end: end + comment.length, text: '' });
        return startsLine;
      }
      edits.push({ start, end: end + (/^[ \t]*/.exec(rest)?.[0].length ?? 0), text: '' });
      return false;
    },
    /**
     * Adds a sibling after a node, separated from it as the node is from what comes before it, so a new attribute or
     * property goes on its own line where the node is on its own line. `separator` goes between them, such as `,`.
     */
    insertSiblingAfter(node: unknown, text: string, separator = '') {
      const [start, end] = rangeOf(node);
      edits.push({ start: end, end, text: `${separator}${spaceBefore(start) || ' '}${text}` });
    },
  };
}

export type Edits = ReturnType<typeof createEdits>;

/**
 * Applies edits that don't overlap, in source order; insertions at one offset keep the order they were made in, and go
 * before a replacement that starts there. An edit inside text another edit deletes is dropped, since the text is gone.
 */
export function applyEdits(source: string, edits: readonly Edit[]): string {
  const sorted = edits
    .map((edit, index) => ({ ...edit, index }))
    .sort((a, b) => a.start - b.start || Number(a.end > a.start) - Number(b.end > b.start) || a.index - b.index);
  let output = '';
  let at = 0;
  let deleted = false;
  for (const { start, end, text } of sorted) {
    if (start >= at) {
      output += source.slice(at, start) + text;
      at = end;
      deleted = text === '' && end > start;
    } else if (deleted && text === '') {
      // Neighbouring removals may each take the space between them
      at = Math.max(at, end);
    } else if (!(deleted && end <= at)) {
      throw new Error(`Two edits overlap at offset ${start}`);
    }
  }
  return output + source.slice(at);
}
