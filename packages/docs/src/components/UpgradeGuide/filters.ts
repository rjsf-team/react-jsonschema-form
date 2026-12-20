// The upgrade guide's page logic that needs neither React nor the browser, so `node --test` runs it as it is.

import { FRONT_MATTER, andList, codeList, codes } from '../../../plugins/upgrade-guide/markdown.js';
import { BASELINE_RULE, CODEMOD_RULE } from '../../../plugins/upgrade-guide/vocabulary.js';

// The shape of the `v<N>.json` plugins/upgrade-guide/index.js writes.
export interface Package {
  id: string;
  short: string;
  group: 'always' | 'theme' | 'validator' | 'other';
  removed: boolean;
}

export interface Choice {
  id: string;
  label: string;
  detect: string;
  /** Set on a customization use: its chip's label in the filter bar. */
  chip?: string;
}

export interface Entry {
  id: string;
  title: string;
  description: string;
  packages: string[];
  uses: string[];
  schema: string[];
  affects: string[];
  deprecated: boolean;
  /** The ids of the entries to read with this one. */
  related: string[];
  /** The IDs of the console warnings RJSF logs for this entry's v6 code, which `setWarningOptions()` can make throw. */
  warning: string[];
  /** The codemod transform that rewrites or reports this entry's v6 code. */
  codemod?: string;
  permalink: string;
}

export interface Guide {
  uses: Choice[];
  /** Every user renders a form, so an entry with this use shows whatever the reader deselects; it has no checkbox. */
  everyUserUse: string;
  schema: Choice[];
  packages: Package[];
  entries: Entry[];
  /** An anchor to the ids of the entries it names. */
  anchors: Record<string, string[]>;
  /** An anchor to the site path, with its hash, of the other doc it names. */
  pageAnchors: Record<string, string>;
  llmsTxt: string;
  combined: Record<string, string>;
}

/**
 * The filter bar's state. Every use and schema feature starts selected, meaning the reader's app has it, so the state
 * holds what the reader deselected, and the default state shows every entry.
 */
export interface Filters {
  /** A theme's short name, `CORE_ONLY`, or empty for every theme. */
  theme: string;
  validator: string;
  /** The deselected uses: the chips and More checkboxes for what the reader's app doesn't do. */
  without: string[];
  /** The deselected schema features: what none of the reader's schemas has. */
  noSchema: string[];
  /** The ticked packages for theme authors. */
  other: string[];
  search: string;
}

export const NO_FILTERS: Filters = {
  theme: '',
  validator: '',
  without: [],
  noSchema: [],
  other: [],
  search: '',
};

/** The theme select's value for a reader who uses no theme package; no theme's short name is `core`. */
export const CORE_ONLY = 'core';

/**
 * How many entries' bodies Expand all, and `.md` copies Copy as Markdown, load at once, so a long list can't flood the
 * server.
 */
export const LOAD_CONCURRENCY = 6;

function shortNames(packages: Package[], group: Package['group']) {
  return packages.filter((pkg) => pkg.group === group).map((pkg) => pkg.short);
}

/** The uses shown as chips in the filter bar. */
export function customizations(guide: Guide) {
  return guide.uses.filter((use): use is Choice & { chip: string } => use.chip !== undefined);
}

/** The uses shown as checkboxes under More filters: every use but the chips and the one every user has. */
export function moreUses(guide: Guide) {
  return guide.uses.filter((use) => use.chip === undefined && use.id !== guide.everyUserUse);
}

function isChip(guide: Guide, id: string) {
  return guide.uses.some((use) => use.id === id && use.chip !== undefined);
}

/** The filters a query string names, dropping any key or value the guide's vocabulary doesn't have. */
export function readFilters(search: string, guide: Guide): Filters {
  const { packages } = guide;
  const params = new URLSearchParams(search);
  const one = (key: string, allowed: string[]) => {
    const value = params.get(key) ?? '';
    return allowed.includes(value) ? value : '';
  };
  const many = (key: string, allowed: string[]) =>
    (params.get(key) ?? '').split(',').filter((value) => allowed.includes(value));
  return {
    theme: one('theme', [CORE_ONLY, ...shortNames(packages, 'theme')]),
    validator: one('validator', shortNames(packages, 'validator')),
    without: many(
      'without',
      guide.uses.filter((use) => use.id !== guide.everyUserUse).map((use) => use.id),
    ),
    noSchema: many(
      'no-schema',
      guide.schema.map((feature) => feature.id),
    ),
    other: many('other', shortNames(packages, 'other')),
    search: params.get('q') ?? '',
  };
}

