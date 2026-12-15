import type { ReactNode } from 'react';

/** Names the codemod transform an entry's `codemod` key gives, so a reader knows which run covers it. */
export function CodemodTransform({ name, className }: { name: string | undefined; className?: string }): ReactNode {
  if (name === undefined) {
    return null;
  }
  return (
    <p className={className}>
      The codemod&apos;s <code>{name}</code> transform rewrites or reports this.
    </p>
  );
}
