import type { ASTNode, JSCodeshift, JSXAttribute, JSXOpeningElement } from 'jscodeshift';

import { DIRECTIVE } from './edits.ts';
import { classMap, themedFormState } from './formFactories.ts';
import { HANDLE, formRefs } from './formRefs.ts';
import { isFormElement, nameOf } from './forms.ts';
import type { Transform, TransformContext } from './types.ts';

const LIVE = 'live-validate-live-omit-booleans-removed';
const EXTRA_ERRORS = 'extra-errors-block-submit-by-default';
const UPDATE_STRATEGY = 'experimental-component-update-strategy-removed';
const REMOVE_EMPTY = 'remove-empty-optional-objects-removed';

/** Props v7's `Form` no longer reads, which are flagged on a component that may be a `Form` and can't be traced to one */
const REMOVED_PROPS: Record<string, string> = {
  extraErrorsBlockSubmit: EXTRA_ERRORS,
  experimental_componentUpdateStrategy: UPDATE_STRATEGY,
  removeEmptyOptionalObjects: REMOVE_EMPTY,
  _internalFormWrapper: 'internal-form-wrapper-removed',
};

/** Props v7 still reads differently, which are flagged on a `Form` for the user to check */
const CHANGED_PROPS: Record<string, [slug: string, note: string]> = {
  omitExtraData: ['omit-extra-data-submit-keeps-the-omitted-data', 'check code that reads the data after a submit'],
  translateString: ['translate-string-table-needs-new-keys', 'check that it falls back for keys it doesn’t know'],
  useFallbackUiForUnsupportedType: [
    'fallback-ui-renders-type-lists-with-a-type-selector',
    'fields with a list of types now show a type selector',
  ],
};

/** Props v7 dropped with nothing to replace them */
const DROPPED_PROPS: Record<string, [slug: string, note?: string]> = {
  experimental_componentUpdateStrategy: [UPDATE_STRATEGY],
  removeEmptyOptionalObjects: [
    REMOVE_EMPTY,
    '`omitExtraData` now prunes empty optional objects, but also drops data the schema doesn’t describe',
  ],
};

/** Exports v7 removed, by package, which are flagged where they are imported */
const REMOVED_EXPORTS: Record<string, Record<string, string>> = {
  '@rjsf/utils': {
    shouldRender: UPDATE_STRATEGY,
    shallowEquals: UPDATE_STRATEGY,
    ComponentUpdateStrategy: UPDATE_STRATEGY,
    removeOptionalEmptyObjects: REMOVE_EMPTY,
  },
  '@rjsf/core': { FormState: HANDLE },
};

/** A JSX attribute by name, ignoring spreads */
function attributeOf(opening: JSXOpeningElement, name: string): JSXAttribute | undefined {
  return opening.attributes?.find(
    (attribute): attribute is JSXAttribute => attribute.type === 'JSXAttribute' && attribute.name.name === name,
  );
}

const hasSpread = (opening: JSXOpeningElement) =>
  opening.attributes?.some((attribute) => attribute.type === 'JSXSpreadAttribute') ?? false;

/** Whether an expression can only give a string or `undefined`, which v7 reads as it is */
function isStringValued(j: JSCodeshift, node: ASTNode | null | undefined): boolean {
  if (j.StringLiteral.check(node) || j.TemplateLiteral.check(node)) {
    return true;
  }
  if (j.Identifier.check(node)) {
    return node.name === 'undefined';
  }
  if (j.TSAsExpression.check(node) || j.TSSatisfiesExpression.check(node)) {
    return isStringValued(j, node.expression);
  }
  if (j.ConditionalExpression.check(node)) {
    return isStringValued(j, node.consequent) && isStringValued(j, node.alternate);
  }
  return j.LogicalExpression.check(node) && isStringValued(j, node.left) && isStringValued(j, node.right);
}

/** A prop removed from an element, and the guide entry it was removed for */
type Removed = [attribute: JSXAttribute, slug: string];

