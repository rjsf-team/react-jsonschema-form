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

/** A lint or type-check directive that governs the line or node after it; a `-disable-line` one stays with its own line */
export const DIRECTIVE = /^\s*(?:(?:eslint|oxlint)-disable-next-line|@ts-|prettier-ignore|biome-ignore)/;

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
  const removed: [start: number, end: number][] = [];
  const spaceBefore = (offset: number) => /\s*$/.exec(source.slice(0, offset))?.[0] ?? '';
  /** How a run of removed text sits on its line; a comment after it counts only where it starts the line */
  const placeOf = (start: number, end: number) => {
    const before = spaceBefore(start);
    const rest = source.slice(end);
    const startsLine = before.length === start || /[\r\n]/.test(before);
    // A comment after code before it on its line may be about that code too, and a directive is about the next line
    const found = startsLine ? /^[ \t]*(?:\/\/([^\r\n]*)|\/\*((?:(?!\*\/)[^\r\n])*)\*\/)/.exec(rest) : null;
    const comment = found && !DIRECTIVE.test(found[1] ?? found[2]) ? found[0] : '';
    const endsLine = /^[ \t]*(?:\r?\n|$)/.test(rest.slice(comment.length));
    return { before, startsLine, comment, endsLine, after: /^[ \t]*/.exec(rest)?.[0] ?? '' };
  };
  /**
   * Nodes removed with only whitespace between them go as one run, with the space before it and, where the run starts
   * its line, a comment after it on that line, which could only be about it. A run starting its line with more after it
   * takes the space after it instead: that keeps the line's indentation, and a line break that may end a `//` comment
   * above it.
   */
  const runs = () => {
    const merged: [number, number][] = [];
    for (const [start, end] of removed.toSorted(([a], [b]) => a - b)) {
      const last = merged.at(-1);
      if (last && /^\s*$/.test(source.slice(last[1], Math.max(last[1], start)))) {
        last[1] = Math.max(last[1], end);
      } else {
        merged.push([start, end]);
      }
    }
    return merged;
  };
  const removals = () =>
    runs().map(([start, end]): Edit => {
      const { before, startsLine, comment, endsLine, after } = placeOf(start, end);
      if (startsLine && !endsLine) {
        return { start, end: end + after.length, text: '' };
      }
      return { start: start - before.length, end: end + comment.length, text: '' };
    });
  return {
    get edits(): Edit[] {
      return [...edits, ...removals()];
    },
    /** The source text of a node */
    text: (node: unknown) => source.slice(...rangeOf(node)),
    replace(node: unknown, text: string) {
      const [start, end] = rangeOf(node);
      edits.push({ start, end, text });
    },
    /** Replaces the text from the end of `node` to the end of `through`, such as the type arguments after a name */
    replaceAfter(node: unknown, through: unknown, text: string) {
      const [, start] = rangeOf(node);
      const [, end] = rangeOf(through);
      edits.push({ start, end, text });
    },
    /** A node's text with the edits made so far inside it, for a node whose text is copied elsewhere */
    editedText(node: unknown) {
      const [start, end] = rangeOf(node);
      const inside = [...edits, ...removals()]
        .filter((edit) => edit.start >= start && edit.end <= end)
        .map((edit) => ({ ...edit, start: edit.start - start, end: edit.end - start }));
      return applyEdits(source.slice(start, end), inside);
    },
    insertBefore(node: unknown, text: string) {
      const [start] = rangeOf(node);
      edits.push({ start, end: start, text });
    },
    insertAfter(node: unknown, text: string) {
      const [, end] = rangeOf(node);
      edits.push({ start: end, end, text });
    },
    /** Removes a node and the space on one side of it, as `removals` describes */
    remove(node: unknown) {
      removed.push(rangeOf(node));
    },
    /**
     * Whether a removed node's line goes with it, or keeps only a JSX element's closing `>` or `/>`, given the removals
     * so far, which a node sharing its line may join
     */
    takesLine(node: unknown): boolean {
      const [start] = rangeOf(node);
      const run = runs().find(([from, to]) => from <= start && start < to);
      if (!run) {
        return false;
      }
      const { startsLine, endsLine } = placeOf(...run);
      // A run going on past the node's line takes that line's break, so what follows it lands on the node's line
      const spansLines = /[\r\n]/.test(source.slice(start, run[1]));
      return startsLine && (endsLine || spansLines || /^[ \t]*\/?>/.test(source.slice(run[1])));
    },
    /**
     * Adds a sibling after a node, separated from it as the node is from what comes before it, so a new attribute or
     * property goes on its own line where the node is on its own line. `separator` goes between them, such as `,`.
     */
    insertSiblingAfter(node: unknown, text: string, separator = '') {
      const [start, end] = rangeOf(node);
      // One line break and the indentation after it, so a blank line before the node doesn't repeat before the sibling
      const space = (spaceBefore(start) || ' ').replace(/^\s*?(?=\r?\n[^\r\n]*$)/, '');
      // On its own line, the sibling goes after the rest of the node's line, so a comment there stays with the node
      const rest =
        /^((?:[ \t]*\/\*(?:(?!\*\/)[^\r\n])*\*\/)*[ \t]*,)?(?:[ \t]*\/\*(?:(?!\*\/)[^\r\n])*\*\/)*[ \t]*(?:\/\/[^\r\n]*)?(?=\r?\n)/.exec(
          source.slice(end),
        );
      if (!/[\r\n]/.test(space) || !rest) {
        edits.push({ start: end, end, text: `${separator}${space}${text}` });
        return;
      }
      if (!rest[1]) {
        edits.push({ start: end, end, text: separator });
      }
      const lineEnd = end + rest[0].length;
      edits.push({
        start: lineEnd,
        end: lineEnd,
        text: `${space}${text}${rest[1] ? separator : ''}`,
      });
    },
  };
}

export type Edits = ReturnType<typeof createEdits>;

/** Maps an offset in what `applyEdits` wrote back to the source, given the edits it applied; inserted text maps to its start */
export function offsetBefore(applied: readonly Edit[], offset: number): number {
  let shift = 0;
  for (const { start, end, text } of applied) {
    if (offset < start + shift) {
      break;
    }
    if (offset < start + shift + text.length) {
      return start;
    }
    shift += text.length - (end - start);
  }
  return offset - shift;
}

/**
 * Applies edits that don't overlap, in source order; insertions at one offset keep the order they were made in, and go
 * before a replacement that starts there. An edit inside text another edit deletes is dropped, since the text is gone.
 */
export function applyEdits(source: string, edits: readonly Edit[], applied: Edit[] = []): string {
  const sorted = edits
    .map((edit, index) => ({ ...edit, index }))
    .sort((a, b) => a.start - b.start || Number(a.end > a.start) - Number(b.end > b.start) || a.index - b.index);
  let output = '';
  let at = 0;
  let deleted = false;
  let last: Edit | undefined;
  for (const { start, end, text } of sorted) {
    if (start >= at) {
      output += source.slice(at, start) + text;
      at = end;
      deleted = text === '' && end > start;
      last = { start, end, text };
      applied.push(last);
    } else if (deleted && text === '') {
      // Neighbouring removals may each take the space between them
      at = Math.max(at, end);
      if (last) {
        last.end = at;
      }
    } else if (!(deleted && end <= at)) {
      throw new Error(`Two edits overlap at offset ${start}`);
    }
  }
  return output + source.slice(at);
}
