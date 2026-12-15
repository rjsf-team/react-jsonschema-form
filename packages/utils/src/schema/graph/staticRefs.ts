import {
  ALL_OF_KEY,
  DEFINITIONS_KEY,
  ID_KEY,
  JSON_SCHEMA_DRAFT_2019_09,
  JSON_SCHEMA_DRAFT_2020_12,
  REF_KEY,
  SCHEMA_KEY,
} from '../../constants.ts';
import isObject, { isSchemaObject } from '../../isObject.ts';
import { decodeFragment, escapeToken, keywordShape, normalizeUri, resolveUri, unescapeToken } from '../../schemaUri.ts';
import type { GenericObjectType, StrictRJSFSchema } from '../../types.ts';

const ANCHOR_KEY = '$anchor';
const DEFS_KEY = '$defs';
const DYNAMIC_ANCHOR_KEY = '$dynamicAnchor';
const DYNAMIC_REF_KEY = '$dynamicRef';
const RECURSIVE_ANCHOR_KEY = '$recursiveAnchor';
const RECURSIVE_REF_KEY = '$recursiveRef';

/** The name a `$recursiveAnchor` is bound under, which no `$dynamicAnchor` can take */
const RECURSIVE = '';

/** The text a reference `withStaticRefs()` rewrote was written as, see `writtenRef()` */
export const WRITTEN_REF_KEY = Symbol('__rjsf_written_ref');

/** Returns the reference `raw` holds as the root wrote it, which is what `ui:definitions` names its target by: the
 * `$ref` itself, or for one `withStaticRefs()` rewrote, the text it replaced. The text describes the `$ref` beside it,
 * so a copy that drops the `$ref` and keeps the marker, as a spread does, holds none.
 *
 * @param raw - The schema
 * @returns - The reference, or undefined for a schema holding no `$ref`
 */
export function writtenRef(raw: unknown): string | undefined {
  const ref = stringOf(raw, REF_KEY);
  const written: unknown = ref === undefined ? undefined : Reflect.get(Object(raw), WRITTEN_REF_KEY);
  return typeof written === 'string' ? written : ref;
}

/** A schema resource: the root, or a subschema whose `$id` gives it a URI of its own */
interface Resource {
  readonly uri: string;
  /** What a reference holding only a fragment resolves against, and its key in `StaticRefs.resources` */
  readonly here: string;
  readonly key: string;
  /** Where the resource starts, as a JSON pointer from the root */
  readonly pointer: string;
  readonly outer?: Resource;
  /** Where each `$anchor` of the resource is, by name */
  readonly anchors: Map<string, string>;
  /** Where each `$dynamicAnchor` of the resource is, by name, and its root under `RECURSIVE` when it is a
   * `$recursiveAnchor`
   */
  readonly dynamic: Map<string, string>;
}

interface Place {
  readonly raw: object;
  readonly resource: Resource;
  /** Whether the root holds the subschema where no keyword holds one, so only a reference reaches it */
  readonly detached: boolean;
  readonly children: string[];
}

interface Target {
  readonly pointer: string;
  readonly resource: Resource;
  /** The anchor name the reference named its target by, if it named it by one */
  readonly anchor?: string;
}

/** What each dynamic anchor name is bound to: its anchor in the outermost resource declaring it on the way to a
 * subschema
 */
type Bindings = ReadonlyMap<string, Target>;

interface Reference {
  readonly text: string;
  readonly target?: Target;
  /** The name the reference is resolved by the bindings of, for one that is */
  readonly bound?: string;
}

interface Copy {
  readonly name: string;
  readonly pointer: string;
  readonly state: Bindings;
}

/** Where a subschema stands in the walk `StaticRefs.readsAll()` makes of what reaches what */
interface Visit {
  readonly at: string;
  readonly order: number;
  low: number;
  open: boolean;
  step: number;
  /** The names the references of the subschema itself are resolved by the bindings of */
  readonly own: readonly string[];
  /** Where the subschemas it holds and the ones its references can resolve to are */
  readonly next: readonly string[];
}

