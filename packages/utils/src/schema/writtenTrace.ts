import { REF_KEY, RJSF_REF_KEY } from '../constants.ts';
import getUiOptions from '../getUiOptions.ts';
import getXxxOfOptions from '../getXxxOfOptions.ts';
import type { XxxOfOptions } from '../getXxxOfOptions.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import mergeObjects from '../mergeObjects.ts';
import type { StrictRJSFSchema } from '../types.ts';
import { isHandedOut, isHandedOutList } from './graph/handedOut.ts';
import { refDefinition } from './graph/mergePlan.ts';
import type { Seed } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import type { NodeId, SchemaGraph } from './graph/parseSchemaGraph.ts';
import { copiedFieldOf, readProvenance } from './graph/provenance.ts';
import { writtenRef } from './graph/staticRefs.ts';
import {
  equalButForAnnotations,
  isHandedBack,
  namedDefinition,
  sameAnnotations,
  sameTitle,
  sourcesOf,
} from './shallowAllOfMerge.ts';

/** Returns the schema the root declares for `entry`, an option `retrieveSchema()` handed out, which a merge of lists
 * may have rebuilt, see `sourcesOfOption()`
 */
export function declaredOption<S extends StrictRJSFSchema>(entry: unknown, rootSchema: S): unknown {
  if (!isSchemaObject<S>(entry)) {
    return entry;
  }
  const { graph, node } = nodeOfSchema<S>(entry, rootSchema);
  const declared = graph.node(node);
  /* v8 ignore next -- an object the root holds, or adopts beside it, is an object node, as is a field handed out */
  return declared.kind === 'schema' ? declared.raw : entry;
}

/** Returns the options `entry`, an option `retrieveSchema()` handed out, was built from, one from each list a merge of
 * lists rebuilt it from, in the order they were merged, or else `entry` itself
 */
export function builtFrom<S extends StrictRJSFSchema>(entry: unknown, rootSchema: S): readonly unknown[] {
  return sourcesOf(declaredOption<S>(entry, rootSchema));
}

/** Returns the index in `options` of the option each option `retrieveSchema()` handed out stands for, given the
 * options each was `built` from: the option, or the one of `options` a merge of lists built it from, read at the same
 * position of each entry's sources, the position of the list `options` is. The position is what tells the field's own
 * list apart, since an option object can sit in more than one of the lists merged. A `false` entry, as a pair merged
 * to `false` is, records nothing it was built from, so it stands for none of them, -1, rather than leaving the whole
 * list untraced. Undefined where no position traces every other entry to an option
 */
export function writtenIndices<S extends StrictRJSFSchema>(
  built: readonly (readonly unknown[])[],
  options: readonly unknown[],
  rootSchema: S,
): number[] | undefined {
  const resolve = (schema: object) => definitionOf<S>(schema as S, rootSchema);
  const positions = Math.max(1, ...built.map((sources) => sources.length));
  // An option a merge of lists handed back as another list writes it stands for the option of this list it equals but
  // for its annotations: one with its annotations, else one with its title, else the first no other stands for, else
  // the first, as the merge pairs them. One a `customMergeAllOf` hands back is read by its position instead, unless it
  // is a constant the view resolved from a `$ref` the field's own list writes
  const like = (same: (option: unknown, source: unknown) => boolean) => (option: unknown, source: unknown) =>
    same(namedDefinition(option, resolve), namedDefinition(source, resolve)) &&
    equalButForAnnotations(option, source, resolve);
  const relabels = (option: unknown, source: unknown) => equalButForAnnotations(option, source, resolve);
  // A select of constants hands out each `$ref` option as a copy of the definition it names, marked with that `$ref`,
  // so a copy of one the field's own list writes stands for it, as the option handed back does
  const refs = new Set(options.flatMap((option) => writtenRef(option) || []));
  const resolvesOwnRef = (source: unknown) =>
    isSchemaObject<S>(source) && refs.has(Reflect.get(source, RJSF_REF_KEY) as string);
  const passes: [(option: unknown, source: unknown) => boolean, boolean][] = [
    [like(sameAnnotations), true],
    [like(sameTitle), true],
    [relabels, true],
    [relabels, false],
  ];
  // Where no position traces every option so, one merged again with another list, as a second `allOf` entry's, is
  // read the same way by its source at the position, which the later merge may have copied
  for (const spanned of [false, true]) {
    for (let at = 0; at < positions; at += 1) {
      const indices = built.map((sources) =>
        options.findIndex((option) => sourcesOf(option).every((source, i) => sources[at + i] === source)),
      );
      for (const [equal, unclaimed] of passes) {
        for (const [entry, sources] of built.entries()) {
          const single = sources.length === 1;
          const source = single ? sources[0] : sources[at];
          if (indices[entry] < 0 && (single ? isHandedBack(source) || resolvesOwnRef(source) : spanned)) {
            indices[entry] = options.findIndex(
              (option, index) => (!unclaimed || !indices.includes(index)) && equal(option, source),
            );
          }
        }
      }
      if (indices.every((index, entry) => index >= 0 || built[entry][0] === false)) {
        return indices;
      }
    }
  }
  return undefined;
}

