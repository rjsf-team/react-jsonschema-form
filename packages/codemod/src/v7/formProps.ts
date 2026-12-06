import { elementOf } from './forms.ts';
import type { Transform } from './types.ts';

const LIVE = 'live-validate-live-omit-booleans-removed';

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
        expression?.type === 'StringLiteral' ||
        (expression?.type === 'Identifier' && expression.name === 'undefined')
      ) {
        return;
      }
      const { opening, isForm } = elementOf(j, path, forms);
      const line = loc?.start.line;
      if (value != null && expression?.type !== 'BooleanLiteral') {
        if (isForm) {
          const note = `\`${name.name}\` must now be 'onChange' or 'onBlur'; a boolean is read as off`;
          report({ slug: LIVE, status: 'flagged', line, note });
        }
        return;
      }
      if (!isForm) {
        // `--form` names put every file in scope, so a match by shape alone still needs the file's own @rjsf import
        if (importsRjsf) {
          const note = `boolean \`${name.name}\` on a component not traced to Form; pass --form if it is one`;
          report({ slug: LIVE, status: 'flagged', line, note });
        }
        return;
      }
      report({ slug: LIVE, status: 'fixed', line });
      // Only the boolean is replaced where its braces hold a comment too, so the comment stays
      const braced = value != null && expression !== undefined && edits.text(value) !== `{${edits.text(expression)}}`;
      if (value == null) {
        edits.insertAfter(name, `=${quoted('onChange')}`);
      } else if (expression?.type === 'BooleanLiteral' && expression.value) {
        edits.replace(braced ? expression : value, quoted('onChange'));
      } else if (opening?.attributes?.some((attribute) => attribute.type === 'JSXSpreadAttribute')) {
        // A spread may carry the prop, which the `false` overrode
        edits.replace(expression, 'undefined');
      } else {
        edits.remove(node);
      }
    });
  },
};
