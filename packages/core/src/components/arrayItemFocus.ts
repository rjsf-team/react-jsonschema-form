import { flushSync } from 'react-dom';

interface Disclosure {
  customTemplate: boolean;
  expanded: boolean;
  hasErrors: boolean;
  setExpanded: (expanded: boolean) => void;
}

const disclosures = new WeakMap<HTMLElement, Disclosure>();
const afterExpansion = new WeakMap<HTMLElement, () => void>();

export function registerItem(root: HTMLElement | null, disclosure: Disclosure) {
  if (!root) {
    return undefined;
  }
  disclosures.set(root, disclosure);
  if (disclosure.expanded) {
    const focus = afterExpansion.get(root);
    afterExpansion.delete(root);
    focus?.();
  }
  return () => {
    disclosures.delete(root);
  };
}

/** Opens enclosing items for native validation or runs a field's focus search once their content has committed. */
export function revealCollapsedItems(
  element: HTMLElement,
  afterOpen?: (restore: (focused?: HTMLElement) => void) => void,
) {
  const changes: ((expand: boolean, focused?: HTMLElement) => void)[] = [];
  let lastToExpand: HTMLElement | undefined;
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
        if (!disclosure.expanded) {
          lastToExpand = root;
        }
        changes.push((expand, focused) => {
          // Validation may have opened this item for a new error while the focus attempt was in progress.
          if (
            !expand &&
            (root.contains(focused ?? null) || (!disclosure.hasErrors && disclosures.get(root)?.hasErrors))
          ) {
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

  const update = (expand: boolean, focused?: HTMLElement) => changes.forEach((change) => change(expand, focused));
  if (!afterOpen) {
    // Native constraint validation focuses the input as soon as its invalid event returns.
    flushSync(() => update(true));
    return true;
  }

  const resume = () => afterOpen((focused) => update(false, focused));
  if (lastToExpand) {
    // Refs attach from the inside out. The outermost item sees the committed nested panels.
    afterExpansion.set(lastToExpand, resume);
  }
  update(true);
  if (!lastToExpand) {
    resume();
  }
  return true;
}
