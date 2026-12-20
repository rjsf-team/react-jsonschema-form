// @ts-check
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { after, before, describe, it } = require('node:test');

const { DEFAULT_PARSE_FRONT_MATTER: parseFrontMatter } = require('@docusaurus/utils');

const { loadVersions } = require('./entries.js');
const { renderOutputs } = require('./outputs.js');
const { resolveVersions } = require('./resolve.js');
const { HEADINGS, byHeading, headingNumber } = require('./vocabulary.js');

const BODY = '## Detect\n\nSomething.\n\n## Change\n\n### A step\n\nSomething.\n\n## Verify\n\nSomething.\n';

/**
 * @param {Record<string, string>} fields frontmatter values as YAML
 * @param {string} [body]
 */
function entry(fields, body = BODY) {
  const lines = Object.entries({
    title: 'A change',
    description: 'What changed.',
    packages: "['@rjsf/core']",
    uses: '[form]',
    affects: '[code]',
    ...fields,
  }).map(([key, value]) => `${key}: ${value}`);
  return `---\n${lines.join('\n')}\n---\n\n${body}`;
}

describe('byHeading', () => {
  it('groups by the first `affects` value in heading order, deprecated entries second, skipping empty headings', () => {
    const entries = [
      { id: 'old-prop', affects: ['setup'], deprecated: true },
      { id: 'defaults', affects: ['data', 'setup'], deprecated: false },
      { id: 'esm', affects: ['setup', 'code'], deprecated: false },
      { id: 'peer', affects: ['setup'], deprecated: false },
    ];
    assert.deepEqual(
      byHeading(entries).map(({ heading, entries: listed }) => [heading.id, listed.map(({ id }) => id)]),
      [
        ['setup', ['esm', 'peer']],
        ['deprecated', ['old-prop']],
        ['data', ['defaults']],
      ],
    );
  });
});

describe('headingNumber', () => {
  it('numbers the `affects` headings in order and leaves Deprecations, listed second, unnumbered', () => {
    assert.deepEqual(HEADINGS.map(headingNumber), [1, undefined, 2, 3, 4, 5]);
  });
});

