import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { Flex } from '@fluentui/react-migration-v0-v9';
import { DateElement, getGroupAttributes, TranslatableString, useAltDateWidgetProps } from '@rjsf/utils';
import type { FormContextType, RJSFSchema, StrictRJSFSchema, WidgetProps } from '@rjsf/utils';

const useStyles = makeStyles({
  // `Flex`'s own `gap` spaces only the columns of a row, so the lines it wraps to would touch
  row: { gap: tokens.spacingHorizontalS },
  part: { minWidth: '96px' },
});

/** The `AltDateWidget` is an alternative widget for rendering date properties, as a wrapping row of selects
 *
 * @param props - The `WidgetProps` for this component
 */
export default function AltDateWidget<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: WidgetProps<T, S, F>) {
  const {
    id,
    label,
    disabled = false,
    readonly = false,
    autofocus = false,
    options,
    registry,
    onBlur,
    onFocus,
    presentation,
  } = props;
  const { translateString } = registry;
  const classes = useStyles();
  const { group } = getGroupAttributes<T, S, F>({ id, presentation }, 'group');
  const { elements, handleChange, handleClear, handleSetNow, buttonsDisabled } = useAltDateWidgetProps(props);

  return (
    <Flex wrap vAlign='center' id={id} {...group} className={classes.row}>
      {elements.map((elemProps, i) => (
        <div key={elemProps.type} className={classes.part}>
          <DateElement<T, S, F>
            rootId={id}
            label={label}
            select={handleChange}
            {...elemProps}
            disabled={disabled}
            readonly={readonly}
            registry={registry}
            onBlur={onBlur}
            onFocus={onFocus}
            autofocus={autofocus && i === 0}
            presentation={presentation}
          />
        </div>
      ))}
      {!options.hideNowButton && (
        <Button className='rjsf-btn-now' onClick={handleSetNow} disabled={buttonsDisabled}>
          {translateString(TranslatableString.NowLabel)}
        </Button>
      )}
      {!options.hideClearButton && (
        <Button className='rjsf-btn-clear' onClick={handleClear} disabled={buttonsDisabled}>
          {translateString(TranslatableString.ClearLabel)}
        </Button>
      )}
    </Flex>
  );
}
