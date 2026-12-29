---
title: An object const wins over the defaults beneath it
description: "A key's own `default` used to win over an object `const` above it, starting the form with data the `const` rejects; the `const` now wins at any depth. Pass the key's value in `formData`, or set `constAsDefaults: 'never'`, to start with the default."
packages: ['@rjsf/core', '@rjsf/utils']
uses: [form, form-props]
schema: [defaults, enums]
affects: [data]
related: [optional-object-filled-only-by-const-starts-behind-add, all-of-const-takes-precedence-under-const-as-defaults-always, object-const-leaves-out-keys-it-doesnt-name]
---

## Detect

- In your schema, an object `const` whose keys have a `default` of their own: a declared property's, an `additionalProperties` or `patternProperties` default, or one nested deeper.
- In your schema, an object `const` on a field with `anyOf` or `oneOf`, or on an ancestor of one, whose value no option matches, where the option gives a value the `const` names a `const` of its own, or on an object with a `dependencies` entry offering `anyOf` or `oneOf` whose key the `const` names, where the `oneOf` option the `const`'s value at that key picks declares a key the `const` names that a property the object declares itself gives a `const` of its own, or that holds an object with a `const` anywhere inside it, or where that option, or the one your data's value at that key picks, has a `const` of its own for a key the `const` names.
- In your schema under `constAsDefaults: 'always'`, an object `const` that names a key whose property has a `const` of its own, or takes one from a `then`, an `else`, a `dependencies` schema or an `anyOf` or `oneOf` option.
- In your schema under `constAsDefaults: 'always'`, an object `const` that names a key of a nested object or a property of an array's items.
- In your tests or stored values, the starting data of such a form.

## Change

Under the default `nestedDefaultsPrecedence: 'descendantWins'`, the key's own default won over the parent's `const`, so the form started with data the `const` rejects. The `const` now wins at any depth, whatever `nestedDefaultsPrecedence` says. A nested object also starts with the keys an ancestor's `const` names for it that it declares no property for. With this schema, the form started as `{ "a": 2 }` and now starts as `{ "a": 1 }`:

```json
{ "type": "object", "const": { "a": 1 }, "properties": { "a": { "type": "number", "default": 2 } } }
```

A key whose `type` can't hold the `const`'s value still starts with its own default.

Under `emptyObjectFields: 'populateRequiredDefaults'` or `'skipDefaults'`, a key that a `const` two or more levels up names is now set as well, required or not, as a key its parent's `const` names already was. With this schema, the form started as `{ "p": {} }` and now starts as `{ "p": { "a": 1 } }`:

```json
{
  "type": "object",
  "const": { "p": { "a": 1 } },
  "properties": { "p": { "type": "object", "properties": { "a": { "type": "number" } } } }
}
```

The value an ancestor's `const` gives a nested field also takes the place of the field's own defaults where they were built from its parts. A tuple whose `const` value is shorter than its `items` no longer gets the item defaults past it. With this schema, the form started as `{ "t": [1, 5] }` and now starts as `{ "t": [1] }`, as it already did with the `const` on `t` itself:

```json
{
  "type": "object",
  "const": { "t": [1] },
  "properties": {
    "t": { "type": "array", "items": [{ "type": "number" }, { "type": "number", "default": 5 }] }
  }
}
```

A nested object with `anyOf` or `oneOf` starts in the option the `const`'s value matches, without the defaults of keys only that option declares, unless the object already differs from the `const` through its data or its `ui:initialValue`. With this schema, the form started as `{ "o": { "kind": "x", "p": 1 } }` and now starts as `{ "o": { "kind": "y" } }`:

```json
{
  "type": "object",
  "const": { "o": { "kind": "y" } },
  "properties": {
    "o": {
      "type": "object",
      "oneOf": [
        { "properties": { "kind": { "const": "x" }, "p": { "type": "number", "default": 1 } } },
        { "properties": { "kind": { "const": "y" }, "q": { "type": "number", "default": 2 } } }
      ]
    }
  }
}
```

Where the form matches no option to the `const`'s value, as where the data holds none of an option's keys, it shows the first option, and a value the `const` names takes the `const`'s value over a `const` anywhere inside that option, nested option lists included, and over one on a property the field declares itself, which renders beside the option, on every pass, under `constAsDefaults: 'always'` too. So it does over the option `retrieveSchema()` merges into a field beside `dependencies`, and, where the `const` names the key of a `dependencies` entry that offers `anyOf` or `oneOf`, over the `const` of a property the field declares itself, though the field shows no option list. A `ui:initialValue` on the field takes the `const`'s place, so the option's own `const`s win over it, as a property's own `const` does, unless `constAsDefaults` is `'always'`. With this schema, the form started as `{ "p": { "k": "b", "q": "Q" } }` and now starts as `{ "p": { "k": "a" } }`, as it already did with the `const` on `p` itself:

```json
{
  "type": "object",
  "const": { "p": { "k": "a" } },
  "properties": {
    "p": {
      "type": "object",
      "properties": { "k": { "type": "string" } },
      "anyOf": [
        { "properties": { "k": { "const": "b" }, "q": { "default": "Q" } } },
        { "properties": { "r": { "default": "R" } } }
      ]
    }
  }
}
```

Under `constAsDefaults: 'always'`, an object `const` now wins over the `const` of a property it names on every pass, as it already did on the first pass for a nested object. On the root, the form started at the object's value and switched to the property's after the first change. Data neither `const` accepts took the property's value on the root and was kept as it stood under a nested object's own `const`, and data only the property's `const` accepts was kept under the object's own `const`. All of it now takes the object's value, as the key does without data, where the property's `const` is its own declaration or comes from a `then` or an `else`, a `dependencies` schema, or an `allOf` entry the form merges: the root's, one of an object with an `if`, or any under `allOf: 'populateDefaults'`. So it is for a `const` the property takes from another `allOf` entry of a nested object, and for a `const` on a property of an array's items.

