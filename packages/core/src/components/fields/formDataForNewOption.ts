import {
  CONST_KEY,
  deepEquals,
  DEFAULT_KEY,
  getByPath,
  getDiscriminatorFieldFromSchema,
  getPropertySchema,
  getRenderedOptionSchema,
  getSchemaType,
  getXxxOfKey,
  isConstant,
  isConstantSelect,
  isPlainObject,
  isSchemaObject,
  mergeSchemas,
  toConstant,
} from '@rjsf/utils';
import type {
  FieldFill,
  FormContextType,
  GenericObjectType,
  GlobalUISchemaOptions,
  RJSFSchema,
  SchemaUtilsType,
  StrictRJSFSchema,
  UiSchema,
  UiSchemaDefinitions,
} from '@rjsf/utils';

import { clearsIn, keepRecordedClears } from '../keepClears.ts';
import { asFieldValue } from '../uiState.ts';
import { declaresProperty, withGlobalUiOptions } from './fieldWidgetUtils.ts';

/** Returns `option` carrying the `required` that `parentSchema` declares, which is what decides whether the form
 * populates a key at all under a `defaultFormStateBehavior` keyed off `required`. A schema's defaults
 * have to be computed from this rather than from the option alone, or the same data behaves differently depending
 * on whether `required` was written on the option or on the schema holding the `oneOf`/`anyOf`.
 *
 * The parent's other keywords are deliberately left out, so this is narrower than the schema `MultiSchemaField`
 * renders with `getRenderedOptionSchema()`. That schema also carries the parent's `type`, and for a parent that is not
 * an object every other keyword describing the value, so an option omitting them still picks the right widget, but a
 * type the option never stated tells `getDefaultFormState()` to build a value the option does not describe — a
 * cleared array comes back as `[null, null]` rather than staying cleared. The data is sanitized against the rendered
 * schema instead, see `renderedOption()`.
 *
 * @param [parentSchema] - The schema holding the `oneOf`/`anyOf`
 * @param [option] - The option to merge the parent's `required` into
 * @returns - The option with the parent's `required`, or undefined when there is no option
 */
function withParentRequired<S extends StrictRJSFSchema = RJSFSchema>(parentSchema?: S, option?: S): S | undefined {
  if (!option || !parentSchema?.required) {
    return option;
  }
  return mergeSchemas({ required: parentSchema.required }, option) as S;
}

/** Returns `option` as `MultiSchemaField` renders it, which is what the data being carried across a switch was entered
 * against. Sanitizing against the bare option instead would discard every value the option only holds through what it
 * inherits: an array whose options only limit its length would lose its items, since neither bare option is an array.
 *
 * @param [parentSchema] - The schema holding the `oneOf`/`anyOf`
 * @param [option] - The option to render
 * @returns - The option as it is rendered, or `option` as it is when there is no parent or no option
 */
function renderedOption<S extends StrictRJSFSchema = RJSFSchema>(parentSchema?: S, option?: S): S | undefined {
  if (!option || !parentSchema) {
    return option;
  }
  const rendered = getRenderedOptionSchema<S>(parentSchema, option);
  // A property the parent declares too is rendered by the parent's field, met with the option's declaration of it, so
  // what it holds was entered against that declaration as well: a discriminator the old option pins is the old option's
  return rendered === option || !isPlainObject(option.properties)
    ? rendered
    : { ...rendered, properties: { ...option.properties, ...rendered.properties } };
}

/** Determines whether `schema` declares a value of its own, which is what a schema that is not an object has instead
 * of a per-property declaration.
 *
 * @param schema - The schema to test
 * @returns - True when the schema declares a `default` or `const`
 */
function declaresOwnValue<S extends StrictRJSFSchema = RJSFSchema>(schema: S): boolean {
  return DEFAULT_KEY in schema || CONST_KEY in schema;
}

/** Determines whether `option` declares a value for `key`, either on the property's own schema, resolved first, or in
 * the option's own `default` object. `sanitizeFieldTree()` reads what a conditional branch declares for a key the same
 * way.
 *
 * The computed defaults are no guide on their own, which is the whole reason this exists: `getDefaultFormState()` also
 * returns a nested object's leaf defaults, `{}` for a required object, `[]` for a required array, `false` for a
 * required boolean and an `items` default repeated up to `minItems`. None of those is the option saying what the key
 * should hold, so treating them as such replaces a value the user is still holding with an empty container or with a
 * subset of what was there.
 *
 * @param schemaUtils - The `SchemaUtilsType` implementation to resolve the property schema with
 * @param option - The option whose declaration is being tested
 * @param key - The name of the property to test
 * @returns - True when the option declares a `default` or `const` for `key`
 */
