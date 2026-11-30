import { Profiler, StrictMode, useState } from 'react';
import type { RJSFSchema, WidgetProps } from '@rjsf/utils';
import { noop } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import Form from '../src/index.ts';
import type { FormProps } from '../src/index.ts';
import {
  AcceptingParent,
  createFormRef,
  createParentLog,
  fieldErrorsById,
  handleOf,
  input,
  submitForm,
} from './testUtils.tsx';

const user = userEvent.setup();

type Answer<T> = (reported: T, held: T) => T;
const accept = <T,>(reported: T) => reported;
const ignore = <T,>(_: T, held: T) => held;

type ParentProps<T> = Omit<FormProps<T>, 'validator' | 'formData' | 'onChange'> & {
  initial: T;
  answer?: Answer<T>;
  reported?: T[];
  /** A change the parent makes to the data it holds, at a click on the `change` button it then renders */
  change?: (held: T) => T;
};

function Parent<T>({ initial, answer = accept, reported, change, ...formProps }: ParentProps<T>) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <Form<T>
        {...formProps}
        validator={validator}
        formData={value}
        onChange={(event) => {
          const proposed = event.formData as T;
          reported?.push(proposed);
          setValue((held) => answer(proposed, held));
        }}
      />
      {change && (
        <button type='button' onClick={() => setValue(change)}>
          change
        </button>
      )}
    </>
  );
}

interface Pair {
  a?: string;
  b?: string;
}
const pair: RJSFSchema = { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } };

