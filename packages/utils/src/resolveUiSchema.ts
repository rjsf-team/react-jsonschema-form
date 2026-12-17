import {
  ALL_OF_KEY,
  ANY_OF_KEY,
  ELSE_KEY,
  ONE_OF_KEY,
  REF_KEY,
  RJSF_REF_KEY,
  THEN_KEY,
  UI_DEFINITION_ORIGIN_KEY,
  UI_OPTIONS_KEY,
} from './constants.ts';
import isObject from './isObject.ts';
import logOnce from './logOnce.ts';
import mergeObjects from './mergeObjects.ts';
import KeyedMemo from './schema/graph/keyedMemo.ts';
import parseSchemaGraph, { stringKeyword } from './schema/graph/parseSchemaGraph.ts';
import { writtenRef } from './schema/graph/staticRefs.ts';
import { declaresNoKey } from './schema/graph/validationTargets.ts';
import { resolveOwnRef } from './schema/retrieveSchema.ts';
import { DEPENDENT_SCHEMA_KEYWORDS } from './schema/schemaKeywords.ts';
import {
  builtFrom,
  entriesByOption,
  optionListEntries,
  orderedEntries,
  pairedEntries,
  writtenListOf,
  writtenTrace,
} from './schema/writtenTrace.ts';
import { DISPUTED_KEY, MERGED_REFS_KEY } from './schemaMarkers.ts';
import type { Dispute, UiPath } from './schemaMarkers.ts';
import type { FormContextType, GenericObjectType, Registry, RJSFSchema, StrictRJSFSchema, UiSchema } from './types.ts';

/** Merges a `ui:definitions` entry under the local uiSchema of a field whose schema `$ref`s it. A definition is typed
 * by unknown data, since TypeScript can't follow a `$ref` to the fields it lands on, so the merge is where it is taken
 * to describe the referencing field's `T`: the `$ref` is what makes that so at runtime, and this is the one place
 * `resolveUiSchema()` asserts it
 */
function mergeDefinition<T, S extends StrictRJSFSchema, F extends FormContextType>(
  definition: UiSchema<unknown, S, F>,
  localUiSchema: UiSchema<T, S, F>,
): UiSchema<T, S, F> {
  return mergeObjects(definition, localUiSchema) as UiSchema<T, S, F>;
}

/** Records on `merged`, the entry a `ui:definitions` entry was merged under, the definition's key, the entry as the
 * uiSchema gave it and the definition, for the warnings to tell which of the two holds a key. Not enumerable, so a spread
 * of the entry or a comparison with one written by hand doesn't see it
 */
function recordDefinitionOrigin(merged: object, ref: string, local: unknown, definition: unknown) {
  Object.defineProperty(merged, UI_DEFINITION_ORIGIN_KEY, { value: { ref, local, definition } });
}

/** Returns the name a `ui:definitions` entry for `schema` is keyed by. The marker comes first: a schema resolved from a
 * definition is named by the definition it came from, where a `$ref` it still holds is one nothing has followed yet.
 */
export function definitionRef(schema: unknown): string | undefined {
  return stringKeyword(schema, RJSF_REF_KEY) ?? writtenRef(schema);
}

/** Returns the names of every `ui:definitions` entry for `schema`, those whose values win first: the one it is named by,
 * see `definitionRef()`, or for an option merged from options naming several definitions, see `MERGED_REFS_KEY`, each
 * of theirs. A schema an option was merged into keeps its own name, whatever the option was built from
 */
export function definitionRefs(schema: unknown): readonly string[] {
  const ref = definitionRef(schema);
  const merged = isObject(schema) ? (Reflect.get(schema, MERGED_REFS_KEY) as readonly string[] | undefined) : undefined;
  if (ref === undefined) {
    return merged ?? [];
  }
  return merged?.includes(ref) ? merged : [ref];
}

/** Returns the uiSchema entry `entry` as it was before `resolveUiSchema()` merged `ui:definitions` entries under it, which
 * for a merged option are those of every option it was built from, or, where `refs` is given, before it merged the
 * entries of those last merged that `refs` names
 */
export function entryAsWritten(entry: unknown, refs?: readonly string[]): unknown {
  const origin = isObject(entry)
    ? (Reflect.get(entry, UI_DEFINITION_ORIGIN_KEY) as { ref: string; local: unknown } | undefined)
    : undefined;
  return origin && (!refs || refs.includes(origin.ref)) ? entryAsWritten(origin.local, refs) : entry;
}

