// @ts-check
// The single list of values an upgrade guide entry's frontmatter may use. The plugin validates entries against it and
// writes it to the filtered page's data, so adding a value here is the whole change.

/**
 * @typedef {{ id: string; label: string; detect: string; chip?: string }} Use
 * `chip` marks a customization use: the filtered page shows it as a chip with this label in its filter bar, and every
 * other use as a checkbox under "More filters". Every chip and checkbox starts selected.
 * @typedef {{ id: string; label: string; detect: string }} SchemaFeature
 * @typedef {{ id: string; heading: string; line: string }} Heading
 * A section of the guide: `heading` is its title and `line` the sentence under it. An `affects` value is one, listing
 * the entries whose first `affects` value it is.
 * @typedef {'always' | 'theme' | 'validator' | 'other'} PackageGroup
 * @typedef {{ id: string; group: PackageGroup; removedIn?: number }} PackageDefinition
 * @typedef {{ id: string; short: string; group: PackageGroup; removed: boolean }} Package
 */

/** Every user renders a form, so an entry with this use applies whatever else the reader's code does. */
const EVERY_USER_USE = 'form';

/** @type {Use[]} */
const USES = [
  { id: EVERY_USER_USE, label: 'Renders a form', detect: 'Your code renders `<Form>` (every user).' },
  { id: 'typescript', label: 'TypeScript', detect: 'Your code is TypeScript.' },
  { id: 'ui-schema', label: 'uiSchema', detect: 'Your code uses `ui:` keys or a `uiSchema`.' },
  {
    id: 'form-props',
    label: 'Less common Form props',
    detect:
      'Your code passes a less common `Form` prop such as `customMergeAllOf`, `defaultFormStateBehavior`, `nameGenerator`, `extraErrors`, `transformErrors`, `noValidate`, `liveValidate`, an `onChange` that reads the event or an `onSubmit` that returns a promise, or reads native form data (`FormData`, input `name`s).',
  },
  { id: 'form-ref', label: 'Form ref', detect: 'Your code holds a ref to `Form` or calls `FormRef` methods.' },
  {
    id: 'custom-widgets',
    label: 'Custom widgets',
    chip: 'Widgets',
    detect: 'Your code passes `widgets=` or sets `ui:widget` to a component.',
  },
  {
    id: 'custom-templates',
    label: 'Custom templates',
    chip: 'Templates',
    detect: 'Your code passes `templates=` or sets a `ui:*Template`.',
  },
  {
    id: 'custom-fields',
    label: 'Custom fields',
    chip: 'Fields',
    detect: 'Your code passes `fields=` or sets `ui:field`.',
  },
  {
    id: 'custom-theme',
    label: 'Custom theme',
    chip: 'Theme',
    detect: 'Your code calls `withTheme` or builds a `ThemeProps`.',
  },
  {
    id: 'custom-validator',
    label: 'Custom validator',
    chip: 'Validator',
    detect: 'Your code calls `customizeValidator`, uses a precompiled validator, or implements `ValidatorType`.',
  },
  {
    id: 'utils-api',
    label: 'Utils functions',
    detect: 'Your code imports functions (not only types) from `@rjsf/utils`.',
  },
  {
    id: 'markup',
    label: 'Markup',
    detect: "Your code has CSS or tests that select RJSF's DOM, classes or ids, or snapshots of it.",
  },
  {
    id: 'tooling',
    label: 'Build and test tooling',
    detect: 'Your build, bundler, test runner, CDN or Node setup loads RJSF packages.',
  },
];

/**
 * What an entry's `schema` may name: an entry with any of these applies only to readers whose schemas use one of them.
 *
 * @type {SchemaFeature[]}
 */
const SCHEMA = [
  {
    id: 'any-of-one-of',
    label: 'anyOf / oneOf',
    detect: 'Your schema has `anyOf` or `oneOf`, including `dependencies` with `oneOf`.',
  },
  {
    id: 'refs',
    label: 'References',
    detect: 'Your schema has `$ref`, `$defs` or `definitions`, `$id`, `$anchor`, or recursion.',
  },
  {
    id: 'defaults',
    label: 'Defaults',
    detect:
      'Your schema has `default`, `allOf`, `dependencies`, `dependentRequired`, `dependentSchemas`, `if`/`then`/`else`, or a `const` used as a default.',
  },
  {
    id: 'additional-properties',
    label: 'Additional properties',
    detect: 'Your schema has `additionalProperties`, `patternProperties` or `propertyNames`.',
  },
  {
    id: 'arrays',
    label: 'Arrays',
    detect: 'Your schema has an `array` with `items`, a tuple, `minItems` or `uniqueItems`.',
  },
  { id: 'numbers', label: 'Numbers', detect: 'Your schema has a `number` or `integer` field.' },
  { id: 'dates', label: 'Dates and times', detect: 'Your schema has `format: date`, `date-time` or `time`.' },
  {
    id: 'enums',
    label: 'Enums and booleans',
    detect: 'Your schema has `enum`, `const`, boolean fields, or constant `anyOf`/`oneOf` options.',
  },
  { id: 'type-lists', label: 'Type lists', detect: 'Your schema has `type` as a list, or a field with no `type`.' },
];

/**
 * What a change touches in the reader's app, in the order the guide lists their headings.
 *
 * @type {Heading[]}
 */
