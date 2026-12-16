import { JSON_SCHEMA_DRAFT_2019_09, JSON_SCHEMA_DRAFT_2020_12 } from '../../../src/index.ts';
import type { RJSFSchema } from '../../../src/index.ts';
import withStaticRefs, { dynamicRefKeys, MAX_STATIC_COPIES, writtenRef } from '../../../src/schema/graph/staticRefs.ts';
import readRootSchema, { readSchema, readSchemas } from '../../../src/schema/readRootSchema.ts';
import looseSchema from './looseSchema.ts';

const DRAFT_07 = 'http://json-schema.org/draft-07/schema#';

/** The schema `schema` is read as, without the markers a rewritten reference carries */
function read(schema: object): unknown {
  return JSON.parse(JSON.stringify(readRootSchema(looseSchema(schema))));
}

/** A tree whose nodes are whatever the outermost schema on the way to them says a node is, and an extension of it */
function trees(ref: object, anchor: object, extend: object = { $ref: 'tree' }) {
  return {
    tree: {
      $id: 'https://example.com/tree',
      ...anchor,
      type: 'object',
      properties: { name: { type: 'string' }, kids: { type: 'array', items: ref } },
    },
    strict: {
      $id: 'https://example.com/strict',
      ...anchor,
      ...extend,
      properties: { extra: { type: 'number' } },
      required: ['extra'],
    },
  };
}

function twoPaths($schema: string | undefined, ref: object, anchor: object, extend?: object) {
  return {
    ...($schema === undefined ? {} : { $schema }),
    $id: 'https://example.com/form',
    type: 'object',
    properties: { a: { $ref: 'strict' }, b: { $ref: 'tree' } },
    $defs: trees(ref, anchor, extend),
  };
}

const TREE = { type: 'object', properties: { name: { type: 'string' }, kids: { type: 'array', items: {} } } };
const treeWith = (items: string) => ({
  ...TREE,
  properties: { ...TREE.properties, kids: { type: 'array', items: { $ref: items } } },
});

describe('dynamicRefKeys()', () => {
  it.each([
    [undefined, ['$dynamicRef', '$recursiveRef']],
    [JSON_SCHEMA_DRAFT_2020_12, ['$dynamicRef']],
    [`${JSON_SCHEMA_DRAFT_2020_12}#`, ['$dynamicRef']],
    [JSON_SCHEMA_DRAFT_2019_09, ['$recursiveRef']],
    [DRAFT_07, []],
  ])('reads under %s the keywords that draft defines', ($schema, keys) => {
    expect(dynamicRefKeys($schema === undefined ? {} : { $schema })).toEqual(keys);
  });
});

describe('a root read as it is written', () => {
  it.each([
    ['holding neither keyword', { type: 'object', properties: { a: { $ref: '#' } } }],
    ['of a draft that defines neither', { $schema: DRAFT_07, properties: { a: { $dynamicRef: '#a' } } }],
    [
      'of draft 2019-09 holding `$dynamicRef`',
      { $schema: JSON_SCHEMA_DRAFT_2019_09, properties: { a: { $dynamicRef: '#a' } } },
    ],
    [
      'of draft 2020-12 holding `$recursiveRef`',
      { $schema: JSON_SCHEMA_DRAFT_2020_12, properties: { a: { $recursiveRef: '#' } } },
    ],
    [
      'holding the keyword as data',
      { properties: { a: { const: { $dynamicRef: '#a' }, enum: [{ $recursiveRef: '#' }] } } },
    ],
    ['holding a property of that name', { properties: { $dynamicRef: { type: 'string' } } }],
    ['holding the keyword as no string', { properties: { a: { $dynamicRef: 1 } } }],
  ])('%s', (_, schema) => {
    const root = looseSchema(schema);
    expect(readRootSchema(root)).toBe(root);
    const [property] = Object.values(root.properties ?? {});
    expect(readSchema(Object(property), root)).toBe(property);
  });
});

