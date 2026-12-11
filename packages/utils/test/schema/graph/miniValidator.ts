import { deepEquals, isObject } from '../../../src/index.ts';
import type { RJSFSchema, ValidatorType } from '../../../src/index.ts';

function typeMatches(type: unknown, data: unknown): boolean {
  if (Array.isArray(type)) {
    return type.some((entry) => typeMatches(entry, data));
  }
  switch (type) {
    case 'object':
      return isObject(data);
    case 'array':
      return Array.isArray(data);
    case 'string':
      return typeof data === 'string';
    case 'number':
      return typeof data === 'number';
    case 'integer':
      return Number.isInteger(data);
    case 'boolean':
      return typeof data === 'boolean';
    case 'null':
      return data === null;
    default:
      return true;
  }
}

function resolvePointer(root: unknown, ref: string): unknown {
  return ref
    .slice(2)
    .split('/')
    .filter((token) => token !== '')
    .map((token) => decodeURIComponent(token).replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce<unknown>(
      (current, token) => (typeof current === 'object' && current !== null ? Reflect.get(current, token) : undefined),
      root,
    );
}

/** Checks `data` against `schema` for the keywords the graph tests use: `$ref` into the root, `type`, `const`, `enum`,
 * `required`, `properties`, `items`, `minItems`, `minimum`, `maximum`, `maxLength`, `not`, `allOf`, `anyOf`, `oneOf` and
 * `if`/`then`/`else`, and an `additionalProperties: false` where `options` asks for it. It stands in for a real validator, which `@rjsf/utils` cannot depend on.
 */
export function check(
  schema: unknown,
  data: unknown,
  root: unknown,
  active: readonly unknown[] = [],
  options: MiniValidatorOptions = {},
): boolean {
  if (typeof schema === 'boolean') {
    return schema;
  }
  // A schema that refers back to itself on the same data, such as `anyOf: [{ $ref: self }]`, fails that branch
  // rather than recursing without end
  if (!isObject(schema) || active.includes(schema)) {
    return !isObject(schema);
  }
  const inner = [...active, schema];
  const sub = (entry: unknown, value: unknown) => check(entry, value, root, value === data ? inner : [], options);
  const all = (schemas: unknown) => (Array.isArray(schemas) ? schemas : []).map((entry) => sub(entry, data));
  const checks: boolean[] = [
    typeof schema.$ref !== 'string' || sub(resolvePointer(root, schema.$ref), data),
    !('type' in schema) || typeMatches(schema.type, data),
    !('const' in schema) || deepEquals(schema.const, data),
    !Array.isArray(schema.enum) || schema.enum.some((value: unknown) => deepEquals(value, data)),
    !isObject(data) ||
      !Array.isArray(schema.required) ||
      schema.required.every((key: unknown) => typeof key === 'string' && data[key] !== undefined),
    !isObject(data) ||
      !isObject(schema.properties) ||
      Object.entries(schema.properties).every(([key, value]) => !(key in data) || sub(value, data[key])),
    !options.closesObjects ||
      !isObject(data) ||
      schema.additionalProperties !== false ||
      Object.keys(data).every((key) => isObject(schema.properties) && Object.hasOwn(schema.properties, key)),
    !Array.isArray(data) || !isObject(schema.items) || data.every((row) => sub(schema.items, row)),
    !Array.isArray(data) || typeof schema.minItems !== 'number' || data.length >= schema.minItems,
    typeof data !== 'number' || typeof schema.minimum !== 'number' || data >= schema.minimum,
    typeof data !== 'number' || typeof schema.maximum !== 'number' || data <= schema.maximum,
    typeof data !== 'string' || typeof schema.maxLength !== 'number' || data.length <= schema.maxLength,
    !('not' in schema) || !sub(schema.not, data),
    all(schema.allOf).every(Boolean),
    !Array.isArray(schema.anyOf) || all(schema.anyOf).some(Boolean),
    !Array.isArray(schema.oneOf) || all(schema.oneOf).filter(Boolean).length === 1,
    !('if' in schema) || (sub(schema.if, data) ? sub(schema.then ?? true, data) : sub(schema.else ?? true, data)),
  ];
  return checks.every(Boolean);
}

/** What `check()` reads beyond the keywords it always reads */
export interface MiniValidatorOptions {
  /** Whether an `additionalProperties: false` rejects the keys its `properties` don't name, which most tests here leave
   * unread, as they were written to */
  closesObjects?: boolean;
}

/** A validator whose `isValid()` is `check()`, counting its calls */
export function miniValidator(options: MiniValidatorOptions = {}): ValidatorType & { calls: number } {
  const validator = {
    calls: 0,
    validateFormData: () => ({ errors: [], errorSchema: {} }),
    isValid: (schema: RJSFSchema, data: unknown, root: RJSFSchema) => {
      validator.calls += 1;
      return check(schema, data, root, [], options);
    },
    rawValidation: () => ({}),
  };
  return validator;
}
