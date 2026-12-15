import {
  ADDITIONAL_PROPERTY_FLAG,
  ALL_OF_KEY,
  DEFAULT_KEY,
  DEFINITIONS_KEY,
  GUESSED_TYPE_FLAG,
  ID_KEY,
  JSON_SCHEMA_DRAFT_2019_09,
  JSON_SCHEMA_DRAFT_2020_12,
  EXTRA_KEY_OPTION_KEY,
  EXTRA_KEYS_ELSEWHERE_FLAG,
  OPTION_VALUES_FLAG,
  PINNED_TYPE_FLAG,
  REF_KEY,
  RJSF_REF_KEY,
  SCHEMA_KEY,
} from '../../constants.ts';
import isObject, { isSchemaObject } from '../../isObject.ts';
import {
  DECLARED_ABOVE_KEY,
  DISPUTED_KEY,
  JOINED_SCHEMAS_KEY,
  MERGED_REFS_KEY,
  OPTION_SOURCES_KEY,
  REF_PAIR_KEY,
} from '../../schemaMarkers.ts';
import {
  decodeFragment,
  escapeToken,
  isSubschemaKeyword,
  keywordShape,
  normalizeUri,
  resolveUri,
  unescapeToken,
} from '../../schemaUri.ts';
import type { RJSFSchema, StrictRJSFSchema } from '../../types.ts';
import { schemaFrom } from './schemaFrom.ts';
import { dynamicRefKeys, readFromOutside, WRITTEN_REF_KEY } from './staticRefs.ts';

/** A subschema's handle in a `SchemaGraph`. Plans, ref paths and provenance compare subschemas by it, so two spellings
 * of a `$ref` that reach the same subschema are one target.
 */
export type NodeId = number;

/** A boolean subschema. Booleans have no identity of their own, so each location holding one is a node of its own */
interface BooleanNode {
  readonly kind: 'boolean';
  readonly id: NodeId;
  readonly pointer: string;
  readonly value: boolean;
}

/** Why a `$ref` resolves to no subschema: `unknown-resource` for one naming a schema the root doesn't hold, which only the
 * validator may have been given, and `dangling` for one naming nothing in a schema the root does hold
 */
type InvalidReason = 'dangling' | 'unknown-resource' | 'circular-alias';

/** What a `$ref` that resolves to no subschema points at: `message` is the error whatever enters the reference
 * throws
 */
interface InvalidNode {
  readonly kind: 'invalid';
  readonly id: NodeId;
  readonly pointer: string;
  readonly ref: string;
  readonly reason: InvalidReason;
  readonly message: string;
  /** The node the `$ref` itself names, where it is the chain of `$ref`s from there that loops or ends at nothing */
  readonly target?: NodeId;
}

/** An object subschema. `raw` is the subschema itself, never a copy; the nodes its subschema-valued keywords parsed to
 * are looked up through `SchemaGraph.child()` and `SchemaGraph.subschemas()`.
 */
export interface ObjectNode<S extends StrictRJSFSchema = RJSFSchema> {
  readonly kind: 'schema';
  readonly id: NodeId;
  /** Where the subschema was first found: a JSON pointer into the graph's `rawRoot`, or one under `EXTERNAL_POINTER`
   * for a schema `adoptSchema()` parsed from outside the root
   */
  readonly pointer: string;
  /** The base URI `$ref`s inside the subschema resolve against */
  readonly baseUri: string;
  /** The base URI of the subschema holding this one, which its own `$id` resolves against: one object reached in two
   * resources is a node in each, since its `$ref`s resolve against each
   */
  readonly outerBase: string;
  readonly raw: S;
  /** Whether the subschema is a `$ref` and nothing that changes what it resolves to */
  readonly pureRef: boolean;
  /** The node the `$ref` resolves to, which is an `InvalidNode` when it resolves to nothing */
  readonly ref?: NodeId;
  /** Where the subschema the `$ref` resolves to sits: the place the `$ref` names, which is that node's `pointer` unless
   * the root holds the subschema in several places
   */
  readonly refPointer?: string;
  /** For a `$ref` that resolves with keywords beside it other than annotations: the node it reads as, the `allOf` of
   * those keywords and of the `$ref` alone, as JSON Schema applies a `$ref` beside other keywords rather than replacing
   * them. Annotations alone stay beside the `$ref` and override the target's own.
   */
  readonly conjunction?: NodeId;
  /** On the node `conjunction` names, the node it is the conjunction of: its `allOf` is how JSON Schema reads keywords
   * beside a `$ref`, rather than one a schema declares, so it is merged whatever merges a declared `allOf`
   */
  readonly conjunctionOf?: NodeId;
}

export type SchemaNode<S extends StrictRJSFSchema = RJSFSchema> = BooleanNode | InvalidNode | ObjectNode<S>;

