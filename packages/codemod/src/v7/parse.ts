import jscodeshift from 'jscodeshift';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

type Parser = () => { parse: (source: string) => unknown };

// jscodeshift's own parsers, called directly: parsing through jscodeshift goes through recast, which parses a copy with
// tabs expanded and line endings normalised, so its nodes' offsets don't match the file's text
const parsers = {
  ts: (require('jscodeshift/parser/ts.js') as Parser)(),
  tsx: (require('jscodeshift/parser/tsx.js') as Parser)(),
};

/** Parses a file into a jscodeshift collection whose nodes carry their offsets in `source` */
export function parse(source: string, file: string) {
  const root = jscodeshift(
    parsers[/\.[cm]?ts$/.test(file) ? 'ts' : 'tsx'].parse(source) as Parameters<typeof jscodeshift>[0],
  );
  // Babel leaves `id` unset on `export default class implements X {}`, and ast-types' scope scan throws on that
  for (const node of root.find(jscodeshift.ClassDeclaration).nodes()) {
    node.id ??= null;
  }
  return root;
}