/** Returns the list `keyword` holds where the node `id` declares a field, following a `$ref` that holds no list of its
 * own, or undefined where none of them holds one, as a field whose lists sit only in `allOf` entries
 *
 * @param graph - The graph holding the field
 * @param id - The node of the field's declaration
 * @param keyword - The `anyOf` or `oneOf` keyword
 * @returns - The list as written, or undefined
 * @testSeam Exported for utils' own tests
 */
export function writtenListOf<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  id: NodeId,
  keyword: string,
): readonly unknown[] | undefined {
  const seen = new Set<NodeId>();
  for (let at: NodeId | undefined = id; at !== undefined && !seen.has(at);) {
    seen.add(at);
    const declared = graph.node(at);
    if (declared.kind !== 'schema') {
      return undefined;
    }
    // An option a merge of lists built stands for the first option it was built from, as the one its entry describes
    const [source] = sourcesOf(declared.raw);
    if (source !== declared.raw && isSchemaObject<S>(source)) {
      const { graph: holder, node } = graph.adopt(source);
      return writtenListOf<S>(holder, node, keyword);
    }
    const list: unknown = Reflect.get(declared.raw, keyword);
    if (Array.isArray(list)) {
      return list as readonly unknown[];
    }
    at = declared.ref;
  }
  return undefined;
}

/** Returns the list `keyword` holds where the field the seeds `seeds` of `graph` declare is declared, see
 * `writtenListOf()`, read from the first declaring one. Every seed is read, since a field declared in two places is
 * seeded by each. A seed outside a parent's `then`, `else` or `dependencies` is read first, as the field's own, which
 * the branch's list is merged over; else the last seed inside one is, as `mergeSeeds()` merges the others over it
 *
 * @param graph - The graph holding the field
 * @param seeds - The field's seeds
 * @param keyword - The `anyOf` or `oneOf` keyword
 * @returns - The list as written, or undefined
 */
export function seedsWrittenList<S extends StrictRJSFSchema>(
  graph: SchemaGraph<S>,
  seeds: readonly Seed[],
  keyword: string,
): readonly unknown[] | undefined {
  return [...ownSeeds(seeds), ...[...seeds].reverse()]
    .map(({ node }) => writtenListOf<S>(graph, node, keyword))
    .find((list) => list !== undefined);
}

/** Returns the seeds of `seeds` outside a parent's `then`, `else` or `dependencies`, the field's own declarations */
function ownSeeds(seeds: readonly Seed[]): Seed[] {
  return seeds.filter(({ scope }) => !scope?.some((step) => step.startsWith('b')));
}

/** Returns the list `keyword` holds where `view`, a field's schema `retrieveSchema()` handed out, is declared as its own
 * rather than by a parent's branch, or the option shown beside its object, or undefined where no such declaration holds
 * one
 *
 * @param view - The field's schema as `retrieveSchema()` handed it out, traced to its list as written already
 * @param rootSchema - The root schema
 * @param keyword - The `anyOf` or `oneOf` keyword
 * @returns - The list as written, or undefined
 */
export function ownWrittenList<S extends StrictRJSFSchema>(
  view: S,
  rootSchema: S,
  keyword: string,
): readonly unknown[] | undefined {
  const stamped = readProvenance<S>(view, parseSchemaGraph<S>(rootSchema));
  /* v8 ignore next -- a view traced to its list as written was traced through its provenance */
  if (!stamped) {
    return undefined;
  }
  return ownSeeds(stamped.seeds)
    .map(({ node }) => writtenListOf<S>(stamped.graph, node, keyword))
    .find((list) => list !== undefined);
}

