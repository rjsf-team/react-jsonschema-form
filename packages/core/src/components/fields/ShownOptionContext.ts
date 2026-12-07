'use client';

import { createContext, use, useMemo } from 'react';
import type { FieldPath } from '@rjsf/utils';

/** The option a custom field shows, at the index the selection is stored under, and the stored indexes of the options
 * it offers, see `storedIndexesOf()`
 */
export interface ShownBelow {
  at: number;
  offers: readonly number[] | undefined;
}

/** The `anyOf`/`oneOf` options `SchemaField` renders for the field at `fieldPath`, and the one it shows, see
 * `useOptionSelection()`
 */
export interface ShownOption {
  fieldPath: FieldPath;
  /** The options, each retrieved for the field's data */
  options: readonly unknown[];
  /** The `uiSchema` of the `SchemaField` rendering them, of which a `ui:field` beside them may hand on only part */
  uiSchema: object;
  /** The key the selection is stored under */
  list: string | undefined;
  selectedOption: number;
  selectOption: (index: number) => void;
  /** Has the option a custom field at the path shows read where `SchemaField` records the option shown before an edit,
   * see `useShownOption()`
   */
  reportShown?: (read: () => ShownBelow) => () => void;
}

/** Set by every `SchemaField` around its field component and its option field, undefined where it renders no options.
 * A field reads the option from here rather than working it out again, which would repeat every rule by which
 * `SchemaField` decides whether the options render, the `uiSchema`'s included
 */
const ShownOptionContext = createContext<ShownOption | undefined>(undefined);

/** The option `SchemaField` shows beside the field at `fieldPath`, with its index among the options, undefined where
 * it shows none. A field rendered below a component that is not `SchemaField` finds the option of a field at another
 * path, so the path is checked
 */
export function useShownOptionBeside(fieldPath: FieldPath): { option: unknown; index: number } | undefined {
  const shown = use(ShownOptionContext);
  const index = shown?.fieldPath === fieldPath ? shown.selectedOption : -1;
  const option = index >= 0 ? shown?.options[index] : undefined;
  return useMemo(() => (option === undefined ? undefined : { option, index }), [option, index]);
}

export default ShownOptionContext;
