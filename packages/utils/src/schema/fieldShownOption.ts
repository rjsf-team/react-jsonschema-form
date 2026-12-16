import { UI_DEFINITION_ORIGIN_KEY } from '../constants.ts';
import { TranslatableString } from '../enums.ts';
import { fieldPathFromList } from '../fieldPath.ts';
import getDiscriminatorFieldFromSchema from '../getDiscriminatorFieldFromSchema.ts';
import getXxxOfOptions from '../getXxxOfOptions.ts';
import type { XxxOfOptions } from '../getXxxOfOptions.ts';
import isConstantOptionList from '../isConstantOptionList.ts';
import isObject, { isSchemaObject } from '../isObject.ts';
import mergeObjects from '../mergeObjects.ts';
import { definitionRef, definitionRefs, mergeOptionDefinitions } from '../resolveUiSchema.ts';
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
import { closestOption, retrievesWithoutThrowing } from './getClosestMatchingOption.ts';
import { optionSchemaOf } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import retrieveSchema, { getValidationTarget, OPTION_KEYWORDS } from './retrieveSchema.ts';
import { equalButForAnnotations, isBranchBuilt, sourcesOf, sourcesOfOption } from './shallowAllOfMerge.ts';
import {
  builtFrom,
  declaredOption,
  definitionOf,
  entriesByOption,
  optionListEntries,
  optionName,
  orderedEntries,
  ownWrittenList,
  pairedEntries,
  writtenIndices,
  writtenListOf,
  writtenTrace,
} from './writtenTrace.ts';

/** Whether a field offering `options` renders them as one select rather than as an option field, as an `enum` beside
 * them or a list of constants does. A select stores no option it shows, so there is none to ask about.
 *
 * @param schema - The schema offering the options
 * @param options - Its `anyOf` or `oneOf` list
 * @returns - True when the field renders as a select
 */
export function rendersOptionsAsSelect<S extends StrictRJSFSchema = RJSFSchema>(schema: S, options: unknown): boolean {
  return Array.isArray(schema.enum) || isConstantOptionList<S>(options, schema);
}

/** A merge of lists taking an option: its place among the merge's sources, and whether it came from a branch's list
 * merged over the field's, see `isBranchBuilt()`
 */
type MergeStep = readonly [number, boolean];

/** Returns each option `sourcesOf()` reads `schema` as built from, with the merges of lists that took it, outermost
 * first
 */
