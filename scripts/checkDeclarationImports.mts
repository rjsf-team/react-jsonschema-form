// Fails when a package's built declarations import a module the package doesn't depend on, which resolves to `any` for
// a user whose package manager doesn't hoist it, such as pnpm with `hoist: false` or Yarn PnP
import { existsSync, globSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Manifest {
  private?: boolean;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const root = fileURLToPath(new URL('../', import.meta.url));
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"'.][^"']*)["']/g;
// Matches strings too, and keeps them, so a `/*` in one, as in `"image/*"`, starts no comment
const STRING_OR_COMMENT = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\/\*[\s\S]*?\*\/|\/\/.*/g;
const withoutComments = (source: string) => source.replaceAll(STRING_OR_COMMENT, (_, string?: string) => string ?? '');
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
  const isDeclared = (name: string) =>
    name in declared || `@types/${name.replace(/^@(.+)\//, '$1__')}` in declared || builtinModules.includes(name);
  return globSync(join(directory, 'lib/**/*.d.ts'), { cwd: root }).flatMap((file) => {
    const imported = [...withoutComments(readFileSync(join(root, file), 'utf8')).matchAll(IMPORT)].map(([, name]) =>
      packageOf(name),
    );
    return [...new Set(imported)].filter((name) => !isDeclared(name)).map((name) => `${file}: ${name}`);
  });
});

if (undeclared.length > 0) {
  console.error(`These declarations import modules their package does not depend on:\n${undeclared.join('\n')}`);
  process.exit(1);
}
