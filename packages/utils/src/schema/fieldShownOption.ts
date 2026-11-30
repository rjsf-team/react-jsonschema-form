import { REF_KEY, RJSF_REF_KEY } from '../constants.ts';
import { TranslatableString } from '../enums.ts';
import { fieldPathFromList } from '../fieldPath.ts';
import getDiscriminatorFieldFromSchema from '../getDiscriminatorFieldFromSchema.ts';
import getUiOptions from '../getUiOptions.ts';
import getXxxOfOptions from '../getXxxOfOptions.ts';
import type { XxxOfOptions } from '../getXxxOfOptions.ts';
import isConstantOptionList from '../isConstantOptionList.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import { definitionRef, mergeOptionDefinitions } from '../resolveUiSchema.ts';
import type {
  FieldPathList,
  FormContextType,
  FormFieldState,
  RJSFSchema,
  SchemaContext,
  Registry,
  StrictRJSFSchema,
  UiSchema,
} from '../types.ts';
import getClosestMatchingOption from './getClosestMatchingOption.ts';
import { isHandedOut } from './graph/handedOut.ts';
import { emptySchema, refDefinition } from './graph/mergePlan.ts';
import type { Seed } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import parseSchemaGraph from './graph/parseSchemaGraph.ts';
import type { NodeId, SchemaGraph } from './graph/parseSchemaGraph.ts';
import { readProvenance } from './graph/provenance.ts';
import retrieveSchema, { getValidationTarget, OPTION_KEYWORDS } from './retrieveSchema.ts';
import {
  equalButForAnnotations,
  isHandedBack,
  keepsDefaultsOf,
  namedDefinition,
  sameAnnotations,
  sameTitle,
  sourcesOfOption,
} from './shallowAllOfMerge.ts';

/** Whether a field offering `options` renders them as one select rather than as an option field, as an `enum` beside
 * them or a list of constants does. A select stores no option it shows, so there is none to ask about.
 *
 * @param schema - The schema offering the options
 * @param options - Its `anyOf` or `oneOf` list
 * @returns - True when the field renders as a select
 */
export function rendersOptionsAsSelect<S extends StrictRJSFSchema = RJSFSchema>(schema: S, options: unknown): boolean {
  return Array.isArray(schema.enum) || isConstantOptionList<S>(options);
}

/** Returns the options a schema is read as built from: those a plan's merge of lists rebuilt it from, see
 * `sourcesOfOption()`, each read the same way, as a `then` list merged over one an `allOf` rebuilt builds from rebuilt
 * options, or else the schema itself
 */
function sourcesOf(schema: unknown): readonly unknown[] {
  const sources = isObject(schema) ? sourcesOfOption(schema) : undefined;
  return sources ? sources.flatMap(sourcesOf) : [schema];
}

/** Returns the options `entry`, an option `retrieveSchema()` handed out, was built from, one from each list a merge of
 * lists rebuilt it from, in the order they were merged, or else `entry` itself
 */
function builtFrom<S extends StrictRJSFSchema>(entry: unknown, rootSchema: S): readonly unknown[] {
  if (!isSchemaObject<S>(entry)) {
    return sourcesOf(entry);
  }
  const { graph, node } = nodeOfSchema<S>(entry, rootSchema);
  const declared = graph.node(node);
  /* v8 ignore next -- an object the root holds, or adopts beside it, is an object node, as is a field handed out */
  return declared.kind === 'schema' ? sourcesOf(declared.raw) : [];
}

/** Returns the place in `rootSchema` of `option`, an option `retrieveSchema()` handed out: the pointer
 * `getValidationTarget()` names it by, or, for an option a merge of lists built, the places of the options it was built
 * from joined by `+`, each empty where that option has none
 *
 * @param option - The option, as `retrieveSchema()` handed it out
 * @param rootSchema - The root schema
 * @returns - The option's place, empty where neither it nor any option it was built from has one
 */
