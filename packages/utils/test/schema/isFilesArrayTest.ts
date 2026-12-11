import { UI_WIDGET_KEY, createSchemaUtils } from '../../src/index.ts';
import type { RJSFSchema } from '../../src/index.ts';
import { isFilesArray } from '../../src/schema/index.ts';
import type { TestValidatorType } from './types.ts';

export default function isFilesArrayTest(testValidator: TestValidatorType) {
  describe('isFilesArray()', () => {
    it('returns true if the uiSchema has the "files" widget', () => {
      const schema: RJSFSchema = {};
      const uiSchema = { [UI_WIDGET_KEY]: 'files' };
      expect(isFilesArray({ validator: testValidator }, schema, uiSchema)).toBe(true);
    });
    it('should be true if items have data-url format', () => {
      const schema: RJSFSchema = {
        items: { type: 'string', format: 'data-url' },
      };
      const schemaUtils = createSchemaUtils({ validator: testValidator }, schema);
      expect(schemaUtils.isFilesArray(schema)).toBe(true);
    });
    it('should be false if items is undefined', () => {
      const schema: RJSFSchema = {};
      expect(isFilesArray({ validator: testValidator }, schema)).toBe(false);
    });
    it('should be false for a prefixItems tuple, whose items describe only the items past it', () => {
      const schema: RJSFSchema = { prefixItems: [{ type: 'string' }], items: { type: 'string', format: 'data-url' } };
      expect(isFilesArray({ validator: testValidator }, schema)).toBe(false);
    });
  });
}
