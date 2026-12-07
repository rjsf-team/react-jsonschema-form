import type { ErrorListProps, FormValidation, GenericObjectType, RJSFSchema } from '@rjsf/utils';
import { customizeValidator as customizeV8Validator } from '@rjsf/validator-ajv8';
import { userEvent } from '@testing-library/user-event';
import draft06 from 'ajv/lib/refs/json-schema-draft-06.json' with { type: 'json' };
import type { Mock } from 'vitest';

import type { FormProps } from '../src/index.ts';
import { createFormComponent, elementOf, errorListMessages, submitForm } from './testUtils.tsx';
import type { NoValFormProps } from './testUtils.tsx';

const user = userEvent.setup();

describe('Validation', () => {
  describe('Form integration, v8 validator', () => {
    describe('JSONSchema validation', () => {
      it('should block submit when a matched if/then branch resolves to false', async () => {
        const schema: RJSFSchema = {
          type: 'number',
          if: {
            const: 13,
          },
          then: false,
        };

        const { node, onError, onSubmit } = createFormComponent({
          schema,
          initialFormData: 13,
        });

        await submitForm(node, user, true);

        expect(onSubmit).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledOnce();
        expect(Array.from(node.querySelectorAll('.rjsf-errors li')).map((error) => error.textContent)).toEqual([
          'boolean schema is false',
          'must match "then" schema',
        ]);
      });

      it('live validates a branch not beside an undefined own not', async () => {
        const schema = {
          type: 'object',
          properties: {
            k: { type: 'string' },
            p: { type: 'object', properties: { b: { type: 'number' } }, not: undefined },
          },
          dependentSchemas: { k: { properties: { p: { not: { required: ['b'] } } } } },
        } as RJSFSchema;
        const { node } = createFormComponent({
          schema,
          initialFormData: { k: '1', p: { b: 1 } },
          liveValidate: 'onChange',
        });

        await user.type(elementOf(node, '#root_k'), 'x');

        expect(errorListMessages(node)).toContain('.p must NOT be valid');
      });

      it("live validates a field's own not beside a branch not", async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            k: { type: 'string' },
            p: { type: 'object', properties: { a: { type: 'number' } }, not: { required: ['a'] } },
          },
          dependentSchemas: { k: { properties: { p: { not: { required: ['b'] } } } } },
        };
        const { node } = createFormComponent({
          schema,
          initialFormData: { k: '1', p: { a: 1 } },
          liveValidate: 'onChange',
        });

        await user.type(elementOf(node, '#root_k'), 'x');

        expect(errorListMessages(node)).toContain('.p must NOT be valid');
      });

      describe('Required fields', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['foo'],
          properties: {
            foo: { type: 'string' },
            bar: { type: 'string' },
          },
        };

        let onError: Mock;
        let node: Element;
        beforeEach(async () => {
          const compInfo = createFormComponent({
            schema,
            initialFormData: {
              foo: undefined,
            },
          });
          onError = compInfo.onError;
          node = compInfo.node;
          // forceFireEvent=true: clicking the submit button focuses it, blurring the
          // currently focused field and firing onChange which may mutate formData before
          // the submit handler runs. fireEvent.submit bypasses that side-effect chain.
          await submitForm(node, user, true);
        });

        it('should trigger onError call', () => {
          expect(onError).toHaveBeenLastCalledWith([
            {
              message: "must have required property 'foo'",
              name: 'required',
              params: { missingProperty: 'foo' },
              property: 'foo',
              schemaPath: '#/required',
              stack: "must have required property 'foo'",
              title: '',
            },
          ]);
        });

        it('should render errors', () => {
          expect(node.querySelectorAll('.rjsf-errors li')).toHaveLength(1);
          expect(node.querySelector('.rjsf-errors li')).toHaveTextContent("must have required property 'foo'");
        });
      });

      describe('Min length', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['foo'],
          properties: {
            foo: {
              type: 'string',
              minLength: 10,
            },
          },
        };

        let onError: Mock;
        let node: Element;

        beforeEach(async () => {
          const compInfo = createFormComponent({
            schema,
            initialFormData: {
              foo: '123456789',
            },
          });
          node = compInfo.node;
          onError = compInfo.onError;

          await submitForm(node, user);
        });

        it('should render errors', () => {
          expect(node.querySelectorAll('.rjsf-errors li')).toHaveLength(1);
          expect(node.querySelector('.rjsf-errors li')).toHaveTextContent(
            '.foo must NOT have fewer than 10 characters',
          );
        });

        it('should trigger the onError handler', () => {
          expect(onError).toHaveBeenLastCalledWith([
            {
              message: 'must NOT have fewer than 10 characters',
              name: 'minLength',
              params: { limit: 10 },
              property: '.foo',
              schemaPath: '#/properties/foo/minLength',
              stack: '.foo must NOT have fewer than 10 characters',
              title: '',
            },
          ]);
        });
      });
    });

    describe('Custom Form validation', () => {
      it('should validate a simple string value', async () => {
        const schema: RJSFSchema = { type: 'string' };
        const formData = 'a';

        function customValidate(formData: FormProps['formData'], errors: FormValidation) {
          if (formData !== 'hello') {
            errors.addError('Invalid');
          }
          return errors;
        }

        const { onError, node } = createFormComponent({
          schema,
          customValidate,
          initialFormData: formData,
        });

        await submitForm(node, user);
        expect(onError).toHaveBeenLastCalledWith([{ property: '.', message: 'Invalid', stack: '. Invalid' }]);
      });

      it('should live validate a simple string value when liveValidate is set to true', async () => {
        const schema: RJSFSchema = { type: 'string' };
        const formData = 'a';

        function customValidate(formData: FormProps['formData'], errors: FormValidation) {
          if (formData !== 'hello') {
            errors.addError('Invalid');
          }
          return errors;
        }

        const { onChange, node } = createFormComponent({
          schema,
          customValidate,
          initialFormData: formData,
          liveValidate: 'onChange',
        });

        const input = node.querySelector('input')!;
        await user.clear(input);
        await user.type(input, '1234');

        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({
            errorSchema: { __errors: ['Invalid'] },
            errors: [{ property: '.', message: 'Invalid', stack: '. Invalid' }],
            formData: '1234',
          }),
          'root',
        );
      });

      it.each<[string, RJSFSchema]>([
        ['a schema change', { type: 'string', minLength: 3, title: 'Name' }],
        ['a customValidate change', { type: 'string', minLength: 3 }],
      ])('keeps live validating an edit in a form with no seed across %s', async (change, nextSchema) => {
        const schema: RJSFSchema = { type: 'string', minLength: 3 };
        const { node, rerender } = createFormComponent({ schema, liveValidate: 'onChange' });
        await user.type(elementOf(node, 'input'), 'x');
        const tooShort = 'must NOT have fewer than 3 characters';
        expect(errorListMessages(node)).toEqual([tooShort]);

        rerender({
          schema: nextSchema,
          liveValidate: 'onChange',
          customValidate: change === 'a customValidate change' ? (_, errors) => errors : undefined,
        });

        // The schema's title names the field in the message
        expect(errorListMessages(node)).toEqual([expect.stringContaining(tooShort)]);
      });

      it('re-validates when the customValidate prop changes', () => {
        const schema: RJSFSchema = { type: 'string' };
        function rejectEverything(_: FormProps['formData'], errors: FormValidation) {
          errors.addError('Invalid');
          return errors;
        }
        function acceptEverything(_: FormProps['formData'], errors: FormValidation) {
          return errors;
        }
        const props: NoValFormProps = { schema, initialFormData: 'a', liveValidate: 'onChange' };
        const { node, rerender } = createFormComponent({ ...props, customValidate: acceptEverything });
        expect(node.textContent).not.toContain('Invalid');

        rerender({ ...props, customValidate: rejectEverything });

        expect(node.textContent).toContain('Invalid');
      });

      it('should submit form on valid data', async () => {
        const schema: RJSFSchema = { type: 'string' };
        const formData = 'hello';
        const onSubmit = vi.fn();

        function customValidate(formData: FormProps['formData'], errors: FormValidation) {
          if (formData !== 'hello') {
            errors.addError('Invalid');
          }
          return errors;
        }

        const { node } = createFormComponent({
          schema,
          initialFormData: formData,
          customValidate,
          onSubmit,
        });

        await submitForm(node, user);

        expect(onSubmit).toHaveBeenCalled();
      });

      it('should prevent form submission on invalid data', async () => {
        const schema: RJSFSchema = { type: 'string' };
        const formData = 'a';
        const onSubmit = vi.fn();
        const onError = vi.fn();

        function customValidate(formData: FormProps['formData'], errors: FormValidation) {
          if (formData !== 'hello') {
            errors.addError('Invalid');
          }
          return errors;
        }

        const { node } = createFormComponent({
          schema,
          initialFormData: formData,
          customValidate,
          onSubmit,
          onError,
        });

        await submitForm(node, user);

        expect(onSubmit).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalled();
      });

      it('should validate a simple object', async () => {
        const schema: RJSFSchema = {
          type: 'object',
          properties: {
            pass1: { type: 'string', minLength: 3 },
            pass2: { type: 'string', minLength: 3 },
          },
        };

        const formData = { pass1: 'aaa', pass2: 'b' };

        function customValidate(formData: FormProps['formData'], errors: FormValidation) {
          const { pass1, pass2 } = formData as { pass1: string; pass2: string };
          if (pass1 !== pass2) {
            (errors.pass2 as FormValidation).addError("Passwords don't match");
          }
          return errors;
        }

        const { node, onError } = createFormComponent({
          schema,
          customValidate,
          initialFormData: formData,
        });
        await submitForm(node, user);
        expect(onError).toHaveBeenLastCalledWith([
          {
            message: 'must NOT have fewer than 3 characters',
            name: 'minLength',
            params: { limit: 3 },
            property: '.pass2',
            schemaPath: '#/properties/pass2/minLength',
            stack: '.pass2 must NOT have fewer than 3 characters',
            title: '',
          },
          {
            property: '.pass2',
            message: "Passwords don't match",
            stack: ".pass2 Passwords don't match",
          },
        ]);
      });

      it('should validate an array of object', async () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              pass1: { type: 'string' },
              pass2: { type: 'string' },
            },
          },
        };

        const formData = [
          { pass1: 'a', pass2: 'b' },
          { pass1: 'a', pass2: 'a' },
        ];

        function customValidate(
          formData: FormProps['formData'],
          errors: FormValidation<{ pass1?: string; pass2?: string }[]>,
        ) {
          (formData as GenericObjectType[]).forEach(({ pass1, pass2 }: GenericObjectType, i: number) => {
            if (pass1 !== pass2) {
              errors[i]?.pass2?.addError("Passwords don't match");
            }
          });
          return errors;
        }

        const { node, onError } = createFormComponent({
          schema,
          customValidate,
          initialFormData: formData,
        });

        await submitForm(node, user);
        expect(onError).toHaveBeenLastCalledWith([
          {
            property: '.0.pass2',
            message: "Passwords don't match",
            stack: ".0.pass2 Passwords don't match",
          },
        ]);
      });

      it('should validate a simple array', async () => {
        const schema: RJSFSchema = {
          type: 'array',
          items: {
            type: 'string',
          },
        };

        const formData = ['aaa', 'bbb', 'ccc'];

        function customValidate(formData: FormProps['formData'], errors: FormValidation) {
          if (Array.isArray(formData) && formData.includes('bbb')) {
            errors.addError('Forbidden value: bbb');
          }
          return errors;
        }

        const { node, onError } = createFormComponent({
          schema,
          customValidate,
          initialFormData: formData,
        });
        await submitForm(node, user);
        expect(onError).toHaveBeenLastCalledWith([
          {
            property: '.',
            message: 'Forbidden value: bbb',
            stack: '. Forbidden value: bbb',
          },
        ]);
      });
    });

    describe('showErrorList prop validation', () => {
      describe('Required fields', () => {
        const schema: RJSFSchema = {
          type: 'object',
          required: ['foo'],
          properties: {
            foo: { type: 'string' },
            bar: { type: 'string' },
          },
        };

        let onError: Mock;
        let node: Element;
        beforeEach(async () => {
          const compInfo = createFormComponent({
            schema,
            initialFormData: {
              foo: undefined,
            },
            showErrorList: false,
          });
          node = compInfo.node;
          onError = compInfo.onError;

          // forceFireEvent=true: clicking the submit button focuses it, blurring the
          // currently focused field and firing onChange which may mutate formData before
          // the submit handler runs. fireEvent.submit bypasses that side-effect chain.
          await submitForm(node, user, true);
        });

        it('should not render error list if showErrorList prop true', () => {
          expect(node.querySelectorAll('.rjsf-errors li')).toHaveLength(0);
        });

        it('should trigger onError call', () => {
          expect(onError).toHaveBeenLastCalledWith([
            {
              message: "must have required property 'foo'",
              name: 'required',
              params: { missingProperty: 'foo' },
              property: 'foo',
              schemaPath: '#/required',
              stack: "must have required property 'foo'",
              title: '',
            },
          ]);
        });

        it('renders the error list after the fields when showErrorList is bottom', async () => {
          const { node: bottomNode } = createFormComponent({ schema, initialFormData: {}, showErrorList: 'bottom' });
          await submitForm(bottomNode, user, true);

          expect(bottomNode.firstElementChild).not.toHaveClass('rjsf-errors');
          expect(bottomNode.lastElementChild).toHaveClass('rjsf-errors');
        });
      });
    });

    describe('Custom ErrorList', () => {
      const schema: RJSFSchema = {
        type: 'string',
        minLength: 1,
      };

      const uiSchema = {
        foo: 'bar',
      };

      const formData = 0;

      const CustomErrorList = ({
        errors,
        errorSchema,
        schema,
        uiSchema,
        registry: {
          formContext: { className },
        },
      }: ErrorListProps<unknown, RJSFSchema, { className?: string }>) => (
        <div>
          <div className='CustomErrorList'>{errors.length} custom</div>
          <div className='ErrorSchema'>{errorSchema.__errors?.[0]}</div>
          <div className='Schema'>{schema.type}</div>
          <div className='UiSchema'>{String(uiSchema?.foo)}</div>
          <div className={className} />
        </div>
      );

      it('should use CustomErrorList', async () => {
        const { node } = createFormComponent({
          schema,
          uiSchema,
          liveValidate: 'onChange',
          initialFormData: formData,
          templates: { ErrorListTemplate: CustomErrorList },
          formContext: { className: 'foo' },
        });

        // trigger the errors by submitting the form since initial render no longer shows them
        await submitForm(node, user);
        expect(node.querySelectorAll('.CustomErrorList')).toHaveLength(1);
        expect(node.querySelector('.CustomErrorList')).toHaveTextContent('1 custom');
        expect(node.querySelectorAll('.ErrorSchema')).toHaveLength(1);
        expect(node.querySelector('.ErrorSchema')).toHaveTextContent('must be string');
        expect(node.querySelectorAll('.Schema')).toHaveLength(1);
        expect(node.querySelector('.Schema')).toHaveTextContent('string');
        expect(node.querySelectorAll('.UiSchema')).toHaveLength(1);
        expect(node.querySelector('.UiSchema')).toHaveTextContent('bar');
        expect(node.querySelectorAll('.foo')).toHaveLength(1);
      });
    });
    describe('Custom meta schema', () => {
      let onError: Mock;
      let node: Element;
      const formData = {
        datasetId: 'no err',
      };

      const schema: RJSFSchema = {
        $ref: '#/definitions/Dataset',
        $schema: 'http://json-schema.org/draft-06/schema#',
        definitions: {
          Dataset: {
            properties: {
              datasetId: {
                pattern: '\\d+',
                type: 'string',
              },
            },
            required: ['datasetId'],
            type: 'object',
          },
        },
      };

      beforeEach(async () => {
        const validator = customizeV8Validator({
          additionalMetaSchemas: [draft06],
        });
        const withMetaSchema = createFormComponent(
          {
            schema,
            initialFormData: formData,
            liveValidate: 'onChange',
          },
          validator,
        );
        node = withMetaSchema.node;
        onError = withMetaSchema.onError;
        await submitForm(node, user);
      });
      it('should be used to validate schema', async () => {
        expect(node.querySelectorAll('.rjsf-errors li')).toHaveLength(1);
        expect(onError).toHaveBeenLastCalledWith([
          {
            message: 'must match pattern "\\d+"',
            name: 'pattern',
            params: { pattern: '\\d+' },
            property: '.datasetId',
            schemaPath: '#/definitions/Dataset/properties/datasetId/pattern',
            stack: '.datasetId must match pattern "\\d+"',
            title: '',
          },
        ]);
        onError.mockClear();

        const input = node.querySelector('input')!;
        await user.clear(input);
        await user.type(input, '1234');
        expect(node.querySelectorAll('.rjsf-errors li')).toHaveLength(0);
        expect(onError).not.toHaveBeenCalled();
      });
    });
  });
});