/** Returns the uiSchema entry `entry` without what it holds at `path`, whose numbers index an array */
function withoutPath(entry: unknown, [key, ...rest]: UiPath): unknown {
  if (typeof key === 'number') {
    return Array.isArray(entry) && Object.hasOwn(entry, key)
      ? entry.with(key, rest.length === 0 ? {} : withoutPath(entry[key], rest))
      : entry;
  }
  if (!isObject(entry) || !Object.hasOwn(entry, key)) {
    return entry;
  }
  const { [key]: held, ...others } = entry;
  if (rest.length === 0) {
    // An array of entries per tuple position is narrowed by the path holding the position's index, and a function
    // returning each item's entry isn't narrowed
    return Array.isArray(held) || typeof held === 'function' ? entry : others;
  }
  return { ...others, [key]: withoutPath(held, rest) };
}

/** Returns where the `ui:definitions` entries of a merged option don't describe it, which `retrieveSchema()` records
 * where the definitions of the options it was built from conflict and it keeps the field's version, see `Dispute`
 *
 * @param schema - The option, as `retrieveSchema()` handed it out
 * @returns - The disputes, none for a schema not merged so
 */
export function definitionDisputes(schema: unknown): readonly Dispute[] {
  return (isObject(schema) && (Reflect.get(schema, DISPUTED_KEY) as readonly Dispute[] | undefined)) || [];
}

/** Returns `uiSchemaDefinitions` without what each entry `disputes` names holds at its disputed paths */
function undisputedDefinitions<D extends GenericObjectType>(uiSchemaDefinitions: D, disputes: readonly Dispute[]): D {
  if (disputes.length === 0) {
    return uiSchemaDefinitions;
  }
  const described: GenericObjectType = { ...uiSchemaDefinitions };
  for (const { refs, paths } of disputes) {
    for (const ref of refs.filter((each) => Object.hasOwn(described, each))) {
      described[ref] = paths.reduce<unknown>(withoutPath, described[ref]);
    }
  }
  return described as D;
}

/** Returns a schema naming only the definition `ref`, which is all `resolveUiSchema()` reads to merge its entry */
function namedSchema<S extends StrictRJSFSchema>(ref: string): S {
  return { [RJSF_REF_KEY]: ref } as unknown as S;
}

type OptionsKeyword = typeof ONE_OF_KEY | typeof ANY_OF_KEY;

/** `resolveOwnRef()`, logging a reference it can't resolve and giving `undefined` for it */
function tryResolveOwnRef<S extends StrictRJSFSchema>(schema: S, rootSchema: S): S | undefined {
  try {
    return resolveOwnRef<S>(schema, rootSchema);
  } catch (e) {
    logOnce('could not resolve $ref in resolveUiSchema:\n', { error: e });
    return undefined;
  }
}

function listedOptions(schema: StrictRJSFSchema, keyword: OptionsKeyword): unknown[] | undefined {
  const options = schema[keyword];
  return Array.isArray(options) && options.length > 0 ? options : undefined;
}

/** Returns the `oneOf` and `anyOf` lists the field of `schema` offers once `retrieveSchema()` merges its `allOf`: its
 * own, or the one an `allOf` member offers, which the merge hoists as it is. Two lists are merged into the pairings of
 * their options, whose positions need not be those of either list, so there is none to return for that keyword then.
 * Nor is there where a `then`/`else` or an entry of one of the `DEPENDENT_SCHEMA_KEYWORDS` offers one, which the data
 * merges in or not. Such an entry's own `oneOf` one of whose options declares its key offers none: the data picks the option
 * merged in, so only the lists its options offer are conditional
 *
 * @param schema - The field's schema, with its own `$ref` resolved
 * @param fieldRef - The `$ref` the field's schema was resolved from, if any, so a member looping back to it isn't
 *   read twice
 * @param rootSchema - The root schema an `allOf` member's `$ref` is resolved against
 * @returns - For each keyword, the one list offered, if exactly one is
 */
