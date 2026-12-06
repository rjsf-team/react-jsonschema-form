import type { ChangeEvent, ComponentType, FocusEvent, ReactElement } from 'react';
import { forwardRef, memo } from 'react';
import {
  DEFAULT_ID_PREFIX,
  ErrorSchemaBuilder,
  getUiOptions,
  LOOKUP_MAP_NAME,
  ONE_OF_KEY,
  PROPERTIES_KEY,
  toFieldPath,
  fieldPathToId,
  fieldPathToList,
  ROOT_FIELD_PATH,
  UI_FIELD_KEY,
  UI_GLOBAL_OPTIONS_KEY,
  getByPath,
  hasByPath,
  toPath,
  UI_OPTIONS_KEY,
  createSchemaUtils,
} from '@rjsf/utils';
import type {
  ErrorSchema,
  FieldPath,
  FieldPathList,
  FieldProps,
  GenericObjectType,
  GridTemplateProps,
  Registry,
  RJSFSchema,
  UiSchema,
} from '@rjsf/utils';
import validator from '@rjsf/validator-ajv8';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { MockInstance } from 'vitest';

import LayoutGridField, {
  computeArraySchemasIfPresent,
  computeFieldUiSchema,
  computeUIComponentPropsFromGridSchema,
  conditionMatches,
  findChildrenAndProps,
  getCustomRenderComponent,
  getSchemaDetailsForField,
  GridType,
  LAYOUT_GRID_OPTION,
  Operators,
} from '../src/components/fields/LayoutGridField.tsx';
import type { LayoutGridFieldProps } from '../src/components/fields/LayoutGridField.tsx';
import { getTestRegistry } from '../src/testing.ts';
import { SAMPLE_SCHEMA, sampleUISchema, SIMPLE_ONEOF, SIMPLE_ONEOF_OPTIONS } from './testData/layoutData.ts';
import { createFormComponent, setupConsoleErrorSuppression, setupConsoleWarnSuppression } from './testUtils.tsx';

const ColumnWidth3 = 'col-xs-3';
const ColumnWidth4 = 'col-xs-4';
const ColumnWidth6 = 'col-xs-6';
const ColumnWidth9 = 'col-xs-9';
const ColumnWidthAll = 'col-xs-12';

const readonlySchema: RJSFSchema = {
  title: 'Readonly fields in schema',
  type: 'object',
  properties: {
    roString: {
      type: 'string',
      readOnly: true,
    },
    string: {
      type: 'string',
    },
    stringSelect: {
      type: 'string',
      oneOf: [
        {
          const: '1',
          title: 'One',
        },
        {
          const: '2',
          title: 'Two',
        },
      ],
    },
    nested: {
      type: 'object',
      readOnly: true,
      properties: {
        roNumber: {
          type: 'number',
        },
        number: {
          type: 'number',
          readOnly: false,
        },
      },
      required: ['number'],
    },
  },
  required: ['string'],
};
const readonlyUISchema: UiSchema = {
  'ui:field': 'LayoutGridField',
  'ui:layoutGrid': {
    'ui:row': {
      children: [
        {
          'ui:col': {
            className: ColumnWidth4,
            children: ['roString', 'stringSelect', 'nested.roNumber'],
          },
        },
        {
          'ui:col': {
            className: ColumnWidth6,
            children: ['string', 'nested.number'],
          },
        },
      ],
    },
  },
  roString: {
    'ui:readonly': false,
  },
  string: {
    'ui:readonly': true,
  },
};

