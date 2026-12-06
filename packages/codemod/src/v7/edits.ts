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
    /** Removes a node and the whitespace before it, which leaves a comment above it in place */
    remove(node: unknown) {
      const [start, end] = rangeOf(node);
      let from = start;
      while (from > 0 && /\s/.test(source[from - 1])) {
        from -= 1;
      }
      edits.push({ start: from, end, text: '' });
    },
  };
}

export type Edits = ReturnType<typeof createEdits>;

/** Applies edits that don't overlap, in source order; insertions at one offset keep the order they were made in */
export function applyEdits(source: string, edits: readonly Edit[]): string {
  const sorted = edits
    .map((edit, index) => ({ ...edit, index }))
    .sort((a, b) => a.start - b.start || a.index - b.index);
  let output = '';
  let at = 0;
  for (const { start, end, text } of sorted) {
    if (start < at) {
      throw new Error(`Two edits overlap at offset ${start}`);
    }
    output += source.slice(at, start) + text;
    at = end;
  }
  return output + source.slice(at);
}