function countingText(renders: Map<string, number>) {
  return function CountingText({ id, value, onChange }: WidgetProps) {
    renders.set(id, (renders.get(id) ?? 0) + 1);
    return (
      <input
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  };
}

describe('a form controlled through formData', () => {
  it('shows an edit the parent stores, in one commit per keystroke', async () => {
    const onRender = vi.fn();
    const { container } = render(
      <Profiler id='form' onRender={onRender}>
        <Parent<Pair> schema={pair} initial={{ a: '', b: '' }} />
      </Profiler>,
    );
    onRender.mockClear();

    await user.type(input(container, 'root_a'), 'xyz');

    expect(input(container, 'root_a')).toHaveValue('xyz');
    expect(onRender).toHaveBeenCalledTimes(3);
  });

  it('keeps showing the edits a parent stores nothing for, and reports each one built on the last', async () => {
    const reported: Pair[] = [];
    const { container } = render(
      <StrictMode>
        <Parent<Pair> schema={pair} initial={{ a: '', b: '' }} answer={ignore} reported={reported} />
      </StrictMode>,
    );

    await user.type(input(container, 'root_a'), 'xy');

    expect(input(container, 'root_a')).toHaveValue('xy');
    expect(reported).toEqual([
      { a: 'x', b: '' },
      { a: 'xy', b: '' },
    ]);
  });

  it('shows what the parent made of an edit', async () => {
    const upper: Answer<Pair> = (proposed) => ({ ...proposed, a: proposed.a?.toUpperCase() });
    const { container } = render(
      <StrictMode>
        <Parent<Pair> schema={pair} initial={{ a: '', b: '' }} answer={upper} />
      </StrictMode>,
    );

    await user.type(input(container, 'root_a'), 'xy');

    expect(input(container, 'root_a')).toHaveValue('XY');
  });

  it.each([
    ['stores', accept],
    ['copies', (proposed: Pair) => structuredClone(proposed)],
    ['ignores', ignore],
  ] satisfies [string, Answer<Pair>][])('renders no sibling field for a keystroke the parent %s', async (_, answer) => {
    const renders = new Map<string, number>();
    const { container } = render(
      <Parent<Pair>
        schema={pair}
        initial={{ a: '', b: '' }}
        answer={answer}
        widgets={{ TextWidget: countingText(renders) }}
      />,
    );
    const before = renders.get('root_b');

    await user.type(input(container, 'root_a'), 'xyz');

    expect(before).toBeGreaterThan(0);
    expect(renders.get('root_b')).toBe(before);
  });

  it('shows data the parent passes on its own, in the commit that passes it', () => {
    const onRender = vi.fn();
    const element = (data: Pair) => (
      <Profiler id='form' onRender={onRender}>
        <Form<Pair> schema={pair} validator={validator} formData={data} />
      </Profiler>
    );
    const { container, rerender } = render(element({ a: 'one' }));
    onRender.mockClear();

    rerender(element({ a: 'two' }));

    expect(input(container, 'root_a')).toHaveValue('two');
    expect(onRender).toHaveBeenCalledTimes(1);
  });

  it('holds the record shown after a parent that stores nothing passes again one edited before', async () => {
    const ref = createFormRef<Pair>();
    const first: Pair = { a: 'one', b: '' };
    function Records() {
      const [value, setValue] = useState(first);
      return (
        <>
          <Form<Pair> ref={ref} schema={pair} validator={validator} formData={value} />
          <button type='button' onClick={() => setValue({ a: 'two', b: '' })}>
            second
          </button>
          <button type='button' onClick={() => setValue(first)}>
            first
          </button>
        </>
      );
    }
    const { container } = render(<Records />);
    await user.type(input(container, 'root_a'), 'x');

    // Each click blurs the field first, which the form's store takes without a render
    await user.click(screen.getByRole('button', { name: 'second' }));
    await user.click(screen.getByRole('button', { name: 'first' }));

    expect(input(container, 'root_a')).toHaveValue('one');
    expect(handleOf(ref).getFormData()).toEqual({ a: 'one', b: '' });
  });

  it('keeps both of two edits made in one tick', () => {
    const ref = createFormRef<Pair>();
    const { container } = render(
      <StrictMode>
        <Parent<Pair> schema={pair} initial={{ a: '', b: '' }} ref={ref} />
      </StrictMode>,
    );

    act(() => {
      handleOf(ref).setFieldValue('a', 'x');
      handleOf(ref).setFieldValue('b', 'y');
    });

    expect(input(container, 'root_a')).toHaveValue('x');
    expect(input(container, 'root_b')).toHaveValue('y');
  });

  it('submits without the extra data and clears the errors, leaving the data the parent holds as it is', async () => {
    interface Extra {
      a?: string;
      extra?: number;
    }
    const onSubmit = vi.fn();
    const reported: Extra[] = [];
    let fails = true;
    const { container } = render(
      <Parent<Extra>
        schema={{ type: 'object', properties: { a: { type: 'string' } } }}
        initial={{ a: 'x', extra: 1 }}
        reported={reported}
        omitExtraData
        customValidate={(_, errors) => {
          if (fails) {
            errors.a?.addError('bad');
          }
          return errors;
        }}
        onSubmit={onSubmit}
        onError={noop}
      />,
    );
    await submitForm(container, user);
    expect(fieldErrorsById(container)).toEqual({ root_a: ['bad'] });
    fails = false;

    await submitForm(container, user);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].formData).toEqual({ a: 'x' });
    expect(fieldErrorsById(container)).toEqual({});
    expect(reported).toEqual([]);
  });

  it('keeps an edit when the parent passes a copy of the data it passed before', async () => {
    const items: RJSFSchema = { type: 'array', items: { type: 'string', minLength: 2 } };
    const { container } = render(
      <Parent<string[]> schema={items} initial={['a', 'bb']} answer={(_, held) => [...held]} onError={noop} />,
    );

    await user.click(container.querySelectorAll('.rjsf-array-item-move-down')[0]);

    expect(input(container, 'root_0')).toHaveValue('bb');
  });

  describe('reset()', () => {
    const seeded: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', minLength: 3 }, b: { type: 'string', default: 'B' } },
    };

    it('reports the data passed with its defaults, clears the errors, and shows what the parent stores', async () => {
      const ref = createFormRef<Pair>();
      const reported: Pair[] = [];
      const { container } = render(
        <Parent<Pair> ref={ref} schema={seeded} initial={{ a: 'x' }} reported={reported} onError={noop} />,
      );
      await submitForm(container, user);
      expect(fieldErrorsById(container)).toEqual({ root_a: ['must NOT have fewer than 3 characters'] });

      act(() => handleOf(ref).reset());

      expect(reported).toEqual([{ a: 'x', b: 'B' }]);
      expect(input(container, 'root_a')).toHaveValue('x');
      expect(fieldErrorsById(container)).toEqual({});
      expect(handleOf(ref).getStatus().dirty).toBe(false);
    });

    it('shows the seed it is passed under a parent that stores nothing', async () => {
      const ref = createFormRef<Pair>();
      const reported: Pair[] = [];
      const { container } = render(
        <Parent<Pair> ref={ref} schema={seeded} initial={{ a: 'held' }} answer={ignore} reported={reported} />,
      );

      act(() => handleOf(ref).reset({ a: 'other' }));

      expect(reported).toEqual([{ a: 'other', b: 'B' }]);
      expect(input(container, 'root_a')).toHaveValue('other');
      expect(handleOf(ref).getFormData()).toEqual({ a: 'other', b: 'B' });
    });

    it('shows the seed it is passed once the parent stores it, and the form is not dirty', async () => {
      const ref = createFormRef<Pair>();
      const { container } = render(<Parent<Pair> ref={ref} schema={seeded} initial={{ a: 'held' }} />);
      await user.type(input(container, 'root_a'), '!');
      expect(handleOf(ref).getStatus().dirty).toBe(true);

      act(() => handleOf(ref).reset({ a: 'other' }));

      expect(input(container, 'root_a')).toHaveValue('other');
      expect(handleOf(ref).getStatus().dirty).toBe(false);
    });

    describe('called with nothing, after edits', () => {
      const changeButton = () => screen.getByRole('button', { name: 'change' });
      const upper: Answer<Pair> = (proposed) => ({ ...proposed, a: proposed.a?.toUpperCase() });
      const jsonCopy: Answer<Pair> = (proposed) => JSON.parse(JSON.stringify(proposed)) as Pair;

      it('goes back to the data without the edits, which the parent stores', async () => {
        const ref = createFormRef<Pair>();
        const log = createParentLog<Pair>();
        const { container } = render(
          <AcceptingParent<Pair> ref={ref} schema={pair} initialValue={{ a: '98101' }} log={log} />,
        );
        await user.type(input(container, 'root_a'), 'x');
        expect(log.value).toEqual({ a: '98101x' });

        act(() => handleOf(ref).reset());

        expect(log.reported.at(-1)).toEqual({ a: '98101' });
        expect(log.value).toEqual({ a: '98101' });
        expect(input(container, 'root_a')).toHaveValue('98101');
        expect(handleOf(ref).getFormData()).toEqual({ a: '98101' });
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('clears the errors, the touched fields and the submit count along with the edits', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair> ref={ref} schema={seeded} initial={{ a: 'abc' }} onError={noop} noHtml5Validate />,
        );
        await user.type(input(container, 'root_a'), '{Backspace}');
        await submitForm(container, user);
        expect(fieldErrorsById(container)).toEqual({ root_a: ['must NOT have fewer than 3 characters'] });
        expect(handleOf(ref).getStatus()).toMatchObject({ dirty: true, touched: true, submitCount: 1 });

        act(() => handleOf(ref).reset());

        expect(input(container, 'root_a')).toHaveValue('abc');
        expect(fieldErrorsById(container)).toEqual({});
        expect(handleOf(ref).getStatus()).toEqual({
          dirty: false,
          dirtyFields: {},
          touched: false,
          touchedFields: {},
          submitCount: 0,
        });
      });

      it('goes back to the data it mounted with under a parent that stores nothing', async () => {
        const ref = createFormRef<Pair>();
        const reported: Pair[] = [];
        const { container } = render(
          <Parent<Pair> ref={ref} schema={pair} initial={{ a: '98101' }} answer={ignore} reported={reported} />,
        );
        await user.type(input(container, 'root_a'), 'x');

        act(() => handleOf(ref).reset());

        expect(reported.at(-1)).toEqual({ a: '98101' });
        expect(input(container, 'root_a')).toHaveValue('98101');
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('keeps the data it went back to while the parent passes the edit it stored before', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair>
            ref={ref}
            schema={pair}
            initial={{ a: '98101' }}
            answer={(proposed, held) => (proposed.a === '98101' ? held : proposed)}
            change={(held) => ({ ...held })}
          />,
        );
        await user.type(input(container, 'root_a'), 'x');

        act(() => handleOf(ref).reset());
        await user.click(changeButton());

        expect(input(container, 'root_a')).toHaveValue('98101');
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('is clean once a parent that rewrites what it stores has answered', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(<Parent<Pair> ref={ref} schema={pair} initial={{ a: 'one' }} answer={upper} />);
        await user.type(input(container, 'root_a'), 'x');
        expect(input(container, 'root_a')).toHaveValue('ONEX');

        act(() => handleOf(ref).reset());

        expect(input(container, 'root_a')).toHaveValue('ONE');
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('keeps a field the parent filled in itself, and drops the edit beside it', async () => {
        const ref = createFormRef<Pair>();
        const reported: Pair[] = [];
        const { container } = render(
          <Parent<Pair>
            ref={ref}
            schema={pair}
            initial={{ a: '', b: '' }}
            reported={reported}
            change={(held) => ({ ...held, b: 'Seattle' })}
          />,
        );
        await user.type(input(container, 'root_a'), '98101');
        await user.click(changeButton());

        act(() => handleOf(ref).reset());

        expect(reported.at(-1)).toEqual({ a: '', b: 'Seattle' });
        expect(input(container, 'root_a')).toHaveValue('');
        expect(input(container, 'root_b')).toHaveValue('Seattle');
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('goes back to the record the parent passed last, not the one the form mounted with', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair> ref={ref} schema={pair} initial={{ a: 'one' }} change={() => ({ a: 'record two' })} />,
        );
        await user.type(input(container, 'root_a'), 'x');
        await user.click(changeButton());
        await user.type(input(container, 'root_a'), 'y');

        act(() => handleOf(ref).reset());

        expect(input(container, 'root_a')).toHaveValue('record two');
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('goes back to the data reset(saved) passed', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(<Parent<Pair> ref={ref} schema={pair} initial={{ a: 'one' }} />);
        await user.type(input(container, 'root_a'), '!');
        act(() => handleOf(ref).reset({ a: 'saved' }));
        await user.type(input(container, 'root_a'), 'x');

        act(() => handleOf(ref).reset());

        expect(input(container, 'root_a')).toHaveValue('saved');
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('goes back to a record the parent passed after reset(saved), not to the saved data', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair> ref={ref} schema={pair} initial={{ a: 'one' }} change={() => ({ a: 'record two' })} />,
        );
        act(() => handleOf(ref).reset({ a: 'saved' }));
        await user.click(changeButton());
        await user.type(input(container, 'root_a'), 'x');

        act(() => handleOf(ref).reset());

        expect(input(container, 'root_a')).toHaveValue('record two');
        expect(handleOf(ref).getStatus().dirty).toBe(false);
      });

      it('keeps the data and clears the errors when passed the data the form holds', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair> ref={ref} schema={seeded} initial={{ a: 'abc' }} onError={noop} noHtml5Validate />,
        );
        await user.type(input(container, 'root_a'), '{Backspace}');
        await user.clear(input(container, 'root_b'));
        await submitForm(container, user);
        expect(fieldErrorsById(container)).not.toEqual({});

        act(() => handleOf(ref).reset(handleOf(ref).getFormData()));

        expect(input(container, 'root_a')).toHaveValue('ab');
        expect(input(container, 'root_b')).toHaveValue('');
        expect(fieldErrorsById(container)).toEqual({});
        expect(handleOf(ref).getStatus()).toEqual({
          dirty: false,
          dirtyFields: {},
          touched: false,
          touchedFields: {},
          submitCount: 0,
        });
      });

      describe('and the defaults', () => {
        const initialValues = { b: { 'ui:initialValue': 'first' } };

        it.each([
          ['the object reported', accept],
          ['a JSON copy of it', jsonCopy],
        ])('puts back a default the user cleared, under a parent that stores %s', async (_, answer) => {
          const ref = createFormRef<Pair>();
          const { container } = render(
            <Parent<Pair> ref={ref} schema={seeded} initial={{ a: 'abc' }} answer={answer} />,
          );
          await user.clear(input(container, 'root_b'));
          expect(handleOf(ref).getFormData()).toEqual({ a: 'abc' });

          act(() => handleOf(ref).reset());

          expect(handleOf(ref).getFormData()).toEqual({ a: 'abc', b: 'B' });
          expect(input(container, 'root_b')).toHaveValue('B');
        });

        it('puts back a ui:initialValue the user cleared', async () => {
          const ref = createFormRef<Pair>();
          const { container } = render(
            <Parent<Pair> ref={ref} schema={pair} uiSchema={initialValues} initial={{ a: 'abc' }} />,
          );
          expect(input(container, 'root_b')).toHaveValue('first');
          await user.clear(input(container, 'root_b'));

          act(() => handleOf(ref).reset());

          expect(input(container, 'root_b')).toHaveValue('first');
          expect(handleOf(ref).getStatus().dirty).toBe(false);
        });

        it('fills a ui:initialValue into a record passed since the mount, as a mount on it does', async () => {
          const ref = createFormRef<Pair>();
          const reported: Pair[] = [];
          const { container } = render(
            <Parent<Pair>
              ref={ref}
              schema={pair}
              uiSchema={initialValues}
              initial={{ a: 'one' }}
              reported={reported}
              change={() => ({ a: 'record two' })}
            />,
          );
          await user.click(changeButton());
          expect(handleOf(ref).getFormData()).toEqual({ a: 'record two' });
          await user.type(input(container, 'root_a'), 'x');

          act(() => handleOf(ref).reset());

          expect(reported.at(-1)).toEqual({ a: 'record two', b: 'first' });
          expect(handleOf(ref).getStatus().dirty).toBe(false);
        });

        it('goes back to the data a new schema left, without a value that schema dropped', async () => {
          interface Sized {
            a?: string;
            size?: string | number;
            unit?: string;
          }
          const text: RJSFSchema = { type: 'object', properties: { a: { type: 'string' }, size: { type: 'string' } } };
          const numeric: RJSFSchema = {
            type: 'object',
            properties: { a: { type: 'string' }, size: { type: 'number' }, unit: { type: 'string', default: 'cm' } },
          };
          const ref = createFormRef<Sized>();
          function Versions() {
            const [schema, setSchema] = useState(text);
            return (
              <>
                <Parent<Sized> ref={ref} schema={schema} initial={{ a: 'one', size: 'large' }} />
                <button type='button' onClick={() => setSchema(numeric)}>
                  next schema
                </button>
              </>
            );
          }
          const { container } = render(<Versions />);
          await user.type(input(container, 'root_a'), 'x');
          await user.click(screen.getByRole('button', { name: 'next schema' }));
          expect(handleOf(ref).getFormData()).toEqual({ a: 'onex', unit: 'cm' });

          act(() => handleOf(ref).reset());

          expect(handleOf(ref).getFormData()).toEqual({ a: 'one', unit: 'cm' });
          expect(handleOf(ref).getStatus().dirty).toBe(false);
        });
      });
    });
  });

  describe('a blur under liveOmit onBlur', () => {
    interface Extra {
      a?: string;
      extra?: number;
    }
    const described: RJSFSchema = { type: 'object', properties: { a: { type: 'string' } } };

    it('reports the data without its extra fields, which the parent stores', async () => {
      const reported: Extra[] = [];
      const ref = createFormRef<Extra>();
      const { container } = render(
        <Parent<Extra>
          ref={ref}
          schema={described}
          initial={{ a: 'x', extra: 1 }}
          reported={reported}
          omitExtraData
          liveOmit='onBlur'
        />,
      );

      await user.click(input(container, 'root_a'));
      await user.tab();

      expect(reported).toEqual([{ a: 'x' }]);
      expect(handleOf(ref).getFormData()).toEqual({ a: 'x' });
    });

    it('omits the extra fields once under a parent that stores nothing, blur after blur', async () => {
      const reported: Extra[] = [];
      const ref = createFormRef<Extra>();
      const { container } = render(
        <Parent<Extra>
          ref={ref}
          schema={described}
          initial={{ a: 'x', extra: 1 }}
          answer={ignore}
          reported={reported}
          omitExtraData
          liveOmit='onBlur'
        />,
      );

      await user.click(input(container, 'root_a'));
      await user.tab();
      await user.click(input(container, 'root_a'));
      await user.tab();

      expect(reported).toEqual([{ a: 'x' }]);
      expect(handleOf(ref).getFormData()).toEqual({ a: 'x' });
      expect(input(container, 'root_a')).toHaveValue('x');
      expect(handleOf(ref).getStatus().touchedFields).toEqual({ a: true });
    });
  });

  describe('with transformChange', () => {
    const upper = (next: Pair | undefined): Pair | undefined => next && { ...next, a: next.a?.toUpperCase() };

    it('reports the edit as rewritten, which the parent stores', async () => {
      const reported: Pair[] = [];
      const { container } = render(
        <Parent<Pair> schema={pair} initial={{ a: '', b: '' }} reported={reported} transformChange={upper} />,
      );

      await user.type(input(container, 'root_a'), 'xy');

      expect(reported).toEqual([
        { a: 'X', b: '' },
        { a: 'XY', b: '' },
      ]);
      expect(input(container, 'root_a')).toHaveValue('XY');
    });

    it('shows the edit as rewritten under a parent that stores nothing', async () => {
      const reported: Pair[] = [];
      const ref = createFormRef<Pair>();
      const { container } = render(
        <Parent<Pair>
          ref={ref}
          schema={pair}
          initial={{ a: '', b: '' }}
          answer={ignore}
          reported={reported}
          transformChange={upper}
        />,
      );

      await user.type(input(container, 'root_a'), 'xy');

      expect(reported).toEqual([
        { a: 'X', b: '' },
        { a: 'XY', b: '' },
      ]);
      expect(input(container, 'root_a')).toHaveValue('XY');
      expect(handleOf(ref).getFormData()).toEqual({ a: 'XY', b: '' });
    });

    it('shows nothing of an edit it refuses, and takes the next one from the data before it', async () => {
      const reported: Pair[] = [];
      const { container } = render(
        <Parent<Pair>
          schema={pair}
          initial={{ a: '', b: '' }}
          reported={reported}
          transformChange={(next, previous) => (next?.a === 'x' ? previous : next)}
        />,
      );

      await user.type(input(container, 'root_a'), 'x');
      expect(input(container, 'root_a')).toHaveValue('');
      await user.type(input(container, 'root_b'), 'y');

      expect(input(container, 'root_b')).toHaveValue('y');
      expect(reported.at(-1)).toEqual({ a: '', b: 'y' });
    });
  });

  it('keeps every keystroke, and stays dirty, under a parent that stores each edit late', async () => {
    const ref = createFormRef<Pair>();
    function LateParent() {
      const [value, setValue] = useState<Pair>({ a: '', b: '' });
      return (
        <Form<Pair>
          ref={ref}
          schema={pair}
          validator={validator}
          formData={value}
          onChange={(event) => setTimeout(() => setValue(event.formData), 30)}
        />
      );
    }
    const { container } = render(<LateParent />);

    await user.type(input(container, 'root_a'), 'xyz');
    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 100);
        }),
    );

    expect(input(container, 'root_a')).toHaveValue('xyz');
    expect(handleOf(ref).getStatus().dirty).toBe(true);
  });

  describe('under a parent that stores each edit late, in a commit of its own', () => {
    function QueueingParent<T>({
      formRef,
      schema,
      initial,
      stored,
      copy,
    }: {
      formRef?: FormProps<T>['ref'];
      schema: RJSFSchema;
      initial: T;
      stored: T[];
      copy?: (value: T) => T;
    }) {
      const [value, setValue] = useState(initial);
      return (
        <>
          <Form<T>
            ref={formRef}
            schema={schema}
            validator={validator}
            formData={value}
            onChange={(event) => stored.push(event.formData as T)}
          />
          <button type='button' onClick={() => setValue(copy ? copy(stored.shift()!) : stored.shift()!)}>
            store next
          </button>
        </>
      );
    }
    const storeNext = () => user.click(screen.getByRole('button', { name: 'store next' }));

    it.each([
      ['the object reported', undefined],
      ['a copy of it', (value: Pair) => structuredClone(value)],
    ])('keeps the later edits, and stays dirty, when it stores %s', async (_, copy) => {
      const ref = createFormRef<Pair>();
      const { container } = render(
        <QueueingParent<Pair> formRef={ref} schema={pair} initial={{ a: '', b: '' }} stored={[]} copy={copy} />,
      );
      await user.type(input(container, 'root_a'), 'xy');

      await storeNext();
      expect(input(container, 'root_a')).toHaveValue('xy');
      await storeNext();

      expect(input(container, 'root_a')).toHaveValue('xy');
      expect(handleOf(ref).getStatus().dirty).toBe(true);
    });

    it('keeps the later edits of a scalar root, and stays dirty', async () => {
      const ref = createFormRef<string>();
      const { container } = render(
        <QueueingParent<string> formRef={ref} schema={{ type: 'string' }} initial='' stored={[]} />,
      );
      await user.type(input(container, 'root'), 'xy');

      await storeNext();
      expect(input(container, 'root')).toHaveValue('xy');
      await storeNext();

      expect(input(container, 'root')).toHaveValue('xy');
      expect(handleOf(ref).getStatus().dirty).toBe(true);
    });

    it('keeps the later edits when it stores a JSON copy of an edit that cleared a field', async () => {
      const { container } = render(
        <QueueingParent<Pair>
          schema={pair}
          initial={{ a: 'q', b: '' }}
          stored={[]}
          copy={(value) => JSON.parse(JSON.stringify(value)) as Pair}
        />,
      );
      await user.clear(input(container, 'root_a'));
      await user.type(input(container, 'root_b'), 'xy');

      await storeNext();

      expect(input(container, 'root_a')).toHaveValue('');
      expect(input(container, 'root_b')).toHaveValue('xy');
    });

    it('keeps the data reset() went back to while it stores the edits made before the reset', async () => {
      const ref = createFormRef<Pair>();
      const { container } = render(
        <QueueingParent<Pair> formRef={ref} schema={pair} initial={{ a: '98101', b: '' }} stored={[]} />,
      );
      await user.type(input(container, 'root_a'), 'x');
      await storeNext();
      await user.type(input(container, 'root_a'), 'y');

      act(() => handleOf(ref).reset());
      expect(input(container, 'root_a')).toHaveValue('98101');
      await storeNext();
      expect(input(container, 'root_a')).toHaveValue('98101');
      await storeNext();

      expect(input(container, 'root_a')).toHaveValue('98101');
      expect(handleOf(ref).getStatus().dirty).toBe(false);
    });

    it('shows an older edit the parent puts back once it has stored the latest', async () => {
      const stored: Pair[] = [];
      const { container } = render(<QueueingParent<Pair> schema={pair} initial={{ a: '', b: '' }} stored={stored} />);
      await user.type(input(container, 'root_a'), 'xy');
      const [first] = stored;
      await storeNext();
      await storeNext();

      stored.push(first);
      await storeNext();

      expect(input(container, 'root_a')).toHaveValue('x');
    });
  });

  it('commits once for each record a parent that stores nothing passes over an edit', async () => {
    const onRender = vi.fn();
    const first: Pair = { a: 'one' };
    const element = (data: Pair) => (
      <Profiler id='form' onRender={onRender}>
        <Form<Pair> schema={pair} validator={validator} formData={data} onChange={noop} />
      </Profiler>
    );
    const { container, rerender } = render(element(first));
    await user.type(input(container, 'root_a'), 'x');
    await user.tab();
    onRender.mockClear();

    rerender(element({ a: 'two' }));
    expect(onRender).toHaveBeenCalledTimes(1);
    rerender(element(first));

    expect(onRender).toHaveBeenCalledTimes(2);
    expect(input(container, 'root_a')).toHaveValue('one');
  });

  it('leaves a field cleared under a parent that stores a JSON copy of each edit', async () => {
    const defaulted: RJSFSchema = {
      type: 'object',
      properties: { a: { type: 'string', default: 'D' }, b: { type: 'string' } },
    };
    const { container } = render(
      <Parent<Pair>
        schema={defaulted}
        initial={{}}
        answer={(reported) => JSON.parse(JSON.stringify(reported)) as Pair}
      />,
    );
    await user.clear(input(container, 'root_a'));

    await user.type(input(container, 'root_b'), 'x');

    expect(input(container, 'root_a')).toHaveValue('');
    expect(input(container, 'root_b')).toHaveValue('x');
  });

  it('live-validates a record passed after a mount that passed none', () => {
    const short: RJSFSchema = { type: 'object', properties: { a: { type: 'string', minLength: 3 } } };
    const element = (data: Pair | undefined) => (
      <Form<Pair> schema={short} validator={validator} formData={data} onChange={noop} liveValidate='onChange' />
    );
    const { container, rerender } = render(element(undefined));

    rerender(element({ a: 'x' }));

    expect(fieldErrorsById(container)).toEqual({ root_a: ['must NOT have fewer than 3 characters'] });
  });

  it('commits no render for a blur after an edit the parent stored', async () => {
    const onRender = vi.fn();
    const { container } = render(
      <Profiler id='form' onRender={onRender}>
        <Parent<Pair> schema={pair} initial={{ a: '', b: '' }} />
      </Profiler>,
    );
    await user.type(input(container, 'root_a'), 'x');
    onRender.mockClear();

    await user.tab();

    expect(onRender).not.toHaveBeenCalled();
  });

  describe('dirty', () => {
    function Records({ answer = accept, formRef }: { answer?: Answer<Pair>; formRef: FormProps<Pair>['ref'] }) {
      const [value, setValue] = useState<Pair>({ a: 'one' });
      return (
        <>
          <Form<Pair>
            ref={formRef}
            schema={pair}
            validator={validator}
            formData={value}
            onChange={(event) => setValue((held) => answer(event.formData, held))}
          />
          <button type='button' onClick={() => setValue({ a: 'record two' })}>
            load
          </button>
        </>
      );
    }

    it('is not against the record before, once the parent passes another', async () => {
      const ref = createFormRef<Pair>();
      const { container } = render(<Records formRef={ref} />);
      await user.type(input(container, 'root_a'), 'x');
      expect(handleOf(ref).getStatus().dirty).toBe(true);

      await user.click(screen.getByRole('button', { name: 'load' }));

      expect(input(container, 'root_a')).toHaveValue('record two');
      expect(handleOf(ref).getStatus().dirty).toBe(false);

      await user.type(input(container, 'root_a'), 'x');

      expect(handleOf(ref).getStatus().dirty).toBe(true);
      expect(handleOf(ref).getStatus().dirtyFields).toEqual({ a: true });
    });

    it('holds through a parent that stores its own copy of each edit', async () => {
      const ref = createFormRef<Pair>();
      const { container } = render(
        <Records formRef={ref} answer={(proposed) => ({ ...proposed, a: proposed.a?.toUpperCase() })} />,
      );

      await user.type(input(container, 'root_a'), 'x');

      expect(input(container, 'root_a')).toHaveValue('ONEX');
      expect(handleOf(ref).getStatus().dirty).toBe(true);
    });

    describe('once the parent changes the data itself', () => {
      interface Order {
        customer?: { name?: string; email?: string };
        rows?: (string | undefined)[];
      }
      const order: RJSFSchema = {
        type: 'object',
        properties: {
          customer: { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' } } },
          rows: { type: 'array', items: { type: 'string' } },
        },
      };
      const changeButton = () => screen.getByRole('button', { name: 'change' });
      function dirtyOf<T>(ref: ReturnType<typeof createFormRef<T>>) {
        const { dirty, dirtyFields } = handleOf(ref).getStatus();
        return { dirty, dirtyFields };
      }

      it('holds at the field the user edited, not at the one the parent set', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair>
            ref={ref}
            schema={pair}
            initial={{ a: '', b: '' }}
            change={(held) => ({ ...held, b: 'Seattle' })}
          />,
        );
        await user.type(input(container, 'root_a'), '98101');

        await user.click(changeButton());

        expect(input(container, 'root_b')).toHaveValue('Seattle');
        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { a: true } });
      });

      it.each<[string, Pair, (held: Pair) => Pair]>([
        ['adds a field', { a: 'one' }, (held) => ({ ...held, b: 'Seattle' })],
        ['removes another field', { a: 'one', b: 'two' }, ({ a }) => ({ a })],
      ])('holds at the field the user edited when the parent %s', async (_, initial, change) => {
        const ref = createFormRef<Pair>();
        const { container } = render(<Parent<Pair> ref={ref} schema={pair} initial={initial} change={change} />);
        await user.type(input(container, 'root_a'), 'x');

        await user.click(changeButton());

        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { a: true } });
      });

      it('ends when the user types back the value the field held', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair>
            ref={ref}
            schema={pair}
            initial={{ a: 'one', b: '' }}
            change={(held) => ({ ...held, b: 'Seattle' })}
          />,
        );
        await user.type(input(container, 'root_a'), 'x');
        await user.click(changeButton());

        await user.type(input(container, 'root_a'), '{Backspace}');

        expect(input(container, 'root_a')).toHaveValue('one');
        expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
      });

      it('holds at a key and an array item the user edited, beside a key the parent set', async () => {
        const ref = createFormRef<Order>();
        const { container } = render(
          <Parent<Order>
            ref={ref}
            schema={order}
            initial={{ customer: { name: 'Ann', email: '' }, rows: ['one', 'two'] }}
            change={(held) => ({ ...held, customer: { ...held.customer, email: 'ann@example.com' } })}
          />,
        );
        await user.type(input(container, 'root_customer_name'), 'e');
        await user.type(input(container, 'root_rows_1'), 'x');

        await user.click(changeButton());

        expect(input(container, 'root_customer_email')).toHaveValue('ann@example.com');
        expect(dirtyOf(ref)).toEqual({
          dirty: true,
          dirtyFields: { customer: { name: true }, rows: [undefined, true] },
        });
      });

      it('is not for a change to a form that holds no edit', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair>
            ref={ref}
            schema={pair}
            initial={{ a: 'one', b: '' }}
            change={(held) => ({ ...held, b: 'Seattle' })}
          />,
        );

        await user.click(changeButton());

        expect(input(container, 'root_b')).toHaveValue('Seattle');
        expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });

        await user.type(input(container, 'root_a'), 'x');

        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { a: true } });
      });

      it('holds at a field whose edit the parent stored upper-cased', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair>
            ref={ref}
            schema={pair}
            initial={{ a: 'one', b: '' }}
            answer={(reported) => ({ ...reported, a: reported.a?.toUpperCase() })}
            change={(held) => ({ ...held, b: 'Seattle' })}
          />,
        );
        await user.type(input(container, 'root_a'), 'x');

        await user.click(changeButton());

        expect(input(container, 'root_a')).toHaveValue('ONEX');
        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { a: true } });
      });

      it('holds at a field the user cleared, which the JSON copy the parent stores leaves out', async () => {
        const ref = createFormRef<Pair>();
        const { container } = render(
          <Parent<Pair>
            ref={ref}
            schema={pair}
            initial={{ a: 'one', b: '' }}
            answer={(reported) => JSON.parse(JSON.stringify(reported)) as Pair}
            change={(held) => ({ ...held, b: 'Seattle' })}
          />,
        );
        await user.clear(input(container, 'root_a'));

        await user.click(changeButton());

        expect(input(container, 'root_a')).toHaveValue('');
        expect(input(container, 'root_b')).toHaveValue('Seattle');
        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { a: true } });
      });

      it.each<[string, (rows: (string | undefined)[]) => (string | undefined)[], (true | undefined)[]]>([
        ['changes another item', ([first]) => [first, 'TWO'], [true, undefined]],
        ['appends an item', (rows) => [...rows, 'three'], [true, undefined, undefined]],
        ['removes the last item', (rows) => rows.slice(0, -1), [true]],
      ])('holds at the array item the user edited when the parent %s', async (_, changeRows, dirtyRows) => {
        const ref = createFormRef<Order>();
        const { container } = render(
          <Parent<Order>
            ref={ref}
            schema={order}
            initial={{ rows: ['one', 'two'] }}
            change={(held) => ({ ...held, rows: changeRows(held.rows ?? []) })}
          />,
        );
        await user.type(input(container, 'root_rows_0'), 'x');

        await user.click(changeButton());

        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: dirtyRows } });
      });

      it('holds at an item the user added until the user removes it, when the parent changes another item', async () => {
        const ref = createFormRef<Order>();
        const { container } = render(
          <Parent<Order>
            ref={ref}
            schema={order}
            initial={{ rows: ['one'] }}
            change={(held) => ({ ...held, rows: ['ONE', ...(held.rows ?? []).slice(1)] })}
          />,
        );
        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        await user.click(changeButton());

        expect(input(container, 'root_rows_0')).toHaveValue('ONE');
        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [undefined, true] } });

        await user.click(screen.getAllByRole('button', { name: 'Remove' })[1]);

        expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
      });

      it('holds at an item the user removed, when the parent changes another item', async () => {
        const ref = createFormRef<Order>();
        const { container } = render(
          <Parent<Order>
            ref={ref}
            schema={order}
            initial={{ rows: ['one', 'two'] }}
            change={(held) => ({ ...held, rows: ['ONE', ...(held.rows ?? []).slice(1)] })}
          />,
        );
        await user.click(screen.getAllByRole('button', { name: 'Remove' })[1]);

        await user.click(changeButton());

        expect(input(container, 'root_rows_0')).toHaveValue('ONE');
        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [undefined, true] } });
      });

      it('is not at an array the user and then the parent changed the length of', async () => {
        const ref = createFormRef<Order>();
        const { container } = render(
          <Parent<Order>
            ref={ref}
            schema={order}
            initial={{ rows: ['one'] }}
            change={(held) => ({ ...held, rows: [...(held.rows ?? []), 'three'] })}
          />,
        );
        await user.click(screen.getByRole('button', { name: 'Add Item' }));

        await user.click(changeButton());

        expect(input(container, 'root_rows_2')).toHaveValue('three');
        expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
      });

      it('is against the defaults of a schema passed with the value, as of one passed alone', async () => {
        const ref = createFormRef<Pair>();
        const form = (schema: RJSFSchema, formData: Pair | undefined) => (
          <Form<Pair> ref={ref} schema={schema} validator={validator} formData={formData} />
        );
        const { container, rerender } = render(form(pair, { a: 'one' }));
        await user.type(input(container, 'root_b'), 'x');
        const stored = handleOf(ref).getFormData();
        rerender(form(pair, stored));

        rerender(
          form(
            { ...pair, properties: { ...pair.properties, b: { type: 'string', default: 'two' } } },
            { ...stored, a: 'ONE' },
          ),
        );

        expect(input(container, 'root_a')).toHaveValue('ONE');
        expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { b: true } });

        await user.clear(input(container, 'root_b'));
        await user.type(input(container, 'root_b'), 'two');

        expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
      });

      describe('inside a value the baseline holds none of', () => {
        interface Address {
          zip?: string;
          city?: string;
          phones?: (string | undefined)[];
        }
        const address: RJSFSchema = {
          type: 'object',
          properties: {
            zip: { type: 'string' },
            city: { type: 'string' },
            phones: { type: 'array', items: { type: 'string' } },
          },
        };
        const addresses: RJSFSchema = { type: 'object', properties: { rows: { type: 'array', items: address } } };
        const textOrAddress: RJSFSchema = {
          oneOf: [
            { type: 'string', title: 'text' },
            { ...address, title: 'address' },
          ],
        };
        const withCity = (held?: Address): Address => ({ ...held, city: 'Seattle' });
        const addItem = (index = 0) => user.click(screen.getAllByRole('button', { name: 'Add Item' })[index]);

        it('holds at a field of a row the user added, beside a field the parent set', async () => {
          const ref = createFormRef<{ rows: Address[] }>();
          const { container } = render(
            <Parent<{ rows: Address[] }>
              ref={ref}
              schema={addresses}
              initial={{ rows: [] }}
              change={({ rows }) => ({ rows: rows.map((row) => withCity(row)) })}
            />,
          );
          await addItem();
          await user.type(input(container, 'root_rows_0_zip'), '98101');

          await user.click(changeButton());

          expect(input(container, 'root_rows_0_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true }] } });
        });

        it('holds at a field of an object the data had none of, beside a field the parent set', async () => {
          const ref = createFormRef<{ addr?: Address }>();
          const { container } = render(
            <Parent<{ addr?: Address }>
              ref={ref}
              schema={{ type: 'object', properties: { addr: address } }}
              defaultFormStateBehavior={{ emptyObjectFields: 'skipDefaults' }}
              initial={{}}
              change={(held) => ({ ...held, addr: withCity(held.addr) })}
            />,
          );
          await user.type(input(container, 'root_addr_zip'), '98101');

          await user.click(changeButton());

          expect(input(container, 'root_addr_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { zip: true } } });
        });

        it('holds at a field of an additional property the user added, beside a field the parent set', async () => {
          const ref = createFormRef<Record<string, Address>>();
          const { container } = render(
            <Parent<Record<string, Address>>
              ref={ref}
              schema={{ type: 'object', additionalProperties: address }}
              initial={{}}
              change={(held) => ({ ...held, newKey: withCity(held.newKey) })}
            />,
          );
          await addItem();
          await user.type(input(container, 'root_newKey_zip'), '98101');

          await user.click(changeButton());

          expect(input(container, 'root_newKey_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { newKey: { zip: true } } });
        });

        it('holds at a field of an item the user added to a root array, beside a field the parent set', async () => {
          const ref = createFormRef<Address[]>();
          const { container } = render(
            <Parent<Address[]>
              ref={ref}
              schema={{ type: 'array', items: address }}
              initial={[]}
              change={(held) => held.map((row) => withCity(row))}
            />,
          );
          await addItem();
          await user.type(input(container, 'root_0_zip'), '98101');

          await user.click(changeButton());

          expect(input(container, 'root_0_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: [{ zip: true }] });
        });

        it('holds at a field of an object the user switched a string to, beside a field the parent set', async () => {
          const ref = createFormRef<{ addr: string | Address }>();
          const { container } = render(
            <Parent<{ addr: string | Address }>
              ref={ref}
              schema={{ type: 'object', properties: { addr: textOrAddress } }}
              initial={{ addr: 'x' }}
              change={({ addr }) => ({ addr: typeof addr === 'string' ? addr : withCity(addr) })}
            />,
          );
          await user.selectOptions(screen.getByRole('combobox'), 'address');
          await user.type(input(container, 'root_addr_zip'), '98101');

          await user.click(changeButton());

          expect(input(container, 'root_addr_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { zip: true, phones: true } } });
        });

        it('holds at a field of a root object the user switched a string to, beside a field the parent set', async () => {
          const ref = createFormRef<string | Address>();
          const { container } = render(
            <Parent<string | Address>
              ref={ref}
              schema={textOrAddress}
              initial='x'
              change={(held) => (typeof held === 'string' ? held : withCity(held))}
            />,
          );
          await user.selectOptions(screen.getByRole('combobox'), 'address');
          await user.type(input(container, 'root_zip'), '98101');

          await user.click(changeButton());

          expect(input(container, 'root_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { zip: true, phones: true } });
        });

        it.each<[string, (row: Address) => Address, (true | undefined)[]]>([
          ['sets a field of the row', withCity, [true, true]],
          [
            'sets another item of that array',
            (row) => ({ ...row, phones: [row.phones?.[0], '555'] }),
            [true, undefined],
          ],
        ])(
          'holds at an item of an array in a row the user added, when the parent %s',
          async (_, changeRow, dirtyPhones) => {
            const ref = createFormRef<{ rows: Address[] }>();
            const { container } = render(
              <Parent<{ rows: Address[] }>
                ref={ref}
                schema={addresses}
                initial={{ rows: [] }}
                change={({ rows }) => ({ rows: rows.map(changeRow) })}
              />,
            );
            await addItem();
            await addItem();
            await addItem();
            await user.type(input(container, 'root_rows_0_phones_0'), '206');

            await user.click(changeButton());

            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ phones: dirtyPhones }] } });
          },
        );

        it('holds at each row the user added, when the parent sets a field of the last one', async () => {
          const ref = createFormRef<{ rows: Address[] }>();
          const { container } = render(
            <Parent<{ rows: Address[] }>
              ref={ref}
              schema={addresses}
              initial={{ rows: [] }}
              change={({ rows }) => ({ rows: [...rows.slice(0, -1), withCity(rows.at(-1))] })}
            />,
          );
          await addItem();
          await addItem(1);
          await user.type(input(container, 'root_rows_0_zip'), '98101');
          await user.type(input(container, 'root_rows_1_zip'), '98102');

          await user.click(changeButton());

          expect(input(container, 'root_rows_1_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true }, { zip: true }] } });
        });

        it('holds at a row the user added and left at its defaults, through each field the parent sets in it', async () => {
          const ref = createFormRef<{ rows: Address[] }>();
          const { container } = render(
            <Parent<{ rows: Address[] }>
              ref={ref}
              schema={{
                type: 'object',
                properties: {
                  rows: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: { zip: { type: 'string', default: '00000' }, city: { type: 'string' } },
                    },
                  },
                },
              }}
              initial={{ rows: [] }}
              change={({ rows }) => ({ rows: rows.map((row) => ({ ...row, city: `${row.city ?? ''}Seattle` })) })}
            />,
          );
          await addItem();
          await user.click(changeButton());

          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true }] } });

          await user.click(changeButton());

          expect(input(container, 'root_rows_0_city')).toHaveValue('SeattleSeattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true }] } });
        });
      });
    });
  });
});
