import '@testing-library/jest-dom/vitest';
import { mockResizeObserver } from 'jsdom-testing-mocks';

// Imported by path rather than as `@rjsf/utils`, which isn't resolvable from here; it's the same source file the tests
// resolve `@rjsf/utils` to, so it shares the module instance whose logged messages need clearing and the symbol below.
import { RJSF_PLAN_KEY, RJSF_PROVENANCE_KEY } from '../packages/utils/src/constants.ts';
import { resetLogOnce, setWarningOptions } from '../packages/utils/src/logOnce.ts';

// Installs a ResizeObserver mock globally. jsdom doesn't implement ResizeObserver;
// this stub prevents "ResizeObserver is not defined" errors across all packages.
// Skipped in node-environment test files, which have no window to mock.
if (typeof window !== 'undefined') {
  mockResizeObserver();
}

// logOnce() only logs a message the first time it's seen, so without this a test asserting on a warning would pass or
// fail depending on whether an earlier test in the same file had already triggered it.
beforeEach(resetLogOnce);
// A test that makes warnings throw would otherwise leave them throwing for the tests after it
beforeEach(() => setWarningOptions());

// `retrieveSchema()` stamps every subschema it hands out with `RJSF_PROVENANCE_KEY`, recording where it came from, and
// one it merged an `anyOf`/`oneOf` option into, one offered beside draft-07 `dependencies`, with or without data, or by
// a `dependencies` or `dependentSchemas` entry, with `RJSF_PLAN_KEY` too. A schema a test writes out by hand holds no
// such stamp, so equality compares a stamped schema as the schema without them.
function withoutProvenance(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !Object.hasOwn(value, RJSF_PROVENANCE_KEY)) {
    return value;
  }
  const copy = { ...value };
  Reflect.deleteProperty(copy, RJSF_PROVENANCE_KEY);
  Reflect.deleteProperty(copy, RJSF_PLAN_KEY);
  return copy;
}

expect.addEqualityTesters([
  function equalsWithoutProvenance(a, b, customTesters) {
    const unstampedA = withoutProvenance(a);
    const unstampedB = withoutProvenance(b);
    // `Object.is`, since a `NaN` is never `===` itself, so comparing it here would call this tester again for good
    return Object.is(unstampedA, a) && Object.is(unstampedB, b)
      ? undefined
      : this.equals(unstampedA, unstampedB, customTesters);
  },
]);
