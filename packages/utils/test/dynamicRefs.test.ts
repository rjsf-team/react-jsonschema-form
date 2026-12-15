import {
  createRootSchemaGuard,
  createSchemaUtils,
  definitionRefs,
  getValidationSchemas,
  ID_KEY,
  JSON_SCHEMA_DRAFT_2019_09,
  JSON_SCHEMA_DRAFT_2020_12,
  renderedOptionsUiSchema,
  resolveUiSchema,
  schemaKey,
} from '../src/index.ts';
import type { RJSFSchema, SchemaUtilsType, UiSchema, ValidatorType } from '../src/index.ts';
import getTestValidator from './testUtils/getTestValidator.ts';

/** The schema of #5988: a node whose child is a node */
const RECURSIVE: RJSFSchema = {
  $schema: JSON_SCHEMA_DRAFT_2019_09,
  $recursiveAnchor: true,
  type: 'object',
  properties: { name: { type: 'string', title: 'Name', default: 'unnamed' }, child: { $recursiveRef: '#' } },
};
const RECURSIVE_READ: RJSFSchema = {
  $schema: JSON_SCHEMA_DRAFT_2019_09,
  type: 'object',
  properties: { name: { type: 'string', title: 'Name', default: 'unnamed' }, child: { $ref: '#' } },
};

/** A tree one property reaches through an extension of it and another reaches as it is */
const TWO_PATHS: RJSFSchema = {
  $schema: JSON_SCHEMA_DRAFT_2020_12,
  type: 'object',
  properties: { a: { $ref: 'https://example.com/strict' }, b: { $ref: 'https://example.com/tree' } },
  $defs: {
    tree: {
      $id: 'https://example.com/tree',
      $dynamicAnchor: 'node',
      type: 'object',
      properties: { name: { type: 'string' }, kids: { type: 'array', items: { $dynamicRef: '#node' } } },
    },
    strict: {
      $id: 'https://example.com/strict',
      $dynamicAnchor: 'node',
      $ref: 'tree',
      properties: { extra: { type: 'number', default: 7 } },
    },
  },
};

describe('a root schema holding neither `$recursiveRef` nor `$dynamicRef`', () => {
  it.each([[null], [true], ['x'], [5]])('is read as the value it is when it is %j, no schema at all', (root) => {
    const rootSchema: RJSFSchema = JSON.parse(JSON.stringify(root));
    const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, rootSchema);
    expect(schemaUtils.getRootSchema()).toBe(rootSchema);
    expect(schemaUtils.retrieveSchema(rootSchema)).toEqual({});
    expect(schemaUtils.allowsAdditionalProperties({ type: 'object' })).toBe(false);
  });

  it.each([
    ['names its subschema to a `$ref` under draft 2020-12, as an `$anchor` does', JSON_SCHEMA_DRAFT_2020_12, true],
    ['is no keyword of draft 2019-09', JSON_SCHEMA_DRAFT_2019_09, false],
  ])('a `$dynamicAnchor` %s', (_, $schema, named) => {
    const schema: RJSFSchema = {
      $schema,
      type: 'object',
      properties: { a: { $ref: '#node' } },
      $defs: { node: { $dynamicAnchor: 'node', type: 'string' } },
    };
    const schemaUtils = createSchemaUtils({ validator: getTestValidator({}) }, schema);
    expect(schemaUtils.getRootSchema()).toBe(schema);
    const retrieve = () => schemaUtils.retrieveSchema(Object(schema.properties?.a));
    if (named) {
      expect(retrieve()).toMatchObject({ type: 'string' });
    } else {
      expect(retrieve).toThrow('Could not find a definition for #node');
    }
  });
});

