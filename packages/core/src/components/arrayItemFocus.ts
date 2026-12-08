import { flushSync } from 'react-dom';

interface Disclosure {
  customTemplate: boolean;
  expanded: boolean;
  hasErrors: boolean;
  setExpanded: (expanded: boolean) => void;
}

const disclosures = new WeakMap<HTMLElement, Disclosure>();

export function registerItem(root: HTMLElement | null, disclosure: Disclosure) {
  if (!root) {
    return undefined;
  }
  disclosures.set(root, disclosure);
  return () => {
    disclosures.delete(root);
  };
}

/** Reveal enclosing items before focusing a field. Restore prior visibility if the field cannot take focus. */
export function revealCollapsedItems(element: HTMLElement) {
  const changes: ((expand: boolean) => void)[] = [];
  let hidden = false;
  for (let item: HTMLElement | null = element; item; item = item.parentElement) {
    const disclosure = disclosures.get(item);
    if (disclosure) {
      const details = item.tagName === 'DETAILS' ? (item as HTMLDetailsElement) : undefined;
      // A native toggle changes the DOM before React receives its event.
      const wasOpen = details?.open ?? disclosure.expanded;
      const needsOpening = !wasOpen || !disclosure.expanded;
      // Only a closed custom template can remove a hidden attribute from the content inside its root.
      if (hidden && !(needsOpening && disclosure.customTemplate)) {
        return undefined;
      }
      hidden = false;
      if (needsOpening) {
        const root = item;
        changes.push((expand) => {
          // Validation may have opened this item for a new error while the focus attempt was in progress.
          if (!expand && !disclosure.hasErrors && disclosures.get(root)?.hasErrors) {
            return;
          }
          const open = expand || wasOpen;
          if (details) {
            details.open = open;
          }
          disclosure.setExpanded(open);
        });
      }
    }
    if (item.hidden) {
      hidden = true;
    }
  }

  if (!changes.length || hidden) {
    return undefined;
  }

  const update = (expand: boolean) => flushSync(() => changes.forEach((change) => change(expand)));
  update(true);
  return () => update(false);
}