const UNBOUND: Bindings = new Map();
const UNREAD: ReadonlySet<string> = new Set();

/** The most copies a rewrite makes before it throws. Each anchor name that two schemas on one path bind doubles the
 * copies, so a schema past it fails fast where it would otherwise freeze the page.
 * @testSeam Exported for utils' own tests, which check the error names it
 */
export const MAX_STATIC_COPIES = 10_000;

/** Returns the string `raw` holds under `key`. A root can be anything a caller passes as one, so it is boxed */
function stringOf(raw: unknown, key: string): string | undefined {
  const value: unknown = Reflect.get(Object(raw), key);
  return typeof value === 'string' ? value : undefined;
}

/** Returns the JSON pointer `pointer` as the fragment of a `$ref`, where a `%` starts an escape and a `#` the fragment */
function fragmentOf(pointer: string): string {
  return `#${pointer.replace(/[%#]/g, encodeURIComponent)}`;
}

function valueAt(root: unknown, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .reduce<unknown>((value, token) => Reflect.get(Object(value), unescapeToken(token)), root);
}

/** Returns what the keyword `key` holds with each subschema in it replaced by what `each` returns for it */
function mapSubschemas(
  key: string,
  value: unknown,
  pointer: string,
  each: (sub: unknown, at: string) => unknown,
): unknown {
  const shape = keywordShape(key, value);
  if (shape === undefined) {
    return value;
  }
  const at = `${pointer}/${escapeToken(key)}`;
  if (shape === 'single') {
    return each(value, at);
  }
  if (Array.isArray(value)) {
    return value.map((sub: unknown, index) => each(sub, `${at}/${index}`));
  }
  return Object.fromEntries(
    Object.entries<unknown>(Object(value)).map(([name, sub]) => [name, each(sub, `${at}/${escapeToken(name)}`)]),
  );
}

function restrict(state: Bindings, names: ReadonlySet<string>): Bindings {
  return new Map([...state].filter(([name]) => names.has(name)));
}

function keyOf(state: Bindings): string {
  return [...state]
    .map(([name, { pointer }]) => `${name}=${pointer}`)
    .sort()
    .join(';');
}

/** Returns the reference keywords a root reads by the path a subschema is reached through: `$dynamicRef` under the
 * draft that defines it, `$recursiveRef` under the one that defines that, and both under a root declaring no `$schema`,
 * whose draft is the validator's to pick
 *
 * @param root - The root schema
 * @returns - The keywords, none for a root of any other draft
 */
