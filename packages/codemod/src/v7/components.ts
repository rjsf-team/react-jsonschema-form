import type { ASTPath, Collection, JSCodeshift } from 'jscodeshift';

import { bindingOf, declarationOf, isFunction, isMember, keyName, keyOf, propertyOf, typeReferences } from './ast.ts';
import { isPackage, typeImportOf } from './importEdits.ts';

/**
 * What a component is to RJSF: `fields`, `widgets` or `templates`, then the registry key it is registered under, as
 * `templates.FieldTemplate`, where that is known; a props type gives `fields` or `widgets` alone for those two
 */
export type Role = string;

/** `@rjsf/utils`' props types of a component, v6's and v7's, by the role they give it */
const ROLE_TYPES = new Map<string, Role>([
  ['Field', 'fields'],
  ['FieldProps', 'fields'],
  ['Widget', 'widgets'],
  ['WidgetProps', 'widgets'],
  ['BaseInputTemplateProps', 'templates.BaseInputTemplate'],
  ['FieldTemplateProps', 'templates.FieldTemplate'],
  ['ArrayFieldTemplateProps', 'templates.ArrayFieldTemplate'],
  ['ArrayFieldTitleProps', 'templates.ArrayFieldTitleTemplate'],
  ['ArrayFieldDescriptionProps', 'templates.ArrayFieldDescriptionTemplate'],
  ['ArrayFieldItemTemplateProps', 'templates.ArrayFieldItemTemplate'],
  ['ArrayFieldItemTemplateType', 'templates.ArrayFieldItemTemplate'],
  ['ArrayFieldItemButtonsTemplateProps', 'templates.ArrayFieldItemButtonsTemplate'],
  // The props `ArrayFieldTemplate` and `ObjectFieldTemplate` share, which no key registers alone
  ['ContainerFieldTemplateProps', 'templates.ContainerFieldTemplate'],
  ['ObjectFieldTemplateProps', 'templates.ObjectFieldTemplate'],
  ['CyclicSchemaExpandProps', 'templates.CyclicSchemaExpandTemplate'],
  ['FieldErrorProps', 'templates.FieldErrorTemplate'],
  ['FieldHelpProps', 'templates.FieldHelpTemplate'],
  ['UnsupportedFieldProps', 'templates.UnsupportedFieldTemplate'],
  ['WrapIfAdditionalTemplateProps', 'templates.WrapIfAdditionalTemplate'],
  ['GridTemplateProps', 'templates.GridTemplate'],
]);

export const GROUPS = new Set(['fields', 'templates', 'widgets']);

/** Calls that wrap a component and render it */
export const WRAPPERS = new Set(['memo', 'forwardRef']);

export const groupOf = (role: Role | undefined) => role?.split('.')[0];

/** One component a file registers: its role and the property that registers it */
export interface Registration {
  role: Role;
  property: ASTPath;
}

/**
 * Reads what the components of a file are to RJSF: from their registration in the file under `fields`, `widgets` or
 * `templates` (on a `Form`, in a theme object, in a variable of that name, or as an object method), and from their
 * props type
 */
