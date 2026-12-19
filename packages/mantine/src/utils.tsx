import type { ReactElement, ReactNode } from 'react';
import { Fragment, use, useCallback, useMemo } from 'react';
import {
  Box,
  extractStyleProps,
  filterProps,
  Grid,
  Input,
  InputWrapperContext,
  STYLE_PROPS_DATA,
  Title,
  useInputProps,
  useProps,
} from '@mantine/core';
import type {
  __BaseInputProps,
  BoxProps,
  CheckboxGroupProps,
  ElementProps,
  InputFactory,
  InputProps,
  InputWrapperFactory,
  InputWrapperProps,
  MantineStyleProps,
  NumberInputProps,
  RadioGroupProps,
  StylesApiProps,
  TextInputProps,
} from '@mantine/core';
import {
  errorId,
  getControlAttributes,
  getErrorsToDraw,
  getGroupAttributes,
  getTemplates,
  getUiOptions,
  getWidgetDescription,
  hasWidgetErrors,
  isLabelledByTemplate,
  isObject,
  labelValue,
  nonEmptyErrorMessages,
  partId,
  RESERVED_UI_OPTION_NAMES,
  titleId,
  TranslatableString,
  widgetDrawsLabel,
  templateMarksRequired,
} from '@rjsf/utils';
import type {
  ControlAttributes,
  FormContextType,
  GenericObjectType,
  Registry,
  ReservedUiOptionName,
  RJSFSchema,
  StrictRJSFSchema,
  UiSchema,
  WidgetProps,
} from '@rjsf/utils';

import { MANTINE_GLOBAL_UI_OPTIONS_KEYS } from './globalUiOptions.ts';
import type { MantineGlobalUiOptionsKeys } from './globalUiOptions.ts';
import { GroupSuccessIdContext } from './GroupSuccessIdContext.ts';

/** The keys `T` declares. `keyof T` is `string` for a type with an index signature, as `UIOptionsType` and
 * `TemplatesType` have, so it would accept any name and require none.
 */
type DeclaredKeys<T> = keyof { [K in keyof T as string extends K ? never : K]: T[K] };

/** The options rjsf reads from a widget's `options`, which `ReservedUiOptionName` lists: those `ui:options` declares,
 * `enumOptions`, every template `getTemplates()` matches in `ui:options` by name and `ui:fieldReplacesAnyOrOneOf`.
 * `ButtonTemplates` is added, which `TemplatesType` declares though `getTemplates()` ignores an override of it, and so
 * are the theme's own global options and `colorFormat`, which `ColorWidget` hands `ColorInput` as its `format`, a name
 * `ui:options` declares for the alt-date widgets' order of date parts, and which no Mantine component takes as a prop.
 * `FileWidget` passes `accept` on itself, since Mantine's `FileInput` takes an option of that name.
 * `id`, `name`, `value`, `defaultValue`, `readOnly`, `autoFocus`, `data`, `multiple`, `error`, `onChange`, `onBlur` and
 * `onFocus` are the form's to set, so they aren't valid options, and each would replace or sit beside what the widget
 * passes.
 */
type StrippedOptionName =
  | ReservedUiOptionName
  | 'ButtonTemplates'
  | 'colorFormat'
  | 'id'
  | 'name'
  | 'value'
  | 'defaultValue'
  | 'readOnly'
  | 'autoFocus'
  | 'data'
  | 'multiple'
  | 'error'
  | 'onChange'
  | 'onBlur'
  | 'onFocus'
  | keyof MantineGlobalUiOptionsKeys;

const strippedOptionNames = new Set<string>([
  ...RESERVED_UI_OPTION_NAMES,
  'ButtonTemplates',
  'colorFormat',
  'id',
  'name',
  'value',
  'defaultValue',
  'readOnly',
  'autoFocus',
  'data',
  'multiple',
  'error',
  'onChange',
  'onBlur',
  'onFocus',
  ...MANTINE_GLOBAL_UI_OPTIONS_KEYS,
]);

/** Builds the `error` prop Mantine's inputs render from a list of errors. Mantine's error element doesn't keep line
 * breaks, so the messages are separated by `<br>`s, each after a space, since a `<br>` adds no text to the accessible
 * description the messages are read as. No errors has to be `undefined`, or the input reserves the space for a message
 * it will never show.
 *
 * @param errors - The errors to render
 * @returns - The errors to render, or undefined when there are none
 */
export function errorLines(errors: readonly ReactNode[]): ReactNode {
  // Kept for messages that are all empty, as the plan describes the control by the error element's id then too
  return errors.length
    ? nonEmptyErrorMessages(errors).map((error, index) => (
        // oxlint-disable-next-line react/no-array-index-key
        <Fragment key={index}>
          {index > 0 && ' '}
          {index > 0 && <br />}
          {error}
        </Fragment>
      ))
    : undefined;
}

/** Gets the `required` a Mantine input takes, and the `withAsterisk` that keeps its label's marker apart from it where
 * they differ, as for an `anyOf`/`oneOf` selector, which is marked but not required, and the option beneath it, which is
 * required but not marked. Left out where they agree, so `withAsterisk` in a form's theme still applies
 *
 * @param props - The widget's `required` and `presentation`
 * @returns - The props to spread on the input or its wrapper
 */
export function getRequiredProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: Pick<WidgetProps<T, S, F>, 'required' | 'presentation'>) {
  const { required } = props;
  const marked = templateMarksRequired<T, S, F>(props);
  return { required, ...(marked !== Boolean(required) && { withAsterisk: marked }) };
}

/** The heading `TitleField` and `ArrayFieldTitleTemplate` draw, with `id` on the title's text alone, and a required
 * heading's `*`, styled as Mantine marks a required label's, outside it, so an option selector named by that id isn't
 * named "Pet *". The optional data control sits beside the heading, or alone where there is no title
 *
 * @param props - The heading's level, the id of its text, its title, whether it is required, and the optional data
 *   control
 */
export function TitleHeading({
  order,
  id,
  title,
  required,
  optionalDataControl,
}: {
  order: 3 | 4;
  id: string;
  title: string;
  required?: boolean;
  optionalDataControl?: ReactNode;
}) {
  const heading = title ? (
    <Title order={order} fw='normal'>
      <span id={id}>{title}</span>
      {required && (
        <Box component='span' aria-hidden c='var(--input-asterisk-color, var(--mantine-color-error))'>
          {' *'}
        </Box>
      )}
    </Title>
  ) : null;
  if (!optionalDataControl) {
    return heading;
  }
  return (
    <Grid>
      <Grid.Col span='auto'>{heading}</Grid.Col>
      <Grid.Col span='content'>{optionalDataControl}</Grid.Col>
    </Grid>
  );
}

