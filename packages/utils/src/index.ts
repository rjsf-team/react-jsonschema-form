import acceptAttribute from './acceptAttribute.ts';
import { getAdditionalPropertySchema, getMatchingPatternProperties } from './additionalPropertiesUtils.ts';
import AdditionalPropertyKeySelect from './AdditionalPropertyKeySelect.tsx';
import type { AdditionalPropertyKeySelectProps } from './AdditionalPropertyKeySelect.tsx';
import allowAdditionalItems from './allowAdditionalItems.ts';
import allowsNoValueUntyped from './allowsNoValueUntyped.ts';
import applyValidatorErrorTitles from './applyValidatorErrorTitles.ts';
import type { ValidatorErrorTitleSource } from './applyValidatorErrorTitles.ts';
import asNumber from './asNumber.ts';
import callerInputProps from './callerInputProps.ts';
import callWithDeferredThrow from './callWithDeferredThrow.ts';
import constIsDataReference from './constIsDataReference.ts';
import createErrorHandler from './createErrorHandler.ts';
import createFieldTitleLookup from './createFieldTitleLookup.ts';
import createRootSchemaGuard from './createRootSchemaGuard.ts';
import createSchemaUtils from './createSchemaUtils.ts';
import dateElementLabel, { dateElementAriaLabel } from './dateElementLabel.ts';
import deepEquals, { deepEqualsUndefinedAsMissing } from './deepEquals.ts';
import describeUnresolvedComponent from './describeUnresolvedComponent.ts';
import englishStringTranslator from './englishStringTranslator.ts';
import enumOptionsAutofocusIndex from './enumOptionsAutofocusIndex.ts';
import enumOptionsDeselectValue from './enumOptionsDeselectValue.ts';
import enumOptionsDomValues from './enumOptionsDomValues.ts';
import enumOptionSelectedValue from './enumOptionSelectedValue.ts';
import enumOptionsIndexForValue from './enumOptionsIndexForValue.ts';
import enumOptionsIsDisabled from './enumOptionsIsDisabled.ts';
import enumOptionsIsSelected from './enumOptionsIsSelected.ts';
import enumOptionsSelectValue from './enumOptionsSelectValue.ts';
import enumOptionsValueForIndex from './enumOptionsValueForIndex.ts';
import enumOptionValueDecoder from './enumOptionValueDecoder.ts';
import enumOptionValueLabel from './enumOptionValueLabel.ts';
import ErrorSchemaBuilder from './ErrorSchemaBuilder.ts';
import errorSchemaChild from './errorSchemaChild.ts';
import {
  ROOT_FIELD_PATH,
  fieldPathEndsWithIndex,
  fieldPathFromList,
  fieldPathToId,
  fieldPathToList,
  fieldPathToName,
  idSegment,
  toFieldPath,
} from './fieldPath.ts';
import fieldShowsOwnErrors from './fieldShowsOwnErrors.ts';
import flattenGroupedOptions from './flattenGroupedOptions.ts';
import getAdditionalKeyAttributes from './getAdditionalKeyAttributes.ts';
import getArrayDescription from './getArrayDescription.ts';
import getBaseInputProps from './getBaseInputProps.ts';
import getChangedFields from './getChangedFields.ts';
import getCheckboxRequired from './getCheckboxRequired.ts';
import getConditionBranches from './getConditionBranches.ts';
import getContainerAttributes from './getContainerAttributes.ts';
import getControlAttributes from './getControlAttributes.ts';
import getControlDescribedBy from './getControlDescribedBy.ts';
import getControlFallbackName from './getControlFallbackName.ts';
import type { DateElementFormat, DateElementProp } from './getDateElementProps.ts';
import getDateTimeLocalValue from './getDateTimeLocalValue.ts';
import type { DateTimeLocalValueResult } from './getDateTimeLocalValue.ts';
import getDecimalSeparator from './getDecimalSeparator.ts';
import getDeprecatedHandling from './getDeprecatedHandling.ts';
import getDescribedControlAttributes from './getDescribedControlAttributes.ts';
import getDiscriminatorFieldFromSchema from './getDiscriminatorFieldFromSchema.ts';
import getErrorsToDraw from './getErrorsToDraw.ts';
import getExampleSuggestions from './getExampleSuggestions.ts';
import getFieldClassNames from './getFieldClassNames.ts';
import getFieldLabel from './getFieldLabel.ts';
import type { FieldLabelSources } from './getFieldLabel.ts';
import getFieldTitle from './getFieldTitle.ts';
import getFreePropertyNames from './getFreePropertyNames.ts';
import getGroupAttributes from './getGroupAttributes.ts';
import type { GroupRole } from './getGroupAttributes.ts';
import getGroupLabelling from './getGroupLabelling.ts';
import getInheritedOptionUiSchema from './getInheritedOptionUiSchema.ts';
import getItemUiSchemaForItem from './getItemUiSchemaForItem.ts';
import getLabelId from './getLabelId.ts';
import getListedOptions from './getListedOptions.ts';
import getOptionSelectorSchema from './getOptionSelectorSchema.ts';
import getOptionSelectorValue from './getOptionSelectorValue.ts';
import getOptionUiSchema, { selectOptionUiSchema, withoutFieldOptions } from './getOptionUiSchema.ts';
import getOptionValueFormat from './getOptionValueFormat.ts';
import getPresentationDeclaration, { WIDGET_FIELD_PRESENTATION } from './getPresentationDeclaration.ts';
import type { PresentationSource, PresentationSubject } from './getPresentationDeclaration.ts';
import getPropertySchema from './getPropertySchema.ts';
import getRenderedOptionSchema from './getRenderedOptionSchema.ts';
import getRenderedOptionUiSchema from './getRenderedOptionUiSchema.ts';
import getSchemaOwnTypes from './getSchemaOwnTypes.ts';
import getSchemaType from './getSchemaType.ts';
import getSelectFieldType from './getSelectFieldType.ts';
import getSelectorPresentation from './getSelectorPresentation.ts';
import getSharedOptionProperties from './getSharedOptionProperties.ts';
import type { SharedOptionPropertiesRegistry, SharedOptionProperty } from './getSharedOptionProperties.ts';
import getStaticItemsUiSchema, { getItemsUiSchemaKey } from './getStaticItemsUiSchema.ts';
import getSubmitButtonOptions from './getSubmitButtonOptions.ts';
import getTemplates from './getTemplates.ts';
import getTestIds from './getTestIds.ts';
import getUiOptions from './getUiOptions.ts';
import getUnionTypes from './getUnionTypes.ts';
import {
  DEFAULT_BOOLEAN_WIDGET,
  getFieldTypeForUiSchema,
  getFieldTypeForWidget,
  getWidgetType,
  resolveWidget,
} from './getWidget.tsx';
import type { WidgetAliasFor } from './getWidget.tsx';
import getWidgetDescription from './getWidgetDescription.ts';
import getXxxOfKey from './getXxxOfKey.ts';
import getXxxOfOptions from './getXxxOfOptions.ts';
import groupEnumOptions from './groupEnumOptions.ts';
import guessType from './guessType.ts';
import hasAdditionalKeyLabel from './hasAdditionalKeyLabel.ts';
import { hashObject, schemaKey } from './hashObject.ts';
import hasSchemaMarker from './hasSchemaMarker.ts';
import type { SchemaFlagMarker } from './hasSchemaMarker.ts';
import hasVisibleErrors from './hasVisibleErrors.ts';
import type { VisibleErrorsProps } from './hasVisibleErrors.ts';
import hasWidget from './hasWidget.ts';
import hasWidgetErrors from './hasWidgetErrors.ts';
import {
  additionalKeyId,
  besideOptionsId,
  buttonId,
  descriptionId,
  errorId,
  examplesId,
  expandButtonId,
  fallbackTypeSelectorId,
  fieldLabelId,
  helpId,
  optionalControlsId,
  optionId,
  optionSelectorId,
  partId,
  titleId,
} from './idGenerators.ts';
import isAdditionalKeyDisabled from './isAdditionalKeyDisabled.ts';
import isAdditionalRemoveDisabled from './isAdditionalRemoveDisabled.ts';
import isComponentType from './isComponentType.ts';
import isConstant from './isConstant.ts';
import isConstantOptionList from './isConstantOptionList.ts';
import isConstantSelect from './isConstantSelect.ts';
import isCustomWidget from './isCustomWidget.ts';
import isDecidedByData from './isDecidedByData.ts';
import isEnumOptionsGroup from './isEnumOptionsGroup.ts';
import isFixedItems from './isFixedItems.ts';
import isFormDataAvailable from './isFormDataAvailable.ts';
import isLabelledByTemplate from './isLabelledByTemplate.ts';
import isNamedByTemplateLabel from './isNamedByTemplateLabel.ts';
import isObject, { isSchemaObject } from './isObject.ts';
import isPlainObject from './isPlainObject.ts';
import isWholeValueSelect from './isWholeValueSelect.ts';
import joinClassNames from './joinClassNames.ts';
import keepsOwnFields from './keepsOwnFields.ts';
import labelValue from './labelValue.ts';
import listboxAriaProps from './listboxAriaProps.ts';
import localToUTC from './localToUTC.ts';
import logGridSpanWarning from './logGridSpanWarning.ts';
import logOnce, { resetLogOnce } from './logOnce.ts';
import type { LogOnceLevel, LogOnceOptions, WarningCategory, WarningId, WarningOptions } from './logOnce.ts';
import logUnsupportedDefaultForEnum from './logUnsupportedDefaultForEnum.ts';
import lookupFromFormContext from './lookupFromFormContext.ts';
import mergeClassMaps from './mergeClassMaps.ts';
import mergeObjects from './mergeObjects.ts';
import mergeSchemas from './mergeSchemas.ts';
import mergeThemePresentation from './mergeThemePresentation.ts';
import { bracketNameGenerator, dotNotationNameGenerator } from './nameGenerators.ts';
import nonEmptyErrorMessages from './nonEmptyErrorMessages.ts';
import noop from './noop.ts';
import numericWidgetStoresString from './numericWidgetStoresString.ts';
import offersClearButton from './offersClearButton.ts';
import offsetTimeToLocalTime from './offsetTimeToLocalTime.ts';
import omitConsumedStyling from './omitConsumedStyling.ts';
import optionsList from './optionsList.ts';
import orderProperties from './orderProperties.ts';
import padTimeSeconds from './padTimeSeconds.ts';
import { getByPath, hasByPath, pathToProperty, propertyToPath, setByPath, toPath, unsetByPath } from './pathUtils.ts';
import type { ObjectPath } from './pathUtils.ts';
import pickGlobalUiOptions from './pickGlobalUiOptions.ts';
import rangeSpec from './rangeSpec.ts';
import ratingStarValues from './ratingStarValues.ts';
import rendersOwnFieldBesideOption, { hasOwnContentBesideOptions } from './rendersOwnFieldBesideOption.ts';
import replaceEqualDeep from './replaceEqualDeep.ts';
import resolveDefaultWidget from './resolveDefaultWidget.ts';
import resolveFieldPresentation from './resolveFieldPresentation.ts';
import type { FieldPresentationInputs } from './resolveFieldPresentation.ts';
import resolveUiSchema, { definitionRefs, mergeOptionDefinitions } from './resolveUiSchema.ts';
import {
  findFieldInSchema as findFieldInSchemaApi,
  findSelectedOptionInXxxOf as findSelectedOptionInXxxOfApi,
  getClosestMatchingOption as getClosestMatchingOptionApi,
  getDefaultFormState as getDefaultFormStateApi,
  getFirstMatchingOption as getFirstMatchingOptionApi,
  getFromSchema as getFromSchemaApi,
  isFilesArray as isFilesArrayApi,
  isMultiSelect as isMultiSelectApi,
  isSelect as isSelectApi,
  omitExtraData as omitExtraDataApi,
  retrieveSchema as retrieveSchemaApi,
  sanitizeDataForNewSchema as sanitizeDataForNewSchemaApi,
} from './schema/index.ts';
import { getScoringTarget, getValidationTarget } from './schema/retrieveSchema.ts';
import schemaRequiresTrueValue from './schemaRequiresTrueValue.ts';
import { keywordShape, normalizeUri, resolveUri } from './schemaUri.ts';
import SelectedOptionDescription from './SelectedOptionDescription.tsx';
import type { SelectedOptionDescriptionProps } from './SelectedOptionDescription.tsx';
import setOwn from './setOwn.ts';
import sharedCopyParts from './sharedCopyParts.ts';
import type { SharedCopyPart } from './sharedCopyParts.ts';
import shouldRenderOptionalField, { getOptionalDataControlsType } from './shouldRenderOptionalField.ts';
import templateDrawsDescription from './templateDrawsDescription.ts';
import templateDrawsLabel from './templateDrawsLabel.ts';
import templateDrawsPlannedLabel from './templateDrawsPlannedLabel.ts';
import templateLabelFor from './templateLabelFor.ts';
import templateMarksRequired from './templateMarksRequired.ts';
import titleDrawsOptionalDataControl from './titleDrawsOptionalDataControl.ts';
import toConstant from './toConstant.ts';
import toErrorList from './toErrorList.ts';
import toErrorSchema from './toErrorSchema.ts';
import toInputValue from './toInputValue.ts';
import toNumericValue from './toNumericValue.ts';
import uiBooleanOption from './uiBooleanOption.ts';
import unwrapErrorHandler from './unwrapErrorHandler.ts';
import useAltDateWidgetProps, { DateElement } from './useAltDateWidgetProps.tsx';
import type { DateElementProps, UseAltDateWidgetResult } from './useAltDateWidgetProps.tsx';
import useFileWidgetProps from './useFileWidgetProps.ts';
import type { FileInfoType, UseFileWidgetPropsResult } from './useFileWidgetProps.ts';
import useOptionFocusHandlers from './useOptionFocusHandlers.ts';
import type { UseOptionFocusHandlersResult } from './useOptionFocusHandlers.ts';
import useSelectFocusHandlers from './useSelectFocusHandlers.ts';
import type { UseSelectFocusHandlersResult } from './useSelectFocusHandlers.ts';
import useTimeWidgetProps from './useTimeWidgetProps.ts';
import type { UseTimeWidgetPropsResult } from './useTimeWidgetProps.ts';
import utcToLocal from './utcToLocal.ts';
import validationDataMerge from './validationDataMerge.ts';
import widgetAriaProps from './widgetAriaProps.ts';
import type { WidgetAriaPropsInput } from './widgetAriaProps.ts';
import widgetDrawsLabel from './widgetDrawsLabel.ts';
import widgetDrawsLabelText from './widgetDrawsLabelText.ts';
import { rootSchemaIdOf, withRootIdRefPrefix } from './withIdRefPrefix.ts';
import withOptionSelectorSchema from './withOptionSelectorSchema.ts';