function offeredOptions<S extends StrictRJSFSchema>(
  schema: S,
  fieldRef: string | undefined,
  rootSchema: S,
): Record<OptionsKeyword, unknown[] | undefined> {
  if (
    ([ALL_OF_KEY, THEN_KEY, ELSE_KEY, ...DEPENDENT_SCHEMA_KEYWORDS] as const).every((key) => schema[key] === undefined)
  ) {
    return { [ONE_OF_KEY]: listedOptions(schema, ONE_OF_KEY), [ANY_OF_KEY]: listedOptions(schema, ANY_OF_KEY) };
  }
  const lists: Record<OptionsKeyword, unknown[][]> = { [ONE_OF_KEY]: [], [ANY_OF_KEY]: [] };
  const conditional = new Set<OptionsKeyword>();
  const followed = new KeyedMemo<boolean>();
  if (fieldRef) {
    followed.set([fieldRef], true);
  }
  const collect = (node: unknown, inBranch: boolean, dependencyKey?: string) => {
    if (!isObject(node)) {
      return;
    }
    let resolved: S | undefined = node as S;
    const ref = stringKeyword(node, REF_KEY);
    const isFollowed = ref !== undefined && node !== schema;
    if (isFollowed) {
      // A member naming a definition already followed is one whose `allOf` loops back to it. A branch is followed per
      // occurrence and `dependencies` key, as the keywords beside its `$ref` and the key choosing its option can differ
      const visit = inBranch ? [node, dependencyKey] : [writtenRef(node)];
      if (followed.peek(visit)) {
        return;
      }
      followed.set(visit, true);
      resolved = tryResolveOwnRef<S>(resolved, rootSchema);
      if (!resolved) {
        return;
      }
    }
    const selector = listedOptions(resolved, ONE_OF_KEY);
    if (dependencyKey !== undefined && selector) {
      const { graph, node: id } = parseSchemaGraph(rootSchema).adopt(resolved);
      if (!declaresNoKey(graph, id, dependencyKey)) {
        selector.forEach((option) => collect(option, true));
        resolved = { ...resolved, [ONE_OF_KEY]: undefined };
      }
    }
    // A `$ref` reaching a list already read under another name, such as an alias of the field's own definition, reaches
    // the same list again
    for (const keyword of [ONE_OF_KEY, ANY_OF_KEY] as const) {
      const options = listedOptions(resolved, keyword);
      if (options && inBranch) {
        conditional.add(keyword);
      } else if (options && !(isFollowed && lists[keyword].includes(options))) {
        lists[keyword].push(options);
      }
    }
    const members = resolved[ALL_OF_KEY];
    if (Array.isArray(members)) {
      members.forEach((member) => collect(member, inBranch));
    }
    [resolved[THEN_KEY], resolved[ELSE_KEY]].forEach((branch) => collect(branch, true));
    for (const keyword of DEPENDENT_SCHEMA_KEYWORDS) {
      const dependencies = resolved[keyword];
      if (isObject(dependencies)) {
        Object.entries(dependencies).forEach(([key, entry]) => collect(entry, true, key));
      }
    }
  };
  collect(schema, false);
  const one = (keyword: OptionsKeyword) =>
    lists[keyword].length === 1 && !conditional.has(keyword) ? lists[keyword][0] : undefined;
  return { [ONE_OF_KEY]: one(ONE_OF_KEY), [ANY_OF_KEY]: one(ANY_OF_KEY) };
}

/** Resolves the uiSchema for a given schema, considering `ui:definitions` stored in the registry.
 *
 * Called at runtime for each field. When the schema contains a `$ref`, looks up the corresponding
 * uiSchema definition from `registry.uiSchemaDefinitions` and merges it with local overrides.
 * For schemas with `oneOf`/`anyOf` branches, its own or those of an `allOf` member, also populates
 * `uiSchema[keyword][i]` for branches whose `$ref` matches a definition, so `MultiSchemaField` can read dropdown option
 * titles. It populates none for a keyword that two lists, or a `then`/`else` or `dependencies` entry, offer, since the
 * list the field shows then need not keep the written positions; `mergeOptionDefinitions()` merges those. A
 * `dependencies` entry's `oneOf` one of whose options declares the entry's key doesn't count, as the data picks one of
 * its options to merge in rather than showing it, though a list one of its options offers does. For a schema
 * `retrieveSchema()` handed out narrowed or reordered, as an `allOf` beside the list narrows it, each branch's entry is
 * populated at the index of the branch as written, where the entries describe them, unless `entriesOrdered` says they
 * are in the order of the branches `schema` offers already.
 *
 * Resolution order (later sources override earlier):
 * 1. `ui:definitions[$ref]` - base definition from registry, or that of each `$ref` a merged option was built from
 * 2. `localUiSchema` - local overrides at current path
 *
 * @param schema - The JSON schema (may contain `$ref` or `RJSF_REF_KEY`)
 * @param rawLocalUiSchema - The uiSchema at the current path (local overrides), as the caller supplied it
 * @param registry - The registry containing `uiSchemaDefinitions`
 * @param [entriesOrdered=false] - Whether the `oneOf`/`anyOf` entries of `rawLocalUiSchema` are in the order of the
 *   branches `schema` offers, as `renderedOptionsUiSchema()` returns them, rather than in that of the list as written
 * @returns - The resolved uiSchema with definitions merged in
 */
