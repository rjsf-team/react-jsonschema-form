import type { ASTPath, CallExpression, ImportDeclaration, ObjectExpression, Program, SwitchCase } from 'jscodeshift';

import { bindingOf, declaratorOf, isBound, isDeclarationFile, isMember, keyOf, nameOf, propertyOf } from './ast.ts';
import { rangeOf } from './edits.ts';
import type { Edits } from './edits.ts';
import { REMOVE_EMPTY, UPDATE_STRATEGY } from './formProps.ts';
import { HANDLE } from './formRefs.ts';
import { isFormElement } from './forms.ts';
import type { Transform } from './types.ts';

const EXPERIMENTAL = 'experimental-prefix-dropped';
const GET_REGISTRY = 'form-get-registry-is-build-registry';
const GENERIC_SYMBOL = 'generic-symbol-object-type-removed';
const DEFAULT_REGISTRY = 'get-default-registry-removed';
const JUNK = 'junk-option-id-removed';
const PRECOMPILED = 'precompiled-validator-code-must-be-regenerated';
const TEST_IDS = 'rich-description-test-ids-removed';
const CONST_OBJECT = 'translatable-string-is-a-const-object';
const INVALID_OBJECT_FIELD = 'translatable-string-invalid-object-field-removed';
const CAN_EXPAND = 'object-field-template-calls-schema-utils-can-expand';
const ADDITIONAL_FLAG = 'additional-property-flag-counts-only-when-truthy';
const UTILS_EXPORTS = 'utils-exports-only-what-rjsf-packages-use';
const OPTION_SCORING = 'removed-option-scoring-and-root-schema-utils';
const DEEP = 'deep-imports-removed';
const DATA_REFERENCE = 'untyped-const-shaped-as-data-is-a-data-reference';

/** `@rjsf/utils` exports v7 renamed, to the new name, the entry and, for a call, which type arguments it keeps */
const RENAMED: Record<string, [name: string, slug: string, typeArguments?: number[]]> = {
  Experimental_ArrayMinItems: ['ArrayMinItems', EXPERIMENTAL],
  Experimental_CustomMergeAllOf: ['CustomMergeAllOf', EXPERIMENTAL],
  Experimental_DefaultFormStateBehavior: ['DefaultFormStateBehavior', EXPERIMENTAL],
  constIsAjvDataReference: ['constIsDataReference', DEEP],
  hashForSchema: ['hashObject', UTILS_EXPORTS, []],
  schemaParser: ['getValidationSchemas', PRECOMPILED, [1]],
};

/** The entry and what to check at each use of a renamed export whose replacement answers some arguments differently */
const RENAMED_CHANGES: Record<string, [slug: string, note: string]> = {
  constIsAjvDataReference: [
    DATA_REFERENCE,
    'it returns `true` for a `const` shaped as `{ $data }` on a schema with no `type`, where v6 returned `false`',
  ],
};

/** A call's, an instantiation expression's or a `typeof` query's type arguments, which the parser may give under either name */
const typeArgumentsOf = (node: unknown) => {
  const { typeParameters, typeArguments } = node as { typeParameters?: unknown; typeArguments?: unknown };
  return (typeParameters ?? typeArguments) as { params: unknown[] } | undefined;
};

/**
 * `@rjsf/utils` functions whose v7 replacement is called differently. A call is edited around its arguments, not
 * rewritten from their text, so a rewrite inside an argument doesn't overlap it
 */
const CALLS: Record<string, { name: string; arity: number; rewrite: (edits: Edits, call: CallExpression) => void }> = {
  getWidget: { name: 'resolveWidget', arity: 3, rewrite: (edits, call) => edits.insertAfter(call, '.Widget') },
  withIdRefPrefix: {
    name: 'withRootIdRefPrefix',
    arity: 1,
    // `{}` isn't assignable to a type argument such as a generic `S`, so it is cast to the one the call passes
    rewrite: (edits, call) => {
      const [type] = typeArgumentsOf(call)?.params ?? [];
      edits.insertAfter(call.arguments.at(-1), type ? `, {} as ${edits.text(type)}` : ', {}');
    },
  },
};

/** `@rjsf/utils` constants v7 no longer exports, to the value they held, written with the file's quotes */
const CONSTANTS: Record<string, [value: (quoted: (value: string) => string) => string, slug: string]> = {
  DEFINITIONS_KEY: [(q) => q('definitions'), UTILS_EXPORTS],
  DEPENDENCIES_KEY: [(q) => q('dependencies'), UTILS_EXPORTS],
  DISCRIMINATOR_PATH: [(q) => `[${q('discriminator')}, ${q('propertyName')}]`, UTILS_EXPORTS],
  ENUM_KEY: [(q) => q('enum'), UTILS_EXPORTS],
  FORM_CONTEXT_NAME: [(q) => q('formContext'), UTILS_EXPORTS],
  IF_KEY: [(q) => q('if'), UTILS_EXPORTS],
  JUNK_OPTION_ID: [(q) => q('_$junk_option_schema_id$_'), JUNK],
};

