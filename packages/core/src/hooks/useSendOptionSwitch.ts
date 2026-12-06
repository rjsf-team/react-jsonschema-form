import { use, useCallback } from 'react';
import {
  ADDITIONAL_PROPERTY_FLAG,
  deepEquals,
  deepEqualsUndefinedAsMissing,
  getDiscriminatorFieldFromSchema,
  getRenderedOptionSchema,
  getSchemaType,
  isValidOption,
  getXxxOfKey,
  hasSchemaMarker,
  isConstant,
  isPlainObject,
  isWholeValueSelect,
  toConstant,
} from '@rjsf/utils';
import type { FieldPath, FormContextType, SchemaUtilsType, StrictRJSFSchema, UiSchema } from '@rjsf/utils';

import AdditionalEntryContext from '../components/fields/AdditionalEntryContext.ts';
import { declaresProperty, storedValue } from '../components/fields/fieldWidgetUtils.ts';
import type { OptionSwitchData } from '../components/fields/formDataForNewOption.ts';
import ShownOptionContext from '../components/fields/ShownOptionContext.ts';
import { holdsClear } from '../components/keepClears.ts';
import type { MoveOutcome } from '../components/keyMove.ts';
import { storedIndexAt, storedIndexesOf } from './useOptionSelection.ts';
import type { OptionSelectionState } from './useOptionSelection.ts';
import useSendMove from './useSendMove.ts';

/** The options of an `anyOf`/`oneOf` field a switch leaves and selects, each with the uiSchema its field renders with */
interface OptionSwitch<T, S extends StrictRJSFSchema, F extends FormContextType> {
  /** The option switched away from */
  oldOption: S | undefined;
  /** The option switched away from as `getRenderedOptionSchema()` renders it, when the field has already computed it */
  oldRenderedOption?: S;
  /** The option switched to */
  newOption: S | undefined;
  /** The uiSchema the field of the option switched away from rendered with */
  oldUiSchema: UiSchema<T, S, F> | undefined;
  /** The uiSchema the field of the option switched to renders with */
  newUiSchema: UiSchema<T, S, F> | undefined;
  /** The index of the option switched away from, among `options`, -1 where none was shown */
  oldIndex: number;
  /** The options the field renders, which `oldIndex` indexes, where it renders any */
  options?: readonly unknown[];
}

/** Whether the field of an option as it is rendered renders a field per item. A select over whole arrays renders one
 * control for the array, and an option holding options of its own renders its items under a nested
 * `MultiSchemaField`, which mounts their fields anew
 *
 * @param rendered - The option as `getRenderedOptionSchema()` renders it
 * @returns - True when the option's field renders a field per item
 */
function rendersItemFields<S extends StrictRJSFSchema>(rendered: S): boolean {
  return !isWholeValueSelect<S>(rendered) && getXxxOfKey<S>(rendered) === undefined;
}

/** The keywords that describe an array's items, `unevaluatedItems` describing those past a tuple that declares nothing
 * else for them */
const ITEMS_KEYWORDS = ['items', 'prefixItems', 'additionalItems', 'unevaluatedItems'] as const;

/** Whether the options of `schema` a switch leaves and selects render the items of an array alike, as
 * `MultiSchemaField` renders each option with what it inherits from `schema`. `uniqueItems` can turn enumerated items
 * into one multi-select, which renders no field per item, and the uiSchema picks the field each item renders with. The
 * uiSchemas are compared by identity, since `deepEquals()` reads any two fields named by `ui:field` as equal, so options
 * given uiSchemas of their own render their items alike only when they share one
 *
 * @param schema - The schema holding the options
 * @param optionSwitch - The options switched between, with their uiSchemas
 * @returns - True when both options render the same items
 */