export function optionPlace<S extends StrictRJSFSchema = RJSFSchema>(option: S, rootSchema: S): string {
  const placeOf = (schema: unknown) =>
    isSchemaObject<S>(schema) ? getValidationTarget<S>(schema, rootSchema).$ref : undefined;
  const own = placeOf(option);
  if (own !== undefined) {
    return own;
  }
  const places = builtFrom<S>(option, rootSchema).map((source) => placeOf(source) ?? '');
  return places.some((place) => place !== '') ? places.join('+') : '';
}

/** Returns the index in `options` of the option each option `retrieveSchema()` handed out stands for, given the
 * options each was `built` from: the option, or the one of `options` a merge of lists built it from, read at the same
 * position of each entry's sources, the position of the list `options` is. The position is what tells the field's own
 * list apart, since an option object can sit in more than one of the lists merged. A `false` entry, as a pair merged
 * to `false` is, records nothing it was built from, so it stands for none of them, -1, rather than leaving the whole
 * list untraced. Undefined where no position traces every other entry to an option
 */
function writtenIndices<S extends StrictRJSFSchema>(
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
  const refs = new Set(
    options.flatMap((option) => (isSchemaObject<S>(option) && option[REF_KEY] ? [option[REF_KEY]] : [])),
  );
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
  const own = seeds.filter(({ scope }) => !scope?.some((step) => step.startsWith('b')));
  return [...own, ...[...seeds].reverse()]
    .map(({ node }) => writtenListOf<S>(graph, node, keyword))
    .find((list) => list !== undefined);
}

/** The options a field `retrieveSchema()` handed out offers, what each was built from, see `builtFrom()`, and the
 * field's list as written with the index in it of the option each stands for, where they trace to it
 */
interface WrittenTrace {
  readonly listed: XxxOfOptions;
  readonly built: readonly (readonly unknown[])[];
  readonly written: readonly unknown[] | undefined;
  readonly indices: number[] | undefined;
}

/** Returns the options `view`, a field's schema `retrieveSchema()` handed out, offers traced to its list as written,
 * see `WrittenTrace`, or undefined where it offers none
 */
