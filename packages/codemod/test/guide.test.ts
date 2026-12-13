import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { themeFromPackages } from '../src/theme.ts';
import { cssClasses } from '../src/v7/cssClasses.ts';
import { FLAG_SLUGS } from '../src/v7/flag.ts';
import { TRANSFORM_NAMES, TRANSFORMS, transformSource } from '../src/v7/index.ts';
import { packageJson } from '../src/v7/packageJson.ts';
import { WARNINGS } from '../src/v7/warnings.ts';
import { readWarnings } from './buildWarnings.mts';

const GUIDE = join(import.meta.dirname, '../../docs/docs/migration-guides/v7');

/** The imports a block leaves out, by the identifier that needs each one */
const IMPLIED_IMPORTS: Record<string, string> = {
  Form: "import Form from '@rjsf/core';",
  withTheme: "import { withTheme } from '@rjsf/core';",
  validator: "import validator from '@rjsf/validator-ajv8';",
  UiSchema: "import type { UiSchema } from '@rjsf/utils';",
};

/** Entries with a marked block that no transform lists in `guideFixtures` yet, until the transform that rewrites them lands */
const PENDING = new Set<string>();

/**
 * The entries whose codemod handling was decided: rewritten, flagged, or left to the guide. A new entry fails the test
 * below until it is listed, so whoever adds one decides that with it; see `## Upgrade guide` in contributing.md
 */
const TRIAGED_LIST = JSON.parse(readFileSync(join(import.meta.dirname, 'triagedEntries.json'), 'utf8')) as string[];
const TRIAGED = new Set(TRIAGED_LIST);
const ENTRIES = readdirSync(GUIDE)
  .filter((name) => name.endsWith('.md'))
  .map((name) => name.slice(0, -'.md'.length));

/** Transforms an entry's `codemod` key may name before they are built; each leaves the list when it lands */
const PLANNED = new Set<string>();