describe('a root holding a reference resolved by the path', () => {
  it('reads the `$recursiveRef` of a single resource as a `$ref` to its root, see #5988', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2019_09,
      $recursiveAnchor: true,
      type: 'object',
      properties: { name: { type: 'string', title: 'Name' }, child: { $recursiveRef: '#' } },
    };
    expect(read(schema)).toEqual({
      $schema: JSON_SCHEMA_DRAFT_2019_09,
      type: 'object',
      properties: { name: { type: 'string', title: 'Name' }, child: { $ref: '#' } },
    });
  });

  it('reads the `$dynamicRef` of a single resource as a `$ref` to its anchor', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      type: 'object',
      properties: { list: { $ref: '#/$defs/list' } },
      $defs: { list: { $dynamicAnchor: 'list', type: 'array', items: { anyOf: [true, { $dynamicRef: '#list' }] } } },
    };
    expect(read(schema)).toEqual({
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      type: 'object',
      properties: { list: { $ref: '#/$defs/list' } },
      $defs: { list: { type: 'array', items: { anyOf: [true, { $ref: '#/$defs/list' }] } } },
    });
  });

  it.each([
    ['`$dynamicRef`', JSON_SCHEMA_DRAFT_2020_12, { $dynamicRef: '#node' }, { $dynamicAnchor: 'node' }],
    ['`$recursiveRef`', JSON_SCHEMA_DRAFT_2019_09, { $recursiveRef: '#' }, { $recursiveAnchor: true }],
  ])('copies a subschema for the path that changes what it means, with %s', (_, $schema, ref, anchor) => {
    expect(read(twoPaths($schema, ref, anchor))).toEqual({
      $schema,
      $id: 'https://example.com/form',
      type: 'object',
      properties: { a: { $ref: '#/$defs/strict' }, b: { $ref: '#/$defs/tree' } },
      $defs: {
        tree: treeWith('#/$defs/tree'),
        strict: {
          $ref: '#/$defs/__rjsf_static_1',
          properties: { extra: { type: 'number' } },
          required: ['extra'],
        },
        __rjsf_static_1: treeWith('#/$defs/strict'),
      },
    });
  });

  it.each([
    ['`$dynamicRef`', { $dynamicRef: '#node' }, { $dynamicAnchor: 'node' }],
    ['`$recursiveRef`', { $recursiveRef: '#' }, { $recursiveAnchor: true }],
  ])('reads %s under a root naming no draft', (_, ref, anchor) => {
    expect(read(twoPaths(undefined, ref, anchor, { allOf: [{ $ref: 'tree' }] }))).toMatchObject({
      properties: { a: { $ref: '#/$defs/strict' }, b: { $ref: '#/$defs/tree' } },
      $defs: {
        tree: treeWith('#/$defs/tree'),
        strict: { allOf: [{ $ref: '#/$defs/__rjsf_static_1' }] },
        __rjsf_static_1: treeWith('#/$defs/strict'),
      },
    });
  });

  // The schema graph, which every other reader of a root resolves a reference by, reads an `$id` beside a `$ref` as
  // draft-07 does under a root naming no draft: as naming nothing
  it('starts no resource at an `$id` beside a `$ref` under a root naming no draft, as the schema graph starts none', () => {
    const schema = {
      properties: { a: { $ref: 'https://example.com/strict' }, b: { $dynamicRef: '#node' } },
      $defs: {
        strict: { $id: 'https://example.com/strict', $ref: '#/$defs/tree' },
        tree: { $dynamicAnchor: 'node', type: 'object' },
      },
    };
    expect(read(schema)).toEqual({
      properties: { a: { $ref: 'https://example.com/strict' }, b: { $ref: '#/$defs/tree' } },
      $defs: { strict: { $ref: '#/$defs/tree' }, tree: { type: 'object' } },
    });
  });

  it('resolves a type parameter by the schema that fills it in', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { names: { $ref: 'strings' }, ages: { $ref: 'numbers' } },
      $defs: {
        list: { $id: 'list', type: 'array', items: { $dynamicRef: '#T' }, $defs: { any: { $dynamicAnchor: 'T' } } },
        strings: { $id: 'strings', $ref: 'list', $defs: { t: { $dynamicAnchor: 'T', type: 'string' } } },
        numbers: { $id: 'numbers', $ref: 'list', $defs: { t: { $dynamicAnchor: 'T', type: 'number' } } },
      },
    };
    // No reference names a subschema inside a copy, so a copy holds none of the definitions of what it copies
    expect(read(schema)).toEqual({
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { names: { $ref: '#/$defs/strings' }, ages: { $ref: '#/$defs/numbers' } },
      $defs: {
        list: { type: 'array', items: { $ref: '#/$defs/list/$defs/any' }, $defs: { any: {} } },
        strings: { $ref: '#/$defs/__rjsf_static_1', $defs: { t: { type: 'string' } } },
        numbers: { $ref: '#/$defs/__rjsf_static_2', $defs: { t: { type: 'number' } } },
        __rjsf_static_1: { type: 'array', items: { $ref: '#/$defs/strings/$defs/t' } },
        __rjsf_static_2: { type: 'array', items: { $ref: '#/$defs/numbers/$defs/t' } },
      },
    });
  });

  it('binds a name to the outermost resource declaring it, a resource around another included', () => {
    const schema = {
      $id: 'https://example.com/form',
      properties: { a: { $ref: 'outer' }, b: { $ref: 'inner' } },
      $defs: {
        outer: {
          $id: 'outer',
          $dynamicAnchor: 'node',
          title: 'outer',
          properties: {
            nested: { $id: 'inner', $dynamicAnchor: 'node', title: 'inner', items: { $dynamicRef: '#node' } },
          },
        },
      },
    };
    expect(read(schema)).toEqual({
      $id: 'https://example.com/form',
      properties: { a: { $ref: '#/$defs/outer' }, b: { $ref: '#/$defs/__rjsf_static_1' } },
      $defs: {
        outer: {
          title: 'outer',
          properties: { nested: { title: 'inner', items: { $ref: '#/$defs/outer' } } },
        },
        __rjsf_static_1: { title: 'inner', items: { $ref: '#/$defs/__rjsf_static_1' } },
      },
    });
  });

  it('forgets a binding once the resource that made it is left', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/main',
      if: { $id: 'first', $defs: { thing: { $dynamicAnchor: 'thing', type: 'number' } } },
      then: { $id: 'second', $ref: 'start', $defs: { thing: { $dynamicAnchor: 'thing', type: 'null' } } },
      $defs: {
        start: { $id: 'start', $dynamicRef: 'inner#thing' },
        thing: { $id: 'inner', $dynamicAnchor: 'thing', type: 'string' },
      },
    };
    expect(read(schema)).toEqual({
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/main',
      if: { $defs: { thing: { type: 'number' } } },
      then: { $ref: '#/$defs/__rjsf_static_1', $defs: { thing: { type: 'null' } } },
      $defs: {
        // Reached from the root alone, no resource on the way declares the name, so it is the one the reference names
        start: { $ref: '#/$defs/thing' },
        thing: { type: 'string' },
        __rjsf_static_1: { $ref: '#/then/$defs/thing' },
      },
    });
  });

  it('copies nothing for a name a single resource declares', () => {
    const schema = {
      $id: 'https://example.com/form',
      properties: { a: { $ref: 'one' }, b: { $ref: 'two' } },
      $defs: {
        one: { $id: 'one', $dynamicAnchor: 'a', items: { $dynamicRef: '#a' }, not: { $dynamicRef: 'two#b' } },
        two: { $id: 'two', $dynamicAnchor: 'b', items: { $dynamicRef: '#b' }, not: { $dynamicRef: 'one#a' } },
      },
    };
    expect(read(schema)).toEqual({
      $id: 'https://example.com/form',
      properties: { a: { $ref: '#/$defs/one' }, b: { $ref: '#/$defs/two' } },
      $defs: {
        one: { items: { $ref: '#/$defs/one' }, not: { $ref: '#/$defs/two' } },
        two: { items: { $ref: '#/$defs/two' }, not: { $ref: '#/$defs/one' } },
      },
    });
  });

  it('copies no subschema the path changes nothing in', () => {
    const schema = twoPaths(JSON_SCHEMA_DRAFT_2020_12, { $dynamicRef: '#node' }, { $dynamicAnchor: 'node' });
    const shared = {
      ...schema,
      $defs: {
        ...schema.$defs,
        tree: {
          ...schema.$defs.tree,
          properties: { ...schema.$defs.tree.properties, address: { $ref: 'form#/$defs/address' } },
        },
        address: { type: 'object', properties: { next: { $ref: '#/$defs/address' } } },
      },
    };
    const address = { $ref: '#/$defs/address' };
    const rewritten = read(shared);
    expect(Object.keys(Object(rewritten).$defs)).toEqual(['tree', 'strict', 'address', '__rjsf_static_1']);
    expect(rewritten).toMatchObject({
      $defs: { tree: { properties: { address } }, __rjsf_static_1: { properties: { address } } },
    });
  });

  it('reads a `$dynamicRef` to no `$dynamicAnchor` of its own resource as a `$ref`', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: {
        byAnchor: { $dynamicRef: '#plain' },
        byPointer: { $dynamicRef: '#/$defs/dynamic' },
        byOtherResource: { $dynamicRef: 'other#/$defs/dynamic' },
        byRef: { $ref: '#node' },
      },
      $defs: {
        plain: { $anchor: 'plain', type: 'string' },
        dynamic: { $dynamicAnchor: 'node', type: 'number' },
        other: { $id: 'other', $ref: 'form', $defs: { dynamic: { $dynamicAnchor: 'node', type: 'null' } } },
      },
    };
    expect(read(schema)).toMatchObject({
      properties: {
        byAnchor: { $ref: '#/$defs/plain' },
        byPointer: { $ref: '#/$defs/dynamic' },
        byOtherResource: { $ref: '#/$defs/other/$defs/dynamic' },
        byRef: { $ref: '#/$defs/dynamic' },
      },
    });
  });

  it('keeps a `$recursiveAnchor` only a resource root can hold, and only `true`, out of the bindings', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2019_09,
      $id: 'https://example.com/form',
      $recursiveAnchor: false,
      properties: { a: { $ref: 'leaf' }, inner: { $recursiveAnchor: true, $dynamicAnchor: 'kept' } },
      $defs: { leaf: { $id: 'leaf', $recursiveAnchor: true, items: { $recursiveRef: '#' } } },
    };
    expect(read(schema)).toEqual({
      $schema: JSON_SCHEMA_DRAFT_2019_09,
      $id: 'https://example.com/form',
      properties: { a: { $ref: '#/$defs/leaf' }, inner: { $dynamicAnchor: 'kept' } },
      $defs: { leaf: { items: { $ref: '#/$defs/leaf' } } },
    });
  });

  it('reads a `$ref` beside the keyword as one more schema to meet', () => {
    const schema = {
      $id: 'https://example.com/form',
      $dynamicAnchor: 'node',
      properties: {
        plain: { $ref: '#/$defs/a', $dynamicRef: '#node' },
        listed: { $dynamicRef: '#node', allOf: [{ type: 'object' }], $ref: '#/$defs/a' },
      },
      $defs: { a: { minProperties: 1 } },
    };
    expect(read(schema)).toMatchObject({
      properties: {
        plain: { $ref: '#/$defs/a', allOf: [{ $ref: '#' }] },
        listed: { $ref: '#/$defs/a', allOf: [{ type: 'object' }, { $ref: '#' }] },
      },
    });
  });

  it('resolves a name the root declares to the root, the outermost resource on every path', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      $dynamicAnchor: 'node',
      properties: { next: { $dynamicRef: '#node' }, other: { $ref: 'other' } },
      $defs: { other: { $id: 'other', $dynamicAnchor: 'node', $ref: 'form', title: 'other' } },
    };
    expect(read(schema)).toEqual({
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { next: { $ref: '#' }, other: { $ref: '#/$defs/other' } },
      $defs: { other: { $ref: '#', title: 'other' } },
    });
  });

  it('copies the root itself for a path that changes what it means, without its identity', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { next: { $dynamicRef: 'leaf#node' }, other: { $ref: 'other' } },
      $defs: {
        other: { $id: 'other', $dynamicAnchor: 'node', $ref: 'form', title: 'other' },
        leaf: { $id: 'leaf', $dynamicAnchor: 'node', title: 'leaf' },
      },
    };
    const copy = {
      properties: { next: { $ref: '#/$defs/other' }, other: { $ref: '#/$defs/other' } },
      $defs: { other: { $ref: '#/$defs/__rjsf_static_1', title: 'other' }, leaf: { title: 'leaf' } },
    };
    expect(read(schema)).toEqual({
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { next: { $ref: '#/$defs/leaf' }, other: copy.properties.other },
      $defs: { ...copy.$defs, __rjsf_static_1: { properties: copy.properties } },
    });
  });

  it('names a copy as no definition of the root is named', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { start: { $ref: 'other' } },
      $defs: {
        other: { $id: 'other', $dynamicAnchor: 'node', $ref: 'list', title: 'other' },
        list: { $id: 'list', $ref: 'form#/$defs/items' },
        items: { items: { $dynamicRef: 'leaf#node' } },
        leaf: { $id: 'leaf', $dynamicAnchor: 'node', title: 'leaf' },
        __rjsf_static_1: { title: 'taken' },
      },
    };
    expect(Object(read(schema)).$defs).toEqual({
      other: { $ref: '#/$defs/___rjsf_static_1', title: 'other' },
      list: { $ref: '#/$defs/items' },
      items: { items: { $ref: '#/$defs/leaf' } },
      leaf: { title: 'leaf' },
      __rjsf_static_1: { title: 'taken' },
      ___rjsf_static_1: { $ref: '#/$defs/__rjsf_static_2' },
      __rjsf_static_2: { items: { $ref: '#/$defs/other' } },
    });
  });

  it('adds the `$defs` a root without one needs for its copies', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { a: { $ref: 'strict' }, b: { $ref: 'tree' } },
      definitions: trees({ $dynamicRef: '#node' }, { $dynamicAnchor: 'node' }),
    };
    expect(read(schema)).toMatchObject({
      definitions: { strict: { $ref: '#/$defs/__rjsf_static_1' } },
      $defs: { __rjsf_static_1: treeWith('#/definitions/strict') },
    });
  });

  it('copies a subschema no keyword holds for the reference that reaches it', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2019_09,
      $recursiveAnchor: true,
      properties: { child: { $ref: '#/components/node' }, again: { $ref: '#/components/node' } },
      components: {
        node: {
          $id: 'node',
          type: 'object',
          properties: { next: { $recursiveRef: '#' }, up: { $ref: '#/held' } },
          held: {},
        },
      },
    };
    const rewritten = read(schema);
    expect(rewritten).toMatchObject({
      properties: { child: { $ref: '#/$defs/__rjsf_static_1' }, again: { $ref: '#/$defs/__rjsf_static_1' } },
      // Left as the data it is to everything that reads a schema by its keywords
      components: schema.components,
      $defs: {
        __rjsf_static_1: {
          type: 'object',
          properties: { next: { $ref: '#/$defs/__rjsf_static_1' }, up: { $ref: '#/$defs/__rjsf_static_2' } },
          held: {},
        },
        __rjsf_static_2: {},
      },
    });
    expect(rewritten).not.toMatchObject({
      $defs: {
        __rjsf_static_1: {
          $id: 'node',
        },
      },
    });
  });

  it('keeps a reference to a boolean subschema, which holds none of its own, where it is', () => {
    const schema = {
      $recursiveAnchor: true,
      properties: { any: { $ref: '#/$defs/any' }, child: { $recursiveRef: '#' } },
      $defs: { any: true },
    };
    expect(read(schema)).toEqual({
      properties: { any: { $ref: '#/$defs/any' }, child: { $ref: '#' } },
      $defs: { any: true },
    });
  });

  it('leaves a reference it cannot resolve naming nothing', () => {
    const schema = {
      $id: 'https://example.com/form',
      $recursiveAnchor: true,
      properties: {
        child: { $recursiveRef: '#' },
        remote: { $ref: 'https://elsewhere.example/schema' },
        anchor: { $ref: '#missing' },
        malformed: { $ref: '#%zz' },
        dynamic: { $dynamicRef: '#missing' },
        nested: { $id: 'nested', allOf: [{ $ref: '#/missing' }] },
      },
    };
    expect(read(schema)).toMatchObject({
      properties: {
        child: { $ref: '#' },
        remote: { $ref: 'https://elsewhere.example/schema' },
        anchor: { $ref: 'https://example.com/form#missing' },
        malformed: { $ref: 'https://example.com/form#%zz' },
        dynamic: { $ref: 'https://example.com/form#missing' },
        nested: { allOf: [{ $ref: '#/properties/nested/missing' }] },
      },
    });
  });

  it('lets the first subschema declaring an `$id` or an anchor keep it, as the graph does', () => {
    const schema = {
      $recursiveAnchor: true,
      properties: {
        child: { $recursiveRef: '#' },
        byId: { $ref: 'twice' },
        byAnchor: { $ref: '#twice' },
        fragment: { $id: '#plain-name', $ref: '#twice' },
      },
      $defs: {
        first: { $id: 'twice', $anchor: 'inner', title: 'first' },
        second: { $id: 'twice', title: 'second' },
        third: { $anchor: 'twice', title: 'third' },
        fourth: { $anchor: 'twice', title: 'fourth' },
      },
    };
    expect(read(schema)).toMatchObject({
      properties: {
        byId: { $ref: '#/$defs/first' },
        byAnchor: { $ref: '#/$defs/third' },
        fragment: { $ref: '#/$defs/third' },
      },
      $defs: { first: { title: 'first' }, second: { title: 'second' } },
    });
  });

  it('rewrites an object the root holds in two places in both', () => {
    const node = { type: 'object', properties: { next: { $recursiveRef: '#' } } };
    const schema = { $recursiveAnchor: true, properties: { a: node, b: node }, prefixItems: [node] };
    const next = { $ref: '#' };
    expect(read(schema)).toEqual({
      properties: { a: { type: 'object', properties: { next } }, b: { type: 'object', properties: { next } } },
      prefixItems: [{ type: 'object', properties: { next } }],
    });
  });

  it('leaves an object holding itself, which has no finite copy, as it is', () => {
    const loop: { type: string; properties: Record<string, unknown> } = { type: 'object', properties: {} };
    loop.properties.self = loop;
    const schema = looseSchema({ $recursiveAnchor: true, properties: { loop, child: { $recursiveRef: '#' } } });
    const rewritten = withStaticRefs(schema);
    expect(Object(rewritten.properties?.child).$ref).toBe('#');
    expect(Reflect.get(Object(rewritten.properties?.loop), 'properties')).toEqual({ self: loop });
  });
});

