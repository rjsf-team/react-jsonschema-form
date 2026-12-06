import type { ASTNode, JSCodeshift } from 'jscodeshift';

import { rangeOf } from './edits.ts';
import { nameOf } from './forms.ts';
import { addNamedImport, importedAs } from './importEdits.ts';
import type { TransformContext } from './types.ts';

export const HANDLE = 'form-ref-is-a-formref-handle';

/** What v6's `Form` instance had that v7's `FormRef` handle doesn't, by the guide entry about each */
const INSTANCE_MEMBERS: Record<string, [slug: string, note: string]> = {
  setState: [HANDLE, 'use `setFieldValue(path, value)`'],
  formElement: [HANDLE, 'the handle doesn’t expose the DOM element'],
  omitExtraData: ['form-omit-extra-data-method-removed', 'use `SchemaUtils.omitExtraData(schema, formData)`'],
};

/** Array, Map and Set methods that change what they are called on, so a call of one under `formData` is a write */
const MUTATORS = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
  'set',
  'add',
  'delete',
  'clear',
]);

interface Member {
  object: ASTNode;
  property: ASTNode;
  computed?: boolean;
}

const isMember = (j: JSCodeshift, node: unknown): node is Member =>
  j.MemberExpression.check(node) || j.OptionalMemberExpression.check(node);

/** A member access's property name, for a non-computed one */
const propertyOf = (j: JSCodeshift, node: unknown) =>
  isMember(j, node) && !node.computed && j.Identifier.check(node.property) ? node.property.name : undefined;

/** Whether a node reads `.current` off something, as a ref does, looking through a `!` or an `as` */
const isRefCurrent = (j: JSCodeshift, node: unknown): boolean =>
  j.TSNonNullExpression.check(node) || j.TSAsExpression.check(node)
    ? isRefCurrent(j, node.expression)
    : propertyOf(j, node) === 'current';

/** `Form` from `@rjsf/core` written as a type is v6's instance type, which v7 calls `FormRef`, wherever it appears */
function refTypes({ j, root, edits, report }: TransformContext) {
  const isDefault = (specifier: { type: string }) => specifier.type === 'ImportDefaultSpecifier';
  const declaration = root
    .find(j.ImportDeclaration, { source: { value: '@rjsf/core' } })
    .filter(({ node }) => (node.specifiers ?? []).some(isDefault))
    .nodes()[0];
  const form = nameOf(declaration?.specifiers?.find(isDefault)?.local);
  if (!declaration || !form) {
    return;
  }
  const references = root.find(j.TSTypeReference, { typeName: { name: form } });
  const flag = (note: string) =>
    references.forEach(({ node }) => {
      const line = node.loc?.start.line;
      report({ slug: HANDLE, status: 'flagged', line, note: `${note}; change the type to @rjsf/core’s \`FormRef\`` });
    });
  if (references.length === 0) {
    return;
  }
  const existing = importedAs(j, root, '@rjsf/core', 'FormRef');
  if (!existing && root.find(j.Identifier, { name: 'FormRef' }).length > 0) {
    flag('`FormRef` is already a name in this file');
  } else if (!existing && !addNamedImport(edits, declaration, 'FormRef', true)) {
    flag('`FormRef` can’t be added to this import');
  } else {
    references.forEach(({ node }) => {
      edits.replace(node.typeName, existing ?? 'FormRef');
      // v6's `Form` also took the schema and context types, which `FormRef` doesn't
      const [data, ...rest] = node.typeParameters?.params ?? [];
      if (rest.length > 0) {
        edits.replaceAfter(data, node.typeParameters, '>');
      }
      report({ slug: HANDLE, status: 'fixed', line: node.loc?.start.line });
    });
  }
}

