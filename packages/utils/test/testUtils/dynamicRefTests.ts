import { createSchemaUtils, JSON_SCHEMA_DRAFT_2020_12 } from '../../src/index.ts';
import type { RJSFSchema, ValidatorType } from '../../src/index.ts';

/** A tree whose `child` is a leaf or what the schema on the way to it says a node is, reached through an extension of
 * it requiring `extra` under `a`, and as it is under `b`
 */
function twoPaths(identity: RJSFSchema): RJSFSchema {
  return {
    $schema: JSON_SCHEMA_DRAFT_2020_12,
    ...identity,
    type: 'object',
    properties: { a: { $ref: 'https://example.com/strict' }, b: { $ref: 'https://example.com/tree' } },
    $defs: {
      tree: {
        $id: 'https://example.com/tree',
        $dynamicAnchor: 'node',
        type: 'object',
        properties: {
          name: { type: 'string' },
          child: {
            anyOf: [
              { title: 'Leaf', type: 'string' },
              { title: 'Node', $dynamicRef: '#node' },
            ],
          },
        },
      },
      strict: {
        $id: 'https://example.com/strict',
        $dynamicAnchor: 'node',
        $ref: 'tree',
        properties: { extra: { type: 'number' } },
        required: ['extra'],
      },
    },
  };
}

const node = { name: 'r', extra: 1, child: { name: 'k', child: 'leaf', junk: true } };
const kept = { name: 'r', child: { name: 'k', child: 'leaf' } };

/** Runs the cases of a root holding a `$dynamicRef` that two fields reach through different schemas, which a validator
 * is handed as the form reads it: with plain `$ref`s. Each validator package passes the validators it makes for a root
 * and the errors its engine reports for a `child` under `a` that lacks `extra`.
 *
 * @param validators - A name and a factory for each kind of validator the package makes for a root schema
 * @param expected - The errors, as `property message`, of a form whose `a` and `b` both hold such a `child`
 */
export default function dynamicRefTests(
  validators: [name: string, validatorFor: (rootSchema: RJSFSchema) => ValidatorType][],
  expected: string[],
) {
  describe.each([
    ['with no `$id`', twoPaths({})],
    ['with an `$id`', twoPaths({ $id: 'https://example.com/form' })],
  ])('a root holding a `$dynamicRef`, %s', (_, schema) => {
    describe.each(validators)('under %s', (_kind, validatorFor) => {
      const validator = validatorFor(schema);
      const schemaUtils = createSchemaUtils({ validator }, schema);
      const errorsOf = (formData: object, validated: RJSFSchema) =>
        validator.validateFormData(formData, validated).errors.map(({ property, message }) => `${property} ${message}`);

      // An engine that binds the anchor to the first schema it meets for the whole call, as Ajv does, reports `b` as
      // it does `a`, or neither, by the order of the two on the root as written
      it.each([
        ['first', { a: node, b: node }],
        ['last', { b: node, a: node }],
      ])('reports the errors of each field alone, with the stricter one validated %s', (_order, formData) => {
        expect(errorsOf(formData, schemaUtils.getRootSchema())).toEqual(expected);
        expect(errorsOf(formData, schemaUtils.retrieveSchema(schema, formData))).toEqual(expected);
      });

      it('checks an option against the root the form reads', () => {
        const root = schemaUtils.getRootSchema();
        const strict = schemaUtils.retrieveSchema(Object(root.properties?.a), node);
        const options: RJSFSchema[] = Object(strict.properties?.child).anyOf;
        expect(schemaUtils.getFirstMatchingOption({ name: 'k', extra: 2 }, options)).toBe(1);
        expect(schemaUtils.getFirstMatchingOption('leaf', options)).toBe(0);
        expect(schemaUtils.getClosestMatchingOption(node.child, options, 0)).toBe(1);
        expect(validator.isValid(root, { a: { ...node, child: 'leaf' }, b: node }, root)).toBe(true);
        expect(validator.isValid(root, { a: node, b: node }, root)).toBe(false);
      });

      it('omits what the fields behind the reference do not render', () => {
        const formData = { a: node, b: node };
        expect(schemaUtils.omitExtraData(schema, formData)).toEqual({ a: { extra: 1, ...kept }, b: kept });
      });
    });
  });
}