describe('a reference as the schema graph reads one', () => {
  const zz = { $dynamicAnchor: 'zz', type: 'string' };

  it('is written as the fragment of a `$ref`, a `%` and a `#` in a key escaped', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      properties: { pct: { $ref: '#/$defs/50%25off' }, hash: { $ref: '#/$defs/a%23b' }, z: { $dynamicRef: '#zz' } },
      $defs: { '50%off': { type: 'number' }, 'a#b': { type: 'null' }, zz },
    };
    expect(read(schema)).toMatchObject({
      properties: { pct: { $ref: '#/$defs/50%25off' }, hash: { $ref: '#/$defs/a%23b' }, z: { $ref: '#/$defs/zz' } },
    });
  });

  it('names an `$id` with a trailing `/` too, and the resource itself by the fragment `/`', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: {
        slash: { $ref: 'https://example.com/tree/' },
        whole: { $ref: 'tree#/' },
        missing: { $ref: 'https://example.com/none/' },
        z: { $dynamicRef: '#zz' },
      },
      $defs: { tree: { $id: 'tree', type: 'object' }, zz },
    };
    expect(read(schema)).toMatchObject({
      properties: {
        slash: { $ref: '#/$defs/tree' },
        whole: { $ref: '#/$defs/tree' },
        missing: { $ref: 'https://example.com/none/' },
      },
    });
  });

  it('names nothing when it is empty and the root has no `$id` to resolve it against', () => {
    const schema = { properties: { empty: { $ref: '' }, z: { $dynamicRef: '#zz' } }, $defs: { zz } };
    expect(read(schema)).toMatchObject({ properties: { empty: { $ref: '' }, z: { $ref: '#/$defs/zz' } } });
  });
});

