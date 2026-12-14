import type { CSSProperties } from 'react';
import Grid from '@mui/material/Grid';
import type { GridProps } from '@mui/material/Grid';
import TextField from '@mui/material/TextField';
import {
  ADDITIONAL_PROPERTY_FLAG,
  additionalKeyId,
  AdditionalPropertyKeySelect,
  buttonId,
  getAdditionalKeyAttributes,
  getUiOptions,
  hasAdditionalKeyLabel,
  hasSchemaMarker,
  isAdditionalKeyDisabled,
  isAdditionalRemoveDisabled,
  TranslatableString,
} from '@rjsf/utils';
import type {
  GenericObjectType,
  FormContextType,
  RJSFSchema,
  StrictRJSFSchema,
  WrapIfAdditionalTemplateProps,
} from '@rjsf/utils';

import { computeSxProps, getMuiProps, inputLabelId } from '../util.ts';
/** Properties available for the `rjsfSlotProps` target of the WrapIfAdditionalTemplate. */
export interface WrapIfAdditionalTemplateMuiProps extends GenericObjectType {
  /** RJSF-specific slot props for targeting child elements of the WrapIfAdditionalTemplate. */
  rjsfSlotProps?: {
    /** Props applied to the outermost `Grid` container. */
    wrapGridContainer?: GridProps;
    /** Props applied to the `Grid` item containing the key TextField. */
    wrapKeyGridItem?: GridProps;
    /** Props applied to the `Grid` item containing the field children. */
    wrapChildrenGridItem?: GridProps;
    /** Props applied to the `Grid` item containing the remove button. */
    wrapRemoveButtonGridItem?: GridProps;
  };
}

/** The `WrapIfAdditional` component is used by the `FieldTemplate` to rename, or remove properties that are
 * part of an `additionalProperties` part of a schema.
 *
 * @param props - The `WrapIfAdditionalProps` for this component
 */
export default function WrapIfAdditionalTemplate<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WrapIfAdditionalTemplateProps<T, S, F>) {
  const {
    children,
    classNames,
    style,
    disabled,
    id,
    label,
    keyName,
    onKeyRename,
    onKeyRenameBlur,
    onRemoveProperty,
    propertyNamesEnum,
    readonly,
    required,
    schema,
    uiSchema,
    registry,
  } = props;
  // The key is labelled wherever the value's label is drawn, by the template or the value's own component
  const hasKeyLabel = hasAdditionalKeyLabel<T, S, F>(props);
  const keyAttributes = getAdditionalKeyAttributes<T, S, F>(props);
  const { templates, translateString } = registry;
  // Button templates are not overridden in the uiSchema
  const { RemoveButton } = templates.ButtonTemplates;
  const keyLabel = translateString(TranslatableString.KeyLabel, [label]);
  const keyId = additionalKeyId(id);
  const additional = hasSchemaMarker(schema, ADDITIONAL_PROPERTY_FLAG);
  const btnStyle: CSSProperties = {
    flex: 1,
    paddingLeft: 6,
    paddingRight: 6,
    fontWeight: 'bold',
  };

  const uiOptions = getUiOptions<T, S, F>(uiSchema, registry.globalUiOptions);
  const { rjsfSlotProps: { wrapGridContainer, wrapKeyGridItem, wrapChildrenGridItem, wrapRemoveButtonGridItem } = {} } =
    getMuiProps<T, S, F, WrapIfAdditionalTemplateMuiProps>(uiOptions);

  if (!additional) {
    return (
      <div className={classNames} style={style}>
        {children}
      </div>
    );
  }

  return (
    <Grid
      container
      spacing={2}
      className={classNames}
      style={style}
      {...wrapGridContainer}
      sx={computeSxProps<GridProps>({ alignItems: 'flex-start' }, wrapGridContainer)}
    >
      {/* The free-text `TextField` below sets `fullWidth` itself; the key dropdown is the theme's own `SelectWidget`,
          which has no say in how wide this column wants it, and mui renders a bare `TextField` at intrinsic width.
          Sizing it from the column keeps the two branches the same width */}
      <Grid
        size={5.5}
        {...wrapKeyGridItem}
        sx={computeSxProps<GridProps>({ '& > .MuiFormControl-root': { width: '100%' } }, wrapKeyGridItem)}
      >
        {propertyNamesEnum ? (
          <AdditionalPropertyKeySelect<T, S, F>
            errorAttributes={keyAttributes}
            id={keyId}
            label={keyLabel}
            hideLabel={!hasKeyLabel}
            value={keyName}
            propertyNamesEnum={propertyNamesEnum}
            onKeyRename={onKeyRename}
            disabled={disabled}
            readonly={readonly}
            required={required}
            registry={registry}
          />
        ) : (
          <TextField
            key={keyName}
            fullWidth
            required={required}
            label={hasKeyLabel ? keyLabel : undefined}
            // `undefined` rather than `false`, which would override a theme's own default
            hiddenLabel={!hasKeyLabel || undefined}
            // Where `ui:label: false` leaves the key unlabelled, its label's text names it, as core's key input is named
            slotProps={{
              inputLabel: { id: inputLabelId(keyId) },
              htmlInput: {
                'aria-label': hasKeyLabel ? undefined : keyLabel,
                'aria-describedby': keyAttributes['aria-describedby'],
              },
            }}
            error={keyAttributes['aria-invalid']}
            defaultValue={keyName}
            disabled={isAdditionalKeyDisabled(props)}
            id={keyId}
            name={keyId}
            onBlur={!readonly ? onKeyRenameBlur : undefined}
            type='text'
          />
        )}
      </Grid>
      <Grid size={5.5} {...wrapChildrenGridItem}>
        {children}
      </Grid>
      <Grid {...wrapRemoveButtonGridItem} sx={computeSxProps<GridProps>({ mt: 1.5 }, wrapRemoveButtonGridItem)}>
        <RemoveButton
          id={buttonId(id, 'remove')}
          className='rjsf-object-property-remove'
          iconType='default'
          style={btnStyle}
          disabled={isAdditionalRemoveDisabled(props)}
          onClick={onRemoveProperty}
          uiSchema={uiSchema}
          registry={registry}
        />
      </Grid>
    </Grid>
  );
}
