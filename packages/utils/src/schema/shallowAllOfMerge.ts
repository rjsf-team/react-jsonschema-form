import {
  assignSchemaDefinitionOrRecord,
  createComparator,
  createMerger,
  isAllowAnySchema,
  ITEMS_ASSIGNER_KEYS,
  PROPERTIES_ASSIGNER_KEYS,
} from '@x0k/json-schema-merge';
import type { Assigner } from '@x0k/json-schema-merge';
import { createDeduplicator, createIntersector } from '@x0k/json-schema-merge/lib/array';
import type { JSONSchema7, JSONSchema7Definition } from 'json-schema';

import { additionalPropertiesKeywordName, patternRegExp } from '../additionalPropertiesUtils.ts';
import deepEquals from '../deepEquals.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import mergeObjects from '../mergeObjects.ts';
import { getByPath } from '../pathUtils.ts';
import { DISPUTED_KEY, MERGED_REFS_KEY, REF_PAIR_KEY } from '../schemaMarkers.ts';
import type { Dispute, UiPath } from '../schemaMarkers.ts';
import { writtenRef } from './graph/staticRefs.ts';
import { UNSTUBBABLE_KEYWORDS } from './schemaKeywords.ts';

const { compareSchemaDefinitions, compareSchemaValues } = createComparator();

/** Returns the definition a schema's `$ref` names, if it is known */
export type ResolveRef = (schema: JSONSchema7) => JSONSchema7Definition | undefined;

/** Keywords whose subschemas an `unevaluatedProperties` beside them also sees the annotations of */
const IN_PLACE_KEYS = [
  'allOf',
  'anyOf',
  'oneOf',
  'if',
  'then',
  'else',
  'dependentSchemas',
  '$ref',
  '$dynamicRef',
  '$recursiveRef',
];

/** The schemas handed to the merge without a keyword of `IN_PLACE_KEYS` they hold, see `withoutInPlaceKeys()` */
const partial = new WeakMap<object, JSONSchema7 | undefined>();

/** The schemas of the `unevaluatedProperties` the merge has read as an `additionalProperties`, and what they merge to */
const rewritten = new WeakSet<object>();

/** Whether a `dependencies` of `schema` holds a schema, which it applies in place, rather than only lists of keys */
function hasSchemaDependency(schema: object): boolean {
  const dependencies: unknown = Reflect.get(schema, 'dependencies');
  return isSchemaObject(dependencies) && Object.values(dependencies).some((dependency) => !Array.isArray(dependency));
}

/** Copies `schema` without `keys`. A copy that loses a keyword whose subschemas its `unevaluatedProperties` sees, one
 * of `IN_PLACE_KEYS` or a `dependencies` holding a schema, or is made of such a copy, is marked for the merge to keep
 * that `unevaluatedProperties` a keyword rather than read it as closing every key the copy leaves undeclared, and to
 * read what the schema declares from the schema as written
 */
export function withoutInPlaceKeys<S extends object>(schema: S, ...keys: string[]): S {
  const copy = { ...schema };
  for (const key of keys) {
    Reflect.deleteProperty(copy, key);
  }
  if (
    partial.has(schema) ||
    keys.some((key) =>
      key === 'dependencies' ? hasSchemaDependency(schema) : IN_PLACE_KEYS.includes(key) && Object.hasOwn(schema, key),
    )
  ) {
    partial.set(copy, partial.get(schema) ?? schema);
  }
  return copy;
}

/** Returns `schema`, what a branch, a dependency or `members` merged into `part` made of it, marked as `part` is (see
 * `withoutInPlaceKeys()`). `members`, which a `$ref` beside the keywords of `part` can bring, are read as entries of the
 * `allOf` of the schema as written
 */
export function markedAs<S extends object>(schema: S, part: object, members: readonly object[] = []): S {
  if (partial.has(part)) {
    const source = partial.get(part);
    partial.set(schema, source && { ...source, allOf: [...(source.allOf ?? []), ...(members as JSONSchema7[])] });
  }
  return schema;
}

/** Returns `schema` with its `unevaluatedProperties` as the `additionalProperties` it equals where nothing applies a
 * subschema in place beside it, or dropped beside an `additionalProperties` of its own, which leaves it no key to see
 */
function rewriteUnevaluated(schema: JSONSchema7): JSONSchema7 {
  if (Reflect.get(schema, 'unevaluatedProperties') === undefined || partial.has(schema)) {
    return schema;
  }
  const { unevaluatedProperties, ...rest } = schema as JSONSchema7 & { unevaluatedProperties: JSONSchema7Definition };
  // A `null` one reads as absent, as `additionalPropertiesKeywordName()` reads it
  if (rest.additionalProperties != null) {
    return rest;
  }
  if (IN_PLACE_KEYS.some((key) => Reflect.get(schema, key) !== undefined) || hasSchemaDependency(schema)) {
    return schema;
  }
  // A copy, so that the schema as written, which may be shared, is never one of `rewritten`
  if (typeof unevaluatedProperties === 'boolean') {
    return { ...rest, additionalProperties: unevaluatedProperties };
  }
  const additionalProperties = { ...unevaluatedProperties };
  rewritten.add(additionalProperties);
  return { ...rest, additionalProperties };
}

/** The depth of the pair being merged, the entries of an `allOf` being at 1, and the deepest depth below the pair whose
 * `additionalProperties` the post-step checks, see `withoutClosedAdditionalProperties()`
 */
let depth = 0;
let checked = 1;
/** How many of the pairs being merged hold one of `rewritten` */
let within = 0;

/** Returns `assign` reading the subschemas it merges as ones the post-step checks, unless `skips` the pair */
function checkedBelow(assign: Assigner<JSONSchema7>, skips?: (schema: JSONSchema7) => boolean): Assigner<JSONSchema7> {
  return (target, left, right) => {
    const outer = checked;
    if (depth <= checked && !skips?.(left) && !skips?.(right)) {
      checked = depth + 1;
    }
    try {
      const merged = assign(target, left, right);
      // What one of `rewritten` merges to with the other schema's `additionalProperties` still rejects the keys that
      // can't meet it, where a property merged with one is a property like any other
      const { additionalProperties } = merged;
      if (
        isSchemaObject(additionalProperties) &&
        additionalProperties !== left.additionalProperties &&
        additionalProperties !== right.additionalProperties &&
        [left, right].some((side) => rewritten.has(side.additionalProperties as object))
      ) {
        rewritten.add(additionalProperties);
      }
      return merged;
    } finally {
      checked = outer;
    }
  };
}

/** Returns `added`, a schema a conjunction applies to a property or to an array's items beside `declared`, the schema
 * the other side declares for them, read as the constraint it adds to it: a `false` beside a schema object is the
 * `{ not: {} }` it means there, as a `$ref` to `false` or a `not: {}` written in its place reads. The merge keeps the
 * other side's keywords beside it, its type among them, so the form renders a control for the user to correct a value
 * it rejects, where a `false` would replace the schema and leave it none. Both sides of a conjunction are read alike,
 * so a `false` the object declares itself meets a branch's or an `allOf` entry's declaration as `not: {}` too: a
 * conjunction reads the same in either order
 */
function addedTo<D extends JSONSchema7Definition | undefined>(declared: unknown, added: D): D | JSONSchema7 {
  return added === false && isSchemaObject(declared) ? { not: {} } : added;
}

/** Returns `right` with each property it declares, and the single schema it describes its items with, read as
 * `addedTo()` those `left` declares. The two sides of a conjunction are read alike, since either can hold the
 * declaration: an object's `$ref` meets its own branches already merged
 */
function withPropertiesAddedTo(left: JSONSchema7, right: JSONSchema7): JSONSchema7 {
  const { properties } = right;
  if (right.items === false && isSchemaObject(left.items)) {
    return withPropertiesAddedTo(left, { ...right, items: { not: {} } });
  }
  if (!properties || !left.properties || !Object.values(properties).includes(false)) {
    return right;
  }
  const declared = left.properties;
  const added = Object.entries(properties).map(([key, value]): [string, JSONSchema7Definition] => [
    key,
    addedTo(Object.hasOwn(declared, key) ? declared[key] : undefined, value),
  ]);
  return { ...right, properties: Object.fromEntries(added) };
}

const merger = createMerger({
  intersectJson: createIntersector(compareSchemaValues),
  deduplicateJsonSchemaDef: createDeduplicator(compareSchemaDefinitions),
  // JSON Schema reads an absent `additionalProperties` as `true`, which the library drops, but the form reads an absent
  // one as `additionalPropertiesWhenAbsent` says, so an explicit `true` or `{}` is kept where the post-step checks it
  assignSchemaDefinitionOrRecord: (target, key, value) => {
    if (key === 'additionalProperties' && value !== undefined && depth <= checked) {
      // oxlint-disable-next-line no-param-reassign -- the library's assigner sets the keyword on the schema it builds
      target[key] = value;
    } else {
      assignSchemaDefinitionOrRecord(target, key, value);
    }
  },
  assigners: [
    [
      PROPERTIES_ASSIGNER_KEYS,
      checkedBelow((target, left, right) =>
        merger.propertiesAssigner(target, withPropertiesAddedTo(right, left), withPropertiesAddedTo(left, right)),
      ),
    ],
    [
      ITEMS_ASSIGNER_KEYS,
      checkedBelow(
        (target, left, right) =>
          merger.itemsAssigner(target, withPropertiesAddedTo(right, left), withPropertiesAddedTo(left, right)),
        (schema) => Array.isArray(schema.items),
      ),
    ],
  ],
  // Two `unevaluatedProperties` kept as keywords each reject what theirs does, so both hold
  unknownMerger: (left: unknown, right: unknown, key) =>
    key === 'unevaluatedProperties' ? mergePair(left as JSONSchema7Definition, right as JSONSchema7Definition) : left,
  schemaDefinitionMerger: mergePair,
});

/** Merges a pair of schemas. An `unevaluatedProperties` sees only the annotations of its own schema, so it is merged as
 * the `additionalProperties` it equals rather than as a keyword of the pair
 */
function mergePair(left: JSONSchema7Definition, right: JSONSchema7Definition): JSONSchema7Definition {
  // A subschema spelled `null` reads as an absent one, as the library's merge reads it
  if (!isSchemaObject(left) || !isSchemaObject(right)) {
    return merger.mergeSchemaDefinitions(left, right);
  }
  const [l, r] = [rewriteUnevaluated(left), rewriteUnevaluated(right)];
  const closing = rewritten.has(left) || rewritten.has(right) ? 1 : 0;
  depth += 1;
  within += closing;
  try {
    const merged = merger.mergeSchemaDefinitions(l, r);
    // An entry merged with a schema allowing anything is returned as it stands, and keeps the source it names
    if (typeof merged === 'object' && !partial.has(merged) && (partial.has(left) || partial.has(right))) {
      partial.set(merged, undefined);
    }
    return merged;
  } catch (error) {
    // An `unevaluatedProperties` holding a schema that a sibling's property can't meet rejects that key alone, which
    // is the schema `false`. Any other conflict rejects the merge, which is how a merge of option lists drops a pair
    if (within > 0 && depth > 1 && depth <= checked) {
      return false;
    }
    throw error;
  } finally {
    depth -= 1;
    within -= closing;
  }
}

const { mergeArrayOfSchemaDefinitions } = merger;

/** Returns `schema` and the entries of its `allOf`, those of theirs included, in the order the merge takes them. An
 * entry's `unevaluatedProperties` sees the entries of its own `allOf`, so such an entry comes merged with them
 */
function allOfSchemas(schema: JSONSchema7Definition): JSONSchema7Definition[] {
  if (typeof schema === 'boolean' || schema.allOf === undefined) {
    return [schema];
  }
  if (Reflect.get(schema, 'unevaluatedProperties') !== undefined) {
    return [shallowAllOfMerge(schema)];
  }
  const { allOf, ...rest } = schema;
  return [rest, ...allOf.flatMap(allOfSchemas)];
}

/** Returns `schema` with its `prefixItems` and the `items` beside them as the tuple `items` and `additionalItems` of
 * draft-07 they equal, or with `toPrefixItems` the other way round
 */
function swapTupleKeys(schema: JSONSchema7, toPrefixItems?: boolean): JSONSchema7;
function swapTupleKeys(schema: JSONSchema7Definition, toPrefixItems?: boolean): JSONSchema7Definition;
function swapTupleKeys(schema: JSONSchema7Definition, toPrefixItems = false): JSONSchema7Definition {
  const [tupleKey, restKey, newTupleKey, newRestKey] = toPrefixItems
    ? (['items', 'additionalItems', 'prefixItems', 'items'] as const)
    : (['prefixItems', 'items', 'items', 'additionalItems'] as const);
  if (typeof schema === 'boolean' || !Array.isArray(schema[tupleKey])) {
    return schema;
  }
  const { [tupleKey]: tuple, [restKey]: rest, ...others }: JSONSchema7 = schema;
  const swapped: JSONSchema7 = { ...others, [newTupleKey]: tuple };
  // An `additionalItems` beside a `prefixItems` describes no item, and a list there is no schema for the items past it
  Reflect.deleteProperty(swapped, newRestKey);
  return rest === undefined || Array.isArray(rest) ? swapped : { ...swapped, [newRestKey]: rest };
}

/** Returns the branch's value of a keyword both declare that the two can't be combined into, such as a `default` or a
 * list of `examples`, laid over the field's key by key where both are objects, as a `default` of `{ y: 2 }` adds to one
 * of `{ x: 1 }`
 */
const valueOver = (own: unknown, branch: unknown): unknown =>
  isObject(own) && isObject(branch) ? mergeObjects(own, branch) : branch;

/** Returns the branch's value of a keyword both declare whose values are no objects to lay over one another */
const branchWins = <V>(_own: V, branch: V): V => branch;

/** Returns the least number that is a multiple of both, or the branch's where the two are no whole numbers to find one
 * of exactly: a validator divides by a `multipleOf`, and `4.2 / 0.7` is no whole number, so the least multiple of two
 * decimals would reject a value that is a multiple of each
 */
function commonMultiple(own: number, branch: number): number {
  if (![own, branch].every((value) => Number.isSafeInteger(value) && value > 0)) {
    return branch;
  }
  let [divisor, remainder] = [own, branch];
  while (remainder > 0) {
    [divisor, remainder] = [remainder, divisor % remainder];
  }
  const multiple = (own / divisor) * branch;
  return Number.isSafeInteger(multiple) ? multiple : branch;
}

/** Whether the branch of the pair being merged is declared in a schema of its own, as every subschema of one is */
let nestedBranch = false;

/** Returns the two met, or the one declared where only one is, which is unconstrained by the other */
function metWhereDeclared(
  own: JSONSchema7Definition | undefined,
  branch: JSONSchema7Definition | undefined,
): JSONSchema7Definition | undefined {
  return own === undefined || branch === undefined ? (branch ?? own) : mergeBranchPair(own, branch, true);
}

/** What `side` says of its items, in draft-07 keywords: the schema at each position, and the two it has for the items
 * past its tuple, the one it declares as its `additionalItems` and the one its positions are lined up by. A single
 * `items` describes every item, and an `additionalItems` beside one, or beside none, describes no item. An
 * `unevaluatedItems` describes the items past the tuple of a schema nothing beside it evaluates, which a branch's
 * always is and the field's is only where the branch is declared in a schema of its own
 */