const gridFormSchema = {
  type: 'object',
  properties: {
    person: { title: 'Person', $ref: '#/definitions/Person' },
    employment: {
      title: 'Employment',
      discriminator: {
        propertyName: 'job_type',
      },
      oneOf: [{ $ref: '#/definitions/Company' }, { $ref: '#/definitions/Education' }, { $ref: '#/definitions/Other' }],
    },
  },
  definitions: {
    PersonName: {
      type: 'object',
      properties: {
        first: {
          title: 'First Name',
          minLength: 1,
          maxLength: 200,
          type: 'string',
        },
        middle: {
          title: 'Middle',
          minLength: 1,
          maxLength: 200,
          type: 'string',
        },
        last: {
          title: 'Last Name',
          minLength: 1,
          maxLength: 1000,
          type: 'string',
        },
      },
      required: ['first', 'last'],
    },
    Race: {
      title: 'Race',
      type: 'array',
      items: {
        type: 'string',
        oneOf: [
          {
            const: 'native_american',
            title: 'American Indian / Alaska Native',
          },
          {
            const: 'asian',
            title: 'Asian',
          },
          {
            const: 'black',
            title: 'Black / African American',
          },
          {
            const: 'pacific_islander',
            title: 'Native Hawaiian / Other Pacific Islander',
          },
          {
            const: 'white',
            title: 'White',
          },
        ],
      },
      uniqueItems: true,
    },
    Person: {
      type: 'object',
      properties: {
        name: { $ref: '#/definitions/PersonName' },
        birth_date: {
          title: 'Date of Birth',
          type: 'string',
          format: 'date',
        },
        race: {
          title: 'Race',
          description: '(Check all that apply)',
          $ref: '#/definitions/Race',
        },
        address: {
          title: 'Address',
          $ref: '#/definitions/Address',
        },
      },
      required: ['name', 'birth_date', 'race', 'address'],
    },
    StateAbrv: {
      title: 'StateAbrv',
      enum: [
        'AL',
        'AK',
        'AS',
        'AZ',
        'AR',
        'CA',
        'CO',
        'CT',
        'DE',
        'DC',
        'FL',
        'GA',
        'GU',
        'HI',
        'ID',
        'IL',
        'IN',
        'IA',
        'KS',
        'KY',
        'LA',
        'ME',
        'MD',
        'MA',
        'MI',
        'MN',
        'MS',
        'MO',
        'MT',
        'NE',
        'NV',
        'NH',
        'NJ',
        'NM',
        'NY',
        'NC',
        'ND',
        'MP',
        'OH',
        'OK',
        'OR',
        'PA',
        'PR',
        'RI',
        'SC',
        'SD',
        'TN',
        'TX',
        'UT',
        'VT',
        'VA',
        'VI',
        'WA',
        'WV',
        'WI',
        'WY',
      ],
      type: 'string',
    },
    Address: {
      type: 'object',
      properties: {
        line_1: {
          title: 'Address',
          minLength: 1,
          maxLength: 200,
          type: 'string',
        },
        line_2: {
          title: 'Address 2',
          minLength: 1,
          maxLength: 200,
          type: 'string',
        },
        city: {
          title: 'City',
          minLength: 1,
          maxLength: 50,
          type: 'string',
        },
        state: { title: 'State', $ref: '#/definitions/StateAbrv' },
        postal_code: {
          title: 'ZIP Code',
          pattern: '^\\d{5}(?:[-\\s]\\d{4})?$',
          type: 'string',
        },
      },
      required: ['line_1', 'city', 'state', 'postal_code'],
    },
    Location: {
      type: 'object',
      properties: {
        city: {
          type: 'string',
          title: 'City',
        },
        state: {
          $ref: '#/definitions/StateAbrv',
        },
      },
      required: ['city', 'state'],
    },
    Company: {
      type: 'object',
      properties: {
        job_type: {
          title: 'Company',
          default: 'company',
          enum: ['company'],
          type: 'string',
        },
        business: {
          title: 'Company Name',
          type: 'string',
        },
        title: {
          title: 'Job Title',
          type: 'string',
        },
        location: {
          $ref: '#/definitions/Location',
        },
      },
      required: ['job_type', 'business', 'location'],
    },
    Education: {
      type: 'object',
      properties: {
        job_type: {
          title: 'Education',
          default: 'education',
          enum: ['education'],
          type: 'string',
        },
        district: {
          title: 'District Name',
          type: 'string',
        },
        school: {
          title: 'School Name',
          type: 'string',
        },
        title: {
          title: 'Job Title',
          type: 'string',
        },
        location: {
          $ref: '#/definitions/Location',
        },
      },
      required: ['job_type', 'school', 'location'],
    },
    Other: {
      type: 'object',
      properties: {
        job_type: {
          title: 'Other',
          default: 'other',
          enum: ['other'],
          type: 'string',
        },
        description: {
          title: 'Describe your job',
          type: 'string',
        },
      },
      required: ['job_type', 'description'],
    },
  },
} as RJSFSchema;
const gridFormUISchema: UiSchema = {
  'ui:field': 'LayoutGridForm',
  'ui:layoutGrid': {
    'ui:row': [
      {
        'ui:row': {
          children: [
            {
              'ui:columns': {
                className: ColumnWidth3,
                children: ['person.name.first', 'person.name.middle', 'person.name.last'],
              },
            },
          ],
        },
      },
      {
        'ui:row': {
          children: [
            {
              'ui:col': {
                className: ColumnWidth3,
                children: [
                  {
                    name: 'person.birth_date',
                    placeholder: '$lookup=PlaceholderText',
                  },
                ],
              },
            },
            {
              'ui:col': {
                className: ColumnWidth6,
                children: ['person.race'],
              },
            },
          ],
        },
      },
      {
        'ui:row': {
          children: [
            {
              'ui:columns': {
                className: ColumnWidth6,
                children: ['patient.address', 'patient.employment'],
              },
            },
          ],
        },
      },
    ],
  },
  person: {
    race: {
      'ui:options': {
        widget: 'checkboxes',
      },
    },
    address: {
      'ui:field': 'LayoutGridField',
      'ui:layoutGrid': {
        'ui:row': {
          children: [
            {
              'ui:columns': {
                className: ColumnWidthAll,
                children: ['line_1', 'line_2', 'city'],
              },
            },
            {
              'ui:row': {
                children: [
                  {
                    'ui:columns': {
                      className: ColumnWidth6,
                      children: ['state', 'postal_code'],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
      state: {
        'ui:widget': 'dropdown',
      },
    },
  },
  employment: {
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': {
      'ui:row': {
        children: [
          {
            'ui:col': {
              className: ColumnWidth6,
              children: ['job_type'],
            },
          },
          {
            'ui:condition': {
              field: 'job_type',
              value: 'company',
              operator: 'all',
              children: [
                {
                  'ui:columns': {
                    className: ColumnWidthAll,
                    children: ['business', 'title'],
                  },
                },
                {
                  'ui:col': {
                    className: ColumnWidth9,
                    children: ['location.city'],
                  },
                },
                {
                  'ui:col': {
                    className: ColumnWidth3,
                    children: ['location.state'],
                  },
                },
              ],
            },
          },
          {
            'ui:condition': {
              field: 'job_type',
              value: 'education',
              operator: 'all',
              children: [
                {
                  'ui:columns': {
                    className: ColumnWidthAll,
                    children: ['district', 'school', 'title'],
                  },
                },
                {
                  'ui:col': {
                    className: ColumnWidth9,
                    children: ['location.city'],
                  },
                },
                {
                  'ui:col': {
                    className: ColumnWidth3,
                    children: ['location.state'],
                  },
                },
              ],
            },
          },
          {
            'ui:condition': {
              field: 'job_type',
              value: 'other',
              operator: 'all',
              children: [
                {
                  'ui:columns': {
                    className: ColumnWidthAll,
                    children: [
                      {
                        name: 'description',
                        rows: 3,
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    job_type: {
      'ui:options': {
        widget: 'radio',
      },
    },
    location: {
      state: {
        'ui:widget': 'dropdown',
      },
    },
    description: {
      'ui:widget': 'textarea',
    },
  },
};

const arraySchema: RJSFSchema = {
  type: 'object',
  properties: {
    example: {
      type: 'array',
      title: 'Examples',
      items: {
        type: 'array',
        minItems: 3,
        maxItems: 3,
        items: [
          {
            type: 'integer',
          },
          {
            type: 'integer',
          },
          {
            type: 'integer',
          },
        ],
      },
    },
  },
  required: ['example'],
};
const outerArraySchema = arraySchema?.properties?.example as RJSFSchema;
const innerArraySchema = outerArraySchema?.items as RJSFSchema;

const nestedSchema: RJSFSchema = {
  type: 'object',
  properties: {
    listOfStrings: {
      type: 'array',
      title: 'A list of strings',
      items: {
        type: 'string',
        default: 'bazinga',
      },
    },
    mapOfStrings: {
      type: 'object',
      title: 'A map of strings',
      additionalProperties: {
        type: 'string',
        default: 'bazinga',
      },
    },
  },
};

const nestedUiSchema: UiSchema = {
  'ui:field': 'LayoutGridField',
  'ui:layoutGrid': {
    'ui:row': {
      children: [
        {
          'ui:columns': {
            span: 6,
            children: ['listOfStrings', 'mapOfStrings'],
          },
        },
      ],
    },
  },
};

const ERRORS = ['error'];
const EXTRA_ERROR = new ErrorSchemaBuilder().addErrors(ERRORS).ErrorSchema;
const PASSES_EXTRA_ERROR_KEY = 'ui:passesExtraError';
const DEFAULT_ID = 'test-id';

// Stringify the FieldProps, minus the registry, hasFormData and optionalObjectNode in the uiSchema
// The registry causes an infinite loop and hasFormData & optionalObjectNode are tested elsewhere
function stringifyProps(props: Pick<Partial<FieldProps>, 'uiSchema' | 'registry'> & Record<string, unknown>) {
  const { uiSchema, registry, ...otherProps } = props;
  const { ...otherUIOptions } = getUiOptions(uiSchema);
  // Keys sorted, so props built in a different order compare equal and a failure still reads as the props
  return JSON.stringify({ ...otherProps, otherUIOptions }, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value,
  );
}

// Render a strong with the props stringified
function TestRenderer({ 'data-testid': testId, ...props }: Readonly<FieldProps & { 'data-testid'?: string }>) {
  return <strong data-testid={testId}>{stringifyProps(props)}</strong>;
}

// An element where a component was expected, given as a `render` or found under a `render`'s lookup name
// @ts-expect-error TS2740 because it is missing all of the FieldProps, which we don't need
const testRendererElement = <TestRenderer />;

// Render a div with the props stringified in a span, also render an input to test the onXXXX callbacks
function FakeSchemaField({ 'data-testid': testId, ...props }: Readonly<FieldProps & { 'data-testid'?: string }>) {
  const { fieldPath, id, formData, onChange, onBlur, onFocus, uiSchema } = props;
  // Special test case that will pass an error schema into on change to allow coverage
  const error = hasByPath(uiSchema, PASSES_EXTRA_ERROR_KEY) ? EXTRA_ERROR : undefined;
  const onTextChange = ({ target: { value: val } }: ChangeEvent<HTMLInputElement>) => {
    onChange(val, fieldPath, error, id);
  };
  const onTextBlur = ({ target: { value: val } }: FocusEvent<HTMLInputElement>) => onBlur(id, val);
  const onTextFocus = ({ target: { value: val } }: FocusEvent<HTMLInputElement>) => onFocus(id, val);
  return (
    <div data-testid={testId}>
      <span id={id}>{stringifyProps(props)}</span>
      <input value={formData as string} onChange={onTextChange} onBlur={onTextBlur} onFocus={onTextFocus} />
    </div>
  );
}

const LOOKUP_MAP: Record<string, string | ((props: FieldProps) => ReactElement)> = {
  FooClass: 'Foo',
  BarClass: 'Bar',
  TestRenderer,
  PlaceholderText: 'looked up Placeholder',
};

const REGISTRY_FIELDS = {
  SchemaField: FakeSchemaField,
  LayoutMultiSchemaField: FakeSchemaField,
};
const REGISTRY_FORM_CONTEXT = { [LOOKUP_MAP_NAME]: LOOKUP_MAP };

const TEST_LAYOUT_GRID_CHILDREN = {
  [GridType.ROW]: [{ [GridType.COLUMN]: ['column1'] }, { [GridType.COLUMN]: ['column2'] }],
  [GridType.COLUMN]: {
    className: 'FooClass',
    children: ['column1'],
  },
  [GridType.CONDITION]: {
    operator: Operators.ALL,
    field: 'column2',
    value: 'blah',
    className: 'FooClass BarClass',
    children: [],
  },
};

const GRID_FORM_SCHEMA = gridFormSchema;
const DOTTED_PATH = { idPrefix: DEFAULT_ID_PREFIX, idSeparator: '.' };
const simpleOneOfRegistry = getTestRegistry(SIMPLE_ONEOF, REGISTRY_FIELDS, {}, {}, REGISTRY_FORM_CONTEXT, DOTTED_PATH);
const gridFormSchemaRegistry = getTestRegistry(
  GRID_FORM_SCHEMA,
  REGISTRY_FIELDS,
  {},
  {},
  REGISTRY_FORM_CONTEXT,
  DOTTED_PATH,
);
const sampleSchemaRegistry = getTestRegistry(
  SAMPLE_SCHEMA,
  REGISTRY_FIELDS,
  {},
  {},
  REGISTRY_FORM_CONTEXT,
  DOTTED_PATH,
);
const readonlySchemaRegistry = getTestRegistry(
  readonlySchema,
  REGISTRY_FIELDS,
  {},
  {},
  REGISTRY_FORM_CONTEXT,
  DOTTED_PATH,
);
const arraySchemaRegistry = getTestRegistry(arraySchema, REGISTRY_FIELDS, {}, {}, REGISTRY_FORM_CONTEXT, DOTTED_PATH);
const nestedSchemaRegistry = getTestRegistry(nestedSchema, REGISTRY_FIELDS, {}, {}, REGISTRY_FORM_CONTEXT, DOTTED_PATH);

/** The list of props that will always be forwarded to fields
 */
const FORWARDED_PROPS = ['disabled', 'readonly', 'formContext'];

/** Children for rows and columns
 */
const GRID_CHILDREN = ['simpleString', 'simpleInt'];
const FIELD_PATH = toFieldPath(DEFAULT_ID);
const NO_SCHEMA_OR_OPTIONS = {
  schema: undefined,
  isRequired: false,
  isReadonly: undefined,
  optionsInfo: undefined,
  fieldPath: FIELD_PATH,
};

function fieldPathFromPaths(paths: FieldPathList, base: FieldPath) {
  return paths.reduce<FieldPath>((acc, segment) => toFieldPath(segment, acc), base);
}

/** Function used to transform `props` the `field` additional `otherProps` and `otherUiProps` into a set of
 * props that match the expected props from the `LayoutGridField`
 *
 * @param props - The props passed to the component
 * @param field - The fieldName being rendered
 * @param otherProps - Any other props that may be added by the `LayoutGridField`
 * @param otherUiProps - Any other uiSchema props that may be added by the `LayoutGridField`
 */
function getExpectedPropsForField(
  props: Partial<FieldProps>,
  field: string,
  otherProps: GenericObjectType = {},
  otherUiProps: GenericObjectType = {},
) {
  const { schemaUtils, globalFormOptions } = props.registry!;
  let { required } = props;
  const paths = field.split('.');
  // Drill down, with schema retrieval, to the field name, also tracking whether the field is required
  const schema = paths.reduce((result, name) => {
    const schema1 = schemaUtils.retrieveSchema(getByPath<RJSFSchema>(result, [PROPERTIES_KEY, name]), props.schema);
    required = result?.required?.includes(name) || false;
    return schema1;
  }, props.schema);
  // Null out nested properties that can show up when additionalProperties is specified
  if (schema?.properties && Object.keys(schema.properties).length > 0) {
    schema.properties = {};
  }
  // Get the readonly options from the schema, if any
  const readonly = getByPath<boolean>(schema, 'readOnly');
  // Drill down in the uiSchema, errorSchema, fieldPath and formData to the field
  const uiSchema = getByPath<UiSchema>(props.uiSchema, toPath(field));
  const errorSchema = getByPath<ErrorSchema>(props.errorSchema, toPath(field));
  const fieldPath = fieldPathFromPaths(paths, props.fieldPath!);
  const formData = getByPath<GenericObjectType>(props.formData, toPath(field));
  const fieldUISchema = getByPath<UiSchema>(props.uiSchema, toPath(field));
  const { readonly: uiReadonly } = getUiOptions(fieldUISchema);
  // The expected props are the FORWARDED_PROPS, the field name, sub-schema, sub-uiSchema and sub-fieldPath
  return {
    ...Object.fromEntries(
      FORWARDED_PROPS.filter((key) => key in props).map((key) => [key, (props as GenericObjectType)[key]]),
    ),
    ...otherProps,
    required,
    readonly: uiReadonly ?? readonly,
    formData,
    name: field,
    schema,
    uiSchema: {
      ...uiSchema,
      [UI_OPTIONS_KEY]: otherUiProps, // spread the other ui keys into the ui:options, which never take the globals
    },
    fieldPath,
    id: fieldPathToId(fieldPath, globalFormOptions),
    errorSchema,
  };
}

describe('LayoutGridField', () => {
  function getProps(overrideProps: Partial<LayoutGridFieldProps> = {}): LayoutGridFieldProps {
    const {
      formData,
      schema = {},
      errorSchema = {},
      uiSchema = {},
      disabled = false,
      layoutGridSchema,
      registry = getTestRegistry(schema, REGISTRY_FIELDS, {}, {}, REGISTRY_FORM_CONTEXT),
    } = overrideProps;
    return {
      // required FieldProps stubbed
      autofocus: false,
      name: '',
      readonly: false,
      required: false,
      // end required FieldProps
      layoutGridSchema,
      disabled,
      formData,
      errorSchema,
      fieldPath: FIELD_PATH,
      id: fieldPathToId(FIELD_PATH, registry.globalFormOptions),
      registry,
      schema,
      uiSchema,
      onBlur: vi.fn(),
      onChange: vi.fn(),
      onFocus: vi.fn(),
    };
  }

  let registry: Registry;
  let retrieveSchemaSpy: MockInstance;
  let findSelectedOptionInXxxOf: MockInstance;
  beforeAll(() => {
    registry = getTestRegistry({}, REGISTRY_FIELDS, {}, {}, REGISTRY_FORM_CONTEXT);
  });
  describe('conditionMatches()', () => {
    test('returns false when no operator is passed', () => {
      expect(conditionMatches()).toBe(false);
    });
    test('returns false for ALL operator and values !== data, non-arrays', () => {
      expect(conditionMatches(Operators.ALL, '5', '6')).toBe(false);
    });
    test('returns false for ALL operator and values !== data, arrays', () => {
      expect(conditionMatches(Operators.ALL, ['5', '6'], ['6'])).toBe(false);
    });
    test('returns false for ALL operator and values !== data, mixed non-array and array', () => {
      expect(conditionMatches(Operators.ALL, ['5', '6'], '6')).toBe(false);
    });
    test('returns true for ALL operator and values === data, non-arrays', () => {
      expect(conditionMatches(Operators.ALL, '6', '6')).toBe(true);
    });
    test('returns true for ALL operator and values === data, arrays', () => {
      expect(conditionMatches(Operators.ALL, ['6', '7'], ['7', '6'])).toBe(true);
    });
    test('returns false for SOME operator and values !∩ data, non-arrays', () => {
      expect(conditionMatches(Operators.SOME, '6', '7')).toBe(false);
    });
    test('returns false for SOME operator and values !∩ data, arrays', () => {
      expect(conditionMatches(Operators.SOME, ['6'], ['7', '8'])).toBe(false);
    });
    test('returns true for SOME operator and values ∩ data, non-array', () => {
      expect(conditionMatches(Operators.SOME, '6', '6')).toBe(true);
    });
    test('returns true for SOME operator and values ∩ data, array', () => {
      expect(conditionMatches(Operators.SOME, ['6', '7'], ['6', '8'])).toBe(true);
    });
    test('returns true for SOME operator and values ∩ data, mixed non-array and array', () => {
      expect(conditionMatches(Operators.SOME, '6', ['6', '8'])).toBe(true);
    });
    test('returns false for NONE operator and values ∩ data, non-array', () => {
      expect(conditionMatches(Operators.NONE, '6', '6')).toBe(false);
    });
    test('returns false for NONE operator and values ∩ data, array', () => {
      expect(conditionMatches(Operators.NONE, ['6', '7'], ['6', '8'])).toBe(false);
    });
    test('returns false for NONE operator and values ∩ data, mixed non-array and array', () => {
      expect(conditionMatches(Operators.NONE, '6', ['6', '8'])).toBe(false);
    });
    test('returns true for NONE operator and values !∩ data, non-arrays', () => {
      expect(conditionMatches(Operators.NONE, '6', '7')).toBe(true);
    });
    test('returns true for NONE operator and values !∩ data, arrays', () => {
      expect(conditionMatches(Operators.NONE, ['6'], ['7', '8'])).toBe(true);
    });
  });
  describe('findChildrenAndProps()', () => {
    test('throws TypeError when children is not an array', () => {
      expect(() => findChildrenAndProps({}, GridType.ROW, registry)).toThrow(
        new TypeError('Expected array for "ui:row" in {}'),
      );
    });
    test('returns the children array and empty grid props for the row', () => {
      expect(findChildrenAndProps(TEST_LAYOUT_GRID_CHILDREN, GridType.ROW, registry)).toEqual({
        children: TEST_LAYOUT_GRID_CHILDREN[GridType.ROW],
        gridProps: {},
      });
    });
    test('returns the children array and looked up className in grid props for the column', () => {
      const expectedResult = {
        children: TEST_LAYOUT_GRID_CHILDREN[GridType.COLUMN].children,
        gridProps: {
          className: LOOKUP_MAP[TEST_LAYOUT_GRID_CHILDREN[GridType.COLUMN].className],
        },
      };
      expect(findChildrenAndProps(TEST_LAYOUT_GRID_CHILDREN, GridType.COLUMN, registry)).toEqual(expectedResult);
    });
    test('returns the children array and expected looked up className values in grid props for the condition', () => {
      const { children, ...conditionWithoutChildren } = TEST_LAYOUT_GRID_CHILDREN[GridType.CONDITION];
      const className: string = conditionWithoutChildren.className
        .split(' ')
        .map((ele: string) => LOOKUP_MAP[ele])
        .join(' ');
      const expectedResult = { children, gridProps: { ...conditionWithoutChildren, className } };
      expect(findChildrenAndProps(TEST_LAYOUT_GRID_CHILDREN, GridType.CONDITION, registry)).toEqual(expectedResult);
    });
  });
  describe('computeArraySchemasIfPresent()', () => {
    test('returns undefined rawSchema and index for non-numeric potentialIndex', () => {
      expect(computeArraySchemasIfPresent(undefined, 'string')).toEqual({
        rawSchema: undefined,
        index: undefined,
      });
    });
    test('returns undefined rawSchema and index for numeric potentialIndex, no schema', () => {
      expect(computeArraySchemasIfPresent(undefined, '0')).toEqual({
        rawSchema: undefined,
        index: undefined,
      });
    });
    test('returns undefined rawSchema and index for numeric potentialIndex, non-array schema', () => {
      expect(computeArraySchemasIfPresent(readonlySchema, '0')).toEqual({
        rawSchema: undefined,
        index: undefined,
      });
    });
    test('returns outer array rawSchema and the numeric index for numeric potentialIndex, array schema', () => {
      const result = computeArraySchemasIfPresent(outerArraySchema, '0');
      expect(result).toEqual({
        rawSchema: outerArraySchema.items,
        index: 0,
      });
      // The index is recorded as a number, but the generated id is unchanged
      expect(fieldPathToList(toFieldPath(result.index!, FIELD_PATH))).toEqual([DEFAULT_ID, 0]);
      expect(fieldPathToId(toFieldPath(result.index!, FIELD_PATH), arraySchemaRegistry.globalFormOptions)).toEqual(
        fieldPathToId(toFieldPath('0', FIELD_PATH), arraySchemaRegistry.globalFormOptions),
      );
    });
    describe('a tuple', () => {
      const first: RJSFSchema = { type: 'string' };
      const second: RJSFSchema = { type: 'number' };
      const additional: RJSFSchema = { type: 'boolean' };
      const tuple: RJSFSchema = { type: 'array', items: [first, second], additionalItems: additional };

      test('returns the item schema at an index the tuple covers', () => {
        expect(computeArraySchemasIfPresent(tuple, '1')).toEqual({ rawSchema: second, index: 1 });
      });
      test.each(['2', '3'])('returns the additionalItems schema at index %s, past the tuple', (index) => {
        expect(computeArraySchemasIfPresent(tuple, index)).toEqual({
          rawSchema: additional,
          index: Number(index),
          isAdditionalItem: true,
        });
      });
      test('returns an empty additionalItems schema past the tuple, for the caller to treat as no schema', () => {
        const open: RJSFSchema = { type: 'array', items: [first, second], additionalItems: {} };
        expect(computeArraySchemasIfPresent(open, '3')).toEqual({ rawSchema: {}, index: 3, isAdditionalItem: true });
      });
      test.each<[string, RJSFSchema]>([
        ['has no additionalItems', { type: 'array', items: [first, second] }],
        ['allows any additional item', { type: 'array', items: [first, second], additionalItems: true }],
        ['allows no additional item', { type: 'array', items: [first, second], additionalItems: false }],
      ])('returns no schema past a tuple that %s', (_, open) => {
        expect(computeArraySchemasIfPresent(open, '3')).toEqual({ rawSchema: undefined, index: 3 });
      });
    });
    describe('a prefixItems tuple', () => {
      const first: RJSFSchema = { type: 'string' };
      const rest: RJSFSchema = { type: 'boolean' };

      test('returns the prefixItems schema at a position, and the items beside them past it', () => {
        const tuple: RJSFSchema = { type: 'array', prefixItems: [first], items: rest };
        expect(computeArraySchemasIfPresent(tuple, '0')).toEqual({ rawSchema: first, index: 0 });
        expect(computeArraySchemasIfPresent(tuple, '2')).toEqual({ rawSchema: rest, index: 2, isAdditionalItem: true });
      });
      test('returns no schema past prefixItems with no items beside them', () => {
        const closed: RJSFSchema = { type: 'array', prefixItems: [first] };
        expect(computeArraySchemasIfPresent(closed, '0')).toEqual({ rawSchema: first, index: 0 });
        expect(computeArraySchemasIfPresent(closed, '1')).toEqual({ rawSchema: undefined, index: 1 });
      });
    });
  });
  describe('getSchemaDetailsForField(), array items written as a $ref', () => {
    test('reads the options of an array item through the $ref of its items', () => {
      const pet: RJSFSchema = {
        discriminator: { propertyName: 'kind' },
        readOnly: true,
        oneOf: [
          { type: 'object', properties: { kind: { type: 'string', const: 'cat' } } },
          { type: 'object', properties: { kind: { type: 'string', const: 'dog' } } },
        ],
      };
      const schema: RJSFSchema = {
        type: 'object',
        definitions: { Pet: pet },
        properties: { pets: { type: 'array', items: { $ref: '#/definitions/Pet' } } },
      };
      const details = getSchemaDetailsForField(
        getTestRegistry(schema),
        'pets.0',
        schema,
        { pets: [{ kind: 'dog' }] },
        FIELD_PATH,
      );
      expect(details.optionsInfo).toEqual({ hasDiscriminator: true });
      expect(details.isReadonly).toBe(true);
    });
  });
  describe('getSchemaDetailsForField(), a cell beside or in options', () => {
    const discriminated: RJSFSchema = {
      type: 'object',
      discriminator: { propertyName: 'kind' },
      properties: { own: { type: 'string', title: 'Own' } },
      required: ['own'],
      oneOf: [
        {
          type: 'object',
          properties: {
            kind: { type: 'string', const: 'a' },
            inner: { type: 'object', properties: { leaf: { type: 'number', title: 'Leaf' } } },
          },
        },
        { type: 'object', properties: { kind: { type: 'string', const: 'b' } } },
      ],
    };
    const selectorLess: RJSFSchema = {
      type: 'object',
      anyOf: [
        { type: 'object', properties: { a: { type: 'string', title: 'A' } }, required: ['a'] },
        { type: 'object', properties: { b: { type: 'number', title: 'B' } } },
      ],
    };
    const details = (thing: RJSFSchema, name: string, formData: object) => {
      const schema: RJSFSchema = { type: 'object', properties: { thing } };
      return getSchemaDetailsForField(getTestRegistry(schema), name, schema, { thing: formData }, FIELD_PATH);
    };

    test('finds a property declared beside the options, and whether the schema requires it', () => {
      const { schema, isRequired } = details(discriminated, 'thing.own', { kind: 'a' });
      expect(schema?.title).toBe('Own');
      expect(isRequired).toBe(true);
    });
    test('applies the required of the schema to a property of its selected option', () => {
      const required: RJSFSchema = { ...selectorLess, required: ['b'] };
      expect(details(required, 'thing.b', { b: 1 }).isRequired).toBe(true);
    });
    test('walks through the selected option to a part beside which the schema declares properties', () => {
      expect(details(discriminated, 'thing.inner.leaf', { kind: 'a' }).schema?.title).toBe('Leaf');
    });
    test('finds nothing in an option the discriminator did not select', () => {
      expect(details(discriminated, 'thing.inner.leaf', { kind: 'b' }).schema).toBeUndefined();
    });
    test('reads a property only the option declares from the option, not the stub the data gives it beside them', () => {
      const besideExtraKeys: RJSFSchema = {
        type: 'object',
        additionalProperties: true,
        oneOf: [{ type: 'object', properties: { b: { type: 'number', title: 'B' } }, required: ['b'] }],
      };
      const { schema, isRequired } = details(besideExtraKeys, 'thing.b', { b: 1 });
      expect(schema?.title).toBe('B');
      expect(isRequired).toBe(true);
    });
    test('still reads an extra key the option leaves undeclared from the stub', () => {
      const besideExtraKeys: RJSFSchema = {
        type: 'object',
        additionalProperties: { type: 'string', title: 'Extra' },
        oneOf: [{ type: 'object', properties: { b: { type: 'number' } } }],
      };
      expect(details(besideExtraKeys, 'thing.other', { other: 'x' }).schema?.title).toBe('Extra');
    });
    test('reads an array item from the items beside the options', () => {
      const besideItems: RJSFSchema = {
        type: 'array',
        items: { type: 'string', title: 'Item' },
        anyOf: [{ minItems: 1 }, { maxItems: 0 }],
      };
      expect(details(besideItems, 'thing.0', ['x']).schema?.title).toBe('Item');
    });
    test('reads the items beside the options of an array as its option renders them, with what the option adds', () => {
      const optionAddsToItems: RJSFSchema = {
        type: 'array',
        items: { type: 'object', properties: { a: { type: 'string', title: 'A' } } },
        anyOf: [{ items: { required: ['b'], properties: { b: { type: 'number', title: 'B' } } } }],
      };
      const data = [{ a: 'x', b: 1 }];
      expect(details(optionAddsToItems, 'thing.0.a', data).schema?.title).toBe('A');
      const { schema, isRequired } = details(optionAddsToItems, 'thing.0.b', data);
      expect(schema?.title).toBe('B');
      expect(isRequired).toBe(true);
    });
    // shortcut: an option's own options aren't walked, as in `findFieldInSchema()`; walk the rendered option again,
    // guarded against `$ref` cycles, if grids need cells there
    test("finds nothing for a property of an option's own options", () => {
      const nestedOptions: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            properties: { x: { title: 'X' } },
            anyOf: [{ properties: { p: { title: 'P' } } }, { properties: { q: { type: 'number' } } }],
          },
          { properties: { y: {} } },
        ],
      };
      const data = { x: 'v', p: 'w' };
      expect(details(nestedOptions, 'thing.x', data).schema?.title).toBe('X');
      expect(details(nestedOptions, 'thing.p', data).schema).toBeUndefined();
    });
    test('reads a property code leaves undefined beside the options from the option', () => {
      const leftUndefined = {
        type: 'object',
        properties: { a: undefined },
        anyOf: [{ type: 'object', properties: { a: { type: 'string', title: 'A' } } }],
      } as unknown as RJSFSchema;
      expect(details(leftUndefined, 'thing.a', { a: 'x' }).schema?.title).toBe('A');
    });
    describe('an array whose options hold its items', () => {
      const itemsInOptions: RJSFSchema = {
        type: 'array',
        anyOf: [{ items: { type: 'object', title: 'Item', properties: { name: { type: 'string', title: 'Name' } } } }],
      };
      const thing = (name: string) => {
        const schema: RJSFSchema = { type: 'object', properties: { thing: itemsInOptions } };
        const data = { thing: [{ name: 'x' }] };
        return getSchemaDetailsForField(getTestRegistry(schema), name, schema, data, FIELD_PATH);
      };

      test('reads the item of an option naming no type at the leaf', () => {
        const { schema, fieldPath } = thing('thing.0');
        expect(schema?.title).toBe('Item');
        expect(fieldPath).toBe(toFieldPath(0, toFieldPath('thing', FIELD_PATH)));
      });
      test('walks through the item to a part of it', () => {
        const { schema, fieldPath } = thing('thing.0.name');
        expect(schema?.title).toBe('Name');
        expect(fieldPath).toBe(toFieldPath('name', toFieldPath(0, toFieldPath('thing', FIELD_PATH))));
      });
    });
    test('reads the readOnly of the selected option, at the leaf and for a part below it', () => {
      const readOnlyOption: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            type: 'object',
            readOnly: true,
            properties: {
              a: { type: 'string' },
              inner: { type: 'object', properties: { leaf: { type: 'string' } } },
            },
          },
        ],
      };
      expect(details(readOnlyOption, 'thing.a', { a: 'x' }).isReadonly).toBe(true);
      expect(details(readOnlyOption, 'thing.inner.leaf', { inner: { leaf: 'x' } }).isReadonly).toBe(true);
    });
    test('reads a property left empty beside the options from the option', () => {
      const leftEmpty = {
        type: 'object',
        properties: { a: null },
        anyOf: [{ type: 'object', properties: { a: { type: 'string', title: 'A' } } }],
      } as unknown as RJSFSchema;
      expect(details(leftEmpty, 'thing.a', { a: 'x' }).schema?.title).toBe('A');
    });
    test('reads a property left empty in the option from the stub of the extra key', () => {
      const leftEmptyInOption = {
        type: 'object',
        additionalProperties: { type: 'string', title: 'Extra' },
        anyOf: [{ type: 'object', properties: { a: null, b: { type: 'number' } } }],
      } as unknown as RJSFSchema;
      expect(details(leftEmptyInOption, 'thing.a', { a: 'x' }).schema?.title).toBe('Extra');
    });
    test.each([
      ['cleared', {}],
      ['edited', { a: 'typed' }],
    ])('keeps finding a property every option gives an ordinary default, as it is %s', (_, formData) => {
      const allDefault: RJSFSchema = {
        type: 'object',
        anyOf: [
          { type: 'object', properties: { a: { type: 'string', title: 'A', default: 'x' } } },
          { type: 'object', properties: { a: { type: 'string', title: 'A', default: 'y' } } },
        ],
      };
      expect(details(allDefault, 'thing.a', formData).schema?.title).toBe('A');
    });
    test('reads the option the form shows, where several options hold the value of the property', () => {
      const sharedDefault: RJSFSchema = {
        type: 'object',
        anyOf: [
          {
            type: 'object',
            properties: { kind: { const: 'a' }, shared: { type: 'string', title: 'Shared A', default: 'x' } },
          },
          {
            type: 'object',
            properties: { kind: { const: 'b' }, shared: { type: 'string', title: 'Shared B', default: 'x' } },
          },
        ],
      };
      expect(details(sharedDefault, 'thing.shared', { kind: 'b', shared: 'x' }).schema?.title).toBe('Shared B');
    });
    test('reads the first option where a part of the path holds no data, as a field renders it', () => {
      const thing: RJSFSchema = {
        type: 'object',
        anyOf: [
          { type: 'object', properties: { a: { type: 'string', title: 'A' } } },
          { type: 'object', title: 'Matches an empty object' },
        ],
      };
      const schema: RJSFSchema = { type: 'object', properties: { thing } };
      expect(getSchemaDetailsForField(getTestRegistry(schema), 'thing.a', schema, {}, FIELD_PATH).schema?.title).toBe(
        'A',
      );
    });
    test('finds a property one option gives an ordinary default, in the option the data matches', () => {
      const someDefault: RJSFSchema = {
        type: 'object',
        anyOf: [
          { type: 'object', properties: { a: { type: 'string', title: 'First', default: 'd' } } },
          { type: 'object', properties: { a: { type: 'string', title: 'Second' }, b: { type: 'number' } } },
        ],
      };
      expect(details(someDefault, 'thing.a', { b: 1 }).schema?.title).toBe('Second');
    });
    test.each([
      ['the first with no data', 'thing.a', {}, 'A', true],
      ['the one the data matches', 'thing.b', { b: 1 }, 'B', false],
    ])('finds a property of options with no selector in %s', (_, name, formData, title, required) => {
      const { schema, isRequired } = details(selectorLess, name, formData);
      expect(schema?.title).toBe(title);
      expect(isRequired).toBe(required);
    });
  });
  describe('getSchemaDetailsForField(), a tuple', () => {
    const schema: RJSFSchema = {
      type: 'object',
      definitions: { Flag: { type: 'boolean', readOnly: true } },
      properties: {
        tuple: { type: 'array', items: [{ type: 'string' }], additionalItems: { $ref: '#/definitions/Flag' } },
      },
    };
    test('reads the additionalItems schema, through its $ref, at an index past the tuple', () => {
      const details = getSchemaDetailsForField(
        getTestRegistry(schema),
        'tuple.2',
        schema,
        { tuple: ['a', true, false] },
        FIELD_PATH,
      );
      expect(details.schema).toMatchObject({ type: 'boolean', readOnly: true });
      expect(details.isReadonly).toBe(true);
      expect(fieldPathToList(details.fieldPath)).toEqual([DEFAULT_ID, 'tuple', 2]);
    });
    test('reads no schema at an index past a tuple without additionalItems', () => {
      const closed: RJSFSchema = {
        type: 'object',
        properties: { tuple: { type: 'array', items: [{ type: 'string' }] } },
      };
      const details = getSchemaDetailsForField(
        getTestRegistry(closed),
        'tuple.1',
        closed,
        { tuple: ['a', 1] },
        FIELD_PATH,
      );
      expect(details.schema).toBeUndefined();
      expect(fieldPathToList(details.fieldPath)).toEqual([DEFAULT_ID, 'tuple', 1]);
    });
  });
  describe('getSchemaDetailsForField(), blank schema', () => {
    beforeAll(() => {
      retrieveSchemaSpy = vi.spyOn(registry.schemaUtils, 'retrieveSchema');
      findSelectedOptionInXxxOf = vi.spyOn(registry.schemaUtils, 'findSelectedOptionInXxxOf');
    });
    afterEach(() => {
      findSelectedOptionInXxxOf.mockClear();
      retrieveSchemaSpy.mockClear();
    });
    afterAll(() => {
      retrieveSchemaSpy.mockRestore();
    });
    test('returns no schema or options when name is empty string', () => {
      expect(getSchemaDetailsForField(registry, '', {}, {}, FIELD_PATH)).toEqual(NO_SCHEMA_OR_OPTIONS);
      expect(retrieveSchemaSpy).not.toHaveBeenCalled();
    });
    test('returns no schema or options when schema is empty', () => {
      expect(getSchemaDetailsForField(registry, 'name', {}, {}, FIELD_PATH)).toEqual(NO_SCHEMA_OR_OPTIONS);
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(1);
    });
  });
  describe('getSchemaDetailsForField(), sampleSchema', () => {
    beforeAll(() => {
      retrieveSchemaSpy = vi.spyOn(sampleSchemaRegistry.schemaUtils, 'retrieveSchema');
      findSelectedOptionInXxxOf = vi.spyOn(sampleSchemaRegistry.schemaUtils, 'findSelectedOptionInXxxOf');
    });
    afterEach(() => {
      findSelectedOptionInXxxOf.mockClear();
      retrieveSchemaSpy.mockClear();
    });
    afterAll(() => {
      retrieveSchemaSpy.mockRestore();
    });
    test('returns no schema or options when schema is missing the leaf field', () => {
      const paths = ['path', 'is', 'bad']; // Need two bad paths, plus a bad leaf for test coverage
      const path = paths.join('.');
      // pop off the `bad` since it won't end up in the fieldId
      paths.pop();
      const fieldPath = fieldPathFromPaths(paths, FIELD_PATH);
      expect(getSchemaDetailsForField(sampleSchemaRegistry, path, SAMPLE_SCHEMA, {}, FIELD_PATH)).toEqual({
        ...NO_SCHEMA_OR_OPTIONS,
        fieldPath,
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(3);
    });
    test('returns no schema, rather than the parent schema, when the path is empty', () => {
      expect(getSchemaDetailsForField(sampleSchemaRegistry, '', SAMPLE_SCHEMA, {}, FIELD_PATH)).toEqual(
        NO_SCHEMA_OR_OPTIONS,
      );
      expect(retrieveSchemaSpy).not.toHaveBeenCalled();
    });
    test('returns no schema or options when leaf field is not found in the schema', () => {
      const fieldPath = toFieldPath('ignored', FIELD_PATH);
      expect(getSchemaDetailsForField(sampleSchemaRegistry, 'ignored', SAMPLE_SCHEMA, {}, FIELD_PATH)).toEqual({
        ...NO_SCHEMA_OR_OPTIONS,
        fieldPath,
      }); // `path` digs into `fieldPath`
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(1);
    });
    test('returns no schema or options when the leaf field is named like an Object.prototype member the schema lacks', () => {
      const fieldPath = toFieldPath('toString', FIELD_PATH);
      expect(getSchemaDetailsForField(sampleSchemaRegistry, 'toString', SAMPLE_SCHEMA, {}, FIELD_PATH)).toEqual({
        ...NO_SCHEMA_OR_OPTIONS,
        fieldPath,
      });
    });
    test('returns schema, isRequired: true, isReadonly: undefined, options: undefined, and fieldPath when simple schema is used', () => {
      const path = 'ranges';
      const schema = createSchemaUtils({ validator }, SAMPLE_SCHEMA).retrieveSchema(
        getByPath<RJSFSchema>(SAMPLE_SCHEMA, [PROPERTIES_KEY, path]),
        {},
      );
      expect(getSchemaDetailsForField(sampleSchemaRegistry, path, SAMPLE_SCHEMA, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: true,
        isReadonly: undefined,
        optionsInfo: undefined,
        fieldPath: toFieldPath(path, FIELD_PATH),
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(2);
    });
  });
  describe('getSchemaDetailsForField(), simpleOneOfSchema', () => {
    beforeAll(() => {
      retrieveSchemaSpy = vi.spyOn(simpleOneOfRegistry.schemaUtils, 'retrieveSchema');
      findSelectedOptionInXxxOf = vi.spyOn(simpleOneOfRegistry.schemaUtils, 'findSelectedOptionInXxxOf');
    });
    afterEach(() => {
      findSelectedOptionInXxxOf.mockClear();
      retrieveSchemaSpy.mockClear();
    });
    afterAll(() => {
      retrieveSchemaSpy.mockRestore();
    });
    test('returns schema, isRequired: false, isReadonly: true, options: undefined when oneOf schema is used, passed idSeparator', () => {
      const path = getByPath<string>(SIMPLE_ONEOF, ['discriminator', 'propertyName']);
      const selectedSchema = getByPath(SIMPLE_ONEOF, [ONE_OF_KEY, 1]);
      const schema = getByPath(selectedSchema, [PROPERTIES_KEY, path]);
      const formData = { [path]: SIMPLE_ONEOF_OPTIONS[1].value };
      expect(getSchemaDetailsForField(simpleOneOfRegistry, path, SIMPLE_ONEOF, formData, FIELD_PATH)).toEqual({
        schema,
        isRequired: false,
        isReadonly: true,
        optionsInfo: undefined,
        fieldPath: toFieldPath(path, FIELD_PATH),
      });
      expect(findSelectedOptionInXxxOf).toHaveBeenCalledWith(SIMPLE_ONEOF, path, ONE_OF_KEY, formData);
    });
  });
  describe('getSchemaDetailsForField(), gridFormSchema', () => {
    beforeAll(() => {
      retrieveSchemaSpy = vi.spyOn(gridFormSchemaRegistry.schemaUtils, 'retrieveSchema');
      findSelectedOptionInXxxOf = vi.spyOn(gridFormSchemaRegistry.schemaUtils, 'findSelectedOptionInXxxOf');
    });
    afterEach(() => {
      findSelectedOptionInXxxOf.mockClear();
      retrieveSchemaSpy.mockClear();
    });
    afterAll(() => {
      retrieveSchemaSpy.mockRestore();
    });
    test('returns schema, isRequired: true, isReadonly: undefined, options when oneOf schema is requested', () => {
      const path = 'employment';
      const { field: schema } = gridFormSchemaRegistry.schemaUtils.findFieldInSchema(GRID_FORM_SCHEMA, path);
      retrieveSchemaSpy.mockClear();
      expect(getSchemaDetailsForField(gridFormSchemaRegistry, path, GRID_FORM_SCHEMA, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: false,
        isReadonly: undefined,
        fieldPath: toFieldPath(path, FIELD_PATH),
        optionsInfo: {
          hasDiscriminator: true,
        },
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(2);
    });
    test('returns schema, isRequired: true, isReadonly: undefined, options: undefined when drilling through oneOf schema to prop', () => {
      const path = 'employment.location.state';
      const paths = path.split('.');
      const formData = { employment: { job_type: 'company' } };
      const schema = gridFormSchemaRegistry.schemaUtils.getFromSchema(
        GRID_FORM_SCHEMA,
        ['definitions', 'Location', PROPERTIES_KEY, 'state'],
        {},
      ) as RJSFSchema;
      expect(getSchemaDetailsForField(gridFormSchemaRegistry, path, GRID_FORM_SCHEMA, formData, FIELD_PATH)).toEqual({
        schema,
        isRequired: true,
        isReadonly: undefined,
        optionsInfo: undefined,
        fieldPath: fieldPathFromPaths(paths, FIELD_PATH),
      });
      const subschemaSchema = gridFormSchemaRegistry.schemaUtils.getFromSchema(
        GRID_FORM_SCHEMA,
        [PROPERTIES_KEY, 'employment'],
        {},
      );
      expect(findSelectedOptionInXxxOf).toHaveBeenCalledWith(
        subschemaSchema,
        path.split('.')[1],
        ONE_OF_KEY,
        formData.employment,
      );
    });
  });
  describe('getSchemaDetailsForField(), readonlySchema', () => {
    beforeAll(() => {
      retrieveSchemaSpy = vi.spyOn(readonlySchemaRegistry.schemaUtils, 'retrieveSchema');
      findSelectedOptionInXxxOf = vi.spyOn(readonlySchemaRegistry.schemaUtils, 'findSelectedOptionInXxxOf');
    });
    afterEach(() => {
      findSelectedOptionInXxxOf.mockClear();
      retrieveSchemaSpy.mockClear();
    });
    afterAll(() => {
      retrieveSchemaSpy.mockRestore();
    });
    test('returns schema, isRequired: false, isReadonly: undefined, options when oneOf schema is requested', () => {
      const path = 'stringSelect';
      const { field: schema } = readonlySchemaRegistry.schemaUtils.findFieldInSchema(readonlySchema, path);
      retrieveSchemaSpy.mockClear();
      expect(getSchemaDetailsForField(readonlySchemaRegistry, path, readonlySchema, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: false,
        isReadonly: undefined,
        fieldPath: toFieldPath(path, FIELD_PATH),
        optionsInfo: {
          hasDiscriminator: false,
        },
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(2);
    });
    test('returns schema, isRequired: true, isReadonly: true, options: undefined when selecting readonly field', () => {
      const path = 'roString';
      const schema = readonlySchema.properties![path];
      expect(getSchemaDetailsForField(readonlySchemaRegistry, path, readonlySchema, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: false,
        isReadonly: true,
        fieldPath: toFieldPath(path, FIELD_PATH),
        optionsInfo: undefined,
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(2);
    });
    test('returns schema, isRequired: true, isReadonly: true, options: undefined when selecting field on readonly parent', () => {
      const path = 'nested.roNumber';
      const paths = path.split('.');
      const schema = getByPath(readonlySchema, [PROPERTIES_KEY, 'nested', PROPERTIES_KEY, 'roNumber']);
      expect(getSchemaDetailsForField(readonlySchemaRegistry, path, readonlySchema, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: false,
        isReadonly: true,
        fieldPath: fieldPathFromPaths(paths, FIELD_PATH),
        optionsInfo: undefined,
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(3);
    });
    test('returns schema, isRequired: true, isReadonly: false, options: undefined when selecting explicitly readonly false field', () => {
      const path = 'nested.number';
      const paths = path.split('.');
      const { field: schema } = readonlySchemaRegistry.schemaUtils.findFieldInSchema(readonlySchema, path);
      retrieveSchemaSpy.mockClear();
      expect(getSchemaDetailsForField(readonlySchemaRegistry, path, readonlySchema, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: true,
        isReadonly: false,
        fieldPath: fieldPathFromPaths(paths, FIELD_PATH),
        optionsInfo: undefined,
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(3);
    });
  });
  describe('getSchemaDetailsForField(), arraySchema', () => {
    beforeAll(() => {
      retrieveSchemaSpy = vi.spyOn(arraySchemaRegistry.schemaUtils, 'retrieveSchema');
      findSelectedOptionInXxxOf = vi.spyOn(arraySchemaRegistry.schemaUtils, 'findSelectedOptionInXxxOf');
    });
    afterEach(() => {
      findSelectedOptionInXxxOf.mockClear();
      retrieveSchemaSpy.mockClear();
    });
    afterAll(() => {
      retrieveSchemaSpy.mockRestore();
    });
    test('returns schema, isRequired: false, isReadonly: undefined, options undefined when 1d array schema is requested', () => {
      const paths = ['example', 0];
      const path = paths.join('.');
      const schema = innerArraySchema;
      expect(getSchemaDetailsForField(arraySchemaRegistry, path, arraySchema, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: false,
        isReadonly: undefined,
        fieldPath: fieldPathFromPaths(paths, FIELD_PATH),
        optionsInfo: undefined,
      });
      // The array leaf is retrieved too, for items written as a `$ref`
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(3);
    });
    test('returns schema, isRequired: false, isReadonly: undefined, options: undefined when 2d array schema is requested', () => {
      const paths = ['example', 0, 1];
      const path = paths.join('.');
      const schema = getByPath(innerArraySchema.items, '1');
      expect(getSchemaDetailsForField(arraySchemaRegistry, path, arraySchema, {}, FIELD_PATH)).toEqual({
        schema,
        isRequired: false,
        isReadonly: undefined,
        fieldPath: fieldPathFromPaths(paths, FIELD_PATH),
        optionsInfo: undefined,
      });
      expect(retrieveSchemaSpy).toHaveBeenCalledTimes(4);
    });
  });
  describe('getCustomRenderComponent()', () => {
    const consoleWarnSuppression = setupConsoleWarnSuppression();
    test.each<[string, string | ComponentType, Registry]>([
      ['a value that is not a string or component', {} as ComponentType, registry],
      ['a name without a lookup', 'nonexistant', registry],
      ['a name whose lookup is not a component', 'FooClass', registry],
      [
        'a name whose lookup is a React element',
        'Nav',
        getTestRegistry({}, {}, {}, {}, { [LOOKUP_MAP_NAME]: { Nav: testRendererElement } }),
      ],
      ['a React element', testRendererElement as unknown as ComponentType, registry],
    ])('returns null, without warning, for %s', (_, render, lookupRegistry) => {
      expect(getCustomRenderComponent(render, lookupRegistry)).toBeNull();
      expect(consoleWarnSuppression.consoleSpy).not.toHaveBeenCalled();
    });
    test('returns the render function when render is a string with a lookup', () => {
      expect(getCustomRenderComponent('TestRenderer', registry)).toBe(TestRenderer);
    });
    test('returns the given function when render is a function', () => {
      expect(getCustomRenderComponent(TestRenderer, registry)).toBe(TestRenderer);
    });
    test.each([
      ['memo()', memo(TestRenderer)],
      ['forwardRef()', forwardRef<HTMLDivElement>((_props, ref) => <div ref={ref} />)],
    ])('returns a %s component, given directly or looked up', (_, component) => {
      const lookupRegistry = getTestRegistry({}, {}, {}, {}, { [LOOKUP_MAP_NAME]: { WrappedRenderer: component } });
      expect(getCustomRenderComponent(component, registry)).toBe(component);
      expect(getCustomRenderComponent('WrappedRenderer', lookupRegistry)).toBe(component);
    });
  });
  describe('computeFieldUiSchema()', () => {
    test.each([
      ['a string', 'oops'],
      ['a number', 42],
      ['true', true],
    ])('ignores a field uiSchema that is %s instead of spreading it', (_label, value) => {
      const uiSchema = { foo: value } as unknown as UiSchema;
      expect(computeFieldUiSchema('foo', {}, uiSchema)).toEqual({ fieldUiSchema: {}, uiReadonly: undefined });
    });
    test.each([
      ['a string', 'oops'],
      ['a number', 42],
      ['true', true],
    ])('ignores a field ui:options that is %s instead of spreading it', (_label, value) => {
      const uiSchema = { foo: { 'ui:widget': 'bar', [UI_OPTIONS_KEY]: value } } as unknown as UiSchema;
      expect(computeFieldUiSchema('foo', { fullWidth: true }, uiSchema)).toEqual({
        fieldUiSchema: { 'ui:widget': 'bar', [UI_OPTIONS_KEY]: { fullWidth: true } },
        uiReadonly: undefined,
      });
    });
    test('field with empty uiProps', () => {
      const uiProps = {};
      expect(computeFieldUiSchema('foo', uiProps)).toEqual({
        fieldUiSchema: uiProps,
        uiReadonly: undefined,
      });
    });
    test('field with non-empty uiProps', () => {
      const uiProps = { fullWidth: true };
      expect(computeFieldUiSchema('foo', uiProps)).toEqual({
        fieldUiSchema: { [UI_OPTIONS_KEY]: uiProps },
        uiReadonly: undefined,
      });
    });
    test('field with empty uiProps, ui:options and uiSchema for the field', () => {
      const uiProps = {};
      const uiOptions = { classNames: 'baz' };
      const uiSchema = {
        foo: { 'ui:widget': 'bar', [UI_OPTIONS_KEY]: uiOptions },
      };
      expect(computeFieldUiSchema('foo', uiProps, uiSchema)).toEqual({
        fieldUiSchema: { ...uiSchema.foo, [UI_OPTIONS_KEY]: uiOptions },
        uiReadonly: undefined,
      });
    });
    test('field with uiProps and uiSchema with global options, which the field reads from the registry instead', () => {
      const uiProps = { fullWidth: true };
      const uiSchema = {
        foo: { 'ui:widget': 'bar' },
        [UI_GLOBAL_OPTIONS_KEY]: { label: false, readonly: true },
      };
      expect(computeFieldUiSchema('foo', uiProps, uiSchema)).toEqual({
        fieldUiSchema: { ...uiSchema.foo, [UI_OPTIONS_KEY]: uiProps },
        uiReadonly: undefined,
      });
    });
    test('field with empty uiProps, uiSchema for the field and schemaReadonly true', () => {
      const uiSchema = { foo: { 'ui:widget': 'bar' } };
      expect(computeFieldUiSchema('foo', {}, uiSchema, true)).toEqual({
        fieldUiSchema: {
          ...uiSchema.foo,
          'ui:readonly': true,
        },
        uiReadonly: true,
      });
    });
    test('field with empty uiProps, uiSchema having readonly false in ui:options for the field and schemaReadonly true', () => {
      const uiOptions = { readonly: false };
      const uiSchema = {
        foo: { 'ui:widget': 'bar', [UI_OPTIONS_KEY]: uiOptions },
      };
      expect(computeFieldUiSchema('foo', {}, uiSchema, true)).toEqual({
        fieldUiSchema: {
          ...uiSchema.foo,
          [UI_OPTIONS_KEY]: { readonly: false },
        },
        uiReadonly: false,
      });
    });
    test('field with empty uiProps, uiSchema for the field and schemaReadonly false and forceReadonly true', () => {
      const uiSchema = { foo: { 'ui:widget': 'bar' } };
      expect(computeFieldUiSchema('foo', {}, uiSchema, false, true)).toEqual({
        fieldUiSchema: {
          ...uiSchema.foo,
          'ui:readonly': true,
        },
        uiReadonly: true,
      });
    });
    test('field with empty uiProps, uiSchema having readonly false in ui:options for the field and schemaReadonly unspecified and forceReadonly true', () => {
      const uiOptions = { readonly: false };
      const uiSchema = {
        foo: { 'ui:widget': 'bar', [UI_OPTIONS_KEY]: uiOptions },
      };
      expect(computeFieldUiSchema('foo', {}, uiSchema, undefined, true)).toEqual({
        fieldUiSchema: {
          ...uiSchema.foo,
          [UI_OPTIONS_KEY]: { readonly: true },
        },
        uiReadonly: true,
      });
    });
  });
  describe('computeUIComponentPropsFromGridSchema()', () => {
    test('gridSchema is undefined', () => {
      expect(computeUIComponentPropsFromGridSchema(registry)).toEqual({
        name: '',
        uiProps: {},
        UIComponent: null,
      });
    });
    test('gridSchema is a string', () => {
      expect(computeUIComponentPropsFromGridSchema(registry, 'foo')).toEqual({
        name: 'foo',
        uiProps: {},
        UIComponent: null,
      });
    });
    test('gridSchema names its field by a number, as a JSON layout can', () => {
      expect(computeUIComponentPropsFromGridSchema(registry, { name: 5 })).toEqual({
        name: '5',
        uiProps: {},
        UIComponent: null,
      });
    });
    test('gridSchema contains name and looked up placeholder', () => {
      const gridSchema = {
        name: 'foo',
        placeholder: '$lookup=PlaceholderText',
      };
      expect(computeUIComponentPropsFromGridSchema(registry, gridSchema)).toEqual({
        name: 'foo',
        uiProps: {
          placeholder: LOOKUP_MAP.PlaceholderText,
        },
        UIComponent: null,
      });
    });
    test('gridSchema contains name, other props and a render', () => {
      const gridSchema = { name: 'foo', fullWidth: true, render: TestRenderer };
      expect(computeUIComponentPropsFromGridSchema(registry, gridSchema)).toEqual({
        name: 'foo',
        uiProps: {
          fullWidth: true,
        },
        UIComponent: TestRenderer,
      });
    });
    test('gridSchema contains other props and a render, no name', () => {
      const gridSchema = { fullWidth: true, render: TestRenderer };
      expect(computeUIComponentPropsFromGridSchema(registry, gridSchema)).toEqual({
        name: '',
        uiProps: {
          fullWidth: true,
        },
        UIComponent: TestRenderer,
        // @ts-expect-error TS2740 because it is missing all of the FieldProps, which we don't need
        rendered: <TestRenderer data-testid={LayoutGridField.TEST_IDS.uiComponent} fullWidth />,
      });
    });
    test('gridSchema contains a render and a name that is neither a string nor a number, read as no name', () => {
      const gridSchema = { name: { field: 'foo' }, fullWidth: true, render: TestRenderer };
      expect(computeUIComponentPropsFromGridSchema(registry, gridSchema)).toEqual({
        name: '',
        uiProps: {
          fullWidth: true,
        },
        UIComponent: TestRenderer,
        // @ts-expect-error TS2740 because it is missing all of the FieldProps, which we don't need
        rendered: <TestRenderer data-testid={LayoutGridField.TEST_IDS.uiComponent} fullWidth />,
      });
    });
  });
  test('renders the field a number names in a cell, as a JSON layout can', () => {
    const schema: RJSFSchema = { type: 'object', properties: { 5: { type: 'string' } } };
    const props = getProps({ schema, formData: {}, layoutGridSchema: { name: 5 } });
    render(<LayoutGridField {...props} />);

    expect(screen.getByTestId(LayoutGridField.TEST_IDS.field)).toBeInTheDocument();
  });
  test('renders the component of a cell whose name is an object, rather than crashing', () => {
    const props = getProps({ layoutGridSchema: { name: { field: 'foo' }, render: TestRenderer } });
    render(<LayoutGridField {...props} />);

    expect(screen.getByTestId(LayoutGridField.TEST_IDS.uiComponent)).toBeInTheDocument();
  });
  test('renders nothing for a cell whose name is an object and has no render, rather than the parent again', () => {
    const { node } = createFormComponent({
      schema: { type: 'object', properties: { foo: { type: 'string' }, bar: { type: 'string' } } },
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': { children: ['foo', { name: { field: 'x' } }] } },
      },
    });

    expect(Array.from(node.querySelectorAll('input'), (input) => input.id)).toEqual(['root_foo']);
  });
  test('renders nothing when there is no uiSchema', () => {
    const props = getProps();
    render(<LayoutGridField {...props} />);

    // Check for all the possible things rendered by the grid
    const uiComponent = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    const field = screen.queryByTestId(LayoutGridField.TEST_IDS.field);
    const layoutMultiSchemaField = screen.queryByTestId(LayoutGridField.TEST_IDS.layoutMultiSchemaField);
    const row = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    const col = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);

    // and find none of them
    expect(uiComponent).not.toBeInTheDocument();
    expect(field).not.toBeInTheDocument();
    expect(layoutMultiSchemaField).not.toBeInTheDocument();
    expect(row).not.toBeInTheDocument();
    expect(col).not.toBeInTheDocument();
  });
  test('renderField with render=TestRenderer via LAYOUT_GRID_OPTION', () => {
    const options = { name: 'foo', myProp: true };
    const props = getProps({
      uiSchema: {
        [LAYOUT_GRID_OPTION]: { ...options, render: TestRenderer },
      },
    });
    render(<LayoutGridField {...props} />);
    // The props readonly flag is transformed to readOnly
    const expectedProps = {
      ...props,
      ...options,
      readOnly: props.readonly,
      readonly: undefined,
    };
    // Renders the uiComponent with the props and options forwarded
    const uiComponent = screen.getByTestId(LayoutGridField.TEST_IDS.uiComponent);
    expect(uiComponent).toHaveTextContent(stringifyProps(expectedProps));
  });
  test('renderField with render=TestRenderer for an index past a tuple without additionalItems', () => {
    const options = { name: 'tuple.1' };
    const props = getProps({
      schema: { type: 'object', properties: { tuple: { type: 'array', items: [{ type: 'string' }] } } },
      formData: { tuple: ['a'] },
      uiSchema: { [LAYOUT_GRID_OPTION]: { ...options, render: TestRenderer } },
    });
    render(<LayoutGridField {...props} />);
    expect(screen.getByTestId(LayoutGridField.TEST_IDS.uiComponent)).toBeInTheDocument();
    expect(screen.queryByTestId(LayoutGridField.TEST_IDS.field)).not.toBeInTheDocument();
  });
  test.each<[string, RJSFSchema]>([
    ['a $ref to {}', { $ref: '#/definitions/Any' }],
    ['{}', {}],
  ])('renderField with render=TestRenderer past a tuple whose additionalItems is %s', (_, additionalItems) => {
    const options = { name: 'tuple.1' };
    const props = getProps({
      schema: {
        type: 'object',
        definitions: { Any: {} },
        properties: { tuple: { type: 'array', items: [{ type: 'string' }], additionalItems } },
      },
      formData: { tuple: ['a', 'b'] },
      uiSchema: { [LAYOUT_GRID_OPTION]: { ...options, render: TestRenderer } },
    });
    render(<LayoutGridField {...props} />);
    expect(screen.getByTestId(LayoutGridField.TEST_IDS.uiComponent)).toBeInTheDocument();
    expect(screen.queryByTestId(LayoutGridField.TEST_IDS.field)).not.toBeInTheDocument();
  });
  test('renderField with a memo() render via LAYOUT_GRID_OPTION and name is not provided', () => {
    const options = { myProp: true };
    const props = getProps({
      uiSchema: {
        [LAYOUT_GRID_OPTION]: { ...options, render: memo(TestRenderer) },
      },
    });
    render(<LayoutGridField {...props} />);
    const uiComponent = screen.getByTestId(LayoutGridField.TEST_IDS.uiComponent);
    expect(uiComponent).toHaveTextContent(stringifyProps(options));
  });
  describe('a render that resolves to nothing', () => {
    const consoleWarnSuppression = setupConsoleWarnSuppression();
    test.each<[string, unknown, Record<string, unknown>, string]>([
      ['is not a string or component', {}, {}, 'is not a component (got object)'],
      ['names nothing', 'nonexistant', {}, `names no value in formContext.${LOOKUP_MAP_NAME} ('nonexistant')`],
      [
        'names a value that is not a component',
        'FooClass',
        { FooClass: 'Foo' },
        `names a value in formContext.${LOOKUP_MAP_NAME} ('FooClass') that is not a component (got string)`,
      ],
      [
        'names a React element',
        'Nav',
        { Nav: testRendererElement },
        `names a value in formContext.${LOOKUP_MAP_NAME} ('Nav') that is a React element rather than a component ` +
          '(pass MyRenderer, not <MyRenderer />)',
      ],
      [
        'is a React element',
        testRendererElement,
        {},
        'is a React element rather than a component (pass MyRenderer, not <MyRenderer />)',
      ],
    ])(
      'renderField warns about a render that %s, naming the field the grid belongs to',
      (_, cellRender, lookup, why) => {
        const registry = getTestRegistry({}, REGISTRY_FIELDS, {}, {}, { [LOOKUP_MAP_NAME]: lookup });
        const props = getProps({ uiSchema: { [LAYOUT_GRID_OPTION]: { render: cellRender } }, registry });
        render(<LayoutGridField {...props} />);
        expect(screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent)).not.toBeInTheDocument();
        expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
          `ui:layoutGrid render for a cell in "${props.id}" (${props.fieldPath}) ${why}, so it is ignored.`,
        );
      },
    );
    test.each(['', false, 0, null])(
      'renderField warns about a render of %j as a cell with no render, since it asks for none',
      (empty) => {
        const props = getProps({ uiSchema: { [LAYOUT_GRID_OPTION]: { render: empty } } });
        render(<LayoutGridField {...props} />);
        expect(screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent)).not.toBeInTheDocument();
        expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
          `ui:layoutGrid cell in "${props.id}" (${props.fieldPath}) names no field, so it renders nothing. [layout-grid-renders-nothing]`,
        );
      },
    );
    test('renderField names a cell whose name resolves to no schema in the warning', () => {
      const props = getProps({
        schema: SAMPLE_SCHEMA,
        uiSchema: { [LAYOUT_GRID_OPTION]: { name: 'notInSchema', render: 'nonexistant' } },
        registry: sampleSchemaRegistry,
      });
      render(<LayoutGridField {...props} />);
      expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
        `ui:layoutGrid render for cell 'notInSchema' in "${props.id}" (${props.fieldPath}) names no value in ` +
          `formContext.${LOOKUP_MAP_NAME} ('nonexistant'), so it is ignored.`,
      );
    });
    test('renderField does not warn about the render of a cell whose name resolves to a schema, which never uses it', () => {
      const props = getProps({
        schema: SAMPLE_SCHEMA,
        uiSchema: { [LAYOUT_GRID_OPTION]: { name: 'simpleString', render: 'nonexistant' } },
        registry: sampleSchemaRegistry,
      });
      render(<LayoutGridField {...props} />);
      expect(screen.getByTestId(LayoutGridField.TEST_IDS.field)).toBeInTheDocument();
      expect(consoleWarnSuppression.consoleSpy).not.toHaveBeenCalled();
    });
  });
  test('renderField with render=TestRenderer via LAYOUT_GRID_OPTION and name is not provided', () => {
    const options = { myProp: true };
    const props = getProps({
      uiSchema: {
        [LAYOUT_GRID_OPTION]: { ...options, render: TestRenderer },
      },
    });
    render(<LayoutGridField {...props} />);
    // Renders the uiComponent with only the options forwarded
    const uiComponent = screen.getByTestId(LayoutGridField.TEST_IDS.uiComponent);
    expect(uiComponent).toHaveTextContent(stringifyProps(options));
  });
  test('renderField via name explicit layoutGridSchema', async () => {
    const fieldName = 'simpleString';
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: sampleUISchema,
      layoutGridSchema: fieldName,
      registry: sampleSchemaRegistry,
    });
    const fieldPath = toFieldPath(fieldName, props.fieldPath);
    const fieldId = fieldPathToId(fieldPath, props.registry.globalFormOptions);
    render(<LayoutGridField {...props} />);
    // Renders a field
    const field = screen.getByTestId(LayoutGridField.TEST_IDS.field);
    expect(field).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, fieldName)));
    // Test onChange, onFocus, onBlur
    const input = within(field).getByRole('textbox');
    // Click on the input to cause the focus
    await userEvent.click(input);
    expect(props.onFocus).toHaveBeenCalledWith(fieldId, '');
    // Type to trigger the onChange
    await userEvent.type(input, 'foo');
    expect(props.onChange).toHaveBeenCalledWith('foo', fieldPath, undefined, fieldId);
    // Tab out of the input field to cause the blur
    await userEvent.tab();
    expect(props.onBlur).toHaveBeenCalledWith(fieldId, 'foo');
  });
  test('renderField via name explicit layoutGridSchema, nested array', async () => {
    const fieldName = 'listOfStrings';
    const props = getProps({
      schema: nestedSchema,
      uiSchema: nestedUiSchema,
      layoutGridSchema: fieldName,
      registry: nestedSchemaRegistry,
    });
    const fieldPath = toFieldPath(fieldName, props.fieldPath);
    const fieldId = fieldPathToId(fieldPath, props.registry.globalFormOptions);
    render(<LayoutGridField {...props} />);
    // Renders a field
    const field = screen.getByTestId(LayoutGridField.TEST_IDS.field);
    expect(field).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, fieldName)));
    // Test onChange, onFocus, onBlur
    const input = within(field).getByRole('textbox');
    // Click on the input to cause the focus
    await userEvent.click(input);
    expect(props.onFocus).toHaveBeenCalledWith(fieldId, '');
    // Type to trigger the onChange
    await userEvent.type(input, 'foo');
    expect(props.onChange).toHaveBeenCalledWith('foo', fieldPath, undefined, fieldId);
    // Tab out of the input field to cause the blur
    await userEvent.tab();
    expect(props.onBlur).toHaveBeenCalledWith(fieldId, 'foo');
  });
  test('renderField via name explicit layoutGridSchema, nested object', async () => {
    const fieldName = 'mapOfStrings';
    const props = getProps({
      schema: nestedSchema,
      uiSchema: nestedUiSchema,
      layoutGridSchema: fieldName,
      registry: nestedSchemaRegistry,
    });
    const fieldPath = toFieldPath(fieldName, props.fieldPath);
    const fieldId = fieldPathToId(fieldPath, props.registry.globalFormOptions);
    render(<LayoutGridField {...props} />);
    // Renders a field
    const field = screen.getByTestId(LayoutGridField.TEST_IDS.field);
    expect(field).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, fieldName)));
    // Test onChange, onFocus, onBlur
    const input = within(field).getByRole('textbox');
    // Click on the input to cause the focus
    await userEvent.click(input);
    expect(props.onFocus).toHaveBeenCalledWith(fieldId, '');
    // Type to trigger the onChange
    await userEvent.type(input, 'foo');
    expect(props.onChange).toHaveBeenCalledWith('foo', fieldPath, undefined, fieldId);
    // Tab out of the input field to cause the blur
    await userEvent.tab();
    expect(props.onBlur).toHaveBeenCalledWith(fieldId, 'foo');
  });
  test('renderField via object explicit layoutGridSchema, otherProps', () => {
    const fieldName = 'employment';
    const globalUiOptions = { propToApplyToAllFields: 'foobar' };
    const otherProps = {
      hideError: true,
      name: 'value will be overridden by name from layoutGridSchema',
    };
    const otherUIProps = { inline: true };
    const props = getProps({
      schema: GRID_FORM_SCHEMA,
      uiSchema: {
        ...gridFormUISchema,
        [UI_GLOBAL_OPTIONS_KEY]: globalUiOptions,
      },
      formData: {},
      errorSchema: { employment: {} },
      fieldPath: ROOT_FIELD_PATH,
      id: gridFormSchemaRegistry.globalFormOptions.idPrefix,
      layoutGridSchema: {
        name: fieldName,
        ...otherUIProps,
      },
      registry: gridFormSchemaRegistry,
    });
    render(<LayoutGridField {...props} {...otherProps} />);
    const field = screen.getByTestId(LayoutGridField.TEST_IDS.layoutMultiSchemaField);
    const expected = getExpectedPropsForField(props, fieldName, otherProps, otherUIProps);
    // A discriminated cell names the field rendering its selector in place of the options, over the `ui:field` its own
    // uiSchema names
    expect(field).toHaveTextContent(
      stringifyProps({
        ...expected,
        uiSchema: {
          ...expected.uiSchema,
          [UI_FIELD_KEY]: 'LayoutMultiSchemaField',
          'ui:fieldReplacesAnyOrOneOf': true,
        },
      }),
    );
  });
  test('renderField via object explicit readonlySchema, and uiSchema readonly override', () => {
    const fieldName = 'string';
    const props = getProps({
      schema: readonlySchema,
      uiSchema: readonlyUISchema,
      formData: {},
      errorSchema: { string: {} },
      fieldPath: ROOT_FIELD_PATH,
      id: readonlySchemaRegistry.globalFormOptions.idPrefix,
      layoutGridSchema: {
        name: fieldName,
      },
      registry: readonlySchemaRegistry,
    });
    render(<LayoutGridField {...props} />);
    const field = screen.getByTestId(LayoutGridField.TEST_IDS.field);
    expect(field).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, fieldName)));
  });
  test('renderRow', () => {
    const gridProps = { spacing: 2 };
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: sampleUISchema,
      formData: {},
      layoutGridSchema: {
        [GridType.ROW]: { ...gridProps, children: GRID_CHILDREN },
      },
      registry: sampleSchemaRegistry,
    });
    render(<LayoutGridField {...props} />);
    // Renders an outer grid row
    const row = screen.getByTestId(LayoutGridField.TEST_IDS.row);
    expect(row).toBeInTheDocument();
    // Renders 2 fields in the row
    const fields = within(row).getAllByTestId(LayoutGridField.TEST_IDS.field);
    expect(fields).toHaveLength(GRID_CHILDREN.length);
    // First field as the first child
    expect(fields[0]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[0])));
    // Second field as the second child
    expect(fields[1]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[1])));
  });
  test('renderRow with a className', () => {
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: sampleUISchema,
      formData: {},
      layoutGridSchema: {
        [GridType.ROW]: { className: ColumnWidth6, children: GRID_CHILDREN },
      },
      registry: sampleSchemaRegistry,
    });
    render(<LayoutGridField {...props} />);
    // Renders the grid row with its className
    const row = screen.getByTestId(LayoutGridField.TEST_IDS.row);
    expect(row).toHaveClass(ColumnWidth6);
    // Renders 2 fields in the row
    const fields = within(row).getAllByTestId(LayoutGridField.TEST_IDS.field);
    expect(fields).toHaveLength(GRID_CHILDREN.length);
    // First field as the first child
    expect(fields[0]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[0])));
    // Second field as the second child
    expect(fields[1]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[1])));
  });
  test('renderCol', () => {
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: sampleUISchema,
      formData: {},
      layoutGridSchema: {
        [GridType.COLUMN]: { className: ColumnWidth6, children: GRID_CHILDREN },
      },
      registry: sampleSchemaRegistry,
    });
    render(<LayoutGridField {...props} />);
    // Renders an outer grid item with width 6, but not a row
    const col = screen.getByTestId(LayoutGridField.TEST_IDS.col);
    expect(col).toHaveClass(ColumnWidth6);
    // Renders 2 fields in the column
    const fields = within(col).getAllByTestId(LayoutGridField.TEST_IDS.field);
    expect(fields).toHaveLength(GRID_CHILDREN.length);
    // First field as the first child
    expect(fields[0]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[0])));
    // Second field as the second child
    expect(fields[1]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[1])));
  });
  test('renderColumns', () => {
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: sampleUISchema,
      formData: {},
      layoutGridSchema: {
        [GridType.COLUMNS]: {
          className: ColumnWidth6,
          children: GRID_CHILDREN,
        },
      },
      registry: sampleSchemaRegistry,
    });
    render(<LayoutGridField {...props} />);
    // Renders two outer columns
    const cols = screen.getAllByTestId(LayoutGridField.TEST_IDS.col);
    expect(cols).toHaveLength(GRID_CHILDREN.length);
    // First column is a grid item with width 6
    expect(cols[0]).toHaveClass(ColumnWidth6);
    // Renders first field in the first column
    let field = within(cols[0]).getByTestId(LayoutGridField.TEST_IDS.field);
    expect(field).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[0])));
    // First column is a grid item with 6
    expect(cols[1]).toHaveClass(ColumnWidth6);
    // Renders second field in the second column
    field = within(cols[1]).getByTestId(LayoutGridField.TEST_IDS.field);
    expect(field).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[1])));
  });
  test('renderCondition, condition passes, field and empty value, NONE operator, has formData', async () => {
    const fieldName = 'simpleString';
    const gridProps = {
      operator: Operators.NONE,
      field: fieldName,
      value: null,
    };
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: {
        ...sampleUISchema,
        [fieldName]: { ...sampleUISchema[fieldName], [PASSES_EXTRA_ERROR_KEY]: true },
      },
      formData: { [fieldName]: 'foo' },
      layoutGridSchema: {
        [GridType.CONDITION]: { ...gridProps, children: GRID_CHILDREN },
      },
      registry: sampleSchemaRegistry,
    });
    const fieldPath = toFieldPath(fieldName, props.fieldPath);
    const fieldId = fieldPathToId(fieldPath, props.registry.globalFormOptions);
    render(<LayoutGridField {...props} />);
    // Renders 2 fields
    const fields = screen.getAllByTestId(LayoutGridField.TEST_IDS.field);
    expect(fields).toHaveLength(GRID_CHILDREN.length);
    // First field as the first child
    expect(fields[0]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[0])));
    // Second field as the second child
    expect(fields[1]).toHaveTextContent(stringifyProps(getExpectedPropsForField(props, GRID_CHILDREN[1])));
    // Test onChange and value in the input
    const input = within(fields[0]).getByRole('textbox');
    expect(input).toHaveValue((props.formData as Record<string, string>)[fieldName]);
    await userEvent.type(input, '!');
    expect(props.onChange).toHaveBeenCalledWith('foo!', fieldPath, EXTRA_ERROR, fieldId);
  });
  test('renderCondition, condition fails, field and null value, NONE operator, no data', () => {
    const gridProps = {
      operator: Operators.NONE,
      field: 'simpleString',
      value: null,
    };
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: sampleUISchema,
      layoutGridSchema: {
        [GridType.CONDITION]: { ...gridProps, children: GRID_CHILDREN },
      },
      registry: sampleSchemaRegistry,
    });
    render(<LayoutGridField {...props} />);
    // Check for all the possible things rendered by the grid
    const uiComponent = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    const field = screen.queryByTestId(LayoutGridField.TEST_IDS.field);
    const layoutMultiSchemaField = screen.queryByTestId(LayoutGridField.TEST_IDS.layoutMultiSchemaField);
    const row = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    const col = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    // and find none of them
    expect(uiComponent).not.toBeInTheDocument();
    expect(field).not.toBeInTheDocument();
    expect(layoutMultiSchemaField).not.toBeInTheDocument();
    expect(row).not.toBeInTheDocument();
    expect(col).not.toBeInTheDocument();
  });
  test('renderCondition, condition fails, no field or value specified', () => {
    const gridProps = { operator: Operators.ALL };
    const props = getProps({
      schema: SAMPLE_SCHEMA,
      uiSchema: sampleUISchema,
      layoutGridSchema: {
        [GridType.CONDITION]: { ...gridProps, children: GRID_CHILDREN },
      },
      registry: sampleSchemaRegistry,
    });
    render(<LayoutGridField {...props} />);
    // Check for all the possible things rendered by the grid
    const uiComponent = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    const field = screen.queryByTestId(LayoutGridField.TEST_IDS.field);
    const layoutMultiSchemaField = screen.queryByTestId(LayoutGridField.TEST_IDS.layoutMultiSchemaField);
    const row = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    const col = screen.queryByTestId(LayoutGridField.TEST_IDS.uiComponent);
    // and find none of them
    expect(uiComponent).not.toBeInTheDocument();
    expect(field).not.toBeInTheDocument();
    expect(layoutMultiSchemaField).not.toBeInTheDocument();
    expect(row).not.toBeInTheDocument();
    expect(col).not.toBeInTheDocument();
  });
});

