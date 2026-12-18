import { Profiler, StrictMode, useState } from 'react';
import { noop } from '@rjsf/utils';
import type { FieldTemplateProps, RJSFSchema, WidgetProps } from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import Form from '../src/index.ts';
import type { FormProps, FormRef } from '../src/index.ts';
import { createFormRef, fieldErrorsById, handleOf, input, submitForm } from './testUtils.tsx';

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
  it('keeps focus while typing after a field template is replaced', async () => {
    const FirstTemplate = ({ children }: FieldTemplateProps) => <div data-testid='first-template'>{children}</div>;
    const SecondTemplate = ({ children }: FieldTemplateProps) => <div data-testid='second-template'>{children}</div>;
    const { container, rerender } = render(
      <Parent<Pair> schema={pair} initial={{ a: '' }} uiSchema={{ a: { 'ui:FieldTemplate': FirstTemplate } }} />,
    );

    rerender(
      <Parent<Pair> schema={pair} initial={{ a: '' }} uiSchema={{ a: { 'ui:FieldTemplate': SecondTemplate } }} />,
    );
    const field = input(container, 'root_a');
    expect(screen.getByTestId('second-template')).toContainElement(field);
    await user.click(field);
    await user.type(field, 'xyz');

    expect(input(container, 'root_a')).toBe(field);
    expect(field).toHaveValue('xyz');
    expect(field).toHaveFocus();
  });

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

    it('holds at a field the parent computes in onChange and stores with the edit, beside the edited one', async () => {
      const ref = createFormRef<Pair>();
      const { container } = render(
        <Parent<Pair>
          ref={ref}
          schema={pair}
          initial={{ a: '', b: '' }}
          answer={(reported) => ({ ...reported, b: reported.a === '98101' ? 'Seattle' : '' })}
        />,
      );

      await user.type(input(container, 'root_a'), '98101');

      expect(input(container, 'root_b')).toHaveValue('Seattle');
      expect(handleOf(ref).getStatus().dirtyFields).toEqual({ a: true, b: true });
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

      // The followed baseline is put together from two settled values, and a conditional can leave it a field that the
      // data no longer holds and the form no longer shows, so nothing the user does ends the dirty state
      describe('under a conditional schema', () => {
        interface Gated {
          a?: string;
          b?: string;
          extra?: string;
        }

        it('holds at a field the parent brought in with its default, once an edit takes the field away again', async () => {
          const ref = createFormRef<Gated>();
          const { container } = render(
            <Parent<Gated>
              ref={ref}
              schema={{
                type: 'object',
                properties: { a: { type: 'string' }, b: { type: 'string' } },
                allOf: [
                  {
                    if: { properties: { a: { const: 'wx' }, b: { const: 'y' } }, required: ['a', 'b'] },
                    then: { properties: { extra: { type: 'string', default: 'D' } } },
                  },
                ],
              }}
              initial={{ a: 'w', b: '' }}
              change={(held) => ({ ...held, b: 'y' })}
            />,
          );
          await user.type(input(container, 'root_a'), 'x');

          await user.click(changeButton());

          expect(input(container, 'root_extra')).toHaveValue('D');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { a: true } });

          await user.type(input(container, 'root_a'), '{Backspace}');

          expect(container.querySelector('#root_extra')).toBeNull();
          expect(handleOf(ref).getFormData()).toEqual({ a: 'w', b: 'y' });
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { extra: true } });
        });

        it('holds at a field the user cleared, once the parent takes the field away', async () => {
          const ref = createFormRef<Gated>();
          const { container } = render(
            <Parent<Gated>
              ref={ref}
              schema={{
                type: 'object',
                properties: { a: { type: 'string', enum: ['shown', 'hidden'] }, b: { type: 'string' } },
                if: { properties: { a: { const: 'shown' } } },
                then: { properties: { extra: { type: 'string' } } },
              }}
              initial={{ a: 'shown', b: '', extra: 'E' }}
              change={(held) => ({ ...held, a: 'hidden' })}
            />,
          );
          await user.clear(input(container, 'root_extra'));
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { extra: true } });

          await user.click(changeButton());

          expect(container.querySelector('#root_extra')).toBeNull();
          expect(handleOf(ref).getFormData()).toEqual({ a: 'hidden', b: '' });
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { extra: true } });
        });
      });

      describe('at an object or array the baseline holds none of', () => {
        interface Address {
          zip?: string;
          city?: string;
          phones?: (string | undefined)[];
        }
        interface Addresses {
          note?: string;
          rows: Address[];
        }
        const address: RJSFSchema = {
          type: 'object',
          properties: {
            zip: { type: 'string' },
            city: { type: 'string' },
            phones: { type: 'array', items: { type: 'string' } },
          },
        };
        const addresses: RJSFSchema = {
          type: 'object',
          properties: { note: { type: 'string' }, rows: { type: 'array', items: address } },
        };
        const zipDefaulted: RJSFSchema = {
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
        };
        const textOrAddress: RJSFSchema = {
          oneOf: [
            { type: 'string', title: 'text' },
            { ...address, title: 'address' },
          ],
        };
        const withCity = (held?: Address): Address => ({ ...held, city: 'Seattle' });
        const addItem = (index = 0) => user.click(screen.getAllByRole('button', { name: 'Add Item' })[index]);
        const removeItem = (index = 0) => user.click(screen.getAllByRole('button', { name: 'Remove' })[index]);

        it('holds at a row the user added, the field the parent set in it included, until the user removes it', async () => {
          const ref = createFormRef<Addresses>();
          const { container } = render(
            <Parent<Addresses>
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
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true, city: true }] } });

          await removeItem();

          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        it('holds at an object the data had none of, the field the parent set in it included', async () => {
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
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { zip: true, city: true } } });
        });

        it('holds at an additional property the user added, the field the parent set in it included', async () => {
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
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { newKey: { zip: true, city: true } } });
        });

        it('holds at an item the user added to a root array, the field the parent set in it included', async () => {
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
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: [{ zip: true, city: true }] });
        });

        it('holds at an object the user switched a string to, the field the parent set in it included', async () => {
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
          expect(dirtyOf(ref)).toEqual({
            dirty: true,
            dirtyFields: { addr: { zip: true, city: true, phones: true } },
          });
        });

        it('holds at a root object the user switched a string to, the field the parent set in it included', async () => {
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
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { zip: true, city: true, phones: true } });
        });

        describe('where the user switched an object to another option', () => {
          interface Shape {
            kind?: string;
            x?: string;
            w?: string;
            y?: string;
            z?: string;
          }
          const shapeOf = (keyword: 'oneOf' | 'anyOf'): RJSFSchema => ({
            [keyword]: [
              { title: 'A', type: 'object', properties: { kind: { const: 'a' }, x: { type: 'string' } } },
              { title: 'B', type: 'object', properties: { kind: { const: 'b' }, y: { type: 'string' } } },
            ],
          });
          const holderOf = (shape: RJSFSchema): RJSFSchema => ({ type: 'object', properties: { addr: shape } });
          const withY = (held: Shape): Shape => ({ ...held, y: 'FOO' });
          const jsonCopy = <T,>(reported: T) => JSON.parse(JSON.stringify(reported)) as T;
          const pick = (option: string, index = 0) =>
            user.selectOptions(screen.getAllByRole('combobox')[index], option);
          function renderHolder(
            keyword: 'oneOf' | 'anyOf',
            change: (held: Shape) => Shape,
            answer?: Answer<{ addr: Shape }>,
          ) {
            const ref = createFormRef<{ addr: Shape }>();
            const { container } = render(
              <Parent<{ addr: Shape }>
                ref={ref}
                schema={holderOf(shapeOf(keyword))}
                initial={{ addr: { kind: 'a' } }}
                answer={answer}
                change={({ addr }) => ({ addr: change(addr) })}
              />,
            );
            return { ref, container };
          }

          it.each(['oneOf', 'anyOf'] as const)(
            'holds at an object the user switched to another %s option, the field the parent set in it included',
            async (keyword) => {
              const { ref, container } = renderHolder(keyword, withY);
              await pick('B');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { kind: true, y: true } } });

              await user.click(changeButton());

              expect(input(container, 'root_addr_y')).toHaveValue('FOO');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { kind: true, y: true } } });
            },
          );

          it.each(['oneOf', 'anyOf'] as const)(
            'holds at no field the parent set under the other %s option, once the user switches back',
            async (keyword) => {
              const { ref } = renderHolder(keyword, withY);
              await pick('B');
              await user.click(changeButton());

              await pick('A');

              expect(handleOf(ref).getFormData()).toEqual({ addr: { kind: 'a' } });
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true } } });
            },
          );

          it('holds at the switched object under a parent that stores JSON copies', async () => {
            const { ref } = renderHolder('oneOf', withY, jsonCopy);
            await pick('B');

            await user.click(changeButton());

            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { kind: true, y: true } } });

            await pick('A');

            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true } } });
          });

          it('follows the parent field by field once the user switched back to the option of the baseline', async () => {
            const { ref, container } = renderHolder('oneOf', (held) => ({ ...held, x: 'X' }));
            await pick('B');
            await pick('A');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true } } });

            await user.click(changeButton());

            expect(input(container, 'root_addr_x')).toHaveValue('X');
            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });

          it('follows the parent whole once its value keeps none of the switched object, as the next record', async () => {
            const { ref, container } = renderHolder('oneOf', () => ({ kind: 'a', x: 'next' }));
            await pick('B');
            await user.type(input(container, 'root_addr_y'), 'mine');

            await user.click(changeButton());

            expect(input(container, 'root_addr_x')).toHaveValue('next');
            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });

          it('follows the parent field by field in an option the user edited without switching', async () => {
            const ref = createFormRef<{ addr: Shape }>();
            const { container } = render(
              <Parent<{ addr: Shape }>
                ref={ref}
                schema={holderOf({
                  oneOf: [
                    {
                      title: 'A',
                      type: 'object',
                      properties: { kind: { const: 'a' }, x: { type: 'string' }, z: { type: 'string' } },
                    },
                    { title: 'B', type: 'object', properties: { kind: { const: 'b' }, y: { type: 'string' } } },
                  ],
                })}
                initial={{ addr: { kind: 'a' } }}
                change={({ addr }) => ({ addr: { ...addr, z: 'Z' } })}
              />,
            );
            await user.type(input(container, 'root_addr_x'), 'mine');

            await user.click(changeButton());

            expect(input(container, 'root_addr_z')).toHaveValue('Z');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true } } });
          });

          it('holds at the switched object where the next record is under its option and keeps the value naming it', async () => {
            const { ref, container } = renderHolder('oneOf', () => ({ kind: 'b', y: 'next' }));
            await pick('B');
            await user.type(input(container, 'root_addr_y'), 'mine');

            await user.click(changeButton());

            expect(input(container, 'root_addr_y')).toHaveValue('next');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { kind: true, y: true } } });
          });

          it('holds at a row the user switched to another option, and at none of the rows beside it', async () => {
            const ref = createFormRef<{ rows: Shape[] }>();
            render(
              <Parent<{ rows: Shape[] }>
                ref={ref}
                schema={{ type: 'object', properties: { rows: { type: 'array', items: shapeOf('oneOf') } } }}
                initial={{ rows: [{ kind: 'a' }, { kind: 'a' }] }}
                change={({ rows }) => ({
                  rows: rows.map((row) => (row.kind === 'b' ? withY(row) : { ...row, x: 'X' })),
                })}
              />,
            );
            await pick('B', 1);

            await user.click(changeButton());

            expect(handleOf(ref).getFormData()).toEqual({
              rows: [
                { kind: 'a', x: 'X' },
                { kind: 'b', y: 'FOO' },
              ],
            });
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [undefined, { kind: true, y: true }] } });

            await pick('A', 1);

            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [undefined, { x: true }] } });
          });

          it('holds at a root object the user switched to another option', async () => {
            const ref = createFormRef<Shape>();
            render(<Parent<Shape> ref={ref} schema={shapeOf('oneOf')} initial={{ kind: 'a' }} change={withY} />);
            await pick('B');

            await user.click(changeButton());

            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { kind: true, y: true } });

            await pick('A');

            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { x: true } });
          });

          it('holds at an object the user picked another option for, where its data names neither', async () => {
            const ref = createFormRef<{ addr: Shape }>();
            const { container } = render(
              <Parent<{ addr: Shape }>
                ref={ref}
                schema={holderOf({
                  oneOf: [
                    { title: 'A', type: 'object', properties: { x: { type: 'string' } } },
                    { title: 'B', type: 'object', properties: { y: { type: 'string' }, z: { type: 'string' } } },
                  ],
                })}
                initial={{ addr: { x: 'one' } }}
                change={({ addr }) => ({ addr: { ...addr, z: 'Z' } })}
              />,
            );
            await pick('B');
            await user.type(input(container, 'root_addr_y'), 'mine');

            await user.click(changeButton());

            expect(input(container, 'root_addr_z')).toHaveValue('Z');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true, y: true, z: true } } });

            await pick('A');

            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true } } });
          });

          describe('after a reset', () => {
            interface Holder {
              addr: Shape;
            }
            const withOwnField = (held: Shape): Shape => (held.kind === 'b' ? withY(held) : { ...held, x: 'X' });
            // Options the data doesn't tell apart, so the option a baseline is under is the one the form kept for it
            const unnamed: RJSFSchema = {
              oneOf: [
                { title: 'A', type: 'object', properties: { x: { type: 'string' }, w: { type: 'string' } } },
                { title: 'B', type: 'object', properties: { y: { type: 'string' }, z: { type: 'string' } } },
              ],
            };
            function renderUnnamed(change: (held: Shape) => Shape) {
              const ref = createFormRef<Holder>();
              const { container } = render(
                <Parent<Holder>
                  ref={ref}
                  schema={holderOf(unnamed)}
                  initial={{ addr: { x: 'one' } }}
                  change={({ addr }) => ({ addr: change(addr) })}
                />,
              );
              return { ref, container };
            }
            const resetToSaved = (form: FormRef<Holder>) => form.reset(jsonCopy(form.getFormData()));
            const shownOption = () => screen.getByRole('combobox');

            interface ResetCase {
              reset: (form: FormRef<Holder>) => void;
              shown: string;
              other: string;
              set: { id: string; value: string };
              back: object;
            }

            it.each<[string, ResetCase]>([
              [
                'reset()',
                {
                  reset: (form) => form.reset(),
                  shown: 'B',
                  other: 'A',
                  set: { id: 'root_addr_x', value: 'X' },
                  back: { y: true },
                },
              ],
              [
                'reset(saved) with the data under the option switched to',
                {
                  reset: resetToSaved,
                  shown: 'B',
                  other: 'A',
                  set: { id: 'root_addr_x', value: 'X' },
                  back: { y: true },
                },
              ],
              [
                'reset(saved) with the data under the option switched from',
                {
                  reset: (form) => form.reset({ addr: { kind: 'a' } }),
                  shown: 'A',
                  other: 'B',
                  set: { id: 'root_addr_y', value: 'FOO' },
                  back: { x: true },
                },
              ],
            ])(
              'holds at an object the user switched to another option after %s, the field the parent set in it included',
              async (_, { reset, shown, other, set, back }) => {
                const whole = { kind: true, x: true, y: true };
                const { ref, container } = renderHolder('oneOf', withOwnField);
                await pick('B');
                act(() => reset(handleOf(ref)));
                expect(shownOption()).toHaveDisplayValue(shown);
                await user.click(changeButton());
                expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
                await pick(other);
                expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: whole } });

                await user.click(changeButton());

                expect(input(container, set.id)).toHaveValue(set.value);
                expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: whole } });

                await pick(shown);

                expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: back } });
              },
            );

            it('holds at an object the user switched away from the option reset(saved) kept, where its data names neither', async () => {
              const { ref, container } = renderUnnamed((held) => ({ ...held, w: 'W' }));
              await pick('B');
              act(() => resetToSaved(handleOf(ref)));
              expect(shownOption()).toHaveDisplayValue('B');
              expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
              await pick('A');
              await user.type(input(container, 'root_addr_x'), 'mine');

              await user.click(changeButton());

              expect(input(container, 'root_addr_w')).toHaveValue('W');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true, w: true } } });

              await pick('B');

              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { y: true, z: true } } });
            });

            it('holds at an object the user switched away from the option reset() went back to, where its data names neither', async () => {
              const { ref, container } = renderUnnamed((held) => ({ ...held, w: 'W' }));
              await pick('B');
              act(() => resetToSaved(handleOf(ref)));
              await pick('A');
              act(() => handleOf(ref).reset());
              expect(shownOption()).toHaveDisplayValue('B');
              expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
              await pick('A');
              await user.type(input(container, 'root_addr_x'), 'mine');

              await user.click(changeButton());

              expect(input(container, 'root_addr_w')).toHaveValue('W');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { x: true, w: true } } });

              await pick('B');

              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { y: true, z: true } } });
            });

            it('follows the parent field by field once the user switched back to the option reset(saved) kept', async () => {
              const { ref, container } = renderUnnamed((held) => ({ ...held, z: 'Z' }));
              await pick('B');
              act(() => resetToSaved(handleOf(ref)));
              await pick('A');
              await pick('B');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { y: true, z: true } } });

              await user.click(changeButton());

              expect(input(container, 'root_addr_z')).toHaveValue('Z');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { addr: { y: true } } });
            });
          });
        });

        it.each<[string, (row: Address) => Address, object]>([
          ['sets a field of the row', withCity, { city: true, phones: [true, true] }],
          [
            'sets another item of that array',
            (row) => ({ ...row, phones: [row.phones?.[0], '555'] }),
            { phones: [true, true] },
          ],
          [
            'appends an item to that array',
            (row) => ({ ...row, phones: [...(row.phones ?? []), '555'] }),
            { phones: [true, true, true] },
          ],
        ])('holds at a row the user added with an array in it, when the parent %s', async (_, changeRow, dirtyRow) => {
          const ref = createFormRef<Addresses>();
          const { container } = render(
            <Parent<Addresses>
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

          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [dirtyRow] } });
        });

        it('holds at each row the user added, when the parent sets a field of the last one, until the user removes them', async () => {
          const ref = createFormRef<Addresses>();
          const { container } = render(
            <Parent<Addresses>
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
          expect(dirtyOf(ref)).toEqual({
            dirty: true,
            dirtyFields: { rows: [{ zip: true }, { zip: true, city: true }] },
          });

          await removeItem(1);

          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true }] } });

          await removeItem();

          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        it('holds at each row the user added, when the parent replaces the last one, until the user removes them', async () => {
          const ref = createFormRef<Addresses>();
          const { container } = render(
            <Parent<Addresses>
              ref={ref}
              schema={addresses}
              initial={{ note: '', rows: [] }}
              change={({ rows, ...held }) => ({ ...held, rows: [...rows.slice(0, -1), { zip: '98101-0000' }] })}
            />,
          );
          await addItem();
          await addItem(1);
          await user.type(input(container, 'root_rows_0_zip'), '98101');
          await user.type(input(container, 'root_rows_1_zip'), '98102');

          await user.click(changeButton());

          expect(input(container, 'root_rows_1_zip')).toHaveValue('98101-0000');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true }, { zip: true }] } });

          await removeItem(1);
          await removeItem();

          expect(handleOf(ref).getFormData()).toEqual({ note: '', rows: [] });
          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        it('holds at each string item the user added, when the parent changes the last one, until the user removes them', async () => {
          const ref = createFormRef<Order>();
          const { container } = render(
            <Parent<Order>
              ref={ref}
              schema={order}
              initial={{ rows: [] }}
              change={(held) => ({ ...held, rows: [held.rows?.[0], held.rows?.[1]?.toUpperCase()] })}
            />,
          );
          await addItem();
          await addItem();
          await user.type(input(container, 'root_rows_0'), 'x');
          await user.type(input(container, 'root_rows_1'), 'y');

          await user.click(changeButton());

          expect(input(container, 'root_rows_1')).toHaveValue('Y');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [true, true] } });

          await removeItem(1);
          await removeItem();

          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        it('holds at a row the user added, when the parent removes one of the fields the user filled in', async () => {
          const ref = createFormRef<Addresses>();
          const { container } = render(
            <Parent<Addresses>
              ref={ref}
              schema={addresses}
              initial={{ rows: [] }}
              change={({ rows }) => ({ rows: rows.map(({ zip }) => ({ zip })) })}
            />,
          );
          await addItem();
          await user.type(input(container, 'root_rows_0_zip'), '98101');
          await user.type(input(container, 'root_rows_0_city'), 'Tacoma');

          await user.click(changeButton());

          expect(input(container, 'root_rows_0_city')).toHaveValue('');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true }] } });
        });

        // A row left holding none of the user's values can't be told from the row another record holds there
        it('is not at a row the user added, once the parent removes the only field the user filled in', async () => {
          const ref = createFormRef<Addresses>();
          const { container } = render(
            <Parent<Addresses>
              ref={ref}
              schema={{
                type: 'object',
                properties: {
                  rows: { type: 'array', items: { type: 'object', properties: { zip: { type: 'string' } } } },
                },
              }}
              initial={{ rows: [] }}
              change={({ rows }) => ({ rows: rows.map(() => ({})) })}
            />,
          );
          await addItem();
          await user.type(input(container, 'root_rows_0_zip'), '98101');

          await user.click(changeButton());

          expect(input(container, 'root_rows_0_zip')).toHaveValue('');
          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        it('holds at a row the user added and left at its defaults, through each field the parent sets in it', async () => {
          const ref = createFormRef<Addresses>();
          const { container } = render(
            <Parent<Addresses>
              ref={ref}
              schema={zipDefaulted}
              initial={{ rows: [] }}
              change={({ rows }) => ({ rows: rows.map((row) => ({ ...row, city: `${row.city ?? ''}Seattle` })) })}
            />,
          );
          await addItem();
          await user.click(changeButton());

          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true, city: true }] } });

          await user.click(changeButton());

          expect(input(container, 'root_rows_0_city')).toHaveValue('SeattleSeattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true, city: true }] } });
        });

        it.each<[string, (rows: Address[]) => Address[], object[]]>([
          ['set a field of the row', (rows) => rows.map((row) => withCity(row)), [{ zip: true, city: true }]],
          [
            'set a field of a later row the user added',
            ([first, second]) => [first, withCity(second)],
            [{ zip: true }, { zip: true, city: true }],
          ],
          [
            'replaced a later row the user added',
            ([first]) => [first, { zip: '98101-0000' }],
            [{ zip: true }, { zip: true }],
          ],
        ])(
          'holds at a row the user added and left at its defaults, through a schema change after the parent %s',
          async (_, changeRows, dirtyRows) => {
            const ref = createFormRef<Addresses>();
            const form = (schema: RJSFSchema, formData: Addresses | undefined) => (
              <Form<Addresses> ref={ref} schema={schema} validator={validator} formData={formData} />
            );
            const { rerender } = render(form(zipDefaulted, { rows: [] }));
            await addItem();
            if (dirtyRows.length > 1) {
              await addItem();
            }
            const stored = handleOf(ref).getFormData();
            rerender(form(zipDefaulted, stored));
            const changed = { rows: changeRows(stored?.rows ?? []) };
            rerender(form(zipDefaulted, changed));

            rerender(form({ ...zipDefaulted, title: 'Addresses' }, changed));

            expect(screen.getByText('Addresses')).toBeInTheDocument();
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: dirtyRows } });
          },
        );

        describe('at a row the parent alone set a value in', () => {
          const relabelled = ({ rows }: Addresses): Addresses => ({
            rows: rows.map((row) => ({ ...row, city: row.city ? `${row.city}B` : 'A' })),
          });

          // The row holds no value the user entered, so once the parent's value keeps none of the values it held,
          // which are the parent's own, it reads as the row another record holds there
          it('is not at a row the user typed nothing into, once the parent changes the value it set there before', async () => {
            const ref = createFormRef<Addresses>();
            const { container } = render(
              <Parent<Addresses> ref={ref} schema={addresses} initial={{ rows: [] }} change={relabelled} />,
            );
            await addItem();
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [true] } });

            await user.click(changeButton());

            expect(input(container, 'root_rows_0_city')).toHaveValue('A');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ city: true }] } });

            await user.click(changeButton());

            expect(input(container, 'root_rows_0_city')).toHaveValue('AB');
            expect(handleOf(ref).getFormData()).toEqual({ rows: [{ city: 'AB' }] });
            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });

          it('is not at a row the user typed nothing into, once the parent updates the balance it keeps in each row', async () => {
            interface Ledger {
              rows: { amount?: number; balance?: number }[];
            }
            const ref = createFormRef<Ledger>();
            const { container } = render(
              <Parent<Ledger>
                ref={ref}
                schema={{
                  type: 'object',
                  properties: {
                    rows: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: { amount: { type: 'number' }, balance: { type: 'number' } },
                      },
                    },
                  },
                }}
                initial={{ rows: [{ amount: 5, balance: 5 }] }}
                change={({ rows }) => {
                  let balance = 0;
                  return {
                    rows: rows.map((row) => {
                      balance += row.amount ?? 0;
                      return { ...row, balance };
                    }),
                  };
                }}
              />,
            );
            await addItem();
            await user.click(changeButton());

            expect(input(container, 'root_rows_1_balance')).toHaveValue('5');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [undefined, { balance: true }] } });

            await user.type(input(container, 'root_rows_0_amount'), '0');
            await user.click(changeButton());

            expect(input(container, 'root_rows_1_balance')).toHaveValue('50');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ amount: true }, undefined] } });

            await user.type(input(container, 'root_rows_0_amount'), '{Backspace}');
            await user.click(changeButton());

            expect(handleOf(ref).getFormData()).toEqual({ rows: [{ amount: 5, balance: 5 }, { balance: 5 }] });
            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });

          it('holds at a row the user typed one value into, through each change the parent makes to the value it set there', async () => {
            const ref = createFormRef<Addresses>();
            const { container } = render(
              <Parent<Addresses> ref={ref} schema={addresses} initial={{ rows: [] }} change={relabelled} />,
            );
            await addItem();
            await user.type(input(container, 'root_rows_0_zip'), '98101');

            await user.click(changeButton());
            await user.click(changeButton());
            await user.click(changeButton());

            expect(input(container, 'root_rows_0_city')).toHaveValue('ABB');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true, city: true }] } });

            await removeItem();

            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });
        });

        it('holds at a row the user added inside a row the baseline holds, beside a field the parent set in that row', async () => {
          interface Contact {
            name?: string;
            email?: string;
          }
          interface Customers {
            rows: { zip?: string; contacts?: Contact[] }[];
          }
          const ref = createFormRef<Customers>();
          const { container } = render(
            <Parent<Customers>
              ref={ref}
              schema={{
                type: 'object',
                properties: {
                  rows: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        zip: { type: 'string' },
                        contacts: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: { name: { type: 'string' }, email: { type: 'string' } },
                          },
                        },
                      },
                    },
                  },
                },
              }}
              initial={{ rows: [{ zip: '98101', contacts: [] }] }}
              change={({ rows }) => ({
                rows: rows.map((row) => ({
                  zip: '98102',
                  contacts: row.contacts?.map((contact) => ({ ...contact, email: 'ann@example.com' })),
                })),
              })}
            />,
          );
          await addItem();
          await user.type(input(container, 'root_rows_0_contacts_0_name'), 'Ann');

          await user.click(changeButton());

          expect(input(container, 'root_rows_0_zip')).toHaveValue('98102');
          expect(dirtyOf(ref)).toEqual({
            dirty: true,
            dirtyFields: { rows: [{ contacts: [{ name: true, email: true }] }] },
          });

          await removeItem();

          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        describe('once the next record is passed', () => {
          function renderRecords(next: Addresses, change: (held: Addresses) => Addresses = () => next) {
            const ref = createFormRef<Addresses>();
            const { container } = render(
              <Parent<Addresses> ref={ref} schema={addresses} initial={{ note: 'one', rows: [] }} change={change} />,
            );
            return { ref, container };
          }

          it('is not at a row the user added and filled in, where the record holds a row of its own', async () => {
            const { ref, container } = renderRecords({ note: 'two', rows: [{ zip: '10001', city: 'New York' }] });
            await addItem();
            await user.type(input(container, 'root_rows_0_zip'), '98101');
            await user.type(input(container, 'root_rows_0_city'), 'Seattle');

            await user.click(changeButton());

            expect(input(container, 'root_rows_0_zip')).toHaveValue('10001');
            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });

          it('holds at a row the user added, where the record holds a row with a value the user entered', async () => {
            const { ref, container } = renderRecords({ note: 'two', rows: [{ zip: '98101', city: 'New York' }] });
            await addItem();
            await user.type(input(container, 'root_rows_0_zip'), '98101');
            await user.type(input(container, 'root_rows_0_city'), 'Seattle');

            await user.click(changeButton());

            expect(input(container, 'root_note')).toHaveValue('two');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true, city: true }] } });
          });

          it('holds at a row the user added and filled nothing of, where the record holds a row', async () => {
            const { ref, container } = renderRecords({ note: 'two', rows: [{ zip: '10001', city: 'New York' }] });
            await addItem();

            await user.click(changeButton());

            expect(input(container, 'root_note')).toHaveValue('two');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ zip: true, city: true }] } });
          });

          it('is not at a row the user added and the parent alone filled in, where the record holds a row of its own', async () => {
            const next: Addresses = { note: 'two', rows: [{ zip: '10001', city: 'New York' }] };
            const { ref, container } = renderRecords(next, (held) =>
              held.rows[0]?.city ? next : { ...held, rows: held.rows.map((row) => withCity(row)) },
            );
            await addItem();

            await user.click(changeButton());

            expect(input(container, 'root_rows_0_city')).toHaveValue('Seattle');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ city: true }] } });

            await user.click(changeButton());

            expect(input(container, 'root_rows_0_city')).toHaveValue('New York');
            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });
        });

        it('is not at a string item the user added, once the parent changes it', async () => {
          const ref = createFormRef<Order>();
          const { container } = render(
            <Parent<Order>
              ref={ref}
              schema={order}
              initial={{ rows: ['one'] }}
              change={(held) => ({ ...held, rows: held.rows?.map((row) => row?.toUpperCase()) })}
            />,
          );
          await addItem();
          await user.type(input(container, 'root_rows_1'), 'two');

          await user.click(changeButton());

          expect(input(container, 'root_rows_1')).toHaveValue('TWO');
          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });
      });

      describe('under a parent that stores a JSON copy of each edit, which leaves out a field the user cleared', () => {
        interface Place {
          zip?: string;
          city?: string;
        }
        interface Book {
          note?: string;
          home?: Place;
          rows?: Place[];
          extra?: Place;
          newKey?: Place;
        }
        const place: RJSFSchema = { type: 'object', properties: { zip: { type: 'string' }, city: { type: 'string' } } };
        const book: RJSFSchema = {
          type: 'object',
          properties: { note: { type: 'string' }, home: place, rows: { type: 'array', items: place } },
          additionalProperties: place,
        };
        const one: Place = { zip: '98101', city: 'Tacoma' };
        const withNote = (held: Book): Book => ({ ...held, note: 'n' });
        const inSeattle = (held?: Place): Place => ({ ...held, city: 'Seattle' });
        const addButtons = () => screen.getAllByRole('button', { name: 'Add Item' });
        function renderBook(initial: Book, change: (held: Book) => Book) {
          const ref = createFormRef<Book>();
          const { container } = render(
            <Parent<Book>
              ref={ref}
              schema={book}
              initial={initial}
              answer={(reported) => JSON.parse(JSON.stringify(reported)) as Book}
              change={change}
            />,
          );
          return { ref, container };
        }

        it.each<[string, string, Book, string, (held: Book) => Book, object]>([
          ['a row', 'a field outside it', { rows: [one] }, 'root_rows_0_zip', withNote, { rows: [{ zip: true }] }],
          [
            'a row',
            'another field of it',
            { rows: [one] },
            'root_rows_0_zip',
            (held) => ({ ...held, rows: held.rows?.map((row) => inSeattle(row)) }),
            { rows: [{ zip: true }] },
          ],
          ['an object', 'a field outside it', { home: one }, 'root_home_zip', withNote, { home: { zip: true } }],
          [
            'an object',
            'another field of it',
            { home: one },
            'root_home_zip',
            (held) => ({ ...held, home: inSeattle(held.home) }),
            { home: { zip: true } },
          ],
          [
            'an additional property',
            'a field outside it',
            { extra: one },
            'root_extra_zip',
            withNote,
            { extra: { zip: true } },
          ],
          [
            'an additional property',
            'another field of it',
            { extra: one },
            'root_extra_zip',
            (held) => ({ ...held, extra: inSeattle(held.extra) }),
            { extra: { zip: true } },
          ],
        ])(
          'holds at a field the user cleared in %s, when the parent sets %s',
          async (_, __, initial, cleared, change, dirtyFields) => {
            const { ref, container } = renderBook(initial, change);
            await user.clear(input(container, cleared));

            await user.click(changeButton());

            expect(input(container, cleared)).toHaveValue('');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields });
          },
        );

        it('holds at a row the user added and cleared a field of, until the user removes it', async () => {
          const { ref, container } = renderBook({ note: '', rows: [] }, withNote);
          await user.click(addButtons()[0]);
          await user.type(input(container, 'root_rows_0_zip'), '9');
          await user.clear(input(container, 'root_rows_0_zip'));

          await user.click(changeButton());

          expect(input(container, 'root_note')).toHaveValue('n');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [true] } });

          await user.click(screen.getByRole('button', { name: 'Remove' }));

          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        it('holds at an additional property the user added and cleared a field of', async () => {
          const { ref, container } = renderBook({ note: '' }, withNote);
          await user.click(addButtons()[1]);
          await user.type(input(container, 'root_newKey_zip'), '9');
          await user.clear(input(container, 'root_newKey_zip'));

          await user.click(changeButton());

          expect(input(container, 'root_note')).toHaveValue('n');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { newKey: true } });
        });

        it('holds at a row the user added and cleared a field of, when the parent sets a field of a later one', async () => {
          const { ref, container } = renderBook({ rows: [] }, (held) => ({
            ...held,
            rows: held.rows?.map((row, index) => (index === 1 ? inSeattle(row) : row)),
          }));
          await user.click(addButtons()[0]);
          await user.click(addButtons()[0]);
          await user.type(input(container, 'root_rows_0_zip'), '9');
          await user.clear(input(container, 'root_rows_0_zip'));
          await user.type(input(container, 'root_rows_1_zip'), '98102');

          await user.click(changeButton());

          expect(input(container, 'root_rows_1_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [true, { zip: true, city: true }] } });
        });

        it('holds at a row the user added and cleared a field of, when the parent sets another field of it', async () => {
          const { ref, container } = renderBook({ rows: [] }, (held) => ({
            ...held,
            rows: held.rows?.map((row) => inSeattle(row)),
          }));
          await user.click(addButtons()[0]);
          await user.type(input(container, 'root_rows_0_zip'), '9');
          await user.clear(input(container, 'root_rows_0_zip'));

          await user.click(changeButton());

          expect(input(container, 'root_rows_0_city')).toHaveValue('Seattle');
          expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { rows: [{ city: true }] } });

          await user.click(screen.getByRole('button', { name: 'Remove' }));

          expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
        });

        describe('at a field with a default, which is filled in again where the copy leaves the field out', () => {
          const defaulted: RJSFSchema = {
            type: 'object',
            properties: { zip: { type: 'string', default: '00000' }, city: { type: 'string' } },
          };
          const defaultedBook: RJSFSchema = {
            type: 'object',
            properties: { note: { type: 'string' }, home: defaulted, rows: { type: 'array', items: defaulted } },
          };
          const jsonCopy = <T,>(reported: T) => JSON.parse(JSON.stringify(reported)) as T;
          function renderDefaulted<T>(schema: RJSFSchema, initial: T, change: (held: T) => T, answer?: Answer<T>) {
            const ref = createFormRef<T>();
            const { container } = render(
              <Parent<T> ref={ref} schema={schema} initial={initial} answer={answer ?? jsonCopy} change={change} />,
            );
            return { ref, container };
          }

          it('holds at the field the user cleared, when the parent sets another field', async () => {
            const { ref, container } = renderDefaulted<Place>(defaulted, { zip: '98101', city: '' }, inSeattle);
            await user.clear(input(container, 'root_zip'));
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { zip: true } });

            await user.click(changeButton());

            expect(input(container, 'root_zip')).toHaveValue('00000');
            expect(input(container, 'root_city')).toHaveValue('Seattle');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { zip: true } });
          });

          it.each<[string, string, Book, string, (held: Book) => Book, object]>([
            ['a row', 'a field outside it', { rows: [one] }, 'root_rows_0_zip', withNote, { rows: [{ zip: true }] }],
            [
              'a row',
              'another field of it',
              { rows: [one] },
              'root_rows_0_zip',
              (held) => ({ ...held, rows: held.rows?.map((row) => inSeattle(row)) }),
              { rows: [{ zip: true }] },
            ],
            ['an object', 'a field outside it', { home: one }, 'root_home_zip', withNote, { home: { zip: true } }],
            [
              'an object',
              'another field of it',
              { home: one },
              'root_home_zip',
              (held) => ({ ...held, home: inSeattle(held.home) }),
              { home: { zip: true } },
            ],
          ])(
            'holds at the field the user cleared in %s, when the parent sets %s',
            async (_, __, initial, cleared, change, dirtyFields) => {
              const { ref, container } = renderDefaulted<Book>(defaultedBook, initial, change);
              await user.clear(input(container, cleared));

              await user.click(changeButton());

              expect(input(container, cleared)).toHaveValue('00000');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields });
            },
          );

          it.each<[string, (held: Book) => Book, object]>([
            ['a field outside it', withNote, { rows: [{ zip: true }] }],
            [
              'another field of it',
              (held) => ({ ...held, rows: held.rows?.map((row) => inSeattle(row)) }),
              { rows: [{ zip: true, city: true }] },
            ],
          ])(
            'holds at a row the user added and cleared the field of, when the parent sets %s, until the user removes it',
            async (_, change, dirtyFields) => {
              const { ref, container } = renderDefaulted<Book>(defaultedBook, { rows: [] }, change);
              await user.click(addButtons()[0]);
              await user.clear(input(container, 'root_rows_0_zip'));

              await user.click(changeButton());

              expect(input(container, 'root_rows_0_zip')).toHaveValue('00000');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields });

              await user.click(screen.getByRole('button', { name: 'Remove' }));

              expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
            },
          );

          it.each([
            ['its default', '00000'],
            ['another value', '12345'],
          ])('is not at the field the user cleared, once the parent sets it to %s', async (_, zip) => {
            const { ref, container } = renderDefaulted<Place>(defaulted, { zip: '98101', city: '' }, (held) => ({
              ...held,
              zip,
            }));
            await user.clear(input(container, 'root_zip'));

            await user.click(changeButton());

            expect(input(container, 'root_zip')).toHaveValue(zip);
            expect(dirtyOf(ref)).toEqual({ dirty: false, dirtyFields: {} });
          });

          it('holds at the field the user cleared, which stays cleared, under a parent that stores the data as reported', async () => {
            const { ref, container } = renderDefaulted<Place>(defaulted, { zip: '98101', city: '' }, inSeattle, accept);
            await user.clear(input(container, 'root_zip'));

            await user.click(changeButton());

            expect(input(container, 'root_zip')).toHaveValue('');
            expect(input(container, 'root_city')).toHaveValue('Seattle');
            expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { zip: true } });
          });

          it.each<[string, RJSFSchema, string]>([
            ['with a default', defaulted, '00000'],
            ['without one', place, ''],
          ])(
            'holds at the field the user cleared, %s, when the next record leaves the field out',
            async (_, schema, shown) => {
              const { ref, container } = renderDefaulted<Place>(schema, { zip: '98101', city: 'Tacoma' }, () => ({
                city: 'New York',
              }));
              await user.clear(input(container, 'root_zip'));

              await user.click(changeButton());

              expect(input(container, 'root_zip')).toHaveValue(shown);
              expect(input(container, 'root_city')).toHaveValue('New York');
              expect(dirtyOf(ref)).toEqual({ dirty: true, dirtyFields: { zip: true } });
            },
          );
        });
      });
    });
  });
});

