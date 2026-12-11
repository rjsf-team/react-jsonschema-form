// Writes packages/codemod/test/v6CoreClasses.json: the class names v6.11.1's core wrote in its source, read from that git
// tag, which test/cssClasses.test.ts checks the `css-classes` table against. CI checks out no tags, so the list is
// committed. Run it with `pnpm --filter @rjsf/codemod run build-v6-classes`; v6 is released, so only a change to how
// this reads the classes calls for it

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { git, ROOT, V6_TAG } from './buildLayout.mts';

/**
 * The class-like words in the string literals on the lines of v6 core's source that mention a class. That is a few words
 * besides the classes, such as `button` from `type='button'`, which the test names
 */
function readV6Classes() {
  const classes = new Set<string>();
  const lines = git('grep', '-i', '-h', 'class', V6_TAG, '--', 'packages/core/src/*.ts', 'packages/core/src/*.tsx');
  for (const [, , text] of lines.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    for (const word of text.split(/[\s${}]+/)) {
      if (/^[a-z][a-z0-9-]*$/.test(word)) {
        classes.add(word);
      }
    }
  }
  return [...classes].toSorted();
}

if (import.meta.main) {
  const output = join(import.meta.dirname, 'v6CoreClasses.json');
  writeFileSync(output, `${JSON.stringify(readV6Classes(), null, 2)}\n`);
  execFileSync(join(ROOT, 'node_modules/.bin/oxfmt'), [output], { cwd: ROOT });
}
