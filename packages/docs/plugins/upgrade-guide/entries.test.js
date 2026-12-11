// @ts-check
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { after, before, describe, it } = require('node:test');

// The plugin reads entries with Docusaurus's default parser, whatever the site configures.
const { DEFAULT_PARSE_FRONT_MATTER: parseFrontMatter } = require('@docusaurus/utils');

const { headingIds, loadVersions } = require('./entries.js');
const upgradeGuidePlugin = require('./index.js');
const { resolveVersions } = require('./resolve.js');

const BODY = '## Detect\n\nSomething.\n\n## Change\n\nSomething.\n\n## Verify\n\nSomething.\n';
/** @type {Record<string, string>} */
const DEFAULTS = {
  title: 'A change',
  description: 'What changed.',
  packages: "['@rjsf/core']",
  uses: '[form]',
  affects: '[code]',
};

/**
 * @param {Record<string, string | undefined>} [fields] frontmatter values as YAML, over the defaults; `undefined` drops
 * the key
 * @param {string} [body]
 */
function entry(fields = {}, body = BODY) {
  const lines = Object.entries({ ...DEFAULTS, ...fields })
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${value}`);
  return `---\n${lines.join('\n')}\n---\n\n${body}`;
}

/** @param {string} link */
function linking(link) {
  return entry({}, BODY.replace('## Verify\n\nSomething.', `## Verify\n\nSee [it](${link}).`));
}

/** @type {string[]} */
const roots = [];

/**
 * A site whose docs directory holds `docs` and whose v7 guide directory holds `entries`; the filtered page is there.
 * `repoFiles` are written relative to the site directory, which `load` reads as the repository's root.
 *
 * @param {Record<string, string>} entries
 * @param {Record<string, string>} [docs]
 * @param {Record<string, string>} [repoFiles]
 */
async function site(entries, docs = {}, repoFiles = {}) {
  const siteDir = await fs.mkdtemp(path.join(os.tmpdir(), 'upgrade-guide-'));
  roots.push(siteDir);
  const docsDir = path.join(siteDir, 'docs');
  const files = {
    'migration-guides/v7.x upgrade guide.mdx': '# Upgrade\n',
    ...docs,
    ...Object.fromEntries(Object.entries(entries).map(([name, text]) => [`migration-guides/v7/${name}`, text])),
  };
  const write = async (/** @type {string} */ file, /** @type {string} */ text) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  };
  for (const [name, text] of Object.entries(files)) {
    await write(path.join(docsDir, name), text);
  }
  for (const [name, text] of Object.entries(repoFiles)) {
    await write(path.join(siteDir, name), text);
  }
  return { siteDir, docsDir };
}

/** @param {{ siteDir: string; docsDir: string }} paths */
function load({ siteDir, docsDir }) {
  return loadVersions(siteDir, docsDir, parseFrontMatter, siteDir);
}

/** @param {Promise<unknown>} loading */
async function failure(loading) {
  const error = await loading.then(
    () => assert.fail('loadVersions resolved'),
    (thrown) => thrown,
  );
  assert.ok(error instanceof Error);
  return error.message;
}

after(() => Promise.all(roots.map((root) => fs.rm(root, { recursive: true, force: true }))));