/** A boolean `liveValidate` or `liveOmit`, which v7 reads as off */
function liveProp(
  context: TransformContext,
  opening: JSXOpeningElement,
  isForm: boolean,
  name: string,
  removed: Removed[],
) {
  const { j, edits, quoted, importsRjsf, report } = context;
  const attribute = attributeOf(opening, name);
  const value = attribute?.value;
  const expression = value?.type === 'JSXExpressionContainer' ? value.expression : undefined;
  if (!attribute || value?.type === 'StringLiteral' || isStringValued(j, expression)) {
    return;
  }
  const line = attribute.loc?.start.line;
  // `--form` names put every file in scope, so a match by shape alone still needs the file's own @rjsf import
  const untraced = !isForm && importsRjsf ? ' on a component not traced to Form; pass --form if it is one' : '';
  if (value != null && expression?.type !== 'BooleanLiteral') {
    if (isForm || untraced) {
      const note = `\`${name}\` must now be 'onChange' or 'onBlur', and a boolean is read as off${untraced}`;
      report({ slug: LIVE, status: 'possible', line, note });
    }
  } else if (!isForm) {
    if (untraced) {
      report({ slug: LIVE, status: 'flagged', line, note: `boolean \`${name}\`${untraced}` });
    }
  } else {
    report({ slug: LIVE, status: 'fixed', line });
    // Only the boolean is replaced where its braces hold a comment too, so the comment stays
    const braced = value != null && expression !== undefined && edits.text(value) !== `{${edits.text(expression)}}`;
    const attributes = opening.attributes ?? [];
    if (value == null) {
      edits.insertAfter(attribute.name, `=${quoted('onChange', 'attribute')}`);
    } else if (expression?.type === 'BooleanLiteral' && expression.value) {
      edits.replace(braced ? expression : value, braced ? quoted('onChange') : quoted('onChange', 'attribute'));
    } else if (attributes.slice(0, attributes.indexOf(attribute)).some(({ type }) => type === 'JSXSpreadAttribute')) {
      // A spread before it may carry the prop, which the `false` overrode; one after it wins anyway
      edits.replace(expression, 'undefined');
    } else {
      edits.remove(attribute);
      removed.push([attribute, LIVE]);
    }
  }
}

/** A directive above a removed prop whose line goes with it now governs the line after it */
function movedDirectives({ edits, report }: TransformContext, removed: readonly Removed[]) {
  for (const [attribute, slug] of removed) {
    const leading = (attribute as { leadingComments?: { value: string }[] | null }).leadingComments ?? [];
    // Where code stays on its line, the directive still governs that line
    if (leading.some(({ value }) => DIRECTIVE.test(value)) && edits.takesLine(attribute)) {
      const note = `the directive above the removed \`${nameOf(attribute.name)}\` now applies to the line after it`;
      report({ slug, status: 'flagged', line: attribute.loc?.start.line, note });
    }
  }
}