export default function resolveUiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schema: S,
  rawLocalUiSchema: UiSchema<T, S, F> | undefined,
  registry: Pick<Registry<T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'>,
  entriesOrdered = false,
): UiSchema<T, S, F> {
  const { rootSchema, uiSchemaDefinitions } = registry;
  const read = { rootSchema, uiSchemaDefinitions };
  let givenUiSchema = rawLocalUiSchema;
  // A definition's entry doesn't describe what the option took from the other definition in place of its own, so the
  // entries are merged again without that
  const disputes = definitionDisputes(schema);
  const own = definitionRef(schema);
  const refs = definitionRefs(schema);
  if (disputes.length > 0 && uiSchemaDefinitions) {
    read.uiSchemaDefinitions = undisputedDefinitions(uiSchemaDefinitions, disputes);
    // A field's own entry, merged under its uiSchema before the option it shows was, isn't merged again
    givenUiSchema = entryAsWritten(rawLocalUiSchema, refs) as UiSchema<T, S, F> | undefined;
  }
  // Each entry is merged under what the ones before it left, the schema's own with the options it offers
  const at = own === undefined ? refs.length : Math.max(refs.indexOf(own), 0);
  const named = (names: readonly string[], local: UiSchema<T, S, F> | undefined) =>
    names.reduce((entry, ref) => resolveNamed<T, S, F>(namedSchema<S>(ref), entry, read), local);
  const lists = entriesOrdered ? {} : orderedLists<T, S, F>(schema, givenUiSchema, refs, read);
  const ordered = Object.entries(lists);
  const isOrdered = ordered.length > 0;
  const local = isOrdered
    ? ({
        ...givenUiSchema,
        ...Object.fromEntries(ordered.map(([keyword, { entries }]) => [keyword, entries])),
      } as UiSchema<T, S, F>)
    : givenUiSchema;
  const resolved = named(
    refs.slice(at + 1),
    resolveNamed<T, S, F>(schema, named(refs.slice(0, at), local), read, entriesOrdered || isOrdered),
  ) as UiSchema<T, S, F>;
  for (const [keyword, { byOption }] of ordered) {
    const entries = Reflect.get(resolved, keyword) as object;
    orderedEntries.add(entries);
    entriesByOption.set(entries, byOption);
  }
  return resolved;
}

interface OrderedList {
  readonly entries: readonly unknown[];
  readonly byOption: ReadonlyMap<unknown, unknown>;
}

/** Returns the `oneOf` and `anyOf` entries of an option merged from two that each hold a list, where a definition it is
 * named by has entries for its own: in the order of the options `schema` offers, each of which takes the entry of every
 * list it was built from an option of, those of the field's option in `local` and of the first of `refs` winning, with
 * the entry of each written option alone. Holds none for a list that can't be traced, whose entries are read by position
 */
function orderedLists<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  local: UiSchema<T, S, F> | undefined,
  refs: readonly string[],
  { rootSchema, uiSchemaDefinitions }: Pick<Registry<T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'>,
): Partial<Record<OptionsKeyword, OrderedList>> {
  const lists: Partial<Record<OptionsKeyword, OrderedList>> = {};
  for (const keyword of [ONE_OF_KEY, ANY_OF_KEY] as const) {
    const options = listedOptions(schema, keyword);
    const given: unknown = isObject(local) ? Reflect.get(local, keyword) : undefined;
    const named = refs.flatMap((ref) => {
      const entries: unknown = uiSchemaDefinitions?.[ref]?.[keyword];
      return Array.isArray(entries) ? [[ref, entries] as const] : [];
    });
    if (
      options &&
      named.length > 0 &&
      !(Array.isArray(given) && orderedEntries.has(given)) &&
      options.some((option) => builtFrom<S>(option, rootSchema).length > 1)
    ) {
      // Keyed by the list they describe, so the entries given for the field's option replace its definition's, as for
      // any field. Entries a definition was merged under the option's with are that definition's still
      const sources = new Map<readonly unknown[] | undefined, readonly unknown[]>();
      if (Array.isArray(given) && !named.some(([, entries]) => entries === given)) {
        sources.set(writtenTrace<S>(schema, rootSchema)?.written, given);
      }
      for (const [ref, entries] of named) {
        const { graph, node } = parseSchemaGraph<S>(rootSchema).adopt({ [REF_KEY]: ref } as S);
        const written = writtenListOf<S>(graph, node, keyword);
        sources.set(written, sources.get(written) ?? entries);
      }
      const paired = pairedEntries<S>(options, sources, rootSchema);
      if (paired) {
        lists[keyword] = paired;
      }
    }
  }
  return lists;
}

