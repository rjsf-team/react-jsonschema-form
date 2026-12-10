import { useRef } from 'react';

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
  const handleFocus = () => {
    if (!focused.current) {
      focused.current = true;
      onFocus(id, value);
    }
  };
  const handleBlur = () => {
    // Wait for focus to settle across the field and the portalled popup
    setTimeout(() => {
      const boundary = boundaryRef.current;
      if (!boundary || !focused.current) {
        return;
      }
      if (containsFocus(boundary) || containsFocus(popupRef.current)) {
        return;
      }
      focused.current = false;
      onBlur(id, value);
    }, 0);
  };

  return { boundaryRef, popupRef, handleFocus, handleBlur };
}