describe('a span on a ui:row', () => {
  // Every theme's GridTemplate reads a span on a column only, so a row's would otherwise vanish without a sign why
  const consoleWarnSuppression = setupConsoleWarnSuppression();
  const schema: RJSFSchema = { type: 'object', properties: { name: { type: 'string' } } };
  const gridUiSchema = (rowProps: GenericObjectType): UiSchema => ({
    'ui:field': 'LayoutGridField',
    'ui:layoutGrid': { 'ui:row': { ...rowProps, children: [{ 'ui:col': { span: 6, children: ['name'] } }] } },
  });

  test('warns that it is ignored', () => {
    createFormComponent({ schema, uiSchema: gridUiSchema({ span: 6 }) });
    expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledWith(
      'span on a ui:row in "root" is ignored, since span sizes a ui:col or ui:columns rather than a row. [row-span-ignored]',
    );
  });
  test('warns once for an array whose every item renders the same uiSchema entry', () => {
    createFormComponent({
      schema: { type: 'array', items: schema },
      uiSchema: { items: gridUiSchema({ span: 6 }) },
      initialFormData: [{}, {}],
    });
    const rowWarnings = consoleWarnSuppression.consoleSpy.mock.calls.filter(([message]) =>
      String(message).startsWith('span on a ui:row'),
    );
    expect(rowWarnings).toEqual([
      [
        'span on a ui:row in "root_[]" ([]) is ignored, since span sizes a ui:col or ui:columns rather than a row. [row-span-ignored]',
      ],
    ]);
  });
  test('warns once for an object whose every extra key renders the same uiSchema entry', () => {
    createFormComponent({
      schema: { type: 'object', additionalProperties: schema },
      uiSchema: { additionalProperties: gridUiSchema({ span: 6 }) },
      initialFormData: { a: {}, b: {} },
    });
    const rowWarnings = consoleWarnSuppression.consoleSpy.mock.calls.filter(([message]) =>
      String(message).startsWith('span on a ui:row'),
    );
    expect(rowWarnings).toEqual([
      [
        'span on a ui:row in "root_{}" ({}) is ignored, since span sizes a ui:col or ui:columns rather than a row. [row-span-ignored]',
      ],
    ]);
  });
  test("warns apart for the same mistake in two options' entries, naming each option entry", async () => {
    createFormComponent({
      schema: {
        anyOf: [
          { ...schema, title: 'A' },
          { ...schema, title: 'B' },
        ],
      },
      uiSchema: { anyOf: [gridUiSchema({ span: 6 }), gridUiSchema({ span: 6 })] },
    });
    await userEvent.selectOptions(screen.getAllByRole('combobox')[0], 'B');
    const rowWarnings = consoleWarnSuppression.consoleSpy.mock.calls.filter(([message]) =>
      String(message).startsWith('span on a ui:row'),
    );
    expect(rowWarnings).toEqual([
      [
        'span on a ui:row in the uiSchema.anyOf[0] entry of "root" is ignored, since span sizes a ui:col or ' +
          'ui:columns rather than a row. [row-span-ignored]',
      ],
      [
        'span on a ui:row in the uiSchema.anyOf[1] entry of "root" is ignored, since span sizes a ui:col or ' +
          'ui:columns rather than a row. [row-span-ignored]',
      ],
    ]);
  });
  test("keeps it from a custom GridTemplate's row", () => {
    const rowProps: GenericObjectType[] = [];
    function RecordingGridTemplate({ children, column, ...props }: GridTemplateProps) {
      if (!column) {
        rowProps.push(props);
      }
      return <div>{children}</div>;
    }
    createFormComponent({
      schema,
      uiSchema: gridUiSchema({ span: 6, className: 'my-row' }),
      templates: { GridTemplate: RecordingGridTemplate },
    });
    expect(rowProps).toEqual([expect.objectContaining({ className: 'my-row' })]);
    expect(rowProps[0]).not.toHaveProperty('span');
  });
  test("doesn't warn about a column's span", () => {
    createFormComponent({ schema, uiSchema: gridUiSchema({}) });
    expect(consoleWarnSuppression.consoleSpy).not.toHaveBeenCalled();
  });
});

