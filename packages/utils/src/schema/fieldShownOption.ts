import { TranslatableString } from '../enums.ts';
import { fieldPathFromList } from '../fieldPath.ts';
import getDiscriminatorFieldFromSchema from '../getDiscriminatorFieldFromSchema.ts';
import getXxxOfOptions from '../getXxxOfOptions.ts';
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
import { emptySchema } from './graph/mergePlan.ts';
import nodeOfSchema from './graph/nodeOfSchema.ts';
import retrieveSchema, { getValidationTarget, OPTION_KEYWORDS } from './retrieveSchema.ts';
import { equalButForAnnotations, isBranchBuilt, sourcesOf, sourcesOfOption } from './shallowAllOfMerge.ts';
import {
  builtFrom,
  declaredOption,
  definitionOf,
  entryIndices,
  optionName,
  orderedEntries,
  writtenIndices,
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
  return Array.isArray(schema.enum) || isConstantOptionList<S>(options);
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

/** Returns, for each option `view`, a field's schema `retrieveSchema()` handed out, offers, the title of an option a
 * merge of lists built: the names of the options it was built from, each named once, in the order they were merged,
 * joined pairwise by `translateString`'s `TranslatableString.MergedOptionTitle`, where at least two differ. The option
 * of the field's own list it was built from is named by its uiSchema entry's title first, see
 * `renderedOptionsUiSchema()`, and each other option by its `title`; options equal but for their annotations only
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
 * @testSeam Exported for utils' own tests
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
  return shownIn<S, F>(context, fieldState, path, schema, options, rootSchema, data, retrieved).index();
}

/** Returns the option the field at `path` offering `options` shows, as `fieldShownOption()` finds it, or the one a custom
 * field there shows that `options` don't hold, see `FormFieldState.customOption()`; undefined for none shown
 *
 * @param context - The `SchemaContext` the options are retrieved in
 * @param fieldState - The fields the form shows
 * @param path - The path of the field
 * @param schema - The schema offering the options, which names their discriminator
 * @param options - Its `anyOf` or `oneOf` list
 * @param rootSchema - The root schema, to resolve `$ref`s with
 * @param data - The field's data
 * @param [retrieved] - The list the field retrieved for its data renders, see `fieldShownOption()`
 * @returns - The option shown, as written in `options` or as the custom field offers it
 */
export function fieldShownOptionSchema<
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
): unknown {
  const shown = shownIn<S, F>(context, fieldState, path, schema, options, rootSchema, data, retrieved);
  return shown.custom() ?? options[shown.index()];
}

/** Reads `fieldShownOption()`'s index, and the option a custom field shows in its place, of the options the field
 * renders, which are retrieved once for both
 */
export function shownIn<S extends StrictRJSFSchema, F extends FormContextType>(
  context: SchemaContext<S, F>,
  fieldState: FormFieldState<S>,
  path: FieldPathList,
  schema: S,
  options: readonly unknown[],
  rootSchema: S,
  data: unknown,
  retrieved: readonly unknown[] | undefined,
): { index: () => number; custom: () => S | undefined } {
  const keyword = OPTION_KEYWORDS.find((key) => schema[key] === options);
  const rendered = renderedOptions<S, F>(
    context,
    retrieved ?? (keyword && retrieveSchema<unknown, S, F>(context, schema, rootSchema, data)[keyword]),
    options,
    rootSchema,
    data,
  );
  const fieldPath = fieldPathFromList(path);
  const views = rendered.views();
  const discriminator = getDiscriminatorFieldFromSchema<S>(schema);
  return {
    index: () => writtenIndex<S>(rendered, options, fieldState.selectedOption(fieldPath, views, data, discriminator)),
    custom: () => fieldState.customOption?.(fieldPath, views, data, discriminator),
  };
}
