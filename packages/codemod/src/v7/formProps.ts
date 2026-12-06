import type { ASTNode, JSCodeshift } from 'jscodeshift';

import { elementOf } from './forms.ts';
import type { Transform } from './types.ts';

const LIVE = 'live-validate-live-omit-booleans-removed';

/** A lint or type-check directive that governs the line or node after it; a `-disable-line` one stays with its own line */
const DIRECTIVE = /^\s*(?:(?:eslint|oxlint)-disable-next-line|@ts-|prettier-ignore|biome-ignore)/;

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

/** `Form` props whose v6 value v7 reads differently or not at all */
export const formProps: Transform = {
  name: 'form-props',
  guideFixtures: [LIVE],
  run({ j, root, edits, quoted, forms, importsRjsf, report }) {
    root.find(j.JSXAttribute).forEach((path) => {
      const { node } = path;
      const { name, value, loc } = node;
      const expression = value?.type === 'JSXExpressionContainer' ? value.expression : undefined;
      if (
        (name.name !== 'liveValidate' && name.name !== 'liveOmit') ||
        value?.type === 'StringLiteral' ||
        isStringValued(j, expression)
      ) {
        return;
      }
      const { opening, isForm } = elementOf(j, path, forms);
      const line = loc?.start.line;
      // `--form` names put every file in scope, so a match by shape alone still needs the file's own @rjsf import
      const untraced = !isForm && importsRjsf ? ' on a component not traced to Form; pass --form if it is one' : '';
      if (value != null && expression?.type !== 'BooleanLiteral') {
        if (isForm || untraced) {
          const note = `\`${name.name}\` must now be 'onChange' or 'onBlur', and a boolean is read as off${untraced}`;
          report({ slug: LIVE, status: 'possible', line, note });
        }
        return;
      }
      if (!isForm) {
        if (untraced) {
          report({ slug: LIVE, status: 'flagged', line, note: `boolean \`${name.name}\`${untraced}` });
        }
        return;
      }
      report({ slug: LIVE, status: 'fixed', line });
      // Only the boolean is replaced where its braces hold a comment too, so the comment stays
      const braced = value != null && expression !== undefined && edits.text(value) !== `{${edits.text(expression)}}`;
      const attributes = opening?.attributes ?? [];
      if (value == null) {
        edits.insertAfter(name, `=${quoted('onChange', 'attribute')}`);
      } else if (expression?.type === 'BooleanLiteral' && expression.value) {
        edits.replace(braced ? expression : value, braced ? quoted('onChange') : quoted('onChange', 'attribute'));
      } else if (attributes.slice(0, attributes.indexOf(node)).some(({ type }) => type === 'JSXSpreadAttribute')) {
        // A spread before it may carry the prop, which the `false` overrode; one after it wins anyway
        edits.replace(expression, 'undefined');
      } else {
        const tookLine = edits.remove(node);
        const leading = (node as { leadingComments?: { value: string }[] | null }).leadingComments ?? [];
        // Where code stays on its line, the directive still governs that line
        if (tookLine && leading.some(({ value: comment }) => DIRECTIVE.test(comment))) {
          const note = `the directive above the removed \`${name.name}\` now applies to the line after it`;
          report({ slug: LIVE, status: 'flagged', line, note });
        }
      }
    });
  },
};