function optionDeclaresValueFor<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schemaUtils: SchemaUtilsType<T, S, F>, option: S, key: string): boolean {
  if (declaresOwnValue<S>(schemaUtils.retrieveSchema(getPropertySchema<S>(option, key)))) {
    return true;
  }
  return givesKey(option[DEFAULT_KEY], key);
}

/** Whether an option's own `default` is an object giving `key` a value */
function givesKey(optionDefault: unknown, key: string): optionDefault is GenericObjectType {
  // `Object.hasOwn()`, so a property named `constructor` or `toString` is not answered for by the member every object
  // inherits under that name
  return isPlainObject(optionDefault) && Object.hasOwn(optionDefault, key);
}

/** What `option`'s own fill hands its property `key`, read as the property computes it, whether or not it is written
 * there, see `FieldFill`
 */
function optionFillOf<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  option: S | undefined,
  key: string,
): FieldFill {
  if (option === undefined) {
    return {};
  }
  const { inheritedDefault, inheritedConst, inheritedConstWins, isRequired } = schemaUtils.childFillOf(option, {}, key);
  return { inheritedDefault, inheritedConst, inheritedConstWins, isRequired };
}

/** Whether two options' schemas for `key` describe the same field, so a clear of it carries over a switch. A `Form`
 * judges the keys it puts back itself, with what the defaults hand the field holding the options, see
 * `sanitizeFieldTree()`, so this reads only what each option itself gives the key
 */
function holdsSameField<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  key: string,
  oldOption: S | undefined,
  newOption: S | undefined,
): boolean {
  const oldProperty = getByPath(oldOption?.properties, key);
  const newProperty = getByPath(newOption?.properties, key);
  return (
    !isSchemaObject<S>(oldProperty) ||
    !isSchemaObject<S>(newProperty) ||
    schemaUtils.constrainsAlike(
      schemaUtils.retrieveSchema(oldProperty),
      schemaUtils.retrieveSchema(newProperty),
      optionFillOf<T, S, F>(schemaUtils, oldOption, key),
      optionFillOf<T, S, F>(schemaUtils, newOption, key),
    )
  );
}

/** Returns `data` without each key the switch discarded that holds `undefined`: one both options declare under different
 * constraints, whose `undefined` is a clear of the old option's field that gives way to the new one's defaults, and one
 * the old option declares and neither the new option's `properties` nor the schema holding the options declares.
 * `sanitizeDataForNewSchema()` removes both kinds itself, but the defaults filled in afterwards add one back where the
 * new option declares it, through its `properties`, `allOf` or a condition. Left in place, such a key is an extra key of
 * the object holding the options, which renders it as an additional property holding nothing and counts it against its
 * `maxProperties` and its `propertyNames`.
 *
 * @param schemaUtils - The schema utilities, to read a property's schema
 * @param data - The data with the new option's defaults filled in
 * @param [oldOption] - The option switched away from, as it is rendered
 * @param [newOption] - The option switched to, as it is rendered
 * @param [parentSchema] - The schema holding the `oneOf`/`anyOf`
 * @returns - `data`, or a copy of it without the discarded keys
 */
function removeDiscardedKeys<
  D extends GenericObjectType,
  T,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(schemaUtils: SchemaUtilsType<T, S, F>, data: D, oldOption?: S, newOption?: S, parentSchema?: S): D {
  const oldProperties: object = oldOption?.properties ?? {};
  const newProperties: object = newOption?.properties ?? {};
  // The schema holding the options arrives with the extra keys of its data stubbed among its `properties`, a key the
  // old option declares among them, and a stub declares nothing
  const parentProperties = parentSchema?.properties ?? {};
  const discardedKeys = Object.keys(data).filter(
    (key) =>
      data[key] === undefined &&
      Object.hasOwn(oldProperties, key) &&
      (Object.hasOwn(newProperties, key)
        ? !holdsSameField(schemaUtils, key, oldOption, newOption)
        : !declaresProperty<S>(parentProperties, key)),
  );
  if (discardedKeys.length === 0) {
    return data;
  }
  const kept = { ...data };
  discardedKeys.forEach((key) => delete kept[key]);
  return kept;
}

