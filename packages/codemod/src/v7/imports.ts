import type { ExportAllDeclaration, ExportNamedDeclaration, ImportDeclaration } from 'jscodeshift';

import { nameOf } from './ast.ts';
import { addNamedImport } from './importEdits.ts';
import type { Transform } from './types.ts';
import { V6_LAYOUT } from './v6Layout.ts';

const DEEP = 'deep-imports-removed';
const DIST = 'esm-only-packages';
const COMPILE = 'compile-schema-validators-is-a-subpath';
const TEST_REGISTRY = 'get-test-registry-moved-to-core-testing';
const THEME_COMPONENT = 'theme-components-have-no-import-path';
const LABEL = 'label-is-exported-as-fieldlabel';
const INTERNALS = 'utils-default-state-internals-not-exported';
const SHADCN_CSS = 'shadcn-prebuilt-stylesheets-removed';
const REMOVED_THEMES: Record<string, string> = {
  '@rjsf/primereact': 'primereact-theme-removed',
  '@rjsf/semantic-ui': 'semantic-ui-theme-removed',
};
const INTERNAL_NAMES = new Set([
  'AdditionalItemsHandling',
  'calculateIndexScore',
  'computeDefaults',
  'getArrayDefaults',
  'getDefaultBasedOnSchemaType',
  'getObjectDefaults',
]);
/** A theme's dictionary, and the expression a component is read from it by */
const GROUPS = [
  ['Widgets', 'Widgets', ''],
  ['Templates', 'Templates', ''],
  ['ButtonTemplates', 'Templates', '.ButtonTemplates'],
] as const;

/** Where a v6 path's export is in v7: a module's export, or a key of a theme's dictionary */
type Target = { module: string; name: string } | { pkg: string; object: string; member: string; key: string };

/** A path through a package's `lib/` or `dist/`, which v7's `exports` no longer resolve */
const DEEP_PATH = /^(@rjsf\/[^/]+)\/(lib|dist)(?:\/(.*))?$/;

/** The entry an `@rjsf` path that no import can be rewritten from is reported under, or none for a v7 path */
function slugOfPath(path: string): string | undefined {
  const pkg = /^@rjsf\/[^/]+/.exec(path)?.[0] ?? '';
  if (REMOVED_THEMES[pkg]) {
    return REMOVED_THEMES[pkg];
  }
  if (pkg === '@rjsf/shadcn' && /\/dist\/.*\.css$/.test(path)) {
    return SHADCN_CSS;
  }
  const deep = DEEP_PATH.exec(path);
  if (!deep) {
    return undefined;
  }
  return deep[2] === 'dist' ? DIST : DEEP;
}

const NOTES: Record<string, string> = {
  [SHADCN_CSS]:
    'remove the stylesheet and add `@source "../node_modules/@rjsf/shadcn/lib";` to your Tailwind CSS, adjusting the path',
  [REMOVED_THEMES['@rjsf/primereact']]: 'pick another theme and replace the dependency and its imports',
  [REMOVED_THEMES['@rjsf/semantic-ui']]: 'pick another theme and replace the dependency and its imports',
  [DIST]: 'point it at the package root; v7 publishes no `dist/` build',
  [DEEP]: 'v7 resolves only a package’s root and the subpaths its `exports` list',
};