export function dynamicRefKeys(root: unknown): readonly string[] {
  const dialect = stringOf(root, SCHEMA_KEY)?.replace(/#$/, '');
  return [
    ...(dialect === undefined || dialect === JSON_SCHEMA_DRAFT_2020_12 ? [DYNAMIC_REF_KEY] : []),
    ...(dialect === undefined || dialect === JSON_SCHEMA_DRAFT_2019_09 ? [RECURSIVE_REF_KEY] : []),
  ];
}

/** The rewrite behind each schema `withStaticRefs()` returned, for a schema from outside it to be read by */
const behind = new WeakMap<object, StaticRefs>();

class StaticRefs {
  private readonly root: object;
  private readonly top: Resource;
  /** Whether the root names its draft, which makes an `$id` beside a `$ref` start a resource, as in the schema graph */
  private readonly later: boolean;
  private readonly refKeys: readonly string[];
  private readonly dropped: ReadonlySet<string>;
  private readonly droppedInside: ReadonlySet<string>;
  private readonly droppedFromCopies: ReadonlySet<string>;
  private readonly places = new Map<string, Place>();
  private readonly resources = new Map<string, Resource>();
  /** The names two or more resources declare. One a single resource declares names one place whatever the path */
  private readonly tracked = new Set<string>();
  private readonly lexical = new Map<Resource, Bindings>();
  private readonly reads = new Map<string, ReadonlySet<string>>();
  private readonly copied = new Map<string, string>();
  private readonly copies: Copy[] = [];
  /** Whether the rewrite is handed out, after which it takes no further copy */
  private sealed = false;
  /** What is read in place of a schema or of a list of them: for one the root holds as written, the copy made where
   * the root first holds it, and for any other, what `read()` made of it
   */
  readonly inPlace = new WeakMap<object, object>();

  constructor(root: object) {
    const dynamic = dynamicRefKeys(root);
    this.root = root;
    this.later = stringOf(root, SCHEMA_KEY) !== undefined;
    this.top = this.startResource(stringOf(root, ID_KEY) ?? '', '');
    this.refKeys = [REF_KEY, ...dynamic];
    this.dropped = new Set([
      ANCHOR_KEY,
      ...(dynamic.includes(DYNAMIC_REF_KEY) ? [DYNAMIC_ANCHOR_KEY] : []),
      ...(dynamic.includes(RECURSIVE_REF_KEY) ? [RECURSIVE_ANCHOR_KEY] : []),
    ]);
    this.droppedInside = new Set([...this.dropped, ID_KEY, SCHEMA_KEY]);
    // No reference names a subschema inside a copy, so a copy holds none of the definitions of what it copies
    this.droppedFromCopies = new Set([...this.droppedInside, DEFS_KEY, DEFINITIONS_KEY]);
    this.index(root, '', this.top, false, new Set());
    // A reference can name a subschema no keyword holds, which holds references of its own
    for (const place of this.places.values()) {
      for (const { target } of this.refsOf(place)) {
        if (target !== undefined && !this.places.has(target.pointer)) {
          this.index(valueAt(root, target.pointer), target.pointer, target.resource, true, new Set());
        }
      }
    }
    const declared = new Map<string, Set<Resource>>();
    for (const { resource } of this.places.values()) {
      for (const name of resource.dynamic.keys()) {
        declared.set(name, (declared.get(name) ?? new Set()).add(resource));
      }
    }
    for (const [name, resources] of declared) {
      if (resources.size > 1) {
        this.tracked.add(name);
      }
    }
    const out = this.rewritten();
    this.inPlace.set(root, out);
    behind.set(out, this);
    this.sealed = true;
  }

  private rewritten(): object {
    const out: object = Object(this.copy('', UNBOUND, false));
    const hoisted: GenericObjectType = {};
    // Copying one subschema can call for copies of others, which join the list as it is read
    for (const { name, pointer, state } of this.copies) {
      hoisted[name] = this.copy(pointer, state, true);
    }
    const defs: unknown = Reflect.get(out, DEFS_KEY);
    return this.copies.length === 0 ? out : { ...out, [DEFS_KEY]: { ...Object(defs), ...hoisted } };
  }

  private index(raw: unknown, pointer: string, outer: Resource, detached: boolean, ancestors: Set<object>): void {
    // An object holding itself has no finite copy, so it stays the data it is copied as
    if (!isObject(raw) || ancestors.has(raw)) {
      return;
    }
    const resource = this.resourceOf(raw, pointer, outer);
    const place: Place = { raw, resource, detached, children: [] };
    this.places.set(pointer, place);
    for (const [key, anchors] of [
      [ANCHOR_KEY, resource.anchors],
      [DYNAMIC_ANCHOR_KEY, resource.dynamic],
    ] as const) {
      const name = this.dropped.has(key) ? stringOf(raw, key) : undefined;
      if (name !== undefined && !anchors.has(name)) {
        anchors.set(name, pointer);
      }
    }
    if (this.dropped.has(RECURSIVE_ANCHOR_KEY) && resource.pointer === pointer && raw[RECURSIVE_ANCHOR_KEY] === true) {
      resource.dynamic.set(RECURSIVE, pointer);
    }
    ancestors.add(raw);
    for (const [key, value] of Object.entries(raw)) {
      mapSubschemas(key, value, pointer, (sub, at) => {
        place.children.push(at);
        this.index(sub, at, resource, detached, ancestors);
      });
    }
    ancestors.delete(raw);
  }

  private startResource(id: string, pointer: string, outer?: Resource): Resource {
    const uri = resolveUri(outer?.uri ?? '', id).split('#')[0];
    const here = resolveUri(uri, '#').slice(0, -1);
    const key = normalizeUri(uri);
    const resource: Resource = {
      uri,
      here,
      key: normalizeUri(here),
      pointer,
      outer,
      anchors: new Map(),
      dynamic: new Map(),
    };
    // The first subschema declaring an `$id` keeps the resource, as the schema graph keeps it
    if (!this.resources.has(key)) {
      this.resources.set(key, resource);
    }
    return resource;
  }

  /** Returns the resource of the subschema `raw` held in `outer`: one of its own for an `$id` that starts one by the
   * rule of the schema graph, which every other reader of the root resolves a reference by
   */
  private resourceOf(raw: object, pointer: string, outer: Resource): Resource {
    const id = stringOf(raw, ID_KEY);
    const starts =
      pointer !== '' && id !== undefined && !id.startsWith('#') && (this.later || stringOf(raw, REF_KEY) === undefined);
    return starts ? this.startResource(id, pointer, outer) : outer;
  }

  /** Returns what the reference `ref` written in `from` names, read as the schema graph reads one: a trailing `/` also
   * names the `$id` without it, the fragment `/` names the resource itself, and an empty reference with no base to
   * resolve it against names nothing
   */
  private resolve(ref: string, from: Resource): Target | undefined {
    // A fragment is read as the URL parser reads it, which percent-encodes only what `decodeFragment()` decodes back,
    // unless a space or control character the parser strips is in it
    const local = /^#[!-\u{10FFFF}]*$/u.test(ref);
    const absolute = local ? `${from.here}${ref}` : resolveUri(from.uri, ref);
    const [uri, ...fragment] = absolute.split('#');
    const key = local ? from.key : normalizeUri(uri);
    const named = this.resources.get(key) ?? (key.endsWith('/') ? this.resources.get(key.slice(0, -1)) : undefined);
    const name = decodeFragment(fragment.join('#'));
    if (absolute === '' || named === undefined || name === undefined) {
      return undefined;
    }
    const isPointer = name === '' || name.startsWith('/');
    const pointer = isPointer
      ? `${named.pointer}${name === '/' ? '' : name}`
      : (named.anchors.get(name) ?? named.dynamic.get(name));
    if (pointer === undefined) {
      return undefined;
    }
    const resource = this.places.get(pointer)?.resource ?? named;
    return isPointer ? { pointer, resource } : { pointer, resource, anchor: name };
  }

  private refsOf({ raw, resource }: Place): Reference[] {
    return this.refKeys.flatMap((key) => {
      const text = stringOf(raw, key);
      if (text === undefined) {
        return [];
      }
      const target = this.resolve(text, resource);
      const name = key === RECURSIVE_REF_KEY ? RECURSIVE : target?.anchor;
      if (key === REF_KEY || target === undefined || name === undefined) {
        return [{ text, target }];
      }
      // Only a reference whose own resource declares the anchor it names is resolved by the path
      const bookends = target.resource.dynamic.get(name) === target.pointer;
      return [{ text, target, bound: bookends && this.tracked.has(name) ? name : undefined }];
    });
  }

  private bind(state: Bindings, resource: Resource): Bindings {
    const added = [...resource.dynamic]
      .filter(([name]) => this.tracked.has(name) && !state.has(name))
      .map(([name, pointer]): [string, Target] => [name, { pointer, resource }]);
    return added.length === 0 ? state : new Map([...state, ...added]);
  }

  private lexicalOf(resource: Resource): Bindings {
    const known = this.lexical.get(resource);
    if (known !== undefined) {
      return known;
    }
    const state = this.bind(resource.outer === undefined ? UNBOUND : this.lexicalOf(resource.outer), resource);
    this.lexical.set(resource, state);
    return state;
  }

  /** The names whose binding decides what a reference at or reached from the subschema at `pointer` resolves to */
  private readsOf(pointer: string): ReadonlySet<string> {
    return this.reads.get(pointer) ?? this.readsAll(pointer);
  }

  /** Records `readsOf()` for every subschema in one walk, and returns it for the one at `pointer`. The subschemas that reach each other read the same names, so
   * each such group (a strongly connected component, found by Tarjan's algorithm) is joined once, after the groups it
   * reaches, and every subschema is walked once rather than once for each reference reaching it.
   */
  private readsAll(pointer: string): ReadonlySet<string> {
    let found = UNREAD;
    const visits = new Map<string, Visit>();
    const open: Visit[] = [];
    const walk: Visit[] = [];
    const visit = (at: string, place: Place): void => {
      const own: string[] = [];
      const next = [...place.children];
      for (const { target, bound } of this.refsOf(place)) {
        if (bound !== undefined) {
          own.push(bound);
          for (const resource of this.resources.values()) {
            next.push(resource.dynamic.get(bound) ?? at);
          }
        } else if (target !== undefined) {
          next.push(target.pointer);
        }
      }
      const entry: Visit = { at, order: visits.size, low: visits.size, open: true, step: 0, own, next };
      visits.set(at, entry);
      open.push(entry);
      walk.push(entry);
    };
    /** Leaves the subschema `done` has walked everything from, and once it is the first of its group to be entered,
     * records what the group reads
     */
    const close = (done: Visit): void => {
      const parent = walk.at(-1);
      if (parent !== undefined) {
        parent.low = Math.min(parent.low, done.low);
      }
      if (done.low === done.order) {
        const group = open.splice(open.lastIndexOf(done));
        const names = new Set<string>();
        for (const entry of group) {
          entry.open = false;
          entry.own.forEach((name) => names.add(name));
          entry.next.forEach((reached) => this.reads.get(reached)?.forEach((name) => names.add(name)));
        }
        for (const { at: member } of group) {
          this.reads.set(member, names);
          found = member === pointer ? names : found;
        }
      }
    };
    for (const [start, place] of this.places) {
      if (!visits.has(start)) {
        visit(start, place);
      }
      for (let top = walk.at(-1); top !== undefined; top = walk.at(-1)) {
        const at = top.next.at(top.step);
        top.step += 1;
        if (at === undefined) {
          walk.pop();
          close(top);
        } else {
          const seen = visits.get(at);
          const reached = this.places.get(at);
          if (seen === undefined && reached !== undefined) {
            visit(at, reached);
          } else if (seen?.open === true) {
            top.low = Math.min(top.low, seen.order);
          }
        }
      }
    }
    return found;
  }

  /** Returns where the copy of the subschema at `pointer` reached under `state` is: where the root holds it, when the
   * references inside it resolve there as they do reached this way, and otherwise in a copy of its own
   */
  private locate({ pointer }: Target, state: Bindings): string | undefined {
    const place = this.places.get(pointer);
    // With no name bound two ways, every reference resolves where the root holds it, whatever the path
    if (place === undefined || (this.tracked.size === 0 && !place.detached)) {
      return pointer;
    }
    const names = this.readsOf(pointer);
    const entered = restrict(this.bind(state, place.resource), names);
    const key = keyOf(entered);
    if (!place.detached && key === keyOf(restrict(this.lexicalOf(place.resource), names))) {
      return pointer;
    }
    const memo = `${pointer}|${key}`;
    const known = this.copied.get(memo);
    if (known !== undefined || this.sealed) {
      return known;
    }
    if (this.copies.length === MAX_STATIC_COPIES) {
      throw new Error(this.tooManyCopies());
    }
    let name = `__rjsf_static_${this.copies.length + 1}`;
    while (name in Object(Reflect.get(this.root, DEFS_KEY))) {
      name = `_${name}`;
    }
    const at = `/${DEFS_KEY}/${name}`;
    this.copied.set(memo, at);
    this.copies.push({ name, pointer, state: entered });
    return at;
  }

  private tooManyCopies(): string {
    const names = new Set(this.copies.flatMap(({ state }) => [...state.keys()]));
    // One `$recursiveAnchor` doubles them once at most, so only a `$dynamicAnchor` can take them past the cap
    const named = [...names]
      .filter((name) => name !== RECURSIVE)
      .map((name) => `"${name}"`)
      .join(', ');
    return `Reading the schema's $dynamicRef and $recursiveRef as $refs takes more than ${MAX_STATIC_COPIES} copies of its subschemas: the copies double with each of the anchors ${named} that two schemas on one path bind`;
  }

  private copy(pointer: string, state: Bindings, hoisted: boolean, value?: unknown): unknown {
    const place = this.places.get(pointer);
    if (place === undefined) {
      return value;
    }
    const { raw, resource } = place;
    const startsResource = resource.pointer === pointer;
    const entered = startsResource ? this.bind(state, resource) : state;
    const inner = pointer === '' ? this.dropped : this.droppedInside;
    const left = hoisted ? this.droppedFromCopies : inner;
    const out = this.withRefs(place, entered, left, (key, held) => {
      const copied = mapSubschemas(key, held, pointer, (sub, at) => this.copy(at, entered, hoisted, sub));
      if (!hoisted && Array.isArray(held) && !this.inPlace.has(held)) {
        this.inPlace.set(held, Object(copied));
      }
      return copied;
    });
    // A subschema the root holds at two places is read as the copy at the first, where the schema graph finds it
    if (!hoisted && !this.inPlace.has(raw)) {
      this.inPlace.set(raw, out);
    }
    this.inPlace.set(out, out);
    return out;
  }

  /** Returns what is read in place of `raw`. A schema the root holds nowhere is read as one written at the root: a
   * reference in it that names its target by anything but a pointer from the root, which the rewrite keeps no `$id`
   * or anchor for, is the pointer to that target, and a schema holding no such reference is read as it is.
   */
  read(raw: unknown): unknown {
    if (!isObject(raw)) {
      return raw;
    }
    const known = this.inPlace.get(raw);
    if (known !== undefined) {
      return known;
    }
    // Recorded first, so that a schema holding itself is not read forever
    this.inPlace.set(raw, raw);
    let same = this.refKeys.every((key) => {
      const text = stringOf(raw, key);
      return text === undefined || (key === REF_KEY && /^#(\/|$)/.test(text));
    });
    const place: Place = { raw, resource: this.top, detached: true, children: [] };
    const out = this.withRefs(place, this.lexicalOf(this.top), this.dropped, (key, held) =>
      mapSubschemas(key, held, '', (sub) => {
        const read = this.read(sub);
        same &&= read === sub;
        return read;
      }),
    );
    if (same) {
      return raw;
    }
    this.inPlace.set(raw, out);
    this.inPlace.set(out, out);
    return out;
  }

  /** Returns the subschema of `place` without the keywords `left` names, with each reference in it a `$ref` to where
   * its target is under `state`, and what `each` returns for what its other keywords hold
   */
  private withRefs(
    place: Place,
    state: Bindings,
    left: ReadonlySet<string>,
    each: (key: string, held: unknown) => unknown,
  ): GenericObjectType {
    const { raw, resource } = place;
    const written = this.refsOf(place);
    const refs = written.map(({ text, target, bound }) => {
      const resolved = (bound === undefined ? undefined : state.get(bound)) ?? target;
      const at = resolved === undefined ? undefined : this.locate(resolved, state);
      return at === undefined ? resolveUri(resource.uri, text) : fragmentOf(at);
    });
    const out: GenericObjectType = {};
    for (const [key, held] of Object.entries(raw)) {
      if (this.refKeys.includes(key) && typeof held === 'string') {
        [out[REF_KEY]] = refs;
      } else if (!left.has(key)) {
        out[key] = each(key, held);
      }
    }
    if (written.length > 0) {
      Reflect.set(out, WRITTEN_REF_KEY, written[0].text);
    }
    if (refs.length > 1) {
      const members: unknown = out[ALL_OF_KEY];
      out[ALL_OF_KEY] = [
        ...(Array.isArray(members) ? members : []),
        ...refs.slice(1).map((ref) => ({ [REF_KEY]: ref })),
      ];
    }
    return out;
  }
}

const rewrites = new WeakMap<object, StaticRefs>();

/** Returns the rewrite of `root`, which is made once for a root */
function rewriteOf(root: object): StaticRefs {
  let rewrite = rewrites.get(root);
  if (rewrite === undefined) {
    rewrite = new StaticRefs(root);
    rewrites.set(root, rewrite);
  }
  return rewrite;
}

function isSchemaList<S extends StrictRJSFSchema>(value: unknown): value is S[] {
  return Array.isArray(value);
}

/** Returns what is read in place of `schema` under the rewrite of `root`: for `root` or a subschema of it, the
 * subschema the rewrite holds at the same place, and for any other schema, the schema read as one written at the root,
 * see `StaticRefs.read()`. The rewrite is made once for a root, so every call returns the same schema.
 *
 * @param schema - The schema
 * @param root - The root schema, one whose `dynamicRefKeys()` it holds one of
 * @returns - The schema to read in its place, which is `schema` itself for one from outside that needs no rewriting
 */
export function staticCounterpart<S extends StrictRJSFSchema>(schema: S, root: S): S {
  const found = rewriteOf(root).read(schema);
  return isSchemaObject<S>(found) ? found : schema;
}

/** Returns what the schema graph of `readRoot` reads in place of `schema`, one from outside it: for a root
 * `withStaticRefs()` returned, the schema as `staticCounterpart()` reads one the root as written holds nowhere, and
 * for any other root, `schema` itself
 *
 * @param schema - The schema from outside the root
 * @param readRoot - The root schema a graph is parsed from
 * @returns - The schema to read in its place
 */
export function readFromOutside<S extends StrictRJSFSchema>(schema: S, readRoot: S): S {
  const found = behind.get(readRoot)?.read(schema);
  return isSchemaObject<S>(found) ? found : schema;
}

/** Returns the list the rewrite of `root` holds where `root` holds the list `schemas`, such as the options of an
 * `anyOf`. A list `root` holds nowhere is returned with each of its schemas replaced by its `staticCounterpart()`, or
 * as it is where that replaces none.
 *
 * @param schemas - The list of schemas
 * @param root - The root schema, one whose `dynamicRefKeys()` it holds one of
 * @returns - The list to read in its place
 */
export function staticCounterparts<S extends StrictRJSFSchema>(schemas: S[], root: S): S[] {
  const found = rewriteOf(root).inPlace.get(schemas);
  if (isSchemaList<S>(found)) {
    return found;
  }
  const read = schemas.map((schema) => staticCounterpart<S>(schema, root));
  return read.every((schema, index) => schema === schemas[index]) ? schemas : read;
}

/** Returns a schema that means what `root` means in which every `$dynamicRef` and `$recursiveRef` is a `$ref`, so that
 * nothing reading it has to know the path a subschema was reached through. A subschema is copied, under the root's
 * `$defs`, only for a path on which a reference inside it resolves differently than where the root holds it. Every
 * reference is a JSON pointer from the root, so no subschema but the root keeps its `$id`, and none keeps an anchor.
 *
 * @param root - The root schema, one whose `dynamicRefKeys()` it holds one of
 * @returns - The schema with only `$ref`s, the same one for every call
 */
export default function withStaticRefs<S extends StrictRJSFSchema>(root: S): S {
  return staticCounterpart<S>(root, root);
}
