// Copied by `v7-diff` into a directory that has one major version of `@rjsf/utils` and `@rjsf/validator-ajv8`
// installed, and run there, so it imports nothing from this package and only types from anywhere.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

/** One schema to compare, with the form data to compare it on */
export interface DiffCase {
  name: string;
  schema: object;
  /** The form data to compute on, each in turn; one run with none where it is left out */
  formData?: unknown[];
  /** v6's `experimental_defaultFormStateBehavior` */
  v6Options?: object;
  /** Spread into v7's `SchemaContext`, such as `defaultFormStateBehavior` */
  v7Options?: object;
}

/** What one major version computes for one case and form data, as JSON */
export interface CaseResult {
  name: string;
  sample: number;
  defaults: unknown;
  /** The schema each field is rendered from, nested as the fields are, with one entry in `items` per item in the data */
  retrieved: unknown;
  /** One that names no keyword, as of a schema the validator can't compile, is known by its text alone */
  errors: { property?: string; name?: string; stack?: string }[];
  /** The message of what the version threw computing this sample, where it threw */
  thrown?: string;
}

interface SchemaUtils {
  getRootSchema(): object;
  getDefaultFormState(schema: object, formData?: unknown): unknown;
  retrieveSchema(schema: object, formData?: unknown): unknown;
}

/** The parts of `@rjsf/utils` and `@rjsf/validator-ajv8` read here, which v6 and v7 share but for `createSchemaUtils` */
export interface RjsfApi {
  createSchemaUtils: (...args: unknown[]) => SchemaUtils;
  customizeValidator: (options: { AjvClass?: unknown }) => {
    validateFormData(formData: unknown, schema: object): { errors: CaseResult['errors'] };
  };
  /** The Ajv class of each draft but draft-07, the default validator's, by its `$schema` */
  ajvClasses?: Record<string, unknown>;
}

/** Stands for an `undefined` array item, which JSON would write as the `null` another version may compute there */
const UNDEFINED = '$undefined';

/** JSON drops the symbol keys `retrieveSchema()` marks a schema with, in v6 and v7 alike. A root `undefined` stays
 * one, which the output leaves out, so it isn't read as a `null` */
const asJson = (value: unknown, refs?: Map<unknown, unknown>): unknown =>
  value === undefined
    ? undefined
    : JSON.parse(
        JSON.stringify(value, (key, held: unknown) => {
          if (Array.isArray(held)) {
            return held.map((item: unknown) => (item === undefined ? UNDEFINED : item));
          }
          return key === '$ref' ? (refs?.get(held) ?? held) : held;
        }),
      );

/**
 * Each `$ref` of a root schema as `getRootSchema()` holds it, to the one written there. v6 makes a 2020-12 schema's
 * `$ref`s absolute against its `$id`s, so one left in a retrieved schema would differ from v7's though both name the same.
 * One written with the root's own `$id` is given without it, since v6 no longer tells the two apart
 */
function writtenRefs(root: unknown, schema: unknown, id = '', refs = new Map<unknown, unknown>()) {
  if (typeof schema === 'object' && schema !== null) {
    for (const [key, written] of Object.entries(schema)) {
      const held = (root as Record<string, unknown>)[key];
      if (key === '$ref') {
        refs.set(
          held,
          typeof written === 'string' && written.startsWith(`${id}#`) ? written.slice(id.length) : written,
        );
      } else {
        writtenRefs(held, written, id, refs);
      }
    }
  }
  return refs;
}

/**
 * The schema each field is rendered from. v6's `retrieveSchema()` resolves a nested `$ref` and v7's leaves it for the
 * field to, so each field's schema is retrieved on its own, as a form does. It goes no deeper than the data, since a
 * recursive schema has no end.
 */
