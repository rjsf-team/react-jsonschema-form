#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { run } from './run.ts';
import { cssClasses } from './v7/cssClasses.ts';

const USAGE = `Usage: rjsf-codemod v7 <path...> [options]

  --only <names>   run only these transforms, comma-separated
  --dry            report what would change and write no source file
  --form <names>   also treat these components as a Form, comma-separated
  --theme <name>   the theme that renders the files, such as mui; read from package.json by default
  --strict         exit 1 when a file couldn't be read, parsed or written
  --css <paths>    also rename core's marker classes in these stylesheets or directories, comma-separated; a
                   <path> may then be left out
`;

const print = (line: string) => process.stdout.write(`${line}\n`);
const printError = (line: string) => process.stderr.write(`${line}\n`);
const list = (value: string | undefined) =>
  value
    ?.split(',')
    .map((name) => name.trim())
    .filter(Boolean);

function main(): number {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      only: { type: 'string' },
      dry: { type: 'boolean', default: false },
      form: { type: 'string' },
      theme: { type: 'string' },
      strict: { type: 'boolean', default: false },
      css: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [version, ...paths] = positionals;
  const only = list(values.only);
  const css = list(values.css?.join(','));
  if (values.help || version !== 'v7' || (paths.length === 0 && !css) || only?.length === 0 || css?.length === 0) {
    (values.help ? print : printError)(USAGE);
    return values.help ? 0 : 1;
  }
  const report = run({
    paths,
    only,
    dry: values.dry,
    forms: list(values.form),
    theme: values.theme,
    css,
  });
  const reportFile = join(process.cwd(), 'rjsf-v7-report.json');
  writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);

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
  print(`Report: ${reportFile}`);
  return values.strict && report.errors.length > 0 ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  printError(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
