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
  return {
    edits,
    /** The source text of a node */
    text: (node: unknown) => source.slice(...rangeOf(node)),
    replace(node: unknown, text: string) {
      const [start, end] = rangeOf(node);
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
     * line, a comment after it on that line, which could only be about it. Returns whether its line went with it
     */
    remove(node: unknown): boolean {
      const [start, end] = rangeOf(node);
      let from = start;
      while (from > 0 && /\s/.test(source[from - 1])) {
        from -= 1;
      }
      const after = source.slice(end);
      const startsLine = from === 0 || /[\r\n]/.test(source.slice(from, start));
      // A comment after code before it on its line may be about that code too
      const comment = startsLine ? /^[ \t]*(?:\/\/[^\r\n]*|\/\*(?:(?!\*\/)[^\r\n])*\*\/)/.exec(after) : null;
      const trailing = comment?.[0].length ?? 0;
      // Taking the line break before it would pull code after it on its line up behind any line comment there
      if (startsLine && !/^[ \t]*(?:\r?\n|$)/.test(after.slice(trailing))) {
        edits.push({ start, end: end + after.search(/[^ \t]/), text: '' });
        return false;
      }
      edits.push({ start: from, end: end + trailing, text: '' });
      return startsLine;
    },
  };
}

export type Edits = ReturnType<typeof createEdits>;

/**
 * Applies edits that don't overlap, other than removals, in source order; insertions at one offset keep the order they
 * were made in
 */
export function applyEdits(source: string, edits: readonly Edit[]): string {
  const sorted = edits
    .map((edit, index) => ({ ...edit, index }))
    .sort((a, b) => a.start - b.start || a.index - b.index);
  let output = '';
  let at = 0;
  let lastText: string | undefined;
  for (const { start, end, text } of sorted) {
    // Removing two nodes on one line can take the whitespace between them twice
    if (start < at && text === '' && lastText === '') {
      at = Math.max(at, end);
    } else if (start < at) {
      throw new Error(`Two edits overlap at offset ${start}`);
    } else {
      output += source.slice(at, start) + text;
      at = end;
      lastText = text;
    }
  }
  return output + source.slice(at);
}