/** Gets the `error` prop Mantine's inputs render: the errors the widget draws, or `true` where they are drawn
 * elsewhere while the field's plan marks its control invalid, which Mantine styles and marks `aria-invalid` without
 * rendering a message
 *
 * @param props - The props of the widget
 * @returns - The `error` prop, or undefined while the control isn't invalid
 */
export function getWidgetError<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: Pick<WidgetProps<T, S, F>, 'rawErrors' | 'hideError' | 'presentation'>): ReactNode {
  const errors = getErrorsToDraw<T, S, F>(props);
  return errorLines(errors) ?? (hasWidgetErrors<T, S, F>(props) || undefined);
}

// `Input.Error` hands `component` on to the `Box` it renders, though its props don't declare it
const blockElement = { component: 'div' };

/** Renders errors in Mantine's error element under the field's `errorId(id)`, as this theme's widgets render theirs,
 * as a `div` rather than Mantine's `p`, since `FieldErrorProps.errors` can hold elements with block content
 *
 * @param id - The id of the field
 * @param errors - The errors to render
 * @param [errorProps] - Style props for the error element, such as the spacing a control drawn outside an
 *   `Input.Wrapper` gives it
 * @returns - The error element, or null when there are no errors
 */
export function renderErrors(id: string, errors: readonly ReactNode[], errorProps?: MantineStyleProps) {
  const lines = errorLines(errors);
  return lines ? (
    <Input.Error {...errorProps} {...blockElement} id={errorId(id)}>
      {lines}
    </Input.Error>
  ) : null;
}

/** Gets the registry's `FieldErrorTemplate` for the errors a widget draws where its `inputWrapperOrder` leaves out
 * Mantine's error slot, which would otherwise draw them
 *
 * @param props - The props of the widget
 * @param inputWrapperOrder - The `inputWrapperOrder` the widget's input or wrapper resolves to
 * @returns - The error element, if the slot is left out and the widget draws any errors
 */
function getSlotlessErrors<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>, inputWrapperOrder: unknown): ReactElement | null {
  if (rendersWrapperPart(inputWrapperOrder, 'error')) {
    return null;
  }
  const errors = getErrorsToDraw<T, S, F>(props);
  if (!errors.length) {
    return null;
  }
  const { id, schema, uiSchema, registry, options } = props;
  const { FieldErrorTemplate } = getTemplates<T, S, F>(registry, options);
  return <FieldErrorTemplate id={id} errors={[...errors]} schema={schema} uiSchema={uiSchema} registry={registry} />;
}

/** Whether Mantine renders a part of an input or wrapper given its `inputWrapperOrder`, which renders every part where
 * it isn't a list
 *
 * @param inputWrapperOrder - The `inputWrapperOrder` the input or wrapper resolves to
 * @param part - The part
 * @returns - True when the part renders
 */
function rendersWrapperPart(inputWrapperOrder: unknown, part: string) {
  return !Array.isArray(inputWrapperOrder) || inputWrapperOrder.includes(part);
}

/** The keys of `T` it declares that `cleanupOptions()` doesn't strip. Mantine's own props reach a widget through the
 * index signature of `WidgetProps['options']`, so they're passed on untyped.
 */
type CleanedOptions<T> = {
  [K in keyof T as K extends DeclaredKeys<T> ? Exclude<K, StrippedOptionName> : never]: T[K];
};

const noExtraKeys: ReadonlySet<string> = new Set();

// The options Mantine calls or maps over without checking them, so one of another shape would throw
const checkedOptions = new Map<string, (value: unknown) => boolean>([
  ['inputContainer', (value) => typeof value === 'function'],
  ['inputWrapperOrder', Array.isArray],
]);

/** Leaves out of a widget's `options` the ones rjsf reads, so that the rest, Mantine's own props, can be spread onto
 * its Mantine component. A key of the registry's `globalUiOptions` is left out too unless the field sets it itself:
 * every field hands its widget the extension keys a form declares, which are meant for the user's own components
 * rather than Mantine's, while a field's own option of the same name is a Mantine prop like any other
 *
 * @param options - The widget's options
 * @param source - The widget's `registry`, whose `globalUiOptions` are left out, and its `uiSchema`, whose own options
 *   are kept
 * @param [extraKeys] - Further keys to leave out, as a `Set` or an array
 * @returns - The options that aren't rjsf's, a global one the field doesn't set or in `extraKeys`, or an
 *   `inputContainer` that isn't a function or an `inputWrapperOrder` that isn't an array
 */
export function cleanupOptions<
  O extends object,
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  options: O,
  { registry, uiSchema }: { registry: Pick<Registry<T, S, F>, 'globalUiOptions'>; uiSchema?: UiSchema<T, S, F> },
  extraKeys: ReadonlySet<string> | readonly string[] = noExtraKeys,
): CleanedOptions<O> {
  const extraKeySet = 'has' in extraKeys ? extraKeys : new Set(extraKeys);
  const { globalUiOptions } = registry;
  // Read only once a key the globals hold reaches the check, since a form's globals rarely hold one
  let ownOptions: GenericObjectType | undefined;
  const result: GenericObjectType = {};
  for (const key in options) {
    if (
      !strippedOptionNames.has(key) &&
      !extraKeySet.has(key) &&
      (checkedOptions.get(key)?.(options[key]) ?? true) &&
      !(
        globalUiOptions &&
        Object.hasOwn(globalUiOptions, key) &&
        !Object.hasOwn((ownOptions ??= getUiOptions<T, S, F>(uiSchema)), key)
      )
    ) {
      result[key] = options[key];
    }
  }
  // The single deliberate cast here: `result` holds the keys of `options` that `CleanedOptions` keeps, with their values
  return result as CleanedOptions<O>;
}

/**
 * A props helper for rendering the description field across different widgets and templates. The description renders
 * block content, so the `descriptionProps` from the aria hooks render its container as a `div`, to prevent invalid
 * markup.
 *
 * @param widgetProps - The props of the widget, from which the description and hideLabel are derived
 * @returns - An object to spread on the props of the component that should render the description field
 *
 */
