'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { usePickerAdapter, usePickerContext } from '@mui/x-date-pickers/hooks';
import type { FieldRef, PickerChangeHandlerContext, PickerValidDate } from '@mui/x-date-pickers/models';
import { PickersActionBar } from '@mui/x-date-pickers/PickersActionBar';
import type { PickersActionBarProps } from '@mui/x-date-pickers/PickersActionBar';

export const SavedPickerValueContext = createContext<{ value: PickerValidDate | null } | null>(null);

/**
 * MUI X 9 keeps Cancel's accepted value apart from the controlled `value`.
 * Accepting an equal value through the public context lets a later Cancel start from the Form's value
 * without publishing a change
 */
export function SavedValueActionBar(props: PickersActionBarProps) {
  const savedValue = useContext(SavedPickerValueContext);
  const { value, setValue } = usePickerContext();
  const adapter = usePickerAdapter();

  useEffect(() => {
    if (savedValue && adapter.isEqual(savedValue.value, value)) {
      setValue(value, { changeImportance: 'accept', shouldClose: false });
    }
  }, [adapter, savedValue, setValue, value]);

  return <PickersActionBar {...props} />;
}

interface PickerEditingProps {
  value: unknown;
  savedPickerValue: PickerValidDate | null;
  emptyValue: unknown;
  onChange: (value: unknown) => void;
}

interface PickerEditing {
  fieldRef: RefObject<FieldRef<PickerValidDate | null> | null>;
  pickerValue: PickerValidDate | null;
  acceptedValue: { value: PickerValidDate | null };
  updateEdit: (
    newValue: PickerValidDate | null,
    context: PickerChangeHandlerContext<string | null>,
  ) => newValue is PickerValidDate;
  handleFieldEdit: (checkClear: boolean, requireVisibleSections?: boolean) => void;
  handleOpen: () => void;
  handleCancel: () => void;
}

function isEmptyValue(value: unknown) {
  return value == null || value === '';
}

/**
 * Coordinates the picker draft, the Form value, and MUI's Cancel baseline: drafts stay local,
 * valid edits go to the Form, and independent Form updates become Cancel's baseline
 */
export default function usePickerEditing({
  value,
  savedPickerValue,
  emptyValue,
  onChange,
}: PickerEditingProps): PickerEditing {
  const adapter = usePickerAdapter();
  const fieldRef = useRef<FieldRef<PickerValidDate | null>>(null);
  const [editing, setEditing] = useState(() => ({
    sourceValue: value,
    savedPickerValue,
    adapter,
    pickerValue: savedPickerValue,
    checkClear: false,
  }));
  const checkedEdit = useRef(editing);
  const cancelFallback = useRef({ savedValue: value, pickerValue: savedPickerValue });
  const lastPickerValue = useRef(editing.pickerValue);
  const lastPickerError = useRef<string | null>(null);
  const [proposal, setProposal] = useState<{ source: 'field' | 'view' | 'unknown' } | null>(null);
  const previousValue = useRef({ value, adapter, proposal, savedPickerValue });
  const [acceptedValue, setAcceptedValue] = useState({ value: savedPickerValue });

  // Resync actual external changes, not the old value awaiting a parent echo.
  // A changed format can reinterpret the same saved value; equal parsed dates still preserve the draft
  // A reset to the same value is not observable here; applications that need a fresh draft change the Form `key`
  if (
    !Object.is(editing.sourceValue, value) ||
    editing.adapter !== adapter ||
    !adapter.isEqual(editing.savedPickerValue, savedPickerValue)
  ) {
    setEditing({ sourceValue: value, savedPickerValue, adapter, pickerValue: savedPickerValue, checkClear: false });
  }

  useEffect(() => {
    if (!editing.checkClear || checkedEdit.current === editing) {
      return;
    }
    // Check each edit once, after the field has committed its sections
    checkedEdit.current = editing;
    const sections = fieldRef.current?.getSections();
    if (editing.pickerValue === null && sections?.length && sections.every((section) => section.value === '')) {
      if (!isEmptyValue(value)) {
        // MUI's sections settle after its commit; a refused clear must restore the Form's saved display
        // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the post-commit MUI field state
        setEditing((previous) => ({ ...previous, pickerValue: savedPickerValue, checkClear: false }));
        if (value !== emptyValue) {
          onChange(emptyValue);
        }
      }
    }
  }, [editing, onChange, emptyValue, savedPickerValue, value]);

  useEffect(() => {
    const source = previousValue.current.proposal !== proposal ? proposal?.source : null;
    const changed =
      !Object.is(previousValue.current.value, value) ||
      previousValue.current.adapter !== adapter ||
      !adapter.isEqual(previousValue.current.savedPickerValue, savedPickerValue);
    previousValue.current = { value, adapter, proposal, savedPickerValue };
    // A view response can also be a reset inside the same application callback, so Cancel keeps MUI's own baseline here
    if (source === 'view' || (!changed && source === null)) {
      return;
    }
    cancelFallback.current = { savedValue: value, pickerValue: savedPickerValue };
    setAcceptedValue({ value: savedPickerValue });
  }, [adapter, proposal, savedPickerValue, value]);

  // Deleting sections can skip onChange; invalid pasted text can also publish null
  const handleFieldEdit = (checkClear: boolean, requireVisibleSections = false) => {
    // Read sections before deletion: a blank display can still hold an unparseable saved value
    const hadVisibleSections = fieldRef.current?.getSections().some((section) => section.value !== '');
    setEditing((previous) => ({
      ...previous,
      checkClear: checkClear && (!requireVisibleSections || Boolean(hadVisibleSections)),
    }));
  };
  const updateEdit = (
    newValue: PickerValidDate | null,
    context: PickerChangeHandlerContext<string | null>,
  ): newValue is PickerValidDate => {
    lastPickerValue.current = newValue;
    lastPickerError.current = context.validationError;
    // Valid edits wait for the Form's value, which can reject or transform them; invalid drafts stay local
    setEditing((previous) => ({
      ...previous,
      pickerValue: adapter.isValid(newValue) && context.validationError === null ? savedPickerValue : newValue,
      checkClear: previous.checkClear && newValue === null,
    }));
    if (!adapter.isValid(newValue) || context.validationError !== null) {
      return false;
    }
    setProposal({ source: context.source });
    return true;
  };

  const handleOpen = () => {
    setAcceptedValue({ value: savedPickerValue });
    cancelFallback.current = { savedValue: value, pickerValue: savedPickerValue };
    lastPickerValue.current = editing.pickerValue;
    lastPickerError.current = null;
  };
  const handleCancel = () => {
    // Partial or out-of-range Cancel targets stay local in onChange, so restore the saved Form value here
    if (adapter.isValid(lastPickerValue.current) && lastPickerError.current === null) {
      return;
    }
    const { savedValue, pickerValue } = cancelFallback.current;
    setEditing((previous) => ({ ...previous, pickerValue, checkClear: false }));
    const restoredValue = isEmptyValue(savedValue) ? emptyValue : savedValue;
    if (value !== restoredValue && !(isEmptyValue(value) && isEmptyValue(savedValue))) {
      onChange(restoredValue);
    }
  };

  return {
    fieldRef,
    pickerValue: editing.pickerValue,
    acceptedValue,
    updateEdit,
    handleFieldEdit,
    handleOpen,
    handleCancel,
  };
}