/** The field holding the options with `option` as its only one, and the field's uiSchema with the option's as its
 * only one and the form's global UI options, which is how the field's own defaults for that option are computed;
 * undefined when there is no field holding options
 */
function fieldWithOnlyOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  parentSchema: S | undefined,
  option: S | undefined,
  optionUiSchema: UiSchema<T, S, F> | undefined,
  globalUiOptions: GlobalUISchemaOptions | undefined,
): { schema: S; uiSchema: UiSchema<T, S, F> | undefined } | undefined {
  const xxxOfKey = parentSchema && getXxxOfKey<S>(parentSchema);
  if (!parentSchema || !xxxOfKey) {
    return undefined;
  }
  // A uiSchema holding the option's own under the field's `anyOf`/`oneOf`, which TypeScript can't relate to the
  // `UiSchema<T>` of a generic `T`
  const ownUiSchema = optionUiSchema && ({ [xxxOfKey]: [optionUiSchema] } as UiSchema<T, S, F>);
  return {
    schema: { ...parentSchema, [xxxOfKey]: [option] },
    uiSchema: withGlobalUiOptions<T, S, F>(ownUiSchema, globalUiOptions),
  };
}

/** What the switch carries for the new option. A new option declaring no `properties`, `const` or `enum` gets nothing
 * from the sanitize, so the switch carries the data without the keys only the old option declares: the object's own
 * fields, a field the old option re-declares among them, and its extra keys, as the sanitize keeps them beside an
 * option declaring properties. Any other `undefined` the sanitize returns, as for an object `const` the data fails, is
 * a clear and stays one.
 *
 * @param formData - The form data associated with the old option
 * @param sanitized - What the sanitize made of `formData` for the new option
 * @param options - The options switched between as they are rendered
 * @param parentSchema - The schema holding the options, its extra keys stubbed among its `properties`
 * @returns - What the switch carries
 */
function carriedData<T, S extends StrictRJSFSchema>(
  formData: unknown,
  sanitized: T | undefined,
  { renderedOldOption, renderedNewOption }: { renderedOldOption?: S; renderedNewOption?: S },
  parentSchema: S | undefined,
): T | undefined {
  if (!isPlainObject(formData) || !renderedOldOption || !renderedNewOption || !parentSchema) {
    return sanitized;
  }
  const oldProperties: GenericObjectType = renderedOldOption.properties ?? {};
  const newProperties: GenericObjectType = renderedNewOption.properties ?? {};
  // The object arrives with the extra keys of its data stubbed for the old option among its `properties`, and a key it
  // declares stays its own field, even where the old option declares it again, as to narrow it
  const parentProperties = parentSchema.properties ?? {};
  // `Object.hasOwn()`, so an old property named `constructor` or `toString` the data doesn't hold isn't answered for by
  // the member every object inherits under that name
  const oldOnly = new Set(
    Object.keys(oldProperties).filter(
      (key) =>
        !Object.hasOwn(newProperties, key) &&
        !declaresProperty<S>(parentProperties, key) &&
        Object.hasOwn(formData, key),
    ),
  );
  const declaresNoProperties =
    renderedNewOption.properties === undefined &&
    !(CONST_KEY in renderedNewOption) &&
    renderedNewOption.enum === undefined &&
    getSchemaType<S>(renderedNewOption) === 'object';
  return sanitized === undefined && declaresNoProperties
    ? asFieldValue<T>(Object.fromEntries(Object.entries(formData).filter(([key]) => !oldOnly.has(key))))
    : sanitized;
}

/** The keys `formData` held, with their values, for a form taking the switch to put back, see `OptionSwitchData`: none
 * where the switch carries no object, as where the new option's object `const` or `enum` replaced the data. A clear of
 * a key neither the new option nor the field declares leaves with the old option's field, as the sanitize drops it, and
 * so does a `null` the switch dropped, which the sanitize reads as holding no object. The `discriminator` property and
 * the selector's key are left out: their values name the option, so the old one, put back, would have the form read
 * the data under the option switched away from
 *
 * @param formData - The form data associated with the old option
 * @param carried - What the switch carries for the new option
 * @param isDeclared - Whether the option switched to, as it is rendered, or the field declares a key
 * @param namesOption - Whether a key's value names the option: the `discriminator` property or the selector's key
 * @returns - The keys to put back with their values, if any
 */
