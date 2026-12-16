import { use, useMemo } from 'react';
import {
  deepEquals,
  getConditionBranches,
  getDiscriminatorFieldFromSchema,
  getListedOptions,
  getRenderedOptionSchema,
  getUiOptions,
  getXxxOfOptions,
  hashObject,
  isConstantOptionList,
  isConstantSelect,
  isDecidedByData,
  optionsList,
  resolveUiSchema,
  toConstant,
} from '@rjsf/utils';
import type { EnumOptionsType, FieldProps, FormContextType, Registry, StrictRJSFSchema, UiSchema } from '@rjsf/utils';

import {
  booleanListsConstantOptions,
  orderedOptionsUiSchema,
  useKeptOptions,
  withOptionDefinitions,
} from './fieldWidgetUtils.ts';
import { RenderedOptionContext, useWrittenSchema } from './WrittenSchemaContext.ts';
import type { RenderedOption } from './WrittenSchemaContext.ts';

type ListedOption<S extends StrictRJSFSchema> = NonNullable<ReturnType<typeof getListedOptions<unknown, S>>>[number];
type OptionFinder<S extends StrictRJSFSchema> = ReturnType<typeof optionFinder<S>>;
/** A rendered option apart from the field it is rendered in, which one read to seed a new key has none of */
export type OptionReader = Omit<RenderedOption, 'fieldPath'>;

/** Holds `listed` by the hash of each option's value, so one is found in a long list without comparing it with the rest.
 * The options are hashed when one is first looked for, so a long list none is looked for in, as that of a select no `if`
 * decides, is hashed for nothing
 *
 * @param listed - The options
 * @returns - The options, `add()`, which appends one, and `find()`, which returns the first holding a value
 */
function optionFinder<S extends StrictRJSFSchema>(listed: ListedOption<S>[]) {
  const options = [...listed];
  let byHash: Map<string, ListedOption<S>[]> | undefined;
  // In a list, since `hashObject()` throws for an `undefined` of its own, which an `enum` written in code can hold
  const hashOf = (value: unknown) => hashObject([value]);
  const hold = (each: ListedOption<S>) => {
    if (byHash) {
      const hash = hashOf(each.option.value);
      byHash.set(hash, [...(byHash.get(hash) ?? []), each]);
    }
  };
  return {
    options,
    add: (each: ListedOption<S>) => {
      options.push(each);
      hold(each);
    },
    find: (value: unknown) => {
      if (!byHash) {
        byHash = new Map();
        options.forEach(hold);
      }
      return byHash.get(hashOf(value))?.find(({ option }) => deepEquals(option.value, value));
    },
  };
}

/** Describes `option` as `getRenderedOptionSchema()` renders it below `schema`, see `RenderedOption`
 *
 * @param schemaUtils - The `SchemaUtils` that resolves the two for each value
 * @param schema - The schema holding the option, as retrieved
 * @param option - The option, as retrieved
 * @param rendered - The option as rendered
 * @param [parentOption] - The rendered option `schema` is, where it is one
 */
export function describeRenderedOption<T, S extends StrictRJSFSchema, F extends FormContextType>(
  schemaUtils: Registry<T, S, F>['schemaUtils'],
  schema: S,
  option: S,
  rendered: S,
  parentOption?: OptionReader,
): OptionReader {
  return {
    sources: [option, ...(parentOption?.sources ?? [schema])],
    rendered,
    forValue: (value) =>
      // An option nested in a rendered one has that copy for a parent, so the copy is merged afresh for each value too
      getRenderedOptionSchema<S>(
        schemaUtils.retrieveSchema((parentOption?.forValue(value) as S | undefined) ?? schema, value as T),
        schemaUtils.retrieveSchema(option, value as T),
      ),
    isDecidedByData: () =>
      parentOption?.isDecidedByData() ||
      [schema, option].some((each) => isDecidedByData<S>(schemaUtils.retrieveSchema(each))),
  };
}

