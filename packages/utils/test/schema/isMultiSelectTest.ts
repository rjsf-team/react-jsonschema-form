import { createSchemaUtils } from '../../src/index.ts';
import type { RJSFSchema } from '../../src/index.ts';
import { isMultiSelect } from '../../src/schema/index.ts';
import type { TestValidatorType } from './types.ts';

export default function isMultiSelectTest(testValidator: TestValidatorType) {
  describe('isMultiSelect()', () => {
    describe('uniqueItems is true', () => {
      describe('schema items enum is an array', () => {
        it('should be true', () => {
          const schema: RJSFSchema = {
            items: { enum: ['foo', 'bar'] },
            uniqueItems: true,
          };
          expect(isMultiSelect({ validator: testValidator }, schema)).toBe(true);
        });
      });
      it('should be false if items is undefined', () => {
        const schema: RJSFSchema = {};
        expect(isMultiSelect({ validator: testValidator }, schema)).toBe(false);
      });
      it('should be false for a prefixItems tuple, whose items describe only the items past it', () => {
        const schema: RJSFSchema = {
          prefixItems: [{ type: 'string' }],
          items: { enum: ['foo', 'bar'] },
          uniqueItems: true,
        };
        expect(isMultiSelect({ validator: testValidator }, schema)).toBe(false);
      });
      describe('schema items enum is not an array', () => {
        it('should be false if oneOf/anyOf is not in items schema', () => {
          const schema: RJSFSchema = { items: {}, uniqueItems: true };
          expect(isMultiSelect({ validator: testValidator }, schema)).toBe(false);
        });
        it('should be false if oneOf/anyOf schemas are not all constants', () => {
          const schema: RJSFSchema = {
            items: {
              oneOf: [{ type: 'string', enum: ['Foo'] }, { type: 'string' }],
            },
            uniqueItems: true,
          };
          expect(isMultiSelect({ validator: testValidator }, schema)).toBe(false);
        });
        it('should be true if oneOf/anyOf schemas are all constants', () => {
          const schema: RJSFSchema = {
            items: {
              oneOf: [
                { type: 'string', enum: ['Foo'] },
                { type: 'string', enum: ['Foo'] },
              ],
            },
            uniqueItems: true,
          };
          expect(isMultiSelect({ validator: testValidator }, schema)).toBe(true);
        });
      });
      it('should retrieve reference schema definitions', () => {
        const schema: RJSFSchema = {
          definitions: {
            FooItem: { type: 'string', enum: ['foo'] },
          },
          items: { $ref: '#/definitions/FooItem' },
          uniqueItems: true,
        };
        const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
        expect(schemaUtils.isMultiSelect(schema)).toBe(true);
      });
    });
    it('should be false if uniqueItems is false', () => {
      const schema: RJSFSchema = {
        items: { enum: ['foo', 'bar'] },
        uniqueItems: false,
      };
      expect(isMultiSelect({ validator: testValidator }, schema)).toBe(false);
    });
    it('should be true for constant item options written as $refs', () => {
      const colors: RJSFSchema = {
        type: 'array',
        uniqueItems: true,
        items: { anyOf: [{ $ref: '#/definitions/red' }, { $ref: '#/definitions/blue' }] },
      };
      const rootSchema: RJSFSchema = {
        definitions: { red: { const: 'red' }, blue: { const: 'blue' } },
        type: 'object',
        properties: { colors },
      };
      expect(createSchemaUtils({ validator: testValidator }, rootSchema).isMultiSelect(colors)).toBe(true);
    });
  });
}