export function getDescriptionProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(widgetProps: WidgetProps<T, S, F>) {
  const { schema, uiSchema, registry, options } = widgetProps;
  const description = getWidgetDescription<T, S, F>(widgetProps);
  const { DescriptionFieldTemplate } = getTemplates<T, S, F>(registry, options);

  return {
    description: description ? (
      <DescriptionFieldTemplate
        id={description.id}
        description={description.text}
        schema={schema}
        uiSchema={uiSchema}
        registry={registry}
      />
    ) : undefined,
  };
}

/** Renders a Mantine description as a `div`, since the description template renders block content, keeping the other
 * `descriptionProps` Mantine would otherwise apply. Where those give no id, it is given a part of the field's id, in
 * place of the `-description` id Mantine derives, which another field's id can spell
 */
function withDescriptionDiv(descriptionProps: unknown, id: string) {
  const ownProps = asObject(descriptionProps);
  return { ...ownProps, component: 'div' as const, id: ownIdOr(ownProps, partId(id, 'wrapperDescription')) };
}

/** The `labelProps` of a Mantine input: those Mantine would otherwise apply, with a part of the field's id, where they
 * give no id, in place of the `-label` id Mantine derives, which another field's id can spell
 */
function withLabelId(labelProps: unknown, id: string) {
  const ownProps = asObject(labelProps);
  return { ...ownProps, id: ownIdOr(ownProps, partId(id, 'wrapperLabel')) };
}

const inputBaseThemeNames = ['InputBase', 'Input', 'InputWrapper'];
const wrapperThemeNames = ['Input', 'InputWrapper'];

/** The Mantine theme components whose `defaultProps` an input's `inputContainer` and `wrapperProps` resolve from,
 * lowest precedence first. An input built on `InputBase` or `PillsInput` passes its own resolved props down explicitly,
 * so those components' defaults only apply where the outer component's are unset.
 */
const themeComponentNames = {
  TextInput: [...inputBaseThemeNames, 'TextInput'],
  NumberInput: [...inputBaseThemeNames, 'NumberInput'],
  Textarea: [...inputBaseThemeNames, 'Textarea'],
  Select: [...inputBaseThemeNames, 'Select'],
  MultiSelect: ['InputBase', 'PillsInput', ...wrapperThemeNames, 'MultiSelect'],
  FileInput: [...inputBaseThemeNames, 'FileInput'],
  TimeInput: [...inputBaseThemeNames, 'TimeInput'],
  ColorInput: [...wrapperThemeNames, 'ColorInput'],
  PasswordInput: [...wrapperThemeNames, 'PasswordInput'],
  DateInput: [...wrapperThemeNames, 'DateInput'],
  DateTimePicker: [...wrapperThemeNames, 'DateTimePicker'],
} satisfies Record<string, string[]>;

export type AriaInputComponentName = keyof typeof themeComponentNames;

/** The `wrapperProps` the theme gives `component`, resolved from the components `useAriaDescribedByProps()` resolves
 * them from, for a caller that hands an input `wrapperProps` of its own, which would otherwise replace them
 *
 * @param component - The Mantine input whose theme `wrapperProps` to resolve
 * @returns - The theme's `wrapperProps`, or `undefined` where it gives none
 */
export function useThemeWrapperProps(component: AriaInputComponentName) {
  return wrapperPropsOption(useThemeDefaultProps(component).wrapperProps);
}

/** The `defaultProps` the theme gives `component`, for a caller that passes one of them explicitly, which would
 * otherwise override the theme's
 *
 * @param component - The Mantine input whose theme `defaultProps` to resolve
 * @returns - The theme's `defaultProps`, merged as Mantine merges them
 */
export function useThemeDefaultProps(component: AriaInputComponentName) {
  return useProps<GenericObjectType>(themeComponentNames[component], {}, {});
}

/** Returns `value` when it is an object, else `undefined`
 *
 * @param value - The value an option or the theme gives
 * @returns - The object, or `undefined`
 */
export function asObject(value: unknown): GenericObjectType | undefined {
  return isObject(value) ? value : undefined;
}

/** Whether an option's `value` is `undefined` or of the shape Mantine expects of it
 *
 * @param key - The option's name
 * @param value - The option's value
 * @returns - False for an `inputContainer` that isn't a function or an `inputWrapperOrder` that isn't an array
 */
function fitsOption(key: string, value: unknown): boolean {
  return value === undefined || (checkedOptions.get(key)?.(value) ?? true);
}

/** Returns the `wrapperProps` option when it is an object, without an `inputContainer` or `inputWrapperOrder` in it
 * of a shape Mantine would throw on
 *
 * @param value - The `wrapperProps` the options and the theme resolve to
 * @returns - The `wrapperProps` to resolve and spread, the same object when every key fits, or `undefined`
 */
export function wrapperPropsOption(value: unknown): GenericObjectType | undefined {
  const wrapperProps = asObject(value);
  if (!wrapperProps) {
    return undefined;
  }
  const entries = Object.entries(wrapperProps);
  const fitting = entries.filter(([key, v]) => fitsOption(key, v));
  // Keeping the uiSchema's own object keeps the memos keyed on it stable across renders
  return fitting.length === entries.length ? wrapperProps : Object.fromEntries(fitting);
}

/** Whether `value` is an `inputContainer`, the function Mantine calls with an input to render the element around it */
function isInputContainer(value: unknown): value is NonNullable<InputWrapperProps['inputContainer']> {
  return typeof value === 'function';
}

/** The id `ownProps` give an element, or `fallback` where they give none */
export function ownIdOr(ownProps: GenericObjectType | undefined, fallback: string): string {
  const ownId: unknown = ownProps?.id;
  return typeof ownId === 'string' && ownId ? ownId : fallback;
}

/** Whether `Input.Wrapper` renders the element with `id`, which it lists in its context's `describedBy` when it does */
function isRendered(describedBy: string | undefined, id: string) {
  return !!describedBy?.split(' ').includes(id);
}

/** The id of the success message the enclosing `Input.Wrapper` renders, if it renders one, as Mantine decides, for an
 * input it wraps that Mantine doesn't describe by it
 *
 * @param successId - The id the wrapper gives its success message
 * @returns - `successId` while the message is rendered, else undefined
 */