function stepsToSources(schema: unknown): (readonly [unknown, readonly MergeStep[]])[] {
  const sources = isObject(schema) ? sourcesOfOption(schema) : undefined;
  if (!sources) {
    return [[schema, []]];
  }
  // A branch's option handing back one an earlier merge built records the option it repeats, which that one holds
  const held = isBranchBuilt(schema as object) ? [sources[0], ...sourcesOf(sources[0])] : undefined;
  return sources.flatMap((source, at) =>
    stepsToSources(source).map(
      ([leaf, steps]) => [leaf, [[at, held !== undefined && at > 0 && !held.includes(source)], ...steps]] as const,
    ),
  );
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
 * them out, stands for that option wherever it sits, under a `customMergeAllOf` too. Entries it returned reordered, and
 * copies `mergeOptionDefinitions()` merged from them or from none, are returned as they stand, so a field handed them,
 * as one named over a select of constants is, can pass them on
 *
 * @param uiSchema - The field's uiSchema
 * @param view - The field's schema as `retrieveSchema()` handed it out, or a copy of it keeping its `anyOf`/`oneOf`
 *   list, as a spread with a keyword of its own does, which is ordered as it is
 * @param rootSchema - The root schema
 * @returns - The entries in the order of the options the field renders, or undefined where `uiSchema` lists none
 */
export function renderedOptionsUiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(uiSchema: UiSchema<T, S, F> | undefined, view: S, rootSchema: S): UiSchema<T, S, F>[] | undefined {
  const listed = getXxxOfOptions<S>(view);
  const keyword = listed?.key;
  const entries: UiSchema<T, S, F>[] | undefined = keyword && uiSchema?.[keyword];
  if (!Array.isArray(entries)) {
    return undefined;
  }
  const paired = pairedWithOption<T, S, F>(entries, view, listed!, rootSchema);
  if (paired) {
    return paired;
  }
  const indices = orderedEntries.has(entries) ? undefined : writtenTrace<S>(view, rootSchema)?.indices;
  if (!indices || indices.every((index, position) => index === position)) {
    return entries;
  }
  const ordered = indices.map((index) => entries[index]);
  orderedEntries.add(ordered);
  return ordered;
}

/** The entries `pairedWithOption()` last built for a recorded copy, with the view it built them for */
const pairedLists = new WeakMap<object, { view: object; entries: unknown[] }>();

/** Returns `entries`, where `withOptionListEntries()` recorded them, paired with the option's entries for the options
 * of `view`, as `renderedOptionsUiSchema()` returns them, or undefined where they weren't recorded or an option can't be
 * traced to both lists
 */
function pairedWithOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  entries: UiSchema<T, S, F>[],
  view: S,
  listed: XxxOfOptions,
  rootSchema: S,
): UiSchema<T, S, F>[] | undefined {
  const fromOption = orderedEntries.has(entries) ? undefined : optionListEntries.get(entries);
  if (!fromOption) {
    return undefined;
  }
  const kept = pairedLists.get(entries);
  if (kept?.view === view) {
    return kept.entries as UiSchema<T, S, F>[];
  }
  const { declaration } = fromOption;
  const located = isSchemaObject<S>(declaration) ? nodeOfSchema<S>(declaration, rootSchema) : undefined;
  if (!located) {
    return undefined;
  }
  const optionList = writtenListOf<S>(located.graph, located.node, listed.key);
  const written = writtenTrace<S>(view, rootSchema)?.written;
  // Where the option's declaration writes no list apart from the field's as written, the option's entries describe that
  // list: alone where it's the option's, as the object declares none, and merged over the object's where it's the
  // object's, as where only the object declares one or both name one list
  const sources = new Map<readonly unknown[] | undefined, readonly unknown[]>(
    optionList && optionList !== written
      ? [
          [optionList, fromOption.entries],
          [written, entries],
        ]
      : [
          [
            written,
            optionList && ownWrittenList<S>(view, rootSchema, listed.key) === undefined
              ? fromOption.entries
              : overlaid(entries, fromOption.entries),
          ],
        ],
  );
  const paired = pairedEntries<S>(listed.options, sources, rootSchema);
  if (!paired) {
    return undefined;
  }
  orderedEntries.add(paired.entries);
  entriesByOption.set(paired.entries, paired.byOption);
  pairedLists.set(entries, { view, entries: paired.entries });
  return paired.entries as UiSchema<T, S, F>[];
}

/** Returns the entries of `over` merged over those of `under` at each position */
function overlaid(under: readonly unknown[], over: readonly unknown[]): unknown[] {
  return Array.from({ length: Math.max(under.length, over.length) }, (_, index) => {
    const [own, option] = [under[index], over[index]];
    if (!isObject(option)) {
      return own;
    }
    return isObject(own) ? mergeObjects(own, option) : option;
  });
}

/** Returns a copy of `entries`, the `anyOf`/`oneOf` uiSchema entries an object gives a property it declares, recorded
 * with `optionEntries`, those the `anyOf`/`oneOf` option shown beside the object gives the list its `declaration` of the
 * property writes under the same keyword. The object's field renders the property met with the option's declaration
 * (see `retrieveSchema()`), its list paired with the object's, so `renderedOptionsUiSchema()` reads each pair's entry
 * from both lists, the option's merged over the object's, and `renderedOptionTitles()` names each half by its own
 *
 * @param entries - The object's entries for the property's list, or `[]` where it gives none
 * @param declaration - The option's declaration of the property, as the root schema holds it
 * @param optionEntries - The option's entries for the list its declaration writes
 * @returns - The recorded copy of `entries`
 */
export function withOptionListEntries<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  entries: readonly UiSchema<T, S, F>[],
  declaration: unknown,
  optionEntries: readonly UiSchema<T, S, F>[],
): UiSchema<T, S, F>[] {
  const copy = [...entries];
  optionListEntries.set(copy, { declaration, entries: optionEntries });
  return copy;
}

/** Returns the uiSchema entry `entry` as it was before `resolveUiSchema()` merged `ui:definitions` entries under it, which
 * for a merged option are those of every option it was built from
 */
