import type {
  ButtonHTMLAttributes,
  ChangeEvent,
  Component,
  CSSProperties,
  FocusEvent,
  HTMLAttributes,
  MouseEvent,
  ReactElement,
  ReactEventHandler,
  ReactNode,
  RefCallback,
  SyntheticEvent,
} from 'react';
import type { JSONSchema7 } from 'json-schema';

import type { REUSES_DEFAULTS_FLAG } from './constants.ts';
import type { TranslatableString } from './enums.ts';
import type { DateElementFormat } from './getDateElementProps.ts';
import './jsonSchemaAugmentation.ts';

/** The representation of any generic object type, usually used as an intersection on other types to make them more
 * flexible in the properties they support (i.e. anything else)
 */
export type GenericObjectType = Record<string, unknown>;

/** A callback whose parameters are checked bivariantly, the way React checks event handlers, so a props type carrying
 * one stays covariant in `T`, and an implementation may declare narrower parameters than the callback's own.
 */
export type Bivariant<Args extends unknown[], R = void> = { bivarianceHack(...args: Args): R }['bivarianceHack'];

/** Never constructed: its `constructor` declaration gives class components the same bivariant props check that
 * `Bivariant` gives function components, which a constructor type written out as `new (props: P) => …` would not.
 */
declare class SlotComponentClass<P> extends Component<object> {
  constructor(props: P);
}

/** A component slot in a props type, `UiSchema` or the `Registry`. Its props are checked bivariantly, for function and
 * class components alike, so a component written for `unknown` data fits a slot typed for a form's data, and a
 * `UiSchema<MyData>` is still a `UiSchema`. The function arm returns what React's `FunctionComponent` does, so a
 * component annotated as a `ComponentType` or `FunctionComponent` fits too.
 */
export type SlotComponent<P> = Bivariant<[props: P], ReactNode | Promise<ReactNode>> | typeof SlotComponentClass<P>;

/** Map the JSONSchema7 to our own type so that we can easily bump to a more recent version at some future date and only
 * have to update this one type. An interface, since an alias is written out as `JSONSchema7` wherever a declaration
 * infers it, and only `@rjsf/utils` depends on the types of `json-schema`.
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- the interface only names the type it extends
export interface StrictRJSFSchema extends JSONSchema7 {}

/** The schema RJSF reads: JSON Schema draft 7 with the keywords of later drafts, OpenAPI and Ajv that RJSF supports,
 * which `jsonSchemaAugmentation.ts` declares. A schema with keywords of its own declares them by augmenting
 * `JSONSchema7` the same way, which types them at every depth
 */
export type RJSFSchema = StrictRJSFSchema;

/** A schema with the symbol markers `retrieveSchema()` adds, such as `ADDITIONAL_PROPERTY_FLAG` and `RJSF_REF_KEY`.
 * They hold booleans, strings and objects by marker, so a value read from one is `unknown`; `hasSchemaMarker()` reads
 * a flag
 */
export type RJSFMarkedSchema = StrictRJSFSchema & Record<symbol, unknown>;

/** The type of a form's `formContext`, the constraint and default of every `F`: any object, an `interface` included,
 * which a component reading it narrows or names the keys of
 */
export type FormContextType = object;

/** The interface for the test ID proxy objects that are returned by the `getTestId` utility function.
 */
export type TestIdShape = Record<string, string>;

/** Controls how enum-backed widgets encode option values in their DOM `value` attributes.
 *
 * - `'indexed'`: options are encoded as their array index (default, historical behavior).
 * - `'realValue'`: string, number and boolean option values are stringified directly, enabling native form
 *   submission. Object, array and `null` values are encoded as their index behind the `__rjsf_index:` prefix
 *   (e.g. `__rjsf_index:2`), which keeps them apart from a string option that happens to look like an index. The empty
 *   string, which a select's empty placeholder carries, and a string option that starts with the prefix are encoded as
 *   their index too, and so are options whose `String()` is the same, such as `1` and `'1'`, so each keeps a DOM value
 *   of its own.
 */
export type OptionValueFormat = 'indexed' | 'realValue';

/** Function to generate HTML name attributes from path segments */
export type NameGeneratorFunction = (path: FieldPathList, idPrefix: string, isMultiValue?: boolean) => string;

/** Specifies the Array `minItems` default form state behavior
 */
export interface ArrayMinItems {
  /** Optional enumerated flag controlling how array minItems are populated, defaulting to `all`:
   * - `all`: Legacy behavior, populate minItems entries with default values initially and include an empty array when
   *        no values have been defined.
   * - `requiredOnly`: Ignore `minItems` on a field when calculating defaults unless the field is required.
   * - `never`: Ignore `minItems` on a field even the field is required.
   */
  populate?: 'all' | 'requiredOnly' | 'never';
  /** A function that determines whether to skip populating the array with default values based on the provided
   * `SchemaContext`, schema, and root schema.
   * If the function returns true, the array will not be populated with default values.
   * If the function returns false, the array will be populated with default values according to the `populate` option.
   * @param context - The `SchemaContext` in effect, to pass to `createSchemaUtils()` with the root schema for any
   *        schema function the callback calls. Within an option of a `oneOf`/`anyOf` of several const values, unless
   *        `constAsDefaults` is `'always'`, and, under `constAsDefaults: 'skipOneOf'`, within the option of a non-empty
   *        `oneOf` on a field with a single primitive `type` or none, or on a select over object or array const values
   *        with a single `type` or none, its `constAsDefaults` is `'never'`
   * @param schema - The array schema whose defaults are being computed
   * @param [rootSchema] - The root schema that will be forwarded to all the APIs; the defaults always pass it
   * @returns A boolean indicating whether to skip populating the array with default values.
   */
  computeSkipPopulate?: <S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
    context: SchemaContext<S, F>,
    schema: S,
    rootSchema?: S,
  ) => boolean;
  /** When `formData` is provided and does not contain `minItems` worth of data, this flag (`false` by default) controls
   * whether the extra data provided by the defaults is appended onto the existing `formData` items to ensure the
   * `minItems` condition is met. When false (legacy behavior), only the `formData` provided is merged into the default
   * form state, even if there are fewer than the `minItems`. When true, the defaults are appended onto the end of the
   * `formData` until the `minItems` condition is met.
   */
  mergeExtraDefaults?: boolean;
}

/** Specifies different default form state behaviors. Currently, this affects the
 * handling of optional array fields where `minItems` is set and handling of setting defaults based on the
 * value of `emptyObjectFields`. It also affects how `allOf` fields are handled and how to handle merging defaults into
 * the formData in relation to explicit `undefined` values via `mergeDefaultsIntoFormData`.
 */
export interface DefaultFormStateBehavior {
  /** Optional object, that controls how the default form state for arrays with `minItems` is handled. When not provided
   * it defaults to `{ populate: 'all' }`.
   */
  arrayMinItems?: ArrayMinItems;
  /** Optional enumerated flag controlling how empty object fields are populated, defaulting to `populateAllDefaults`:
   * - `populateAllDefaults`: Legacy behavior - set default when there is a primitive value, an non-empty object field,
   *        or the field itself is required  |
   * - `populateRequiredDefaults`: Only sets default when a value is an object and its parent field is required, or it
   *        is a primitive value and it is required |
   * - `skipDefaults`: Does not set defaults                                                                                                      |
   * - `skipEmptyDefaults`: Does not set an empty default. It will still apply the default value if a default property is defined in your schema.                                                                                                 |
   */
  emptyObjectFields?: 'populateAllDefaults' | 'populateRequiredDefaults' | 'skipDefaults' | 'skipEmptyDefaults';
  /**
   * Optional flag to compute the default form state using allOf and if/then/else schemas. Defaults to `skipDefaults`.
   * NOTE: `skipDefaults` only skips the `allOf` schemas nested inside the schema that `getDefaultFormState()` computes
   * defaults from, so the defaults of that schema's own `allOf` are still populated. The `if-then-else` branch is
   * picked from `formData` with the computed defaults filled in, so a default decides the `if` as the same value in
   * `formData` does: when the `if` lists in `required` a property that only a default provides, the `then` default is
   * filled in, and a default that does not match an `if` without `required` picks the `else`. A value `formData` holds
   * wins over the default, and where a branch takes back the default that selects it, the branch is picked from
   * `formData` alone. A nested `allOf` is skipped as a whole, plain property defaults included, except for the `const`
   * it gives the field, or a key of a field whose own `type` is `object` that the field doesn't declare in its own
   * `properties`, directly or through the `oneOf`/`anyOf` option the field shows, while an `if-then-else` placed
   * directly in a nested object schema is resolved, along with any `allOf` next to it, unless `emptyObjectFields` is
   * `skipEmptyDefaults`. With one `allOf` entry per `enum` value and no `formData`, the `then` default of the entry the
   * defaulted value matches is filled in, and a `customMergeAllOf` that throws on the conflicting `default`s the
   * entries bring together still warns about them. Each property's defaults are computed from the property as the
   * schema declares it, so a `customMergeAllOf` built on a deep merger leaves a property's `allOf` skipped too. The
   * `allOf` and `if-then-else` of a `dependencies` entry are resolved once its property has a value, even when
   * `emptyObjectFields` is `skipEmptyDefaults`, and a default counts as that value, so the entry's `if` is checked
   * against it.
   * See the `allOf` section of `defaultFormStateBehavior` in the form props docs for examples of each case.
   */
  allOf?: 'populateDefaults' | 'skipDefaults';
  /** Optional enumerated flag controlling how the defaults are merged into the form data when dealing with undefined
   * values, defaulting to `useFormDataIfPresent`.
   * NOTE: If there is a default for a field and the `formData` is unspecified, the default ALWAYS merges.
   * - `useFormDataIfPresent`: Legacy behavior - Do not merge defaults if there is a value for a field in `formData`,
   *        even if that value is explicitly set to `undefined`
   * - `useDefaultIfFormDataUndefined`: - If the value of a field within the `formData` is `undefined`, then use the
   *        default value instead
   */
  mergeDefaultsIntoFormData?: 'useFormDataIfPresent' | 'useDefaultIfFormDataUndefined';
  /** Optional enumerated flag controlling how const values are merged into the form data as defaults when dealing with
   * undefined values. The defaulting behavior for this flag will always be controlled by the `emptyObjectField` flag
   * value. For instance, if `populateRequiredDefaults` is set and the const value is not required, it will not be set.
   * - `always`: A const value will always be merged into the form as a default. If there are const values in a
   *        `oneOf`/`anyOf` (for instance to create an enumeration with title different from the values), the first
   *        const value will be defaulted
   * - `skipOneOf`: Deprecated, leave the flag unset instead. A `oneOf`/`anyOf` of several const values is left unpicked,
   *        as it is with the flag unset. It differs from unset only for a non-empty `oneOf` on a field with a single
   *        primitive `type` or none, or on a select over object or array const values with a single `type` or none: no
   *        const inside the option that field shows, such as the const of a property the option declares or the one
   *        const value of the `oneOf`, is used as a default
   * - `never`: A const value will never be used as a default
   *
   * Left unset, a field's own const value, and the const of a property inside the `oneOf`/`anyOf` option a field
   * shows, is used as a default as under `always`, while a `oneOf`/`anyOf` whose options are several const values is a
   * choice left unpicked, as an `enum` is: it starts on the value its `default` names, and is otherwise left empty. A
   * `oneOf`/`anyOf` of one const value leaves nothing to choose, so that value is used as a default, except that a
   * `default` wins over it. Only an explicit `always` picks the first const value of a list of several, lets a const
   * value take the place of a value the `formData` holds, or of a `default` that names none of the constants of a
   * `oneOf`/`anyOf`.
   */
  constAsDefaults?: 'always' | 'skipOneOf' | 'never';
  /** Optional enumerated flag controlling how defaults defined on multiple levels are merged together for overlapping
   * properties, defaulting to `descendantWins`.
   * - `descendantWins`: The innermost (descendant) default value definition takes precedence over its ancestor's defaults.
   * - `ancestorWins`: The outermost (ancestor) default value definition takes precedence over any descendant's defaults.
   */
  nestedDefaultsPrecedence?: 'descendantWins' | 'ancestorWins';
  /** Optional enumerated flag controlling whether a boolean listed in its parent's `required` array, with no `default`
   * of its own, is populated with `false`, defaulting to `populateFalse`.
   * - `populateFalse`: A required boolean with no `default` is set to `false`, unless the values its schema lists leave
   *        `false` out
   * - `skip`: No value is synthesized; the property stays `undefined` until the user answers it, so `required` remains
   *        a validation concern
   */
  requiredBooleanDefault?: 'populateFalse' | 'skip';
}

/** Optional function that allows for custom merging of `allOf` schemas
 * @param schema - Schema with `allOf` that needs to be merged
 * @returns The merged schema
 */
export type CustomMergeAllOf<S extends StrictRJSFSchema = RJSFSchema> = (schema: S) => S;

/** The settings every `@rjsf/utils` schema function resolves schemas with. They generally do not change across a
 * `Form`, so the schema functions take them as one object and pass that object along to every schema function they
 * call, which keeps a `customMergeAllOf` or `defaultFormStateBehavior` from being dropped partway down a call chain.
 */
export interface SchemaContext<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType> {
  /** An implementation of the `ValidatorType` interface used to validate data against schemas */
  readonly validator: ValidatorType<S, F>;
  /** Optional function that allows for custom merging of `allOf` schemas */
  readonly customMergeAllOf?: CustomMergeAllOf<S>;
  /** Optional configuration object, if provided, allows users to override default form state behavior */
  readonly defaultFormStateBehavior?: DefaultFormStateBehavior;
  /** What an object naming neither `additionalProperties` nor `unevaluatedProperties` says about the keys its
   * `properties` and `patternProperties` leave over. `'allow'` reads it as the JSON Schema spec does, taking any such
   * key, so the form renders, adds and keeps them as it does for `additionalProperties: true`; `'forbid'`, the
   * default, offers none and prunes them.
   */
  readonly additionalPropertiesWhenAbsent?: 'forbid' | 'allow';
  /** The widgets the form registers, as a widget registered under a built-in alias such as `textarea` keeps a `type`
   * list on the type it resolves to. Only the names are read.
   */
  readonly widgets?: Readonly<Record<string, unknown>>;
  /** Set by `Form`, which hands `getDefaultFormState()` back the state it returned with an edit, so the defaults of
   * what the edit left alone are reused, see `REUSES_DEFAULTS_FLAG`
   */
  readonly [REUSES_DEFAULTS_FLAG]?: true;
}

/** What the defaults hand a field, which they fill it by, see `getFilledDefault()`. `{}` is the root's. A field's
 * children get theirs from `childFillOf()`, which reads what the field's own fill hands each of them only once one of
 * them asks
 */
export interface FieldFill {
  /** The defaults the field holding this one hands it */
  inheritedDefault?: unknown;
  /** The value an ancestor's `const` gives the field, which wins over the field's own `default` */
  inheritedConst?: unknown;
  /** Whether `inheritedConst` wins over a `const` of the field's own too, as inside the `anyOf`/`oneOf` option a field
   * shows under an object `const`
   */
  inheritedConstWins?: boolean;
  /** Whether the field is required where it sits: a property its object lists in `required`, undefined where that
   * object lists none, so its own properties read their requiredness as the root's do, or an item whose array is
   * required. Undefined for the root
   */
  isRequired?: boolean;
  /** For a property, whether the object holding it is required itself, undefined for the root or an object the
   * defaults reach with no `required` of its own
   */
  isParentRequired?: boolean;
  /** Whether the field is a property, whose default is written only where `emptyObjectFields` lets it be */
  isProperty?: boolean;
}

/** The props for the `getDefaultFormState()` schema function */
export interface GetDefaultFormStateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** The schema for which the default state is desired */
  schema: S;
  /** The current formData, if any, onto which to provide any missing defaults */
  formData?: T;
  /** The root schema, used to primarily to look up `$ref`s */
  rootSchema?: S;
  /** Optional flag, if true, cause undefined values to be added as defaults. If "excludeObjectChildren", cause
   * undefined values for this object and pass `includeUndefinedValues` as false when computing defaults for any nested
   * object properties. A key an object `const` doesn't name is left out even so, since the `const` rejects the object
   * listing it as undefined. Defaults to false.
   */
  includeUndefinedValues?: boolean | 'excludeObjectChildren';
  /** Optional flag, indicates whether or not initial defaults have been generated */
  initialDefaultsGenerated?: boolean;
  /** Optional uiSchema, used to apply `ui:emptyValue` and `ui:initialValue` as defaults */
  uiSchema?: UiSchema<T, S, F>;
  /** Optional `ui:definitions`, applied at every `$ref`-resolved node the same way `SchemaField` applies them.
   * Defaults to `uiSchema['ui:definitions']`; pass it explicitly when `uiSchema` is itself a sub-uiSchema (an array
   * item, a `oneOf`/`anyOf` option, `additionalProperties`, ...) that doesn't carry the root's own `ui:definitions`.
   */
  uiSchemaDefinitions?: UiSchemaDefinitions<S, F>;
  /** Optional option each field shows, by its path from `schema`, so a field offering `anyOf`/`oneOf` options that
   * holds data computes its defaults from its shown option. Without it, or for a field holding no data yet, the option
   * the data, or the field's `default`, matches best
   */
  fieldState?: FormFieldState<S>;
}

/** The interface representing a Date object that contains an optional time */
export interface DateObject {
  /** The year of the Date */
  year: number;
  /** The month of the Date */
  month: number;
  /** The day of the Date */
  day: number;
  /** The optional hours for the time of a Date */
  hour?: number;
  /** The optional minutes for the time of a Date */
  minute?: number;
  /** The optional seconds for the time of a Date */
  second?: number;
}

/** Properties describing a Range specification in terms of attribute that can be added to the `HTML` `<input>` */
export interface RangeSpecType {
  /** Specifies the interval between legal numbers in an input field */
  step?: number;
  /** Specifies a minimum value for an <input> element */
  min?: number;
  /** Specifies the maximum value for an <input> element */
  max?: number;
}

/** Properties describing a Range specification in terms of attribute that can be added to the `HTML` `<input>` */
export interface InputPropsType {
  /** Specifies the type of the <input> element */
  type: string;
  /** Specifies the interval between legal numbers in an input field or "any" */
  step?: number | 'any';
  /** Specifies a minimum value for an <input> element; accepts a number for numeric inputs or a string for date/time inputs */
  min?: number | string;
  /** Specifies the maximum value for an <input> element; accepts a number for numeric inputs or a string for date/time inputs */
  max?: number | string;
  /** Specifies the virtual keyboard to display for an <input> element, used in place of `type="number"` */
  inputMode?: 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  /** Specifies a regular expression the <input> element's value is checked against, used in place of `type="number"` */
  pattern?: string;
  /** Specifies the `autoComplete` value for an <input> element */
  autoComplete?: HTMLInputElement['autocomplete'];
  /** Specifies the `autoCapitalize` value for an <input> element */
  autoCapitalize?: HTMLInputElement['autocapitalize'];
  /** Specifies a filter for what file types the user can upload. */
  accept?: HTMLInputElement['accept'];
}

