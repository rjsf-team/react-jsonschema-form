import type { ASTPath, Collection, ImportDeclaration, JSCodeshift } from 'jscodeshift';

import { bindingOf, nameOf } from './ast.ts';
import { rangeOf } from './edits.ts';
import type { Edits } from './edits.ts';

/** The names a file imports from the packages `source` matches, by local name */
// shortcut: named imports only, so `Utils.retrieveSchema()` through `import * as Utils` is skipped; follow namespaces if apps use them
export function namedImports(
  j: JSCodeshift,
  root: Collection,
  source: (value: string) => boolean,
): Map<string, string> {
  const names = new Map<string, string>();
  root.find(j.ImportDeclaration).forEach(({ node }) => {
    for (const specifier of source(String(node.source.value)) ? (node.specifiers ?? []) : []) {
      const local = nameOf(specifier.local);
      if (local && specifier.type === 'ImportSpecifier') {
        names.set(local, nameOf(specifier.imported) ?? local);
      }
    }
  });
  return names;
}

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

/** The `@rjsf` package and exported name a name refers to where `path` is, where it is bound by an import */
export function importOf(
  j: JSCodeshift,
  path: ASTPath,
  name: string,
): { source: string; imported: string } | undefined {
  const binding = bindingOf(j, path, name);
  const specifier: unknown = binding?.parent?.node;
  const declaration: unknown = binding?.parent?.parent?.node;
  if (!j.ImportDeclaration.check(declaration)) {
    return undefined;
  }
  const source = String(declaration.source.value);
  if (j.ImportSpecifier.check(specifier)) {
    return { source, imported: nameOf(specifier.imported) ?? name };
  }
  if (j.ImportNamespaceSpecifier.check(specifier)) {
    return { source, imported: '*' };
  }
  return j.ImportDefaultSpecifier.check(specifier) ? { source, imported: defaultImportName(source) } : undefined;
}

/**
 * What a default import stands for: the export a v6 deep path is named for, as `retrieveSchema` for
 * `@rjsf/utils/lib/schema/retrieveSchema.js`, whose module default-exports it, or `default` for a package's root
 */
export const defaultImportName = (source: string) =>
  /^@rjsf\/[^/]+\/(?:.*\/)?([^/.]+)(?:\.[cm]?[jt]sx?)?$/.exec(source)?.[1] ?? 'default';

/** Whether an import source is a package, at its root or a deep path */
export const isPackage = (source: string, name: string) => source === name || source.startsWith(`${name}/`);

/** What a type's name refers to where `path` is: `X` bound by an import, or `NS.X` read through a namespace import */
export function typeImportOf(j: JSCodeshift, path: ASTPath, typeName: unknown) {
  if (j.Identifier.check(typeName)) {
    return importOf(j, path, typeName.name);
  }
  if (j.TSQualifiedName.check(typeName) && j.Identifier.check(typeName.left) && j.Identifier.check(typeName.right)) {
    const from = importOf(j, path, typeName.left.name);
    return from?.imported === '*' ? { source: from.source, imported: typeName.right.name } : undefined;
  }
  return undefined;
}
