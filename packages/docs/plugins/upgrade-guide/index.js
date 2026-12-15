// @ts-check
// Upgrade guides as one Markdown entry per action a reader takes: `docs/migration-guides/v<N>/<id>.md`. The plugin
// validates every entry and every link the repository's `CHANGELOG.md` and its published packages' READMEs and
// sources make into the guide (failing the build on any problem), writes each version's entries' frontmatter and the
// vocabulary to `v<N>.json` in its generated data directory for the filtered page (`v<N>.x upgrade guide.mdx`, which
// renders src/components/UpgradeGuide), and writes agent-readable copies beside the entries after the build. The page
// imports that file lazily, so it ships only with the page; global data would put it in every page's bundle. An
// entry's body loads only when its row opens. An entry's own page names its `warning` IDs and its `codemod` transform
// and lists its `related` entries through the swizzled src/theme/DocItem/Footer, which takes their titles from the docs
// plugin's version metadata.

const path = require('node:path');

const { DEFAULT_PARSE_FRONT_MATTER } = require('@docusaurus/utils');

const { loadVersions, publishedPackageDirs } = require('./entries.js');
const { GUIDES_DIR } = require('./layout.js');
const { writeOutputs } = require('./outputs.js');
const { permalinksFromAllContent, permalinksFromPlugins, resolveVersions } = require('./resolve.js');
const { EVERY_USER_USE, SCHEMA, USES } = require('./vocabulary.js');

/** @typedef {import('./entries.js').Version[]} Content */

const NAME = 'rjsf-upgrade-guide';

/**
 * @param {import('@docusaurus/types').LoadContext} context
 * @returns {Promise<import('@docusaurus/types').Plugin<Content>>}
 */
async function upgradeGuidePlugin(context) {
  const { siteDir, siteConfig, baseUrl } = context;
  const docsDir = path.join(siteDir, 'docs');
  // The site is packages/docs; the changelog and the packages are at the repository's root.
  const repoDir = path.resolve(siteDir, '..', '..');
  // Only the published packages' files hold links the build checks, so a private package's edits, such as this
  // site's own components, reload nothing here. Publishing a package takes a dev server restart to watch it.
  const publishedDirs = await publishedPackageDirs(repoDir);

  return {
    name: NAME,

    getPathsToWatch() {
      return [
        path.join(docsDir, GUIDES_DIR, 'v*', '*'),
        path.join(docsDir, GUIDES_DIR, 'v*.x upgrade guide.mdx'),
        path.join(siteDir, 'versioned_docs', '*', GUIDES_DIR, '**'),
        path.join(repoDir, 'CHANGELOG.md'),
        path.join(repoDir, 'packages', '*', 'package.json'),
        ...publishedDirs.flatMap((dir) => [
          path.join(repoDir, dir, 'README.md'),
          path.join(repoDir, dir, 'src', '**', '*'),
        ]),
      ];
    },

    // Docusaurus's own front matter parser rather than the site's, which adds `displayed_sidebar` to every entry (see
    // sidebar.js): the plugin checks the fields an entry's file declares.
    loadContent() {
      return loadVersions(siteDir, docsDir, DEFAULT_PARSE_FRONT_MATTER, repoDir);
    },

    // allContentLoaded rather than contentLoaded: the permalinks come from the docs plugin's content.
    async allContentLoaded({ allContent, actions }) {
      const content = /** @type {Content} */ (allContent[NAME]?.default);
      const versions = resolveVersions(content, permalinksFromAllContent(allContent));
      for (const version of versions) {
        await actions.createData(
          `${version.name}.json`,
          JSON.stringify({
            uses: USES,
            everyUserUse: EVERY_USER_USE,
            schema: SCHEMA,
            packages: version.packages,
            entries: version.entries.map(
              ({
                id,
                title,
                description,
                packages,
                uses,
                schema,
                affects,
                deprecated,
                related,
                warning,
                codemod,
                permalink,
              }) => ({
                id,
                title,
                description,
                packages,
                uses,
                schema,
                affects,
                deprecated,
                related,
                warning,
                codemod,
                permalink,
              }),
            ),
            anchors: version.anchors,
            pageAnchors: version.pageAnchors,
            llmsTxt: `${version.route}llms.txt`,
            combined: Object.fromEntries(version.combined.map(({ key, path: file }) => [key, file])),
          }),
        );
      }
    },

    async postBuild({ content, plugins, outDir }) {
      const permalinks = permalinksFromPlugins(plugins);
      await writeOutputs(resolveVersions(content, permalinks), outDir, {
        siteUrl: siteConfig.url,
        baseUrl,
        permalinks,
      });
    },
  };
}

module.exports = upgradeGuidePlugin;