/** The list of path elements that represents where in the schema a field is located. When the item in the field list is
 * a string, then it represents the name of the property within an object. When it is a number, then it represents the
 * index within an array.
 *
 * For example:
 * `[]` represents the root object of the schema
 * `['foo', 'bar']` represents the `bar` element contained within the `foo` element of the schema
 * `['baz', 1]` represents the second element in the list `baz` of the schema
 */
export type FieldPathList = (string | number)[];

/** Dot string or segment list for `getFromSchema` / `findFieldInSchema` (same segment rules as {@link FieldPathList}). */
export type SchemaFieldPath = string | FieldPathList;

/** What a form shows beyond its schema and data, which a walk of its fields reads to see the fields on screen: the
 * option each field offering `anyOf`/`oneOf` options shows, and the collapsed `$ref` cycles the user expanded
 */
export interface FormFieldState<S extends StrictRJSFSchema = RJSFSchema> {
  /** The index of the option the field at `fieldPath` shows among its `options`, each retrieved for `formData`, -1 for
   * none. An index past them says the field shows an option outside them, as a custom field's own, whose data the
   * schema doesn't describe: the defaults then fold no option into the field and `omitExtraData()` keeps its data as
   * it is, while the `ui:required` walk, which checks the data as validation does, follows the listed option it matches
   */
  selectedOption(fieldPath: FieldPath, options: S[], formData: unknown, discriminator?: string): number;
  /** Whether the user expanded the collapsed `$ref` cycle at `fieldPath` */
  isExpanded(fieldPath: FieldPath): boolean;
  /** Whether the object field at `fieldPath`, offering `anyOf`/`oneOf` options, draws its Optional Data Controls beside
   * them, which keeps its selected option off screen until Add. `schema` carries the extra-key keywords of the option
   * shown. Without it, a field whose uiSchema names no `ui:field` does when it has properties of its own or room for
   * more keys, see `hasOwnContentBesideOptions()`
   */
  drawsControlsBesideOptions?(fieldPath: FieldPath, schema: S, uiSchema: GenericObjectType, formData: unknown): boolean;
  /** The type the fallback UI's selector is on at `fieldPath`, so the field on screen is the one for that type, or
   * `undefined` where the fallback UI doesn't render the field. `depth` counts the type selectors at the path, from 1
   * for the outermost, since an `anyOf`/`oneOf` option offering types of its own renders one below the field's.
   * Without it, none does
   */
  fallbackType?(
    fieldPath: FieldPath,
    schema: S,
    uiSchema: GenericObjectType,
    formData: unknown,
    depth: number,
  ): string | undefined;
  /** Whether `ArrayField` renders the field at `fieldPath` as one widget, as a multiple select, a group of checkboxes, a
   * file input or a custom widget, which holds `[]` with nothing chosen, so `ui:required` turns that down. Its `schema`
   * has the type the fallback UI's selector is on pinned where the fallback UI renders the field. Without it, an array
   * with `items` does where its schema is a multiple select or a files array, or its uiSchema names a widget, and no
   * field other than `ArrayField` or `SchemaField`
   */
  rendersArrayWidget?(fieldPath: FieldPath, schema: S, uiSchema: GenericObjectType, formData: unknown): boolean;
  /** The errors the form reports for `formData`, the root's data, which `omitExtraData()` compares to tell whether
   * dropping a key a `oneOf` needs adds one: none under `noValidate`, and those `transformErrors` leaves. Without it,
   * the errors the validator reports for the root schema
   */
  reportedErrors?: (formData: unknown) => RJSFValidationError[];
}

declare const FIELD_PATH_BRAND: unique symbol;

/** Type identifying a field: a canonical, escaped string path such as `friends[0].firstName`, with the root
 * form as the empty string. A string's identity is its value, so a `FieldPath` passed as a prop is stable across
 * renders for free and memo boundaries keep working without deep comparison. The `$id`, HTML `name` and segment
 * list are derived from it on demand by `fieldPathToId`, `fieldPathToName` and `fieldPathToList`.
 *
 * Branded so a plain string (such as a DOM id, which is also a string) cannot be passed where a `FieldPath` is
 * expected; construct one with `toFieldPath` or start from `ROOT_FIELD_PATH`. A `FieldPath` is still assignable
 * wherever a `string` is accepted.
 */
export type FieldPath = string & { readonly [FIELD_PATH_BRAND]: true };

/** The type for error produced by RJSF schema validation */
export interface RJSFValidationError {
  /** Name of the error, for example, "required" or "minLength" */
  name?: string;
  /** Message, for example, "is a required property" or "should NOT be shorter than 3 characters" */
  message?: string;
  /** An object with the error params returned by ajv
   * ([see doc](https://github.com/ajv-validator/ajv/tree/6a671057ea6aae690b5967ee26a0ddf8452c6297#error-parameters)
   * for more info)
   */
  params?: Record<string, unknown>;
  /** A string in Javascript property accessor notation to the data path of the field with the error, as
   * `pathToProperty()` writes it. For example, `.name`, `.list.0.name` or, for a key that is empty or holds a `.`, `[`
   * or `]`, `['a.b'].name`; `propertyToPath()` reads it back
   */
  property?: string;
  /** JSON pointer to the schema of the keyword that failed validation. For example, `#/fields/firstName/required`.
   * (Note: this may sometimes be wrong due to a [bug in ajv](https://github.com/ajv-validator/ajv/issues/512))
   */
  schemaPath?: string;
  /** Full error name, for example ".name is a required property" */
  stack: string;
  /** The title property for the failing field*/
  title?: string;
}

/** The type that describes an error in a field */
export type FieldError = string;

/** The type that describes the list of errors for a field */
export interface FieldErrors {
  /** The list of errors for the field */
  __errors?: FieldError[];
}

/** True when `V` is `any`, which a conditional type otherwise matches on every branch at once */
type IsAny<V> = 0 extends 1 & V ? true : false;

/** Values that are objects but hold no form fields of their own, so their error node has no children and their
 * uiSchema has no nested field entries.
 *
 * `createErrorHandler()` and `toErrorList()` recurse only into plain objects and arrays, so at runtime every class
 * instance is a leaf. TypeScript has no way to say "plain object", so this lists the built-in classes a form-data type
 * plausibly holds: the two a custom widget most commonly hands back (the built-in date and file widgets store strings),
 * and the collection, pattern, URL and promise classes whose non-method properties (`size`, `source`, `href`) would
 * otherwise be offered as field names. A user-defined class instance still gets its properties offered as children,
 * which accepts a node the runtime never builds.
 */
type AtomicValue =
  | Date
  | File
  | Blob
  | RegExp
  | URL
  | Promise<unknown>
  | Map<unknown, unknown>
  | Set<unknown>
  | WeakMap<WeakKey, unknown>
  | WeakSet<WeakKey>;

/** Marks the `length` of array data, so that it gets a `never` node while a field whose data is `never` keeps a leaf */
declare const arrayLength: unique symbol;
type ArrayLength = typeof arrayLength;

/** The data whose keys become the children of an error node for a value of type `V`.
 *
 * Normalizing the data type here is what keeps an error node a plain keyed object. Mapping over `keyof V` directly
 * would be a homomorphic mapped type, and those preserve arrays and primitives instead of describing a node, so
 * `ErrorSchema<string>` would resolve to `string`. An array contributes a node per index, because
 * `ErrorSchemaBuilder` writes numeric path segments as object keys and never as array indices. The conditional
 * distributes, so a union-typed value (a `oneOf`/`anyOf` property, say) contributes the children of every member it
 * can hold. `any` and `unknown` say nothing about what the data holds, so they contribute unconstrained children.
 */
// oxlint-disable-next-line typescript/no-explicit-any -- an unknown value's children are unconstrained nodes; with `unknown` the index signature would also have to hold `__errors`, so every untyped read would need narrowing
type ErrorTreeChildData<V> = unknown extends V ? Record<string, any> : ChildDataOf<NonNullable<V>>;

/** The child data one member of a value type contributes. `V` is naked so the conditional distributes over a union.
 *
 * A tuple keeps each declared position's own type, so index `0` of a `[string, { city: string }]` is a leaf while
 * index `1` has children. An array has no per-position type to keep, so it gets a numeric index signature holding the
 * element type; a tuple with a rest element gets both, and a declared position takes precedence over the index
 * signature because they live in the same object type rather than an intersection. Its `length` holds `ArrayLength`,
 * whose node is `never`, so a JS array, which that index signature would otherwise accept, is rejected as the node: the
 * trees `toErrorSchema()` and `createErrorHandler()` build key the items by index in a plain object. A union member
 * with a `length` field keeps it.
 */
type ChildDataOf<V> = V extends readonly unknown[]
  ? { [key in Extract<keyof V, `${number}`> | (number extends V['length'] ? number : never)]: V[key] } & {
      length: ArrayLength;
    }
  : V extends AtomicValue
    ? Record<never, never>
    : V extends object
      ? V
      : Record<never, never>;

/** The keys contributed by every member of a union of child data types */
type ChildKeys<D> = D extends unknown ? keyof D : never;

/** The child data every member of `D` holds at `key`, for the members that have one */
type ChildAt<D, K extends PropertyKey> = D extends unknown ? (K extends keyof D ? D[K] : never) : never;

/** Whether `V` is the `ArrayLength` marker itself. `never` extends every type, so it is ruled out first */
type IsArrayLength<V> = [V] extends [never] ? false : [V] extends [ArrayLength] ? true : false;

/** A child error node. `any` short-circuits so that data of an unconstrained type keeps an unconstrained node, and the
 * `ArrayLength` an array's `length` holds becomes `never` */
type ErrorTreeChild<V, Node> =
  // oxlint-disable-next-line typescript/no-explicit-any -- see `ErrorTreeChildData`: an unconstrained child node stays `any`
  IsAny<V> extends true ? any : IsArrayLength<V> extends true ? never : ErrorTree<V, Node>;

/** The recursive error tree for data of type `V`, carrying `Node` at every level.
 *
 * Children are optional because the tree is sparse: `toErrorSchema()` and `createErrorHandler()` only create a node
 * for data that is actually present.
 */
type ErrorTree<V, Node> = Node & {
  [key in ChildKeys<ErrorTreeChildData<V>>]?: ErrorTreeChild<ChildAt<ErrorTreeChildData<V>, key>, Node>;
};

/** Type describing a recursive structure of `FieldErrors`s for the data of type `T` */
export type ErrorSchema<T = unknown> = ErrorTree<T, FieldErrors>;

/** Type that describes the list of errors for a field being actively validated by a custom validator */
export type FieldValidation = FieldErrors & {
  /** Function that will add a new `message` to the list of errors */
  addError: (message: string) => void;
};

/** Type describing a recursive structure of `FieldValidation`s for the data of type `T` */
export type FormValidation<T = unknown> = ErrorTree<T, FieldValidation>;

/** The base properties passed to various RJSF components. */
export interface RJSFBaseProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** The schema object for the field being described */
  readonly schema: S;
  /** The uiSchema object for this base component */
  readonly uiSchema?: UiSchema<T, S, F>;
  /** The `registry` object */
  readonly registry: Registry<T, S, F>;
}

export type CyclicSchemaExpandProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The id of the field in the hierarchy */
  id: string;
  /** The unique name of the field, usually derived from the name of the property in the JSONSchema */
  name: string;
  /** Callback used to mark a cyclic scheme element as expanded */
  onExpand: (id: string) => void;
};

/** The properties that are passed to an `ErrorListTemplate` implementation */
export type ErrorListProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The errorSchema constructed by `Form` */
  errorSchema: ErrorSchema<T>;
  /** An array of the errors */
  errors: RJSFValidationError[];
};

/** The properties that are passed to an `FieldErrorTemplate` implementation */
export type FieldErrorProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The errorSchema constructed by `Form` */
  errorSchema?: ErrorSchema<T>;
  /** An array of the errors */
  errors?: (string | ReactElement)[];
  /** The id of the field in the hierarchy */
  id: string;
};

/** The properties that are passed to an `FieldHelpTemplate` implementation */
export type FieldHelpProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The help information to be rendered */
  help?: string | ReactElement;
  /** The id of the field in the hierarchy */
  id: string;
  /** Flag indicating whether there are errors associated with this field */
  hasErrors?: boolean;
  /** The plan of the field, whose help id the help takes: an option showing help of its own beneath its field's takes
   * `optionHelpId()` rather than repeating `helpId(id)`
   */
  presentation?: FieldPresentation;
};

/** The open part of a props type, intersected with its declared props: `object` takes a value typed by an interface,
 * which has no index signature, and `Record` lets an object literal carry props that aren't declared
 */
export type OpenProps = object | Record<string, unknown>;

/** The properties that are passed to a `GridTemplate`, along with the theme's own grid props */
export type GridTemplateProps = OpenProps & {
  /** The contents of the grid template */
  children?: ReactNode;
  /** Optional flag indicating whether the grid element represents a column, necessary for themes which have components
   * for Rows vs Columns. NOTE: This is falsy by default when not specified
   */
  column?: boolean;
  /** For a column, the id of the first field it holds; for a row, or a column holding no field of its own, the id of the
   * field whose layout grid holds it. A theme names it in the warnings it logs and keeps it off the element it renders
   */
  fieldId?: string;
  /** How many twelfths of a row a column spans, which every theme's `GridTemplate` converts to its own grid. A theme's
   * own width prop, such as mui's `size`, wins over it. Half steps, such as `4.5`, work where the theme's grid supports
   * them: natively in antd (as 24ths), mui and mantine, and in daisyui; the other themes need whole numbers
   */
  span?: number;
  /** The class names to add to the grid element */
  className?: string;
  /** The style to apply to the grid element */
  style?: CSSProperties;
};

/** The set of `Fields` stored in the `Registry` */
export type RegistryFieldsType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = Record<string, Field<T, S, F>>;

/** The set of `Widgets` stored in the `Registry` */
export type RegistryWidgetsType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = Record<string, Widget<T, S, F>>;

/** The properties that are passed to a `MarkdownTemplate` implementation */
export type MarkdownTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = Pick<RJSFBaseProps<T, S, F>, 'uiSchema' | 'registry'> & {
  /** The markdown text to render */
  children: string;
};

/** The templates RJSF declares. Separate from `TemplatesType` because `Omit` with literal keys on a type with a string
 * index signature collapses to that signature, so `Omit<TemplatesType, 'ButtonTemplates'>` would leave every template
 * unchecked
 */
// oxlint-disable-next-line typescript/consistent-type-definitions -- an interface gets no implicit index signature, so it wouldn't fit `CustomTemplateEntries`
export type DeclaredTemplatesType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = {
  /** The template to use while rendering normal or fixed array fields */
  ArrayFieldTemplate: SlotComponent<ArrayFieldTemplateProps<T, S, F>>;
  /** The template to use while rendering the description for an array field */
  ArrayFieldDescriptionTemplate: SlotComponent<ArrayFieldDescriptionProps<T, S, F>>;
  /** The template to use while rendering the buttons for an item in an array field */
  ArrayFieldItemButtonsTemplate: SlotComponent<ArrayFieldItemButtonsTemplateProps<T, S, F>>;
  /** The template for expanding and collapsing an array item */
  ArrayFieldItemCollapseTemplate: SlotComponent<ArrayFieldItemCollapseTemplateProps<T, S, F>>;
  /** The template to use while rendering an item in an array field */
  ArrayFieldItemTemplate: SlotComponent<ArrayFieldItemTemplateProps<T, S, F>>;
  /** The template to use while rendering the title for an array field */
  ArrayFieldTitleTemplate: SlotComponent<ArrayFieldTitleProps<T, S, F>>;
  /** The template to use while rendering the standard html input */
  BaseInputTemplate: SlotComponent<BaseInputTemplateProps<T, S, F>>;
  /** The template to use while rendering the cyclic schema expand controls */
  CyclicSchemaExpandTemplate: SlotComponent<CyclicSchemaExpandProps<T, S, F>>;
  /** The template to use for rendering the description of a field */
  DescriptionFieldTemplate: SlotComponent<DescriptionFieldProps<T, S, F>>;
  /** The template to use while rendering the errors for the whole form */
  ErrorListTemplate: SlotComponent<ErrorListProps<T, S, F>>;
  /** The template to use while rendering a fallback field for schemas that have an empty or unknown 'type' */
  FallbackFieldTemplate: SlotComponent<FallbackFieldTemplateProps<T, S, F>>;
  /** The template to use while rendering the errors for a single field */
  FieldErrorTemplate: SlotComponent<FieldErrorProps<T, S, F>>;
  /** The template to use while rendering the errors for a single field */
  FieldHelpTemplate: SlotComponent<FieldHelpProps<T, S, F>>;
  /** The template to use while rendering a field */
  FieldTemplate: SlotComponent<FieldTemplateProps<T, S, F>>;
  /** The template to use to render a Grid element */
  GridTemplate: SlotComponent<GridTemplateProps>;
  /** The template to use for rendering markdown text in descriptions, help text and translatable strings. The core
   * default renders it as plain text so no markdown library is bundled; `@rjsf/core/markdown` provides one built on
   * `markdown-to-jsx`.
   */
  MarkdownTemplate: SlotComponent<MarkdownTemplateProps<T, S, F>>;
  /** The template to use while rendering a multi-schema field (i.e. anyOf, oneOf) */
  MultiSchemaFieldTemplate: SlotComponent<MultiSchemaFieldTemplateProps<T, S, F>>;
  /** The template to use while rendering an object */
  ObjectFieldTemplate: SlotComponent<ObjectFieldTemplateProps<T, S, F>>;
  /** The template to use while rendering the Optional Data field controls */
  OptionalDataControlsTemplate: SlotComponent<OptionalDataControlsTemplateProps<T, S, F>>;
  /** The template to use for rendering the title of a field */
  TitleFieldTemplate: SlotComponent<TitleFieldProps<T, S, F>>;
  /** The template to use for rendering information about an unsupported field type in the schema */
  UnsupportedFieldTemplate: SlotComponent<UnsupportedFieldProps<T, S, F>>;
  /** The template to use for rendering a field that allows a user to add additional properties */
  WrapIfAdditionalTemplate: SlotComponent<WrapIfAdditionalTemplateProps<T, S, F>>;
  /** The set of templates associated with buttons in the form */
  ButtonTemplates: {
    /** The template to use for the main `Submit` button  */
    SubmitButton: SlotComponent<SubmitButtonProps<T, S, F>>;
    /** The template to use for the Add button used for AdditionalProperties and Array items */
    AddButton: SlotComponent<IconButtonProps<T, S, F>>;
    /** The template to use for the Copy button used for Array items */
    CopyButton: SlotComponent<IconButtonProps<T, S, F>>;
    /** The template to use for the Move Down button used for Array items */
    MoveDownButton: SlotComponent<IconButtonProps<T, S, F>>;
    /** The template to use for the Move Up button used for Array items */
    MoveUpButton: SlotComponent<IconButtonProps<T, S, F>>;
    /** The template to use for the Remove button used for AdditionalProperties and Array items */
    RemoveButton: SlotComponent<IconButtonProps<T, S, F>>;
    /** The template to use for the Clear button used for input fields */
    ClearButton: SlotComponent<IconButtonProps<T, S, F>>;
  };
};

