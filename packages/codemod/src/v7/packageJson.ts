import type { ObjectExpression, ObjectProperty, StringLiteral } from 'jscodeshift';
import { createRequire } from 'node:module';

import type { ReportEntry } from '../report.ts';
import { applyEdits, rangeOf } from './edits.ts';
import type { Edit } from './edits.ts';
import { FORM_PACKAGE } from './forms.ts';
import { pathFlag } from './imports.ts';
import type { TransformResult } from './index.ts';
import { parse } from './parse.ts';

const require = createRequire(import.meta.url);

/** This codemod's own version, which is the v7 release it upgrades to */
export const VERSION = (require('../../package.json') as { version: string }).version;

/**
 * What a range that allows no v7 is raised to: this codemod's own version, from `src/` and `lib/` alike, so a run during
 * v7's prereleases writes a range they satisfy
 */
export const RAISED_TO = `^${VERSION}`;

/** The files `package-json` reads, which the other transforms don't */
export const PROJECT_FILE = /^(?:package\.json|pnpm-workspace\.yaml|\.nvmrc|\.node-version|.+\.html?)$/;

const NAME = 'package-json';
const GROUPS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
/** Where npm, Yarn and pnpm pin a package's version across the tree */
const OVERRIDES = [['overrides'], ['resolutions'], ['pnpm', 'overrides']];
const VERSIONS = 'every-rjsf-package-moves-to-7-together';
const NODE = 'node-22-18-or-later-required';
/** The Node versions v7 supports, this codemod included */
export const NODE_RANGE = '^22.18.0 || ^24.11.0 || >=26.0.0';
const REACT_DOM = 'react-dom-peer-of-core';
const CHAKRA_SELECT = 'chakra-ui-drops-chakra-react-select-peer';
const JEST_DOM = 'snapshot-tests-no-longer-requires-jest-dom';
const UMD = 'umd-bundles-removed';
/** The packages v6 removed, which publish no v7 to raise a v5 range to */
const NO_V7 = new Set(['@rjsf/bootstrap-4', '@rjsf/fluent-ui', '@rjsf/material-ui', '@rjsf/validator-ajv6']);

/** The packages v7 needs at a version v6 didn't, by the `@rjsf` package that needs it, or any where none is given */
const MINIMUMS: { slug: string; matches: (name: string) => boolean; minimum: Version; with?: string }[] = [
  { slug: 'react-19-2-required', matches: (name) => name === 'react' || name === 'react-dom', minimum: [19, 2, 0] },
  { slug: 'types-react-19-2-18-required', matches: (name) => name === '@types/react', minimum: [19, 2, 18] },
  { slug: 'antd-requires-antd-6-7', matches: (name) => name === 'antd', minimum: [6, 7, 0], with: '@rjsf/antd' },
  {
    slug: 'mui-requires-material-9',
    matches: (name) => name === '@mui/material' || name === '@mui/icons-material',
    minimum: [9, 0, 0],
    with: '@rjsf/mui',
  },
  {
    slug: 'mui-requires-x-date-pickers-9-15',
    matches: (name) => name === '@mui/x-date-pickers',
    minimum: [9, 15, 0],
    with: '@rjsf/mui',
  },
  {
    slug: 'mantine-requires-mantine-9-6-3',
    matches: (name) => name.startsWith('@mantine/'),
    minimum: [9, 6, 3],
    with: '@rjsf/mantine',
  },
];

/** The guide entries `package-json` reports, besides the `imports` ones a path or a removed theme is reported under */
const SLUGS = [...MINIMUMS.map(({ slug }) => slug), VERSIONS, NODE, REACT_DOM, CHAKRA_SELECT, JEST_DOM, UMD];

