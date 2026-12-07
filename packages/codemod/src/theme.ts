import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import type { ThemeChoice } from './report.ts';
import { FORM_PACKAGE } from './v7/forms.ts';

/** Reads the theme from the `@rjsf` packages a `package.json` depends on, or nothing where it names neither core nor a theme */
function themeOf(packageJson: string, cwd: string): ThemeChoice | undefined {
  let names: string[];
  try {
    const { dependencies, devDependencies, peerDependencies } = JSON.parse(readFileSync(packageJson, 'utf8'));
    names = Object.keys({ ...dependencies, ...devDependencies, ...peerDependencies });
  } catch {
    // One that can't be read names no theme, and the files under it are still transformed
    return undefined;
  }
  // One naming only utils or a validator, such as a shared workspace, says nothing about what renders its files
  const rjsf = names.filter((name) => FORM_PACKAGE.test(name));
  const themes = rjsf.filter((name) => name !== '@rjsf/core');
  const from = relative(cwd, packageJson);
  if (rjsf.length === 0) {
    return undefined;
  }
  if (themes.length > 1) {
    return { theme: null, from };
  }
  return { theme: themes[0]?.slice('@rjsf/'.length) ?? 'core', from };
}

/**
 * Finds the theme for each file from the nearest `package.json` that depends on core or a theme, which in a monorepo
 * is the workspace's own
 */
export function createThemeFinder(cwd: string, option?: string) {
  if (option) {
    const choice: ThemeChoice = { theme: option.replace(/^@rjsf\//, ''), from: 'option' };
    return { themeFor: () => choice, choices: () => [choice] };
  }
  const byDirectory = new Map<string, ThemeChoice>();
  const find = (directory: string): ThemeChoice => {
    let choice = byDirectory.get(directory);
    if (!choice) {
      const packageJson = join(directory, 'package.json');
      const parent = dirname(directory);
      choice =
        (existsSync(packageJson) ? themeOf(packageJson, cwd) : undefined) ??
        (parent === directory ? { theme: null, from: 'none' } : find(parent));
      byDirectory.set(directory, choice);
    }
    return choice;
  };
  return {
    /** The theme for a file, given its absolute path */
    themeFor: (file: string): ThemeChoice => find(dirname(file)),
    /** Every distinct choice made so far */
    choices: (): ThemeChoice[] => [...new Set(byDirectory.values())],
  };
}
