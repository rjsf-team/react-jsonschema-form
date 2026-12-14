import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import type { Report, ReportEntry } from '../src/report.ts';
import { TRANSFORM_NAMES } from '../src/v7/index.ts';
import { WARNINGS } from '../src/v7/warnings.ts';

const SKILL = join(import.meta.dirname, '../skills/rjsf-v7-upgrade');
const read = (path: string) => readFileSync(path, 'utf8');

const router = read(join(SKILL, 'SKILL.md'));
const skillText = [
  router,
  ...readdirSync(join(SKILL, 'references')).map((file) => read(join(SKILL, 'references', file))),
];
// guide.test.ts checks this list is the guide's entries
const ENTRIES = JSON.parse(read(join(import.meta.dirname, 'triagedEntries.json'))) as string[];
const { AFFECTS, HEADINGS, USES } = createRequire(import.meta.url)(
  '../../docs/plugins/upgrade-guide/vocabulary.js',
) as {
  AFFECTS: { id: string }[];
  HEADINGS: { heading: string }[];
  USES: { id: string }[];
};

/** Every field of the report, which the compiler keeps complete */
const REPORT_FIELDS = Object.keys({
  version: true,
  cwd: true,
  dry: true,
  transforms: true,
  forms: true,
  themes: true,
  entries: true,
  runtimeCheck: true,
  formHints: true,
  errors: true,
  slug: true,
  transform: true,
  status: true,
  file: true,
  line: true,
  note: true,
  warning: true,
  once: true,
} satisfies Record<keyof Report | keyof ReportEntry, true>);
const RUNTIME_CHECK_FIELDS = Object.keys({ ids: true, snippet: true } satisfies Record<
  keyof NonNullable<Report['runtimeCheck']>,
  true
>);
/** The options the skill has no use for: `strict` only sets the exit code, and the skill reads the report's `errors` */
const UNUSED_OPTIONS = ['help', 'strict'];

describe('the rjsf-v7-upgrade skill', () => {
  it('explains every field of the report, and no other', () => {
    const explained = [...router.matchAll(/^\| `(\w+)` +\|/gm)].map(([, field]) => field);
    expect(explained.toSorted()).toEqual(REPORT_FIELDS.toSorted());
  });

  it('names only fields `runtimeCheck` has', () => {
    const named = skillText.flatMap((text) => [...text.matchAll(/`runtimeCheck\.(\w+)`/g)].map(([, field]) => field));
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((field) => !RUNTIME_CHECK_FIELDS.includes(field))).toEqual([]);
  });

  it('names every option the CLI takes that it has a use for, and no other', () => {
    const options = [...read(join(import.meta.dirname, '../src/cli.ts')).matchAll(/^ {6}(\w+): \{ type:/gm)].map(
      ([, option]) => option,
    );
    const passed = skillText.flatMap((text) =>
      [...text.matchAll(/--([a-z][a-z-]*)(?![\w-])/g)].map(([, flag]) => flag),
    );
    expect([...new Set(passed)].toSorted()).toEqual(
      options.filter((option) => !UNUSED_OPTIONS.includes(option)).toSorted(),
    );
  });

  it('names only entries, warning IDs, transforms and `uses` values that exist', () => {
    const known = new Set([
      ...ENTRIES,
      ...Object.values(WARNINGS).flat(),
      ...TRANSFORM_NAMES,
      ...USES.map(({ id }) => id),
    ]);
    const named = skillText.flatMap((text) =>
      [...text.matchAll(/`([a-z][a-z0-9]*(?:-[a-z0-9]+)+)`/g)].map(([, name]) => name),
    );
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((name) => !known.has(name))).toEqual([]);
  });

  it('routes by a guide section and `uses` and `affects` values the guide has', () => {
    const section = /under `## ([^`]+)` in `llms\.txt`/.exec(router)?.[1];
    expect(HEADINGS.map(({ heading }) => heading)).toContain(section);
    const tags = skillText.flatMap((text) =>
      [...text.matchAll(/`(uses|affects)`\s+(?:lists|doesn't\s+list)\s+`([\w-]+)`/g)].map(
        ([, key, value]) => `${key}: ${value}`,
      ),
    );
    const known = [...USES.map(({ id }) => `uses: ${id}`), ...AFFECTS.map(({ id }) => `affects: ${id}`)];
    expect(tags.filter((tag) => !known.includes(tag))).toEqual([]);
    expect(new Set(tags.map((tag) => tag.split(':')[0]))).toEqual(new Set(['uses', 'affects']));
  });

  it('is in the plugin the marketplace file installs, from the npm tag its own commands use', () => {
    const readJson = (path: string) =>
      JSON.parse(read(join(import.meta.dirname, path))) as { name: string; files?: string[]; plugins?: unknown[] };
    const { name, files } = readJson('../package.json');
    expect(files).toEqual(expect.arrayContaining(['.claude-plugin', 'skills']));
    expect(readJson('../../../.claude-plugin/marketplace.json').plugins).toEqual([
      expect.objectContaining({
        name: readJson('../.claude-plugin/plugin.json').name,
        source: { source: 'npm', package: name, ...(router.includes(`${name}@next`) && { version: 'next' }) },
      }),
    ]);
  });
});