function itemsOf(side: JSONSchema7, seesNoOther: boolean) {
  const { items } = side;
  const [tuple, single] = Array.isArray(items) ? [items, undefined] : [undefined, items];
  // A `true` declares nothing of the items past the other's tuple, which stay as that tuple leaves them: the form
  // renders the items a schema describes, and reads an `additionalItems: true` as none
  const all = single === true ? undefined : single;
  const rest = tuple ? side.additionalItems : all;
  const unevaluated: JSONSchema7Definition | undefined = Reflect.get(side, 'unevaluatedItems');
  const aligned = rest === undefined && tuple && seesNoOther ? unevaluated : rest;
  return {
    tuple,
    single,
    rest,
    aligned,
    unevaluated,
    at: (index: number) => (tuple && index < tuple.length ? tuple[index] : aligned),
  };
}

const deduplicateBranchSchemas = createDeduplicator(compareSchemaDefinitions);

const branchMerger = createMerger({
  intersectJson: createIntersector(compareSchemaValues),
  deduplicateJsonSchemaDef: deduplicateBranchSchemas,
  // The annotations, and the keywords naming one value such as a `const` or a `format`, are the branch's
  defaultMerger: valueOver,
  unknownMerger: (own: unknown, branch: unknown, key) => {
    // A marker a schema carries, such as its provenance, is the branch's as it holds it
    if (typeof key === 'symbol') {
      return branch;
    }
    // The library, written for draft-07, hands over the keywords of the later drafts unread, so each is cast to what
    // its keyword holds: the two forms of `dependencies` here, and a schema below
    if (key === 'dependentSchemas' && isObject(own) && isObject(branch)) {
      type Dependencies = Record<string, JSONSchema7Definition | string[]>;
      return branchMerger.mergeDependencies(own as Dependencies, branch as Dependencies);
    }
    // The lists of a key both declare are joined, and a value that is no list, which names no keys, is the branch's
    if (key === 'dependentRequired' && isObject(own) && isObject(branch)) {
      const joined = Object.entries(branch).map(([name, names]): [string, unknown] => {
        const held: unknown = Object.hasOwn(own, name) ? own[name] : undefined;
        return [name, Array.isArray(held) && Array.isArray(names) ? [...new Set([...held, ...names])] : names];
      });
      return { ...own, ...Object.fromEntries(joined) };
    }
    // A branch's `true` here adds nothing to what the form renders the keys or items by, so the field's stays, but where
    // a branch on the field itself lets in the keys the field's `false` rejects
    if (
      (key === 'unevaluatedItems' || key === 'unevaluatedProperties') &&
      branch === true &&
      (key === 'unevaluatedItems' || nestedBranch || own !== false)
    ) {
      return own;
    }
    // A count of one `contains` both hold, as `mergeReadable()` leaves only then, keeps the stricter
    if ((key === 'minContains' || key === 'maxContains') && typeof own === 'number' && typeof branch === 'number') {
      return (key === 'minContains' ? Math.max : Math.min)(own, branch);
    }
    // An `unevaluatedItems` sees what the schema beside it evaluates, so that of a branch on the field itself is laid
    // over the field's, while one declared in a schema of its own, which sees none of the field's items, is met with it
    const meets =
      key === 'unevaluatedItems' ? nestedBranch : key === 'unevaluatedProperties' && isObject(own) && isObject(branch);
    return meets
      ? mergeBranchPair(own as JSONSchema7Definition, branch as JSONSchema7Definition, true)
      : valueOver(own, branch);
  },
  // Bounds that leave no value between them are the schema's to declare, as they are without a branch
  checks: [],
  mergers: {
    // A keyword naming the kind of value or the values outright is the branch's to say, as a `const` is: a branch
    // retypes a field, and the names of an `enum`'s values, its `ui:enumNames`, are listed by its positions
    type: branchWins,
    enum: branchWins,
    const: branchWins,
    // The lists both hold are merged by the plan, which knows what closes a pair, see `mergeOptionLists()`
    anyOf: branchWins,
    oneOf: branchWins,
    // The branch's entries first, as the merge of an `allOf` takes the annotations of its first entry declaring them
    allOf: (own, branch) => deduplicateBranchSchemas([...branch, ...own]),
    multipleOf: commonMultiple,
    // A draft-04 schema holds a boolean here, which is the branch's to say
    exclusiveMaximum: (own, branch) =>
      typeof own === 'number' && typeof branch === 'number' ? Math.min(own, branch) : branch,
    exclusiveMinimum: (own, branch) =>
      typeof own === 'number' && typeof branch === 'number' ? Math.max(own, branch) : branch,
    // The field's names first, as it lists them
    required: (own, branch) =>
      Array.isArray(own) && Array.isArray(branch) ? [...new Set([...own, ...branch])] : branch,
    examples: branchWins,
    readOnly: branchWins,
    writeOnly: branchWins,
  },
  assigners: [
    [
      PROPERTIES_ASSIGNER_KEYS,
      (target, own, branch) => {
        for (const key of ['properties', 'patternProperties'] as const) {
          const [records, others] = [own[key], branch[key]];
          if (records && others) {
            // An entry holding `undefined`, as one built in code can, declares nothing
            const entries = [
              ...Object.entries(records),
              ...Object.keys(others).map((name): [string, JSONSchema7Definition | undefined] => {
                const declared = Object.hasOwn(records, name) ? records[name] : undefined;
                return key === 'properties'
                  ? [name, metWhereDeclared(addedTo(others[name], declared), addedTo(declared, others[name]))]
                  : [name, metWhereDeclared(declared, others[name])];
              }),
            ];
            // oxlint-disable-next-line no-param-reassign -- the library's assigner sets the keyword on the schema it builds
            target[key] = Object.fromEntries(
              entries.filter((entry): entry is [string, JSONSchema7Definition] => entry[1] !== undefined),
            );
          } else if (others) {
            // oxlint-disable-next-line no-param-reassign -- as above
            target[key] = others;
          }
        }
        const additionalProperties = metWhereDeclared(own.additionalProperties, branch.additionalProperties);
        return additionalProperties === undefined ? target : Object.assign(target, { additionalProperties });
      },
    ],
    [
      ITEMS_ASSIGNER_KEYS,
      (target, own, branch) => {
        const [field, other] = [itemsOf(own, nestedBranch), itemsOf(branch, true)];
        Reflect.deleteProperty(target, 'additionalItems');
        if (!field.tuple && !other.tuple) {
          const single = metWhereDeclared(addedTo(other.single, field.single), addedTo(field.single, other.single));
          Reflect.deleteProperty(target, 'items');
          return single === undefined ? target : Object.assign(target, { items: single });
        }
        const length = Math.max(field.tuple?.length ?? 0, other.tuple?.length ?? 0);
        // A branch's `additionalItems` schema beside no `items` describes no item of its own, and is met with the
        // field's for the options the two offer
        const lone = branch.items === undefined && isSchemaObject(branch.additionalItems);
        // A `true`, the only single `items` to leave no rest, still evaluates each item, so it stays where the field's
        // `unevaluatedItems` sees it: its own, or that of a branch on the field itself
        const evaluating =
          field.unevaluated !== undefined && other.unevaluated === undefined
            ? (field.single ?? (nestedBranch ? undefined : other.single))
            : undefined;
        const rest = metWhereDeclared(field.rest, lone ? branch.additionalItems : other.rest) ?? evaluating;
        const closes = field.aligned === false || other.aligned === false;
        const items = Array.from({ length }, (_, index) => metWhereDeclared(field.at(index), other.at(index)));
        const additionalItems = closes ? false : rest;
        return Object.assign(target, { items }, additionalItems !== undefined && { additionalItems });
      },
    ],
  ],
  schemaDefinitionMerger: (own, branch) => mergeBranchPair(own, branch, true),
});

const COUNTED_KEYS = ['contains', 'minContains', 'maxContains'];

/** Merges the two as `branchMerger` does. Two `contains` that differ each ask for an item of their own, which one
 * keyword can't, so the branch's moves into an `allOf` with the counts it holds of its items, where the library would
 * move it alone. Two `pattern`s that differ would meet as one pattern neither declares, which an error then names, so the
 * branch's moves into an `allOf` too, where a `multipleOf` stays one value, which a widget steps by. A keyword holding
 * what no schema's does, such as an `enum` that is no list, makes the library throw, so the branch's value of each such
 * keyword is laid over the field's and the rest are merged
 */
function mergeReadable(own: JSONSchema7, branch: JSONSchema7): JSONSchema7Definition {
  if (
    own.contains !== undefined &&
    branch.contains !== undefined &&
    deduplicateBranchSchemas([own.contains, branch.contains]).length > 1
  ) {
    const counted = Object.fromEntries(
      COUNTED_KEYS.flatMap((key) => (Object.hasOwn(branch, key) ? [[key, Reflect.get(branch, key)]] : [])),
    );
    const moved: JSONSchema7 = { ...branch, allOf: [...(branch.allOf ?? []), counted] };
    for (const key of COUNTED_KEYS) {
      Reflect.deleteProperty(moved, key);
    }
    return mergeReadable(own, moved);
  }
  if (typeof own.pattern === 'string' && typeof branch.pattern === 'string' && own.pattern !== branch.pattern) {
    const { pattern, ...rest } = branch;
    return mergeReadable(own, { ...rest, allOf: [...(rest.allOf ?? []), { pattern }] });
  }
  try {
    return branchMerger.mergeSchemaDefinitions(own, branch);
  } catch {
    // The markers a schema carries stay on each part of it
    const only = (schema: JSONSchema7, keep: (key: string) => boolean): JSONSchema7 =>
      Object.fromEntries(
        Reflect.ownKeys(schema)
          .filter((key) => typeof key === 'symbol' || keep(key))
          .map((key): [PropertyKey, unknown] => [key, Reflect.get(schema, key)]),
      );
    const unreadable = Object.keys(branch).filter((key) => {
      try {
        branchMerger.mergeSchemaDefinitions(
          only(own, (other) => other === key),
          only(branch, (other) => other === key),
        );
        return false;
      } catch {
        return true;
      }
    });
    // Keywords unreadable only beside one another, such as an `if` of both beside an `allOf` that is no list
    if (unreadable.length === 0) {
      return { ...mergeObjects(own, branch), ...only(branch, () => false) };
    }
    const readable = (key: string) => !unreadable.includes(key);
    const merged = mergeReadable(only(own, readable), only(branch, readable));
    // The rest of the two is `true`, no schema to lay a keyword over, where neither declares another keyword
    return {
      ...only(own, () => false),
      ...(isSchemaObject(merged) && merged),
      ...only(branch, (key) => !readable(key)),
    };
  }
}

/** Returns the schema a value meets where it meets `own`, a field's schema, and `branch`, one a `then`, an `else`, a
 * `dependencies` entry or a chosen `anyOf`/`oneOf` option declares for the same field. The two are merged keyword by
 * keyword as the entries of an `allOf` are, so a bound keeps the stricter, the `required` of both hold, a tuple is met
 * position by position, and a `not`, an `allOf` and the dependencies of both are kept. What tells the two apart from
 * `allOf` entries is that a branch is declared to change the field: its annotations win, as does a keyword of its the
 * field's can't be combined with: its `type`, `enum`, `const` and `format`. A key one declares stays where the other's
 * `additionalProperties` rejects it, since the form renders what a branch adds. An `anyOf` or `oneOf` both hold is the
 * branch's, see `mergeOptionLists()` for the merge of the two.
 * Neither schema is changed, and where one declares no keyword the result is still a new object.
 *
 * @param own - The field's schema
 * @param branch - The schema the branch declares for it
 * @param [nested] - Whether the branch is declared in a schema of its own, as a parent's `then` declaring a property
 *        is, rather than on the field itself
 * @returns - The schema meeting both
 */
export function mergeBranchPair(
  own: JSONSchema7Definition,
  branch: JSONSchema7Definition,
  nested = false,
): JSONSchema7Definition {
  if (!isSchemaObject(own) || !isSchemaObject(branch)) {
    // A `true` allows what the other does, and a `false` nothing
    return own === true ? branch : branch === true && own;
  }
  // Two subschemas naming a `$ref` each are met where the field resolves them, see `isRefPair()`
  if (nested && own.$ref !== undefined && branch.$ref !== undefined && own.$ref !== branch.$ref) {
    const pair = { allOf: [branch, own] };
    Reflect.set(pair, REF_PAIR_KEY, true);
    return pair;
  }
  const outer = nestedBranch;
  nestedBranch = nested;
  try {
    const prefixed = Array.isArray(own.prefixItems) || Array.isArray(branch.prefixItems);
    const [field, other] = [swapTupleKeys(own), swapTupleKeys(branch)];
    // One declaring no keyword adds only the markers it carries, which the library, reading it as allowing anything,
    // would drop by handing back the other itself
    const merged = [own, branch].some((side) => Object.keys(side).length === 0)
      ? { ...field, ...other }
      : mergeReadable(field, other);
    if (typeof merged === 'boolean' || !Array.isArray(merged.items)) {
      return merged;
    }
    // A tuple the branch says nothing of stays as the field holds it
    if (branch.items === undefined && branch.prefixItems === undefined) {
      return swapTupleKeys(merged, prefixed);
    }
    // A `false` position allows no item from there on, and an empty tuple is no valid schema, where `items: false`
    // allows no item alike
    const end = merged.items.indexOf(false);
    if (end === 0) {
      const { additionalItems: _, ...rest } = merged;
      return { ...rest, items: false };
    }
    // A tuple `items` holding a boolean isn't read as a tuple, see `isFixedItems()`, so a `true` is the `{}` it means
    const items = (end < 0 ? merged.items : merged.items.slice(0, end)).map((position) =>
      position === true && !prefixed ? {} : position,
    );
    return swapTupleKeys({ ...merged, items, ...(end > 0 && { additionalItems: false }) }, prefixed);
  } finally {
    nestedBranch = outer;
  }
}

/** Returns whether `mergeBranchPair()` built `schema` of a field's subschema and a branch's naming a `$ref` each, which
 * it can't meet before they are resolved: the `allOf` of the branch's and the field's, in that order. Retrieval meets
 * the two as it meets a branch over the field, as it does where it reaches them through the schemas declaring them.
 * The pair says so by its `REF_PAIR_KEY`, which the graph keys its content by, so a copy carrying it, as a spread does,
 * is read as the pair, and one holding a keyword beside the `allOf` or losing the marker, as JSON does, is read as the
 * `allOf` it is written as, whose first entry's annotations, the branch's, win
 *
 * @param schema - The schema to check
 * @returns - Whether it is such an `allOf`
 */
export function isRefPair(schema: object): boolean {
  return Reflect.get(schema, REF_PAIR_KEY) === true && Object.keys(schema).length === 1;
}

/** Whether an `unevaluatedProperties` of `entry` closes the object to keys an `additionalProperties` of another schema
 * merged with it takes: one other than `true` or `{}`, beside no `additionalProperties` of the entry's own, since an
 * entry's `unevaluatedProperties` sees only the annotations of the entry itself
 */
function closesSiblingKeys(entry: JSONSchema7): boolean {
  const unevaluated: unknown = Reflect.get(entry, 'unevaluatedProperties');
  return (
    entry.additionalProperties === undefined &&
    unevaluated !== undefined &&
    unevaluated !== true &&
    !(typeof unevaluated === 'object' && unevaluated !== null && Object.keys(unevaluated).length === 0)
  );
}

/** Returns the subschemas of a schema that describe one value it holds */
type Slot = (entry: JSONSchema7) => (JSONSchema7Definition | JSONSchema7Definition[] | undefined)[];

/** Returns the slot of the value of `key`: a schema's declaration of it and the `patternProperties` subschemas matching
 * it, or, in a schema with neither, its `additionalProperties`
 */