function entryAsWritten(entry: unknown): unknown {
  return isObject(entry) && UI_DEFINITION_ORIGIN_KEY in entry
    ? entryAsWritten((entry[UI_DEFINITION_ORIGIN_KEY] as { local: unknown }).local)
    : entry;
}

/** Returns, for each option `view`, a field's schema `retrieveSchema()` handed out, offers, the title of an option a
 * merge of lists built: the names of the options it was built from, each named once, in the order they were merged,
 * joined pairwise by `translateString`'s `TranslatableString.MergedOptionTitle`, where at least two differ. The option
 * of the field's own list it was built from is named by its uiSchema entry's title first, see
 * `renderedOptionsUiSchema()`, each other option by that of the `ui:definitions` entry its `$ref`
 * names, and either by its `title` where it has none; options equal but for their annotations only
 * relabel each other, so the name of the one whose annotations the option renders stands for them all, even as the
 * only one, unless the uiSchema names another: a branch's list's over the options it is merged over, else the first
 * the merge took, as a conjunction keeps the first's; one of the same name only repeats the other. An option repeating
 * more than one option of a list it wins over renames none of them (#5985, #6002). Where one of them is named, an
 * untitled one is named by its place in its list, as `TranslatableString.OptionPrefix` gives it. An option built from
 * one, or from options naming no two names, has none, and is labelled as any other option is, as is one
 * whose entry names it where the entries describe the options at their positions, as for a field whose lists sit only
 * in `allOf` entries
 *
 * @param uiSchema - The field's uiSchema
 * @param view - The field's schema as `retrieveSchema()` handed it out
 * @param rootSchema - The root schema
 * @param translateString - The registry's string translator
 * @param [uiSchemaDefinitions] - The registry's `ui:definitions`, whose entry for an option written as a `$ref` titles
 *   it, one of the field's own list where its `uiSchema` entry gives no title, as `mergeOptionDefinitions()` merges it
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
  const listedEntries = Array.isArray(given) ? given : [];
  const entries = pairedWithOption<T, S, F>(listedEntries, view, listed, rootSchema) ?? listedEntries;
  const ordered = orderedEntries.has(entries);
  const byOption = entriesByOption.get(entries);
  const stepsOf = listed.options.map((option) =>
    stepsToSources(declaredOption<S>(option, rootSchema)).map(([, path]) => path),
  );
  const pathsOf = stepsOf.map((steps) => steps.map((path) => path.map(([at]) => at).join('.')));
  const owns = built.map((sources, position) => {
    const writtenAt = indices?.[position];
    if (
      sources.length < 2 ||
      (writtenAt === undefined && optionName(undefined, rootSchema, entries[position]) !== undefined)
    ) {
      return undefined;
    }
    const writtenOption = writtenAt === undefined ? undefined : written?.[writtenAt];
    const isWritten = (source: unknown) => writtenAt !== undefined && source === writtenOption;
    const taken = definitionRefs(listed.options[position]);
    const entryOf = (source: unknown) => {
      // Entries `renderedOptionsUiSchema()` ordered already sit at the option's own position, and those merged from
      // several lists' hold the titles of the other lists' options too
      const listedEntry = isWritten(source) ? entries[ordered ? position : writtenAt!] : undefined;
      // Without the definitions to merge again, the entry `resolveUiSchema()` merged them into is what holds the title
      const local = uiSchemaDefinitions ? entryAsWritten(listedEntry) : listedEntry;
      const ref = definitionRef(source);
      return mergeOptionDefinitions<T, S, F>(
        // An option only relabelling the field's leaves the rendered one without its `ui:definitions` entry
        [isWritten(source) || (ref !== undefined && taken.includes(ref)) ? ref : undefined],
        [byOption ? byOption.get(source) : local] as UiSchema<T, S, F>[],
        { rootSchema, uiSchemaDefinitions },
      )[0];
    };
    const own = sources.map((source) => optionName(source, rootSchema, entryOf(source)));
    const fromUi = sources.map(
      (source) => isWritten(source) && optionName(undefined, rootSchema, entryOf(source)) !== undefined,
    );
    return { own, fromUi, sources, steps: stepsOf[position], paths: pathsOf[position], writtenAt, writtenOption };
  });
  // The options each source repeats but for their annotations, by the merge path of their list, since an `allOf` entry
  // relabelling one option is another list, and options built by different numbers of merges list their sources apart
  const repeats = new Map<unknown, Map<string, Set<unknown>>>();
  for (const [position, sources] of built.entries()) {
    for (const source of sources) {
      for (const [at, other] of sources.entries()) {
        if (other !== source && equalButForAnnotations(source, other, resolve)) {
          const path = pathsOf[position][at];
          const lists = repeats.get(source) ?? new Map<string, Set<unknown>>();
          lists.set(path, (lists.get(path) ?? new Set()).add(other));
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
    const { own, fromUi, sources, steps, paths, writtenAt, writtenOption } = pair;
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
    // Of two sources, the merge that took both keeps the annotations of the one a branch's list merged over the other
    // holds, else of the first, as a conjunction keeps the first's. Returns whether `slot`'s won over `other`'s
    const versus = (slot: number, other: number) => {
      const [mine, theirs] = [steps[slot], steps[other]];
      const depth = mine.findIndex(([at], level) => at !== theirs[level]?.[0]);
      if (depth < 0) {
        return false;
      }
      const [[at, branch], [otherAt, otherBranch]] = [mine[depth], theirs[depth]];
      return at > otherAt === (at > otherAt ? branch : otherBranch);
    };
    // A source repeated at a later place stands in for an echo that took nothing, see `stepsToSources()`
    const standsIn = (slot: number) => sources.indexOf(sources[slot]) !== slot;
    // Sources equal but for their annotations only relabel each other, so each such group is named once: by the name the
    // uiSchema gives one, else the name of the one whose annotations the rendered option took, at the first place
    // written with it, or the first where none is named, since an untitled one names none
    // A source relabels one it won over only where it repeats no other option of a list but one that won over it, so
    // the options it stands for read apart
    const relabels = (slot: number, best: number) => {
      const lists = repeats.get(sources[slot]) ?? new Map<string, Set<unknown>>();
      return (
        versus(slot, best) &&
        // `repeats` reads every option's sources, and another option can be built through merges this one wasn't, from
        // a list this one has no source from, or only a stand-in, which holds nothing for it to tell apart
        [...lists].every(([path, list]) => {
          const at = paths.indexOf(path);
          return list.size < 2 || at < 0 || standsIn(at) || (at !== slot && versus(at, slot));
        })
      );
    };
    const groups = sources.map((source) =>
      sources.findIndex((other) => equalButForAnnotations(source, other, resolve)),
    );
    const placeOfGroup = (group: number) => {
      const members = [...groups.keys()].filter((slot) => groups[slot] === group);
      const titled = members
        .filter((slot) => own[slot] !== undefined)
        .sort((one, other) => (versus(one, other) ? 1 : -1));
      // Read from the one each other won over, whichever order the merge took them in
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

/** Returns the options a field offering `options` renders, each retrieved for `data`: those the field retrieved for the
 * data hands out, `retrieved`, where each stands for one of `options`, see `writtenIndices()`, and else `options` as
 * written; with the index in `options` of the option each stands for, where they are those `retrieved` holds.
 * shortcut: a `customMergeAllOf`'s rebuilt options keep no record of what they were built from, so its lists are read
 * as written; upgrade if such a merge's fields need the form's pick
 */
