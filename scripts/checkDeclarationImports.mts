// Fails when a package's built declarations import a module the package doesn't depend on, which resolves to `any` for
// a user whose package manager doesn't hoist it, such as pnpm with `hoist: false` or Yarn PnP
import { existsSync, globSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';

interface Manifest {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const root = new URL('../', import.meta.url).pathname;
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"'.][^"']*)["']/g;
const withoutComments = (source: string) => source.replaceAll(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
const packageOf = (specifier: string) =>
  specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');

const undeclared = globSync('packages/*/package.json', { cwd: root }).flatMap((path) => {
  const directory = path.replace('/package.json', '');
  if (!existsSync(`${root}${directory}/lib`)) {
    return [];
  }
  const manifest: Manifest = JSON.parse(readFileSync(root + path, 'utf8'));
  const declared = { ...manifest.dependencies, ...manifest.peerDependencies };
  const isDeclared = (name: string) =>
    name in declared || `@types/${name.replace(/^@(.+)\//, '$1__')}` in declared || builtinModules.includes(name);
  return globSync(`${directory}/lib/**/*.d.ts`, { cwd: root }).flatMap((file) => {
    const imported = [...withoutComments(readFileSync(root + file, 'utf8')).matchAll(IMPORT)].map(([, name]) =>
      packageOf(name),
    );
    return [...new Set(imported)].filter((name) => !isDeclared(name)).map((name) => `${file}: ${name}`);
  });
});

if (undeclared.length > 0) {
  console.error(`These declarations import modules their package does not depend on:\n${undeclared.join('\n')}`);
  process.exit(1);
}