function propertySlot(key: string): Slot {
  return (entry) => {
    const reaching: (JSONSchema7Definition | undefined)[] = Object.entries(entry.patternProperties ?? {})
      .filter(([pattern]) => patternRegExp(pattern).test(key))
      .map(([, subschema]) => subschema);
    if (entry.properties !== undefined && Object.hasOwn(entry.properties, key)) {
      reaching.push(entry.properties[key]);
    }
    return reaching.length === 0 ? [entry.additionalProperties] : reaching;
  };
}

/** Returns the slots of the values `schema` describes whose merge keeps an `additionalProperties` of `true` or `{}`,
 * each with the keyword holding its subschema and the key under that keyword, if it has one: every property and
 * pattern, the `additionalProperties` and an `items` describing every item. A pattern is read against the
 * same pattern or else the `additionalProperties` of each schema; one the merge built from two patterns is read as
 * closed, see `withoutClosedAdditionalProperties()`
 */
function slotsOf(schema: JSONSchema7): [keyof JSONSchema7, string | undefined, Slot][] {
  return [
    ...Object.keys(schema.properties ?? {}).map((key): [keyof JSONSchema7, string, Slot] => [
      'properties',
      key,
      propertySlot(key),
    ]),
    ...Object.keys(schema.patternProperties ?? {}).map((pattern): [keyof JSONSchema7, string, Slot] => [
      'patternProperties',
      pattern,
      (entry) => [
        entry.patternProperties !== undefined && Object.hasOwn(entry.patternProperties, pattern)
          ? entry.patternProperties[pattern]
          : entry.additionalProperties,
      ],
    ]),
    ['additionalProperties', undefined, (entry) => [entry.additionalProperties]],
    ['items', undefined, (entry) => [entry.items]],
  ];
}

/** Returns the object subschemas of `objects` in `slot` */
function subschemasOf(slot: Slot, objects: readonly JSONSchema7[]): JSONSchema7[] {
  return objects.flatMap(slot).filter(isSchemaObject);
}

/** Returns `entry` and the subschemas it applies to its own value, its `allOf`, `anyOf`, `oneOf`, `then`, `else`,
 * `dependencies` and `dependentSchemas` ones, theirs included, of each `oneOf` those `oneOfMembers` keeps
 */
function withInPlaceSubschemas(
  entry: JSONSchema7,
  oneOfMembers: OneOfMembers = ({ oneOf = [] }) => oneOf,
): JSONSchema7[] {
  const dependentSchemas: unknown = Reflect.get(entry, 'dependentSchemas');
  const inPlace = [
    ...(entry.allOf ?? []),
    ...(entry.anyOf ?? []),
    ...oneOfMembers(entry),
    entry.then,
    entry.else,
    ...Object.values(entry.dependencies ?? {}),
    ...(typeof dependentSchemas === 'object' && dependentSchemas !== null ? Object.values(dependentSchemas) : []),
  ].filter(isSchemaObject);
  return [entry, ...inPlace.flatMap((subschema) => withInPlaceSubschemas(subschema, oneOfMembers))];
}

/** Returns the members of a schema's `oneOf` a walk of the subschemas applied in place goes into */
type OneOfMembers = (schema: JSONSchema7) => JSONSchema7Definition[];

/** Returns the subschemas `entries` apply to their own value (see `withInPlaceSubschemas()`), each `$ref` among them
 * followed to the definition `resolve` finds for it, once each, so a definition describing the object is read as one
 *
 * @param entries - The schemas
 * @param [resolve] - Returns the definition a schema's `$ref` names, if it is known
 * @param [oneOfMembers] - Returns the members of each `oneOf` walked into, all where not given
 * @returns - The subschemas, the definitions followed included
 */
function inPlaceResolved(
  entries: readonly JSONSchema7[],
  resolve?: ResolveRef,
  oneOfMembers?: OneOfMembers,
): JSONSchema7[] {
  const seen = new Set<JSONSchema7>();
  const visit = (entry: JSONSchema7): JSONSchema7[] =>
    withInPlaceSubschemas(entry, oneOfMembers).flatMap((subschema) => {
      const target = subschema.$ref === undefined ? undefined : resolve?.(subschema);
      if (!isSchemaObject(target) || seen.has(target)) {
        return [subschema];
      }
      seen.add(target);
      return [subschema, ...visit(target)];
    });
  return entries.flatMap(visit);
}

/** Returns `merged`, the merge of `objects`, without an `additionalProperties` of `true` or `{}` where `closed` or one
 * of `siblings` closes the keys it takes (see `closesSiblingKeys()`). The merge reads an `unevaluatedProperties` that
 * stands alone in a schema as the `additionalProperties` it equals, so what is left to find here is one beside
 * subschemas applied in place, and one the merge never meets. Each value the merge keeps the keyword for (see
 * `slotsOf()`) is read the same way against the subschemas of `objects` and `outside`, and those they apply in place
 * (see `withInPlaceSubschemas()`), that describe it, every one of which is a sibling of the others; a subschema
 * anywhere else keeps what the merge made of it. A value's subschema of `unchecked` holding a `$ref` is read as closing
 * it and every value below it, since the reference isn't resolved here and the form, which resolves it, never meets it
 * beside the merged value. Any other `$ref` describing a value is followed to the definition `resolve` finds for it.
 */
function withoutClosedAdditionalProperties(
  merged: JSONSchema7Definition,
  objects: readonly JSONSchema7[],
  siblings: readonly JSONSchema7[],
  outside: readonly JSONSchema7[] = [],
  unchecked: readonly JSONSchema7[] = [],
  resolve?: ResolveRef,
  closed = false,
): JSONSchema7Definition {
  if (typeof merged === 'boolean') {
    return merged;
  }
  let result = merged;
  if (
    merged.additionalProperties !== undefined &&
    isAllowAnySchema(merged.additionalProperties) &&
    (closed || siblings.some(closesSiblingKeys))
  ) {
    const { additionalProperties: _open, ...rest } = merged;
    result = rest;
  }
  let scope: JSONSchema7[] | undefined;
  for (const [keyword, key, slot] of slotsOf(result)) {
    // A pattern none of `objects` declares is one the merge built from two of theirs, whose subschemas it merged
    const built =
      keyword === 'patternProperties' &&
      !objects.some((entry) => Object.hasOwn(entry.patternProperties ?? {}, key as string));
    const declared = subschemasOf(built ? (entry) => Object.values(entry.patternProperties ?? {}) : slot, objects);
    const held: unknown = result[keyword];
    const subschema: unknown = key === undefined ? held : Reflect.get(held as object, key);
    // A value only one subschema describes is that declaration, which the merge left as it stands, and an allow-any one
    // the merge or the strip above left out holds no keyword to strip. shortcut: a tuple of another entry that the
    // declarations merged into is skipped; upgrade if a closer under a condition has to reach its items
    if (declared.length > 1 && isSchemaObject(subschema)) {
      // An option, or a `then`, `else`, `dependencies` or `dependentSchemas` subschema, describes the value only under a
      // choice or condition the form resolves after reading this merge, so one that closes it is read as closing it
      scope ??= [...objects.flatMap((object) => withInPlaceSubschemas(object)), ...outside];
      const describing = inPlaceResolved(subschemasOf(slot, scope), resolve);
      const beyond = subschemasOf(slot, unchecked).flatMap((each) => withInPlaceSubschemas(each));
      const stripped = withoutClosedAdditionalProperties(
        subschema,
        declared,
        describing,
        describing,
        beyond,
        resolve,
        closed || built || beyond.some((entry) => entry.$ref !== undefined),
      );
      if (stripped !== subschema) {
        result = { ...result, [keyword]: key === undefined ? stripped : { ...(held as object), [key]: stripped } };
      }
    }
  }
  return result;
}

/** Returns the subschemas `entry` applies to its own value, and those an `if` among them applies to its own, or
 * undefined where one of them sees every key: it holds an `additionalProperties` or, the entry aside, an
 * `unevaluatedProperties` that takes keys, so one other than `false`, or a `$ref` `resolve` doesn't find, which is read
 * as declaring every key. Each `$ref` it finds is followed, see `inPlaceResolved()`
 */
function seenBy(entry: JSONSchema7, resolve?: ResolveRef): JSONSchema7[] | undefined {
  const subschemas = inPlaceResolved([entry], resolve).flatMap((subschema) => [
    subschema,
    ...(isSchemaObject(subschema.if) ? inPlaceResolved([subschema.if], resolve) : []),
  ]);
  const takesKeys = (value: unknown) => value != null && value !== false;
  return subschemas.some(
    (subschema) =>
      takesKeys(subschema.additionalProperties) ||
      (subschema !== entry && takesKeys(Reflect.get(subschema, 'unevaluatedProperties'))) ||
      IN_PLACE_KEYS.slice(-3).some(
        (ref) => Reflect.get(subschema, ref) !== undefined && (ref !== '$ref' || resolve?.(subschema) === undefined),
      ),
  )
    ? undefined
    : subschemas;
}

/** Whether an `unevaluatedProperties` of `entry` reaches the keys none of the subschemas the entry sees (see
 * `seenBy()`) `declares`
 */
function rejects(entry: JSONSchema7, declares: (subschema: JSONSchema7) => boolean, resolve?: ResolveRef): boolean {
  return seenBy(entry, resolve)?.some(declares) === false;
}

/** Whether `closer` leaves the property `key` in place whatever its `unevaluatedProperties` rejects, as a plan's closers
 * leave the keys a taken branch's condition names, which the user changes to leave the branch. It is the plan's, so a
 * closing schema two fields share keeps open in each only what that field's plan reads
 */
export type KeepsOpen = (closer: object, key: string) => boolean;

const keepsNone: KeepsOpen = () => false;

/** Whether the own `properties` or `patternProperties` of `schema` take `key` */
export function takesKey({ properties, patternProperties }: JSONSchema7, key: string): boolean {
  return (
    Object.hasOwn(properties ?? {}, key) ||
    Object.keys(patternProperties ?? {}).some((pattern) => patternRegExp(pattern).test(key))
  );
}

/** Returns `open` without the `properties`, `patternProperties` and `additionalProperties` one of `closers`, each an
 * `unevaluatedProperties: false` that sees only its own subschemas, rejects (see `rejects()`), but for a property or
 * pattern a closer rejecting it keeps open, see `KeepsOpen`, and an `additionalProperties` that alone takes one of
 * `kept` such a closer keeps open and that isn't one of `owned`, which the schema beside `open` takes
 */
function withoutRejected(
  open: JSONSchema7Definition,
  closers: readonly JSONSchema7[],
  keeps: KeepsOpen = keepsNone,
  kept: readonly string[] = [],
  owned: readonly string[] = [],
): JSONSchema7Definition {
  if (typeof open !== 'object' || closers.length === 0) {
    return open;
  }
  const { properties, patternProperties, additionalProperties, ...rest } = open;
  const keptProperties = Object.entries(properties ?? {}).filter(
    ([key]) =>
      !closers.some(
        (entry) =>
          !keeps(entry, key) &&
          rejects(
            entry,
            (subschema) =>
              Object.hasOwn(subschema.properties ?? {}, key) ||
              Object.keys(subschema.patternProperties ?? {}).some((pattern) => patternRegExp(pattern).test(key)),
          ),
      ),
  );
  const extra = kept.filter((key) => !takesKey(open, key) && !owned.includes(key));
  const seen = {
    properties: keptProperties.length > 0 ? Object.fromEntries(keptProperties) : undefined,
    // A pattern meets each closer as `meeting()` meets one, so a key it shares with a closer's pattern keeps its schema,
    // but for one taking a key the closer keeps open
    patternProperties: closers.reduce<JSONSchema7['patternProperties']>((patterns, closer) => {
      const keepsPattern = (pattern: string) =>
        kept.some((key) => keeps(closer, key) && patternRegExp(pattern).test(key));
      const met =
        patterns &&
        meeting(
          {
            patternProperties: Object.fromEntries(
              Object.entries(patterns).filter(([pattern]) => !keepsPattern(pattern)),
            ),
          },
          closer,
        ).patternProperties;
      const result = patterns && {
        ...met,
        ...Object.fromEntries(Object.entries(patterns).filter(([pattern]) => keepsPattern(pattern))),
      };
      return result && Object.keys(result).length > 0 ? result : undefined;
    }, patternProperties),
    // A `false` closes what the entry does, and says so to a reader that knows no `unevaluatedProperties`
    additionalProperties:
      additionalProperties !== false &&
      closers.some((entry) => rejects(entry, () => false) && !extra.some((key) => keeps(entry, key)))
        ? undefined
        : additionalProperties,
  };
  return { ...rest, ...Object.fromEntries(Object.entries(seen).filter(([, value]) => value !== undefined)) };
}

/** Returns `open` with the keys `closer` doesn't declare meeting the schema its `unevaluatedProperties` holds, which
 * sees only the closer's own subschemas: a property or pattern of `open` that none of them declares is merged with that
 * schema, to `false` where it can't meet it, and so is an `additionalProperties` of `open`
 */
function meeting(open: JSONSchema7, closer: JSONSchema7): JSONSchema7 {
  const seen = seenBy(closer);
  if (seen === undefined) {
    return open;
  }
  const declared = (keyword: 'properties' | 'patternProperties') =>
    Object.fromEntries(seen.flatMap((subschema) => Object.keys(subschema[keyword] ?? {})).map((key) => [key, {}]));
  const closerPatterns = declared('patternProperties');
  const closing: JSONSchema7 = { properties: declared('properties'), patternProperties: closerPatterns };
  Reflect.set(closing, 'unevaluatedProperties', Reflect.get(closer, 'unevaluatedProperties'));
  // An `unevaluatedProperties` the schema keeps as a keyword stays one, rather than being read as closing its keys
  const { unevaluatedProperties, ...bare } = open as JSONSchema7 & { unevaluatedProperties?: JSONSchema7Definition };
  const merged = mergeArrayOfSchemaDefinitions([bare, closing]) as JSONSchema7;
  // The merge adds the keys the closer declares and the schema it holds, which stay the closer's, and the patterns it
  // builds from one of `open` and one of the closer, which are `open`'s
  const properties =
    open.properties &&
    Object.fromEntries(Object.keys(open.properties).map((key) => [key, getByPath(merged, ['properties', key])]));
  const ownPatterns = open.patternProperties;
  const patternProperties =
    ownPatterns &&
    Object.fromEntries(
      Object.entries(merged.patternProperties ?? {}).filter(
        ([pattern]) => !Object.hasOwn(closerPatterns, pattern) || Object.hasOwn(ownPatterns, pattern),
      ),
    );
  const { properties: _properties, patternProperties: _patterns, additionalProperties, ...rest } = merged;
  return {
    ...rest,
    ...(properties && { properties }),
    ...(patternProperties && { patternProperties }),
    ...(open.additionalProperties !== undefined && { additionalProperties }),
    ...(unevaluatedProperties !== undefined && { unevaluatedProperties }),
  };
}

/** Returns the schemas of `entries` as written whose `unevaluatedProperties` closes keys beside no
 * `additionalProperties` of their own, and `keeps` read for them: a partial stand-in keeps open what its entry does
 */
function closersOf(entries: readonly JSONSchema7[], keeps: KeepsOpen = keepsNone): [JSONSchema7[], KeepsOpen] {
  const closers = entries
    .map((entry): [JSONSchema7, JSONSchema7] => [partial.get(entry) ?? entry, entry])
    .filter(([closer]) => {
      const unevaluated: unknown = Reflect.get(closer, 'unevaluatedProperties');
      return (
        (typeof unevaluated === 'boolean' || isSchemaObject(unevaluated)) &&
        !isAllowAnySchema(unevaluated) &&
        closer.additionalProperties == null
      );
    });
  return [
    closers.map(([closer]) => closer),
    (closer, key) => closers.some(([standIn, entry]) => standIn === closer && keeps(entry, key)),
  ];
}

