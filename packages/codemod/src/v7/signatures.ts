import type { ASTNode, ASTPath, CallExpression, Collection, JSCodeshift } from 'jscodeshift';

import { rangeOf } from './edits.ts';
import { isCallOf, nameOf } from './forms.ts';
import type { Transform } from './types.ts';

const SCHEMA_CONTEXT = 'schema-functions-take-schema-context';
const DEFAULT_FORM_STATE = 'get-default-form-state-takes-a-props-object';
const PRECOMPILED = 'precompiled-validator-takes-an-options-object';
const VALIDATOR_TYPE = 'validator-type-takes-schema-type-first';
const OMIT_OPTION = 'omit-extra-data-picks-the-option-a-field-shows';
const OMIT_NOTE =
  'without a `fieldState`, it keeps the option a field with no selection shows, not the one the data matches best; this matters where `anyOf`/`oneOf` options set `additionalProperties: false`';

const CONSTANT_OPTIONS = 'select-of-object-constants-stores-the-constant';
const CONSTANT_OPTIONS_NOTE =
  'under a `discriminator` or `ui:optionsSchemaSelector`, an option of a list of constants is now valued by its constant, not its selector property; check what reads its `value`';

const isValidatorPackage = (source: string) => source.startsWith('@rjsf/validator-');

/**
 * The v6 position of the arguments v7 moved into the `SchemaContext`, and how many arguments v7 takes, so a call with
 * more is v6's where its first argument is a name or a member access
 */
interface Signature {
  customMergeAllOf?: number;
  defaultFormStateBehavior?: number;
  max: number;
}

const SCHEMA_FUNCTIONS: Record<string, Signature> = {
  findFieldInSchema: { customMergeAllOf: 5, max: 5 },
  findSelectedOptionInXxxOf: { customMergeAllOf: 6, max: 6 },
  getClosestMatchingOption: { customMergeAllOf: 6, max: 7 },
  getDisplayLabel: { customMergeAllOf: 5, max: 5 },
  getFirstMatchingOption: { max: 5 },
  getFromSchema: { customMergeAllOf: 5, max: 5 },
  isFilesArray: { customMergeAllOf: 4, max: 4 },
  isMultiSelect: { customMergeAllOf: 3, max: 3 },
  isSelect: { customMergeAllOf: 3, max: 3 },
  omitExtraData: { customMergeAllOf: 4, max: 5 },
  retrieveSchema: { customMergeAllOf: 4, max: 6 },
  sanitizeDataForNewSchema: { customMergeAllOf: 5, max: 5 },
  createSchemaUtils: { defaultFormStateBehavior: 2, customMergeAllOf: 3, max: 2 },
  getDefaultFormState: { defaultFormStateBehavior: 5, customMergeAllOf: 6, max: 2 },
};

const DEPRECATED = 'standalone-schema-functions-deprecated';

/**
 * Where each standalone schema function takes the root schema, which the `SchemaUtilsType` method of the same name
 * holds instead. Its other arguments, after the context, are the method's in the same order; v6's call takes the root
 * schema in the same place, except `getDefaultFormState()`'s, which is its fourth.
 */
const ROOT_AT: Record<string, number> = {
  findFieldInSchema: 1,
  findSelectedOptionInXxxOf: 1,
  getClosestMatchingOption: 1,
  getDefaultFormState: 3,
  getFirstMatchingOption: 3,
  getFromSchema: 1,
  isFilesArray: 3,
  isMultiSelect: 2,
  isSelect: 2,
  omitExtraData: 2,
  retrieveSchema: 2,
  sanitizeDataForNewSchema: 1,
};

/**
 * Where a standalone function takes data its `T` is inferred from, as a positional argument. A method takes that type
 * from `createSchemaUtils()` instead, so a holder given type arguments may no longer accept what the call passes
 */
const DATA_AT: Record<string, number> = {
  findFieldInSchema: 4,
  findSelectedOptionInXxxOf: 5,
  getClosestMatchingOption: 2,
  getDefaultFormState: 2,
  getFirstMatchingOption: 1,
  getFromSchema: 4,
  // Its `uiSchema`, a `UiSchema<T>`
  isFilesArray: 2,
  omitExtraData: 3,
  retrieveSchema: 3,
};

/** The methods that return the form data type, which a method takes from `createSchemaUtils()`, not from its arguments */
const RETURNS_DATA = new Set(['getDefaultFormState', 'getFromSchema', 'omitExtraData', 'sanitizeDataForNewSchema']);

/** The props of v7's `getDefaultFormState()` that its method takes as arguments, in their order */
const DEFAULT_FORM_STATE_ARGUMENTS = [
  'schema',
  'formData',
  'includeUndefinedValues',
  'initialDefaultsGenerated',
  'uiSchema',
  'uiSchemaDefinitions',
  'fieldState',
];

/** v6's positional parameters of `getDefaultFormState()` from the schema on, by the prop each became */
const DEFAULT_FORM_STATE_PROPS = [
  'schema',
  'formData',
  'rootSchema',
  'includeUndefinedValues',
  undefined,
  undefined,
  'initialDefaultsGenerated',
];

/** Types and functions whose form data type argument v7 dropped, with the guide entry about each */
const DATA_TYPE_ARGUMENTS: Record<string, string> = {
  ValidatorType: VALIDATOR_TYPE,
  UiSchemaDefinitions: 'ui-schema-definitions-drops-form-data-type',
  customizeValidator: VALIDATOR_TYPE,
  createPrecompiledValidator: PRECOMPILED,
};

