import { transformSource } from '../src/v7/index.ts';

const utils = (...names: string[]) => `import { ${names.join(', ')} } from '@rjsf/utils';\n`;
const CORE = "import Form from '@rjsf/core';\n";

/** A field's `onChange` given errors is reported so */
const RAISED = 'flagged field-raised-errors-kept-apart-from-validator-errors';

/** Runs field-path on a file, and checks that a second run changes nothing and fixes nothing */
function fix(source: string, file = 'App.tsx') {
  const result = transformSource(source, { file, only: ['field-path'] });
  const again = transformSource(result.output, { file, only: ['field-path'] });
  expect(again.output).toBe(result.output);
  expect(again.entries.filter(({ status }) => status === 'fixed')).toEqual([]);
  return { output: result.output, entries: result.entries.map(({ slug, status }) => `${status} ${slug}`) };
}

const SLUG = 'fieldpathid-prop-is-fieldpath-and-id';

describe('field-path', () => {
  describe('a field, which gets id and fieldPath', () => {
    it.each([
      [
        'a destructured parameter typed FieldProps',
        `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return <input id={fieldPathId.$id} onChange={(e) => onChange(e.target.value, fieldPathId.path)} />;\n}\n`,
        `${utils('FieldProps')}function F({ id, fieldPath, onChange }: FieldProps) {\n  return <input id={id} onChange={(e) => onChange(e.target.value, fieldPath)} />;\n}\n`,
      ],
      [
        'props read through a member',
        `${utils('FieldProps')}const F = (props: FieldProps) => props.onChange(1, props.fieldPathId.path, undefined, props.fieldPathId.$id);\n`,
        `${utils('FieldProps')}const F = (props: FieldProps) => props.onChange(1, props.fieldPath, undefined, props.id);\n`,
      ],
      [
        'a parameter typed through a namespace import',
        `import * as U from '@rjsf/utils';\nfunction F({ fieldPathId }: U.FieldProps) {\n  return <input id={fieldPathId.$id} />;\n}\n`,
        `import * as U from '@rjsf/utils';\nfunction F({ id }: U.FieldProps) {\n  return <input id={id} />;\n}\n`,
      ],
      [
        'a parameter typed from a deep path',
        `import type { FieldProps } from '@rjsf/utils/lib/types';\nfunction F({ fieldPathId }: FieldProps) {\n  return <input id={fieldPathId.$id} />;\n}\n`,
        `import type { FieldProps } from '@rjsf/utils/lib/types';\nfunction F({ id }: FieldProps) {\n  return <input id={id} />;\n}\n`,
      ],
      [
        'a variable typed Field',
        `${utils('Field')}const F: Field = ({ fieldPathId }) => <i>{fieldPathId.path.join('.')}</i>;\n`,
        `${utils('Field', 'fieldPathToList')}const F: Field = ({ fieldPath }) => <i>{fieldPathToList(fieldPath).join('.')}</i>;\n`,
      ],
      [
        'a class over FieldTemplateProps',
        `${utils('FieldTemplateProps')}import { Component } from 'react';\nclass T extends Component<FieldTemplateProps> {\n  render() {\n    return <label htmlFor={this.props.fieldPathId.$id}>{this.props.fieldPathId.path.join('.')}</label>;\n  }\n}\n`,
        `${utils('fieldPathToList', 'FieldTemplateProps')}import { Component } from 'react';\nclass T extends Component<FieldTemplateProps> {\n  render() {\n    return <label htmlFor={this.props.id}>{fieldPathToList(this.props.fieldPath).join('.')}</label>;\n  }\n}\n`,
      ],
      [
        'an untyped function registered under fields',
        `${CORE}function F({ fieldPathId, onChange }) {\n  return <i onClick={() => onChange(1, fieldPathId.path)} />;\n}\n<Form fields={{ f: F }} />;\n`,
        `${CORE}function F({ fieldPath, onChange }) {\n  return <i onClick={() => onChange(1, fieldPath)} />;\n}\n<Form fields={{ f: F }} />;\n`,
      ],
      [
        'an untyped FieldTemplate in a theme object',
        `${CORE}const T = (props) => props.onChange(1, props.fieldPathId.path);\nconst theme = { templates: { FieldTemplate: T } };\n`,
        `${CORE}const T = (props) => props.onChange(1, props.fieldPath);\nconst theme = { templates: { FieldTemplate: T } };\n`,
      ],
    ])('rewrites %s', (_, before, after) => {
      const { output, entries } = fix(before);
      expect(output).toBe(after);
      expect(entries.every((entry) => entry === `fixed ${SLUG}`)).toBe(true);
    });
  });

  describe('a template, which gets id alone', () => {
    it('rewrites $id and an id helper, and flags .path', () => {
      const source = `${utils('ObjectFieldTemplateProps', 'titleId')}function T({ fieldPathId }: ObjectFieldTemplateProps) {\n  return <h2 id={titleId(fieldPathId)}>{fieldPathId.path}</h2>;\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it('rewrites a template typed ArrayFieldTitleProps', () => {
      const { output } = fix(
        `${utils('ArrayFieldTitleProps', 'titleId')}const T = ({ fieldPathId, title }: ArrayFieldTitleProps) => <h2 id={titleId(fieldPathId)}>{title}</h2>;\n`,
      );
      expect(output).toBe(
        `${utils('ArrayFieldTitleProps', 'titleId')}const T = ({ id, title }: ArrayFieldTitleProps) => <h2 id={titleId(id)}>{title}</h2>;\n`,
      );
    });
  });

  it('rewrites $id by shape in a component it can’t place, and flags .path there', () => {
    const before = `${utils('titleId')}const T = (props) => <h2 id={props.fieldPathId.$id}>{props.fieldPathId.path}</h2>;\n`;
    const { output, entries } = fix(before);
    expect(output).toBe(`${utils('titleId')}const T = (props) => <h2 id={props.id}>{props.fieldPathId.path}</h2>;\n`);
    expect(entries).toEqual([`fixed ${SLUG}`, `flagged ${SLUG}`]);
  });

  it.each([
    ['.name', 'const { fieldPathId } = props;\nconst n = fieldPathId.name;'],
    ['a whole fieldPathId passed on', 'const { fieldPathId } = props;\nconst c = <Child fieldPathId={fieldPathId} />;'],
    ['a shorthand property', 'const { fieldPathId } = props;\nconst c = { fieldPathId };'],
    ['a renamed binding', 'const { fieldPathId: f } = props;\nconst c = f.$id;'],
    ['an id already in scope', 'const id = 1;\nconst { fieldPathId } = props;\nconst c = fieldPathId.$id;'],
    ['an unread fieldPathId beside an id in scope', 'const id = 1;\nconst { fieldPathId } = props;'],
  ])('flags %s, leaving the binding as it is', (_, code) => {
    const source = `${utils('titleId')}${code}\n`;
    const { output, entries } = fix(source);
    expect(output).toBe(source);
    expect(entries).toEqual([`flagged ${SLUG}`]);
  });

  it.each([
    ['a Form handler', `${CORE}<Form onSubmit={(e) => focus(e.fieldPathId.$id)} />;\n`],
    ['a destructured Form handler', `${CORE}<Form onChange={({ fieldPathId }) => log(fieldPathId)} />;\n`],
    [
      'a value typed IChangeEvent',
      `${CORE}import type { IChangeEvent } from '@rjsf/core';\nconst f = (e: IChangeEvent) => e.fieldPathId.$id;\n`,
    ],
    [
      'a handler held in a name',
      `${CORE}const onSubmit = useCallback((e) => focus(e.fieldPathId.$id), []);\n<Form onSubmit={onSubmit} />;\n`,
    ],
  ])('flags fieldPathId read from the event of %s', (_, source) => {
    expect(fix(source)).toEqual({ output: source, entries: ['flagged change-event-has-no-fieldpathid'] });
  });

  it.each([
    ['read through', 'const s = formRef.current.state.fieldPathId.$id;'],
    ['destructured from', 'const { fieldPathId } = formRef.current.state;\nuse(fieldPathId.$id);'],
    ['read through a cast of', 'const s = (formRef.current!.state as FormState).fieldPathId.$id;'],
  ])('leaves a Form ref’s state %s to form-props, so the read gets one entry', (_, code) => {
    const source = `${CORE}${code}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [] });
    expect(
      transformSource(source, { file: 'App.tsx' }).entries.map(({ transform, slug }) => `${transform} ${slug}`),
    ).toEqual(['form-props form-ref-is-a-formref-handle']);
  });

  it.each([
    ['a destructured fieldPathId', `function F({ fieldPathId }: FieldProps) {\n  fieldPathId.$id = 'x';\n}\n`],
    ['props', `function F(props: FieldProps) {\n  props.fieldPathId.$id = 'x';\n}\n`],
    ['props, incremented', `function F(props: FieldProps) {\n  props.fieldPathId.$id++;\n}\n`],
    ['props, deleted', `function F(props: FieldProps) {\n  delete props.fieldPathId.$id;\n}\n`],
  ])('flags $id assigned to on %s, which would assign to the id prop', (_, code) => {
    const source = `${utils('FieldProps')}${code}`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('destructures id in place of a fieldPathId it never reads', () => {
    const { output } = fix(`${utils('FieldProps')}const F = ({ fieldPathId, schema }: FieldProps) => schema;\n`);
    expect(output).toBe(`${utils('FieldProps')}const F = ({ id, schema }: FieldProps) => schema;\n`);
  });

  it('flags a fieldPathId two blocks of one function declare, whose reads it can’t place', () => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  if (a) {\n    const { fieldPathId } = props;\n    use(fieldPathId.$id);\n  } else {\n    const { fieldPathId } = props;\n    use(fieldPathId.$id);\n  }\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: Array(2).fill(`flagged ${SLUG}`) });
  });

  it.each([
    ['a method', 'handleSubmit(e) {\n    focus(e.fieldPathId.$id);\n  }', 'this.handleSubmit'],
    ['an arrow property', 'handleSubmit = (e) => focus(e.fieldPathId.$id);', 'this.handleSubmit'],
    ['a bound method', 'handleSubmit(e) {\n    focus(e.fieldPathId.$id);\n  }', 'this.handleSubmit.bind(this)'],
  ])('flags fieldPathId read from the event in %s of the class passed to Form', (_, member, handler) => {
    const source = `${CORE}class App {\n  ${member}\n  render() {\n    return <Form onSubmit={${handler}} />;\n  }\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: ['flagged change-event-has-no-fieldpathid'] });
  });

  it('flags a class’s own this.state.fieldPathId, which is neither props nor a Form’s state', () => {
    const source = `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  render() {\n    return this.state.fieldPathId.$id;\n  }\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('removes childFieldPathId', () => {
    const { output, entries } = fix(`${CORE}const c = <ObjectField {...props} childFieldPathId={child} />;\n`);
    expect(output).toBe(`${CORE}const c = <ObjectField {...props} />;\n`);
    expect(entries).toEqual([`fixed ${SLUG}`]);
  });

  it('removes childFieldPathId with the reads inside it', () => {
    const { output, entries } = fix(
      `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  return <ObjectField childFieldPathId={fieldPathId.path} />;\n}\n`,
    );
    expect(output).toBe(`${utils('FieldProps')}function F({ id }: FieldProps) {\n  return <ObjectField />;\n}\n`);
    expect(entries).toEqual([`fixed ${SLUG}`, `fixed ${SLUG}`]);
  });

  it('follows a variable that is set from itself without looping', () => {
    const source = `${CORE}var a = a;\nconst x = a.fieldPathId.$id;\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    [
      'a Form event forwarded to a helper',
      `${CORE}function handle(e) {\n  focus(e.fieldPathId.$id);\n}\n<Form onSubmit={(e) => handle(e)} />;\n`,
    ],
    [
      'a lowercase helper’s destructured parameter',
      `${CORE}function render({ fieldPathId }) {\n  return fieldPathId.$id;\n}\n`,
    ],
    ['a value not known to be props', `${CORE}const x = data.fieldPathId.$id;\n`],
    [
      'a helper’s parameter inside a field',
      `${utils('FieldProps')}function F(props: FieldProps) {\n  function helper(other) {\n    return other.fieldPathId.$id;\n  }\n  return helper(props.formContext);\n}\n`,
    ],
    [
      'a callback’s destructured parameter inside a field',
      `${utils('FieldProps')}function F(props: FieldProps) {\n  return items.map(({ fieldPathId }) => fieldPathId.$id);\n}\n`,
    ],
    [
      'a callback’s parameter named props inside a field',
      `${utils('FieldProps')}function F({ items }: FieldProps) {\n  return items.map((props) => <i key={props.fieldPathId.$id} />);\n}\n`,
    ],
    [
      'a callback’s destructured props inside a field',
      `${utils('FieldProps')}function F({ items }: FieldProps) {\n  return items.map(({ props }) => <i key={props.fieldPathId.$id} />);\n}\n`,
    ],
    [
      'a variable named props set from something else',
      `${utils('FieldProps')}function F(p: FieldProps) {\n  const props = make();\n  return props.fieldPathId.$id;\n}\n`,
    ],
    [
      'a lowercase helper’s parameter named props',
      `${CORE}function render(props) {\n  return props.fieldPathId.$id;\n}\n`,
    ],
  ])('flags fieldPathId read from %s', (_, source) => {
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    [
      'destructured',
      `${utils('ObjectFieldTemplateProps', 'FieldProps')}function T({ fieldPathId }: ObjectFieldTemplateProps) {\n  const Row = (p: FieldProps) => <i>{fieldPathId.path.join('.')}</i>;\n  return <Row />;\n}\n`,
    ],
    [
      'read off props',
      `${utils('ObjectFieldTemplateProps', 'FieldProps')}function T(props: ObjectFieldTemplateProps) {\n  const row = (p: FieldProps) => <i>{props.fieldPathId.path.join('.')}</i>;\n  return row;\n}\n`,
    ],
  ])('takes the kind from the template whose props are %s, not a field-typed function inside it', (_, source) => {
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('doesn’t give an untyped component inside a field the field’s kind, since its props are its caller’s', () => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  const Label = ({ fieldPathId }) => <b>{fieldPathId.path.join('.')}</b>;\n  return <Label />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags ariaDescribedByIds(fieldPathId) as no longer exported, rather than rewriting its argument', () => {
    const source = `${utils('ariaDescribedByIds', 'FieldTemplateProps')}function T({ fieldPathId }: FieldTemplateProps) {\n  return <i aria-describedby={ariaDescribedByIds(fieldPathId)} />;\n}\n`;
    const { entries } = transformSource(source, { file: 'App.tsx', only: ['field-path'] });
    expect(entries.map(({ note }) => note)).toEqual([expect.stringContaining('getControlDescribedBy')]);
  });

  it.each([
    ['a directive over it', "import a from 'a';\n// @ts-expect-error x\n/* b */\n"],
    ['a file pragma over it', '/** @jsxImportSource @emotion/react */\n'],
    ['a trailing directive on the line above', "import a from 'a'; // eslint-disable-line\n"],
  ])('adds the value import of fieldPathToList after the type-only import, leaving %s in place', (_, above) => {
    const { output } = fix(
      `${above}import type { FieldProps } from '@rjsf/utils'; // c\nfunction F({ fieldPathId }: FieldProps) {\n  return fieldPathId.path.join('.');\n}\n`,
    );
    expect(output).toContain(
      `${above}import type { FieldProps } from '@rjsf/utils'; // c\nimport { fieldPathToList } from '@rjsf/utils';\n`,
    );
  });

  it('adds a value import of fieldPathToList beside a type-only @rjsf/utils import', () => {
    expect(
      fix(
        "import type { FieldProps } from '@rjsf/utils';\nfunction F({ fieldPathId }: FieldProps) {\n  return fieldPathId.path.join('.');\n}\n",
      ).output,
    ).toBe(
      "import type { FieldProps } from '@rjsf/utils';\nimport { fieldPathToList } from '@rjsf/utils';\nfunction F({ fieldPath }: FieldProps) {\n  return fieldPathToList(fieldPath).join('.');\n}\n",
    );
  });

  it('adds the value import after a block comment that starts on the type import’s line and runs on', () => {
    const { output } = fix(
      "import type { FieldProps } from '@rjsf/utils'; /* a\n b */\nfunction F({ fieldPathId }: FieldProps) {\n  return fieldPathId.path.join('.');\n}\n",
    );
    expect(output).toContain("/* a\n b */\nimport { fieldPathToList } from '@rjsf/utils';\n");
  });

  it('adds the value import straight after a type import that code follows on its line', () => {
    const { output } = fix(
      "import type { FieldProps } from '@rjsf/utils'; const css = `\na`;\nfunction F({ fieldPathId }: FieldProps) {\n  return fieldPathId.path.join('.');\n}\n",
    );
    expect(output).toContain(
      "import type { FieldProps } from '@rjsf/utils'; import { fieldPathToList } from '@rjsf/utils'; const css = `\na`;\n",
    );
  });

  it.each([
    ['with a default', 'function F(props: FieldProps = defaults) {\n  return props.fieldPathId.$id;\n}\n'],
    ['behind satisfies', 'const F = (props: FieldProps) => (props satisfies FieldProps).fieldPathId.$id;\n'],
  ])('rewrites a field’s props %s', (_, body) => {
    const source = `${utils('FieldProps')}${body}`;
    expect(fix(source)).toEqual({ output: source.replace('fieldPathId.$id', 'id'), entries: [`fixed ${SLUG}`] });
  });

  it('rewrites an untyped component’s first parameter', () => {
    const { output } = fix(
      `${CORE}function Label({ fieldPathId }) {\n  return <label htmlFor={fieldPathId.$id} />;\n}\n`,
    );
    expect(output).toBe(`${CORE}function Label({ id }) {\n  return <label htmlFor={id} />;\n}\n`);
  });

  it.each([
    ['wrapped in memo()', 'const Label = memo((props) => <label htmlFor={props.fieldPathId.$id} />);'],
    [
      'wrapped in forwardRef()',
      'const Label = forwardRef((props, ref) => <label ref={ref} htmlFor={props.fieldPathId.$id} />);',
    ],
    [
      'exported anonymously as the default',
      'export default function (props) {\n  return <label htmlFor={props.fieldPathId.$id} />;\n}',
    ],
    [
      'read in a class’s constructor',
      'class Label extends Component {\n  constructor(props) {\n    super(props);\n    this.id = props.fieldPathId.$id;\n  }\n}',
    ],
  ])('rewrites an untyped component’s props parameter %s', (_, code) => {
    const source = `${CORE}${code}\n`;
    expect(fix(source)).toEqual({ output: source.replace('fieldPathId.$id', 'id'), entries: [`fixed ${SLUG}`] });
  });

  it.each([
    [
      'in its constructor',
      '  constructor(props) {\n    super(props);\n    this.depth = props.fieldPathId.path.length;\n  }',
    ],
    ['taken from this', '  render() {\n    const { props } = this;\n    return props.fieldPathId.path.length;\n  }'],
    [
      'taken from this in its constructor',
      '  constructor(p) {\n    super(p);\n    const { props } = this;\n    this.depth = props.fieldPathId.path.length;\n  }',
    ],
    [
      'cast from this.props',
      '  render() {\n    const props = this.props as FieldProps;\n    return props.fieldPathId.path.length;\n  }',
    ],
  ])('gives a field class’s props %s the class’s kind', (_, body) => {
    const source = `${utils('FieldProps')}class F extends Component<FieldProps> {\n${body}\n}\n`;
    expect(fix(source)).toEqual({
      output: source
        .replace('{ FieldProps }', '{ fieldPathToList, FieldProps }')
        .replace('props.fieldPathId.path', 'fieldPathToList(props.fieldPath)'),
      entries: [`fixed ${SLUG}`],
    });
  });

  it('rewrites a .path read that isn’t a list and flags one that is in a component without onChange', () => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  return [props.fieldPathId.path.length, props.fieldPathId.path[0], [...props.fieldPathId.path, 'x']];\n}\n`;
    expect(fix(source)).toEqual({
      output: `${utils('fieldPathToList', 'FieldProps')}function F(props: FieldProps) {\n  return [fieldPathToList(props.fieldPath).length, fieldPathToList(props.fieldPath)[0], [...props.fieldPathId.path, 'x']];\n}\n`,
      entries: [`fixed ${SLUG}`, `fixed ${SLUG}`, `flagged ${SLUG}`],
    });
  });

  it('flags a .path that stays a list in a component with onChange, anywhere but onChange’s second argument', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  onChange(1, fieldPathId.path);\n  return fieldPathId.path.slice(1);\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags a .path stored in a variable a hook’s dependency list names, which fieldPathToList() would renew each render', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  const path = fieldPathId.path;\n  useEffect(() => setX((n) => n + 1), [path]);\n  return null;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags a .path whose computed member is called in a component with onChange', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  const m = 'slice';\n  return fieldPathId.path[m](1);\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('rewrites a .path read that isn’t a list in a component with onChange', () => {
    const { output, entries } = fix(
      `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  onChange(1, fieldPathId.path);\n  return [fieldPathId.path.length, fieldPathId.path[0], fieldPathId.path.join('.'), fieldPathId.path.includes('x'), fieldPathId.$id];\n}\n`,
    );
    expect(output).toBe(
      `${utils('fieldPathToList', 'FieldProps')}function F({ id, fieldPath, onChange }: FieldProps) {\n  onChange(1, fieldPath);\n  return [fieldPathToList(fieldPath).length, fieldPathToList(fieldPath)[0], fieldPathToList(fieldPath).join('.'), fieldPathToList(fieldPath).includes('x'), id];\n}\n`,
    );
    expect(entries).toEqual(Array(6).fill(`fixed ${SLUG}`));
  });

  it('uses fieldPathToList where it is imported, and flags a list read where it can’t be added', () => {
    expect(
      fix(
        `${utils('FieldProps', 'fieldPathToList as toList')}const F = (props: FieldProps) => props.fieldPathId.path.length;\n`,
      ).output,
    ).toContain('=> toList(props.fieldPath).length;');
    const source = `${CORE}const F = (props) => props.fieldPathId.path.length;\n<Form fields={{ f: F }} />;\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    ['a type-only import', "import type { fieldPathToList as toList } from '@rjsf/utils';\n"],
    ['a type-only specifier', "import { type fieldPathToList as toList } from '@rjsf/utils';\n"],
  ])('flags a list read where fieldPathToList comes in %s, which can’t be called', (_, line) => {
    const source = `${utils('FieldProps')}${line}const F = (props: FieldProps) => props.fieldPathId.path.length;\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    ['from props', "const F = (props: FieldProps) => props.fieldPathId?.path.join('.');"],
    ['destructured', 'const F = ({ fieldPathId }: FieldProps) => fieldPathId?.path.length;'],
    [
      'guarded earlier in the chain',
      'function F(props: FieldProps) {\n  return <i>{props?.fieldPathId.path.length}</i>;\n}',
    ],
  ])('flags a list read through ?., which fieldPathToList() would throw on: %s', (_, body) => {
    const source = `${utils('FieldProps')}${body}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('pulls only fieldPath out beside a rest element in a FieldTemplate, which v6 already gave id, and flags one that reads id', () => {
    const { output } = fix(
      `${utils('FieldTemplateProps')}const T = ({ fieldPathId, children, ...rest }: FieldTemplateProps) => <Wrap {...rest} onBlur={() => rest.onChange(1, fieldPathId.path)}>{children}</Wrap>;\n`,
    );
    expect(output).toContain('({ fieldPath, children, ...rest }: FieldTemplateProps)');
    const reads = `${utils('FieldTemplateProps')}const T = ({ fieldPathId, ...rest }: FieldTemplateProps) => <Wrap {...rest} for={fieldPathId.$id} />;\n`;
    expect(fix(reads)).toEqual({ output: reads, entries: [`flagged ${SLUG}`] });
    expect(
      fix(
        `${utils('FieldTemplateProps')}const T = ({ fieldPathId, ...rest }: FieldTemplateProps) => <Wrap {...rest} />;\n`,
      ).output,
    ).toContain('({ fieldPath, ...rest }: FieldTemplateProps)');
  });

  it.each([
    [
      'a list built inside onChange’s path argument',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => onChange(1, [...fieldPathId.path, 'x']);\n`,
    ],
    [
      'an assignment to .path',
      `${utils('FieldProps')}const F = (props: FieldProps) => { props.fieldPathId.path = []; };\n`,
    ],
    [
      'an imported fieldPathToList a local name hides',
      `${utils('FieldProps', 'fieldPathToList as toList')}const F = (props: FieldProps) => { const toList = 1; return props.fieldPathId.path; };\n`,
    ],
    [
      'a namespace import of @rjsf/utils, which can’t take fieldPathToList',
      `import * as U from '@rjsf/utils';\n${CORE}const F = (props) => props.fieldPathId.path.length;\n<Form fields={{ f: F }} />;\n`,
    ],
    [
      'a list held in a variable that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { const path = [...fieldPathId.path, 'x']; return onChange(1, path); };\n`,
    ],
    ...['??=', '||=', '&&='].map((operator) => [
      `a list assigned with ${operator} to a variable that onChange is given`,
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { let path; path ${operator} [...fieldPathId.path, 'x']; return onChange(1, path); };\n`,
    ]),
    [
      'a list aliased, then built on, that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { const path = fieldPathId.path; const child = [...path, 'x']; return <input onChange={(e) => onChange(e.target.value, child)} />; };\n`,
    ],
    [
      'a list sliced, then built on, that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { const parent = fieldPathId.path.slice(0, -1); const sibling = [...parent, 'other']; return onChange(1, sibling); };\n`,
    ],
    [
      'a destructuring default that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => <input onChange={(e) => { const { path = fieldPathId.path } = e; onChange(e.target.value, path); }} />;\n`,
    ],
    [
      'a default of an assigned pattern that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { let path; [path = fieldPathId.path] = []; return onChange(1, path); };\n`,
    ],
    [
      'a list assigned through a chain to a variable that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { let path, other; path = other = [...fieldPathId.path, 'x']; return onChange(1, path); };\n`,
    ],
    [
      'a list destructured into a variable that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { let path; [path] = [[...fieldPathId.path, 'x']]; return onChange(1, path); };\n`,
    ],
    [
      'a list assigned to a variable that onChange is given',
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange }: FieldProps) => { let path; path = [...fieldPathId.path, 'x']; return onChange(1, path); };\n`,
    ],
    [
      'a list destructured from a call that onChange is given',
      `${utils('FieldProps')}import { useState } from 'react';\nconst F = ({ fieldPathId, onChange }: FieldProps) => { const [path] = useState(fieldPathId.path); return onChange(1, path); };\n`,
    ],
    [
      'a local onChange’s path argument',
      `${utils('FieldProps')}const F = ({ fieldPathId }: FieldProps) => { const onChange = (v, p) => p.concat('x'); return onChange(1, fieldPathId.path); };\n`,
    ],
    [
      'a class’s own onChange’s path argument',
      `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  render() {\n    return this.onChange(1, this.props.fieldPathId.path);\n  }\n}\n`,
    ],
  ])('flags .path in %s', (_, source) => {
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    [
      'the prop’s name assigned to',
      "function F({ fieldPathId, onChange }: FieldProps) {\n  onChange = (v, p) => store.set(p.join('/'), v);\n  return <input onChange={(e) => onChange(e.target.value, fieldPathId.path)} />;\n}",
    ],
    [
      'a copy of the prop assigned to in an effect',
      "function F({ fieldPathId, onChange }: FieldProps) {\n  let send = onChange;\n  useEffect(() => {\n    send = (v, p) => onChange(v, [...p, 'x']);\n  });\n  return <input onChange={(e) => send(e.target.value, fieldPathId.path)} />;\n}",
    ],
    [
      'a name read from props, then assigned to',
      'function F(props: FieldProps) {\n  let onChange = props.onChange;\n  if (props.readonly) onChange = noop;\n  return onChange(1, props.fieldPathId.path);\n}',
    ],
    [
      'a name destructured with let, then logically assigned to',
      'function F(props: FieldProps) {\n  let { fieldPathId, onChange } = props;\n  onChange ||= noop;\n  return onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a name destructured from this.props, then assigned by a destructure',
      "import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  render() {\n    let { onChange } = this.props;\n    ({ onChange } = overrides);\n    return onChange(1, this.props.fieldPathId.path);\n  }\n}",
    ],
    [
      'props assigned to before their onChange is called',
      'function F(props: FieldProps) {\n  props = { ...props, onChange: (v, p) => store.set(p, v) };\n  return props.onChange(1, props.fieldPathId.path);\n}',
    ],
    [
      'props assigned to before onChange is destructured from them',
      'function F(props: FieldProps) {\n  props = { ...props, onChange: (v, p) => store.set(p, v) };\n  const { fieldPathId, onChange } = props;\n  return onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a copy of props assigned to',
      'function F(props: FieldProps) {\n  props = { ...props, onChange: (v, p) => store.set(p, v) };\n  const p = props;\n  return p.onChange(1, p.fieldPathId.path);\n}',
    ],
    [
      'a rest whose onChange is assigned to',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  rest.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest whose onChange is assigned to under a quoted key',
      "function F({ fieldPathId, ...rest }: FieldProps) {\n  rest['onChange'] = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}",
    ],
    [
      'a rest assigned to under a computed key',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  rest[key] = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a name assigned to through a cast',
      'function F({ fieldPathId, onChange }: FieldProps) {\n  (onChange as Handler) = (v, p) => store.set(p, v);\n  return onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest whose onChange is assigned to through a cast',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  (rest.onChange as Handler) = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest handed whole to a call',
      "function F({ fieldPathId, ...rest }: FieldProps) {\n  Object.assign(rest, { onChange: (v, p) => store.set(p.join('/'), v) });\n  return <input onChange={(e) => rest.onChange(e.target.value, fieldPathId.path)} />;\n}",
    ],
    [
      'a rest copied to a name whose onChange is assigned to',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  const r = rest;\n  r.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest copied to a name handed to a call',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  const r = rest;\n  Object.assign(r, { onChange: (v, p) => store.set(p, v) });\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest copied through two names',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  const r = rest;\n  const s = r;\n  s.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest copied through more names than are followed',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  const a = rest;\n  const b = a;\n  const c = b;\n  const d = c;\n  const e2 = d;\n  e2.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest assigned to a name',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  let r;\n  r = rest;\n  r.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest kept on a member',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  holder.r = rest;\n  holder.r.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest handed to a call in a branch',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  Object.assign(x ? rest : {}, { onChange: (v, p) => store.set(p, v) });\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest handed to a child',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  return <Child handlers={rest} onClick={() => rest.onChange(1, fieldPathId.path)} />;\n}',
    ],
    [
      'a rest spread whole into a call’s arguments',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  Object.assign(...[rest, { onChange: (v, p) => store.set(p, v) }]);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest held in an object that is spread',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  mutate({ ...{ r: rest } });\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest returned from a function',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  const m = useMemo(() => rest, []);\n  m.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest destructured from a list',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  const [r] = [rest];\n  r.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest kept in an object',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  const o = { rest };\n  o.rest.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest iterated in a list',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  for (const h of [rest]) h.onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a rest whose onChange is assigned to through a branch',
      'function F({ fieldPathId, ...rest }: FieldProps) {\n  (x ? rest : other).onChange = (v, p) => store.set(p, v);\n  return rest.onChange(1, fieldPathId.path);\n}',
    ],
    [
      'a name assigned to in a nested function that declares it in a block',
      "function F({ fieldPathId, onChange }: FieldProps) {\n  const wrapOnce = () => {\n    if (debug) {\n      const onChange = 1;\n      log(onChange);\n    }\n    onChange = (v, p) => store.set(p.join('/'), v);\n  };\n  return <input onFocus={wrapOnce} onChange={(e) => onChange(e.target.value, fieldPathId.path)} />;\n}",
    ],
    [
      'an import called outside a block that destructures the prop under its name',
      "import { onChange } from './store';\nfunction F(props: FieldProps) {\n  if (x) {\n    const { onChange } = props;\n    log(onChange);\n  }\n  return onChange(1, props.fieldPathId.path);\n}",
    ],
    [
      'a destructured parameter defaulting to the prop',
      'function F({ fieldPathId, onChange }: FieldProps) {\n  return <Child onChange={({ value, cb = onChange }) => cb(value, fieldPathId.path)} />;\n}',
    ],
    [
      'a parameter defaulting to the prop',
      'function F({ fieldPathId, onChange }: FieldProps) {\n  return <Child onChange={(value, cb = onChange) => cb(value, fieldPathId.path)} />;\n}',
    ],
  ])('flags .path given to an onChange that may not be the prop: %s', (_, body) => {
    const source = `${utils('FieldProps')}${body}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags .path written second to onChange after a spread, where it may land anywhere', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return onChange(...args, fieldPathId.path);\n}\n`;
    const { output, entries } = fix(source);
    expect(output).toBe(source);
    expect(entries).toContain(`flagged ${SLUG}`);
  });

  it.each([
    ['a call', 'fn({ ...rest });'],
    ['a child', '<C x={{ ...rest }} />;'],
    ['a child’s attributes', '<C {...rest} />;'],
    ['a call, destructured', 'const { a } = rest;\n  fn(a);'],
    ['a hook’s dependency list', 'useMemo(() => 1, [rest]);'],
  ])(
    'rewrites .path given to a rest’s onChange where only a spread copy of the rest, or a value read off it, reaches %s',
    (_, use) => {
      const source = `${utils('FieldProps')}function F({ fieldPathId, ...rest }: FieldProps) {\n  ${use}\n  return rest.onChange(1, fieldPathId.path);\n}\n`;
      expect(fix(source)).toEqual({
        output: source
          .replace('{ fieldPathId, ...rest }', '{ id, fieldPath, ...rest }')
          .replace('fieldPathId.path', 'fieldPath'),
        entries: [`fixed ${SLUG}`],
      });
    },
  );

  it('rewrites .path given to the prop when only another function’s onChange is assigned to', () => {
    const source = `${utils('FieldProps')}const g = () => {\n  let onChange;\n  onChange = 1;\n};\nfunction F({ fieldPathId, onChange }: FieldProps) {\n  return onChange(1, fieldPathId.path);\n}\n`;
    expect(fix(source)).toEqual({
      output: source
        .replace('{ fieldPathId, onChange }', '{ fieldPath, onChange }')
        .replace('fieldPathId.path', 'fieldPath'),
      entries: [`fixed ${SLUG}`],
    });
  });

  it('rewrites .path given to the prop when another function declares onChange twice and writes it', () => {
    const source = `${utils('FieldProps')}function g(a) {\n  if (a) {\n    const [onChange] = a;\n  } else {\n    const [onChange] = b;\n  }\n}\nfunction F({ fieldPathId, onChange }: FieldProps) {\n  return onChange(1, fieldPathId.path);\n}\n`;
    expect(fix(source)).toEqual({
      output: source
        .replace('{ fieldPathId, onChange }', '{ fieldPath, onChange }')
        .replace('fieldPathId.path', 'fieldPath'),
      entries: [`fixed ${SLUG}`],
    });
  });

  it('rewrites .path given to the prop when a nested function destructures its own onChange twice', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  const run = (a) => {\n    if (a) {\n      const { onChange } = x;\n      onChange();\n    } else {\n      const { onChange } = y;\n      onChange();\n    }\n  };\n  return <input onBlur={run} onChange={(e) => onChange(e.target.value, fieldPathId.path)} />;\n}\n`;
    expect(fix(source)).toEqual({
      output: source
        .replace('{ fieldPathId, onChange }', '{ fieldPath, onChange }')
        .replace('fieldPathId.path', 'fieldPath'),
      entries: [`fixed ${SLUG}`],
    });
  });

  it('rewrites .path given to the prop when a nested function takes its own onChange beside a block one', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  const run = ({ onChange }) => {\n    if (a) {\n      const { onChange } = x;\n      onChange();\n    }\n  };\n  return <input onBlur={run} onChange={(e) => onChange(e.target.value, fieldPathId.path)} />;\n}\n`;
    expect(fix(source)).toEqual({
      output: source
        .replace('{ fieldPathId, onChange }', '{ fieldPath, onChange }')
        .replace('fieldPathId.path', 'fieldPath'),
      entries: [`fixed ${SLUG}`],
    });
  });

  it('still traces a reassigned prop for the errors a field raises', () => {
    const source = `${utils('FieldProps')}function F({ onChange }: FieldProps) {\n  if (x) onChange = noop;\n  return onChange(1, undefined, { __errors: ['bad'] });\n}\n`;
    expect(fix(source).entries).toContain(RAISED);
  });

  it('takes only the first parameter as the props of a function typed in another', () => {
    const source = `${utils('FieldProps')}function render(registry, props: FieldProps) {\n  return registry.fieldPathId.$id;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags a destructure beside a rest element in a component of unknown kind, which may be a FieldTemplate', () => {
    const source = `${utils('titleId')}export default function MyTemplate({ fieldPathId, children, ...rest }) {\n  return <Wrap {...rest} for={fieldPathId.$id}>{children}</Wrap>;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('destructures both new props beside a rest element in a field, so the rest holds what it did', () => {
    const { output } = fix(
      `${utils('FieldProps')}const F = ({ fieldPathId, ...rest }: FieldProps) => <C {...rest} for={fieldPathId.$id} />;\n`,
    );
    expect(output).toBe(
      `${utils('FieldProps')}const F = ({ id, fieldPath, ...rest }: FieldProps) => <C {...rest} for={id} />;\n`,
    );
  });

  it.each([
    [
      'templates held in a variable',
      'function T({ fieldPathId, onChange }) {\n  return onChange(1, fieldPathId.path);\n}\nconst templates = { FieldTemplate: T };\n',
      'function T({ fieldPath, onChange }) {\n  return onChange(1, fieldPath);\n}\nconst templates = { FieldTemplate: T };\n',
    ],
    [
      'a field written as an object method',
      'const fields = {\n  f({ fieldPathId, onChange }) {\n    return onChange(1, fieldPathId.path);\n  },\n};\n',
      'const fields = {\n  f({ fieldPath, onChange }) {\n    return onChange(1, fieldPath);\n  },\n};\n',
    ],
    [
      'a memo() call',
      "import { memo } from 'react';\nconst F = memo(({ fieldPathId, onChange }) => onChange(1, fieldPathId.path));\nconst fields = { f: F };\n",
      "import { memo } from 'react';\nconst F = memo(({ fieldPath, onChange }) => onChange(1, fieldPath));\nconst fields = { f: F };\n",
    ],
  ])('rewrites .path in a field registered through %s', (_, before, after) => {
    expect(fix(`${CORE}${before}`).output).toBe(`${CORE}${after}`);
  });

  it('flags the removed exports', () => {
    const source = `${utils('toFieldPathId', 'FieldPathId', 'useDeepCompareMemo', 'toFieldPath')}\n`;
    expect(fix(source).entries).toEqual(Array(3).fill('flagged tofieldpathid-and-usedeepcomparememo-removed'));
  });

  it('flags an onChange handed the errorSchema prop as such, and not one handed errors the field raises', () => {
    const source = `${utils('FieldProps')}const F = ({ onChange, errorSchema, fieldPath }: FieldProps) => {\n  onChange(1, fieldPath, errorSchema);\n  onChange(1, fieldPath, { ...errorSchema, __errors: ['x'] });\n  onChange(1, fieldPath, { __errors: ['x'] });\n};\n`;
    // Each call raises errors, so each is also flagged as one whose errors v7 keeps apart
    expect(fix(source).entries).toEqual([
      'flagged onchange-error-schema-is-the-field-own-errors',
      RAISED,
      'flagged onchange-error-schema-is-the-field-own-errors',
      RAISED,
      RAISED,
    ]);
  });

  it('flags an onChange handed the errorSchema prop read from props or this.props', () => {
    const source = `${utils('FieldProps')}import { Component } from 'react';\nconst F = (props: FieldProps) => props.onChange(1, props.fieldPath, { ...props.errorSchema });\nclass C extends Component<FieldProps> {\n  h = (v) => this.props.onChange(v, this.props.fieldPath, this.props.errorSchema);\n}\n`;
    expect(fix(source).entries).toEqual([
      'flagged onchange-error-schema-is-the-field-own-errors',
      RAISED,
      'flagged onchange-error-schema-is-the-field-own-errors',
      RAISED,
    ]);
  });

  it('flags the errorSchema prop by its binding, not by the name errorSchema', () => {
    const own = `${utils('FieldProps')}function F({ onChange, fieldPath }: FieldProps) {\n  const errorSchema = { __errors: ['x'] };\n  onChange(1, fieldPath, errorSchema);\n}\n`;
    expect(fix(own)).toEqual({ output: own, entries: [RAISED] });
    const renamed = `${utils('FieldProps')}const G = ({ onChange, fieldPath, errorSchema: es }: FieldProps) => onChange(1, fieldPath, es);\n`;
    expect(fix(renamed)).toEqual({
      output: renamed,
      entries: ['flagged onchange-error-schema-is-the-field-own-errors', RAISED],
    });
  });

  it('doesn’t take an onChange whose errors only name an errorSchema key for one handed the prop', () => {
    const source = `${utils('FieldProps')}const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, { errorSchema: e.errorSchema });\n`;
    expect(fix(source)).toEqual({ output: source, entries: [RAISED] });
  });

  it.each([
    ['renamed in the destructure', '{ fieldPathId, onChange: change }', 'change'],
    ['held in a variable', 'props', 'props.onChange && change', 'const change = props.onChange;\n  '],
  ])('rewrites .path passed to the onChange prop %s', (_, params, call, setup = '') => {
    const callee = call.split(' && ').at(-1);
    const read = params === 'props' ? 'props.fieldPathId.path' : 'fieldPathId.path';
    const source = `${utils('FieldProps')}function F(${params}: FieldProps) {\n  ${setup}return <input onChange={(e) => ${callee}(e.target.value, ${read})} />;\n}\n`;
    expect(fix(source).output).toContain(`${callee}(e.target.value, ${read.replace('fieldPathId.path', 'fieldPath')})`);
  });

  it('flags .path passed to a function the file declares, even one that doesn’t call onChange', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  const label = (p) => p.join('.');\n  return label(fieldPathId.path);\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags .path passed to a function the file declares, which may hand it to onChange', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  const emit = (v, p) => onChange(v, p);\n  return <input onChange={(e) => emit(e.target.value, fieldPathId.path)} />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    [
      'inside an argument',
      `function F({ fieldPathId, onChange }: FieldProps) {\n  const emit = (v, p) => onChange(v, p);\n  return emit(1, [...fieldPathId.path, 'x']);\n}\n`,
    ],
    [
      'to a class method',
      `import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  emit(p) {\n    this.props.onChange(1, p);\n  }\n  render() {\n    return this.emit(this.props.fieldPathId.path);\n  }\n}\n`,
    ],
    [
      'to a class method, through another',
      `import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  update(p) {\n    this.props.onChange(1, p);\n  }\n  emit(p) {\n    this.update(p);\n  }\n  render() {\n    return this.emit(this.props.fieldPathId.path);\n  }\n}\n`,
    ],
    [
      'to a function useCallback() wraps',
      `import { useCallback } from 'react';\nfunction F({ fieldPathId, onChange }: FieldProps) {\n  const emit = useCallback((v, p) => onChange(v, p), [onChange]);\n  return emit(1, fieldPathId.path);\n}\n`,
    ],
    [
      'in a variable to a function',
      `function F({ fieldPathId, onChange }: FieldProps) {\n  const emit = (v, p) => onChange(v, p);\n  const p = fieldPathId.path;\n  return emit(1, p);\n}\n`,
    ],
  ])('flags .path passed %s that may hand it to onChange', (_, body) => {
    const source = `${utils('FieldProps')}${body}`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('doesn’t take an onChange handed what a helper returns for one handed the errorSchema prop the helper reads', () => {
    const source = `${utils('FieldProps')}function F({ onChange, fieldPath, errorSchema, formData }: FieldProps) {\n  const check = (d) => (errorSchema ? d : d);\n  const next = check(formData);\n  onChange(1, fieldPath, next);\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [RAISED] });
  });

  it('flags an onChange handed a variable built from the errorSchema prop', () => {
    const source = `${utils('FieldProps')}function F({ onChange, fieldPath, errorSchema }: FieldProps) {\n  const next = { ...errorSchema, x: { __errors: ['bad'] } };\n  onChange(1, fieldPath, next);\n}\n`;
    expect(fix(source)).toEqual({
      output: source,
      entries: ['flagged onchange-error-schema-is-the-field-own-errors', RAISED],
    });
  });

  it.each([
    ['after it', '({ id, fieldPathId }', '({ id }'],
    ['before it', '({ fieldPathId, id, children }', '({ id, children }'],
  ])('uses the id a FieldTemplate already destructures, %s, for fieldPathId.$id', (_, pattern, rewritten) => {
    const source = `${utils('FieldTemplateProps')}const T = ${pattern}: FieldTemplateProps) => <i id={id} data-p={fieldPathId.$id} />;\n`;
    expect(fix(source)).toEqual({
      output: source.replace(pattern, rewritten).replace('fieldPathId.$id', 'id'),
      entries: [`fixed ${SLUG}`],
    });
  });

  it('uses a FieldTemplate’s own id where an inner id shadows it only beside a read that becomes fieldPath', () => {
    const source = `${utils('FieldTemplateProps')}const T = ({ id, fieldPathId }: FieldTemplateProps) => <i a={fieldPathId.$id} b={((id) => fieldPathId.path.length)(1)} />;\n`;
    expect(fix(source).entries).toEqual([`fixed ${SLUG}`, `fixed ${SLUG}`]);
  });

  it.each([['push(x)'], ['splice(0, 1)'], ['sort()']])('flags .path.%s, which would change a copy', (call) => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  fieldPathId.path.${call};\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([['p.push(x)'], ["p[0] = 'x'"]])('flags .path stored in a variable that is then written by %s', (write) => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  const p = fieldPathId.path;\n  ${write};\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    ['stored in a variable', "const p = fieldPathId.path;\n  return p.join('.');"],
    ['chained through a list method', "return fieldPathId.path.slice(1).join('.');"],
    ['mapped to elements', 'return fieldPathId.path.map((s) => <span key={s}>{s}</span>);'],
    ['rendered as text', 'return <i>{fieldPathId.path}</i>;'],
  ])('flags .path %s, where what becomes of the list isn’t followed', (_, body) => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  ${body}\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    [
      'a callback prop under another name',
      'function F({ fieldPathId, onPath }: FieldProps) {\n  return <input onBlur={(e) => onPath(e.target.value, fieldPathId.path)} />;\n}',
    ],
    [
      'a context value',
      'function F({ fieldPathId }: FieldProps) {\n  const { report } = useContext(ItemCtx);\n  return <input onChange={(e) => report(e.target.value, fieldPathId.path)} />;\n}',
    ],
    [
      'a FieldTemplate’s children’s onChange',
      'function T({ fieldPathId, children }: FieldTemplateProps) {\n  const send = children.props.onChange;\n  return <input onBlur={(e) => send(e.target.value, fieldPathId.path)} />;\n}',
    ],
    [
      'a custom hook, which may depend on its identity',
      'function T({ fieldPathId, children }: FieldTemplateProps) {\n  useRegisterField(fieldPathId.path);\n  return children;\n}',
    ],
    [
      'a child, which may depend on its identity',
      'function T({ fieldPathId, children }: FieldTemplateProps) {\n  return <Toc path={fieldPathId.path}>{children}</Toc>;\n}',
    ],
  ])('flags .path handed to %s in a component without onChange', (_, body) => {
    const source = `${utils('FieldProps', 'FieldTemplateProps')}${body}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    ['a callback that may take the list as its third parameter', '.some((_, i, all) => onChange(1, all))'],
    ['a callback with a rest parameter', '.every((...args) => check(args))'],
    ['a function expression that reads its arguments', '.find(function (s) {\n    return check(arguments);\n  })'],
    ['a callback given by name', '.findIndex(check)'],
  ])('flags .path read through %s', (_, call) => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return fieldPathId.path${call};\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('rewrites .path read through a callback that can’t take the list', () => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  return [props.fieldPathId.path.some((s, i) => s === i), props.fieldPathId.path.find(function (s) {\n    return s;\n  })];\n}\n`;
    expect(fix(source).output).toBe(
      source
        .replace('{ FieldProps }', '{ fieldPathToList, FieldProps }')
        .replaceAll('props.fieldPathId.path', 'fieldPathToList(props.fieldPath)'),
    );
  });

  it('flags a plain class’s constructor argument, which isn’t a component’s props', () => {
    const source = `${utils('FieldProps')}class Change {\n  constructor(event) {\n    this.id = event.fieldPathId.$id;\n  }\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags .path on an unbound props, whose component can’t be told', () => {
    const source = `${utils('FieldProps')}const read = (p: FieldProps) => props.fieldPathId.path.join('.');\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    ['to a helper beside the prop', 'update(onChange, 1, fieldPathId.path)'],
    ['to an imported helper beside the prop', 'imported(onChange, 1, fieldPathId.path)'],
    ['to an object’s method beside the prop', 'api.send(onChange, 1, fieldPathId.path)'],
    ['to the prop’s call', 'onChange.call(null, 1, fieldPathId.path)'],
    ['to the prop’s apply', 'onChange.apply(null, [1, fieldPathId.path])'],
    ['to what the prop’s bind returns', 'send(1, fieldPathId.path)'],
  ])('flags .path passed %s, which may reach onChange', (_, call) => {
    const source = `${utils('FieldProps')}import { imported } from './util';\nfunction update(cb, v, p) { cb(v, p); }\nfunction F({ fieldPathId, onChange }: FieldProps) {\n  const send = onChange.bind(null);\n  return <input onChange={() => ${call}} />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags .path given to an element that also gets the onChange prop', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return <Input path={fieldPathId.path} onChange={onChange} />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('rewrites fieldPathId in a hook’s dependency list to the names its reads in the hook become', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  const send = useCallback((v) => onChange(v, fieldPathId.path), [onChange, fieldPathId]);\n  return <input id={fieldPathId.$id} onChange={(e) => send(e.target.value)} />;\n}\n`;
    expect(fix(source).output).toBe(
      source
        .replace('{ fieldPathId,', '{ id, fieldPath,')
        .replace('fieldPathId.path)', 'fieldPath)')
        .replace('[onChange, fieldPathId]', '[onChange, fieldPath]')
        .replace('fieldPathId.$id', 'id'),
    );
  });

  it('rewrites props.fieldPathId in a hook’s dependency list, and lists what it stood for where the hook reads none', () => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  useEffect(() => log(), [props.fieldPathId]);\n  return <input id={props.fieldPathId.$id} />;\n}\n`;
    expect(fix(source).output).toContain('[props.id, props.fieldPath]');
  });

  it('flags fieldPathId in a custom hook’s array, which may be data rather than dependencies', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  useThing(1, [fieldPathId]);\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags fieldPathId in a hook’s dependency list of a component of unknown kind', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }) {\n  useEffect(() => log(), [fieldPathId]);\n}\n`;
    expect(fix(source).entries).toEqual([`flagged ${SLUG}`]);
  });

  it.each([
    ['destructured', '{ fieldPathId }', '[fieldPathId.path]', '{ fieldPath }', '[fieldPath]'],
    ['read from props', 'props', '[props.fieldPathId.path]', 'props', '[props.fieldPath]'],
  ])(
    'rewrites .path %s in a hook’s dependency list to fieldPath, not a list built each render',
    (_, param, deps, newParam, newDeps) => {
      const source = `${utils('FieldProps')}function F(${param}: FieldProps) {\n  useEffect(() => log(), ${deps});\n  return null;\n}\n`;
      expect(fix(source).output).toBe(source.replace(param, newParam).replace(deps, newDeps));
    },
  );

  it('lists only what the hook reads when its function is not the first argument, as useImperativeHandle’s', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  useImperativeHandle(ref, () => ({ id: fieldPathId.$id }), [fieldPathId]);\n  return null;\n}\n`;
    expect(fix(source).output).toContain('[id]);');
  });

  it.each([
    [
      'a FieldTemplate’s own id',
      `${utils('FieldTemplateProps')}function T({ id, fieldPathId }: FieldTemplateProps) {\n  useEffect(() => log(), [id, fieldPathId]);\n  return null;\n}\n`,
      '[id, fieldPath]',
    ],
    [
      'props.fieldPath',
      `${utils('FieldProps')}function F(props: FieldProps) {\n  useEffect(() => log(props.fieldPath), [props.fieldPath, props.fieldPathId]);\n  return null;\n}\n`,
      '[props.fieldPath, props.id]',
    ],
  ])('leaves out of a hook’s dependency list what it already holds, %s', (_, source, deps) => {
    expect(fix(source).output).toContain(deps);
  });

  it('lists what props.fieldPathId stood for where only a nested function’s own props reads it in the hook', () => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  useEffect(() => { const f = (props) => props.fieldPathId.$id; }, [props.fieldPathId]);\n  return null;\n}\n`;
    expect(fix(source).output).toContain('[props.id, props.fieldPath]');
  });

  it('flags props.fieldPathId in a hook’s dependency list of a component of unknown kind', () => {
    const source = `${utils('FieldProps')}function F(props) {\n  useEffect(() => log(), [props.fieldPathId]);\n}\n`;
    const result = transformSource(source, { file: 'App.tsx', only: ['field-path'] });
    expect(result.entries.map(({ note }) => note)).toEqual([expect.stringContaining('dependency list')]);
  });

  it.each([
    ['an inline function that passes it on', 'imported((v, p) => onChange(v, p), fieldPathId.path)'],
    [
      'an inline function that destructures what it passes on',
      'imported(({ value, path }) => onChange(value, path), fieldPathId.path)',
    ],
    ['an inline function that passes on a rest', 'imported((...args) => onChange(...args), fieldPathId.path)'],
    ['a useCallback()’d function that passes it on', 'imported(cb, fieldPathId.path)'],
    ['a function with the prop bound into it', 'imported(bound, fieldPathId.path)'],
    ['the props whole', 'imported(props, fieldPathId.path)'],
  ])('flags .path handed on with %s', (_, call) => {
    const source = `${utils('FieldProps')}import { imported, handler } from './util';\nfunction F(props: FieldProps) {\n  const { fieldPathId, onChange } = props;\n  const cb = useCallback((v, p) => onChange(v, p), [onChange]);\n  const bound = handler.bind(null, onChange);\n  return <input onChange={() => ${call}} />;\n}\n`;
    expect(fix(source).entries).toContain(`flagged ${SLUG}`);
    expect(fix(source).output).toContain('fieldPathId.path');
  });

  it.each([
    ['the props', 'function F(props: FieldProps) {\n  const { fieldPathId } = props;\n  return <Input {...props}'],
    ['a rest that keeps onChange', 'function F({ fieldPathId, ...rest }: FieldProps) {\n  return <Input {...rest}'],
  ])('flags .path given to an element spread with %s', (_, head) => {
    const source = `${utils('FieldProps')}${head} path={fieldPathId.path} />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags .path in a component with onChange, even beside a handler that takes only a value', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return <Crumbs items={fieldPathId.path} onChange={(e) => onChange(e.target.value)} />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    [
      'a .path beside it',
      `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  useEffect(() => log(), [fieldPathId.path, fieldPathId]);\n  return null;\n}\n`,
      '[fieldPath, id]',
    ],
    [
      'all it stands for',
      `${utils('FieldProps')}function F(props: FieldProps) {\n  useEffect(() => log(), [props.id, props.fieldPath, props.fieldPathId]);\n  return null;\n}\n`,
      '[props.id, props.fieldPath]);',
    ],
  ])('lists nothing twice in a hook’s dependency list holding %s', (_, source, deps) => {
    expect(fix(source).output).toContain(deps);
  });

  it('lists only what the hook reads of props.fieldPathId', () => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  useEffect(() => log(props.fieldPathId.$id), [props.fieldPathId]);\n  return null;\n}\n`;
    expect(fix(source).output).toContain('log(props.id), [props.id]);');
  });

  it('flags .path in an element handed to a call beside the onChange prop', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return wrap(onChange, <Input path={fieldPathId.path} />);\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  describe('errors a field raises', () => {
    it.each([
      [
        'a destructured onChange',
        "const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, { __errors: ['x'] });",
      ],
      [
        'props.onChange in a callback',
        'const F = (props: FieldProps) => <input onBlur={() => props.onChange(1, props.fieldPath, errors)} />;',
      ],
      ['a FieldTemplate', 'const T = ({ onChange, fieldPath }: FieldTemplateProps) => onChange(1, fieldPath, errors);'],
      ['a widget typed WidgetProps', 'const W = ({ onChange }: WidgetProps) => onChange(1, errors);'],
      ['a widget typed Widget', 'const W: Widget = (props) => props.onChange(1, errors, props.id);'],
      ['a widget registered under widgets', 'const W = (props) => props.onChange(1, errors);\nconst widgets = { W };'],
      [
        'a BaseInputTemplate typed BaseInputTemplateProps',
        'const B = ({ onChange }: BaseInputTemplateProps) => onChange(1, errors);',
      ],
      [
        'a BaseInputTemplate registered under templates',
        'const B = (props) => props.onChange(1, errors);\nconst templates = { BaseInputTemplate: B };',
      ],
      ['a lowercase widget typed WidgetProps', 'const w = (props: WidgetProps) => props.onChange(1, errors);'],
      [
        'a widget declared inline under widgets',
        'const widgets = { w: function (props) { props.onChange(1, errors); } };',
      ],
      [
        'a widget registered under a quoted key',
        "const W = (props) => props.onChange(1, errors);\nconst widgets = { 'my-widget': W };",
      ],
      [
        'a widget registered under a quoted widgets key',
        "const W = (props) => props.onChange(1, errors);\nconst registry = { 'widgets': { W } };",
      ],
    ])('flags %s given errors', (_, code) => {
      const source = `${utils('FieldProps', 'FieldTemplateProps', 'Widget', 'WidgetProps', 'BaseInputTemplateProps')}${code}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [RAISED] });
    });

    it.each([
      ['given undefined', 'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, undefined);'],
      ['given null', 'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, null);'],
      ['given void 0', 'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, void 0);'],
      ['given {}, a clear', 'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, {});'],
      [
        'given { __errors: [] }, a clear',
        'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, { __errors: [] });',
      ],
      [
        'in an untyped component declared inside a field',
        'const F = (props: FieldProps) => {\n  const Inner = ({ onChange }) => <i onClick={() => onChange(1, 2, errors)} />;\n  return <Inner />;\n};',
      ],
      ['in a widget given no errors', 'const W = ({ onChange, id }: WidgetProps) => onChange(1, undefined, id);'],
      ['in a widget given only a value', 'const W = ({ onChange }: WidgetProps) => onChange(1);'],
      ['given no errors', 'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath);'],
      [
        'in a component of another kind',
        'const T = ({ onChange }: ArrayFieldTemplateProps) => onChange(1, path, errors);',
      ],
      [
        'in a function the file doesn’t give a kind',
        'const F = ({ onChange, fieldPath }) => onChange(1, fieldPath, errors);',
      ],
      ['not the props’ own', 'const F = ({ fieldPath }: FieldProps) => other.onChange(1, fieldPath, errors);'],
      [
        'given { "__errors": [] }, a clear',
        "const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, { '__errors': [] });",
      ],
      [
        'given {} cast',
        'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, {} as ErrorSchema);',
      ],
      [
        'given { __errors: [] } with its list cast',
        'const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, { __errors: [] as string[] });',
      ],
    ])('leaves an onChange alone %s', (_, code) => {
      const source = `${utils('FieldProps', 'ArrayFieldTemplateProps', 'WidgetProps', 'ErrorSchema')}${code}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it.each([
      [
        'a field’s spread in the raise’s place',
        'const F = ({ onChange, fieldPath }: FieldProps) => (...a) => onChange(1, fieldPath, ...a);',
      ],
      [
        'a widget’s spread in the raise’s place',
        'const W = ({ onChange }: WidgetProps) => (v, ...rest) => onChange(v, ...rest);',
      ],
      ['a widget’s spread before it', 'const W = ({ onChange }: WidgetProps) => (...args) => onChange(...args);'],
      [
        'a field’s raise built from a child’s',
        'const F = ({ onChange }: FieldProps) => (name) => (v, p, es) => onChange(v, p, es && { [name]: es });',
      ],
      [
        'a field’s raise spreading a child’s',
        "const F = ({ onChange }: FieldProps) => (v, p, es) => onChange(v, p, { ...es, x: { __errors: ['bad'] } });",
      ],
      [
        'a field’s child raise handed on cast, as v6’s ArrayField does',
        'const F = ({ onChange }: FieldProps) => (v, p, es) => onChange(v, p, es as ErrorSchema);',
      ],
      [
        'a field’s child raise as a key’s value',
        'const F = ({ onChange }: FieldProps) => (name) => (v, p, es, id) => onChange(v, p, { [name]: es }, id);',
      ],
      [
        'a field’s child raise in a branch of a ?:',
        'const F = ({ onChange }: FieldProps) => (v, p, es) => onChange(v, p, es ? { x: es } : undefined);',
      ],
      [
        'a field’s child raise in the else branch of a ?:',
        'const F = ({ onChange }: FieldProps) => (v, p, es) => onChange(v, p, es === undefined ? undefined : { x: es });',
      ],
      [
        'a field’s child raise on the right of an &&',
        'const F = ({ onChange }: FieldProps) => (v, p, es) => onChange(v, p, es !== undefined && { x: es });',
      ],
      [
        'a field’s child raise on the left of an ??',
        'const F = ({ onChange }: FieldProps) => (v, p, es) => onChange(v, p, es ?? {});',
      ],
      [
        'a field’s child raise held in a variable',
        'const F = ({ onChange }: FieldProps) => (v, p, es) => {\n  const next = es && { x: es };\n  onChange(v, p, next);\n};',
      ],
    ])('reports %s as possible, as handing on', (_, code) => {
      const source = `${utils('FieldProps', 'WidgetProps', 'ErrorSchema')}${code}\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: ['possible field-raised-errors-kept-apart-from-validator-errors'],
      });
    });

    it.each([
      [
        'an event’s message',
        '<input onBlur={(e) => onChange(e.target.value, fieldPath, { __errors: [e.target.validationMessage] })} />',
      ],
      [
        'whether an event has a value',
        "<input onChange={(e) => onChange(e.target.value, fieldPath, e.target.value ? undefined : { __errors: ['required'] })} />",
      ],
      [
        'messages a callback is given',
        '<input onBlur={() => check().then((messages) => onChange(1, fieldPath, { __errors: messages }))} />',
      ],
      [
        'a guard on the left of an &&',
        '<input onBlur={(err) => onChange(1, fieldPath, err && { __errors: [err] })} />',
      ],
    ])('flags a field’s own raise built from %s, which hands nothing on', (_, element) => {
      const source = `${utils('FieldProps')}const F = ({ onChange, fieldPath }: FieldProps) => ${element};\n`;
      expect(fix(source)).toEqual({ output: source, entries: [RAISED] });
    });

    it('reads the raise where the onChange’s own component puts it, not the nearest component around the call', () => {
      const source = `${utils('FieldProps', 'WidgetProps')}const F = (props: FieldProps) => {\n  const W = (p: WidgetProps) => props.onChange(1, props.fieldPath, undefined);\n  return <W />;\n};\nconst V = ({ onChange }: WidgetProps) => {\n  const G = (p: FieldProps) => onChange(1, undefined, p.id);\n  return <G />;\n};\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it('reports a child raise at the end of an && chain as possible, beside the errorSchema prop it hands back', () => {
      const source = `${utils('FieldProps')}const F = ({ onChange, errorSchema }: FieldProps) => (name) => (v, p, es) =>\n  onChange(v, p, es && errorSchema && { ...errorSchema, [name]: es });\n`;
      expect(fix(source).entries).toEqual([
        'flagged onchange-error-schema-is-the-field-own-errors',
        'possible field-raised-errors-kept-apart-from-validator-errors',
      ]);
    });

    it('reports a field handing on what a child raised as possible, and what it raises itself as flagged', () => {
      const source = `${utils('FieldProps')}const F = ({ onChange, fieldPath }: FieldProps) => (\n  <SchemaField\n    onChange={(v, p, es, id) => onChange(v, p, es, id)}\n    onBlur={() => onChange(1, fieldPath, { __errors: ['x'] })}\n  />\n);\n`;
      const { entries } = fix(source);
      expect(entries).toEqual(['possible field-raised-errors-kept-apart-from-validator-errors', RAISED]);
    });
  });

  it('leaves an onChange outside a known field alone', () => {
    const source = `${CORE}<Form onChange={(e) => props.onChange(e.formData, path, e.errorSchema)} />;\n`;
    expect(fix(source)).toEqual({ output: source, entries: [] });
  });

  it.each([
    ['this.props behind as', '(this.props as ObjectFieldTemplateProps).fieldPathId.path'],
    ['const { props } = this', '(() => { const { props } = this; return props.fieldPathId.path; })()'],
  ])('takes the kind of a class whose props are read through %s, not of a typed function around it', (_, read) => {
    const source = `${utils('ObjectFieldTemplateProps', 'FieldProps')}import { Component } from 'react';\nclass T extends Component<ObjectFieldTemplateProps> {\n  render() {\n    const Row = (p: FieldProps) => <i>{${read}.join('.')}</i>;\n    return <Row />;\n  }\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('takes the kind of the function whose props a variable is set from behind a cast', () => {
    const source = `${utils('ObjectFieldTemplateProps', 'FieldProps')}function T(props: ObjectFieldTemplateProps) {\n  const Row = (p: FieldProps) => { const { fieldPathId } = props!; return <i>{fieldPathId.path.join('.')}</i>; };\n  return <Row />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it.each([
    ["another object's", '', 'formContext.onChange(1, fieldPathId.path)'],
    ["a helper parameter's", '', 'const emit = (onChange) => onChange(1, fieldPathId.path)'],
    ['an imported', "import { onChange } from './bus';\n", 'onChange(1, fieldPathId.path)'],
  ])("flags .path passed to %s onChange, which isn't the prop", (_, imports, call) => {
    const source = `${utils('FieldProps')}${imports}function F({ fieldPathId, formContext }: FieldProps) {\n  ${call};\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('rewrites .path passed to the onChange prop destructured with a default', () => {
    const { output } = fix(
      `${utils('FieldProps')}const F = ({ fieldPathId, onChange = () => {} }: FieldProps) => onChange(1, fieldPathId.path);\n`,
    );
    expect(output).toBe(
      `${utils('FieldProps')}const F = ({ fieldPath, onChange = () => {} }: FieldProps) => onChange(1, fieldPath);\n`,
    );
  });

  it.each([
    ['an array pattern', '[props.fieldPathId.$id] = ["x"]'],
    ['an object pattern', '({ a: props.fieldPathId.$id } = { a: "x" })'],
    ['a for...of', 'for (props.fieldPathId.$id of ["x"]);'],
  ])('flags a fieldPathId member written through %s', (_, write) => {
    const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  ${write};\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('rewrites .path in a field registered as memo() of a component declared apart', () => {
    const before =
      "import { memo } from 'react';\nconst F = ({ fieldPathId, onChange }) => onChange(1, fieldPathId.path);\nconst fields = { f: memo(F) };\n";
    expect(fix(`${CORE}${before}`).output).toBe(
      `${CORE}${before.replace('fieldPathId, ', 'fieldPath, ').replace('fieldPathId.path', 'fieldPath')}`,
    );
  });

  it('flags a write into .path, which fieldPathToList() would make into a write to a copy', () => {
    const source = `${utils('FieldProps')}function F({ fieldPathId }: FieldProps) {\n  fieldPathId.path[0] = 'x';\n  return null;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('flags .path on a function parameter registered as a field, which is the component, not its props', () => {
    const source = `${CORE}${utils('FieldProps')}function withField(Custom) {\n  console.log(Custom.fieldPathId.path);\n  return <Form fields={{ custom: Custom }} />;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
  });

  it('leaves a file without @rjsf imports alone', () => {
    const source = 'const T = (props) => props.fieldPathId.$id;\n';
    expect(fix(source)).toEqual({ output: source, entries: [] });
  });

  it('gives its line from its node, after form-props joined that line to the one above', () => {
    const source = `${CORE}const a = <Form\n  liveValidate={false}\n  liveOmit={false} onChange={(e) => e.fieldPathId} />;\n`;
    const { entries } = transformSource(source, { file: 'App.tsx' });
    expect(entries.map(({ transform, line }) => `${transform} ${line}`)).toEqual([
      'form-props 3',
      'form-props 4',
      'field-path 4',
    ]);
  });

  describe('a .path handed on with onChange inside a value, or through a class member', () => {
    it.each([
      ['a context value', 'return <Ctx.Provider value={{ path: fieldPathId.path, onChange }} />;'],
      ['an object stored first', 'const api = { onChange, path: fieldPathId.path };\n  return <Child api={api} />;'],
      ['an object argument', 'update({ cb: onChange, path: fieldPathId.path });'],
      ['an array argument', 'update([onChange, fieldPathId.path]);'],
      ['a conditional', 'return <Child path={fieldPathId.path} onChange={readonly ? undefined : onChange} />;'],
      ['a logical expression', 'return <Child path={fieldPathId.path} onChange={!readonly && onChange} />;'],
      [
        'an object method',
        'return <Ctx.Provider value={{ path: fieldPathId.path, handle(v, p) { onChange(v, p); } }} />;',
      ],
      ['an array spread', 'const handlers = [onChange];\n  update([...handlers, fieldPathId.path]);'],
      [
        'a handler that hands the prop on in an object',
        'return <Child path={fieldPathId.path} onChange={(v, p) => update({ onChange }, v, p)} />;',
      ],
      [
        'a handler that hands the prop on under a key',
        'return <Child path={fieldPathId.path} onChange={(v, p) => update({ cb: onChange }, v, p)} />;',
      ],
      [
        'a handler that hands on an object held in a variable',
        'const handlers = { onChange };\n  return <Child path={fieldPathId.path} onChange={(v, p) => update(handlers, v, p)} />;',
      ],
      [
        'a handler that hands on a bound copy of the prop',
        'return <Child path={fieldPathId.path} onChange={(v, p) => update(onChange.bind(null), v, p)} />;',
      ],
      [
        'a handler that calls a copy of the prop bound to a value',
        "const send = onChange.bind(null, 'x');\n  return <Child path={fieldPathId.path} onChange={(p) => send(p)} />;",
      ],
      [
        'a handler that hands the prop on in an array',
        'return <Child path={fieldPathId.path} onChange={(v, p) => update([onChange], v, p)} />;',
      ],
      [
        'a debounced copy of the prop',
        'const send = debounce(onChange, 300);\n  return <input onChange={(e) => send(e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a handler that calls a debounced copy of the prop',
        'const send = debounce(onChange, 300);\n  return <Child path={fieldPathId.path} onChange={(v, p) => send(v, p)} />;',
      ],
      [
        'a debounced copy of the prop in useCallback()',
        'const send = useCallback(debounce(onChange, 300), [onChange]);\n  return <input onChange={(e) => send(e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a ref made from the prop',
        'const onChangeRef = useRef(onChange);\n  return <input onChange={(e) => onChangeRef.current(e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a handler that calls a ref given the prop later',
        'const onChangeRef = useRef(null);\n  onChangeRef.current = onChange;\n  return <Child path={fieldPathId.path} onChange={(v, p) => onChangeRef.current(v, p)} />;',
      ],
      [
        'a ref given the prop later, handed on whole',
        'const onChangeRef = useRef(null);\n  onChangeRef.current ??= onChange;\n  return <Child path={fieldPathId.path} onChangeRef={onChangeRef} />;',
      ],
      [
        "a custom hook's ref of the prop",
        'const onChangeRef = useLatest(onChange);\n  return <Child path={fieldPathId.path} onChange={(v, p) => onChangeRef.current(v, p)} />;',
      ],
      [
        'a handler that hands on a copy assigned after its declaration',
        'let send;\n  send = onChange.bind(null);\n  return <Child path={fieldPathId.path} onChange={(v, p) => update(send, v, p)} />;',
      ],
      [
        'a handler that hands on a debounced copy of the prop',
        'const send = debounce(onChange, 300);\n  return <Child path={fieldPathId.path} onChange={(v, p) => update(send, v, p)} />;',
      ],
      [
        'a handler that hands on a ref of the prop',
        'const onChangeRef = useRef(onChange);\n  return <Child path={fieldPathId.path} onChange={(v, p) => update(onChangeRef, v, p)} />;',
      ],
      [
        'a ref of a copy bound to a value',
        "const onChangeRef = useRef(onChange.bind(null, 'x'));\n  return <Child path={fieldPathId.path} onChange={(p) => onChangeRef.current(p)} />;",
      ],
      [
        'a debounced copy bound to a value',
        "const send = debounce(onChange.bind(null, 'x'), 300);\n  return <Child path={fieldPathId.path} onChange={(p) => send(p)} />;",
      ],
      [
        'a .call() of a copy bound to a value',
        "const send = onChange.bind(null, 'x');\n  return <Child path={fieldPathId.path} onChange={(p) => send.call(null, p)} />;",
      ],
      [
        'an .apply() of a copy bound to a value',
        "const send = onChange.bind(null, 'x');\n  return <Child path={fieldPathId.path} onChange={(p) => send.apply(null, [p])} />;",
      ],
      [
        'a handler that calls a bound copy of the prop',
        'const send = onChange.bind(null);\n  return <Child path={fieldPathId.path} onChange={(v, p) => send(v, p)} />;',
      ],
      [
        'a handler that calls the prop through a fallback',
        'return (\n    <Child\n      path={fieldPathId.path}\n      onChange={(v, p) => {\n        const cb = onChange || noop;\n        cb(v, p);\n      }}\n    />\n  );',
      ],
      [
        'a handler that calls the prop through a conditional',
        'return <Child path={fieldPathId.path} onChange={(v, p) => (readonly ? noop : onChange)(v, p)} />;',
      ],
      [
        'a handler whose destructured parameter defaults to the prop',
        'return <Child path={fieldPathId.path} onChange={({ value, path, cb = onChange }) => cb(value, path)} />;',
      ],
      [
        'a handler that gives a helper one object through .call()',
        'const emit = (c) => onChange(c.value, c.path);\n  return <Child path={fieldPathId.path} onChange={(c) => emit.call(null, c)} />;',
      ],
      [
        'a handler that calls a helper through .call()',
        'const emit = (a, b) => onChange(a, b);\n  return <Child path={fieldPathId.path} onChange={(v, p) => emit.call(null, v, p)} />;',
      ],
      [
        'a handler that hands the prop on',
        'return <Child path={fieldPathId.path} onChange={(v, p) => update(onChange, v, p)} />;',
      ],
      [
        'a one-value handler that hands the prop on',
        'return <Child path={fieldPathId.path} onChange={(c) => update(onChange, c)} />;',
      ],
      [
        'a handler that spreads into the prop’s bind()',
        'return <Child path={fieldPathId.path} onChange={(...a) => onChange.bind(...a)()} />;',
      ],
      [
        'a handler that calls the prop’s bind()',
        'return <Child path={fieldPathId.path} onChange={(v, p) => onChange.bind(null)(v, p)} />;',
      ],
      [
        'a handler whose parameter defaults to the prop',
        'return <Child path={fieldPathId.path} onChange={(c, cb = onChange) => cb(c.value, c.path)} />;',
      ],
      [
        'a handler that passes on its one object’s path',
        'return <Child path={fieldPathId.path} onChange={(change) => onChange(change.value, change.path)} />;',
      ],
      [
        'a useCallback()’d handler that passes on its one object’s path',
        'const cb = useCallback((c) => onChange(c.value, c.path), [onChange]);\n  return <Child path={fieldPathId.path} onChange={cb} />;',
      ],
      ['an argument beside one', 'update((c) => onChange(c.value, c.path), fieldPathId.path);'],
      [
        'a handler that forwards through call()',
        'return <Child path={fieldPathId.path} onChange={(v, p) => onChange.call(null, v, p)} />;',
      ],
      [
        'a handler that forwards through apply()',
        'return <Child path={fieldPathId.path} onChange={(...a) => onChange.apply(null, a)} />;',
      ],
      [
        'a handler that spreads into call()’s this',
        'return <Child path={fieldPathId.path} onChange={(...a) => onChange.call(...a)} />;',
      ],
      [
        'a ref given a copy bound to a value later',
        "const r = useRef(null);\n  r.current = onChange.bind(null, 'x');\n  return <Child path={fieldPathId.path} onChange={(p) => r.current(p)} />;",
      ],
      [
        'a ref an effect gives a copy bound to a value',
        "const r = useRef(null);\n  useEffect(() => {\n    r.current = onChange.bind(null, 'x');\n  });\n  return <Child path={fieldPathId.path} onChange={(p) => r.current(p)} />;",
      ],
      [
        'a let given a copy bound to a value later',
        "let send;\n  send = onChange.bind(null, 'x');\n  return <Child path={fieldPathId.path} onChange={(p) => send(p)} />;",
      ],
      [
        'a let given a debounced copy bound to a value later',
        "let send = null;\n  send = debounce(onChange.bind(null, 'x'), 300);\n  return <Child path={fieldPathId.path} onChange={(p) => send(p)} />;",
      ],
      [
        'a call of the prop held under a key',
        'const h = { cb: onChange };\n  return <input onChange={(e) => h.cb(e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a call of the prop held in an array',
        'const cbs = [onChange];\n  return <input onChange={(e) => cbs[0](e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a call of the prop held in an object useMemo() gives',
        'const h = useMemo(() => ({ cb: onChange }), [onChange]);\n  return <input onChange={(e) => h.cb(e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a call of the prop held in an object on a ref',
        'const r = useRef({ cb: onChange });\n  return <input onChange={(e) => r.current.cb(e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a call of the prop held in a nested object',
        'const h = { a: { b: onChange } };\n  return <input onChange={(e) => h.a.b(e.target.value, fieldPathId.path)} />;',
      ],
      [
        'a helper that calls its parameter, given the prop',
        'const handle = (cb) => cb(1, fieldPathId.path);\n  return <input onChange={() => handle(onChange)} />;',
      ],
      [
        'a helper that calls its parameter through call()',
        'const handle = (cb) => cb.call(null, 1, fieldPathId.path);\n  return <input onChange={() => handle(onChange)} />;',
      ],
      [
        'a helper that calls a name destructured from its parameter',
        'const handle = ({ cb }) => cb(1, fieldPathId.path);\n  return <input onChange={() => handle({ cb: onChange })} />;',
      ],
      [
        'a copy bound to a value held under a key',
        "const h = { cb: onChange.bind(null, 'x') };\n  return <Child path={fieldPathId.path} onChange={(p) => h.cb(p)} />;",
      ],
      [
        'a copy bound to a value held in an array',
        "const cbs = [onChange.bind(null, 'x')];\n  return <Child path={fieldPathId.path} onChange={(p) => cbs[0](p)} />;",
      ],
      [
        'a copy bound to a value stored under a key later',
        "const h = {};\n  h.cb = onChange.bind(null, 'x');\n  return <Child path={fieldPathId.path} onChange={(p) => h.cb(p)} />;",
      ],
      [
        'a call of the prop stored under a key later',
        'const h = {};\n  h.cb = onChange;\n  return <input onChange={(e) => h.cb(e.target.value, fieldPathId.path)} />;',
      ],
    ])('flags it in %s', (_, body) => {
      const source = `${utils('FieldProps')}function F({ fieldPathId, onChange, readonly }: FieldProps) {\n  ${body}\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it('flags it beside a handler that spreads its arguments, whose raise is possible', () => {
      const source = `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return (\n    <Child\n      path={fieldPathId.path}\n      onChange={function () {\n        onChange(...arguments);\n      }}\n    />\n  );\n}\n`;
      expect(fix(source)).toEqual({
        output: source,
        entries: [`flagged ${SLUG}`, 'possible field-raised-errors-kept-apart-from-validator-errors'],
      });
    });

    it.each([
      ['a class field', 'handleChange = (value, path) => this.props.onChange(value, path);', 'this.handleChange'],
      [
        'a private class field',
        '#handleChange = (value, path) => this.props.onChange(value, path);',
        'this.#handleChange',
      ],
      ['a bound class field a handler calls', 'send = this.props.onChange.bind(null);', '(v, p) => this.send(v, p)'],
      ['a class field bound to a value', "send = this.props.onChange.bind(null, 'x');", '(p) => this.send(p)'],
      [
        'a handler the constructor sets',
        'constructor(props) {\n    super(props);\n    this.send = (v, p) => props.onChange(v, p);\n  }',
        'this.send',
      ],
      [
        'a ref member componentDidMount gives the prop',
        'ref = createRef();\n  componentDidMount() {\n    this.ref.current = this.props.onChange;\n  }',
        '(v, p) => this.ref.current(v, p)',
      ],
      [
        'a ref member made from the prop',
        'ref = { current: this.props.onChange };',
        '(v, p) => this.ref.current(v, p)',
      ],
      [
        'a bound copy componentDidMount sets',
        'componentDidMount() {\n    this.send = this.props.onChange.bind(null);\n  }\n  componentWillUnmount() {\n    this.send = null;\n  }',
        '(v, p) => this.send(v, p)',
      ],
      [
        'a placeholder field the constructor sets',
        'send = null;\n  constructor(props) {\n    super(props);\n    this.send = props.onChange.bind(null);\n  }',
        '(v, p) => this.send(v, p)',
      ],
      [
        'a bound copy the constructor sets',
        'send;\n  constructor(props) {\n    super(props);\n    this.send = props.onChange.bind(null);\n  }',
        '(v, p) => this.send(v, p)',
      ],
      [
        'a bound copy componentDidMount sets before another method replaces it',
        'componentDidMount() {\n    this.send = this.props.onChange.bind(null);\n  }\n  componentWillUnmount() {\n    this.send = noop;\n  }',
        '(v, p) => this.send(v, p)',
      ],
      [
        'a bound copy the constructor sets with ??=',
        'constructor(props) {\n    super(props);\n    this.send ??= props.onChange.bind(null);\n  }',
        '(v, p) => this.send(v, p)',
      ],
      [
        'a bound copy the constructor sets beside an object method’s own this.send',
        'constructor(props) {\n    super(props);\n    this.send = props.onChange.bind(null);\n    this.other = { init() {\n      this.send = noop;\n    } };\n  }',
        '(v, p) => this.send(v, p)',
      ],
      [
        'a debounced copy the constructor sets',
        'constructor(props) {\n    super(props);\n    this.send = debounce(props.onChange, 300);\n  }',
        '(v, p) => this.send(v, p)',
      ],
      [
        'a copy the constructor binds to a value after clearing it',
        "constructor(props) {\n    super(props);\n    this.send = null;\n    this.send = props.onChange.bind(null, 'x');\n  }",
        '(p) => this.send.call(null, p)',
      ],
      [
        'a debounced class field taking one object',
        'send = debounce((c) => this.props.onChange(c.value, c.path), 100);',
        '(c) => this.send(c)',
      ],
      ['a debounced copy of the prop', 'send = debounce(this.props.onChange, 100);', '(v, p) => this.send(v, p)'],
      [
        'a bound private method',
        '#handleChange(value, path) {\n    this.props.onChange(value, path);\n  }',
        'this.#handleChange.bind(this)',
      ],
      ['a class field handing on the props', 'handleChange = (c) => update(this.props, c);', 'this.handleChange'],
      [
        'a class field taking one object',
        'handleChange = (c) => this.props.onChange(c.value, c.path);',
        'this.handleChange',
      ],
      [
        'a bound method',
        'handleChange(value, path) {\n    this.props.onChange(value, path);\n  }',
        'this.handleChange.bind(this)',
      ],
      [
        'a field bound to no value that componentDidMount binds to one',
        "send = this.props.onChange.bind(null);\n  componentDidMount() {\n    this.send = this.props.onChange.bind(null, 'x');\n  }",
        '(p) => this.send(p)',
      ],
      [
        'a member componentDidMount binds to a value and componentDidUpdate to none',
        "componentDidMount() {\n    this.send = this.props.onChange.bind(null, 'x');\n  }\n  componentDidUpdate() {\n    this.send = this.props.onChange.bind(null);\n  }",
        '(p) => this.send(p)',
      ],
      [
        'a ref member componentDidMount gives a copy bound to a value',
        "r = createRef();\n  componentDidMount() {\n    this.r.current = this.props.onChange.bind(null, 'x');\n  }",
        '(p) => this.r.current(p)',
      ],
      [
        'a class field holding a copy bound to a value under a key',
        "h = { cb: this.props.onChange.bind(null, 'x') };",
        '(p) => this.h.cb(p)',
      ],
    ])('flags it beside %s that calls onChange', (_, member, handler) => {
      const source = `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  ${member}\n  render() {\n    return <Child path={this.props.fieldPathId.path} onChange={${handler}} />;\n  }\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it.each([
      ['destructures one value', '({ target }) => onChange(target.value)'],
      ['gathers one value into an object rest', '({ ...e }) => onChange(e.target.value)'],
      ['forwards one value through .call()', '(e) => onChange.call(null, e.target.value)'],
      ['forwards one value through .apply()', '(e) => onChange.apply(null, [e.target.value])'],
      ['gives one value through a fallback', '(e) => (onChange || noop)(e.target.value)'],
      ['gives the prop’s bind() one value', '(e) => onChange.bind(null)(e.target.value)'],
      ['declares TypeScript’s this', 'function (this: void, e) {\n    onChange(e.target.value);\n  }'],
      ['gives onChange nothing', '() => onChange()'],
    ])('flags it, as in any component with onChange, beside a handler that %s', (_, handler) => {
      const { entries } = fix(
        `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  return <Child path={fieldPathId.path} onChange={${handler}} />;\n}\n`,
      );
      expect(entries).toEqual([`flagged ${SLUG}`]);
    });

    it.each([
      [
        'a spread of the props',
        'function F(props: FieldProps) {\n  return <Child path={props.fieldPathId.path} onChange={(v, p) => update({ ...props }, v, p)} />;\n}',
      ],
      [
        'a rest that keeps onChange',
        'function F({ fieldPathId, ...rest }: FieldProps) {\n  return <Child path={fieldPathId.path} onChange={(v, p) => update(rest, v, p)} />;\n}',
      ],
    ])('flags it beside a handler that hands on %s', (_, code) => {
      const source = `${utils('FieldProps')}${code}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it('flags it passed to a private method that calls onChange', () => {
      const source = `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  #send(value, path) {\n    this.props.onChange(value, path);\n  }\n  render() {\n    return <input onChange={(e) => this.#send(e.target.value, this.props.fieldPathId.path)} />;\n  }\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it('flags it handed to a debounced copy of props.onChange', () => {
      const source = `${utils('FieldProps')}function F(props: FieldProps) {\n  const send = debounce(props.onChange, 300);\n  return <input onChange={(e) => send(e.target.value, props.fieldPathId.path)} />;\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it.each([
      [
        'a useCallback() that gives the prop one value',
        'const send = useCallback((e) => onChange(e.target.value), [onChange]);\n  return <Child path={fieldPathId.path} onChange={send} />;',
      ],
      [
        'a value memoised on the prop',
        'const label = useMemo(format, [onChange]);\n  return <Child path={fieldPathId.path} label={label} />;',
      ],
      [
        'a bound copy given one value through .apply()',
        'const send = onChange.bind(null);\n  return <Child path={fieldPathId.path} onChange={(v) => send.apply(null, [v])} />;',
      ],
      [
        'a ref that never holds the prop',
        'const otherRef = useRef(null);\n  return <Child path={fieldPathId.path} onChange={(v, p) => otherRef.current(v, p)} />;',
      ],
      [
        'a member of an object that doesn’t hold the prop',
        'const h = { log: console.log };\n  return <Child path={fieldPathId.path} onChange={(v, p) => h.log(v, p)} />;',
      ],
    ])('flags it, as in any component with onChange, beside %s', (_, body) => {
      const { entries } = fix(
        `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  ${body}\n}\n`,
      );
      expect(entries).toEqual([`flagged ${SLUG}`]);
    });

    it.each([
      [
        'a member only an object method’s own this sets to the prop',
        'componentDidMount() {\n    this.send = noop;\n    this.other = { init() {\n      this.send = this.props.onChange.bind(null);\n    } };\n  }\n  componentWillUnmount() {\n    this.send = noop;\n  }',
      ],
      [
        'a ref member that never holds the prop',
        'ref = createRef();\n  other = createRef();\n  componentDidMount() {\n    this.ref.current = noop;\n    this.other.current = this.props.onChange;\n  }\n  send = (v, p) => this.ref.current(v, p);',
      ],
    ])('flags it, as in any component with onChange, beside %s', (_, members) => {
      const { entries } = fix(
        `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  ${members}\n  render() {\n    return <Child path={this.props.fieldPathId.path} onChange={(v, p) => this.send(v, p)} />;\n  }\n}\n`,
      );
      expect(entries).toEqual([`flagged ${SLUG}`]);
    });

    it('flags it given to another prop the component destructures, which may call onChange', () => {
      const source = `${utils('FieldProps')}function F({ fieldPathId, renderPath }: FieldProps) {\n  return renderPath(fieldPathId.path);\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it.each([
      [
        'a class field holding the prop under a key',
        'handlers = { change: this.props.onChange };',
        'this.handlers.change',
      ],
      [
        'an object the constructor stores the prop in',
        'constructor(props) {\n    super(props);\n    this.h = { cb: props.onChange };\n  }',
        'this.h.cb',
      ],
      ['a helper class field that calls its parameter', 'handle = (cb) => cb(1, this.props.fieldPathId.path);', ''],
    ])('flags it given to a call through %s', (_, member, callee) => {
      const call = callee
        ? `(e) => ${callee}(e.target.value, this.props.fieldPathId.path)`
        : '() => this.handle(this.props.onChange)';
      const source = `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  ${member}\n  render() {\n    return <input onChange={${call}} />;\n  }\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it('flags it, as in any component with onChange, beside a one-value call of a bound class field', () => {
      const { entries } = fix(
        `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  send = this.props.onChange.bind(null);\n  render() {\n    return <Child path={this.props.fieldPathId.path} onChange={(v) => this.send(v)} />;\n  }\n}\n`,
      );
      expect(entries).toEqual([`flagged ${SLUG}`]);
    });

    it('flags it, as in any component with onChange, beside a class member that takes one value', () => {
      const { entries } = fix(
        `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  handleChange = (e) => this.props.onChange(e.target.value);\n  render() {\n    return <Child path={this.props.fieldPathId.path} onChange={this.handleChange} />;\n  }\n}\n`,
      );
      expect(entries).toEqual([`flagged ${SLUG}`]);
    });
  });

  it('leaves a hook’s props.fieldPathId dependency, and flags it, where a read in the hook is flagged', () => {
    const source = `${utils('FieldProps')}import { useEffect } from 'react';\nfunction F(props: FieldProps) {\n  useEffect(() => log(props.fieldPathId.name), [props.fieldPathId]);\n  return null;\n}\n`;
    expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`, `flagged ${SLUG}`] });
  });

  describe('a .path kept on a member or in state', () => {
    it.each([
      [
        'a ref’s current',
        'const pathRef = useRef([]);\n  pathRef.current = fieldPathId.path;\n  return <input onChange={(e) => onChange(e.target.value, pathRef.current)} />;',
      ],
      [
        'a ref’s current, through concat()',
        "const pathRef = useRef([]);\n  pathRef.current = fieldPathId.path.concat('x');\n  return <input onChange={(e) => onChange(e.target.value, pathRef.current)} />;",
      ],
      [
        'a ref’s current, through a variable',
        'const pathRef = useRef([]);\n  const path = fieldPathId.path;\n  pathRef.current = path;\n  return <input onChange={(e) => onChange(e.target.value, pathRef.current)} />;',
      ],
      [
        'an object’s member',
        "const store = {};\n  store.path = [...fieldPathId.path, 'x'];\n  return <input onChange={(e) => onChange(e.target.value, store.path)} />;",
      ],
      [
        'state, through a useState() setter in an effect',
        'const [path, setPath] = useState([]);\n  useEffect(() => {\n    setPath(fieldPathId.path);\n  }, [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, path)} />;',
      ],
      [
        'state, through useReducer()’s dispatch',
        "const [state, dispatch] = useReducer(reducer, { path: [] });\n  useEffect(() => {\n    dispatch({ type: 'path', path: fieldPathId.path });\n  }, [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, state.path)} />;",
      ],
      [
        'state, through a setter wrapped in useCallback()',
        'const [path, setPath] = useState([]);\n  const remember = useCallback((p) => setPath(p), []);\n  remember(fieldPathId.path);\n  return <input onChange={(e) => onChange(e.target.value, path)} />;',
      ],
      [
        'state, through a setter read as [1]',
        'const state = useState([]);\n  const setPath = state[1];\n  setPath(fieldPathId.path);\n  return <input onChange={(e) => onChange(e.target.value, state[0])} />;',
      ],
      [
        'a ref’s current, through a destructuring default',
        'const pathRef = useRef([]);\n  [pathRef.current = fieldPathId.path] = [];\n  return <input onChange={(e) => onChange(e.target.value, pathRef.current)} />;',
      ],
      [
        'a ref’s current, through two variables',
        'const pathRef = useRef([]);\n  const path = [...fieldPathId.path];\n  const copy = path;\n  pathRef.current = copy;\n  return <input onChange={(e) => onChange(e.target.value, pathRef.current)} />;',
      ],
      [
        'state, through a useState() setter’s updater',
        'const [path, setPath] = useState([]);\n  useEffect(() => {\n    setPath(() => fieldPathId.path);\n  }, [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, path)} />;',
      ],
    ])('flags it kept in %s', (_, body) => {
      const source = `${utils('FieldProps')}import { useCallback, useEffect, useReducer, useRef, useState } from 'react';\nfunction F({ fieldPathId, onChange }: FieldProps) {\n  ${body}\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it.each([
      ['a member of this', 'componentDidMount() {\n    this.path = this.props.fieldPathId.path;\n  }', 'this.path'],
      [
        'state, through an object in a variable',
        'componentDidMount() {\n    const path = this.props.fieldPathId.path;\n    const next = { path };\n    this.setState(next);\n  }',
        'this.state.path',
      ],
      [
        'state, through setState()',
        'componentDidMount() {\n    this.setState({ path: this.props.fieldPathId.path });\n  }',
        'this.state.path',
      ],
      [
        'state, through setState()’s updater',
        'componentDidMount() {\n    this.setState(() => ({ path: this.props.fieldPathId.path }));\n  }',
        'this.state.path',
      ],
      ['a class field', 'path = this.props.fieldPathId.path;', 'this.path'],
      ['a class field’s state', 'state = { path: this.props.fieldPathId.path };', 'this.state.path'],
    ])('flags it kept in %s', (_, member, read) => {
      const source = `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  ${member}\n  render() {\n    return <input onChange={(e) => this.props.onChange(e.target.value, ${read})} />;\n  }\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it.each([
      [
        'joined into state',
        "const [label, setLabel] = useState('');\n  useEffect(() => {\n    setLabel(fieldPathId.path.join('.'));\n  }, [fieldPathId]);",
      ],
      ['joined onto a ref', "const labelRef = useRef('');\n  labelRef.current = fieldPathId.path.join('.');"],
      [
        'joined into a variable kept on a ref',
        "const labelRef = useRef('');\n  const label = fieldPathId.path.join('.');\n  labelRef.current = label;",
      ],
    ])('still rewrites it %s', (_, body) => {
      const { entries } = fix(
        `${utils('FieldProps')}import { useEffect, useRef, useState } from 'react';\nfunction F({ fieldPathId }: FieldProps) {\n  ${body}\n  return null;\n}\n`,
      );
      expect(entries).not.toContain(`flagged ${SLUG}`);
    });
  });

  describe('a .path read in a function whose result is kept', () => {
    it.each([
      [
        'useMemo',
        "const childPath = useMemo(() => [...fieldPathId.path, 'x'], [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, childPath)} />;",
      ],
      [
        'useMemo as a context value',
        'const value = useMemo(() => ({ path: fieldPathId.path, onChange }), [fieldPathId, onChange]);\n  return <Ctx.Provider value={value} />;',
      ],
      [
        'a getter',
        'const getPath = () => fieldPathId.path;\n  return <input onChange={(e) => onChange(e.target.value, getPath())} />;',
      ],
      [
        'useCallback',
        'const getPath = useCallback(() => fieldPathId.path, [fieldPathId]);\n  return <Child getPath={getPath} />;',
      ],
      [
        'a function declaration',
        'function getPath() {\n    return fieldPathId.path;\n  }\n  return <input onChange={(e) => onChange(e.target.value, getPath())} />;',
      ],
      [
        'useMemo through concat()',
        "const childPath = useMemo(() => fieldPathId.path.concat('x'), [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, childPath)} />;",
      ],
      [
        'a getter through slice()',
        'const getParent = () => fieldPathId.path.slice(0, -1);\n  return <input onChange={(e) => onChange(e.target.value, getParent())} />;',
      ],
      [
        'useMemo through a variable it returns',
        "const childPath = useMemo(() => {\n    const path = [...fieldPathId.path, 'x'];\n    return path;\n  }, [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, childPath)} />;",
      ],
      [
        'useReducer’s init function',
        'const [state] = useReducer(reducer, null, () => fieldPathId.path);\n  return <input onChange={(e) => onChange(e.target.value, state)} />;',
      ],
      [
        'useMemo through sort()',
        'const childPath = useMemo(() => fieldPathId.path.slice().sort(), [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, childPath)} />;',
      ],
      [
        'useMemo through a variable assigned later',
        "const childPath = useMemo(() => {\n    let path;\n    path = [...fieldPathId.path, 'x'];\n    return path;\n  }, [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, childPath)} />;",
      ],
      [
        'useMemo as concat()’s argument',
        "const childPath = useMemo(() => ['root'].concat(fieldPathId.path), [fieldPathId]);\n  return <input onChange={(e) => onChange(e.target.value, childPath)} />;",
      ],
      [
        'a getter returning a variable another callback also returns',
        "const path = [...fieldPathId.path, 'x'];\n  const labels = items.map(() => path);\n  const getPath = () => path;\n  return <input onChange={(e) => onChange(e.target.value, getPath())} />;",
      ],
      [
        'useState’s initialiser',
        'const [path] = useState(() => fieldPathId.path);\n  return <input onChange={(e) => onChange(e.target.value, path)} />;',
      ],
      [
        'an object’s method',
        'const api = { getPath() {\n    return fieldPathId.path;\n  } };\n  return <input onChange={(e) => onChange(e.target.value, api.getPath())} />;',
      ],
      [
        'an object’s property',
        'const api = { getPath: () => fieldPathId.path };\n  return <input onChange={(e) => onChange(e.target.value, api.getPath())} />;',
      ],
      [
        'a getter assigned after its declaration',
        "let getPath;\n  getPath = () => [...fieldPathId.path, 'x'];\n  return <input onChange={(e) => onChange(e.target.value, getPath())} />;",
      ],
      [
        'a getter kept on a ref',
        "const ref = useRef(null);\n  ref.current = () => [...fieldPathId.path, 'x'];\n  return <input onChange={(e) => onChange(e.target.value, ref.current())} />;",
      ],
    ])('flags it in %s, whose result may reach onChange', (_, body) => {
      const source = `${utils('FieldProps')}import { useCallback, useMemo, useState } from 'react';\nfunction F({ fieldPathId, onChange }: FieldProps) {\n  ${body}\n}\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toContain(`flagged ${SLUG}`);
      expect(entries).not.toContain(`fixed ${SLUG}`);
    });

    it.each([
      ['a class field', 'getPath = () => this.props.fieldPathId.path;'],
      ['a class method', "getPath() {\n    return [...this.props.fieldPathId.path, 'x'];\n  }"],
      ['a class method through concat()', "getPath() {\n    return this.props.fieldPathId.path.concat('x');\n  }"],
      ['a private class method', '#getPath() {\n    return this.props.fieldPathId.path;\n  }', '#getPath'],
      ['a private class field', '#getPath = () => this.props.fieldPathId.path;', '#getPath'],
      [
        'a getter the constructor assigns',
        "constructor(props) {\n    super(props);\n    this.getPath = () => [...this.props.fieldPathId.path, 'x'];\n  }",
      ],
      [
        'a function the constructor assigns',
        "constructor(props) {\n    super(props);\n    this.getPath = function () {\n      return this.props.fieldPathId.path.concat('x');\n    };\n  }",
      ],
      [
        'a getter componentDidMount assigns',
        "componentDidMount() {\n    this.getPath = () => [...this.props.fieldPathId.path, 'x'];\n  }",
      ],
    ])('flags it in %s, whose result may reach onChange', (_, member, name = 'getPath') => {
      const source = `${utils('FieldProps')}import { Component } from 'react';\nclass F extends Component<FieldProps> {\n  ${member}\n  render() {\n    return <input onChange={(e) => this.props.onChange(e.target.value, this.${name}())} />;\n  }\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [`flagged ${SLUG}`] });
    });

    it('still rewrites it in the component’s own body and in an inline function', () => {
      const { entries } = fix(
        `${utils('FieldProps')}const F = ({ fieldPathId }: FieldProps) => <i title={fieldPathId.path.join('.')} onClick={() => log(fieldPathId.path.length)} />;\n`,
      );
      expect(entries).toEqual([`fixed ${SLUG}`, `fixed ${SLUG}`]);
    });

    it.each([
      ['a stored handler', 'const onClick = () => log(fieldPathId.path.length);'],
      ['a useMemo that joins it', "const label = useMemo(() => fieldPathId.path.join('.'), [fieldPathId]);"],
      [
        'a useCallback that tracks it',
        'const onClick = useCallback(() => {\n    track(fieldPathId.path.length);\n  }, [fieldPathId]);',
      ],
    ])('still rewrites it used, not returned, in %s', (_, line) => {
      const { entries } = fix(
        `${utils('FieldProps')}import { useCallback, useMemo } from 'react';\nfunction F({ fieldPathId }: FieldProps) {\n  ${line}\n  return null;\n}\n`,
      );
      expect(entries).not.toContain(`flagged ${SLUG}`);
    });
  });
});
