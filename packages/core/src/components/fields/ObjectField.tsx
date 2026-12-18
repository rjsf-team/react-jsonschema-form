import type { FocusEvent } from 'react';
import { memo, use, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  getSharedOptionProperties,
  ADDITIONAL_PROPERTY_FLAG,
  enumOptionsIsDisabled,
  getByPath,
  hasByPath,
  hasSchemaMarker,
  setByPath,
  setOwn,
  ADDITIONAL_PROPERTIES_KEY,
  ALL_OF_KEY,
  ELSE_KEY,
  ERRORS_KEY,
  REF_KEY,
  THEN_KEY,
  deepEquals,
  getAdditionalPropertySchema,
  getAdditionalPropertyType,
  getFreePropertyNames,
  getMatchingPatternProperties,
  getFieldTypeForWidget,
  getRenderedOptionSchema,
  getRenderedOptionUiSchema,
  getTemplates,
  getPropertySchema,
  getUiOptions,
  getXxxOfKey,
  getXxxOfOptions,
  isConstantSelect,
  isFormDataAvailable,
  isSchemaObject,
  optionsList,
  orderProperties,
  shouldRenderOptionalField,
  fieldPathToList,
  toFieldPath,
  fieldPathToId,
  renderedOptionsUiSchema,
  selectOptionUiSchema,
  resolveUiSchema,
  isObject,
  logOnce,
  TranslatableString,
  templateMarksRequired,
  withoutFieldOptions,
} from '@rjsf/utils';
import type {
  EnumOptionsType,
  ErrorSchema,
  FieldPath,
  FieldProps,
  FormContextType,
  GenericObjectType,
  Registry,
  RJSFSchema,
  StrictRJSFSchema,
  UiSchema,
} from '@rjsf/utils';

import useReadFieldData from '../../hooks/useReadFieldData.ts';
import useSendMove from '../../hooks/useSendMove.ts';
import useWarnIfFormDataNotPassedThrough from '../../hooks/useWarnIfFormDataNotPassedThrough.ts';
import { additionalPropertyRemoval, EMPTY_UI_SCHEMA } from '../constants.ts';
import FormDataContext from '../FormDataContext.ts';
import AdditionalEntryContext from './AdditionalEntryContext.ts';
import { readBooleanOptions } from './BooleanField.tsx';
import {
  declaresProperty,
  getContainerErrorProps,
  getContainerHeading,
  HELD_CONTAINER,
  namesSelectOrRadio,
  ownValueRejectedAt,
  resolveStringFieldWidget,
  showsOwnHeadingWithoutPlan,
  storedValue,
  withGlobalUiOptions,
  withoutBranchConstants,
  withoutOptionalControls,
} from './fieldWidgetUtils.ts';
import OptionalControlsBesideContext from './OptionalControlsBesideContext.ts';
import OwnValueKeptContext from './OwnValueKeptContext.ts';
import { createIsSchemaFieldHidden, createSchemaFieldRenderedAs } from './SchemaField.tsx';
import { useShownOptionBeside } from './ShownOptionContext.ts';
import TemplateWarnEntryContext, { templateWarnEntry } from './TemplateWarnEntryContext.ts';
import { describeRenderedOption, readListedOptions } from './useListedOptions.ts';
import type { OptionReader } from './useListedOptions.ts';
import { RenderedOptionContext } from './WrittenSchemaContext.ts';

/** Creates what keeps an object's `createIsSchemaFieldHidden()` and `createSchemaFieldRenderedAs()` functions, one of
 * each per property name, as each property's `SchemaField` keeps its own plan, so a property whose own schema, uiSchema
 * and data are unchanged is not resolved again. A property no longer laid out loses them
 *
 * @returns - The function handing back the functions of each of the properties it is given, in order
 */
function createPropertyLayouts<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>() {
  interface Layout {
    isHidden: ReturnType<typeof createIsSchemaFieldHidden<T, S, F>>;
    renderedAs: ReturnType<typeof createSchemaFieldRenderedAs<T, S, F>>;
  }
  let layouts = new Map<string, Layout>();
  return (properties: readonly string[]) => {
    const kept = layouts;
    layouts = new Map();
    return properties.map((property) => {
      let layout = kept.get(property);
      if (!layout) {
        let renderedAs: Layout['renderedAs'] | undefined;
        layout = {
          isHidden: createIsSchemaFieldHidden<T, S, F>(),
          // Created on its first call, since only a template laying properties out by it, as antd's, makes one
          renderedAs: (...args) => {
            renderedAs ??= createSchemaFieldRenderedAs<T, S, F>();
            return renderedAs(...args);
          },
        };
      }
      layouts.set(property, layout);
      return layout;
    });
  };
}

/** Returns a flag indicating whether the `name` field is required in the object schema
 *
 * @param schema - The schema to check
 * @param name - The name of the field to check for required-ness
 * @returns - True if the field `name` is required, false otherwise
 */
function isRequired<S extends StrictRJSFSchema = RJSFSchema>(schema: S, name: string) {
  return Array.isArray(schema.required) && schema.required.includes(name);
}

/** Returns a default value to be used for a new additional schema property of the given `type`
 *
 * @param translateString - The string translation function from the registry
 * @param type - The type of the new additional schema property
 */
function getDefaultValue<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(translateString: Registry<T, S, F>['translateString'], type?: string) {
  switch (type) {
    case 'array':
      return [];
    case 'boolean':
      return false;
    case 'null':
      return null;
    case 'integer':
    case 'number':
      return 0;
    case 'object':
      return {};
    case 'string':
    default:
      // We don't have a datatype for some reason (perhaps additionalProperties was true)
      return translateString(TranslatableString.NewStringDefault);
  }
}

/** Returns the `$ref`s resolving `schema` enters: its own, and those of the `allOf` members and the `then`/`else`
 * branches merged into it, at any depth. Its options, properties and items are subschemas of their own, which resolving
 * it leaves unresolved.
 *
 * @param schema - The schema as written
 * @returns - The `$ref`s, in the order they are written
 */
function enteredRefs<S extends StrictRJSFSchema = RJSFSchema>(schema: unknown): string[] {
  if (!isSchemaObject<S>(schema)) {
    return [];
  }
  const ownRef = schema[REF_KEY];
  const allOf: unknown[] = Array.isArray(schema[ALL_OF_KEY]) ? schema[ALL_OF_KEY] : [];
  return [
    ...(typeof ownRef === 'string' ? [ownRef] : []),
    ...[...allOf, schema[THEN_KEY], schema[ELSE_KEY]].flatMap((member) => enteredRefs<S>(member)),
  ];
}

function getAdditionalPropertyOrder<S extends StrictRJSFSchema = RJSFSchema>(
  schemaProperties: NonNullable<S['properties']>,
) {
  return Object.keys(schemaProperties).filter((property) =>
    hasSchemaMarker(schemaProperties[property], ADDITIONAL_PROPERTY_FLAG),
  );
}

