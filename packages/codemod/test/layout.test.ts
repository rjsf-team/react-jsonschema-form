import { V6_LAYOUT } from '../src/v7/v6Layout.ts';
import { readV7Exports } from './buildLayout.mts';

const GROUPS = ['Widgets', 'Templates', 'ButtonTemplates'] as const;

describe('the v6 layout table', () => {
  // A v7 export added since the table was written is only missed, so `imports` flags it; one removed would be written
  it('names only what v7 still exports, so `pnpm run build-layout` is due when this fails', { timeout: 60_000 }, () => {
    const current = readV7Exports();
    const gone = Object.entries(V6_LAYOUT).flatMap(([pkg, layout]) => [
      ...Object.entries(layout.modules).flatMap(([module, names]) =>
        names.filter((name) => !current[pkg]?.modules[module]?.includes(name)).map((name) => `${module} ${name}`),
      ),
      ...Object.entries(layout.renamed ?? {}).flatMap(([module, names]) =>
        Object.entries(names)
          .filter(([exported, component]) => current[pkg]?.renamed?.[module]?.[exported] !== component)
          .map(([exported]) => `${module} ${exported}`),
      ),
      ...GROUPS.flatMap((group) =>
        Object.entries(layout[group] ?? {})
          .filter(([key, component]) => current[pkg]?.[group]?.[key] !== component)
          .map(([key]) => `${pkg} ${group}.${key}`),
      ),
    ]);
    expect(gone).toEqual([]);
  });
});