const AFFECTS = [
  {
    id: 'setup',
    heading: 'Installation and build',
    line: 'Update dependencies, peer versions, Node and React, and any CSS or subpath imports.',
  },
  {
    id: 'code',
    heading: 'Code and APIs',
    line: 'Fix the imports, props, options and signatures your code uses, and update custom widgets, templates and fields.',
  },
  {
    id: 'data',
    heading: 'Form data',
    line: 'Check the defaults, the anyOf/oneOf option picked, and the data and errors your form now submits and validates.',
  },
  {
    id: 'appearance',
    heading: 'Markup and styles',
    line: 'Update CSS rules, selectors and DOM snapshots that rely on class names, elements or nesting.',
  },
  {
    id: 'experience',
    heading: 'Localization and accessibility',
    line: 'Recheck label and button text, accessible names, focus, keyboard use and when errors appear.',
  },
];

/**
 * The heading a `deprecated: true` entry is listed under instead of its `affects` heading, right after the first.
 *
 * @type {Heading}
 */
const DEPRECATIONS = {
  id: 'deprecated',
  heading: 'Deprecations',
  line: 'Still works in this version; goes in a later major version.',
};

/** Every heading in list order: Installation and build, then Deprecations, then the other `affects` headings. */
const HEADINGS = [AFFECTS[0], DEPRECATIONS, ...AFFECTS.slice(1)];

/**
 * A heading's number on the filtered page: its place among the `affects` headings, so Deprecations, which has none,
 * leaves no gap.
 *
 * @param {Heading} heading
 * @returns {number | undefined}
 */
function headingNumber(heading) {
  const index = AFFECTS.indexOf(heading);
  return index === -1 ? undefined : index + 1;
}

/**
 * The id of the heading an entry is listed under: Deprecations for a deprecated entry, else its first `affects` value.
 *
 * @param {{ affects: string[]; deprecated: boolean }} entry
 */
function headingId(entry) {
  return entry.deprecated ? DEPRECATIONS.id : entry.affects[0];
}

/**
 * The headings that list at least one of `entries`, in order, each with its entries in their order.
 *
 * @template {{ affects: string[]; deprecated: boolean }} E
 * @param {E[]} entries
 * @returns {{ heading: Heading; entries: E[] }[]}
 */
function byHeading(entries) {
  return HEADINGS.map((heading) => ({
    heading,
    entries: entries.filter((entry) => headingId(entry) === heading.id),
  })).filter((group) => group.entries.length > 0);
}

/**
 * `*` stands for every `@rjsf/*` package. Every user has `@rjsf/core` and `@rjsf/utils`, so an entry every user meets
 * lists `@rjsf/core`.
 *
 * @type {PackageDefinition[]}
 */
const PACKAGES = [
  { id: '*', group: 'always' },
  { id: '@rjsf/core', group: 'always' },
  { id: '@rjsf/utils', group: 'always' },
  { id: '@rjsf/antd', group: 'theme' },
  { id: '@rjsf/bootstrap3', group: 'theme' },
  { id: '@rjsf/chakra-ui', group: 'theme' },
  { id: '@rjsf/daisyui', group: 'theme' },
  { id: '@rjsf/fluentui-rc', group: 'theme' },
  { id: '@rjsf/mantine', group: 'theme' },
  { id: '@rjsf/mui', group: 'theme' },
  { id: '@rjsf/react-bootstrap', group: 'theme' },
  { id: '@rjsf/shadcn', group: 'theme' },
  { id: '@rjsf/primereact', group: 'theme', removedIn: 7 },
  { id: '@rjsf/semantic-ui', group: 'theme', removedIn: 7 },
  { id: '@rjsf/validator-ajv8', group: 'validator' },
  { id: '@rjsf/validator-ata', group: 'validator' },
  { id: '@rjsf/validator-cfworker', group: 'validator' },
  { id: '@rjsf/snapshot-tests', group: 'other' },
];

/** The packages every user has: an entry naming any of them applies to every user. */
const ALWAYS_PACKAGES = PACKAGES.filter(({ group }) => group === 'always').map(({ id }) => id);

/**
 * The packages an entry of major version `version` may name: a package removed in that version is still there (its
 * users need the entry saying so) and marked removed; one removed in an earlier version is gone.
 *
 * @param {number} version
 * @returns {Package[]}
 */
function packagesForVersion(version) {
  return PACKAGES.filter(({ removedIn }) => removedIn === undefined || removedIn >= version).map(
    ({ id, group, removedIn }) => ({
      id,
      short: id.replace(/^@rjsf\//, ''),
      group,
      removed: removedIn === version,
    }),
  );
}

/**
 * What an entry's `codemod` key means and how to run the codemod, for the agent files and the filtered page's Markdown
 * copy.
 */
const CODEMOD_RULE =
  'An entry the codemod rewrites or reports has `codemod`, the name of the transform that does it. Run it with `npx @rjsf/codemod@next v7 src/`, adding `--css` with your stylesheets, such as `--css src/styles`, for the `css-classes` entries. `flag` only lists the code it finds in `rjsf-v7-report.json`, so make those changes yourself.';

/** Where the guide's entries start from, for the agent files and the filtered page's Markdown copy */
const BASELINE_RULE =
  'The entries start from the latest 6.x release, so upgrade to that first from a v6 prerelease or an older 6.x: the changelog lists what changed during 6.x, such as a required boolean with no `default` starting at `false` from 6.9.0.';

module.exports = {
  USES,
  SCHEMA,
  AFFECTS,
  HEADINGS,
  DEPRECATIONS,
  EVERY_USER_USE,
  ALWAYS_PACKAGES,
  CODEMOD_RULE,
  BASELINE_RULE,
  headingId,
  headingNumber,
  byHeading,
  packagesForVersion,
};
