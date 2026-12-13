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

/** Where a check fails: the data path, in `RJSFValidationError.property` notation, and the schema path of the keyword */
interface Failure {
  readonly property: string;
  readonly schemaPath: string;
}

/** Returns where `data` fails `schema`, for the keywords the graph tests use: `$ref` into the root, `type`, `const`,
 * `enum`, `required`, `properties`, `items`, `minItems`, `minimum`, `maximum`, `maxLength`, `not`, `allOf`, `anyOf`,
 * `oneOf` and `if`/`then`/`else`, and an `additionalProperties: false` where `options` asks for it. An applicator other
 * than `allOf` or `if` fails as itself, without the failures of its subschemas. It stands in for a real validator, which
 * `@rjsf/utils` cannot depend on.
 */
function failures(
  schema: unknown,
  data: unknown,
  root: unknown,
  active: readonly unknown[],
  options: MiniValidatorOptions,
  at: Failure,
): Failure[] {
  const failsAt = (keyword: string, holds: boolean, property = at.property): Failure[] =>
    holds ? [] : [{ property, schemaPath: `${at.schemaPath}/${keyword}` }];
  if (typeof schema === 'boolean') {
    return schema ? [] : [at];
  }
  // A schema that refers back to itself on the same data, such as `anyOf: [{ $ref: self }]`, fails that branch
  // rather than recursing without end
  if (!isObject(schema) || active.includes(schema)) {
    return isObject(schema) ? [at] : [];
  }
  const inner = [...active, schema];
  const below = (entry: unknown, value: unknown, where: Failure) =>
    failures(entry, value, root, value === data ? inner : [], options, where);
  const sub = (entry: unknown, value: unknown) => below(entry, value, at).length === 0;
  const all = (schemas: unknown) => (Array.isArray(schemas) ? schemas : []).map((entry) => sub(entry, data));
  // The branch an `if` takes fails with its own failures and the `if` beside them, as Ajv reports it
  const branchFailures = () => {
    if (!('if' in schema)) {
      return [];
    }
    const branch = sub(schema.if, data) ? 'then' : 'else';
    const taken = below(schema[branch] ?? true, data, { ...at, schemaPath: `${at.schemaPath}/${branch}` });
    return taken.length === 0 ? [] : [...taken, ...failsAt('if', false)];
  };
  return [
    ...(typeof schema.$ref === 'string'
      ? below(resolvePointer(root, schema.$ref), data, { ...at, schemaPath: schema.$ref })
      : []),
    ...failsAt('type', !('type' in schema) || typeMatches(schema.type, data)),
    ...failsAt('const', !('const' in schema) || deepEquals(schema.const, data)),
    ...failsAt('enum', !Array.isArray(schema.enum) || schema.enum.some((value: unknown) => deepEquals(value, data))),
    ...(isObject(data) && Array.isArray(schema.required)
      ? schema.required.flatMap((key: unknown) =>
          failsAt('required', typeof key === 'string' && data[key] !== undefined, `${at.property}.${String(key)}`),
        )
      : []),
    ...(isObject(data) && isObject(schema.properties)
      ? Object.entries(schema.properties).flatMap(([key, value]) =>
          key in data
            ? below(value, data[key], {
                property: `${at.property}.${key}`,
                schemaPath: `${at.schemaPath}/properties/${key}`,
              })
            : [],
        )
      : []),
    ...failsAt(
      'additionalProperties',
      !options.closesObjects ||
        !isObject(data) ||
        schema.additionalProperties !== false ||
        Object.keys(data).every((key) => isObject(schema.properties) && Object.hasOwn(schema.properties, key)),
    ),
    ...(Array.isArray(data) && isObject(schema.items)
      ? data.flatMap((row, index) =>
          below(schema.items, row, { property: `${at.property}.${index}`, schemaPath: `${at.schemaPath}/items` }),
        )
      : []),
    ...failsAt(
      'minItems',
      !Array.isArray(data) || typeof schema.minItems !== 'number' || data.length >= schema.minItems,
    ),
    ...failsAt('minimum', typeof data !== 'number' || typeof schema.minimum !== 'number' || data >= schema.minimum),
    ...failsAt('maximum', typeof data !== 'number' || typeof schema.maximum !== 'number' || data <= schema.maximum),
    ...failsAt(
      'maxLength',
      typeof data !== 'string' || typeof schema.maxLength !== 'number' || data.length <= schema.maxLength,
    ),
    ...failsAt('not', !('not' in schema) || !sub(schema.not, data)),
    ...(Array.isArray(schema.allOf)
      ? schema.allOf.flatMap((entry: unknown, index: number) =>
          below(entry, data, { ...at, schemaPath: `${at.schemaPath}/allOf/${index}` }),
        )
      : []),
    ...failsAt('anyOf', !Array.isArray(schema.anyOf) || all(schema.anyOf).some(Boolean)),
    ...failsAt('oneOf', !Array.isArray(schema.oneOf) || all(schema.oneOf).filter(Boolean).length === 1),
    ...branchFailures(),
  ];
}

/** Checks `data` against `schema`, see `failures()` */
export function check(
  schema: unknown,
  data: unknown,
  root: unknown,
  active: readonly unknown[] = [],
  options: MiniValidatorOptions = {},
): boolean {
  return failures(schema, data, root, active, options, { property: '', schemaPath: '#' }).length === 0;
}

/** What `check()` reads beyond the keywords it always reads */
export interface MiniValidatorOptions {
  /** Whether an `additionalProperties: false` rejects the keys its `properties` don't name, which most tests here leave
   * unread, as they were written to */
  closesObjects?: boolean;
}

/** A validator whose `isValid()` is `check()`, counting its calls, and whose `validateFormData()` lists the
 * `failures()` of the data against the schema as its root
 */
export function miniValidator(options: MiniValidatorOptions = {}): ValidatorType & { calls: number } {
  const validator = {
    calls: 0,
    validateFormData: (
      data: unknown,
      schema: RJSFSchema,
      _customValidate?: unknown,
      _transformErrors?: unknown,
      _uiSchema?: unknown,
      _getCustomValidateFormData?: unknown,
      getFieldTitle?: (path: string[]) => string | undefined,
    ) => ({
      // Titled as a real validator titles them, by the field each is on
      errors: failures(schema, data, schema, [], options, { property: '', schemaPath: '#' }).map(
        ({ property, schemaPath }) => ({
          property,
          schemaPath,
          name: schemaPath.split('/').at(-1),
          stack: property,
          title: getFieldTitle?.(property.split('.').slice(1)),
        }),
      ),
      errorSchema: {},
    }),
    isValid: (schema: RJSFSchema, data: unknown, root: RJSFSchema) => {
      validator.calls += 1;
      return check(schema, data, root, [], options);
    },
    rawValidation: () => ({}),
  };
  return validator;
}
