import {
  englishStringTranslator,
  optionPlace,
  renderedOptionTitles,
  renderedOptionsUiSchema,
  resolveUiSchema,
  withOptionListEntries,
} from '../../src/index.ts';
import type { CustomMergeAllOf, FormFieldState, RJSFSchema, UiSchema } from '../../src/index.ts';
import fieldShownOption from '../../src/schema/fieldShownOption.ts';
import parseSchemaGraph from '../../src/schema/graph/parseSchemaGraph.ts';
import { retrieveSchema } from '../../src/schema/index.ts';
import shallowAllOfMerge from '../../src/schema/shallowAllOfMerge.ts';
import { writtenListOf, writtenOptionIndices } from '../../src/schema/writtenTrace.ts';
import getTestValidator from '../testUtils/getTestValidator.ts';

const testValidator = getTestValidator({});

const A: RJSFSchema = { properties: { a: { type: 'string' } } };
const B: RJSFSchema = { properties: { b: { type: 'string' } } };
const C: RJSFSchema = { properties: { c: { type: 'string' } } };
const D: RJSFSchema = { properties: { d: { type: 'string' } } };
const uiA: UiSchema = { 'ui:title': 'A' };
const uiB: UiSchema = { 'ui:title': 'B' };
const uiSchema: UiSchema = { oneOf: [uiA, uiB] };

/** The entries the field `field` of the root `root` reads, retrieved as `SchemaField` retrieves it */
function entriesOf(field: RJSFSchema, root: RJSFSchema = field, customMergeAllOf?: CustomMergeAllOf) {
  const view = retrieveSchema({ validator: testValidator, customMergeAllOf }, field, root);
  return renderedOptionsUiSchema(uiSchema, view, root);
}

