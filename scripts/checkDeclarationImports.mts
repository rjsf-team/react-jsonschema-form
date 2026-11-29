// Fails when a package's built declarations import a module the package doesn't depend on, which resolves to `any` for
// a user whose package manager doesn't hoist it, such as pnpm with `hoist: false` or Yarn PnP
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Manifest {
  private?: boolean;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const root = fileURLToPath(new URL('../', import.meta.url));
// A string or comment that isn't a module specifier is a match of its own, so its text is never read as an import
const IMPORT_STRING_OR_COMMENT =
  /\b(?:from|import)\s*\(?\s*["'](?<specifier>[^"'.][^"']*)["']|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?<template>(?:[^`\\]|\\.)*)`|\/\*[\s\S]*?\*\/|\/\/.*/g;
const importsIn = (source: string): string[] =>
  [...source.matchAll(IMPORT_STRING_OR_COMMENT)].flatMap(({ groups: { specifier, template = '' } = {} }) =>
    specifier
      ? [specifier]
      : [...template.matchAll(/\$\{([^}]*)\}/g)].flatMap(([, interpolation]) => importsIn(interpolation)),
  );
const packageOf = (specifier: string) =>
  specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');

const published = globSync('packages/*/package.json', { cwd: root }).flatMap((path) => {
  const manifest: Manifest = JSON.parse(readFileSync(join(root, path), 'utf8'));
  return manifest.private ? [] : [{ directory: dirname(path), manifest }];
});

// Without its declarations a package would pass unchecked
const unbuilt = published.filter(({ directory }) => !existsSync(join(root, directory, 'lib/index.d.ts')));
if (unbuilt.length > 0) {
  console.error(`Build the packages first:\n${unbuilt.map(({ directory }) => directory).join('\n')}`);
  process.exit(1);
}

const undeclared = published.flatMap(({ directory, manifest }) => {
  const declared = { ...manifest.dependencies, ...manifest.peerDependencies };
  const isDeclared = (name: string) => name in declared || `@types/${name.replace(/^@(.+)\//, '$1__')}` in declared;
  return globSync(join(directory, 'lib/**/*.d.ts'), { cwd: root }).flatMap((file) => {
    const imported = importsIn(readFileSync(join(root, file), 'utf8')).map(packageOf);
    return [...new Set(imported)].filter((name) => !isDeclared(name)).map((name) => `${file}: ${name}`);
  });
});

if (undeclared.length > 0) {
  console.error(`These declarations import modules their package does not depend on:\n${undeclared.join('\n')}`);
  process.exit(1);
}