export function useShownSuccessId(successId: string) {
  const { describedBy } = use(InputWrapperContext);
  return isRendered(describedBy, successId) ? successId : undefined;
}

/** Replaces the aria ids in the `InputWrapper` context, keeping the id of the success message Mantine renders, which
 * rjsf has no element for. Mantine only puts that id in the context when the message is rendered. The context's
 * `labelId` is only replaced when one is given. For a group, the success id is passed on to its options instead, like
 * the field's other ids, since a screen reader doesn't read a group's description when focus moves to an option.
 */
function InputWrapperAriaProvider({
  describedBy,
  labelId,
  successId,
  successOnOptions,
  children,
}: {
  describedBy?: string;
  labelId?: string;
  successId: string;
  successOnOptions: boolean;
  children: ReactNode;
}) {
  const inputWrapperContext = use(InputWrapperContext);
  const shownSuccessId = useShownSuccessId(successId);
  const value = {
    ...inputWrapperContext,
    ...(labelId && { labelId }),
    describedBy: [describedBy, !successOnOptions && shownSuccessId].filter(Boolean).join(' ') || undefined,
  };
  const provider = <InputWrapperContext value={value}>{children}</InputWrapperContext>;
  return successOnOptions ? <GroupSuccessIdContext value={shownSuccessId}>{provider}</GroupSuccessIdContext> : provider;
}

/** Renders the options of a group from `useGroupAriaProps`, giving each the `optionProps` it returned, plus the id of
 * the group's success message while Mantine renders it, which is only known inside the group's wrapper
 */
export function GroupOptions({
  optionProps,
  children,
}: {
  optionProps: GenericObjectType;
  children: (optionProps: GenericObjectType) => ReactNode;
}): ReactNode {
  const shownSuccessId = use(GroupSuccessIdContext);
  const describedOptionProps = useMemo(
    () =>
      shownSuccessId
        ? {
            ...optionProps,
            'aria-describedby': [optionProps['aria-describedby'], shownSuccessId].filter(Boolean).join(' '),
          }
        : optionProps,
    [optionProps, shownSuccessId],
  );
  return children(describedOptionProps);
}

interface AriaContainerOptions {
  id: string;
  ownDescriptionProps?: unknown;
  successId: string;
  describedBy?: string;
  labelId?: string;
  idsLabel: boolean;
  ownLabelProps?: unknown;
  ownErrorProps?: GenericObjectType;
  ownSuccessProps?: GenericObjectType;
  ownContainer?: unknown;
  wrapperObject?: GenericObjectType;
  before?: ReactNode;
  after?: ReactNode;
  successOnOptions?: boolean;
}

/** Builds the `inputContainer` that overrides the aria ids Mantine reads from the `InputWrapper` context, wrapping
 * `ownContainer`, the container Mantine would otherwise render, between anything in `before` and `after`. The error
 * element Mantine renders is given the field's `errorId(id)`, the id the input is described by, the success message the
 * known `successId`, since Mantine's components derive it differently, and the description is rendered as a `div`.
 * Where `idsLabel` is set, the label is given an id too, from `ownLabelProps`. These are set top-level and in
 * `wrapperProps`, since an explicit prop replaces the theme's default and Mantine gives the two a different precedence
 * for inputs and groups.
 */
function useAriaContainerProps({
  id,
  ownDescriptionProps,
  successId,
  describedBy,
  labelId,
  idsLabel,
  ownLabelProps,
  ownErrorProps,
  ownSuccessProps,
  ownContainer,
  wrapperObject,
  before,
  after,
  successOnOptions = false,
}: AriaContainerOptions) {
  const container = useCallback(
    (children: ReactNode) => (
      <InputWrapperAriaProvider
        describedBy={describedBy}
        labelId={labelId}
        successId={successId}
        successOnOptions={successOnOptions}
      >
        {before}
        {isInputContainer(ownContainer) ? ownContainer(children) : children}
        {after}
      </InputWrapperAriaProvider>
    ),
    [describedBy, labelId, successId, successOnOptions, before, after, ownContainer],
  );
  return useMemo(() => {
    const descriptionProps = withDescriptionDiv(ownDescriptionProps, id);
    const errorProps = { ...ownErrorProps, id: errorId(id) };
    const successProps = { ...ownSuccessProps, id: successId };
    const labelProps = idsLabel ? { labelProps: withLabelId(ownLabelProps, id) } : undefined;
    return {
      inputContainer: container,
      ...labelProps,
      descriptionProps,
      errorProps,
      successProps,
      wrapperProps: {
        ...wrapperObject,
        inputContainer: container,
        ...labelProps,
        descriptionProps,
        errorProps,
        successProps,
      },
    };
  }, [
    container,
    id,
    ownDescriptionProps,
    idsLabel,
    ownErrorProps,
    ownLabelProps,
    ownSuccessProps,
    successId,
    wrapperObject,
  ]);
}

/** Picks the `names` options of the shape Mantine expects, so that one of another shape falls back to the theme's, as
 * it does when `cleanupOptions()` leaves it out
 *
 * @param options - The widget's options
 * @param names - The names of the options to pick
 * @returns - The picked options, `undefined` where one is of another shape
 */
function pickOptions(options: GenericObjectType, names: readonly string[]) {
  return Object.fromEntries(
    names.map((name) => {
      const value = options[name];
      if (name === 'wrapperProps') {
        return [name, wrapperPropsOption(value)];
      }
      return [name, fitsOption(name, value) ? value : undefined];
    }),
  );
}

const rootSlotKeys = ['classNames', 'styles', 'attributes'];

function withoutRootSlot(value: unknown): unknown {
  if (typeof value === 'function') {
    return (...args: unknown[]) => withoutRootSlot(Reflect.apply(value, undefined, args));
  }
  if (!isObject(value)) {
    return value;
  }
  const { root: _root, ...rest } = value;
  return rest;
}

/** A value for a style prop that renders no style. `undefined` would let `Input.Wrapper` fall back to the theme's, and
 * an object is a responsive value, for which Mantine renders a `<style>` element. A color prop throws on anything but
 * a string.
 */
function noStyle(name: string) {
  const type = asObject(Reflect.get(STYLE_PROPS_DATA, name))?.type;
  return type === 'color' || type === 'textColor' ? '' : null;
}