/** The transform each entry's `codemod` frontmatter key names, for the entries that have one */
const CODEMOD = new Map(
  ENTRIES.flatMap((slug) => {
    const frontMatter = /^---\n([\s\S]*?)\n---$/m.exec(readFileSync(join(GUIDE, `${slug}.md`), 'utf8'))?.[1] ?? '';
    // YAML takes the name quoted or bare, as the docs plugin does
    const name = /^codemod: *(['"]?)(.*?)\1 *$/m.exec(frontMatter)?.[2];
    return name === undefined ? [] : [[slug, name] as const];
  }),
);

interface Block {
  slug: string;
  /** The theme the entry's `packages` name, as a project's `package.json` would give it */
  theme: string | null;
  meta: string;
  before: string;
  after: string;
}

/** The transforms tested against the guide's marked blocks, with `css-classes`, which reads a stylesheet and not source */
const TESTED = [...TRANSFORMS, cssClasses];

const blocks: Block[] = readdirSync(GUIDE)
  .filter((name) => name.endsWith('.md'))
  .flatMap((name) => {
    const text = readFileSync(join(GUIDE, name), 'utf8');
    const packages =
      /^packages: \[(.*)\]$/m
        .exec(text)?.[1]
        .split(',')
        .map((entry) => entry.trim().slice(1, -1)) ?? [];
    const theme = themeFromPackages(packages) ?? null;
    // A fence in a list is indented, and so is its body
    return [...text.matchAll(/^( *)```diff(.*)\n([\s\S]*?)^\1```$/gm)].map(([, indent, meta, body]) => {
      const lines = body.split('\n').map((line) => line.slice(indent.length));
      const side = (other: string) =>
        lines
          .filter((line) => !line.startsWith(other))
          .map((line) => line.slice(1))
          .join('\n');
      return { slug: name.slice(0, -'.md'.length), theme, meta: meta.trim(), before: side('+'), after: side('-') };
    });
  });

/** Adds the imports a block's identifiers imply and it doesn't write, which the transforms are scoped by */
function withImpliedImports(block: Block) {
  const { before, after } = block;
  const prefix = Object.entries(IMPLIED_IMPORTS)
    // Not for a name the block imports or declares itself
    .filter(
      ([name]) =>
        new RegExp(`\\b${name}\\b`).test(before) &&
        !new RegExp(`(?:import[^;]*|\\b(?:const|let|var|function|class)\\s+)\\b${name}\\b`).test(before),
    )
    .map(([, line]) => `${line}\n`)
    .join('');
  return { ...block, before: prefix + before, after: prefix + after };
}

describe('the upgrade guide’s diff blocks', () => {
  it('finds the guide', () => {
    expect(blocks.length).toBeGreaterThan(100);
  });

  it('has a codemod handling decided for every entry, listed in triagedEntries.json', () => {
    expect(ENTRIES.filter((slug) => !TRIAGED.has(slug))).toEqual([]);
    // In order and once each, so two pull requests adding entries rarely touch the same line
    expect(TRIAGED_LIST).toEqual([...TRIAGED].toSorted());
    // An entry that was removed or renamed leaves the list
    expect([...TRIAGED].filter((slug) => !ENTRIES.includes(slug))).toEqual([]);
  });

  it('names a transform, built or planned, in every `codemod` key', () => {
    const built = new Set(TRANSFORM_NAMES);
    expect([...CODEMOD].filter(([, name]) => !built.has(name) && !PLANNED.has(name))).toEqual([]);
    // A planned transform that is now built leaves the list
    expect([...PLANNED].filter((name) => built.has(name))).toEqual([]);
  });

  it('gives an entry a transform is tested against, or that has a marked block, a `codemod` key', () => {
    expect(
      TESTED.flatMap(({ name, guideFixtures }) =>
        guideFixtures.filter((slug) => CODEMOD.get(slug) !== name).map((slug) => `${slug}: ${name}`),
      ),
    ).toEqual([]);
    expect([
      ...new Set(blocks.filter(({ meta, slug }) => meta === 'codemod' && !CODEMOD.has(slug)).map(({ slug }) => slug)),
    ]).toEqual([]);
  });

  // `flag` has no blocks to be tested against, nor has `package-json`, whose blocks are fragments of a `package.json`,
  // so the list of what each reports stands in for them
  it.each([
    ['flag', FLAG_SLUGS],
    [packageJson.name, packageJson.slugs],
    [cssClasses.name, cssClasses.guideFixtures],
  ])('has %s report exactly the entries keyed to it', (transform, slugs) => {
    expect(new Set(slugs)).toEqual(
      new Set([...CODEMOD].filter(([, name]) => name === transform).map(([slug]) => slug)),
    );
    expect(slugs).toHaveLength(new Set(slugs).size);
  });

  it('gives each flag the warnings its entry names, so `pnpm run build-warnings` is due when this fails', () => {
    expect(WARNINGS).toEqual(readWarnings());
  });

  it('marks a block with `codemod` or nothing', () => {
    expect(
      blocks.filter(({ meta }) => meta !== '' && meta !== 'codemod').map(({ slug, meta }) => `${slug}: ${meta}`),
    ).toEqual([]);
  });

  it('checks every marked block, or lists its entry as pending', () => {
    const listed = new Set(TESTED.flatMap(({ guideFixtures }) => guideFixtures));
    const marked = new Set(blocks.filter(({ meta }) => meta === 'codemod').map(({ slug }) => slug));
    expect([...marked].filter((slug) => !listed.has(slug) && !PENDING.has(slug))).toEqual([]);
    // A pending entry a transform now lists, or whose mark was taken off, leaves the list
    expect([...PENDING].filter((slug) => listed.has(slug) || !marked.has(slug))).toEqual([]);
  });

  // `flag` only reports, so it has no blocks to be tested against
  describe.each(TESTED.filter(({ guideFixtures }) => guideFixtures.length > 0))('$name', ({ name, guideFixtures }) => {
    describe.each(guideFixtures)('%s', (slug) => {
      const marked = blocks.filter((block) => block.slug === slug && block.meta === 'codemod');

      it('has a marked block', () => {
        expect(marked).not.toHaveLength(0);
      });

      const isStylesheet = name === cssClasses.name;
      it.each(marked.map((block, index) => [index + 1, isStylesheet ? block : withImpliedImports(block)] as const))(
        'block %i: the `-` side becomes the `+` side, which comes back unchanged',
        (_, { theme, before, after }) => {
          // A stylesheet block stops at its rule's `{`, which postcss can't parse alone, so it is closed and opened again
          const transform = (source: string) =>
            isStylesheet
              ? cssClasses.run(`${source}}`, `${slug}.css`, theme).output.slice(0, -1)
              : transformSource(source, { file: `${slug}.tsx`, only: [name], theme }).output;
          expect(transform(before)).toBe(after);
          expect(transform(after)).toBe(after);
        },
      );
    });
  });
});