/** A custom entry of `TemplatesType`, a template or a named group of them, whose props only its lookup knows */
export type CustomTemplateEntries = Record<
  string,
  SlotComponent<never> | Record<string, SlotComponent<never> | undefined> | undefined
>;

/** The set of RJSF templates that can be overridden by themes or users */
export type TemplatesType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = DeclaredTemplatesType<T, S, F> & CustomTemplateEntries;

/** Any subset of the templates, as the `templates` prop of `Form` and a theme's `templates` take: each declared template,
 * each button of `ButtonTemplates` on its own, and custom entries
 */
export type PartialTemplatesType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = Partial<Omit<DeclaredTemplatesType<T, S, F>, 'ButtonTemplates'>> & {
  ButtonTemplates?: Partial<DeclaredTemplatesType<T, S, F>['ButtonTemplates']>;
} & CustomTemplateEntries;

/** The options RJSF reads from `ui:globalOptions`, as fallbacks for a field that sets none of its own. These are the
 * only ones it reads there: any other option is set per field, and a key outside this list belongs to an extension.
 */
export interface GlobalUISchemaOptionsKeys {
  /** Flag, if set to `false`, new items cannot be added to array fields, unless overridden (defaults to true) */
  addable?: boolean;
  /** Flag, if set to `true`, array items can be copied (defaults to false) */
  copyable?: boolean;
  /** Flag, if set to `false`, array items cannot be ordered (defaults to true) */
  orderable?: boolean;
  /** Flag, if set to `false`, array items will not be removable (defaults to true) */
  removable?: boolean;
  /** Field labels are rendered by default. Labels may be omitted by setting the `label` option to `false` */
  label?: boolean;
  /** Flag, if set to `true`, will allow the text input fields to be cleared
   */
  allowClearTextInputs?: boolean;
  /** When using `additionalProperties`, key collision is prevented by appending a unique integer to the duplicate key.
   * This option allows you to change the separator between the original key name and the integer. Default is "-"
   */
  duplicateKeySuffixSeparator?: string;
  /** Enables the displaying of description text that contains markdown, rendered through the registered
   * `MarkdownTemplate`
   */
  enableMarkdownInDescription?: boolean;
  /** Enables the displaying of help text that contains markdown, rendered through the registered `MarkdownTemplate`
   */
  enableMarkdownInHelp?: boolean;
  /** Enables the rendering of the Optional Data Field UI for specific types of schemas, either `object`, `array` or
   * both. To disable the Optional Data Field UI for a specific field, provide an empty array within the UI schema.
   */
  enableOptionalDataFieldForType?: ('object' | 'array')[];
  /** Controls how enum-backed widgets (select, radio, checkboxes) encode option values
   *  in their DOM `value` attributes.
   *
   *  - `'indexed'` (default): options are encoded as their array index. This is the
   *    historical behavior and keeps object/array enum values addressable without
   *    stringifying them.
   *  - `'realValue'`: string, number and boolean option values are stringified directly
   *    (e.g. `"foo"`, `"42"`, `"true"`). This enables native form submission and browser
   *    autocomplete since the submitted value matches the enum value. Object, array and
   *    `null` values are encoded as their index behind the `__rjsf_index:` prefix
   *    (e.g. `"__rjsf_index:2"`), since `String(obj)` would produce `"[object Object]"`
   *    and `String(null)` would collide with a `"null"` string option. So is the empty
   *    string, which would collide with the select's empty placeholder, and so are options
   *    whose `String()` is the same, such as `1` and `'1'`, which would collide with each other.
   *
   *  The form data passed to `onChange` is always the typed enum value; this option
   *  only affects the DOM-level encoding.
   */
  optionValueFormat?: OptionValueFormat;
  /** Controls how a deprecated property is rendered.
   * - `hide`: The field is completely hidden (via the `hidden` prop passed to FieldTemplate).
   * - `disable`: The field is rendered but disabled.
   * - `label` (default): The field is rendered with "(deprecated)" appended to its label.
   */
  deprecatedHandling?: 'hide' | 'disable' | 'label';
}

/** The templates `getTemplates()` reads from a field's options: every one `DeclaredTemplatesType` declares but
 * `ButtonTemplates`. Derived rather than listed, so that a template a later release declares fails typecheck until
 * `RESERVED_UI_OPTION_NAMES` lists it
 */
type OverridableTemplateName = Exclude<keyof DeclaredTemplatesType, 'ButtonTemplates'>;

/** The names an extension of `GlobalUISchemaOptions` may not reuse: every option name RJSF reads for a field, and
 * `definitions` and `globalOptions`, which only the root uiSchema's `ui:` keys set. The registry hands an extension's
 * keys to every field along with RJSF's own, so a per-field name would act as the option RJSF reads per field, and no
 * field could override the other two, since `ui:options` doesn't take them. `fieldReplacesAnyOrOneOf` is a per-field
 * name, since `getUiOptions()` returns `ui:fieldReplacesAnyOrOneOf` as an option too, and so are `enumOptions`, which a
 * field computes and hands its widget beside the options, and every template `getTemplates()` reads from a field's
 * options, the ones `ui:options` doesn't declare included. A theme whose widgets read more lists them in the `Reserved`
 * its `<Theme>GlobalUISchemaOptions` checks a user's extension against.
 */
export type ReservedUiOptionName =
  | keyof UIOptionsDeclaredType
  | 'fieldReplacesAnyOrOneOf'
  | 'definitions'
  | 'globalOptions'
  | 'enumOptions'
  | OverridableTemplateName;

/** Checks the keys an extension of `GlobalUISchemaOptions` adds: each one also in `Reserved` is mapped to `never`, so
 * an extension declaring one doesn't satisfy it, and so is an extension with a string index signature, which would
 * cover every reserved key at once.
 */
export type GlobalUISchemaOptionsExtensions<
  E,
  Reserved extends PropertyKey = ReservedUiOptionName,
> = string extends keyof E ? never : { [K in keyof E]: K extends Reserved ? never : E[K] };

/** The `ui:globalOptions` RJSF reads, plus the `UserExtensions` a user's own components read, whose keys may not
 * reuse any option name RJSF declares. A value with extensions is assignable to the plain `GlobalUISchemaOptions` every RJSF API takes, so
 * check a literal against the extended type where it is declared, then hand it on.
 */
export type GlobalUISchemaOptions<
  UserExtensions extends GlobalUISchemaOptionsExtensions<UserExtensions> = Record<never, never>,
> = GlobalUISchemaOptionsKeys & UserExtensions;

/** The `ui:globalOptions` of a theme that reads some of its own: its `ThemeExtensions` may not reuse an option name
 * RJSF declares, and a user's `UserExtensions` may reuse neither those nor the theme's.
 */
export type ThemeGlobalUISchemaOptions<
  ThemeExtensions extends GlobalUISchemaOptionsExtensions<ThemeExtensions>,
  UserExtensions extends GlobalUISchemaOptionsExtensions<UserExtensions, ReservedUiOptionName | keyof ThemeExtensions> =
    Record<never, never>,
> = GlobalUISchemaOptionsKeys & ThemeExtensions & UserExtensions;

/** The set of options from the `Form` that will be available on the `Registry` for use in everywhere the `registry` is
 * available.
 */
export interface GlobalFormOptions {
  /** To avoid collisions with existing ids in the DOM, it is possible to change the prefix used for ids;
   * Default is `root`. This prop is passed to the `toFilePathId()` function within the RJSF field implementations.
   */
  readonly idPrefix: string;
  /** To avoid using a path separator that is present in field names, it is possible to change the separator used for
   * ids; Default is `_`. This prop is passed to the `toFilePathId()` function within the RJSF field implementations.
   */
  readonly idSeparator: string;
  /** Optional function to generate custom HTML name attributes for form elements. Receives the field path segments
   * and element type (object or array), and returns a custom name string. This allows backends like PHP/Rails
   * (`root[tasks][0][title]`) or Django (`root__tasks-0__title`) to receive form data in their expected format.
   */
  readonly nameGenerator?: NameGeneratorFunction;
  /**
   * Boolean flag that, when set to true, will cause the form to use a fallback UI when encountering a schema type that
   * is not supported by RJSF or a custom field. When false, the UnsupportedField error component will be shown instead.
   */
  readonly useFallbackUiForUnsupportedType?: boolean;
}

/** The object containing the registered core, theme and custom fields and widgets as well as the root schema, form
 * context, schema utils and templates.
 */
export interface Registry<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** The set of all fields used by the `Form`. Includes fields from `core`, theme-specific fields and any custom
   * registered fields
   */
  readonly fields: RegistryFieldsType<T, S, F>;
  /** The set of templates used by the `Form`. Includes templates from `core`, theme-specific templates and any custom
   * registered templates
   */
  readonly templates: TemplatesType<T, S, F>;
  /** The set of all widgets used by the `Form`. Includes widgets from `core`, theme-specific widgets and any custom
   * registered widgets
   */
  readonly widgets: RegistryWidgetsType<T, S, F>;
  /** Which parts of a field each registered field and widget draws itself, merged from the declarations of `core`, the
   * theme and the `Form`'s `presentation` prop by `mergeThemePresentation()`
   */
  readonly presentation: MergedThemePresentation;
  /** The class names the elements `@rjsf/core` renders carry, by element, merged from `core`'s defaults, the theme's
   * `classMap` and the `Form`'s `classMap` prop by `buildRegistry()`
   */
  readonly classMap: MergedClassMap;
  /** The `formContext` object that was passed to `Form` */
  readonly formContext: F;
  /** The root schema, as passed to the `Form`, which can contain referenced definitions */
  readonly rootSchema: S;
  /** The current implementation of the `SchemaUtilsType` (from `@rjsf/utils`) in use by the `Form`.  Used to call any
   * of the validation-schema-based utility functions
   */
  readonly schemaUtils: SchemaUtilsType<T, S, F>;
  /** The string translation function to use when displaying any of the RJSF strings in templates, fields or widgets */
  readonly translateString: (stringKey: TranslatableString, params?: string[]) => string;
  /** The global Form Options that are available for all templates, fields and widgets to access */
  readonly globalFormOptions: GlobalFormOptions;
  /** The optional global UI Options that are available for all templates, fields and widgets to access */
  readonly globalUiOptions?: GlobalUISchemaOptions;
  /** The optional uiSchema definitions extracted from the root uiSchema, keyed by `$ref` paths.
   * Used to automatically apply uiSchema when a schema with a matching `$ref` is resolved.
   */
  readonly uiSchemaDefinitions?: UiSchemaDefinitions<S, F>;
}

/** The properties that are passed to a `Field` implementation */
export interface FieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>
  extends
    RJSFBaseProps<T, S, F>,
    Pick<HTMLAttributes<HTMLElement>, Exclude<keyof HTMLAttributes<HTMLElement>, 'onBlur' | 'onFocus' | 'onChange'>> {
  /** The `FieldPath` identifying this field in the form */
  fieldPath: FieldPath;
  /** The id of the field in the hierarchy */
  id: string;
  /** The data for this field */
  formData?: T;
  /** The tree of errors for this field and its children */
  errorSchema?: ErrorSchema<T>;
  /** The field change event handler; called with the value at the `FieldPath` it names, which is this field's own value
   * or one nested inside it (the root of the form is `''`), an optional ErrorSchema holding the errors this field
   * itself raises at that path, never the `errorSchema` prop handed back, and the optional id of the field being changed
   */
  onChange: Bivariant<[newValue: unknown, fieldPath: FieldPath, es?: ErrorSchema<T>, id?: string]>;
  /** The input blur event handler; call it with the field id and value */
  onBlur: (id: string, value: unknown) => void;
  /** The input focus event handler; call it with the field id and value */
  onFocus: (id: string, value: unknown) => void;
  /** A boolean value stating if the field should autofocus */
  autofocus?: boolean;
  /** A boolean value stating if the field is disabled */
  disabled?: boolean;
  /** A boolean value stating if the field is hiding its errors */
  hideError?: boolean;
  /** A boolean value stating if the field is read-only */
  readonly?: boolean;
  /** The required status of this field */
  required?: boolean;
  /** The unique name of the field, usually derived from the name of the property in the JSONSchema */
  name: string;
  /** An array of strings listing the field's own error messages, which its `errorSchema` doesn't hold. It carries them
   * whatever `hideError` says, so that a field can render them its own way. It is unset for a field rendered beside a
   * `oneOf`/`anyOf` option selector, which is handed them instead
   * @deprecated Kept through v7 for a field rendered without a plan: read the plan's `presentation.errors.messages`
   *   for the messages the field draws itself, with `ui:hideError` applied, where `presentation.errors.by` is
   *   `'self'`, since the template draws them under `'template'`, not `getErrorsToDraw()`, which gives a field drawing
   *   them itself none, so that a widget it spreads its plan into doesn't draw them again, and
   *   `presentation.errors.own` for an error state. Beside a selector, the plan keeps the field's
   *   errors, which its template draws, so the field shows as invalid along with the selector
   */
  rawErrors?: string[];
  /** Whether the parent schema forbids the key of this `additionalProperties` property, which `SchemaField` hands its
   * `FieldTemplate` and `WrapIfAdditionalTemplate`, and the field it renders
   */
  keyNotAllowed?: boolean;
  /** The callback `ObjectField` hands the `SchemaField` of every property it renders, additional or not, to rename its
   * key, which `SchemaField` hands its `FieldTemplate`
   */
  onKeyRename?: (newKey: string) => void;
  /** The callback `ObjectField` hands every property it renders to rename its key to the value of the blurred input */
  onKeyRenameBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  /** The callback `ObjectField` hands every property it renders to remove it */
  onRemoveProperty?: () => void;
  /** For an `additionalProperties` property, the key names it can be renamed to, when the parent schema's
   * `propertyNames` lists them
   */
  propertyNamesEnum?: string[];
  /** For an array item, its index in the array, which `ArrayField` hands the item's field */
  index?: number;
  /** For a `oneOf`/`anyOf` field, the option schemas `SchemaField` retrieved for its data, which it hands the
   * `AnyOfField` or `OneOfField` it renders
   */
  options?: S[];
  /** The plan `SchemaField` built for the field: who draws its label, description, help and errors, under which ids,
   * and the attributes its control carries. Set on the field `SchemaField` renders, not on the `SchemaField` itself,
   * which builds it. Its `'self'` is this field's: a widget the field spreads its props into draws none of the label,
   * description and errors the field draws itself, as `drawnByField` lists them, so a field leaving them to that widget
   * declares `WIDGET_FIELD_PRESENTATION`
   */
  presentation?: FieldPresentation;
}

/** Who draws one part of a field: its `FieldTemplate`, or the field or widget component itself. `widget` is for a field
 * component that renders a single widget and leaves the part to whoever that widget says draws it
 */
export type PartOwner = 'template' | 'self' | 'widget';

/** The parts of a field a template or a component can draw */
export type PresentationPart = 'label' | 'description' | 'errors' | 'help';

/** Which parts of a field a field or widget component draws itself. A part a widget's declaration leaves out takes the
 * theme's `default`, or else is drawn by the template; one a field's leaves out takes the theme's `fieldDefault`, or
 * else the field default, which draws its own label and description and leaves its errors and help to the template
 */
export interface PresentationDeclaration<Owner extends PartOwner = PartOwner> {
  /** Who draws the label naming the field's control */
  label?: Owner;
  /** Who draws the field's description */
  description?: Owner;
  /** Who draws the field's errors. A component drawing them itself promises one element carrying the id its plan's
   * `errors` gives, `errorId()` of the id the component renders under, whenever there are messages to show, and none
   * when there are not
   */
  errors?: Owner;
  /** Who draws the field's `ui:help` */
  help?: Owner;
  /** How a label the template draws reaches the control: its `for`, or the control pointing `aria-labelledby` at the
   * id the field's plan gives the label, `fieldLabelId(id)` unless a label a field above draws already takes it, which
   * a group of controls needs since `for` names a single element
   */
  labelledBy?: 'for' | 'aria-labelledby';
  /** Where a label the component draws itself sits: `'above'` its control, as a theme's text input draws its label over
   * the input, or `'beside'` it, as a checkbox draws its own. It says nothing of a label the template draws. Left out, a
   * self-drawn label isn't taken to sit above the control. `@rjsf/core` reads it for two things: an array item's
   * `displayLabel`, which lays the item's buttons out level with the control below a label above it, and, where a theme's
   * `FallbackField` draws its own label, the fallback UI handing a boolean's description down below its type selector to
   * a control declared `'beside'`
   */
  labelPlacement?: 'above' | 'beside';
  /** Whether the control, left alone, already holds `false`, as an unchecked checkbox or switch does where its field
   * renders a `boolean`, which `getDefaultFormState()` seeds a required one with. A native `required` would then fail a
   * value the schema accepts, so `@rjsf/core` plans the control as required only where the schema demands `true`
   * (#5388), and as any other control where its field renders another type, as a `type` list's string field renders a
   * switch. `@rjsf/core`'s `StringField` also reads it to hand such a widget on a string with a string `const` a
   * boolean, writing the `const` when it is checked and clearing the field when it is not (#3882). A fact about one
   * control, so it is declared under the key of the widget, or of a field drawing the control itself, and the blanket
   * `default` and `fieldDefault` of a `ThemePresentation` take none
   */
  uncheckedIsFalse?: boolean;
  /** The widget a boolean renders with when its `uiSchema` names none, as an alias or a registry key. Read only under
   * `BooleanField`: it is the widget `@rjsf/core`'s `BooleanField` renders in place of its checkbox, and the one
   * `SchemaField` plans a component registered under that key with, so a replacement rendering another widget, such as
   * radios, is planned by that widget's declaration. A `ui:widget` still takes its place. Under any other key it is
   * ignored, with a warning in development, as `StringField` picks among many defaults by the schema. A field's alone,
   * so a widget's declaration and the blanket `default` and `fieldDefault` take none
   */
  widget?: string;
}

/** A widget's `PresentationDeclaration`, which has no widget beneath it to leave a part to */
export type WidgetPresentationDeclaration = Omit<PresentationDeclaration<Exclude<PartOwner, 'widget'>>, 'widget'>;

