import type { ObjectExpression, ObjectProperty } from 'jscodeshift';

import { calleeName, formFactoryNames, isCallOf } from './forms.ts';
import { addNamedImport, importedAs } from './importEdits.ts';
import type { TransformContext } from './types.ts';

const STATE = 'with-theme-returns-a-function-component';
const CLASS_MAP = 'themes-from-generators-need-generate-class-map';

/** The themes whose generated templates and widgets render unstyled without a `classMap` */
const CLASS_MAP_THEMES = ['@rjsf/daisyui', '@rjsf/shadcn'];

/**
 * `useState(withTheme(theme))` and its setter: v7's `withTheme()` returns a function component, which `useState` would
 * call as an initialiser or an updater, so it is wrapped in an arrow. A theme's `generateForm()` returns one too.
 */
export function themedFormState({ j, root, edits, report }: TransformContext) {
  const factories = formFactoryNames(j, root);
  if (factories.size === 0) {
    return;
  }
  const isFactoryCall = (node: unknown) => isCallOf(j, node, factories);
  const holdsFactoryCall = (node: Parameters<typeof j>[0]) =>
    isFactoryCall(node) ||
    j(node)
      .find(j.CallExpression)
      .some(({ node: call }) => isFactoryCall(call));
  const setters = new Set<string>();
  /**
   * Wraps a factory call passed as the state. One inside a function is already lazy, and one held in an object or array
   * is never called, so both are left; one inside anything else, such as a conditional, is flagged.
   */
  const lazify = (argument: Parameters<typeof j>[0], line: number | undefined) => {
    if (isFactoryCall(argument)) {
      edits.insertBefore(argument, '() => ');
      report({ slug: STATE, status: 'fixed', line });
    } else if (
      !j.Function.check(argument) &&
      !j.ObjectExpression.check(argument) &&
      !j.ArrayExpression.check(argument)
    ) {
      const note = 'a themed form inside this state needs `() =>` before it, or `useState` calls it as an initialiser';
      report({ slug: STATE, status: 'flagged', line, note });
    }
  };
  root.find(j.CallExpression).forEach(({ node, parent }) => {
    const [initial] = node.arguments;
    if (calleeName(j, node.callee) !== 'useState' || initial === undefined || !holdsFactoryCall(initial)) {
      return;
    }
    lazify(initial, node.loc?.start.line);
    const declarator: unknown = parent.node;
    if (j.VariableDeclarator.check(declarator) && j.ArrayPattern.check(declarator.id)) {
      const setter = declarator.id.elements[1];
      if (j.Identifier.check(setter)) {
        setters.add(setter.name);
      }
    }
  });
  root.find(j.CallExpression).forEach(({ node }) => {
    const [next] = node.arguments;
    if (
      j.Identifier.check(node.callee) &&
      setters.has(node.callee.name) &&
      next !== undefined &&
      holdsFactoryCall(next)
    ) {
      lazify(next, node.loc?.start.line);
    }
  });
}

/**
 * A theme object for daisyUI or shadcn that sets `templates: generateTemplates()` and `widgets: generateWidgets()` gets
 * `classMap: generateClassMap()`, without which the form renders unstyled. A theme put together any other way is
 * flagged.
 */
export function classMap(context: TransformContext) {
  let added = false;
  for (const source of CLASS_MAP_THEMES) {
    added = themeClassMap(context, source, added) || added;
  }
}

/** Returns whether it imported `generateClassMap`, which the other theme then can't import under that name */
function themeClassMap({ j, root, edits, report }: TransformContext, source: string, taken: boolean): boolean {
  const imports = root.find(j.ImportDeclaration, { source: { value: source } });
  if (imports.length === 0) {
    return false;
  }
  const templates = importedAs(j, root, source, 'generateTemplates');
  const widgets = importedAs(j, root, source, 'generateWidgets');
  if (!templates && !widgets) {
    return false;
  }
  let added = false;
  let generator = importedAs(j, root, source, 'generateClassMap');
  const declaration = imports.nodes().find((node) => node.importKind !== 'type');
  const isCall = (node: unknown, local: string | undefined) =>
    local !== undefined && isCallOf(j, node, new Set([local]));
  const keyOf = (property: ObjectExpression['properties'][number]) => {
    const key: unknown = 'key' in property ? property.key : undefined;
    if (j.StringLiteral.check(key)) {
      return key.value;
    }
    return j.Identifier.check(key) ? key.name : undefined;
  };
  const valueOf = (object: ObjectExpression, key: string) =>
    object.properties.find(
      (property): property is ObjectProperty => property.type === 'ObjectProperty' && keyOf(property) === key,
    )?.value;
  const flag = (line: number | undefined, note: string) => report({ slug: CLASS_MAP, status: 'flagged', line, note });
  let found = false;
  root.find(j.ObjectExpression).forEach(({ node: object }) => {
    if (!isCall(valueOf(object, 'templates'), templates) || !isCall(valueOf(object, 'widgets'), widgets)) {
      return;
    }
    found = true;
    const line = object.loc?.start.line;
    // A method or getter counts too, and a second `classMap` would override it
    if (object.properties.some((property) => keyOf(property) === 'classMap')) {
      return;
    }
    if (object.properties.some((property) => property.type === 'SpreadElement')) {
      flag(line, `add \`classMap: generateClassMap()\` from ${source} unless the spread already carries one`);
      return;
    }
    if (!generator) {
      const bound = taken || root.find(j.Identifier, { name: 'generateClassMap' }).length > 0;
      if (bound || !declaration || !addNamedImport(edits, declaration, 'generateClassMap')) {
        flag(line, `add \`classMap: generateClassMap()\` from ${source}`);
        return;
      }
      generator = 'generateClassMap';
      added = true;
    }
    edits.insertSiblingAfter(object.properties.at(-1), `classMap: ${generator}()`, ',');
    report({ slug: CLASS_MAP, status: 'fixed', line });
  });
  // An unaliased import specifier holds two identifiers of the name, so the import itself isn't counted
  const usesGenerator =
    generator !== undefined &&
    root.find(j.Identifier, { name: generator }).filter(({ parent }) => !j.ImportSpecifier.check(parent.node)).length >
      0;
  // A theme put together some other way than an object literal, such as across several statements
  if (!found && !usesGenerator) {
    const note = `pass \`classMap: generateClassMap()\` from ${source} with the generated templates and widgets`;
    flag(declaration?.loc?.start.line, note);
  }
  return added;
}
