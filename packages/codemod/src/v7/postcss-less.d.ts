// postcss-less publishes no types; its parse is typed as postcss's own
declare module 'postcss-less' {
  import type { Parser, Root } from 'postcss';

  export const parse: Parser<Root>;
}
