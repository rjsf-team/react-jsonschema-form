#!/usr/bin/env node
import { accessSync, constants, existsSync, lstatSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { mergeReports } from './report.ts';
import type { Report } from './report.ts';
import { runCovering } from './run.ts';
import { cssClasses } from './v7/cssClasses.ts';
import { NODE_RANGE, nodeSupports } from './v7/packageJson.ts';
import { v7Diff } from './v7Diff.ts';

const USAGE = `Usage: rjsf-codemod v7 <path...> [options]
       rjsf-codemod v7-diff <cases.json>

  --only <names>   run only these transforms, comma-separated
  --dry            report what would change and write no source file
  --form <names>   also treat these components as a Form, comma-separated
  --theme <name>   the theme that renders the files, such as mui; read from package.json by default
  --strict         exit 1 when a file couldn't be read, parsed or written
  --css <paths>    also rename core's marker classes in these stylesheets or directories, comma-separated; a
                   <path> may then be left out
  --report <file>  write the report here, adding to the one an earlier run left there, in place of overwriting
                   rjsf-v7-report.json

v7-diff installs v6.11.1 and this v7 of @rjsf/utils and @rjsf/validator-ajv8 in temporary directories, computes
each case's defaults, retrieved schema and validation errors under both, and writes where they differ to
rjsf-v7-diff.json.
`;

const print = (line: string) => process.stdout.write(`${line}\n`);
const printError = (line: string) => process.stderr.write(`${line}\n`);
const list = (value: string | undefined) =>
  value
    ?.split(',')
    .map((name) => name.trim())
    .filter(Boolean);

function checkNode() {
  const { node } = process.versions;
  const [major, minor, patch] = node.split('.').map(Number);
  // An older Node lacks what the transforms use, so it would skip files and still exit 0
  if (!nodeSupports([major, minor, patch])) {
    throw new Error(
      `@rjsf/codemod needs Node ${NODE_RANGE}, and this is ${node}. Switch to one of those and run it again; the app itself can stay on its own version.`,
    );
  }
}

async function diff(casesFile: string): Promise<number> {
  const reportFile = join(process.cwd(), 'rjsf-v7-diff.json');
  // The files, not their paths: macOS and Windows ignore case in a name, and either may be a link. `bigint`, since a
  // Windows `ino` can be past what a number holds exactly
  const [report, cases] = [reportFile, casesFile].map((file) =>
    statSync(file, { bigint: true, throwIfNoEntry: false }),
  );
  if (report && cases && report.dev === cases.dev && report.ino === cases.ino) {
    throw new Error(`${reportFile} is where the report goes, so give the cases file another name`);
  }
  // Or a run that fails would leave an earlier run's differences to be read as its own
  rmSync(reportFile, { force: true });
  checkNode();
  // A signal would end the process before it removes the installs, whose copied `.npmrc` may hold a token
  const interrupted = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    // Not `once`: under `npx` a Ctrl-C arrives twice, from the terminal and passed on by npm
    process.on(signal, () => interrupted.abort());
  }
  const differences = await v7Diff(casesFile, interrupted.signal);
  writeFileSync(reportFile, `${JSON.stringify(differences, null, 2)}\n`);
  for (const { name, sample, part, path, v6, v7 } of differences) {
    print(`${name} #${sample} ${part}${path}: v6 ${JSON.stringify(v6)}, v7 ${JSON.stringify(v7)}`);
  }
  print(`${differences.length} differences. Report: ${reportFile}`);
  return 0;
}

const areStrings = (value: unknown) => Array.isArray(value) && value.every((item) => typeof item === 'string');
/** Whether a value is a list of objects whose `keys` all hold strings */
const isListWith = (value: unknown, ...keys: string[]) =>
  Array.isArray(value) &&
  value.every((item: Record<string, unknown> | null) => areStrings(keys.map((key) => item?.[key])));

/** Whether a value has what `mergeReports()` reads, which runs once the source files are rewritten, so it mustn't throw */
function isReport(value: Partial<Report> | null | undefined): value is Report {
  return (
    value?.version === 'v7' &&
    typeof value.cwd === 'string' &&
    typeof value.dry === 'boolean' &&
    areStrings(value.transforms) &&
    areStrings(value.forms) &&
    isListWith(value.themes, 'from') &&
    isListWith(value.entries, 'file', 'transform', 'slug', 'status') &&
    isListWith(value.formHints, 'file', 'name') &&
    isListWith(value.errors, 'file', 'message') &&
    value.errors!.every(({ transforms }) => areStrings(transforms))
  );
}

