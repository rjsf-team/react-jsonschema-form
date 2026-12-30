import type { Dispatch, RefObject, SetStateAction } from 'react';
import { useCallback } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonGroup from '@mui/material/ButtonGroup';
import Drawer from '@mui/material/Drawer';
import Typography from '@mui/material/Typography';
import Form from '@rjsf/core';
import type { FormProps, FormRef, IChangeEvent } from '@rjsf/core';
import { DEFAULT_ID_PREFIX, DEFAULT_ID_SEPARATOR, isObject } from '@rjsf/utils';
import type { DefaultFormStateBehavior, RJSFSchema, UiSchema, ValidatorType } from '@rjsf/utils';
import localValidator from '@rjsf/validator-ajv8';

import base64 from '../utils/base64.ts';
import CopyLink from './CopyLink.tsx';
import RawValidatorTest from './RawValidatorTest.tsx';
import ValidatorSelector from './ValidatorSelector.tsx';

const DRAWER_WIDTH = '280px';

function OptionsButtons({ playGroundFormRef }: { playGroundFormRef: RefObject<FormRef | null> }) {
  const submitClick = useCallback(() => {
    playGroundFormRef.current?.submit();
  }, [playGroundFormRef]);
  const validateClick = useCallback(() => {
    playGroundFormRef.current?.validateForm();
  }, [playGroundFormRef]);
  const resetClick = useCallback(() => {
    playGroundFormRef.current?.reset();
  }, [playGroundFormRef]);
  return (
    <>
      <Typography variant='subtitle2' component='p'>
        Programmatic
      </Typography>
      <ButtonGroup size='small'>
        <Button title='Click me to submit the form programmatically.' onClick={submitClick}>
          Submit
        </Button>
        <Button title='Click me to validate the form programmatically.' onClick={validateClick}>
          Validate
        </Button>
        <Button title='Click me to reset the form programmatically.' onClick={resetClick}>
          Reset
        </Button>
      </ButtonGroup>
    </>
  );
}

const liveSettingsBooleanSchema: RJSFSchema = {
  type: 'object',
  title: 'Form Options',
  properties: {
    disabled: { type: 'boolean', title: 'Disable whole form' },
    readonly: { type: 'boolean', title: 'Readonly whole form' },
    noValidate: { type: 'boolean', title: 'Disable validation' },
    noHtml5Validate: { type: 'boolean', title: 'Disable HTML 5 validation' },
    focusOnFirstError: { type: 'boolean', title: 'Focus on 1st Error' },
    useFallbackUiForUnsupportedType: { type: 'boolean', title: 'Use Fallback UI', default: false },
    omitExtraData: { type: 'boolean', title: 'Omit extra data' },
    liveOmit: { type: 'string', title: 'Live omit', default: 'off', enum: ['off', 'onChange', 'onBlur'] },
    liveValidate: { type: 'string', title: 'Live validation', default: 'off', enum: ['off', 'onChange', 'onBlur'] },
    additionalPropertiesWhenAbsent: {
      type: 'string',
      title: 'Absent additionalProperties',
      default: 'forbid',
      enum: ['forbid', 'allow'],
    },
    showErrorList: {
      type: 'string',
      default: 'top',
      title: 'Show Error List',
      enum: [false, 'top', 'bottom'],
    },
    defaultFormStateBehavior: {
      title: 'Default Form State Behavior (Experimental)',
      type: 'object',
      properties: {
        arrayMinItems: {
          type: 'object',
          properties: {
            populate: {
              type: 'string',
              default: 'all',
              title: 'Populate minItems in arrays',
              oneOf: [
                {
                  type: 'string',
                  title: 'Populate remaining minItems with default values (legacy behavior)',
                  enum: ['all'],
                },
                {
                  type: 'string',
                  title: 'Only populate minItems with default values when field is required',
                  enum: ['requiredOnly'],
                },
                {
                  type: 'string',
                  title: 'Never populate minItems with default values',
                  enum: ['never'],
                },
              ],
            },
            mergeExtraDefaults: {
              title: 'Merge array defaults with formData',
              type: 'boolean',
              default: false,
            },
          },
        },
        allOf: {
          type: 'string',
          title: 'allOf defaults behaviour',
          default: 'skipDefaults',
          oneOf: [
            {
              type: 'string',
              title: 'Populate defaults with allOf',
              enum: ['populateDefaults'],
            },
            {
              type: 'string',
              title: 'Skip populating defaults with allOf',
              enum: ['skipDefaults'],
            },
          ],
        },
        constAsDefaults: {
          type: 'string',
          title: 'const as default behavior (unset by default)',
          oneOf: [
            {
              type: 'string',
              title: 'A const value will always be merged into the form as a default',
              enum: ['always'],
            },
            {
              type: 'string',
              title:
                'Deprecated: a `oneOf`/`anyOf` of several const values is left unpicked, as it is with the flag unset',
              enum: ['skipOneOf'],
            },
            {
              type: 'string',
              title: 'A const value will never be used as a default',
              enum: ['never'],
            },
          ],
        },
        emptyObjectFields: {
          type: 'string',
          title: 'Object fields default behavior',
          default: 'populateAllDefaults',
          oneOf: [
            {
              type: 'string',
              title:
                'Assign value to formData when default is primitive, non-empty object field, or is required (legacy behavior)',
              enum: ['populateAllDefaults'],
            },
            {
              type: 'string',
              title:
                'Assign value to formData when default is an object and parent is required, or default is primitive and is required',
              enum: ['populateRequiredDefaults'],
            },
            {
              type: 'string',
              title: 'Assign value to formData when only default is set',
              enum: ['skipEmptyDefaults'],
            },
            {
              type: 'string',
              title: 'Does not set defaults',
              enum: ['skipDefaults'],
            },
          ],
        },
        mergeDefaultsIntoFormData: {
          type: 'string',
          title: 'Merge defaults into formData',
          default: 'useFormDataIfPresent',
          oneOf: [
            {
              type: 'string',
              title: 'Use undefined field value if present',
              enum: ['useFormDataIfPresent'],
            },
            {
              type: 'string',
              title: 'Use default for undefined field value',
              enum: ['useDefaultIfFormDataUndefined'],
            },
          ],
        },
        nestedDefaultsPrecedence: {
          type: 'string',
          title: 'Nested defaults precedence',
          default: 'descendantWins',
          oneOf: [
            {
              type: 'string',
              title: 'Innermost (descendant) default value wins',
              enum: ['descendantWins'],
            },
            {
              type: 'string',
              title: 'Outermost (ancestor) default value wins',
              enum: ['ancestorWins'],
            },
          ],
        },
        requiredBooleanDefault: {
          type: 'string',
          title: 'Required boolean default',
          default: 'populateFalse',
          oneOf: [
            {
              type: 'string',
              title:
                'A required boolean with no default is set to false, unless the values its schema lists leave false out',
              enum: ['populateFalse'],
            },
            {
              type: 'string',
              title: 'A required boolean with no default stays undefined until answered',
              enum: ['skip'],
            },
          ],
        },
      },
    },
    idPrefix: { type: 'string', title: 'ID prefix', default: DEFAULT_ID_PREFIX },
    idSeparator: { type: 'string', title: 'ID separator', default: DEFAULT_ID_SEPARATOR, maximum: 2 },
  },
};

