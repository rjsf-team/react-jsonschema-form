import { transformSource } from '../src/v7/index.ts';

const VALIDATOR = "import validator from '@rjsf/validator-ajv8';\n";
const utils = (...names: string[]) => `import { ${names.join(', ')} } from '@rjsf/utils';\n`;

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
      expect(entries).toEqual(['fixed schema-functions-take-schema-context']);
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
      ['an object literal', 'isSelect({ validator }, schema, root);'],
      ['a variable holding one', 'const context = { validator };\nisSelect(context, schema, root);'],
      ['a SchemaContext', 'function f(context: SchemaContext) {\n  return isSelect(context, schema, root);\n}'],
    ])('leaves a call alone whose first argument is %s', (_, call) => {
      const source = `${VALIDATOR}${utils('isSelect')}${call}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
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
      expect(fix(source)).toEqual({ output: source, entries: ['flagged schema-functions-take-schema-context'] });
    });

    it('flags a call whose first argument is a parameter shadowing the traced validator', () => {
      const source = `${VALIDATOR}${utils('isSelect')}const b = { computeSkipPopulate: (validator, s, root) => isSelect(validator, s, root) };\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['flagged schema-functions-take-schema-context', 'possible schema-functions-take-schema-context'],
      });
    });

    it('flags a call whose first argument is an inner variable shadowing the traced validator', () => {
      const source = `${VALIDATOR}${utils('isSelect')}function f() {\n  const validator = getContext();\n  return isSelect(validator, s);\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: ['flagged schema-functions-take-schema-context'] });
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
      expect(fix(source)).toEqual({ output: source, entries: ['flagged schema-functions-take-schema-context'] });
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
      expect(entries).toEqual(['fixed get-default-form-state-takes-a-props-object']);
    });

    it('flags a call with an untraced first argument and a schema written out second', () => {
      const source = `${utils('getDefaultFormState')}getDefaultFormState(props.validator, { type: 'string' });\n`;
      expect(fix(source)).toEqual({ output: source, entries: ['flagged get-default-form-state-takes-a-props-object'] });
    });

    it('flags a call with an untraced first argument and a schema spread second', () => {
      const source = `${utils('getDefaultFormState')}getDefaultFormState(props.validator, { ...base, type: 'object' });\n`;
      expect(fix(source)).toEqual({ output: source, entries: ['flagged get-default-form-state-takes-a-props-object'] });
    });

    it('leaves a call alone whose second argument is the props object', () => {
      const source = `${utils('getDefaultFormState')}getDefaultFormState(context, { schema });\n`;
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
      ['const e = SchemaExamples({ id: inputId, ...rest, });', 'const e = <SchemaExamples id={inputId} {...rest} />;'],
      ['const e = SchemaExamples({});', 'const e = <SchemaExamples />;'],
      ['const e = SchemaExamples<S>({ id });', 'const e = <SchemaExamples<S> id={id} />;'],
      ['<div>{/* note */ SchemaExamples({ id })}</div>;', '<div>{/* note */ <SchemaExamples id={id} />}</div>;'],
    ])('renders %s as an element', (before, after) => {
      const { output, entries } = fix(`${head}${before}\n`);
      expect(output).toBe(`${head}${after}\n`);
      expect(entries).toEqual(['fixed schema-examples-is-a-memo-component']);
    });

    it.each([
      ['a file that can’t hold JSX', 'SchemaExamples({ id, schema });', 'template.ts'],
      ['an argument that isn’t an object literal', 'SchemaExamples(props);', 'App.tsx'],
      ['an object holding a comment', 'SchemaExamples({\n  id,\n  // why\n  schema: s,\n});', 'App.tsx'],
      ['a parenthesized value', 'SchemaExamples({ id: (x as string) });', 'App.tsx'],
      ['a comment before the object', 'SchemaExamples(/* why */ { id });', 'App.tsx'],
      ['a comment after the object', 'SchemaExamples({ id } /* why */);', 'App.tsx'],
    ])('flags a call in %s', (_, call, file) => {
      expect(fix(`${head}${call}\n`, file).entries).toEqual(['flagged schema-examples-is-a-memo-component']);
    });

    it('renders a call under each name it is imported as', () => {
      const source = `import { SchemaExamples as Examples } from '@rjsf/core';\n${head}const a = Examples({ id });\nconst b = SchemaExamples({ id });\n`;
      expect(fix(source).output).toBe(
        `import { SchemaExamples as Examples } from '@rjsf/core';\n${head}const a = <Examples id={id} />;\nconst b = <SchemaExamples id={id} />;\n`,
      );
    });

    it('flags a call through a lowercase alias, which JSX would take for an HTML element', () => {
      const source = "import { SchemaExamples as examples } from '@rjsf/core';\nconst e = examples({ id });\n";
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
