import type { ASTPath, ExportAllDeclaration, ExportNamedDeclaration, ImportDeclaration, Program } from 'jscodeshift';

import { isBound, isMember, nameOf, propertyOf, referencesOf } from './ast.ts';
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
/** The entries that cover exports v7 removed or renamed, to those exports */
const REMOVED_BY_ENTRY: Record<string, string[]> = {
  'utils-exports-only-what-rjsf-packages-use': [
    'canExpand',
    'ariaDescribedByIds',
    'dataURItoBlob',
    'dateRangeOptions',
    'getDateElementProps',
    'parseDateString',
    'toDateString',
    'pad',
    'findSchemaDefinition',
    'getInputProps',
    'getTemplate',
    'getWidget',
    'hashForSchema',
    'hashString',
    'sortedJSONStringify',
    'mergeDefaultsWithFormData',
    'replaceStringParameters',
    'schemaParser',
    'withIdRefPrefix',
    'isValueEmpty',
    'DEFINITIONS_KEY',
    'DEPENDENCIES_KEY',
    'DISCRIMINATOR_PATH',
    'ENUM_KEY',
    'FORM_CONTEXT_NAME',
    'IF_KEY',
    'NAME_KEY',
    'RJSF_PREFIX_KEY',
  ],
  'experimental-component-update-strategy-removed': ['shouldRender', 'shallowEquals', 'ComponentUpdateStrategy'],
  'form-ref-is-a-formref-handle': ['FormState'],
  'get-default-registry-removed': ['getDefaultRegistry'],
  'tofieldpathid-and-usedeepcomparememo-removed': ['toFieldPathId', 'FieldPathId', 'useDeepCompareMemo'],
  'path-schema-helpers-removed': ['getUsedFormData', 'getFieldNames', 'toPathSchema', 'PathSchema'],
  'make-all-references-absolute-removed': ['makeAllReferencesAbsolute'],
  'enum-option-value-encoder-removed': ['enumOptionValueEncoder'],
  'remove-empty-optional-objects-removed': ['removeOptionalEmptyObjects'],
  'removed-option-scoring-and-root-schema-utils': [
    'getOptionMatchingSimpleDiscriminator',
    'isRootSchema',
    'relaxOptionsForScoring',
    'schemaHasNestedConditional',
  ],
  'junk-option-id-removed': ['JUNK_OPTION_ID'],
  'generic-symbol-object-type-removed': ['GenericSymbolObjectType'],
  'experimental-prefix-dropped': [
    'Experimental_ArrayMinItems',
    'Experimental_CustomMergeAllOf',
    'Experimental_DefaultFormStateBehavior',
  ],
};
const REMOVED_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(REMOVED_BY_ENTRY).flatMap(([slug, names]) => names.map((name) => [name, slug])),
);
/** A theme's dictionary, and the expression a component is read from it by */
const GROUPS = [
  ['Widgets', 'Widgets', ''],
  ['Templates', 'Templates', ''],
  ['ButtonTemplates', 'Templates', '.ButtonTemplates'],
] as const;

/** Where a v6 path's export is in v7: a module's export, or a key of a theme's dictionary */
type Target = { module: string; name: string } | { object: string; member: string; key: string };

/** A path through a package's `lib/` or `dist/`, which v7's `exports` no longer resolve */
const DEEP_PATH = /^(@rjsf\/[^/]+)\/(lib|dist)(?:\/(.*))?$/;

/**
 * A v6 `lib/` or `dist/` path's module, as a `lib/` path without its extension or a trailing `/index`, or `''` for the
 * package itself. v6's `dist/*.cjs` was the per-file build of `lib/*.js`, and `compileSchemaValidators`' own builds are
 * its subpath's; its other `dist/` files were the whole package
 */
function libPathOf(folder: string, rest: string) {
  const perFile = folder === 'lib' || /\.cjs$|^compileSchemaValidators(?:\.esm)?(?:\.js)?$/.test(rest);
  return perFile ? rest.replace(/(?:\.esm)?\.c?js$/, '').replace(/(?:^|\/)index$/, '') : '';
}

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