/** A declaration every component takes, so it leaves out what describes one control */
type BlanketPresentationDeclaration = Omit<WidgetPresentationDeclaration, 'uncheckedIsFalse'>;

/** A `PresentationDeclaration` with every part settled on the template or the component, as
 * `getPresentationDeclaration()` returns it, with `uncheckedIsFalse` left out where nothing declares it, and
 * `labelPlacement` where nothing declares it or the template draws the label
 */
export type ResolvedPresentationDeclaration = Required<
  Omit<WidgetPresentationDeclaration, 'uncheckedIsFalse' | 'labelPlacement'>
> &
  Pick<WidgetPresentationDeclaration, 'uncheckedIsFalse' | 'labelPlacement'> & {
    /** The label, description and errors the field's own declaration settles on `'self'`, rather than the widget it
     * leaves them to, left out where there are none
     */
    drawnByField?: readonly ('label' | 'description' | 'errors')[];
  };

/** The declarations a theme registers for the components it provides, keyed by the registry key each is registered
 * under, so a component replacing another under the same key draws what that key declares. A component given
 * directly, as a `ui:field` or `ui:widget`, is found by identity among the registered ones and takes the declaration
 * for the first key it is registered under that declares it; nothing is declared on the component itself, so a wrapper
 * such as `memo()` can't lose it
 */
export interface ThemePresentation {
  /** What every widget draws for a part this layer's own entry for it doesn't declare, custom and unregistered widgets
   * included, e.g. a theme whose widgets all draw their own label. `mergeThemePresentation()` layers it beneath this
   * layer's own entry for every key, so it overrides the parts it declares in the layers beneath it, even under a key
   * one of them declares
   */
  default?: BlanketPresentationDeclaration;
  /** Declarations for widgets, by the key they are registered under */
  widgets?: Readonly<Record<string, WidgetPresentationDeclaration>>;
  /** Declarations for fields, by the key they are registered under */
  fields?: Readonly<Record<string, PresentationDeclaration>>;
  /** What every field draws for a part its merged entry doesn't declare, custom fields included, over the field default
   * of drawing its own label and description, e.g. a theme whose template draws every description. It is also what a
   * part a field leaves to its widget falls back to when the field renders none. Unlike `default`, it sits beneath the
   * merged entries rather than beneath each layer's own, so it can't override a part a lower layer declares under a
   * key, such as a field leaving its parts to its widget. Its `labelledBy` reaches only fields that render no widget, or
   * keep their label over a widget declaring none, since the widget a field renders knows how its control is named. A
   * `default` declaring `labelledBy` is what every widget declares, so it beats this one for a field rendering a widget
   */
  fieldDefault?: BlanketPresentationDeclaration;
  /** Where the theme's `SelectWidget` draws the selected option's description beside a description it draws itself, so
   * `widgetAriaProps()` announces them in the order they are drawn, `'afterDescription'` where no layer declares it.
   * Among the parts the `FieldTemplate` draws, the select and its option's description sit in `children`, so
   * `fieldTemplateOrder` places them. A form whose `SelectWidget` draws them elsewhere than its theme's declares its own
   */
  selectedOptionDescription?: SelectedOptionDescriptionPlacement;
  /** The order the theme's `FieldTemplate` draws a field's description and help in around its `children`, so
   * `resolveFieldPresentation()` lists them in the order they are drawn, `['description', 'children', 'help']` where no
   * layer declares it. An `anyOf`/`oneOf` option's template draws inside its field's `children`, so a part listed after
   * `'children'` is drawn after the option's parts, and one listed before it before them
   */
  fieldTemplateOrder?: FieldTemplateOrder;
}

/** The parts a `FieldTemplate` draws around its `children`, in the order it draws them */
export type FieldTemplateOrder =
  | readonly ['description', 'children', 'help']
  | readonly ['description', 'help', 'children']
  | readonly ['help', 'description', 'children']
  | readonly ['help', 'children', 'description']
  | readonly ['children', 'description', 'help']
  | readonly ['children', 'help', 'description'];

/** Where a `SelectWidget` draws the selected option's description beside a description it draws itself: after it, or
 * before it
 */
export type SelectedOptionDescriptionPlacement = 'afterDescription' | 'beforeDescription';

/** A form's `ThemePresentation` once `mergeThemePresentation()` merged its layers: an entry in `widgets` for every key
 * any layer declares, with each layer's `default` beneath that layer's own entry, the layered `default` for a key no
 * layer declares, the layered `fieldDefault`, and the top layer's `selectedOptionDescription` and `fieldTemplateOrder`
 * that declares one
 */
export type MergedThemePresentation = Required<
  Omit<ThemePresentation, 'selectedOptionDescription' | 'fieldTemplateOrder'>
> &
  Pick<ThemePresentation, 'selectedOptionDescription' | 'fieldTemplateOrder'>;

/** The class names a theme or a form gives the elements `@rjsf/core` renders, one key per element rather than per
 * concept, since CSS frameworks put a concept's class on different elements: Bootstrap 3 puts `checkbox` on the
 * wrapper, daisyUI on the `<input>`. A key's value replaces the class the layer beneath gives its element. The one key
 * named after a state, `disabled`, is added to an option in that state beside its own key's; any other state is a
 * `data-*` attribute a theme selects on
 */
export interface ClassMap {
  /** The `<input>` of `BaseInputTemplate`, other than a file or range input, which `fileInput` and `rangeInput` style */
  input?: string;
  /** The `<select>` of `SelectWidget` */
  select?: string;
  /** The `<textarea>` of `TextareaWidget` */
  textarea?: string;
  /** The `<input type="file">` of `BaseInputTemplate`, which `FileWidget` renders */
  fileInput?: string;
  /** The `<input type="range">` of `BaseInputTemplate`, which `RangeWidget` renders */
  rangeInput?: string;
  /** The `<div>` of `RangeWidget`, around its input and the value beside it */
  rangeWrapper?: string;
  /** The `<div>` around a checkbox and its label, in `CheckboxWidget` and `CheckboxesWidget`'s stacked options */
  checkboxWrapper?: string;
  /** The `<label>` inside a `checkboxWrapper` */
  checkboxLabel?: string;
  /** The `<input type="checkbox">` of `CheckboxWidget` and of each of `CheckboxesWidget`'s options */
  checkboxInput?: string;
  /** The `<label>` of one of `CheckboxesWidget`'s inline options, which has no wrapper */
  checkboxInlineLabel?: string;
  /** The `<div>` around one of `RadioWidget`'s stacked options and its label */
  radioWrapper?: string;
  /** The `<label>` inside a `radioWrapper` */
  radioLabel?: string;
  /** The `<input type="radio">` of each of `RadioWidget`'s options */
  radioInput?: string;
  /** The `<label>` of one of `RadioWidget`'s inline options, which has no wrapper */
  radioInlineLabel?: string;
  /** Added to a `checkboxWrapper`, `checkboxInlineLabel`, `radioWrapper` or `radioInlineLabel` whose option is disabled
   * or read-only
   */
  disabled?: string;
  /** The `<ul>` of `AltDateWidget`'s date parts and buttons */
  altDateList?: string;
  /** Each `<li>` of `altDateList` */
  altDateListItem?: string;
  /** `AltDateWidget`'s Now `<button>` */
  altDateNowButton?: string;
  /** `AltDateWidget`'s Clear `<button>` */
  altDateClearButton?: string;
  /** The `<label>` `FieldTemplate` draws for a field, and `WrapIfAdditionalTemplate` for an extra key */
  fieldLabel?: string;
  /** The `<ul>` of `FieldErrorTemplate` */
  fieldErrors?: string;
  /** Each `<li>` of `fieldErrors` */
  fieldError?: string;
  /** The `<div>` of `FieldHelpTemplate` */
  fieldHelp?: string;
  /** The `<div>` of `DescriptionField` */
  fieldDescription?: string;
  /** The outer `<div>` of `ErrorList` */
  errorList?: string;
  /** The `<div>` around `ErrorList`'s heading */
  errorListHeading?: string;
  /** The `<h3>` heading of `ErrorList` */
  errorListTitle?: string;
  /** The `<ul>` of `ErrorList` */
  errorListItems?: string;
  /** Each `<li>` of `errorListItems` */
  errorListItem?: string;
  /** The `<fieldset>` of `ArrayFieldTemplate` */
  arrayFieldset?: string;
  /** The `<div>` around `ArrayFieldTemplate`'s items */
  arrayItemList?: string;
  /** The `<div>` of `ArrayFieldItemTemplate`, around an item and its toolbox */
  arrayItem?: string;
  /** The `<div>` around `ArrayFieldItemTemplate`'s buttons */
  arrayItemToolbox?: string;
  /** The `<fieldset>` of `ObjectFieldTemplate` */
  objectFieldset?: string;
  /** The `<div>` of `MultiSchemaFieldTemplate` */
  multiSchema?: string;
  /** The `<div>` around `MultiSchemaFieldTemplate`'s option selector */
  multiSchemaSelector?: string;
  /** The `<div>` of `CyclicSchemaExpandTemplate`'s message */
  cyclicSchemaMessage?: string;
  /** The Expand `<button>` of `CyclicSchemaExpandTemplate` */
  cyclicSchemaExpandButton?: string;
  /** The class `OptionalDataControlsTemplate` hands its add `IconButton` */
  optionalDataAddButton?: string;
  /** The class `OptionalDataControlsTemplate` hands its remove `IconButton` */
  optionalDataRemoveButton?: string;
  /** The `<button>` of `SubmitButton` */
  submitButton?: string;
  /** The `<button>` of `IconButton`, which the array item, add, remove and clear buttons render */
  iconButton?: string;
  /** The inline `<svg>` icon of `IconButton` */
  buttonIcon?: string;
}

/** The `classMap` a `Form` takes: a `ClassMap` whose entries may also be a function of the class beneath, the theme's,
 * or `@rjsf/core`'s where no theme gives the element one, so a form can extend that class
 * (`fieldLabel: (base) => joinClassNames(base, 'uppercase')`) rather than repeat it
 */
export type FormClassMap = { [K in keyof ClassMap]?: ClassMap[K] | ((themeClass: string) => string) };

/** A form's `ClassMap` once `buildRegistry()` layered the `Form`'s over the theme's over `@rjsf/core`'s: every key is
 * present, `undefined` where no layer gives the element a class, so an element reading it renders no `class` attribute
 */
export type MergedClassMap = Readonly<Record<keyof ClassMap, string | undefined>>;

/** Where one part of a field is drawn: by its template, by its field or widget component, by a field above it
 * rendering the same id, or not at all
 */
export type PartPlacement = 'template' | 'self' | 'above' | 'none';

/** One part of a field's plan: where it is drawn, and the id of the element drawing it */
export interface PartPresentation {
  by: PartPlacement;
  id: string;
}

/** The attributes the element(s) of a field's control carry, which are the elements that also carry its `id`, or, for a
 * group of controls, its wrapper and each control in it, as `getGroupAttributes()` splits them
 */
export interface ControlAttributes {
  'aria-labelledby'?: string;
  /** The label's text, naming a control whose label `ui:label: false` hides, which would otherwise have no name */
  'aria-label'?: string;
  /** Lists only the ids of the parts that render */
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  required?: true;
}

/** One field's plan of what draws its label, description, help and errors, and the attributes its control carries.
 * Resolved once by `resolveFieldPresentation()`
 */
export interface FieldPresentation {
  /** The label text, decorated for a deprecated field, or `''` when there is none. An `above` label carries the text,
   * id and required marker of the label drawn above
   */
  label: PartPresentation & {
    text: string;
    /** Whether the label shows a required marker, as `control.attributes.required` has the control carry the native
     * attribute. Planned whether or not there is a control, so a container's heading shows it too
     */
    requiredMarker: boolean;
  };
  description: PartPresentation & { text: string };
  help: PartPresentation & { text?: string | ReactElement };
  errors: PartPresentation & {
    /** The messages to show, with `ui:hideError` applied */
    messages: readonly string[];
    /** Whether the field shows errors of its own, as `ui:hideError` leaves them, whoever draws them: the error state of
     * its wrapper and of the label and description drawn for it, where `messages` may be those of a field above
     */
    own: boolean;
  };
  /** The ids of the field's parts describing its control, in order, counting only parts that render here or above. A
   * field below rendering the same id inherits them, so the ids of the elements a widget renders to describe its own
   * control, which `getControlAttributes()` adds after these, are never in them
   */
  describedBy: readonly string[];
  /** Whether `ui:label` lets the field show its label and description, as the caller resolved it through the fields
   * above. A part it lets show may still be `none`, having no text, or `above`, drawn by a field above
   */
  showLabel: boolean;
  /** The control the label names. Undefined when there is no control on screen to name: a container, an opted-out
   * optional field or a hidden one
   */
  control?: {
    id: string;
    /** Spread onto the element(s) carrying `id`, and nowhere else, except as `getGroupAttributes()` splits them between
     * a group's wrapper and its controls
     */
    attributes: ControlAttributes;
  };
  /** The parts the field component a form's author supplies draws itself, set on the plan `SchemaField` hands that
   * component, so a widget it spreads its props into reads their `'self'` as the field's rather than its own and draws
   * none of them a second time. `getControlAttributes()` then names the widget's control by the label's text through
   * `aria-label`, unless the plan names it otherwise, while `control.attributes`, which the field spreads onto a
   * control of its own, is left as it is. Left out of every other plan
   */
  drawnByField?: ResolvedPresentationDeclaration['drawnByField'];
  /** The plan of the field above that renders this same id, which this one was built under */
  inherited?: FieldPresentation;
}

/** The definition of a React-based Field component */
export type Field<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = SlotComponent<FieldProps<T, S, F>> & {
  /** The optional TEST_IDS block that some fields contain, exported for testing purposes */
  TEST_IDS?: TestIdShape;
};

/** The properties that are passed to a `FieldTemplate` implementation */
export type FieldTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The `FieldPath` identifying this field in the form */
  fieldPath: FieldPath;
  /** The id of the field in the hierarchy. You can use it to render a label targeting the wrapped widget */
  id: string;
  /** A string containing the base CSS classes, merged with any custom ones defined in your uiSchema */
  classNames?: string;
  /** An object containing the style as defined in the `uiSchema` */
  style?: CSSProperties;
  /** The computed label for this field, as a string */
  label: string;
  /** The name of this field's property in its parent object, carrying none of the decoration `label` may have picked
   * up — a `ui:title`, or the marker a `deprecated` schema adds. The key of an `additionalProperties` property is
   * this rather than its `label`, so renaming one reads and writes the real key
   */
  keyName: string;
  /** A component instance rendering the field description, if one is defined (this will use any custom
   * `DescriptionField` defined)
   */
  description?: ReactElement;
  /** A string containing any `ui:description` uiSchema directive defined */
  rawDescription?: string;
  /** The field or widget component instance for this field row */
  children: ReactElement;
  /** A component instance listing any encountered errors for this field */
  errors?: ReactElement;
  /** An array of strings listing the generated error messages this field is displaying, `undefined` while
   * `ui:hideError` is in effect, so that a template styling itself from it alone stays out of the error state.
   * To render the withheld errors yourself, read them from `errorSchema`
   * @deprecated Kept through v7 for a template rendered without a plan: read `presentation.errors.messages` for the
   *   messages, or `hasErrors` for the field's error state
   */
  rawErrors?: string[];
  /** The tree of errors for this field and its children, carrying every error whatever `hideError` says, for a
   * template that renders the errors itself rather than leaving them to the `errors` component
   */
  errorSchema?: ErrorSchema<T>;
  /** A component instance rendering any `ui:help` uiSchema directive defined */
  help?: ReactElement;
  /** The `ui:help` uiSchema directive as it was given, resolved the same way as the `help` component that renders it,
   * so it is a truthy check for whether this field has any help at all
   */
  rawHelp?: string | ReactElement;
  /** A boolean value stating if the field should be hidden */
  hidden?: boolean;
  /** A boolean value stating if the field is required. The label the template draws is marked from
   * `templateMarksRequired()`, which follows the field's plan, so a checkbox the schema lets be `false` isn't marked
   */
  required?: boolean;
  /** A boolean value stating if the field is read-only */
  readonly: boolean;
  /** A boolean value stating if the field is hiding its errors */
  hideError?: boolean;
  /** Whether the field shows its own errors, as `ui:hideError` leaves them: the state its wrapper's `rjsf-field-error`
   * class, its label, its help and its description take. Beneath an `anyOf`/`oneOf` field it can differ from the
   * plan's errors, which are the field above's where it shows them. Required, so a custom field that renders a
   * `FieldTemplate` itself says whether the field is in error rather than silently leaving the template out of it
   */
  hasErrors: boolean;
  /** A boolean value stating if the field is disabled */
  disabled: boolean;
  /** A boolean value stating if the template renders the label: true only where the field's `presentation` says the
   * template draws it, so it is false where the widget draws its own label and where `ui:label: false` turns it off
   * @deprecated Kept through v7 for a template rendered without a plan: read `presentation.label.by`, or
   *   `templateDrawsLabel()`, which falls back to this
   */
  displayLabel?: boolean;
  /** The plan `SchemaField` built for the field: who draws its label, description, help and errors, under which ids,
   * and the attributes its control carries
   */
  presentation?: FieldPresentation;
  /** The formData for this field */
  formData?: T;
  /** The value change event handler; Can be called with a new value to change the value for this field */
  onChange: FieldProps<T, S, F>['onChange'];
  /** Callback used to handle the changing of an additional property key's name with the new value. Undefined for a
   * field `ObjectField` doesn't render, such as the root or an array item
   */
  onKeyRename?: FieldProps<T, S, F>['onKeyRename'];
  /** Callback used to handle the changing of an additional property key's name when the input is blurred. The event's
   * target's value will be used as the new value. Its a wrapper callback around `onKeyRename`. Undefined for a field
   * `ObjectField` doesn't render, such as the root or an array item
   */
  onKeyRenameBlur?: FieldProps<T, S, F>['onKeyRenameBlur'];
  /** Callback used to handle the removal of the additionalProperty. Undefined for a field `ObjectField` doesn't render,
   * such as the root or an array item
   */
  onRemoveProperty?: FieldProps<T, S, F>['onRemoveProperty'];
  /** The key names an `additionalProperties` property is allowed to be renamed to, derived from the parent schema's
   * `propertyNames.enum` and narrowed to the names its siblings have not already taken. Undefined when the parent
   * schema does not constrain its property names
   */
  propertyNamesEnum?: string[];
  /** Whether the parent schema forbids the key of this `additionalProperties` property, which its row's errors then say
   * and its key input is marked invalid for
   */
  keyNotAllowed?: boolean;
};

/**
 * The properties that are passed to a `FallbackField` implementation
 */
