import { transformSource } from '../src/v7/index.ts';

const VALIDATOR = "import validator from '@rjsf/validator-ajv8';\n";
const utils = (...names: string[]) => `import { ${names.join(', ')} } from '@rjsf/utils';\n`;

/** Every standalone schema function's call not rewritten into its method is reported so */
const DEPRECATED = 'flagged standalone-schema-functions-deprecated';

/** Runs signatures on a file, and checks that a second run changes nothing and fixes nothing */
function fix(source: string, file = 'App.tsx') {
  const result = transformSource(source, { file, only: ['signatures'] });
  const again = transformSource(result.output, { file, only: ['signatures'] });
  expect(again.output).toBe(result.output);
  expect(again.entries.filter(({ status }) => status === 'fixed')).toEqual([]);
  return { output: result.output, entries: result.entries.map(({ slug, status }) => `${status} ${slug}`) };
}

/** The line a one-line call in `source` becomes */
const lastLine = (source: string, file?: string) => fix(source, file).output.trimEnd().split('\n').at(-1);

describe('signatures', () => {
  describe('schema functions', () => {
    it.each([
      [
        'retrieveSchema(validator, schema, root, data, undefined, true);',
        'retrieveSchema({ validator }, schema, root, data, true);',
      ],
      [
        'retrieveSchema(validator, schema, root, data, merge, true);',
        'retrieveSchema({ validator, customMergeAllOf: merge }, schema, root, data, true);',
      ],
      [
        'getClosestMatchingOption(validator, root, data, options, 0, "kind", customMergeAllOf);',
        'getClosestMatchingOption({ validator, customMergeAllOf }, root, data, options, 0, "kind");',
      ],
      ['omitExtraData(validator, schema, root, data, undefined);', 'omitExtraData({ validator }, schema, root, data);'],
      ['isSelect(validator, schema, root);', 'isSelect({ validator }, schema, root);'],
      [
        'createSchemaUtils(validator, root, behavior, customMergeAllOf);',
        'createSchemaUtils({ validator, customMergeAllOf, defaultFormStateBehavior: behavior }, root);',
      ],
      [
        'createSchemaUtils(validator, root, {});',
        'createSchemaUtils({ validator, defaultFormStateBehavior: {} }, root);',
      ],
    ])('rewrites %s with a traced validator', (before, after) => {
      const names = before.slice(0, before.indexOf('('));
      const { output, entries } = fix(`${VALIDATOR}${utils(names)}${before}\n`);
      expect(output).toBe(`${VALIDATOR}${utils(names)}${after}\n`);
      // A v6 `omitExtraData()` passes no `fieldState`, which is reported apart
      const omit = names === 'omitExtraData' ? ['possible omit-extra-data-picks-the-option-a-field-shows'] : [];
      // `createSchemaUtils()` is the one that isn't deprecated
      const deprecated = names === 'createSchemaUtils' ? [] : [DEPRECATED];
      expect(entries).toEqual(['fixed schema-functions-take-schema-context', ...deprecated, ...omit]);
    });

    it('traces a validator from customizeValidator() and keeps its name as the value', () => {
      const head = `import { customizeValidator } from '@rjsf/validator-ajv8';\n${utils('isSelect')}const v = customizeValidator();\n`;
      expect(lastLine(`${head}isSelect(v, schema);\n`)).toBe('isSelect({ validator: v }, schema);');
    });

    it.each([
      ['a block', 'if (a) {\n  const v = customizeValidator();\n  isSelect(v, schema);\n}'],
      ['a for loop', 'for (const v = customizeValidator(); ; ) isSelect(v, schema);'],
    ])('traces a validator %s declares where the block uses it', (_, call) => {
      const head = `import { customizeValidator } from '@rjsf/validator-ajv8';\n${utils('isSelect')}`;
      expect(fix(`${head}${call}\n`).output).toContain('isSelect({ validator: v }, schema);');
    });

    it('rewrites a call with more arguments than v7 takes, whatever its first argument', () => {
      expect(lastLine(`${utils('isSelect')}isSelect(this.validator, schema, root, merge);\n`)).toBe(
        'isSelect({ validator: this.validator, customMergeAllOf: merge }, schema, root);',
      );
    });

    it.each([
      [
        'an object with a validator key',
        'const myValidator = { validator: ajv, isValid };\nisSelect(myValidator, s, root, merge);',
      ],
      ['a spread', 'isSelect({ ...base }, s, root, merge);'],
    ])('flags a call with more arguments than v7 takes whose first argument is %s', (_, call) => {
      const source = `${utils('isSelect')}${call}\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged schema-functions-take-schema-context', DEPRECATED],
      });
    });

    it.each([
      ['an object literal', 'isSelect({ validator }, schema, root);'],
      ['a variable holding one', 'const context = { validator };\nisSelect(context, schema, root);'],
      ['a SchemaContext', 'function f(context: SchemaContext) {\n  return isSelect(context, schema, root);\n}'],
    ])('leaves a call alone whose first argument is %s, but for its deprecation', (_, call) => {
      const source = `${VALIDATOR}${utils('isSelect')}${call}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [DEPRECATED] });
    });

    it.each([
      ['a parameter', 'function f(v) {\n  return isSelect(v, schema, root);\n}'],
      [
        'a variable holding an object literal with no validator key',
        'const v = { isValid };\nisSelect(v, schema, root);',
      ],
      ['a call', 'isSelect(registry.schemaUtils.getValidator(), schema);'],
      ['a spread', 'isSelect(...args);'],
      [
        'a parameter that shadows a context',
        'const ctx = { validator };\nfunction f(ctx) {\n  return isSelect(ctx, schema);\n}',
      ],
      [
        'a name declared in two blocks of one function',
        'function f(a) {\n  if (a) {\n    const v = { validator };\n  } else {\n    const v = customizeValidator();\n    isSelect(v, schema, root);\n  }\n}',
      ],
      [
        'a name a block declares, used outside the block',
        'function f(a) {\n  if (a) {\n    const v = { validator };\n  }\n  return isSelect(v, schema, root);\n}',
      ],
      ['an object literal with no validator key', 'isSelect({ isValid }, schema, root, merge);'],
      ['undefined', 'isSelect(undefined, schema, root, merge);'],
    ])('flags a call whose first argument is %s', (_, call) => {
      const source = `${utils('isSelect')}import { customizeValidator } from '@rjsf/validator-ajv8';\n${call}\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged schema-functions-take-schema-context', DEPRECATED],
      });
    });

    it('flags a call whose first argument is a parameter shadowing the traced validator', () => {
      const source = `${VALIDATOR}${utils('isSelect')}const b = { computeSkipPopulate: (validator, s, root) => isSelect(validator, s, root) };\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: [
          'flagged schema-functions-take-schema-context',
          DEPRECATED,
          'possible schema-functions-take-schema-context',
        ],
      });
    });

    it('flags a call in a computeSkipPopulate callback wrapped in a call, and reports the callback', () => {
      const source = `${VALIDATOR}${utils('isSelect')}const b = { computeSkipPopulate: useCallback((validator, s, root) => isSelect(validator, s.items, root, merge), []) };\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: [
          'flagged schema-functions-take-schema-context',
          DEPRECATED,
          'possible schema-functions-take-schema-context',
        ],
      });
    });

    it.each([
      ['an arrow function', 'computeSkipPopulate: (validator, s, root) => '],
      ['a method', 'computeSkipPopulate(validator, s, root) { return '],
    ])(
      'flags a call in %s for computeSkipPopulate passing its first parameter with v6’s customMergeAllOf',
      (_, head) => {
        const close = head.includes('return') ? '; }' : '';
        const source = `${utils('isSelect')}const b = { ${head}isSelect(validator, s.items, root, customMergeAllOf)${close} };\n`;
        const { output, entries } = fix(source, 'a.js');
        expect(output).toBe(source);
        expect(entries).toEqual([
          'flagged schema-functions-take-schema-context',
          DEPRECATED,
          'possible schema-functions-take-schema-context',
        ]);
      },
    );

    it.each([
      ['a default', 'const b = { computeSkipPopulate: (validator = v, s, root) => ', ' };'],
      [
        'a function declared apart',
        'function computeSkipPopulate(validator, s, root) { return ',
        '; }\nconst b = { computeSkipPopulate };',
      ],
      [
        'a variable passed by name',
        'const skip = (validator, s, root) => ',
        ';\nconst b = { computeSkipPopulate: skip };',
      ],
    ])('flags a call passing a computeSkipPopulate callback’s first parameter with %s', (_, head, tail) => {
      const source = `${utils('isSelect')}${head}isSelect(validator, s.items, root, customMergeAllOf)${tail}\n`;
      const { output, entries } = fix(source, 'a.js');
      expect(output).toBe(source);
      expect(entries[0]).toBe('flagged schema-functions-take-schema-context');
    });

    it('leaves a call passing a computeSkipPopulate callback’s first parameter typed SchemaContext', () => {
      const source = `${utils('isSelect')}const b = { computeSkipPopulate: (ctx: SchemaContext, s, root) => isSelect(ctx, s.items, root) };\n`;
      expect(fix(source, 'a.ts')).toEqual({
        output: source,
        entries: [DEPRECATED, 'possible schema-functions-take-schema-context'],
      });
    });

    it('flags a call whose first argument is an inner variable shadowing the traced validator', () => {
      const source = `${VALIDATOR}${utils('isSelect')}function f() {\n  const validator = getContext();\n  return isSelect(validator, s);\n}\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged schema-functions-take-schema-context', DEPRECATED],
      });
    });

    it('leaves a call through a local that shadows the import alone', () => {
      const source = `${utils('getDefaultFormState')}function f(schemaUtils) {\n  const { getDefaultFormState } = schemaUtils;\n  return getDefaultFormState(schema, formData, false);\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it('leaves a function of the same name that isn’t @rjsf/utils’ alone', () => {
      const source = `${VALIDATOR}import { isSelect } from './select';\nisSelect(validator, schema, root, merge);\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it('follows an aliased import', () => {
      const source = `${VALIDATOR}import { retrieveSchema as retrieve } from '@rjsf/utils';\nretrieve(validator, s);\n`;
      expect(lastLine(source)).toBe('retrieve({ validator }, s);');
    });

    it('flags a v6 call with a parenthesized argument, whose parentheses its edits would split', () => {
      const source = `${VALIDATOR}${utils('isSelect')}isSelect(validator, (schema), root, merge);\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged schema-functions-take-schema-context', DEPRECATED],
      });
    });

    it('rewrites a call nested in the arguments of another', () => {
      const source = `${VALIDATOR}${utils('getDefaultFormState', 'retrieveSchema')}getDefaultFormState(validator, retrieveSchema(validator, s, root, data, merge), data, root);\n`;
      expect(lastLine(source)).toBe(
        'getDefaultFormState({ validator }, { schema: retrieveSchema({ validator, customMergeAllOf: merge }, s, root, data), formData: data, rootSchema: root });',
      );
    });

    it('keeps the rewrite of a call nested in an argument that moves into the context', () => {
      const source = `${VALIDATOR}${utils('createSchemaUtils', 'isSelect')}createSchemaUtils(validator, root, { skip: () => isSelect(validator, s, root, merge) });\n`;
      expect(lastLine(source)).toBe(
        'createSchemaUtils({ validator, defaultFormStateBehavior: { skip: () => isSelect({ validator, customMergeAllOf: merge }, s, root) } }, root);',
      );
    });

    it('keeps the rewrite of a type nested in an argument that moves into the context', () => {
      const source = `${VALIDATOR}${utils('retrieveSchema', 'ValidatorType')}retrieveSchema(validator, s, root, data, (v: ValidatorType<D, S, F>) => v);\n`;
      expect(lastLine(source, 'v.ts')).toBe(
        'retrieveSchema({ validator, customMergeAllOf: (v: ValidatorType<S, F>) => v }, s, root, data);',
      );
    });

    it('keeps the rewrite of a type nested in the validator argument', () => {
      const source = `import { createPrecompiledValidator } from '@rjsf/validator-ajv8';\n${utils('isSelect')}isSelect(createPrecompiledValidator<D, S, F>(fns, s).v, s, root, merge);\n`;
      expect(lastLine(source, 'v.ts')).toBe(
        'isSelect({ validator: createPrecompiledValidator<S, F>(fns, s).v, customMergeAllOf: merge }, s, root);',
      );
    });

    it('reports doesSchemaUtilsDiffer() and a computeSkipPopulate callback as possible', () => {
      const source = `${utils('createSchemaUtils')}utils.doesSchemaUtilsDiffer(validator, root);\nutils.doesSchemaUtilsDiffer({ validator }, root);\nconst behavior = { arrayMinItems: { computeSkipPopulate: (validator, schema) => false } };\n`;
      expect(fix(source).entries).toEqual([
        'possible schema-functions-take-schema-context',
        'possible schema-functions-take-schema-context',
      ]);
    });
  });

  describe('a select of constants read through a selector', () => {
    const CONSTANT = 'possible select-of-object-constants-stores-the-constant';

    it.each([
      ['optionsList()', utils('optionsList'), 'optionsList(schema, uiSchema);', [CONSTANT]],
      ['resolveDefaultWidget()', utils('resolveDefaultWidget'), 'resolveDefaultWidget(props);', [CONSTANT]],
      ['an aliased import', "import { optionsList as list } from '@rjsf/utils';\n", 'list(schema);', [CONSTANT]],
      [
        'a function of the same name from elsewhere',
        "import { optionsList } from './options';\n",
        'optionsList(schema);',
        [],
      ],
    ])('reports a call of %s as possible', (_, head, call, expected) => {
      const { output, entries } = fix(`${head}${call}\n`);
      expect(output).toBe(`${head}${call}\n`);
      expect(entries).toEqual(expected);
    });
  });

  describe('omitExtraData() without a fieldState', () => {
    const OMIT = 'possible omit-extra-data-picks-the-option-a-field-shows';

    it('reports a v6 call, which passes none, beside its rewrite', () => {
      const { entries } = fix(`${VALIDATOR}${utils('omitExtraData')}omitExtraData(validator, schema, root, data);\n`);
      expect(entries).toEqual(['fixed schema-functions-take-schema-context', DEPRECATED, OMIT]);
    });

    it.each([
      ['a v7 call without it', 'omitExtraData({ validator }, schema, root, data);', [DEPRECATED, OMIT]],
      ['a v7 call with it', 'omitExtraData({ validator }, schema, root, data, fieldState);', [DEPRECATED]],
    ])('reports %s only where it is missing', (_, call, expected) => {
      expect(fix(`${utils('omitExtraData')}${call}\n`).entries).toEqual(expected);
    });

    it.each([
      ['the registry’s schemaUtils', 'registry.schemaUtils.omitExtraData(schema, data);', [OMIT]],
      ['a destructured schemaUtils', 'schemaUtils.omitExtraData(schema, data);', [OMIT]],
      [
        'what createSchemaUtils() gives',
        'createSchemaUtils({ validator }, schema).omitExtraData(schema, data);',
        [OMIT],
      ],
      [
        'a variable createSchemaUtils() set',
        'const u = createSchemaUtils({ validator }, schema);\nu.omitExtraData(schema, data);',
        [OMIT],
      ],
      ['a SchemaUtils given a fieldState', 'schemaUtils.omitExtraData(schema, data, fieldState);', []],
      ['another object’s method', 'form.omitExtraData(data);', []],
    ])('reports SchemaUtils.omitExtraData() on %s without a fieldState', (_, call, expected) => {
      expect(fix(`${utils('createSchemaUtils')}${call}\n`).entries).toEqual(expected);
    });
  });

  describe('getDefaultFormState()', () => {
    it.each([
      ['getDefaultFormState(validator, schema);', 'getDefaultFormState({ validator }, { schema });'],
      [
        'getDefaultFormState(validator, s, undefined, root, true);',
        'getDefaultFormState({ validator }, { schema: s, rootSchema: root, includeUndefinedValues: true });',
      ],
      [
        "getDefaultFormState(validator, { type: 'string' }, data);",
        "getDefaultFormState({ validator }, { schema: { type: 'string' }, formData: data });",
      ],
      [
        'getDefaultFormState(validator, s, data, root, false, undefined, undefined, true);',
        'getDefaultFormState({ validator }, { schema: s, formData: data, rootSchema: root, initialDefaultsGenerated: true });',
      ],
    ])('rewrites %s', (before, after) => {
      const { output, entries } = fix(`${VALIDATOR}${utils('getDefaultFormState')}${before}\n`);
      expect(output.trimEnd().split('\n').at(-1)).toBe(after);
      expect(entries).toEqual(['fixed get-default-form-state-takes-a-props-object', DEPRECATED]);
    });

    it('flags a call with an untraced first argument and a schema written out second', () => {
      const source = `${utils('getDefaultFormState')}getDefaultFormState(props.validator, { type: 'string' });\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged get-default-form-state-takes-a-props-object', DEPRECATED],
      });
    });

    it('flags a call with an untraced first argument and a schema spread second', () => {
      const source = `${utils('getDefaultFormState')}getDefaultFormState(props.validator, { ...base, type: 'object' });\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged get-default-form-state-takes-a-props-object', DEPRECATED],
      });
    });

    it('leaves a call alone whose second argument is the props object, but for its deprecation', () => {
      const source = `${utils('getDefaultFormState')}getDefaultFormState(context, { schema });\n`;
      expect(fix(source)).toEqual({ output: source, entries: [DEPRECATED] });
    });

    it('flags a call with a traced validator and a spread second argument, which may hold the props', () => {
      const source = `${VALIDATOR}${utils('getDefaultFormState')}getDefaultFormState(validator, { ...state });\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged get-default-form-state-takes-a-props-object', DEPRECATED],
      });
    });

    it('wraps only a traced validator beside the props object, as a half-migrated call has them', () => {
      expect(
        lastLine(`${VALIDATOR}${utils('getDefaultFormState')}getDefaultFormState(validator, { schema, formData });\n`),
      ).toBe('getDefaultFormState({ validator }, { schema, formData });');
    });

    it.each([
      ['{ validator }', ''],
      ['ctx', ''],
      ['validator', VALIDATOR],
    ])('flags a call with %s, the props object second and more arguments than v7 takes', (first, head) => {
      const source = `${head}${utils('getDefaultFormState')}getDefaultFormState(${first}, { schema }, extra);\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged get-default-form-state-takes-a-props-object', DEPRECATED],
      });
    });
  });

  describe('standalone schema functions', () => {
    /** A file that makes a `schemaUtils` from `holder`, then makes `call` */
    const withHolder = (names: string, holder: string, call: string) =>
      `${VALIDATOR}${utils(names)}const schemaUtils = ${holder};\n${call}\n`;

    it.each([
      [
        'a v7 call',
        'createSchemaUtils, retrieveSchema',
        'createSchemaUtils({ validator }, root)',
        'retrieveSchema({ validator }, schema, root, data);',
        'schemaUtils.retrieveSchema(schema, data);',
      ],
      [
        'a v6 call beside a v6 holder',
        'createSchemaUtils, isSelect',
        'createSchemaUtils(validator, root)',
        'isSelect(validator, schema, root);',
        'schemaUtils.isSelect(schema);',
      ],
      [
        'a v6 call whose customMergeAllOf the holder takes too',
        'createSchemaUtils, retrieveSchema',
        'createSchemaUtils(validator, root, undefined, merge)',
        'retrieveSchema(validator, schema, root, data, merge);',
        'schemaUtils.retrieveSchema(schema, data);',
      ],
      [
        'a context held in a variable',
        'createSchemaUtils, isSelect',
        'createSchemaUtils(context, root)',
        'isSelect(context, schema, root);',
        'schemaUtils.isSelect(schema);',
      ],
      [
        'a root schema between other arguments',
        'createSchemaUtils, getFirstMatchingOption',
        'createSchemaUtils({ validator }, root)',
        "getFirstMatchingOption({ validator }, data, options, root, 'kind');",
        "schemaUtils.getFirstMatchingOption(data, options, 'kind');",
      ],
      [
        'a root schema last',
        'createSchemaUtils, isFilesArray',
        'createSchemaUtils({ validator }, root)',
        'isFilesArray({ validator }, schema, uiSchema, root);',
        'schemaUtils.isFilesArray(schema, uiSchema);',
      ],
      [
        'a v7 getDefaultFormState()',
        'createSchemaUtils, getDefaultFormState',
        'createSchemaUtils({ validator }, root)',
        'getDefaultFormState({ validator }, { schema, formData: data, rootSchema: root, includeUndefinedValues: true });',
        'schemaUtils.getDefaultFormState(schema, data, true);',
      ],
      [
        'a v7 getDefaultFormState() that skips a prop',
        'createSchemaUtils, getDefaultFormState',
        'createSchemaUtils({ validator }, root)',
        'getDefaultFormState({ validator }, { schema, rootSchema: root, uiSchema });',
        'schemaUtils.getDefaultFormState(schema, undefined, undefined, undefined, uiSchema);',
      ],
      [
        'a v6 getDefaultFormState()',
        'createSchemaUtils, getDefaultFormState',
        'createSchemaUtils(validator, root)',
        'getDefaultFormState(validator, schema, data, root, false, undefined, undefined, true);',
        'schemaUtils.getDefaultFormState(schema, data, false, true);',
      ],
    ])(
      'rewrites %s into the method of a createSchemaUtils() result given the same',
      (_, names, holder, call, method) => {
        const source = withHolder(names, holder, call).replace(
          'const schemaUtils',
          'const context = { validator };\nconst schemaUtils',
        );
        const { output, entries } = fix(source);
        expect(output.trimEnd().split('\n').at(-1)).toBe(method);
        expect(entries).toContain('fixed standalone-schema-functions-deprecated');
        expect(entries).not.toContain(DEPRECATED);
        // The function's import is no longer used, so it goes
        expect(output).toContain("import { createSchemaUtils } from '@rjsf/utils';");
      },
    );

    it.each([
      ['getDefaultFormState', 'getDefaultFormState({ validator }, { schema, formData: data, rootSchema: root })', true],
      ['getFromSchema', 'getFromSchema({ validator }, root, schema, path, fallback)', true],
      ['omitExtraData', 'omitExtraData({ validator }, schema, root, data, fieldState)', true],
      ['sanitizeDataForNewSchema', 'sanitizeDataForNewSchema({ validator }, root, next, previous, data)', true],
      ['retrieveSchema', 'retrieveSchema({ validator }, schema, root, data)', false],
    ])(
      'notes on a rewritten %s whether its method returns the data type createSchemaUtils() was given',
      (name, call, notes) => {
        const source = withHolder(
          `createSchemaUtils, ${name}`,
          'createSchemaUtils({ validator }, root)',
          `const d = ${call};`,
        );
        const fixed = transformSource(source, { file: 'App.tsx', only: ['signatures'] }).entries.find(
          ({ slug, status }) => slug === 'standalone-schema-functions-deprecated' && status === 'fixed',
        );
        expect(fixed).toBeDefined();
        expect(fixed?.note?.includes('`unknown` without one') ?? false).toBe(notes);
      },
    );

    it.each([
      ['another root schema', 'createSchemaUtils({ validator }, root)', 'isSelect({ validator }, schema, other);'],
      ['another context', 'createSchemaUtils({ validator }, root)', 'isSelect({ validator: v }, schema, root);'],
      [
        'a customMergeAllOf the holder doesn’t take',
        'createSchemaUtils({ validator }, root)',
        'isSelect({ validator, customMergeAllOf }, schema, root);',
      ],
      [
        'a context that sets a key to something other than a name',
        'createSchemaUtils({ validator: props.validator }, root)',
        'isSelect({ validator: props.validator }, schema, root);',
      ],
      [
        'a holder declared after it',
        'createSchemaUtils({ validator }, root)',
        'isSelect({ validator }, schema, root);',
        true,
      ],
    ])('reports a call as deprecated beside %s', (_, holder, call, after = false) => {
      const source = after
        ? `${VALIDATOR}${utils('createSchemaUtils, isSelect')}${call}\nconst schemaUtils = ${holder};\n`
        : withHolder('createSchemaUtils, isSelect', holder, call);
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([DEPRECATED]);
    });

    it('reports a call as deprecated where its root schema is another binding of the same name', () => {
      const source = withHolder(
        'createSchemaUtils, isSelect',
        'createSchemaUtils({ validator }, root)',
        'function f(root) {\n  return isSelect({ validator }, schema, root);\n}',
      );
      expect(fix(source)).toEqual({ output: source, entries: [DEPRECATED] });
    });

    it.each([
      ['its root schema', 'let root = a;\n', 'root = b;\nisSelect({ validator }, schema, root);'],
      [
        'its context',
        'let context = { validator };\n',
        'context = { validator, customMergeAllOf };\nisSelect(context, schema, root);',
      ],
      ['a global root schema', '', 'root = b;\nisSelect({ validator }, schema, root);'],
      ['its root schema by a for…of', 'let root;\n', 'for (root of roots) { isSelect({ validator }, schema, root); }'],
      [
        'a key of its context',
        'const context = { validator };\n',
        'context.customMergeAllOf = merge;\nisSelect(context, schema, root);',
      ],
      [
        'a key of its context, by Object.assign()',
        'const context = { validator };\n',
        'Object.assign(context, { customMergeAllOf });\nisSelect(context, schema, root);',
      ],
      [
        'a key of its context, by delete',
        'const context = { validator, customMergeAllOf };\n',
        'delete context.customMergeAllOf;\nisSelect(context, schema, root);',
      ],
    ])('reports a call as deprecated where %s is reassigned after the holder takes it', (_, before, call) => {
      const holder = call.includes('(context')
        ? 'createSchemaUtils(context, root)'
        : 'createSchemaUtils({ validator }, root)';
      const source = withHolder('createSchemaUtils, isSelect', holder, call).replace(
        'const schemaUtils',
        `${before}const schemaUtils`,
      );
      expect(fix(source)).toEqual({ output: source, entries: [DEPRECATED] });
    });

    it.each([
      ['retrieveSchema', 'retrieveSchema({ validator }, schema, root, item);'],
      ['getFirstMatchingOption', 'getFirstMatchingOption({ validator }, item, options, root);'],
      ['getDefaultFormState', 'getDefaultFormState({ validator }, { schema, formData: item, rootSchema: root });'],
      ['getDefaultFormState, v6', 'getDefaultFormState(validator, schema, item, root);'],
      ['getDefaultFormState, uiSchema', 'getDefaultFormState({ validator }, { schema, rootSchema: root, uiSchema });'],
      ['isFilesArray', 'isFilesArray({ validator }, schema, uiSchema, root);'],
    ])(
      'reports %s passing data as deprecated beside a holder given type arguments, which types that data',
      (names, call) => {
        const source = withHolder(
          `createSchemaUtils, ${names.split(',')[0]}`,
          'createSchemaUtils<MyData>({ validator }, root)',
          call,
        );
        const { output, entries } = fix(source, 'a.ts');
        expect(output).not.toContain('schemaUtils.');
        expect(entries).toContain(DEPRECATED);
      },
    );

    it('says why a call passing data isn’t rewritten onto a holder that types it', () => {
      const source = withHolder(
        'createSchemaUtils, retrieveSchema',
        'createSchemaUtils<MyData>({ validator }, root)',
        'retrieveSchema({ validator }, schema, root, item);',
      );
      const { entries } = transformSource(source, { file: 'a.ts', only: ['signatures'] });
      expect(entries.map(({ note }) => note)).toEqual([
        '`schemaUtils.retrieveSchema()` takes its `T` from the type `schemaUtils` was given, not from what this call passes',
      ]);
    });

    it('treats a holder whose type annotation gives it its data type as given type arguments', () => {
      const source = withHolder(
        'createSchemaUtils, retrieveSchema, type SchemaUtilsType',
        'createSchemaUtils({ validator }, root)',
        'retrieveSchema({ validator }, schema, root, item);',
      ).replace('const schemaUtils =', 'const schemaUtils: SchemaUtilsType<MyData> =');
      expect(fix(source, 'a.ts')).toEqual({ output: source, entries: [DEPRECATED] });
    });

    it.each([
      [
        'annotated `SchemaUtilsType` without type arguments',
        'createSchemaUtils({ validator }, root)',
        ': SchemaUtilsType',
      ],
      ['given `unknown` for its data type', 'createSchemaUtils<unknown, MySchema>({ validator }, root)', ''],
      ['given `any` for its data type', 'createSchemaUtils<any>({ validator }, root)', ''],
      [
        'annotated with `unknown` for its data type',
        'createSchemaUtils({ validator }, root)',
        ': SchemaUtilsType<unknown, MySchema>',
      ],
    ])('rewrites a call passing data onto a holder %s, whose data type is still open', (_, holder, annotation) => {
      const source = withHolder(
        'createSchemaUtils, retrieveSchema, type SchemaUtilsType',
        holder,
        'retrieveSchema({ validator }, schema, root, item);',
      ).replace('const schemaUtils =', `const schemaUtils${annotation} =`);
      expect(fix(source, 'a.ts').output.trimEnd().split('\n').at(-1)).toBe('schemaUtils.retrieveSchema(schema, item);');
    });

    it('rewrites a call passing data onto a holder without type arguments beside one with them', () => {
      const source = withHolder(
        'createSchemaUtils, retrieveSchema',
        'createSchemaUtils<MyData>({ validator }, root);\nconst plainUtils = createSchemaUtils({ validator }, root)',
        'retrieveSchema({ validator }, schema, root, item);',
      );
      expect(fix(source, 'a.ts').output.trimEnd().split('\n').at(-1)).toBe('plainUtils.retrieveSchema(schema, item);');
    });

    it.each([
      ['passing no data', 'retrieveSchema({ validator }, schema, root);', 'schemaUtils.retrieveSchema(schema);'],
      [
        'passing undefined',
        'retrieveSchema({ validator }, schema, root, undefined, 1);',
        'schemaUtils.retrieveSchema(schema, undefined, 1);',
      ],
      ['taking no data', 'isSelect({ validator }, schema, root);', 'schemaUtils.isSelect(schema);'],
    ])('still rewrites a call %s beside a holder given type arguments', (_, call, method) => {
      const name = call.slice(0, call.indexOf('('));
      const source = withHolder(`createSchemaUtils, ${name}`, 'createSchemaUtils<MyData>({ validator }, root)', call);
      expect(fix(source, 'a.ts').output.trimEnd().split('\n').at(-1)).toBe(method);
    });

    it('reports a call with type arguments as deprecated, which the method doesn’t take', () => {
      const source = withHolder(
        'createSchemaUtils, retrieveSchema',
        'createSchemaUtils({ validator }, root)',
        'retrieveSchema<MyData>({ validator }, schema, root, data);',
      );
      expect(fix(source)).toEqual({ output: source, entries: [DEPRECATED] });
    });

    it('rewrites a half-migrated getDefaultFormState() in one run', () => {
      const { output, entries } = fix(
        withHolder(
          'createSchemaUtils, getDefaultFormState',
          'createSchemaUtils({ validator }, root)',
          'getDefaultFormState(validator, { schema, rootSchema: root });',
        ),
      );
      expect(output.trimEnd().split('\n').at(-1)).toBe('schemaUtils.getDefaultFormState(schema);');
      expect(entries).toEqual([
        'fixed standalone-schema-functions-deprecated',
        'fixed get-default-form-state-takes-a-props-object',
      ]);
    });

    it('reports a call as deprecated beside a holder held in a `let`', () => {
      const source = withHolder(
        'createSchemaUtils, isSelect',
        'createSchemaUtils({ validator }, root)',
        'isSelect({ validator }, schema, root);',
      ).replace('const schemaUtils', 'let schemaUtils');
      expect(fix(source)).toEqual({ output: source, entries: [DEPRECATED] });
    });

    it('rewrites a v6 call it can’t match as before, and reports it as deprecated', () => {
      const source = `${VALIDATOR}${utils('isSelect')}isSelect(validator, schema, root);\n`;
      expect(fix(source).entries).toEqual(['fixed schema-functions-take-schema-context', DEPRECATED]);
    });

    it('keeps the import where a call of it is left', () => {
      const source = withHolder(
        'createSchemaUtils, isSelect',
        'createSchemaUtils({ validator }, root)',
        'isSelect({ validator }, schema, root);\nisSelect({ validator }, schema, other);',
      );
      const { output } = fix(source);
      expect(output).toContain("import { createSchemaUtils, isSelect } from '@rjsf/utils';");
      expect(output).toContain('schemaUtils.isSelect(schema);\nisSelect({ validator }, schema, other);');
    });

    it('keeps an import written one name per line so', () => {
      const source = withHolder(
        'createSchemaUtils, isSelect',
        'createSchemaUtils({ validator }, root)',
        'isSelect({ validator }, schema, root);',
      ).replace('{ createSchemaUtils, isSelect }', '{\n  createSchemaUtils,\n  isSelect,\n  retrieveSchema,\n}');
      expect(fix(source).output).toContain("import {\n  createSchemaUtils,\n  retrieveSchema,\n} from '@rjsf/utils';");
    });

    it('drops every argument of a call written over lines with a trailing comma', () => {
      const source = withHolder(
        'createSchemaUtils, sanitizeDataForNewSchema',
        'createSchemaUtils({ validator }, root)',
        'sanitizeDataForNewSchema(\n  { validator },\n  root,\n);',
      );
      expect(fix(source).output).toContain('schemaUtils.sanitizeDataForNewSchema();\n');
    });

    it('removes the import where only a method or property key shares its name', () => {
      const source = withHolder(
        'createSchemaUtils, isSelect',
        'createSchemaUtils({ validator }, root)',
        'isSelect({ validator }, schema, root);\nconst o = { isSelect() {} };\nclass C { isSelect = 1; }',
      );
      expect(fix(source).output).toContain("import { createSchemaUtils } from '@rjsf/utils';");
    });

    it('removes the import declaration that held only the rewritten functions', () => {
      const source = `${VALIDATOR}import { createSchemaUtils } from '@rjsf/utils';\nimport { isSelect } from '@rjsf/utils';\nconst schemaUtils = createSchemaUtils({ validator }, root);\nisSelect({ validator }, schema, root);\n`;
      expect(fix(source).output).toBe(
        `${VALIDATOR}import { createSchemaUtils } from '@rjsf/utils';\nconst schemaUtils = createSchemaUtils({ validator }, root);\nschemaUtils.isSelect(schema);\n`,
      );
    });
  });

  describe('getChakra()', () => {
    const CHAKRA = "import { getChakra } from '@rjsf/chakra-ui';\nimport { getUiOptions } from '@rjsf/utils';\n";

    it.each([
      ['getChakra(uiSchema);', 'flagged'],
      ['getChakra(props.uiSchema);', 'flagged'],
      ['getChakra({ uiSchema });', 'flagged'],
      ["getChakra({ 'ui:options': { chakra } });", 'flagged'],
      ['getChakra(schemaUi);', 'possible'],
    ])('reports %s, whose argument may be a uiSchema, as %s', (call, status) => {
      const source = `${CHAKRA}${call}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`${status} chakra-ui-get-chakra-takes-options`] });
    });

    it.each([
      'getChakra();',
      'getChakra(options);',
      'getChakra(props.options);',
      'getChakra({ chakra: { color: "red" } });',
      'getChakra(getUiOptions(uiSchema, registry.globalUiOptions));',
    ])('leaves %s alone, which passes the options', (call) => {
      const source = `${CHAKRA}${call}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it('leaves a getChakra() that isn’t the theme’s alone', () => {
      const source =
        "import { getChakra } from './chakra';\nimport { getUiOptions } from '@rjsf/utils';\ngetChakra(uiSchema);\n";
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });
  });

  describe('createPrecompiledValidator()', () => {
    const head = "import { createPrecompiledValidator } from '@rjsf/validator-ajv8';\n";

    it.each([
      [
        'createPrecompiledValidator(fns, schema, localizer, true);',
        'createPrecompiledValidator(fns, schema, { localizer, suppressDuplicateFiltering: true });',
      ],
      [
        "createPrecompiledValidator(fns, schema, undefined, 'all');",
        "createPrecompiledValidator(fns, schema, { suppressDuplicateFiltering: 'all' });",
      ],
      [
        'createPrecompiledValidator(fns, schema, (errors) => {});',
        'createPrecompiledValidator(fns, schema, { localizer: (errors) => {} });',
      ],
      ['createPrecompiledValidator(fns, schema, undefined);', 'createPrecompiledValidator(fns, schema);'],
      [
        'createPrecompiledValidator(fns, schema, null, true);',
        'createPrecompiledValidator(fns, schema, { suppressDuplicateFiltering: true });',
      ],
    ])('rewrites %s', (before, after) => {
      const { output, entries } = fix(`${head}${before}\n`);
      expect(output).toBe(`${head}${after}\n`);
      expect(entries).toEqual(['fixed precompiled-validator-takes-an-options-object']);
    });

    it('reports one entry for a call whose options and data type are both rewritten', () => {
      expect(
        fix(`${head}createPrecompiledValidator<D, S, F>(fns, schema, localizer, true);\n`, 'v.ts').entries,
      ).toEqual(['fixed precompiled-validator-takes-an-options-object']);
    });

    it('flags a parenthesized argument, whose parentheses its edits would split', () => {
      const { entries } = transformSource(`${head}createPrecompiledValidator(fns, schema, (localize), true);\n`, {
        file: 'App.tsx',
        only: ['signatures'],
      });
      expect(entries.map(({ status, note }) => `${status} ${note}`)).toEqual([
        'flagged the third argument is now an options object; drop the parentheses around its arguments and run again',
      ]);
    });

    it('reports each of two calls on one line', () => {
      expect(
        fix(
          `${head}const a = createPrecompiledValidator(fns, s, localizer, true); const b = createPrecompiledValidator<D, S, F>(fns, s);\n`,
          'v.ts',
        ).entries,
      ).toEqual([
        'fixed precompiled-validator-takes-an-options-object',
        'fixed precompiled-validator-takes-an-options-object',
      ]);
    });

    it('flags a third argument that may be a localizer or the options', () => {
      expect(fix(`${head}createPrecompiledValidator(fns, schema, localize);\n`).entries).toEqual([
        'flagged precompiled-validator-takes-an-options-object',
      ]);
    });

    it('leaves the options object alone', () => {
      const source = `${head}createPrecompiledValidator(fns, schema, { localizer });\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });
  });

  describe('type arguments', () => {
    it.each([
      [
        "import type { ValidatorType } from '@rjsf/utils';\nlet v: ValidatorType<D, S, F>;",
        'let v: ValidatorType<S, F>;',
      ],
      [
        "import type { UiSchemaDefinitions } from '@rjsf/utils';\nlet d: UiSchemaDefinitions<D, RJSFSchema, C>;",
        'let d: UiSchemaDefinitions<RJSFSchema, C>;',
      ],
      [
        "import { customizeValidator } from '@rjsf/validator-ajv8';\nconst v = customizeValidator<D, S, F>();",
        'const v = customizeValidator<S, F>();',
      ],
      [
        "import type { ValidatorType } from '@rjsf/utils';\nclass V implements ValidatorType<D, S, F> {}",
        'class V implements ValidatorType<S, F> {}',
      ],
      [
        "import type { UiSchemaDefinitions } from '@rjsf/utils';\ninterface I extends UiSchemaDefinitions<D, S, F> {}",
        'interface I extends UiSchemaDefinitions<S, F> {}',
      ],
    ])('drops the data type of three', (before, after) => {
      expect(lastLine(`${before}\n`, 'types.ts')).toBe(after);
    });

    it('reports type arguments in source order', () => {
      const source =
        "import type { ValidatorType } from '@rjsf/utils';\nlet v: ValidatorType<D, S, F>;\nclass V implements ValidatorType<D, S, F> {}\nlet w: ValidatorType<D, S, F>;\n";
      const { entries } = transformSource(source, { file: 'types.ts', only: ['signatures'] });
      expect(entries.map(({ line }) => line)).toEqual([2, 3, 4]);
    });

    it('leaves two alone, as v7’s schema and context types', () => {
      const source = "import type { ValidatorType } from '@rjsf/utils';\nlet v: ValidatorType<S, F>;\n";
      expect(fix(source, 'types.ts')).toEqual({ output: source, entries: [] });
    });

    it('flags one, which may be the form data type or the schema type', () => {
      const source =
        "import { customizeValidator } from '@rjsf/validator-ajv8';\nconst v = customizeValidator<MyData>();\n";
      expect(fix(source, 'types.ts')).toEqual({
        output: source,
        entries: ['flagged validator-type-takes-schema-type-first'],
      });
    });

    it('drops the type argument of rawValidation() on a traced validator only', () => {
      const source = `${VALIDATOR}validator.rawValidation<ErrorObject>(schema, data);\nother.rawValidation<ErrorObject>(schema, data);\n`;
      expect(fix(source, 'raw.ts')).toEqual({
        output: `${VALIDATOR}validator.rawValidation(schema, data);\nother.rawValidation<ErrorObject>(schema, data);\n`,
        entries: [
          'fixed raw-validation-returns-validator-error-type',
          'possible raw-validation-returns-validator-error-type',
        ],
      });
    });
  });

  describe('SchemaExamples', () => {
    const head = "import { SchemaExamples } from '@rjsf/core';\n";

    it.each([
      ['<div>{SchemaExamples({ id, schema })}</div>;', '<div><SchemaExamples id={id} schema={schema} /></div>;'],
      [
        'const E = () => SchemaExamples({ id: inputId, ...rest, });',
        'const E = () => <SchemaExamples id={inputId} {...rest} />;',
      ],
      ['function E() { return SchemaExamples({}); }', 'function E() { return <SchemaExamples />; }'],
      ['const E = () => SchemaExamples<S>({ id });', 'const E = () => <SchemaExamples<S> id={id} />;'],
      ['<div>{/* note */ SchemaExamples({ id })}</div>;', '<div>{/* note */ <SchemaExamples id={id} />}</div>;'],
    ])('renders %s as an element', (before, after) => {
      const { output, entries } = fix(`${head}${before}\n`);
      expect(output).toBe(`${head}${after}\n`);
      expect(entries).toEqual(['fixed schema-examples-is-a-memo-component']);
    });

    it.each([
      ['a file that can’t hold JSX', 'const E = () => SchemaExamples({ id, schema });', 'template.ts'],
      ['a .js file that holds no JSX yet', 'const E = () => SchemaExamples({ id, schema });', 'template.js'],
      ['an argument that isn’t an object literal', 'const E = () => SchemaExamples(props);', 'App.tsx'],
      [
        'an object holding a comment',
        'const E = () => SchemaExamples({\n  id,\n  // why\n  schema: s,\n});',
        'App.tsx',
      ],
      ['a parenthesized value', 'const E = () => SchemaExamples({ id: (x as string) });', 'App.tsx'],
      ['a comment before the object', 'const E = () => SchemaExamples(/* why */ { id });', 'App.tsx'],
      ['a comment after the object', 'const E = () => SchemaExamples({ id } /* why */);', 'App.tsx'],
      ['a variable, which an element always makes truthy', 'const e = SchemaExamples({ id });', 'App.tsx'],
      ['an array, where an element has no key', 'const a = [<input key="i" />, SchemaExamples({ id })];', 'App.tsx'],
      ['a ternary branch', 'const e = () => (c ? SchemaExamples({ id }) : null);', 'App.tsx'],
      ['an attribute', '<X content={SchemaExamples({ id })} />;', 'App.tsx'],
      [
        'a .map() callback, where an element has no key',
        '<div>{ids.map((id) => SchemaExamples({ id }))}</div>;',
        'App.tsx',
      ],
      ['a callback that returns it', 'useMemo(() => { return SchemaExamples({ id }); }, [id]);', 'App.tsx'],
      ['a helper whose result may be tested', 'function examples() { return SchemaExamples({ id }); }', 'App.tsx'],
    ])('flags a call in %s', (_, call, file) => {
      expect(fix(`${head}${call}\n`, file).entries).toEqual(['flagged schema-examples-is-a-memo-component']);
    });

    it('renders a call under each name it is imported as', () => {
      const source = `import { SchemaExamples as Examples } from '@rjsf/core';\n${head}const A = () => Examples({ id });\nconst B = () => SchemaExamples({ id });\n`;
      expect(fix(source).output).toBe(
        `import { SchemaExamples as Examples } from '@rjsf/core';\n${head}const A = () => <Examples id={id} />;\nconst B = () => <SchemaExamples id={id} />;\n`,
      );
    });

    it('renders a call returned by a default-exported function, which is a component', () => {
      expect(fix(`${head}export default function ({ id }) { return SchemaExamples({ id }); }\n`).output).toContain(
        'return <SchemaExamples id={id} />;',
      );
    });

    it('renders a call in a .js file that already holds JSX', () => {
      const { output } = fix(
        `${head}export default () => <div>{SchemaExamples({ id, schema })}</div>;\n`,
        'Template.js',
      );
      expect(output).toContain('<div><SchemaExamples id={id} schema={schema} /></div>');
    });

    it('flags a call through a lowercase alias, which JSX would take for an HTML element', () => {
      const source = "import { SchemaExamples as examples } from '@rjsf/core';\nconst E = () => examples({ id });\n";
      expect(fix(source)).toEqual({ output: source, entries: ['flagged schema-examples-is-a-memo-component'] });
    });
  });

  it('flags mergeObjects() with a first argument that may be nullish, and shouldRenderOptionalField() without a field path', () => {
    const source = `${utils('mergeObjects', 'shouldRenderOptionalField')}mergeObjects(a, b);\nmergeObjects(a ?? {}, b);\nmergeObjects({}, b);\nshouldRenderOptionalField(registry, schema, required, uiSchema);\nshouldRenderOptionalField(registry, schema, required, uiSchema, fieldPath);\n`;
    expect(fix(source).entries).toEqual([
      'flagged merge-objects-requires-object-first-argument',
      'flagged should-render-optional-field-takes-a-field-path',
    ]);
  });
});

