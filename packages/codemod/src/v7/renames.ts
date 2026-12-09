import type { ASTPath, CallExpression, ImportDeclaration, ObjectExpression, SwitchCase } from 'jscodeshift';

import { isBound, isMember, nameOf, propertyOf } from './ast.ts';
import { rangeOf } from './edits.ts';
import type { Edits } from './edits.ts';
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

/** `@rjsf/utils` exports v7 renamed, to the new name and the entry */
const RENAMED: Record<string, [name: string, slug: string]> = {
  Experimental_ArrayMinItems: ['ArrayMinItems', EXPERIMENTAL],
  Experimental_CustomMergeAllOf: ['CustomMergeAllOf', EXPERIMENTAL],
  Experimental_DefaultFormStateBehavior: ['DefaultFormStateBehavior', EXPERIMENTAL],
  hashForSchema: ['hashObject', UTILS_EXPORTS],
  schemaParser: ['getValidationSchemas', PRECOMPILED],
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
    rewrite: (edits, call) => edits.insertAfter(call.arguments.at(-1), ', {}'),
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
/** `@rjsf/utils` exports v7 removed with no one-for-one replacement, to the entry and what to use */
const GONE: Record<string, [slug: string, note: string]> = {
  ariaDescribedByIds: [UTILS_EXPORTS, 'use `getControlDescribedBy({ id, presentation })`, or `widgetAriaProps()`'],
  dataURItoBlob: [UTILS_EXPORTS, '`useFileWidgetProps()` gives each file’s `name`, `size` and `type`'],
  dateRangeOptions: [UTILS_EXPORTS, DATE_NOTE],
  findSchemaDefinition: [UTILS_EXPORTS, 'use `registry.schemaUtils.retrieveSchema({ $ref })`'],
  getDateElementProps: [UTILS_EXPORTS, DATE_NOTE],
  getInputProps: [UTILS_EXPORTS, 'use `getBaseInputProps()`'],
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
};

/** `Form` props that lost their `experimental_` prefix */
const FORM_PROPS: Record<string, string> = {
  experimental_customMergeAllOf: 'customMergeAllOf',
  experimental_defaultFormStateBehavior: 'defaultFormStateBehavior',
};

/** `as const` objects whose members are used as types with `typeof`, by the package that exports them */
const CONST_OBJECTS: Record<string, string[]> = {
  '@rjsf/core': ['GridType', 'Operators'],
  '@rjsf/utils': ['TranslatableString'],
};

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
  run({ j, root, edits, report, quoted, forms }) {
    const declarations = root.find(j.ImportDeclaration).nodes();
    const programPath = root.find(j.Program).paths()[0] as ASTPath | undefined;
    const programScope: unknown = programPath?.scope;
    // ast-types' scope holds no interface or type alias, so those are looked for by name
    const bound = (name: string) =>
      Boolean(programPath && isBound(programPath, name)) ||
      root.find(j.TSInterfaceDeclaration, { id: { name } }).size() > 0 ||
      root.find(j.TSTypeAliasDeclaration, { id: { name } }).size() > 0;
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
        (j.ExportSpecifier.check(parent) && parent.exported === node && parent.local !== node)
      ) {
        return false;
      }
      const scope: unknown = (path.scope as { lookup: (name: string) => unknown } | null)?.lookup(name);
      return !scope || scope === programScope;
    };
    /** The references to a name the file binds at its top level, a JSX element's name included */
    const usesOf = (name: string): ASTPath[] => [
      ...root
        .find(j.Identifier, { name })
        .filter((path) => isReference(path, name))
        .paths(),
      ...root
        .find(j.JSXIdentifier, { name })
        .filter(
          ({ parent }) =>
            j.JSXOpeningElement.check(parent?.node) ||
            j.JSXClosingElement.check(parent?.node) ||
            (j.JSXMemberExpression.check(parent?.node) && parent.node.object.name === name),
        )
        .paths(),
    ];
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
      if (!aliased && bound(name)) {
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
        if (!changeOf(declaration).added.includes(name)) {
          changeOf(declaration).added.push(name);
        }
      } else {
        newImports.push(`import { ${name} } from ${quoted(module)};`);
      }
      return name;
    };

    for (const entry of importsFrom('@rjsf/utils').filter(({ specifier }) => specifier.type === 'ImportSpecifier')) {
      const { specifier, imported, local, declaration } = entry;
      if (RENAMED[imported]) {
        const [name, slug] = RENAMED[imported];
        if (rename(entry, name, slug)) {
          report({ slug, status: 'fixed', node: specifier });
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
        if (calls.length < uses.length || (local === imported && bound(name))) {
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
        declared.push(`const ${local} = ${value(quoted)};`);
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
      } else if (GONE[imported]) {
        const [slug, note] = GONE[imported];
        report({ slug, status: 'flagged', node: specifier, note });
      }
    }

    // `canExpand()` takes the form's own settings through `registry.schemaUtils`
    const canExpand = named('@rjsf/utils', 'canExpand');
    if (canExpand) {
      const uses = usesOf(canExpand.local);
      const rewritten = uses.filter(({ node, parent }) => {
        const call: unknown = parent?.node;
        const fixable = j.CallExpression.check(call) && call.callee === node && isBound(parent as ASTPath, 'registry');
        if (fixable) {
          // The method isn't generic, so `canExpand<T, S, F>()`'s type arguments go
          const { typeParameters, typeArguments } = call as { typeParameters?: unknown; typeArguments?: unknown };
          const typeArgs = typeParameters ?? typeArguments;
          if (typeArgs) {
            edits.replace(typeArgs, '');
          }
          edits.replace(node, 'registry.schemaUtils.canExpand');
        }
        report({
          slug: CAN_EXPAND,
          status: fixable ? 'fixed' : 'flagged',
          node,
          note: fixable ? undefined : 'call `registry.schemaUtils.canExpand()` where the `registry` prop is in scope',
        });
        return fixable;
      });
      if (rewritten.length === uses.length) {
        changeOf(canExpand.declaration).removed.add(canExpand.specifier);
      }
    }

    // `ADDITIONAL_PROPERTY_FLAG in schema` is read by its value, as the templates RJSF ships do
    const additional = named('@rjsf/utils', 'ADDITIONAL_PROPERTY_FLAG');
    for (const path of additional ? usesOf(additional.local) : []) {
      const parent: unknown = path.parent?.node;
      if (j.BinaryExpression.check(parent) && parent.operator === 'in' && parent.left === path.node && additional) {
        const marker = localOf('@rjsf/utils', 'hasSchemaMarker', additional.declaration);
        if (marker) {
          edits.replace(parent, `${marker}(${edits.text(parent.right)}, ${additional.local})`);
        }
        report({
          slug: ADDITIONAL_FLAG,
          status: marker ? 'fixed' : 'flagged',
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

    // A member of an `as const` object, used as a type, is named with `typeof`
    for (const [module, names] of Object.entries(CONST_OBJECTS)) {
      for (const local of names.flatMap((name) => named(module, name)?.local ?? [])) {
        root
          .find(j.TSTypeReference)
          .filter(
            ({ node }) =>
              j.TSQualifiedName.check(node.typeName) &&
              j.Identifier.check(node.typeName.left) &&
              node.typeName.left.name === local,
          )
          .forEach(({ node }) => {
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
      if (propertyOf(j, member?.node) === 'InvalidObjectField' && member) {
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
          const note = 'remove what handles it: an incomplete `ui:order` no longer renders an error';
          report({ slug: INVALID_OBJECT_FIELD, status: 'flagged', node: member.node, note });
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
      // From the case before to this label's colon, so its statements stay where they are
      edits.replace({ start: previousEnd, end: caseStart + colon + 1 }, '');
    }

    // `Form` props that lost their `experimental_` prefix
    root.find(j.JSXOpeningElement).forEach(({ node }) => {
      if (!isFormElement(node, forms)) {
        return;
      }
      const props = (node.attributes ?? []).flatMap((attribute) =>
        attribute.type === 'JSXAttribute' && j.JSXIdentifier.check(attribute.name)
          ? [{ attribute, name: attribute.name.name }]
          : [],
      );
      for (const { attribute, name } of props) {
        const renamed = FORM_PROPS[name];
        if (renamed && props.some((prop) => prop.name === renamed)) {
          const note = `\`${renamed}\` is passed too; keep one`;
          report({ slug: EXPERIMENTAL, status: 'flagged', node: attribute, note });
        } else if (renamed) {
          edits.replace(attribute.name, renamed);
          report({ slug: EXPERIMENTAL, status: 'fixed', node: attribute });
        }
      }
    });

    // `Form.getRegistry()` is the `buildRegistry` export
    const form = importsFrom('@rjsf/core').find(({ imported }) => imported === 'default');
    if (form) {
      const uses = usesOf(form.local);
      const statics = uses.filter(({ parent }) => propertyOf(j, parent?.node) === 'getRegistry');
      const calls = statics.filter(({ parent }) => {
        const call: unknown = parent?.parent?.node;
        return j.CallExpression.check(call) && call.callee === parent?.node;
      });
      const build = calls.length > 0 ? localOf('@rjsf/core', 'buildRegistry', form.declaration) : undefined;
      for (const { node, parent } of statics) {
        const fixed = build !== undefined && calls.some((call) => call.node === node);
        if (fixed) {
          edits.replace(parent?.node, build);
        }
        const note = fixed ? undefined : 'call `buildRegistry()` from `@rjsf/core`, which takes the same arguments';
        report({ slug: GET_REGISTRY, status: fixed ? 'fixed' : 'flagged', node: parent?.node, note });
      }
      if (build !== undefined && calls.length === uses.length && statics.length === uses.length) {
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
        const dictionaries = new Set(['fields', 'templates', 'widgets']);
        const member = propertyOf(j, use);
        const pattern = j.VariableDeclarator.check(use) && use.init === call ? use.id : undefined;
        return (
          (member !== undefined && dictionaries.has(member)) ||
          (j.ObjectPattern.check(pattern) &&
            pattern.properties.every(
              (property) =>
                j.ObjectProperty.check(property) &&
                !property.computed &&
                dictionaries.has(nameOf(property.key as { name?: unknown }) ?? ''),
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
    for (const name of ['RichDescription', 'RichHelp']) {
      const component = named('@rjsf/core', name);
      const uses = component ? usesOf(component.local) : [];
      const testIds = uses.filter(({ parent }) => propertyOf(j, parent?.node) === 'TEST_IDS');
      let markdown: string | undefined;
      let fixedCount = 0;
      for (const { node, parent } of testIds) {
        const fixable = propertyOf(j, parent?.parent?.node) === 'markdown';
        if (fixable) {
          markdown ??= markdownTemplate();
        }
        const fixed = fixable && markdown !== undefined;
        if (fixable && markdown !== undefined) {
          edits.replace(node, markdown);
          fixedCount += 1;
        }
        const note = fixed ? undefined : 'read `MarkdownTemplate.TEST_IDS` from `@rjsf/core/markdown`';
        report({ slug: TEST_IDS, status: fixed ? 'fixed' : 'flagged', node: parent?.node, note });
      }
      for (const { node, parent } of uses) {
        const declarator: unknown = parent?.node;
        if (
          j.VariableDeclarator.check(declarator) &&
          declarator.init === node &&
          j.ObjectPattern.check(declarator.id) &&
          declarator.id.properties.some(
            (property) =>
              j.ObjectProperty.check(property) && j.Identifier.check(property.key) && property.key.name === 'TEST_IDS',
          )
        ) {
          const note = 'read `MarkdownTemplate.TEST_IDS` from `@rjsf/core/markdown`';
          report({ slug: TEST_IDS, status: 'flagged', node: declarator, note });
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
      if (!newImports.some((line) => line.startsWith('import MarkdownTemplate '))) {
        newImports.push(`import MarkdownTemplate from ${quoted('@rjsf/core/markdown')};`);
      }
      return 'MarkdownTemplate';
    }

    // Code a precompiled validator was generated with is regenerated, not rewritten
    // 6.x code may still import it from `lib/` or `dist/`, which the deep-imports entry moves to the subpath
    const precompilers = new Set(
      declarations
        .map((declaration) => String(declaration.source.value))
        .filter((module) =>
          /^@rjsf\/validator-(?:ajv8|ata)\/(?:(?:lib|dist)\/)?compileSchemaValidators(?:\.c?js)?$/.test(module),
        ),
    );
    for (const module of precompilers) {
      for (const { local } of importsFrom(module)) {
        for (const { node, parent } of usesOf(local)) {
          if (j.CallExpression.check(parent?.node) && parent.node.callee === node) {
            const note = 'regenerate the validator code with v7: code from an earlier version throws';
            report({ slug: PRECOMPILED, status: 'possible', node: parent.node, note });
          }
        }
      }
    }

    applyImportChanges();

    /** Writes each import declaration's changes, then the imports and declarations to add */
    function applyImportChanges() {
      const emptied: ImportDeclaration[] = [];
      for (const [declaration, { replaced, removed, added }] of changes) {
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
      const sorted = emptied.toSorted((a, b) => declarations.indexOf(a) - declarations.indexOf(b));
      const [host, ...rest] = sorted;
      for (const declaration of rest) {
        edits.remove(declaration);
      }
      const last = declarations.at(-1);
      // A removed last import is where its constants go, as the guide writes them
      const hostTakesDeclared = host !== undefined && host === last && newImports.length === 0;
      if (host) {
        const lines = hostTakesDeclared ? declared : newImports;
        if (lines.length > 0) {
          edits.replace(host, lines.join('\n'));
        } else {
          edits.remove(host);
        }
      } else if (newImports.length > 0 && last) {
        edits.insertAfter(last, `\n${newImports.join('\n')}`);
      }
      if (!hostTakesDeclared && declared.length > 0 && last) {
        edits.insertAfter(last, `\n\n${declared.join('\n')}`);
      }
    }
  },
};