/** Keeps only the root element props set in `ownWrapperProps`, for a wrapper around inputs that apply the theme's root
 * element props to their own wrappers: `className`, `style`, `mod`, the style props such as `mt`, and the `root` entry
 * of `classNames`, `styles` and `attributes`. `Input.Wrapper` fills an `undefined` prop from `InputWrapper`'s theme
 * `defaultProps`, so those the theme sets are given values that render nothing.
 */
function withOwnRootProps(
  wrapperProps: GenericObjectType,
  wrapperDefaults: GenericObjectType,
  ownWrapperProps: GenericObjectType = {},
): GenericObjectType {
  const {
    rest: { className: _className, style: _style, mod: _mod, ...rest },
  } = extractStyleProps(wrapperProps);
  const { styleProps: themeStyleProps } = extractStyleProps(wrapperDefaults);
  const { styleProps: ownStyleProps, rest: own } = extractStyleProps(ownWrapperProps);
  const slots = rootSlotKeys.filter((key) => !(key in ownWrapperProps));
  return {
    ...rest,
    ...Object.fromEntries(slots.map((key) => [key, withoutRootSlot(rest[key])])),
    ...Object.fromEntries(Object.keys(themeStyleProps).map((name) => [name, noStyle(name)])),
    ...ownStyleProps,
    className: own.className ?? '',
    style: own.style ?? {},
    mod: own.mod ?? {},
  };
}

/** Gets the label a widget names its control by itself, whether Mantine shows it or the widget keeps it hidden: none
 * where its field's plan has the label drawn elsewhere, by the template or by a field above, whose label names the
 * control instead, and the plan's `aria-label` where `ui:label: false` hides the label, which beneath a field above
 * whose label is hidden too is that field's text rather than the widget's own
 *
 * @param props - The widget's `label` and `presentation`
 * @returns - The label, or undefined where the widget names its control by none of its own
 */
export function getOwnLabel<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: Pick<WidgetProps<T, S, F>, 'label' | 'presentation'>) {
  const { label, presentation } = props;
  if (presentation && isLabelledByTemplate(presentation)) {
    return undefined;
  }
  return presentation?.control?.attributes['aria-label'] ?? (label || undefined);
}

/** Renders the field's title `hidden` when Mantine won't render it, because it is hidden or left out of
 * `inputWrapperOrder`, so that the elements labelled by `titleId(id)` keep an accessible name
 */
export function useHiddenTitle(
  id: string,
  label: ReactNode,
  hideLabel: boolean | undefined,
  inputWrapperOrder: unknown,
) {
  const titleRendered = !hideLabel && !!label && rendersWrapperPart(inputWrapperOrder, 'label');
  return useMemo(
    () =>
      !!label && !titleRendered ? (
        <span id={titleId(id)} hidden>
          {label}
        </span>
      ) : undefined,
    [id, label, titleRendered],
  );
}

export type OwnKeys<P, Base> = Exclude<keyof P, keyof Base>;

/** The Mantine input props `Checkbox.Group` and `Radio.Group` don't take, which they would pass on to their root
 * element as unknown attributes
 */
type GroupExcludedKey = Exclude<
  keyof __BaseInputProps | OwnKeys<InputProps, BoxProps & StylesApiProps<InputFactory>>,
  keyof CheckboxGroupProps | keyof RadioGroupProps | `__${string}`
>;

// A record, not a list, so that a prop a later Mantine release adds fails typecheck until it is listed here
const groupExcludedKeyRecord: Record<GroupExcludedKey, true> = {
  inputSize: true,
  leftSection: true,
  leftSectionPointerEvents: true,
  leftSectionProps: true,
  leftSectionWidth: true,
  loaderProps: true,
  loading: true,
  loadingPosition: true,
  multiline: true,
  pointer: true,
  radius: true,
  rightSection: true,
  rightSectionPointerEvents: true,
  rightSectionProps: true,
  rightSectionWidth: true,
  rootRef: true,
  withAria: true,
  withErrorStyles: true,
  withSuccessStyles: true,
};
/** The options `cleanupOptions()` leaves out for `CheckboxesWidget` and `RadioWidget`, besides rjsf's own */
export const groupExcludedKeys: ReadonlySet<string> = new Set(Object.keys(groupExcludedKeyRecord));

// A record, not a list, so that a prop a later Mantine release adds fails typecheck until it is listed here. React types
// `prefix` as an RDFa attribute of every element, so `TextInputProps` has it too, though only `NumberInput` reads it
const numberInputOwnKeyRecord: Record<
  Exclude<OwnKeys<NumberInputProps, TextInputProps>, `__${string}`> | 'prefix',
  true
> = {
  allowDecimal: true,
  allowLeadingZeros: true,
  allowNegative: true,
  allowedDecimalSeparators: true,
  clampBehavior: true,
  controlsPosition: true,
  decimalScale: true,
  decimalSeparator: true,
  fixedDecimalScale: true,
  handlersRef: true,
  hideControls: true,
  isAllowed: true,
  largeStep: true,
  onMaxReached: true,
  onMinReached: true,
  onValueChange: true,
  prefix: true,
  selectAllOnFocus: true,
  smallStep: true,
  startValue: true,
  stepHoldDelay: true,
  stepHoldInterval: true,
  suffix: true,
  thousandSeparator: true,
  thousandsGroupStyle: true,
  trimLeadingZeroesOnBlur: true,
  valueIsNumericString: true,
  withKeyboardEvents: true,
};
/** The options `cleanupOptions()` leaves out for the text input a numeric field renders in place of `NumberInput` */
export const numberInputOwnKeys: ReadonlySet<string> = new Set(Object.keys(numberInputOwnKeyRecord));

/** The `InputWrapper` options a widget's options can set; rjsf renders the title, description and errors itself */
export type FieldWrapperOptionKey = Exclude<
  OwnKeys<InputWrapperProps, BoxProps & StylesApiProps<InputWrapperFactory> & ElementProps<'div'>>,
  `__${string}` | 'label' | 'description' | 'error' | 'required'
>;