type Version = [major: number, minor: number, patch: number];
/** An alternative that allows one major alone, which is what a v6 `@rjsf` range is raised from */
const ONE_MAJOR = /^\s*[\^~=]?\s*v?(\d+)(?:\.(?:\d+|[x*])){0,2}(?:-[\w.]+)?\s*$/i;
/** A range alternative's upper bound: a hyphen range's second version, or a `<` or `<=` comparator */
const UPPER = /^\S+\s+-\s+v?(\d+)|(?:^|\s)<(=?)\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(-[\w.]+)?/;

/** Whether a range alternative allows no 7.x, which is what a v6 `@rjsf` range is raised from */
function allowsNoV7(alternative: string) {
  const isHyphenRange = /\s-\s/.test(alternative);
  // A first comparator that allows one major below 7 keeps the alternative below 7, whatever comes after it
  // The operator may stand apart from its version, as in `^ 6.0.0`
  const first = /^[\^~=]?\s*\S+/.exec(alternative.trim())?.[0] ?? '';
  if (!isHyphenRange && Number(ONE_MAJOR.exec(first)?.[1] ?? 7) < 7) {
    return true;
  }
  const upper = UPPER.exec(alternative.trim());
  if (!upper) {
    return false;
  }
  const [, hyphenMajor, orEqual, major, minor, patch, prerelease] = upper;
  if (hyphenMajor !== undefined || orEqual) {
    return Number(hyphenMajor ?? major) < 7;
  }
  // `<7`, `<7.0`, `<7.0.0` and `<7.0.0-0` end below 7.0.0, and `<7.0.0-beta.1` doesn't, since it allows `7.0.0-alpha`
  return (
    Number(major) < 7 ||
    (Number(major) === 7 && Number(minor ?? 0) === 0 && Number(patch ?? 0) === 0 && (prerelease ?? '-0') === '-0')
  );
}

/** What a patch of a v6 `@rjsf` package is reported with, since it has to be made again for v7 to install */
const PATCH_NOTE = `make the patch again against \`${RAISED_TO}\``;