export type * from './types.ts';
export { TranslatableString } from './enums.ts';

export {
  ADDITIONAL_PROPERTY_FLAG,
  ADDITIONAL_PROPERTIES_KEY,
  ALL_OF_KEY,
  ANY_OF_KEY,
  CONST_KEY,
  DEFAULT_KEY,
  ELSE_KEY,
  ERRORS_KEY,
  GUESSED_TYPE_FLAG,
  ID_KEY,
  ITEMS_KEY,
  ONE_OF_KEY,
  PATTERN_PROPERTIES_KEY,
  PINNED_TYPE_FLAG,
  PROPERTIES_KEY,
  REUSES_DEFAULTS_FLAG,
  READONLY_KEY,
  REQUIRED_KEY,
  SUBMIT_BTN_OPTIONS_KEY,
  REF_KEY,
  THEN_KEY,
  UNEVALUATED_PROPERTIES_KEY,
  RJSF_REF_KEY,
  RJSF_REF_CYCLE_KEY,
  EXTRA_KEY_OPTION_KEY,
  UI_DEFINITION_ORIGIN_KEY,
  SCHEMA_KEY,
  DEFAULT_ID_PREFIX,
  DEFAULT_ID_SEPARATOR,
  LOOKUP_MAP_NAME,
  RJSF_ADDITIONAL_PROPERTIES_FLAG,
  ROOT_SCHEMA_PREFIX,
  UI_FIELD_KEY,
  UI_WIDGET_KEY,
  UI_OPTIONS_KEY,
  UI_GLOBAL_OPTIONS_KEY,
  UI_DEFINITIONS_KEY,
  JSON_SCHEMA_DRAFT_2019_09,
  JSON_SCHEMA_DRAFT_2020_12,
  JSON_SCHEMA_TYPES,
} from './constants.ts';
export { RESERVED_UI_OPTION_NAMES } from './globalUiOptionsKeys.ts';
export type { SchemaMap } from './parser/schemaParser.ts';
export { getValidationSchemas } from './parser/schemaParser.ts';
export {
  constrainsAlikeAsideDefault,
  constrainsValue,
  expandRefCycle,
  getAdditionalPropertyType,
  getItemSchema,
  getOpenPrefixLength,
  getPrefixLength,
  isTupleSchema,
  isValidOption,
  optionPlace,
  renderedOptionTitles,
  renderedOptionsUiSchema,
  formatChangeClears,
  typeChangeClears,
} from './schema/index.ts';
/** @public The schemas the form validates and scores an `anyOf`/`oneOf` option with, which a custom validator or field
 * checking an option as the form does reads, as `isValidOption()` does
 */