/** A root schema parsed once into nodes, one per subschema. Nothing in it changes after the parse. */
export interface SchemaGraph<S extends StrictRJSFSchema = RJSFSchema> {
  /** The root the graph was parsed from; every pointer is a pointer into it */
  readonly rawRoot: S;
  readonly root: NodeId;
  /** Whether the root holds a `$dynamicRef` or `$recursiveRef` its draft defines, which the graph resolves nothing by:
   * `readRootSchema()` returns the schema to parse in its place
   */
  readonly holdsDynamicRef: boolean;
  /** The graph this one extends with a schema from outside the root, for a graph `adoptSchema()` returned */
  readonly base?: SchemaGraph<S>;
  /** Whether the root declares draft 2019-09 or 2020-12, under which an `$id` beside a `$ref` starts a resource and
   * `$defs` holds definitions
   */
  readonly laterDialect: boolean;
  /** How many nodes the graph holds: every id from 0 below it names one */
  readonly size: number;
  node(id: NodeId): SchemaNode<S>;
  /** The node first found at `pointer`, if one was */
  byPointer(pointer: string): NodeId | undefined;
  /** The node the subschema `keyword` holds in the object node `id` parsed to, or the one it holds under `key` for a
   * keyword holding a map or list of subschemas; undefined where it holds no subschema there
   */
  child(id: NodeId, keyword: string, key?: string): NodeId | undefined;
  /** The nodes of the subschemas the map or list `keyword` holds in the object node `id`, by key, in the order they
   * are written; a value that is not a subschema is left out
   */
  subschemas(id: NodeId, keyword: string): [string, NodeId][];
  /** The node parsed from the object subschema `raw` under the base URI `outerBase`, if one was, or else the node first
   * parsed from it
   */
  byObject(raw: object, outerBase?: string): NodeId | undefined;
  /** Whether the root graph reached the object node `id` in two or more places, as a root holding one object twice
   * does; a graph extending it answers only for the schemas it parsed itself
   */
  isShared(id: NodeId): boolean;
  /** Returns the node `raw` parsed to, parsing a schema from outside the root into a graph that extends this one with
   * it, once per content and base. A call root such as the `{ allOf: [property, ...patterns] }` a caller builds, or an
   * option spread over its parent, is such a schema: its `$ref`s resolve against the root like any other, or against
   * `outerBase` where it is given. A schema holding what one adopted before holds, as a call root a caller builds anew
   * for every call does, is that one's node, so the plans and views made for one are made for the other, and neither may
   * change once adopted.
   */
  adopt(raw: S, outerBase?: string): AdoptedSchema<S>;
  /** Returns the node `raw` parsed to, `raw` being a copy a caller made of the schema `of` stands for, such as a spread
   * of it with a keyword of its own made on every render: a copy whose keywords are those of the last copy adopted for
   * `of` is not parsed again, so the plans made for one are made for the other. The copy is parsed where the node
   * `copied` it copies sits, so its `$ref`s resolve against the resource that node is in.
   */
  adoptCopy(raw: S, of: object, copied: NodeId): AdoptedSchema<S>;
}

/** A schema's node and the graph holding it: the graph `adopt()` was called on when the schema was parsed with it, or
 * the one extending it with the schema
 */
export interface AdoptedSchema<S extends StrictRJSFSchema = RJSFSchema> {
  readonly graph: SchemaGraph<S>;
  readonly node: NodeId;
}

/** Where the nodes `adoptSchema()` parses from outside the root are placed. It is not a JSON pointer, which starts
 * with a `/` or is empty, so it never names a location in the root.
 * @testSeam Exported for utils' own tests
 */
export const EXTERNAL_POINTER = '~external';

/** The pointer token the nodes `addConjunction()` adds are placed under. JSON pointer escaping only puts a `~` before a
 * `0` or a `1`, so no location in the root has it.
 */
const CONJUNCTION_TOKEN = '~conjunction';

/** Returns whether the node `pointer` names a location in the graph's `rawRoot`, which the nodes parsed from outside
 * it and those of the `allOf` a chained `$ref` is read as do not
 *
 * @param pointer - The pointer of a node
 * @returns - Whether the pointer names a location in the root
 */
export function isRootPointer(pointer: string): boolean {
  return !pointer.startsWith(EXTERNAL_POINTER) && !pointer.includes(`/${CONJUNCTION_TOKEN}`);
}

/** The keywords that say nothing a value has to meet: those that identify a schema or hold definitions for others, and
 * the annotations, which beside a `$ref` override the target's rather than combining with them. A `$ref` beside
 * nothing else has nothing to be the `allOf` of.
 */
const NON_CONSTRAINING_KEYS = new Set([
  REF_KEY,
  ID_KEY,
  '$anchor',
  DEFINITIONS_KEY,
  '$defs',
  SCHEMA_KEY,
  '$comment',
  'title',
  'description',
  DEFAULT_KEY,
  'examples',
  'deprecated',
  'readOnly',
  'writeOnly',
]);