describe('writtenRef()', () => {
  it('returns the text a rewritten reference replaced, and a `$ref` nothing rewrote', () => {
    const read = readRootSchema(
      looseSchema(twoPaths(JSON_SCHEMA_DRAFT_2020_12, { $dynamicRef: '#node' }, { $dynamicAnchor: 'node' })),
    );
    const tree: RJSFSchema = Object(read.$defs?.tree);
    expect(writtenRef(read.properties?.a)).toBe('strict');
    expect(writtenRef(Object(tree.properties?.kids).items)).toBe('#node');
    expect(writtenRef({ $ref: '#/$defs/a' })).toBe('#/$defs/a');
    expect(writtenRef({ type: 'string' })).toBeUndefined();
    expect(writtenRef(true)).toBeUndefined();
  });
});

describe('readSchema()', () => {
  const schema = looseSchema({
    ...twoPaths(JSON_SCHEMA_DRAFT_2020_12, { $dynamicRef: '#node' }, { $dynamicAnchor: 'node' }),
    extra: { node: { title: 'data' } },
  });
  const read = readRootSchema(schema);

  it('reads the root as written as the one schema it is read as', () => {
    expect(read).not.toBe(schema);
    expect(readRootSchema(schema)).toBe(read);
    expect(readSchema(schema, schema)).toBe(read);
    expect(withStaticRefs(schema)).toBe(read);
  });

  it('reads a subschema of the root as written as the one at its place', () => {
    const written: RJSFSchema = Object(schema.$defs?.strict);
    expect(readSchema(written, schema)).toBe(read.$defs?.strict);
    expect(readSchema(Object(written.properties?.extra), schema)).toBe(Object(read.$defs?.strict).properties.extra);
    expect(readSchema(Object(schema.properties?.a), schema)).toBe(read.properties?.a);
  });

  it('reads a schema that is no subschema of the root as written as it is', () => {
    const outside: RJSFSchema = { type: 'string' };
    expect(readSchema(outside, schema)).toBe(outside);
    expect(readSchema(Object(read.properties?.a), schema)).toBe(read.properties?.a);
    const data: RJSFSchema = Object(Reflect.get(schema, 'extra')).node;
    expect(readSchema(data, schema)).toBe(data);
  });
});