function renderedOptions<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  retrieved: readonly unknown[] | undefined,
  options: readonly unknown[],
  rootSchema: S,
  data: unknown,
): { views: S[]; written: number[] | undefined } {
  // A list offered as the field's own stands for itself
  const written =
    retrieved && retrieved !== options
      ? writtenIndices<S>(
          retrieved.map((entry) => builtFrom<S>(entry, rootSchema)),
          options,
          rootSchema,
        )
      : undefined;
  const offered = written && retrieved ? retrieved : options;
  return {
    // An option reaching a `$ref` that names nothing can't be retrieved, so it is scored as written, which reads it as
    // holding nothing
    views: offered.map((option) => {
      const schema = optionSchemaOf<S>(option);
      const { graph, node } = nodeOfSchema<S>(schema, rootSchema);
      return retrievesWithoutThrowing<S>(graph, node)
        ? retrieveSchema<unknown, S, F>(context, schema, rootSchema, data)
        : schema;
    }),
    written,
  };
}

/** Returns the index of the option the field at `path` offering `options` shows for `data`: the one `fieldState` says
 * it shows, or, without a `fieldState`, the one a field holding no stored pick shows, `closestOption()`'s pick for the
 * data, the first option where the data matches none. This is the one rule every reading of a field's option follows,
 * render, defaults, `omitExtraData()`, sanitizing and `ui:required` alike, so each reads the option the form shows.
 * The field picks among its options as it renders them: those `schema` retrieved for its data hands out, each
 * retrieved for that data, which can match the data where the option as written does not, as an `if`/`then` that
 * declares a key does. An option handed out beside an object rendering its own field leaves the data's extra keys to
 * that field. A list the retrieval rebuilt, as an `allOf` holding options of its own does, offers each option merged
 * with others, which the option the field shows names the option of `options` it was built from. A list `schema` does
 * not hold, or whose options can't be traced to `options`, is retrieved as written. An index past the options the
 * field renders, which says the field shows an option outside them, see `shownOrOutside()`, is -1 here, as none shown
 * is.
 *
 * @param context - The `SchemaContext` the options are retrieved in
 * @param fieldState - The fields the form shows, if known
 * @param path - The path of the field
 * @param schema - The schema offering the options, which names their discriminator
 * @param options - Its `anyOf` or `oneOf` list
 * @param rootSchema - The root schema, to resolve `$ref`s with
 * @param data - The field's data, or the value it is matched by
 * @param [retrieved] - The list the field retrieved for its data renders, where the caller has it, as for a list an
 *        `allOf` entry offers a field holding no list of its own, whose product of the lists `schema` doesn't hold
 * @returns - The index of the option shown, or -1 for none
 */