export type FallbackFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = FieldProps<T, S, F> & {
  /** Why the field is unsupported, shown in place of the default message that names the schema's `type` */
  reason?: string;
};

/**
 * The properties that are passed to a `FallbackFieldTemplate` implementation
 */
export type FallbackFieldTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** A ReactNode that allows the selecting a different type for the field */
  typeSelector: ReactNode;
  /** A ReactNode that renders the field with the present formData and matches the selected type */
  schemaField: ReactNode;
};

/** The properties that are passed to the `UnsupportedFieldTemplate` implementation */
export type UnsupportedFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The id of the field in the hierarchy */
  id: string;
  /** The reason why the schema field has an unsupported type */
  reason: string;
};

/** The properties that are passed to a `TitleFieldTemplate` implementation */
export type TitleFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The id of the field title in the hierarchy */
  id: string;
  /** The title for the field being rendered */
  title: string;
  /** A boolean value stating if the field is required */
  required?: boolean;
  /** Add optional data control */
  optionalDataControl?: ReactNode;
  /** Set where the title is rendered anywhere but as a `<fieldset>`'s first child, such as a layout grid's header, so
   * a template that renders a `<legend>` renders an element valid there instead
   */
  outsideFieldset?: boolean;
};

/** The properties that are passed to a `DescriptionFieldTemplate` implementation */
export type DescriptionFieldProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The id of the field description in the hierarchy */
  id: string;
  /** The description of the field being rendered */
  description: string | ReactElement;
  /** Whether the field it describes shows its own errors, as `ui:hideError` leaves them */
  hasErrors?: boolean;
};

/** The properties that are passed to a `ArrayFieldTitleTemplate` implementation */
export type ArrayFieldTitleProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = Omit<TitleFieldProps<T, S, F>, 'id' | 'title'> & {
  /** The title for the field being rendered */
  title?: string;
  /** The id of the field in the hierarchy */
  id: string;
  /** Add optional data control */
  optionalDataControl?: ReactNode;
};

/** The properties that are passed to a `ArrayFieldDescriptionTemplate` implementation */
export type ArrayFieldDescriptionProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = Omit<DescriptionFieldProps<T, S, F>, 'id' | 'description'> & {
  /** The description of the field being rendered */
  description?: string | ReactElement;
  /** The id of the field in the hierarchy */
  id: string;
  /** The plan of the array, whose description id the description renders under when there is one */
  presentation?: FieldPresentation;
};

/** The properties of the buttons to render for each element in the ArrayFieldTemplateProps.items array */
export type ArrayFieldItemButtonsTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The id of the field in the hierarchy */
  id: string;
  /** The className string */
  className?: string;
  /** Any optional style attributes */
  style?: ButtonHTMLAttributes<HTMLButtonElement>['style'];
  /** Whether the array item's buttons are disabled, by the array's lock or the item's own; its inputs can stay enabled, under an item's `ui:disabled: false` */
  disabled?: boolean;
  /** A boolean value stating whether a new item can be added below this one, which is when `onAddItem` acts; false on a disabled or read-only array */
  canAdd: boolean;
  /** A boolean value stating whether the array item can be copied, assumed false if missing */
  hasCopy: boolean;
  /** A boolean value stating whether the array item can be moved down */
  hasMoveDown: boolean;
  /** A boolean value stating whether the array item can be moved up */
  hasMoveUp: boolean;
  /** A boolean value stating whether the array item can be removed */
  hasRemove: boolean;
  /** A number stating the index the array item occurs in `items` */
  index: number;
  /** Callback function that adds a new item below this item, or does nothing where its button can't act. React clears the event's `currentTarget` once dispatch ends, so it is `null` in a handler that reads it after an `await` */
  onAddItem: (event?: SyntheticEvent<HTMLElement>) => void;
  /** Callback function that copies this item below itself, or does nothing where its button can't act. Its event follows the same rule as `onAddItem`'s */
  onCopyItem: (event?: SyntheticEvent<HTMLElement>) => void;
  /** Callback function that moves the item up one spot in the list, or does nothing where its button can't act. Its event follows the same rule as `onAddItem`'s */
  onMoveUpItem: (event?: SyntheticEvent<HTMLElement>) => void;
  /** Callback function that moves the item down one spot in the list, or does nothing where its button can't act. Its event follows the same rule as `onAddItem`'s */
  onMoveDownItem: (event?: SyntheticEvent<HTMLElement>) => void;
  /** Callback function that removes the item from the list, or does nothing where its button can't act. Its event follows the same rule as `onAddItem`'s */
  onRemoveItem: (event?: SyntheticEvent<HTMLElement>) => void;
  /** Whether the array item's buttons are read-only, by the array's lock or the item's own; its inputs can stay editable, under an item's `ui:readonly: false` */
  readonly?: boolean;
  /** Props to spread onto each of the item's buttons, holding a key only for the buttons the item can show. Set when
   * the array's `ui:options.itemLabel` names the item, to give the buttons titles such as `Remove report.pdf`;
   * otherwise undefined, and the buttons keep their default titles
   */
  itemButtonProps?: ArrayFieldItemButtonProps;
};

/** Per-button props for an array item's buttons, keyed by button */
export interface ArrayFieldItemButtonProps {
  copy?: { title: string };
  moveDown?: { title: string };
  moveUp?: { title: string };
  remove?: { title: string };
}

/** Props for the control that expands and collapses an array item's fields. */
export type ArrayFieldItemCollapseTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The id of the item field */
  id: string;
  /** The item's name to display on the control */
  label: string;
  /** The item's fields, which stay mounted while collapsed */
  children: ReactNode;
  /** Whether the fields are visible */
  expanded: boolean;
  /** Request that the fields be shown or hidden */
  onExpandedChange: (expanded: boolean) => void;
  /** Spread these props on the element containing the control and fields so validation can open the item */
  rootProps: {
    className: string;
    ref: RefCallback<HTMLElement>;
    onInvalidCapture: ReactEventHandler<HTMLElement>;
  };
};

/** The properties used to render the ArrayFieldItemTemplate */
export type ArrayFieldItemTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The html for the item's content */
  children: ReactNode;
  /** The props to pass to the `ArrayFieldItemButtonsTemplate` */
  buttonsProps: ArrayFieldItemButtonsTemplateProps<T, S, F>;
  /** The className string */
  className: string;
  /** Whether the array item's buttons are disabled, by the array's lock or the item's own; its inputs can stay enabled, under an item's `ui:disabled: false` */
  disabled?: boolean;
  /** Whether the item shows an expand/collapse control above its fields */
  hasDisclosure?: boolean;
  /** A boolean value stating whether the array item has a toolbar */
  hasToolbar: boolean;
  /** A number stating the index the array item occurs in `items` */
  index: number;
  /** Whether the array item's buttons are read-only, by the array's lock or the item's own; its inputs can stay editable, under an item's `ui:readonly: false` */
  readonly?: boolean;
  /** A stable, unique key for the array item */
  itemKey: string;
  /** The UI schema of the array item's parent array field used for
   * customization in some themes
   */
  parentUiSchema?: UiSchema<T, S, F>;
  /** Whether a label sits above the item's control: one the item's `FieldTemplate` draws, as the plan `SchemaField`
   * builds for the item says, which is the `displayLabel` that template is handed, or one the item's field or widget
   * draws itself where its declaration places it `labelPlacement: 'above'`, for which that template is handed
   * `displayLabel: false`. Under the fallback UI with a choice of types, the item's first control is the type selector,
   * whose label names the type, so a label sits above it whatever the item's title, unless `ui:label` is false or
   * the item is hidden, which hides the selector with it. False when `hasDisclosure` is set so the buttons align with
   * the summary. The field can still show its label inside the expanded item.
   */
  displayLabel?: boolean;
  /** Whether to leave room for the field's description when positioning the buttons. False when `hasDisclosure` is set, even
   * when the expanded item contains a description.
   */
  hasDescription?: boolean;
};

/** The common properties of the two container templates: `ArrayFieldTemplateProps` and `ObjectFieldTemplateProps` */
export type ContainerFieldTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The className string */
  className?: string;
  /** A boolean value stating if the array is disabled */
  disabled?: boolean;
  /** The id of the field in the hierarchy */
  id: string;
  /** A boolean value stating if the array is read-only */
  readonly?: boolean;
  /** A boolean value stating if the array's heading carries the required marker: where the array is required, unless a
   * field above rendering the same id draws the marked label, as an `anyOf`/`oneOf` field does for its option
   */
  required?: boolean;
  /** A boolean value stating if the field is hiding its errors */
  hideError?: boolean;
  /** Whether the field shows its own errors, as `ui:hideError` leaves them. Beneath an `anyOf`/`oneOf` field it can
   * differ from the plan's errors, which are the field above's where it shows them. A container rendered beside
   * `anyOf`/`oneOf` options of its own leaves its errors to the selected option, so it is false there, while its
   * `FieldTemplate`'s `hasErrors` isn't
   */
  hasErrors?: boolean;
  /** An array of strings listing the field's own errors, which its `errorSchema` doesn't hold. Unlike
   * `FieldTemplateProps.rawErrors`, it carries them whatever `hideError` says, as a widget's does
   * @deprecated Kept through v7 for a template rendered without a plan: read `getErrorsToDraw()` for the messages the
   *   template draws itself, the plan's `presentation.errors.messages`, with `ui:hideError` applied, where
   *   `presentation.errors.by` is `'self'`, since the `FieldTemplate` draws them under `'template'`, and `hasErrors` for
   *   an error state. `getErrorsToDraw()` falls back to this without a plan
   */
  rawErrors?: string[];
  /** A string value containing the title for the array */
  title: string;
  /** The formData for this array */
  formData?: T;
  /** The optional validation errors in the form of an `ErrorSchema` */
  errorSchema?: ErrorSchema<T>;
  /** The optional data control node to render within the ObjectFieldTemplate that controls */
  optionalDataControl?: ReactNode;
  /** The plan `SchemaField` built for the field: whether its heading and description are the container's to draw, and
   * under which ids, and its own errors, `errors.messages`, with `ui:hideError` applied, which the container draws only
   * where `errors.by` is `'self'`, under `errors.id`
   */
  presentation?: FieldPresentation;
};

/** The properties that are passed to an `ArrayFieldTemplate` implementation */
export type ArrayFieldTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = ContainerFieldTemplateProps<T, S, F> & {
  /** A boolean value stating whether the array has room for a new item and its options allow one. It is false for an
   * optional array without data, whose data its `optionalDataControl` starts, and `onAddClick` does nothing there. It
   * doesn't cover `disabled` or `readonly`, under which `onAddClick` does nothing, so an add button drawn from it has
   * to be disabled on `disabled || readonly` too
   */
  canAdd?: boolean;
  /** An array of React elements representing the items in the array */
  items: ReactElement[];
  /** A function that adds a new item to the end of the array, or does nothing where the array's add button can't act. Its event follows the same rule as `onAddItem`'s */
  onAddClick: (event?: SyntheticEvent<HTMLElement>) => void;
};

/** What an object property's `SchemaField` renders the property as. A property whose `anyOf`/`oneOf` option renders its
 * control is reported by the widget of the option shown, and by that option's field and type where it names none of
 * its own, as an untyped `anyOf` does. Only that outer option is read, so an option that is itself an untyped
 * `anyOf`/`oneOf` reports nothing of the option it shows
 */
export interface ObjectFieldPropertyRendering {
  /** The registry key of the field a `ui:field` or the schema's `$id` names, if one does */
  field?: string;
  /** The widget the field renders, when it renders a single widget named by string */
  widget?: string;
  /** The type of the field rendered, the one its `rjsf-field-<type>` class names */
  type?: string;
}

/** The properties of each element in the ObjectFieldTemplateProps.properties array */
export interface ObjectFieldTemplatePropertyType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** The html for the property's content. Its React `key` stays the same when an `additionalProperties` key is renamed,
   * so a template keys anything it wraps the content in by `content.key` rather than `name`. A custom field building
   * `properties` itself has to give each `content` a key, or every such wrapper gets `key={null}`
   */
  content: ReactElement<Pick<FieldProps<T, S, F>, 'schema' | 'uiSchema'>>;
  /** A string representing the property name */
  name: string;
  /** A boolean value stating if the object property is disabled */
  disabled?: boolean;
  /** A boolean value stating if the property is read-only */
  readonly?: boolean;
  /** A boolean value stating if the property should be hidden */
  hidden: boolean;
  /** Works out what the property's `SchemaField` renders it as, for a template laying the property out by that, as
   * antd's keys its column span. Worked out only when called, since it resolves the property's schema again. Core's
   * `ObjectField` sets it; a custom field building `properties` itself may leave it out
   */
  renderedAs?: () => ObjectFieldPropertyRendering;
}

/** The properties that are passed to an ObjectFieldTemplate implementation */
export type ObjectFieldTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = ContainerFieldTemplateProps<T, S, F> & {
  /** A string value containing the description for the object */
  description?: string | ReactElement;
  /** An array of objects representing the properties in the object */
  properties: ObjectFieldTemplatePropertyType<T, S, F>[];
  /** Callback to use in order to add an new additionalProperty to the object field  (to be used with
   * additionalProperties and patternProperties)
   */
  onAddProperty: () => void;
  /** Props to spread onto the object's `AddButton`, which title it after the object, such as `Add Address`. Undefined
   * when the object has no title or name, or when `translateString` gives an empty `AddNamedButton`
   */
  addButtonProps?: { title: string };
  /** A boolean value stating if the object is read-only */
  readonly?: boolean;
  /** A boolean value stating if the object's heading carries the required marker: where the object is required, unless
   * a field above rendering the same id draws the marked label, as an `anyOf`/`oneOf` field does for its option
   */
  required?: boolean;
  /** A boolean value stating if the field is hiding its errors */
  hideError?: boolean;
  /** The id of the field in the hierarchy */
  id: string;
  /** The optional validation errors in the form of an `ErrorSchema` */
  errorSchema?: ErrorSchema<T>;
  /** The form data for the object */
  formData?: T;
};

/** The properties that are passed to a OptionalDataControlsTemplate implementation */
export type OptionalDataControlsTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The generated id for this Optional Data Control instance */
  id: string;
  /** The label to use for the Optional Data Control */
  label: string;
  /** Optional callback to call when clicking on the Optional Data Control to add data */
  onRemoveClick?: () => void;
  /** Optional callback to call when clicking on the Optional Data Control to remove data */
  onAddClick?: () => void;
};

/** The properties that are passed to a WrapIfAdditionalTemplate implementation */
export type WrapIfAdditionalTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = RJSFBaseProps<T, S, F> & {
  /** The field or widget component instance for this field row */
  children: ReactNode;
} & Pick<
    FieldTemplateProps<T, S, F>,
    | 'id'
    | 'classNames'
    | 'hideError'
    | 'hasErrors'
    | 'rawDescription'
    | 'rawErrors'
    | 'style'
    | 'displayLabel'
    | 'label'
    | 'keyName'
    | 'required'
    | 'readonly'
    | 'disabled'
    | 'schema'
    | 'uiSchema'
    | 'onKeyRename'
    | 'onKeyRenameBlur'
    | 'onRemoveProperty'
    | 'propertyNamesEnum'
    | 'keyNotAllowed'
    | 'registry'
    | 'presentation'
  >;

/** The properties that are passed to a MultiSchemaFieldTemplate implementation */
export interface MultiSchemaFieldTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> extends RJSFBaseProps<T, S, F> {
  /** The id of the field whose `oneOf`/`anyOf` option is selected, which the selected option's field shares, and whose
   * own errors the `selector` is given. It is unset when `FallbackFieldTemplate` renders the template for its type
   * selector, which isn't given them.
   */
  id?: string;
  /** The rendered widget used to select a schema option */
  selector: ReactNode;
  /** The rendered SchemaField for the selected schema option */
  optionSchemaField: ReactNode;
}

/** The properties that are passed to a `Widget` implementation */
export interface WidgetProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>
  extends
    RJSFBaseProps<T, S, F>,
    Pick<HTMLAttributes<HTMLElement>, Exclude<keyof HTMLAttributes<HTMLElement>, 'onBlur' | 'onFocus' | 'onChange'>> {
  /** The generated id for this widget, used to provide unique `name`s and `id`s for the HTML field elements rendered by
   * widgets
   */
  id: string;
  /** The unique name of the field, usually derived from the name of the property in the JSONSchema; Provided in support
   * of custom widgets.
   */
  name: string;
  /** The current value for this widget */
  value: unknown;
  /** The required status of this widget. A widget declared `uncheckedIsFalse`, as `CheckboxWidget` is, is required only
   * where the schema demands `true`, since left alone it already holds the `false` a required boolean accepts (#5388)
   */
  required?: boolean;
  /** A boolean value stating if the widget is disabled */
  disabled?: boolean;
  /** A boolean value stating if the widget is read-only */
  readonly?: boolean;
  /** A boolean value stating if the widget is hiding its errors */
  hideError?: boolean;
  /** A boolean value stating if the widget should autofocus */
  autofocus?: boolean;
  /** The errors of the field the widget renders, which `MultiSchemaField` hands its option selector */
  errorSchema?: ErrorSchema<T>;
  /** For an `AltDateWidget`, whether it renders the time parts too, as `AltDateTimeWidget` has it do */
  time?: boolean;
  /** The value for the `autocomplete` attribute of the widget's input, which `MultiSchemaField` gives its option
   * selector from `ui:autocomplete`
   */
  autocomplete?: HTMLInputElement['autocomplete'];
  /** The placeholder for the widget, if any */
  placeholder?: string;
  /** A map of UI Options passed as a prop to the component, including the optional `enumOptions`
   * which is a special case on top of `UIOptionsType` needed only by widgets
   */
  options: NonNullable<UIOptionsType<T, S, F>> & {
    /** The enum options list for a type that supports them */
    enumOptions?: EnumOptionsType<S>[];
  };
  /** The input blur event handler; call it with the widget id and value */
  onBlur: (id: string, value: unknown) => void;
  /** The value change event handler; call it with the new value every time it changes, and optionally with an
   * ErrorSchema holding the errors the widget itself raises for that value
   */
  onChange: Bivariant<[value: unknown, es?: ErrorSchema<T>, id?: string]>;
  /** The input focus event handler; call it with the widget id and value */
  onFocus: (id: string, value: unknown) => void;
  /** The computed label for this widget, as a string */
  label: string;
  /** A boolean value, if true, tells the widget not to draw its label: its field's `presentation` has the template, or a
   * field above rendering the same id, draw it, or `label` in the `UiSchema` turns it off
   * @deprecated Kept through v7 for a widget rendered without a plan: read `widgetDrawsLabel()`, which also reads the
   *   plan's `drawnByField`, and falls back to this
   */
  hideLabel?: boolean;
  /** A boolean value stating if the widget can accept multiple values */
  multiple?: boolean;
  /** An array of strings listing all generated error messages from encountered errors for this widget
   * @deprecated Kept through v7 for a widget rendered without a plan: read `presentation.control`'s `aria-invalid`, or
   *   `hasWidgetErrors()`, which falls back to this
   */
  rawErrors?: string[];
  /** The plan of the field the widget renders the value of, handed on by a field that leaves its parts to the widget:
   * whether the widget draws the label and description itself, and the attributes its control carries. Undefined for a
   * widget rendered without a `SchemaField` above it, or by a field that draws its parts itself
   */
  presentation?: FieldPresentation;
  /** The optional custom HTML name attribute generated by the nameGenerator function, if provided */
  htmlName?: string;
  /** An accessible name chosen by the widget's caller, such as the `DateElement` an `AltDateWidget` renders for each
   * of its parts. Only a `SelectWidget` is required to honor it: it gives it to the element a screen reader focuses,
   * through `widgetAriaProps()`, since a select its caller renders without a label otherwise takes only the generic name
   * `widgetAriaProps()` falls back to
   */
  'aria-label'?: string;
  /** The ids describing the widget, chosen by its caller. Only a `SelectWidget` is required to honor them: it describes
   * its control by them, through `widgetAriaProps()`, since a select its caller renders has no help or errors of its
   * own
   */
  'aria-describedby'?: string;
}

