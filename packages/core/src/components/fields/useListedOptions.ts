import { use, useMemo } from 'react';
import {
  deepEquals,
  getConditionBranches,
  getListedOptions,
  isConstantSelect,
  isDecidedByData,
  optionsList,
} from '@rjsf/utils';
import type { EnumOptionsType, FieldProps, FormContextType, Registry, StrictRJSFSchema, UiSchema } from '@rjsf/utils';

import { booleanListsConstantOptions, orderedOptionsUiSchema, useKeptOptions } from './fieldWidgetUtils.ts';
import { RenderedOptionContext, useWrittenSchema } from './WrittenSchemaContext.ts';

/** Returns the options of a select of constants whose `if`s decide which it offers: each option is offered by the branch
 * its own value takes rather than the one the value held takes
 *
 * @param props - The props of the field
 * @param listsOptions - Whether the field renders options
 * @param [booleanOptions] - For `BooleanField`, reads the options it labels from a schema and its uiSchema
 * @returns - The options, or `undefined` where no `if` decides them and the options of the field's `schema` stand
 */
export default function useListedOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  { schema, uiSchema, fieldPath, formData, registry }: FieldProps<T, S, F>,
  listsOptions: boolean,
  booleanOptions?: (
    schema: S,
    uiSchema: UiSchema<T, S, F> | undefined,
    registry: Registry<T, S, F>,
  ) => EnumOptionsType<S>[] | undefined,
): EnumOptionsType<S>[] | undefined {
  const written = useWrittenSchema(fieldPath, schema, uiSchema);
  const writtenSchema = written?.schema as S | undefined;
  const writtenUiSchema = written?.uiSchema as UiSchema<T, S, F> | undefined;
  const renderedOption = use(RenderedOptionContext);
  const option = renderedOption?.rendered === writtenSchema ? renderedOption : undefined;
  // Memoized apart from the schema of the value held, since each value an object takes can resolve to a schema of its own
  // and resolving every option again is slow for a long list
  const read = useMemo(() => {
    if (!listsOptions || writtenSchema === undefined) {
      return undefined;
    }
    const { schemaUtils } = registry;
    const ownSchema = option ? (option.forValue() as S) : writtenSchema;
    // Kept, since `getListedOptions()` asks for each value's schema again, and an `if` is checked for each
    const retrievedFor = new Map<unknown, S>();
    const retrieveFor = (value?: unknown) => {
      let retrieved = retrievedFor.get(value);
      if (!retrieved) {
        const own = schemaUtils.retrieveSchema(option ? (option.forValue(value) as S) : writtenSchema, value as T);
        // An object's extra keys are added to its `properties`, which hold no option, so one schema stands for the
        // objects that differ only in those, whose options are then read once
        const withoutKeys = { ...own, properties: undefined };
        retrieved =
          (typeof value === 'object' &&
            [...new Set(retrievedFor.values())].find((each) =>
              deepEquals({ ...each, properties: undefined }, withoutKeys),
            )) ||
          own;
        retrievedFor.set(value, retrieved);
      }
      return retrieved;
    };
    // `getListedOptions()` asks for an option merged afresh, for the schema as written, or for its copy without a `not`
    const retrieveSchema = (each: S, value?: T) =>
      value !== undefined && (option || each === writtenSchema)
        ? retrieveFor(value)
        : schemaUtils.retrieveSchema(each, value);
    const lists = (each: S) => isConstantSelect<S>(each, true);
    // With no data a field whose values are listed takes neither branch, so every option is read
    const base = retrieveFor();
    // Each value of an object with extra keys is resolved to a schema of its own, which is slow for a long list. An
    // option met with its parent's keywords is a merged copy, which doesn't say whether data decided either
    if (!option && !isDecidedByData<S>(base)) {
      return undefined;
    }
    const baseLists = lists(base);
    const valuesOf = (each: S): unknown[] => {
      const options = booleanOptions
        ? booleanOptions(each, undefined, registry)
        : lists(each) && optionsList<T, S, F>(each);
      return options ? options.map(({ value }) => value) : [];
    };
    // An object listing none of its own is checked against `{}`, so the options are those of every branch, in the order
    // the branches are written rather than the one `{}` takes first
    const branchesRead = new Set<S>();
    const branchValues = (each: S): unknown[] =>
      getConditionBranches<S>(each).flatMap((branch) => {
        // A branch can hold a `$ref` to the schema holding it
        if (branchesRead.has(branch)) {
          return [];
        }
        branchesRead.add(branch);
        const retrieved = schemaUtils.retrieveSchema(branch);
        return [...branchValues(retrieved), ...valuesOf(retrieved)];
      });
    // `base` is a merged copy for an option met with its parent's keywords, which has no `if`s to read
    const branched = option ? schemaUtils.retrieveSchema(option.option as S) : base;
    const ofBranches = branchValues(branched);
    const baseValues = valuesOf(base);
    // Whether the constants `base` lists are the field's own, or its parent's, rather than those of `{}`'s branch
    const ownLists = baseLists && !(ofBranches.length && deepEquals(valuesOf(branched), baseValues));
    // A boolean listing none of its own is read as `true` and `false`, and a branch of a nullable one can list `null` too
    const ownValues = [
      ...(ownLists ? baseValues : valuesOf({} as S)),
      ...(booleanOptions && base.type?.includes('null') ? [null] : []),
    ];
    // `{}`'s branch is read twice, so its constants are searched for once
    const values = ownLists
      ? [...ownValues, ...ofBranches]
      : [...new Set([...ownValues, ...ofBranches, ...baseValues])];
    const resolved = values.map(retrieveFor);
    if (![base, ...resolved].some(lists)) {
      return undefined;
    }
    // An `if` can be behind a `$ref`, in an `allOf` or in what an array item or option was retrieved from, so it is found
    // by what the options resolve to
    const undecidedBase =
      resolved.every((each) => each === resolved[0]) && deepEquals(resolved[0], base) ? base : undefined;
    const everyBranch = [...new Set([...resolved, base])];
    // A list of `ui:enumNames` labels by position the `enum` holding every value a branch lists, or where each holds only
    // part of them, the values themselves
    const namedBy = (each: S) => {
      const holdsAll = ({ enum: list }: S) =>
        Array.isArray(list) && everyBranch.flatMap(valuesOf).every((value) => (list as unknown[]).includes(value));
      return ownLists ? base : ([each, ...everyBranch].find(holdsAll) ?? ({ enum: values } as S));
    };
    const listed = new Map<S, NonNullable<ReturnType<typeof getListedOptions<T, S, F>>>>();
    const listedBy = (each: S) => {
      let options = listed.get(each);
      if (!options) {
        // The `uiSchema` handed down has its entries ordered against the options of the value's branch
        const eachUiSchema = orderedOptionsUiSchema<T, S, F>(ownSchema, writtenUiSchema, each, registry);
        const labelled = booleanOptions?.(
          booleanListsConstantOptions<S>(each) ? each : namedBy(each),
          eachUiSchema,
          registry,
        );
        options = (
          getListedOptions<T, S, F>(
            // An option met with its parent's keywords holds the `not` of the branch `{}` takes, which other values needn't
            // meet. Each value's own schema holds the `not`s it has to meet
            option ? { ...ownSchema, not: undefined } : ownSchema,
            booleanOptions && !lists(each) ? { ...each, enum: [true, false] } : each,
            eachUiSchema,
            { getRootSchema: () => schemaUtils.getRootSchema(), retrieveSchema },
          ) ?? []
        ).map((found) => ({
          ...found,
          option: labelled?.find(({ value }) => deepEquals(value, found.option.value)) ?? found.option,
        }));
        listed.set(each, options);
      }
      return options;
    };
    const offered = ownLists ? [...listedBy(base)] : [];
    const own = offered.length;
    values.forEach((value, index) => {
      const isValue = ({ option: each }: (typeof offered)[number]) => deepEquals(each.value, value);
      // The values `base` lists come first and are offered already, or left out by `ui:enumOrder`, so a long list isn't
      // searched for each of them
      const found =
        (ownLists && index < baseValues.length) || offered.some(isValue)
          ? undefined
          : (listedBy(resolved[index]).find(isValue) ??
            // Offered as the branch listing it does: a value whose own branch lists none is accepted there, and one its
            // own branch rejects is kept while it is held
            everyBranch.flatMap(listedBy).find(isValue));
      if (found) {
        offered.push(found);
      }
    });
    // Each branch orders its own options, so those of several are ordered together
    const options =
      offered.length > own
        ? optionsList<T, S, F>({ enum: offered.map(({ option: { value } }) => value) } as S, uiSchema)?.map(
            ({ value }) => offered.find(({ option: each }) => each.value === value)!,
          )
        : offered;
    return { options, undecidedBase };
  }, [listsOptions, booleanOptions, option, uiSchema, writtenSchema, writtenUiSchema, registry]);
  // Where no option's value decides anything, the value's own options stand, unless a value held that is no option takes
  // a branch no option takes
  const standsAlone =
    read?.undecidedBase && deepEquals(optionsList<T, S, F>(schema), optionsList<T, S, F>(read.undecidedBase));
  return useKeptOptions<S>(standsAlone ? undefined : read?.options, [formData]);
}