describe('a root schema holding `$recursiveRef` or `$dynamicRef`', () => {
  let validator: ValidatorType;
  beforeEach(() => {
    validator = getTestValidator({});
  });

  describe('getRootSchema()', () => {
    it('returns the schema with `$ref`s alone that every API reads the root as, the same one each time', () => {
      const schemaUtils = createSchemaUtils({ validator }, RECURSIVE);
      expect(JSON.parse(JSON.stringify(schemaUtils.getRootSchema()))).toEqual(RECURSIVE_READ);
      expect(schemaUtils.getRootSchema()).toBe(schemaUtils.getRootSchema());
      expect(createSchemaUtils({ validator }, RECURSIVE).getRootSchema()).toBe(schemaUtils.getRootSchema());
    });
    it('returns any other root as the object it is', () => {
      const rootSchema: RJSFSchema = { type: 'object', properties: { child: { $ref: '#' } } };
      expect(createSchemaUtils({ validator }, rootSchema).getRootSchema()).toBe(rootSchema);
    });
    it('still compares the root it was created with', () => {
      const schemaUtils = createSchemaUtils({ validator }, RECURSIVE);
      expect(schemaUtils.doesSchemaUtilsDiffer({ validator }, structuredClone(RECURSIVE))).toBe(false);
      expect(schemaUtils.doesSchemaUtilsDiffer({ validator }, { ...RECURSIVE, title: 'changed' })).toBe(true);
    });
  });

  describe('retrieveSchema()', () => {
    it('resolves the field behind a `$recursiveRef`, see #5988', () => {
      const schemaUtils = createSchemaUtils({ validator }, RECURSIVE);
      const root = schemaUtils.retrieveSchema(RECURSIVE, { child: { name: 'x' } });
      const child = schemaUtils.retrieveSchema(Object(root.properties?.child), { name: 'x' });
      expect(child).toMatchObject({ type: 'object', properties: { name: { type: 'string', title: 'Name' } } });
    });
    it('resolves a subschema of the root as written, which a caller walking that schema hands over', () => {
      const schemaUtils = createSchemaUtils({ validator }, RECURSIVE);
      const child = schemaUtils.retrieveSchema(Object(RECURSIVE.properties?.child), { name: 'x' });
      expect(child).toMatchObject({ type: 'object', properties: { name: { type: 'string', title: 'Name' } } });
    });
    it('resolves a `$dynamicRef` by the path its field is reached through', () => {
      const schemaUtils = createSchemaUtils({ validator }, TWO_PATHS);
      const kid = (property: string) => {
        const field = schemaUtils.retrieveSchema(Object(TWO_PATHS.properties?.[property]), {});
        const kids = schemaUtils.retrieveSchema(Object(field.properties?.kids), []);
        return Object.keys(schemaUtils.retrieveSchema(Object(kids.items), {}).properties ?? {});
      };
      expect(kid('a')).toEqual(['extra', 'name', 'kids']);
      expect(kid('b')).toEqual(['name', 'kids']);
    });
  });

  it('fills the defaults of the fields behind the reference', () => {
    const schemaUtils = createSchemaUtils({ validator }, TWO_PATHS);
    const node = { name: 'r', kids: [{ name: 'k' }] };
    expect(schemaUtils.getDefaultFormState(TWO_PATHS, { a: node, b: node })).toEqual({
      a: { extra: 7, name: 'r', kids: [{ extra: 7, name: 'k' }] },
      b: node,
    });
  });

  it('omits what the fields behind the reference do not declare', () => {
    const schemaUtils = createSchemaUtils({ validator }, RECURSIVE);
    const formData = { name: 'r', junk: 1, child: { name: 'k', junk: 2, child: { junk: 3 } } };
    expect(schemaUtils.omitExtraData(RECURSIVE, formData)).toEqual({ name: 'r', child: { name: 'k' } });
  });

  describe('a method handed the root as written, or a subschema of it', () => {
    const schema: RJSFSchema = {
      ...RECURSIVE,
      properties: { ...RECURSIVE.properties, child: { anyOf: [{ type: 'string' }, { $recursiveRef: '#' }] } },
    };
    const child: RJSFSchema = Object(schema.properties?.child);
    const written: RJSFSchema[] = Object(child.anyOf);

    it('reads the options of a list as the root it reads holds them, and hands the validator that root', () => {
      const schemaUtils = createSchemaUtils({ validator }, schema);
      const read: RJSFSchema[] = Object(schemaUtils.getRootSchema().properties?.child).anyOf;
      expect(schemaUtils.getFirstMatchingOption({ name: 'x' }, written)).toBe(0);
      expect(schemaUtils.getClosestMatchingOption({ name: 'x' }, written, 1, undefined, child)).toBe(1);
      expect(schemaUtils.getClosestMatchingOption({ name: 'x' }, read, 1)).toBe(1);
      expect(validator.isValid).toHaveBeenCalled();
      vi.mocked(validator.isValid).mock.calls.forEach(([option, , rootSchema]) => {
        expect(rootSchema).toBe(schemaUtils.getRootSchema());
        expect(option).not.toHaveProperty('$recursiveRef');
      });
    });

    // A method reading its schema as written would meet a `$recursiveRef`, which names nothing to anything that reads
    // keywords: each one has to answer for the schema at the same place of the root it reads
    describe('answers as for the schema it is read as', () => {
      type Call = (
        schemaUtils: SchemaUtilsType,
        root: RJSFSchema,
        child: RJSFSchema,
        pick: RJSFSchema,
        options: RJSFSchema[],
      ) => unknown;
      const formData = { name: 'r', junk: 1, child: { name: 'k', junk: 2 } };
      const calls: Record<string, Call> = {
        allowsAdditionalProperties: (schemaUtils, root) => schemaUtils.allowsAdditionalProperties(root),
        canExpand: (schemaUtils, root) => schemaUtils.canExpand(root, {}, formData),
        constrainsAlike: (schemaUtils, root, node) => schemaUtils.constrainsAlike(node, root),
        childFillOf: (schemaUtils, _root, node) => schemaUtils.childFillOf(node, {}, 'name'),
        findFieldInSchema: (schemaUtils, _root, node) => schemaUtils.findFieldInSchema(node, 'name', formData.child),
        findSelectedOptionInXxxOf: (schemaUtils, _root, _node, pick) =>
          schemaUtils.findSelectedOptionInXxxOf(pick, 'name', 'anyOf', formData.child),
        getDefaultFormState: (schemaUtils, _root, node) => schemaUtils.getDefaultFormState(node, {}),
        getFilledDefault: (schemaUtils, _root, node) => schemaUtils.getFilledDefault(node),
        getFieldDefault: (schemaUtils, _root, node) => schemaUtils.getFieldDefault(node),
        // oxlint-disable-next-line typescript/no-deprecated -- the deprecated method reads its schema as the others do
        getDisplayLabel: (schemaUtils, _root, node) => schemaUtils.getDisplayLabel(node, {}),
        getClosestMatchingOption: (schemaUtils, _root, _node, pick, options) =>
          schemaUtils.getClosestMatchingOption(formData.child, options, 0, undefined, pick),
        getFirstMatchingOption: (schemaUtils, _root, _node, _pick, options) =>
          schemaUtils.getFirstMatchingOption(formData.child, options),
        getFromSchema: (schemaUtils, _root, node) => schemaUtils.getFromSchema(node, 'properties.name', {}),
        isFilesArray: (schemaUtils, _root, node) => schemaUtils.isFilesArray(node, {}),
        isMultiSelect: (schemaUtils, _root, node) => schemaUtils.isMultiSelect(node),
        isSelect: (schemaUtils, _root, node) => schemaUtils.isSelect(node),
        omitExtraData: (schemaUtils, _root, node) => schemaUtils.omitExtraData(node, formData.child),
        retrieveSchema: (schemaUtils, _root, node) => schemaUtils.retrieveSchema(node, formData.child),
        sanitizeDataForNewSchema: (schemaUtils, root, node) =>
          schemaUtils.sanitizeDataForNewSchema(node, root, formData.child),
      };
      const takeNoSchema = [
        'constructor',
        'doesSchemaUtilsDiffer',
        'getFieldTitleLookup',
        'getRootSchema',
        'getUiRequiredErrorSchema',
        'getValidator',
        'read',
        'readAll',
      ];

      it('for every method that takes one, which a new method joins the list of', () => {
        const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(createSchemaUtils({ validator }, schema)));
        expect(methods.filter((name) => !takeNoSchema.includes(name)).sort()).toEqual(Object.keys(calls).sort());
      });

      it.each(Object.entries(calls))('%s()', (_name, call) => {
        const schemaUtils = createSchemaUtils({ validator }, schema);
        const read = schemaUtils.getRootSchema();
        const readChild: RJSFSchema = Object(read.properties?.child);
        const node: RJSFSchema = Object(child.anyOf)[1];
        const readNode: RJSFSchema = Object(readChild.anyOf)[1];
        expect(readNode).not.toBe(node);
        expect(call(schemaUtils, schema, node, child, written)).toEqual(
          call(schemaUtils, read, readNode, readChild, Object(readChild.anyOf)),
        );
      });

      it('with the fields behind the reference in the answer', () => {
        const schemaUtils = createSchemaUtils({ validator }, schema);
        const node: RJSFSchema = Object(child.anyOf)[1];
        expect(schemaUtils.getDefaultFormState(node, {})).toEqual({ name: 'unnamed' });
        expect(schemaUtils.omitExtraData(node, formData.child)).toEqual({ name: 'k' });
        expect(schemaUtils.retrieveSchema(node, formData.child)).toMatchObject({
          properties: { name: { type: 'string', title: 'Name' } },
        });
        expect(schemaUtils.getFromSchema(node, 'properties.name', {})).toMatchObject({ title: 'Name' });
      });

      it('with what the reference names deciding the widget and the default', () => {
        const enums: RJSFSchema = {
          $schema: JSON_SCHEMA_DRAFT_2020_12,
          type: 'object',
          properties: {
            colour: { $dynamicRef: '#colour' },
            colours: { type: 'array', uniqueItems: true, items: { $dynamicRef: '#colour' } },
            files: { type: 'array', items: { $dynamicRef: '#file' } },
          },
          $defs: {
            colour: { $dynamicAnchor: 'colour', type: 'string', enum: ['red', 'green'], default: 'green' },
            file: { $dynamicAnchor: 'file', type: 'string', format: 'data-url' },
          },
        };
        const schemaUtils = createSchemaUtils({ validator }, enums);
        const property = (name: string) => {
          const held: RJSFSchema = Object(enums.properties?.[name]);
          return held;
        };
        expect(schemaUtils.isSelect(property('colour'))).toBe(true);
        expect(schemaUtils.isMultiSelect(property('colours'))).toBe(true);
        expect(schemaUtils.isFilesArray(property('files'), {})).toBe(true);
        expect(schemaUtils.getFieldDefault(property('colour'))).toBe('green');
        expect(schemaUtils.getFilledDefault(property('colour'))).toBe('green');
      });
    });
  });

  describe('`ui:definitions`', () => {
    const uiSchema: UiSchema = {
      'ui:definitions': {
        '#node': { name: { 'ui:title': 'Node name' } },
        'https://example.com/strict': { extra: { 'ui:title': 'Strict extra' } },
      },
    };
    it('names a definition by the reference as the root writes it', () => {
      const schemaUtils = createSchemaUtils({ validator }, TWO_PATHS);
      const registry = { rootSchema: schemaUtils.getRootSchema(), uiSchemaDefinitions: uiSchema['ui:definitions'] };
      const a: RJSFSchema = Object(schemaUtils.getRootSchema().properties?.a);
      expect(definitionRefs(a)).toEqual(['https://example.com/strict']);
      const strict = schemaUtils.retrieveSchema(a, {});
      expect(definitionRefs(strict)).toEqual(['https://example.com/strict']);
      expect(resolveUiSchema(strict, undefined, registry)).toMatchObject({ extra: { 'ui:title': 'Strict extra' } });
      const items: RJSFSchema = Object(schemaUtils.retrieveSchema(Object(strict.properties?.kids), []).items);
      expect(definitionRefs(items)).toEqual(['#node']);
      expect(resolveUiSchema(items, undefined, registry)).toMatchObject({ name: { 'ui:title': 'Node name' } });
      expect(definitionRefs(schemaUtils.retrieveSchema(items, {}))).toEqual(['#node']);
    });

    // The same root with and without a reference resolved by the path, which no definition named here goes through
    const string: RJSFSchema = { type: 'string' };
    const withAndWithout = (schema: RJSFSchema): RJSFSchema[] => [
      schema,
      {
        ...schema,
        properties: { ...schema.properties, unrelated: { $dynamicRef: '#unrelated' } },
        $defs: { ...schema.$defs, unrelated: { $dynamicAnchor: 'unrelated' } },
      },
    ];

    it('names each definition an option was merged from, as it does for a root holding no such reference', () => {
      const option = (anchor: string): RJSFSchema => ({ $anchor: anchor, properties: { [anchor]: string } });
      const answers = withAndWithout({
        $schema: JSON_SCHEMA_DRAFT_2020_12,
        type: 'object',
        properties: {
          pet: { allOf: [{ anyOf: [{ $ref: '#a' }, { $ref: '#c' }] }, { anyOf: [{ $ref: '#b' }] }] },
        },
        $defs: { a: option('a'), b: option('b'), c: option('c') },
      }).map((schema) => {
        const schemaUtils = createSchemaUtils({ validator }, schema);
        const pet = schemaUtils.retrieveSchema(Object(schema.properties?.pet));
        return pet.anyOf?.map((merged) => definitionRefs(merged));
      });
      expect(answers[0]).toEqual([
        ['#a', '#b'],
        ['#c', '#b'],
      ]);
      expect(answers[1]).toEqual(answers[0]);
    });

    it("orders the entries of each definition by that definition's own list, as it does for such a root", () => {
      const holding = (anchor: string, ...keys: string[]): RJSFSchema => ({
        $anchor: anchor,
        oneOf: keys.map((key) => ({ properties: { [key]: string } })),
      });
      const titled = (...titles: string[]) => ({ oneOf: titles.map((title) => ({ 'ui:title': title })) });
      const uiSchemaDefinitions = { '#a': titled('P', 'Q'), '#x': titled('R', 'T') };
      const answers = withAndWithout({
        $schema: JSON_SCHEMA_DRAFT_2020_12,
        oneOf: [{ $ref: '#a' }],
        if: true,
        then: { oneOf: [{ $ref: '#x' }] },
        $defs: { A: holding('a', 'p', 'q'), X: holding('x', 'r', 't') },
      }).map((schema) => {
        const schemaUtils = createSchemaUtils({ validator }, schema);
        const rootSchema = schemaUtils.getRootSchema();
        const [option]: RJSFSchema[] = Object(schemaUtils.retrieveSchema(schema).oneOf);
        const view = schemaUtils.retrieveSchema(option);
        const resolved = resolveUiSchema(view, undefined, { rootSchema, uiSchemaDefinitions });
        return renderedOptionsUiSchema(resolved, view, rootSchema)?.map((entry) => entry?.['ui:title']);
      });
      // The option of `#x` comes first in each pair, and its title wins: r and p, r and q, t and p, t and q
      expect(answers[0]).toEqual(['R', 'R', 'T', 'T']);
      expect(answers[1]).toEqual(answers[0]);
    });

    it('names no definition for an option handed out without its `$ref`, as it does for such a root', () => {
      const answers = withAndWithout({
        $schema: JSON_SCHEMA_DRAFT_2020_12,
        type: 'object',
        properties: { x: { $ref: '#/$defs/x' } },
        $defs: { x: { anyOf: [{ $ref: '#/$defs/x' }, string] } },
      }).map((schema) => {
        const schemaUtils = createSchemaUtils({ validator }, schema);
        const x = schemaUtils.retrieveSchema(Object(schemaUtils.getRootSchema().properties?.x), 'a');
        // The option naming the schema offering it, which is handed out as written, without the `$ref`
        const [self] = (x.anyOf ?? []).map((option) => schemaUtils.retrieveSchema(Object(option), 'a'));
        return [self.$ref, definitionRefs(self)];
      });
      expect(answers[0]).toEqual([undefined, []]);
      expect(answers[1]).toEqual(answers[0]);
    });
  });

  describe('a schema from outside the root', () => {
    const schema: RJSFSchema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      type: 'object',
      properties: { a: { $ref: 'tree' }, l: { $ref: '#leaf' }, z: { $dynamicRef: '#zz' } },
      $defs: {
        leaf: { $anchor: 'leaf', type: 'string', enum: ['x', 'y'], default: 'y' },
        zz: { $dynamicAnchor: 'zz', type: 'string', title: 'Z' },
        tree: { $id: 'tree', type: 'object', $defs: { inner: { type: 'number' } } },
      },
    };

    it('names a definition by its `$anchor` or `$id`, which the root it is read by does not keep', () => {
      const schemaUtils = createSchemaUtils({ validator }, schema);
      expect(schemaUtils.retrieveSchema({ $ref: '#leaf' })).toMatchObject({ type: 'string', enum: ['x', 'y'] });
      expect(schemaUtils.retrieveSchema({ $ref: 'https://example.com/tree' })).toMatchObject({ type: 'object' });
      expect(schemaUtils.retrieveSchema({ $ref: 'tree#/$defs/inner' })).toMatchObject({ type: 'number' });
      const a: RJSFSchema = Object(schema.properties?.a);
      expect(schemaUtils.retrieveSchema({ ...a })).toMatchObject({ type: 'object' });
      expect(schemaUtils.retrieveSchema({ $dynamicRef: '#zz' })).toMatchObject({ type: 'string', title: 'Z' });
      expect(schemaUtils.isSelect({ $ref: '#leaf' })).toBe(true);
      expect(
        schemaUtils.getDefaultFormState({ type: 'object', properties: { x: { $ref: '#leaf' } } }, undefined),
      ).toEqual({ x: 'y' });
      expect(schemaUtils.omitExtraData({ $dynamicRef: '#zz' }, 'kept')).toBe('kept');
    });
  });

  describe('a definition key holding a `%`', () => {
    it('is named by a reference the schema graph and a validator can read', () => {
      const schema: RJSFSchema = {
        $schema: JSON_SCHEMA_DRAFT_2020_12,
        type: 'object',
        properties: { price: { $ref: '#/$defs/50%25off' }, z: { $dynamicRef: '#zz' } },
        $defs: { '50%off': { type: 'number' }, zz: { $dynamicAnchor: 'zz', type: 'string' } },
      };
      const schemaUtils = createSchemaUtils({ validator }, schema);
      expect(schemaUtils.retrieveSchema(Object(schema.properties?.price))).toMatchObject({ type: 'number' });
    });
  });

  describe('createRootSchemaGuard()', () => {
    it('accepts the root as written, the schema it is read as, and the resolution of either', () => {
      const schemaUtils = createSchemaUtils({ validator }, RECURSIVE);
      const guard = createRootSchemaGuard({ validator }, RECURSIVE);
      expect(() => guard(structuredClone(RECURSIVE))).not.toThrow();
      expect(() => guard(schemaUtils.getRootSchema())).not.toThrow();
      expect(() => guard(structuredClone(RECURSIVE_READ))).not.toThrow();
      expect(() => guard(schemaUtils.retrieveSchema(RECURSIVE, {}), {})).not.toThrow();
      expect(() => guard({ ...RECURSIVE_READ, title: 'another' })).toThrow('differs from the rootSchema');
    });
  });

  describe('getValidationSchemas()', () => {
    it('lists the schema the root is read as under the key of the root as written, and names it by its own', () => {
      const schemaMap = getValidationSchemas(RECURSIVE);
      const key = schemaKey(RECURSIVE);
      const readKey = schemaKey(createSchemaUtils({ validator }, RECURSIVE).getRootSchema());
      expect(readKey).not.toBe(key);
      expect(JSON.parse(JSON.stringify(schemaMap[key]))).toEqual({ ...RECURSIVE_READ, [ID_KEY]: key });
      expect(schemaMap[readKey]).toEqual({ [ID_KEY]: readKey, $ref: '#' });
      expect(Object.keys(schemaMap)).toEqual([key, readKey]);
    });
    it('lists a root whose `$id` is its key either way once', () => {
      const $id = 'https://example.com/node';
      const schemaMap = getValidationSchemas({ ...RECURSIVE, $id });
      expect(JSON.parse(JSON.stringify(schemaMap))).toEqual({ [$id]: { ...RECURSIVE_READ, $id } });
    });
  });
});