export function componentRoles(j: JSCodeshift, root: Collection) {
  /** What a registered value renders: itself, what a name holds, or the component `memo(F)` or `forwardRef(F)` wraps */
  const componentOf = (at: ASTPath, value: unknown, depth = 0): unknown => {
    if (depth > 3) {
      return value;
    }
    if (j.Identifier.check(value)) {
      const declared = declarationOf(j, at, value.name);
      const declaration: unknown = declared?.node;
      return declared
        ? componentOf(declared, j.VariableDeclarator.check(declaration) ? declaration.init : declaration, depth + 1)
        : undefined;
    }
    const callee: unknown = j.CallExpression.check(value) ? value.callee : undefined;
    return j.CallExpression.check(value) &&
      WRAPPERS.has((j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) ?? '') &&
      j.Identifier.check(value.arguments[0])
      ? componentOf(at, value.arguments[0], depth + 1)
      : value;
  };
  const registrations: Registration[] = [];
  // The roles each component is registered under, in the order the file registers them
  const registered = new Map<unknown, Role[]>();
  /** The name an object literal is held under: its property's key, its variable's name or its JSX attribute's name */
  const labelOf = (path: ASTPath) => {
    const holder: unknown = path.parent?.node;
    const owner: unknown = j.JSXExpressionContainer.check(holder) ? path.parent?.parent?.node : holder;
    let label: unknown;
    if (j.ObjectProperty.check(owner)) {
      label = owner.key;
    } else if (j.VariableDeclarator.check(owner)) {
      label = owner.id;
    } else if (j.JSXAttribute.check(owner)) {
      label = owner.name;
    }
    return keyName(j, label);
  };
  root.find(j.ObjectExpression).forEach((path) => {
    const group = labelOf(path);
    if (group === undefined || !GROUPS.has(group)) {
      return;
    }
    // `presentation={{ widgets: { RadioWidget: { label: 'self' } } }}` declares how a key is drawn, registering nothing
    const outer = j.ObjectProperty.check(path.parent?.node) ? (path.parent?.parent as ASTPath | null) : null;
    if (outer && j.ObjectExpression.check(outer.node) && labelOf(outer) === 'presentation') {
      return;
    }
    for (const [index, node] of path.node.properties.entries()) {
      const property = path.get('properties', index) as ASTPath;
      const isEntry = j.ObjectProperty.check(node) || j.ObjectMethod.check(node);
      const name = isEntry ? keyName(j, node.key) : undefined;
      const component =
        isEntry && name !== undefined ? componentOf(path, j.ObjectMethod.check(node) ? node : node.value) : undefined;
      if (isEntry && name !== undefined) {
        registrations.push({ role: `${group}.${name}`, property });
      }
      if (component && name !== undefined) {
        registered.set(component, [...(registered.get(component) ?? []), `${group}.${name}`]);
      }
    }
  });

  /** The roles a function or class is registered under in this file, the last registration last */
  const registeredRoles = (at: ASTPath): Role[] => {
    const { node } = at;
    const wrapper: unknown = at.parent?.node;
    // A component registered wrapped, as in `memo(F)` or `forwardRef(F)`
    const wrapped =
      j.CallExpression.check(wrapper) && wrapper.arguments[0] === node ? (registered.get(wrapper) ?? []) : [];
    return [...wrapped, ...(registered.get(node) ?? [])];
  };
  /**
   * The roles a function's or class's props type gives it: its first parameter's, then its variable's annotation; or a
   * `memo()` or `forwardRef()` call's, from its type arguments, then its variable's annotation
   */
  const typedRoles = (at: ASTPath): Role[] => {
    const { node } = at;
    const declarator: unknown = at.parent?.node;
    // `WidgetProps`, `U.WidgetProps` or `WidgetProps` from a deep path, imported from `@rjsf/utils` where `at` is
    const rolesOf = (type: unknown) =>
      typeReferences(j, type)
        .map(({ typeName }) => {
          const from = typeImportOf(j, at, typeName);
          return from && isPackage(from.source, '@rjsf/utils') ? ROLE_TYPES.get(from.imported) : undefined;
        })
        .filter((role) => role !== undefined);
    if (j.ClassDeclaration.check(node) || j.ClassExpression.check(node)) {
      return rolesOf(node.superTypeParameters);
    }
    // `forwardRef<HTMLInputElement, WidgetProps>(…)`, or `const W: Widget = memo(…)`
    if (j.CallExpression.check(node)) {
      const { callee } = node;
      return WRAPPERS.has((j.Identifier.check(callee) ? callee.name : propertyOf(j, callee)) ?? '')
        ? [
            ...rolesOf((node as { typeParameters?: unknown }).typeParameters),
            ...(j.VariableDeclarator.check(declarator) ? rolesOf(declarator.id) : []),
          ]
        : [];
    }
    if (!isFunction(j, node)) {
      return [];
    }
    // Only the first parameter is a component's props
    return [...rolesOf(node.params[0]), ...(j.VariableDeclarator.check(declarator) ? rolesOf(declarator.id) : [])];
  };
  /** What a function or class is to RJSF, by its registration, or else its props type */
  const roleOf = (at: ASTPath): Role | undefined => registeredRoles(at).at(-1) ?? typedRoles(at)[0];
  return { registrations, registeredRoles, typedRoles, roleOf };
}