/** Picks the name a new additional property should prefer out of the `freeNames` the schema still allows. A name one
 * of the `patternProperties` patterns describes is one the new property takes its seed and its field from, while a name
 * they don't match is left to `additionalProperties`: an `additionalProperties: false` forbids it, an
 * `unevaluatedProperties: false` forbids it where no `additionalProperties` evaluates it, and an
 * `additionalProperties` that is `true`, or absent and so read as `true`, describes it no better than the data it comes
 * to hold — and, where it is absent and the form's `additionalPropertiesWhenAbsent` is not `'allow'`, `omitExtraData`
 * prunes it, since patterns describe no key they don't match. So a
 * described name is worth more to the user than the first one the `enum` happens to list, unless an
 * `additionalProperties` schema describes the unmatched name as fully as a pattern would, leaving a matching pattern
 * nothing to add.
 *
 * A name matched only by patterns that forbid it is no better than an unmatched one, so a matching pattern is only
 * preferred where `getAdditionalPropertySchema()` says the name is not forbidden. A name the schema forbids outright is
 * worth less than one it merely leaves undescribed, which at least renders a field for the value it holds, so an
 * allowed name is preferred over a forbidden one even when no pattern describes it — and so even where an
 * `additionalProperties` schema makes the patterns nothing to prefer, a name they forbid is still passed over for one
 * that schema describes.
 *
 * What makes a name described is read from the patterns rather than from `getAdditionalPropertySchema()` alone, which
 * answers for an `unevaluatedProperties` schema too: that keyword describes the value a pattern-unmatched name may hold
 * without describing the name itself, where a pattern describes both, so a pattern-matched name is the one the schema
 * has the most to say about.
 *
 * It stays a preference rather than a restriction: `propertyNames` enumerates the other names all the same, and a
 * property the user can still rename beats no new property at all.
 *
 * @param schema - The object schema the property is being added to
 * @param freeNames - The allowed names no property and no form data key has taken
 * @returns - The free name to add under, or undefined when none is preferable to the first
 */
function findPreferredPropertyName<S extends StrictRJSFSchema = RJSFSchema>(schema: S, freeNames: string[]) {
  if (!schema.patternProperties) {
    return undefined;
  }
  const preferMatched = !isObject(schema.additionalProperties);
  let firstAllowed: string | undefined;
  // One pass, asking each name no more than the two questions its answer needs, since every question compiles the
  // patterns again and a `propertyNames.enum` can name as many of them as it likes
  for (const freeName of freeNames) {
    if (getAdditionalPropertySchema<S>(schema, freeName) !== false) {
      if (!preferMatched || Object.keys(getMatchingPatternProperties<S>(schema, freeName)).length > 0) {
        return freeName;
      }
      firstAllowed ??= freeName;
    }
  }
  return firstAllowed;
}

/** A shallow copy of an object field's data to add a property to, a new object when the field holds none. A `type`
 * list naming `object` alongside another type can hold a value of that type, which has no properties to keep, and a
 * string spread into an object would turn each of its characters into one. The overload is the one trust point that the
 * copy, which keeps every property of `formData`, is still the field's `T`.
 */
function copyObjectData<T>(formData: T | undefined): T;
function copyObjectData(formData: unknown) {
  return isObject(formData) ? { ...formData } : {};
}

/** The React key of a property: the one it took with it through its renames, else its name, or a variant of its name
 * where a renamed property among `properties` holds that name as its key. One not among them holds nothing, since a
 * parent field that stores a rename later still renders the property under its old name, which must keep its key.
 *
 * shortcut: a property whose own name ends in the NUL the variant appends can still collide, a counter per property if
 * anyone has such names
 */
function stableKeyOf(renamedKeys: ReadonlyMap<string, string>, property: string, properties: object) {
  // Checked first since most objects have no renamed property and this runs for every property on every keystroke
  if (renamedKeys.size === 0) {
    return property;
  }
  const renamedKey = renamedKeys.get(property);
  if (renamedKey !== undefined) {
    return renamedKey;
  }
  const heldKeys = [...renamedKeys].filter(([name]) => Object.hasOwn(properties, name)).map(([, held]) => held);
  let key = property;
  while (heldKeys.includes(key)) {
    key += '\0';
  }
  return key;
}

/** Props for the `ObjectFieldProperty` component */
interface ObjectFieldPropertyProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
> extends Pick<
  FieldProps<T, S, F>,
  | 'schema'
  | 'registry'
  | 'uiSchema'
  | 'errorSchema'
  | 'formData'
  | 'onChange'
  | 'onBlur'
  | 'onFocus'
  | 'disabled'
  | 'readonly'
  | 'required'
  | 'hideError'
> {
  /** The property's own path, built once by `ObjectField` so that its `hidden` check resolves the field rendered here */
  fieldPath: FieldPath;
  /** The name of the property within the parent object */
  propertyName: string;
  /** Flag indicating whether this property was added by the additionalProperties UI */
  addedByAdditionalProperties: boolean;
  /** Callback that handles the rename of an additionalProperties-based property key, given the control focus is on its
   * way to when the rename comes from a blur
   */
  handleKeyRename: (oldKey: string, newKey: string, focusHeadedTo?: Element | null) => void;
  /** Callback that handles the removal of an additionalProperties-based property with key */
  handleRemoveProperty: (keyName: string) => void;
  /** The key names this property may be renamed to, when the parent schema's `propertyNames` constrains them */
  propertyNamesEnum?: string[];
  /** Whether the parent schema forbids this additional property's key, which its row then says */
  keyNotAllowed?: boolean;
  /** Whether the property's own value is what leaves its schema allowing no value, see `ownValueRejectedAt()` */
  ownValueRejected?: boolean;
}

/** The `ObjectFieldProperty` component is used to render the `SchemaField` for a child property of an object
 */