export default function fieldShownOption<
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  context: SchemaContext<S, F>,
  fieldState: FormFieldState<S> | undefined,
  path: FieldPathList,
  schema: S,
  options: readonly unknown[],
  rootSchema: S,
  data: unknown,
  retrieved?: readonly unknown[],
): number {
  return shownOrOutside<S, F>(context, fieldState, path, schema, options, rootSchema, data, retrieved).index;
}

/** `fieldShownOption()`, and whether `fieldState` says the field shows an option outside the `options` it renders, as
 * the index past them does that a custom field showing an option of its own is stored under. The form can't describe
 * such a field's data, so it leaves it to the field: nothing is filled or omitted in it by the options. The
 * `fieldState` is asked once for both
 *
 * @param context - The `SchemaContext` the options are retrieved in
 * @param fieldState - The fields the form shows, if known
 * @param path - The path of the field
 * @param schema - The schema offering the options, which names their discriminator
 * @param options - Its `anyOf` or `oneOf` list
 * @param rootSchema - The root schema, to resolve `$ref`s with
 * @param data - The field's data, or the value it is matched by
 * @param [retrieved] - The list the field retrieved for its data renders, see `fieldShownOption()`
 * @returns - The index of the option shown, -1 for none, and whether the field shows one outside the list
 */
export function shownOrOutside<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  context: SchemaContext<S, F>,
  fieldState: FormFieldState<S> | undefined,
  path: FieldPathList,
  schema: S,
  options: readonly unknown[],
  rootSchema: S,
  data: unknown,
  retrieved?: readonly unknown[],
): { index: number; isOutside: boolean } {
  const keyword = OPTION_KEYWORDS.find((key) => schema[key] === options);
  const { views, written } = renderedOptions<S, F>(
    context,
    retrieved ?? (keyword && retrieveSchema<unknown, S, F>(context, schema, rootSchema, data)[keyword]),
    options,
    rootSchema,
    data,
  );
  const discriminator = getDiscriminatorFieldFromSchema<S>(schema);
  const index = fieldState
    ? fieldState.selectedOption(fieldPathFromList(path), views, data, discriminator)
    : Math.max(closestOption<S, F>(context, rootSchema, data, views, -1, discriminator), 0);
  if (index >= views.length) {
    return { index: -1, isOutside: true };
  }
  const shown = written ? (written[index] ?? -1) : index;
  return { index: shown >= 0 && shown < options.length ? shown : -1, isOutside: false };
}