/** The definition of a React-based Widget component */
export type Widget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = SlotComponent<WidgetProps<T, S, F>>;

/** The properties that are passed to the BaseInputTemplate */
export interface BaseInputTemplateProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> extends WidgetProps<T, S, F> {
  /** A `BaseInputTemplate` implements a default `onChange` handler that it passes to the HTML input component to handle
   * the `ChangeEvent`. Sometimes a widget may need to handle the `ChangeEvent` using custom logic. If that is the case,
   * that widget should provide its own handler via this prop.
   */
  onChangeOverride?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** The `type` of the input, which the widgets rendering a `BaseInputTemplate` set, such as `'number'` or `'date'` */
  type?: string;
  /** A `pattern` for the input, which every theme's `BaseInputTemplate` puts in place of the one the schema derives, as
   * it does a passed `inputMode` and `accept`
   */
  pattern?: string;
  /** The file types a file input accepts, which `FileWidget` sets from its `accept` option */
  accept?: string;
}

/** The type that defines the props used by the Submit button */
export interface SubmitButtonProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** The uiSchema for this widget */
  readonly uiSchema?: UiSchema<T, S, F>;
  /** The `registry` object */
  readonly registry: Registry<T, S, F>;
  /** Whether a submission is in flight: a promise `onSubmit` returned has yet to settle, or the form is pending in
   * React's form status, as it is while a transition `onSubmit` started runs. Meanwhile the props of
   * `ui:submitButtonOptions` set `aria-disabled` and cancel a click, so a button that spreads them takes no second
   * submit without `disabled`, which would move focus off it
   */
  readonly pending?: boolean;
}

/** The type that defines the props for an Icon button, extending from a basic HTML button attributes */
export type IconButtonProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = ButtonHTMLAttributes<HTMLButtonElement> &
  Omit<RJSFBaseProps<T, S, F>, 'schema'> & {
    /** An alternative specification for the type of the icon button */
    iconType?: string;
    /** The name representation or actual react element implementation for the icon. `@rjsf/core`'s `IconButton` draws
     * only `plus`, `copy`, `arrow-up`, `arrow-down` and `remove`, and no icon for any other name
     */
    icon?: string | ReactElement;
  };

/** The type that defines how to change the behavior of the submit button for the form */
export interface UISchemaSubmitButtonOptions {
  /** The text of the submit button. Set to "Submit" by default */
  submitText?: string;
  /** Flag, if `true`, removes the submit button completely from the form */
  norender?: boolean;
  /** Any other props to be passed to the submit button itself */
  props?: OpenProps & {
    /** A boolean value stating if the submit button is disabled */
    disabled?: boolean;
    /** The class name for the submit button */
    className?: string;
    /** Called for a click on the submit button, also while the form is pending, when the form cancels the click */
    onClick?: Bivariant<[event: MouseEvent<HTMLElement>]>;
    /** Called for a click on the submit button in the capture phase */
    onClickCapture?: Bivariant<[event: MouseEvent<HTMLElement>]>;
  };
}

/** The submit button options `getSubmitButtonOptions()` returns, whose `props` are always present */
export type SubmitButtonOptions = UISchemaSubmitButtonOptions & Required<Pick<UISchemaSubmitButtonOptions, 'props'>>;

/** Represents a JSON Schema enum value */
export type EnumValue = string | number | boolean | null | object;

/** This type represents an element used to render an enum option */
export interface EnumOptionsType<S extends StrictRJSFSchema = RJSFSchema> {
  /** The value for the enum option */
  value: unknown;
  /** The label for the enum options */
  label: string;
  /** The schema associated with the enum option when the option represents a `oneOf` or `anyOf` choice */
  schema?: S;
}

/** An `EnumOptionsType` enriched with the information a widget needs to render and encode it once it may have been
 * grouped by `groupEnumOptions()`
 */
export interface IndexedEnumOptionType<S extends StrictRJSFSchema = RJSFSchema> extends EnumOptionsType<S> {
  /** This option's position in the original, ungrouped `enumOptions` array, where a widget reads the option's DOM
   * value in `enumOptionsDomValues()`
   */
  index: number;
  /** Whether this option is disabled, as determined by `ui:enumDisabled` */
  disabled: boolean;
}

/** Represents a labeled group of options produced by `groupEnumOptions()` from `ui:options.optgroups` */
export interface EnumOptionsGroupType<S extends StrictRJSFSchema = RJSFSchema> {
  /** The group's label */
  label: string;
  /** The options belonging to this group, in the order they were listed in `ui:options.optgroups` */
  options: IndexedEnumOptionType<S>[];
}

/** A single element of the tree returned by `groupEnumOptions()`: either a standalone option or a group of them */
export type GroupedEnumOptionsType<S extends StrictRJSFSchema = RJSFSchema> =
  | IndexedEnumOptionType<S>
  | EnumOptionsGroupType<S>;

/** This type remaps the keys of `Type` to prepend `ui:` onto them. As a result it does not need to be exported */
type MakeUIType<Type> = {
  [Property in keyof Type as `ui:${string & Property}`]: Type[Property];
};

/** The per-field template overrides named by `Names`: each takes the component itself, the name of a template
 * registered in `templates`, which `getTemplate()` looks up, or `null` for the registry's own template
 */
type TemplateOverrides<
  T,
  S extends StrictRJSFSchema,
  F extends FormContextType,
  Names extends OverridableTemplateName,
> = {
  [K in Names]?: DeclaredTemplatesType<T, S, F>[K] | string | null;
};

/** The per-field template overrides the open vocabulary, `UIOptionsType`, declares. `getTemplate()` honours every
 * `OverridableTemplateName`, but the rest already take any value through the open `ui:` namespace, and declaring them
 * here would narrow that; the closed vocabulary's `CommonUiOptions` declares them all
 */
type UIOptionsTemplateOverrides<T, S extends StrictRJSFSchema, F extends FormContextType> = TemplateOverrides<
  T,
  S,
  F,
  | 'ArrayFieldDescriptionTemplate'
  | 'ArrayFieldItemTemplate'
  | 'ArrayFieldTemplate'
  | 'ArrayFieldTitleTemplate'
  | 'BaseInputTemplate'
  | 'DescriptionFieldTemplate'
  | 'ErrorListTemplate'
  | 'FieldErrorTemplate'
  | 'FieldHelpTemplate'
  | 'FieldTemplate'
  | 'ObjectFieldTemplate'
  | 'TitleFieldTemplate'
  | 'UnsupportedFieldTemplate'
  | 'WrapIfAdditionalTemplate'
>;

/** This type represents all the known supported options in the `ui:options` property, without the open vocabulary
 * `UIOptionsType` adds, so that their names can be listed as `ReservedUiOptionName`. It also contains,
 * optionally, the template overrides of `UIOptionsTemplateOverrides`
 */
type UIOptionsDeclaredType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = UIOptionsTemplateOverrides<T, S, F> &
  GlobalUISchemaOptionsKeys & {
    /** Allows RJSF to override the default field implementation by specifying either the name of a field that is used
     * to look up an implementation from the `fields` list or an actual one-off `Field` component implementation itself
     */
    field?: Field<T, S, F> | string;
    /** Any classnames that the user wants to be applied to a field in the ui */
    classNames?: string;
    /** Any custom style that the user wants to apply to a field in the ui, applied on the same element as classNames */
    style?: CSSProperties;
    /** We know that for title, it will be a string, if it is provided */
    title?: string;
    /** We know that for description, it will be a string, if it is provided */
    description?: string;
    /** We know that for placeholder, it will be a string, if it is provided */
    placeholder?: string;
    /** Used to add text next to a field to guide the end user in filling it in */
    help?: string | ReactElement;
    /** Flag, if set to `true`, will mark the field as automatically focused on a text input or textarea input */
    autofocus?: boolean;
    /** Use to mark the field as supporting auto complete on a text input or textarea input */
    autocomplete?: HTMLInputElement['autocomplete'];
    /** Controls automatic capitalization for text entered on supporting virtual keyboards */
    autocapitalize?: HTMLInputElement['autocapitalize'];
    /** Flag, if set to `true`, will mark all child widgets from a given field as disabled */
    disabled?: boolean;
    /** The default value to use when an input for a field is empty */
    emptyValue?: unknown;
    /** Pre-fills the field on initial render and after a form reset. Takes priority over `schema.default`, but never
     * overrides form data the user (or caller) has already provided.
     */
    initialValue?: unknown;
    /** Overrides the schema's `required` status for the field on the UI side only: `true` shows the required
     * indicator and adds the field to the effective required set used for validation; `false` hides the indicator
     * but does not suppress schema-level validation for a field the schema itself marks required.
     */
    required?: boolean;
    /** Will disable any of the enum options specified in the array (by value) */
    enumDisabled?: EnumValue[];
    /** Allows a user to provide a list of labels for enum values in the schema.
     * Can be an array (positional, matched by index) or a Record mapping enum values to labels (matched by value).
     */
    enumNames?: string[] | Record<string | number, string>;
    /** Controls the display order of enum options, and of the options of an `anyOf`/`oneOf` made of constants,
     * following the same pattern as `ui:order` for object properties. Supports a `'*'` wildcard to represent all
     * remaining values in their original schema order.
     */
    enumOrder?: EnumValue[];
    /** Groups enum options into labeled `<optgroup>`-like sections. Keys are group labels, values are arrays of enum
     * values belonging to that group. Enum values not listed in any group are rendered ungrouped after the groups.
     */
    optgroups?: Record<string, EnumValue[]>;
    /** Provides an optional field within a schema to be used as the oneOf/anyOf selector when there isn't a
     * discriminator
     */
    optionsSchemaSelector?: string;
    /** On an array field, the property of each item's form data whose value names that item in its disclosure summary
     * and the titles of its buttons, such as `Remove report.pdf`. A dotted path, such as `'file.name'`, reads a nested
     * property, and `'.'` names each item by its own value, for an array of strings or numbers. Items whose value there isn't a non-empty
     * string or a number keep the default titles. Items that share a name are numbered in the order they were added,
     * such as `Remove report.pdf (1)` and `Remove report.pdf (2)`, so while the items change through the field a number
     * stays with its item and a copy takes the next one. Remounting the field or replacing its data from outside can
     * renumber them. A number that would repeat a name already in use is skipped. A value that isn't a non-empty string
     * is ignored, and only `'.'` names items by their own value
     */
    itemLabel?: string;
    /** On an array field, let users expand or collapse each item's fields. Defaults to false. */
    showCollapseButton?: boolean;
    /** Start existing and newly added items closed when `showCollapseButton` is enabled, unless the item already has
     * errors to show. Defaults to false.
     */
    autoCollapse?: boolean;
    /** Flag, if set to `true`, will hide the default error display for the given field AND all of its child fields in the
     * hierarchy
     */
    hideError?: boolean;
    /** Flag, if set to `true`, will mark all child widgets from a given field as read-only */
    readonly?: boolean;
    /** This property allows you to reorder the properties that are shown for a particular object */
    order?: string[];
    /** Flag, if set to `true`, will cause the `FileWidget` to show a preview (with download for non-image files) */
    filePreview?: boolean;
    /** Flag, if set to `true`, will mark a list of checkboxes as displayed all on one line instead of one per row */
    inline?: boolean;
    /** Used to change the input type (for example, `tel` or `email`) for an <input> */
    inputType?: string;
    /** Provides a means to set the initial height of a textarea widget */
    rows?: number;
    /** If submitButtonOptions is provided it should match the `UISchemaSubmitButtonOptions` type */
    submitButtonOptions?: UISchemaSubmitButtonOptions;
    /** Allows RJSF to override the default widget implementation by specifying either the name of a widget that is used
     * to look up an implementation from the `widgets` list or an actual one-off widget implementation itself
     */
    widget?: Widget<T, S, F> | string;
    /** The file types a `FileWidget` offers, as the `accept` attribute of its `<input type="file">` */
    accept?: string;
    /** Flag, if set to `false`, will stop an object field with additional properties from offering to add any more */
    expandable?: boolean;
    /** The order of an alt-date widget's date parts: `YMD` by default */
    format?: DateElementFormat;
    /** Flag, if set to `true`, will remove an alt-date widget's `Clear` button */
    hideClearButton?: boolean;
    /** Flag, if set to `true`, will remove an alt-date widget's `Now` button */
    hideNowButton?: boolean;
    /** The shape a `RatingWidget` draws its stars in: `star` by default */
    shape?: 'star' | 'heart';
    /** The most stars a `RatingWidget` draws, from 1 to 5: 5 by default. It stops sooner at a schema's `maximum` */
    stars?: number;
    /** The first and last years an alt-date widget's year select offers: absolute years when either is above 0, or both
     * at most 0 to count back from the current year. A fractional year is rounded down, and a year held as a numeric
     * string, as a JSON uiSchema can, counts as its number. A range the widget can't read, one mixing a negative and a
     * positive year, or one reaching a year before 100 or after 9999 shows the default years: 1900 to two years from now
     */
    yearsRange?: readonly [number, number];
  };

/** The keys only their `ui:` spelling sets, which `getUiOptions()` ignores in `ui:options` */
interface NotInUiOptions {
  field?: never;
  fieldReplacesAnyOrOneOf?: never;
  definitions?: never;
  globalOptions?: never;
}

/** The options `getUiOptions()` returns, which `ui:options` also takes except for the keys in `NotInUiOptions`. Its
 * string index leaves the vocabulary open to any option a theme or custom component reads, typed `unknown` until it is
 * checked, which is also what gives `UiSchema` its `ui:${string}` keys once remapped
 */
export interface UIOptionsType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> extends UIOptionsDeclaredType<T, S, F> {
  // oxlint-disable-next-line typescript/consistent-indexed-object-style -- an interface: intersecting a `Record` instead makes the checker hang
  [option: string]: unknown;
}

/**
 * A utility type that extracts the element type from an array type.
 * If the type is not an array, it returns the type itself as a safe fallback.
 * Handles both standard arrays and readonly arrays.
 */
export type ArrayElement<A> = A extends readonly (infer E)[] ? E : A;

/** A single `{ when, then }` rule: when a field's form-data type is assignable to `when`, the widget/field names and
 * options listed in `then` become valid `ui:widget`/`ui:field`/`ui:options` values for that field in a
 * `StrictUiSchema` given a `Checks` union of these. Build a union of these to extend the
 * type-safe vocabulary a `Checks` union accepts - a theme package builds a union of its own widgets this way and
 * exports it for its users to pass as `Checks` (e.g. `@rjsf/core`'s `CoreUiOptionsChecks`), and a consumer of a
 * theme adds their own domain-specific options the same way, unioned into what they pass.
 */
export interface UiOptionsCheck<When = unknown, Then = Record<string, unknown>> {
  when: When;
  then: Then;
}

/** Any `UiOptionsCheck`, including one whose `Then` is an interface, which has no index signature: the constraint of
 * `StrictUiSchema`'s `Checks`, for a generic type that passes its own `Checks` on to it
 */
export type AnyUiOptionsCheck = UiOptionsCheck<unknown, object>;

/** @internal Merges a union of object types into a single object type, unioning each key's value type across every
 * union member that declares it, rather than intersecting them. A plain intersection collapses a key declared with a
 * different type in two matching `Checks` members - e.g. `emptyValue: string` on the string check and
 * `emptyValue: number` on the number check, both matching a `T = unknown` or `T = string | number` field - down to
 * `string & number` = `never`. Unioning by key keeps it usable as `string | number` instead.
 */
type UnionToMergedKeys<U> = {
  [K in U extends unknown ? keyof U : never]?: U extends unknown ? (K extends keyof U ? U[K] : never) : never;
};

/** @internal Whether `Then` declares its own `K` key, as opposed to merely admitting one through a string index
 * signature (as a `Then` typed `Record<string, unknown>` does). Without this guard, `Then extends { [K]?: infer W }`
 * matches an index-signature `Then` too - inferring `W` as whatever the index signature's value type is - so a
 * `UiOptionsCheck` written without a `widget`/`field` key would otherwise silently widen the vocabulary for every
 * field its `when` matches, rather than contributing nothing.
 *
 * TypeScript has no way to tell "a key admitted only by an index signature" apart from "a key admitted by an index
 * signature that also happens to declare it explicitly", so a `Then` combining the two (e.g. `Record<string, unknown> &
 * { widget: 'Foo' }`) is treated as declaring neither - a narrow, silent under-inclusion rather than a type error.
 * Not a concern for `Then`s written as an explicit object literal, which is the documented, expected shape.
 */
type DeclaresKey<Then, K extends PropertyKey> = string extends keyof Then ? false : K extends keyof Then ? true : false;

/** @internal Whether a `Checks` member written for `When` applies to form-data type `T`: when any member of a union
 * `T` matches, or when `T` is unknown, since data of an unknown type could be any of them (as it could when `T`
 * defaulted to `any`).
 */
type ChecksApply<T, When> = unknown extends T ? true : true extends (T extends When ? true : false) ? true : false;

/** @internal The union of `then.widget` names valid for form-data type `T`, drawn from `Checks`. */
type WidgetsFor<T, Checks> =
  Checks extends UiOptionsCheck<infer When, infer Then>
    ? DeclaresKey<Then, 'widget'> extends true
      ? Then extends { widget?: infer W }
        ? ChecksApply<T, When> extends true
          ? W
          : never
        : never
      : never
    : never;

/** @internal The union of `then.field` names valid for form-data type `T`, drawn from `Checks`. */
type FieldsFor<T, Checks> =
  Checks extends UiOptionsCheck<infer When, infer Then>
    ? DeclaresKey<Then, 'field'> extends true
      ? Then extends { field?: infer Fl }
        ? ChecksApply<T, When> extends true
          ? Fl
          : never
        : never
      : never
    : never;

