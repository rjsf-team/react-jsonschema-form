import type { Collection, JSCodeshift, JSXOpeningElement } from 'jscodeshift';

/** The name of an identifier node, which the AST types as wider than a string */
export const nameOf = (node: { name?: unknown } | null | undefined): string | undefined =>
  typeof node?.name === 'string' ? node.name : undefined;

/** Core and the themes, which are the packages that export a `Form` */
export const FORM_PACKAGE = /^@rjsf\/(?!utils$|codemod$|snapshot-tests$|validator-)[^/]+$/;

/** Whether the file imports anything from an `@rjsf` package, which is what scopes a match made by shape alone */
export function importsRjsf(j: JSCodeshift, root: Collection): boolean {
  return root.find(j.ImportDeclaration).some(({ node }) => String(node.source.value).startsWith('@rjsf/'));
}

/** Whether a node is a call of one of the given local names */
export const isCallOf = (j: JSCodeshift, node: unknown, callees: ReadonlySet<string>) =>
  j.CallExpression.check(node) && j.Identifier.check(node.callee) && callees.has(node.callee.name);

/** The name a call's callee goes by: an identifier's, or a member's property, as in `React.useState` */
export function calleeName(j: JSCodeshift, callee: unknown): string | undefined {
  if (j.MemberExpression.check(callee) && !callee.computed) {
    return nameOf(callee.property as { name?: unknown });
  }
  return j.Identifier.check(callee) ? callee.name : undefined;
}

/** The local names of the functions that return a `Form`: core's `withTheme` and a theme's `generateForm` */
export function formFactoryNames(j: JSCodeshift, root: Collection): Set<string> {
  const names = new Set<string>();
  root.find(j.ImportDeclaration).forEach(({ node }) => {
    const source = String(node.source.value);
    const factory = source === '@rjsf/core' ? 'withTheme' : FORM_PACKAGE.test(source) && 'generateForm';
    for (const specifier of factory ? (node.specifiers ?? []) : []) {
      const local = nameOf(specifier.local);
      if (local && specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === factory) {
        names.add(local);
      }
    }
  });
  return names;
}

/**
 * The names bound to a `Form` in a file: the default or `Form` import of core or a theme, a variable holding the result
 * of core's `withTheme()` or a theme's `generateForm()`, and the names given with `--form`.
 */
// shortcut: names are matched file-wide, so a local that shadows one counts as a Form; use scope lookup if that bites
export function formNames(j: JSCodeshift, root: Collection, extra: readonly string[]): Set<string> {
  const names = new Set(extra);
  const factories = formFactoryNames(j, root);
  root.find(j.ImportDeclaration).forEach(({ node }) => {
    for (const specifier of FORM_PACKAGE.test(String(node.source.value)) ? (node.specifiers ?? []) : []) {
      const local = nameOf(specifier.local);
      const imported = specifier.type === 'ImportSpecifier' ? nameOf(specifier.imported) : undefined;
      if (local && (specifier.type === 'ImportDefaultSpecifier' || imported === 'Form' || imported === 'default')) {
        names.add(local);
      }
    }
  });
  root.find(j.VariableDeclarator).forEach(({ node: { id, init } }) => {
    if (id.type === 'Identifier' && isCallOf(j, init, factories)) {
      names.add(id.name);
    }
  });
  return names;
}

/** An element's name as it is written, which is dotted for a member expression such as `<Mui.Form>` */
const elementName = (name: JSXOpeningElement['name']): string | undefined => {
  if (name.type === 'JSXMemberExpression') {
    return `${elementName(name.object)}.${name.property.name}`;
  }
  return name.type === 'JSXIdentifier' ? name.name : undefined;
};

/** Whether a JSX element is a `Form` */
export const isFormElement = (opening: JSXOpeningElement, forms: ReadonlySet<string>) =>
  forms.has(elementName(opening.name) ?? '');

/** The names a file exports a `Form` under, `default` included, so the report can say which `--form` values it needs */
export function exportedFormNames(j: JSCodeshift, root: Collection, forms: ReadonlySet<string>): string[] {
  const exported: string[] = [];
  root.find(j.ExportNamedDeclaration).forEach(({ node }) => {
    if (node.declaration?.type === 'VariableDeclaration') {
      for (const declarator of node.declaration.declarations) {
        if (
          declarator.type === 'VariableDeclarator' &&
          declarator.id.type === 'Identifier' &&
          forms.has(declarator.id.name)
        ) {
          exported.push(declarator.id.name);
        }
      }
    }
    const fromFormPackage = FORM_PACKAGE.test(String(node.source?.value));
    for (const specifier of node.specifiers ?? []) {
      const local = specifier.type === 'ExportSpecifier' ? nameOf(specifier.local) : undefined;
      const exportedAs = specifier.type === 'ExportSpecifier' ? nameOf(specifier.exported) : undefined;
      const isForm = node.source
        ? fromFormPackage && (local === 'default' || local === 'Form')
        : forms.has(local ?? '');
      if (isForm && exportedAs) {
        exported.push(exportedAs);
      }
      // `export * as Mui` passes on a theme's `Form` as `Mui.Form`
      if (
        specifier.type === 'ExportNamespaceSpecifier' &&
        j.Identifier.check(specifier.exported) &&
        fromFormPackage &&
        node.source?.value !== '@rjsf/core'
      ) {
        exported.push(`${specifier.exported.name}.Form`);
      }
    }
  });
  // `export *` passes on a theme's named `Form` and never a default, which is the only `Form` core has
  root.find(j.ExportAllDeclaration).forEach(({ node }) => {
    const source = String(node.source.value);
    if (source !== '@rjsf/core' && FORM_PACKAGE.test(source)) {
      exported.push('Form');
    }
  });
  const factories = formFactoryNames(j, root);
  root.find(j.ExportDefaultDeclaration).forEach(({ node: { declaration } }) => {
    if ((declaration.type === 'Identifier' && forms.has(declaration.name)) || isCallOf(j, declaration, factories)) {
      exported.push('default');
    }
  });
  return exported;
}