/** Every value but the search is `[a-z0-9-]`, so the query is built by hand to keep the commas readable in a link. */
export function writeFilters({ theme, validator, without, noSchema, other, search }: Filters) {
  const params = [
    theme && `theme=${theme}`,
    validator && `validator=${validator}`,
    without.length > 0 && `without=${without.join(',')}`,
    noSchema.length > 0 && `no-schema=${noSchema.join(',')}`,
    other.length > 0 && `other=${other.join(',')}`,
    search && `q=${encodeURIComponent(search)}`,
  ].filter(Boolean);
  return params.length > 0 ? `?${params.join('&')}` : '';
}

/** Whether anything differs from the default state, which is when the page offers to clear it all. */
export function isNarrowed({ theme, validator, without, noSchema, other, search }: Filters) {
  return (
    theme !== '' ||
    validator !== '' ||
    without.length > 0 ||
    noSchema.length > 0 ||
    other.length > 0 ||
    search.trim() !== ''
  );
}

/** `ids` with `id` added, or removed if it was there. */
export function toggled(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

/** Whether More filters starts open: when it holds a change, so the reader sees every change the URL carries. */
export function opensMore(guide: Guide, filters: Filters) {
  return (
    filters.validator !== '' ||
    filters.noSchema.length > 0 ||
    filters.other.length > 0 ||
    filters.without.some((use) => !isChip(guide, use))
  );
}

/** The one theme or validator an entry is for, when that is all its `packages` lists. */
export function badgeOf(entry: Entry, packagesById: ReadonlyMap<string, Package>) {
  const only = entry.packages.length === 1 ? packagesById.get(entry.packages[0]) : undefined;
  return only?.group === 'theme' || only?.group === 'validator' ? only : undefined;
}

/**
 * Tests one entry against the filters, applying the rule `APPLIES_RULE` in plugins/upgrade-guide/outputs.js states.
 * A theme or validator picked is the one of its kind the reader has, and once either is picked the packages for theme
 * authors count only when ticked; Core only drops the theme packages. An entry's `uses` hold when they have
 * `everyUserUse` or a use still selected, and its `schema` holds when it is empty or has a feature still selected.
 */
export function matcher(guide: Guide, filters: Filters): (entry: Entry) => boolean {
  const { theme, validator, without, noSchema } = filters;
  const packages = new Map(guide.packages.map((pkg) => [pkg.id, pkg]));
  const hasPackage = (id: string) => {
    const pkg = packages.get(id);
    switch (pkg?.group) {
      case 'always':
        return true;
      case 'theme':
        return theme === '' || theme === pkg.short;
      case 'validator':
        return validator === '' || validator === pkg.short;
      case 'other':
        return countsOtherPackage(filters, pkg.short);
      default:
        return false;
    }
  };
  const tokens = filters.search.toLowerCase().split(/\s+/).filter(Boolean);
  return (entry) =>
    entry.packages.some(hasPackage) &&
    entry.uses.some((use) => use === guide.everyUserUse || !without.includes(use)) &&
    (entry.schema.length === 0 || entry.schema.some((feature) => !noSchema.includes(feature))) &&
    (tokens.length === 0 ||
      tokens.every((token) =>
        `${entry.title}\n${entry.description}\n${entry.id}\n${entry.warning.join('\n')}`.toLowerCase().includes(token),
      ));
}

/**
 * Whether the packages for theme authors, such as snapshot-tests, show whether or not they are ticked: only until the
 * reader picks the theme or validator they have, since a theme author is the one reader who has them.
 */
export function showsOtherPackages({ theme, validator }: Filters) {
  return (theme === '' || theme === CORE_ONLY) && validator === '';
}

/** Whether the theme author package `short` counts toward the list, which its checkbox shows as ticked. */
export function countsOtherPackage(filters: Filters, short: string) {
  return showsOtherPackages(filters) || filters.other.includes(short);
}

/** The most deselected uses and schema features the hint names before it counts the rest. */
const HINT_NAMES = 3;

/**
 * The hint under the filter bar: what the reader changed, and how to undo it. It names the packages picked and the
 * first few deselected uses and schema features, and counts the rest. Its only Markdown is code.
 */
export function describeFilters(filters: Filters, guide: Guide) {
  const idOf = (short: string) => guide.packages.find((pkg) => pkg.short === short)?.id ?? short;
  const picked = [
    filters.theme !== CORE_ONLY && filters.theme,
    filters.validator,
    // A ticked theme author package changes the list only once a theme or validator is picked (see matcher).
    ...(showsOtherPackages(filters) ? [] : filters.other),
  ].filter((short): short is string => typeof short === 'string' && short !== '');
  const packages = [...(filters.theme === CORE_ONLY ? ['core only'] : []), ...codes(picked.map(idOf))];
  // A chip's label reads as a noun inside the sentence; the More filters labels are names such as TypeScript.
  const hidden = [
    ...guide.uses
      .filter((use) => filters.without.includes(use.id))
      .map((use) => (use.chip === undefined ? use.label : use.label.toLowerCase())),
    ...guide.schema.filter((feature) => filters.noSchema.includes(feature.id)).map((feature) => feature.label),
  ];
  const search = filters.search.trim();
  const showing = [packages.length > 0 && `for ${andList(packages)}`, search && `matching "${search}"`].filter(
    (clause): clause is string => typeof clause === 'string' && clause !== '',
  );
  if (showing.length === 0 && hidden.length === 0) {
    return "Showing every change. Deselect what your app doesn't do to hide its changes.";
  }
  const named =
    hidden.length > HINT_NAMES
      ? `${hidden.slice(0, HINT_NAMES).join(', ')} and ${hidden.length - HINT_NAMES} more`
      : andList(hidden);
  const clauses = [
    showing.length > 0 && `Showing changes ${showing.join(' ')}`,
    hidden.length > 0 && `${showing.length > 0 ? 'hiding' : 'Hiding'} changes for ${named}`,
  ].filter(Boolean);
  return `${clauses.join(', ')}. ${hidden.length > 0 ? 'Select them again, or Clear, to bring them back.' : 'Clear shows every change.'}`;
}

export function decodeHash(hash: string) {
  try {
    return decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return '';
  }
}

/** What the page does with its URL's hash. */
export type HashTarget =
  /** Open the entry and scroll to it; `hash` may be an old anchor that became it. */
  | { kind: 'entry'; entry: Entry }
  /** List the entries an old anchor became. */
  | { kind: 'entries'; entries: Entry[] }
  /** Replace the hash with the one entry's id an old anchor became. */
  | { kind: 'moved'; id: string }
  /** Go to the other doc an old anchor became, at `url`. */
  | { kind: 'page'; url: string };

/**
 * What `hash` (decoded, without its `#`) names. An `_anchors.json` mapping wins over an entry with the same id, so an
 * anchor that maps to that entry and others lists them all. An old anchor that became one entry moves to the entry's
 * id, unless that id is itself a mapping, which would read the hash as that mapping instead: then the entry opens under
 * the old anchor.
 */
export function hashTarget(guide: Guide, hash: string): HashTarget | undefined {
  if (Object.hasOwn(guide.pageAnchors, hash)) {
    return { kind: 'page', url: guide.pageAnchors[hash] };
  }
  const ids = Object.hasOwn(guide.anchors, hash) ? guide.anchors[hash] : [hash];
  const entries = ids.flatMap((id) => guide.entries.filter((entry) => entry.id === id));
  if (entries.length > 1) {
    return { kind: 'entries', entries };
  }
  const [entry] = entries;
  if (entry === undefined) {
    return undefined;
  }
  const isMapping = Object.hasOwn(guide.anchors, entry.id) || Object.hasOwn(guide.pageAnchors, entry.id);
  return entry.id === hash || isMapping ? { kind: 'entry', entry } : { kind: 'moved', id: entry.id };
}

/**
 * The links an entry's own page lists for its `related` ids. Every entry's page is its id beside this one's
 * (resolveVersions in plugins/upgrade-guide/resolve.js fails the build otherwise), and so is its doc id; `docs` is the
 * docs plugin's version metadata, keyed by doc id.
 */
export function relatedLinks(
  doc: { id: string; permalink: string },
  related: string[],
  docs: Readonly<Record<string, { title: string }>>,
) {
  const dir = doc.id.slice(0, doc.id.lastIndexOf('/') + 1);
  const route = doc.permalink.replace(/[^/]+\/?$/, '');
  return related.map((id) => ({ id, title: docs[`${dir}${id}`]?.title ?? id, permalink: `${route}${id}` }));
}

/** The `.md` copy postBuild writes beside the entry's page. */
function markdownUrl(entry: Entry, origin: string) {
  return new URL(`${entry.permalink.replace(/\/$/, '')}.md`, origin).href;
}

/**
 * One Markdown document of `rows`, in order, with `texts` their `.md` copies. Each entry keeps its body's `##`
 * sections, so its title is a `#` heading. `page.url` is the filtered page's address with the reader's answers, which
 * the document cites; `page.origin` is the site's.
 */
export function toMarkdownDocument(
  rows: Entry[],
  texts: string[],
  version: string,
  page: { url: string; origin: string },
) {
  const count = `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`;
  const parts = [
    `> react-jsonschema-form ${version} upgrade guide: the ${count} that ${rows.length === 1 ? 'matches' : 'match'} ${page.url}, in the order the page lists them. ${BASELINE_RULE}${rows.some((entry) => entry.codemod) ? ` ${CODEMOD_RULE}` : ''}`,
  ];
  rows.forEach((entry, index) => {
    const facts = [
      `- affects: ${codeList(entry.affects)}${entry.deprecated ? '; deprecated' : ''}`,
      `- packages: ${codeList(entry.packages)}`,
      ...(entry.warning.length ? [`- warning: ${codeList(entry.warning)}`] : []),
      ...(entry.codemod ? [`- codemod: \`${entry.codemod}\``] : []),
      `- source: ${markdownUrl(entry, page.origin)}`,
    ];
    const body = texts[index].replace(FRONT_MATTER, '').trim();
    parts.push(`# ${entry.title}\n\n${facts.join('\n')}\n\n${entry.description}\n\n${body}`);
  });
  return `${parts.join('\n\n')}\n`;
}

/** A runner that starts at most `limit` of the tasks handed to it at once, and the rest as those settle, in order. */
export function concurrencyLimit(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  // Frees the slot, starting the next task, before the settled task's caller resumes.
  const release = () => {
    running -= 1;
    waiting.shift()?.();
  };
  return <R>(task: () => Promise<R>): Promise<R> => {
    const { promise, resolve, reject } = Promise.withResolvers<R>();
    const start = () => {
      running += 1;
      void task().then(
        (value) => {
          release();
          resolve(value);
        },
        (error: unknown) => {
          release();
          reject(error);
        },
      );
    };
    if (running < limit) {
      start();
    } else {
      waiting.push(start);
    }
    return promise;
  };
}

/** Copy as Markdown's document: `rows`' `.md` copies, fetched a few at a time, as toMarkdownDocument joins them. */
export async function fetchMarkdown(
  rows: Entry[],
  version: string,
  page: { url: string; origin: string },
  fetchUrl: (url: string) => Promise<Response>,
) {
  const limited = concurrencyLimit(LOAD_CONCURRENCY);
  const texts = await Promise.all(
    rows.map((entry) =>
      limited(async () => {
        const url = markdownUrl(entry, page.origin);
        const response = await fetchUrl(url);
        if (!response.ok) {
          throw new Error(`${url} answered ${response.status}`);
        }
        return response.text();
      }),
    ),
  );
  return toMarkdownDocument(rows, texts, version, page);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