/** Resolves the uiSchema for a schema as `resolveUiSchema()` does, from the one `ui:definitions` entry it is named by */
function resolveNamed<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  rawLocalUiSchema: UiSchema<T, S, F> | undefined,
  registry: Pick<Registry<T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'>,
  entriesOrdered?: boolean,
): UiSchema<T, S, F> {
  const ref = definitionRef(schema);
  const definitions = registry.uiSchemaDefinitions;
  const definitionUiSchema = ref && definitions ? definitions[ref] : undefined;

  // A uiSchema arrives from outside the type system, so a field's entry can be any value a caller put under its name.
  // Normalizing it here is what lets every field, widget and template treat its own uiSchema as an object
  const localUiSchema = isObject(rawLocalUiSchema) ? rawLocalUiSchema : undefined;

  let result: UiSchema<T, S, F>;
  if (!definitionUiSchema) {
    result = localUiSchema ?? {};
  } else {
    result = mergeDefinition(definitionUiSchema, localUiSchema ?? {});
  }

  // The same goes for `ui:options`: consumers spread it and use `in` on it, both of which assume an object
  if (UI_OPTIONS_KEY in result && !isObject(result[UI_OPTIONS_KEY])) {
    result = { ...result };
    delete result[UI_OPTIONS_KEY];
  }
  // Recorded last, on the object handed back, since the `ui:options` copy above drops a property that isn't enumerable
  const recorded = (resolved: UiSchema<T, S, F>) => {
    if (ref && definitionUiSchema) {
      recordDefinitionOrigin(resolved, ref, localUiSchema, definitionUiSchema);
    }
    return resolved;
  };

  // Walk oneOf/anyOf branches to populate uiSchema[keyword][i] so MultiSchemaField
  // can read dropdown option titles at the parent level.
  if (definitions) {
    const resolvedSchema =
      ref && stringKeyword(schema, REF_KEY) && !stringKeyword(schema, RJSF_REF_KEY)
        ? tryResolveOwnRef<S>(schema, registry.rootSchema)
        : schema;
    if (!resolvedSchema) {
      return recorded(result);
    }

    const offered = offeredOptions<S>(resolvedSchema, ref, registry.rootSchema);
    for (const keyword of [ONE_OF_KEY, ANY_OF_KEY] as const) {
      const schemaOptions = offered[keyword];
      if (schemaOptions) {
        const currentUiSchemaArray = (result as GenericObjectType)[keyword];
        const uiSchemaArray: UiSchema<T, S, F>[] = Array.isArray(currentUiSchemaArray) ? [...currentUiSchemaArray] : [];

        const optionRefs = schemaOptions.map((option) => {
          const named = definitionRefs(option).filter((optionRef) => Object.hasOwn(definitions, optionRef));
          return named.length > 0 ? named : undefined;
        });
        // Tracing reads the schema graph, so it is skipped where no option names a definition to merge
        const trace =
          entriesOrdered || !optionRefs.some(Boolean)
            ? undefined
            : writtenTrace<S>(resolvedSchema, registry.rootSchema);
        const indices = trace?.listed.options === schemaOptions ? trace.indices : undefined;
        // Options built from one written option, one with each option of another list, can name different definitions,
        // which one entry at the written option's index can't hold, so then each takes its own, in the order rendered
        const firstRefs: string[] = [];
        let isShared = false;
        indices?.forEach((at, i) => {
          if (at >= 0) {
            firstRefs[at] ??= String(optionRefs[i]);
            isShared ||= firstRefs[at] !== String(optionRefs[i]);
          }
        });
        const byRendered = isShared && !orderedEntries.has(currentUiSchemaArray as object);
        const entries = byRendered ? indices!.map((at) => uiSchemaArray[at]) : uiSchemaArray;
        let hasExpanded = byRendered;
        for (let i = 0; i < schemaOptions.length; i++) {
          const optionRef = optionRefs[i];
          const written = indices?.[i] ?? i;
          const at = byRendered ? i : written;
          const local = entries[at];
          // An entry merged already, as one resolved again below a named field is, keeps the origin recorded for it
          if (written >= 0 && optionRef && !(isObject(local) && UI_DEFINITION_ORIGIN_KEY in local)) {
            const described = undisputedDefinitions(definitions, definitionDisputes(schemaOptions[i]));
            entries[at] = optionRef.reduce<UiSchema<T, S, F>>((entry, name) => {
              const merged = mergeDefinition(described[name], entry || {});
              recordDefinitionOrigin(merged, name, entry, described[name]);
              return merged;
            }, local);
            hasExpanded = true;
          }
        }
        if (byRendered) {
          orderedEntries.add(entries);
        }

        if (hasExpanded) {
          // The caller's own uiSchema is copied, or it would hold the merged entries in place of the ones it gave the next
          // time it is resolved
          if (result === localUiSchema) {
            result = { ...result };
          }
          // A copy of entries the option shown beside the object recorded its own beside still pairs with them
          const fromOption = optionListEntries.get(currentUiSchemaArray as object);
          if (fromOption) {
            optionListEntries.set(entries, fromOption);
          }
          (result as GenericObjectType)[keyword] = entries;
        }
      }
    }
  }

  return recorded(result);
}