describe('readSchemas()', () => {
  const leaf: RJSFSchema = { type: 'string' };
  const schema = looseSchema(
    twoPaths(JSON_SCHEMA_DRAFT_2020_12, { anyOf: [leaf, { $dynamicRef: '#node' }] }, { $dynamicAnchor: 'node' }),
  );
  const read = readRootSchema(schema);
  const optionsIn = (root: RJSFSchema) => {
    const options: RJSFSchema[] = Object(Object(Object(root.$defs?.tree).properties.kids).items).anyOf;
    return options;
  };

  it('reads a list the root as written holds as the list at its place', () => {
    expect(readSchemas(optionsIn(schema), schema)).toBe(optionsIn(read));
    expect(optionsIn(read)).toMatchObject([leaf, { $ref: '#/$defs/tree' }]);
  });

  it('reads a list a caller built of them as the schemas at their places', () => {
    const [first, second] = optionsIn(schema);
    expect(readSchemas([second, first], schema)).toEqual([optionsIn(read)[1], optionsIn(read)[0]]);
    expect(readSchemas([second, first], schema)[0]).toBe(optionsIn(read)[1]);
  });

  it('returns any other list as it is', () => {
    const outside: RJSFSchema[] = [{ type: 'number' }];
    expect(readSchemas(outside, schema)).toBe(outside);
    expect(readSchemas(optionsIn(read), schema)).toBe(optionsIn(read));
    const plain: RJSFSchema = { anyOf: [leaf] };
    expect(readSchemas(Object(plain.anyOf), plain)).toBe(plain.anyOf);
  });
});

