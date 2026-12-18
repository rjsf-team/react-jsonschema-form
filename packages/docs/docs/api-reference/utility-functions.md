# RJSF utility functions, constants and types

The utility functions live in their own library called `@rjsf/utils`.
These utility functions are separated into two distinct groups.
The first, larger, group are the [functions](#non-validator-utility-functions) that do NOT require a `ValidatorType` interface be provided as one of their parameters.
The second, smaller, group are the [functions](#validator-based-utility-functions) that DO require a `ValidatorType` interface, which they receive as part of a `SchemaContext`.
There is also a helper [function](#schema-utils-creation-function) used to create a `SchemaUtilsType` implementation from a `SchemaContext` and `rootSchema` object.

## Constants

The `@rjsf/utils` package exports a set of constants that represent the keys into various elements of a RJSFSchema or UiSchema that are used by the various utility functions.
In addition to those keys, there are the special `ADDITIONAL_PROPERTY_FLAG`, `GUESSED_TYPE_FLAG` and `OPTION_VALUES_FLAG` flags that are added to a schema under certain conditions by the `retrieveSchema()` utility, and the `PINNED_TYPE_FLAG` flag that `FallbackField` adds to the schema whose `type` its type selector pins.
`GUESSED_TYPE_FLAG` marks the stub schema built for an `additionalProperties` entry the schema puts no constraint on at all — `true`, or a schema with no keyword that asserts something about the value, such as `enum`, `const`, `format`, a length, a range, `properties`, `items` or a subschema keyword like `allOf` or `not`: its `type` was guessed from the data the property holds rather than declared by the schema, so `sanitizeDataForNewSchema()` treats it as no type at all when the schema it is compared against is equally unconstrained, and the [fallback UI](./form-props.md#usefallbackuiforunsupportedtype) offers every type for it.
An `additionalProperties` schema that constrains the value some other way without naming a type is not marked.
`OPTION_VALUES_FLAG` marks the list of values `retrieveSchema()` offers a property an object and its `anyOf`/`oneOf` options both declare, where every option pins it and one pins several values: it holds every option's values, so a form labels them by value from the shown option's `uiSchema` entry, which describes the option's own list.
There is also `JSON_SCHEMA_TYPES`, the list of every type name JSON Schema defines, in the order that fallback UI offers them.
`RJSF_PROVENANCE_KEY` is the Symbol `retrieveSchema()` adds to every subschema it hands out, recording where the subschema came from. Only `retrieveSchema()` writes or reads what it holds. It is exported so that a test can strip it, as RJSF's own test setup does, and compare a retrieved schema with the same schema written by hand.
`RJSF_PLAN_KEY` is the Symbol `retrieveSchema()` adds beside it to a subschema where it merged an `anyOf`/`oneOf` option into it, recording what it merged: one offered beside draft-07 `dependencies`, with or without data, or by a `dependencies` or `dependentSchemas` entry, so that a spread copy of the subschema fills its defaults as the subschema does. A test strips it as it strips `RJSF_PROVENANCE_KEY`.
`UNEVALUATED_PROPERTIES_KEY` is the `unevaluatedProperties` keyword, which an object naming no `additionalProperties` is read through in its place.
`EXTRA_KEY_OPTION_KEY` is the Symbol `retrieveSchema()` sets on the stub of an extra key that only the selected `anyOf`/`oneOf` option's extra-key keywords describe, the object offering it declaring none: that option, as `anyOf[1]`, which `@rjsf/core`'s warnings name the key's schema after.
`REUSES_DEFAULTS_FLAG` is the Symbol `Form` sets to `true` on the `SchemaContext` it builds, and counts only when set to `true`. Under it, `getDefaultFormState()` takes a snapshot of each array and object of the data and reuses the defaults it computed for one an earlier call saw unchanged, which makes a call with the state it returned and one edit cost the edited part alone. An array or object holding anything but arrays, plain objects, `Date`s and primitives, such as a `Map` or a class instance, or holding itself, gets no snapshot, so its defaults are computed on every call. Leave it off for a call that can't reuse anything, such as one that computes the defaults once, since the snapshots cost about a fifth more there.
`UI_DEFINITION_ORIGIN_KEY` is the Symbol `resolveUiSchema()` sets, as a property that isn't enumerable, on a uiSchema entry it merged a `ui:definitions` entry under: `{ ref, local, definition }`, the definition's key, the entry as the uiSchema gave it and the definition, so a warning about one key names whichever of the two holds it.
`WIDGET_FIELD_PRESENTATION` is the `PresentationDeclaration` of a field that renders its value with a single widget and leaves every part to whoever that widget says draws it, for a theme or `@rjsf/core` to declare such a field with (see [getPresentationDeclaration()](#getpresentationdeclaration)). It is defined in [getPresentationDeclaration.ts](https://github.com/rjsf-team/react-jsonschema-form/blob/main/packages/utils/src/getPresentationDeclaration.ts) rather than with the other constants.
`DEFAULT_BOOLEAN_WIDGET` is the registry key the `checkbox` alias of a `boolean` resolves to (`CheckboxWidget`), so a theme can read that widget from its registry, as `registry.widgets[DEFAULT_BOOLEAN_WIDGET]`, without copying the key. It is defined next to the widget map in [getWidget.tsx](https://github.com/rjsf-team/react-jsonschema-form/blob/main/packages/utils/src/getWidget.tsx) rather than with the other constants.

The constants it exports from `constants.ts` are `ADDITIONAL_PROPERTY_FLAG`, `ADDITIONAL_PROPERTIES_KEY`, `ALL_OF_KEY`, `ANY_OF_KEY`, `CONST_KEY`, `DEFAULT_KEY`, `ELSE_KEY`, `ERRORS_KEY`, `GUESSED_TYPE_FLAG`, `ID_KEY`, `ITEMS_KEY`, `ONE_OF_KEY`, `OPTION_VALUES_FLAG`, `PATTERN_PROPERTIES_KEY`, `PINNED_TYPE_FLAG`, `PROPERTIES_KEY`, `READONLY_KEY`, `REUSES_DEFAULTS_FLAG`, `REQUIRED_KEY`, `SUBMIT_BTN_OPTIONS_KEY`, `REF_KEY`, `THEN_KEY`, `UNEVALUATED_PROPERTIES_KEY`, `RJSF_REF_KEY`, `RJSF_REF_CYCLE_KEY`, `SCHEMA_KEY`, `DEFAULT_ID_PREFIX`, `DEFAULT_ID_SEPARATOR`, `LOOKUP_MAP_NAME`, `RJSF_ADDITIONAL_PROPERTIES_FLAG`, `ROOT_SCHEMA_PREFIX`, `UI_FIELD_KEY`, `UI_WIDGET_KEY`, `UI_OPTIONS_KEY`, `UI_GLOBAL_OPTIONS_KEY`, `UI_DEFINITIONS_KEY`, `JSON_SCHEMA_DRAFT_2019_09`, `JSON_SCHEMA_DRAFT_2020_12`, `JSON_SCHEMA_TYPES`, `EXTRA_KEY_OPTION_KEY` and `UI_DEFINITION_ORIGIN_KEY`; that file also holds keys only RJSF's own code reads.

## Types

Additionally, the Typescript types used by the utility functions represent nearly all the types used by RJSF.
Those types are exported for use by `@rjsf/core` and all the themes, as well as any customizations you may build.

These types are defined in [`packages/utils/src/types.ts`](https://github.com/rjsf-team/react-jsonschema-form/blob/main/packages/utils/src/types.ts) on GitHub.

**`ObjectPath`** — Used by the path utilities (`getByPath`, `setByPath`, `hasByPath`, `unsetByPath`) to address a value inside a plain object. It is `string | number | FieldPathList`. A bare **string is always a single literal key**: `'a.b'` means the key `'a.b'`, never the nested path `a` → `b`. To walk a dotted path string, split it explicitly with [toPath()](#topath) first, or pass a `FieldPathList` (`(string | number)[]`) of segments. Reads and existence checks resolve **own** properties only, so inherited members never appear as form data.

**`FieldPath`** — The identity of a field in a form: a canonical string path such as `friends[0].firstName`, with the root form as the empty string (`ROOT_FIELD_PATH`). Property names are separated by `.`, array indexes are bracketed, and `\ . [ ]` inside a property name are backslash-escaped, so the grammar is unambiguous even when property names contain dots or brackets. It is a branded `string`, so a plain string (such as a DOM id) cannot be passed where a `FieldPath` is expected; build one with [toFieldPath()](#tofieldpath) and derive the HTML id, HTML name or segment list from it with [fieldPathToId()](#fieldpathtoid), [fieldPathToName()](#fieldpathtoname) and [fieldPathToList()](#fieldpathtolist).

**`SchemaContext`** — The settings every [validator-based utility function](#validator-based-utility-functions) resolves schemas with: the `validator`, and the optional `customMergeAllOf`, `defaultFormStateBehavior`, `additionalPropertiesWhenAbsent` and `widgets`, the form's registered widgets, as a widget registered under a built-in alias keeps a `type` list on the type it resolves to (see the `Form` documentation for the [customMergeAllOf](./form-props.md#custommergeallof), [defaultFormStateBehavior](./form-props.md#defaultformstatebehavior) and [additionalPropertiesWhenAbsent](./form-props.md#additionalpropertieswhenabsent) props), and `REUSES_DEFAULTS_FLAG`, which `Form` sets (see [the constants](#constants)). Each of those functions takes it as its first parameter and passes it along whole to every schema function it calls.

**`FieldFill`** — What the defaults hand a field, which [`getFilledDefault()`](#getfilleddefaults-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) and `constrainsAlike()` fill it by: `inheritedDefault`, the default the field holding it hands it; `inheritedConst`, the value an ancestor's `const` gives it, which wins over the field's own `default`; `inheritedConstWins`, whether `inheritedConst` wins over a `const` of the field's own too, as inside the `anyOf`/`oneOf` option a field shows under an object `const`; `isRequired`, whether it is required where it sits, a property its object lists in `required`, left out where that object lists none, or an item whose array is required; `isParentRequired`, for a property, whether the object holding it is required itself; and `isProperty`, whether it is a property, whose default is written only where `emptyObjectFields` lets it be. `{}` is the root's. A field's children get theirs from [`childFillOf()`](#childfillofs-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype), which reads what the field's own fill hands each only once something asks. A fill can be reused under another `SchemaContext` or root schema, which fills it anew, though a child's `inheritedDefault`, `inheritedConst` and `inheritedConstWins` stay those of the fill `childFillOf()` read them from.

**`SchemaFieldPath`** — Used when navigating a JSON Schema subtree (for example with `getFromSchema` and `findFieldInSchema` on `SchemaUtilsType`, documented under [Validator-based utility functions](#validator-based-utility-functions)). It is `string | FieldPathList`: either a dotted path or an array of segments with the same rules as `FieldPathList` (`(string | number)[]`). A numeric segment denotes an array index or an object key that is numeric. `getFromSchema` skips only `undefined` or empty-string segments, so segment **`0`** is always honored (this avoids the bug from treating `0` as a falsy path unit).

**`FormFieldState`** — What a form shows beyond its schema and data, which [`getUiRequiredErrorSchema()`](#getuirequirederrorschemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) and [`omitExtraData()`](#omitextradatat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) read to walk the fields on screen, [`getDefaultFormState()`](#getdefaultformstatet--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) reads, through its `fieldState` prop, to compute a field's defaults from the option it shows, and [`createFieldTitleLookup()`](#createfieldtitlelookup) and `SchemaUtilsType`'s `getFieldTitleLookup()` read to title each error by the option its field shows: `selectedOption(fieldPath, options, formData, discriminator?)` returns the index of the `anyOf`/`oneOf` option the field at `fieldPath` shows among its `options`, each retrieved for `formData` (an index past them says the field shows an option outside the list, as a custom field's own, so `getDefaultFormState()` folds no option into the field and `omitExtraData()` keeps its data as it is, while `getUiRequiredErrorSchema()` and `createFieldTitleLookup()` follow the listed option the data matches), `isExpanded(fieldPath)` whether the user expanded the collapsed `$ref` cycle there, and the optional `drawsControlsBesideOptions(fieldPath, schema, uiSchema, formData)` whether the object field there draws its Optional Data Controls beside its `anyOf`/`oneOf` options, keeping its selected option off screen until Add; without it, one whose uiSchema names no `ui:field` does when [`hasOwnContentBesideOptions()`](#hasowncontentbesideoptions) says so, and the optional `fallbackType(fieldPath, schema, uiSchema, formData, depth)` the type the fallback UI's type selector is on for the field there, so the field on screen is the one for that type, or `undefined` where the fallback UI doesn't render it; `depth` counts the type selectors at the path from 1 for the outermost, since an `anyOf`/`oneOf` option offering types of its own renders one below the field's, and the optional `rendersArrayWidget(fieldPath, schema, uiSchema, formData)` whether `ArrayField` renders the field there as one widget, whose `[]` `ui:required` turns down; without it, an array with `items` does where its schema is a multiple select or a files array, or its uiSchema names a widget and no field other than `ArrayField` or `SchemaField`. The optional `reportedErrors(formData)` returns the errors the form reports for the root's data, which [`omitExtraData()`](#omitextradatat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) compares to tell whether dropping a key a `oneOf` needs adds one. `Form` passes its own option selections, cycle expansions and fallback UI types, and answers where the controls are drawn and which arrays render as one widget from the field its registry renders.

**`ThemePresentation`**, **`PresentationDeclaration`** and **`FieldPresentation`** — A theme's record of which parts of a field (the label, description, errors and help) each of its components draws itself, rather than leaving them to the `FieldTemplate`. A `PresentationDeclaration` names the owner of each part, `'template'`, `'self'` or, for a field that renders a single widget, `'widget'`, `labelledBy`, whether a label the template draws reaches the control through its `for` or through the control's `aria-labelledby`, and `labelPlacement`, whether a label the component draws itself sits `'above'` or `'beside'` its control; a widget's is a `WidgetPresentationDeclaration`, which has no `'widget'` owner. A `ThemePresentation` holds them by registry key under `widgets` and `fields`, plus `default`, what every widget draws for a part the layer's own entry for it doesn't declare, custom and unregistered widgets included, which [mergeThemePresentation()](#mergethemepresentation) layers beneath the layer's own entry for every key, so it overrides the parts it declares in the layers beneath, even under a key one of them declares, and `fieldDefault`, what every field draws for a part its merged entry doesn't declare, custom fields included, and what a part a field leaves to its widget falls back to when it renders none; unlike `default`, it sits beneath the merged entries rather than each layer's own, so it can't override a part a lower layer declares under a key. The merged result is a `MergedThemePresentation`. Nothing is declared on a component itself: one given directly, as a `ui:field` or `ui:widget`, takes the declaration for the first key it is registered under that declares it, so a wrapper such as `memo()` can't lose it. [getPresentationDeclaration()](#getpresentationdeclaration) resolves a field's declaration and [resolveFieldPresentation()](#resolvefieldpresentation) builds its `FieldPresentation`, the plan of where each part is drawn, under which id, and the attributes its control carries, linked as `inherited` to the plan of the field above it that renders the same id.

**`ValidatorErrorTitleSource`** — What [`applyValidatorErrorTitles()`](#applyvalidatorerrortitles) reads of an error a validator package reports: its `message`, the `names` it quotes, the `quote` around them and the error's `property`, and `titleOf`, the function [`createFieldTitleLookup()`](#createfieldtitlelookup) returns for the form the data was validated in.

## Enums

There are enumerations in `@rjsf/utils` that are exported for use by `@rjsf/core` and all the themes, as well as any customizations you may build.

These enums are defined in [`packages/utils/src/enums.ts`](https://github.com/rjsf-team/react-jsonschema-form/blob/main/packages/utils/src/enums.ts) on GitHub.

## React components

The components `@rjsf/utils` exports are the ones a theme renders as-is, so that behavior shared by every theme lives in one place rather than being reimplemented in each of them.

### AdditionalPropertyKeySelect\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

A component that renders the key of an `additionalProperties` property as the theme's own `SelectWidget`, limited to
the key names the parent schema's [`propertyNames.enum`](../json-schema/objects.md#constraining-key-names-with-propertynames) allows.
A theme's `WrapIfAdditionalTemplate` renders it in place of its free-text key input whenever the `propertyNamesEnum`
prop it is given is defined, so each theme only has to choose where the dropdown goes.
The key has no description, help or errors of its own, so the `SelectWidget` is given a plan of its own that describes
it by none but the errors its row shows, given as `errorAttributes`, leaves it named by the key's label its template draws beside it where `labelledByTemplate` says so, draws
that label where `hideLabel` leaves it to the select, or else names the select by that label's text through
`aria-label`.

#### Props

- id: string - The id to give the rendered widget
- label: string - The computed label for the key, as a string
- value: string - The current key of the property, which is the selected option
- propertyNamesEnum: string[] - The key names the property is allowed to take
- registry: Registry&lt;T, S, F> - The `registry` object, from which the `SelectWidget` is resolved
- [className]: string - Optional class name given to the rendered widget, for a theme that styles the key control itself
- [disabled]: boolean - Optional flag, if true, the widget is disabled
- [errorAttributes]: Pick&lt;ControlAttributes, 'aria-describedby' | 'aria-invalid'> - Optional attributes the errors its row shows give the key, from [getAdditionalKeyAttributes()](#getadditionalkeyattributes)
- [hideLabel]: boolean - Optional flag, if true, the widget renders no label of its own, for themes that render one themselves
- [labelledByTemplate]: boolean - Optional flag, if true, the template draws the key's label beside the widget, with a `for` naming its `id`, so the widget is given no `aria-label` over it
- [onKeyRename]: (newKey: string) => void - Optional callback used to rename the property to the newly selected key name
- [readonly]: boolean - Optional flag, if true, the widget is read-only
- [required]: boolean - Optional flag, if true, the widget is required

### DateElement\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Renders one of the six date element selectors an `AltDateWidget` is made of, using the `SelectWidget` from the registry.
Each element is a control of its own, so the `SelectWidget` receives the part's id, from [partId()](#partid), as both its `id` and its `name`, the part's translated name, such as `TranslatableString.YearLabel`, as its `placeholder`, and the field's label followed by that name, as `TranslatableString.DateElementAriaLabel` joins them, as its `aria-label`.
Given its field's `presentation`, it hands the `SelectWidget` a plan of its own, which describes the element by the field's parts that render and marks it `aria-invalid` while the field's errors show, without the field's `aria-labelledby`, which would outrank the element's own name, or by the `attributes` its caller gives over them; without a plan, it describes the element by the field's description, help and error ids unless `attributes` give an `aria-describedby`.
Every theme's `SelectWidget` gives those to the control it renders through [widgetAriaProps()](#widgetariaprops).
The `useAltDateWidgetProps()` hook returns the props for each of them, so a theme's `AltDateWidget` maps over those rather than assembling the selectors itself.

#### Props

- value: number | undefined - The value currently selected for this element, or `undefined` for none, as `useAltDateWidgetProps()` gives it; a `-1`, as a `DateObject` holds an unset part, is handed to the `SelectWidget` as `undefined` too
- [name]: string - Deprecated and ignored: the element takes its own id as its name
- rootId: string - The id of the field, from which the element derives its own id with [partId()](#partid)
- select: (property: keyof DateObject, value: unknown) => void - Records a value for one property of the `DateObject`
- type: DateElementProp['type'] - Which element this is, e.g. `year`, `month` or `day`
- range: DateElementProp['range'] - The inclusive range of values the element offers
- registry: Registry&lt;T, S, F> - The `registry` object, from which the `SelectWidget` is resolved
- onBlur: (id: string, value: unknown) => void - Callback for the widget's blur event
- onFocus: (id: string, value: unknown) => void - Callback for the widget's focus event
- [className]: string - Optional class name given to the rendered widget
- [autofocus]: boolean - Optional flag, if true, the widget autofocuses
- [disabled]: boolean - Optional flag, if true, the widget is disabled
- [readonly]: boolean - Optional flag, if true, the widget is read-only
- [label]: string - Optional label of the field, which leads the element's accessible name
- [elementLabel]: string - Optional translated name of the element, for a caller that already translated it to display it; defaults to the part's `TranslatableString`, such as `YearLabel`
- [presentation]: FieldPresentation - Optional plan of the field, whose parts that render describe the element, and whose errors mark it `aria-invalid` while they show
- [attributes]: Pick&lt;ControlAttributes, 'aria-describedby' | 'aria-invalid'> - Optional `aria-describedby` and `aria-invalid` for the element, such as those with the id of a message the theme renders around the field, each one left out defaulting to what the element would take without them: that of `presentation`'s control, or without a `presentation`, `getControlDescribedBy({ id: rootId })` and no `aria-invalid`
- [elementOptions]: UIOptionsType&lt;T, S, F> - Optional further options for the `SelectWidget`, such as the props of a theme's own select, beside the element's `enumOptions`, which they can't replace; the `SelectWidget` also receives them, with those `enumOptions`, as its `uiSchema`'s `ui:options`

### SelectedOptionDescription\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#selectedoptiondescription}

Renders the description of the `oneOf`/`anyOf` option currently selected in a single-select widget, through the `DescriptionFieldTemplate` from the registry.
A theme's `SelectWidget` renders it so that choosing an option shows what that option is for, which the widget's own description cannot say.
Nothing is rendered when the widget takes multiple values, when a `ui:label` of false turns the label off, or when the selected option's schema has no `description`.
Without its field's plan, `hideLabel` turns it off as well, and it renders under `descriptionId()`. Give it the same `presentation` and `hideLabel` as [widgetAriaProps()](#widgetariaprops), which describes the select by the element this renders: given different ones, the two can disagree on whether that element exists and on its id. Under the plan, `hideLabel` says only that the widget doesn't draw the label, which the template may; the plan's `showLabel` says instead whether `ui:label: false`, resolved through the fields above, turns it off, and it renders under [selectedOptionDescriptionId()](#selectedoptiondescriptionid), since the field's own description may render under `descriptionId()`.

#### Props

- id: string - The id of the widget, from which the description's own id is derived
- value: unknown - The currently selected value, matched against the `enumOptions` to find the option
- options: WidgetProps['options'] - The widget's options, whose `enumOptions` carry each option's schema
- registry: Registry&lt;T, S, F> - The `registry` object, from which the `DescriptionFieldTemplate` is resolved
- [uiSchema]: UiSchema&lt;T, S, F> - The uiSchema for the field, read for the `label` option
- [multiple]: boolean - Optional flag, if true, nothing is rendered
- [hideLabel]: boolean - Optional flag, if true and there is no `presentation`, nothing is rendered
- [presentation]: FieldPresentation - The plan of the widget's field, under which `hideLabel` is not read

## Non-Validator utility functions

### acceptAttribute()

Returns the value of a file input's `accept` attribute for an `accept` option: a string, or an array of them joined with commas. Whatever isn't a string, or is a blank one, is left out.

#### Parameters

- accept: unknown - The `accept` option

#### Returns

- string | undefined: The attribute's value, or undefined when the option names no file types

### additionalKeyId()

Return a consistent `id` for the input a `WrapIfAdditionalTemplate` renders to edit an additional property's key

#### Parameters

- id: string - The id of the additional property's field

#### Returns

- string: The consistent id for the key input from the given `id`

### allowAdditionalItems()

Checks the schema to see if it is allowing additional items, by verifying that `schema.additionalItems` is an object.
The user is warned in the console if `schema.additionalItems` has the value `true`.

#### Parameters

- schema: S - The schema object to check

#### Returns

- boolean: True if additional items is allowed, otherwise false

### applyValidatorErrorTitles() {#applyvalidatorerrortitles}

Used by the validator packages to name the properties an error's message names by the title the form labels their fields with (see [`createFieldTitleLookup()`](#createfieldtitlelookup)), each looked up with `titleOf` at the error's `property` followed by the name.
Each name with a title is replaced, in one pass so a title that matches another name isn't replaced again, by its title in single quotes, written as it is, `$` patterns included.

#### Parameters

- source: ValidatorErrorTitleSource - The error's message and what its names' titles are looked up with:
  - message: string - The engine's message, which names each of the `names` between a pair of `quote`s
  - names: string[] - The names of the properties the message names
  - quote: "'" | '"' - The quote the engine puts around a property name, `'` or `"`
  - property: string - The error's property path, as [`pathToProperty()`](#pathtoproperty) writes it, `''` for the root
  - titleOf: (path: string[]) => string | undefined - Returns the title the form labels the field at a data path with: the function [`createFieldTitleLookup()`](#createfieldtitlelookup) returns for the form the data was validated in, shared by the errors of one validation

#### Returns

- \{ message: string, titles: Map&lt;string, string> }: The `message` with each name that has a title replaced by it, and the title of each such name

### asNumber()

Attempts to convert the string into a number. If an empty string is provided, then `undefined` is returned.
If a `null` is provided, it is returned.
If the string ends in a `.` then the string is returned because the user may be in the middle of typing a float number.
If a number ends in a pattern like `.0`, `.20`, `.030`, string is returned because the user may be typing number that will end in a non-zero digit.
Otherwise, the string is wrapped by `Number()` and if that result is not `NaN`, that number will be returned, otherwise the string `value` will be.

#### Parameters

- value: string | null - The string or null value to convert to a number

#### Returns

- undefined | null | string | number: The `value` converted to a number when appropriate, otherwise the `value`

### besideOptionsId()

Return a consistent `id` for the component a field renders beside its `anyOf`/`oneOf` options, such as an object's own properties, whose selected option renders the field's own `id`, numbered from the second on, so the component an option that is itself an `anyOf`/`oneOf` renders beside its own options has an id of its own

#### Parameters

- id: string - The id of the field
- [depth=1]: number - How many option selectors of either keyword render `id`, this field's included: 2 beside the options of an `anyOf` or `oneOf` option beneath its field's own `anyOf` or `oneOf`, which takes `XxxOf2`

#### Returns

- string: The consistent id for the component rendered beside the options from the given `id` and `depth`

### bracketNameGenerator()

Generates bracketed names for form fields.

#### Parameters

- path: FieldPathList - The path of field path units to use when generating the name
- idPrefix: string - The prefix to use at the start of the generated name
- [isMultiValue]: boolean | undefined - Optional flag, if true, will append `[]` to the end of the name for multi-value fields (e.g., checkboxes, multi-select)

#### Returns

- string: The generated bracketed name (e.g., `root[tasks][0][title]`, or `root[hobbies][]` for multi-value fields)

### buttonId()

Return a consistent `id` for the `btn` button element

#### Parameters

- id: string - The id of the parent component for the option
- btn: 'add' | 'copy' | 'moveDown' | 'moveUp' | 'remove' - The button type for which to generate the id

#### Returns

- string: The consistent id for the button from the given `id` and `btn` type

### callerInputProps()

Returns the `pattern`, `inputMode` and `accept` a widget passes `BaseInputTemplate`, to spread after the input props derived from the schema and options. A `pattern` or `inputMode` the caller names counts even when it is undefined, which is how a caller turns the derived one off. [`getBaseInputProps()`](#getbaseinputprops) merges them for you.

#### Parameters

- props: Pick&lt;BaseInputTemplateProps, 'accept' | 'inputMode' | 'pattern'> - The props of the `BaseInputTemplate`

#### Returns

- Pick&lt;BaseInputTemplateProps, 'accept' | 'inputMode' | 'pattern'>: The `pattern`, `inputMode` and `accept` to spread after the derived input props

### callWithDeferredThrow()

Calls `callback`, and rethrows anything it throws from a `setTimeout()` instead of to the caller.
Use it for a consumer's callback that a widget or field calls from an Effect or its cleanup: a throw there happens inside React's commit phase and unmounts everything up to the nearest error boundary.
From a timer the throw escapes error boundaries instead.
A browser reports it as an uncaught error, the way it reports a throw from a DOM event handler.
A test runner reports it as an unhandled error that belongs to no test, and Node, as in server rendering, raises an `uncaughtException`.
Tests that expect such a throw need to catch the timer's error themselves; this repository's `testing/deferredThrows.ts` is an example for Vitest.

#### Parameters

- callback: () => void - The consumer's callback to call

### childFillOf\<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns what the defaults hand the child at `key`, a property name or an item index, of the field `schema` describes, given `fill`, what they hand that field, see `FieldFill`.
It is a method of the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns, which supplies the `SchemaContext` and the root schema, and not a function `@rjsf/utils` exports.
The child inherits what the field's own fill hands it there: its default at `key`, and the value its `const` gives there, each read only once something reads it, so a field whose children are never judged is never filled.
A property is required where `schema` lists it in `required`, and an item where its array is.
Asked twice for the same child of the same fill and schema, it returns the same fill, so the field is filled once for all its children.
A form's components ask `registry.schemaUtils.childFillOf(schema, fill, key)`, which passes the form's own `context`.

#### Parameters

- schema: S - The field's schema, already retrieved
- fill: FieldFill - What the defaults hand the field
- key: string | number - The property name or the item index of the child

#### Returns

- FieldFill: What the defaults hand the child

### constIsDataReference\<S extends StrictRJSFSchema = RJSFSchema>()

Returns whether a schema's `const` is an Ajv `$data` reference: an object with a string `$data` pointer, on a schema that `getSchemaType()` doesn't resolve to `object` or `array`. A schema with no type counts, since `getSchemaType()` guesses no type from the reference. Ajv resolves the pointer during validation. The helper only reads the schema's shape, so it answers the same whichever validator the form uses.
`isConstant()` doesn't count such a `const`, so an `anyOf`/`oneOf` holding an option with one isn't a list of constants, unless the option states no `type` and the field offering it is an `object` or `array`, see `isConstantOptionList()`.

#### Parameters

- schema: S - The schema containing the `const` to inspect

#### Returns

- boolean: Whether RJSF treats the `const` as a `$data` reference

### constrainsAlike\<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Says whether `newSchema` declares the same type, `const`, `enum` or constant options, `maxItems` and `default` as `oldSchema`, each `default` read as the value the defaults fill the field with under the `SchemaContext`'s `defaultFormStateBehavior`, given what they hand it on each side, see [`getFilledDefault()`](#getfilleddefaults-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype).
It is a method of the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns, which supplies the `SchemaContext` and the root schema, and not a function `@rjsf/utils` exports.
A form's components ask `registry.schemaUtils.constrainsAlike(oldSchema, newSchema, oldFill, newFill)`, which passes the form's own `context`.
A type guessed from the data (see `GUESSED_TYPE_FLAG`) describes the data rather than the schema, so it is read as no type.
These are the constraints that decide whether a field the data holds as `undefined`, a clear, stays one across a schema change or gives way to the new schema's defaults, as `sanitizeDataForNewSchema()` and an `anyOf`/`oneOf` switch decide it.

#### Parameters

- oldSchema: S - The field's schema before the change
- newSchema: S - The field's schema after the change
- [oldFill={}]: FieldFill - What the defaults handed the field before the change, see `FieldFill`
- [newFill={}]: FieldFill - What the defaults hand the field after the change

#### Returns

- boolean: Whether both schemas constrain the field alike

### constrainsAlikeAsideDefault\<S extends StrictRJSFSchema = RJSFSchema>()

Says whether `newSchema` declares the same type, `const`, `enum` or constant options and `maxItems` as `oldSchema`, whatever `default` either declares, an `anyOf`/`oneOf` option's included, as for whether a value is valid, which no `default` decides.
A type guessed from the data (see `GUESSED_TYPE_FLAG`) describes the data rather than the schema, so it is read as no type.
`constrainsAlike()` adds the `default` comparison to it.

#### Parameters

- oldSchema: S - The field's schema before the change
- newSchema: S - The field's schema after the change

#### Returns

- boolean: Whether both schemas constrain the field alike, their defaults aside

### constrainsValue()

Says whether `keyword` of a schema constrains the value the schema describes, either directly, as `enum`, `minLength` or `required` do, or by way of other subschemas, as `allOf`, `not` or `$ref` do.
`type` does not count, nor does an annotation such as `title`, an identifier such as `$id`, a container such as `$defs`, a `discriminator` or a keyword outside JSON Schema's validation vocabulary, such as an `x-` extension: none of those rejects a value.

#### Parameters

- keyword: string - The keyword

#### Returns

- boolean: True when the keyword constrains the value

### createErrorHandler\<T = unknown>()

Given a `formData` object, recursively creates a `FormValidation` error handling structure around it

#### Parameters

- formData: T - The form data around which the error handler is created

#### Returns

- FormValidation&lt;T>: A `FormValidation` object based on the `formData` structure

### createFieldTitleLookup\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#createfieldtitlelookup}

Used by the validator packages, and by a form for them, to name the fields of the errors of one validation.
Returns a function that returns the title the form labels the field at a data path with, as [`getFieldTitle()`](#getfieldtitle) reads it.
Each field is retrieved, and its option picked, once, so the paths of errors that share an ancestor share its walk, and an `anyOf`/`oneOf` above many errors picks its option once rather than once per error.
The `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns has it as `getFieldTitleLookup(formData, uiSchema, formContext, fieldState)`, which passes its own `context` and `rootSchema`, and whose result `Form` passes its validator as the last argument of `validateFormData()`.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` of the form
- rootSchema: S - The form's root schema, or that root as `retrieveSchema()` resolved it for the data, which is read as the root itself, so the validator isn't handed a root of its own to check against
- [formData]: T - The form's data, which picks the branches and options the form renders
- [uiSchema]: UiSchema&lt;T, S, F> - The form's uiSchema
- [formContext]: F - The form's `formContext`, which a function-form `uiSchema.items` is called with
- [fieldState]: FormFieldState&lt;S> - The option each field of the form shows. Without it, or where the field shows an option outside its list, a field is read under the option its data matches best

#### Returns

- (path: string[]) => string | undefined: A function returning the title of the field at the data `path`, such as `['arr', '0', 'name']`, or `undefined` when the form labels it with none or renders no field at the path

### createRootSchemaGuard\<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns a guard that throws when the `schema` it is given is neither the `rootSchema` a precompiled validator was compiled from nor that schema's resolution for the `formData`.
A schema is compared once per object: one the guard accepted before is accepted again without comparing, including when it was changed since or, for a resolution, the data differs from the data it was resolved for.
A form validates with the same schema object until its schema changes, and passes the resolution for the data being validated, so the comparison runs once per schema rather than on every validation.

#### Parameters

- schemaContext: SchemaContext&lt;S, F> - The context to resolve the `rootSchema` with: the validator itself and the merge its schemas were compiled with
- rootSchema: S - The root schema the validator was compiled from

#### Returns

- (schema: S, formData?: unknown) => void: A function that takes the `schema` to validate with and the `formData` the schema may have been resolved for, and throws when the schema is neither the `rootSchema` nor its resolution

### dateElementAriaLabel()

Returns the accessible name of a date or time part: the field's label and the part's translated name combined through `TranslatableString.DateElementAriaLabel`, such as `When, year`, so a locale controls both the order and the punctuation. The label is kept even when the field hides it on screen, since that is when the parts of two date fields are otherwise impossible to tell apart. Only an empty label leaves the part's name alone. `DateElement` names an `AltDateWidget`'s parts with it, and a widget of your own that renders date or time parts, such as a time picker's segments, can name them the same way.

#### Parameters

- elementLabel: string - The translated name of the part, as returned by [dateElementLabel()](#dateelementlabel)
- translateString: Registry['translateString'] - The `translateString` function from the `registry`
- [label]: string | undefined - The label of the field the part belongs to

#### Returns

- string: The accessible name of the part

### dateElementLabel()

Returns the translated name of a date or time part: `year`, `month`, `day`, `hour`, `minute` and `second` go through `TranslatableString.YearLabel`, `MonthLabel`, `DayLabel`, `HourLabel`, `MinuteLabel` and `SecondLabel`, and any other `type` is returned as it is.

#### Parameters

- type: string - The type of the part, such as `year`, as a `DateElementProp` gives it
- translateString: Registry['translateString'] - The `translateString` function from the `registry`

#### Returns

- string: The translated name of the part

### deepEquals()

Implements a deep equals that treats all functions as equivalent and tracks circular references, so self-referential inputs do not recurse infinitely.

#### Parameters

- a: any - The first element to compare
- b: any - The second element to compare

#### Returns

- boolean: True if the `a` and `b` are deeply equal, false otherwise

### deepEqualsUndefinedAsMissing()

`deepEquals()` for which a key that is missing reads as one holding `undefined`, whichever object lacks it and at any depth, so `{ a: 1, b: undefined }` equals `{ a: 1 }`.

#### Parameters

- a: any - The first element to compare
- b: any - The second element to compare

#### Returns

- boolean: True if the `a` and `b` are deeply equal, false otherwise

### definitionRefs()

Returns the `$ref`s whose `ui:definitions` entries describe a schema, those whose values win first: the one a schema `retrieveSchema()` returned was resolved from, or else its own.
An `anyOf`/`oneOf` option merged from options that each name a `$ref` gives each of theirs, that of a `then`, `else` or `dependencies` option before the field's option's, and the field's option's before an `allOf` entry's.
Pass the result for each option to `mergeOptionDefinitions()` to merge their entries.

#### Parameters

- schema: unknown - The schema, as written or as `retrieveSchema()` returned it

#### Returns

- readonly string[]: The `$ref`s, as the schema writes them, or an empty list where nothing names it

### describeUnresolvedComponent()

Describes a value given in place of a component, either directly or as a name to look one up by, that did not resolve to anything `isComponentType()` accepts, for a warning that it was ignored. Every option that takes a component or a name uses it, so their warnings read alike. A React element, such as `<MyField />`, is called out on its own, whether given directly or found under a name, and `null` is called out as `null`, since "got object" would not say what to change.

#### Parameters

- given: unknown - The value given for the option, a component or a name to look one up by
- resolved: unknown - What `given` resolved to: the value found under it when it is a name, otherwise `given` itself
- lookup: string - What a name is looked up among, in the singular and read after `a` or `no`, e.g. `registered field`
- exampleName: string - The component name the message uses to show what to pass instead of an element

#### Returns

- string: What the value was, phrased to follow the name of the option it was given for, e.g. `is not a component (got string)` or `names no registered field ('Typo')`

### descriptionId()

Return a consistent `id` for the field description element.

#### Parameters

- id: string - The id of the field

#### Returns

- string: The consistent id for the field description element from the given `id`

### dotNotationNameGenerator()

Generates dot-notation names for form fields. Multi-value fields are handled the same as single-value fields in dot notation.

#### Parameters

- path: FieldPathList - The path of field path units to use when generating the name
- idPrefix: string - The prefix to use at the start of the generated name
- [_isMultiValue]: boolean | undefined - Optional flag (unused in dot notation)

#### Returns

- string: The generated dot-notation name (e.g., `root.tasks.0.title`)

### englishStringTranslator()

Translates a `TranslatableString` value `stringToTranslate` into english.
When a `params` array is provided, each value in the array is used to replace any of the replaceable parameters in the `stringToTranslate` using the `%1`, `%2`, etc. replacement specifiers.

#### Parameters

- stringToTranslate: TranslatableString - The `TranslatableString` value to convert to english
- [params]: string[] - The optional list of replaceable parameter values to substitute to the english string

#### Returns

- string: The `stringToTranslate` itself with any replaceable parameter values substituted

### enumOptionsAutofocusIndex\<S extends StrictRJSFSchema = RJSFSchema>()

Gets the index of the option a `RadioWidget` or `CheckboxesWidget` focuses under `ui:autofocus`. A radio group passes its value, so focus lands on its checked option, where Tab into the group lands, rather than on an unchecked one that Space would check. Otherwise, or where `ui:enumDisabled` disables the checked option, it is the first option that list leaves enabled, since a disabled option can't take focus.

#### Parameters

- enumOptions: EnumOptionsType&lt;S>[] | undefined - The widget's options
- [enumDisabled]: EnumValue[] | undefined - The `ui:enumDisabled` list of enum values that should be rendered disabled
- [autofocus=false]: boolean - Whether the widget is to take focus as it mounts
- [checkedValue]: EnumOptionsType&lt;S>['value'] - A radio group's value, whose option takes focus where it is enabled

#### Returns

- number: The index of the option to focus, or -1 where the widget takes no focus or every option is disabled

### enumOptionsDeselectValue\<S extends StrictRJSFSchema = RJSFSchema>()

Removes the enum option value at the `valueIndex` from the currently `selected` (list of) value(s).
If `selected` is a list, then that list is updated to remove the enum option value with the `valueIndex` in `allEnumOptions`.
If it is a single value, then if the enum option value with the `valueIndex` in `allEnumOptions` matches `selected`, undefined is returned, otherwise the `selected` value is returned.

#### Parameters

- valueIndex: string | number - The index of the value to be removed from the selected list or single value
- [selected]: unknown - The current (list of) selected value(s)
- [allEnumOptions=[]]: EnumOptionsType&lt;S>[] - The list of all the known enumOptions

#### Returns

- unknown: The updated list, or the unchanged single selection. A matching single selection becomes `undefined`. Narrow the result before using it as a specific type.

### enumOptionsDomValues\<S extends StrictRJSFSchema = RJSFSchema>()

Encodes every option of `enumOptions` for its DOM value attribute, in a single pass over the list.
A widget reads an option's value at its position, and `enumOptionValueDecoder()` and `enumOptionSelectedValue()` encode against the same list, so they agree with it.
When `format` is `'indexed'` (the default), each option's value is its index as a string.
When `format` is `'realValue'`, primitive values are converted via `String()`.
Non-primitive values (objects, arrays) fall back to their index, prefixed with `__rjsf_index:`, since `String()` would produce `"[object Object]"`.
So do `null` and the empty string, since the empty string is the value of a select's empty placeholder.
The prefix keeps that index from sharing a value with a primitive option spelled as the same number, and a string that itself starts with the prefix is encoded as its index too, so it can't share a value with the option at the index it spells.
Options whose `String()` is the same, such as `1` and `'1'`, are each encoded as their index too, so every option keeps a DOM value of its own.
That includes options with the very same value, such as two `'US'` constants titled `USA` and `United States`, since options sharing a DOM value can't be told apart by any select, whether for picking one or showing which is selected; both still decode to the value they share, so a multiple widget that takes its selection from `enumOptionSelectedValue()` shows only the first of them as selected.
An `undefined` option is encoded as the empty string.

#### Parameters

- enumOptions: EnumOptionsType&lt;S>[] | undefined - The available enum options
- [format='indexed']: OptionValueFormat - How to encode the values for the DOM attribute: `'indexed'` for each option's index, `'realValue'` for the values themselves

#### Returns

- string[]: The DOM value attribute of each option, in the order of `enumOptions`

### enumOptionSelectedValue\<S extends StrictRJSFSchema = RJSFSchema, E = undefined>()

Computes the value to pass to a select element's `value` attribute.
When `format` is `'realValue'`, encodes form data values as `enumOptionsDomValues()` encodes the options' values.
A lone non-array value of a `multiple` selection is encoded as a one-item selection.
When `format` is `'indexed'` (the default), resolves to index-based values via `enumOptionsIndexForValue`.
Returns `emptyValue` when the current value is empty.

#### Parameters

- value: unknown - The current form data value
- enumOptions: EnumOptionsType&lt;S>[] | undefined - The available enum options
- multiple: boolean - Whether the select allows multiple selections
- [format='indexed']: OptionValueFormat - How option values are encoded on the DOM
- [emptyValue]: E - The value to return when the selection is empty

#### Returns

- string | string[] | E | undefined: The value to use for the select element's `value` attribute, a `string[]` when `multiple` and a `string` otherwise, or `emptyValue` (`undefined` when it is omitted)

### enumOptionsIndexForValue\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the index(es) of the options in `allEnumOptions` whose value(s) match the ones in `value`.
All the `enumOptions` are filtered based on whether they are a "selected" `value` and the index of each selected one is then stored in an array.
If `multiple` is true, that array is returned.
Otherwise the index of an option whose value is the whole `value` is returned, such as an array option's for an array `value`, falling back to the first element in that array.

#### Parameters

- value: unknown - The single value or list of values for which indexes are desired
- [allEnumOptions=[]]: EnumOptionsType&lt;S>[] - The list of all the known enumOptions
- [multiple=false]: boolean - Optional flag, if true will return a list of index, otherwise a single one

#### Returns

- string | string[] | undefined: A single string index for the first `value` in `allEnumOptions`, if not `multiple`. Otherwise, the list of indexes for (each of) the value(s) in `value`.

### enumOptionsIsDisabled()

Determines whether the option with the given `value` is one the `ui:enumDisabled` list disables.
Primitive values match strictly, an object or array value by deep equality, and an `enumDisabled` that isn't a list disables nothing.

#### Parameters

- value: unknown - The value of the enum option being checked
- [enumDisabled]: EnumValue[] | undefined - The `ui:enumDisabled` list of enum values that should be rendered disabled

#### Returns

- boolean: true if `enumDisabled` lists the `value`, false otherwise

### enumOptionsIsSelected\<S extends StrictRJSFSchema = RJSFSchema>()

Determines whether the given `value` is (one of) the `selected` value(s).
An array `selected` is read as a list of selections unless `multiple` is `false`, which a single-select widget passes so that an array is compared whole, as the selection of an option whose value is an array, e.g. the `[2]` of a `{ const: [2] }` constant.

#### Parameters

- value: unknown - The value being checked to see if it is selected
- selected: unknown - The current selected value or list of values
- [multiple]: boolean | undefined - Whether `selected` is a list of selections; when omitted, an array `selected` is one

#### Returns

- boolean: true if the `value` is the `selected` one, or one of them for a list of selections, false otherwise

### enumOptionsSelectValue\<S extends StrictRJSFSchema = RJSFSchema>()

Add the `value` to the list of `selected` values in the proper order as defined by `allEnumOptions`.
Values are compared by deep equality, so an object or array option finds its place whether or not `selected` holds the option's own instance.
A value already selected isn't added again, and a selected value that matches no option keeps its place after the ones that do.

#### Parameters

- valueIndex: string | number - The index of the value that should be selected
- selected: unknown[] - The current list of selected values
- [allEnumOptions=[]]: EnumOptionsType&lt;S>[] - The list of all the known enumOptions

#### Returns

- unknown[]: The updated list of selected enum values with `value` added to it in the proper location

### enumOptionsValueForIndex\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the value(s) from `allEnumOptions` at the index(es) provided by `valueIndex`.
If `valueIndex` is not an array AND the index is not valid for `allEnumOptions`, `emptyValue` is returned.
If `valueIndex` is an array, AND it contains an invalid index, the returned array will have the resulting undefined values filtered out, leaving only valid values or in the worst case, an empty array.

#### Parameters

- valueIndex: string | number | Array&lt;string | number> - The index(es) of the value(s) that should be returned
- [allEnumOptions=[]]: EnumOptionsType&lt;S>[] - The list of all the known enumOptions
- [emptyValue]: unknown - The value to return when the non-array `valueIndex` does not refer to a real option

#### Returns

- unknown: The selected option value, a list of selected values for an array of indexes, or `emptyValue` for an invalid single index. Narrow the result before using it as a specific type.

### enumOptionValueDecoder\<S extends StrictRJSFSchema = RJSFSchema>()

Decodes a string from a DOM value attribute back to a typed enum value.
When `format` is `'realValue'`, does a reverse lookup: finds the enum option that `enumOptionsDomValues()` encodes as the input string and returns the original typed value, including object, array and `null` values and options that share a `String()`, which are encoded as their prefixed index.
A bare index is not an option's position here, since it can't be told apart from a number option's own value; a widget holding a position resolves it with `enumOptionsValueForIndex()` instead.
When `format` is `'indexed'` (the default), uses index-based resolution via `enumOptionsValueForIndex`.

#### Parameters

- value: string | string[] - The string value(s) from the DOM
- enumOptions: EnumOptionsType&lt;S>[] | undefined - The available enum options
- [format='indexed']: OptionValueFormat - How the values were encoded on the DOM
- [emptyValue]: unknown - The value to return for empty/missing selections

#### Returns

- unknown: The original typed enum value(s)

### enumOptionValueLabel()

Returns the label for an enum option with no title of its own: its value, with a plain object or array spelled out as
JSON, since `String()` would label every one of them `[object Object]`. Any other value, such as a `Date` or a `Map`,
and any value nested in the JSON that JSON has no form for, such as a `BigInt` or a `RegExp`, is spelled the way
`String()` spells it, as RJSF's warnings spell it. A circular plain object or array falls back to `String()`, and a
value `String()` throws for is spelled as its type

#### Parameters

- value: unknown - The option's value

#### Returns

- string: The text to label the option with

### errorId()

Return a consistent `id` for the field error element.

#### Parameters

- id: string - The id of the field

#### Returns

- string: The consistent id for the field error element from the given `id`

### errorSchemaChild()

Returns the `value` under `key` when it is a child node of an `ErrorSchema`: a plain object, or an array holding the errors of an array field's items, which the walks of an `ErrorSchema` descend into.
An `__errors` array holds messages, not nodes, so a value under `__errors` is never a child.
Any other object, such as a class instance or a plain object made in another realm (an iframe, say), is not a supported node: its `__errors` still show on its field, but are not listed, do not block the submit and are not dropped with a field's raised errors.

#### Parameters

- key: string - The key the value sits under
- value: unknown - The value under `key`

#### Returns

- Record&lt;string, unknown> | unknown[] | undefined: `value` when the walks of an `ErrorSchema` descend into it, otherwise `undefined`

### examplesId()

Return a consistent `id` for the field examples element.

#### Parameters

- id: string - The id of the field

#### Returns

- string: The consistent id for the field examples element from the given `id`

### expandButtonId()

Return a consistent `id` for the expand button of a cyclic schema's expand controls

#### Parameters

- id: string - The id of the field whose cyclic schema can be expanded

#### Returns

- string: The consistent id for the expand button from the given `id`

### expandRefCycle\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the expansion of a field `retrieveSchema()` collapsed as a recursive `$ref`, flagging it with `RJSF_REF_CYCLE_KEY`: the schema to retrieve the field from, one level further, with its `$ref` path and the guard its children are checked against restarted at it, so its children collapse again at their next recurrence.
`CyclicSchemaField` expands a field the user expanded with it; a custom field rendering collapsed fields does the same.
A schema `retrieveSchema()` did not hand out is returned without the flag.

#### Parameters

- schema: S - The collapsed field's schema, as `retrieveSchema()` handed it out
- rootSchema: S - The root schema it was handed out for

#### Returns

- S: The schema to retrieve the expanded field from

### fallbackTypeSelectorId()

Return a consistent `id` for the type selector the fallback UI renders for a field of an unsupported type, numbered from the second on, so the type selector of a value that offers types of its own, such as an `anyOf` option listing several, has an id of its own

#### Parameters

- id: string - The id of the field
- [depth=1]: number - How many type selectors render `id`, this one included: 2 for the type selector of an option beneath its field's own, which takes `internalTypeSelector2`

#### Returns

- string: The consistent id for the type selector from the given `id` and `depth`

### fieldLabelId()

Return a consistent `id` for the label a theme's `FieldTemplate` renders above a field's control.
A widget that a `label htmlFor` cannot name — a group of controls, since the association reaches a single control rather than the element wrapping them — points `aria-labelledby` at this id, so its accessible name is the text the user actually sees.
A single control, including a `button` a picker opens from, is named by the label's `htmlFor` alone: an `aria-labelledby` pointing here outranks that association, so under a `FieldTemplate` that renders no label with this id it would leave the control named by its own contents, or by nothing at all.
Note that this cannot be [titleId()](#titleid), which `TitleFieldTemplate` already claims for the same field.

#### Parameters

- id: string - The id of the field

#### Returns

- string: The consistent id for that field's label element

#### Example

```ts
import { fieldLabelId } from '@rjsf/utils';

fieldLabelId('root_birthday'); // 'root_birthday__label'
```

### fieldPathEndsWithIndex()

Determines whether the last segment of `fieldPath` is an array index, i.e. whether the path addresses an array element.

#### Parameters

- fieldPath: FieldPath - The `FieldPath` to check

#### Returns

- boolean: True when the path addresses an array element, otherwise false

### fieldPathFromList()

Folds a `FieldPathList` into the `FieldPath` addressing the same field, the inverse of [`fieldPathToList()`](#fieldpathtolist).

#### Parameters

- fieldPathList: FieldPathList - The list of property names and array indexes to fold

#### Returns

- FieldPath: The `FieldPath` for `fieldPathList`

### fieldPathToId()

Derives the HTML `id` for `fieldPath` from the `idPrefix` and `idSeparator` in `globalFormOptions`, joining the prefix and every segment of the path with the separator.

Each property name is written so that the id is a CSS identifier as it stands, by the CSS Syntax 3 rules browsers ship, so `#${id}` selects the element with no escaping, holds no ASCII whitespace, holds no `__`, which [partId()](#partid) joins a field's id and the name of one of its parts with, and is no other name's id. A character is written as an escape, `-_` followed by the two uppercase hex digits of its code, when it is an ASCII character other than a letter, a digit, `-` or `_`, such as a space, `.`, `:`, `/`, `#`, `[` or `%`; when it is an `_` that begins or ends the name, stands next to another `_` or follows a `-`; or when it is a `-` that ends the name. An empty name is written `-_FF`. Every other character, an `_` or `-` inside a name such as `snake_case` or `kebab-case` and any non-ASCII letter included, is written as it is. The encoder writes `-_` nowhere else, so every `-_` starts an escape and two names never write the same id. The `idPrefix` and `idSeparator` are written as given, so each should hold only letters, digits, `-` and `_`, with no `__` in either or where they meet.

A property name holding the `idSeparator` still writes the id a path of several names would, as `a_b` and `a.b` both write `root_a_b`; choose an `idSeparator` no property name holds to tell those apart.

#### Parameters

- fieldPath: FieldPath - The `FieldPath` of the field
- globalFormOptions: GlobalFormOptions - The `GlobalFormOptions` used to get the `idPrefix` and `idSeparator`

#### Returns

- string: The id for the field

#### Example

```ts
import { fieldPathToId, toFieldPath } from '@rjsf/utils';

fieldPathToId(toFieldPath('Do you have any pets?'), { idPrefix: 'root', idSeparator: '_' }); // 'root_Do-_20you-_20have-_20any-_20pets-_3F'
fieldPathToId(toFieldPath('_id'), { idPrefix: 'root', idSeparator: '_' }); // 'root_-_5Fid'
fieldPathToId(toFieldPath('snake_case-name'), { idPrefix: 'root', idSeparator: '_' }); // 'root_snake_case-name'
```

### fieldPathToList()

Parses `fieldPath` back into its list of segments, with array indexes as numbers and property names unescaped.

#### Parameters

- fieldPath: FieldPath - The `FieldPath` to parse

#### Returns

- FieldPathList: The `FieldPathList` for `fieldPath`

### fieldPathToName()

Derives the HTML `name` for `fieldPath` using the `nameGenerator` in `globalFormOptions`, when one is provided.

#### Parameters

- fieldPath: FieldPath - The `FieldPath` of the field
- globalFormOptions: GlobalFormOptions - The `GlobalFormOptions` used to get the `nameGenerator` and `idPrefix`
- [isMultiValue]: boolean | undefined - Optional flag indicating this field accepts multiple values

#### Returns

- string | undefined: The name for the field, or undefined when no `nameGenerator` is configured or `fieldPath` is the root

### fieldShowsOwnErrors\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#fieldshowsownerrors}

Whether the field a widget renders shows errors of its own, for the error state of the label and description the widget draws for it: its plan's `errors.own`, the field's own errors as its `ui:hideError` leaves them, whoever draws them, as `SchemaField` marks the field's wrapper.
Unlike [hasWidgetErrors()](#haswidgeterrors), the control's state, it is off beneath an `anyOf`/`oneOf` option that hides its errors while the field above shows them.
For a widget rendered without a plan, the two agree, so it falls back to `hasWidgetErrors()`.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'rawErrors' | 'hideError' | 'presentation'> - The widget's `rawErrors`, `hideError` and `presentation`

#### Returns

- boolean: True when the field shows errors of its own

### flattenGroupedOptions\<S extends StrictRJSFSchema = RJSFSchema>()

Flattens the list returned by `groupEnumOptions()` back into a single list of options, in the same order they appear in that list: each group's options in place of the group, followed by any standalone options.
This is the order a widget's UI library needs when it manages its own selection or keyboard-navigation state over a flat list of items that has to stay in sync with what is actually rendered.

#### Parameters

- groupedOptions: GroupedEnumOptionsType&lt;S>[] - The list returned by `groupEnumOptions()`

#### Returns

- IndexedEnumOptionType&lt;S>[]: The options in `groupedOptions`, flattened to a single list

### formatChangeClears()

Says whether a field's `format` changing from `oldFormat` to `newFormat` clears `value`: the new one is `date`, `time`, `iso-time`, `date-time`, `datetime` or `iso-date-time`, and the value is a string its input can't show, which the form would submit without the user seeing it.
This is how `sanitizeDataForNewSchema()` and `Form` judge a property and an array item alike, except that `Form` keeps a string where the `uiSchema` names a `ui:widget` that shows it for the field, or a widget other than `hidden` for an array holding it, which renders the array whole, or a field of your own, named by `ui:field` or `$id`, renders the field or anything holding it, or where it can't tell which `uiSchema` renders the field. A date or time widget shows a string in its own syntax, an alternative one any string that parses as a date, and every other widget, or a date or time one whose input a text `inputType` makes a text box, any string. What an input shows is what core's does, so a theme's picker that shows more, or a field or widget registered under a stock name, such as `DateWidget`, is taken to show no more than that.
`Form` also reads the `format` the shown `anyOf`/`oneOf` option declares, which `sanitizeDataForNewSchema()` reads only for an array or object whose new schema drops its `type`.
A tuple position whose constraints are otherwise alike keeps its string, since dropping it would clear the array, and so does an item of a multi-select, which shows it.

#### Parameters

- oldFormat: unknown - The `format` a schema declared before the change, if any
- newFormat: unknown - The `format` it declares after the change, if any
- value: unknown - The value the field holds
- [newType]: StrictRJSFSchema['type'] - The `type` the schema declares after the change. A `type` list rendered as another of its types, as `['number', 'string']` is, has a text input, which a `format` doesn't change and which shows any string

#### Returns

- boolean: Whether the format change clears the value

### getAdditionalKeyAttributes\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getadditionalkeyattributes}

Gets the attributes a `WrapIfAdditionalTemplate` gives the key input of an `additionalProperties` entry while `keyNotAllowed` says the object forbids its key and its row shows errors: `aria-invalid`, and `aria-describedby` naming the row's errors.
The key is the one control the row of a key the object forbids has, so the message that it is not allowed describes it.
An allowed key's input stays unmarked while its row shows errors about its value.
The row shows errors while its `hasErrors` is set.
A custom `WrapIfAdditionalTemplate` spreads the result onto its free-text key input and passes it to `AdditionalPropertyKeySelect` as `errorAttributes`.

#### Parameters

- props: Pick&lt;WrapIfAdditionalTemplateProps&lt;T, S, F>, 'id' | 'keyNotAllowed' | 'hasErrors' | 'presentation'> - The `id`, `keyNotAllowed`, `hasErrors` and `presentation` of the `WrapIfAdditionalTemplate`

#### Returns

- Pick&lt;ControlAttributes, 'aria-describedby' | 'aria-invalid'>: The `aria-describedby` and `aria-invalid`, or neither when the key is allowed or the row shows no errors

### getAdditionalPropertySchema\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the schema an object says applies to a `key` its own `properties` don't name, so that everything that renders such a property, seeds it or decides whether it is allowed at all reads one answer rather than its own.
A key one `patternProperties` pattern matches is described by that pattern's subschema itself, and a key several match by all of them together, returned as an `allOf` for the caller to resolve into the one schema that describes it, the same object for every key the same patterns match; read either rather than change it; a `false` among them rejects the key whatever the others allow, since no value satisfies it.
A key no pattern matches is `additionalProperties`' to describe, `false` and `true` included.

An `unevaluatedProperties` answers for the key only where the object names no `additionalProperties` at all: the keys the `properties` and the `patternProperties` leave over are exactly the ones that go unevaluated, so that keyword is what then describes or rejects them.
Any `additionalProperties`, `true` and a schema alike, evaluates those keys itself, which leaves `unevaluatedProperties` nothing to say about them.
Either keyword spelled `undefined`, as a schema built by spreading tends to spell one, reads as absent the way a validator reads it, so neither hides what the other says.

#### Parameters

- schema: S - The object schema the `key` is a property of
- key: string - The property name whose schema is desired

#### Returns

- S | boolean: `false` for a key the object forbids, `true` for one it allows without describing, and otherwise the subschema describing it, whose `$ref`s are left for the caller to resolve

### getAdditionalPropertyType\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the type an additional property described by `subSchema` holds, or `undefined` for a schema that leaves the type to the value the property comes to hold.
It is what `retrieveSchema()` stubs such a property with and what `ObjectField` seeds a new one from, so the value the add button writes is one the field it renders can show.

The types come from [`getSchemaOwnTypes()`](#getschemaowntypes), so a schema that names its type says that one, a nullable `['integer', 'null']` resolves to the type a value of it can have, a typeless `enum` takes the type of its values — where `getSchemaType()` answers `string` for any of them, giving an `enum` of numbers a string it rejects — and a schema that only implies its type, `properties` implying `object`, says what every other reader of it renders it as.
The non-`null` type comes first, as it does for a nullable type: a value of it is one the field can show, where `null` leaves the user nothing to enter.

An `anyOf`/`oneOf` of options that agree on a type has that type whichever option is chosen, each option read by this same function so that an option's own typeless `enum` speaks for it too.
Options that disagree, or that name no type between them, say nothing here: choosing one is what would settle it, and a type one of them names alone would render a field for that type beside the options.

A schema whose options say nothing is read through its `allOf` entries, the first of them to name a type answering for the merge.
The schema is read as it stands: a `$ref` is not followed.
`retrieveSchema()` with `resolveAnyOfOrOneOfRefs` resolves a subschema and its options, which is how the form reads a key's subschema before asking this.

#### Parameters

- subSchema: S - The schema describing the additional property, from `additionalProperties`, a matching pattern or `unevaluatedProperties`

#### Returns

- string | undefined: The type the `subSchema` says the property holds, or undefined when only its value can say

### getArrayDescription\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getarraydescription}

Gets the description an array's template draws: the one its plan says the array draws itself, so an option repeating its field's description, which a field above draws, doesn't draw it again.
An array rendered without a plan draws its `ui:description` or schema `description`.

#### Parameters

- props: Pick&lt;ArrayFieldTemplateProps&lt;T, S, F>, 'schema' | 'uiSchema' | 'presentation'> - The template's `schema`, `uiSchema` and `presentation`

#### Returns

- string | undefined: The description the template draws, or undefined when it draws none

### getBaseInputProps\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getbaseinputprops}

Returns the props a `BaseInputTemplate` puts on its input: the ones derived from the schema and options, overridden by those [`callerInputProps()`](#callerinputprops) picks from the widget's props, and the translated `NumberInputTitle` or `IntegerInputTitle` `title` that names the derived numeric `pattern`, which is left out when the widget replaces that pattern. The widget's `multiple` is kept only for a `file` input and is undefined for any other, so it also overrides one spread from the template's other props: `ArrayField` passes it to whatever widget renders a multi-select, and the template can't tell that one from a `multiple` a widget means for an `email` input.

#### Parameters

- props: Pick&lt;BaseInputTemplateProps&lt;T, S, F>, 'schema' | 'type' | 'options' | 'accept' | 'inputMode' | 'multiple' | 'pattern'> & \{ registry: Pick&lt;Registry, 'translateString'> } - The props of the `BaseInputTemplate`
- [plainNativeInput=true]: boolean - Whether the theme renders a plain native `<input>` for a number, which then gets a text input with a numeric `inputMode` and `pattern`

#### Returns

- InputPropsType & \{ multiple?: boolean; title?: string }: The input props, with the `title` to put before them so a `title` the caller sets wins

### getByPath\<R = unknown>() {#getbypath}

Gets the value at `path` of `obj`, returning `defaultValue` when the resolved value is `undefined`.
A bare string `path` is a single literal key, not a dotted path; use [toPath()](#topath) to split a dotted path string into segments first.
Every segment must be an **own** property, matching [hasByPath()](#hasbypath), so the two can be used as a guard/read pair.
Inherited members are never resolved: `getByPath({}, 'toString')` returns `defaultValue` rather than `Function.prototype.toString`. For the plain form data and schemas RJSF navigates, an inherited member is never data, and the own-property rule also makes prototype internals such as `__proto__` unreachable unless they are genuine own data keys.

An empty segment list resolves to nothing, so `defaultValue` is returned rather than `obj` itself; this matches [hasByPath()](#hasbypath), which is `false` for an empty path.

The value at a runtime-computed path cannot be known statically, so `R` is the caller's declaration of the expected type (like `Map.get()`); it defaults to `unknown`, which forces narrowing when no type is given.

#### Parameters

- obj: unknown - The object to query
- path: ObjectPath - The single key or list of path segments at which to get the value
- [defaultValue]: R - The value returned when the resolved value is `undefined`

#### Returns

- R: The resolved value, otherwise `defaultValue`

#### Example

```ts
import { getByPath, toPath } from '@rjsf/utils';

getByPath({ a: { b: 1 } }, ['a', 'b']); // 1
getByPath({ 'a.b': 1 }, 'a.b'); // 1, a bare string is one literal key
getByPath({ a: { b: 1 } }, toPath('a.b')); // 1
getByPath({ a: {} }, ['a', 'missing'], 'fallback'); // 'fallback'
getByPath({}, 'toString', 'fallback'); // 'fallback', inherited members are not read
getByPath({ a: 1 }, [], 'fallback'); // 'fallback', an empty path resolves to nothing
```

### getChangedFields(a: unknown, b: unknown, deep?: boolean)

Compares two objects and returns the names of the fields that have changed.
This function iterates over each field of object `a`, using `_.isEqual` to compare the field value with the corresponding field value in object `b`.
If the values are different, the field name will be included in the returned array.
A key that is missing reads as one holding `undefined`, whichever object lacks it and at any depth, so a key that only gained or lost an `undefined` value has not changed.
So does an empty slot of an array.

When `deep` is true, a field holding a nested object or a same-length array is descended into and the dotted path of the deepest field that changed is returned instead of the name of the top-level field holding it.
A key in the path that is empty or holds a `.`, `[` or `]` is written in brackets and single quotes, as [`pathToProperty()`](#pathtoproperty) writes it, such as `['has.dot'].inner`, so [`propertyToPath()`](#propertytopath) reads the path back.

#### Parameters

- a: unknown - The first object, representing the original data to compare.
- b: unknown - The second object, representing the updated data to compare.
- [deep=false]: boolean - Optional flag that, when true, returns the dotted path of the deepest field that changed.

#### Returns

- string[] : An array of field names that have changed.

#### Example

```ts
import { getChangedFields } from '@rjsf/utils';

const a = { name: 'John', age: 30 };
const b = { name: 'John', age: 31 };
const changedFields = getChangedFields(a, b);
console.log(changedFields); // Output: ['age']
```

#### Example (deep)

```ts
import { getChangedFields } from '@rjsf/utils';

const a = { items: [{ qux: '', corge: '' }] };
const b = { items: [{ qux: 'a', corge: '' }] };
console.log(getChangedFields(a, b)); // Output: ['items']
console.log(getChangedFields(a, b, true)); // Output: ['items.0.qux']
```

### getCheckboxRequired\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getcheckboxrequired}

Gets how a checkbox is required.
The box is natively required only where the schema demands `true`, as [schemaRequiresTrueValue()](#schemarequirestruevalue) decides, since HTML5 constraint validation fails an unchecked required box.
Where the widget has a plan, its label is marked as its `required` prop says, which `SchemaField` sets from the plan and which takes in a box `ui:required` asks of that holds no value yet; RJSF's own check covers that box, and `aria-required` tells a screen reader of it.
Without a plan, the label is marked only where the box is natively required.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'schema' | 'required' | 'presentation'> - The widget's `schema`, `required` and `presentation`

#### Returns

- \{ trueValueRequired: boolean, marksRequired: boolean }: `trueValueRequired`, for the box's native `required`, and `marksRequired`, for its label's marker

### getConditionBranches\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the `then` and `else` of each `if` that `retrieveSchema()` resolved `retrieved` by, wherever the `if` is written: the branch merged in and the one left out alike.
It leaves out the `if` of a field that lists its own values, which a branch can only narrow, unless `skip` says otherwise.

#### Parameters

- retrieved: S - A schema `retrieveSchema()` returned
- [skip='listed']: 'listed' | 'noValue' | false - The fields whose `if`s to leave out: `'noValue'` also leaves out those that take neither branch while they have no data, as their `type` allows no object or array, and `false` leaves out none

#### Returns

- S[]: The branches as written, but without a `$ref` to a schema the root schema doesn't hold, which only the validator may have been given, or an empty list for any other schema

### getContainerAttributes()

Gets the attributes a container's template spreads onto the group around its title, description and contents, such as an array's or an object's `<fieldset>`, which has no control for its field's errors, description and help to describe: an `aria-labelledby` naming the group by the title the template draws, and an `aria-describedby` listing the ids of those parts that render.
It never carries `aria-invalid`, which ARIA doesn't allow on a `group`.
A template whose group isn't a `<fieldset>` also gives it `role="group"`, and, as a `<fieldset>` does, the field's `id`, which `focusOnFirstError` reads to keep a container's own error from moving focus into its fields.
The `aria-labelledby` names the element the title is drawn under, so a custom title template must draw it under [titleId()](#titleid) of the `id` it is given.

#### Parameters

- presentation: FieldPresentation | undefined - The plan of the container's field, if it has one
- id: string - The id of the container's field, which its title is drawn under
- [title]: string | undefined - The title the template draws, if any

#### Returns

- Pick&lt;ControlAttributes, 'aria-labelledby' | 'aria-describedby'>: The `aria-labelledby` and `aria-describedby`, each left out when there is nothing to say

### getControlAttributes()

Gets the ARIA attributes a widget spreads onto the focusable element that carries its `id`: the `aria-labelledby`, the `aria-label` a control whose label `ui:label: false` hides is named by, the `aria-describedby` and the `aria-invalid` its field's plan gives its control, followed in `aria-describedby` by the ids of the elements the widget renders to describe that control itself, such as its examples list, each once.
A widget rendered without a plan, as one a caller renders without a `SchemaField` above it, is described by the ids of its errors, description and help: [errorId()](#errorid), [descriptionId()](#descriptionid) and [helpId()](#helpid).
The plan's `required` is left to the widget's own `required` prop, which a widget may turn off, as `FileWidget` does once a file is chosen.
A control whose label the field handing the widget its plan draws itself, as the plan's `drawnByField` says, and which nothing else names, is named by the label's text through `aria-label`, since the widget draws no label to name it by. A field that draws a `<label for>` naming that control gives its own `aria-labelledby` in the `control.attributes` of the plan it hands down, since that `aria-label` would replace the label's name. A control the field renders itself takes the plan's `control.attributes`, which carry no such name, rather than these.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'presentation'> - The widget's `id` and `presentation`
- [ownDescribedBy=[]]: readonly string[] - The ids of the elements the widget renders to describe its control

#### Returns

- Omit&lt;ControlAttributes, 'required'>: The attributes to spread onto the control

#### Example

```tsx skip-check
import { examplesId, getControlAttributes } from '@rjsf/utils';

// In a widget that renders an examples list
<input id={id} {...getControlAttributes({ id, presentation }, hasExamples ? [examplesId(id)] : [])} />
```

### getControlDescribedBy()

Gets the `aria-describedby` a widget gives the focusable element that carries its `id`: the ids its field's plan describes its control by, followed by the ids of the elements the widget renders to describe that control itself, each once.
A widget rendered without a plan is described by the ids of its errors, description and help: [errorId()](#errorid), [descriptionId()](#descriptionid) and [helpId()](#helpid).
[getControlAttributes()](#getcontrolattributes) builds its `aria-describedby` from it; call this one where a widget needs only that attribute.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'presentation'> - The widget's `id` and `presentation`
- [ownDescribedBy=[]]: readonly string[] - The ids of the elements the widget renders to describe its control

#### Returns

- string | undefined: The `aria-describedby`, or undefined when nothing describes the control

### getControlFallbackName()

Gets the name a control takes where no label names it, for one that takes no name from what it displays, such as a combobox trigger, whose contents are its value: the field's label, else its `placeholder`, which is all an author has said about a field with no title, such as an array item, as a native input falls back to it for its name, and last the translated `prompt`.
A widget gives it as the control's `aria-label` where [isNamedByTemplateLabel()](#isnamedbytemplatelabel) says no label the template draws names the control, and its caller handed it no `aria-label` of its own.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'label' | 'placeholder' | 'registry'> - The widget's `label`, `placeholder` and `registry`
- [prompt=TranslatableString.SelectPlaceholder]: TranslatableString - The prompt a field with neither is named by

#### Returns

- string: The name

### getDateTimeLocalValue\<S extends StrictRJSFSchema = RJSFSchema>()

Computes whether a date-time field's `schema.format` is `iso-date-time`, and the `value` to use for display accordingly. When `isIsoDateTime`, a stored value that happens to carry a timezone offset (legal, since that format's timezone is optional) is stripped, so it displays as the naive wall-clock time it represents instead of being converted to another timezone by a date/time picker that parses the offset as real. A bare `YYYY-MM-DD` day reads as the start of that day. To be used by theme specific `DateTimeWidget` implementations.

A finite epoch number or a valid `Date` is an exact instant. It is converted to its UTC ISO string when `schema.format` requires an offset (`date-time`/`datetime`), to the day it names when `schema.format` is `date` and the instant is a UTC midnight, and to local wall-clock time for any other format. The `date` and local wall-clock results need a four-digit year the pickers can parse, so a year outside 1-9999 gives `undefined` there; the UTC ISO string keeps any year.

#### Parameters

- schema: S - The schema for the date-time field
- value: unknown - The current value of the field

#### Returns

- DateTimeLocalValueResult: The `DateTimeLocalValueResult` to be used within a `DateTimeWidget` implementation

### getDecimalSeparator(languages?: string | string[])

Determines the locale-specific decimal separator.
It uses the provided locale or the first locale in navigator.languages (if available) and falls back to "en".

#### Parameters

- languages?: string | string[] - Optional array of locales or a single locale string.

#### Returns

- string : The decimal separator character (typically '.' or ',').

#### Example

```ts
import { getDecimalSeparator } from '@rjsf/utils';

const separator = getDecimalSeparator('fr');
console.log(separator); // Output: ','
```

### getDeprecatedHandling\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getdeprecatedhandling}

Resolves how a field has to render a schema marked `deprecated`: `label` appends a deprecation marker to the label it hands its `FieldTemplate`, `disable` disables the field, and `hide` tells the `FieldTemplate` the field is hidden.
Returns `undefined` for a schema that is not deprecated, so a `ui:deprecatedHandling` on an undeprecated schema cannot hide or disable a field on its own, and a caller can treat the three modes as the only cases.
Under `label`, the decorated label is the field's own: under a plan, which a `Form` always builds, the `FieldTemplate` and the widget below it are both handed it. A field rendered without a plan, as by a custom field, hands its widget the undecorated label.
`SchemaField` calls this for every field, and a custom field rendering its own `FieldTemplate` should too, rather than read `uiOptions.deprecatedHandling` directly — which is how the `label` default gets missed, leaving a deprecated field undecorated.

#### Parameters

- schema: S - The schema of the field, whose `deprecated` keyword gates the whole resolution
- uiOptions: UIOptionsType&lt;T, S, F> - The resolved UI options of the field, read for a `deprecatedHandling` override

#### Returns

- 'hide' | 'disable' | 'label' | undefined: The handling to apply, or `undefined` when the schema is not deprecated

### getDescribedControlAttributes()

Gets the attributes that describe a control from the parts of its field's plan: `aria-describedby` listing the ids of the parts that render, and `aria-invalid` while the field shows errors.
[resolveFieldPresentation()](#resolvefieldpresentation) builds a control's attributes with it, and so can a caller planning a control the resolver didn't, such as an option selector named by an object's heading.

#### Parameters

- describedBy: readonly string[] - The ids of the parts describing the control, in order, each once
- errors: readonly string[] - The error messages the field shows

#### Returns

- Pick&lt;ControlAttributes, 'aria-describedby' | 'aria-invalid'>: The `aria-describedby` and `aria-invalid`, each left out when there is nothing to say

### getDiscriminatorFieldFromSchema\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the `discriminator.propertyName` when defined in the `schema` if it is a string. A warning is generated when it is not a string.
Returns `undefined` when a valid discriminator is not present.

#### Parameters

- schema: S - The schema from which the discriminator is potentially obtained

#### Returns

- string | undefined: The `discriminator.propertyName` if it exists in the schema, otherwise `undefined`

### getErrorsToDraw\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#geterrorstodraw}

Gets the error messages a widget, or an `ArrayFieldTemplate` or `ObjectFieldTemplate`, draws itself: the messages its field's plan shows, with `ui:hideError` applied, where the plan's `presentation.errors.by` is `'self'`, and none where they are drawn elsewhere, as by the `FieldTemplate` under `'template'`, below an `anyOf`/`oneOf` option by the field above, or by the field component handing it the plan, as the plan's `drawnByField` says.
For a component rendered without a plan, as one rendered outside `SchemaField` is, it falls back to the deprecated `rawErrors` while `hideError` is off.
Read it rather than `rawErrors`, and [hasWidgetErrors()](#haswidgeterrors) or a template's `hasErrors` prop for an error state.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'rawErrors' | 'hideError' | 'presentation'> - The component's `rawErrors`, `hideError` and `presentation`

#### Returns

- readonly string[]: The messages to draw

### getExampleSuggestions\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the suggestions a text input offers for `schema`: its `examples` and `default`, as the strings a user could pick from a `<datalist>`.
Examples and a default that share a `String()` are one suggestion, e.g. `["5432", 5432]` with a default of `5432` is the single suggestion `'5432'`.
A schema without `examples` has no suggestions, and neither has one whose examples and default are all `null`, `undefined`, objects or arrays.
A `BaseInputTemplate` sets its input's `list` and adds the examples id to its `aria-describedby` only when there are suggestions, since `SchemaExamples` renders no `<datalist>` otherwise, and passes them to `SchemaExamples` as its `suggestions` prop, so both read the same list.
The same schema object gets the same array back each time, which is frozen since every caller shares it.
The suggestions are read once per schema object, so `examples` or a `default` edited in place afterwards is not seen: pass a new schema object to change them.

#### Parameters

- schema: S - The schema whose `examples` and `default` are suggested

#### Returns

- readonly string[]: The distinct suggestions, in the order of `examples` followed by the `default`

### getFieldClassNames\<S extends StrictRJSFSchema = RJSFSchema>()

Builds the `classNames` string a `FieldTemplate` receives for a field: the `rjsf-field` marker every field carries, the `rjsf-field-<type>` class naming the type of the field `SchemaField` renders, `rjsf-field-error` while the field has errors to show, and finally whatever `ui:classNames` the field declares, appended last so it can override the rest.
The type class comes from `fieldType`, which `SchemaField` passes as the type of the field it renders, so a `textarea` on a `['null', 'number', 'string']` is `rjsf-field-string`. It defaults to [`getSchemaType()`](#getschematype), so a schema with no derivable type — a discriminated `oneOf`/`anyOf` of `$ref`s, say — is spelled `rjsf-field-undefined` rather than left without a type class, as it has been since 6.x.
That spelling is this function's to change, in one place for every field that calls it, so it is not one to key a CSS rule off; key off `rjsf-field`, which every field carries whatever its schema says.
`SchemaField` calls this for every field, and a custom field rendering its own `FieldTemplate` should too: a field that spells the list itself is the one field a `rjsf-field*` CSS rule stops reaching the next time the contract gains a class.

#### Parameters

- schema: S - The schema of the field, from which the type class is derived
- hasErrors: boolean - Whether the field has errors it is displaying, which adds the `rjsf-field-error` class
- [uiClassNames]: string | undefined - The optional `ui:classNames` the field declares, appended last
- [fieldType]: string | undefined - The type of the field rendered, where a `ui:widget` or a `ui:field` makes it another type than the one `getSchemaType()` resolves `schema` to

#### Returns

- string: The space-separated class list for the field

### getFieldDefault\<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the default the field `schema` describes takes before the defaults fill it out, given `fill`, what they hand it: its own `default`, the one its ancestors hand it and the `const` it takes, combined as `getDefaultFormState()` combines them, with the option it shows when it holds no data merged in, but not yet padded to `minItems` or filled in below.
It is a method of the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns, which supplies the `SchemaContext` and the root schema, and not a function `@rjsf/utils` exports.
It is what the field's fill hands its children, see [`childFillOf()`](#childfillofs-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype), and what a form fills out again under its uiSchema to tell a value its old defaults filled out.
A form's components ask `registry.schemaUtils.getFieldDefault(schema, fill)`, which passes the form's own `context`.

#### Parameters

- schema: S - The field's schema, already retrieved
- [fill={}]: FieldFill - What the defaults hand the field, see `FieldFill`

#### Returns

- unknown: The field's default, or `undefined` where it has none

### getFieldLabel\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getfieldlabel}

Computes the label of a field: the label its `FieldTemplate` shows, and the one its field component hands its widget, so the two can't disagree.
The label is the first non-empty one of the `ui:title`, the unresolved schema's `title` (the one beside a `$ref`), the resolved schema's `title`, the `title` prop and the property name, so an empty `title` falls through to the name.
The schema's `title` comes before the `title` prop, as in the label the `FieldTemplate` shows, so an array item whose `items` schema has a `title` is labelled by it rather than by the numbered title (`Tags-1`) `ArrayField` hands each item.
An `additionalProperties` entry is labelled by its key.
A deprecated field's label is decorated with the `DeprecatedLabel` marker under the `label` [deprecated handling](#getdeprecatedhandling), but only a label there is: a field with no title and no name, such as the root or an item of an array that has no name or title of its own, stays unlabelled.

#### Parameters

- schema: S - The resolved schema of the field
- uiOptions: UIOptionsType&lt;T, S, F> - The resolved UI options of the field, read for `title` and `deprecatedHandling`
- translateString: Registry&lt;T, S, F>['translateString'] - The registry's `translateString`, which decorates a deprecated field's label
- [sources=\{}]: FieldLabelSources&lt;S> - The other sources the label can come from: `name`, `title` and `unresolvedSchema`

#### Returns

- string: The label, or `''` when the field has none

### getFieldTitle\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getfieldtitle}

Returns the title the form labels the field at the data `path` with: its `ui:title`, then the `title` of its schema as its parent declares it, then the `title` of that schema retrieved for its data, as [`getFieldLabel()`](#getfieldlabel) reads them, without a deprecated field's marker.
The schema and uiSchema are walked as the form renders the data, each level retrieved for its data, so a `$ref`, an `allOf` and the `if`/`then` the data meets are merged in, each level's uiSchema takes the `ui:definitions` entry its schema's `$ref` names, as `resolveUiSchema()` merges it, an `anyOf`/`oneOf` field's keys are read from the option shown for its data, under its `uiSchema.anyOf`/`oneOf` entry, the option's own `ui:definitions` entry merged in, and an array item's from `items`, under the option's entry when an option renders the array, a function-form `items` called with the item's data and index.
An item with no title of its own takes the one `ArrayField` hands it, the array's schema `title` and the item's position, as `Tags-1`.
An extra key the form renders through `additionalProperties` or `patternProperties` is labelled by its key, so it has no title, nor has an item of an array labelled by its key alone, nor a root the form renders as an object or an array, whose title heads the form's fields rather than labelling one, nor a field behind a `$ref` `retrieveSchema()` can't resolve.
A root the form renders as one field, such as a string, a number, a boolean, a multi-select or one select of whole objects, is labelled with its title like any other field.
The title follows the `customMergeAllOf`, `additionalPropertiesWhenAbsent` and `widgets` of the `context`, reads an `anyOf`/`oneOf` field under the option its data matches best, the first of two it matches equally, and calls a function-form `items` with no `formContext`, so one that throws without it gives no title, and logs nothing, since the form reports one that throws in it.
A validator called outside a form names its errors' fields this way with a `context` holding none of the form's settings, but for the `customMergeAllOf` a precompiled validator was created with.
A `Form` hands its validator the titles read with its own settings, its `formContext` and the option each field shows, so an error's title is the label the form shows.
Both read the fields of one validation's errors with [`createFieldTitleLookup()`](#createfieldtitlelookup), which reads them as this does.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` of the form
- rootSchema: S - The form's root schema
- path: string[] - The data path of the field, such as `['arr', '0', 'name']`
- [formData]: T - The form's data, which picks the branches and options the form renders
- [uiSchema]: UiSchema&lt;T, S, F> - The form's uiSchema

#### Returns

- string | undefined: The field's title, or `undefined` when the form labels it with none or renders no field at the path

### getFieldTypeForUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getfieldtypeforuischema}

Gets the type of the field `SchemaField` renders a schema by, as [getFieldTypeForWidget()](#getfieldtypeforwidget) does for the field's own `ui:widget` in its `uiSchema`.

#### Parameters

- schema: S - The schema for the field
- [uiSchema]: UiSchema&lt;T, S, F> - The uiSchema for the field
- [registeredWidgets]: Readonly&lt;Record&lt;string, unknown>> - The form's registered widgets
- [formData]: unknown - The field's value

#### Returns

- string | undefined: The type of the field that renders the field's own widget

### getFieldTypeForWidget\<S extends StrictRJSFSchema = RJSFSchema>() {#getfieldtypeforwidget}

Gets the type of the field `SchemaField` renders a schema with its `ui:widget` by. For a `type` list naming several non-null types, that is the type [getWidgetType()](#getwidgettype) picks for a named widget, so a `textarea` on a `['null', 'boolean', 'string']` is the `string` one. A `format` picks no other type's field, as it constrains only the list's string member, so an `email` on a `['number', 'string']` stays a `number`. A select over such a list is the type [getSelectFieldType()](#getselectfieldtype) gives its `type` list, as `SchemaField` renders it through that field whatever the widget. A widget the form registers under a built-in alias is the form's own, so `widgets={{ textarea: MyWidget }}` picks no other type, though replacing `TextareaWidget` still does. A list resolving to `object` or `array` keeps that type's field while its value is an object or array, as a scalar widget would show it as `[object Object]`, and a multi-select always keeps it. Otherwise it is the type `getSchemaType()` resolves. `SchemaField` renders the field of that type, and `getDisplayLabel()`, `getDefaultFormState()` and `FallbackField`'s type selector follow it, so the label, the defaults and the selected type of a field are those of the field on screen.

#### Parameters

- schema: S - The schema for the field
- widget: unknown - The `ui:widget` for the field, if any
- [registeredWidgets]: Readonly&lt;Record&lt;string, unknown>> - The form's registered widgets
- [formData]: unknown - The field's value

#### Returns

- string | undefined: The type of the field that renders the widget

### getFilledDefault\<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the value `getDefaultFormState()` fills the field `schema` describes with when the field holds no data, given `fill`, what the defaults hand it, see `FieldFill`.
It is a method of the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns, which supplies the `SchemaContext` and the root schema, and not a function `@rjsf/utils` exports.
It is the fill's own value, so it follows every rule of the fill: an ancestor's `const` over the field's own `default`, `nestedDefaultsPrecedence` between two `default`s, the `anyOf`/`oneOf` option the field shows when it holds no data, the defaults its own properties and items declare, a `minItems` fill, and what `allOf`, `if` and `dependencies` give it under the context's settings.
A schema `retrieveSchema()` handed out is filled as it reads, with the conditions, `dependencies` and options it merged for the data it was retrieved for.
A property, see `FieldFill.isProperty`, is filled only where `emptyObjectFields` lets the defaults write it there: none is under `'skipDefaults'`, and under `'populateRequiredDefaults'` only one whose object is required, or that is required itself where its object is the root, and a value other than an object only where it is required as well.
What the fill only computes for a field no `default` reaches, such as the `false` of a required boolean, an empty object or array, or a `minItems` fill, is no default, so `undefined` is returned for it: a value is the field's default only where the fill reports that a `default` reached it, one the field declares, one an ancestor declared and hands it, or the value an ancestor's `const` gives it, at the field or below it. A `default` in an `anyOf`/`oneOf` option, a `then`/`else` or a `dependencies` entry the fill didn't take reaches nothing.
A field whose fill [`childFillOf()`](#childfillofs-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) made is read off its parent's fill wherever its subschema decides nothing from data, with no `if`, `dependencies` or `anyOf`/`oneOf` it reaches through its `$ref`s and `allOf`, so one fill of the root serves every field below it that decides nothing from data.
A form's components ask `registry.schemaUtils.getFilledDefault(schema, fill)`, which passes the form's own `context`.

#### Parameters

- schema: S - The field's schema, already retrieved
- [fill={}]: FieldFill - What the defaults hand the field, see `FieldFill`

#### Returns

- unknown: The value the field is filled with, or `undefined` where there is none

### getFreePropertyNames\<T = unknown, S extends StrictRJSFSchema = RJSFSchema>()

Returns the names `schema.propertyNames.enum` allows that nothing has taken yet, in the order the `enum` lists them.
A name `schema.properties` declares is taken however empty its value is, since adding under it would write into that declared property rather than create an additional one.
A name `formData` holds is taken whether or not `retrieveSchema()` has stubbed it in among the properties.
An entry that is not a string names nothing a property key could equal, so it is dropped rather than offered as a name no validator would accept.
An `undefined` return means the schema enumerates nothing at all, which is what tells "any name goes" apart from "no name is left to take" — the empty array.
An `enum` that is empty, or that lists only non-strings, allows no key whatsoever and so reads as the latter.
A `propertyNames` written as a `$ref` reads as the former, since resolving one needs a `schemaUtils` this has no access to; resolve it before calling if that matters.

#### Parameters

- schema: S - The schema whose `propertyNames.enum` names the property may take
- [formData]: T | undefined - The form data whose keys count as taken alongside the schema's own properties
- [keepName]: string | undefined - A name to count as free even when taken, the current key of a property being renamed

#### Returns

- string[] | undefined: The allowed names nothing has taken, or undefined when the schema enumerates none

### getGroupAttributes\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getgroupattributes}

Gets the ARIA attributes a widget rendering a group of controls, such as radios or checkboxes, spreads onto the group's wrapper and onto each control in it.
A label's `for` reaches a single control rather than the element wrapping a group, so the wrapper takes the `aria-labelledby` its field's plan gives the control, or the `aria-label` it gives one whose label `ui:label: false` hides, and each control the `aria-describedby` [getControlAttributes()](#getcontrolattributes) gives it.
`aria-invalid` goes where ARIA supports it: on a `radiogroup` rather than on its radios, and on each control of a `group`, such as its checkboxes, rather than on the group.
The wrapper takes the `role` as well, so `aria-invalid` always lands on the role it was placed for; spread `group` rather than setting the role separately.
A widget that draws its own label for the group, as in a theme whose widgets draw their label, passes that label's id, and the group is named by it where the plan names the group by no other label.
Under a plan the id is taken only where the plan gives the widget the label, so a widget can pass it whether or not it draws one; without a plan the caller is trusted.
A `radiogroup` no label names, such as an untitled field's or option selector's, is named as an untitled select is, by its `label`, its `placeholder` or `TranslatableString.RadioGroupName` ("Choose an option"), where the widget passes its `registry` to translate with.
A group of stars, such as `RatingWidget`'s, passes none, since its stars name the choices alone.
A required `group` whose widget passes the `registry`, as a group of checkboxes does, says so in its name, as `TranslatableString.RequiredGroupCue` ("required"), since `group` takes no `aria-required` and a checkbox's would say every box has to be checked ([#5573](https://github.com/rjsf-team/react-jsonschema-form/issues/5573)). A group a label names adds `requiredCue` to that `aria-labelledby`, whatever draws the label and its marker, so the widget renders `{requiredCue && <span {...requiredCue} />}` inside the group; one named by `aria-label` takes the text there. A group of an alt-date's parts passes none, as its parts are required themselves.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'presentation'> & Partial&lt;Pick&lt;WidgetProps&lt;T, S, F>, 'label' | 'placeholder' | 'registry'>> - The widget's `id` and `presentation`, for a group of radios its `label` and `placeholder`, and for one of radios or checkboxes its `registry`
- role: GroupRole - The role of the group's wrapper, `'radiogroup'` for radios and `'group'` for anything else
- [drawnLabelId]: string | undefined - The id of the label the widget draws for the group itself, where it draws one

#### Returns

- \{ group: Pick&lt;ControlAttributes, 'aria-labelledby' | 'aria-label' | 'aria-invalid'> & \{ role: GroupRole }, option: Omit&lt;ControlAttributes, 'aria-labelledby' | 'aria-label' | 'required'>, requiredCue?: \{ id: string, hidden: true, children: string } }: `group`, the `role` and attributes for the group's wrapper, `option`, those for each control in it, and `requiredCue`, the props of the hidden `<span>` a required group's name points at, where it does

#### Example

```tsx skip-check
import { getGroupAttributes } from '@rjsf/utils';

const { group, option } = getGroupAttributes({ id, presentation, label, placeholder, registry }, 'radiogroup');
return (
  <div id={id} {...group}>
    {enumOptions.map((opt, i) => (
      <input key={i} type='radio' id={optionId(id, i)} {...option} />
    ))}
  </div>
);
```

A widget that draws its own label for the group draws it with no `for`, which can't name the group's wrapper, under the id it passes; [getGroupLabelling()](#getgrouplabelling) builds both.

### getGroupLabelling\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getgrouplabelling}

Gets what a widget rendering a group of controls, such as radios or checkboxes, needs to draw its own label for the group and to label the group by it: whether it draws one, the id of the field's label from [getLabelId()](#getlabelid), which it draws it under, and the attributes [getGroupAttributes()](#getgroupattributes) gives the group and each control in it, given that label's id where the widget draws one.
The label is drawn with no `for`, which can't name the group's wrapper, so the group points `aria-labelledby` at it instead, where its field's plan names the group by no other label.
A widget draws the label where [widgetDrawsLabel()](#widgetdrawslabel) says it does and it has text, so a group whose label is hidden is named by its text through the `aria-label` the plan gives it, and a `radiogroup` with no label by the `aria-label` [getGroupAttributes()](#getgroupattributes) gives it, given the `registry`, rather than either being named by a label that isn't drawn.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'label' | 'hideLabel' | 'presentation'> & Partial&lt;Pick&lt;WidgetProps&lt;T, S, F>, 'placeholder' | 'registry'>> - The widget's `id`, `label`, `hideLabel` and `presentation`, for a group of radios its `placeholder`, and for one of radios or checkboxes its `registry`
- role: GroupRole - The role of the group's wrapper, `'radiogroup'` for radios and `'group'` for anything else

#### Returns

- \{ drawsLabel: boolean, labelId: string, group, option, requiredCue? }: whether the widget draws the label and the id of the field's label, which a widget leaving the label to its template can still hand its own label slot, the `group` and `option` attributes [getGroupAttributes()](#getgroupattributes) returns, and `requiredCue`, the props of the hidden `<span>` a required group's name points at, where it does

#### Example

```tsx skip-check
import { getGroupLabelling } from '@rjsf/utils';

const { drawsLabel, labelId, group, option } = getGroupLabelling(props, 'radiogroup');
return (
  <>
    {drawsLabel && <label id={labelId}>{label}</label>}
    <div id={id} {...group}>
      {enumOptions.map((opt, i) => (
        <input key={i} type='radio' id={optionId(id, i)} {...option} />
      ))}
    </div>
  </>
);
```

### getInheritedOptionUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the uiSchema the field of an `anyOf`/`oneOf` option renders with, as far as the field's uiSchema decides it.
An option with no entry of its own renders with the field's uiSchema, without the field's `keyword` list, as [`withoutFieldOptions()`](#withoutfieldoptionst--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) gives it.
An option with an entry renders with it, as [`getRenderedOptionUiSchema()`](#getrenderedoptionuischema) gives it, and takes the field's `ui:required` where it leaves its own unset, so an option offering options of its own hands it on to them in turn.
`MultiSchemaField` and [`getUiRequiredErrorSchema()`](#getuirequirederrorschemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) both read the option's uiSchema through it, so a field marked required at any depth of options is required on submit too.

#### Parameters

- schema: S - The schema of the field offering the options
- option: S | null | undefined - The option shown, with its own `$ref` resolved, if one is
- uiSchema: UiSchema&lt;T, S, F> | undefined - The field's uiSchema
- optionUiSchema: UiSchema&lt;T, S, F> | undefined - The uiSchema `selectOptionUiSchema()` or `getOptionUiSchema()` picked for the option
- keyword: 'oneOf' | 'anyOf' - Which of `oneOf`/`anyOf` the field offers its options under

#### Returns

- UiSchema&lt;T, S, F> | undefined: The uiSchema the option's field renders with

### getItemSchema\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the schema an array schema declares for its item at `index`: the `prefixItems` or tuple `items` entry there, and past them its `items`, or the `additionalItems` beside a tuple.
A tuple declaring neither of those leaves the items past it unevaluated, so its `unevaluatedItems` is what describes them, and is returned for them.
A position it declares nothing at, or something other than a schema at, constrains nothing and is `true`, as is one under an array `items` beside `prefixItems`, which mixes the two ways of writing a tuple.
`sanitizeDataForNewSchema()` and `Form`'s sanitize of a schema change read an array's items position by position through it.

#### Parameters

- schema: S - The array schema
- index: number - The index of the item

#### Returns

- S | boolean: The item's schema, as written: a schema, `true` where nothing constrains it, or `false` where no item is allowed there

### getItemsUiSchemaKey\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the uiSchema key the array item at `index` reads its uiSchema from, mirroring the schema keyword that describes it, as `ArrayField` renders the item: `prefixItems` for a position of a `prefixItems` tuple, `items` past it, and for a tuple `items`, `items` at its positions and `additionalItems` past them.
The items past a tuple read the same key where an `unevaluatedItems` describes them.
An array that is no tuple, as [`isTupleSchema()`](#istupleschemas-extends-strictrjsfschema--rjsfschema) reads it, reads `items` for every item.

#### Parameters

- schema: S - The array schema
- index: number - The index of the item

#### Returns

- `'items'` | `'prefixItems'` | `'additionalItems'`: The uiSchema key holding the item's uiSchema

### getItemUiSchemaForItem\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the `uiSchema` that applies to the array item at `index`, given that item's own form data.
Unlike `getStaticItemsUiSchema()`, which is used where only the tuple position is known, this also resolves the function form of `uiSchema.items`, calling it with `item`, `index` and `formContext` exactly as `ArrayField` does while rendering.
A function that returns `null` gives `undefined`, as one returning `undefined` does, so the item takes its default UI.
If the function throws, the error is logged through [`logOnce()`](#logonce) and `undefined` is returned, so the caller proceeds without that item's uiSchema, matching what `ArrayField` renders in that case.

#### Parameters

- uiSchema: UiSchema&lt;T, S, F> | undefined - The parent (array) uiSchema, if any
- item: ArrayElement&lt;T> | undefined - The item's own form data, or `undefined` for an item that has none, as a multi-select has no one item
- index: number - The tuple position `uiSchema.items` should apply to, when it is given as an array or a function
- [formContext]: F - The formContext to pass to the function form of `uiSchema.items`
- [arrayFieldPath]: FieldPath - The `FieldPath` of the array the item belongs to, used to name the item in the error logged when the function throws, so two arrays whose functions fail the same way at the same index are reported separately. A caller with no path to give, such as a custom `ArrayField`, can omit it, and the error names the index alone rather than a path the caller never supplied
- [schema]: S - The array schema, which picks the uiSchema key the item reads, as [`getItemsUiSchemaKey()`](#getitemsuischemakeys-extends-strictrjsfschema--rjsfschema) names it. Only an item read from `uiSchema.items` resolves its function form; without a schema, every item reads `uiSchema.items`

#### Returns

- UiSchema&lt;T, S, F> | undefined: The uiSchema for the item at `index`, or undefined

### getLabelId\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getlabelid}

Gets the id of a field's label, for a widget or template that draws it or names a control by it: the id the field's plan gives the label, whoever draws it, which is `${id}__optionLabel`, numbered `__optionLabel2` and so on further down, beneath a label a field above draws under `fieldLabelId(id)`, or [fieldLabelId()](#fieldlabelid) for one rendered without a plan.
A widget that draws its own label draws it under this id, so the label and the `aria-labelledby` its plan points at the label agree.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'presentation'> - The widget's or template's `id` and `presentation`

#### Returns

- string: The id of the field's label

### getListedOptions\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Reads the constant options of `base` and whether each is listed: whether `written`, resolved with that option as its value, still offers it.
A select offers each option the branch its own value takes allows, rather than those of the branch the current value takes.
It lists every option the validator accepts, except an object or array option a `const` holding an ajv `$data` reference names, which it reads as a literal constant.
It reads only `const`, `enum`, `not`, an `anyOf`/`oneOf` of constants, a lone `$ref` and a `false` branch, so an option another keyword, such as `pattern` or `minLength`, or a `const` holding a `$data` reference rejects is still listed.
Build `uiSchema` as core's select does, since `optionsList()` reads each option's entry by its position: resolve the field's uiSchema with [`resolveUiSchema()`](#resolveuischemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype), order its option entries against `base` with [`renderedOptionsUiSchema()`](#renderedoptionsuischemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype), then merge the `ui:definitions` entries of the options `resolveUiSchema()` didn't reach with [`mergeOptionDefinitions()`](#mergeoptiondefinitionst--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype).
An option that isn't listed can still be the value the field holds, so keep offering the option of any value the field holds, as core's select does, so the user can see and change it.

#### Parameters

- written: S - The schema as written, before its conditions are resolved for any value
- base: S - `written` resolved with no data, or without its `if`, which the options are read from
- uiSchema: UiSchema&lt;T, S, F> - The uiSchema labelling the options, its entries ordered against `base`
- schemaUtils: Pick&lt;SchemaUtilsType&lt;T, S, F>, 'getRootSchema' | 'retrieveSchema'> - The `SchemaUtils` that resolves `written` for each option's value

#### Returns

- \{ option: EnumOptionsType&lt;S>, listed: boolean }[] | undefined: Each option with whether it is listed, or `undefined` when `base` offers no constants

### getMatchingPatternProperties\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the subset of a schema's `patternProperties` specifications whose patterns match the given `key`.

#### Parameters

- schema: S - The schema whose `patternProperties` are to be filtered
- key: string - The key to match against the `patternProperties` specifications

#### Returns

- Required&lt;S['patternProperties']>: The subset of `patternProperties` specifications that match the given `key`

### getOpenPrefixLength\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the number of positions of an array schema's tuple an item can be held at: its [`getPrefixLength()`](#getprefixlengths-extends-strictrjsfschema--rjsfschema), cut short at its first `false` position, at and past which no item is allowed.
`ArrayField` renders a field for each of these positions, and offers Add for no item past a `false` one.

#### Parameters

- schema: S - The array schema

#### Returns

- number: The number of positions before the first `false` one, or the length of the tuple where it has none

### getOptionalDataControlsType\<S extends StrictRJSFSchema = RJSFSchema>() {#getoptionaldatacontrolstype}

Returns the type of the field that the Optional Data Controls UI is rendered for. An `anyOf`/`oneOf` schema's type is read from its options as they render, from its `anyOf` when it carries both keywords, as `getXxxOfKey()` decides: an option written as a `$ref` is resolved against `rootSchema`, and an option naming or implying no type of its own takes the schema's, as `getRenderedOptionSchema()` passes it on. The type is the one the options agree on, the unique list of them when they name several, a `null` option counted among them so that such a list keeps the selector the `null` branch is reached through, and `undefined` when they name none. Otherwise, including for an empty `anyOf: []`/`oneOf: []`, it is the schema's own type.
`shouldRenderOptionalField()` decides whether to render the controls from this type, `getUiRequiredErrorSchema()` reads it to tell which fields are hidden behind the controls, and `OptionalDataControlsField` uses it to pick the empty value it adds, so they always agree.

#### Parameters

- schema: S - The schema for the field
- rootSchema: S - The root schema an option written as a `$ref` names its definition in

#### Returns

- string | string[] | undefined: The type of the field, the list of its `anyOf`/`oneOf` options' types when they name several, or `undefined` when neither names one

### getOptionSelectorSchema\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the schema of the selector property of an `anyOf`/`oneOf` option, the one the options are told apart by, as it is read for the value, title and type that tell them apart.
An option hands its properties out as written, so a selector written as a `$ref` is retrieved by `retrieve`; one written in place is read as it stands.
Only an own property counts, so a selector named `__proto__` that the option doesn't declare gives `undefined` rather than `Object.prototype`.
`findSelectedOptionInXxxOf()` reads a discriminator this way, and `LayoutMultiSchemaField` its selector, so with a `discriminator`, the option one selects is the one the other lists.

#### Parameters

- option: S - The option, retrieved for the field's data
- selectorField: string - The name of the selector property
- retrieve: (selector: S) => S - Retrieves a selector written as a `$ref`, such as `(selector) => schemaUtils.retrieveSchema(selector, selectorData)`

#### Returns

- S | undefined: The selector's schema, or `undefined` where the option declares no schema for it

### getOptionSelectorValue\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the value an `anyOf`/`oneOf` option's selector pins the option to, which its selector widget offers it by and writes on a pick: the selector's `default`, else its `const`, else the only entry of its `enum`.
A selector holding none of these, or an `enum` of several entries, pins no value, so the widget offers its options by index.

#### Parameters

- selector: S | undefined - The selector's schema, see [getOptionSelectorSchema()](#getoptionselectorschemas-extends-strictrjsfschema--rjsfschema)

#### Returns

- unknown: The value the selector pins, or `undefined` where it pins none

### getOptionUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the uiSchema for the `oneOf`/`anyOf` option at `index`, resolved the way `AnyOfField` resolves it: `uiSchema[keyword][index]` when that keyword's uiSchema is declared as an array holding an entry at `index`, falling back to `uiSchema` itself otherwise.
Once a branch declares its own array-form uiSchema for `keyword`, a plain per-key entry on the parent uiSchema, say `uiSchema.thing.a`, is never consulted for that branch's own fields.
Using this everywhere an option is resolved, rather than only where one is rendered, is what keeps the rest of the library agreeing with what the user sees.

#### Parameters

- uiSchema: UiSchema&lt;T, S, F> | undefined - The parent uiSchema, if any
- keyword: typeof ONE_OF_KEY | typeof ANY_OF_KEY - Which of `oneOf`/`anyOf` `index` selects into
- index: number - The index of the selected option within `schema[keyword]`

#### Returns

- UiSchema&lt;T, S, F> | undefined: The uiSchema to use for the selected option's own fields

### getOptionValueFormat()

Resolves the effective `optionValueFormat` for enum-backed widgets.
Provides a single source of truth for the default DOM encoding format (`'indexed'`) used by `SelectWidget`, `RadioWidget`, and `CheckboxesWidget`.
Widgets should call this helper once and pass the result to `enumOptionsDomValues`, `enumOptionValueDecoder`, and `enumOptionSelectedValue` rather than reading `options.optionValueFormat` directly.

#### Parameters

- [options]: \{ optionValueFormat?: OptionValueFormat } | undefined - The widget options (typically from the `options` prop, already resolved from `ui:options` and `ui:globalOptions`)

#### Returns

- OptionValueFormat: The resolved `OptionValueFormat`, defaulting to `'indexed'` when not set

### getPrefixLength\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the number of items an array schema describes by position, through `prefixItems` or a tuple `items`.

#### Parameters

- schema: S - The array schema

#### Returns

- number: The length of its `prefixItems` or tuple `items`, or 0 where it declares neither

### getPresentationDeclaration\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getpresentationdeclaration}

Gets which parts of a field (its label, description, errors and help) its template draws and which the components rendering it draw themselves, from the form's merged [`ThemePresentation`](#types), by the key each component is registered under.
It reads the field component `SchemaField` resolved and the widget its caller says that field renders, and never throws for a widget that is neither registered nor an alias.

A field component's declaration is the merged `fields` entry for its key over the field default: the merged `fieldDefault` over drawing its own label and description and leaving its errors and help to the template. So a component gets the same answer however `SchemaField` chose it, by the schema's type, a `ui:field` or a `$id`; one no key named, or named by a key that declares nothing, takes the declaration of the first key it is registered under that declares it.
A field that renders its value with a single widget declares `WIDGET_FIELD_PRESENTATION` to leave its parts to that widget.
A widget's declaration is the merged `widgets` entry for its key, beneath which [mergeThemePresentation()](#mergethemepresentation) layered each layer's `default`, or the merged `default` for a key no layer declares.
An alias is looked up by the key it stands for, and a widget given as a component by the first key it is registered under that declares it, or by the `default` alone when none does.
A part a field leaves to its widget, with no widget given, falls back to the field default, so a field such as `ArrayField` that renders a single widget only for a multi-select draws its own heading otherwise.
A field that leaves its label to the widget it renders takes that widget's `labelledBy`, or else its own entry's, but never the `fieldDefault`'s. A field that keeps its label takes its own entry's, or else that of the widget it renders, which knows whether a `for` can name its control, as a group of radios can't, or else the `fieldDefault`'s. A widget's `labelledBy` includes the theme's `default`, so a `default.labelledBy` beats a `fieldDefault.labelledBy` there.
`uncheckedIsFalse` is the widget's when the field renders one, since it describes the control, or else the field's own entry's, and is left out where nothing declares it.
A label the component draws takes the `labelPlacement` of the declaration that settled it on `'self'`: the widget's when the field leaves its label to one, or else the field's. It is left out where nothing declares it or the template draws the label.
A part nothing declares is drawn by the template. A widget that can't be resolved, such as a name that is neither registered nor an alias, gets whatever is declared for it.

#### Parameters

- source: PresentationSource&lt;T, S, F> - The registry's `fields` and `widgets`, and the `presentation` [mergeThemePresentation()](#mergethemepresentation) merged, or a single layer, which gets the same answer
- subject: PresentationSubject&lt;T, S, F> - The field's `schema`, its `field` component, the `fieldKey` that named that component, if a key did, and the `widget` it renders its value with, if it renders a single one, after the field's own defaulting: a `BooleanField` given no widget or a `null` one renders the `widget` its entry declares, or else `'checkbox'`. `@rjsf/core` takes a component registered under one of its widget-rendering field keys to pick its widget as its own does, so a replacement that renders another, such as a `BooleanField` rendering radios, declares that `widget` under `BooleanField`, the one key it is read under

#### Returns

- ResolvedPresentationDeclaration: The owner, `'template'` or `'self'`, of each part, `labelledBy`, how a label the template draws reaches the control, `uncheckedIsFalse` where the control holds `false` left alone, `labelPlacement` where a label the component draws is declared to sit, and `drawnByField`, the label, description and errors the field's own declaration, rather than its widget's, has it draw itself

### getPropertySchema\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the sub-schema declared for `property` in the `properties` of `schema`, falling back to an empty schema when the schema has no such property, or declares it as `null`.
Only an own property counts, so a property named like an `Object.prototype` member, such as `toString`, that the schema doesn't declare isn't read as the inherited function.
Callers treat the properties of a schema as schemas of the same type `S`, which the `JSONSchema7` typing of `properties` cannot express, so this function owns that single assertion rather than repeating it at every lookup.

#### Parameters

- schema: S | undefined - The schema, if any, from which to read the property sub-schema
- property: string - The name of the property whose sub-schema is desired

#### Returns

- S: The sub-schema for `property`, or an empty schema when it is not declared

### getRenderedOptionSchema\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the schema an `anyOf`/`oneOf` option of `parent` is rendered with. It is the one place that decides what an option inherits from the schema holding it, so `MultiSchemaField`, `getUiRequiredErrorSchema()` and the defaults `getDefaultFormState()` computes for a field that is not an object read the same option ([#5359](https://github.com/rjsf-team/react-jsonschema-form/issues/5359)).
An object parent renders its own `ObjectField` beside the option, unless a `type` list or the fallback UI's type selector leaves it an option of another type (see [`rendersOwnFieldBesideOption()`](#rendersownfieldbesideoptions-extends-strictrjsfschema--rjsfschema)). That field shows the parent's properties and other keywords, so the option takes only the parent's `required` list and its type.
That field also stubs the extra keys of the data, for the parent and the selected option together (see [`retrieveSchema()`](#retrieveschemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype)), so the option is rendered without its own `additionalProperties`, `patternProperties` and `unevaluatedProperties`, and marked with a flag, so its own field offers no extra key beside the parent's, even in a form that reads an absent `additionalProperties` as taking any key. The marker says nothing to a validator, and an option offering options of its own still takes the extra keys one of them names.
An option that offers options of its own renders a field of its own beside them, which takes the extra keys in the parent's field's place, so that they render once: it keeps its own extra-key keywords, joined with the parent's as the parent's field would join them, so that a key is still judged by each of them apart, and is not marked. It also carries the names of the properties the parent and the fields above it declare, which its field leaves to them rather than rendering them as extra keys, and the parent's bounds on the object's keys, which its add button now answers to: the stricter `maxProperties` of the two, and both `propertyNames`. Its uiSchema takes the parent's say over the extra keys likewise, see [`getRenderedOptionUiSchema()`](#getrenderedoptionuischema). A `ui:field` the option's uiSchema names renders it all the same, handed the extra keys in its `schema` and `formData`, so the field renders them where it renders the option's schema.
Every other parent renders nothing of its own and leaves the whole field to the option, so the option takes each of the parent's keywords that describes the value, such as an array's `items` and `uniqueItems` or a string's `format`.
It leaves the parent's `anyOf`, `oneOf`, `discriminator`, `title`, `description`, `deprecated`, `default`, the identifiers `$id`, `$anchor`, `$dynamicAnchor`, `$schema` and `$vocabulary`, `$comment`, `$defs` and `definitions` on the parent, along with any Symbol-keyed marker.
The two are met keyword by keyword, as a `then`, `else` or `dependencies` schema is met with its field, so an option's `items` adds to the parent's rather than replacing them.
A bound both declare (`minItems`, `maxItems`, `minLength`, `maxLength`, `minProperties`, `maxProperties`, `minimum`, `maximum`, `exclusiveMinimum` or `exclusiveMaximum`) keeps the stricter of the two, since a value has to meet both.
It does so within each subschema keyword both declare, such as `items` or a property, and position by position within a tuple, but not within a keyword holding a value rather than a schema, such as a `const`, or one JSON Schema does not define.
`uniqueItems` holds when either asks for it, and two `required` lists ask for every name either does.
An option's `true` subschema, such as `items: true`, adds nothing to meet, so it leaves the parent's subschema in place, a tuple included, rather than replacing it.
A parent's `false` subschema, which nothing meets, likewise stays in place of the option's.
An option's `items` schema beside the parent's tuple applies to each of its positions and to the items past it, since it describes every item, as the parent's beside the option's tuple does.
A `not` of both is kept, and a conditional (`if`, `then` and `else` together) the option declares holds beside the parent's, in an `allOf`, since one schema's `if` with the other's `then` is a condition neither declared. Two `pattern`s both hold, and a whole-number `multipleOf` is a multiple of both.
A keyword both declare that names the kind of value or the values outright, a `type`, an `enum`, a `const` or a `format`, is the option's, and an object `default` is laid over the parent's key by key. An `enum` is the option's list as it stands, since its `ui:enumNames` are read by position against it, so a value the parent doesn't list stays, for validation to reject.
A subschema holding a `$ref` keeps it beside the other's keywords, since the `$ref` is resolved only where the subschema is rendered, against the root schema, where the field meets the keywords beside it with the ones it names.
An option naming no `type` takes the parent's, every type of a type list included, unless it takes the whole field and pins its value with a `const` or `enum`, which takes only the listed types its values have; an object parent that names none, such as one with only `properties`, passes on `object`.

#### Parameters

- parent: S - The schema holding the `anyOf`/`oneOf`, with its `$ref`s and `allOf` resolved
- option: S - The option, with its own `$ref` resolved

#### Returns

- S: The option as it is rendered, or `option` itself when the parent has nothing to pass on

### getRenderedOptionUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getrenderedoptionuischema}

Returns the uiSchema an `anyOf`/`oneOf` option of `parent` is rendered with, given the one [`getOptionUiSchema()`](#getoptionuischemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) picked for it.
An option that offers options of its own takes the extra keys of an object parent's field in that field's place (see [`getRenderedOptionSchema()`](#getrenderedoptionschemas-extends-strictrjsfschema--rjsfschema)), so where it has a uiSchema of its own, under `uiSchema.anyOf`/`uiSchema.oneOf`, it takes the parent's say over those keys too: the parent's `expandable` option and its `additionalProperties` entry, beneath the option's own.
`MultiSchemaField`, the defaults `getDefaultFormState()` computes and `getUiRequiredErrorSchema()` all read the option's uiSchema through it, so a key rendered with the parent's `additionalProperties` entry is seeded and required by that entry as well.
Any other option's uiSchema is returned as it is.

#### Parameters

- parent: S - The schema holding the `anyOf`/`oneOf`
- option: S - The option, with its own `$ref` resolved
- uiSchema: UiSchema&lt;T, S, F> | undefined - The parent's uiSchema
- optionUiSchema: UiSchema&lt;T, S, F> | undefined - The uiSchema `getOptionUiSchema()` picked for the option

#### Returns

- UiSchema&lt;T, S, F> | undefined: `optionUiSchema`, with the parent's say over the extra keys beneath it where the option takes them

### getSchemaOwnTypes()

Gets the JSON Schema types a `schema` says its value has, or `undefined` for one that says nothing about it.
The types come from whichever of these the schema provides, in order: the names of a `type` list that JSON Schema defines, without duplicates; the values of a typeless `enum` or `const`, whose types the value has whichever one is chosen; and otherwise the type [getSchemaType()](#getschematype) resolves, so a schema that only implies its type — `properties` implying `object` — says what every other reader of it already renders it as.
The `enum` and `const` values are read directly rather than through `getSchemaType()`, which answers `string` for any typeless `enum` and so would leave out the `number` in an `enum` of numbers.

A schema says nothing about its value's type when its only `type` is a name JSON Schema does not define, or when the type was guessed from the form data rather than named — an `additionalProperties` entry the schema puts no constraint on, which `retrieveSchema()` marks with `GUESSED_TYPE_FLAG`.
Such a value is free to become anything, so `FallbackField` offers every type for it, and `SchemaField` lets a non-select `anyOf`/`oneOf` supply the types instead of rendering a selector over it.
`FallbackField` reads this both for the types its selector offers and for whether to offer one at all: a schema saying a single type has nothing to choose between, so the field for that type renders alone.

#### Parameters

- schema: S - The schema for which to get the types it says its value has

#### Returns

- JSONSchema7TypeName[] | undefined: The types the `schema` says its value has, or `undefined` when it says nothing about it

### getSchemaType()

Gets the type of a given `schema`.
If the type is not explicitly defined, then an attempt is made to infer it from other elements of the schema as follows:

- schema.const: Returns the `guessType()` of that value, unless it is an Ajv `$data` reference, which names another value of the data rather than being one, see [constIsDataReference()](#constisdatareferences-extends-strictrjsfschema--rjsfschema)
- schema.enum: Returns `string`
- schema.properties: Returns `object`
- schema.additionalProperties: Returns `object`
- schema.patternProperties: Returns `object`
- schema.unevaluatedProperties: Returns `object`, since it describes the keys an object's other keywords leave over
- type is an array: Returns its first type other than 'null' that JSON Schema defines, since 'null' is the one type that holds no value to edit and an unrecognized name has no field to render it; failing that its first type other than 'null', and 'null' for an array listing nothing else. No single field renders every type of an array allowing several, so use [getUnionTypes()](#getuniontypes) to get them all, or [guessType()](#guesstype) for the type a given value has

#### Parameters

- schema: S - The schema for which to get the type

#### Returns

- string | undefined: The type of the schema

### getScoringTarget\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the schema [`getFirstMatchingOption()`](#getfirstmatchingoptiont--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) scores `schema` with as an `anyOf`/`oneOf` option: the `{ $ref }` naming its place in `rootSchema`, as [`getValidationTarget()`](#getvalidationtargets-extends-strictrjsfschema--rjsfschema) names it, or, where something in its scope states a `required` or lists names under `dependencies`, a copy without them, so data that has yet to fill in a key the option requires still matches it. An option declaring no `properties` keeps its `required`s, which are what it is chosen by.
A precompiled validator holds a function for it wherever the root holds the schema as an option.

#### Parameters

- schema: S - The option to score data against
- rootSchema: S - The root schema it belongs to

#### Returns

- S: The schema to hand the validator

### getSelectFieldType()

Gets the type of the field that renders a select over values of the given `types`: the one non-null type JSON Schema defines that it names, or a `string` when it names several or none.
A repeated or unrecognized name is no second type, so a select over an `['integer', 'foo']` is the `integer` that `getSchemaType()` resolves it to.
Mixed types can't share a typed field (`NumberField` would cast a string option to a number), and an all-`null` select would reach `NullField`, which renders nothing, while `StringField`'s select maps each option back to its original constant, so a `string` can represent any of them.
`SchemaField` and [getFieldTypeForWidget()](#getfieldtypeforwidget) read a select's type with it.

#### Parameters

- types: readonly string[] - The `type` list of a select, or the distinct `guessType()` results of its constants

#### Returns

- string: The type of the field that renders the select

### getSelectorPresentation()

Derives the plan of the selector an `anyOf`/`oneOf` field renders to pick its option from the field's own plan.
The selector draws the parts the field's plan has the field draw itself, as a theme whose template draws no label declares, and the parts drawn elsewhere are `'above'` it. It is derived from the plan of the field rendering the options, which `SchemaField` hands none of the parts a component rendered beside the options draws itself, such as a custom field's label or an object's heading.
It is named through `aria-labelledby` by a label a `FieldTemplate` draws, since that label's `for` names the field's own control rather than the selector, or by the `aria-label` the field's control takes where `ui:label: false` hides its label, described by the field's parts that render, marked `aria-invalid` while the field shows errors, and never `required`, since it picks an option index rather than form data and holds one unless its widget offers an empty choice, which clears the field's data with it. A label it draws for the field carries the field's required marker.
`MultiSchemaField` passes it to the selector as `presentation`.

#### Parameters

- field: FieldPresentation - The plan of the field the selector picks the option of
- selectorId: string - The id of the selector

#### Returns

- FieldPresentation: The selector's plan, with no control when the field has none on screen

### getSharedOptionProperties\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns what the `anyOf`/`oneOf` option shown beside an object's own field says of each property both declare.
The object's field renders such a property once, met with the option's declaration of it, and the option's field leaves it out.
For each one it gives the uiSchema entry the property renders with and whether the option requires it.
The entry is the option's entry, with its `ui:definitions` entry merged beneath it, merged over the object's entry, so the option's annotations win as a `then`'s do, or the object's entry alone where the option adds nothing to it.
A `ui:enumNames` array names the values of the list it was written beside, so where the property offers another list, as one the option narrows, each of the object's names and the option's moves onto its own value, and a value neither names is left unnamed.
`ObjectField`, a `LayoutGridField` cell, the field titles of validation errors, [`getUiRequiredErrorSchema()`](#getuirequirederrorschemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) and `getDefaultFormState()` all read a shared property's entry through it, so the property is titled, required, labelled and filled alike in each.
The entry stays the same object while what it is built from does, for each `schemaUtils` it is asked with, so a field can keep its memo by it.

#### Parameters

- schema: S - The object's schema, retrieved for its data, offering the options
- uiSchema: UiSchema&lt;T, S, F> | undefined - The object's uiSchema
- option: unknown - The option shown, with its own `$ref` resolved
- index: number - The option's index in the list
- registry: SharedOptionPropertiesRegistry&lt;T, S, F> - The form's `rootSchema`, its `uiSchemaDefinitions`, and a `schemaUtils` whose `retrieveSchema()` retrieves a schema for its data
- [formData]: unknown - The object's data, which a property's nested objects are retrieved with to lay labels out on

#### Returns

- ReadonlyMap&lt;string, SharedOptionProperty&lt;T, S, F>> | undefined: Each property both declare, by name, with its `uiSchema` entry and whether the option `required`s it, or `undefined` where the object offers no options or the option is no schema

### getStaticItemsUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the plain-object form of `uiSchema.items` that applies at tuple position `index`, or `undefined` when `uiSchema.items` cannot be resolved without more context than the caller has.
`uiSchema.items` takes three forms: one object applying uniformly to every item, an array of per-tuple-position objects, or a `(itemData, index, formContext) => UiSchema | null | undefined` function.
The function form needs an item's data, index and form context, none of which is available where this is used — there is no item yet for a `minItems` filler or a newly added row — so it always resolves to `undefined`; use `getItemUiSchemaForItem()` instead once the item's data is in hand.
The array (tuple) form resolves to the entry at `index`, or to `undefined` when no `index` is given, there being no single position to take a uniform value from in that case.
Given the array's `schema` and an `index`, an item the schema describes outside its `items` reads the uiSchema key mirroring that keyword instead, as [`getItemsUiSchemaKey()`](#getitemsuischemakeys-extends-strictrjsfschema--rjsfschema) names it: the `uiSchema.prefixItems` entry at a `prefixItems` position, and `uiSchema.additionalItems` past a tuple `items`.

#### Parameters

- [uiSchema]: UiSchema&lt;T, S, F> - The parent (array) uiSchema, if any
- [index]: number - The tuple position `uiSchema.items` should apply to, when it is given as an array
- [schema]: S - The array schema, which picks the uiSchema key an item at `index` reads

#### Returns

- UiSchema&lt;T, S, F> | undefined: The static `items` uiSchema for `index`, or undefined

### getSubmitButtonOptions\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Extracts any `ui:submitButtonOptions` from the `uiSchema` and merges them onto the `DEFAULT_OPTIONS`, taking the default `props` for missing ones, or ones a JSON uiSchema sets to something other than an object

#### Parameters

- [uiSchema=\{}]: UiSchema&lt;T, S, F> - the UI Schema from which to extract submit button props

#### Returns

- SubmitButtonOptions: The merging of the `DEFAULT_OPTIONS` with any custom ones, always with `props`

### getTemplates\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns every template in the `registry`, with each one that `uiOptions` overrides resolved in its place. Only templates the registry already holds are resolved: an override for a name the registry lacks is
left out. Destructure the templates a component renders from the result, e.g.
`const { FieldTemplate, FieldErrorTemplate } = getTemplates(registry, uiOptions)`.

#### Parameters

- registry: Registry&lt;T, S, F> - The `Registry` from which to read the templates
- [uiOptions=\{}]: UIOptionsType&lt;T, S, F> - The `UIOptionsType` from which to read alternate templates
- [entryLabel]: (key: string) => string - Names the uiSchema entry in the warning an invalid override logs, handed the
  template's name, the option the override is read under, so a label can name whichever of a merged `ui:definitions`
  entry and the entry the uiSchema gives holds it. It is read once per name while the override stays the same, so pass a
  new function when the label changes

#### Returns

- Readonly&lt;TemplatesType&lt;T, S, F>>: The templates from either the `uiSchema` or `registry`

A template the result holds under a custom name has props of type `never`.

### getTestIds()

Returns an object of test IDs that can only be used in test mode.
If the function is called in a test environment (`NODE_ENV === 'test'`, this is set by jest) then a Proxy object will be returned.
If a key within the returned object is accessed, if the value already exists the object will return that value, otherwise it will create that key
with a generated `uuid` value and return the generated ID.
If it is called outside of a test environment, the function will return an empty object, therefore returning `undefined` for any property within the object and excluding the prop from the rendered output of the component in which it is used.
To use this helper, you will want to generate a separate object for each component to avoid potential overlapping of ID names.
You will also want to export the object for use in tests, because the keys will be generated in the component file, and used in the test file.
Within the component file, add: `export const TEST_IDS = getTestIds();`
Then pass `TEST_IDS.examplePropertyName` as the value of the test ID attribute of the intended component.
This will allow you to use `TEST_IDS.examplePropertyName` within your tests, while keeping the test IDs out of your rendered output.

#### Returns

- TestIdShape: An object that auto-generates test ids upon request the first time and then returns the same value on subsequent calls

### getUiOptions\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#getuioptions}

Get all passed options from ui:options, and ui:&lt;optionName>, returning them in an object with the `ui:` stripped off.
Any `globalOptions` will always be returned, unless they are overridden by options in the `uiSchema`.
A global `required` is left out: `ui:required` is a field's own, since validation reads it from the field's own uiSchema alone, so a form-wide one would mark fields required that validation doesn't require.
`ui:definitions` and `ui:globalOptions` aren't options either. A `field` or `fieldReplacesAnyOrOneOf` in `ui:options` is ignored with a warning, since only `ui:field` and `ui:fieldReplacesAnyOrOneOf` set them, and so is a `definitions` or `globalOptions`.
Pass the registry's `globalUiOptions`, which hold only the options RJSF reads there and the extension keys the theme and the `Form` declare, as [`pickGlobalUiOptions()`](#pickglobaluioptions) leaves them. A root uiSchema's `ui:globalOptions` read some other way goes through `pickGlobalUiOptions()` with those keys first, or it keeps only RJSF's own.

#### Parameters

- [uiSchema=\{}]: UiSchema&lt;T, S, F> - The UI Schema from which to get any `ui:xxx` options
- [globalOptions=\{}]: GlobalUISchemaOptions - The optional Global UI Schema from which to get any fallback `xxx` options

#### Returns

- UIOptionsType&lt;T, S, F>: An object containing all of the `ui:xxx` options with the `ui:` stripped off along with the `globalOptions` other than `required`

### getUnionTypes()

Gets the list of types a `schema` allows when it allows more than one of them, i.e. its `type` is an array of two or more non-`null` type names.
Type names that are not one of `JSON_SCHEMA_TYPES` are dropped, since no field can render them, as are duplicates.
A schema allowing a single type, with or without `null`, is one that [getSchemaType()](#getschematype) resolves to that type, so it is not a union and `undefined` is returned for it.
`SchemaField` uses this to route a multi-type schema to `FallbackField` when the [useFallbackUiForUnsupportedType](./form-props.md#usefallbackuiforunsupportedtype) prop is set, unless its `anyOf`/`oneOf` options [leave the choice of type to themselves](../json-schema/single.md#multiple-types).

#### Parameters

- schema: S - The schema for which to get the union of types

#### Returns

- JSONSchema7TypeName[] | undefined: The types the `schema` allows, or `undefined` when it does not allow more than one

### getValidationSchemas\<S extends StrictRJSFSchema = RJSFSchema>()

Returns every schema a form hands its validator for `rootSchema`, keyed by its [`schemaKey()`](#schemakeys-extends-strictrjsfschema--rjsfschema) and carrying that key as its `$id`.
They are the root itself and, read off the schema graph, a `{ $ref: '#/<pointer>' }` naming each place each `if`, each schema `then` and `else` beside an `if`, each `anyOf`/`oneOf` option and each property an option names as its discriminator sits in the root; the copy of an option that option scoring derives where the option's scope declares `properties` and something in it states a `required` or lists names under `dependencies`; the copy of each option with its `required` left out, as option scoring derives it for an option a merged option was built from, listed for every option whether or not its list is merged, and adding a schema only where the option's scope declares no `properties` but states a `required` or lists names under `dependencies`; for each `oneOf` option of a `dependencies` or `dependentSchemas` schema, the `{ $ref }` naming its declaration of the dependency's property, which the value the data holds for that property is checked against, or, where that declaration may hold Ajv's `$data` or a reference that may reach one, the `{ type: 'object', properties: { <key>: { $ref } } }` the whole object is checked against; and, where an option is a boolean, `{}`, the schema `SchemaField` retrieves such an option as, with `{ not: {} }`, the schema a `false` option reads as.
The list depends on the content of the root alone, never on form data, on how `allOf` is merged or on which objects the root shares, and grows with the size of the root.
A subschema the root holds in several places, as a schema module that reuses one object holds it, is listed at each, as two equal copies of it would be, and the copies and pointers made for it name what sits below it at that place, so the list for such a module serves an equal copy of it, such as its JSON, and the other way round.
A schema a merge makes, such as an option a `customMergeAllOf` rewrites, has no place in the root and is not listed.
This is what a validator package's `compileSchemaValidatorsCode()` compiles, and the key it maps each schema under is the one the validator looks it up by at runtime; see [validator-ajv8](./validator-ajv8.md).

#### Parameters

- rootSchema: S - The root schema to list the validated schemas of

#### Returns

- SchemaMap&lt;S>: The schemas, keyed by their `schemaKey()`

#### Throws

- Error when two different schemas share a key

### getValidationTarget\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the schema a validator checks `schema` with as the subschema it stands for: a `{ $ref }` naming where it sits in `rootSchema`, which the validator resolves against the root it is handed, or, for a schema with no place there, the schema itself, an `$id` it carries replaced by `<that $id>?rjsf=<its own hash>`.
Where the root holds one object in several places, the `$ref` names the first place the root holds it as an `anyOf`/`oneOf` option, or else as an `if`, or else as a `then` or `else` beside an `if`, which are the places [`getValidationSchemas()`](#getvalidationschemass-extends-strictrjsfschema--rjsfschema) lists a `$ref` to, or else the first place the root holds it at.
That last `$ref`, to a subschema the form checks neither as an option nor as an `if` or its `then` or `else`, such as a property, is not listed, so a precompiled validator has no function for it.
A validator caches the function it compiles for a schema under its `$id`, so a schema you derived from one carrying an `$id` would otherwise be answered with the original's function.
The derived `$id` keeps the original's base for a `$ref` with a path, such as `other.json`, but a `$ref` that is only a fragment, such as `#/definitions/s`, is read against the root, as a validator reads every such `$ref` it is handed, so a copy of an option carrying an `$id` that refers into its own definitions is checked against the root's.
A schema [`retrieveSchema()`](#retrieveschemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) handed out stands for the subschema it was resolved from, so it is checked as JSON Schema reads that subschema, not as the form merged it, where one subschema gives it its keywords; a view merged from several, such as a property declared in two `allOf` entries, is checked as the form merged it.
`MultiSchemaField` checks with it that the data still fits the option a switch chose when `transformChange` rewrites the switch.

#### Parameters

- schema: S - The schema to check data against
- rootSchema: S - The root schema it belongs to

#### Returns

- S: The schema to hand the validator

### getWidgetDescription()

Gets the description a widget draws itself, as a checkbox does: the one its field's plan says the widget draws, with the text and id the plan gives it.
It draws none that the field component handing it the plan draws itself, as the plan's `drawnByField` says.
A widget rendered without a plan draws its `ui:description` or schema `description` unless `hideLabel` turns its label off, an empty `ui:description` falling back to the schema's, as a field's description and `getArrayDescription()`'s do.
Without a plan it can't tell which description the theme's `FieldTemplate` draws: `@rjsf/core`'s and `@rjsf/chakra-ui`'s draw it for a field whose `ui:widget` is the `checkbox` alias ([#4825](https://github.com/rjsf-team/react-jsonschema-form/issues/4825)), so a checkbox widget in those themes doesn't call it there, as their own `CheckboxWidget`s don't.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'options' | 'schema' | 'hideLabel' | 'presentation'> - The widget's props

#### Returns

- \{ text: string, id: string } | undefined: The text and id of the description the widget draws, or undefined when it draws none

### getWidgetType\<S extends StrictRJSFSchema = RJSFSchema>() {#getwidgettype}

Gets the type whose field renders a widget for a schema, matching the widget's alias or the registered name an alias maps to, such as `textarea` or `TextareaWidget`. That is the type the schema resolves to when it has the widget, otherwise the first `string`, `number`, `integer` or `boolean` its `type` list names that does: a `textarea` on a `['null', 'number', 'string']` or a `['array', 'string']` is the `string` one, and a `checkbox` on a `['number', 'boolean']` the `boolean` one. A string with a string `const` also has `checkbox`, so a `checkbox` on a `['number', 'string']` with a string `const` is the `string` one, while a `['boolean', 'string']` resolves to the `boolean`, which has its own. No `null`, `object` or `array` type is looked to, since the field of the type the list resolves to would be left rendering the widget: a `radio` of the `null` type would replace the list an `ArrayField` multi-select edits with one value. For the same reason a multi-select takes only its own widgets, as another type's field has none of its options to show. A select over a `type` list takes only the widgets of the field [getSelectFieldType()](#getselectfieldtype) renders it through, and only `select`, `radio` and `hidden` when that is a `string` over a list naming an `object` or `array`, so a `checkbox` on an `enum` of `['a', true]` has no type. A widget alias is looked up by the type it returns, and [getFieldTypeForWidget()](#getfieldtypeforwidget) builds on it for the field `SchemaField` renders.

#### Parameters

- schema: S - The schema for the field
- widget: string - The alias or registered name of the widget

#### Returns

- string | undefined: The type whose field renders the widget, or `undefined` when no type the schema allows has it

### getXxxOfKey\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the keyword whose options are rendered for the `schema`. Only a non-empty array offers options: a keyword left
`undefined` by a schema assembled in code, or holding an empty list, describes nothing to choose between, so the schema
reads as one without it and is handled through its own type. `anyOf` wins when both keywords offer options.
Every reader of the options (`isSelect()`, `optionsList()`, `sanitizeDataForNewSchema()`, `findFieldInSchema()` and
the fields in `@rjsf/core`) goes through it, so they all agree on the one list that is on screen.

#### Parameters

- schema: S - The schema that may carry an `anyOf` or a `oneOf`

#### Returns

- `'anyOf'` | `'oneOf'` | undefined: `anyOf` or `oneOf` when that keyword holds a non-empty array, otherwise `undefined`

### getXxxOfOptions\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the `anyOf`/`oneOf` options that are rendered for the `schema`, along with the keyword they are read from, as [`getXxxOfKey()`](#getxxxofkeys-extends-strictrjsfschema--rjsfschema) picks it.
An empty list offers no option to render, pick defaults from or take a type from, so a schema carrying one is handled through its own type instead, the same as one carrying neither keyword — which is what reading the two keywords through this function, rather than as `anyOf ?? oneOf`, keeps every reader of the options agreeing about.

#### Parameters

- schema: S - The schema that may carry an `anyOf` or a `oneOf`

#### Returns

- `{ key: 'anyOf' | 'oneOf'; options: S[] } | undefined`: The keyword and its non-empty list of options, or `undefined` when there is no such list

### groupEnumOptions\<S extends StrictRJSFSchema = RJSFSchema>()

Groups `enumOptions` according to the [ui:options.optgroups](./uiSchema.md#optgroups) mapping of group label to the enum values it contains, tagging every option along the way with its original array `index` (where a widget reads the option's DOM value in [enumOptionsDomValues()](#enumoptionsdomvaluess-extends-strictrjsfschema--rjsfschema)) and its `disabled` status (from `ui:enumDisabled`).
Each theme's `SelectWidget` calls it and renders the result with whatever grouping primitive its own UI library provides.

When no `optgroups` is given, the same flat list of options is returned, just tagged, so a widget can use one rendering path whether or not grouping is in effect.

When `optgroups` is given, one group is returned per non-empty key, in the object's property order, with that group's options in the order they were listed in its value array.
Enum values not claimed by any group are appended afterwards in their original relative order.
The following cases are handled rather than being allowed to break a render:

- A group value matching no remaining option is skipped, and a group left with no options is omitted entirely, so no group renders as an empty heading
- A group whose value is not an array at all is ignored the same way
- When several options share a `value`, each reference to that value claims the next not-yet-claimed option with it, by index, rather than collapsing them into one
- A group value that is not an exact match for an option's `value` also matches one deeply equal to it when it is an object or array, and a primitive one by its string form (so `'1'` groups the enum value `1`), the same way `ui:enumOrder` does, since a uiSchema authored as JSON can't hold the schema's own objects and often stringifies primitives

Note that JavaScript orders integer-like keys (e.g. `'2024'`) ahead of all other keys, in ascending numeric order, regardless of the order they were written in, so those groups come first.

#### Parameters

- enumOptions: EnumOptionsType&lt;S>[] | undefined - The available enum options
- [optgroups]: Record&lt;string, EnumValue[]> - The `ui:options.optgroups` mapping of group label to the enum values it contains
- [enumDisabled]: EnumValue[] - The `ui:enumDisabled` list of enum values that should be rendered disabled

#### Returns

- GroupedEnumOptionsType&lt;S>[]: The ordered list of standalone options and/or option groups to render

### guessType()

Given a specific `value` attempts to guess the type of a schema element. In the case where we have to implicitly
create a schema, it is useful to know what type to use based on the data we are defining.

#### Parameters

- value: unknown - The value from which to guess the type

#### Returns

- string: The best guess for the object type

### hasAdditionalKeyLabel()

Whether a `WrapIfAdditionalTemplate` labels the key input of an `additionalProperties` entry, which it does wherever the entry's value is labelled, whether the template or the value's own component draws that label, so the key lines up with it.
Without a plan, as for a template rendered outside `SchemaField`, it follows `displayLabel`.

#### Parameters

- props: Pick&lt;WrapIfAdditionalTemplateProps&lt;T, S, F>, 'displayLabel' | 'presentation'> - The `displayLabel` and `presentation` of the `WrapIfAdditionalTemplate`

#### Returns

- boolean: True when the key input is labelled

### hasByPath()

Determines whether `obj` has an **own** property at `path`.
A bare string `path` is a single literal key, not a dotted path; use [toPath()](#topath) to split a dotted path string into segments first.
Every segment is checked with `Object.hasOwn()`, so inherited properties report `false` — `hasByPath({}, 'toString')` is `false`. [getByPath()](#getbypath) applies the same own-property rule, so the two can be used as a guard/read pair.

#### Parameters

- obj: unknown - The object to query
- path: ObjectPath - The single key or list of path segments to check for

#### Returns

- boolean: True if the own property exists at `path`, otherwise false

#### Example

```ts
import { hasByPath } from '@rjsf/utils';

hasByPath({ a: { b: undefined } }, ['a', 'b']); // true, the key exists
hasByPath({ a: { b: 1 } }, 'a.b'); // false, there is no key named 'a.b'
hasByPath({}, 'toString'); // false, inherited properties are not own properties
```

### hashObject()

Stringifies an `object` and returns the hash of the resulting string.
Sorts object fields in consistent order before stringify to prevent different hash ids for the same object.

#### Parameters

- object: unknown - The object for which the hash is desired

#### Returns

- string: The string obtained from the hash of the stringified object

### hasOwnContentBesideOptions\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#hasowncontentbesideoptions}

Determines whether an object holding `anyOf`/`oneOf` options has anything of its own to render beside them: properties of its own or room for more keys.
Such an object renders its own heading beside the options, which draws its Optional Data Controls, so its selected option's field draws none and renders nothing until Add.
One with neither renders as the field holding its options, which leaves the controls to the option.

#### Parameters

- schemaUtils: Pick&lt;SchemaUtilsType&lt;T, S, F>, 'canExpand'> - The form's `SchemaUtilsType`, whose `canExpand()` it calls
- schema: S - The object's schema, with the extra-key keywords of the option shown joined in
- [uiSchema]: UiSchema&lt;T, S, F> - The object's uiSchema, whose `expandable` can rule out more keys
- [formData]: T - The object's form data, which can fill its `maxProperties`

#### Returns

- boolean: True when the object renders properties of its own or room for more keys beside its options

### hasSchemaMarker()

Whether `schema` carries the flag `marker` the schema utilities set on the schemas they build, such as the `ADDITIONAL_PROPERTY_FLAG` `retrieveSchema()` sets on a property an `additionalProperties` adds.
A boolean subschema, which can stand wherever a schema can, carries none.
It takes only the markers that hold a flag: `ADDITIONAL_PROPERTY_FLAG`, `GUESSED_TYPE_FLAG`, `OPTION_VALUES_FLAG`, `PINNED_TYPE_FLAG` and `RJSF_REF_CYCLE_KEY`. A flag set to `undefined` or `false` reads as unset.

#### Parameters

- schema: unknown - The schema to check, which may be a boolean subschema
- marker: SchemaFlagMarker - The symbol of the flag marker, one of `ADDITIONAL_PROPERTY_FLAG`, `GUESSED_TYPE_FLAG`, `PINNED_TYPE_FLAG` and `RJSF_REF_CYCLE_KEY`

#### Returns

- boolean: Whether the flag is set on `schema`

### hasVisibleErrors()

Determines whether a widget or template has any errors to surface in its own UI, which is never the case while `ui:hideError` is in effect.
It is true when `rawErrors` holds an error and `hideError` is not set, for the components that only need to decide whether to render an error state rather than render the errors themselves.
Deprecated, and kept through v7 for a component rendered without a plan: read [hasWidgetErrors()](#haswidgeterrors) instead, which reads the plan and falls back to this only without one, or a template's `hasErrors` prop. A component drawing the messages itself reads [getErrorsToDraw()](#geterrorstodraw).

#### Parameters

- props: VisibleErrorsProps - The props of the widget or template, from which `rawErrors` and `hideError` are read

#### Returns

- boolean: True when there are errors the component should surface, otherwise false

### hasWidget\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Detects whether the `widget` exists for the `schema` with the associated `registryWidgets` and returns true if it does, or false if it doesn't.

#### Parameters

- schema: RJSFSchema - The schema for the field
- widget: Widget&lt;T, S, F> | string - Either the name of the widget OR a `Widget` implementation to use
- [registeredWidgets=\{}]: RegistryWidgetsType&lt;T, S, F> - A registry of widget name to `Widget` implementation

#### Returns

- boolean: True if the widget exists, false otherwise

### hasWidgetErrors\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#haswidgeterrors}

Whether a widget's control has errors to show, for the widget's error state, such as a red outline or an invalid status: whether its field's plan marks the control `aria-invalid`, whoever draws the messages, or, for a widget rendered without a plan, as one rendered outside `SchemaField` is, the deprecated `rawErrors` while `hideError` is off.
An `anyOf`/`oneOf` option's control is styled invalid by it while the field above draws the errors, which the option's widget isn't handed as `rawErrors`.
Read it rather than `rawErrors`, which stays through v7 only for a widget rendered without a plan.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'rawErrors' | 'hideError' | 'presentation'> - The widget's `rawErrors`, `hideError` and `presentation`

#### Returns

- boolean: True when the widget's control has errors to show

### helpId()

Return a consistent `id` for the field help element.

#### Parameters

- id: string - The id of the field

#### Returns

- string: The consistent id for the field help element from the given `id`

### idSegment()

Writes one property name as it appears in an id, as [fieldPathToId()](#fieldpathtoid) writes each name of a path, for code naming a field by its id without building the whole path, such as a log message.

#### Parameters

- name: string - The property name

#### Returns

- string: The name as it appears in an id

#### Example

```ts
import { idSegment } from '@rjsf/utils';

idSegment('first name'); // 'first-_20name'
idSegment('snake_case'); // 'snake_case'
```

### isAdditionalKeyDisabled()

Whether a `WrapIfAdditionalTemplate` disables the free-text key input of an `additionalProperties` entry, which it does for a disabled or read-only field, whose key must not be renamed on blur, and for one it is handed no `onKeyRenameBlur`, such as the root, which `ObjectField` doesn't render.

#### Parameters

- props: Pick&lt;WrapIfAdditionalTemplateProps, 'disabled' | 'readonly' | 'onKeyRenameBlur'> - The `disabled`, `readonly` and `onKeyRenameBlur` of the `WrapIfAdditionalTemplate`

#### Returns

- boolean: True when the key input is disabled

### isAdditionalRemoveDisabled()

Whether a `WrapIfAdditionalTemplate` disables the remove button of an `additionalProperties` entry, which it does for a disabled or read-only field and for one it is handed no `onRemoveProperty`, such as the root, which `ObjectField` doesn't render.

#### Parameters

- props: Pick&lt;WrapIfAdditionalTemplateProps, 'disabled' | 'readonly' | 'onRemoveProperty'> - The `disabled`, `readonly` and `onRemoveProperty` of the `WrapIfAdditionalTemplate`

#### Returns

- boolean: True when the remove button is disabled

### isComponentType\<P = never>()

Determines whether a `value` given in place of a component, such as a `ui:field`, a `ui:widget` or a `LayoutGridField` cell's `render`, is one React can render as a component.
That is a function, or one of the objects `memo()`, `forwardRef()` and `lazy()` return. A React element, such as `<MyField />`, is not a component.
A component's props can't be checked at runtime, so `P` names the props the caller expects it to take, e.g. `isComponentType<WidgetProps>(value)` narrows `value` to `ComponentType<WidgetProps>`.

#### Parameters

- value: unknown - The value to check

#### Returns

- boolean: True when the value is a component, false for anything else, a React element included

### isConstant\<S extends StrictRJSFSchema = RJSFSchema>()

This function checks if the given `schema` matches a single constant value.
This happens when either the schema has an `enum` array with a single value or there is a `const` defined, other than an Ajv `$data` reference, which names another value of the data, see [constIsDataReference()](#constisdatareferences-extends-strictrjsfschema--rjsfschema).

#### Parameters

- schema: S - The schema for a field

#### Returns

- boolean: True if the `schema` has a single constant value, false otherwise

### isConstantOptionList\<S extends StrictRJSFSchema = RJSFSchema>()

Checks whether `options` is a list of constant schemas (see `isConstant()`), the shape of an `anyOf` or `oneOf` rendered
as a select. An empty list passes, since every one of its options is vacuously a constant; a list read through
`getXxxOfKey()` is never empty.
An option stating no `type` is read with the type `getSchemaType()` gives `schema`, the field offering the list, as it renders with it, so a `const` shaped as an Ajv `$data` reference on an `object` field is a constant, see `constIsDataReference()`.

#### Parameters

- options: unknown - The `anyOf` or `oneOf` list, or anything else
- [schema]: S | undefined - The schema offering the list

#### Returns

- boolean: True if `options` is an array whose every entry is a constant schema object

### isConstantSelect\<S extends StrictRJSFSchema = RJSFSchema>()

Checks whether the value of `schema` is picked from a list of constants, whatever its `type`: an `enum`, or an
`anyOf`/`oneOf` of constants read from the keyword `getXxxOfKey()` picks. An `object` or `array` schema that passes is a
select for its whole value (see `isWholeValueSelect()`) rather than a container whose contents are edited, pruned or
sanitized. An empty `enum` offers no option, so it passes only when `allowEmpty` is set, which is how `isSelect()` checks
a schema, and otherwise leaves the `anyOf`/`oneOf` to decide. An empty `anyOf`/`oneOf` is no option list at all (see
`getXxxOfKey()`), so it never passes. Unlike `isSelect()`, `schema` is not resolved first.

#### Parameters

- schema: S - The already-resolved schema to check
- [allowEmpty=false]: boolean - Whether an empty `enum` counts as a select

#### Returns

- boolean: True if `schema` offers a list of constant values to choose from, which is non-empty unless `allowEmpty` is
  set and the list is an `enum`

### isCustomWidget\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Checks to see if the `uiSchema` names a `widget` and that the widget is not `hidden`.

#### Parameters

- [uiSchema=\{}]: UiSchema&lt;T, S, F> - The UI Schema from which to detect if it is customized

#### Returns

- boolean: True if the `uiSchema` describes a custom widget, false otherwise

### isDecidedByData\<S extends StrictRJSFSchema = RJSFSchema>()

Returns whether `retrieveSchema()` read the data to resolve `retrieved`: to check an `if`, wherever it is written, or to apply `dependencies`.
Where it read none, it resolves the schema alike for any data, but for its `properties`: the extra keys of the data are added to them, and one a `patternProperties` matches is resolved for the data it holds.

#### Parameters

- retrieved: S - A schema `retrieveSchema()` returned

#### Returns

- boolean: Whether the data decided it, or true for any other schema, of which nothing is known

### isEnumOptionsGroup\<S extends StrictRJSFSchema = RJSFSchema>()

A type guard that determines whether an element of the list returned by `groupEnumOptions()` is a group of options rather than a standalone option.
It checks both that `options` is an array and that no numeric `index` is present, because `enumOptions` is caller-supplied and `groupEnumOptions()` spreads each option through untouched: an option carrying a non-array `options` value would crash the widget rendering it, and one carrying an array-valued `options` (react-select's group shape, say) would silently render as an empty group in place of the option itself.
`groupEnumOptions()` tags every standalone option with a numeric `index` and never puts one on a group, so that tag tells the two apart no matter what the caller supplied.

#### Parameters

- item: GroupedEnumOptionsType&lt;S> - An element from the list returned by `groupEnumOptions()`

#### Returns

- boolean: True if `item` is an `EnumOptionsGroupType`, false otherwise

### isFixedItems\<S extends StrictRJSFSchema = RJSFSchema>()

Detects whether the given `schema` contains fixed items.
This is the case when `schema.items` is a non-empty array that only contains objects.

#### Parameters

- schema: S - The schema in which to check for fixed items

#### Returns

- boolean: True if there are fixed items in the schema, false otherwise

### isFormDataAvailable\<T = unknown>() {#isformdataavailable}

Determines whether the given `formData` holds a value, which is anything but `undefined` or `null`. An empty object or array is a value: it is what an Optional Data Control's Add stores, so it reads as opted in.

#### Parameters

- [formData]: T - The data to check

#### Returns

- boolean: True if `formData` is neither `undefined` nor `null`

### isLabelledByTemplate()

Whether the field's label is drawn outside its component: by its template, or `above` it by a field above rendering the same id, as the template of an `anyOf`/`oneOf` field draws the label of its selected option.
An `above` label counts whoever draws it, so a container's heading above a level with no control counts too.
A widget whose contents would otherwise name it, such as a button displaying its value, reads this to know its name comes from outside.

#### Parameters

- presentation: FieldPresentation - The field's plan

#### Returns

- boolean: True when the label is drawn by the template or above

### isNamedByTemplateLabel()

Whether a label the `FieldTemplate` draws names a widget's control, so the widget needs no name of its own.
Under its field's plan, that is a label the template draws, here or for a field above rendering the same id, as [isLabelledByTemplate()](#islabelledbytemplate) says.
Without a plan the widget answers from what it is handed: a label that isn't hidden, with text.
A template draws no other text in its place, neither the property name, which `SchemaField` already made the label of a field with no title, nor a required field's `*` alone, which would name the control "star".

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'label' | 'hideLabel' | 'presentation'> - The widget's `label`, `hideLabel` and `presentation`

#### Returns

- boolean: True when a label the template draws names the control

### isObject()

Determines whether a `thing` is an object for the purposes of RSJF.
In this case, `thing` is an object if it has the type `object` but is NOT null, an array or a File.

#### Parameters

- thing: unknown - The thing to check to see whether it is an object

#### Returns

- boolean: True if it is a non-null, non-array, non-File object

### isPlainObject()

Determines whether `thing` is a plain object, i.e. one created by the `Object` constructor or with a `null` prototype.
Unlike [isObject()](#isobject), class instances such as `Error` are not plain objects, which matters when recursively walking a structure whose nested values are expected to be plain data.

#### Parameters

- thing: unknown - The thing to check to see whether it is a plain object

#### Returns

- boolean: True if it is a plain object, otherwise false. When true, `thing` is narrowed to `Record<string, unknown>`

### isSchemaObject\<S extends StrictRJSFSchema = RJSFSchema>()

Narrows a schema definition, which the JSON Schema types also allow to be a boolean, and which can be absent, to the schema type the callers walk.
A boolean or missing subschema describes no value of its own, so it has nothing to walk into: `true` allows anything and `false` allows nothing.

#### Parameters

- schemaDef: unknown - The schema definition to check

#### Returns

- boolean: True when the definition is a schema object rather than a boolean shorthand or absent, narrowing it to `S`

### isTupleSchema\<S extends StrictRJSFSchema = RJSFSchema>()

Detects whether the array `schema` is a tuple, which `ArrayField` renders position by position: it declares a `prefixItems` list, whose positions may be `true` or `false` as any subschema may, or without one its `items` is a list of schema objects.
For a schema declaring no `prefixItems` this is [`isFixedItems()`](#isfixeditemss-extends-strictrjsfschema--rjsfschema).

#### Parameters

- schema: S - The array schema

#### Returns

- boolean: True where `schema` declares a tuple

### isValidOption\<S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns whether `data` meets `option`, an `anyOf`/`oneOf` option as `retrieveSchema()` hands it out, checked as [`getFirstMatchingOption()`](#getfirstmatchingoptiont--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) checks it.
An option a merge of lists built, or a closing `unevaluatedProperties: false` closed, has no place in `rootSchema`, so a precompiled validator holds no function for it; it is checked against each written option it stands for, which the validator compiled, and a `true` or `false` one answers for itself.
Any other option is checked as [`getValidationTarget()`](#getvalidationtargets-extends-strictrjsfschema--rjsfschema) names it, or with `scoring` as [`getScoringTarget()`](#getscoringtargets-extends-strictrjsfschema--rjsfschema) does.
`@rjsf/core` asks with it whether a switch `transformChange` rewrote still fits the option picked, and whether the option shown, which declares no schema for the `discriminator`, takes the data without the discriminator's value, and the value alone.

#### Parameters

- validator: ValidatorType&lt;S, F> - The validator to check `data` with
- option: S - The option
- data: unknown - The data to check
- rootSchema: S - The root schema the option belongs to
- [scoring=false]: boolean - Whether the option is read as scored rather than as validated

#### Returns

- boolean: Whether `data` meets the option

### isWholeValueSelect\<S extends StrictRJSFSchema = RJSFSchema>()

Checks whether `schema` is a select over object or array constants, which holds one of them as a whole rather than
being a container whose contents are edited, filled in with defaults, pruned or sanitized. That is a non-empty select
(see `isConstantSelect()`) whose `type` is `object` or `array`, or which declares no `type` and offers an object or
array constant, since `SchemaField` renders a typeless select over such values as a select too.

#### Parameters

- schema: S - The already-resolved schema to check

#### Returns

- boolean: True if `schema` is a select whose value is an object or array picked as a whole

### joinClassNames()

Joins the class names of one element into its `className`, leaving out the conditional ones that are `false`, `null`, `undefined` or empty, as in `joinClassNames(classMap.checkboxWrapper, disabled && classMap.disabled)`.
`@rjsf/core`'s components join their marker classes and their [class map](../advanced-customization/custom-themes.md#class-map) entries with it, and a custom component reading `registry.classMap` can do the same.

#### Parameters

- ...classNames: (string | false | null | undefined)[] - The class names, each a string or a falsy conditional to leave out

#### Returns

- string: The class names present, space separated, `''` where there are none

### keepsOwnFields\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Checks whether an object or array holding constants that only the branch its data takes lists keeps the fields it starts with, its own or those of the `anyOf`/`oneOf` options beside it, since a select would take the focus from the one typed into.
One with no fields while its data takes that branch, such as where only the other branch gives them, shows its value only in a select, as does a field of several types whose list holds no object or array while it holds none either.
One it holds is a value no listed constant is, so its fields keep it, as they would be overwritten by typing.

#### Parameters

- schema: S - The schema of the field, as `retrieveSchema()` returns it
- schemaUtils: Pick\<SchemaUtilsType\<T, S, F>, 'isSelect' | 'retrieveSchema'> - The `SchemaUtils` that resolves the schema with no data
- [value]: unknown - The value the field holds

#### Returns

- boolean: True where the field is edited through its fields, though `schema` is a select

### keywordShape()

Classifies one of a schema's own entries by the shape of the subschemas its keyword's value holds: `'map'` for a map of names, which are data, to subschemas, such as `properties`, `'array'` for an array of them, such as `allOf`, `'single'` for one, such as `not`, and `undefined` for a keyword holding data or annotations, such as `const`, `default` or `title`.
A draft-07 tuple `items` is an array and any other `items` a single subschema.
It is how the schema graph walks a schema, so a validator package that rewrites a schema's subschemas walks them as the form does.

#### Parameters

- key: string - The keyword
- value: unknown - The keyword's value

#### Returns

- 'map' | 'array' | 'single' | undefined: The shape of the subschemas the value holds, if any

### labelValue()

Helper function that will return the value to use for a widget `label` based on `hideLabel`.
The `fallback` is used as the return value from the function when `hideLabel` is true.
Due to the implementation of theme components, it may be necessary to return something other than `undefined` to cause the theme component to not render a label.
Some themes require may `false` and others may require an empty string.

#### Parameters

- [label]: string | ReactElement | undefined - The label string or component to render when not hidden
- [hideLabel]: boolean | undefined - Flag, if true, will cause the label to be hidden
- [fallback]: undefined | false | '' - One of 3 values, `undefined` (the default), `false` or an empty string

#### Returns

- undefined | false | string | ReactElement: `fallback` if `hideLabel` is true, otherwise `label`

### listboxAriaProps()

Gets the name of the list of options a `SelectWidget` shows, which a `<label for>` naming its combobox can't name: the elements its combobox's `aria-labelledby` lists, else its combobox's `aria-label` unless it is empty, else, where its field's plan says a label outside the widget names the combobox, that label's text, through the id its plan gives it, `presentation.label.id`.
A required field's marker is drawn outside that text, as it is for a group, since the list isn't what is required.
Otherwise it is the name [getControlFallbackName()](#getcontrolfallbackname) gives it.
Exactly one of the two attributes is returned, never empty.
A theme's `SelectWidget` that renders its own list of options gives it the result while the list is shown.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'label' | 'placeholder' | 'presentation' | 'registry'> - The widget's `label`, `placeholder`, `presentation` and `registry`
- controlAttributes: \{ 'aria-labelledby'?: string, 'aria-label'?: string } - The `aria-labelledby` and `aria-label` [widgetAriaProps()](#widgetariaprops) gives the combobox

#### Returns

- \{ 'aria-labelledby'?: string, 'aria-label'?: string }: The `aria-labelledby` or the `aria-label` to give the list of options

### localToUTC()

Converts a local Date string into a UTC date string

#### Parameters

- dateString: unknown - The string representation of a date as accepted by the `Date()` constructor, or a `datetime-local` value whose year has five or six digits. The input writes such a year as plain digits, `10000-07-01T00:01`, which `Date` reads only in the signed six-digit form, so it is expanded to `+010000-07-01T00:01` before parsing; any other text goes to `Date` as written

#### Returns

- string | null | undefined: A UTC date string if `dateString` is truthy and names a valid date; `undefined` for an empty value, and `null` for a value `Date` can't read, as `toJSON()` gives for an invalid date. Years 1-9999 are the supported range, as in `getDateTimeLocalValue()`; a five or six digit year is read all the same, up to the last instant `Date` holds, 275760-09-13T00:00Z, so the string it gives keeps that year and fails `date-time` validation instead of `null` wiping the value

### logGridSpanWarning()

Logs, through [`logOnce()`](#logonce), why a layout grid column's `span` won't lay out as given, for a theme's `GridTemplate`.
When the column has a width of its own, which the template lets win over `span`, it warns that the `span` is ignored; otherwise, when the theme's grid needs a whole number of twelfths and `span` isn't one, it warns about that.
Nothing is logged for a column without a `span`.

#### Parameters

- fieldId: string | undefined - The column's `fieldId`, which the warning names
- span: number | undefined - The column's `span`
- [options]: `{ ownWidth?: string; ownWidthId?: WarningId; wholeSpansOnly?: boolean }` - What the theme's grid makes of the `span`:
  - [ownWidth]: string - What the column has of its own that wins over `span`, such as ``"a `size`"``, when it has one
  - [ownWidthId]: WarningId - The ID that ends the warning that `span` is ignored, so [`setWarningOptions()`](#setwarningoptions) can make it throw, for a theme where a `span` beside a width of the column's own is a migration problem
  - [wholeSpansOnly=false]: boolean - Whether the theme's grid needs a whole number of twelfths

### logOnce()

Logs `message` (followed by `error`, when there is one) through `console.warn()` or `console.error()`, but only the first time that combination of `level`, `message` and `error` is seen, so a warning raised while rendering isn't repeated on every re-render.
The `error` is compared by its `String()` form, falling back to its type when that can't be converted, so two values with the same string count as one message; a message that has to be told apart from another must say so itself, as the field warnings do by naming the field.
A message that identifies nothing, or only something as generic as a `dependencies` key, is reported for whichever schema reaches it first and stays silent for the rest until the page is reloaded — `getUiOptions()`, `allowAdditionalItems()`, `getDiscriminatorFieldFromSchema()`, `logUnsupportedDefaultForEnum()` (which names the field by id only, since widgets don't receive a `fieldPath`) and the `dependencies` `oneOf` warning in `retrieveSchema()` are in that position.
What has been logged is remembered for the whole page, or the whole process when rendering on the server, so two forms that make the same mistake at the same field id — that is, under the same `idPrefix` — report it once between them.
Messages are remembered in two generations of 2,000: when the current one fills it becomes the previous one and a fresh one takes its place, so a message stays deduped for at least another 2,000 distinct messages and the number remembered stays bounded at twice that.
How much memory that takes follows what is logged, since a remembered message holds the `message` and the `String()` of the `error`.
A message that outlives both generations is logged again, and a render producing more than 4,000 distinct messages isn't deduped at all, since none of them survives long enough to be seen a second time.
Warnings are raised per field rather than per mistake, so a misconfigured item schema counts once per array row.
If your tests assert on a message logged through this function, call `resetLogOnce()` before each one, otherwise only the first test to trigger it will see it logged.
An app that swaps schemas at runtime needs it for the same reason the playground does: a wizard whose steps reuse the same field ids, a schema editor or a form builder would otherwise have the second schema's warnings held back by the first's.
A warning given an `id` throws an `RJSFWarningError` instead when [`setWarningOptions()`](#setwarningoptions) selects it, and a throw isn't remembered, so it throws again the next time.

#### Parameters

- message: string - The message to log
- [options={}]: LogOnceOptions - How to log the message:
  - [level='warn']: LogOnceLevel - Which console method to log through, either `'warn'` or `'error'`
  - [error]: unknown - The error, or any other value, to pass to the console method after the `message`
  - [id]: WarningId - The ID of the problem the warning flags, which ends the message as `[id]` and which [`setWarningOptions()`](#setwarningoptions) can make throw
  - [dedupe=true]: boolean - Whether to skip a message already logged. A caller that limits its own warning, as `Form` does to once per form, passes `false`, so a remounted form warns again; it still throws when `setWarningOptions()` selects its `id`

### logUnsupportedDefaultForEnum\<S extends StrictRJSFSchema = RJSFSchema>()

Logs a warning when a single-select enum widget has a schema default that is not one of its enum options.
Multi-select widgets are ignored because they do not use the same single-value default handling.

#### Parameters

- id: string - The field id used in the warning message
- schema: S - The schema whose default value is checked
- [enumOptions]: EnumOptionsType&lt;S>[] - The enum options available to the widget
- [multiple=false]: boolean - Whether the widget allows multiple selections

### lookupFromFormContext\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType, R = unknown>()

Given a React JSON Schema Form registry or formContext object, return the value associated with `toLookup`.
This might be contained within the lookup map in the formContext.
If no such value exists, return the `fallback` value.

#### Parameters

- regOrFc: Registry&lt;T, S, F> | Registry&lt;T, S, F>['formContext'] - The @rjsf registry or form context in which the lookup will occur
- toLookup: string - The name of the field in the lookup map in the form context to get the value for
- [fallback]: R - The fallback value to use if the form context does not contain a value for `toLookup`

#### Returns

- R: The value associated with `toLookup` in the form context or `fallback`

### mergeClassMaps()

Layers class maps key by key, the way `@rjsf/core` layers a theme's `classMap` over its own and the `Form`'s over the theme's.
An entry that is neither a class nor a function, such as one left `undefined`, `null` from JSON or `false` from a conditional, keeps the class beneath it.
A function entry is called with the class beneath it, or composed with the function beneath it until a class is there to call them with.
Code that builds a registry for a themed form outside `Form` layers the theme's map and its own with it before handing them to `buildRegistry()`.

#### Parameters

- ...layers: readonly (FormClassMap | undefined)[] - The class maps to layer, from the bottom; `undefined` entries are skipped

#### Returns

- FormClassMap: The layered class map, whose entries are functions only where no layer beneath gives a class

### mergeObjects()

Recursively merge deeply nested objects.

#### Parameters

- obj1: object - The first object to merge
- obj2: object - The second object to merge
- [concatArrays=false]: boolean | "preventDuplicates" - Optional flag that, when true, will cause arrays to be concatenated. Use "preventDuplicates" to merge arrays in a manner that prevents any duplicate entries from being merged.

#### Returns

- GenericObjectType: A new object that is the merge of the two given objects

### mergeOptionDefinitions\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Merges the `ui:definitions` entry each `anyOf`/`oneOf` option's ref names under the option's uiSchema entry, where `resolveUiSchema()` didn't merge one, and records its origin under `UI_DEFINITION_ORIGIN_KEY`, as `resolveUiSchema()` does for an option the field's schema offers.
`resolveUiSchema()` reads the schema as it is written, so it doesn't reach the options a `then`/`else` or a `dependencies` entry offers, which `retrieveSchema()` hoists to the field only where the data selects it, nor any the field offers beside such a list or beside another list an `allOf` member offers.
A `dependencies` entry's `oneOf` one of whose options declares the entry's key isn't such a list, since the data picks the option `retrieveSchema()` merges in, but a list one of those options offers is.
The `anyOf`/`oneOf` field and `getUiRequiredErrorSchema()` call this, so they agree on the entry such an option has.

#### Parameters

- refs: readonly (string | readonly string[] | null | undefined)[] - The `ui:definitions` key each option's schema is named by, as `resolveUiSchema()` reads it, or the keys of one merged from options naming several, those whose values win first, if any
- optionsUiSchema: UiSchema&lt;T, S, F>[] - The field's `uiSchema.anyOf`/`oneOf` entries, or `[]` where it gives none
- registry: Pick&lt;Registry&lt;T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'> - The registry containing `uiSchemaDefinitions`

#### Returns

- UiSchema&lt;T, S, F>[]: `optionsUiSchema`, or a copy with the merged entries where there are any, which `renderedOptionsUiSchema()` hands back as they stand where `optionsUiSchema` is empty or one it returned reordered, so `refs` then follows the options the field renders

### mergeSchemas()

Recursively merge deeply nested schemas.
The difference between mergeSchemas and mergeObjects is that mergeSchemas only concats arrays for values under the 'required' keyword, and when it does, it doesn't include duplicate values. NOTE: Uses shallow comparison for the duplicate checking.

#### Parameters

- obj1: object - The first object to merge
- obj2: object - The second object to merge

#### Returns

- GenericObjectType: The merged schema object

### mergeThemePresentation()

Merges the `ThemePresentation`s of a form's layers, the way `@rjsf/core` merges its own components with a theme's and a theme's with the `Form`'s props.
Declarations are merged part by part rather than replaced whole, so a theme declaring that its `CheckboxWidget` draws its errors keeps `@rjsf/core`'s declaration that it draws its label.
A part declared `undefined` is left to the layers beneath it, and a part no layer declares is left out of the merged entry, so spreading one over another declaration can't erase a part.
A layer's `default` is layered beneath that layer's own entry for every widget key any layer declares, and the layered `default`s are what a widget no layer declares draws.
So a theme's or the `Form` props' `default` overrides the parts it declares in the layers beneath it, even under a key one of them declares, while parts it doesn't declare keep theirs.
The layers' `fieldDefault`s are layered over one another only, since the field default sits beneath the merged field entries.
Neither a `default` nor a `fieldDefault` keeps an `uncheckedIsFalse` its layer gives it anyway, as a theme written in JavaScript can, since it describes one control and is declared under the key of the widget, or of a field drawing the control itself.
The top layer that declares a `selectedOptionDescription` gives it, and so does the top layer that declares a `fieldTemplateOrder`; each is left out where none does.

#### Parameters

- ...layers: readonly (ThemePresentation | undefined)[] - The presentations to merge, from the bottom; `undefined` entries are skipped

#### Returns

- MergedThemePresentation: The merged `default`, `widgets`, `fields` and `fieldDefault`, and the `selectedOptionDescription` and `fieldTemplateOrder` where a layer declares them

### nonEmptyErrorMessages()

Gets the error messages a `FieldErrorTemplate` draws: every message but an empty one, which would draw an empty item.
`''`, `null`, `undefined` and a boolean count as empty, while a numeric `0` is a message, as untyped error data, such as `extraErrors` parsed from a server response, can hold either.

#### Parameters

- errors: readonly E[] - The field's error messages

#### Returns

- E[]: The messages to draw

### noop()

A function that does nothing and returns `undefined`, useful as a placeholder for an optional callback or as the implementation of a mocked function.

#### Returns

- void

### normalizeUri()

Normalizes a URI for comparison, as the schema graph compares the URIs of the resources a root holds: the scheme and host are lowercased, a default port and dot segments are dropped, and percent-encoded unreserved characters are decoded.
A validator package that has to tell which resource of the root a `$ref` names uses it, with [resolveUri()](#resolveuri), to read the `$ref` as the form does.

#### Parameters

- uri: string - The URI to normalize

#### Returns

- string: The URI in the form two spellings of the same URI share

### numericWidgetStoresString\<S extends StrictRJSFSchema = RJSFSchema>()

Reports whether a widget that draws a number, such as a rating or a slider, writes its value as a string. The schema's type decides. With no type, or one that allows both, the numbers and numeric strings its `enum` or `const` lists decide, where they are all of one kind. Otherwise a type that allows both writes a number, and with no type there is only the value to go by, so it writes a number until it holds a string.

#### Parameters

- schema: S - The schema of the field
- value: unknown - The widget's value

#### Returns

- boolean: True if the widget writes a string

### offersClearButton()

Reports whether an input with `allowClearTextInputs` offers its clear button: when it shows a value.
A `number`, `date`, `datetime-local`, `month`, `time` or `week` input shows only a value in its type's [syntax](https://html.spec.whatwg.org/multipage/common-microsyntaxes.html) and blanks anything else, `false` included.
It reads that syntax alone, so a day past its month's end counts as shown.
Any other input shows whatever isn't an empty string.
A `range` or `color` input offers none, since it can't show an empty value.

#### Parameters

- inputValue: string | number - The input's `value`, as [toInputValue()](#toinputvalue) gives it
- [type]: string - Optional `type` of the input

#### Returns

- boolean: True if the input offers its clear button

### offsetTimeToLocalTime()

Strips a trailing timezone offset (`Z` or `+HH:MM`/`+HH`/`-HH:MM`/`-HH`) from a `time` string, returning the bare `HH:MM:SS` portion suitable for a native `<input type="time">`, which does not understand offsets.
An offset is only stripped after a time or a full `YYYY-MM-DD` day, so a bare day is returned unchanged.

#### Parameters

- time: string - A time string, optionally suffixed with a timezone offset

#### Returns

- string: The `time` string with any trailing offset removed

### omitConsumedStyling\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the `uiSchema` to hand a field's children with the class names and style the field's own `FieldTemplate` has already consumed removed from it, in all four spellings: `ui:classNames`, a bare `classNames`, `ui:style` and the `ui:options.classNames`/`ui:options.style` equivalents.
A child reading these off the `uiSchema` it receives would apply the same classes and style a second time, inside the wrapper already carrying them ([#439](https://github.com/rjsf-team/react-jsonschema-form/issues/439)).
The original object is returned whenever there is nothing to strip, so a field memoizing the result keeps the identity it had for the forms — the overwhelming majority — that declare no styling on the field at all.
`SchemaField` calls this for the `uiSchema` it passes down; a custom field that renders its own `FieldTemplate` and reads `ui:classNames`/`ui:style` off its `uiSchema` should do the same.

#### Parameters

- [uiSchema]: UiSchema&lt;T, S, F> | undefined - The uiSchema of the field whose `FieldTemplate` consumed the styling

#### Returns

- UiSchema&lt;T, S, F> | undefined: The uiSchema for the field's children, stripped of the consumed styling

### optionalControlsId()

Return a consistent `id` for the optional data controls `element`

#### Parameters

- id: string - The id of the parent component for the option
- element: 'Add' | 'Msg' | 'Remove' - The element type for which to generate the id

#### Returns

- string: The consistent id for the optional data controls element from the given `id` and `element` type

### optionDescriptionId()

Return a consistent `id` for the description a selected `anyOf`/`oneOf` option or the fallback UI's value field renders of its own, beneath a field that renders a different description under [descriptionId()](#descriptionid) for the same `id`.
Each further level showing a description of its own beneath those is numbered, so an option of an option that shows its own takes `optionDescription2`.
`@rjsf/core` doesn't render under this id yet; it is the id [resolveFieldPresentation()](#resolvefieldpresentation) plans for it.

#### Parameters

- id: string - The id of the field
- [depth=1]: number - How many fields above rendering the same `id` show a description of their own

#### Returns

- string: The consistent id for the option's own description element from the given `id` and `depth`

### optionHelpId()

Return a consistent `id` for the help a selected `anyOf`/`oneOf` option or the fallback UI's value field renders of its own, beneath a field that renders a different help under [helpId()](#helpid) for the same `id`.
Each further level showing a help of its own beneath those is numbered, so an option of an option that shows its own takes `optionHelp2`.
`@rjsf/core` doesn't render under this id yet; it is the id [resolveFieldPresentation()](#resolvefieldpresentation) plans for it.

#### Parameters

- id: string - The id of the field
- [depth=1]: number - How many fields above rendering the same `id` show a help of their own

#### Returns

- string: The consistent id for the option's own help element from the given `id` and `depth`

### optionId()

Return a consistent `id` for the `optionIndex`s of a `Radio` or `Checkboxes` widget

#### Parameters

- id: string - The id of the parent component for the option
- optionIndex: number - The index of the option for which the id is desired

#### Returns

- string: An id for the option index based on the parent `id`

### optionPlace\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the place in `rootSchema` of an option [`retrieveSchema()`](#retrieveschemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) handed out: the pointer [`getValidationTarget()`](#getvalidationtargets-extends-strictrjsfschema--rjsfschema) names it by.
An option built by merging lists, such as a field's own option merged with one a `then` or an `allOf` entry holds, has no place of its own, so it is named by the places of the options it was built from, in the order they were merged, joined by `+`, each empty where that option has none.
`@rjsf/core` keys the option a field stores for its list by these, so a pick made in one list isn't read as an index into another.

#### Parameters

- option: S - The option, as `retrieveSchema()` handed it out
- rootSchema: S - The root schema

#### Returns

- string: The option's place, empty where neither it nor any option it was built from has one

### optionSelectorId()

Return a consistent `id` for the selector a field renders to pick its `anyOf`/`oneOf` option, numbered from the second on, so a selector rendered for an option that is itself an `anyOf`/`oneOf` has an id of its own

#### Parameters

- id: string - The id of the field
- xxxOfKey: 'anyOf' | 'oneOf' - The keyword holding the options
- [depth=1]: number - How many selectors for the same keyword render `id`, this one included

#### Returns

- string: The consistent id for the option selector from the given `id`, keyword and `depth`

#### Example

```ts
import { optionSelectorId } from '@rjsf/utils';

optionSelectorId('root_pet', 'anyOf'); // 'root_pet__anyof_select'
optionSelectorId('root_pet', 'anyOf', 2); // 'root_pet__anyof_select2'
```

### optionsList\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Gets the list of options from the `schema`. If the schema has an enum list, then those enum values are returned.
If `ui:enumOrder` is provided, the options will be reordered accordingly.

If the schema has a `oneOf` or `anyOf` (`anyOf` wins when it has both, as it does in `isSelect()`), then the value is the list of either:

- The `const` values from the schema when its options are all constants, including an option that declares the property a selector names. When the options aren't all constants and there is no selector, there is no list and `undefined` is returned
- If the schema has a discriminator (or the uiSchema a `ui:optionsSchemaSelector`) and its options aren't all constants, the value of that property in each option: its `default`, else its `const`, else the only entry of its `enum`

Options that are all constants are reordered by `ui:enumOrder` as `enum` values are, unless any of them is read through a discriminator or `ui:optionsSchemaSelector`. An option whose `const` is an ajv `$data` reference is no constant, see `isConstantOptionList()`.
An ajv `$data` `enum` lists nothing, so its `anyOf`/`oneOf` is read instead.

An option is labelled with the first of its names. One with no name is labelled by `fallbackLabel`, or with its value (as JSON for an object or array) when there is no `fallbackLabel` or it returns `undefined`, where a constant option read through a selector is labelled with the value of its selector property instead, when that has one:

- An `enum` value's name is its non-empty `ui:enumNames` entry in the `uiSchema`
- A `oneOf`/`anyOf` option's name is the `ui:title` of its entry in `uiSchema.anyOf`/`uiSchema.oneOf`, then the `title` of its selector property when there is one, then its own `title`. An empty title is kept as the label

#### Parameters

- schema: S - The schema from which to extract the options list
- [uiSchema]: UiSchema&lt;T, S, F> - The optional uiSchema from which to get alternate labels for the options
- [fallbackLabel]: (value: unknown) => string | undefined - Labels an option that has no name. It is called once for each such option, before `ui:enumOrder` drops any, and for no other option. It is called with the option's value

#### Returns

- \{ schema?: S, label: string, value: unknown }[] | undefined: The list of options from the schema, or `undefined` when it has none

### orderProperties()

Given a list of `properties` and an `order` list, returns a list that contains the `properties` ordered correctly.
If `order` is not an array, then the untouched `properties` list is returned.
Otherwise `properties` is ordered per the `order` list, each listed property placed once, at its first entry.
Any `properties` that `order` doesn't list are placed at its first '\*', or at the end when it has none, so none is ever dropped.
A name in `order` that isn't among the `properties`, and every '\*' after the first, is ignored.

#### Parameters

- properties: string[] - The list of property keys to be ordered
- [order]: string[] - An array of property keys to be ordered first, with an optional '\*' property

#### Returns

- string[]: A list with the `properties` ordered

### padTimeSeconds()

Appends `:00` seconds to a bare time-of-day (`HH:MM`) or the time portion of a naive local date-time string (`...THH:MM`) that is missing them, since RFC 3339 requires seconds for both the `time` and `date-time` formats (independent of whether a timezone offset is present or required).

#### Parameters

- value: string - A time or date-time string, with or without seconds

#### Returns

- string: The value with `:00` appended if it was missing seconds, otherwise unchanged

### partId()

Generates the `id` of an element that is part of a field, such as its description or one of its controls, from the field's `id` and the name of the part. Every id `@rjsf/utils` derives from a field's id is built here, joined by `__`, which [fieldPathToId()](#fieldpathtoid) never writes into a field's own id, so a part's id can't be the id of another field. A theme or custom widget rendering an element of its own, such as a popup, takes its id from here. The part's name should hold no whitespace and no `__`.

#### Parameters

- id: string - The id of the field
- part: string - The name of the part

#### Returns

- string: The id of that part of the field

#### Example

```ts
import { partId } from '@rjsf/utils';

partId('root_when', 'time'); // 'root_when__time'
```

### pathToProperty()

Writes a list of path segments as the `property` of a validation error, the reverse of [`propertyToPath()`](#propertytopath).
Each key is written as `.key`, or in brackets and single quotes when it is empty or holds a `.`, `[` or `]`, with its `\` and `'` escaped by a backslash, so a key `a.b` and a key `a` holding `b` don't come out the same.

#### Parameters

- path: string[] - The list of path segments, such as `['a.b', 'name']`

#### Returns

- string: The `property`, such as `"['a.b'].name"`, or `''` for an empty path

#### Example

```ts
import { pathToProperty } from '@rjsf/utils';

pathToProperty(['list', '0', 'name']); // '.list.0.name'
pathToProperty(['a.b', 'name']); // "['a.b'].name"
pathToProperty([]); // ''
```

### pickGlobalUiOptions() {#pickglobaluioptions}

Picks the options a form reads from its root uiSchema's `ui:globalOptions`: the ones RJSF reads, which `GlobalUISchemaOptionsKeys` names, and the extension keys the form's theme and the `Form` itself declare.
Every other key is left out, so a global option RJSF reads only per field, such as `widget` or `placeholder`, reaches no field.
Such an option is warned about once, since a form that set one, such as a global `readonly`, would otherwise change with no sign of why.
An extension key that `RESERVED_UI_OPTION_NAMES` lists is left out too, with a warning: one of those per-field names, which every field would otherwise read as its own option, or `definitions` or `globalOptions`, which only the root uiSchema's `ui:` keys set.
`Form` builds its registry's `globalUiOptions` with it.

#### Parameters

- globalOptions: GlobalUISchemaOptions | undefined - The root uiSchema's `ui:globalOptions`
- [extensionKeys=[]]: readonly string[] - The extension keys the form's theme and the `Form` declare

#### Returns

- GlobalUISchemaOptions | undefined: The options picked, or undefined when `globalOptions` is not an object

### propertyToPath()

Converts the `property` of a validation error into its list of path segments, the way `toErrorSchema()` keys the errors it builds.
It splits on `.`, `[` and `]` as [toPath()](#topath) does, but reads a key in brackets and single quotes, as [`pathToProperty()`](#pathtoproperty) writes one, whole: `"['a.b'].name"` gives `['a.b', 'name']`.
A missing `property`, or one naming the root element (`''` or `'.'`), gives an empty path.

#### Parameters

- [property]: string | undefined - The `property` of an `RJSFValidationError`, such as `'.level1.level2[2].level3'`

#### Returns

- string[]: The list of path segments, such as `['level1', 'level2', '2', 'level3']`

#### Example

```ts
import { propertyToPath } from '@rjsf/utils';

propertyToPath('.level1.level2[2].level3'); // ['level1', 'level2', '2', 'level3']
propertyToPath("['a.b'].name"); // ['a.b', 'name']
propertyToPath(undefined); // []
propertyToPath('.'); // []
```

### rangeSpec\<S extends StrictRJSFSchema = RJSFSchema>()

Extracts the range spec information `{ step?: number, min?: number, max?: number }` that can be spread onto an HTML input from the range analog in the schema `{ multipleOf?: number, minimum?: number, maximum?: number }`. A numeric string counts as its number, and anything else an input can't show, such as an Ajv `$data` reference, sets nothing.

#### Parameters

- schema: S - The schema from which to extract the range spec

#### Returns

- RangeSpecType: A range specification from the schema

### ratingStarValues\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the values of the stars a rating widget draws, no more than the `stars` option, or the default 5 for a `stars` that isn't a number, and within 1-5.
They are the numbers the schema's `enum` or `const` lists that its bounds allow, leaving out, where its `type` decides whether a star writes a string or a number, those listed as the other. Where it lists none, they are each whole step the bounds allow, starting at its `minimum`, or the first whole number above its `exclusiveMinimum`, or 1 if it has neither. With a `multipleOf`, and for an `integer`, which takes whole multiples, they start at the first multiple the lower bound allows, or the first that is no less than 1 if there is no lower bound. Where there is none and the upper bound is below that, they start at the highest whole number or multiple the upper bound allows. A step is 1, or the first multiple of `multipleOf` that is no less.
At least one star is drawn, so a schema no such value meets draws one it rejects. A numeric string counts as its number.

#### Parameters

- schema: S - The schema of the field
- stars: unknown - The `stars` option

#### Returns

- number[]: The value of each star to draw, in order

### renderedOptionsUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the `uiSchema.anyOf`/`uiSchema.oneOf` entries of a field in the order of the options it renders, to look an option's entry up by its position among them with `selectOptionUiSchema()`.
An entry describes the option at its index in the field's list as written.
Where an `allOf` entry, or a `then` or `else`, holds a list beside the field's own, each option the field renders is one of its own options merged with one of the other list's, and it reads the entry of the option of its own list it was built from.
An option a merge hands back as another list writes it, as a `then` narrowing or reordering the list does, reads the entry of the option of the field's list it equals, else of the one it equals but for its annotations with the same `title`, else of the first such option no other reads, else of the first such option.
So does such an option merged again with another list, as a second `allOf` entry's.
Of the options equal but for their annotations to one option of the field's, an option that only names a definition by `$ref` read as that definition, the one rendered as written reads its entry, else those another list repeats under its `title` do, else the first, and any other, as one a `then` adds beside them, reads none.
The entries come back as they stand where the field declares no list of its own, as one whose lists sit only in `allOf` entries, or where an option can't be traced to that list, as under a `customMergeAllOf`, which keeps no record of what it built or handed back; each option then reads the entry at its own position.
A constant the field's view resolved from a `$ref` its own list writes, as a select of constants hands them out, reads that option's entry wherever it sits, under a `customMergeAllOf` too, so a `then` reordering `[$ref S, $ref A, $ref B]` to `[$ref B, $ref A]`, where `A` and `B` are constants, reads the entries of `B` and `A`.
Entries it returned reordered, and copies `mergeOptionDefinitions()` merged from them or from none, come back as they stand, so a field handed them, as a field named over a select of constants is by `SchemaField`, can pass them on to one that orders them again.
Entries [`withOptionListEntries()`](#withoptionlistentriest--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) recorded come back paired with the entries of the anyOf/oneOf option shown beside the field's object: each option reads the entries of the two options it was built from, the option's merged over the object's.

#### Parameters

- uiSchema: UiSchema&lt;T, S, F> | undefined - The field's uiSchema
- view: S - The field's schema as `retrieveSchema()` handed it out, or a copy of it keeping its `anyOf`/`oneOf` list, as a spread with a keyword of its own does, which is ordered as it is
- rootSchema: S - The root schema

#### Returns

- UiSchema&lt;T, S, F>[] | undefined: The entries in the order of the options the field renders, or `undefined` where `uiSchema` lists none

### renderedOptionTitles\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns, for each option a field renders, the title of an option built by merging lists, as `MultiSchemaField` and `LayoutMultiSchemaField` label it.
An option built by merging the field's own list with one an `allOf` entry, `then` or `else` holds is titled after each option it was built from, in the order they were merged, the names joined pairwise with `TranslatableString.MergedOptionTitle`: the field's own option by the `ui:title` of its `uiSchema.anyOf`/`uiSchema.oneOf` entry, merged with the `ui:definitions` entry its `$ref` names, each other option by the `ui:title` of the `ui:definitions` entry its `$ref` names, and either, where it has none, by its `title`, an option written as a `$ref` taking its definition's `title` where none is written beside it.
Where one of them is named, an untitled one is named by its place in its list with `TranslatableString.OptionPrefix`, as "A, Option 2".
Options equal but for their annotations are named once, by the one whose annotations the option renders, unless the field's uiSchema entry gives one a `ui:title`: a `then`, `else` or `dependencies` option over the option it is merged over, and otherwise the first the merge took, as an `allOf` keeps the first's; one with the same name only repeats the other.
An option repeating more than one option of a list it wins over renames none of them.
An option built from a single option, or from options with no two different names, has no title and is labelled as any other option is.
So is one whose entry has a `ui:title` where the field has no list of its own, as when its lists sit only in `allOf` entries, since the entries then describe the options at their positions.
Known limitation: an option a `then` narrows an `allOf` entry's list to, merged again with a second entry's list, is titled after the `title`s of the options it was built from, as "B, C", rather than by its `uiSchema` entry's `ui:title`.
Known limitation: a `title` written beside a field option's `$ref`, as `{ $ref: '#/$defs/S', title: 'Mine' }`, gives way to the definition's `title` where a `then`, `else` or `dependencies` list repeats the bare `$ref` after another list has merged with or relabelled the option, as an `allOf` entry's or a `dependencies` list does; the option's defaults are the definition's either way.

#### Parameters

- uiSchema: UiSchema&lt;T, S, F> | undefined - The field's uiSchema
- view: S - The field's schema as `retrieveSchema()` handed it out
- rootSchema: S - The root schema
- translateString: Registry&lt;T, S, F>['translateString'] - The registry's string translator
- [uiSchemaDefinitions]: Registry&lt;T, S, F>['uiSchemaDefinitions'] - The registry's `ui:definitions`, whose entry for an option written as a `$ref` titles it, one of the field's own list where its `uiSchema` entry gives no `ui:title`

#### Returns

- (string | undefined)[] | undefined: The title of each option, or `undefined` where the field offers no options

### rendersOwnFieldBesideOption\<S extends StrictRJSFSchema = RJSFSchema>()

Whether the field of `schema` renders a field of its own beside its selected `anyOf`/`oneOf` option, as an object's `ObjectField` does ([#5359](https://github.com/rjsf-team/react-jsonschema-form/issues/5359)).
Such a field shows its own properties and other keywords, so its option is read merged with the whole field; every other field leaves the whole field to the option as [getRenderedOptionSchema()](#getrenderedoptionschemas-extends-strictrjsfschema--rjsfschema) renders it.
`getRenderedOptionSchema()`, the defaults `getDefaultFormState()` computes, the `getUiRequiredErrorSchema()` walk and `MultiSchemaField` all read it to choose between the two, so none of them renders one option and seeds or walks another.
A `type` list holding `object` and another type, `null` included, renders no such field beside an option whose own types leave out `object`, wherever `object` sits in the list, and neither does an object the fallback UI's type selector pinned, which it marks `PINNED_TYPE_FLAG` ([#5725](https://github.com/rjsf-team/react-jsonschema-form/issues/5725)).
An option whose own types list `object` beside another type keeps that field beside it even while its own type selector is on the other type, so for such an option the list's order still decides: a list whose first type besides `null` is `object` renders the object's properties beside it, and any other order leaves the whole field to the option.

#### Parameters

- schema: S - The schema holding the options
- [option]: unknown - The option shown, without which, or for a boolean one, the answer is the schema's alone. One whose `$ref` is unresolved names no type, so it reads as an object

#### Returns

- boolean: True when the field renders a field of its own beside the option

### replaceEqualDeep\<T>()

Returns `next` with every subtree that is deeply equal to the corresponding subtree of `prev` replaced by the `prev` instance, so consumers comparing by reference (such as `React.memo` with shallow comparison) see unchanged data as unchanged.
When the whole value is unchanged, `prev` itself is returned.
Sharing happens for plain objects and arrays; equal-valued `Date`s and React elements of the same type, key and props retain the previous instance; any other object type is treated as opaque and `next` is kept.
Neither argument is mutated: when a container is only partially unchanged, a new container holding the retained children is returned.
This is structural sharing, as TanStack Query's `replaceEqualDeep` does for fetch results. `Form` applies it to the state it builds for a change, and `SchemaUtils.retrieveSchema()` to a recomputed schema.

#### Parameters

- prev: unknown - The previous value whose references should be retained where possible
- next: T - The newly computed value
- [unchanged]: unknown - A value `next` was derived from that already shares every subtree equal to `prev`'s with `prev`. A subtree of `next` that is its counterpart in `unchanged` is kept without being walked, so only what changed is compared. Pass it only when that precondition holds: a subtree it skips is never compared with `prev`, so one that does not share would keep its own instance

#### Returns

- T: `prev` when the values are deeply equal, otherwise `next` (or a copy of it) sharing every unchanged subtree with `prev`

### resetLogOnce()

Forgets every message `logOnce()` has already logged, so each will be logged again the next time it is seen.
Tests need it so each one sees its own warnings.
An app that swaps schemas at runtime needs it for the same reason the playground does: a wizard whose steps reuse the same field ids, a schema editor or a form builder would otherwise have the second schema's warnings held back by the first's.

### resolveDefaultWidget\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Computes the widget name a field falls back to when no `ui:widget` is specified, along with the `enumOptions` (if any) that back a `select`-like fallback.
The default is `select` when `schema` has enumerable options, the schema's `format` when a widget is registered for it under that name or as an alias of the type the schema resolves to, or `text` otherwise.
Where only the branches of an `if` list the options, the default is `select` when both its `then` and its `else` list some, or when the data's branch lists some and no text input holds them, as for objects, arrays, a `type` list naming no type a text input holds and a field naming no `type`.
The `enumOptions` are those of the data's branch, which are none for a field with no data; `getConditionBranches()` gives the branches to read the rest from.
A select's constants written as `$ref`s are listed from the retrieved schema, which holds them resolved, and a selector property written as a `$ref` is retrieved, so the option is labelled by the `title` it names.

#### Parameters

- schema: S - The retrieved schema for the field
- uiSchema: UiSchema&lt;T, S, F> | undefined - The uiSchema for the field
- schemaUtils: SchemaUtilsType&lt;T, S, F> - The `SchemaUtilsType` used to detect whether `schema` has enumerable options
- [registeredWidgets=\{}]: RegistryWidgetsType&lt;T, S, F> - A registry of widget name to `Widget` implementation

#### Returns

- \{ defaultWidget: string, enumOptions: EnumOptionsType&lt;S>[] | undefined }: The default widget name and the `enumOptions`, if any, computed along the way

### resolveFieldPresentation()

Builds a field's plan (`FieldPresentation`) of what draws its label, description, help and errors, and the attributes its control carries, from the declaration [getPresentationDeclaration()](#getpresentationdeclaration) resolved and the field's own text.
It predicts nothing: whether a part shows is decided from the decisions passed in, so a template and a widget reading the plan agree on it.
Each part is placed `template` or `self` by its declared owner, `above` when a field above rendering the same id already draws it, or `none`.

- The label shows where it has text and `showLabel` allows it. A label its template draws needs a control to name. It is `above`, under the id and text of the label drawn there, when the template of a field above rendering the same id already draws it, whoever would draw it here, so a widget that draws its own label doesn't name the control a second time; a level with no control, such as a container whose label is its own heading, keeps its label only when no field above already draws its text, or else is `above` under the id of the label that does. A label with a control to name takes [fieldLabelId()](#fieldlabelid); a heading takes [titleId()](#titleid), the id every title template renders it under, so a heading kept beneath a label above has an id of its own. A label of its own with a control to name takes `${id}__optionLabel` instead, numbered `__optionLabel2` and so on further down, when a field above draws a label under the id it would take, numbered by how many fields above draw one. The control points `aria-labelledby` at a label its template draws, or one above, when its declaration says so, when the control above was pointed at that label too, since its template may then draw it with no `for`, or when its id isn't the one that label's `for` names. The label's `requiredMarker` follows `required` whether or not there is a control, so a container's heading is marked too, and an `above` label carries the marker of the label drawn above along with its text and id, while the control's own `required` stays this level's.
- The description and help show where they have text, the description only where `showLabel` allows it, since `ui:label: false` hides both. Text any field above already shows is `above`, as is a part with no text under a field above that shows one. Text is compared with `===`, so an element `ui:help` is matched only by the same element, which an option inheriting its field's `uiSchema` carries; to repeat one in an option's own `uiSchema`, reuse the one element rather than writing the JSX again. Text of its own takes [optionDescriptionId()](#optiondescriptionid) or [optionHelpId()](#optionhelpid) when a field above shows text under the id it would take, numbered by how many fields above show text of their own, so each level's text has an id of its own.
- The errors are the field's own with `hideError` applied, or, under a field above, that field's, which it draws, unless it hides them while this field shows its own, which this field then draws. Beside the messages, `errors.own` says whether the field shows errors of its own, as its `ui:hideError` leaves them, whoever draws them: the error state of its wrapper and of the label and description drawn for it, where the messages may be those of a field above, which [fieldShowsOwnErrors()](#fieldshowsownerrors) reads for a widget.
- The control is described by the parts that render, here or above, which the plan lists as `describedBy`, and is `aria-invalid` whenever errors show. The errors come first, then the descriptions and helps in the order they are drawn: `templateOrder` is the order the `FieldTemplate` draws them in around its `children`, inside which a part a component draws itself and the levels below sit, so a part a field above draws after its `children` is listed after the option's own. A field below rendering the same id inherits `describedBy`, so a widget adds the ids of the elements it renders to describe its own control, such as its `examplesId()` list, with [getControlAttributes()](#getcontrolattributes) rather than through the plan.
- The plan records `showLabel` as resolved, so a widget reads whether `ui:label: false` hides its field's label and description from it. A control whose label it hides, with no label above naming it, takes the label's text as its `aria-label`, since hiding the label is a choice of layout, not of the control's name, or the `aria-label` of the nearest field above rendering the same id whose label is hidden too, as an option's control is named by its field's label while it shows; `getGroupAttributes()` puts it on a group's wrapper. A control the template labels and whose declaration says `labelledBy: 'aria-labelledby'` points `aria-labelledby` at the id its plan gives the label: [fieldLabelId()](#fieldlabelid), or `${id}__optionLabel` beneath a label a field above draws under that id.

#### Parameters

- inputs: FieldPresentationInputs - The `id`, the `declaration`, the `label` from [getFieldLabel()](#getfieldlabel), and the optional `showLabel` (resolved by the caller: the field's own `ui:label`, else the one the field above rendering the same id resolved to, since an option's `uiSchema` given per option doesn't carry the field's; a level's description is hidden by its own `showLabel` alone, not by a field above hiding the same text), `description`, `help`, `errors`, `hideError`, `hasControl`, `required` (the label's marker and the control's native attribute alike), `inherited` plan of the field above, `templateOrder` (the registry's `presentation.fieldTemplateOrder`, `['description', 'children', 'help']` by default) and `componentId` (the id the field's own component renders under, when it renders beside the field's `anyOf`/`oneOf` options under an `XxxOf` id, which the parts it draws itself take their ids from)

#### Returns

- FieldPresentation: The field's plan

### resolveUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Resolves the uiSchema for a given schema, considering `ui:definitions` stored in the registry.
Called at runtime for each field. When the schema contains a `$ref`, looks up the corresponding uiSchema definition from `registry.uiSchemaDefinitions` and merges it with local overrides.
For schemas with `oneOf`/`anyOf` branches, its own or those of an `allOf` member, also populates `uiSchema[keyword][i]` for branches whose `$ref` matches a definition, so `MultiSchemaField` can read dropdown option titles.
It populates none for a keyword that two lists, or a `then`/`else` or `dependencies` entry, offer, since the list the field shows then need not keep the written positions; `mergeOptionDefinitions()` merges those.
A `dependencies` entry's `oneOf` one of whose options declares the entry's key doesn't count, as the data picks one of its options to merge in rather than showing it, though a list one of its options offers does.
For a schema `retrieveSchema()` handed out narrowed or reordered, as an `allOf` beside the list narrows it, each branch's entry is populated at the index of the branch as written, where the entries describe them, unless `entriesOrdered` says they are in the order of the branches `schema` offers already.

Resolution order (later sources override earlier):

1. `ui:definitions[$ref]` - base definition from registry
2. `localUiSchema` - local overrides at current path

#### Parameters

- schema: S - The JSON schema (may contain `$ref` or `RJSF_REF_KEY`)
- rawLocalUiSchema: UiSchema&lt;T, S, F> | undefined - The uiSchema at the current path (local overrides)
- registry: Pick&lt;Registry&lt;T, S, F>, 'rootSchema' | 'uiSchemaDefinitions'> - The registry containing `uiSchemaDefinitions`
- [entriesOrdered=false]: boolean - Whether the `oneOf`/`anyOf` entries of `rawLocalUiSchema` are in the order of the branches `schema` offers, as `renderedOptionsUiSchema()` returns them, rather than in that of the list as written

#### Returns

- UiSchema&lt;T, S, F>: The resolved uiSchema with definitions merged in

### resolveUri()

Resolves the URI-reference `ref` against the base URI `base` as RFC 3986 does, accepting a relative `base` as a schema's `$id` may be, and returns `ref` as written for a base it cannot resolve against, such as an opaque `urn:` base with a relative-path `ref`.
It is how the schema graph reads a `$ref` or a nested `$id` against the resource around it.

#### Parameters

- base: string - The base URI, possibly relative or empty
- ref: string - The URI-reference to resolve

#### Returns

- string: The resolved URI

### resolveWidget\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the component that renders `widget` for `schema`, as the `Widget` of an object, throwing for a widget that is neither registered nor an alias, or that doesn't support the schema's type. Destructure
it in a component, e.g. `const { Widget } = resolveWidget(schema, widget, registry.widgets)`.

#### Parameters

- schema: RJSFSchema - The schema for the field
- [widget]: Widget&lt;T, S, F> | string - Either the name of the widget OR a `Widget` implementation to use
- [registeredWidgets=\{}]: RegistryWidgetsType&lt;T, S, F> - A registry of widget name to `Widget` implementation

#### Returns

- \{ Widget: Widget&lt;T, S, F> }: An object whose `Widget` is the `Widget` component to use

#### Throws

- An error if there is no `Widget` component that can be returned

### rootSchemaIdOf\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the id a validator registers the root schema under, which is the prefix [withRootIdRefPrefix()](#withrootidrefprefixs-extends-strictrjsfschema--rjsfschema) gives a local `$ref`: the root's own `$id` less any fragment, which names a place in the document rather than the document a pointer is read in, or the value of the `ROOT_SCHEMA_PREFIX` constant where that leaves nothing, as for no `$id`, an empty one, one that is only a fragment, such as `#root`, or one that is not a string, which an untyped caller may hand over.
So `http://example.com/root.json#foo` gives `http://example.com/root.json`.

#### Parameters

- rootSchema: S - The root schema

#### Returns

- string: The id the root is registered under

### schemaKey\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the key a validator caches a schema's compiled validation function under, and the key [getValidationSchemas()](#getvalidationschemass-extends-strictrjsfschema--rjsfschema) maps it into the compiled set under: its `$id` when it names something, and the hash of its content otherwise.
An empty `$id` names nothing, so a schema carrying one is keyed by its hash rather than sharing the empty key with every other such schema.
Two schemas sharing a key must validate the same way, so a schema derived from another in a way that changes its meaning carries an `$id` derived from its own content.

#### Parameters

- schema: S - The schema for which the validator cache key is desired

#### Returns

- string: The `$id` of the schema if it has a non-empty one, otherwise the hash of the schema

### schemaRequiresTrueValue\<S extends StrictRJSFSchema = RJSFSchema>() {#schemarequirestruevalue}

Check to see if a `schema` specifies that a value must be true. This happens when:

- `schema.const` is truthy
- `schema.enum` == `[true]`
- `schema.anyOf` or `schema.oneOf` has a single value which recursively returns true
- `schema.allOf` has at least one value which recursively returns true

#### Parameters

- schema: S - The schema to check

#### Returns

- boolean: True if the schema specifies a value that must be true, false otherwise

### selectedOptionDescriptionId()

Return a consistent `id` for the description of the option a select widget has selected, which describes that option rather than the field, so it can't share the field's [descriptionId()](#descriptionid).
[`SelectedOptionDescription`](#selectedoptiondescription) renders under it when its field's plan reaches it, and under `descriptionId()` without one.

#### Parameters

- id: string - The id of the field

#### Returns

- string: The consistent id for the selected option's description element from the given `id`

### selectOptionUiSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the uiSchema for the option at `index` from an already-resolved array of per-option uiSchemas: `optionsUiSchema[index]` when that array holds an entry at `index`, falling back to `uiSchema` itself otherwise.
This is the lookup half of `getOptionUiSchema()`, split out for a caller that has already derived, and memoized, its own `optionsUiSchema` array — `AnyOfField` and `MultiSchemaField` do, reusing it across a render — so it is not re-derived from `uiSchema` on every lookup.

#### Parameters

- optionsUiSchema: UiSchema&lt;T, S, F>[] | undefined - The already-resolved array of per-option uiSchemas, if any
- uiSchema: UiSchema&lt;T, S, F> | undefined - The parent uiSchema, if any, used as the fallback
- index: number - The index of the selected option within `optionsUiSchema`; a negative index, meaning no option is selected, always falls back to `uiSchema`

#### Returns

- UiSchema&lt;T, S, F> | undefined: The uiSchema to use for the selected option's own fields

### setByPath\<O>()

Sets `value` at `path` of `obj`, mutating and returning `obj`.
A bare string `path` is a single literal key, not a dotted path; use [toPath()](#topath) to split a dotted path string into segments first.
Missing intermediate containers are created: arrays when the next segment is a valid array index, plain objects otherwise, or always plain objects when `createIntermediateObjects` is true.
Every key of a plain object is written as an own property, a `__proto__` segment in any position included, which is defined through [setOwn()](#setown) rather than assigned, so no write reaches the prototype setter. `constructor` and `prototype` are legal JSON Schema property names and are written normally: intermediate containers are read as own properties only, so `['constructor', 'prototype', 'x']` shadows `constructor` with a fresh object instead of reaching `Object.prototype`.

#### Parameters

- obj: O - The object to modify
- path: ObjectPath - The single key or list of path segments at which to set the value
- value: unknown - The value to set
- [createIntermediateObjects=false]: boolean - When true, always create plain objects for missing intermediate containers, even for numeric path segments

#### Returns

- O: The mutated `obj`

#### Example

```ts
import { setByPath } from '@rjsf/utils';

setByPath({}, ['a', 'b'], 1); // { a: { b: 1 } }
setByPath({}, ['a', 0], 1); // { a: [1] }, a numeric next segment creates an array
setByPath({}, ['a', 0], 1, true); // { a: { 0: 1 } }, createIntermediateObjects forces an object
setByPath({}, 'a.b', 1); // { 'a.b': 1 }, a bare string is one literal key
```

### setOwn()

Writes `value` at `key` of a plain object `obj` as an own, enumerable data property, mutating `obj`.
A plain assignment to a `__proto__` key, which JSON-sourced data can hold, would reach the prototype setter and re-point `obj`'s prototype instead of adding the key, so that key is written through `Object.defineProperty`; every other key is assigned, so on an object whose prototype has a setter for the key, or that already holds the key as a non-enumerable property, it runs that setter or keeps those attributes.

#### Parameters

- obj: object - The object to write to
- key: string | number - The key to write, a path segment's array index included
- value: unknown - The value to store at `key`

#### Example

```ts
import { setOwn } from '@rjsf/utils';

const data = {};
setOwn(data, '__proto__', { x: 1 }); // data has an own __proto__ key, and its prototype is still Object.prototype
```

### setWarningOptions()

Sets which warnings [`logOnce()`](#logonce) throws rather than logs, for every form on the page, to surface the problems a v6 to v7 migration leaves, or to have a test suite fail on them.
It is a module-level setting rather than a form prop, since several warnings are raised where no form's options reach, so set it once from your app's development entry point or your test setup.
`resetLogOnce()` leaves it as it is.

A warning that flags a known problem has a stable ID, which ends its message, as in `ui:layoutGrid in "root_address" (address) is not an object, so the LayoutGridField renders nothing. [layout-grid-renders-nothing]`.
When `throwOn` selects that ID and `except` doesn't list it, `logOnce()` throws an `RJSFWarningError`, an `Error` carrying the warning's `id` and, as its `cause`, any error the warning was logged with.
The throw isn't remembered, so the warning throws again on the next render rather than passing silently.
A throw while rendering tears the form down unless an error boundary catches it, and one raised by an edit, such as adding an array item, throws out of that event handler and leaves the edit undone.
A warning without an ID never throws, so the warnings that come from the data or schema, such as a validator error, an `allOf` that can't be merged or a `$ref` that can't be resolved, can't take down a working form.
An ID names a kind of problem rather than one message, so excepting it lets through its later occurrences on other fields too.

```ts
import { setWarningOptions } from '@rjsf/utils';

setWarningOptions({ throwOn: ['migration'] }); // every migration warning throws
setWarningOptions({ throwOn: ['form-data-both-seeds'] }); // just this one, to fix one problem at a time
setWarningOptions({ throwOn: ['migration'], except: ['antd-span-twelfths'] }); // acknowledged: still logs
setWarningOptions({}); // the default: every warning logs
```

| Category    | What its warnings flag                                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `migration` | v6 code that now does something else, each named in the [v7 upgrade guide](../migration-guides/v7.x%20upgrade%20guide.mdx) entry that explains it |
| `config`    | a uiSchema or option RJSF ignores, whichever version the form was written for                                                                     |

| ID                                  | Category    | Warns that                                                                                                           |
| ----------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------- |
| `antd-span-twelfths`                | `migration` | an `@rjsf/antd` layout grid column's `span` is over 12, as one written in antd's 24ths is                            |
| `antd-span-own-width`               | `migration` | an `@rjsf/antd` layout grid column's `span` is ignored, since the column has a `flex` or a width of its own          |
| `create-schema-utils-validator-arg` | `migration` | `createSchemaUtils()` was passed a validator rather than a `SchemaContext`                                           |
| `ui-options-key-ignored`            | `migration` | `ui:options` holds `field`, `fieldReplacesAnyOrOneOf`, `definitions` or `globalOptions`, which it ignores            |
| `global-option-not-read`            | `migration` | `ui:globalOptions` holds a per-field or root-only key, such as `widget`, which it doesn't read                       |
| `layout-grid-renders-nothing`       | `migration` | a `LayoutGridField` has no `ui:layoutGrid` object, or a cell or `ui:condition` names no field                        |
| `option-field-ignored`              | `migration` | an `anyOf`/`oneOf` option's `ui:field` is ignored, since a field is already named for that path                      |
| `form-data-not-passed-through`      | `migration` | a custom field wrapping `ArrayField` or `ObjectField` didn't pass `formData` through unchanged                       |
| `form-data-both-seeds`              | `migration` | the `Form` was passed both `formData` and `initialFormData`                                                          |
| `form-data-ownership-changed`       | `migration` | the `Form` went from being passed `formData` to being passed none, or the reverse                                    |
| `live-validate-boolean`             | `migration` | the `Form` was passed `liveValidate` or `liveOmit` as a boolean, which it reads as off                               |
| `removed-form-prop`                 | `migration` | the `Form` was passed a prop it no longer reads, such as `extraErrorsBlockSubmit` or `experimental_customMergeAllOf` |
| `reset-seeded-with-event`           | `migration` | `FormRef.reset()` was passed an event, as it is when passed directly as an `onClick`                                 |
| `ui-root-field-id-removed`          | `migration` | the `Form`'s uiSchema sets `ui:rootFieldId`, which it no longer reads                                                |
| `global-ui-options-key-not-read`    | `config`    | `globalUiOptionsKeys` names a per-field or root-only key, so it isn't read from `ui:globalOptions`                   |
| `ui-widget-options-object`          | `config`    | `ui:widget` is a `{ component, options }` object                                                                     |
| `ui-widget-element`                 | `config`    | `ui:widget` is a React element rather than a component                                                               |
| `row-span-ignored`                  | `config`    | a `ui:row` has a `span`, which sizes only a `ui:col` or `ui:columns`                                                 |
| `layout-grid-cell-field-ignored`    | `config`    | a layout grid cell with discriminated `oneOf`/`anyOf` options names a `ui:field`, which it ignores                   |
| `ui-order-incomplete`               | `config`    | a `ui:order` with no `*` leaves out a declared property, which renders after the listed ones                         |

`WarningCategory` and `WarningId` are string-literal unions of the names above, so a typo fails type-checking. In a setup file in plain JavaScript, `setWarningOptions()` ignores a name it doesn't know and warns about it, and throws a `TypeError` for a `throwOn` or `except` that isn't an array.

#### Parameters

- [options=\{}]: WarningOptions - The warnings to throw for; left out, every warning logs
  - [throwOn=[]]: (WarningCategory | WarningId)[] - The categories and IDs of the warnings that throw an `RJSFWarningError`
  - [except=[]]: WarningId[] - The IDs that log as usual, even where `throwOn` selects them

### sharedCopyParts()

Returns the parts an option's scoring target holds once: each entry of the `definitions` or `$defs` at the target's top whose `$id` starts with the value of the `SHARED_COPY_ID` constant, `?rjsf-copy=`. A target holds them nowhere else, so a validator that has to treat them specially, such as one reading an identifier from draft-04's `id`, reads them from here. A schema that is no such target holds none.

#### Parameters

- schema: unknown - A schema handed to a validator, such as one `getValidationSchemas()` lists

#### Returns

- SharedCopyPart[]: Each part, with the `container` (`definitions` or `$defs`) holding it, the object `held` under that keyword, the `name` it is held under and its `id`, none where the schema holds none

### shouldRenderOptionalField\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Determines whether the field information from the combination of `schema` and `required` along with the
`enableOptionalDataFieldForType` settings from the global UI options in the `registry` all indicate that this field
should be rendered with the Optional Data Controls UI. The root field never is, nor is an `additionalProperties` entry `retrieveSchema()` stubbed.

#### Parameters

- registry: Registry&lt;T, S, F> - The `registry` object
- schema: S - The schema for the field
- required: boolean - Flag indicating whether the field is required
- uiSchema: UiSchema&lt;T, S, F> | undefined - The uiSchema for the field, if any
- fieldPath: FieldPath - The `FieldPath` of the field, which is `ROOT_FIELD_PATH` for the root field

#### Returns

- boolean: True if the field should be rendered with the optional field UI, otherwise false

### templateDrawsDescription\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#templatedrawsdescription}

Whether a `FieldTemplate` draws the description it is handed: where the field's plan says the template draws it, or, for a template rendered without a plan, as one rendered outside `SchemaField` is, where it draws the label, since the deprecated `displayLabel` gates both there.

#### Parameters

- props: Pick&lt;FieldTemplateProps&lt;T, S, F>, 'displayLabel' | 'presentation'> - The template's `displayLabel` and `presentation`

#### Returns

- boolean: True when the template draws the description

### templateDrawsLabel\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#templatedrawslabel}

Whether a `FieldTemplate` draws its field's label: where the field's plan says the template draws it, or, for a template rendered without a plan, as one rendered outside `SchemaField` is, where the deprecated `displayLabel` says so.
Read it rather than `displayLabel`, which stays through v7 only for a template rendered without a plan.

#### Parameters

- props: Pick&lt;FieldTemplateProps&lt;T, S, F>, 'displayLabel' | 'presentation'> - The template's `displayLabel` and `presentation`

#### Returns

- boolean: True when the template draws the label

### templateDrawsPlannedLabel\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#templatedrawsplannedlabel}

Whether a `FieldTemplate` in a theme whose widgets draw their own label draws the field's label: only where the field's plan gives the label to the template and there is label text to draw.
Unlike [`templateDrawsLabel()`](#templatedrawslabel), it draws none for a template rendered without a plan: such a theme's widgets then draw their own label, which one drawn from the deprecated `displayLabel` would repeat.

#### Parameters

- props: Pick&lt;FieldTemplateProps&lt;T, S, F>, 'label' | 'presentation'> - The template's `label` and `presentation`

#### Returns

- boolean: True when the template draws the label

### templateLabelFor\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#templatelabelfor}

The `for` of the label a `FieldTemplate` draws: the field's `id`, except where the field's plan names the control through `aria-labelledby`, as for a group of radios or checkboxes, whose wrapper carries the `id` and isn't an element a `for` can label.
That label names the control through its own `presentation.label.id` instead.

#### Parameters

- props: Pick&lt;FieldTemplateProps&lt;T, S, F>, 'id' | 'presentation'> - The template's `id` and `presentation`

#### Returns

- string | undefined: The `for` of the template's label, or undefined when it should have none

### templateMarksRequired\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#templatemarksrequired}

Whether a `FieldTemplate`, or a widget drawing its own label, marks that label as required: where the field's plan says so, which leaves the marker off a control declared `uncheckedIsFalse` whose schema doesn't demand `true`, unless `ui:required: true` asks for it while it holds no value ([#5388](https://github.com/rjsf-team/react-jsonschema-form/issues/5388)), and off a level whose field above already draws it, and puts it on the label an `anyOf`/`oneOf` selector draws for its field ([#5573](https://github.com/rjsf-team/react-jsonschema-form/issues/5573)), or, for one rendered without a plan, where the field is `required`. A widget keeps its control's own `required` apart from this.

#### Parameters

- props: Pick&lt;FieldTemplateProps&lt;T, S, F>, 'required' | 'presentation'> - The component's `required` and `presentation`

#### Returns

- boolean: True when the label carries the required marker

### titleDrawsOptionalDataControl\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#titledrawsoptionaldatacontrol}

Whether an `ArrayFieldTemplate` or `ObjectFieldTemplate` lays out its optional data control in its heading, the one it draws for the `title` its field hands it.
A readonly or disabled container, and one drawing no heading, as under `ui:label: false` or where a field above draws the text, lays the control out with its items or properties instead, so the control isn't dropped with the heading.

#### Parameters

- props: Pick&lt;ContainerFieldTemplateProps&lt;T, S, F>, 'title' | 'readonly' | 'disabled'> - The template's `title`, `readonly` and `disabled`

#### Returns

- boolean: True when the heading lays out the optional data control

### titleId()

Return a consistent `id` for the field title element.

#### Parameters

- id: string - The id of the field

#### Returns

- string: The consistent id for the field title element from the given `id`

### toConstant\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the constant value from the schema when it is either a single value enum or has a const key.
Otherwise, throws an error.

#### Parameters

- schema: S - The schema from which to obtain the constant value

#### Returns

- string | number | boolean: The constant value for the schema

#### Throws

- Error when the schema does not have a constant value

### toErrorList\<T = unknown>()

Converts an `errorSchema` into a list of `RJSFValidationErrors`.
The errors of an array's items are listed whether the `errorSchema` keys them by index in an object, as `toErrorSchema()` does, or holds them in an array

#### Parameters

- [errorSchema]: ErrorSchema&lt;T> - The `ErrorSchema` instance to convert
- [fieldPath=[]]: string[] | undefined - The current field path, defaults to [] if not specified

#### Returns

- RJSFValidationError[]: The list of `RJSFValidationError`s extracted from the `errorSchema`

### toErrorSchema\<T = unknown>() {#toerrorschema}

Transforms a RJSF validation errors list into an `ErrorSchema`

```ts
const changesThis = [
  { property: '.level1.level2[2].level3', message: 'err a', stack: '.level1.level2[2].level3 err a' },
  { property: '.level1.level2[2].level3', message: 'err b', stack: '.level1.level2[2].level3 err b' },
  { property: '.level1.level2[4].level3', message: 'err b', stack: '.level1.level2[4].level3 err b' },
];
const intoThis = {
  level1: {
    level2: {
      2: { level3: { errors: ['err a', 'err b'] } },
      4: { level3: { errors: ['err b'] } },
    },
  },
};
```

#### Parameters

- errors: RJSFValidationError[] - The list of RJSFValidationError objects

#### Returns

- ErrorSchema&lt;T>: The `ErrorSchema` built from the list of `RJSFValidationErrors`

### toFieldPath()

Appends `segment` to `parentPath`, returning the `FieldPath` of the child field. Property names are separated by `.` and array indexes are bracketed, so `toFieldPath('firstName', toFieldPath(0, toFieldPath('friends')))` is `friends[0].firstName`. A property name containing `\`, `.`, `[` or `]` is backslash-escaped. `''` is a property name like any other, so `toFieldPath('', toFieldPath('a'))` is `a.` and `toFieldPath('')` is a lone `.`, which keeps a root-level property named `''` distinct from the root path itself.

#### Parameters

- segment: string | number - The property name or array index of the field
- [parentPath=ROOT_FIELD_PATH]: FieldPath - The optional `FieldPath` of the parent field

#### Returns

- FieldPath: The `FieldPath` of the field

### toInputValue()

Turns a widget's `value`, which can hold anything, into what an input's `value` prop accepts.
A string or a number is kept, so a numeric input stays numeric, a boolean, a bigint or a `Date` is stringified and an array joined with commas the way React renders them, so a hidden multi-select still submits its items, and anything else, `undefined` and `null` included, becomes an empty string.

#### Parameters

- value: unknown - The widget's value

#### Returns

- string | number: The value for an input's `value` prop

### toNumericValue()

Reads a widget's `value` as a number, for a widget that draws one such as a slider or a rating. A finite number is kept and a plain decimal string, such as `'7'`, `' -2.5 '` or `'.5'`, counts as its number. Anything else is no number, including a hex, binary, octal, exponent or `Infinity` string such as `'0x3'` or `'1e1'`.

#### Parameters

- value: unknown - The widget's value

#### Returns

- number | undefined: The number `value` holds, or `undefined` if it holds none

### toPath()

Converts a dotted path string into its list of path segments; read the `property` of a validation error with [`propertyToPath()`](#propertytopath), which reads a key written in brackets and single quotes whole.
Array indexes may be written bracketed (`'a[0].b'`) or dotted (`'a.0.b'`), and empty segments — from a leading `.`, a trailing `.` or a `..` run — are dropped.
Dots and brackets are always separators, so quoted keys are not recognized and keys containing dots must be addressed with a segment list instead of a string.

#### Parameters

- path: string - The string path to convert, such as `'.level1.level2[2].level3'`

#### Returns

- string[]: The list of path segments, such as `['level1', 'level2', '2', 'level3']`

#### Example

```ts
import { toPath } from '@rjsf/utils';

toPath('.level1.level2[2].level3'); // ['level1', 'level2', '2', 'level3']
toPath('a.0.b'); // ['a', '0', 'b']
```

### typeChangeClears()

Says whether a field's `type` changing from `oldType` to `newType` clears `value`: the new one leaves out a type the old one names, a `number` counting as naming `integer`, and can't hold the value itself.
A schema declaring no type holds any value, on either side. A `value` of `undefined` is none the new type can hold.
This is how `sanitizeDataForNewSchema()` and `Form` judge a property and an array item alike.

#### Parameters

- oldType: unknown - The `type` a schema declared before the change, a type name or a list of them
- newType: unknown - The `type` it declares after the change, a type name or a list of them
- value: unknown - The value the field holds
- [isNullable=false]: boolean - Whether the new schema declares `nullable: true`, which holds a `null` its `type` doesn't

#### Returns

- boolean: Whether the type change clears the value

### uiBooleanOption()

Reads a boolean `ui:` option, such as `ui:required`, `ui:hideError` or `ui:label`, the way JavaScript reads a condition.
uiSchemas are often untyped JSON, so an option typed `boolean` may hold `0`, `1`, `null` or a string at runtime.

`null` becomes `false`. For options where `null` means unset, such as `ui:disabled`, `ui:readonly` and `ui:autofocus`, apply the inherited fallback before calling this helper: `uiBooleanOption(option ?? inheritedValue)`.

#### Parameters

- value: unknown - The option's value, as read from the uiSchema

#### Returns

- boolean | undefined: `undefined` when the value is `undefined`, so callers can fall back with `??`, otherwise `Boolean(value)`

#### Example

```ts skip-check
import { getUiOptions, uiBooleanOption } from '@rjsf/utils';

uiBooleanOption(getUiOptions(uiSchema).required) ?? schemaRequired; // schemaRequired when unset
uiBooleanOption(0); // false
uiBooleanOption('false'); // true, a non-empty string is truthy
```

### unsetByPath()

Removes the own property at `path` of `obj`, mutating `obj`.
A bare string `path` is a single literal key, not a dotted path; use [toPath()](#topath) to split a dotted path string into segments first.

#### Parameters

- obj: unknown - The object to modify
- path: ObjectPath - The single key or list of path segments at which to remove the property

#### Returns

- boolean: True if the property was removed or did not exist, otherwise false. A non-configurable property returns false rather than throwing in strict mode

#### Example

```ts
import { unsetByPath } from '@rjsf/utils';

const obj = { a: { b: 1 } };
unsetByPath(obj, ['a', 'b']); // true, obj is now { a: {} }
unsetByPath(obj, ['a', 'missing']); // true, nothing to remove
```

### unwrapErrorHandler\<T = unknown>()

Unwraps the `errorHandler` structure into the associated `ErrorSchema`, stripping the `addError()` functions from it.
An array of the handlers of an array field's items, which a `customValidate` may return, is unwrapped into the object keyed by index that `toErrorSchema()` builds.
A `null` or `undefined` child, such as the entry such an array holds for an item without errors, is left out.
What sits under `__errors` is a leaf, as every other walk of an `ErrorSchema` reads it.

#### Parameters

- errorHandler: FormValidation&lt;T> - The `FormValidation` error handling structure

#### Returns

- ErrorSchema&lt;T>: The `ErrorSchema` resulting from the stripping of the `addError()` function

### useAltDateWidgetProps\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Hook which encapsulates the logic needed to render an `AltDateWidget` with optional `time` elements. It contains
the `state` of the current date(/time) selections in the widget. It returns a `UseAltDateWidgetResult` object
that contains the `elements: DateElementProp[]`, three callbacks needed to change one of the rendered `elements`
and to handle the clicking of the `clear` and `setNow` buttons, and `buttonsDisabled`, which is true when the widget is
disabled or read-only, so those buttons can be rendered disabled.

#### Parameters

- props: WidgetProps&lt;T, S, F> - The `WidgetProps` for the `AltDateWidget`

#### Returns

- UseAltDateWidgetResult: The `UseAltDateWidgetResult` to be used within a `AltDateWidget` implementation

### useFileWidgetProps()

Hook which encapsulates the logic needed to read and convert a `value` of `File` or `File[]` into the
`filesInfo: FileInfoType[]` and the two callback implementations needed to change the list or to remove a
`File` from the list. To be used by theme specific `FileWidget` implementations.

#### Parameters

- value: unknown - The current value of the `FileWidget`: a data URL or a list of them, anything else holding no files
- onChange: (value?: unknown) => void - The onChange handler for the `FileWidget`, given the stored items as they are, so an item that isn't a data URL is kept
- [multiple=false]: boolean - Flag indicating whether the control supports multiple selections

#### Returns

- UseFileWidgetPropsResult: The `UseFileWidgetPropsResult` to be used within a `FileWidget` implementation, whose `handleRemove` takes the index of a file in its `filesInfo`

### useOptionFocusHandlers\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Hook which builds the focus and blur handlers of the options of a widget that renders one focusable element per option,
such as a `CheckboxesWidget`. Each handler reports its option's value from `enumOptions`, rather than decoding the
focused element's DOM `value`, so it holds whether or not a theme's component forwards that attribute. To be used by
theme specific `CheckboxesWidget` implementations.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'options' | 'onFocus' | 'onBlur'> - The `id`, `options`, `onFocus` and
  `onBlur` from the `WidgetProps` of the widget

#### Returns

- UseOptionFocusHandlersResult: The `focusHandlers` and `blurHandlers` arrays, holding the `onFocus` and `onBlur` handler of each option by its position

### useSelectFocusHandlers\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Hook which builds the focus and blur handlers of a select widget whose focused element carries no option value of its
own, such as a trigger button or a custom combobox. The widget's `value` is already form data rather than a DOM value,
so it's reported as it is, with no selection read as the `emptyValue` option the way a native select reports its
decoded empty selection. To be used by theme specific `SelectWidget` implementations.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'id' | 'value' | 'options' | 'onFocus' | 'onBlur'> - The `id`, `value`,
  `options`, `onFocus` and `onBlur` from the `WidgetProps` of the `SelectWidget`

#### Returns

- UseSelectFocusHandlersResult: The `handleFocus` and `handleBlur` callbacks that report the widget's form data value

### useTimeWidgetProps\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Hook which encapsulates the logic needed to compute the local (offset-free) display value of a `time` widget, and to
transform a newly entered value into a value compliant with the JSON Schema `time` format (RFC 3339 `full-time`,
which requires seconds and a timezone) or, when `schema.format` is `iso-time`, into one still padded with seconds but
without a forced timezone, since that format's timezone is optional. To be used by theme specific `TimeWidget`
implementations.

#### Parameters

- props: WidgetProps&lt;T, S, F> - The `WidgetProps` for the `TimeWidget`

#### Returns

- UseTimeWidgetPropsResult: The `UseTimeWidgetPropsResult` to be used within a `TimeWidget` implementation

### utcToLocal()

Converts a UTC date string, an epoch number or a `Date` into a local Date format

#### Parameters

- jsonDate: unknown - A UTC date string, an epoch number in milliseconds or a `Date`. Any other value is handed to the `Date` constructor, so an object whose `valueOf()` gives an epoch, such as a moment, dayjs or Luxon object or a `Date` from another realm, converts too. A string goes through `Date`'s string parsing, so an epoch written as text, such as `'0'`, isn't read as an epoch; what text outside the ISO format means is up to the engine, and V8 reads `'0'` as the year 2000

#### Returns

- string: An empty string when `jsonDate` is `undefined`, `null`, a boolean or a `Boolean` object, when `Date` can't convert it (a bigint, a symbol or an object with no primitive value), when it doesn't parse to a valid date, or when its local year is before 1. Otherwise a date string in local format

### validationDataMerge\<T = unknown>()

Merges the errors in `additionalErrorSchema` into the existing `validationData` by combining the hierarchies in the two `ErrorSchema`s and then appending the error list from the `additionalErrorSchema` obtained by calling `toErrorList()` on the `errors` in the `validationData`.
The existing `errors` are always kept, also when their `errorSchema` is empty, as it is when a `transformErrors` clears every `message`.
An array either `ErrorSchema` holds for the items of an array field is returned as the object keyed by index that `toErrorSchema()` builds, so it neither replaces the other's errors for those items nor is appended to an array of them, and the result has that shape whether or not there is anything to merge.
A `null` or `undefined` either `ErrorSchema` holds for an item or field without errors is left out of the merge rather than replacing the other's errors there.
If no `additionalErrorSchema` is passed, or one that holds nothing, then `validationData` itself is returned when its `errorSchema` holds no such array and no `null` or `undefined`.

#### Parameters

- validationData: ValidationData&lt;T> - The current `ValidationData` into which to merge the additional errors
- [additionalErrorSchema]: ErrorSchema&lt;T> | undefined - The optional additional set of errors in an `ErrorSchema`
- [preventDuplicates=false]: boolean - Optional flag, if true, leaves out of both the merged `ErrorSchema` and the appended errors the messages the existing `errorSchema` already holds under the same keys

#### Returns

- ValidationData&lt;T>: The `validationData` with the additional errors from `additionalErrorSchema` merged into it, if provided.

### widgetAriaProps()

Return the `aria-label`, `aria-labelledby`, `aria-describedby` and `aria-invalid` a `SelectWidget` gives the element a screen reader focuses, all of which belong on that element.
A select its field's plan reaches takes the attributes [getControlAttributes()](#getcontrolattributes) gives its control, with the ids its caller passed, then the selected option's description id, added to the plan's describers, each id once, and the caller's `aria-label` over the plan's unless it is empty.
A select shows its value rather than a name, so where neither gives one, it takes a name as `widgetAriaProps()` gives it: none where a label names it, whether the select draws it, as [widgetDrawsLabelText()](#widgetdrawslabeltext) says, or the template does, else the field's label, its `placeholder` or the translated `TranslatableString.SelectPlaceholder`.
A select rendered inside another widget, such as each date part of an `AltDateWidget`, has an id of its own that no help or error element is rendered for, so `DateElement` gives it a plan of its own, through which it is described by its field's parts.
Without a plan, the caller's ids, even an empty `aria-describedby`, replace the `getControlDescribedBy({ id: props.id })` a select rendered without one falls back to, whose ids no element may have.
The selected option's description id, [selectedOptionDescriptionId()](#selectedoptiondescriptionid) under its field's plan and `descriptionId(props.id)` without one, is added only while the select shows that description, the one element it renders itself: a date part, a `multiple` select, one whose label is hidden and one whose selected option has no description render none, and its id may be another field's description id.
Under a plan it is listed where it is drawn, so a screen reader announces it in the order it is shown, among the description and help of its plan and of the plans above it. The select sits in its template's `children`, so it is listed after the parts the registry's `presentation.fieldTemplateOrder` draws before them and before those it draws after them, at every level. Of the parts the select draws itself, it is listed before the help, and after the description unless `presentation.selectedOptionDescription` is `'beforeDescription'`. With none of them it is listed last.
A part a field above draws itself, as an `anyOf`/`oneOf` field's selector does above the select, is listed before it whatever the placement.
Every theme's `SelectWidget` gives the result to its control, and a replacement `SelectWidget` should do the same; no other widget is required to.

#### Parameters

- props: WidgetAriaPropsInput&lt;T, S, F> - The widget's props, of which `id`, `presentation`, `aria-label`, `aria-describedby`, `label`, `placeholder` and those `SelectedOptionDescription` reads (`multiple`, `hideLabel`, `options`, `registry`, `uiSchema` and `value`) are used

#### Returns

- \{ 'aria-label'?: string, 'aria-describedby'?: string, 'aria-labelledby'?: string, 'aria-invalid'?: true }: The props to spread on the focused element

#### Example

```ts skip-check
import { widgetAriaProps } from '@rjsf/utils';

// `props` are the `WidgetProps` of a `SelectWidget` with the id `root`, rendered by a field
widgetAriaProps(props); // { 'aria-label': undefined, 'aria-describedby': 'root__error root__description root__help' }
// `partProps` are those of the year select of an `AltDateWidget`, which its `DateElement` names and describes
widgetAriaProps(partProps); // { 'aria-label': 'When, year', 'aria-describedby': 'root_when__error root_when__description root_when__help' }
```

### widgetDrawsLabel\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#widgetdrawslabel}

Whether a widget draws its field's label itself: where the field's plan says the widget draws it, or, for a widget rendered without a plan, unless the deprecated `hideLabel` turns it off.
It is false for a label the field component handing it the plan draws itself, as the plan's `drawnByField` says, so a custom field that draws its label and spreads its props into a widget shows the label once.
Read it rather than `hideLabel`, which stays through v7 only for a widget rendered without a plan.
A field with no label can still leave its description to the widget, so a widget that draws its own description takes it from [getWidgetDescription()](#getwidgetdescription) rather than gating it on this.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'hideLabel' | 'presentation'> - The widget's `hideLabel` and `presentation`

#### Returns

- boolean: True when the widget draws the label

### widgetDrawsLabelText\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#widgetdrawslabeltext}

Whether a widget draws a label of its own with text in it: where [widgetDrawsLabel()](#widgetdrawslabel) says it draws its field's label and that label has text.
A label holding only a required field's `*` would name the control "star", so a widget draws none in its place.

#### Parameters

- props: Pick&lt;WidgetProps&lt;T, S, F>, 'label' | 'hideLabel' | 'presentation'> - The widget's `label`, `hideLabel` and `presentation`

#### Returns

- boolean: True when the widget draws a label with text

### withOptionListEntries\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns a copy of the `uiSchema.anyOf`/`uiSchema.oneOf` entries an object gives a property it declares, recorded with the entries the anyOf/oneOf option shown beside the object gives the list its own declaration of the property writes under the same keyword.
The object's field renders such a property once, met with the option's declaration, so a list both write is paired; [`renderedOptionsUiSchema()`](#renderedoptionsuischemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) then reads each pair's entry from both lists, the option's merged over the object's, and [`renderedOptionTitles()`](#renderedoptiontitlest--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) names each half of a pair by its own entry.
`ObjectField` and a `LayoutGridField` cell hand a shared property such a copy.

#### Parameters

- entries: readonly UiSchema&lt;T, S, F>[] - The object's entries for the property's list, or `[]` where it gives none
- declaration: unknown - The option's declaration of the property, as the root schema holds it
- optionEntries: readonly UiSchema&lt;T, S, F>[] - The option's entries for the list its declaration writes

#### Returns

- UiSchema&lt;T, S, F>[]: The recorded copy of `entries`

### withOptionSelectorSchema\<S extends StrictRJSFSchema = RJSFSchema>()

Returns the `option` with its selector property read as [getOptionSelectorSchema()](#getoptionselectorschemas-extends-strictrjsfschema--rjsfschema) reads it, so a selector written as a `$ref` is retrieved.
`optionsList()` has no root schema to retrieve one with, so an option passed through this first is labelled by the `title` its selector names.

#### Parameters

- option: S - The option, retrieved
- selectorField: string - The name of the selector property
- retrieve: (selector: S) => S - Retrieves a selector written as a `$ref`

#### Returns

- S: The option, with its selector retrieved, or the option itself where its selector is written in place or it declares none

### withoutFieldOptions\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the uiSchema an `anyOf`/`oneOf` option's fields read, given the one `selectOptionUiSchema()` or `getOptionUiSchema()` picked for it.
Where that is the field's own uiSchema, which an option with no entry of its own falls back to, it is taken without the field's `keyword` list, which describes the field's options rather than any the option offers in turn.
The same object is handed back where there is no list to drop.

#### Parameters

- optionUiSchema: UiSchema&lt;T, S, F> | undefined - The uiSchema picked for the option
- uiSchema: UiSchema&lt;T, S, F> | undefined - The field's uiSchema
- keyword: 'oneOf' | 'anyOf' - Which of `oneOf`/`anyOf` the field offers its options under

#### Returns

- UiSchema&lt;T, S, F> | undefined: `optionUiSchema`, without the field's `keyword` list where it is the field's uiSchema

### withRootIdRefPrefix\<S extends StrictRJSFSchema = RJSFSchema>()

Recursively prefixes every `$ref` local to the root document, one starting with `#`, with the id a validator registers `rootSchema` under, as [rootSchemaIdOf()](#rootschemaidofs-extends-strictrjsfschema--rjsfschema) returns it: the root's own `$id` less any fragment, or the value of the `ROOT_SCHEMA_PREFIX` constant where that leaves nothing.
So `withRootIdRefPrefix({ $ref: '#/if' }, { $id: 'http://example.com/root.json#' })` gives `{ $ref: 'http://example.com/root.json#/if' }`.
A relative `$ref`, such as `kinds.json#/definitions/cat`, is resolved against that id, unless the root has no `$id` naming a document, so that id is `ROOT_SCHEMA_PREFIX`, so it names the resource the root embeds rather than one beside the schema holding it.
A validator applies it to a schema it validates beside `rootSchema`, so that a `$ref` local to the root resolves against the root whatever the schema holding it is registered as.
A `$ref` starting with `?rjsf-copy=`, the value of the `SHARED_COPY_ID` constant, which names a part an option's scoring copy holds once by the `$id` the copy gives it, is left as written, so it resolves inside the schema whatever id the root is registered under; a local one inside that part still names the root. Only a `$ref` naming the part whole is supported: the live and precompiled validators need not resolve one with a fragment after it, such as `?rjsf-copy=<hash>#/properties/x`, alike. That is how an option's scoring copy names a part it reaches along several paths, see [getFirstMatchingOption()](#getfirstmatchingoptiont--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype).
A `$ref` that a subschema of `rootSchema` holds below an `$id` of its own, the subschema's or its resource's, resolves against that resource, which the subschema handed over no longer sits under, so it is spelled as the pointer to its target in the root, prefixed with the id: with `$id: 'https://example.com/root.json'` and `$defs: { pet: { $id: 'pet.json', $defs: { cat: { const: 'cat' } }, properties: { kind: { $ref: '#/$defs/cat' } } } }`, the `kind` subschema gives `{ $ref: 'https://example.com/root.json#/$defs/pet/$defs/cat' }`.

#### Parameters

- schemaNode: S - The object node to which the prefix is added when a `$ref` is part of it
- rootSchema: S - The root schema the local `$ref`s name
- [rootId=rootSchemaIdOf(rootSchema)]: string - The id the validator registers `rootSchema` under, where it is not the one `rootSchemaIdOf()` gives

#### Returns

- S: A copy of the `schemaNode` with updated `$ref`s

## Validator-based utility functions

Every function in this group takes a [`SchemaContext`](#types) as its first parameter, holding the `validator` along with the `customMergeAllOf`, `defaultFormStateBehavior` and `additionalPropertiesWhenAbsent` settings of the form.
The function passes that `SchemaContext` along whole to every other schema function it calls, so those settings reach every schema it resolves.

```ts skip-check
import { getDefaultFormState, retrieveSchema } from '@rjsf/utils';

const context: SchemaContext = { validator, customMergeAllOf, defaultFormStateBehavior };

const resolvedSchema = retrieveSchema(context, schema, rootSchema, formData);
const defaults = getDefaultFormState(context, { schema, formData, rootSchema });
```

`getDefaultFormState()` takes the rest of its parameters as a props object, since so many of them are optional; the others keep theirs positional.

Each function in this group that is also a method of `SchemaUtilsType` is deprecated, and kept through v7.
Except for `getDisplayLabel()`, whose method is deprecated with it, call the method on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns, which holds the `SchemaContext` and the `rootSchema`, so the method takes neither.
A form's components read that `SchemaUtilsType` from `registry.schemaUtils`.
`getUiRequiredErrorSchema()`, listed in this group, is such a method alone: `@rjsf/utils` exports no function of that name.

```ts skip-check
const schemaUtils = createSchemaUtils(context, rootSchema);

const resolvedSchema = schemaUtils.retrieveSchema(schema, formData);
const defaults = schemaUtils.getDefaultFormState(schema, formData);
```

### findFieldInSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Finds the field at the given path within the root or a nested `schema` node, following `oneOf` / `anyOf` using `formData` where needed. At each key of the path, a property declared beside a `oneOf` / `anyOf` is found before its options are, and a key no property declares is found through a `patternProperties` or `additionalProperties` subschema. An index of an array finds the item the array renders there, from `items`, `prefixItems`, `additionalItems` or the `unevaluatedItems` of a tuple, which is never required. Each step is read as the form renders it, with its `$ref`, `allOf` and the `if`/`then` its data meets merged in, and an array's `items` met with those of its selected option. An `additionalProperties: true` describes no field, so it finds nothing. A list of keys can name a property keyed `''`, as `['p', '']` does, while an empty segment of a dotted path, as `'p.'` leaves, finds nothing. If nothing matches the path, `{ field: undefined, isRequired: undefined }` is returned. When a leaf is found, the result includes whether that leaf is required under its parent.
Deprecated, and kept through v7: call `findFieldInSchema()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- rootSchema: S - The root schema that will be forwarded to all the APIs
- schema: S - The node within the JSON schema in which to search
- path: SchemaFieldPath - Dotted path or segment list to the desired field; see [`SchemaFieldPath`](#types)
- [formData]: T - The form data that is used to determine which anyOf/oneOf option to descend

#### Returns

- FoundFieldType&lt;S>: An object that contains the field and its required state. If no field can be found then `{ field: undefined, isRequired: undefined }` is returned.

### findSelectedOptionInXxxOf\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Finds the option of `schema['any/oneOf']` a field renders for `formData`, among the options `schema` retrieved for the data hands out, so an option beside an object rendering its own field leaves the data's extra keys to that field.
Deprecated, and kept through v7: call `findSelectedOptionInXxxOf()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
With a discriminator, it is the option whose `properties[discriminator].default` or `.const` matches the `formData[discriminator]` value, or whose `.enum` holds it, as `getClosestMatchingOption()` reads it, and no matching value has nothing selected. Among several options holding that value, it is the one `getClosestMatchingOption()` picks for the data.
With no discriminator, it is the option [`getClosestMatchingOption()`](#getclosestmatchingoptiont--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) picks for the data, as `MultiSchemaField` picks it, since no one property's value can tell the options apart. A tie goes to the first option the data matches, or to the first option when the data matches none, since the one a user picked isn't visible from the schema.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- rootSchema: S - The root schema that will be forwarded to all the APIs
- schema: S - The schema element in which to search for the selected anyOf/oneOf option
- fallbackField: string - Not read, since options with no discriminator aren't told apart by any one property
- xxx: 'anyOf' | 'oneOf' - Either `anyOf` or `oneOf`, defines which value is being sought
- [formData]: T - The form data that is used to determine which anyOf/oneOf option to descend

#### Returns

- S | undefined: The anyOf/oneOf option that matches the discriminator, or the closest to the data for options with no discriminator, or undefined if a discriminated list selects nothing

### getClosestMatchingOption\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Determines which of the given `options` provided most closely matches the `formData`.
Deprecated, and kept through v7: call `getClosestMatchingOption()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
An option whose discriminator property's `const` or `enum` holds the data's value wins outright where no later option's holds it too; where several do, such as the options a merge of lists builds from one option, only those are matched, each as a whole. Otherwise the one option the data matches is returned when exactly one does, and where the data matches none, the first option whose `const` is an Ajv `$data` reference, written in the option, through its `$ref`s or in its `allOf`, and whose `type` allows the data, where that is no object or array, or the `selectedOption` where it is such an option, since which of two or more names the value depends on the data around it. Such an option takes only a value every other option rejects by its `type`, `const` or `enum`, as a value another keyword rejects may be one half typed into that option, and is never handed to the validator on its own. An option is read by its own keywords, so one with no `type` whose `const` is shaped as `{ $data }` counts as a reference even on an `object` field.
Otherwise the options the data matches, or all of them (all those holding the discriminator value, where several do) when it matches none, are the candidates, and the one scoring best is returned.
A tie among options the data matches goes to the one holding each key its scope requires and taking the most keys the data holds, whether its `properties` name them or its `patternProperties`, `additionalProperties` or `unevaluatedProperties` allow them. Only the option's unconditional `properties` name a key: one that only an applying `then`, `else` or `dependencies` schema's `properties` declare counts for nothing, while the extra keys such a schema's `patternProperties`, `additionalProperties` or `unevaluatedProperties` take count. A tied `selectedOption` written in the list keeps the tie, and one a merge of lists built, as a `then` list merged with the field's own builds its pairs or a `customMergeAllOf` merges two or more lists an `allOf` brings together, keeps it only where it ranks as well. Any other tie goes to the `selectedOption` when it is a candidate and to the first candidate otherwise, so an option the data does not match is never returned while another matches it.

The score is the number of matching properties, more heavily favoring options with matching default or const values.
A property written as a `$ref` is scored as the definition it names, and each `$ref` scoring follows resolves in the resource of the declaration holding it, including one in a property declared both beside a `$ref` and in the definition it names.
A property holding an `anyOf`/`oneOf` of its own scores what the option picked among those scores, plus one where the data matches it.
A key of the data that an option's own `additionalProperties` (or `unevaluatedProperties`) of `true` or a schema, or its own `patternProperties`, or those keywords in an `allOf` entry or a `then`/`else` or `dependencies` schema that applies to the data, takes is scored as the property `retrieveSchema()` adds for it, so an option scores the same as written and retrieved for the data. A key a `properties` in the option's `allOf` entries names is not added, nor one in a `then`/`else` or `dependencies` schema that applies to the data, since retrieval declares it through them.
An option that holds an `if` or `dependencies`, itself or in an `allOf` entry, is scored as `retrieveSchema()` hands it out for the data, with the branch that applies.
An option other than a `$ref` that `retrieveSchema()` handed out is scored as it stands, plus the keys its own `additionalProperties` or `patternProperties` takes, even beside an object rendering its own field, which renders the extra keys of the option it shows.
Under `additionalPropertiesWhenAbsent: 'allow'`, an option naming neither keyword takes the keys too, except beside an object rendering its own field, which takes them itself. The field offering the options says which it is, so options the root declares are read as the field declaring them reads them, the field an `allOf` entry, a `then`/`else` or a `dependencies` schema holding them merges into included; options a `definitions` or `$defs` entry offers are read with the entry's own type, not one a `$ref` naming them adds, since several fields can name them; options it declares nowhere, such as a list built in code or copies, score those keys as nothing. Pass the field as `offeredBy` to have the options read as that field reads them, a `$ref` site naming the definition included.
The pick is remembered per option list and data object, so a recursion through option lists matches each level once.
Within one call it is reused without looking at the data again, since a validator's `isValid()` must not change the data it checks.
A later call reuses it only while the data still holds what a copy kept with it holds, so data mutated in place between calls is matched for what it holds now; that comparison costs time in proportion to the data below the option list, once per call.
An object other than an array or a plain object, such as a `Date`, is kept in the copy as it is, so a pick for data holding one is reused only within the call that made it.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- rootSchema: S - The root schema, used to primarily to look up `$ref`s
- formData: T | undefined - The current formData, if any, used to figure out a match
- options: S[] - The list of options to find a matching options from
- [selectedOption=-1]: number - The index of the currently selected option, defaulted to -1 if not specified
- [discriminatorField]: string | undefined - The optional name of the field within the options object whose value is used to determine which option is selected
- [offeredBy]: S | undefined - The schema of the field offering the options, as written where it offers them, a `$ref` and the keywords beside it included, which says under `additionalPropertiesWhenAbsent: 'allow'` whether an option takes the data's extra keys an absent keyword takes; it has no effect on the options `retrieveSchema()` hands out, which are read as retrieval left them, so copy a retrieved field's own `oneOf`/`anyOf` options, or retrieve each, before passing them with it; an object the root holds in two or more places is read as it stands, so name the field itself where it merges into another

#### Returns

- number: The index of the option that is the closest match to the `formData`, or the `selectedOption` when there are no options

### getDefaultFormState\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Returns the superset of `formData` that includes the given set updated to include any missing fields that have computed to have defaults provided in the `schema`.
Deprecated, and kept through v7: call `getDefaultFormState()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs; its `defaultFormStateBehavior` controls how the defaults are computed, see the `Form` documentation for the [defaultFormStateBehavior](./form-props.md#defaultformstatebehavior) prop
- props: GetDefaultFormStateProps&lt;T, S, F> - The props for this function:
  - schema: S - The schema for which the default state is desired
  - [formData]: T | undefined - The current formData, if any, onto which to provide any missing defaults
  - [rootSchema]: S | undefined - The root schema, used to primarily to look up `$ref`s
  - [includeUndefinedValues=false]: boolean | "excludeObjectChildren" - Optional flag, if true, cause undefined values to be added as defaults. If "excludeObjectChildren", cause undefined values for this object and pass `includeUndefinedValues` as false when computing defaults for any nested object properties. A key an object `const` doesn't name is left out even so, since the `const` rejects the object listing it as undefined.
  - [initialDefaultsGenerated]: boolean - Optional flag, indicates whether or not initial defaults have been generated
  - [uiSchema]: UiSchema&lt;T, S, F> - Optional uiSchema, used to apply `ui:emptyValue` and `ui:initialValue` as defaults
  - [uiSchemaDefinitions]: UiSchemaDefinitions&lt;S, F> - Optional `ui:definitions`, defaulting to `uiSchema['ui:definitions']`; pass it explicitly when `uiSchema` is a sub-uiSchema that doesn't carry the root's own `ui:definitions`
  - [fieldState]: FormFieldState&lt;S> - The option each field shows, by its path from `schema`, so a field offering `anyOf`/`oneOf` options that holds data computes its defaults from its shown option. Without it, or for a field holding no data yet, the option the data, or the field's `default`, matches best

#### Returns

- T | T[] | null | undefined: The resulting `formData` with all the defaults provided. A missing value of a `type: 'null'` schema, or one the data holds as `undefined`, is filled in as `null`, whatever `emptyObjectFields` says, as its `allOf` or `if` resolves it, except for an `anyOf`/`oneOf` option of `type: 'null'` shown by a field that is optional or whose own `type` leaves `null` out, or where it would add an optional object, and inside an optional object the `enableOptionalDataFieldForType` UI option renders without its fields; so the result is `null` for such a root

Known limitation: a required field whose `oneOf`/`anyOf` lists sit only in its `allOf` entries, narrowed by a later entry to one constant, as `allOf: [{ oneOf: [{ const: 'a' }, { const: 'b' }] }, { oneOf: [{ const: 'b' }] }]`, starts empty, while a field whose own list an entry narrows the same way starts at that constant.

### getDisplayLabel\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Determines whether the combination of `schema` and `uiSchema` properties indicates that the label for the `schema` should be displayed in a UI.
Deprecated, and kept through v7 for a field rendered without a plan: a field's plan, from [resolveFieldPresentation()](#resolvefieldpresentation), says what draws its label; `SchemaField` no longer derives `displayLabel` from this.
An `object` or `array` schema whose `anyOf`/`oneOf` is a list of constants renders as one select for the whole value, so it keeps its label.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- schema: S - The schema for which the display label flag is desired
- [uiSchema=\{}]: UiSchema&lt;T, S, F> - The UI schema from which to derive potentially displayable information
- [rootSchema]: S | undefined - The root schema, used to primarily to look up `$ref`s
- [globalOptions]: GlobalUISchemaOptions | undefined - The optional Global UI Schema from which to get any fallback `xxx` options, as `pickGlobalUiOptions()` leaves them

#### Returns

- boolean: True if the label should be displayed or false if it should not

### getFirstMatchingOption\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Given the `formData` and list of `options`, attempts to find the index of the first option that matches the data.
Deprecated, and kept through v7: call `getFirstMatchingOption()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
Where no option matches, returns the first option whose `const` is an Ajv `$data` reference, written in the option, through its `$ref`s or in its `allOf`, and whose `type` allows the data, which is no object or array, see [constIsDataReference()](#constisdatareferences-extends-strictrjsfschema--rjsfschema), where every other option rejects the data by its `type`, `const` or `enum`, and otherwise the first option.
Such an option is never handed to the validator on its own, since its pointer reads the data around the value.
An option is read by its own keywords, so one with no `type` whose `const` is shaped as `{ $data }` counts as a reference even on an `object` field, where `isConstantOptionList()` reads it as a constant.
Each option is matched as the subschema of the root it stands for — the option itself, or the one [`retrieveSchema()`](#retrieveschemat--unknown-s-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype) handed it out for — and as JSON Schema reads it, so the validator is handed a `{ $ref }` naming where the option sits in the root.
An object option is matched more strictly than it describes itself: the data has to hold a key the option declares, a key named by the `properties` or `patternProperties` of the option, of its `$ref` target, its `allOf` entries, its `then`/`else` or its `dependencies` or `dependentSchemas` schemas, which is checked without the validator.
An option whose `properties` name nothing matches only where it takes keys they don't name, such as one describing a map.
Where something in that scope declares `properties`, every `required` in the scope, every `dependentRequired`, and every `dependencies` entry listing names, is dropped for scoring, since a key the user has yet to fill in would fail it: an option stating one is validated as a copy without them, which names the subschemas below it by `$ref`s into the root and carries no `$id` of its own.
An option whose scope declares no `properties`, such as `{ required: ['email'] }`, is validated with its `required`, which is what it is chosen by.
A property, pattern property, additional or unevaluated property, or item whose subschema recurs along with a recursive choice is read in that copy as the types it takes, as its `type`, `const`, `enum`, `$ref`, `allOf` and the options of its `anyOf` and `oneOf` say, a `nullable: true` beside its `type` adding `null` as Ajv reads it, or as `{}` where they say none. A `const` or `enum` written as Ajv's `{ $data }` reference, which only Ajv's `$data` option reads, is read as the object it is. A recursive choice is a subschema that validates a value with two or more subschemas that hold it again through the same part of the value: two `anyOf` or `oneOf` options that can take a value of the same type, or two of its own properties and items, `allOf` entries, `$ref`, `not`, `if`, `dependencies` and `dependentSchemas` schemas and options, its `then` and `else` counting once. A property and a pattern count as the same part where the pattern matches its name, and a property and an additional or unevaluated property where the `properties` and `patternProperties` beside the latter don't name it; two patterns, two additional properties, or a pattern and an additional property that doesn't leave it to that same pattern always do. A tuple's items count by their index, `items` and `contains` as every item, and `additionalItems` as the items after the tuple `items` beside it. An unevaluated property or item counts as those left by the keywords beside it and by the subschemas its `$ref`, `allOf` entries, `then`, `else`, `dependencies` and `dependentSchemas` schemas apply however deep, but not by its `anyOf` or `oneOf` options, `if` or `contains`. That is none where one of them holds an `additionalProperties`, an `items` holding one subschema or a tuple `items` with an `additionalItems`, or where a subschema it applies holds an unevaluated keyword of the same kind. It is reached however deep and through any `$ref` but not through definitions. Validating it here would walk that part of the data more than once at every level, which grows exponentially with the depth of the data where definitions offer each other as options. Subschemas holding it again through different parts, such as an `allOf` of a base holding the node as a `parent` and an object holding it as `children`, walk each part once and are still checked.
A part that only leads to such a choice, such as an object holding it in a property, is copied the same way, so the rest of it is still checked, and so is a part that recurs with the choice where the option reaches it from outside that cycle, along with whatever applies to the same value, with what recurs a level below it read as its types. A part that leads to the choice and also recurs on its own, such as a tree whose nodes each hold the choice in a property, is copied at the level the option reaches and read as its types a level below: the copy names the root and cannot hold itself, and naming the tree there would validate the choice at every level below. So two options that differ only in a tree's nodes below the first both match. A part leading there through a keyword such as `oneOf`, `not` or `if` is read as its types too. So is one holding an `unevaluatedProperties` or `unevaluatedItems` where a subschema its `$ref`, `allOf` entries, `then`, `else`, `dependencies` and `dependentSchemas` schemas apply, however deep, is read as its types, since what that subschema evaluates would no longer count; one whose subschemas are only copied with a part read as less still declares that part, and is copied. Nothing below the option's own `anyOf`, `oneOf`, `not` or `if` is read as less than it is, which would narrow what the option accepts.
A part the option reaches along several paths that itself holds a part reached along several paths, such as definitions that each name the next twice over before reaching a recursive choice, is copied once, so the copy grows with the schema rather than with the number of paths. A part holding no such part is written out at each path, which grows the copy by that part alone. Where the option holds a part copied once, its copy is handed to the validator as the `allOf` of a schema whose `definitions`, or `$defs` for a 2019-09 or 2020-12 root, hold each such part as a resource of its own, with an `$id` of `SHARED_COPY_ID` (`?rjsf-copy=`) and a hash of what the part holds, and every path names it by `{ $ref }` to that `$id`. A `#` pointer inside it still names the root, and [withRootIdRefPrefix()](#withrootidrefprefixs-extends-strictrjsfschema--rjsfschema) leaves a `$ref` to it as written, so a validator resolves it inside the schema it is handed whatever id it registers the root under.
Recursion through `$dynamicRef` or `$recursiveRef` is followed as recursion through `$ref` is, since the root a `SchemaUtilsType` reads holds them as `$ref`s. Under a root handed to the deprecated standalone function as written it is not followed, so a choice that recurs only through them is not found, and an option reaching it is checked in full, taking as long with depth as a validator does.
A choice with one recurring option, such as a tree written as an `anyOf` of a leaf and a list of trees, one whose recurring options take different types, such as a JSON value written as an `anyOf` of a string, an array of values and an object of values, or one that recurs nowhere, such as an enum written as a `oneOf` of `const`s or a nullable `anyOf` of a `$ref` and `null`, is still checked.
So two options that differ only within a part read that way both match, and the first is returned, which `getClosestMatchingOption()` and the `dependencies` option `retrieveSchema()` merges then take.
With a `discriminatorField`, an option matches without the validator where a declaration of its property of that name states a `const` or `enum`, every declaration stating one holds the data's value, and every other declaration holds no keyword constraining a value but a `type` allowing it. Any other option naming the property, such as one declaring it by a `pattern`, a `$ref` or an `allOf` beside an `enum` in a shared base, is matched by the validator on that property alone.
Where several options hold the data's value that way, such as the options a merge of lists builds from one option, the first of them the data is valid against as a whole is returned, or the first of them where it is valid against none.
The property is read from every declaration of it that applies whatever the data, so with `allOf: [{ $ref: Base }, { properties: { petType: { const: 'cat' } } }]`, where `Base` declares `petType` as any string, the option holds `petType: 'cat'` and no other value.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` whose `validator` is used to match the options
- formData: T | undefined - The current formData, if any, used to figure out a match
- options: S[] - The list of options to find a matching options from
- rootSchema: S - The root schema, used to primarily to look up `$ref`s
- [discriminatorField]: string | undefined - The optional name of the field within the options object whose value is used to determine which option is selected

#### Returns

- number: The index of the first matched option or 0 if none is available

### getFromSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Reads the value at `path` within a schema, additionally retrieving `$ref`s as needed to resolve schemas containing potentially nested `$ref`s.
Deprecated, and kept through v7: call `getFromSchema()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
The `path` accepts a [`SchemaFieldPath`](#types) (dotted string or `FieldPathList`-style segment array).

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- rootSchema: S - The root schema that will be forwarded to all the APIs
- schema: S - The current node within the JSON schema recursion
- path: SchemaFieldPath - Dotted path or segment list to the desired field; see [`SchemaFieldPath`](#types)
- defaultValue: T | S - The value to return if a value is not found for the `pathList` path

#### Returns

- T | S: The inner schema from the `schema` for the given `path` or the `defaultValue` if not found

### getUiRequiredErrorSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Walks the `rootSchema`, resolved node by node against `formData` exactly as `SchemaField` does while rendering, and the `uiSchema`, resolved through `ui:definitions` the same way, returning an `ErrorSchema` carrying a required error for every field marked [`ui:required`](./uiSchema.md#required) whose value is missing, which for an array rendered as one widget, such as a group of checkboxes or a multiple select, includes `[]`.
It is a method of the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns, which supplies the `SchemaContext` and the root schema, and not a function `@rjsf/utils` exports.
The schema handed to the validator is left untouched, so this behaves identically on the submit and live-validation paths and with a precompiled validator, which cannot be given a schema the compile step never saw.
`registry.schemaUtils.getUiRequiredErrorSchema(uiSchema, formData, uiSchemaDefinitions, globalUiOptions, formContext, fieldState)` passes the form's own `context` and `rootSchema`, and its `formData` is optional.

#### Parameters

- uiSchema: UiSchema&lt;T, S, F> | undefined - The uiSchema the `ui:required` flags are read from
- formData: T | undefined - The current formData, whose missing values the errors are raised for
- [uiSchemaDefinitions=uiSchema['ui:definitions']]: UiSchemaDefinitions&lt;S, F> - The `ui:definitions` a `$ref`'d uiSchema is resolved through
- [globalUiOptions]: GlobalUISchemaOptions - The global uiSchema options, read as the fields themselves read them
- [formContext]: F - The formContext to pass to the function form of `uiSchema.items`
- [fieldState]: FormFieldState&lt;S> - The option each field shows and the cycles the user expanded, so the walk follows the option on screen and descends into an expanded cycle. Without it, a field's option is the one its data matches best, and nothing below a collapsed cycle is walked

#### Returns

- ErrorSchema&lt;T>: An `ErrorSchema` holding a required error for every missing `ui:required` field

### isFilesArray\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Checks to see if the `schema` and `uiSchema` combination represents an array of files, either because the uiSchema asks for the `files` widget by name or because the schema's `items` resolve to a string of `data-url` format.
Deprecated, and kept through v7: call `isFilesArray()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
The `items` beside `prefixItems` describe only the items past the tuple, so a `prefixItems` tuple is an array of files only where the uiSchema asks for the `files` widget.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- schema: S - The schema for which check for array of files flag is desired
- [uiSchema=\{}]: UiSchema&lt;T, S, F> - The UI schema from which to check the widget
- [rootSchema]: S - The root schema, used primarily to look up `$ref`s

#### Returns

- boolean: True if schema/uiSchema contains an array of files, otherwise false

### isMultiSelect\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Checks to see if the `schema` combination represents a multi-select.
Deprecated, and kept through v7: call `isMultiSelect()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
A `prefixItems` tuple never does, since the `items` beside it describe only the items past the tuple.
The `items` are retrieved with no form data, so where their `type` allows neither an object nor an array, or a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists their values, an `enum` a `then` or `else` gives them counts only under an `if` of `true`, `false`, `{}` or a `$ref` to one, which every value gives the same answer; an `if` a value decides picks neither branch, so the array's widget does not change as its items do.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- schema: S - The schema for which check for a multi-select flag is desired
- [rootSchema]: S | undefined - The root schema, used to primarily to look up `$ref`s

#### Returns

- boolean: True if schema contains a multi-select, otherwise false

### isSelect\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Checks to see if the `schema` combination represents a select: an `enum`, empty or not, or a non-empty `anyOf`/`oneOf` whose options are all constants (see `isConstantOptionList()`).
Deprecated, and kept through v7: call `isSelect()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
When the schema has both keywords, `anyOf` is the one checked (see `getXxxOfKey()`), as it is in `optionsList()`.
The schema is retrieved with no form data, so where its `type` allows neither an object nor an array, or a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists its values, an `enum` or options a `then` or `else` gives it count only under an `if` of `true`, `false`, `{}` or a `$ref` to one.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- theSchema: S - The schema for which check for a select flag is desired
- [rootSchema]: S | undefined - The root schema, used to primarily to look up `$ref`s

#### Returns

- boolean: True if schema contains a select, otherwise false

### omitExtraData\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Takes a schema and formData and returns a copy of the formData with any fields not defined in the schema removed.
Deprecated, and kept through v7: call `omitExtraData()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
This is useful for ensuring that only data that is relevant to the schema is preserved.
Objects with `additionalProperties` keyword set to `true` will not have their extra fields removed.
An object's shown `anyOf`/`oneOf` option is read as its field renders it, retrieved for the data with its `allOf`, `if`/`then` and `dependencies` merged in, and the object's extra keys are judged once, as the one field taking them renders them: by the object's and the option's extra-key keywords joined, or, where the option offers options of its own, by that option's field, which takes them in the object's place.
So a key the shown option forbids is removed whatever the object's own keyword allows, and a property the option declares is kept beside an object's `additionalProperties: false`.
The data of the properties a `dependencies` or `dependentSchemas` entry declares is kept while the data holds the entry's key. A `dependentSchemas` entry counts only where the form reads it: where the schema holding it declares the key among its `properties`, or an entry applied before it does, or the schema declares no `properties`.
Where dropping an extra key leaves the data matching a second option of a `oneOf` that an object applies whatever the data, the fewest dropped keys of that object that bring it back to matching one option are kept, but only where the omit added an error and the result adds none, and short of keys that make the data match an option a field doesn't show while not matching the one it shows. The errors compared are those `fieldState`'s `reportedErrors` returns, which `Form` answers with the errors it reports (none under `noValidate`, those `transformErrors` leaves, without `customValidate`); without it, those `validateFormData()` reports against the root, compared by the data path and the schema keyword that fails. The data is validated as a copy, so a validator that writes to what it validates changes neither `formData` nor the result. Called with a subschema of the root and no `reportedErrors`, it omits as before, unchecked. A drop that adds any other error, such as a value pruned below the object whose `oneOf` needs it, is made as before. The check costs at most three validations of the whole data, only when such a `oneOf` loses a key and the omitted data has an error.
Pass the form's `fieldState` to keep what `Form` keeps: it names the option each field shows. Without one, each field is read as showing the option a field holding no selection shows for its data: the one `getClosestMatchingOption()` picks among the options the field retrieved for the data hands out, each retrieved for the data. Where that retrieval rebuilds the list, as an `allOf` or a `then` holding options of its own does, that can be another option than its pick among the options as written.

Known limitation: a property declared both beside a `$ref` and in the definition it names, or an option an `allOf` merge rebuilds, is a schema no `$id` resource holds, so a `$ref` inside it that a resource of its own wrote is resolved against the root.
Filtering through it throws `Could not find a definition for …`, or reads the root's definition of the same name.

```ts
import { createSchemaUtils, RJSFSchema } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    child1: {
      type: 'object',
      properties: {
        name: { type: 'string' },
      },
    },
    child2: {
      type: 'object',
      properties: {
        name: { type: 'string' },
      },
      additionalProperties: true,
    },
  },
};

const formData = {
  child1: {
    name: 'John Doe',
    extraField: 'This should be removed',
  },
  child2: {
    name: 'Jane Doe',
    extraField: 'This should NOT be removed',
  },
};

const filteredFormData = createSchemaUtils({ validator }, schema).omitExtraData(schema, formData);
console.log(filteredFormData);
/*
{
  child1: {
    name: "John Doe",
  },
  child2: {
    name: "Jane Doe",
    extraField: "This should NOT be removed",
  },
}
*/
```

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- schema: S - The schema to use for filtering the formData
- [rootSchema]: S | undefined - The root schema, used to primarily to look up `$ref`s
- [formData]: T | undefined - The formData to filter
- [fieldState]: FormFieldState&lt;S> - The option each field shows, so a field offering `anyOf`/`oneOf` options keeps the data its shown option describes. Without it, the option the data matches best

An optional object whose filtered content is all empty is pruned, and an `anyOf` over empty data applies every branch.

#### Returns

- T | undefined: The new form data, with any fields not defined in the schema removed

### retrieveSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Retrieves the schema of one field: the `schema` with its own `$ref`, `allOf`, `if`/`then`/`else`, `dependencies` and the patterns its properties match merged in for the `rawFormData`, and the additional properties of that data stubbed among its `properties`.
Deprecated, and kept through v7: call `retrieveSchema()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
A `dependentRequired` is read as the `dependencies` entries that list keys and a `dependentSchemas` as those that hold schemas, here and wherever a utility reads `dependencies`.
An entry that is applied is merged in and left out of its keyword, and no `dependencies` is left on the schema returned.
An entry of `dependentRequired` or `dependentSchemas` keyed by a property that the schema holding the entry doesn't declare is not applied, as under `dependencies`, and stays under its keyword while the data holds that key, so a validator that knows the keyword still applies it when it validates that data against the schema returned.
That schema is the object itself or one merged into it: an `allOf` entry, a `then` or `else`, another entry, or an option merged for the data.
Where several of them hold such an entry for one key, the key keeps every key their lists name under `dependentRequired` and the `allOf` of their schemas under `dependentSchemas`.
An `anyOf` of a `dependentSchemas` entry that is applied, or a `oneOf` of it none of whose options declares the entry's key, stays under the keyword as written beside the option merged for the data, and so does a `oneOf` whose options declare the key where the data matches none of them or several: the merge holds one option at most, and a validator that knows the keyword still checks the list. The lists of a `dependencies` entry are left out with the keyword.
The schema is resolved one level at a time: a `$ref` under `properties`, `items` or an `anyOf`/`oneOf` option is handed out as it stands, for the caller to retrieve when it renders that subschema.
Every subschema handed out carries where it came from, so retrieving it resolves it as the field it is: a recursive `$ref` under `properties` is handed out flagged with `RJSF_REF_CYCLE_KEY`, [`expandRefCycle()`](#expandrefcycles-extends-strictrjsfschema--rjsfschema) expands it by one level, and retrieving a schema `retrieveSchema()` returned gives the same schema back.
A copy of a schema it returned is read from the keywords the copy holds, so an entry left under `dependentRequired` or `dependentSchemas` is applied where the copy's `properties` declare its key, as they do once the key was stubbed among them.
A copy carrying `RJSF_REF_CYCLE_KEY: false` is retrieved like any other copy of the field it was made from.
A `schema` the root does not hold is parsed once per content and kept for as long as the root, so one built from form data keeps an entry for each distinct value until the root changes.
Like the root, it must not be changed once handed in: calls handed the same content share its result.
A field whose `type` allows neither an object nor an array, or whose values a `const`, an `enum` or a list of options each listed by its own `const` or `enum` lists, takes neither branch of an `if` with no `rawFormData` or a `NaN`, unless the `if` is `true`, `false`, `{}` or a `$ref` to one, which every value gives the same answer; see [`allOf`](./form-props.md#allof) under `defaultFormStateBehavior`.

With a `selectedOption`, the extra keys of the data are stubbed once, for the field and the option selected among the options of the keyword `getXxxOfKey()` reads together.
A key the option declares is left to the option, which renders it.
The field takes the option's extra-key keywords beside its own: `additionalProperties` and `unevaluatedProperties` become the `allOf` of the two, one side's where the other declares none or allows any key, and `false` where either is, and the option's `patternProperties` join the field's, a pattern both declare becoming the `allOf` of its two subschemas.
Every other key is stubbed as the field's keywords and the option's describe it, each side read on its own and the two `allOf`ed, so a key either side forbids is stubbed as `{ type: 'null' }` whatever the other allows.
The options of an object field are handed out without stubs; a field of any other type renders no field of its own beside the option, so it leaves the option to stub its own extra keys.
A selected option that offers options of its own renders a field of its own beside them, which takes the extra keys of the field, the option and the option it selects in turn (see [`getRenderedOptionSchema()`](#getrenderedoptionschemas-extends-strictrjsfschema--rjsfschema)), so the field stubs none and is handed out without its `additionalProperties`, `patternProperties` and `unevaluatedProperties`, marked with a flag.
Without a `selectedOption`, the extra keys are stubbed for the field alone, a key an option declares included.
Known limitation: where a field's list sits only in a parent's `allOf` entry, an option a parent's `then` or `else` adds to it that differs from the entry's options only in its annotations, as a `default`, is left out, since the entry's list is conjoined after the branch's and reads it as an option the branch left out.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- schema: S - The schema for which retrieving a schema is desired
- [rootSchema=\{}]: S - The root schema that will be forwarded to all the APIs
- [rawFormData]: T | undefined - The current formData, if any, to assist retrieving a schema
- [resolveAnyOfOrOneOfRefs=false]: boolean - Whether to resolve the `anyOf`/`oneOf` options too, each as `retrieveSchema()` resolves it
- [selectedOption]: number | undefined - The index of the `anyOf`/`oneOf` option selected for the field, whose extra keys are then stubbed with it

#### Returns

- S: The schema having its conditions, additional properties, references and dependencies resolved

The stub it creates for a property held by the `rawFormData` but described only by an `additionalProperties` with no `type`, `$ref`, `anyOf` or `oneOf` keeps what that `additionalProperties` says about the value — an `enum`, a `format`, a length or a range, and annotations such as `title` or `readOnly` — and adds the type of the data that property holds.
It leaves out the subschema keywords (`allOf`, `not`, `if`, ...), since one naming another type than the data could not be merged with the guessed type, and the identifiers (`$id`, `$anchor`, ...), since every stubbed property would otherwise share them, and it only keeps a `default` of the same type as the data.
It is additionally marked with the `GUESSED_TYPE_FLAG` symbol, recording that the type was guessed rather than declared, when that `additionalProperties` constrains the property in no way at all, i.e. it is `true` or has no keyword asserting something about the value.
Any keyword that asserts nothing, such as an annotation, an identifier, `$defs`, `contentEncoding`, or one it does not recognize, leaves the property unconstrained.

### sanitizeDataForNewSchema\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>()

Sanitize the `data` associated with the `oldSchema` so it is considered appropriate for the `newSchema`.
Deprecated, and kept through v7: call `sanitizeDataForNewSchema()` on the `SchemaUtilsType` that [createSchemaUtils()](#createschemautils) returns.
If the new schema does not contain any properties, then `undefined` is returned to clear an object.
Scalar `data` is returned as it is where the new schema declares a type that allows it, or none beside constant options, and its `const`, `enum` or constant options, if it declares any, list it, and, for a string, a new date or time `format` can show it (see [`formatChangeClears()`](#formatchangeclears)).
Due to the nature of schemas, this sanitization happens recursively for nested objects of data.
Also, any properties in the old schema that are non-existent in the new schema, or that hold a value the `type` it changes them to can't hold (see [`typeChangeClears()`](#typechangeclears)) or the date or time `format` it changes them to can't show (see [`formatChangeClears()`](#formatchangeclears)), are removed from the data at every level.
An object property the data doesn't hold, or holds as `null` where neither its type list nor `nullable: true` allows `null`, is left out, for the defaults to fill in.
An object property under a type list is sanitized by what it holds, an object as an object where the list names `object` and an array as an array where it names `array`, whichever type the list renders as, and one whose new schema drops the `type` as its old `type` reads it, by the `anyOf`/`oneOf` option `getClosestMatchingOption()` picks for it where the new schema offers any, with the field's own `properties` beside an object's; at the top level, `data` is read through `getSchemaType()` alone.
An object or array equal to the new schema's `const` is kept as it is. One the new `const` rejects once sanitized takes the new `const` where it holds the old one, and is otherwise cleared, or dropped as an array item, unless the old schema declared the same `const`.
An array is sanitized item by item, each item against the schemas the two sides declare at its position: a `prefixItems` or tuple `items` entry, and past them `items`, or `additionalItems` beside a tuple, or the `unevaluatedItems` of a tuple declaring neither. A position an old schema declares nothing, `true` or `false` at constrains nothing, since an old `false` shaped no item there, and an old schema declaring no type has its items read without the `type` they declare. The array is cleared where its old type was guessed from the data and the new schema describes its items otherwise, where an item reaches a position only the new side declares `false` at, or where an item the new `prefixItems` or tuple describes is dropped, as one is that the `type` its position changes to can't hold (see [`typeChangeClears()`](#typechangeclears)), which would move the items after it, unless the item is `undefined`, which stays a hole, or both sides constrain its position alike, as `constrainsAlike()` reads them, the defaults aside, which keeps it for validation to report. Past the prefix, such an item is dropped and the array kept, and a `maxItems` cuts the array only where it differs from the old schema's, an item past an unchanged one clearing nothing. A `null` item at a position whose constraints changed becomes `undefined`, a row for the defaults to fill, where the new position fills it with a `default`, its own or an `anyOf`/`oneOf` option's, and doesn't allow `null`. An object item is sanitized as an object wherever its new type list names `object`, and an array item as an array wherever it names `array`, without the `properties` the list declares, and an `undefined` item under a type list or `type: 'array'` items stays a hole, for the defaults to fill. An item that isn't an object is dropped where the new items declare `type: 'object'`, unless it is a `null` that `nullable: true` allows, and one the new items' `const` rejects is dropped unless it holds the old `const`, which takes the new one.
A new schema declaring no type is read by the types its `anyOf`/`oneOf` options hold where each says one, a nested list of options aside, and otherwise as an `object` where it renders as one, by its `properties` or `additionalProperties`.
A property is considered to have changed type when the two differ, except when both types carry the `GUESSED_TYPE_FLAG`: those types were guessed from the data itself, so a difference means the data changed type rather than the schema, and the value is kept.
A new schema that declares a type of its own is the type the data has to satisfy, so a value that type can't hold is still cleared.
A value outside the new `enum` or constant options is replaced with the new `default` when that is an option, with the only option when there is one, or cleared; array items outside them are dropped, an `undefined` one staying a hole.
Each property's and item's `default` is read as the value the defaults fill it with (see [`getFilledDefault()`](#getfilleddefaults-extends-strictrjsfschema--rjsfschema-f-extends-formcontexttype--formcontexttype)), from its own, the one its object and the objects above it hand down, an item's its array's at its index, the `const` an ancestor gives it and the defaults its own properties declare, and under `emptyObjectFields` only where they write it there.
A property or an array item holding the old `default` takes the new one, an array, an object under a type list rendered as another type or one whose property's `type` the new schema drops included, while an object rendered as one keeps its value, for the defaults to fill key by key, and so does an array holding an object, judged item by item, unless it holds the very `default` its old schema declares; one still holding its old filled `default` as a whole follows the new one's rows, a row past the length the new `default` declares taking the new filled one's entry at its index, the padding to `minItems`, or being removed past it, a row the new items reject taking that entry, and the rows a longer new `default` holds past the array's end being added, while one the user changed keeps every row; a multi-select's values are one choice, so none takes its array's `default` at its position; a `readOnly` new `default` replacing an old one clears only a scalar or a select's property value, and no item, while one the old schema declared no `default` for keeps its value.
A property cleared this way, by the new `const`, its `enum` or a `readOnly` `default`, or as an array the new schema can't hold, is removed rather than set to `undefined`, for the defaults to fill in. A property the data already holds as `undefined` keeps it where the old schema declares the same type, `const`, `enum` or constant options, `maxItems` and `default` for it, the `default` the object declares for it included, and is otherwise removed too unless a value replaces it, as a top-level clear is when `anyOf`/`oneOf` options are switched.
`Form` does not call this to sanitize its data: it diffs the field trees before and after a change and judges only the fields whose constraints the change altered.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- rootSchema: S - The root JSON schema of the entire form
- [newSchema]: S | undefined - The new schema for which the data is being sanitized
- [oldSchema]: S | undefined - The old schema from which the data originated
- [data=\{}]: unknown - The form data associated with the schema, defaulting to an empty object when undefined

#### Returns

- T: The new form data, without the fields uniquely associated with the old schema. Will return `undefined` if the new schema is not an object containing properties, or where its `const` rejects object or array data, and a copy of that `const` where the data holds the old schema's.

## Schema utils creation function

### createSchemaUtils\<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>() {#createschemautils}

Creates a `SchemaUtilsType` interface that is based around the given `context` and `rootSchema` parameters.
The resulting interface implementation will forward the `context` and `rootSchema` to all the wrapped APIs, among them `allowsAdditionalProperties(schema)`, `canExpand(schema, uiSchema, formData)`, `constrainsAlike(oldSchema, newSchema, oldFill, newFill)`, `childFillOf(schema, fill, key)`, `getFieldDefault(schema, fill)` and `getFilledDefault(schema, fill)`.
The `rootSchema` is parsed once per object and treated as immutable: a change made to it in place is not seen, even by a new `createSchemaUtils()`, so pass a new object to change it.
A root holding a `$recursiveRef` or `$dynamicRef` is read as a schema that means the same with `$ref`s alone, which `getRootSchema()` returns and every method reads in its place, see [References resolved by the path](../json-schema/definitions.md#references-resolved-by-the-path-recursiveref-and-dynamicref).
A method handed the root as written, or a subschema of it, reads the subschema at the same place of that schema.

#### Parameters

- context: SchemaContext&lt;S, F> - The `SchemaContext` that will be forwarded to all the APIs
- rootSchema: S - The root schema that will be forwarded to all the APIs

#### Returns

- SchemaUtilsType&lt;T, S, F>: An implementation of a `SchemaUtilsType` interface

## ErrorSchema builder class

### ErrorSchemaBuilder\<T = unknown>(initialSchema?: ErrorSchema\<T>) constructor

The `ErrorSchemaBuilder&lt;T>` is used to build an `ErrorSchema&lt;T>` since the definition of the `ErrorSchema` type is designed for reading information rather than writing it.
Use this class to add, replace or clear errors in an error schema by using either dotted path or an array of path names.
Once you are done building the `ErrorSchema`, you can get the result and/or reset all the errors back to an initial set and start again.

#### Parameters

- [initialSchema]: ErrorSchema&lt;T> | undefined - The optional set of initial errors, that will be cloned into the class

#### Returns

- ErrorSchemaBuilder&lt;T> - The instance of the `ErrorSchemaBuilder` class

### ErrorSchema getter function

Returns the `ErrorSchema` that has been updated by the methods of the `ErrorSchemaBuilder`

Usage:

```ts
import { ErrorSchemaBuilder, ErrorSchema } from "@rjsf/utils";

const builder = new ErrorSchemaBuilder();

// Do some work using the builder
builder.addErrors('is required', 'name');

const errorSchema: ErrorSchema = builder.ErrorSchema;
```

### resetAllErrors()

Resets all errors in the `ErrorSchemaBuilder` back to the `initialSchema` if provided, otherwise an empty set.

#### Parameters

- [initialSchema]: ErrorSchema&lt;T> | undefined - The optional set of initial errors, that will be cloned into the class

#### Returns

- ErrorSchemaBuilder&lt;T> - The instance of the `ErrorSchemaBuilder` class

### addErrors()

Adds the `errorOrList` to the list of errors in the `ErrorSchema` at either the root level or the location within the schema described by the `pathOfError`.
The path is either a dotted string, with optional bracketed array indexes such as `'level1.level2[2]'`, or a list of segments; see [toPath()](#topath) for the grammar a string path accepts.

#### Parameters

- errorOrList: string | string[] - The error or list of errors to add into the `ErrorSchema`
- [pathOfError]: string | (string | number)[] | undefined - The optional path into the `ErrorSchema` at which to add the error(s)

#### Returns

- ErrorSchemaBuilder&lt;T> - The instance of the `ErrorSchemaBuilder` class

### setErrors()

Sets/replaces the `errorOrList` as the error(s) in the `ErrorSchema` at either the root level or the location within the schema described by the `pathOfError`.
The path is either a dotted string, with optional bracketed array indexes such as `'level1.level2[2]'`, or a list of segments; see [toPath()](#topath) for the grammar a string path accepts.

#### Parameters

- errorOrList: string | string[] - The error or list of errors to add into the `ErrorSchema`
- [pathOfError]: string | (string | number)[] | undefined - The optional path into the `ErrorSchema` at which to add the error(s)

#### Returns

- ErrorSchemaBuilder&lt;T> - The instance of the `ErrorSchemaBuilder` class

### clearErrors()

Clears the error(s) in the `ErrorSchema` at either the root level or the location within the schema described by the `pathOfError`.
The path is either a dotted string, with optional bracketed array indexes such as `'level1.level2[2]'`, or a list of segments; see [toPath()](#topath) for the grammar a string path accepts.

#### Parameters

- [pathOfError]: string | (string | number)[] | undefined - The optional path into the `ErrorSchema` at which to add the error(s)

#### Returns

- ErrorSchemaBuilder&lt;T> - The instance of the `ErrorSchemaBuilder` class