function retrieveFields(utils: SchemaUtils, schema: unknown, data: unknown): unknown {
  if (typeof schema !== 'object' || schema === null) {
    return schema;
  }
  const { properties, items, additionalItems, ...fields } = utils.retrieveSchema(schema, data) as {
    properties?: Record<string, unknown>;
    items?: unknown;
    additionalItems?: unknown;
    [keyword: string]: unknown;
  };
  if (properties && typeof data === 'object' && data !== null) {
    const values = data as Record<string, unknown>;
    fields.properties = Object.fromEntries(
      Object.entries(properties).map(([key, property]) => [key, retrieveFields(utils, property, values[key])]),
    );
  }
  if (Array.isArray(data)) {
    const each = (item: unknown, values: unknown[]) =>
      (values.length > 0 ? values : [undefined]).map((value) => retrieveFields(utils, item, value));
    if (Array.isArray(items)) {
      fields.items = items.map((item, index) => retrieveFields(utils, item, data[index]));
    } else if (items !== undefined) {
      fields.items = each(items, data);
    }
    if (additionalItems !== undefined) {
      fields.additionalItems = each(additionalItems, Array.isArray(items) ? data.slice(items.length) : []);
    }
  }
  return fields;
}

export function runCases(
  { createSchemaUtils, customizeValidator, ajvClasses = {} }: RjsfApi,
  cases: DiffCase[],
  major: 6 | 7,
): CaseResult[] {
  return cases.flatMap(({ name, schema, formData = [undefined], v6Options = {}, v7Options = {} }) => {
    const { $schema, $id } = schema as { $schema?: unknown; $id?: string };
    // Ajv holds a schema by its `$id`, so a shared validator checks a case against an earlier one's of the same `$id`
    const validator = customizeValidator({ AjvClass: ajvClasses[String($schema).replace(/#$/, '')] });
    return formData.map((data, sample) => {
      // One sample a version throws on is a difference to report, not a reason to lose every other case
      try {
        const utils =
          major === 6
            ? createSchemaUtils(validator, schema, v6Options)
            : createSchemaUtils({ ...v7Options, validator }, schema);
        // What `Form` computes from: v6 makes a 2020-12 schema's `$ref`s absolute against its `$id` here
        const root = utils.getRootSchema();
        const defaults = utils.getDefaultFormState(root, data);
        // A JSON copy, as each version's `Form` validates, so a key or item left `undefined` raises no error of its own
        const validated: unknown = defaults === undefined ? undefined : JSON.parse(JSON.stringify(defaults));
        const errors = validator
          .validateFormData(validated, root)
          .errors.map(({ property, name: keyword, stack }) => (keyword ? { property, name: keyword } : { stack }));
        return {
          name,
          sample,
          defaults: asJson(defaults),
          retrieved: asJson(retrieveFields(utils, root, defaults), writtenRefs(root, schema, $id)),
          errors,
        };
      } catch (error) {
        const thrown = error instanceof Error ? error.message : String(error);
        return { name, sample, defaults: null, retrieved: null, errors: [], thrown };
      }
    });
  });
}

// `node v7DiffRunner.js <cases.json> <6|7>` prints the results as JSON
if (import.meta.main) {
  const [casesFile, major] = process.argv.slice(2);
  // Named through variables, so the type checker doesn't read this workspace's v7 types for either version
  const utilsName = '@rjsf/utils';
  const validatorName = '@rjsf/validator-ajv8';
  const [utils, validatorModule] = (await Promise.all([import(utilsName), import(validatorName)])) as [
    Pick<RjsfApi, 'createSchemaUtils'>,
    Pick<RjsfApi, 'customizeValidator'>,
  ];
  // The validator's own Ajv, wherever npm put it
  const { resolve } = createRequire(import.meta.resolve(validatorName));
  const ajvClass = async (draft: string) =>
    ((await import(pathToFileURL(resolve(`ajv/dist/${draft}.js`)).href)) as { default: unknown }).default;
  const cases = JSON.parse(readFileSync(casesFile, 'utf8')) as DiffCase[];
  const api = {
    createSchemaUtils: utils.createSchemaUtils,
    customizeValidator: validatorModule.customizeValidator,
    ajvClasses: {
      'https://json-schema.org/draft/2019-09/schema': await ajvClass('2019'),
      'https://json-schema.org/draft/2020-12/schema': await ajvClass('2020'),
    },
  };
  process.stdout.write(JSON.stringify(runCases(api, cases, major === '6' ? 6 : 7)));
}