describe('a value the parent passes is held as passed (#6151)', () => {
  interface Kinded {
    kind?: string;
    name?: string;
    onlyForA?: string;
  }
  type Stamped = Kinded & { stamp?: number };
  const branched: RJSFSchema = {
    type: 'object',
    properties: { kind: { title: 'Kind', enum: ['A', 'B'] }, name: { type: 'string', title: 'Name' } },
    allOf: [
      {
        if: { properties: { kind: { const: 'A' } } },
        then: { properties: { onlyForA: { type: 'string', title: 'Only A' } } },
      },
    ],
  };

  it('keeps the key of the branch a passed value switches away from, through the edits after it', async () => {
    const reported: Kinded[] = [];
    render(
      <Parent<Kinded>
        schema={branched}
        initial={{ kind: 'A', onlyForA: 'v' }}
        reported={reported}
        change={(held) => ({ ...held, kind: 'B' })}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'change' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'x');

    expect(reported.at(-1)).toEqual({ kind: 'B', name: 'x', onlyForA: 'v' });
  });

  it('sanitizes a value passed with a new schema in the same render for the schema change alone', () => {
    const ref = createFormRef<Record<string, unknown>>();
    const wide: RJSFSchema = { type: 'object', properties: { color: { enum: ['a', 'b'] }, n: { type: 'string' } } };
    const narrow: RJSFSchema = { type: 'object', properties: { color: { enum: ['a'] }, n: { type: 'string' } } };
    const { rerender } = render(<Form ref={ref} schema={wide} validator={validator} formData={{ color: 'a' }} />);

    rerender(<Form ref={ref} schema={narrow} validator={validator} formData={{ color: 'b', n: 'x' }} />);

    expect(handleOf(ref).getFormData()).toEqual({ color: 'a', n: 'x' });
  });

  const titled: RJSFSchema = { ...branched, title: 'Titled' };
  // Each changes a prop that transforms the data, so the form sanitizes the passed value for it, and none of them
  // decides whether `onlyForA` belongs
  it.each<[string, Partial<FormProps<Kinded>>, Partial<FormProps<Kinded>>, Kinded?]>([
    ['an unrelated schema change', {}, { schema: titled }],
    ['a ui:emptyValue change', {}, { uiSchema: { name: { 'ui:emptyValue': 'none' } } }, { name: 'none' }],
    [
      'a defaultFormStateBehavior change',
      {},
      { defaultFormStateBehavior: { mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' } },
    ],
    ['an additionalPropertiesWhenAbsent change', {}, { additionalPropertiesWhenAbsent: 'allow' }],
    ['an unrelated schema change on a disabled form', { disabled: true }, { disabled: true, schema: titled }],
    ['an unrelated schema change on a read-only form', { readonly: true }, { readonly: true, schema: titled }],
  ])('keeps the left branch of a value passed with %s in the same render', (_, before, after, filled) => {
    const ref = createFormRef<Kinded>();
    const { rerender } = render(
      <Form<Kinded>
        ref={ref}
        schema={branched}
        validator={validator}
        formData={{ kind: 'A', onlyForA: 'v' }}
        {...before}
      />,
    );

    rerender(
      <Form<Kinded>
        ref={ref}
        schema={branched}
        validator={validator}
        formData={{ kind: 'B', onlyForA: 'v' }}
        {...after}
      />,
    );

    expect(handleOf(ref).getFormData()).toEqual({ kind: 'B', onlyForA: 'v', ...filled });
  });

  it('judges only the clears of a disabled form when a value is passed with a new schema in the same render', () => {
    const ref = createFormRef<Record<string, unknown>>();
    const wide: RJSFSchema = { type: 'object', properties: { color: { enum: ['a', 'b'] }, n: { type: 'string' } } };
    const narrow: RJSFSchema = { type: 'object', properties: { color: { enum: ['a'] }, n: { type: 'string' } } };
    const { rerender } = render(
      <Form ref={ref} schema={wide} validator={validator} formData={{ color: 'a' }} disabled />,
    );

    rerender(<Form ref={ref} schema={narrow} validator={validator} formData={{ color: 'b', n: 'x' }} disabled />);

    expect(handleOf(ref).getFormData()).toEqual({ color: 'b', n: 'x' });
  });

  it('keeps a key a default leaves out of the branch it picks, whether or not an unrelated schema change comes along', () => {
    const ref = createFormRef<Record<string, unknown>>();
    const defaulted: RJSFSchema = {
      type: 'object',
      properties: { kind: { enum: ['A', 'B'], default: 'A' } },
      if: { required: ['kind'], properties: { kind: { const: 'A' } } },
      then: { properties: { a: { type: 'string' } } },
      else: { properties: { b: { type: 'string' } } },
    };
    const { rerender } = render(<Form ref={ref} schema={defaulted} validator={validator} formData={{ kind: 'B' }} />);

    rerender(<Form ref={ref} schema={defaulted} validator={validator} formData={{ b: 'v' }} />);
    const alone = handleOf(ref).getFormData();
    rerender(<Form ref={ref} schema={defaulted} validator={validator} formData={{ kind: 'B' }} />);
    rerender(<Form ref={ref} schema={{ ...defaulted, title: 'Titled' }} validator={validator} formData={{ b: 'v' }} />);

    expect(alone).toEqual({ kind: 'A', b: 'v' });
    expect(handleOf(ref).getFormData()).toEqual(alone);
  });

  it('shows no live error for a passed value that derives to the data held, in a render a prop that transforms the data changes in', () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['r'],
      properties: { a: { type: 'string', default: 'x' }, r: { type: 'string' } },
    };
    interface WithRequired {
      a?: string;
      r?: string;
    }
    const { container, rerender } = render(
      <Form<WithRequired> schema={schema} validator={validator} liveValidate='onChange' formData={{ a: 'x' }} />,
    );

    rerender(
      <Form<WithRequired>
        schema={schema}
        validator={validator}
        liveValidate='onChange'
        formData={{}}
        uiSchema={{ a: { 'ui:emptyValue': 'z' } }}
      />,
    );

    expect(fieldErrorsById(container)).toEqual({});
  });

  it('shows no live error for a passed value the props before fill otherwise than the current ones, when it derives to the data held', () => {
    const schema: RJSFSchema = {
      type: 'object',
      required: ['n'],
      properties: { a: { type: 'string' }, n: { type: 'string' } },
    };
    interface WithRequired {
      a?: string;
      n?: string;
    }
    const { container, rerender } = render(
      <Form<WithRequired>
        schema={schema}
        validator={validator}
        liveValidate='onChange'
        formData={{ a: 'z' }}
        uiSchema={{ a: { 'ui:emptyValue': 'y' } }}
      />,
    );

    rerender(
      <Form<WithRequired>
        schema={schema}
        validator={validator}
        liveValidate='onChange'
        formData={{}}
        uiSchema={{ a: { 'ui:emptyValue': 'z' } }}
      />,
    );

    expect(fieldErrorsById(container)).toEqual({});
  });

  it.each<[string, (reported: Record<string, unknown>) => Record<string, unknown>]>([
    ['as reported', (reported) => reported],
    ['with a key of its own added', (reported) => ({ ...reported, stamp: 1 })],
  ])(
    'judges a value passed with a defaultFormStateBehavior change under the clears the behaviour before kept: %s',
    async (_, pass) => {
      const ref = createFormRef<Record<string, unknown>>();
      const schema: RJSFSchema = {
        type: 'object',
        properties: { n: { type: 'string' }, a: { type: 'string', title: 'A', default: 'x' } },
        if: { required: ['a'], properties: { a: { const: 'x' } } },
        then: { properties: { p: { type: 'string' } } },
        else: { properties: { q: { type: 'string' } } },
      };
      const reported: Record<string, unknown>[] = [];
      const behavior: FormProps['defaultFormStateBehavior'] = {
        mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined',
      };
      const { rerender } = render(
        <Form
          ref={ref}
          schema={schema}
          validator={validator}
          formData={{ a: 'w', p: 'P', q: 'Q', n: 'N' }}
          defaultFormStateBehavior={behavior}
          onChange={(event) => reported.push(event.formData)}
        />,
      );
      await user.clear(screen.getByRole('textbox', { name: 'A' }));
      const passed = pass(reported.at(-1) ?? {});

      rerender(
        <Form ref={ref} schema={schema} validator={validator} formData={passed} defaultFormStateBehavior={{}} />,
      );

      expect(handleOf(ref).getFormData()).toEqual({ ...passed, p: 'P', q: 'Q', n: 'N' });
    },
  );

  // A schema built from the data the parent holds changes in the render that passes the edit back, so the data must
  // come out the same whether the parent stores the reported value as it is or a copy with a key of its own added
  it.each<[string, Answer<Stamped>, Stamped]>([
    ['as reported', accept, { kind: 'B' }],
    ['with a key of its own added', (reported) => ({ ...reported, stamp: 1 }), { kind: 'B', stamp: 1 }],
  ])(
    'drops a field a schema built from the data leaves out, whatever the parent stores: %s',
    async (_, answer, expected) => {
      const ref = createFormRef<Stamped>();
      const schemaFor = (kind?: string): RJSFSchema => ({
        type: 'object',
        properties: {
          kind: { title: 'Kind', enum: ['A', 'B'] },
          ...(kind === 'A' && { onlyForA: { type: 'string', title: 'Only A' } }),
        },
      });
      function DataSchemaParent() {
        const [value, setValue] = useState<Stamped>({ kind: 'A', onlyForA: 'v' });
        return (
          <Form<Stamped>
            ref={ref}
            schema={schemaFor(value.kind)}
            validator={validator}
            formData={value}
            onChange={(event) => setValue((held) => answer(event.formData ?? {}, held))}
          />
        );
      }
      render(<DataSchemaParent />);

      await user.selectOptions(screen.getByRole('combobox', { name: 'Kind' }), 'B');

      expect(handleOf(ref).getFormData()).toEqual(expected);
    },
  );

  it('still sanitizes the data it holds when the schema changes under the value passed before', () => {
    const ref = createFormRef<Record<string, unknown>>();
    const wide: RJSFSchema = { type: 'object', properties: { color: { enum: ['a', 'b'] } } };
    const narrow: RJSFSchema = { type: 'object', properties: { color: { enum: ['a'] } } };
    const passed = { color: 'b' };
    const { rerender } = render(<Form ref={ref} schema={wide} validator={validator} formData={passed} />);

    rerender(<Form ref={ref} schema={narrow} validator={validator} formData={passed} />);

    expect(handleOf(ref).getFormData()).toEqual({ color: 'a' });
  });
});