/** Returns `open` as `closers` leave it (see `closersOf()`): without the keys an `unevaluatedProperties: false` rejects
 * (see `withoutRejected()`), and with those one holding a schema reaches meeting it (see `meeting()`)
 */
function closedBy(
  open: JSONSchema7Definition,
  closers: readonly JSONSchema7[],
  keeps: KeepsOpen = keepsNone,
  kept: readonly string[] = [],
  owned: readonly string[] = [],
): JSONSchema7Definition {
  const isFalse = (closer: JSONSchema7) => Reflect.get(closer, 'unevaluatedProperties') === false;
  return closers
    .filter((closer) => !isFalse(closer))
    .reduce(
      (result, closer) => (typeof result === 'object' ? meeting(result, closer) : result),
      withoutRejected(open, closers.filter(isFalse), keeps, kept, owned),
    );
}

/** Sets on `schema` its own keys, and the options of its lists under `keywords`, as the `unevaluatedProperties: false`
 * of the closers among `entries` leave them (see `withoutRejected()`), since each closer sees only its own subschemas.
 * A closed option keeps the options it stands for, see `sourcesOfOption()`. A closer that can't be read, as one holding
 * a pattern that is no regular expression, leaves the schema as it is. shortcut: a closer holding a schema is left to
 * the merges that meet it already, since meeting it again isn't idempotent; upgrade if a `then`, `else`, dependency or
 * parent's declaration holding one has to close the field's own keys or an unpaired option
 *
 * @param schema - The schema, changed in place
 * @param entries - The schemas applied to the same value beside it, such as its `allOf` members and its taken branches
 * @param keywords - The `anyOf`/`oneOf` keywords whose lists are closed
 * @param [keepsOpen] - The keys each of `entries` leaves in place, see `KeepsOpen`
 * @param [kept] - The keys `keepsOpen` leaves in place, whose `additionalProperties` stays where it alone takes one, an
 *        option's only where the schema's own keys don't take it either
 */
export function closeOver(
  schema: object,
  entries: readonly object[],
  keywords: readonly string[],
  keepsOpen: KeepsOpen = keepsNone,
  kept: readonly string[] = [],
): void {
  const [closers, keeps] = closersOf(entries, keepsOpen);
  const closing = closers.filter((closer) => Reflect.get(closer, 'unevaluatedProperties') === false);
  if (closing.length === 0) {
    return;
  }
  const ownKeys = ['properties', 'patternProperties', 'additionalProperties'];
  const updates: [string, unknown][] = [];
  try {
    const own = withoutRejected(
      Object.fromEntries(
        ownKeys.filter((key) => Object.hasOwn(schema, key)).map((key) => [key, Reflect.get(schema, key)]),
      ),
      closing,
      keeps,
      kept,
    );
    for (const key of ownKeys) {
      const value: unknown = Reflect.get(own as object, key);
      if (!deepEquals(value, Reflect.get(schema, key))) {
        updates.push([key, value]);
      }
    }
    const owned = kept.filter((key) => takesKey(own as JSONSchema7, key));
    for (const keyword of keywords.filter((key) => Array.isArray(Reflect.get(schema, key)))) {
      const list = Reflect.get(schema, keyword) as JSONSchema7Definition[];
      let changed = false;
      const closed = list.map((option) => {
        const result = withoutRejected(option, closing, keeps, kept, owned);
        if (deepEquals(result, option)) {
          return option;
        }
        changed = true;
        optionSources.set(result as object, optionSources.get(option as object) ?? [option]);
        // A copy of a pair a branch's list built is labelled as that pair is, see `isBranchBuilt()`
        if (branchBuilt.has(option as object)) {
          branchBuilt.add(result as object);
        }
        return result;
      });
      if (changed) {
        updates.push([keyword, closed]);
      }
    }
  } catch {
    return;
  }
  for (const [key, value] of updates) {
    if (value === undefined) {
      Reflect.deleteProperty(schema, key);
    } else {
      Reflect.set(schema, key, value);
    }
  }
}

/** Shared `@x0k/json-schema-merge` shallow-allOf merge function used by `retrieveSchema` and
 * `omitExtraData`. Constructed once from a single comparator/merger/intersector/deduplicator
 * pipeline so both consumers share the same configuration without duplicating setup code.
 *
 * The merge knows only the draft-07 tuple, so where an entry declares `prefixItems` and none a draft-07 tuple, the
 * entries are merged as the draft-07 tuples they equal and the result turned back. A single `items` beside no
 * `prefixItems` describes every item in both drafts, so it meets each position as it meets a draft-07 tuple's.
 *
 * Usage: pass a schema that contains an `allOf` keyword and receive the merged result.
 *
 * @example
 * const merged = shallowAllOfMerge(schema); // schema.allOf is merged into the parent schema
 */
export default function shallowAllOfMerge(schema: JSONSchema7Definition): JSONSchema7Definition {
  // The schema's own `unevaluatedProperties` sees the annotations of its entries, so it is set aside and put back,
  // unless an `additionalProperties` or `unevaluatedProperties` of one of them leaves it no key to see
  const { unevaluatedProperties, ...own } = schema as JSONSchema7 & { unevaluatedProperties?: JSONSchema7Definition };
  const schemas = allOfSchemas(unevaluatedProperties === undefined ? schema : own);
  const objects = schemas.filter((entry) => typeof entry !== 'boolean');
  const isPrefixTuple =
    objects.some((entry) => Array.isArray(entry.prefixItems)) &&
    !objects.some(
      (entry) =>
        Array.isArray(entry.items) || (Array.isArray(entry.prefixItems) && entry.additionalItems !== undefined),
    );
  const merged = isPrefixTuple
    ? swapTupleKeys(mergeArrayOfSchemaDefinitions(schemas.map((entry) => swapTupleKeys(entry))), true)
    : mergeArrayOfSchemaDefinitions(schemas);
  const seesNothing = objects.some((entry) => additionalPropertiesKeywordName(entry) !== undefined);
  // An entry's `unevaluatedProperties: false` the merge kept as a keyword lands on the merged schema, where it would
  // read as seeing the keys the other entries declare. An option a merge of lists builds is read the same way, see
  // `mergeOptionLists()`
  const open = closedBy(
    withoutClosedAdditionalProperties(merged, objects, objects),
    ...closersOf(objects.filter((entry) => rewriteUnevaluated(entry) === entry)),
  );
  return unevaluatedProperties === undefined || seesNothing || typeof open === 'boolean'
    ? open
    : { ...open, unevaluatedProperties };
}