// A record, not a list, so that an option a later Mantine release adds fails typecheck until it is listed here
const fieldWrapperOptionKeyRecord: Record<FieldWrapperOptionKey, true> = {
  descriptionProps: true,
  errorProps: true,
  inputContainer: true,
  inputWrapperOrder: true,
  labelElement: true,
  labelProps: true,
  size: true,
  success: true,
  successProps: true,
  withAsterisk: true,
  withBlockChildren: true,
};
// They style the title, description and errors too, which only the field's wrapper renders
const stylesApiKeyRecord: Record<keyof StylesApiProps<InputWrapperFactory>, true> = {
  attributes: true,
  classNames: true,
  styles: true,
  unstyled: true,
  variant: true,
  vars: true,
};
const fieldWrapperOptionKeys = Object.keys(fieldWrapperOptionKeyRecord) as FieldWrapperOptionKey[];
const fieldWrapperPickedKeys = [...fieldWrapperOptionKeys, 'wrapperProps'];
// The options the aria props of an input or a group override, as a subset of the field wrapper options
const ariaOptionKeys = [
  'descriptionProps',
  'errorProps',
  'inputContainer',
  'labelProps',
  'successProps',
] as const satisfies readonly FieldWrapperOptionKey[];
// Each also resolves its `inputWrapperOrder`, to tell whether it renders the error slot
const inputOptionKeys = [...ariaOptionKeys, 'inputWrapperOrder'] as const;
const inputPickedKeys = [...inputOptionKeys, 'wrapperProps'];

// Mantine's own default container, given explicitly, since an `undefined` one falls back to the theme's
function renderChildren(children: ReactNode): ReactNode {
  return children;
}

/**
 * A props hook for the `Input.Wrapper` a widget renders around inputs that don't render their own wrapper, such as a
 * `Slider` or the parts of a date, so that Mantine lays out and styles the field's title, description and errors as
 * it does an input's. The title gets the id `titleId(id)`. A widget whose inputs are named by that id renders the
 * title itself, `hidden`, with `useHiddenTitle()` and the `inputWrapperOrder` returned here, for when Mantine doesn't
 * render it; it goes beside the wrapper rather than in it, since a custom `inputContainer`, like Mantine's `Tooltip`,
 * may only accept the single element Mantine's own inputs pass it. The wrapper options are
 * resolved as Mantine's inputs resolve them, from the widget's options and `Input`'s and `InputWrapper`'s theme
 * `defaultProps`; the widget's own component's theme `defaultProps` aren't applied to the wrapper, since Mantine would
 * spread them on its root element. The wrapper gets no `id`, which Mantine would put on its root element and point the
 * title's `for` at, though the widget's inputs have their own ids; the title gets no `for`.
 *
 * @param widgetProps - The props of the widget, from which the label, description, errors and options are derived
 * @param inputComponent - The Mantine component of the widget's inputs, whose theme `defaultProps` size them over the
 *   wrapper's theme, as Mantine sizes an input
 * @param [containerOnInputs=false] - Whether the widget's inputs render the `inputContainer` themselves, each in its
 *   own wrapper, so that the field's wrapper mustn't render it again
 * @returns - The `wrapperProps` to spread on `Input.Wrapper`, the `inputWrapperOrder` they resolve to, whether the
 *   field is `invalid`, for its inputs to say so too, the `successId` of the wrapper's success message, for its
 *   inputs to be described by through `useShownSuccessId()` while it is shown, the `size` of its inputs, the field's
 *   own, `ui:options.size` before `wrapperProps.size`, else their component's theme size, else the wrapper's, and
 *   `slotlessErrors`, the errors to render beside the wrapper where its `inputWrapperOrder` leaves out the error slot
 */
export function useFieldWrapperProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(widgetProps: WidgetProps<T, S, F>, inputComponent: 'Slider' | 'Select', containerOnInputs = false) {
  const { id, label, options } = widgetProps;
  const hideLabel = !widgetDrawsLabel<T, S, F>(widgetProps);
  const { description } = getDescriptionProps(widgetProps);
  const pickedOptions = pickOptions(options, fieldWrapperPickedKeys);
  const inputThemeSize: unknown = useProps<GenericObjectType>(inputComponent, {}, {}).size;
  // As a Mantine input takes its top-level `size`, while `wrapperProps.size` sizes only its wrapper
  const ownSize: unknown = options.size ?? asObject(options.wrapperProps)?.size;
  // Inputs that render their own wrappers apply the theme's `wrapperProps` to them, so only its wrapper options and
  // Styles API props, which style the parts only the field's wrapper renders, reach the field's wrapper, where
  // `withOwnRootProps()` drops their `root` entries
  const themeWrapperOptions = Object.fromEntries(
    Object.entries(asObject(useProps<GenericObjectType>(wrapperThemeNames, {}, {}).wrapperProps) ?? {}).filter(
      ([key]) => Object.hasOwn(fieldWrapperOptionKeyRecord, key) || Object.hasOwn(stylesApiKeyRecord, key),
    ),
  );
  const { labelElement, wrapperProps: inputWrapperProps } = useInputProps(
    'InputWrapper',
    {},
    containerOnInputs && pickedOptions.wrapperProps == null
      ? { ...pickedOptions, wrapperProps: themeWrapperOptions }
      : pickedOptions,
  );
  // `Input.Wrapper` would size its title, description and errors by the `size` in `__stylesApiProps`, the top-level
  // props, rather than by its own, which a `wrapperProps.size` may have replaced
  const { __stylesApiProps: _stylesApiProps, id: _id, ...mantineWrapperProps } = inputWrapperProps;
  // Resolved as `Input.Wrapper` resolves them, since some are read or replaced here. `useInputProps` leaves
  // `labelElement` with the input, while this wrapper takes it.
  const wrapperDefaults = useProps<GenericObjectType>('InputWrapper', {}, {});
  const resolved: GenericObjectType = { ...wrapperDefaults, ...filterProps({ labelElement, ...mantineWrapperProps }) };
  // The widget's inputs apply the theme's root element props to the wrappers they render
  const wrapperProps = containerOnInputs
    ? withOwnRootProps(resolved, wrapperDefaults, asObject(options.wrapperProps))
    : resolved;
  const error = getWidgetError<T, S, F>(widgetProps);
  const ownSuccessProps = asObject(resolved.successProps);
  const successId = ownIdOr(ownSuccessProps, partId(id, 'success'));
  const ownInputContainer = isInputContainer(wrapperProps.inputContainer) ? wrapperProps.inputContainer : undefined;
  return {
    wrapperProps: {
      ...wrapperProps,
      inputContainer: containerOnInputs ? renderChildren : ownInputContainer,
      inputWrapperOrder: Array.isArray(wrapperProps.inputWrapperOrder) ? wrapperProps.inputWrapperOrder : undefined,
      label: labelValue(label || undefined, hideLabel, false),
      labelProps: { ...asObject(resolved.labelProps), id: titleId(id), htmlFor: undefined },
      ...getRequiredProps<T, S, F>(widgetProps),
      description,
      descriptionProps: withDescriptionDiv(resolved.descriptionProps, id),
      error,
      errorProps: { ...asObject(resolved.errorProps), id: errorId(id) },
      successProps: { ...ownSuccessProps, id: successId },
    },
    inputWrapperOrder: resolved.inputWrapperOrder,
    size: (ownSize ?? inputThemeSize ?? wrapperProps.size) as InputWrapperProps['size'],
    invalid: !!error,
    successId,
    slotlessErrors: getSlotlessErrors<T, S, F>(widgetProps, resolved.inputWrapperOrder),
  };
}