describe('loadVersions', () => {
  it('loads a valid entry', async () => {
    const [version] = await load(
      await site(
        {
          'first-change.md': entry(
            { related: '[second-change]' },
            BODY.replace(
              '## Verify\n\nSomething.',
              '## Verify\n\nSee [the next](second-change.md) and [intro](../../intro.md#top).\n\n![diagram](/img/flow.png)',
            ),
          ),
          'second-change.md': entry({
            title: "'Moves foo__bar__, __errors and foo__bar__baz into the error schema'",
            packages: "['*']",
            schema: '[arrays]',
            affects: '[data, appearance]',
            deprecated: 'true',
            warning: '[form-data-both-seeds]',
            codemod: 'form-props',
          }),
          '.DS_Store': '',
          '_partials/note.md': 'A partial.\n',
        },
        { 'intro.md': '# Intro\n\n## Top\n' },
      ),
    );
    assert.equal(version.name, 'v7');
    assert.equal(version.number, 7);
    assert.deepEqual(
      version.entries.map(({ id, packages, schema, affects, deprecated, related, warning }) => ({
        id,
        packages,
        schema,
        affects,
        deprecated,
        related,
        warning,
      })),
      [
        {
          id: 'first-change',
          packages: ['@rjsf/core'],
          schema: [],
          affects: ['code'],
          deprecated: false,
          related: ['second-change'],
          warning: [],
        },
        {
          id: 'second-change',
          packages: ['*'],
          schema: ['arrays'],
          affects: ['data', 'appearance'],
          deprecated: true,
          related: [],
          warning: ['form-data-both-seeds'],
        },
      ],
    );
  });

  it("turns `_anchors.json` values into entry lists and doc links, a doc link's hash being a heading's anchor", async () => {
    const [version] = await load(
      await site(
        {
          'first-change.md': entry(),
          'second-change.md': entry(),
          '_anchors.json': JSON.stringify({
            'old-section': 'first-change',
            both: ['first-change', 'second-change'],
            'first-change': ['first-change', 'second-change'],
            feature: '../../intro.md#the-feature-option',
            custom: '../../intro.md#custom-id',
            intro: '../../intro.md',
            accented: '../../intro.md#caf%C3%A9',
          }),
        },
        { 'intro.md': '# Intro\n\n## The `feature` option\n\n## Another heading {#custom-id}\n\n## Café\n' },
      ),
    );
    assert.deepEqual(version.anchors, {
      'old-section': ['first-change'],
      both: ['first-change', 'second-change'],
      'first-change': ['first-change', 'second-change'],
    });
    assert.deepEqual(version.pageAnchors, {
      feature: { source: '@site/docs/intro.md', hash: '#the-feature-option' },
      custom: { source: '@site/docs/intro.md', hash: '#custom-id' },
      intro: { source: '@site/docs/intro.md', hash: '' },
      accented: { source: '@site/docs/intro.md', hash: '#caf%C3%A9' },
    });
  });

  it('reads an entry and a doc an anchor links with CRLF line endings as it reads them with LF', async () => {
    const body = `${BODY}\n\`\`\`md\n## Not a section\n\`\`\`\n\n## If you can't preserve it\n\nSomething.\n`;
    const [version] = await load(
      await site(
        {
          'crlf-change.md': entry({ related: '[]' }, body).replace(/\n/g, '\r\n'),
          '_anchors.json': JSON.stringify({ top: '../../intro.md#top' }),
        },
        { 'intro.md': '---\r\ntitle: Intro\r\n---\r\n\r\n# Intro\r\n\r\n## Top\r\n' },
      ),
    );
    assert.deepEqual(version.pageAnchors, { top: { source: '@site/docs/intro.md', hash: '#top' } });
    const [loaded] = version.entries;
    assert.equal(loaded.title, 'A change');
    assert.equal(loaded.body, `\n${body}`);
    assert.doesNotMatch(loaded.frontMatter, /\r/);
  });

  describe('an invalid guide', () => {
    // Each fixture breaks one rule and is otherwise valid, so the error lists exactly one problem per rule. The one
    // `_anchors.json` breaks one rule per mapping, the changelog one rule per link on its other lines, whose first
    // line's links all resolve and whose sixth line's only problem is the bare `v7/`, and the published package's
    // README one and its source three; the private package's files break it too, unreported.
    const BAD_ANCHORS = JSON.stringify({
      'old-section': 'gone',
      'no-heading': '../../intro.md#nowhere',
      'to-guide': '../v7.x%20upgrade%20guide.mdx',
      'to-entry-file': './all.md',
      'to-draft': '../../draft.md',
      'to-bad-escape': '../../bad%zz.md',
      twice: ['unknown-key', 'unknown-key'],
    });
    const docs = 'https://example.com/docs/migration-guides';
    const CHANGELOG = [
      `- See [an entry](${docs}/v7.x%20upgrade%20guide#unknown-key), [a mapping](${docs}/v7.x%20upgrade%20guide#old-section), [its page](${docs}/v7/unknown-key) and [the index](${docs}/v7/llms.txt).`,
      `- See [the guide](${docs}/v7.x%20upgrade%20guide#gone-anchor).`,
      `- See [the guide](${docs}/v7/gone-entry#detect).`,
      `- See <${docs}/v7.x upgrade guide#spaced-gone>.`,
      `- See [a](${docs}/v7.x%20upgrade%20guide.md#md-gone), [b](${docs}/v7.x%20upgrade%20guide.mdx#mdx-gone), [c](${docs}/v7.x%20upgrade%20guide/#slash-gone) and [d](${docs}/v7.x%20upgrade%20guide?tab=1#query-gone).`,
      `- See ${docs}/v7.x%20upgrade%20guide#unknown-key. Its copy is ${docs}/v7/unknown-key.md, every entry's ${docs}/v7/all.md; the warning's \`${docs}/v7.x%20upgrade%20guide#\${anchor}\`, **${docs}/v7/unknown-key**, **${docs}/v7.x%20upgrade%20guide#unknown-key**, | ${docs}/v7/unknown-key/ |, ${docs}/v7/, https://github.com/o/r/blob/main/packages/docs/docs/migration-guides/v7/_anchors.json and https://github.com/o/r/tree/main/packages/docs/docs/migration-guides/v7/_partials.`,
      `- See ${docs}/v7/gone-copy.md and ${docs}/v7/Unknown-key, beside https://github.com/o/r/blob/main/x.md,${docs}/v7.x%20upgrade%20guide#after-source-gone.`,
    ].join('\n');
    const README = `See [the upgrade guide](${docs}/v7.x%20upgrade%20guide#readme-gone).\n`;
    // As a published package's warnings write it: in a template literal, in a subdirectory of `src`. The links on its
    // first two lines resolve or can't be checked, so only the last three lines' are problems: the fourth's string ends
    // empty with no concatenation to complete it, and the fifth's is non-empty before a concatenation.
    const WARNING = [
      `console.warn(\`Kept. See ${docs}/v7.x%20upgrade%20guide#unknown-key\\nor ${docs}/v7/unknown-key\\nor ${docs}/v7/unknown-\${suffix}\`);`,
      `const page = '${docs}/v7/' + id + ' or ${docs}/v7.x%20upgrade%20guide#' + anchor;`,
      `console.warn(\`Dropped. See ${docs}/v7.x%20upgrade%20guide#gone-warning\`);`,
      `console.warn('${docs}/v7/');`,
      `console.warn('${docs}/v7/gone-warning' + suffix);`,
    ].join('\n');
    const problems = {
      'unknown frontmatter key': ['unknown-key.md', entry({ extra: 'yes' }), 'unknown frontmatter field `extra`'],
      'the removed `kind` key': ['old-kind.md', entry({ kind: 'runtime' }), 'unknown frontmatter field `kind`'],
      'the removed `noticed` key': [
        'old-noticed.md',
        entry({ noticed: 'review' }),
        'unknown frontmatter field `noticed`',
      ],
      'no `affects`': [
        'affects-missing.md',
        entry({ affects: undefined }),
        '`affects` is required and must be a list of strings',
      ],
      'an empty `affects`': ['affects-empty.md', entry({ affects: '[]' }), '`affects` needs at least one value'],
      'an unknown `affects` value': [
        'affects-unknown.md',
        entry({ affects: '[runtime]' }),
        '`affects` value `runtime` is not in the vocabulary',
      ],
      'an `affects` value twice': [
        'affects-twice.md',
        entry({ affects: '[code, code]' }),
        '`affects` lists a value twice',
      ],
      'a `deprecated` other than `true`': [
        'deprecated-false.md',
        entry({ deprecated: 'false' }),
        '`deprecated` is `true` or left out',
      ],
      'a `codemod` that is a list': [
        'codemod-list.md',
        entry({ codemod: '[form-props]' }),
        '`codemod` names one transform, as a non-empty string, or is left out',
      ],
      'an empty `codemod`': [
        'codemod-empty.md',
        entry({ codemod: "''" }),
        '`codemod` names one transform, as a non-empty string, or is left out',
      ],
      'a `warning` that is not a list': [
        'warning-string.md',
        entry({ warning: 'form-data-both-seeds' }),
        '`warning` must be a list of strings',
      ],
      'a `warning` ID twice': [
        'warning-twice.md',
        entry({ warning: '[form-data-both-seeds, form-data-both-seeds]' }),
        '`warning` lists an ID twice',
      ],
      'reserved id': ['all.md', entry(), '`all` is a reserved id: the build writes `all.md` beside the entries'],
      'the reserved id `readme`': [
        'readme.md',
        entry(),
        "`readme` is a reserved id: Docusaurus makes `readme.md` the directory's own page",
      ],
      "the version directory's name": [
        'v7.md',
        entry(),
        "`v7` is a reserved id: Docusaurus makes `v7.md` in `v7/` the directory's own page",
      ],
      '`related` to an unknown id': [
        'related-unknown.md',
        entry({ related: '[nowhere]' }),
        '`related` names `nowhere`, which is not an entry',
      ],
      '`*` beside another package': [
        'star-and-core.md',
        entry({ packages: "['*', '@rjsf/core']" }),
        "`packages: ['*']` already means every package",
      ],
      'a backtick in the title': [
        'title-backtick.md',
        entry({ title: "'Renames `foo`'" }),
        '`title` is plain text, with no backtick',
      ],
      'a closed `__` pair in the title': [
        'title-dunder.md',
        entry({ title: "'Stops reading __proto__'" }),
        '`title` is plain text, with no backtick, `*`, `[`, `<` or `__` pair',
      ],
      'a description over 260 chars': [
        'long-description.md',
        entry({ description: `'${'a'.repeat(261)}'` }),
        '`description` is 261 chars; the limit is 260',
      ],
      'sections out of order': [
        'sections-out-of-order.md',
        entry({}, '## Change\n\nSomething.\n\n## Detect\n\nSomething.\n\n## Verify\n\nSomething.\n'),
        'the `##` sections are "Change", "Detect", "Verify"',
      ],
      'a link to the filtered page': [
        'links-guide-page.md',
        linking('../v7.x%20upgrade%20guide.mdx#some-section'),
        'goes to the v7 guide page',
      ],
      'a link to a `.md` outside the docs directory': [
        'links-outside-docs.md',
        linking('../../../README.md'),
        '`README.md`, which is outside the docs directory',
      ],
      'a link to a `_` file': [
        'links-partial.md',
        linking('../../_partial.md'),
        'which the docs plugin skips as a `_` or `.` file or directory',
      ],
      'a link to a `.` file': [
        'links-to-dotfile.md',
        linking('../../.notes.md'),
        `\`${path.join('docs', '.notes.md')}\`, which the docs plugin skips as a \`_\` or \`.\` file or directory`,
      ],
      'a link into a `.` directory': [
        'links-to-dot-directory.md',
        linking('../../.notes/page.md'),
        `\`${path.join('docs', '.notes', 'page.md')}\`, which the docs plugin skips as a \`_\` or \`.\` file or directory`,
      ],
      'a stray non-`.md` file': [
        'notes.txt',
        'Notes\n',
        'an upgrade guide directory holds only `<id>.md` entries and `_` or `.` files and directories',
      ],
      'an extensionless relative link': [
        'links-extensionless.md',
        linking('../../api-reference/form-props#onchange'),
        'the link `../../api-reference/form-props#onchange` goes elsewhere from a row of the v7 guide page',
      ],
      'a bare `#fragment` link': [
        'links-fragment.md',
        linking('#detect'),
        'the link `#detect` goes elsewhere from a row of the v7 guide page',
      ],
      'a relative image': [
        'links-image.md',
        entry({}, BODY.replace('## Verify\n\nSomething.', '## Verify\n\n![flow](img/flow.png)')),
        'the link `img/flow.png` goes elsewhere from a row of the v7 guide page',
      ],
      'a link to a draft': ['links-draft.md', linking('../../draft.md'), 'which is a draft'],
      'a link to a missing doc': ['links-missing.md', linking('../../missing.md'), "which doesn't exist"],
      'a malformed `%` escape': [
        'links-malformed.md',
        linking('bad%zz.md'),
        'the link `bad%zz.md` has a malformed `%` escape',
      ],
      'a bad `_anchors.json` target': [
        '_anchors.json',
        BAD_ANCHORS,
        '`old-section` maps to `gone`, which is not an entry',
      ],
      'an `_anchors.json` link to a heading its doc lacks': [
        '_anchors.json',
        BAD_ANCHORS,
        '`no-heading` maps to `../../intro.md#nowhere`, whose page has no heading with the anchor `#nowhere`',
      ],
      'an `_anchors.json` link to the filtered page': [
        '_anchors.json',
        BAD_ANCHORS,
        '`to-guide` maps to `../v7.x%20upgrade%20guide.mdx`, the v7 guide page itself',
      ],
      'an `_anchors.json` link to an entry file': [
        '_anchors.json',
        BAD_ANCHORS,
        "`to-entry-file` maps to `./all.md`, a file of the entries' directory; map to an entry by its id",
      ],
      'an `_anchors.json` link to a draft': [
        '_anchors.json',
        BAD_ANCHORS,
        '`to-draft` maps to `../../draft.md`, `docs/draft.md`, which is a draft',
      ],
      'an `_anchors.json` link with a malformed `%` escape': [
        '_anchors.json',
        BAD_ANCHORS,
        '`to-bad-escape` maps to `../../bad%zz.md`, which has a malformed `%` escape',
      ],
      'an `_anchors.json` mapping listing an entry twice': [
        '_anchors.json',
        BAD_ANCHORS,
        '`twice` lists an entry twice',
      ],
      'a changelog link to an anchor nothing maps': [
        'CHANGELOG.md:2',
        CHANGELOG,
        'the link `migration-guides/v7.x%20upgrade%20guide#gone-anchor` names neither an entry of v7 nor an `_anchors.json` key',
      ],
      "a changelog link to a page that isn't an entry's": [
        'CHANGELOG.md:3',
        CHANGELOG,
        'the link `migration-guides/v7/gone-entry` names no entry of v7',
      ],
      "a changelog link to a `.md` copy that isn't an entry's": [
        'CHANGELOG.md:7',
        CHANGELOG,
        'the link `migration-guides/v7/gone-copy.md` names no entry of v7',
      ],
      "a changelog link to an entry's page with an uppercase letter": [
        'CHANGELOG.md:7',
        CHANGELOG,
        'the link `migration-guides/v7/Unknown-key` names no entry of v7',
      ],
      'a changelog link that spells the page with spaces': [
        'CHANGELOG.md:4',
        CHANGELOG,
        'the link `migration-guides/v7.x upgrade guide#spaced-gone` names neither',
      ],
      "a changelog link to the page's `.md` file": [
        'CHANGELOG.md:5',
        CHANGELOG,
        'the link `migration-guides/v7.x%20upgrade%20guide.md#md-gone` names neither',
      ],
      "a changelog link to the page's `.mdx` file": [
        'CHANGELOG.md:5',
        CHANGELOG,
        'the link `migration-guides/v7.x%20upgrade%20guide.mdx#mdx-gone` names neither',
      ],
      'a changelog link to the page with a trailing slash': [
        'CHANGELOG.md:5',
        CHANGELOG,
        'the link `migration-guides/v7.x%20upgrade%20guide/#slash-gone` names neither',
      ],
      'a changelog link to the page with a query': [
        'CHANGELOG.md:5',
        CHANGELOG,
        'the link `migration-guides/v7.x%20upgrade%20guide?tab=1#query-gone` names neither',
      ],
      'a changelog link to the entries directory itself': [
        'CHANGELOG.md:6',
        CHANGELOG,
        'the link `migration-guides/v7/` names no entry of v7',
      ],
      'a changelog link right after a link into GitHub source': [
        'CHANGELOG.md:7',
        CHANGELOG,
        'the link `migration-guides/v7.x%20upgrade%20guide#after-source-gone` names neither',
      ],
      "a published package's README link to an anchor nothing maps": [
        path.join('packages', 'core', 'README.md:1'),
        README,
        'the link `migration-guides/v7.x%20upgrade%20guide#readme-gone` names neither',
      ],
      "a published package's source link to an anchor nothing maps": [
        path.join('packages', 'core', 'src', 'hooks', 'warn.ts:3'),
        WARNING,
        'the link `migration-guides/v7.x%20upgrade%20guide#gone-warning` names neither an entry of v7 nor an `_anchors.json` key',
      ],
      "a published package's source link a string ends empty without a concatenation": [
        path.join('packages', 'core', 'src', 'hooks', 'warn.ts:4'),
        WARNING,
        'the link `migration-guides/v7/` names no entry of v7',
      ],
      "a published package's source link to no entry, before a concatenation": [
        path.join('packages', 'core', 'src', 'hooks', 'warn.ts:5'),
        WARNING,
        'the link `migration-guides/v7/gone-warning` names no entry of v7',
      ],
    };
    /** @type {string} */
    let message;

    before(async () => {
      const paths = await site(
        // A repository file's problem is named `<path>:<line>`; the others are files of the entries' directory.
        Object.fromEntries(
          Object.values(problems)
            .filter(([name]) => !/:\d+$/.test(name))
            .map(([name, text]) => [name, text]),
        ),
        {
          '_partial.md': '# Partial\n',
          '.notes.md': '# Notes\n',
          '.notes/page.md': '# Notes\n',
          'draft.md': '---\ndraft: true\n---\n\n# Draft\n',
          'intro.md': '# Intro\n\n## Top\n',
        },
        {
          'CHANGELOG.md': CHANGELOG,
          'packages/core/src/hooks/warn.ts': WARNING,
          'packages/core/README.md': README,
          'packages/docs/README.md': README,
          'packages/docs/package.json': '{ "private": true }',
          'packages/docs/src/warn.ts': WARNING,
        },
      );
      // Beside the docs directory, not in it.
      await fs.writeFile(path.join(paths.siteDir, 'README.md'), '');
      message = await failure(load(paths));
    });

    it('lists every problem in one error', () => {
      assert.match(message, new RegExp(`^The upgrade guide has ${Object.keys(problems).length} problems:\n`));
      assert.equal(message.split('\n  - ').length - 1, Object.keys(problems).length);
    });

    for (const [rule, [name, , expected]] of Object.entries(problems)) {
      it(`reports ${rule}`, () => {
        const line = message.split('\n').find((candidate) => candidate.includes(name) && candidate.includes(expected));
        assert.ok(line, `no problem for ${name} says ${JSON.stringify(expected)} in:\n${message}`);
      });
    }
  });

  it('fails on a directory named like an entry', async () => {
    const message = await failure(load(await site({ 'first-change.md': entry(), 'moved.md/notes.md': entry() })));
    assert.match(message, /migration-guides\/v7\/moved\.md: an upgrade guide directory holds only/);
  });

  it('fails on a version directory with no entries', async () => {
    const message = await failure(load(await site({ '_anchors.json': '{}', '.DS_Store': '' })));
    assert.match(message, /migration-guides\/v7: holds no entries; the v7 guide page needs at least one `<id>\.md`\./);
  });

  it("fails on a frozen docs version's copy of a guide, but not on an older single-page guide", async () => {
    const frozen = 'versioned_docs/version-7.0.0/migration-guides';
    const message = await failure(
      load(
        await site(
          { 'a-change.md': entry() },
          {},
          {
            [`${frozen}/v6.x upgrade guide.md`]: '# v6\n',
            [`${frozen}/v7.x upgrade guide.mdx`]: '# Upgrade\n',
            [`${frozen}/v7/a-change.md`]: entry(),
          },
        ),
      ),
    );
    assert.match(message, /^The upgrade guide has 2 problems:/);
    assert.match(message, /version-7\.0\.0\/migration-guides\/v7: a frozen docs version holds no upgrade guide/);
    assert.match(message, /version-7\.0\.0\/migration-guides\/v7\.x upgrade guide\.mdx: a frozen docs version/);
  });
});