export { getScoringTarget, getValidationTarget };
/** @public */
export {
  // oxlint-disable-next-line typescript/no-deprecated -- deprecated, and kept exported through v7
  getDisplayLabel,
} from './schema/index.ts';
// The validator-based API that `createSchemaUtils()` binds. Each is deprecated here, on the name consumers import,
// rather than on its implementation, which the methods and one another keep calling. `getDisplayLabel()` above is
// deprecated on its implementation instead, since its method is deprecated with it
/** @public
 * @deprecated Kept through v7: call `findFieldInSchema()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const findFieldInSchema = findFieldInSchemaApi;
/** @public
 * @deprecated Kept through v7: call `findSelectedOptionInXxxOf()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const findSelectedOptionInXxxOf = findSelectedOptionInXxxOfApi;
/** @public
 * @deprecated Kept through v7: call `getClosestMatchingOption()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const getClosestMatchingOption = getClosestMatchingOptionApi;
/** @public
 * @deprecated Kept through v7: call `getDefaultFormState()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const getDefaultFormState = getDefaultFormStateApi;
/** @public
 * @deprecated Kept through v7: call `getFirstMatchingOption()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const getFirstMatchingOption = getFirstMatchingOptionApi;
/** @public
 * @deprecated Kept through v7: call `getFromSchema()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const getFromSchema = getFromSchemaApi;
/** @public
 * @deprecated Kept through v7: call `isFilesArray()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const isFilesArray = isFilesArrayApi;
/** @public
 * @deprecated Kept through v7: call `isMultiSelect()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const isMultiSelect = isMultiSelectApi;
/** @public
 * @deprecated Kept through v7: call `isSelect()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const isSelect = isSelectApi;
/** @public
 * @deprecated Kept through v7: call `omitExtraData()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const omitExtraData = omitExtraDataApi;
/** @public
 * @deprecated Kept through v7: call `retrieveSchema()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const retrieveSchema = retrieveSchemaApi;
/** @public
 * @deprecated Kept through v7: call `sanitizeDataForNewSchema()` on the `SchemaUtilsType` that `createSchemaUtils()` returns
 */
