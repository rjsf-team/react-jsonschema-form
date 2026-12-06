import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { TRANSFORMS, transformSource } from '../src/v7/index.ts';

const GUIDE = join(import.meta.dirname, '../../docs/docs/migration-guides/v7');

/** The imports a block leaves out, by the identifier that needs each one */
const IMPLIED_IMPORTS: Record<string, string> = {
  Form: "import Form from '@rjsf/core';",
};

/** Entries with a marked block that no transform lists in `guideFixtures` yet, until the transform that rewrites them lands */
const PENDING = new Set([
  'compile-schema-validators-is-a-subpath',
  'deep-imports-removed',
  'esm-only-packages',
  'experimental-prefix-dropped',
  'extra-errors-block-submit-by-default',
  'form-get-registry-is-build-registry',
  'form-ref-is-a-formref-handle',
  'form-ref-reset-as-event-handler-seeds-event',
  'generic-symbol-object-type-removed',
  'get-default-form-state-takes-a-props-object',
  'get-default-registry-removed',
  'get-test-registry-moved-to-core-testing',
  'junk-option-id-removed',
  'precompiled-validator-code-must-be-regenerated',
  'rich-description-test-ids-removed',
  'schema-functions-take-schema-context',
  'theme-components-have-no-import-path',
  'themes-from-generators-need-generate-class-map',
  'translatable-string-is-a-const-object',
  'with-theme-returns-a-function-component',
]);

interface Block {
  slug: string;
  meta: string;
  before: string;
  after: string;
}

const blocks: Block[] = readdirSync(GUIDE)
  .filter((name) => name.endsWith('.md'))
  .flatMap((name) =>
    // A fence in a list is indented, and so is its body
    [...readFileSync(join(GUIDE, name), 'utf8').matchAll(/^( *)```diff(.*)\n([\s\S]*?)^\1```$/gm)].map(
      ([, indent, meta, body]) => {
        const lines = body.split('\n').map((line) => line.slice(indent.length));
        const side = (other: string) =>
          lines
            .filter((line) => !line.startsWith(other))
            .map((line) => line.slice(1))
            .join('\n');
        return { slug: name.slice(0, -'.md'.length), meta: meta.trim(), before: side('+'), after: side('-') };
      },
    ),
  );

/** Adds the imports a block's identifiers imply and it doesn't write, which the transforms are scoped by */
function withImpliedImports({ before, after }: Block) {
  const prefix = Object.entries(IMPLIED_IMPORTS)
    .filter(
      ([name]) => new RegExp(`\\b${name}\\b`).test(before) && !new RegExp(`import[^;]*\\b${name}\\b`).test(before),
    )
    .map(([, line]) => `${line}\n`)
    .join('');
  return { before: prefix + before, after: prefix + after };
}

describe('the upgrade guide’s diff blocks', () => {
  it('finds the guide', () => {
    expect(blocks.length).toBeGreaterThan(100);
  });

  it('marks a block with `codemod` or nothing', () => {
    expect(
      blocks.filter(({ meta }) => meta !== '' && meta !== 'codemod').map(({ slug, meta }) => `${slug}: ${meta}`),
    ).toEqual([]);
  });

  it('checks every marked block, or lists its entry as pending', () => {
    const listed = new Set(TRANSFORMS.flatMap(({ guideFixtures }) => guideFixtures));
    const marked = new Set(blocks.filter(({ meta }) => meta === 'codemod').map(({ slug }) => slug));
    expect([...marked].filter((slug) => !listed.has(slug) && !PENDING.has(slug))).toEqual([]);
    // A pending entry a transform now lists, or whose mark was taken off, leaves the list
    expect([...PENDING].filter((slug) => listed.has(slug) || !marked.has(slug))).toEqual([]);
  });

  describe.each(TRANSFORMS)('$name', ({ name, guideFixtures }) => {
    describe.each(guideFixtures)('%s', (slug) => {
      const marked = blocks.filter((block) => block.slug === slug && block.meta === 'codemod');

      it('has a marked block', () => {
        expect(marked).not.toHaveLength(0);
      });

      it.each(marked.map((block, index) => [index + 1, withImpliedImports(block)] as const))(
        'block %i: the `-` side becomes the `+` side, which comes back unchanged',
        (_, { before, after }) => {
          const options = { file: `${slug}.tsx`, only: [name] };
          expect(transformSource(before, options).output).toBe(after);
          expect(transformSource(after, options).output).toBe(after);
        },
      );
    });
  });
});
