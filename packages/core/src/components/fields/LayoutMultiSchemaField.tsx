import { use, useMemo } from 'react';
import {
  enumOptionsIsDisabled,
  enumOptionsValueForIndex,
  getByPath,
  getDiscriminatorFieldFromSchema,
  groupEnumOptions,
  isConstantOptionList,
  isEnumOptionsGroup,
  setByPath,
  renderedOptionTitles,
  renderedOptionsUiSchema,
  selectOptionUiSchema,
  fieldPathToName,
  getUiOptions,
  toFieldPath,
  unsetByPath,
  withoutFieldOptions,
} from '@rjsf/utils';
import type { FieldProps, FormContextType, RJSFSchema, StrictRJSFSchema, UiSchema } from '@rjsf/utils';

import useOptionSelection from '../../hooks/useOptionSelection.ts';
import useSendBlur from '../../hooks/useSendBlur.ts';
import useSendOptionSwitch, { selectSwitchedOption } from '../../hooks/useSendOptionSwitch.ts';
import useUiState from '../../hooks/useUiState.ts';
import { optionListKey, retrievedOptionListOf, shownSelection } from '../uiState.ts';
import { getWidgetErrorProps, getWidgetLabelProps, optionsKeywordOf } from './fieldWidgetUtils.ts';
import formDataForNewOption from './formDataForNewOption.ts';
import {
  computeEnumOptions,
  getFirstOption,
  getSelectedOptionIndex,
  getSelectorField,
  resolveSelectorWidget,
} from './layoutMultiSchemaFieldSelector.ts';
import { withoutNamedField } from './namedField.ts';
import ShownOptionContext from './ShownOptionContext.ts';

/** Returns the field's `uiSchema` without the `ui:field` and `ui:fieldReplacesAnyOrOneOf` that had `SchemaField` render
 * this field in place of the options. A layout grid writes them into a cell's `uiSchema` itself, and
 * they mean nothing to the selector widget or to the option a switch selects, whose uiSchema falls back to this one
 *
 * @param uiSchema - The uiSchema of the field
 * @returns - `uiSchema` itself when it holds neither directive, else a copy without them
 */
function omitFieldDirectives<T, S extends StrictRJSFSchema, F extends FormContextType>(
  uiSchema: UiSchema<T, S, F> | undefined,
): UiSchema<T, S, F> | undefined {
  if (!uiSchema) {
    return uiSchema;
  }
  const withoutField = withoutNamedField<T, S, F>(uiSchema);
  if (withoutField['ui:fieldReplacesAnyOrOneOf'] === undefined) {
    return withoutField;
  }
  const strippedUiSchema: UiSchema<T, S, F> = { ...withoutField };
  delete strippedUiSchema['ui:fieldReplacesAnyOrOneOf'];
  return strippedUiSchema;
}

/** The `LayoutMultiSchemaField` is an adaptation of the `MultiSchemaField` but changed considerably to only
 * support `anyOf`/`oneOf` fields that are being displayed in a `LayoutGridField` where the field selection is shown as
 * a radio group by default. It expects that a `selectorField` is provided (either directly via the `discriminator`
 * field or indirectly via `ui:optionsSchemaSelector` in the `uiSchema`) to help determine which `anyOf`/`oneOf` schema
 * is active. If no `selectorField` is specified, then an error is thrown.
 *
 * It renders the selector widget alone: `SchemaField` renders it in place of the options, within the `FieldTemplate`
 * it renders for every field, and resolves its label, `ui:disabled`, `ui:readonly`, `ui:required`, `ui:hideError` and
 * deprecation handling, as for any other field. Its selector is disabled too when there are no options to select
 */
