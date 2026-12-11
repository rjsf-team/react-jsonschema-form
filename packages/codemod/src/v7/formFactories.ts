import type { ASTNode, ASTPath, CallExpression, ObjectExpression, ObjectProperty } from 'jscodeshift';

import { isCallOf, keyOf, nameOf } from './ast.ts';
import { formFactoryNames } from './forms.ts';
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
export function themedFormState({ j, root, edits, forms, report }: TransformContext) {
  const factories = formFactoryNames(j, root);
  // A Form held in a variable, such as `const ThemedForm = withTheme(theme)`, is a function component under v7 too
  const isFactoryCall = (node: unknown) =>
    isCallOf(j, node, factories) ||
    ((j.Identifier.check(node) || j.MemberExpression.check(node)) && forms.has(edits.text(node)));
  /** Whether a node may evaluate to a themed form, through a branch of `?:` or a side of `&&`, `||` or `??` */
  const mayBeForm = (node: unknown): boolean => {
    if (j.ConditionalExpression.check(node)) {
      return mayBeForm(node.consequent) || mayBeForm(node.alternate);
    }
    if (j.LogicalExpression.check(node)) {
      return mayBeForm(node.left) || mayBeForm(node.right);
    }
    if (
      j.TSAsExpression.check(node) ||
      j.TSSatisfiesExpression.check(node) ||
      j.TSTypeAssertion.check(node) ||
      j.TSNonNullExpression.check(node)
    ) {
      return mayBeForm(node.expression);
    }
    return isFactoryCall(node);
  };
  // A Form name counts only where it may be the value, but a factory call anywhere inside, since its result may be
  const holdsFactoryCall = (node: Parameters<typeof j>[0]) =>
    mayBeForm(node) ||
    j(node)
      .find(j.CallExpression)
      .some(({ node: call }) => isCallOf(j, call, factories));
  // React's own: through the file's imports of react, or a `React` the module binds or leaves global, not another library's
  const react = new Set<string>();
  const useStates = new Set(['useState']);
  root.find(j.ImportDeclaration).forEach(({ node }) => {
    for (const specifier of node.specifiers ?? []) {
      const local = nameOf(specifier.local);
      if (node.source.value !== 'react') {
        if (local === 'useState') {
          useStates.delete(local);
        }
      } else if (local && specifier.type !== 'ImportSpecifier') {
        react.add(local);
      } else if (local && specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === 'useState') {
        useStates.add(local);
      }
    }
  });
  // A name bound inside a function is some other value; a `React` bound at the top, as by `require('react')`, is React
  const atTop = (name: string, scope: unknown) =>
    (scope as { lookup: (name: string) => { isGlobal: boolean } | null } | null)?.lookup(name)?.isGlobal !== false;
  const isUseState = ({ node: { callee }, scope }: ASTPath<CallExpression>) =>
    (j.Identifier.check(callee) && useStates.has(callee.name) && atTop(callee.name, scope)) ||
    (j.MemberExpression.check(callee) &&
      !callee.computed &&
      j.Identifier.check(callee.object) &&
      (react.has(callee.object.name) || callee.object.name === 'React') &&
      atTop(callee.object.name, scope) &&
      j.Identifier.check(callee.property) &&
      callee.property.name === 'useState');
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
      const note = 'a themed form inside this state needs `() =>` before it, or React calls it in place of storing it';
      report({ slug: STATE, status: 'flagged', line, note });
    }
  };
  root.find(j.CallExpression).forEach((path) => {
    const { node, parent } = path;
    if (!isUseState(path)) {
      return;
    }
    const [initial] = node.arguments;
    if (initial !== undefined && holdsFactoryCall(initial)) {
      lazify(initial, node.loc?.start.line);
    }
    // Any state's setter, since one set up empty, as in `useState(null)`, may be given a themed form later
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
 * `classMap: generateClassMap()`, without which the form renders unstyled. One that builds either from a generator
 * some other way, as `templates: { ...generateTemplates(), Foo }` does, and a theme put together any other way are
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
  // A namespace import's exports are written `Daisy.generateTemplates`, which is how they are matched and written here
  const namespace = nameOf(imports.find(j.ImportNamespaceSpecifier).nodes()[0]?.local);
  const exported = (name: string) =>
    importedAs(j, root, source, name) ?? (namespace ? `${namespace}.${name}` : undefined);
  // An unaliased import specifier holds two identifiers of the name, so the import itself isn't counted
  const isUsed = (local: string | undefined) => {
    const [object, property] = local?.split('.') ?? [];
    if (property) {
      return root.find(j.MemberExpression, { object: { name: object }, property: { name: property } }).length > 0;
    }
    return (
      local !== undefined &&
      root.find(j.Identifier, { name: local }).filter(({ parent }) => !j.ImportSpecifier.check(parent.node)).length > 0
    );
  };
  const templates = exported('generateTemplates');
  const widgets = exported('generateWidgets');
  // A namespace offers every export whether or not the file uses it, so through one only a use counts
  if (namespace ? !isUsed(templates) && !isUsed(widgets) : !templates && !widgets) {
    return false;
  }
  let added = false;
  let generator = exported('generateClassMap');
  const declaration = imports.nodes().find((node) => node.importKind !== 'type');
  const isCall = (node: unknown, local: string | undefined) =>
    local !== undefined && j.CallExpression.check(node) && edits.text(node.callee) === local;
  const valueOf = (object: ObjectExpression, key: string) =>
    object.properties.find(
      (property): property is ObjectProperty => property.type === 'ObjectProperty' && keyOf(j, property) === key,
    )?.value;
  const flag = (line: number | undefined, note: string) => report({ slug: CLASS_MAP, status: 'flagged', line, note });
  const fromGenerator = (node: unknown, local: string | undefined) =>
    isCall(node, local) ||
    (j.ObjectExpression.check(node) &&
      node.properties.some((property) => j.SpreadElement.check(property) && isCall(property.argument, local)));
  // A theme built on the package's own `generateTheme()` or `Theme` already has the class map
  const baseTheme = exported('generateTheme');
  const isOwnBase = (node: unknown) => isCall(node, baseTheme) || edits.text(node) === exported('Theme');
  const isBase = (node: unknown): boolean =>
    isOwnBase(node) ||
    (j.Identifier.check(node) &&
      root
        .find(j.VariableDeclarator, { id: { name: node.name } })
        .nodes()
        .some(({ init }) => init != null && isOwnBase(init)));
  let found = false;
  root.find(j.ObjectExpression).forEach(({ node: object }) => {
    const [ownTemplates, ownWidgets] = [valueOf(object, 'templates'), valueOf(object, 'widgets')];
    const complete = isCall(ownTemplates, templates) && isCall(ownWidgets, widgets);
    const spread = object.properties.some((property) => property.type === 'SpreadElement');
    const onBase = object.properties.some((property) => j.SpreadElement.check(property) && isBase(property.argument));
    // One built partly from a generator is a theme too; either kind spreading a base theme has its class map
    const partial = fromGenerator(ownTemplates, templates) || fromGenerator(ownWidgets, widgets);
    if (onBase || (!complete && !partial)) {
      return;
    }
    found = true;
    const line = object.loc?.start.line;
    // A method or getter counts too, and a second `classMap` would override it
    if (object.properties.some((property) => keyOf(j, property) === 'classMap')) {
      return;
    }
    if (!complete) {
      flag(
        line,
        `add \`classMap: generateClassMap()\` from ${source}${spread ? ' unless a spread already carries one' : ''}`,
      );
      return;
    }
    if (spread) {
      flag(line, `add \`classMap: generateClassMap()\` from ${source} unless the spread already carries one`);
      return;
    }
    // A key computed from a name may be `classMap` too
    if (
      object.properties.some(
        (property) => 'computed' in property && property.computed && keyOf(j, property) === undefined,
      )
    ) {
      flag(line, `add \`classMap: generateClassMap()\` from ${source} unless the computed key is already \`classMap\``);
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
  const usesGenerator = isUsed(generator);
  // The package's own `Form` is built on its `generateTheme()`, so it has the class map whatever it is passed; beside
  // core's `withTheme` or `Form`, however imported, the generated templates and widgets may go to a form that has none
  const takesCore = root
    .find(j.ImportDeclaration, { source: { value: '@rjsf/core' } })
    .nodes()
    .some(
      (node) =>
        node.importKind !== 'type' &&
        (node.specifiers ?? []).some(
          (specifier) =>
            specifier.type !== 'ImportSpecifier' || ['withTheme', 'default'].includes(nameOf(specifier.imported) ?? ''),
        ),
    );
  // What the file exports from a generator may go to another file's `withTheme`, which the own `Form` doesn't cover;
  // a call inside a function or class body isn't exported, as in `memo(() => <Form widgets={generateWidgets()} />)`,
  // and a name is followed to what it holds, as in `export const theme = { templates, widgets }`
  const outsideBodies = (path: ASTPath) =>
    j(path).closest(j.Function).length === 0 && j(path).closest(j.ClassBody).length === 0;
  const reaches = (value: unknown, hit: (node: unknown) => boolean, seen = new Set<unknown>()): boolean => {
    if (value === null || value === undefined || seen.has(value)) {
      return false;
    }
    seen.add(value);
    if (hit(value)) {
      return true;
    }
    if (j.Identifier.check(value)) {
      return initOf(value).some((init) => reaches(init, hit, seen));
    }
    if (j.Function.check(value)) {
      return false;
    }
    const inside = j(value as ASTNode);
    return (
      inside
        .find(j.Node)
        .filter((path) => outsideBodies(path as ASTPath))
        .some(({ node }) => hit(node)) ||
      inside
        .find(j.Identifier)
        .filter(outsideBodies)
        // A key or a member's name, as in `{ widgets: 1 }` or `x.widgets`, isn't a variable of that name
        .filter(({ node, parent }) => {
          const on: unknown = parent?.node;
          const named =
            (j.ObjectProperty.check(on) && on.key === node) || (j.MemberExpression.check(on) && on.property === node);
          return !named || Boolean((on as { computed?: boolean }).computed);
        })
        .some(({ node }) => initOf(node).some((init) => reaches(init, hit, seen)))
    );
  };
  const formFactory = exported('generateForm');
  const generates = (value: unknown) =>
    reaches(value, (node) => isCall(node, templates) || isCall(node, widgets)) &&
    !reaches(value, (node) => isOwnBase(node) || isCall(node, formFactory));
  const initOf = (name: unknown) =>
    root
      .find(j.VariableDeclarator, { id: { name: nameOf(name as { name?: unknown }) } })
      .filter(
        (path) =>
          j.Program.check(path.parent?.parent?.node) || j.ExportNamedDeclaration.check(path.parent?.parent?.node),
      )
      .nodes()
      .map((node) => node.init);
  const exportsGenerated = [
    ...root.find(j.ExportNamedDeclaration).nodes(),
    ...root.find(j.ExportDefaultDeclaration).nodes(),
  ].some((node) => {
    const given = node.declaration;
    if (j.VariableDeclaration.check(given)) {
      return given.declarations.some(
        (declarator) => j.VariableDeclarator.check(declarator) && generates(declarator.init),
      );
    }
    if (given) {
      return generates(given);
    }
    return (
      j.ExportNamedDeclaration.check(node) &&
      !node.source &&
      (node.specifiers ?? []).some((specifier) => j.ExportSpecifier.check(specifier) && generates(specifier.local))
    );
  });
  const ownForm =
    !takesCore &&
    (imports.find(j.ImportDefaultSpecifier).length > 0 ||
      importedAs(j, root, source, 'Form') !== undefined ||
      (namespace !== undefined &&
        root.find(j.JSXMemberExpression, { object: { name: namespace }, property: { name: 'Form' } }).length > 0));
  const usesBase =
    !exportsGenerated && (ownForm || ['generateTheme', 'Theme', 'generateForm'].some((name) => isUsed(exported(name))));
  // A theme put together some other way than an object literal, such as across several statements
  if (!found && !usesGenerator && !usesBase) {
    const note = `pass \`classMap: generateClassMap()\` from ${source} with the generated templates and widgets`;
    flag(declaration?.loc?.start.line, note);
  }
  return added;
}