/** Reads through a ref of what v6's `Form` instance had: `state.formData` is rewritten and the rest flagged */
export function formRefs(context: TransformContext) {
  const { j, root, edits, report } = context;
  refTypes(context);
  root.find(j.Node).forEach((path) => {
    const { node } = path;
    // A ref's `reset` passed straight as a handler is called with the event, which v7 reads as the data to reset to
    if (j.JSXAttribute.check(node)) {
      const expression = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : undefined;
      if (
        /^on[A-Z]/.test(nameOf(node.name) ?? '') &&
        propertyOf(j, expression) === 'reset' &&
        isMember(j, expression) &&
        isRefCurrent(j, expression.object)
      ) {
        // Inserted around it, so an edit inside it doesn't overlap
        edits.insertBefore(expression, '() => ');
        edits.insertAfter(expression, '()');
        report({ slug: 'form-ref-reset-as-event-handler-seeds-event', status: 'fixed', line: node.loc?.start.line });
      }
      return;
    }
    const property = propertyOf(j, node);
    if (!property || !isMember(j, node)) {
      return;
    }
    const line = node.loc?.start.line;
    const onRef = isRefCurrent(j, node.object);
    const state = propertyOf(j, node.object) === 'state' && isMember(j, node.object) ? node.object : undefined;
    if (onRef && Object.hasOwn(INSTANCE_MEMBERS, property)) {
      const [slug, note] = INSTANCE_MEMBERS[property];
      report({ slug, status: 'flagged', line, note: `\`.${property}\` through a ref: ${note}` });
    } else if (onRef && property === 'validate') {
      const call: unknown = path.parent?.node;
      if (j.CallExpression.check(call) && call.callee === node && call.arguments.length > 1) {
        const note = '`validate()` takes only the data';
        report({ slug: 'form-ref-validate-takes-only-the-data', status: 'flagged', line, note });
      }
    } else if (state && isRefCurrent(j, state.object)) {
      // A write to `formData` or to something under it, as in `.state.formData.name = x` or `(.state.formData as D).x = y`
      let target = path;
      while (
        (isMember(j, target.parent?.node) && target.parent.node.object === target.node) ||
        j.TSNonNullExpression.check(target.parent?.node) ||
        j.TSAsExpression.check(target.parent?.node)
      ) {
        target = target.parent;
      }
      const parent: unknown = target.parent?.node;
      const isLeft =
        j.AssignmentExpression.check(parent) ||
        j.AssignmentPattern.check(parent) ||
        j.ForOfStatement.check(parent) ||
        j.ForInStatement.check(parent);
      const written =
        (isLeft && parent.left === target.node) ||
        // A destructuring target, as in `[ref.current.state.formData] = x`
        j.ArrayPattern.check(parent) ||
        j.RestElement.check(parent) ||
        (j.ObjectProperty.check(parent) &&
          parent.value === target.node &&
          j.ObjectPattern.check(target.parent.parent?.node)) ||
        j.UpdateExpression.check(parent) ||
        (j.UnaryExpression.check(parent) && parent.operator === 'delete') ||
        (j.CallExpression.check(parent) &&
          parent.callee === target.node &&
          MUTATORS.has(propertyOf(j, target.node) ?? '')) ||
        (j.CallExpression.check(parent) &&
          parent.arguments[0] === target.node &&
          edits.text(parent.callee) === 'Object.assign');
      if (property === 'formData' && !written) {
        // From `state` on, which keeps the `.` or `?.` before it, any parentheses closing after `ref.current`, and any
        // edit inside `ref.current` from overlapping this one; parentheses closing after `state` are kept too
        const closing = edits
          .text({ start: rangeOf(state)[1], end: rangeOf(node)[1] })
          .replace(/\??\.\s*formData$/, '');
        edits.replace({ start: rangeOf(state.property)[0], end: rangeOf(node)[1] }, `getFormData()${closing}`);
        report({ slug: HANDLE, status: 'fixed', line });
      } else {
        report({ slug: HANDLE, status: 'flagged', line, note: `\`.state.${property}\` through a ref` });
      }
    } else if (onRef && property === 'state' && !propertyOf(j, path.parent?.node)) {
      // `.state.<name>` is the branch above; this is `.state` read whole, such as by destructuring
      report({ slug: HANDLE, status: 'flagged', line, note: '`.state` through a ref' });
    }
  });
}