describe('report lines', () => {
  it('gives a later transform’s lines in the source as given, after an earlier one removed a line above', () => {
    const source =
      "import Form from '@rjsf/core';\nimport { mergeObjects } from '@rjsf/utils';\nconst a = <Form\n  schema={s}\n  liveValidate={false}\n  validator={v}\n/>;\nmergeObjects(x, y);\n";
    const { entries } = transformSource(source, { file: 'App.tsx' });
    expect(entries.map(({ transform, line }) => `${transform} ${line}`)).toEqual(['form-props 5', 'signatures 8']);
  });

  it('gives a later transform’s line from its node, after an earlier one joined its line to the one above', () => {
    const source =
      "import Form from '@rjsf/core';\nimport { mergeObjects } from '@rjsf/utils';\nconst a = <Form\n  liveValidate={false}\n  liveOmit={false} onChange={() => mergeObjects(x, y)}\n/>;\n";
    const { entries } = transformSource(source, { file: 'App.tsx' });
    expect(entries.map(({ transform, line }) => `${transform} ${line}`)).toEqual([
      'form-props 4',
      'form-props 5',
      'signatures 5',
    ]);
  });

  it('orders entries by line across transforms', () => {
    const source =
      "import Form from '@rjsf/core';\nimport { mergeObjects } from '@rjsf/utils';\nmergeObjects(x, y);\nconst a = <Form liveValidate={false} />;\n";
    const { entries } = transformSource(source, { file: 'App.tsx' });
    expect(entries.map(({ transform, line }) => `${transform} ${line}`)).toEqual(['signatures 3', 'form-props 4']);
  });

  it.each([
    ['a lone \\r', '\r'],
    ['a U+2028 in a string', '\n', "const t = '\u2028';\n"],
  ])('counts lines as the parser does in a file with %s', (_, eol, extra = '') => {
    const source = `import Form from '@rjsf/core';${eol}import { mergeObjects } from '@rjsf/utils';${eol}${extra}const a = <Form${eol}  liveValidate={false}${eol}/>;${eol}mergeObjects(x, y);${eol}`;
    const { entries } = transformSource(source, { file: 'App.tsx' });
    const [formProps, signatures] = entries.map(({ line }) => line);
    expect(signatures - formProps).toBe(2);
  });
});
