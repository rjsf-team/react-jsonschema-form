// Written by `pnpm --filter @rjsf/codemod run build-warnings`, from test/buildWarnings.mts

/** The `migration` warning IDs v7 logs for each guide entry that has one, by the entry's slug */
export const WARNINGS: Record<string, string[]> = {
  'antd-grid-column-own-width-drops-span': ['antd-span-own-width'],
  'antd-grid-span-counts-twelfths': ['antd-span-twelfths'],
  'custom-field-passes-form-data-to-array-object-field': ['form-data-not-passed-through'],
  'experimental-component-update-strategy-removed': ['removed-form-prop'],
  'experimental-prefix-dropped': ['removed-form-prop'],
  'extra-errors-block-submit-by-default': ['removed-form-prop'],
  'form-data-shows-each-new-value-you-pass': ['form-data-ownership-changed'],
  'form-ref-reset-as-event-handler-seeds-event': ['reset-seeded-with-event'],
  'form-takes-initial-form-data-or-form-data': ['form-data-both-seeds'],
  'internal-form-wrapper-removed': ['removed-form-prop'],
  'layout-grid-without-layout-or-field-renders-nothing': ['layout-grid-renders-nothing'],
  'live-validate-live-omit-booleans-removed': ['live-validate-boolean'],
  'named-custom-field-applies-once-per-data-path': ['option-field-ignored'],
  'remove-empty-optional-objects-removed': ['removed-form-prop'],
  'schema-functions-take-schema-context': ['create-schema-utils-validator-arg'],
  'ui-global-options-hold-only-global-options': ['global-option-not-read'],
  'ui-options-field-and-reserved-keys-move-out': ['ui-options-key-ignored'],
  'ui-root-field-id-removed': ['ui-root-field-id-removed'],
};