const DATE_NOTE = '`useAltDateWidgetProps()` and `DateElement` build the date parts';
/** Exports v7 removed with no one-for-one replacement, by package, to the entry and what to use */
const GONE: Record<string, Record<string, [slug: string, note: string]>> = {
  '@rjsf/core': { FormState: [HANDLE, 'use `IChangeEvent`, the shape your callbacks receive'] },
  '@rjsf/utils': {
    ariaDescribedByIds: [UTILS_EXPORTS, 'use `getControlDescribedBy({ id, presentation })`, or `widgetAriaProps()`'],
    dataURItoBlob: [UTILS_EXPORTS, '`useFileWidgetProps()` gives each file’s `name`, `size` and `type`'],
    dateRangeOptions: [UTILS_EXPORTS, DATE_NOTE],
    findSchemaDefinition: [UTILS_EXPORTS, 'use `registry.schemaUtils.retrieveSchema({ $ref })`'],
    getDateElementProps: [UTILS_EXPORTS, DATE_NOTE],
    getInputProps: [
      UTILS_EXPORTS,
      'use `getBaseInputProps({ schema, type, options, registry })`, passing `false` as its second argument to keep a native number input, which a `number` field gets only where the locale writes decimals with `.`, and which then needs `step="any"` on a `number` field with no `multipleOf` rendered with no `type` to take decimals, as v6 added unless its fourth argument was `false`',
    ],
    getTemplate: [UTILS_EXPORTS, 'use `getTemplates(registry, uiOptions)`'],
    hashString: [UTILS_EXPORTS, 'copy its 6.x implementation; `hashObject()` hashes differently'],
    isValueEmpty: [UTILS_EXPORTS, 'it served RJSF’s own code'],
    mergeDefaultsWithFormData: [UTILS_EXPORTS, 'use `getDefaultFormState()`, or `mergeObjects()` for plain objects'],
    NAME_KEY: [UTILS_EXPORTS, 'it served RJSF’s own code'],
    pad: [UTILS_EXPORTS, DATE_NOTE],
    parseDateString: [UTILS_EXPORTS, DATE_NOTE],
    replaceStringParameters: [UTILS_EXPORTS, 'use `englishStringTranslator()` for a `TranslatableString`'],
    RJSF_PREFIX_KEY: [UTILS_EXPORTS, 'it served RJSF’s own code'],
    sortedJSONStringify: [UTILS_EXPORTS, 'copy its 6.x implementation'],
    toDateString: [UTILS_EXPORTS, DATE_NOTE],
    getOptionMatchingSimpleDiscriminator: [
      OPTION_SCORING,
      'call `getFirstMatchingOption()` or `getClosestMatchingOption()` with the `discriminatorField`',
    ],
    isRootSchema: [OPTION_SCORING, 'compare the field’s path with `ROOT_FIELD_PATH`'],
    relaxOptionsForScoring: [OPTION_SCORING, 'score copies of the options with `additionalProperties: true`'],
    schemaHasNestedConditional: [OPTION_SCORING, 'it has no replacement'],
    shouldRender: [UPDATE_STRATEGY, 'extend `PureComponent`, which makes the same comparison'],
    shallowEquals: [UPDATE_STRATEGY, 'use `shallowEqual` from `fast-equals`'],
    ComponentUpdateStrategy: [UPDATE_STRATEGY, 'it typed the removed `experimental_componentUpdateStrategy` prop'],
    removeOptionalEmptyObjects: [REMOVE_EMPTY, '`omitExtraData` prunes empty optional objects'],
  },
};

/** The entry a re-export of each renamed or removed name is flagged under, by the package it re-exports from */
export const REEXPORTS: Record<string, ReadonlyMap<string, string>> = {
  '@rjsf/core': new Map([
    ['getDefaultRegistry', DEFAULT_REGISTRY],
    ...Object.entries(GONE['@rjsf/core']).map(([name, [slug]]) => [name, slug] as const),
  ]),
  '@rjsf/utils': new Map([
    ...Object.entries(RENAMED).map(([name, [, slug]]) => [name, slug] as const),
    ...Object.keys(CALLS).map((name) => [name, UTILS_EXPORTS] as const),
    ...Object.entries(CONSTANTS).map(([name, [, slug]]) => [name, slug] as const),
    ...Object.entries(GONE['@rjsf/utils']).map(([name, [slug]]) => [name, slug] as const),
    ['GenericSymbolObjectType', GENERIC_SYMBOL],
    ['canExpand', CAN_EXPAND],
  ]),
};

/** What a flag on a renamed or removed name says to use instead */
const noteOf = (module: string, name: string) => {
  const utils = module === '@rjsf/utils';
  if (Object.hasOwn(GONE[module] ?? {}, name)) {
    return GONE[module][name][1];
  }
  if (utils && Object.hasOwn(RENAMED, name)) {
    return `use \`${RENAMED[name][0]}\``;
  }
  if (utils && Object.hasOwn(CALLS, name)) {
    return `call \`${CALLS[name].name}()\``;
  }
  if (utils && Object.hasOwn(CONSTANTS, name)) {
    return `use its value, \`${CONSTANTS[name][0]((value) => `'${value}'`)}\``;
  }
  return 'v7 no longer exports it under this name';
};

/** The names this transform rewrites where they are imported from their package's root, where `imports` sends them */
export const ROOT_REWRITES: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries(REEXPORTS).map(([module, names]) => [
    module,
    new Set([...names.keys()].filter((name) => !Object.hasOwn(GONE[module], name))),
  ]),
);

/** A precompile script's import of `compileSchemaValidators`; 6.x code may still import it from `lib/` or `dist/` */
const PRECOMPILER = /^@rjsf\/validator-(?:ajv8|ata)\/(?:(?:lib|dist)\/)?compileSchemaValidators(?:\.c?js)?$/;

/** `Form` props that lost their `experimental_` prefix */
const FORM_PROPS: Record<string, string> = {
  experimental_customMergeAllOf: 'customMergeAllOf',
  experimental_defaultFormStateBehavior: 'defaultFormStateBehavior',
};

/**
 * `as const` objects whose members are used as types with `typeof`, by the modules they are imported from; 6.x
 * exported `GridType` and `Operators` only from the `LayoutGridField` file
 */
const CONST_OBJECTS: [module: RegExp, names: string[]][] = [
  [/^@rjsf\/core(?:\/lib\/components\/fields\/LayoutGridField(?:\.js)?)?$/, ['GridType', 'Operators']],
  [/^@rjsf\/utils$/, ['TranslatableString']],
];

type Specifier = NonNullable<ImportDeclaration['specifiers']>[number];

function importedName(specifier: Specifier) {
  if (specifier.type === 'ImportSpecifier') {
    return nameOf(specifier.imported) ?? '';
  }
  return specifier.type === 'ImportDefaultSpecifier' ? 'default' : '*';
}

interface Imported {
  declaration: ImportDeclaration;
  specifier: Specifier;
  /** The exported name, `default` or `*` */
  imported: string;
  local: string;
}

/** The dictionaries `generateTheme()` returns, which `getDefaultRegistry()` was read for */
const DICTIONARIES = new Set(['fields', 'templates', 'widgets']);

/** A node or comment with the lines the parser gives it */
interface Lines {
  loc?: { start: { line: number }; end: { line: number } } | null;
}