/** `extraErrorsBlockSubmit` becomes `extraErrorsAreWarnings`, keeping what the form did under v6 */
function extraErrors({ edits, report }: TransformContext, opening: JSXOpeningElement) {
  const blockSubmit = attributeOf(opening, 'extraErrorsBlockSubmit');
  const areWarnings = attributeOf(opening, 'extraErrorsAreWarnings');
  const passed = attributeOf(opening, 'extraErrors');
  if (blockSubmit && areWarnings) {
    const note = 'both `extraErrorsBlockSubmit` and `extraErrorsAreWarnings` are set; keep `extraErrorsAreWarnings`';
    report({ slug: EXTRA_ERRORS, status: 'flagged', line: blockSubmit.loc?.start.line, note });
  } else if (blockSubmit) {
    const { value } = blockSubmit;
    const expression = value?.type === 'JSXExpressionContainer' ? value.expression : undefined;
    const line = blockSubmit.loc?.start.line;
    if (value == null) {
      // Written out, since an absent `extraErrorsAreWarnings` next to `extraErrors` is what this rule adds one to
      edits.replace(blockSubmit, 'extraErrorsAreWarnings={false}');
    } else if (expression?.type === 'BooleanLiteral' && expression.value) {
      // Only the name and the boolean are replaced, so a comment in the braces stays
      edits.replace(blockSubmit.name, 'extraErrorsAreWarnings');
      edits.replace(expression, 'false');
    } else if (expression?.type === 'BooleanLiteral') {
      edits.replace(blockSubmit, 'extraErrorsAreWarnings');
    } else if (expression && expression.type !== 'JSXEmptyExpression') {
      // The expression is wrapped rather than rewritten, so the edits other rules make inside it still land
      const simple = ['Identifier', 'MemberExpression', 'OptionalMemberExpression', 'CallExpression'];
      const parens = !simple.includes(expression.type);
      edits.replace(blockSubmit.name, 'extraErrorsAreWarnings');
      edits.insertBefore(expression, parens ? '!(' : '!');
      if (parens) {
        edits.insertAfter(expression, ')');
      }
    } else {
      const note = '`extraErrorsBlockSubmit` has a value it can’t read';
      report({ slug: EXTRA_ERRORS, status: 'flagged', line, note });
      return;
    }
    report({ slug: EXTRA_ERRORS, status: 'fixed', line });
    const attributes = opening.attributes ?? [];
    // Under v6 a spread after it could override it, and v7 ignores the `extraErrorsBlockSubmit` that spread carries
    if (attributes.slice(attributes.indexOf(blockSubmit)).some(({ type }) => type === 'JSXSpreadAttribute')) {
      const note =
        'a spread after it may pass `extraErrorsBlockSubmit`, which v7 ignores; pass `extraErrorsAreWarnings`';
      report({ slug: EXTRA_ERRORS, status: 'flagged', line, note });
    }
  } else if (!passed && !areWarnings && hasSpread(opening)) {
    const note = 'a spread may carry `extraErrors`, which now block submit unless `extraErrorsAreWarnings`';
    report({ slug: EXTRA_ERRORS, status: 'possible', line: opening.loc?.start.line, note });
  } else if (passed && !areWarnings) {
    const line = passed.loc?.start.line;
    if (hasSpread(opening)) {
      const note =
        'a spread may set `extraErrorsBlockSubmit`; v7 blocks submit on `extraErrors` unless `extraErrorsAreWarnings`';
      report({ slug: EXTRA_ERRORS, status: 'flagged', line, note });
    } else {
      edits.insertSiblingAfter(passed, 'extraErrorsAreWarnings');
      const note = '`extraErrors` now block submit by default; `extraErrorsAreWarnings` keeps v6’s behaviour';
      report({ slug: EXTRA_ERRORS, status: 'fixed', line, note });
    }
  }
}

function droppedProps({ edits, report }: TransformContext, opening: JSXOpeningElement, removed: Removed[]) {
  for (const [name, [slug, note]] of Object.entries(DROPPED_PROPS)) {
    const attribute = attributeOf(opening, name);
    if (attribute) {
      edits.remove(attribute);
      removed.push([attribute, slug]);
      report({ slug, status: 'fixed', line: attribute.loc?.start.line, note });
    }
  }
}

/** What a `Form` is passed that the user has to check */
function flaggedProps({ report }: TransformContext, opening: JSXOpeningElement) {
  const wrapper = attributeOf(opening, '_internalFormWrapper');
  if (wrapper) {
    report({ slug: 'internal-form-wrapper-removed', status: 'flagged', line: wrapper.loc?.start.line });
  }
  const seed = attributeOf(opening, 'initialFormData');
  if (seed && attributeOf(opening, 'formData')) {
    const note = 'pass `initialFormData` or `formData`, not both';
    report({ slug: 'form-takes-initial-form-data-or-form-data', status: 'flagged', line: seed.loc?.start.line, note });
  }
  for (const [name, [slug, note]] of Object.entries(CHANGED_PROPS)) {
    const attribute = attributeOf(opening, name);
    if (attribute) {
      report({ slug, status: 'flagged', line: attribute.loc?.start.line, note });
    }
  }
}

