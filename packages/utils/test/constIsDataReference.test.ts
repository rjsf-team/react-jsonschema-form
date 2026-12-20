import constIsDataReference from '../src/constIsDataReference.ts';
import type { RJSFSchema } from '../src/index.ts';

describe('constIsDataReference()', () => {
  describe('check if schema contains $data reference', () => {
    it('should return true when the const property contains a $data reference', () => {
      const schema: RJSFSchema = {
        type: 'string',
        const: {
          $data: '/email',
        },
        title: 'Confirm e-mail',
        format: 'email',
      };
      expect(constIsDataReference(schema)).toEqual(true);
    });

    it('should return true for a $data reference on a schema with no type', () => {
      expect(constIsDataReference({ title: 'Confirm', const: { $data: '1/email' } })).toEqual(true);
    });

    it('should return false when the const property does not contain a $data reference', () => {
      const schema: RJSFSchema = {
        type: 'string',
        const: 'hello world',
      };
      expect(constIsDataReference(schema)).toEqual(false);
    });

    it('Should return false when the const property is not present in the schema', () => {
      const schema: RJSFSchema = {
        type: 'string',
      };
      expect(constIsDataReference(schema)).toEqual(false);
    });

    it('Should return false when the $data reference is at the object level.', () => {
      const schema: RJSFSchema = {
        type: 'object',
        properties: {
          $data: {
            type: 'string',
          },
        },
        const: {
          $data: 'Hello World!',
        },
      };
      expect(constIsDataReference(schema)).toEqual(false);
    });

    it('should return false when the schema is invalid', () => {
      const schema = 'hello world' as unknown as RJSFSchema;
      expect(constIsDataReference(schema)).toEqual(false);
    });
  });
});
