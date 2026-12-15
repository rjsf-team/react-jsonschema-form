import dynamicRefTests from '../../utils/test/testUtils/dynamicRefTests.ts';
import validator from '../src/index.ts';

// The engine does not read `$dynamicRef`: it validates such a root as the form reads it, with `$ref`s alone
dynamicRefTests(
  [['the validator', () => validator]],
  [
    ' Property "a" does not match schema.',
    '.a A subschema had errors.',
    '.a A subschema had errors.',
    '.a Property "child" does not match schema.',
    '.a.child Instance does not match any subschemas.',
    '.a.child Instance type "object" is invalid. Expected "string".',
    '.a.child A subschema had errors.',
    '.a.child.extra Instance does not have required property "extra".',
  ],
);