/** @internal The `ui:`-prefixed options (minus `widget`/`field`) valid for form-data type `T`, merged by key across
 * every matching `Checks` member - see `UnionToMergedKeys`.
 */
type RawOptsFor<T, Checks> = UnionToMergedKeys<
  Checks extends UiOptionsCheck<infer When, infer Then>
    ? ChecksApply<T, When> extends true
      ? Omit<Then, 'widget' | 'field'>
      : never
    : never
>;

/** @internal The `ui:widget`/`ui:field`/`ui:options` shape for a single field of form-data type `T`, narrowed by
 * `Checks` and still allowing a one-off `Widget`/`Field` component instance instead of a registered name.
 */
interface UiOptionsComponentPart<T, S extends StrictRJSFSchema, F extends FormContextType, Checks> {
  'ui:widget'?: WidgetsFor<T, Checks> | Widget<T, S, F>;
  'ui:field'?: FieldsFor<T, Checks> | Field<T, S, F>;
  'ui:options'?: {
    widget?: WidgetsFor<T, Checks> | Widget<T, S, F>;
  } & RawOptsFor<T, Checks> &
    CommonUiOptions<T, S, F> &
    NotInUiOptions;
}

/** @internal Common `ui:*` options valid on any field regardless of its type, kept separate from a `Checks` union
 * since they aren't type-specific vocabulary - available whenever `Checks` narrows the vocabulary, same as they
 * always are through `UIOptionsType` when it doesn't. Includes every per-field template override `getTemplate()`
 * honours and the `GlobalUISchemaOptions` keys the open vocabulary carries, since those are also type-agnostic and
 * unrecoverable through `Checks` otherwise.
 */
type CommonUiOptions<T, S extends StrictRJSFSchema, F extends FormContextType> = TemplateOverrides<
  T,
  S,
  F,
  OverridableTemplateName
> &
  GlobalUISchemaOptionsKeys & {
    help?: string | ReactElement;
    title?: string;
    description?: string;
    classNames?: string;
    style?: CSSProperties;
    autofocus?: boolean;
    disabled?: boolean;
    readonly?: boolean;
    hideError?: boolean;
    submitButtonOptions?: UISchemaSubmitButtonOptions;
  };

/** @internal The closed vocabulary of a `StrictUiSchema`: `ui:widget`/`ui:field` narrowed to only the names `Checks`
 * declares for the field's type, and the `ui:` namespace closed to just the options it declares plus
 * `CommonUiOptions`: for a known form-data type, every other key, including a typo like `ui:wigdet`, becomes a type
 * error instead of only failing at runtime. For an unknown one, such as a `ui:definitions` entry's, or one whose index
 * signature holds `unknown` values, `ui:options` stays closed to `Checks` but an undeclared `ui:` key is left open.
 * `@rjsf/utils` has no built-in vocabulary of its own to always include here - a theme's `Checks` union (e.g.
 * `@rjsf/core`'s `CoreUiOptionsChecks`) is meant to be unioned in by whoever passes `Checks`.
 */
type StrictUiVocabulary<T, S extends StrictRJSFSchema, F extends FormContextType, Checks> = MakeUIType<
  CommonUiOptions<T, S, F>
> &
  UiOptionsComponentPart<T, S, F, Checks> &
  MakeUIType<RawOptsFor<T, Checks>>;

/** Type describing the uiSchema definitions that can be applied to schemas referenced by `$ref`.
 * Keys are the full `$ref` path (e.g., '#/$defs/node', '#/definitions/address').
 * When a schema with a matching `$ref` is resolved, the corresponding uiSchema definition
 * is automatically applied and merged with any local uiSchema overrides.
 */
export type UiSchemaDefinitions<
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = Record<string, UiSchema<unknown, S, F>>;

/** The members of `T` that can hold nested form fields: the object ones, minus arrays, which nest through `items`
 * rather than by key, and minus the atomic objects. A primitive member is dropped rather than left in, since `keyof`
 * a primitive is its prototype's method names.
 */
type UiSchemaFieldMembers<T> = Exclude<Extract<NonNullable<T>, object>, readonly unknown[] | AtomicValue>;

/** The data whose keys become the nested per-field entries of a `UiSchema` for data of type `T`. Data of an unknown
 * type keeps every field name open; an array nests through `items` rather than by index; a leaf has no nested fields.
 */
type UiSchemaChildData<T> = unknown extends T ? Record<string, unknown> : UnionMembersMerged<UiSchemaFieldMembers<T>>;

/** The keys of `X` that name form fields. A method is not a field, and mapping one would also break assignability
 * for every uiSchema literal, since an object literal's apparent type carries `Object.prototype`'s methods.
 */
type FieldKeys<X> = { [K in keyof X]-?: NonNullable<X[K]> extends (...args: never[]) => unknown ? never : K }[keyof X];

/** Every field-naming key of every member of a union, each typed as the union of what the members that declare it
 * hold. A `oneOf`/`anyOf` field's data is a union, and its uiSchema legitimately names keys from any branch.
 */
type UnionMembersMerged<T> = {
  [K in T extends unknown ? FieldKeys<T> : never]: T extends unknown ? (K extends keyof T ? T[K] : never) : never;
};

/** The data an `additionalProperties` key holds: what `T`'s index signature declares, or `unknown` when it has none */
type AdditionalPropertyData<T> = string extends keyof NonNullable<T> ? NonNullable<T>[string] : unknown;

/** Whether a nested entry is unconstrained: `any` data, or a string index holding any type `unknown` is assignable to,
 * such as `unknown` itself or `{} | null | undefined`, which also covers the `ui:` keys, whose values aren't uiSchemas.
 * A field declared `unknown` isn't one, and keeps its loose `UiSchema`
 */
type IsOpenEntry<K, V> = IsAny<V> extends true ? true : [string, unknown] extends [K, V] ? true : false;

/** A nested field entry. For a key of an untyped `UiSchema`, a field typed `any`, or a string index holding `unknown`,
 * the entry is unconstrained and reads back as `unknown`: the loose `UiSchema` can't stand in, since the string index
 * signature it would sit under also covers the `ui:` keys, whose values aren't uiSchemas. So an untyped `UiSchema`
 * doesn't fit a `UiSchema<T>` where `T`, or the element of an array `T`, has a narrower string index signature, such
 * as `Record<string, string>`, since its `unknown` entries don't fit the `UiSchema` that signature holds for each key
 */
type UiSchemaChild<K, V, S extends StrictRJSFSchema, F extends FormContextType> =
  IsOpenEntry<K, V> extends true ? unknown : UiSchema<V, S, F>;

/** A nested field entry of a `StrictUiSchema`, unconstrained for the same keys as `UiSchemaChild` */
type StrictUiSchemaChild<
  Checks extends AnyUiOptionsCheck,
  K,
  V,
  S extends StrictRJSFSchema,
  F extends FormContextType,
> = IsOpenEntry<K, V> extends true ? unknown : StrictUiSchema<Checks, V, S, F>;

/** Type describing the well-known properties of the `UiSchema` while also supporting all user defined properties,
 * starting with `ui:`. It accepts any `ui:widget`/`ui:field` name and any `ui:`-prefixed option; `StrictUiSchema` is
 * the opt-in form that narrows them to a `Checks` vocabulary.
 *
 * Its fixed keys are written as type literals rather than a shared interface: an interface has no implicit index
 * signature, and would stop a `UiSchema` being assignable to `Record<string, unknown>`.
 */
export type UiSchema<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = {
  [K in keyof UiSchemaChildData<T>]?: UiSchemaChild<K, UiSchemaChildData<T>[K], S, F>;
} & MakeUIType<UIOptionsType<T, S, F>> & { 'ui:options'?: UIOptionsType<T, S, F> & NotInUiOptions } & {
    /** The set of Globally relevant UI Schema options that are read from the root-level UiSchema and stored in the
     * Registry for use everywhere.
     */
    'ui:globalOptions'?: GlobalUISchemaOptions;
    /** By default, any field that is rendered for an `anyOf`/`oneOf` schema will be wrapped inside the `AnyOfField` or
     * `OneOfField` component. This default behavior may be undesirable if your custom field already handles behavior
     * related to choosing one or more subschemas contained in the `anyOf`/`oneOf` schema.
     * By providing a `true` value for this flag in association with a custom `ui:field`, the wrapped components will be
     * omitted, so just one instance of the custom field will be rendered. If the flag is omitted or set to `false`,
     * your custom field will be wrapped by `AnyOfField`/`OneOfField`.
     */
    'ui:fieldReplacesAnyOrOneOf'?: boolean;
    /** Class names applied to the field, consumed by `SchemaField` rather than passed down. `ui:classNames` is the
     * prefixed spelling of the same thing; this unprefixed one is kept for backwards compatibility.
     */
    classNames?: string;
    /** The uiSchema for items in an array. Can be an object for a uniform uiSchema across all items, an array of
     * per-tuple-position uiSchemas for a fixed (tuple) `items` schema, or a function that returns a dynamic uiSchema
     * based on the item's data and index. Beside a `prefixItems` schema it applies to the items past the tuple, as the
     * schema's `items` does.
     * When using a function, it receives the item data, index, and optionally the form context as parameters.
     * The item data is `undefined` for a new row with no default. An array rendered as one multi-select widget has no
     * single item, so to render it the function is called with `undefined` as the item data and `0` as the index.
     * A function that returns `null` or `undefined` leaves that item its default UI.
     */
    items?:
      | UiSchema<ArrayElement<T>, S, F>
      | UiSchema<ArrayElement<T>, S, F>[]
      | Bivariant<
          [itemData: ArrayElement<T> | undefined, index: number, formContext?: F],
          UiSchema<ArrayElement<T>, S, F> | null | undefined
        >;
    /** The uiSchema for each position of a `prefixItems` tuple, positionally */
    prefixItems?: UiSchema<ArrayElement<T>, S, F>[];
    /** The uiSchema applied to properties added through the schema's `additionalProperties`, typed by the data those
     * properties hold: the index signature's value type when `T` declares one, otherwise `unknown`
     */
    additionalProperties?: UiSchema<AdditionalPropertyData<T>, S, F>;
    /** The uiSchema applied to the items a fixed-items array accepts beyond its tuple, per `additionalItems` */
    additionalItems?: UiSchema<ArrayElement<T>, S, F>;
    /** The uiSchema for each subschema of an `anyOf`, positionally */
    anyOf?: UiSchema<T, S, F>[];
    /** The uiSchema for each subschema of a `oneOf`, positionally */
    oneOf?: UiSchema<T, S, F>[];
    /** An object containing uiSchema definitions keyed by JSON Schema `$ref` paths.
     * When a schema with a `$ref` is resolved, the corresponding uiSchema definition is automatically
     * applied and merged with any local uiSchema overrides at that path.
     * Keys must be full `$ref` paths (e.g., '#/$defs/node', '#/definitions/address'). A definition applies to whichever
     * field references it, so its form-data type is unknown rather than the root form's.
     */
    'ui:definitions'?: UiSchemaDefinitions<S, F>;
  };

/** The opt-in, stricter form of `UiSchema`: `ui:widget`/`ui:field` are narrowed to only the names a `Checks` union (of
 * `UiOptionsCheck`) declares valid for each field's form-data type, and the `ui:` namespace is closed to just the
 * options it declares - see `UiOptionsCheck`. `@rjsf/utils` has no widgets of its own, so it doesn't export a `Checks`
 * union to pass; use a theme's, e.g. `@rjsf/core`'s `CoreUiOptionsChecks`. `Checks` comes first because it is the one
 * argument that has no sensible default.
 *
 * Its declared type is not assignable to the `UiSchema` that `Form` takes, since its closed `ui:options` has no index
 * signature; check an object literal against it with `satisfies` instead, which leaves the literal's own type in place.
 *
 * It is a separate type rather than a `Checks` parameter on `UiSchema` because a conditional on such a parameter inside
 * `UiSchema` keeps TypeScript from measuring `UiSchema`'s variance cheaply, for every `UiSchema` in every package.
 */
export type StrictUiSchema<
  Checks extends AnyUiOptionsCheck,
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = {
  [K in keyof UiSchemaChildData<T>]?: StrictUiSchemaChild<Checks, K, UiSchemaChildData<T>[K], S, F>;
} & StrictUiVocabulary<T, S, F, Checks> & {
    /** As `UiSchema`'s `ui:globalOptions` */
    'ui:globalOptions'?: GlobalUISchemaOptions;
    /** As `UiSchema`'s `ui:fieldReplacesAnyOrOneOf` */
    'ui:fieldReplacesAnyOrOneOf'?: boolean;
    /** As `UiSchema`'s `classNames` */
    classNames?: string;
    /** As `UiSchema`'s `items` */
    items?:
      | StrictUiSchema<Checks, ArrayElement<T>, S, F>
      | StrictUiSchema<Checks, ArrayElement<T>, S, F>[]
      | Bivariant<
          [itemData: ArrayElement<T> | undefined, index: number, formContext?: F],
          StrictUiSchema<Checks, ArrayElement<T>, S, F> | null | undefined
        >;
    /** As `UiSchema`'s `prefixItems` */
    prefixItems?: StrictUiSchema<Checks, ArrayElement<T>, S, F>[];
    /** As `UiSchema`'s `additionalProperties` */
    additionalProperties?: StrictUiSchema<Checks, AdditionalPropertyData<T>, S, F>;
    /** As `UiSchema`'s `additionalItems` */
    additionalItems?: StrictUiSchema<Checks, ArrayElement<T>, S, F>;
    /** As `UiSchema`'s `anyOf` */
    anyOf?: StrictUiSchema<Checks, T, S, F>[];
    /** As `UiSchema`'s `oneOf` */
    oneOf?: StrictUiSchema<Checks, T, S, F>[];
    /** As `UiSchema`'s `ui:definitions` */
    'ui:definitions'?: Record<string, StrictUiSchema<Checks, unknown, S, F>>;
  };

/** A `CustomValidator` function takes in a `formData`, `errors`, `uiSchema` and `errorSchema` objects and returns the given `errors`
 * object back, while potentially adding additional messages to the `errors`
 */
export type CustomValidator<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = (
  formData: T | undefined,
  errors: FormValidation<T>,
  uiSchema?: UiSchema<T, S, F>,
  errorSchema?: ErrorSchema<T>,
) => FormValidation<T>;

/** An `ErrorTransformer` function will take in a list of `errors` & a `uiSchema` and potentially return a
 * transformation of those errors in what ever way it deems necessary
 */
export type ErrorTransformer<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> = (errors: RJSFValidationError[], uiSchema?: UiSchema<T, S, F>) => RJSFValidationError[];

/** The type that describes the data that is returned from the `ValidatorType.validateFormData()` function */
export interface ValidationData<T> {
  /** The validation errors as a list of `RJSFValidationError` objects */
  errors: RJSFValidationError[];
  /** The validation errors in the form of an `ErrorSchema` */
  errorSchema: ErrorSchema<T>;
}

/** What `ValidatorType.rawValidation()` returns: the engine's own errors, as `E` from a validator that names its
 * engine's error type, and the error thrown when validation couldn't run
 */
export interface RawValidationResult<E = unknown> {
  /** The errors the engine reported, if any */
  errors?: E[];
  /** The error thrown when the engine couldn't run validation, such as on an invalid schema */
  validationError?: Error;
}

/** The interface that describes the validation functions that are provided by a Validator implementation used by the
 * schema utilities.
 */
export interface ValidatorType<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType> {
  /** This function processes the `formData` with an optional user contributed `customValidate` function, which receives
   * the form data and a `errorHandler` function that will be used to add custom validation errors for each field. Also
   * supports a `transformErrors` function that will take the raw AJV validation errors, prior to custom validation and
   * transform them in what ever way it chooses. The form data type `T` is a parameter of the call rather than of the
   * validator, since a validator checks data of any shape against a schema and one instance serves every `Form`.
   *
   * @param formData - The form data to validate
   * @param schema - The schema against which to validate the form data
   * @param [customValidate] - An optional function that is used to perform custom validation
   * @param [transformErrors] - An optional function that is used to transform errors after AJV validation
   * @param [uiSchema] - An optional uiSchema that is passed to `transformErrors` and `customValidate`
   * @param [getCustomValidateFormData] - Returns the `formData` to hand `customValidate`, with the form's defaults
   *        already applied. `Form` supplies it so those defaults honor the `customMergeAllOf` and
   *        `defaultFormStateBehavior` it was given, which a validator has no way to know. It is a function rather than
   *        the data so that `undefined` is a value it can return rather than a way of saying it was not supplied, and
   *        so an implementation that computes the defaults itself never makes the caller compute them too. Left out,
   *        the validator computes them with whatever it knows of the form's settings, which for most implementations is
   *        nothing: the default `allOf` merge and no `defaultFormStateBehavior`
   * @param [getFieldTitle] - Returns the title the form labels the field at a data path with, such as
   *        `['arr', '0', 'name']`, or `undefined` for a field it labels with none, which names an error's field in its
   *        `message`, `title` and `stack`. `Form` supplies it, from `SchemaUtilsType.getFieldTitleLookup()`, so the
   *        titles follow the `customMergeAllOf`, `additionalPropertiesWhenAbsent`, `widgets` and `formContext` it was
   *        given and the option each field shows. Left out, the validator reads them with `createFieldTitleLookup()`,
   *        knowing none of those but the `customMergeAllOf` a precompiled validator was created with
   */
  validateFormData<T = unknown>(
    formData: T | undefined,
    schema: S,
    customValidate?: CustomValidator<T, S, F>,
    transformErrors?: ErrorTransformer<T, S, F>,
    uiSchema?: UiSchema<T, S, F>,
    getCustomValidateFormData?: () => T,
    getFieldTitle?: (path: string[]) => string | undefined,
  ): ValidationData<T>;
  /** Validates data against a schema, returning true if the data is valid, or
   * false otherwise. If the schema is invalid, then this function will return
   * false. The form checks a condition or an option by handing `{ $ref: '#/<pointer>' }` naming where it sits in the
   * `rootSchema`, so a `$ref` local to the root has to be resolved against the `rootSchema`, wherever it appears.
   *
   * It must not change the `formData`, at any depth: the form checks the same data against many conditions and
   * options, and `getClosestMatchingOption()` reuses what it found for data it already checked during the same call
   * without looking at the data again. An engine that fills defaults in, coerces values or removes properties as it
   * validates, as Ajv does with `useDefaults`, `coerceTypes` or `removeAdditional` or with a keyword that writes into
   * the data, such as ajv-keywords' `transform`, has to be handed a copy.
   *
   * @param schema - The schema against which to validate the form data, often a `$ref` local to the `rootSchema`
   * @param formData - The form data to validate
   * @param rootSchema - The root schema that a `$ref` starting with `#` in the `schema` names
   */
  isValid(schema: S, formData: unknown, rootSchema: S): boolean;
  /** Runs the pure validation of the `schema` and `formData` without any of the RJSF functionality. Provided for use
   * by the playground. Returns the `errors` from the validation
   *
   * @param schema - The schema against which to validate the form data
   * @param formData - The form data to validate
   */
  rawValidation(schema: S, formData?: unknown): RawValidationResult;
  /** An optional function that can be used to reset validator implementation. Useful for clear schemas in the AJV
   * instance for tests.
   */
  reset?: () => void;
}

