import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
} from './vendor/tanstack-virtual-core/index.js';

/**
 * NotozVirtualizer — @tanstack/virtual-core integration for large note lists.
 * Keeps offscreen note cards out of the DOM when lists grow large.
 */
window.NotozVirtualizer = {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,

  createNotesVirtualizer(scrollElement, count, estimateSize = 112, overscan = 6) {
    if (!scrollElement) return null;
    const virtualizer = new Virtualizer({
      count,
      getScrollElement: () => scrollElement,
      estimateSize: () => estimateSize,
      overscan,
      scrollToFn: elementScroll,
      observeElementRect,
      observeElementOffset,
    });
    return virtualizer;
  },
};