/**
 * A props hook that points a Mantine input's `aria-describedby` at the ids it is given.
 * Mantine's `Input` sets `aria-describedby` from the `InputWrapper` context after spreading the caller's props, so an
 * `aria-describedby` prop never reaches the DOM, and that context only knows about Mantine's own description and error
 * elements. Overriding the context from `inputContainer` is the one place the value Mantine applies can be replaced.
 * The container, `labelProps`, `successProps`, `errorProps` and `descriptionProps` Mantine would otherwise apply are
 * resolved as Mantine's inputs resolve them, from the widget's options and the theme's `defaultProps`, and the error
 * element is given the field's `errorId(id)`, whatever `errorProps.id` says.
 *
 * @param component - The Mantine input the props are spread on, whose theme `defaultProps` supply any `inputContainer`
 * @param id - The id of the field the input belongs to
 * @param options - The widget's options, whose own `inputContainer`, if any, is still applied inside the override
 * @param settings - `describedBy`, the ids to describe the input by, `slotlessErrors`, which gets what to render after
 *   the input from the `inputWrapperOrder` it resolves to, and `label`, the input's own label, which names it through
 *   `aria-label` where that `inputWrapperOrder` leaves the label out, since Mantine then renders no label to name it,
 *   unless the options or the theme give an `aria-label` of their own
 * @returns - An object to spread on the props of the Mantine input, after the theme props
 */
export function useAriaDescribedByProps(
  component: AriaInputComponentName,
  id: string,
  options: GenericObjectType,
  {
    describedBy,
    slotlessErrors,
    label,
  }: {
    describedBy?: string;
    slotlessErrors?: (inputWrapperOrder: unknown) => ReactNode;
    label?: string;
  },
) {
  const props = useProps<GenericObjectType>(themeComponentNames[component], {}, pickOptions(options, inputPickedKeys));
  const wrapperObject = useMemo(() => wrapperPropsOption(props.wrapperProps), [props.wrapperProps]);
  // As in Mantine's `useInputProps`, a key present in `wrapperProps` wins even when `undefined`, which `Input.Wrapper`
  // then resolves from `InputWrapper`'s theme `defaultProps`
  const fromWrapper = (name: string): unknown =>
    wrapperObject && name in wrapperObject ? wrapperObject[name] : props[name];
  const resolved = useProps<GenericObjectType>(
    'InputWrapper',
    {},
    Object.fromEntries(inputOptionKeys.map((name) => [name, fromWrapper(name)])),
  );
  const ownSuccessProps = asObject(resolved.successProps);
  const containerProps = useAriaContainerProps({
    id,
    successId: ownIdOr(ownSuccessProps, partId(id, 'success')),
    describedBy,
    ownDescriptionProps: resolved.descriptionProps,
    // Mantine's `Select` and `MultiSelect` name their listbox by the `-label` id they derive, whatever the label's id
    idsLabel: component !== 'Select' && component !== 'MultiSelect',
    ownLabelProps: resolved.labelProps,
    ownErrorProps: asObject(resolved.errorProps),
    ownSuccessProps,
    ownContainer: resolved.inputContainer,
    wrapperObject,
    after: slotlessErrors?.(resolved.inputWrapperOrder),
  });
  return label &&
    !options['aria-label'] &&
    !props['aria-label'] &&
    !rendersWrapperPart(resolved.inputWrapperOrder, 'label')
    ? { ...containerProps, 'aria-label': label }
    : containerProps;
}

/**
 * A props hook for a widget's Mantine input, which takes the `error` `getWidgetError()` gives: its field's plan,
 * through `useAriaDescribedByProps()`. The input is described and named by the `aria-describedby`, `aria-labelledby`
 * and `aria-label` it is given, those `getControlAttributes()` gives by default, the second for a label drawn
 * elsewhere with no `for` and the third for a label `ui:label: false` hides, else by its own label through
 * `aria-label` where its `inputWrapperOrder` leaves the label out and neither its options nor the theme give an
 * `aria-label`, and the errors the widget draws are
 * rendered by the registry's `FieldErrorTemplate` where its `inputWrapperOrder` leaves out Mantine's error slot.
 *
 * @param component - The Mantine input the props are spread on
 * @param widgetProps - The props of the widget
 * @param [attributes] - The `aria-describedby`, `aria-labelledby` and `aria-label` to give the input, such as those
 *   `getControlAttributes()` gives with the ids of the elements the widget renders to describe it
 * @returns - An object to spread on the props of the Mantine input, after the theme props
 */
export function useInputAriaProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(
  component: AriaInputComponentName,
  widgetProps: WidgetProps<T, S, F>,
  attributes: Pick<ControlAttributes, 'aria-describedby' | 'aria-labelledby' | 'aria-label'> = getControlAttributes<
    T,
    S,
    F
  >(widgetProps),
) {
  const { id, options } = widgetProps;
  const { 'aria-describedby': describedBy, 'aria-labelledby': labelledBy, 'aria-label': ariaLabel } = attributes;
  const ariaProps = useAriaDescribedByProps(component, id, options, {
    describedBy,
    slotlessErrors: (inputWrapperOrder) => getSlotlessErrors<T, S, F>(widgetProps, inputWrapperOrder),
    // Only a label the widget draws, which `inputWrapperOrder` may leave out; one drawn elsewhere names the input already
    label: widgetDrawsLabel<T, S, F>(widgetProps) ? getOwnLabel<T, S, F>(widgetProps) : undefined,
  });
  // Each left out rather than `undefined` where none is given, so one in the options still applies
  return {
    ...ariaProps,
    ...(labelledBy && { 'aria-labelledby': labelledBy }),
    ...(ariaLabel && { 'aria-label': ariaLabel }),
  };
}

