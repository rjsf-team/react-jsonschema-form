// Writes each `ts`/`tsx` block of the docs to a file of its own for `tsc -p tsconfig.docs-samples.json` to type-check.
// They go under the playground, the one package that depends on every theme and validator a sample imports. A block
// whose meta string says `skip-check` is left out, and a block whose meta string names a file, such as
// ```json uiSchema.json, is written under that name beside the page's samples, so they can import it.
// The version upgrade guides show old APIs on purpose, so they're not checked; the v7 entries' blocks are the code to
// write after upgrading, so they are.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const docsDir = join(root, 'packages/docs/docs');
const outDir = join(root, 'packages/playground/docs-samples');
const OPEN = /^(?<indent>\s*)(?<fence>`{3,}|~{3,})(?<lang>\w*)(?<meta>.*)$/;

function writeSamples(page: string): number {
  const pageDir = join(outDir, page.replace(/\.mdx?$/, ''));
  const lines = readFileSync(join(docsDir, page), 'utf8').split('\n');
  let count = 0;
  let start = 0;
  while (start < lines.length) {
    const { indent = '', fence = '', lang = '', meta = '' } = OPEN.exec(lines[start])?.groups ?? {};
    let end = start + 1;
    if (fence) {
      while (end < lines.length && !lines[end].trimStart().startsWith(fence)) {
        end += 1;
      }
      const fileName = /^\s*([\w-]+\.\w+)\s*$/.exec(meta)?.[1];
      const checked = (lang === 'ts' || lang === 'tsx') && !/\bskip-check\b/.test(meta);
      if (checked || fileName) {
        const body = lines.slice(start + 1, end).map((line) => line.slice(indent.length));
        mkdirSync(pageDir, { recursive: true });
        writeFileSync(
          join(pageDir, fileName ?? `L${start + 1}.${lang}`),
          // `export {}` makes a block with no import or export a module, so its names don't clash with another's
          checked ? [...body, 'export {};', ''].join('\n') : body.join('\n'),
        );
        count += checked ? 1 : 0;
      }
      end += 1;
    }
    start = end;
  }
  return count;
}

rmSync(outDir, { recursive: true, force: true });
const count = readdirSync(docsDir, { recursive: true, encoding: 'utf8' })
  .filter(
    (page) =>
      /\.mdx?$/.test(page) &&
      (!page.startsWith('migration-guides') || page.startsWith(join('migration-guides', 'v7', ''))),
  )
  .reduce((total, page) => total + writeSamples(page), 0);
console.log(`Wrote ${count} docs samples to ${outDir}`);