/** Merges the `ui:definitions` entry each `anyOf`/`oneOf` option's ref names under the option's uiSchema entry, where
 * `resolveUiSchema()` didn't merge one, and records its origin, as `resolveUiSchema()` does for an option the field's
 * schema offers. `resolveUiSchema()` reads the schema as it is written, so it doesn't reach the options a `then`/`else`
 * or a `dependencies` entry offers, which `retrieveSchema()` hoists to the field only where the data selects it, nor
 * any the field offers beside such a list or beside another list an `allOf` member offers. A `dependencies` entry's
 * `oneOf` one of whose options declares the entry's key isn't such a list, since the data picks the option
 * `retrieveSchema()` merges in, but a list one of those options offers is. The `anyOf`/`oneOf` field and the
 * `ui:required` walk call this, so they agree on the entry such an option has
 *
 * @param refs - The `ui:definitions` key each option's schema is named by, as `resolveUiSchema()` reads it, or the keys
 *   of one merged from options naming several, see `definitionRefs()`, if any
 * @param optionsUiSchema - The field's `uiSchema.anyOf`/`oneOf` entries, or `[]` where it gives none
 * @param registry - The registry containing `uiSchemaDefinitions`
 * @param [disputes] - Where each option's entries don't describe it, see `definitionDisputes()`, if any
 * @returns - `optionsUiSchema`, or a copy with the merged entries where there are any, which `renderedOptionsUiSchema()`
 *   hands back as they stand where `optionsUiSchema` is empty or one it returned reordered
 */
export function mergeOptionDefinitions<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  refs: readonly (string | readonly string[] | null | undefined)[],
  optionsUiSchema: UiSchema<T, S, F>[],
  registry: Pick<Registry<T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'>,
  disputes: readonly (readonly Dispute[] | undefined)[] = [],
): UiSchema<T, S, F>[] {
  const definitions = registry.uiSchemaDefinitions;
  let merged = optionsUiSchema;
  refs.forEach((names, i) => {
    const local: unknown = optionsUiSchema[i];
    const held = [names ?? []].flat().filter((ref) => definitions && Object.hasOwn(definitions, ref));
    if (held.length === 0 || (isObject(local) && UI_DEFINITION_ORIGIN_KEY in local)) {
      return;
    }
    if (merged === optionsUiSchema) {
      merged = [...optionsUiSchema];
    }
    const disputed = disputes[i] ?? [];
    const read =
      disputed.length > 0 && definitions
        ? { ...registry, uiSchemaDefinitions: undisputedDefinitions(definitions, disputed) }
        : registry;
    merged[i] = held.reduce(
      (entry, ref) => resolveNamed<T, S, F>(namedSchema<S>(ref), entry, read),
      optionsUiSchema[i],
    );
  });
  // Entries built from none follow `refs`, the options as rendered, as do those merged into entries ordered so
  if (merged !== optionsUiSchema && (optionsUiSchema.length === 0 || orderedEntries.has(optionsUiSchema))) {
    orderedEntries.add(merged);
  }
  return merged;
}