describe('renderedOptionsUiSchema()', () => {
  it('hands back the entries it reordered as they stand', () => {
    const root: RJSFSchema = { type: 'object', oneOf: [A, B], allOf: [{ oneOf: [B] }] };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    const ordered = renderedOptionsUiSchema(uiSchema, view, root);
    expect(ordered).toEqual([uiB]);
    expect(renderedOptionsUiSchema({ oneOf: ordered }, view, root)).toBe(ordered);
  });
  describe('for a copy of a view', () => {
    const uiC: UiSchema = { 'ui:title': 'C' };
    const root: RJSFSchema = { type: 'object', oneOf: [A, B, C], allOf: [{ oneOf: [B, C] }] };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    const retrieve = (schema: RJSFSchema) => retrieveSchema({ validator: testValidator }, schema, root);

    it('orders the entries as for the view where the copy keeps its list, and for its view and a copy of that', () => {
      const entries: UiSchema = { oneOf: [uiA, uiB, uiC] };
      const copy: RJSFSchema = { ...view, title: 'Copy' };
      const copyView = retrieve(copy);
      const again = retrieve({ ...copyView, description: 'Again' });
      for (const schema of [copy, copyView, again]) {
        expect(renderedOptionsUiSchema(entries, schema, root)).toEqual([uiB, uiC]);
      }
    });
    it('hands back the entries as they stand where the copy puts a list of its own in place of it', () => {
      const entries: UiSchema = { oneOf: [uiC, uiB] };
      const copy: RJSFSchema = { ...view, oneOf: [...(view.oneOf ?? [])].reverse() };
      for (const schema of [copy, retrieve(copy)]) {
        expect(renderedOptionsUiSchema(entries, schema, root)).toBe(entries.oneOf);
      }
    });
  });
  it.each<[string, RJSFSchema]>([
    ['an allOf entry', { allOf: [{ oneOf: [C, D] }] }],
    ['a then', { if: true, then: { oneOf: [C, D] } }],
  ])(
    "gives each option %s's list rebuilds with the field's own the entry of the option it was built from",
    (_, rest) => {
      expect(entriesOf({ type: 'object', oneOf: [A, B], ...rest })).toEqual([uiA, uiA, uiB, uiB]);
    },
  );

  // The branch's `type` or `$ref` would win over the field option's, collapsing pairs built from different options
  it.each<[string, RJSFSchema['oneOf'], RJSFSchema]>([
    ['an integer meeting a number', [{ type: 'string' }, { type: 'number' }], { type: 'integer', minimum: 1 }],
    ['one of a list of types', [{ type: 'number' }, { type: ['string', 'null'] }], { type: 'null' }],
  ])(
    "gives the option a then's list rebuilds from the field's option sharing its type, %s, that option's entry",
    (_, oneOf, option) => {
      const field: RJSFSchema = { oneOf, if: true, then: { oneOf: [option] } };
      expect(entriesOf(field)).toEqual([uiB]);
    },
  );

  it("gives each option built from two $refs the entry of the field's option, under a then (#6033)", () => {
    const field: RJSFSchema = {
      definitions: { A, B, C, D },
      type: 'object',
      oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }],
      if: true,
      then: { oneOf: [{ $ref: '#/definitions/C' }, { $ref: '#/definitions/D' }] },
    };
    expect(entriesOf(field)).toEqual([uiA, uiA, uiB, uiB]);
  });

  it("gives each option a then's list rebuilds over an allOf entry's the entry of the field's option it was built from", () => {
    const E: RJSFSchema = { properties: { e: { type: 'string' } } };
    const F: RJSFSchema = { properties: { f: { type: 'string' } } };
    const field: RJSFSchema = {
      type: 'object',
      oneOf: [A, B],
      allOf: [{ oneOf: [C, D] }],
      if: true,
      then: { oneOf: [E, F] },
    };
    expect(entriesOf(field)).toEqual([uiA, uiA, uiA, uiA, uiB, uiB, uiB, uiB]);
  });

  it('follows a $ref to the list the field declares through it', () => {
    const root: RJSFSchema = {
      definitions: { field: { type: 'object', oneOf: [A, B], allOf: [{ oneOf: [C, D] }] } },
      type: 'object',
      properties: { p: { $ref: '#/definitions/field' } },
    };
    const field = root.properties?.p as RJSFSchema;
    expect(entriesOf(field, root)).toEqual([uiA, uiA, uiB, uiB]);
  });

  it("reads the list of the field's first declaration holding one, for a field declared in two places", () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', oneOf: [A, B] } },
      allOf: [{ properties: { p: { oneOf: [C, D] } } }],
    };
    const view = retrieveSchema({ validator: testValidator }, root, root, {});
    expect(entriesOf(view.properties?.p as RJSFSchema, root)).toEqual([uiA, uiA, uiB, uiB]);
  });

  // The branch's list is merged over the field's own, which the entries describe (#5953)
  it("reads the field's own list rather than that of a parent's then declaring it", () => {
    const root: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object', oneOf: [A, B] } },
      if: true,
      then: { properties: { p: { oneOf: [C, D] } } },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root, {});
    expect(entriesOf(view.properties?.p as RJSFSchema, root)).toEqual([uiA, uiA, uiB, uiB]);
  });

  // The then's list is the left one in the last merge, so each option is handed back as the then writes it
  const pinned = (kind: string): RJSFSchema => ({ properties: { kind: { const: kind } }, required: ['kind'] });
  it.each<[string, RJSFSchema[], UiSchema[]]>([
    ['narrows', [pinned('b')], [uiB]],
    ['reorders', [pinned('b'), pinned('a')], [uiB, uiA]],
  ])("gives each option of an allOf entry's list a parent's then %s the entry of that option", (_, branch, entries) => {
    const root = structuredClone({
      type: 'object',
      allOf: [{ properties: { p: { type: 'object', oneOf: [pinned('a'), pinned('b')] } } }],
      if: true,
      then: { properties: { p: { oneOf: branch } } },
    }) as RJSFSchema;
    const view = retrieveSchema({ validator: testValidator }, root, root, {});
    expect(entriesOf(view.properties?.p as RJSFSchema, root)).toEqual(entries);
  });

  it("gives the constant an allOf entry narrows a list of $refs to the entry of the field's $ref it names", () => {
    const ref = (name: string): RJSFSchema => ({ $ref: `#/definitions/${name}` });
    const field: RJSFSchema = {
      definitions: { S: { type: 'string', default: 'zzz' }, A: { const: 'a' }, B: { const: 'b' } },
      oneOf: [ref('S'), ref('A'), ref('B')],
      allOf: [{ oneOf: [ref('B')] }],
    };
    const entries: UiSchema[] = [{ 'ui:title': 'S' }, uiA, uiB];
    const view = retrieveSchema({ validator: testValidator }, field, field);
    expect(renderedOptionsUiSchema({ oneOf: entries }, view, field)).toEqual([uiB]);
  });

  // Each option of the then's list equals both of the field's but for annotations, so it stands for the one it is titled
  // as, or for each in turn
  const sized = (title: string, size: number): RJSFSchema => ({
    title,
    properties: { size: { type: 'number', default: size } },
  });
  it.each<[string, string, RJSFSchema[], UiSchema[]]>([
    ['relabels', 'an allOf entry', [sized('Small', 20), sized('Large', 200)], [uiA, uiB]],
    ['narrows', 'an allOf entry', [sized('Large', 200)], [uiB]],
    ['reorders', 'an allOf entry', [sized('Large', 200), sized('Small', 20)], [uiB, uiA]],
    ['narrows', 'the parent', [sized('Large', 200)], [uiB]],
    [
      'relabels untitled',
      'an allOf entry',
      [{ ...sized('Small', 20), title: undefined }, sized('Other', 200)],
      [uiA, uiB],
    ],
  ])(
    "gives each option a parent's then %s in %s's list of options equal but for annotations its own option's entry",
    (_, where, branch, entries) => {
      const p: RJSFSchema = { type: 'object', oneOf: [sized('Small', 10), sized('Large', 100)] };
      const declared = where === 'the parent' ? { properties: { p } } : { allOf: [{ properties: { p } }] };
      const root = structuredClone({
        type: 'object',
        ...declared,
        if: true,
        then: { properties: { p: { oneOf: branch } } },
      }) as RJSFSchema;
      const view = retrieveSchema({ validator: testValidator }, root, root, {});
      expect(entriesOf(view.properties?.p as RJSFSchema, root)).toEqual(entries);
    },
  );

  // An option holding the then's option's annotations stands for it over an earlier one holding only its title, and
  // an option the then adds past the field's list reads the entry of the first it equals, as the merge pairs it
  const ordered = (size: number, required: string[]): RJSFSchema => ({
    properties: { size: { type: 'number', default: size }, a: {}, b: {} },
    required,
  });
  it.each<[string, string, RJSFSchema[], RJSFSchema[], (UiSchema | undefined)[]]>([
    [
      'reorders required',
      'an allOf entry',
      [ordered(10, ['a', 'b']), ordered(100, ['a', 'b'])],
      [ordered(100, ['b', 'a'])],
      [uiB],
    ],
    ['holds annotations', 'the parent', [sized('Small', 10), sized('Small', 100)], [sized('Small', 100)], [uiB]],
    [
      'adds an option',
      'an allOf entry',
      [sized('Small', 10), sized('Large', 100)],
      [sized('X', 1), sized('Y', 2), sized('Z', 3)],
      [uiA, uiB, undefined],
    ],
  ])("gives each option of a then that %s in %s's list its own option's entry", (_, where, own, branch, entries) => {
    const p: RJSFSchema = { type: 'object', oneOf: own };
    const declared = where === 'the parent' ? { properties: { p } } : { allOf: [{ properties: { p } }] };
    const root = structuredClone({
      type: 'object',
      ...declared,
      if: true,
      then: { properties: { p: { oneOf: branch } } },
    }) as RJSFSchema;
    const view = retrieveSchema({ validator: testValidator }, root, root, {});
    expect(entriesOf(view.properties?.p as RJSFSchema, root)).toEqual(entries);
  });

  // A customMergeAllOf hands back the then's options, copies of the field's as parsed JSON holds them, as written,
  // which replace the field's, so each reads the entry at its own position
  it.each<[string, RJSFSchema[]]>([
    ['narrows', [{ ...B }, { ...C }]],
    ['reorders', [{ ...C }, { ...A }]],
  ])(
    "gives each option of a then that %s the field's list the entry at its position under a customMergeAllOf",
    (_, branch) => {
      const customMergeAllOf = (schema: RJSFSchema) => shallowAllOfMerge(schema) as RJSFSchema;
      const root = structuredClone({
        type: 'object',
        properties: { p: { type: 'object', oneOf: [A, B, C] } },
        if: true,
        then: { properties: { p: { oneOf: branch } } },
      }) as RJSFSchema;
      const view = retrieveSchema({ validator: testValidator, customMergeAllOf }, root, root, {});
      expect(entriesOf(view.properties?.p as RJSFSchema, root, customMergeAllOf)).toEqual([uiA, uiB]);
    },
  );

  // The then's options are constants, which the view hands out resolved, each resolving a `$ref` the field's own list
  // writes, which it stands for wherever it sits
  it("gives each constant of a then that reorders the field's list of $refs its $ref's entry under a customMergeAllOf", () => {
    const customMergeAllOf = (schema: RJSFSchema) => shallowAllOfMerge(schema) as RJSFSchema;
    const ref = (name: string): RJSFSchema => ({ $ref: `#/definitions/${name}` });
    const root = structuredClone({
      definitions: { S: { type: 'string', default: 'zzz' }, A: { const: 'a' }, B: { const: 'b' } },
      type: 'object',
      properties: { p: { oneOf: [ref('S'), ref('A'), ref('B')] } },
      if: true,
      then: { properties: { p: { oneOf: [ref('B'), ref('A')] } } },
    }) as RJSFSchema;
    const view = retrieveSchema({ validator: testValidator, customMergeAllOf }, root, root, {});
    const p = retrieveSchema({ validator: testValidator, customMergeAllOf }, view.properties?.p as RJSFSchema, root);
    expect(renderedOptionsUiSchema({ oneOf: [{ 'ui:title': 'S' }, uiA, uiB] }, p, root)).toEqual([uiB, uiA]);
  });

  // The option the then keeps is merged again with the second entry's, so it is traced through its first source
  it("gives the option a parent's then narrows an allOf entry's list to, merged with another entry's, its own entry", () => {
    const pinned = (kind: string): RJSFSchema => ({ properties: { [kind]: { type: 'string' } }, required: [kind] });
    const root = structuredClone({
      type: 'object',
      allOf: [
        { properties: { p: { type: 'object', oneOf: [pinned('a'), pinned('b')] } } },
        { properties: { p: { oneOf: [pinned('c')] } } },
      ],
      if: true,
      then: { properties: { p: { oneOf: [pinned('b')] } } },
    }) as RJSFSchema;
    const view = retrieveSchema({ validator: testValidator }, root, root, {});
    expect(entriesOf(view.properties?.p as RJSFSchema, root)).toEqual([uiB]);
  });

  const weighted = (title: string, value: number): RJSFSchema => ({
    title,
    properties: { w: { type: 'number', default: value } },
  });
  const phone: RJSFSchema = { title: 'Phone', type: 'string' };
  const num: RJSFSchema = { title: 'Num', type: 'number' };
  // The field's option as written, else one a then repeats under its title, keeps the entry
  it.each<[string, RJSFSchema[], RJSFSchema[], (number | undefined)[], (string | undefined)[]]>([
    [
      'as written',
      [weighted('S', 10), weighted('L', 100)],
      [weighted('S', 10), weighted('L', 100), weighted('H', 1000)],
      [0, 1, undefined],
      [undefined, undefined, 'H'],
    ],
    [
      'with other defaults',
      [weighted('S', 10), weighted('L', 100)],
      [weighted('S', 20), weighted('L', 200), weighted('H', 1000)],
      [0, 1, undefined],
      ['Small', 'Large', 'H'],
    ],
    [
      'with other defaults, between them',
      [weighted('S', 10), weighted('L', 100)],
      [weighted('S', 20), weighted('M', 50), weighted('L', 200)],
      [0, undefined, 1],
      ['Small', 'M', 'Large'],
    ],
    [
      'with a description',
      [phone, num],
      [{ ...phone, description: 'x' }, { title: 'Email', type: 'string' }, num],
      [0, undefined, 1],
      ['Small', 'Email', undefined],
    ],
    [
      'under a new title',
      [phone, num],
      [{ ...phone, title: 'Mobile' }, { title: 'Email', type: 'string' }, num],
      [0, undefined, 1],
      ['Small', 'Email', undefined],
    ],
    [
      'as a $ref',
      [{ $ref: '#/$defs/Phone' }, num],
      [{ $ref: '#/$defs/Phone' }, { title: 'Email', type: 'string' }, num],
      [0, undefined, 1],
      [undefined, 'Email', undefined],
    ],
    [
      'as a $ref, under its title after another',
      [{ $ref: '#/$defs/Phone' }, num],
      [{ title: 'Email', type: 'string' }, { ...phone, description: 'x' }, num],
      [undefined, 0, 1],
      ['Email', 'Small', undefined],
    ],
  ])(
    "reads no entry for an option a then adds beside one repeating the field's %s, equal to it but for its annotations",
    (_, own, branch, entries, titles) => {
      const field: RJSFSchema = {
        $defs: { Phone: phone },
        type: 'object',
        anyOf: own,
        if: true,
        then: { anyOf: branch },
      };
      const view = retrieveSchema({ validator: testValidator }, field, field);
      const ui: UiSchema[] = [{ 'ui:title': 'Small' }, { 'ui:title': 'Large' }];
      expect(renderedOptionsUiSchema({ anyOf: ui }, view, field)).toEqual(
        entries.map((index) => (index === undefined ? undefined : ui[index])),
      );
      expect(renderedOptionTitles({ anyOf: ui }, view, field, englishStringTranslator)).toEqual(titles);
      // The defaults read the entry the field renders the option with
      expect(writtenOptionIndices(view.anyOf as RJSFSchema[], own, field)).toEqual(entries.map((index) => index ?? -1));
    },
  );

  it.each<[string, string[], number[]]>([
    ['narrows', ['b', 'c'], [1, 2]],
    ['reverses', ['c', 'b', 'a'], [2, 1, 0]],
  ])(
    "gives each option a parent's then %s an allOf entry's list of $refs to, written inline, its own option's entry",
    (_, keys, entries) => {
      const pinned = (key: string): RJSFSchema => ({
        title: key.toUpperCase(),
        properties: { [key]: { type: 'string' } },
        required: [key],
      });
      const root: RJSFSchema = {
        $defs: { A: pinned('a'), B: pinned('b'), C: pinned('c') },
        type: 'object',
        allOf: [
          {
            properties: {
              p: { type: 'object', oneOf: ['A', 'B', 'C'].map((name) => ({ $ref: `#/$defs/${name}` })) },
            },
          },
        ],
        if: true,
        then: { properties: { p: { oneOf: keys.map(pinned) } } },
      };
      const parent = retrieveSchema({ validator: testValidator }, root, root, { p: {} });
      const view = retrieveSchema({ validator: testValidator }, parent.properties?.p as RJSFSchema, root, {});
      const ui: UiSchema[] = [{ 'ui:title': 'U0' }, { 'ui:title': 'U1' }, { 'ui:title': 'U2' }];
      expect(renderedOptionsUiSchema({ oneOf: ui }, view, root)).toEqual(entries.map((index) => ui[index]));
    },
  );

  it('reads the entries of a list holding a null option, as a schema built in code can', () => {
    const field = { type: 'object', anyOf: [null, { title: 'A', ...A }] } as unknown as RJSFSchema;
    const view = retrieveSchema({ validator: testValidator }, field, field);
    const ui = { anyOf: [uiA, uiB] };
    expect(renderedOptionsUiSchema(ui, view, field)).toEqual([uiA, uiB]);
    expect(renderedOptionTitles(ui, view, field, englishStringTranslator)).toEqual([undefined, undefined]);
  });

  // The `then` is merged over the dependency's declaration, whose options come first in each pair
  it.each<[string, Record<string, RJSFSchema>]>([
    ['only branches declare', {}],
    ['whose own declaration holds no list', { p: { type: 'object' } }],
  ])('reads the list the other declarations are merged over, for a field %s', (_, own) => {
    const root: RJSFSchema = {
      type: 'object',
      properties: { x: { type: 'string' }, ...own },
      if: true,
      then: { properties: { p: { type: 'object', oneOf: [C, D] } } },
      dependencies: { x: { properties: { p: { oneOf: [A, B] } } } },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root, { x: '1', p: {} });
    expect(entriesOf(view.properties?.p as RJSFSchema, root)).toEqual([uiA, uiA, uiB, uiB]);
  });

  it('hands back the entries as they stand for a schema retrieveSchema() did not hand out', () => {
    const field: RJSFSchema = { type: 'object', oneOf: [A, B], allOf: [{ oneOf: [C, D] }] };
    expect(renderedOptionsUiSchema(uiSchema, field, field)).toBe(uiSchema.oneOf);
  });

  it('hands back the entries as they stand where no merge rebuilds the list', () => {
    expect(entriesOf({ type: 'object', oneOf: [A, B] })).toBe(uiSchema.oneOf);
  });

  // Each option then reads the entry at its own position, as the field's lists sit only in `allOf` entries
  it('hands back the entries as they stand where the field declares no list of its own', () => {
    expect(entriesOf({ type: 'object', allOf: [{ oneOf: [A, B] }, { oneOf: [C, D] }] })).toBe(uiSchema.oneOf);
  });

  it("hands back the entries as they stand where a customMergeAllOf's options keep no record of their sources", () => {
    const customMergeAllOf = (schema: RJSFSchema) => shallowAllOfMerge(schema) as RJSFSchema;
    expect(entriesOf({ type: 'object', oneOf: [A, B], allOf: [{ oneOf: [C, D] }] }, undefined, customMergeAllOf)).toBe(
      uiSchema.oneOf,
    );
  });

  it('gives none where the uiSchema lists no entries, or the field offers no options', () => {
    const view = retrieveSchema({ validator: testValidator }, { type: 'object', oneOf: [A, B] });
    expect(renderedOptionsUiSchema({}, view, view)).toBeUndefined();
    expect(renderedOptionsUiSchema(undefined, view, view)).toBeUndefined();
    const plain: RJSFSchema = { type: 'object' };
    expect(renderedOptionsUiSchema(uiSchema, plain, plain)).toBeUndefined();
  });
});

