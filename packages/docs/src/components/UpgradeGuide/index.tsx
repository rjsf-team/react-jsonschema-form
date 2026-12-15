import { memo, useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import Link from '@docusaurus/Link';
import { useHistory, useLocation } from '@docusaurus/router';
import MDXContent from '@theme/MDXContent';

import { DEPRECATIONS, byHeading, headingNumber } from '../../../plugins/upgrade-guide/vocabulary.js';
import { CodemodTransform } from './CodemodTransform.tsx';
import {
  CORE_ONLY,
  NO_FILTERS,
  LOAD_CONCURRENCY,
  badgeOf,
  concurrencyLimit,
  countsOtherPackage,
  customizations,
  decodeHash,
  describeFilters,
  errorMessage,
  fetchMarkdown,
  hashTarget,
  isNarrowed,
  matcher,
  moreUses,
  opensMore,
  readFilters,
  showsOtherPackages,
  toggled,
  writeFilters,
  type Choice,
  type Entry,
  type Filters,
  type Guide,
  type Package,
} from './filters.ts';
import { ReadWith } from './ReadWith.tsx';
import { WarnsAs } from './WarnsAs.tsx';
import styles from './styles.module.css';

type HeadingProps = { children?: ReactNode };
type Body = ComponentType<{ components?: Record<string, ComponentType<HeadingProps>> }>;

/**
 * An entry's sections are `##` headings on its own page. Inside a row they sit under the row's `h3`, and they take no
 * id, which would repeat in every open row and turn each into a page anchor.
 */
const ROW_HEADINGS = {
  h2: ({ children }: HeadingProps) => <h4 className={styles.section}>{children}</h4>,
  h3: ({ children }: HeadingProps) => <h5>{children}</h5>,
  h4: ({ children }: HeadingProps) => <h6>{children}</h6>,
  h5: ({ children }: HeadingProps) => <h6>{children}</h6>,
  h6: ({ children }: HeadingProps) => <h6>{children}</h6>,
};

/** `load` once per key; a load that fails is forgotten, so the next call tries again. */
function memoized<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>();
  return (key) => {
    let value = cache.get(key);
    if (!value) {
      value = load(key);
      value.catch(() => cache.delete(key));
      cache.set(key, value);
    }
    return value;
  };
}

/**
 * The version's entries and vocabulary, which the plugin writes to its generated data directory. A lazy import makes
 * the file a chunk of its own, loaded only by this page.
 */
const loadGuide = memoized((version) =>
  import(
    /* webpackInclude: /[\\/]v\d+\.json$/ */
    `@generated/rjsf-upgrade-guide/default/${version}.json`
  ).then((module: { default: Guide }) => module.default),
);

/** The bodies that have loaded, so a row that remounts (a filter hid it, then showed it) renders its body at once. */
const loadedBodies = new Map<string, Body>();

/** Expand all opens every shown row at once; their bodies load a few at a time. */
const limitedLoad = concurrencyLimit(LOAD_CONCURRENCY);

/**
 * The compiled page of the entry `<version>/<id>`, the same module its own route renders. Webpack makes the template a
 * lazy context over the entry files, so each entry is an async chunk that loads on the first call, and the filtered
 * page ships none. The chunk is left unnamed so webpack can merge it with the route's chunk for the same module.
 */
const loadBody = memoized((key) =>
  limitedLoad(
    () =>
      import(
        /* webpackInclude: /[\\/]v\d+[\\/][a-z0-9-]+\.md$/ */
        `@site/docs/migration-guides/${key}.md`
      ),
  ).then((module: { default: Body }) => {
    loadedBodies.set(key, module.default);
    return module.default;
  }),
);

/** A vocabulary text as a `title` attribute, which would show its inline code's backticks. */
function plainText(text: string) {
  return text.replaceAll('`', '');
}

