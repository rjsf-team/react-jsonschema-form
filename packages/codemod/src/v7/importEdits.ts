import type { ASTPath, Collection, ImportDeclaration, JSCodeshift } from 'jscodeshift';

import { bindingOf, nameOf, referencesOf } from './ast.ts';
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

/** Whether an identifier names a type, which no value binding `bindingOf` finds can shadow */
const isTypeName = (j: JSCodeshift, path: ASTPath): boolean =>
  j.TSTypeReference.check(path.parent?.node) ||
  j.TSExpressionWithTypeArguments.check(path.parent?.node) ||
  (j.TSQualifiedName.check(path.parent?.node) && path.parent.node.left === path.node);

/**
 * The local names of the `@rjsf` imports a file reads, in types and JSX too. Keyed by name alone, since a transform may
 * move an import to another path, as `@rjsf/utils/lib/types` to `@rjsf/utils`
 */
function readImports(j: JSCodeshift, root: Collection): Set<string> {
  const read = new Set<string>();
  root.find(j.ImportDeclaration).forEach((declaration) => {
    if (!String(declaration.node.source.value).startsWith('@rjsf/')) {
      return;
    }
    j(declaration)
      .find(j.Identifier)
      .filter((path) => path.name === 'local')
      .forEach((local) => {
        const { name } = local.node;
        // A reference `bindingOf` can't resolve may be the import's, so it counts, and the import stays
        const uses = referencesOf(j, local, true).filter(({ parent }) => !j.ImportSpecifier.check(parent?.node));
        if (uses.length > 0 || root.find(j.Identifier, { name }).some((path) => isTypeName(j, path))) {
          read.add(name);
        }
      });
  });
  return read;
}

/**
 * Removes the `@rjsf` imports the run left unused: a name the source as given used, which `after` no longer uses, as
 * `Form` once `Ref<Form<T, RJSFSchema>>` is `Ref<FormRef<T>>`. A name the file already left unused stays.
 */
export function removeOrphanedImports(j: JSCodeshift, before: Collection, after: Collection, edits: Edits) {
  const readBefore = readImports(j, before);
  const readAfter = readImports(j, after);
  after.find(j.ImportDeclaration).forEach(({ node: declaration }) => {
    if (!String(declaration.source.value).startsWith('@rjsf/')) {
      return;
    }
    const specifiers = declaration.specifiers ?? [];
    const orphaned = new Set(
      specifiers.filter((specifier) => {
        const local = nameOf(specifier.local) ?? '';
        return readBefore.has(local) && !readAfter.has(local);
      }),
    );
    if (orphaned.size === 0) {
      return;
    }
    if (orphaned.size === specifiers.length) {
      edits.remove(declaration);
      return;
    }
    const named = specifiers.filter((specifier) => specifier.type === 'ImportSpecifier');
    const namedOrphaned = named.filter((specifier) => orphaned.has(specifier));
    const head = specifiers.find((specifier) => specifier.type !== 'ImportSpecifier');
    if (head) {
      const [start, headEnd] = rangeOf(head);
      // Comments blanked to their length, so a `*` or brace in one isn't taken for the import's own
      const rest = edits
        .text({ start: headEnd, end: rangeOf(declaration)[1] })
        .replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, (comment) => ' '.repeat(comment.length));
      if (orphaned.has(head)) {
        // `import Form, { X }` keeps `import { X }`, up to its brace or the `*` of a namespace
        edits.replace({ start, end: headEnd + rest.search(/[{*]/) }, '');
      } else if (namedOrphaned.length === named.length) {
        // `import Form, { X }` and `import Form, * as Core` keep `import Form`
        const end = named.length > 0 ? headEnd + rest.indexOf('}') + 1 : rangeOf(specifiers[1])[1];
        edits.replace({ start: headEnd, end }, '');
        return;
      }
    }
    if (namedOrphaned.length > 0 && namedOrphaned.length < named.length) {
      edits.removeItems(named, orphaned);
    }
  });
}
