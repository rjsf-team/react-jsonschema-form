import { useLayoutEffect, useRef } from 'react';

interface PickerFocusProps {
  id: string;
  value: unknown;
  onFocus: (id: string, value: unknown) => void;
  onBlur: (id: string, value: unknown) => void;
}

function containsFocus(element: HTMLElement | null) {
  if (!element) {
    return false;
  }
  const root = element.getRootNode() as Document | ShadowRoot;
  return element.contains(root.activeElement);
}

export default function usePickerFocus({ id, value, onFocus, onBlur }: PickerFocusProps) {
  const boundaryRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const latestValue = useRef(value);
  const closeGeneration = useRef(0);
  const closedCheck = useRef<(() => void) | null>(null);

  // A change and popup close can share a render; delayed blur reports the committed Form value
  useLayoutEffect(() => {
    latestValue.current = value;
  }, [value]);

  const handleFocus = () => {
    if (!focused.current) {
      closeGeneration.current += 1;
      focused.current = true;
      onFocus(id, value);
    }
  };
  const checkBlur = () => {
    const boundary = boundaryRef.current;
    if (!boundary || !focused.current) {
      return;
    }
    if (containsFocus(boundary) || containsFocus(popupRef.current)) {
      return;
    }
    focused.current = false;
    onBlur(id, latestValue.current);
  };
  const handleBlur = () => {
    // Wait for focus to settle across the field and the portalled popup
    setTimeout(checkBlur, 0);
  };
  const handlePopupOpen = () => {
    closedCheck.current = null;
    closeGeneration.current += 1;
  };
  const handleClose = () => {
    const generation = closeGeneration.current;
    closedCheck.current = () => {
      if (generation === closeGeneration.current) {
        checkBlur();
      }
    };
    // MUI restores desktop focus in an effect timer; check after that timer without moving focus ourselves
    setTimeout(() => {
      setTimeout(() => {
        if (generation === closeGeneration.current) {
          checkBlur();
        }
      }, 0);
    }, 0);
  };

  const handleExited = () => {
    const check = closedCheck.current;
    // A transition can remove the focused popup after the initial close check
    setTimeout(() => check?.(), 0);
  };

  return { boundaryRef, popupRef, handleFocus, handleBlur, handlePopupOpen, handleClose, handleExited };
}