function heldKeys(
  formData: unknown,
  carried: unknown,
  isDeclared: (key: string) => boolean,
  namesOption: (key: string) => boolean,
): GenericObjectType | undefined {
  if (!isPlainObject(formData) || !isPlainObject(carried)) {
    return undefined;
  }
  const held = Object.entries(formData).filter(([key, value]) => {
    if (namesOption(key)) {
      return false;
    }
    if (value === undefined) {
      return isDeclared(key);
    }
    return value !== null || Object.hasOwn(carried, key);
  });
  return held.length > 0 ? Object.fromEntries(held) : undefined;
}

/** The uiSchemas the defaults of the two options are computed with, named so the old and new cannot be swapped, the
 * form's global UI options, which say where the Optional Data Controls leave an optional object out of the defaults,
 * and the key a selector writes the option picked to, as `ui:optionsSchemaSelector` names it for a
 * `LayoutMultiSchemaField`
 */
interface OptionUiSchemas<T, S extends StrictRJSFSchema, F extends FormContextType> {
  newOptionUiSchema?: UiSchema<T, S, F>;
  oldOptionUiSchema?: UiSchema<T, S, F>;
  uiSchemaDefinitions?: UiSchemaDefinitions<S, F>;
  globalUiOptions?: GlobalUISchemaOptions;
  selectorField?: string;
}

/** What `formDataForNewOption()` makes of a switch: the data it carries, and the object the data held before it, whose
 * keys a form taking the switch puts back as they were and judges against the option switched away from, with what the
 * defaults hand the field there, which the switch alone can't see, see `sanitizeFieldTree()`
 */
export interface OptionSwitchData<T> {
  formData: T | undefined;
  held?: GenericObjectType;
}

/** Computes the form data to carry across a switch from `oldOption` to `newOption` of a `oneOf`/`anyOf`.
 *
 * `sanitizeDataForNewSchema()` drops what the new option cannot hold, and `getDefaultFormState()` fills in what it
 * declares, but neither lets the new option's `default` reach a key that already holds something, so a value the old
 * option's `default` put there outlasts the switch and switching back does not restore it
 * ([#4476](https://github.com/rjsf-team/react-jsonschema-form/issues/4476)). Deleting such a key outright is what lets
 * the fill below reach it, as it reaches a key sanitize removed.
 *
 * A key qualifies only when all of the following hold, which between them keep the deletion from stranding data the
 * user or the caller supplied:
 *
 * - It carried a value over. A key that arrived empty has nothing stale in it.
 * - The new option declares a value for it, as a property `default`/`const` or through the option's own `default`
 *   object. The computed defaults say more than an option declares, so honoring them alone would delete a nested
 *   object's leaf defaults, a required array's `[]` or a required boolean's `false` — none of which the option
 *   asked for.
 * - The new option's computed defaults also hold something for it, so the fill is certain to put a value back.
 *   What an option declares and what `computeDefaults()` acts on are not the same set: a `default` reached through
 *   `allOf` or `if`/`then` resolves here but is not filled, and a `const` is skipped entirely under
 *   `constAsDefaults: 'never'`. Deleting on the declaration alone would empty those keys for good.
 * - The old option declares a value for it, and the key still holds it.
 *
 * Staleness is judged against `formData` as it arrived, not against the sanitized copy: sanitize rewrites a nested
 * value whenever the two options declare different properties for it, removing a key the new option drops and adding
 * a leaf default for one it adds, and the rewritten value no longer resembles the default it came
 * from. Both sets of defaults use `excludeObjectChildren`, the flag the fill below uses, so all three describe the
 * same thing; computing them any other way makes them disagree under a `defaultFormStateBehavior`
 * that suppresses object defaults. They describe what an earlier switch through here wrote rather than every default
 * the form holds — `Form` fills the root with `includeUndefinedValues: false`. That divergence only stops a key from
 * qualifying, so the worst it costs is that the replacement does not happen.
 *
 * A field that held nothing, as after a `null` option, and switches to an option whose defaults are an object gets
 * what `sanitizeDataForNewSchema()` made of nothing for the option, filled with the
 * defaults of the field with that option as its only one, so a `default` the field itself declares is restored with
 * the option's own, a `default` an ancestor declares for the field fills the keys they leave
 * ([#5368](https://github.com/rjsf-team/react-jsonschema-form/issues/5368)), as they do on mount.
 *
 * Values are matched whole, per top-level key of the option: editing one leaf of a nested object leaves the whole
 * subtree in place, so its other leaves keep the old option's defaults.
 *
 * @param schemaUtils - The `SchemaUtilsType` implementation to compute the defaults and sanitize the data with
 * @param formData - The form data associated with `oldOption`
 * @param [newOption] - The option being switched to, or undefined when the selection is being cleared
 * @param [oldOption] - The option being switched away from, if one was selected
 * @param [parentSchema] - The schema holding the `oneOf`/`anyOf`, whose `required` is merged into each option
 *        before its defaults are computed, and which each option inherits from as it is rendered before the data is
 *        sanitized against it
 * @param [uiSchemas] - Each option's own uiSchema, so its `ui:initialValue`/`ui:emptyValue` apply to the defaults
 *        computed for it, the registry's `ui:definitions` and global UI options, which an option's uiSchema never
 *        carries itself, and the key the field's selector writes the option picked to, which the switch doesn't hold
 * @returns - The form data for `newOption`, undefined when it holds nothing, as when the selection is cleared, and the
 *   object `formData` held, see `OptionSwitchData`
 */