function rendersItemsAlike<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schema: S,
  { oldOption, oldRenderedOption, newOption, oldUiSchema, newUiSchema }: OptionSwitch<T, S, F>,
): boolean {
  if (!oldOption || !newOption || oldUiSchema !== newUiSchema) {
    return false;
  }
  const oldRendered = oldRenderedOption ?? getRenderedOptionSchema<S>(schema, oldOption);
  const newRendered = getRenderedOptionSchema<S>(schema, newOption);
  return (
    rendersItemFields<S>(oldRendered) &&
    rendersItemFields<S>(newRendered) &&
    (oldRendered.items !== undefined || oldRendered.prefixItems !== undefined) &&
    ITEMS_KEYWORDS.every((keyword) => deepEquals(oldRendered[keyword], newRendered[keyword])) &&
    oldRendered.uniqueItems === newRendered.uniqueItems
  );
}

/** Whether the `type` a schema holding options declares beside them, if any, allows `null` */
function ownTypeAllowsNull<S extends StrictRJSFSchema>({ type, nullable }: S): boolean {
  return type === undefined || nullable === true || [type].flat().includes('null');
}

/** Returns what sends the change of a `oneOf`/`anyOf` field at `fieldPath` whose option is switched. The option's
 * fields are rendered anew under the new option's schema, so the form drops the fields' own errors under every key the
 * option that was left declared or the data held: a raise of a widget that is gone, or that another widget now renders
 * for, would stand with no field to clear it. The validator's errors go only under the keys the new option does not
 * declare, since those under a key it declares too may describe a constraint it shares. The keys of the properties
 * `schema` declares beside its options keep everything, since those fields stay as they are, and so do the indices of
 * an array the switch carries over at the same length to an option that renders its items as the option left did,
 * since the fields of the items it still holds stay as they are too. A change of length has `ArrayField` key every
 * item anew, which mounts each item's field afresh. The errors raised at the field's own path go too, whatever the
 * options declare. `send` is handed the value to send, the new option's data as the field's container stores it, see
 * `storedValue()`, which is the value the move is announced with. What it returns says what became of the change, see
 * `FormDataAccess.sendMove()`.
 *
 * The move carries the object the data held before the switch, see `OptionSwitchData`, with the option switched away
 * from. A form that takes the change as the switch puts each of its keys back as it was, and its sanitize judges them
 * against that option, with what the defaults hand the field, as it judges a field a conditional changes; anything
 * else, such as a field outside a `Form` or a parent field that sends other data, keeps the value sent.
 */