Data the object's `const` rejects takes its value without a `const` of the key's own too, in a nested object the `const` reaches and in the objects of an array's items. 6.11.1 did so for a nested object under the root's `const`, but kept your data in the items of an array, and in a nested object under the `const` of an object between it and the root. With this schema and `formData` of `{ "p": { "d": { "x": 5 } } }`, the form started as `{ "p": { "d": { "x": 5 } } }` and now starts as `{ "p": { "d": { "x": 1 } } }`:

```json
{
  "type": "object",
  "properties": {
    "p": {
      "type": "object",
      "const": { "d": { "x": 1 } },
      "properties": { "d": { "type": "object", "properties": { "x": { "type": "number" } } } }
    }
  }
}
```

A key the `const` doesn't name keeps its value, and so do the rows of an array past the `const`'s. So does a key with no `const` of its own that the object holding the `const` declares itself: with a `const` of `{ "x": 1 }` on `d` alone, `d.x` stays `5`. A constant your data picks from an `anyOf` or `oneOf` list is kept too.

The value of an `anyOf` or `oneOf` option your data picks is kept. Data picks an option where it matches it as the form matches an option to show, which passes over a key the option requires that the data doesn't hold yet. The option can be one of the key's own list, of a list of an object above it, of a list an `allOf` entry of either offers, or one merged in beside `dependencies` or from a `dependencies` entry. A `const` that option declares keeps your data's value over the object's where your data holds that value; data the option's `const` rejects takes the object's value. Each field's own data picks among the options merged into it, so where no option matches it and the form shows the first one, that option's `const` gives way to the object's value, even where a field above picked the same option. With `formData` of `{ "k": "c" }` and a `k` of `{ "type": "string", "oneOf": [{ "const": "b" }, { "const": "c" }] }`, `k` stays `"c"`.

With this schema, the form switched from `{ "k": "a" }` to `{ "k": "b" }` and now stays at `{ "k": "a" }`, with `formData` of `{ "k": "b" }` too:

```json
{ "type": "object", "const": { "k": "a" }, "properties": { "k": { "type": "string", "const": "b" } } }
```

To keep the property's `const`, leave `constAsDefaults` unset, give the key the property's value in the object's `const`, or remove the object's `const`.

Where a draft-07 `dependencies` entry's `oneOf` options each declare the entry's key, the `const`'s value at that key picks one. The value the `const` gives another key that option declares, through `properties`, `patternProperties` or `additionalProperties`, wins on every pass over that option's own `const` for it, over the `const` of a property the object declares itself, and over any `const` inside that key's value, such as one on a property of a nested object or in a `then` of it. A `then` or `else` of the option declares a key only where your data applies it. For a key the option doesn't declare, a `const` from elsewhere still applies, as it did before. Under an ancestor's `const` the form started with the option's value. Data holding another value at the key picks another option, whose own `const` applies under the object's own `const` too, where the form used to keep the `const`'s value. With `formData` of `{ "p": { "t": "y" } }` and a second option giving `k` a `const` of `"c"`, `k` was `"a"` with the `const` on `p` itself and is now `"c"`. Where the `const`'s value at the key meets two options, it picks neither, so the option your data picks keeps its own `const` in the same way. Where your data at a key already differs from the `const`, the `const`'s value still wins over a `const` that data picks for a key the option the `const`'s value picks declares too. That happens for an option of another `dependencies` entry of the object, for the `then` or `else` of an `if` of the object or of that option, and, where that key holds an object, for any `const` inside it, an option of a `dependencies` entry of that object or of one nested inside it included. The same rule applies to a `dependencies` entry that only your data brings in, such as one inside the option your data picks: where the `const` names that entry's key, its value there picks the inner option, whose own `const` it wins over. With this schema, the form started as `{ "p": { "t": "x", "k": "b", "q": "Q" } }` and now starts as `{ "p": { "t": "x", "k": "a" } }`:

```json
{
  "type": "object",
  "const": { "p": { "t": "x", "k": "a" } },
  "properties": {
    "p": {
      "type": "object",
      "properties": { "t": { "type": "string", "enum": ["x", "y"] }, "k": { "type": "string" } },
      "dependencies": {
        "t": {
          "oneOf": [
            { "properties": { "t": { "const": "x" }, "k": { "const": "b" }, "q": { "default": "Q" } } },
            { "properties": { "t": { "const": "y" } } }
          ]
        }
      }
    }
  }
}
```

To start the form with the key's default, pass it in `formData`, or set [`constAsDefaults`](../../api-reference/form-props.md#constasdefaults) to `'never'`:

```diff
- <Form schema={schema} validator={validator} />
+ <Form schema={schema} validator={validator} formData={{ a: 2 }} />
```

## Verify

- The form starts with the values the `const` names, at every depth.
- A field with `anyOf`/`oneOf` whose `const` no option matches starts in the first option, with the `const`'s values.
- Under `constAsDefaults: 'always'`, a key whose property has a `const` of its own keeps the value the object's `const` gives it after the form changes, and takes it over `formData` holding the property's value.
- Under `constAsDefaults: 'always'`, a nested object or array item starts with the `const`'s values where your `formData` holds others.
- Under `constAsDefaults: 'always'`, `formData` that matches an `anyOf` or `oneOf` option and holds the value of a `const` that option declares keeps it.
- `constAsDefaults: 'never'` still turns the `const` off, and form data still wins over it.