/** Renames and rewrites what v7 renamed, moved or removed without changing what it does */
export const renames: Transform = {
  name: 'renames',
  guideFixtures: [
    CONST_OBJECT,
    DEFAULT_REGISTRY,
    EXPERIMENTAL,
    GENERIC_SYMBOL,
    GET_REGISTRY,
    JUNK,
    PRECOMPILED,
    TEST_IDS,
  ],
  run({ j, root, edits, report, quoted, forms, importsRjsf, file }) {
    const programPath = root.get('program') as ASTPath;
    // The file's own imports, not those inside a `declare module` block, which don't reach the file's code
    const declarations = (programPath.node as Program).body.filter((node) => j.ImportDeclaration.check(node));
    const programScope: unknown = programPath.scope;
    let typeNames: Set<string | undefined> | undefined;
    // ast-types' scope holds no interface, type alias, enum, namespace or type parameter, so those are looked for by name
    const bound = (name: string) => {
      typeNames ??= new Set([
        ...[
          ...root.find(j.TSInterfaceDeclaration).nodes(),
          ...root.find(j.TSTypeAliasDeclaration).nodes(),
          ...root.find(j.TSEnumDeclaration).nodes(),
          ...root.find(j.TSModuleDeclaration).nodes(),
        ].map(({ id }) => nameOf(id as { name?: unknown })),
        ...root
          .find(j.TSTypeParameter)
          .nodes()
          .map((parameter) => (typeof parameter.name === 'string' ? parameter.name : nameOf(parameter.name))),
      ]);
      return isBound(programPath, name) || typeNames.has(name);
    };
    /** Each import declaration's specifiers replaced or removed, and the names added to it */
    const changes = new Map<
      ImportDeclaration,
      { replaced: Map<Specifier, string>; removed: Set<Specifier>; added: string[] }
    >();
    const changeOf = (declaration: ImportDeclaration) => {
      const change = changes.get(declaration) ?? {
        replaced: new Map<Specifier, string>(),
        removed: new Set<Specifier>(),
        added: [] as string[],
      };
      changes.set(declaration, change);
      return change;
    };
    /** Whole import declarations to add, and declarations to add after the imports */
    const newImports: string[] = [];
    const declared: string[] = [];

    const importsFrom = (module: string): Imported[] =>
      declarations
        .filter((declaration) => declaration.source.value === module)
        .flatMap((declaration) =>
          (declaration.specifiers ?? []).map((specifier) => ({
            declaration,
            specifier,
            imported: importedName(specifier),
            local: nameOf(specifier.local) ?? '',
          })),
        );
    const named = (module: string, name: string) => importsFrom(module).find(({ imported }) => imported === name);

    /** Whether an identifier reads the name the file declares at its top level, rather than being a key or a member */
    const isReference = (path: ASTPath, name: string) => {
      const parent: unknown = path.parent?.node;
      const { node } = path;
      const keyed =
        (j.ObjectProperty.check(parent) ||
          j.ObjectMethod.check(parent) ||
          j.ClassProperty.check(parent) ||
          j.ClassMethod.check(parent) ||
          j.ClassAccessorProperty.check(parent) ||
          j.TSDeclareMethod.check(parent) ||
          j.TSPropertySignature.check(parent) ||
          j.TSMethodSignature.check(parent)) &&
        parent.key === node &&
        !parent.computed;
      if (
        keyed ||
        (j.TSEnumMember.check(parent) && parent.id === node) ||
        j.ImportSpecifier.check(parent) ||
        j.ImportDefaultSpecifier.check(parent) ||
        j.ImportNamespaceSpecifier.check(parent) ||
        (isMember(j, parent) && parent.property === node && !parent.computed) ||
        (j.TSQualifiedName.check(parent) && parent.right === node) ||
        (j.ExportSpecifier.check(parent) && parent.exported === node && parent.local !== node) ||
        // `export { … } from '…'` names the other module's export, not the file's binding
        (j.ExportSpecifier.check(parent) &&
          Boolean((path.parent?.parent?.node as { source?: unknown } | undefined)?.source))
      ) {
        return false;
      }
      const scope: unknown = (path.scope as { lookup: (name: string) => unknown } | null)?.lookup(name);
      return !scope || scope === programScope;
    };
    // Each identifier by name, read in one walk the first time a name's uses are asked for
    let identifiers: Map<string, ASTPath[]> | undefined;
    let jsxNames: Map<string, ASTPath[]> | undefined;
    /** The references to a name the file binds at its top level, a JSX element's name included */
    const usesOf = (name: string): ASTPath[] => {
      identifiers ??= Map.groupBy(root.find(j.Identifier).paths(), ({ node }) => node.name);
      jsxNames ??= Map.groupBy(root.find(j.JSXIdentifier).paths(), ({ node }) => node.name);
      return [
        ...(identifiers.get(name) ?? []).filter((path) => isReference(path, name)),
        ...(jsxNames.get(name) ?? []).filter(
          ({ parent }) =>
            j.JSXOpeningElement.check(parent?.node) ||
            j.JSXClosingElement.check(parent?.node) ||
            (j.JSXMemberExpression.check(parent?.node) && parent.node.object.name === name),
        ),
      ];
    };
    /** Writes a new name at a reference, keeping what a shorthand property or a re-export names */
    const renameUse = (path: ASTPath, name: string, old: string) => {
      const parent: unknown = path.parent?.node;
      if (j.ObjectProperty.check(parent) && parent.shorthand) {
        edits.replace(parent, `${old}: ${name}`);
      } else if (j.ExportSpecifier.check(parent) && nameOf(parent.exported) === old) {
        edits.replace(parent, `${name} as ${old}`);
      } else {
        edits.replace(path.node, name);
      }
    };
    /** A specifier's text for another exported name, keeping its own `type` and an alias */
    const specifierText = ({ specifier, local, imported }: Imported, name: string) => {
      const type = (specifier as { importKind?: string }).importKind === 'type' ? 'type ' : '';
      return `${type}${local === imported ? name : `${name} as ${local}`}`;
    };
    /** Imports `name` under another exported name, renaming its uses where it isn't aliased; false where that is taken */
    const rename = (entry: Imported, name: string, slug: string) => {
      const aliased = entry.local !== entry.imported;
      if (!aliased && (bound(name) || usesOf(entry.local).some((path) => isBound(path, name)))) {
        report({
          slug,
          status: 'flagged',
          node: entry.specifier,
          note: `\`${name}\` already names something else in this file`,
        });
        return false;
      }
      changeOf(entry.declaration).replaced.set(entry.specifier, specifierText(entry, name));
      if (!aliased) {
        for (const path of usesOf(entry.local)) {
          renameUse(path, name, entry.local);
        }
      }
      return true;
    };
    /** Whether a scope inside the file declares `name` where `path` is, so a top-level import of it can't be read there */
    const shadowed = (path: ASTPath, name: string) => {
      const scope: unknown = (path.scope as { lookup: (name: string) => unknown } | null)?.lookup(name);
      return Boolean(scope) && scope !== programScope;
    };
    /** The local name of a module's export, importing it where the file doesn't; undefined where its name is taken */
    const localOf = (module: string, name: string, into?: ImportDeclaration): string | undefined => {
      const existing = named(module, name);
      if (existing) {
        return existing.local;
      }
      if (bound(name)) {
        return undefined;
      }
      // A namespace import can't take a named one beside it
      const takesNamed = (entry: ImportDeclaration) =>
        entry.source.value === module &&
        entry.importKind !== 'type' &&
        !(entry.specifiers ?? []).some((specifier) => specifier.type === 'ImportNamespaceSpecifier');
      const declaration = into && takesNamed(into) ? into : declarations.find(takesNamed);
      if (declaration) {
        changeOf(declaration).added.push(name);
      } else {
        newImports.push(`import { ${name} } from ${quoted(module)};`);
      }
      return name;
    };

    for (const entry of importsFrom('@rjsf/utils').filter(({ specifier }) => specifier.type === 'ImportSpecifier')) {
      const { specifier, imported, local, declaration } = entry;
      if (RENAMED[imported]) {
        const [name, slug, typeArguments] = RENAMED[imported];
        if (rename(entry, name, slug)) {
          for (const { node, parent } of typeArguments ? usesOf(local) : []) {
            const use: unknown = parent?.node;
            const instantiated =
              (j.CallExpression.check(use) && use.callee === node) ||
              (j.TSInstantiationExpression.check(use) && use.expression === node) ||
              (j.TSTypeQuery.check(use) && use.exprName === node);
            const args = instantiated ? typeArgumentsOf(use) : undefined;
            // Only the dropped ones are removed, so an edit inside a kept one, such as a `typeof`, stays
            const dropped = new Set(args?.params.filter((_, index) => !typeArguments?.includes(index)));
            if (args && dropped.size === args.params.length) {
              edits.replace(args, '');
            } else if (args) {
              edits.removeItems(args.params, dropped);
              // `removeItems` keeps the last kept one's comma and comment before a run it removes; a type argument
              // list can't end in a comma, so that comma goes
              const lastKept = args.params.findLastIndex((param) => !dropped.has(param));
              const next = args.params.at(lastKept + 1);
              if (next) {
                const [, end] = rangeOf(args.params[lastKept]);
                const between = edits.text({ start: end, end: rangeOf(next)[0] });
                const comma = /^(?:\s|\/\*[\s\S]*?\*\/)*,/.exec(between)?.[0].length ?? 0;
                if (comma > 0) {
                  edits.replace({ start: end + comma - 1, end: end + comma }, '');
                }
              }
            }
          }
          report({ slug, status: 'fixed', node: specifier });
          const change = RENAMED_CHANGES[imported];
          for (const { node } of change ? usesOf(local) : []) {
            report({ slug: change[0], status: 'possible', node, note: change[1] });
          }
        }
      } else if (CALLS[imported]) {
        const { name, arity, rewrite } = CALLS[imported];
        const uses = usesOf(local);
        const calls: CallExpression[] = [];
        for (const { node, parent } of uses) {
          const caller: unknown = parent?.node;
          if (
            j.CallExpression.check(caller) &&
            caller.callee === node &&
            caller.arguments.length > 0 &&
            caller.arguments.length <= arity
          ) {
            calls.push(caller);
          }
        }
        if (
          calls.length < uses.length ||
          (local === imported && (bound(name) || uses.some((path) => isBound(path, name))))
        ) {
          report({ slug: UTILS_EXPORTS, status: 'flagged', node: specifier, note: `call \`${name}()\`` });
        } else {
          for (const node of calls) {
            if (local === imported) {
              edits.replace(node.callee, name);
            }
            rewrite(edits, node);
          }
          changeOf(declaration).replaced.set(specifier, specifierText(entry, name));
          report({ slug: UTILS_EXPORTS, status: 'fixed', node: specifier });
        }
      } else if (CONSTANTS[imported]) {
        const [value, slug] = CONSTANTS[imported];
        changeOf(declaration).removed.add(specifier);
        const text = value(quoted);
        // A declaration file can't initialize a `const` with an array, so it declares the type v6 gave it
        declared.push(
          isDeclarationFile(file)
            ? `declare const ${local}: ${text.startsWith('[') ? 'string[]' : text};`
            : `const ${local} = ${text};`,
        );
        report({ slug, status: 'fixed', node: specifier });
      } else if (
        imported === 'GenericSymbolObjectType' &&
        !named('@rjsf/utils', 'GenericObjectType') &&
        bound('GenericObjectType')
      ) {
        const note = '`GenericObjectType` already names something else in this file';
        report({ slug: GENERIC_SYMBOL, status: 'flagged', node: specifier, note });
      } else if (imported === 'GenericSymbolObjectType') {
        const generic = named('@rjsf/utils', 'GenericObjectType')?.local;
        if (generic) {
          changeOf(declaration).removed.add(specifier);
        } else {
          const text = declaration.importKind === 'type' ? 'GenericObjectType' : 'type GenericObjectType';
          changeOf(declaration).replaced.set(specifier, text);
        }
        declared.push(`type ${local} = ${generic ?? 'GenericObjectType'} & Record<symbol, boolean | string>;`);
        report({ slug: GENERIC_SYMBOL, status: 'fixed', node: specifier });
      }
    }
    // Flagging edits nothing, so an import in a `declare module` block is flagged too. The rewrites above read only the
    // top-level imports, so in a block every name this transform handles is flagged, as a re-export is
    root.find(j.ImportDeclaration).forEach(({ node }) => {
      const module = String(node.source.value);
      const nested = !declarations.includes(node);
      for (const specifier of Object.hasOwn(REEXPORTS, module) ? (node.specifiers ?? []) : []) {
        const imported = importedName(specifier);
        const slug = REEXPORTS[module].get(imported);
        if (specifier.type === 'ImportSpecifier' && slug && (nested || Object.hasOwn(GONE[module], imported))) {
          const note = noteOf(module, imported);
          report({ slug, status: 'flagged', node: specifier, note });
        }
      }
    });

    // A re-export is flagged, not rewritten, since that would change the name the file exports
    root.find(j.ExportNamedDeclaration).forEach(({ node }) => {
      for (const specifier of node.specifiers ?? []) {
        const name = ('local' in specifier && nameOf(specifier.local)) || '';
        const module = String(node.source?.value);
        const slug = Object.hasOwn(REEXPORTS, module) ? REEXPORTS[module].get(name) : undefined;
        if (slug) {
          const note = noteOf(module, name);
          report({ slug, status: 'flagged', node: specifier, note });
        }
      }
    });
    /** Whether a statement in a block declares `name`, exported or not, as a namespace where `namespace` is set */
    const declares = (statement: unknown, name: string, namespace: boolean) => {
      const declaration = j.ExportNamedDeclaration.check(statement) ? statement.declaration : statement;
      if (j.ImportDeclaration.check(declaration)) {
        return (declaration.specifiers ?? []).some((specifier) => nameOf(specifier.local) === name);
      }
      // Only a namespace, an enum or an `import x =` names a namespace, so `utils.X` reads past a variable, function or class
      if (
        namespace &&
        !j.TSModuleDeclaration.check(declaration) &&
        !j.TSEnumDeclaration.check(declaration) &&
        !j.TSImportEqualsDeclaration.check(declaration)
      ) {
        return false;
      }
      if (j.VariableDeclaration.check(declaration)) {
        return declaration.declarations.some(
          (declarator) => nameOf((declarator as { id?: { name?: unknown } }).id) === name,
        );
      }
      // An interface or type alias names no value or namespace, so `typeof utils.x` and `utils.X` read past it
      if (j.TSInterfaceDeclaration.check(declaration) || j.TSTypeAliasDeclaration.check(declaration)) {
        return false;
      }
      // A function, class, enum, namespace or `import x =` declaration
      return nameOf((declaration as { id?: { name?: unknown } } | null)?.id) === name;
    };
    /**
     * The node that binds `name` where `path` is, or undefined for the file's top level: a `declare module` or namespace
     * block that declares it, or, for a value, a function or signature with a parameter of that name
     */
    const binderOf = (path: ASTPath, name: string, namespace = false) => {
      for (let at = path.parent as ASTPath | null; at; at = at.parent as ASTPath | null) {
        const node = at.node as { params?: { name?: unknown }[]; parameters?: { name?: unknown }[] };
        if (
          (j.TSModuleBlock.check(node) && node.body.some((statement) => declares(statement, name, namespace))) ||
          (!namespace && [...(node.params ?? []), ...(node.parameters ?? [])].some((param) => nameOf(param) === name))
        ) {
          return node;
        }
      }
      return undefined;
    };
    /** Whether a use reads its name as a namespace, as the type `utils.X` does, rather than as a value, as `typeof utils.x` does */
    const readsNamespace = (use: ASTPath) => {
      let qualified = use;
      while (j.TSQualifiedName.check(qualified.parent?.node)) {
        qualified = qualified.parent as ASTPath;
      }
      return qualified !== use && !j.TSTypeQuery.check(qualified.parent?.node);
    };
    // A member read through a namespace import is flagged, as a re-export is, one in a `declare module` block included
    for (const [module, names] of Object.entries(REEXPORTS)) {
      const namespaces = root.find(j.ImportDeclaration, { source: { value: module } }).find(j.ImportNamespaceSpecifier);
      for (const namespace of namespaces.paths()) {
        const local = nameOf(namespace.node.local) ?? '';
        const binder = binderOf(namespace, local);
        for (const { node, parent } of usesOf(local).filter(
          (use) => binderOf(use, local, readsNamespace(use)) === binder,
        )) {
          const qualified: unknown = parent?.node;
          const name =
            (j.TSQualifiedName.check(qualified) && qualified.left === node
              ? nameOf(qualified.right as { name?: unknown })
              : propertyOf(j, qualified)) ?? '';
          const slug = names.get(name);
          if (slug) {
            const note = noteOf(module, name);
            report({ slug, status: 'flagged', node: parent?.node, note });
          }
        }
      }
    }

    // `canExpand()` takes the form's own settings through `registry.schemaUtils`
    const canExpand = named('@rjsf/utils', 'canExpand');
    /** The identifier that declares `registry` where `path` is; none for a block's `registry` outside that block */
    const registryAt = (path: ASTPath) => bindingOf(j, path, 'registry');
    /** Whether `registry` where `path` is is destructured from a parameter or props, as a template's `({ registry })` is */
    const propRegistry = (path: ASTPath) => {
      const property = registryAt(path)?.parent;
      const holder: unknown = property?.parent?.parent?.node;
      return (
        j.ObjectProperty.check(property?.node) &&
        keyOf(j, property.node) === 'registry' &&
        j.ObjectPattern.check(property.parent?.node) &&
        (j.Function.check(holder) || j.VariableDeclarator.check(holder))
      );
    };
    if (canExpand) {
      const uses = usesOf(canExpand.local);
      const rewritten = uses.filter(({ node, parent }) => {
        const call: unknown = parent?.node;
        const isCall = j.CallExpression.check(call) && call.callee === node;
        const binding = registryAt(parent as ASTPath);
        const registryDeclaration = binding && (declaratorOf(j, binding)?.node ?? binding.node);
        // A `registry` declared after the call, or by the declaration the call is in, would be read before it is set.
        // shortcut: a hoisted function that calls it before `registry` is set isn't caught; track call order if one is reported
        const fixable =
          isCall && registryDeclaration !== undefined && rangeOf(registryDeclaration)[1] <= rangeOf(node)[0];
        if (fixable) {
          // The method isn't generic, so `canExpand<T, S, F>()`'s type arguments go
          const typeArgs = typeArgumentsOf(call);
          if (typeArgs) {
            edits.replace(typeArgs, '');
          }
          edits.replace(node, 'registry.schemaUtils.canExpand');
        }
        if (fixable && propRegistry(parent as ASTPath)) {
          report({ slug: CAN_EXPAND, status: 'fixed', node });
        } else if (fixable) {
          report({
            slug: CAN_EXPAND,
            status: 'possible',
            node,
            note: 'check that `registry` here is the `registry` prop',
          });
        } else {
          const note =
            isCall && registryDeclaration
              ? 'call `registry.schemaUtils.canExpand()` after `registry` is declared'
              : 'call `registry.schemaUtils.canExpand()` where the `registry` prop is in scope';
          report({ slug: CAN_EXPAND, status: 'flagged', node, note });
        }
        return fixable;
      });
      if (rewritten.length === uses.length) {
        changeOf(canExpand.declaration).removed.add(canExpand.specifier);
      }
    }

    // `ADDITIONAL_PROPERTY_FLAG in schema` is read by its value, as the templates RJSF ships do
    const additional = named('@rjsf/utils', 'ADDITIONAL_PROPERTY_FLAG');
    let marker: string | undefined;
    const markerName = named('@rjsf/utils', 'hasSchemaMarker')?.local ?? 'hasSchemaMarker';
    for (const path of additional ? usesOf(additional.local) : []) {
      const parent: unknown = path.parent?.node;
      if (j.BinaryExpression.check(parent) && parent.operator === 'in' && parent.left === path.node && additional) {
        const free = !shadowed(path, markerName);
        if (free) {
          marker ??= localOf('@rjsf/utils', 'hasSchemaMarker', additional.declaration);
        }
        const fixed = free && marker !== undefined;
        if (fixed) {
          // Edited around the operand, so a rewrite inside it doesn't overlap
          edits.replace({ start: rangeOf(parent)[0], end: rangeOf(parent.right)[0] }, `${marker}(`);
          edits.replaceAfter(parent.right, parent, `, ${additional.local})`);
        }
        report({
          slug: ADDITIONAL_FLAG,
          status: fixed ? 'fixed' : 'flagged',
          node: parent,
          note: 'a schema whose flag is `false` or `undefined` no longer gets a key input and remove button',
        });
      } else if (j.ObjectProperty.check(parent) && parent.computed && parent.key === path.node) {
        const { value } = parent;
        if (
          (j.BooleanLiteral.check(value) && !value.value) ||
          (j.Identifier.check(value) && value.name === 'undefined')
        ) {
          const note = 'set the flag only on an additional property, where it is `true`; otherwise leave it out';
          report({ slug: ADDITIONAL_FLAG, status: 'flagged', node: parent, note });
        }
      }
    }

    const invalidObjectFieldNote = 'remove what handles it: an incomplete `ui:order` no longer renders an error';
    // A member of an `as const` object, used as a type, is named with `typeof`
    for (const [pattern, names] of CONST_OBJECTS) {
      const modules = new Set(
        declarations.map(({ source }) => String(source.value)).filter((value) => pattern.test(value)),
      );
      const locals = [...modules].flatMap((module) => names.flatMap((name) => named(module, name)?.local ?? []));
      for (const local of locals) {
        root
          .find(j.TSTypeReference)
          .filter(
            ({ node }) =>
              j.TSQualifiedName.check(node.typeName) &&
              j.Identifier.check(node.typeName.left) &&
              node.typeName.left.name === local,
          )
          .forEach(({ node }) => {
            if (
              j.TSQualifiedName.check(node.typeName) &&
              j.Identifier.check(node.typeName.right) &&
              node.typeName.right.name === 'InvalidObjectField'
            ) {
              report({ slug: INVALID_OBJECT_FIELD, status: 'flagged', node, note: invalidObjectFieldNote });
              return;
            }
            edits.replace(node, `typeof ${edits.text(node)}`);
            report({ slug: CONST_OBJECT, status: 'fixed', node });
          });
      }
    }

    // `TranslatableString.InvalidObjectField` is gone with the error it named
    const translatable = named('@rjsf/utils', 'TranslatableString')?.local;
    const tableEntries = new Map<ObjectExpression, Set<unknown>>();
    for (const path of translatable ? usesOf(translatable) : []) {
      const member = path.parent as ASTPath | undefined;
      const at: unknown = member?.parent?.node;
      const read: unknown = member?.node;
      // `TranslatableString['InvalidObjectField']` and `typeof TranslatableString.InvalidObjectField` name it too; a
      // type reference to it is flagged with the `typeof` rewrites
      const property =
        propertyOf(j, read) ??
        (isMember(j, read) && j.StringLiteral.check(read.property) ? read.property.value : undefined) ??
        (j.TSQualifiedName.check(read) && j.TSTypeQuery.check(at)
          ? nameOf(read.right as { name?: unknown })
          : undefined);
      if (property === 'InvalidObjectField' && member) {
        const owner = member.parent?.parent?.node as unknown;
        if (j.SwitchCase.check(at) && at.test === member.node && j.SwitchStatement.check(owner)) {
          removeCase(owner.cases, at);
          report({ slug: INVALID_OBJECT_FIELD, status: 'fixed', node: at });
        } else if (
          j.ObjectProperty.check(at) &&
          at.computed &&
          at.key === member.node &&
          j.ObjectExpression.check(owner)
        ) {
          tableEntries.set(owner, (tableEntries.get(owner) ?? new Set()).add(at));
          report({ slug: INVALID_OBJECT_FIELD, status: 'fixed', node: at });
        } else {
          report({ slug: INVALID_OBJECT_FIELD, status: 'flagged', node: member.node, note: invalidObjectFieldNote });
        }
      }
    }
    for (const [object, dropped] of tableEntries) {
      edits.removeItems(object.properties, dropped);
    }

    /** Removes a case for a string that's gone, or only its label where the case before may fall into its statements */
    function removeCase(cases: SwitchCase[], removed: SwitchCase) {
      const index = cases.indexOf(removed);
      const previous = cases[index - 1];
      const last: unknown = previous?.consequent.at(-1);
      const exits =
        j.ReturnStatement.check(last) ||
        j.BreakStatement.check(last) ||
        j.ContinueStatement.check(last) ||
        j.ThrowStatement.check(last);
      if (removed.consequent.length === 0 || !previous || exits) {
        edits.remove(removed);
        return;
      }
      const [caseStart] = rangeOf(removed);
      const [, testEnd] = rangeOf(removed.test);
      const colon = edits.text(removed).indexOf(':', testEnd - caseStart);
      const [, previousEnd] = rangeOf(previous);
      // From the case before to this label's colon, so its statements stay where they are; a statement left without its
      // `;` would run into the next one, as `a\n[b] = c` reads `a[b] = c`
      const open =
        (j.ExpressionStatement.check(last) || j.VariableDeclaration.check(last)) && !edits.text(last).endsWith(';');
      edits.replace({ start: previousEnd, end: caseStart + colon + 1 }, open ? ';' : '');
    }

    // `Form` props that lost their `experimental_` prefix
    if (forms.size > 0 || importsRjsf) {
      root.find(j.JSXOpeningElement).forEach(({ node }) => {
        const isForm = isFormElement(node, forms);
        // `--form` names put every file in scope, so a match by shape alone still needs the file's own @rjsf import
        if (!isForm && !importsRjsf) {
          return;
        }
        const props = (node.attributes ?? []).flatMap((attribute) =>
          attribute.type === 'JSXAttribute' && j.JSXIdentifier.check(attribute.name)
            ? [{ attribute, name: attribute.name.name }]
            : [],
        );
        for (const { attribute, name } of props) {
          const renamed = FORM_PROPS[name];
          if (renamed && !isForm) {
            const note = `\`${name}\` on a component not traced to Form; pass --form if it is one, or rename it \`${renamed}\``;
            report({ slug: EXPERIMENTAL, status: 'flagged', node: attribute, note, warns: true });
          } else if (renamed && props.some((prop) => prop.name === renamed)) {
            const note = `\`${renamed}\` is passed too; keep one`;
            report({ slug: EXPERIMENTAL, status: 'flagged', node: attribute, note, warns: true });
          } else if (renamed) {
            edits.replace(attribute.name, renamed);
            report({ slug: EXPERIMENTAL, status: 'fixed', node: attribute });
          }
        }
      });
    }

    // `Form.getRegistry()` is the `buildRegistry` export
    const form = importsFrom('@rjsf/core').find(({ imported }) => imported === 'default');
    if (form) {
      const uses = usesOf(form.local);
      const statics = uses.filter(({ parent }) => propertyOf(j, parent?.node) === 'getRegistry');
      const calls = statics.filter(({ parent }) => {
        const call: unknown = parent?.parent?.node;
        return j.CallExpression.check(call) && call.callee === parent?.node;
      });
      const buildName = named('@rjsf/core', 'buildRegistry')?.local ?? 'buildRegistry';
      const callable = calls.filter((path) => !shadowed(path, buildName));
      const build = callable.length > 0 ? localOf('@rjsf/core', 'buildRegistry', form.declaration) : undefined;
      for (const path of statics) {
        const { parent } = path;
        const fixed = build !== undefined && callable.includes(path);
        if (fixed) {
          edits.replace(parent?.node, build);
        }
        const note = fixed ? undefined : 'call `buildRegistry()` from `@rjsf/core`, which takes the same arguments';
        report({ slug: GET_REGISTRY, status: fixed ? 'fixed' : 'flagged', node: parent?.node, note });
      }
      if (build !== undefined && callable.length === uses.length) {
        changeOf(form.declaration).removed.add(form.specifier);
      }
    }

    // `getDefaultRegistry()`'s dictionaries come from `generateTheme()`
    const defaultRegistry = named('@rjsf/core', 'getDefaultRegistry');
    if (defaultRegistry) {
      const uses = usesOf(defaultRegistry.local);
      const readable = uses.filter(({ node, parent }) => {
        const call: unknown = parent?.node;
        if (!j.CallExpression.check(call) || call.callee !== node || call.arguments.length > 0) {
          return false;
        }
        const use: unknown = parent?.parent?.node;
        const member = propertyOf(j, use);
        const pattern = j.VariableDeclarator.check(use) && use.init === call ? use.id : undefined;
        return (
          (member !== undefined && DICTIONARIES.has(member)) ||
          (j.ObjectPattern.check(pattern) &&
            pattern.properties.every(
              (property) => j.ObjectProperty.check(property) && DICTIONARIES.has(keyOf(j, property) ?? ''),
            ))
        );
      });
      if (readable.length === uses.length && rename(defaultRegistry, 'generateTheme', DEFAULT_REGISTRY)) {
        report({ slug: DEFAULT_REGISTRY, status: 'fixed', node: defaultRegistry.specifier });
      } else {
        for (const { node } of uses.filter((use) => !readable.includes(use))) {
          const note = 'read `fields`, `widgets` or `templates` from `generateTheme()`';
          report({ slug: DEFAULT_REGISTRY, status: 'flagged', node, note });
        }
      }
    }

    // `RichDescription.TEST_IDS` and `RichHelp.TEST_IDS` are on the `MarkdownTemplate`
    const testIdsNote = 'read `MarkdownTemplate.TEST_IDS` from `@rjsf/core/markdown`';
    let markdown: string | undefined;
    const markdownName =
      importsFrom('@rjsf/core/markdown').find(({ imported }) => imported === 'default')?.local ?? 'MarkdownTemplate';
    for (const name of ['RichDescription', 'RichHelp']) {
      const component = named('@rjsf/core', name);
      const uses = component ? usesOf(component.local) : [];
      const testIds = uses.filter(({ parent }) => propertyOf(j, parent?.node) === 'TEST_IDS');
      let fixedCount = 0;
      for (const path of testIds) {
        const { node, parent } = path;
        const fixable = propertyOf(j, parent?.parent?.node) === 'markdown' && !shadowed(path, markdownName);
        if (fixable) {
          markdown ??= markdownTemplate();
        }
        const fixed = fixable && markdown !== undefined;
        if (fixable && markdown !== undefined) {
          edits.replace(node, markdown);
          fixedCount += 1;
        }
        const note = fixed ? undefined : testIdsNote;
        report({ slug: TEST_IDS, status: fixed ? 'fixed' : 'flagged', node: parent?.node, note });
      }
      for (const { node, parent } of uses) {
        const declarator: unknown = parent?.node;
        if (
          j.VariableDeclarator.check(declarator) &&
          declarator.init === node &&
          j.ObjectPattern.check(declarator.id) &&
          declarator.id.properties.some((property) => keyOf(j, property) === 'TEST_IDS')
        ) {
          report({ slug: TEST_IDS, status: 'flagged', node: declarator, note: testIdsNote });
        }
      }
      if (component && fixedCount > 0 && fixedCount === uses.length) {
        changeOf(component.declaration).removed.add(component.specifier);
      }
    }

    /** The local name of `@rjsf/core/markdown`'s default export, importing it where the file doesn't */
    function markdownTemplate(): string | undefined {
      const existing = importsFrom('@rjsf/core/markdown').find(({ imported }) => imported === 'default');
      if (existing) {
        return existing.local;
      }
      if (bound('MarkdownTemplate')) {
        return undefined;
      }
      newImports.push(`import MarkdownTemplate from ${quoted('@rjsf/core/markdown')};`);
      return 'MarkdownTemplate';
    }

    // Code a precompiled validator was generated with is regenerated, not rewritten
    const precompiledNote = 'regenerate the validator code with v7: code from an earlier version throws';
    const precompilers = new Set(
      declarations.map((declaration) => String(declaration.source.value)).filter((module) => PRECOMPILER.test(module)),
    );
    for (const module of precompilers) {
      for (const { local } of importsFrom(module)) {
        for (const { node, parent } of usesOf(local)) {
          if (j.CallExpression.check(parent?.node) && parent.node.callee === node) {
            report({ slug: PRECOMPILED, status: 'possible', node: parent.node, note: precompiledNote });
          }
        }
      }
    }
    // A CommonJS precompile script, as 6.x's docs wrote it, is reported where it requires the module
    root.find(j.CallExpression, { callee: { type: 'Identifier', name: 'require' } }).forEach(({ node }) => {
      const [module] = node.arguments;
      if (j.StringLiteral.check(module) && PRECOMPILER.test(module.value)) {
        report({ slug: PRECOMPILED, status: 'possible', node, note: precompiledNote });
      }
    });

    applyImportChanges();

    /** Writes each import declaration's changes, then the imports and declarations to add */
    function applyImportChanges() {
      const emptied: ImportDeclaration[] = [];
      const changed = declarations.flatMap((declaration) => {
        const change = changes.get(declaration);
        return change ? [{ declaration, ...change }] : [];
      });
      for (const { declaration, replaced, removed, added } of changed) {
        const specifiers = declaration.specifiers ?? [];
        const kept = specifiers.filter((specifier) => !removed.has(specifier));
        const keptNamed = kept.filter((specifier) => specifier.type === 'ImportSpecifier');
        const defaultRemoved = specifiers.some(
          (specifier) => specifier.type === 'ImportDefaultSpecifier' && removed.has(specifier),
        );
        if (kept.length === 0 && added.length === 0) {
          emptied.push(declaration);
        } else if (keptNamed.length === 0 || defaultRemoved) {
          // A default import going, or every named one, is written out again from the specifiers left
          const first = kept.find((specifier) => specifier.type !== 'ImportSpecifier');
          const names = [...keptNamed.map((specifier) => replaced.get(specifier) ?? edits.text(specifier)), ...added];
          const parts = [first && edits.text(first), names.length > 0 ? `{ ${names.join(', ')} }` : undefined];
          const keyword = declaration.importKind === 'type' ? 'import type' : 'import';
          edits.replace(
            declaration,
            `${keyword} ${parts.filter(Boolean).join(', ')} from ${edits.text(declaration.source)};`,
          );
        } else {
          for (const [specifier, text] of replaced) {
            if (!removed.has(specifier)) {
              edits.replace(specifier, text);
            }
          }
          if (removed.size > 0) {
            edits.removeItems(
              specifiers.filter((specifier) => specifier.type === 'ImportSpecifier'),
              removed,
            );
          }
          if (added.length > 0) {
            edits.insertAfter(keptNamed.at(-1), `, ${added.join(', ')}`);
          }
        }
      }
      const { body } = programPath.node as { body: unknown[] };
      // A file left with no import or export is a script, where its constants are globals that clash with another
      // file's, `declare module` replaces the module it augmented and `declare global` doesn't compile
      if (
        emptied.length > 0 &&
        emptied.length === declarations.length &&
        newImports.length === 0 &&
        !body.some(
          (node) =>
            j.ExportNamedDeclaration.check(node) ||
            j.ExportDefaultDeclaration.check(node) ||
            j.ExportAllDeclaration.check(node) ||
            j.TSExportAssignment.check(node),
        )
      ) {
        // In a declaration file `export {}` would stop its other declarations being exported; an `export` modifier or an
        // import doesn't
        if (isDeclarationFile(file) && declared.length > 0) {
          declared[0] = `export ${declared[0]}`;
        } else if (isDeclarationFile(file)) {
          declared.push(`import {} from ${quoted(String(emptied[0].source.value))};`);
        } else {
          declared.push('export {};');
        }
      }
      const [host, ...rest] = emptied;
      const last = declarations.at(-1);
      // Imports are hoisted, so code between two of them could read a constant; the declarations go before that code
      const codeIndex = body.findIndex((node) => !j.ImportDeclaration.check(node));
      const code = body[codeIndex];
      const interleaved = code !== undefined && last !== undefined && rangeOf(code)[0] < rangeOf(last)[0];
      // A removed last import is where its constants go, as the guide writes them; text inserted after a removed import
      // would go with the comment its removal takes
      // A comment on the last import's line, such as an `eslint-disable-line`, stays on that line
      const lastLine = (last as Lines | undefined)?.loc?.end.line;
      const comments = (last as { trailingComments?: Lines[] | null } | undefined)?.trailingComments ?? [];
      const afterLast = [last, ...comments.filter(({ loc }) => loc?.start.line === lastLine)].at(-1);
      const declaredAt =
        last !== undefined && !interleaved && emptied.includes(last) && !(last === host && newImports.length > 0)
          ? last
          : undefined;
      for (const declaration of rest.filter((emptiedDeclaration) => emptiedDeclaration !== declaredAt)) {
        edits.remove(declaration);
      }
      if (host && host !== declaredAt) {
        if (newImports.length > 0) {
          edits.replace(host, newImports.join('\n'));
        } else {
          edits.remove(host);
        }
      } else if (!host && newImports.length > 0 && last) {
        edits.insertAfter(afterLast, `\n${newImports.join('\n')}`);
      }
      if (declaredAt && declared.length > 0) {
        edits.replace(declaredAt, declared.join('\n'));
      } else if (declaredAt) {
        edits.remove(declaredAt);
      } else if (declared.length > 0 && interleaved) {
        // Before the comments above the code, which are about it; one on the import's line before it stays with that
        // import, and above code that starts the file they are its header, such as a docblock pragma, which stays first
        const previous = body[codeIndex - 1] as Lines | undefined;
        const importLine = previous?.loc?.end.line ?? 0;
        const comment = previous
          ? ((code as { leadingComments?: Lines[] | null }).leadingComments ?? []).find(
              ({ loc }) => (loc?.start.line ?? 0) > importLine,
            )
          : undefined;
        edits.insertBefore(comment ?? code, `${declared.join('\n')}\n\n`);
      } else if (declared.length > 0 && last) {
        edits.insertAfter(afterLast, `\n\n${declared.join('\n')}`);
      }
    }
  },
};