describe("a column's fieldId", () => {
  const consoleWarnSuppression = setupConsoleWarnSuppression();
  const schema: RJSFSchema = {
    type: 'object',
    properties: {
      a: { type: 'string' },
      b: { type: 'string' },
      person: { type: 'object', properties: { first: { type: 'string' } } },
      list: { type: 'array', items: { type: 'string' } },
      5: { type: 'string' },
    },
  };
  const recordFieldIds = (row: GenericObjectType) => {
    const fieldIds: { column?: boolean; fieldId?: string }[] = [];
    function RecordingGridTemplate({ children, column, fieldId }: GridTemplateProps) {
      fieldIds.push({ column, fieldId });
      return <div>{children}</div>;
    }
    createFormComponent({
      schema,
      uiSchema: { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { 'ui:row': row } },
      templates: { GridTemplate: RecordingGridTemplate },
    });
    return fieldIds;
  };

  test("is the id of a ui:col's first field, named by a string or an object", () => {
    expect(
      recordFieldIds({
        children: [{ 'ui:col': { children: ['a', 'b'] } }, { 'ui:col': { children: [{ name: 'b' }] } }],
      }),
    ).toEqual([
      { column: undefined, fieldId: 'root' },
      { column: true, fieldId: 'root_a' },
      { column: true, fieldId: 'root_b' },
    ]);
  });
  test("is the id of each ui:columns column's own field, down a dotted path", () => {
    expect(recordFieldIds({ children: [{ 'ui:columns': { children: ['a', 'person.first'] } }] })).toEqual([
      { column: undefined, fieldId: 'root' },
      { column: true, fieldId: 'root_a' },
      { column: true, fieldId: 'root_person_first' },
    ]);
  });
  test('is the id an array item field renders with, for a column naming it by index', () => {
    expect(recordFieldIds({ children: [{ 'ui:col': { children: ['list.1'] } }] })).toEqual([
      { column: undefined, fieldId: 'root' },
      { column: true, fieldId: 'root_list_1' },
    ]);
  });
  test('is the id of the field a column names by a number, as a JSON layout can', () => {
    expect(recordFieldIds({ children: [{ 'ui:col': { children: [{ name: 5 }] } }] })).toEqual([
      { column: undefined, fieldId: 'root' },
      { column: true, fieldId: 'root_5' },
    ]);
  });
  test('is the id of the field a number cell names, past a null cell', () => {
    expect(recordFieldIds({ children: [{ 'ui:col': { children: [null, 5] } }] })).toEqual([
      { column: undefined, fieldId: 'root' },
      { column: true, fieldId: 'root_5' },
    ]);
  });
  test("is the grid's own id for a ui:col naming no field of its own", () => {
    expect(
      recordFieldIds({ children: [{ 'ui:col': { children: [{ 'ui:row': { children: ['a'] } }] } }] }).slice(0, 3),
    ).toEqual([
      { column: undefined, fieldId: 'root' },
      { column: true, fieldId: 'root' },
      { column: undefined, fieldId: 'root' },
    ]);
  });
  test('skips a render cell whose name the schema does not hold', () => {
    const Nav = () => <nav />;
    expect(
      recordFieldIds({
        children: [
          { 'ui:col': { children: [{ name: 'nav', render: Nav }, 'b'] } },
          { 'ui:col': { children: [{ name: 'nav', render: Nav }] } },
        ],
      }),
    ).toEqual([
      { column: undefined, fieldId: 'root' },
      { column: true, fieldId: 'root_b' },
      { column: true, fieldId: 'root' },
    ]);
  });
  test('lets each column of one grid log its own span warning', () => {
    createFormComponent({
      schema,
      uiSchema: {
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { 'ui:row': { children: [{ 'ui:columns': { span: 4.5, children: ['a', 'b'] } }] } },
      },
    });
    const halfStep = (id: string) =>
      `A layout grid column's \`span\` of 4.5 in "${id}" is not a whole number, which this theme's grid needs`;
    expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledWith(halfStep('root_a'));
    expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledWith(halfStep('root_b'));
  });
});