/** The references to a declared name in the scope that declares it */
function referencesOf(j: JSCodeshift, binding: ASTPath): ASTPath[] {
  const { name } = binding.node as { name: string };
  const scope = (binding.scope as { path?: ASTPath } | null)?.path;
  return scope
    ? j(scope)
        .find(j.Identifier, { name })
        .filter((path) => path.node !== binding.node && bindingOf(j, path, name)?.node === binding.node)
        .filter(
          (path) =>
            !(isMember(j, path.parent?.node) && path.parent.node.property === path.node && !path.parent.node.computed),
        )
        .filter(
          (path) =>
            !(j.ObjectProperty.check(path.parent?.node) && path.parent.node.key === path.node && path.name === 'key'),
        )
        // `x={x}`: ast-types matches the attribute's name as an `Identifier` too
        .filter((path) => !(j.JSXAttribute.check(path.parent?.node) && path.parent.node.name === path.node))
        .paths()
    : [];
}

/**
 * The reads of a component's own prop: `props.x` and `this.props.x`, and the references of an `x` destructured from
 * its first parameter, from `props` or from `this.props`
 */
export function propReads(j: JSCodeshift, component: ASTPath, prop: string): ASTPath[] {
  const { node } = component;
  const isClass = j.ClassDeclaration.check(node) || j.ClassExpression.check(node);
  const param: unknown = isFunction(j, node) ? node.params[0] : undefined;
  const propsName = j.Identifier.check(param) ? param.name : undefined;
  /** Whether an expression is the component's props */
  const isProps = (at: ASTPath) => {
    const value: unknown = at.node;
    if (isClass) {
      return isMember(j, value) && j.ThisExpression.check(value.object) && propertyOf(j, value) === 'props';
    }
    return (
      j.Identifier.check(value) && value.name === propsName && (bindingOf(j, at, value.name)?.node as unknown) === param
    );
  };
  const reads: ASTPath[] = [];
  const fromPattern = (pattern: ASTPath) => {
    for (const [index, property] of (pattern.node as { properties: unknown[] }).properties.entries()) {
      if (keyOf(j, property) === prop && j.ObjectProperty.check(property)) {
        const value = pattern.get('properties', index, 'value') as ASTPath;
        const named = j.AssignmentPattern.check(value.node) ? (value.get('left') as ASTPath) : value;
        if (j.Identifier.check(named.node)) {
          reads.push(...referencesOf(j, named));
        } else if (j.ObjectPattern.check(named.node)) {
          // `{ options: { definitions } }` reads the prop where it is destructured
          reads.push(named);
        }
      }
    }
  };
  if (j.ObjectPattern.check(param)) {
    fromPattern(component.get('params', 0) as ASTPath);
  }
  j(component)
    .find(j.MemberExpression)
    .forEach((path) => {
      const { property, computed } = path.node;
      const key = computed && j.StringLiteral.check(property) ? property.value : propertyOf(j, path.node);
      if (key === prop && isProps(path.get('object') as ASTPath)) {
        reads.push(path);
      }
    });
  j(component)
    .find(j.VariableDeclarator)
    .forEach((path) => {
      if (j.ObjectPattern.check(path.node.id) && path.node.init && isProps(path.get('init') as ASTPath)) {
        fromPattern(path.get('id') as ASTPath);
      }
    });
  return reads;
}