describe('a subschema the root holds at two places', () => {
  it('is read as the copy at the first, where the schema graph finds it', () => {
    const shared = { $ref: '#/$defs/x' };
    const options = [{ type: 'string' }, shared];
    const holder = ($id: string) => ({
      $id,
      properties: { kid: shared },
      anyOf: options,
      $defs: { x: { title: $id } },
    });
    const schema = looseSchema({
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { z: { $dynamicRef: '#zz' } },
      $defs: { A: holder('A'), B: holder('B'), zz: { $dynamicAnchor: 'zz' } },
    });
    const first: RJSFSchema = Object(readRootSchema(schema).$defs?.A);
    expect(readSchema(looseSchema(shared), schema)).toBe(first.properties?.kid);
    expect(first.properties?.kid).toMatchObject({ $ref: '#/$defs/A/$defs/x' });
    expect(readSchemas(options.map(looseSchema), schema)).toEqual(first.anyOf);
    expect(readSchemas(Object(Object(schema.$defs?.B).anyOf), schema)).toBe(first.anyOf);
  });
});

describe('a schema the root holds nowhere', () => {
  const schema = looseSchema({
    $schema: JSON_SCHEMA_DRAFT_2020_12,
    $id: 'https://example.com/form',
    properties: { a: { $ref: 'tree' }, l: { $ref: '#leaf' }, z: { $dynamicRef: '#zz' } },
    $defs: {
      leaf: { $anchor: 'leaf', type: 'string' },
      zz: { $dynamicAnchor: 'zz', type: 'string' },
      tree: { $id: 'tree', type: 'object', $defs: { inner: { type: 'number' } } },
    },
  });

  // The schema the root is read as keeps no `$id` or anchor, so a reference naming one is read here or by nothing
  it.each([
    ['an `$anchor`', { $ref: '#leaf' }, '#/$defs/leaf'],
    ['an `$id`', { $ref: 'https://example.com/tree' }, '#/$defs/tree'],
    ['a pointer from an `$id`', { $ref: 'tree#/$defs/inner' }, '#/$defs/tree/$defs/inner'],
    ['a `$dynamicAnchor`', { $dynamicRef: '#zz' }, '#/$defs/zz'],
  ])('is read as one written at the root, a reference by %s a pointer to what it names', (_, outside, $ref) => {
    const found = readSchema(looseSchema(outside), schema);
    expect(JSON.parse(JSON.stringify(found))).toEqual({ $ref });
    expect(writtenRef(found)).toBe(Object.values(outside)[0]);
  });

  it('is read the same each time, a copy of a subschema of the root and a schema nested in it included', () => {
    const a: RJSFSchema = Object(schema.properties?.a);
    const copy = looseSchema({ ...a, title: 'Mine' });
    expect(readSchema(copy, schema)).toMatchObject({ $ref: '#/$defs/tree', title: 'Mine' });
    expect(readSchema(copy, schema)).toBe(readSchema(copy, schema));
    const nesting = looseSchema({ $anchor: 'mine', properties: { x: { $ref: '#leaf', default: 'q' }, any: true } });
    expect(JSON.parse(JSON.stringify(readSchema(nesting, schema)))).toEqual({
      properties: { x: { $ref: '#/$defs/leaf', default: 'q' }, any: true },
    });
    expect(readSchema(readSchema(nesting, schema), schema)).toBe(readSchema(nesting, schema));
  });

  it('is read as it is when every reference in it is a pointer from the root, which the root it is read by keeps', () => {
    const plain = looseSchema({
      $anchor: 'kept',
      properties: { p: { $ref: '#/$defs/leaf' }, q: { $ref: '#' }, r: { type: 'string' } },
    });
    expect(readSchema(plain, schema)).toBe(plain);
  });

  it('is the value it is when it is no object, as a boolean schema is none', () => {
    const always: RJSFSchema = JSON.parse('true');
    expect(readSchema(always, schema)).toBe(always);
  });

  it('is read once when it holds itself', () => {
    const loop = looseSchema({ properties: { l: { $ref: '#leaf' } } });
    Reflect.set(Object(loop.properties), 'self', loop);
    const found = readSchema(loop, schema);
    expect(found.properties?.l).toMatchObject({ $ref: '#/$defs/leaf' });
    expect(found.properties?.self).toBe(loop);
  });

  // The root is handed out by then, so it takes no further copy: the reference stays one nothing resolves
  it('names nothing by a reference to a subschema that reads another way reached from the root alone', () => {
    const nested = looseSchema({
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { a: { $ref: 'm' } },
      $defs: {
        m: {
          $id: 'm',
          $dynamicAnchor: 'n',
          properties: { p: { $ref: 'r' } },
          $defs: { r: { $id: 'r', $dynamicRef: 'm2#n' } },
        },
        m2: { $id: 'm2', $dynamicAnchor: 'n', type: 'string' },
      },
    });
    expect(readRootSchema(nested).$defs?.m).toMatchObject({
      properties: { p: { $ref: '#/$defs/m/$defs/r' } },
      $defs: { r: { $ref: '#/$defs/m' } },
    });
    expect(readSchema(looseSchema({ $ref: 'r' }), nested)).toMatchObject({ $ref: 'https://example.com/r' });
    expect(readSchema(looseSchema({ $ref: 'm' }), nested)).toMatchObject({ $ref: '#/$defs/m' });
  });
});