function ObjectFieldPropertyFn<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: ObjectFieldPropertyProps<T, S, F>) {
  const {
    fieldPath,
    schema,
    registry,
    uiSchema,
    errorSchema,
    formData,
    onChange,
    onBlur,
    onFocus,
    disabled,
    readonly,
    required,
    hideError,
    propertyName,
    handleKeyRename,
    handleRemoveProperty,
    addedByAdditionalProperties,
    ownValueRejected,
    propertyNamesEnum,
    keyNotAllowed,
  } = props;
  const { globalFormOptions, fields, translateString } = registry;
  // Memoized so the row's error schema keeps its identity across renders and `SchemaField` below isn't re-rendered
  const shownErrorSchema = useMemo<ErrorSchema<T> | undefined>(
    () =>
      keyNotAllowed
        ? {
            ...errorSchema,
            [ERRORS_KEY]: [
              ...(errorSchema?.[ERRORS_KEY] ?? []),
              translateString(TranslatableString.AdditionalPropertyKeyNotAllowed, [propertyName]),
            ],
          }
        : errorSchema,
    [keyNotAllowed, errorSchema, translateString, propertyName],
  );
  const { SchemaField } = fields;
  const innerFieldId = fieldPathToId(fieldPath, globalFormOptions);
  const entryUiSchema = useMemo(
    () => (addedByAdditionalProperties ? withoutOptionalControls<T, S, F>(uiSchema) : uiSchema),
    [addedByAdditionalProperties, uiSchema],
  );

  /** The `onChange` handler installed on this property's `SchemaField`. A change at this property's own path is
   * stored as `storedValue()` says, so a cleared `additionalProperties` entry keeps its key and its key input. Every
   * other change, including any change to a descendant of this property, is forwarded to `onChange()` untouched.
   */
  const onPropertyChange = useCallback(
    (value: T | undefined, path: FieldPath, newErrorSchema?: ErrorSchema<T>, id?: string) => {
      // A descendant's path is this property's path plus at least one segment, so comparing to this property's own
      // path (rather than merely its length) tells apart "this property changed" from "a descendant changed"; a
      // cleared descendant must stay `undefined` so it is omitted from the formData exactly like a cleared property
      // declared in `properties` (#5222).
      const sent = path === fieldPath ? storedValue(value, path, addedByAdditionalProperties) : value;
      onChange(sent, path, newErrorSchema, id);
    },
    [onChange, addedByAdditionalProperties, fieldPath],
  );

  /** The key change event handler; Called when the key associated with a field is changed for an additionalProperty.
   * simply returns a function that call the `handleKeyChange()` event with the value
   */
  const onKeyRename = useCallback(
    (value: string) => {
      handleKeyRename(propertyName, value);
    },
    [propertyName, handleKeyRename],
  );

  /** Returns a callback the handle the blur event, getting the value from the target and passing that along to the
   * `handleKeyChange` function
   */
  const onKeyRenameBlur = useCallback(
    (event: FocusEvent<HTMLInputElement>) => {
      const {
        target: { value },
        relatedTarget,
      } = event;
      handleKeyRename(propertyName, value, relatedTarget);
    },
    [propertyName, handleKeyRename],
  );

  /** The property drop/removal event handler; Called when a field is removed in an additionalProperty context
   */
  const onRemoveProperty = useCallback(() => {
    handleRemoveProperty(propertyName);
  }, [propertyName, handleRemoveProperty]);

  return (
    <AdditionalEntryContext value={addedByAdditionalProperties ? fieldPath : undefined}>
      <OwnValueKeptContext value={ownValueRejected ? fieldPath : undefined}>
        <SchemaField
          name={propertyName}
          required={required}
          schema={schema}
          uiSchema={entryUiSchema}
          errorSchema={shownErrorSchema}
          fieldPath={fieldPath}
          id={innerFieldId}
          formData={formData}
          onKeyRename={onKeyRename}
          onKeyRenameBlur={onKeyRenameBlur}
          onRemoveProperty={onRemoveProperty}
          propertyNamesEnum={propertyNamesEnum}
          keyNotAllowed={keyNotAllowed}
          onChange={onPropertyChange}
          onBlur={onBlur}
          onFocus={onFocus}
          registry={registry}
          disabled={disabled}
          readonly={readonly}
          hideError={hideError}
        />
      </OwnValueKeptContext>
    </AdditionalEntryContext>
  );
}

const ObjectFieldProperty = memo(ObjectFieldPropertyFn) as typeof ObjectFieldPropertyFn;

/** The `ObjectField` component is used to render a field in the schema that is of type `object`. It tracks which
 * additional property keys were modified and what they were modified to
 *
 * @param props - The `FieldProps` for this template
 */
