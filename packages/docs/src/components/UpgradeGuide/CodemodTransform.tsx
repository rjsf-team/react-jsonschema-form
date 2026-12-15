import type { ReactNode } from 'react';

/** Names the codemod transform an entry's `codemod` key gives, so a reader knows which run covers it. */
export function CodemodTransform({ name, className }: { name: string | undefined; className?: string }): ReactNode {
  if (name === undefined) {
    return null;
  }
  const transform = (
    <>
      The codemod&apos;s <code>{name}</code> transform
    </>
  );
  if (name === 'flag') {
    return (
      <p className={className}>{transform} finds this code and lists it in the report; make the change yourself.</p>
    );
  }
  if (name === 'css-classes') {
    return (
      <p className={className}>
        {transform} rewrites or reports this in the stylesheets you pass it with <code>--css</code>.
      </p>
    );
  }
  return <p className={className}>{transform} rewrites or reports this.</p>;
}