function writtenTrace<S extends StrictRJSFSchema>(view: S, rootSchema: S): WrittenTrace | undefined {
  const listed = getXxxOfOptions<S>(view);
  if (!listed) {
    return undefined;
  }
  const built = listed.options.map((option) => builtFrom<S>(option, rootSchema));
  const stamped = isHandedOut(view) ? readProvenance<S>(view, parseSchemaGraph<S>(rootSchema)) : undefined;
  const written = stamped && seedsWrittenList<S>(stamped.graph, stamped.seeds, listed.key);
  const traced = written && writtenIndices<S>(built, written, rootSchema);
  const indices = traced && entryIndices<S>(built, written, traced, rootSchema);
  return { listed, built, written, indices };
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

/** The entry lists `renderedOptionsUiSchema()` returned reordered, which it hands back as they stand */
const orderedEntries = new WeakSet<object>();

/** Returns the `anyOf`/`oneOf` entries of `uiSchema` in the order of the options `view`, a field's schema
 * `retrieveSchema()` handed out, offers, for an option's entry to be looked up by its position among them, as with
 * `selectOptionUiSchema()`. An entry describes the option of the field's list as written at its index, and an option
 * a merge of lists rebuilt, as an `allOf` or a `then` holding a list beside the field's own rebuilds them, stands for
 * the option of the field's own list it was built from, so each option the field renders reads that option's entry.
 * Of the options relabelling one option of the field's, the one rendered as written reads it, else those a later list
 * repeats under its title do, else the first, and any other reads none.
 * The entries are returned as they stand where the order is the same, where the field declares no list of its own, as
 * one whose lists sit only in `allOf` entries, or where an option can't be traced to that list, as under a
 * `customMergeAllOf`, which keeps no record of what it built or handed back; each option then reads the entry at its
 * own position. A constant the view resolved from a `$ref` the field's own list writes, as a select of constants hands
 * them out, stands for that option wherever it sits, under a `customMergeAllOf` too. Entries it returned reordered are
 * returned as they stand, so a field handed them, as one named over a select of constants is, can pass them on
 *
 * @param uiSchema - The field's uiSchema
 * @param view - The field's schema as `retrieveSchema()` handed it out
 * @param rootSchema - The root schema
 * @returns - The entries in the order of the options the field renders, or undefined where `uiSchema` lists none
 */
export function renderedOptionsUiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(uiSchema: UiSchema<T, S, F> | undefined, view: S, rootSchema: S): UiSchema<T, S, F>[] | undefined {
  const keyword = getXxxOfOptions<S>(view)?.key;
  const entries: UiSchema<T, S, F>[] | undefined = keyword && uiSchema?.[keyword];
  if (!Array.isArray(entries)) {
    return undefined;
  }
  const indices = orderedEntries.has(entries) ? undefined : writtenTrace<S>(view, rootSchema)?.indices;
  if (!indices || indices.every((index, position) => index === position)) {
    return entries;
  }
  const ordered = indices.map((index) => entries[index]);
  orderedEntries.add(ordered);
  return ordered;
}

/** Returns the name the option `source` is labelled with: its `title`, or that of the definition its `$ref` names, or
 * the `title` its uiSchema entry `entry` gives it, `ui:title` or `ui:options.title`, as `MultiSchemaField` reads it
 */
function optionName<S extends StrictRJSFSchema>(source: unknown, rootSchema: S, entry?: unknown): string | undefined {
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
function definitionOf<S extends StrictRJSFSchema>(source: S, rootSchema: S): S | undefined {
  const { graph, node } = nodeOfSchema<S>(source, rootSchema);
  try {
    return refDefinition<S>(graph, node);
  } catch {
    return undefined;
  }
}

/** Returns, for each option `view`, a field's schema `retrieveSchema()` handed out, offers, the title of an option a
 * merge of lists built: the names of the options it was built from, each named once, in the order they were merged,
 * joined pairwise by `translateString`'s `TranslatableString.MergedOptionTitle`, where at least two differ. The option
 * of the field's own list it was built from is named by its uiSchema entry's title first, see
 * `renderedOptionsUiSchema()`, and each other option by its `title`; one a later option equals but for its annotations
 * only relabels, so the later's name alone stands for both, even as the only one, unless the uiSchema names the
 * earlier; an option a branch declares is later than an `allOf` entry's, and one of the same name only repeats
 * the earlier. A later option repeating more than one option of a list renames none of them, nor does one leaving out
 * a `default` the earlier gives, unless it outranks it, as a branch's does an `allOf` entry's. Where one of them is
 * named, an untitled one is named by its place in its list, as `TranslatableString.OptionPrefix` gives it. An option
 * built from one, or from options naming no two names, has none, and is labelled as any other option is, as is one
 * whose entry names it where the entries describe the options at their positions, as for a field whose lists sit only
 * in `allOf` entries
 *
 * @param uiSchema - The field's uiSchema
 * @param view - The field's schema as `retrieveSchema()` handed it out
 * @param rootSchema - The root schema
 * @param translateString - The registry's string translator
 * @param [uiSchemaDefinitions] - The registry's `ui:definitions`, whose entry for an option of the field's own list
 *   written as a `$ref` titles it where its `uiSchema` entry gives no title, as `mergeOptionDefinitions()` merges it
 * @returns - The title of each option, or undefined where `view` offers none
 */
export function renderedOptionTitles<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  uiSchema: UiSchema<T, S, F> | undefined,
  view: S,
  rootSchema: S,
  translateString: Registry<T, S, F>['translateString'],
  uiSchemaDefinitions?: Registry<T, S, F>['uiSchemaDefinitions'],
): (string | undefined)[] | undefined {
  const trace = writtenTrace<S>(view, rootSchema);
  if (!trace) {
    return undefined;
  }
  const { listed, built, written, indices } = trace;
  const resolve = (schema: object) => definitionOf<S>(schema as S, rootSchema);
  if (built.every((sources) => sources.length < 2)) {
    return listed.options.map(() => undefined);
  }
  const given: unknown = uiSchema?.[listed.key];
  const entries = Array.isArray(given) ? given : [];
  const ordered = orderedEntries.has(entries);
  const owns = built.map((sources, position) => {
    const writtenAt = indices?.[position];
    if (
      sources.length < 2 ||
      (writtenAt === undefined && optionName(undefined, rootSchema, entries[position]) !== undefined)
    ) {
      return undefined;
    }
    const writtenOption = writtenAt === undefined ? undefined : written?.[writtenAt];
    const entry =
      writtenAt === undefined
        ? undefined
        : // Entries `renderedOptionsUiSchema()` ordered already sit at the option's own position
          mergeOptionDefinitions<T, S, F>([definitionRef(writtenOption)], [entries[ordered ? position : writtenAt]], {
            rootSchema,
            uiSchemaDefinitions,
          })[0];
    const isWritten = (source: unknown) => writtenAt !== undefined && source === writtenOption;
    const own = sources.map((source) => optionName(source, rootSchema, isWritten(source) ? entry : undefined));
    const fromUi = sources.map((source) => isWritten(source) && optionName(undefined, rootSchema, entry) !== undefined);
    return { own, fromUi, sources, writtenAt, writtenOption };
  });
  // The options each source repeats but for their annotations, by the position of their list, since an `allOf` entry
  // relabelling one option is another list
  const repeats = new Map<unknown, Set<unknown>[]>();
  for (const sources of built) {
    for (const source of sources) {
      for (const [at, other] of sources.entries()) {
        if (other !== source && equalButForAnnotations(source, other, resolve)) {
          const lists = repeats.get(source) ?? [];
          (lists[at] ??= new Set()).add(other);
          repeats.set(source, lists);
        }
      }
    }
  }
  // An untitled option is named by its place in its list wherever an option names a pair, so every pair in the list
  // is numbered alike and pairs built from it and each option of the other list read apart
  const named = owns.some((pair) => pair?.own.some((name) => name !== undefined));
  return owns.map((pair) => {
    if (!pair) {
      return undefined;
    }
    const { own, fromUi, sources, writtenAt, writtenOption } = pair;
    // An option is numbered by where the root lists it, since a pair the merge left out shifts the order it took the
    // options in. shortcut: an option the root doesn't hold is numbered in that order; upgrade if one is mislabelled
    const pointerOf = (source: unknown) => {
      const declared = isSchemaObject<S>(source) ? nodeOfSchema<S>(source, rootSchema) : undefined;
      const node = declared?.graph.node(declared.node);
      /* v8 ignore next -- an object the root holds, or adopts beside it, is an object node */
      return node?.kind === 'schema' ? node.pointer : '';
    };
    const placeOf = (slot: number) => {
      const source = sources[slot];
      if (source === writtenOption && writtenAt !== undefined) {
        return writtenAt;
      }
      const place = /\/(?:any|one)Of\/(\d+)$/.exec(pointerOf(source));
      return place
        ? Number(place[1])
        : [...new Set<unknown>(built.map((each) => each[slot]).filter((each) => each !== undefined))].indexOf(source);
    };
    // Sources equal but for their annotations only relabel each other, so each such group is named once: by the name the
    // uiSchema gives one, else the latest name among them, at the first place written with it, or the first where none
    // is named, since an untitled one names none. One a branch declares is later than one an `allOf` entry or the field
    // declares, whichever the merge took first
    // A token after a keyword holding subschemas by name is a name, as a property called `then`, not a keyword
    const ranks = sources.map(
      (source) =>
        pointerOf(source).match(
          /(?<!\/(?:properties|patternProperties|definitions|\$defs|dependencies|dependentSchemas))\/(?:then|else|dependencies|dependentSchemas)(?=\/)/g,
        )?.length ?? 0,
    );
    // A later source relabels an earlier one only where it repeats no other option of a list but a later one it doesn't
    // outrank, as a branch's source outranks a later `allOf` entry's, so the options it stands for read apart, and,
    // unless it outranks it, drops no `default` of its, since one without a `default` stands for each option differing
    // in theirs rather than renaming it
    const relabels = (slot: number, best: number) =>
      (ranks[slot] === ranks[best]
        ? slot > best && keepsDefaultsOf(sources[slot], sources[best])
        : ranks[slot] > ranks[best]) &&
      (repeats.get(sources[slot]) ?? []).every((list, at) => list.size < 2 || (at > slot && ranks[at] >= ranks[slot]));
    const groups = sources.map((source) =>
      sources.findIndex((other) => equalButForAnnotations(source, other, resolve)),
    );
    const placeOfGroup = (group: number) => {
      const members = [...groups.keys()].filter((slot) => groups[slot] === group);
      const titled = members.filter((slot) => own[slot] !== undefined).sort((one, other) => ranks[one] - ranks[other]);
      // Read from the lowest rank, since the merge takes a branch's list before the entries it lists the field in
      const latest = titled.reduce((best, slot) => (relabels(slot, best) ? slot : best), titled[0]);
      return (
        members.find((slot) => fromUi[slot]) ??
        members.find((slot) => latest !== undefined && own[slot] === own[latest]) ??
        group
      );
    };
    // Each group is named where the merge first took one of its sources
    const places = [...new Set(groups)].map(placeOfGroup);
    // Only a repeated title is dropped: the same number names options of different lists
    const names = places.flatMap((slot, at) => {
      const name = own[slot];
      if (name === undefined) {
        return named ? [translateString(TranslatableString.OptionPrefix, [String(placeOf(slot) + 1)])] : [];
      }
      return places.slice(0, at).some((other) => own[other] === name) ? [] : [name];
    });
    if (names.length === 1 && places.length < sources.length) {
      return names[0];
    }
    return names.length > 1
      ? names.reduce((joined, next) => translateString(TranslatableString.MergedOptionTitle, [joined, next]))
      : undefined;
  });
}

/** The options a field offering `options` renders, each retrieved for its data once asked for, since a pick over a
 * list no merge rebuilt needs none of them; where they are those `schema` retrieved for the data hands out, the index
 * in `options` of the option each stands for; and whether a merge of lists built, narrowed or reordered them
 */
interface RenderedOptions<S extends StrictRJSFSchema> {
  readonly views: () => S[];
  readonly written: number[] | undefined;
  readonly rebuilt: boolean;
}

/** Returns the options a field offering `options` renders: those the field retrieved for `data` hands out,
 * `retrieved`, where each stands for one of `options`, see `writtenIndices()`, and else `options` as written. `rebuilt`
 * says a merge of lists built, narrowed or reordered them. shortcut: a `customMergeAllOf`'s rebuilt options keep no
 * record of what they were built from, so its lists are read as written; upgrade if such a merge's fields need the
 * form's pick
 */
function renderedOptions<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  retrieved: readonly unknown[] | undefined,
  options: readonly unknown[],
  rootSchema: S,
  data: unknown,
): RenderedOptions<S> {
  const built = retrieved?.map((entry) => builtFrom<S>(entry, rootSchema));
  const written = built && writtenIndices<S>(built, options, rootSchema);
  const offered = written && retrieved ? retrieved : options;
  return {
    views: () =>
      offered.map((option) =>
        retrieveSchema<unknown, S, F>(context, isSchemaObject<S>(option) ? option : emptySchema<S>(), rootSchema, data),
      ),
    written,
    // A merge narrowing or reordering the list without building an option from several still renders other indices
    rebuilt:
      written !== undefined &&
      (built?.some((sources) => sources.length > 1) === true || written.join() !== options.map((_, at) => at).join()),
  };
}

