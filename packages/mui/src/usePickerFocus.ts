import { useRef } from 'react';

interface PickerFocusProps {
  id: string;
  value: unknown;
  onFocus: (id: string, value: unknown) => void;
  onBlur: (id: string, value: unknown) => void;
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
      const next = boundary.ownerDocument.activeElement;
      if (boundary.contains(next) || popupRef.current?.contains(next)) {
        return;
      }
      focused.current = false;
      onBlur(id, value);
    }, 0);
  };

  return { boundaryRef, popupRef, handleFocus, handleBlur };
}