/**
 * A props hook for `Checkbox.Group` and `Radio.Group`, which render the field's label and take their group element's
 * `aria-describedby` and `aria-labelledby` from the `InputWrapper` context. Each option input is described by the
 * ids `getControlDescribedBy()` gives, as in `@rjsf/core`, and by the success message while Mantine renders it, so the
 * group is left undescribed rather than having a screen reader repeat the description, error and help on entering it.
 * Each option is also marked invalid while its field's plan marks the control invalid, since Mantine's group element
 * takes no `aria-invalid`, and each radio required when the field is. The group is labelled as `getGroupAttributes()`
 * says, by a label the plan has drawn elsewhere, or by the field's title id: the label the widget shows has that id,
 * and one Mantine doesn't render, because it is hidden or left out of `inputWrapperOrder`, is still rendered with it,
 * `hidden`, since a group needs an accessible name. Mantine only labels the group by a label it renders itself. The
 * errors the widget draws are rendered by the registry's `FieldErrorTemplate` where `inputWrapperOrder` leaves out
 * Mantine's error slot. The container, `labelProps`, `descriptionProps`, `errorProps`,
 * `successProps` and `inputWrapperOrder` Mantine would otherwise apply are resolved as Mantine's groups resolve them:
 * the widget's options or the group's theme `defaultProps`, then `wrapperProps`, then `InputWrapper`'s theme
 * `defaultProps`. The error element is given the field's `errorId(id)`, whatever `errorProps.id` says.
 *
 * @param component - The Mantine group the props are spread on, whose theme `defaultProps` supply any `inputContainer`
 * @param widgetProps - The props of the widget, from which the label, its visibility, the errors and the options are
 *   derived
 * @returns - The `groupProps` to spread on the Mantine group, after the theme props, including the `error` it
 *   renders, and the `optionProps` to give `GroupOptions`, which renders the option inputs
 */
export function useGroupAriaProps<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(component: 'CheckboxGroup' | 'RadioGroup', widgetProps: WidgetProps<T, S, F>) {
  const { id, required, options, presentation, registry } = widgetProps;
  const hideLabel = !widgetDrawsLabel<T, S, F>(widgetProps);
  const label = getOwnLabel<T, S, F>(widgetProps);
  const props = useProps<GenericObjectType>(component, {}, pickOptions(options, inputPickedKeys));
  const wrapperObject = wrapperPropsOption(props.wrapperProps);
  // A group spreads its own props after `wrapperProps`, the reverse of an input, then `Input.Wrapper` falls back to
  // `InputWrapper`'s theme `defaultProps`
  const resolved = useProps<GenericObjectType>(
    'InputWrapper',
    {},
    Object.fromEntries(
      inputOptionKeys.map((name) => [name, props[name] !== undefined ? props[name] : wrapperObject?.[name]]),
    ),
  );
  // The label the widget draws, shown or hidden, where the plan names the group by no other
  const role = component === 'RadioGroup' ? 'radiogroup' : 'group';
  const { group, option, requiredCue } = getGroupAttributes<T, S, F>(
    widgetProps,
    role,
    label ? titleId(id) : undefined,
  );
  const shownLabel = labelValue(label, hideLabel, false);
  // Mantine's group element takes its name only from the `InputWrapper` context's `labelId`, so any name no shown label
  // gives it is a hidden title. An `aria-label` in the options comes first, as in a `SelectWidget`, though a label on
  // screen, Mantine's or the plan's, still names the group, where it would not name a select
  const optionsAriaLabel = typeof options['aria-label'] === 'string' ? options['aria-label'] : undefined;
  // It replaces the name `getGroupAttributes()` gives a group no label names, which ends in the required cue
  const optionsName =
    optionsAriaLabel && role === 'group' && !requiredCue && presentation?.control?.attributes.required
      ? `${optionsAriaLabel} ${registry.translateString(TranslatableString.RequiredGroupCue)}`
      : optionsAriaLabel;
  const labelledByPlan = !label && group['aria-labelledby'];
  const hiddenLabel = useHiddenTitle(
    id,
    labelledByPlan ? undefined : optionsName || (group['aria-label'] ?? label),
    hideLabel || !label,
    resolved.inputWrapperOrder,
  );
  const labelledBy = group['aria-labelledby'] ?? (hiddenLabel ? titleId(id) : undefined);
  const ownSuccessProps = asObject(resolved.successProps);
  const containerProps = useAriaContainerProps({
    id,
    successId: ownIdOr(ownSuccessProps, partId(id, 'success')),
    labelId: labelledBy,
    ownDescriptionProps: resolved.descriptionProps,
    // A group gives its label the field's title id itself
    idsLabel: false,
    ownErrorProps: asObject(resolved.errorProps),
    ownSuccessProps,
    ownContainer: resolved.inputContainer,
    wrapperObject,
    before: hiddenLabel,
    after: getSlotlessErrors<T, S, F>(widgetProps, resolved.inputWrapperOrder),
    successOnOptions: true,
  });
  const invalid = hasWidgetErrors<T, S, F>(widgetProps);
  // Mantine's `Checkbox` and `Radio` only style an `error`. Each radio is required, as in `@rjsf/core`, since checking
  // any one of them satisfies it, where a required checkbox would have to be checked.
  const optionRequired = component === 'RadioGroup' && required;
  const describedBy = option['aria-describedby'];
  const optionProps = useMemo(
    () => ({
      'aria-describedby': describedBy,
      'aria-invalid': invalid || undefined,
      required: optionRequired || undefined,
    }),
    [describedBy, invalid, optionRequired],
  );
  return {
    groupProps: {
      // Over the one in the theme props, which Mantine would put on its wrapper, naming nothing
      'aria-label': undefined,
      label: shownLabel,
      labelProps: { ...asObject(resolved.labelProps), id: titleId(id) },
      error: getWidgetError<T, S, F>(widgetProps),
      ...containerProps,
    },
    optionProps,
    requiredCue,
  };
}