describe('renderOutputs', () => {
  /** @type {string} */
  let siteDir;
  /** @type {Map<string, string>} */
  let files;

  before(async () => {
    siteDir = await fs.mkdtemp(path.join(os.tmpdir(), 'upgrade-guide-outputs-'));
    const docsDir = path.join(siteDir, 'docs');
    const sources = {
      'migration-guides/v7.x upgrade guide.mdx': '# Upgrade\n',
      'migration-guides/v7/data-change.md': entry({ affects: '[data, code]', related: '[mui-change]' }),
      'migration-guides/v7/setup-change.md': entry(
        { affects: '[setup]', schema: '[arrays]' },
        BODY.replace(
          '## Verify\n\nSomething.',
          '## Verify\n\nSee [the v6 guide](/docs/migration-guides/v6.x%20upgrade%20guide) and [a query](/docs/a%3Fb).',
        ),
      ),
      'migration-guides/v7/old-prop.md': entry({
        affects: '[setup]',
        deprecated: 'true',
        warning: '[form-data-both-seeds]',
        codemod: 'form-props',
      }),
      'migration-guides/v7/mui-change.md': entry({ packages: "['@rjsf/mui']", affects: '[appearance]' }),
    };
    for (const [name, text] of Object.entries(sources)) {
      await fs.mkdir(path.dirname(path.join(docsDir, name)), { recursive: true });
      await fs.writeFile(path.join(docsDir, name), text);
    }
    const permalinks = new Map(
      Object.keys(sources).map((name) => [`@site/docs/${name}`, `/docs/${name.replace(/\.mdx?$/, '')}`]),
    );
    const versions = resolveVersions(await loadVersions(siteDir, docsDir, parseFrontMatter, siteDir), permalinks);
    files = new Map(
      renderOutputs(versions, { siteUrl: 'https://example.com/', baseUrl: '/', permalinks }).map(
        ({ dir, name, text }) => [path.posix.join(dir, name), text],
      ),
    );
  });

  after(() => fs.rm(siteDir, { recursive: true, force: true }));

  it('writes llms.txt, a copy of each entry and the combined files beside the entries', () => {
    const dir = 'docs/migration-guides/v7';
    for (const name of [
      'llms.txt',
      'data-change.md',
      'setup-change.md',
      'old-prop.md',
      'mui-change.md',
      'all.md',
      'mui.md',
    ]) {
      assert.ok(files.has(`${dir}/${name}`), `no ${dir}/${name} in ${[...files.keys()].join(', ')}`);
    }
  });

  it('keeps the escapes of a site-root link already written with them', () => {
    const copy = /** @type {string} */ (files.get('docs/migration-guides/v7/setup-change.md'));
    assert.match(copy, /\[the v6 guide\]\(https:\/\/example\.com\/docs\/migration-guides\/v6\.x%20upgrade%20guide\)/);
    assert.match(copy, /\[a query\]\(https:\/\/example\.com\/docs\/a%3Fb\)/);
  });

  it("lists every entry under its first `affects` value's heading, deprecated ones under Deprecations after Installation and build", () => {
    const all = /** @type {string} */ (files.get('docs/migration-guides/v7/all.md'));
    assert.deepEqual(
      [...all.matchAll(/^##{1,2} (.+)$/gm)].map(([, heading]) => heading),
      [
        'Installation and build',
        'A change',
        'Deprecations',
        'A change',
        'Form data',
        'A change',
        'Markup and styles',
        'A change',
      ],
    );
    assert.ok(
      all.indexOf('source: https://example.com/docs/migration-guides/v7/setup-change.md') <
        all.indexOf('source: https://example.com/docs/migration-guides/v7/data-change.md'),
    );
  });

  it('gives each entry its facts, related links and source, and demotes its sections', () => {
    const all = /** @type {string} */ (files.get('docs/migration-guides/v7/all.md'));
    assert.match(
      all,
      /\n- packages: `@rjsf\/core`\n- uses: `form`\n- schema: `any`\n- affects: `data`, `code`\n- related: \[mui-change\]\(https:\/\/example\.com\/docs\/migration-guides\/v7\/mui-change\.md\)\n- source: https:\/\/example\.com\/docs\/migration-guides\/v7\/data-change\.md\n/,
    );
    assert.match(
      all,
      /\n- affects: `setup`\n- deprecated: `true`\n- warning: `form-data-both-seeds`\n- codemod: `form-props`\n/,
    );
    assert.match(all, /\n#### Detect\n[\s\S]*\n##### A step\n/);
  });

  it('puts each entry in llms.txt under its heading with its facts', () => {
    const llms = /** @type {string} */ (files.get('docs/migration-guides/v7/llms.txt'));
    assert.match(
      llms,
      /\n## Installation and build\n\n.+\n\n- \[A change\]\(https:\/\/example\.com\/docs\/migration-guides\/v7\/setup-change\.md\): packages: `@rjsf\/core`; uses: `form`; schema: `arrays`; affects: `setup`\. What changed\.\n/,
    );
    assert.match(
      llms,
      /\n## Deprecations\n\n.+\n\n- \[A change\]\([^)]+old-prop\.md\): .*deprecated: `true`; warning: `form-data-both-seeds`; codemod: `form-props`\. What changed\.\n/,
    );
  });

  it('tells agents in llms.txt and the combined files what an entry’s `codemod` key names', () => {
    for (const name of ['llms.txt', 'all.md', 'mui.md']) {
      const text = /** @type {string} */ (files.get(`docs/migration-guides/v7/${name}`));
      assert.match(
        text,
        /An entry the codemod rewrites or reports has `codemod`, the name of the transform that does it\. Run it with `npx @rjsf\/codemod@next v7 src\/`, adding `--css`.* `flag` only lists the code it finds/,
        name,
      );
    }
  });

  it('tells agents in llms.txt and the combined files that the entries start from the latest 6.x', () => {
    for (const name of ['llms.txt', 'all.md', 'mui.md']) {
      const text = /** @type {string} */ (files.get(`docs/migration-guides/v7/${name}`));
      assert.match(text, /The entries start from the latest 6\.x release, so upgrade to that first/, name);
    }
  });

  it('tells agents in llms.txt and the combined files to rule entries out by what the project lacks', () => {
    for (const name of ['llms.txt', 'all.md', 'mui.md']) {
      const text = /** @type {string} */ (files.get(`docs/migration-guides/v7/${name}`));
      assert.match(text, /First list the `uses` and `schema` values your project doesn't have/, name);
      assert.match(text, /it doesn't list `form` \(every user\) and every one of its `uses` is on your list/, name);
    }
  });

  it("leaves a theme's entries out of another package's file but keeps every user's", () => {
    const mui = /** @type {string} */ (files.get('docs/migration-guides/v7/mui.md'));
    const antd = /** @type {string} */ (files.get('docs/migration-guides/v7/antd.md'));
    assert.match(mui, /source: [^\n]+mui-change\.md/);
    assert.doesNotMatch(antd, /source: [^\n]+mui-change\.md/);
    assert.match(antd, /source: [^\n]+setup-change\.md/);
  });
});
