import { createRef, useImperativeHandle } from 'react';
import { act, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';

import usePickerFocus from '../src/usePickerFocus.ts';

describe('picker close lifecycle', () => {
  const onFocus = vi.fn();
  const onBlur = vi.fn();
  const focusRef = createRef<ReturnType<typeof usePickerFocus>>();

  function Boundary({ value = 'saved', popup = true }: { value?: string; popup?: boolean }) {
    const focus = usePickerFocus({ id: 'date', value, onFocus, onBlur });
    useImperativeHandle(focusRef, () => focus);
    return (
      <div ref={focus.boundaryRef} onFocus={focus.handleFocus} onBlur={focus.handleBlur}>
        <input aria-label='Date field' />
        {popup &&
          createPortal(
            <div ref={focus.popupRef} role='dialog' tabIndex={-1}>
              Calendar
            </div>,
            document.body,
          )}
      </div>
    );
  }

  beforeEach(() => {
    vi.useFakeTimers();
    onFocus.mockClear();
    onBlur.mockClear();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('reports the close-time value once when removal produces no blur event', () => {
    const view = render(<Boundary />);
    act(() => screen.getByText('Calendar').focus());
    act(() => focusRef.current!.handleClose());
    view.rerender(<Boundary value='reset' popup={false} />);
    act(() => {
      focusRef.current!.handleExited();
      vi.runAllTimers();
    });
    expect(onBlur).toHaveBeenCalledExactlyOnceWith('date', 'saved');
    act(() => screen.getByRole('textbox').focus());
    expect(onFocus).toHaveBeenLastCalledWith('date', 'reset');
    expect(onFocus).toHaveBeenCalledTimes(2);
  });

  it('leaves a reopened popup to its own focus events', () => {
    const view = render(<Boundary />);
    act(() => screen.getByText('Calendar').focus());
    act(() => focusRef.current!.handleClose());
    view.rerender(<Boundary popup={false} />);
    act(() => {
      focusRef.current!.handleExited();
      focusRef.current!.handlePopupOpen();
    });
    view.rerender(<Boundary />);
    act(() => {
      vi.runAllTimers();
    });
    expect(onBlur).not.toHaveBeenCalled();
    act(() => screen.getByText('Calendar').focus());
    expect(onFocus).toHaveBeenCalledOnce();
  });

  it('does not report a close after the boundary unmounts', () => {
    const view = render(<Boundary />);
    act(() => screen.getByText('Calendar').focus());
    act(() => focusRef.current!.handleClose());
    view.unmount();
    act(() => {
      vi.runAllTimers();
    });
    expect(onBlur).not.toHaveBeenCalled();
  });
});
