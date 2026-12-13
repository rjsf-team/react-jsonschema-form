// Writes packages/codemod/src/v7/v6Layout.ts, which the codemod's `imports` transform rewrites v6 `lib/` imports by:
// the name each v6.11.1 `lib/` file exports as `default`, read from that git tag, and the names v7 exports from each
// package's entry points, read from the source with the type checker. Run it with
// `pnpm --filter @rjsf/codemod run build-layout` after the v7 exports change; `test/layout.test.ts` fails until then

import jscodeshift from 'jscodeshift';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { API, SymbolFlags } from 'typescript/unstable/sync';
import type { Checker, Symbol as TsSymbol } from 'typescript/unstable/sync';

import { nameOf } from '../src/v7/ast.ts';
import { parse } from '../src/v7/parse.ts';
import type { PackageLayout } from '../src/v7/v6Layout.ts';

export const ROOT = join(import.meta.dirname, '../../..');
export const V6_TAG = 'v6.11.1';
/** The v6 packages an app could import from; the removed themes are reported by their own entries instead */
const SKIPPED_V6 = new Set(['docs', 'playground', 'snapshot-tests', 'primereact', 'semantic-ui']);
/** A theme's component dictionaries, whose keys are where `imports` sends a theme component's v6 path */
const GROUPS = ['Widgets', 'Templates'] as const;

export const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 2 ** 26 });

/** The `lib/` path a v6 source file was published at */
const libPath = (file: string) => file.replace(/\.tsx?$/, '').replace(/(?:^|\/)index$/, '');

/** Each v6 package's `lib/` files' `default` export names, following `export { default } from` to the file it names */
function readV6Defaults(): Record<string, Record<string, string>> {
  const files = git('ls-tree', '-r', '--name-only', V6_TAG, 'packages')
    .split('\n')
    .filter(
      (file) =>
        /^packages\/[^/]+\/src\/.*\.tsx?$/.test(file) && !file.endsWith('.d.ts') && !SKIPPED_V6.has(file.split('/')[1]),
    );
  const sources = new Map(files.map((file) => [file, git('show', `${V6_TAG}:${file}`)]));
  const resolve = (from: string, specifier: string) => {
    const base = join(from, '..', specifier).replace(/\.(?:js|tsx?)$/, '');
    return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((file) => sources.has(file));
  };
  const defaultName = (file: string, seen = new Set<string>()): string | undefined => {
    const source = sources.get(file);
    if (source === undefined || seen.has(file)) {
      return undefined;
    }
    seen.add(file);
    const j = jscodeshift;
    const root = parse(source, file);
    const declaration = root.find(j.ExportDefaultDeclaration).nodes()[0]?.declaration;
    if (declaration) {
      const id = 'id' in declaration && j.Identifier.check(declaration.id) ? declaration.id.name : undefined;
      // An anonymous default, such as `export default generateTemplates()`, is named by its file
      return id ?? (j.Identifier.check(declaration) ? declaration.name : basename(libPath(file)));
    }
    for (const reexport of root.find(j.ExportNamedDeclaration).nodes()) {
      const specifier = reexport.specifiers?.find(
        (entry) => entry.type === 'ExportSpecifier' && nameOf(entry.exported) === 'default',
      );
      if (specifier?.type === 'ExportSpecifier') {
        const local = nameOf(specifier.local);
        const target = j.StringLiteral.check(reexport.source) ? resolve(file, reexport.source.value) : undefined;
        return local === 'default' && target ? defaultName(target, seen) : local;
      }
    }
    return undefined;
  };
  const layout: Record<string, Record<string, string>> = {};
  for (const file of files) {
    const [, pkg, path] = /^packages\/([^/]+)\/src\/(.*)$/.exec(file) ?? [];
    const name = libPath(path) === '' ? undefined : defaultName(file);
    if (name !== undefined) {
      (layout[`@rjsf/${pkg}`] ??= {})[libPath(path)] = name;
    }
  }
  return layout;
}

/** The names a module symbol exports, other than `default` */
const exportNames = (checker: Checker, module: TsSymbol) =>
  checker
    .getExportsOfModule(module)
    .map(({ name }) => name)
    .filter((name) => name !== 'default')
    .toSorted();

/** Each key of a dictionary, to the name of the file its component is declared in, which names the component */
function dictionary(checker: Checker, symbol: TsSymbol): Record<string, string> {
  const type = checker.getTypeOfSymbol(symbol);
  const entries = type
    ? checker.getPropertiesOfType(type).flatMap((property) => {
        const declaration = checker.getTypeOfSymbol(property)?.getSymbol()?.valueDeclaration?.resolve();
        let file: { parent?: unknown; fileName?: string } | undefined = declaration;
        while (file?.parent) {
          file = file.parent;
        }
        // A function's own name, or else its file's, since an arrow function or a wrapped component has none
        const name = (declaration as { name?: { text?: string } } | undefined)?.name?.text;
        const component = name ?? (file?.fileName && basename(file.fileName).replace(/\.tsx?$/, ''));
        return component && property.name !== 'ButtonTemplates' ? [[property.name, component] as const] : [];
      })
    : [];
  return Object.fromEntries(entries.toSorted(([a], [b]) => a.localeCompare(b)));
}

