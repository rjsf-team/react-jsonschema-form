import type { ArrayFieldItemCollapseTemplateProps, FormContextType, RJSFSchema, StrictRJSFSchema } from '@rjsf/utils';

/** Renders the native disclosure for an array item's fields. */
export default function ArrayFieldItemCollapseTemplate<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>({ rootProps, expanded, onExpandedChange, label, children }: ArrayFieldItemCollapseTemplateProps<T, S, F>) {
  return (
    <details
      {...rootProps}
      open={expanded}
      onToggle={({ currentTarget, target }) => {
        if (currentTarget === target) {
          onExpandedChange(currentTarget.open);
        }
      }}
    >
      <summary>{label}</summary>
      {children}
    </details>
  );
}