const liveSettingsBooleanUiSchema: UiSchema = {
  showErrorList: {
    'ui:widget': 'radio',
    'ui:options': {
      inline: true,
    },
  },
  liveValidate: {
    'ui:widget': 'radio',
    'ui:options': {
      inline: true,
    },
  },
  liveOmit: {
    'ui:widget': 'radio',
    'ui:options': {
      inline: true,
    },
  },
  additionalPropertiesWhenAbsent: {
    'ui:widget': 'radio',
    'ui:options': {
      inline: true,
    },
  },
  defaultFormStateBehavior: {
    'ui:options': {
      label: false,
    },
    arrayMinItems: {
      'ui:options': {
        label: false,
      },
    },
  },
  idPrefix: {
    'ui:options': {
      emptyValue: DEFAULT_ID_PREFIX,
    },
  },
  idSeparator: {
    'ui:options': {
      emptyValue: DEFAULT_ID_SEPARATOR,
    },
  },
};

/** The value of the drawer's `liveValidate` and `liveOmit` radios */
export type LiveFlag = 'off' | 'onChange' | 'onBlur';

/** The drawer's settings. Most are `Form` props spread straight onto it; `liveValidate` and `liveOmit` hold the drawer's
 * radio value, which `toLiveSetting()` maps onto the prop since `Form` has no `'off'`.
 */
export type LiveSettings = Pick<
  FormProps,
  | 'disabled'
  | 'readonly'
  | 'idPrefix'
  | 'idSeparator'
  | 'noHtml5Validate'
  | 'noValidate'
  | 'omitExtraData'
  | 'showErrorList'
  | 'useFallbackUiForUnsupportedType'
  | 'additionalPropertiesWhenAbsent'
> & {
  focusOnFirstError?: boolean;
  liveValidate?: LiveFlag;
  liveOmit?: LiveFlag;
  defaultFormStateBehavior?: DefaultFormStateBehavior;
};

type ArrayMinItems = NonNullable<DefaultFormStateBehavior['arrayMinItems']>;

