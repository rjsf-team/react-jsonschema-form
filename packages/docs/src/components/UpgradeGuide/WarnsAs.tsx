import { Fragment, type ReactNode } from 'react';

/** Names the runtime warnings an entry's `warning` lists, so a reader holding a thrown ID can find the entry. */
export function WarnsAs({ ids, className }: { ids: readonly string[]; className?: string }): ReactNode {
  if (ids.length === 0) {
    return null;
  }
  return (
    <p className={className}>
      Warns at run time as{' '}
      {ids.map((id, index) => (
        <Fragment key={id}>
          {index > 0 && ', '}
          <code>{id}</code>
        </Fragment>
      ))}
      .
    </p>
  );
}