/** Rewrites imports of paths v7 no longer publishes, and of names that moved to another entry point */
export const imports: Transform = {
  name: 'imports',
  guideFixtures: [COMPILE, DEEP, DIST, TEST_REGISTRY, THEME_COMPONENT],
  run(context) {
    const { j, root, edits, report, quoted } = context;
    const sources = new Set<unknown>();
    /** The named imports to add to each module, by the deep declarations they come from */
    const wanted = new Map<string, { text: string; imported: string; local: string; typeOnly: boolean }[]>();
    /** The first deep declaration each module's new import can take the place of */
    const hosts = new Map<string, ImportDeclaration>();
    const deepImports: ImportDeclaration[] = [];
    /** Each theme dictionary's destructure, by the expression it reads */
    const destructures = new Map<string, string[]>();
    const sourceText = (node: { source?: unknown }, value: string) => {
      const raw = edits.text(node.source);
      return `${raw[0]}${value}${raw[0]}`;
    };
    const rootImports = root.find(j.ImportDeclaration).nodes();
    /** The `@rjsf/core` imports `getTestRegistry` was moved out of, which another name can't be added to */
    const movedFrom = new Set<ImportDeclaration>();
    /** The theme each dictionary name a rewrite imports is imported from, so two themes don't both import `Widgets` */
    const claimed = new Map<string, string>();
    const importOf = (module: string) =>
      rootImports.find(
        (declaration) =>
          declaration.source.value === module &&
          !movedFrom.has(declaration) &&
          !(declaration.specifiers ?? []).some((specifier) => specifier.type === 'ImportNamespaceSpecifier'),
      );
    const importedLocal = (module: string, name: string) =>
      rootImports
        .filter((declaration) => declaration.source.value === module)
        .flatMap((declaration) => declaration.specifiers ?? [])
        .find((specifier) => specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === name)?.local;
    const programScope = root.find(j.Program).paths()[0]?.scope as
      | { getBindings: () => Record<string, unknown[] | undefined> }
      | undefined;
    const bound = (name: string) => Boolean(programScope?.getBindings()[name]?.length);

    const targetOf = (pkg: string, path: string, name: string | undefined): Target | undefined => {
      const layout = V6_LAYOUT[pkg];
      if (!layout || name === undefined) {
        return undefined;
      }
      // The one component v7 exports under another name
      const v7Name =
        pkg === '@rjsf/core' && path === 'components/templates/FieldTemplate/Label' && name === 'Label'
          ? 'FieldLabel'
          : name;
      const module = Object.keys(layout.modules).find((entry) => layout.modules[entry].includes(v7Name));
      if (module) {
        return { module, name: v7Name };
      }
      for (const [group, object, member] of GROUPS) {
        const keys = layout[group] ?? {};
        const key = Object.keys(keys).find((entry) => entry === name || keys[entry] === name);
        if (key) {
          return { pkg, object, member, key };
        }
      }
      return undefined;
    };

    const want = (module: string, imported: string, local: string, typeOnly: boolean, from: ImportDeclaration) => {
      const list = wanted.get(module) ?? [];
      if (!list.some((entry) => entry.imported === imported && entry.local === local)) {
        list.push({ text: imported === local ? imported : `${imported} as ${local}`, imported, local, typeOnly });
      }
      wanted.set(module, list);
      if (!hosts.has(module)) {
        hosts.set(module, from);
      }
    };

    const flag = (node: unknown, slug: string, note = NOTES[slug]) => report({ slug, status: 'flagged', node, note });

    /** Rewrites a deep `lib/` import whose every name v7 exports, or reports it */
    function deepImport(declaration: ImportDeclaration, pkg: string, path: string) {
      const specifiers = declaration.specifiers ?? [];
      // ast-types leaves out a specifier's own `type`, as in `import { type A }`
      const typeOnly = (specifier: unknown) =>
        declaration.importKind === 'type' || (specifier as { importKind?: string }).importKind === 'type';
      if (specifiers.length === 0) {
        flag(declaration, DEEP, `import what you need from the package root; ${NOTES[DEEP]}`);
        return;
      }
      const resolved = specifiers.map((specifier) => {
        if (specifier.type === 'ImportNamespaceSpecifier') {
          return { specifier, name: undefined, target: undefined };
        }
        const name =
          specifier.type === 'ImportDefaultSpecifier' ? V6_LAYOUT[pkg]?.defaults?.[path] : nameOf(specifier.imported);
        return { specifier, name, target: targetOf(pkg, path, name) };
      });
      const missing = resolved.filter(({ target }) => !target);
      const groups = resolved.flatMap(({ target }) => (target && 'key' in target ? [target] : []));
      const taken = groups.find(
        (group) =>
          !importedLocal(group.pkg, group.object) &&
          (bound(group.object) || (claimed.get(group.object) ?? group.pkg) !== group.pkg),
      );
      if (taken) {
        flag(declaration, THEME_COMPONENT, `\`${taken.object}\` already names something else in this file`);
        return;
      }
      const typeGroup = resolved.some(({ specifier, target }) => target && 'key' in target && typeOnly(specifier));
      if (typeGroup && missing.length === 0) {
        flag(
          declaration,
          THEME_COMPONENT,
          'a theme component is read from its dictionary, which a type import can’t do',
        );
        return;
      }
      if (missing.length > 0) {
        const internal = resolved.some(({ name }) => name !== undefined && INTERNAL_NAMES.has(name));
        const names = missing.map(({ name }) => (name ? `\`${name}\`` : 'a namespace import')).join(', ');
        flag(
          declaration,
          internal ? INTERNALS : DEEP,
          internal
            ? 'call `schemaUtils.getDefaultFormState()`, or `schemaUtils.getClosestMatchingOption()` for `calculateIndexScore()`'
            : `${names || 'it'} has no v7 export to import instead; ${NOTES[DEEP]}`,
        );
        return;
      }
      for (const { specifier, target } of resolved) {
        const local = nameOf(specifier.local) ?? '';
        if (target && 'module' in target) {
          want(target.module, target.name, local, typeOnly(specifier), declaration);
        } else if (target) {
          const object = nameOf(importedLocal(target.pkg, target.object)) ?? target.object;
          const reader = `${object}${target.member}`;
          destructures.set(reader, [
            ...(destructures.get(reader) ?? []),
            target.key === local ? local : `${target.key}: ${local}`,
          ]);
          if (!importedLocal(target.pkg, target.object)) {
            claimed.set(target.object, target.pkg);
            want(target.pkg, target.object, target.object, false, declaration);
          }
        }
      }
      deepImports.push(declaration);
      const label = resolved.some(({ target }) => target && 'module' in target && target.name === 'FieldLabel');
      if (label) {
        report({
          slug: LABEL,
          status: 'fixed',
          node: declaration,
          note: "`FieldLabel` no longer adds `control-label`: pass `className={joinClassNames('rjsf-field-label', registry.classMap.fieldLabel)}`",
        });
      } else {
        report({ slug: groups.length > 0 ? THEME_COMPONENT : DEEP, status: 'fixed', node: declaration });
      }
    }

    /** Rewrites a deep `lib/` re-export whose every name a v7 module exports, or reports it */
    function deepExport(declaration: ExportNamedDeclaration, pkg: string, path: string) {
      const lines = new Map<string, string[]>();
      for (const specifier of declaration.specifiers ?? []) {
        const local = specifier.type === 'ExportSpecifier' ? nameOf(specifier.local) : undefined;
        const exported = specifier.type === 'ExportSpecifier' ? (nameOf(specifier.exported) ?? local) : undefined;
        const name = local === 'default' ? V6_LAYOUT[pkg]?.defaults?.[path] : local;
        const target = targetOf(pkg, path, name);
        if (!target || !('module' in target) || exported === undefined) {
          flag(declaration, DEEP, `\`${exported ?? name}\` has no v7 export to re-export instead; ${NOTES[DEEP]}`);
          return;
        }
        const list = lines.get(target.module) ?? [];
        const type = (specifier as { exportKind?: string }).exportKind === 'type' ? 'type ' : '';
        list.push(`${type}${target.name === exported ? exported : `${target.name} as ${exported}`}`);
        lines.set(target.module, list);
      }
      const keyword = declaration.exportKind === 'type' ? 'export type' : 'export';
      edits.replace(
        declaration,
        [...lines]
          .map(([module, names]) => `${keyword} { ${names.join(', ')} } from ${sourceText(declaration, module)};`)
          .join('\n'),
      );
      report({ slug: DEEP, status: 'fixed', node: declaration });
    }

    /** Moves a re-export of `getTestRegistry` from `@rjsf/core` to `@rjsf/core/testing` */
    function testRegistryExport(declaration: ExportNamedDeclaration) {
      const specifiers = declaration.specifiers ?? [];
      const reexport = specifiers.find(
        (specifier) => specifier.type === 'ExportSpecifier' && nameOf(specifier.local) === 'getTestRegistry',
      );
      if (!reexport) {
        return;
      }
      report({ slug: TEST_REGISTRY, status: 'fixed', node: reexport });
      const module = sourceText(declaration, '@rjsf/core/testing');
      if (specifiers.length === 1) {
        edits.replace(declaration.source, module);
        return;
      }
      const keyword = declaration.exportKind === 'type' ? 'export type' : 'export';
      edits.removeItems(specifiers, new Set([reexport]));
      edits.insertAfter(declaration, `\n${keyword} { ${edits.text(reexport)} } from ${module};`);
    }

    /** Moves `getTestRegistry` from `@rjsf/core` to `@rjsf/core/testing` */
    function testRegistry(declaration: ImportDeclaration) {
      const specifiers = declaration.specifiers ?? [];
      const moved = specifiers.find(
        (specifier) => specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === 'getTestRegistry',
      );
      if (!moved) {
        return;
      }
      const note = 'add `@rjsf/validator-ajv8` to your dev dependencies, which `@rjsf/core/testing` needs';
      report({ slug: TEST_REGISTRY, status: 'fixed', node: moved, note });
      movedFrom.add(declaration);
      const module = '@rjsf/core/testing';
      const text = edits.text(moved);
      const target = importOf(module);
      if (specifiers.length === 1) {
        edits.replace(declaration.source, sourceText(declaration, module));
        return;
      }
      const named = specifiers.filter((specifier) => specifier.type === 'ImportSpecifier');
      if (named.length === 1) {
        const keyword = declaration.importKind === 'type' ? 'import type' : 'import';
        edits.replace(
          declaration,
          `${keyword} ${edits.text(specifiers[0])} from ${sourceText(declaration, '@rjsf/core')};`,
        );
      } else {
        edits.removeItems(named, new Set([moved]));
      }
      if (!target || !addNamedImport(edits, target, text)) {
        edits.insertAfter(declaration, `\nimport { ${text} } from ${quoted(module)};`);
      }
    }

    const declarations: (ImportDeclaration | ExportNamedDeclaration | ExportAllDeclaration)[] = [
      ...rootImports,
      ...root.find(j.ExportNamedDeclaration).nodes(),
      ...root.find(j.ExportAllDeclaration).nodes(),
    ];
    for (const declaration of declarations) {
      visit(declaration);
    }

    function visit(declaration: ImportDeclaration | ExportNamedDeclaration | ExportAllDeclaration) {
      const { source } = declaration;
      if (!j.StringLiteral.check(source)) {
        return;
      }
      sources.add(source);
      const { value } = source;
      const slug = slugOfPath(value);
      const deep = DEEP_PATH.exec(value);
      if (j.ImportDeclaration.check(declaration) && value === '@rjsf/core') {
        testRegistry(declaration);
      } else if (j.ExportNamedDeclaration.check(declaration) && value === '@rjsf/core') {
        testRegistryExport(declaration);
      }
      if (!slug) {
        return;
      }
      if (!deep || (slug !== DIST && slug !== DEEP) || j.ExportAllDeclaration.check(declaration)) {
        flag(declaration, slug);
        return;
      }
      const [, pkg, kind, rest = ''] = deep;
      const libPath = rest.replace(/\.js$/, '').replace(/(?:^|\/)index$/, '');
      const subpath = `${pkg}/${libPath}`;
      if (kind === 'dist' || libPath === '') {
        edits.replace(source, sourceText(declaration, pkg));
        report({ slug: kind === 'dist' ? DIST : DEEP, status: 'fixed', node: declaration });
      } else if (libPath === 'compileSchemaValidators' && V6_LAYOUT[pkg]?.modules[subpath]) {
        edits.replace(source, sourceText(declaration, subpath));
        report({ slug: COMPILE, status: 'fixed', node: declaration });
      } else if (j.ImportDeclaration.check(declaration)) {
        deepImport(declaration, pkg, libPath);
      } else if (j.ExportNamedDeclaration.check(declaration)) {
        deepExport(declaration, pkg, libPath);
      }
    }

    // Any other string naming a path v7 doesn't publish, as in `require()`, `vi.mock()` or a bundler alias
    root.find(j.StringLiteral).forEach(({ node }) => {
      const slug = sources.has(node) ? undefined : slugOfPath(node.value);
      if (slug) {
        flag(node, slug);
      }
    });

    // A module the file already imports takes the names there, unless that import can't take a named one
    for (const [module, list] of wanted) {
      const existing = importOf(module);
      const left = list.filter(
        ({ text, imported, local, typeOnly }) =>
          nameOf(importedLocal(module, imported)) !== local &&
          !(existing && existing.importKind !== 'type' && addNamedImport(edits, existing, text, typeOnly)),
      );
      wanted.set(module, left);
    }
    const replaced = new Map<ImportDeclaration, string[]>();
    for (const [module, list] of [...wanted].filter(([, entries]) => entries.length > 0)) {
      const allTypes = list.every(({ typeOnly }) => typeOnly);
      const names = list
        .toSorted((a, b) => a.imported.localeCompare(b.imported))
        .map(({ text, typeOnly }) => (typeOnly && !allTypes ? `type ${text}` : text));
      const host = hosts.get(module);
      if (host) {
        replaced.set(host, [
          ...(replaced.get(host) ?? []),
          `${allTypes ? 'import type' : 'import'} { ${names.join(', ')} } from ${sourceText(host, module)};`,
        ]);
      }
    }
    for (const declaration of deepImports) {
      const lines = replaced.get(declaration);
      if (lines) {
        edits.replace(declaration, lines.join('\n'));
      } else {
        edits.remove(declaration);
      }
    }
    const last = rootImports.at(-1);
    if (destructures.size > 0 && last) {
      const consts = [...destructures].map(([reader, keys]) => `const { ${keys.join(', ')} } = ${reader};`);
      edits.insertAfter(last, `\n\n${consts.join('\n')}`);
    }
  },
};
