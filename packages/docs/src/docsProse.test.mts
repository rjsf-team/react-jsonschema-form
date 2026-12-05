import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const docsDir = path.join(import.meta.dirname, '..', 'docs');
const entriesDir = path.join('migration-guides', 'v7');

const LABELS = 'Notes?|Warnings?|Important|Tips?|Caution|Danger|Info';

const RULES: { name: string; pattern: RegExp; only?: string }[] = [
  {
    name: 'callout outside a :::note or :::warning admonition',
    // a label outside a quote needs a colon, caps or bold, so prose such as "Note that" passes
    pattern: new RegExp(
      [
        String.raw`^\s*(?:> *)?(?:\*\*)?(?:NOTES?|WARNINGS?|IMPORTANT|TIPS?|CAUTION|DANGER|INFO)\b`,
        String.raw`^\s*(?:> *)?(?:\*\*)?(?:${LABELS}):`,
        String.raw`^\s*(?:> *)?\*\*(?:${LABELS})\b`,
        String.raw`^\s*> *(?:${LABELS})\b`,
        String.raw`^\s*:{3,}(?!note\b|warning\b)\w`,
      ].join('|'),
    ),
  },
  {
    name: "link text that doesn't name its target",
    pattern: /\[(?:(?:click |see )?here|see doc|this page|this link|link)\][([]/i,
  },
  // an <img> must close on its line, so one whose attributes wrap onto the next lines isn't flagged for an alt it holds there
  {
    name: 'image without alt text',
    pattern: /!\[\s*\][([]|<img\b(?![^>]*\balt=\s*["'{]?[^\s"'}>])[^>]*>/i,
  },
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
  const text = readFileSync(path.join(docsDir, file), 'utf8');
  // `pnpm run lint` type-checks only `ts` and `tsx` blocks outside the version upgrade guides, so a `typescript` one goes unchecked
  const typescriptBlocks =
    file.startsWith('migration-guides') && !file.startsWith(entriesDir + path.sep)
      ? []
      : text
          .split('\n')
          .flatMap((line, index) =>
            /^\s*(?:`{3,}|~{3,})typescript\b/.test(line)
              ? [`${file}:${index + 1}: typescript block, write ts or tsx`]
              : [],
          );
  return [
    ...proseLines(text).flatMap(({ line, number }) =>
      rules.filter(({ pattern }) => pattern.test(line)).map(({ name }) => `${file}:${number}: ${name}`),
    ),
    ...typescriptBlocks,
  ];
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

  it('finds a callout quoted, indented in a list item, labelled otherwise or written as another admonition', () => {
    const [callout] = RULES;
    for (const line of [
      '> Note that a',
      '  NOTE: a',
      'Warning: a',
      '> Warning this API is unstable',
      '> **Warning: this is experimental**',
      '> **Important:** x',
      'Tip: x',
      'Tips: x',
      'INFO: x',
      ':::tip',
      '::::tip',
      ':::info Title',
      ':::caution',
      ':::danger',
    ]) {
      assert.ok(callout.pattern.test(line), line);
    }
    for (const line of [
      'Note that this library only supports local references.',
      ':::note',
      ':::warning',
      '::::note',
      ':::',
    ]) {
      assert.ok(!callout.pattern.test(line), line);
    }
  });

  it('finds link text that names no target and images without alt text', () => {
    const [, link, image] = RULES;
    for (const line of ['[here](a.md)', '[click here](a.md)', '[see doc](a.md)', '[this page](a.md)', '[here][1]']) {
      assert.ok(link.pattern.test(line), line);
    }
    assert.ok(!link.pattern.test('[the uiSchema reference](a.md)'));
    for (const line of [
      '![](x.png)',
      '![ ](x.png)',
      '![][logo]',
      '<img src="x.png" />',
      '<img src="x.png" alt="" />',
    ]) {
      assert.ok(image.pattern.test(line), line);
    }
    for (const line of ['<img src="x.png" alt="a logo" />', '<img alt={logo} />', '<img']) {
      assert.ok(!image.pattern.test(line), line);
    }
  });

  it('keeps callouts, link text, alt text and entry style to the rules in contributing.md', () => {
    assert.deepEqual(files.flatMap(violations), []);
  });
});
