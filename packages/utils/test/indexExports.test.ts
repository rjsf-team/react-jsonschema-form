import { readFileSync } from 'node:fs';

import * as rootExports from '../src/index.ts';
import {
  findFieldInSchema,
  findSelectedOptionInXxxOf,
  getClosestMatchingOption,
  getDefaultFormState,
  getFirstMatchingOption,
  getFromSchema,
  isFilesArray,
  isMultiSelect,
  isSelect,
  omitExtraData,
  retrieveSchema,
  sanitizeDataForNewSchema,
} from '../src/schema/index.ts';

describe('src/index.ts', () => {
  // knip counts a name an `export *` re-exports as used whenever any utils module imports it, so a value exported that
  // way escapes the check that only what another package imports is public. Types may still be re-exported wholesale.
  it('names every value it re-exports', () => {
    const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/^export \*/m);
  });

  // No module in the workspace imports these names, so nothing else notices one dropped or mis-wired
  it('still exports each deprecated standalone function, as its implementation', () => {
    expect(rootExports).toMatchObject({
      findFieldInSchema,
      findSelectedOptionInXxxOf,
      getClosestMatchingOption,
      getDefaultFormState,
      getFirstMatchingOption,
      getFromSchema,
      isFilesArray,
      isMultiSelect,
      isSelect,
      omitExtraData,
      retrieveSchema,
      sanitizeDataForNewSchema,
    });
  });
});