/**
 * The report an earlier run left at `file`, if any. It throws on one this run can't add to, and where the report couldn't
 * be written, since the run rewrites the source files first
 */
function earlierReport(file: string, dry: boolean): Report | undefined {
  if (!existsSync(file)) {
    const directory = dirname(file);
    accessSync(directory, constants.W_OK);
    if (!statSync(directory).isDirectory()) {
      throw new Error(`${directory} isn’t a directory, so give --report another path`);
    }
    if (lstatSync(file, { throwIfNoEntry: false })) {
      throw new Error(`${file} is a link whose target doesn’t exist, so give --report another path`);
    }
    return undefined;
  }
  accessSync(file, constants.W_OK);
  const text = readFileSync(file, 'utf8');
  let report: Report | undefined;
  try {
    report = JSON.parse(text);
  } catch {
    // Refused below, as JSON that is no report is
  }
  if (!isReport(report)) {
    throw new Error(`${file} isn’t a report this command wrote, so give --report another name`);
  }
  // Not `!==`: on Windows the same directory's drive letter may differ in case
  if (relative(report.cwd, process.cwd()) !== '') {
    throw new Error(
      `${file} is the report of runs from ${report.cwd}, which its paths are relative to; run this from there, or give --report another name`,
    );
  }
  if (report.dry !== dry) {
    const [was, is] = dry ? ['a real run', 'a dry one'] : ['a dry run', 'a real one'];
    throw new Error(`${file} is the report of ${was}, which ${is} can’t add to; give --report another name`);
  }
  return report;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      only: { type: 'string' },
      dry: { type: 'boolean', default: false },
      form: { type: 'string' },
      theme: { type: 'string' },
      strict: { type: 'boolean', default: false },
      css: { type: 'string', multiple: true },
      report: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [version, ...paths] = positionals;
  if (version === 'v7-diff' && paths.length === 1 && !values.help) {
    return diff(paths[0]);
  }
  const only = list(values.only);
  const css = list(values.css?.join(','));
  if (values.help || version !== 'v7' || (paths.length === 0 && !css) || only?.length === 0 || css?.length === 0) {
    (values.help ? print : printError)(USAGE);
    return values.help ? 0 : 1;
  }
  checkNode();
  const reportFile = resolve(values.report ?? 'rjsf-v7-report.json');
  const earlier = values.report === undefined ? undefined : earlierReport(reportFile, values.dry);
  const { report, covered, walked } = runCovering({
    paths,
    only,
    dry: values.dry,
    // Without an earlier run's, this one would replace what it found about those components with nothing
    forms: [...new Set([...(earlier?.forms ?? []), ...(list(values.form) ?? [])])],
    theme: values.theme,
    css,
  });
  const written = earlier ? mergeReports(earlier, report, covered, walked) : report;
  writeFileSync(reportFile, `${JSON.stringify(written, null, 2)}\n`);

  const count = (status: string) => report.entries.filter((entry) => entry.status === status).length;
  print(
    `${values.dry ? 'Would fix' : 'Fixed'} ${count('fixed')}, flagged ${count('flagged')}, possible ${count('possible')}.`,
  );
  if (report.entries.some(({ transform, status }) => transform === cssClasses.name && status === 'fixed')) {
    print(
      'Check each class renamed in a stylesheet: one such as .required may also be the app’s own, whose rule then needs the old name too.',
    );
  }
  if (report.formHints.length > 0) {
    print('These files export a Form. Pass --form with the name it is imported under to cover its uses:');
    for (const { file, name } of report.formHints) {
      print(`  ${file}: ${name}`);
    }
  }
  if (report.runtimeCheck) {
    print(
      'v7 warns at run time about some of what changed, also in code this run can’t see. ' +
        'Add this to a test setup file or a development entry point to make those warnings throw:',
    );
    print(report.runtimeCheck.snippet.replace(/^/gm, '  '));
  }
  for (const { file, message } of report.errors) {
    printError(`Skipped ${file}: ${message}`);
  }
  print(`Report${earlier ? ', with the earlier runs’ entries' : ''}: ${reportFile}`);
  return values.strict && report.errors.length > 0 ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  printError(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
