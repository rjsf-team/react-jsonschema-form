import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const docsDir = path.join(import.meta.dirname, '..', 'docs');
const entriesDir = path.join('migration-guides', 'v7');

const RULES: { name: string; pattern: RegExp; only?: string }[] = [
  {
    name: 'callout outside a :::note or :::warning admonition',
    pattern: /^(?:> *)?(?:NOTES?\b|Note:|Notes:|\*\*(?:Warning|Note):?\*\*)/,
  },
  { name: '"here" as link text', pattern: /\[here\]\(/i },
  { name: 'image without alt text', pattern: /!\[\]\(/ },
  // contributing.md's rules for upgrade-guide entries
  { name: 'em or en dash in an upgrade-guide entry', pattern: /[—–]/, only: entriesDir },
  { name: 'bold label on a list item in an upgrade-guide entry', pattern: /^\s*[-*] \*\*[^*]+\*\*/, only: entriesDir },
];

function proseLines(text: string): { line: string; number: number }[] {
  let fence: string | undefined;
  return text.split('\n').flatMap((line, index) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker && (!fence || marker.startsWith(fence))) {
      fence = fence ? undefined : marker;
      return [];
    }
    return fence ? [] : [{ line, number: index + 1 }];
  });
}

function violations(file: string): string[] {
  const rules = RULES.filter(({ only }) => !only || file.startsWith(only + path.sep));
  return proseLines(readFileSync(path.join(docsDir, file), 'utf8')).flatMap(({ line, number }) =>
    rules.filter(({ pattern }) => pattern.test(line)).map(({ name }) => `${file}:${number}: ${name}`),
  );
}

const files = readdirSync(docsDir, { recursive: true, encoding: 'utf8' }).filter((file) => /\.mdx?$/.test(file));

describe('docs prose', () => {
  it('finds the docs', () => {
    assert.ok(files.length > 50);
  });

  it('ignores fenced code', () => {
    assert.deepEqual(
      proseLines('> NOTE: a\n```md\n> NOTE: b\n````\n```\nc').map(({ number }) => number),
      [1],
    );
  });

  it('keeps callouts, link text, alt text and entry style to the rules in contributing.md', () => {
    assert.deepEqual(files.flatMap(violations), []);
  });
});
