import { flushSync } from 'react-dom';

interface Disclosure {
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
}

const disclosures = new WeakMap<HTMLElement, Disclosure>();

export function registerItem(root: HTMLElement | null, expanded: boolean, setExpanded: Disclosure['setExpanded']) {
  if (!root) {
    return undefined;
  }
  disclosures.set(root, { expanded, setExpanded });
  return () => {
    disclosures.delete(root);
  };
}

/** Reveal enclosing items before focusing a field. Restore prior visibility if the field cannot take focus. */
export function revealCollapsedItems(element: HTMLElement) {
  const changes: ((expand: boolean) => void)[] = [];
  for (let item: HTMLElement | null = element; item; item = item.parentElement) {
    const disclosure = disclosures.get(item);
    if (disclosure) {
      const details = item.tagName === 'DETAILS' ? (item as HTMLDetailsElement) : undefined;
      // A native toggle changes the DOM before React receives its event.
      const wasOpen = details?.open ?? disclosure.expanded;
      if (!wasOpen || !disclosure.expanded) {
        changes.push((expand) => {
          const open = expand || wasOpen;
          if (details) {
            details.open = open;
          }
          disclosure.setExpanded(open);
        });
      }
    }
  }

  if (!changes.length) {
    return undefined;
  }

  const update = (expand: boolean) => flushSync(() => changes.forEach((change) => change(expand)));
  update(true);
  return () => update(false);
}