describe('headingIds', () => {
  it("gives each heading outside code and frontmatter Docusaurus's anchor", () => {
    assert.deepEqual(
      headingIds(
        [
          '---',
          '# a YAML comment',
          '---',
          '# Intro',
          '## Repeat',
          '## Repeat',
          '## [Linked](other.md) text',
          '## Foo & `bar`',
          '## Mine {#my-id}',
          '```md',
          '## In code',
          '```',
        ].join('\n'),
      ),
      ['intro', 'repeat', 'repeat-1', 'linked-text', 'foo--bar', 'my-id'],
    );
  });
});

describe('resolveVersions', () => {
  it('fails on an `_anchors.json` doc link the docs plugin made no page of', async () => {
    const content = await load(await site({ 'a-change.md': entry() }));
    content[0].pageAnchors = { gone: { source: '@site/docs/gone.md', hash: '' } };
    const permalinks = new Map([
      ['@site/docs/migration-guides/v7/a-change.md', '/migration-guides/v7/a-change'],
      ['@site/docs/migration-guides/v7.x upgrade guide.mdx', '/migration-guides/v7.x upgrade guide'],
    ]);
    assert.throws(
      () => resolveVersions(content, permalinks),
      /made no page of @site\/docs\/gone\.md, which `_anchors\.json` maps #gone to/,
    );
  });
});