/** Reads the options of a select of constants, those of every branch where `if`s decide which it offers, each with
 * whether the rest of the schema accepts it. Every select, radios and multi-select reads them here, so each offers what
 * its schema accepts whether or not an `if` decides it, save one a custom field hands a uiSchema of its own, whose
 * branch's options `useListedOptions()` reads as that uiSchema labels them. A plain function, so `ArrayField` reads a multi-select's from
 * its `items`, which no field is rendered for
 *
 * @param writtenSchema - The schema before its conditions are resolved for any value
 * @param writtenUiSchema - The uiSchema before its entries are ordered against the options of a branch
 * @param uiSchema - The uiSchema as resolved, whose `ui:enumOrder` orders the options of several branches together
 * @param registry - The parts of the registry the options are read from
 * @param [option] - The option `writtenSchema` is rendered from, where it is a rendered one
 * @param [booleanOptions] - For `BooleanField`, reads the options it labels from a schema and its uiSchema
 * @returns - Each option with whether the branch its value takes lists it, or `undefined` where the schema lists none
 *        and rules none out
 */
export function readListedOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  writtenSchema: S,
  writtenUiSchema: UiSchema<T, S, F> | undefined,
  uiSchema: UiSchema<T, S, F> | undefined,
  registry: Pick<Registry<T, S, F>, 'rootSchema' | 'schemaUtils' | 'uiSchemaDefinitions'>,
  option?: OptionReader | null,
  booleanOptions?: (schema: S, uiSchema: UiSchema<T, S, F> | undefined) => EnumOptionsType<S>[] | undefined,
) {
  const { schemaUtils } = registry;
  const ownSchema = option ? (option.forValue() as S) : writtenSchema;
  // Kept, since `getListedOptions()` asks for each value's schema again, and an `if` is checked for each
  const retrievedFor = new Map<unknown, S>();
  // Those of the values, which share their lists of options. The schema of no value holds copies of them, which are
  // slow to compare with
  const ofValues = new Set<S>();
  // A value can take a `$ref` to a schema only the validator was given. Its option is left out, as one its own branch
  // rejects is, since the field throws for it once picked. Any other error, such as for a `$ref` the form's own schema
  // doesn't define or from a validator compiled for another schema, would leave out options for no reason shown
  const unlessUnknown = (resolve: () => S, skipsAny = false): S | undefined => {
    try {
      return resolve();
    } catch (error) {
      if (skipsAny || (error instanceof Error && error.cause === 'unknown-resource')) {
        return undefined;
      }
      throw error;
    }
  };
  const rejecting = { not: {} } as S;
  const resolvedOrRejecting = (resolve: () => S): S => unlessUnknown(resolve) ?? rejecting;
  const retrieveOwn = (value?: unknown) =>
    resolvedOrRejecting(() =>
      schemaUtils.retrieveSchema(option ? (option.forValue(value) as S) : writtenSchema, value as T),
    );
  // With no data a field whose values are listed takes neither branch, so every option is read
  const base = retrieveOwn();
  // Where no data decides the schema, that of no value is every value's, as resolving one for each is slow for a long
  // list. `base` doesn't say so for an option met with its parent's keywords, since it is a merged copy
  const isDecided = option ? option.isDecidedByData() : isDecidedByData<S>(base);
  const retrieveFor = (value?: unknown) => {
    if (value === undefined || !isDecided) {
      return base;
    }
    let retrieved = retrievedFor.get(value);
    if (!retrieved) {
      const own = retrieveOwn(value);
      // An object's extra keys are added to its `properties`, which hold no option, so one schema stands for the
      // objects that differ only in those, whose options are then read once
      const withoutKeys = { ...own, properties: undefined };
      retrieved =
        (typeof value === 'object' &&
          [...ofValues].find((each) => deepEquals({ ...each, properties: undefined }, withoutKeys))) ||
        own;
      retrievedFor.set(value, retrieved);
      ofValues.add(retrieved);
    }
    return retrieved;
  };
  // `getListedOptions()` asks for an option merged afresh, for the schema as written, or for its copy without a `not`
  const retrieveSchema = (each: S, value?: T) => {
    if (value === undefined) {
      return schemaUtils.retrieveSchema(each);
    }
    return option || each === writtenSchema
      ? retrieveFor(value)
      : resolvedOrRejecting(() => schemaUtils.retrieveSchema(each, value));
  };
  const lists = (each: S) => isConstantSelect<S>(each, true);
  const baseLists = lists(base);
  const valuesOf = (each: S): unknown[] => {
    const options = booleanOptions ? booleanOptions(each, undefined) : lists(each) && optionsList<T, S, F>(each);
    return options ? options.map(({ value }) => value) : [];
  };
  // An object listing none of its own is checked against `{}`, so the options are those of every branch, in the order
  // the branches are written rather than the one `{}` takes first
  const branchesRead = new Set<S>();
  // A boolean offers the same two values whatever its branches list, so skipping any of them hides none
  const retrieveBranch = (each: S) => unlessUnknown(() => schemaUtils.retrieveSchema(each), !!booleanOptions);
  const branchesOf = (each: S, skip: 'listed' | false = 'listed'): S[] =>
    getConditionBranches<S>(each, skip).flatMap((branch) => {
      // A branch can hold a `$ref` to the schema holding it
      if (branchesRead.has(branch)) {
        return [];
      }
      branchesRead.add(branch);
      const retrieved = retrieveBranch(branch);
      if (retrieved) {
        return [...branchesOf(retrieved), retrieved];
      }
      // A `$ref` to a schema only the validator was given, in a branch the values offered needn't take. One `{}` takes
      // within this branch leaves the others within it to read, and a branch listing values takes none of them
      const takingNone = retrieveBranch({ allOf: [branch], enum: [] } as StrictRJSFSchema as S);
      return takingNone ? branchesOf(takingNone, false) : [];
    });
  // `base` is a merged copy for an option met with its parent's keywords, which has no `if`s to read. The option's own
  // come first, as its uiSchema names the values by their position among those it lists, whatever its parent's do
  const branched = option ? option.sources.map((each) => schemaUtils.retrieveSchema(each as S)) : [base];
  const branches = branched.flatMap((each) => branchesOf(each));
  const ofBranches = branches.flatMap(valuesOf);
  const baseValues = valuesOf(base);
  // Whether the constants `base` lists are the field's own, or its parent's, rather than those of `{}`'s branch, which a
  // field that holds no value takes none of, so its list is its own, such as that of an `if` that is always true
  const listsForBranch = (each: S) =>
    getConditionBranches<S>(each, 'noValue').length > 0 && deepEquals(valuesOf(each), baseValues);
  const ownLists = baseLists && !(ofBranches.length && branched.some(listsForBranch));
  // A boolean listing none of its own is read as `true` and `false`, and a branch of a nullable one can list `null` too
  const ownValues = [
    ...(ownLists ? baseValues : valuesOf({} as S)),
    ...(booleanOptions && base.type?.includes('null') ? [null] : []),
  ];
  // `{}`'s branch is read twice, so its constants are searched for once
  const values = ownLists ? [...ownValues, ...ofBranches] : [...new Set([...ownValues, ...ofBranches, ...baseValues])];
  const resolved = values.map(retrieveFor);
  // Where only the validator can resolve the branch a value takes, the one written stands in for it
  const leavesOut = resolved.includes(rejecting);
  const everyBranch = [...new Set([...resolved, ...(leavesOut ? branches : []), base])];
  // A boolean no branch lists still has to leave out such a value, and one its `const` or `not` rejects
  const rulesOut = (each: S) =>
    lists(each) || (!!booleanOptions && (each.const !== undefined || each.not !== undefined));
  if (!(leavesOut || everyBranch.some(rulesOut))) {
    return undefined;
  }
  // A list of `ui:enumNames` labels by position the `enum` holding every value a branch lists, or where each holds only
  // part of them, the values themselves
  const namedBy = (each: S) => {
    const holdsAll = ({ enum: list }: S) =>
      Array.isArray(list) && everyBranch.flatMap(valuesOf).every((value) => (list as unknown[]).includes(value));
    return ownLists ? base : ([each, ...everyBranch].find(holdsAll) ?? ({ enum: values } as S));
  };
  // Where only the branches list the options, an entry of `ui:enumNames` or `oneOf`/`anyOf` labels the option at its
  // position among those its keyword lists in every branch, since entries read from the start of each would label two
  // options alike, and an entry labels none listed by another keyword
  const numbered = { enum: optionFinder<S>([]), anyOf: optionFinder<S>([]), oneOf: optionFinder<S>([]) };
  if (!ownLists) {
    for (const each of [...branches, base].filter(lists)) {
      // A boolean's constants are read before an `enum` beside them
      const readsEnum = Array.isArray(each.enum) && !(booleanOptions && booleanListsConstantOptions<S>(each));
      const xxxOf = readsEnum ? undefined : getXxxOfOptions<S>(each);
      const finder = numbered[xxxOf?.key ?? 'enum'];
      for (const value of xxxOf?.options.map(toConstant<S>) ?? each.enum!) {
        if (!finder.find(value)) {
          finder.add({ option: { value, label: '' }, listed: true });
        }
      }
    }
  }
  const uiSchemaOf = (each: S) => {
    // The `uiSchema` handed down has its entries ordered against the options of the value's branch
    if (ownLists) {
      return orderedOptionsUiSchema<T, S, F>(ownSchema, writtenUiSchema, each, registry);
    }
    // Without the options of a branch already merged in, whose `ui:definitions` entries would merge at their positions in
    // that branch. `withOptionDefinitions()` merges them below
    const resolvedUiSchema = resolveUiSchema<T, S, F>(
      { ...ownSchema, anyOf: undefined, oneOf: undefined },
      writtenUiSchema,
      registry,
    );
    const { enumNames } = getUiOptions<T, S, F>(resolvedUiSchema);
    const { key, options } = getXxxOfOptions<S>(each) ?? {};
    const entries: unknown = key && resolvedUiSchema[key];
    const inPlace = (given: unknown[], constants: unknown[], { find, options: listing }: OptionFinder<S>) =>
      constants.map((value) => given[listing.indexOf(find(value)!)]);
    // `namedBy()` picks the list a boolean's names are read against
    const names = !booleanOptions &&
      Array.isArray(enumNames) &&
      Array.isArray(each.enum) && { enumNames: inPlace(enumNames, each.enum, numbered.enum) };
    const byPosition = {
      ...resolvedUiSchema,
      // In both spellings, as whichever is written last is the one read
      ...(names && { 'ui:enumNames': names.enumNames, 'ui:options': { ...resolvedUiSchema['ui:options'], ...names } }),
      ...(key &&
        Array.isArray(entries) &&
        isConstantOptionList<S>(options, each) && {
          [key]: inPlace(entries, options.map(toConstant<S>), numbered[key]),
        }),
    } as UiSchema<T, S, F>;
    return withOptionDefinitions<T, S, F>(byPosition, each, registry);
  };
  const listed = new Map<S, OptionFinder<S>>();
  const listedBy = (each: S) => {
    let options = listed.get(each);
    if (!options) {
      const eachUiSchema = uiSchemaOf(each);
      // Constants can title only part of an `enum` beside them, whose other values are labelled as the `enum` is
      const labelled = booleanOptions
        ? (booleanListsConstantOptions<S>(each) ? [each, { enum: each.enum } as S] : [namedBy(each)]).flatMap(
            (labelling) => booleanOptions(labelling, eachUiSchema) ?? [],
          )
        : undefined;
      // A boolean reads its constants before an `enum` beside them, so its options keep the order of those. One the
      // `enum` leaves out is read too, for the field to keep showing it while it is held
      const order = labelled?.map(({ value }): unknown => value);
      const ordered =
        order && Array.isArray(each.enum)
          ? {
              ...each,
              enum: booleanListsConstantOptions<S>(each)
                ? [...new Set(order)]
                : [...each.enum].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
            }
          : each;
      options = optionFinder(
        (
          getListedOptions<T, S, F>(
            // An option met with its parent's keywords holds the `not` of the branch `{}` takes, which other values
            // needn't meet. Each value's own schema holds the `not`s it has to meet
            option ? { ...ownSchema, not: undefined } : ownSchema,
            booleanOptions && !lists(each) ? { ...each, enum: [true, false] } : ordered,
            eachUiSchema,
            { getRootSchema: () => schemaUtils.getRootSchema(), retrieveSchema },
          ) ?? []
        ).map((found) => ({
          ...found,
          option: labelled?.find(({ value }) => deepEquals(value, found.option.value)) ?? found.option,
        })),
      );
      listed.set(each, options);
    }
    return options;
  };
  const offered = optionFinder<S>(ownLists ? listedBy(base).options : []);
  const own = offered.options.length;
  values.forEach((value, index) => {
    // The values `base` lists come first and are offered already, or left out by `ui:enumOrder`
    if ((ownLists && index < baseValues.length) || offered.find(value)) {
      return;
    }
    // Offered as the branch listing it does: a value whose own branch lists none is accepted there, and one its own
    // branch rejects is kept while it is held
    const listing = [resolved[index], ...everyBranch].find((each) => listedBy(each).find(value));
    const found = listing && listedBy(listing).find(value);
    if (found) {
      offered.add(found);
    }
  });
  if (offered.options.length === own) {
    return offered.options;
  }
  // Each branch orders its own options, so those of several are ordered together. They are handed over as the branches
  // write them, since `optionsList()` leaves options read through a selector in the order of the schema
  const ordering = {
    ...(everyBranch.find((each) => getDiscriminatorFieldFromSchema<S>(each)) ?? base),
    enum: undefined,
    anyOf: undefined,
    oneOf: offered.options.map(({ option: { schema, value } }) => schema ?? { const: value }),
  } as S;
  return optionsList<T, S, F>(ordering, uiSchema)?.map(({ value }) => offered.find(value)!);
}