/** An `npm:` alias of an `@rjsf` package, or a Yarn `patch:` of one, whose range Yarn writes URI-encoded */
const WRAPPER = /^(npm|patch):(@rjsf\/[^@/]+)@([^#]+)/;

/**
 * Whether the range a spec `WRAPPER` matches wraps, or the spec itself, allows no v7. A patch's range it can't decode
 * counts as allowing none, so that spec is reported `possible` and the file's other ranges are still raised
 */
function wrapsNoV7(spec: string) {
  const range = WRAPPER.exec(spec)?.[3];
  try {
    return (range === undefined ? spec : decodeURIComponent(range).replace(/^npm:/, '')).split('||').every(allowsNoV7);
  } catch {
    return true;
  }
}

const COMPARATOR = /^(?:[\^~]|>=|=)?\s*v?(\d+|[x*])(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(?:-[\w.]+)?$/i;

/**
 * The lowest version each `||` alternative of a range allows, or nothing where it can't read one. A part left out or
 * written `x` counts as `missing`: 0 in a range, but the newest in a `.nvmrc`, where `22` means the newest 22.
 */
// shortcut: reads `^`, `~`, `>=`, `=`, exact and x-ranges, a hyphen range's or a `>= <` pair's first bound, and
// ignores prerelease tags; take on the semver package if ranges it can't read prove common in reports
function lowestVersions(range: string, missing = 0): Version[] | undefined {
  const versions: Version[] = [];
  for (const alternative of range.split('||')) {
    const first = alternative.trim().split(/\s+/)[0] ?? '';
    const match = COMPARATOR.exec(first === '' ? '*' : first);
    if (!match) {
      return undefined;
    }
    const [major, minor, patch] = match.slice(1, 4).map(Number);
    versions.push(
      Number.isNaN(major)
        ? [0, 0, 0]
        : [major, Number.isNaN(minor) ? missing : minor, Number.isNaN(patch) ? missing : patch],
    );
  }
  return versions;
}

const isBelow = (version: Version, minimum: Version) => {
  const differs = version.findIndex((part, index) => part !== minimum[index]);
  return differs >= 0 && version[differs] < minimum[differs];
};
/** The Node major each nvm alias names, as v7 was released */
const NVM_ALIASES: Record<string, string> = {
  node: '26',
  stable: '26',
  latest: '26',
  'lts/*': '24',
  'lts/argon': '4',
  'lts/boron': '6',
  'lts/carbon': '8',
  'lts/dubnium': '10',
  'lts/erbium': '12',
  'lts/fermium': '14',
  'lts/gallium': '16',
  'lts/hydrogen': '18',
  'lts/iron': '20',
  'lts/jod': '22',
  'lts/krypton': '24',
};
/** The first minor of each LTS line before 26 that v7 supports */
const NODE_MINORS: Record<number, number> = { 22: 18, 24: 11 };
export const nodeSupports = ([major, minor]: Version) =>
  major >= 26 || (major in NODE_MINORS && minor >= NODE_MINORS[major]);
const printed = (version: Version) => version.join('.');

/** An exact pin on a 6.x, such as `6.3.0` or `=6.0.0-beta.10`, which holds it there where a caret range may install a later one */
const V6_PIN = /^\s*=?\s*v?(6\.(\d+)\.(\d+)(-[\w.]+)?)\s*$/;
/** The last v6, which the guide starts from */
const LAST_V6: Version = [6, 11, 1];
/** The pinned 6.x before the last, whose changes since the guide doesn't cover */
function oldV6Pin(spec: string) {
  const [, pinned, minor, patch, prerelease] = V6_PIN.exec(spec) ?? [];
  if (pinned === undefined) {
    return undefined;
  }
  const version: Version = [6, Number(minor), Number(patch)];
  return isBelow(version, LAST_V6) || (prerelease !== undefined && !isBelow(LAST_V6, version)) ? pinned : undefined;
}

/** Runs `package-json` over one of the files `PROJECT_FILE` matches */
function run(source: string, file: string): TransformResult {
  const entries: ReportEntry[] = [];
  const done = (output = source): TransformResult => ({ output, entries, exportedForms: [] });
  const report = (slug: string, status: ReportEntry['status'], line: number, note: string) =>
    entries.push({ slug, transform: NAME, status, file, line, note });
  /** Reports a range that allows a version `supports` refuses, or `possible` where it can't read the range */
  const checkRange = (
    slug: string,
    range: string,
    line: number,
    supports: (version: Version) => boolean,
    needs: string,
    missing?: number,
  ) => {
    const versions = lowestVersions(range, missing);
    if (!versions) {
      report(slug, 'possible', line, `can’t read \`${range}\`; ${needs}`);
    } else if (!versions.every(supports)) {
      report(slug, 'flagged', line, needs);
    }
  };
  const lineAt = (offset: number) => source.slice(0, offset).split('\n').length;
  const name = file.split(/[\\/]/).at(-1) ?? '';
  const nodeNeeds = `v7 supports Node \`${NODE_RANGE}\``;

  if (name === '.nvmrc' || name === '.node-version') {
    // nvm takes the first line that isn't blank or a comment
    const lines = source.split('\n');
    const index = lines.findIndex((line) => line.trim() !== '' && !line.trim().startsWith('#'));
    const value = lines[index]?.trim().split(/\s/)[0] ?? '';
    if (index < 0) {
      report(NODE, 'possible', 1, `can’t read an empty file; ${nodeNeeds}`);
    } else {
      checkRange(NODE, NVM_ALIASES[value.toLowerCase()] ?? value, index + 1, nodeSupports, nodeNeeds, Infinity);
    }
    return done();
  }
  // Nothing below reports on a file naming no `@rjsf` package, so one that isn't JSON, like a template, isn't an error
  if (!source.includes('@rjsf/')) {
    return done();
  }
  /**
   * The `@rjsf` package a dependency or override key pins, also behind a Yarn glob or a version selector. pnpm's
   * `parent>child` and Yarn's `parent/child` pin the child, and pnpm reads a `>` after a space, `|` or `@` as a comparator
   */
  const packageIn = (key: string) =>
    /(?:^|\/)(@rjsf\/[^/@]+)(?:@[^/]*)?$/.exec(key.split(/(?<=[^ |@])>/).at(-1) ?? key)?.[1];
  const hasV7 = (key: string) => {
    const rjsf = packageIn(key);
    return rjsf !== undefined && !NO_V7.has(rjsf) && !pathFlag(rjsf);
  };
  /**
   * Whether `@rjsf/<name>@<range>` names only versions below 7, as a `patchedDependencies` key or the parent of a pnpm
   * `parent>child` override does, which stops matching once the package is raised
   */
  const namesNoV7 = (key: string) => {
    const named = /^(@rjsf\/[^@/]+)@(.+)$/.exec(key.trim());
    return named !== null && hasV7(named[1]) && wrapsNoV7(named[2]);
  };
  const scopedUnderNoV7 = (key: string) =>
    key
      .split(/(?<=[^ |@])>/)
      .slice(0, -1)
      .some(namesNoV7);

  if (name === 'pnpm-workspace.yaml') {
    // pnpm reads `overrides` and `patchedDependencies` here too. They are reported, not raised, since this reads the
    // YAML a line at a time
    let section = '';
    source.split('\n').forEach((line, index) => {
      section = /^([\w-]+):/.exec(line)?.[1] ?? section;
      const pin = /^\s+(['"]?)([^'":\s]*@rjsf\/[^'":\s]+)\1\s*:\s*(['"]?)([^'"#]*)\3/.exec(line);
      if (section === 'overrides' && pin && ((hasV7(pin[2]) && wrapsNoV7(pin[4].trim())) || scopedUnderNoV7(pin[2]))) {
        report(VERSIONS, 'possible', index + 1, `raise this pin to \`${RAISED_TO}\` with the \`@rjsf\` dependencies`);
      } else if (section === 'patchedDependencies' && pin && namesNoV7(pin[2])) {
        report(VERSIONS, 'possible', index + 1, PATCH_NOTE);
      }
    });
    return done();
  }

  if (name !== 'package.json') {
    // A v6 UMD build from a CDN, in an HTML page
    for (const match of source.matchAll(
      /<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]*@rjsf\/[^"'\s>]*\/dist\/[^"'\s>]*)/gi,
    )) {
      report(
        UMD,
        'flagged',
        lineAt(match.index),
        `load \`${match[1]}\` as a module from an ESM CDN, such as \`import Form from 'https://esm.sh/@rjsf/core'\` in a \`<script type="module">\`, or bundle it`,
      );
    }
    return done();
  }

  const json = source.replace(/^\uFEFF/, '');
  // Validated as JSON first, since the parser also takes comments and trailing commas, which npm doesn't
  JSON.parse(json);
  // Parsed as an expression so each value carries its offsets, and edited in place to keep the file's formatting
  const program = parse(`(${json})`, file).nodes()[0] as {
    program: { body: [{ expression: ObjectExpression }] };
  };
  const top = program.program.body[0].expression;
  if (top.type !== 'ObjectExpression') {
    throw new Error('a package.json must hold a JSON object');
  }
  const keyOf = (property: ObjectProperty) => (property.key as StringLiteral).value;
  const propertiesOf = (object: unknown) =>
    (object as ObjectExpression | undefined)?.type === 'ObjectExpression'
      ? (object as ObjectExpression).properties.filter(
          (property): property is ObjectProperty => property.type === 'ObjectProperty',
        )
      : [];
  const valueOf = (object: unknown, key: string) =>
    propertiesOf(object).find((property) => keyOf(property) === key)?.value;
  const lineOf = (node: unknown) => (node as StringLiteral).loc?.start.line ?? 0;

  const dependencies = GROUPS.flatMap((group) => propertiesOf(valueOf(top, group))).filter(
    (property): property is ObjectProperty & { value: StringLiteral } => property.value.type === 'StringLiteral',
  );
  const names = new Set(dependencies.map(keyOf));
  const edits: Edit[] = [];
  let oldPinReported = false;
  // Only a range that allows no v7 is raised, so a second run, a tag or a `workspace:` spec changes nothing
  const raise = (property: ObjectProperty & { value: StringLiteral }) => {
    const spec = property.value.value;
    const wrapper = WRAPPER.exec(spec);
    const pinned = oldV6Pin(spec);
    if (pinned && !oldPinReported) {
      oldPinReported = true;
      const note = `this file pinned \`${pinned}\`, and the guide starts from ${printed(LAST_V6)}: before installing v7, put the \`@rjsf\` ranges back to \`^${printed(LAST_V6)}\`, install and run your tests, or read v6's changelog for what changed since \`${pinned}\``;
      report(VERSIONS, 'possible', lineOf(property), note);
    }
    if (spec.startsWith('catalog:')) {
      report(
        VERSIONS,
        'possible',
        lineOf(property),
        `raise it to \`${RAISED_TO}\` in its catalog in \`pnpm-workspace.yaml\``,
      );
    } else if (wrapper) {
      // An alias may install v6 beside v7 on purpose, and a patch has to be made again against v7, so each is left for
      // a person
      if (hasV7(wrapper[2]) && wrapsNoV7(spec)) {
        report(
          VERSIONS,
          'possible',
          lineOf(property),
          wrapper[1] === 'npm'
            ? `raise the alias's range to \`${RAISED_TO}\` unless it installs v6 beside v7 on purpose`
            : PATCH_NOTE,
        );
      }
    } else if (spec.split('||').every(allowsNoV7)) {
      // Inside the quotes, from the offsets in `(${json})`
      const [start, end] = rangeOf(property.value).map((offset) => offset - 1 + source.length - json.length);
      edits.push({ start: start + 1, end: end - 1, text: RAISED_TO });
      report(VERSIONS, 'fixed', lineOf(property), `raised \`${spec}\` to \`${RAISED_TO}\``);
    }
  };

  // A v6 pin left in an override would hold the raised ranges back, or fail npm's install as a conflict with them. A
  // top-level `@rjsf/<name>` key is raised; one nested, or with a selector or glob, is reported for a person to raise
  const visitOverrides = (object: unknown, isTop: boolean): void => {
    for (const property of propertiesOf(object)) {
      const key = keyOf(property);
      // npm's `{ ".": range }` pins the package itself under its `.`; one with no range of its own is reported
      const pin = property.value.type === 'StringLiteral' ? property.value : valueOf(property.value, '.');
      const isPlain = /^@rjsf\/[^/@]+$/.test(key);
      // A plain key whose object has no `.` only sets the packages under it, so it pins nothing to raise
      if ((hasV7(key) && !(isPlain && pin === undefined)) || scopedUnderNoV7(key)) {
        if (isTop && isPlain && property.value.type === 'StringLiteral') {
          raise(property as ObjectProperty & { value: StringLiteral });
        } else if (
          scopedUnderNoV7(key) ||
          // One that only sets the packages under it is judged by its selector, which matches no v7 once raised
          (pin === undefined
            ? wrapsNoV7(key.slice(key.lastIndexOf('@') + 1))
            : pin.type !== 'StringLiteral' || pin.value.startsWith('catalog:') || wrapsNoV7(pin.value))
        ) {
          report(
            VERSIONS,
            'possible',
            lineOf(property),
            pin?.type === 'StringLiteral' && WRAPPER.exec(pin.value)?.[1] === 'patch'
              ? PATCH_NOTE
              : `raise this pin to \`${RAISED_TO}\` with the \`@rjsf\` dependencies`,
          );
        }
      }
      visitOverrides(property.value, false);
    }
  };
  for (const path of OVERRIDES) {
    visitOverrides(path.reduce<unknown>(valueOf, top), true);
  }
  // pnpm's under `pnpm`, and Bun's at the top
  for (const property of [top, valueOf(top, 'pnpm')].flatMap((object) =>
    propertiesOf(valueOf(object, 'patchedDependencies')),
  )) {
    if (namesNoV7(keyOf(property))) {
      report(VERSIONS, 'possible', lineOf(property), PATCH_NOTE);
    }
  }

  for (const property of dependencies) {
    const dependency = keyOf(property);
    const removed = pathFlag(dependency);
    if (removed) {
      report(removed[0], 'flagged', lineOf(property), removed[1]);
    } else if (hasV7(dependency) || property.value.value.startsWith('npm:@rjsf/')) {
      raise(property);
    }
    const needed = MINIMUMS.find(({ matches, with: needs }) => matches(dependency) && (!needs || names.has(needs)));
    if (needed) {
      const { slug, minimum } = needed;
      checkRange(
        slug,
        property.value.value,
        lineOf(property),
        (version) => !isBelow(version, minimum),
        `v7 needs \`${dependency}\` ${printed(minimum)} or later`,
      );
    }
  }

  const first = (test: (dependency: string) => boolean) => dependencies.find((property) => test(keyOf(property)));
  const form = first((dependency) => FORM_PACKAGE.test(dependency) && !pathFlag(dependency));
  if (form && !names.has('react-dom')) {
    report(
      REACT_DOM,
      'possible',
      lineOf(form),
      'add `react-dom` at the version of `react`, unless the workspace installs it',
    );
  }
  const chakraSelect = first((dependency) => dependency === 'chakra-react-select');
  if (chakraSelect && names.has('@rjsf/chakra-ui')) {
    report(CHAKRA_SELECT, 'possible', lineOf(chakraSelect), 'remove it unless your own code imports it');
  }
  const snapshotTests = first((dependency) => dependency === '@rjsf/snapshot-tests');
  if (snapshotTests && !names.has('@testing-library/jest-dom')) {
    report(
      JEST_DOM,
      'possible',
      lineOf(snapshotTests),
      'add `@testing-library/jest-dom` as a dev dependency if your tests use its matchers',
    );
  }

  const node = valueOf(valueOf(top, 'engines'), 'node');
  if (node?.type === 'StringLiteral') {
    checkRange(NODE, node.value, lineOf(node), nodeSupports, nodeNeeds);
  }

  // A path v7 doesn't publish, as in Jest's `moduleNameMapper` or a bundler alias
  const visit = (value: unknown): void => {
    if ((value as StringLiteral)?.type === 'StringLiteral') {
      const text = (value as StringLiteral).value;
      const flagged = text.includes('@rjsf/') ? pathFlag(text.slice(text.indexOf('@rjsf/'))) : undefined;
      if (flagged) {
        report(flagged[0], 'flagged', lineOf(value), flagged[1]);
      }
    }
    const elements =
      (value as { type?: string; elements?: unknown[] })?.type === 'ArrayExpression'
        ? (value as { elements: unknown[] }).elements
        : [];
    for (const element of [...elements, ...propertiesOf(value).map((property) => property.value)]) {
      visit(element);
    }
  };
  for (const property of top.properties) {
    if (property.type === 'ObjectProperty' && !GROUPS.includes(keyOf(property))) {
      visit(property.value);
    }
  }

  entries.sort((a, b) => a.line - b.line);
  return done(applyEdits(source, edits));
}

/**
 * Raises `@rjsf/*` in a `package.json` to this codemod's version, and flags the other packages, the Node versions and the UMD
 * scripts v7 needs changed. It doesn't raise those, since each is an upgrade of its own the guide doesn't cover
 */
export const packageJson = { name: NAME, slugs: SLUGS, run };
