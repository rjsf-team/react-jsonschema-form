import numericWidgetStoresString, { listedNumericValues } from './numericWidgetStoresString.ts';
import toNumericValue from './toNumericValue.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Drops binary floating point's noise: `2.3 - 1.3` falls just short of 1, which would lose the last star, and
 * `0.57 + 1` misses 1.57, so a stored 1.57 would check no star
 */
const withoutFloatNoise = (number: number) => Number(number.toFixed(9));

/** The first multiple of `unit` that is a whole number, or 1 for a `unit` of 0 or one too small to have one: the
 * numerator of the simplest fraction that is `unit`. Searching its continued fraction rather than reading its decimals
 * takes `1 / 3` as the third it stands for
 */
function wholeMultiple(unit: number) {
  let [dividend, divisor] = [unit, 1];
  let [numerator, lastNumerator] = [1, 0];
  let [denominator, lastDenominator] = [0, 1];
  do {
    const rest = dividend % divisor;
    const times = Math.round((dividend - rest) / divisor);
    [numerator, lastNumerator] = [times * numerator + lastNumerator, numerator];
    [denominator, lastDenominator] = [times * denominator + lastDenominator, denominator];
    [dividend, divisor] = [divisor, rest];
  } while (numerator / denominator !== unit && divisor > 0);
  return numerator || 1;
}

/** The values of the stars a rating widget draws, at most as many as the `stars` option, or the default 5 for a `stars`
 * that isn't a number, and within 1-5: the numbers the schema's `const` or `enum` lists, of the kind its `type` has a
 * star write, that its bounds allow, or else each whole step its bounds allow. The first step is at its `minimum`, or the
 * first whole number above its `exclusiveMinimum`, or 1 if it has neither; or with a `multipleOf`, and for an `integer`,
 * which takes whole multiples, at the first multiple its lower bound allows, or no less than 1 if it has none; or where
 * it has no lower bound and its upper bound is below that, at the highest whole number or multiple the upper bound
 * allows. A step is 1, or the first multiple of `multipleOf` that is no less. At least one star is drawn, so a schema no
 * value meets draws one it rejects. A numeric string counts as its number, as a JSON schema or uiSchema can hold one
 *
 * @param schema - The schema of the field
 * @param stars - The `stars` option, which a JSON uiSchema can hold as anything
 * @returns - The value of each star to draw, in order
 */
export default function ratingStarValues<S extends StrictRJSFSchema = RJSFSchema>(schema: S, stars: unknown): number[] {
  const limit = Math.floor(Math.max(Math.min(toNumericValue(stars) ?? 5, 5), 1));
  const bound = (value: unknown, none: number) => toNumericValue(value) ?? none;
  const above = bound(schema.exclusiveMinimum, -Infinity);
  const below = bound(schema.exclusiveMaximum, Infinity);
  const lowest = Math.max(bound(schema.minimum, -Infinity), above);
  const highest = Math.min(bound(schema.maximum, Infinity), below);
  const declaredUnit = Math.max(bound(schema.multipleOf, 0), 0);
  const types = schema.type === undefined ? [] : [schema.type].flat();
  const isWhole = types.includes('integer') && !types.includes('number');
  const multipleOf = isWhole ? wholeMultiple(declaredUnit) : declaredUnit;
  const isAllowed = (value: number) => value <= highest && value < below;

  const listed = listedNumericValues(schema);
  if (listed.length > 0) {
    // A `type` decides whether a star writes a string, so a value listed as the other kind would be written as one the
    // list doesn't hold. With no `type`, what is written follows the value, so both kinds count.
    // A string counts where it is how its number is written, as that is what a star writes, and the numeric keywords
    // don't apply to it
    const writtenType = numericWidgetStoresString(schema, undefined) ? 'string' : 'number';
    const allowed = listed.filter(
      (value) =>
        (types.length === 0 || typeof value === writtenType) &&
        (typeof value === 'number'
          ? value >= lowest &&
            value > above &&
            isAllowed(value) &&
            (!multipleOf || Number.isInteger(withoutFloatNoise(value / multipleOf)))
          : String(Number(value)) === value),
    );
    // A number and the string it is written as are one star
    const values = new Set((allowed.length > 0 ? allowed : listed.slice(0, 1)).map(Number));
    return [...values].sort((a, b) => a - b).slice(0, limit);
  }

  const step = multipleOf
    ? withoutFloatNoise(Math.max(Math.ceil(withoutFloatNoise(1 / multipleOf)), 1) * multipleOf)
    : 1;
  const onStep = (value: number, round: (value: number) => number, unit: number) =>
    unit ? withoutFloatNoise(round(withoutFloatNoise(value / unit)) * unit) : value;
  const start = lowest === -Infinity ? 1 : lowest;
  let first = onStep(start, Math.ceil, multipleOf);
  // Dividing by a large unit can round a small start away, which leaves the multiple below it
  if (first <= above || first < start) {
    first = multipleOf ? withoutFloatNoise(first + multipleOf) : Math.floor(first) + 1;
  }
  if (lowest === -Infinity && !isAllowed(first)) {
    first = onStep(highest, Math.floor, multipleOf || 1);
    if (!isAllowed(first)) {
      first = withoutFloatNoise(first - (multipleOf || 1));
    }
  }
  return Array.from({ length: limit }, (_, index) => withoutFloatNoise(first + index * step)).filter(
    (value, index) => index === 0 || isAllowed(value),
  );
}
