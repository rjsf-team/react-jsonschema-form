// Copied by `v7-diff` into a directory that has one major version of `@rjsf/utils` and `@rjsf/validator-ajv8`
// installed, and run there, so it imports nothing from this package and only types from anywhere.
import { readFileSync } from 'node:fs';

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
  retrieved: unknown;
  errors: { property?: string; name?: string }[];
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
  customizeValidator: () => {
    validateFormData(formData: unknown, schema: object): { errors: CaseResult['errors'] };
  };
}

/** JSON drops the symbol keys `retrieveSchema()` marks a schema with, in v6 and v7 alike. A root `undefined` stays
 * one, which the output leaves out, so it isn't read as a `null` */
const asJson = (value: unknown): unknown => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

export function runCases(
  { createSchemaUtils, customizeValidator }: RjsfApi,
  cases: DiffCase[],
  major: 6 | 7,
): CaseResult[] {
  return cases.flatMap(({ name, schema, formData = [undefined], v6Options = {}, v7Options = {} }) => {
    // Ajv holds a schema by its `$id`, so a shared validator checks a case against an earlier one's of the same `$id`
    const validator = customizeValidator();
    return formData.map((data, sample) => {
      // One sample a version throws on is a difference to report, not a reason to lose every other case
      try {
        const utils =
          major === 6
            ? createSchemaUtils(validator, schema, v6Options)
            : createSchemaUtils({ validator, ...v7Options }, schema);
        // What `Form` computes from: v6 makes a 2020-12 schema's `$ref`s absolute against its `$id` here
        const root = utils.getRootSchema();
        const defaults = utils.getDefaultFormState(root, data);
        const errors = validator
          .validateFormData(defaults, root)
          .errors.map(({ property, name: keyword }) => ({ property, name: keyword }));
        return {
          name,
          sample,
          defaults: asJson(defaults),
          retrieved: asJson(utils.retrieveSchema(root, defaults)),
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
  const cases = JSON.parse(readFileSync(casesFile, 'utf8')) as DiffCase[];
  const api = { createSchemaUtils: utils.createSchemaUtils, customizeValidator: validatorModule.customizeValidator };
  process.stdout.write(JSON.stringify(runCases(api, cases, major === '6' ? 6 : 7)));
}