/** The entry lists `renderedOptionsUiSchema()` returned reordered, which it hands back as they stand, and copies
 * `mergeOptionDefinitions()` merged from them
 */
export const orderedEntries = new WeakSet<object>();

/** For an entry list `resolveUiSchema()` ordered by merging the entries of several lists, the entry of each written
 * option alone, since the merged one can take its title from an option of another list
 */
export const entriesByOption = new WeakMap<object, ReadonlyMap<unknown, unknown>>();

/** For a copy of a field's entry list `withOptionListEntries()` made, the declaration of the field the `anyOf`/`oneOf`
 * option shown beside its object makes and that option's entries for the list it writes
 */
export const optionListEntries = new WeakMap<
  object,
  { readonly declaration: unknown; readonly entries: readonly unknown[] }
>();

/** Returns the entries of the lists `sources` keys them by, each list as written, in the order of `options`, each of
 * which takes the entry of every list it was built from an option of, the first list's winning, with the entry of each
 * written option alone; or undefined where an option can't be traced to every list
 *
 * @param options - The options the field offers
 * @param sources - The entries of each list, by the list as written
 * @param rootSchema - The root schema
 * @returns - The entries and each written option's own entry, or undefined
 */
export function pairedEntries<S extends StrictRJSFSchema>(
  options: readonly unknown[],
  sources: ReadonlyMap<readonly unknown[] | undefined, readonly unknown[]>,
  rootSchema: S,
): { entries: unknown[]; byOption: ReadonlyMap<unknown, unknown> } | undefined {
  const ordered = [...sources].map(
    ([written, entries]) =>
      written && writtenOptionIndices<S>(options, written, rootSchema)?.map((index) => entries[index]),
  );
  if (!ordered.every((entries) => entries !== undefined)) {
    return undefined;
  }
  return {
    entries: options.map((_, i) => {
      const held = ordered.map((entries) => entries[i]).filter(isObject);
      return held.length > 0 ? held.reduceRight((merged, entry) => mergeObjects(merged, entry)) : undefined;
    }),
    byOption: new Map(
      [...sources].flatMap(([written = [], entries]) => written.map((option, i) => [option, entries[i]] as const)),
    ),
  };
}

/** The options a field `retrieveSchema()` handed out offers, what each was built from, see `builtFrom()`, and the
 * field's list as written with the index in it of the option each stands for, where they trace to it
 */
interface WrittenTrace {
  readonly listed: XxxOfOptions;
  readonly built: readonly (readonly unknown[])[];
  readonly written: readonly unknown[] | undefined;
  readonly indices: readonly number[] | undefined;
}

/** Each handed-out view's trace by root schema, as `resolveUiSchema()` and `renderedOptionsUiSchema()` both trace it */
const traces = new WeakMap<object, WeakMap<object, WrittenTrace>>();

/** Returns the options `view`, a field's schema `retrieveSchema()` handed out or a copy of one, offers traced to its
 * list as written, see `WrittenTrace`, or undefined where it offers none
 */
export function writtenTrace<S extends StrictRJSFSchema>(view: S, rootSchema: S): WrittenTrace | undefined {
  const listed = getXxxOfOptions<S>(view);
  if (!listed) {
    return undefined;
  }
  // Only a view `retrieveSchema()` handed out is kept, since a schema as the caller wrote it may be edited in place
  const handedOut = isHandedOut(view);
  const cached = handedOut ? traces.get(rootSchema) : undefined;
  const hit = cached?.get(view);
  if (hit) {
    return hit;
  }
  const built = listed.options.map((option) => builtFrom<S>(option, rootSchema));
  // A copy of a view keeping its list, as an option taking its parent's `type` is, is traced as the field it copies,
  // as is the copy's own view, whose node holds that list as handed out; a list a caller put in its place is its own
  const stamped =
    handedOut || isHandedOutList(listed.options) ? readProvenance<S>(view, parseSchemaGraph<S>(rootSchema)) : undefined;
  let list = stamped && seedsWrittenList<S>(stamped.graph, stamped.seeds, listed.key);
  let copied = stamped && copiedFieldOf<S>(stamped);
  for (; copied && isHandedOutList(list); copied = copiedFieldOf<S>(copied)) {
    list = seedsWrittenList<S>(copied.graph, copied.seeds, listed.key);
  }
  const written = list;
  const traced = written && writtenIndices<S>(built, written, rootSchema);
  const indices = traced && entryIndices<S>(built, written, traced, rootSchema);
  const trace = { listed, built, written, indices };
  if (handedOut) {
    traces.set(rootSchema, (cached ?? new WeakMap()).set(view, trace));
  }
  return trace;
}