/** A root whose `n` levels each hold two schemas declaring the anchor `t{i}`, each reaching both schemas of the next
 * level, so the schema `G` the last level reaches, whose `p{i}` names `t{i}`, reads another way on each of 2^n paths
 */
function doubling(n: number) {
  const levels = Array.from({ length: n }, (_, i) => i);
  const next = (i: number, side: string) => (i + 1 < n ? `L${i + 1}${side}` : 'G');
  const $defs: Record<string, object> = Object.fromEntries(
    levels.flatMap((i) =>
      ['A', 'B'].map((side) => [
        `L${i}${side}`,
        {
          $id: `L${i}${side}`,
          $dynamicAnchor: `t${i}`,
          properties: { a: { $ref: next(i, 'A') }, b: { $ref: next(i, 'B') } },
        },
      ]),
    ),
  );
  $defs.G = {
    $id: 'G',
    properties: Object.fromEntries(levels.map((i) => [`p${i}`, { $dynamicRef: `#t${i}` }])),
    $defs: Object.fromEntries(levels.map((i) => [`t${i}`, { $dynamicAnchor: `t${i}`, type: 'string' }])),
  };
  return looseSchema({
    $schema: JSON_SCHEMA_DRAFT_2020_12,
    $id: 'https://example.com/root',
    properties: { a: { $ref: 'L0A' }, b: { $ref: 'L0B' } },
    $defs,
  });
}

describe('a root whose copies double with each anchor name two schemas on a path bind', () => {
  it('is read with a copy for each way a subschema reads under the cap', () => {
    const copies = Object.keys(readRootSchema(doubling(3)).$defs ?? {}).filter((name) => name.startsWith('__rjsf'));
    expect(copies.length).toBeGreaterThan(8);
    expect(copies.length).toBeLessThan(MAX_STATIC_COPIES);
  });

  it('throws once the rewrite would take more copies than the cap, naming it and the anchors', () => {
    expect(() => readRootSchema(doubling(14))).toThrow(
      `Reading $dynamicRef and $recursiveRef as $ref takes over ${MAX_STATIC_COPIES} copies of subschemas`,
    );
    expect(() => readRootSchema(doubling(14))).toThrow(
      /one for each combination of schemas the anchors bind on a path: "t0", .*"t13"$/,
    );
  });
});