/**
 * The entry and note for a path that is flagged as written: a `compileSchemaValidators` build its package publishes as
 * a subpath goes under that entry, and a per-file `dist/` build is its deep import, not the package
 */
function pathReport(path: string, slug: string): [slug: string, note: string] {
  const deep = slug === DIST || slug === DEEP ? DEEP_PATH.exec(path) : null;
  const libPath = deep ? libPathOf(deep[2], deep[3] ?? '') : '';
  const subpath = `${deep?.[1]}/compileSchemaValidators`;
  if (deep && libPath === 'compileSchemaValidators' && V6_LAYOUT[deep[1]]?.modules[subpath]) {
    return [
      COMPILE,
      `point it at the \`${subpath}\` subpath; ${slug === DIST ? 'v7 publishes no `dist/` build' : NOTES[DEEP]}`,
    ];
  }
  return [
    slug,
    libPath && slug === DIST ? `it is v6’s build of \`lib/${libPath}.js\`, a deep import; ${NOTES[DEEP]}` : NOTES[slug],
  ];
}

/** The entry and note an `@rjsf` path or package name v7 doesn't publish is flagged under, for `package-json` */
export function pathFlag(path: string): [slug: string, note: string] | undefined {
  const slug = slugOfPath(path);
  return slug ? pathReport(path, slug) : undefined;
}

const NOTES: Record<string, string> = {
  [SHADCN_CSS]:
    'remove the stylesheet and add `@source "../node_modules/@rjsf/shadcn/lib";` to your Tailwind CSS, adjusting the path',
  ...Object.fromEntries(
    Object.values(REMOVED_THEMES).map((slug) => [
      slug,
      'pick another theme and replace the dependency and its imports',
    ]),
  ),
  [INTERNALS]:
    'call `schemaUtils.getDefaultFormState()`, or `schemaUtils.getClosestMatchingOption()` for `calculateIndexScore()`',
  [DIST]: 'point it at the package root; v7 publishes no `dist/` build',
  [LABEL]:
    "`FieldLabel` no longer adds `control-label`: pass `className={joinClassNames('rjsf-field-label', registry.classMap.fieldLabel)}`",
  [TEST_REGISTRY]: 'add `@rjsf/validator-ajv8` to your dev dependencies, which `@rjsf/core/testing` needs',
  [DEEP]: 'v7 resolves only a package’s root and the subpaths its `exports` list',
};