export default function useSendOptionSwitch(fieldPath: FieldPath) {
  const sendMove = useSendMove(fieldPath);
  const isEntryPath = use(AdditionalEntryContext) === fieldPath;
  // A custom field can hand on the options in another order, or copies of them, so the option switched away from is
  // named by its place among the ones `SchemaField` renders, which is the list the form reads the index in
  const shown = use(ShownOptionContext);
  const listed = shown?.fieldPath === fieldPath ? shown.options : undefined;
  return useCallback(
    <T, S extends StrictRJSFSchema, F extends FormContextType, V>(
      schema: S,
      optionSwitch: OptionSwitch<T, S, F>,
      formData: unknown,
      { formData: newFormData, held: heldBefore }: OptionSwitchData<V>,
      send: (value: V | undefined) => void,
    ) => {
      const { oldOption, newOption } = optionSwitch;
      const oldIndex = storedIndexAt(storedIndexesOf(listed, optionSwitch.options), optionSwitch.oldIndex);
      // The form can't judge keys against an option the schema doesn't list, so it puts none back for the switch from
      // one: the data the field sends is what the switch leaves, as everything else inside such an option is the field's
      const isOutside = listed !== undefined && oldIndex >= listed.length;
      const kept = schema.properties ?? {};
      // An item only keeps its errors while it still holds what it held: one an option's `default` replaced is another
      // value under the same index
      const items =
        Array.isArray(formData) &&
        Array.isArray(newFormData) &&
        formData.length === newFormData.length &&
        rendersItemsAlike(schema, optionSwitch)
          ? { before: formData as unknown[], after: newFormData as unknown[] }
          : undefined;
      const isKeptItem = (index: number) =>
        items !== undefined && deepEqualsUndefinedAsMissing(items.after[index], items.before[index]);
      const declaredByOld = oldOption?.properties ?? {};
      const declaredByNew = newOption?.properties ?? {};
      // `schema` arrives with the extra keys of its data stubbed among its `properties`, so a stub is kept only while it
      // stays the same extra key: one an option declares renders as that option's field, and one the switch deleted
      // renders no field to clear its errors
      const isKeptProperty = (key: string) =>
        declaresProperty<S>(kept, key) ||
        (Object.hasOwn(kept, key) &&
          !Object.hasOwn(declaredByOld, key) &&
          !Object.hasOwn(declaredByNew, key) &&
          isPlainObject(newFormData) &&
          Object.hasOwn(newFormData, key));
      const isKept = (key: string) => isKeptProperty(key) || (/^\d+$/.test(key) && isKeptItem(Number(key)));
      const held = typeof formData === 'object' && formData !== null ? Object.keys(formData) : [];
      const gone = new Set([...Object.keys(declaredByOld), ...held].filter((key) => !isKept(key)));
      const isEntry = isEntryPath || hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG);
      // A `null` option holds `null`, the one value it takes, wherever its field is: holding nothing would fail a
      // `required` naming the field, and the `''` of a cleared entry would reload as another option. A declared field
      // whose own `type` leaves `null` out is the exception, since no value fits its `null` option: it holds nothing, so
      // an optional one can still be submitted
      const isNullOption =
        newOption !== undefined &&
        (getSchemaType<S>(newOption) === 'null' || (isConstant<S>(newOption) && toConstant<S>(newOption) === null));
      const holdsNull = isEntry || ownTypeAllowsNull(schema);
      // `formDataForNewOption()` gives `null` or `undefined` for a `null` option depending on how it is written
      const value =
        isNullOption && (newFormData === undefined || newFormData === null)
          ? storedValue(holdsNull ? (null as V) : undefined, fieldPath, isEntry)
          : storedValue(newFormData, fieldPath, isEntry);
      // The switch clears the discriminator where the option switched to writes no value for it, see
      // `formDataForNewOption()`, and the form keeps that clear rather than fill a `default` naming another option
      const discriminator = getDiscriminatorFieldFromSchema<S>(schema);
      const clearedKeys = discriminator !== undefined && holdsClear(value, discriminator) ? [discriminator] : undefined;
      return sendMove(
        {
          value,
          newKeyOf: (key) => (gone.has(key) && !Object.hasOwn(declaredByNew, key) ? undefined : key),
          newOwnKeyOf: (key) => (gone.has(key) ? undefined : key),
          clearedKeys,
          dropsOwnErrors: true,
          ...(oldIndex >= 0 && { switchedFrom: { index: oldIndex, held: isOutside ? undefined : heldBefore } }),
        },
        () => send(value),
      );
    },
    [sendMove, fieldPath, isEntryPath, listed],
  );
}

/** Records the option a switch from the option at `from` to the one at `to` leaves selected, once the form has answered
 * it with `outcome`. A switch the form refused changed nothing, so the option shown before is shown again, even where
 * the data fits the one picked. One the form took holds for what it stored, which the form records as it takes it, and
 * one no form answered for `sent`, what was sent. One `transformChange` rewrote holds while the data the form kept
 * still fits `newOption`, so data several options fit keeps the explicit choice, and is otherwise matched again
 */
export function selectSwitchedOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  selectOption: OptionSelectionState['selectOption'],
  schemaUtils: SchemaUtilsType<T, S, F>,
  { from, to, newOption }: { from: number; to: number; newOption: S | undefined },
  formData: unknown,
  sent: unknown,
  outcome: MoveOutcome | undefined,
) {
  const rootSchema = schemaUtils.getRootSchema();
  if (outcome === undefined) {
    selectOption(to, [sent]);
  } else if (outcome.kind === 'refused') {
    selectOption(from, [formData]);
  } else if (
    outcome.kind === 'rewritten' &&
    !deepEquals(outcome.kept, outcome.edited) &&
    !(newOption !== undefined && isValidOption<S, F>(schemaUtils.getValidator(), newOption, outcome.kept, rootSchema))
  ) {
    selectOption(to, []);
  }
}