/** Returns `traced`, the index in `written` each option `built` from its sources stands for, with -1 for each option
 * reading no uiSchema entry: of the options relabelling one option of the field's, the one as written keeps its
 * entry, else those a later list repeats under its title, else the first; any other is another option of that list
 */
function entryIndices<S extends StrictRJSFSchema>(
  built: readonly (readonly unknown[])[],
  written: readonly unknown[],
  traced: readonly number[],
  rootSchema: S,
): number[] {
  const resolve = (schema: object) => definitionOf<S>(schema as S, rootSchema);
  // Each option is compared once, and not with itself, as a `null` option can't be
  const relabelled = traced.map((index, at) =>
    built[at].every((source) => source === written[index] || equalButForAnnotations(source, written[index], resolve)),
  );
  return traced.map((index, at) => {
    const alike = built.filter((_, other) => traced[other] === index && relabelled[other]);
    if (!relabelled[at] || alike.length === 1) {
      return index;
    }
    const option = written[index];
    const titled = { title: optionName<S>(option, rootSchema) };
    const keeps =
      [
        (sources: readonly unknown[]) => sources.length === 1,
        (sources: readonly unknown[]) =>
          sources.some((source) => source !== option && sameTitle(namedDefinition(source, resolve), titled)),
      ].find((keep) => alike.some(keep)) ?? ((sources: readonly unknown[]) => sources === alike[0]);
    return keeps(built[at]) ? index : -1;
  });
}

/** Returns the index in `written`, a field's list as written, of the uiSchema entry each of `options` reads, as
 * `renderedOptionsUiSchema()` reads them, -1 for one reading none, or undefined where an option can't be traced to one
 * of them
 *
 * @param options - The options the field renders, or a list a plan merged them into
 * @param written - The field's list as written
 * @param rootSchema - The root schema
 * @returns - The index of each option's entry in `written`, or undefined
 */
export function writtenOptionIndices<S extends StrictRJSFSchema>(
  options: readonly unknown[],
  written: readonly unknown[],
  rootSchema: S,
): number[] | undefined {
  const built = options.map((option) => builtFrom<S>(option, rootSchema));
  const traced = writtenIndices<S>(built, written, rootSchema);
  return traced && entryIndices<S>(built, written, traced, rootSchema);
}

/** Returns the name the option `source` is labelled with: its `title`, or that of the definition its `$ref` names, or
 * the `title` its uiSchema entry `entry` gives it, `ui:title` or `ui:options.title`, as `MultiSchemaField` reads it
 */
export function optionName<S extends StrictRJSFSchema>(
  source: unknown,
  rootSchema: S,
  entry?: unknown,
): string | undefined {
  const uiTitle: unknown = isObject(entry) ? getUiOptions(entry).title : undefined;
  const title: unknown = isSchemaObject<S>(source)
    ? (Reflect.get(source, 'title') ?? definitionTitle<S>(source, rootSchema))
    : undefined;
  const name = typeof uiTitle === 'string' ? uiTitle : title;
  return typeof name === 'string' && name !== '' ? name : undefined;
}

/** Returns the `title` of the definition the `$ref` of `source` names, followed in the resource `source` sits in, or
 * undefined for a reference that resolves to nothing
 */
function definitionTitle<S extends StrictRJSFSchema>(source: S, rootSchema: S): unknown {
  const definition = typeof source[REF_KEY] === 'string' ? definitionOf<S>(source, rootSchema) : undefined;
  return definition && Reflect.get(definition, 'title');
}

/** Returns the definition the `$ref` of `source` names, followed in the resource `source` sits in, or undefined for a
 * reference that resolves to nothing
 */
export function definitionOf<S extends StrictRJSFSchema>(source: S, rootSchema: S): S | undefined {
  const { graph, node } = nodeOfSchema<S>(source, rootSchema);
  try {
    return refDefinition<S>(graph, node);
  } catch {
    return undefined;
  }
}