/** `Form` props whose v6 value v7 reads differently or not at all */
export const formProps: Transform = {
  name: 'form-props',
  guideFixtures: [
    LIVE,
    EXTRA_ERRORS,
    'form-ref-is-a-formref-handle',
    'form-ref-reset-as-event-handler-seeds-event',
    'with-theme-returns-a-function-component',
    'themes-from-generators-need-generate-class-map',
  ],
  run(context) {
    const { j, root, forms, importsRjsf, report } = context;
    root.find(j.JSXOpeningElement).forEach(({ node: opening }) => {
      const isForm = isFormElement(opening, forms);
      const removed: Removed[] = [];
      for (const name of ['liveValidate', 'liveOmit']) {
        liveProp(context, opening, isForm, name, removed);
      }
      if (isForm) {
        extraErrors(context, opening);
        droppedProps(context, opening, removed);
        // Once every removal on the element is known, since props removed together may take a line neither takes alone
        movedDirectives(context, removed);
        flaggedProps(context, opening);
      } else if (importsRjsf) {
        for (const [name, slug] of Object.entries(REMOVED_PROPS)) {
          const attribute = attributeOf(opening, name);
          if (attribute) {
            const note = `\`${name}\` on a component not traced to Form; pass --form if it is one`;
            report({ slug, status: 'flagged', line: attribute.loc?.start.line, note });
          }
        }
      }
    });
    // Matched by package, so a file that only re-exports from @rjsf is in scope too
    const flagRemoved = (source: unknown, name: string, line: number | undefined) => {
      const removed =
        typeof source === 'string' && Object.hasOwn(REMOVED_EXPORTS, source) ? REMOVED_EXPORTS[source] : {};
      if (Object.hasOwn(removed, name)) {
        report({
          slug: removed[name],
          status: 'flagged',
          line,
          note: `\`${name}\` was removed from ${String(source)}`,
        });
      }
    };
    root.find(j.ImportSpecifier).forEach(({ node, parent }) => {
      flagRemoved(parent.node.source?.value, nameOf(node.imported) ?? '', node.loc?.start.line);
    });
    root.find(j.ExportSpecifier).forEach(({ node, parent }) => {
      flagRemoved(parent.node.source?.value, nameOf(node.local) ?? '', node.loc?.start.line);
    });
    root.find(j.ImportNamespaceSpecifier).forEach(({ node, parent }) => {
      const source: unknown = parent.node.source?.value;
      const namespace = { name: nameOf(node.local) };
      root.find(j.MemberExpression, { object: namespace, computed: false }).forEach(({ node: member }) => {
        flagRemoved(source, nameOf(member.property as { name?: unknown }) ?? '', member.loc?.start.line);
      });
      root.find(j.TSQualifiedName, { left: namespace }).forEach(({ node: qualified }) => {
        flagRemoved(source, nameOf(qualified.right as { name?: unknown }) ?? '', qualified.loc?.start.line);
      });
    });
    if (!importsRjsf) {
      return;
    }
    root.find(j.ObjectProperty).forEach(({ node }) => {
      const line = node.loc?.start.line;
      let key = j.Identifier.check(node.key) ? node.key.name : undefined;
      if (j.StringLiteral.check(node.key)) {
        key = node.key.value;
      }
      let { value } = node;
      while (j.TSAsExpression.check(value) || j.TSSatisfiesExpression.check(value)) {
        value = value.expression;
      }
      if (key === '_internalFormWrapper') {
        // The ThemeProps passed to withTheme() carry it too
        report({ slug: 'internal-form-wrapper-removed', status: 'flagged', line });
      } else if (key === 'constAsDefaults' && value.type === 'StringLiteral' && value.value === 'skipOneOf') {
        const note = "`constAsDefaults: 'skipOneOf'` is deprecated";
        report({ slug: 'const-as-defaults-skip-one-of-deprecated', status: 'flagged', line, note });
      }
    });
    formRefs(context);
    themedFormState(context);
    classMap(context);
  },
};
