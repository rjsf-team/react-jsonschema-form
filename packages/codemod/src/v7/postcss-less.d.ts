// postcss-less publishes no types; its parse and stringify are postcss's own
declare module 'postcss-less' {
  import type { Parser, Root, Stringifier } from 'postcss';

  export const parse: Parser<Root>;
  export const stringify: Stringifier;
}