/** The meta-data keywords a branch's option relabels a field's option by, where the pair's constraints are both's */
export const ANNOTATION_KEYS = ['title', 'description', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly'];

/** The options of the lists each option a merge of option lists built was built from, see `mergeOptionLists()`, or
 * the written option or pair each closed copy `closeOver()` made stands for
 */
const optionSources = new WeakMap<object, readonly unknown[]>();

/** Returns the options of the `anyOf`/`oneOf` lists the option `option` was built from: one from each list in the order
 * they were merged, for an option a merge of option lists built, or for a closed copy `closeOver()` made, the one
 * written option it stands for, or the sources of the pair it closes. Undefined for an option neither built. A reader
 * asking whether a merge built the option counts them, as `isMergeBuilt()` does, since a closed copy of one written
 * option has one
 *
 * @param option - The option
 * @returns - The options it was built from
 */
export function sourcesOfOption(option: object): readonly unknown[] | undefined {
  return optionSources.get(option);
}

/** Returns the options a schema is read as built from: those a plan's merge of lists rebuilt it from or a closed copy
 * stands for, see `sourcesOfOption()`, each read the same way, as a `then` list merged over one an `allOf` rebuilt
 * builds from rebuilt options, or else the schema itself
 *
 * @param schema - The schema
 * @returns - The options it was built from
 */
export function sourcesOf(schema: unknown): readonly unknown[] {
  const sources = isObject(schema) ? sourcesOfOption(schema) : undefined;
  return sources ? sources.flatMap(sourcesOf) : [schema];
}

/** The options a merge of a `then`'s, `else`'s or `dependencies` list over the field's built, see `mergeOptionLists()` */
const branchBuilt = new WeakSet<object>();

/** Returns whether a merge of a branch's list over the field's built `option`, so the second option it was built from,
 * see `sourcesOfOption()`, is the branch's, whose annotations win over the first's
 *
 * @param option - The option
 * @returns - Whether a branch's merge built it
 */
export function isBranchBuilt(option: object): boolean {
  return branchBuilt.has(option);
}

/** The options a merge of option lists handed back as written, see `mergeOptionLists()` */
const handedBack = new WeakSet<object>();

/** Returns whether a merge of option lists handed `option` back as written, as an option no other list changed
 *
 * @param option - The option
 * @returns - Whether a merge of option lists handed it back
 */
export function isHandedBack(option: unknown): boolean {
  return isSchemaObject(option) && handedBack.has(option);
}

/** Whether options `left` and `right` hold the same `title`. A boolean option holds none */
export function sameTitle(left: unknown, right: unknown): boolean {
  const title = (left as JSONSchema7 | null)?.title;
  return title !== undefined && title === (right as JSONSchema7 | null)?.title;
}

/** Whether options `left` and `right` hold the same annotations, see `ANNOTATION_KEYS`, their properties' included */
export function sameAnnotations(left: unknown, right: unknown): boolean {
  return deepEquals(
    annotationsPart(left as JSONSchema7Definition, true),
    annotationsPart(right as JSONSchema7Definition, true),
  );
}

/** Returns the definition `resolve` finds for `schema` where it only names one, as an inline repeat of it writes it,
 * the annotations written beside the `$ref` over its own, else `schema`
 */
export function namedDefinition(schema: unknown, resolve?: ResolveRef) {
  if (!isSchemaObject(schema) || Object.keys(annotationsPart(schema)).join() !== '$ref') {
    return schema as JSONSchema7Definition;
  }
  const definition = resolve?.(schema);
  return isSchemaObject(definition)
    ? { ...definition, ...(annotationsPart(schema, true) as JSONSchema7) }
    : (definition ?? schema);
}

/** Returns whether `left` and `right` are equal but for the annotations a branch's option relabels an option by
 *
 * @param left - A schema
 * @param right - Another
 * @param [resolve] - Returns the definition a `$ref` names, so one only naming it reads as the definition
 * @returns - Whether they differ in their annotations alone, if at all
 */
export function equalButForAnnotations(left: unknown, right: unknown, resolve?: ResolveRef): boolean {
  return (
    compareSchemaDefinitions(
      annotationsPart(namedDefinition(left, resolve)),
      annotationsPart(namedDefinition(right, resolve)),
    ) === 0
  );
}

/** An option the merge of option lists builds, with the options of the lists it was built from, in their order */
export interface MergedOption {
  readonly option: JSONSchema7Definition;
  readonly sources: readonly JSONSchema7Definition[];
}

/** Returns the schemas `option` applies to its value along its chain of `$ref`s, the keywords beside each before its
 * definition, or `false` where the chain ends at one, which no data meets. A `$ref` `resolve` can't follow is kept
 */
export function alongRefs(option: JSONSchema7Definition, resolve?: ResolveRef): JSONSchema7[] | false {
  const parts: JSONSchema7[] = [];
  const seen = new Set<JSONSchema7Definition>();
  let current: JSONSchema7Definition | undefined = option;
  while (isSchemaObject(current) && !seen.has(current)) {
    seen.add(current);
    const target: JSONSchema7Definition | undefined = current.$ref === undefined ? undefined : resolve?.(current);
    if (target === undefined) {
      return [...parts, current];
    }
    const { $ref: _, ...beside } = current;
    if (Object.keys(beside).length > 0) {
      parts.push(beside);
    }
    current = target;
  }
  return current === false ? false : parts;
}

/** Returns the `$ref`s whose `ui:definitions` entries describe `schema`: those a merge recorded, else its own */
function refsOf(schema: JSONSchema7): readonly string[] {
  const merged = Reflect.get(schema, MERGED_REFS_KEY) as readonly string[] | undefined;
  const own = writtenRef(schema);
  return merged ?? (own === undefined ? [] : [own]);
}

/** Returns what a merge left out of `schema` for what it conflicts with, see `Dispute` */
function disputesOf(schema: JSONSchema7): readonly Dispute[] {
  return (Reflect.get(schema, DISPUTED_KEY) as readonly Dispute[] | undefined) ?? [];
}

/** Returns whether a merge of `schemas` finds no conflict among them */
function canMerge(schemas: JSONSchema7Definition[]): boolean {
  try {
    mergeArrayOfSchemaDefinitions(schemas);
    return true;
  } catch {
    return false;
  }
}

/** Returns whether the `$ref` of `option` names the same definition from the root as where it is written, which one
 * relative to a resource with an `$id` of its own may not
 */
function namesFromRoot(option: JSONSchema7, resolve?: ResolveRef): boolean {
  return resolve?.(option) === resolve?.({ $ref: option.$ref });
}

type DefinitionPair = [JSONSchema7Definition, JSONSchema7Definition];

/** The keys each subschema a pair went without took, see `mustHoldIn()` */
export type GoneWithout = ((name: string) => boolean)[];

const PROPERTY_MAPS = ['properties', 'patternProperties'];
const ITEM_KEYWORDS = ['prefixItems', 'items', 'additionalItems', 'unevaluatedItems'];
/** The most choices of `anyOf` and `oneOf` members `mustHoldIn()` reads one by one */
const MOST_CHOICES = 64;

/** The `$ref`s of the declarations and extra keys `mustHoldIn()` is reading against each other, see `extrasTake` */
const takingExtras = new Set<string | symbol>();

/** Returns `left` and `right` with each subschema both declare, under one property, pattern or tuple position or for the
 * extra keys or the items, replaced by what `meet` gives for the two, given the keyword holding them and their key or
 * position. A side none of whose subschemas changes is the same object, whose place a relative `$ref` in it resolves
 * against. shortcut: a tuple isn't met with a single `items`; upgrade if options spelling the two apart have to be
 */
function withEachShared(
  left: JSONSchema7,
  right: JSONSchema7,
  meet: (left: JSONSchema7Definition, right: JSONSchema7Definition, keyword: string, key?: string) => DefinitionPair,
): [JSONSchema7, JSONSchema7] {
  const withValues = <H extends object>(holders: readonly H[], key: string, values: readonly unknown[]): H[] =>
    holders.map((holder, side) => {
      if (values[side] === Reflect.get(holder, key)) {
        return holder;
      }
      return Object.assign(Array.isArray(holder) ? [...(holder as unknown[])] : { ...holder }, {
        [key]: values[side],
      }) as H;
    });
  let sides = [left, right];
  for (const keyword of [...PROPERTY_MAPS, 'additionalProperties', 'unevaluatedProperties', ...ITEM_KEYWORDS]) {
    const held = [left, right].map((side): unknown => Reflect.get(side, keyword));
    const isTuple = held.every((value) => Array.isArray(value));
    if (isTuple || (PROPERTY_MAPS.includes(keyword) && held.every((value) => isSchemaObject(value)))) {
      let holders = held as object[];
      for (const key of Object.keys(holders[1]).filter((each) => Object.hasOwn(holders[0], each))) {
        const [one, other] = holders.map((holder) => Reflect.get(holder, key) as JSONSchema7Definition);
        holders = withValues(holders, key, meet(one, other, keyword, key));
      }
      sides = withValues(sides, keyword, holders);
    } else if (held.every((value) => isSchemaObject(value))) {
      sides = withValues(sides, keyword, meet(held[0], held[1], keyword));
    }
  }
  return [sides[0], sides[1]];
}

/** Returns where the uiSchema describes the subschema under `keyword`, at `key` of it, of the schema at `paths`, whose
 * two sides are `sides`
 */
function describedAt(
  paths: readonly UiPath[],
  keyword: string,
  key: string | undefined,
  sides: readonly JSONSchema7[],
): UiPath[] {
  let steps: UiPath[] = [[key as string]];
  if (ITEM_KEYWORDS.includes(keyword) && key !== undefined) {
    // A tuple position is described at its index of the array under its keyword, or by an `items` given for every item
    steps = keyword === 'prefixItems' ? [['prefixItems', Number(key)]] : [['items'], ['items', Number(key)]];
  } else if (
    keyword === 'additionalItems' ||
    (keyword === 'unevaluatedItems' && sides.some((side) => Array.isArray(side.items)))
  ) {
    // The items past a tuple `items` are described apart from its positions, which an `items` object describes
    steps = [['additionalItems']];
  } else if (ITEM_KEYWORDS.includes(keyword)) {
    // The uiSchema describes items under either of two keys
    steps = [['items'], ['additionalItems']];
  } else if (keyword !== 'properties') {
    // A key a pattern takes is described as any extra one
    steps = [['additionalProperties']];
  }
  return paths.flatMap((path) => steps.map((step) => [...path, ...step]));
}

/** Returns the object subschemas of `schemas` describing the value under `keyword`, at `key` of it, see
 * `withEachShared()`, which a check of that value reads beside the pair's
 */
function besideAt(schemas: readonly JSONSchema7[], keyword: string, key?: string): JSONSchema7[] {
  const atKeyword: Slot = (entry) => {
    if (key === undefined) {
      return [Reflect.get(entry, keyword) as JSONSchema7Definition];
    }
    if (keyword === 'patternProperties') {
      // A key the pattern takes is an extra key of a schema without that pattern, as `slotsOf()` reads it, where it
      // declares none of those keys and no other pattern, which may take one
      const { properties = {}, patternProperties = {} } = entry;
      if (Object.hasOwn(patternProperties, key)) {
        return [patternProperties[key]];
      }
      const declares = Object.keys(properties).some((name) => patternRegExp(key).test(name));
      return declares || Object.keys(patternProperties).length > 0 ? [] : [entry.additionalProperties];
    }
    // A tuple position is one of the tuple under either keyword, or else one of the items past it
    const tuple = ['prefixItems', 'items'].map((name): unknown => Reflect.get(entry, name)).find(Array.isArray);
    const past = Array.isArray(Reflect.get(entry, 'prefixItems')) || !Array.isArray(entry.items);
    return [(tuple?.[Number(key)] ?? (past ? entry.items : entry.additionalItems)) as JSONSchema7Definition];
  };
  return subschemasOf(keyword === 'properties' ? propertySlot(key as string) : atKeyword, schemas);
}

/** Returns whether `one` and `other` are one schema: the same object, or written the same with each `$ref` in them
 * naming the same definition through `resolve`, which reads a relative one against the resource holding it. A dynamic
 * or recursive reference is read as naming another. A pair met again below itself, as a schema built with cycles holds,
 * is read as the same, as `deepEquals()` reads it
 */
function isSameSchema(one: unknown, other: unknown, resolve?: ResolveRef, comparing: [object, object][] = []): boolean {
  if (one === other) {
    return true;
  }
  if (typeof one !== 'object' || typeof other !== 'object' || one === null || other === null) {
    return false;
  }
  if (comparing.some(([mine, theirs]) => mine === one && theirs === other)) {
    return true;
  }
  comparing.push([one, other]);
  const keys = Object.keys(one);
  if (Array.isArray(one) !== Array.isArray(other) || keys.length !== Object.keys(other).length) {
    return false;
  }
  return keys.every((key) => {
    const [mine, theirs]: unknown[] = [Reflect.get(one, key), Reflect.get(other, key)];
    if (key === '$ref') {
      const definition = resolve?.(one);
      return mine === theirs && definition !== undefined && definition === resolve?.(other);
    }
    return (
      !['$dynamicRef', '$recursiveRef'].includes(key) &&
      Object.hasOwn(other, key) &&
      isSameSchema(mine, theirs, resolve, comparing)
    );
  });
}

/** Returns whether data meeting `sides` and `beside` has to hold the subschema both sides declare under `keyword`, at
 * `key` of it: an item within the least number of items they take, a pattern or the extra keys where the keys either
 * side or a subschema it applies in place declares (see `inPlaceResolved()`), but for those let go or the other's extra
 * keys take, are fewer than the least number of keys they
 * take, or a key data can't go without along with those the check let go before: one they require, one each member of
 * an inline `anyOf` or `oneOf` asks for, any inline `allOf` member asks for, or a `dependencies` or `dependentRequired`
 * array lists, or one a closed object without patterns can't hold its least number of keys without. The least number
 * an inline `anyOf` or `oneOf` takes is its least member's. The extra keys take a key one side declares only where its
 * declaration conflicts with the other's extra keys beyond what data can go without inside them, see
 * `withoutConflicts()`, both read along their `$ref`s by `resolve`. The check is asked of each subschema a pair goes
 * without, and keeps the pair to them in `goneWithout`, which every check of one pair shares. shortcut: an `if`/`then`, a
 * `not`, a `propertyNames`, a schema dependency or a member behind a `$ref` forcing a subschema isn't read; upgrade if a
 * pair one of those forces is offered
 */
function mustHoldIn(
  sides: readonly JSONSchema7[],
  beside: readonly JSONSchema7[],
  goneWithout: GoneWithout = [],
  resolve?: ResolveRef,
) {
  // Whether data meeting all of `subschemas` can hold the key `name`
  const canHold = (subschemas: readonly JSONSchema7[], name: string) =>
    subschemas
      .flatMap(propertySlot(name))
      .every((subschema) => alongRefs(subschema as JSONSchema7Definition, resolve) !== false);
  // Each choice data meeting all of `entries` makes of one member of every `anyOf` and `oneOf`, as the subschemas it
  // then always meets, `allOf` members and followed `$ref`s included. A definition is read once and its choices reused
  // wherever it is named; one naming itself reads as asking nothing more there. shortcut: past `MOST_CHOICES` there are
  // none, and data is read as meeting only `entries`, holding any key they or their subschemas declare, which offers
  // the pair; upgrade if such a pair is reported
  const choicesOf = (entries: readonly JSONSchema7[]): JSONSchema7[][] | undefined => {
    const read = new Map<JSONSchema7, JSONSchema7[][]>();
    let tooMany = false;
    const times = (left: JSONSchema7[][], right: JSONSchema7[][]) => {
      tooMany ||= left.length * right.length > MOST_CHOICES;
      return tooMany ? [] : left.flatMap((one) => right.map((other) => [...one, ...other]));
    };
    const of = (entry: JSONSchema7Definition): JSONSchema7[][] => {
      if (!isSchemaObject(entry)) {
        return entry ? [[]] : [];
      }
      const target = entry.$ref === undefined ? undefined : resolve?.(entry);
      if (target === false) {
        return [];
      }
      if (isSchemaObject(target) && !read.has(target)) {
        read.set(target, [[]]);
        read.set(target, of(target));
      }
      const followed = isSchemaObject(target) ? [read.get(target)!] : [];
      const lists = [entry.anyOf, entry.oneOf].filter((members) => members !== undefined && members.length > 0);
      return [...followed, ...(entry.allOf ?? []).map(of), ...lists.map((members) => members!.flatMap(of))].reduce(
        times,
        [[entry]],
      );
    };
    // A `oneOf` applied twice, named or written out, gives a choice of each member twice, but data meeting two members
    // of one fails it, whichever copy each is met through
    const choices = entries
      .map(of)
      .reduce(times, [[]])
      .filter((choice) =>
        choice.every(
          ({ oneOf = [] }) =>
            oneOf.filter((member) => choice.some((met) => isSameSchema(met, member, resolve))).length < 2,
        ),
      );
    return tooMany ? undefined : choices;
  };
  // `entry` and the subschemas data meeting it always meets, its `allOf` members and followed `$ref`s, theirs included
  const alwaysMet = (entry: JSONSchema7Definition | undefined, met = new Set<JSONSchema7>()): JSONSchema7[] => {
    if (!isSchemaObject(entry) || met.has(entry)) {
      return [];
    }
    met.add(entry);
    const target = entry.$ref === undefined ? undefined : resolve?.(entry);
    return [entry, ...[...(entry.allOf ?? []), target].flatMap((subschema) => alwaysMet(subschema, met))];
  };
  // The most of `names` data making one of `choices` can hold, of those it `evaluates` where given
  const mostHeld = (
    names: readonly string[],
    choices: readonly JSONSchema7[][],
    evaluates?: (choice: readonly JSONSchema7[], name: string) => boolean,
  ) =>
    Math.max(
      ...choices.map(
        (choice) => names.filter((name) => canHold(choice, name) && (evaluates?.(choice, name) ?? true)).length,
      ),
    );
  const keysOf = (subschemas: readonly JSONSchema7[]) =>
    Object.keys(Object.assign({}, ...subschemas.map(({ properties }) => properties)));
  const needs = (schema: JSONSchema7, gone: (name: string) => boolean): boolean => {
    const named = [
      schema.required,
      ...[schema.dependencies, Reflect.get(schema, 'dependentRequired')].flatMap((map) =>
        isObject(map) ? Object.values(map) : [],
      ),
    ]
      .filter((list): list is string[] => Array.isArray(list))
      .flat();
    const neededBy = (member: JSONSchema7Definition) =>
      alongRefs(member, resolve) === false || (isSchemaObject(member) && needs(member, gone));
    // An `unevaluatedProperties` sees the keys its subschemas declare, an `additionalProperties` only its own schema's.
    // Data has to meet only the subschemas of the choice it makes, where a subschema seeing every key (see `seenBy()`)
    // evaluates any
    const closed = schema.additionalProperties === false;
    const holding = closed ? [schema] : inPlaceResolved([schema], resolve);
    // A choice evaluates what the object applies in place, of a `oneOf` beside the subschemas it meets only the member it
    // took, since data making it fails the others, and none where that member is `true`. A `oneOf` beside none of them,
    // as one under an `anyOf` member it didn't take, counts in full. Past `MOST_CHOICES` every key is read as evaluated,
    // see `choicesOf()`
    const mostEvaluated = (names: readonly string[]) => {
      const choices = closed ? [holding] : choicesOf([schema]);
      if (closed || choices === undefined) {
        return mostHeld(names, choices ?? [[schema]]);
      }
      const evaluated = new Map<readonly JSONSchema7[], JSONSchema7[]>();
      const evaluatedBy = (choice: readonly JSONSchema7[]) => {
        const taken = new Set<JSONSchema7Definition>(choice);
        const kept: OneOfMembers = (holder) =>
          taken.has(holder) ? (holder.oneOf ?? []).filter((member) => taken.has(member)) : (holder.oneOf ?? []);
        return inPlaceResolved([schema], resolve, kept);
      };
      return mostHeld(names, choices, (choice, name) => {
        if (!evaluated.has(choice)) {
          evaluated.set(choice, evaluatedBy(choice));
        }
        return evaluated.get(choice)!.some((subschema) => takesKey(subschema, name));
      });
    };
    return (
      named.some(gone) ||
      ((schema.minProperties ?? 0) > 0 &&
        (closed || (Reflect.get(schema, 'unevaluatedProperties') === false && seenBy(schema, resolve) !== undefined)) &&
        holding.every(({ patternProperties }) => patternProperties === undefined) &&
        mostEvaluated(keysOf(holding).filter((name) => !gone(name))) < schema.minProperties!) ||
      (schema.allOf ?? []).some(neededBy) ||
      [schema.anyOf, schema.oneOf].some(
        (members) => members !== undefined && members.length > 0 && members.every(neededBy),
      )
    );
  };
  // The least `read` asks of data, an `allOf` member asking in full and an `anyOf` or `oneOf` as its least member does
  const leastOf = (read: (schema: JSONSchema7) => number) => {
    const asks = (schema: JSONSchema7Definition): number => {
      if (alongRefs(schema, resolve) === false) {
        return Infinity;
      }
      if (!isSchemaObject(schema)) {
        return 0;
      }
      return Math.max(
        read(schema),
        ...(schema.allOf ?? []).map(asks),
        ...[schema.anyOf, schema.oneOf]
          .filter((members) => members !== undefined && members.length > 0)
          .map((members) => Math.min(...members!.map(asks))),
      );
    };
    return Math.max(0, ...[...sides, ...beside].map(asks));
  };
  const least = leastOf((schema) =>
    Math.max(schema.minItems ?? 0, schema.contains === undefined ? 0 : getByPath<number>(schema, 'minContains', 1)),
  );
  const positions = Math.max(
    0,
    ...sides.map(
      (side) =>
        ['prefixItems', 'items'].map((keyword): unknown => Reflect.get(side, keyword)).find(Array.isArray)?.length ?? 0,
    ),
  );
  const leastKeys = leastOf(({ minProperties = 0 }) => minProperties);
  // Each side and the subschemas it applies in place, whose keys data meeting the side can hold too
  const seen = sides.map((side) => inPlaceResolved([side], resolve));
  const declarers = (side: number, name: string) => seen[side].filter((subschema) => takesKey(subschema, name));
  // The choices data meeting each side can make beside the subschemas the other always meets, see `choicesOf()`: none
  // requiring a key one of them can't hold
  const choicesBeside = sides.map((side, index) =>
    choicesOf([side])?.filter((choice) => {
      const met = [...choice, ...alwaysMet(sides[1 - index])];
      return choice.every(({ required }) => !Array.isArray(required) || required.every((name) => canHold(met, name)));
    }),
  );
  // Whether a `then`, `else` or dependency schema of `side` declares `name` where data can trigger it: a `then` where the
  // keys its `if` requires can be held beside the other side, a dependency where its own key can. shortcut: an `if` is
  // read only for its own `required`; upgrade if a pair one forces otherwise is offered
  const triggers = (side: number, name: string) => {
    const met = [...alwaysMet(sides[1 - side]), ...alwaysMet(sides[side])];
    const holds = (keys: unknown) => !Array.isArray(keys) || keys.every((needed) => canHold(met, needed));
    const declares = (branch: unknown) =>
      isSchemaObject(branch) && inPlaceResolved([branch], resolve).some((subschema) => takesKey(subschema, name));
    return seen[side].some(
      (subschema) =>
        (declares(subschema.then) && holds(isSchemaObject(subschema.if) ? subschema.if.required : undefined)) ||
        declares(subschema.else) ||
        [subschema.dependencies, Reflect.get(subschema, 'dependentSchemas')].some(
          (map) =>
            isObject(map) && Object.entries(map).some(([trigger, branch]) => declares(branch) && holds([trigger])),
        ),
    );
  };
  return (keyword: string, key?: string): boolean => {
    if (ITEM_KEYWORDS.includes(keyword)) {
      return least > Number(key ?? positions);
    }
    // The extra keys under `extrasKeyword` of one side take `name` where the other's declaration conflicts with them,
    // each declaring side's read in turn
    const extrasTake = (name: string, extrasKeyword: string) => {
      const declaring = [0, 1].filter((side) => declarers(side, name).length > 0);
      return declaring.length === 0 || declaring.some((side) => extrasTakeFrom(name, extrasKeyword, side));
    };
    // The `additionalProperties` of either side, or of a subschema it always meets, not declaring the key takes it too
    const extrasOf = (side: JSONSchema7, name: string) =>
      alwaysMet(side)
        .filter((subschema) => !takesKey(subschema, name))
        .flatMap(({ additionalProperties }) => (additionalProperties === undefined ? [] : [additionalProperties]));
    const extrasTakeFrom = (name: string, extrasKeyword: string, declaring: number) => {
      const extras = sides[1 - declaring];
      // An `additionalProperties` takes every key its own schema doesn't declare, whatever its subschemas declare. Data
      // makes one of the extras side's choices, or triggers a declaration beside it (see `triggers()`), so the key is
      // taken only where each choice it can make takes it and it triggers none. Past `MOST_CHOICES`, any subschema the
      // side applies in place declaring it counts
      const seesOwnOnly = extrasKeyword === 'additionalProperties' && Reflect.get(extras, extrasKeyword) !== undefined;
      const triggered = !seesOwnOnly && triggers(1 - declaring, name);
      const declaresToo = seesOwnOnly
        ? [takesKey(extras, name)]
        : (choicesBeside[1 - declaring]?.map(
            (choice) => triggered || choice.some((subschema) => takesKey(subschema, name)),
          ) ?? [declarers(1 - declaring, name).length > 0]);
      return [...new Set(declaresToo)].every((declares) => extrasTakeWith(name, extrasKeyword, declaring, declares));
    };
    const extrasTakeWith = (name: string, extrasKeyword: string, declaring: number, declaresToo: boolean) => {
      const extras = sides[1 - declaring];
      const otherExtras = extrasOf(extras, name);
      if (declaresToo && otherExtras.length === 0) {
        return false;
      }
      // An object without extra keys closes the key with its `unevaluatedProperties`, if any, where nothing else it sees
      // evaluates the key, an `if` declaring it included
      const unevaluated =
        seenBy(extras, resolve)?.some(
          (subschema) => !seen[1 - declaring].includes(subschema) && takesKey(subschema, name),
        ) === false
          ? Reflect.get(extras, 'unevaluatedProperties')
          : undefined;
      // Where the extras side declares the key too, only an `additionalProperties` not seeing that declaration takes it.
      // Only a declaration data always meets is read, since data can avoid an `anyOf` member or `then` declaring the key,
      // unless an `unevaluatedProperties` it always meets takes the key there, as it does where no subschema data always
      // meets declares the key, and every declaration is read.
      // shortcut: one every member declares alike isn't read either, which offers the pair, and beside such an
      // `unevaluatedProperties` the declarations are read as taken; upgrade if a pair either misreads is reported
      const met = alwaysMet(sides[declaring]);
      const metDeclaring = met.filter((subschema) => takesKey(subschema, name));
      const avoidable =
        metDeclaring.length > 0 ||
        met.every((subschema) => Reflect.get(subschema, 'unevaluatedProperties') === undefined);
      const slots = [
        [
          ...(avoidable ? metDeclaring : declarers(declaring, name)).flatMap(propertySlot(name)),
          ...extrasOf(sides[declaring], name),
        ],
        [...(declaresToo ? [] : [Reflect.get(extras, extrasKeyword) ?? unevaluated]), ...otherExtras],
      ];
      const [declared, extra] = slots.map((slot) =>
        slot.map((subschema) => alongRefs(subschema as JSONSchema7Definition, resolve)),
      );
      if (declared.includes(false) || extra.includes(false)) {
        return true;
      }
      const [own, other] = [declared, extra].map((parts) => (parts as JSONSchema7[][]).flat());
      if (!canMerge(own) || !canMerge(other)) {
        return true;
      }
      // What conflicts inside the two that data can go without doesn't take the key, as `withoutConflicts()` reads it
      const [ownRead, otherRead] = [own, other].map(keywordsOf);
      // Definitions naming themselves below are read once, as `withRefRead()` reads them: met again, the outer read
      // decides. An inline subschema is as deep as it's written, so only the `$ref`s in the two slots can come back
      const refs = slots.map((slot) =>
        slot.flatMap((subschema) =>
          isSchemaObject(subschema) && subschema.$ref !== undefined ? [subschema.$ref] : [],
        ),
      );
      const reading = refs.flat().length === 0 ? Symbol('inline') : JSON.stringify(refs);
      if (takingExtras.has(reading)) {
        return false;
      }
      takingExtras.add(reading);
      try {
        const rest = withoutConflicts(ownRead, otherRead, besideAt(beside, 'properties', name), [], [[]], [], resolve);
        return !canMerge([ownRead, rest]);
      } finally {
        takingExtras.delete(reading);
      }
    };
    const takes = (name: string) => {
      if (keyword === 'properties') {
        return name === key;
      }
      if (keyword === 'patternProperties') {
        return patternRegExp(key as string).test(name);
      }
      return extrasTake(name, keyword);
    };
    const gone = [...goneWithout, takes];
    const isGone = (name: string) => gone.some((was) => was(name));
    // Data holds its least number of keys outside a pattern or the extra keys where the options declare enough
    const declaredKeys = () =>
      mostHeld(
        keysOf(seen.flat()).filter((name) => !isGone(name) && !extrasTake(name, 'additionalProperties')),
        choicesOf(sides) ?? [[...sides]],
      );
    if (keyword !== 'properties' && leastKeys > 0 && declaredKeys() < leastKeys) {
      return true;
    }
    if ([...sides, ...beside].some((schema) => needs(schema, isGone))) {
      return true;
    }
    goneWithout.push(takes);
    return false;
  };
}

/** Returns `right`, an `allOf` entry's option, without each subschema conflicting with the one `left`, the field's,
 * declares in its place that data meeting both and `beside` can go without, see `mustHoldIn()`, or without what
 * conflicts inside it where it can go without that, read beside the subschemas of `beside` in that place. `disputed`,
 * where given, collects where the uiSchema describes each one left out, below `paths`
 */
export function withoutConflicts(
  left: JSONSchema7,
  right: JSONSchema7,
  beside: readonly JSONSchema7[] = [],
  disputed: UiPath[] = [],
  paths: readonly UiPath[] = [[]],
  goneWithout: GoneWithout = [],
  resolve?: ResolveRef,
): JSONSchema7 {
  const mustHold = mustHoldIn([left, right], beside, goneWithout, resolve);
  return withEachShared(left, right, (one, other, keyword, key) => {
    if (canMerge([one, other])) {
      return [one, other];
    }
    const at = describedAt(paths, keyword, key, [left, right]);
    // Only two schemas that are objects conflict
    const inner: UiPath[] = [];
    const rest = withoutConflicts(
      one as JSONSchema7,
      other as JSONSchema7,
      besideAt(beside, keyword, key),
      inner,
      at,
      [],
      resolve,
    );
    if (canMerge([one, rest])) {
      disputed.push(...inner);
      return [one, rest];
    }
    if (mustHold(keyword, key)) {
      return [one, other];
    }
    disputed.push(...at);
    return [one, true];
  })[1];
}

/** Returns the keywords of `parts`, see `alongRefs()`, merged, without the identifiers and definitions, which are those
 * of the definition's own place, which its subschemas keep
 */
function keywordsOf(parts: readonly JSONSchema7[]): JSONSchema7 {
  const keywords = parts.map((part) =>
    Object.fromEntries(Object.entries(part).filter(([key]) => !UNSTUBBABLE_KEYWORDS.has(key))),
  );
  return { ...(mergeArrayOfSchemaDefinitions(keywords.length > 0 ? keywords : [{}]) as JSONSchema7) };
}

/** What reading a pair below another gave, see `withRefRead()`: the pair read, or the error the read threw, where the
 * uiSchema describes each subschema it left out, and how many paths to it and the pairs below it naming different
 * `$ref`s it read
 */
interface PairRead {
  met?: DefinitionPair;
  error?: unknown;
  inner: UiPath[];
  paths: number;
}

/** How many paths to the pairs naming different `$ref`s below a pair `withRefRead()` reads: each path's read is merged
 * into the pair apart
 */
const READ_PATHS = 1000;

/** The pairs `withRefRead()` read below the pair `mergedPair()` is reading, by the place each is read in */
const pairReads = new Map<string, PairRead>();
/** How many more paths to a pair naming different `$ref`s below it `withRefRead()` reads */
let pathsLeft = READ_PATHS;

const objectIds = new WeakMap<object, number>();
let idCount = 0;

/** Returns a number naming `value` where it is an object, whose place a relative `$ref` in it resolves against, and
 * else `value`
 */
function idOf(value: unknown): unknown {
  if (!isObject(value)) {
    return value;
  }
  if (!objectIds.has(value)) {
    idCount += 1;
    objectIds.set(value, idCount);
  }
  return objectIds.get(value);
}

/** Returns `left` and `right`, where they name different `$ref`s, with the one whose annotations win, `right` where
 * `isBranch` and else `left`, read as the keywords of the definition it names, since a schema holds one `$ref` and the
 * keywords beside it win over its definition's; and so for each subschema both declare, see `withEachShared()`. Where
 * only the `$ref` of `left` can be read from the root, as the pair's is, `right` is read either way, without the
 * annotations `left` gives. So is it where the two definitions conflict, without what conflicts, see
 * `withoutConflicts()`, or the pair is rejected where `isBranch` or data can't go without it. The definition's own
 * `$ref`s stay, so definitions naming one another aren't followed further. Both are `false` where either names a
 * definition that is. `nested`, where given, collects where the uiSchema describes each subschema left out
 */
function withRefRead(
  left: JSONSchema7Definition,
  right: JSONSchema7Definition,
  resolve: ResolveRef | undefined,
  isBranch: boolean,
  beside: readonly JSONSchema7[] = [],
  reading: readonly string[] = [],
  nested: UiPath[] = [],
  goneWithout: GoneWithout = [],
): DefinitionPair {
  if (!isSchemaObject(left) || !isSchemaObject(right)) {
    return [left, right];
  }
  let [own, other] = [left, right];
  // Definitions naming themselves below are read once, not again where they name themselves
  const pair = `${left.$ref} ${right.$ref}`;
  // A subschema whose conflict sits behind a `$ref` of its own is left out where data can go without it, as
  // `withoutConflicts()` leaves one out
  const meetSharedIn = (sides: readonly JSONSchema7[]) => {
    const mustHold = mustHoldIn(sides, beside, goneWithout, resolve);
    return (
      one: JSONSchema7Definition,
      another: JSONSchema7Definition,
      keyword: string,
      key?: string,
    ): DefinitionPair => {
      const inside = besideAt(beside, keyword, key);
      const below = [...reading, pair];
      // A definition the pair's subschemas name in many places is read once for each place it is read the same in,
      // rather than once for each path to it
      const place = JSON.stringify([[one, another, ...inside].map(idOf), below]);
      // Only a pair naming different `$ref`s follows a definition, which many paths can name
      const cost = isSchemaObject(one) && isSchemaObject(another) && one.$ref !== another.$ref ? 1 : 0;
      let read = pairReads.get(place);
      if ((read?.paths ?? cost) > pathsLeft) {
        // shortcut: past `READ_PATHS`, the entry's side gives way even where the two agree, so the pair is kept but
        // loses it there; upgrade if a schema that wide and deep has to keep it
        read = { inner: [], paths: 0 };
      } else if (read === undefined) {
        const before = pathsLeft;
        pathsLeft -= cost;
        read = { inner: [], paths: 0 };
        try {
          read.met = withRefRead(one, another, resolve, isBranch, inside, below, read.inner);
        } catch (error) {
          read.error = error;
        }
        read.paths = before - pathsLeft;
        pairReads.set(place, read);
      } else {
        pathsLeft -= read.paths;
      }
      if (read.met === undefined) {
        if ('error' in read && (isBranch || mustHold(keyword, key))) {
          throw read.error;
        }
        nested.push(...describedAt([[]], keyword, key, sides));
        return [one, true];
      }
      // What is left out below is left out of the entries describing this schema too, under the subschema's path
      const { inner } = read;
      nested.push(...describedAt([[]], keyword, key, sides).flatMap((at) => inner.map((path) => [...at, ...path])));
      return read.met;
    };
  };
  const bothNamed = left.$ref !== undefined && right.$ref !== undefined;
  // An inline side is as deep as it's written, so only a pair naming two `$ref`s can meet itself again
  const isRepeated = bothNamed && reading.includes(pair);
  if (left.$ref !== right.$ref && !isBranch && isRepeated) {
    // A pair met again below itself isn't read further, so where its definitions conflict the entry's gives way there.
    // Neither is `false`, or the pair above it was read as `false` before meeting it. shortcut: the entry's whole side
    // gives way, not only what conflicts, since retrieval reads a `$ref` pair below as a branch's, which rejects a
    // conflict; and a pair of options written inline repeats a level later than their `$ref` spelling. Upgrade if a
    // field only the entry's definition declares has to render at every depth
    const parts = [left, right].map((option) => keywordsOf(alongRefs(option, resolve) as JSONSchema7[]));
    if (!canMerge(parts)) {
      nested.push([]);
      return [left, true];
    }
  }
  // A branch's option naming a `$ref` the field's doesn't leaves the pair that `$ref`
  if (left.$ref !== right.$ref && (bothNamed || !isBranch) && !isRepeated) {
    const [leftParts, rightParts] = [left, right].map((option) => alongRefs(option, resolve));
    if (leftParts === false || rightParts === false) {
      return bothNamed ? [false, false] : [left, right];
    }
    const written = keywordsOf(rightParts);
    // The pair keeps one `$ref`, beside which the subschemas behind it can't be met, so they are met here, read as both
    // definitions give them, where a `$ref` of their own may hide a conflict
    const leftWritten = keywordsOf(leftParts);
    const [leftRead, rightRead] = withEachShared(leftWritten, written, meetSharedIn([leftWritten, written]));
    // The pair's merge sees no conflict behind the `$ref` it keeps, so one the two definitions have is looked for here
    const meets = canMerge([leftRead, rightRead]) && rightRead === written;
    // A subschema met on the left, as one whose `$ref`s differ is, is kept only where the left is read
    if (bothNamed || !meets || leftRead !== leftWritten) {
      const keepsLeft = isBranch || !meets || (!namesFromRoot(right, resolve) && namesFromRoot(left, resolve));
      const disputes = [...disputesOf(keepsLeft ? right : left)];
      let read = keepsLeft ? rightRead : leftRead;
      if (!meets) {
        read = isBranch ? read : withoutConflicts(leftRead, rightRead, beside, nested, [[]], goneWithout, resolve);
        if (!canMerge([leftRead, read])) {
          throw new Error('The definitions of the two options conflict');
        }
        disputes.push({ refs: refsOf(right), paths: [...nested] });
      }
      if (keepsLeft && !isBranch) {
        // A copy loses the place a relative `$ref` resolves in, so a subschema holding one keeps its annotations
        const isPlaced = (schema: JSONSchema7) => schema.$ref !== undefined && !namesFromRoot(schema, resolve);
        read = leftParts.reduce<JSONSchema7>((schema, part) => withoutHeldBy(schema, part, false, isPlaced), read);
      }
      // Both sides' `$ref`s, as `setPairedLists()` records them, since a subschema of the pair met here may be merged
      // with nothing more than the `$ref` of the side not read
      const refs = [...new Set((isBranch ? [right, left] : [left, right]).flatMap(refsOf))];
      read = { ...read, [MERGED_REFS_KEY]: refs, [DISPUTED_KEY]: disputes } as JSONSchema7;
      [own, other] = keepsLeft ? [left, read] : [read, right];
    }
  }
  return withEachShared(own, other, meetSharedIn([own, other]));
}

/** Sets on `merged`, the merge of `left` and `right`, what the merge doesn't keep of the two, and so on each subschema
 * both declare: the `$ref`s the two name, those whose annotations win first, and each list both hold, merged as the
 * lists are, so each of its options records the written ones it was built from, which a precompiled validator scores it
 * by. `nested` and `isBranch` are as `mergedPair()` takes them
 */
function setPairedLists(
  left: JSONSchema7,
  right: JSONSchema7,
  merged: object,
  nested: Parameters<typeof mergeOptionLists>[3],
  isBranch: boolean,
  resolve?: ResolveRef,
): void {
  const refs = [...new Set((isBranch ? [right, left] : [left, right]).flatMap(refsOf))];
  if (refs.length > 1) {
    Reflect.set(merged, MERGED_REFS_KEY, refs);
  }
  const disputes = [left, right].flatMap(disputesOf);
  if (disputes.length > 0) {
    Reflect.set(merged, DISPUTED_KEY, disputes);
  }
  for (const keyword of ['anyOf', 'oneOf'] as const) {
    const [first, second] = [left[keyword], right[keyword]];
    if (Array.isArray(first) && Array.isArray(second)) {
      const options = mergeOptionLists(first, [second], [], nested, !isBranch, resolve, [], keyword === 'oneOf')?.map(
        ({ option }) => option,
      );
      // Where no pair merges, the branch's list replaces the option's, as it does one level up. shortcut: an `allOf`
      // entry's leaves the pairs the merge above met, though no data meets them; upgrade if an option has to reject
      // every value for that, as the field does one level up
      if (options !== undefined || isBranch) {
        Reflect.set(merged, keyword, options ?? second);
      }
    }
  }
  forEachMet(left, right, merged, (one, other, met) => setPairedLists(one, other, met, nested, isBranch, resolve));
}

/** Calls `visit` with each subschema `own` and `branch` both declare and what `merged`, the merge of the two, made of
 * it: of a property, a pattern, a `dependencies` or `dependentSchemas` entry, the extra keys, the items and each tuple
 * position. The merge builds each subschema holding a keyword both declare anew, so `visit` can set on it in place
 */
export function forEachMet(
  own: object,
  branch: object,
  merged: object,
  visit: (own: object, branch: object, merged: object) => void,
): void {
  // A pattern, an `additionalProperties` or `unevaluatedProperties`, an `items` describing every item and an
  // `additionalItems` or `unevaluatedItems` describing those past a tuple are met as a property is, since an extra key
  // or an item is rendered from what the merge leaves under them
  const meet = (subschema: unknown, declared: unknown, mergedSubschema: unknown) => {
    // A subschema that is one side's own, where the other's describes nothing, was built from no pair to set a list on
    if (
      isSchemaObject(subschema) &&
      isSchemaObject(declared) &&
      isSchemaObject(mergedSubschema) &&
      mergedSubschema !== subschema &&
      mergedSubschema !== declared
    ) {
      visit(subschema, declared, mergedSubschema);
    }
  };
  const sides = [own, branch, merged];
  for (const keyword of ['properties', 'patternProperties', 'dependencies', 'dependentSchemas']) {
    const [holders, others, mergedHolders] = sides.map((schema): unknown => Reflect.get(schema, keyword));
    if (isSchemaObject(holders) && isSchemaObject(others) && isSchemaObject(mergedHolders)) {
      for (const key of Object.keys(others).filter((name) => Object.hasOwn(holders, name))) {
        meet(Reflect.get(holders, key), Reflect.get(others, key), Reflect.get(mergedHolders, key));
      }
    }
  }
  for (const keyword of ['additionalProperties', 'unevaluatedProperties', 'unevaluatedItems']) {
    meet(Reflect.get(own, keyword), Reflect.get(branch, keyword), Reflect.get(merged, keyword));
  }
  // The schema each has for the items past its tuple, or for every item, is under a keyword its draft names
  const [ownRest, branchRest, rest] = sides.map((schema): unknown => {
    const items: unknown = Reflect.get(schema, 'items');
    const single = Array.isArray(Reflect.get(schema, 'prefixItems')) || isSchemaObject(items);
    return single ? items : Reflect.get(schema, 'additionalItems');
  });
  meet(ownRest, branchRest, rest);
  // The tuple of each, under either keyword, as one declaring `items` meets one declaring `prefixItems`
  const [ownTuple, branchTuple, tuple] = sides.map((schema) =>
    ['prefixItems', 'items'].map((keyword): unknown => Reflect.get(schema, keyword)).find(Array.isArray),
  );
  // A position one side's tuple doesn't reach is met with what that side has for the items past it, or for every item,
  // its `unevaluatedItems` where it declares no other. A position the merge left one side's own is paired with nothing
  const past = (schema: object, declared: unknown): unknown => declared ?? Reflect.get(schema, 'unevaluatedItems');
  tuple?.forEach((position: unknown, at) =>
    meet(ownTuple?.[at] ?? past(own, ownRest), branchTuple?.[at] ?? past(branch, branchRest), position),
  );
}

/** Returns `merged` with the annotations of `branch` laid over it, its properties' too. shortcut: annotations in a
 * `$ref` definition `withRefRead()` didn't read, or in subschemas other than `properties`, such as `items`, don't win;
 * upgrade if a `then` relabels those
 */
function withAnnotationsOf(merged: JSONSchema7Definition, branch: unknown): JSONSchema7Definition {
  // A subschema taken whole stays the one the graph parsed, whose place a relative `$ref` in it resolves against
  if (typeof merged === 'boolean' || !isObject(branch) || merged === branch) {
    return merged;
  }
  const result: Record<string, unknown> = { ...merged };
  for (const key of ANNOTATION_KEYS.filter((annotation) => Object.hasOwn(branch, annotation))) {
    result[key] = Reflect.get(branch, key);
  }
  const { properties } = merged;
  const others: unknown = Reflect.get(branch, 'properties');
  if (properties !== undefined && isObject(others)) {
    result.properties = Object.fromEntries(
      Object.entries(properties).map(([key, property]) => [
        key,
        Object.hasOwn(others, key) ? withAnnotationsOf(property, Reflect.get(others, key)) : property,
      ]),
    );
  }
  return result;
}

/** Returns `left` and `right` merged as the merge of option lists merges a pair, their own `allOf` entries kept rather
 * than flattened, which would keep only the first `$ref` among them, or undefined for a pair the merge rejects. The
 * result is a new object, since a pair holding an empty option merges to the other, whose recorded sources it would
 * otherwise overwrite. `outside`, the subschemas of the schemas the lists sit in, can close a property of the pair but
 * never opens one; the merge that later meets one of `unchecked`, those of them not reached through a `$ref`, holding a
 * `$ref` sees the property as the pair left it. `nested` merges the pairs of a list both hold, by default as this does.
 * With `isBranch`, `right` is a `then`, `else` or `dependencies` option, whose annotations win, its definition's and
 * those of the options inside it too, and whose lists keep a pair equal to another. `goneWithout` is shared with the
 * other checks of the pair, see `mustHoldIn()`
 */
export function mergedPair(
  left: JSONSchema7Definition,
  right: JSONSchema7Definition,
  outside: readonly JSONSchema7[] = [],
  unchecked: readonly JSONSchema7[] = outside,
  resolve?: ResolveRef,
  nested: Parameters<typeof mergeOptionLists>[3] = mergedPair,
  isBranch = false,
  goneWithout: GoneWithout = [],
): JSONSchema7Definition | undefined {
  try {
    pairReads.clear();
    pathsLeft = READ_PATHS;
    const read = withRefRead(left, right, resolve, isBranch, outside, [], [], goneWithout);
    const objects = read.filter((entry) => typeof entry !== 'boolean');
    const merged = withoutClosedAdditionalProperties(
      mergeArrayOfSchemaDefinitions(read),
      objects,
      objects,
      outside,
      unchecked,
      resolve,
    );
    if (typeof merged === 'boolean') {
      return merged;
    }
    const pair = { ...merged };
    if (objects.length === 2) {
      setPairedLists(objects[0], objects[1], pair, nested, isBranch, resolve);
    }
    return isBranch ? withAnnotationsOf(pair, read[1]) : pair;
  } catch {
    return undefined;
  } finally {
    pairReads.clear();
  }
}

/** Returns the options the shallow merge offers for `first` and `rest`, the `anyOf` or `oneOf` lists its schemas hold
 * under one keyword: each option of the first merged with each of the next's, a list at a time and in their order, a
 * pair that can't merge left out and one equal to an option already kept dropped, as the merge combines them. Options
 * equal but for their annotations count as one: in a `oneOf` such an option two lists hold pairs only with itself, and
 * an `anyOf` keeps no option built from every option another was built from and more. Merged here, each keeps the
 * options it was built from, see `sourcesOfOption()`, and each pair keeps an `additionalProperties: true` the merge would
 * drop. A pair is left as the `unevaluatedProperties` of `closers` leave it (see `closedBy()`), since each sees only the
 * closer's own subschemas, the options of a list it holds included.
 *
 * @param first - The first list, in the order their schemas are merged
 * @param rest - The lists after it
 * @param beside - The schemas holding the lists, without the keyword holding them
 * @param [pair] - Merges an option built so far with one of the next list, given the subschemas of `beside`, or rejects
 *        the pair; the shallow merge's by default
 * @param [dropEqual=true] - Whether a pair equal to an option already kept is dropped, as the shallow merge drops it
 * @param [resolve] - Returns the definition a `$ref` among the subschemas of `beside` names, so one describing the
 *        object, or a property a followed definition declares, can close a property of a pair
 * @param [closers] - The schemas beside the lists whose `unevaluatedProperties` sees only their own subschemas: the
 *        `allOf` entries and branches beside the object's own keywords, whose own `unevaluatedProperties` sees every option
 * @param [exclusive=true] - Whether the lists are `oneOf` lists, whose data meets exactly one option of each
 * @param [keepsOpen] - The keys each of `closers` leaves in place, see `KeepsOpen`
 * @param [keptKeys] - The keys `keepsOpen` leaves in place, whose pattern a pair keeps, and whose
 *        `additionalProperties` it keeps where that alone takes one the object's own keys don't
 * @param [ownedKeys] - Those of `keptKeys` the object's own keys take
 * @returns - The options, or undefined where no pair merges, which the merge rejects
 */
export function mergeOptionLists(
  first: readonly JSONSchema7Definition[],
  rest: readonly (readonly JSONSchema7Definition[])[],
  beside: readonly JSONSchema7[],
  pair: (
    left: JSONSchema7Definition,
    right: JSONSchema7Definition,
    outside: readonly JSONSchema7[],
    unchecked: readonly JSONSchema7[],
    resolve?: ResolveRef,
  ) => JSONSchema7Definition | undefined = mergedPair,
  dropEqual = true,
  resolve?: ResolveRef,
  closers: readonly JSONSchema7[] = [],
  exclusive = true,
  keepsOpen: KeepsOpen = keepsNone,
  keptKeys: readonly string[] = [],
  ownedKeys: readonly string[] = [],
): MergedOption[] | undefined {
  const outside = inPlaceResolved(beside, resolve);
  // The annotations an option reads as: its own over those of the definition a written option naming its `$ref` reads
  // as, each of its own replacing the definition's, as retrieval reads the keywords beside a `$ref`
  const annotationsOf = (option: JSONSchema7Definition, written: readonly JSONSchema7Definition[]) => {
    const own = annotationsPart(option, true);
    const ref = isSchemaObject(option) ? option.$ref : undefined;
    const naming = ref && written.find((each) => isSchemaObject(each) && each.$ref === ref);
    const definition = naming && annotationsPart(namedDefinition(naming, resolve), true);
    return isSchemaObject(definition) ? mergeObjects(definition, own as JSONSchema7) : own;
  };
  const [closing, keeps] = closersOf(closers, keepsOpen);
  // A `$ref` the pair can't follow, one declaring a property outside any followed definition, is read as closing it
  const unchecked = beside.flatMap((schema) => withInPlaceSubschemas(schema));
  const leaves = optionLeaves(resolve);
  const start = leaves.originsOf(first);
  let { lists } = start;
  let merged: LeafedOption[] = first.map((option, at) => ({
    option,
    sources: [option],
    leaves: start.rows[at],
    written: start.written[at],
  }));
  for (const list of rest) {
    const right = leaves.originsOf(list);
    const next: LeafedOption[] = [];
    // A pair adding no leaf to the option built so far is that option again, relabelled. An option takes alone an echo
    // whose written options are its own, annotations included, else their titles where no option took it by those, as
    // a list repeating, reordering or narrowing an earlier one does. Otherwise the written options it comes down to at
    // the echo's leaves take one echo for every option built from them, the first no other takes, and an echo none
    // takes is paired with each option built from the first without an exact match it echoes, so options of one list
    // equal but for their annotations each keep their own. An option left without one is left out where each of its
    // echoes was taken alone, one by an option coming down to the same leaves, as a branch narrowing the list leaves it
    // out, else pairs with its first echo none took alone, or its first. It is offered only echoes coming down to the
    // leaves its first does
    const echoes = merged.map((left) =>
      [...list.keys()].filter((at) => right.rows[at].every((leaf) => left.leaves.includes(leaf))),
    );
    type Same = (own: JSONSchema7Definition, echo: JSONSchema7Definition) => boolean;
    // Whether `left` holds the written option the option at `at` comes down to at `slot`, as `same` compares them
    const repeatsLeaf = (left: LeafedOption, at: number, slot: number, same: Same) =>
      left.leaves.some(
        (own, k) =>
          own === right.rows[at][slot] &&
          same(namedDefinition(left.written[k], resolve), namedDefinition(right.written[at][slot], resolve)),
      );
    const repeats = (left: LeafedOption, at: number, same: Same) =>
      right.rows[at].every((_, slot) => repeatsLeaf(left, at, slot, same));
    const annotated = merged.map((left, from) => echoes[from].find((at) => repeats(left, at, sameAnnotations)));
    // Whether each option repeats, annotations included, each written option the option at `at` comes down to that it
    // holds, or undefined where it holds none
    const sharedSlots = merged.map((left) =>
      list.map((_, at) => right.rows[at].flatMap((leaf, slot) => (left.leaves.includes(leaf) ? [slot] : []))),
    );
    const repeatsShared = merged.map((left, from) =>
      list.map((_, at) => {
        const shared = sharedSlots[from][at];
        return shared.length === 0 ? undefined : shared.every((slot) => repeatsLeaf(left, at, slot, sameAnnotations));
      }),
    );
    const exact = merged.map(
      (left, from) =>
        annotated[from] ?? echoes[from].find((at) => !annotated.includes(at) && repeats(left, at, sameTitle)),
    );
    const keyOf = (left: LeafedOption, at: number) => [
      ...new Set(left.written.filter((_, k) => right.rows[at].includes(left.leaves[k]))),
    ];
    const sameKey = (one: readonly unknown[], other: readonly unknown[]) =>
      one.length === other.length && one.every((each) => other.includes(each));
    const alone = new Set(exact.filter((at) => at !== undefined));
    const claims: [JSONSchema7Definition[], number][] = [];
    const firstKeys: (JSONSchema7Definition[] | undefined)[] = list.map(() => undefined);
    for (const [from, held] of echoes.entries()) {
      for (const at of exact[from] === undefined ? held : []) {
        const key = keyOf(merged[from], at);
        firstKeys[at] ??= key;
        if (!claims.some(([claimed, claim]) => sameKey(claimed, key) || claim === at) && !alone.has(at)) {
          claims.push([key, at]);
        }
      }
    }
    // An option with an exact match takes only the echoes of a branch's list no option without one could
    for (const [from, held] of echoes.entries()) {
      for (const at of dropEqual || exact[from] === undefined ? [] : held) {
        firstKeys[at] ??= keyOf(merged[from], at);
      }
    }
    const taken = new Set([...alone, ...claims.map(([, at]) => at)]);
    const chosen = merged.map((left, from, built) => {
      const held = echoes[from];
      const own = exact[from];
      if (own !== undefined) {
        // An echo none takes and no option without an exact match echoes pairs with the first exact match echoing it,
        // only for a branch's list: where an `allOf` entry's list comes after a branch's, such an echo is an option the
        // branch left out
        const added = dropEqual
          ? []
          : held.filter((at) => !taken.has(at) && sameKey(firstKeys[at] as JSONSchema7Definition[], keyOf(left, at)));
        return [own, ...added].filter((at) => right.rows[at].join() === right.rows[own].join());
      }
      const offered = held.filter((at) => {
        const key = keyOf(left, at);
        return (
          claims.some(([claimed, claim]) => claim === at && sameKey(claimed, key)) ||
          (!taken.has(at) && sameKey(firstKeys[at] as JSONSchema7Definition[], key))
        );
      });
      const narrowed = built.some(
        (other, j) =>
          exact[j] !== undefined &&
          held.includes(exact[j]) &&
          other.leaves.every((leaf) => left.leaves.includes(leaf)) &&
          left.leaves.every((leaf) => other.leaves.includes(leaf)),
      );
      const spare = held.filter((at) => !alone.has(at));
      const kept = offered.length > 0 || (narrowed && spare.length === 0) ? offered : [...spare, ...held].slice(0, 1);
      return kept.filter((at) => right.rows[at].join() === right.rows[kept[0]].join());
    });
    const exacts: [LeafedOption, number][] = [];
    const besides: [LeafedOption, number][] = [];
    for (const [from, left] of merged.entries()) {
      const optionAnnotations = annotationsOf(left.option, left.written);
      for (const [at, option] of list.entries()) {
        const added = right.rows[at];
        const echo = echoes[from].includes(at);
        // An option both lists hold pairs only with itself in a `oneOf`, which data meeting it and another option of
        // the list holding both fails; an `anyOf` is met by fewer options, see `withoutSupersets()`
        // An option the next list's option adds to, where another option sharing the same written options with it
        // repeats them, annotations included, is left to that one, as an echo is, so options equal but for their
        // annotations each keep their own
        const sharedElsewhere =
          !echo &&
          repeatsShared[from][at] === false &&
          repeatsShared.some(
            (other, j) =>
              j !== from && other[at] === true && sharedSlots[j][at].join() === sharedSlots[from][at].join(),
          );
        const offered =
          (!echo || chosen[from].includes(at)) &&
          !sharedElsewhere &&
          !(exclusive && crosses(left.leaves, added, lists, right.lists));
        // A branch's `$ref` echo relabels by its definition's annotations, unless they are those the option reads as
        // already or the option is still the written one naming the same `$ref`, so a `$ref` both lists name keeps the
        // annotations written beside it. An `allOf` entry's keeps the option's, as one written inline does, and those
        // of a branch merged before it, and adds its definition's the option lacks
        const isWritten =
          left.written.includes(left.option) &&
          isSchemaObject(left.option) &&
          isSchemaObject(option) &&
          left.option.$ref !== undefined &&
          left.option.$ref === option.$ref;
        // An echo an earlier merge built from a `$ref` holds its definition's annotations only behind that `$ref`.
        // shortcut: an `allOf` entry's `$ref` echo of an option written as a `$ref` adds none of its definition's
        // annotations, since the empty subschemas `withoutHeldBy()` leaves keep the pair from reading as the written
        // option; upgrade if one is missed there
        const echoAnnotations =
          echo &&
          !isWritten &&
          (!dropEqual || !(isSchemaObject(left.option) && left.option.$ref !== undefined)) &&
          annotationsOf(option, right.written[at]);
        const relabel =
          echoAnnotations && !sameAnnotations(optionAnnotations, echoAnnotations) ? echoAnnotations : option;
        // An echo's constraints are the option's own already, and merging them again isn't idempotent: it sorts an
        // `enum` and multiplies a list the option holds, so only its annotations are paired. An `allOf` entry's give way
        // to those the option reads as, a `$ref`'s definition's included, as a conjunction keeps its first's (#6002)
        const echoed = offered && echo ? annotationsPart(relabel, true) : option;
        const echoPart =
          echo && dropEqual && isSchemaObject(echoed) && isSchemaObject(optionAnnotations)
            ? withoutHeldBy(echoed, optionAnnotations)
            : echoed;
        let paired = offered ? pair(left.option, echoPart, outside, unchecked, resolve) : undefined;
        try {
          paired = paired === undefined ? undefined : closedBy(paired, closing, keeps, keptKeys, ownedKeys);
        } catch {
          // A closer the pair can't be read against, as one holding a pattern that is no regular expression, rejects it
          paired = undefined;
        }
        // A pair the schemas beside the lists leave as the written option it repeats, its title included, is that option
        // as written, so a pick of it stands as a pick of a written option does; one an earlier merge built stays a copy,
        // whose recorded sources say which lists it stands for. It took nothing from the echo, so it records the option the
        // echo repeats, whose title, as one written beside a `$ref`, names it
        const unchanged =
          echo &&
          isSchemaObject(paired) &&
          deepEquals(paired, left.option) &&
          // A boolean echo has no title
          [undefined, paired.title].includes((option as JSONSchema7).title);
        if (unchanged && !(isSchemaObject(left.option) && optionSources.has(left.option))) {
          paired = left.option;
        }
        const joined = [...left.leaves, ...added];
        // One `withoutSupersets()` leaves out for this one can't stand in for it
        const standsFor = (kept: LeafedOption) =>
          exclusive ||
          kept.leaves.every((leaf) => joined.includes(leaf)) ||
          !joined.every((leaf) => kept.leaves.includes(leaf));
        if (
          paired !== undefined &&
          // Options of one list equal but for their annotations a branch relabels alike are offered once, two `$ref`
          // copies of one written option by the annotations they read as
          !(
            echo &&
            next.some(
              (kept) =>
                standsFor(kept) &&
                (deepEquals(kept.option, paired) ||
                  ([kept.option, paired].every((each) => isSchemaObject(each) && each.$ref !== undefined) &&
                    new Set([...kept.leaves, ...joined]).size === 1 &&
                    deepEquals(annotationsOf(kept.option, kept.written), annotationsOf(paired, left.written)))),
            )
          )
        ) {
          const entry = {
            option: paired,
            // An echo no one source repeats, as one spanning sources an earlier merge built apart, stands for itself
            sources: [...left.sources, unchanged ? (echoedBy(left.sources, option) ?? option) : option],
            leaves: joined,
            written: [...left.written, ...right.written[at]],
          };
          next.push(entry);
          if (echo && exact[from] !== undefined) {
            (at === exact[from] ? exacts : besides).push([entry, at]);
          }
        }
      }
    }
    // An echo an exact match takes beside its own is an option of the list's own, offered where that list places it
    for (const [entry, at] of besides) {
      next.splice(next.indexOf(entry), 1);
      const before = exacts.find(([, own]) => own > at)?.[0];
      next.splice(before ? next.indexOf(before) : next.length, 0, entry);
    }
    if (next.length === 0) {
      return undefined;
    }
    // Supersets go first: a pair of two `$ref`s keeps only the first, so an equal pair dropped first could be the one
    // left after them
    const kept = exclusive ? next : withoutSupersets(next);
    merged = dropEqual
      ? kept.filter(
          ({ option }, at) => !kept.slice(0, at).some((other) => compareSchemaDefinitions(other.option, option) === 0),
        )
      : kept;
    lists = [...lists, ...right.lists];
  }
  return merged.map(({ option, sources }) => {
    // An option handed back as written is one no merge built
    if (isSchemaObject(option)) {
      if (sources.includes(option)) {
        handedBack.add(option);
      } else {
        optionSources.set(option, sources);
        // Only a branch's list is merged over the field's without dropping equal pairs, see `mergeBranchOver()`
        if (!dropEqual) {
          branchBuilt.add(option);
        }
      }
    }
    return { option, sources };
  });
}

/** Returns `schema` without each annotation, see `ANNOTATION_KEYS`, that `other` holds too and a conjunction keeps the
 * first's of, followed into the subschemas both hold but for those `keepsWhole` picks. `named` is a map of subschemas by
 * name, as `properties`, whose keys are names
 */
function withoutHeldBy(
  schema: object,
  other: object,
  named = false,
  keepsWhole: (schema: JSONSchema7) => boolean = () => false,
): JSONSchema7 {
  return Object.fromEntries(
    Object.entries(schema).flatMap(([key, value]: [string, unknown]) => {
      const held: unknown = Reflect.get(other, key);
      if (!named && ANNOTATION_KEYS.includes(key)) {
        // A conjunction ORs `readOnly` and `writeOnly` and joins `examples`, so the option keeps those of both
        return held === undefined || ['examples', 'readOnly', 'writeOnly'].includes(key) ? [[key, value]] : [];
      }
      const inner = !named && ['properties', 'patternProperties'].includes(key);
      const kept =
        isSchemaObject(value) && isSchemaObject(held) && !keepsWhole(value)
          ? withoutHeldBy(value, held, inner, keepsWhole)
          : value;
      // One holding nothing to leave out stays the one the graph parsed, as in `withAnnotationsOf()`
      return [[key, deepEquals(kept, value) ? value : kept]];
    }),
  );
}

/**
 * Returns the option among `sources` that `echo` repeats but for its annotations, one a merge built read through the
 * options it was built from first, so a written option repeated names it, or undefined where none is, as for an echo
 * built alike
 */
function echoedBy(sources: readonly unknown[], echo: JSONSchema7Definition): JSONSchema7Definition | undefined {
  for (const source of sources) {
    // A boolean source is no key the map holds, so it reads as built from nothing
    const built = optionSources.get(source as object);
    const echoed = built && echoedBy(built, echo);
    if (echoed !== undefined) {
      return echoed;
    }
    if (equalButForAnnotations(source, echo)) {
      return source as JSONSchema7Definition;
    }
  }
  return undefined;
}

/** An option the merge of option lists builds, with the written options it comes down to, see `optionLeaves()` */
interface LeafedOption extends MergedOption {
  readonly leaves: readonly number[];
  readonly written: readonly JSONSchema7Definition[];
}

/** The written options an option comes down to, nested as the merges that built it took them */
type LeafTree = JSONSchema7Definition | readonly LeafTree[];

/** Returns, for the options of lists a merge of option lists meets, the written options each comes down to: an option
 * an earlier merge built is followed through the options it was built from, see `sourcesOfOption()`. Each is named by
 * a number equal options share, their annotations left out, since a branch relabelling an option keeps its
 * constraints. A list's origins are the lists its options were built from, each as the set of its options' numbers;
 * a list whose options a merge built from different numbers of options is read as written
 */
function optionLeaves(resolve?: ResolveRef) {
  const seen: JSONSchema7Definition[] = [];
  const named = new Map<JSONSchema7Definition, number>();
  const nameOf = (leaf: JSONSchema7Definition): number => {
    let name = named.get(leaf);
    if (name === undefined) {
      const bare = annotationsPart(namedDefinition(leaf, resolve));
      name = seen.findIndex((other) => compareSchemaDefinitions(other, bare) === 0);
      if (name < 0) {
        name = seen.push(bare) - 1;
      }
      named.set(leaf, name);
    }
    return name;
  };
  const treeOf = (option: JSONSchema7Definition): LeafTree => {
    const sources = isSchemaObject(option) ? optionSources.get(option) : undefined;
    return sources ? sources.map((source) => treeOf(source as JSONSchema7Definition)) : option;
  };
  // An option a merge handed back as written stands for itself in each list the others at its place were built from
  const rowsOf = (trees: readonly LeafTree[]): JSONSchema7Definition[][] | undefined => {
    if (!trees.some((tree) => Array.isArray(tree))) {
      return trees.map((tree) => [tree as JSONSchema7Definition]);
    }
    const width = Math.max(...trees.map((tree) => (Array.isArray(tree) ? tree.length : 0)));
    if (trees.some((tree) => Array.isArray(tree) && tree.length !== width)) {
      return undefined;
    }
    const columns = Array.from({ length: width }, (_, at) =>
      rowsOf(trees.map((tree) => (Array.isArray(tree) ? (tree as readonly LeafTree[])[at] : tree))),
    );
    return columns.every((column) => column !== undefined)
      ? trees.map((_, row) => columns.flatMap((column) => column[row]))
      : undefined;
  };
  const originsOf = (list: readonly JSONSchema7Definition[]) => {
    const written = rowsOf(list.map(treeOf)) ?? list.map((o) => [o]);
    const rows = written.map((row) => row.map(nameOf));
    return {
      rows,
      written,
      lists: (rows[0] ?? []).map((_, position) => new Set(rows.map((row) => row[position]))),
    };
  };
  return { originsOf };
}

/** Returns whether, in a `oneOf`, the option built from `left` and the one built from `right` can't pair: one of each,
 * not equal, where the other's origin list holds an option equal to it, so the data meets two options of that list
 */
function crosses(
  left: readonly number[],
  right: readonly number[],
  leftLists: readonly ReadonlySet<number>[],
  rightLists: readonly ReadonlySet<number>[],
): boolean {
  return left.some((one, p) =>
    right.some((other, q) => one !== other && (rightLists[q].has(one) || leftLists[p].has(other))),
  );
}

/** Returns `options` without those an `anyOf` is met by fewer of: one built from every written option another was
 * built from and more, whose data is data of that other's too
 */
function withoutSupersets(options: LeafedOption[]): LeafedOption[] {
  const sets = options.map(({ leaves }) => new Set(leaves));
  return options.filter(
    (_, at) => !sets.some((other) => other.size < sets[at].size && [...other].every((leaf) => sets[at].has(leaf))),
  );
}

/** Returns `schema` without the annotations a branch's option relabels an option by, see `ANNOTATION_KEYS`, its
 * properties' included, or with only those where `annotations` is true. Anything else than a schema object is returned
 * as it stands
 */
function annotationsPart(schema: JSONSchema7Definition, annotations = false): JSONSchema7Definition {
  if (!isSchemaObject(schema)) {
    return schema;
  }
  const part: Record<string, unknown> = Object.fromEntries(
    Object.entries(schema).filter(([key]) => ANNOTATION_KEYS.includes(key) === annotations),
  );
  // An echo's part keeps each subschema of a value it describes, so its pair reads the value as both declaring it, see
  // `withoutClosedAdditionalProperties()`
  for (const keyword of annotations ? ['properties', 'patternProperties'] : ['properties']) {
    const held: unknown = Reflect.get(schema, keyword);
    if (isSchemaObject(held)) {
      // A `null` subschema is no schema, which the merge reads as absent
      part[keyword] = Object.fromEntries(
        Object.entries(held)
          .filter(([, subschema]) => subschema !== null)
          // A `true` subschema annotates nothing, so it leaves the value it describes as read elsewhere
          .map(([key, subschema]) => [
            key,
            annotationsPart(annotations && subschema === true ? {} : subschema, annotations),
          ]),
      );
    }
  }
  for (const keyword of annotations ? ['additionalProperties', 'items'] : []) {
    const held: unknown = Reflect.get(schema, keyword);
    if (isSchemaObject(held)) {
      part[keyword] = annotationsPart(held, true);
    }
  }
  return part;
}
