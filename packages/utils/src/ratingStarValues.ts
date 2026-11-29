import toNumericValue from './toNumericValue.ts';
import type { RJSFSchema, StrictRJSFSchema } from './types.ts';

/** Drops binary floating point's noise: `2.3 - 1.3` falls just short of 1, which would lose the last star, and
 * `0.57 + 1` misses 1.57, so a stored 1.57 would check no star
 */
const withoutFloatNoise = (number: number) => Number(number.toFixed(9));

/** The numbers the schema's `enum` or `const` lists, in order. A string counts where it is how its number is written,
 * so that a star writes a value the schema lists
 */
function listedNumbers(listed: readonly unknown[]): number[] {
  return listed
    .map((value) => (typeof value !== 'string' || String(Number(value)) === value ? toNumericValue(value) : undefined))
    .filter((value) => value !== undefined)
    .sort((a, b) => a - b);
}

/** The first multiple of `unit` that is a whole number, or 1 for a `unit` of 0 or one with none near it */
function wholeMultiple(unit: number) {
  return (
    Array.from({ length: 100 }, (_, index) => withoutFloatNoise(unit * (index + 1))).find(
      (multiple) => multiple > 0 && Number.isInteger(multiple),
    ) ?? 1
  );
}

/** The values of the stars a rating widget draws, at most as many as the `stars` option, or the default 5 for a `stars`
 * that isn't a number, and within 1-5: the numbers the schema's `enum` or `const` lists, or else each whole step its
 * bounds allow, from its `minimum` or `exclusiveMinimum`, or 1 if it has neither, or the highest its upper bound allows
 * where that is less. A step is 1, or the first multiple of `multipleOf` that is no less. At least one star is drawn, so
 * a schema no value meets draws one it rejects. A numeric string counts as its number, as a JSON schema or uiSchema can
 * hold one
 *
 * @param schema - The schema of the field
 * @param stars - The `stars` option, which a JSON uiSchema can hold as anything
 * @returns - The value of each star to draw, in order
 */
export default function ratingStarValues<S extends StrictRJSFSchema = RJSFSchema>(schema: S, stars: unknown): number[] {
  const limit = Math.floor(Math.max(Math.min(toNumericValue(stars) ?? 5, 5), 1));
  const listed = listedNumbers(schema.enum ?? [schema.const]);
  if (listed.length > 0) {
    return listed.slice(0, limit);
  }
  const bound = (value: unknown, none: number) => toNumericValue(value) ?? none;
  const above = bound(schema.exclusiveMinimum, -Infinity);
  const below = bound(schema.exclusiveMaximum, Infinity);
  const lowest = Math.max(bound(schema.minimum, -Infinity), above);
  const highest = Math.min(bound(schema.maximum, Infinity), below);
  const declaredUnit = Math.max(bound(schema.multipleOf, 0), 0);
  const multipleOf = schema.type === 'integer' ? wholeMultiple(declaredUnit) : declaredUnit;
  const step = multipleOf ? withoutFloatNoise(Math.ceil(withoutFloatNoise(1 / multipleOf)) * multipleOf) : 1;
  const onStep = (value: number, round: (value: number) => number, unit: number) =>
    unit ? withoutFloatNoise(round(withoutFloatNoise(value / unit)) * unit) : value;
  let first = onStep(lowest === -Infinity ? 1 : lowest, Math.ceil, multipleOf);
  if (first <= above) {
    first = withoutFloatNoise(first + (multipleOf || 1));
  }
  const isAllowed = (value: number) => value <= highest && value < below;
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