/** A module's exports that hold a function or class of another name, `default` included, to that name */
function componentNames(checker: Checker, module: TsSymbol): Record<string, string> {
  const entries = checker.getExportsOfModule(module).flatMap((exported) => {
    // SymbolFlags is a bit set
    // oxlint-disable-next-line no-bitwise
    const symbol = exported.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
    // `export default Form;` takes the name it exports, as the default may be a wrapper such as `memo(Form)`; another
    // export takes its function or class's own name, which an instance such as `customizeValidator()` lacks
    const declaration = (exported.name === 'default' ? exported : symbol).declarations[0]?.resolve() as
      | { name?: { text?: string }; expression?: { text?: string } }
      | undefined;
    const name = exported.name === 'default' ? declaration?.expression?.text : declaration?.name?.text;
    return name && name !== exported.name ? [[exported.name, name] as const] : [];
  });
  return Object.fromEntries(entries.toSorted(([a], [b]) => a.localeCompare(b)));
}

/** Every published `@rjsf` package's v7 entry points and dictionaries, read from its source */
export function readV7Exports(): Record<string, PackageLayout> {
  const api = new API({ cwd: ROOT });
  try {
    const snapshot = api.updateSnapshot({
      openProjects: ['tsconfig.typecheck.json', 'tsconfig.typecheck-bundler.json'].map((name) => join(ROOT, name)),
    });
    const layout: Record<string, PackageLayout> = {};
    const manifests = readdirSync(join(ROOT, 'packages'))
      .toSorted()
      .filter((dir) => !SKIPPED_V6.has(dir))
      .map((dir) => ({
        dir,
        ...(JSON.parse(readFileSync(join(ROOT, 'packages', dir, 'package.json'), 'utf8')) as {
          name: string;
          private?: boolean;
          exports?: Record<string, string | Record<string, string>>;
        }),
      }))
      .filter((manifest) => !manifest.private);
    for (const { dir, name, exports } of manifests) {
      const entry: PackageLayout = { modules: {} };
      // A stylesheet's export has no `@rjsf/source` condition
      const entryPoints = Object.entries(exports ?? {}).flatMap(([subpath, target]) =>
        typeof target === 'object' && target['@rjsf/source'] ? [[subpath, target['@rjsf/source']] as const] : [],
      );
      for (const [subpath, source] of entryPoints) {
        const file = join(ROOT, 'packages', dir, source);
        const project = snapshot.getDefaultProjectForFile(file);
        const sourceFile = project?.program.getSourceFile(file);
        const module = sourceFile && project?.checker.getSymbolAtLocation(sourceFile);
        if (!project || !module) {
          throw new Error(`No program holds ${file}`);
        }
        const { checker } = project;
        const moduleName = subpath === '.' ? name : `${name}${subpath.slice(1)}`;
        entry.modules[moduleName] = exportNames(checker, module);
        const renamed = componentNames(checker, module);
        if (Object.keys(renamed).length > 0) {
          (entry.renamed ??= {})[moduleName] = renamed;
        }
        const groups = subpath === '.' ? checker.getExportsOfModule(module) : [];
        for (const exported of groups) {
          const group = GROUPS.find((key) => key === exported.name);
          const type = group && checker.getTypeOfSymbol(exported);
          if (group && type) {
            entry[group] = dictionary(checker, exported);
            const buttons = checker.getPropertiesOfType(type).find((property) => property.name === 'ButtonTemplates');
            if (group === 'Templates' && buttons) {
              entry.ButtonTemplates = dictionary(checker, buttons);
            }
          }
        }
      }
      layout[name] = entry;
    }
    return layout;
  } finally {
    api.close();
  }
}

const HEADER = `// Written by \`pnpm --filter @rjsf/codemod run build-layout\`, from test/buildLayout.mts

export interface PackageLayout {
  /** A v6 \`lib/\` path, without \`lib/\`, its extension or a trailing \`/index\`, to the name its \`default\` export had */
  defaults?: Record<string, string>;
  /** Each v7 entry point to the names it exports, \`default\` left out */
  modules: Record<string, string[]>;
  /** Each v7 entry point's exports, \`default\` included, whose component is named otherwise, to that name */
  renamed?: Record<string, Record<string, string>>;
  /** A theme's \`Widgets\`, \`Templates\` and \`Templates.ButtonTemplates\` keys, to the name of each one's component */
  Widgets?: Record<string, string>;
  Templates?: Record<string, string>;
  ButtonTemplates?: Record<string, string>;
}

`;

if (import.meta.main) {
  const defaults = readV6Defaults();
  const layout = Object.fromEntries(
    Object.entries(readV7Exports()).map(([pkg, entry]) => [pkg, { defaults: defaults[pkg], ...entry }]),
  );
  const output = join(import.meta.dirname, '../src/v7/v6Layout.ts');
  writeFileSync(
    output,
    `${HEADER}export const V6_LAYOUT: Record<string, PackageLayout> = ${JSON.stringify(layout)};\n`,
  );
  execFileSync(join(ROOT, 'node_modules/.bin/oxfmt'), [output], { cwd: ROOT });
}