/** The interface for the return value of the `findFieldInSchema` function
 */
export interface FoundFieldType<S extends StrictRJSFSchema = RJSFSchema> {
  /** The field that was found, or undefined if it wasn't */
  field?: S;
  /** The requiredness of the field found or undefined if it wasn't */
  isRequired?: boolean;
}

/** The `SchemaUtilsType` interface provides a wrapper around the publicly exported APIs in the `@rjsf/utils/schema`
 * directory such that one does not have to explicitly pass the `SchemaContext` or `rootSchema` to each method. Since
 * both generally do not change across a `Form`, this allows for providing a simplified set of APIs to the `@rjsf/core`
 * components and the various themes as well.
 */
export interface SchemaUtilsType<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> {
  /** Returns the `rootSchema` in the `SchemaUtilsType`: the object the `SchemaUtilsType` was created with, its `$ref`s
   * as written, since each one is resolved against the `$id`s around it where it is looked up. For a root holding a
   * `$dynamicRef` or `$recursiveRef` its draft defines, it is the schema every method reads the root as, which means
   * the same with `$ref`s alone: the one to hand a validator as the root of a schema a method returned
   *
   * @returns - The rootSchema
   */
  getRootSchema(): S;
  /** Returns the `ValidatorType` in the `SchemaUtilsType`
   *
   * @returns - The `ValidatorType`
   */
  getValidator(): ValidatorType<S, F>;
  /** Determines whether either the `context` or `rootSchema` differ from the ones associated with this instance of the
   * `SchemaUtilsType`. If either `context.validator` or `rootSchema` are falsy, then return false to prevent the
   * creation of a new `SchemaUtilsType` with incomplete properties.
   *
   * @param context - The `SchemaContext` that will be compared against the current one
   * @param rootSchema - The root schema that will be compared against the current one
   * @returns - True if the `SchemaUtilsType` differs from the given `context` or `rootSchema`
   */
  doesSchemaUtilsDiffer(context: SchemaContext<S, F>, rootSchema: S): boolean;
  /** Returns whether the object `schema` takes keys its own `properties` don't name, an absent `additionalProperties`
   * read as the `SchemaContext`'s `additionalPropertiesWhenAbsent` says
   *
   * @param schema - The object schema to check
   * @returns - True when the object takes keys beyond the ones its `properties` name
   */
  allowsAdditionalProperties(schema: S): boolean;
  /** Checks whether the field described by `schema`, having the `uiSchema` and `formData`, supports expanding: it takes
   * additional properties, an absent `additionalProperties` read as the `SchemaContext`'s
   * `additionalPropertiesWhenAbsent` says, is not forced as non-expandable by the `uiSchema`, the `formData` object
   * doesn't already have `schema.maxProperties` elements and the names `schema.propertyNames` enumerates are not all
   * taken
   *
   * @param schema - The schema for the field that is being checked
   * @param [uiSchema] - The uiSchema for the field
   * @param [formData] - The formData for the field
   * @returns - True if the schema element has additionalProperties, is expandable, is not at the maxProperties limit
   *          and has an allowed property name left to take
   */
  canExpand(schema: S, uiSchema?: UiSchema<T, S, F>, formData?: T): boolean;
  /** Says whether `newSchema` constrains a field as `oldSchema` did, each `default` read as the one the defaults fill
   * the field with under the `SchemaContext`'s `defaultFormStateBehavior`, see `constrainsAlike()`
   *
   * @param oldSchema - The field's schema before the change
   * @param newSchema - The field's schema after the change
   * @param [oldFill={}] - What the defaults handed the field before the change, see `FieldFill`
   * @param [newFill={}] - What the defaults hand the field after the change
   * @returns - Whether both schemas constrain the field alike
   */
  constrainsAlike(oldSchema: S, newSchema: S, oldFill?: FieldFill, newFill?: FieldFill): boolean;
  /** Returns what the defaults hand the child of the field `schema` describes at `key`, a property name or an item's
   * index, given `fill`, what they hand that field, see `childFillOf()`
   *
   * @param schema - The field's schema, already retrieved
   * @param fill - What the defaults hand the field
   * @param key - The property name or item index of the child
   * @returns - What the defaults hand the child
   */
  childFillOf(schema: S, fill: FieldFill, key: string | number): FieldFill;
  /** Finds the field specified by the `path` within the root or recursed `schema`. If there is no field for the specified
   * `path`, then the default `{ field: undefined, isRequired: undefined }` is returned. It determines whether a leaf
   * field is in the `required` list for its parent and if so, it is marked as required on return. At each key of the
   * `path`, a property declared beside an `anyOf` or `oneOf` is found before its options are, and a key no property
   * declares is found through `patternProperties` or `additionalProperties`.
   *
   * @param schema - The current node within the JSON schema
   * @param path - The remaining keys in the path to the desired field
   * @param [formData] - The form data that is used to determine which oneOf option
   * @returns - An object that contains the field and its required state. If no field can be found then
   *            `{ field: undefined, isRequired: undefined }` is returned.
   */
  findFieldInSchema(schema: S, path: SchemaFieldPath, formData?: T): FoundFieldType<S>;
  /** Finds the option of `schema['any/oneOf']` a field renders for `formData`: with a discriminator, the option whose
   * `properties[discriminator].default` or `.const` matches the `formData[discriminator]` value, or whose `.enum` holds
   * it, the one `getClosestMatchingOption()` picks for the data among several holding it, and with none, the option
   * `getClosestMatchingOption()` picks for the data.
   *
   * @param schema - The schema element in which to search for the selected oneOf option
   * @param fallbackField - Not read, since options with no discriminator aren't told apart by any one property
   * @param xxx - Either `oneOf` or `anyOf`, defines which value is being sought
   * @param [formData] - The form data that is used to determine which oneOf option
   * @returns - The anyOf/oneOf option that matches the discriminator, or the closest to the data for options with no
   *            discriminator, or undefined if a discriminated list selects nothing
   */
  findSelectedOptionInXxxOf(schema: S, fallbackField: string, xxx: 'anyOf' | `oneOf`, formData?: T): S | undefined;
  /** Returns the superset of `formData` that includes the given set updated to include any missing fields that have
   * computed to have defaults provided in the `schema`.
   *
   * @param schema - The schema for which the default state is desired
   * @param [formData] - The current formData, if any, onto which to provide any missing defaults
   * @param [includeUndefinedValues=false] - Optional flag, if true, cause undefined values to be added as defaults.
   *          If "excludeObjectChildren", cause undefined values for this object and pass `includeUndefinedValues` as
   *          false when computing defaults for any nested object properties. A key an object `const` doesn't name is
   *          left out even so, since the `const` rejects the object listing it as undefined.
   * @param initialDefaultsGenerated - Indicates whether or not initial defaults have been generated
   * @param [uiSchema] - Optional uiSchema, used to apply `ui:emptyValue` and `ui:initialValue` as defaults
   * @param [uiSchemaDefinitions] - Optional `ui:definitions`, applied at every `$ref`-resolved node the same way
   *          `SchemaField` applies them. Defaults to `uiSchema['ui:definitions']`; pass it explicitly when `uiSchema`
   *          is itself a sub-uiSchema (an array item, a `oneOf`/`anyOf` option, `additionalProperties`, ...) that
   *          doesn't carry the root's own `ui:definitions`.
   * @param [fieldState] - The option each field shows, by its path from `schema`, so a field offering `anyOf`/`oneOf`
   *        options that holds data computes its defaults from its shown option. Without it, or for a field holding no
   *        data yet, the option the data, or the field's `default`, matches best
   * @returns - The resulting `formData` with all the defaults provided
   */
  getDefaultFormState(
    schema: S,
    formData?: T,
    includeUndefinedValues?: boolean | 'excludeObjectChildren',
    initialDefaultsGenerated?: boolean,
    uiSchema?: UiSchema<T, S, F>,
    uiSchemaDefinitions?: UiSchemaDefinitions<S, F>,
    fieldState?: FormFieldState<S>,
  ): T | T[] | null | undefined;
  /** Determines whether the combination of `schema` and `uiSchema` properties indicates that the label for the `schema`
   * should be displayed in a UI.
   *
   * @param schema - The schema for which the display label flag is desired
   * @param [uiSchema] - The UI schema from which to derive potentially displayable information
   * @param [globalOptions={}] - The Global UI Schema from which to get any fallback `xxx` options, as `pickGlobalUiOptions()` leaves them
   * @returns - True if the label should be displayed or false if it should not
   * @deprecated Kept through v7 for a field rendered without a plan, which says what draws its label
   */
  getDisplayLabel(schema: S, uiSchema?: UiSchema<T, S, F>, globalOptions?: GlobalUISchemaOptions): boolean;
  /** Returns the value the defaults fill the field `schema` describes with when it holds no data, given `fill`, what
   * they hand it, under the `SchemaContext`'s `defaultFormStateBehavior`, see `getFilledDefault()`
   *
   * @param schema - The field's schema, already retrieved
   * @param [fill={}] - What the defaults hand the field, see `FieldFill`
   * @returns - The value the field is filled with, or `undefined` where there is none
   */
  getFilledDefault(schema: S, fill?: FieldFill): unknown;
  /** Returns the default the field `schema` describes takes before the defaults fill it out, given `fill`, what they
   * hand it: its own `default`, the one its ancestors hand it and the `const` it takes, combined as the fill combines
   * them, see `getFieldDefault()`
   *
   * @param schema - The field's schema, already retrieved
   * @param [fill={}] - What the defaults hand the field, see `FieldFill`
   * @returns - The field's default, or `undefined` where it has none
   */
  getFieldDefault(schema: S, fill?: FieldFill): unknown;
  /** Determines which of the given `options` provided most closely matches the `formData`.
   * Returns the index of the option that is valid and is the closest match, or 0 if there is no match.
   *
   * The closest match is determined using the number of matching properties, and more heavily favors options with
   * matching readOnly, default, or const values.
   *
   * @param formData - The form data associated with the schema
   * @param options - The list of options that can be selected from
   * @param [selectedOption] - The index of the currently selected option, defaulted to -1 if not specified
   * @param [discriminatorField] - The optional name of the field within the options object whose value is used to
   *          determine which option is selected
   * @param [offeredBy] - The schema of the field offering the options, as written where it offers them, which says
   *          whether an option takes the data's extra keys an absent keyword takes (see `getClosestMatchingOption()`); it
   *          has no effect on the options `retrieveSchema()` hands out, so pass copies of a retrieved field's options
   * @returns - The index of the option that is the closest match to the `formData` or the `selectedOption` if no match
   */
  getClosestMatchingOption(
    formData: T | undefined,
    options: S[],
    selectedOption?: number,
    discriminatorField?: string,
    offeredBy?: S,
  ): number;
  /** Given the `formData` and list of `options`, attempts to find the index of the first option that matches the data.
   * Where no option matches, returns the first option whose `const` is an Ajv `$data` reference, see
   * `constIsDataReference()`, and whose `type` allows the data, which is no object or array, where every other option
   * rejects the data by its `type`, `const` or `enum`, and otherwise the first option.
   *
   * @param formData - The current formData, if any, used to figure out a match
   * @param options - The list of options to find a matching options from
   * @param [discriminatorField] - The optional name of the field within the options object whose value is used to
   *          determine which option is selected
   * @returns - The firstindex of the matched option or 0 if none is available
   */
  getFirstMatchingOption(formData: T | undefined, options: S[], discriminatorField?: string): number;
  /** Reads the value at `path` within a schema, additionally retrieving `$ref`s as needed to resolve
   * schemas containing potentially nested `$ref`s.
   *
   * @param schema - The current node within the JSON schema recursion
   * @param path - The remaining keys in the path to the desired property
   * @param defaultValue - The value to return if a value is not found for the `pathList` path
   * @returns - The internal schema from the `schema` for the given `path` or the `defaultValue` if not found
   */
  getFromSchema(schema: S, path: SchemaFieldPath, defaultValue: T): T;
  getFromSchema(schema: S, path: SchemaFieldPath, defaultValue: S): S;
  getFromSchema(schema: S, path: SchemaFieldPath, defaultValue: T | S): S | T;
  /** Checks to see if the `schema` and `uiSchema` combination represents an array of files
   *
   * @param schema - The schema for which check for array of files flag is desired
   * @param [uiSchema] - The UI schema from which to check the widget
   * @returns - True if schema/uiSchema contains an array of files, otherwise false
   */
  isFilesArray(schema: S, uiSchema?: UiSchema<T, S, F>): boolean;
  /** Checks to see if the `schema` combination represents a multi-select
   *
   * @param schema - The schema for which check for a multi-select flag is desired
   * @returns - True if schema contains a multi-select, otherwise false
   */
  isMultiSelect(schema: S): boolean;
  /** Checks to see if the `schema` combination represents a select
   *
   * @param schema - The schema for which check for a select flag is desired
   * @returns - True if schema contains a select, otherwise false
   */
  isSelect(schema: S): boolean;
  /**
   * The function takes a `schema` and `formData` and returns a copy of the formData with any fields not defined in the schema removed.
   * This is useful for ensuring that only data that is relevant to the schema is preserved. Objects with `additionalProperties`
   * keyword set to `true` will not have their extra fields removed.
   *
   * @param schema - The schema to use for filtering the `formData`
   * @param [formData] - The formData to filter
   * @param [fieldState] - The option each field shows, so a field offering `anyOf`/`oneOf` options keeps the data its
   *        shown option describes. Without it, the option a field holding no selection shows for the data
   * @returns The new form data, with any fields not defined in the schema removed
   */
  omitExtraData(schema: S, formData?: T, fieldState?: FormFieldState<S>): T | undefined;
  /** Retrieves an expanded schema that has had all of its conditions, additional properties, references and
   * dependencies resolved and merged into the `schema` given a `rawFormData` that is used to do the potentially
   * recursive resolution.
   *
   * @param schema - The schema for which retrieving a schema is desired
   * @param [formData] - The current formData, if any, to assist retrieving a schema
   * @param [resolveAnyOfOrOneOfRefs] - Optional flag indicating whether to resolved refs in anyOf/oneOf lists
   * @param [selectedOption] - The index of the `anyOf`/`oneOf` option selected for the field, whose declared
   *        properties are left to it and whose extra-key keywords describe the extra keys with the field's own
   * @param [forValidation=false] - Whether the schema is resolved for validation, which keeps a draft-07
   *        `dependencies` entry's `anyOf`/`oneOf` under that keyword when no option applies
   * @returns - The schema having its conditions, additional properties, references and dependencies resolved
   */
  retrieveSchema(
    schema: S,
    formData?: T,
    resolveAnyOfOrOneOfRefs?: boolean,
    selectedOption?: number,
    forValidation?: boolean,
  ): S;
  /** Returns an `ErrorSchema` holding a required error for every field marked `ui:required: true` (via
   * `ui:options.required` or its shorthand) in `uiSchema` whose value is missing from `formData`.
   *
   * @param uiSchema - The uiSchema to scan for `ui:required` fields
   * @param [formData] - The current formData, used to determine which `ui:required` fields are missing
   * @param [uiSchemaDefinitions] - Optional uiSchema fragments keyed by $ref path, resolved via `ui:definitions`
   * @param [globalUiOptions] - Optional global ui:options applied to every field
   * @param [formContext] - Optional formContext passed to the function form of `uiSchema.items`
   * @param [fieldState] - The option each field shows and the `$ref` cycles the user expanded, so the fields walked
   *        are the ones on screen. Without it, a field shows the option its data matches best, and nothing below a
   *        collapsed cycle is walked
   * @returns - An `ErrorSchema` with a required error for every missing `ui:required` field
   */
  getUiRequiredErrorSchema(
    uiSchema: UiSchema<T, S, F> | undefined,
    formData?: T,
    uiSchemaDefinitions?: UiSchemaDefinitions<S, F>,
    globalUiOptions?: GlobalUISchemaOptions,
    formContext?: F,
    fieldState?: FormFieldState<S>,
  ): ErrorSchema<T>;
  /** Returns a function returning the title the form labels the field at a data path with, which names the errors of
   * one validation, see `createFieldTitleLookup()`. A form hands it to its validator, which reads the titles with a
   * `SchemaContext` of its own otherwise, see `ValidatorType.validateFormData()`.
   *
   * @param [formData] - The data the form shows, which picks the branches and options the form renders
   * @param [uiSchema] - The form's uiSchema
   * @param [formContext] - The form's `formContext`, passed to the function form of `uiSchema.items`
   * @param [fieldState] - The option each field shows. Without it, or where the field shows an option outside its
   *        list, a field is read under the option its data matches best
   * @returns - A function returning the title of the field at a data path, such as `['arr', '0', 'name']`, or
   *          `undefined` when the form labels it with none or renders no field at the path
   */
  getFieldTitleLookup(
    formData?: T,
    uiSchema?: UiSchema<T, S, F>,
    formContext?: F,
    fieldState?: FormFieldState<S>,
  ): (path: string[]) => string | undefined;
  /** Sanitize the `data` associated with the `oldSchema` so it is considered appropriate for the `newSchema`. If the
   * new schema does not contain any properties, then `undefined` is returned to clear an object. Due to the
   * nature of schemas, this sanitization happens recursively for nested objects of data. Also, any properties in the
   * old schema that are non-existent in the new schema, or that hold a value the `type` it changes them to can't hold
   * or a string the date or time `format` it changes them to can't show, are removed from the data at every level, as is
   * a property whose value the new schema rejects. A property the data holds as `undefined` stays so where both schemas
   * constrain it alike, and is otherwise removed unless a value replaces it. Scalar `data` is returned as it is where the
   * new schema holds it and, for a string, a new date or time `format` can show it.
   *
   * @param [newSchema] - The new schema for which the data is being sanitized
   * @param [oldSchema] - The old schema from which the data originated
   * @param [data={}] - The form data associated with the schema, defaulting to an empty object when undefined
   * @returns - The new form data, without the fields uniquely associated with the old schema. Will return `undefined`
   *      if the new schema holds none of the data, or where its object or array `const` rejects the
   *      data, and a copy of that `const` where the data holds the old schema's
   */
  sanitizeDataForNewSchema(newSchema?: S, oldSchema?: S, data?: unknown): T;
}