/** The names a file imports from the packages `source` matches, by local name */
// shortcut: named imports only, so `Utils.retrieveSchema()` through `import * as Utils` is skipped; follow namespaces if apps use them
function namedImports(j: JSCodeshift, root: Collection, source: (value: string) => boolean): Map<string, string> {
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

/** The part of ast-types' scope, which jscodeshift types as `any`, that finds where a name is declared */
interface Scope {
  lookup: (name: string) => Scope | null;
  getBindings: () => Record<string, ASTPath[] | undefined>;
}

const isUndefined = (j: JSCodeshift, node: unknown) => j.Identifier.check(node) && node.name === 'undefined';

/** A node's offsets leave out the parentheses around it, so an edit at its edge would split them */
const isParenthesized = (node: unknown) =>
  Boolean((node as { extra?: { parenthesized?: boolean } | null }).extra?.parenthesized);

/** Whether a node is an object literal with a property named `key` */
const hasProperty = (j: JSCodeshift, node: unknown, key: string) =>
  j.ObjectExpression.check(node) &&
  node.properties.some(
    (property) => j.ObjectProperty.check(property) && j.Identifier.check(property.key) && property.key.name === key,
  );

/** Whether a node is an object literal with a property named `key`, or a spread that may hold one */
const isObjectWith = (j: JSCodeshift, node: unknown, key: string) =>
  hasProperty(j, node, key) ||
  (j.ObjectExpression.check(node) && node.properties.some((property) => j.SpreadElement.check(property)));

/**
 * The declarations in a file of a validator, which is what makes a schema function's call v6's: a default import of a
 * validator package, or a variable holding what its `customizeValidator()` or `createPrecompiledValidator()` returns
 */
function validatorDeclarations(j: JSCodeshift, root: Collection, validatorImports: Map<string, string>): Set<ASTNode> {
  const declarations = new Set<ASTNode>();
  root.find(j.ImportDeclaration).forEach(({ node }) => {
    for (const specifier of isValidatorPackage(String(node.source.value)) ? (node.specifiers ?? []) : []) {
      const local = nameOf(specifier.local);
      const isDefault =
        specifier.type === 'ImportDefaultSpecifier' ||
        (specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === 'default');
      if (local && isDefault) {
        declarations.add(specifier);
      }
    }
  });
  const factories = new Set(
    [...validatorImports]
      .filter(([, name]) => name === 'customizeValidator' || name === 'createPrecompiledValidator')
      .map(([local]) => local),
  );
  root.find(j.VariableDeclarator).forEach(({ node }) => {
    if (j.Identifier.check(node.id) && isCallOf(j, node.init, factories)) {
      declarations.add(node);
    }
  });
  return declarations;
}

export const signatures: Transform = {
  name: 'signatures',
  guideFixtures: [SCHEMA_CONTEXT, DEFAULT_FORM_STATE, DEPRECATED],
  run({ j, root, edits, file, importsRjsf, report }) {
    if (!importsRjsf) {
      return;
    }
    // A file that already holds JSX is compiled as JSX, whatever its extension
    const hasJsx = root.find(j.JSXElement).length > 0 || root.find(j.JSXFragment).length > 0;
    const utils = namedImports(j, root, (source) => source === '@rjsf/utils');
    const validatorImports = namedImports(j, root, isValidatorPackage);
    const core = namedImports(j, root, (source) => source === '@rjsf/core');
    const chakra = namedImports(j, root, (source) => source === '@rjsf/chakra-ui');
    const validators = validatorDeclarations(j, root, validatorImports);
    // shortcut: matched by name, not scope, like the callbacks reported at the end; trace the binding if names collide
    const skipPopulateNames = new Set(
      root
        .find(j.ObjectProperty, { key: { name: 'computeSkipPopulate' } })
        .nodes()
        .flatMap(({ value }) => (j.Identifier.check(value) ? [value.name] : [])),
    );
    const { text } = edits;
    /** Removes an argument with the comma before it, so the ones after it move up */
    // shortcut: a comment between the two arguments goes with it; carry it into the context if users miss one
    const removeArgument = (args: readonly ASTNode[], index: number) =>
      edits.replaceAfter(args[index - 1], args[index], '');
    /** Copies of arguments, made once every call is visited; `root.find()` visits an inner call later, so they run last first */
    const copies: (() => void)[] = [];
    const entry = (key: string, node: ASTNode) => {
      const value = edits.editedText(node);
      return value === key ? key : `${key}: ${value}`;
    };
    /**
     * Gathers the arguments from `from` on into one object literal, each under its key; one with no key, or one `omit`
     * matches, is dropped. Edits go around each argument rather than over them, so an edit inside one still applies.
     */
    const toObject = (
      args: readonly ASTNode[],
      from: number,
      keys: readonly (string | undefined)[],
      omit: (node: ASTNode, key: string) => boolean,
    ) => {
      const kept: [ASTNode, string][] = [];
      args.forEach((node, index) => {
        const key = keys[index - from];
        if (key !== undefined && !omit(node, key)) {
          kept.push([node, key]);
        } else if (index >= from) {
          removeArgument(args, index);
        }
      });
      if (kept.length > 0) {
        edits.insertBefore(kept[0][0], '{ ');
        for (const [node, key] of kept) {
          if (text(node) !== key) {
            edits.insertBefore(node, `${key}: `);
          }
        }
        edits.insertAfter(kept.at(-1)?.[0], ' }');
      }
    };
    /**
     * The declaration `name` refers to where `path` is, as its identifier's path, or none where its scope declares it
     * more than once, since ast-types puts a block's `const` in the function's scope and can't tell which one applies,
     * or where that is a block's `const` or `let` and `path` is outside the block
     */
    const bindingOf = (path: ASTPath, name: string): ASTPath | undefined => {
      const bindings = (path.scope as Scope | null)?.lookup(name)?.getBindings()[name];
      const binding = bindings?.length === 1 ? bindings[0] : undefined;
      const declaration: unknown = binding?.parent?.parent?.node;
      const block: unknown = binding?.parent?.parent?.parent?.node;
      if (
        j.VariableDeclaration.check(declaration) &&
        declaration.kind !== 'var' &&
        (j.BlockStatement.check(block) ||
          j.ForStatement.check(block) ||
          j.ForInStatement.check(block) ||
          j.ForOfStatement.check(block) ||
          j.SwitchCase.check(block))
      ) {
        const [start, end] = rangeOf(block);
        const [at] = rangeOf(path.node);
        return start <= at && at < end ? binding : undefined;
      }
      return binding;
    };
    /**
     * Whether `name` where `path` is is a traced validator, and not a parameter or variable that shadows one, such as a
     * `computeSkipPopulate` callback's first parameter, which v7 hands the `SchemaContext`
     */
    const isValidator = (path: ASTPath, name: string) => validators.has(bindingOf(path, name)?.parent?.node);
    /**
     * Whether `name` where `path` is is a v7 `SchemaContext`: a variable holding an object literal with a `validator` key,
     * which tells it from a validator written as one, or a name typed `SchemaContext`
     */
    const isContext = (path: ASTPath, name: string) => {
      const binding = bindingOf(path, name);
      const id: unknown = binding?.node;
      const declaration: unknown = binding?.parent?.node;
      const annotation =
        j.Identifier.check(id) && j.TSTypeAnnotation.check(id.typeAnnotation)
          ? id.typeAnnotation.typeAnnotation
          : undefined;
      const holdsContext =
        j.VariableDeclarator.check(declaration) &&
        declaration.id === id &&
        hasProperty(j, declaration.init, 'validator');
      return (
        holdsContext ||
        (j.TSTypeReference.check(annotation) &&
          j.Identifier.check(annotation.typeName) &&
          annotation.typeName.name === 'SchemaContext')
      );
    };
    /**
     * Whether `name` where `path` is is a `computeSkipPopulate` callback's first parameter, which v6 handed a validator and
     * v7 hands the `SchemaContext`, so a call passing it on can't be told either way
     */
    const isSkipPopulateParameter = (path: ASTPath, name: string) => {
      const binding = bindingOf(path, name);
      // A parameter with a default sits in an assignment pattern
      const parameter = j.AssignmentPattern.check(binding?.parent?.node) ? binding?.parent : binding;
      const callback: unknown = parameter?.parent?.node;
      const around: unknown = parameter?.parent?.parent?.node;
      // One call around it, as in `useCallback(fn, [])`, still hands `fn` the context
      const wrapped = j.CallExpression.check(around) && (around.arguments as unknown[]).includes(callback);
      const value = wrapped ? around : callback;
      let owner: unknown = wrapped ? parameter?.parent?.parent?.parent?.node : around;
      if (j.ObjectMethod.check(callback)) {
        owner = callback;
      }
      const declarator: unknown = j.VariableDeclarator.check(owner) && owner.init === value ? owner.id : undefined;
      const declared: unknown = j.FunctionDeclaration.check(callback) ? callback.id : declarator;
      return (
        j.Function.check(callback) &&
        callback.params[0] === parameter?.node &&
        (((j.ObjectMethod.check(owner) || (j.ObjectProperty.check(owner) && owner.value === value)) &&
          nameOf(owner.key as { name?: unknown }) === 'computeSkipPopulate') ||
          (j.Identifier.check(declared) && skipPopulateNames.has(declared.name)))
      );
    };
    /** Whether a call to a function that took a validator is v6's, v7's, or can't be told */
    const versionOf = (path: ASTPath<CallExpression>, max: number) => {
      const args = path.node.arguments;
      const [first] = args;
      if (args.some((node) => j.SpreadElement.check(node)) || !first || isUndefined(j, first)) {
        return 'unknown';
      }
      if (isObjectWith(j, first, 'validator') || (j.Identifier.check(first) && isContext(path, first.name))) {
        // No v7 call has more, so a context-like first argument beside them may be a validator written as an object
        return args.length > max ? 'unknown' : 'v7';
      }
      if (j.Identifier.check(first) && isSkipPopulateParameter(path, first.name)) {
        return 'unknown';
      }
      if (j.Identifier.check(first)) {
        return isValidator(path, first.name) || args.length > max ? 'v6' : 'unknown';
      }
      return j.MemberExpression.check(first) && args.length > max ? 'v6' : 'unknown';
    };

    const createSchemaUtils = [...utils].find(([, name]) => name === 'createSchemaUtils')?.[0];
    /**
     * The context a call passes, as the names it sets each key to, so a v6 call and the v7 call it becomes read the same:
     * the variable that holds it, or the names an inline one sets. None where one of them isn't a plain name.
     */
    const contextOf = (args: readonly ASTNode[], version: 'v6' | 'v7', signature: Signature) => {
      const [first] = args;
      const entries: [key: string, name: string][] = [];
      if (version === 'v7' && j.Identifier.check(first)) {
        return { key: first.name, names: [first.name] };
      }
      if (version === 'v7' && j.ObjectExpression.check(first)) {
        for (const property of first.properties) {
          if (
            !j.ObjectProperty.check(property) ||
            property.computed ||
            !j.Identifier.check(property.key) ||
            !j.Identifier.check(property.value)
          ) {
            return undefined;
          }
          entries.push([property.key.name, property.value.name]);
        }
      } else if (version === 'v6') {
        const { customMergeAllOf, defaultFormStateBehavior } = signature;
        for (const [key, node] of [
          ['validator', first],
          ['customMergeAllOf', customMergeAllOf === undefined ? undefined : args[customMergeAllOf]],
          [
            'defaultFormStateBehavior',
            defaultFormStateBehavior === undefined ? undefined : args[defaultFormStateBehavior],
          ],
        ] as const) {
          if (node !== undefined && !isUndefined(j, node)) {
            if (!j.Identifier.check(node)) {
              return undefined;
            }
            entries.push([key, node.name]);
          }
        }
      } else {
        return undefined;
      }
      const sorted = entries.toSorted(([a], [b]) => a.localeCompare(b));
      return {
        key: `{${sorted.map(([key, name]) => `${key}: ${name}`).join(', ')}}`,
        names: sorted.map(([, name]) => name),
      };
    };
    /** The `const`s holding what `createSchemaUtils()` gives, with the context and root schema it was given */
    const holders = root
      .find(j.VariableDeclarator)
      .paths()
      .flatMap((declarator) => {
        const { id, init } = declarator.node;
        const declaration: unknown = declarator.parent?.node;
        if (
          createSchemaUtils === undefined ||
          !j.Identifier.check(id) ||
          !j.VariableDeclaration.check(declaration) ||
          declaration.kind !== 'const' ||
          !j.CallExpression.check(init) ||
          !isCallOf(j, init, new Set([createSchemaUtils]))
        ) {
          return [];
        }
        const call = declarator.get('init') as ASTPath<CallExpression>;
        const version = versionOf(call, SCHEMA_FUNCTIONS.createSchemaUtils.max);
        const [, rootSchema] = init.arguments;
        const context =
          version === 'unknown' ? undefined : contextOf(init.arguments, version, SCHEMA_FUNCTIONS.createSchemaUtils);
        /** Whether a type argument list sets `T`, its first, to a type other than `unknown` or `any` */
        const setsData = (list: unknown) => {
          const [data] = (list as { params?: unknown[] } | null | undefined)?.params ?? [];
          return data !== undefined && !j.TSUnknownKeyword.check(data) && !j.TSAnyKeyword.check(data);
        };
        const annotation: unknown = (id.typeAnnotation as { typeAnnotation?: unknown } | null | undefined)
          ?.typeAnnotation;
        const ofSchemaUtils =
          j.TSTypeReference.check(annotation) &&
          j.Identifier.check(annotation.typeName) &&
          utils.get(annotation.typeName.name) === 'SchemaUtilsType';
        // An annotation gives `createSchemaUtils()` its `T` as type arguments do; one the file can't read may set it
        const typed =
          setsData((init as { typeParameters?: unknown }).typeParameters) ||
          (annotation !== undefined && (ofSchemaUtils ? setsData(annotation.typeParameters) : true));
        return context && j.Identifier.check(rootSchema) && init.arguments.every((node) => !isParenthesized(node))
          ? [
              {
                declarator: declarator.node,
                id,
                call,
                context,
                rootSchema: rootSchema.name,
                typed,
              },
            ]
          : [];
      });
    /** Whether the file assigns to the binding of `name` that `declared` is, or to the global where it is none */
    // shortcut: plain, update and `for…in`/`for…of` assignments only, so destructuring is missed; add it if apps do that
    const reassigned = (name: string, declared: ASTNode | undefined) =>
      [
        ...root.find(j.AssignmentExpression, { left: { type: 'Identifier', name } }).paths(),
        ...root.find(j.UpdateExpression, { argument: { type: 'Identifier', name } }).paths(),
        ...root.find(j.ForOfStatement, { left: { type: 'Identifier', name } }).paths(),
        ...root.find(j.ForInStatement, { left: { type: 'Identifier', name } }).paths(),
      ].some((site) => bindingOf(site, name)?.node === declared);
    /** Whether the file writes or deletes a key of what `name` holds, which a holder's snapshot of its context doesn't see */
    // shortcut: matched by name, not binding, so a write through another name or inside a function it is handed to is missed; widen it if apps set a context that way
    const writtenInto = (name: string) =>
      root.find(j.AssignmentExpression, { left: { type: 'MemberExpression', object: { type: 'Identifier', name } } })
        .length > 0 ||
      root.find(j.CallExpression, {
        callee: { type: 'MemberExpression', object: { name: 'Object' }, property: { name: 'assign' } },
        arguments: [{ type: 'Identifier', name }],
      }).length > 0 ||
      root.find(j.UnaryExpression, {
        operator: 'delete',
        argument: { type: 'MemberExpression', object: { type: 'Identifier', name } },
      }).length > 0;
    /** The callees of the deprecated standalone calls rewritten into their methods */
    const toMethods = new Set<ASTNode>();
    /** Why a call a holder in scope matched wasn't rewritten, by its callee */
    const heldBack = new Map<ASTNode, string>();
    /**
     * Rewrites a standalone schema function's call into the `SchemaUtilsType` method of a `createSchemaUtils()` result in
     * scope, declared before it, that was given the same context and root schema by the same names. Its v6 arguments go
     * too, so the call needs no other rewrite; it returns whether it found one.
     */
    const toMethod = (path: ASTPath<CallExpression>, name: string, version: 'v6' | 'v7', signature: Signature) => {
      const { node: call } = path;
      const args = call.arguments;
      // A method takes no type arguments, so a call's would no longer compile
      if (args.some(isParenthesized) || (call as { typeParameters?: ASTNode | null }).typeParameters) {
        return false;
      }
      // A half-migrated v6 call, its validator beside the props object, is matched as the v7 call it becomes
      const props =
        name === 'getDefaultFormState' && (version === 'v7' || hasProperty(j, args[1], 'schema')) ? args[1] : undefined;
      let rootSchema: ASTNode | undefined = args[ROOT_AT[name]];
      // The arguments the function inferred its `T` from
      let typedArguments: (ASTNode | undefined)[] = [args[DATA_AT[name]]];
      let methodArguments: string[] | undefined;
      if (props) {
        if (args.length !== 2 || !j.ObjectExpression.check(props)) {
          return false;
        }
        const values = new Map<string, ASTNode>();
        for (const property of props.properties) {
          if (!j.ObjectProperty.check(property) || property.computed || !j.Identifier.check(property.key)) {
            return false;
          }
          values.set(property.key.name, property.value);
        }
        rootSchema = values.get('rootSchema');
        typedArguments = [values.get('formData'), values.get('uiSchema')];
        values.delete('rootSchema');
        // Names and literals only, which no other edit lands inside, since the props are written out again in order
        if (
          [...values.keys()].some((key) => !DEFAULT_FORM_STATE_ARGUMENTS.includes(key)) ||
          [...values.values()].some((node) => !j.Identifier.check(node) && !j.Literal.check(node))
        ) {
          return false;
        }
        const last = DEFAULT_FORM_STATE_ARGUMENTS.findLastIndex((key) => values.has(key));
        methodArguments = DEFAULT_FORM_STATE_ARGUMENTS.slice(0, last + 1).map((key) => {
          const node = values.get(key);
          return node ? text(node) : 'undefined';
        });
      }
      const context = contextOf(args, version, signature);
      // `createSchemaUtils()` snapshots its context, so a key written onto the variable later reaches only the function;
      // a v6 call's first argument is the validator, which the context is built around anew each call
      const heldContext = version === 'v7' && j.Identifier.check(args[0]) ? args[0].name : undefined;
      if (!context || !j.Identifier.check(rootSchema) || (heldContext && writtenInto(heldContext))) {
        return false;
      }
      const rootName = rootSchema.name;
      const [at] = rangeOf(call);
      /** Whether `name` is the same binding at the call and at `other`, or declared at neither, as a global is */
      const same = (bound: string, other: ASTPath) => {
        const undeclared = (site: ASTPath) => !(site.scope as Scope | null)?.lookup(bound);
        if (undeclared(path) || undeclared(other)) {
          return undeclared(path) && undeclared(other) && !reassigned(bound, undefined);
        }
        const here = bindingOf(path, bound);
        return here !== undefined && here.node === bindingOf(other, bound)?.node && !reassigned(bound, here.node);
      };
      // shortcut: the holder need only come first in the text, so a hoisted function run above it throws at load; check the order they run in if that bites
      const matches = holders.filter(
        (candidate) =>
          rangeOf(candidate.declarator)[1] <= at &&
          bindingOf(path, candidate.id.name)?.node === candidate.id &&
          candidate.rootSchema === rootName &&
          same(rootName, candidate.call) &&
          candidate.context.key === context.key &&
          context.names.every((bound) => same(bound, candidate.call)),
      );
      // The function inferred its `T` from each call, which a holder given one no longer does
      const passesTyped = typedArguments.some((node) => node !== undefined && !isUndefined(j, node));
      const holder = matches.find((candidate) => !candidate.typed || !passesTyped);
      if (!holder) {
        if (matches.length > 0) {
          heldBack.set(
            call.callee,
            `\`${matches[0].id.name}.${name}()\` takes its \`T\` from the type \`${matches[0].id.name}\` was given, not from what this call passes`,
          );
        }
        return false;
      }
      edits.replace(call.callee, `${holder.id.name}.${name}`);
      if (methodArguments) {
        edits.replace({ start: rangeOf(args[0])[0], end: rangeOf(args[1])[1] }, methodArguments.join(', '));
      } else {
        const { customMergeAllOf, defaultFormStateBehavior } = signature;
        const dropped = new Set([0, ROOT_AT[name]]);
        for (const index of version === 'v6' ? [customMergeAllOf, defaultFormStateBehavior] : []) {
          if (index !== undefined) {
            dropped.add(index);
          }
        }
        const firstKept = args.findIndex((_, index) => !dropped.has(index));
        // The dropped arguments before the first one kept go with the space after them, the rest with the comma before;
        // with none kept, everything between the parentheses goes, so a trailing comma can't be left alone in them
        if (firstKept === -1) {
          edits.replace({ start: rangeOf(call.callee)[1], end: rangeOf(call)[1] }, '()');
        } else {
          edits.replace({ start: rangeOf(args[0])[0], end: rangeOf(args[firstKept])[0] }, '');
        }
        args.forEach((_, index) => {
          if (firstKept !== -1 && index > firstKept && dropped.has(index)) {
            removeArgument(args, index);
          }
        });
      }
      toMethods.add(call.callee);
      const note = RETURNS_DATA.has(name)
        ? `the method returns the data type \`createSchemaUtils()\` was given, \`unknown\` without one; pass it there if this result was typed`
        : undefined;
      report({ slug: DEPRECATED, status: 'fixed', node: call, note });
      if (version === 'v6') {
        report({
          slug: name === 'getDefaultFormState' ? DEFAULT_FORM_STATE : SCHEMA_CONTEXT,
          status: 'fixed',
          node: call,
        });
      }
      return true;
    };

    const schemaFunction = (path: ASTPath<CallExpression>, name: string, signature: Signature) => {
      const { node: call } = path;
      const args = call.arguments;
      const slug = name === 'getDefaultFormState' ? DEFAULT_FORM_STATE : SCHEMA_CONTEXT;
      const traced = versionOf(path, signature.max);
      // v7's props object is the second argument and needs a `schema`, which a v6 schema there has no key for; beside a
      // traced validator it is a half-migrated call, so only the validator is wrapped; beside more arguments, neither
      const isProps = (node: unknown) => name === 'getDefaultFormState' && isObjectWith(j, node, 'schema');
      const props = name === 'getDefaultFormState' && hasProperty(j, args[1], 'schema');
      let version = props && traced !== 'v6' ? 'v7' : traced;
      // A spread there may hold v7's props just as well, so beside a validator the call can't be told
      if ((props && args.length > signature.max) || (version === 'v6' && !props && isProps(args[1]))) {
        version = 'unknown';
      }
      if (version === 'unknown') {
        const extra = args.length > signature.max ? `, and v7 takes only ${signature.max} arguments` : '';
        const note = `\`${name}()\` takes a \`SchemaContext\` first${extra}; check whether this call passes a validator`;
        report({ slug, status: 'flagged', node: call, note });
        return;
      }
      if (Object.hasOwn(ROOT_AT, name) && toMethod(path, name, version === 'v6' ? 'v6' : 'v7', signature)) {
        return;
      }
      if (version === 'v7') {
        return;
      }
      if (args.some(isParenthesized)) {
        const note = `\`${name}()\` takes a \`SchemaContext\` first; drop the parentheses around its arguments and run again`;
        report({ slug, status: 'flagged', node: call, note });
        return;
      }
      const { customMergeAllOf, defaultFormStateBehavior } = signature;
      const moved = [
        ['customMergeAllOf', customMergeAllOf === undefined ? undefined : args[customMergeAllOf]],
        [
          'defaultFormStateBehavior',
          defaultFormStateBehavior === undefined ? undefined : args[defaultFormStateBehavior],
        ],
      ] as const;
      copies.push(() => {
        const rest = moved
          .flatMap(([key, node]) => (node && !isUndefined(j, node) ? [`, ${entry(key, node)}`] : []))
          .join('');
        // Around the validator rather than over it, so an edit inside it, as in `make<D, S, F>().validator`, still applies
        edits.insertBefore(args[0], text(args[0]) === 'validator' ? '{ ' : '{ validator: ');
        edits.insertAfter(args[0], `${rest} }`);
      });
      if (name === 'getDefaultFormState' && !props) {
        toObject(
          args,
          1,
          DEFAULT_FORM_STATE_PROPS,
          (node, key) =>
            isUndefined(j, node) || (key === 'includeUndefinedValues' && j.BooleanLiteral.check(node) && !node.value),
        );
      } else {
        for (const index of [defaultFormStateBehavior, customMergeAllOf]) {
          if (index !== undefined && index < args.length) {
            removeArgument(args, index);
          }
        }
      }
      report({ slug, status: 'fixed', node: call });
    };

    /** Whether an expression is a `SchemaUtils`: a `schemaUtils`, as the registry holds it, or what `createSchemaUtils()` gives */
    const isSchemaUtils = (at: ASTPath): boolean => {
      const { node } = at;
      if (j.Identifier.check(node) || (j.MemberExpression.check(node) && !node.computed)) {
        const name = j.Identifier.check(node) ? node.name : nameOf((node.property as { name?: unknown }) ?? undefined);
        if (name === 'schemaUtils') {
          return true;
        }
      }
      if (j.CallExpression.check(node)) {
        return createSchemaUtils !== undefined && isCallOf(j, node, new Set([createSchemaUtils]));
      }
      const declared = (j.Identifier.check(node) ? bindingOf(at, node.name)?.parent : undefined) as ASTPath | undefined;
      return (
        j.VariableDeclarator.check(declared?.node) &&
        Boolean(declared.node.init) &&
        isSchemaUtils(declared.get('init') as ASTPath)
      );
    };
    const reported = new Set<ASTNode>();
    const precompiledValidator = (call: CallExpression) => {
      const args = call.arguments;
      const [, , third] = args;
      if (args.length < 3 || j.ObjectExpression.check(third)) {
        return;
      }
      const parenthesized = args.some(isParenthesized);
      const isV6 =
        !parenthesized &&
        !args.some((node) => j.SpreadElement.check(node)) &&
        (args.length > 3 ||
          j.ArrowFunctionExpression.check(third) ||
          j.FunctionExpression.check(third) ||
          j.NullLiteral.check(third) ||
          isUndefined(j, third));
      if (isV6) {
        toObject(
          args,
          2,
          ['localizer', 'suppressDuplicateFiltering'],
          (node) => isUndefined(j, node) || j.NullLiteral.check(node),
        );
        report({ slug: PRECOMPILED, status: 'fixed', node: call });
        reported.add(call);
      } else {
        const note = parenthesized
          ? 'the third argument is now an options object; drop the parentheses around its arguments and run again'
          : 'the third argument is now an options object; check whether this one is a `localizer`';
        report({ slug: PRECOMPILED, status: 'flagged', node: call, note });
      }
    };

    /**
     * v7 dropped the form data type argument, which is the first of three. One can't be told from `S`, so it is flagged;
     * two are taken as v7's `<S, F>`, which this writes, since a v6 `<T, S>` is rare and loud in `tsc`
     */
    const dataTypeArgument = (node: ASTNode, name: string) => {
      const typeArguments = (node as { typeParameters?: { params: ASTNode[] } | null }).typeParameters?.params ?? [];
      const slug = DATA_TYPE_ARGUMENTS[name];
      if (typeArguments.length === 3) {
        edits.replace({ start: rangeOf(typeArguments[0])[0], end: rangeOf(typeArguments[1])[0] }, '');
        // One entry per call, where the options object was rewritten under the same entry
        if (!reported.has(node)) {
          report({ slug, status: 'fixed', node });
        }
      } else if (typeArguments.length === 1) {
        const note = `\`${name}\` no longer takes the form data type first; drop it if this is one`;
        report({ slug, status: 'flagged', node, note });
      }
    };

    /** `getChakra()` takes the merged ui options, where v6's took the uiSchema they come from */
    const getChakra = (call: CallExpression) => {
      const [first] = call.arguments;
      const keys = j.ObjectExpression.check(first)
        ? first.properties.flatMap((property) => {
            const key: unknown = j.ObjectProperty.check(property) && !property.computed ? property.key : undefined;
            if (j.Identifier.check(key)) {
              return [key.name];
            }
            return j.StringLiteral.check(key) ? [key.value] : [];
          })
        : [];
      const named = (node: unknown, name: string) =>
        (j.Identifier.check(node) && node.name === name) ||
        (j.MemberExpression.check(node) && !node.computed && nameOf(node.property as { name?: unknown }) === name);
      const isUiSchema = named(first, 'uiSchema') || keys.includes('uiSchema') || keys.includes('ui:options');
      const isOptions =
        first === undefined ||
        named(first, 'options') ||
        keys.includes('chakra') ||
        isCallOf(j, first, new Set([...utils].filter(([, name]) => name === 'getUiOptions').map(([local]) => local)));
      if (isUiSchema || !isOptions) {
        report({
          slug: 'chakra-ui-get-chakra-takes-options',
          status: isUiSchema ? 'flagged' : 'possible',
          node: call,
          note: '`getChakra()` takes the widget’s `options`, or `getUiOptions(uiSchema, registry.globalUiOptions)`, not a uiSchema',
        });
      }
    };

    const schemaExamples = (path: ASTPath<CallExpression>) => {
      const { node: call } = path;
      const [props] = call.arguments;
      const slug = 'schema-examples-is-a-memo-component';
      const attributes = j.ObjectExpression.check(props) ? props.properties : [];
      const isAttribute = (property: ASTNode) =>
        j.SpreadElement.check(property) ||
        (j.ObjectProperty.check(property) &&
          !property.computed &&
          j.Identifier.check(property.key) &&
          !isParenthesized(property.value));
      const { typeParameters } = call as { typeParameters?: ASTNode | null };
      /** Whether the call holds text, such as a comment, outside the keys, values and spreads the element keeps */
      const dropsText = () => {
        const [open, close] = rangeOf(props);
        const outside = [
          text({ start: rangeOf(typeParameters ?? call.callee)[1], end: open }),
          text({ start: close, end: rangeOf(call)[1] }),
        ];
        const kept = attributes.flatMap((property): ASTNode[] =>
          j.ObjectProperty.check(property) && !property.shorthand ? [property.key, property.value] : [property],
        );
        const offsets = [open + 1, ...kept.flatMap((node) => rangeOf(node)), close - 1];
        return (
          outside.some((gap) => /[^\s(),]/.test(gap)) ||
          offsets.some((start, index) => index % 2 === 0 && /[^\s,:]/.test(text({ start, end: offsets[index + 1] })))
        );
      };
      // An element is never null and has no key, so it stands in for the call only where it is rendered as it is
      const parent: unknown = path.parent?.node;
      let fn: ASTPath | undefined = path.parent;
      while (fn && !j.Function.check(fn.node)) {
        fn = fn.parent;
      }
      // A function handed to a call, such as `.map()`'s or `useMemo()`'s, gives its result to code that may key or test it
      const caller: unknown = fn?.parent?.node;
      const isCallback = j.CallExpression.check(caller) && caller.arguments.some((node) => node === fn?.node);
      // What a helper returns may be tested, where v6's null and an element differ; a component's is only rendered
      const fnName: unknown =
        (fn?.node as { id?: unknown } | undefined)?.id ?? (j.VariableDeclarator.check(caller) ? caller.id : undefined);
      const isComponent =
        (j.Identifier.check(fnName) && /^[A-Z]/.test(fnName.name)) ||
        (!fnName && j.ExportDefaultDeclaration.check(caller));
      const isRendered =
        (j.JSXExpressionContainer.check(parent) &&
          (j.JSXElement.check(path.parent?.parent?.node) || j.JSXFragment.check(path.parent?.parent?.node))) ||
        (!isCallback &&
          isComponent &&
          ((j.ReturnStatement.check(parent) && parent.argument === call) ||
            (j.ArrowFunctionExpression.check(parent) && parent.body === call)));
      if (!isRendered) {
        report({
          slug,
          status: 'flagged',
          node: call,
          note: 'render `<SchemaExamples … />` where it is rendered, since an element is never null',
        });
        return;
      }
      // A lowercase name would render as an HTML element
      if (
        !(/\.[jt]sx$/.test(file) || hasJsx) ||
        !/^[A-Z]/.test(text(call.callee)) ||
        call.arguments.length !== 1 ||
        !j.ObjectExpression.check(props) ||
        !attributes.every(isAttribute) ||
        dropsText()
      ) {
        report({ slug, status: 'flagged', node: call, note: 'render it as `<SchemaExamples … />`' });
        return;
      }
      // As a child of an element, the braces around the call go too, unless they hold a comment as well
      const container = path.parent?.node;
      const isChild =
        j.JSXExpressionContainer.check(container) &&
        /^\{[\s(]*$/.test(text({ start: rangeOf(container)[0], end: rangeOf(call)[0] })) &&
        /^[\s)]*\}$/.test(text({ start: rangeOf(call)[1], end: rangeOf(container)[1] })) &&
        (j.JSXElement.check(path.parent?.parent?.node) || j.JSXFragment.check(path.parent?.parent?.node));
      const [start, end] = rangeOf(isChild ? container : call);
      const name = `${text(call.callee)}${typeParameters ? text(typeParameters) : ''}`;
      if (attributes.length === 0) {
        edits.replace({ start, end }, `<${name} />`);
      } else {
        edits.replace({ start, end: rangeOf(attributes[0])[0] }, `<${name} `);
        attributes.forEach((property, index) => {
          if (j.SpreadElement.check(property)) {
            edits.insertBefore(property, '{');
            edits.insertAfter(property, '}');
          } else if (j.ObjectProperty.check(property) && property.shorthand) {
            edits.replace(property, `${text(property.key)}={${text(property.key)}}`);
          } else if (j.ObjectProperty.check(property)) {
            edits.replace({ start: rangeOf(property.key)[1], end: rangeOf(property.value)[0] }, '={');
            edits.insertAfter(property.value, '}');
          }
          const next = attributes[index + 1];
          edits.replace({ start: rangeOf(property)[1], end: next ? rangeOf(next)[0] : end }, next ? ' ' : ' />');
        });
      }
      report({ slug, status: 'fixed', node: call });
    };

    root.find(j.CallExpression).forEach((path) => {
      const { node: call } = path;
      const { callee } = call;
      const member = j.MemberExpression.check(callee) ? callee : undefined;
      const property =
        member && !member.computed && j.Identifier.check(member.property) ? member.property.name : undefined;
      if (property === 'rawValidation') {
        const { typeParameters } = call as { typeParameters?: ASTNode | null };
        if (typeParameters && j.Identifier.check(member?.object) && isValidator(path, member.object.name)) {
          edits.replace(typeParameters, '');
          report({ slug: 'raw-validation-returns-validator-error-type', status: 'fixed', node: call });
        } else if (typeParameters) {
          const note = 'drop the type argument if this is a validator’s `rawValidation()`';
          report({ slug: 'raw-validation-returns-validator-error-type', status: 'possible', node: call, note });
        }
        return;
      }
      // `SchemaUtils.omitExtraData(schema, formData, fieldState)`, on a `schemaUtils` or what `createSchemaUtils()` gives
      if (
        property === 'omitExtraData' &&
        call.arguments.length < 3 &&
        !call.arguments.some((node) => j.SpreadElement.check(node))
      ) {
        if (isSchemaUtils(path.get('callee', 'object') as ASTPath)) {
          report({ slug: OMIT_OPTION, status: 'possible', node: call, note: OMIT_NOTE });
        }
        return;
      }
      if (property === 'doesSchemaUtilsDiffer') {
        if (versionOf(path, 2) !== 'v7') {
          const note = '`doesSchemaUtilsDiffer()` takes a `SchemaContext` and the root schema; move the rest into it';
          report({ slug: SCHEMA_CONTEXT, status: 'possible', node: call, note });
        }
        return;
      }
      // A parameter or variable that shadows the import, such as one destructured from `schemaUtils`, is another function
      const local =
        j.Identifier.check(callee) && j.ImportSpecifier.check(bindingOf(path, callee.name)?.parent?.node)
          ? callee.name
          : '';
      const fromUtils = utils.get(local);
      const fromValidator = validatorImports.get(local);
      if (fromUtils && Object.hasOwn(SCHEMA_FUNCTIONS, fromUtils)) {
        schemaFunction(path, fromUtils, SCHEMA_FUNCTIONS[fromUtils]);
        if (Object.hasOwn(ROOT_AT, fromUtils) && !toMethods.has(callee)) {
          const note =
            heldBack.get(callee) ??
            `call \`${fromUtils}()\` on a \`SchemaUtilsType\`, such as \`registry.schemaUtils\` or what \`createSchemaUtils()\` returns`;
          report({ slug: DEPRECATED, status: 'flagged', node: call, note });
        }
        // v6's fifth argument was `customMergeAllOf`, so no v6 call passes v7's `fieldState`
        const version = fromUtils === 'omitExtraData' ? versionOf(path, SCHEMA_FUNCTIONS.omitExtraData.max) : undefined;
        if (version === 'v6' || (version === 'v7' && call.arguments.length < 5)) {
          report({ slug: OMIT_OPTION, status: 'possible', node: call, note: OMIT_NOTE });
        }
      } else if (fromUtils === 'shouldRenderOptionalField' && call.arguments.length < 5) {
        const note = 'pass the field’s `fieldPath` fifth, and `uiSchema` fourth even when it’s `undefined`';
        report({ slug: 'should-render-optional-field-takes-a-field-path', status: 'flagged', node: call, note });
      } else if (fromUtils === 'mergeObjects' || fromUtils === 'mergeSchemas') {
        const [first] = call.arguments;
        const defaulted =
          j.LogicalExpression.check(first) && first.operator !== '&&' && j.ObjectExpression.check(first.right);
        if (!j.ObjectExpression.check(first) && !defaulted) {
          const note = `\`${fromUtils}()\` throws on a nullish first argument; write \`?? {}\` if this one can be`;
          report({ slug: 'merge-objects-requires-object-first-argument', status: 'flagged', node: call, note });
        }
      } else if (fromUtils === 'optionsList' || fromUtils === 'resolveDefaultWidget') {
        report({ slug: CONSTANT_OPTIONS, status: 'possible', node: call, note: CONSTANT_OPTIONS_NOTE });
      } else if (fromValidator === 'createPrecompiledValidator') {
        precompiledValidator(call);
      } else if (core.get(local) === 'SchemaExamples') {
        schemaExamples(path);
      } else if (chakra.get(local) === 'getChakra') {
        getChakra(call);
      }
      if (fromValidator === 'customizeValidator' || fromValidator === 'createPrecompiledValidator') {
        dataTypeArgument(call, fromValidator);
      }
    });
    const typeNames = [
      ...root
        .find(j.TSTypeReference)
        .nodes()
        .map((node) => ({ node, typeName: node.typeName })),
      // `implements` and an interface's `extends` write the type as an expression with type arguments
      ...root
        .find(j.TSExpressionWithTypeArguments)
        .nodes()
        .map((node) => ({ node, typeName: node.expression })),
    ];
    // In source order, as the report lists them
    for (const { node, typeName } of typeNames.toSorted((a, b) => rangeOf(a.node)[0] - rangeOf(b.node)[0])) {
      const name = utils.get(j.Identifier.check(typeName) ? typeName.name : '');
      if (name === 'ValidatorType' || name === 'UiSchemaDefinitions') {
        dataTypeArgument(node, name);
      }
    }
    for (const copy of copies.toReversed()) {
      copy();
    }
    // An import every call of which became a method call is no longer used
    if (toMethods.size > 0) {
      root.find(j.ImportDeclaration, { source: { value: '@rjsf/utils' } }).forEach(({ node: declaration }) => {
        const specifiers = declaration.specifiers ?? [];
        const named = specifiers.filter((specifier) => j.ImportSpecifier.check(specifier));
        const unused = named.filter((specifier) => {
          const local = nameOf(specifier.local);
          const uses = root.find(j.Identifier, { name: local }).filter(({ node, parent }) => {
            const holder: unknown = parent?.node;
            // The key of a property, method or signature, in an object, class or type, names no binding
            const keyed = holder as { key?: unknown; computed?: boolean; shorthand?: boolean } | undefined;
            return !(
              j.ImportSpecifier.check(holder) ||
              ((j.MemberExpression.check(holder) || j.OptionalMemberExpression.check(holder)) &&
                holder.property === node &&
                !holder.computed) ||
              (keyed?.key === node && !keyed.shorthand && !keyed.computed)
            );
          });
          return uses.length > 0 && uses.every(({ node }) => toMethods.has(node));
        });
        if (unused.length === 0) {
          return;
        }
        const kept = named.filter((specifier) => !unused.includes(specifier));
        if (kept.length === 0 && named.length === specifiers.length) {
          edits.remove(declaration);
        } else if (kept.length > 0) {
          // The separator the list already uses, so a list written one per line stays so
          const between = named.length > 1 ? text({ start: rangeOf(named[0])[1], end: rangeOf(named[1])[0] }) : '';
          // shortcut: the named imports are written again, so a comment among them goes; edit around them if one matters
          edits.replace(
            { start: rangeOf(named[0])[0], end: rangeOf(named.at(-1))[1] },
            kept.map((specifier) => text(specifier)).join(/^\s*,\s*$/.test(between) ? between : ', '),
          );
        }
      });
    }

    // `computeSkipPopulate` is given the `SchemaContext` in place of the validator
    const key = { key: { name: 'computeSkipPopulate' } };
    const callbacks = [...root.find(j.ObjectProperty, key).nodes(), ...root.find(j.ObjectMethod, key).nodes()];
    // In source order, as the report lists them
    callbacks
      .sort((a, b) => rangeOf(a)[0] - rangeOf(b)[0])
      .forEach((node) => {
        const held = j.ObjectProperty.check(node) ? node.value : node;
        const value = j.CallExpression.check(held)
          ? held.arguments.find(
              (argument) => j.ArrowFunctionExpression.check(argument) || j.FunctionExpression.check(argument),
            )
          : held;
        const isFunction =
          j.ArrowFunctionExpression.check(value) || j.FunctionExpression.check(value) || j.ObjectMethod.check(value);
        if (isFunction && value.params.length > 0) {
          const note = 'its first parameter is now the `SchemaContext`; check what this callback does with it';
          report({ slug: SCHEMA_CONTEXT, status: 'possible', node, note });
        }
      });
  },
};