describe('a layout read from JSON', () => {
  const consoleWarnSuppression = setupConsoleWarnSuppression();
  const consoleErrorSuppression = setupConsoleErrorSuppression();
  const schema: RJSFSchema = {
    type: 'object',
    properties: { a: { type: 'string' }, 5: { type: 'string' }, flag: { type: 'number' } },
  };
  const renderedIds = (layoutGrid: unknown, formData?: GenericObjectType) => {
    const { node } = createFormComponent({
      schema,
      uiSchema: { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': layoutGrid },
      initialFormData: formData,
    });
    return Array.from(node.querySelectorAll('input'), (input) => input.id);
  };

  test('skips a null cell', () => {
    expect(renderedIds({ 'ui:row': { children: ['a', null] } })).toEqual(['root_a']);
  });
  test('skips a null cell in a ui:col', () => {
    expect(renderedIds({ 'ui:row': { children: [{ 'ui:col': { children: [null, 'a'] } }] } })).toEqual(['root_a']);
  });
  test('skips an undefined cell, such as a conditional one a layout built in code leaves out', () => {
    expect(renderedIds({ 'ui:row': { children: ['a', undefined] } })).toEqual(['root_a']);
  });
  test('skips an undefined cell in a ui:col', () => {
    expect(renderedIds({ 'ui:row': { children: [{ 'ui:col': { children: [undefined, 'a'] } }] } })).toEqual(['root_a']);
  });
  test('skips an undefined column of a ui:columns', () => {
    expect(renderedIds({ 'ui:row': { children: [{ 'ui:columns': { children: ['a', undefined] } }] } })).toEqual([
      'root_a',
    ]);
  });
  test('renders the field a number cell names, as it does for a name that is a number', () => {
    expect(renderedIds({ 'ui:row': { children: [5] } })).toEqual(['root_5']);
  });
  test('renders the field a number cell names in a ui:col', () => {
    expect(renderedIds({ 'ui:row': { children: [{ 'ui:col': { children: [5] } }] } })).toEqual(['root_5']);
  });
  test('reads a ui:condition field that is a number as the property it names', () => {
    const layoutGrid = {
      'ui:row': {
        children: [{ 'ui:condition': { field: 5, operator: 'all', value: 'yes', children: ['a'] } }],
      },
    };
    expect(renderedIds(layoutGrid, { 5: 'yes' })).toEqual(['root_a']);
    expect(renderedIds(layoutGrid, { 5: 'no' })).toEqual([]);
  });
  test('reads a ui:condition field that is neither a string nor a number as a condition not met', () => {
    const layoutGrid = {
      'ui:row': {
        children: [{ 'ui:condition': { field: { name: 'flag' }, operator: 'none', value: 'yes', children: ['a'] } }],
      },
    };
    expect(renderedIds(layoutGrid, { flag: 1 })).toEqual([]);
    expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
      'ui:layoutGrid ui:condition in "root" names no field, so it renders nothing. [layout-grid-renders-nothing]',
    );
  });
  test.each([
    ['missing', {}],
    ['empty', { field: '' }],
  ])('reads a ui:condition whose field is %s as a condition not met', (_, field) => {
    const layoutGrid = {
      'ui:row': { children: [{ 'ui:condition': { ...field, operator: 'none', value: 'yes', children: ['a'] } }] },
    };
    expect(renderedIds(layoutGrid, { flag: 1 })).toEqual([]);
    expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
      'ui:layoutGrid ui:condition in "root" names no field, so it renders nothing. [layout-grid-renders-nothing]',
    );
  });
  test.each([
    ['missing', undefined],
    ['not an object', 'ui:row'],
  ])('warns, and renders nothing, for a ui:layoutGrid that is %s', (_, layoutGrid) => {
    expect(renderedIds(layoutGrid)).toEqual([]);
    expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledExactlyOnceWith(
      'ui:layoutGrid in "root" is not an object, so the LayoutGridField renders nothing. [layout-grid-renders-nothing]',
    );
  });
  test.each([
    ['a misspelled name', { nmae: 'a' }],
    ['an empty name', { name: '' }],
    ['an empty string', ''],
  ])('warns, and renders nothing, for a cell with %s and no render', (_, cell) => {
    expect(renderedIds({ 'ui:row': { children: ['a', cell] } })).toEqual(['root_a']);
    expect(consoleWarnSuppression.consoleSpy).toHaveBeenCalledWith(
      'ui:layoutGrid cell in "root" names no field, so it renders nothing. [layout-grid-renders-nothing]',
    );
  });
  test.each([
    ['ui:columns', { 'ui:columns': { children: ['a', null, 5, null] } }, ['root_a', 'root_5']],
    ['ui:row', { 'ui:row': { children: ['a', null, null] } }, ['root_a']],
    ['ui:row of empty strings', { 'ui:row': { children: ['a', '', ''] } }, ['root_a']],
    ['ui:columns of empty strings', { 'ui:columns': { children: ['a', '', ''] } }, ['root_a']],
    ['ui:row with a number cell', { 'ui:row': { children: [5, 'a', null, null, null, null] } }, ['root_5', 'root_a']],
    [
      'ui:columns with a number cell',
      { 'ui:columns': { children: [5, 'a', null, null, null, null] } },
      ['root_5', 'root_a'],
    ],
  ])('renders the empty cells of a %s without a key collision', (_, layoutGrid, ids) => {
    expect(renderedIds(layoutGrid)).toEqual(ids);
    expect(consoleErrorSuppression.consoleSpy).not.toHaveBeenCalled();
  });
  test.each(['ui:row', 'ui:columns'])(
    'keeps the cells of a %s mounted when a conditional cell ahead of them comes in',
    (gridType) => {
      const uiSchema = (cell: unknown) => ({
        'ui:field': 'LayoutGridField',
        'ui:layoutGrid': { [gridType]: { children: [cell, 'a'] } },
      });
      const { node, rerender } = createFormComponent({ schema, uiSchema: uiSchema(undefined) });
      const input = node.querySelector('#root_a');
      rerender({ schema, uiSchema: uiSchema(5) });
      expect(node.querySelector('#root_5')).toBeInTheDocument();
      expect(node.querySelector('#root_a')).toBe(input);
    },
  );
  test.each(['ui:row', 'ui:col', 'ui:columns'])(
    'leaves out a false cell of a %s, such as a `cond && cell` one, as it does an undefined one',
    (gridType) => {
      const render = (cell: unknown) => {
        const { node } = createFormComponent({
          schema,
          uiSchema: { 'ui:field': 'LayoutGridField', 'ui:layoutGrid': { [gridType]: { children: ['a', cell] } } },
        });
        return node.innerHTML;
      };
      expect(render(false)).toBe(render(undefined));
      expect(consoleWarnSuppression.consoleSpy).not.toHaveBeenCalled();
    },
  );
  test('does not warn for a null cell, which renders nothing', () => {
    expect(renderedIds({ 'ui:row': { children: ['a', null] } })).toEqual(['root_a']);
    expect(consoleWarnSuppression.consoleSpy).not.toHaveBeenCalled();
  });
});