/** Returns the options of a select of constants: each is offered where the schema accepts it, by the branch its own
 * value takes rather than the one the value held takes where an `if` decides them
 *
 * @param props - The props of the field
 * @param listsOptions - Whether the field renders options
 * @param [booleanOptions] - For `BooleanField`, reads the options it labels from a schema and its uiSchema
 * @param [mayIgnoreOptions] - Whether the field's widget may show no options, so one that can't be resolved leaves it none
 * rather than throwing
 * @returns - The options, or `undefined` where none are read and the options of the field's `schema` stand
 */
export default function useListedOptions<T, S extends StrictRJSFSchema, F extends FormContextType>(
  { schema, uiSchema, fieldPath, formData, registry }: FieldProps<T, S, F>,
  listsOptions: boolean,
  booleanOptions?: (
    schema: S,
    uiSchema: UiSchema<T, S, F> | undefined,
    registry: Registry<T, S, F>,
  ) => EnumOptionsType<S>[] | undefined,
  mayIgnoreOptions = false,
): EnumOptionsType<S>[] | undefined {
  const written = useWrittenSchema(fieldPath, schema, uiSchema);
  // A custom field can hand on a uiSchema of its own. The options of the data's branch then stand as that uiSchema labels
  // them, each the rest of the schema accepts, but with none listed there the select would offer nothing, so those of
  // every branch are read from the schema as retrieved
  const handed = !written && !booleanOptions && listsOptions ? schema : undefined;
  const readsRetrieved = handed !== undefined && !isConstantSelect<S>(handed, true);
  const branchOf = readsRetrieved ? undefined : handed;
  const writtenSchema = (readsRetrieved ? schema : written?.schema) as S | undefined;
  const writtenUiSchema = (readsRetrieved ? uiSchema : written?.uiSchema) as UiSchema<T, S, F> | undefined;
  const renderedOption = use(RenderedOptionContext);
  // A custom field hands on the option as retrieved, whether to another `SchemaField` or with a uiSchema of its own
  const rendersOption =
    renderedOption?.rendered === writtenSchema ||
    (listsOptions &&
      renderedOption?.fieldPath === fieldPath &&
      registry.schemaUtils.retrieveSchema(renderedOption.rendered as S, formData) === writtenSchema);
  const option = rendersOption ? renderedOption : undefined;
  // Memoized apart from the schema of the value held, since each value an object takes can resolve to a schema of its own
  // and resolving every option again is slow for a long list
  const read = useMemo(() => {
    if (!listsOptions) {
      return undefined;
    }
    try {
      if (writtenSchema === undefined) {
        // Retrieved for the data, it holds no `if` another value would resolve otherwise, so it stands for every value
        return (
          branchOf &&
          getListedOptions<T, S, F>(branchOf, branchOf, uiSchema ?? {}, {
            getRootSchema: () => registry.schemaUtils.getRootSchema(),
            retrieveSchema: (each, value) =>
              each === branchOf ? each : registry.schemaUtils.retrieveSchema(each, value),
          })
        );
      }
      return readListedOptions<T, S, F>(
        writtenSchema,
        writtenUiSchema,
        uiSchema,
        registry,
        option,
        booleanOptions && ((each, eachUiSchema) => booleanOptions(each, eachUiSchema, registry)),
      );
    } catch (error) {
      if (mayIgnoreOptions) {
        return undefined;
      }
      throw error;
    }
  }, [
    listsOptions,
    branchOf,
    booleanOptions,
    mayIgnoreOptions,
    option,
    uiSchema,
    writtenSchema,
    writtenUiSchema,
    registry,
  ]);
  return useKeptOptions<S>(read, [formData]);
}