/** Rewrites imports of paths v7 no longer publishes, and of names that moved to another entry point */
export const imports: Transform = {
  name: 'imports',
  guideFixtures: [COMPILE, DEEP, DIST, TEST_REGISTRY, THEME_COMPONENT],
  run(context) {
    const { j, root, edits, report, quoted, file } = context;
    const sources = new Set<unknown>();
    /** The named imports to add to each module, and the first deep declaration its new import can take the place of */
    const wanted = new Map<
      string,
      { host: ImportDeclaration; entries: { text: string; imported: string; local: string; typeOnly: boolean }[] }
    >();
    const deepImports: ImportDeclaration[] = [];
    /** Each theme dictionary's destructure, by the expression it reads */
    const destructures = new Map<string, string[]>();
    const sourceText = (node: { source?: unknown }, value: string) => {
      const raw = edits.text(node.source);
      return `${raw[0]}${value}${raw[0]}`;
    };
    // The file's own imports and exports are its top-level statements; one in a `declare module` block is that block's
    const program = root.get('program') as ASTPath<Program>;
    const statements = program.node.body;
    const rootImports = statements.filter((statement) => j.ImportDeclaration.check(statement));
    const lastImport = statements.findLastIndex((statement) => j.ImportDeclaration.check(statement));
    /** Whether code runs between the imports, before the destructure that goes after the last of them */
    const codeAmongImports = statements
      .slice(0, lastImport)
      .some(
        (statement) =>
          !j.ImportDeclaration.check(statement) &&
          !j.ExportAllDeclaration.check(statement) &&
          !/^TS(?:Module|Interface|TypeAlias)Declaration$/.test(statement.type) &&
          !(j.ExportNamedDeclaration.check(statement) && statement.source),
      );
    /** Whether a top-level type, interface, enum or namespace is named `name`, which ast-types' scope doesn't bind */
    const declaresType = (name: string) =>
      statements.some((statement) => {
        const declaration = j.ExportNamedDeclaration.check(statement) ? statement.declaration : statement;
        return (
          /^TS(?:Interface|TypeAlias|Enum|Module)Declaration$/.test(declaration?.type ?? '') &&
          nameOf((declaration as { id?: { name?: unknown } }).id) === name
        );
      });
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
    /** The local name the file's top-level imports give `module`'s export `name`, `default` included */
    const importedLocal = (module: string, name: string) =>
      nameOf(
        rootImports
          .filter((declaration) => declaration.source.value === module)
          .flatMap((declaration) => declaration.specifiers ?? [])
          .find(
            (specifier) =>
              (specifier.type === 'ImportDefaultSpecifier' && name === 'default') ||
              (specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === name),
          )?.local,
      );
    /** Whether the file imports `name` from `module` for its type only, which a destructure can't read */
    const typeImported = (module: string, name: string) =>
      rootImports.some(
        (declaration) =>
          declaration.source.value === module &&
          (declaration.specifiers ?? []).some(
            (specifier) =>
              specifier.type === 'ImportSpecifier' &&
              nameOf(specifier.imported) === name &&
              (declaration.importKind === 'type' || (specifier as { importKind?: string }).importKind === 'type'),
          ),
      );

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
      // An export whose component is named as v6's was, such as `ErrorListTemplate` or a theme's default `Form`
      const renamed = Object.entries(layout.renamed ?? {}).flatMap(([entry, names]) =>
        Object.keys(names)
          .filter((exported) => names[exported] === v7Name)
          .map((exported) => ({ module: entry, name: exported })),
      );
      if (renamed[0]) {
        return renamed[0];
      }
      for (const [group, object, member] of GROUPS) {
        const keys = layout[group] ?? {};
        const key = Object.keys(keys).find((entry) => entry === name || keys[entry] === name);
        if (key) {
          return { object, member, key };
        }
      }
      return undefined;
    };

    /** The local name a theme's dictionary has here, from its root or from a deep path this transform rewrites to it */
    const dictionaryLocal = (pkg: string, object: string) =>
      importedLocal(pkg, object) ??
      rootImports
        .filter((declaration) => declaration.importKind !== 'type')
        .flatMap((declaration) => {
          const deep = DEEP_PATH.exec(String(declaration.source.value));
          const path = deep?.[1] === pkg ? libPathOf(deep[2], deep[3] ?? '') : undefined;
          return path === undefined
            ? []
            : (declaration.specifiers ?? []).filter((specifier) => {
                if ((specifier as { importKind?: string }).importKind === 'type') {
                  return false;
                }
                const imported = specifier.type === 'ImportSpecifier' ? nameOf(specifier.imported) : undefined;
                const name =
                  specifier.type === 'ImportDefaultSpecifier' || imported === 'default'
                    ? V6_LAYOUT[pkg]?.defaults?.[path]
                    : imported;
                const target = targetOf(pkg, path, name);
                return target && 'module' in target && target.module === pkg && target.name === object;
              });
        })
        .map((specifier) => nameOf(specifier.local))[0];

    const want = (module: string, imported: string, local: string, typeOnly: boolean, from: ImportDeclaration) => {
      const { host, entries } = wanted.get(module) ?? { host: from, entries: [] };
      if (!entries.some((entry) => entry.imported === imported && entry.local === local)) {
        entries.push({ text: imported === local ? imported : `${imported} as ${local}`, imported, local, typeOnly });
      }
      wanted.set(module, { host, entries });
    };

    const flag = (node: unknown, slug: string, note = NOTES[slug]) => report({ slug, status: 'flagged', node, note });

    /** Why a name has no v7 export, naming the entry that covers it when it has one */
    const missingNote = (names: string, verb: string, name?: string) =>
      name && REMOVED_NAMES[name]
        ? `\`${name}\` has no v7 export: see the \`${REMOVED_NAMES[name]}\` entry; ${NOTES[DEEP]}`
        : `${names} has no v7 export to ${verb} instead; ${NOTES[DEEP]}`;

    /** Reports a rewrite of a deep path, under the entry of a target that needs more than the new path */
    const reportFixed = (node: unknown, targets: Target[], slug: string) => {
      const modules = targets.flatMap((target) => ('module' in target ? [target] : []));
      const entries = [
        ...(modules.some(({ name }) => name === 'FieldLabel') ? [LABEL] : []),
        ...(modules.some(({ module }) => module === '@rjsf/core/testing') ? [TEST_REGISTRY] : []),
      ];
      if (entries.length === 0) {
        report({ slug, status: 'fixed', node });
      }
      for (const entry of entries) {
        report({ slug: entry, status: 'fixed', node, note: NOTES[entry] });
      }
    };

    /** Rewrites a deep `lib/` import whose every name v7 exports, or reports it */
    function deepImport(declaration: ImportDeclaration, pkg: string, path: string, slug: string) {
      const specifiers = declaration.specifiers ?? [];
      // ast-types leaves out a specifier's own `type`, as in `import { type A }`
      const typeOnly = (specifier: unknown) =>
        declaration.importKind === 'type' || (specifier as { importKind?: string }).importKind === 'type';
      if (specifiers.length === 0) {
        flag(declaration, slug, `import what you need from the package root; ${NOTES[DEEP]}`);
        return;
      }
      const resolved = specifiers.map((specifier) => {
        if (specifier.type === 'ImportNamespaceSpecifier') {
          return { specifier, name: undefined, target: undefined };
        }
        const name =
          specifier.type === 'ImportDefaultSpecifier' || nameOf(specifier.imported) === 'default'
            ? V6_LAYOUT[pkg]?.defaults?.[path]
            : nameOf(specifier.imported);
        return { specifier, name, target: targetOf(pkg, path, name) };
      });
      const missing = resolved.filter(({ target }) => !target);
      const groups = resolved.flatMap(({ target }) => (target && 'key' in target ? [target] : []));
      const taken = groups.find(
        ({ object }) =>
          typeImported(pkg, object) ||
          (!dictionaryLocal(pkg, object) &&
            (isBound(program, object) || declaresType(object) || (claimed.get(object) ?? pkg) !== pkg)),
      );
      if (taken) {
        flag(declaration, THEME_COMPONENT, `\`${taken.object}\` already names something else in this file`);
        return;
      }
      if (missing.length > 0) {
        const names = missing
          .map(({ specifier, name }) => {
            if (name) {
              return `\`${name}\``;
            }
            return specifier.type === 'ImportNamespaceSpecifier'
              ? 'a namespace import'
              : 'a default import of a v6 file with no default export';
          })
          .join(', ');
        if (resolved.some(({ name }) => name !== undefined && INTERNAL_NAMES.has(name))) {
          flag(declaration, INTERNALS);
        } else {
          flag(declaration, slug, missingNote(names, 'import', missing.length === 1 ? missing[0].name : undefined));
        }
        return;
      }
      if (groups.length > 0 && codeAmongImports) {
        flag(
          declaration,
          THEME_COMPONENT,
          'code between the imports could read the component before the `const` that reads it from its dictionary, which goes after the last import',
        );
        return;
      }
      if (groups.length > 0 && /\.d\.[cm]?ts$/.test(file)) {
        flag(
          declaration,
          THEME_COMPONENT,
          'a theme component is read from its dictionary, which a declaration file can’t do',
        );
        return;
      }
      if (resolved.some(({ specifier, target }) => target && 'key' in target && typeOnly(specifier))) {
        flag(
          declaration,
          THEME_COMPONENT,
          'a theme component is read from its dictionary, which a type import can’t do',
        );
        return;
      }
      for (const { specifier, target } of resolved) {
        const local = nameOf(specifier.local) ?? '';
        if (target && 'module' in target) {
          want(target.module, target.name, local, typeOnly(specifier), declaration);
        } else if (target) {
          const object = dictionaryLocal(pkg, target.object) ?? target.object;
          const reader = `${object}${target.member}`;
          destructures.set(reader, [
            ...(destructures.get(reader) ?? []),
            target.key === local ? local : `${target.key}: ${local}`,
          ]);
          if (!dictionaryLocal(pkg, target.object)) {
            claimed.set(target.object, pkg);
            want(pkg, target.object, target.object, false, declaration);
          }
        }
      }
      deepImports.push(declaration);
      reportFixed(
        declaration,
        resolved.flatMap(({ target }) => (target ? [target] : [])),
        groups.length > 0 ? THEME_COMPONENT : slug,
      );
    }

    /** Rewrites a deep `lib/` re-export whose every name a v7 module exports, or reports it */
    function deepExport(declaration: ExportNamedDeclaration, pkg: string, path: string, slug: string) {
      const lines = new Map<string, string[]>();
      const targets: Target[] = [];
      const specifiers = (declaration.specifiers ?? []).map((specifier) => {
        const local = specifier.type === 'ExportSpecifier' ? nameOf(specifier.local) : undefined;
        const exported = specifier.type === 'ExportSpecifier' ? (nameOf(specifier.exported) ?? local) : undefined;
        const name = local === 'default' ? V6_LAYOUT[pkg]?.defaults?.[path] : local;
        return { specifier, exported, name, target: targetOf(pkg, path, name) };
      });
      // A theme component has no module to re-export it from, so the note writes out each step
      const keysByDictionary = new Map<string, Set<string>>();
      const exports: string[] = [];
      for (const { target, exported } of specifiers) {
        if (target && 'key' in target && exported !== undefined) {
          const dictionary = `${target.object}${target.member}`;
          keysByDictionary.set(dictionary, (keysByDictionary.get(dictionary) ?? new Set()).add(target.key));
          exports.push(target.key === exported ? exported : `${target.key} as ${exported}`);
        }
      }
      if (exports.length > 0) {
        const objects = new Set([...keysByDictionary.keys()].map((dictionary) => dictionary.split('.')[0]));
        const steps = [
          `import { ${[...objects].join(', ')} } from ${quoted(pkg)};`,
          ...[...keysByDictionary].map(([dictionary, keys]) => `const { ${[...keys].join(', ')} } = ${dictionary};`),
          `export { ${exports.join(', ')} };`,
        ];
        flag(
          declaration,
          THEME_COMPONENT,
          `re-export it from the theme's dictionary: ${steps.map((step) => `\`${step}\``).join(', ')}`,
        );
        return;
      }
      for (const { specifier, exported, name, target } of specifiers) {
        if (!target || !('module' in target) || exported === undefined) {
          const what =
            specifier.type === 'ExportNamespaceSpecifier' ? 'a namespace re-export' : `\`${exported ?? name}\``;
          flag(declaration, slug, missingNote(what, 're-export', name));
          return;
        }
        targets.push(target);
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
      reportFixed(declaration, targets, slug);
    }

    /**
     * Moves a re-export of `getTestRegistry` from `@rjsf/core` to `@rjsf/core/testing`, saying whether that rewrote the
     * declaration's source
     */
    function testRegistryExport(declaration: ExportNamedDeclaration) {
      const specifiers = declaration.specifiers ?? [];
      const reexport = specifiers.find(
        (specifier) => specifier.type === 'ExportSpecifier' && nameOf(specifier.local) === 'getTestRegistry',
      );
      if (!reexport) {
        return false;
      }
      report({ slug: TEST_REGISTRY, status: 'fixed', node: reexport, note: NOTES[TEST_REGISTRY] });
      const module = sourceText(declaration, '@rjsf/core/testing');
      if (specifiers.length === 1) {
        edits.replace(declaration.source, module);
        return true;
      }
      const keyword = declaration.exportKind === 'type' ? 'export type' : 'export';
      edits.removeItems(specifiers, new Set([reexport]));
      edits.insertAfter(declaration, `\n${keyword} { ${edits.text(reexport)} } from ${module};`);
      return false;
    }

    /** Moves `getTestRegistry` from `@rjsf/core` to `@rjsf/core/testing`, saying whether that rewrote the source */
    function testRegistry(declaration: ImportDeclaration) {
      const specifiers = declaration.specifiers ?? [];
      const moved = specifiers.find(
        (specifier) => specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === 'getTestRegistry',
      );
      if (!moved) {
        return false;
      }
      report({ slug: TEST_REGISTRY, status: 'fixed', node: moved, note: NOTES[TEST_REGISTRY] });
      movedFrom.add(declaration);
      const module = '@rjsf/core/testing';
      if (specifiers.length === 1) {
        edits.replace(declaration.source, sourceText(declaration, module));
        return true;
      }
      const text = edits.text(moved);
      const target = importOf(module);
      const named = specifiers.filter((specifier) => specifier.type === 'ImportSpecifier');
      const typeOnly = declaration.importKind === 'type';
      const keyword = typeOnly ? 'import type' : 'import';
      if (named.length === 1) {
        edits.replace(
          declaration,
          `${keyword} ${edits.text(specifiers[0])} from ${sourceText(declaration, '@rjsf/core')};`,
        );
      } else {
        edits.removeItems(named, new Set([moved]));
      }
      // A value import can't go into an `import type`, which would leave `getTestRegistry()` uncallable
      if (!target || (target.importKind === 'type' && !typeOnly) || !addNamedImport(edits, target, text, typeOnly)) {
        edits.insertAfter(declaration, `\n${keyword} { ${text} } from ${quoted(module)};`);
      }
      return named.length === 1;
    }

    /** The export a namespace use reads: `NS.x`, `NS['x']`, `NS.X` as a type or in `typeof`, or `<NS.X>` */
    function memberRead(node: unknown, holder: unknown): string | undefined {
      if (isMember(j, holder) && holder.object === node) {
        return j.StringLiteral.check(holder.property) ? holder.property.value : propertyOf(j, holder);
      }
      if (j.TSQualifiedName.check(holder) && holder.left === node) {
        return j.Identifier.check(holder.right) ? holder.right.name : undefined;
      }
      return j.JSXMemberExpression.check(holder) && holder.object === node ? holder.property.name : undefined;
    }

    /** Moves `getTestRegistry` out of a declaration of `@rjsf/core`'s root, saying whether that rewrote its source */
    function coreRoot(declaration: ImportDeclaration | ExportNamedDeclaration | ExportAllDeclaration) {
      if (j.ImportDeclaration.check(declaration)) {
        const namespace = root
          .find(j.ImportNamespaceSpecifier)
          .filter(({ parent }) => parent?.node === declaration)
          .paths()[0];
        const local = nameOf(namespace?.node.local);
        // Any use but a read of another export may reach `getTestRegistry`: read, cast, passed or handed on
        if (
          namespace &&
          referencesOf(j, namespace.get('local') as ASTPath, true).some(({ node, parent }) => {
            const read = memberRead(node, parent?.node);
            return read === undefined || read === 'getTestRegistry';
          })
        ) {
          flag(
            declaration,
            TEST_REGISTRY,
            `\`${local}.getTestRegistry\` is gone: import \`getTestRegistry\` from \`@rjsf/core/testing\`; ${NOTES[TEST_REGISTRY]}`,
          );
        }
        return testRegistry(declaration);
      }
      // `export * as T` reaches this as a named export, though it re-exports the whole module as `export *` does
      if (
        j.ExportNamedDeclaration.check(declaration) &&
        !(declaration.specifiers ?? []).some((specifier) => specifier.type === 'ExportNamespaceSpecifier')
      ) {
        return testRegistryExport(declaration);
      }
      flag(
        declaration,
        TEST_REGISTRY,
        "`@rjsf/core` no longer exports `getTestRegistry`: add `export { getTestRegistry } from '@rjsf/core/testing'` if this module's users need it",
      );
      return false;
    }

    for (const statement of statements) {
      if (
        j.ImportDeclaration.check(statement) ||
        j.ExportNamedDeclaration.check(statement) ||
        j.ExportAllDeclaration.check(statement)
      ) {
        visit(statement);
      }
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
      if (!slug) {
        if (value === '@rjsf/core') {
          coreRoot(declaration);
        }
        return;
      }
      if (!deep || (slug !== DIST && slug !== DEEP)) {
        flag(declaration, slug);
        return;
      }
      const [, pkg, folder, rest = ''] = deep;
      const libPath = libPathOf(folder, rest);
      const subpath = `${pkg}/${libPath}`;
      if (libPath === '') {
        if (!(pkg === '@rjsf/core' && coreRoot(declaration))) {
          edits.replace(source, sourceText(declaration, pkg));
        }
        report({ slug, status: 'fixed', node: declaration });
      } else if (libPath === 'compileSchemaValidators' && V6_LAYOUT[pkg]?.modules[subpath]) {
        edits.replace(source, sourceText(declaration, subpath));
        report({ slug: COMPILE, status: 'fixed', node: declaration });
      } else if (j.ExportAllDeclaration.check(declaration)) {
        flag(declaration, ...pathReport(value, slug));
      } else if (j.ImportDeclaration.check(declaration)) {
        deepImport(declaration, pkg, libPath, slug);
      } else {
        deepExport(declaration, pkg, libPath, slug);
      }
    }

    // Any other string naming a path v7 doesn't publish, as in `require()`, `vi.mock()` or a bundler alias
    root.find(j.StringLiteral).forEach(({ node }) => {
      const slug = sources.has(node) ? undefined : slugOfPath(node.value);
      if (slug) {
        flag(node, ...pathReport(node.value, slug));
      }
    });

    // A module the file already imports takes the names there, unless that import can't take a named one; the rest
    // go in a new import in place of the first deep declaration they came from
    const replaced = new Map<ImportDeclaration, string[]>();
    for (const [module, { host, entries }] of wanted) {
      const existing = importOf(module);
      const left = entries.filter(
        ({ text, imported, local, typeOnly }) =>
          importedLocal(module, imported) !== local &&
          !(
            imported !== 'default' &&
            existing &&
            existing.importKind !== 'type' &&
            addNamedImport(edits, existing, text, typeOnly)
          ),
      );
      const clause = left.find(({ imported }) => imported === 'default');
      // `import type A, { B }` isn't valid, and `import A, { B }` would load a module a type-only `A` never did
      const groups =
        clause?.typeOnly && left.length > 1 ? [[clause], left.filter((entry) => entry !== clause)] : [left];
      for (const group of groups) {
        const head = group.find(({ imported }) => imported === 'default');
        const named = group.filter((entry) => entry !== head);
        const allTypes = group.every(({ typeOnly }) => typeOnly);
        const names = named
          .toSorted((a, b) => a.imported.localeCompare(b.imported))
          .map(({ text, typeOnly }) => (typeOnly && !allTypes ? `type ${text}` : text));
        const bindings = [head?.local, names.length > 0 ? `{ ${names.join(', ')} }` : undefined].filter(Boolean);
        if (bindings.length > 0) {
          replaced.set(host, [
            ...(replaced.get(host) ?? []),
            `${allTypes ? 'import type' : 'import'} ${bindings.join(', ')} from ${sourceText(host, module)};`,
          ]);
        }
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