/** A root naming `count` wrappers that each bind the anchor and reach one schema `base` reading it, so `base` reads
 * another way under each wrapper, though no path binds two anchors
 */
function binders(count: number, recursive: boolean) {
  const anchor = recursive ? { $recursiveAnchor: true } : { $dynamicAnchor: 'node' };
  const wrappers = Array.from({ length: count }, (_, j) => `w${j}`);
  return looseSchema({
    $schema: recursive ? JSON_SCHEMA_DRAFT_2019_09 : JSON_SCHEMA_DRAFT_2020_12,
    $id: 'https://x/root',
    properties: Object.fromEntries(wrappers.map((w) => [w, { $ref: `https://x/${w}` }])),
    $defs: {
      base: {
        $id: 'https://x/base',
        ...anchor,
        type: 'object',
        properties: { kid: recursive ? { $recursiveRef: '#' } : { $dynamicRef: '#node' } },
      },
      ...Object.fromEntries(wrappers.map((w) => [w, { $id: `https://x/${w}`, ...anchor, $ref: 'https://x/base' }])),
    },
  });
}

describe('a root whose copies grow by one with each schema binding one anchor', () => {
  it('names the $dynamicAnchor once its binders take the copies past the cap', () => {
    expect(() => readRootSchema(binders(MAX_STATIC_COPIES + 1, false))).toThrow(
      /one for each combination of schemas the anchors bind on a path: "node"$/,
    );
  });

  it('names $recursiveAnchor once its binders take the copies past the cap', () => {
    expect(() => readRootSchema(binders(MAX_STATIC_COPIES + 1, true))).toThrow(
      /one for each combination of schemas the anchors bind on a path: \$recursiveAnchor$/,
    );
  });
});

/** A root of `count` definitions, each reaching three others by a `$ref`, beside a tree its `$dynamicRef` reaches,
 * with each `$ref` read through a getter that counts how often the rewrite reads one
 */
function countedRefs(count: number, extraAnchor: boolean) {
  const reads = { count: 0 };
  const ref = (to: string) =>
    Object.defineProperty({}, '$ref', {
      enumerable: true,
      get: () => {
        reads.count += 1;
        return to;
      },
    });
  const $defs: Record<string, object> = Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `d${i}`,
      { properties: Object.fromEntries([1, 2, 3].map((j) => [`r${j}`, ref(`#/$defs/d${(i + 7 * j) % count}`)])) },
    ]),
  );
  $defs.tree = { $id: 'tree', $dynamicAnchor: 'node', properties: { kid: { $dynamicRef: '#node' } } };
  if (extraAnchor) {
    $defs.other = { $id: 'other', $dynamicAnchor: 'node', properties: { up: { $ref: 'tree' } } };
  }
  const schema = looseSchema({
    $schema: JSON_SCHEMA_DRAFT_2020_12,
    $id: 'https://example.com/form',
    properties: { a: { $ref: '#/$defs/d0' }, t: { $ref: 'tree' }, o: { $ref: 'other' } },
    $defs,
  });
  return { schema, reads };
}

describe('the work a rewrite takes', () => {
  const COUNT = 200;

  it('leaves a reference that names nothing as it resolves beside an anchor bound two ways', () => {
    const schema = {
      $schema: JSON_SCHEMA_DRAFT_2020_12,
      $id: 'https://example.com/form',
      properties: { a: { $ref: 'strict' }, b: { $ref: 'tree' }, c: { $ref: 'missing' } },
      $defs: trees({ $dynamicRef: '#node' }, { $dynamicAnchor: 'node' }),
    };
    expect(read(schema)).toMatchObject({
      properties: { b: { $ref: '#/$defs/tree' }, c: { $ref: 'https://example.com/missing' } },
      $defs: { tree: treeWith('#/$defs/tree'), __rjsf_static_1: treeWith('#/$defs/strict') },
    });
  });

  it('reads each reference a few times, not once for each reference reaching it, with no anchor bound two ways', () => {
    const { schema, reads } = countedRefs(COUNT, false);
    const found = readRootSchema(schema);
    expect(JSON.parse(JSON.stringify(found.$defs?.tree))).toEqual({ properties: { kid: { $ref: '#/$defs/tree' } } });
    expect(found.$defs?.d0).toMatchObject({ properties: { r1: { $ref: '#/$defs/d7' } } });
    expect(reads.count).toBeLessThan(20 * 3 * COUNT);
  });

  it('reads each reference a few times, not once for each reference reaching it, with an anchor bound two ways', () => {
    const { schema, reads } = countedRefs(COUNT, true);
    const found = readRootSchema(schema);
    expect(JSON.parse(JSON.stringify(found.$defs))).toMatchObject({
      tree: { properties: { kid: { $ref: '#/$defs/tree' } } },
      __rjsf_static_1: { properties: { kid: { $ref: '#/$defs/other' } } },
    });
    expect(reads.count).toBeLessThan(20 * 3 * COUNT);
  });
});