/** Renders a frontmatter `description` or a vocabulary text, whose only Markdown is inline code. */
function InlineMarkdown({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(`[^`]+`)/)
        .map((part, index) => (index % 2 === 1 ? <code key={index}>{part.slice(1, -1)}</code> : part))}
    </>
  );
}

function Checkboxes({
  legend,
  choices,
  isChecked,
  onToggle,
  disabled = false,
}: {
  legend: string;
  choices: Choice[];
  isChecked: (id: string) => boolean;
  onToggle: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend>{legend}</legend>
      {choices.map((choice) => (
        <label key={choice.id} className={styles.check} title={plainText(choice.detect)}>
          <input type='checkbox' checked={isChecked(choice.id)} onChange={() => onToggle(choice.id)} />
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
}

function Meanings({ legend, choices }: { legend: string; choices: Choice[] }) {
  return (
    <>
      <p className={styles.meaningsHeading}>{legend}</p>
      <dl className={styles.meaningsList}>
        {choices.map((choice) => (
          <div key={choice.id}>
            <dt>{choice.label}</dt>
            <dd>
              <InlineMarkdown text={choice.detect} />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function EntryBody({ entry, body, related }: { entry: Entry; body: Body | Error | undefined; related: Entry[] }) {
  const Content = body instanceof Error ? undefined : body;
  return (
    <div id={`${entry.id}-body`} className={styles.body}>
      {body === undefined && <p className={styles.hint}>Loading…</p>}
      {body instanceof Error && <p>This entry didn&apos;t load. Open it as a page instead.</p>}
      {Content && (
        <MDXContent>
          <Content components={ROW_HEADINGS} />
        </MDXContent>
      )}
      <ReadWith entries={related} />
      <p className={styles.pageLink}>
        <Link to={entry.permalink}>Open as page</Link>
      </p>
    </div>
  );
}

/** One entry. It owns its body, so a body loading re-renders its row alone. */
const Row = memo(function Row({
  version,
  entry,
  byId,
  badge,
  isOpen,
  onToggle,
}: {
  version: string;
  entry: Entry;
  /** Every entry by id, for the ones `related` names. */
  byId: ReadonlyMap<string, Entry>;
  /** The one theme or validator the entry is for, if that is all it lists. */
  badge: Package | undefined;
  isOpen: boolean;
  onToggle: (id: string) => void;
}) {
  const key = `${version}/${entry.id}`;
  const [body, setBody] = useState<Body | Error | undefined>(() => loadedBodies.get(key));

  useEffect(() => {
    if (!isOpen || (body !== undefined && !(body instanceof Error))) {
      return undefined;
    }
    // A body that failed to load tries again when its row next opens, however it opens.
    setBody(undefined);
    let current = true;
    loadBody(key).then(
      (loaded) => current && setBody(() => loaded),
      (error: unknown) => current && setBody(error instanceof Error ? error : new Error(String(error))),
    );
    return () => {
      current = false;
    };
    // Only opening the row starts a load; the body it sets mustn't start another.
  }, [isOpen, key]);

  return (
    <li id={entry.id} className={styles.entry}>
      <div className={styles.header}>
        <h3 className={styles.entryHeading}>
          <button
            type='button'
            className={styles.toggle}
            aria-expanded={isOpen}
            aria-controls={isOpen ? `${entry.id}-body` : undefined}
            onClick={() => onToggle(entry.id)}
          >
            <span className={styles.marker} aria-hidden='true'>
              ▸
            </span>
            {entry.title}
          </button>
        </h3>
        {badge && (
          <span className='badge badge--secondary' title={badge.id}>
            {badge.short}
          </span>
        )}
      </div>
      <p className={styles.description}>
        <InlineMarkdown text={entry.description} />
      </p>
      <WarnsAs ids={entry.warning} className={styles.description} />
      <CodemodTransform name={entry.codemod} className={styles.description} />
      {isOpen && (
        <EntryBody
          entry={entry}
          body={body}
          related={entry.related.flatMap((id) => {
            const related = byId.get(id);
            return related ? [related] : [];
          })}
        />
      )}
    </li>
  );
});

export default function UpgradeGuide({ version }: { version: string }): ReactNode {
  const [guide, setGuide] = useState<Guide | Error>();

  useEffect(() => {
    loadGuide(version).then(setGuide, (error: unknown) =>
      setGuide(new Error(`The upgrade guide plugin wrote no data for ${version}: ${errorMessage(error)}`)),
    );
  }, [version]);

  if (guide instanceof Error) {
    throw guide;
  }
  return guide ? (
    <FilteredGuide version={version} guide={guide} />
  ) : (
    <p className={styles.guide} role='status'>
      Loading the {version} entries…
    </p>
  );
}

function FilteredGuide({ version, guide }: { version: string; guide: Guide }): ReactNode {
  const location = useLocation();
  const history = useHistory();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [copyStatus, setCopyStatus] = useState('');

  // The guide mounts only once its data has loaded, after hydration, so it reads the query and hash at once. The
  // search box keeps its text here: Docusaurus renders the old location until a query change has been preloaded, so a
  // box reading the URL would put back the text before each keystroke, moving the cursor and breaking IME input.
  const urlFilters = readFilters(location.search, guide);
  const [search, setSearch] = useState(urlFilters.search);
  const filters = { ...urlFilters, search };
  const hash = decodeHash(location.hash);
  const byId = useMemo(() => new Map(guide.entries.map((entry) => [entry.id, entry])), [guide]);
  const packagesById = useMemo(() => new Map(guide.packages.map((pkg) => [pkg.id, pkg])), [guide]);
  const target = hashTarget(guide, hash);
  const hashEntry = target?.kind === 'entry' ? target.entry : undefined;

  const rows = guide.entries.filter(matcher(guide, filters));
  const groups = byHeading(rows);
  const themes = guide.packages.filter((pkg) => pkg.group === 'theme');
  const validators = guide.packages.filter((pkg) => pkg.group === 'validator');
  const others = guide.packages.filter((pkg) => pkg.group === 'other');
  const showsOthers = showsOtherPackages(filters);
  const chips = customizations(guide);
  const more = moreUses(guide);
  const allOpen = rows.length > 0 && rows.every((entry) => open.has(entry.id));
  const hashEntryShown = hashEntry !== undefined && rows.includes(hashEntry);
  const [moreOpen, setMoreOpen] = useState(() => opensMore(guide, urlFilters));

  // A navigation the page didn't make, such as a sidebar link to the bare page or Back, brings a query the box and the
  // More filters panel must follow. `update` only replaces the location, and may render an older query first, so a
  // replace leaves them alone.
  useEffect(() => {
    if (history.action !== 'REPLACE') {
      setSearch(urlFilters.search);
      setMoreOpen(opensMore(guide, urlFilters));
    }
  }, [location.search]);

  // Opens a row in place. The notice's links call it directly: their entry's id can also be an `_anchors.json` key,
  // which the hash would read as the mapping again.
  const openEntry = (entry: Entry) => {
    setOpen((previous) => new Set(previous).add(entry.id));
    document.getElementById(entry.id)?.scrollIntoView();
  };

  // Only a new hash can name another old anchor or entry; a filter change mustn't scroll back to the hash's entry.
  useEffect(() => {
    if (target?.kind === 'moved') {
      history.replace({ pathname: location.pathname, search: location.search, hash: `#${target.id}` });
    } else if (target?.kind === 'page') {
      history.replace(target.url);
    } else if (hashEntry && hashEntryShown) {
      openEntry(hashEntry);
    }
  }, [hash]);

  const update = (next: Filters) => {
    setSearch(next.search);
    history.replace({
      pathname: location.pathname,
      search: writeFilters(next),
      hash: location.hash,
    });
  };

  // Stable, so a row that neither opens nor closes skips the render.
  const toggle = useCallback(
    (id: string) =>
      setOpen((previous) => {
        const next = new Set(previous);
        if (!next.delete(id)) {
          next.add(id);
        }
        return next;
      }),
    [],
  );

  const toggleAll = () =>
    setOpen((previous) => {
      const next = new Set(previous);
      for (const entry of rows) {
        if (allOpen) {
          next.delete(entry.id);
        } else {
          next.add(entry.id);
        }
      }
      return next;
    });

  const copyMarkdown = () => {
    if (process.env.NODE_ENV !== 'production') {
      setCopyStatus(
        'The .md copies of the entries are written by the production build, so this works on the published site or under pnpm run build and pnpm run serve, not in the dev server.',
      );
      return;
    }
    // Browsers leave navigator.clipboard undefined outside a secure context, such as a site served over plain http.
    if (!navigator.clipboard) {
      setCopyStatus('Copying failed: the browser offers no clipboard on a page not served over HTTPS.');
      return;
    }
    setCopyStatus('Copying…');
    const { origin } = window.location;
    // The document cites the page from the reader's filters, not the address as typed, which could carry any text.
    const url = `${origin}${location.pathname}${writeFilters(filters)}`;
    const markdown = fetchMarkdown(rows, version, { url, origin }, (file) => fetch(file));
    // Safari writes to the clipboard only from within the click's handler, and Firefox only for a few seconds after
    // it, so the write starts here, taking the text as a promise the fetches settle later. A browser without
    // ClipboardItem writes the text once it is ready.
    const written =
      typeof ClipboardItem === 'undefined'
        ? markdown.then((text) => navigator.clipboard.writeText(text))
        : navigator.clipboard.write([
            new ClipboardItem({ 'text/plain': markdown.then((text) => new Blob([text], { type: 'text/plain' })) }),
          ]);
    Promise.all([markdown, written]).then(
      () => setCopyStatus(`Copied ${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} as Markdown.`),
      (error: unknown) => setCopyStatus(`Copying failed: ${errorMessage(error)}.`),
    );
  };

  return (
    <div className={styles.guide}>
      {target?.kind === 'entries' && (
        <div className='alert alert--info' role='status'>
          <p>
            The old guide&apos;s section <code>#{hash}</code> is now these entries:
          </p>
          <ul>
            {target.entries.map((entry) => (
              <li key={entry.id}>
                {rows.includes(entry) ? (
                  <a
                    href={`#${entry.id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      openEntry(entry);
                    }}
                  >
                    {entry.title}
                  </a>
                ) : (
                  <>
                    <Link to={entry.permalink}>{entry.title}</Link>, which your filters hide
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {hashEntry && !hashEntryShown && (
        <div className='alert alert--info' role='status'>
          <p>
            Your filters hide <Link to={hashEntry.permalink}>{hashEntry.title}</Link>.
          </p>
        </div>
      )}

      <form className={styles.filters} onSubmit={(event) => event.preventDefault()}>
        <div className={styles.panel}>
          <div className={styles.bar} role='group' aria-label='Filter the list'>
            <select
              className={styles.select}
              aria-label='Theme'
              value={filters.theme}
              onChange={(event) => update({ ...filters, theme: event.target.value })}
            >
              <option value=''>All themes</option>
              <option value={CORE_ONLY}>Core only</option>
              {themes.map((pkg) => (
                <option key={pkg.id} value={pkg.short}>
                  {`Theme: ${pkg.removed ? `${pkg.short} (removed)` : pkg.short}`}
                </option>
              ))}
            </select>
            <span className={styles.barLabel}>Customized:</span>
            {chips.map((use) => (
              <button
                key={use.id}
                type='button'
                className={styles.chip}
                aria-pressed={!filters.without.includes(use.id)}
                title={plainText(use.detect)}
                onClick={() => update({ ...filters, without: toggled(filters.without, use.id) })}
              >
                {use.chip}
              </button>
            ))}
            <span className={styles.barEnd}>
              <button
                type='button'
                className={styles.linkButton}
                aria-expanded={moreOpen}
                aria-controls={moreOpen ? 'upgrade-guide-more' : undefined}
                onClick={() => setMoreOpen(!moreOpen)}
              >
                {moreOpen ? 'Less filters' : 'More filters'}
              </button>
              {isNarrowed(filters) && (
                <button type='button' className={styles.linkButton} onClick={() => update(NO_FILTERS)}>
                  Clear
                </button>
              )}
            </span>
          </div>
          {moreOpen && (
            <div id='upgrade-guide-more' className={styles.more}>
              <label className={styles.picker}>
                Validator
                <select
                  value={filters.validator}
                  onChange={(event) => update({ ...filters, validator: event.target.value })}
                >
                  <option value=''>All validators</option>
                  {validators.map((pkg) => (
                    <option key={pkg.id} value={pkg.short}>
                      {pkg.removed ? `${pkg.id} (removed in ${version})` : pkg.id}
                    </option>
                  ))}
                </select>
              </label>
              <Checkboxes
                legend='Code'
                choices={more}
                isChecked={(id) => !filters.without.includes(id)}
                onToggle={(id) => update({ ...filters, without: toggled(filters.without, id) })}
              />
              <Checkboxes
                legend='Schemas'
                choices={guide.schema}
                isChecked={(id) => !filters.noSchema.includes(id)}
                onToggle={(id) => update({ ...filters, noSchema: toggled(filters.noSchema, id) })}
              />
              {others.length > 0 && (
                <Checkboxes
                  legend='Theme authors'
                  choices={others.map((pkg) => ({
                    id: pkg.short,
                    label: pkg.id,
                    detect: `For authors of themes outside this repository.${showsOthers ? ' Shown until you pick a theme or validator.' : ''}`,
                  }))}
                  isChecked={(id) => countsOtherPackage(filters, id)}
                  onToggle={(id) => update({ ...filters, other: toggled(filters.other, id) })}
                  disabled={showsOthers}
                />
              )}
              <details className={styles.meanings}>
                <summary>What do these mean?</summary>
                <Meanings legend='Customized' choices={chips} />
                <Meanings legend='Code' choices={more} />
                <Meanings legend='Schemas' choices={guide.schema} />
              </details>
            </div>
          )}
        </div>
        <label className={styles.searchLabel}>
          Filter by keyword
          <input
            type='search'
            className={styles.search}
            placeholder='Title, description, id or warning ID'
            value={filters.search}
            onChange={(event) => update({ ...filters, search: event.target.value })}
          />
        </label>
        <p className={styles.barHint} role='status'>
          <InlineMarkdown text={describeFilters(filters, guide)} />
        </p>
      </form>

      <div className={styles.tools}>
        <span>
          For agents: <a href={guide.llmsTxt}>llms.txt</a>
          {[filters.theme, filters.validator]
            .filter((short) => short !== '' && guide.combined[short])
            .map((short) => (
              <span key={short}>
                {' · '}
                <a href={guide.combined[short]}>{short}.md</a>
              </span>
            ))}
          {' · '}
          <a href={guide.combined.all}>all.md</a>
        </span>
        <span className={styles.actions}>
          <button type='button' className={styles.linkButton} onClick={toggleAll} disabled={rows.length === 0}>
            {allOpen ? 'Collapse all' : 'Expand all'}
          </button>
          <button type='button' className={styles.linkButton} onClick={copyMarkdown} disabled={rows.length === 0}>
            Copy as Markdown
          </button>
        </span>
      </div>
      {copyStatus && (
        <p className={styles.hint} role='status'>
          {copyStatus}
        </p>
      )}
      {rows.length === 0 && <p className={styles.hint}>No change matches your answers and search.</p>}

      {groups.map(({ heading, entries }) => (
        <section key={heading.id}>
          {heading.id === DEPRECATIONS.id ? (
            <h2 id={`heading-${heading.id}`} className={styles.deprecations}>
              {heading.heading}
            </h2>
          ) : (
            <h2 id={`heading-${heading.id}`}>
              {headingNumber(heading)}. {heading.heading}
            </h2>
          )}
          <p className={styles.headingLine}>{heading.line}</p>
          <ul className={styles.entries}>
            {entries.map((entry) => (
              <Row
                key={entry.id}
                version={version}
                entry={entry}
                byId={byId}
                badge={badgeOf(entry, packagesById)}
                isOpen={open.has(entry.id)}
                onToggle={toggle}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