export default function formDataForNewOption<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  schemaUtils: SchemaUtilsType<T, S, F>,
  formData: T | undefined,
  newOption?: S,
  oldOption?: S,
  parentSchema?: S,
  uiSchemas: OptionUiSchemas<T, S, F> = {},
): OptionSwitchData<T> {
  const { uiSchemaDefinitions, globalUiOptions, selectorField } = uiSchemas;
  // The defaults leave out an optional object the Optional Data Controls show without its fields, as the form's own do
  const newOptionUiSchema = withGlobalUiOptions<T, S, F>(uiSchemas.newOptionUiSchema, globalUiOptions);
  const oldOptionUiSchema = withGlobalUiOptions<T, S, F>(uiSchemas.oldOptionUiSchema, globalUiOptions);
  const renderedNewOption = renderedOption<S>(parentSchema, newOption);
  const renderedOldOption = renderedOption<S>(parentSchema, oldOption);
  let newFormData = carriedData<T, S>(
    formData,
    schemaUtils.sanitizeDataForNewSchema(renderedNewOption, renderedOldOption, formData),
    { renderedOldOption, renderedNewOption },
    parentSchema,
  );
  // `''` is what a cleared `additionalProperties` entry holds for nothing and `null` what a cleared array item does, see
  // `storedValue()`, and a declared field holding either is read the same, so neither is a value the new option keeps
  // for its type holding it: a field holding nothing carries nothing, and takes the new option's defaults
  const heldNothing = formData === undefined || formData === null || (formData as unknown) === '';
  if (heldNothing && (newFormData === null || (newFormData as unknown) === '')) {
    newFormData = undefined;
  }
  const isDeclared = (key: string) =>
    declaresProperty<S>(renderedNewOption?.properties ?? {}, key) ||
    declaresProperty<S>(parentSchema?.properties ?? {}, key);
  const discriminator = parentSchema && getDiscriminatorFieldFromSchema<S>(parentSchema);
  const heldBefore = heldKeys(
    formData,
    newFormData,
    isDeclared,
    (key) => key === discriminator || key === selectorField,
  );
  // A `null` option renders no field, so the switch leaves the data as the sanitize did, rather than the `null` the
  // option's defaults fill in for a field that renders one
  if (newOption?.type === 'null') {
    return { formData: newFormData, held: heldBefore };
  }
  const newOptionForDefaults = withParentRequired<S>(parentSchema, newOption);
  if (newOptionForDefaults) {
    const oldOptionForDefaults = withParentRequired<S>(parentSchema, oldOption);
    let oldDefaults: unknown;
    let oldDefaultsComputed = false;
    /** Computes the old option's defaults at most once, and only for a key that has got far enough to need them. */
    const defaultsForOldOption = () => {
      if (!oldDefaultsComputed) {
        oldDefaults = oldOptionForDefaults
          ? schemaUtils.getDefaultFormState(
              oldOptionForDefaults,
              undefined,
              'excludeObjectChildren',
              undefined,
              oldOptionUiSchema,
              uiSchemaDefinitions,
            )
          : undefined;
        oldDefaultsComputed = true;
      }
      return oldDefaults;
    };
    let newDefaults: T | undefined;
    let newDefaultsComputed = false;
    /** Computes the new option's defaults on their own at most once. Both the test of what the fill can restore and
     * the fill itself need them whenever nothing is carried over, and they are the same computation. */
    const defaultsForNewOption = () => {
      if (!newDefaultsComputed) {
        newDefaults = schemaUtils.getDefaultFormState(
          newOptionForDefaults,
          undefined,
          'excludeObjectChildren',
          undefined,
          newOptionUiSchema,
          uiSchemaDefinitions,
        ) as T;
        newDefaultsComputed = true;
      }
      return newDefaults;
    };
    /** Reports whether the whole value still holds a default the form wrote for the old option. What the field itself
     * declares can add to the option's own: `getDefaultFormState()` seeds the field from the option as it is rendered,
     * with the field's own `default` beneath the option's and a `minItems` filled with the items' `default`, while a
     * switch here writes the bare option's default, which `Form` then fills out with each item's own defaults. Neither
     * is reached from the other, since filling out an array that is already there leaves its length alone, so the
     * value is matched against each. Both are computed from the field with the old option as its only one, so they
     * take the path the seed took rather than a copy of it. */
    const holdsOldOptionDefault = () => {
      const bareDefaults = defaultsForOldOption();
      if (deepEquals(bareDefaults, formData)) {
        return true;
      }
      const field = fieldWithOnlyOption<T, S, F>(parentSchema, oldOption, uiSchemas.oldOptionUiSchema, globalUiOptions);
      if (!field) {
        return false;
      }
      const defaultsAsSeeded = (value: unknown) =>
        schemaUtils.getDefaultFormState(
          field.schema,
          asFieldValue<T>(value),
          'excludeObjectChildren',
          undefined,
          field.uiSchema,
          uiSchemaDefinitions,
        );
      return (
        deepEquals(defaultsAsSeeded(undefined), formData) ||
        (bareDefaults !== undefined && deepEquals(defaultsAsSeeded(bareDefaults), formData))
      );
    };
    /** Reports whether a scalar is the old option's own: what it fills by itself, or its `const` or only
     * `enum` value, which the defaults can leave unfilled. It leaves with the option even where the new one fills
     * nothing, since it would have the data match the option switched away from */
    const holdsOldOptionScalar = (option: S) =>
      deepEquals(defaultsForOldOption(), formData) ||
      (isConstant<S>(option) && deepEquals(toConstant<S>(option), formData));
    /** Reports whether `option`, the new one, lists the scalar carried over, so that it is that option's as well: it
     * holds it, so any list it declares does */
    const listsScalar = (option: S) => CONST_KEY in option || isConstantSelect<S>(option);
    /** Computes what the field holds when it held nothing, for an option whose defaults are an object: `sanitized`,
     * what `sanitizeDataForNewSchema()` made of nothing for the option, filled with the defaults of the field holding
     * the options with the new option as its only one, so the field's own `default`, which a `null` option switched
     * away from had replaced, lies beneath the option's, as it does on mount
     * ([#5368](https://github.com/rjsf-team/react-jsonschema-form/issues/5368)). Undefined for any other option */
    const fieldDefaultsForNewOption = (sanitized: T | undefined) => {
      const field = fieldWithOnlyOption<T, S, F>(parentSchema, newOption, uiSchemas.newOptionUiSchema, globalUiOptions);
      if (!field || !isPlainObject(defaultsForNewOption())) {
        return undefined;
      }
      const held = isPlainObject(sanitized) ? sanitized : {};
      const fieldDefaults = schemaUtils.getDefaultFormState(
        field.schema,
        asFieldValue<T>(held),
        false,
        undefined,
        field.uiSchema,
        uiSchemaDefinitions,
      );
      return isPlainObject(fieldDefaults) ? fieldDefaults : undefined;
    };
    if (isPlainObject(newFormData)) {
      const sanitizedData = newFormData;
      const oldData: Record<string, unknown> = isPlainObject(formData) ? formData : {};
      // Each test below costs more than the one before it, so they run in that order: only a key that carried a
      // value over can be holding something stale, and that much is free to check
      const carriedKeys = Object.keys(sanitizedData).filter((key) => oldData[key] !== undefined);
      if (carriedKeys.length > 0) {
        const optionDefaults = defaultsForNewOption();
        const newDefaultsData: Record<string, unknown> = isPlainObject(optionDefaults) ? optionDefaults : {};
        // `retrieveSchema()` sends a key holding a nested `oneOf` through the validator, so it is only worth asking
        // what the option declares once the fill is known to have something to write
        const refillableKeys = carriedKeys.filter(
          (key) => newDefaultsData[key] !== undefined && optionDeclaresValueFor(schemaUtils, newOptionForDefaults, key),
        );
        if (refillableKeys.length > 0) {
          /** Reports whether `key` still holds the value the old option would have put there. */
          const holdsOldDefault = (key: string) => {
            if (!oldOptionForDefaults || !optionDeclaresValueFor(schemaUtils, oldOptionForDefaults, key)) {
              return false;
            }
            const computed = defaultsForOldOption();
            return isPlainObject(computed) && deepEquals(computed[key], oldData[key]);
          };
          // Copy rather than delete from what `sanitizeDataForNewSchema()` returned: it can hand back `formData` itself,
          // as it does an object equal to the new `const`, and mutating it would reach the `formData` held in state
          const withoutBlockedKeys = { ...sanitizedData };
          refillableKeys.forEach((key) => {
            if (holdsOldDefault(key)) {
              delete withoutBlockedKeys[key];
            }
          });
          newFormData = withoutBlockedKeys;
        }
      }
    } else if (
      // An option that is not an object declares its value on the option itself, so the same rules apply to the
      // whole value rather than per key: an array, or a scalar the new option's type holds, which is all
      // `sanitizeDataForNewSchema()` carries across. The value has to stop matching more often than the fill has
      // nothing to write, so it is tested first. A scalar needs neither option to declare a value, since the form can
      // also have filled it from the field's own `default` or a `ui:initialValue`
      newFormData !== undefined &&
      oldOptionForDefaults &&
      (Array.isArray(newFormData)
        ? declaresOwnValue<S>(newOptionForDefaults) &&
          declaresOwnValue<S>(oldOptionForDefaults) &&
          holdsOldOptionDefault() &&
          defaultsForNewOption() !== undefined
        : // A `readOnly` option shows its own value, which the user couldn't change the one carried over to
          (newOptionForDefaults.readOnly === true ||
            holdsOldOptionScalar(oldOptionForDefaults) ||
            holdsOldOptionDefault()) &&
          (defaultsForNewOption() !== undefined ||
            (holdsOldOptionScalar(oldOptionForDefaults) && !listsScalar(newOptionForDefaults))))
    ) {
      newFormData = undefined;
    }
    const fieldDefaults = heldNothing ? fieldDefaultsForNewOption(newFormData) : undefined;
    if (fieldDefaults !== undefined) {
      return { formData: fieldDefaults };
    }
    // Call getDefaultFormState to make sure defaults are populated on change. Pass "excludeObjectChildren"
    // so that only the root objects themselves are created without adding undefined children properties. With
    // nothing carried over it is the same call the option's own defaults came from, so reuse those
    const carriedOver = newFormData;
    newFormData =
      carriedOver === undefined
        ? defaultsForNewOption()
        : (schemaUtils.getDefaultFormState(
            newOptionForDefaults,
            carriedOver,
            'excludeObjectChildren',
            undefined,
            newOptionUiSchema,
            uiSchemaDefinitions,
          ) as T);
    // The defaults add a key back for each property the option declares, which would read as the clear carried over,
    // and `useDefaultIfFormDataUndefined` fills each `undefined` carried over. `Form` keeps a clear it recorded only
    // while the data it is handed holds it, so the switch hands back every `undefined` it carried, for `Form` to keep
    // the clears among them and fill the rest
    if (isPlainObject(newFormData)) {
      newFormData = keepRecordedClears(
        removeDiscardedKeys(schemaUtils, newFormData, renderedOldOption, renderedNewOption, parentSchema),
        carriedOver,
        clearsIn(carriedOver, []),
      );
    }
  }
  // The switch clears the `discriminator` property where it dropped the value `formData` held there and the option
  // switched to or the field declares it, for `Form` to keep cleared rather than fill with a `default` that names
  // another option, see `useSendOptionSwitch()`
  if (
    discriminator &&
    isPlainObject(formData) &&
    formData[discriminator] !== undefined &&
    isPlainObject(newFormData) &&
    !Object.hasOwn(newFormData, discriminator) &&
    isDeclared(discriminator)
  ) {
    newFormData = asFieldValue<T>({ ...newFormData, [discriminator]: undefined });
  }
  return { formData: newFormData, held: heldBefore };
}
