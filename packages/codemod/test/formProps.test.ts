import jscodeshift from 'jscodeshift';

import { applyEdits, createEdits } from '../src/v7/edits.ts';
import { removeOrphanedImports } from '../src/v7/importEdits.ts';
import { transformSource } from '../src/v7/index.ts';
import { parse } from '../src/v7/parse.ts';

const CORE = "import Form from '@rjsf/core';\n";
/** Core's import with `ref` passed to a Form, which traces it to one */
const REF = `${CORE}<Form ref={ref} />;\n`;

/** Runs form-props on a file, and checks that a second run changes nothing and fixes nothing */
function fix(source: string, file = 'App.tsx') {
  const result = transformSource(source, { file, only: ['form-props'] });
  const again = transformSource(result.output, { file, only: ['form-props'] });
  expect(again.output).toBe(result.output);
  expect(again.entries.filter(({ status }) => status === 'fixed')).toEqual([]);
  return { output: result.output, entries: result.entries.map(({ slug, status, line }) => ({ slug, status, line })) };
}

const statuses = (source: string) => fix(source).entries.map(({ slug, status }) => `${status} ${slug}`);

describe('form-props', () => {
  describe('extraErrorsBlockSubmit', () => {
    it.each([
      ['extraErrorsBlockSubmit', 'extraErrorsAreWarnings={false}'],
      ['extraErrorsBlockSubmit={true}', 'extraErrorsAreWarnings={false}'],
      ['extraErrorsBlockSubmit={false}', 'extraErrorsAreWarnings'],
      ['extraErrorsBlockSubmit={strict}', 'extraErrorsAreWarnings={!strict}'],
      ['extraErrorsBlockSubmit={props.strict}', 'extraErrorsAreWarnings={!props.strict}'],
      ['extraErrorsBlockSubmit={a || b}', 'extraErrorsAreWarnings={!(a || b)}'],
    ])('rewrites %s as %s', (before, after) => {
      const { output, entries } = fix(`${CORE}<Form extraErrors={e} ${before} />;\n`);
      expect(output).toBe(`${CORE}<Form extraErrors={e} ${after} />;\n`);
      expect(entries).toEqual([{ slug: 'extra-errors-block-submit-by-default', status: 'fixed', line: 2 }]);
    });

    it('adds extraErrorsAreWarnings on its own line in an element laid out one prop per line', () => {
      const { output } = fix(`${CORE}<Form\n  extraErrors={e}\n  schema={s}\n/>;\n`);
      expect(output).toBe(`${CORE}<Form\n  extraErrors={e}\n  extraErrorsAreWarnings\n  schema={s}\n/>;\n`);
    });

    it('flags extraErrors beside a spread, which may set either prop', () => {
      expect(statuses(`${CORE}<Form {...props} extraErrors={e} />;\n`)).toEqual([
        'flagged extra-errors-block-submit-by-default',
      ]);
    });

    it('reports a Form given only a spread as possible, since the spread may carry extraErrors', () => {
      expect(statuses(`${CORE}<Form {...props} />;\n<Form {...props} extraErrorsAreWarnings />;\n`)).toEqual([
        'possible extra-errors-block-submit-by-default',
      ]);
    });

    it('adds extraErrorsAreWarnings after a comment on the line of extraErrors', () => {
      const { output } = fix(`${CORE}<Form\n  extraErrors={e} // server errors\n  schema={s}\n/>;\n`);
      expect(output).toBe(
        `${CORE}<Form\n  extraErrors={e} // server errors\n  extraErrorsAreWarnings\n  schema={s}\n/>;\n`,
      );
    });

    it('adds extraErrorsAreWarnings where the prop after extraErrors is removed', () => {
      const { output } = fix(`${CORE}<Form extraErrors={e} liveValidate={false} />;\n`);
      expect(output).toBe(`${CORE}<Form extraErrors={e} extraErrorsAreWarnings />;\n`);
    });

    it('wraps the value, so a ref read inside it is still rewritten', () => {
      const { output } = fix(`${REF}<Form extraErrorsBlockSubmit={a || ref.current.state.formData.strict} />;\n`);
      expect(output).toBe(`${REF}<Form extraErrorsAreWarnings={!(a || ref.current.getFormData().strict)} />;\n`);
    });

    it('keeps a comment in the braces of a true value', () => {
      const { output } = fix(`${CORE}<Form extraErrorsBlockSubmit={/* c */ true} />;\n`);
      expect(output).toBe(`${CORE}<Form extraErrorsAreWarnings={/* c */ false} />;\n`);
    });

    it('flags a spread after it, whose extraErrorsBlockSubmit v7 ignores', () => {
      expect(
        statuses(
          `${CORE}<Form extraErrorsBlockSubmit={false} {...props} />;\n<Form {...props} extraErrorsBlockSubmit />;\n`,
        ),
      ).toEqual([
        'fixed extra-errors-block-submit-by-default',
        'flagged extra-errors-block-submit-by-default',
        'fixed extra-errors-block-submit-by-default',
      ]);
    });

    it('flags both props set', () => {
      expect(statuses(`${CORE}<Form extraErrorsBlockSubmit extraErrorsAreWarnings />;\n`)).toEqual([
        'flagged extra-errors-block-submit-by-default',
      ]);
    });
  });

  it('removes experimental_componentUpdateStrategy and removeEmptyOptionalObjects', () => {
    const { output, entries } = fix(
      `${CORE}<Form\n  schema={s}\n  experimental_componentUpdateStrategy='never'\n  removeEmptyOptionalObjects\n/>;\n`,
    );
    expect(output).toBe(`${CORE}<Form\n  schema={s}\n/>;\n`);
    expect(entries.map(({ slug }) => slug)).toEqual([
      'experimental-component-update-strategy-removed',
      'remove-empty-optional-objects-removed',
    ]);
  });

  it('removes a dropped prop whose value another rule rewrites', () => {
    const { output } = fix(`${CORE}<Form removeEmptyOptionalObjects={ref.current.state.formData.p} />;\n`);
    expect(output).toBe(`${CORE}<Form />;\n`);
  });

  it('flags what a Form is passed that v7 reads differently', () => {
    expect(
      statuses(
        `${CORE}<Form formData={d} initialFormData={i} _internalFormWrapper={W} omitExtraData translateString={t} useFallbackUiForUnsupportedType />;\n`,
      ),
    ).toEqual([
      'flagged internal-form-wrapper-removed',
      'flagged form-takes-initial-form-data-or-form-data',
      'flagged omit-extra-data-submit-keeps-the-omitted-data',
      'flagged translate-string-table-needs-new-keys',
      'flagged fallback-ui-renders-type-lists-with-a-type-selector',
    ]);
  });

  it('flags removed props on a component not traced to Form', () => {
    expect(statuses(`${CORE}<AppForm extraErrorsBlockSubmit removeEmptyOptionalObjects />;\n`)).toEqual([
      'flagged extra-errors-block-submit-by-default',
      'flagged remove-empty-optional-objects-removed',
    ]);
  });

  it('flags skipOneOf and _internalFormWrapper in ThemeProps', () => {
    expect(
      statuses(
        "import { withTheme } from '@rjsf/core';\n" +
          "const T = withTheme({ _internalFormWrapper: W });\nconst b = { constAsDefaults: 'skipOneOf' };\n",
      ),
    ).toEqual(['flagged internal-form-wrapper-removed', 'flagged const-as-defaults-skip-one-of-deprecated']);
  });

  it('flags skipOneOf under a quoted key or behind as const', () => {
    expect(
      statuses(
        `${CORE}const a = { 'constAsDefaults': 'skipOneOf' };\nconst b = { constAsDefaults: 'skipOneOf' as const };\n`,
      ),
    ).toEqual(['flagged const-as-defaults-skip-one-of-deprecated', 'flagged const-as-defaults-skip-one-of-deprecated']);
    expect(statuses(`${CORE}const c = { constAsDefaults: 'skipOneOf' satisfies string };\n`)).toEqual([
      'flagged const-as-defaults-skip-one-of-deprecated',
    ]);
    expect(statuses(`${CORE}const d = { constAsDefaults: 'skipOneOf' as const satisfies string };\n`)).toEqual([
      'flagged const-as-defaults-skip-one-of-deprecated',
    ]);
  });

  it('flags a mergeDefaultsIntoFormData that fills in an undefined set from code, and leaves the default alone', () => {
    expect(
      statuses(
        `${CORE}<Form defaultFormStateBehavior={{ mergeDefaultsIntoFormData: 'useDefaultIfFormDataUndefined' }} />;\nconst b = { mergeDefaultsIntoFormData: 'useFormDataIfPresent' };\n`,
      ),
    ).toEqual(['flagged set-field-value-fills-in-defaults']);
  });

  describe('@rjsf/antd’s formContext', () => {
    const ANTD = "import Form from '@rjsf/antd';\n";
    const COL_SPAN = 'antd-col-span-keyed-by-rendered-widget';
    const LABEL_ALIGN = 'antd-label-align-aligns-field-labels';

    it.each([
      [
        'a widget entry in a Form’s formContext',
        '<Form formContext={{ colSpan: { text: 12, string: 8 } }} />;',
        `flagged ${COL_SPAN}`,
      ],
      [
        'one under a formContext key',
        'const props = { formContext: { colSpan: { email: 6 } } };',
        `flagged ${COL_SPAN}`,
      ],
      [
        'one behind as const',
        'const props = { formContext: { colSpan: { email: 6 } } as const };',
        `flagged ${COL_SPAN}`,
      ],
      ['a colSpan held elsewhere', 'const context = { colSpan: { select: 6 } };', `possible ${COL_SPAN}`],
      [
        'a colSpan in a variable passed as a formContext',
        'const formContext = { colSpan: { text: 12 } };\n<Form formContext={formContext} />;',
        `flagged ${COL_SPAN}`,
      ],
      [
        'a colSpan in a variable of another name passed as a formContext',
        'const context = { colSpan: { text: 12 } } satisfies object;\n<Form formContext={context as object} />;',
        `flagged ${COL_SPAN}`,
      ],
      [
        'a colSpan in a variable a shadowing name is passed in place of',
        'const formContext = { colSpan: { text: 12 } };\nfunction F(formContext) {\n  return <Form formContext={formContext} />;\n}',
        `possible ${COL_SPAN}`,
      ],
      [
        'a colSpan that isn’t a literal, which may be a number',
        '<Form formContext={{ colSpan: spans }} />;',
        `possible ${COL_SPAN}`,
      ],
      ['a spread in a colSpan', '<Form formContext={{ colSpan: { ...spans, string: 8 } }} />;', `flagged ${COL_SPAN}`],
      ['labelAlign', "<Form formContext={{ labelAlign: 'left' }} />;", `flagged ${LABEL_ALIGN}`],
      ['labelAlign held elsewhere', "const context = { labelAlign: 'start' };", `possible ${LABEL_ALIGN}`],
      [
        'labelAlign in a variable passed as a formContext key',
        "const formContext = { labelAlign: 'left' } as const;\nconst props = { formContext };",
        `flagged ${LABEL_ALIGN}`,
      ],
      [
        'labelAlign in a variable named formContext the file doesn’t pass',
        "const formContext = { labelAlign: 'left' } as const;",
        `possible ${LABEL_ALIGN}`,
      ],
    ])('reports %s', (_, code, entry) => {
      expect(statuses(`${ANTD}${code}\n`)).toEqual([entry]);
    });

    it.each(['12', 'wide ? 24 : 12'])('leaves a colSpan of %s, a number, alone', (span) => {
      expect(statuses(`${ANTD}<Form formContext={{ colSpan: ${span} }} />;\n`)).toEqual([]);
    });

    it('leaves a colSpan and labelAlign destructured from a formContext alone', () => {
      expect(statuses(`${ANTD}const { colSpan, labelAlign = 'left' } = registry.formContext;\n`)).toEqual([]);
    });

    it('leaves a colSpan keyed only by types alone', () => {
      expect(
        statuses(
          `${ANTD}<Form formContext={{ colSpan: { string: 8, 'boolean': 4, ['number']: 6, object: 24 } }} />;\n`,
        ),
      ).toEqual([]);
    });

    it('leaves both alone in a file that neither imports @rjsf/antd nor runs under its theme', () => {
      const code = "<Form formContext={{ colSpan: { text: 12 }, labelAlign: 'left' }} />;\n";
      expect(statuses(`${CORE}${code}`)).toEqual([]);
      const { entries } = transformSource(`${CORE}${code}`, { file: 'App.tsx', only: ['form-props'], theme: 'antd' });
      expect(entries.map(({ slug }) => slug)).toEqual([COL_SPAN, LABEL_ALIGN]);
    });
  });

  describe('refs', () => {
    it('types useRef and createRef as FormRef, adding it to the import once', () => {
      const { output } = fix(
        `import Form, { withTheme } from '@rjsf/core';\nconst a = useRef<Form>(null);\nconst b = React.createRef<Form<D>>();\n<Form ref={a} />;\n`,
      );
      expect(output).toBe(
        `import Form, { type FormRef, withTheme } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\nconst b = React.createRef<FormRef<D>>();\n<Form ref={a} />;\n`,
      );
    });

    it('uses the FormRef already imported, under its local name', () => {
      const { output } = fix(
        `import Form, { type FormRef as Handle } from '@rjsf/core';\nconst a = useRef<Form>(null);\n<Form ref={a} />;\n`,
      );
      expect(output).toContain('useRef<Handle<any>>(null)');
    });

    it('types a ref that may be null as FormRef', () => {
      expect(fix(`${CORE}const a = useRef<Form | null>(null);\n`).output).toContain(
        'useRef<FormRef<any> | null>(null)',
      );
    });

    it('types Form as FormRef wherever it is a type, and leaves typeof Form alone', () => {
      const { output } = fix(
        `${CORE}type P = { r: RefObject<Form<D>>; on: (f: Form) => void; c: ComponentProps<typeof Form> };\n`,
      );
      expect(output).toBe(
        "import Form, { type FormRef } from '@rjsf/core';\ntype P = { r: RefObject<FormRef<D>>; on: (f: FormRef<any>) => void; c: ComponentProps<typeof Form> };\n",
      );
    });

    it('drops the schema and context type arguments v6’s Form took, which FormRef doesn’t', () => {
      expect(fix(`${CORE}const a = useRef<Form<D, RJSFSchema, any>>(null);\n`).output).toContain(
        'useRef<FormRef<D>>(null)',
      );
    });

    it('imports FormRef on its own line where Form is a type-only default import, which can’t take named imports', () => {
      const { output, entries } = fix("import type Form from '@rjsf/core';\nconst a = useRef<Form>(null);\n");
      expect(output).toBe("import type { FormRef } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\n");
      expect(entries.map(({ status }) => status)).toEqual(['fixed']);
    });

    it('flags the type where FormRef is already another name', () => {
      expect(statuses(`${CORE}import { FormRef } from './types';\nconst a = useRef<Form>(null);\n`)).toEqual([
        'flagged form-ref-is-a-formref-handle',
      ]);
    });

    it('imports FormRef on its own line beside a namespace import, which can’t take named imports', () => {
      const { output, entries } = fix("import Form, * as Core from '@rjsf/core';\nconst a = useRef<Form>(null);\n");
      expect(output).toBe(
        "import * as Core from '@rjsf/core';\nimport type { FormRef } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\n",
      );
      expect(entries.map(({ status }) => status)).toEqual(['fixed']);
    });

    it('removes the imports a rewrite leaves unused, and keeps one the file already left unused', () => {
      const source =
        "import RJSFForm from '@rjsf/core';\nimport { GenericObjectType, RJSFSchema, UiSchema } from '@rjsf/utils';\nconst r: Ref<RJSFForm<T, RJSFSchema, GenericObjectType>> = x;\n";
      expect(fix(source).output).toBe(
        "import { type FormRef } from '@rjsf/core';\nimport { UiSchema } from '@rjsf/utils';\nconst r: Ref<FormRef<T>> = x;\n",
      );
    });

    it('removes an unused default import past a comment holding a `*` or brace', () => {
      expect(
        fix("import Form /* v6 { */, { withTheme } from '@rjsf/core';\nconst a = useRef<Form>(null);\nwithTheme({});\n")
          .output,
      ).toBe(
        "import { type FormRef, withTheme } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\nwithTheme({});\n",
      );
    });

    it('removes an import whose name only a shadowing parameter, an object key or a member still uses', () => {
      const source =
        "import Form from '@rjsf/core';\nimport { RJSFSchema } from '@rjsf/utils';\nconst r: Ref<Form<T, RJSFSchema>> = x;\nfunction f(RJSFSchema: number) { return RJSFSchema; }\nconst o = { Form: 1, a: o.Form };\n";
      expect(fix(source).output).toBe(
        "import { type FormRef } from '@rjsf/core';\nconst r: Ref<FormRef<T>> = x;\nfunction f(RJSFSchema: number) { return RJSFSchema; }\nconst o = { Form: 1, a: o.Form };\n",
      );
    });

    it('keeps an import a type still names where a value of the same name shadows it', () => {
      const source =
        "import Form from '@rjsf/core';\nimport { UiSchema } from '@rjsf/utils';\nconst r: Ref<Form<T, UiSchema>> = x;\nfunction f() { const UiSchema = 1; const u: UiSchema = {}; }\n";
      expect(fix(source).output).toBe(
        "import { type FormRef } from '@rjsf/core';\nimport { UiSchema } from '@rjsf/utils';\nconst r: Ref<FormRef<T>> = x;\nfunction f() { const UiSchema = 1; const u: UiSchema = {}; }\n",
      );
    });

    it('removes an import the run left unused after moving it off a v6 deep path', () => {
      const { output } = transformSource(
        "import Form from '@rjsf/core';\nimport { RJSFSchema } from '@rjsf/utils/lib/types';\nconst r: Ref<Form<T, RJSFSchema>> = x;\n",
        { file: 'App.tsx' },
      );
      expect(output).toBe("import { type FormRef } from '@rjsf/core';\nconst r: Ref<FormRef<T>> = x;\n");
    });

    it('removes a namespace import the run left unused beside a default import it keeps', () => {
      const before = "import Form, * as Core from '@rjsf/core';\nCore.x;\n<Form />;\n";
      const after = "import Form, * as Core from '@rjsf/core';\n<Form />;\n";
      const edits = createEdits(after);
      removeOrphanedImports(jscodeshift, parse(before, 'App.tsx'), parse(after, 'App.tsx'), edits);
      expect(applyEdits(after, edits.edits)).toBe("import Form from '@rjsf/core';\n<Form />;\n");
    });

    it('adds FormRef to another import of @rjsf/core before giving it a line of its own', () => {
      expect(
        fix(
          "import type Form from '@rjsf/core';\nimport { withTheme } from '@rjsf/core';\nconst a = useRef<Form>(null);\n",
        ).output,
      ).toBe("import { type FormRef, withTheme } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\n");
    });

    it('gives FormRef’s own import line no semicolon in a file written without them', () => {
      expect(fix("import type Form from '@rjsf/core'\nconst a = useRef<Form>(null)\n").output).toBe(
        "import type { FormRef } from '@rjsf/core'\nconst a = useRef<FormRef<any>>(null)\n",
      );
    });

    it('keeps Form’s import where it still renders a Form', () => {
      expect(fix(`${CORE}const a = useRef<Form>(null);\n<Form ref={a} />;\n`).output).toBe(
        "import Form, { type FormRef } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\n<Form ref={a} />;\n",
      );
    });

    it.each([
      ['ref.current.state.formData', 'ref.current.getFormData()'],
      ['ref.current?.state.formData', 'ref.current?.getFormData()'],
      ['ref.current!.state.formData', 'ref.current!.getFormData()'],
      ['(ref.current).state.formData', '(ref.current).getFormData()'],
      ['(ref.current!).state.formData', '(ref.current!).getFormData()'],
      ['(ref.current as any).state.formData', '(ref.current as any).getFormData()'],
      ['(ref.current.state).formData', '(ref.current.getFormData())'],
      ['(ref.current?.state)?.formData', '(ref.current?.getFormData())'],
      ['ref.current.state./* c */formData', 'ref.current.getFormData()/* c */'],
      ['ref.current.state /* a.b */ .formData', 'ref.current.getFormData() /* a.b */ '],
      ['ref.current.state /* .//*/ .formData', 'ref.current.getFormData() /* .//*/ '],
    ])('reads %s as %s', (before, after) => {
      expect(fix(`${REF}const d = ${before};\n`).output).toBe(`${REF}const d = ${after};\n`);
    });

    it('rewrites a formData read inside another one, and inside a reset handler', () => {
      const { output } = fix(
        `${CORE}<Form ref={r} />;\n<Form ref={refs.form} />;\nrefs.form.current.state.formData[r.current.state.formData.i];\n<b onClick={refs[r.current.state.formData.i].current.reset} />;\n<b onClick={refs.form.current?.reset} />;\n`,
      );
      expect(output).toBe(
        `${CORE}<Form ref={r} />;\n<Form ref={refs.form} />;\nrefs.form.current.getFormData()[r.current.getFormData().i];\n<b onClick={refs[r.current.getFormData().i].current.reset} />;\n<b onClick={() => refs.form.current?.reset()} />;\n`,
      );
    });

    it('flags a write to something under formData', () => {
      const source = `${CORE}ref.current.state.formData.name = n;\ndelete ref.current.state.formData;\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.map(({ status }) => status)).toEqual(['flagged', 'flagged']);
    });

    it.each([
      ['[ref.current.state.formData] = a;'],
      ['[...ref.current.state.formData] = a;'],
      ['({ d: ref.current.state.formData } = a);'],
      ['[ref.current.state.formData = {}] = a;'],
      ['for (ref.current.state.formData of a);'],
      ['ref.current.state.formData! = a;'],
      ['ref.current.state.formData!.name = a;'],
      ['(ref.current.state.formData as D).name = a;'],
      ['Object.assign(ref.current.state.formData.items, a);'],
    ])('flags formData written by %s', (statement) => {
      const source = `${CORE}${statement}\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.map(({ status }) => status)).toEqual(['flagged']);
    });

    it('flags a mutating call under formData as a write, and rewrites a read-only one', () => {
      const { output, entries } = fix(
        `${REF}ref.current.state.formData.items.push(x);\nref.current.state.formData.items.map(f);\n`,
      );
      expect(output).toBe(`${REF}ref.current.state.formData.items.push(x);\nref.current.getFormData().items.map(f);\n`);
      expect(entries.map(({ status }) => status)).toEqual(['flagged', 'fixed']);
    });

    it('flags what else v6’s Form instance had', () => {
      expect(
        statuses(
          `${CORE}ref.current.state.errors;\nref.current.state.formData = d;\nref.current.setState({});\nref.current.formElement;\nref.current.omitExtraData(d);\nref.current.validate(d, s);\nref.current.validate(d);\nconst { formData } = ref.current.state;\nref.current.toString();\n`,
        ),
      ).toEqual([
        'flagged form-ref-is-a-formref-handle',
        'flagged form-ref-is-a-formref-handle',
        'flagged form-ref-is-a-formref-handle',
        'flagged form-ref-is-a-formref-handle',
        'flagged form-omit-extra-data-method-removed',
        'flagged form-ref-validate-takes-only-the-data',
        'flagged form-ref-is-a-formref-handle',
      ]);
    });

    it('wraps a ref’s reset passed straight as a handler, and leaves other attributes alone', () => {
      const { output } = fix(
        `${REF}<><button onClick={ref.current.reset} /><Reset action={ref.current.reset} /></>;\n`,
      );
      expect(output).toBe(
        `${REF}<><button onClick={() => ref.current.reset()} /><Reset action={ref.current.reset} /></>;\n`,
      );
    });

    it('flags a reset passed as a value anywhere but straight to an on* prop, and leaves a call alone', () => {
      expect(
        statuses(
          `${REF}const r = useCallback(ref.current.reset, []);\nwindow.addEventListener('keydown', ref.current.reset);\nref.current.reset();\nref.current?.reset?.();\n`,
        ),
      ).toEqual([
        'flagged form-ref-reset-as-event-handler-seeds-event',
        'flagged form-ref-reset-as-event-handler-seeds-event',
      ]);
    });

    it.each([
      ['useRef<Form>(null)', 'const ref = useRef<Form>(null);\n'],
      ['createRef<FormRef>()', "import type { FormRef } from '@rjsf/core';\nconst ref = createRef<FormRef>();\n"],
      ['a RefObject<Form> parameter', 'function f(ref: RefObject<Form>) {}\n'],
      ['a class field', 'class A { ref = createRef<Form>(); }\n'],
      ['useRef<Form | null>(null)', 'const ref = useRef<Form | null>(null);\n'],
      ['a RefObject<Form | null> parameter', 'function f(ref: RefObject<Form | null>) {}\n'],
    ])('traces a ref to a Form through %s', (_, declared) => {
      const reads = declared.includes('class') ? 'this.ref.current.state.formData;\n' : 'ref.current.state.formData;\n';
      expect(fix(`${CORE}${declared}${reads}`).output).toContain(reads.replace('state.formData', 'getFormData()'));
    });

    it('traces a ref typed through an alias of Form', () => {
      const { output, entries } = fix(
        `${CORE}type MyForm = Form<Data>;\nconst r = useRef<MyForm>(null);\n<FormWrapper ref={r} />;\nsave(r.current.state.formData);\n<button onClick={r.current.reset} />;\nfunction f(s: RefObject<MyForm>) { s.current.state.formData; }\n`,
      );
      expect(output).toBe(
        "import { type FormRef } from '@rjsf/core';\ntype MyForm = FormRef<Data>;\nconst r = useRef<MyForm>(null);\n<FormWrapper ref={r} />;\nsave(r.current.getFormData());\n<button onClick={() => r.current.reset()} />;\nfunction f(s: RefObject<MyForm>) { s.current.getFormData(); }\n",
      );
      expect(entries.map(({ status, line }) => `${status} ${line}`)).toEqual([
        'fixed 2',
        'fixed 5',
        'fixed 6',
        'fixed 7',
      ]);
    });

    it('reports a Form handle held outside ref.current as possible', () => {
      expect(
        statuses(
          `${REF}const form = ref.current;\nconst { reset } = ref!.current;\n<Form ref={(f) => { yourForm = f; }} />;\nconst other = props.formRef.current;\n<div ref={(d) => { el = d; }} />;\n`,
        ),
      ).toEqual([
        'possible form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
      ]);
    });

    it('reports a Form handle assigned or handed to a setter as possible', () => {
      expect(
        statuses(
          `${REF}this.form = ref.current;\n<Form ref={(f) => setForm(f)} />;\nel = props.formRef.current;\n<div ref={(d) => setEl(d)} />;\n`,
        ),
      ).toEqual(['possible form-ref-is-a-formref-handle', 'possible form-ref-is-a-formref-handle']);
    });

    it('reports a Form handle stored by a state setter or a named ref callback as possible', () => {
      expect(
        statuses(
          `${CORE}const [form, setForm] = useState(null);\n<Form ref={setForm} />;\nconst onRef = useCallback((f) => { inst = f; }, []);\n<Form ref={onRef} />;\nconst [el, setEl] = useState(null);\n<div ref={setEl} />;\nconst formRef = useRef(null);\n<Form ref={formRef} />;\n`,
        ),
      ).toEqual(['possible form-ref-is-a-formref-handle', 'possible form-ref-is-a-formref-handle']);
    });

    it('resolves a named ref callback in the scope it is passed in, a function declaration included', () => {
      const source = `${CORE}function A() {\n  const onRef = useCallback((f) => { inst = f; }, []);\n  return <div ref={onRef} />;\n}\nfunction B() {\n  const onRef = useRef(null);\n  return <Form ref={onRef} />;\n}\nfunction save(f) { inst = f; }\n<Form ref={save} />;\n`;
      expect(fix(source).entries).toEqual([{ slug: 'form-ref-is-a-formref-handle', status: 'possible', line: 11 }]);
    });

    it('takes a parameter passed as the ref for a ref, not for the function that declares it', () => {
      const source = `${CORE}function MyForm(props, ref) {\n  const schema = useSchema(props);\n  return <Form ref={ref} schema={schema} />;\n}\nfunction Other(ref) {\n  log(ref);\n  return <Form ref={ref} />;\n}\n`;
      expect(fix(source).entries).toEqual([]);
    });

    it.each([
      ['a class property', 'setForm = (f) => { this.form = f; };'],
      ['a method', 'setForm(f) { this.form = f; }'],
    ])('reports a Form handle stored by %s given as the ref as possible', (_, member) => {
      const source = `${CORE}class App extends React.Component {\n  formRef = React.createRef();\n  ${member}\n  render() {\n    return <><Form ref={this.setForm} /><Form ref={this.formRef} /><div ref={this.setForm} /></>;\n  }\n}\n`;
      expect(fix(source).entries).toEqual([{ slug: 'form-ref-is-a-formref-handle', status: 'possible', line: 6 }]);
    });

    it('reads a ref callback given as this.<name> from the class’s own members, not a nested class’s', () => {
      const source = `${CORE}class App extends React.Component {\n  render() {\n    class B { setForm(x) { this.y = x; } }\n    return <Form ref={this.setForm} />;\n  }\n  setForm = (f) => {};\n}\n`;
      expect(fix(source).entries).toEqual([]);
    });

    it('doesn’t take a static member for the ref callback this.<name> names', () => {
      const source = `${CORE}class App extends React.Component {\n  static setForm(f) { x = f; }\n  render() {\n    return <Form ref={this.setForm} />;\n  }\n}\n`;
      expect(fix(source).entries).toEqual([]);
    });

    it('reads a ref callback given as this.<name> from the class it is passed in', () => {
      const source = `${CORE}class Other {\n  setForm(el) {}\n}\nclass App extends React.Component {\n  setForm = (f) => { this.form = f; };\n  render() {\n    return <Form ref={this.setForm} />;\n  }\n}\n`;
      expect(fix(source).entries).toEqual([{ slug: 'form-ref-is-a-formref-handle', status: 'possible', line: 8 }]);
    });

    it('reports a Form handle destructured off a ref inside another pattern, or behind a !, as possible', () => {
      expect(
        statuses(
          `${CORE}function A(props: { formRef: RefObject<Form> }) {\n  const { formRef: { current: form } } = props;\n}\nconst r = useRef<Form>(null);\nconst { current: f } = r!;\n`,
        ),
      ).toEqual([
        'fixed form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
        'fixed form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
      ]);
    });

    it('reports a Form handle passed, returned, put in an object or passed as a prop as possible', () => {
      expect(
        statuses(
          `${REF}useImperativeHandle(h, () => ref.current);\nsave(ref.current!);\nfunction g() { return ref.current; }\nconst o = { form: ref.current, n: ref.current.state.formData };\n<Form ref={(f) => { this.form = f as Form; }} />;\nif (ref.current) {}\n<Child form={ref.current} />;\n<p>{ref.current}</p>;\n`,
        ),
      ).toEqual([
        'possible form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
        'fixed form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
        'fixed form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
      ]);
    });

    it('reports a Form handle destructured off its ref, or held through ?: or ?? as possible', () => {
      expect(
        statuses(
          `${REF}const { current: form } = ref;
const f = ref.current ?? fallback;
const g = ok ? ref.current : null;
const h = ref.current && ok;
`,
        ),
      ).toEqual([
        'possible form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
        'possible form-ref-is-a-formref-handle',
      ]);
    });

    it('traces a ref typed through an alias of an alias declared after it', () => {
      const declared = `${CORE}type A = MyForm;\ntype MyForm = Form<Data>;\nconst r = useRef<A>(null);\n`;
      expect(fix(`${declared}save(r.current.state.formData);\n`).output).toContain('save(r.current.getFormData());');
    });

    it.each([
      [
        'a destructured parameter',
        'function T({ formRef }: { formRef: RefObject<Form> }) {\n  return <b onClick={formRef.current.reset} />;\n}\n',
      ],
      [
        'a props interface',
        'interface P { formRef: RefObject<Form> }\nfunction T(props: P) {\n  return <b onClick={props.formRef.current.reset} />;\n}\n',
      ],
      [
        'a destructured props type',
        'type P = { formRef: RefObject<Form> };\nfunction T({ formRef: r = null }: P) {\n  return <b onClick={r.current.reset} />;\n}\n',
      ],
    ])('traces a ref declared as a member of %s', (_, declared) => {
      const { output, entries } = fix(`${CORE}${declared}`);
      expect(output).toMatch(/onClick=\{\(\) => [\w.]+\.current\.reset\(\)\}/);
      expect(entries.map(({ status }) => status)).not.toContain('flagged');
    });

    it('rewrites an interface extending Form to extend FormRef, and the reads of refs typed with it', () => {
      const { output } = fix(
        `${CORE}interface MyForm extends Form<Data, S, F> {}\nconst r = useRef<MyForm>(null);\n<W ref={r} />;\nsave(r.current.state.formData);\n`,
      );
      expect(output).toBe(
        "import { type FormRef } from '@rjsf/core';\ninterface MyForm extends FormRef<Data> {}\nconst r = useRef<MyForm>(null);\n<W ref={r} />;\nsave(r.current.getFormData());\n",
      );
    });

    it('flags props.formRef in a component whose props aren’t typed, beside one typing it as a DOM ref', () => {
      const typed =
        'interface P { formRef: RefObject<HTMLDivElement> }\nfunction T(props: P) {\n  return props.formRef.current.state.formData;\n}\n';
      expect(fix(`${CORE}${typed}`).entries).toEqual([]);
      const untyped = 'function U(props) {\n  return props.formRef.current.state.formData;\n}\n';
      expect(fix(`${CORE}${typed}${untyped}`).entries.map(({ status, line }) => `${status} ${line}`)).toEqual([
        'flagged 4',
        'flagged 7',
      ]);
    });

    it('flags a destructured formRef in a component whose props aren’t typed, beside one typing it as a DOM ref', () => {
      const typed =
        'function T({ formRef }: { formRef: RefObject<HTMLDivElement> }) {\n  return formRef.current.state.formData;\n}\n';
      expect(fix(`${CORE}${typed}`).entries).toEqual([]);
      const untyped = 'function U({ formRef }) {\n  return formRef.current.state.formData;\n}\n';
      expect(fix(`${CORE}${typed}${untyped}`).entries.map(({ status, line }) => `${status} ${line}`)).toEqual([
        'flagged 3',
        'flagged 6',
      ]);
    });

    it.each([
      ['a parameter', 'function U(formRef) {\n  return formRef.current.state.formData;\n}\n'],
      ['a variable', 'function U(p) {\n  const formRef = p.formRef;\n  return formRef.current.state.formData;\n}\n'],
    ])('flags a destructured formRef’s name bound untyped by %s, beside one typing it as a DOM ref', (_, untyped) => {
      const typed = 'function T({ formRef }: { formRef: RefObject<HTMLDivElement> }) {}\n';
      expect(fix(`${CORE}${typed}${untyped}`).entries.map(({ status }) => status)).toEqual(['flagged']);
    });

    it('flags props.formRef on an untyped variable, beside a props interface typing it as a DOM ref', () => {
      const source = `${CORE}interface P { formRef: RefObject<HTMLDivElement> }\nfunction T(props: P) {}\nfunction U() {\n  const props = useProps();\n  return props.formRef.current.state.formData;\n}\n`;
      expect(fix(source).entries.map(({ status }) => status)).toEqual(['flagged']);
    });

    it('rewrites a ref typed InstanceType<typeof Form>, and the type to FormRef', () => {
      const { output } = fix(
        `${CORE}const r = useRef<InstanceType<typeof Form>>(null);\n<W ref={r} />;\nsave(r.current.state.formData);\n`,
      );
      expect(output).toBe(
        "import { type FormRef } from '@rjsf/core';\nconst r = useRef<FormRef<any>>(null);\n<W ref={r} />;\nsave(r.current.getFormData());\n",
      );
    });

    it('keeps the data type of InstanceType<typeof Form<D, S, F>>, and traces a parenthesised Form', () => {
      const { output } = fix(
        `${CORE}type H = InstanceType<typeof Form<Data, S, F>>;\nconst r = useRef<(Form) | null>(null);\n<W ref={r} />;\nsave(r.current.state.formData);\n`,
      );
      expect(output).toBe(
        "import { type FormRef } from '@rjsf/core';\ntype H = FormRef<Data>;\nconst r = useRef<(FormRef<any>) | null>(null);\n<W ref={r} />;\nsave(r.current.getFormData());\n",
      );
    });

    it.each([
      ['a function type', 'type R = (props: P) => null;\n'],
      ['a parameter with a default', 'function D(props: P = d) {}\n'],
    ])('flags props.formRef in an untyped component beside a DOM-typed props in %s', (_, typed) => {
      const source = `${CORE}interface P { formRef: RefObject<HTMLDivElement> }\n${typed}function U(props) {\n  return props.formRef.current.state.formData;\n}\n`;
      expect(fix(source).entries.map(({ status }) => status)).toEqual(['flagged']);
    });

    it.each([
      [
        'a type imported from another module',
        "import type { AppForm } from './types';\nconst r = useRef<AppForm>(null);\n",
      ],
      [
        'a parameter typed through an imported type',
        "import type { AppForm } from './types';\nfunction f(r: RefObject<AppForm>) {}\n",
      ],
      [
        'a local alias of an imported type',
        "import type { AppForm } from './types';\ntype A = AppForm | null;\nconst r = useRef<A>(null);\n",
      ],
      [
        'an interface extending an imported type',
        "import type { AppForm } from './types';\ninterface MyForm extends AppForm {}\nconst r = useRef<MyForm>(null);\n",
      ],
      [
        'InstanceType of an imported component',
        "import { AppForm } from './form';\nconst r = useRef<InstanceType<typeof AppForm>>(null);\n",
      ],
      [
        'a local alias of InstanceType of an imported component',
        "import { AppForm } from './form';\ntype A = InstanceType<typeof AppForm>;\nconst r = useRef<A>(null);\n",
      ],
      ['a local alias of an intersection with Form', 'type A = Form & { x: 1 };\nconst r = useRef<A>(null);\n'],
      ['a local generic given Form', 'type Maybe<T> = T | null;\nconst r = useRef<Maybe<Form>>(null);\n'],
      [
        'a union with an imported type',
        "import type { AppForm } from './types';\nconst r = useRef<AppForm | HTMLElement>(null);\n",
      ],
      ['a type parameter', 'function f<T>(r: RefObject<T>) {}\n'],
    ])('flags reads of a ref typed through %s, which may be a Form', (_, declared) => {
      const reads = `<W ref={r} />;\nsave(r.current.state.formData);\n<b onClick={r.current.reset} />;\n`;
      const { output, entries } = fix(`${CORE}${declared}${reads}`);
      expect(output).toContain(reads);
      expect(entries.filter(({ line }) => line > declared.split('\n').length).map(({ status }) => status)).toEqual([
        'flagged',
        'flagged',
      ]);
    });

    it('leaves alone a ref typed through a global or a local union of plain types', () => {
      const source = `${CORE}type K = string | number;\nconst a = useRef<HTMLFormElement>(null);\nconst b = useRef<K>(null);\n<W ref={a} />;\n<W ref={b} />;\nsave(a.current.state.formData, b.current.state.formData);\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it('traces a ref read through a non-null assertion', () => {
      expect(fix(`${REF}ref!.current.state.formData;\n`).output).toBe(`${REF}ref!.current.getFormData();\n`);
    });

    it('leaves alone a reset that is only tested', () => {
      expect(
        statuses(
          `${REF}if (ref.current.reset) {}\nref.current.reset && ref.current.reset();\ntypeof ref.current.reset;\n`,
        ),
      ).toEqual([]);
    });

    it('leaves alone a reset tested after another test, and flags one that a test may give as the value', () => {
      expect(
        statuses(
          `${REF}if (ref.current && ref.current.reset) {}\nref.current && ref.current.reset && ref.current.reset();\nlisten(ok && ref.current.reset);\n`,
        ),
      ).toEqual(['flagged form-ref-reset-as-event-handler-seeds-event']);
    });

    it('leaves alone a reset called through a fallback', () => {
      expect(statuses(`${REF}(ref.current.reset || noop)();\n`)).toEqual([]);
    });

    it('flags a ref passed to a component not traced to Form, which may pass it on to one', () => {
      const source = `${CORE}import MyForm from './MyForm';\nconst ref = useRef();\n<MyForm ref={ref} />;\nref.current.state.formData;\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.map(({ status }) => status)).toEqual(['flagged']);
    });

    it('flags a formData read and a reset handler on a ref it can’t trace', () => {
      const source = `${CORE}props.formRef.current.state.formData;\n<b onClick={props.formRef.current.reset} />;\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.map(({ status }) => status)).toEqual(['flagged', 'flagged']);
    });

    it('leaves alone a ref traced to another component', () => {
      const source = `${CORE}class Editor extends React.Component {}\nfunction Page() {\n  const editor = useRef<Editor>(null);\n  const other = useRef<HTMLDivElement>(null);\n  post(editor.current.state.formData, other.current.state.formData);\n  editor.current.setState({});\n  return <><Editor ref={editor} /><div ref={other} onClick={other.current.reset} /></>;\n}\n`;
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it('flags reads of a ref typed through an imported type beside a DOM ref of the same name', () => {
      const source = `${CORE}import type { AppForm } from './types';\nfunction A() {\n  const ref = useRef<HTMLDivElement>(null);\n  return <div ref={ref} />;\n}\nfunction B() {\n  const ref = useRef<AppForm>(null);\n  save(ref.current.state.formData);\n  return <W ref={ref} onClick={ref.current.reset} />;\n}\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.map(({ status, line }) => `${status} ${line}`)).toEqual(['flagged 9', 'flagged 10']);
    });

    it('flags a class extending Form, and the reads through a ref to it', () => {
      const source = `${CORE}class MyForm extends Form<D> {}\nconst r = useRef<MyForm>(null);\n<MyForm ref={r} />;\nsave(r.current.state.formData);\nconst Other = class extends Form {};\nconst o = useRef<InstanceType<typeof Other>>(null);\nsave(o.current.state.formData);\n`;
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.map(({ slug, status, line }) => `${status} ${line} ${slug}`)).toEqual([
        'flagged 2 form-cannot-be-extended-by-a-class',
        'flagged 5 form-ref-is-a-formref-handle',
        'flagged 6 form-cannot-be-extended-by-a-class',
        'flagged 8 form-ref-is-a-formref-handle',
      ]);
    });

    it('flags formData written through a call that gives back something it holds', () => {
      expect(
        statuses(
          `${REF}ref.current.state.formData.items.find(f).name = x;\nref.current.state.formData.items.at(0).x = y;\nref.current.state.formData.items.filter(f)[0].x = y;\n`,
        ),
      ).toEqual([
        'flagged form-ref-is-a-formref-handle',
        'flagged form-ref-is-a-formref-handle',
        'flagged form-ref-is-a-formref-handle',
      ]);
    });

    it('types a Form imported as `{ default as Form }`, and adds FormRef inside empty braces', () => {
      expect(fix("import { default as Form } from '@rjsf/core';\nconst a = useRef<Form>(null);\n").output).toBe(
        "import { type FormRef } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\n",
      );
      expect(fix("import Form, {} from '@rjsf/core';\nconst a = useRef<Form>(null);\n").output).toBe(
        "import { type FormRef } from '@rjsf/core';\nconst a = useRef<FormRef<any>>(null);\n",
      );
    });
  });

  describe('a themed form held in state', () => {
    it('wraps withTheme() for useState and its setter', () => {
      const { output } = fix(
        "import * as React from 'react';\nimport { withTheme } from '@rjsf/core';\nconst [F, setF] = React.useState(withTheme(a));\nsetF(withTheme(b));\nother(withTheme(c));\n",
      );
      expect(output).toBe(
        "import * as React from 'react';\nimport { withTheme } from '@rjsf/core';\nconst [F, setF] = React.useState(() => withTheme(a));\nsetF(() => withTheme(b));\nother(withTheme(c));\n",
      );
    });

    it('flags a themed form inside a state or setter argument it can’t wrap, and leaves a function alone', () => {
      const { output, entries } = fix(
        "import { withTheme } from '@rjsf/core';\nconst [F, setF] = useState(c ? withTheme(a) : withTheme(b));\nsetF(c ? withTheme(a) : null);\nsetF(() => withTheme(b));\n",
      );
      expect(output).toContain('useState(c ? withTheme(a)');
      expect(entries).toEqual([
        { slug: 'with-theme-returns-a-function-component', status: 'flagged', line: 2 },
        { slug: 'with-theme-returns-a-function-component', status: 'flagged', line: 3 },
      ]);
    });

    it('wraps the setter of a state whose initialiser is already lazy, and a theme’s generateForm()', () => {
      const { output } = fix(
        "import { generateForm } from '@rjsf/mui';\nconst [F, setF] = useState(() => generateForm());\nsetF(generateForm());\n",
      );
      expect(output).toContain('setF(() => generateForm());');
    });

    it('wraps the setter of a state set up empty, and a themed form held in a variable', () => {
      const { output } = fix(
        "import { withTheme } from '@rjsf/core';\nconst T = withTheme(t);\nconst [F, setF] = useState(T);\nconst [G, setG] = useState(null);\nsetG(withTheme(b));\n",
      );
      expect(output).toBe(
        "import { withTheme } from '@rjsf/core';\nconst T = withTheme(t);\nconst [F, setF] = useState(() => T);\nconst [G, setG] = useState(null);\nsetG(() => withTheme(b));\n",
      );
    });

    it('flags a themed form held in a variable inside a state argument it can’t wrap', () => {
      const source =
        "import { withTheme } from '@rjsf/core';\nconst T = withTheme(t);\nconst [F, setF] = useState(c ? T : null);\n";
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([{ slug: 'with-theme-returns-a-function-component', status: 'flagged', line: 3 }]);
    });

    it('counts a Form name only where it may be the value, and only React’s useState', () => {
      const { output, entries } = fix(
        "import React from 'react';\nimport { withTheme } from '@rjsf/core';\nconst T = withTheme(t);\n" +
          'const [a] = useState(c ? T : null);\nconst [b] = useState(T.defaultProps);\nconst [d] = useState(get(T));\n' +
          'const [e, setE] = store.useState(null);\nsetE(withTheme(t));\nconst [f, setF] = React.useState(null);\nsetF(T);\n',
      );
      expect(output).toContain('setE(withTheme(t));');
      expect(output).toContain('setF(() => T);');
      expect(entries).toEqual([
        { slug: 'with-theme-returns-a-function-component', status: 'flagged', line: 4 },
        { slug: 'with-theme-returns-a-function-component', status: 'fixed', line: 10 },
      ]);
    });

    it('takes React.useState with no binding of React as the global, and leaves one bound to something else', () => {
      const { output } = fix(
        "import { withTheme } from '@rjsf/core';\nconst [F] = React.useState(withTheme(a));\nfunction f(React) {\n  React.useState(withTheme(b));\n}\n",
      );
      expect(output).toContain('React.useState(() => withTheme(a))');
      expect(output).toContain('React.useState(withTheme(b))');
    });

    it.each([["const React = require('react');\n"], ["import { default as React } from 'react';\n"]])(
      'takes React.useState with React bound at the top by %j',
      (binding) => {
        const { output } = fix(
          `${binding}import { withTheme } from '@rjsf/core';\nconst [F] = React.useState(withTheme(a));\n`,
        );
        expect(output).toContain('React.useState(() => withTheme(a))');
      },
    );

    it('leaves a useState imported from elsewhere, and React or useState bound inside a function', () => {
      const source =
        "import { useState } from 'store';\nimport React from 'react';\nimport { withTheme } from '@rjsf/core';\n" +
        'const [F] = useState(withTheme(a));\nfunction f(React) {\n  React.useState(withTheme(b));\n}\n';
      expect(fix(source).output).toBe(source);
      const shadowed =
        "import { withTheme } from '@rjsf/core';\nfunction f(useState) {\n  useState(withTheme(b));\n}\n";
      expect(fix(shadowed).output).toBe(shadowed);
    });

    it('wraps a dotted --form name held in state', () => {
      const source = `${CORE}const [F] = useState(Mui.Form);\n`;
      const { output } = transformSource(source, { file: 'App.tsx', forms: ['Mui.Form'] });
      expect(output).toBe(`${CORE}const [F] = useState(() => Mui.Form);\n`);
    });

    it('takes useState imported under another name', () => {
      const { output } = fix(
        "import { useState as useS } from 'react';\nimport { withTheme } from '@rjsf/core';\nconst [F, setF] = useS(withTheme(a));\nsetF(withTheme(b));\n",
      );
      expect(output).toContain('useS(() => withTheme(a))');
      expect(output).toContain('setF(() => withTheme(b))');
    });

    it('flags a themed form held in a variable behind satisfies', () => {
      const { entries } = fix(
        "import { withTheme } from '@rjsf/core';\nconst T = withTheme(t);\nconst [F] = useState(T satisfies X);\n",
      );
      expect(entries).toEqual([{ slug: 'with-theme-returns-a-function-component', status: 'flagged', line: 3 }]);
    });

    it('leaves a themed form held in an object or array state alone', () => {
      const source =
        "import { withTheme } from '@rjsf/core';\nconst [s, setS] = useState({ F: withTheme(a) });\nsetS([withTheme(b)]);\n";
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries).toEqual([]);
    });
  });

  describe('classMap', () => {
    it('adds classMap through a namespace import of the theme, and leaves one built on its generateTheme()', () => {
      const ns = "import { withTheme } from '@rjsf/core';\nimport * as Daisy from '@rjsf/daisyui';\n";
      const { output, entries } = fix(
        `${ns}const T = withTheme({ templates: Daisy.generateTemplates(), widgets: Daisy.generateWidgets() });\n`,
      );
      expect(output).toBe(
        `${ns}const T = withTheme({ templates: Daisy.generateTemplates(), widgets: Daisy.generateWidgets(), classMap: Daisy.generateClassMap() });\n`,
      );
      expect(entries.map(({ status }) => status)).toEqual(['fixed']);
      const based = `${ns}const T = withTheme({ ...Daisy.generateTheme(), templates: { ...Daisy.generateTemplates(), Foo } });\n`;
      expect(fix(based)).toEqual({ output: based, entries: [] });
    });

    it('leaves a namespace import of the theme that uses no generator', () => {
      const source = "import * as Daisy from '@rjsf/daisyui';\nexport const A = () => <Daisy.Form schema={{}} />;\n";
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it.each([
      [
        "import Form, { generateWidgets } from '@rjsf/shadcn';\nconst { TextWidget } = generateWidgets();\nexport const A = () => <Form schema={{}} widgets={{ TextWidget }} />;\n",
      ],
      [
        "import { Form, generateTemplates } from '@rjsf/daisyui';\nconst { FieldTemplate } = generateTemplates();\nexport const A = () => <Form schema={{}} templates={{ FieldTemplate }} />;\n",
      ],
      [
        "import * as Daisy from '@rjsf/daisyui';\nconst { TextWidget } = Daisy.generateWidgets();\nexport const A = () => <Daisy.Form schema={{}} widgets={{ TextWidget }} />;\n",
      ],
      [
        "import { Form, generateWidgets } from '@rjsf/daisyui';\nexport const A = memo(() => <Form schema={{}} widgets={generateWidgets()} />);\n",
      ],
      [
        "import { Form, generateWidgets } from '@rjsf/daisyui';\nexport class A extends Component {\n  widgets = generateWidgets();\n  render() {\n    return <Form schema={{}} widgets={this.widgets} />;\n  }\n}\n",
      ],
    ])('doesn’t flag a generator used beside the package’s own Form, which has the class map: %j', (source) => {
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it.each([
      ["import * as Core from '@rjsf/core';\n", 'Core.withTheme({ templates, widgets })'],
      ["import CoreForm from '@rjsf/core';\n", '() => <CoreForm templates={templates} widgets={widgets} />'],
    ])(
      'flags generators beside the package’s own Form where core, imported as %j, may take what they return',
      (core, use) => {
        expect(
          statuses(
            `${core}import { Form, generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst templates = generateTemplates();\nconst widgets = generateWidgets();\nexport const Themed = ${use};\n`,
          ),
        ).toEqual(['flagged themes-from-generators-need-generate-class-map']);
      },
    );

    it('flags generators beside the package’s own Form where core’s withTheme may take what they return', () => {
      expect(
        statuses(
          "import { withTheme } from '@rjsf/core';\nimport Form, { generateTemplates, generateWidgets } from '@rjsf/shadcn';\nconst templates = generateTemplates();\nconst widgets = generateWidgets();\nexport const Themed = withTheme({ templates, widgets });\n",
        ),
      ).toEqual(['flagged themes-from-generators-need-generate-class-map']);
    });

    it.each([
      ['an export const', 'export const templates = generateTemplates();\n'],
      ['an export of a name', 'const templates = generateTemplates();\nexport { templates };\n'],
      ['a default export of a name', 'const widgets = generateWidgets();\nexport default widgets;\n'],
      ['a default export of a call', 'export default generateTemplates();\n'],
      [
        'an export of an object holding its names',
        'const templates = generateTemplates();\nconst widgets = generateWidgets();\nexport const theme = { templates, widgets };\n',
      ],
    ])('flags generators beside the package’s own Form whose result the file gives away as %s', (_, code) => {
      expect(
        statuses(
          `import { Form, generateTemplates, generateWidgets } from '@rjsf/daisyui';\n${code}<Form schema={{}} />;\n`,
        ),
      ).toEqual(['flagged themes-from-generators-need-generate-class-map']);
    });

    it('doesn’t take an exported key or member named like a generated variable for that variable', () => {
      const source =
        "import { Form, generateWidgets } from '@rjsf/daisyui';\nconst widgets = generateWidgets();\nexport const config = { widgets: 1, size: other.widgets };\n<Form widgets={widgets} />;\n";
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it.each([
      ['generateForm()', 'const F = generateForm();\n'],
      ['generateTheme()', 'const T = generateTheme();\n'],
    ])('flags generators whose result the file exports beside %s too', (_, base) => {
      expect(
        statuses(
          `import { generateForm, generateTheme, generateWidgets } from '@rjsf/daisyui';\n${base}export const widgets = { ...generateWidgets(), Mine };\n`,
        ),
      ).toEqual(['flagged themes-from-generators-need-generate-class-map']);
    });

    it('adds classMap on its own line to a theme laid out one property per line, keeping a trailing comma', () => {
      const { output } = fix(
        "import { generateTemplates, generateWidgets } from '@rjsf/shadcn';\nconst theme = {\n  templates: generateTemplates(),\n  widgets: generateWidgets(),\n};\n",
      );
      expect(output).toBe(
        "import { generateClassMap, generateTemplates, generateWidgets } from '@rjsf/shadcn';\nconst theme = {\n  templates: generateTemplates(),\n  widgets: generateWidgets(),\n  classMap: generateClassMap(),\n};\n",
      );
    });

    it.each([
      [
        'a trailing comma',
        'widgets: generateWidgets(), // w\n',
        'widgets: generateWidgets(), // w\n  classMap: generateClassMap(),\n',
      ],
      [
        'no trailing comma',
        'widgets: generateWidgets() // w\n',
        'widgets: generateWidgets(), // w\n  classMap: generateClassMap()\n',
      ],
      [
        'a block comment before the comma',
        'widgets: generateWidgets() /* w */, // x\n',
        'widgets: generateWidgets() /* w */, // x\n  classMap: generateClassMap(),\n',
      ],
    ])('adds classMap after a comment on the last property’s line, with %s', (_, before, after) => {
      const { output } = fix(
        `import { generateTemplates, generateWidgets } from '@rjsf/shadcn';\nconst theme = {\n  templates: generateTemplates(),\n  ${before}};\n`,
      );
      expect(output).toContain(`  ${after}};\n`);
    });

    it.each([
      [
        "import { generateTheme, generateTemplates } from '@rjsf/daisyui';\nconst base = generateTheme();\nexport const t = { ...base, templates: { ...generateTemplates(), Foo } };\n",
      ],
      [
        "import { Theme, generateWidgets } from '@rjsf/shadcn';\nexport const t = { ...Theme, widgets: { ...generateWidgets(), Foo } };\n",
      ],
      [
        "import { Theme, generateWidgets } from '@rjsf/shadcn';\nconst base = Theme;\nexport const t = { ...base, widgets: { ...generateWidgets(), Foo } };\n",
      ],
      [
        "import { generateTemplates, generateTheme, generateWidgets } from '@rjsf/daisyui';\nexport const t = { ...generateTheme(), templates: generateTemplates(), widgets: generateWidgets() };\n",
      ],
    ])('doesn’t flag a theme built on the package’s own generateTheme() or Theme: %j', (source) => {
      expect(fix(source)).toEqual({ output: source, entries: [] });
    });

    it('uses generateClassMap where it is already imported', () => {
      const { output } = fix(
        "import { generateClassMap as cm, generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst t = { templates: generateTemplates(), widgets: generateWidgets() };\n",
      );
      expect(output).toContain('widgets: generateWidgets(), classMap: cm() }');
    });

    it.each([["'classMap': mine"], ['classMap() { return mine; }'], ['get classMap() { return mine; }']])(
      'leaves a theme alone that already has %s',
      (classMapProperty) => {
        const source = `import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst t = { templates: generateTemplates(), widgets: generateWidgets(), ${classMapProperty} };\n`;
        expect(fix(source).output).toBe(source);
      },
    );

    it.each([['...base'], ['[key]: mine'], ['[key]() { return mine; }']])(
      'flags a theme it can’t complete beside %s, which may carry a classMap',
      (property) => {
        expect(
          statuses(
            `import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst t = { ${property}, templates: generateTemplates(), widgets: generateWidgets() };\n`,
          ),
        ).toEqual(['flagged themes-from-generators-need-generate-class-map']);
      },
    );

    it.each([["['other']"], ["['']"]])('completes a theme beside a computed key it can read, %s', (key) => {
      const source = `import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst t = { ${key}: 1, templates: generateTemplates(), widgets: generateWidgets() };\n`;
      expect(statuses(source)).toEqual(['fixed themes-from-generators-need-generate-class-map']);
    });

    it('flags a theme it can’t complete beside one it completes', () => {
      expect(
        statuses(
          "import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst a = { templates: generateTemplates(), widgets: generateWidgets() };\nconst b = { ...base, templates: generateTemplates(), widgets: generateWidgets() };\n",
        ),
      ).toEqual([
        'fixed themes-from-generators-need-generate-class-map',
        'flagged themes-from-generators-need-generate-class-map',
      ]);
    });

    it('flags a theme built partly from a generator beside one it completes', () => {
      expect(
        statuses(
          "import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst a = { templates: generateTemplates(), widgets: generateWidgets() };\nconst b = { templates: { ...generateTemplates(), Foo }, widgets: generateWidgets() };\nconst c = { widgets: generateWidgets() };\n",
        ),
      ).toEqual([
        'fixed themes-from-generators-need-generate-class-map',
        'flagged themes-from-generators-need-generate-class-map',
        'flagged themes-from-generators-need-generate-class-map',
      ]);
    });

    it('flags a theme spreading something other than a base theme and built partly from a generator', () => {
      expect(
        statuses(
          "import { generateTemplates, generateTheme, generateWidgets } from '@rjsf/daisyui';\nconst base = generateTheme();\nconst a = { templates: generateTemplates(), widgets: generateWidgets() };\nconst b = { ...other, templates: { ...generateTemplates(), Foo }, widgets: generateWidgets() };\nconst c = { ...base, templates: { ...generateTemplates(), Foo } };\n",
        ),
      ).toEqual([
        'fixed themes-from-generators-need-generate-class-map',
        'flagged themes-from-generators-need-generate-class-map',
      ]);
    });

    it('still flags the theme it can’t complete on a second run, at the object', () => {
      const first = fix(
        "import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst a = { templates: generateTemplates(), widgets: generateWidgets() };\nconst b = { ...base, templates: generateTemplates(), widgets: generateWidgets() };\n",
      );
      expect(fix(first.output).entries).toEqual([
        { slug: 'themes-from-generators-need-generate-class-map', status: 'flagged', line: 3 },
      ]);
    });

    it('flags a theme where generateClassMap is already another name', () => {
      const source =
        "import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst generateClassMap = () => ({});\nconst t = { templates: generateTemplates(), widgets: generateWidgets() };\n";
      const { output, entries } = fix(source);
      expect(output).toBe(source);
      expect(entries.map(({ status }) => status)).toEqual(['flagged']);
    });

    it('imports generateClassMap for one theme only where a file completes both', () => {
      const { output, entries } = fix(
        "import { generateTemplates, generateWidgets } from '@rjsf/daisyui';\nimport { generateTemplates as st, generateWidgets as sw } from '@rjsf/shadcn';\nconst a = { templates: generateTemplates(), widgets: generateWidgets() };\nconst b = { templates: st(), widgets: sw() };\n",
      );
      expect(output.match(/generateClassMap,/g)).toHaveLength(1);
      expect(entries.map(({ status }) => status)).toEqual(['fixed', 'flagged']);
    });

    it('flags a theme it can’t complete where generateClassMap is imported but not called', () => {
      expect(
        statuses(
          "import { generateClassMap, generateTemplates, generateWidgets } from '@rjsf/daisyui';\nconst t = make(generateTemplates(), generateWidgets());\n",
        ),
      ).toEqual(['flagged themes-from-generators-need-generate-class-map']);
    });
  });

  it.each([
    ['a parameter', 'function save(form: Form<D>) {\n  return form.state.formData;\n}\n'],
    ['a nullable variable', 'let form: Form | null = null;\n'],
    ['a class property', 'class A {\n  form: Form;\n}\n'],
    ['a member of an interface', 'interface Props {\n  form: Form | null;\n}\n'],
  ])('reports %s typed as the Form instance itself as possible, beside its type’s rewrite', (_, code) => {
    expect(statuses(`${CORE}${code}`)).toEqual([
      'possible form-ref-is-a-formref-handle',
      'fixed form-ref-is-a-formref-handle',
    ]);
  });

  it('reports nothing for a qualified type name in a file importing core’s Form', () => {
    expect(statuses(`${CORE}let x: React.Component;\nconst y: Foo.Bar = z;\n<Form />;\n`)).toEqual([]);
  });

  it('reports a value typed as FormRef once core’s Form is no longer imported', () => {
    expect(statuses(`import type { FormRef } from '@rjsf/core';\nfunction save(form: FormRef) {}\n`)).toEqual([
      'possible form-ref-is-a-formref-handle',
    ]);
  });

  it('still reports a value typed as the instance on a second run, once its type is FormRef', () => {
    const { output } = fix(`${CORE}function save(form: Form<D>) {\n  return form.state.formData;\n}\n`);
    expect(statuses(output)).toEqual(['possible form-ref-is-a-formref-handle']);
  });

  it('reports nothing more for a Form type held in a ref type', () => {
    expect(statuses(`${CORE}function f(ref: RefObject<Form>) {}\n`)).toEqual(['fixed form-ref-is-a-formref-handle']);
  });

  it('notes on a bare Form type that v6 typed its data as any', () => {
    const notes = (source: string) =>
      transformSource(source, { file: 'App.tsx', only: ['form-props'] }).entries.map(({ note }) => note);
    expect(notes(`${CORE}const a = useRef<Form>(null);\n`)).toEqual([expect.stringContaining('`any`')]);
    expect(notes(`${CORE}const a = useRef<Form<D>>(null);\n`)).toEqual([undefined]);
  });

  it.each([
    ['useEffect', 'useEffect(() => {}, [ref.current]);'],
    ['React.useMemo', 'React.useMemo(() => 1, [ref.current]);'],
    ['useImperativeHandle', 'useImperativeHandle(outer, () => ({}), [ref.current]);'],
    ['an aliased useEffect', "import { useEffect as onMount } from 'react';\nonMount(() => {}, [ref.current]);"],
  ])('leaves a Form ref’s current in %s’s dependency list alone', (_, call) => {
    expect(statuses(`${CORE}const ref = useRef<FormRef>(null);\n${call}\n<Form ref={ref} />;\n`)).toEqual([]);
  });

  it('still reports a Form ref’s current in another hook’s array as held', () => {
    expect(
      statuses(`${CORE}const ref = useRef<FormRef>(null);\nuseThing(() => {}, [ref.current]);\n<Form ref={ref} />;\n`),
    ).toEqual(['possible form-ref-is-a-formref-handle']);
  });
});
