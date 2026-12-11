// Writes packages/codemod/src/v7/warnings.ts, the run-time warning IDs each v7 guide entry's `warning` key names, which
// the report gives each flag. Run it with `pnpm --filter @rjsf/codemod run build-warnings` after an entry's `warning`
// key changes; `test/guide.test.ts` fails until then

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { warningIds } from '../../../testing/guideWarnings.ts';

const ROOT = join(import.meta.dirname, '../../..');
const GUIDE = join(ROOT, 'packages/docs/docs/migration-guides/v7');

/** Each entry with a `warning` key, by slug, to the IDs it lists */
export function readWarnings(): Record<string, string[]> {
  return Object.fromEntries(
    readdirSync(GUIDE)
      .filter((file) => file.endsWith('.md'))
      .sort()
      .flatMap((file) => {
        const ids = warningIds(readFileSync(join(GUIDE, file), 'utf8'));
        return ids.length === 0 ? [] : [[file.slice(0, -'.md'.length), ids]];
      }),
  );
}

if (import.meta.main) {
  const output = join(import.meta.dirname, '../src/v7/warnings.ts');
  writeFileSync(
    output,
    `// Written by \`pnpm --filter @rjsf/codemod run build-warnings\`, from test/buildWarnings.mts\n\n` +
      `/** The \`migration\` warning IDs v7 logs for each guide entry that has one, by the entry's slug */\n` +
      `export const WARNINGS: Record<string, string[]> = ${JSON.stringify(readWarnings())};\n`,
  );
  execFileSync(join(ROOT, 'node_modules/.bin/oxfmt'), [output], { cwd: ROOT });
}
