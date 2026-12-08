// @ts-check
// The agent-readable copies of a version's guide, written beside its pages: `llms.txt`, `<id>.md` per entry, and the
// combined `all.md` and `<package>.md` files.

const fs = require('node:fs/promises');
const path = require('node:path');

const { linkKind, localMarkdownFile } = require('./entries.js');
const { andList, codeList, codes, demoteHeadings, mapLinks } = require('./markdown.js');
const { appliesToPackage } = require('./resolve.js');
const { AFFECTS, ALWAYS_PACKAGES, EVERY_USER_USE, SCHEMA, USES, byHeading } = require('./vocabulary.js');

/** How a reader or agent decides from its frontmatter whether an entry applies. */
const APPLIES_RULE = `First list the \`uses\` and \`schema\` values your project doesn't have, leaving out any you can't rule out. An entry applies to you unless one of these holds: your package.json has none of its \`packages\` (\`*\` is every \`@rjsf/*\` package, and every user has ${andList(
  codes(ALWAYS_PACKAGES.filter((id) => id !== '*')),
)}); it doesn't list \`${EVERY_USER_USE}\` (every user) and every one of its \`uses\` is on your list; or it lists \`schema\` values and every one of them is on your list (an empty \`schema\`, shown as \`any\`, never rules an entry out). The filtered page applies the same rule: everything in its filter bar starts selected, and deselecting a use or schema feature puts it on that list.`;

/** Where the sections come from and the order to work through them. */
const ORDER_RULE =
  'Work through the sections in order. Each entry is listed under the heading of its first `affects` value, or under Deprecations when it has `deprecated: true`.';

const CODEMOD_RULE =
  "An entry the codemod rewrites or reports has `codemod`, the name of the transform that does it; the codemod, `@rjsf/codemod`, isn't published yet.";

/**
 * @typedef {import('./resolve.js').ResolvedVersion} ResolvedVersion
 * @typedef {import('./resolve.js').ResolvedEntry} ResolvedEntry
 * @typedef {import('./resolve.js').Permalinks} Permalinks
 * @typedef {{ siteUrl: string; baseUrl: string; permalinks: Permalinks }} Site
 */

/**
 * Every file the build writes for `versions`, `dir` being its directory relative to the build's output directory.
 *
 * @param {ResolvedVersion[]} versions
 * @param {Site} site
 * @returns {{ dir: string; name: string; text: string }[]}
 */
function renderOutputs(versions, site) {
  return versions.flatMap((version) => {
    const dir = decodeURI(version.route.slice(site.baseUrl.length));
    return [
      { dir, name: 'llms.txt', text: renderLlmsTxt(version, site) },
      ...version.entries.map((entry) => ({ dir, name: `${entry.id}.md`, text: renderEntry(entry, version, site) })),
      ...version.combined.map(({ key, packageId }) => {
        const entries = packageId
          ? version.entries.filter((entry) => appliesToPackage(entry, packageId))
          : version.entries;
        return { dir, name: `${key}.md`, text: renderCombined(version, packageId, entries, site) };
      }),
    ];
  });
}

/**
 * @param {ResolvedVersion[]} versions
 * @param {string} outDir
 * @param {Site} site
 */
async function writeOutputs(versions, outDir, site) {
  const files = renderOutputs(versions, site);
  for (const dir of new Set(files.map((file) => file.dir))) {
    await fs.mkdir(path.join(outDir, dir), { recursive: true });
  }
  for (const { dir, name, text } of files) {
    await fs.writeFile(path.join(outDir, dir, name), text);
  }
}

/**
 * @param {ResolvedVersion} version
 * @param {Site} site
 */