/** Returns the index in `options` of the option at `index` of the options `rendered` the field renders, or -1 for an
 * index naming none of them
 */
function writtenIndex<S extends StrictRJSFSchema>(
  { written }: RenderedOptions<S>,
  options: readonly unknown[],
  index: number,
): number {
  const shown = written ? (written[index] ?? -1) : index;
  return shown >= 0 && shown < options.length ? shown : -1;
}

/** Returns the index of the option a field offering `options` picks for `data` with no option stored, where a merge
 * of lists built, narrowed or reordered the options it renders, `retrieved`, as an `allOf` holding options of its own
 * does: the field scores the rebuilt options, as core's `SchemaField` does, and the pick names the option of `options`
 * it was built from. Undefined where the field renders each of `options` in its own place, as written or as retrieval
 * hands each out alone, which scoring `options` reads alike
 *
 * @param context - The `SchemaContext` the options are retrieved in
 * @param retrieved - The list the field retrieved for its data offers in place of `options`
 * @param options - The field's `anyOf` or `oneOf` list
 * @param rootSchema - The root schema, to resolve `$ref`s with
 * @param data - The field's data, or the value it is matched by
 * @param [discriminatorField] - The property the options are told apart by, if any
 * @returns - The index of the option picked, the first rendered for data matching none, -1 where that one names none of
 *  `options`, or undefined where no merge rebuilt the options
 */