export default function LayoutMultiSchemaField<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: FieldProps<T, S, F>) {
  const {
    name,
    disabled: fieldDisabled = false,
    formData,
    fieldPath,
    id,
    onBlur,
    onChange,
    onFocus,
    registry,
    uiSchema: namingUiSchema,
    schema,
    autofocus,
    readonly,
    required,
    errorSchema,
    hideError,
    // oxlint-disable-next-line typescript/no-deprecated -- handed on to its widget, for one that doesn't read `presentation`
    rawErrors,
    presentation,
    title: parentTitle,
  } = props;
  const { widgets, schemaUtils, globalUiOptions, uiSchemaDefinitions, translateString } = registry;
  const sendOptionSwitch = useSendOptionSwitch(fieldPath);
  const options = useMemo(
    () => retrievedOptionListOf<T, S, F>(schemaUtils, schema, formData),
    [schemaUtils, schema, formData],
  );
  const discriminator = getDiscriminatorFieldFromSchema<S>(schema);
  // The selector names the option, but a cell of the grid shows the one the form selects for these options
  const { selectedOption: cellsOption, selectOption } = useOptionSelection<T, S, F>(
    registry,
    fieldPath,
    options,
    formData,
    discriminator,
  );
  const { uiState, isOwn } = useUiState();
  // Options `SchemaField` renders beside this field show the option the form selects, not the grid's cells
  const isRenderedBeside = use(ShownOptionContext)?.fieldPath === fieldPath;
  const uiSchema = useMemo(() => omitFieldDirectives<T, S, F>(namingUiSchema), [namingUiSchema]);
  const keyword = optionsKeywordOf<S>(schema);
  // Each option reads the entry of the option of the field's list as written that it was built from
  const optionsUiSchema = useMemo(
    () => renderedOptionsUiSchema<T, S, F>(uiSchema, schema, schemaUtils.getRootSchema()),
    [uiSchema, schema, schemaUtils],
  );
  // An option a merge of lists built is named by each option it was built from, as `MultiSchemaField` names it. The
  // name is its entry's `ui:title`, read at its position in the schema before a `ui:enumOrder` reorders the list
  const labelledBy = useMemo(() => {
    const titles = renderedOptionTitles<T, S, F>(
      uiSchema,
      schema,
      schemaUtils.getRootSchema(),
      translateString,
      uiSchemaDefinitions,
    );
    const entries = titles?.some((title) => title !== undefined)
      ? titles.map((title, index): UiSchema<T, S, F> => {
          const entry: UiSchema<T, S, F> = optionsUiSchema?.[index] ?? {};
          return title === undefined ? entry : { ...entry, 'ui:title': title };
        })
      : optionsUiSchema;
    if (!entries) {
      return uiSchema;
    }
    const base: UiSchema<T, S, F> = uiSchema ?? {};
    return { ...base, [keyword]: entries };
  }, [uiSchema, schema, schemaUtils, translateString, uiSchemaDefinitions, optionsUiSchema, keyword]);
  const enumOptions = useMemo(
    () => computeEnumOptions(schema, schemaUtils, labelledBy, formData),
    [schema, schemaUtils, labelledBy, formData],
  );
  const disabled = fieldDisabled || enumOptions.length === 0;
  const allUiOptions = useMemo(() => getUiOptions<T, S, F>(uiSchema, globalUiOptions), [uiSchema, globalUiOptions]);
  const selectorField = getSelectorField<T, S, F>(schema, allUiOptions);
  if (!selectorField) {
    throw new Error('No selector field provided for the LayoutMultiSchemaField');
  }
  // Its widget writes the selector field, so its blur touches that field, as a widget bound to it would
  const handleBlur = useSendBlur(toFieldPath(selectorField, fieldPath), onBlur, 'field');
  const firstOption = useMemo(
    () => getFirstOption<T, S, F>(schema, schemaUtils, selectorField),
    [schema, schemaUtils, selectorField],
  );
  const {
    widget: _widget,
    title = '',
    placeholder = '',
    optionsSchemaSelector: _optionsSchemaSelector,
    hideError: _hideError,
    // The `FieldTemplate` applies these, so the widget mustn't apply them a second time (#439)
    classNames: _classNames,
    style: _style,
    ...uiOptions
  } = allUiOptions;
  const selectedOption = getByPath(formData, selectorField);
  // Where two options share a selector value, the widget offers each by its index, since the value can't tell which
  // was picked. So does one that doesn't pin the selector, whose `undefined` value would read as clearing the selection
  const selectorValues = enumOptions.map(({ value }) => value);
  const byIndex = selectorValues.some((value, at) => value === undefined || selectorValues.indexOf(value) !== at);
  // The option the selector value names, the form's pick where options a merge of lists built from the same option
  // share that value. Offered by index, options that don't pin the selector are named by the form's pick alone
  const named = getSelectedOptionIndex<S>(enumOptions, selectorField, selectedOption, (indices) =>
    indices.includes(cellsOption) ? cellsOption : indices[0],
  );
  const isUnnamed = byIndex && named < 0;
  // The option the data is held under, which a switch carries the data from
  const heldOptionIndex = isUnnamed ? cellsOption : named;
  // Where the value names none, the option the grid's cells show, so the selector never shows an option checked whose
  // cells don't render, which a click on it then couldn't pick. Options of constants render no cells, nor does a field
  // with no store above it, whose picks go to `useOptionSelection()`'s store of its own, not this one
  const shownOptionIndex =
    isUnnamed && !isOwn && !isRenderedBeside && !isConstantOptionList<S>(options, schema)
      ? (shownSelection<T, S, F>(schemaUtils, schema, keyword, formData, fieldPath, uiState, discriminator)?.index ??
        -1)
      : heldOptionIndex;
  const { Widget } = resolveSelectorWidget<T, S, F>(schema, firstOption, selectorField, allUiOptions, widgets);

  /** Callback function that updates the selected option and adjusts the form data based on the structure of the new
   * option, calling the `onChange` callback with the adjusted formData.
   *
   * @param opt - If the option is undefined, we are going to clear the selection otherwise we
   *      will use it as the selector value of the new option to select, or as its index where the widget offers
   *      options by index
   */
  const onOptionChange = (opt?: unknown) => {
    if (disabled || readonly) {
      return;
    }
    let newOptionIndex = -1;
    if (!byIndex) {
      newOptionIndex = getSelectedOptionIndex<S>(enumOptions, selectorField, opt);
    } else if (typeof opt === 'number') {
      newOptionIndex = opt;
    }
    const selectorValue = byIndex ? enumOptions[newOptionIndex]?.value : opt;
    const oldOptionIndex = heldOptionIndex;
    const newOption = enumOptions[newOptionIndex]?.schema;
    const oldOption = enumOptions[oldOptionIndex]?.schema;

    // The newly-selected option's own uiSchema is resolved the same way AnyOfField's optionsUiSchema/optionUiSchema
    // does — `uiSchema.oneOf[i]`/`uiSchema.anyOf[i]` when declared as an array holding an entry at that option's
    // index, falling back to this field's own uiSchema otherwise — so per-option ui:initialValue/ui:emptyValue overrides
    // apply the same way here as they do when the same schema is rendered through plain SchemaField/AnyOfField.
    // `uiSchemaDefinitions` comes from the registry: `uiSchema` here is only this field's own sub-uiSchema and
    // never carries the root's `ui:definitions` itself.
    const newOptionUiSchema = selectOptionUiSchema<T, S, F>(optionsUiSchema, uiSchema, newOptionIndex);
    const oldOptionUiSchema = selectOptionUiSchema<T, S, F>(optionsUiSchema, uiSchema, oldOptionIndex);
    const switched = formDataForNewOption<T, S, F>(schemaUtils, formData, newOption, oldOption, schema, {
      newOptionUiSchema: withoutFieldOptions<T, S, F>(newOptionUiSchema, uiSchema, keyword),
      oldOptionUiSchema: withoutFieldOptions<T, S, F>(oldOptionUiSchema, uiSchema, keyword),
      uiSchemaDefinitions,
      globalUiOptions,
      selectorField,
    });
    // An option that pins no selector value gets none, so the old option's value, kept where the new option declares
    // the selector, can't name the old option again
    if (switched.formData && selectorValue === undefined) {
      unsetByPath(switched.formData, selectorField);
    } else if (switched.formData) {
      setByPath(switched.formData, selectorField, selectorValue);
    }
    // With no option checked, re-selecting the one the data is held under would check it, so a refused switch puts back
    // the selection as it was, none included
    const listKey =
      shownOptionIndex < 0 && options ? optionListKey<S>(options, schemaUtils.getRootSchema()) : undefined;
    const selectionBefore = listKey === undefined ? undefined : uiState.selection(fieldPath, listKey);
    // Selected before the switch is sent, so the change's sanitize and live omit read the option it switches to
    selectOption(newOptionIndex);
    let sentData: unknown;
    const outcome = sendOptionSwitch(
      schema,
      {
        oldOption,
        newOption,
        oldUiSchema: oldOptionUiSchema,
        newUiSchema: newOptionUiSchema,
        // The option `oldOption` is, in the list the selection is stored by. Without options there is no selection
        oldIndex: options ? oldOptionIndex : -1,
        options,
      },
      formData,
      switched,
      (sent) => {
        sentData = sent;
        // Pass the component name in the path
        onChange(sent, fieldPath, undefined, id);
      },
    );
    if (listKey !== undefined && outcome?.kind === 'refused') {
      uiState.putBack(fieldPath, listKey, selectionBefore);
    } else {
      selectSwitchedOption<T, S, F>(
        selectOption,
        schemaUtils,
        { from: cellsOption, to: newOptionIndex, newOption: options?.[newOptionIndex] },
        formData,
        sentData,
        outcome,
      );
    }
  };

  // filtering the options based on the type of widget because `selectField` does not recognize the `convertOther` prop
  const widgetOptions = byIndex
    ? {
        ...uiOptions,
        enumOptions: enumOptions.map((option, index) => ({ ...option, value: index })),
        // `ui:enumDisabled` and `ui:optgroups` name selector values, so each option holding one is named by its index
        enumDisabled: selectorValues.flatMap((value, index) =>
          enumOptionsIsDisabled(value, uiOptions.enumDisabled) ? [index] : [],
        ),
        optgroups:
          uiOptions.optgroups &&
          Object.fromEntries(
            groupEnumOptions<S>(enumOptions, uiOptions.optgroups).flatMap((entry) =>
              isEnumOptionsGroup<S>(entry) ? [[entry.label, entry.options.map(({ index }) => index)]] : [],
            ),
          ),
      }
    : { enumOptions, ...uiOptions };
  let widgetValue = selectedOption;
  // The form's `onBlur`/`onFocus` are handed the selector value, as where the widget offers the values themselves, and a
  // cleared select's `ui:emptyValue` as it is
  let handleWidgetBlur = handleBlur;
  let handleWidgetFocus = onFocus;
  if (byIndex) {
    const selectorValueOf = (index: unknown) =>
      enumOptionsValueForIndex<S>(index as string | number, enumOptions, index);
    widgetValue = shownOptionIndex >= 0 ? shownOptionIndex : undefined;
    handleWidgetBlur = (blurId, index) => handleBlur(blurId, selectorValueOf(index));
    handleWidgetFocus = (focusId, index) => onFocus(focusId, selectorValueOf(index));
  }

  return (
    <Widget
      id={id}
      name={name}
      schema={schema}
      disabled={disabled}
      uiSchema={uiSchema}
      autofocus={autofocus}
      readonly={readonly}
      required={required}
      registry={registry}
      multiple={false}
      {...getWidgetErrorProps<T, S, F>(rawErrors)}
      hideError={hideError}
      {...getWidgetLabelProps<T, S, F>(presentation, title || parentTitle || schema.title || name, () => true)}
      presentation={presentation}
      errorSchema={errorSchema}
      placeholder={placeholder}
      onChange={onOptionChange}
      onBlur={handleWidgetBlur}
      onFocus={handleWidgetFocus}
      value={widgetValue}
      options={widgetOptions}
      htmlName={fieldPathToName(fieldPath, registry.globalFormOptions)}
    />
  );
}
