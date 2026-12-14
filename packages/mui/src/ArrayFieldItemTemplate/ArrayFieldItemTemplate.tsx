import type { CSSProperties } from 'react';
import Box from '@mui/material/Box';
import type { BoxProps } from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import type { GridProps } from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import type { PaperProps } from '@mui/material/Paper';
import { getUiOptions, getTemplates } from '@rjsf/utils';
import type {
  ArrayFieldItemTemplateProps,
  FormContextType,
  RJSFSchema,
  StrictRJSFSchema,
  GenericObjectType,
} from '@rjsf/utils';

import { computeSxProps, getMuiProps } from '../util.ts';

/** Properties available for the `rjsfSlotProps` target of the ArrayFieldItemTemplate. */
export interface ArrayFieldItemTemplateMuiProps extends GenericObjectType {
  /** RJSF-specific slot props for targeting child elements of the ArrayFieldItemTemplate. */
  rjsfSlotProps?: {
    /** Props applied to the outermost `Grid` container. */
    arrayItemGridContainer?: GridProps;
    /** Props applied to the `Grid` item wrapping the item's content. */
    arrayItemGridItem?: GridProps;
    /** Props applied to the outer `Box` container. */
    arrayItemOuterBox?: BoxProps;
    /** Props applied to the `Paper` elevation component. */
    arrayItemPaper?: PaperProps;
    /** Props applied to the inner `Box` containing the actual children. */
    arrayItemInnerBox?: BoxProps;
    /** Props applied to the `Grid` containing the item's buttons. */
    arrayItemToolbarGrid?: GridProps;
  };
}

/** The `ArrayFieldItemTemplate` component is the template used to render an items of an array.
 *
 * @param props - The `ArrayFieldItemTemplateProps` props for the component
 */
export default function ArrayFieldItemTemplate<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>(props: ArrayFieldItemTemplateProps<T, S, F>) {
  const { children, buttonsProps, hasDescription, hasDisclosure, hasToolbar, uiSchema, registry } = props;
  const uiOptions = getUiOptions<T, S, F>(uiSchema, registry.globalUiOptions);
  const { ArrayFieldItemButtonsTemplate } = getTemplates<T, S, F>(registry, uiOptions);
  const btnStyle: CSSProperties = {
    flex: 1,
    paddingLeft: 6,
    paddingRight: 6,
    fontWeight: 'bold',
    minWidth: 0,
  };
  const contentPadding = 2;
  const itemGap = 2;
  const labelledFieldOffset = hasDescription ? -5 : -1.5;

  const {
    rjsfSlotProps: {
      arrayItemGridContainer,
      arrayItemGridItem,
      arrayItemInnerBox,
      arrayItemOuterBox,
      arrayItemPaper,
      arrayItemToolbarGrid,
    } = {},
  } = getMuiProps<T, S, F, ArrayFieldItemTemplateMuiProps>(uiOptions);

  return (
    <Grid
      container
      {...arrayItemGridContainer}
      sx={computeSxProps<GridProps>(
        hasDisclosure ? { alignItems: 'flex-start', mb: itemGap } : { alignItems: 'center' },
        arrayItemGridContainer,
      )}
    >
      <Grid
        size={hasDisclosure ? 'grow' : { xs: 8, sm: 9, md: 10, lg: 11, xl: 11.25 }}
        {...arrayItemGridItem}
        sx={computeSxProps(
          hasDisclosure
            ? {
                overflow: 'auto',
                minWidth: 'min(100%, 200px)',
                // Room inside the scroll box for the card's shadow, taken back by the margin
                pb: 1,
                mb: -1,
                // A percentage basis is the content's height in a column, where the basis of 0 from 'grow' collapses the item
                ...(arrayItemGridItem?.size === undefined && { flexBasis: 'min(100%, 200px)', width: '100%' }),
              }
            : { overflow: 'auto' },
          arrayItemGridItem,
        )}
      >
        <Box
          {...arrayItemOuterBox}
          sx={computeSxProps<BoxProps>(hasDisclosure ? {} : { mb: itemGap }, arrayItemOuterBox)}
        >
          <Paper elevation={2} {...arrayItemPaper}>
            <Box {...arrayItemInnerBox} sx={computeSxProps<BoxProps>({ p: contentPadding }, arrayItemInnerBox)}>
              {children}
            </Box>
          </Paper>
        </Box>
      </Grid>
      {hasToolbar && (
        <Grid
          {...arrayItemToolbarGrid}
          sx={computeSxProps<GridProps>(
            hasDisclosure ? { mt: contentPadding } : { mt: labelledFieldOffset },
            arrayItemToolbarGrid,
          )}
        >
          <ArrayFieldItemButtonsTemplate {...buttonsProps} style={btnStyle} />
        </Grid>
      )}
    </Grid>
  );
}