/** The keywords that can stand beside a `$ref` without changing what it resolves to, for the recursion rule to read it
 * as its target: every keyword that says nothing a value has to meet but `$id`, which moves the base the `$ref`
 * resolves against
 */
const PURE_REF_KEYS = new Set([...NON_CONSTRAINING_KEYS].filter((key) => key !== ID_KEY));

/** Returns the pointer to the subschema the subschema at `pointer` holds at the unescaped pointer `tokens` */
export function childPointer(pointer: string, tokens: readonly string[]): string {
  return `${pointer}/${tokens.map(escapeToken).join('/')}`;
}

/** The key a resource is registered and looked up under: its URI without the fragment, normalized */
function resourceKey(uri: string): string {
  return normalizeUri(uri.split('#')[0]);
}

/** Returns the string a schema holds under `key`, or `undefined` where it holds none */
export function stringKeyword(raw: unknown, key: PropertyKey): string | undefined {
  // `Object()` boxes a boolean schema, which has no keywords to read
  const value: unknown = Reflect.get(Object(raw), key);
  return typeof value === 'string' ? value : undefined;
}

function isPureRef(raw: object): boolean {
  return stringKeyword(raw, REF_KEY) !== undefined && Object.keys(raw).every((key) => PURE_REF_KEYS.has(key));
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Whether the keyword `key` holds `value` as one subschema, a boolean read as one wherever the keyword holds one */
function holdsOneSubschema(key: string, shape: string | undefined, value: unknown): boolean {
  return shape === 'single' || (typeof value === 'boolean' && isSubschemaKeyword(key));
}

/** The subschemas the keyword `key` holds as `value`, each with the pointer tokens leading to it from the schema
 * holding the keyword; a boolean is read as a subschema wherever the keyword holds one
 */
function subschemaEntries(key: string, value: unknown): [string[], unknown][] {
  const shape = keywordShape(key, value);
  if ((shape === 'map' || shape === 'array') && typeof value === 'object' && value !== null) {
    return Object.entries(value).map(([name, sub]) => [[key, name], sub]);
  }
  return holdsOneSubschema(key, shape, value) ? [[[key], value]] : [];
}

interface WalkStart {
  /** The node of the resource the walk starts from, whose graph parsed the booleans under it */
  readonly id: NodeId;
  readonly raw: unknown;
  readonly pointer: string;
  readonly base: string;
}

/** What a `$ref` resolves to: the node, and the place the `$ref` names, where the root may hold the node in others */
interface Resolved {
  readonly id: NodeId;
  readonly pointer: string;
}

/** Where a pointer token lands: on a subschema, on a keyword's map or list of subschemas, or on data, such as the
 * value of a keyword holding no subschemas, where an `$id` names nothing
 */
type Position = 'schema' | 'container' | 'data';

function positionAfter(position: Position, token: string, value: unknown): Position {
  if (position !== 'schema') {
    return position === 'container' ? 'schema' : 'data';
  }
  const shape = keywordShape(token, value);
  if (shape === undefined) {
    return 'data';
  }
  return shape === 'single' ? 'schema' : 'container';
}

class Graph<S extends StrictRJSFSchema = RJSFSchema> implements SchemaGraph<S> {
  readonly rawRoot: S;
  readonly root: NodeId;
  readonly base?: Graph<S>;
  readonly laterDialect: boolean;
  /** Whether `$anchor` names a location: under the drafts that define it, and under a root declaring no `$schema`,
   * whose draft is the validator's to pick and which every validator reads the keyword under. A root declaring any
   * other `$schema`, as draft-07, reads it as no keyword
   */
  private readonly readsAnchors: boolean;
  /** The reference keywords the root reads by the path a subschema is reached through, see `dynamicRefKeys()` */
  private readonly dynamicKeys: readonly string[];
  private readonly dynamicAnchorKeys: readonly string[];
  holdsDynamicRef = false;
  private readonly rootBase: string;
  private readonly offset: number;
  private readonly own: SchemaNode<S>[] = [];
  /** The nodes parsed from each object, in the order they were: one per base URI it was reached under */
  private readonly objects = new WeakMap<object, ObjectNode<S>[]>();
  private readonly shared = new Set<NodeId>();
  /** The nodes parsed from data, which a `$ref` reached through a keyword holding no subschemas */
  private readonly dataNodes = new Set<NodeId>();
  private readonly pointers = new Map<string, NodeId>();
  private readonly resources = new Map<string, ObjectNode<S>>();
  private readonly anchors = new Map<string, NodeId>();
  private readonly pendingRefs: Mutable<ObjectNode<S>>[] = [];
  private readonly overlays = new WeakMap<object, Map<string, AdoptedSchema<S>>>();
  /** The schemas adopted so far, by base and `contentKey()` */
  private readonly contents = new Map<string, AdoptedSchema<S>>();
  private readonly copies = new WeakMap<object, { readonly raw: S; readonly adopted: AdoptedSchema<S> }>();

  constructor(rawRoot: S, base?: Graph<S>) {
    this.rawRoot = rawRoot;
    this.base = base;
    const dynamicKeys = dynamicRefKeys(rawRoot);
    this.dynamicKeys = base === undefined ? dynamicKeys : [];
    this.dynamicAnchorKeys = dynamicKeys.includes('$dynamicRef') ? ['$dynamicAnchor'] : [];
    // A `$schema` ending in an empty fragment names the same dialect as one without it
    const dialect = stringKeyword(rawRoot, SCHEMA_KEY)?.replace(/#$/, '');
    this.laterDialect = dialect === JSON_SCHEMA_DRAFT_2020_12 || dialect === JSON_SCHEMA_DRAFT_2019_09;
    this.readsAnchors = dialect === undefined || this.laterDialect;
    const rootId = stringKeyword(rawRoot, ID_KEY);
    this.rootBase = rootId === undefined ? '' : resolveUri('', rootId);
    this.offset = base === undefined ? 0 : base.offset + base.own.length;
    this.root = base === undefined ? this.parse(rawRoot, '', '').id : base.root;
  }

  get size(): number {
    return this.offset + this.own.length;
  }

  node(id: NodeId): SchemaNode<S> {
    if (id < this.offset && this.base !== undefined) {
      return this.base.node(id);
    }
    const found = this.own[id - this.offset];
    if (found === undefined) {
      throw new RangeError(`No node ${id} in this schema graph`);
    }
    return found;
  }

  byPointer(pointer: string): NodeId | undefined {
    return this.pointers.get(pointer) ?? this.base?.byPointer(pointer);
  }

  byObject(raw: object, outerBase?: string): NodeId | undefined {
    return (outerBase === undefined ? undefined : this.knownObject(raw, outerBase))?.id ?? this.knownObject(raw)?.id;
  }

  isShared(id: NodeId): boolean {
    return this.shared.has(id);
  }

  child(id: NodeId, keyword: string, key?: string): NodeId | undefined {
    const node = this.node(id);
    if (node.kind !== 'schema') {
      return undefined;
    }
    const value: unknown = Reflect.get(node.raw, keyword);
    const shape = keywordShape(keyword, value);
    if (shape === 'map' || shape === 'array') {
      return key !== undefined && typeof value === 'object' && value !== null && Object.hasOwn(value, key)
        ? this.nodeAt(node, [keyword, key], Reflect.get(value, key))
        : undefined;
    }
    return key === undefined && holdsOneSubschema(keyword, shape, value)
      ? this.nodeAt(node, [keyword], value)
      : undefined;
  }

  subschemas(id: NodeId, keyword: string): [string, NodeId][] {
    const node = this.node(id);
    if (node.kind !== 'schema') {
      return [];
    }
    return subschemaEntries(keyword, Reflect.get(node.raw, keyword)).flatMap(([tokens, sub]) => {
      const [, key] = tokens;
      const child = key === undefined ? undefined : this.nodeAt(node, tokens, sub);
      return child === undefined ? [] : [[key, child]];
    });
  }

  adopt(raw: S, outerBase: string = this.rootBase): AdoptedSchema<S> {
    const known = this.byObject(raw, outerBase);
    if (known !== undefined) {
      return { graph: this, node: known };
    }
    let byBase = this.overlays.get(raw);
    if (byBase === undefined) {
      byBase = new Map();
      this.overlays.set(raw, byBase);
    }
    let adopted = byBase.get(outerBase);
    if (adopted === undefined) {
      const content = this.contentKey(raw, new Map());
      const key = content === undefined ? undefined : JSON.stringify(outerBase) + content;
      adopted = key === undefined ? undefined : this.contents.get(key);
      if (adopted === undefined) {
        const overlay = new Graph<S>(this.rawRoot, this);
        // The root `readRootSchema()` returns keeps no `$id` or anchor for a schema from outside it to name
        const read = readFromOutside<S>(raw, this.rawRoot);
        adopted = { graph: overlay, node: overlay.parse(read, EXTERNAL_POINTER, outerBase).id };
        if (key !== undefined) {
          this.contents.set(key, adopted);
        }
      }
      byBase.set(outerBase, adopted);
    }
    return adopted;
  }

  /** Returns a key two values share exactly when they hold the same: the same keys in the same order, holding the same
   * values, where an object this graph holds is that object, as the parse keeps it, and an object met twice is met
   * twice. A value holding what a reader could tell apart beyond that, such as a class instance, a function, a key that
   * is not enumerable or a symbol other than the markers a schema `retrieveSchema()` builds carries, has none, and is
   * adopted once per object.
   */
  private contentKey(value: unknown, seen: Map<object, number>): string | undefined {
    if (typeof value !== 'object' || value === null) {
      return typeof value === 'string' ? JSON.stringify(value) : primitiveKey(value);
    }
    const known = this.byObject(value);
    if (known !== undefined) {
      return `@${known}`;
    }
    const met = seen.get(value);
    if (met !== undefined) {
      return `^${met}`;
    }
    seen.set(value, seen.size);
    const isArray = Array.isArray(value);
    if (Object.getPrototypeOf(value) !== (isArray ? Array.prototype : Object.prototype)) {
      return undefined;
    }
    // A list's length is no key of its own, but a reader of the list sees the holes at its end
    let key = Array.isArray(value) ? `[${value.length}` : '{';
    for (const name of Reflect.ownKeys(value).filter((own) => !isArray || own !== 'length')) {
      // A marker is keyed by its place in the list, which no quoted name can be mistaken for
      const named = typeof name === 'string' ? JSON.stringify(name) : MARKERS.indexOf(name);
      const entry =
        named !== -1 && Object.prototype.propertyIsEnumerable.call(value, name)
          ? this.contentKey(Reflect.get(value, name), seen)
          : undefined;
      if (entry === undefined) {
        return undefined;
      }
      key += `${named}:${entry},`;
    }
    return `${key}}`;
  }

  adoptCopy(raw: S, of: object, copied: NodeId): AdoptedSchema<S> {
    const last = this.copies.get(of);
    if (last !== undefined && sameKeywords(last.raw, raw)) {
      return last.adopted;
    }
    const node = this.node(copied);
    // A boolean sits in no resource of its own, so a copy of what it reads as is parsed as a call root
    const adopted = this.adopt(raw, node.kind === 'schema' ? node.outerBase : this.rootBase);
    this.copies.set(of, { raw, adopted });
    return adopted;
  }

  /** The node of the subschema `sub` that `node` holds at the pointer `tokens` */
  private nodeAt(node: ObjectNode<S>, tokens: readonly string[], sub: unknown): NodeId | undefined {
    // A boolean has no identity, so it is the node parsed where the keyword holds it, by the graph that parsed the
    // node holding it: a graph extending that one reuses its pointers for a schema adopted from outside the root
    if (typeof sub === 'boolean') {
      return this.graphOf(node.id).byPointer(childPointer(node.pointer, tokens));
    }
    return isObject(sub) ? this.byObject(sub, node.baseUri) : undefined;
  }

  /** The graph that parsed the node `id`: this one or one it extends */
  private graphOf(id: NodeId): Graph<S> {
    return id < this.offset && this.base !== undefined ? this.base.graphOf(id) : this;
  }

  private parse(raw: S, pointer: string, base: string): ObjectNode<S> {
    const node = this.visitObject(raw, pointer, base, false);
    this.resolvePendingRefs();
    return node;
  }

  private add(node: SchemaNode<S>): void {
    this.own.push(node);
    this.pointers.set(node.pointer, node.id);
  }

  private nextId(): NodeId {
    return this.offset + this.own.length;
  }

  private visit(value: unknown, pointer: string, base: string, data: boolean): NodeId | undefined {
    if (typeof value === 'boolean') {
      // A `$ref` to a boolean the walk already parsed reaches it by the same pointer. The value is compared too, since
      // a graph extending one that adopted a schema reuses the pointers that schema was parsed under
      const known = this.byPointer(pointer);
      const knownNode = known === undefined ? undefined : this.node(known);
      if (knownNode?.kind === 'boolean' && knownNode.value === value) {
        return knownNode.id;
      }
      const id = this.nextId();
      this.add({ kind: 'boolean', id, pointer, value });
      return id;
    }
    return isSchemaObject<S>(value) ? this.visitObject(value, pointer, base, data).id : undefined;
  }

  /** The node parsed from `raw` under `outerBase`, or the one first parsed from it where no base is given */
  private knownObject(raw: object, outerBase?: string): ObjectNode<S> | undefined {
    const known = this.base?.knownObject(raw, outerBase);
    if (known !== undefined) {
      return known;
    }
    const nodes = this.objects.get(raw);
    return outerBase === undefined ? nodes?.[0] : nodes?.find((node) => node.outerBase === outerBase);
  }

  private addObject(node: ObjectNode<S>): void {
    const nodes = this.objects.get(node.raw);
    if (nodes === undefined) {
      this.objects.set(node.raw, [node]);
    } else {
      // Reached again under another base, the object is held in two places as much as one reached under the same base
      nodes.push(node);
      nodes.forEach(({ id }) => this.shared.add(id));
    }
  }

  private visitObject(value: S, pointer: string, base: string, data: boolean): ObjectNode<S> {
    // An object reached again under the base it was parsed under is that node. Within the root, one reached under
    // another base is a node of its own, since its `$ref`s resolve against that base; a schema from outside the root
    // reaches the root's own subschemas, whose nodes it shares
    const known = this.knownObject(value, base) ?? (this.base === undefined ? undefined : this.knownObject(value));
    if (known !== undefined) {
      if (!this.pointers.has(pointer)) {
        this.pointers.set(pointer, known.id);
        this.shared.add(known.id);
      }
      return known;
    }
    const resourceId = data ? undefined : this.resourceId(value);
    const node: Mutable<ObjectNode<S>> = {
      kind: 'schema',
      id: this.nextId(),
      pointer,
      baseUri: resourceId === undefined ? base : resolveUri(base, resourceId),
      outerBase: base,
      raw: value,
      pureRef: isPureRef(value),
    };
    this.addObject(node);
    this.add(node);
    if (data) {
      this.dataNodes.add(node.id);
    } else {
      this.register(node, resourceId !== undefined);
    }
    this.holdsDynamicRef ||= this.dynamicKeys.some((key) => stringKeyword(value, key) !== undefined);
    this.visitChildren(node);
    if (stringKeyword(value, REF_KEY) !== undefined) {
      this.pendingRefs.push(node);
    }
    return node;
  }

  /** The `$id` of `raw` when it starts a resource: not a fragment-only `$id`, a draft-07 plain-name anchor that names a
   * location in its resource, and not one beside a draft-07 `$ref`, which ignores it. The root's `$id` is the URI the
   * root is registered under, as a validator registers it and as the root base is taken from it, whatever sits beside it
   */
  private resourceId(raw: unknown): string | undefined {
    const id = stringKeyword(raw, ID_KEY);
    if (id === undefined || id.startsWith('#')) {
      return undefined;
    }
    return this.laterDialect || raw === this.rawRoot || stringKeyword(raw, REF_KEY) === undefined ? id : undefined;
  }

  private register(node: ObjectNode<S>, startsResource: boolean): void {
    // A `$dynamicAnchor` names its subschema to a `$ref` as an `$anchor` does, under the draft that defines it
    const anchors = (this.readsAnchors ? ['$anchor', ...this.dynamicAnchorKeys] : []).flatMap(
      (keyword) => stringKeyword(node.raw, keyword) ?? [],
    );
    if (!startsResource && anchors.length === 0) {
      return;
    }
    const key = resourceKey(node.baseUri);
    if (startsResource && !this.resources.has(key)) {
      this.resources.set(key, node);
    }
    // The first subschema declaring an anchor keeps it, as the first declaring an `$id` keeps the resource, so an
    // anchor a root repeats in equal subschemas names one place whether or not the root shares one object for them
    for (const anchor of anchors) {
      if (!this.anchors.has(`${key}#${anchor}`)) {
        this.anchors.set(`${key}#${anchor}`, node.id);
      }
    }
  }

  /** Parses the subschemas `node` holds, in the order they are written, so every node gets the id and pointer of the
   * place it is first found at
   */
  private visitChildren(node: ObjectNode<S>): void {
    const data = this.dataNodes.has(node.id);
    for (const [key, value] of Object.entries(node.raw)) {
      for (const [tokens, sub] of subschemaEntries(key, value)) {
        this.visit(sub, childPointer(node.pointer, tokens), node.baseUri, data);
      }
    }
  }

  /** Resolves every `$ref` parsed so far, which parses the subschemas they reach outside the walk and the `$ref`s
   * inside those, then follows each chain of `$ref`s, so that a `$ref` whose chain loops or ends at nothing points at
   * an `InvalidNode` carrying the message entering it throws
   */
  private resolvePendingRefs(): void {
    const hops = new Map<NodeId, Resolved | undefined>();
    // Resolving a `$ref` can parse a target that holds `$ref`s of its own, which join the queue as it is read: an array
    // iterator reads them too, where taking each off the front would move every one behind it
    for (const next of this.pendingRefs) {
      hops.set(next.id, this.resolve(refOf(next.raw), next.baseUri, true));
    }
    const resolved = this.pendingRefs.splice(0);
    for (const node of resolved) {
      const ref = refOf(node.raw);
      const hop = hops.get(node.id);
      const failure = this.chainFailure(ref, node, hops);
      if (failure === undefined) {
        node.ref = hop?.id;
        node.refPointer = hop?.pointer;
        if (Object.keys(node.raw).some((key) => !NON_CONSTRAINING_KEYS.has(key))) {
          node.conjunction = this.addConjunction(node);
        }
      } else {
        const invalid: InvalidNode = {
          kind: 'invalid',
          id: this.nextId(),
          pointer: `${node.pointer}/$ref`,
          ref,
          target: hop?.id,
          ...failure,
        };
        this.add(invalid);
        node.ref = invalid.id;
      }
    }
  }

  /** Adds the nodes `conjunction` names for `node`: the `allOf` of `node` without its `$ref`, whose subschemas are its
   * own, and of a node holding only the `$ref`. They are placed under a pointer token no JSON pointer has, as
   * `EXTERNAL_POINTER` is.
   */
  private addConjunction(node: ObjectNode<S>): NodeId {
    const pointer = `${node.pointer}/${CONJUNCTION_TOKEN}`;
    const siblings = this.addSynthetic({
      ...node,
      id: this.nextId(),
      pointer: `${pointer}/0`,
      outerBase: node.baseUri,
      raw: schemaFrom(node.raw, Object.fromEntries(Object.entries(node.raw).filter(([key]) => key !== REF_KEY))),
      ref: undefined,
      refPointer: undefined,
      conjunction: undefined,
      pureRef: false,
    });
    // The booleans the copy holds are the ones `node` holds, found under its pointer by the graph that parsed `node`,
    // which a graph extending it reuses its pointers from
    for (const [key, value] of Object.entries(siblings.raw)) {
      for (const [tokens, sub] of subschemaEntries(key, value)) {
        const known =
          typeof sub === 'boolean' ? this.graphOf(node.id).byPointer(childPointer(node.pointer, tokens)) : undefined;
        if (known !== undefined) {
          this.pointers.set(childPointer(siblings.pointer, tokens), known);
        }
      }
    }
    const reference = this.addSynthetic({
      kind: 'schema',
      id: this.nextId(),
      pointer: `${pointer}/1`,
      baseUri: node.baseUri,
      outerBase: node.baseUri,
      raw: schemaFrom(node.raw, { [REF_KEY]: refOf(node.raw) }),
      pureRef: true,
      ref: node.ref,
      refPointer: node.refPointer,
    });
    return this.addSynthetic({
      kind: 'schema',
      id: this.nextId(),
      pointer,
      baseUri: node.baseUri,
      outerBase: node.baseUri,
      raw: schemaFrom(node.raw, { [ALL_OF_KEY]: [siblings.raw, reference.raw] }),
      pureRef: false,
      conjunctionOf: node.id,
    }).id;
  }

  private addSynthetic(node: ObjectNode<S>): ObjectNode<S> {
    this.add(node);
    this.addObject(node);
    return node;
  }

  /** Follows the chain of `$ref`s from `first`, comparing each as resolved against the base it was met under, since
   * the same `#/...` text in two resources names two definitions, and returns the error entering it throws when the
   * chain loops back onto a `$ref` it already followed or ends at nothing
   */
  private chainFailure(
    first: string,
    from: ObjectNode<S>,
    hops: ReadonlyMap<NodeId, Resolved | undefined>,
  ): { reason: InvalidReason; message: string } | undefined {
    const followed: string[] = [];
    const written: string[] = [];
    let ref = first;
    let refKey = resolveUri(from.baseUri, first);
    let target = hops.get(from.id)?.id;
    for (;;) {
      if (target === undefined) {
        return {
          reason: refKey === '' || this.resourceOf(refKey) ? 'dangling' : 'unknown-resource',
          message: `Could not find a definition for ${ref}.`,
        };
      }
      const targetNode = this.node(target);
      // An empty `$ref` ends the chain there
      if (targetNode.kind !== 'schema' || refOf(targetNode.raw) === '') {
        return undefined;
      }
      const nextRef = refOf(targetNode.raw);
      const nextKey = resolveUri(targetNode.baseUri, nextRef);
      if (followed.includes(nextKey)) {
        if (written.length === 1) {
          return { reason: 'circular-alias', message: `Definition for ${ref} is a circular reference` };
        }
        const [firstRef, ...restRefs] = written;
        const circularPath = [...restRefs, ref, firstRef].join(' -> ');
        return {
          reason: 'circular-alias',
          message: `Definition for ${firstRef} contains a circular reference through ${circularPath}`,
        };
      }
      followed.push(refKey);
      written.push(ref);
      ref = nextRef;
      refKey = nextKey;
      // A node parsed with the graph this one extends had its `$ref` resolved there
      target = (hops.has(target) ? hops.get(target) : this.resolve(ref, targetNode.baseUri, false))?.id;
    }
  }

  private resolve(ref: string, base: string, create: boolean): Resolved | undefined {
    const absolute = resolveUri(base, ref);
    // An empty `$ref` with no base to resolve it against names no resource, where `#` names the root
    if (absolute === '') {
      return undefined;
    }
    const hashAt = absolute.indexOf('#');
    const fragment = decodeFragment(hashAt < 0 ? '' : absolute.slice(hashAt + 1));
    const resource = this.resourceOf(absolute);
    if (resource === undefined || fragment === undefined) {
      return undefined;
    }
    if (fragment === '' || fragment === '/') {
      return { id: resource.id, pointer: resource.pointer };
    }
    if (fragment.startsWith('/')) {
      return this.walk(
        { id: resource.id, raw: resource.raw, pointer: resource.pointer, base: resource.baseUri },
        fragment,
        create,
      );
    }
    const anchored = this.anchor(`${resourceKey(resource.baseUri)}#${fragment}`);
    return anchored === undefined ? undefined : { id: anchored, pointer: this.node(anchored).pointer };
  }

  /** The resource the resolved `$ref` `absolute` names, whatever its fragment */
  private resourceOf(absolute: string): ObjectNode<S> | undefined {
    const [uri] = absolute.split('#', 1);
    return uri === '' ? this.knownObject(this.rawRoot, '') : this.resourceAt(resourceKey(uri));
  }

  /** The resource `key` names: a `$ref` written with a trailing `/` also names the `$id` without one, but an `$id`
   * with one is only named by the `$ref` that has it too
   */
  private resourceAt(key: string): ObjectNode<S> | undefined {
    return this.resource(key) ?? (key.endsWith('/') ? this.resource(key.slice(0, -1)) : undefined);
  }

  private resource(key: string): ObjectNode<S> | undefined {
    return this.resources.get(key) ?? this.base?.resource(key);
  }

  private anchor(key: string): NodeId | undefined {
    return this.anchors.get(key) ?? this.base?.anchor(key);
  }

  /** Resolves the JSON pointer `fragment`, which starts with a `/`, from `start` through any container: a `$ref` may
   * name a subschema under a keyword no walk of the schema follows, such as `#/components/schemas/x`. The subschema it
   * names is read as one, but from where the pointer leaves the subschemas on, an `$id` is data and the base stays the
   * one it left them under.
   */
  private walk(start: WalkStart, fragment: string, create: boolean): Resolved | undefined {
    let current: unknown = start.raw;
    let { pointer, base } = start;
    let position: Position = 'schema';
    // `fragment` starts with a `/`, so the first token is the empty one before it
    const tokens = fragment.split('/').slice(1).map(unescapeToken);
    for (const token of tokens) {
      if (typeof current !== 'object' || current === null || !Object.hasOwn(current, token)) {
        return undefined;
      }
      const id = position === 'schema' && current !== start.raw ? this.resourceId(current) : undefined;
      base = id === undefined ? base : resolveUri(base, id);
      current = Reflect.get(current, token);
      position = positionAfter(position, token, current);
      pointer = `${pointer}/${escapeToken(token)}`;
    }
    const id = create
      ? this.visit(current, pointer, base, position !== 'schema')
      : this.walkedNode(start, current, pointer, base);
    return id === undefined ? undefined : { id, pointer };
  }

  /** The node already parsed from the subschema `current` a walk from `start` reached at `pointer` under `base` */
  private walkedNode(start: WalkStart, current: unknown, pointer: string, base: string): NodeId | undefined {
    if (isObject(current)) {
      return this.byObject(current, base);
    }
    // A boolean has no identity, so it is the node the graph that parsed the resource found under the pointer: a graph
    // extending that one reuses its pointers for a schema adopted from outside the root
    return typeof current === 'boolean' ? this.graphOf(start.id).byPointer(pointer) : undefined;
  }
}

/** The symbols a schema `retrieveSchema()` or `getRenderedOptionSchema()` builds can carry, such as the stub of an extra
 * key, which say what the schema is to the fields that render it
 */
const MARKERS: readonly symbol[] = [
  ADDITIONAL_PROPERTY_FLAG,
  GUESSED_TYPE_FLAG,
  RJSF_REF_KEY,
  EXTRA_KEYS_ELSEWHERE_FLAG,
  EXTRA_KEY_OPTION_KEY,
  PINNED_TYPE_FLAG,
  DECLARED_ABOVE_KEY,
  JOINED_SCHEMAS_KEY,
  REF_PAIR_KEY,
  OPTION_SOURCES_KEY,
  MERGED_REFS_KEY,
  WRITTEN_REF_KEY,
  OPTION_VALUES_FLAG,
  DISPUTED_KEY,
];

/** The key of a primitive in a `contentKey()`, apart from a string, which is quoted there to set it apart from these;
 * undefined for one no schema holds, such as a function
 */
function primitiveKey(value: unknown): string | undefined {
  if (typeof value === 'number') {
    return Object.is(value, -0) ? '-0' : String(value);
  }
  return value === null || value === undefined || typeof value === 'boolean' ? String(value) : undefined;
}

function sameKeywords(a: object, b: object): boolean {
  const keys = Reflect.ownKeys(a);
  return (
    keys.length === Reflect.ownKeys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(Reflect.get(a, key), Reflect.get(b, key)))
  );
}

function refOf(raw: object): string {
  return stringKeyword(raw, REF_KEY) ?? '';
}

const graphs = new WeakMap<object, object>();

/** Parses `rawRoot` into a `SchemaGraph`, once per root object: the graph of a root already parsed is returned again.
 * A `$ref` that resolves to nothing parses to an `InvalidNode` rather than throwing, since only
 * entering the reference throws.
 *
 * @param rawRoot - The root schema, as `schemaUtils.getRootSchema()` returns it
 * @returns - The graph parsed from `rawRoot`
 */
export default function parseSchemaGraph<S extends StrictRJSFSchema = RJSFSchema>(rawRoot: S): SchemaGraph<S> {
  const parsed = graphs.get(rawRoot);
  // Only `Graph<S>` is ever stored under a root of type `S`, which `instanceof` cannot see past the erased parameter
  if (parsed instanceof Graph) {
    return parsed;
  }
  const graph = new Graph<S>(rawRoot);
  graphs.set(rawRoot, graph);
  return graph;
}