describe('the page data', () => {
  it("carries each entry's facts in heading order and resolves the anchors that go to other docs", async () => {
    const { siteDir } = await site(
      {
        'first-change.md': entry({ related: '[second-change]', affects: '[data, setup]' }),
        'second-change.md': entry({ affects: '[setup]' }),
        'third-change.md': entry({ affects: '[setup]', deprecated: 'true' }),
        '_anchors.json': JSON.stringify({ 'old-section': 'second-change', feature: '../../intro.md#the-feature' }),
      },
      { 'intro.md': '# Intro\n\n## The feature\n' },
    );
    const plugin = await upgradeGuidePlugin(
      /** @type {any} */ ({
        siteDir,
        baseUrl: '/',
        siteConfig: { url: 'https://example.com' },
      }),
    );
    const content = /** @type {any} */ (await plugin.loadContent?.());
    const sources = [
      '@site/docs/intro.md',
      '@site/docs/migration-guides/v7.x upgrade guide.mdx',
      ...content[0].entries.map((/** @type {{ source: string }} */ { source }) => source),
    ];
    /** @type {Record<string, any>} */
    const created = {};
    await plugin.allContentLoaded?.(
      /** @type {any} */ ({
        allContent: {
          'rjsf-upgrade-guide': { default: content },
          'docusaurus-plugin-content-docs': {
            default: {
              loadedVersions: [
                {
                  docs: sources.map((source) => ({
                    source,
                    permalink: source.replace(/^@site\/docs/, '').replace(/\.mdx?$/, ''),
                  })),
                },
              ],
            },
          },
        },
        actions: {
          createData: async (/** @type {string} */ name, /** @type {string} */ data) => {
            created[name] = JSON.parse(data);
          },
        },
      }),
    );
    const guide = created['v7.json'];
    assert.deepEqual(
      guide.entries.map(
        (/** @type {{ id: string; affects: string[]; deprecated: boolean; related: string[] }} */ entry) => [
          entry.id,
          entry.affects,
          entry.deprecated,
          entry.related,
        ],
      ),
      [
        ['second-change', ['setup'], false, []],
        ['third-change', ['setup'], true, []],
        ['first-change', ['data', 'setup'], false, ['second-change']],
      ],
    );
    assert.deepEqual(guide.anchors, { 'old-section': ['second-change'] });
    assert.deepEqual(guide.pageAnchors, { feature: '/intro#the-feature' });
  });
});