describe('withOptionListEntries()', () => {
  const uiC: UiSchema = { 'ui:title': 'C' };
  const uiD: UiSchema = { 'ui:title': 'D', d: { 'ui:placeholder': 'D' } };
  const optionDeclaration: RJSFSchema = { oneOf: [C, D] };
  const root: RJSFSchema = {
    type: 'object',
    properties: { p: { type: 'object', oneOf: [A, B] } },
    oneOf: [{ properties: { p: optionDeclaration } }],
  };
  /** The view of `p` its field reads, met with the declaration of the option selected beside the object */
  function viewOfP(schema: RJSFSchema = root) {
    const field = retrieveSchema({ validator: testValidator }, schema, schema, {}, false, 0);
    return retrieveSchema({ validator: testValidator }, field.properties!.p as RJSFSchema, schema, {});
  }

  it("reads each pair's entry from both lists, the option's over the object's, and names each half by its own", () => {
    const view = viewOfP();
    const entries = withOptionListEntries([uiA, uiB], optionDeclaration, [uiC, uiD]);
    const paired = renderedOptionsUiSchema({ oneOf: entries }, view, root);
    expect(paired).toEqual([uiC, uiD, { ...uiB, ...uiC }, { ...uiB, ...uiD }]);
    expect(renderedOptionsUiSchema({ oneOf: entries }, view, root)).toBe(paired);
    expect(renderedOptionTitles({ oneOf: entries }, view, root, englishStringTranslator)).toEqual([
      'A, C',
      'A, D',
      'B, C',
      'B, D',
    ]);
  });

  it("reads the option's entries alone where the object declares no list of its own, whatever entries it gives", () => {
    const schema: RJSFSchema = {
      type: 'object',
      properties: { p: { type: 'object' } },
      oneOf: [{ properties: { p: optionDeclaration } }],
    };
    const stray: UiSchema = { 'ui:description': 'Stray' };
    const entries = withOptionListEntries([stray, stray], optionDeclaration, [uiC, uiD]);
    expect(renderedOptionsUiSchema({ oneOf: entries }, viewOfP(schema), schema)).toEqual([uiC, uiD]);
  });

  it('keeps the record on the copy resolveUiSchema() merges the ui:definitions entries of the options into', () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: { A },
      properties: { p: { type: 'object', oneOf: [{ $ref: '#/definitions/A' }, B] } },
      oneOf: [{ properties: { p: optionDeclaration } }],
    };
    const uiSchemaDefinitions = { '#/definitions/A': { 'ui:title': 'DefA' } };
    const entries = withOptionListEntries([], optionDeclaration, [uiC, uiD]);
    const resolved = resolveUiSchema(
      schema.properties!.p as RJSFSchema,
      { oneOf: entries },
      {
        rootSchema: schema,
        uiSchemaDefinitions,
      },
    );
    expect(resolved.oneOf).not.toBe(entries);
    expect(
      renderedOptionTitles(resolved, viewOfP(schema), schema, englishStringTranslator, uiSchemaDefinitions),
    ).toEqual(['DefA, C', 'DefA, D', 'Option 2, C', 'Option 2, D']);
  });

  it("merges the option's entries over the object's where the option's declaration writes no list", () => {
    const declaration: RJSFSchema = { title: 'P' };
    const schema: RJSFSchema = { ...root, oneOf: [{ properties: { p: declaration } }] };
    const entries = withOptionListEntries([uiA, uiB], declaration, [uiC]);
    expect(renderedOptionsUiSchema({ oneOf: entries }, viewOfP(schema), schema)).toEqual([{ ...uiA, ...uiC }, uiB]);
    const fewer = withOptionListEntries([uiA], declaration, [uiC, uiD]);
    expect(renderedOptionsUiSchema({ oneOf: fewer }, viewOfP(schema), schema)).toEqual([{ ...uiA, ...uiC }, uiD]);
  });

  it("reads the object's entries as for any field where an option can't be traced to the option's list", () => {
    const view = retrieveSchema({ validator: testValidator }, root.properties!.p as RJSFSchema, root, {});
    const entries = withOptionListEntries([uiA, uiB], optionDeclaration, [uiC, uiD]);
    expect(renderedOptionsUiSchema({ oneOf: entries }, view, root)).toEqual([uiA, uiB]);
  });

  it("reads the object's entries as for any field where the declaration isn't one the root holds", () => {
    const entries = withOptionListEntries([uiA, uiB], true, [uiC, uiD]);
    expect(renderedOptionsUiSchema({ oneOf: entries }, viewOfP(), root)).toEqual([uiA, uiA, uiB, uiB]);
  });
});

describe('writtenListOf()', () => {
  it('finds no list through a $ref to a boolean schema', () => {
    const graph = parseSchemaGraph({ definitions: { t: true }, $ref: '#/definitions/t' });
    expect(writtenListOf(graph, 0, 'oneOf')).toBeUndefined();
  });

  it('finds no list through a cycle of $refs holding none', () => {
    const graph = parseSchemaGraph({
      definitions: { x: { $ref: '#/definitions/y' }, y: { $ref: '#/definitions/x' } },
      $ref: '#/definitions/x',
    });
    expect(writtenListOf(graph, 0, 'oneOf')).toBeUndefined();
  });
});