export function rebuiltOptionPick<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  context: SchemaContext<S, F>,
  retrieved: readonly unknown[] | undefined,
  options: readonly unknown[],
  rootSchema: S,
  data: unknown,
  discriminatorField?: string,
): number | undefined {
  const rendered = renderedOptions<S, F>(context, retrieved, options, rootSchema, data);
  if (!rendered.rebuilt) {
    return undefined;
  }
  const index = getClosestMatchingOption<unknown, S, F>(
    context,
    rootSchema,
    data,
    rendered.views(),
    -1,
    discriminatorField,
  );
  // Data matching no option shows the first rendered one, as the field does
  return writtenIndex<S>(rendered, options, Math.max(index, 0));
}

/** Returns the index of the option the field at `path` offering `options` shows, as `fieldState` says. The field picks
 * among its options as it renders them: those `schema` retrieved for its data hands out, each retrieved for that data,
 * which can match the data where the option as written does not, as an `if`/`then` that declares a key does. An option
 * handed out beside an object rendering its own field leaves the data's extra keys to that field. A list the retrieval
 * rebuilt, as an `allOf` holding options of its own does, offers each option merged with others, which the option the
 * field shows names the option of `options` it was built from. A list `schema` does not hold, or whose options can't
 * be traced to `options`, is retrieved as written. A `fieldState` is a caller's to implement, so an index naming none
 * of the options, as a selection kept after the schema dropped an option can, is -1, as none shown is.
 *
 * @param context - The `SchemaContext` the options are retrieved in
 * @param fieldState - The fields the form shows
 * @param path - The path of the field
 * @param schema - The schema offering the options, which names their discriminator
 * @param options - Its `anyOf` or `oneOf` list
 * @param rootSchema - The root schema, to resolve `$ref`s with
 * @param data - The field's data
 * @param [retrieved] - The list the field retrieved for its data renders, where the caller has it, as for a list an
 *        `allOf` entry offers a field holding no list of its own, whose product of the lists `schema` doesn't hold
 * @returns - The index of the option shown, or -1 for none
 */
export default function fieldShownOption<
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  fieldState: FormFieldState<S>,
  path: FieldPathList,
  schema: S,
  options: readonly unknown[],
  rootSchema: S,
  data: unknown,
  retrieved?: readonly unknown[],
): number {
  const keyword = OPTION_KEYWORDS.find((key) => schema[key] === options);
  const rendered = renderedOptions<S, F>(
    context,
    retrieved ?? (keyword && retrieveSchema<unknown, S, F>(context, schema, rootSchema, data)[keyword]),
    options,
    rootSchema,
    data,
  );
  const index = fieldState.selectedOption(
    fieldPathFromList(path),
    rendered.views(),
    data,
    getDiscriminatorFieldFromSchema<S>(schema),
  );
  return writtenIndex<S>(rendered, options, index);
}