export const sanitizeDataForNewSchema = sanitizeDataForNewSchemaApi;

export type {
  AdditionalPropertyKeySelectProps,
  SharedOptionPropertiesRegistry,
  SharedOptionProperty,
  DateElementFormat,
  DateElementProp,
  DateElementProps,
  DateTimeLocalValueResult,
  FieldLabelSources,
  FieldPresentationInputs,
  FileInfoType,
  GroupRole,
  LogOnceLevel,
  LogOnceOptions,
  ObjectPath,
  PresentationSource,
  PresentationSubject,
  SchemaFlagMarker,
  SelectedOptionDescriptionProps,
  SharedCopyPart,
  UseAltDateWidgetResult,
  UseFileWidgetPropsResult,
  UseOptionFocusHandlersResult,
  UseSelectFocusHandlersResult,
  UseTimeWidgetPropsResult,
  ValidatorErrorTitleSource,
  // oxlint-disable-next-line typescript/no-deprecated -- deprecated, and kept exported through v7
  VisibleErrorsProps,
  WarningCategory,
  WarningId,
  WarningOptions,
  WidgetAliasFor,
  WidgetAriaPropsInput,
};

export {
  additionalKeyId,
  AdditionalPropertyKeySelect,
  acceptAttribute,
  allowsNoValueUntyped,
  applyValidatorErrorTitles,
  asNumber,
  besideOptionsId,
  buttonId,
  callerInputProps,
  callWithDeferredThrow,
  constIsDataReference,
  createErrorHandler,
  createFieldTitleLookup,
  createRootSchemaGuard,
  createSchemaUtils,
  DateElement,
  dateElementAriaLabel,
  dateElementLabel,
  deepEquals,
  deepEqualsUndefinedAsMissing,
  DEFAULT_BOOLEAN_WIDGET,
  definitionRefs,
  describeUnresolvedComponent,
  descriptionId,
  englishStringTranslator,
  enumOptionSelectedValue,
  enumOptionValueDecoder,
  enumOptionValueLabel,
  enumOptionsAutofocusIndex,
  enumOptionsDeselectValue,
  enumOptionsDomValues,
  enumOptionsIndexForValue,
  enumOptionsIsDisabled,
  enumOptionsIsSelected,
  enumOptionsSelectValue,
  enumOptionsValueForIndex,
  errorId,
  errorSchemaChild,
  examplesId,
  expandButtonId,
  ErrorSchemaBuilder,
  fallbackTypeSelectorId,
  fieldLabelId,
  fieldShowsOwnErrors,
  flattenGroupedOptions,
  getAdditionalKeyAttributes,
  getAdditionalPropertySchema,
  getArrayDescription,
  getBaseInputProps,
  getChangedFields,
  getCheckboxRequired,
  getContainerAttributes,
  getControlAttributes,
  getControlDescribedBy,
  getControlFallbackName,
  getDateTimeLocalValue,
  getDecimalSeparator,
  getDeprecatedHandling,
  getDescribedControlAttributes,
  getDiscriminatorFieldFromSchema,
  getErrorsToDraw,
  getExampleSuggestions,
  getFieldClassNames,
  getFieldLabel,
  getFieldTypeForUiSchema,
  getFieldTypeForWidget,
  getFreePropertyNames,
  getGroupAttributes,
  getGroupLabelling,
  getInheritedOptionUiSchema,
  getItemUiSchemaForItem,
  getItemsUiSchemaKey,
  getLabelId,
  getConditionBranches,
  getListedOptions,
  getMatchingPatternProperties,
  getOptionalDataControlsType,
  getOptionSelectorSchema,
  getOptionSelectorValue,
  getPresentationDeclaration,
  getPropertySchema,
  getOptionValueFormat,
  getRenderedOptionSchema,
  getRenderedOptionUiSchema,
  getSharedOptionProperties,
  getSchemaOwnTypes,
  getSchemaType,
  getSelectFieldType,
  getSelectorPresentation,
  getByPath,
  getStaticItemsUiSchema,
  getSubmitButtonOptions,
  getTemplates,
  getTestIds,
  getUiOptions,
  getUnionTypes,
  getWidgetDescription,
  getWidgetType,
  getXxxOfKey,
  getXxxOfOptions,
  groupEnumOptions,
  guessType,
  hasAdditionalKeyLabel,
  hasByPath,
  hasOwnContentBesideOptions,
  hasSchemaMarker,
  // oxlint-disable-next-line typescript/no-deprecated -- deprecated, and kept exported through v7
  hasVisibleErrors,
  hasWidget,
  hasWidgetErrors,
  hashObject,
  helpId,
  isAdditionalKeyDisabled,
  isAdditionalRemoveDisabled,
  isComponentType,
  isConstant,
  isConstantOptionList,
  isConstantSelect,
  isCustomWidget,
  isDecidedByData,
  isEnumOptionsGroup,
  isFormDataAvailable,
  isLabelledByTemplate,
  isNamedByTemplateLabel,
  isObject,
  isPlainObject,
  isSchemaObject,
  isWholeValueSelect,
  joinClassNames,
  keepsOwnFields,
  labelValue,
  listboxAriaProps,
  localToUTC,
  logGridSpanWarning,
  logOnce,
  logUnsupportedDefaultForEnum,
  lookupFromFormContext,
  mergeClassMaps,
  mergeObjects,
  mergeOptionDefinitions,
  mergeSchemas,
  mergeThemePresentation,
  nonEmptyErrorMessages,
  noop,
  offsetTimeToLocalTime,
  omitConsumedStyling,
  optionalControlsId,
  optionId,
  optionSelectorId,
  optionsList,
  orderProperties,
  padTimeSeconds,
  partId,
  pickGlobalUiOptions,
  rangeSpec,
  rendersOwnFieldBesideOption,
  replaceEqualDeep,
  resetLogOnce,
  resolveDefaultWidget,
  resolveFieldPresentation,
  resolveUiSchema,
  resolveWidget,
  schemaKey,
  schemaRequiresTrueValue,
  setByPath,
  setOwn,
  SelectedOptionDescription,
  selectOptionUiSchema,
  sharedCopyParts,
  shouldRenderOptionalField,
  templateDrawsDescription,
  templateDrawsLabel,
  templateDrawsPlannedLabel,
  templateLabelFor,
  templateMarksRequired,
  titleDrawsOptionalDataControl,
  titleId,
  toConstant,
  toErrorList,
  toErrorSchema,
  numericWidgetStoresString,
  ratingStarValues,
  toInputValue,
  offersClearButton,
  toNumericValue,
  ROOT_FIELD_PATH,
  toFieldPath,
  fieldPathFromList,
  fieldPathToId,
  idSegment,
  fieldPathEndsWithIndex,
  fieldPathToList,
  fieldPathToName,
  toPath,
  propertyToPath,
  pathToProperty,
  uiBooleanOption,
  unsetByPath,
  unwrapErrorHandler,
  useAltDateWidgetProps,
  useFileWidgetProps,
  useOptionFocusHandlers,
  useSelectFocusHandlers,
  useTimeWidgetProps,
  utcToLocal,
  validationDataMerge,
  WIDGET_FIELD_PRESENTATION,
  widgetAriaProps,
  widgetDrawsLabel,
  widgetDrawsLabelText,
  withOptionSelectorSchema,
  withoutFieldOptions,
  withRootIdRefPrefix,
  rootSchemaIdOf,
  keywordShape,
  normalizeUri,
  resolveUri,
  bracketNameGenerator,
  dotNotationNameGenerator,
};

