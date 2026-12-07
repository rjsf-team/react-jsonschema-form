import { transformSource } from '../src/v7/index.ts';

const utils = (...names: string[]) => `import { ${names.join(', ')} } from '@rjsf/utils';\n`;
const CORE = "import Form from '@rjsf/core';\n";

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
        'a variable typed Field',
        `${utils('Field')}const F: Field = ({ fieldPathId }) => <i>{fieldPathId.path.join('.')}</i>;\n`,
        `${utils('Field', 'fieldPathToList')}const F: Field = ({ fieldPath }) => <i>{fieldPathToList(fieldPath).join('.')}</i>;\n`,
      ],
      [
        'a class over FieldTemplateProps',
        `${utils('FieldTemplateProps')}import { Component } from 'react';\nclass T extends Component<FieldTemplateProps> {\n  render() {\n    return <label htmlFor={this.props.fieldPathId.$id}>{this.props.fieldPathId.path}</label>;\n  }\n}\n`,
        `${utils('fieldPathToList', 'FieldTemplateProps')}import { Component } from 'react';\nclass T extends Component<FieldTemplateProps> {\n  render() {\n    return <label htmlFor={this.props.id}>{fieldPathToList(this.props.fieldPath)}</label>;\n  }\n}\n`,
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
    ['in its constructor', '  constructor(props) {\n    super(props);\n    this.p = props.fieldPathId.path;\n  }'],
    ['taken from this', '  render() {\n    const { props } = this;\n    return props.fieldPathId.path;\n  }'],
    [
      'taken from this in its constructor',
      '  constructor(p) {\n    super(p);\n    const { props } = this;\n    this.p = props.fieldPathId.path;\n  }',
    ],
    [
      'cast from this.props',
      '  render() {\n    const props = this.props as FieldProps;\n    return props.fieldPathId.path;\n  }',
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

  it('reads .path as a list through fieldPathToList() anywhere but onChange’s second argument', () => {
    const { output, entries } = fix(
      `${utils('FieldProps')}function F({ fieldPathId, onChange }: FieldProps) {\n  onChange(1, fieldPathId.path);\n  return [fieldPathId.path.length, fieldPathId.path[0], [...fieldPathId.path, 'x']];\n}\n`,
    );
    expect(output).toBe(
      `${utils('fieldPathToList', 'FieldProps')}function F({ fieldPath, onChange }: FieldProps) {\n  onChange(1, fieldPath);\n  return [fieldPathToList(fieldPath).length, fieldPathToList(fieldPath)[0], [...fieldPathToList(fieldPath), 'x']];\n}\n`,
    );
    expect(entries).toEqual(Array(4).fill(`fixed ${SLUG}`));
  });

  it('uses fieldPathToList where it is imported, and flags a list read where it can’t be added', () => {
    expect(
      fix(
        `${utils('FieldProps', 'fieldPathToList as toList')}const F = (props: FieldProps) => props.fieldPathId.path;\n`,
      ).output,
    ).toContain('=> toList(props.fieldPath);');
    const source = `${CORE}const F = (props) => props.fieldPathId.path;\n<Form fields={{ f: F }} />;\n`;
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

  it('flags an onChange handed the errorSchema prop, and not one handed errors the field raises', () => {
    const source = `${utils('FieldProps')}const F = ({ onChange, errorSchema, fieldPath }: FieldProps) => {\n  onChange(1, fieldPath, errorSchema);\n  onChange(1, fieldPath, { ...errorSchema, __errors: ['x'] });\n  onChange(1, fieldPath, { __errors: ['x'] });\n};\n`;
    expect(fix(source).entries).toEqual(Array(2).fill('flagged onchange-error-schema-is-the-field-own-errors'));
  });

  it('flags an onChange handed the errorSchema prop read from props or this.props', () => {
    const source = `${utils('FieldProps')}import { Component } from 'react';\nconst F = (props: FieldProps) => props.onChange(1, props.fieldPath, { ...props.errorSchema });\nclass C extends Component<FieldProps> {\n  h = (v) => this.props.onChange(v, this.props.fieldPath, this.props.errorSchema);\n}\n`;
    expect(fix(source).entries).toEqual(Array(2).fill('flagged onchange-error-schema-is-the-field-own-errors'));
  });

  it('flags the errorSchema prop by its binding, not by the name errorSchema', () => {
    const own = `${utils('FieldProps')}function F({ onChange, fieldPath }: FieldProps) {\n  const errorSchema = { __errors: ['x'] };\n  onChange(1, fieldPath, errorSchema);\n}\n`;
    expect(fix(own)).toEqual({ output: own, entries: [] });
    const renamed = `${utils('FieldProps')}const G = ({ onChange, fieldPath, errorSchema: es }: FieldProps) => onChange(1, fieldPath, es);\n`;
    expect(fix(renamed)).toEqual({
      output: renamed,
      entries: ['flagged onchange-error-schema-is-the-field-own-errors'],
    });
  });

  it('leaves an onChange whose errors only name an errorSchema key alone', () => {
    const source = `${utils('FieldProps')}const F = ({ onChange, fieldPath }: FieldProps) => onChange(1, fieldPath, { errorSchema: e.errorSchema });\n`;
    expect(fix(source)).toEqual({ output: source, entries: [] });
  });

  it('leaves an onChange outside a known field alone', () => {
    const source = `${CORE}<Form onChange={(e) => props.onChange(e.formData, path, e.errorSchema)} />;\n`;
    expect(fix(source)).toEqual({ output: source, entries: [] });
  });

  it('leaves a file without @rjsf imports alone', () => {
    const source = 'const T = (props) => props.fieldPathId.$id;\n';
    expect(fix(source)).toEqual({ output: source, entries: [] });
  });
});
