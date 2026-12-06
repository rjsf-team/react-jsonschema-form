import type { Collection, ImportDeclaration, JSCodeshift } from 'jscodeshift';

import { rangeOf } from './edits.ts';
import type { Edits } from './edits.ts';
import { nameOf } from './forms.ts';

/** The local name a named export of a module is imported under in a file, if it is */
export function importedAs(j: JSCodeshift, root: Collection, source: string, name: string): string | undefined {
  let local: string | undefined;
  root.find(j.ImportDeclaration, { source: { value: source } }).forEach(({ node }) => {
    for (const specifier of node.specifiers ?? []) {
      if (specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === name) {
        local ??= nameOf(specifier.local) ?? name;
      }
    }
  });
  return local;
}

/**
 * Adds a named import to an import declaration, among its named imports in alphabetical order where they are, or in new
 * braces after a default import. It returns false for a declaration it can't add to, such as a namespace import.
 */
export function addNamedImport(edits: Edits, declaration: ImportDeclaration, name: string, typeOnly = false): boolean {
  const specifiers = declaration.specifiers ?? [];
  const text = typeOnly && declaration.importKind !== 'type' ? `type ${name}` : name;
  const named = specifiers.filter((specifier) => specifier.type === 'ImportSpecifier');
  const braces = /\{\s*\}/.exec(edits.text(declaration));
  const after = named.find((specifier) => (nameOf(specifier.imported) ?? '').localeCompare(name) > 0);
  if (after) {
    edits.insertBefore(after, `${text}, `);
  } else if (named.length > 0) {
    edits.insertAfter(named.at(-1), `, ${text}`);
  } else if (braces) {
    // Empty braces hold no specifier, so they are found in the text
    const start = rangeOf(declaration)[0] + braces.index;
    edits.replace({ start, end: start + braces[0].length }, `{ ${text} }`);
  } else if (
    specifiers.length === 1 &&
    specifiers[0].type === 'ImportDefaultSpecifier' &&
    // `import type Form, { X }` doesn't parse
    declaration.importKind !== 'type'
  ) {
    edits.insertAfter(specifiers[0], `, { ${text} }`);
  } else {
    return false;
  }
  return true;
}