function renderLlmsTxt(version, site) {
  const lines = [
    `# react-jsonschema-form ${version.name} upgrade guide`,
    '',
    `> Every breaking change in react-jsonschema-form ${version.name}, one Markdown entry per action to take. ${APPLIES_RULE} ${ORDER_RULE}`,
    '',
    `Each entry's frontmatter has \`packages\`, \`uses\`, \`schema\` (left out or empty, shown as \`any\` below, when the change doesn't depend on your schema), \`affects\` (what the change touches in your app, most important first) and, for something that still works in ${version.name} and goes in a later major version, \`deprecated: true\`. An entry whose v6 code RJSF can recognize at run time has \`warning\`, the IDs of the console warnings it logs; \`setWarningOptions({ throwOn: ['migration'] })\` from \`@rjsf/utils\`, called in a test setup file or a development entry point, makes each of them throw an \`RJSFWarningError\` with that \`id\`. ${CODEMOD_RULE} Its body has a \`## Detect\` section (what to search your code for), \`## Change\` (what to do) and \`## Verify\` (what passing looks like). People filter the same entries at ${absolute(site, version.page)}.`,
    '',
    'The `uses` values:',
    '',
    ...USES.map(({ id, detect }) => `- \`${id}\`: ${detect}`),
    '',
    'The `schema` values:',
    '',
    ...SCHEMA.map(({ id, detect }) => `- \`${id}\`: ${detect}`),
    '',
    'The `affects` values, in the order of their sections:',
    '',
    ...AFFECTS.map(({ id, heading, line }) => `- \`${id}\`: ${heading}. ${line}`),
    '',
    '## Combined files',
    '',
    ...version.combined.map(
      ({ label, path: file, packageId }) =>
        `- [${label}](${absolute(site, file)}): ${
          packageId
            ? `every entry for a user of \`${packageId}\`, under the same headings`
            : 'every entry of every package, under the same headings'
        }`,
    ),
  ];
  for (const { heading, entries } of byHeading(version.entries)) {
    lines.push(
      '',
      `## ${heading.heading}`,
      '',
      heading.line,
      '',
      ...entries.map((entry) => llmsTxtLine(entry, version, site)),
    );
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The frontmatter facts listed for each entry in `llms.txt` and the combined files.
 *
 * @param {ResolvedEntry} entry
 */
function facts(entry) {
  return [
    `packages: ${codeList(entry.packages)}`,
    `uses: ${codeList(entry.uses)}`,
    `schema: ${schemaList(entry.schema)}`,
    `affects: ${codeList(entry.affects)}`,
    ...(entry.deprecated ? ['deprecated: `true`'] : []),
    ...(entry.warning.length ? [`warning: ${codeList(entry.warning)}`] : []),
    ...(entry.codemod ? [`codemod: \`${entry.codemod}\``] : []),
  ];
}

/**
 * @param {ResolvedEntry} entry
 * @param {ResolvedVersion} version
 * @param {Site} site
 */
function llmsTxtLine(entry, version, site) {
  return `- [${entry.title}](${entryMarkdownUrl(entry.id, version, site)}): ${facts(entry).join('; ')}. ${entry.description}`;
}

/**
 * @param {ResolvedEntry} entry
 * @param {ResolvedVersion} version
 * @param {Site} site
 */
function renderEntry(entry, version, site) {
  return `---\n${entry.frontMatter}\n---\n${rewriteLinks(entry, version, site)}`;
}

/**
 * @param {ResolvedVersion} version
 * @param {string | undefined} packageId
 * @param {ResolvedEntry[]} entries
 * @param {Site} site
 */
function renderCombined(version, packageId, entries, site) {
  const count = `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`;
  const lines = packageId
    ? [
        `# react-jsonschema-form ${version.name} upgrade guide for ${packageId}`,
        '',
        `> Every ${version.name} breaking change that applies to a user of \`${packageId}\`: the entries for \`${packageId}\` and for ${andList(codes(ALWAYS_PACKAGES))}. ${count}.`,
      ]
    : [
        `# react-jsonschema-form ${version.name} upgrade guide, every entry`,
        '',
        `> Every ${version.name} breaking change of every package. ${count}.`,
      ];
  lines.push(
    '',
    `${APPLIES_RULE} ${ORDER_RULE} ${CODEMOD_RULE} The index of every entry and combined file is ${absolute(site, `${version.route}llms.txt`)}.`,
  );
  for (const { heading, entries: listed } of byHeading(entries)) {
    lines.push('', `## ${heading.heading}`, '', heading.line);
    for (const entry of listed) {
      const lists = [
        ...facts(entry).map((fact) => `- ${fact}`),
        ...(entry.related.length > 0
          ? [`- related: ${entry.related.map((id) => `[${id}](${entryMarkdownUrl(id, version, site)})`).join(', ')}`]
          : []),
        `- source: ${entryMarkdownUrl(entry.id, version, site)}`,
      ];
      lines.push(
        '',
        `### ${entry.title}`,
        '',
        ...lists,
        '',
        entry.description,
        '',
        demoteHeadings(rewriteLinks(entry, version, site), 2).trim(),
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Makes every relative link in an entry's body absolute: a link to another entry goes to its `.md` copy, a link to any
 * other doc to that doc's page.
 *
 * @param {ResolvedEntry} entry
 * @param {ResolvedVersion} version
 * @param {Site} site
 */
function rewriteLinks(entry, version, site) {
  return mapLinks(entry.body, (destination) => {
    const file = localMarkdownFile(destination);
    if (file === null) {
      throw new Error(`${entry.source}: the link \`${destination}\` has a malformed \`%\` escape.`);
    }
    if (file === undefined) {
      switch (linkKind(destination)) {
        case 'site':
          return absolute(site, `${site.baseUrl}${destination.slice(1)}`);
        case 'relative':
          return new URL(destination, absolute(site, entry.permalink)).href;
        default:
          return destination;
      }
    }
    const suffixStart = destination.search(/[?#]/);
    const suffix = suffixStart === -1 ? '' : destination.slice(suffixStart);
    const source = path.posix.join(version.sourceDir, file);
    if (path.posix.dirname(source) === version.sourceDir && version.entries.some(({ source: s }) => s === source)) {
      return `${entryMarkdownUrl(path.posix.basename(source, '.md'), version, site)}${suffix}`;
    }
    const permalink = site.permalinks.get(source);
    if (permalink === undefined) {
      throw new Error(`${entry.source}: the link \`${destination}\` names ${source}, which has no page.`);
    }
    return `${absolute(site, permalink)}${suffix}`;
  });
}

/**
 * @param {string} id
 * @param {ResolvedVersion} version
 * @param {Site} site
 */
function entryMarkdownUrl(id, version, site) {
  return absolute(site, `${version.route}${id}.md`);
}

/**
 * The absolute URL of `sitePath`, escaping what a URL can't hold and keeping the `%` escapes it already has, so a
 * link written as `/docs/v6.x%20upgrade%20guide` or `/docs/a%3Fb` stays as written.
 *
 * @param {Site} site
 * @param {string} sitePath a path from the site root, base URL included
 */
function absolute(site, sitePath) {
  return `${site.siteUrl.replace(/\/$/, '')}${encodeURI(sitePath).replace(/%25(?=[0-9A-Fa-f]{2})/g, '%')}`;
}

/**
 * An entry's `schema`, with `any` for an entry that doesn't depend on the schema.
 *
 * @param {string[]} values
 */
function schemaList(values) {
  return values.length > 0 ? codeList(values) : '`any`';
}

module.exports = { renderOutputs, writeOutputs };