/** `arrayMinItems` as a shared link may carry it */
export type LoadedArrayMinItems =
  | 'populate'
  | (Omit<ArrayMinItems, 'populate'> & { populate?: ArrayMinItems['populate'] | 'populate' });

/** The settings as a shared link may carry them. A v5 or v6 link holds `liveValidate` and `liveOmit` as booleans. A link
 * shared from the initial settings the playground had through v6 holds an `arrayMinItems` of `'populate'`, which
 * `DefaultFormStateBehavior` never allowed, a `validate` of `false`, and `useFallbackField`, which names no `Form` prop.
 * One shared after a change in the drawer can hold `'populate'` as its `arrayMinItems.populate`, the default the drawer
 * filled in through v6, which is none of the values that takes either.
 * `validate` was the name of the live validation toggle in early v5, whose links hold it in place of `liveValidate`.
 */
export type LoadedLiveSettings = Omit<LiveSettings, 'liveValidate' | 'liveOmit' | 'defaultFormStateBehavior'> & {
  liveValidate?: LiveFlag | boolean;
  liveOmit?: LiveFlag | boolean;
  defaultFormStateBehavior?: Omit<DefaultFormStateBehavior, 'arrayMinItems'> & {
    arrayMinItems?: LoadedArrayMinItems;
  };
  validate?: boolean;
  useFallbackField?: boolean;
};

interface OptionsDrawerProps {
  /** Changes whenever the playground loads a sample or a shared link, which remounts the options forms it seeds */
  loadKey: number;
  schema: RJSFSchema;
  uiSchema: UiSchema;
  formData: unknown;
  shareURL: string | null;
  theme: string;
  sampleName: string;
  validators: Record<string, ValidatorType>;
  validator: string;
  liveSettings: LiveSettings;
  playGroundFormRef: RefObject<FormRef | null>;
  setValidator: Dispatch<SetStateAction<string>>;
  setLiveSettings: Dispatch<SetStateAction<LiveSettings>>;
  setShareURL: Dispatch<SetStateAction<string | null>>;
}

export default function OptionsDrawer({
  loadKey,
  schema,
  uiSchema,
  formData,
  shareURL,
  theme,
  validators,
  validator,
  liveSettings,
  playGroundFormRef,
  setValidator,
  setLiveSettings,
  setShareURL,
  sampleName,
}: OptionsDrawerProps) {
  const onValidatorSelected = useCallback(
    (newValidator: string) => {
      setValidator(newValidator);
    },
    [setValidator],
  );

  const handleSetLiveSettings = useCallback(
    ({ formData: settingsData }: IChangeEvent) => {
      setLiveSettings((previousLiveSettings) => ({
        ...previousLiveSettings,
        ...(isObject(settingsData) ? settingsData : {}),
      }));
    },
    [setLiveSettings],
  );

  const onShare = useCallback(() => {
    const {
      location: { origin, pathname },
    } = document;

    try {
      const hash = base64.encode(
        JSON.stringify({
          formData,
          schema,
          uiSchema,
          theme,
          liveSettings,
          validator,
          sampleName,
        }),
      );

      setShareURL(`${origin}${pathname}#${hash}`);
    } catch (error) {
      setShareURL(null);
      // oxlint-disable-next-line no-console
      console.error(error);
    }
  }, [formData, liveSettings, schema, theme, uiSchema, validator, setShareURL, sampleName]);
  const drawerSx = { width: { xs: '100%', md: DRAWER_WIDTH }, p: 1 };
  return (
    <Drawer
      open
      variant='permanent'
      anchor='right'
      sx={drawerSx}
      slotProps={{
        paper: { sx: { ...drawerSx, position: { xs: 'static', md: 'fixed' }, height: { xs: 'auto', md: '100%' } } },
      }}
    >
      <Box sx={{ display: 'inline-flex', flexDirection: 'column', alignSelf: 'start' }}>
        <OptionsButtons playGroundFormRef={playGroundFormRef} />
        <CopyLink shareURL={shareURL} onShare={onShare} />
      </Box>
      <Form
        key={`options-${loadKey}`}
        idPrefix='rjsf_options'
        aria-label='Form Options'
        schema={liveSettingsBooleanSchema}
        initialFormData={liveSettings}
        validator={localValidator}
        onChange={handleSetLiveSettings}
        uiSchema={liveSettingsBooleanUiSchema}
      >
        <span />
      </Form>
      <ValidatorSelector
        key={`validator-${loadKey}`}
        validators={validators}
        validator={validator}
        select={onValidatorSelected}
      />
      <RawValidatorTest validator={validators[validator]} schema={schema} formData={formData} />
    </Drawer>
  );
}