export default function ObjectField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FieldProps<T, S, F>) {
  const {
    schema,
    uiSchema: rawUiSchema,
    formData,
    errorSchema,
    fieldPath,
    id,
    name,
    required = false,
    disabled,
    readonly,
    hideError,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its template, for one that doesn't read `presentation`
    rawErrors,
    onBlur,
    onFocus,
    onChange,
    registry,
    title,
    presentation,
  } = props;
  const uiSchema: UiSchema<T, S, F> = rawUiSchema ?? EMPTY_UI_SCHEMA;
  const { fields, schemaUtils, translateString, globalUiOptions, rootSchema, uiSchemaDefinitions } = registry;
  // The option this object renders is a copy merged for its data, so a property's own value is read against the option
  // merged afresh without it
  const shownOptionHere = use(RenderedOptionContext);
  const optionFor =
    shownOptionHere?.fieldPath === fieldPath
      ? // The context is shared by fields of every schema type, so it holds the option as an `object`
        (value: T | undefined) => shownOptionHere.forValue(value) as S
      : undefined;
  const { OptionalDataControlsField } = fields;
  // The data a handler reads outside a `Form`, where there is no current data to read instead: what the last commit
  // rendered, or what a handler has sent since, so that what it does after sending reads the data it sent. Installed
  // from a layout Effect of every commit, which React runs children first, so a handler a property calls from its own
  // layout Effect in the same commit reads the data of the commit before, and data a parent never stored does not
  // outlive the render that shows it did not
  const sentFormData = useRef(formData);
  useLayoutEffect(() => {
    sentFormData.current = formData;
  });
  const readRenderedData = useCallback(() => sentFormData.current, []);
  const readData = useReadFieldData(fieldPath, readRenderedData);
  const sendMove = useSendMove(fieldPath);
  useWarnIfFormDataNotPassedThrough('ObjectField', id, fieldPath, formData);

  // Read by the callbacks a property template holds onto rather than closed over by them: the resolved schema changes
  // identity whenever a key is added, renamed or removed, and a callback that changed with it would re-render every
  // property beside the one that did. Written once the render it belongs to has committed, so that a render React
  // starts and throws away cannot leave the callbacks answering from a schema resolved for form data the user never saw
  // -- they run from an event handler, which is after the commit either way
  const shownOption = useShownOptionBeside(fieldPath);
  // A property the shown option declares too renders here, met with the option's declaration of it (see
  // `retrieveSchema()`), so the option's entry for it applies over the object's, as a `then`'s annotations do, and the
  // option's `required` marks it. It retrieves a shared property with its data only where the option's declaration
  // nests properties, so the memo reads that data alone, kept the same object while each value is, as typing elsewhere
  // in the object would otherwise run it again
  const shownSchema = shownOption?.option;
  const pickedData: Record<string, unknown> = Object.fromEntries(
    Object.entries(
      isSchemaObject<S>(shownSchema) && isObject(shownSchema.properties) ? shownSchema.properties : {},
    ).flatMap(([key, declaration]) =>
      isSchemaObject<S>(declaration) && isObject(declaration.properties) && isObject(formData)
        ? [[key, formData[key]]]
        : [],
    ),
  );
  const [nestedData, setNestedData] = useState(pickedData);
  const keepsNestedData =
    Object.keys(pickedData).length === Object.keys(nestedData).length &&
    Object.entries(pickedData).every(([key, value]) => Object.hasOwn(nestedData, key) && nestedData[key] === value);
  if (!keepsNestedData) {
    setNestedData(pickedData);
  }
  const sharedData = keepsNestedData ? nestedData : pickedData;
  const sharedWithOption = useMemo(
    () =>
      shownOption &&
      getSharedOptionProperties<T, S, F>(
        schema,
        uiSchema,
        shownOption.option,
        shownOption.index,
        { rootSchema, uiSchemaDefinitions, schemaUtils },
        sharedData,
      ),
    [shownOption, schema, uiSchema, rootSchema, uiSchemaDefinitions, schemaUtils, sharedData],
  );
  const schemaRef = useRef(schema);
  const shownOptionRef = useRef(shownOption);
  const sharedWithOptionRef = useRef(sharedWithOption);
  useLayoutEffect(() => {
    schemaRef.current = schema;
    shownOptionRef.current = shownOption;
    sharedWithOptionRef.current = sharedWithOption;
  }, [schema, shownOption, sharedWithOption]);
  const uiOptions = useMemo(() => getUiOptions<T, S, F>(uiSchema, globalUiOptions), [uiSchema, globalUiOptions]);
  const schemaProperties = useMemo(() => schema.properties ?? {}, [schema.properties]);
  const [renamedKeys, setRenamedKeys] = useState<ReadonlyMap<string, string>>(() => new Map());
  const formAccess = use(FormDataContext);
  // A rename can remount the field, as one onto a declared property or under a template that keys its rows by name does,
  // or hand it to the option that declares the name, so focus on its way to a control the rename's commit removed would
  // otherwise end up on the page. Kept here since the property's own instance may not survive that commit
  const renameFocus = useRef<{ headedTo: Element; fieldPath: FieldPath } | undefined>(undefined);
  useLayoutEffect(() => {
    if (renameFocus.current?.headedTo.isConnected === false) {
      formAccess?.focusField(renameFocus.current.fieldPath, true);
    }
    renameFocus.current = undefined;
  });
  /** The seed the add button wrote for each property it added here and nothing has written to since, which are the only
   * ones a rename re-seeds. Held in a ref rather than state: it is read and written by the add and rename handlers,
   * neither of which renders anything of it, and a property added and renamed in the same tick has to see the add. The
   * seed itself is kept beside the name because what makes a record the property's history is that the form data still
   * holds that seed under that name, which is the one question the effect below puts to every record.
   */
  const seededProperties = useRef(new Map<string, unknown>());
  /** Drops the records of `keys` the form's data no longer holds the seed under, once a write has reached it. A record
   * whose name the data no longer holds that seed under is no longer the property's history, whatever became of it --
   * a value the user entered, one a parent wrote, or a name the property left. It is read off the data the write left,
   * not the write itself, so a write the form refused, or one a parent wrote the seed back over, keeps the record
   */
  const forgetChangedSeeds = useCallback(
    (...keys: string[]) => {
      if (seededProperties.current.size === 0) {
        return;
      }
      const data = readData();
      const properties: GenericObjectType = isObject(data) ? data : {};
      for (const key of keys) {
        if (seededProperties.current.has(key) && !deepEquals(properties[key], seededProperties.current.get(key))) {
          seededProperties.current.delete(key);
        }
      }
    },
    [readData],
  );
  // The depth of this object's properties in a `FieldPath`, to tell which property a write below this field is at
  const ownDepth = useMemo(() => fieldPathToList(fieldPath).length, [fieldPath]);
  /** The `onChange` the properties report through: a child's write reaches the form through it, and the record of the
   * property it wrote to is checked against the data it left
   */
  const onPropertyChange = useCallback(
    (value: T | undefined, path: FieldPath, newErrorSchema?: ErrorSchema<T>, changedId?: string) => {
      onChange(value, path, newErrorSchema, changedId);
      // Checked before the path is parsed, since most objects hold no seeded property and this runs on every keystroke
      if (seededProperties.current.size === 0) {
        return;
      }
      const key = fieldPathToList(path)[ownDepth];
      if (key !== undefined) {
        forgetChangedSeeds(String(key));
      }
    },
    [onChange, ownDepth, forgetChangedSeeds],
  );
  const schemaAdditionalProperties = useMemo(() => getAdditionalPropertyOrder<S>(schemaProperties), [schemaProperties]);
  const [additionalPropertyOrder, setAdditionalPropertyOrder] = useState(schemaAdditionalProperties);
  const definedPropertyOrder = useMemo(() => {
    const additionalPropertySet = new Set(schemaAdditionalProperties);
    return Object.keys(schemaProperties).filter((property) => !additionalPropertySet.has(property));
  }, [schemaProperties, schemaAdditionalProperties]);
  // Depended on directly rather than through `schema`, which is a fresh object for every `formData` change, so the
  // resolution below runs once per schema rather than once per keystroke anywhere in the object
  const { propertyNames } = schema;
  // Resolved so that a `propertyNames` written as a `$ref` or an `allOf` still yields its `enum`. Everything that
  // reads the allowed names does so off this one schema — the dropdowns below, `onAddProperty`, and the
  // `canExpand()` the `ObjectFieldTemplate` calls on the `schema` it is handed — so none of them can disagree with
  // the others about which names the schema allows
  const resolvedPropertyNames = useMemo(() => {
    if (!isObject(propertyNames)) {
      return undefined;
    }
    try {
      return schemaUtils.retrieveSchema(propertyNames as S);
    } catch {
      // A `$ref` that names no definition, or one that resolves circularly, is for the validator to report: nothing
      // else in the form reads `propertyNames`, so a throw here would take down an object that otherwise renders.
      // The unresolved schema stands in, enumerating nothing, which is what an unconstrained object already does
      return propertyNames as S;
    }
  }, [propertyNames, schemaUtils]);
  // An `enum` only the data's branch lists leaves this an object, where a schema naming no `type` would read as a string,
  // and a form whose `additionalPropertiesWhenAbsent` is `'allow'` would read it as taking no extra keys
  const holdsContainer = typeof formData === 'object' && formData !== null;
  const unlistedSchema = useMemo(
    () => withoutBranchConstants<T, S, F>(schema, schemaUtils, holdsContainer ? HELD_CONTAINER : undefined),
    [schema, schemaUtils, holdsContainer],
  );
  const resolvedSchema = useMemo(
    () => (resolvedPropertyNames ? { ...unlistedSchema, propertyNames: resolvedPropertyNames } : unlistedSchema),
    [resolvedPropertyNames, unlistedSchema],
  );
  /** The names each property may be renamed to, keyed by its current name. A name a sibling already holds is left out
   * because renaming onto a taken name de-duplicates it to `name-1`, which `propertyNames` then rejects. A property
   * left with no name to offer — every allowed name is taken and its own is not one of them — is absent from the map,
   * so it keeps the free-text key input rather than getting a dropdown it can pick nothing from.
   */
  const allowedPropertyNames = useMemo(() => {
    // `retrieveSchema()` stubs every key of the form data in among the properties, so the properties alone already
    // name everything taken and the form data would add nothing but a dependency that changes on every keystroke
    if (getFreePropertyNames<T, S>(resolvedSchema) === undefined) {
      return undefined;
    }
    // Only an additional property is offered the dropdown, so a declared one has no use for a list of its own
    return new Map(
      getAdditionalPropertyOrder<S>(resolvedSchema.properties ?? {})
        .map((property): [string, string[]] => [
          property,
          getFreePropertyNames<T, S>(resolvedSchema, undefined, property) ?? [],
        ])
        .filter(([, allowedNames]) => allowedNames.length > 0),
    );
  }, [resolvedSchema]);

  const templateTitle = uiOptions.title ?? schema.title ?? title ?? name;
  const description = uiOptions.description ?? schema.description;
  const renderOptionalField = shouldRenderOptionalField<T, S, F>(
    registry,
    unlistedSchema,
    required,
    uiSchema,
    fieldPath,
  );
  const controlsDrawnBeside = use(OptionalControlsBesideContext) === fieldPath;
  const warnEntryAbove = use(TemplateWarnEntryContext);
  const hasFormData = isFormDataAvailable<T>(formData);
  // Kept in a closure rather than a ref, since `react/refs` rejects reading or writing a ref during render
  const propertyLayouts = useMemo(() => createPropertyLayouts<T, S, F>(), []);
  let orderedProperties: string[] = [];

  /** Computes the next available key name from the `preferredKey`, indexing through the already existing keys until one
   * that is already not assigned is found.
   *
   * @param preferredKey - The preferred name of a new key
   * @param [formData] - The form data in which to check if the desired key already exists
   * @returns - The name of the next available key from `preferredKey`
   */
  const getAvailableKey = useCallback(
    (preferredKey: string, existingFormData?: T) => {
      const { duplicateKeySuffixSeparator = '-' } = uiOptions;

      let index = 0;
      let newKey = preferredKey;
      while (hasByPath(existingFormData, newKey)) {
        index += 1;
        newKey = `${preferredKey}${duplicateKeySuffixSeparator}${index}`;
      }
      return newKey;
    },
    [uiOptions],
  );

  /** Returns the properties that declare `key`, with the `uiSchema` their fields are rendered with: the object's own,
   * or else those of the `anyOf`/`oneOf` option `SchemaField` shows beside them, which renders the key in its own
   * field, with the option's entry of the `uiSchema`'s option list as `MultiSchemaField` hands it over, and leaves the
   * key unstubbed here; undefined where neither does
   */
  const declarationOf = useCallback(
    (
      key: string,
    ): { properties: NonNullable<S['properties']>; uiSchema: UiSchema<T, S, F> | undefined } | undefined => {
      const currentSchema = schemaRef.current;
      const properties = currentSchema.properties ?? {};
      if (declaresProperty<S>(properties, key)) {
        return { properties, uiSchema };
      }
      const shown = shownOptionRef.current;
      if (shown === undefined || !isSchemaObject<S>(shown.option)) {
        return undefined;
      }
      const optionProperties = shown.option.properties;
      if (!optionProperties || !declaresProperty<S>(optionProperties, key)) {
        return undefined;
      }
      const xxxOfKey = getXxxOfKey<S>(currentSchema);
      return {
        properties: optionProperties,
        uiSchema: xxxOfKey
          ? selectOptionUiSchema<T, S, F>(
              renderedOptionsUiSchema<T, S, F>(uiSchema, currentSchema, rootSchema),
              uiSchema,
              shown.index,
            )
          : uiSchema,
      };
    },
    [uiSchema, rootSchema],
  );

  /** Returns the schema the object says describes `key`: the one it, or the option it shows, declares under that name,
   * where one does, and otherwise what `getAdditionalPropertySchema()` says of a name its `properties` don't name. The
   * key input is free text, so a property can be renamed onto a declared name, and the field that name then renders is
   * the declared property's -- reading the keywords for the undeclared names instead would seed a value that field
   * cannot show.
   *
   * `declarationOf()` is what tells the two apart, as it does for the `uiSchema` entry below, so they cannot disagree
   * about whose name it is.
   */
  const schemaForKey = useCallback(
    (key: string): S | boolean => {
      const declared = declarationOf(key)?.properties[key];
      if (typeof declared === 'boolean' || isSchemaObject<S>(declared)) {
        return declared;
      }
      return getAdditionalPropertySchema<S>(schemaRef.current, key);
    },
    [declarationOf],
  );

  /** Returns the `uiSchema` entry the field for `key` is rendered with: the one under that name in the `uiSchema` of
   * the object or of the option it shows, whichever declares it, and the `additionalProperties` entry otherwise, read
   * the same way the property's `SchemaField` is handed its own below. A rename onto a declared name brings up the
   * declared property's field, which reads the entry under that name, so seeding from the `additionalProperties` entry
   * instead would hand that field a `ui:initialValue` written for a different schema.
   */
  const uiSchemaForKey = useCallback(
    (key: string) => {
      const declaration = declarationOf(key);
      return (
        sharedWithOptionRef.current?.get(key)?.uiSchema ??
        getByPath<UiSchema<T, S, F> | undefined>(
          declaration ? declaration.uiSchema : uiSchema,
          declaration ? key : ADDITIONAL_PROPERTIES_KEY,
        )
      );
    },
    [uiSchema, declarationOf],
  );

  /** Returns the value a field rendered from `keySchema` and `keyUiSchema` starts out holding. One with no `const` or
   * default of its own that offers `anyOf`/`oneOf` options, and isn't a select over them, starts as the option
   * `MultiSchemaField` opens on with no data, its first, would start: that is the field the user is handed, so a value
   * of any other option, or the zero value of a type the options disagree about, is one that field can't show or
   * that fails the option it shows, as a `'New Value'` does a `{ enum: ['a', 'b'] } | null`. The options are read
   * resolved, as `retrieveSchema()` reads them when it stubs the property, so an option written as a `$ref` is followed
   * as the definition it names. `seen` holds the `$ref`s the options already followed entered, wherever resolving them
   * entered one, so an option entering no `$ref` it hasn't entered before ends the descent: only a `$ref` can lead back,
   * since an inline option is a smaller schema at each level, and each level that goes on enters one more of the
   * finitely many `$ref`s the schema holds.
   */
  const seedFrom = useCallback(
    function seed(
      keySchema: S,
      keyUiSchema: UiSchema<T, S, F> | undefined,
      seen: ReadonlySet<string>,
      renderedOption?: OptionReader,
    ): unknown {
      // Resolved the way `retrieveSchema()` resolves it before stubbing, so a `$ref` and an `allOf` of matching
      // patterns are seeded from what they describe. A resolution against no data at all would answer an `if` inside
      // the subschema with an empty object, which satisfies any condition vacuously, so the schema is resolved again
      // against the `default` it turns out to carry: that default is the data the property is about to hold, and it is
      // the branch that default takes whose own defaults belong in the seed
      const describedKeySchema = schemaUtils.retrieveSchema(keySchema);
      const resolvedKeySchema =
        describedKeySchema.default === undefined
          ? describedKeySchema
          : schemaUtils.retrieveSchema(keySchema, describedKeySchema.default as T);
      // The widget is read as `SchemaField` reads it, with the `ui:definitions` entry the `$ref` names merged in. Read
      // off the resolved schema, which is the one `SchemaField` is handed: that carries the name of the definition it
      // came from, where an unresolved `$ref` only names one while it sits at the top of the schema, which it does not
      // for a key described by an `allOf` of matching patterns
      const resolvedKeyUiSchema = resolveUiSchema<T, S, F>(resolvedKeySchema, keyUiSchema, {
        rootSchema,
        uiSchemaDefinitions,
      });
      const { widget, enumDisabled } = getUiOptions<T, S, F>(resolvedKeyUiSchema);
      // A schema naming a `type` list is stubbed with that list, so the field rendering the new value is the one the
      // widget picks out of it: a `textarea` on a `['null', 'number', 'string']` starts as a string rather than as a
      // `0` in the textarea. One that names no list is seeded as the field it is stubbed into renders it, which reads
      // a typeless `enum` of numbers as the number its values hold where a field's own type would call it a string
      const optionsResolvedKeySchema = schemaUtils.retrieveSchema(resolvedKeySchema, undefined, true);
      const type = Array.isArray(resolvedKeySchema.type)
        ? getFieldTypeForWidget(resolvedKeySchema, widget, registry.widgets)
        : getAdditionalPropertyType<S>(optionsResolvedKeySchema);
      // A select starts on its type's zero value only when that is an option the user can pick: neither a string's
      // `'New Value'` nor a number's `0` need be, so otherwise it starts on the first one it shows enabled
      let firstOption: EnumOptionsType<S> | undefined;
      let listedOptions: EnumOptionsType<S>[] | undefined;
      const { widget: keyWidget, enumOptions } = resolveStringFieldWidget<T, S, F>(
        resolvedKeySchema,
        resolvedKeyUiSchema,
        registry,
      );
      if (isConstantSelect<S>(resolvedKeySchema)) {
        listedOptions = optionsList<T, S, F>(resolvedKeySchema, resolvedKeyUiSchema);
      } else if (
        enumOptions ||
        // A select or radios offer the values a single branch lists too. A boolean's offer both of its own beside them
        (type !== 'boolean' && namesSelectOrRadio(widget))
      ) {
        // Only the branches of an `if` list the options, which a schema resolved for no value holds none of
        try {
          listedOptions = readListedOptions<T, S, F>(
            keySchema,
            keyUiSchema,
            resolvedKeyUiSchema,
            registry,
            renderedOption,
            type === 'boolean'
              ? (each, eachUiSchema) => readBooleanOptions<T, S, F>(each, eachUiSchema, registry)
              : undefined,
          )?.flatMap(({ option, listed }) => (listed ? [option] : []));
        } catch (error) {
          // As in `StringField`, a widget that may show no options renders beside a branch that can't be resolved
          if (namesSelectOrRadio(keyWidget)) {
            throw error;
          }
        }
      }
      if (listedOptions) {
        const enabledOptions = listedOptions.filter((option) => !enumOptionsIsDisabled(option.value, enumDisabled));
        const zeroValue = getDefaultValue<T, S, F>(translateString, type);
        firstOption = enabledOptions.some((option) => deepEquals(option.value, zeroValue))
          ? undefined
          : enabledOptions[0];
      }
      // The pipeline a property the form mounted with goes through, so that a `default` nested in the subschema and a
      // `ui:initialValue`/`ui:emptyValue` under the key's own `uiSchema` entry seed the new property the way they
      // would have seeded it had the key been in the form data all along. The subschema's own `default` is handed to
      // the pipeline as the property's data, which is what merges an object `default` beside a `$ref` with the
      // defaults the referenced schema's own properties carry (#4266)
      const defaultValue = schemaUtils.getDefaultFormState(
        resolvedKeySchema,
        resolvedKeySchema.default as T,
        undefined,
        undefined,
        withGlobalUiOptions<T, S, F>(keyUiSchema, globalUiOptions),
        uiSchemaDefinitions,
      ) as RJSFSchema['default'];
      const newValue = resolvedKeySchema.const !== undefined ? resolvedKeySchema.const : defaultValue;
      if (newValue !== undefined) {
        return newValue;
      }
      const xxxOf = getXxxOfOptions<S>(optionsResolvedKeySchema);
      const [openedOption] = xxxOf?.options ?? [];
      if (xxxOf && !isConstantSelect<S>(resolvedKeySchema) && isSchemaObject<S>(openedOption)) {
        const [writtenOption] = getXxxOfOptions<S>(resolvedKeySchema)?.options ?? [];
        const refs = enteredRefs<S>(writtenOption);
        if (refs.length === 0 || refs.some((ref) => !seen.has(ref))) {
          const rendered = getRenderedOptionSchema<S>(optionsResolvedKeySchema, openedOption);
          return seed(
            rendered,
            withoutFieldOptions<T, S, F>(
              getRenderedOptionUiSchema<T, S, F>(
                optionsResolvedKeySchema,
                openedOption,
                resolvedKeyUiSchema,
                selectOptionUiSchema<T, S, F>(
                  renderedOptionsUiSchema<T, S, F>(resolvedKeyUiSchema, optionsResolvedKeySchema, rootSchema),
                  resolvedKeyUiSchema,
                  0,
                ),
              ),
              resolvedKeyUiSchema,
              xxxOf.key,
            ),
            refs.length === 0 ? seen : new Set([...seen, ...refs]),
            describeRenderedOption<T, S, F>(
              schemaUtils,
              optionsResolvedKeySchema,
              openedOption,
              rendered,
              renderedOption,
            ),
          );
        }
      }
      return firstOption ? firstOption.value : getDefaultValue<T, S, F>(translateString, type);
    },
    [rootSchema, schemaUtils, translateString, uiSchemaDefinitions, globalUiOptions, registry],
  );

  /** Returns the value a property added or renamed to `key` starts out holding, read from the very schema the object
   * says describes that name, which is the one `retrieveSchema()` stubs the field from, so the seed and the field can't
   * disagree about the key.
   */
  const seedForKey = useCallback(
    (key: string) => {
      const keySchema = schemaForKey(key);
      if (keySchema === false) {
        // A schema that forbids the name leaves `retrieveSchema()` nothing but the `{ type: 'null' }` stub to render it
        // with, so any other seed would be a value no field can show
        return null;
      }
      if (!isSchemaObject<S>(keySchema)) {
        // A `true`, which is what an `additionalProperties` the schema leaves out reads as, describes no schema to seed
        // from, so the new property starts at the value a field with no type to render offers
        return getDefaultValue<T, S, F>(translateString);
      }
      return seedFrom(keySchema, uiSchemaForKey(key), new Set());
    },
    [schemaForKey, seedFrom, translateString, uiSchemaForKey],
  );

  /** Handles the adding of a new additional property on the given `schema`. Calls the `onChange` callback once the new
   * default data for that field has been added to the formData.
   */
  const onAddProperty = useCallback(() => {
    if (!schemaUtils.allowsAdditionalProperties(resolvedSchema)) {
      return;
    }
    const currentFormData = readData();
    const newFormData = copyObjectData(currentFormData);
    // A `propertyNames.enum` makes the generic `newKey` an invalid name, so the new property goes under an allowed
    // name that is still free. `canExpand()` hides the add button once every allowed name is taken, so getting here
    // with none left means a custom template is offering it anyway, and adding no property beats adding one the
    // schema forbids
    const freeNames = getFreePropertyNames<T, S>(resolvedSchema, currentFormData);
    if (freeNames?.length === 0) {
      return;
    }
    const preferredKey = freeNames ? (findPreferredPropertyName<S>(schema, freeNames) ?? freeNames[0]) : 'newKey';
    const newKey = getAvailableKey(preferredKey, newFormData);
    const seed = seedForKey(newKey);
    setByPath(newFormData, newKey, seed);
    // Recorded as the property's history, which is what a rename reads to tell a seed nobody has touched from a value
    // of the user's that happens to equal one
    seededProperties.current.set(newKey, seed);

    sentFormData.current = newFormData;
    const outcome = sendMove({ value: newFormData }, () => onChange(newFormData, fieldPath));
    // A refused add leaves the order as it was
    if (outcome?.kind !== 'refused') {
      setAdditionalPropertyOrder((order) => [...order, newKey]);
    }
    forgetChangedSeeds(newKey);
  }, [
    readData,
    sendMove,
    onChange,
    fieldPath,
    getAvailableKey,
    schema,
    schemaUtils,
    resolvedSchema,
    seedForKey,
    forgetChangedSeeds,
  ]);

  /** Returns a callback function that deals with the rename of a key for an additional property for a schema. That
   * callback will attempt to rename the key and move the existing data to that key, calling `onChange` when it does.
   *
   * @param oldKey - The old key for the field
   * @param newKey - The new key for the field
   * @param [focusHeadedTo] - The control focus is on its way to, when the rename comes from a blur
   * @returns - The key change callback function
   */
  const handleKeyRename = useCallback(
    (oldKey: string, newKey: string, focusHeadedTo?: Element | null) => {
      if (oldKey !== newKey) {
        const currentFormData = readData();
        const actualNewKey = getAvailableKey(newKey, currentFormData);
        const newFormData: GenericObjectType = {
          ...(currentFormData as GenericObjectType),
        };
        // The seed the add button wrote was picked for a name the user had not picked yet, so a property still holding
        // it takes the one the schema describing its new name seeds instead: a `New Value` string left under a name a
        // numeric pattern describes is a value that pattern's field cannot show. Which properties those are is what
        // `seededProperties` has recorded since they were added, rather than a value that merely equals what the seed
        // would be now -- any `0`, `false` or defaulted entry equals that, the data the form mounted with included, and
        // every one of those is the user's to keep. The record goes under the new name without leaving the old one: a
        // parent that puts the old name back leaves the property where it was, with the record that lets the next
        // rename re-seed it. Once the rename is sent, whichever of the two the data does not hold is dropped, so
        // renaming a property on twice re-seeds it twice
        const seed = seededProperties.current.get(oldKey);
        const wasSeeded = seededProperties.current.has(oldKey) && deepEquals(newFormData[oldKey], seed);
        if (wasSeeded) {
          const newSeed = seedForKey(actualNewKey);
          setOwn(newFormData, oldKey, newSeed);
          seededProperties.current.set(actualNewKey, newSeed);
        }
        const newKeyOf = (key: string) => (key === oldKey ? actualNewKey : key);
        const renamedObj = Object.fromEntries(
          Object.entries(newFormData).map(([key, value]) => [newKeyOf(key), value]),
        ) as GenericObjectType & T;

        // The errors the form holds under the old name describe the property, so they go to its new name with it
        sentFormData.current = renamedObj;
        const outcome = sendMove({ value: renamedObj, newKeyOf }, () => onChange(renamedObj, fieldPath));
        // A rewrite decided the object's keys itself, so the properties take the order of the data it kept, and the
        // renamed one keeps its instance only where the kept data holds it under the new name and not the old one
        const rewrittenKeys =
          outcome?.kind === 'rewritten' ? Object.keys(isObject(outcome.kept) ? outcome.kept : {}) : undefined;
        // Recorded once the rename is taken: a refused one leaves the property its name, its place among the others
        // and its React key
        if (
          outcome?.kind !== 'refused' &&
          (!rewrittenKeys || (rewrittenKeys.includes(actualNewKey) && !rewrittenKeys.includes(oldKey)))
        ) {
          if (focusHeadedTo) {
            renameFocus.current = { headedTo: focusHeadedTo, fieldPath: toFieldPath(actualNewKey, fieldPath) };
          }
          const properties = schemaRef.current.properties ?? {};
          setRenamedKeys((previous) => {
            const key = stableKeyOf(previous, oldKey, properties);
            return new Map([...previous].filter(([, held]) => held !== key)).set(actualNewKey, key);
          });
        }
        if (rewrittenKeys) {
          setAdditionalPropertyOrder(rewrittenKeys);
        } else if (outcome?.kind !== 'refused') {
          setAdditionalPropertyOrder((order) =>
            order.map((property) => (property === oldKey ? actualNewKey : property)),
          );
        }
        forgetChangedSeeds(oldKey, actualNewKey);
      }
    },
    [sendMove, onChange, fieldPath, getAvailableKey, seedForKey, readData, forgetChangedSeeds],
  );

  /** Handles the remove click, proposing the object without the property, and saying the property is gone, so the form
   * drops what it holds for it, its errors and its option selection among them, rather than leaving them to a property
   * added under its name
   */
  const handleRemoveProperty = useCallback(
    (key: string) => {
      const removedPath = toFieldPath(key, fieldPath);
      const removal = additionalPropertyRemoval<T>();
      // Announced, though it moves no key, for what became of it: a removal `transformChange` refused, or a rewrite
      // that kept the property, leaves the property in its place. One no form answered as it was sent, as outside a
      // `Form` or under a parent field that stores it later, is the field's own to make, so the property leaves the order
      const outcome = sendMove({ fieldPath: removedPath, value: removal }, () => onChange(removal, removedPath));
      if (outcome?.kind !== 'refused' && (outcome?.kind !== 'rewritten' || outcome.kept === undefined)) {
        setAdditionalPropertyOrder((order) => order.filter((property) => property !== key));
        const properties = schemaRef.current.properties ?? {};
        // The key it held goes free, but a property that took a variant of it while it was held keeps that variant
        setRenamedKeys((previous) => {
          if (!previous.has(key)) {
            return previous;
          }
          const next = new Map([...previous].filter(([property]) => property !== key));
          for (const property of Object.keys(properties)) {
            const shown = stableKeyOf(previous, property, properties);
            if (property !== key && shown !== stableKeyOf(next, property, properties)) {
              next.set(property, shown);
            }
          }
          return next;
        });
      }
      forgetChangedSeeds(key);
    },
    [sendMove, onChange, fieldPath, forgetChangedSeeds],
  );

  if (!renderOptionalField || hasFormData) {
    const definedPropertySet = new Set(definedPropertyOrder);
    // A set, since an add that never reaches the data, as under a custom field that keeps the change to itself, leaves
    // its key in the order, and the next add picks that key again
    const orderedSet = new Set(additionalPropertyOrder);
    const currentAdditionalProperties = [...orderedSet].filter(
      (property) => Object.hasOwn(schemaProperties, property) && !definedPropertySet.has(property),
    );
    // A property in the data but not in the order was not added or renamed here: the parent supplied it, or put the
    // name a rename took away back. Either way it renders, after the ones whose order is known
    const unorderedAdditionalProperties = schemaAdditionalProperties.filter((property) => !orderedSet.has(property));
    const { order } = uiOptions;
    orderedProperties = orderProperties(
      [...definedPropertyOrder, ...currentAdditionalProperties, ...unorderedAdditionalProperties],
      order,
    );
    if (Array.isArray(order) && !order.includes('*')) {
      // Only declared properties, since an order written for them can't know the keys `additionalProperties` lets the
      // data hold
      const listed = new Set(order);
      const unlisted = definedPropertyOrder.filter((property) => !listed.has(property));
      if (unlisted.length) {
        const entry = templateWarnEntry(warnEntryAbove, false, fieldPath, registry.globalFormOptions);
        logOnce(
          `${entry.label('order')} sets a ui:order with no '*' that leaves out '${unlisted.join("', '")}'. The ` +
            "properties it leaves out render after the ones it lists, so list them, or add '*' where they should go.",
          { id: 'ui-order-incomplete' },
        );
      }
    }
  }

  const layouts = propertyLayouts(orderedProperties);
  const { ObjectFieldTemplate: Template } = getTemplates<T, S, F>(registry, uiOptions);
  const optionalDataControl =
    renderOptionalField && !controlsDrawnBeside ? <OptionalDataControlsField {...props} schema={schema} /> : undefined;

  // The plan says whether the heading and description are the object's to draw, so an option repeating its field's
  // title draws no second heading
  const shownTitle = getContainerHeading<T, S, F>(presentation, schema, uiOptions, templateTitle);
  let shownDescription = showsOwnHeadingWithoutPlan(uiOptions.label) ? description : undefined;
  if (presentation) {
    shownDescription = presentation.description.by === 'self' ? presentation.description.text : undefined;
  }
  // Named after the object whether or not its heading shows, passing over an empty title as the heading's label does, so
  // the two name the same thing. An empty translation, as from a translator without this string, is left out, since it
  // would replace the button's default title
  const addButtonName = uiOptions.title || schema.title || title || name;
  const addButtonTitle = addButtonName && translateString(TranslatableString.AddNamedButton, [addButtonName]);
  const templateProps = {
    title: shownTitle,
    description: shownDescription,
    presentation,
    properties: orderedProperties.map((propertyName, index) => {
      // Read off the schema this render resolved rather than through `uiSchemaForKey()`, which answers for the
      // callbacks from the schema the last render committed: `declaresProperty()` is the question both of them put
      const addedByAdditionalProperties = !declaresProperty<S>(schema.properties ?? {}, propertyName);
      const ownUiSchema = getByPath<UiSchema<T, S, F> | undefined>(
        uiSchema,
        addedByAdditionalProperties ? ADDITIONAL_PROPERTIES_KEY : propertyName,
      );
      const fromOption = addedByAdditionalProperties ? undefined : sharedWithOption?.get(propertyName);
      const fieldUiSchema = fromOption?.uiSchema ?? ownUiSchema;
      const propertySchema = getPropertySchema<S>(schema, propertyName);
      const propertyFormData = getByPath<T>(formData, propertyName);
      const propertyFieldPath = toFieldPath(propertyName, fieldPath);
      const content = (
        <ObjectFieldProperty<T, S, F>
          // A renamed property keeps its key so that React reuses its instance instead of remounting it, which preserves
          // DOM focus and what its widget holds
          key={stableKeyOf(renamedKeys, propertyName, schemaProperties)}
          propertyName={propertyName}
          required={isRequired<S>(schema, propertyName) || fromOption?.required === true}
          schema={propertySchema}
          uiSchema={fieldUiSchema}
          errorSchema={getByPath(errorSchema, propertyName)}
          // Derived from the schema rather than raised on rename, so the error can't follow the property to a name that
          // is allowed, and shows without waiting for validation, which ajv8 and ata report on the object, not the key
          keyNotAllowed={addedByAdditionalProperties && getAdditionalPropertySchema<S>(schema, propertyName) === false}
          ownValueRejected={
            !addedByAdditionalProperties &&
            ownValueRejectedAt<T, S, F>(registry.schemaUtils, schema, formData, propertyName, optionFor)
          }
          fieldPath={propertyFieldPath}
          formData={propertyFormData}
          handleKeyRename={handleKeyRename}
          handleRemoveProperty={handleRemoveProperty}
          addedByAdditionalProperties={addedByAdditionalProperties}
          propertyNamesEnum={addedByAdditionalProperties ? allowedPropertyNames?.get(propertyName) : undefined}
          onChange={onPropertyChange}
          onBlur={onBlur}
          onFocus={onFocus}
          registry={registry}
          disabled={disabled}
          readonly={readonly}
          hideError={hideError}
        />
      );
      return {
        content,
        name: propertyName,
        readonly,
        disabled,
        required,
        hidden: layouts[index].isHidden(propertySchema, fieldUiSchema, propertyFormData, propertyFieldPath, registry),
        renderedAs: () =>
          layouts[index].renderedAs(propertySchema, fieldUiSchema, propertyFormData, propertyFieldPath, registry),
      };
    }),
    readonly,
    disabled,
    required: templateMarksRequired<T, S, F>({ required, presentation }),
    hideError,
    ...getContainerErrorProps<T, S, F>(rawErrors, hideError),
    id,
    uiSchema,
    errorSchema,
    schema: resolvedSchema,
    formData,
    registry,
    optionalDataControl,
    className: renderOptionalField ? 'rjsf-optional-object-field' : undefined,
    addButtonProps: addButtonTitle ? { title: addButtonTitle } : undefined,
  };
  return <Template {...templateProps} onAddProperty={onAddProperty} />;
}