describe('renderedOptionTitles()', () => {
  const titled = (title: string, option: RJSFSchema): RJSFSchema => ({ title, ...option });
  /** The titles the field `field` labels its options with, retrieved as `SchemaField` retrieves it */
  const titlesOf = (field: RJSFSchema, ui?: UiSchema) =>
    renderedOptionTitles(
      ui,
      retrieveSchema({ validator: testValidator }, field, field),
      field,
      englishStringTranslator,
    );
  const own = [titled('A', A), titled('B', B)];
  const other = [titled('C', C), titled('D', D)];

  it.each<[string, RJSFSchema]>([
    ['an allOf entry', { allOf: [{ oneOf: other }] }],
    ['a then', { if: true, then: { oneOf: other } }],
  ])("titles each option %s's list rebuilds with the field's own by the options it was built from", (_, rest) => {
    expect(titlesOf({ type: 'object', oneOf: own, ...rest })).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
  });

  it.each<[string, UiSchema]>([
    ['ui:title', { 'ui:title': 'UI-A' }],
    ['ui:options.title', { 'ui:options': { title: 'UI-A' } }],
  ])("titles the field's option by the %s of its entry, and the others by their titles", (_, entry) => {
    const ui: UiSchema = { oneOf: [entry, {}] };
    expect(titlesOf({ type: 'object', oneOf: own, allOf: [{ oneOf: other }] }, ui)).toEqual([
      'UI-A, C',
      'UI-A, D',
      'B, C',
      'B, D',
    ]);
  });

  it('titles the options by entries renderedOptionsUiSchema() ordered already, as a field handed them reads them', () => {
    const field: RJSFSchema = { type: 'object', oneOf: own, allOf: [{ oneOf: other }] };
    const view = retrieveSchema({ validator: testValidator }, field, field);
    const ordered = renderedOptionsUiSchema({ oneOf: [{ 'ui:title': 'UI-A' }, { 'ui:title': 'UI-B' }] }, view, field);
    expect(renderedOptionTitles({ oneOf: ordered }, view, field, englishStringTranslator)).toEqual([
      'UI-A, C',
      'UI-A, D',
      'UI-B, C',
      'UI-B, D',
    ]);
  });

  it('titles each option a then rebuilds over an allOf entry by all three options it was built from', () => {
    const field: RJSFSchema = {
      type: 'object',
      oneOf: [titled('A', A)],
      allOf: [{ oneOf: [titled('C', C)] }],
      if: true,
      then: { oneOf: [titled('E', { properties: { e: { type: 'string' } } })] },
    };
    expect(titlesOf(field)).toEqual(['A, E, C']);
  });

  // A later option equal to an earlier one but for its annotations relabels it
  it.each<[string, RJSFSchema, string[]]>([
    [
      "a then relabelling the field's option",
      { oneOf: own, if: true, then: { oneOf: [titled('New A', A)] } },
      ['New A'],
    ],
    [
      'a then relabelling an option of an allOf entry',
      {
        oneOf: [titled('A', A)],
        allOf: [{ oneOf: [titled('C', C)] }],
        if: true,
        then: { oneOf: [titled('New C', C)] },
      },
      ['A, New C'],
    ],
    [
      'a then relabelling an option of an allOf entry describing it',
      {
        oneOf: [titled('A', A)],
        allOf: [{ oneOf: [{ ...titled('C', C), description: 'An allOf entry describes C' }] }],
        if: true,
        then: { oneOf: [titled('New C', C)] },
      },
      ['A, New C'],
    ],
    [
      'a nested then relabelling an option of an allOf entry its parent then holds',
      {
        oneOf: [titled('A', A)],
        if: true,
        then: {
          allOf: [{ oneOf: [{ ...titled('C', C), description: 'An allOf entry describes C' }] }],
          if: true,
          then: { oneOf: [titled('New C', C)] },
        },
      },
      ['A, New C'],
    ],
    [
      'a then relabelling an option of an allOf entry naming a definition called then',
      {
        definitions: { then: { oneOf: [titled('C', C)] } },
        oneOf: [titled('A', A)],
        allOf: [{ $ref: '#/definitions/then' }],
        if: true,
        then: { oneOf: [titled('New C', C)] },
      },
      ['A, New C'],
    ],
    [
      'an allOf entry whose options differ from the field’s only in their defaults',
      {
        anyOf: [titled('Any', { properties: { w: { type: 'number' } } })],
        allOf: [
          {
            anyOf: [
              titled('Small', { properties: { w: { type: 'number', default: 10 } } }),
              titled('Large', { properties: { w: { type: 'number', default: 100 } } }),
            ],
          },
        ],
      },
      ['Small', 'Large'],
    ],
  ])('titles an option relabelled by %s by the later name alone', (_, rest, expected) => {
    expect(titlesOf({ type: 'object', ...rest })).toEqual(expected);
  });

  // A conjunction keeps its first option's annotations, so the rendered option and its label keep the field's (#6002)
  it.each<[string, RJSFSchema, string[]]>([
    [
      "an allOf entry retitling the field's option",
      { oneOf: own, allOf: [{ oneOf: [titled('A2', A), titled('C', C)] }] },
      ['A', 'B, C'],
    ],
    [
      "an allOf entry retitling the field's option without its description",
      {
        oneOf: [titled('A', { description: 'about A', ...A }), titled('B', B)],
        allOf: [{ oneOf: [titled('A2', A), titled('C', C)] }],
      },
      ['A', 'B, C'],
    ],
    [
      "an allOf entry retitling the field's option, writing a described property as true",
      {
        oneOf: [titled('A', { properties: { a: { description: 'about a' } } }), titled('B', B)],
        allOf: [{ oneOf: [titled('A2', { properties: { a: true } }), titled('C', C)] }],
      },
      ['A', 'B, C'],
    ],
  ])('titles an option %s by the name of the option it renders', (_, rest, expected) => {
    expect(titlesOf({ type: 'object', ...rest })).toEqual(expected);
  });

  // The uiSchema names the option as the field shows it, which a branch's title doesn't override
  // An empty ui:title names nothing, so the branch's title still relabels the option
  it.each([
    ['Alpha', 'Alpha'],
    ['A', 'A'],
    ['', 'New A'],
  ])('titles an option a then relabels, given the ui:title "%s", as "%s"', (uiTitle, expected) => {
    const field: RJSFSchema = { type: 'object', oneOf: own, if: true, then: { oneOf: [titled('New A', A)] } };
    expect(titlesOf(field, { oneOf: [{ 'ui:title': uiTitle }, {}] })).toEqual([expected]);
  });

  // An untitled relabelling names nothing, so the option keeps the name it had
  it('titles an option a then relabels without a title by its own name', () => {
    const field: RJSFSchema = {
      type: 'object',
      oneOf: own,
      if: true,
      then: { oneOf: [{ ...A, description: 'Pick A' }] },
    };
    expect(titlesOf(field)).toEqual(['A']);
  });

  // An option written as a `$ref` is commonly titled in its definition, which `MultiSchemaField` labels a lone one by
  it.each<[string, RJSFSchema]>([
    ['an allOf entry', { allOf: [{ oneOf: other }] }],
    ['a then', { if: true, then: { oneOf: other } }],
  ])("titles an option written as a $ref by its definition's title, where %s's list rebuilds it", (_, rest) => {
    const field: RJSFSchema = {
      type: 'object',
      definitions: { A: titled('A', A), B: titled('B', B) },
      oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B', title: 'Own B' }],
      ...rest,
    };
    expect(titlesOf(field)).toEqual(['A, C', 'A, D', 'Own B, C', 'Own B, D']);
  });

  // An option written with the same name repeats the earlier rather than relabelling it, so the field's own entry and
  // place stand
  it.each<[string, RJSFSchema, UiSchema | undefined, (string | undefined)[]]>([
    [
      'a then describing it',
      { oneOf: own, if: true, then: { oneOf: [{ ...own[0], description: 'x' }, own[1]] } },
      { oneOf: [{ 'ui:title': 'UI A' }, { 'ui:title': 'UI B' }] },
      ['UI A', undefined],
    ],
    [
      "a third list repeating the field's, with a uiSchema",
      structuredClone({ oneOf: own, allOf: [{ oneOf: other }, { oneOf: own }] }),
      { oneOf: [{ 'ui:title': 'UI A' }, { 'ui:title': 'UI B' }] },
      ['UI A, C', 'UI A, D', 'UI B, C', 'UI B, D'],
    ],
    [
      "a third list repeating the field's",
      structuredClone({ oneOf: own, allOf: [{ oneOf: other }, { oneOf: own }] }),
      undefined,
      ['A, C', 'A, D', 'B, C', 'B, D'],
    ],
  ])('titles an option repeated by %s by its own name in its own place', (_, rest, ui, expected) => {
    expect(titlesOf({ type: 'object', ...rest }, ui)).toEqual(expected);
  });

  /** The titles the property `p` of `root` labels its options with, retrieved as `SchemaField` retrieves it */
  const propertyTitlesOf = (root: RJSFSchema, ui?: UiSchema) => {
    const view = retrieveSchema({ validator: testValidator }, root, root, { p: {} });
    const p = retrieveSchema({ validator: testValidator }, view.properties?.p as RJSFSchema, root, {});
    return renderedOptionTitles(ui, p, root, englishStringTranslator);
  };
  const relabelled = [titled('A2', A), titled('B2', B)];
  // The field's option, a later relabel of it and a branch's or a third list's repeat of it are one group, named once
  it.each<[string, RJSFSchema, RJSFSchema | undefined]>([
    [
      "a parent's then repeating the field's list",
      { allOf: [{ oneOf: other }, { oneOf: relabelled }] },
      { oneOf: own },
    ],
    [
      "a third list repeating the field's",
      { allOf: [{ oneOf: other }, { oneOf: relabelled }, { oneOf: own }] },
      undefined,
    ],
  ])('titles each option relabelled by one list and repeated by %s by one name', (_, rest, then) => {
    const root = structuredClone({
      type: 'object',
      properties: { p: { type: 'object', oneOf: own, ...rest } },
      ...(then && { if: true, then: { properties: { p: then } } }),
    }) as RJSFSchema;
    expect(propertyTitlesOf(root)).toEqual(['A, C', 'A, D', 'B, C', 'B, D']);
  });

  // A field declared on the parent reads its own options first, the then's merged over them; one declared only in a
  // parent's allOf entry reads the then's first, as the entry is conjoined after the then
  it.each<[string, RJSFSchema[], string[], string[], string[], string[]]>([
    [
      'another list',
      other,
      ['A, C', 'A, D', 'B, C', 'B, D'],
      ['UI-A, C', 'UI-A, D', 'B, C', 'B, D'],
      ['C, A', 'C, B', 'D, A', 'D, B'],
      ['C, UI-A', 'C, B', 'D, UI-A', 'D, B'],
    ],
    [
      'a list relabelling one option',
      [titled('A2', A), titled('C', C)],
      ['A2', 'B, C'],
      ['UI-A', 'B, C'],
      ['A2', 'C, B'],
      ['UI-A', 'C, B'],
    ],
  ])(
    "titles the options a parent's then merges %s over, declared on the parent or in a parent's allOf entry",
    (_, branch, titles, uiTitles, entryTitles, entryUiTitles) => {
      const then = { if: true, then: { properties: { p: { oneOf: branch } } } };
      const ui: UiSchema = { oneOf: [{ 'ui:title': 'UI-A' }, {}] };
      const onParent = structuredClone({ type: 'object', properties: { p: { oneOf: own } }, ...then }) as RJSFSchema;
      const inEntry = structuredClone({
        type: 'object',
        allOf: [{ properties: { p: { oneOf: own } } }],
        ...then,
      }) as RJSFSchema;
      expect(propertyTitlesOf(onParent)).toEqual(titles);
      expect(propertyTitlesOf(onParent, ui)).toEqual(uiTitles);
      expect(propertyTitlesOf(inEntry)).toEqual(entryTitles);
      expect(propertyTitlesOf(inEntry, ui)).toEqual(entryUiTitles);
    },
  );

  // The parent's then is merged over the field's own then, so its option's annotations win whatever defaults it keeps
  it.each<[string, number | undefined, string[]]>([
    ['leaving out', undefined, ['A, S2', 'B, S2']],
    ['keeping', 10, ['A, S2', 'B, S2']],
  ])(
    "titles the option a parent's then %s the default of the field's own then's by the parent's name",
    (_, value, titles) => {
      const sized = (title: string, held?: number) =>
        titled(title, {
          properties: { w: held === undefined ? { type: 'number' } : { type: 'number', default: held } },
        });
      const root = structuredClone({
        type: 'object',
        properties: { p: { type: 'object', oneOf: own, if: true, then: { oneOf: [sized('S', 10)] } } },
        if: true,
        then: { properties: { p: { oneOf: [sized('S2', value)] } } },
      }) as RJSFSchema;
      expect(propertyTitlesOf(root)).toEqual(titles);
    },
  );

  it("titles each option a parent's then built alike repeats by the field's uiSchema entry", () => {
    const sizes = [
      titled('Small', { properties: { w: { default: 10 } } }),
      titled('Large', { properties: { w: { default: 100 } } }),
    ];
    const X: RJSFSchema = { type: 'object', anyOf: sizes, allOf: [{ anyOf: other }] };
    const root = JSON.parse(
      JSON.stringify({ type: 'object', properties: { p: X }, if: true, then: { properties: { p: X } } }),
    );
    expect(propertyTitlesOf(root, { anyOf: [{ 'ui:title': 'UI Small' }, { 'ui:title': 'UI Large' }] })).toEqual([
      'UI Small, C',
      'UI Small, D',
      'UI Large, C',
      'UI Large, D',
    ]);
  });

  it('titles an option by the title written beside its $ref where an allOf entry repeats the bare $ref', () => {
    const ref = { $ref: '#/definitions/A' };
    const field = structuredClone({
      type: 'object',
      definitions: { A: titled('A-def', A) },
      oneOf: [{ ...ref, title: 'Mine' }, titled('B', B)],
      allOf: [{ oneOf: [ref, titled('B', B)] }, { oneOf: other }],
    }) as RJSFSchema;
    expect(titlesOf(field)).toEqual(['Mine, C', 'Mine, D', 'B, C', 'B, D']);
  });

  it("names an option a parent's then relabels where the merge first took it, as its siblings are", () => {
    const root = structuredClone({
      type: 'object',
      properties: {
        p: { type: 'object', oneOf: own, allOf: [{ oneOf: relabelled }, { oneOf: [titled('C', C)] }] },
      },
      if: true,
      then: { properties: { p: { oneOf: [titled('A3', A), titled('B', B)] } } },
    }) as RJSFSchema;
    expect(propertyTitlesOf(root)).toEqual(['A3, C', 'B, C']);
  });

  // The allOf entry's option repeats both of the field's options, which win over it, so it renames neither
  it("titles each option an allOf entry's more general option echoes by its own title", () => {
    const sized = (title: string, value?: number) =>
      titled(title, {
        properties: { w: value === undefined ? { type: 'number' } : { type: 'number', default: value } },
      });
    const field: RJSFSchema = {
      type: 'object',
      anyOf: [sized('Small', 10), sized('Large', 100)],
      allOf: [{ anyOf: [sized('Any')] }],
    };
    expect(titlesOf(field)).toEqual(['Small', 'Large']);
  });

  it("keeps the title of the field's option whose property's default an allOf entry's writes as true", () => {
    const field: RJSFSchema = {
      type: 'object',
      oneOf: [titled('A', { properties: { a: { default: 'x' } } }), titled('B', B)],
      allOf: [{ oneOf: [titled('A2', { properties: { a: true } }), titled('C', C)] }],
    };
    expect(titlesOf(field)).toEqual(['A', 'B, C']);
  });

  // A branch's option standing for one option alone renames it, so several read apart only by their own titles
  const sizedOf = (title?: string, value?: number): RJSFSchema => ({
    ...(title === undefined ? {} : { title }),
    properties: { w: value === undefined ? { type: 'number' } : { type: 'number', default: value } },
  });
  it.each<[string, RJSFSchema[], string[]]>([
    ['several options', [sizedOf('Small', 10), sizedOf('Large', 100)], ['Small', 'Large']],
    [
      'options differing in a description',
      [titled('S', { description: 's', ...sizedOf() }), titled('L', { description: 'l', ...sizedOf() })],
      ['S', 'L'],
    ],
    ['one option', [sizedOf('Small', 10)], ['Any']],
  ])(
    "titles %s a parent's then's more general option echoes, on the parent or in its allOf entry",
    (_, options, expected) => {
      const then = { if: true, then: { properties: { p: { anyOf: [titled('Any', sizedOf())] } } } };
      const p = { type: 'object', anyOf: options };
      const onParent = structuredClone({ type: 'object', properties: { p }, ...then }) as RJSFSchema;
      const inEntry = structuredClone({ type: 'object', allOf: [{ properties: { p } }], ...then }) as RJSFSchema;
      expect(propertyTitlesOf(onParent)).toEqual(expected);
      expect(propertyTitlesOf(inEntry)).toEqual(expected);
    },
  );

  it('titles each option one later option relabels by its own title, as it repeats more than one of them', () => {
    const field = structuredClone({
      type: 'object',
      oneOf: [sizedOf('S', 1), sizedOf('L', 2)],
      allOf: [{ oneOf: [sizedOf('X')] }, { oneOf: [sizedOf('Y', 3)] }],
    }) as RJSFSchema;
    expect(titlesOf(field)).toEqual(['S', 'L']);
  });

  // The field's option won over both, but names neither, so the two the later list holds read apart
  it("titles an option a later list repeats twice by that list's names", () => {
    const field = structuredClone({
      type: 'object',
      anyOf: [sizedOf('S', 10)],
      allOf: [
        { anyOf: [sizedOf('X', 20)] },
        {
          anyOf: [
            { ...sizedOf('Y1'), description: 'one' },
            { ...sizedOf('Y2'), description: 'two' },
          ],
        },
      ],
    }) as RJSFSchema;
    expect(titlesOf(field)).toEqual(['Y1', 'Y2']);
  });

  it("titles one option an allOf entry relabels by a parent's then's more general option echoing both", () => {
    const root = structuredClone({
      type: 'object',
      properties: { p: { type: 'object', anyOf: [sizedOf('Small', 10)], allOf: [{ anyOf: [sizedOf('Small2', 10)] }] } },
      if: true,
      then: { properties: { p: { anyOf: [titled('Any', sizedOf())] } } },
    }) as RJSFSchema;
    expect(propertyTitlesOf(root)).toEqual(['Any']);
  });

  // The second entry's pair spans the field's option and the first entry's pair, which no one of them repeats
  it('titles an option after the options it was built from where an echo repeats options merged apart', () => {
    const req = (key: string): RJSFSchema => ({ properties: { [key]: { type: 'string' } }, required: [key] });
    const field: RJSFSchema = {
      type: 'object',
      anyOf: [titled('B', req('b'))],
      allOf: [
        { anyOf: [titled('C', req('c'))], allOf: [{ anyOf: [titled('D', req('d'))] }] },
        { anyOf: [req('b')], allOf: [{ anyOf: [req('c')] }] },
      ],
    };
    expect(titlesOf(field)).toEqual(['B, C, D']);
  });

  it("keeps the field's title for an option an allOf entry relabels, giving an object default of other keys", () => {
    const withDefault = (title: string, value: object) => ({ ...titled(title, A), type: 'object', default: value });
    const field = {
      type: 'object',
      anyOf: [withDefault('A', { a: 'x' }), titled('B', B)],
      allOf: [{ anyOf: [withDefault('A2', {}), titled('B', B)] }],
    } as RJSFSchema;
    expect(titlesOf(field)).toEqual(['A', undefined]);
  });

  it('titles the options of a list repeating one declaring a null property', () => {
    const U = { title: 'U', properties: { a: { type: 'string' }, b: null } } as unknown as RJSFSchema;
    const field = structuredClone({ type: 'object', oneOf: [U, titled('B', B)], if: true, then: { oneOf: [U] } });
    expect(titlesOf(field as RJSFSchema)).toEqual([undefined]);
  });

  // The allOf entry's options repeat the field's, so the option it built names them as the field's list does
  it("titles an option written as a $ref by the title beside it, where an allOf entry repeats the field's list", () => {
    const ref: RJSFSchema = { $ref: '#/definitions/A', title: 'Mine' };
    const field: RJSFSchema = {
      type: 'object',
      definitions: { A: titled('Def A', A) },
      oneOf: [ref, titled('B', B)],
      allOf: [{ oneOf: [titled('C', C)] }, { oneOf: [ref, titled('B', B)] }],
    };
    expect(titlesOf(field)).toEqual(['Mine, C', 'B, C']);
  });

  // `resolveUiSchema()` doesn't merge the entry under a field whose lists a merge rebuilds, as `MultiSchemaField` does
  it("titles the field's option written as a $ref by the ui:title its ui:definitions entry gives, under its entry's own", () => {
    const field: RJSFSchema = {
      type: 'object',
      definitions: { A: titled('A', A), B: titled('B', B) },
      oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/B' }],
      allOf: [{ oneOf: other }],
    };
    const definitions = {
      '#/definitions/A': { 'ui:title': 'Alpha' },
      '#/definitions/B': { 'ui:title': 'Beta' },
    };
    const ui: UiSchema = { oneOf: [{}, { 'ui:title': 'Own B' }] };
    expect(
      renderedOptionTitles(
        ui,
        retrieveSchema({ validator: testValidator }, field, field),
        field,
        englishStringTranslator,
        definitions,
      ),
    ).toEqual(['Alpha, C', 'Alpha, D', 'Own B, C', 'Own B, D']);
  });

  it('names an option by its place in its list where its $ref resolves to nothing', () => {
    const field: RJSFSchema = {
      type: 'object',
      definitions: { A: titled('A', A) },
      oneOf: [{ $ref: '#/definitions/A' }, { $ref: '#/definitions/missing' }],
      allOf: [{ oneOf: other }],
    };
    expect(titlesOf(field)).toEqual(['A, C', 'A, D', 'Option 2, C', 'Option 2, D']);
  });

  // Otherwise every pair built from the titled option reads alike, as "A", "A", "B", "B"
  it.each<[string, (options: RJSFSchema[]) => RJSFSchema]>([
    ['an allOf entry', (options) => ({ allOf: [{ oneOf: options }] })],
    ['a then', (options) => ({ if: true, then: { oneOf: options } })],
  ])("names an untitled option by its place in its list, where %s's list rebuilds it", (_, rest) => {
    expect(titlesOf({ type: 'object', oneOf: own, ...rest([C, D]) })).toEqual([
      'A, Option 1',
      'A, Option 2',
      'B, Option 1',
      'B, Option 2',
    ]);
    expect(titlesOf({ type: 'object', oneOf: [A, B], ...rest(other) })).toEqual([
      'Option 1, C',
      'Option 1, D',
      'Option 2, C',
      'Option 2, D',
    ]);
  });

  it('numbers a true option of a then by its place in the order the merge took it', () => {
    const field: RJSFSchema = { type: 'object', oneOf: own, if: true, then: { oneOf: [true, D] } };
    expect(titlesOf(field)).toEqual(['A, Option 1', 'A, Option 2', 'B, Option 1', 'B, Option 2']);
  });

  // A×C is left out, so the merge takes D before C, the order an option outside the root is still numbered in
  it('numbers an untitled option by its place in its list where a pair built from it is left out, inside the root and outside it', () => {
    const field: RJSFSchema = {
      type: 'object',
      oneOf: [titled('A', { properties: { k: { const: 1 } } }), titled('B', B)],
      if: true,
      then: { oneOf: [{ properties: { k: { const: 2 } } }, D] },
    };
    expect(titlesOf(field)).toEqual(['A, Option 2', 'B, Option 1', 'B, Option 2']);
    const root: RJSFSchema = { type: 'object' };
    const view = retrieveSchema({ validator: testValidator }, field, root);
    expect(renderedOptionTitles(undefined, view, root, englishStringTranslator)).toEqual([
      'A, Option 1',
      'B, Option 2',
      'B, Option 1',
    ]);
  });

  it('titles none of an option built from options naming no two names', () => {
    const untitled = titled('', { properties: { e: { type: 'string' } } });
    expect(titlesOf({ type: 'object', oneOf: [titled('A', A)], allOf: [{ oneOf: [titled('A', C)] }] })).toEqual([
      undefined,
    ]);
    expect(titlesOf({ type: 'object', oneOf: [B, untitled], allOf: [{ oneOf: [D] }] })).toEqual([undefined, undefined]);
  });

  it('titles none of an option no merge built', () => {
    expect(titlesOf({ type: 'object', oneOf: own })).toEqual([undefined, undefined]);
  });

  // The entries describe the options at their positions, as no list of the field's own is there to describe
  it('titles none of an option whose entry names it, where the field holds no list of its own', () => {
    const ui: UiSchema = { oneOf: [{ 'ui:title': 'First' }] };
    expect(titlesOf({ type: 'object', allOf: [{ oneOf: own }, { oneOf: other }] }, ui)).toEqual([
      undefined,
      'A, D',
      'B, C',
      'B, D',
    ]);
  });

  it('gives none where the field offers no options', () => {
    const plain: RJSFSchema = { type: 'object' };
    expect(renderedOptionTitles(undefined, plain, plain, englishStringTranslator)).toBeUndefined();
  });

  describe("ranks an option by the merges that took it, not by where it's written (#5985)", () => {
    const relabelledC = { ...titled('C', C), description: 'An allOf entry describes C' };
    it.each<[string, RJSFSchema, (view: RJSFSchema) => RJSFSchema]>([
      [
        'a then reached through a $ref',
        {
          definitions: { T: { oneOf: [titled('New C', C)] } },
          type: 'object',
          oneOf: [titled('A', A)],
          allOf: [{ oneOf: [relabelledC] }],
          if: true,
          then: { $ref: '#/definitions/T' },
        },
        (view) => view,
      ],
      [
        'a then on a property named properties',
        {
          type: 'object',
          properties: {
            properties: {
              type: 'object',
              oneOf: [titled('A', A)],
              allOf: [{ oneOf: [relabelledC] }],
              if: true,
              then: { oneOf: [titled('New C', C)] },
            },
          },
        },
        (view) => view.properties?.properties as RJSFSchema,
      ],
    ])('titles an option %s relabels by its name', (_, root, fieldOf) => {
      const view = retrieveSchema({ validator: testValidator }, root, root, {});
      const retrieved = retrieveSchema({ validator: testValidator }, fieldOf(view), root, {});
      expect(renderedOptionTitles(undefined, retrieved, root, englishStringTranslator)).toEqual(['A, New C']);
      expect((retrieved.oneOf as RJSFSchema[]).map(({ title }) => title)).toEqual(['New C']);
    });

    it.each<[string, (field: RJSFSchema) => RJSFSchema]>([
      ['inside a parent then', (p) => ({ type: 'object', if: true, then: { properties: { p } } })],
      ['in properties', (p) => ({ type: 'object', properties: { p } })],
    ])("titles a field declared %s by the options it renders, its own over its allOf entry's", (_, rootOf) => {
      const root = {
        ...rootOf({ type: 'object', oneOf: own, allOf: [{ $ref: '#/definitions/X' }] }),
        definitions: { X: { oneOf: [titled('A2', A), titled('C', C)] } },
      } as RJSFSchema;
      expect(propertyTitlesOf(root)).toEqual(['A', 'B, C']);
    });

    // The parent's then is merged over options built from three, so a source repeats options past the field's two
    it('titles an option whose sources repeat options of a list another option was built from more of', () => {
      const root: RJSFSchema = {
        properties: {
          p: {
            anyOf: [B],
            allOf: [{ anyOf: [titled('T2', C)] }],
            if: true,
            then: { anyOf: [{ ...titled('T3', B), description: 'D0' }, B] },
          },
        },
        if: true,
        then: { properties: { p: { anyOf: [titled('T0', C), titled('T2', C)] } } },
      };
      expect(propertyTitlesOf(root)).toEqual(['T3, T0', 'Option 1, T0', 'T3, T2', 'Option 1, T2']);
    });
  });

  // A conjunction keeps its first option's annotations, a $ref's definition's included (#6002)
  describe("titles and renders an option an allOf entry relabels by the field's option", () => {
    const sized = (title: string, value: number): RJSFSchema => ({
      title,
      properties: { w: { type: 'number', default: value } },
    });
    const definitions = { S: sized('S', 10), L: sized('L', 100), S2: sized('S2', 20), L2: sized('L2', 200) };
    const refs = (...names: string[]) => names.map((name) => ({ $ref: `#/definitions/${name}` }));
    // Two $refs name no two names, so the options are labelled as any other option is, by their own titles
    it.each<[string, RJSFSchema[], RJSFSchema[], (string | undefined)[]]>([
      ['written inline', [sized('S', 10), sized('L', 100)], [sized('S2', 20), sized('L2', 200)], ['S', 'L']],
      ['written as $refs', refs('S', 'L'), refs('S2', 'L2'), [undefined, undefined]],
      ['written as $refs beside an inline entry', refs('S', 'L'), [sized('S2', 20), sized('L2', 200)], ['S', 'L']],
    ])('%s', (_, field, entry, titles) => {
      const root: RJSFSchema = { type: 'object', definitions, oneOf: field, allOf: [{ oneOf: entry }] };
      const view = retrieveSchema({ validator: testValidator }, root, root);
      const rendered = (view.oneOf as RJSFSchema[]).map((option) => {
        const { title, properties } = retrieveSchema({ validator: testValidator }, option, root);
        return [title, (properties?.w as RJSFSchema | undefined)?.default];
      });
      expect(rendered).toEqual([
        ['S', 10],
        ['L', 100],
      ]);
      expect(renderedOptionTitles(undefined, view, root, englishStringTranslator)).toEqual(titles);
    });
  });

  // The field's option wins over the allOf entry's, as a conjunction keeps the first's, though it lacks the default
  it("titles an option an allOf entry relabels, giving a default the field's option lacks, by the field's", () => {
    const root: RJSFSchema = {
      type: 'object',
      anyOf: [titled('A', { properties: { w: { type: 'number' } } })],
      allOf: [{ anyOf: [titled('A2', { properties: { w: { type: 'number', default: 5 } } })] }],
    };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    expect((view.anyOf as RJSFSchema[])[0]).toMatchObject({ title: 'A', properties: { w: { default: 5 } } });
    expect(renderedOptionTitles(undefined, view, root, englishStringTranslator)).toEqual(['A']);
  });

  it("titles an option an allOf entry relabels by the field's option where both close a property", () => {
    const closed = (title: string): RJSFSchema => ({ title, properties: { a: { type: 'string' }, z: false } });
    const root: RJSFSchema = {
      type: 'object',
      oneOf: [closed('A'), titled('B', B)],
      allOf: [{ oneOf: [closed('A2'), titled('C', C)] }],
    };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    expect((view.oneOf as RJSFSchema[])[0]).toMatchObject(closed('A'));
    expect(renderedOptionTitles(undefined, view, root, englishStringTranslator)).toEqual(['A', 'B, C']);
  });

  // Small and Large differ only in their defaults, so each of the then's options pairs only with the one it repeats
  describe("labels each option a field's own then repeating its list rebuilds by the option it repeats (#5986)", () => {
    const sizes = () => [
      titled('Small', { properties: { w: { default: 10 } } }),
      titled('Large', { properties: { w: { default: 100 } } }),
    ];
    const X = (): RJSFSchema => ({
      type: 'object',
      anyOf: sizes(),
      allOf: [{ anyOf: [titled('C', C), titled('D', D)] }],
    });
    const small: UiSchema = { 'ui:title': 'UI Small' };
    const large: UiSchema = { 'ui:title': 'UI Large' };
    const ui: UiSchema = { anyOf: [small, large] };
    const shared = X();
    it.each<[string, RJSFSchema]>([
      ['written apart', { ...X(), if: true, then: X() }],
      ['sharing its arrays', { ...shared, if: true, then: shared }],
    ])('%s', (_, field) => {
      const view = retrieveSchema({ validator: testValidator }, field, field);
      expect(renderedOptionTitles(ui, view, field, englishStringTranslator)).toEqual([
        'UI Small, C',
        'UI Small, D',
        'UI Large, C',
        'UI Large, D',
      ]);
      expect(renderedOptionsUiSchema(ui, view, field)).toEqual([small, small, large, large]);
    });
  });

  // The second branch hands back the option the first built, which holds the field's option as its first source
  it('titles an option two branches relabel alike by their name', () => {
    const seats = (title: string): RJSFSchema => titled(title, { properties: { seats: { type: 'number' } } });
    const discounted = (): RJSFSchema => ({ properties: { plan: { oneOf: [seats('Discounted')] } } });
    const root: RJSFSchema = {
      type: 'object',
      properties: {
        member: { type: 'boolean' },
        student: { type: 'boolean' },
        plan: {
          type: 'object',
          oneOf: [seats('Standard'), titled('Team', { properties: { team: { type: 'string' } } })],
        },
      },
      dependencies: { member: discounted(), student: discounted() },
    };
    const formData = { member: true, student: true };
    const view = retrieveSchema({ validator: testValidator }, root, root, formData);
    const plan = retrieveSchema({ validator: testValidator }, view.properties?.plan as RJSFSchema, root, {});
    expect((plan.oneOf as RJSFSchema[]).map(({ title }) => title)).toEqual(['Discounted']);
    expect(renderedOptionTitles(undefined, plan, root, englishStringTranslator)).toEqual(['Discounted']);
  });

  // The two options are built by different numbers of merges, so their sources sit at different places
  it("titles an option a then repeats beside a variant of it by the field's name, not an allOf entry's", () => {
    const w = (title: string, value?: number): RJSFSchema =>
      titled(title, {
        properties: { w: value === undefined ? { type: 'number' } : { type: 'number', default: value } },
      });
    const root: RJSFSchema = {
      type: 'object',
      oneOf: [w('Box', 10)],
      allOf: [{ oneOf: [w('Any box')] }],
      if: true,
      then: { oneOf: [w('Box', 10), w('Big box', 20)] },
    };
    expect(titlesOf(root)).toEqual(['Box', 'Big box']);
  });

  it("titles the options a parent's then declares as $refs beside an inline allOf entry by their definitions", () => {
    const sized = (title: string, key: string, value?: number): RJSFSchema =>
      titled(title, {
        properties: { [key]: value === undefined ? { type: 'number' } : { type: 'number', default: value } },
      });
    const root: RJSFSchema = {
      type: 'object',
      definitions: {
        S: sized('S', 'w', 10),
        L: sized('L', 'l', 100),
        sizes: {
          oneOf: [{ $ref: '#/definitions/S' }, { $ref: '#/definitions/L' }],
          allOf: [{ oneOf: [sized('S2', 'w', 20), sized('L2', 'l', 200)] }],
        },
      },
      properties: { on: { type: 'boolean' }, p: { type: 'object', oneOf: [sized('Own S', 'w'), sized('Own L', 'l')] } },
      if: { properties: { on: { const: true } }, required: ['on'] },
      then: { properties: { p: { $ref: '#/definitions/sizes' } } },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root, { on: true });
    const p = retrieveSchema({ validator: testValidator }, view.properties?.p as RJSFSchema, root, {});
    const rendered = (p.oneOf as RJSFSchema[]).map(
      (option) => retrieveSchema({ validator: testValidator }, option, root).title,
    );
    expect(rendered).toEqual(['S', 'L']);
    expect(renderedOptionTitles(undefined, p, root, englishStringTranslator)).toEqual(['S', 'L']);
  });

  // A conjunction ORs readOnly and writeOnly and joins examples, so the field's option holding them keeps the entry's
  it("keeps the readOnly and examples an allOf entry's relabel adds to the field's option", () => {
    const a = (title: string, readOnly: boolean, example: string): RJSFSchema =>
      titled(title, { properties: { a: { type: 'string', readOnly, writeOnly: readOnly, examples: [example] } } });
    const root: RJSFSchema = { type: 'object', oneOf: [a('A', false, 'x')], allOf: [{ oneOf: [a('A2', true, 'y')] }] };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    expect((view.oneOf as RJSFSchema[])[0]).toMatchObject({
      title: 'A',
      properties: { a: { readOnly: true, writeOnly: true, examples: ['x', 'y'] } },
    });
    expect(renderedOptionTitles(undefined, view, root, englishStringTranslator)).toEqual(['A']);
  });

  // The pair "A, C" shares the dependency's `A` with it, but not its `Wide`, so it doesn't stand for the pair with "W"
  it("offers the pair a dependency's relabel repeats where another option shares a different written option with it", () => {
    const prop = (key: string, title: string, extra: RJSFSchema = {}): RJSFSchema =>
      titled(title, { properties: { [key]: { type: key === 'w' ? 'number' : 'string' } }, ...extra });
    const root: RJSFSchema = {
      type: 'object',
      properties: {
        m: { type: 'boolean' },
        p: {
          type: 'object',
          anyOf: [prop('a', 'A'), prop('w', 'W')],
          allOf: [{ anyOf: [prop('w', 'W'), prop('c', 'C', { required: ['c'] })] }],
        },
      },
      dependencies: {
        m: { properties: { p: { anyOf: [prop('a', 'A')], allOf: [{ anyOf: [prop('w', 'Wide')] }] } } },
      },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root, { m: true });
    const p = retrieveSchema({ validator: testValidator }, view.properties?.p as RJSFSchema, root, {});
    const keys = (p.anyOf as RJSFSchema[]).map((option) => Object.keys(option.properties ?? {}).sort());
    expect(keys).toEqual([['a', 'w']]);
    expect(renderedOptionTitles(undefined, p, root, englishStringTranslator)).toEqual(['Wide, A']);
  });

  // The second option is built by one merge fewer than the others, so it has no source from the list they share
  it("titles an option a then repeats beside two variants of it by the field's name, not an allOf entry's", () => {
    const w = (title: string, value?: number): RJSFSchema =>
      titled(title, {
        properties: { w: value === undefined ? { type: 'number' } : { type: 'number', default: value } },
      });
    const root = (keyword: 'oneOf' | 'anyOf'): RJSFSchema => ({
      type: 'object',
      [keyword]: [w('Box', 10)],
      allOf: [{ [keyword]: [w('Any box')] }],
      if: true,
      then: { [keyword]: [w('Small box', 5), w('Box', 10), w('Big box', 20)] },
    });
    expect(titlesOf(root('oneOf'))).toEqual(['Small box', 'Box', 'Big box']);
    expect(titlesOf(root('anyOf'))).toEqual(['Small box', 'Box', 'Big box']);
  });

  it.each([
    ['titled', 'Discounted'],
    ['untitled', undefined],
  ])('titles an option a second branch relabels alike beside another option by its name, %s', (_, first) => {
    const seats = (title?: string): RJSFSchema =>
      title === undefined ? { properties: { seats: { type: 'number' } } } : titled(title, seats());
    const root: RJSFSchema = {
      type: 'object',
      properties: {
        member: { type: 'boolean' },
        student: { type: 'boolean' },
        plan: { type: 'object', title: 'Plan', oneOf: [seats('Standard')] },
      },
      dependencies: {
        member: { properties: { plan: { oneOf: [seats('Discounted')] } } },
        student: { properties: { plan: { oneOf: [seats(first), seats('Yearly')] } } },
      },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root, { member: true, student: true });
    const plan = retrieveSchema({ validator: testValidator }, view.properties?.plan as RJSFSchema, root, {});
    expect((plan.oneOf as RJSFSchema[])[0].title).toEqual('Discounted');
    expect(renderedOptionTitles(undefined, plan, root, englishStringTranslator)).toEqual(['Discounted', 'Yearly']);
  });

  it("titles an option a field's then relabels by the then's name where a dependency repeats it untitled", () => {
    const seats = (title?: string): RJSFSchema =>
      title === undefined ? { properties: { seats: { type: 'number' } } } : titled(title, seats());
    const root: RJSFSchema = {
      type: 'object',
      properties: {
        on: { type: 'boolean' },
        plan: { type: 'object', oneOf: [seats('Standard')], if: true, then: { oneOf: [seats('Discounted')] } },
      },
      dependencies: { on: { properties: { plan: { oneOf: [seats('Monthly'), seats(), seats('Yearly')] } } } },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root, { on: true });
    const plan = retrieveSchema({ validator: testValidator }, view.properties?.plan as RJSFSchema, root, {});
    const rendered = (plan.oneOf as RJSFSchema[]).map(({ title }) => title);
    expect(renderedOptionTitles(undefined, plan, root, englishStringTranslator)).toEqual(rendered);
  });

  // An allOf entry's option written as a `$ref` reads as its definition, annotations included
  it.each([
    ['alone', 1],
    ['before a titled entry', 2],
  ])("pairs the field's untitled option with an allOf entry's $ref option by its definition, %s", (_, count) => {
    const S: RJSFSchema = { title: 'S', description: 'small', properties: { w: { type: 'number', default: 10 } } };
    const entries: RJSFSchema[] = [
      { oneOf: [{ $ref: '#/definitions/S' }] },
      { oneOf: [{ title: 'T3', properties: { w: { type: 'number' } } }] },
    ];
    const allOf = entries.slice(0, count);
    const root: RJSFSchema = {
      type: 'object',
      definitions: { S },
      oneOf: [{ properties: { w: { type: 'number' } } }],
      allOf,
    };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    const option = retrieveSchema({ validator: testValidator }, (view.oneOf as RJSFSchema[])[0], root);
    expect(option).toMatchObject({ title: 'S', description: 'small', properties: { w: { default: 10 } } });
    expect(renderedOptionTitles(undefined, view, root, englishStringTranslator)).toEqual(['S']);
  });

  // The nested lists are merged as the branch's are, so the `then` option's annotations win over the field's option's,
  // a `$ref`'s definition's included, as one level up
  it.each<[string, RJSFSchema]>([
    ['written inline', { title: 'S', properties: { w: { type: 'number', default: 10 } } }],
    ['written as a $ref', { $ref: '#/definitions/S' }],
  ])("titles the nested option a then relabels inside the field's option by the then's name, %s", (_, nested) => {
    const w = (value: number): RJSFSchema => ({ properties: { w: { type: 'number', default: value } } });
    const option = (inner: RJSFSchema): RJSFSchema => ({ properties: { k: { type: 'string' } }, anyOf: [inner] });
    const root: RJSFSchema = {
      type: 'object',
      definitions: { S: titled('S', w(10)) },
      oneOf: [option(nested)],
      if: true,
      then: { oneOf: [option(titled('Branch S', w(20)))] },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    const field = retrieveSchema({ validator: testValidator }, (view.oneOf as RJSFSchema[])[0], root);
    const options = (field.anyOf as RJSFSchema[]).map((each) =>
      retrieveSchema({ validator: testValidator }, each, root),
    );
    expect(options).toMatchObject([{ title: 'Branch S', properties: { w: { default: 20 } } }]);
    const rendered = options.map(({ title }) => title);
    expect(renderedOptionTitles(undefined, field, root, englishStringTranslator)).toEqual(rendered);
  });

  // The nested lists are merged as the `allOf` entry's are, so the field's option keeps its annotations
  it.each<[string, RJSFSchema]>([
    ['written inline', { title: 'S', properties: { w: { type: 'number', default: 10 } } }],
    ['written as a $ref', { $ref: '#/definitions/S' }],
  ])(
    "titles the nested option an allOf entry relabels inside the field's option by the field's name, %s",
    (_, nested) => {
      const w = (value: number): RJSFSchema => ({ properties: { w: { type: 'number', default: value } } });
      const option = (inner: RJSFSchema): RJSFSchema => ({ properties: { k: { type: 'string' } }, anyOf: [inner] });
      const root: RJSFSchema = {
        type: 'object',
        definitions: { S: titled('S', w(10)) },
        oneOf: [option(nested)],
        allOf: [{ oneOf: [option(titled('Entry S', w(20)))] }],
      };
      const view = retrieveSchema({ validator: testValidator }, root, root);
      const field = retrieveSchema({ validator: testValidator }, (view.oneOf as RJSFSchema[])[0], root);
      const options = (field.anyOf as RJSFSchema[]).map((each) =>
        retrieveSchema({ validator: testValidator }, each, root),
      );
      expect(options).toMatchObject([{ title: 'S', properties: { w: { default: 10 } } }]);
      const rendered = options.map(({ title }) => title);
      expect(renderedOptionTitles(undefined, field, root, englishStringTranslator)).toEqual(rendered);
    },
  );

  // A pair naming different `$ref`s is left out, so where every nested pair is, the then's list replaces the field's
  // option's, as one level up
  it("offers the then's nested list where none of its options pairs with the field's option's", () => {
    const option = (inner: RJSFSchema): RJSFSchema => ({ properties: { k: { type: 'string' } }, anyOf: [inner] });
    const root: RJSFSchema = {
      type: 'object',
      definitions: {
        X: titled('X', { properties: { x: { const: 1 } } }),
        Y: titled('Y', { properties: { x: { const: 2 } } }),
      },
      oneOf: [option({ $ref: '#/definitions/X' })],
      if: true,
      then: { oneOf: [option({ $ref: '#/definitions/Y' })] },
    };
    const view = retrieveSchema({ validator: testValidator }, root, root);
    const field = retrieveSchema({ validator: testValidator }, (view.oneOf as RJSFSchema[])[0], root);
    expect(field.anyOf).toEqual([{ $ref: '#/definitions/Y' }]);
    expect(renderedOptionTitles(undefined, field, root, englishStringTranslator)).toEqual([undefined]);
  });
});

describe('optionPlace()', () => {
  it('names an option by its place, a merged one by those of its sources, and one with neither by nothing', () => {
    const root: RJSFSchema = {
      type: 'object',
      oneOf: [A, B],
      allOf: [{ oneOf: [C] }],
      if: true,
      then: { oneOf: [true] },
    };
    const options = (retrieveSchema({ validator: testValidator }, root, root).oneOf ?? []) as RJSFSchema[];
    expect(options.map((option) => optionPlace(option, root))).toEqual([
      '#/oneOf/0++#/allOf/0/oneOf/0',
      '#/oneOf/1++#/allOf/0/oneOf/0',
    ]);
    expect(optionPlace(A, root)).toBe('#/oneOf/0');
    expect(optionPlace({ title: 'elsewhere' }, root)).toBe('');
    const elsewhere: RJSFSchema = { type: 'object', oneOf: [A, B], allOf: [{ oneOf: [C] }] };
    const other: RJSFSchema = {};
    const merged = (retrieveSchema({ validator: testValidator }, elsewhere, other).oneOf ?? []) as RJSFSchema[];
    expect(merged.map((option) => optionPlace(option, other))).toEqual(['', '']);
  });
});

describe('fieldShownOption() over a list an allOf conjoins', () => {
  const req = (key: string): RJSFSchema => ({ properties: { [key]: { type: 'string' } }, required: [key] });
  const schema: RJSFSchema = {
    type: 'object',
    anyOf: [req('a'), req('d')],
    allOf: [{ anyOf: [req('b')] }, { anyOf: [req('d'), { ...req('b'), title: 'B2' }] }],
  };
  const fieldState: FormFieldState = { selectedOption: () => 1, isExpanded: () => false };
  const context = { validator: getTestValidator({}) };
  const data = { b: 'x', d: 'y' };
  it('maps the option the form state picks among the lists merged to the one the field writes', () => {
    expect(fieldShownOption(context, fieldState, [], schema, [...(schema.anyOf ?? [])], schema, data)).toBe(1);
  });
  it('reads a list the merge handed back for other data as the list it writes, each option standing for its equal', () => {
    const merged = retrieveSchema(context, schema, schema, { b: 'z', d: 'w' });
    const list = merged.anyOf ?? [];
    expect(fieldShownOption(context, fieldState, [], merged, list, schema, data)).toBe(1);
  });
});