/** @public Checks of a tuple `items` and its `additionalItems`, which `isTupleSchema()` and `getItemSchema()` make for RJSF's
 * own packages, `prefixItems` included
 */
export { allowAdditionalItems, isFixedItems };
/** @public The title the form labels one field with, which the validator packages read for many fields at once through
 * `createFieldTitleLookup()`
 */
export { getFieldTitle };
/** @public Set from an app's development entry point or a test setup to make chosen warnings throw, which no other RJSF
 * package's source does
 */
export { RJSFWarningError, setWarningOptions } from './logOnce.ts';
/** @public The stamp `retrieveSchema()` leaves on each subschema, which consumers' tests strip to compare one with a
 * schema written by hand
 */
export { RJSF_PROVENANCE_KEY } from './constants.ts';
/** @public The record `retrieveSchema()` leaves on a subschema it merged an `anyOf`/`oneOf` option into, one offered
 * beside draft-07 `dependencies`, with or without data, or by a `dependencies` or `dependentSchemas` entry, which
 * consumers' tests strip as they strip `RJSF_PROVENANCE_KEY`
 */
export { RJSF_PLAN_KEY } from './constants.ts';
/** @public The start of the `$id` an option's scoring copy gives a part it holds once, by which a custom validator
 * recognises such a part, as `sharedCopyParts()` does
 */
export { SHARED_COPY_ID } from './constants.ts';
/** @public The mark `retrieveSchema()` leaves on the list of every option's values it offers a property an object and its
 * options declare, which a custom field labelling those values by the shown option's entry reads
 */
export { OPTION_VALUES_FLAG } from './constants.ts';
/** @public The entries of a list an option pairs with the object's, which a custom field rendering a shared property
 * from its own uiSchema rather than through `getSharedOptionProperties()` records with it
 */
export { withOptionListEntries } from './schema/fieldShownOption.ts';
/** @public Ids RJSF renders that no other RJSF package's source needs, by which consumers' code and tests find those
 * parts
 */
export { optionDescriptionId, optionHelpId, selectedOptionDescriptionId } from './idGenerators.ts';
/** @public The uiSchema of the `anyOf`/`oneOf` option at an index, as `AnyOfField` resolves it, which a custom field
 * rendering an option reads
 */
export { getOptionUiSchema };
