import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { TRANSFORMS, transformSource } from '../src/v7/index.ts';

const GUIDE = join(import.meta.dirname, '../../docs/docs/migration-guides/v7');

/** The imports a block leaves out, by the identifier that needs each one */
const IMPLIED_IMPORTS: Record<string, string> = {
  Form: "import Form from '@rjsf/core';",
  withTheme: "import { withTheme } from '@rjsf/core';",
  validator: "import validator from '@rjsf/validator-ajv8';",
  createSchemaUtils: "import { createSchemaUtils } from '@rjsf/utils';",
  getDefaultFormState: "import { getDefaultFormState } from '@rjsf/utils';",
};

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
    // Not for a name the block imports or declares itself
    .filter(
      ([name]) =>
        new RegExp(`\\b${name}\\b`).test(before) &&
        !new RegExp(`(?:import[^;]*|\\b(?:const|let|var|function|class)\\s+)\\b${name}\\b`).test(before),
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
